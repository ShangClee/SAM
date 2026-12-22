export const NEURAL_MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
export const NEURAL_SAMPLE_RATE = 24_000;
export const KOKORO_WEB_CDN =
  "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";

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

export const NEURAL_VOICES: readonly NeuralVoiceInfo[] = [
  { id: "af_heart", label: "Heart — US Female", language: "en-US", gender: "female" },
  { id: "af_bella", label: "Bella — US Female", language: "en-US", gender: "female" },
  { id: "af_sky", label: "Sky — US Female", language: "en-US", gender: "female" },
  { id: "af_nicole", label: "Nicole — US Female", language: "en-US", gender: "female" },
  { id: "am_adam", label: "Adam — US Male", language: "en-US", gender: "male" },
  { id: "am_michael", label: "Michael — US Male", language: "en-US", gender: "male" },
  { id: "bf_emma", label: "Emma — UK Female", language: "en-GB", gender: "female" },
  { id: "bm_george", label: "George — UK Male", language: "en-GB", gender: "male" },
];

/**
 * Map SAM's speed slider (0..255, default 72, lower = faster) to Kokoro's
 * speaking rate multiplier clamped to [0.5, 2.0] (72 -> 1.0, 36 -> 2.0, 144 -> 0.5).
 */
export function mapSamSpeedToNeuralSpeed(samSpeed: number): number {
  const clamped = Math.max(20, Math.min(200, Number.isFinite(samSpeed) ? samSpeed : 72));
  const raw = 72 / clamped;
  const bounded = Math.max(0.5, Math.min(2.0, raw));
  return Math.round(bounded * 100) / 100;
}
