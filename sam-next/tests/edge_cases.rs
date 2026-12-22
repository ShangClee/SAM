use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use sam_next::{
    chunk_text, map_sam_speed_to_neural_speed, normalize_text, synthesize, synthesize_neural_wav,
    synthesize_with_mode, synthesize_with_options, EnhanceOptions, FormantOverrides, LocusPreset,
    NeuralBackend, NeuralConfig, PronunciationConfig, SamErrorCode, SynthesisMode, VoiceParams,
};

#[test]
fn auto_grow_vs_fixed_4k_buffer() {
    let phrase = "Small buffer test for safe bounds checking";
    let mut fixed = VoiceParams::sam();
    fixed.buffer_bytes = 4096;
    let res_fixed = synthesize(phrase, false, fixed).expect("fixed 4K should not panic");
    assert_eq!(res_fixed.pcm_u8.len(), 4096);

    let res_auto = synthesize(phrase, false, VoiceParams::sam()).expect("auto-grow should succeed");
    assert!(
        res_auto.pcm_u8.len() > 4096,
        "auto-grow should exceed 4K for longer speech"
    );
    assert_eq!(&res_auto.pcm_u8[..4096], &res_fixed.pcm_u8[..4096]);
}

#[test]
fn long_text_chunks_and_synthesizes() {
    let long_text = "Software Automatic Mouth was originally released in 1982 for the Commodore 64. \
        This modern Rust and TypeScript edition removes arbitrary length limits by splitting \
        long passages along sentence boundaries, while keeping authentic output bit-exact for \
        every classic phrase. Thank you for listening!";
    assert!(long_text.len() > 250);

    let chunks = chunk_text(long_text, 180);
    assert!(chunks.len() >= 2);
    for c in &chunks {
        assert!(c.len() <= 180, "chunk too long: {}", c.len());
    }

    let res = synthesize(long_text, false, VoiceParams::sam()).expect("long synthesis failed");
    assert!(res.pcm_u8.len() > 50_000);
}

#[test]
fn empty_and_whitespace_return_error() {
    for input in ["", "   ", "\n\t"] {
        let err = synthesize(input, false, VoiceParams::sam()).unwrap_err();
        assert_eq!(err.code, SamErrorCode::EmptyInput);
    }
}

#[test]
fn unicode_and_punctuation_do_not_panic() {
    let out = synthesize_with_mode(
        "“Hello”—world… café 100%!",
        false,
        VoiceParams::sam(),
        SynthesisMode::EnhancedFull,
        None,
        EnhanceOptions::default(),
    )
    .expect("unicode/punctuation should not fail");
    assert!(out.enhanced_f32.unwrap().len() > 1000);
}

#[test]
fn pronunciation_normalization_cases() {
    let mut cfg = PronunciationConfig::default();
    cfg.exceptions.insert("FOOBAR".to_string(), "FOO BAR".to_string());

    let out = normalize_text(
        "Mr. Smith paid $12.50 in 1982 (50% off) via JSON & WASM for foobar, Pi is 3.14.",
        &cfg,
    );
    assert!(out.contains("MISTER"), "got: {out}");
    assert!(out.contains("TWELVE DOLLARS AND FIFTY CENTS"), "got: {out}");
    assert!(out.contains("NINETEEN EIGHTY TWO"), "got: {out}");
    assert!(out.contains("FIFTY PERCENT"), "got: {out}");
    assert!(out.contains("JAY SAWN"), "got: {out}");
    assert!(out.contains("WAH ZUM"), "got: {out}");
    assert!(out.contains("FOO BAR"), "got: {out}");
    assert!(out.contains("THREE POINT ONE FOUR"), "got: {out}");
}

#[test]
fn enhanced_full_is_deterministic_and_valid() {
    let opts = EnhanceOptions::default();
    let a = synthesize_with_mode(
        "She sells seashells by the seashore!",
        false,
        VoiceParams::sam(),
        SynthesisMode::EnhancedFull,
        None,
        opts,
    )
    .unwrap();
    let b = synthesize_with_mode(
        "She sells seashells by the seashore!",
        false,
        VoiceParams::sam(),
        SynthesisMode::EnhancedFull,
        None,
        opts,
    )
    .unwrap();

    let fa = a.enhanced_f32.as_ref().unwrap();
    let fb = b.enhanced_f32.as_ref().unwrap();
    assert_eq!(fa, fb, "EnhancedFull must be deterministic");

    let mut peak = 0.0f32;
    let mut sum = 0.0f32;
    for &s in fa {
        assert!(s.is_finite());
        assert!((-1.0..=1.0).contains(&s));
        peak = peak.max(s.abs());
        sum += s;
    }
    assert!(peak > 0.5 && peak <= 0.91, "unexpected peak: {peak}");
    let mean = (sum / fa.len() as f32).abs();
    assert!(mean < 0.02, "DC offset too high: {mean}");
    assert!(fa[0].abs() < 1e-4);
    assert!(fa[fa.len() - 1].abs() < 1e-3);

    // Check duration is reasonably close to Authentic mode (at 2x sample rate)
    let auth = synthesize(
        "She sells seashells by the seashore.",
        false,
        VoiceParams::sam(),
    )
    .unwrap();
    let expected_len = auth.pcm_u8.len() * 2;
    let ratio = fa.len() as f64 / expected_len as f64;
    assert!(
        (0.75..=1.25).contains(&ratio),
        "EnhancedFull duration ratio out of range: {ratio:.3} (enh={}, auth*2={})",
        fa.len(),
        expected_len
    );

    // Valid 16-bit 44.1 kHz WAV header
    let wav = a.to_wav_i16().unwrap();
    assert_eq!(&wav[0..4], b"RIFF");
    assert_eq!(&wav[8..12], b"WAVE");
    assert_eq!(u32::from_le_bytes(wav[24..28].try_into().unwrap()), 44_100);
    assert_eq!(u16::from_le_bytes(wav[34..36].try_into().unwrap()), 16);
}

#[test]
fn klatt_mode_is_deterministic_and_valid() {
    let opts = EnhanceOptions::default();
    let phrase = "She sells seashells? Listen to this warm, natural Klatt voice!";
    let a = synthesize_with_mode(
        phrase,
        false,
        VoiceParams::sam(),
        SynthesisMode::Klatt,
        None,
        opts,
    )
    .expect("Klatt synthesis failed");
    let b = synthesize_with_mode(
        phrase,
        false,
        VoiceParams::sam(),
        SynthesisMode::Klatt,
        None,
        opts,
    )
    .expect("Klatt synthesis failed");

    let fa = a.enhanced_f32.as_ref().unwrap();
    let fb = b.enhanced_f32.as_ref().unwrap();
    assert_eq!(fa, fb, "Klatt mode must be deterministic");

    let mut peak = 0.0f32;
    let mut sum = 0.0f32;
    for &s in fa {
        assert!(s.is_finite(), "non-finite sample in Klatt output");
        assert!((-1.0..=1.0).contains(&s), "sample out of [-1, 1]: {s}");
        peak = peak.max(s.abs());
        sum += s;
    }
    assert!(peak > 0.5 && peak <= 0.91, "unexpected Klatt peak: {peak}");
    let mean = (sum / fa.len() as f32).abs();
    assert!(mean < 0.02, "Klatt DC offset too high: {mean}");
    assert!(fa[0].abs() < 1e-4, "fade-in should start near zero");
    assert!(fa[fa.len() - 1].abs() < 1e-3, "fade-out should end near zero");

    let auth = synthesize(
        "She sells seashells. Listen to this warm, natural Klatt voice.",
        false,
        VoiceParams::sam(),
    )
    .unwrap();
    let ratio = fa.len() as f64 / (auth.pcm_u8.len() as f64 * 2.0);
    assert!(
        (0.70..=1.35).contains(&ratio),
        "Klatt duration ratio out of range: {ratio:.3}"
    );

    let wav = a.to_wav_i16().unwrap();
    assert_eq!(&wav[0..4], b"RIFF");
    assert_eq!(&wav[8..12], b"WAVE");
    assert_eq!(u32::from_le_bytes(wav[24..28].try_into().unwrap()), 44_100);
    assert_eq!(u16::from_le_bytes(wav[34..36].try_into().unwrap()), 16);

    // Exercise all 6 voice presets and sing mode
    let presets = [
        VoiceParams::sam(),
        VoiceParams::elf(),
        VoiceParams::little_robot(),
        VoiceParams::stuffy_guy(),
        VoiceParams::little_old_lady(),
        VoiceParams::extra_terrestrial(),
    ];
    for mut p in presets {
        let out = synthesize_with_mode(
            "Hello world",
            false,
            p,
            SynthesisMode::Klatt,
            None,
            opts,
        )
        .unwrap();
        let buf = out.enhanced_f32.unwrap();
        assert!(buf.iter().all(|s| s.is_finite()));
        p.singmode = true;
        let sing = synthesize_with_mode(
            "Hello world",
            false,
            p,
            SynthesisMode::Klatt,
            None,
            opts,
        )
        .unwrap();
        assert!(sing.enhanced_f32.unwrap().iter().all(|s| s.is_finite()));
    }
}

#[test]
fn expanded_dictionary_synthesizes_cleanly() {
    let sentence =
        "The people said they would listen to the natural voice quality on Wednesday.";
    let out = synthesize_with_mode(
        sentence,
        false,
        VoiceParams::sam(),
        SynthesisMode::Klatt,
        None,
        EnhanceOptions::default(),
    )
    .expect("expanded dictionary sentence should synthesize cleanly");
    assert!(out.enhanced_f32.unwrap().len() > 20_000);
}

#[test]
fn neural_speed_mapping_and_empty_error() {
    assert!((map_sam_speed_to_neural_speed(72) - 1.0).abs() < 1e-4);
    assert!((map_sam_speed_to_neural_speed(36) - 2.0).abs() < 1e-4);
    assert!((map_sam_speed_to_neural_speed(144) - 0.5).abs() < 1e-4);
    assert!((map_sam_speed_to_neural_speed(0) - 2.0).abs() < 1e-4);
    assert!((map_sam_speed_to_neural_speed(255) - 0.5).abs() < 1e-4);

    let cfg = NeuralConfig::default();
    let err = synthesize_neural_wav("   ", &cfg).unwrap_err();
    assert_eq!(err.code, SamErrorCode::EmptyInput);

    let piper_cfg = NeuralConfig {
        backend: NeuralBackend::Piper,
        model_path: Some(PathBuf::from("/nonexistent/sam_next_missing_voice.onnx")),
        ..NeuralConfig::default()
    };
    let err2 = synthesize_neural_wav("Hello", &piper_cfg).unwrap_err();
    assert_eq!(err2.code, SamErrorCode::Unknown);
    assert!(
        err2.message.contains("not found") || err2.message.contains("Piper"),
        "expected helpful error, got: {}",
        err2.message
    );
}

#[test]
fn consonant_locus_substitution_changes_output_and_preserves_baseline() {
    let opts = EnhanceOptions::default();
    let stops = "PAA4. TAA4. KAA4.";
    let voiced_stops = "BAA4. DAA4. GAA4.";
    let nasals_liquids = "MAA4. NAA4. LAA4.";

    // SamBaseline must be bit-for-bit identical to default synthesize
    let base_ov = FormantOverrides::from_preset(LocusPreset::SamBaseline);
    assert!(base_ov.is_empty());
    let base_default = synthesize(stops, true, VoiceParams::sam()).unwrap();
    let base_explicit = synthesize_with_options(
        stops,
        true,
        VoiceParams::sam(),
        SynthesisMode::Authentic,
        None,
        opts,
        Some(&base_ov),
    )
    .unwrap();
    assert_eq!(base_explicit.pcm_u8.as_ref().unwrap(), &base_default.pcm_u8);

    // HanFull, HanF2Only, and HanF1Only must alter output deterministically in Authentic & Klatt
    for preset in [
        LocusPreset::HanFull,
        LocusPreset::HanF2Only,
        LocusPreset::HanF1Only,
    ] {
        let ov = FormantOverrides::from_preset(preset);
        let auth_ov = synthesize_with_options(
            stops,
            true,
            VoiceParams::sam(),
            SynthesisMode::Authentic,
            None,
            opts,
            Some(&ov),
        )
        .unwrap();
        assert_ne!(
            auth_ov.pcm_u8.as_ref().unwrap(),
            &base_default.pcm_u8,
            "{preset:?} did not change Authentic stop synthesis"
        );

        let klatt_base = synthesize_with_options(
            voiced_stops,
            true,
            VoiceParams::sam(),
            SynthesisMode::Klatt,
            None,
            opts,
            None,
        )
        .unwrap();
        let klatt_ov = synthesize_with_options(
            voiced_stops,
            true,
            VoiceParams::sam(),
            SynthesisMode::Klatt,
            None,
            opts,
            Some(&ov),
        )
        .unwrap();
        assert_ne!(
            klatt_ov.enhanced_f32.as_ref().unwrap(),
            klatt_base.enhanced_f32.as_ref().unwrap(),
            "{preset:?} did not change Klatt voiced-stop synthesis"
        );
    }

    // Verify M/N/L/R overrides take effect (applied AFTER set_mouth_throat!)
    let nl_base = synthesize(nasals_liquids, true, VoiceParams::sam()).unwrap();
    let han_full = FormantOverrides::from_preset(LocusPreset::HanFull);
    let nl_ov = synthesize_with_options(
        nasals_liquids,
        true,
        VoiceParams::sam(),
        SynthesisMode::Authentic,
        None,
        opts,
        Some(&han_full),
    )
    .unwrap();
    assert_ne!(
        nl_ov.pcm_u8.as_ref().unwrap(),
        &nl_base.pcm_u8,
        "HanFull did not affect nasals/liquids (check set_mouth_throat ordering!)"
    );
}

#[test]
fn cli_smoke_modes_preset_and_stdin() {
    let bin = env!("CARGO_BIN_EXE_sam-next");
    let tmp = PathBuf::from(std::env::temp_dir()).join("sam_next_cli_smoke.wav");

    for mode in ["enhanced-full", "klatt"] {
        let mut child = Command::new(bin)
            .args(["-mode", mode, "-preset", "elf", "-wav", tmp.to_str().unwrap(), "-"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("failed to spawn sam-next");
        child
            .stdin
            .as_mut()
            .unwrap()
            .write_all(b"Hello from stdin!")
            .unwrap();
        let out = child.wait_with_output().unwrap();
        assert!(out.status.success(), "mode {mode} stderr: {}", String::from_utf8_lossy(&out.stderr));
        let wav = std::fs::read(&tmp).expect("wav missing");
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(u32::from_le_bytes(wav[24..28].try_into().unwrap()), 44_100);
    }

    // Smoke test -locus and -formant flags
    let out = Command::new(bin)
        .args([
            "-phonetic",
            "-locus",
            "han-full",
            "-formant",
            "velar=540,1600",
            "-wav",
            tmp.to_str().unwrap(),
            "PAA4. TAA4. KAA4.",
        ])
        .output()
        .expect("failed to run sam-next with -locus/-formant");
    assert!(out.status.success(), "stderr: {}", String::from_utf8_lossy(&out.stderr));
    let wav = std::fs::read(&tmp).expect("wav missing");
    assert_eq!(&wav[0..4], b"RIFF");
    let _ = std::fs::remove_file(&tmp);
}
