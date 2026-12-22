---
tag: 20261218-2214
title: SAM Formant Frequency (F1, F2, F3) Origins
sources:
  - src/RenderTabs.h
  - src/render.c
  - tools/phoneme_freq_table.py
  - docs/phoneme_tables.md
  - docs/phoneme_freq_table.txt
---

# SAM의 F1, F2, F3 주파수 값의 근거

**Tag:** `20261218-2214`

SAM(Software Automatic Mouth)의 `f1`, `f2`, `f3` 값은 임의로 정한 숫자가 아니라, **1950~60년대 미국 영어 음향음성학의 표준 포먼트(Formant) 측정 데이터**를 8비트 정수 위상 증가량으로 양자화해 넣은 값입니다.

---

## 1. 물리적·음성학적 근거: 성도 공명 주파수 (포먼트)

사람이 소리를 낼 때 성대 진동이 목구멍·구강·입술(성도)을 통과하면서 특정 주파수 대역이 증폭되는데, 낮은 쪽부터 3개의 공명 봉우리가 **F1, F2, F3**입니다.

- **F1 (`freq1data`) — 입 벌림 / 혀의 높이:** 혀가 높고 입을 좁힐수록 낮고(`IY` "ee" ≈ 270 Hz), 입을 크게 벌릴수록 높습니다(`AA` "hot" ≈ 730 Hz).
- **F2 (`freq2data`) — 혀의 앞·뒤 위치 / 입술 둥글림:** 혀가 앞쪽으로 갈수록 높고(`IY` ≈ 2,290 Hz), 뒤쪽으로 가며 입술을 둥글릴수록 낮아집니다(`AO`/`UW` ≈ 840–870 Hz).
- **F3 (`freq3data`) — 음색의 선명도 및 특수 조음:** 모음의 밝기나 `R`/`ER` 발음의 특징(F3가 약 1,690 Hz로 급격히 낮아짐)을 결정합니다.

---

## 2. 모음 숫자의 직접 출처: Peterson & Barney (1952)

1982년 SAM(Mark Barton / Don't Ask Software)의 모음 포먼트 값은 미국 영어 성인 남성 모음의 고전적 표준 데이터인 **Peterson & Barney (1952)** (*Control Methods Used in a Study of the Vowels*, JASA)의 평균 주파수와 사실상 정확히 일치합니다.

원조 C64(6502) 합성 루프의 실효 출력 레이트(약 7,000 Hz, 256-엔트리 사인 테이블 기준 **1스텝 ≈ `7000 / 256 ≈ 27.34 Hz`**)를 [src/render.c](../src/render.c#L1006-L1024)의 `SetMouthThroat()` 원본 상수 테이블(`mouthFormants5_29`, `throatFormants5_29`) 및 `freq3data`에 곱해 보면 다음과 같습니다.

| 음소 | SAM 원본 정수 (`F1, F2, F3`) | 환산 주파수 (`× 27.34 Hz`) | Peterson & Barney (1952) 남성 평균 |
| --- | --- | --- | --- |
| **IY** (*heed*) | `10, 84, 110` | `273, 2297, 3007 Hz` | `270, 2290, 3010 Hz` |
| **IH** (*hid*) | `14, 73, 93` | `383, 1996, 2543 Hz` | `390, 1990, 2550 Hz` |
| **EH** (*head*) | `19, 67, 91` | `520, 1832, 2488 Hz` | `530, 1840, 2480 Hz` |
| **AE** (*had*) | `24, 63, 88` | `656, 1722, 2406 Hz` | `660, 1720, 2410 Hz` |
| **AA** (*hod*) | `27, 40, 89` | `738, 1094, 2433 Hz` | `730, 1090, 2440 Hz` |
| **AH** (*hud*) | `23, 44, 87` | `629, 1203, 2379 Hz` | `640, 1190, 2390 Hz` |
| **AO** (*hawed*) | `21, 31, 88` | `574, 848, 2406 Hz` | `570, 840, 2410 Hz` |
| **UH** (*hood*) | `16, 37, 82` | `437, 1012, 2242 Hz` | `440, 1020, 2240 Hz` |
| **UW** (*who'd*) | `12, 34, 82` | `328, 930, 2242 Hz` | `300, 870, 2240 Hz` |
| **ER** (*heard*) | `18, 49, 62` | `492, 1340, 1695 Hz` | `490, 1350, 1690 Hz` |

거의 모든 모음의 F1·F2·F3가 `round(실제 Hz / 27.34)`에서 ±1 이내로 들어맞습니다. (참고: [src/RenderTabs.h](../src/RenderTabs.h#L104-L146)에 저장된 초기 `freq1data`/`freq2data`는 이미 `trans(128, val)`로 최하위 비트가 0으로 잘린 값이므로, `UW`의 `34`나 `ER`의 `48`처럼 일부 값은 원본 상수 대비 1 작게 보입니다.)

---

## 3. 자음의 `f1, f2, f3` 근거: 포먼트 로커스 이론 (Formant Locus)

`P*`, `T*`, `K*`, `S*`, `F*`처럼 **진폭이 `A1=A2=A3=0`이라서 자체적으로 사인파를 울리지 않는 자음에도 `f1, f2, f3`가 들어 있는 이유**는, 인접한 모음과 선형 보간(`CreateTransitions`)할 때 포먼트가 어느 목표 주파수에서 출발하거나 수렴하느냐에 따라 사람이 자음의 조음 위치를 인지하기 때문입니다(Haskins Laboratories의 **Formant Locus Theory**, Delattre · Liberman · Cooper 1955).

- **양순음 (`B*`, `P*`, `F*`):** 낮은 F2 로커스 → `f2 = 26` (≈ 710 Hz)
- **치경음 (`D*`, `T*`, `N*`, `TH`):** 중간 F2 로커스 → `f2 = 54~66` (≈ 1,480–1,800 Hz)
- **연구개음 (`G*`, `K*`, `NX`):** 높은 F2 로커스 → `f2 = 86~110` (≈ 2,350–3,000 Hz)
- **폐쇄음·비음 공통 F1:** 입안이 막히거나 비강 공명이 일어나므로 `f1 = 6` (≈ 164 Hz)으로 매우 낮게 고정됩니다.

---

## 4. 이 저장소 코드에서 눈에 띄는 두 가지 기술적 디테일

1. **왜 [src/RenderTabs.h](../src/RenderTabs.h#L104-L131)의 `freq1data`/`freq2data`는 대부분 짝수인가?**
   [src/render.c](../src/render.c#L999-L1105)의 `SetMouthThroat(mouth, throat)`는 기본값 `(128, 128)`에서 `mouthFormants5_29`/`throatFormants5_29`의 각 값에 `trans(128, val)` 연산을 적용해 최하위 비트를 버린 뒤 `freq1data`/`freq2data`에 덮어씁니다(예: `EH`의 `19, 67` → `18, 66`). `RenderTabs.h`의 초기 배열은 원조 C64 메모리 덤프에서 추출되어 이미 한 번 변환된 값이 저장돼 있습니다.

2. **[tools/phoneme_freq_table.py](../tools/phoneme_freq_table.py)의 Hz 환산과 실제 출력 주파수의 차이:**
   저장소의 [tools/phoneme_freq_table.py](../tools/phoneme_freq_table.py#L73-L74)(및 [docs/phoneme_freq_table.txt](./phoneme_freq_table.txt))는 `(val * 22050) / 256` (≈ 86.13 Hz/스텝)으로 단순 환산해 `IY`를 `861 / 7235 / 9475 Hz`로 표시합니다. 하지만 실제 [src/render.c](../src/render.c#L57-L80)는 루프 1회당 `timetable[0][0] = 162` (`162 / 50 = 3.24` 출력 샘플) 간격으로 위상을 진행시키므로(`22050 / 3.24 ≈ 6,805.6 Hz`), **실제 소리로 출력되는 물리 주파수는 1스텝당 약 26.6~27.34 Hz**이며 위 Peterson & Barney 모음 대역에 정확히 들어옵니다.
