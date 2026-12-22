export {
  DEFAULT_ENHANCE_OPTIONS,
  KLATT_ENHANCE_OPTIONS,
  NATIVE_SAMPLE_RATE,
  encodeWavI16,
  encodeWavU8,
  enhanceAudio,
  enhanceFloat32,
  enhanceFloat32WithRate,
  pcmU8ToFloat32,
  resampleLinear,
  type EnhanceOptions,
} from "./audio.js";
export { SamError, type SamErrorCode } from "./error.js";
export {
  AntiResonator,
  BiquadResonator,
  KLATT_SAMPLE_RATE,
  KlattSynth,
  rosenbergDeriv,
  type KlattFrames,
} from "./klatt.js";
export {
  CONSONANT_GROUPS,
  CONTRAST_STIMULI,
  SAM_CONSONANT_POINTS,
  SAM_HZ_PER_STEP,
  applyFormantOverrides,
  buildGroupOverrides,
  buildPresetOverrides,
  hzToSamByte,
  samByteToHz,
  type ConsonantGroupId,
  type ConsonantGroupMeta,
  type ContrastStimulus,
  type FormantOverride,
  type FormantOverrides,
  type GroupOverrideConfig,
  type LocusPreset,
  type SamConsonantPoint,
} from "./locus.js";
export {
  KOKORO_WEB_CDN,
  NEURAL_MODEL_ID,
  NEURAL_SAMPLE_RATE,
  NEURAL_VOICES,
  mapSamSpeedToNeuralSpeed,
  type NeuralAudioResult,
  type NeuralDevice,
  type NeuralDtype,
  type NeuralProgressEvent,
  type NeuralVoiceInfo,
} from "./neural.js";
export {
  DEFAULT_EXCEPTIONS,
  normalizeText,
  numberToWords,
  type PronunciationConfig,
} from "./pronunciation.js";
export { enhanceProsody } from "./prosody.js";
export { textToPhonemes } from "./reciter.js";
export {
  SamPipeline,
  chunkText,
  synthesize,
  synthesizeWithMode,
  type AudioMode,
  type SynthesisOutput,
  type SynthesisResult,
  type VoiceParams,
} from "./sam.js";

import type { AudioMode, VoiceParams } from "./sam.js";

export type WebAudioMode = AudioMode | "neural";

export const VOICE_PRESETS: Record<string, VoiceParams> = {
  sam: { speed: 72, pitch: 64, mouth: 128, throat: 128, singmode: false },
  elf: { speed: 72, pitch: 64, mouth: 160, throat: 110, singmode: false },
  robot: { speed: 92, pitch: 60, mouth: 190, throat: 190, singmode: false },
  stuffy: { speed: 82, pitch: 72, mouth: 105, throat: 110, singmode: false },
  lady: { speed: 82, pitch: 32, mouth: 145, throat: 145, singmode: false },
  et: { speed: 100, pitch: 64, mouth: 200, throat: 150, singmode: false },
};
