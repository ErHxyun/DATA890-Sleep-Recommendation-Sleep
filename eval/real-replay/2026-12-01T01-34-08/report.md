# Real-data replay: the app's recommendation and what real people did

Real nights and real habit logs from LifeSnaps and PMData: 485 four-week stretches from 63 people. Weeks 1-2: the app picks a focus with its own code. Weeks 3-4: whether the person actually moved that way (alcohol / naps at least 15 points less often, exercise 15 points more often, bedtime spread down 15+ min) and how their sleep changed. Observational: people chose what to do. Intervals and p-values treat people, not stretches, as the unit.

## Sleep change by what the person did (weeks 3-4 vs 1-2)

| Group | Stretches | People | Total sleep before → after | Change [95% CI] | Reached +30 min | Sleep efficiency change |
|---|---|---|---|---|---|---|
| Followed the recommendation | 126 | 49 | 6h 44m → 6h 49m | +5.9 min [0.7, 11.0] | 20% | -0.1 pts |
| Partly | 105 | 48 | 6h 38m → 6h 45m | +6.5 min [1.1, 11.5] | 25% | +0.0 pts |
| Did not change | 254 | 58 | 6h 41m → 6h 37m | −4.1 min [-7.4, -1.1] | 11% | +0.1 pts |

**Followed − did not: +10.0 min per night [2.9, 16.5], permutation p = 0.028** (labels shuffled within person).

## By recommendation

| Recommendation | Stretches | Followed: change | Did not: change | Difference |
|---|---|---|---|---|
| Less alcohol before bed (r06) | 2 | — | +34.2 min (1) | — |
| More daytime exercise (r12) | 151 | −3.5 min (31) | −1.8 min (90) | −1.7 min |
| Fewer / shorter naps (r05) | 97 | +8.9 min (11) | −6.2 min (48) | +15.1 min |
| Steadier bedtime (r01 / r04) | 235 | +8.9 min (84) | −5.4 min (115) | +14.3 min |

## By dataset

| Dataset | Followed: change | Did not: change | Difference |
|---|---|---|---|
| LifeSnaps | +6.3 min (64) | −6.2 min (144) | +12.5 min |
| PMData | +5.4 min (62) | −1.4 min (110) | +6.8 min |

Per-person means (followed): 49 people.

## Sources

- LifeSnaps: Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)
- PMData: Thambawita et al., PMData: a sports logging dataset, ACM MMSys 2020