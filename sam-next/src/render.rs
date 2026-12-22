use crate::klatt::KlattFrames;
use crate::locus::FormantOverrides;
use crate::tabs::render_tabs::{
    AMPL1DATA, AMPL2DATA, AMPL3DATA, AMPLITUDE_RESCALE, BLEND_RANK, FREQ1DATA, FREQ2DATA,
    FREQ3DATA, IN_BLEND_LENGTH, OUT_BLEND_LENGTH, RECTANGLE, SAMPLED_CONSONANT_FLAGS,
    SAMPLE_TABLE, SINUS, TAB47492, TAB48426,
};

/// Timetable for C64 timing simulation
const TIMETABLE: [[usize; 5]; 5] = [
    [162, 167, 167, 127, 128],
    [226, 60, 60, 0, 0],
    [225, 60, 59, 0, 0],
    [200, 0, 0, 54, 55],
    [199, 0, 0, 54, 54],
];

pub struct RenderState {
    pub freq1data: [u8; 80],
    pub freq2data: [u8; 80],
    pub freq3data: [u8; 80],

    pub pitches: [u8; 256],
    pub frequency1: [u8; 256],
    pub frequency2: [u8; 256],
    pub frequency3: [u8; 256],
    pub amplitude1: [u8; 256],
    pub amplitude2: [u8; 256],
    pub amplitude3: [u8; 256],
    pub sampled_consonant_flag: [u8; 256],
    pub frame_phoneme: [u8; 256],

    pub buffer: Vec<u8>,
    pub bufferpos: usize,
    auto_grow: bool,
    old_timetable_index: usize,

    pub enhanced_samples: Vec<f32>,
    rng_state: u32,

    // Voice parameters
    pub speed: u8,
    pub pitch: u8,
    pub singmode: bool,

    // Output chunks fed into render()
    pub phoneme_index_output: [u8; 60],
    pub stress_output: [u8; 60],
    pub phoneme_length_output: [u8; 60],
}

impl RenderState {
    pub fn new(speed: u8, pitch: u8, mouth: u8, throat: u8, singmode: bool, buffer_bytes: usize) -> Self {
        Self::new_with_overrides(speed, pitch, mouth, throat, singmode, buffer_bytes, None)
    }

    pub fn new_with_overrides(
        speed: u8,
        pitch: u8,
        mouth: u8,
        throat: u8,
        singmode: bool,
        buffer_bytes: usize,
        overrides: Option<&FormantOverrides>,
    ) -> Self {
        let auto_grow = buffer_bytes == 0;
        let buffer = if auto_grow {
            let mut v = Vec::with_capacity(22_050 * 4);
            v.resize(22_050 * 2, 0u8);
            v
        } else {
            vec![0u8; buffer_bytes]
        };
        let mut st = Self {
            freq1data: FREQ1DATA,
            freq2data: FREQ2DATA,
            freq3data: FREQ3DATA,
            pitches: [0; 256],
            frequency1: [0; 256],
            frequency2: [0; 256],
            frequency3: [0; 256],
            amplitude1: [0; 256],
            amplitude2: [0; 256],
            amplitude3: [0; 256],
            sampled_consonant_flag: [0; 256],
            frame_phoneme: [0; 256],
            buffer,
            bufferpos: 0,
            auto_grow,
            old_timetable_index: 0,
            enhanced_samples: Vec::new(),
            rng_state: 0x5A4D_1982,
            speed,
            pitch,
            singmode,
            phoneme_index_output: [0; 60],
            stress_output: [0; 60],
            phoneme_length_output: [0; 60],
        };
        st.set_mouth_throat(mouth, throat);
        // Apply consonant locus overrides AFTER set_mouth_throat so M/N/NX/L/R/LX/RX stay overridden.
        if let Some(ov) = overrides {
            st.apply_formant_overrides(ov);
        }
        st
    }

    pub fn apply_formant_overrides(&mut self, overrides: &FormantOverrides) {
        overrides.apply_to_tables(&mut self.freq1data, &mut self.freq2data);
    }

    pub fn sample_count(&self) -> usize {
        self.bufferpos / 50
    }

    pub fn into_samples(mut self) -> Vec<u8> {
        let len = self.sample_count().min(self.buffer.len());
        self.buffer.truncate(len);
        self.buffer
    }

    pub fn into_enhanced_samples(self) -> Vec<f32> {
        self.enhanced_samples
    }

    #[inline]
    fn next_noise(&mut self) -> f32 {
        // Deterministic xorshift32 PRNG in [-1.0, 1.0]
        let mut x = self.rng_state;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng_state = x;
        ((x as f64 / u32::MAX as f64) * 2.0 - 1.0) as f32
    }

    #[inline]
    fn output_8bit_ary(&mut self, index: usize, ary: [u8; 5]) {
        self.bufferpos += TIMETABLE[self.old_timetable_index][index];
        self.old_timetable_index = index;
        let base = self.bufferpos / 50;
        if self.auto_grow && base + ary.len() > self.buffer.len() {
            let needed = base + ary.len();
            let new_len = needed.max(self.buffer.len().saturating_mul(2));
            self.buffer.resize(new_len, 0u8);
        }
        for (k, &v) in ary.iter().enumerate() {
            if let Some(slot) = self.buffer.get_mut(base + k) {
                *slot = v;
            }
        }
    }

    #[inline]
    fn output_8bit(&mut self, index: usize, a: u8) {
        self.output_8bit_ary(index, [a; 5]);
    }

    #[inline]
    fn read_table(&self, p: u8, y: u8) -> u8 {
        let idx = y as usize;
        match p {
            168 => self.pitches[idx],
            169 => self.frequency1[idx],
            170 => self.frequency2[idx],
            171 => self.frequency3[idx],
            172 => self.amplitude1[idx],
            173 => self.amplitude2[idx],
            174 => self.amplitude3[idx],
            _ => 0,
        }
    }

    #[inline]
    fn write_table(&mut self, p: u8, y: u8, value: u8) {
        let idx = y as usize;
        match p {
            168 => self.pitches[idx] = value,
            169 => self.frequency1[idx] = value,
            170 => self.frequency2[idx] = value,
            171 => self.frequency3[idx] = value,
            172 => self.amplitude1[idx] = value,
            173 => self.amplitude2[idx] = value,
            174 => self.amplitude3[idx] = value,
            _ => {}
        }
    }

    fn set_mouth_throat(&mut self, mouth: u8, throat: u8) {
        const MOUTH_FORMANTS_5_29: [u8; 30] = [
            0, 0, 0, 0, 0, 10, 14, 19, 24, 27, 23, 21, 16, 20, 14, 18, 14, 18, 18, 16, 13, 15,
            11, 18, 14, 11, 9, 6, 6, 6,
        ];
        const THROAT_FORMANTS_5_29: [u8; 30] = [
            255, 255, 255, 255, 255, 84, 73, 67, 63, 40, 44, 31, 37, 45, 73, 49, 36, 30, 51, 37,
            29, 69, 24, 50, 30, 24, 83, 46, 54, 86,
        ];
        const MOUTH_FORMANTS_48_53: [u8; 6] = [19, 27, 21, 27, 18, 13];
        const THROAT_FORMANTS_48_53: [u8; 6] = [72, 39, 31, 43, 30, 34];

        let mut new_freq: u8 = 0;
        for pos in 5..30usize {
            let init_f = MOUTH_FORMANTS_5_29[pos];
            if init_f != 0 {
                new_freq = trans(mouth, init_f);
            }
            self.freq1data[pos] = new_freq;

            let init_f = THROAT_FORMANTS_5_29[pos];
            if init_f != 0 {
                new_freq = trans(throat, init_f);
            }
            self.freq2data[pos] = new_freq;
        }

        for i in 0..6usize {
            let pos = 48 + i;
            self.freq1data[pos] = trans(mouth, MOUTH_FORMANTS_48_53[i]);
            self.freq2data[pos] = trans(throat, THROAT_FORMANTS_48_53[i]);
        }
    }

    fn add_inflection(&mut self, mem48: u8, frame_x: u8) {
        let end_x = frame_x;
        let mut x: u8 = if frame_x <= 30 {
            0
        } else {
            frame_x.wrapping_sub(30)
        };

        while self.pitches[x as usize] == 127 {
            x = x.wrapping_add(1);
        }

        let mut a = self.pitches[x as usize];
        loop {
            a = a.wrapping_add(mem48);
            let phase1 = a;
            self.pitches[x as usize] = a;
            loop {
                x = x.wrapping_add(1);
                if x == end_x {
                    return;
                }
                if self.pitches[x as usize] != 255 {
                    break;
                }
            }
            a = phase1;
        }
    }

    fn render_sample_at(&mut self, mem39: u8, cur_y: u8, mem66: &mut u8) {
        let tbl_idx = (mem39 & 7).wrapping_sub(1) as usize;
        let unvoiced_zero = TAB48426[tbl_idx];
        let sample_page = tbl_idx * 256;

        let upper = mem39 & 248;
        if upper == 0 {
            // Voiced sampled consonant: Z*, ZH, V*, DH
            let mut phase1 = (self.pitches[cur_y as usize] >> 4) ^ 255;
            let mut y = *mem66;
            loop {
                let mut a = SAMPLE_TABLE[sample_page + y as usize];
                for _ in 0..8 {
                    let temp_a = a;
                    a <<= 1;
                    if temp_a & 128 != 0 {
                        self.output_8bit(3, (26u8 & 0x0f) * 16);
                    } else {
                        self.output_8bit(4, (6u8 & 0x0f) * 16);
                    }
                }
                y = y.wrapping_add(1);
                phase1 = phase1.wrapping_add(1);
                if phase1 == 0 {
                    break;
                }
            }
            *mem66 = y;
        } else {
            // Unvoiced sampled consonant
            let mut y = upper ^ 255;
            loop {
                let mut a = SAMPLE_TABLE[sample_page + y as usize];
                for _ in 0..8 {
                    let temp_a = a;
                    a <<= 1;
                    if temp_a & 128 == 0 {
                        let x = unvoiced_zero;
                        self.output_8bit(1, (x & 0x0f) * 16);
                        if x != 0 {
                            continue;
                        }
                    }
                    self.output_8bit(2, 5 * 16);
                }
                y = y.wrapping_add(1);
                if y == 0 {
                    break;
                }
            }
        }
    }

    fn prepare_frames(&mut self) -> Option<u8> {
        if self.phoneme_index_output[0] == 255 {
            return None;
        }

        let mut x: u8 = 0;
        let mut mem44: u8 = 0;
        let mut phase1: u8;

        // 1. Expand phonemes into frames (1 frame = 10ms)
        loop {
            let y = mem44;
            let a = self.phoneme_index_output[mem44 as usize];
            if a == 255 {
                break;
            }
            if a == 1 {
                self.add_inflection(1, x);
            }
            if a == 2 {
                self.add_inflection(255, x);
            }

            let stress_idx = self.stress_output[y as usize].wrapping_add(1) as usize;
            phase1 = TAB47492[stress_idx];
            let mut phase2 = self.phoneme_length_output[y as usize];
            let ph = a as usize;

            loop {
                self.frequency1[x as usize] = self.freq1data[ph];
                self.frequency2[x as usize] = self.freq2data[ph];
                self.frequency3[x as usize] = self.freq3data[ph];
                self.amplitude1[x as usize] = AMPL1DATA[ph];
                self.amplitude2[x as usize] = AMPL2DATA[ph];
                self.amplitude3[x as usize] = AMPL3DATA[ph];
                self.sampled_consonant_flag[x as usize] = SAMPLED_CONSONANT_FLAGS[ph];
                self.frame_phoneme[x as usize] = a;
                self.pitches[x as usize] = self.pitch.wrapping_add(phase1);
                x = x.wrapping_add(1);
                phase2 = phase2.wrapping_sub(1);
                if phase2 == 0 {
                    break;
                }
            }
            mem44 = mem44.wrapping_add(1);
            if mem44 == 0 {
                break;
            }
        }

        // 2. Linear transitions between phonemes
        let mut mem49: u8 = 0;
        mem44 = 0;
        loop {
            let y = self.phoneme_index_output[mem44 as usize];
            let a = self.phoneme_index_output[mem44.wrapping_add(1) as usize];
            if a == 255 {
                break;
            }

            let rank_next = BLEND_RANK[a as usize];
            let rank_cur = BLEND_RANK[y as usize];

            let (p1, p2) = if rank_cur == rank_next {
                (OUT_BLEND_LENGTH[y as usize], OUT_BLEND_LENGTH[a as usize])
            } else if rank_cur < rank_next {
                (IN_BLEND_LENGTH[a as usize], OUT_BLEND_LENGTH[a as usize])
            } else {
                (OUT_BLEND_LENGTH[y as usize], IN_BLEND_LENGTH[y as usize])
            };

            mem49 = mem49.wrapping_add(self.phoneme_length_output[mem44 as usize]);
            let speedcounter = mem49.wrapping_add(p2);
            let phase3 = mem49.wrapping_sub(p1);
            let mem38 = p1.wrapping_add(p2);

            if (mem38.wrapping_sub(2) & 128) == 0 {
                for mem47 in 168u8..175u8 {
                    let (mem40, mut mem53) = if mem47 == 168 {
                        let mem36 = self.phoneme_length_output[mem44 as usize] >> 1;
                        let mem37 = self.phoneme_length_output[mem44.wrapping_add(1) as usize] >> 1;
                        let m40 = mem36.wrapping_add(mem37);
                        let end_idx = mem49.wrapping_add(mem37);
                        let start_idx = mem49.wrapping_sub(mem36);
                        let diff = self.read_table(mem47, end_idx).wrapping_sub(self.read_table(mem47, start_idx));
                        (m40, diff)
                    } else {
                        let diff = self.read_table(mem47, speedcounter).wrapping_sub(self.read_table(mem47, phase3));
                        (mem38, diff)
                    };

                    if mem40 == 0 {
                        continue;
                    }
                    let m53 = mem53 as i8;
                    let mem50 = mem53 & 128;
                    let m53abs = (m53 as i16).unsigned_abs() as u8;
                    let mem51 = m53abs % mem40;
                    mem53 = (m53 / mem40 as i8) as u8;

                    let mut count = mem40;
                    let mut start_y = phase3;
                    let mut rem_acc: u8 = 0;

                    loop {
                        let mut val = self.read_table(mem47, start_y).wrapping_add(mem53);
                        start_y = start_y.wrapping_add(1);
                        count = count.wrapping_sub(1);
                        if count == 0 {
                            break;
                        }
                        rem_acc = rem_acc.wrapping_add(mem51);
                        if rem_acc >= mem40 {
                            rem_acc = rem_acc.wrapping_sub(mem40);
                            if mem50 & 128 == 0 {
                                if val != 0 {
                                    val = val.wrapping_add(1);
                                }
                            } else {
                                val = val.wrapping_sub(1);
                            }
                        }
                        self.write_table(mem47, start_y, val);
                    }
                }
            }
            mem44 = mem44.wrapping_add(1);
        }

        let mem48 = mem49.wrapping_add(self.phoneme_length_output[mem44 as usize]);

        // 3. Assign pitch contour
        if !self.singmode {
            for i in 0..256usize {
                self.pitches[i] = self.pitches[i].wrapping_sub(self.frequency1[i] >> 1);
            }
        }

        // 4. Rescale amplitudes from linear to dB
        for i in (0..256usize).rev() {
            self.amplitude1[i] = AMPLITUDE_RESCALE[self.amplitude1[i] as usize];
            self.amplitude2[i] = AMPLITUDE_RESCALE[self.amplitude2[i] as usize];
            self.amplitude3[i] = AMPLITUDE_RESCALE[self.amplitude3[i] as usize];
        }

        Some(mem48)
    }

    pub fn prepare_klatt_frames(&mut self) -> Option<KlattFrames> {
        let total = self.prepare_frames()? as usize;
        if total == 0 {
            return None;
        }
        Some(KlattFrames {
            total_frames: total,
            pitches: self.pitches,
            frequency1: self.frequency1,
            frequency2: self.frequency2,
            frequency3: self.frequency3,
            amplitude1: self.amplitude1,
            amplitude2: self.amplitude2,
            amplitude3: self.amplitude3,
            sampled_consonant_flag: self.sampled_consonant_flag,
            phoneme_id: self.frame_phoneme,
        })
    }

    pub fn render(&mut self) {
        let Some(mut mem48) = self.prepare_frames() else {
            return;
        };

        // 5. Render waveform frames
        let mut phase1: u8 = 0;
        let mut phase2: u8 = 0;
        let mut phase3: u8 = 0;
        let mut mem66: u8 = 0;
        let mut speedcounter: u8 = 72;

        let mut y: u8 = 0;
        let mut a = self.pitches[0];
        let mut glottal_rem = a; // mem44
        let mut sample_gate = a.wrapping_sub(a >> 2); // mem38

        loop {
            let mem39 = self.sampled_consonant_flag[y as usize];
            if mem39 & 248 != 0 {
                // Unvoiced sampled phoneme
                self.render_sample_at(mem39, y, &mut mem66);
                glottal_rem = 1;
                y = y.wrapping_add(2);
                mem48 = mem48.wrapping_sub(2);
            } else {
                // Glottal pulse + formants
                let mut ary = [0u8; 5];
                let mut p1 = (phase1 as u32) * 256;
                let mut p2 = (phase2 as u32) * 256;
                let mut p3 = (phase3 as u32) * 256;
                let f1 = self.frequency1[y as usize] as u32;
                let f2 = self.frequency2[y as usize] as u32;
                let f3 = self.frequency3[y as usize] as u32;
                let a1 = (self.amplitude1[y as usize] & 0x0f) as i32;
                let a2 = (self.amplitude2[y as usize] & 0x0f) as i32;
                let a3 = (self.amplitude3[y as usize] & 0x0f) as i32;
                for slot in &mut ary {
                    let sp1 = SINUS[(p1 >> 8) as usize & 0xff] as i32;
                    let sp2 = SINUS[(p2 >> 8) as usize & 0xff] as i32;
                    let rp3 = (RECTANGLE[(p3 >> 8) as usize & 0xff] as i8) as i32;
                    let mux = (sp1 * a1 + sp2 * a2 + rp3 * a3) / 32 + 128;
                    *slot = mux as u8;
                    p1 = p1.wrapping_add(f1 * 64);
                    p2 = p2.wrapping_add(f2 * 64);
                    p3 = p3.wrapping_add(f3 * 64);
                }
                self.output_8bit_ary(0, ary);
                speedcounter = speedcounter.wrapping_sub(1);
                if speedcounter != 0 {
                    // Jump straight to glottal pulse countdown
                    glottal_rem = glottal_rem.wrapping_sub(1);
                    if glottal_rem == 0 {
                        a = self.pitches[y as usize];
                        glottal_rem = a;
                        sample_gate = a.wrapping_sub(a >> 2);
                        phase1 = 0;
                        phase2 = 0;
                        phase3 = 0;
                        continue;
                    }
                    sample_gate = sample_gate.wrapping_sub(1);
                    if sample_gate != 0 || mem39 == 0 {
                        phase1 = phase1.wrapping_add(self.frequency1[y as usize]);
                        phase2 = phase2.wrapping_add(self.frequency2[y as usize]);
                        phase3 = phase3.wrapping_add(self.frequency3[y as usize]);
                        continue;
                    }
                    self.render_sample_at(mem39, y, &mut mem66);
                    a = self.pitches[y as usize];
                    glottal_rem = a;
                    sample_gate = a.wrapping_sub(a >> 2);
                    phase1 = 0;
                    phase2 = 0;
                    phase3 = 0;
                    continue;
                }
                y = y.wrapping_add(1);
                mem48 = mem48.wrapping_sub(1);
            }

            if mem48 == 0 {
                return;
            }
            speedcounter = self.speed;

            glottal_rem = glottal_rem.wrapping_sub(1);
            if glottal_rem == 0 {
                a = self.pitches[y as usize];
                glottal_rem = a;
                sample_gate = a.wrapping_sub(a >> 2);
                phase1 = 0;
                phase2 = 0;
                phase3 = 0;
                continue;
            }

            sample_gate = sample_gate.wrapping_sub(1);
            if sample_gate != 0 || mem39 == 0 {
                phase1 = phase1.wrapping_add(self.frequency1[y as usize]);
                phase2 = phase2.wrapping_add(self.frequency2[y as usize]);
                phase3 = phase3.wrapping_add(self.frequency3[y as usize]);
                continue;
            }

            self.render_sample_at(mem39, y, &mut mem66);
            a = self.pitches[y as usize];
            glottal_rem = a;
            sample_gate = a.wrapping_sub(a >> 2);
            phase1 = 0;
            phase2 = 0;
            phase3 = 0;
        }
    }

    /// Enhanced renderer implementing roadmap Phases 3–5:
    /// - Phase 3: Linear parameter interpolation between frames
    /// - Phase 4: 2x oversampled oscillators + 3-tap [0.25, 0.5, 0.25] FIR anti-aliasing filter
    /// - Phase 5: Deterministic xorshift32 shaped fricative noise with smooth attack/release
    pub fn render_enhanced(&mut self) {
        let Some(total_frames_u8) = self.prepare_frames() else {
            return;
        };
        let mut mem48 = total_frames_u8;
        if mem48 == 0 {
            return;
        }

        let mut phase1: f64 = 0.0;
        let mut phase2: f64 = 0.0;
        let mut phase3: f64 = 0.0;
        let mut glottal_rem: f64 = self.pitches[0] as f64;
        let mut sample_gate: f64 = (self.pitches[0].wrapping_sub(self.pitches[0] >> 2)) as f64;
        let mut speedcounter: u8 = 72;
        let mut tick_total: f32 = 72.0;
        let mut tick_idx: u8 = 0;
        let mut y: u8 = 0;

        // 3-tap FIR history for 2x oversampling decimation
        let mut os_prev2: f32 = 0.0;
        let mut os_prev1: f32 = 0.0;

        // Fricative shaping state
        let mut noise_prev_x: f32 = 0.0;
        let mut noise_lp: f32 = 0.0;
        let mut old_tt_idx: usize = 0;
        let mut pos_accum: usize = 0;

        let mut voiced_noise_lp: f32 = 0.0;
        let mut voiced_noise_prev: f32 = 0.0;

        loop {
            let mem39 = self.sampled_consonant_flag[y as usize];
            if mem39 & 248 != 0 {
                let tbl_idx = (mem39 & 7).wrapping_sub(1) as usize;
                let unvoiced_zero = TAB48426[tbl_idx];
                let sample_page = tbl_idx * 256;
                let upper = mem39 & 248;
                let start_sample = pos_accum / 50;

                let mut sy = upper ^ 255;
                loop {
                    let mut a = SAMPLE_TABLE[sample_page + sy as usize];
                    for _ in 0..8 {
                        let temp_a = a;
                        a <<= 1;
                        let idx = if temp_a & 128 == 0 && unvoiced_zero != 0 {
                            1
                        } else {
                            2
                        };
                        pos_accum += TIMETABLE[old_tt_idx][idx];
                        old_tt_idx = idx;
                    }
                    sy = sy.wrapping_add(1);
                    if sy == 0 {
                        break;
                    }
                }
                let end_sample = pos_accum / 50;
                let n_samples = end_sample.saturating_sub(start_sample);
                if n_samples > 0 {
                    // Class-specific shaping: brighter for S/SH/CH/T (0,1), softer for P/F/TH//H//X (2,3,4)
                    let (hp_mix, lp_alpha, gain) = match tbl_idx {
                        0 => (0.85f32, 0.72f32, 0.34f32), // S, T
                        1 => (0.65f32, 0.55f32, 0.32f32), // SH, CH, J
                        2 => (0.50f32, 0.42f32, 0.24f32), // F, TH, P
                        _ => (0.35f32, 0.32f32, 0.20f32), // /H, /X
                    };
                    let env_len = ((22_050.0f32 * 0.0015).round() as usize)
                        .min(n_samples / 2)
                        .max(1);

                    for i in 0..n_samples {
                        let raw = self.next_noise();
                        let hp = raw - noise_prev_x;
                        noise_prev_x = raw;
                        noise_lp += lp_alpha * (raw - noise_lp);
                        let shaped = hp_mix * hp * 0.55 + (1.0 - hp_mix) * noise_lp;

                        let env = if i < env_len {
                            i as f32 / env_len as f32
                        } else if i >= n_samples - env_len {
                            (n_samples - 1 - i) as f32 / env_len as f32
                        } else {
                            1.0
                        };
                        self.enhanced_samples
                            .push((shaped * env * gain).clamp(-1.0, 1.0));
                    }
                }
                y = y.wrapping_add(2);
                mem48 = mem48.wrapping_sub(2);
                if mem48 == 0 || mem48 > 250 {
                    return;
                }
                speedcounter = self.speed.max(1);
                tick_total = speedcounter as f32;
                tick_idx = 0;
                let p = self.pitches[y as usize];
                glottal_rem = p as f64;
                sample_gate = p.wrapping_sub(p >> 2) as f64;
                phase1 = 0.0;
                phase2 = 0.0;
                phase3 = 0.0;
                continue;
            }

            // Phase 3: Smooth linear interpolation between frame y and y + 1
            let next_y = if mem48 > 1 { y.wrapping_add(1) } else { y };
            let next_is_unvoiced = self.sampled_consonant_flag[next_y as usize] & 248 != 0;
            let t = if next_is_unvoiced || tick_total <= 1.0 {
                0.0
            } else {
                (tick_idx as f32 / tick_total).clamp(0.0, 1.0)
            };

            let f1 = self.frequency1[y as usize] as f32 * (1.0 - t)
                + self.frequency1[next_y as usize] as f32 * t;
            let f2 = self.frequency2[y as usize] as f32 * (1.0 - t)
                + self.frequency2[next_y as usize] as f32 * t;
            let f3 = self.frequency3[y as usize] as f32 * (1.0 - t)
                + self.frequency3[next_y as usize] as f32 * t;
            let a1 = (self.amplitude1[y as usize] & 0x0f) as f32 * (1.0 - t)
                + (self.amplitude1[next_y as usize] & 0x0f) as f32 * t;
            let a2 = (self.amplitude2[y as usize] & 0x0f) as f32 * (1.0 - t)
                + (self.amplitude2[next_y as usize] & 0x0f) as f32 * t;
            let a3 = (self.amplitude3[y as usize] & 0x0f) as f32 * (1.0 - t)
                + (self.amplitude3[next_y as usize] & 0x0f) as f32 * t;
            let cur_pitch = self.pitches[y as usize] as f32 * (1.0 - t)
                + self.pitches[next_y as usize] as f32 * t;

            // Phase 4: 2x oversampled oscillators (10 sub-samples -> 5 output samples)
            // Original advances 0.25 phase units per output sample => 0.125 per 2x sub-sample
            let step1 = (f1 * 0.125) as f64;
            let step2 = (f2 * 0.125) as f64;
            let step3 = (f3 * 0.125) as f64;

            let mut p1 = phase1;
            let mut p2 = phase2;
            let mut p3 = phase3;

            let voiced_fric = mem39 != 0 && (mem39 & 248 == 0);
            let tbl_idx = if voiced_fric {
                (mem39 & 7).wrapping_sub(1) as usize
            } else {
                0
            };

            let prev_pos = pos_accum;
            pos_accum += TIMETABLE[old_tt_idx][0];
            old_tt_idx = 0;
            let target_out = (pos_accum / 50).saturating_sub(prev_pos / 50).max(1);

            for _ in 0..target_out {
                let mut pair_out = 0.0f32;
                for sub in 0..2usize {
                    let i1 = (p1.floor() as isize).rem_euclid(256) as usize;
                    let i2 = (p2.floor() as isize).rem_euclid(256) as usize;
                    let i3 = (p3.floor() as isize).rem_euclid(256) as usize;

                    let sp1 = SINUS[i1] as f32;
                    let sp2 = SINUS[i2] as f32;
                    let rp3 = (RECTANGLE[i3] as i8) as f32;
                    let mut sample = (sp1 * a1 + sp2 * a2 + rp3 * a3) / (32.0 * 128.0);

                    if voiced_fric {
                        let raw = self.next_noise();
                        let hp = raw - voiced_noise_prev;
                        voiced_noise_prev = raw;
                        voiced_noise_lp += 0.45 * (raw - voiced_noise_lp);
                        let mix = if tbl_idx == 0 { 0.7 } else { 0.45 };
                        let shaped = (mix * hp * 0.5 + (1.0 - mix) * voiced_noise_lp) * 0.16;
                        sample += shaped;
                    }

                    // 3-tap [0.25, 0.5, 0.25] FIR anti-aliasing filter
                    let filtered = 0.25 * os_prev2 + 0.5 * os_prev1 + 0.25 * sample;
                    os_prev2 = os_prev1;
                    os_prev1 = sample;
                    if sub == 1 {
                        pair_out = filtered;
                    }

                    p1 += step1;
                    p2 += step2;
                    p3 += step3;
                }
                self.enhanced_samples.push(pair_out.clamp(-1.0, 1.0));
            }

            // Advance tick/frame state
            speedcounter = speedcounter.wrapping_sub(1);
            tick_idx = tick_idx.wrapping_add(1);
            if speedcounter == 0 {
                y = y.wrapping_add(1);
                mem48 = mem48.wrapping_sub(1);
                if mem48 == 0 {
                    return;
                }
                speedcounter = self.speed.max(1);
                tick_total = speedcounter as f32;
                tick_idx = 0;
            }

            // Glottal pulse reset keeping phase smooth within the pulse
            glottal_rem -= 1.0;
            if glottal_rem <= 0.0 {
                glottal_rem = cur_pitch.max(1.0) as f64;
                sample_gate = (cur_pitch * 0.75).max(1.0) as f64;
                phase1 = 0.0;
                phase2 = 0.0;
                phase3 = 0.0;
            } else {
                sample_gate -= 1.0;
                phase1 = (phase1 + f1 as f64).rem_euclid(256.0);
                phase2 = (phase2 + f2 as f64).rem_euclid(256.0);
                phase3 = (phase3 + f3 as f64).rem_euclid(256.0);
                if sample_gate <= 0.0 && voiced_fric {
                    // Gently reset glottal pulse on voiced fricative boundary
                    glottal_rem = cur_pitch.max(1.0) as f64;
                    sample_gate = (cur_pitch * 0.75).max(1.0) as f64;
                    phase1 = 0.0;
                    phase2 = 0.0;
                    phase3 = 0.0;
                }
            }
        }
    }
}

/// Bit-exact reproduction of SAM's 8-bit shift-add multiply `(a * b) >> 1`.
fn trans(mut mem39212: u8, mem39213: u8) -> u8 {
    let mut mem39215: u8 = 0;
    let mut mem39214: u8 = 0;
    let mut carry: u8 = 0;
    for _ in 0..8 {
        carry = mem39212 & 1;
        mem39212 >>= 1;
        if carry != 0 {
            let sum = mem39215 as u16 + mem39213 as u16;
            mem39215 = sum as u8;
            carry = if sum > 255 { 1 } else { 0 };
        }
        let next_carry = mem39215 & 1;
        mem39215 = (mem39215 >> 1) | if carry != 0 { 128 } else { 0 };
        carry = next_carry;
    }
    let next_carry = mem39214 & 128;
    mem39214 = (mem39214 << 1) | if carry != 0 { 1 } else { 0 };
    carry = next_carry;
    let _ = mem39214;
    mem39215 = (mem39215 << 1) | if carry != 0 { 1 } else { 0 };
    mem39215
}
