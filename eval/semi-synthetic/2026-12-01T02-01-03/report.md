# Semi-synthetic validation (real watch nights + mock self-reports)

Generated 2026-12-01T02:01:04.392Z. Habits and check-in answers are **synthetic** (eval/mock-self-reports.ts); sleep, heart rate and HRV are each dataset's real nights. 5 mock repeats per window. A "clear pattern" is what Insights highlights: a relative difference of at least 3% on an outcome that, for the t criteria, is also at least |t| times the person's own night-to-night variation (Welch), with 3+ nights on each side.

## Datasets

| Dataset | Device | People | Nights |
|---|---|---|---|
| BIDSleep | Apple Apple Watch | 47 | 253 |
| LifeSnaps | Fitbit Fitbit Sense | 69 | 3551 |
| PMData | Fitbit Fitbit Versa 2 | 16 | 1881 |
| Samsung HRV + diary | Samsung Galaxy Active 2 | 49 | 1372 |

## 1. False alarms vs. detection, by criterion

False alarm = Insights shows a clear pattern for a habit that is unrelated to sleep (null mocks). Detection = it shows a planted effect in the right direction. Planted effects (night after the habit): alcohol deepMin -10, restingHr +3, hrvShare -0.15; lateCaffeine asleepMin -25, deepMin -5; exercise asleepMin +20, deepMin +8; screens asleepMin -15; nap asleepMin -20.

| Dataset | Nights | old: 3% only: false alarms / detected | |t| ≥ 2: false alarms / detected | |t| ≥ 2.5 (app): false alarms / detected | |t| ≥ 3: false alarms / detected |
|---|---|---|---|---|---|
| BIDSleep | 3-7 (all) | 77% / 54% | 2% / 2% | 1% / 1% | 1% / 1% |
| LifeSnaps | 7 | 90% / 63% | 8% / 9% | 5% / 6% | 3% / 5% |
| LifeSnaps | 14 | 97% / 70% | 19% / 22% | 9% / 16% | 5% / 12% |
| LifeSnaps | 28 | 97% / 72% | 17% / 26% | 7% / 19% | 3% / 14% |
| PMData | 7 | 90% / 63% | 8% / 8% | 4% / 6% | 2% / 5% |
| PMData | 14 | 94% / 71% | 15% / 21% | 7% / 15% | 3% / 12% |
| PMData | 28 | 93% / 73% | 11% / 27% | 5% / 23% | 2% / 17% |
| Samsung HRV + diary | 7 | 83% / 55% | 8% / 5% | 4% / 4% | 2% / 3% |
| Samsung HRV + diary | 14 | 91% / 60% | 13% / 16% | 6% / 11% | 3% / 8% |
| Samsung HRV + diary | 28 | 88% / 65% | 16% / 26% | 6% / 18% | 3% / 13% |

## 2. Detection by habit with the app's criterion (|t| ≥ 2.5 (app))

| Dataset | Nights | alcohol | lateCaffeine | exercise | screens | nap |
|---|---|---|---|---|---|---|
| BIDSleep | 3-7 (all) | 1% | 0% | 2% | 0% | 0% |
| LifeSnaps | 7 | 23% | 4% | 4% | 1% | 0% |
| LifeSnaps | 14 | 56% | 9% | 8% | 3% | 3% |
| LifeSnaps | 28 | 76% | 6% | 8% | 1% | 2% |
| PMData | 7 | 20% | 3% | 4% | 2% | 1% |
| PMData | 14 | 57% | 6% | 7% | 4% | 2% |
| PMData | 28 | 80% | 11% | 14% | 4% | 4% |
| Samsung HRV + diary | 7 | 12% | 1% | 3% | 0% | 1% |
| Samsung HRV + diary | 14 | 41% | 4% | 4% | 4% | 4% |
| Samsung HRV + diary | 28 | 67% | 7% | 5% | 4% | 6% |

## 3. Rules with a full daily check-in (mock answers)

| Rule | BIDSleep | LifeSnaps | PMData | Samsung HRV + diary |
|---|---|---|---|---|
| r01 | 43% suggested | 91% suggested | 81% suggested | 73% suggested |
| r02 | 0% suggested | 0% suggested | 0% suggested | 0% suggested |
| r03 | 19% suggested | 1% suggested | 0% suggested | 37% suggested |
| r04 | 64% suggested | 95% suggested | 90% suggested | 82% suggested |
| r05 | 21% suggested | 24% suggested | 17% suggested | 12% suggested |
| r06 | 0% suggested | 0% suggested | 0% suggested | 2% suggested |
| r07 | 6% suggested | 10% suggested | 14% suggested | 18% suggested |
| r08 | 0% suggested | 0% suggested | 0% suggested | 0% suggested |
| r09 | 26% suggested | 41% suggested | 33% suggested | 35% suggested |
| r10 | 38% suggested | 60% suggested | 46% suggested | 39% suggested |
| r11 | 0% suggested | 0% suggested | 0% suggested | 0% suggested |
| r12 | 26% suggested | 48% suggested | 38% suggested | 53% suggested |
| r13 | 17% suggested | 19% suggested | 17% suggested | 18% suggested |
| r14 | 0% suggested | 0% suggested | 0% suggested | 0% suggested |
| r15 | 34% suggested | 33% suggested | 24% suggested | 27% suggested |
| r16 | 30% suggested | 49% suggested | 51% suggested | 18% suggested |
| r17 | 13% suggested | 29% suggested | 27% suggested | 31% suggested |
| Safety: see a clinician | 4% | 22% | 6% | 2% |
| Windows | 47 | 97 | 63 | 49 |

## Sources

- BIDSleep: BIDSleep: A Multi-Night Instantaneous Heart Rate and Accelerometry Dataset with EEG Sleep Stage Labels v1.0.1, PhysioNet
- LifeSnaps: Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)
- PMData: Thambawita et al., PMData: a sports logging dataset, ACM MMSys 2020
- Samsung HRV + diary: In-situ wearable-based dataset of continuous heart rate variability monitoring accompanied by sleep diaries, Scientific Data (2025), figshare 10.6084/m9.figshare.28509740