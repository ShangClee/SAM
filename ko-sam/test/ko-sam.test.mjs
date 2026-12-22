import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import {
  analyzeRealAudio,
  buildKoreanTimeline,
  classifyFormantsNearest,
  compareRealWithSynth,
  computeLocusRegression,
  computeSpectrogram,
  decomposeHangulChar,
  encodeWavI16,
  encodeWavU8,
  parseKoreanText,
  synthesizeKorean,
  trimSilencePcm,
} from "../dist/index.js";

function meanBandEnergy(samples, sampleRate, loHz, hiHz) {
  const spec = computeSpectrogram(samples, sampleRate, 512, 128, 5000);
  assert.ok(spec.frames > 0, "spectrogram should have frames");
  const nyquist = sampleRate * 0.5;
  const binsTotal = spec.fftSize / 2;
  const bLo = Math.max(0, Math.floor((loHz / nyquist) * binsTotal));
  const bHi = Math.min(spec.bins - 1, Math.ceil((hiHz / nyquist) * binsTotal));
  let sum = 0;
  let cnt = 0;
  for (let f = 0; f < spec.frames; f++) {
    const base = f * spec.bins;
    for (let b = bLo; b <= bHi; b++) {
      sum += spec.dbData[base + b];
      cnt++;
    }
  }
  return sum / Math.max(1, cnt);
}

test("Hangul and Middle Korean decomposition", () => {
  assert.deepEqual(decomposeHangulChar("가"), { onset: "ㄱ", vowel: "ㅏ", coda: null });
  assert.deepEqual(decomposeHangulChar("힣"), { onset: "ㅎ", vowel: "ㅣ", coda: "ㅎ" });
  assert.deepEqual(decomposeHangulChar("밥"), { onset: "ㅂ", vowel: "ㅏ", coda: "ㅂ" });
  assert.deepEqual(decomposeHangulChar("닭"), { onset: "ㄷ", vowel: "ㅏ", coda: "ㄺ" });

  const mk = parseKoreanText("ㅿㅏ ㅎㆍ", false);
  assert.equal(mk.syllables.length, 2);
  assert.equal(mk.syllables[0].onset, "ㅿ");
  assert.equal(mk.syllables[0].onsetGroup, "semidental");
  assert.equal(mk.syllables[0].vowel, "ㅏ");
  assert.equal(mk.syllables[1].onset, "ㅎ");
  assert.equal(mk.syllables[1].onsetGroup, "glottal");
  assert.equal(mk.syllables[1].vowel, "ㆍ");

  const hunmin = parseKoreanText("나랏말싸미", false);
  assert.equal(hunmin.syllables.map((s) => s.surfaceChar).join(""), "나랏말싸미");
});

test("Korean phonological rules and toggle-off literal mode", () => {
  const surfaceOf = (txt, apply = true) =>
    parseKoreanText(txt, apply).syllables.map((s) => s.surfaceChar).join("");

  assert.equal(surfaceOf("한국어"), "한구거");
  assert.equal(surfaceOf("국물"), "궁물");
  assert.equal(surfaceOf("합니다"), "함니다");
  assert.equal(surfaceOf("신라"), "실라");
  assert.equal(surfaceOf("학교"), "학꾜");
  assert.equal(surfaceOf("좋고"), "조코");
  assert.equal(surfaceOf("같이"), "가치");

  // Literal toggle off preserves original syllables
  assert.equal(surfaceOf("국물", false), "국물");
  assert.equal(surfaceOf("학교", false), "학교");
});

test("Coda ㅇ maps to velar (아음) while onset ㅇ maps to glottal (후음)", () => {
  const parsed = parseKoreanText("앙", true);
  assert.equal(parsed.syllables.length, 1);
  assert.equal(parsed.syllables[0].onsetGroup, "glottal");
  assert.equal(parsed.syllables[0].codaGroup, "velar");
});

test("5-stage inverted symmetry is exact for symmetric CVC syllables", () => {
  const symmetricWords = ["밥", "닫", "각", "맘", "난"];
  for (const ch of symmetricWords) {
    for (const theory of ["han-sejong", "han-pure-900", "sam-locus"]) {
      const tl = buildKoreanTimeline(ch, {
        theory,
        frameMs: 10,
        cvTransitionMs: 40,
        lockSymmetry: true,
        singMode: true,
      });
      const stages = tl.frames.filter((f) => f.stage !== "pause").map((f) => f.stage);
      const uniqueOrder = stages.filter((s, i) => i === 0 || s !== stages[i - 1]);
      assert.deepEqual(
        uniqueOrder,
        ["onset1", "onset2", "nucleus", "coda1", "coda2"],
        `${ch} (${theory}) must have exact 5-stage order`,
      );

      const o2 = tl.frames.filter((f) => f.stage === "onset2");
      const c1 = tl.frames.filter((f) => f.stage === "coda1");
      assert.equal(o2.length, c1.length, `${ch} (${theory}) onset2 & coda1 length mismatch`);
      assert.ok(o2.length === 4, `${ch} expected 4 frames for 40ms/10ms`);

      for (let k = 0; k < o2.length; k++) {
        const left = o2[k];
        const right = c1[c1.length - 1 - k];
        assert.equal(left.symmetryPairFrame, right.frameIndex);
        assert.equal(right.symmetryPairFrame, left.frameIndex);
        assert.ok(Math.abs(left.f1 - right.f1) < 1e-6, `${ch} (${theory}) F1 asymmetry at k=${k}`);
        assert.ok(Math.abs(left.f2 - right.f2) < 1e-6, `${ch} (${theory}) F2 asymmetry at k=${k}`);
        assert.ok(Math.abs(left.f3 - right.f3) < 1e-6, `${ch} (${theory}) F3 asymmetry at k=${k}`);
      }
    }
  }
});

test("7-group pseudo-vowels vs SAM 1982 locus coordinates and overrides", () => {
  const firstO2 = (ch, opts) =>
    buildKoreanTimeline(ch, { ...opts, cvTransitionMs: 100, frameMs: 10 })
      .frames.find((f) => f.stage === "onset2");

  // With cvTransitionMs=80, frameMs=10 -> k=0 has t=0.5/8 = 0.0625 near endpoint
  const babHan = buildKoreanTimeline("밥", { theory: "han-pure-900", cvTransitionMs: 80, frameMs: 10 })
    .frames.find((f) => f.stage === "onset2");
  const babSam = buildKoreanTimeline("밥", { theory: "sam-locus", cvTransitionMs: 80, frameMs: 10 })
    .frames.find((f) => f.stage === "onset2");
  assert.ok(babHan.f2 > babSam.f2 + 200, `밥 F2 Han(${babHan.f2}) should exceed SAM(${babSam.f2})`);
  assert.ok(babHan.f1 > 700 && babSam.f1 < 250, `밥 F1 Han(${babHan.f1}) vs SAM(${babSam.f1})`);

  const datHan = buildKoreanTimeline("닫", { theory: "han-pure-900", cvTransitionMs: 80, frameMs: 10 })
    .frames.find((f) => f.stage === "onset2");
  const datSam = buildKoreanTimeline("닫", { theory: "sam-locus", cvTransitionMs: 80, frameMs: 10 })
    .frames.find((f) => f.stage === "onset2");
  assert.ok(datHan.f2 > 2000 && datSam.f2 < 1850, `닫 F2 Han(${datHan.f2}) vs SAM(${datSam.f2})`);

  const gakHan = buildKoreanTimeline("각", { theory: "han-pure-900", cvTransitionMs: 80, frameMs: 10 })
    .frames.find((f) => f.stage === "onset2");
  const gakSam = buildKoreanTimeline("각", { theory: "sam-locus", cvTransitionMs: 80, frameMs: 10 })
    .frames.find((f) => f.stage === "onset2");
  assert.ok(gakHan.f2 < 1650 && gakSam.f2 > 2100, `각 F2 Han(${gakHan.f2}) vs SAM(${gakSam.f2})`);

  // Custom group override (cvTransitionMs clamped to 80ms -> 8 frames -> t = 0.5/8 = 0.0625)
  // lerp(1450, 1000, 0.0625) = 1421.875
  const ovFrame = firstO2("밥", {
    theory: "han-pure-900",
    groupOverrides: { labial: { f1: 650, f2: 1450 } },
  });
  assert.ok(Math.abs(ovFrame.f2 - 1421.875) < 1e-6, `Expected labial override to shift F2 (${ovFrame.f2})`);
  assert.ok(Math.abs(ovFrame.f1 - (650 + (780 - 650) * 0.0625)) < 1e-6, `Expected labial override to shift F1 (${ovFrame.f1})`);
});

test("Both Klatt and SAM-82 engines render clean audio with valid WAV headers", () => {
  for (const engine of ["klatt", "sam82"]) {
    const res = synthesizeKorean("밥 닫 각 맘 난 강 랄", {
      engine,
      theory: "han-sejong",
    });
    assert.ok(res.samplesF32.length > 1000);
    assert.ok(res.peak > 0.1 && res.peak <= 1.0, `${engine} peak=${res.peak}`);
    assert.ok(Math.abs(res.dcOffset) < 0.02, `${engine} dc=${res.dcOffset}`);
    for (let i = 0; i < res.samplesF32.length; i++) {
      assert.ok(Number.isFinite(res.samplesF32[i]), `${engine} sample ${i} not finite`);
    }

    const wav =
      engine === "sam82"
        ? encodeWavU8(res.samplesU8, res.sampleRate)
        : encodeWavI16(res.samplesF32, res.sampleRate);
    const dv = new DataView(wav);
    const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    const wave = String.fromCharCode(dv.getUint8(8), dv.getUint8(9), dv.getUint8(10), dv.getUint8(11));
    assert.equal(magic, "RIFF");
    assert.equal(wave, "WAVE");
    assert.equal(dv.getUint32(24, true), res.sampleRate);
    assert.equal(dv.getUint16(34, true), engine === "sam82" ? 8 : 16);
  }
});

test("Spectral energy separates low-F2 ㅏ from high-F2 ㅣ", () => {
  const resA = synthesizeKorean("아", { engine: "klatt", theory: "han-sejong" });
  const resI = synthesizeKorean("이", { engine: "klatt", theory: "han-sejong" });

  const eA_low = meanBandEnergy(resA.samplesF32, resA.sampleRate, 900, 1400);
  const eA_high = meanBandEnergy(resA.samplesF32, resA.sampleRate, 2000, 2600);
  const eI_low = meanBandEnergy(resI.samplesF32, resI.sampleRate, 900, 1400);
  const eI_high = meanBandEnergy(resI.samplesF32, resI.sampleRate, 2000, 2600);

  assert.ok(
    eI_high - eI_low > eA_high - eA_low + 6,
    `Expected ㅣ high/low tilt (${(eI_high - eI_low).toFixed(1)} dB) > ㅏ (${(eA_high - eA_low).toFixed(1)} dB)`,
  );
});

test("CLI end-to-end WAV generation for klatt and sam82", () => {
  const cliPath = resolve(import.meta.dirname, "../dist/cli.js");
  const klattOut = "/tmp/ko_sam_test_klatt.wav";
  const samOut = "/tmp/ko_sam_test_sam82.wav";

  try {
    execFileSync("node", [cliPath, "-e", "klatt", "-t", "han-sejong", "-o", klattOut, "안녕하세요?"]);
    execFileSync("node", [cliPath, "-e", "sam82", "-t", "sam-locus", "-o", samOut, "밥 닫 각"]);

    for (const [path, expectedBits] of [[klattOut, 16], [samOut, 8]]) {
      assert.ok(existsSync(path), `${path} should exist`);
      const buf = readFileSync(path);
      assert.ok(buf.byteLength > 2000, `${path} too small`);
      assert.equal(buf.toString("ascii", 0, 4), "RIFF");
      assert.equal(buf.toString("ascii", 8, 12), "WAVE");
      assert.equal(buf.readUInt16LE(34), expectedBits);
    }
  } finally {
    if (existsSync(klattOut)) unlinkSync(klattOut);
    if (existsSync(samOut)) unlinkSync(samOut);
  }
});

function bandEnergySlice(samples, sampleRate, startSec, endSec, loHz, hiHz) {
  const s0 = Math.max(0, Math.floor(startSec * sampleRate));
  const s1 = Math.min(samples.length, Math.ceil(endSec * sampleRate));
  const slice = samples.slice(s0, s1);
  return meanBandEnergy(slice, sampleRate, loHz, hiHz);
}

test("Klatt F2/F3 presence keeps high-F2 vowels (이, 으) clear relative to F1", () => {
  const resI = synthesizeKorean("이", { engine: "klatt", theory: "han-sejong" });
  const f1I = meanBandEnergy(resI.samplesF32, resI.sampleRate, 200, 450);
  const f2I = meanBandEnergy(resI.samplesF32, resI.sampleRate, 2000, 2550);
  assert.ok(
    f1I - f2I < 22,
    `Expected 이 F2 (${f2I.toFixed(1)} dB) within 22 dB of F1 (${f1I.toFixed(1)} dB)`,
  );

  const resEu = synthesizeKorean("으", { engine: "klatt", theory: "han-sejong" });
  const f1Eu = meanBandEnergy(resEu.samplesF32, resEu.sampleRate, 200, 480);
  const f2Eu = meanBandEnergy(resEu.samplesF32, resEu.sampleRate, 1150, 1650);
  assert.ok(
    f1Eu - f2Eu < 22,
    `Expected 으 F2 (${f2Eu.toFixed(1)} dB) within 22 dB of F1 (${f1Eu.toFixed(1)} dB)`,
  );
});

test("CV/VC place-of-articulation spectral contrast differs across 밥/닫/각 and theories", () => {
  const measureOnset2 = (ch, theory) => {
    const res = synthesizeKorean(ch, { engine: "klatt", theory, cvTransitionMs: 40, frameMs: 10 });
    const o2 = res.frames.filter((f) => f.stage === "onset2");
    const t0 = o2[0].timeMs / 1000;
    const t1 = (o2[o2.length - 1].timeMs + o2[o2.length - 1].durationMs) / 1000;
    const hi = bandEnergySlice(res.samplesF32, res.sampleRate, t0, t1, 1800, 2600);
    const lo = bandEnergySlice(res.samplesF32, res.sampleRate, t0, t1, 700, 1200);
    return hi - lo;
  };

  const babHan = measureOnset2("밥", "han-sejong");
  const datHan = measureOnset2("닫", "han-sejong");
  const gakHan = measureOnset2("각", "han-sejong");
  assert.ok(datHan > babHan + 3, `Expected 닫 (${datHan.toFixed(1)} dB) brighter than 밥 (${babHan.toFixed(1)} dB)`);
  assert.ok(Math.abs(datHan - gakHan) > 1.0, `Expected 닫 vs 각 distinct F2 tilt (${datHan.toFixed(1)} vs ${gakHan.toFixed(1)})`);

  const gakSam = measureOnset2("각", "sam-locus");
  assert.ok(gakSam > gakHan + 1.5, `Expected 각 SAM (${gakSam.toFixed(1)} dB) brighter than Han (${gakHan.toFixed(1)} dB)`);
});

test("ㅿ voiced fricative and ㄹ tap/lateral distinction", () => {
  const resZ = synthesizeKorean("ㅿㅏ", { engine: "klatt", theory: "han-sejong" });
  const zOnset1 = resZ.frames.filter((f) => f.stage === "onset1");
  const t0 = zOnset1[0].timeMs / 1000;
  const t1 = (zOnset1[zOnset1.length - 1].timeMs + zOnset1[zOnset1.length - 1].durationMs) / 1000;
  const highFric = bandEnergySlice(resZ.samplesF32, resZ.sampleRate, t0, t1, 2500, 5000);
  const lowVoice = bandEnergySlice(resZ.samplesF32, resZ.sampleRate, t0, t1, 80, 500);
  assert.ok(highFric > -52, `Expected ㅿ onset1 frication energy > -52 dB, got ${highFric.toFixed(1)}`);
  assert.ok(lowVoice > -52, `Expected ㅿ onset1 voicing energy > -52 dB, got ${lowVoice.toFixed(1)}`);

  const ra = buildKoreanTimeline("라", { theory: "han-sejong" });
  const raO1 = ra.frames.filter((f) => f.stage === "onset1");
  assert.equal(raO1.length, 3);
  assert.ok(raO1[1].av < 0.3, `Expected ㄹ tap dip av < 0.30 at frame 1, got ${raO1[1].av}`);
  assert.ok(raO1[1].av < raO1[0].av && raO1[1].av < raO1[2].av, "ㄹ frame 1 should dip below neighbors");

  const al = buildKoreanTimeline("알", { theory: "han-sejong" });
  const alC2 = al.frames.filter((f) => f.stage === "coda2");
  assert.equal(alC2.length, 5);
  assert.ok(alC2[0].nasalZeroHz > 2000, `Expected coda ㄹ lateral notch > 2000 Hz, got ${alC2[0].nasalZeroHz}`);
  assert.ok(alC2[0].nasalMix > 0.15, `Expected coda ㄹ lateral anti-resonance mix > 0.15, got ${alC2[0].nasalMix}`);
});

test("han-pure-900 7-vowel scale has monotonic F1 descending and F2 ascending progression", () => {
  const tl = buildKoreanTimeline("아 ㆍ 오 어 으 우 이", { theory: "han-pure-900" });
  const nucs = [];
  for (let i = 0; i < tl.syllables.length; i++) {
    const f = tl.frames.find((fr) => fr.syllableIndex === i && fr.stage === "nucleus");
    assert.ok(f, `Missing nucleus frame for syllable ${i}`);
    nucs.push(f);
  }
  assert.equal(nucs.length, 7);
  for (let i = 1; i < nucs.length; i++) {
    assert.ok(nucs[i].f1 < nucs[i - 1].f1, `F1 must decrease: ${nucs[i - 1].f1} -> ${nucs[i].f1}`);
    assert.ok(nucs[i].f2 > nucs[i - 1].f2, `F2 must increase: ${nucs[i - 1].f2} -> ${nucs[i].f2}`);
  }
  assert.deepEqual(
    nucs.map((f) => [Math.round(f.f1), Math.round(f.f2)]),
    [[780, 1000], [710, 1100], [660, 1270], [600, 1400], [540, 1600], [480, 1800], [440, 2150]],
  );
});

test("LPC + YIN recovers F0 and formants for synthesized 아 and 이", () => {
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };

  const resA = synthesizeKorean("아", { engine: "klatt", theory: "han-sejong", baseF0: 125, singMode: true });
  const anaA = analyzeRealAudio(resA.samplesF32, resA.sampleRate, { speaker: "male", trimSilence: false, frameMs: 10 });
  const vA = anaA.frames.filter((f) => f.voiced && f.f1 !== null && f.f2 !== null);
  assert.ok(vA.length >= 4, `Expected >=4 voiced LPC frames for 아, got ${vA.length}`);
  const f0A = median(vA.map((f) => f.f0));
  const f1A = median(vA.map((f) => f.f1));
  const f2A = median(vA.map((f) => f.f2));
  assert.ok(Math.abs(f0A - 125) < 15, `아 F0=${f0A.toFixed(1)} expected ~125`);
  assert.ok(Math.abs(f1A - 750) < 180, `아 F1=${f1A.toFixed(1)} expected ~750`);
  assert.ok(Math.abs(f2A - 1150) < 280, `아 F2=${f2A.toFixed(1)} expected ~1150`);

  const resI = synthesizeKorean("이", { engine: "klatt", theory: "han-sejong", baseF0: 125, singMode: true });
  const anaI = analyzeRealAudio(resI.samplesF32, resI.sampleRate, { speaker: "male", trimSilence: false, frameMs: 10 });
  const vI = anaI.frames.filter((f) => f.voiced && f.f1 !== null && f.f2 !== null);
  assert.ok(vI.length >= 4, `Expected >=4 voiced LPC frames for 이, got ${vI.length}`);
  const f0I = median(vI.map((f) => f.f0));
  const f1I = median(vI.map((f) => f.f1));
  const f2I = median(vI.map((f) => f.f2));
  assert.ok(Math.abs(f0I - 125) < 15, `이 F0=${f0I.toFixed(1)} expected ~125`);
  assert.ok(Math.abs(f1I - 280) < 180, `이 F1=${f1I.toFixed(1)} expected ~280`);
  assert.ok(Math.abs(f2I - 2260) < 280, `이 F2=${f2I.toFixed(1)} expected ~2260`);
  assert.ok(f2I > f2A + 600, `Expected 이 F2 (${f2I.toFixed(0)}) > 아 F2 (${f2A.toFixed(0)}) + 600`);
});

test("trimSilencePcm removes leading and trailing silence cleanly", () => {
  const sr = 16_000;
  const pad = Math.round(sr * 0.2);
  const tone = Math.round(sr * 0.25);
  const buf = new Float32Array(pad + tone + pad);
  for (let i = 0; i < tone; i++) {
    buf[pad + i] = 0.6 * Math.sin((2 * Math.PI * 220 * i) / sr);
  }
  const res = trimSilencePcm(buf, sr, -34, 25);
  assert.ok(res.startSec > 0.14 && res.startSec < 0.21, `startSec=${res.startSec}`);
  assert.ok(res.endSec > 0.44 && res.endSec < 0.51, `endSec=${res.endSec}`);
  assert.ok(res.samples.length < buf.length * 0.65);
});

test("DTW and linear comparison produce metrics and real symmetry score", () => {
  const refHan = synthesizeKorean("밥", { engine: "klatt", theory: "han-sejong", frameMs: 10, singMode: true });
  const refSam = buildKoreanTimeline("밥", { theory: "sam-locus", frameMs: 10, singMode: true });
  const realStretched = synthesizeKorean("밥", { engine: "klatt", theory: "han-sejong", frameMs: 12, singMode: true });
  const analysis = analyzeRealAudio(realStretched.samplesF32, realStretched.sampleRate, {
    speaker: "male",
    trimSilence: false,
    frameMs: 10,
  });

  const cmpDtw = compareRealWithSynth(
    analysis,
    refHan.frames,
    refSam.frames,
    refHan.samplesF32,
    refHan.sampleRate,
    "dtw",
    0,
  );
  assert.ok(cmpDtw.voicedOverlapCount >= 4, `voicedOverlap=${cmpDtw.voicedOverlapCount}`);
  assert.ok(cmpDtw.hanF2RmseHz !== null && cmpDtw.hanF2RmseHz < 300, `hanF2Rmse=${cmpDtw.hanF2RmseHz}`);
  assert.ok(cmpDtw.realSymmetryScore !== null && cmpDtw.realSymmetryScore > 60, `symScore=${cmpDtw.realSymmetryScore}`);

  const cmpLin = compareRealWithSynth(
    analysis,
    refHan.frames,
    refSam.frames,
    refHan.samplesF32,
    refHan.sampleRate,
    "linear",
    0,
  );
  assert.ok(cmpLin.hanF2RmseHz !== null && cmpLin.hanF2RmseHz < 320, `linear hanF2Rmse=${cmpLin.hanF2RmseHz}`);
});

test("computeLocusRegression recovers slope, intercept, R2, and locus intersection", () => {
  // Exact line: F2_onset = 0.5 * F2_vowel + 900 -> intersects y=x at 1800 Hz
  const pts = [
    { id: "1", label: "다", consonant: "ㄷ", vowel: "ㅏ", f2VowelHz: 1100, f2OnsetHz: 1450 },
    { id: "2", label: "더", consonant: "ㄷ", vowel: "ㅓ", f2VowelHz: 1400, f2OnsetHz: 1600 },
    { id: "3", label: "두", consonant: "ㄷ", vowel: "ㅜ", f2VowelHz: 850, f2OnsetHz: 1325 },
    { id: "4", label: "디", consonant: "ㄷ", vowel: "ㅣ", f2VowelHz: 2200, f2OnsetHz: 2000 },
  ];
  const reg = computeLocusRegression(pts);
  assert.ok(reg !== null);
  assert.ok(Math.abs(reg.slope - 0.5) < 1e-6);
  assert.ok(Math.abs(reg.intercept - 900) < 1e-6);
  assert.ok(Math.abs(reg.r2 - 1.0) < 1e-6);
  assert.ok(reg.locusIntersectHz !== null && Math.abs(reg.locusIntersectHz - 1800) < 1e-6);
});

test("classifyFormantsNearest identifies closest vowels, Han/SAM consonant groups, and burst bands", () => {
  const mA = classifyFormantsNearest(750, 1150, 2550, 1150, true, -18);
  assert.equal(mA.closestVowels[0].vowel, "ㅏ");
  assert.equal(mA.closestHanGroup?.group, "glottal");
  assert.equal(mA.cursorBandMatch?.kind, "formant");

  const mLab = classifyFormantsNearest(780, 1010, 2400, 1010, true, -18);
  assert.equal(mLab.closestHanGroup?.group, "labial");
  assert.equal(mLab.closestHanGroup?.nameKo, "순음");

  const mI = classifyFormantsNearest(280, 2260, 3000, 2260, true, -18);
  assert.equal(mI.closestVowels[0].vowel, "ㅣ");
  assert.equal(mI.closestHanGroup?.group, "alveolar");
  assert.equal(mI.closestHanGroup?.nameKo, "설음");
  assert.equal(mI.cursorBandMatch?.kind, "formant");

  const bAlv = classifyFormantsNearest(null, null, null, 3900, false, -26);
  assert.equal(bAlv.cursorBandMatch?.kind, "burst");
  assert.ok(bAlv.cursorBandMatch?.label.includes("설음"), bAlv.cursorBandMatch?.label);

  const bLab = classifyFormantsNearest(null, null, null, 900, false, -26);
  assert.equal(bLab.cursorBandMatch?.kind, "burst");
  assert.ok(bLab.cursorBandMatch?.label.includes("순음"), bLab.cursorBandMatch?.label);
});
