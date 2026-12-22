export { DEFAULT_ENHANCE_OPTIONS, KLATT_ENHANCE_OPTIONS, NATIVE_SAMPLE_RATE, encodeWavI16, encodeWavU8, enhanceAudio, enhanceFloat32, enhanceFloat32WithRate, pcmU8ToFloat32, resampleLinear, } from "./audio.js";
export { SamError } from "./error.js";
export { AntiResonator, BiquadResonator, KLATT_SAMPLE_RATE, KlattSynth, rosenbergDeriv, } from "./klatt.js";
export { CONSONANT_GROUPS, CONTRAST_STIMULI, SAM_CONSONANT_POINTS, SAM_HZ_PER_STEP, applyFormantOverrides, buildGroupOverrides, buildPresetOverrides, hzToSamByte, samByteToHz, } from "./locus.js";
export { KOKORO_WEB_CDN, NEURAL_MODEL_ID, NEURAL_SAMPLE_RATE, NEURAL_VOICES, mapSamSpeedToNeuralSpeed, } from "./neural.js";
export { DEFAULT_EXCEPTIONS, normalizeText, numberToWords, } from "./pronunciation.js";
export { enhanceProsody } from "./prosody.js";
export { textToPhonemes } from "./reciter.js";
export { SamPipeline, chunkText, synthesize, synthesizeWithMode, } from "./sam.js";
export const VOICE_PRESETS = {
    sam: { speed: 72, pitch: 64, mouth: 128, throat: 128, singmode: false },
    elf: { speed: 72, pitch: 64, mouth: 160, throat: 110, singmode: false },
    robot: { speed: 92, pitch: 60, mouth: 190, throat: 190, singmode: false },
    stuffy: { speed: 82, pitch: 72, mouth: 105, throat: 110, singmode: false },
    lady: { speed: 82, pitch: 32, mouth: 145, throat: 145, singmode: false },
    et: { speed: 100, pitch: 64, mouth: 200, throat: 150, singmode: false },
};
