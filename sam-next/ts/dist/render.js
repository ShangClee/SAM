import { applyFormantOverrides } from "./locus.js";
import { AMPL1DATA, AMPL2DATA, AMPL3DATA, AMPLITUDE_RESCALE, BLEND_RANK, FREQ1DATA, FREQ2DATA, FREQ3DATA, IN_BLEND_LENGTH, OUT_BLEND_LENGTH, RECTANGLE, SAMPLED_CONSONANT_FLAGS, SAMPLE_TABLE, SINUS, TAB47492, TAB48426, } from "./tabs.js";
const TIMETABLE = [
    [162, 167, 167, 127, 128],
    [226, 60, 60, 0, 0],
    [225, 60, 59, 0, 0],
    [200, 0, 0, 54, 55],
    [199, 0, 0, 54, 54],
];
const MOUTH_FORMANTS_5_29 = [
    0, 0, 0, 0, 0, 10, 14, 19, 24, 27, 23, 21, 16, 20, 14, 18, 14, 18, 18, 16, 13,
    15, 11, 18, 14, 11, 9, 6, 6, 6,
];
const THROAT_FORMANTS_5_29 = [
    255, 255, 255, 255, 255, 84, 73, 67, 63, 40, 44, 31, 37, 45, 73, 49, 36, 30,
    51, 37, 29, 69, 24, 50, 30, 24, 83, 46, 54, 86,
];
const MOUTH_FORMANTS_48_53 = [19, 27, 21, 27, 18, 13];
const THROAT_FORMANTS_48_53 = [72, 39, 31, 43, 30, 34];
function toI8(v) {
    return (v << 24) >> 24;
}
/**
 * Bit-exact reproduction of SAM's 8-bit shift-add multiply `(a * b) >> 1`.
 */
function trans(mem39212, mem39213) {
    let m12 = mem39212 & 0xff;
    const m13 = mem39213 & 0xff;
    let m15 = 0;
    let m14 = 0;
    let carry = 0;
    for (let i = 0; i < 8; i++) {
        carry = m12 & 1;
        m12 >>>= 1;
        if (carry !== 0) {
            const sum = m15 + m13;
            m15 = sum & 0xff;
            carry = sum > 255 ? 1 : 0;
        }
        const nextCarry = m15 & 1;
        m15 = ((m15 >>> 1) | (carry !== 0 ? 128 : 0)) & 0xff;
        carry = nextCarry;
    }
    const nextCarry = m14 & 128;
    m14 = ((m14 << 1) | (carry !== 0 ? 1 : 0)) & 0xff;
    carry = nextCarry;
    m15 = ((m15 << 1) | (carry !== 0 ? 1 : 0)) & 0xff;
    return m15;
}
export class RenderState {
    freq1data;
    freq2data;
    freq3data;
    pitches = new Uint8Array(256);
    frequency1 = new Uint8Array(256);
    frequency2 = new Uint8Array(256);
    frequency3 = new Uint8Array(256);
    amplitude1 = new Uint8Array(256);
    amplitude2 = new Uint8Array(256);
    amplitude3 = new Uint8Array(256);
    sampledConsonantFlag = new Uint8Array(256);
    framePhoneme = new Uint8Array(256);
    buffer;
    bufferpos = 0;
    autoGrow;
    oldTimetableIndex = 0;
    enhancedSamples = [];
    rngState = 0x5a4d1982;
    speed;
    pitch;
    singmode;
    phonemeIndexOutput = new Uint8Array(60);
    stressOutput = new Uint8Array(60);
    phonemeLengthOutput = new Uint8Array(60);
    constructor(speed, pitch, mouth, throat, singmode, bufferBytes = 0, formantOverrides) {
        this.freq1data = new Uint8Array(FREQ1DATA);
        this.freq2data = new Uint8Array(FREQ2DATA);
        this.freq3data = new Uint8Array(FREQ3DATA);
        this.speed = speed & 0xff;
        this.pitch = pitch & 0xff;
        this.singmode = singmode;
        this.autoGrow = bufferBytes === 0;
        this.buffer = new Uint8Array(this.autoGrow ? 22_050 * 2 : bufferBytes);
        this.setMouthThroat(mouth & 0xff, throat & 0xff);
        // Apply consonant locus overrides AFTER setMouthThroat so M/N/NX/L/R/LX/RX stay overridden.
        applyFormantOverrides(this.freq1data, this.freq2data, formantOverrides);
    }
    sampleCount() {
        return Math.floor(this.bufferpos / 50);
    }
    getSamples() {
        const len = Math.min(this.sampleCount(), this.buffer.length);
        return this.buffer.slice(0, len);
    }
    getEnhancedSamples() {
        return Float32Array.from(this.enhancedSamples);
    }
    nextNoise() {
        let x = this.rngState >>> 0;
        x ^= (x << 13) >>> 0;
        x ^= x >>> 17;
        x ^= (x << 5) >>> 0;
        this.rngState = x >>> 0;
        return (this.rngState / 0xffffffff) * 2 - 1;
    }
    output8BitAry(index, ary) {
        this.bufferpos += TIMETABLE[this.oldTimetableIndex][index];
        this.oldTimetableIndex = index;
        const base = Math.floor(this.bufferpos / 50);
        if (this.autoGrow && base + ary.length > this.buffer.length) {
            const needed = base + ary.length;
            const newLen = Math.max(needed, this.buffer.length * 2);
            const next = new Uint8Array(newLen);
            next.set(this.buffer);
            this.buffer = next;
        }
        for (let k = 0; k < ary.length; k++) {
            const idx = base + k;
            if (idx < this.buffer.length) {
                this.buffer[idx] = ary[k] & 0xff;
            }
        }
    }
    output8Bit(index, a) {
        const v = a & 0xff;
        this.output8BitAry(index, [v, v, v, v, v]);
    }
    readTable(p, y) {
        const idx = y & 0xff;
        switch (p) {
            case 168:
                return this.pitches[idx];
            case 169:
                return this.frequency1[idx];
            case 170:
                return this.frequency2[idx];
            case 171:
                return this.frequency3[idx];
            case 172:
                return this.amplitude1[idx];
            case 173:
                return this.amplitude2[idx];
            case 174:
                return this.amplitude3[idx];
            default:
                return 0;
        }
    }
    writeTable(p, y, value) {
        const idx = y & 0xff;
        const v = value & 0xff;
        switch (p) {
            case 168:
                this.pitches[idx] = v;
                break;
            case 169:
                this.frequency1[idx] = v;
                break;
            case 170:
                this.frequency2[idx] = v;
                break;
            case 171:
                this.frequency3[idx] = v;
                break;
            case 172:
                this.amplitude1[idx] = v;
                break;
            case 173:
                this.amplitude2[idx] = v;
                break;
            case 174:
                this.amplitude3[idx] = v;
                break;
        }
    }
    setMouthThroat(mouth, throat) {
        let newFreq = 0;
        for (let pos = 5; pos < 30; pos++) {
            const f1 = MOUTH_FORMANTS_5_29[pos];
            if (f1 !== 0)
                newFreq = trans(mouth, f1);
            this.freq1data[pos] = newFreq;
            const f2 = THROAT_FORMANTS_5_29[pos];
            if (f2 !== 0)
                newFreq = trans(throat, f2);
            this.freq2data[pos] = newFreq;
        }
        for (let i = 0; i < 6; i++) {
            const pos = 48 + i;
            this.freq1data[pos] = trans(mouth, MOUTH_FORMANTS_48_53[i]);
            this.freq2data[pos] = trans(throat, THROAT_FORMANTS_48_53[i]);
        }
    }
    addInflection(mem48, frameX) {
        const endX = frameX & 0xff;
        let x = frameX <= 30 ? 0 : (frameX - 30) & 0xff;
        while (this.pitches[x] === 127) {
            x = (x + 1) & 0xff;
        }
        let a = this.pitches[x];
        while (true) {
            a = (a + mem48) & 0xff;
            const phase1 = a;
            this.pitches[x] = a;
            while (true) {
                x = (x + 1) & 0xff;
                if (x === endX)
                    return;
                if (this.pitches[x] !== 255)
                    break;
            }
            a = phase1;
        }
    }
    renderSampleAt(mem39, curY, mem66Ref) {
        const tblIdx = ((mem39 & 7) - 1) & 0xff;
        const unvoicedZero = TAB48426[tblIdx];
        const samplePage = tblIdx * 256;
        const upper = mem39 & 248;
        if (upper === 0) {
            let phase1 = ((this.pitches[curY & 0xff] >>> 4) ^ 255) & 0xff;
            let y = mem66Ref.value & 0xff;
            do {
                let a = SAMPLE_TABLE[samplePage + y];
                for (let b = 0; b < 8; b++) {
                    const tempA = a;
                    a = (a << 1) & 0xff;
                    if ((tempA & 128) !== 0) {
                        this.output8Bit(3, (26 & 0x0f) * 16);
                    }
                    else {
                        this.output8Bit(4, (6 & 0x0f) * 16);
                    }
                }
                y = (y + 1) & 0xff;
                phase1 = (phase1 + 1) & 0xff;
            } while (phase1 !== 0);
            mem66Ref.value = y;
        }
        else {
            let y = (upper ^ 255) & 0xff;
            do {
                let a = SAMPLE_TABLE[samplePage + y];
                for (let b = 0; b < 8; b++) {
                    const tempA = a;
                    a = (a << 1) & 0xff;
                    if ((tempA & 128) === 0) {
                        const x = unvoicedZero;
                        this.output8Bit(1, (x & 0x0f) * 16);
                        if (x !== 0)
                            continue;
                    }
                    this.output8Bit(2, 5 * 16);
                }
                y = (y + 1) & 0xff;
            } while (y !== 0);
        }
    }
    prepareFrames() {
        if (this.phonemeIndexOutput[0] === 255)
            return null;
        let x = 0;
        let mem44 = 0;
        // 1. Expand phonemes into frames
        do {
            const y = mem44;
            const a = this.phonemeIndexOutput[mem44];
            if (a === 255)
                break;
            if (a === 1)
                this.addInflection(1, x);
            if (a === 2)
                this.addInflection(255, x);
            const stressIdx = (this.stressOutput[y] + 1) & 0xff;
            const phase1 = TAB47492[stressIdx];
            let phase2 = this.phonemeLengthOutput[y];
            const ph = a;
            do {
                this.frequency1[x] = this.freq1data[ph];
                this.frequency2[x] = this.freq2data[ph];
                this.frequency3[x] = this.freq3data[ph];
                this.amplitude1[x] = AMPL1DATA[ph];
                this.amplitude2[x] = AMPL2DATA[ph];
                this.amplitude3[x] = AMPL3DATA[ph];
                this.sampledConsonantFlag[x] = SAMPLED_CONSONANT_FLAGS[ph];
                this.framePhoneme[x] = a;
                this.pitches[x] = (this.pitch + phase1) & 0xff;
                x = (x + 1) & 0xff;
                phase2 = (phase2 - 1) & 0xff;
            } while (phase2 !== 0);
            mem44 = (mem44 + 1) & 0xff;
        } while (mem44 !== 0);
        // 2. Linear transitions between phonemes
        let mem49 = 0;
        mem44 = 0;
        while (true) {
            const y = this.phonemeIndexOutput[mem44];
            const a = this.phonemeIndexOutput[(mem44 + 1) & 0xff];
            if (a === 255)
                break;
            const rankNext = BLEND_RANK[a];
            const rankCur = BLEND_RANK[y];
            let p1;
            let p2;
            if (rankCur === rankNext) {
                p1 = OUT_BLEND_LENGTH[y];
                p2 = OUT_BLEND_LENGTH[a];
            }
            else if (rankCur < rankNext) {
                p1 = IN_BLEND_LENGTH[a];
                p2 = OUT_BLEND_LENGTH[a];
            }
            else {
                p1 = OUT_BLEND_LENGTH[y];
                p2 = IN_BLEND_LENGTH[y];
            }
            mem49 = (mem49 + this.phonemeLengthOutput[mem44]) & 0xff;
            const speedcounter = (mem49 + p2) & 0xff;
            const phase3 = (mem49 - p1) & 0xff;
            const mem38 = (p1 + p2) & 0xff;
            if ((((mem38 - 2) & 0xff) & 128) === 0) {
                for (let mem47 = 168; mem47 < 175; mem47++) {
                    let mem40;
                    let mem53;
                    if (mem47 === 168) {
                        const mem36 = this.phonemeLengthOutput[mem44] >>> 1;
                        const mem37 = this.phonemeLengthOutput[(mem44 + 1) & 0xff] >>> 1;
                        mem40 = (mem36 + mem37) & 0xff;
                        const endIdx = (mem49 + mem37) & 0xff;
                        const startIdx = (mem49 - mem36) & 0xff;
                        mem53 =
                            (this.readTable(mem47, endIdx) - this.readTable(mem47, startIdx)) &
                                0xff;
                    }
                    else {
                        mem40 = mem38;
                        mem53 =
                            (this.readTable(mem47, speedcounter) -
                                this.readTable(mem47, phase3)) &
                                0xff;
                    }
                    if (mem40 === 0)
                        continue;
                    const m53 = toI8(mem53);
                    const mem50 = mem53 & 128;
                    const m53abs = Math.abs(m53) & 0xff;
                    const mem51 = m53abs % mem40;
                    mem53 = Math.trunc(m53 / mem40) & 0xff;
                    let count = mem40;
                    let startY = phase3;
                    let remAcc = 0;
                    while (true) {
                        let val = (this.readTable(mem47, startY) + mem53) & 0xff;
                        startY = (startY + 1) & 0xff;
                        count = (count - 1) & 0xff;
                        if (count === 0)
                            break;
                        remAcc = (remAcc + mem51) & 0xff;
                        if (remAcc >= mem40) {
                            remAcc = (remAcc - mem40) & 0xff;
                            if ((mem50 & 128) === 0) {
                                if (val !== 0)
                                    val = (val + 1) & 0xff;
                            }
                            else {
                                val = (val - 1) & 0xff;
                            }
                        }
                        this.writeTable(mem47, startY, val);
                    }
                }
            }
            mem44 = (mem44 + 1) & 0xff;
        }
        const mem48 = (mem49 + this.phonemeLengthOutput[mem44]) & 0xff;
        // 3. Assign pitch contour
        if (!this.singmode) {
            for (let i = 0; i < 256; i++) {
                this.pitches[i] = (this.pitches[i] - (this.frequency1[i] >>> 1)) & 0xff;
            }
        }
        // 4. Rescale amplitudes
        for (let i = 255; i >= 0; i--) {
            this.amplitude1[i] = AMPLITUDE_RESCALE[this.amplitude1[i]];
            this.amplitude2[i] = AMPLITUDE_RESCALE[this.amplitude2[i]];
            this.amplitude3[i] = AMPLITUDE_RESCALE[this.amplitude3[i]];
        }
        return mem48;
    }
    prepareKlattFrames() {
        const total = this.prepareFrames();
        if (total === null || total === 0)
            return null;
        return {
            totalFrames: total,
            pitches: new Uint8Array(this.pitches),
            frequency1: new Uint8Array(this.frequency1),
            frequency2: new Uint8Array(this.frequency2),
            frequency3: new Uint8Array(this.frequency3),
            amplitude1: new Uint8Array(this.amplitude1),
            amplitude2: new Uint8Array(this.amplitude2),
            amplitude3: new Uint8Array(this.amplitude3),
            sampledConsonantFlag: new Uint8Array(this.sampledConsonantFlag),
            phonemeId: new Uint8Array(this.framePhoneme),
        };
    }
    render() {
        const initialFrames = this.prepareFrames();
        if (initialFrames === null)
            return;
        let mem48 = initialFrames;
        let phase1 = 0;
        let phase2 = 0;
        let phase3 = 0;
        const mem66Ref = { value: 0 };
        let speedcounter = 72;
        let y = 0;
        let a = this.pitches[0];
        let glottalRem = a;
        let sampleGate = (a - (a >>> 2)) & 0xff;
        while (true) {
            const mem39 = this.sampledConsonantFlag[y];
            if ((mem39 & 248) !== 0) {
                this.renderSampleAt(mem39, y, mem66Ref);
                glottalRem = 1;
                y = (y + 2) & 0xff;
                mem48 = (mem48 - 2) & 0xff;
            }
            else {
                const ary = [0, 0, 0, 0, 0];
                let p1 = (phase1 * 256) >>> 0;
                let p2 = (phase2 * 256) >>> 0;
                let p3 = (phase3 * 256) >>> 0;
                const f1 = this.frequency1[y];
                const f2 = this.frequency2[y];
                const f3 = this.frequency3[y];
                const a1 = this.amplitude1[y] & 0x0f;
                const a2 = this.amplitude2[y] & 0x0f;
                const a3 = this.amplitude3[y] & 0x0f;
                for (let k = 0; k < 5; k++) {
                    const sp1 = SINUS[(p1 >>> 8) & 0xff];
                    const sp2 = SINUS[(p2 >>> 8) & 0xff];
                    const rp3 = toI8(RECTANGLE[(p3 >>> 8) & 0xff]);
                    const mux = Math.trunc((sp1 * a1 + sp2 * a2 + rp3 * a3) / 32) + 128;
                    ary[k] = mux & 0xff;
                    p1 = (p1 + f1 * 64) >>> 0;
                    p2 = (p2 + f2 * 64) >>> 0;
                    p3 = (p3 + f3 * 64) >>> 0;
                }
                this.output8BitAry(0, ary);
                speedcounter = (speedcounter - 1) & 0xff;
                if (speedcounter !== 0) {
                    glottalRem = (glottalRem - 1) & 0xff;
                    if (glottalRem === 0) {
                        a = this.pitches[y];
                        glottalRem = a;
                        sampleGate = (a - (a >>> 2)) & 0xff;
                        phase1 = 0;
                        phase2 = 0;
                        phase3 = 0;
                        continue;
                    }
                    sampleGate = (sampleGate - 1) & 0xff;
                    if (sampleGate !== 0 || mem39 === 0) {
                        phase1 = (phase1 + this.frequency1[y]) & 0xff;
                        phase2 = (phase2 + this.frequency2[y]) & 0xff;
                        phase3 = (phase3 + this.frequency3[y]) & 0xff;
                        continue;
                    }
                    this.renderSampleAt(mem39, y, mem66Ref);
                    a = this.pitches[y];
                    glottalRem = a;
                    sampleGate = (a - (a >>> 2)) & 0xff;
                    phase1 = 0;
                    phase2 = 0;
                    phase3 = 0;
                    continue;
                }
                y = (y + 1) & 0xff;
                mem48 = (mem48 - 1) & 0xff;
            }
            if (mem48 === 0)
                return;
            speedcounter = this.speed;
            glottalRem = (glottalRem - 1) & 0xff;
            if (glottalRem === 0) {
                a = this.pitches[y];
                glottalRem = a;
                sampleGate = (a - (a >>> 2)) & 0xff;
                phase1 = 0;
                phase2 = 0;
                phase3 = 0;
                continue;
            }
            sampleGate = (sampleGate - 1) & 0xff;
            if (sampleGate !== 0 || mem39 === 0) {
                phase1 = (phase1 + this.frequency1[y]) & 0xff;
                phase2 = (phase2 + this.frequency2[y]) & 0xff;
                phase3 = (phase3 + this.frequency3[y]) & 0xff;
                continue;
            }
            this.renderSampleAt(mem39, y, mem66Ref);
            a = this.pitches[y];
            glottalRem = a;
            sampleGate = (a - (a >>> 2)) & 0xff;
            phase1 = 0;
            phase2 = 0;
            phase3 = 0;
        }
    }
    /**
     * Enhanced renderer implementing roadmap Phases 3–5:
     * - Linear parameter interpolation between frames
     * - 2x oversampling with 3-tap [0.25, 0.5, 0.25] FIR anti-aliasing filter
     * - Deterministic xorshift32 shaped fricative noise with 1.5 ms envelopes
     */
    renderEnhanced() {
        const initialFrames = this.prepareFrames();
        if (initialFrames === null || initialFrames === 0)
            return;
        let mem48 = initialFrames;
        let phase1 = 0;
        let phase2 = 0;
        let phase3 = 0;
        let glottalRem = this.pitches[0];
        let sampleGate = (this.pitches[0] - (this.pitches[0] >>> 2)) & 0xff;
        let speedcounter = 72;
        let tickTotal = 72;
        let tickIdx = 0;
        let y = 0;
        let osPrev2 = 0;
        let osPrev1 = 0;
        let noisePrevX = 0;
        let noiseLp = 0;
        let oldTtIdx = 0;
        let posAccum = 0;
        let voicedNoiseLp = 0;
        let voicedNoisePrev = 0;
        while (true) {
            const mem39 = this.sampledConsonantFlag[y];
            if ((mem39 & 248) !== 0) {
                const tblIdx = ((mem39 & 7) - 1) & 0xff;
                const unvoicedZero = TAB48426[tblIdx];
                const samplePage = tblIdx * 256;
                const upper = mem39 & 248;
                const startSample = Math.floor(posAccum / 50);
                let sy = (upper ^ 255) & 0xff;
                do {
                    let a = SAMPLE_TABLE[samplePage + sy];
                    for (let b = 0; b < 8; b++) {
                        const tempA = a;
                        a = (a << 1) & 0xff;
                        const idx = (tempA & 128) === 0 && unvoicedZero !== 0 ? 1 : 2;
                        posAccum += TIMETABLE[oldTtIdx][idx];
                        oldTtIdx = idx;
                    }
                    sy = (sy + 1) & 0xff;
                } while (sy !== 0);
                const endSample = Math.floor(posAccum / 50);
                const nSamples = Math.max(0, endSample - startSample);
                if (nSamples > 0) {
                    let hpMix = 0.35;
                    let lpAlpha = 0.32;
                    let gain = 0.2;
                    if (tblIdx === 0) {
                        hpMix = 0.85;
                        lpAlpha = 0.72;
                        gain = 0.34;
                    }
                    else if (tblIdx === 1) {
                        hpMix = 0.65;
                        lpAlpha = 0.55;
                        gain = 0.32;
                    }
                    else if (tblIdx === 2) {
                        hpMix = 0.5;
                        lpAlpha = 0.42;
                        gain = 0.24;
                    }
                    const envLen = Math.max(1, Math.min(Math.round(22_050 * 0.0015), Math.floor(nSamples / 2)));
                    for (let i = 0; i < nSamples; i++) {
                        const raw = this.nextNoise();
                        const hp = raw - noisePrevX;
                        noisePrevX = raw;
                        noiseLp += lpAlpha * (raw - noiseLp);
                        const shaped = hpMix * hp * 0.55 + (1 - hpMix) * noiseLp;
                        let env = 1;
                        if (i < envLen)
                            env = i / envLen;
                        else if (i >= nSamples - envLen)
                            env = (nSamples - 1 - i) / envLen;
                        this.enhancedSamples.push(Math.max(-1, Math.min(1, shaped * env * gain)));
                    }
                }
                y = (y + 2) & 0xff;
                mem48 = (mem48 - 2) & 0xff;
                if (mem48 === 0 || mem48 > 250)
                    return;
                speedcounter = Math.max(1, this.speed);
                tickTotal = speedcounter;
                tickIdx = 0;
                const p = this.pitches[y];
                glottalRem = p;
                sampleGate = (p - (p >>> 2)) & 0xff;
                phase1 = 0;
                phase2 = 0;
                phase3 = 0;
                continue;
            }
            const nextY = mem48 > 1 ? (y + 1) & 0xff : y;
            const nextIsUnvoiced = (this.sampledConsonantFlag[nextY] & 248) !== 0;
            const t = nextIsUnvoiced || tickTotal <= 1
                ? 0
                : Math.max(0, Math.min(1, tickIdx / tickTotal));
            const f1 = this.frequency1[y] * (1 - t) + this.frequency1[nextY] * t;
            const f2 = this.frequency2[y] * (1 - t) + this.frequency2[nextY] * t;
            const f3 = this.frequency3[y] * (1 - t) + this.frequency3[nextY] * t;
            const a1 = (this.amplitude1[y] & 0x0f) * (1 - t) +
                (this.amplitude1[nextY] & 0x0f) * t;
            const a2 = (this.amplitude2[y] & 0x0f) * (1 - t) +
                (this.amplitude2[nextY] & 0x0f) * t;
            const a3 = (this.amplitude3[y] & 0x0f) * (1 - t) +
                (this.amplitude3[nextY] & 0x0f) * t;
            const curPitch = this.pitches[y] * (1 - t) + this.pitches[nextY] * t;
            const step1 = f1 * 0.125;
            const step2 = f2 * 0.125;
            const step3 = f3 * 0.125;
            let p1 = phase1;
            let p2 = phase2;
            let p3 = phase3;
            const voicedFric = mem39 !== 0 && (mem39 & 248) === 0;
            const tblIdx = voicedFric ? ((mem39 & 7) - 1) & 0xff : 0;
            const prevPos = posAccum;
            posAccum += TIMETABLE[oldTtIdx][0];
            oldTtIdx = 0;
            const targetOut = Math.max(1, Math.floor(posAccum / 50) - Math.floor(prevPos / 50));
            for (let k = 0; k < targetOut; k++) {
                let pairOut = 0;
                for (let sub = 0; sub < 2; sub++) {
                    const i1 = ((Math.floor(p1) % 256) + 256) % 256;
                    const i2 = ((Math.floor(p2) % 256) + 256) % 256;
                    const i3 = ((Math.floor(p3) % 256) + 256) % 256;
                    const sp1 = SINUS[i1];
                    const sp2 = SINUS[i2];
                    const rp3 = toI8(RECTANGLE[i3]);
                    let sample = (sp1 * a1 + sp2 * a2 + rp3 * a3) / (32 * 128);
                    if (voicedFric) {
                        const raw = this.nextNoise();
                        const hp = raw - voicedNoisePrev;
                        voicedNoisePrev = raw;
                        voicedNoiseLp += 0.45 * (raw - voicedNoiseLp);
                        const mix = tblIdx === 0 ? 0.7 : 0.45;
                        sample += (mix * hp * 0.5 + (1 - mix) * voicedNoiseLp) * 0.16;
                    }
                    const filtered = 0.25 * osPrev2 + 0.5 * osPrev1 + 0.25 * sample;
                    osPrev2 = osPrev1;
                    osPrev1 = sample;
                    if (sub === 1)
                        pairOut = filtered;
                    p1 += step1;
                    p2 += step2;
                    p3 += step3;
                }
                this.enhancedSamples.push(Math.max(-1, Math.min(1, pairOut)));
            }
            speedcounter = (speedcounter - 1) & 0xff;
            tickIdx = (tickIdx + 1) & 0xff;
            if (speedcounter === 0) {
                y = (y + 1) & 0xff;
                mem48 = (mem48 - 1) & 0xff;
                if (mem48 === 0)
                    return;
                speedcounter = Math.max(1, this.speed);
                tickTotal = speedcounter;
                tickIdx = 0;
            }
            glottalRem -= 1;
            if (glottalRem <= 0) {
                glottalRem = Math.max(1, curPitch);
                sampleGate = Math.max(1, curPitch * 0.75);
                phase1 = 0;
                phase2 = 0;
                phase3 = 0;
            }
            else {
                sampleGate -= 1;
                phase1 = (phase1 + f1) % 256;
                phase2 = (phase2 + f2) % 256;
                phase3 = (phase3 + f3) % 256;
                if (sampleGate <= 0 && voicedFric) {
                    glottalRem = Math.max(1, curPitch);
                    sampleGate = Math.max(1, curPitch * 0.75);
                    phase1 = 0;
                    phase2 = 0;
                    phase3 = 0;
                }
            }
        }
    }
}
