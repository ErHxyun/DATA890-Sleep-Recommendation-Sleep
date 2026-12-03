# Simulated intervention study: following the recommendation

**Simulation**, not a trial with real users. Baseline sleep = real watch nights (96 people from 3 datasets, 4 simulated habit profiles each, 384 person-runs). Habit effects per person drawn around literature values; adherence 50-90%. Goal: sleep 30 minutes more than in weeks 1-2. Arms are paired (same people, nights and habit draws).

## Change in total sleep, weeks 3-4 vs weeks 1-2

| Arm | Mean change [95% CI] | Reached +30 min goal | Improved at all |
|---|---|---|---|
| No app | −0.0 min [-3.8, 3.7] | 17% | 51% |
| Generic tip | +4.8 min [1.0, 8.5] | 23% | 57% |
| Rules only | +1.0 min [-2.7, 4.8] | 18% | 52% |
| SleepScience | +6.6 min [2.8, 10.4] | 26% | 60% |

## SleepScience vs. the other arms (paired)

| Comparison | Extra sleep per night [95% CI] | p (paired permutation) | People better off with SleepScience |
|---|---|---|---|
| SleepScience − No app | +6.7 min [5.9, 7.5] | <0.001 | 80% (ties 8%) |
| SleepScience − Generic tip | +1.8 min [1.0, 2.7] | <0.001 | 43% (ties 28%) |
| SleepScience − Rules only | +5.6 min [4.8, 6.4] | <0.001 | 72% (ties 15%) |

## Week by week (mean total sleep)

| Arm | Week 1 | Week 2 | Week 3 | Week 4 |
|---|---|---|---|---|
| No app | 6h 56m | 6h 60m | 6h 57m | 6h 58m |
| Generic tip | 6h 56m | 6h 60m | 7h 02m | 7h 03m |
| Rules only | 6h 56m | 6h 60m | 6h 59m | 6h 59m |
| SleepScience | 6h 56m | 6h 60m | 7h 04m | 7h 04m |

## By device / dataset (mean change)

| Dataset | No app | Generic tip | Rules only | SleepScience |
|---|---|---|---|---|
| LifeSnaps | −11.0 min | −6.3 min | −10.1 min | −4.8 min |
| PMData | −1.1 min | +3.3 min | −0.6 min | +6.1 min |
| Samsung HRV + diary | +7.8 min | +12.8 min | +9.1 min | +14.6 min |

## What SleepScience recommended

r09 29%, r10 28%, r12 27%, r05 13%, r01 3%, r06 1%

## Assumptions

- Effects on the next night's total sleep, mean (between-person SD): alcohol -12 (10), lateCaffeine -30 (18), exercise 20 (14), screens -15 (12), nap -20 (12) min.
- Adherence: the recommended habit happens (1 − adherence) as often; exercise rises toward daily by 0.7 × adherence.
- Rules without a habit in the simulation (e.g. r01 regular bedtime, r07 bedroom) change nothing here, which is conservative for the rule arms.
- Sources: LifeSnaps; PMData; Samsung HRV + diary.