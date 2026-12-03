/**
 * Real-data replay: the app's recommendation on real people's own nights and habits, and what
 * happened to their sleep when they did - or didn't - move in the recommended direction.
 *
 *   npm run validate:real            # -> eval/real-replay/<timestamp>/report.md + results.json
 *
 * Data: PMData and LifeSnaps, the datasets with real daily habit logs (alcohol, exercise, naps;
 * LifeSnaps: exercise, naps) next to real watch sleep. Samsung has no daily habits.
 *
 * For every 28-day stretch (sliding by a week):
 *   weeks 1-2  the app sees the real nights and habits and picks a focus with its own code: the
 *              knowledge-graph rules that fired over the last week (evaluateRules), ordered by the
 *              person's own data (same selection as eval/intervention-sim.ts), else by rule order;
 *   weeks 3-4  did the person actually move that way? (alcohol / naps less often, exercise more
 *              often, bedtime steadier for the regularity rules) and how did their sleep change?
 *
 * "Followed" vs "didn't" is the person's own real behaviour, not assigned, so this is
 * observational: people who changed may differ in other ways. Windows from the same person
 * overlap, so intervals and p-values resample people, not windows.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { buildHistory } from '../src/data/history.ts';
import { behaviorPatterns } from '../src/data/insights.ts';
import { evaluateRules, rankRecommendations } from '../src/data/recommend.ts';
import { setSource } from '../src/data/source.ts';
import { random } from './mock-self-reports.ts';
import { answersOf, loadDatasets, mean, sourceOf, type Dataset, type Night } from './validate.ts';

const HALF = 14;
const STEP = 7;
const MIN_NIGHTS_PER_HALF = 10;
const GOAL_MINUTES = 30;
const OUT = new URL(
  `./real-replay/${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}/`,
  import.meta.url,
);

type Focus = 'alcohol' | 'exercise' | 'nap' | 'regularity';
const RULE_FOCUS: Record<string, Focus> = {
  r06: 'alcohol',
  r12: 'exercise',
  r05: 'nap',
  r01: 'regularity',
  r04: 'regularity',
};
const GOAL_RULES = ['r01', 'r05', 'r09', 'r12', 'r17'];
const LABEL: Record<Focus, string> = {
  alcohol: 'Less alcohol before bed (r06)',
  exercise: 'More daytime exercise (r12)',
  nap: 'Fewer / shorter naps (r05)',
  regularity: 'Steadier bedtime (r01 / r04)',
};

const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
const DAY = 86_400_000;
const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};
const share = (nights: Night[], pick: (n: Night) => boolean | undefined) => {
  const known = nights.map(pick).filter((x): x is boolean => x !== undefined);
  return known.length >= 5 ? known.filter(Boolean).length / known.length : undefined;
};

/** The app's focus after weeks 1-2, from its own rules and the person's own data. */
function focusOf(data: Dataset, baseline: Night[]): { rule: string; focus: Focus } | null {
  const source = sourceOf(data, baseline);
  setSource(source);
  const history = buildHistory(undefined, source);
  if (history.length < 7) return null;
  const fired = new Set<string>();
  for (let d = Math.max(7, history.length - 7); d <= history.length; d++) {
    const answers = answersOf(baseline[d - 1]);
    for (const e of evaluateRules(history.slice(0, d), answers)) {
      if (e.status === 'fired' && e.level === 'coach') fired.add(e.id);
    }
  }
  // Personal evidence first: the habit whose own nights point to the biggest sleep gain.
  const patterns = behaviorPatterns(history);
  let best: { rule: string; gain: number } | null = null;
  for (const rule of fired) {
    const habit = { r06: 'alcohol', r12: 'exercise', r05: 'nap' }[rule] as
      'alcohol' | 'exercise' | 'nap' | undefined;
    if (!habit) continue;
    const p = patterns.find((x) => x.behavior === habit);
    const sleep = p?.outcomes.find((o) => o.outcome === 'asleep');
    if (!p || !sleep) continue;
    const s = p.nightsWith / (p.nightsWith + p.nightsWithout);
    const gain = habit === 'exercise' ? sleep.difference * (1 - s) : -sleep.difference * s;
    if (gain > 0 && (!best || gain > best.gain)) best = { rule, gain };
  }
  if (best) return { rule: best.rule, focus: RULE_FOCUS[best.rule] };
  const evaluations = evaluateRules(history, answersOf(baseline[baseline.length - 1])).map((e) =>
    fired.has(e.id) && e.recommendation ? { ...e, status: 'fired' as const } : e,
  );
  const { focus, others } = rankRecommendations(evaluations, GOAL_RULES);
  const pick = [focus, ...others].find((r) => RULE_FOCUS[r.id]);
  return pick ? { rule: pick.id, focus: RULE_FOCUS[pick.id] } : null;
}

/** How much the person moved in the recommended direction (positive = toward it). */
function movement(focus: Focus, before: Night[], after: Night[]): number | undefined {
  if (focus === 'regularity') {
    // r01's trigger (knowledge graph): bed OR wake time spread, so adherence is the larger one.
    const spread = (nights: Night[]) => {
      const bed = nights.flatMap((n) => (n.bedMin === undefined ? [] : [n.bedMin]));
      const wake = nights.flatMap((n) => (n.outMin === undefined ? [] : [n.outMin]));
      return bed.length >= 5 && wake.length >= 5 ? Math.max(sd(bed), sd(wake)) : undefined;
    };
    const x = spread(before);
    const y = spread(after);
    return x === undefined || y === undefined ? undefined : x - y; // minutes of spread removed
  }
  const pick = (n: Night) => n.behaviors?.[focus];
  const x = share(before, pick);
  const y = share(after, pick);
  if (x === undefined || y === undefined) return undefined;
  return focus === 'exercise' ? y - x : x - y; // share of nights moved
}
/** Moved enough to count as following the recommendation. */
const followed = (focus: Focus, move: number) =>
  focus === 'regularity' ? move >= 15 : move >= 0.15;
const leftAlone = (focus: Focus, move: number) => (focus === 'regularity' ? move < 5 : move < 0.05);

type Row = {
  dataset: string;
  person: string;
  start: string;
  rule: string;
  focus: Focus;
  move: number;
  group: 'followed' | 'did not' | 'partly';
  before: number;
  after: number;
  change: number;
  effBefore: number;
  effAfter: number;
};

const eff = (n: Night) =>
  n.asleepMin !== undefined &&
  n.bedMin !== undefined &&
  n.outMin !== undefined &&
  n.outMin > n.bedMin
    ? (100 * n.asleepMin) / (n.outMin - n.bedMin)
    : undefined;

export function replay(datasets: Dataset[]): Row[] {
  const rows: Row[] = [];
  for (const data of datasets) {
    for (const p of data.participants) {
      const nights = p.nights.filter(
        (n) => n.asleepMin !== undefined && n.bedMin !== undefined && n.outMin !== undefined,
      );
      if (nights.length < 2 * MIN_NIGHTS_PER_HALF) continue;
      const first = day(nights[0].date);
      const last = day(nights[nights.length - 1].date);
      for (let start = first; start + 2 * HALF * DAY <= last + DAY; start += STEP * DAY) {
        const before = nights.filter(
          (n) => day(n.date) >= start && day(n.date) < start + HALF * DAY,
        );
        const after = nights.filter(
          (n) => day(n.date) >= start + HALF * DAY && day(n.date) < start + 2 * HALF * DAY,
        );
        if (before.length < MIN_NIGHTS_PER_HALF || after.length < MIN_NIGHTS_PER_HALF) continue;
        const pick = focusOf(data, before);
        if (!pick) continue;
        const move = movement(pick.focus, before, after);
        if (move === undefined) continue;
        const b = mean(before.map((n) => n.asleepMin!));
        const a = mean(after.map((n) => n.asleepMin!));
        const eb = before.map(eff).filter((x): x is number => x !== undefined);
        const ea = after.map(eff).filter((x): x is number => x !== undefined);
        rows.push({
          dataset: data.label,
          person: p.id,
          start: new Date(start).toISOString().slice(0, 10),
          rule: pick.rule,
          focus: pick.focus,
          move,
          group: followed(pick.focus, move)
            ? 'followed'
            : leftAlone(pick.focus, move)
              ? 'did not'
              : 'partly',
          before: b,
          after: a,
          change: a - b,
          effBefore: mean(eb),
          effAfter: mean(ea),
        });
      }
    }
  }
  return rows;
}

// ── Statistics (people, not windows, are the unit) ─────────────────────────────

function personMeans(rows: Row[], value: (r: Row) => number) {
  const by = new Map<string, number[]>();
  for (const r of rows) {
    const key = `${r.dataset}/${r.person}`;
    by.set(key, [...(by.get(key) ?? []), value(r)]);
  }
  return [...by.values()].map(mean);
}

function clusterBootstrap(rows: Row[], stat: (rs: Row[]) => number, reps = 3000): [number, number] {
  const people = [...new Set(rows.map((r) => `${r.dataset}/${r.person}`))];
  const byPerson = new Map(
    people.map((k) => [k, rows.filter((r) => `${r.dataset}/${r.person}` === k)]),
  );
  const rand = random(890);
  const stats: number[] = [];
  for (let i = 0; i < reps; i++) {
    const sample = people.flatMap(() => byPerson.get(people[Math.floor(rand() * people.length)])!);
    const v = stat(sample);
    if (Number.isFinite(v)) stats.push(v);
  }
  stats.sort((a, b) => a - b);
  return [stats[Math.floor(stats.length * 0.025)], stats[Math.floor(stats.length * 0.975)]];
}

/** Permutation p for "followed minus did not", shuffling group labels within each person. */
function permutationP(rows: Row[], reps = 5000) {
  const two = rows.filter((r) => r.group !== 'partly');
  const diff = (rs: Row[], groups: Row['group'][]) => {
    const f = rs.filter((_, i) => groups[i] === 'followed').map((r) => r.change);
    const n = rs.filter((_, i) => groups[i] === 'did not').map((r) => r.change);
    return f.length && n.length ? mean(f) - mean(n) : 0;
  };
  const observed = diff(
    two,
    two.map((r) => r.group),
  );
  const rand = random(17);
  let extreme = 0;
  for (let i = 0; i < reps; i++) {
    const shuffled = two.map((r) => r.group);
    // Shuffle within person, so each person keeps their own mix of followed / not.
    const keys = [...new Set(two.map((r) => `${r.dataset}/${r.person}`))];
    for (const k of keys) {
      const idx = two
        .map((r, j) => (`${r.dataset}/${r.person}` === k ? j : -1))
        .filter((j) => j >= 0);
      const labels = idx.map((j) => shuffled[j]);
      for (let a = labels.length - 1; a > 0; a--) {
        const b = Math.floor(rand() * (a + 1));
        [labels[a], labels[b]] = [labels[b], labels[a]];
      }
      idx.forEach((j, t) => (shuffled[j] = labels[t]));
    }
    if (Math.abs(diff(two, shuffled)) >= Math.abs(observed) - 1e-9) extreme++;
  }
  return (extreme + 1) / (reps + 1);
}

const fmt = (m: number) => `${m >= 0 ? '+' : '−'}${Math.abs(m).toFixed(1)} min`;
const pv = (p: number) => (p < 0.001 ? '<0.001' : p.toFixed(3));
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;

export function report(rows: Row[], datasets: Dataset[]) {
  const people = new Set(rows.map((r) => `${r.dataset}/${r.person}`)).size;
  const lines = ["# Real-data replay: the app's recommendation and what real people did", ''];
  lines.push(
    `Real nights and real habit logs from ${datasets.map((d) => d.label).join(' and ')}: ${rows.length} four-week stretches from ${people} people. Weeks 1-2: the app picks a focus with its own code. Weeks 3-4: whether the person actually moved that way (alcohol / naps at least 15 points less often, exercise 15 points more often, bed/wake-time spread down 15+ min) and how their sleep changed. Observational: people chose what to do. Intervals and p-values treat people, not stretches, as the unit.`,
    '',
  );
  const group = (g: Row['group'], rs = rows) => rs.filter((r) => r.group === g);
  lines.push('## Sleep change by what the person did (weeks 3-4 vs 1-2)', '');
  lines.push(
    '| Group | Stretches | People | Total sleep before → after | Change [95% CI] | Reached +30 min | Sleep efficiency change |',
    '|---|---|---|---|---|---|---|',
  );
  for (const g of ['followed', 'partly', 'did not'] as Row['group'][]) {
    const rs = group(g);
    if (!rs.length) continue;
    const [lo, hi] = clusterBootstrap(rs, (x) => mean(x.map((r) => r.change)));
    lines.push(
      `| ${g === 'followed' ? 'Followed the recommendation' : g === 'partly' ? 'Partly' : 'Did not change'} | ${rs.length} | ${new Set(rs.map((r) => r.person)).size} | ${hm(mean(rs.map((r) => r.before)))} → ${hm(mean(rs.map((r) => r.after)))} | ${fmt(mean(rs.map((r) => r.change)))} [${lo.toFixed(1)}, ${hi.toFixed(1)}] | ${Math.round((100 * rs.filter((r) => r.change >= GOAL_MINUTES).length) / rs.length)}% | ${mean(rs.map((r) => r.effAfter - r.effBefore)) >= 0 ? '+' : ''}${mean(rs.map((r) => r.effAfter - r.effBefore)).toFixed(1)} pts |`,
    );
  }
  const f = group('followed');
  const n = group('did not');
  if (f.length && n.length) {
    const statDiff = (rs: Row[]) => {
      const a = rs.filter((r) => r.group === 'followed').map((r) => r.change);
      const b = rs.filter((r) => r.group === 'did not').map((r) => r.change);
      return a.length && b.length ? mean(a) - mean(b) : NaN;
    };
    const two = rows.filter((r) => r.group !== 'partly');
    const [lo, hi] = clusterBootstrap(two, statDiff);
    lines.push(
      '',
      `**Followed − did not: ${fmt(statDiff(two))} per night [${lo.toFixed(1)}, ${hi.toFixed(1)}], permutation p = ${pv(permutationP(rows))}** (labels shuffled within person).`,
    );
  }
  lines.push('', '## By recommendation', '');
  lines.push(
    '| Recommendation | Stretches | Followed: change | Did not: change | Difference |',
    '|---|---|---|---|---|',
  );
  for (const focus of ['alcohol', 'exercise', 'nap', 'regularity'] as Focus[]) {
    const rs = rows.filter((r) => r.focus === focus);
    if (!rs.length) continue;
    const a = group('followed', rs).map((r) => r.change);
    const b = group('did not', rs).map((r) => r.change);
    lines.push(
      `| ${LABEL[focus]} | ${rs.length} | ${a.length ? `${fmt(mean(a))} (${a.length})` : '—'} | ${b.length ? `${fmt(mean(b))} (${b.length})` : '—'} | ${a.length && b.length ? fmt(mean(a) - mean(b)) : '—'} |`,
    );
  }
  lines.push('', '## By dataset', '');
  lines.push('| Dataset | Followed: change | Did not: change | Difference |', '|---|---|---|---|');
  for (const d of new Set(rows.map((r) => r.dataset))) {
    const rs = rows.filter((r) => r.dataset === d);
    const a = group('followed', rs).map((r) => r.change);
    const b = group('did not', rs).map((r) => r.change);
    lines.push(
      `| ${d} | ${a.length ? `${fmt(mean(a))} (${a.length})` : '—'} | ${b.length ? `${fmt(mean(b))} (${b.length})` : '—'} | ${a.length && b.length ? fmt(mean(a) - mean(b)) : '—'} |`,
    );
  }
  lines.push('', `Per-person means (followed): ${personMeans(f, (r) => r.change).length} people.`);
  lines.push('', '## Sources', '');
  for (const d of datasets) lines.push(`- ${d.label}: ${d.citation}`);
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const datasets = loadDatasets().filter(
    (d) => d.dataset === 'pmdata' || d.dataset === 'lifesnaps',
  );
  const rows = replay(datasets);
  const md = report(rows, datasets);
  await mkdir(OUT, { recursive: true });
  await writeFile(new URL('report.md', OUT), md);
  await writeFile(new URL('results.json', OUT), JSON.stringify(rows, null, 1));
  console.log(md);
  console.log(`\nWrote ${OUT.pathname}`);
}
