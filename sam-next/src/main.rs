use std::env;
use std::fs;
use std::io::{self, Read};
use std::path::PathBuf;
use std::process;

use sam_next::{
    map_sam_speed_to_neural_speed, synthesize_neural_wav, synthesize_with_options, EnhanceOptions,
    FormantOverrides, LocusPreset, NeuralConfig, PronunciationConfig, SynthesisMode, VoiceParams,
};

fn print_usage() {
    eprintln!(
        "Usage: sam-next [options] [text | -]\n\
         \n\
         If no text argument is given (or '-' is passed), reads text from stdin.\n\
         \n\
         Options:\n\
           -wav <file>                           Output WAV file (default: out.wav)\n\
           -mode <authentic|enhanced-dsp|enhanced-full|klatt|neural>\n\
                                                 Synthesis mode (default: authentic)\n\
           -enhanced                             Shorthand for -mode enhanced-full\n\
           -neural-voice <id>                    Kokoro voice ID for -mode neural (default: af_heart)\n\
           -neural-model <path.onnx>             Local Piper ONNX voice model for -mode neural\n\
           -neural-dtype <q8|q4|fp32>            Kokoro quantization for -mode neural (default: q8)\n\
           -enhanced                             Shorthand for -mode enhanced-full\n\
           -phonetic                             Treat input as raw SAM phoneme codes\n\
           -sing                                 Enable sing mode\n\
           -rate <hz>                            Output sample rate for enhanced modes (default: 44100)\n\
           -locus <sam|han-full|han-f2|han-f1>   Consonant F1/F2 locus substitution preset (default: sam)\n\
           -formant <TARGET>=<F1>,<F2>           Override consonant group or phoneme F1/F2 in Hz (repeatable)\n\
                                                 Example: -formant velar=540,1600  -formant K=,1600\n\
           -dict KEY=VALUE                       Add/override pronunciation dictionary entry (repeatable)\n\
           -pitch <n>                            Pitch (default: 64)\n\
           -speed <n>                            Speed (default: 72)\n\
           -mouth <n>                            Mouth (default: 128)\n\
           -throat <n>                           Throat (default: 128)\n\
           -preset <name>                        sam | elf | robot | stuffy | lady | et\n\
           -buffer-bytes <size>                  Fixed buffer cap (supports K/M; default: auto-grow)\n\
           -debug-phonemes                       Print resolved phoneme string\n\
           -h, --help                            Show this help"
    );
}

fn parse_size(s: &str) -> Result<usize, String> {
    let s = s.trim();
    let (num_str, mult) = if let Some(v) = s.strip_suffix(['K', 'k']) {
        (v, 1024usize)
    } else if let Some(v) = s.strip_suffix(['M', 'm']) {
        (v, 1024 * 1024)
    } else {
        (s, 1)
    };
    let n: usize = num_str
        .parse()
        .map_err(|_| format!("Invalid buffer size '{s}'"))?;
    Ok(n.saturating_mul(mult))
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();

    let mut params = VoiceParams::default();
    let mut pron = PronunciationConfig::default();
    let mut overrides = FormantOverrides::default();
    let mut wav_path = String::from("out.wav");
    let mut phonetic = false;
    let mut mode = SynthesisMode::Authentic;
    let mut use_neural = false;
    let mut neural_cfg = NeuralConfig::default();
    let mut out_rate: u32 = 44_100;
    let mut debug_phonemes = false;
    let mut read_stdin = false;
    let mut text_parts: Vec<String> = Vec::new();

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "-h" | "--help" => {
                print_usage();
                return;
            }
            "-" => read_stdin = true,
            "-wav" => {
                i += 1;
                wav_path = args.get(i).cloned().unwrap_or_else(|| {
                    eprintln!("Missing filename after -wav");
                    process::exit(2);
                });
            }
            "-mode" => {
                i += 1;
                let m = args.get(i).map(|s| s.to_lowercase()).unwrap_or_default();
                match m.as_str() {
                    "authentic" | "original" => {
                        mode = SynthesisMode::Authentic;
                        use_neural = false;
                    }
                    "enhanced-dsp" | "dsp" => {
                        mode = SynthesisMode::EnhancedDsp;
                        use_neural = false;
                    }
                    "enhanced-full" | "enhanced" | "full" => {
                        mode = SynthesisMode::EnhancedFull;
                        use_neural = false;
                    }
                    "klatt" => {
                        mode = SynthesisMode::Klatt;
                        use_neural = false;
                    }
                    "neural" | "onnx" => {
                        use_neural = true;
                    }
                    _ => {
                        eprintln!("Invalid mode '{m}'. Use authentic, enhanced-dsp, enhanced-full, klatt, or neural");
                        process::exit(2);
                    }
                }
            }
            "-enhanced" => {
                mode = SynthesisMode::EnhancedFull;
                use_neural = false;
            }
            "-neural-voice" => {
                i += 1;
                neural_cfg.voice = args.get(i).cloned().unwrap_or_else(|| {
                    eprintln!("Missing voice ID after -neural-voice");
                    process::exit(2);
                });
            }
            "-neural-model" => {
                i += 1;
                let p = args.get(i).cloned().unwrap_or_else(|| {
                    eprintln!("Missing path after -neural-model");
                    process::exit(2);
                });
                neural_cfg.model_path = Some(PathBuf::from(p));
            }
            "-neural-dtype" => {
                i += 1;
                neural_cfg.dtype = args.get(i).cloned().unwrap_or_else(|| {
                    eprintln!("Missing dtype after -neural-dtype");
                    process::exit(2);
                });
            }
            "-locus" => {
                i += 1;
                let name = args.get(i).cloned().unwrap_or_default();
                let Some(preset) = LocusPreset::from_name(&name) else {
                    eprintln!("Invalid locus preset '{name}'. Use sam, han-full, han-f2, or han-f1");
                    process::exit(2);
                };
                overrides = FormantOverrides::from_preset(preset);
            }
            "-formant" => {
                i += 1;
                let spec = args.get(i).cloned().unwrap_or_else(|| {
                    eprintln!("Missing TARGET=F1,F2 after -formant");
                    process::exit(2);
                });
                let Some((target, rhs)) = spec.split_once('=') else {
                    eprintln!("Invalid -formant '{spec}'. Expected TARGET=F1,F2");
                    process::exit(2);
                };
                let (f1_s, f2_s) = rhs.split_once(',').unwrap_or((rhs, ""));
                let parse_opt = |s: &str, label: &str| -> Option<f64> {
                    let t = s.trim();
                    if t.is_empty() {
                        None
                    } else {
                        Some(t.parse::<f64>().unwrap_or_else(|_| {
                            eprintln!("Invalid {label} Hz value '{t}' in -formant '{spec}'");
                            process::exit(2);
                        }))
                    }
                };
                let f1 = parse_opt(f1_s, "F1");
                let f2 = parse_opt(f2_s, "F2");
                if let Err(e) = overrides.set_group_or_phoneme(target, f1, f2) {
                    eprintln!("{e}");
                    process::exit(2);
                }
            }
            "-phonetic" => phonetic = true,
            "-sing" => params.singmode = true,
            "-debug-phonemes" => debug_phonemes = true,
            "-dict" => {
                i += 1;
                let entry = args.get(i).cloned().unwrap_or_else(|| {
                    eprintln!("Missing KEY=VALUE after -dict");
                    process::exit(2);
                });
                let Some((k, v)) = entry.split_once('=') else {
                    eprintln!("Invalid -dict entry '{entry}'. Expected KEY=VALUE");
                    process::exit(2);
                };
                pron.exceptions
                    .insert(k.trim().to_ascii_uppercase(), v.trim().to_string());
            }
            "-rate" => {
                i += 1;
                out_rate = args
                    .get(i)
                    .and_then(|v| v.parse().ok())
                    .unwrap_or_else(|| {
                        eprintln!("Invalid value after -rate");
                        process::exit(2);
                    });
            }
            "-pitch" => {
                i += 1;
                params.pitch = args
                    .get(i)
                    .and_then(|v| v.parse().ok())
                    .unwrap_or_else(|| {
                        eprintln!("Invalid value after -pitch");
                        process::exit(2);
                    });
            }
            "-speed" => {
                i += 1;
                params.speed = args
                    .get(i)
                    .and_then(|v| v.parse().ok())
                    .unwrap_or_else(|| {
                        eprintln!("Invalid value after -speed");
                        process::exit(2);
                    });
            }
            "-mouth" => {
                i += 1;
                params.mouth = args
                    .get(i)
                    .and_then(|v| v.parse().ok())
                    .unwrap_or_else(|| {
                        eprintln!("Invalid value after -mouth");
                        process::exit(2);
                    });
            }
            "-throat" => {
                i += 1;
                params.throat = args
                    .get(i)
                    .and_then(|v| v.parse().ok())
                    .unwrap_or_else(|| {
                        eprintln!("Invalid value after -throat");
                        process::exit(2);
                    });
            }
            "-preset" => {
                i += 1;
                let name = args.get(i).map(|s| s.to_lowercase()).unwrap_or_default();
                params = match name.as_str() {
                    "sam" => VoiceParams::sam(),
                    "elf" => VoiceParams::elf(),
                    "robot" | "little-robot" => VoiceParams::little_robot(),
                    "stuffy" | "stuffy-guy" => VoiceParams::stuffy_guy(),
                    "lady" | "little-old-lady" => VoiceParams::little_old_lady(),
                    "et" | "extra-terrestrial" => VoiceParams::extra_terrestrial(),
                    _ => {
                        eprintln!("Unknown preset '{name}'");
                        process::exit(2);
                    }
                };
            }
            "-buffer-bytes" => {
                i += 1;
                let val = args.get(i).cloned().unwrap_or_default();
                params.buffer_bytes = parse_size(&val).unwrap_or_else(|e| {
                    eprintln!("{e}");
                    process::exit(2);
                });
            }
            other => text_parts.push(other.to_string()),
        }
        i += 1;
    }

    let text = if read_stdin || text_parts.is_empty() {
        let mut buf = String::new();
        if let Err(e) = io::stdin().read_to_string(&mut buf) {
            eprintln!("Failed to read stdin: {e}");
            process::exit(1);
        }
        buf.trim().to_string()
    } else {
        text_parts.join(" ")
    };

    if text.is_empty() {
        print_usage();
        process::exit(1);
    }

    if use_neural {
        neural_cfg.speed = map_sam_speed_to_neural_speed(params.speed);
        let wav_bytes = match synthesize_neural_wav(&text, &neural_cfg) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("Error: {e}");
                process::exit(1);
            }
        };
        if let Err(e) = fs::write(&wav_path, &wav_bytes) {
            eprintln!("Failed to write '{wav_path}': {e}");
            process::exit(1);
        }
        println!(
            "Wrote {} ({} bytes, mode: neural onnx)",
            wav_path,
            wav_bytes.len()
        );
        return;
    }

    let opts = EnhanceOptions {
        output_sample_rate: out_rate,
        ..EnhanceOptions::default()
    };

    let ov_ref = if overrides.is_empty() {
        None
    } else {
        Some(&overrides)
    };

    let output = match synthesize_with_options(&text, phonetic, params, mode, Some(&pron), opts, ov_ref) {
        Ok(o) => o,
        Err(e) => {
            eprintln!("Error: {e}");
            process::exit(1);
        }
    };

    if debug_phonemes {
        println!("phonemes: {}", output.phonemes);
        if !overrides.is_empty() {
            println!("formant_overrides: {} phoneme indices", overrides.len());
        }
    }

    let (wav_bytes, label) = match output.mode {
        SynthesisMode::Authentic => (output.to_wav_u8().unwrap_or_default(), "authentic 8-bit"),
        SynthesisMode::EnhancedDsp => (output.to_wav_i16().unwrap_or_default(), "enhanced-dsp 16-bit"),
        SynthesisMode::EnhancedFull => (output.to_wav_i16().unwrap_or_default(), "enhanced-full 16-bit"),
        SynthesisMode::Klatt => (output.to_wav_i16().unwrap_or_default(), "klatt 16-bit"),
    };

    if let Err(e) = fs::write(&wav_path, &wav_bytes) {
        eprintln!("Failed to write '{wav_path}': {e}");
        process::exit(1);
    }
    println!(
        "Wrote {} ({} bytes, mode: {})",
        wav_path,
        wav_bytes.len(),
        label
    );
}
