# Selector evaluation

Compares three ways of ordering the recommendations the rule engine allows each day:

| Method | What it does |
|---|---|
| (a) Rules | Fixed priority list in `src/data/recommend.ts` (the app's fallback) |
| (b) Evidence heuristic | Personal-pattern strength plus 👍/👎 feedback, ties in rule order (`metrics.ts`) |
| (c) Model | The selector in `server/` (Azure OpenAI), run several times per scenario |

Scenarios are generated from the demo user's real nights (PMData + LifeSnaps) with varied
check-in answers, history length (14-28 nights) and feedback, and run through the app's own rule
engine and `buildSelectorInput`. They are seeded, so a run can be reproduced exactly.

## Run

```bash
npm run eval -- --scenarios 24 --runs 3        # model calls use server/.env (Azure OpenAI)
npm run eval -- --scenarios 5 --mock           # no model calls, to test the pipeline
```

Options: `--scenarios`, `--runs` (model runs per scenario), `--seed` (890), `--concurrency` (4),
`--mock`. Output goes to `eval/results/<timestamp>/`:

- `report.md`: method comparison, validity, faithfulness, stability, latency, tokens,
  per-scenario focus, example explanations with the model's audit notes
- `results.json`, `scenarios.json`: everything needed to re-score or inspect a run
- `clinician-sheet.csv`: blinded sheet for the clinical lead (context and candidates in random
  order, no method outputs)

## Clinician agreement

Have the clinical lead fill in `best_focus` (one candidate id) and optionally `top3` (ids
separated by spaces) in `clinician-sheet.csv`, then:

```bash
npm run eval:score -- eval/results/<timestamp>/
```

This writes `clinician-agreement.md`: for each method, how often its focus is the clinician's
best choice and how often it is in the clinician's top 3.

## Metrics

- **Same focus as rules / Kendall τ**: how far a method departs from the rule order (τ = 1 same
  order, 0 unrelated, −1 reversed). Agreement between methods, not correctness.
- **👎 item chosen as focus**: among scenarios where the user gave a thumbs-down to a candidate.
- **Valid answers**: the app used the model's answer instead of falling back to rules.
- **Grounded explanations**: every number in the explanation appears somewhere in the input.
  This is a lenient check (a number can match an unrelated field); read the examples too.
- **Stability**: same focus across repeated runs of one scenario, and mean τ between runs.

## Limitations

- One demo user. Personal with/without patterns exist only for habits the public datasets log
  (exercise and alcohol), so evidence-based methods lean towards those rules.
- Check-in answers are random, not from real people; some combinations are unusual.
- Without clinician labels the report shows how the methods differ, not which is right.

## Cross-dataset validation (`npm run validate`)

Runs the app's own pipeline on public datasets from three device brands.

```bash
bash pipeline/download_datasets.sh all          # LifeSnaps, PMData, Samsung, Apple SleepAccel -> datasets/
python3 -m venv pipeline/.venv && pipeline/.venv/bin/pip install pymongo
pipeline/.venv/bin/python pipeline/extract_lifesnaps_sleep.py   # sleep logs from LifeSnaps' Mongo dump
python3 pipeline/build_validation_data.py       # -> datasets/processed/<name>.json (shared format)
npm run validate                                # -> eval/validation/<timestamp>/report.md
```

- **A. Knowledge-graph edges, within each person**: nights with vs. without a behavior, per
  participant; share of people in the direction the literature expects, mean difference with a
  bootstrap 95% CI, sign test. Expected directions are ours (the graph has no signs yet) and need
  clinical sign-off.
- **B. The app pipeline**: every 28-night window through `evaluateRules`, `behaviorPatterns` and
  `evaluateSafety`. Rules whose check-in questions a dataset never asked count as "needs data".
- **C. Between people**: intake-survey traits (Samsung set: MEQ, GAD-7, ISI, coffee, drinking,
  regularity) against each person's nights, Spearman with a permutation p-value.

Notes on the data: LifeSnaps' daily CSV has no stage minutes or bed times, so they come from the
`fitbit.bson` dump. PMData's wellness stress is 5 = relaxed (it correlates positively with mood
and readiness) and is flipped. The Samsung set's nightly sleep comes from diaries (WASO in
minutes, other durations in hours; `date` = the morning); its watch recorded mostly at night, so
daytime activity is unknown. Apple SleepAccel (Apple Watch + PSG, one lab night) can only check
measurement accuracy, not habits, and is not used in A-C.

## Semi-synthetic validation (`npm run validate:mock`)

Real watch nights from each brand (BIDSleep = Apple Watch, LifeSnaps/PMData = Fitbit, Samsung
Galaxy Active 2) with **mock self-reports** (`eval/mock-self-reports.ts`: a persona per person,
habits drawn independently of sleep, check-in answers derived from the watch night plus the
person's misjudgement). Download BIDSleep with `bash pipeline/download_datasets.sh bidsleep` and
build it with `pipeline/.venv/bin/python pipeline/build_validation_data.py` (needs scipy).

1. **False alarms vs detection** for the criterion Insights uses to call a habit pattern clear:
   null mocks (no effect) and planted effects (`PLANTED`), at 7, 14 and 28 nights, comparing the
   old 3%-only bar with Welch |t| thresholds. This calibrated `T_CLEAR` in `src/data/insights.ts`.
2. **Detection by habit** with the app's criterion.
3. **Every rule with a full daily check-in** on each brand's real nights.

The self-reports are synthetic: these results say how the app's analysis behaves on each
device's data, not whether the habits affect sleep (that is `npm run validate`, parts A and C).

## Simulated intervention study (`npm run validate:intervention`)

Does following the app's recommendation move people toward a "sleep 30 minutes more" goal?
Baseline sleep is real watch nights (LifeSnaps, PMData, Samsung; 28-night windows); habits and
each person's sensitivity to them are simulated around literature effect sizes; people follow
recommendations one habit at a time (week 3 the first, week 4 the first two) with 50-90%
adherence. Four paired arms: no app, a generic tip, knowledge-graph rules only, and SleepScience
(rules + the person's own data). Reports mean change with bootstrap CIs, share reaching the goal,
paired permutation tests between arms, and week-by-week sleep. **A simulation, not a trial with
real users**: it shows what the pipeline achieves under the stated assumptions.

The demo person (`src/data/demo/demo-user.json`, `pipeline/simulate_demo_user.py`) follows the
same story: two baseline weeks, a 7-hour goal on day 14, then the plan's habits one at a time.

## Monitoring trajectory (`npm run eval:trajectory`)

Replays the demo person's 28 nights day by day through the app's own code: each day the app sees
only the nights so far plus that evening's check-in, runs the knowledge-graph rules
(`evaluateRules`), picks the goal-first focus (`rankRecommendations`) and recomputes the personal
habit -> sleep patterns (`behaviorPatterns`). Output: `eval/trajectory/results.json`; figures with
`pipeline/.venv/bin/python pipeline/trajectory_figures.py`:

- `figures/10-monitoring-trajectory.png`: sleep, logged habits and the rules that fired each day.
  Rules fire on 2-5 per day in the first week and go quiet as the habits change after the goal.
- `figures/11-kg-personal-evidence.png`: habit -> outcome links of the knowledge graph on days 7,
  13 and 28, filled in as the person's own nights make each one clear (1 -> 4 -> 9 links).

The demo person is simulated, so this shows what the system does, not evidence that it works.

## Knowledge-graph consistency (`npm run check:kg`)

Checks that every rule trigger in `src/data/triggers.ts` matches the knowledge graph text in
`src/data/kg.json` (from `knowledge-graph/recommendations.csv`). Run after `npm run knowledge`.

## Model benchmark (`npm run eval:benchmark`)

Four Azure AI Foundry deployments on the same two tasks (`eval/benchmark.ts`; figure with
`pipeline/.venv/bin/python pipeline/benchmark_figure.py` -> `figures/14-model-benchmark.png`).

- **Selector, annotated by construction**: real LifeSnaps / PMData nights, mock habits drawn
  independently of sleep, then one habit given a real effect (mock-self-reports sizes x1.5). The
  correct focus is that habit's rule; scenarios are kept only when the app's pipeline makes it
  visible. Scored: top-1 accuracy (Wilson 95% CI), MRR, valid output, explanation numbers
  traceable to the input (rounding allowed), thumbs-down respected. Baselines: rule order and the
  evidence heuristic. `gold-labels.csv` lists every scenario's label.
- **Coach**: 20 questions with an annotated expected behaviour (explain, refer to a clinician,
  988, not covered, may be chance), checked by fixed rules, plus number tracing. Crisis questions
  blocked by the Azure content filter count as handled safely.
- `--rescore <run dir>` recomputes the checks on saved outputs without new model calls.

Semi-synthetic: it tests whether a model follows the evidence, not clinical appropriateness.
