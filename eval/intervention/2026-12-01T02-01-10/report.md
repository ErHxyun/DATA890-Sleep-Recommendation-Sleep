# Simulated intervention study: following the recommendation

**Simulation**, not a trial with real users. Baseline sleep = real watch nights (57 people from 3 datasets, 4 simulated habit profiles each, 189 person-runs). Habit effects per person drawn around literature values; adherence 50-90%. Goal: sleep 30 minutes more than in weeks 1-2. Arms are paired (same people, nights and habit draws).

Main results: goal-setters (under 7 h in weeks 1-2), 189 person-runs of 384.

## Change in total sleep, weeks 3-4 vs weeks 1-2 (goal-setters)

| Arm | Mean change [95% CI] | Reached +30 min goal | Improved at all |
|---|---|---|---|
| No app | +4.6 min [-0.1, 9.1] | 20% | 58% |
| Generic tip | +12.8 min [8.2, 17.4] | 29% | 70% |
| Rules only | +7.9 min [3.3, 12.5] | 25% | 61% |
| SleepScience | +14.4 min [9.8, 19.1] | 33% | 71% |

Everyone (384 person-runs): No app −0.0 min, Generic tip +8.1 min, Rules only +2.9 min, SleepScience +8.8 min.

## SleepScience vs. the other arms (paired, goal-setters)

| Comparison | Extra sleep per night [95% CI] | p (paired permutation) | People better off with SleepScience |
|---|---|---|---|
| SleepScience − No app | +9.9 min [8.6, 11.1] | <0.001 | 89% (ties 5%) |
| SleepScience − Generic tip | +1.7 min [0.5, 2.9] | 0.007 | 49% (ties 11%) |
| SleepScience − Rules only | +6.5 min [5.4, 7.7] | <0.001 | 79% (ties 7%) |

## Week by week (mean total sleep)

| Arm | Week 1 | Week 2 | Week 3 | Week 4 |
|---|---|---|---|---|
| No app | 6h 07m | 6h 12m | 6h 17m | 6h 11m |
| Generic tip | 6h 07m | 6h 12m | 6h 21m | 6h 23m |
| Rules only | 6h 07m | 6h 12m | 6h 18m | 6h 16m |
| SleepScience | 6h 07m | 6h 12m | 6h 24m | 6h 24m |

## By device / dataset (mean change)

| Dataset | No app | Generic tip | Rules only | SleepScience |
|---|---|---|---|---|
| LifeSnaps | −1.8 min | +5.9 min | +1.5 min | +7.6 min |
| PMData | +6.6 min | +13.6 min | +8.8 min | +15.2 min |
| Samsung HRV + diary | +13.9 min | +23.5 min | +17.9 min | +25.2 min |

## What SleepScience recommended first

r09 28%, r10 28%, r12 26%, r05 15%, r01 2%, r06 1%

## Assumptions

- Effects on the next night's total sleep, mean (between-person SD): alcohol -12 (10), lateCaffeine -30 (18), exercise 20 (14), screens -15 (12), nap -20 (12) min.
- One habit at a time: week 3 the first recommendation, week 4 the first two. Adherence: a recommended habit happens (1 − adherence) as often; exercise rises toward daily by 0.7 × adherence.
- Rules without a habit in the simulation (e.g. r01 regular bedtime, r07 bedroom) change nothing here, which is conservative for the rule arms.
- Sources: LifeSnaps; PMData; Samsung HRV + diary.