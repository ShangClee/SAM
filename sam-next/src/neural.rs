//! Local Neural TTS (ONNX) bridge with zero extra Cargo dependencies.
//! Supports two local backends:
//! - `Piper`: invokes a locally installed `piper` CLI with a `.onnx` voice model
//! - `KokoroNode`: invokes `sam-next/scripts/neural_tts.mjs` using `kokoro-js`

use std::env;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::SamError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NeuralBackend {
    Auto,
    Piper,
    KokoroNode,
}

#[derive(Debug, Clone)]
pub struct NeuralConfig {
    pub backend: NeuralBackend,
    pub voice: String,
    pub model_path: Option<PathBuf>,
    pub dtype: String,
    pub speed: f32,
}

impl Default for NeuralConfig {
    fn default() -> Self {
        Self {
            backend: NeuralBackend::Auto,
            voice: "af_heart".to_string(),
            model_path: None,
            dtype: "q8".to_string(),
            speed: 1.0,
        }
    }
}

/// Map SAM's speed parameter (0..255, default 72, lower = faster) to a neural
/// speaking-rate multiplier clamped to [0.5, 2.0] (`72 -> 1.0`, `36 -> 2.0`, `144 -> 0.5`).
pub fn map_sam_speed_to_neural_speed(sam_speed: u8) -> f32 {
    let clamped = (sam_speed as f32).clamp(20.0, 200.0);
    let bounded = (72.0 / clamped).clamp(0.5, 2.0);
    (bounded * 100.0).round() / 100.0
}

fn temp_wav_path(prefix: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    env::temp_dir().join(format!("{prefix}_{}_{nanos}.wav", std::process::id()))
}

fn find_kokoro_script() -> Option<PathBuf> {
    let candidates = [
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("scripts/neural_tts.mjs"),
        PathBuf::from("sam-next/scripts/neural_tts.mjs"),
        PathBuf::from("scripts/neural_tts.mjs"),
    ];
    candidates.into_iter().find(|p| p.exists())
}

fn run_piper(text: &str, model_path: &PathBuf) -> Result<Vec<u8>, SamError> {
    if !model_path.exists() {
        return Err(SamError::unknown(format!(
            "Piper ONNX model not found at '{}'. Download a Piper .onnx voice (and matching .onnx.json) \
             or omit -neural-model to use Kokoro-82M via Node/browser.",
            model_path.display()
        )));
    }

    let tmp_wav = temp_wav_path("sam_next_piper");
    let mut child = Command::new("piper")
        .arg("--model")
        .arg(model_path)
        .arg("--output_file")
        .arg(&tmp_wav)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            SamError::unknown(format!(
                "Failed to launch 'piper' ({e}). Install Piper CLI or use:\n  \
                 npm --prefix sam-next/ts install --no-save kokoro-js\n\
                 Or use Neural TTS (ONNX) mode directly in the browser web app."
            ))
        })?;

    if let Some(stdin) = child.stdin.as_mut() {
        stdin
            .write_all(text.as_bytes())
            .map_err(|e| SamError::unknown(format!("Failed writing text to piper stdin: {e}")))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| SamError::unknown(format!("Failed waiting for piper: {e}")))?;

    if !output.status.success() {
        let _ = fs::remove_file(&tmp_wav);
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(SamError::unknown(format!(
            "piper exited with {}: {}",
            output.status,
            stderr.trim()
        )));
    }

    let bytes = fs::read(&tmp_wav)
        .map_err(|e| SamError::unknown(format!("Failed reading piper output WAV: {e}")))?;
    let _ = fs::remove_file(&tmp_wav);
    Ok(bytes)
}

fn run_kokoro_node(text: &str, cfg: &NeuralConfig) -> Result<Vec<u8>, SamError> {
    let script = find_kokoro_script().ok_or_else(|| {
        SamError::unknown(
            "Could not locate sam-next/scripts/neural_tts.mjs helper script.",
        )
    })?;

    let tmp_wav = temp_wav_path("sam_next_kokoro");
    let mut child = Command::new("node")
        .arg(&script)
        .arg("--out")
        .arg(&tmp_wav)
        .arg("--voice")
        .arg(&cfg.voice)
        .arg("--dtype")
        .arg(&cfg.dtype)
        .arg("--speed")
        .arg(format!("{:.2}", cfg.speed.clamp(0.5, 2.0)))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            SamError::unknown(format!(
                "Failed to launch 'node' for Kokoro-82M neural TTS ({e}). \
                 Install Node.js and kokoro-js, or pass -neural-model <piper.onnx>."
            ))
        })?;

    if let Some(stdin) = child.stdin.as_mut() {
        stdin
            .write_all(text.as_bytes())
            .map_err(|e| SamError::unknown(format!("Failed writing text to node stdin: {e}")))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| SamError::unknown(format!("Failed waiting for neural_tts.mjs: {e}")))?;

    if !output.status.success() {
        let _ = fs::remove_file(&tmp_wav);
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(SamError::unknown(format!(
            "Local neural TTS failed: {}",
            stderr.trim()
        )));
    }

    let bytes = fs::read(&tmp_wav)
        .map_err(|e| SamError::unknown(format!("Failed reading Kokoro output WAV: {e}")))?;
    let _ = fs::remove_file(&tmp_wav);
    Ok(bytes)
}

/// Synthesize a WAV file using a local ONNX neural TTS backend (Piper or Kokoro via Node).
pub fn synthesize_neural_wav(text: &str, cfg: &NeuralConfig) -> Result<Vec<u8>, SamError> {
    if text.trim().is_empty() {
        return Err(SamError::empty_input());
    }

    let env_model = env::var_os("SAM_NEURAL_MODEL").map(PathBuf::from);
    match cfg.backend {
        NeuralBackend::Piper => {
            let path = cfg.model_path.as_ref().or(env_model.as_ref()).ok_or_else(|| {
                SamError::unknown(
                    "Piper backend selected but no model path provided. Pass -neural-model <path.onnx> \
                     or set SAM_NEURAL_MODEL.",
                )
            })?;
            run_piper(text, path)
        }
        NeuralBackend::KokoroNode => run_kokoro_node(text, cfg),
        NeuralBackend::Auto => {
            if let Some(path) = cfg.model_path.as_ref().or(env_model.as_ref()) {
                run_piper(text, path)
            } else {
                run_kokoro_node(text, cfg)
            }
        }
    }
}
