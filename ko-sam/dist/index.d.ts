import type { SynthOptions, SynthesisResult } from "./types.js";
export * from "./types.js";
export * from "./phonetics.js";
export * from "./korean_g2p.js";
export * from "./timeline.js";
export * from "./audio.js";
export * from "./analyze_real.js";
export { KLATT_SAMPLE_RATE, renderKlatt, rosenbergDeriv } from "./synth_klatt.js";
export { SAM82_SAMPLE_RATE, renderSam82 } from "./synth_sam82.js";
export interface VoicePreset {
    id: string;
    label: string;
    options: Partial<SynthOptions>;
}
export declare const VOICE_PRESETS: readonly VoicePreset[];
export interface ExamplePreset {
    id: string;
    label: string;
    text: string;
}
export declare const EXAMPLE_PRESETS: readonly ExamplePreset[];
export declare function synthesizeKorean(text: string, opts?: Partial<SynthOptions>): SynthesisResult;
