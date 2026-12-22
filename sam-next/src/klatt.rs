use std::f64::consts::PI;

pub const KLATT_SAMPLE_RATE: u32 = 44_100;
const SR: f64 = KLATT_SAMPLE_RATE as f64;
const COEFF_UPDATE_INTERVAL: usize = 16;

/// Snapshot of SAM's frame arrays prepared by `RenderState::prepare_frames()`,
/// used by the 44.1 kHz Klatt formant synthesizer.
pub struct KlattFrames {
    pub total_frames: usize,
    pub pitches: [u8; 256],
    pub frequency1: [u8; 256],
    pub frequency2: [u8; 256],
    pub frequency3: [u8; 256],
    pub amplitude1: [u8; 256],
    pub amplitude2: [u8; 256],
    pub amplitude3: [u8; 256],
    pub sampled_consonant_flag: [u8; 256],
    pub phoneme_id: [u8; 256],
}

/// Standard Klatt 2nd-order digital formant resonator (all-pole, unity DC gain).
#[derive(Debug, Clone)]
pub struct BiquadResonator {
    a: f64,
    b: f64,
    c: f64,
    y1: f64,
    y2: f64,
}

impl Default for BiquadResonator {
    fn default() -> Self {
        Self::new(500.0, 100.0)
    }
}

impl BiquadResonator {
    pub fn new(freq_hz: f64, bw_hz: f64) -> Self {
        let mut r = Self {
            a: 1.0,
            b: 0.0,
            c: 0.0,
            y1: 0.0,
            y2: 0.0,
        };
        r.set_params(freq_hz, bw_hz);
        r
    }

    pub fn set_params(&mut self, freq_hz: f64, bw_hz: f64) {
        let f = freq_hz.clamp(20.0, SR * 0.46);
        let bw = bw_hz.clamp(25.0, SR * 0.35);
        let r = (-PI * bw / SR).exp();
        let c = -(r * r);
        let b = 2.0 * r * (2.0 * PI * f / SR).cos();
        let a = 1.0 - b - c;
        self.a = a;
        self.b = b;
        self.c = c;
    }

    #[inline]
    pub fn process(&mut self, x: f64) -> f64 {
        let mut y = self.a * x + self.b * self.y1 + self.c * self.y2;
        if !y.is_finite() {
            y = 0.0;
            self.y1 = 0.0;
            self.y2 = 0.0;
        } else {
            y = y.clamp(-16.0, 16.0);
            self.y2 = self.y1;
            self.y1 = y;
        }
        y
    }
}

/// Klatt 2nd-order digital anti-resonator (all-zero notch for nasal coupling).
#[derive(Debug, Clone)]
pub struct AntiResonator {
    a: f64,
    b: f64,
    c: f64,
    x1: f64,
    x2: f64,
}

impl AntiResonator {
    pub fn new(freq_hz: f64, bw_hz: f64) -> Self {
        let mut z = Self {
            a: 1.0,
            b: 0.0,
            c: 0.0,
            x1: 0.0,
            x2: 0.0,
        };
        z.set_params(freq_hz, bw_hz);
        z
    }

    pub fn set_params(&mut self, freq_hz: f64, bw_hz: f64) {
        let f = freq_hz.clamp(60.0, SR * 0.45);
        let bw = bw_hz.clamp(40.0, SR * 0.35);
        let r = (-PI * bw / SR).exp();
        let c_pole = -(r * r);
        let b_pole = 2.0 * r * (2.0 * PI * f / SR).cos();
        let a_pole = 1.0 - b_pole - c_pole;
        if a_pole.abs() < 1e-6 {
            self.a = 1.0;
            self.b = 0.0;
            self.c = 0.0;
            return;
        }
        self.a = 1.0 / a_pole;
        self.b = -b_pole / a_pole;
        self.c = -c_pole / a_pole;
    }

    #[inline]
    pub fn process(&mut self, x: f64) -> f64 {
        let mut y = self.a * x + self.b * self.x1 + self.c * self.x2;
        if !y.is_finite() {
            y = 0.0;
            self.x1 = 0.0;
            self.x2 = 0.0;
        } else {
            y = y.clamp(-16.0, 16.0);
            self.x2 = self.x1;
            self.x1 = x.clamp(-16.0, 16.0);
        }
        y
    }
}

/// Differentiated Rosenberg glottal pulse (tp = 0.40, tn = 0.16), normalized
/// to a comfortable peak (~1.0) so it models both glottal flow and lip radiation.
#[inline]
pub fn rosenberg_deriv(t: f64) -> f64 {
    const TP: f64 = 0.40;
    const TN: f64 = 0.16;
    const NORM: f64 = 1.0 / (0.5 * PI / TN);
    if t >= 0.0 && t < TP {
        0.5 * (PI / TP) * (PI * t / TP).sin() * NORM
    } else if t >= TP && t < TP + TN {
        -0.5 * (PI / TN) * (PI * (t - TP) / (2.0 * TN)).sin() * NORM
    } else {
        0.0
    }
}

#[derive(Debug, Clone, Copy)]
struct FrameTarget {
    f0: f64,
    f1: f64,
    f2: f64,
    f3: f64,
    bw1: f64,
    bw2: f64,
    bw3: f64,
    av: f64,
    af: f64,
    ah: f64,
    nasal_mix: f64,
    fric1_hz: f64,
    fric1_bw: f64,
    fric2_hz: f64,
    fric2_bw: f64,
    is_voiced: bool,
    is_pause: bool,
}

/// Stateful Klatt-style 44.1 kHz cascade/parallel formant synthesizer.
/// Keeping one instance across chunks lets resonators ring smoothly across breaths.
pub struct KlattSynth {
    r_f1: BiquadResonator,
    r_f2: BiquadResonator,
    r_f3: BiquadResonator,
    r_f4: BiquadResonator,
    r_f5: BiquadResonator,
    r_nasal: BiquadResonator,
    z_nasal: AntiResonator,
    r_fric1: BiquadResonator,
    r_fric2: BiquadResonator,

    glottal_phase: f64,
    rng_state: u32,
    jitter_factor: f64,
    asp_prev: f64,
    fric_prev: f64,

    s_f0: f64,
    s_f1: f64,
    s_f2: f64,
    s_f3: f64,
    s_bw1: f64,
    s_bw2: f64,
    s_bw3: f64,
    s_av: f64,
    s_af: f64,
    s_ah: f64,
    s_nasal: f64,
    s_fric1_hz: f64,
    s_fric1_bw: f64,
    s_fric2_hz: f64,
    s_fric2_bw: f64,
    initialized: bool,
}

impl Default for KlattSynth {
    fn default() -> Self {
        Self::new()
    }
}

impl KlattSynth {
    pub fn new() -> Self {
        Self {
            r_f1: BiquadResonator::new(500.0, 65.0),
            r_f2: BiquadResonator::new(1500.0, 95.0),
            r_f3: BiquadResonator::new(2500.0, 140.0),
            r_f4: BiquadResonator::new(3500.0, 250.0),
            r_f5: BiquadResonator::new(4500.0, 350.0),
            r_nasal: BiquadResonator::new(280.0, 90.0),
            z_nasal: AntiResonator::new(1100.0, 250.0),
            r_fric1: BiquadResonator::new(4800.0, 900.0),
            r_fric2: BiquadResonator::new(2600.0, 700.0),
            glottal_phase: 0.0,
            rng_state: 0x4B4C_4154,
            jitter_factor: 1.0,
            asp_prev: 0.0,
            fric_prev: 0.0,
            s_f0: 120.0,
            s_f1: 500.0,
            s_f2: 1500.0,
            s_f3: 2500.0,
            s_bw1: 65.0,
            s_bw2: 95.0,
            s_bw3: 140.0,
            s_av: 0.0,
            s_af: 0.0,
            s_ah: 0.0,
            s_nasal: 0.0,
            s_fric1_hz: 4800.0,
            s_fric1_bw: 900.0,
            s_fric2_hz: 2600.0,
            s_fric2_bw: 700.0,
            initialized: false,
        }
    }

    #[inline]
    fn next_noise(&mut self) -> f64 {
        let mut x = self.rng_state;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng_state = x;
        (x as f64 / u32::MAX as f64) * 2.0 - 1.0
    }

    fn frame_target(frames: &KlattFrames, y: usize, prosody_scale: f64) -> FrameTarget {
        let ph = frames.phoneme_id[y];
        let pitch_byte = frames.pitches[y].max(16) as f64;
        let f0 = ((6805.56 / pitch_byte) * prosody_scale).clamp(55.0, 420.0);

        let f1_raw = frames.frequency1[y] as f64 * 27.0;
        let f2_raw = frames.frequency2[y] as f64 * 27.0;
        let f3_raw = frames.frequency3[y] as f64 * 27.0;
        let f1 = f1_raw.clamp(180.0, 1100.0);
        let f2 = f2_raw.clamp(550.0, 3100.0);
        let f3 = f3_raw.clamp(1500.0, 4100.0);

        let a1 = (frames.amplitude1[y] & 0x0f) as f64;
        let a2 = (frames.amplitude2[y] & 0x0f) as f64;
        let a3 = (frames.amplitude3[y] & 0x0f) as f64;
        let amp_max = a1.max(a2).max(a3) / 15.0;

        let mut t = FrameTarget {
            f0,
            f1,
            f2,
            f3,
            bw1: 65.0,
            bw2: 95.0,
            bw3: 140.0,
            av: 0.0,
            af: 0.0,
            ah: 0.0,
            nasal_mix: 0.0,
            fric1_hz: 4800.0,
            fric1_bw: 900.0,
            fric2_hz: 2600.0,
            fric2_bw: 700.0,
            is_voiced: false,
            is_pause: false,
        };

        match ph {
            // Pause, punctuation, glottal stop
            0..=4 | 31 => {
                t.is_pause = true;
            }
            // Nasals: M, N, NX
            27..=29 => {
                t.bw1 = 110.0;
                t.bw2 = 160.0;
                t.bw3 = 200.0;
                t.av = amp_max.max(0.45) * 0.72;
                t.ah = 0.02;
                t.nasal_mix = 0.55;
                t.is_voiced = true;
            }
            // Flap DX
            30 => {
                t.bw1 = 90.0;
                t.av = 0.25;
                t.af = 0.08;
                t.fric1_hz = 3200.0;
                t.fric1_bw = 1000.0;
                t.is_voiced = true;
            }
            // Aspiration /H, /X routed through vowel cascade
            36 | 37 => {
                t.bw1 = 110.0;
                t.bw2 = 140.0;
                t.bw3 = 200.0;
                t.ah = 0.42;
            }
            // Unvoiced fricatives
            32 => {
                // S
                t.af = 0.46;
                t.fric1_hz = 6200.0;
                t.fric1_bw = 1100.0;
                t.fric2_hz = 4200.0;
                t.fric2_bw = 900.0;
            }
            33 | 42 | 43 => {
                // SH, CH
                t.af = 0.42;
                t.fric1_hz = 2800.0;
                t.fric1_bw = 850.0;
                t.fric2_hz = 4600.0;
                t.fric2_bw = 1100.0;
            }
            34 | 35 => {
                // F, TH
                t.af = 0.24;
                t.fric1_hz = 2200.0;
                t.fric1_bw = 1400.0;
                t.fric2_hz = 5500.0;
                t.fric2_bw = 1800.0;
            }
            // Voiced fricatives
            38 => {
                // Z
                t.av = amp_max.max(0.45) * 0.58;
                t.af = 0.30;
                t.fric1_hz = 6000.0;
                t.fric1_bw = 1100.0;
                t.fric2_hz = 4000.0;
                t.fric2_bw = 950.0;
                t.is_voiced = true;
            }
            39 | 44 | 45 => {
                // ZH, J
                t.av = amp_max.max(0.45) * 0.60;
                t.af = 0.26;
                t.fric1_hz = 2800.0;
                t.fric1_bw = 850.0;
                t.fric2_hz = 4400.0;
                t.fric2_bw = 1100.0;
                t.is_voiced = true;
            }
            40 | 41 => {
                // V, DH
                t.av = amp_max.max(0.45) * 0.62;
                t.af = 0.14;
                t.fric1_hz = 2200.0;
                t.fric1_bw = 1400.0;
                t.fric2_hz = 5000.0;
                t.fric2_bw = 1800.0;
                t.is_voiced = true;
            }
            46 => {
                // J release burst
                t.av = 0.30;
                t.af = 0.28;
                t.fric1_hz = 3200.0;
                t.fric1_bw = 900.0;
                t.fric2_hz = 4600.0;
                t.fric2_bw = 1100.0;
                t.is_voiced = true;
            }
            // Voiced plosive closures: B, D, G, GX
            54 | 57 | 60 | 63 => {
                // Keep t.f1 = f1 so locus F1 substitution affects voiced closures too.
                t.bw1 = 120.0;
                t.av = 0.18;
                t.is_voiced = true;
            }
            // Voiced plosive bursts & transitions
            55 | 56 | 58 | 59 | 61 | 62 | 64 | 65 => {
                let (hz, bw) = match ph {
                    55 | 56 => (900.0, 450.0),   // B
                    58 | 59 => (3800.0, 900.0),  // D
                    _ => (2100.0, 650.0),        // G/GX
                };
                let is_burst = matches!(ph, 55 | 58 | 61 | 64);
                t.av = if is_burst { 0.38 } else { 0.55 };
                t.af = if is_burst { 0.28 } else { 0.08 };
                t.ah = if is_burst { 0.16 } else { 0.06 };
                t.fric1_hz = hz;
                t.fric1_bw = bw;
                t.fric2_hz = hz * 1.4;
                t.fric2_bw = bw * 1.3;
                t.is_voiced = true;
            }
            // Unvoiced plosive closures: P, T, K, KX
            66 | 69 | 72 | 75 => {
                t.is_pause = true;
            }
            // Unvoiced plosive bursts & VOT aspiration
            67 | 68 | 70 | 71 | 73 | 74 | 76 | 77 => {
                let (hz, bw) = match ph {
                    67 | 68 => (950.0, 500.0),   // P
                    70 | 71 => (4000.0, 950.0),  // T
                    _ => (2200.0, 700.0),        // K/KX
                };
                let is_burst = matches!(ph, 67 | 70 | 73 | 76);
                t.af = if is_burst { 0.38 } else { 0.12 };
                t.ah = if is_burst { 0.24 } else { 0.30 };
                t.fric1_hz = hz;
                t.fric1_bw = bw;
                t.fric2_hz = hz * 1.5;
                t.fric2_bw = bw * 1.3;
            }
            // Vowels, diphthongs, liquids, glides (5..26, 48..53)
            _ => {
                t.bw1 = 65.0;
                t.bw2 = 95.0;
                t.bw3 = 140.0;
                t.av = amp_max.max(0.18) * 0.92;
                t.ah = if t.av > 0.05 { 0.035 } else { 0.0 };
                t.is_voiced = t.av > 0.05;
            }
        }

        // Fallback if a phoneme flagged as sampled consonant wasn't matched above
        let flag = frames.sampled_consonant_flag[y];
        if (flag & 248) != 0 && t.af == 0.0 && !t.is_pause && ph != 36 && ph != 37 {
            t.af = 0.28;
            t.av = 0.0;
            t.is_voiced = false;
        }

        t
    }

    pub fn render_chunk(
        &mut self,
        frames: &KlattFrames,
        throat: u8,
        speed: u8,
        singmode: bool,
        is_question: bool,
        out: &mut Vec<f32>,
    ) {
        let total = frames.total_frames;
        if total == 0 {
            return;
        }

        let throat_scale = (throat as f64 / 128.0).clamp(0.75, 1.35);
        let f4_hz = (3500.0 * throat_scale).clamp(2600.0, 4600.0);
        let f5_hz = (4500.0 * throat_scale).clamp(3400.0, 5800.0);
        self.r_f4.set_params(f4_hz, 250.0);
        self.r_f5.set_params(f5_hz, 350.0);

        let frame_samples = ((speed.max(1) as f64) * 6.48).round().max(16.0) as usize;
        out.reserve(total * frame_samples);

        const SMOOTH: f64 = 0.012; // ~1.9 ms time constant at 44.1 kHz
        let mut coeff_ctr = 0usize;

        for y in 0..total {
            let pos_frac = if total > 1 {
                y as f64 / (total - 1) as f64
            } else {
                0.0
            };
            let prosody_scale = if singmode {
                1.0
            } else {
                // Gentle phrase declination (+4% -> -6%)
                let mut s = 1.04 - 0.10 * pos_frac;
                // Gentle question rise over the final 25% of frames
                if is_question && pos_frac > 0.75 {
                    let q = (pos_frac - 0.75) / 0.25;
                    s += 0.14 * q;
                }
                s
            };

            let cur = Self::frame_target(frames, y, prosody_scale);
            let next_y = (y + 1).min(total - 1);
            let next_frac = if total > 1 {
                next_y as f64 / (total - 1) as f64
            } else {
                0.0
            };
            let next_prosody = if singmode {
                1.0
            } else {
                let mut s = 1.04 - 0.10 * next_frac;
                if is_question && next_frac > 0.75 {
                    let q = (next_frac - 0.75) / 0.25;
                    s += 0.14 * q;
                }
                s
            };
            let next = Self::frame_target(frames, next_y, next_prosody);

            let interp_ok = !cur.is_pause && !next.is_pause && cur.is_voiced == next.is_voiced;

            if !self.initialized {
                self.s_f0 = cur.f0;
                self.s_f1 = cur.f1;
                self.s_f2 = cur.f2;
                self.s_f3 = cur.f3;
                self.s_bw1 = cur.bw1;
                self.s_bw2 = cur.bw2;
                self.s_bw3 = cur.bw3;
                self.s_av = cur.av;
                self.s_af = cur.af;
                self.s_ah = cur.ah;
                self.s_nasal = cur.nasal_mix;
                self.s_fric1_hz = cur.fric1_hz;
                self.s_fric1_bw = cur.fric1_bw;
                self.s_fric2_hz = cur.fric2_hz;
                self.s_fric2_bw = cur.fric2_bw;
                self.initialized = true;
            }

            let inv_len = 1.0 / frame_samples as f64;
            for i in 0..frame_samples {
                let frac = if interp_ok { i as f64 * inv_len } else { 0.0 };
                let lerp = |a: f64, b: f64| a + (b - a) * frac;

                let tf0 = lerp(cur.f0, next.f0);
                let tf1 = lerp(cur.f1, next.f1);
                let tf2 = lerp(cur.f2, next.f2);
                let tf3 = lerp(cur.f3, next.f3);
                let tbw1 = lerp(cur.bw1, next.bw1);
                let tbw2 = lerp(cur.bw2, next.bw2);
                let tbw3 = lerp(cur.bw3, next.bw3);
                let tav = lerp(cur.av, next.av);
                let taf = lerp(cur.af, next.af);
                let tah = lerp(cur.ah, next.ah);
                let tnasal = lerp(cur.nasal_mix, next.nasal_mix);
                let tfric1_hz = lerp(cur.fric1_hz, next.fric1_hz);
                let tfric1_bw = lerp(cur.fric1_bw, next.fric1_bw);
                let tfric2_hz = lerp(cur.fric2_hz, next.fric2_hz);
                let tfric2_bw = lerp(cur.fric2_bw, next.fric2_bw);

                self.s_f0 += SMOOTH * (tf0 - self.s_f0);
                self.s_f1 += SMOOTH * (tf1 - self.s_f1);
                self.s_f2 += SMOOTH * (tf2 - self.s_f2);
                self.s_f3 += SMOOTH * (tf3 - self.s_f3);
                self.s_bw1 += SMOOTH * (tbw1 - self.s_bw1);
                self.s_bw2 += SMOOTH * (tbw2 - self.s_bw2);
                self.s_bw3 += SMOOTH * (tbw3 - self.s_bw3);
                self.s_av += SMOOTH * (tav - self.s_av);
                self.s_af += SMOOTH * (taf - self.s_af);
                self.s_ah += SMOOTH * (tah - self.s_ah);
                self.s_nasal += SMOOTH * (tnasal - self.s_nasal);
                self.s_fric1_hz += SMOOTH * (tfric1_hz - self.s_fric1_hz);
                self.s_fric1_bw += SMOOTH * (tfric1_bw - self.s_fric1_bw);
                self.s_fric2_hz += SMOOTH * (tfric2_hz - self.s_fric2_hz);
                self.s_fric2_bw += SMOOTH * (tfric2_bw - self.s_fric2_bw);

                if coeff_ctr == 0 {
                    self.r_f1.set_params(self.s_f1, self.s_bw1);
                    self.r_f2.set_params(self.s_f2, self.s_bw2);
                    self.r_f3.set_params(self.s_f3, self.s_bw3);
                    self.r_fric1.set_params(self.s_fric1_hz, self.s_fric1_bw);
                    self.r_fric2.set_params(self.s_fric2_hz, self.s_fric2_bw);
                }
                coeff_ctr = (coeff_ctr + 1) % COEFF_UPDATE_INTERVAL;

                // Glottal source + subtle deterministic jitter
                let glottal = rosenberg_deriv(self.glottal_phase) * self.s_av;
                let asp_raw = self.next_noise();
                let asp = 0.55 * asp_raw + 0.45 * self.asp_prev;
                self.asp_prev = asp_raw;
                let cascade_in = (glottal + asp * self.s_ah * 0.65) * 0.28;

                // Advance glottal phase
                let eff_f0 = if singmode {
                    self.s_f0
                } else {
                    self.s_f0 * self.jitter_factor
                };
                self.glottal_phase += eff_f0 / SR;
                if self.glottal_phase >= 1.0 {
                    self.glottal_phase -= 1.0;
                    if !singmode {
                        self.jitter_factor = 1.0 + self.next_noise() * 0.0025;
                    } else {
                        self.jitter_factor = 1.0;
                    }
                }

                // Cascade vocal tract F1 -> F2 -> F3 -> F4 -> F5
                let mut vocal = self.r_f1.process(cascade_in);
                vocal = self.r_f2.process(vocal);
                vocal = self.r_f3.process(vocal);
                vocal = self.r_f4.process(vocal);
                vocal = self.r_f5.process(vocal);

                // Optional nasal branch (anti-resonator notch + low nasal murmur)
                if self.s_nasal > 0.001 {
                    let notched = self.z_nasal.process(vocal);
                    let murmur = self.r_nasal.process(cascade_in) * 0.85;
                    vocal = vocal * (1.0 - self.s_nasal) + (notched * 0.45 + murmur) * self.s_nasal;
                }

                // Parallel frication / burst branch
                let fric_raw = self.next_noise();
                let fric_hp = fric_raw - 0.5 * self.fric_prev;
                self.fric_prev = fric_raw;
                let fric_in = fric_hp * self.s_af * 0.35;
                let fric = self.r_fric1.process(fric_in) * 0.65 + self.r_fric2.process(fric_in) * 0.35;

                // Combine & soft-limit for warm headroom
                let sample = ((vocal + fric) * 1.1).tanh() as f32;
                out.push(sample);
            }
        }
    }
}
