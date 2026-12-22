import type { PhonologyLog, ResolvedSynthOptions, SyllableUnit, SynthFrame, SynthOptions } from "./types.js";
export declare const DEFAULT_SYNTH_OPTIONS: ResolvedSynthOptions;
export declare function resolveSynthOptions(opts?: Partial<SynthOptions>): ResolvedSynthOptions;
export interface TimelineResult {
    inputText: string;
    normalizedText: string;
    syllables: SyllableUnit[];
    phonologyLogs: PhonologyLog[];
    frames: SynthFrame[];
    options: ResolvedSynthOptions;
}
export declare function buildKoreanTimeline(text: string, opts?: Partial<SynthOptions>): TimelineResult;
