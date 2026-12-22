export const KLATT_SAMPLE_RATE = 44_100;
const SR = KLATT_SAMPLE_RATE;
const COEFF_UPDATE_INTERVAL = 16;
/**
 * Standard Klatt 2nd-order digital formant resonator (all-pole, unity DC gain).
 */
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
        const f = Math.max(20, Math.min(SR * 0.46, freqHz));
        const bw = Math.max(25, Math.min(SR * 0.35, bwHz));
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
            this.y1 = 0;
            this.y2 = 0;
            return 0;
        }
        y = Math.max(-16, Math.min(16, y));
        this.y2 = this.y1;
        this.y1 = y;
        return y;
    }
}
/**
 * Klatt 2nd-order digital anti-resonator (all-zero notch for nasal coupling).
 */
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
        const f = Math.max(60, Math.min(SR * 0.45, freqHz));
        const bw = Math.max(40, Math.min(SR * 0.35, bwHz));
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
            this.x1 = 0;
            this.x2 = 0;
            return 0;
        }
        y = Math.max(-16, Math.min(16, y));
        this.x2 = this.x1;
        this.x1 = Math.max(-16, Math.min(16, x));
        return y;
    }
}
/**
 * Differentiated Rosenberg glottal pulse (tp = 0.40, tn = 0.16), normalized
 * to peak ~1.0 to model glottal excitation + lip radiation.
 */
export function rosenbergDeriv(t) {
    const TP = 0.4;
    const TN = 0.16;
    const NORM = 1 / ((0.5 * Math.PI) / TN);
    if (t >= 0 && t < TP) {
        return 0.5 * (Math.PI / TP) * Math.sin((Math.PI * t) / TP) * NORM;
    }
    if (t >= TP && t < TP + TN) {
        return (-0.5 *
            (Math.PI / TN) *
            Math.sin((Math.PI * (t - TP)) / (2 * TN)) *
            NORM);
    }
    return 0;
}
/**
 * Stateful Klatt-style 44.1 kHz cascade/parallel formant synthesizer.
 */
export class KlattSynth {
    rF1 = new BiquadResonator(500, 65);
    rF2 = new BiquadResonator(1500, 95);
    rF3 = new BiquadResonator(2500, 140);
    rF4 = new BiquadResonator(3500, 250);
    rF5 = new BiquadResonator(4500, 350);
    rNasal = new BiquadResonator(280, 90);
    zNasal = new AntiResonator(1100, 250);
    rFric1 = new BiquadResonator(4800, 900);
    rFric2 = new BiquadResonator(2600, 700);
    glottalPhase = 0;
    rngState = 0x4b4c4154;
    jitterFactor = 1;
    aspPrev = 0;
    fricPrev = 0;
    sF0 = 120;
    sF1 = 500;
    sF2 = 1500;
    sF3 = 2500;
    sBw1 = 65;
    sBw2 = 95;
    sBw3 = 140;
    sAv = 0;
    sAf = 0;
    sAh = 0;
    sNasal = 0;
    sFric1Hz = 4800;
    sFric1Bw = 900;
    sFric2Hz = 2600;
    sFric2Bw = 700;
    initialized = false;
    nextNoise() {
        let x = this.rngState >>> 0;
        x ^= (x << 13) >>> 0;
        x ^= x >>> 17;
        x ^= (x << 5) >>> 0;
        this.rngState = x >>> 0;
        return (this.rngState / 0xffffffff) * 2 - 1;
    }
    static frameTarget(frames, y, prosodyScale) {
        const ph = frames.phonemeId[y];
        const pitchByte = Math.max(16, frames.pitches[y]);
        const f0 = Math.max(55, Math.min(420, (6805.56 / pitchByte) * prosodyScale));
        const f1 = Math.max(180, Math.min(1100, frames.frequency1[y] * 27));
        const f2 = Math.max(550, Math.min(3100, frames.frequency2[y] * 27));
        const f3 = Math.max(1500, Math.min(4100, frames.frequency3[y] * 27));
        const a1 = frames.amplitude1[y] & 0x0f;
        const a2 = frames.amplitude2[y] & 0x0f;
        const a3 = frames.amplitude3[y] & 0x0f;
        const ampMax = Math.max(a1, a2, a3) / 15;
        const t = {
            f0,
            f1,
            f2,
            f3,
            bw1: 65,
            bw2: 95,
            bw3: 140,
            av: 0,
            af: 0,
            ah: 0,
            nasalMix: 0,
            fric1Hz: 4800,
            fric1Bw: 900,
            fric2Hz: 2600,
            fric2Bw: 700,
            isVoiced: false,
            isPause: false,
        };
        if (ph <= 4 || ph === 31) {
            t.isPause = true;
        }
        else if (ph >= 27 && ph <= 29) {
            // Nasals: M, N, NX
            t.bw1 = 110;
            t.bw2 = 160;
            t.bw3 = 200;
            t.av = Math.max(ampMax, 0.45) * 0.72;
            t.ah = 0.02;
            t.nasalMix = 0.55;
            t.isVoiced = true;
        }
        else if (ph === 30) {
            // Flap DX
            t.bw1 = 90;
            t.av = 0.25;
            t.af = 0.08;
            t.fric1Hz = 3200;
            t.fric1Bw = 1000;
            t.isVoiced = true;
        }
        else if (ph === 36 || ph === 37) {
            // Aspiration /H, /X
            t.bw1 = 110;
            t.bw2 = 140;
            t.bw3 = 200;
            t.ah = 0.42;
        }
        else if (ph === 32) {
            // S
            t.af = 0.46;
            t.fric1Hz = 6200;
            t.fric1Bw = 1100;
            t.fric2Hz = 4200;
            t.fric2Bw = 900;
        }
        else if (ph === 33 || ph === 42 || ph === 43) {
            // SH, CH
            t.af = 0.42;
            t.fric1Hz = 2800;
            t.fric1Bw = 850;
            t.fric2Hz = 4600;
            t.fric2Bw = 1100;
        }
        else if (ph === 34 || ph === 35) {
            // F, TH
            t.af = 0.24;
            t.fric1Hz = 2200;
            t.fric1Bw = 1400;
            t.fric2Hz = 5500;
            t.fric2Bw = 1800;
        }
        else if (ph === 38) {
            // Z
            t.av = Math.max(ampMax, 0.45) * 0.58;
            t.af = 0.3;
            t.fric1Hz = 6000;
            t.fric1Bw = 1100;
            t.fric2Hz = 4000;
            t.fric2Bw = 950;
            t.isVoiced = true;
        }
        else if (ph === 39 || ph === 44 || ph === 45) {
            // ZH, J
            t.av = Math.max(ampMax, 0.45) * 0.6;
            t.af = 0.26;
            t.fric1Hz = 2800;
            t.fric1Bw = 850;
            t.fric2Hz = 4400;
            t.fric2Bw = 1100;
            t.isVoiced = true;
        }
        else if (ph === 40 || ph === 41) {
            // V, DH
            t.av = Math.max(ampMax, 0.45) * 0.62;
            t.af = 0.14;
            t.fric1Hz = 2200;
            t.fric1Bw = 1400;
            t.fric2Hz = 5000;
            t.fric2Bw = 1800;
            t.isVoiced = true;
        }
        else if (ph === 46) {
            // J release
            t.av = 0.3;
            t.af = 0.28;
            t.fric1Hz = 3200;
            t.fric1Bw = 900;
            t.fric2Hz = 4600;
            t.fric2Bw = 1100;
            t.isVoiced = true;
        }
        else if (ph === 54 || ph === 57 || ph === 60 || ph === 63) {
            // Voiced plosive closures: keep t.f1 = f1 so locus F1 substitution applies.
            t.bw1 = 120;
            t.av = 0.18;
            t.isVoiced = true;
        }
        else if (ph === 55 ||
            ph === 56 ||
            ph === 58 ||
            ph === 59 ||
            ph === 61 ||
            ph === 62 ||
            ph === 64 ||
            ph === 65) {
            // Voiced plosive bursts & transitions
            const hz = ph === 55 || ph === 56 ? 900 : ph === 58 || ph === 59 ? 3800 : 2100;
            const bw = ph === 55 || ph === 56 ? 450 : ph === 58 || ph === 59 ? 900 : 650;
            const isBurst = ph === 55 || ph === 58 || ph === 61 || ph === 64;
            t.av = isBurst ? 0.38 : 0.55;
            t.af = isBurst ? 0.28 : 0.08;
            t.ah = isBurst ? 0.16 : 0.06;
            t.fric1Hz = hz;
            t.fric1Bw = bw;
            t.fric2Hz = hz * 1.4;
            t.fric2Bw = bw * 1.3;
            t.isVoiced = true;
        }
        else if (ph === 66 || ph === 69 || ph === 72 || ph === 75) {
            // Unvoiced plosive closures
            t.isPause = true;
        }
        else if (ph === 67 ||
            ph === 68 ||
            ph === 70 ||
            ph === 71 ||
            ph === 73 ||
            ph === 74 ||
            ph === 76 ||
            ph === 77) {
            // Unvoiced plosive bursts & VOT aspiration
            const hz = ph === 67 || ph === 68 ? 950 : ph === 70 || ph === 71 ? 4000 : 2200;
            const bw = ph === 67 || ph === 68 ? 500 : ph === 70 || ph === 71 ? 950 : 700;
            const isBurst = ph === 67 || ph === 70 || ph === 73 || ph === 76;
            t.af = isBurst ? 0.38 : 0.12;
            t.ah = isBurst ? 0.24 : 0.3;
            t.fric1Hz = hz;
            t.fric1Bw = bw;
            t.fric2Hz = hz * 1.5;
            t.fric2Bw = bw * 1.3;
        }
        else {
            // Vowels, diphthongs, liquids, glides
            t.bw1 = 65;
            t.bw2 = 95;
            t.bw3 = 140;
            t.av = Math.max(ampMax, 0.18) * 0.92;
            t.ah = t.av > 0.05 ? 0.035 : 0;
            t.isVoiced = t.av > 0.05;
        }
        const flag = frames.sampledConsonantFlag[y];
        if ((flag & 248) !== 0 && t.af === 0 && !t.isPause && ph !== 36 && ph !== 37) {
            t.af = 0.28;
            t.av = 0;
            t.isVoiced = false;
        }
        return t;
    }
    renderChunk(frames, throat, speed, singmode, isQuestion, out) {
        const total = frames.totalFrames;
        if (total === 0)
            return;
        const throatScale = Math.max(0.75, Math.min(1.35, throat / 128));
        this.rF4.setParams(Math.max(2600, Math.min(4600, 3500 * throatScale)), 250);
        this.rF5.setParams(Math.max(3400, Math.min(5800, 4500 * throatScale)), 350);
        const frameSamples = Math.max(16, Math.round(Math.max(1, speed) * 6.48));
        const SMOOTH = 0.012;
        let coeffCtr = 0;
        for (let y = 0; y < total; y++) {
            const posFrac = total > 1 ? y / (total - 1) : 0;
            let prosody = 1;
            if (!singmode) {
                prosody = 1.04 - 0.1 * posFrac;
                if (isQuestion && posFrac > 0.75) {
                    prosody += 0.14 * ((posFrac - 0.75) / 0.25);
                }
            }
            const cur = KlattSynth.frameTarget(frames, y, prosody);
            const nextY = Math.min(total - 1, y + 1);
            const nextFrac = total > 1 ? nextY / (total - 1) : 0;
            let nextProsody = 1;
            if (!singmode) {
                nextProsody = 1.04 - 0.1 * nextFrac;
                if (isQuestion && nextFrac > 0.75) {
                    nextProsody += 0.14 * ((nextFrac - 0.75) / 0.25);
                }
            }
            const next = KlattSynth.frameTarget(frames, nextY, nextProsody);
            const interpOk = !cur.isPause && !next.isPause && cur.isVoiced === next.isVoiced;
            if (!this.initialized) {
                this.sF0 = cur.f0;
                this.sF1 = cur.f1;
                this.sF2 = cur.f2;
                this.sF3 = cur.f3;
                this.sBw1 = cur.bw1;
                this.sBw2 = cur.bw2;
                this.sBw3 = cur.bw3;
                this.sAv = cur.av;
                this.sAf = cur.af;
                this.sAh = cur.ah;
                this.sNasal = cur.nasalMix;
                this.sFric1Hz = cur.fric1Hz;
                this.sFric1Bw = cur.fric1Bw;
                this.sFric2Hz = cur.fric2Hz;
                this.sFric2Bw = cur.fric2Bw;
                this.initialized = true;
            }
            const invLen = 1 / frameSamples;
            for (let i = 0; i < frameSamples; i++) {
                const frac = interpOk ? i * invLen : 0;
                this.sF0 += SMOOTH * (cur.f0 + (next.f0 - cur.f0) * frac - this.sF0);
                this.sF1 += SMOOTH * (cur.f1 + (next.f1 - cur.f1) * frac - this.sF1);
                this.sF2 += SMOOTH * (cur.f2 + (next.f2 - cur.f2) * frac - this.sF2);
                this.sF3 += SMOOTH * (cur.f3 + (next.f3 - cur.f3) * frac - this.sF3);
                this.sBw1 += SMOOTH * (cur.bw1 + (next.bw1 - cur.bw1) * frac - this.sBw1);
                this.sBw2 += SMOOTH * (cur.bw2 + (next.bw2 - cur.bw2) * frac - this.sBw2);
                this.sBw3 += SMOOTH * (cur.bw3 + (next.bw3 - cur.bw3) * frac - this.sBw3);
                this.sAv += SMOOTH * (cur.av + (next.av - cur.av) * frac - this.sAv);
                this.sAf += SMOOTH * (cur.af + (next.af - cur.af) * frac - this.sAf);
                this.sAh += SMOOTH * (cur.ah + (next.ah - cur.ah) * frac - this.sAh);
                this.sNasal +=
                    SMOOTH * (cur.nasalMix + (next.nasalMix - cur.nasalMix) * frac - this.sNasal);
                this.sFric1Hz +=
                    SMOOTH * (cur.fric1Hz + (next.fric1Hz - cur.fric1Hz) * frac - this.sFric1Hz);
                this.sFric1Bw +=
                    SMOOTH * (cur.fric1Bw + (next.fric1Bw - cur.fric1Bw) * frac - this.sFric1Bw);
                this.sFric2Hz +=
                    SMOOTH * (cur.fric2Hz + (next.fric2Hz - cur.fric2Hz) * frac - this.sFric2Hz);
                this.sFric2Bw +=
                    SMOOTH * (cur.fric2Bw + (next.fric2Bw - cur.fric2Bw) * frac - this.sFric2Bw);
                if (coeffCtr === 0) {
                    this.rF1.setParams(this.sF1, this.sBw1);
                    this.rF2.setParams(this.sF2, this.sBw2);
                    this.rF3.setParams(this.sF3, this.sBw3);
                    this.rFric1.setParams(this.sFric1Hz, this.sFric1Bw);
                    this.rFric2.setParams(this.sFric2Hz, this.sFric2Bw);
                }
                coeffCtr = (coeffCtr + 1) % COEFF_UPDATE_INTERVAL;
                const glottal = rosenbergDeriv(this.glottalPhase) * this.sAv;
                const aspRaw = this.nextNoise();
                const asp = 0.55 * aspRaw + 0.45 * this.aspPrev;
                this.aspPrev = aspRaw;
                const cascadeIn = (glottal + asp * this.sAh * 0.65) * 0.28;
                const effF0 = singmode ? this.sF0 : this.sF0 * this.jitterFactor;
                this.glottalPhase += effF0 / SR;
                if (this.glottalPhase >= 1) {
                    this.glottalPhase -= 1;
                    this.jitterFactor = singmode ? 1 : 1 + this.nextNoise() * 0.0025;
                }
                let vocal = this.rF1.process(cascadeIn);
                vocal = this.rF2.process(vocal);
                vocal = this.rF3.process(vocal);
                vocal = this.rF4.process(vocal);
                vocal = this.rF5.process(vocal);
                if (this.sNasal > 0.001) {
                    const notched = this.zNasal.process(vocal);
                    const murmur = this.rNasal.process(cascadeIn) * 0.85;
                    vocal =
                        vocal * (1 - this.sNasal) +
                            (notched * 0.45 + murmur) * this.sNasal;
                }
                const fricRaw = this.nextNoise();
                const fricHp = fricRaw - 0.5 * this.fricPrev;
                this.fricPrev = fricRaw;
                const fricIn = fricHp * this.sAf * 0.35;
                const fric = this.rFric1.process(fricIn) * 0.65 +
                    this.rFric2.process(fricIn) * 0.35;
                out.push(Math.tanh((vocal + fric) * 1.1));
            }
        }
    }
}
