import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  NEURAL_MODEL_ID,
  NEURAL_SAMPLE_RATE,
  NEURAL_VOICES,
  VOICE_PRESETS,
  buildPresetOverrides,
  chunkText,
  mapSamSpeedToNeuralSpeed,
  normalizeText,
  synthesize,
  synthesizeWithMode,
} from "../dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const GOLD_DIR = path.join(REPO_ROOT, "test-assets/golden_wavs");
const RUST_BIN = path.join(REPO_ROOT, "sam-next/target/release/sam-next");

function readWavPcm(filePath) {
  const buf = fs.readFileSync(filePath);
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString("ascii", pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === "data") {
      return new Uint8Array(buf.subarray(pos + 8, Math.min(pos + 8 + size, buf.length)));
    }
    pos += 8 + size;
  }
  throw new Error(`No data chunk in ${filePath}`);
}

test("TypeScript authentic mode matches golden WAVs bit-for-bit", () => {
  const cases = [
    ["test_0.wav", "I am Sam"],
    ["test_1.wav", "Hello world"],
    ["test_2.wav", "Integration test"],
  ];

  for (const [file, phrase] of cases) {
    const expected = readWavPcm(path.join(GOLD_DIR, file));
    const res = synthesize(phrase, false, VOICE_PRESETS.sam);
    assert.ok(
      res.pcmU8.length >= expected.length,
      `${file}: TS output shorter (${res.pcmU8.length} < ${expected.length})`,
    );
    for (let i = 0; i < expected.length; i++) {
      assert.equal(
        res.pcmU8[i],
        expected[i],
        `${file}: mismatch at sample ${i} (ts=${res.pcmU8[i]}, gold=${expected[i]})`,
      );
    }
  }
});

test("TypeScript matches Rust sam-next byte-for-byte on extra phrase and Elf preset", (t) => {
  if (!fs.existsSync(RUST_BIN)) {
    t.skip("Rust release binary not built");
    return;
  }
  const tmpWav = path.join(os.tmpdir(), "sam_next_ts_vs_rust.wav");
  try {
    execFileSync(RUST_BIN, ["-preset", "elf", "-wav", tmpWav, "Software Automatic Mouth"]);
    const rustPcm = readWavPcm(tmpWav);
    const tsRes = synthesize("Software Automatic Mouth", false, VOICE_PRESETS.elf);
    assert.equal(tsRes.pcmU8.length, rustPcm.length);
    assert.deepEqual(tsRes.pcmU8, rustPcm);
  } finally {
    if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav);
  }
});

test("invalid phoneme reports position", () => {
  assert.throws(
    () => synthesize("/HEY2 @@@", true, VOICE_PRESETS.sam),
    (err) => err.code === "parse" && typeof err.position === "number",
  );
});

test("long text chunks cleanly and synthesizes", () => {
  const text =
    "Software Automatic Mouth was released in 1982 for the Commodore 64. " +
    "This pure TypeScript engine runs natively in modern browsers with zero dependencies, " +
    "splitting long passages on sentence boundaries for reliable playback. Enjoy!";
  assert.ok(text.length > 220);
  const chunks = chunkText(text, 180);
  assert.ok(chunks.length >= 2);
  const res = synthesize(text, false, VOICE_PRESETS.sam);
  assert.ok(res.pcmU8.length > 30_000);
});

test("EnhancedFull mode is deterministic with valid DSP invariants and WAV header", () => {
  const a = synthesizeWithMode(
    "Hello world! In 1982, SAM cost $50.",
    false,
    VOICE_PRESETS.sam,
    "enhanced-full",
  );
  const b = synthesizeWithMode(
    "Hello world! In 1982, SAM cost $50.",
    false,
    VOICE_PRESETS.sam,
    "enhanced-full",
  );

  assert.ok(a.enhancedF32 && b.enhancedF32);
  assert.deepEqual(a.enhancedF32, b.enhancedF32);

  let peak = 0;
  let sum = 0;
  for (const s of a.enhancedF32) {
    assert.ok(Number.isFinite(s) && s >= -1 && s <= 1);
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    sum += s;
  }
  assert.ok(peak > 0.5 && peak <= 0.91);
  assert.ok(Math.abs(sum / a.enhancedF32.length) < 0.02);
  assert.ok(Math.abs(a.enhancedF32[0]) < 1e-4);
  assert.ok(Math.abs(a.enhancedF32[a.enhancedF32.length - 1]) < 1e-3);

  const wav = new DataView(a.toWavI16());
  assert.equal(wav.getUint32(24, true), 44_100);
  assert.equal(wav.getUint16(34, true), 16);
});

test("normalizeText expands currency, years, percentages, abbreviations, and exceptions", () => {
  const out = normalizeText("Dr. Lee paid $12.50 in 1982 (50% off) for WASM & JSON.");
  assert.ok(out.includes("DOCTOR"), out);
  assert.ok(out.includes("TWELVE DOLLARS AND FIFTY CENTS"), out);
  assert.ok(out.includes("NINETEEN EIGHTY TWO"), out);
  assert.ok(out.includes("FIFTY PERCENT"), out);
  assert.ok(out.includes("WAH ZUM"), out);
  assert.ok(out.includes("JAY SAWN"), out);
});

test("Klatt mode is deterministic with valid DSP invariants, presets, and WAV header", () => {
  const phrase =
    "The people said they would listen to the natural voice quality on Wednesday? Yes!";
  const a = synthesizeWithMode(phrase, false, VOICE_PRESETS.sam, "klatt");
  const b = synthesizeWithMode(phrase, false, VOICE_PRESETS.sam, "klatt");

  assert.ok(a.enhancedF32 && b.enhancedF32);
  assert.deepEqual(a.enhancedF32, b.enhancedF32);

  let peak = 0;
  let sum = 0;
  for (const s of a.enhancedF32) {
    assert.ok(Number.isFinite(s) && s >= -1 && s <= 1);
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    sum += s;
  }
  assert.ok(peak > 0.5 && peak <= 0.91, `unexpected Klatt peak: ${peak}`);
  assert.ok(Math.abs(sum / a.enhancedF32.length) < 0.02);
  assert.ok(Math.abs(a.enhancedF32[0]) < 1e-4);
  assert.ok(Math.abs(a.enhancedF32[a.enhancedF32.length - 1]) < 1e-3);

  const wav = new DataView(a.toWavI16());
  assert.equal(wav.getUint32(24, true), 44_100);
  assert.equal(wav.getUint16(34, true), 16);

  for (const preset of Object.values(VOICE_PRESETS)) {
    const r = synthesizeWithMode("Hello world", false, preset, "klatt");
    assert.ok(r.enhancedF32.length > 5000);
    const sing = synthesizeWithMode(
      "Hello world",
      false,
      { ...preset, singmode: true },
      "klatt",
    );
    assert.ok(sing.enhancedF32.length > 5000);
  }
});

test("neural TTS metadata and speed mapping are valid", () => {
  assert.equal(NEURAL_MODEL_ID, "onnx-community/Kokoro-82M-v1.0-ONNX");
  assert.equal(NEURAL_SAMPLE_RATE, 24_000);
  assert.ok(NEURAL_VOICES.length >= 8);
  assert.ok(NEURAL_VOICES.some((v) => v.id === "af_heart"));
  assert.equal(mapSamSpeedToNeuralSpeed(72), 1);
  assert.equal(mapSamSpeedToNeuralSpeed(36), 2);
  assert.equal(mapSamSpeedToNeuralSpeed(144), 0.5);
  assert.equal(mapSamSpeedToNeuralSpeed(0), 2);
  assert.equal(mapSamSpeedToNeuralSpeed(255), 0.5);
});

test("Consonant locus substitution preserves baseline and alters stops/nasals/liquids", () => {
  const expected0 = readWavPcm(path.join(GOLD_DIR, "test_0.wav"));
  const baseOv = buildPresetOverrides("sam");
  const baseRes = synthesize("I am Sam", false, VOICE_PRESETS.sam, baseOv);
  for (let i = 0; i < expected0.length; i++) {
    assert.equal(baseRes.pcmU8[i], expected0[i]);
  }

  const stops = "PAA4. TAA4. KAA4.";
  const baseStops = synthesize(stops, true, VOICE_PRESETS.sam);
  const baseKlatt = synthesizeWithMode(stops, true, VOICE_PRESETS.sam, "klatt");

  for (const preset of ["han-full", "han-f2", "han-f1"]) {
    const ov = buildPresetOverrides(preset);
    const modStops = synthesize(stops, true, VOICE_PRESETS.sam, ov);
    assert.notDeepEqual(modStops.pcmU8, baseStops.pcmU8, `${preset} should change authentic stops`);

    const modKlatt = synthesizeWithMode(
      stops,
      true,
      VOICE_PRESETS.sam,
      "klatt",
      undefined,
      undefined,
      ov,
    );
    assert.notDeepEqual(
      modKlatt.enhancedF32,
      baseKlatt.enhancedF32,
      `${preset} should change klatt stops`,
    );
  }

  const nl = "MAA4. NAA4. LAA4.";
  const nlBase = synthesize(nl, true, VOICE_PRESETS.sam);
  const nlHan = synthesize(nl, true, VOICE_PRESETS.sam, buildPresetOverrides("han-full"));
  assert.notDeepEqual(nlHan.pcmU8, nlBase.pcmU8, "han-full should change nasals/liquids");
});

test("TypeScript matches Rust sam-next byte-for-byte under -locus han-full", (t) => {
  if (!fs.existsSync(RUST_BIN)) {
    t.skip("Rust release binary not built");
    return;
  }
  const tmpWav = path.join(os.tmpdir(), "sam_next_ts_vs_rust_locus.wav");
  try {
    execFileSync(RUST_BIN, [
      "-phonetic",
      "-locus",
      "han-full",
      "-wav",
      tmpWav,
      "PAA4. TAA4. KAA4.",
    ]);
    const rustPcm = readWavPcm(tmpWav);
    const tsRes = synthesize(
      "PAA4. TAA4. KAA4.",
      true,
      VOICE_PRESETS.sam,
      buildPresetOverrides("han-full"),
    );
    assert.equal(tsRes.pcmU8.length, rustPcm.length);
    assert.deepEqual(tsRes.pcmU8, rustPcm);
  } finally {
    if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav);
  }
});
