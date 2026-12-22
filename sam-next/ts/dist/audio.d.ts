export declare const NATIVE_SAMPLE_RATE = 22050;
export interface EnhanceOptions {
    removeDc?: boolean;
    highpassHz?: number;
    lowpassHz?: number;
    targetPeak?: number;
    fadeMs?: number;
    outputSampleRate?: number;
}
export declare const DEFAULT_ENHANCE_OPTIONS: Required<EnhanceOptions>;
export declare const KLATT_ENHANCE_OPTIONS: Required<EnhanceOptions>;
/**
 * Convert unsigned 8-bit SAM PCM samples to normalized Float32 in [-1, 1].
 */
export declare function pcmU8ToFloat32(samples: Uint8Array): Float32Array;
/**
 * Deterministic enhanced post-processing pipeline on Float32 samples
 * with an explicit input sample rate.
 */
export declare function enhanceFloat32WithRate(samples: Float32Array, inRate: number, options?: EnhanceOptions): Float32Array;
/**
 * Deterministic enhanced post-processing pipeline on 22,050 Hz Float32 samples.
 */
export declare function enhanceFloat32(samples: Float32Array, options?: EnhanceOptions): Float32Array;
/**
 * Deterministic enhanced post-processing pipeline matching sam-next/src/audio.rs
 * and docs/sound_quality_roadmap.md.
 */
export declare function enhanceAudio(samplesU8: Uint8Array, options?: EnhanceOptions): Float32Array;
export declare function resampleLinear(input: Float32Array, inRate: number, outRate: number): Float32Array;
/**
 * Encode authentic unsigned 8-bit mono WAV at 22,050 Hz.
 */
export declare function encodeWavU8(samples: Uint8Array, sampleRate?: number): ArrayBuffer;
/**
 * Encode enhanced signed 16-bit mono WAV from normalized Float32 samples.
 */
export declare function encodeWavI16(samples: Float32Array, sampleRate?: number): ArrayBuffer;
