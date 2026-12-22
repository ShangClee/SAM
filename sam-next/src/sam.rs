use crate::error::SamError;
use crate::klatt::KlattSynth;
use crate::locus::FormantOverrides;
use crate::render::RenderState;
use crate::tabs::sam_tabs::{
    FLAGS, FLAGS2, PHONEME_LENGTH_TABLE, PHONEME_STRESSED_LENGTH_TABLE, SIGN_INPUT_TABLE1,
    SIGN_INPUT_TABLE2, STRESS_INPUT_TABLE,
};

pub struct SamPipeline {
    input: [u8; 256],
    stress: [u8; 256],
    phoneme_length: [u8; 256],
    phoneme_index: [u8; 256],
    render: RenderState,
}

impl SamPipeline {
    fn prepare_pipeline(
        phonetic_input: &str,
        speed: u8,
        pitch: u8,
        mouth: u8,
        throat: u8,
        singmode: bool,
        buffer_bytes: usize,
        overrides: Option<&FormantOverrides>,
    ) -> Result<Self, SamError> {
        let mut input = [0u8; 256];
        let bytes = phonetic_input.as_bytes();
        let len = bytes.len().min(254);
        input[..len].copy_from_slice(&bytes[..len]);
        input[len] = 0x9b; // SAM end-of-phoneme sentinel

        let mut pipe = Self {
            input,
            stress: [0; 256],
            phoneme_length: [0; 256],
            phoneme_index: [0; 256],
            render: RenderState::new_with_overrides(
                speed,
                pitch,
                mouth,
                throat,
                singmode,
                buffer_bytes,
                overrides,
            ),
        };
        pipe.phoneme_index[255] = 32;

        pipe.parser1()?;
        pipe.parser2();
        pipe.copy_stress();
        pipe.set_phoneme_length();
        pipe.adjust_lengths();
        pipe.code41240();

        for idx in 0..256usize {
            if pipe.phoneme_index[idx] > 80 {
                pipe.phoneme_index[idx] = 255;
                break;
            }
        }

        pipe.insert_breath();
        Ok(pipe)
    }

    pub fn synthesize_phonemes(
        phonetic_input: &str,
        speed: u8,
        pitch: u8,
        mouth: u8,
        throat: u8,
        singmode: bool,
        buffer_bytes: usize,
    ) -> Result<Vec<u8>, SamError> {
        Self::synthesize_phonemes_with_overrides(
            phonetic_input,
            speed,
            pitch,
            mouth,
            throat,
            singmode,
            buffer_bytes,
            None,
        )
    }

    pub fn synthesize_phonemes_with_overrides(
        phonetic_input: &str,
        speed: u8,
        pitch: u8,
        mouth: u8,
        throat: u8,
        singmode: bool,
        buffer_bytes: usize,
        overrides: Option<&FormantOverrides>,
    ) -> Result<Vec<u8>, SamError> {
        let mut pipe = Self::prepare_pipeline(
            phonetic_input,
            speed,
            pitch,
            mouth,
            throat,
            singmode,
            buffer_bytes,
            overrides,
        )?;
        pipe.prepare_output(false);
        Ok(pipe.render.into_samples())
    }

    pub fn synthesize_phonemes_enhanced(
        phonetic_input: &str,
        speed: u8,
        pitch: u8,
        mouth: u8,
        throat: u8,
        singmode: bool,
    ) -> Result<Vec<f32>, SamError> {
        Self::synthesize_phonemes_enhanced_with_overrides(
            phonetic_input,
            speed,
            pitch,
            mouth,
            throat,
            singmode,
            None,
        )
    }

    pub fn synthesize_phonemes_enhanced_with_overrides(
        phonetic_input: &str,
        speed: u8,
        pitch: u8,
        mouth: u8,
        throat: u8,
        singmode: bool,
        overrides: Option<&FormantOverrides>,
    ) -> Result<Vec<f32>, SamError> {
        let mut pipe = Self::prepare_pipeline(
            phonetic_input,
            speed,
            pitch,
            mouth,
            throat,
            singmode,
            0,
            overrides,
        )?;
        pipe.prepare_output(true);
        Ok(pipe.render.into_enhanced_samples())
    }

    pub fn synthesize_phonemes_klatt(
        phonetic_input: &str,
        speed: u8,
        pitch: u8,
        mouth: u8,
        throat: u8,
        singmode: bool,
        is_question: bool,
    ) -> Result<Vec<f32>, SamError> {
        Self::synthesize_phonemes_klatt_with_overrides(
            phonetic_input,
            speed,
            pitch,
            mouth,
            throat,
            singmode,
            is_question,
            None,
        )
    }

    pub fn synthesize_phonemes_klatt_with_overrides(
        phonetic_input: &str,
        speed: u8,
        pitch: u8,
        mouth: u8,
        throat: u8,
        singmode: bool,
        is_question: bool,
        overrides: Option<&FormantOverrides>,
    ) -> Result<Vec<f32>, SamError> {
        let mut pipe = Self::prepare_pipeline(
            phonetic_input,
            speed,
            pitch,
            mouth,
            throat,
            singmode,
            0,
            overrides,
        )?;
        let mut synth = KlattSynth::new();
        let mut out = Vec::new();
        pipe.prepare_output_klatt(&mut synth, throat, speed, singmode, is_question, &mut out);
        Ok(out)
    }

    fn insert(&mut self, position: u8, ph: u8, len: u8, stress: u8) {
        let pos = position as usize;
        if pos <= 253 {
            for i in (pos..=253).rev() {
                self.phoneme_index[i + 1] = self.phoneme_index[i];
                self.phoneme_length[i + 1] = self.phoneme_length[i];
                self.stress[i + 1] = self.stress[i];
            }
        }
        self.phoneme_index[pos] = ph;
        self.phoneme_length[pos] = len;
        self.stress[pos] = stress;
    }

    fn parser1(&mut self) -> Result<(), SamError> {
        self.stress.fill(0);
        let mut x: usize = 0;
        let mut position: usize = 0;

        loop {
            let sign1 = self.input[x];
            if sign1 == 0x9b {
                self.phoneme_index[position] = 255;
                return Ok(());
            }
            x += 1;
            let sign2 = self.input[x];

            // 1. Try 2-character exact phoneme match
            let mut matched = false;
            for y in 0..81usize {
                if SIGN_INPUT_TABLE1[y] == sign1 {
                    let s2 = SIGN_INPUT_TABLE2[y];
                    if s2 != b'*' && s2 == sign2 {
                        self.phoneme_index[position] = y as u8;
                        position += 1;
                        x += 1;
                        matched = true;
                        break;
                    }
                }
            }
            if matched {
                continue;
            }

            // 2. Try 1-character wildcard match
            for y in 0..81usize {
                if SIGN_INPUT_TABLE2[y] == b'*' && SIGN_INPUT_TABLE1[y] == sign1 {
                    self.phoneme_index[position] = y as u8;
                    position += 1;
                    matched = true;
                    break;
                }
            }
            if matched {
                continue;
            }

            // 3. Try stress marker (1..8)
            let mut stress_val = 8usize;
            while stress_val > 0 && sign1 != STRESS_INPUT_TABLE[stress_val] {
                stress_val -= 1;
            }
            if stress_val == 0 {
                return Err(SamError::parse(
                    x - 1,
                    format!("Unknown phoneme or symbol '{}'", sign1 as char),
                ));
            }
            if position > 0 {
                self.stress[position - 1] = stress_val as u8;
            }
        }
    }

    fn parser2(&mut self) {
        let mut pos: u8 = 0;
        loop {
            let x = pos;
            let a = self.phoneme_index[pos as usize];

            if a == 0 {
                pos = pos.wrapping_add(1);
                continue;
            }
            if a == 255 {
                return;
            }

            // Diphthong rule
            if FLAGS[a as usize] & 16 != 0 {
                let st = self.stress[pos as usize];
                let glide = if FLAGS[a as usize] & 32 == 0 {
                    20 // WX
                } else {
                    21 // YX
                };
                self.insert(pos.wrapping_add(1), glide, 0, st);
                self.apply_uw_and_affricates(&mut pos, x);
                continue;
            }

            // UL -> AX L
            if a == 78 {
                let st = self.stress[x as usize];
                self.phoneme_index[x as usize] = 13;
                self.insert(x.wrapping_add(1), 24, 0, st);
                pos = pos.wrapping_add(1);
                continue;
            }
            // UM -> AX M
            if a == 79 {
                let st = self.stress[x as usize];
                self.phoneme_index[x as usize] = 13;
                self.insert(x.wrapping_add(1), 27, 0, st);
                pos = pos.wrapping_add(1);
                continue;
            }
            // UN -> AX N
            if a == 80 {
                let st = self.stress[x as usize];
                self.phoneme_index[x as usize] = 13;
                self.insert(x.wrapping_add(1), 28, 0, st);
                pos = pos.wrapping_add(1);
                continue;
            }

            // <STRESSED VOWEL> <SILENCE> <STRESSED VOWEL> -> insert glottal stop Q
            if FLAGS[a as usize] & 128 != 0 && self.stress[x as usize] != 0 {
                let p1 = x.wrapping_add(1);
                if self.phoneme_index[p1 as usize] == 0 {
                    let p2 = p1.wrapping_add(1);
                    let next_ph = self.phoneme_index[p2 as usize];
                    let is_vowel = if next_ph == 255 {
                        false
                    } else {
                        FLAGS[next_ph as usize] & 128 != 0
                    };
                    if is_vowel && self.stress[p2 as usize] != 0 {
                        self.insert(p2, 31, 0, 0);
                        pos = pos.wrapping_add(1);
                        continue;
                    }
                }
            }

            // Rules for phonemes before R
            if a == 23 {
                let prev_pos = pos.wrapping_sub(1);
                let prev = self.phoneme_index[prev_pos as usize];
                if prev == 69 {
                    // T R -> CH R
                    self.phoneme_index[prev_pos as usize] = 42;
                    self.apply_affricates_and_dx(&mut pos, prev_pos, a, true);
                    continue;
                }
                if prev == 57 {
                    // D R -> J R
                    self.phoneme_index[prev_pos as usize] = 44;
                    self.apply_affricates_and_dx(&mut pos, prev_pos, a, false);
                    continue;
                }
                if FLAGS[prev as usize] & 128 != 0 {
                    self.phoneme_index[pos as usize] = 18; // RX
                }
                pos = pos.wrapping_add(1);
                continue;
            }

            // <VOWEL> L -> <VOWEL> LX
            if a == 24 {
                if FLAGS[self.phoneme_index[pos.wrapping_sub(1) as usize] as usize] & 128 != 0 {
                    self.phoneme_index[x as usize] = 19; // LX
                }
                pos = pos.wrapping_add(1);
                continue;
            }

            // G S -> G Z
            if a == 32 {
                if self.phoneme_index[pos.wrapping_sub(1) as usize] == 60 {
                    self.phoneme_index[pos as usize] = 38;
                }
                pos = pos.wrapping_add(1);
                continue;
            }

            // K <not IY> -> KX, G <not IY> -> GX
            if a == 72 {
                let next_ph = self.phoneme_index[pos.wrapping_add(1) as usize];
                if next_ph == 255 || (FLAGS[next_ph as usize] & 32 == 0) {
                    self.phoneme_index[pos as usize] = 75;
                }
            } else if a == 60 {
                let next_ph = self.phoneme_index[pos.wrapping_add(1) as usize];
                if next_ph == 255 || (FLAGS[next_ph as usize] & 32 != 0) {
                    pos = pos.wrapping_add(1);
                    continue;
                }
                self.phoneme_index[pos as usize] = 63;
                pos = pos.wrapping_add(1);
                continue;
            }

            // S P -> S B, S T -> S D, S K -> S G, S KX -> S GX
            let cur_y = self.phoneme_index[pos as usize];
            if FLAGS[cur_y as usize] & 1 != 0 {
                if self.phoneme_index[pos.wrapping_sub(1) as usize] == 32 {
                    self.phoneme_index[pos as usize] = cur_y.wrapping_sub(12);
                    pos = pos.wrapping_add(1);
                    continue;
                }
                self.apply_dx(&mut pos, x, cur_y);
                continue;
            }

            self.apply_uw_and_affricates(&mut pos, x);
        }
    }

    fn apply_uw_and_affricates(&mut self, pos: &mut u8, x: u8) {
        let a = self.phoneme_index[x as usize];
        // <ALVEOLAR> UW -> <ALVEOLAR> UX
        if a == 53 {
            let prev = self.phoneme_index[x.wrapping_sub(1) as usize];
            if FLAGS2.get(prev as usize).copied().unwrap_or(0) & 4 != 0 {
                self.phoneme_index[x as usize] = 16;
            }
            *pos = pos.wrapping_add(1);
            return;
        }
        self.apply_affricates_and_dx(pos, x, a, true);
    }

    fn apply_affricates_and_dx(&mut self, pos: &mut u8, x: u8, a: u8, check_ch: bool) {
        if check_ch && a == 42 {
            // CH -> CH CH'
            let st = self.stress[x as usize];
            self.insert(x.wrapping_add(1), a.wrapping_add(1), 0, st);
            *pos = pos.wrapping_add(1);
            return;
        }
        if a == 44 {
            // J -> J J'
            let st = self.stress[x as usize];
            self.insert(x.wrapping_add(1), a.wrapping_add(1), 0, st);
            *pos = pos.wrapping_add(1);
            return;
        }
        self.apply_dx(pos, x, a);
    }

    fn apply_dx(&mut self, pos: &mut u8, mut x: u8, a: u8) {
        if a != 69 && a != 57 {
            *pos = pos.wrapping_add(1);
            return;
        }
        if FLAGS[self.phoneme_index[x.wrapping_sub(1) as usize] as usize] & 128 == 0 {
            *pos = pos.wrapping_add(1);
            return;
        }
        x = x.wrapping_add(1);
        let next_a = self.phoneme_index[x as usize];
        if next_a != 0 {
            if next_a != 255
                && FLAGS.get(next_a as usize).copied().unwrap_or(0) & 128 != 0
                && self.stress[x as usize] == 0
            {
                self.phoneme_index[*pos as usize] = 30; // DX
            }
        } else {
            let after_pause = self.phoneme_index[x.wrapping_add(1) as usize];
            if after_pause != 255 && (FLAGS[after_pause as usize] & 128 != 0) {
                self.phoneme_index[*pos as usize] = 30; // DX
            }
        }
        *pos = pos.wrapping_add(1);
    }

    fn copy_stress(&mut self) {
        let mut pos: u8 = 0;
        loop {
            let y = self.phoneme_index[pos as usize];
            if y == 255 {
                return;
            }
            if FLAGS[y as usize] & 64 != 0 {
                let next_y = self.phoneme_index[pos.wrapping_add(1) as usize];
                if next_y != 255 && (FLAGS[next_y as usize] & 128 != 0) {
                    let st = self.stress[pos.wrapping_add(1) as usize];
                    if st != 0 && (st & 128 == 0) {
                        self.stress[pos as usize] = st.wrapping_add(1);
                    }
                }
            }
            pos = pos.wrapping_add(1);
        }
    }

    fn set_phoneme_length(&mut self) {
        let mut pos = 0usize;
        while self.phoneme_index[pos] != 255 {
            let ph = self.phoneme_index[pos] as usize;
            let st = self.stress[pos];
            self.phoneme_length[pos] = if st == 0 || (st & 128 != 0) {
                PHONEME_LENGTH_TABLE[ph]
            } else {
                PHONEME_STRESSED_LENGTH_TABLE[ph]
            };
            pos += 1;
        }
    }

    fn adjust_lengths(&mut self) {
        // 1. Lengthen vowels/fricatives before punctuation
        let mut x: u8 = 0;
        loop {
            let index = self.phoneme_index[x as usize];
            if index == 255 {
                break;
            }
            if FLAGS2.get(index as usize).copied().unwrap_or(0) & 1 == 0 {
                x = x.wrapping_add(1);
                continue;
            }
            let loop_index = x;
            let mut hit_start = false;
            loop {
                x = x.wrapping_sub(1);
                if x == 0 {
                    hit_start = true;
                    break;
                }
                let prev = self.phoneme_index[x as usize];
                if prev != 255 && (FLAGS[prev as usize] & 128 != 0) {
                    break;
                }
            }
            if hit_start {
                break;
            }
            loop {
                let ph = self.phoneme_index[x as usize];
                if ph != 255
                    && ((FLAGS2.get(ph as usize).copied().unwrap_or(0) & 32 == 0)
                        || (FLAGS[ph as usize] & 4 != 0))
                {
                    let len = self.phoneme_length[x as usize];
                    self.phoneme_length[x as usize] = (len >> 1).wrapping_add(len).wrapping_add(1);
                }
                x = x.wrapping_add(1);
                if x == loop_index {
                    break;
                }
            }
            x = x.wrapping_add(1);
        }

        // 2. Context-based shortening/lengthening rules
        let mut loop_index: u8 = 0;
        loop {
            let mut x = loop_index;
            let mut index = self.phoneme_index[x as usize];
            if index == 255 {
                return;
            }

            if FLAGS[index as usize] & 128 != 0 {
                x = x.wrapping_add(1);
                index = self.phoneme_index[x as usize];
                let mem56 = if index == 255 {
                    65u8
                } else {
                    FLAGS[index as usize]
                };

                if mem56 & 64 == 0 {
                    if index == 18 || index == 19 {
                        x = x.wrapping_add(1);
                        let next_idx = self.phoneme_index[x as usize];
                        if next_idx != 255 && (FLAGS[next_idx as usize] & 64 != 0) {
                            self.phoneme_length[loop_index as usize] =
                                self.phoneme_length[loop_index as usize].wrapping_sub(1);
                        }
                    }
                    loop_index = loop_index.wrapping_add(1);
                    continue;
                }

                if mem56 & 4 == 0 {
                    if mem56 & 1 != 0 {
                        // <VOWEL> <UNVOICED PLOSIVE>: decrease by 1/8
                        let vx = x.wrapping_sub(1) as usize;
                        let dec = self.phoneme_length[vx] >> 3;
                        self.phoneme_length[vx] = self.phoneme_length[vx].wrapping_sub(dec);
                    }
                    loop_index = loop_index.wrapping_add(1);
                    continue;
                }

                // <VOWEL> <VOICED CONSONANT>: increase to 5/4 + 1
                let vx = x.wrapping_sub(1) as usize;
                let a = self.phoneme_length[vx];
                self.phoneme_length[vx] = (a >> 2).wrapping_add(a).wrapping_add(1);
                loop_index = loop_index.wrapping_add(1);
                continue;
            }

            // <NASAL> <STOP CONSONANT>
            if FLAGS2.get(index as usize).copied().unwrap_or(0) & 8 != 0 {
                x = x.wrapping_add(1);
                let next_idx = self.phoneme_index[x as usize];
                let is_stop = if next_idx == 255 {
                    false
                } else {
                    FLAGS[next_idx as usize] & 2 != 0
                };
                if is_stop {
                    self.phoneme_length[x as usize] = 6;
                    self.phoneme_length[x.wrapping_sub(1) as usize] = 5;
                }
                loop_index = loop_index.wrapping_add(1);
                continue;
            }

            // <STOP CONSONANT> {silence} <STOP CONSONANT>
            if FLAGS[index as usize] & 2 != 0 {
                loop {
                    x = x.wrapping_add(1);
                    index = self.phoneme_index[x as usize];
                    if index != 0 {
                        break;
                    }
                }
                if index == 255 || (FLAGS[index as usize] & 2 == 0) {
                    loop_index = loop_index.wrapping_add(1);
                    continue;
                }
                self.phoneme_length[x as usize] = (self.phoneme_length[x as usize] >> 1).wrapping_add(1);
                self.phoneme_length[loop_index as usize] =
                    (self.phoneme_length[loop_index as usize] >> 1).wrapping_add(1);
                loop_index = loop_index.wrapping_add(1);
                continue;
            }

            // <LIQUID CONSONANT> <DIPHTHONG>
            if FLAGS2.get(index as usize).copied().unwrap_or(0) & 16 != 0 {
                let prev = self.phoneme_index[x.wrapping_sub(1) as usize];
                if FLAGS[prev as usize] & 2 != 0 {
                    self.phoneme_length[x as usize] = self.phoneme_length[x as usize].wrapping_sub(2);
                }
            }

            loop_index = loop_index.wrapping_add(1);
        }
    }

    fn code41240(&mut self) {
        let mut pos: u8 = 0;
        while self.phoneme_index[pos as usize] != 255 {
            let mut x = pos;
            let index = self.phoneme_index[pos as usize];
            if FLAGS[index as usize] & 2 == 0 {
                pos = pos.wrapping_add(1);
                continue;
            }
            if FLAGS[index as usize] & 1 == 0 {
                let st = self.stress[pos as usize];
                self.insert(
                    pos.wrapping_add(1),
                    index.wrapping_add(1),
                    PHONEME_LENGTH_TABLE[index as usize + 1],
                    st,
                );
                self.insert(
                    pos.wrapping_add(2),
                    index.wrapping_add(2),
                    PHONEME_LENGTH_TABLE[index as usize + 2],
                    st,
                );
                pos = pos.wrapping_add(3);
                continue;
            }
            let next_a;
            loop {
                x = x.wrapping_add(1);
                let a = self.phoneme_index[x as usize];
                if a != 0 {
                    next_a = a;
                    break;
                }
            }
            if next_a != 255 && ((FLAGS[next_a as usize] & 8 != 0) || next_a == 36 || next_a == 37) {
                pos = pos.wrapping_add(1);
                continue;
            }
            let st = self.stress[pos as usize];
            self.insert(
                pos.wrapping_add(1),
                index.wrapping_add(1),
                PHONEME_LENGTH_TABLE[index as usize + 1],
                st,
            );
            self.insert(
                pos.wrapping_add(2),
                index.wrapping_add(2),
                PHONEME_LENGTH_TABLE[index as usize + 2],
                st,
            );
            pos = pos.wrapping_add(3);
        }
    }

    fn insert_breath(&mut self) {
        let mut mem54: u8 = 255;
        let mut mem55: u8 = 0;
        let mut mem66: u8 = 0;
        loop {
            let mut x = mem66;
            let index = self.phoneme_index[x as usize];
            if index == 255 {
                return;
            }
            mem55 = mem55.wrapping_add(self.phoneme_length[x as usize]);
            if mem55 < 232 {
                if index != 254 && (FLAGS2.get(index as usize).copied().unwrap_or(0) & 1 != 0) {
                    x = x.wrapping_add(1);
                    mem55 = 0;
                    self.insert(x, 254, 0, 0);
                    mem66 = mem66.wrapping_add(2);
                    continue;
                }
                if index == 0 {
                    mem54 = x;
                }
                mem66 = mem66.wrapping_add(1);
                continue;
            }
            let mut bx = mem54;
            self.phoneme_index[bx as usize] = 31; // Q* glottal stop
            self.phoneme_length[bx as usize] = 4;
            self.stress[bx as usize] = 0;
            bx = bx.wrapping_add(1);
            mem55 = 0;
            self.insert(bx, 254, 0, 0);
            bx = bx.wrapping_add(1);
            mem66 = bx;
        }
    }

    fn prepare_output_klatt(
        &mut self,
        synth: &mut KlattSynth,
        throat: u8,
        speed: u8,
        singmode: bool,
        is_question: bool,
        out: &mut Vec<f32>,
    ) {
        let mut x: usize = 0;
        let mut y: usize = 0;
        loop {
            let a = self.phoneme_index[x];
            if a == 255 {
                self.render.phoneme_index_output[y] = 255;
                if let Some(frames) = self.render.prepare_klatt_frames() {
                    synth.render_chunk(&frames, throat, speed, singmode, is_question, out);
                }
                return;
            }
            if a == 254 || y >= 59 {
                if a == 254 {
                    x += 1;
                }
                self.render.phoneme_index_output[y] = 255;
                if let Some(frames) = self.render.prepare_klatt_frames() {
                    synth.render_chunk(&frames, throat, speed, singmode, is_question, out);
                }
                y = 0;
                continue;
            }
            if a == 0 {
                x += 1;
                continue;
            }
            self.render.phoneme_index_output[y] = a;
            self.render.phoneme_length_output[y] = self.phoneme_length[x];
            self.render.stress_output[y] = self.stress[x];
            x += 1;
            y += 1;
        }
    }

    fn prepare_output(&mut self, enhanced: bool) {
        let mut x: usize = 0;
        let mut y: usize = 0;
        loop {
            let a = self.phoneme_index[x];
            if a == 255 {
                self.render.phoneme_index_output[y] = 255;
                if enhanced {
                    self.render.render_enhanced();
                } else {
                    self.render.render();
                }
                return;
            }
            if a == 254 || y >= 59 {
                if a == 254 {
                    x += 1;
                }
                self.render.phoneme_index_output[y] = 255;
                if enhanced {
                    self.render.render_enhanced();
                } else {
                    self.render.render();
                }
                y = 0;
                continue;
            }
            if a == 0 {
                x += 1;
                continue;
            }
            self.render.phoneme_index_output[y] = a;
            self.render.phoneme_length_output[y] = self.phoneme_length[x];
            self.render.stress_output[y] = self.stress[x];
            x += 1;
            y += 1;
        }
    }
}
