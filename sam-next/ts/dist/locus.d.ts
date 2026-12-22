/**
 * Consonant F1/F2 Locus Substitution data & helpers grounded in:
 * http://localhost:8080/Formants/locusXMX/index.html
 * (한태동 『세종대의 음성학』 그림 82 / 표 26 vs SAM 1982 RenderTabs.h)
 */
export declare const SAM_HZ_PER_STEP = 27.34;
export declare function hzToSamByte(hz: number): number;
export declare function samByteToHz(byte: number): number;
export type ConsonantGroupId = "labial" | "glottal" | "semidental" | "dental" | "velar" | "liquid" | "alveolar";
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
export declare const CONSONANT_GROUPS: readonly ConsonantGroupMeta[];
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
export declare const SAM_CONSONANT_POINTS: readonly SamConsonantPoint[];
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
export declare function buildPresetOverrides(preset: LocusPreset): FormantOverrides;
export declare function buildGroupOverrides(configs: GroupOverrideConfig[]): FormantOverrides;
export declare function applyFormantOverrides(freq1: Uint8Array, freq2: Uint8Array, overrides?: FormantOverrides): void;
export interface ContrastStimulus {
    id: string;
    label: string;
    kind: "CV" | "VC";
    phonemes: string;
    description: string;
}
export declare const CONTRAST_STIMULI: readonly ContrastStimulus[];
