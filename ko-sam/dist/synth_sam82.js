import { SAM_HZ_PER_STEP } from "./phonetics.js";
export const SAM82_SAMPLE_RATE = 22_050;
const SR = SAM82_SAMPLE_RATE;
// Classic 1982 SAM 256-entry wavetables: sine (F1, F2) + rectangle/pulse (F3)
const SINUS_TABLE = new Float32Array(256);
const RECT_TABLE = new Float32Array(256);
for (let i = 0; i < 256; i++) {
    SINUS_TABLE[i] = Math.sin((2 * Math.PI * i) / 256);
    RECT_TABLE[i] = i < 128 ? 0.72 : -0.72;
}
function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}
/**
 * Faithful 1982 SAM-style pitch-synchronous 8-bit additive formant synthesizer
 * operating directly on quantized `samF1`, `samF2`, `samF3` bytes
 * (1 step ≈ 27.34 Hz at effective ~7,000 Hz table rate).
 */
export function renderSam82(frames) {
    if (frames.length === 0) {
        return { samplesU8: new Uint8Array(0), samplesF32: new Float32Array(0) };
    }
    let totalSamples = 0;
    for (let i = 0; i < frames.length; i++) {
        totalSamples += Math.max(8, Math.round((frames[i].durationMs / 1000) * SR));
    }
    const samplesU8 = new Uint8Array(totalSamples);
    const samplesF32 = new Float32Array(totalSamples);
    let rngState = 0x1982_5341;
    const nextNoise = () => {
        let x = rngState >>> 0;
        x ^= (x << 13) >>> 0;
        x ^= x >>> 17;
        x ^= (x << 5) >>> 0;
        rngState = x >>> 0;
        return (rngState / 0xffffffff) * 2 - 1;
    };
    let glottalPhase = 0;
    let phase1 = 0;
    let phase2 = 0;
    let phase3 = 0;
    let fricLp = 0;
    let fricPrev = 0;
    let writeIdx = 0;
    for (let y = 0; y < frames.length; y++) {
        const f = frames[y];
        const frameSamples = Math.max(8, Math.round((f.durationMs / 1000) * SR));
        // Phase increments quantized identically to 1982 SAM byte step (27.34 Hz)
        const inc1 = (f.samF1 * SAM_HZ_PER_STEP * 256) / SR;
        const inc2 = (f.samF2 * SAM_HZ_PER_STEP * 256) / SR;
        const inc3 = (f.samF3 * SAM_HZ_PER_STEP * 256) / SR;
        // Slight amplitude scaling per formant (nasal attenuates F2/F3, tense boosts F2/F3)
        const nasalDamp = 1 - f.nasalMix * 0.6;
        const brightBoost = f.openQuotient < 0.44 ? 1.18 : 1.0;
        const a1 = f.av * 0.54;
        const a2 = f.av * 0.36 * nasalDamp * brightBoost;
        const a3 = f.av * 0.14 * nasalDamp * brightBoost;
        const f0 = clamp(f.f0, 55, 420);
        // Simple frequency shaping factor for unvoiced fricatives/aspiration
        const fricCutoff = clamp(f.fric1Hz / (SR * 0.5), 0.1, 0.92);
        const isAspOnly = f.ah > f.af;
        for (let i = 0; i < frameSamples; i++) {
            // Pitch-synchronous phase reset on every glottal period -> classic SAM timbre!
            glottalPhase += f0 / SR;
            if (glottalPhase >= 1) {
                glottalPhase -= 1;
                phase1 = 0;
                phase2 = 0;
                phase3 = 0;
            }
            // Exponential glottal period window matching SAM damped sinusoids
            const decayRate = f.openQuotient < 0.44 ? 1.65 : 1.25;
            const win = Math.exp(-glottalPhase * decayRate);
            const s1 = SINUS_TABLE[Math.floor(phase1) & 0xff] * a1;
            const s2 = SINUS_TABLE[Math.floor(phase2) & 0xff] * a2;
            const s3 = RECT_TABLE[Math.floor(phase3) & 0xff] * a3;
            const voiced = (s1 + s2 + s3) * win;
            phase1 = (phase1 + inc1) % 256;
            phase2 = (phase2 + inc2) % 256;
            phase3 = (phase3 + inc3) % 256;
            // Shaped deterministic noise for bursts, fricatives, and aspiration
            const nRaw = nextNoise();
            let noise = 0;
            if (f.af > 0.005 || f.ah > 0.005) {
                const hp = nRaw - (isAspOnly ? 0.15 : 0.72) * fricPrev;
                fricPrev = nRaw;
                fricLp += fricCutoff * (hp - fricLp);
                noise = fricLp * f.af * 0.55 + nRaw * f.ah * 0.25;
            }
            // Quantize cleanly to unsigned 8-bit PCM (0..255, centered at 128)
            const combined = clamp(voiced + noise, -1, 1);
            const u8 = Math.max(0, Math.min(255, Math.round(128 + combined * 122)));
            samplesU8[writeIdx] = u8;
            samplesF32[writeIdx] = (u8 - 128) / 128;
            writeIdx++;
        }
    }
    return { samplesU8, samplesF32 };
}
