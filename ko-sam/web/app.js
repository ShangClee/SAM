import {
  BASIC_7_VOWELS,
  CONSONANT_GROUPS,
  CONSONANT_GROUP_ORDER,
  EXAMPLE_PRESETS,
  PHONATION_LABELS,
  VOICE_PRESETS,
  VOWEL_SPECS,
  buildKoreanTimeline,
  analyzeRealAudio,
  classifyFormantsNearest,
  compareRealWithSynth,
  composeHangul,
  computeLocusRegression,
  computeSpectrogram,
  encodeWavI16,
  encodeWavU8,
  hzToSamByte,
  synthesizeKorean,
} from "../dist/index.js";

const $ = (id) => document.getElementById(id);

const STAGE_COLORS = {
  onset1: "rgba(217, 119, 6, 0.14)",
  onset2: "rgba(245, 158, 11, 0.24)",
  nucleus: "rgba(34, 197, 94, 0.18)",
  coda1: "rgba(245, 158, 11, 0.24)",
  coda2: "rgba(217, 119, 6, 0.14)",
  pause: "rgba(128, 128, 128, 0.06)",
};

const PAD_CONSONANTS = {
  labial: { jeoncheong: ["ㅂ", "ㅂ"], chacheong: ["ㅍ", "ㅂ"], jeontak: ["ㅃ", "ㅂ"], bulcheongbultak: ["ㅁ", "ㅁ"] },
  glottal: { jeoncheong: ["ㅇ", "ㅇ"], chacheong: ["ㅎ", "ㅇ"], jeontak: ["ㆅ", "ㅇ"], bulcheongbultak: ["ㅇ", "ㅇ"] },
  semidental: { jeoncheong: ["ㅿ", "ㅿ"], chacheong: ["ㅿ", "ㅿ"], jeontak: ["ㅿ", "ㅿ"], bulcheongbultak: ["ㅿ", "ㅿ"] },
  dental: { jeoncheong: ["ㅅ", "ㄷ"], chacheong: ["ㅊ", "ㄷ"], jeontak: ["ㅆ", "ㄷ"], bulcheongbultak: ["ㅈ", "ㄷ"] },
  velar: { jeoncheong: ["ㄱ", "ㄱ"], chacheong: ["ㅋ", "ㄱ"], jeontak: ["ㄲ", "ㄱ"], bulcheongbultak: ["ㆁ", "ㅇ"] },
  liquid: { jeoncheong: ["ㄹ", "ㄹ"], chacheong: ["ㄹ", "ㄹ"], jeontak: ["ㄹ", "ㄹ"], bulcheongbultak: ["ㄹ", "ㄹ"] },
  alveolar: { jeoncheong: ["ㄷ", "ㄷ"], chacheong: ["ㅌ", "ㄷ"], jeontak: ["ㄸ", "ㄷ"], bulcheongbultak: ["ㄴ", "ㄴ"] },
};

const GROUP_AUDITION_SAMPLES = {
  labial: "밥",
  glottal: "하",
  semidental: "ㅿㅏ",
  dental: "섯",
  velar: "각",
  liquid: "랄",
  alveolar: "닫",
};

const state = {
  audioCtx: null,
  activeSources: [],
  rafId: 0,
  playStartCtxTime: 0,
  playDurationSec: 0,
  lastResult: null,
  lastSamOverlay: null,
  lastSpectrogram: null,
  selectedSylIdx: 0,
  groupOverrides: {},
  playingFrameIdx: -1,
  playSource: "synth",
  hoverSpec: null,
  hoverSyncFrameIdx: -1,
  realRawSamples: null,
  realRawRate: 0,
  realLabel: "",
  realAnalysis: null,
  realComparison: null,
  locusPoints: [],
  mediaStream: null,
  mediaRecorder: null,
  recChunks: [],
  recAnalyser: null,
  recRafId: 0,
  recStartTime: 0,
};

function getThemeColors() {
  const isLight = matchMedia("(prefers-color-scheme: light)").matches;
  const suffix = isLight ? "light" : "dark";
  const cs = getComputedStyle(document.documentElement);
  const read = (base, lightFallback, darkFallback) => {
    const raw = cs.getPropertyValue(`--${base}-${suffix}`).trim();
    return raw || (isLight ? lightFallback : darkFallback);
  };
  return {
    bg: read("sub", "#f8f9fc", "#111626"),
    panel: read("panel", "#ffffff", "#161b2c"),
    ink: read("ink", "#1a1e2c", "#e7eaf4"),
    muted: read("muted", "#5a6277", "#97a0b8"),
    line: read("line", "#dfe3ee", "#28314d"),
    sejong: read("sejong", "#c96f04", "#fbbf24"),
    sam: read("sam", "#0369a1", "#38bdf8"),
    ok: read("ok", "#15803d", "#4ade80"),
    real: read("real", "#a21caf", "#e879f9"),
  };
}

function setStatus(msg) {
  $("status-msg").textContent = msg;
}

function getOptions() {
  const engine = document.querySelector('input[name="engine"]:checked')?.value || "klatt";
  const theory = document.querySelector('input[name="theory"]:checked')?.value || "han-sejong";
  const frameMs = Number($("sl-frame").value);
  const baseF0 = Number($("sl-f0").value);
  const cvTransitionMs = Number($("sl-cv").value);
  const lockSymmetry = $("tg-sym").checked;
  const vcTransitionMs = lockSymmetry ? cvTransitionMs : Number($("sl-vc").value);
  const pseudoVowelWeight = Number($("sl-weight").value) / 100;
  const mouth = Number($("sl-mouth").value);
  const throat = Number($("sl-throat").value);

  return {
    engine,
    theory,
    frameMs,
    baseF0,
    cvTransitionMs,
    vcTransitionMs,
    lockSymmetry,
    pseudoVowelWeight,
    mouth,
    throat,
    applyPhonology: $("tg-phonology").checked,
    glottalZeroGlide: $("tg-zero").checked,
    singMode: $("tg-sing").checked,
    groupOverrides: structuredClone(state.groupOverrides),
  };
}

function applyPresetToControls(opts) {
  if (opts.engine) {
    const r = document.querySelector(`input[name="engine"][value="${opts.engine}"]`);
    if (r) r.checked = true;
  }
  if (opts.theory) {
    const r = document.querySelector(`input[name="theory"][value="${opts.theory}"]`);
    if (r) r.checked = true;
  }
  if (opts.frameMs !== undefined) $("sl-frame").value = String(opts.frameMs);
  if (opts.baseF0 !== undefined) $("sl-f0").value = String(opts.baseF0);
  if (opts.cvTransitionMs !== undefined) $("sl-cv").value = String(opts.cvTransitionMs);
  if (opts.vcTransitionMs !== undefined) $("sl-vc").value = String(opts.vcTransitionMs);
  if (opts.lockSymmetry !== undefined) $("tg-sym").checked = opts.lockSymmetry;
  if (opts.pseudoVowelWeight !== undefined) {
    $("sl-weight").value = String(Math.round(opts.pseudoVowelWeight * 100));
  }
  if (opts.mouth !== undefined) $("sl-mouth").value = String(opts.mouth);
  if (opts.throat !== undefined) $("sl-throat").value = String(opts.throat);
  if (opts.singMode !== undefined) $("tg-sing").checked = opts.singMode;
  syncSliderLabels();
}

function syncSliderLabels() {
  const lockSym = $("tg-sym").checked;
  if (lockSym) {
    $("sl-vc").value = $("sl-cv").value;
    $("sl-vc").disabled = true;
  } else {
    $("sl-vc").disabled = false;
  }
  $("out-frame").textContent = `${$("sl-frame").value} ms`;
  $("out-f0").textContent = `${$("sl-f0").value} Hz`;
  $("out-cv").textContent = `${$("sl-cv").value} ms`;
  $("out-vc").textContent = `${$("sl-vc").value} ms`;
  $("out-weight").textContent = `${$("sl-weight").value}%`;
  $("out-mouth").textContent = $("sl-mouth").value;
  $("out-throat").textContent = $("sl-throat").value;
}

function ensureAudioContext() {
  if (!state.audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    state.audioCtx = new AudioCtx();
  }
  if (state.audioCtx.state === "suspended") {
    state.audioCtx.resume().catch(() => {});
  }
  return state.audioCtx;
}

function stopPlayback() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
  for (const src of state.activeSources) {
    try {
      src.stop();
      src.disconnect();
    } catch {
      // ignore already ended
    }
  }
  state.activeSources = [];
  state.playingFrameIdx = -1;
  state.playSource = "synth";
  $("stop-btn").disabled = true;
  highlightPlayingStage(null);
  drawDynamicOverlays(-1);
}

function playSingleBuffer(samplesF32, sampleRate, onEnded, playSource = "synth") {
  stopPlayback();
  const ctx = ensureAudioContext();
  const buffer = ctx.createBuffer(1, samplesF32.length, sampleRate);
  buffer.getChannelData(0).set(samplesF32);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  state.activeSources.push(src);
  state.playStartCtxTime = ctx.currentTime;
  state.playDurationSec = samplesF32.length / sampleRate;
  state.playSource = playSource;
  $("stop-btn").disabled = false;

  src.onended = () => {
    if (state.activeSources.includes(src)) {
      state.activeSources = [];
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
      state.playingFrameIdx = -1;
      state.playSource = "synth";
      $("stop-btn").disabled = true;
      highlightPlayingStage(null);
      drawDynamicOverlays(-1);
      if (onEnded) onEnded();
    }
  };

  src.start();
  animatePlayhead();
}

function findSynthFrameForRealNorm(realNormX) {
  const res = state.lastResult;
  const real = state.realAnalysis;
  if (!res || res.frames.length === 0) return -1;
  if (!real || !state.realComparison) {
    return Math.min(res.frames.length - 1, Math.max(0, Math.floor(realNormX * res.frames.length)));
  }
  const targetMs = realNormX * real.durationSec * 1000;
  const mapped = state.realComparison.mappedRealFrames;
  let bestIdx = -1;
  let bestDiff = Infinity;
  for (let i = 0; i < mapped.length && i < res.frames.length; i++) {
    const rf = mapped[i];
    if (!rf) continue;
    const d = Math.abs(rf.timeMs - targetMs);
    if (d < bestDiff) {
      bestDiff = d;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) {
    return Math.min(res.frames.length - 1, Math.max(0, Math.floor(realNormX * res.frames.length)));
  }
  return bestIdx;
}

function findRealNormForSynthFrame(sIdx) {
  const real = state.realAnalysis;
  const res = state.lastResult;
  if (!real || !res || res.frames.length === 0) return -1;
  const rf = state.realComparison?.mappedRealFrames?.[sIdx];
  if (rf && real.durationSec > 0) {
    return Math.max(0, Math.min(1, rf.timeMs / (real.durationSec * 1000)));
  }
  return Math.max(0, Math.min(1, sIdx / Math.max(1, res.frames.length - 1)));
}

function animatePlayhead() {
  if (!state.audioCtx || !state.lastResult || state.activeSources.length === 0) return;
  const elapsed = state.audioCtx.currentTime - state.playStartCtxTime;
  const dur = state.playDurationSec;
  if (elapsed >= dur) {
    drawDynamicOverlays(-1);
    return;
  }
  const rawNorm = elapsed / dur;
  const frames = state.lastResult.frames;
  let fIdx = 0;
  let synthNorm = rawNorm;
  let realNorm = rawNorm;

  if (state.playSource === "real" && state.realAnalysis) {
    fIdx = findSynthFrameForRealNorm(rawNorm);
    realNorm = rawNorm;
    synthNorm = frames.length > 1 ? Math.max(0, fIdx / (frames.length - 1)) : 0;
  } else {
    const timeMs = elapsed * 1000;
    for (let i = 0; i < frames.length; i++) {
      if (timeMs >= frames[i].timeMs && timeMs < frames[i].timeMs + frames[i].durationMs) {
        fIdx = i;
        break;
      }
    }
    if (state.realAnalysis) realNorm = findRealNormForSynthFrame(fIdx);
  }

  if (fIdx >= 0 && fIdx !== state.playingFrameIdx) {
    state.playingFrameIdx = fIdx;
    const f = frames[fIdx];
    if (f && f.stage !== "pause" && f.syllableIndex !== state.selectedSylIdx) {
      state.selectedSylIdx = f.syllableIndex;
      renderFiveStageDiagram();
      renderSyllableChips();
      drawPlaneCanvas();
    }
    highlightPlayingStage(f?.stage ?? null);
    highlightFrameRow(fIdx);
  }
  drawFormantCanvas(synthNorm);
  drawWaveformCanvas(synthNorm);
  drawSpectrogramCanvas(synthNorm);
  if (state.realAnalysis) {
    drawRealWaveformCanvas(realNorm);
    drawRealSpectrogramCanvas(realNorm);
  }
  state.rafId = requestAnimationFrame(animatePlayhead);
}

function drawDynamicOverlays(normPos) {
  drawFormantCanvas(normPos);
  drawWaveformCanvas(normPos);
  drawSpectrogramCanvas(normPos);
  if (state.realAnalysis) {
    drawRealWaveformCanvas(normPos);
    drawRealSpectrogramCanvas(normPos);
  }
}

function synthesizeAndRender(textOverride, shouldPlay = true) {
  const inputText = (textOverride !== undefined ? textOverride : $("ko-input").value).trim();
  if (!inputText) {
    setStatus("합성할 한국어를 입력하세요.");
    return null;
  }
  if (textOverride !== undefined) {
    $("ko-input").value = inputText;
  }

  const opts = getOptions();
  const result = synthesizeKorean(inputText, opts);
  state.lastResult = result;
  state.lastSamOverlay =
    opts.theory === "sam-locus"
      ? null
      : buildKoreanTimeline(inputText, { ...opts, theory: "sam-locus" }).frames;
  state.lastSpectrogram = computeSpectrogram(
    result.samplesF32,
    result.sampleRate,
    result.sampleRate > 30000 ? 512 : 256,
    result.sampleRate > 30000 ? 128 : 64,
    5000,
  );
  state.selectedSylIdx = Math.min(state.selectedSylIdx, Math.max(0, result.syllables.length - 1));

  updateMetrics(result);
  renderAnalysis(result);
  renderFiveStageDiagram();
  renderFrameTable(result.frames);
  if (state.realAnalysis) {
    recomputeRealComparison();
  }
  drawFormantCanvas(-1);
  drawWaveformCanvas(-1);
  drawSpectrogramCanvas(-1);
  drawPlaneCanvas();

  $("dl-wav-btn").disabled = result.samplesF32.length === 0;
  setStatus(
    `${opts.engine === "sam82" ? "SAM-82 (8-bit)" : "Klatt (44.1 kHz)"} · ${opts.theory} · ${result.durationSec.toFixed(2)}s 합성 완료`,
  );

  if (shouldPlay && result.samplesF32.length > 0) {
    playSingleBuffer(result.samplesF32, result.sampleRate);
  }
  return result;
}

function playABContrast() {
  const text = $("ko-input").value.trim();
  if (!text) return;
  const baseOpts = getOptions();
  const hanRes = synthesizeKorean(text, { ...baseOpts, theory: "han-sejong" });
  const samRes = synthesizeKorean(text, { ...baseOpts, theory: "sam-locus" });

  // Build combined playback with 280 ms gap
  const sr = hanRes.sampleRate;
  const gapLen = Math.round(sr * 0.28);
  const combined = new Float32Array(hanRes.samplesF32.length + gapLen + samRes.samplesF32.length);
  combined.set(hanRes.samplesF32, 0);
  combined.set(samRes.samplesF32, hanRes.samplesF32.length + gapLen);

  state.lastResult = hanRes;
  state.lastSamOverlay = samRes.frames;
  state.lastSpectrogram = computeSpectrogram(hanRes.samplesF32, sr, sr > 30000 ? 512 : 256, sr > 30000 ? 128 : 64, 5000);
  renderAnalysis(hanRes);
  renderFiveStageDiagram();
  drawFormantCanvas(-1);
  drawWaveformCanvas(-1);
  drawSpectrogramCanvas(-1);
  drawPlaneCanvas();

  setStatus("A/B 대조 재생: [A] 한태동 속모음 → [B] SAM 1982 로커스");
  playSingleBuffer(combined, sr, () => {
    setStatus("A/B 대조 재생 완료");
  });
}

function updateMetrics(res) {
  $("m-dur").textContent = `${res.durationSec.toFixed(3)} s`;
  $("m-frames").textContent = `${res.frames.length}`;
  $("m-rate").textContent = `${(res.sampleRate / 1000).toFixed(2)} kHz`;
  $("m-peak").textContent = res.peak.toFixed(3);
  $("m-dc").textContent = res.dcOffset.toFixed(5);
}

function renderAnalysis(res) {
  const surface = res.syllables.map((s) => s.surfaceChar).join("");
  $("surface-text").textContent = surface || "—";
  renderSyllableChips();

  $("phonology-count").textContent = String(res.phonologyLogs.length);
  const logUl = $("phonology-log");
  logUl.innerHTML = "";
  if (res.phonologyLogs.length === 0) {
    const li = document.createElement("li");
    li.textContent = "적용된 음운변동이 없습니다.";
    logUl.appendChild(li);
  } else {
    for (const log of res.phonologyLogs) {
      const li = document.createElement("li");
      li.innerHTML = `<strong>[${log.rule}]</strong> ${log.before} → ${log.after} — ${log.detail}`;
      logUl.appendChild(li);
    }
  }
}

function renderSyllableChips() {
  const wrap = $("syllable-chips");
  wrap.innerHTML = "";
  if (!state.lastResult) return;
  for (const syl of state.lastResult.syllables) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "syl-chip" + (syl.index === state.selectedSylIdx ? " active" : "");
    btn.textContent = syl.surfaceChar;
    btn.title = `${syl.onset ?? "ㅇ"} + ${syl.vowel}${syl.coda ? " + " + syl.coda : ""}`;
    btn.addEventListener("click", () => {
      state.selectedSylIdx = syl.index;
      renderSyllableChips();
      renderFiveStageDiagram();
      drawPlaneCanvas();
    });
    wrap.appendChild(btn);
  }
}

function renderFiveStageDiagram() {
  const res = state.lastResult;
  if (!res || res.syllables.length === 0) return;
  const syl = res.syllables[state.selectedSylIdx] || res.syllables[0];
  $("active-syl-badge").textContent = `선택 음절: ${syl.surfaceChar}`;

  const sylFrames = res.frames.filter((f) => f.syllableIndex === syl.index && f.stage !== "pause");
  const byStage = {
    onset1: sylFrames.filter((f) => f.stage === "onset1"),
    onset2: sylFrames.filter((f) => f.stage === "onset2"),
    nucleus: sylFrames.filter((f) => f.stage === "nucleus"),
    coda1: sylFrames.filter((f) => f.stage === "coda1"),
    coda2: sylFrames.filter((f) => f.stage === "coda2"),
  };

  for (const stage of ["onset1", "onset2", "nucleus", "coda1", "coda2"]) {
    const block = document.querySelector(`.sym-block[data-stage="${stage}"]`);
    if (!block) continue;
    const arr = byStage[stage];
    const jamoEl = block.querySelector('[data-field="jamo"]');
    const metaEl = block.querySelector('[data-field="meta"]');
    const freqEl = block.querySelector('[data-field="freq"]');
    const realEl = block.querySelector('[data-field="real"]');

    if (arr.length === 0) {
      block.classList.add("inactive");
      jamoEl.textContent = "—";
      metaEl.textContent = stage.startsWith("coda") ? "종성 없음" : "해당 없음";
      freqEl.textContent = "0 ms";
      if (realEl) { realEl.hidden = true; realEl.textContent = ""; }
      continue;
    }
    block.classList.remove("inactive");
    const sample = stage === "coda1" ? arr[arr.length - 1] : arr[0];
    const durMs = arr.length * res.options.frameMs;
    const gSpec = sample.group ? CONSONANT_GROUPS[sample.group] : null;
    const phonLabel = sample.phonation ? PHONATION_LABELS[sample.phonation].short : "";

    if (stage === "onset1" || stage === "coda2") {
      jamoEl.textContent = sample.jamo || "—";
      metaEl.textContent = gSpec ? `${gSpec.nameKo} · ${phonLabel}` : phonLabel;
    } else if (stage === "onset2" || stage === "coda1") {
      jamoEl.textContent = sample.pseudoVowel ? `〈${sample.pseudoVowel}〉` : "—";
      metaEl.textContent = gSpec
        ? `${gSpec.nameKo} ${stage === "onset2" ? "속모음" : "공동모음"}`
        : "과도 전이";
    } else {
      jamoEl.textContent = syl.vowel;
      const vSpec = VOWEL_SPECS[syl.vowel];
      metaEl.textContent = vSpec ? `/${vSpec.ipa}/ · 성대 공명` : "모음핵";
    }
    freqEl.textContent = `${Math.round(sample.f1)}/${Math.round(sample.f2)} Hz (${durMs}ms)`;

    // Sync aligned real-voice LPC measurement & closest vowel/consonant per stage
    if (realEl) {
      if (state.realComparison) {
        const mapped = state.realComparison.mappedRealFrames;
        const rArr = arr.map((f) => mapped[f.frameIndex]).filter(Boolean);
        const voicedR = rArr.filter((r) => r.voiced && r.f1 !== null && r.f2 !== null);
        if (voicedR.length > 0) {
          const med = (vals) => {
            const s = [...vals].sort((a, b) => a - b);
            return s[Math.floor(s.length / 2)];
          };
          const rf1 = med(voicedR.map((r) => r.f1));
          const rf2 = med(voicedR.map((r) => r.f2));
          const rf3 = voicedR.some((r) => r.f3 !== null)
            ? med(voicedR.filter((r) => r.f3 !== null).map((r) => r.f3))
            : null;
          const m = classifyFormantsNearest(rf1, rf2, rf3, null, true);
          const tag =
            stage === "nucleus"
              ? m.closestVowels[0]
                ? `≈${m.closestVowels[0].vowel}`
                : ""
              : m.closestHanGroup
                ? `≈${m.closestHanGroup.nameKo}〈${m.closestHanGroup.pseudoVowel}〉`
                : "";
          realEl.textContent = `실측 ${Math.round(rf1)}/${Math.round(rf2)} ${tag}`;
          realEl.hidden = false;
        } else if (rArr.length > 0) {
          const avgDb = rArr.reduce((a, r) => a + r.rmsDb, 0) / rArr.length;
          realEl.textContent = `실측 무성/폐쇄 (${avgDb.toFixed(0)}dB)`;
          realEl.hidden = false;
        } else {
          realEl.hidden = true;
          realEl.textContent = "";
        }
      } else {
        realEl.hidden = true;
        realEl.textContent = "";
      }
    }
  }

  // Mirror symmetry status note
  const o2 = byStage.onset2;
  const c1 = byStage.coda1;
  if (o2.length > 0 && c1.length > 0 && o2.length === c1.length) {
    const maxDiff = Math.max(
      ...o2.map((f, k) => {
        const m = c1[c1.length - 1 - k];
        return Math.max(Math.abs(f.f1 - m.f1), Math.abs(f.f2 - m.f2));
      }),
    );
    $("sym-compare-note").innerHTML =
      maxDiff < 0.01
        ? `<strong>완전 거울 역대칭 달성:</strong> <code>onset2</code>(${o2.length}f) ↔ <code>coda1</code>(${c1.length}f) 최대 오차 <code>${maxDiff.toFixed(4)} Hz</code>`
        : `<strong>역대칭 구간 길이 일치:</strong> <code>onset2</code>(${o2.length}f) ↔ <code>coda1</code>(${c1.length}f) · 초성/종성 자음군 차이에 따른 포먼트 편차 <code>${Math.round(maxDiff)} Hz</code>`;
  } else if (o2.length > 0 && c1.length === 0) {
    $("sym-compare-note").innerHTML =
      `개음절(CV): <code>onset2</code> ${o2.length}프레임(${o2.length * res.options.frameMs} ms) → 중성 <code>${syl.vowel}</code> (<code>SAM Byte ${byStage.nucleus[0]?.samF1 ?? "-"}, ${byStage.nucleus[0]?.samF2 ?? "-"}</code>)`;
  } else {
    $("sym-compare-note").innerHTML =
      `중성 중심 음절: <code>onset2</code>(${o2.length}f) · <code>coda1</code>(${c1.length}f)`;
  }
}

function highlightPlayingStage(stage) {
  for (const el of document.querySelectorAll(".sym-block")) {
    el.classList.toggle("is-playing", stage !== null && el.dataset.stage === stage);
  }
}

function highlightHoverStage(stage) {
  for (const el of document.querySelectorAll(".sym-block")) {
    el.classList.toggle("is-hover-sync", stage !== null && el.dataset.stage === stage);
  }
}

function highlightFrameRow(idx) {
  const prev = document.querySelector("#frame-table-body tr.is-playing");
  if (prev) prev.classList.remove("is-playing");
  if (idx < 0) return;
  const row = document.querySelector(`#frame-table-body tr[data-idx="${idx}"]`);
  if (row) row.classList.add("is-playing");
}

function drawFormantCanvas(playNorm) {
  const canvas = $("formant-canvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const c = getThemeColors();

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const res = state.lastResult;
  if (!res || res.frames.length === 0) return;

  const padL = 46;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const maxHz = 3600;
  const frames = res.frames;
  const xOf = (i) => padL + (frames.length > 1 ? (i / (frames.length - 1)) * pw : pw / 2);
  const yOf = (hz) => padT + ph - (Math.min(maxHz, Math.max(0, hz)) / maxHz) * ph;

  // Stage background bands
  const fw = pw / Math.max(1, frames.length);
  for (let i = 0; i < frames.length; i++) {
    ctx.fillStyle = STAGE_COLORS[frames[i].stage] || "transparent";
    ctx.fillRect(padL + i * fw, padT, Math.ceil(fw + 0.5), ph);
  }

  // Horizontal grid lines
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 1;
  ctx.fillStyle = c.muted;
  ctx.font = "11px ui-monospace, Menlo, monospace";
  ctx.textAlign = "right";
  for (const hz of [0, 900, 1800, 2700, 3600]) {
    const y = yOf(hz);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(hz === 900 ? "900*" : String(hz), padL - 6, y + 4);
  }

  // Syllable boundary labels
  ctx.textAlign = "center";
  ctx.fillStyle = c.ink;
  ctx.font = "bold 12px system-ui, sans-serif";
  let lastSyl = -1;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f.stage !== "pause" && f.syllableIndex !== lastSyl) {
      lastSyl = f.syllableIndex;
      const x = padL + i * fw;
      ctx.strokeStyle = c.line;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + ph);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillText(f.syllableChar, Math.min(w - padR - 8, x + 12), h - 8);
    }
  }

  // Optional SAM-1982 Locus dashed overlay
  if ($("tg-overlay-sam").checked && state.lastSamOverlay) {
    const samF = state.lastSamOverlay;
    const drawOverlay = (key) => {
      ctx.strokeStyle = c.sam;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < samF.length; i++) {
        if (samF[i].stage === "pause") {
          started = false;
          continue;
        }
        const x = padL + (samF.length > 1 ? (i / (samF.length - 1)) * pw : pw / 2);
        const y = yOf(samF[i][key]);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    };
    drawOverlay("f1");
    drawOverlay("f2");
  }

  // Main F1, F2, F3 trajectories
  const drawTrack = (key, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < frames.length; i++) {
      if (frames[i].stage === "pause") {
        started = false;
        continue;
      }
      const x = xOf(i);
      const y = yOf(frames[i][key]);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  };
  drawTrack("f3", c.muted, 1.5);
  drawTrack("f2", c.sejong, 2.5);
  drawTrack("f1", c.ok, 2.5);

  // Optional aligned real-voice LPC formant overlay
  if ($("tg-real-overlay")?.checked && state.realComparison) {
    const mapped = state.realComparison.mappedRealFrames;
    const drawRealTrack = (key) => {
      ctx.strokeStyle = c.real;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < mapped.length && i < frames.length; i++) {
        const rf = mapped[i];
        if (!rf || !rf.voiced || rf[key] === null || frames[i].stage === "pause") {
          started = false;
          continue;
        }
        const x = xOf(i);
        const y = yOf(rf[key]);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      ctx.fillStyle = c.real;
      for (let i = 0; i < mapped.length && i < frames.length; i++) {
        const rf = mapped[i];
        if (!rf || !rf.voiced || rf[key] === null || frames[i].stage === "pause") continue;
        if (i % 2 === 0) {
          ctx.beginPath();
          ctx.arc(xOf(i), yOf(rf[key]), 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    drawRealTrack("f1");
    drawRealTrack("f2");
  }

  // Legend
  ctx.textAlign = "left";
  ctx.font = "bold 11px system-ui, sans-serif";
  let lx = padL + 8;
  ctx.fillStyle = c.ok; ctx.fillText("— F1", lx, padT + 12); lx += 42;
  ctx.fillStyle = c.sejong; ctx.fillText("— F2", lx, padT + 12); lx += 42;
  ctx.fillStyle = c.muted; ctx.fillText("— F3", lx, padT + 12); lx += 42;
  if ($("tg-overlay-sam").checked && state.lastSamOverlay) {
    ctx.fillStyle = c.sam;
    ctx.fillText("-- SAM-1982 로커스", lx, padT + 12);
    lx += 116;
  }
  if ($("tg-real-overlay")?.checked && state.realComparison) {
    ctx.fillStyle = c.real;
    ctx.fillText("● 실제 LPC", lx, padT + 12);
  }

  // Playhead
  if (playNorm >= 0 && playNorm <= 1) {
    const px = padL + playNorm * pw;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, padT + ph);
    ctx.stroke();
  }

  // Synchronized hover cursor
  const sHoverNorm = state.hoverSpec?.synthNormX ?? -1;
  if (sHoverNorm >= 0 && sHoverNorm <= 1) {
    const hx = padL + sHoverNorm * pw;
    ctx.strokeStyle = state.realAnalysis ? c.real : c.sam;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(hx, padT);
    ctx.lineTo(hx, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawWaveformCanvas(playNorm) {
  const canvas = $("waveform-canvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const c = getThemeColors();

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = c.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  const res = state.lastResult;
  if (!res || res.samplesF32.length === 0) return;

  const data = res.samplesF32;
  const step = data.length / w;
  ctx.strokeStyle = c.sejong;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let x = 0; x < w; x++) {
    const s0 = Math.floor(x * step);
    const s1 = Math.min(data.length, Math.max(s0 + 1, Math.floor((x + 1) * step)));
    let min = 1;
    let max = -1;
    for (let i = s0; i < s1; i++) {
      const v = data[i];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const y1 = h / 2 - max * (h * 0.44);
    const y2 = h / 2 - min * (h * 0.44);
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
  }
  ctx.stroke();

  if (playNorm >= 0 && playNorm <= 1) {
    const px = playNorm * w;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }

  if (state.hoverSpec && state.hoverSpec.synthNormX >= 0 && state.hoverSpec.synthNormX <= 1) {
    const hx = state.hoverSpec.synthNormX * w;
    ctx.strokeStyle = c.sam;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx, h);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawSpectrogramCanvas(playNorm) {
  const canvas = $("spectrogram-canvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const c = getThemeColors();

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const spec = state.lastSpectrogram;
  if (!spec || spec.frames === 0) return;

  const padL = 46;
  const padB = 22;
  const pw = w - padL;
  const ph = h - padB;

  const img = ctx.createImageData(pw, ph);
  const minDb = -58;
  const maxDb = -4;
  const rangeDb = maxDb - minDb;
  const isLight = matchMedia("(prefers-color-scheme: light)").matches;

  for (let x = 0; x < pw; x++) {
    const fIdx = Math.min(spec.frames - 1, Math.floor((x / pw) * spec.frames));
    const colBase = fIdx * spec.bins;
    for (let y = 0; y < ph; y++) {
      const bIdx = Math.min(spec.bins - 1, Math.floor(((ph - 1 - y) / ph) * spec.bins));
      const db = spec.dbData[colBase + bIdx];
      const norm = Math.max(0, Math.min(1, (db - minDb) / rangeDb));
      const pIdx = (y * pw + x) * 4;

      if (isLight) {
        // Kay Type B/65 grayscale ink on warm paper
        const v = Math.round(248 - norm * 230);
        img.data[pIdx] = v;
        img.data[pIdx + 1] = Math.round(v * 0.98);
        img.data[pIdx + 2] = Math.round(v * 0.95);
        img.data[pIdx + 3] = 255;
      } else {
        // Dark mode amber/slate sonagram heatmap
        const r = Math.round(14 + Math.pow(norm, 0.85) * 241);
        const g = Math.round(18 + Math.pow(norm, 1.35) * 175);
        const b = Math.round(32 + Math.pow(norm, 2.6) * 110);
        img.data[pIdx] = r;
        img.data[pIdx + 1] = g;
        img.data[pIdx + 2] = b;
        img.data[pIdx + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, padL, 0);

  // Frequency axis labels
  ctx.fillStyle = c.muted;
  ctx.font = "11px ui-monospace, Menlo, monospace";
  ctx.textAlign = "right";
  for (const hz of [0, 1000, 2000, 3000, 4000, 5000]) {
    if (hz > spec.maxFreqHz) continue;
    const y = ph - (hz / spec.maxFreqHz) * ph;
    ctx.fillText(String(hz), padL - 6, Math.max(11, Math.min(ph - 2, y + 4)));
  }

  // Time axis labels
  ctx.textAlign = "center";
  const ticks = 6;
  for (let i = 0; i <= ticks; i++) {
    const x = padL + (i / ticks) * pw;
    const t = ((i / ticks) * spec.durationSec).toFixed(2);
    ctx.fillText(`${t}s`, Math.min(w - 18, x), h - 6);
  }

  if (playNorm >= 0 && playNorm <= 1) {
    const px = padL + playNorm * pw;
    ctx.strokeStyle = c.sam;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, ph);
    ctx.stroke();
  }

  if (state.hoverSpec && state.hoverSpec.synthNormX >= 0 && state.hoverSpec.synthNormX <= 1) {
    const hx = padL + state.hoverSpec.synthNormX * pw;
    ctx.strokeStyle = c.sam;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx, ph);
    ctx.stroke();
    if (state.hoverSpec.source === "spectrogram" && state.hoverSpec.freqHz !== null) {
      const hy = ph - (state.hoverSpec.freqHz / spec.maxFreqHz) * ph;
      ctx.beginPath();
      ctx.moveTo(padL, hy);
      ctx.lineTo(w, hy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = c.sam;
      ctx.beginPath();
      ctx.arc(hx, hy, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.setLineDash([]);
    }
  }
}

function drawPlaneCanvas() {
  const canvas = $("plane-canvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const c = getThemeColors();

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const padL = 52;
  const padR = 20;
  const padT = 22;
  const padB = 34;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const f2Min = 600, f2Max = 3200;
  const f1Min = 100, f1Max = 950;
  const xOf = (f2) => padL + ((f2 - f2Min) / (f2Max - f2Min)) * pw;
  const yOf = (f1) => padT + ((f1Max - f1) / (f1Max - f1Min)) * ph;

  // Grid
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 1;
  ctx.fillStyle = c.muted;
  ctx.font = "11px ui-monospace, Menlo, monospace";
  ctx.textAlign = "center";
  for (const f2 of [600, 1000, 1400, 1800, 2200, 2600, 3000]) {
    const x = xOf(f2);
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + ph);
    ctx.stroke();
    ctx.fillText(String(f2), x, h - 14);
  }
  ctx.textAlign = "right";
  for (const f1 of [200, 400, 600, 800]) {
    const y = yOf(f1);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + pw, y);
    ctx.stroke();
    ctx.fillText(String(f1), padL - 8, y + 4);
  }
  ctx.textAlign = "center";
  ctx.fillStyle = c.muted;
  ctx.fillText("F2 (Hz)", padL + pw / 2, h - 2);

  // Reference lines: 900 Hz node & 164 Hz SAM closure floor
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = c.sejong;
  ctx.beginPath(); ctx.moveTo(padL, yOf(900)); ctx.lineTo(padL + pw, yOf(900)); ctx.stroke();
  ctx.strokeStyle = c.sam;
  ctx.beginPath(); ctx.moveTo(padL, yOf(164)); ctx.lineTo(padL + pw, yOf(164)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = "left"; ctx.fillStyle = c.sejong; ctx.fillText("900 Hz Node", padL + 6, yOf(900) - 4);
  ctx.textAlign = "right"; ctx.fillStyle = c.sam; ctx.fillText("SAM 164 Hz 폐쇄선", padL + pw - 6, yOf(164) - 4);

  // Han Tae-dong contrapuntal curve (with user overrides)
  ctx.strokeStyle = c.sejong;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  CONSONANT_GROUP_ORDER.forEach((gid, idx) => {
    const g = CONSONANT_GROUPS[gid];
    const ov = state.groupOverrides[gid];
    const x = xOf(ov?.f2 ?? g.hanCoords.f2);
    const y = yOf(ov?.f1 ?? g.hanCoords.f1);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Plot SAM locus points with concise labels
  const samLabels = {
    labial: "순(P/B)",
    glottal: "후(/H)",
    semidental: "반치(Z)",
    dental: "치(S)",
    velar: "아(K/G)",
    liquid: "반설(L)",
    alveolar: "설(T/D)",
  };
  ctx.font = "10px system-ui, sans-serif";
  for (const gid of CONSONANT_GROUP_ORDER) {
    const g = CONSONANT_GROUPS[gid];
    const sx = xOf(g.samLocus.f2);
    const sy = yOf(g.samLocus.f1);
    ctx.fillStyle = c.sam;
    ctx.fillRect(sx - 4, sy - 4, 8, 8);
    ctx.textAlign = gid === "velar" ? "right" : "center";
    const labelY = gid === "alveolar" ? sy + 15 : gid === "dental" ? sy - 8 : sy - 8;
    const labelX = gid === "velar" ? sx + 6 : sx;
    ctx.fillText(samLabels[gid] || g.nameKo, labelX, labelY);
    if (g.samLocusBack) {
      const bx = xOf(g.samLocusBack.f2);
      const by = yOf(g.samLocusBack.f1);
      ctx.strokeStyle = c.sam;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillRect(bx - 4, by - 4, 8, 8);
      ctx.textAlign = "center";
      ctx.fillText("아후(KX)", bx, by - 8);
    }
  }

  // Plot Han Tae-dong 7-group nodes
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  for (const gid of CONSONANT_GROUP_ORDER) {
    const g = CONSONANT_GROUPS[gid];
    const ov = state.groupOverrides[gid];
    const x = xOf(ov?.f2 ?? g.hanCoords.f2);
    const y = yOf(ov?.f1 ?? g.hanCoords.f1);
    ctx.fillStyle = c.sejong;
    ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.ink;
    ctx.fillText(`${g.nameKo}·${g.pseudoVowel}${g.unsolved ? "*" : ""}`, x + 8, y + 4);
  }

  // Active syllable CV -> V -> VC trajectory
  if (state.lastResult && state.lastResult.syllables.length > 0) {
    const syl = state.lastResult.syllables[state.selectedSylIdx] || state.lastResult.syllables[0];
    const pts = state.lastResult.frames.filter(
      (f) => f.syllableIndex === syl.index && (f.stage === "onset2" || f.stage === "nucleus" || f.stage === "coda1"),
    );
    if (pts.length > 1) {
      ctx.strokeStyle = c.ok;
      ctx.lineWidth = 3;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const x = xOf(p.f2);
        const y = yOf(p.f1);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      const drawMarker = (pt, label, dy) => {
        if (!pt) return;
        const mx = xOf(pt.f2);
        const my = yOf(pt.f1);
        ctx.fillStyle = c.ok;
        ctx.beginPath(); ctx.arc(mx, my, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = c.panel; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.font = "bold 10px ui-monospace, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = c.ok;
        ctx.fillText(label, mx, my + dy);
      };

      const startPt = pts[0];
      const endPt = pts[pts.length - 1];
      const nucPts = pts.filter((p) => p.stage === "nucleus");
      const midNuc = nucPts.length > 0 ? nucPts[Math.floor(nucPts.length / 2)] : null;
      const hasCoda = pts.some((p) => p.stage === "coda1");
      drawMarker(startPt, startPt.stage === "onset2" ? "CV" : "V", -9);
      if (midNuc && midNuc !== startPt && midNuc !== endPt) {
        drawMarker(midNuc, syl.vowel, 15);
      }
      if (hasCoda) {
        drawMarker(endPt, "VC", -9);
      }
    }

    // Aligned real-voice LPC F1-F2 trajectory for active syllable
    if ($("tg-real-overlay")?.checked && state.realComparison) {
      const mapped = state.realComparison.mappedRealFrames;
      const realPts = [];
      for (let i = 0; i < state.lastResult.frames.length; i++) {
        const f = state.lastResult.frames[i];
        const rf = mapped[i];
        if (
          f.syllableIndex === syl.index &&
          (f.stage === "onset2" || f.stage === "nucleus" || f.stage === "coda1") &&
          rf &&
          rf.voiced &&
          rf.f1 !== null &&
          rf.f2 !== null
        ) {
          realPts.push(rf);
        }
      }
      if (realPts.length > 1) {
        ctx.strokeStyle = c.real;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        realPts.forEach((p, idx) => {
          const x = xOf(p.f2);
          const y = yOf(p.f1);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.fillStyle = c.real;
        ctx.beginPath();
        ctx.arc(xOf(realPts[0].f2), yOf(realPts[0].f1), 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Highlight hovered real-voice point synced from Section 4
    if (state.hoverSyncFrameIdx >= 0 && state.realComparison) {
      const rf = state.realComparison.mappedRealFrames[state.hoverSyncFrameIdx];
      if (rf && rf.voiced && rf.f1 !== null && rf.f2 !== null) {
        const hx = xOf(rf.f2);
        const hy = yOf(rf.f1);
        ctx.fillStyle = c.real;
        ctx.beginPath(); ctx.arc(hx, hy, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = c.panel; ctx.lineWidth = 2; ctx.stroke();
      }
    }
  }
}

function renderGroupTable() {
  const tbody = $("group-table-body");
  tbody.innerHTML = "";
  for (const gid of CONSONANT_GROUP_ORDER) {
    const g = CONSONANT_GROUPS[gid];
    const ov = state.groupOverrides[gid];
    const f1 = ov?.f1 ?? g.hanCoords.f1;
    const f2 = ov?.f2 ?? g.hanCoords.f2;
    const sample = GROUP_AUDITION_SAMPLES[gid] || "아";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <th scope="row">${g.nameKo} (${g.fiveTone})<br><small style="color:var(--muted)">${g.displayJamo}</small></th>
      <td><strong>${g.pseudoVowelLabel}</strong></td>
      <td><input type="number" min="120" max="950" step="10" value="${f1}" data-gid="${gid}" data-axis="f1" aria-label="${g.nameKo} F1 Hz"></td>
      <td><input type="number" min="600" max="3200" step="10" value="${f2}" data-gid="${gid}" data-axis="f2" aria-label="${g.nameKo} F2 Hz"></td>
      <td><code id="byte-${gid}">(${hzToSamByte(f1)}, ${hzToSamByte(f2)})</code></td>
      <td class="audition-cell"><button type="button" class="btn btn-sm group-play-btn" data-sample="${sample}" title="${g.nameKo} 대표 음절 '${sample}' 청취" aria-label="${g.nameKo} ${sample} 재생">▶ ${sample}</button></td>
    `;
    tbody.appendChild(tr);
  }

  for (const input of tbody.querySelectorAll('input[type="number"]')) {
    input.addEventListener("change", (e) => {
      const el = e.currentTarget;
      const gid = el.dataset.gid;
      const axis = el.dataset.axis;
      const val = Number(el.value);
      if (!Number.isFinite(val)) return;
      state.groupOverrides[gid] = state.groupOverrides[gid] || {};
      state.groupOverrides[gid][axis] = val;
      const g = CONSONANT_GROUPS[gid];
      const f1 = state.groupOverrides[gid].f1 ?? g.hanCoords.f1;
      const f2 = state.groupOverrides[gid].f2 ?? g.hanCoords.f2;
      $(`byte-${gid}`).textContent = `(${hzToSamByte(f1)}, ${hzToSamByte(f2)})`;
      synthesizeAndRender(undefined, false);
    });
  }

  for (const btn of tbody.querySelectorAll(".group-play-btn")) {
    btn.addEventListener("click", (e) => {
      const sample = e.currentTarget.dataset.sample;
      state.selectedSylIdx = 0;
      synthesizeAndRender(sample, true);
    });
  }
}

function renderMatrixPad() {
  const head = $("matrix-head");
  const body = $("matrix-body");
  const mode = $("sel-pad-mode").value;
  const phon = $("sel-pad-phon").value;

  head.innerHTML = "";
  const hr = document.createElement("tr");
  hr.innerHTML = `<th scope="col">자음군 \\ 기본모음</th>`;
  for (const v of BASIC_7_VOWELS) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = v;
    hr.appendChild(th);
  }
  head.appendChild(hr);

  body.innerHTML = "";
  for (const gid of CONSONANT_GROUP_ORDER) {
    const g = CONSONANT_GROUPS[gid];
    const [onset, coda] = PAD_CONSONANTS[gid][phon];
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.innerHTML = `${g.nameKo} <small style="color:var(--muted)">(${g.pseudoVowel}${g.unsolved ? "*" : ""})</small>`;
    tr.appendChild(th);

    for (const v of BASIC_7_VOWELS) {
      const td = document.createElement("td");
      const btn = document.createElement("button");
      btn.type = "button";
      const label = mode === "cvc" ? composeHangul(onset, v, coda) : composeHangul(onset, v, null);
      btn.textContent = label;
      btn.className = "pad-btn" + (v === g.pseudoVowel ? " is-diag" : "");
      btn.addEventListener("click", () => {
        state.selectedSylIdx = 0;
        synthesizeAndRender(label, true);
      });
      td.appendChild(btn);
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

function renderFrameTable(frames) {
  $("frame-count").textContent = String(frames.length);
  const tbody = $("frame-table-body");
  const frag = document.createDocumentFragment();
  for (const f of frames) {
    const tr = document.createElement("tr");
    tr.dataset.idx = String(f.frameIndex);
    const gName = f.group ? CONSONANT_GROUPS[f.group].nameKo : "—";
    tr.innerHTML = `
      <td>${f.frameIndex}</td>
      <td>${f.timeMs}</td>
      <td>${f.syllableChar || "—"}</td>
      <td>${f.stage}</td>
      <td>${f.jamo || "—"}</td>
      <td>${gName}</td>
      <td>${f.pseudoVowel || "—"}</td>
      <td>${f.f0.toFixed(0)}</td>
      <td>${Math.round(f.f1)}</td>
      <td>${Math.round(f.f2)}</td>
      <td>${Math.round(f.f3)}</td>
      <td><code>${f.samF1},${f.samF2},${f.samF3}</code></td>
      <td>${f.av.toFixed(2)}/${f.ah.toFixed(2)}/${f.af.toFixed(2)}</td>
    `;
    frag.appendChild(tr);
  }
  tbody.innerHTML = "";
  tbody.appendChild(frag);
}

function downloadWav() {
  const res = state.lastResult;
  if (!res) return;
  const buf =
    res.options.engine === "sam82" && res.samplesU8
      ? encodeWavU8(res.samplesU8, res.sampleRate)
      : encodeWavI16(res.samplesF32, res.sampleRate);
  const blob = new Blob([buf], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ko-sam_${res.options.engine}_${res.options.theory}.wav`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function initPresetsAndExamples() {
  const vWrap = $("voice-presets");
  VOICE_PRESETS.forEach((p, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.textContent = p.label;
    btn.setAttribute("aria-pressed", idx === 0 ? "true" : "false");
    btn.addEventListener("click", () => {
      for (const b of vWrap.querySelectorAll(".chip")) b.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-pressed", "true");
      applyPresetToControls(p.options);
      synthesizeAndRender(undefined, true);
    });
    vWrap.appendChild(btn);
  });

  const eWrap = $("example-chips");
  for (const ex of EXAMPLE_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.textContent = ex.label;
    btn.addEventListener("click", () => {
      state.selectedSylIdx = 0;
      synthesizeAndRender(ex.text, true);
    });
    eWrap.appendChild(btn);
  }
}

function syncPhonologyUI() {
  const on = $("tg-phonology").checked;
  const top = $("tg-phonology-top");
  if (top) top.checked = on;
  const st = $("phon-toggle-state");
  if (st) st.textContent = on ? "ON" : "OFF";
  const lbl = $("surface-mode-label");
  if (lbl) {
    lbl.textContent = on
      ? "표면 발음 (음운변동 적용 결과)"
      : "표면 발음 (문자 그대로 · 음운변동 OFF)";
  }
}

function playPhonologyContrast() {
  const text = $("ko-input").value.trim();
  if (!text) return;
  const baseOpts = getOptions();
  const rawRes = synthesizeKorean(text, { ...baseOpts, applyPhonology: false });
  const phonRes = synthesizeKorean(text, { ...baseOpts, applyPhonology: true });
  const sr = rawRes.sampleRate;
  const gap = Math.round(sr * 0.26);
  const combined = new Float32Array(rawRes.samplesF32.length + gap + phonRes.samplesF32.length);
  combined.set(rawRes.samplesF32, 0);
  combined.set(phonRes.samplesF32, rawRes.samplesF32.length + gap);

  const rawSurface = rawRes.syllables.map((s) => s.surfaceChar).join("");
  const phonSurface = phonRes.syllables.map((s) => s.surfaceChar).join("");
  setStatus(`비교 재생: [문자] ${rawSurface} → [음운변동] ${phonSurface}`);
  playSingleBuffer(combined, sr, () => {
    setStatus(`비교 완료: [문자] ${rawSurface} → [음운변동] ${phonSurface}`);
  });
}

function bindEvents() {
  $("synth-form").addEventListener("submit", (e) => {
    e.preventDefault();
    synthesizeAndRender(undefined, true);
  });

  // Korean IME-safe Enter-to-speak (Modern Web Guidance)
  $("ko-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      $("synth-form").requestSubmit();
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      $("synth-form").requestSubmit();
    }
  });

  $("stop-btn").addEventListener("click", stopPlayback);
  $("ab-btn").addEventListener("click", playABContrast);
  $("scale-7-btn").addEventListener("click", () => {
    const r = document.querySelector('input[name="theory"][value="han-pure-900"]');
    if (r) r.checked = true;
    state.selectedSylIdx = 0;
    synthesizeAndRender("아 ㆍ 오 어 으 우 이", true);
    setStatus("900 Hz 7음계 순수 역대위 청취 (ㅏ·ㆍ·ㅗ·ㅓ·ㅡ·ㅜ·ㅣ)");
  });
  $("unsolved-ab-btn").addEventListener("click", () => {
    $("ko-input").value = "ㅿㅏ ㅿㅗ 라 알 랄";
    state.selectedSylIdx = 0;
    playABContrast();
    setStatus("未解明(ㅿ·ㄹ) A/B 대조: [A] 한태동 속모음 → [B] SAM 1982 로커스");
  });
  $("dl-wav-btn").addEventListener("click", downloadWav);

  for (const id of ["sl-frame", "sl-f0", "sl-cv", "sl-vc", "sl-weight", "sl-mouth", "sl-throat"]) {
    $(id).addEventListener("input", () => {
      syncSliderLabels();
      synthesizeAndRender(undefined, false);
    });
  }

  for (const id of ["tg-sym", "tg-zero", "tg-sing"]) {
    $(id).addEventListener("change", () => {
      syncSliderLabels();
      synthesizeAndRender(undefined, false);
    });
  }

  $("tg-phonology").addEventListener("change", () => {
    syncPhonologyUI();
    synthesizeAndRender(undefined, false);
    setStatus(
      $("tg-phonology").checked
        ? "표준 발음법 음운변동 ON"
        : "음운변동 OFF — 입력된 문자 그대로 합성",
    );
  });

  $("tg-phonology-top")?.addEventListener("change", () => {
    $("tg-phonology").checked = $("tg-phonology-top").checked;
    syncPhonologyUI();
    synthesizeAndRender(undefined, false);
    setStatus(
      $("tg-phonology").checked
        ? "표준 발음법 음운변동 ON"
        : "음운변동 OFF — 입력된 문자 그대로 합성",
    );
  });

  $("phonology-ab-btn")?.addEventListener("click", playPhonologyContrast);
  syncPhonologyUI();

  $("tg-overlay-sam").addEventListener("change", () => drawFormantCanvas(-1));

  for (const r of document.querySelectorAll('input[name="engine"], input[name="theory"]')) {
    r.addEventListener("change", () => synthesizeAndRender(undefined, false));
  }

  $("reset-groups-btn").addEventListener("click", () => {
    state.groupOverrides = {};
    renderGroupTable();
    synthesizeAndRender(undefined, false);
    setStatus("7대 자음군 좌표를 원저 그림 82 기본값으로 초기화했습니다.");
  });

  $("sel-pad-mode").addEventListener("change", renderMatrixPad);
  $("sel-pad-phon").addEventListener("change", renderMatrixPad);

  // Re-render canvases if OS light/dark theme flips
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    drawFormantCanvas(-1);
    drawWaveformCanvas(-1);
    drawSpectrogramCanvas(-1);
    drawPlaneCanvas();
    if (state.realAnalysis) {
      drawRealWaveformCanvas(-1);
      drawRealSpectrogramCanvas(-1);
    }
  });

  bindSpecInspector();
  initHelpBalloons();
  initRealVoiceControls();
}

function initHelpBalloons() {
  // Sync aria-expanded from popover toggle events (capture phase: toggle does not bubble)
  document.addEventListener(
    "toggle",
    (e) => {
      const pop = e.target;
      if (!(pop instanceof HTMLElement) || !pop.hasAttribute("popover") || !pop.id) return;
      const isOpen = pop.matches(":popover-open");
      for (const btn of document.querySelectorAll(`[popovertarget="${CSS.escape(pop.id)}"]`)) {
        btn.setAttribute("aria-expanded", String(isOpen));
      }
    },
    true,
  );

  // Desktop hover-to-preview with grace period (WCAG 1.4.13 hoverable & dismissible)
  for (const btn of document.querySelectorAll(".help-pill[popovertarget]")) {
    const popId = btn.getAttribute("popovertarget");
    const pop = popId ? document.getElementById(popId) : null;
    if (!pop || typeof pop.showPopover !== "function") continue;

    let closeTimer = 0;
    const cancelClose = () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = 0;
      }
    };
    const scheduleClose = () => {
      cancelClose();
      closeTimer = window.setTimeout(() => {
        try {
          if (pop.matches(":popover-open")) pop.hidePopover();
        } catch {
          // ignore
        }
      }, 180);
    };

    btn.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse") return;
      cancelClose();
      try {
        if (!pop.matches(":popover-open")) pop.showPopover();
      } catch {
        // ignore
      }
    });
    btn.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;
      scheduleClose();
    });
    pop.addEventListener("pointerenter", cancelClose);
    pop.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;
      scheduleClose();
    });
  }
}

const STAGE_LABELS_KO = {
  onset1: "초성 제1부",
  onset2: "초성 제2부 (속모음)",
  nucleus: "중성 모음핵",
  coda1: "종성 제1부 (공동모음)",
  coda2: "종성 제2부",
  pause: "휴지 (무음)",
};

function describeSpecPoint(normX, freqHz, source) {
  const res = state.lastResult;
  const spec = state.lastSpectrogram;
  if (!res || res.frames.length === 0) return null;

  const totalMs = res.durationSec * 1000;
  const timeMs = Math.max(0, Math.min(totalMs, normX * totalMs));
  const frame =
    res.frames.find((f) => timeMs >= f.timeMs && timeMs < f.timeMs + f.durationMs) ||
    res.frames[res.frames.length - 1];

  const stageLabel = STAGE_LABELS_KO[frame.stage] || frame.stage;
  const gSpec = frame.group ? CONSONANT_GROUPS[frame.group] : null;
  const pvText = frame.pseudoVowel ? `〈${frame.pseudoVowel}〉` : "";

  let readout = `${Math.round(timeMs)} ms`;
  let dbText = "";
  if (source === "spectrogram" && spec && spec.frames > 0 && freqHz !== null) {
    readout += ` · ${Math.round(freqHz)} Hz`;
    const fIdx = Math.min(spec.frames - 1, Math.max(0, Math.floor(normX * spec.frames)));
    const bIdx = Math.min(spec.bins - 1, Math.max(0, Math.floor((freqHz / spec.maxFreqHz) * spec.bins)));
    const db = spec.dbData[fIdx * spec.bins + bIdx];
    dbText = ` (${db.toFixed(0)} dB)`;
  }

  let title = frame.stage === "pause" ? "휴지 구간" : `${frame.syllableChar} · ${stageLabel}`;
  let body = "";
  let sub = "";

  if (frame.stage === "pause") {
    body = "음절 또는 문장 사이의 무음 휴지 구간입니다. 파형이 0선에 평평하고 소나그램이 비어 있습니다.";
  } else if (frame.stage === "onset1") {
    if (frame.av < 0.05 && frame.af < 0.05 && frame.ah < 0.05) {
      body = `파열음 <strong>${frame.jamo}</strong>의 폐쇄 구간입니다. 입술이나 혀가 공기를 막아 잠시 무음(하얀 빈틈)으로 보입니다.`;
    } else if (frame.jamo === "ㅿ") {
      body = `반치음 <strong>ㅿ</strong>의 유성 마찰음입니다. 아래쪽 유성 띠와 위쪽(3–5 kHz) 마찰 띠가 동시에 나타납니다.`;
    } else if (frame.jamo === "ㄹ") {
      body = `초성 <strong>ㄹ</strong> 탄설음 구간입니다. 혀끝이 10 ms 동안 살짝 닿았다 떨어지는 짧은 틈이 보입니다.`;
    } else if (frame.nasalMix > 0.2) {
      body = `초성 비음 <strong>${frame.jamo}</strong>입니다. 아래 ~270 Hz에 진한 비강 머머 띠가, 위쪽에는 반공진으로 옅어진 빈 공간이 보입니다.`;
    } else if (frame.af > 0.15) {
      const band = frame.fric1Hz < 1300 ? "저주파(~900 Hz)" : frame.fric1Hz < 2900 ? "중주파(~1.8–2.7 kHz)" : "고주파(3.5–5 kHz)";
      body = `<strong>${frame.jamo}</strong>의 파열 버스트/마찰 막대입니다. ${band}에 세로로 진한 소음 에너지가 퍼집니다.`;
    } else {
      body = `<strong>${frame.jamo}</strong>의 기식(VOT) 구간입니다. 성대가 울리기 직전 흩어진 숨소리 소음이 보입니다.`;
    }
    sub = `${gSpec ? `${gSpec.nameKo} · ` : ""}F1 ${Math.round(frame.f1)} / F2 ${Math.round(frame.f2)} / F3 ${Math.round(frame.f3)} Hz${dbText}`;
  } else if (frame.stage === "onset2") {
    body = `${gSpec ? gSpec.nameKo : ""} 속모음 <strong>${pvText}</strong>에서 중성으로 <strong>발산 전이(CV)</strong>하는 구간입니다. 모음 왼쪽에서 휘어 올라가거나 내려오는 띠가 종성 제1부와 거울 역대칭을 이룹니다.`;
    sub = `현재 ${Math.round(frame.f1)} / ${Math.round(frame.f2)} / ${Math.round(frame.f3)} Hz${dbText}`;
  } else if (frame.stage === "nucleus") {
    let nearFormant = "성대 공명 / 배경 대역";
    if (freqHz !== null && source === "spectrogram") {
      const d1 = Math.abs(freqHz - frame.f1);
      const d2 = Math.abs(freqHz - frame.f2);
      const d3 = Math.abs(freqHz - frame.f3);
      if (d1 < 220) nearFormant = `제1포먼트(F1 ≈ ${Math.round(frame.f1)} Hz, 턱 벌림) 띠`;
      else if (d2 < 260) nearFormant = `제2포먼트(F2 ≈ ${Math.round(frame.f2)} Hz, 혀 앞뒤) 띠`;
      else if (d3 < 300) nearFormant = `제3포먼트(F3 ≈ ${Math.round(frame.f3)} Hz, 음색·원순) 띠`;
    }
    body = source === "spectrogram"
      ? `모음핵 <strong>${frame.jamo}</strong>의 정상 공명 구간입니다. 커서 위치: <strong>${nearFormant}</strong>. 촘촘한 세로 줄무늬는 성대 피치(F0) 맥동입니다.`
      : `모음핵 <strong>${frame.jamo}</strong>의 방추형 파형입니다. 진폭이 가장 크고 규칙적인 성대 진동이 이어집니다.`;
    sub = `F0 ${frame.f0.toFixed(0)} Hz · F1 ${Math.round(frame.f1)} / F2 ${Math.round(frame.f2)} / F3 ${Math.round(frame.f3)} Hz${dbText}`;
  } else if (frame.stage === "coda1") {
    body = `중성에서 ${gSpec ? gSpec.nameKo : ""} 공동모음 <strong>${pvText}</strong>으로 <strong>수렴 전이(VC)</strong>하는 구간입니다. 초성 제2부(CV)를 좌우로 뒤집은 역대칭 꼬리가 보입니다.`;
    sub = `현재 ${Math.round(frame.f1)} / ${Math.round(frame.f2)} / ${Math.round(frame.f3)} Hz${dbText}`;
  } else if (frame.stage === "coda2") {
    if (frame.nasalMix > 0.5) {
      body = `종성 비음 <strong>${frame.jamo}</strong> 머머입니다. 저주파(~270 Hz)가 유지되고 중간 대역이 반공진으로 하얗게 비어 보입니다.`;
    } else if (frame.jamo === "ㄹ") {
      body = `종성 설측음 <strong>ㄹ</strong>입니다. 유성 공명이 이어지며 2,150 Hz 부근에 설측 반공진 노치가 나타납니다.`;
    } else {
      body = `한국어 종성 불파 폐쇄음 <strong>${frame.jamo}</strong> 마감입니다. 파열 없이 입안이 닫히며 소리가 뚝 끊깁니다.`;
    }
    sub = `${gSpec ? `${gSpec.nameKo} · ` : ""}F1 ${Math.round(frame.f1)} / F2 ${Math.round(frame.f2)} Hz${dbText}`;
  }

  return { title, readout, body, sub };
}

function bindSpecInspector() {
  const stage = $("spec-stage");
  const waveCanvas = $("waveform-canvas");
  const specCanvas = $("spectrogram-canvas");
  const realWaveCanvas = $("real-waveform-canvas");
  const realSpecCanvas = $("real-spectrogram-canvas");
  const formantCanvas = $("formant-canvas");
  const balloon = $("spec-hover-balloon");
  if (!stage || !waveCanvas || !specCanvas || !balloon) return;

  const redrawAll = () => {
    const rawNorm =
      state.activeSources.length > 0 && state.audioCtx && state.playDurationSec > 0
        ? (state.audioCtx.currentTime - state.playStartCtxTime) / state.playDurationSec
        : -1;
    const playSynth =
      rawNorm >= 0 && state.playSource === "real" && state.realAnalysis
        ? Math.max(0, findSynthFrameForRealNorm(rawNorm) / Math.max(1, (state.lastResult?.frames.length ?? 1) - 1))
        : rawNorm;
    const playReal =
      rawNorm >= 0 && state.playSource !== "real" && state.realAnalysis
        ? findRealNormForSynthFrame(Math.floor(rawNorm * (state.lastResult?.frames.length ?? 1)))
        : rawNorm;
    drawFormantCanvas(playSynth);
    drawWaveformCanvas(playSynth);
    drawSpectrogramCanvas(playSynth);
    drawPlaneCanvas();
    if (state.realAnalysis) {
      drawRealWaveformCanvas(playReal);
      drawRealSpectrogramCanvas(playReal);
    }
  };

  const syncSection3 = (sIdx, rf) => {
    const res = state.lastResult;
    if (!res || sIdx < 0 || sIdx >= res.frames.length) return;
    state.hoverSyncFrameIdx = sIdx;
    const sf = res.frames[sIdx];
    if (sf.stage !== "pause" && sf.syllableIndex !== state.selectedSylIdx) {
      state.selectedSylIdx = sf.syllableIndex;
      renderFiveStageDiagram();
      renderSyllableChips();
    }
    highlightHoverStage(sf.stage !== "pause" ? sf.stage : null);
    highlightFrameRow(sIdx);
    if (rf && sf.stage !== "pause") {
      const m = classifyFormantsNearest(rf.f1, rf.f2, rf.f3, state.hoverSpec?.freqHz ?? null, rf.voiced, rf.rmsDb);
      const vTxt = m.closestVowels[0] ? `≈${m.closestVowels[0].vowel}` : "—";
      const gTxt = m.closestHanGroup ? `≈${m.closestHanGroup.nameKo}〈${m.closestHanGroup.pseudoVowel}〉` : "—";
      const rfTxt = rf.voiced && rf.f1 !== null && rf.f2 !== null
        ? `실측 ${Math.round(rf.f1)}/${Math.round(rf.f2)} Hz (${vTxt} · ${gTxt})`
        : `실측 무성/폐쇄 (${rf.rmsDb.toFixed(0)} dB)`;
      $("sym-compare-note").innerHTML =
        `<strong>5단계 실시간 Sync [${sf.syllableChar} · ${STAGE_LABELS_KO[sf.stage] || sf.stage}]:</strong> 합성 <code>${Math.round(sf.f1)}/${Math.round(sf.f2)} Hz</code> ↔ <span style="color:var(--real);font-weight:700">${rfTxt}</span>`;
    }
  };

  const showAt = (canvas, source, clientX, clientY) => {
    const res = state.lastResult;
    const isReal = source === "real-waveform" || source === "real-spectrogram";
    const spec = isReal ? state.realAnalysis?.spectrogram : state.lastSpectrogram;
    if (!res || res.frames.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    const xRatio = (clientX - rect.left) / rect.width;
    const yRatio = (clientY - rect.top) / rect.height;

    let normX = xRatio;
    let freqHz = null;
    if (source === "spectrogram" || source === "real-spectrogram") {
      const padLFrac = 46 / canvas.width;
      const phFrac = (canvas.height - 22) / canvas.height;
      normX = (xRatio - padLFrac) / (1 - padLFrac);
      if (normX < 0 || normX > 1 || yRatio < 0 || yRatio > phFrac) {
        hide();
        return;
      }
      const maxHz = spec ? spec.maxFreqHz : 5000;
      freqHz = (1 - yRatio / phFrac) * maxHz;
    } else if (source === "formant") {
      const padLFrac = 46 / canvas.width;
      const padRFrac = 14 / canvas.width;
      normX = Math.max(0, Math.min(1, (xRatio - padLFrac) / (1 - padLFrac - padRFrac)));
    } else {
      normX = Math.max(0, Math.min(1, xRatio));
    }

    let sIdx;
    let synthNormX = normX;
    let realNormX = normX;
    if (isReal && state.realAnalysis) {
      sIdx = findSynthFrameForRealNorm(normX);
      synthNormX = res.frames.length > 1 ? Math.max(0, sIdx / (res.frames.length - 1)) : 0;
    } else {
      sIdx = Math.min(res.frames.length - 1, Math.max(0, Math.floor(normX * res.frames.length)));
      if (state.realAnalysis) realNormX = findRealNormForSynthFrame(sIdx);
    }

    state.hoverSpec = { normX, synthNormX, realNormX, freqHz, source };
    const rf =
      isReal && state.realAnalysis
        ? state.realAnalysis.frames[
            Math.min(state.realAnalysis.frames.length - 1, Math.max(0, Math.floor(normX * state.realAnalysis.frames.length)))
          ]
        : state.realComparison?.mappedRealFrames?.[sIdx] ?? null;

    syncSection3(sIdx, rf);

    if (source !== "formant") {
      const info =
        isReal && state.realAnalysis
          ? describeRealSpecPoint(normX, freqHz, source, sIdx)
          : describeSpecPoint(normX, freqHz, source);
      if (info) {
        balloon.innerHTML =
          `<div class="hb-head"><span class="hb-title">${info.title}</span><span class="hb-readout">${info.readout}</span></div>` +
          (info.chipsHtml || "") +
          `<p class="hb-body">${info.body}</p>` +
          (info.sub ? `<p class="hb-sub">${info.sub}</p>` : "");
        balloon.hidden = false;

        const stageRect = stage.getBoundingClientRect();
        const bw = balloon.offsetWidth || 320;
        const bh = balloon.offsetHeight || 110;
        const anchorX = clientX - stageRect.left;
        const anchorY = clientY - stageRect.top;

        const left = Math.max(8, Math.min(stageRect.width - bw - 8, anchorX - bw / 2));
        const placeAbove = anchorY > bh + 18;
        const top = placeAbove ? anchorY - bh - 14 : Math.min(stageRect.height - bh - 8, anchorY + 18);
        const arrowLeft = Math.max(18, Math.min(bw - 18, anchorX - left));

        balloon.style.left = `${left}px`;
        balloon.style.top = `${top}px`;
        balloon.style.setProperty("--arrow-left", `${arrowLeft}px`);
        balloon.classList.toggle("above", placeAbove);
        balloon.classList.toggle("below", !placeAbove);
      }
    }

    redrawAll();
  };

  const hide = () => {
    if (!state.hoverSpec && state.hoverSyncFrameIdx === -1) return;
    state.hoverSpec = null;
    state.hoverSyncFrameIdx = -1;
    balloon.hidden = true;
    highlightHoverStage(null);
    highlightFrameRow(-1);
    renderFiveStageDiagram();
    redrawAll();
  };

  const targets = [
    [waveCanvas, "waveform"],
    [specCanvas, "spectrogram"],
  ];
  if (realWaveCanvas) targets.push([realWaveCanvas, "real-waveform"]);
  if (realSpecCanvas) targets.push([realSpecCanvas, "real-spectrogram"]);
  if (formantCanvas) targets.push([formantCanvas, "formant"]);

  for (const [canvas, source] of targets) {
    canvas.addEventListener("pointermove", (e) => showAt(canvas, source, e.clientX, e.clientY));
    canvas.addEventListener("pointerdown", (e) => showAt(canvas, source, e.clientX, e.clientY));
    canvas.addEventListener("pointerleave", hide);
  }
}

function describeRealSpecPoint(normX, freqHz, source, syncedSynthIdx = -1) {
  const real = state.realAnalysis;
  const res = state.lastResult;
  if (!real || real.frames.length === 0) return null;

  const totalMs = real.durationSec * 1000;
  const timeMs = Math.max(0, Math.min(totalMs, normX * totalMs));
  const rIdx = Math.min(real.frames.length - 1, Math.max(0, Math.floor(timeMs / real.frameMs)));
  const rf = real.frames[rIdx];

  let readout = `${Math.round(timeMs)} ms`;
  let dbText = "";
  if (source === "real-spectrogram" && real.spectrogram.frames > 0 && freqHz !== null) {
    readout += ` · ${Math.round(freqHz)} Hz`;
    const fIdx = Math.min(real.spectrogram.frames - 1, Math.max(0, Math.floor(normX * real.spectrogram.frames)));
    const bIdx = Math.min(real.spectrogram.bins - 1, Math.max(0, Math.floor((freqHz / real.spectrogram.maxFreqHz) * real.spectrogram.bins)));
    const db = real.spectrogram.dbData[fIdx * real.spectrogram.bins + bIdx];
    dbText = ` (${db.toFixed(0)} dB)`;
  }

  // Nearest Korean vowel, 7-group Han Tae-dong pseudo-vowel, SAM locus, and cursor band
  const match = classifyFormantsNearest(rf.f1, rf.f2, rf.f3, freqHz, rf.voiced, rf.rmsDb);
  const chips = [];
  if (match.closestVowels.length > 0) {
    const v0 = match.closestVowels[0];
    chips.push(`<span class="hb-chip hb-chip-vowel">모음 ≈ ${v0.vowel} (${v0.f1}/${v0.f2})</span>`);
  }
  if (match.closestHanGroup) {
    const hg = match.closestHanGroup;
    chips.push(`<span class="hb-chip hb-chip-han">한태동 ≈ ${hg.nameKo}〈${hg.pseudoVowel}〉</span>`);
  }
  if (match.closestSamGroup) {
    const sg = match.closestSamGroup;
    chips.push(`<span class="hb-chip hb-chip-sam">SAM ≈ ${sg.nameKo} (${sg.f2}Hz)</span>`);
  }
  if (match.cursorBandMatch) {
    chips.push(`<span class="hb-chip hb-chip-real">${match.cursorBandMatch.label}</span>`);
  }
  const chipsHtml = chips.length > 0 ? `<div class="hb-chips">${chips.join("")}</div>` : "";

  let syncText = "";
  const sIdx = syncedSynthIdx >= 0 ? syncedSynthIdx : findSynthFrameForRealNorm(normX);
  if (res && sIdx >= 0 && sIdx < res.frames.length) {
    const sf = res.frames[sIdx];
    if (sf && sf.stage !== "pause") {
      const df2 = rf.voiced && rf.f2 !== null ? rf.f2 - sf.f2 : null;
      syncText = ` · 5단계: <strong>${sf.syllableChar} (${STAGE_LABELS_KO[sf.stage] || sf.stage})</strong>${df2 !== null ? ` · ΔF2 ${df2 >= 0 ? "+" : ""}${Math.round(df2)} Hz` : ""}`;
    }
  }

  let body = "";
  if (rf.voiced) {
    const vAlt = match.closestVowels.length > 1 ? ` (차선 ${match.closestVowels[1].vowel})` : "";
    const bandNote = match.cursorBandMatch ? ` · ${match.cursorBandMatch.detail}` : "";
    body = `유성음 · YIN <code>${rf.f0 ? Math.round(rf.f0) : "—"} Hz</code> · LPC <code>F1 ${rf.f1 ? Math.round(rf.f1) : "—"} / F2 ${rf.f2 ? Math.round(rf.f2) : "—"} / F3 ${rf.f3 ? Math.round(rf.f3) : "—"} Hz</code>${vAlt}${bandNote}${syncText}`;
  } else {
    const bandNote = match.cursorBandMatch
      ? `<strong>${match.cursorBandMatch.label}</strong> (${match.cursorBandMatch.detail})`
      : "파열 버스트·마찰음 또는 입술 폐쇄 구간";
    body = `무성/폐쇄 · ${bandNote}${syncText}`;
  }

  return {
    title: `실제 음성 (${state.realLabel || "녹음"})`,
    readout,
    chipsHtml,
    body,
    sub: `화자: ${real.speaker} · 에너지 ${rf.rmsDb.toFixed(0)} dB${dbText}`,
  };
}

function setRealStatus(msg) {
  const el = $("real-status");
  if (el) el.textContent = msg;
}

function decodeToMonoFloat32(audioBuffer) {
  const len = audioBuffer.length;
  const chCount = audioBuffer.numberOfChannels;
  if (chCount === 1) return new Float32Array(audioBuffer.getChannelData(0));
  const mono = new Float32Array(len);
  for (let ch = 0; ch < chCount; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < len; i++) mono[i] += data[i];
  }
  const inv = 1 / chCount;
  for (let i = 0; i < len; i++) mono[i] *= inv;
  return mono;
}

function resampleSimple(samples, inRate, outRate) {
  if (inRate === outRate || samples.length === 0) return samples;
  const ratio = inRate / outRate;
  const outLen = Math.max(1, Math.round(samples.length * (outRate / inRate)));
  const out = new Float32Array(outLen);
  const last = samples.length - 1;
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    out[i] = idx >= last ? samples[last] : samples[idx] + (samples[idx + 1] - samples[idx]) * frac;
  }
  return out;
}

function runRealAnalysis() {
  if (!state.realRawSamples || state.realRawRate <= 0) return;
  const speaker = $("sel-speaker").value;
  const trimSilence = $("tg-real-trim").checked;
  const frameMs = Number($("sl-frame").value) || 10;

  state.realAnalysis = analyzeRealAudio(state.realRawSamples, state.realRawRate, {
    speaker,
    trimSilence,
    frameMs,
  });

  $("real-spec-wrap").hidden = false;
  $("play-real-btn").disabled = false;
  $("play-3way-btn").disabled = false;
  $("dl-real-wav-btn").disabled = state.realAnalysis.samplesF32.length === 0;
  $("clear-real-btn").disabled = false;
  $("add-locus-pt-btn").disabled = false;
  $("real-badge").textContent = `${state.realLabel} (${state.realAnalysis.durationSec.toFixed(2)}s)`;
  $("real-spec-meta").textContent =
    `${state.realLabel} · ${state.realAnalysis.durationSec.toFixed(2)}s (원본 ${state.realAnalysis.rawDurationSec.toFixed(2)}s) · 0 – 5,000 Hz`;

  recomputeRealComparison();
  drawRealWaveformCanvas(-1);
  drawRealSpectrogramCanvas(-1);
}

function recomputeRealComparison() {
  if (!state.realAnalysis || !state.lastResult) return;
  const text = $("ko-input").value.trim();
  const opts = getOptions();
  const hanFrames =
    opts.theory === "sam-locus"
      ? buildKoreanTimeline(text, { ...opts, theory: "han-sejong" }).frames
      : state.lastResult.frames;
  const samFrames =
    opts.theory === "sam-locus"
      ? state.lastResult.frames
      : state.lastSamOverlay || buildKoreanTimeline(text, { ...opts, theory: "sam-locus" }).frames;

  const alignMode = $("sel-align").value;
  const offsetMs = Number($("sl-real-offset").value) || 0;
  $("out-real-offset").textContent = `${offsetMs} ms`;

  const cmp = compareRealWithSynth(
    state.realAnalysis,
    hanFrames,
    samFrames,
    state.lastResult.samplesF32,
    state.lastResult.sampleRate,
    alignMode,
    offsetMs,
  );
  state.realComparison = cmp;

  $("real-metrics").hidden = false;
  const fmt = (v) => (v !== null ? `${Math.round(v)} Hz` : "—");
  $("rm-han-f2").textContent = fmt(cmp.hanF2RmseHz);
  $("rm-sam-f2").textContent = fmt(cmp.samF2RmseHz);
  $("rm-closer").textContent =
    cmp.closerModel === "han-sejong"
      ? "한태동 속모음"
      : cmp.closerModel === "sam-locus"
        ? "SAM 로커스"
        : cmp.closerModel === "tie"
          ? "유사 (±15 Hz)"
          : "—";
  $("rm-cv").textContent =
    cmp.cvTransitionHanF2Rmse !== null || cmp.cvTransitionSamF2Rmse !== null
      ? `${fmt(cmp.cvTransitionHanF2Rmse)} / ${fmt(cmp.cvTransitionSamF2Rmse)}`
      : "—";
  $("rm-sym").textContent =
    cmp.realSymmetryScore !== null
      ? `${cmp.realSymmetryScore.toFixed(0)}점 (Δ${Math.round(cmp.realSymmetryMeanDiffHz)} Hz)`
      : "—";

  drawFormantCanvas(-1);
  drawPlaneCanvas();
}

function drawRealWaveformCanvas(playNorm) {
  const canvas = $("real-waveform-canvas");
  if (!canvas || !state.realAnalysis) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const c = getThemeColors();

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = c.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  const data = state.realAnalysis.samplesF32;
  if (data.length === 0) return;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  const gain = peak > 1e-5 ? 0.88 / peak : 1;
  const step = data.length / w;
  ctx.strokeStyle = c.real;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let x = 0; x < w; x++) {
    const s0 = Math.floor(x * step);
    const s1 = Math.min(data.length, Math.max(s0 + 1, Math.floor((x + 1) * step)));
    let min = 1, max = -1;
    for (let i = s0; i < s1; i++) {
      const v = data[i] * gain;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    ctx.moveTo(x, h / 2 - max * (h * 0.44));
    ctx.lineTo(x, h / 2 - min * (h * 0.44));
  }
  ctx.stroke();

  if (playNorm >= 0 && playNorm <= 1) {
    const px = playNorm * w;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
  }
  if (state.hoverSpec && state.hoverSpec.realNormX >= 0 && state.hoverSpec.realNormX <= 1) {
    const hx = state.hoverSpec.realNormX * w;
    ctx.strokeStyle = c.real;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(hx, 0); ctx.lineTo(hx, h); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawRealSpectrogramCanvas(playNorm) {
  const canvas = $("real-spectrogram-canvas");
  if (!canvas || !state.realAnalysis) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const c = getThemeColors();

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const spec = state.realAnalysis.spectrogram;
  if (!spec || spec.frames === 0) return;

  const padL = 46;
  const padB = 22;
  const pw = w - padL;
  const ph = h - padB;
  const img = ctx.createImageData(pw, ph);
  const minDb = -62;
  const maxDb = -6;
  const rangeDb = maxDb - minDb;
  const isLight = matchMedia("(prefers-color-scheme: light)").matches;

  for (let x = 0; x < pw; x++) {
    const fIdx = Math.min(spec.frames - 1, Math.floor((x / pw) * spec.frames));
    const colBase = fIdx * spec.bins;
    for (let y = 0; y < ph; y++) {
      const bIdx = Math.min(spec.bins - 1, Math.floor(((ph - 1 - y) / ph) * spec.bins));
      const db = spec.dbData[colBase + bIdx];
      const norm = Math.max(0, Math.min(1, (db - minDb) / rangeDb));
      const pIdx = (y * pw + x) * 4;
      if (isLight) {
        const v = Math.round(248 - norm * 228);
        img.data[pIdx] = v;
        img.data[pIdx + 1] = Math.round(v * 0.94);
        img.data[pIdx + 2] = Math.round(v * 0.99);
        img.data[pIdx + 3] = 255;
      } else {
        img.data[pIdx] = Math.round(16 + Math.pow(norm, 0.9) * 218);
        img.data[pIdx + 1] = Math.round(14 + Math.pow(norm, 1.8) * 120);
        img.data[pIdx + 2] = Math.round(30 + Math.pow(norm, 0.85) * 220);
        img.data[pIdx + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, padL, 0);

  // Overlay extracted LPC F1 & F2 dots directly on real spectrogram
  if ($("tg-real-overlay")?.checked) {
    const rFrames = state.realAnalysis.frames;
    ctx.fillStyle = c.real;
    for (const rf of rFrames) {
      if (!rf.voiced) continue;
      const x = padL + (rf.timeMs / (state.realAnalysis.durationSec * 1000)) * pw;
      for (const fHz of [rf.f1, rf.f2]) {
        if (fHz === null || fHz > spec.maxFreqHz) continue;
        const y = ph - (fHz / spec.maxFreqHz) * ph;
        ctx.beginPath(); ctx.arc(x, y, 2.1, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  ctx.fillStyle = c.muted;
  ctx.font = "11px ui-monospace, Menlo, monospace";
  ctx.textAlign = "right";
  for (const hz of [0, 1000, 2000, 3000, 4000, 5000]) {
    if (hz > spec.maxFreqHz) continue;
    const y = ph - (hz / spec.maxFreqHz) * ph;
    ctx.fillText(String(hz), padL - 6, Math.max(11, Math.min(ph - 2, y + 4)));
  }

  ctx.textAlign = "center";
  for (let i = 0; i <= 6; i++) {
    const x = padL + (i / 6) * pw;
    const t = ((i / 6) * spec.durationSec).toFixed(2);
    ctx.fillText(`${t}s`, Math.min(w - 18, x), h - 6);
  }

  if (playNorm >= 0 && playNorm <= 1) {
    const px = padL + playNorm * pw;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, ph); ctx.stroke();
  }
  if (state.hoverSpec && state.hoverSpec.realNormX >= 0 && state.hoverSpec.realNormX <= 1) {
    const hx = padL + state.hoverSpec.realNormX * pw;
    ctx.strokeStyle = c.real;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(hx, 0); ctx.lineTo(hx, ph); ctx.stroke();
    if (state.hoverSpec.source === "real-spectrogram" && state.hoverSpec.freqHz !== null) {
      const hy = ph - (state.hoverSpec.freqHz / spec.maxFreqHz) * ph;
      ctx.beginPath(); ctx.moveTo(padL, hy); ctx.lineTo(w, hy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = c.real;
      ctx.beginPath(); ctx.arc(hx, hy, 4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.setLineDash([]);
    }
  }
}

function playThreeWayContrast() {
  const real = state.realAnalysis;
  const text = $("ko-input").value.trim();
  if (!real || !text) return;
  const baseOpts = getOptions();
  const hanRes = synthesizeKorean(text, { ...baseOpts, theory: "han-sejong" });
  const samRes = synthesizeKorean(text, { ...baseOpts, theory: "sam-locus" });
  const sr = hanRes.sampleRate;
  const realResampled = resampleSimple(real.samplesF32, real.sampleRate, sr);

  // Peak-normalize real clip lightly so volume matches synth clips
  let peak = 0;
  for (let i = 0; i < realResampled.length; i++) {
    const a = Math.abs(realResampled[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-5) {
    const g = 0.85 / peak;
    for (let i = 0; i < realResampled.length; i++) realResampled[i] *= g;
  }

  const gap = Math.round(sr * 0.26);
  const combined = new Float32Array(
    realResampled.length + gap + hanRes.samplesF32.length + gap + samRes.samplesF32.length,
  );
  combined.set(realResampled, 0);
  combined.set(hanRes.samplesF32, realResampled.length + gap);
  combined.set(samRes.samplesF32, realResampled.length + gap + hanRes.samplesF32.length + gap);

  setRealStatus("3단 비교 재생: [1] 실제 음성 → [2] 한태동 속모음 → [3] SAM 1982 로커스");
  playSingleBuffer(combined, sr, () => setRealStatus("3단 비교 재생 완료"));
}

function stopRecording() {
  if (state.recRafId) {
    cancelAnimationFrame(state.recRafId);
    state.recRafId = 0;
  }
  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    state.mediaRecorder.stop();
  }
  if (state.mediaStream) {
    for (const track of state.mediaStream.getTracks()) track.stop();
    state.mediaStream = null;
  }
  const btn = $("rec-btn");
  btn.textContent = "🎙️ 마이크 녹음";
  btn.classList.remove("rec-active");
  $("rec-level").value = 0;
}

async function toggleRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state === "recording") {
    stopRecording();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setRealStatus("이 브라우저에서는 마이크 녹음을 지원하지 않습니다. 파일 업로드를 이용해 주세요.");
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    state.mediaStream = stream;
    state.recChunks = [];
    const ctx = ensureAudioContext();
    const srcNode = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    srcNode.connect(analyser);
    state.recAnalyser = analyser;
    const meterBuf = new Uint8Array(analyser.frequencyBinCount);

    const recorder = new MediaRecorder(stream);
    state.mediaRecorder = recorder;
    state.recStartTime = performance.now();

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) state.recChunks.push(e.data);
    };
    recorder.onstop = async () => {
      const blob = new Blob(state.recChunks, { type: recorder.mimeType || "audio/webm" });
      try {
        const arr = await blob.arrayBuffer();
        const audioBuf = await ensureAudioContext().decodeAudioData(arr);
        state.realRawSamples = decodeToMonoFloat32(audioBuf);
        state.realRawRate = audioBuf.sampleRate;
        state.realLabel = "마이크 녹음";
        runRealAnalysis();
        setRealStatus(`녹음 분석 완료 (${state.realAnalysis.durationSec.toFixed(2)}s, 유효 프레임 ${state.realAnalysis.frames.filter((f) => f.voiced).length}개)`);
      } catch (err) {
        setRealStatus(`녹음 디코딩 실패: ${err.message || err}`);
      }
    };

    const tickMeter = () => {
      if (!state.mediaRecorder || state.mediaRecorder.state !== "recording") return;
      analyser.getByteTimeDomainData(meterBuf);
      let sq = 0;
      for (let i = 0; i < meterBuf.length; i++) {
        const v = (meterBuf[i] - 128) / 128;
        sq += v * v;
      }
      const rms = Math.sqrt(sq / meterBuf.length);
      $("rec-level").value = Math.min(100, Math.round(rms * 280));
      $("rec-timer").textContent = `${((performance.now() - state.recStartTime) / 1000).toFixed(1)}s`;
      state.recRafId = requestAnimationFrame(tickMeter);
    };

    recorder.start();
    const btn = $("rec-btn");
    btn.textContent = "⏹ 녹음 중지";
    btn.classList.add("rec-active");
    setRealStatus("녹음 중… 입력한 한국어 텍스트를 발음한 뒤 [녹음 중지]를 누르세요.");
    tickMeter();
  } catch (err) {
    stopRecording();
    setRealStatus(`마이크 접근 거부 또는 오류: ${err.message || err}`);
  }
}

function renderLocusPoints() {
  $("locus-pt-count").textContent = String(state.locusPoints.length);
  $("clear-locus-pts-btn").disabled = state.locusPoints.length === 0;
  const tbody = $("locus-pts-body");
  tbody.innerHTML = "";
  for (const pt of state.locusPoints) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${pt.label}</td><td>${pt.consonant}</td><td>${pt.vowel}</td><td>${Math.round(pt.f2OnsetHz)}</td><td>${Math.round(pt.f2VowelHz)}</td>`;
    tbody.appendChild(tr);
  }
  const reg = computeLocusRegression(state.locusPoints);
  if (!reg) {
    $("locus-eq-summary").textContent =
      "동일 자음의 여러 모음(예: 바·버·보·부·비)을 각각 녹음하고 2개 이상 기록하면 회귀식과 외삽 로커스 교차점을 자동 계산합니다.";
  } else {
    const locusStr = reg.locusIntersectHz !== null ? `${Math.round(reg.locusIntersectHz)} Hz` : "산출 불가(기울기≈1)";
    $("locus-eq-summary").innerHTML =
      `<strong>회귀식:</strong> <code>F2_onset = ${reg.slope.toFixed(3)} · F2_vowel + ${Math.round(reg.intercept)}</code> · ` +
      `<code>R² = ${reg.r2.toFixed(3)}</code> · <strong>외삽 로커스 교차점: <code>${locusStr}</code></strong> (${reg.count}개 점)`;
  }
}

function addCurrentLocusPoint() {
  if (!state.realAnalysis || !state.realComparison || !state.lastResult) return;
  const syl = state.lastResult.syllables[state.selectedSylIdx] || state.lastResult.syllables[0];
  if (!syl) return;
  const mapped = state.realComparison.mappedRealFrames;
  const onsetVals = [];
  const vowelVals = [];
  for (let i = 0; i < state.lastResult.frames.length; i++) {
    const f = state.lastResult.frames[i];
    const rf = mapped[i];
    if (f.syllableIndex !== syl.index || !rf?.voiced || rf.f2 === null) continue;
    if (f.stage === "onset2") onsetVals.push(rf.f2);
    if (f.stage === "nucleus") vowelVals.push(rf.f2);
  }
  if (onsetVals.length === 0 || vowelVals.length === 0) {
    setRealStatus("선택된 음절의 유성 CV 전이/모음핵 F2를 찾을 수 없습니다.");
    return;
  }
  const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  state.locusPoints.push({
    id: `${Date.now()}-${Math.random()}`,
    label: syl.surfaceChar,
    consonant: syl.onset ?? "ㅇ",
    vowel: syl.vowel,
    f2OnsetHz: onsetVals[0],
    f2VowelHz: avg(vowelVals),
  });
  renderLocusPoints();
  setRealStatus(`Locus Equation 점 추가: ${syl.surfaceChar} (onset ${Math.round(onsetVals[0])} Hz, vowel ${Math.round(avg(vowelVals))} Hz)`);
}

function initRealVoiceControls() {
  $("rec-btn").addEventListener("click", toggleRecording);

  $("real-file-input").addEventListener("change", async (e) => {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    try {
      const arr = await file.arrayBuffer();
      const buf = await ensureAudioContext().decodeAudioData(arr);
      state.realRawSamples = decodeToMonoFloat32(buf);
      state.realRawRate = buf.sampleRate;
      state.realLabel = file.name.slice(0, 22);
      runRealAnalysis();
      setRealStatus(`파일 분석 완료: ${file.name} (${state.realAnalysis.durationSec.toFixed(2)}s)`);
    } catch (err) {
      setRealStatus(`오디오 파일 디코딩 실패: ${err.message || err}`);
    }
    e.currentTarget.value = "";
  });

  $("play-real-btn").addEventListener("click", () => {
    if (!state.realAnalysis) return;
    setRealStatus(`실제 음성 재생 (5단계 동기화): ${state.realLabel}`);
    playSingleBuffer(state.realAnalysis.samplesF32, state.realAnalysis.sampleRate, undefined, "real");
  });

  $("play-3way-btn").addEventListener("click", playThreeWayContrast);

  $("dl-real-wav-btn").addEventListener("click", () => {
    const real = state.realAnalysis;
    if (!real || real.samplesF32.length === 0) return;
    const buf = encodeWavI16(real.samplesF32, real.sampleRate);
    const blob = new Blob([buf], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const safeLabel = (state.realLabel || "recording").replace(/[^a-zA-Z0-9가-힣_-]+/g, "_");
    const a = document.createElement("a");
    a.href = url;
    a.download = `ko-sam_real_${safeLabel}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setRealStatus(`WAVE 저장 완료: ${a.download} (${(real.sampleRate / 1000).toFixed(1)} kHz, 16-bit)`);
  });

  $("clear-real-btn").addEventListener("click", () => {
    stopRecording();
    state.realRawSamples = null;
    state.realRawRate = 0;
    state.realLabel = "";
    state.realAnalysis = null;
    state.realComparison = null;
    $("real-spec-wrap").hidden = true;
    $("real-metrics").hidden = true;
    $("play-real-btn").disabled = true;
    $("play-3way-btn").disabled = true;
    $("dl-real-wav-btn").disabled = true;
    $("clear-real-btn").disabled = true;
    $("add-locus-pt-btn").disabled = true;
    $("real-badge").textContent = "실제 음성 없음";
    setRealStatus("실제 음성을 지웠습니다.");
    drawFormantCanvas(-1);
    drawPlaneCanvas();
  });

  $("sel-speaker").addEventListener("change", () => {
    if (state.realRawSamples) runRealAnalysis();
  });
  $("tg-real-trim").addEventListener("change", () => {
    if (state.realRawSamples) runRealAnalysis();
  });
  $("sel-align").addEventListener("change", recomputeRealComparison);
  $("sl-real-offset").addEventListener("input", recomputeRealComparison);
  $("tg-real-overlay").addEventListener("change", () => {
    drawFormantCanvas(-1);
    drawPlaneCanvas();
    if (state.realAnalysis) drawRealSpectrogramCanvas(-1);
  });

  $("add-locus-pt-btn").addEventListener("click", addCurrentLocusPoint);
  $("clear-locus-pts-btn").addEventListener("click", () => {
    state.locusPoints = [];
    renderLocusPoints();
  });
  renderLocusPoints();
}

initPresetsAndExamples();
renderGroupTable();
renderMatrixPad();
syncSliderLabels();
bindEvents();
synthesizeAndRender(undefined, false);
