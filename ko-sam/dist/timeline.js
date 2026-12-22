import { parseKoreanText } from "./korean_g2p.js";
import { CONSONANT_GROUPS, CONSONANT_SPECS, VOWEL_SPECS, getConsonantManner, hzToSamByte, isFrontVowel, } from "./phonetics.js";
export const DEFAULT_SYNTH_OPTIONS = {
    engine: "klatt",
    theory: "han-sejong",
    frameMs: 10,
    baseF0: 125,
    cvTransitionMs: 40,
    vcTransitionMs: 40,
    lockSymmetry: true,
    pseudoVowelWeight: 1.0,
    mouth: 128,
    throat: 128,
    applyPhonology: true,
    glottalZeroGlide: false,
    singMode: false,
    groupOverrides: {},
};
export function resolveSynthOptions(opts = {}) {
    const frameMs = clamp(Math.round(opts.frameMs ?? DEFAULT_SYNTH_OPTIONS.frameMs), 6, 18);
    const cvTransitionMs = clamp(opts.cvTransitionMs ?? DEFAULT_SYNTH_OPTIONS.cvTransitionMs, 10, 80);
    const lockSymmetry = opts.lockSymmetry ?? DEFAULT_SYNTH_OPTIONS.lockSymmetry;
    const vcTransitionMs = lockSymmetry
        ? cvTransitionMs
        : clamp(opts.vcTransitionMs ?? DEFAULT_SYNTH_OPTIONS.vcTransitionMs, 10, 80);
    return {
        engine: opts.engine ?? DEFAULT_SYNTH_OPTIONS.engine,
        theory: opts.theory ?? DEFAULT_SYNTH_OPTIONS.theory,
        frameMs,
        baseF0: clamp(opts.baseF0 ?? DEFAULT_SYNTH_OPTIONS.baseF0, 75, 260),
        cvTransitionMs,
        vcTransitionMs,
        lockSymmetry,
        pseudoVowelWeight: clamp(opts.pseudoVowelWeight ?? DEFAULT_SYNTH_OPTIONS.pseudoVowelWeight, 0, 1),
        mouth: clamp(opts.mouth ?? DEFAULT_SYNTH_OPTIONS.mouth, 64, 192),
        throat: clamp(opts.throat ?? DEFAULT_SYNTH_OPTIONS.throat, 64, 192),
        applyPhonology: opts.applyPhonology ?? DEFAULT_SYNTH_OPTIONS.applyPhonology,
        glottalZeroGlide: opts.glottalZeroGlide ?? DEFAULT_SYNTH_OPTIONS.glottalZeroGlide,
        singMode: opts.singMode ?? DEFAULT_SYNTH_OPTIONS.singMode,
        groupOverrides: opts.groupOverrides ? { ...opts.groupOverrides } : {},
    };
}
function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}
function lerp(a, b, t) {
    return a + (b - a) * t;
}
function resolveVowelFormants(vowel, theory, mouthScale, throatScale) {
    const spec = VOWEL_SPECS[vowel] ?? VOWEL_SPECS["ㅏ"];
    const base = theory === "han-pure-900" && spec.hanPure900 ? spec.hanPure900 : spec.acoustic;
    const end = {
        f1: base.f1 * mouthScale,
        f2: base.f2 * throatScale,
        f3: base.f3 * throatScale,
    };
    if (spec.glideFrom) {
        return {
            start: {
                f1: spec.glideFrom.f1 * mouthScale,
                f2: spec.glideFrom.f2 * throatScale,
                f3: spec.glideFrom.f3 * throatScale,
            },
            end,
            glideRatio: spec.glideRatio ?? 0.35,
        };
    }
    return { start: end, end, glideRatio: 0 };
}
function resolveConsonantTarget(group, vowel, vowelAnchor, theory, overrides, weight, mouthScale, throatScale) {
    const gSpec = CONSONANT_GROUPS[group];
    const ov = overrides[group];
    if (theory === "sam-locus") {
        // SAM (1982): glottal assimilates to adjacent vowel; velar splits front/back
        let base;
        if (group === "glottal") {
            base = {
                f1: vowelAnchor.f1 / mouthScale,
                f2: vowelAnchor.f2 / throatScale,
                f3: vowelAnchor.f3 / throatScale,
            };
        }
        else if (group === "velar" && !isFrontVowel(vowel) && gSpec.samLocusBack) {
            base = gSpec.samLocusBack;
        }
        else {
            base = gSpec.samLocus;
        }
        const raw = {
            f1: (ov?.f1 ?? base.f1) * mouthScale,
            f2: (ov?.f2 ?? base.f2) * throatScale,
            f3: (ov?.f3 ?? base.f3) * throatScale,
        };
        return {
            f1: lerp(vowelAnchor.f1, raw.f1, weight),
            f2: lerp(vowelAnchor.f2, raw.f2, weight),
            f3: lerp(vowelAnchor.f3, raw.f3, weight),
        };
    }
    // 한태동 속모음 좌표 (han-sejong / han-pure-900)
    const raw = {
        f1: (ov?.f1 ?? gSpec.hanCoords.f1) * mouthScale,
        f2: (ov?.f2 ?? gSpec.hanCoords.f2) * throatScale,
        f3: (ov?.f3 ?? gSpec.hanCoords.f3) * throatScale,
    };
    return {
        f1: lerp(vowelAnchor.f1, raw.f1, weight),
        f2: lerp(vowelAnchor.f2, raw.f2, weight),
        f3: lerp(vowelAnchor.f3, raw.f3, weight),
    };
}
/**
 * Computes the transition endpoint for a consonant in onset2/coda1.
 * For `han-sejong`, oral stops & nasals blend F1 smoothly toward closure (220 Hz)
 * while preserving the 7-group 속모음 F2/F3 target.
 * Used identically by both `onset2` (start) and `coda1` (end) so mirror symmetry is exact.
 */
function resolveTransitionEndpoint(group, cTarget, manner, theory) {
    if (theory === "han-sejong" && (manner === "stop" || manner === "nasal" || manner === "affricate")) {
        const closureF1 = 220;
        return {
            f1: 0.35 * closureF1 + 0.65 * cTarget.f1,
            f2: cTarget.f2,
            f3: cTarget.f3,
        };
    }
    return cTarget;
}
function phonationPitchFactor(phonation) {
    switch (phonation) {
        case "jeoncheong":
            return 0.94;
        case "chacheong":
            return 1.11;
        case "jeontak":
            return 1.09;
        default:
            return 1.0;
    }
}
function phonationOpenQuotient(phonation) {
    switch (phonation) {
        case "jeontak":
            return 0.38; // pressed / tense
        case "jeoncheong":
            return 0.56; // softer / slightly breathy
        case "chacheong":
            return 0.54;
        default:
            return 0.5;
    }
}
function adjustBurstHzForVowel(group, fric1Hz, vowel) {
    if (group === "velar") {
        return isFrontVowel(vowel) ? Math.max(fric1Hz, 2650) : Math.min(fric1Hz, 1750);
    }
    return fric1Hz;
}
export function buildKoreanTimeline(text, opts = {}) {
    const options = resolveSynthOptions(opts);
    const { normalizedText, syllables, logs: phonologyLogs } = parseKoreanText(text, options.applyPhonology);
    const mouthScale = options.mouth / 128;
    const throatScale = options.throat / 128;
    const cvNominalFrames = Math.max(1, Math.round(options.cvTransitionMs / options.frameMs));
    const vcNominalFrames = options.lockSymmetry
        ? cvNominalFrames
        : Math.max(1, Math.round(options.vcTransitionMs / options.frameMs));
    const drafts = [];
    for (let si = 0; si < syllables.length; si++) {
        const syl = syllables[si];
        const isPhraseFinal = si === syllables.length - 1 || syl.pauseAfterMs >= 120;
        const { start: vStart, end: vEnd, glideRatio } = resolveVowelFormants(syl.vowel, options.theory, mouthScale, throatScale);
        const onsetJamo = syl.onset ?? "ㅇ";
        const onsetGroup = syl.onsetGroup ?? "glottal";
        const onsetSpec = CONSONANT_SPECS[onsetJamo] ?? CONSONANT_GROUPS.glottal;
        const onsetGroupSpec = CONSONANT_GROUPS[onsetGroup];
        const onsetManner = getConsonantManner(syl.onset, "onset");
        const onsetPseudo = onsetGroupSpec.pseudoVowel;
        const onsetPhonation = syl.onsetPhonation;
        const onsetCTarget = resolveConsonantTarget(onsetGroup, syl.vowel, vStart, options.theory, options.groupOverrides, options.pseudoVowelWeight, mouthScale, throatScale);
        const onsetTransStart = resolveTransitionEndpoint(onsetGroup, onsetCTarget, onsetManner, options.theory);
        const onsetFric1 = "fric1Hz" in onsetSpec
            ? adjustBurstHzForVowel(onsetGroup, onsetSpec.fric1Hz, syl.vowel)
            : onsetGroupSpec.burst.f1;
        const onsetFric1Bw = "fric1Bw" in onsetSpec ? onsetSpec.fric1Bw : onsetGroupSpec.burst.bw1;
        const onsetFric2 = "fric2Hz" in onsetSpec ? onsetSpec.fric2Hz : onsetGroupSpec.burst.f2;
        const onsetFric2Bw = "fric2Bw" in onsetSpec ? onsetSpec.fric2Bw : onsetGroupSpec.burst.bw2;
        const pushFrame = (d) => {
            drafts.push(d);
        };
        const baseOnsetFrame = (overrides) => ({
            syllableIndex: si,
            syllableChar: syl.surfaceChar,
            stage: "onset1",
            jamo: onsetJamo,
            group: onsetGroup,
            pseudoVowel: onsetPseudo,
            phonation: onsetPhonation,
            f0: options.baseF0,
            f1: onsetCTarget.f1,
            f2: onsetCTarget.f2,
            f3: onsetCTarget.f3,
            bw1: 80,
            bw2: 110,
            bw3: 160,
            av: 0,
            ah: 0,
            af: 0,
            openQuotient: phonationOpenQuotient(onsetPhonation),
            nasalMix: 0,
            nasalZeroHz: onsetGroupSpec.nasalZeroHz,
            fric1Hz: onsetFric1,
            fric1Bw: onsetFric1Bw,
            fric2Hz: onsetFric2,
            fric2Bw: onsetFric2Bw,
            symmetryPairFrame: null,
            ...overrides,
        });
        // === Stage 1: onset1 (초성 제1부: 발성 부위 · 청탁 4계) ===
        if (onsetManner === "zero") {
            // No onset1 frames for null onset ㅇ
        }
        else if (onsetManner === "glottal_fric") {
            const n = onsetPhonation === "jeontak" ? 6 : 5;
            for (let k = 0; k < n; k++) {
                pushFrame(baseOnsetFrame({
                    f1: options.theory === "sam-locus" ? vStart.f1 : onsetCTarget.f1,
                    f2: options.theory === "sam-locus" ? vStart.f2 : onsetCTarget.f2,
                    f3: options.theory === "sam-locus" ? vStart.f3 : onsetCTarget.f3,
                    bw1: 120,
                    bw2: 150,
                    bw3: 210,
                    av: 0,
                    ah: onsetPhonation === "jeontak" ? 0.56 : 0.48,
                    af: 0,
                }));
            }
        }
        else if (onsetManner === "nasal") {
            const nasalF1 = options.theory === "han-pure-900" ? onsetCTarget.f1 : 260;
            for (let k = 0; k < 5; k++) {
                pushFrame(baseOnsetFrame({
                    f1: nasalF1,
                    f2: onsetCTarget.f2,
                    f3: onsetCTarget.f3,
                    bw1: 110,
                    bw2: 160,
                    bw3: 210,
                    av: 0.62,
                    ah: 0.02,
                    af: 0,
                    nasalMix: 0.72,
                }));
            }
        }
        else if (onsetManner === "liquid") {
            // Ballistic alveolar tap [ɾ]: brief 10 ms tongue-tip closure dip at frame 1
            const tapSpecs = [
                { av: 0.54, f1: 340, af: 0.02 },
                { av: 0.24, f1: 270, af: 0.12 },
                { av: 0.58, f1: 380, af: 0.03 },
            ];
            for (let k = 0; k < 3; k++) {
                const spec = tapSpecs[k];
                const f1Val = options.theory === "han-pure-900"
                    ? onsetCTarget.f1
                    : options.theory === "sam-locus"
                        ? spec.f1 + 40
                        : spec.f1;
                pushFrame(baseOnsetFrame({
                    f1: f1Val,
                    f2: options.theory === "sam-locus" ? 1320 : onsetCTarget.f2,
                    f3: options.theory === "sam-locus" ? 2100 : onsetCTarget.f3,
                    bw1: k === 1 ? 120 : 95,
                    bw2: 130,
                    bw3: 180,
                    av: spec.av,
                    af: spec.af,
                    ah: 0.02,
                }));
            }
        }
        else if (onsetManner === "fricative") {
            const isSemidental = onsetJamo === "ㅿ";
            const isVoiced = isSemidental || onsetJamo === "ㅸ";
            const n = onsetPhonation === "jeontak" ? 7 : 6;
            for (let k = 0; k < n; k++) {
                const env = k === 0 || k === n - 1 ? 0.75 : 1.0;
                if (isSemidental) {
                    // 반치음 ㅿ: tighter oral constriction during onset1, then releases via 〈ㅗ〉 속모음 in onset2
                    pushFrame(baseOnsetFrame({
                        f1: options.theory === "han-pure-900" ? onsetCTarget.f1 : 260,
                        bw1: 110,
                        av: 0.52 * env,
                        af: 0.44 * env,
                        ah: 0.03,
                        fric1Hz: 4600,
                        fric2Hz: 2900,
                    }));
                }
                else {
                    pushFrame(baseOnsetFrame({
                        av: isVoiced ? 0.52 * env : 0,
                        af: (isVoiced ? 0.34 : onsetPhonation === "jeontak" ? 0.56 : 0.48) * env,
                        ah: isVoiced ? 0.03 : 0.12 * env,
                    }));
                }
            }
        }
        else if (onsetManner === "stop" || onsetManner === "affricate") {
            const isAffricate = onsetManner === "affricate";
            if (onsetPhonation === "jeoncheong") {
                if (syl.intervocalicVoiced) {
                    // 2 frames voiced closure + 1-2 frames gentle burst
                    for (let k = 0; k < 2; k++) {
                        pushFrame(baseOnsetFrame({
                            f1: options.theory === "han-pure-900" ? onsetCTarget.f1 : 190,
                            bw1: 130,
                            av: 0.22,
                            af: 0,
                            ah: 0,
                        }));
                    }
                    const burstFrames = isAffricate ? 2 : 1;
                    for (let k = 0; k < burstFrames; k++) {
                        const burstBoost = k === 0 ? 0.1 : 0;
                        pushFrame(baseOnsetFrame({
                            f1: onsetTransStart.f1,
                            av: 0.42,
                            af: Math.min(0.65, (isAffricate ? 0.34 : 0.24) + burstBoost),
                            ah: 0.08,
                        }));
                    }
                }
                else {
                    // Word-initial lenis: 3 closure + 1-2 burst + 2-3 moderate VOT aspiration
                    for (let k = 0; k < 3; k++) {
                        pushFrame(baseOnsetFrame({ av: 0, af: 0, ah: 0 }));
                    }
                    const burstFrames = isAffricate ? 2 : 1;
                    for (let k = 0; k < burstFrames; k++) {
                        const burstBoost = k === 0 ? 0.1 : 0;
                        pushFrame(baseOnsetFrame({
                            f1: onsetTransStart.f1,
                            av: 0,
                            af: Math.min(0.65, (isAffricate ? 0.42 : 0.36) + burstBoost),
                            ah: 0.24,
                        }));
                    }
                    const votFrames = isAffricate ? 3 : 2;
                    for (let k = 0; k < votFrames; k++) {
                        pushFrame(baseOnsetFrame({
                            f1: onsetTransStart.f1,
                            av: 0,
                            af: isAffricate ? 0.36 : 0.08,
                            ah: 0.34,
                        }));
                    }
                }
            }
            else if (onsetPhonation === "chacheong") {
                // Aspirated: 3 closure + 2 strong burst + 4-5 strong VOT aspiration
                for (let k = 0; k < 3; k++) {
                    pushFrame(baseOnsetFrame({ av: 0, af: 0, ah: 0 }));
                }
                for (let k = 0; k < 2; k++) {
                    const burstBoost = k === 0 ? 0.1 : 0;
                    pushFrame(baseOnsetFrame({
                        f1: onsetTransStart.f1,
                        av: 0,
                        af: Math.min(0.65, (isAffricate ? 0.50 : 0.46) + burstBoost),
                        ah: 0.34,
                    }));
                }
                const votFrames = isAffricate ? 5 : 4;
                for (let k = 0; k < votFrames; k++) {
                    pushFrame(baseOnsetFrame({
                        f1: onsetTransStart.f1,
                        av: 0,
                        af: isAffricate ? 0.42 : 0.10,
                        ah: 0.48,
                    }));
                }
            }
            else {
                // Tense (전탁): 5 tense silent closure + 1 sharp burst (immediate voicing)
                for (let k = 0; k < 5; k++) {
                    pushFrame(baseOnsetFrame({ av: 0, af: 0, ah: 0 }));
                }
                pushFrame(baseOnsetFrame({
                    f1: onsetTransStart.f1,
                    av: 0,
                    af: Math.min(0.65, (isAffricate ? 0.52 : 0.44) + 0.1),
                    ah: 0.08,
                }));
            }
        }
        // === Stage 2: onset2 (초성 제2부: 속모음 · 유사모음, CV 발산 전이) ===
        const hasOnset2 = onsetManner !== "zero" || options.glottalZeroGlide;
        const onset2StartIdx = drafts.length;
        let onset2Count = 0;
        const onsetF0Factor = onsetManner === "zero" || onsetManner === "nasal" || onsetManner === "liquid"
            ? 1.0
            : phonationPitchFactor(onsetPhonation);
        const onsetOq = phonationOpenQuotient(onsetPhonation);
        if (hasOnset2) {
            onset2Count = onsetManner === "zero" ? Math.min(2, cvNominalFrames) : cvNominalFrames;
            for (let k = 0; k < onset2Count; k++) {
                const t = (k + 0.5) / onset2Count;
                const f1 = lerp(onsetTransStart.f1, vStart.f1, t);
                const f2 = lerp(onsetTransStart.f2, vStart.f2, t);
                const f3 = lerp(onsetTransStart.f3, vStart.f3, t);
                const f0Factor = lerp(onsetF0Factor, 1.0, t * 0.5);
                const av = lerp(0.62, 0.92, t);
                const nasalMix = onsetManner === "nasal" ? lerp(0.32, 0.0, t) : 0;
                pushFrame({
                    syllableIndex: si,
                    syllableChar: syl.surfaceChar,
                    stage: "onset2",
                    jamo: onsetJamo,
                    group: onsetGroup,
                    pseudoVowel: onsetPseudo,
                    phonation: onsetPhonation,
                    f0: options.baseF0 * f0Factor,
                    f1,
                    f2,
                    f3,
                    bw1: lerp(90, 65, t),
                    bw2: lerp(120, 95, t),
                    bw3: lerp(170, 140, t),
                    av,
                    ah: onsetPhonation === "chacheong" ? lerp(0.18, 0.03, t) : 0.035,
                    af: onsetManner === "affricate" || onsetManner === "fricative" ? lerp(0.12, 0.0, t) : 0,
                    openQuotient: lerp(onsetOq, 0.5, t),
                    nasalMix,
                    nasalZeroHz: onsetGroupSpec.nasalZeroHz,
                    fric1Hz: onsetFric1,
                    fric1Bw: onsetFric1Bw,
                    fric2Hz: onsetFric2,
                    fric2Bw: onsetFric2Bw,
                    symmetryPairFrame: null,
                });
            }
        }
        // === Stage 3: nucleus (중성 모음핵: 거울 역대칭 축) ===
        let nucFrames = syl.coda ? 8 : 10;
        if (isPhraseFinal)
            nucFrames += 2;
        if (syl.toneMark === "sang")
            nucFrames = Math.round(nucFrames * 1.3);
        for (let k = 0; k < nucFrames; k++) {
            const pos = nucFrames > 1 ? k / (nucFrames - 1) : 1;
            let f1 = vEnd.f1;
            let f2 = vEnd.f2;
            let f3 = vEnd.f3;
            if (glideRatio > 0) {
                const g = clamp(pos / glideRatio, 0, 1);
                f1 = lerp(vStart.f1, vEnd.f1, g);
                f2 = lerp(vStart.f2, vEnd.f2, g);
                f3 = lerp(vStart.f3, vEnd.f3, g);
            }
            // Smoothly relax onset F0 perturbation back to neutral over first 40% of nucleus
            const relax = clamp(pos / 0.4, 0, 1);
            const midF0 = lerp(onsetF0Factor, 1.0, 0.5);
            const f0Factor = hasOnset2 ? lerp(midF0, 1.0, relax) : 1.0;
            pushFrame({
                syllableIndex: si,
                syllableChar: syl.surfaceChar,
                stage: "nucleus",
                jamo: syl.vowel,
                group: null,
                pseudoVowel: null,
                phonation: null,
                f0: options.baseF0 * f0Factor,
                f1,
                f2,
                f3,
                bw1: options.theory === "han-pure-900" ? 55 : 65,
                bw2: options.theory === "han-pure-900" ? 80 : 95,
                bw3: options.theory === "han-pure-900" ? 130 : 140,
                av: 0.92,
                ah: 0.03,
                af: 0,
                openQuotient: 0.5,
                nasalMix: 0,
                nasalZeroHz: 1100,
                fric1Hz: 2500,
                fric1Bw: 900,
                fric2Hz: 4200,
                fric2Bw: 1100,
                symmetryPairFrame: null,
            });
        }
        // === Stage 4 & 5: coda1 (공동모음 VC 수렴 전이) + coda2 (폐쇄 · 청탁 4계 마감) ===
        if (syl.coda) {
            const codaJamo = syl.coda;
            const codaGroup = syl.codaGroup ?? "velar";
            const codaGroupSpec = CONSONANT_GROUPS[codaGroup];
            const codaSpec = CONSONANT_SPECS[codaJamo];
            const codaManner = getConsonantManner(codaJamo, "coda");
            const codaPseudo = codaGroupSpec.pseudoVowel;
            const codaPhonation = syl.codaPhonation;
            const codaCTarget = resolveConsonantTarget(codaGroup, syl.vowel, vEnd, options.theory, options.groupOverrides, options.pseudoVowelWeight, mouthScale, throatScale);
            const codaTransEnd = resolveTransitionEndpoint(codaGroup, codaCTarget, codaManner, options.theory);
            const codaFric1 = codaSpec?.fric1Hz ?? codaGroupSpec.burst.f1;
            const codaFric1Bw = codaSpec?.fric1Bw ?? codaGroupSpec.burst.bw1;
            const codaFric2 = codaSpec?.fric2Hz ?? codaGroupSpec.burst.f2;
            const codaFric2Bw = codaSpec?.fric2Bw ?? codaGroupSpec.burst.bw2;
            const coda1StartIdx = drafts.length;
            const coda1Count = vcNominalFrames;
            for (let k = 0; k < coda1Count; k++) {
                // Exact mirror of onset2: t = (k + 0.5) / coda1Count from vEnd -> codaTransEnd
                const t = (k + 0.5) / coda1Count;
                const f1 = lerp(vEnd.f1, codaTransEnd.f1, t);
                const f2 = lerp(vEnd.f2, codaTransEnd.f2, t);
                const f3 = lerp(vEnd.f3, codaTransEnd.f3, t);
                const av = lerp(0.92, 0.62, t);
                const nasalMix = codaManner === "nasal" ? lerp(0.0, 0.32, t) : 0;
                pushFrame({
                    syllableIndex: si,
                    syllableChar: syl.surfaceChar,
                    stage: "coda1",
                    jamo: codaJamo,
                    group: codaGroup,
                    pseudoVowel: codaPseudo,
                    phonation: codaPhonation,
                    f0: options.baseF0,
                    f1,
                    f2,
                    f3,
                    bw1: lerp(65, 90, t),
                    bw2: lerp(95, 120, t),
                    bw3: lerp(140, 170, t),
                    av,
                    ah: 0.03,
                    af: 0,
                    openQuotient: 0.5,
                    nasalMix,
                    nasalZeroHz: codaGroupSpec.nasalZeroHz,
                    fric1Hz: codaFric1,
                    fric1Bw: codaFric1Bw,
                    fric2Hz: codaFric2,
                    fric2Bw: codaFric2Bw,
                    symmetryPairFrame: null,
                });
            }
            // Link mirror pairs bidirectionally between onset2[k] and coda1[n - 1 - k]
            if (onset2Count > 0 && onset2Count === coda1Count) {
                for (let k = 0; k < onset2Count; k++) {
                    const leftIdx = onset2StartIdx + k;
                    const rightIdx = coda1StartIdx + (coda1Count - 1 - k);
                    drafts[leftIdx].symmetryPairFrame = rightIdx;
                    drafts[rightIdx].symmetryPairFrame = leftIdx;
                }
            }
            // Stage 5: coda2 (폐쇄 · 마감)
            if (codaManner === "nasal") {
                const nasalF1 = options.theory === "han-pure-900" ? codaCTarget.f1 : 260;
                for (let k = 0; k < 5; k++) {
                    const t = k / 4;
                    pushFrame({
                        syllableIndex: si,
                        syllableChar: syl.surfaceChar,
                        stage: "coda2",
                        jamo: codaJamo,
                        group: codaGroup,
                        pseudoVowel: codaPseudo,
                        phonation: codaPhonation,
                        f0: options.baseF0,
                        f1: nasalF1,
                        f2: codaCTarget.f2,
                        f3: codaCTarget.f3,
                        bw1: 115,
                        bw2: 165,
                        bw3: 215,
                        av: lerp(0.56, 0.35, t),
                        ah: 0.02,
                        af: 0,
                        openQuotient: 0.5,
                        nasalMix: 0.75,
                        nasalZeroHz: codaGroupSpec.nasalZeroHz,
                        fric1Hz: codaFric1,
                        fric1Bw: codaFric1Bw,
                        fric2Hz: codaFric2,
                        fric2Bw: codaFric2Bw,
                        symmetryPairFrame: null,
                    });
                }
            }
            else if (codaManner === "liquid") {
                // Coda lateral approximant [l]: sustained voicing + lateral side-cavity notch (~2150 Hz)
                for (let k = 0; k < 5; k++) {
                    const t = k / 4;
                    pushFrame({
                        syllableIndex: si,
                        syllableChar: syl.surfaceChar,
                        stage: "coda2",
                        jamo: codaJamo,
                        group: codaGroup,
                        pseudoVowel: codaPseudo,
                        phonation: codaPhonation,
                        f0: options.baseF0,
                        f1: options.theory === "han-pure-900"
                            ? codaCTarget.f1
                            : options.theory === "sam-locus"
                                ? 383
                                : 360,
                        f2: options.theory === "sam-locus" ? 1150 : codaCTarget.f2,
                        f3: options.theory === "sam-locus" ? 2600 : codaCTarget.f3,
                        bw1: 95,
                        bw2: 150,
                        bw3: 190,
                        av: lerp(0.68, 0.42, t),
                        ah: 0.02,
                        af: 0,
                        openQuotient: 0.5,
                        nasalMix: 0.24,
                        nasalZeroHz: 2150,
                        fric1Hz: codaFric1,
                        fric1Bw: codaFric1Bw,
                        fric2Hz: codaFric2,
                        fric2Bw: codaFric2Bw,
                        symmetryPairFrame: null,
                    });
                }
            }
            else {
                // Unreleased Korean stop coda (불파음 ㄱ, ㄷ, ㅂ): 1 damping frame + 4 silent closure frames
                pushFrame({
                    syllableIndex: si,
                    syllableChar: syl.surfaceChar,
                    stage: "coda2",
                    jamo: codaJamo,
                    group: codaGroup,
                    pseudoVowel: codaPseudo,
                    phonation: codaPhonation,
                    f0: options.baseF0,
                    f1: codaTransEnd.f1,
                    f2: codaTransEnd.f2,
                    f3: codaTransEnd.f3,
                    bw1: 120,
                    bw2: 140,
                    bw3: 180,
                    av: 0.14,
                    ah: 0,
                    af: 0,
                    openQuotient: 0.5,
                    nasalMix: 0,
                    nasalZeroHz: codaGroupSpec.nasalZeroHz,
                    fric1Hz: codaFric1,
                    fric1Bw: codaFric1Bw,
                    fric2Hz: codaFric2,
                    fric2Bw: codaFric2Bw,
                    symmetryPairFrame: null,
                });
                for (let k = 0; k < 4; k++) {
                    pushFrame({
                        syllableIndex: si,
                        syllableChar: syl.surfaceChar,
                        stage: "coda2",
                        jamo: codaJamo,
                        group: codaGroup,
                        pseudoVowel: codaPseudo,
                        phonation: codaPhonation,
                        f0: options.baseF0,
                        f1: codaCTarget.f1,
                        f2: codaCTarget.f2,
                        f3: codaCTarget.f3,
                        bw1: 120,
                        bw2: 140,
                        bw3: 180,
                        av: 0,
                        ah: 0,
                        af: 0,
                        openQuotient: 0.5,
                        nasalMix: 0,
                        nasalZeroHz: codaGroupSpec.nasalZeroHz,
                        fric1Hz: codaFric1,
                        fric1Bw: codaFric1Bw,
                        fric2Hz: codaFric2,
                        fric2Bw: codaFric2Bw,
                        symmetryPairFrame: null,
                    });
                }
            }
        }
        // === Pause frames ===
        const pauseFrames = Math.round(syl.pauseAfterMs / options.frameMs);
        for (let k = 0; k < pauseFrames; k++) {
            pushFrame({
                syllableIndex: si,
                syllableChar: syl.surfaceChar,
                stage: "pause",
                jamo: "",
                group: null,
                pseudoVowel: null,
                phonation: null,
                f0: options.baseF0,
                f1: vEnd.f1,
                f2: vEnd.f2,
                f3: vEnd.f3,
                bw1: 90,
                bw2: 120,
                bw3: 160,
                av: 0,
                ah: 0,
                af: 0,
                openQuotient: 0.5,
                nasalMix: 0,
                nasalZeroHz: 1100,
                fric1Hz: 2500,
                fric1Bw: 900,
                fric2Hz: 4200,
                fric2Bw: 1100,
                symmetryPairFrame: null,
            });
        }
    }
    // === Phrase Prosody Pass (Declination, Boundary Tone, 15C 방점) ===
    if (!options.singMode && drafts.length > 0) {
        const total = drafts.length;
        // Find frame spans for each syllable to apply boundary tone & tone mark cleanly
        const sylRanges = new Map();
        for (let idx = 0; idx < total; idx++) {
            const f = drafts[idx];
            if (f.stage === "pause")
                continue;
            const r = sylRanges.get(f.syllableIndex);
            if (!r)
                sylRanges.set(f.syllableIndex, { start: idx, end: idx });
            else
                r.end = idx;
        }
        for (let idx = 0; idx < total; idx++) {
            const f = drafts[idx];
            if (f.stage === "pause")
                continue;
            const posFrac = total > 1 ? idx / (total - 1) : 0;
            // Gentle declination (+4% -> -8%)
            let scale = 1.04 - 0.12 * posFrac;
            const syl = syllables[f.syllableIndex];
            const range = sylRanges.get(f.syllableIndex);
            const localFrac = range && range.end > range.start
                ? (idx - range.start) / (range.end - range.start)
                : 0.5;
            // Boundary tones on the syllable bearing punctuation
            if (syl.boundaryTone === "rise") {
                scale += 0.2 * localFrac;
            }
            else if (syl.boundaryTone === "fall") {
                scale -= 0.12 * localFrac;
            }
            else if (syl.boundaryTone === "cont") {
                scale += 0.06 * localFrac;
            }
            else if (syl.boundaryTone === "exclaim") {
                scale += 0.12 * (1 - localFrac) - 0.08 * localFrac;
            }
            // 15C Middle Korean tone marks (방점)
            if (syl.toneMark === "geo") {
                scale *= 1.14;
            }
            else if (syl.toneMark === "sang") {
                scale *= lerp(0.92, 1.16, localFrac);
            }
            f.f0 = clamp(f.f0 * scale, 55, 420);
        }
    }
    // Materialize immutable SynthFrame list with timeMs and SAM quantized bytes
    const frames = drafts.map((d, idx) => ({
        frameIndex: idx,
        timeMs: idx * options.frameMs,
        durationMs: options.frameMs,
        syllableIndex: d.syllableIndex,
        syllableChar: d.syllableChar,
        stage: d.stage,
        jamo: d.jamo,
        group: d.group,
        pseudoVowel: d.pseudoVowel,
        phonation: d.phonation,
        f0: d.f0,
        f1: d.f1,
        f2: d.f2,
        f3: d.f3,
        bw1: d.bw1,
        bw2: d.bw2,
        bw3: d.bw3,
        samF1: hzToSamByte(d.f1),
        samF2: hzToSamByte(d.f2),
        samF3: hzToSamByte(d.f3),
        av: d.av,
        ah: d.ah,
        af: d.af,
        openQuotient: d.openQuotient,
        nasalMix: d.nasalMix,
        nasalZeroHz: d.nasalZeroHz,
        fric1Hz: d.fric1Hz,
        fric1Bw: d.fric1Bw,
        fric2Hz: d.fric2Hz,
        fric2Bw: d.fric2Bw,
        symmetryPairFrame: d.symmetryPairFrame,
    }));
    return {
        inputText: text,
        normalizedText,
        syllables,
        phonologyLogs,
        frames,
        options,
    };
}
