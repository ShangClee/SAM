import type { SynthFrame } from "./types.js";
export declare const SAM82_SAMPLE_RATE = 22050;
export interface Sam82RenderOutput {
    samplesU8: Uint8Array;
    samplesF32: Float32Array;
}
/**
 * Faithful 1982 SAM-style pitch-synchronous 8-bit additive formant synthesizer
 * operating directly on quantized `samF1`, `samF2`, `samF3` bytes
 * (1 step ≈ 27.34 Hz at effective ~7,000 Hz table rate).
 */
export declare function renderSam82(frames: readonly SynthFrame[]): Sam82RenderOutput;
