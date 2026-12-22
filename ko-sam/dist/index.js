import { computeAudioStats, postProcessFloat32 } from "./audio.js";
import { KLATT_SAMPLE_RATE, renderKlatt } from "./synth_klatt.js";
import { SAM82_SAMPLE_RATE, renderSam82 } from "./synth_sam82.js";
import { buildKoreanTimeline } from "./timeline.js";
export * from "./types.js";
export * from "./phonetics.js";
export * from "./korean_g2p.js";
export * from "./timeline.js";
export * from "./audio.js";
export * from "./analyze_real.js";
export { KLATT_SAMPLE_RATE, renderKlatt, rosenbergDeriv } from "./synth_klatt.js";
export { SAM82_SAMPLE_RATE, renderSam82 } from "./synth_sam82.js";
export const VOICE_PRESETS = [
    {
        id: "sejong-default",
        label: "표준 세종",
        options: {
            engine: "klatt",
            theory: "han-sejong",
            frameMs: 10,
            baseF0: 125,
            cvTransitionMs: 40,
            vcTransitionMs: 40,
            lockSymmetry: true,
            pseudoVowelWeight: 1.0,
            mouth: 128,
            throat: 128,
            singMode: false,
        },
    },
    {
        id: "sam82-retro",
        label: "SAM-82 레트로",
        options: {
            engine: "sam82",
            theory: "han-sejong",
            frameMs: 10,
            baseF0: 122,
            cvTransitionMs: 40,
            vcTransitionMs: 40,
            lockSymmetry: true,
            pseudoVowelWeight: 1.0,
            mouth: 128,
            throat: 128,
            singMode: false,
        },
    },
    {
        id: "bright-high",
        label: "맑은 고음",
        options: {
            engine: "klatt",
            theory: "han-sejong",
            frameMs: 10,
            baseF0: 215,
            cvTransitionMs: 36,
            vcTransitionMs: 36,
            lockSymmetry: true,
            pseudoVowelWeight: 1.0,
            mouth: 144,
            throat: 146,
            singMode: false,
        },
    },
    {
        id: "deep-low",
        label: "굵은 저음",
        options: {
            engine: "klatt",
            theory: "han-sejong",
            frameMs: 10,
            baseF0: 96,
            cvTransitionMs: 44,
            vcTransitionMs: 44,
            lockSymmetry: true,
            pseudoVowelWeight: 1.0,
            mouth: 118,
            throat: 114,
            singMode: false,
        },
    },
    {
        id: "pure-900hz",
        label: "900 Hz 순수 역대위",
        options: {
            engine: "klatt",
            theory: "han-pure-900",
            frameMs: 10,
            baseF0: 130,
            cvTransitionMs: 40,
            vcTransitionMs: 40,
            lockSymmetry: true,
            pseudoVowelWeight: 1.0,
            mouth: 128,
            throat: 128,
            singMode: false,
        },
    },
];
export const EXAMPLE_PRESETS = [
    {
        id: "symmetric-cvc",
        label: "대칭 CVC (7대 자음군)",
        text: "밥 닫 각 맘 난 강 랄",
    },
    {
        id: "phonation-4",
        label: "청탁 4계 대립",
        text: "불 풀 뿔 물 · 달 탈 딸 날 · 갈 칼 깔 앙",
    },
    {
        id: "greeting",
        label: "인사말",
        text: "안녕하세요? 한국어 음성 합성 시뮬레이터입니다.",
    },
    {
        id: "phonology",
        label: "음운변동 예시",
        text: "학교에서 국물과 국밥을 먹었습니다.",
    },
    {
        id: "hunmin",
        label: "훈민정음 서문",
        text: "나랏말싸미 듕귁에 달아",
    },
    {
        id: "scale-7",
        label: "900 Hz 7음계 역대위",
        text: "아 ㆍ 오 어 으 우 이",
    },
    {
        id: "unsolved-zr",
        label: "未解明 대조 (ㅿ·ㄹ)",
        text: "ㅿㅏ ㅿㅗ 라 알 랄",
    },
];
export function synthesizeKorean(text, opts = {}) {
    const timeline = buildKoreanTimeline(text, opts);
    const { options, frames } = timeline;
    if (options.engine === "sam82") {
        const raw = renderSam82(frames);
        const { peak, dcOffset } = computeAudioStats(raw.samplesF32);
        return {
            inputText: timeline.inputText,
            normalizedText: timeline.normalizedText,
            syllables: timeline.syllables,
            phonologyLogs: timeline.phonologyLogs,
            frames,
            sampleRate: SAM82_SAMPLE_RATE,
            samplesF32: raw.samplesF32,
            samplesU8: raw.samplesU8,
            durationSec: raw.samplesF32.length / SAM82_SAMPLE_RATE,
            peak,
            dcOffset,
            options,
        };
    }
    const rawF32 = renderKlatt(frames, options.throat, options.singMode);
    const processed = postProcessFloat32(rawF32, KLATT_SAMPLE_RATE);
    const { peak, dcOffset } = computeAudioStats(processed);
    return {
        inputText: timeline.inputText,
        normalizedText: timeline.normalizedText,
        syllables: timeline.syllables,
        phonologyLogs: timeline.phonologyLogs,
        frames,
        sampleRate: KLATT_SAMPLE_RATE,
        samplesF32: processed,
        durationSec: processed.length / KLATT_SAMPLE_RATE,
        peak,
        dcOffset,
        options,
    };
}
