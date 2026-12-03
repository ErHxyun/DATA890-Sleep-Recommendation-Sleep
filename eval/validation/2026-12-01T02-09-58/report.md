# Cross-dataset validation

Generated 2026-12-01T02:09:59.038Z.

## Datasets

| Dataset | Brand / device | Participants | Nights | 28-night windows |
|---|---|---|---|---|
| BIDSleep | Apple / Apple Watch | 47 | 253 | 0 |
| LifeSnaps | Fitbit / Fitbit Sense | 69 | 3551 | 97 |
| PMData | Fitbit / Fitbit Versa 2 | 16 | 1881 | 63 |
| Samsung HRV + diary | Samsung / Galaxy Active 2 (sleep from diaries) | 49 | 1372 | 49 |

## A. Knowledge-graph edges, within each person

Each participant with at least 3 nights with and 3 without the behavior is one test: the difference of their means (with − without). "Agree" = the direction the literature expects. Sign test against 50%.

| Edge | Measure (expected) | Dataset | Testable people | Agree | Median difference | Mean difference [95% CI] | Sign test p |
|---|---|---|---|---|---|---|---|
| Alcohol → Sleep stages | REM sleep (lower) | BIDSleep | 0 | — | — | —  | — |
| Alcohol → Sleep | Time awake after sleep onset (higher) | BIDSleep | 0 | — | — | —  | — |
| Exercise → Sleep | Total sleep (higher) | BIDSleep | 0 | — | — | —  | — |
| Exercise → Sleep stages | Deep sleep (higher) | BIDSleep | 0 | — | — | —  | — |
| Exercise (late, hard) → Sleep | Total sleep (lower) | BIDSleep | 0 | — | — | —  | — |
| Naps → Sleep | Total sleep (lower) | BIDSleep | 0 | — | — | —  | — |
| Stress → Sleep | Sleep efficiency (lower) | BIDSleep | 0 | — | — | —  | — |
| Routine / consistency → Sleep | Sleep efficiency (lower) | BIDSleep | 7 | 4 (57%) | -0.2 % | +1.3 % [-1.9, 6.0] | 1.000 |
| Alcohol → Sleep stages | REM sleep (lower) | LifeSnaps | 0 | — | — | —  | — |
| Alcohol → Sleep | Time awake after sleep onset (higher) | LifeSnaps | 0 | — | — | —  | — |
| Exercise → Sleep | Total sleep (higher) | LifeSnaps | 60 | 31 (52%) | +1 min | +4 min [-6.5, 14.0] | 0.897 |
| Exercise → Sleep stages | Deep sleep (higher) | LifeSnaps | 58 | 34 (59%) | +2 min | +2 min [-0.3, 4.7] | 0.237 |
| Exercise (late, hard) → Sleep | Total sleep (lower) | LifeSnaps | 0 | — | — | —  | — |
| Naps → Sleep | Total sleep (lower) | LifeSnaps | 41 | 21 (51%) | -2 min | -11 min [-24.7, 2.4] | 1.000 |
| Stress → Sleep | Sleep efficiency (lower) | LifeSnaps | 30 | 14 (47%) | +0.2 % | +0.1 % [-0.4, 0.5] | 0.856 |
| Routine / consistency → Sleep | Sleep efficiency (lower) | LifeSnaps | 59 | 24 (41%) | +0.2 % | +0.5 % [0.1, 1.0] | 0.193 |
| Alcohol → Sleep stages | REM sleep (lower) | PMData | 13 | 10 (77%) | -3 min | -3 min [-7.6, 2.6] | 0.092 |
| Alcohol → Sleep | Time awake after sleep onset (higher) | PMData | 13 | 5 (38%) | -0 min | -0 min [-2.6, 2.4] | 0.581 |
| Exercise → Sleep | Total sleep (higher) | PMData | 13 | 3 (23%) | -15 min | -6 min [-16.4, 7.1] | 0.092 |
| Exercise → Sleep stages | Deep sleep (higher) | PMData | 13 | 6 (46%) | -0 min | -2 min [-5.8, 2.3] | 1.000 |
| Exercise (late, hard) → Sleep | Total sleep (lower) | PMData | 9 | 6 (67%) | -4 min | +1 min [-12.2, 14.1] | 0.508 |
| Naps → Sleep | Total sleep (lower) | PMData | 9 | 3 (33%) | +5 min | +6 min [-9.6, 23.3] | 0.508 |
| Stress → Sleep | Sleep efficiency (lower) | PMData | 10 | 8 (80%) | -0.9 % | -1.2 % [-2.3, -0.4] | 0.109 |
| Routine / consistency → Sleep | Sleep efficiency (lower) | PMData | 16 | 7 (44%) | +0.1 % | +0.1 % [-0.2, 0.5] | 0.804 |
| Alcohol → Sleep stages | REM sleep (lower) | Samsung HRV + diary | 0 | — | — | —  | — |
| Alcohol → Sleep | Time awake after sleep onset (higher) | Samsung HRV + diary | 0 | — | — | —  | — |
| Exercise → Sleep | Total sleep (higher) | Samsung HRV + diary | 0 | — | — | —  | — |
| Exercise → Sleep stages | Deep sleep (higher) | Samsung HRV + diary | 0 | — | — | —  | — |
| Exercise (late, hard) → Sleep | Total sleep (lower) | Samsung HRV + diary | 0 | — | — | —  | — |
| Naps → Sleep | Total sleep (lower) | Samsung HRV + diary | 0 | — | — | —  | — |
| Stress → Sleep | Sleep efficiency (lower) | Samsung HRV + diary | 0 | — | — | —  | — |
| Routine / consistency → Sleep | Sleep efficiency (lower) | Samsung HRV + diary | 43 | 17 (40%) | +0.2 % | +0.0 % [-0.9, 1.1] | 0.222 |

## B. The app pipeline on 28-night windows

### LifeSnaps (97 windows, 49 people)

| Rule | Suggested | Not needed | Needs data |
|---|---|---|---|
| r01 | 78% | 22% | 0% |
| r02 | 0% | 0% | 100% |
| r03 | 0% | 0% | 100% |
| r04 | 45% | 55% | 0% |
| r05 | 12% | 88% | 0% |
| r06 | 0% | 0% | 100% |
| r07 | 0% | 0% | 100% |
| r08 | 0% | 0% | 100% |
| r09 | 0% | 0% | 100% |
| r10 | 0% | 0% | 100% |
| r11 | 0% | 0% | 100% |
| r12 | 47% | 53% | 0% |
| r13 | 0% | 0% | 100% |
| r14 | 0% | 0% | 100% |
| r15 | 0% | 0% | 100% |
| r16 | 0% | 0% | 100% |
| r17 | 0% | 0% | 100% |

Safety: clear 81, see a clinician 16, urgent 0. Windows with at least one clear personal habit pattern: 26%. Safety checks raised: breathing 3, shortSleep 13. Spread over the last 7 nights (SD), median: bedtime 60 min, wake time 60 min (r01 fires when either is above 60, per the knowledge graph; bedtime alone would fire in 49%).

### PMData (63 windows, 14 people)

| Rule | Suggested | Not needed | Needs data |
|---|---|---|---|
| r01 | 83% | 17% | 0% |
| r02 | 0% | 0% | 100% |
| r03 | 0% | 0% | 100% |
| r04 | 37% | 63% | 0% |
| r05 | 6% | 94% | 0% |
| r06 | 0% | 81% | 19% |
| r07 | 0% | 0% | 100% |
| r08 | 0% | 0% | 100% |
| r09 | 0% | 0% | 100% |
| r10 | 0% | 0% | 100% |
| r11 | 0% | 0% | 100% |
| r12 | 62% | 38% | 0% |
| r13 | 0% | 0% | 100% |
| r14 | 0% | 0% | 100% |
| r15 | 0% | 0% | 100% |
| r16 | 0% | 0% | 100% |
| r17 | 0% | 0% | 100% |

Safety: clear 62, see a clinician 1, urgent 0. Windows with at least one clear personal habit pattern: 21%. Safety checks raised: shortSleep 1. Spread over the last 7 nights (SD), median: bedtime 59 min, wake time 69 min (r01 fires when either is above 60, per the knowledge graph; bedtime alone would fire in 48%).

### Samsung HRV + diary (49 windows, 49 people)

| Rule | Suggested | Not needed | Needs data |
|---|---|---|---|
| r01 | 86% | 14% | 0% |
| r02 | 0% | 0% | 100% |
| r03 | 0% | 0% | 100% |
| r04 | 43% | 57% | 0% |
| r05 | 0% | 0% | 100% |
| r06 | 0% | 0% | 100% |
| r07 | 0% | 0% | 100% |
| r08 | 0% | 0% | 100% |
| r09 | 0% | 0% | 100% |
| r10 | 0% | 0% | 100% |
| r11 | 0% | 0% | 100% |
| r12 | 0% | 0% | 100% |
| r13 | 0% | 0% | 100% |
| r14 | 0% | 0% | 100% |
| r15 | 0% | 0% | 100% |
| r16 | 0% | 0% | 100% |
| r17 | 0% | 0% | 100% |

Safety: clear 48, see a clinician 1, urgent 0. Windows with at least one clear personal habit pattern: 0%. Safety checks raised: shortSleep 1. Spread over the last 7 nights (SD), median: bedtime 52 min, wake time 60 min (r01 fires when either is above 60, per the knowledge graph; bedtime alone would fire in 37%).

## C. Between people (intake survey vs. their nights)

Spearman correlation across participants (at least 7 nights each); permutation p-value.

| Edge | Survey item | Measure | Dataset | People | rho | Expected sign? | p |
|---|---|---|---|---|---|---|---|
| Individual factors → Circadian rhythm | Morningness (MEQ) | usual bedtime (−) | Samsung HRV + diary | 49 | -0.46 | yes | 0.002 |
| Stress → Sleep | Anxiety (GAD-7) | time to fall asleep (+) | Samsung HRV + diary | 49 | 0.32 | yes | 0.022 |
| Caffeine → Sleep | Coffee per day | time to fall asleep (+) | Samsung HRV + diary | 49 | 0.11 | yes | 0.442 |
| Caffeine → Sleep | Coffee per day | total sleep (−) | Samsung HRV + diary | 49 | 0.09 | no | 0.522 |
| Alcohol → Sleep | Drinking frequency | sleep efficiency (−) | Samsung HRV + diary | 49 | -0.12 | yes | 0.405 |
| Exercise → Sleep | Exercise (1 = often, 5 = rarely) | total sleep (−) | Samsung HRV + diary | 49 | -0.01 | yes | 0.946 |
| Routine / consistency → Circadian rhythm | Irregular lifestyle (self-rated) | bedtime spread (SD) (+) | Samsung HRV + diary | 49 | 0.32 | yes | 0.023 |
| Sleep (outcome check) | Insomnia severity (ISI) | sleep efficiency (−) | Samsung HRV + diary | 49 | -0.52 | yes | <0.001 |

## Sources

- BIDSleep: BIDSleep: A Multi-Night Instantaneous Heart Rate and Accelerometry Dataset with EEG Sleep Stage Labels v1.0.1, PhysioNet
- LifeSnaps: Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)
- PMData: Thambawita et al., PMData: a sports logging dataset, ACM MMSys 2020
- Samsung HRV + diary: In-situ wearable-based dataset of continuous heart rate variability monitoring accompanied by sleep diaries, Scientific Data (2025), figshare 10.6084/m9.figshare.28509740