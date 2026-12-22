import {
  CONSONANT_GROUPS,
  CONTRAST_STIMULI,
  NATIVE_SAMPLE_RATE,
  NEURAL_VOICES,
  SAM_CONSONANT_POINTS,
  VOICE_PRESETS,
  buildGroupOverrides,
  chunkText,
  encodeWavI16,
  encodeWavU8,
  enhanceAudio,
  enhanceProsody,
  hzToSamByte,
  mapSamSpeedToNeuralSpeed,
  normalizeText,
  pcmU8ToFloat32,
  synthesizeWithMode,
  textToPhonemes,
} from "../dist/index.js";

const form = document.getElementById("sam-form");
const inputEl = document.getElementById("sam-input");
const phoneticEl = document.getElementById("phonetic-toggle");
const singEl = document.getElementById("sing-toggle");
const editPhonemesBtn = document.getElementById("edit-phonemes-btn");
const speakBtn = document.getElementById("speak-btn");
const stopBtn = document.getElementById("stop-btn");
const dlOrigBtn = document.getElementById("dl-orig-btn");
const dlEnhBtn = document.getElementById("dl-enh-btn");
const statusEl = document.getElementById("status");
const fixPhoneticBtn = document.getElementById("fix-phonetic-btn");
const phonemeEl = document.getElementById("phoneme-output");
const canvas = document.getElementById("waveform-canvas");
const ctx = canvas.getContext("2d");

const neuralPanel = document.getElementById("neural-panel");
const neuralVoiceEl = document.getElementById("neural-voice");
const neuralDtypeEl = document.getElementById("neural-dtype");
const neuralDeviceEl = document.getElementById("neural-device");
const neuralLoadBtn = document.getElementById("neural-load-btn");
const neuralBadgeEl = document.getElementById("neural-badge");
const neuralProgressEl = document.getElementById("neural-progress");

const samOnlyElements = [
  document.getElementById("sam-only-toggles"),
  document.getElementById("sam-presets-section"),
  document.getElementById("pitch-row"),
  document.getElementById("mouth-row"),
  document.getElementById("throat-row"),
];

const metricDuration = document.getElementById("metric-duration");
const metricRate = document.getElementById("metric-rate");
const metricMode = document.getElementById("metric-mode");
const metricPeak = document.getElementById("metric-peak");
const metricDc = document.getElementById("metric-dc");

const sliders = {
  speed: [document.getElementById("speed-slider"), document.getElementById("speed-val")],
  pitch: [document.getElementById("pitch-slider"), document.getElementById("pitch-val")],
  mouth: [document.getElementById("mouth-slider"), document.getElementById("mouth-val")],
  throat: [document.getElementById("throat-slider"), document.getElementById("throat-val")],
};

const supportsAccentColor =
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("accent-color", "auto");

let audioCtx = null;
let currentSource = null;
let lastPhonemes = "";
let lastOrigWav = null;
let lastEnhWav = null;
let lastEnhFilename = "sam_enhanced_16bit_44k.wav";
let savedTextBeforePhonetic = null;
let lastAutoPhonemes = null;

let neuralWorker = null;
let workerSeq = 0;
const workerPending = new Map();

// Populate curated Kokoro-82M voices
for (const v of NEURAL_VOICES) {
  const opt = document.createElement("option");
  opt.value = v.id;
  opt.textContent = v.label;
  if (v.id === "af_heart") opt.selected = true;
  neuralVoiceEl.appendChild(opt);
}

function getNeuralWorker() {
  if (!neuralWorker) {
    neuralWorker = new Worker(new URL("./neural_worker.js", import.meta.url), {
      type: "module",
    });
    neuralWorker.addEventListener("message", (event) => {
      const msg = event.data || {};
      if (msg.type === "progress") {
        if (typeof msg.progress === "number") {
          const pct = Math.max(0, Math.min(100, Math.round(msg.progress)));
          neuralProgressEl.hidden = false;
          neuralProgressEl.value = pct;
          neuralProgressEl.textContent = `${pct}%`;
          setNeuralBadge(`Downloading ${pct}%`, "loading");
          setStatus(`Downloading ${msg.file || "model"}: ${pct}%`);
        } else if (msg.status === "fallback") {
          setStatus(msg.file || "Falling back to WASM...");
        } else {
          setNeuralBadge("Loading…", "loading");
          if (msg.file) setStatus(`Loading ${msg.file} (${msg.status})…`);
        }
        return;
      }

      const pending = workerPending.get(msg.id);
      if (!pending) return;
      workerPending.delete(msg.id);
      if (msg.type === "error") {
        pending.reject(new Error(msg.message || "Neural TTS worker error"));
      } else {
        pending.resolve(msg);
      }
    });
    neuralWorker.addEventListener("error", (err) => {
      const message = err.message || "Neural TTS worker failed to start.";
      for (const pending of workerPending.values()) {
        pending.reject(new Error(message));
      }
      workerPending.clear();
      setNeuralBadge("Error", "error");
    });
  }
  return neuralWorker;
}

function callNeuralWorker(payload) {
  const worker = getNeuralWorker();
  const id = ++workerSeq;
  return new Promise((resolve, reject) => {
    workerPending.set(id, { resolve, reject });
    worker.postMessage({ ...payload, id });
  });
}

function setNeuralBadge(text, kind = "") {
  neuralBadgeEl.textContent = text;
  neuralBadgeEl.className = kind ? `badge ${kind}` : "badge";
}

function syncSlider(slider, output) {
  output.textContent = slider.value;
  if (!supportsAccentColor) {
    const pct =
      ((Number(slider.value) - Number(slider.min)) /
        (Number(slider.max) - Number(slider.min))) *
      100;
    slider.style.setProperty("--progress", `${pct}%`);
  }
}

for (const [slider, output] of Object.values(sliders)) {
  syncSlider(slider, output);
  slider.addEventListener("input", () => syncSlider(slider, output));
}

function updatePresetHighlight(activeKey) {
  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.preset === activeKey ? "true" : "false");
  });
}

document.querySelectorAll(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.preset;
    const preset = VOICE_PRESETS[key];
    if (!preset) return;
    sliders.speed[0].value = String(preset.speed);
    sliders.pitch[0].value = String(preset.pitch);
    sliders.mouth[0].value = String(preset.mouth);
    sliders.throat[0].value = String(preset.throat);
    for (const [s, o] of Object.values(sliders)) syncSlider(s, o);
    updatePresetHighlight(key);
  });
});
updatePresetHighlight("sam");

function getSelectedMode() {
  const checked = form.querySelector('input[name="audio-mode"]:checked');
  return checked ? checked.value : "klatt";
}

function syncModeUi() {
  const isNeural = getSelectedMode() === "neural";
  neuralPanel.hidden = !isNeural;
  for (const el of samOnlyElements) {
    if (el) el.classList.toggle("sam-only-dimmed", isNeural);
  }
  dlEnhBtn.textContent = isNeural
    ? "Download Neural WAV (16-bit 24 kHz)"
    : "Download Enhanced WAV (16-bit 44.1 kHz)";
}

form.querySelectorAll('input[name="audio-mode"]').forEach((radio) => {
  radio.addEventListener("change", syncModeUi);
});
syncModeUi();

neuralLoadBtn.addEventListener("click", async () => {
  neuralLoadBtn.disabled = true;
  speakBtn.disabled = true;
  neuralProgressEl.hidden = false;
  neuralProgressEl.value = 0;
  setNeuralBadge("Loading…", "loading");
  setStatus("Loading Kokoro-82M ONNX model (first load downloads ~86 MB and caches locally)…");

  try {
    const res = await callNeuralWorker({
      type: "load",
      dtype: neuralDtypeEl.value,
      device: neuralDeviceEl.value,
    });
    neuralProgressEl.hidden = true;
    setNeuralBadge(`Ready (${res.activeDevice}/${res.activeDtype})`, "ok");
    setStatus(
      `Kokoro-82M model loaded on ${res.activeDevice} (${res.activeDtype}).`,
      "ok",
    );
  } catch (err) {
    neuralProgressEl.hidden = true;
    setNeuralBadge("Load failed", "error");
    setStatus(
      `Failed to load neural model: ${err instanceof Error ? err.message : String(err)}`,
      "error",
    );
  } finally {
    neuralLoadBtn.disabled = false;
    speakBtn.disabled = false;
  }
});

function getParams() {
  return {
    speed: Number(sliders.speed[0].value),
    pitch: Number(sliders.pitch[0].value),
    mouth: Number(sliders.mouth[0].value),
    throat: Number(sliders.throat[0].value),
    singmode: singEl.checked,
  };
}

function setStatus(message, kind = "") {
  statusEl.textContent = message;
  statusEl.className = kind ? `status ${kind}` : "status";
}

function stopPlayback() {
  if (currentSource) {
    try {
      currentSource.stop();
    } catch {
      // Ignore already stopped nodes
    }
    currentSource.disconnect();
    currentSource = null;
  }
  stopBtn.disabled = true;
}

stopBtn.addEventListener("click", () => {
  stopPlayback();
  setStatus("Playback stopped.");
});

editPhonemesBtn.addEventListener("click", () => {
  if (!lastPhonemes) return;
  savedTextBeforePhonetic = inputEl.value;
  lastAutoPhonemes = lastPhonemes;
  inputEl.value = lastPhonemes;
  phoneticEl.checked = true;
  fixPhoneticBtn.hidden = true;
  inputEl.focus();
  setStatus("Loaded resolved phonemes into editor (Phonetic mode enabled).", "ok");
});

function convertEnglishToPhonemes(text) {
  const normalized = normalizeText(text);
  const chunks = chunkText(normalized, 180);
  return chunks
    .map((chunk) => enhanceProsody(textToPhonemes(chunk)))
    .join(" ");
}

function handleSynthesisError(err, text, phonetic) {
  let msg = err instanceof Error ? err.message : String(err);
  if (err && typeof err.position === "number" && phonetic) {
    const caretLine = `${" ".repeat(Math.max(0, err.position))}^`;
    msg += `\n${text.toUpperCase()}\n${caretLine}`;
  }
  if (err && err.code === "parse" && phonetic) {
    msg +=
      "\nHint: Input appears to be plain English while Phonetic mode is checked. Uncheck 'Phonetic mode' or click 'Switch to Text mode & Speak'.";
    fixPhoneticBtn.hidden = false;
  } else {
    fixPhoneticBtn.hidden = true;
  }
  setStatus(msg, "error");
}

fixPhoneticBtn.addEventListener("click", () => {
  phoneticEl.checked = false;
  fixPhoneticBtn.hidden = true;
  form.requestSubmit();
});

inputEl.addEventListener("input", () => {
  fixPhoneticBtn.hidden = true;
});

phoneticEl.addEventListener("change", () => {
  fixPhoneticBtn.hidden = true;
  const val = inputEl.value;
  if (phoneticEl.checked) {
    if (!val.trim()) return;
    // Only auto-convert when the current input fails raw SAM phonetic parsing
    try {
      synthesizeWithMode(val, true, getParams(), "original");
    } catch (err) {
      if (err && err.code === "parse") {
        try {
          const converted = convertEnglishToPhonemes(val);
          savedTextBeforePhonetic = val;
          lastAutoPhonemes = converted;
          inputEl.value = converted;
          phonemeEl.textContent = converted;
          setStatus("Converted English text to SAM phonemes (Phonetic mode enabled).", "ok");
        } catch (convErr) {
          setStatus(convErr instanceof Error ? convErr.message : String(convErr), "error");
        }
      }
    }
  } else if (savedTextBeforePhonetic !== null && inputEl.value === lastAutoPhonemes) {
    inputEl.value = savedTextBeforePhonetic;
    savedTextBeforePhonetic = null;
    lastAutoPhonemes = null;
    setStatus("Restored original English text (Text mode enabled).", "ok");
  }
});

function computeMetrics(samples, sampleRate) {
  if (!samples.length) {
    return { durationMs: 0, peak: 0, dc: 0 };
  }
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sum += s;
    const a = Math.abs(s);
    if (a > peak) peak = a;
  }
  return {
    durationMs: (samples.length / sampleRate) * 1000,
    peak,
    dc: sum / samples.length,
  };
}

function drawWaveform(samples) {
  const dpr = window.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth || 600;
  const cssHeight = 96;
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.clearRect(0, 0, cssWidth, cssHeight);
  const mid = cssHeight / 2;

  const styles = getComputedStyle(document.documentElement);
  const border = styles.getPropertyValue("--border").trim() || "#888";
  const wave = styles.getPropertyValue("--wave").trim() || "#4b39d1";

  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, mid);
  ctx.lineTo(cssWidth, mid);
  ctx.stroke();

  if (!samples || samples.length === 0) return;

  ctx.strokeStyle = wave;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  const step = Math.max(1, samples.length / cssWidth);
  for (let x = 0; x < cssWidth; x++) {
    const start = Math.floor(x * step);
    const end = Math.min(samples.length, Math.floor((x + 1) * step) + 1);
    let minV = 1;
    let maxV = -1;
    for (let i = start; i < end; i++) {
      const v = samples[i];
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const y1 = mid - maxV * (mid - 4);
    const y2 = mid - minV * (mid - 4);
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
  }
  ctx.stroke();
}

function playBuffer(samples, sampleRate) {
  stopPlayback();
  if (!audioCtx) {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextCtor();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  const buffer = audioCtx.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(samples, 0);
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(audioCtx.destination);
  source.onended = () => {
    if (currentSource === source) {
      currentSource = null;
      stopBtn.disabled = true;
    }
  };
  currentSource = source;
  stopBtn.disabled = false;
  source.start();
}

function triggerDownload(arrayBuffer, filename) {
  if (!arrayBuffer) return;
  const blob = new Blob([arrayBuffer], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

dlOrigBtn.addEventListener("click", () => triggerDownload(lastOrigWav, "sam_original_8bit.wav"));
dlEnhBtn.addEventListener("click", () => triggerDownload(lastEnhWav, lastEnhFilename));

// IME-safe Enter-to-submit + Cmd/Ctrl+Enter shortcut
inputEl.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    form.requestSubmit();
    return;
  }
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    if (event.isComposing || event.keyCode === 229) {
      return;
    }
    form.requestSubmit();
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = inputEl.value;
  const phonetic = phoneticEl.checked;
  const params = getParams();
  const mode = getSelectedMode();

  if (mode === "neural") {
    if (!text.trim()) {
      setStatus("Please enter text to synthesize.", "error");
      return;
    }
    speakBtn.disabled = true;
    neuralLoadBtn.disabled = true;
    setNeuralBadge("Generating…", "loading");
    const neuralSpeed = mapSamSpeedToNeuralSpeed(params.speed);
    setStatus(`Generating neural speech (voice: ${neuralVoiceEl.value}, speed: ${neuralSpeed}×)…`);

    try {
      const res = await callNeuralWorker({
        type: "generate",
        text,
        voice: neuralVoiceEl.value,
        speed: neuralSpeed,
        dtype: neuralDtypeEl.value,
        device: neuralDeviceEl.value,
      });
      neuralProgressEl.hidden = true;
      setNeuralBadge(`Ready (${res.activeDevice}/${res.activeDtype})`, "ok");

      const audio = res.audio;
      const sampleRate = res.samplingRate;
      lastEnhWav = encodeWavI16(audio, sampleRate);
      lastEnhFilename = `sam_neural_${neuralVoiceEl.value}_${Math.round(sampleRate / 1000)}k.wav`;

      // Prepare original 1982 SAM WAV for A/B comparison when possible
      try {
        const origOut = synthesizeWithMode(text, false, params, "original");
        lastOrigWav = origOut.toWavU8();
        lastPhonemes = origOut.phonemes;
        editPhonemesBtn.disabled = !lastPhonemes;
      } catch {
        lastOrigWav = null;
      }

      dlOrigBtn.disabled = !lastOrigWav;
      dlEnhBtn.disabled = !lastEnhWav;
      phonemeEl.textContent = "(Neural mode — Kokoro-82M ONNX internal G2P)";

      const metrics = computeMetrics(audio, sampleRate);
      metricDuration.textContent = `${Math.round(metrics.durationMs)} ms`;
      metricRate.textContent = `${sampleRate.toLocaleString()} Hz`;
      metricMode.textContent = `neural (${res.activeDevice}/${res.activeDtype})`;
      metricPeak.textContent = metrics.peak.toFixed(3);
      metricDc.textContent = metrics.dc.toFixed(4);

      drawWaveform(audio);
      playBuffer(audio, sampleRate);
      setStatus(
        `Synthesized ${audio.length.toLocaleString()} samples (neural ${neuralVoiceEl.value}, ${res.activeDevice}/${res.activeDtype}).`,
        "ok",
      );
    } catch (err) {
      neuralProgressEl.hidden = true;
      setNeuralBadge("Error", "error");
      setStatus(
        `Neural TTS error: ${err instanceof Error ? err.message : String(err)}`,
        "error",
      );
      dlEnhBtn.disabled = true;
    } finally {
      speakBtn.disabled = false;
      neuralLoadBtn.disabled = false;
    }
    return;
  }

  try {
    const activeOverrides = getActiveOverrides();
    const out = synthesizeWithMode(
      text,
      phonetic,
      params,
      mode,
      undefined,
      { outputSampleRate: 44_100 },
      activeOverrides,
    );
    lastPhonemes = out.phonemes;
    phonemeEl.textContent = out.phonemes || "(empty)";
    editPhonemesBtn.disabled = !lastPhonemes;

    if (out.pcmU8) {
      lastOrigWav = encodeWavU8(out.pcmU8, NATIVE_SAMPLE_RATE);
    } else {
      const origOut = synthesizeWithMode(
        text,
        phonetic,
        params,
        "original",
        undefined,
        undefined,
        activeOverrides,
      );
      lastOrigWav = origOut.toWavU8();
    }

    if (out.enhancedF32) {
      lastEnhWav = encodeWavI16(out.enhancedF32, out.sampleRate);
      lastEnhFilename = "sam_enhanced_16bit_44k.wav";
    } else if (out.pcmU8) {
      const enhF32 = enhanceAudio(out.pcmU8, { outputSampleRate: 44_100 });
      lastEnhWav = encodeWavI16(enhF32, 44_100);
      lastEnhFilename = "sam_enhanced_16bit_44k.wav";
    } else {
      lastEnhWav = null;
    }

    dlOrigBtn.disabled = !lastOrigWav;
    dlEnhBtn.disabled = !lastEnhWav;

    const playbackSamples =
      out.enhancedF32 ?? pcmU8ToFloat32(out.pcmU8 ?? new Uint8Array(0));
    const playbackRate = out.enhancedF32 ? out.sampleRate : NATIVE_SAMPLE_RATE;

    const metrics = computeMetrics(playbackSamples, playbackRate);
    metricDuration.textContent = `${Math.round(metrics.durationMs)} ms`;
    metricRate.textContent = `${playbackRate.toLocaleString()} Hz`;
    metricMode.textContent = activeOverrides ? `${mode} [locus]` : mode;
    metricPeak.textContent = metrics.peak.toFixed(3);
    metricDc.textContent = metrics.dc.toFixed(4);

    drawWaveform(playbackSamples);
    playBuffer(playbackSamples, playbackRate);
    fixPhoneticBtn.hidden = true;
    const locusLabel = activeOverrides ? `, locus: ${activeLocusPreset}` : "";
    setStatus(`Synthesized ${playbackSamples.length.toLocaleString()} samples (${mode}${locusLabel}).`, "ok");
  } catch (err) {
    handleSynthesisError(err, text, phonetic);
    dlOrigBtn.disabled = true;
    dlEnhBtn.disabled = true;
  }
});

// ── Experiment #3: Consonant F1/F2 Locus Substitution Lab ──
const locusTableBody = document.getElementById("locus-table-body");
const locusUseAllEl = document.getElementById("locus-use-all");
const contrastStimuliEl = document.getElementById("contrast-stimuli");
const locusCanvas = document.getElementById("locus-canvas");
const locusCtx = locusCanvas.getContext("2d");
const playABtn = document.getElementById("play-a-btn");
const playBBtn = document.getElementById("play-b-btn");
const playAbBtn = document.getElementById("play-ab-btn");
const copyLocusJsonBtn = document.getElementById("copy-locus-json-btn");

let activeLocusPreset = "sam";
const groupState = new Map(
  CONSONANT_GROUPS.map((g) => [
    g.id,
    { enabled: false, f1Hz: g.hanF1Hz, f2Hz: g.hanF2Hz },
  ]),
);
const groupRowEls = new Map();

function getActiveOverrides() {
  const configs = CONSONANT_GROUPS.map((g) => {
    const st = groupState.get(g.id);
    return {
      id: g.id,
      enabled: st.enabled,
      f1Hz: st.f1Hz,
      f2Hz: st.f2Hz,
    };
  });
  const ov = buildGroupOverrides(configs);
  return Object.keys(ov).length > 0 ? ov : undefined;
}

function updateByteReadout(g) {
  const st = groupState.get(g.id);
  const els = groupRowEls.get(g.id);
  if (!els) return;
  const f1Byte =
    st.enabled && typeof st.f1Hz === "number" ? hzToSamByte(st.f1Hz) : hzToSamByte(g.samBaselineF1Hz);
  const f2Byte =
    st.enabled && typeof st.f2Hz === "number" ? hzToSamByte(st.f2Hz) : hzToSamByte(g.samBaselineF2Hz);
  els.byteCell.textContent = st.enabled ? `(${f1Byte}, ${f2Byte})` : `SAM (${f1Byte}, ${f2Byte})`;
}

function drawLocusPlot() {
  const dpr = window.devicePixelRatio || 1;
  const cssW = locusCanvas.clientWidth || 640;
  const cssH = 340;
  locusCanvas.width = Math.round(cssW * dpr);
  locusCanvas.height = Math.round(cssH * dpr);
  locusCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const styles = getComputedStyle(document.documentElement);
  const border = styles.getPropertyValue("--border").trim() || "#999";
  const textDim = styles.getPropertyValue("--text-dim").trim() || "#666";
  const text = styles.getPropertyValue("--text").trim() || "#111";

  const padL = 64;
  const padR = 24;
  const padT = 46;
  const padB = 18;
  const plotW = cssW - padL - padR;
  const plotH = cssH - padT - padB;

  // 4th quadrant: +F2 increases left -> right along the top axis (F1 = 0),
  // -F1 decreases downward from 0 to -950 Hz.
  const mapX = (f2) => padL + ((f2 - 600) / (3200 - 600)) * plotW;
  const mapY = (f1) => padT + (f1 / 950) * plotH;

  locusCtx.clearRect(0, 0, cssW, cssH);

  // 1. Light gridlines (600..3200 every 400 Hz + 3200 border; 0..-900 every 100 Hz)
  locusCtx.strokeStyle = border;
  locusCtx.lineWidth = 0.75;
  locusCtx.font = "10px ui-monospace, monospace";
  locusCtx.fillStyle = textDim;

  const xTicks = [600, 1000, 1400, 1800, 2200, 2600, 3000, 3200];
  for (const f2 of xTicks) {
    const x = mapX(f2);
    locusCtx.beginPath();
    locusCtx.moveTo(x, padT);
    locusCtx.lineTo(x, padT + plotH);
    locusCtx.stroke();
    locusCtx.textAlign = f2 === 3200 ? "right" : "center";
    locusCtx.fillText(`${f2}`, x, padT - 7);
  }

  for (let f1 = 0; f1 <= 900; f1 += 100) {
    const y = mapY(f1);
    locusCtx.beginPath();
    locusCtx.moveTo(padL, y);
    locusCtx.lineTo(padL + plotW, y);
    locusCtx.stroke();
    locusCtx.textAlign = "right";
    locusCtx.fillText(f1 === 0 ? "0" : `-${f1}`, padL - 7, y + 3);
  }

  // Emphasize top (+F2) and left (-F1) 4th-quadrant axes + faint outer frame
  locusCtx.strokeStyle = textDim;
  locusCtx.lineWidth = 1.25;
  locusCtx.beginPath();
  locusCtx.moveTo(padL, padT);
  locusCtx.lineTo(padL + plotW, padT);
  locusCtx.moveTo(padL, padT);
  locusCtx.lineTo(padL, padT + plotH);
  locusCtx.stroke();

  locusCtx.strokeStyle = border;
  locusCtx.lineWidth = 1;
  locusCtx.beginPath();
  locusCtx.moveTo(padL + plotW, padT);
  locusCtx.lineTo(padL + plotW, padT + plotH);
  locusCtx.moveTo(padL, padT + plotH);
  locusCtx.lineTo(padL + plotW, padT + plotH);
  locusCtx.stroke();

  // Axis titles
  locusCtx.fillStyle = text;
  locusCtx.font = "600 11px system-ui, -apple-system, sans-serif";
  locusCtx.textAlign = "center";
  locusCtx.fillText("F2 주파수 (Hz) — 낮은 F2 → 높은 F2", padL + plotW / 2, 16);

  locusCtx.save();
  locusCtx.translate(15, padT + plotH / 2);
  locusCtx.rotate(-Math.PI / 2);
  locusCtx.textAlign = "center";
  locusCtx.fillText("-F1 주파수 (Hz)", 0, 0);
  locusCtx.restore();

  // 2. Shaded light-blue SAM closure floor band (140..190 Hz) + dashed line (-164 Hz)
  const y140 = mapY(140);
  const y190 = mapY(190);
  const y164 = mapY(164);
  locusCtx.fillStyle = "rgba(43, 127, 255, 0.13)";
  locusCtx.fillRect(padL, y140, plotW, y190 - y140);

  locusCtx.save();
  locusCtx.strokeStyle = "rgba(43, 127, 255, 0.8)";
  locusCtx.setLineDash([5, 4]);
  locusCtx.lineWidth = 1.25;
  locusCtx.beginPath();
  locusCtx.moveTo(padL, y164);
  locusCtx.lineTo(padL + plotW, y164);
  locusCtx.stroke();
  locusCtx.restore();

  locusCtx.fillStyle = "#1d6fe6";
  locusCtx.font = "600 10px system-ui, -apple-system, sans-serif";
  locusCtx.textAlign = "right";
  locusCtx.fillText("SAM 폐쇄음·비음 공통 바닥선 -F1 ≈ -164 Hz (f1 = 6)", padL + plotW - 6, y140 - 5);

  // 3. Dashed orange -900 Hz Han Node line (near bottom)
  const y900 = mapY(900);
  locusCtx.save();
  locusCtx.strokeStyle = "rgba(249, 115, 22, 0.85)";
  locusCtx.setLineDash([5, 4]);
  locusCtx.lineWidth = 1.25;
  locusCtx.beginPath();
  locusCtx.moveTo(padL, y900);
  locusCtx.lineTo(padL + plotW, y900);
  locusCtx.stroke();
  locusCtx.restore();

  locusCtx.fillStyle = "#d95f02";
  locusCtx.font = "600 10px system-ui, -apple-system, sans-serif";
  locusCtx.textAlign = "left";
  locusCtx.fillText("한태동 중앙 정지점 (Node ≈ -900 Hz)", padL + 6, y900 - 5);

  // 4. Two purple dashed contextual-split lines
  locusCtx.save();
  locusCtx.strokeStyle = "#8b5cf6";
  locusCtx.setLineDash([4, 3]);
  locusCtx.lineWidth = 1.5;

  // Glottal split: /X (1012, 437) <-> /H (1996, 383)
  const gx1 = mapX(1012);
  const gy1 = mapY(437);
  const gx2 = mapX(1996);
  const gy2 = mapY(383);
  locusCtx.beginPath();
  locusCtx.moveTo(gx1, gy1);
  locusCtx.lineTo(gx2, gy2);
  locusCtx.stroke();

  // Velar split: GX/KX (2297, 164) <-> G (3007, 164)
  const vx1 = mapX(2297);
  const vx2 = mapX(3007);
  locusCtx.beginPath();
  locusCtx.moveTo(vx1, y164);
  locusCtx.lineTo(vx2, y164);
  locusCtx.stroke();
  locusCtx.restore();

  locusCtx.fillStyle = "#7c3aed";
  locusCtx.font = "600 10px system-ui, -apple-system, sans-serif";
  locusCtx.textAlign = "center";
  locusCtx.fillText("후음 분화 (/X ↔ /H)", (gx1 + gx2) / 2, (gy1 + gy2) / 2 - 6);
  locusCtx.fillText("연구개음 문맥 분화 (GX/KX ↔ K/G)", (vx1 + vx2) / 2, y140 - 18);

  // 5. All 18 blue SAM consonant locus markers
  locusCtx.font = "600 9.5px ui-monospace, monospace";
  for (const pt of SAM_CONSONANT_POINTS) {
    const px = mapX(pt.f2Hz);
    const py = mapY(pt.f1Hz);
    locusCtx.fillStyle = "#2b7fff";
    locusCtx.fillRect(px - 4, py - 4, 8, 8);

    locusCtx.fillStyle = "#1d6fe6";
    if (pt.labelPos === "above") {
      locusCtx.textAlign = "center";
      locusCtx.fillText(pt.label, px, py - 7);
    } else if (pt.labelPos === "below") {
      locusCtx.textAlign = "center";
      locusCtx.fillText(pt.label, px, py + 14);
    } else if (pt.labelPos === "right") {
      locusCtx.textAlign = "left";
      locusCtx.fillText(pt.label, px + 7, py + 3);
    } else if (pt.labelPos === "pair-gx-nx") {
      locusCtx.textAlign = "center";
      locusCtx.fillText("GX/KX·NX", mapX(2324), py + 15);
    } else if (pt.labelPos === "pair-k-g") {
      locusCtx.textAlign = "center";
      locusCtx.fillText("K / G", mapX(2993), py + 15);
    }
  }

  // 6. Han Tae-dong 7-point diagonal curve (always drawn; solid when overridden, translucent in baseline)
  const hanPoints = CONSONANT_GROUPS.map((g) => {
    const st = groupState.get(g.id);
    const f1 = st.enabled && typeof st.f1Hz === "number" ? st.f1Hz : g.hanF1Hz;
    const f2 = st.enabled && typeof st.f2Hz === "number" ? st.f2Hz : g.hanF2Hz;
    return { g, enabled: st.enabled, f1, f2, x: mapX(f2), y: mapY(f1) };
  });

  // Subtle displacement vectors for enabled overrides
  for (const hp of hanPoints) {
    if (!hp.enabled) continue;
    const sx = mapX(hp.g.samBaselineF2Hz);
    const sy = mapY(hp.g.samBaselineF1Hz);
    locusCtx.save();
    locusCtx.strokeStyle = "rgba(249, 115, 22, 0.35)";
    locusCtx.setLineDash([2, 2]);
    locusCtx.lineWidth = 1;
    locusCtx.beginPath();
    locusCtx.moveTo(sx, sy);
    locusCtx.lineTo(hp.x, hp.y);
    locusCtx.stroke();
    locusCtx.restore();
  }

  const anyEnabled = hanPoints.some((p) => p.enabled);
  locusCtx.save();
  locusCtx.strokeStyle = anyEnabled ? "#e06d14" : "rgba(224, 109, 20, 0.55)";
  locusCtx.lineWidth = anyEnabled ? 2 : 1.5;
  locusCtx.beginPath();
  hanPoints.forEach((hp, idx) => {
    if (idx === 0) locusCtx.moveTo(hp.x, hp.y);
    else locusCtx.lineTo(hp.x, hp.y);
  });
  locusCtx.stroke();
  locusCtx.restore();

  const shortNames = {
    labial: "순음·ㅏ",
    glottal: "후음·ㆍ",
    semidental: "반치·ㅗ*",
    dental: "치음·ㅓ",
    velar: "아음·ㅡ",
    liquid: "반설·ㅜ*",
    alveolar: "설음·ㅣ",
  };

  locusCtx.font = "600 10px system-ui, -apple-system, sans-serif";
  for (const hp of hanPoints) {
    locusCtx.fillStyle = hp.enabled || !anyEnabled ? "#e06d14" : "rgba(224, 109, 20, 0.45)";
    locusCtx.beginPath();
    locusCtx.arc(hp.x, hp.y, hp.enabled ? 5.5 : 4.5, 0, Math.PI * 2);
    locusCtx.fill();

    if (hp.enabled) {
      locusCtx.strokeStyle = "#fff";
      locusCtx.lineWidth = 1.25;
      locusCtx.stroke();
    }

    locusCtx.fillStyle = hp.enabled || !anyEnabled ? text : textDim;
    locusCtx.textAlign = "center";
    const lbl = shortNames[hp.g.id] || hp.g.koreanName;
    // Place label slightly below the descending curve (avoiding bottom -900 line for 순음)
    const offsetY = hp.g.id === "labial" ? 16 : hp.g.id === "liquid" ? -9 : 15;
    locusCtx.fillText(lbl, hp.x, hp.y + offsetY);
  }
}

function renderLocusTable() {
  locusTableBody.innerHTML = "";
  for (const g of CONSONANT_GROUPS) {
    const st = groupState.get(g.id);
    const tr = document.createElement("tr");

    // 1. Use checkbox
    const tdUse = document.createElement("td");
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = st.enabled;
    chk.setAttribute("aria-label", `Enable override for ${g.koreanName}`);
    chk.addEventListener("change", () => {
      st.enabled = chk.checked;
      activeLocusPreset = "custom";
      syncUseAllCheckbox();
      updateLocusPresetButtons();
      updateByteReadout(g);
      drawLocusPlot();
    });
    tdUse.appendChild(chk);

    // 2. Sticky row header: Group name
    const thGroup = document.createElement("th");
    thGroup.scope = "row";
    thGroup.textContent = `${g.koreanName} (${g.hanja}) ${g.consonants}`;

    // 3. SAM phonemes
    const tdSam = document.createElement("td");
    tdSam.textContent = g.samPhonemeLabel;
    tdSam.title = g.samBaselineNote;

    // 4. Han vowel
    const tdVowel = document.createElement("td");
    tdVowel.textContent = g.hanVowel;
    if (g.uncertain) {
      const span = document.createElement("span");
      span.className = "uncertain-tag";
      span.textContent = "未解明";
      tdVowel.appendChild(span);
    }

    // 5. F1 input
    const tdF1 = document.createElement("td");
    const f1Input = document.createElement("input");
    f1Input.type = "number";
    f1Input.min = "80";
    f1Input.max = "1500";
    f1Input.step = "10";
    f1Input.placeholder = String(g.samBaselineF1Hz);
    f1Input.value = st.f1Hz === null ? "" : String(st.f1Hz);
    f1Input.setAttribute("aria-label", `${g.koreanName} F1 Hz`);
    f1Input.addEventListener("input", () => {
      st.f1Hz = f1Input.value === "" ? null : Number(f1Input.value);
      activeLocusPreset = "custom";
      updateLocusPresetButtons();
      updateByteReadout(g);
      drawLocusPlot();
    });
    tdF1.appendChild(f1Input);

    // 6. F2 input
    const tdF2 = document.createElement("td");
    const f2Input = document.createElement("input");
    f2Input.type = "number";
    f2Input.min = "400";
    f2Input.max = "3600";
    f2Input.step = "10";
    f2Input.placeholder = String(g.samBaselineF2Hz);
    f2Input.value = st.f2Hz === null ? "" : String(st.f2Hz);
    f2Input.setAttribute("aria-label", `${g.koreanName} F2 Hz`);
    f2Input.addEventListener("input", () => {
      st.f2Hz = f2Input.value === "" ? null : Number(f2Input.value);
      activeLocusPreset = "custom";
      updateLocusPresetButtons();
      updateByteReadout(g);
      drawLocusPlot();
    });
    tdF2.appendChild(f2Input);

    // 7. Live SAM byte readout
    const tdByte = document.createElement("td");
    tdByte.className = "locus-byte-cell";

    tr.append(tdUse, thGroup, tdSam, tdVowel, tdF1, tdF2, tdByte);
    locusTableBody.appendChild(tr);
    groupRowEls.set(g.id, { chk, f1Input, f2Input, byteCell: tdByte });
    updateByteReadout(g);
  }
  syncUseAllCheckbox();
}

function syncUseAllCheckbox() {
  if (!locusUseAllEl) return;
  const total = CONSONANT_GROUPS.length;
  let enabledCount = 0;
  for (const g of CONSONANT_GROUPS) {
    if (groupState.get(g.id).enabled) enabledCount++;
  }
  locusUseAllEl.checked = enabledCount === total;
  locusUseAllEl.indeterminate = enabledCount > 0 && enabledCount < total;
}

if (locusUseAllEl) {
  locusUseAllEl.addEventListener("change", () => {
    const nextEnabled = locusUseAllEl.checked;
    for (const g of CONSONANT_GROUPS) {
      const st = groupState.get(g.id);
      st.enabled = nextEnabled;
      const els = groupRowEls.get(g.id);
      if (els) {
        els.chk.checked = nextEnabled;
        updateByteReadout(g);
      }
    }
    activeLocusPreset = nextEnabled ? "custom" : "sam";
    syncUseAllCheckbox();
    updateLocusPresetButtons();
    drawLocusPlot();
  });
}

function updateLocusPresetButtons() {
  document.querySelectorAll(".locus-preset-btn").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.locus === activeLocusPreset ? "true" : "false");
  });
}

function applyLocusPresetUi(preset) {
  activeLocusPreset = preset;
  for (const g of CONSONANT_GROUPS) {
    const st = groupState.get(g.id);
    if (preset === "sam") {
      st.enabled = false;
      st.f1Hz = g.hanF1Hz;
      st.f2Hz = g.hanF2Hz;
    } else if (preset === "han-full") {
      st.enabled = true;
      st.f1Hz = g.hanF1Hz;
      st.f2Hz = g.hanF2Hz;
    } else if (preset === "han-f2") {
      st.enabled = true;
      st.f1Hz = null;
      st.f2Hz = g.hanF2Hz;
    } else if (preset === "han-f1") {
      st.enabled = true;
      st.f1Hz = g.hanF1Hz;
      st.f2Hz = null;
    }
    const els = groupRowEls.get(g.id);
    if (els) {
      els.chk.checked = st.enabled;
      els.f1Input.value = st.f1Hz === null ? "" : String(st.f1Hz);
      els.f2Input.value = st.f2Hz === null ? "" : String(st.f2Hz);
      updateByteReadout(g);
    }
  }
  syncUseAllCheckbox();
  updateLocusPresetButtons();
  drawLocusPlot();
}

document.querySelectorAll(".locus-preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => applyLocusPresetUi(btn.dataset.locus));
});

// Populate CV / VC minimal-pair contrast stimuli chips
for (const stim of CONTRAST_STIMULI) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "preset-btn";
  btn.textContent = `${stim.kind}: ${stim.label}`;
  btn.title = `${stim.description} (${stim.phonemes})`;
  btn.addEventListener("click", () => {
    inputEl.value = stim.phonemes;
    phoneticEl.checked = true;
    inputEl.focus();
    setStatus(`Loaded ${stim.kind} contrast stimulus: ${stim.label} (${stim.phonemes})`, "ok");
  });
  contrastStimuliEl.appendChild(btn);
}

function synthesizeForContrast(overrides) {
  const selected = getSelectedMode();
  const mode = selected === "neural" ? "klatt" : selected;
  const text = inputEl.value;
  const phonetic = phoneticEl.checked;
  const params = getParams();
  const out = synthesizeWithMode(
    text,
    phonetic,
    params,
    mode,
    undefined,
    { outputSampleRate: 44_100 },
    overrides,
  );
  const samples =
    out.enhancedF32 ?? pcmU8ToFloat32(out.pcmU8 ?? new Uint8Array(0));
  const rate = out.enhancedF32 ? out.sampleRate : NATIVE_SAMPLE_RATE;
  return { out, mode, samples, rate };
}

playABtn.addEventListener("click", () => {
  try {
    const a = synthesizeForContrast(undefined);
    phonemeEl.textContent = a.out.phonemes || "(empty)";
    drawWaveform(a.samples);
    playBuffer(a.samples, a.rate);
    fixPhoneticBtn.hidden = true;
    setStatus(`Playing A (SAM Baseline, ${a.mode}).`, "ok");
  } catch (err) {
    handleSynthesisError(err, inputEl.value, phoneticEl.checked);
  }
});

playBBtn.addEventListener("click", () => {
  try {
    const ov = getActiveOverrides();
    if (!ov) {
      setStatus("No consonant F1/F2 override enabled — select a Han preset or check a group row.", "error");
      return;
    }
    const b = synthesizeForContrast(ov);
    phonemeEl.textContent = b.out.phonemes || "(empty)";
    drawWaveform(b.samples);
    playBuffer(b.samples, b.rate);
    fixPhoneticBtn.hidden = true;
    setStatus(`Playing B (Substituted: ${activeLocusPreset}, ${b.mode}).`, "ok");
  } catch (err) {
    handleSynthesisError(err, inputEl.value, phoneticEl.checked);
  }
});

playAbBtn.addEventListener("click", () => {
  try {
    const ov = getActiveOverrides();
    if (!ov) {
      setStatus("Enable a Han preset or at least one consonant group row first.", "error");
      return;
    }
    const a = synthesizeForContrast(undefined);
    const b = synthesizeForContrast(ov);
    const gap = Math.round(a.rate * 0.4);
    const combined = new Float32Array(a.samples.length + gap + b.samples.length);
    combined.set(a.samples, 0);
    combined.set(b.samples, a.samples.length + gap);

    phonemeEl.textContent = a.out.phonemes || "(empty)";
    const metrics = computeMetrics(combined, a.rate);
    metricDuration.textContent = `${Math.round(metrics.durationMs)} ms`;
    metricRate.textContent = `${a.rate.toLocaleString()} Hz`;
    metricMode.textContent = `${a.mode} A→B`;
    metricPeak.textContent = metrics.peak.toFixed(3);
    metricDc.textContent = metrics.dc.toFixed(4);

    drawWaveform(combined);
    playBuffer(combined, a.rate);
    fixPhoneticBtn.hidden = true;
    setStatus(`Playing A (SAM) → 400 ms gap → B (${activeLocusPreset}) in ${a.mode}.`, "ok");
  } catch (err) {
    handleSynthesisError(err, inputEl.value, phoneticEl.checked);
  }
});

copyLocusJsonBtn.addEventListener("click", async () => {
  const payload = {
    source: "http://localhost:8080/Formants/locusXMX/index.html",
    mode: getSelectedMode(),
    voice: getParams(),
    phonetic: phoneticEl.checked,
    input: inputEl.value,
    locusPreset: activeLocusPreset,
    groups: CONSONANT_GROUPS.map((g) => ({
      id: g.id,
      korean: g.koreanName,
      hanVowel: g.hanVowel,
      ...groupState.get(g.id),
    })),
  };
  const json = JSON.stringify(payload, null, 2);
  try {
    await navigator.clipboard.writeText(json);
    setStatus("Copied Experiment #3 locus JSON config to clipboard.", "ok");
  } catch {
    setStatus("Clipboard unavailable — config logged to console.", "ok");
    console.log(json);
  }
});

renderLocusTable();
drawLocusPlot();
drawWaveform(new Float32Array(0));
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  drawWaveform(new Float32Array(0));
  drawLocusPlot();
});
