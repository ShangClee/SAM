export type ConsonantGroupId = "labial" | "glottal" | "semidental" | "dental" | "velar" | "liquid" | "alveolar";
export type PhonationType = "jeoncheong" | "chacheong" | "jeontak" | "bulcheongbultak";
export type MannerType = "stop" | "affricate" | "fricative" | "nasal" | "liquid" | "zero" | "glottal_fric";
export type StageType = "onset1" | "onset2" | "nucleus" | "coda1" | "coda2" | "pause";
export type TheoryModel = "han-sejong" | "han-pure-900" | "sam-locus";
export type SynthEngine = "klatt" | "sam82";
export type BoundaryTone = "none" | "fall" | "rise" | "cont" | "exclaim";
export type ToneMark = "pyeong" | "geo" | "sang";
export interface FormantTriple {
    f1: number;
    f2: number;
    f3: number;
}
export interface GroupOverride {
    f1?: number;
    f2?: number;
    f3?: number;
}
export interface SynthOptions {
    engine?: SynthEngine;
    theory?: TheoryModel;
    frameMs?: number;
    baseF0?: number;
    cvTransitionMs?: number;
    vcTransitionMs?: number;
    lockSymmetry?: boolean;
    pseudoVowelWeight?: number;
    mouth?: number;
    throat?: number;
    applyPhonology?: boolean;
    glottalZeroGlide?: boolean;
    singMode?: boolean;
    groupOverrides?: Partial<Record<ConsonantGroupId, GroupOverride>>;
}
export interface ResolvedSynthOptions {
    engine: SynthEngine;
    theory: TheoryModel;
    frameMs: number;
    baseF0: number;
    cvTransitionMs: number;
    vcTransitionMs: number;
    lockSymmetry: boolean;
    pseudoVowelWeight: number;
    mouth: number;
    throat: number;
    applyPhonology: boolean;
    glottalZeroGlide: boolean;
    singMode: boolean;
    groupOverrides: Partial<Record<ConsonantGroupId, GroupOverride>>;
}
export interface SyllableUnit {
    index: number;
    rawChar: string;
    surfaceChar: string;
    onset: string | null;
    vowel: string;
    coda: string | null;
    onsetGroup: ConsonantGroupId | null;
    codaGroup: ConsonantGroupId | null;
    onsetPhonation: PhonationType | null;
    codaPhonation: PhonationType | null;
    intervocalicVoiced: boolean;
    pauseAfterMs: number;
    boundaryTone: BoundaryTone;
    toneMark: ToneMark;
}
export interface PhonologyLog {
    rule: string;
    before: string;
    after: string;
    detail: string;
}
export interface SynthFrame {
    frameIndex: number;
    timeMs: number;
    durationMs: number;
    syllableIndex: number;
    syllableChar: string;
    stage: StageType;
    jamo: string;
    group: ConsonantGroupId | null;
    pseudoVowel: string | null;
    phonation: PhonationType | null;
    f0: number;
    f1: number;
    f2: number;
    f3: number;
    bw1: number;
    bw2: number;
    bw3: number;
    samF1: number;
    samF2: number;
    samF3: number;
    av: number;
    ah: number;
    af: number;
    openQuotient: number;
    nasalMix: number;
    nasalZeroHz: number;
    fric1Hz: number;
    fric1Bw: number;
    fric2Hz: number;
    fric2Bw: number;
    symmetryPairFrame: number | null;
}
export interface SynthesisResult {
    inputText: string;
    normalizedText: string;
    syllables: SyllableUnit[];
    phonologyLogs: PhonologyLog[];
    frames: SynthFrame[];
    sampleRate: number;
    samplesF32: Float32Array;
    samplesU8?: Uint8Array;
    durationSec: number;
    peak: number;
    dcOffset: number;
    options: ResolvedSynthOptions;
}
export interface SpectrogramResult {
    frames: number;
    bins: number;
    fftSize: number;
    hopSize: number;
    sampleRate: number;
    maxFreqHz: number;
    dbData: Float32Array;
    durationSec: number;
}
export type SpeakerProfile = "male" | "female" | "child";
export type AlignMode = "linear" | "dtw";
export interface RealAnalysisOptions {
    speaker?: SpeakerProfile;
    trimSilence?: boolean;
    trimThresholdDb?: number;
    frameMs?: number;
}
export interface RealFrame {
    frameIndex: number;
    timeMs: number;
    rms: number;
    rmsDb: number;
    voiced: boolean;
    f0: number | null;
    f1: number | null;
    f2: number | null;
    f3: number | null;
    bw1: number | null;
    bw2: number | null;
    bw3: number | null;
}
export interface RealAudioAnalysis {
    sampleRate: number;
    rawDurationSec: number;
    trimmedStartSec: number;
    trimmedEndSec: number;
    samplesF32: Float32Array;
    durationSec: number;
    frames: RealFrame[];
    spectrogram: SpectrogramResult;
    speaker: SpeakerProfile;
    frameMs: number;
}
export interface ComparisonMetrics {
    alignMode: AlignMode;
    offsetMs: number;
    mappedRealFrames: (RealFrame | null)[];
    voicedOverlapCount: number;
    hanF1RmseHz: number | null;
    hanF2RmseHz: number | null;
    samF1RmseHz: number | null;
    samF2RmseHz: number | null;
    cvTransitionHanF2Rmse: number | null;
    cvTransitionSamF2Rmse: number | null;
    realSymmetryScore: number | null;
    realSymmetryMeanDiffHz: number | null;
    closerModel: "han-sejong" | "sam-locus" | "tie" | null;
}
export interface LocusSamplePoint {
    id: string;
    label: string;
    consonant: string;
    vowel: string;
    f2OnsetHz: number;
    f2VowelHz: number;
}
export interface LocusRegressionResult {
    count: number;
    slope: number;
    intercept: number;
    r2: number;
    locusIntersectHz: number | null;
}
export interface NearestFormantMatch {
    closestVowels: {
        vowel: string;
        ipa: string;
        f1: number;
        f2: number;
        distHz: number;
    }[];
    closestHanGroup: {
        group: ConsonantGroupId;
        nameKo: string;
        jamo: string;
        pseudoVowel: string;
        f1: number;
        f2: number;
        distHz: number;
    } | null;
    closestSamGroup: {
        group: ConsonantGroupId;
        nameKo: string;
        jamo: string;
        f2: number;
        distHz: number;
    } | null;
    cursorBandMatch: {
        label: string;
        kind: "formant" | "burst" | "nasal" | "band";
        detail: string;
    } | null;
}
