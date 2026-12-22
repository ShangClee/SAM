export const KLATT_SAMPLE_RATE = 44_100;
const SR = KLATT_SAMPLE_RATE;
const COEFF_UPDATE_INTERVAL = 16;
function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}
/** Standard Klatt 2nd-order all-pole digital formant resonator (unity DC gain). */
export class BiquadResonator {
    a = 1;
    b = 0;
    c = 0;
    y1 = 0;
    y2 = 0;
    constructor(freqHz = 500, bwHz = 100) {
        this.setParams(freqHz, bwHz);
    }
    setParams(freqHz, bwHz) {
        const f = clamp(freqHz, 60, SR * 0.45);
        const bw = clamp(bwHz, 35, SR * 0.35);
        const r = Math.exp((-Math.PI * bw) / SR);
        const c = -(r * r);
        const b = 2 * r * Math.cos((2 * Math.PI * f) / SR);
        this.a = 1 - b - c;
        this.b = b;
        this.c = c;
    }
    process(x) {
        let y = this.a * x + this.b * this.y1 + this.c * this.y2;
        if (!Number.isFinite(y)) {
            y = 0;
            this.y1 = 0;
            this.y2 = 0;
        }
        else {
            y = clamp(y, -12, 12);
            this.y2 = this.y1;
            this.y1 = y;
        }
        return y;
    }
}
/** Klatt 2nd-order all-zero anti-resonator notch for nasal coupling. */
export class AntiResonator {
    a = 1;
    b = 0;
    c = 0;
    x1 = 0;
    x2 = 0;
    constructor(freqHz = 1100, bwHz = 250) {
        this.setParams(freqHz, bwHz);
    }
    setParams(freqHz, bwHz) {
        const f = clamp(freqHz, 80, SR * 0.45);
        const bw = clamp(bwHz, 50, SR * 0.35);
        const r = Math.exp((-Math.PI * bw) / SR);
        const cPole = -(r * r);
        const bPole = 2 * r * Math.cos((2 * Math.PI * f) / SR);
        const aPole = 1 - bPole - cPole;
        if (Math.abs(aPole) < 1e-6) {
            this.a = 1;
            this.b = 0;
            this.c = 0;
            return;
        }
        this.a = 1 / aPole;
        this.b = -bPole / aPole;
        this.c = -cPole / aPole;
    }
    process(x) {
        let y = this.a * x + this.b * this.x1 + this.c * this.x2;
        if (!Number.isFinite(y)) {
            y = 0;
            this.x1 = 0;
            this.x2 = 0;
        }
        else {
            y = clamp(y, -12, 12);
            this.x2 = this.x1;
            this.x1 = clamp(x, -12, 12);
        }
        return y;
    }
}
/**
 * Differentiated Rosenberg glottal pulse parameterized by open quotient (`oq`),
 * combining glottal airflow and lip radiation tilt:
 * - Lower `oq` (e.g. 0.38, 전탁/된소리) produces brighter, pressed harmonics.
 * - Higher `oq` (e.g. 0.56, 전청/예사소리) produces softer, slightly breathy voicing.
 */
export function rosenbergDeriv(phase, openQuotient = 0.5) {
    const oq = clamp(openQuotient, 0.25, 0.85);
    const tp = oq * 0.72;
    const tn = oq * 0.28;
    const norm = tn / (0.5 * Math.PI);
    if (phase >= 0 && phase < tp) {
        return 0.5 * (Math.PI / tp) * Math.sin((Math.PI * phase) / tp) * norm;
    }
    if (phase >= tp && phase < tp + tn) {
        return (-0.5 *
            (Math.PI / tn) *
            Math.sin((Math.PI * (phase - tp)) / (2 * tn)) *
            norm);
    }
    return 0;
}
export function renderKlatt(frames, throat = 128, singMode = false) {
    if (frames.length === 0)
        return new Float32Array(0);
    const throatScale = clamp(throat / 128, 0.7, 1.4);
    const rF1 = new BiquadResonator(500, 65);
    const rF2 = new BiquadResonator(1500, 95);
    const rF3 = new BiquadResonator(2500, 140);
    const pF2 = new BiquadResonator(1500, 110);
    const pF3 = new BiquadResonator(2500, 160);
    const rF4 = new BiquadResonator(clamp(3500 * throatScale, 2600, 4800), 260);
    const rF5 = new BiquadResonator(clamp(4500 * throatScale, 3400, 6200), 360);
    const rNasal = new BiquadResonator(270, 95);
    const zNasal = new AntiResonator(1100, 240);
    const rFric1 = new BiquadResonator(4800, 1000);
    const rFric2 = new BiquadResonator(2600, 800);
    // Estimate output length
    let totalSamples = 0;
    for (let i = 0; i < frames.length; i++) {
        totalSamples += Math.max(16, Math.round((frames[i].durationMs / 1000) * SR));
    }
    const out = new Float32Array(totalSamples);
    const smooth = 0.015; // ~1.5 ms exponential smoothing at 44.1 kHz
    let rngState = 0x4b4f_5341; // deterministic seed "KOSA"
    const nextNoise = () => {
        let x = rngState >>> 0;
        x ^= (x << 13) >>> 0;
        x ^= x >>> 17;
        x ^= (x << 5) >>> 0;
        rngState = x >>> 0;
        return (rngState / 0xffffffff) * 2 - 1;
    };
    let glottalPhase = 0;
    let jitterFactor = 1.0;
    let aspPrev = 0;
    let fricPrev = 0;
    let prevVocal = 0;
    let prevGlottal = 0;
    let coeffCtr = 0;
    let writeIdx = 0;
    // Initialize smoothed state from first frame
    const f0Init = frames[0];
    let sF0 = f0Init.f0;
    let sF1 = f0Init.f1;
    let sF2 = f0Init.f2;
    let sF3 = f0Init.f3;
    let sBw1 = f0Init.bw1;
    let sBw2 = f0Init.bw2;
    let sBw3 = f0Init.bw3;
    let sAv = f0Init.av;
    let sAh = f0Init.ah;
    let sAf = f0Init.af;
    let sOq = f0Init.openQuotient;
    let sNasal = f0Init.nasalMix;
    let sNasalZero = f0Init.nasalZeroHz;
    let sFric1Hz = f0Init.fric1Hz;
    let sFric1Bw = f0Init.fric1Bw;
    let sFric2Hz = f0Init.fric2Hz;
    let sFric2Bw = f0Init.fric2Bw;
    for (let y = 0; y < frames.length; y++) {
        const cur = frames[y];
        const next = y + 1 < frames.length ? frames[y + 1] : cur;
        const frameSamples = Math.max(16, Math.round((cur.durationMs / 1000) * SR));
        const canLerp = cur.stage !== "pause" &&
            next.stage !== "pause" &&
            cur.syllableIndex === next.syllableIndex;
        const invLen = 1 / frameSamples;
        for (let i = 0; i < frameSamples; i++) {
            const frac = canLerp ? i * invLen : 0;
            const tF0 = cur.f0 + (next.f0 - cur.f0) * frac;
            const tF1 = cur.f1 + (next.f1 - cur.f1) * frac;
            const tF2 = cur.f2 + (next.f2 - cur.f2) * frac;
            const tF3 = cur.f3 + (next.f3 - cur.f3) * frac;
            const tBw1 = cur.bw1 + (next.bw1 - cur.bw1) * frac;
            const tBw2 = cur.bw2 + (next.bw2 - cur.bw2) * frac;
            const tBw3 = cur.bw3 + (next.bw3 - cur.bw3) * frac;
            const tAv = cur.av + (next.av - cur.av) * frac;
            const tAh = cur.ah + (next.ah - cur.ah) * frac;
            const tAf = cur.af + (next.af - cur.af) * frac;
            const tOq = cur.openQuotient + (next.openQuotient - cur.openQuotient) * frac;
            const tNasal = cur.nasalMix + (next.nasalMix - cur.nasalMix) * frac;
            const tNasalZero = cur.nasalZeroHz + (next.nasalZeroHz - cur.nasalZeroHz) * frac;
            const tFric1Hz = cur.fric1Hz + (next.fric1Hz - cur.fric1Hz) * frac;
            const tFric1Bw = cur.fric1Bw + (next.fric1Bw - cur.fric1Bw) * frac;
            const tFric2Hz = cur.fric2Hz + (next.fric2Hz - cur.fric2Hz) * frac;
            const tFric2Bw = cur.fric2Bw + (next.fric2Bw - cur.fric2Bw) * frac;
            sF0 += smooth * (tF0 - sF0);
            sF1 += smooth * (tF1 - sF1);
            sF2 += smooth * (tF2 - sF2);
            sF3 += smooth * (tF3 - sF3);
            sBw1 += smooth * (tBw1 - sBw1);
            sBw2 += smooth * (tBw2 - sBw2);
            sBw3 += smooth * (tBw3 - sBw3);
            sAv += smooth * (tAv - sAv);
            sAh += smooth * (tAh - sAh);
            sAf += smooth * (tAf - sAf);
            sOq += smooth * (tOq - sOq);
            sNasal += smooth * (tNasal - sNasal);
            sNasalZero += smooth * (tNasalZero - sNasalZero);
            sFric1Hz += smooth * (tFric1Hz - sFric1Hz);
            sFric1Bw += smooth * (tFric1Bw - sFric1Bw);
            sFric2Hz += smooth * (tFric2Hz - sFric2Hz);
            sFric2Bw += smooth * (tFric2Bw - sFric2Bw);
            if (coeffCtr === 0) {
                // Gentle extra damping when F1 and F2 are very close (e.g. ㅏ 780/1000 Hz)
                const proximity = Math.max(0, 320 - Math.abs(sF2 - sF1)) / 320;
                const effBw1 = sBw1 + proximity * 30;
                const effBw2 = sBw2 + proximity * 38;
                rF1.setParams(sF1, effBw1);
                rF2.setParams(sF2, effBw2);
                rF3.setParams(sF3, sBw3);
                pF2.setParams(sF2, effBw2 * 1.15);
                pF3.setParams(sF3, sBw3 * 1.15);
                zNasal.setParams(sNasalZero, 240);
                rFric1.setParams(sFric1Hz, sFric1Bw);
                rFric2.setParams(sFric2Hz, sFric2Bw);
            }
            coeffCtr = (coeffCtr + 1) % COEFF_UPDATE_INTERVAL;
            // Glottal source (open-quotient controlled) + low-passed aspiration noise
            const glottal = rosenbergDeriv(glottalPhase, sOq) * sAv;
            const aspRaw = nextNoise();
            const asp = 0.55 * aspRaw + 0.45 * aspPrev;
            aspPrev = aspRaw;
            // Gain compensation when F1 & F2 sit close together
            const sep = Math.abs(sF2 - sF1);
            const proxGain = sep < 350 ? 0.72 + (sep / 350) * 0.28 : 1.0;
            const cascadeIn = (glottal + asp * sAh * 0.72) * 0.28 * proxGain;
            const effF0 = singMode ? sF0 : sF0 * jitterFactor;
            glottalPhase += effF0 / SR;
            if (glottalPhase >= 1) {
                glottalPhase -= 1;
                jitterFactor = singMode ? 1.0 : 1.0 + nextNoise() * 0.0022;
            }
            let vocal = rF1.process(cascadeIn);
            vocal = rF2.process(vocal);
            vocal = rF3.process(vocal);
            vocal = rF4.process(vocal);
            vocal = rF5.process(vocal);
            if (sNasal > 0.002) {
                const notched = zNasal.process(vocal);
                const murmur = rNasal.process(cascadeIn) * 0.9;
                vocal = vocal * (1 - sNasal) + (notched * 0.42 + murmur) * sNasal;
            }
            // Lip radiation differentiator (+6 dB/oct) restores natural vocal brightness
            const radVocal = vocal - 0.88 * prevVocal;
            prevVocal = vocal;
            // Parallel F2/F3 presence branch keeps high-F2/low-F1 vowels (이/으/우) intelligible
            const parIn = (glottal - 0.85 * prevGlottal) * 0.22 * (1 - sNasal * 0.75);
            prevGlottal = glottal;
            const vocalBright = radVocal * 1.35 + (pF2.process(parIn) * 0.42 + pF3.process(parIn) * 0.22);
            // Parallel pre-emphasized dual-band frication / burst branch
            // Glottally-modulated voiced frication coupling (Klatt 1980) for ㅿ / ㅸ
            const fricRaw = nextNoise();
            const fricHp = fricRaw - 0.5 * fricPrev;
            fricPrev = fricRaw;
            const voicedMod = sAv > 0.15 && sAf > 0.08 ? 0.45 + 0.55 * (1 - glottalPhase) : 1.0;
            const fricIn = fricHp * sAf * 0.52 * voicedMod;
            const fric = rFric1.process(fricIn) * 0.62 + rFric2.process(fricIn) * 0.38;
            out[writeIdx++] = Math.tanh((vocalBright + fric) * 1.15);
        }
    }
    return out;
}
