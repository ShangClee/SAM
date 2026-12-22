export interface PronunciationConfig {
    expandNumbers?: boolean;
    expandAbbreviations?: boolean;
    exceptions?: Record<string, string>;
}
export declare const DEFAULT_EXCEPTIONS: Readonly<Record<string, string>>;
export declare function numberToWords(n: number): string;
/**
 * Normalize text for Enhanced mode (quotes/dashes, currency, percentages,
 * decimals, numbers/years, abbreviations, and exception dictionary).
 */
export declare function normalizeText(text: string, config?: PronunciationConfig): string;
