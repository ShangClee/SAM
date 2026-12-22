export declare const NEURAL_MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
export declare const NEURAL_SAMPLE_RATE = 24000;
export declare const KOKORO_WEB_CDN = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
export type NeuralDtype = "q8" | "q4" | "fp16" | "fp32";
export type NeuralDevice = "auto" | "webgpu" | "wasm";
export interface NeuralVoiceInfo {
    id: string;
    label: string;
    language: string;
    gender: string;
}
export interface NeuralProgressEvent {
    status: string;
    file?: string;
    progress?: number;
    loaded?: number;
    total?: number;
}
export interface NeuralAudioResult {
    audio: Float32Array;
    samplingRate: number;
    activeDevice: "webgpu" | "wasm";
    activeDtype: NeuralDtype;
}
export declare const NEURAL_VOICES: readonly NeuralVoiceInfo[];
/**
 * Map SAM's speed slider (0..255, default 72, lower = faster) to Kokoro's
 * speaking rate multiplier clamped to [0.5, 2.0] (72 -> 1.0, 36 -> 2.0, 144 -> 0.5).
 */
export declare function mapSamSpeedToNeuralSpeed(samSpeed: number): number;
