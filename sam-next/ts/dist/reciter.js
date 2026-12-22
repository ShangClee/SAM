import { SamError } from "./error.js";
import { RULES, RULES2, TAB36376, TAB37489, TAB37515 } from "./tabs.js";
function getRuleByte(ruleAddr, offset) {
    const idx = offset & 0xff;
    if (ruleAddr >= 37541) {
        return RULES2[ruleAddr - 37541 + idx];
    }
    return RULES[ruleAddr - 32000 + idx];
}
function charFlags(ch) {
    return ch < TAB36376.length ? TAB36376[ch] : 0;
}
function isFlag(ch, mask) {
    return (charFlags(ch) & mask) !== 0;
}
/**
 * Convert ASCII English text into SAM phoneme codes.
 * Faithfully reproduces the 1982 SAM reciter rules without global state.
 */
export function textToPhonemes(text) {
    const inputtemp = new Uint8Array(256);
    const output = new Uint8Array(256);
    const upperBytes = [];
    const limit = Math.min(text.length, 254);
    for (let i = 0; i < limit; i++) {
        let code = text.charCodeAt(i);
        if (code >= 0x61 && code <= 0x7a) {
            code -= 0x20;
        }
        else if (code > 0x7f) {
            code = 0x20;
        }
        upperBytes.push(code);
    }
    upperBytes.push(0x20); // ' '
    upperBytes.push(0x5b); // '['
    inputtemp[0] = 0x20;
    for (let i = 0; i < 255; i++) {
        const raw = i < upperBytes.length ? upperBytes[i] : 0;
        let a = raw & 127;
        if (a >= 112) {
            a &= 95;
        }
        else if (a >= 96) {
            a &= 79;
        }
        inputtemp[i + 1] = a;
    }
    inputtemp[255] = 27;
    let pos = 255; // mem61
    let outPos = 255; // mem56
    const CH_SPACE = 0x20;
    const CH_DOT = 0x2e;
    const CH_OPEN_BRACKET = 0x5b;
    const CH_OPEN_PAREN = 0x28;
    const CH_CLOSE_PAREN = 0x29;
    const CH_EQ = 0x3d;
    const CH_A = 0x41;
    const CH_C = 0x43;
    const CH_D = 0x44;
    const CH_E = 0x45;
    const CH_F = 0x46;
    const CH_G = 0x47;
    const CH_H = 0x48;
    const CH_I = 0x49;
    const CH_L = 0x4c;
    const CH_N = 0x4e;
    const CH_R = 0x52;
    const CH_S = 0x53;
    const CH_U = 0x55;
    const CH_Y = 0x59;
    const CH_HASH = 0x23;
    const CH_AMP = 0x26;
    const CH_AT = 0x40;
    const CH_CARET = 0x5e;
    const CH_PLUS = 0x2b;
    const CH_COLON = 0x3a;
    const CH_PERCENT = 0x25;
    const decodeOutput = (len) => {
        let s = "";
        for (let i = 0; i < len; i++) {
            s += String.fromCharCode(output[i]);
        }
        return s;
    };
    while (true) {
        let curChar = 0;
        let curX = 0;
        while (true) {
            pos = (pos + 1) & 0xff;
            const a = inputtemp[pos];
            if (a === CH_OPEN_BRACKET) {
                outPos = (outPos + 1) & 0xff;
                return decodeOutput(outPos);
            }
            if (a !== CH_DOT) {
                curChar = a;
                curX = pos;
                break;
            }
            const next = inputtemp[(pos + 1) & 0xff];
            if (isFlag(next, 1)) {
                curChar = a;
                curX = pos;
                break;
            }
            outPos = (outPos + 1) & 0xff;
            output[outPos] = CH_DOT;
        }
        const flags = charFlags(curChar);
        let ruleAddr = 0;
        if ((flags & 2) !== 0) {
            ruleAddr = 37541;
        }
        else if (flags === 0) {
            inputtemp[curX] = CH_SPACE;
            outPos = (outPos + 1) & 0xff;
            if (outPos > 120) {
                return decodeOutput(outPos);
            }
            output[outPos] = CH_SPACE;
            continue;
        }
        else {
            if ((flags & 128) === 0) {
                throw SamError.parse(pos, `Unsupported character '${String.fromCharCode(curChar)}' in reciter`);
            }
            const alphaIdx = curChar - CH_A;
            ruleAddr = TAB37489[alphaIdx] | (TAB37515[alphaIdx] << 8);
        }
        // Try rules until one matches
        while (true) {
            do {
                ruleAddr = (ruleAddr + 1) & 0xffff;
            } while ((getRuleByte(ruleAddr, 0) & 128) === 0);
            let y = 1;
            while (getRuleByte(ruleAddr, y) !== CH_OPEN_PAREN) {
                y = (y + 1) & 0xff;
            }
            const openParen = y;
            do {
                y = (y + 1) & 0xff;
            } while (getRuleByte(ruleAddr, y) !== CH_CLOSE_PAREN);
            const closeParen = y;
            do {
                y = (y + 1) & 0xff;
            } while ((getRuleByte(ruleAddr, y) & 127) !== CH_EQ);
            const eqPos = y;
            // Match characters inside (...)
            let x = pos;
            let matchEnd = x;
            let ry = (openParen + 1) & 0xff;
            let bracketOk = true;
            while (true) {
                const target = inputtemp[x];
                if (getRuleByte(ruleAddr, ry) !== target) {
                    bracketOk = false;
                    break;
                }
                ry = (ry + 1) & 0xff;
                if (ry === closeParen) {
                    break;
                }
                x = (x + 1) & 0xff;
                matchEnd = x;
            }
            if (!bracketOk)
                continue;
            // Match left context backwards from '('
            let leftY = openParen;
            let leftX = pos;
            let leftOk = true;
            while (true) {
                leftY = (leftY - 1) & 0xff;
                const pat = getRuleByte(ruleAddr, leftY);
                if ((pat & 128) !== 0)
                    break;
                if (isFlag(pat & 127, 128)) {
                    const nx = (leftX - 1) & 0xff;
                    if (inputtemp[nx] !== pat) {
                        leftOk = false;
                        break;
                    }
                    leftX = nx;
                    continue;
                }
                if (pat === CH_SPACE) {
                    const nx = (leftX - 1) & 0xff;
                    if (isFlag(inputtemp[nx], 128)) {
                        leftOk = false;
                        break;
                    }
                    leftX = nx;
                }
                else if (pat === CH_HASH) {
                    const nx = (leftX - 1) & 0xff;
                    if (!isFlag(inputtemp[nx], 64)) {
                        leftOk = false;
                        break;
                    }
                    leftX = nx;
                }
                else if (pat === CH_DOT) {
                    const nx = (leftX - 1) & 0xff;
                    if (!isFlag(inputtemp[nx], 8)) {
                        leftOk = false;
                        break;
                    }
                    leftX = nx;
                }
                else if (pat === CH_AMP) {
                    let nx = (leftX - 1) & 0xff;
                    if (isFlag(inputtemp[nx], 16)) {
                        leftX = nx;
                    }
                    else if (inputtemp[nx] === CH_H) {
                        nx = (nx - 1) & 0xff;
                        const prev = inputtemp[nx];
                        if (prev === CH_C || prev === CH_S) {
                            leftX = nx;
                        }
                        else {
                            leftOk = false;
                            break;
                        }
                    }
                    else {
                        leftOk = false;
                        break;
                    }
                }
                else if (pat === CH_AT) {
                    const nx = (leftX - 1) & 0xff;
                    if (isFlag(inputtemp[nx], 4)) {
                        leftX = nx;
                    }
                    else {
                        // Preserve exact original behavior in reciter.c (lines 322-324)
                        leftOk = false;
                        break;
                    }
                }
                else if (pat === CH_CARET) {
                    const nx = (leftX - 1) & 0xff;
                    if (!isFlag(inputtemp[nx], 32)) {
                        leftOk = false;
                        break;
                    }
                    leftX = nx;
                }
                else if (pat === CH_PLUS) {
                    const nx = (leftX - 1) & 0xff;
                    const ch = inputtemp[nx];
                    if (ch === CH_E || ch === CH_I || ch === CH_Y) {
                        leftX = nx;
                    }
                    else {
                        leftOk = false;
                        break;
                    }
                }
                else if (pat === CH_COLON) {
                    while (isFlag(inputtemp[(leftX - 1) & 0xff], 32)) {
                        leftX = (leftX - 1) & 0xff;
                    }
                }
                else {
                    throw SamError.parse(pos, `Unknown left-context rule symbol '${String.fromCharCode(pat)}'`);
                }
            }
            if (!leftOk)
                continue;
            // Match right context forwards from ')' to '='
            let rightY = closeParen;
            let rightX = matchEnd;
            let rightOk = true;
            while (true) {
                const ny = (rightY + 1) & 0xff;
                if (ny === eqPos)
                    break;
                rightY = ny;
                const pat = getRuleByte(ruleAddr, rightY);
                if (isFlag(pat, 128)) {
                    const nx = (rightX + 1) & 0xff;
                    if (inputtemp[nx] !== pat) {
                        rightOk = false;
                        break;
                    }
                    rightX = nx;
                    continue;
                }
                if (pat === CH_SPACE) {
                    const nx = (rightX + 1) & 0xff;
                    if (isFlag(inputtemp[nx], 128)) {
                        rightOk = false;
                        break;
                    }
                    rightX = nx;
                }
                else if (pat === CH_HASH) {
                    const nx = (rightX + 1) & 0xff;
                    if (!isFlag(inputtemp[nx], 64)) {
                        rightOk = false;
                        break;
                    }
                    rightX = nx;
                }
                else if (pat === CH_DOT) {
                    const nx = (rightX + 1) & 0xff;
                    if (!isFlag(inputtemp[nx], 8)) {
                        rightOk = false;
                        break;
                    }
                    rightX = nx;
                }
                else if (pat === CH_AMP) {
                    let nx = (rightX + 1) & 0xff;
                    if (isFlag(inputtemp[nx], 16)) {
                        rightX = nx;
                    }
                    else if (inputtemp[nx] === CH_H) {
                        nx = (nx + 1) & 0xff;
                        const next = inputtemp[nx];
                        if (next === CH_C || next === CH_S) {
                            rightX = nx;
                        }
                        else {
                            rightOk = false;
                            break;
                        }
                    }
                    else {
                        rightOk = false;
                        break;
                    }
                }
                else if (pat === CH_AT) {
                    const nx = (rightX + 1) & 0xff;
                    if (isFlag(inputtemp[nx], 4)) {
                        rightX = nx;
                    }
                    else {
                        rightOk = false;
                        break;
                    }
                }
                else if (pat === CH_CARET) {
                    const nx = (rightX + 1) & 0xff;
                    if (!isFlag(inputtemp[nx], 32)) {
                        rightOk = false;
                        break;
                    }
                    rightX = nx;
                }
                else if (pat === CH_PLUS) {
                    const nx = (rightX + 1) & 0xff;
                    const ch = inputtemp[nx];
                    if (ch === CH_E || ch === CH_I || ch === CH_Y) {
                        rightX = nx;
                    }
                    else {
                        rightOk = false;
                        break;
                    }
                }
                else if (pat === CH_COLON) {
                    while (isFlag(inputtemp[(rightX + 1) & 0xff], 32)) {
                        rightX = (rightX + 1) & 0xff;
                    }
                }
                else if (pat === CH_PERCENT) {
                    let nx = (rightX + 1) & 0xff;
                    const ch = inputtemp[nx];
                    if (ch === CH_E) {
                        nx = (nx + 1) & 0xff;
                        const ch2 = inputtemp[nx];
                        if (!isFlag(ch2, 128)) {
                            rightX = (nx - 1) & 0xff;
                        }
                        else if (ch2 === CH_R || ch2 === CH_S || ch2 === CH_D) {
                            rightX = nx;
                        }
                        else if (ch2 === CH_L) {
                            nx = (nx + 1) & 0xff;
                            if (inputtemp[nx] === CH_Y) {
                                rightX = nx;
                            }
                            else {
                                rightOk = false;
                                break;
                            }
                        }
                        else if (ch2 === CH_F) {
                            nx = (nx + 1) & 0xff;
                            if (inputtemp[nx] !== CH_U) {
                                rightOk = false;
                                break;
                            }
                            nx = (nx + 1) & 0xff;
                            if (inputtemp[nx] === CH_L) {
                                rightX = nx;
                            }
                            else {
                                rightOk = false;
                                break;
                            }
                        }
                        else {
                            rightOk = false;
                            break;
                        }
                    }
                    else if (ch === CH_I) {
                        nx = (nx + 1) & 0xff;
                        if (inputtemp[nx] !== CH_N) {
                            rightOk = false;
                            break;
                        }
                        nx = (nx + 1) & 0xff;
                        if (inputtemp[nx] === CH_G) {
                            rightX = nx;
                        }
                        else {
                            rightOk = false;
                            break;
                        }
                    }
                    else {
                        rightOk = false;
                        break;
                    }
                }
                else {
                    throw SamError.parse(pos, `Unknown right-context rule symbol '${String.fromCharCode(pat)}'`);
                }
            }
            if (!rightOk)
                continue;
            // Emit replacement phoneme bytes starting after '='
            pos = matchEnd;
            let emitY = eqPos;
            while (true) {
                const raw = getRuleByte(ruleAddr, emitY);
                const ch = raw & 127;
                if (ch !== CH_EQ) {
                    outPos = (outPos + 1) & 0xff;
                    output[outPos] = ch;
                }
                if ((raw & 128) !== 0)
                    break;
                emitY = (emitY + 1) & 0xff;
            }
            break;
        }
    }
}
