/**
 * Semi-synthetic validation: real watch nights from each device + mock self-reports
 * (eval/mock-self-reports.ts), run through the app's own code.
 *
 *   npm run validate:mock            # -> eval/semi-synthetic/<timestamp>/report.md
 *
 * 1. False alarms: habits drawn independently of sleep ("null"). How often does Insights show a
 *    clear habit pattern (relative difference >= MIN_EFFECT) that isn't there?
 * 2. Detection: a known effect is added to the night after each habit ("planted",
 *    mock-self-reports.ts PLANTED). How often does Insights show it, in the right direction, after
 *    7, 14 and 28 nights?
 * 3. Every rule with a full check-in each day: what fires on each device's real nights.
 *
 * The self-reports are synthetic, so none of this says whether the habits affect sleep; it says
 * whether the app's analysis behaves well on real data from each brand.
 */

import { mkdir, writeFile } from 'node:fs/promises';

import { buildHistory } from '../src/data/history.ts';
import {
  behaviorPatterns,
  MIN_EFFECT,
  T_CLEAR,
  type BehaviorPattern,
  type OutcomeId,
} from '../src/data/insights.ts';
import { evaluateRules } from '../src/data/recommend.ts';
import { evaluateSafety } from '../src/data/safety.ts';
import { setSource } from '../src/data/source.ts';
import {
  HABITS,
  makePersona,
  mockDay,
  PLANTED,
  plant,
  random,
  type Habit,
  type MockDay,
} from './mock-self-reports.ts';
import { loadDatasets, mean, sourceOf, windowsOf, type Dataset, type Night } from './validate.ts';

const LENGTHS = [7, 14, 28];
const REPEATS = 5;
const OUT = new URL(
  `./semi-synthetic/${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}/`,
  import.meta.url,
);

type Mode = 'null' | 'planted';

/** Criteria compared: the old 3%-only bar (t = 0) and t thresholds; T_CLEAR is the app's. */
const THRESHOLDS = [0, 2, T_CLEAR, 3];

const passes = (o: BehaviorPattern['outcomes'][number], p: BehaviorPattern, t: number) =>
  Math.abs(o.relative) >= MIN_EFFECT &&
  (t === 0 || (Math.abs(o.t) >= t && Math.min(p.nightsWith, p.nightsWithout) >= 3));

/** Which of the app's Insights outcomes each planted effect moves, and which way. */
function plantedOutcomes(h: Habit): [OutcomeId, number][] {
  const e = PLANTED[h];
  const list: [OutcomeId, number][] = [];
  if (e.asleepMin) list.push(['asleep', Math.sign(e.asleepMin)]);
  if (e.deepMin) list.push(['deep', Math.sign(e.deepMin)]);
  if (e.restingHr) list.push(['restingHr', Math.sign(e.restingHr)]);
  if (e.hrvShare) list.push(['hrv', Math.sign(e.hrvShare)]);
  return list;
}

/** Real nights with mock habits (and, when planted, the habits' effects). */
function mockNights(
  nights: Night[],
  mode: Mode,
  seed: number,
): { nights: Night[]; days: MockDay[] } {
  const rand = random(seed);
  const persona = makePersona(rand);
  // Fill a missing resting HR / HRV with the person's mean, as the app does for HealthKit.
  const fill = (pick: (n: Night) => number | undefined) => {
    const xs = nights.map(pick).filter((x): x is number => x !== undefined);
    return xs.length ? mean(xs) : undefined;
  };
  const meanHr = fill((n) => n.restingHr);
  const meanHrv = fill((n) => n.hrvMs);
  const days: MockDay[] = [];
  const out = nights.map((n) => {
    const base = {
      bedMin: n.bedMin!,
      outMin: n.outMin!,
      asleepMin: n.asleepMin!,
      deepMin: n.deepMin,
      coreMin: n.coreMin,
      wakings: n.wakings,
      latencyMin: n.latencyMin,
      restingHr: n.restingHr ?? meanHr,
      hrvMs: n.hrvMs ?? meanHrv,
    };
    const day = mockDay(persona, base, new Date(`${n.date}T00:00:00`), rand);
    days.push(day);
    const w = mode === 'planted' ? plant(base, day.habits) : base;
    const totalSleep = (day.morning.totalSleep as Record<string, number>).hours * 60;
    return {
      ...n,
      // Stage totals rather than the timeline, so planted changes to deep/core sleep count.
      segments: undefined,
      asleepMin: w.asleepMin,
      deepMin: w.deepMin,
      coreMin: w.coreMin,
      restingHr: w.restingHr,
      hrvMs: w.hrvMs,
      self: { totalSleepMin: totalSleep },
      behaviors: day.habits,
    } satisfies Night;
  });
  return { nights: out, days };
}

type Tally = { pairs: number; flagged: number[]; correct: number[] };
const empty = (): Tally => ({
  pairs: 0,
  flagged: THRESHOLDS.map(() => 0),
  correct: THRESHOLDS.map(() => 0),
});

function analyse(datasets: Dataset[]) {
  // dataset -> length -> mode -> habit -> tally
  const tallies = new Map<string, Map<number, Record<Mode, Record<Habit, Tally>>>>();
  const ruleCounts = new Map<
    string,
    {
      windows: number;
      rules: Record<string, Record<string, number>>;
      safety: Record<string, number>;
    }
  >();

  for (const data of datasets) {
    const short = data.participants.every((p) => p.nights.length < 21);
    const byLength = new Map<number, Record<Mode, Record<Habit, Tally>>>();
    tallies.set(data.label, byLength);
    const rules = {
      windows: 0,
      rules: {} as Record<string, Record<string, number>>,
      safety: {} as Record<string, number>,
    };
    ruleCounts.set(data.label, rules);

    data.participants.forEach((p, pi) => {
      const windows = windowsOf(p.nights, short ? 3 : 21);
      windows.forEach((window, wi) => {
        const lengths = short ? [window.length] : LENGTHS.filter((l) => l <= window.length);
        for (const length of lengths) {
          const nights = window.slice(-length);
          for (let r = 0; r < REPEATS; r++) {
            for (const mode of ['null', 'planted'] as Mode[]) {
              // Same persona and habits in both modes (same seed); only the planted effect differs.
              const seed = 890 + pi * 1009 + wi * 101 + r * 7 + length;
              const { nights: mocked, days } = mockNights(nights, mode, seed);
              const source = sourceOf(data, mocked);
              setSource(source);
              const last = days[days.length - 1];
              const history = buildHistory(last.morning, source);
              const patterns = behaviorPatterns(history);
              const key = short ? -1 : length;
              if (!byLength.has(key)) {
                byLength.set(key, {
                  null: Object.fromEntries(HABITS.map((h) => [h, empty()])) as Record<Habit, Tally>,
                  planted: Object.fromEntries(HABITS.map((h) => [h, empty()])) as Record<
                    Habit,
                    Tally
                  >,
                });
              }
              const t = byLength.get(key)![mode];
              for (const h of HABITS) {
                const pattern = patterns.find((x) => x.behavior === h);
                const tally = t[h];
                tally.pairs++;
                if (!pattern) continue;
                const expected = plantedOutcomes(h);
                THRESHOLDS.forEach((t, i) => {
                  if (pattern.outcomes.some((o) => passes(o, pattern, t))) tally.flagged[i]++;
                  const right = pattern.outcomes.some(
                    (o) =>
                      passes(o, pattern, t) &&
                      expected.some(
                        ([id, sign]) => id === o.outcome && Math.sign(o.difference) === sign,
                      ),
                  );
                  if (right) tally.correct[i]++;
                });
              }

              // Rules with a full check-in, once per window (longest length, null mode, first repeat).
              if (mode === 'null' && r === 0 && length === lengths[lengths.length - 1]) {
                const evaluations = evaluateRules(history, {
                  morning: last.morning,
                  evening: last.evening,
                });
                const safety = evaluateSafety(history, last.morning);
                rules.windows++;
                for (const e of evaluations) {
                  rules.rules[e.id] ??= {};
                  rules.rules[e.id][e.status] = (rules.rules[e.id][e.status] ?? 0) + 1;
                }
                rules.safety[safety.level] = (rules.safety[safety.level] ?? 0) + 1;
              }
            }
          }
        }
      });
    });
  }
  return { tallies, ruleCounts };
}

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '—');

function report(datasets: Dataset[], result: ReturnType<typeof analyse>) {
  const lines: string[] = [
    '# Semi-synthetic validation (real watch nights + mock self-reports)',
    '',
  ];
  lines.push(
    `Generated ${new Date().toISOString()}. Habits and check-in answers are **synthetic** (eval/mock-self-reports.ts); sleep, heart rate and HRV are each dataset's real nights. ${REPEATS} mock repeats per window. A "clear pattern" is what Insights highlights: a relative difference of at least ${Math.round(MIN_EFFECT * 100)}% on an outcome that, for the t criteria, is also at least |t| times the person's own night-to-night variation (Welch), with 3+ nights on each side.`,
    '',
  );
  lines.push('## Datasets', '', '| Dataset | Device | People | Nights |', '|---|---|---|---|');
  for (const d of datasets) {
    lines.push(
      `| ${d.label} | ${d.brand} ${d.device} | ${d.participants.length} | ${d.participants.reduce((s, p) => s + p.nights.length, 0)} |`,
    );
  }

  const thresholdName = (t: number) =>
    t === 0 ? 'old: 3% only' : `|t| ≥ ${t}${t === T_CLEAR ? ' (app)' : ''}`;
  const nightsLabel = (length: number) => (length < 0 ? '3-7 (all)' : String(length));
  const sum = (
    modes: Record<Mode, Record<Habit, Tally>>,
    mode: Mode,
    key: 'flagged' | 'correct',
    i: number,
  ) => HABITS.reduce((acc, h) => acc + modes[mode][h][key][i], 0);
  const pairsOf = (modes: Record<Mode, Record<Habit, Tally>>, mode: Mode) =>
    HABITS.reduce((acc, h) => acc + modes[mode][h].pairs, 0);

  lines.push('', '## 1. False alarms vs. detection, by criterion', '');
  lines.push(
    'False alarm = Insights shows a clear pattern for a habit that is unrelated to sleep (null mocks). Detection = it shows a planted effect in the right direction. Planted effects (night after the habit): ' +
      HABITS.map(
        (h) =>
          `${h} ${Object.entries(PLANTED[h])
            .map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`)
            .join(', ')}`,
      ).join('; ') +
      '.',
    '',
  );
  lines.push(
    `| Dataset | Nights | ${THRESHOLDS.map((t) => `${thresholdName(t)}: false alarms / detected`).join(' | ')} |`,
    `|---|---|${THRESHOLDS.map(() => '---').join('|')}|`,
  );
  for (const [label, byLength] of result.tallies) {
    for (const [length, modes] of [...byLength].sort((x, y) => x[0] - y[0])) {
      const cells = THRESHOLDS.map(
        (_, i) =>
          `${pct(sum(modes, 'null', 'flagged', i), pairsOf(modes, 'null'))} / ${pct(sum(modes, 'planted', 'correct', i), pairsOf(modes, 'planted'))}`,
      );
      lines.push(`| ${label} | ${nightsLabel(length)} | ${cells.join(' | ')} |`);
    }
  }

  const appIndex = THRESHOLDS.indexOf(T_CLEAR);
  lines.push(
    '',
    `## 2. Detection by habit with the app's criterion (${thresholdName(T_CLEAR)})`,
    '',
  );
  lines.push(
    `| Dataset | Nights | ${HABITS.join(' | ')} |`,
    `|---|---|${HABITS.map(() => '---').join('|')}|`,
  );
  for (const [label, byLength] of result.tallies) {
    for (const [length, modes] of [...byLength].sort((x, y) => x[0] - y[0])) {
      const cells = HABITS.map((h) =>
        pct(modes.planted[h].correct[appIndex], modes.planted[h].pairs),
      );
      lines.push(`| ${label} | ${nightsLabel(length)} | ${cells.join(' | ')} |`);
    }
  }

  lines.push('', '## 3. Rules with a full daily check-in (mock answers)', '');
  const ids = [
    ...new Set([...result.ruleCounts.values()].flatMap((r) => Object.keys(r.rules))),
  ].sort();
  const labels = [...result.ruleCounts.keys()];
  lines.push(`| Rule | ${labels.join(' | ')} |`, `|---|${labels.map(() => '---').join('|')}|`);
  for (const id of ids) {
    lines.push(
      `| ${id} | ${labels
        .map((l) => {
          const r = result.ruleCounts.get(l)!;
          return `${pct(r.rules[id]?.fired ?? 0, r.windows)} suggested`;
        })
        .join(' | ')} |`,
    );
  }
  lines.push(
    `| Safety: see a clinician | ${labels.map((l) => pct(result.ruleCounts.get(l)!.safety.clinician ?? 0, result.ruleCounts.get(l)!.windows)).join(' | ')} |`,
    `| Windows | ${labels.map((l) => result.ruleCounts.get(l)!.windows).join(' | ')} |`,
  );
  lines.push('', '## Sources', '');
  for (const d of datasets) lines.push(`- ${d.label}: ${d.citation}`);
  return lines.join('\n');
}

const datasets = loadDatasets();
const result = analyse(datasets);
const md = report(datasets, result);
await mkdir(OUT, { recursive: true });
await writeFile(new URL('report.md', OUT), md);
console.log(md);
console.log(`\nWrote ${OUT.pathname}`);
