use std::fs;
use std::path::Path;

use sam_next::{
    enhance_audio, synthesize, EnhanceOptions, SamErrorCode, VoiceParams, NATIVE_SAMPLE_RATE,
};

fn read_wav_pcm(path: &Path) -> Vec<u8> {
    let bytes = fs::read(path).expect("failed to read golden wav");
    // Locate "data" subchunk
    let mut pos = 12;
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let size = u32::from_le_bytes(bytes[pos + 4..pos + 8].try_into().unwrap()) as usize;
        if id == b"data" {
            let start = pos + 8;
            let end = (start + size).min(bytes.len());
            return bytes[start..end].to_vec();
        }
        pos += 8 + size;
    }
    panic!("data chunk not found in {:?}", path);
}

#[test]
fn golden_wav_sample_parity() {
    let gold_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .join("test-assets/golden_wavs");

    let cases = [
        ("test_0.wav", "I am Sam"),
        ("test_1.wav", "Hello world"),
        ("test_2.wav", "Integration test"),
    ];

    for (file, phrase) in cases {
        let expected = read_wav_pcm(&gold_dir.join(file));
        let res = synthesize(phrase, false, VoiceParams::sam()).expect("synthesis failed");
        assert!(res.pcm_u8.len() >= expected.len(), "{file}: output shorter than golden");
        assert_eq!(
            &res.pcm_u8[..expected.len()],
            &expected[..],
            "{file}: PCM mismatch against golden wav"
        );
    }
}

#[test]
fn invalid_phoneme_reports_position() {
    let err = synthesize("/HEY2 @@@", true, VoiceParams::sam()).unwrap_err();
    assert_eq!(err.code, SamErrorCode::Parse);
    assert!(err.position.is_some());
}

#[test]
fn enhanced_dsp_invariants() {
    let res = synthesize("Hello world! I am SAM.", false, VoiceParams::sam()).unwrap();
    let opts = EnhanceOptions::default();
    let enhanced = enhance_audio(&res.pcm_u8, opts);

    assert!(!enhanced.is_empty());
    let expected_len = ((res.pcm_u8.len() as f64)
        * (opts.output_sample_rate as f64 / NATIVE_SAMPLE_RATE as f64))
        .round() as usize;
    assert_eq!(enhanced.len(), expected_len);

    let mut peak = 0.0f32;
    let mut sum = 0.0f32;
    for &s in &enhanced {
        assert!(s.is_finite());
        assert!((-1.0..=1.0).contains(&s));
        peak = peak.max(s.abs());
        sum += s;
    }
    assert!(peak <= 0.91 && peak > 0.5, "unexpected peak: {peak}");
    let mean = (sum / enhanced.len() as f32).abs();
    assert!(mean < 0.02, "DC offset too high: {mean}");
    assert!(enhanced[0].abs() < 1e-4, "fade-in should start near zero");
    assert!(
        enhanced[enhanced.len() - 1].abs() < 1e-3,
        "fade-out should end near zero"
    );

    // Silence stays silent
    let silence = vec![128u8; 2000];
    let out = enhance_audio(&silence, opts);
    assert!(out.iter().all(|&s| s.abs() < 1e-6));

    // WAV header check
    let wav = res.to_enhanced_wav_i16(opts);
    assert_eq!(&wav[0..4], b"RIFF");
    assert_eq!(&wav[8..12], b"WAVE");
    let sr = u32::from_le_bytes(wav[24..28].try_into().unwrap());
    let bits = u16::from_le_bytes(wav[34..36].try_into().unwrap());
    assert_eq!(sr, 44_100);
    assert_eq!(bits, 16);
}
