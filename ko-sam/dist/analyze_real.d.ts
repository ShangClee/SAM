import type { AlignMode, ComparisonMetrics, LocusRegressionResult, LocusSamplePoint, NearestFormantMatch, RealAnalysisOptions, RealAudioAnalysis, RealFrame, SpeakerProfile, SynthFrame } from "./types.js";
export interface SpeakerProfileSpec {
    id: SpeakerProfile;
    label: string;
    lpcOrder: number;
    targetSr: number;
    minF0: number;
    maxF0: number;
    maxFormantHz: number;
}
export declare const SPEAKER_PROFILES: Record<SpeakerProfile, SpeakerProfileSpec>;
/** Trim leading and trailing silence using 10 ms frame RMS relative to peak RMS. */
export declare function trimSilencePcm(samples: Float32Array, sampleRate: number, thresholdDb?: number, padMs?: number): {
    samples: Float32Array;
    startSec: number;
    endSec: number;
};
/** 2nd-order Butterworth LPF at `0.44 * targetRate` + linear resampling for alias-free LPC. */
export declare function downsampleWithLpf(samples: Float32Array, inRate: number, targetRate: number): Float32Array;
/** YIN pitch estimator with cumulative mean normalized difference and parabolic interpolation. */
export declare function estimatePitchYin(frame: Float32Array, sampleRate: number, minF0: number, maxF0: number): {
    f0: number | null;
    voiced: boolean;
    clarity: number;
};
/** Levinson-Durbin LPC envelope peak picker returning ordered (F1, F2, F3) and 3-dB BWs. */
export declare function extractFormantsLpc(frame: Float32Array, sampleRate: number, order: number, maxFormantHz: number): {
    f1: number | null;
    f2: number | null;
    f3: number | null;
    bw1: number | null;
    bw2: number | null;
    bw3: number | null;
};
/** Median-smooth voiced F0/F1/F2/F3 trajectories to eliminate single-frame LPC spikes. */
export declare function medianSmoothRealFrames(frames: RealFrame[], radius?: number): RealFrame[];
/** Full pure-DSP analysis pipeline for real audio (file upload or mic recording). */
export declare function analyzeRealAudio(rawSamples: Float32Array, sampleRate: number, opts?: RealAnalysisOptions): RealAudioAnalysis;
/** Map each synthesized frame to an aligned `RealFrame` using linear or Sakoe-Chiba DTW. */
export declare function alignRealToSynth(real: RealAudioAnalysis, synthFrames: readonly SynthFrame[], synthSamples: Float32Array, synthSampleRate: number, alignMode?: AlignMode, offsetMs?: number): (RealFrame | null)[];
/** Compare real analyzed audio against both Han Tae-dong and SAM-1982 timelines. */
export declare function compareRealWithSynth(real: RealAudioAnalysis, hanFrames: readonly SynthFrame[], samFrames: readonly SynthFrame[], synthSamples: Float32Array, synthSampleRate: number, alignMode?: AlignMode, offsetMs?: number): ComparisonMetrics;
/** Sussman et al. (1991) Locus Equation OLS regression: F2_onset = slope * F2_vowel + intercept. */
export declare function computeLocusRegression(points: readonly LocusSamplePoint[]): LocusRegressionResult | null;
/**
 * Identifies the closest Korean vowels, 7-group Han Tae-dong pseudo-vowels,
 * SAM 1982 consonant loci, and cursor-frequency acoustic band (formant / burst / nasal).
 */
export declare function classifyFormantsNearest(f1: number | null, f2: number | null, f3: number | null, cursorFreqHz: number | null, voiced: boolean, rmsDb?: number): NearestFormantMatch;
