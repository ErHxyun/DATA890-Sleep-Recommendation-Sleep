# Real-data replay: the app's recommendation and what real people did

Real nights and real habit logs from LifeSnaps and PMData: 486 four-week stretches from 63 people. Weeks 1-2: the app picks a focus with its own code. Weeks 3-4: whether the person actually moved that way (alcohol / naps at least 15 points less often, exercise 15 points more often, bedtime spread down 15+ min) and how their sleep changed. Observational: people chose what to do. Intervals and p-values treat people, not stretches, as the unit.

## Sleep change by what the person did (weeks 3-4 vs 1-2)

| Group | Stretches | People | Total sleep before → after | Change [95% CI] | Reached +30 min | Sleep efficiency change |
|---|---|---|---|---|---|---|
| Followed the recommendation | 122 | 49 | 6h 44m → 6h 49m | +5.1 min [0.1, 10.2] | 19% | -0.0 pts |
| Partly | 106 | 48 | 6h 39m → 6h 46m | +7.2 min [1.9, 12.4] | 26% | +0.0 pts |
| Did not change | 258 | 58 | 6h 41m → 6h 37m | −4.1 min [-7.7, -0.9] | 11% | +0.1 pts |

**Followed − did not: +9.2 min per night [2.2, 15.9], permutation p = 0.037** (labels shuffled within person).

## By recommendation

| Recommendation | Stretches | Followed: change | Did not: change | Difference |
|---|---|---|---|---|
| Less alcohol before bed (r06) | 2 | — | +34.2 min (1) | — |
| More daytime exercise (r12) | 175 | −3.2 min (32) | −0.9 min (107) | −2.3 min |
| Fewer / shorter naps (r05) | 93 | +8.9 min (11) | −7.7 min (45) | +16.6 min |
| Steadier bedtime (r01 / r04) | 216 | +8.0 min (79) | −6.2 min (105) | +14.2 min |

## By dataset

| Dataset | Followed: change | Did not: change | Difference |
|---|---|---|---|
| LifeSnaps | +6.3 min (64) | −6.2 min (144) | +12.5 min |
| PMData | +3.8 min (58) | −1.4 min (114) | +5.2 min |

Per-person means (followed): 49 people.

## Sources

- LifeSnaps: Yfantidou et al., LifeSnaps, Scientific Data 9:663 (2022)
- PMData: Thambawita et al., PMData: a sports logging dataset, ACM MMSys 2020