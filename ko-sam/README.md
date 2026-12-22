# 한국어 SAM (ko-sam)

한태동 박사 『세종대의 음성학』의 **3. 초성(CV)–중성(V)–종성(VC) 시간축 역대칭 이론** (원저 표 25, pp. 106, 157–158)과 **7대 자음군 ↔ 속모음(유사모음·공동모음)** 체계(`Han-SJD/locusXMX.html`)를 기반으로 **Neural TTS 없이 100% 자체 순수 DSP**로 음성을 합성하는 한국어 SAM(Software Automatic Mouth) 및 인터랙티브 시뮬레이터입니다.

## 핵심 특징

- **Zero Neural TTS / Zero External Dependencies:** 순수 TypeScript(ES2022) + Browser Web Audio API + Node.js CLI로만 동작합니다.
- **5단계 역대칭 10 ms 프레임 타임라인 (`src/timeline.ts`):**
  1. `onset1` — 초성 제1부 (발성 부위 · 청탁 4계: 전청·차청·전탁·불청불탁)
  2. `onset2` — 초성 제2부 (속모음 · 유사모음, `Locus/속모음 → Vowel` CV 발산 보간)
  3. `nucleus` — 중성 모음핵 (거울 역대칭 축, 이중모음 글라이드 지원)
  4. `coda1` — 종성 제1부 (공동모음 / Inherent Glide, `Vowel → 속모음/Locus` VC 수렴 보간 — `onset2`와 정확한 거울 역대칭)
  5. `coda2` — 종성 제2부 (한국어 불파 폐쇄음 ㄱ·ㄷ·ㅂ 마감, 비음 ㅁ·ㄴ·ㅇ, 유음 ㄹ)
- **7대 자음군 ↔ 속모음 마스터 테이블 (`src/phonetics.ts`):**
  - 순음(宮) `ㅁㅂㅍㅃ → 〈ㅏ〉` (`780, 1000 Hz`)
  - 후음(羽) `ㅇㆆㅎㆅ → 〈ㆍ〉` (`710, 1100 Hz`) — 초성 `ㅇ/ㅎ`만 후음, 종성 `ㅇ([ŋ])`은 아음(velar)
  - 반치음(變商) `ㅿ → 〈ㅗ〉*` (`660, 1270 Hz`, 원저 `未解明`)
  - 치음(商) `ㅅㅈㅊㅆㅉ → 〈ㅓ〉` (`600, 1400 Hz`)
  - 아음(角) `ㆁㄱㅋㄲ (+종성ㅇ) → 〈ㅡ〉` (`540, 1600 Hz`)
  - 반설음(變徵) `ㄹ → 〈ㅜ〉*` (`480, 1800 Hz`, 원저 `未解明`)
  - 설음(徵) `ㄴㄷㅌㄸ → 〈ㅣ〉` (`440, 2150 Hz`)
- **3가지 비교 이론 모델:**
  - `han-sejong` (표준): 현대 한국어 모음 포먼트 + 성도 폐쇄 물리(F1 블렌딩) + 한태동 속모음 F2/F3
  - `han-pure-900`: 그림 82의 900 Hz 노드 순수 역대위 좌표 그대로 사용
  - `sam-locus`: 1982 SAM Haskins 포먼트 로커스 기준선 (`F1 = 164 Hz` 폐쇄선, 연구개음 전·후설 분화, 후음 모음 동화)
- **2가지 순수 DSP 합성 엔진:**
  - `klatt` (`src/synth_klatt.ts`): 44.1 kHz 16-bit, Open-Quotient 제어 Rosenberg 성문 파형 + F1–F5 직렬 바이쿼드 + 비강 반공진 노치 + 이중 대역 마찰/파열음
  - `sam82` (`src/synth_sam82.ts`): 22.05 kHz 8-bit, 256-엔트리 SINUS/RECTANGLE 피치 동기 리셋 + `round(Hz / 27.34)` 양자화 레트로 SAM 음색
- **한국어 자소 분해 & 음운변동 엔진 (`src/korean_g2p.ts`):**
  - 현대 한글 11,172자 + 중세국어 `ㅿ, ㆆ, ㆁ, ㆍ` + 조합형 자모 + 15세기 방점(`〮, 〯`) + 숫자 한자어 읽기
  - 겹받침 단순화/연음, ㅎ 격음화/탈락, 구개음화, 연음(종성부용초성), 7종성 중화, 비음화, 유음화, 경음화, 모음 간 평음 유성음화
- **자체 Radix-2 FFT 광대역 소나그램 (`src/audio.ts`):**
  - 한태동 박사의 Kay Type B/65 소나그래프 스타일로 합성음을 브라우저 내에서 실시간 시각화

## 상세 문서

- [KO_SAM_ARCHITECTURE_AND_THEORY.md](./docs/KO_SAM_ARCHITECTURE_AND_THEORY.md) — 이론 대조표, 5단계 역대칭 수학식·프레임 덤프, Klatt F2/F3 개선 및 실측 스펙트럼 비교, `ㅿ·ㄹ` 정밀화, `Formants/dist` 통합 구조, 12개 테스트 결과

## 빌드 및 테스트

```bash
cd /Users/shang/Prj2604/SAM/ko-sam
npx -y -p typescript@5 tsc -p tsconfig.json
node --test test/*.test.mjs   # 12 / 12 pass
python3 scripts/sync_to_formants.py   # 또는 python3 /Users/shang/Prj2604/Formants/build_dist.py
```

## CLI 사용법

```bash
node dist/cli.js -e klatt -t han-sejong -o bab.wav "밥 닫 각 맘 난 강 랄"
node dist/cli.js -e sam82 -t sam-locus -o bab_sam.wav "밥 닫 각"
node dist/cli.js --dump-frames "밥"
```

## 인터랙티브 시뮬레이터 실행

```bash
bash serve.sh 8090
# 브라우저에서 http://localhost:8090/web/ 접속
```
