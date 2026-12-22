/**
 * Deterministic prosody cleanup for Enhanced mode.
 * - Converts '!' into '.' so SAM applies statement inflection.
 * - Ensures clean spacing around clause/sentence punctuation.
 * - Collapses redundant whitespace while keeping valid SAM phoneme codes.
 */
export declare function enhanceProsody(phonemes: string): string;
