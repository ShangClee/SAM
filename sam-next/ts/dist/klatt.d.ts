export declare const KLATT_SAMPLE_RATE = 44100;
export interface KlattFrames {
    totalFrames: number;
    pitches: Uint8Array;
    frequency1: Uint8Array;
    frequency2: Uint8Array;
    frequency3: Uint8Array;
    amplitude1: Uint8Array;
    amplitude2: Uint8Array;
    amplitude3: Uint8Array;
    sampledConsonantFlag: Uint8Array;
    phonemeId: Uint8Array;
}
/**
 * Standard Klatt 2nd-order digital formant resonator (all-pole, unity DC gain).
 */
export declare class BiquadResonator {
    private a;
    private b;
    private c;
    private y1;
    private y2;
    constructor(freqHz?: number, bwHz?: number);
    setParams(freqHz: number, bwHz: number): void;
    process(x: number): number;
}
/**
 * Klatt 2nd-order digital anti-resonator (all-zero notch for nasal coupling).
 */
export declare class AntiResonator {
    private a;
    private b;
    private c;
    private x1;
    private x2;
    constructor(freqHz?: number, bwHz?: number);
    setParams(freqHz: number, bwHz: number): void;
    process(x: number): number;
}
/**
 * Differentiated Rosenberg glottal pulse (tp = 0.40, tn = 0.16), normalized
 * to peak ~1.0 to model glottal excitation + lip radiation.
 */
export declare function rosenbergDeriv(t: number): number;
/**
 * Stateful Klatt-style 44.1 kHz cascade/parallel formant synthesizer.
 */
export declare class KlattSynth {
    private rF1;
    private rF2;
    private rF3;
    private rF4;
    private rF5;
    private rNasal;
    private zNasal;
    private rFric1;
    private rFric2;
    private glottalPhase;
    private rngState;
    private jitterFactor;
    private aspPrev;
    private fricPrev;
    private sF0;
    private sF1;
    private sF2;
    private sF3;
    private sBw1;
    private sBw2;
    private sBw3;
    private sAv;
    private sAf;
    private sAh;
    private sNasal;
    private sFric1Hz;
    private sFric1Bw;
    private sFric2Hz;
    private sFric2Bw;
    private initialized;
    private nextNoise;
    private static frameTarget;
    renderChunk(frames: KlattFrames, throat: number, speed: number, singmode: boolean, isQuestion: boolean, out: number[]): void;
}
