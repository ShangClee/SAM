export const NATIVE_SAMPLE_RATE = 22_050;

export interface EnhanceOptions {
  removeDc?: boolean;
  highpassHz?: number;
  lowpassHz?: number;
  targetPeak?: number;
  fadeMs?: number;
  outputSampleRate?: number;
}

export const DEFAULT_ENHANCE_OPTIONS: Required<EnhanceOptions> = {
  removeDc: true,
  highpassHz: 45,
  lowpassHz: 8_500,
  targetPeak: 0.9,
  fadeMs: 6,
  outputSampleRate: 44_100,
};

export const KLATT_ENHANCE_OPTIONS: Required<EnhanceOptions> = {
  removeDc: true,
  highpassHz: 50,
  lowpassHz: 11_000,
  targetPeak: 0.88,
  fadeMs: 6,
  outputSampleRate: 44_100,
};

/**
 * Convert unsigned 8-bit SAM PCM samples to normalized Float32 in [-1, 1].
 */
export function pcmU8ToFloat32(samples: Uint8Array): Float32Array {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = (samples[i] - 128) / 128;
  }
  return out;
}

/**
 * Deterministic enhanced post-processing pipeline on Float32 samples
 * with an explicit input sample rate.
 */
export function enhanceFloat32WithRate(
  samples: Float32Array,
  inRate: number,
  options: EnhanceOptions = {},
): Float32Array {
  if (samples.length === 0 || inRate <= 0) {
    return new Float32Array(0);
  }

  const opts: Required<EnhanceOptions> = {
    ...DEFAULT_ENHANCE_OPTIONS,
    ...options,
  };

  const sr = inRate;
  const buf = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    buf[i] = Number.isFinite(s) ? s : 0;
  }

  // 1. Mean subtraction (static DC removal)
  if (opts.removeDc) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i];
    const mean = sum / buf.length;
    for (let i = 0; i < buf.length; i++) buf[i] -= mean;
  }

  // 2. First-order high-pass filter
  if (opts.highpassHz > 0) {
    const rc = 1 / (2 * Math.PI * opts.highpassHz);
    const dt = 1 / sr;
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

  // 3. Gentle first-order low-pass filter
  if (opts.lowpassHz > 0 && opts.lowpassHz < sr * 0.5) {
    const rc = 1 / (2 * Math.PI * opts.lowpassHz);
    const dt = 1 / sr;
    const alpha = dt / (rc + dt);
    let prevY = buf[0];
    for (let i = 0; i < buf.length; i++) {
      const y = prevY + alpha * (buf[i] - prevY);
      prevY = y;
      buf[i] = y;
    }
  }

  // 4. Peak normalization (preserve silence)
  let peak = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-6 && opts.targetPeak > 0) {
    const gain = opts.targetPeak / peak;
    for (let i = 0; i < buf.length; i++) buf[i] *= gain;
  }

  // 5. Fade-in and fade-out
  if (opts.fadeMs > 0) {
    const fadeSamples = Math.min(
      Math.round((sr * opts.fadeMs) / 1000),
      Math.floor(buf.length / 2),
    );
    if (fadeSamples > 0) {
      for (let i = 0; i < fadeSamples; i++) {
        const w = i / fadeSamples;
        buf[i] *= w;
        buf[buf.length - 1 - i] *= w;
      }
    }
  }

  // 6. Sanitize and clamp to [-1, 1]
  for (let i = 0; i < buf.length; i++) {
    const s = buf[i];
    buf[i] = Number.isFinite(s) ? Math.max(-1, Math.min(1, s)) : 0;
  }

  // 7. Linear resampling
  if (opts.outputSampleRate !== inRate && opts.outputSampleRate > 0) {
    return resampleLinear(buf, inRate, opts.outputSampleRate);
  }
  return buf;
}

/**
 * Deterministic enhanced post-processing pipeline on 22,050 Hz Float32 samples.
 */
export function enhanceFloat32(
  samples: Float32Array,
  options: EnhanceOptions = {},
): Float32Array {
  return enhanceFloat32WithRate(samples, NATIVE_SAMPLE_RATE, options);
}

/**
 * Deterministic enhanced post-processing pipeline matching sam-next/src/audio.rs
 * and docs/sound_quality_roadmap.md.
 */
export function enhanceAudio(
  samplesU8: Uint8Array,
  options: EnhanceOptions = {},
): Float32Array {
  if (samplesU8.length === 0) {
    return new Float32Array(0);
  }
  return enhanceFloat32(pcmU8ToFloat32(samplesU8), options);
}

export function resampleLinear(
  input: Float32Array,
  inRate: number,
  outRate: number,
): Float32Array {
  if (input.length === 0 || inRate <= 0 || outRate <= 0) {
    return new Float32Array(0);
  }
  if (inRate === outRate) {
    return new Float32Array(input);
  }
  const ratio = inRate / outRate;
  const outLen = Math.round(input.length * (outRate / inRate));
  const out = new Float32Array(outLen);
  const last = input.length - 1;
  for (let i = 0; i < outLen; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    if (idx >= last) {
      out[i] = input[last];
    } else {
      const a = input[idx];
      const b = input[idx + 1];
      out[i] = a + (b - a) * frac;
    }
  }
  return out;
}

/**
 * Encode authentic unsigned 8-bit mono WAV at 22,050 Hz.
 */
export function encodeWavU8(
  samples: Uint8Array,
  sampleRate = NATIVE_SAMPLE_RATE,
): ArrayBuffer {
  const dataLen = samples.length;
  const buf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buf);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataLen, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataLen, true);
  new Uint8Array(buf, 44).set(samples);
  return buf;
}

/**
 * Encode enhanced signed 16-bit mono WAV from normalized Float32 samples.
 */
export function encodeWavI16(
  samples: Float32Array,
  sampleRate = DEFAULT_ENHANCE_OPTIONS.outputSampleRate,
): ArrayBuffer {
  const dataLen = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buf);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataLen, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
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

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
