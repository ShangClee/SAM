use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct PronunciationConfig {
    pub expand_numbers: bool,
    pub expand_abbreviations: bool,
    pub exceptions: HashMap<String, String>,
}

impl Default for PronunciationConfig {
    fn default() -> Self {
        let mut exceptions = HashMap::new();
        let defaults = [
            // Technical & modern terms
            ("SAM", "SAM"),
            ("WASM", "WAH ZUM"),
            ("API", "A P I"),
            ("JSON", "JAY SAWN"),
            ("HTTP", "H T T P"),
            ("HTTPS", "H T T P S"),
            ("USB", "U S B"),
            ("CPU", "C P U"),
            ("GPU", "G P U"),
            ("WIFI", "WHY FY"),
            ("GITHUB", "GIT HUB"),
            ("LINUX", "LIN UCKS"),
            ("RUST", "RUST"),
            ("TYPESCRIPT", "TYPE SCRIPT"),
            ("JAVASCRIPT", "JAVA SCRIPT"),
            ("HTML", "H T M L"),
            ("CSS", "C S S"),
            ("WAV", "WAVE"),
            ("ONNX", "AWN ICKS"),
            ("CLI", "C L I"),
            ("URL", "U R L"),
            ("GUI", "GOO EY"),
            ("SQL", "SEE KWELL"),
            ("SYNC", "SINK"),
            ("ASYNC", "A SINK"),
            ("CACHE", "KASH"),
            ("REGEX", "REJ ECKS"),
            ("KLATT", "KLAT"),
            ("FORMANT", "FOR MANT"),
            ("BIQUAD", "BY KWAD"),
            ("AUDIO", "AW DEE OH"),
            ("SYNTH", "SINTH"),
            ("SYNTHESIZER", "SIN THE SIZER"),
            ("SYNTHESIZE", "SIN THE SIZE"),
            ("BROWSER", "BROW ZER"),
            ("COMPUTER", "KUM PYOOTER"),
            ("ENGINE", "EN JIN"),
            ("MACHINE", "MA SHEEN"),
            ("MODERN", "MAH DERN"),
            // High-frequency irregular English words (plain English respellings)
            ("OF", "UV"),
            ("SAID", "SED"),
            ("SAYS", "SEZ"),
            ("ONE", "WUN"),
            ("ONCE", "WUNCE"),
            ("TWO", "TOO"),
            ("FOUR", "FOR"),
            ("EIGHT", "ATE"),
            ("DOES", "DUZ"),
            ("DONE", "DUN"),
            ("SOME", "SUM"),
            ("COME", "KUM"),
            ("LOVE", "LUV"),
            ("ABOVE", "A BUV"),
            ("MOVE", "MOOV"),
            ("PROVE", "PROOV"),
            ("IMPROVE", "IM PROOV"),
            ("LOSE", "LOOZ"),
            ("WHOSE", "HOOZ"),
            ("WHO", "HOO"),
            ("WHOM", "HOOM"),
            ("COULD", "KOOD"),
            ("WOULD", "WOOD"),
            ("SHOULD", "SHOOD"),
            ("THROUGH", "THROO"),
            ("THOUGH", "THOH"),
            ("ALTHOUGH", "ALL THOH"),
            ("THOUGHT", "THAWT"),
            ("BROUGHT", "BRAWT"),
            ("BOUGHT", "BAWT"),
            ("CAUGHT", "KAWT"),
            ("TAUGHT", "TAWT"),
            ("ENOUGH", "IN UF"),
            ("ROUGH", "RUF"),
            ("TOUGH", "TUF"),
            ("COUGH", "KAWF"),
            ("LAUGH", "LAFF"),
            ("PEOPLE", "PEE PLE"),
            ("BECAUSE", "BI KAWZ"),
            ("WATER", "WAW TER"),
            ("WORLD", "WERLD"),
            ("WORK", "WERK"),
            ("WORD", "WERD"),
            ("WERE", "WER"),
            ("WHERE", "WAIR"),
            ("THERE", "THAIR"),
            ("THEIR", "THAIR"),
            ("THEY", "THAY"),
            ("MANY", "MENNY"),
            ("ANY", "ENNY"),
            ("AGAIN", "A GEN"),
            ("AGAINST", "A GENST"),
            ("FRIEND", "FREND"),
            ("BUILD", "BILD"),
            ("BUILT", "BILT"),
            ("BUSY", "BIZZY"),
            ("BUY", "BY"),
            ("EYE", "I"),
            ("EYES", "IZE"),
            ("HEART", "HART"),
            ("HALF", "HAFF"),
            ("CALM", "KAHM"),
            ("WALK", "WAWK"),
            ("TALK", "TAWK"),
            ("KNOW", "NOH"),
            ("KNEW", "NOO"),
            ("KNOWN", "NOHN"),
            ("WRITE", "RITE"),
            ("WRONG", "RAWNG"),
            ("ANSWER", "AN SER"),
            ("ISLAND", "EYE LAND"),
            ("LISTEN", "LIS SEN"),
            ("OFTEN", "AW FEN"),
            ("CASTLE", "KAS SEL"),
            ("SUBTLE", "SUT TLE"),
            ("DEBT", "DET"),
            ("DOUBT", "DOWT"),
            ("HOUR", "OUR"),
            ("HONEST", "AW NEST"),
            ("WEDNESDAY", "WENZ DAY"),
            ("FEBRUARY", "FEB YOO ERY"),
            ("COLONEL", "KER NEL"),
            ("QUEUE", "KYOO"),
            ("CHAOS", "KAY OSS"),
            ("CHOIR", "KWIRE"),
            ("VOICE", "VOYS"),
            ("QUALITY", "KWAH LITY"),
            ("NATURAL", "NACH ERAL"),
            ("WELCOME", "WEL KUM"),
            ("HELLO", "HEL LOH"),
            ("PLEASE", "PLEEZ"),
            ("THANK", "THANGK"),
            ("THANKS", "THANGKS"),
            ("PRETTY", "PRIT TY"),
            ("WOMEN", "WIM MIN"),
            ("WOMAN", "WOO MAN"),
            ("BLOOD", "BLUD"),
            ("FLOOD", "FLUD"),
            ("TOUCH", "TUCH"),
            ("YOUNG", "YUNG"),
            ("DOUBLE", "DUB BLE"),
            ("TROUBLE", "TRUB BLE"),
            ("COUPLE", "KUP PLE"),
            ("MINUTE", "MIN IT"),
            ("SIGNAL", "SIG NAL"),
            ("FREQUENCY", "FREE KWEN SEE"),
            ("AMPLITUDE", "AM PLI TOOD"),
            ("RESONATOR", "REZ O NATOR"),
            ("GLOTTAL", "GLOT TAL"),
        ];
        for (k, v) in defaults {
            exceptions.insert(k.to_string(), v.to_string());
        }
        Self {
            expand_numbers: true,
            expand_abbreviations: true,
            exceptions,
        }
    }
}

/// Normalize text for Enhanced mode (quotes/dashes, currency, percentages,
/// decimals, numbers/years, abbreviations, and exception dictionary).
pub fn normalize_text(text: &str, cfg: &PronunciationConfig) -> String {
    // 1. Normalize Unicode punctuation to clean ASCII equivalents
    let mut cleaned = String::with_capacity(text.len());
    for ch in text.chars() {
        match ch {
            '\u{2018}' | '\u{2019}' | '\u{2032}' => cleaned.push('\''),
            '\u{201C}' | '\u{201D}' | '\u{2033}' => cleaned.push('"'),
            '\u{2013}' | '\u{2014}' | '\u{2212}' => cleaned.push('-'),
            '\u{2026}' => cleaned.push_str("..."),
            '\u{00A0}' => cleaned.push(' '),
            _ => cleaned.push(ch),
        }
    }

    // 2. Process whitespace-delimited tokens
    let mut out_tokens: Vec<String> = Vec::new();
    for raw in cleaned.split_whitespace() {
        let (lead, core, trail) = split_affixes(raw);
        if core.is_empty() {
            out_tokens.push(raw.to_string());
            continue;
        }

        // Handle abbreviations including trailing dot (e.g. "Mr.", "Dr.", "etc.")
        if cfg.expand_abbreviations && trail.starts_with('.') {
            if let Some(expanded) = expand_abbreviation(core) {
                let rest_trail = &trail[1..];
                out_tokens.push(format!("{lead}{expanded}{rest_trail}"));
                continue;
            }
        }

        // Check currency token ($12.50, $5)
        if cfg.expand_numbers {
            if let Some(rest) = core.strip_prefix('$') {
                if let Some(words) = expand_currency(rest) {
                    out_tokens.push(format!("{words}{trail}"));
                    continue;
                }
            }
            // Also handle lead containing '$' right before digits (split_affixes leaves '$' in lead)
            if lead.ends_with('$') {
                if let Some(words) = expand_currency(core) {
                    let lead_no_dollar = &lead[..lead.len() - 1];
                    out_tokens.push(format!("{lead_no_dollar}{words}{trail}"));
                    continue;
                }
            }
            // Check percentage (50%, 12.5%)
            if trail.starts_with('%') {
                if let Some(words) = expand_number_or_decimal(core) {
                    let rest_trail = &trail[1..];
                    out_tokens.push(format!("{lead}{words} PERCENT{rest_trail}"));
                    continue;
                }
            }
            // Check plain integer, year, or decimal
            if let Some(words) = expand_number_or_decimal(core) {
                out_tokens.push(format!("{lead}{words}{trail}"));
                continue;
            }
        }

        // Exception dictionary lookup (case-insensitive whole word)
        let upper = core.to_ascii_uppercase();
        if let Some(replacement) = cfg.exceptions.get(&upper) {
            out_tokens.push(format!("{lead}{replacement}{trail}"));
            continue;
        }

        out_tokens.push(raw.to_string());
    }

    out_tokens.join(" ")
}

fn split_affixes(token: &str) -> (&str, &str, &str) {
    let bytes = token.as_bytes();
    let mut start = 0;
    while start < bytes.len() && is_punct_byte(bytes[start]) {
        start += 1;
    }
    let mut end = bytes.len();
    while end > start && is_punct_byte(bytes[end - 1]) {
        end -= 1;
    }
    (&token[..start], &token[start..end], &token[end..])
}

#[inline]
fn is_punct_byte(b: u8) -> bool {
    matches!(
        b,
        b'(' | b')'
            | b'['
            | b']'
            | b'{'
            | b'}'
            | b'"'
            | b'\''
            | b','
            | b'.'
            | b'!'
            | b'?'
            | b':'
            | b';'
            | b'%'
            | b'$'
    )
}

fn expand_abbreviation(core: &str) -> Option<&'static str> {
    match core.to_ascii_lowercase().as_str() {
        "mr" => Some("MISTER"),
        "mrs" => Some("MISSES"),
        "ms" => Some("MIZ"),
        "dr" => Some("DOCTOR"),
        "st" => Some("SAINT"),
        "vs" => Some("VERSUS"),
        "etc" => Some("ET CETERA"),
        _ => None,
    }
}

fn expand_currency(s: &str) -> Option<String> {
    let clean = s.replace(',', "");
    if let Some((dollars_s, cents_s)) = clean.split_once('.') {
        if !dollars_s.chars().all(|c| c.is_ascii_digit())
            || !cents_s.chars().all(|c| c.is_ascii_digit())
            || dollars_s.is_empty()
            || cents_s.is_empty()
        {
            return None;
        }
        let dollars: u64 = dollars_s.parse().ok()?;
        if dollars > 999_999 {
            return None;
        }
        let cents_val: u64 = if cents_s.len() == 1 {
            cents_s.parse::<u64>().ok()? * 10
        } else {
            cents_s[..2].parse().ok()?
        };
        let d_word = if dollars == 1 { "DOLLAR" } else { "DOLLARS" };
        if cents_val == 0 {
            return Some(format!("{} {d_word}", number_to_words(dollars)));
        }
        let c_word = if cents_val == 1 { "CENT" } else { "CENTS" };
        Some(format!(
            "{} {d_word} AND {} {c_word}",
            number_to_words(dollars),
            number_to_words(cents_val)
        ))
    } else if !clean.is_empty() && clean.chars().all(|c| c.is_ascii_digit()) {
        let dollars: u64 = clean.parse().ok()?;
        if dollars > 999_999 {
            return None;
        }
        let d_word = if dollars == 1 { "DOLLAR" } else { "DOLLARS" };
        Some(format!("{} {d_word}", number_to_words(dollars)))
    } else {
        None
    }
}

fn expand_number_or_decimal(s: &str) -> Option<String> {
    let clean = s.replace(',', "");
    if clean.is_empty() {
        return None;
    }
    if let Some((int_s, frac_s)) = clean.split_once('.') {
        if int_s.is_empty()
            || frac_s.is_empty()
            || !int_s.chars().all(|c| c.is_ascii_digit())
            || !frac_s.chars().all(|c| c.is_ascii_digit())
        {
            return None;
        }
        let int_val: u64 = int_s.parse().ok()?;
        if int_val > 999_999 {
            return None;
        }
        let frac_words: Vec<&str> = frac_s
            .bytes()
            .map(|b| digit_word((b - b'0') as u64))
            .collect();
        return Some(format!(
            "{} POINT {}",
            number_to_words(int_val),
            frac_words.join(" ")
        ));
    }

    if !clean.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let val: u64 = clean.parse().ok()?;
    if val > 999_999 {
        return None;
    }
    // 4-digit year pronunciation (1900..=2099)
    if clean.len() == 4 && (1900..=2099).contains(&val) {
        if val == 2000 {
            return Some("TWO THOUSAND".to_string());
        }
        if (2001..=2009).contains(&val) {
            return Some(format!("TWO THOUSAND {}", number_to_words(val - 2000)));
        }
        let hi = val / 100;
        let lo = val % 100;
        if lo == 0 {
            return Some(format!("{} HUNDRED", number_to_words(hi)));
        }
        if lo < 10 {
            return Some(format!(
                "{} OH {}",
                number_to_words(hi),
                number_to_words(lo)
            ));
        }
        return Some(format!(
            "{} {}",
            number_to_words(hi),
            number_to_words(lo)
        ));
    }
    Some(number_to_words(val))
}

fn digit_word(d: u64) -> &'static str {
    match d {
        0 => "ZERO",
        1 => "ONE",
        2 => "TWO",
        3 => "THREE",
        4 => "FOUR",
        5 => "FIVE",
        6 => "SIX",
        7 => "SEVEN",
        8 => "EIGHT",
        _ => "NINE",
    }
}

pub fn number_to_words(n: u64) -> String {
    const ONES: [&str; 20] = [
        "ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN",
        "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN",
        "NINETEEN",
    ];
    const TENS: [&str; 10] = [
        "", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY",
    ];

    if n < 20 {
        return ONES[n as usize].to_string();
    }
    if n < 100 {
        let t = (n / 10) as usize;
        let r = n % 10;
        if r == 0 {
            return TENS[t].to_string();
        }
        return format!("{} {}", TENS[t], ONES[r as usize]);
    }
    if n < 1_000 {
        let h = (n / 100) as usize;
        let r = n % 100;
        if r == 0 {
            return format!("{} HUNDRED", ONES[h]);
        }
        return format!("{} HUNDRED {}", ONES[h], number_to_words(r));
    }
    if n < 1_000_000 {
        let th = n / 1_000;
        let r = n % 1_000;
        if r == 0 {
            return format!("{} THOUSAND", number_to_words(th));
        }
        return format!("{} THOUSAND {}", number_to_words(th), number_to_words(r));
    }
    n.to_string()
}
