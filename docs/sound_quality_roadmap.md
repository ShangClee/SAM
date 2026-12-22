# SAM Sound Quality Improvement Roadmap

## Goal

Improve SAM's perceived clarity and audio quality while preserving its recognizable 1982 robotic character. Keep the original synthesis path available so users can switch between authentic and enhanced output.

## Current audio path

- The C synthesizer generates unsigned 8-bit PCM at 22,050 Hz.
- `src/render.c` renders oscillator and sampled-consonant output into the sound buffer.
- `src/web_wrapper.c` exposes that buffer to WebAssembly callers.
- `web/index.html` converts the unsigned bytes directly to Web Audio `Float32` samples.
- Browser playback currently applies no normalization, filtering, fades, or other post-processing.
- Downloaded WAV files use the original 22,050 Hz, unsigned 8-bit PCM data.

## Guiding principles

1. Preserve an **Original SAM** mode with no enhancement.
2. Make enhanced processing optional and easy to compare with the original.
3. Add low-risk browser-side improvements before changing the C synthesis core.
4. Keep processing deterministic so automated audio tests remain reliable.
5. Measure every change with waveform tests and listening comparisons.
6. Do not claim that converting 8-bit audio to 16-bit restores information that was never generated; higher bit depth is useful mainly for subsequent filtering and export compatibility.

---

## Phase 1: Browser-side post-processing

### Objective

Reduce clicks, DC offset, harsh high-frequency content, and inconsistent volume without changing the C synthesizer.

### Likely files

- Modify: `web/index.html`
- Consider creating: `web/audio.js`
- Create tests: `script/test_audio_processing.mjs`

### Processing pipeline

1. Convert unsigned 8-bit samples to normalized floating point:

   ```js
   sample = (byte - 128) / 128;
   ```

2. Remove DC offset using either:
   - mean subtraction for offline processing; or
   - a first-order high-pass filter around 40–60 Hz.

3. Apply a gentle low-pass filter around 8–9 kHz.

4. Normalize the peak to approximately `0.90` rather than full scale.

5. Apply a 5–10 ms fade-in and fade-out to prevent boundary clicks.

6. Optionally add mild dynamics compression during playback.

### User interface

Add an audio mode selector:

- **Original** — exact generated PCM
- **Enhanced** — filtered, normalized, and faded

Keep Original as an explicit option even if Enhanced eventually becomes the default.

### Validation

- Confirm enhanced samples stay in the `[-1, 1]` range.
- Confirm silence remains silent.
- Confirm DC offset decreases.
- Confirm no `NaN` or infinite samples are produced.
- Confirm fades begin and end at or near zero.
- Compare Original and Enhanced output for a fixed set of phrases.

Suggested phrases:

- `Hello world! I am SAM.`
- `She sells seashells by the seashore.`
- `Software Automatic Mouth.`
- `/HEY2` in phonetic mode

---

## Phase 2: Enhanced WAV export

### Objective

Offer a broadly compatible, processed WAV download while retaining the authentic format.

### Likely files

- Modify: `web/index.html`
- Prefer extracting WAV code into: `web/audio.js`
- Extend: `script/test_audio_processing.mjs`

### Export formats

1. **Original WAV**
   - 22,050 Hz
   - mono
   - unsigned 8-bit PCM

2. **Enhanced WAV**
   - 44,100 or 48,000 Hz
   - mono
   - signed 16-bit PCM
   - filtered and normalized

### Resampling

Start with linear interpolation because it is simple and deterministic. If aliasing remains objectionable, replace it with a windowed-sinc or polyphase resampler.

### Validation

Parse the generated WAV and verify:

- RIFF/WAVE headers
- sample rate
- channel count
- bit depth
- data length
- no clipping
- expected duration within a small tolerance

---

## Phase 3: Smooth synthesis parameters

### Objective

Reduce zipper noise and abrupt timbral changes at phoneme boundaries.

### Likely files

- Modify: `src/render.c`
- Possibly modify: `src/render.h`
- Add native regression tests under: `script/`
- Update golden or metric-based test assets under: `test-assets/`

### Parameters to interpolate

- pitch
- `frequency1`
- `frequency2`
- `frequency3`
- `amplitude1`
- `amplitude2`
- `amplitude3`

Start with linear interpolation between frames. Avoid cubic interpolation until linear interpolation has been evaluated because cubic curves can overshoot and change SAM's characteristic sound.

### Validation

- Confirm buffer writes remain in bounds.
- Confirm output is deterministic.
- Compare discontinuity magnitude at phoneme boundaries.
- Keep Original mode capable of reproducing the legacy renderer.
- Use RMS and spectral comparisons rather than requiring byte-identical output for enhanced mode.

---

## Phase 4: Reduce oscillator aliasing

### Objective

Reduce high-frequency aliasing caused by the rectangular-wave component without removing SAM's brightness.

### Options

1. Render internally at 2× the target sample rate, low-pass filter, and downsample.
2. Use a PolyBLEP band-limited pulse oscillator for the rectangular component.
3. Apply band limiting only to the highest-frequency oscillator.

### Recommendation

Begin with **2× oversampling** because it is straightforward to understand and benchmark in both native C and WebAssembly. Consider 4× only if the quality improvement justifies the extra processing and memory.

### Likely files

- Modify: `src/render.c`
- Modify: `src/sam.c` if buffer sizing changes
- Modify: `src/web_wrapper.c` if the exported sample rate or length changes
- Update: `script/test_web_smoke.mjs`

### Validation

- Benchmark native and WebAssembly synthesis time.
- Compare high-frequency spectral energy before and after downsampling.
- Confirm browser synthesis remains responsive on typical hardware.

---

## Phase 5: Improve fricatives and sampled consonants

### Objective

Improve rough or unnatural consonants such as S, SH, F, TH, H, ZH, and CH.

### Approach

- Generate deterministic noise using a fixed-seed pseudo-random generator.
- Apply phoneme-specific filtering to shape the noise spectrum.
- Crossfade between voiced excitation and noise when required.
- Smooth the beginning and end of sampled consonants.

### Important constraint

Noise generation must remain deterministic for repeatable tests. Do not use an unseeded system random source.

### Likely files

- Modify: `src/render.c`
- Possibly add tables to: `src/RenderTabs.h`
- Add fricative-focused fixtures under: `test-assets/`

---

## Phase 6: Improve prosody

### Objective

Make phrases easier to understand by improving pitch, stress, timing, and pauses.

### Candidate rules

- Lower pitch gently toward the end of statements.
- Raise pitch near the end of questions.
- Add short pauses after commas and longer pauses after sentence endings.
- Increase pitch and amplitude slightly on stressed syllables.
- Lengthen phrase-final vowels slightly.

### Likely files

- Modify: `src/reciter.c` for text-level rules, or
- Add a separate prosody layer before `SetInput()` in `src/web_wrapper.c`.

A separate layer is safer initially because it can be enabled only in Enhanced mode.

---

## Phase 7: Improve pronunciation

### Objective

Fix intelligibility problems caused by text-to-phoneme conversion rather than waveform synthesis.

### Candidate features

- Exception dictionary for irregular words
- Number, date, currency, and abbreviation expansion
- Better punctuation handling
- User-editable pronunciation dictionary
- An **Edit phonemes** workflow in the browser

The existing browser application already displays generated phonemes, so allowing users to edit and resynthesize them is a natural first feature.

### Likely files

- Modify: `web/index.html`
- Consider creating: `web/pronunciation.js`
- Modify only when necessary: `src/reciter.c`

---

## Testing strategy

### Existing checks to retain

- Native build with `make -j2`
- Native integration tests with `./script/test_integration.sh`
- WebAssembly build with `bash build_web.sh`
- WASM smoke tests with `node script/test_web_smoke.mjs`

### New automated checks

1. Unit tests for normalization, filtering, fades, resampling, and WAV encoding.
2. A real-browser test that:
   - loads `web/index.html` through an HTTP server;
   - waits for the WASM module;
   - synthesizes a phrase;
   - verifies a non-empty, non-silent result;
   - exercises Original and Enhanced modes;
   - tests invalid phonetic input;
   - verifies WAV download metadata.
3. Native bounds checks using AddressSanitizer and UndefinedBehaviorSanitizer.
4. Deterministic hashes or tolerant waveform metrics for fixed inputs.
5. Performance limits for synthesis time and output allocation.

### Listening evaluation

Automated metrics cannot determine whether SAM still sounds appealing. Keep a small manual A/B listening set and rate:

- intelligibility
- harshness
- clicks
- consonant clarity
- voice character preservation

---

## Known issue to address before audio-core changes

The integration test invokes:

```sh
sam -buffer-bytes 4K -wav ... "Small buffer test"
```

The resulting audio is substantially larger than 4 KiB. The renderer writes directly into the allocated buffer, so this test can exercise out-of-bounds behavior and produce platform-dependent output. The latest GitHub Actions run failed on macOS for `test_buffer_bytes.wav`, while the other golden WAV comparisons passed.

Before modifying sound quality:

1. Track the allocated buffer capacity explicitly in `src/sam.c`.
2. Add checked writes or safe automatic growth for every renderer output path in `src/render.c`.
3. Return a specific error when a fixed-size buffer cannot hold the result, or document and test automatic growth.
4. Run the native suite under AddressSanitizer and UndefinedBehaviorSanitizer.
5. Replace the unsafe 4 KiB golden-output expectation with a test that has defined behavior.

This should be treated as the first implementation task because memory corruption can invalidate audio comparisons.

---

## Suggested implementation order

1. Fix sound-buffer bounds and restore green native CI.
2. Add Original/Enhanced mode in the browser.
3. Implement DC removal, filtering, normalization, and fades.
4. Add deterministic processing unit tests.
5. Add enhanced 16-bit WAV export.
6. Add a real-browser end-to-end test.
7. Smooth formant, amplitude, and pitch transitions.
8. Add 2× oversampling and downsampling.
9. Improve fricative noise generation.
10. Add optional prosody and pronunciation improvements.

## Definition of done

- Original mode remains available and reproducible.
- Enhanced mode produces valid, non-clipping audio.
- Native, Node/WASM, and real-browser tests pass.
- AddressSanitizer and UndefinedBehaviorSanitizer find no buffer errors.
- WAV downloads have correct metadata and duration.
- The enhanced version demonstrates improved clarity in A/B listening tests without losing SAM's recognizable voice.
