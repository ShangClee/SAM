import type { PhonologyLog, SyllableUnit } from "./types.js";
export declare function normalizeKoreanText(text: string): string;
export declare function composeHangul(onset: string | null, vowel: string, coda: string | null): string;
export declare function decomposeHangulChar(ch: string): {
    onset: string;
    vowel: string;
    coda: string | null;
} | null;
export declare function parseKoreanText(text: string, applyPhonology?: boolean): {
    normalizedText: string;
    syllables: SyllableUnit[];
    logs: PhonologyLog[];
};
export declare function isValidVowel(v: string): boolean;
