import type {
  ConsonantGroupId,
  FormantTriple,
  MannerType,
  PhonationType,
} from "./types.js";

/** Effective SAM (1982) phase-increment step in Hz (7000 / 256 ≈ 27.34 Hz). */
export const SAM_HZ_PER_STEP = 27.34;

export function hzToSamByte(hz: number): number {
  if (!Number.isFinite(hz)) return 1;
  return Math.max(1, Math.min(255, Math.round(hz / SAM_HZ_PER_STEP)));
}

export function samByteToHz(byte: number): number {
  return Math.round(byte * SAM_HZ_PER_STEP);
}

export interface ConsonantGroupSpec {
  id: ConsonantGroupId;
  nameKo: string;
  nameHanja: string;
  fiveTone: string;
  orderIndex: number;
  jamo: readonly string[];
  displayJamo: string;
  pseudoVowel: string;
  pseudoVowelLabel: string;
  hanCoords: FormantTriple;
  samLocus: FormantTriple;
  samLocusBack?: FormantTriple;
  samLocusRef: string;
  nasalZeroHz: number;
  burst: {
    f1: number;
    bw1: number;
    f2: number;
    bw2: number;
  };
  unsolved: boolean;
  noteKo: string;
}

export const CONSONANT_GROUP_ORDER: readonly ConsonantGroupId[] = [
  "labial",
  "glottal",
  "semidental",
  "dental",
  "velar",
  "liquid",
  "alveolar",
];

/**
 * 7대 자음군 ↔ 7대 기본모음(속모음·유사모음·공동모음) 마스터 테이블
 * 출처: 한태동 『세종대의 음성학』 (원저 p. 111 §2.2.3.3, p. 150 그림 82, pp. 157–158 표 25·26)
 * 비교: SAM (1982) src/RenderTabs.h (× 27.34 Hz 환산) — locusXMX 표 3 · 그림 2
 */
export const CONSONANT_GROUPS: Record<ConsonantGroupId, ConsonantGroupSpec> = {
  labial: {
    id: "labial",
    nameKo: "순음",
    nameHanja: "脣音",
    fiveTone: "宮",
    orderIndex: 0,
    jamo: ["ㅁ", "ㅂ", "ㅍ", "ㅃ", "ㅱ", "ㅸ", "ㆄ"],
    displayJamo: "ㅁ·ㅂ·ㅍ·ㅃ",
    pseudoVowel: "ㅏ",
    pseudoVowelLabel: "〈ㅏ〉",
    hanCoords: { f1: 780, f2: 1000, f3: 2400 },
    samLocus: { f1: 164, f2: 711, f3: 2215 },
    samLocusRef: "P/B/F (6,26,81) · M (6,46,81)",
    nasalZeroHz: 950,
    burst: { f1: 900, bw1: 480, f2: 1600, bw2: 700 },
    unsolved: false,
    noteKo: "양순음 최저 F2 대역 일치. SAM은 폐쇄음 F1=164 Hz 바닥, 한태동 〈ㅏ〉는 F1=780 Hz.",
  },
  glottal: {
    id: "glottal",
    nameKo: "후음",
    nameHanja: "喉音",
    fiveTone: "羽",
    orderIndex: 1,
    jamo: ["ㅇ", "ㆆ", "ㅎ", "ㆅ"],
    displayJamo: "ㅇ·ㆆ·ㅎ·ㆅ",
    pseudoVowel: "ㆍ",
    pseudoVowelLabel: "〈ㆍ〉",
    hanCoords: { f1: 710, f2: 1100, f3: 2500 },
    samLocus: { f1: 410, f2: 1500, f3: 2400 },
    samLocusRef: "Q (17,67,91) · /H (14,73,93) · /X (16,37,82)",
    nasalZeroHz: 1100,
    burst: { f1: 1400, bw1: 1200, f2: 2800, bw2: 1500 },
    unsolved: false,
    noteKo: "초성 ㅇ/ㅎ는 후음 〈ㆍ〉. 종성 ㅇ([ŋ])은 아음(velar) 〈ㅡ〉로 매핑됨.",
  },
  semidental: {
    id: "semidental",
    nameKo: "반치음",
    nameHanja: "半齒音",
    fiveTone: "變商",
    orderIndex: 2,
    jamo: ["ㅿ"],
    displayJamo: "ㅿ",
    pseudoVowel: "ㅗ",
    pseudoVowelLabel: "〈ㅗ〉*",
    hanCoords: { f1: 660, f2: 1270, f3: 2550 },
    samLocus: { f1: 246, f2: 1394, f3: 2543 },
    samLocusRef: "Z (9,51,93) · ZH (10,66,103)",
    nasalZeroHz: 1300,
    burst: { f1: 4800, bw1: 1200, f2: 3200, bw2: 950 },
    unsolved: true,
    noteKo: "900 Hz 역대위 7음계 변상 화음 공명 배정 (원저 p. 111·158 未解明 표기).",
  },
  dental: {
    id: "dental",
    nameKo: "치음",
    nameHanja: "齒音",
    fiveTone: "商",
    orderIndex: 3,
    jamo: ["ㅅ", "ㅈ", "ㅊ", "ㅆ", "ㅉ"],
    displayJamo: "ㅅ·ㅈ·ㅊ·ㅆ·ㅉ",
    pseudoVowel: "ㅓ",
    pseudoVowelLabel: "〈ㅓ〉",
    hanCoords: { f1: 600, f2: 1400, f3: 2650 },
    samLocus: { f1: 164, f2: 1996, f3: 2761 },
    samLocusRef: "S (6,73,99) · SH/CH (6,79,106) · J (6,66,121)",
    nasalZeroHz: 1500,
    burst: { f1: 5800, bw1: 1300, f2: 3800, bw2: 1000 },
    unsolved: false,
    noteKo: "한태동 〈ㅓ〉(F2=1400 Hz)는 SAM 치찰음(1805–2160 Hz)보다 낮게 배치됨.",
  },
  velar: {
    id: "velar",
    nameKo: "아음",
    nameHanja: "牙音",
    fiveTone: "角",
    orderIndex: 4,
    jamo: ["ㆁ", "ㄱ", "ㅋ", "ㄲ"],
    displayJamo: "ㆁ·ㄱ·ㅋ·ㄲ (+종성ㅇ)",
    pseudoVowel: "ㅡ",
    pseudoVowelLabel: "〈ㅡ〉",
    hanCoords: { f1: 540, f2: 1600, f3: 2500 },
    samLocus: { f1: 164, f2: 2980, f3: 2761 },
    samLocusBack: { f1: 164, f2: 2297, f3: 2570 },
    samLocusRef: "K/G (6,109–110) · KX/GX (6,84) · NX (6,86)",
    nasalZeroHz: 2150,
    burst: { f1: 2150, bw1: 650, f2: 3100, bw2: 900 },
    unsolved: false,
    noteKo: "핵심 차이점: SAM은 전·후설 분화(K/KX, G/GX), 한태동은 〈ㅡ〉 단일 통합.",
  },
  liquid: {
    id: "liquid",
    nameKo: "반설음",
    nameHanja: "半舌音",
    fiveTone: "變徵",
    orderIndex: 5,
    jamo: ["ㄹ"],
    displayJamo: "ㄹ",
    pseudoVowel: "ㅜ",
    pseudoVowelLabel: "〈ㅜ〉*",
    hanCoords: { f1: 480, f2: 1800, f3: 2400 },
    samLocus: { f1: 383, f2: 1150, f3: 2600 },
    samLocusRef: "L (14,30,110) · R (18,50,60)",
    nasalZeroHz: 2100,
    burst: { f1: 2800, bw1: 900, f2: 4100, bw2: 1200 },
    unsolved: true,
    noteKo: "그림 82의 〈ㅜ〉는 F2=1800 Hz 고영역 배치로 dark L(820 Hz)과 대조 (원저 未解明).",
  },
  alveolar: {
    id: "alveolar",
    nameKo: "설음",
    nameHanja: "舌音",
    fiveTone: "徵",
    orderIndex: 6,
    jamo: ["ㄴ", "ㄷ", "ㅌ", "ㄸ"],
    displayJamo: "ㄴ·ㄷ·ㅌ·ㄸ",
    pseudoVowel: "ㅣ",
    pseudoVowelLabel: "〈ㅣ〉",
    hanCoords: { f1: 440, f2: 2150, f3: 2950 },
    samLocus: { f1: 164, f2: 1805, f3: 3308 },
    samLocusRef: "T/D/TH (6,66,121) · N/DX (6,54,121)",
    nasalZeroHz: 1550,
    burst: { f1: 3900, bw1: 950, f2: 5600, bw2: 1200 },
    unsolved: false,
    noteKo: "한태동 설음은 최고 F2(2150 Hz) 〈ㅣ〉, SAM 치경음은 중간 로커스(1476–1805 Hz).",
  },
};

export const PHONATION_LABELS: Record<
  PhonationType,
  { ko: string; hanja: string; short: string }
> = {
  jeoncheong: { ko: "전청 (예사)", hanja: "全淸", short: "전청" },
  chacheong: { ko: "차청 (거센)", hanja: "次淸", short: "차청" },
  jeontak: { ko: "전탁 (된)", hanja: "全濁", short: "전탁" },
  bulcheongbultak: { ko: "불청불탁 (울림)", hanja: "不淸不濁", short: "울림" },
};

export interface ConsonantSpec {
  jamo: string;
  group: ConsonantGroupId;
  codaGroup?: ConsonantGroupId;
  phonation: PhonationType;
  manner: MannerType;
  codaManner?: MannerType;
  fric1Hz: number;
  fric1Bw: number;
  fric2Hz: number;
  fric2Bw: number;
}

export const CONSONANT_SPECS: Record<string, ConsonantSpec> = {
  // 순음 (Labial)
  "ㅁ": {
    jamo: "ㅁ", group: "labial", phonation: "bulcheongbultak", manner: "nasal",
    fric1Hz: 900, fric1Bw: 480, fric2Hz: 1600, fric2Bw: 700,
  },
  "ㅂ": {
    jamo: "ㅂ", group: "labial", phonation: "jeoncheong", manner: "stop",
    fric1Hz: 900, fric1Bw: 480, fric2Hz: 1700, fric2Bw: 750,
  },
  "ㅍ": {
    jamo: "ㅍ", group: "labial", phonation: "chacheong", manner: "stop",
    fric1Hz: 950, fric1Bw: 520, fric2Hz: 1800, fric2Bw: 800,
  },
  "ㅃ": {
    jamo: "ㅃ", group: "labial", phonation: "jeontak", manner: "stop",
    fric1Hz: 920, fric1Bw: 450, fric2Hz: 1650, fric2Bw: 680,
  },
  "ㅱ": {
    jamo: "ㅱ", group: "labial", phonation: "bulcheongbultak", manner: "nasal",
    fric1Hz: 900, fric1Bw: 500, fric2Hz: 1600, fric2Bw: 750,
  },
  "ㅸ": {
    jamo: "ㅸ", group: "labial", phonation: "bulcheongbultak", manner: "fricative",
    fric1Hz: 2100, fric1Bw: 1400, fric2Hz: 4800, fric2Bw: 1700,
  },
  "ㆄ": {
    jamo: "ㆄ", group: "labial", phonation: "chacheong", manner: "fricative",
    fric1Hz: 2200, fric1Bw: 1400, fric2Hz: 5200, fric2Bw: 1700,
  },

  // 후음 (Glottal) — 주의: 종성 ㅇ([ŋ])은 velar(아음)으로 분류
  "ㅇ": {
    jamo: "ㅇ", group: "glottal", codaGroup: "velar",
    phonation: "bulcheongbultak", manner: "zero", codaManner: "nasal",
    fric1Hz: 1400, fric1Bw: 1200, fric2Hz: 2800, fric2Bw: 1500,
  },
  "ㆆ": {
    jamo: "ㆆ", group: "glottal", phonation: "jeoncheong", manner: "stop",
    fric1Hz: 1400, fric1Bw: 1000, fric2Hz: 2800, fric2Bw: 1300,
  },
  "ㅎ": {
    jamo: "ㅎ", group: "glottal", phonation: "chacheong", manner: "glottal_fric",
    fric1Hz: 1400, fric1Bw: 1200, fric2Hz: 2800, fric2Bw: 1500,
  },
  "ㆅ": {
    jamo: "ㆅ", group: "glottal", phonation: "jeontak", manner: "glottal_fric",
    fric1Hz: 1500, fric1Bw: 1100, fric2Hz: 3000, fric2Bw: 1400,
  },

  // 반치음 (Semidental)
  "ㅿ": {
    jamo: "ㅿ", group: "semidental", phonation: "bulcheongbultak", manner: "fricative",
    fric1Hz: 4800, fric1Bw: 1200, fric2Hz: 3200, fric2Bw: 950,
  },

  // 치음 (Dental / Sibilant & Affricate)
  "ㅅ": {
    jamo: "ㅅ", group: "dental", phonation: "jeoncheong", manner: "fricative",
    fric1Hz: 6000, fric1Bw: 1250, fric2Hz: 4200, fric2Bw: 950,
  },
  "ㅆ": {
    jamo: "ㅆ", group: "dental", phonation: "jeontak", manner: "fricative",
    fric1Hz: 6300, fric1Bw: 1150, fric2Hz: 4400, fric2Bw: 900,
  },
  "ㅈ": {
    jamo: "ㅈ", group: "dental", phonation: "jeoncheong", manner: "affricate",
    fric1Hz: 3400, fric1Bw: 950, fric2Hz: 5200, fric2Bw: 1100,
  },
  "ㅊ": {
    jamo: "ㅊ", group: "dental", phonation: "chacheong", manner: "affricate",
    fric1Hz: 3500, fric1Bw: 1000, fric2Hz: 5400, fric2Bw: 1150,
  },
  "ㅉ": {
    jamo: "ㅉ", group: "dental", phonation: "jeontak", manner: "affricate",
    fric1Hz: 3600, fric1Bw: 900, fric2Hz: 5300, fric2Bw: 1050,
  },

  // 아음 (Velar)
  "ㆁ": {
    jamo: "ㆁ", group: "velar", phonation: "bulcheongbultak", manner: "nasal",
    fric1Hz: 2150, fric1Bw: 650, fric2Hz: 3100, fric2Bw: 900,
  },
  "ㄱ": {
    jamo: "ㄱ", group: "velar", phonation: "jeoncheong", manner: "stop",
    fric1Hz: 2150, fric1Bw: 650, fric2Hz: 3100, fric2Bw: 900,
  },
  "ㅋ": {
    jamo: "ㅋ", group: "velar", phonation: "chacheong", manner: "stop",
    fric1Hz: 2250, fric1Bw: 700, fric2Hz: 3250, fric2Bw: 950,
  },
  "ㄲ": {
    jamo: "ㄲ", group: "velar", phonation: "jeontak", manner: "stop",
    fric1Hz: 2200, fric1Bw: 600, fric2Hz: 3150, fric2Bw: 850,
  },

  // 반설음 (Liquid)
  "ㄹ": {
    jamo: "ㄹ", group: "liquid", phonation: "bulcheongbultak", manner: "liquid",
    fric1Hz: 2800, fric1Bw: 900, fric2Hz: 4100, fric2Bw: 1200,
  },

  // 설음 (Alveolar)
  "ㄴ": {
    jamo: "ㄴ", group: "alveolar", phonation: "bulcheongbultak", manner: "nasal",
    fric1Hz: 3900, fric1Bw: 950, fric2Hz: 5600, fric2Bw: 1200,
  },
  "ㄷ": {
    jamo: "ㄷ", group: "alveolar", phonation: "jeoncheong", manner: "stop",
    fric1Hz: 3900, fric1Bw: 950, fric2Hz: 5600, fric2Bw: 1200,
  },
  "ㅌ": {
    jamo: "ㅌ", group: "alveolar", phonation: "chacheong", manner: "stop",
    fric1Hz: 4050, fric1Bw: 1000, fric2Hz: 5800, fric2Bw: 1250,
  },
  "ㄸ": {
    jamo: "ㄸ", group: "alveolar", phonation: "jeontak", manner: "stop",
    fric1Hz: 3950, fric1Bw: 900, fric2Hz: 5700, fric2Bw: 1150,
  },
};

export function getConsonantGroup(
  jamo: string | null,
  position: "onset" | "coda",
): ConsonantGroupId | null {
  if (!jamo) return null;
  const spec = CONSONANT_SPECS[jamo];
  if (!spec) return null;
  if (position === "coda" && spec.codaGroup) return spec.codaGroup;
  return spec.group;
}

export function getConsonantManner(
  jamo: string | null,
  position: "onset" | "coda",
): MannerType {
  if (!jamo) return "zero";
  const spec = CONSONANT_SPECS[jamo];
  if (!spec) return "zero";
  if (position === "coda" && spec.codaManner) return spec.codaManner;
  return spec.manner;
}

export interface VowelSpec {
  jamo: string;
  ipa: string;
  acoustic: FormantTriple;
  hanPure900?: FormantTriple;
  glideFrom?: FormantTriple;
  glideRatio?: number;
  isFront: boolean;
}

export const BASIC_7_VOWELS: readonly string[] = [
  "ㅏ",
  "ㆍ",
  "ㅗ",
  "ㅓ",
  "ㅡ",
  "ㅜ",
  "ㅣ",
];

/**
 * 현대 한국어 21모음 + 중세국어 아래아(ㆍ) 포먼트 데이터
 * - `acoustic`: 현대 한국어 성인 남성 표준 모음 포먼트 (F1, F2, F3 Hz)
 * - `hanPure900`: 한태동 『세종대의 음성학』 그림 82 900 Hz 역대위 7대 기본모음 좌표
 */
export const VOWEL_SPECS: Record<string, VowelSpec> = {
  // 7대 기본모음 (그림 82)
  "ㅏ": {
    jamo: "ㅏ", ipa: "a",
    acoustic: { f1: 750, f2: 1150, f3: 2550 },
    hanPure900: { f1: 780, f2: 1000, f3: 2400 },
    isFront: false,
  },
  "ㆍ": {
    jamo: "ㆍ", ipa: "ʌ/ɒ",
    acoustic: { f1: 690, f2: 1080, f3: 2500 },
    hanPure900: { f1: 710, f2: 1100, f3: 2500 },
    isFront: false,
  },
  "ㅗ": {
    jamo: "ㅗ", ipa: "o",
    acoustic: { f1: 420, f2: 860, f3: 2450 },
    hanPure900: { f1: 660, f2: 1270, f3: 2550 },
    isFront: false,
  },
  "ㅓ": {
    jamo: "ㅓ", ipa: "ʌ",
    acoustic: { f1: 580, f2: 1050, f3: 2550 },
    hanPure900: { f1: 600, f2: 1400, f3: 2650 },
    isFront: false,
  },
  "ㅡ": {
    jamo: "ㅡ", ipa: "ɯ",
    acoustic: { f1: 350, f2: 1380, f3: 2450 },
    hanPure900: { f1: 540, f2: 1600, f3: 2500 },
    isFront: false,
  },
  "ㅜ": {
    jamo: "ㅜ", ipa: "u",
    acoustic: { f1: 320, f2: 820, f3: 2300 },
    hanPure900: { f1: 480, f2: 1800, f3: 2400 },
    isFront: false,
  },
  "ㅣ": {
    jamo: "ㅣ", ipa: "i",
    acoustic: { f1: 280, f2: 2260, f3: 3000 },
    hanPure900: { f1: 440, f2: 2150, f3: 2950 },
    isFront: true,
  },

  // 현대 단모음 (ㅐ, ㅔ, ㅚ, ㅟ)
  "ㅐ": {
    jamo: "ㅐ", ipa: "ɛ",
    acoustic: { f1: 590, f2: 1850, f3: 2580 },
    isFront: true,
  },
  "ㅔ": {
    jamo: "ㅔ", ipa: "e",
    acoustic: { f1: 480, f2: 1960, f3: 2620 },
    isFront: true,
  },
  "ㅚ": {
    jamo: "ㅚ", ipa: "we/ø",
    acoustic: { f1: 450, f2: 1800, f3: 2500 },
    glideFrom: { f1: 350, f2: 850, f3: 2350 },
    glideRatio: 0.3,
    isFront: true,
  },
  "ㅟ": {
    jamo: "ㅟ", ipa: "wi/y",
    acoustic: { f1: 300, f2: 2180, f3: 2850 },
    glideFrom: { f1: 330, f2: 830, f3: 2300 },
    glideRatio: 0.32,
    isFront: true,
  },

  // 이중모음 (y-계열)
  "ㅑ": {
    jamo: "ㅑ", ipa: "ja",
    acoustic: { f1: 740, f2: 1200, f3: 2550 },
    glideFrom: { f1: 290, f2: 2200, f3: 2950 },
    glideRatio: 0.36,
    isFront: true,
  },
  "ㅒ": {
    jamo: "ㅒ", ipa: "jɛ",
    acoustic: { f1: 580, f2: 1880, f3: 2600 },
    glideFrom: { f1: 290, f2: 2240, f3: 2980 },
    glideRatio: 0.35,
    isFront: true,
  },
  "ㅕ": {
    jamo: "ㅕ", ipa: "jʌ",
    acoustic: { f1: 560, f2: 1120, f3: 2550 },
    glideFrom: { f1: 290, f2: 2200, f3: 2950 },
    glideRatio: 0.36,
    isFront: true,
  },
  "ㅖ": {
    jamo: "ㅖ", ipa: "je",
    acoustic: { f1: 470, f2: 1980, f3: 2650 },
    glideFrom: { f1: 280, f2: 2260, f3: 3000 },
    glideRatio: 0.35,
    isFront: true,
  },
  "ㅛ": {
    jamo: "ㅛ", ipa: "jo",
    acoustic: { f1: 420, f2: 880, f3: 2450 },
    glideFrom: { f1: 290, f2: 2200, f3: 2900 },
    glideRatio: 0.36,
    isFront: true,
  },
  "ㅠ": {
    jamo: "ㅠ", ipa: "ju",
    acoustic: { f1: 320, f2: 860, f3: 2350 },
    glideFrom: { f1: 280, f2: 2220, f3: 2950 },
    glideRatio: 0.36,
    isFront: true,
  },

  // 이중모음 (w-계열 & ㅢ)
  "ㅘ": {
    jamo: "ㅘ", ipa: "wa",
    acoustic: { f1: 740, f2: 1180, f3: 2550 },
    glideFrom: { f1: 360, f2: 820, f3: 2320 },
    glideRatio: 0.36,
    isFront: false,
  },
  "ㅙ": {
    jamo: "ㅙ", ipa: "wɛ",
    acoustic: { f1: 590, f2: 1850, f3: 2580 },
    glideFrom: { f1: 360, f2: 850, f3: 2350 },
    glideRatio: 0.35,
    isFront: true,
  },
  "ㅝ": {
    jamo: "ㅝ", ipa: "wʌ",
    acoustic: { f1: 570, f2: 1080, f3: 2550 },
    glideFrom: { f1: 340, f2: 810, f3: 2300 },
    glideRatio: 0.36,
    isFront: false,
  },
  "ㅞ": {
    jamo: "ㅞ", ipa: "we",
    acoustic: { f1: 480, f2: 1940, f3: 2620 },
    glideFrom: { f1: 350, f2: 830, f3: 2320 },
    glideRatio: 0.35,
    isFront: true,
  },
  "ㅢ": {
    jamo: "ㅢ", ipa: "ɰi",
    acoustic: { f1: 290, f2: 2220, f3: 2950 },
    glideFrom: { f1: 370, f2: 1360, f3: 2450 },
    glideRatio: 0.42,
    isFront: false,
  },
};

export function isFrontVowel(vowel: string): boolean {
  return VOWEL_SPECS[vowel]?.isFront ?? false;
}
