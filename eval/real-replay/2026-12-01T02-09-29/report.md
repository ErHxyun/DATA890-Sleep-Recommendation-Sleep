# Real-data replay: the app's recommendation and what real people did

Real nights and real habit logs from LifeSnaps and PMData: 470 four-week stretches from 63 people. Weeks 1-2: the app picks a focus with its own code. Weeks 3-4: whether the person actually moved that way (alcohol / naps at least 15 points less often, exercise 15 points more often, bedtime spread down 15+ min) and how their sleep changed. Observational: people chose what to do. Intervals and p-values treat people, not stretches, as the unit.

## Sleep change by what the person did (weeks 3-4 vs 1-2)

| Group | Stretches | People | Total sleep before → after | Change [95% CI] | Reached +30 min | Sleep efficiency change |
|---|---|---|---|---|---|---|
| Followed the recommendation | 123 | 49 | 6h 45m → 6h 49m | +4.5 min [-1.2, 9.9] | 20% | -0.0 pts |
| Partly | 102 | 47 | 6h 39m → 6h 46m | +6.4 min [1.6, 11.2] | 26% | -0.0 pts |
| Did not change | 245 | 56 | 6h 41m → 6h 38m | −3.4 min [-6.9, 0.0] | 12% | +0.1 pts |

**Followed − did not: +7.9 min per night [0.0, 15.1], permutation p = 0.072** (labels shuffled within person).

## By recommendation

| Recommendation | Stretches | Followed: change | Did not: change | Difference |
|---|---|---|---|---|
| Less alcohol before bed (r06) | 1 | — | — | — |
| More daytime exercise (r12) | 170 | −3.1 min (31) | +1.1 min (104) | −4.3 min |
| Fewer / shorter naps (r05) | 92 | +8.9 min (11) | −9.0 min (44) | +17.9 min |
| Steadier bedtime (r01 / r04) | 207 | +6.8 min (81) | −5.7 min (97) | +12.5 min |

## By dataset

| Dataset | Followed: change | Did not: change | Difference |
|---|---|---|---|
| LifeSnaps | +6.2 min (63) | −5.2 min (133) | +11.4 min |
| PMData | +2.6 min (60) | −1.3 min (112) | +3.8 min |

Per-person means (followed): 49 people.

## Sources

- LifeSnaps: Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)
- PMData: Thambawita et al., PMData: a sports logging dataset, ACM MMSys 2020