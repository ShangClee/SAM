# SAM Next

Modern **Rust + TypeScript** rewrite of SAM (Software Automatic Mouth) living alongside the untouched original C codebase.

## Layout

- `src/` — Zero-global-state Rust library, `sam-next` CLI, and `wasm32` C-ABI FFI:
  - `reciter.rs` — Stateless text → phoneme converter
  - `pronunciation.rs` — Phase 7 text normalization (currency, years, numbers, decimals, percentages, abbreviations, exception dictionary)
  - `prosody.rs` — Phase 6 deterministic prosody cleanup
  - `sam.rs` — Phoneme parser, stress/duration/pitch pipeline, structured `SamError`
  - `render.rs` — Bit-exact 1982 renderer (`render`) + Enhanced renderer (`render_enhanced`: linear parameter interpolation, 2× oversampling with 3-tap FIR low-pass, deterministic `xorshift32` shaped fricatives) + auto-growing safe buffer
  - `audio.rs` — Authentic 8-bit 22.05 kHz WAV + Enhanced DSP (`enhance_f32` / `enhance_audio`: DC removal, 45 Hz HPF, 8.5 kHz LPF, 0.90 peak normalization, 6 ms fades, linear resampling, 16-bit 44.1 kHz WAV)
  - `wasm.rs` — Zero-dependency `extern "C"` WebAssembly FFI exports
  - `tabs/` — Typed Rust lookup tables generated from `../src/*Tabs.h`
- `scripts/build_wasm.sh` — Builds `sam_next.wasm` when `wasm32-unknown-unknown` is installed
- `tools/gen_tabs.py` — Deterministic generator emitting both `src/tabs/*.rs` and `ts/src/tabs.ts` (reads `../src/*Tabs.h` read-only)
- `tests/` — Golden WAV parity tests (`parity.rs`) & edge-case/CLI tests (`edge_cases.rs`)
- `ts/` — Pure zero-dependency **TypeScript** SAM Next engine & accessible browser app:
  - `src/` — Full TS port (`tabs.ts`, `error.ts`, `reciter.ts`, `pronunciation.ts`, `prosody.ts`, `render.ts`, `sam.ts`, `audio.ts`, `index.ts`)
  - `dist/` — Compiled ES2022 modules + `.d.ts` declarations
  - `web/` — Accessible Browser Web App with Original / Enhanced DSP / Enhanced Full modes, voice presets, sliders, waveform preview, metrics, phoneme editor, and dual WAV download
  - `test/` — Node test suites (`audio.test.mjs`, `parity.test.mjs`)

## Audio Modes

| Mode | Description | Output Format |
|------|-------------|---------------|
| `authentic` / `original` | Bit-exact 1982 SAM synthesis | 22,050 Hz, mono, unsigned 8-bit PCM |
| `enhanced-dsp` | Authentic synth + DC removal, HPF/LPF, normalize, fades, resampling | 44,100 Hz, mono, signed 16-bit PCM |
| `enhanced-full` | Text normalization, prosody cleanup, smooth interpolation, 2× oversampling, shaped fricatives + Enhanced DSP | 44,100 Hz, mono, signed 16-bit PCM |
| `klatt` | 44.1 kHz Klatt-style formant synthesizer (differentiated Rosenberg glottal pulse, F1–F5 biquad cascade resonators, nasal anti-resonator, biquad-shaped fricatives & plosive VOT, phrase declination/question rise, expanded pronunciation dictionary) | 44,100 Hz, mono, signed 16-bit PCM |
| `neural` | Path B: Local neural TTS via ONNX (`Kokoro-82M` in browser Web Worker or Node helper, or local `Piper` `.onnx` model via CLI) | 24,000 Hz (Kokoro) / model rate, mono, signed 16-bit PCM |

## Build & Run

### Lookup Tables
```bash
python3 sam-next/tools/gen_tabs.py
```

### Rust Library & CLI
```bash
# Build release binary
cargo build --release --manifest-path sam-next/Cargo.toml

# Run all Rust tests
cargo test --manifest-path sam-next/Cargo.toml

# Authentic 8-bit WAV
sam-next/target/release/sam-next -wav out_orig.wav "Hello world"

# Enhanced DSP 16-bit WAV
sam-next/target/release/sam-next -mode enhanced-dsp -wav out_dsp.wav "Hello world"

# Enhanced Full 16-bit 44.1 kHz WAV (with custom dictionary override)
sam-next/target/release/sam-next -enhanced -dict ACME="ACK MEE" -wav out_full.wav "ACME cost $12.50 in 1982!"

# Klatt 44.1 kHz formant synthesizer (best self-contained voice quality)
sam-next/target/release/sam-next -mode klatt -wav out_klatt.wav "Hello world! How does this sound?"

# Experiment #3: Consonant F1/F2 Locus Substitution (Han Tae-dong vs SAM 1982)
sam-next/target/release/sam-next -phonetic -locus han-full -wav pa_ta_ka_han.wav "PAA4. TAA4. KAA4."
sam-next/target/release/sam-next -phonetic -locus han-f2 -mode klatt -wav pa_ta_ka_f2.wav "PAA4. TAA4. KAA4."
sam-next/target/release/sam-next -phonetic -formant velar=540,1600 -formant labial=780, -wav custom.wav "PAA4. KAA4."

# Read from stdin with preset
echo "Hello from stdin!" | sam-next/target/release/sam-next -preset elf -enhanced -wav out.wav -
```

### Path B: Local Neural TTS (ONNX)

- **Browser Web App (Zero install):**
  Select **Neural TTS (ONNX)** at `http://localhost:8000/web/`, choose a Kokoro-82M voice (`af_heart`, `af_bella`, `af_sky`, `af_nicole`, `am_adam`, `am_michael`, `bf_emma`, `bm_george`), precision (`q8` ~86 MB recommended / `q4` ~50 MB / `fp32`), and device (`Auto` WebGPU → WASM fallback). Weights download once from Hugging Face into the browser cache and run locally in a Web Worker.
- **CLI via Kokoro-82M (Node helper):**
  ```bash
  npm --prefix sam-next/ts install --no-save kokoro-js
  sam-next/target/release/sam-next -mode neural -neural-voice af_heart -neural-dtype q8 -wav out_neural.wav "Hello world!"
  ```
- **CLI via Piper ONNX:**
  ```bash
  # Requires local `piper` CLI and a downloaded .onnx + .onnx.json voice model
  sam-next/target/release/sam-next -mode neural -neural-model /path/to/voice.onnx -wav out_piper.wav "Hello world!"
  # Or set SAM_NEURAL_MODEL=/path/to/voice.onnx
  ```

### Rust WebAssembly (Optional)
```bash
rustup target add wasm32-unknown-unknown   # one-time setup
bash sam-next/scripts/build_wasm.sh        # emits sam-next/ts/dist/sam_next.wasm
```

### TypeScript Engine & Tests
```bash
# Compile TypeScript -> sam-next/ts/dist/
npx -y -p typescript@5 tsc -p sam-next/ts/tsconfig.json

# Run all TS unit & golden-WAV parity tests
node --test sam-next/ts/test/*.test.mjs
```

### Browser Web App
```bash
# Works from any directory (optional port argument, default 8000)
bash sam-next/scripts/serve_web.sh
# Open http://localhost:8000/web/ (or http://localhost:8000/)

# Or run directly from the repo root (use -d ts if already inside sam-next/)
python3 -m http.server 8000 -d sam-next/ts
```
