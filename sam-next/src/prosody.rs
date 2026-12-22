/// Deterministic prosody cleanup for Enhanced mode.
/// - Converts `!` to `.` so SAM applies statement inflection instead of rejecting it.
/// - Ensures clean spacing around clause/sentence punctuation (`,`, `.`, `?`, `-`).
/// - Collapses repeated spaces while preserving valid SAM phoneme codes.
pub fn enhance_prosody(phonemes: &str) -> String {
    let mut out = String::with_capacity(phonemes.len() + 8);
    let mut prev_space = true;

    for ch in phonemes.chars() {
        match ch {
            '!' => {
                if !prev_space && !out.is_empty() {
                    out.push('.');
                    out.push(' ');
                    prev_space = true;
                }
            }
            ',' | '.' | '?' | '-' => {
                // Trim trailing space immediately before punctuation for natural timing
                while out.ends_with(' ') {
                    out.pop();
                }
                out.push(ch);
                out.push(' ');
                prev_space = true;
            }
            c if c.is_ascii_whitespace() => {
                if !prev_space {
                    out.push(' ');
                    prev_space = true;
                }
            }
            c => {
                out.push(c);
                prev_space = false;
            }
        }
    }

    out.trim().to_string()
}
