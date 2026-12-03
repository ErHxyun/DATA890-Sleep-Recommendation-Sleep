# Semi-synthetic validation (real watch nights + mock self-reports)

Generated 2026-12-01T00:33:01.448Z. Habits and check-in answers are **synthetic** (eval/mock-self-reports.ts); sleep, heart rate and HRV are each dataset's real nights. 5 mock repeats per window. A "clear pattern" is what Insights highlights: a relative difference of at least 3% on any outcome; "steady" also has at least 4 nights on each side.

## Datasets

| Dataset | Device | People | Nights |
|---|---|---|---|
| LifeSnaps | Fitbit Fitbit Sense | 69 | 3551 |
| PMData | Fitbit Fitbit Versa 2 | 16 | 1881 |
| Samsung HRV + diary | Samsung Galaxy Active 2 | 49 | 1372 |

## 1. False alarms (habits unrelated to sleep)

Share of person × habit pairs where Insights shows a clear pattern although there is none.

| Dataset | Nights | Clear pattern shown | Of which steady |
|---|---|---|---|
| LifeSnaps | 7 | 90% | 0% |
| LifeSnaps | 14 | 97% | 65% |
| LifeSnaps | 28 | 97% | 92% |
| PMData | 7 | 90% | 0% |
| PMData | 14 | 94% | 62% |
| PMData | 28 | 93% | 86% |
| Samsung HRV + diary | 7 | 0% | 0% |
| Samsung HRV + diary | 14 | 0% | 0% |
| Samsung HRV + diary | 28 | 0% | 0% |

## 2. Detection of a planted effect

Planted effects (night after the habit): alcohol deepMin -10, restingHr +3, hrvShare -0.15; lateCaffeine asleepMin -25, deepMin -5; exercise asleepMin +20, deepMin +8; screens asleepMin -15; nap asleepMin -20. "Found" = a clear pattern with at least one planted outcome in the right direction.

| Dataset | Nights | alcohol found | lateCaffeine found | exercise found | screens found | nap found | All habits |
|---|---|---|---|---|---|---|---|
| LifeSnaps | 7 | 88% | 68% | 71% | 49% | 41% | 63% |
| LifeSnaps | 14 | 96% | 73% | 75% | 52% | 53% | 70% |
| LifeSnaps | 28 | 99% | 71% | 81% | 58% | 52% | 72% |
| PMData | 7 | 83% | 67% | 68% | 52% | 48% | 63% |
| PMData | 14 | 94% | 76% | 78% | 56% | 51% | 71% |
| PMData | 28 | 95% | 82% | 85% | 51% | 53% | 73% |
| Samsung HRV + diary | 7 | 0% | 0% | 0% | 0% | 0% | 0% |
| Samsung HRV + diary | 14 | 0% | 0% | 0% | 0% | 0% | 0% |
| Samsung HRV + diary | 28 | 0% | 0% | 0% | 0% | 0% | 0% |

## 3. Rules with a full daily check-in (mock answers)

| Rule | LifeSnaps | PMData | Samsung HRV + diary |
|---|---|---|---|
| r01 | 91% suggested | 81% suggested | 73% suggested |
| r02 | 0% suggested | 0% suggested | 0% suggested |
| r03 | 1% suggested | 0% suggested | 37% suggested |
| r04 | 95% suggested | 90% suggested | 82% suggested |
| r05 | 24% suggested | 17% suggested | 12% suggested |
| r06 | 13% suggested | 10% suggested | 14% suggested |
| r07 | 10% suggested | 14% suggested | 18% suggested |
| r08 | 0% suggested | 0% suggested | 0% suggested |
| r09 | 41% suggested | 33% suggested | 35% suggested |
| r10 | 60% suggested | 46% suggested | 39% suggested |
| r11 | 0% suggested | 0% suggested | 0% suggested |
| r12 | 48% suggested | 38% suggested | 53% suggested |
| r13 | 19% suggested | 17% suggested | 18% suggested |
| r14 | 0% suggested | 0% suggested | 0% suggested |
| r15 | 33% suggested | 24% suggested | 27% suggested |
| r16 | 49% suggested | 51% suggested | 18% suggested |
| r17 | 29% suggested | 27% suggested | 31% suggested |
| Safety: see a clinician | 22% | 6% | 2% |
| Windows | 97 | 63 | 49 |

## Sources

- LifeSnaps: Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)
- PMData: Thambawita et al., PMData: a sports logging dataset, ACM MMSys 2020
- Samsung HRV + diary: In-situ wearable-based dataset of continuous heart rate variability monitoring accompanied by sleep diaries, Scientific Data (2025), figshare 10.6084/m9.figshare.28509740