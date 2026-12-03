# Real-data replay: the app's recommendation and what real people did

Real nights and real habit logs from LifeSnaps and PMData: 470 four-week stretches from 63 people. Weeks 1-2: the app picks a focus with its own code. Weeks 3-4: whether the person actually moved that way (alcohol / naps at least 15 points less often, exercise 15 points more often, bed/wake-time spread down 15+ min) and how their sleep changed. Observational: people chose what to do. Intervals and p-values treat people, not stretches, as the unit.

## Sleep change by what the person did (weeks 3-4 vs 1-2)

| Group | Stretches | People | Total sleep before → after | Change [95% CI] | Reached +30 min | Sleep efficiency change |
|---|---|---|---|---|---|---|
| Followed the recommendation | 115 | 46 | 6h 44m → 6h 49m | +4.9 min [-1.0, 10.9] | 21% | -0.0 pts |
| Partly | 110 | 49 | 6h 42m → 6h 48m | +6.0 min [1.7, 10.4] | 26% | +0.0 pts |
| Did not change | 245 | 57 | 6h 40m → 6h 37m | −3.5 min [-7.0, -0.2] | 11% | +0.1 pts |

**Followed − did not: +8.4 min per night [-0.0, 16.5], permutation p = 0.054** (labels shuffled within person).

## By recommendation

| Recommendation | Stretches | Followed: change | Did not: change | Difference |
|---|---|---|---|---|
| Less alcohol before bed (r06) | 1 | — | — | — |
| More daytime exercise (r12) | 170 | −3.1 min (31) | +1.1 min (104) | −4.3 min |
| Fewer / shorter naps (r05) | 92 | +8.9 min (11) | −9.0 min (44) | +17.9 min |
| Steadier bedtime (r01 / r04) | 207 | +7.8 min (73) | −6.0 min (97) | +13.8 min |

## By dataset

| Dataset | Followed: change | Did not: change | Difference |
|---|---|---|---|
| LifeSnaps | +7.0 min (59) | −5.8 min (132) | +12.8 min |
| PMData | +2.8 min (56) | −0.8 min (113) | +3.6 min |

Per-person means (followed): 46 people.

## Sources

- LifeSnaps: Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)
- PMData: Thambawita et al., PMData: a sports logging dataset, ACM MMSys 2020