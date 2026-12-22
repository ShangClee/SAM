import { computeSpectrogram, fftRadix2 } from "./audio.js";
import { CONSONANT_GROUPS, CONSONANT_GROUP_ORDER, VOWEL_SPECS } from "./phonetics.js";
export const SPEAKER_PROFILES = {
    male: {
        id: "male",
        label: "성인 남성 (LPC 12차)",
        lpcOrder: 12,
        targetSr: 10_000,
        minF0: 70,
        maxF0: 230,
        maxFormantHz: 4600,
    },
    female: {
        id: "female",
        label: "성인 여성 (LPC 10차)",
        lpcOrder: 10,
        targetSr: 11_000,
        minF0: 130,
        maxF0: 360,
        maxFormantHz: 5100,
    },
    child: {
        id: "child",
        label: "아동 / 고음 (LPC 8차)",
        lpcOrder: 8,
        targetSr: 12_000,
        minF0: 190,
        maxF0: 480,
        maxFormantHz: 5600,
    },
};
function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}
function median(values) {
    if (values.length === 0)
        return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}
/** Trim leading and trailing silence using 10 ms frame RMS relative to peak RMS. */
export function trimSilencePcm(samples, sampleRate, thresholdDb = -34, padMs = 25) {
    if (samples.length === 0 || sampleRate <= 0) {
        return { samples: new Float32Array(0), startSec: 0, endSec: 0 };
    }
    const winLen = Math.max(16, Math.round(sampleRate * 0.01));
    const numFrames = Math.max(1, Math.floor(samples.length / winLen));
    const rmsArr = new Float32Array(numFrames);
    let peakRms = 0;
    for (let f = 0; f < numFrames; f++) {
        const start = f * winLen;
        const end = Math.min(samples.length, start + winLen);
        let sq = 0;
        for (let i = start; i < end; i++) {
            const s = samples[i];
            sq += s * s;
        }
        const r = Math.sqrt(sq / Math.max(1, end - start));
        rmsArr[f] = r;
        if (r > peakRms)
            peakRms = r;
    }
    if (peakRms < 1e-5) {
        return { samples: new Float32Array(samples), startSec: 0, endSec: samples.length / sampleRate };
    }
    const thresh = peakRms * Math.pow(10, thresholdDb / 20);
    let first = -1;
    let last = -1;
    for (let f = 0; f < numFrames; f++) {
        if (rmsArr[f] >= thresh) {
            if (first === -1)
                first = f;
            last = f;
        }
    }
    if (first === -1) {
        return { samples: new Float32Array(samples), startSec: 0, endSec: samples.length / sampleRate };
    }
    const padSamples = Math.round((sampleRate * padMs) / 1000);
    const startIdx = Math.max(0, first * winLen - padSamples);
    const endIdx = Math.min(samples.length, (last + 1) * winLen + padSamples);
    return {
        samples: samples.slice(startIdx, endIdx),
        startSec: startIdx / sampleRate,
        endSec: endIdx / sampleRate,
    };
}
/** 2nd-order Butterworth LPF at `0.44 * targetRate` + linear resampling for alias-free LPC. */
export function downsampleWithLpf(samples, inRate, targetRate) {
    if (samples.length === 0 || inRate <= 0 || targetRate <= 0)
        return new Float32Array(0);
    if (Math.abs(inRate - targetRate) < 1)
        return new Float32Array(samples);
    let src = samples;
    if (targetRate < inRate) {
        const fc = 0.44 * targetRate;
        const w0 = (2 * Math.PI * fc) / inRate;
        const cosW0 = Math.cos(w0);
        const alpha = Math.sin(w0) / Math.SQRT2;
        const b0 = (1 - cosW0) * 0.5;
        const b1 = 1 - cosW0;
        const b2 = (1 - cosW0) * 0.5;
        const a0 = 1 + alpha;
        const a1 = -2 * cosW0;
        const a2 = 1 - alpha;
        const nb0 = b0 / a0;
        const nb1 = b1 / a0;
        const nb2 = b2 / a0;
        const na1 = a1 / a0;
        const na2 = a2 / a0;
        const filtered = new Float32Array(samples.length);
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < samples.length; i++) {
            const x = samples[i];
            const y = nb0 * x + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
            x2 = x1;
            x1 = x;
            y2 = y1;
            y1 = y;
            filtered[i] = y;
        }
        src = filtered;
    }
    const ratio = inRate / targetRate;
    const outLen = Math.max(1, Math.round(src.length * (targetRate / inRate)));
    const out = new Float32Array(outLen);
    const last = src.length - 1;
    for (let i = 0; i < outLen; i++) {
        const pos = i * ratio;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        if (idx >= last) {
            out[i] = src[last];
        }
        else {
            out[i] = src[idx] + (src[idx + 1] - src[idx]) * frac;
        }
    }
    return out;
}
/** YIN pitch estimator with cumulative mean normalized difference and parabolic interpolation. */
export function estimatePitchYin(frame, sampleRate, minF0, maxF0) {
    const n = frame.length;
    const minLag = Math.max(2, Math.floor(sampleRate / maxF0));
    const maxLag = Math.min(Math.floor(n * 0.55), Math.ceil(sampleRate / minF0));
    if (maxLag <= minLag + 2)
        return { f0: null, voiced: false, clarity: 0 };
    const diff = new Float32Array(maxLag + 1);
    const winLen = n - maxLag;
    for (let tau = 1; tau <= maxLag; tau++) {
        let sum = 0;
        for (let i = 0; i < winLen; i++) {
            const d = frame[i] - frame[i + tau];
            sum += d * d;
        }
        diff[tau] = sum;
    }
    const cmnd = new Float32Array(maxLag + 1);
    cmnd[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
        runningSum += diff[tau];
        cmnd[tau] = runningSum > 1e-12 ? (diff[tau] * tau) / runningSum : 1;
    }
    // Pick first dip below threshold, else global minimum
    const threshold = 0.22;
    let tauBest = -1;
    for (let tau = minLag; tau <= maxLag; tau++) {
        if (cmnd[tau] < threshold) {
            while (tau + 1 <= maxLag && cmnd[tau + 1] < cmnd[tau]) {
                tau++;
            }
            tauBest = tau;
            break;
        }
    }
    if (tauBest === -1) {
        let minVal = Infinity;
        for (let tau = minLag; tau <= maxLag; tau++) {
            if (cmnd[tau] < minVal) {
                minVal = cmnd[tau];
                tauBest = tau;
            }
        }
    }
    const minCmnd = cmnd[tauBest];
    const clarity = clamp(1 - minCmnd, 0, 1);
    // Parabolic interpolation around tauBest
    let refinedTau = tauBest;
    if (tauBest > minLag && tauBest < maxLag) {
        const y0 = cmnd[tauBest - 1];
        const y1 = cmnd[tauBest];
        const y2 = cmnd[tauBest + 1];
        const denom = 2 * (y0 - 2 * y1 + y2);
        if (Math.abs(denom) > 1e-9) {
            refinedTau = tauBest + clamp((y0 - y2) / denom, -0.5, 0.5);
        }
    }
    const voiced = clarity > 0.65 && refinedTau > 0;
    const f0 = voiced ? sampleRate / refinedTau : null;
    if (f0 !== null && (f0 < minF0 * 0.9 || f0 > maxF0 * 1.1)) {
        return { f0: null, voiced: false, clarity };
    }
    return { f0, voiced, clarity };
}
/** Levinson-Durbin LPC envelope peak picker returning ordered (F1, F2, F3) and 3-dB BWs. */
export function extractFormantsLpc(frame, sampleRate, order, maxFormantHz) {
    const n = frame.length;
    if (n < order + 8) {
        return { f1: null, f2: null, f3: null, bw1: null, bw2: null, bw3: null };
    }
    // Pre-emphasis + Hamming window
    const win = new Float32Array(n);
    let prev = frame[0];
    for (let i = 0; i < n; i++) {
        const x = frame[i];
        const pre = x - 0.97 * prev;
        prev = x;
        const h = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1));
        win[i] = pre * h;
    }
    // Autocorrelation r[0..order]
    const r = new Float64Array(order + 1);
    for (let lag = 0; lag <= order; lag++) {
        let sum = 0;
        for (let i = lag; i < n; i++) {
            sum += win[i] * win[i - lag];
        }
        r[lag] = sum;
    }
    if (r[0] < 1e-9) {
        return { f1: null, f2: null, f3: null, bw1: null, bw2: null, bw3: null };
    }
    // Tiny diagonal loading for stability on pure tones / silence
    r[0] *= 1.0001;
    // Levinson-Durbin recursion for A(z) = 1 + a[1] z^-1 + ... + a[order] z^-order
    const a = new Float64Array(order + 1);
    const aPrev = new Float64Array(order + 1);
    a[0] = 1;
    let err = r[0];
    for (let m = 1; m <= order; m++) {
        let sum = 0;
        for (let j = 1; j < m; j++) {
            sum += a[j] * r[m - j];
        }
        const k = -(r[m] + sum) / err;
        for (let j = 0; j < m; j++)
            aPrev[j] = a[j];
        a[m] = k;
        for (let j = 1; j < m; j++) {
            a[j] = aPrev[j] + k * aPrev[m - j];
        }
        err *= 1 - k * k;
        if (err <= 1e-12)
            break;
    }
    // Evaluate LPC spectrum 1 / |A(e^{jw})| via 1024-pt Radix-2 FFT
    const fftSize = 1024;
    const re = new Float32Array(fftSize);
    const im = new Float32Array(fftSize);
    for (let i = 0; i <= order; i++)
        re[i] = a[i];
    fftRadix2(re, im);
    const bins = fftSize >> 1;
    const db = new Float32Array(bins);
    for (let b = 0; b < bins; b++) {
        const mag = Math.hypot(re[b], im[b]);
        db[b] = -20 * Math.log10(Math.max(mag, 1e-5));
    }
    const binHz = sampleRate / fftSize;
    const minBin = Math.max(2, Math.ceil(160 / binHz));
    const maxBin = Math.min(bins - 2, Math.floor(Math.min(maxFormantHz, sampleRate * 0.48) / binHz));
    const peaks = [];
    for (let b = minBin; b < maxBin; b++) {
        if (db[b] > db[b - 1] && db[b] >= db[b + 1]) {
            // Parabolic refinement
            const y0 = db[b - 1];
            const y1 = db[b];
            const y2 = db[b + 1];
            const denom = 2 * (y0 - 2 * y1 + y2);
            const shift = Math.abs(denom) > 1e-9 ? clamp((y0 - y2) / denom, -0.5, 0.5) : 0;
            const freq = (b + shift) * binHz;
            // Estimate 3-dB bandwidth
            const targetDb = y1 - 3;
            let lb = b;
            while (lb > 1 && db[lb] > targetDb)
                lb--;
            let rb = b;
            while (rb < bins - 2 && db[rb] > targetDb)
                rb++;
            const bw = Math.max(25, (rb - lb) * binHz);
            // Ignore extremely broad spectral tilts
            if (bw < 650) {
                peaks.push({ freq, bw, db: y1 });
            }
        }
    }
    // Select physiologically ordered F1, F2, F3
    let f1 = null;
    let f2 = null;
    let f3 = null;
    for (const p of peaks) {
        if (!f1 && p.freq >= 180 && p.freq <= 1050) {
            f1 = p;
        }
        else if (!f2 && p.freq >= Math.max((f1?.freq ?? 200) + 180, 620) && p.freq <= 3200) {
            f2 = p;
        }
        else if (!f3 && p.freq >= Math.max((f2?.freq ?? 1000) + 220, 1650) && p.freq <= maxFormantHz) {
            f3 = p;
            break;
        }
    }
    return {
        f1: f1 ? f1.freq : null,
        f2: f2 ? f2.freq : null,
        f3: f3 ? f3.freq : null,
        bw1: f1 ? f1.bw : null,
        bw2: f2 ? f2.bw : null,
        bw3: f3 ? f3.bw : null,
    };
}
/** Median-smooth voiced F0/F1/F2/F3 trajectories to eliminate single-frame LPC spikes. */
export function medianSmoothRealFrames(frames, radius = 1) {
    const out = frames.map((f) => ({ ...f }));
    for (let i = 0; i < frames.length; i++) {
        if (!frames[i].voiced)
            continue;
        for (const key of ["f0", "f1", "f2", "f3"]) {
            const vals = [];
            for (let j = Math.max(0, i - radius); j <= Math.min(frames.length - 1, i + radius); j++) {
                const v = frames[j][key];
                if (frames[j].voiced && v !== null && Number.isFinite(v))
                    vals.push(v);
            }
            if (vals.length >= 2) {
                out[i][key] = median(vals);
            }
        }
    }
    return out;
}
/** Full pure-DSP analysis pipeline for real audio (file upload or mic recording). */
export function analyzeRealAudio(rawSamples, sampleRate, opts = {}) {
    const speaker = opts.speaker ?? "male";
    const spec = SPEAKER_PROFILES[speaker];
    const frameMs = clamp(Math.round(opts.frameMs ?? 10), 6, 20);
    const trimSilence = opts.trimSilence ?? true;
    const trimThresholdDb = opts.trimThresholdDb ?? -34;
    const clean = new Float32Array(rawSamples.length);
    for (let i = 0; i < rawSamples.length; i++) {
        clean[i] = Number.isFinite(rawSamples[i]) ? rawSamples[i] : 0;
    }
    const rawDurationSec = sampleRate > 0 ? clean.length / sampleRate : 0;
    const trimmed = trimSilence
        ? trimSilencePcm(clean, sampleRate, trimThresholdDb, 25)
        : { samples: clean, startSec: 0, endSec: rawDurationSec };
    const fftSize = sampleRate > 30_000 ? 512 : 256;
    const hopSize = sampleRate > 30_000 ? 128 : 64;
    const spectrogram = computeSpectrogram(trimmed.samples, sampleRate, fftSize, hopSize, 5000);
    // Downsample with Butterworth LPF for alias-free LPC formant analysis
    const lpcAudio = downsampleWithLpf(trimmed.samples, sampleRate, spec.targetSr);
    const lpcSr = spec.targetSr;
    const winLen = Math.max(32, Math.round(lpcSr * 0.025)); // 25 ms window
    const hopLen = Math.max(16, Math.round((lpcSr * frameMs) / 1000));
    const rawFrames = [];
    let peakRms = 0;
    const rmsCache = [];
    for (let start = 0, idx = 0; start + winLen <= lpcAudio.length; start += hopLen, idx++) {
        let sq = 0;
        for (let i = start; i < start + winLen; i++) {
            const s = lpcAudio[i];
            sq += s * s;
        }
        const rms = Math.sqrt(sq / winLen);
        rmsCache.push(rms);
        if (rms > peakRms)
            peakRms = rms;
    }
    const voicedRmsFloor = Math.max(1e-4, peakRms * 0.08);
    for (let idx = 0; idx < rmsCache.length; idx++) {
        const start = idx * hopLen;
        const frameBuf = lpcAudio.subarray(start, start + winLen);
        const rms = rmsCache[idx];
        const rmsDb = 20 * Math.log10(Math.max(rms, 1e-6));
        const energyActive = rms >= voicedRmsFloor;
        const pitch = energyActive
            ? estimatePitchYin(frameBuf, lpcSr, spec.minF0, spec.maxF0)
            : { f0: null, voiced: false, clarity: 0 };
        const voiced = energyActive && pitch.voiced;
        const fm = voiced
            ? extractFormantsLpc(frameBuf, lpcSr, spec.lpcOrder, spec.maxFormantHz)
            : { f1: null, f2: null, f3: null, bw1: null, bw2: null, bw3: null };
        rawFrames.push({
            frameIndex: idx,
            timeMs: idx * frameMs + frameMs * 0.5,
            rms,
            rmsDb,
            voiced,
            f0: pitch.f0,
            ...fm,
        });
    }
    const frames = medianSmoothRealFrames(rawFrames, 1);
    return {
        sampleRate,
        rawDurationSec,
        trimmedStartSec: trimmed.startSec,
        trimmedEndSec: trimmed.endSec,
        samplesF32: trimmed.samples,
        durationSec: sampleRate > 0 ? trimmed.samples.length / sampleRate : 0,
        frames,
        spectrogram,
        speaker,
        frameMs,
    };
}
/** 8-band log spectral energy features at `frameMs` hop for DTW alignment. */
function computeLogBandFeatures(samples, sampleRate, frameMs) {
    const sr = 10_000;
    const ds = downsampleWithLpf(samples, sampleRate, sr);
    const fftSize = 256;
    const hop = Math.max(16, Math.round((sr * frameMs) / 1000));
    const bins = fftSize >> 1;
    const bands = [
        [100, 320], [320, 560], [560, 860], [860, 1250],
        [1250, 1750], [1750, 2350], [2350, 3150], [3150, 4400],
    ];
    const binHz = sr / fftSize;
    const re = new Float32Array(fftSize);
    const im = new Float32Array(fftSize);
    const feats = [];
    for (let start = 0; start + fftSize <= ds.length; start += hop) {
        for (let i = 0; i < fftSize; i++) {
            const h = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (fftSize - 1));
            re[i] = ds[start + i] * h;
            im[i] = 0;
        }
        fftRadix2(re, im);
        const vec = new Float32Array(bands.length);
        for (let b = 0; b < bands.length; b++) {
            const lo = Math.max(1, Math.floor(bands[b][0] / binHz));
            const hi = Math.min(bins - 1, Math.ceil(bands[b][1] / binHz));
            let e = 0;
            for (let k = lo; k <= hi; k++)
                e += re[k] * re[k] + im[k] * im[k];
            vec[b] = Math.log(Math.max(e / Math.max(1, hi - lo + 1), 1e-8));
        }
        feats.push(vec);
    }
    return feats;
}
/** Map each synthesized frame to an aligned `RealFrame` using linear or Sakoe-Chiba DTW. */
export function alignRealToSynth(real, synthFrames, synthSamples, synthSampleRate, alignMode = "dtw", offsetMs = 0) {
    const nS = synthFrames.length;
    const nR = real.frames.length;
    if (nS === 0 || nR === 0)
        return new Array(nS).fill(null);
    if (alignMode === "linear") {
        const synthDurMs = synthFrames[nS - 1].timeMs + synthFrames[nS - 1].durationMs;
        const realDurMs = real.durationSec * 1000;
        return synthFrames.map((sf) => {
            const frac = synthDurMs > 0 ? (sf.timeMs + sf.durationMs * 0.5) / synthDurMs : 0;
            const targetMs = frac * realDurMs + offsetMs;
            if (targetMs < 0 || targetMs > realDurMs)
                return null;
            const rIdx = Math.min(nR - 1, Math.max(0, Math.floor(targetMs / real.frameMs)));
            return real.frames[rIdx];
        });
    }
    // Sakoe-Chiba constrained DTW on 8-band log spectral energy
    const frameMs = synthFrames[0].durationMs || 10;
    const sFeat = computeLogBandFeatures(synthSamples, synthSampleRate, frameMs);
    const rFeat = computeLogBandFeatures(real.samplesF32, real.sampleRate, frameMs);
    const lenS = sFeat.length;
    const lenR = rFeat.length;
    if (lenS < 2 || lenR < 2) {
        return alignRealToSynth(real, synthFrames, synthSamples, synthSampleRate, "linear", offsetMs);
    }
    const band = Math.max(12, Math.round(0.38 * Math.max(lenS, lenR)));
    const INF = 1e18;
    const dp = new Float64Array((lenS + 1) * (lenR + 1)).fill(INF);
    const ptr = new Uint8Array((lenS + 1) * (lenR + 1)); // 1=diag, 2=up(s), 3=left(r)
    const stride = lenR + 1;
    dp[0] = 0;
    for (let i = 1; i <= lenS; i++) {
        const centerJ = Math.round((i / lenS) * lenR);
        const jStart = Math.max(1, centerJ - band);
        const jEnd = Math.min(lenR, centerJ + band);
        const sv = sFeat[i - 1];
        for (let j = jStart; j <= jEnd; j++) {
            const rv = rFeat[j - 1];
            let d = 0;
            for (let k = 0; k < sv.length; k++) {
                const diff = sv[k] - rv[k];
                d += diff * diff;
            }
            const dist = Math.sqrt(d);
            const diag = dp[(i - 1) * stride + (j - 1)];
            const up = dp[(i - 1) * stride + j];
            const left = dp[i * stride + (j - 1)];
            let best = diag;
            let move = 1;
            if (up < best) {
                best = up;
                move = 2;
            }
            if (left < best) {
                best = left;
                move = 3;
            }
            dp[i * stride + j] = dist + best;
            ptr[i * stride + j] = move;
        }
    }
    // Backtrack warping path -> map each synth feature index to real feature index
    const mapFeat = new Int32Array(lenS).fill(-1);
    let i = lenS;
    let j = lenR;
    while (i > 0 && j > 0) {
        mapFeat[i - 1] = j - 1;
        const mv = ptr[i * stride + j];
        if (mv === 1) {
            i--;
            j--;
        }
        else if (mv === 2) {
            i--;
        }
        else if (mv === 3) {
            j--;
        }
        else {
            break;
        }
    }
    const offsetFrames = Math.round(offsetMs / real.frameMs);
    return synthFrames.map((_, sIdx) => {
        const fIdx = Math.min(lenS - 1, Math.round((sIdx / Math.max(1, nS - 1)) * (lenS - 1)));
        const mapped = mapFeat[fIdx];
        if (mapped < 0)
            return null;
        const rIdx = Math.round((mapped / Math.max(1, lenR - 1)) * (nR - 1)) + offsetFrames;
        if (rIdx < 0 || rIdx >= nR)
            return null;
        return real.frames[rIdx];
    });
}
function rmse(pairs) {
    if (pairs.length === 0)
        return null;
    let sum = 0;
    for (const [a, b] of pairs) {
        const d = a - b;
        sum += d * d;
    }
    return Math.sqrt(sum / pairs.length);
}
/** Compare real analyzed audio against both Han Tae-dong and SAM-1982 timelines. */
export function compareRealWithSynth(real, hanFrames, samFrames, synthSamples, synthSampleRate, alignMode = "dtw", offsetMs = 0) {
    const mappedRealFrames = alignRealToSynth(real, hanFrames, synthSamples, synthSampleRate, alignMode, offsetMs);
    const hanF1Pairs = [];
    const hanF2Pairs = [];
    const samF1Pairs = [];
    const samF2Pairs = [];
    const cvHanF2Pairs = [];
    const cvSamF2Pairs = [];
    for (let i = 0; i < hanFrames.length; i++) {
        const hf = hanFrames[i];
        const sf = samFrames[i];
        const rf = mappedRealFrames[i];
        if (!rf || !rf.voiced || hf.stage === "pause")
            continue;
        if (rf.f1 !== null) {
            hanF1Pairs.push([rf.f1, hf.f1]);
            if (sf)
                samF1Pairs.push([rf.f1, sf.f1]);
        }
        if (rf.f2 !== null) {
            hanF2Pairs.push([rf.f2, hf.f2]);
            if (sf)
                samF2Pairs.push([rf.f2, sf.f2]);
            if (hf.stage === "onset2" || hf.stage === "coda1") {
                cvHanF2Pairs.push([rf.f2, hf.f2]);
                if (sf)
                    cvSamF2Pairs.push([rf.f2, sf.f2]);
            }
        }
    }
    const hanF1RmseHz = rmse(hanF1Pairs);
    const hanF2RmseHz = rmse(hanF2Pairs);
    const samF1RmseHz = rmse(samF1Pairs);
    const samF2RmseHz = rmse(samF2Pairs);
    const cvTransitionHanF2Rmse = rmse(cvHanF2Pairs);
    const cvTransitionSamF2Rmse = rmse(cvSamF2Pairs);
    // Measure real speech mirror symmetry across paired onset2[k] <-> coda1[n-1-k]
    const symDiffs = [];
    for (let i = 0; i < hanFrames.length; i++) {
        const hf = hanFrames[i];
        if (hf.stage !== "onset2" || hf.symmetryPairFrame === null)
            continue;
        const rfL = mappedRealFrames[i];
        const rfR = mappedRealFrames[hf.symmetryPairFrame];
        if (rfL?.voiced && rfR?.voiced && rfL.f2 !== null && rfR.f2 !== null) {
            symDiffs.push(Math.abs(rfL.f2 - rfR.f2));
        }
    }
    const realSymmetryMeanDiffHz = symDiffs.length > 0 ? symDiffs.reduce((a, b) => a + b, 0) / symDiffs.length : null;
    const realSymmetryScore = realSymmetryMeanDiffHz !== null
        ? clamp(100 - (realSymmetryMeanDiffHz / 650) * 100, 0, 100)
        : null;
    let closerModel = null;
    const hRef = cvTransitionHanF2Rmse ?? hanF2RmseHz;
    const sRef = cvTransitionSamF2Rmse ?? samF2RmseHz;
    if (hRef !== null && sRef !== null) {
        if (Math.abs(hRef - sRef) < 15)
            closerModel = "tie";
        else
            closerModel = hRef < sRef ? "han-sejong" : "sam-locus";
    }
    return {
        alignMode,
        offsetMs,
        mappedRealFrames,
        voicedOverlapCount: Math.max(hanF1Pairs.length, hanF2Pairs.length),
        hanF1RmseHz,
        hanF2RmseHz,
        samF1RmseHz,
        samF2RmseHz,
        cvTransitionHanF2Rmse,
        cvTransitionSamF2Rmse,
        realSymmetryScore,
        realSymmetryMeanDiffHz,
        closerModel,
    };
}
/** Sussman et al. (1991) Locus Equation OLS regression: F2_onset = slope * F2_vowel + intercept. */
export function computeLocusRegression(points) {
    const n = points.length;
    if (n < 2)
        return null;
    let sumX = 0;
    let sumY = 0;
    for (const p of points) {
        sumX += p.f2VowelHz;
        sumY += p.f2OnsetHz;
    }
    const meanX = sumX / n;
    const meanY = sumY / n;
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (const p of points) {
        const dx = p.f2VowelHz - meanX;
        const dy = p.f2OnsetHz - meanY;
        sxx += dx * dx;
        sxy += dx * dy;
        syy += dy * dy;
    }
    if (sxx < 1e-6)
        return null;
    const slope = sxy / sxx;
    const intercept = meanY - slope * meanX;
    const r2 = syy > 1e-6 ? clamp((sxy * sxy) / (sxx * syy), 0, 1) : 1;
    const locusIntersectHz = Math.abs(1 - slope) > 0.05 ? intercept / (1 - slope) : null;
    return { count: n, slope, intercept, r2, locusIntersectHz };
}
const MONOPHTHONG_KEYS = [
    "ㅏ", "ㆍ", "ㅗ", "ㅓ", "ㅡ", "ㅜ", "ㅣ", "ㅐ", "ㅔ", "ㅚ", "ㅟ",
];
/**
 * Identifies the closest Korean vowels, 7-group Han Tae-dong pseudo-vowels,
 * SAM 1982 consonant loci, and cursor-frequency acoustic band (formant / burst / nasal).
 */
export function classifyFormantsNearest(f1, f2, f3, cursorFreqHz, voiced, rmsDb = -20) {
    const closestVowels = [];
    if (f1 !== null && f2 !== null) {
        for (const vKey of MONOPHTHONG_KEYS) {
            const spec = VOWEL_SPECS[vKey];
            if (!spec)
                continue;
            const distHz = Math.hypot((f1 - spec.acoustic.f1) * 1.4, f2 - spec.acoustic.f2);
            closestVowels.push({
                vowel: vKey,
                ipa: spec.ipa,
                f1: spec.acoustic.f1,
                f2: spec.acoustic.f2,
                distHz,
            });
        }
        closestVowels.sort((a, b) => a.distHz - b.distHz);
        closestVowels.length = Math.min(2, closestVowels.length);
    }
    let closestHanGroup = null;
    let closestSamGroup = null;
    const refF2 = f2 ?? cursorFreqHz;
    if (f1 !== null && f2 !== null) {
        let bestHan = Infinity;
        for (const gid of CONSONANT_GROUP_ORDER) {
            const g = CONSONANT_GROUPS[gid];
            const distHz = Math.hypot((f1 - g.hanCoords.f1) * 1.2, f2 - g.hanCoords.f2);
            if (distHz < bestHan) {
                bestHan = distHz;
                closestHanGroup = {
                    group: gid,
                    nameKo: g.nameKo,
                    jamo: g.displayJamo,
                    pseudoVowel: g.pseudoVowel,
                    f1: g.hanCoords.f1,
                    f2: g.hanCoords.f2,
                    distHz,
                };
            }
        }
    }
    else if (refF2 !== null) {
        let bestHan = Infinity;
        for (const gid of CONSONANT_GROUP_ORDER) {
            const g = CONSONANT_GROUPS[gid];
            const distHz = Math.abs(refF2 - g.hanCoords.f2);
            if (distHz < bestHan) {
                bestHan = distHz;
                closestHanGroup = {
                    group: gid,
                    nameKo: g.nameKo,
                    jamo: g.displayJamo,
                    pseudoVowel: g.pseudoVowel,
                    f1: g.hanCoords.f1,
                    f2: g.hanCoords.f2,
                    distHz,
                };
            }
        }
    }
    if (refF2 !== null) {
        let bestSam = Infinity;
        for (const gid of CONSONANT_GROUP_ORDER) {
            const g = CONSONANT_GROUPS[gid];
            let d = Math.abs(refF2 - g.samLocus.f2);
            let targetF2 = g.samLocus.f2;
            if (g.samLocusBack) {
                const dBack = Math.abs(refF2 - g.samLocusBack.f2);
                if (dBack < d) {
                    d = dBack;
                    targetF2 = g.samLocusBack.f2;
                }
            }
            if (d < bestSam) {
                bestSam = d;
                closestSamGroup = {
                    group: gid,
                    nameKo: g.nameKo,
                    jamo: g.displayJamo,
                    f2: targetF2,
                    distHz: d,
                };
            }
        }
    }
    let cursorBandMatch = null;
    if (cursorFreqHz !== null) {
        if (voiced) {
            if (f1 !== null && Math.abs(cursorFreqHz - f1) < 220) {
                cursorBandMatch = {
                    label: `실측 F1 띠 (≈${Math.round(f1)} Hz)`,
                    kind: "formant",
                    detail: "턱 벌림 · 입안 개방 공명",
                };
            }
            else if (f2 !== null && Math.abs(cursorFreqHz - f2) < 280) {
                cursorBandMatch = {
                    label: `실측 F2 띠 (≈${Math.round(f2)} Hz)`,
                    kind: "formant",
                    detail: closestHanGroup
                        ? `혀 앞뒤 · ${closestHanGroup.nameKo}〈${closestHanGroup.pseudoVowel}〉 근접`
                        : "혀 앞뒤 · 원순 공명",
                };
            }
            else if (f3 !== null && Math.abs(cursorFreqHz - f3) < 340) {
                cursorBandMatch = {
                    label: `실측 F3 띠 (≈${Math.round(f3)} Hz)`,
                    kind: "formant",
                    detail: "음색 · 원순성 · 설첨 조음 단서",
                };
            }
            else if (cursorFreqHz < 340) {
                cursorBandMatch = {
                    label: "성대 기본음 / 비강 머머 대역",
                    kind: "nasal",
                    detail: "F0 맥동 또는 ㅁ·ㄴ·ㅇ 비강 공명",
                };
            }
            else {
                cursorBandMatch = {
                    label: closestHanGroup
                        ? `${closestHanGroup.nameKo}〈${closestHanGroup.pseudoVowel}〉 F2 근접 대역`
                        : "고주파 공명 대역",
                    kind: "band",
                    detail: closestSamGroup
                        ? `SAM 로커스 근접: ${closestSamGroup.nameKo}(${closestSamGroup.f2} Hz)`
                        : "포먼트 사이 배경 에너지",
                };
            }
        }
        else if (rmsDb < -52) {
            cursorBandMatch = {
                label: "무음 / 폐쇄 구간",
                kind: "band",
                detail: "파열음 폐쇄 또는 휴지",
            };
        }
        else {
            if (cursorFreqHz < 1300) {
                cursorBandMatch = {
                    label: "순음(ㅂ·ㅍ·ㅃ) 저주파 파열 대역",
                    kind: "burst",
                    detail: "~900 Hz 입술 파열 버스트",
                };
            }
            else if (cursorFreqHz < 2800) {
                cursorBandMatch = {
                    label: "아음(ㄱ·ㅋ·ㄲ) / 후음(ㅎ) 대역",
                    kind: "burst",
                    detail: "연구개 파열(~1.8–2.7 kHz) 또는 기식 소음",
                };
            }
            else if (cursorFreqHz < 3600) {
                cursorBandMatch = {
                    label: "반설음(ㄹ) / 치음(ㅈ·ㅊ) 파찰 하단",
                    kind: "burst",
                    detail: "2.8–3.6 kHz 경구개/치조 파찰 에너지",
                };
            }
            else if (cursorFreqHz < 4500) {
                cursorBandMatch = {
                    label: "설음(ㄷ·ㅌ·ㄸ) 치경 파열 대역",
                    kind: "burst",
                    detail: "~3,900 Hz 혀끝 파열 버스트",
                };
            }
            else {
                cursorBandMatch = {
                    label: "치음(ㅅ·ㅆ) / 반치음(ㅿ) 고주파 마찰 대역",
                    kind: "burst",
                    detail: "4.5 kHz 이상 치찰·마찰 에너지",
                };
            }
        }
    }
    return { closestVowels, closestHanGroup, closestSamGroup, cursorBandMatch };
}
