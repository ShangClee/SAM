import type { SpectrogramResult } from "./types.js";
export interface PostProcessOptions {
    removeDc?: boolean;
    highpassHz?: number;
    lowpassHz?: number;
    targetPeak?: number;
    fadeMs?: number;
}
export declare const DEFAULT_POST_PROCESS: Required<PostProcessOptions>;
export declare function computeAudioStats(samples: Float32Array): {
    peak: number;
    dcOffset: number;
};
export declare function postProcessFloat32(samples: Float32Array, sampleRate: number, options?: PostProcessOptions): Float32Array;
export declare function encodeWavU8(samples: Uint8Array, sampleRate?: number): ArrayBuffer;
export declare function encodeWavI16(samples: Float32Array, sampleRate?: number): ArrayBuffer;
/** In-place iterative Radix-2 Cooley-Tukey FFT. */
export declare function fftRadix2(re: Float32Array, im: Float32Array): void;
/**
 * Computes a Kay-style wideband spectrogram using pure zero-dependency Radix-2 FFT.
 */
export declare function computeSpectrogram(samples: Float32Array, sampleRate: number, fftSize?: number, hopSize?: number, maxFreqHz?: number): SpectrogramResult;
