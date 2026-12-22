export const DEFAULT_EXCEPTIONS = {
    // Technical & modern terms
    SAM: "SAM",
    WASM: "WAH ZUM",
    API: "A P I",
    JSON: "JAY SAWN",
    HTTP: "H T T P",
    HTTPS: "H T T P S",
    USB: "U S B",
    CPU: "C P U",
    GPU: "G P U",
    WIFI: "WHY FY",
    GITHUB: "GIT HUB",
    LINUX: "LIN UCKS",
    RUST: "RUST",
    TYPESCRIPT: "TYPE SCRIPT",
    JAVASCRIPT: "JAVA SCRIPT",
    HTML: "H T M L",
    CSS: "C S S",
    WAV: "WAVE",
    ONNX: "AWN ICKS",
    CLI: "C L I",
    URL: "U R L",
    GUI: "GOO EY",
    SQL: "SEE KWELL",
    SYNC: "SINK",
    ASYNC: "A SINK",
    CACHE: "KASH",
    REGEX: "REJ ECKS",
    KLATT: "KLAT",
    FORMANT: "FOR MANT",
    BIQUAD: "BY KWAD",
    AUDIO: "AW DEE OH",
    SYNTH: "SINTH",
    SYNTHESIZER: "SIN THE SIZER",
    SYNTHESIZE: "SIN THE SIZE",
    BROWSER: "BROW ZER",
    COMPUTER: "KUM PYOOTER",
    ENGINE: "EN JIN",
    MACHINE: "MA SHEEN",
    MODERN: "MAH DERN",
    // High-frequency irregular English words (plain English respellings)
    OF: "UV",
    SAID: "SED",
    SAYS: "SEZ",
    ONE: "WUN",
    ONCE: "WUNCE",
    TWO: "TOO",
    FOUR: "FOR",
    EIGHT: "ATE",
    DOES: "DUZ",
    DONE: "DUN",
    SOME: "SUM",
    COME: "KUM",
    LOVE: "LUV",
    ABOVE: "A BUV",
    MOVE: "MOOV",
    PROVE: "PROOV",
    IMPROVE: "IM PROOV",
    LOSE: "LOOZ",
    WHOSE: "HOOZ",
    WHO: "HOO",
    WHOM: "HOOM",
    COULD: "KOOD",
    WOULD: "WOOD",
    SHOULD: "SHOOD",
    THROUGH: "THROO",
    THOUGH: "THOH",
    ALTHOUGH: "ALL THOH",
    THOUGHT: "THAWT",
    BROUGHT: "BRAWT",
    BOUGHT: "BAWT",
    CAUGHT: "KAWT",
    TAUGHT: "TAWT",
    ENOUGH: "IN UF",
    ROUGH: "RUF",
    TOUGH: "TUF",
    COUGH: "KAWF",
    LAUGH: "LAFF",
    PEOPLE: "PEE PLE",
    BECAUSE: "BI KAWZ",
    WATER: "WAW TER",
    WORLD: "WERLD",
    WORK: "WERK",
    WORD: "WERD",
    WERE: "WER",
    WHERE: "WAIR",
    THERE: "THAIR",
    THEIR: "THAIR",
    THEY: "THAY",
    MANY: "MENNY",
    ANY: "ENNY",
    AGAIN: "A GEN",
    AGAINST: "A GENST",
    FRIEND: "FREND",
    BUILD: "BILD",
    BUILT: "BILT",
    BUSY: "BIZZY",
    BUY: "BY",
    EYE: "I",
    EYES: "IZE",
    HEART: "HART",
    HALF: "HAFF",
    CALM: "KAHM",
    WALK: "WAWK",
    TALK: "TAWK",
    KNOW: "NOH",
    KNEW: "NOO",
    KNOWN: "NOHN",
    WRITE: "RITE",
    WRONG: "RAWNG",
    ANSWER: "AN SER",
    ISLAND: "EYE LAND",
    LISTEN: "LIS SEN",
    OFTEN: "AW FEN",
    CASTLE: "KAS SEL",
    SUBTLE: "SUT TLE",
    DEBT: "DET",
    DOUBT: "DOWT",
    HOUR: "OUR",
    HONEST: "AW NEST",
    WEDNESDAY: "WENZ DAY",
    FEBRUARY: "FEB YOO ERY",
    COLONEL: "KER NEL",
    QUEUE: "KYOO",
    CHAOS: "KAY OSS",
    CHOIR: "KWIRE",
    VOICE: "VOYS",
    QUALITY: "KWAH LITY",
    NATURAL: "NACH ERAL",
    WELCOME: "WEL KUM",
    HELLO: "HEL LOH",
    PLEASE: "PLEEZ",
    THANK: "THANGK",
    THANKS: "THANGKS",
    PRETTY: "PRIT TY",
    WOMEN: "WIM MIN",
    WOMAN: "WOO MAN",
    BLOOD: "BLUD",
    FLOOD: "FLUD",
    TOUCH: "TUCH",
    YOUNG: "YUNG",
    DOUBLE: "DUB BLE",
    TROUBLE: "TRUB BLE",
    COUPLE: "KUP PLE",
    MINUTE: "MIN IT",
    SIGNAL: "SIG NAL",
    FREQUENCY: "FREE KWEN SEE",
    AMPLITUDE: "AM PLI TOOD",
    RESONATOR: "REZ O NATOR",
    GLOTTAL: "GLOT TAL",
};
const ABBREVIATIONS = {
    mr: "MISTER",
    mrs: "MISSES",
    ms: "MIZ",
    dr: "DOCTOR",
    st: "SAINT",
    vs: "VERSUS",
    etc: "ET CETERA",
};
const ONES = [
    "ZERO",
    "ONE",
    "TWO",
    "THREE",
    "FOUR",
    "FIVE",
    "SIX",
    "SEVEN",
    "EIGHT",
    "NINE",
    "TEN",
    "ELEVEN",
    "TWELVE",
    "THIRTEEN",
    "FOURTEEN",
    "FIFTEEN",
    "SIXTEEN",
    "SEVENTEEN",
    "EIGHTEEN",
    "NINETEEN",
];
const TENS = [
    "",
    "",
    "TWENTY",
    "THIRTY",
    "FORTY",
    "FIFTY",
    "SIXTY",
    "SEVENTY",
    "EIGHTY",
    "NINETY",
];
const PUNCT_SET = new Set([
    "(",
    ")",
    "[",
    "]",
    "{",
    "}",
    '"',
    "'",
    ",",
    ".",
    "!",
    "?",
    ":",
    ";",
    "%",
    "$",
]);
function splitAffixes(token) {
    let start = 0;
    while (start < token.length && PUNCT_SET.has(token[start]))
        start++;
    let end = token.length;
    while (end > start && PUNCT_SET.has(token[end - 1]))
        end--;
    return [token.slice(0, start), token.slice(start, end), token.slice(end)];
}
export function numberToWords(n) {
    if (n < 20)
        return ONES[n];
    if (n < 100) {
        const t = Math.floor(n / 10);
        const r = n % 10;
        return r === 0 ? TENS[t] : `${TENS[t]} ${ONES[r]}`;
    }
    if (n < 1000) {
        const h = Math.floor(n / 100);
        const r = n % 100;
        return r === 0
            ? `${ONES[h]} HUNDRED`
            : `${ONES[h]} HUNDRED ${numberToWords(r)}`;
    }
    if (n < 1_000_000) {
        const th = Math.floor(n / 1000);
        const r = n % 1000;
        return r === 0
            ? `${numberToWords(th)} THOUSAND`
            : `${numberToWords(th)} THOUSAND ${numberToWords(r)}`;
    }
    return String(n);
}
function expandCurrency(s) {
    const clean = s.replaceAll(",", "");
    if (clean.includes(".")) {
        const parts = clean.split(".");
        if (parts.length !== 2)
            return null;
        const [dStr, cStr] = parts;
        if (!/^\d+$/.test(dStr) || !/^\d+$/.test(cStr))
            return null;
        const dollars = Number(dStr);
        if (dollars > 999_999)
            return null;
        const cents = cStr.length === 1 ? Number(cStr) * 10 : Number(cStr.slice(0, 2));
        const dWord = dollars === 1 ? "DOLLAR" : "DOLLARS";
        if (cents === 0)
            return `${numberToWords(dollars)} ${dWord}`;
        const cWord = cents === 1 ? "CENT" : "CENTS";
        return `${numberToWords(dollars)} ${dWord} AND ${numberToWords(cents)} ${cWord}`;
    }
    if (!/^\d+$/.test(clean))
        return null;
    const dollars = Number(clean);
    if (dollars > 999_999)
        return null;
    const dWord = dollars === 1 ? "DOLLAR" : "DOLLARS";
    return `${numberToWords(dollars)} ${dWord}`;
}
function expandNumberOrDecimal(s) {
    const clean = s.replaceAll(",", "");
    if (clean.length === 0)
        return null;
    if (clean.includes(".")) {
        const parts = clean.split(".");
        if (parts.length !== 2)
            return null;
        const [iStr, fStr] = parts;
        if (!/^\d+$/.test(iStr) || !/^\d+$/.test(fStr))
            return null;
        const intVal = Number(iStr);
        if (intVal > 999_999)
            return null;
        const fracWords = Array.from(fStr, (ch) => ONES[Number(ch)]).join(" ");
        return `${numberToWords(intVal)} POINT ${fracWords}`;
    }
    if (!/^\d+$/.test(clean))
        return null;
    const val = Number(clean);
    if (val > 999_999)
        return null;
    if (clean.length === 4 && val >= 1900 && val <= 2099) {
        if (val === 2000)
            return "TWO THOUSAND";
        if (val >= 2001 && val <= 2009)
            return `TWO THOUSAND ${numberToWords(val - 2000)}`;
        const hi = Math.floor(val / 100);
        const lo = val % 100;
        if (lo === 0)
            return `${numberToWords(hi)} HUNDRED`;
        if (lo < 10)
            return `${numberToWords(hi)} OH ${numberToWords(lo)}`;
        return `${numberToWords(hi)} ${numberToWords(lo)}`;
    }
    return numberToWords(val);
}
/**
 * Normalize text for Enhanced mode (quotes/dashes, currency, percentages,
 * decimals, numbers/years, abbreviations, and exception dictionary).
 */
export function normalizeText(text, config = {}) {
    const expandNumbers = config.expandNumbers ?? true;
    const expandAbbreviations = config.expandAbbreviations ?? true;
    const exceptions = {
        ...DEFAULT_EXCEPTIONS,
    };
    if (config.exceptions) {
        for (const [k, v] of Object.entries(config.exceptions)) {
            exceptions[k.toUpperCase()] = v;
        }
    }
    const cleaned = text
        .replace(/[\u2018\u2019\u2032]/g, "'")
        .replace(/[\u201C\u201D\u2033]/g, '"')
        .replace(/[\u2013\u2014\u2212]/g, "-")
        .replace(/\u2026/g, "...")
        .replace(/\u00A0/g, " ");
    const tokens = cleaned.trim().split(/\s+/).filter(Boolean);
    const out = [];
    for (const raw of tokens) {
        const [lead, core, trail] = splitAffixes(raw);
        if (!core) {
            out.push(raw);
            continue;
        }
        if (expandAbbreviations && trail.startsWith(".")) {
            const exp = ABBREVIATIONS[core.toLowerCase()];
            if (exp) {
                out.push(`${lead}${exp}${trail.slice(1)}`);
                continue;
            }
        }
        if (expandNumbers) {
            if (core.startsWith("$")) {
                const words = expandCurrency(core.slice(1));
                if (words) {
                    out.push(`${words}${trail}`);
                    continue;
                }
            }
            if (lead.endsWith("$")) {
                const words = expandCurrency(core);
                if (words) {
                    out.push(`${lead.slice(0, -1)}${words}${trail}`);
                    continue;
                }
            }
            if (trail.startsWith("%")) {
                const words = expandNumberOrDecimal(core);
                if (words) {
                    out.push(`${lead}${words} PERCENT${trail.slice(1)}`);
                    continue;
                }
            }
            const numWords = expandNumberOrDecimal(core);
            if (numWords) {
                out.push(`${lead}${numWords}${trail}`);
                continue;
            }
        }
        const rep = exceptions[core.toUpperCase()];
        if (rep) {
            out.push(`${lead}${rep}${trail}`);
            continue;
        }
        out.push(raw);
    }
    return out.join(" ");
}
