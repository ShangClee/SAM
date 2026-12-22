import type { SynthFrame } from "./types.js";
export declare const KLATT_SAMPLE_RATE = 44100;
/** Standard Klatt 2nd-order all-pole digital formant resonator (unity DC gain). */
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
/** Klatt 2nd-order all-zero anti-resonator notch for nasal coupling. */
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
 * Differentiated Rosenberg glottal pulse parameterized by open quotient (`oq`),
 * combining glottal airflow and lip radiation tilt:
 * - Lower `oq` (e.g. 0.38, 전탁/된소리) produces brighter, pressed harmonics.
 * - Higher `oq` (e.g. 0.56, 전청/예사소리) produces softer, slightly breathy voicing.
 */
export declare function rosenbergDeriv(phase: number, openQuotient?: number): number;
export declare function renderKlatt(frames: readonly SynthFrame[], throat?: number, singMode?: boolean): Float32Array;
