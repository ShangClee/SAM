use crate::error::SamError;
use crate::tabs::reciter_tabs::{RULES, RULES2, TAB36376, TAB37489, TAB37515};

#[inline]
fn get_rule_byte(rule_addr: u16, offset: u8) -> u8 {
    let idx = offset as usize;
    if rule_addr >= 37541 {
        RULES2[(rule_addr - 37541) as usize + idx]
    } else {
        RULES[(rule_addr - 32000) as usize + idx]
    }
}

#[inline]
fn is_flag(ch: u8, mask: u8) -> bool {
    TAB36376.get(ch as usize).copied().unwrap_or(0) & mask != 0
}

#[inline]
fn char_flags(ch: u8) -> u8 {
    TAB36376.get(ch as usize).copied().unwrap_or(0)
}

/// Convert uppercase/mixed ASCII English text into SAM phoneme codes.
/// Faithfully reproduces the 1982 SAM reciter rules without global state.
pub fn text_to_phonemes(text: &str) -> Result<String, SamError> {
    let mut inputtemp = [0u8; 256];
    let mut output = [0u8; 256];

    // Mirror src/web_wrapper.c preprocessing: uppercase, append " ["
    let mut upper_bytes = Vec::with_capacity(text.len().min(254) + 2);
    for b in text.bytes().take(254) {
        upper_bytes.push(b.to_ascii_uppercase());
    }
    upper_bytes.push(b' ');
    upper_bytes.push(b'[');

    inputtemp[0] = b' ';
    for i in 0..255usize {
        let raw = upper_bytes.get(i).copied().unwrap_or(0);
        let mut a = raw & 127;
        if a >= 112 {
            a &= 95;
        } else if a >= 96 {
            a &= 79;
        }
        inputtemp[i + 1] = a;
    }
    inputtemp[255] = 27;

    let mut pos: u8 = 255; // mem61
    let mut out_pos: u8 = 255; // mem56

    loop {
        // Consume leading '.' unless followed by a digit (flag & 1)
        let cur_char: u8;
        let cur_x: u8;
        loop {
            pos = pos.wrapping_add(1);
            let a = inputtemp[pos as usize];
            if a == b'[' {
                out_pos = out_pos.wrapping_add(1);
                let len = out_pos as usize;
                return Ok(String::from_utf8_lossy(&output[..len]).into_owned());
            }
            if a != b'.' {
                cur_char = a;
                cur_x = pos;
                break;
            }
            let next = inputtemp[pos.wrapping_add(1) as usize];
            if is_flag(next, 1) {
                cur_char = a;
                cur_x = pos;
                break;
            }
            out_pos = out_pos.wrapping_add(1);
            output[out_pos as usize] = b'.';
        }

        let flags = char_flags(cur_char);
        let mut rule_addr: u16;
        if flags & 2 != 0 {
            rule_addr = 37541;
        } else if flags == 0 {
            inputtemp[cur_x as usize] = b' ';
            out_pos = out_pos.wrapping_add(1);
            if out_pos > 120 {
                let len = out_pos as usize;
                return Ok(String::from_utf8_lossy(&output[..len]).into_owned());
            }
            output[out_pos as usize] = b' ';
            continue;
        } else {
            if flags & 128 == 0 {
                return Err(SamError::parse(
                    pos as usize,
                    format!("Unsupported character '{}' in reciter", cur_char as char),
                ));
            }
            let alpha_idx = (cur_char - b'A') as usize;
            rule_addr = (TAB37489[alpha_idx] as u16) | ((TAB37515[alpha_idx] as u16) << 8);
        }

        // Try each rule for this character until one matches
        loop {
            // Advance to start of next rule (terminated by bit 7 set on previous rule's last byte)
            loop {
                rule_addr = rule_addr.wrapping_add(1);
                if get_rule_byte(rule_addr, 0) & 128 != 0 {
                    break;
                }
            }

            let mut y: u8 = 1;
            while get_rule_byte(rule_addr, y) != b'(' {
                y = y.wrapping_add(1);
            }
            let open_paren = y; // mem66

            loop {
                y = y.wrapping_add(1);
                if get_rule_byte(rule_addr, y) == b')' {
                    break;
                }
            }
            let close_paren = y; // mem65

            loop {
                y = y.wrapping_add(1);
                if (get_rule_byte(rule_addr, y) & 127) == b'=' {
                    break;
                }
            }
            let eq_pos = y; // mem64

            // Match characters inside (...)
            let mut x = pos;
            let mut match_end = x; // mem60
            let mut ry = open_paren.wrapping_add(1);
            let mut bracket_ok = true;
            loop {
                let target = inputtemp[x as usize];
                if get_rule_byte(rule_addr, ry) != target {
                    bracket_ok = false;
                    break;
                }
                ry = ry.wrapping_add(1);
                if ry == close_paren {
                    break;
                }
                x = x.wrapping_add(1);
                match_end = x;
            }
            if !bracket_ok {
                continue;
            }

            // Match left context backwards from '('
            let mut left_y = open_paren;
            let mut left_x = pos; // mem59
            let mut left_ok = true;
            loop {
                left_y = left_y.wrapping_sub(1);
                let pat = get_rule_byte(rule_addr, left_y);
                if pat & 128 != 0 {
                    break;
                }
                if is_flag(pat & 127, 128) {
                    let nx = left_x.wrapping_sub(1);
                    if inputtemp[nx as usize] != pat {
                        left_ok = false;
                        break;
                    }
                    left_x = nx;
                    continue;
                }
                match pat {
                    b' ' => {
                        let nx = left_x.wrapping_sub(1);
                        if is_flag(inputtemp[nx as usize], 128) {
                            left_ok = false;
                            break;
                        }
                        left_x = nx;
                    }
                    b'#' => {
                        let nx = left_x.wrapping_sub(1);
                        if !is_flag(inputtemp[nx as usize], 64) {
                            left_ok = false;
                            break;
                        }
                        left_x = nx;
                    }
                    b'.' => {
                        let nx = left_x.wrapping_sub(1);
                        if !is_flag(inputtemp[nx as usize], 8) {
                            left_ok = false;
                            break;
                        }
                        left_x = nx;
                    }
                    b'&' => {
                        let mut nx = left_x.wrapping_sub(1);
                        if is_flag(inputtemp[nx as usize], 16) {
                            left_x = nx;
                        } else if inputtemp[nx as usize] == b'H' {
                            nx = nx.wrapping_sub(1);
                            let prev = inputtemp[nx as usize];
                            if prev == b'C' || prev == b'S' {
                                left_x = nx;
                            } else {
                                left_ok = false;
                                break;
                            }
                        } else {
                            left_ok = false;
                            break;
                        }
                    }
                    b'@' => {
                        let nx = left_x.wrapping_sub(1);
                        if is_flag(inputtemp[nx as usize], 4) {
                            left_x = nx;
                        } else {
                            // Preserve exact original behavior in reciter.c (lines 322-324)
                            left_ok = false;
                            break;
                        }
                    }
                    b'^' => {
                        let nx = left_x.wrapping_sub(1);
                        if !is_flag(inputtemp[nx as usize], 32) {
                            left_ok = false;
                            break;
                        }
                        left_x = nx;
                    }
                    b'+' => {
                        let nx = left_x.wrapping_sub(1);
                        let ch = inputtemp[nx as usize];
                        if ch == b'E' || ch == b'I' || ch == b'Y' {
                            left_x = nx;
                        } else {
                            left_ok = false;
                            break;
                        }
                    }
                    b':' => {
                        while is_flag(inputtemp[left_x.wrapping_sub(1) as usize], 32) {
                            left_x = left_x.wrapping_sub(1);
                        }
                    }
                    _ => {
                        return Err(SamError::parse(
                            pos as usize,
                            format!("Unknown left-context rule symbol '{}'", pat as char),
                        ));
                    }
                }
            }
            if !left_ok {
                continue;
            }

            // Match right context forwards from ')' to '='
            let mut right_y = close_paren;
            let mut right_x = match_end; // mem58
            let mut right_ok = true;
            loop {
                let ny = right_y.wrapping_add(1);
                if ny == eq_pos {
                    break;
                }
                right_y = ny;
                let pat = get_rule_byte(rule_addr, right_y);
                if is_flag(pat, 128) {
                    let nx = right_x.wrapping_add(1);
                    if inputtemp[nx as usize] != pat {
                        right_ok = false;
                        break;
                    }
                    right_x = nx;
                    continue;
                }
                match pat {
                    b' ' => {
                        let nx = right_x.wrapping_add(1);
                        if is_flag(inputtemp[nx as usize], 128) {
                            right_ok = false;
                            break;
                        }
                        right_x = nx;
                    }
                    b'#' => {
                        let nx = right_x.wrapping_add(1);
                        if !is_flag(inputtemp[nx as usize], 64) {
                            right_ok = false;
                            break;
                        }
                        right_x = nx;
                    }
                    b'.' => {
                        let nx = right_x.wrapping_add(1);
                        if !is_flag(inputtemp[nx as usize], 8) {
                            right_ok = false;
                            break;
                        }
                        right_x = nx;
                    }
                    b'&' => {
                        let mut nx = right_x.wrapping_add(1);
                        if is_flag(inputtemp[nx as usize], 16) {
                            right_x = nx;
                        } else if inputtemp[nx as usize] == b'H' {
                            nx = nx.wrapping_add(1);
                            let next = inputtemp[nx as usize];
                            if next == b'C' || next == b'S' {
                                right_x = nx;
                            } else {
                                right_ok = false;
                                break;
                            }
                        } else {
                            right_ok = false;
                            break;
                        }
                    }
                    b'@' => {
                        let nx = right_x.wrapping_add(1);
                        if is_flag(inputtemp[nx as usize], 4) {
                            right_x = nx;
                        } else {
                            right_ok = false;
                            break;
                        }
                    }
                    b'^' => {
                        let nx = right_x.wrapping_add(1);
                        if !is_flag(inputtemp[nx as usize], 32) {
                            right_ok = false;
                            break;
                        }
                        right_x = nx;
                    }
                    b'+' => {
                        let nx = right_x.wrapping_add(1);
                        let ch = inputtemp[nx as usize];
                        if ch == b'E' || ch == b'I' || ch == b'Y' {
                            right_x = nx;
                        } else {
                            right_ok = false;
                            break;
                        }
                    }
                    b':' => {
                        while is_flag(inputtemp[right_x.wrapping_add(1) as usize], 32) {
                            right_x = right_x.wrapping_add(1);
                        }
                    }
                    b'%' => {
                        let mut nx = right_x.wrapping_add(1);
                        let ch = inputtemp[nx as usize];
                        if ch == b'E' {
                            nx = nx.wrapping_add(1);
                            let ch2 = inputtemp[nx as usize];
                            if !is_flag(ch2, 128) {
                                right_x = nx.wrapping_sub(1);
                            } else if ch2 == b'R' || ch2 == b'S' || ch2 == b'D' {
                                right_x = nx;
                            } else if ch2 == b'L' {
                                nx = nx.wrapping_add(1);
                                if inputtemp[nx as usize] == b'Y' {
                                    right_x = nx;
                                } else {
                                    right_ok = false;
                                    break;
                                }
                            } else if ch2 == b'F' {
                                nx = nx.wrapping_add(1);
                                if inputtemp[nx as usize] != b'U' {
                                    right_ok = false;
                                    break;
                                }
                                nx = nx.wrapping_add(1);
                                if inputtemp[nx as usize] == b'L' {
                                    right_x = nx;
                                } else {
                                    right_ok = false;
                                    break;
                                }
                            } else {
                                right_ok = false;
                                break;
                            }
                        } else if ch == b'I' {
                            nx = nx.wrapping_add(1);
                            if inputtemp[nx as usize] != b'N' {
                                right_ok = false;
                                break;
                            }
                            nx = nx.wrapping_add(1);
                            if inputtemp[nx as usize] == b'G' {
                                right_x = nx;
                            } else {
                                right_ok = false;
                                break;
                            }
                        } else {
                            right_ok = false;
                            break;
                        }
                    }
                    _ => {
                        return Err(SamError::parse(
                            pos as usize,
                            format!("Unknown right-context rule symbol '{}'", pat as char),
                        ));
                    }
                }
            }
            if !right_ok {
                continue;
            }

            // Emit replacement phoneme bytes starting after '='
            pos = match_end;
            let mut emit_y = eq_pos;
            loop {
                let raw = get_rule_byte(rule_addr, emit_y);
                let ch = raw & 127;
                if ch != b'=' {
                    out_pos = out_pos.wrapping_add(1);
                    output[out_pos as usize] = ch;
                }
                if raw & 128 != 0 {
                    break;
                }
                emit_y = emit_y.wrapping_add(1);
            }
            break;
        }
    }
}
