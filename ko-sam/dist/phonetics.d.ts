import type { ConsonantGroupId, FormantTriple, MannerType, PhonationType } from "./types.js";
/** Effective SAM (1982) phase-increment step in Hz (7000 / 256 ≈ 27.34 Hz). */
export declare const SAM_HZ_PER_STEP = 27.34;
export declare function hzToSamByte(hz: number): number;
export declare function samByteToHz(byte: number): number;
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
export declare const CONSONANT_GROUP_ORDER: readonly ConsonantGroupId[];
/**
 * 7대 자음군 ↔ 7대 기본모음(속모음·유사모음·공동모음) 마스터 테이블
 * 출처: 한태동 『세종대의 음성학』 (원저 p. 111 §2.2.3.3, p. 150 그림 82, pp. 157–158 표 25·26)
 * 비교: SAM (1982) src/RenderTabs.h (× 27.34 Hz 환산) — locusXMX 표 3 · 그림 2
 */
export declare const CONSONANT_GROUPS: Record<ConsonantGroupId, ConsonantGroupSpec>;
export declare const PHONATION_LABELS: Record<PhonationType, {
    ko: string;
    hanja: string;
    short: string;
}>;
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
export declare const CONSONANT_SPECS: Record<string, ConsonantSpec>;
export declare function getConsonantGroup(jamo: string | null, position: "onset" | "coda"): ConsonantGroupId | null;
export declare function getConsonantManner(jamo: string | null, position: "onset" | "coda"): MannerType;
export interface VowelSpec {
    jamo: string;
    ipa: string;
    acoustic: FormantTriple;
    hanPure900?: FormantTriple;
    glideFrom?: FormantTriple;
    glideRatio?: number;
    isFront: boolean;
}
export declare const BASIC_7_VOWELS: readonly string[];
/**
 * 현대 한국어 21모음 + 중세국어 아래아(ㆍ) 포먼트 데이터
 * - `acoustic`: 현대 한국어 성인 남성 표준 모음 포먼트 (F1, F2, F3 Hz)
 * - `hanPure900`: 한태동 『세종대의 음성학』 그림 82 900 Hz 역대위 7대 기본모음 좌표
 */
export declare const VOWEL_SPECS: Record<string, VowelSpec>;
export declare function isFrontVowel(vowel: string): boolean;
