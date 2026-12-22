use std::f32::consts::PI;

pub const NATIVE_SAMPLE_RATE: u32 = 22_050;

#[derive(Debug, Clone, Copy)]
pub struct EnhanceOptions {
    pub remove_dc: bool,
    pub highpass_hz: f32,
    pub lowpass_hz: f32,
    pub target_peak: f32,
    pub fade_ms: f32,
    pub output_sample_rate: u32,
}

impl Default for EnhanceOptions {
    fn default() -> Self {
        Self {
            remove_dc: true,
            highpass_hz: 45.0,
            lowpass_hz: 8_500.0,
            target_peak: 0.90,
            fade_ms: 6.0,
            output_sample_rate: 44_100,
        }
    }
}

impl EnhanceOptions {
    /// Mastering profile tuned for the 44.1 kHz Klatt formant engine:
    /// preserves crisp sibilant air up to 11 kHz with gentle peak headroom.
    pub fn klatt(output_sample_rate: u32) -> Self {
        Self {
            remove_dc: true,
            highpass_hz: 50.0,
            lowpass_hz: 11_000.0,
            target_peak: 0.88,
            fade_ms: 6.0,
            output_sample_rate,
        }
    }
}

/// Convert unsigned 8-bit SAM PCM samples to normalized f32 in [-1.0, 1.0].
pub fn pcm_u8_to_f32(samples: &[u8]) -> Vec<f32> {
    samples.iter().map(|&b| (b as f32 - 128.0) / 128.0).collect()
}

/// Deterministic enhanced post-processing pipeline on floating-point samples
/// with an explicit input sample rate.
pub fn enhance_f32_with_rate(samples: &[f32], in_rate: u32, opts: EnhanceOptions) -> Vec<f32> {
    if samples.is_empty() || in_rate == 0 {
        return Vec::new();
    }

    let sr = in_rate as f32;
    let mut buf: Vec<f32> = samples
        .iter()
        .map(|&s| if s.is_finite() { s } else { 0.0 })
        .collect();

    // 1. Mean subtraction to remove static DC bias
    if opts.remove_dc {
        let mean = buf.iter().sum::<f32>() / buf.len() as f32;
        for s in &mut buf {
            *s -= mean;
        }
    }

    // 2. First-order high-pass filter to remove sub-audio drift
    if opts.highpass_hz > 0.0 {
        let rc = 1.0 / (2.0 * PI * opts.highpass_hz);
        let dt = 1.0 / sr;
        let alpha = rc / (rc + dt);
        let mut prev_x = buf[0];
        let mut prev_y = 0.0f32;
        for s in &mut buf {
            let x = *s;
            let y = alpha * (prev_y + x - prev_x);
            prev_x = x;
            prev_y = y;
            *s = y;
        }
    }

    // 3. Gentle first-order low-pass filter to reduce harshness
    if opts.lowpass_hz > 0.0 && opts.lowpass_hz < sr * 0.5 {
        let rc = 1.0 / (2.0 * PI * opts.lowpass_hz);
        let dt = 1.0 / sr;
        let alpha = dt / (rc + dt);
        let mut prev_y = buf[0];
        for s in &mut buf {
            let y = prev_y + alpha * (*s - prev_y);
            prev_y = y;
            *s = y;
        }
    }

    // 4. Peak normalization (keep silence silent)
    let peak = buf.iter().fold(0.0f32, |m, &s| m.max(s.abs()));
    if peak > 1e-6 && opts.target_peak > 0.0 {
        let gain = opts.target_peak / peak;
        for s in &mut buf {
            *s *= gain;
        }
    }

    // 5. Fade-in and fade-out to remove boundary clicks
    if opts.fade_ms > 0.0 {
        let fade_samples = ((sr * opts.fade_ms / 1000.0).round() as usize).min(buf.len() / 2);
        if fade_samples > 0 {
            let denom = fade_samples as f32;
            let len = buf.len();
            for i in 0..fade_samples {
                let w = i as f32 / denom;
                buf[i] *= w;
                buf[len - 1 - i] *= w;
            }
        }
    }

    // 6. Clamp to [-1.0, 1.0]
    for s in &mut buf {
        if !s.is_finite() {
            *s = 0.0;
        } else {
            *s = s.clamp(-1.0, 1.0);
        }
    }

    // 7. Optional linear resampling
    if opts.output_sample_rate != in_rate && opts.output_sample_rate > 0 {
        buf = resample_linear(&buf, in_rate, opts.output_sample_rate);
    }

    buf
}

/// Deterministic enhanced post-processing pipeline on 22,050 Hz floating-point samples.
pub fn enhance_f32(samples: &[f32], opts: EnhanceOptions) -> Vec<f32> {
    enhance_f32_with_rate(samples, NATIVE_SAMPLE_RATE, opts)
}

/// Deterministic enhanced post-processing pipeline matching docs/sound_quality_roadmap.md.
pub fn enhance_audio(samples_u8: &[u8], opts: EnhanceOptions) -> Vec<f32> {
    if samples_u8.is_empty() {
        return Vec::new();
    }
    enhance_f32(&pcm_u8_to_f32(samples_u8), opts)
}

pub fn resample_linear(input: &[f32], in_rate: u32, out_rate: u32) -> Vec<f32> {
    if input.is_empty() || in_rate == 0 || out_rate == 0 {
        return Vec::new();
    }
    if in_rate == out_rate {
        return input.to_vec();
    }
    let ratio = in_rate as f64 / out_rate as f64;
    let out_len = ((input.len() as f64) * (out_rate as f64 / in_rate as f64)).round() as usize;
    let last = input.len() - 1;
    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let src_pos = i as f64 * ratio;
        let idx = src_pos.floor() as usize;
        let frac = (src_pos - idx as f64) as f32;
        if idx >= last {
            out.push(input[last]);
        } else {
            let a = input[idx];
            let b = input[idx + 1];
            out.push(a + (b - a) * frac);
        }
    }
    out
}

/// Encode authentic unsigned 8-bit mono WAV at 22,050 Hz.
pub fn encode_wav_u8(samples: &[u8], sample_rate: u32) -> Vec<u8> {
    let data_len = samples.len() as u32;
    let mut wav = Vec::with_capacity(44 + samples.len());
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data_len).to_le_bytes());
    wav.extend_from_slice(b"WAVE");
    wav.extend_from_slice(b"fmt ");
    wav.extend_from_slice(&16u32.to_le_bytes()); // PCM chunk size
    wav.extend_from_slice(&1u16.to_le_bytes()); // PCM format
    wav.extend_from_slice(&1u16.to_le_bytes()); // Mono
    wav.extend_from_slice(&sample_rate.to_le_bytes());
    wav.extend_from_slice(&sample_rate.to_le_bytes()); // Byte rate = sample_rate * 1 * 1
    wav.extend_from_slice(&1u16.to_le_bytes()); // Block align
    wav.extend_from_slice(&8u16.to_le_bytes()); // Bits per sample
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_len.to_le_bytes());
    wav.extend_from_slice(samples);
    wav
}

/// Encode enhanced signed 16-bit mono WAV from normalized f32 samples in [-1.0, 1.0].
pub fn encode_wav_i16(samples: &[f32], sample_rate: u32) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let byte_rate = sample_rate * 2;
    let mut wav = Vec::with_capacity(44 + samples.len() * 2);
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data_len).to_le_bytes());
    wav.extend_from_slice(b"WAVE");
    wav.extend_from_slice(b"fmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes()); // PCM format
    wav.extend_from_slice(&1u16.to_le_bytes()); // Mono
    wav.extend_from_slice(&sample_rate.to_le_bytes());
    wav.extend_from_slice(&byte_rate.to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes()); // Block align (1 * 2)
    wav.extend_from_slice(&16u16.to_le_bytes()); // Bits per sample
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_len.to_le_bytes());
    for &s in samples {
        let clamped = if s.is_finite() { s.clamp(-1.0, 1.0) } else { 0.0 };
        let pcm = (clamped * 32767.0).round() as i16;
        wav.extend_from_slice(&pcm.to_le_bytes());
    }
    wav
}
