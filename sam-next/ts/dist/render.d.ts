import type { KlattFrames } from "./klatt.js";
import { type FormantOverrides } from "./locus.js";
export declare class RenderState {
    freq1data: Uint8Array;
    freq2data: Uint8Array;
    freq3data: Uint8Array;
    pitches: Uint8Array<ArrayBuffer>;
    frequency1: Uint8Array<ArrayBuffer>;
    frequency2: Uint8Array<ArrayBuffer>;
    frequency3: Uint8Array<ArrayBuffer>;
    amplitude1: Uint8Array<ArrayBuffer>;
    amplitude2: Uint8Array<ArrayBuffer>;
    amplitude3: Uint8Array<ArrayBuffer>;
    sampledConsonantFlag: Uint8Array<ArrayBuffer>;
    framePhoneme: Uint8Array<ArrayBuffer>;
    buffer: Uint8Array;
    bufferpos: number;
    private autoGrow;
    private oldTimetableIndex;
    enhancedSamples: number[];
    private rngState;
    speed: number;
    pitch: number;
    singmode: boolean;
    phonemeIndexOutput: Uint8Array<ArrayBuffer>;
    stressOutput: Uint8Array<ArrayBuffer>;
    phonemeLengthOutput: Uint8Array<ArrayBuffer>;
    constructor(speed: number, pitch: number, mouth: number, throat: number, singmode: boolean, bufferBytes?: number, formantOverrides?: FormantOverrides);
    sampleCount(): number;
    getSamples(): Uint8Array;
    getEnhancedSamples(): Float32Array;
    private nextNoise;
    private output8BitAry;
    private output8Bit;
    private readTable;
    private writeTable;
    private setMouthThroat;
    private addInflection;
    private renderSampleAt;
    private prepareFrames;
    prepareKlattFrames(): KlattFrames | null;
    render(): void;
    /**
     * Enhanced renderer implementing roadmap Phases 3–5:
     * - Linear parameter interpolation between frames
     * - 2x oversampling with 3-tap [0.25, 0.5, 0.25] FIR anti-aliasing filter
     * - Deterministic xorshift32 shaped fricative noise with 1.5 ms envelopes
     */
    renderEnhanced(): void;
}
