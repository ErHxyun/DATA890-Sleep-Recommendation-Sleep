# Selector evaluation

- Date: 2026-11-30
- Model: gpt-6.1-sol
- Scenarios: 24 (seed 890; demo user nights + generated check-ins and feedback)
- Model runs per scenario: 3
- Candidates per scenario: mean 6.6, range 4-9

No clinician labels yet, so these compare the methods with each other and check the model's
answers for validity, faithfulness and stability. Agreement with the clinical lead's choices
comes from `clinician-sheet.csv` and `score-clinician.ts`.

## Methods compared

| Method | Same focus as rules | Kendall τ vs rules | Kendall τ vs heuristic | 👎 item chosen as focus |
|---|---|---|---|---|
| (a) Rules (fixed priority) | 100% (24/24) | 1.00 | 0.44 | 30% (3/10) |
| (b) Evidence heuristic | 21% (5/24) | 0.44 | 1.00 | 0% (0/10) |
| (c) Model (gpt-6.1-sol) | 31% (22/72) | 0.49 | 0.71 | 0% (0/30) |

τ = 1 means the same order, 0 unrelated, −1 reversed. The last column counts only scenarios
where the user had given a 👎 to one of the candidates.

## Model answers

| Check | Result |
|---|---|
| Valid answers (used by the app, not a fallback) | 100% (72/72) |
| Answers with at least one corrected problem | 0% (0/72) |
| Explanations whose numbers all appear in the input | 100% (72/72) |
| Same focus in every run of a scenario | 75% (18/24) |
| Mean Kendall τ between runs of the same scenario | 0.93 |
| Latency, mean / p90 | 11.0 s / 13.5 s |
| Tokens per call, mean in / out | 2052 / 454 |


## Per scenario

| Scenario | Nights | Candidates | Rules focus | Heuristic focus | Model focus (each run) | Unsupported numbers |
|---|---|---|---|---|---|---|
| s01 | 23 | 7 | r01 | r12 | r12, r12, r12 | — |
| s02 | 14 | 6 | r04 | r12 | r12, r12, r12 | — |
| s03 | 22 | 5 | r01 | r12 | r12, r12, r12 | — |
| s04 | 14 | 6 | r04 | r04 | r04, r04, r04 | — |
| s05 | 27 | 9 | r01 | r12 | r01, r01, r01 | — |
| s06 | 15 | 9 | r04 | r04 | r04, r04, r04 | — |
| s07 | 16 | 4 | r06 | r06 | r04, r04, r04 | — |
| s08 | 22 | 8 | r01 | r12 | r01, r01, r01 | — |
| s09 | 20 | 7 | r06 | r12 | r06, r06, r01 | — |
| s10 | 17 | 7 | r04 | r12 | r12, r12, r12 | — |
| s11 | 20 | 7 | r06 | r12 | r01, r12, r12 | — |
| s12 | 24 | 5 | r01 | r12 | r12, r12, r12 | — |
| s13 | 18 | 6 | r01 | r12 | r12, r12, r12 | — |
| s14 | 16 | 7 | r06 | r12 | r04, r04, r06 | — |
| s15 | 16 | 9 | r06 | r12 | r04, r04, r06 | — |
| s16 | 20 | 7 | r06 | r12 | r06, r01, r06 | — |
| s17 | 27 | 7 | r01 | r12 | r12, r12, r12 | — |
| s18 | 17 | 7 | r04 | r12 | r12, r12, r12 | — |
| s19 | 21 | 7 | r01 | r12 | r12, r12, r12 | — |
| s20 | 27 | 7 | r01 | r01 | r01, r01, r01 | — |
| s21 | 26 | 4 | r01 | r12 | r01, r12, r12 | — |
| s22 | 14 | 8 | r04 | r12 | r12, r12, r12 | — |
| s23 | 19 | 4 | r01 | r01 | r11, r11, r11 | — |
| s24 | 18 | 5 | r01 | r12 | r12, r12, r12 | — |

## Example explanations

**s01** (focus r12): On your 5 nights with exercise, you averaged 26 minutes more sleep and 14 minutes more deep sleep than on your 17 nights without it. You logged no exercise on the last 6 days, so moving more tomorrow is a concrete place to start.

> Audit note: Exercise takes priority because it has the only adequately supported personal comparison, though the association does not establish causation. Bedtime consistency and gradual shifts remain high because of the stated goal and large observed bedtime jump. Very high stress and delayed sleep onset move calming slightly above the bedroom suggestion. Screen advice ranks last given down feedback and no stronger personal evidence. Both ladders start at step 1 because the input does not establish that either first step is already met.

**s02** (focus r12): On your 4 nights with exercise, you logged 24.6 minutes more total sleep and 14.9 minutes more deep sleep than on your 10 nights without it. You exercised on 2 of the last 7 days logged, making regular daytime activity a concrete focus for tomorrow.

> Audit note: Moved r12 ahead of the default order because it has the only measured personal sleep pattern, with sufficient nights and meaningful differences, though this does not establish causation. Retained the remaining default order, balancing the recent bedtime jump and steady-bedtime goal against today's stress and late caffeine. Started both ladders at step 1 because today's data does not show either first step is already met.

**s03** (focus r12): You recorded 26.2 minutes more total sleep and 12.7 minutes more deep sleep on your 5 nights with exercise than on your 16 nights without it. You’ve logged no exercise on your last 6 days, making daytime activity a concrete focus for tomorrow.

> Audit note: Moved r12 first because it has the only supported personal pattern, spanning 21 nights, alongside a recent activity gap. Kept r01 next for the bedtime goal and observed variability, followed by r04 for the large bedtime jump and positive feedback. Caffeine has a direct mechanism and a trigger today; meal timing has weaker support. Used step 1 for both ladders because today’s data does not establish that either timing cutoff is already met.
