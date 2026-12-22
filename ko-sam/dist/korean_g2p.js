import { CONSONANT_SPECS, VOWEL_SPECS, getConsonantGroup, } from "./phonetics.js";
const CHOSEONG_TABLE = [
    "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ",
    "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];
const JUNGSEONG_TABLE = [
    "ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ",
    "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ",
    "ㅣ",
];
const JONGSEONG_TABLE = [
    "", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ",
    "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ",
    "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];
const CHO_INDEX = Object.fromEntries(CHOSEONG_TABLE.map((c, i) => [c, i]));
const JUNG_INDEX = Object.fromEntries(JUNGSEONG_TABLE.map((v, i) => [v, i]));
const JONG_INDEX = Object.fromEntries(JONGSEONG_TABLE.map((c, i) => [c, i]));
const COMPAT_ONSET_SET = new Set([
    ...CHOSEONG_TABLE,
    "ㅿ", "ㆆ", "ㆁ", "ㅱ", "ㅸ", "ㆄ", "ㆅ",
]);
const COMPAT_VOWEL_SET = new Set([
    ...JUNGSEONG_TABLE,
    "ㆍ",
]);
const COMPAT_CODA_SET = new Set([
    ...JONGSEONG_TABLE.filter((c) => c !== ""),
    "ㅿ", "ㆆ", "ㆁ",
]);
const DOUBLE_CODA_SPLIT = {
    "ㄳ": ["ㄱ", "ㅅ"],
    "ㄵ": ["ㄴ", "ㅈ"],
    "ㄶ": ["ㄴ", "ㅎ"],
    "ㄺ": ["ㄹ", "ㄱ"],
    "ㄻ": ["ㄹ", "ㅁ"],
    "ㄼ": ["ㄹ", "ㅂ"],
    "ㄽ": ["ㄹ", "ㅅ"],
    "ㄾ": ["ㄹ", "ㅌ"],
    "ㄿ": ["ㄹ", "ㅍ"],
    "ㅀ": ["ㄹ", "ㅎ"],
    "ㅄ": ["ㅂ", "ㅅ"],
};
const DOUBLE_CODA_SIMPLIFY = {
    "ㄳ": "ㄱ",
    "ㄵ": "ㄴ",
    "ㄶ": "ㄴ",
    "ㄺ": "ㄱ",
    "ㄻ": "ㅁ",
    "ㄼ": "ㄹ",
    "ㄽ": "ㄹ",
    "ㄾ": "ㄹ",
    "ㄿ": "ㅂ",
    "ㅀ": "ㄹ",
    "ㅄ": "ㅂ",
};
const ASPIRATE_MAP = {
    "ㄱ": "ㅋ",
    "ㄷ": "ㅌ",
    "ㅂ": "ㅍ",
    "ㅈ": "ㅊ",
};
const TENSE_MAP = {
    "ㄱ": "ㄲ",
    "ㄷ": "ㄸ",
    "ㅂ": "ㅃ",
    "ㅅ": "ㅆ",
    "ㅈ": "ㅉ",
};
const CODA_NEUTRALIZE_MAP = {
    "ㄱ": "ㄱ", "ㄲ": "ㄱ", "ㅋ": "ㄱ",
    "ㄴ": "ㄴ",
    "ㄷ": "ㄷ", "ㅅ": "ㄷ", "ㅆ": "ㄷ", "ㅈ": "ㄷ", "ㅊ": "ㄷ", "ㅌ": "ㄷ", "ㅎ": "ㄷ", "ㅿ": "ㄷ",
    "ㄹ": "ㄹ",
    "ㅁ": "ㅁ",
    "ㅂ": "ㅂ", "ㅍ": "ㅂ",
    "ㅇ": "ㅇ", "ㆁ": "ㅇ",
};
const NASALIZE_MAP = {
    "ㄱ": "ㅇ",
    "ㄷ": "ㄴ",
    "ㅂ": "ㅁ",
};
const SONORANT_CODAS = new Set(["ㅁ", "ㄴ", "ㄹ", "ㅇ", "ㆁ"]);
const LENIS_VOICABLE = new Set(["ㅂ", "ㄷ", "ㄱ", "ㅈ"]);
// Combining Hangul Jamo (U+1100..U+11FF) mapping helpers
const CONJOIN_CHO_MAP = {
    0x1100: "ㄱ", 0x1101: "ㄲ", 0x1102: "ㄴ", 0x1103: "ㄷ", 0x1104: "ㄸ",
    0x1105: "ㄹ", 0x1106: "ㅁ", 0x1107: "ㅂ", 0x1108: "ㅃ", 0x1109: "ㅅ",
    0x110a: "ㅆ", 0x110b: "ㅇ", 0x110c: "ㅈ", 0x110d: "ㅉ", 0x110e: "ㅊ",
    0x110f: "ㅋ", 0x1110: "ㅌ", 0x1111: "ㅍ", 0x1112: "ㅎ",
    0x1140: "ㅿ", 0x114c: "ㆁ", 0x1159: "ㆆ",
    0x111d: "ㅱ", 0x112b: "ㅸ", 0x1157: "ㆄ", 0x1158: "ㆅ",
};
const CONJOIN_JUNG_MAP = {
    0x1161: "ㅏ", 0x1162: "ㅐ", 0x1163: "ㅑ", 0x1164: "ㅒ", 0x1165: "ㅓ",
    0x1166: "ㅔ", 0x1167: "ㅕ", 0x1168: "ㅖ", 0x1169: "ㅗ", 0x116a: "ㅘ",
    0x116b: "ㅙ", 0x116c: "ㅚ", 0x116d: "ㅛ", 0x116e: "ㅜ", 0x116f: "ㅝ",
    0x1170: "ㅞ", 0x1171: "ㅟ", 0x1172: "ㅠ", 0x1173: "ㅡ", 0x1174: "ㅢ",
    0x1175: "ㅣ", 0x119e: "ㆍ",
};
const CONJOIN_JONG_MAP = {
    0x11a8: "ㄱ", 0x11a9: "ㄲ", 0x11aa: "ㄳ", 0x11ab: "ㄴ", 0x11ac: "ㄵ",
    0x11ad: "ㄶ", 0x11ae: "ㄷ", 0x11af: "ㄹ", 0x11b0: "ㄺ", 0x11b1: "ㄻ",
    0x11b2: "ㄼ", 0x11b3: "ㄽ", 0x11b4: "ㄾ", 0x11b5: "ㄿ", 0x11b6: "ㅀ",
    0x11b7: "ㅁ", 0x11b8: "ㅂ", 0x11b9: "ㅄ", 0x11ba: "ㅅ", 0x11bb: "ㅆ",
    0x11bc: "ㅇ", 0x11bd: "ㅈ", 0x11be: "ㅊ", 0x11bf: "ㅋ", 0x11c0: "ㅌ",
    0x11c1: "ㅍ", 0x11c2: "ㅎ", 0x11eb: "ㅿ", 0x11f0: "ㆁ", 0x11f9: "ㆆ",
};
const SINO_DIGITS = ["영", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
function numberToKorean(numStr) {
    const n = Number.parseInt(numStr, 10);
    if (!Number.isFinite(n) || n < 0)
        return numStr;
    if (n === 0)
        return "영";
    if (n > 9999) {
        return Array.from(numStr)
            .map((ch) => SINO_DIGITS[Number.parseInt(ch, 10)] ?? ch)
            .join("");
    }
    const units = [
        [1000, "천"],
        [100, "백"],
        [10, "십"],
    ];
    let rem = n;
    let out = "";
    for (const [val, label] of units) {
        const q = Math.floor(rem / val);
        if (q > 0) {
            out += (q === 1 ? "" : SINO_DIGITS[q]) + label;
            rem %= val;
        }
    }
    if (rem > 0)
        out += SINO_DIGITS[rem];
    return out;
}
export function normalizeKoreanText(text) {
    return text.replace(/\d+/g, (m) => numberToKorean(m));
}
export function composeHangul(onset, vowel, coda) {
    const o = onset ?? "ㅇ";
    const l = CHO_INDEX[o];
    const v = JUNG_INDEX[vowel];
    const t = coda ? JONG_INDEX[coda] : 0;
    if (l !== undefined && v !== undefined && t !== undefined) {
        return String.fromCharCode(0xac00 + (l * 21 + v) * 28 + t);
    }
    return `${onset ?? ""}${vowel}${coda ?? ""}`;
}
export function decomposeHangulChar(ch) {
    const code = ch.charCodeAt(0);
    if (code < 0xac00 || code > 0xd7a3)
        return null;
    const s = code - 0xac00;
    const l = Math.floor(s / 588);
    const v = Math.floor((s % 588) / 28);
    const t = s % 28;
    return {
        onset: CHOSEONG_TABLE[l],
        vowel: JUNGSEONG_TABLE[v],
        coda: t === 0 ? null : JONGSEONG_TABLE[t],
    };
}
function makeSyllable(index, onset, vowel, coda, rawChar, toneMark = "pyeong") {
    const surfaceChar = composeHangul(onset, vowel, coda);
    const onsetSpec = onset ? CONSONANT_SPECS[onset] : undefined;
    const codaSpec = coda ? CONSONANT_SPECS[coda] : undefined;
    return {
        index,
        rawChar,
        surfaceChar,
        onset,
        vowel,
        coda,
        onsetGroup: getConsonantGroup(onset, "onset"),
        codaGroup: getConsonantGroup(coda, "coda"),
        onsetPhonation: onsetSpec?.phonation ?? null,
        codaPhonation: codaSpec?.phonation ?? null,
        intervocalicVoiced: false,
        pauseAfterMs: 0,
        boundaryTone: "none",
        toneMark,
    };
}
function refreshSyllableMeta(s) {
    s.surfaceChar = composeHangul(s.onset, s.vowel, s.coda);
    s.onsetGroup = getConsonantGroup(s.onset, "onset");
    s.codaGroup = getConsonantGroup(s.coda, "coda");
    s.onsetPhonation = s.onset ? (CONSONANT_SPECS[s.onset]?.phonation ?? null) : null;
    s.codaPhonation = s.coda ? (CONSONANT_SPECS[s.coda]?.phonation ?? null) : null;
}
function isPauseChar(ch) {
    if (ch === "." || ch === "。" || ch === "·")
        return { pauseMs: 220, tone: "fall" };
    if (ch === "?")
        return { pauseMs: 220, tone: "rise" };
    if (ch === "!")
        return { pauseMs: 220, tone: "exclaim" };
    if (ch === "," || ch === ";" || ch === ":")
        return { pauseMs: 120, tone: "cont" };
    if (/\s/.test(ch))
        return { pauseMs: 50, tone: "none" };
    return null;
}
function applyBoundary(syllables, pauseMs, tone) {
    if (syllables.length === 0)
        return;
    const last = syllables[syllables.length - 1];
    if (pauseMs > last.pauseAfterMs)
        last.pauseAfterMs = pauseMs;
    if (tone !== "none")
        last.boundaryTone = tone;
}
export function parseKoreanText(text, applyPhonology = true) {
    const normalizedText = normalizeKoreanText(text);
    const chars = Array.from(normalizedText);
    const syllables = [];
    const logs = [];
    let i = 0;
    while (i < chars.length) {
        const ch = chars[i];
        const code = ch.codePointAt(0) ?? 0;
        // 15C 방점 (tone marks) apply to the preceding syllable
        if (ch === "\u302E") {
            if (syllables.length > 0)
                syllables[syllables.length - 1].toneMark = "geo";
            i++;
            continue;
        }
        if (ch === "\u302F") {
            if (syllables.length > 0)
                syllables[syllables.length - 1].toneMark = "sang";
            i++;
            continue;
        }
        // Precomposed Hangul syllable
        const dec = decomposeHangulChar(ch);
        if (dec) {
            syllables.push(makeSyllable(syllables.length, dec.onset, dec.vowel, dec.coda, ch));
            i++;
            continue;
        }
        // Combining Hangul Jamo sequence (U+1100..U+11FF)
        if (code in CONJOIN_CHO_MAP) {
            const onset = CONJOIN_CHO_MAP[code];
            const nextCode = i + 1 < chars.length ? (chars[i + 1].codePointAt(0) ?? 0) : 0;
            if (nextCode in CONJOIN_JUNG_MAP) {
                const vowel = CONJOIN_JUNG_MAP[nextCode];
                let coda = null;
                let consumed = 2;
                const codaCode = i + 2 < chars.length ? (chars[i + 2].codePointAt(0) ?? 0) : 0;
                if (codaCode in CONJOIN_JONG_MAP) {
                    coda = CONJOIN_JONG_MAP[codaCode];
                    consumed = 3;
                }
                const raw = chars.slice(i, i + consumed).join("");
                syllables.push(makeSyllable(syllables.length, onset, vowel, coda, raw));
                i += consumed;
                continue;
            }
            syllables.push(makeSyllable(syllables.length, onset, "ㅡ", null, ch));
            i++;
            continue;
        }
        if (code in CONJOIN_JUNG_MAP) {
            const vowel = CONJOIN_JUNG_MAP[code];
            syllables.push(makeSyllable(syllables.length, "ㅇ", vowel, null, ch));
            i++;
            continue;
        }
        // Compatibility & Middle Korean jamo (e.g., ㅿㅏ, ㅎㆍ, ㅁㆍ, ㅿㅗ, bare ㆍ)
        if (COMPAT_ONSET_SET.has(ch)) {
            const next = i + 1 < chars.length ? chars[i + 1] : "";
            if (COMPAT_VOWEL_SET.has(next)) {
                const vowel = next;
                let coda = null;
                let consumed = 2;
                if (i + 2 < chars.length && COMPAT_CODA_SET.has(chars[i + 2])) {
                    const afterCoda = i + 3 < chars.length ? chars[i + 3] : "";
                    // Only attach as coda if it is NOT acting as the onset of the next vowel
                    if (!COMPAT_VOWEL_SET.has(afterCoda)) {
                        coda = chars[i + 2];
                        consumed = 3;
                    }
                }
                const raw = chars.slice(i, i + consumed).join("");
                syllables.push(makeSyllable(syllables.length, ch, vowel, coda, raw));
                i += consumed;
                continue;
            }
            // Bare consonant jamo -> synthesize with default neutral vowel ㅡ
            syllables.push(makeSyllable(syllables.length, ch, "ㅡ", null, ch));
            i++;
            continue;
        }
        if (COMPAT_VOWEL_SET.has(ch)) {
            syllables.push(makeSyllable(syllables.length, "ㅇ", ch, null, ch));
            i++;
            continue;
        }
        // Punctuation and whitespace
        const pause = isPauseChar(ch);
        if (pause) {
            applyBoundary(syllables, pause.pauseMs, pause.tone);
            i++;
            continue;
        }
        // Ignore unrecognized characters
        i++;
    }
    if (applyPhonology) {
        applyKoreanPhonology(syllables, logs);
    }
    for (let k = 0; k < syllables.length; k++) {
        syllables[k].index = k;
        refreshSyllableMeta(syllables[k]);
    }
    return { normalizedText, syllables, logs };
}
function applyKoreanPhonology(syllables, logs) {
    const pushLog = (rule, before, after, detail) => {
        if (before !== after) {
            logs.push({ rule, before, after, detail });
        }
    };
    for (let i = 0; i < syllables.length; i++) {
        const cur = syllables[i];
        const next = i + 1 < syllables.length && cur.pauseAfterMs === 0
            ? syllables[i + 1]
            : null;
        if (!cur.coda)
            continue;
        // 1. Double coda (겹받침) split / simplification
        if (cur.coda in DOUBLE_CODA_SPLIT) {
            const [c1, c2] = DOUBLE_CODA_SPLIT[cur.coda];
            const before = `${cur.surfaceChar}${next ? next.surfaceChar : ""}`;
            if (next && next.onset === "ㅇ") {
                if (c2 === "ㅎ") {
                    cur.coda = c1;
                    refreshSyllableMeta(cur);
                    pushLog("ㅎ 탈락 (겹받침)", before, `${cur.surfaceChar}${next.surfaceChar}`, `겹받침 ${before[0]} 뒤 모음 앞 ㅎ 탈락`);
                }
                else {
                    cur.coda = c1;
                    next.onset = c2;
                    refreshSyllableMeta(cur);
                    refreshSyllableMeta(next);
                    pushLog("연음 (겹받침)", before, `${cur.surfaceChar}${next.surfaceChar}`, `겹받침 둘째 자음 ${c2} 연음`);
                    continue;
                }
            }
            else if (next && c2 === "ㅎ" && next.onset && next.onset in ASPIRATE_MAP) {
                const asp = ASPIRATE_MAP[next.onset];
                cur.coda = c1;
                next.onset = asp;
                refreshSyllableMeta(cur);
                refreshSyllableMeta(next);
                pushLog("격음화 (ㅎ 축약)", before, `${cur.surfaceChar}${next.surfaceChar}`, `ㅎ + ${next.onset} → ${asp}`);
                continue;
            }
            else {
                const simp = DOUBLE_CODA_SIMPLIFY[cur.coda];
                cur.coda = simp;
                refreshSyllableMeta(cur);
                pushLog("자음군 단순화", before, `${cur.surfaceChar}${next ? next.surfaceChar : ""}`, `겹받침 → ${simp}`);
            }
        }
        if (!cur.coda)
            continue;
        // 2. ㅎ aspiration coalescence & deletion
        if (next && cur.coda === "ㅎ") {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            if (next.onset === "ㅇ") {
                cur.coda = null;
                refreshSyllableMeta(cur);
                pushLog("ㅎ 탈락", before, `${cur.surfaceChar}${next.surfaceChar}`, "모음 앞 종성 ㅎ 탈락");
                continue;
            }
            if (next.onset && next.onset in ASPIRATE_MAP) {
                const prevOnset = next.onset;
                next.onset = ASPIRATE_MAP[prevOnset];
                cur.coda = null;
                refreshSyllableMeta(cur);
                refreshSyllableMeta(next);
                pushLog("격음화", before, `${cur.surfaceChar}${next.surfaceChar}`, `ㅎ + ${prevOnset} → ${next.onset}`);
                continue;
            }
        }
        if (next && next.onset === "ㅎ" && cur.coda in ASPIRATE_MAP) {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            const prevCoda = cur.coda;
            next.onset = ASPIRATE_MAP[prevCoda];
            cur.coda = null;
            refreshSyllableMeta(cur);
            refreshSyllableMeta(next);
            pushLog("격음화", before, `${cur.surfaceChar}${next.surfaceChar}`, `${prevCoda} + ㅎ → ${next.onset}`);
            continue;
        }
        // 3. Palatalization (구개음화): ㄷ/ㅌ + ㅇ + ㅣ/ㅕ
        if (next &&
            next.onset === "ㅇ" &&
            (next.vowel === "ㅣ" || next.vowel === "ㅕ") &&
            (cur.coda === "ㄷ" || cur.coda === "ㅌ")) {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            const prevCoda = cur.coda;
            next.onset = prevCoda === "ㄷ" ? "ㅈ" : "ㅊ";
            cur.coda = null;
            refreshSyllableMeta(cur);
            refreshSyllableMeta(next);
            pushLog("구개음화", before, `${cur.surfaceChar}${next.surfaceChar}`, `${prevCoda} + ${next.vowel} → ${next.onset}${next.vowel}`);
            continue;
        }
        // 4. Liaison (연음 / 종성부용초성)
        if (next && next.onset === "ㅇ" && cur.coda !== "ㅇ" && cur.coda !== "ㆁ") {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            const moved = cur.coda;
            next.onset = moved;
            cur.coda = null;
            refreshSyllableMeta(cur);
            refreshSyllableMeta(next);
            pushLog("연음 (종성부용초성)", before, `${cur.surfaceChar}${next.surfaceChar}`, `종성 ${moved} → 후행 초성 이동`);
            continue;
        }
        // 5. 7-coda neutralization (종성 중화)
        if (cur.coda in CODA_NEUTRALIZE_MAP) {
            const neut = CODA_NEUTRALIZE_MAP[cur.coda];
            if (neut !== cur.coda) {
                const before = cur.surfaceChar;
                const prevCoda = cur.coda;
                cur.coda = neut;
                refreshSyllableMeta(cur);
                pushLog("종성 중화 (7종성)", before, cur.surfaceChar, `종성 ${prevCoda} → ${neut}`);
            }
        }
        if (!next || !cur.coda || !next.onset)
            continue;
        // 6. Nasalization (비음화)
        if (cur.coda in NASALIZE_MAP &&
            (next.onset === "ㄴ" || next.onset === "ㅁ")) {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            const prevCoda = cur.coda;
            cur.coda = NASALIZE_MAP[prevCoda];
            refreshSyllableMeta(cur);
            pushLog("비음화", before, `${cur.surfaceChar}${next.surfaceChar}`, `${prevCoda} + ${next.onset} → ${cur.coda}${next.onset}`);
            continue;
        }
        if ((cur.coda === "ㅁ" || cur.coda === "ㅇ") && next.onset === "ㄹ") {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            next.onset = "ㄴ";
            refreshSyllableMeta(next);
            pushLog("비음화 (ㄹ→ㄴ)", before, `${cur.surfaceChar}${next.surfaceChar}`, `${cur.coda} + ㄹ → ${cur.coda}ㄴ`);
            continue;
        }
        if (cur.coda in NASALIZE_MAP && next.onset === "ㄹ") {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            const prevCoda = cur.coda;
            cur.coda = NASALIZE_MAP[prevCoda];
            next.onset = "ㄴ";
            refreshSyllableMeta(cur);
            refreshSyllableMeta(next);
            pushLog("상호 비음화", before, `${cur.surfaceChar}${next.surfaceChar}`, `${prevCoda} + ㄹ → ${cur.coda}ㄴ`);
            continue;
        }
        // 7. Liquidization (유음화): ㄴ+ㄹ -> ㄹㄹ, ㄹ+ㄴ -> ㄹㄹ
        if (cur.coda === "ㄴ" && next.onset === "ㄹ") {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            cur.coda = "ㄹ";
            refreshSyllableMeta(cur);
            pushLog("유음화", before, `${cur.surfaceChar}${next.surfaceChar}`, "ㄴ + ㄹ → ㄹ + ㄹ");
            continue;
        }
        if (cur.coda === "ㄹ" && next.onset === "ㄴ") {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            next.onset = "ㄹ";
            refreshSyllableMeta(next);
            pushLog("유음화", before, `${cur.surfaceChar}${next.surfaceChar}`, "ㄹ + ㄴ → ㄹ + ㄹ");
            continue;
        }
        // 8. Post-obstruent Tensification (경음화)
        if ((cur.coda === "ㄱ" || cur.coda === "ㄷ" || cur.coda === "ㅂ") &&
            next.onset in TENSE_MAP) {
            const before = `${cur.surfaceChar}${next.surfaceChar}`;
            const prevOnset = next.onset;
            next.onset = TENSE_MAP[prevOnset];
            refreshSyllableMeta(next);
            pushLog("경음화 (된소리되기)", before, `${cur.surfaceChar}${next.surfaceChar}`, `${cur.coda} + ${prevOnset} → ${cur.coda}${next.onset}`);
        }
    }
    // 9. Intervocalic lenis voicing (유성음화)
    for (let i = 1; i < syllables.length; i++) {
        const prev = syllables[i - 1];
        const cur = syllables[i];
        if (prev.pauseAfterMs === 0 &&
            cur.onset &&
            LENIS_VOICABLE.has(cur.onset) &&
            (prev.coda === null || SONORANT_CODAS.has(prev.coda))) {
            cur.intervocalicVoiced = true;
        }
    }
}
export function isValidVowel(v) {
    return v in VOWEL_SPECS;
}
