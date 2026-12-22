/**
 * Deterministic prosody cleanup for Enhanced mode.
 * - Converts '!' into '.' so SAM applies statement inflection.
 * - Ensures clean spacing around clause/sentence punctuation.
 * - Collapses redundant whitespace while keeping valid SAM phoneme codes.
 */
export function enhanceProsody(phonemes) {
    let out = "";
    let prevSpace = true;
    for (let i = 0; i < phonemes.length; i++) {
        const ch = phonemes[i];
        if (ch === "!") {
            if (!prevSpace && out.length > 0) {
                out += ". ";
                prevSpace = true;
            }
        }
        else if (ch === "," || ch === "." || ch === "?" || ch === "-") {
            while (out.endsWith(" ")) {
                out = out.slice(0, -1);
            }
            out += ch + " ";
            prevSpace = true;
        }
        else if (/\s/.test(ch)) {
            if (!prevSpace) {
                out += " ";
                prevSpace = true;
            }
        }
        else {
            out += ch;
            prevSpace = false;
        }
    }
    return out.trim();
}
