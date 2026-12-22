import { DEFAULT_ENHANCE_OPTIONS, KLATT_ENHANCE_OPTIONS, NATIVE_SAMPLE_RATE, encodeWavI16, encodeWavU8, enhanceAudio, enhanceFloat32, enhanceFloat32WithRate, } from "./audio.js";
import { SamError } from "./error.js";
import { KLATT_SAMPLE_RATE, KlattSynth } from "./klatt.js";
import { normalizeText } from "./pronunciation.js";
import { enhanceProsody } from "./prosody.js";
import { textToPhonemes } from "./reciter.js";
import { RenderState } from "./render.js";
import { FLAGS, FLAGS2, PHONEME_LENGTH_TABLE, PHONEME_STRESSED_LENGTH_TABLE, SIGN_INPUT_TABLE1, SIGN_INPUT_TABLE2, STRESS_INPUT_TABLE, } from "./tabs.js";
export class SamPipeline {
    input = new Uint8Array(256);
    stress = new Uint8Array(256);
    phonemeLength = new Uint8Array(256);
    phonemeIndex = new Uint8Array(256);
    renderState;
    constructor(phoneticInput, speed, pitch, mouth, throat, singmode, bufferBytes, formantOverrides) {
        const limit = Math.min(phoneticInput.length, 254);
        for (let i = 0; i < limit; i++) {
            this.input[i] = phoneticInput.charCodeAt(i) & 0xff;
        }
        this.input[limit] = 0x9b;
        this.renderState = new RenderState(speed, pitch, mouth, throat, singmode, bufferBytes, formantOverrides);
        this.phonemeIndex[255] = 32;
    }
    static prepare(phoneticInput, speed, pitch, mouth, throat, singmode, bufferBytes, formantOverrides) {
        const pipe = new SamPipeline(phoneticInput, speed, pitch, mouth, throat, singmode, bufferBytes, formantOverrides);
        pipe.parser1();
        pipe.parser2();
        pipe.copyStress();
        pipe.setPhonemeLength();
        pipe.adjustLengths();
        pipe.code41240();
        for (let idx = 0; idx < 256; idx++) {
            if (pipe.phonemeIndex[idx] > 80) {
                pipe.phonemeIndex[idx] = 255;
                break;
            }
        }
        pipe.insertBreath();
        return pipe;
    }
    static synthesizePhonemes(phoneticInput, speed, pitch, mouth, throat, singmode, bufferBytes = 0, formantOverrides) {
        const pipe = SamPipeline.prepare(phoneticInput, speed, pitch, mouth, throat, singmode, bufferBytes, formantOverrides);
        pipe.prepareOutput(false);
        return pipe.renderState.getSamples();
    }
    static synthesizePhonemesEnhanced(phoneticInput, speed, pitch, mouth, throat, singmode, formantOverrides) {
        const pipe = SamPipeline.prepare(phoneticInput, speed, pitch, mouth, throat, singmode, 0, formantOverrides);
        pipe.prepareOutput(true);
        return pipe.renderState.getEnhancedSamples();
    }
    static synthesizePhonemesKlatt(phoneticInput, speed, pitch, mouth, throat, singmode, isQuestion, formantOverrides) {
        const pipe = SamPipeline.prepare(phoneticInput, speed, pitch, mouth, throat, singmode, 0, formantOverrides);
        const synth = new KlattSynth();
        const out = [];
        pipe.prepareOutputKlatt(synth, throat, speed, singmode, isQuestion, out);
        return Float32Array.from(out);
    }
    insert(position, ph, len, stressVal) {
        const pos = position & 0xff;
        if (pos <= 253) {
            for (let i = 253; i >= pos; i--) {
                this.phonemeIndex[i + 1] = this.phonemeIndex[i];
                this.phonemeLength[i + 1] = this.phonemeLength[i];
                this.stress[i + 1] = this.stress[i];
            }
        }
        this.phonemeIndex[pos] = ph & 0xff;
        this.phonemeLength[pos] = len & 0xff;
        this.stress[pos] = stressVal & 0xff;
    }
    parser1() {
        this.stress.fill(0);
        let x = 0;
        let position = 0;
        while (true) {
            const sign1 = this.input[x];
            if (sign1 === 0x9b) {
                this.phonemeIndex[position] = 255;
                return;
            }
            x++;
            const sign2 = this.input[x];
            let matched = false;
            for (let y = 0; y < 81; y++) {
                if (SIGN_INPUT_TABLE1[y] === sign1) {
                    const s2 = SIGN_INPUT_TABLE2[y];
                    if (s2 !== 0x2a && s2 === sign2) {
                        this.phonemeIndex[position] = y;
                        position++;
                        x++;
                        matched = true;
                        break;
                    }
                }
            }
            if (matched)
                continue;
            for (let y = 0; y < 81; y++) {
                if (SIGN_INPUT_TABLE2[y] === 0x2a && SIGN_INPUT_TABLE1[y] === sign1) {
                    this.phonemeIndex[position] = y;
                    position++;
                    matched = true;
                    break;
                }
            }
            if (matched)
                continue;
            let stressVal = 8;
            while (stressVal > 0 && sign1 !== STRESS_INPUT_TABLE[stressVal]) {
                stressVal--;
            }
            if (stressVal === 0) {
                throw SamError.parse(x - 1, `Unknown phoneme or symbol '${String.fromCharCode(sign1)}'`);
            }
            if (position > 0) {
                this.stress[position - 1] = stressVal;
            }
        }
    }
    parser2() {
        let pos = 0;
        while (true) {
            const x = pos;
            const a = this.phonemeIndex[pos];
            if (a === 0) {
                pos = (pos + 1) & 0xff;
                continue;
            }
            if (a === 255)
                return;
            if ((FLAGS[a] & 16) !== 0) {
                const st = this.stress[pos];
                const glide = (FLAGS[a] & 32) === 0 ? 20 : 21;
                this.insert((pos + 1) & 0xff, glide, 0, st);
                pos = this.applyUwAndAffricates(pos, x);
                continue;
            }
            if (a === 78) {
                const st = this.stress[x];
                this.phonemeIndex[x] = 13;
                this.insert((x + 1) & 0xff, 24, 0, st);
                pos = (pos + 1) & 0xff;
                continue;
            }
            if (a === 79) {
                const st = this.stress[x];
                this.phonemeIndex[x] = 13;
                this.insert((x + 1) & 0xff, 27, 0, st);
                pos = (pos + 1) & 0xff;
                continue;
            }
            if (a === 80) {
                const st = this.stress[x];
                this.phonemeIndex[x] = 13;
                this.insert((x + 1) & 0xff, 28, 0, st);
                pos = (pos + 1) & 0xff;
                continue;
            }
            if ((FLAGS[a] & 128) !== 0 && this.stress[x] !== 0) {
                const p1 = (x + 1) & 0xff;
                if (this.phonemeIndex[p1] === 0) {
                    const p2 = (p1 + 1) & 0xff;
                    const nextPh = this.phonemeIndex[p2];
                    const isVowel = nextPh !== 255 && (FLAGS[nextPh] & 128) !== 0;
                    if (isVowel && this.stress[p2] !== 0) {
                        this.insert(p2, 31, 0, 0);
                        pos = (pos + 1) & 0xff;
                        continue;
                    }
                }
            }
            if (a === 23) {
                const prevPos = (pos - 1) & 0xff;
                const prev = this.phonemeIndex[prevPos];
                if (prev === 69) {
                    this.phonemeIndex[prevPos] = 42;
                    pos = this.applyAffricatesAndDx(pos, prevPos, a, true);
                    continue;
                }
                if (prev === 57) {
                    this.phonemeIndex[prevPos] = 44;
                    pos = this.applyAffricatesAndDx(pos, prevPos, a, false);
                    continue;
                }
                if ((FLAGS[prev] & 128) !== 0) {
                    this.phonemeIndex[pos] = 18;
                }
                pos = (pos + 1) & 0xff;
                continue;
            }
            if (a === 24) {
                if ((FLAGS[this.phonemeIndex[(pos - 1) & 0xff]] & 128) !== 0) {
                    this.phonemeIndex[x] = 19;
                }
                pos = (pos + 1) & 0xff;
                continue;
            }
            if (a === 32) {
                if (this.phonemeIndex[(pos - 1) & 0xff] === 60) {
                    this.phonemeIndex[pos] = 38;
                }
                pos = (pos + 1) & 0xff;
                continue;
            }
            if (a === 72) {
                const nextPh = this.phonemeIndex[(pos + 1) & 0xff];
                if (nextPh === 255 || (FLAGS[nextPh] & 32) === 0) {
                    this.phonemeIndex[pos] = 75;
                }
            }
            else if (a === 60) {
                const nextPh = this.phonemeIndex[(pos + 1) & 0xff];
                if (nextPh === 255 || (FLAGS[nextPh] & 32) !== 0) {
                    pos = (pos + 1) & 0xff;
                    continue;
                }
                this.phonemeIndex[pos] = 63;
                pos = (pos + 1) & 0xff;
                continue;
            }
            const curY = this.phonemeIndex[pos];
            if ((FLAGS[curY] & 1) !== 0) {
                if (this.phonemeIndex[(pos - 1) & 0xff] === 32) {
                    this.phonemeIndex[pos] = (curY - 12) & 0xff;
                    pos = (pos + 1) & 0xff;
                    continue;
                }
                pos = this.applyDx(pos, x, curY);
                continue;
            }
            pos = this.applyUwAndAffricates(pos, x);
        }
    }
    applyUwAndAffricates(pos, x) {
        const a = this.phonemeIndex[x];
        if (a === 53) {
            const prev = this.phonemeIndex[(x - 1) & 0xff];
            const f2 = prev < FLAGS2.length ? FLAGS2[prev] : 0;
            if ((f2 & 4) !== 0) {
                this.phonemeIndex[x] = 16;
            }
            return (pos + 1) & 0xff;
        }
        return this.applyAffricatesAndDx(pos, x, a, true);
    }
    applyAffricatesAndDx(pos, x, a, checkCh) {
        if (checkCh && a === 42) {
            this.insert((x + 1) & 0xff, (a + 1) & 0xff, 0, this.stress[x]);
            return (pos + 1) & 0xff;
        }
        if (a === 44) {
            this.insert((x + 1) & 0xff, (a + 1) & 0xff, 0, this.stress[x]);
            return (pos + 1) & 0xff;
        }
        return this.applyDx(pos, x, a);
    }
    applyDx(pos, x, a) {
        if (a !== 69 && a !== 57)
            return (pos + 1) & 0xff;
        if ((FLAGS[this.phonemeIndex[(x - 1) & 0xff]] & 128) === 0) {
            return (pos + 1) & 0xff;
        }
        const nx = (x + 1) & 0xff;
        const nextA = this.phonemeIndex[nx];
        if (nextA !== 0) {
            if (nextA !== 255 &&
                (FLAGS[nextA] & 128) !== 0 &&
                this.stress[nx] === 0) {
                this.phonemeIndex[pos] = 30;
            }
        }
        else {
            const afterPause = this.phonemeIndex[(nx + 1) & 0xff];
            if (afterPause !== 255 && (FLAGS[afterPause] & 128) !== 0) {
                this.phonemeIndex[pos] = 30;
            }
        }
        return (pos + 1) & 0xff;
    }
    copyStress() {
        let pos = 0;
        while (true) {
            const y = this.phonemeIndex[pos];
            if (y === 255)
                return;
            if ((FLAGS[y] & 64) !== 0) {
                const nextY = this.phonemeIndex[(pos + 1) & 0xff];
                if (nextY !== 255 && (FLAGS[nextY] & 128) !== 0) {
                    const st = this.stress[(pos + 1) & 0xff];
                    if (st !== 0 && (st & 128) === 0) {
                        this.stress[pos] = (st + 1) & 0xff;
                    }
                }
            }
            pos = (pos + 1) & 0xff;
        }
    }
    setPhonemeLength() {
        let pos = 0;
        while (this.phonemeIndex[pos] !== 255) {
            const ph = this.phonemeIndex[pos];
            const st = this.stress[pos];
            this.phonemeLength[pos] =
                st === 0 || (st & 128) !== 0
                    ? PHONEME_LENGTH_TABLE[ph]
                    : PHONEME_STRESSED_LENGTH_TABLE[ph];
            pos++;
        }
    }
    adjustLengths() {
        let x = 0;
        while (true) {
            const index = this.phonemeIndex[x];
            if (index === 255)
                break;
            const f2 = index < FLAGS2.length ? FLAGS2[index] : 0;
            if ((f2 & 1) === 0) {
                x = (x + 1) & 0xff;
                continue;
            }
            const loopIndex = x;
            let hitStart = false;
            while (true) {
                x = (x - 1) & 0xff;
                if (x === 0) {
                    hitStart = true;
                    break;
                }
                const prev = this.phonemeIndex[x];
                if (prev !== 255 && (FLAGS[prev] & 128) !== 0)
                    break;
            }
            if (hitStart)
                break;
            while (true) {
                const ph = this.phonemeIndex[x];
                const pf2 = ph < FLAGS2.length ? FLAGS2[ph] : 0;
                if (ph !== 255 && ((pf2 & 32) === 0 || (FLAGS[ph] & 4) !== 0)) {
                    const len = this.phonemeLength[x];
                    this.phonemeLength[x] = ((len >>> 1) + len + 1) & 0xff;
                }
                x = (x + 1) & 0xff;
                if (x === loopIndex)
                    break;
            }
            x = (x + 1) & 0xff;
        }
        let loopIndex = 0;
        while (true) {
            let cx = loopIndex;
            let index = this.phonemeIndex[cx];
            if (index === 255)
                return;
            if ((FLAGS[index] & 128) !== 0) {
                cx = (cx + 1) & 0xff;
                index = this.phonemeIndex[cx];
                const mem56 = index === 255 ? 65 : FLAGS[index];
                if ((mem56 & 64) === 0) {
                    if (index === 18 || index === 19) {
                        cx = (cx + 1) & 0xff;
                        const nextIdx = this.phonemeIndex[cx];
                        if (nextIdx !== 255 && (FLAGS[nextIdx] & 64) !== 0) {
                            this.phonemeLength[loopIndex] =
                                (this.phonemeLength[loopIndex] - 1) & 0xff;
                        }
                    }
                    loopIndex = (loopIndex + 1) & 0xff;
                    continue;
                }
                if ((mem56 & 4) === 0) {
                    if ((mem56 & 1) !== 0) {
                        const vx = (cx - 1) & 0xff;
                        const dec = this.phonemeLength[vx] >>> 3;
                        this.phonemeLength[vx] = (this.phonemeLength[vx] - dec) & 0xff;
                    }
                    loopIndex = (loopIndex + 1) & 0xff;
                    continue;
                }
                const vx = (cx - 1) & 0xff;
                const a = this.phonemeLength[vx];
                this.phonemeLength[vx] = ((a >>> 2) + a + 1) & 0xff;
                loopIndex = (loopIndex + 1) & 0xff;
                continue;
            }
            const f2 = index < FLAGS2.length ? FLAGS2[index] : 0;
            if ((f2 & 8) !== 0) {
                cx = (cx + 1) & 0xff;
                const nextIdx = this.phonemeIndex[cx];
                const isStop = nextIdx !== 255 && (FLAGS[nextIdx] & 2) !== 0;
                if (isStop) {
                    this.phonemeLength[cx] = 6;
                    this.phonemeLength[(cx - 1) & 0xff] = 5;
                }
                loopIndex = (loopIndex + 1) & 0xff;
                continue;
            }
            if ((FLAGS[index] & 2) !== 0) {
                do {
                    cx = (cx + 1) & 0xff;
                    index = this.phonemeIndex[cx];
                } while (index === 0);
                if (index === 255 || (FLAGS[index] & 2) === 0) {
                    loopIndex = (loopIndex + 1) & 0xff;
                    continue;
                }
                this.phonemeLength[cx] = ((this.phonemeLength[cx] >>> 1) + 1) & 0xff;
                this.phonemeLength[loopIndex] =
                    ((this.phonemeLength[loopIndex] >>> 1) + 1) & 0xff;
                loopIndex = (loopIndex + 1) & 0xff;
                continue;
            }
            if ((f2 & 16) !== 0) {
                const prev = this.phonemeIndex[(cx - 1) & 0xff];
                if ((FLAGS[prev] & 2) !== 0) {
                    this.phonemeLength[cx] = (this.phonemeLength[cx] - 2) & 0xff;
                }
            }
            loopIndex = (loopIndex + 1) & 0xff;
        }
    }
    code41240() {
        let pos = 0;
        while (this.phonemeIndex[pos] !== 255) {
            let x = pos;
            const index = this.phonemeIndex[pos];
            if ((FLAGS[index] & 2) === 0) {
                pos = (pos + 1) & 0xff;
                continue;
            }
            if ((FLAGS[index] & 1) === 0) {
                const st = this.stress[pos];
                this.insert((pos + 1) & 0xff, (index + 1) & 0xff, PHONEME_LENGTH_TABLE[index + 1], st);
                this.insert((pos + 2) & 0xff, (index + 2) & 0xff, PHONEME_LENGTH_TABLE[index + 2], st);
                pos = (pos + 3) & 0xff;
                continue;
            }
            let nextA = 0;
            do {
                x = (x + 1) & 0xff;
                nextA = this.phonemeIndex[x];
            } while (nextA === 0);
            if (nextA !== 255 &&
                ((FLAGS[nextA] & 8) !== 0 || nextA === 36 || nextA === 37)) {
                pos = (pos + 1) & 0xff;
                continue;
            }
            const st = this.stress[pos];
            this.insert((pos + 1) & 0xff, (index + 1) & 0xff, PHONEME_LENGTH_TABLE[index + 1], st);
            this.insert((pos + 2) & 0xff, (index + 2) & 0xff, PHONEME_LENGTH_TABLE[index + 2], st);
            pos = (pos + 3) & 0xff;
        }
    }
    insertBreath() {
        let mem54 = 255;
        let mem55 = 0;
        let mem66 = 0;
        while (true) {
            let x = mem66;
            const index = this.phonemeIndex[x];
            if (index === 255)
                return;
            mem55 = (mem55 + this.phonemeLength[x]) & 0xff;
            if (mem55 < 232) {
                const f2 = index < FLAGS2.length ? FLAGS2[index] : 0;
                if (index !== 254 && (f2 & 1) !== 0) {
                    x = (x + 1) & 0xff;
                    mem55 = 0;
                    this.insert(x, 254, 0, 0);
                    mem66 = (mem66 + 2) & 0xff;
                    continue;
                }
                if (index === 0)
                    mem54 = x;
                mem66 = (mem66 + 1) & 0xff;
                continue;
            }
            let bx = mem54;
            this.phonemeIndex[bx] = 31;
            this.phonemeLength[bx] = 4;
            this.stress[bx] = 0;
            bx = (bx + 1) & 0xff;
            mem55 = 0;
            this.insert(bx, 254, 0, 0);
            bx = (bx + 1) & 0xff;
            mem66 = bx;
        }
    }
    prepareOutputKlatt(synth, throat, speed, singmode, isQuestion, out) {
        let x = 0;
        let y = 0;
        while (true) {
            const a = this.phonemeIndex[x];
            if (a === 255) {
                this.renderState.phonemeIndexOutput[y] = 255;
                const frames = this.renderState.prepareKlattFrames();
                if (frames) {
                    synth.renderChunk(frames, throat, speed, singmode, isQuestion, out);
                }
                return;
            }
            if (a === 254 || y >= 59) {
                if (a === 254)
                    x++;
                this.renderState.phonemeIndexOutput[y] = 255;
                const frames = this.renderState.prepareKlattFrames();
                if (frames) {
                    synth.renderChunk(frames, throat, speed, singmode, isQuestion, out);
                }
                y = 0;
                continue;
            }
            if (a === 0) {
                x++;
                continue;
            }
            this.renderState.phonemeIndexOutput[y] = a;
            this.renderState.phonemeLengthOutput[y] = this.phonemeLength[x];
            this.renderState.stressOutput[y] = this.stress[x];
            x++;
            y++;
        }
    }
    prepareOutput(enhanced) {
        let x = 0;
        let y = 0;
        while (true) {
            const a = this.phonemeIndex[x];
            if (a === 255) {
                this.renderState.phonemeIndexOutput[y] = 255;
                if (enhanced)
                    this.renderState.renderEnhanced();
                else
                    this.renderState.render();
                return;
            }
            if (a === 254 || y >= 59) {
                if (a === 254)
                    x++;
                this.renderState.phonemeIndexOutput[y] = 255;
                if (enhanced)
                    this.renderState.renderEnhanced();
                else
                    this.renderState.render();
                y = 0;
                continue;
            }
            if (a === 0) {
                x++;
                continue;
            }
            this.renderState.phonemeIndexOutput[y] = a;
            this.renderState.phonemeLengthOutput[y] = this.phonemeLength[x];
            this.renderState.stressOutput[y] = this.stress[x];
            x++;
            y++;
        }
    }
}
export function chunkText(text, maxLen = 180) {
    if (text.length <= maxLen || maxLen <= 0)
        return [text];
    const chunks = [];
    let remaining = text.trim();
    while (remaining.length > 0) {
        if (remaining.length <= maxLen) {
            chunks.push(remaining);
            break;
        }
        const window = remaining.slice(0, maxLen);
        let splitAt = -1;
        for (let i = window.length - 1; i >= Math.floor(maxLen / 4); i--) {
            const ch = window[i];
            if (ch === "." || ch === "?" || ch === "!") {
                splitAt = i + 1;
                break;
            }
        }
        if (splitAt < 0) {
            for (let i = window.length - 1; i >= Math.floor(maxLen / 4); i--) {
                const ch = window[i];
                if (ch === "," || ch === ";") {
                    splitAt = i + 1;
                    break;
                }
            }
        }
        if (splitAt < 0) {
            for (let i = window.length - 1; i > 0; i--) {
                if (/\s/.test(window[i])) {
                    splitAt = i;
                    break;
                }
            }
        }
        const cut = splitAt > 0 ? splitAt : Math.max(1, window.length);
        const piece = remaining.slice(0, cut).trim();
        if (piece.length > 0)
            chunks.push(piece);
        remaining = remaining.slice(cut).trim();
    }
    return chunks.length === 0 ? [text] : chunks;
}
function concatUint8(parts, gapSamples) {
    let total = 0;
    for (let i = 0; i < parts.length; i++) {
        if (i > 0)
            total += gapSamples;
        total += parts[i].length;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < parts.length; i++) {
        if (i > 0) {
            out.fill(128, offset, offset + gapSamples);
            offset += gapSamples;
        }
        out.set(parts[i], offset);
        offset += parts[i].length;
    }
    return out;
}
function concatFloat32(parts, gapSamples) {
    let total = 0;
    for (let i = 0; i < parts.length; i++) {
        if (i > 0)
            total += gapSamples;
        total += parts[i].length;
    }
    const out = new Float32Array(total);
    let offset = 0;
    for (let i = 0; i < parts.length; i++) {
        if (i > 0)
            offset += gapSamples;
        out.set(parts[i], offset);
        offset += parts[i].length;
    }
    return out;
}
export function synthesize(text, phonetic = false, params = {
    speed: 72,
    pitch: 64,
    mouth: 128,
    throat: 128,
    singmode: false,
}, formantOverrides) {
    if (text.trim().length === 0)
        throw SamError.emptyInput();
    const bufBytes = params.bufferBytes ?? 0;
    if (!phonetic && text.length > 180) {
        const chunks = chunkText(text, 180);
        const phParts = [];
        const pcmParts = [];
        for (const chunk of chunks) {
            const ph = textToPhonemes(chunk);
            const pcm = SamPipeline.synthesizePhonemes(ph, params.speed, params.pitch, params.mouth, params.throat, params.singmode, bufBytes, formantOverrides);
            phParts.push(ph);
            pcmParts.push(pcm);
        }
        return {
            phonemes: phParts.join(" "),
            pcmU8: concatUint8(pcmParts, 1323),
            sampleRate: NATIVE_SAMPLE_RATE,
        };
    }
    const phonemes = phonetic ? text.toUpperCase() : textToPhonemes(text);
    const pcmU8 = SamPipeline.synthesizePhonemes(phonemes, params.speed, params.pitch, params.mouth, params.throat, params.singmode, bufBytes, formantOverrides);
    return {
        phonemes,
        pcmU8,
        sampleRate: NATIVE_SAMPLE_RATE,
    };
}
export function synthesizeWithMode(text, phonetic, params, mode, pronConfig, enhanceOptions, formantOverrides) {
    if (text.trim().length === 0)
        throw SamError.emptyInput();
    const opts = {
        ...DEFAULT_ENHANCE_OPTIONS,
        ...enhanceOptions,
    };
    if (mode === "original") {
        const res = synthesize(text, phonetic, params, formantOverrides);
        return {
            mode,
            phonemes: res.phonemes,
            pcmU8: res.pcmU8,
            sampleRate: NATIVE_SAMPLE_RATE,
            toWavU8: () => encodeWavU8(res.pcmU8, NATIVE_SAMPLE_RATE),
            toWavI16: () => null,
        };
    }
    if (mode === "enhanced-dsp") {
        const res = synthesize(text, phonetic, params, formantOverrides);
        const enhanced = enhanceAudio(res.pcmU8, opts);
        return {
            mode,
            phonemes: res.phonemes,
            pcmU8: res.pcmU8,
            enhancedF32: enhanced,
            sampleRate: opts.outputSampleRate,
            toWavU8: () => encodeWavU8(res.pcmU8, NATIVE_SAMPLE_RATE),
            toWavI16: () => encodeWavI16(enhanced, opts.outputSampleRate),
        };
    }
    if (mode === "klatt") {
        const klattOpts = {
            ...KLATT_ENHANCE_OPTIONS,
            outputSampleRate: enhanceOptions?.outputSampleRate ?? KLATT_ENHANCE_OPTIONS.outputSampleRate,
        };
        if (phonetic) {
            const ph = enhanceProsody(text.toUpperCase());
            const isQuestion = ph.trimEnd().endsWith("?");
            const rawF32 = SamPipeline.synthesizePhonemesKlatt(ph, params.speed, params.pitch, params.mouth, params.throat, params.singmode, isQuestion, formantOverrides);
            const enhanced = enhanceFloat32WithRate(rawF32, KLATT_SAMPLE_RATE, klattOpts);
            return {
                mode,
                phonemes: ph,
                enhancedF32: enhanced,
                sampleRate: klattOpts.outputSampleRate,
                toWavU8: () => null,
                toWavI16: () => encodeWavI16(enhanced, klattOpts.outputSampleRate),
            };
        }
        const normalized = normalizeText(text, pronConfig);
        const chunks = chunkText(normalized, 180);
        const phParts = [];
        const f32Parts = [];
        for (const chunk of chunks) {
            const isQuestion = chunk.trimEnd().endsWith("?");
            const rawPh = textToPhonemes(chunk);
            const ph = enhanceProsody(rawPh);
            const chunkF32 = SamPipeline.synthesizePhonemesKlatt(ph, params.speed, params.pitch, params.mouth, params.throat, params.singmode, isQuestion, formantOverrides);
            phParts.push(ph);
            f32Parts.push(chunkF32);
        }
        const combined = concatFloat32(f32Parts, 3528);
        const enhanced = enhanceFloat32WithRate(combined, KLATT_SAMPLE_RATE, klattOpts);
        return {
            mode,
            phonemes: phParts.join(" "),
            enhancedF32: enhanced,
            sampleRate: klattOpts.outputSampleRate,
            toWavU8: () => null,
            toWavI16: () => encodeWavI16(enhanced, klattOpts.outputSampleRate),
        };
    }
    // enhanced-full
    if (phonetic) {
        const ph = enhanceProsody(text.toUpperCase());
        const rawF32 = SamPipeline.synthesizePhonemesEnhanced(ph, params.speed, params.pitch, params.mouth, params.throat, params.singmode, formantOverrides);
        const enhanced = enhanceFloat32(rawF32, opts);
        return {
            mode,
            phonemes: ph,
            enhancedF32: enhanced,
            sampleRate: opts.outputSampleRate,
            toWavU8: () => null,
            toWavI16: () => encodeWavI16(enhanced, opts.outputSampleRate),
        };
    }
    const normalized = normalizeText(text, pronConfig);
    const chunks = chunkText(normalized, 180);
    const phParts = [];
    const f32Parts = [];
    for (const chunk of chunks) {
        const rawPh = textToPhonemes(chunk);
        const ph = enhanceProsody(rawPh);
        const chunkF32 = SamPipeline.synthesizePhonemesEnhanced(ph, params.speed, params.pitch, params.mouth, params.throat, params.singmode, formantOverrides);
        phParts.push(ph);
        f32Parts.push(chunkF32);
    }
    const combined = concatFloat32(f32Parts, 1323);
    const enhanced = enhanceFloat32(combined, opts);
    return {
        mode,
        phonemes: phParts.join(" "),
        enhancedF32: enhanced,
        sampleRate: opts.outputSampleRate,
        toWavU8: () => null,
        toWavI16: () => encodeWavI16(enhanced, opts.outputSampleRate),
    };
}
