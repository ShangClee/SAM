export const DEFAULT_POST_PROCESS = {
    removeDc: true,
    highpassHz: 45,
    lowpassHz: 10_000,
    targetPeak: 0.88,
    fadeMs: 5,
};
export function computeAudioStats(samples) {
    if (samples.length === 0)
        return { peak: 0, dcOffset: 0 };
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
        const s = Number.isFinite(samples[i]) ? samples[i] : 0;
        sum += s;
        const a = Math.abs(s);
        if (a > peak)
            peak = a;
    }
    return { peak, dcOffset: sum / samples.length };
}
export function postProcessFloat32(samples, sampleRate, options = {}) {
    if (samples.length === 0 || sampleRate <= 0)
        return new Float32Array(0);
    const opts = { ...DEFAULT_POST_PROCESS, ...options };
    const buf = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
        buf[i] = Number.isFinite(samples[i]) ? samples[i] : 0;
    }
    // 1. DC removal
    if (opts.removeDc) {
        let sum = 0;
        for (let i = 0; i < buf.length; i++)
            sum += buf[i];
        const mean = sum / buf.length;
        for (let i = 0; i < buf.length; i++)
            buf[i] -= mean;
    }
    // 2. First-order HPF (45 Hz)
    if (opts.highpassHz > 0) {
        const rc = 1 / (2 * Math.PI * opts.highpassHz);
        const dt = 1 / sampleRate;
        const alpha = rc / (rc + dt);
        let prevX = buf[0];
        let prevY = 0;
        for (let i = 0; i < buf.length; i++) {
            const x = buf[i];
            const y = alpha * (prevY + x - prevX);
            prevX = x;
            prevY = y;
            buf[i] = y;
        }
    }
    // 3. First-order LPF (10 kHz)
    if (opts.lowpassHz > 0 && opts.lowpassHz < sampleRate * 0.49) {
        const rc = 1 / (2 * Math.PI * opts.lowpassHz);
        const dt = 1 / sampleRate;
        const alpha = dt / (rc + dt);
        let prevY = buf[0];
        for (let i = 0; i < buf.length; i++) {
            const y = prevY + alpha * (buf[i] - prevY);
            prevY = y;
            buf[i] = y;
        }
    }
    // 4. Peak normalization
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
        const a = Math.abs(buf[i]);
        if (a > peak)
            peak = a;
    }
    if (peak > 1e-6 && opts.targetPeak > 0) {
        const gain = opts.targetPeak / peak;
        for (let i = 0; i < buf.length; i++)
            buf[i] *= gain;
    }
    // 5. Fade-in / fade-out
    if (opts.fadeMs > 0) {
        const fadeLen = Math.min(Math.round((sampleRate * opts.fadeMs) / 1000), Math.floor(buf.length / 2));
        for (let i = 0; i < fadeLen; i++) {
            const w = i / fadeLen;
            buf[i] *= w;
            buf[buf.length - 1 - i] *= w;
        }
    }
    // 6. Clamp
    for (let i = 0; i < buf.length; i++) {
        buf[i] = Number.isFinite(buf[i]) ? Math.max(-1, Math.min(1, buf[i])) : 0;
    }
    return buf;
}
function writeAscii(view, offset, text) {
    for (let i = 0; i < text.length; i++) {
        view.setUint8(offset + i, text.charCodeAt(i));
    }
}
export function encodeWavU8(samples, sampleRate = 22_050) {
    const dataLen = samples.length;
    const buf = new ArrayBuffer(44 + dataLen);
    const view = new DataView(buf);
    writeAscii(view, 0, "RIFF");
    view.setUint32(4, 36 + dataLen, true);
    writeAscii(view, 8, "WAVE");
    writeAscii(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    writeAscii(view, 36, "data");
    view.setUint32(40, dataLen, true);
    new Uint8Array(buf, 44).set(samples);
    return buf;
}
export function encodeWavI16(samples, sampleRate = 44_100) {
    const dataLen = samples.length * 2;
    const buf = new ArrayBuffer(44 + dataLen);
    const view = new DataView(buf);
    writeAscii(view, 0, "RIFF");
    view.setUint32(4, 36 + dataLen, true);
    writeAscii(view, 8, "WAVE");
    writeAscii(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAscii(view, 36, "data");
    view.setUint32(40, dataLen, true);
    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
        const s = Number.isFinite(samples[i])
            ? Math.max(-1, Math.min(1, samples[i]))
            : 0;
        view.setInt16(offset, Math.round(s * 32767), true);
        offset += 2;
    }
    return buf;
}
/** In-place iterative Radix-2 Cooley-Tukey FFT. */
export function fftRadix2(re, im) {
    const n = re.length;
    // Bit-reversal permutation
    let j = 0;
    for (let i = 1; i < n; i++) {
        let bit = n >> 1;
        while (j & bit) {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if (i < j) {
            const tr = re[i];
            re[i] = re[j];
            re[j] = tr;
            const ti = im[i];
            im[i] = im[j];
            im[j] = ti;
        }
    }
    for (let size = 2; size <= n; size <<= 1) {
        const half = size >> 1;
        const angle = (-2 * Math.PI) / size;
        const wStepR = Math.cos(angle);
        const wStepI = Math.sin(angle);
        for (let i = 0; i < n; i += size) {
            let wr = 1;
            let wi = 0;
            for (let k = 0; k < half; k++) {
                const evenIdx = i + k;
                const oddIdx = evenIdx + half;
                const tr = wr * re[oddIdx] - wi * im[oddIdx];
                const ti = wr * im[oddIdx] + wi * re[oddIdx];
                re[oddIdx] = re[evenIdx] - tr;
                im[oddIdx] = im[evenIdx] - ti;
                re[evenIdx] += tr;
                im[evenIdx] += ti;
                const nextWr = wr * wStepR - wi * wStepI;
                wi = wr * wStepI + wi * wStepR;
                wr = nextWr;
            }
        }
    }
}
/**
 * Computes a Kay-style wideband spectrogram using pure zero-dependency Radix-2 FFT.
 */
export function computeSpectrogram(samples, sampleRate, fftSize = 512, hopSize = 128, maxFreqHz = 5000) {
    const safeFft = 1 << Math.max(6, Math.round(Math.log2(fftSize)));
    const binsTotal = safeFft >> 1;
    const nyquist = sampleRate * 0.5;
    const effectiveMaxHz = Math.min(maxFreqHz, nyquist);
    const bins = Math.max(1, Math.min(binsTotal, Math.ceil((effectiveMaxHz / nyquist) * binsTotal)));
    if (samples.length < safeFft || sampleRate <= 0) {
        return {
            frames: 0,
            bins,
            fftSize: safeFft,
            hopSize,
            sampleRate,
            maxFreqHz: effectiveMaxHz,
            dbData: new Float32Array(0),
            durationSec: sampleRate > 0 ? samples.length / sampleRate : 0,
        };
    }
    const window = new Float32Array(safeFft);
    for (let i = 0; i < safeFft; i++) {
        window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (safeFft - 1)));
    }
    const numFrames = Math.max(1, Math.floor((samples.length - safeFft) / hopSize) + 1);
    const dbData = new Float32Array(numFrames * bins);
    const re = new Float32Array(safeFft);
    const im = new Float32Array(safeFft);
    for (let f = 0; f < numFrames; f++) {
        const start = f * hopSize;
        for (let i = 0; i < safeFft; i++) {
            // Pre-emphasis for clearer high-frequency formant bars
            const x = samples[start + i];
            const prev = i > 0 ? samples[start + i - 1] : x;
            re[i] = (x - 0.85 * prev) * window[i];
            im[i] = 0;
        }
        fftRadix2(re, im);
        const base = f * bins;
        for (let b = 0; b < bins; b++) {
            const mag = Math.hypot(re[b], im[b]) / (safeFft * 0.25);
            dbData[base + b] = 20 * Math.log10(Math.max(mag, 1e-5));
        }
    }
    return {
        frames: numFrames,
        bins,
        fftSize: safeFft,
        hopSize,
        sampleRate,
        maxFreqHz: (bins / binsTotal) * nyquist,
        dbData,
        durationSec: samples.length / sampleRate,
    };
}
