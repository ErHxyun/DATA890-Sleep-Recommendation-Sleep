# Simulated intervention study: following the recommendation

**Simulation**, not a trial with real users. Baseline sleep = real watch nights (57 people from 3 datasets, 4 simulated habit profiles each, 189 person-runs). Habit effects per person drawn around literature values; adherence 50-90%. Goal: sleep 30 minutes more than in weeks 1-2. Arms are paired (same people, nights and habit draws).

Main results: goal-setters (under 7 h in weeks 1-2), 189 person-runs of 384.

## Change in total sleep, weeks 3-4 vs weeks 1-2 (goal-setters)

| Arm | Mean change [95% CI] | Reached +30 min goal | Improved at all |
|---|---|---|---|
| No app | +4.6 min [-0.1, 9.1] | 20% | 58% |
| Generic tip | +12.8 min [8.2, 17.4] | 29% | 70% |
| Rules only | +8.1 min [3.6, 12.8] | 25% | 61% |
| SleepScience | +14.4 min [9.8, 19.0] | 33% | 71% |

Everyone (384 person-runs): No app −0.0 min, Generic tip +8.1 min, Rules only +3.0 min, SleepScience +8.8 min.

## SleepScience vs. the other arms (paired, goal-setters)

| Comparison | Extra sleep per night [95% CI] | p (paired permutation) | People better off with SleepScience |
|---|---|---|---|
| SleepScience − No app | +9.8 min [8.5, 11.0] | <0.001 | 90% (ties 4%) |
| SleepScience − Generic tip | +1.6 min [0.4, 2.9] | 0.012 | 49% (ties 11%) |
| SleepScience − Rules only | +6.2 min [5.1, 7.4] | <0.001 | 76% (ties 10%) |

## Week by week (mean total sleep)

| Arm | Week 1 | Week 2 | Week 3 | Week 4 |
|---|---|---|---|---|
| No app | 6h 07m | 6h 12m | 6h 17m | 6h 11m |
| Generic tip | 6h 07m | 6h 12m | 6h 21m | 6h 23m |
| Rules only | 6h 07m | 6h 12m | 6h 18m | 6h 17m |
| SleepScience | 6h 07m | 6h 12m | 6h 24m | 6h 23m |

## By device / dataset (mean change)

| Dataset | No app | Generic tip | Rules only | SleepScience |
|---|---|---|---|---|
| LifeSnaps | −1.8 min | +5.9 min | +1.6 min | +7.5 min |
| PMData | +6.6 min | +13.6 min | +9.2 min | +15.3 min |
| Samsung HRV + diary | +13.9 min | +23.5 min | +18.3 min | +25.2 min |

## What SleepScience recommended first

r09 28%, r10 27%, r12 26%, r05 16%, r01 2%, r06 1%

## Assumptions

- Effects on the next night's total sleep, mean (between-person SD): alcohol -12 (10), lateCaffeine -30 (18), exercise 20 (14), screens -15 (12), nap -20 (12) min.
- One habit at a time: week 3 the first recommendation, week 4 the first two. Adherence: a recommended habit happens (1 − adherence) as often; exercise rises toward daily by 0.7 × adherence.
- Rules without a habit in the simulation (e.g. r01 regular bedtime, r07 bedroom) change nothing here, which is conservative for the rule arms.
- Sources: LifeSnaps; PMData; Samsung HRV + diary.