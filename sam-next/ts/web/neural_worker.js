const KOKORO_WEB_CDN =
  "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
const NEURAL_MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

let kokoroModule = null;
let cachedTts = null;
let cachedKey = null;
let cachedDevice = null;
let cachedDtype = null;

async function hasWebGpu() {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    return false;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    return adapter !== null;
  } catch {
    return false;
  }
}

async function getKokoroModule() {
  if (!kokoroModule) {
    kokoroModule = await import(KOKORO_WEB_CDN);
  }
  return kokoroModule;
}

async function ensureModelLoaded(dtype = "q8", device = "auto") {
  const wantWebGpu =
    device === "webgpu" || (device === "auto" && (await hasWebGpu()));
  const primaryDevice = wantWebGpu ? "webgpu" : "wasm";
  const primaryDtype =
    primaryDevice === "wasm" && dtype === "fp32" ? "q8" : dtype;

  const targetKey = `${primaryDevice}:${primaryDtype}`;
  if (cachedTts && cachedKey === targetKey) {
    return {
      tts: cachedTts,
      activeDevice: cachedDevice,
      activeDtype: cachedDtype,
    };
  }

  const { KokoroTTS } = await getKokoroModule();
  const progressCallback = (p) => {
    self.postMessage({
      type: "progress",
      status: p?.status ?? "loading",
      file: p?.file,
      progress: typeof p?.progress === "number" ? p.progress : undefined,
      loaded: typeof p?.loaded === "number" ? p.loaded : undefined,
      total: typeof p?.total === "number" ? p.total : undefined,
    });
  };

  try {
    const tts = await KokoroTTS.from_pretrained(NEURAL_MODEL_ID, {
      dtype: primaryDtype,
      device: primaryDevice,
      progress_callback: progressCallback,
    });
    cachedTts = tts;
    cachedKey = targetKey;
    cachedDevice = primaryDevice;
    cachedDtype = primaryDtype;
    return {
      tts,
      activeDevice: primaryDevice,
      activeDtype: primaryDtype,
    };
  } catch (primaryErr) {
    if (primaryDevice !== "webgpu") {
      throw primaryErr;
    }
    const fallbackDtype = dtype === "fp32" ? "q8" : dtype;
    const fallbackKey = `wasm:${fallbackDtype}`;
    self.postMessage({
      type: "progress",
      status: "fallback",
      file: `WebGPU unavailable (${primaryErr?.message || primaryErr}); falling back to WASM (${fallbackDtype})`,
    });
    const tts = await KokoroTTS.from_pretrained(NEURAL_MODEL_ID, {
      dtype: fallbackDtype,
      device: "wasm",
      progress_callback: progressCallback,
    });
    cachedTts = tts;
    cachedKey = fallbackKey;
    cachedDevice = "wasm";
    cachedDtype = fallbackDtype;
    return {
      tts,
      activeDevice: "wasm",
      activeDtype: fallbackDtype,
    };
  }
}

self.addEventListener("message", async (event) => {
  const msg = event.data || {};
  const { id, type } = msg;

  try {
    if (type === "load") {
      const { activeDevice, activeDtype } = await ensureModelLoaded(
        msg.dtype || "q8",
        msg.device || "auto",
      );
      self.postMessage({
        type: "loaded",
        id,
        activeDevice,
        activeDtype,
      });
      return;
    }

    if (type === "generate") {
      const text = String(msg.text ?? "").trim();
      if (!text) {
        throw new Error("Input text is empty.");
      }
      const { tts, activeDevice, activeDtype } = await ensureModelLoaded(
        msg.dtype || "q8",
        msg.device || "auto",
      );
      const output = await tts.generate(text, {
        voice: msg.voice || "af_heart",
        speed: typeof msg.speed === "number" ? msg.speed : 1.0,
      });
      const raw = output?.audio;
      const audio = raw instanceof Float32Array ? new Float32Array(raw) : Float32Array.from(raw || []);
      const samplingRate =
        typeof output?.sampling_rate === "number" ? output.sampling_rate : 24_000;

      self.postMessage(
        {
          type: "result",
          id,
          audio,
          samplingRate,
          activeDevice,
          activeDtype,
        },
        [audio.buffer],
      );
      return;
    }

    throw new Error(`Unknown worker message type: ${type}`);
  } catch (err) {
    self.postMessage({
      type: "error",
      id,
      message: err instanceof Error ? err.message : String(err),
    });
  }
});
