use std::collections::HashMap;

/// Effective SAM phase-increment frequency step (~6805.6 / 256, ~7000 / 256 per locusXMX).
pub const SAM_HZ_PER_STEP: f64 = 27.34;

#[inline]
pub fn hz_to_sam_byte(hz: f64) -> u8 {
    (hz / SAM_HZ_PER_STEP).round().clamp(1.0, 255.0) as u8
}

#[inline]
pub fn sam_byte_to_hz(byte: u8) -> f64 {
    byte as f64 * SAM_HZ_PER_STEP
}

/// Seven consonant groups from 한태동 『세종대의 음성학』 (그림 82 / 표 26)
/// mapped against SAM (1982) `RenderTabs.h` phoneme indices.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ConsonantGroup {
    Labial,
    Glottal,
    Semidental,
    Dental,
    Velar,
    Liquid,
    Alveolar,
}

impl ConsonantGroup {
    pub const ALL: [ConsonantGroup; 7] = [
        ConsonantGroup::Labial,
        ConsonantGroup::Glottal,
        ConsonantGroup::Semidental,
        ConsonantGroup::Dental,
        ConsonantGroup::Velar,
        ConsonantGroup::Liquid,
        ConsonantGroup::Alveolar,
    ];

    /// SAM phoneme indices belonging to this group (including internal burst/transition frames).
    pub fn phoneme_indices(self) -> &'static [u8] {
        match self {
            ConsonantGroup::Labial => &[27, 34, 40, 54, 55, 56, 66, 67, 68],
            ConsonantGroup::Glottal => &[31, 36, 37],
            ConsonantGroup::Semidental => &[38, 39],
            ConsonantGroup::Dental => &[32, 33, 42, 43, 44, 45, 46],
            ConsonantGroup::Velar => &[29, 60, 61, 62, 63, 64, 65, 72, 73, 74, 75, 76, 77],
            ConsonantGroup::Liquid => &[18, 19, 23, 24],
            ConsonantGroup::Alveolar => &[28, 30, 35, 41, 57, 58, 59, 69, 70, 71],
        }
    }

    /// Han Tae-dong pseudo-vowel coordinates `(F1 Hz, F2 Hz)` from locusXMX Table 3 / Figure 2.
    pub fn han_coords_hz(self) -> (f64, f64) {
        match self {
            ConsonantGroup::Labial => (780.0, 1000.0),     // 순음 〈ㅏ〉
            ConsonantGroup::Glottal => (710.0, 1100.0),    // 후음 〈ㆍ〉
            ConsonantGroup::Semidental => (660.0, 1270.0), // 반치음 〈ㅗ〉 (未解明)
            ConsonantGroup::Dental => (600.0, 1400.0),     // 치음 〈ㅓ〉
            ConsonantGroup::Velar => (540.0, 1600.0),      // 아음 〈ㅡ〉
            ConsonantGroup::Liquid => (480.0, 1800.0),     // 반설음 〈ㅜ〉 (未解明)
            ConsonantGroup::Alveolar => (440.0, 2150.0),   // 설음 〈ㅣ〉
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        match name.trim().to_lowercase().as_str() {
            "labial" | "순음" | "궁" | "lip" => Some(ConsonantGroup::Labial),
            "glottal" | "후음" | "우" => Some(ConsonantGroup::Glottal),
            "semidental" | "반치음" | "변상" => Some(ConsonantGroup::Semidental),
            "dental" | "치음" | "상" => Some(ConsonantGroup::Dental),
            "velar" | "아음" | "각" => Some(ConsonantGroup::Velar),
            "liquid" | "반설음" | "변치" => Some(ConsonantGroup::Liquid),
            "alveolar" | "설음" | "치" => Some(ConsonantGroup::Alveolar),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct FormantOverride {
    pub f1_hz: Option<f64>,
    pub f2_hz: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LocusPreset {
    SamBaseline,
    HanFull,
    HanF2Only,
    HanF1Only,
}

impl LocusPreset {
    pub fn from_name(name: &str) -> Option<Self> {
        match name.trim().to_lowercase().as_str() {
            "sam" | "baseline" | "sam-baseline" => Some(LocusPreset::SamBaseline),
            "han" | "han-full" | "full" => Some(LocusPreset::HanFull),
            "han-f2" | "f2" | "f2-only" => Some(LocusPreset::HanF2Only),
            "han-f1" | "f1" | "f1-only" => Some(LocusPreset::HanF1Only),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct FormantOverrides {
    /// Per-phoneme (0..80) F1/F2 overrides in Hz
    pub by_phoneme: HashMap<u8, FormantOverride>,
}

impl FormantOverrides {
    pub fn from_preset(preset: LocusPreset) -> Self {
        let mut ov = Self::default();
        if preset == LocusPreset::SamBaseline {
            return ov;
        }
        for group in ConsonantGroup::ALL {
            let (f1, f2) = group.han_coords_hz();
            match preset {
                LocusPreset::SamBaseline => {}
                LocusPreset::HanFull => ov.set_group(group, Some(f1), Some(f2)),
                LocusPreset::HanF2Only => ov.set_group(group, None, Some(f2)),
                LocusPreset::HanF1Only => ov.set_group(group, Some(f1), None),
            }
        }
        ov
    }

    pub fn set_group(&mut self, group: ConsonantGroup, f1_hz: Option<f64>, f2_hz: Option<f64>) {
        for &idx in group.phoneme_indices() {
            let entry = self.by_phoneme.entry(idx).or_default();
            if f1_hz.is_some() {
                entry.f1_hz = f1_hz;
            }
            if f2_hz.is_some() {
                entry.f2_hz = f2_hz;
            }
        }
    }

    pub fn set_phoneme_by_name(
        &mut self,
        name: &str,
        f1_hz: Option<f64>,
        f2_hz: Option<f64>,
    ) -> Result<(), String> {
        let indices: &[u8] = match name.trim().to_uppercase().as_str() {
            "RX" => &[18],
            "LX" => &[19],
            "R" => &[23],
            "L" => &[24],
            "M" => &[27],
            "N" => &[28],
            "NX" => &[29],
            "DX" => &[30],
            "Q" => &[31],
            "S" => &[32],
            "SH" => &[33],
            "F" => &[34],
            "TH" => &[35],
            "/H" => &[36],
            "/X" => &[37],
            "Z" => &[38],
            "ZH" => &[39],
            "V" => &[40],
            "DH" => &[41],
            "CH" => &[42, 43],
            "J" => &[44, 45, 46],
            "B" => &[54, 55, 56],
            "D" => &[57, 58, 59],
            "G" => &[60, 61, 62],
            "GX" => &[63, 64, 65],
            "P" => &[66, 67, 68],
            "T" => &[69, 70, 71],
            "K" => &[72, 73, 74],
            "KX" => &[75, 76, 77],
            other => return Err(format!("Unknown group or phoneme '{other}'")),
        };
        for &idx in indices {
            let entry = self.by_phoneme.entry(idx).or_default();
            if f1_hz.is_some() {
                entry.f1_hz = f1_hz;
            }
            if f2_hz.is_some() {
                entry.f2_hz = f2_hz;
            }
        }
        Ok(())
    }

    pub fn set_group_or_phoneme(
        &mut self,
        target: &str,
        f1_hz: Option<f64>,
        f2_hz: Option<f64>,
    ) -> Result<(), String> {
        if let Some(group) = ConsonantGroup::from_name(target) {
            self.set_group(group, f1_hz, f2_hz);
            Ok(())
        } else {
            self.set_phoneme_by_name(target, f1_hz, f2_hz)
        }
    }

    pub fn apply_to_tables(&self, freq1: &mut [u8; 80], freq2: &mut [u8; 80]) {
        for (&idx, ov) in &self.by_phoneme {
            let i = idx as usize;
            if i >= 80 {
                continue;
            }
            if let Some(f1) = ov.f1_hz {
                freq1[i] = hz_to_sam_byte(f1);
            }
            if let Some(f2) = ov.f2_hz {
                freq2[i] = hz_to_sam_byte(f2);
            }
        }
    }

    pub fn len(&self) -> usize {
        self.by_phoneme.len()
    }

    pub fn is_empty(&self) -> bool {
        self.by_phoneme.is_empty()
    }
}
