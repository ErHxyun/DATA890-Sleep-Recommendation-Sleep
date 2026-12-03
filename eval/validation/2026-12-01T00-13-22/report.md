# Cross-dataset validation

Generated 2026-12-01T00:13:22.970Z.

## Datasets

| Dataset | Brand / device | Participants | Nights | 28-night windows |
|---|---|---|---|---|
| LifeSnaps | Fitbit / Fitbit Sense | 69 | 3551 | 97 |

## A. Knowledge-graph edges, within each person

Each participant with at least 3 nights with and 3 without the behavior is one test: the difference of their means (with − without). "Agree" = the direction the literature expects. Sign test against 50%.

| Edge | Measure (expected) | Dataset | Testable people | Agree | Median difference | Mean difference [95% CI] | Sign test p |
|---|---|---|---|---|---|---|---|
| Alcohol → Sleep stages | REM sleep (lower) | LifeSnaps | 0 | — | — | —  | — |
| Alcohol → Sleep | Time awake after sleep onset (higher) | LifeSnaps | 0 | — | — | —  | — |
| Exercise → Sleep | Total sleep (higher) | LifeSnaps | 60 | 31 (52%) | +1 min | +4 min [-6.5, 14.0] | 0.897 |
| Exercise → Sleep stages | Deep sleep (higher) | LifeSnaps | 58 | 34 (59%) | +2 min | +2 min [-0.3, 4.7] | 0.237 |
| Naps → Sleep | Total sleep (lower) | LifeSnaps | 41 | 21 (51%) | -2 min | -11 min [-24.7, 2.4] | 1.000 |
| Stress → Sleep | Sleep efficiency (lower) | LifeSnaps | 30 | 14 (47%) | +0.2 % | +0.1 % [-0.4, 0.5] | 0.856 |
| Routine / consistency → Sleep | Sleep efficiency (lower) | LifeSnaps | 59 | 24 (41%) | +0.2 % | +0.5 % [0.1, 1.0] | 0.193 |

## B. The app pipeline on 28-night windows

### LifeSnaps (97 windows, 49 people)

| Rule | Suggested | Not needed | Needs data |
|---|---|---|---|
| r01 | 94% | 6% | 0% |
| r02 | 0% | 0% | 100% |
| r03 | 0% | 0% | 100% |
| r04 | 95% | 5% | 0% |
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

Safety: clear 81, see a clinician 16, urgent 0. Windows with at least one clear personal habit pattern: 45%. Safety checks raised: breathing 3, shortSleep 13. Bedtime spread over the last 7 nights (SD): median 60 min (r01 fires above 45).

## Sources

- LifeSnaps: Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)