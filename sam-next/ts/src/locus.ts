/**
 * Consonant F1/F2 Locus Substitution data & helpers grounded in:
 * http://localhost:8080/Formants/locusXMX/index.html
 * (한태동 『세종대의 음성학』 그림 82 / 표 26 vs SAM 1982 RenderTabs.h)
 */

export const SAM_HZ_PER_STEP = 27.34;

export function hzToSamByte(hz: number): number {
  return Math.max(1, Math.min(255, Math.round(hz / SAM_HZ_PER_STEP)));
}

export function samByteToHz(byte: number): number {
  return Math.round(byte * SAM_HZ_PER_STEP);
}

export type ConsonantGroupId =
  | "labial"
  | "glottal"
  | "semidental"
  | "dental"
  | "velar"
  | "liquid"
  | "alveolar";

export type LocusPreset = "sam" | "han-full" | "han-f2" | "han-f1";

export interface ConsonantGroupMeta {
  id: ConsonantGroupId;
  koreanName: string;
  hanja: string;
  consonants: string;
  hanVowel: string;
  uncertain?: boolean;
  hanF1Hz: number;
  hanF2Hz: number;
  phonemeIndices: number[];
  samPhonemeLabel: string;
  samBaselineNote: string;
  samBaselineF1Hz: number;
  samBaselineF2Hz: number;
  representativeIndex: number;
}

export const CONSONANT_GROUPS: readonly ConsonantGroupMeta[] = [
  {
    id: "labial",
    koreanName: "순음",
    hanja: "宮",
    consonants: "ㅁㅂㅍㅃ",
    hanVowel: "〈ㅏ〉",
    hanF1Hz: 780,
    hanF2Hz: 1000,
    phonemeIndices: [27, 34, 40, 54, 55, 56, 66, 67, 68],
    samPhonemeLabel: "P, B, F, M, V",
    samBaselineNote: "P/B/F: 164, 711 Hz · M: 164, 1258 Hz · V: 219, 1094 Hz",
    samBaselineF1Hz: 164,
    samBaselineF2Hz: 711,
    representativeIndex: 66,
  },
  {
    id: "glottal",
    koreanName: "후음",
    hanja: "羽",
    consonants: "ㅇㆆㅎㆅ",
    hanVowel: "〈ㆍ〉",
    hanF1Hz: 710,
    hanF2Hz: 1100,
    phonemeIndices: [31, 36, 37],
    samPhonemeLabel: "Q, /H, /X",
    samBaselineNote: "Q: 465, 1832 Hz · /H: 383, 1996 Hz · /X: 437, 1012 Hz",
    samBaselineF1Hz: 383,
    samBaselineF2Hz: 1996,
    representativeIndex: 36,
  },
  {
    id: "semidental",
    koreanName: "반치음",
    hanja: "變商",
    consonants: "ㅿ",
    hanVowel: "〈ㅗ〉",
    uncertain: true,
    hanF1Hz: 660,
    hanF2Hz: 1270,
    phonemeIndices: [38, 39],
    samPhonemeLabel: "Z, ZH",
    samBaselineNote: "Z: 246, 1394 Hz · ZH: 273, 1805 Hz",
    samBaselineF1Hz: 246,
    samBaselineF2Hz: 1394,
    representativeIndex: 38,
  },
  {
    id: "dental",
    koreanName: "치음",
    hanja: "商",
    consonants: "ㅅㅈㅊ",
    hanVowel: "〈ㅓ〉",
    hanF1Hz: 600,
    hanF2Hz: 1400,
    phonemeIndices: [32, 33, 42, 43, 44, 45, 46],
    samPhonemeLabel: "S, SH, CH, J",
    samBaselineNote: "S: 164, 1996 Hz · SH/CH: 164, 2160 Hz · J: 164, 1805 Hz",
    samBaselineF1Hz: 164,
    samBaselineF2Hz: 1996,
    representativeIndex: 32,
  },
  {
    id: "velar",
    koreanName: "아음",
    hanja: "角",
    consonants: "ㆁㄱㅋㄲ",
    hanVowel: "〈ㅡ〉",
    hanF1Hz: 540,
    hanF2Hz: 1600,
    phonemeIndices: [29, 60, 61, 62, 63, 64, 65, 72, 73, 74, 75, 76, 77],
    samPhonemeLabel: "K, G, KX, GX, NX",
    samBaselineNote: "K/G: 164, ~3000 Hz · KX/GX: 164, 2297 Hz · NX: 164, 2351 Hz",
    samBaselineF1Hz: 164,
    samBaselineF2Hz: 2980,
    representativeIndex: 72,
  },
  {
    id: "liquid",
    koreanName: "반설음",
    hanja: "變徵",
    consonants: "ㄹ",
    hanVowel: "〈ㅜ〉",
    uncertain: true,
    hanF1Hz: 480,
    hanF2Hz: 1800,
    phonemeIndices: [18, 19, 23, 24],
    samPhonemeLabel: "L, R, LX, RX",
    samBaselineNote: "L: 383, 820 Hz · R: 492, 1367 Hz",
    samBaselineF1Hz: 383,
    samBaselineF2Hz: 820,
    representativeIndex: 24,
  },
  {
    id: "alveolar",
    koreanName: "설음",
    hanja: "徵",
    consonants: "ㄴㄷㅌㄸ",
    hanVowel: "〈ㅣ〉",
    hanF1Hz: 440,
    hanF2Hz: 2150,
    phonemeIndices: [28, 30, 35, 41, 57, 58, 59, 69, 70, 71],
    samPhonemeLabel: "T, D, N, DX, TH, DH",
    samBaselineNote: "T/D/TH: 164, 1805 Hz · N/DX: 164, 1476 Hz",
    samBaselineF1Hz: 164,
    samBaselineF2Hz: 1805,
    representativeIndex: 69,
  },
];

export interface SamConsonantPoint {
  label: string;
  f2Hz: number;
  f1Hz: number;
  group: ConsonantGroupId;
  labelPos: "above" | "below" | "right" | "pair-gx-nx" | "pair-k-g" | "none";
}

/**
 * Complete set of 18 SAM (1982) RenderTabs.h consonant locus markers plotted in
 * locusXMX Figure 2 (× 27.34 Hz conversion).
 */
export const SAM_CONSONANT_POINTS: readonly SamConsonantPoint[] = [
  { label: "P/B/F", f2Hz: 711, f1Hz: 164, group: "labial", labelPos: "above" },
  { label: "L", f2Hz: 820, f1Hz: 383, group: "liquid", labelPos: "below" },
  { label: "/X", f2Hz: 1012, f1Hz: 437, group: "glottal", labelPos: "above" },
  { label: "V", f2Hz: 1094, f1Hz: 219, group: "labial", labelPos: "below" },
  { label: "M", f2Hz: 1258, f1Hz: 164, group: "labial", labelPos: "above" },
  { label: "R", f2Hz: 1367, f1Hz: 492, group: "liquid", labelPos: "below" },
  { label: "Z", f2Hz: 1394, f1Hz: 246, group: "semidental", labelPos: "below" },
  { label: "N/DX", f2Hz: 1476, f1Hz: 164, group: "alveolar", labelPos: "above" },
  { label: "T/D/TH/J", f2Hz: 1805, f1Hz: 164, group: "alveolar", labelPos: "above" },
  { label: "ZH", f2Hz: 1805, f1Hz: 273, group: "semidental", labelPos: "below" },
  { label: "Q", f2Hz: 1832, f1Hz: 465, group: "glottal", labelPos: "right" },
  { label: "S", f2Hz: 1996, f1Hz: 164, group: "dental", labelPos: "above" },
  { label: "/H", f2Hz: 1996, f1Hz: 383, group: "glottal", labelPos: "above" },
  { label: "SH/CH", f2Hz: 2160, f1Hz: 164, group: "dental", labelPos: "above" },
  { label: "GX/KX", f2Hz: 2297, f1Hz: 164, group: "velar", labelPos: "none" },
  { label: "NX", f2Hz: 2351, f1Hz: 164, group: "velar", labelPos: "pair-gx-nx" },
  { label: "K", f2Hz: 2980, f1Hz: 164, group: "velar", labelPos: "none" },
  { label: "G", f2Hz: 3007, f1Hz: 164, group: "velar", labelPos: "pair-k-g" },
];

export interface FormantOverride {
  f1Hz?: number | null;
  f2Hz?: number | null;
}

export type FormantOverrides = Record<number, FormantOverride>;

export interface GroupOverrideConfig {
  id: ConsonantGroupId;
  enabled: boolean;
  f1Hz: number | null;
  f2Hz: number | null;
}

export function buildPresetOverrides(preset: LocusPreset): FormantOverrides {
  const out: FormantOverrides = {};
  if (preset === "sam") return out;

  for (const g of CONSONANT_GROUPS) {
    const ov: FormantOverride = {
      f1Hz: preset === "han-full" || preset === "han-f1" ? g.hanF1Hz : null,
      f2Hz: preset === "han-full" || preset === "han-f2" ? g.hanF2Hz : null,
    };
    for (const idx of g.phonemeIndices) {
      out[idx] = { ...ov };
    }
  }
  return out;
}

export function buildGroupOverrides(
  configs: GroupOverrideConfig[],
): FormantOverrides {
  const out: FormantOverrides = {};
  for (const cfg of configs) {
    if (!cfg.enabled) continue;
    const meta = CONSONANT_GROUPS.find((g) => g.id === cfg.id);
    if (!meta) continue;
    for (const idx of meta.phonemeIndices) {
      out[idx] = {
        f1Hz:
          typeof cfg.f1Hz === "number" && Number.isFinite(cfg.f1Hz)
            ? cfg.f1Hz
            : null,
        f2Hz:
          typeof cfg.f2Hz === "number" && Number.isFinite(cfg.f2Hz)
            ? cfg.f2Hz
            : null,
      };
    }
  }
  return out;
}

export function applyFormantOverrides(
  freq1: Uint8Array,
  freq2: Uint8Array,
  overrides?: FormantOverrides,
): void {
  if (!overrides) return;
  for (const [key, ov] of Object.entries(overrides)) {
    const idx = Number(key);
    if (!Number.isInteger(idx) || idx < 0 || idx >= 80) continue;
    if (typeof ov.f1Hz === "number" && Number.isFinite(ov.f1Hz)) {
      freq1[idx] = hzToSamByte(ov.f1Hz);
    }
    if (typeof ov.f2Hz === "number" && Number.isFinite(ov.f2Hz)) {
      freq2[idx] = hzToSamByte(ov.f2Hz);
    }
  }
}

export interface ContrastStimulus {
  id: string;
  label: string;
  kind: "CV" | "VC";
  phonemes: string;
  description: string;
}

export const CONTRAST_STIMULI: readonly ContrastStimulus[] = [
  {
    id: "pa-ta-ka",
    label: "PA / TA / KA",
    kind: "CV",
    phonemes: "PAA4. TAA4. KAA4.",
    description: "Unvoiced stop place contrast (순음 / 설음 / 아음)",
  },
  {
    id: "ba-da-ga",
    label: "BA / DA / GA",
    kind: "CV",
    phonemes: "BAA4. DAA4. GAA4.",
    description: "Voiced stop place contrast (순음 / 설음 / 아음)",
  },
  {
    id: "pi-ti-ki",
    label: "PI / TI / KI",
    kind: "CV",
    phonemes: "PIY4. TIY4. KIY4.",
    description: "High-front vowel stop contrast (K/G front locus)",
  },
  {
    id: "pu-tu-ku",
    label: "PU / TU / KU",
    kind: "CV",
    phonemes: "PUW4. TUW4. KUW4.",
    description: "High-back rounded vowel stop contrast",
  },
  {
    id: "ma-na-nga",
    label: "MA / NA / NGA",
    kind: "CV",
    phonemes: "MAA4. NAA4. AENX4.",
    description: "Nasal place contrast (ㅁ / ㄴ / ㆁ)",
  },
  {
    id: "sa-sha-ha",
    label: "SA / SHA / HA",
    kind: "CV",
    phonemes: "SAA4. SHAA4. /HAA4.",
    description: "Fricative / glottal contrast (치음 / 후음)",
  },
  {
    id: "la-ra-da",
    label: "LA / RA / DA",
    kind: "CV",
    phonemes: "LAA4. RAA4. DAA4.",
    description: "Liquid vs. alveolar contrast (반설음 / 설음)",
  },
  {
    id: "ab-ad-ag",
    label: "AB / AD / AG",
    kind: "VC",
    phonemes: "AE4B. AE4D. AE4G.",
    description: "Voiced coda convergence (동국정운 종성 대조)",
  },
  {
    id: "ap-at-ak",
    label: "AP / AT / AK",
    kind: "VC",
    phonemes: "AE4P. AE4T. AE4K.",
    description: "Unvoiced coda convergence (동국정운 종성 대조)",
  },
  {
    id: "am-an-ang",
    label: "AM / AN / ANG",
    kind: "VC",
    phonemes: "AE4M. AE4N. AE4NX.",
    description: "Nasal coda convergence (ㅁ / ㄴ / ㆁ 종성)",
  },
];
