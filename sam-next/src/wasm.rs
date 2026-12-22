//! Zero-dependency C-ABI FFI surface for WebAssembly (`wasm32-unknown-unknown`).
//! All functions operate on per-module scratch buffers so callers can synthesize
//! both Authentic 8-bit PCM and Enhanced Float32 audio from JS without wasm-bindgen.

use std::cell::RefCell;
use std::slice;

use crate::{synthesize_with_mode, EnhanceOptions, SynthesisMode, VoiceParams};

struct WasmState {
    out_bytes: Vec<u8>,
    phonemes: Vec<u8>,
    error_pos: i32,
}

thread_local! {
    static STATE: RefCell<WasmState> = const {
        RefCell::new(WasmState {
            out_bytes: Vec::new(),
            phonemes: Vec::new(),
            error_pos: -1,
        })
    };
}

#[no_mangle]
pub extern "C" fn sam_alloc(size: usize) -> *mut u8 {
    let mut buf = Vec::with_capacity(size);
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

/// # Safety
/// `ptr` must have been allocated by `sam_alloc(size)` with the exact same `size`.
#[no_mangle]
pub unsafe extern "C" fn sam_free(ptr: *mut u8, size: usize) {
    if !ptr.is_null() && size > 0 {
        drop(Vec::from_raw_parts(ptr, 0, size));
    }
}

/// Synthesize authentic unsigned 8-bit PCM at 22,050 Hz.
/// Returns the number of output samples, or negative error code on failure.
///
/// # Safety
/// `text_ptr` must point to `text_len` valid bytes.
#[no_mangle]
pub unsafe extern "C" fn sam_synthesize_u8(
    text_ptr: *const u8,
    text_len: usize,
    phonetic: i32,
    pitch: i32,
    speed: i32,
    mouth: i32,
    throat: i32,
    singmode: i32,
) -> i32 {
    if text_ptr.is_null() {
        return -1;
    }
    let bytes = slice::from_raw_parts(text_ptr, text_len);
    let text = match std::str::from_utf8(bytes) {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let params = VoiceParams {
        speed: speed.clamp(0, 255) as u8,
        pitch: pitch.clamp(0, 255) as u8,
        mouth: mouth.clamp(0, 255) as u8,
        throat: throat.clamp(0, 255) as u8,
        singmode: singmode != 0,
        buffer_bytes: 0,
    };

    match synthesize_with_mode(
        text,
        phonetic != 0,
        params,
        SynthesisMode::Authentic,
        None,
        EnhanceOptions::default(),
    ) {
        Ok(out) => {
            let pcm = out.pcm_u8.unwrap_or_default();
            let count = pcm.len() as i32;
            STATE.with(|cell| {
                let mut st = cell.borrow_mut();
                st.out_bytes = pcm;
                st.phonemes = out.phonemes.into_bytes();
                st.error_pos = -1;
            });
            count
        }
        Err(err) => {
            STATE.with(|cell| {
                let mut st = cell.borrow_mut();
                st.out_bytes.clear();
                st.phonemes = err.message.into_bytes();
                st.error_pos = err.position.map(|p| p as i32).unwrap_or(-1);
            });
            -3
        }
    }
}

/// Synthesize enhanced Float32 samples (written as little-endian f32 bytes).
/// Returns the number of Float32 samples, or negative error code on failure.
///
/// # Safety
/// `text_ptr` must point to `text_len` valid bytes.
#[no_mangle]
pub unsafe extern "C" fn sam_synthesize_enhanced_f32(
    text_ptr: *const u8,
    text_len: usize,
    phonetic: i32,
    pitch: i32,
    speed: i32,
    mouth: i32,
    throat: i32,
    singmode: i32,
    full_mode: i32,
    output_rate: u32,
) -> i32 {
    if text_ptr.is_null() {
        return -1;
    }
    let bytes = slice::from_raw_parts(text_ptr, text_len);
    let text = match std::str::from_utf8(bytes) {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let params = VoiceParams {
        speed: speed.clamp(0, 255) as u8,
        pitch: pitch.clamp(0, 255) as u8,
        mouth: mouth.clamp(0, 255) as u8,
        throat: throat.clamp(0, 255) as u8,
        singmode: singmode != 0,
        buffer_bytes: 0,
    };
    let mode = match full_mode {
        0 => SynthesisMode::EnhancedDsp,
        2 => SynthesisMode::Klatt,
        _ => SynthesisMode::EnhancedFull,
    };
    let opts = EnhanceOptions {
        output_sample_rate: if output_rate == 0 { 44_100 } else { output_rate },
        ..EnhanceOptions::default()
    };

    match synthesize_with_mode(text, phonetic != 0, params, mode, None, opts) {
        Ok(out) => {
            let f32s = out.enhanced_f32.unwrap_or_default();
            let count = f32s.len() as i32;
            let mut raw = Vec::with_capacity(f32s.len() * 4);
            for s in f32s {
                raw.extend_from_slice(&s.to_le_bytes());
            }
            STATE.with(|cell| {
                let mut st = cell.borrow_mut();
                st.out_bytes = raw;
                st.phonemes = out.phonemes.into_bytes();
                st.error_pos = -1;
            });
            count
        }
        Err(err) => {
            STATE.with(|cell| {
                let mut st = cell.borrow_mut();
                st.out_bytes.clear();
                st.phonemes = err.message.into_bytes();
                st.error_pos = err.position.map(|p| p as i32).unwrap_or(-1);
            });
            -3
        }
    }
}

#[no_mangle]
pub extern "C" fn sam_get_out_ptr() -> *const u8 {
    STATE.with(|cell| cell.borrow().out_bytes.as_ptr())
}

#[no_mangle]
pub extern "C" fn sam_get_out_len() -> usize {
    STATE.with(|cell| cell.borrow().out_bytes.len())
}

#[no_mangle]
pub extern "C" fn sam_get_phonemes_ptr() -> *const u8 {
    STATE.with(|cell| cell.borrow().phonemes.as_ptr())
}

#[no_mangle]
pub extern "C" fn sam_get_phonemes_len() -> usize {
    STATE.with(|cell| cell.borrow().phonemes.len())
}

#[no_mangle]
pub extern "C" fn sam_get_error_pos() -> i32 {
    STATE.with(|cell| cell.borrow().error_pos)
}
