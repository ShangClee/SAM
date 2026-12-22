#!/usr/bin/env node
/**
 * Local Kokoro-82M ONNX neural TTS helper for sam-next CLI.
 *
 * Usage:
 *   node sam-next/scripts/neural_tts.mjs --out out.wav [--voice af_heart] [--dtype q8] [--speed 1.0] [--text "..."]
 * Reads text from stdin if --text is omitted.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeWavI16 } from "../ts/dist/audio.js";
import { NEURAL_MODEL_ID, NEURAL_SAMPLE_RATE } from "../ts/dist/neural.js";

function parseArgs(argv) {
  const opts = {
    out: "",
    voice: "af_heart",
    dtype: "q8",
    speed: 1.0,
    text: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out" && i + 1 < argv.length) opts.out = argv[++i];
    else if (arg === "--voice" && i + 1 < argv.length) opts.voice = argv[++i];
    else if (arg === "--dtype" && i + 1 < argv.length) opts.dtype = argv[++i];
    else if (arg === "--speed" && i + 1 < argv.length) opts.speed = Number(argv[++i]);
    else if (arg === "--text" && i + 1 < argv.length) opts.text = argv[++i];
  }
  return opts;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.out) {
    console.error("Error: --out <wav-path> is required.");
    process.exit(2);
  }

  const text = (opts.text || (await readStdin())).trim();
  if (!text) {
    console.error("Error: input text is empty.");
    process.exit(2);
  }

  let KokoroTTS;
  try {
    const mod = await import("kokoro-js");
    KokoroTTS = mod.KokoroTTS;
  } catch {
    console.error(
      "kokoro-js is not installed locally. Install it with:\n" +
        "  npm --prefix sam-next/ts install --no-save kokoro-js\n" +
        "Or use the browser web app (Neural TTS mode loads Kokoro-82M automatically with caching).",
    );
    process.exit(3);
  }

  const tts = await KokoroTTS.from_pretrained(NEURAL_MODEL_ID, {
    dtype: opts.dtype || "q8",
    device: "cpu",
  });
  const result = await tts.generate(text, {
    voice: opts.voice || "af_heart",
    speed: Number.isFinite(opts.speed) && opts.speed > 0 ? opts.speed : 1.0,
  });

  const audio =
    result.audio instanceof Float32Array
      ? result.audio
      : Float32Array.from(result.audio);
  const sampleRate =
    typeof result.sampling_rate === "number"
      ? result.sampling_rate
      : NEURAL_SAMPLE_RATE;

  const wavBuf = Buffer.from(encodeWavI16(audio, sampleRate));
  const outPath = path.resolve(opts.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, wavBuf);
  const selfDir = path.dirname(fileURLToPath(import.meta.url));
  void selfDir;
  console.log(`Wrote ${outPath} (${wavBuf.length} bytes, ${sampleRate} Hz, voice: ${opts.voice})`);
}

main().catch((err) => {
  console.error(`Neural TTS failed: ${err?.message || err}`);
  process.exit(1);
});
