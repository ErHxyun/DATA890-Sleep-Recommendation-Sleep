# Knowledge graph — draft v2

Structured version of Lyn's revised knowledge map ("REVISED v2 1x sleep app KG"). The map's
legend maps to the tables like this:

| In the map | In the tables |
|---|---|
| Blue item | row in `nodes.csv` |
| Arrow | row in `edges.csv`; a thick arrow is `strength = strong`, a dashed one `uncertain` |
| Red box | row in `recommendations.csv` |
| Green note / substructure | `properties` of the node it is attached to |
| Blue asterisk (new in v2) | `status = new_in_v2` (nodes) or a note starting `v2:` (edges, recommendations) |

| File | One row per | Key columns |
|---|---|---|
| `nodes.csv` | item in the map | `type`, `properties` (green notes), `status` |
| `edges.csv` | line between two items | `source` → `target`, how one affects the other, under what condition, `strength` |
| `recommendations.csv` | red recommendation | what triggers it, which data it needs, coach-level or clinician-level |
| `tips.csv` | tip, flag or advanced topic from the clinical tips list | `recommendation_id` it belongs to, `step`, `list_type`, `kind` |

## Tips (`tips.csv`)

The clinical lead's tips list (`tips.md` in the repo root) split into one row per item. Tip
text is copied word for word. Each tip is linked to a node and to the recommendation it fills
in, so when a recommendation fires the app can show its tips.

- `kind`: `tip` (something to try), `flag` (♦ note pointing to a doctor; show it with the
  topic's tips), `advanced` (deeper topic, a candidate for the Learn tab)
- `aspect`: `dose`, `timing` or `general`, as the list groups them
- `step`: position in the list. `list_type = stepped` means each step is stricter than the one
  before (e.g. caffeine 2 cups → 1 cup → 50 mg), so the app can start at step 1 and move to the
  next step if the pattern continues. `options` means the tips are alternatives to pick from.
  This split is our reading of the list; please confirm.
- Recommendations r12–r17 were added so every tip topic has a rule (`in_draft = from_tips`).
- The app reads this table: after editing it (or nodes / edges), run `npm run knowledge`
  (regenerates `src/data/tips.json` and `src/data/kg.json`). Each recommendation card shows its tips under "Ways to try it" and its
  flags under the action; Learn pages show the tips, flags and "Go further" items for their
  nodes. A recommendation's action text is step 1 of its tips.

### Tips that differ from what the app says now

| Rule | App today (`src/data/recommend.ts`) | Tips |
|---|---|---|
| r06 alcohol | last drink 3 h before bed | step 1 is 1 h (1–2 drinks/day); 3 h is step 2 |
| r09 caffeine timing | last coffee before 2 PM | 6–8 h before bed → after lunch → 10 AM |
| r10 / r02 screens | phone away 30–60 min before bed | the hour before bed |
| r07 cool room | no temperature given | 72 °F → 68 °F → 65 °F |

### Tips questions to confirm

- Naps dose step 3, "try 30 minutes", is longer than steps 1–2. Is the order right?
- Exercise "dose" steps 2–3 are about timing. Should they move under timing?
- Cool environment steps 2–3 have no unit; we assumed °F.
- Flag "waking repeatedly, nocturia, snoring, choking / gasping" would need new morning
  check-in questions to become a safety check. Add them?

## What changed from v1

- **New items:** adenosine (between ATP and sleep drive), sleep stages, individual factors
  (age, sex, chronotype), bed associations, additional habits (e.g. clock watching), sleep
  sanctuary, meals / diet, stress, nicotine / other substances.
- **Hypnogram** is now the visualization of sleep stages. The stage notes (cortisol / melatonin
  rhythm, 1–2 awake periods are normal) moved to `sleep_stages`, and the hypnogram's
  "impacted by" list became edges into `sleep_stages` (e08, e18, e30, e34, e35, e38).
- **Environment** gained "comfortable" and "distraction-free", grouped as the sleep sanctuary;
  new recommendation r11 covers the two new items.
- **Stress** moved from proposed to drawn.
- Recommendation wording updated to match the v2 boxes (r04 "<1 h shifts", r07 sleep sanctuary,
  r08 "+/- timing, work with PCP / Rx").

## Readings to confirm (clinical lead)

Handwriting or line endpoints that were hard to read; each row's `notes` says the same.

- e07, e13: arrowheads at both ends of alcohol – sleep and circadian rhythm – sleep. Are the
  reverse directions meant?
- e28: a line from alcohol to sleep drive. Intended, and what is the mechanism?
- e29: the line labelled "ATP" near exercise, read as exercise → adenosine.
- e31: the short two-way arrow between exercise and environment. What does it mean?
- e41: does "additional habits" point to sleep or to bed associations?
- r06, r09, r10 have no red box in v2, but the tips list covers alcohol, caffeine and light,
  so we kept them.

## What to fill in (clinical lead)

**Edges** — every line needs a direction and an effect for the rule engine to use it.

- `suggested_relation` is a first guess. Put the correct value in `relation`
  (use one of: `increases`, `decreases`, `supports`, `disrupts`, `regulates`, `measured_by`,
  `visualized_by`, `associated_with`).
- Adjust `condition` (e.g. dose, timing, duration) and add a citation in `evidence`.
- Mark `confirmed` with `yes` once checked. Delete rows that are wrong; add rows for lines we missed.

**Recommendations** — `suggested_trigger` is a placeholder threshold. Put the clinically
appropriate rule in `trigger`, add `evidence`, and mark `confirmed`.

**Rows marked `proposed`** (screens; sleep → stress) are not in the map; keep or delete them.

## Column values

- Node `type`: `outcome`, `mechanism`, `behavior`, `state`, `trait` (cannot be changed, e.g. age),
  `measurement`, `visualization`, `concept` (a named group of items, e.g. sleep sanctuary)
- Node `status`: `from_draft` (in v1 and v2), `new_in_v2`, `proposed` (not in either map)
- `in_draft`: `yes` = drawn in the map, `inferred` = implied by the map, `new_in_v2`,
  `from_tips` = added for a topic in the tips list, `proposed` = new suggestion
- `strength`: `strong` (thick line), `normal`, `uncertain` (dashed line)
- `data_available`: whether our data (watch, check-ins, public datasets) can evaluate the trigger
- `level`: `coach` = the app suggests it; `clinician` = the app refers the user instead

Node `id`s and recommendation `id`s are used by the app (`src/data/learn.ts`,
`src/data/recommend.ts`), so keep them stable. Edge ids e26 onward were added in v2.

## Habit definitions (one source of truth)

Every part of the system reads habits through `src/data/habit-definitions.ts`: the check-in
questions, Apple Health workouts, the rules (r12 etc.), goals, Insights, and the validation
pipeline (`pipeline/definitions.py` reads the same constants from that file).

| Habit | Definition | Check-in | Watch |
|---|---|---|---|
| Exercised | 20+ minutes that day | "When did you exercise for 20+ minutes?" not "none" | a workout of 20+ min in the 20 h before bed |
| Late exercise | hard exercise ending within **3 h** of bed | "In the 3 hours before bed…": *Hard exercise* | a non-light workout (not walking, yoga, …) of 20+ min ending in the 3 h before that night's bedtime |
| Alcohol / late caffeine / screens / nap | as asked in the evening check-in | beforeBed, caffeineTiming, routine, nap | — |

The 3 hours match r12's advice ("stop strenuous exercise at least 3 hours before bed"). Evening
exercise in general is fine (Stutz et al., 2019); hard sessions close to bed delay and shorten
sleep (Leota et al., 2025, 14,689 WHOOP users; no association once exercise ends 4+ h before
sleep). If the check-in and the watch disagree, "exercised" follows the check-in and "late" is
true when either says so; the morning summary shows both side by side.

## Rule triggers follow this table

The `trigger` column of `recommendations.csv` (suggested_trigger until a final one is filled in)
is the contract for when each recommendation fires. `npm run knowledge` copies it into
`src/data/kg.json`; `src/data/triggers.ts` holds the matching thresholds (with each trigger's text)
and the rules in `src/data/recommend.ts` read them from there. `npm run check:kg` fails if a
trigger here changes without the code changing with it.

Words used in the triggers, defined once in `triggers.ts`:

| Phrase | Meaning in the app |
|---|---|
| varies by more than N min | standard deviation over the nights above N (r01: bedtime **or** wake time, last 7 nights) |
| on most nights | more than half of the last 7 days with an answer (needs 3+ answered) |
| on several recent days | 3 or more of the last 7 days |
| versus the previous night | last night compared with the night before (r04) |

For review with the clinical lead: with r01 as written (bed **or** wake time over 60 min), 78–86%
of real 7-night windows in LifeSnaps, PMData and the Samsung set trigger it, because wake times
vary more than bedtimes (median spread 60–69 min). Bedtime alone at 60 min: 37–49%.
