/**
 * Simulated intervention study: does following SleepScience's recommendation move people toward
 * their sleep goal?
 *
 *   npm run validate:intervention     # -> eval/intervention/<timestamp>/report.md + results.json
 *
 * People: real 28-night windows from the watch datasets (LifeSnaps, PMData = Fitbit; Samsung
 * Galaxy Active 2). Their real nights are the baseline sleep, night-to-night noise included.
 *
 * On top of that each person gets habits (eval/mock-self-reports.ts personas) and their OWN
 * sensitivity to each habit, drawn around effect sizes from the sleep literature (EFFECTS below):
 * some people lose 45 minutes after late caffeine, others almost nothing.
 *
 * Weeks 1-2 (baseline): the person logs check-ins; the app sees their nights.
 * Day 14: goal "sleep 30 minutes more". Each arm gives one recommendation:
 *   - No app:        nothing changes.
 *   - Generic tip:   everyone gets the same popular tip (no screens in the last hour).
 *   - Rules only:    the knowledge-graph rules with their fixed priority, no personal data.
 *   - SleepScience:  the rules decide what applies, then the person's own data picks the one
 *                    with the biggest expected gain (stand-in for the LLM selector, same as the
 *                    "evidence heuristic" in the selector evaluation).
 * Weeks 3-4 (follow-up), one habit at a time as the app coaches (today's focus, then the next
 * suggestion): week 3 the first recommendation, week 4 also the second, each followed with the
 * person's own adherence (50-90%): the habit happens less often (or, for exercise, more often).
 * The main results are for goal-setters, people sleeping under 7 h in weeks 1-2 (the people who
 * would set "sleep 30 minutes more"); everyone is reported too.
 *
 * Every arm sees the same people, nights and habit draws (paired), so differences between arms
 * come only from which recommendation was given. This is a simulation: it shows what the
 * pipeline would achieve if habits affect sleep as the literature says and people follow advice
 * as assumed; it is not evidence from real users.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { buildHistory } from '../src/data/history.ts';
import { behaviorPatterns } from '../src/data/insights.ts';
import { evaluateRules, rankRecommendations } from '../src/data/recommend.ts';
import { setSource } from '../src/data/source.ts';
import {
  HABITS,
  makePersona,
  mockDay,
  random,
  type Habit,
  type MockDay,
} from './mock-self-reports.ts';
import { loadDatasets, mean, sourceOf, windowsOf, type Dataset, type Night } from './validate.ts';

const BASELINE = 14;
const FOLLOW_UP = 14;
const GOAL_MINUTES = 30;
const REPEATS = 4;
const OUT = new URL(
  `./intervention/${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}/`,
  import.meta.url,
);

/**
 * Effect of each habit on the following night's total sleep (minutes): population mean and
 * between-person spread. Exercise is a benefit (doing it adds sleep); the rest cost sleep.
 * Sizes in line with the literature (caffeine 6 h before bed ~ -40 min, Drake 2013; evening
 * screens ~ -10 to -20 min; naps -15 to -25 min; daytime exercise +10 to +30 min; alcohol mostly
 * fragments sleep and shortens it a little).
 */
const EFFECTS: Record<Habit, { mean: number; sd: number }> = {
  lateCaffeine: { mean: -30, sd: 18 },
  screens: { mean: -15, sd: 12 },
  nap: { mean: -20, sd: 12 },
  alcohol: { mean: -12, sd: 10 },
  exercise: { mean: 20, sd: 14 },
};

/** Recommendation (rule id) -> the habit it changes. Other rules don't change total sleep here. */
const RULE_HABIT: Record<string, Habit> = {
  r06: 'alcohol',
  r09: 'lateCaffeine',
  r17: 'lateCaffeine',
  r10: 'screens',
  r05: 'nap',
  r12: 'exercise',
};
/** Rules that serve the goal "sleep longer" (goals.ts, sleepHours). */
const GOAL_RULES = ['r01', 'r05', 'r09', 'r12', 'r17'];

type Arm = 'No app' | 'Generic tip' | 'Rules only' | 'SleepScience';
const ARMS: Arm[] = ['No app', 'Generic tip', 'Rules only', 'SleepScience'];

const gaussian = (rand: () => number) =>
  Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

type Person = {
  dataset: string;
  id: string;
  sensitivity: Record<Habit, number>;
  adherence: number;
};

/** Nights with habits and their effects on total sleep (and deep sleep, a third of the change). */
function live(
  nights: Night[],
  person: Person,
  rates: Record<Habit, number> | ((night: number) => Record<Habit, number>),
  rand: () => number,
  persona: ReturnType<typeof makePersona>,
): { nights: Night[]; days: MockDay[] } {
  const days: MockDay[] = [];
  const out = nights.map((n, i) => {
    const day = mockDay(
      { ...persona, rates: typeof rates === 'function' ? rates(i) : rates },
      { bedMin: n.bedMin!, outMin: n.outMin!, asleepMin: n.asleepMin! },
      new Date(`${n.date}T00:00:00`),
      rand,
    );
    days.push(day);
    let delta = 0;
    for (const h of HABITS) if (day.habits[h]) delta += person.sensitivity[h];
    return {
      ...n,
      segments: undefined,
      asleepMin: Math.max(120, n.asleepMin! + delta),
      deepMin: n.deepMin === undefined ? undefined : Math.max(5, n.deepMin + delta / 3),
      coreMin: n.coreMin === undefined ? undefined : Math.max(0, n.coreMin + (2 * delta) / 3),
      behaviors: day.habits,
      self: { totalSleepMin: (day.morning.totalSleep as Record<string, number>).hours * 60 },
    } satisfies Night;
  });
  return { nights: out, days };
}

/** The recommendation each arm gives on day 14, as a habit (or null: nothing that changes sleep). */
type Pick = { rule: string; habit: Habit | null };

/** The recommendations each arm gives on day 14, best first (the first two are used). */
function recommend(arm: Arm, data: Dataset, baseline: Night[], days: MockDay[]): Pick[] {
  if (arm === 'No app') return [];
  // The two most common sleep-hygiene tips, the same for everyone.
  if (arm === 'Generic tip')
    return [
      { rule: 'r10', habit: 'screens' },
      { rule: 'r09', habit: 'lateCaffeine' },
    ];

  // What the app would have suggested over the last week of check-ins (rules re-run every day).
  const source = sourceOf(data, baseline);
  setSource(source);
  const history = buildHistory(undefined, source);
  const fired = new Map<string, number>();
  for (let d = Math.max(7, history.length - 7); d <= history.length; d++) {
    const upTo = history.slice(0, d);
    const day = days[d - 1];
    const evaluations = evaluateRules(upTo, { morning: day.morning, evening: day.evening });
    for (const e of evaluations)
      if (e.status === 'fired' && e.level === 'coach') fired.set(e.id, (fired.get(e.id) ?? 0) + 1);
  }
  if (fired.size === 0) return [];
  const last = days[days.length - 1];
  const ruleOrder = (): Pick[] => {
    const evaluations = evaluateRules(history, {
      morning: last.morning,
      evening: last.evening,
    }).map((e) => (fired.has(e.id) && e.recommendation ? { ...e, status: 'fired' as const } : e));
    const { focus, others } = rankRecommendations(evaluations, GOAL_RULES);
    return [focus, ...others].map((r) => ({ rule: r.id, habit: RULE_HABIT[r.id] ?? null }));
  };

  // Fixed knowledge-graph priority, goal-related rules first; no personal data.
  if (arm === 'Rules only') return ruleOrder();

  // SleepScience: among the suggestions that fired, the one the person's own nights say would
  // gain the most sleep (difference on total sleep x how often the habit happens).
  const patterns = behaviorPatterns(history);
  const scored: { rule: string; gain: number }[] = [];
  for (const rule of fired.keys()) {
    const habit = RULE_HABIT[rule];
    if (!habit) continue;
    const p = patterns.find((x) => x.behavior === habit);
    const sleep = p?.outcomes.find((o) => o.outcome === 'asleep');
    if (!p || !sleep) continue;
    const share = p.nightsWith / (p.nightsWith + p.nightsWithout);
    // Cutting a habit gains -difference on its nights; adding exercise gains +difference on the others.
    const gain = habit === 'exercise' ? sleep.difference * (1 - share) : -sleep.difference * share;
    if (gain > 0) scored.push({ rule, gain });
  }
  // Personal evidence first (one rule per habit), then the rest in rule order.
  scored.sort((a, b) => b.gain - a.gain);
  const picks: Pick[] = [];
  for (const s of scored)
    if (!picks.some((x) => x.habit === RULE_HABIT[s.rule]))
      picks.push({ rule: s.rule, habit: RULE_HABIT[s.rule] });
  for (const r of ruleOrder())
    if (!picks.some((x) => x.rule === r.rule || (r.habit && x.habit === r.habit))) picks.push(r);
  return picks;
}

type Outcome = {
  dataset: string;
  person: string;
  repeat: number;
  arm: Arm;
  rule: string | null;
  second: string | null;
  goalSetter: boolean;
  baselineMinutes: number;
  followUpMinutes: number;
  change: number;
  reachedGoal: boolean;
  weekly: number[];
};

export function run(datasets: Dataset[]) {
  const outcomes: Outcome[] = [];
  for (const data of datasets) {
    data.participants.forEach((p, pi) => {
      const window = windowsOf(p.nights, BASELINE + FOLLOW_UP - 2).find(
        (w) => w.length >= BASELINE + FOLLOW_UP - 2,
      );
      if (!window || window.some((n) => n.bedMin === undefined || n.asleepMin === undefined))
        return;
      const baselineReal = window.slice(0, BASELINE);
      const followReal = window.slice(BASELINE);
      for (let r = 0; r < REPEATS; r++) {
        const seed = 4242 + pi * 131 + r * 17 + data.dataset.length;
        const rand = random(seed);
        const persona = makePersona(rand);
        const person: Person = {
          dataset: data.label,
          id: p.id,
          sensitivity: Object.fromEntries(
            HABITS.map((h) => {
              const v = EFFECTS[h].mean + gaussian(rand) * EFFECTS[h].sd;
              // Sign doesn't flip: a person can be insensitive, not helped by caffeine.
              return [h, EFFECTS[h].mean > 0 ? Math.max(0, v) : Math.min(0, v)];
            }),
          ) as Record<Habit, number>,
          adherence: 0.5 + rand() * 0.4,
        };
        const baseRates = persona.rates;
        const baseline = live(baselineReal, person, baseRates, random(seed + 1), persona);
        const baselineMinutes = mean(baseline.nights.map((n) => n.asleepMin!));

        for (const arm of ARMS) {
          const picks = recommend(arm, data, baseline.nights, baseline.days).slice(0, 2);
          const adopt = (habits: (Habit | null)[]) => {
            const rates = { ...baseRates };
            for (const habit of habits) {
              if (habit === 'exercise')
                rates.exercise =
                  baseRates.exercise + (1 - baseRates.exercise) * person.adherence * 0.7;
              else if (habit) rates[habit] = baseRates[habit] * (1 - person.adherence);
            }
            return rates;
          };
          const week3 = adopt([picks[0]?.habit ?? null]);
          const week4 = adopt(picks.map((x) => x.habit));
          const rates = (night: number) => (night < 7 ? week3 : week4);
          // Same random stream in every arm: only the recommended habit's rate differs.
          const follow = live(followReal, person, rates, random(seed + 2), persona);
          const followUpMinutes = mean(follow.nights.map((n) => n.asleepMin!));
          const all = [...baseline.nights, ...follow.nights].map((n) => n.asleepMin!);
          const weekly = [0, 1, 2, 3].map((w) =>
            mean(all.slice(w * 7, w * 7 + 7).filter(Number.isFinite)),
          );
          outcomes.push({
            dataset: data.label,
            person: p.id,
            repeat: r,
            arm,
            rule: picks[0]?.rule ?? null,
            second: picks[1]?.rule ?? null,
            goalSetter: baselineMinutes < 420,
            baselineMinutes,
            followUpMinutes,
            change: followUpMinutes - baselineMinutes,
            reachedGoal: followUpMinutes - baselineMinutes >= GOAL_MINUTES,
            weekly,
          });
        }
      }
    });
  }
  return outcomes;
}

// ── Statistics ─────────────────────────────────────────────────────────────────

function bootstrapCi(xs: number[], reps = 4000): [number, number] {
  const rand = random(890);
  const means = Array.from({ length: reps }, () =>
    mean(xs.map(() => xs[Math.floor(rand() * xs.length)])),
  );
  means.sort((a, b) => a - b);
  return [means[Math.floor(reps * 0.025)], means[Math.floor(reps * 0.975)]];
}

/** Paired sign-flip permutation test on per-person differences (two-sided). */
function pairedP(diffs: number[], reps = 10000) {
  const rand = random(17);
  const observed = Math.abs(mean(diffs));
  let extreme = 0;
  for (let r = 0; r < reps; r++) {
    const m = Math.abs(mean(diffs.map((d) => (rand() < 0.5 ? -d : d))));
    if (m >= observed - 1e-12) extreme++;
  }
  return (extreme + 1) / (reps + 1);
}

const fmt = (m: number) => `${m >= 0 ? '+' : '−'}${Math.abs(m).toFixed(1)} min`;
const pv = (p: number) => (p < 0.001 ? '<0.001' : p.toFixed(3));
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;

export function report(all: Outcome[], datasets: Dataset[]) {
  const outcomes = all.filter((o) => o.goalSetter);
  const by = (arm: Arm, data?: string) =>
    outcomes.filter((o) => o.arm === arm && (!data || o.dataset === data));
  const byAll = (arm: Arm) => all.filter((o) => o.arm === arm);
  const people = new Set(outcomes.map((o) => `${o.dataset}/${o.person}`)).size;
  const lines = ['# Simulated intervention study: following the recommendation', ''];
  lines.push(
    `**Simulation**, not a trial with real users. Baseline sleep = real watch nights (${people} people from ${new Set(outcomes.map((o) => o.dataset)).size} datasets, ${REPEATS} simulated habit profiles each, ${outcomes.length / ARMS.length} person-runs). Habit effects per person drawn around literature values; adherence 50-90%. Goal: sleep ${GOAL_MINUTES} minutes more than in weeks 1-2. Arms are paired (same people, nights and habit draws).`,
    '',
  );
  lines.push(
    `Main results: goal-setters (under 7 h in weeks 1-2), ${outcomes.length / ARMS.length} person-runs of ${all.length / ARMS.length}.`,
    '',
  );
  lines.push('## Change in total sleep, weeks 3-4 vs weeks 1-2 (goal-setters)', '');
  lines.push(
    '| Arm | Mean change [95% CI] | Reached +30 min goal | Improved at all |',
    '|---|---|---|---|',
  );
  for (const arm of ARMS) {
    const xs = by(arm).map((o) => o.change);
    const [lo, hi] = bootstrapCi(xs);
    lines.push(
      `| ${arm} | ${fmt(mean(xs))} [${lo.toFixed(1)}, ${hi.toFixed(1)}] | ${Math.round((100 * by(arm).filter((o) => o.reachedGoal).length) / xs.length)}% | ${Math.round((100 * xs.filter((x) => x > 0).length) / xs.length)}% |`,
    );
  }
  lines.push(
    '',
    `Everyone (${all.length / ARMS.length} person-runs): ${ARMS.map((a) => `${a} ${fmt(mean(byAll(a).map((o) => o.change)))}`).join(', ')}.`,
  );
  lines.push('', '## SleepScience vs. the other arms (paired, goal-setters)', '');
  lines.push(
    '| Comparison | Extra sleep per night [95% CI] | p (paired permutation) | People better off with SleepScience |',
    '|---|---|---|---|',
  );
  const ours = by('SleepScience');
  for (const arm of ARMS.filter((a) => a !== 'SleepScience')) {
    const other = by(arm);
    const diffs = ours.map((o, i) => o.change - other[i].change);
    const [lo, hi] = bootstrapCi(diffs);
    lines.push(
      `| SleepScience − ${arm} | ${fmt(mean(diffs))} [${lo.toFixed(1)}, ${hi.toFixed(1)}] | ${pv(pairedP(diffs))} | ${Math.round((100 * diffs.filter((d) => d > 0).length) / diffs.length)}% (ties ${Math.round((100 * diffs.filter((d) => d === 0).length) / diffs.length)}%) |`,
    );
  }
  lines.push('', '## Week by week (mean total sleep)', '');
  lines.push('| Arm | Week 1 | Week 2 | Week 3 | Week 4 |', '|---|---|---|---|---|');
  for (const arm of ARMS) {
    const w = [0, 1, 2, 3].map((i) => mean(by(arm).map((o) => o.weekly[i])));
    lines.push(`| ${arm} | ${w.map(hm).join(' | ')} |`);
  }
  lines.push('', '## By device / dataset (mean change)', '');
  lines.push(`| Dataset | ${ARMS.join(' | ')} |`, `|---|${ARMS.map(() => '---').join('|')}|`);
  for (const d of new Set(outcomes.map((o) => o.dataset))) {
    lines.push(
      `| ${d} | ${ARMS.map((a) => fmt(mean(by(a, d).map((o) => o.change)))).join(' | ')} |`,
    );
  }
  lines.push('', '## What SleepScience recommended first', '');
  const counts = new Map<string, number>();
  for (const o of ours) counts.set(o.rule ?? 'none', (counts.get(o.rule ?? 'none') ?? 0) + 1);
  lines.push(
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .map(([r, n]) => `${r} ${Math.round((100 * n) / ours.length)}%`)
      .join(', '),
  );
  lines.push('', '## Assumptions', '');
  lines.push(
    `- Effects on the next night's total sleep, mean (between-person SD): ${HABITS.map((h) => `${h} ${EFFECTS[h].mean} (${EFFECTS[h].sd})`).join(', ')} min.`,
    '- One habit at a time: week 3 the first recommendation, week 4 the first two. Adherence: a recommended habit happens (1 − adherence) as often; exercise rises toward daily by 0.7 × adherence.',
    '- Rules without a habit in the simulation (e.g. r01 regular bedtime, r07 bedroom) change nothing here, which is conservative for the rule arms.',
    `- Sources: ${datasets.map((d) => d.label).join('; ')}.`,
  );
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const datasets = loadDatasets().filter((d) => d.dataset !== 'bidsleep'); // BIDSleep has only 3-7 nights
  const outcomes = run(datasets);
  const md = report(outcomes, datasets);
  await mkdir(OUT, { recursive: true });
  await writeFile(new URL('report.md', OUT), md);
  await writeFile(new URL('results.json', OUT), JSON.stringify(outcomes));
  console.log(md);
  console.log(`\nWrote ${OUT.pathname}`);
}
