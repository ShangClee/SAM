import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { encodeWavI16, encodeWavU8, synthesizeKorean } from "./index.js";
function printHelp() {
    console.log(`한국어 SAM (ko-sam) — Non-Neural Pure DSP Speech Synthesizer

Usage:
  node dist/cli.js [options] "한국어 텍스트"

Options:
  -o, --wav <path>          Output WAV path (default: ko_sam_out.wav)
  -e, --engine <name>       klatt (44.1 kHz 16-bit) | sam82 (22.05 kHz 8-bit)
  -t, --theory <name>       han-sejong | han-pure-900 | sam-locus
      --frame-ms <n>        Frame step in ms (6..18, default 10)
      --f0 <hz>             Base pitch F0 in Hz (75..260, default 125)
      --cv-ms <n>           CV onset2 transition ms (10..80, default 40)
      --vc-ms <n>           VC coda1 transition ms (10..80, unlocks symmetry)
      --weight <0..1>       Pseudo-vowel weight (default 1.0)
      --no-phonology        Disable Korean phonological rules
      --sing                Flat pitch singing mode
      --dump-frames         Print 10 ms frame timeline table to stdout
  -h, --help                Show this help message
`);
}
function main() {
    const args = process.argv.slice(2);
    let outPath = "ko_sam_out.wav";
    let dumpFrames = false;
    const opts = {};
    const textParts = [];
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "-h" || a === "--help") {
            printHelp();
            return;
        }
        else if (a === "-o" || a === "--wav") {
            outPath = args[++i] ?? outPath;
        }
        else if (a === "-e" || a === "--engine") {
            const v = args[++i];
            if (v !== "klatt" && v !== "sam82") {
                throw new Error(`Invalid engine: ${v} (expected klatt or sam82)`);
            }
            opts.engine = v;
        }
        else if (a === "-t" || a === "--theory") {
            const v = args[++i];
            if (v !== "han-sejong" && v !== "han-pure-900" && v !== "sam-locus") {
                throw new Error(`Invalid theory: ${v}`);
            }
            opts.theory = v;
        }
        else if (a === "--frame-ms") {
            opts.frameMs = Number(args[++i]);
        }
        else if (a === "--f0") {
            opts.baseF0 = Number(args[++i]);
        }
        else if (a === "--cv-ms") {
            opts.cvTransitionMs = Number(args[++i]);
        }
        else if (a === "--vc-ms") {
            opts.vcTransitionMs = Number(args[++i]);
            opts.lockSymmetry = false;
        }
        else if (a === "--weight") {
            opts.pseudoVowelWeight = Number(args[++i]);
        }
        else if (a === "--no-phonology") {
            opts.applyPhonology = false;
        }
        else if (a === "--sing") {
            opts.singMode = true;
        }
        else if (a === "--dump-frames") {
            dumpFrames = true;
        }
        else if (a.startsWith("-")) {
            throw new Error(`Unknown flag: ${a}`);
        }
        else {
            textParts.push(a);
        }
    }
    const text = textParts.join(" ").trim();
    if (!text) {
        printHelp();
        process.exitCode = 1;
        return;
    }
    const result = synthesizeKorean(text, opts);
    const wavBuf = result.options.engine === "sam82" && result.samplesU8
        ? encodeWavU8(result.samplesU8, result.sampleRate)
        : encodeWavI16(result.samplesF32, result.sampleRate);
    const absOut = resolve(outPath);
    writeFileSync(absOut, new Uint8Array(wavBuf));
    const surface = result.syllables.map((s) => s.surfaceChar).join("");
    console.log(`Input:    ${result.inputText}`);
    console.log(`Surface:  ${surface} (${result.syllables.length} syllables)`);
    console.log(`Engine:   ${result.options.engine} | Theory: ${result.options.theory} | ${result.sampleRate} Hz`);
    console.log(`Duration: ${result.durationSec.toFixed(3)} s (${result.frames.length} frames × ${result.options.frameMs} ms)`);
    console.log(`Peak:     ${result.peak.toFixed(4)} | DC: ${result.dcOffset.toFixed(6)}`);
    console.log(`Wrote:    ${absOut} (${wavBuf.byteLength} bytes)`);
    if (result.phonologyLogs.length > 0) {
        console.log("Phonology:");
        for (const log of result.phonologyLogs) {
            console.log(`  - [${log.rule}] ${log.before} → ${log.after} (${log.detail})`);
        }
    }
    if (dumpFrames) {
        console.log("\nIdx | Time | Syl | Stage   | Jamo | PV | F0    | F1   | F2   | F3   | SAM(1,2,3)   | AV   | AH   | AF");
        for (const f of result.frames) {
            console.log(`${String(f.frameIndex).padStart(3)} | ${String(f.timeMs).padStart(4)} | ${f.syllableChar.padEnd(2)}  | ${f.stage.padEnd(7)} | ${(f.jamo || "-").padEnd(2)}   | ${(f.pseudoVowel || "-").padEnd(1)}  | ${f.f0.toFixed(1).padStart(5)} | ${Math.round(f.f1).toString().padStart(4)} | ${Math.round(f.f2).toString().padStart(4)} | ${Math.round(f.f3).toString().padStart(4)} | (${String(f.samF1).padStart(2)},${String(f.samF2).padStart(3)},${String(f.samF3).padStart(3)}) | ${f.av.toFixed(2)} | ${f.ah.toFixed(2)} | ${f.af.toFixed(2)}`);
        }
    }
}
main();
