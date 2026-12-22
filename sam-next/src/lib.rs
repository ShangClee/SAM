pub mod audio;
pub mod error;
pub mod klatt;
pub mod locus;
pub mod neural;
pub mod pronunciation;
pub mod prosody;
pub mod reciter;
pub mod render;
pub mod sam;
pub mod tabs;
pub mod wasm;

pub use audio::{
    encode_wav_i16, encode_wav_u8, enhance_audio, enhance_f32, enhance_f32_with_rate,
    EnhanceOptions, NATIVE_SAMPLE_RATE,
};
pub use error::{SamError, SamErrorCode};
pub use klatt::{KlattFrames, KlattSynth, KLATT_SAMPLE_RATE};
pub use locus::{
    hz_to_sam_byte, sam_byte_to_hz, ConsonantGroup, FormantOverride, FormantOverrides, LocusPreset,
    SAM_HZ_PER_STEP,
};
pub use neural::{
    map_sam_speed_to_neural_speed, synthesize_neural_wav, NeuralBackend, NeuralConfig,
};
pub use pronunciation::{normalize_text, PronunciationConfig};
pub use prosody::enhance_prosody;
pub use reciter::text_to_phonemes;
pub use sam::SamPipeline;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SynthesisMode {
    /// Exact 1982 unsigned 8-bit 22,050 Hz PCM
    Authentic,
    /// Authentic synth + DSP post-processing (DC removal, HPF, LPF, normalize, fades, resampling)
    EnhancedDsp,
    /// Full modern pipeline: text normalization, prosody cleanup, smooth interpolation,
    /// 2x oversampled oscillators, shaped fricative noise, and Enhanced DSP
    EnhancedFull,
    /// Klatt-style 44.1 kHz formant synthesizer: differentiated Rosenberg glottal pulse,
    /// F1–F5 biquad cascade resonators, nasal anti-resonator, biquad-shaped fricatives
    /// and plosives, phrase prosody, and expanded pronunciation dictionary
    Klatt,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VoiceParams {
    pub speed: u8,
    pub pitch: u8,
    pub mouth: u8,
    pub throat: u8,
    pub singmode: bool,
    /// Fixed output buffer cap in bytes. `0` means auto-grow safely to fit any output.
    pub buffer_bytes: usize,
}

impl Default for VoiceParams {
    fn default() -> Self {
        Self::sam()
    }
}

impl VoiceParams {
    pub fn sam() -> Self {
        Self {
            speed: 72,
            pitch: 64,
            mouth: 128,
            throat: 128,
            singmode: false,
            buffer_bytes: 0,
        }
    }

    pub fn elf() -> Self {
        Self {
            speed: 72,
            pitch: 64,
            mouth: 160,
            throat: 110,
            ..Self::sam()
        }
    }

    pub fn little_robot() -> Self {
        Self {
            speed: 92,
            pitch: 60,
            mouth: 190,
            throat: 190,
            ..Self::sam()
        }
    }

    pub fn stuffy_guy() -> Self {
        Self {
            speed: 82,
            pitch: 72,
            mouth: 105,
            throat: 110,
            ..Self::sam()
        }
    }

    pub fn little_old_lady() -> Self {
        Self {
            speed: 82,
            pitch: 32,
            mouth: 145,
            throat: 145,
            ..Self::sam()
        }
    }

    pub fn extra_terrestrial() -> Self {
        Self {
            speed: 100,
            pitch: 64,
            mouth: 200,
            throat: 150,
            ..Self::sam()
        }
    }
}

#[derive(Debug, Clone)]
pub struct SynthesisResult {
    pub phonemes: String,
    pub pcm_u8: Vec<u8>,
    pub sample_rate: u32,
}

impl SynthesisResult {
    pub fn to_wav_u8(&self) -> Vec<u8> {
        encode_wav_u8(&self.pcm_u8, self.sample_rate)
    }

    pub fn to_enhanced_f32(&self, opts: EnhanceOptions) -> Vec<f32> {
        enhance_audio(&self.pcm_u8, opts)
    }

    pub fn to_enhanced_wav_i16(&self, opts: EnhanceOptions) -> Vec<u8> {
        let f32_samples = self.to_enhanced_f32(opts);
        encode_wav_i16(&f32_samples, opts.output_sample_rate)
    }
}

#[derive(Debug, Clone)]
pub struct SynthesisOutput {
    pub mode: SynthesisMode,
    pub phonemes: String,
    pub pcm_u8: Option<Vec<u8>>,
    pub enhanced_f32: Option<Vec<f32>>,
    pub sample_rate: u32,
}

impl SynthesisOutput {
    pub fn to_wav_u8(&self) -> Option<Vec<u8>> {
        self.pcm_u8
            .as_ref()
            .map(|s| encode_wav_u8(s, NATIVE_SAMPLE_RATE))
    }

    pub fn to_wav_i16(&self) -> Option<Vec<u8>> {
        self.enhanced_f32
            .as_ref()
            .map(|s| encode_wav_i16(s, self.sample_rate))
    }
}

/// Split long text into chunks <= `max_len` bytes along sentence boundaries,
/// then commas/spaces, falling back to hard word/char splits.
/// Short text (`<= max_len`) is returned as a single unmodified chunk.
pub fn chunk_text(text: &str, max_len: usize) -> Vec<String> {
    if text.len() <= max_len || max_len == 0 {
        return vec![text.to_string()];
    }

    let mut chunks: Vec<String> = Vec::new();
    let mut remaining = text.trim();

    while !remaining.is_empty() {
        if remaining.len() <= max_len {
            chunks.push(remaining.to_string());
            break;
        }

        let window = &remaining[..floor_char_boundary(remaining, max_len)];

        // 1. Prefer sentence boundary (. ? !)
        let mut split_at = window
            .rfind(['.', '?', '!'])
            .map(|i| i + 1)
            .filter(|&i| i >= max_len / 4);

        // 2. Next prefer comma/semicolon
        if split_at.is_none() {
            split_at = window
                .rfind([',', ';'])
                .map(|i| i + 1)
                .filter(|&i| i >= max_len / 4);
        }

        // 3. Next prefer whitespace
        if split_at.is_none() {
            split_at = window.rfind(char::is_whitespace).filter(|&i| i > 0);
        }

        // 4. Hard split on char boundary
        let cut = split_at.unwrap_or_else(|| window.len().max(1));
        let piece = remaining[..cut].trim();
        if !piece.is_empty() {
            chunks.push(piece.to_string());
        }
        remaining = remaining[cut..].trim();
    }

    if chunks.is_empty() {
        vec![text.to_string()]
    } else {
        chunks
    }
}

fn floor_char_boundary(s: &str, max_bytes: usize) -> usize {
    if max_bytes >= s.len() {
        return s.len();
    }
    let mut idx = max_bytes;
    while idx > 0 && !s.is_char_boundary(idx) {
        idx -= 1;
    }
    idx
}

fn synthesize_raw_u8(
    text: &str,
    phonetic: bool,
    params: VoiceParams,
    overrides: Option<&FormantOverrides>,
) -> Result<SynthesisResult, SamError> {
    if text.trim().is_empty() {
        return Err(SamError::empty_input());
    }

    if !phonetic && text.len() > 180 {
        let chunks = chunk_text(text, 180);
        let mut all_phonemes = Vec::with_capacity(chunks.len());
        let mut all_pcm = Vec::new();
        for chunk in chunks {
            let ph = text_to_phonemes(&chunk)?;
            let pcm = SamPipeline::synthesize_phonemes_with_overrides(
                &ph,
                params.speed,
                params.pitch,
                params.mouth,
                params.throat,
                params.singmode,
                params.buffer_bytes,
                overrides,
            )?;
            all_phonemes.push(ph);
            if !all_pcm.is_empty() {
                all_pcm.resize(all_pcm.len() + 1323, 128u8);
            }
            all_pcm.extend_from_slice(&pcm);
        }
        return Ok(SynthesisResult {
            phonemes: all_phonemes.join(" "),
            pcm_u8: all_pcm,
            sample_rate: NATIVE_SAMPLE_RATE,
        });
    }

    let phonemes = if phonetic {
        text.to_ascii_uppercase()
    } else {
        text_to_phonemes(text)?
    };

    let pcm_u8 = SamPipeline::synthesize_phonemes_with_overrides(
        &phonemes,
        params.speed,
        params.pitch,
        params.mouth,
        params.throat,
        params.singmode,
        params.buffer_bytes,
        overrides,
    )?;

    Ok(SynthesisResult {
        phonemes,
        pcm_u8,
        sample_rate: NATIVE_SAMPLE_RATE,
    })
}

pub fn synthesize(
    text: &str,
    phonetic: bool,
    params: VoiceParams,
) -> Result<SynthesisResult, SamError> {
    synthesize_raw_u8(text, phonetic, params, None)
}

pub fn synthesize_with_mode(
    text: &str,
    phonetic: bool,
    params: VoiceParams,
    mode: SynthesisMode,
    pron: Option<&PronunciationConfig>,
    enhance_opts: EnhanceOptions,
) -> Result<SynthesisOutput, SamError> {
    synthesize_with_options(text, phonetic, params, mode, pron, enhance_opts, None)
}

pub fn synthesize_with_options(
    text: &str,
    phonetic: bool,
    params: VoiceParams,
    mode: SynthesisMode,
    pron: Option<&PronunciationConfig>,
    enhance_opts: EnhanceOptions,
    overrides: Option<&FormantOverrides>,
) -> Result<SynthesisOutput, SamError> {
    if text.trim().is_empty() {
        return Err(SamError::empty_input());
    }

    match mode {
        SynthesisMode::Authentic => {
            let res = synthesize_raw_u8(text, phonetic, params, overrides)?;
            Ok(SynthesisOutput {
                mode,
                phonemes: res.phonemes,
                pcm_u8: Some(res.pcm_u8),
                enhanced_f32: None,
                sample_rate: NATIVE_SAMPLE_RATE,
            })
        }
        SynthesisMode::EnhancedDsp => {
            let res = synthesize_raw_u8(text, phonetic, params, overrides)?;
            let enhanced = enhance_audio(&res.pcm_u8, enhance_opts);
            Ok(SynthesisOutput {
                mode,
                phonemes: res.phonemes,
                pcm_u8: Some(res.pcm_u8),
                enhanced_f32: Some(enhanced),
                sample_rate: enhance_opts.output_sample_rate,
            })
        }
        SynthesisMode::EnhancedFull => {
            let default_pron = PronunciationConfig::default();
            let cfg = pron.unwrap_or(&default_pron);

            if phonetic {
                let ph = enhance_prosody(&text.to_ascii_uppercase());
                let raw_f32 = SamPipeline::synthesize_phonemes_enhanced_with_overrides(
                    &ph,
                    params.speed,
                    params.pitch,
                    params.mouth,
                    params.throat,
                    params.singmode,
                    overrides,
                )?;
                let enhanced = enhance_f32(&raw_f32, enhance_opts);
                return Ok(SynthesisOutput {
                    mode,
                    phonemes: ph,
                    pcm_u8: None,
                    enhanced_f32: Some(enhanced),
                    sample_rate: enhance_opts.output_sample_rate,
                });
            }

            let normalized = normalize_text(text, cfg);
            let chunks = chunk_text(&normalized, 180);
            let mut all_phonemes = Vec::with_capacity(chunks.len());
            let mut all_f32 = Vec::new();
            for chunk in chunks {
                let raw_ph = text_to_phonemes(&chunk)?;
                let ph = enhance_prosody(&raw_ph);
                let chunk_f32 = SamPipeline::synthesize_phonemes_enhanced_with_overrides(
                    &ph,
                    params.speed,
                    params.pitch,
                    params.mouth,
                    params.throat,
                    params.singmode,
                    overrides,
                )?;
                all_phonemes.push(ph);
                if !all_f32.is_empty() {
                    // Short 60ms pause between chunks
                    all_f32.resize(all_f32.len() + 1323, 0.0f32);
                }
                all_f32.extend_from_slice(&chunk_f32);
            }
            let enhanced = enhance_f32(&all_f32, enhance_opts);
            Ok(SynthesisOutput {
                mode,
                phonemes: all_phonemes.join(" "),
                pcm_u8: None,
                enhanced_f32: Some(enhanced),
                sample_rate: enhance_opts.output_sample_rate,
            })
        }
        SynthesisMode::Klatt => {
            let default_pron = PronunciationConfig::default();
            let cfg = pron.unwrap_or(&default_pron);

            let klatt_opts = EnhanceOptions {
                output_sample_rate: enhance_opts.output_sample_rate,
                ..EnhanceOptions::klatt(enhance_opts.output_sample_rate)
            };

            if phonetic {
                let ph = enhance_prosody(&text.to_ascii_uppercase());
                let is_question = ph.trim_end().ends_with('?');
                let raw_f32 = SamPipeline::synthesize_phonemes_klatt_with_overrides(
                    &ph,
                    params.speed,
                    params.pitch,
                    params.mouth,
                    params.throat,
                    params.singmode,
                    is_question,
                    overrides,
                )?;
                let enhanced = enhance_f32_with_rate(&raw_f32, KLATT_SAMPLE_RATE, klatt_opts);
                return Ok(SynthesisOutput {
                    mode,
                    phonemes: ph,
                    pcm_u8: None,
                    enhanced_f32: Some(enhanced),
                    sample_rate: klatt_opts.output_sample_rate,
                });
            }

            let normalized = normalize_text(text, cfg);
            let chunks = chunk_text(&normalized, 180);
            let mut all_phonemes = Vec::with_capacity(chunks.len());
            let mut all_f32 = Vec::new();
            for chunk in chunks {
                let is_question = chunk.trim_end().ends_with('?');
                let raw_ph = text_to_phonemes(&chunk)?;
                let ph = enhance_prosody(&raw_ph);
                let chunk_f32 = SamPipeline::synthesize_phonemes_klatt_with_overrides(
                    &ph,
                    params.speed,
                    params.pitch,
                    params.mouth,
                    params.throat,
                    params.singmode,
                    is_question,
                    overrides,
                )?;
                all_phonemes.push(ph);
                if !all_f32.is_empty() {
                    // 80 ms silence gap between chunks at 44.1 kHz
                    all_f32.resize(all_f32.len() + 3528, 0.0f32);
                }
                all_f32.extend_from_slice(&chunk_f32);
            }
            let enhanced = enhance_f32_with_rate(&all_f32, KLATT_SAMPLE_RATE, klatt_opts);
            Ok(SynthesisOutput {
                mode,
                phonemes: all_phonemes.join(" "),
                pcm_u8: None,
                enhanced_f32: Some(enhanced),
                sample_rate: klatt_opts.output_sample_rate,
            })
        }
    }
}
