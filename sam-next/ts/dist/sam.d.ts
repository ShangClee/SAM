import { type EnhanceOptions } from "./audio.js";
import type { FormantOverrides } from "./locus.js";
import { type PronunciationConfig } from "./pronunciation.js";
export interface VoiceParams {
    speed: number;
    pitch: number;
    mouth: number;
    throat: number;
    singmode: boolean;
    bufferBytes?: number;
}
export type AudioMode = "original" | "enhanced-dsp" | "enhanced-full" | "klatt";
export interface SynthesisResult {
    phonemes: string;
    pcmU8: Uint8Array;
    sampleRate: number;
}
export interface SynthesisOutput {
    mode: AudioMode;
    phonemes: string;
    pcmU8?: Uint8Array;
    enhancedF32?: Float32Array;
    sampleRate: number;
    toWavU8(): ArrayBuffer | null;
    toWavI16(): ArrayBuffer | null;
}
export declare class SamPipeline {
    private input;
    private stress;
    private phonemeLength;
    private phonemeIndex;
    private renderState;
    private constructor();
    private static prepare;
    static synthesizePhonemes(phoneticInput: string, speed: number, pitch: number, mouth: number, throat: number, singmode: boolean, bufferBytes?: number, formantOverrides?: FormantOverrides): Uint8Array;
    static synthesizePhonemesEnhanced(phoneticInput: string, speed: number, pitch: number, mouth: number, throat: number, singmode: boolean, formantOverrides?: FormantOverrides): Float32Array;
    static synthesizePhonemesKlatt(phoneticInput: string, speed: number, pitch: number, mouth: number, throat: number, singmode: boolean, isQuestion: boolean, formantOverrides?: FormantOverrides): Float32Array;
    private insert;
    private parser1;
    private parser2;
    private applyUwAndAffricates;
    private applyAffricatesAndDx;
    private applyDx;
    private copyStress;
    private setPhonemeLength;
    private adjustLengths;
    private code41240;
    private insertBreath;
    private prepareOutputKlatt;
    private prepareOutput;
}
export declare function chunkText(text: string, maxLen?: number): string[];
export declare function synthesize(text: string, phonetic?: boolean, params?: VoiceParams, formantOverrides?: FormantOverrides): SynthesisResult;
export declare function synthesizeWithMode(text: string, phonetic: boolean, params: VoiceParams, mode: AudioMode, pronConfig?: PronunciationConfig, enhanceOptions?: EnhanceOptions, formantOverrides?: FormantOverrides): SynthesisOutput;
