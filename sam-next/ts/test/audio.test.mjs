import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ENHANCE_OPTIONS,
  NATIVE_SAMPLE_RATE,
  encodeWavI16,
  encodeWavU8,
  enhanceAudio,
  resampleLinear,
} from "../dist/audio.js";

test("enhanceAudio keeps silence silent", () => {
  const silence = new Uint8Array(2000).fill(128);
  const out = enhanceAudio(silence);
  assert.ok(out.length > 0);
  for (const s of out) {
    assert.ok(Math.abs(s) < 1e-6);
  }
});

test("enhanceAudio removes DC offset, normalizes, fades, and stays in [-1, 1]", () => {
  const raw = new Uint8Array(4000);
  for (let i = 0; i < raw.length; i++) {
    const val = Math.round(168 + 30 * Math.sin((2 * Math.PI * 440 * i) / NATIVE_SAMPLE_RATE));
    raw[i] = Math.max(0, Math.min(255, val));
  }
  const out = enhanceAudio(raw, { outputSampleRate: NATIVE_SAMPLE_RATE });
  assert.equal(out.length, raw.length);

  let peak = 0;
  let sum = 0;
  for (const s of out) {
    assert.ok(Number.isFinite(s));
    assert.ok(s >= -1 && s <= 1);
    const a = Math.abs(s);
    if (a > peak) peak = a;
    sum += s;
  }
  const mean = Math.abs(sum / out.length);
  assert.ok(mean < 0.02, `expected low DC mean, got ${mean}`);
  assert.ok(peak <= 0.91 && peak > 0.7, `expected peak near 0.90, got ${peak}`);
  assert.ok(Math.abs(out[0]) < 1e-4, "fade-in must start at zero");
  assert.ok(Math.abs(out[out.length - 1]) < 1e-2, "fade-out must end near zero");
});

test("resampleLinear scales length proportionally", () => {
  const input = new Float32Array(1000).fill(0.5);
  const out = resampleLinear(input, 22_050, 44_100);
  assert.equal(out.length, 2000);
});

test("encodeWavU8 and encodeWavI16 write valid RIFF/WAVE headers", () => {
  const u8 = new Uint8Array([128, 130, 126, 128]);
  const w8 = new DataView(encodeWavU8(u8));
  assert.equal(String.fromCharCode(w8.getUint8(0), w8.getUint8(1), w8.getUint8(2), w8.getUint8(3)), "RIFF");
  assert.equal(w8.getUint32(24, true), 22_050);
  assert.equal(w8.getUint16(34, true), 8);

  const f32 = enhanceAudio(u8);
  const w16 = new DataView(encodeWavI16(f32));
  assert.equal(String.fromCharCode(w16.getUint8(0), w16.getUint8(1), w16.getUint8(2), w16.getUint8(3)), "RIFF");
  assert.equal(w16.getUint32(24, true), DEFAULT_ENHANCE_OPTIONS.outputSampleRate);
  assert.equal(w16.getUint16(34, true), 16);
});
