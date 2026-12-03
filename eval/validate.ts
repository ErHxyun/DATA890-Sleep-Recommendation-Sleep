/**
 * Cross-dataset validation of the two-stage pipeline.
 *
 *   python3 pipeline/build_validation_data.py      # datasets/<name>/ -> datasets/processed/
 *   npm run validate                                # -> eval/validation/<timestamp>/
 *
 * Part A, knowledge graph: for every behavior -> sleep edge a dataset can measure, each
 * participant's own nights are split into "with" and "without" the behavior (the same
 * within-person comparison the app makes in Insights). Reports, per edge and dataset, how many
 * participants could be tested, how many show the direction the clinical literature expects,
 * the median difference and a sign test.
 *
 * Part B, the app's pipeline: every participant's 28-night windows are run through the app's
 * own code (buildHistory -> evaluateRules + behaviorPatterns + evaluateSafety), to show which
 * rules each device's data can evaluate and how often they fire.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { buildHistory } from '../src/data/history.ts';
import { behaviorPatterns, isClearPattern } from '../src/data/insights.ts';
import { evaluateRules, type CheckInAnswers } from '../src/data/recommend.ts';
import { evaluateSafety } from '../src/data/safety.ts';
import { TRIGGERS } from '../src/data/triggers.ts';
import { setSource, type NightsSource, type SourceNight } from '../src/data/source.ts';
import type { DataField, NightSummary, SleepSegment, SleepStage } from '../src/data/types.ts';
import { LATE_EXERCISE_HOURS, type Behaviors } from '../src/data/habit-definitions.ts';

// ── Processed data (pipeline/build_validation_data.py) ─────────────────────────

export type Night = {
  date: string;
  bedMin?: number;
  outMin?: number;
  segments?: [string, number, number][];
  asleepMin?: number;
  deepMin?: number;
  remMin?: number;
  coreMin?: number;
  awakeMin?: number;
  wakings?: number;
  latencyMin?: number;
  restingHr?: number;
  hrvMs?: number;
  respiratoryRate?: number;
  wristTempDeltaC?: number;
  self?: { totalSleepMin?: number; sleepQuality?: number };
  behaviors?: Behaviors;
  context?: { stress?: number; napMin?: number; activeMin?: number; steps?: number };
};
export type Dataset = {
  dataset: string;
  label: string;
  brand: string;
  device: string;
  hrvMetric: string | null;
  citation: string;
  /** Where nightly sleep comes from: the watch (default) or a sleep diary. */
  sleepSource?: 'watch' | 'diary';
  participants: { id: string; nights: Night[]; traits?: Record<string, number | null> }[];
};

const PROCESSED = new URL('../datasets/processed/', import.meta.url);
const OUT = new URL(
  `./validation/${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}/`,
  import.meta.url,
);

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const efficiency = (n: Night) =>
  n.asleepMin !== undefined &&
  n.bedMin !== undefined &&
  n.outMin !== undefined &&
  n.outMin > n.bedMin
    ? (100 * n.asleepMin) / (n.outMin - n.bedMin)
    : undefined;

// ── Part A: knowledge-graph edges ──────────────────────────────────────────────

/**
 * Edges the datasets can test, with the direction expected from the sleep literature.
 * The knowledge graph itself has no signs yet (edges.csv: source, target, strength), so the
 * expected directions here are ours and should be confirmed by the clinical lead.
 */
type EdgeTest = {
  edge: string;
  kgSource: string;
  kgTarget: string;
  /** Group of the night: true = behavior present, false = absent, undefined = unknown. */
  group: (n: Night, all: Night[]) => boolean | undefined;
  measure: string;
  unit: string;
  value: (n: Night) => number | undefined;
  /** Expected sign of (with - without). */
  expected: 1 | -1;
  why: string;
};

const bedtimeMedian = (all: Night[]) =>
  median(all.flatMap((n) => (n.bedMin === undefined ? [] : [n.bedMin])));

const EDGES: EdgeTest[] = [
  {
    edge: 'Alcohol → Sleep stages',
    kgSource: 'alcohol',
    kgTarget: 'sleep_stages',
    group: (n) => n.behaviors?.alcohol,
    measure: 'REM sleep',
    unit: 'min',
    value: (n) => n.remMin,
    expected: -1,
    why: 'Alcohol suppresses REM sleep, mostly in the first half of the night.',
  },
  {
    edge: 'Alcohol → Sleep',
    kgSource: 'alcohol',
    kgTarget: 'sleep',
    group: (n) => n.behaviors?.alcohol,
    measure: 'Time awake after sleep onset',
    unit: 'min',
    value: (n) => n.awakeMin,
    expected: 1,
    why: 'Sleep becomes fragmented in the second half of the night as alcohol wears off.',
  },
  {
    edge: 'Exercise → Sleep',
    kgSource: 'exercise',
    kgTarget: 'sleep',
    group: (n) => n.behaviors?.exercise,
    measure: 'Total sleep',
    unit: 'min',
    value: (n) => n.asleepMin,
    expected: 1,
    why: 'Daytime exercise raises sleep drive.',
  },
  {
    edge: 'Exercise → Sleep stages',
    kgSource: 'exercise',
    kgTarget: 'sleep_stages',
    group: (n) => n.behaviors?.exercise,
    measure: 'Deep sleep',
    unit: 'min',
    value: (n) => n.deepMin,
    expected: 1,
    why: 'Exercise is associated with more slow-wave (deep) sleep.',
  },
  {
    edge: 'Exercise (late, hard) → Sleep',
    kgSource: 'exercise',
    kgTarget: 'sleep',
    // Same definition as the app: hard exercise ending within LATE_EXERCISE_HOURS of bed.
    group: (n) => n.behaviors?.lateExercise,
    measure: 'Total sleep',
    unit: 'min',
    value: (n) => n.asleepMin,
    expected: -1,
    why: `Hard exercise ending within ${LATE_EXERCISE_HOURS} h of bed delays sleep (Leota et al., 2025).`,
  },
  {
    edge: 'Naps → Sleep',
    kgSource: 'naps',
    kgTarget: 'sleep',
    group: (n) => n.behaviors?.nap,
    measure: 'Total sleep',
    unit: 'min',
    value: (n) => n.asleepMin,
    expected: -1,
    why: 'Naps spend sleep drive, so the following night is shorter.',
  },
  {
    edge: 'Stress → Sleep',
    kgSource: 'stress_mood',
    kgTarget: 'sleep',
    // Stressed day (4-5 on a 1-5 scale, 5 = most) vs calm day (1-2).
    group: (n) =>
      n.context?.stress === undefined
        ? undefined
        : n.context.stress >= 4
          ? true
          : n.context.stress <= 2
            ? false
            : undefined,
    measure: 'Sleep efficiency',
    unit: '%',
    value: efficiency,
    expected: -1,
    why: 'Stress and worry delay sleep onset and fragment sleep.',
  },
  {
    edge: 'Routine / consistency → Sleep',
    kgSource: 'routine_consistency',
    kgTarget: 'sleep',
    // Bedtime more than an hour from the person's usual (median) bedtime.
    group: (n, all) =>
      n.bedMin === undefined ? undefined : Math.abs(n.bedMin - bedtimeMedian(all)) > 60,
    measure: 'Sleep efficiency',
    unit: '%',
    value: efficiency,
    expected: -1,
    why: 'Irregular sleep timing is linked to worse sleep (circadian misalignment).',
  },
];

/** Nights per side needed to test a participant (the app's own minimum). */
const MIN_PER_SIDE = 3;

/** Two-sided exact binomial (sign) test, p = 0.5. */
function signTest(k: number, n: number) {
  if (n === 0) return 1;
  const logC = (a: number, b: number) => {
    let s = 0;
    for (let i = 1; i <= b; i++) s += Math.log((a - b + i) / i);
    return s;
  };
  const p = (i: number) => Math.exp(logC(n, i) - n * Math.LN2);
  const tail = Math.min(k, n - k);
  let sum = 0;
  for (let i = 0; i <= tail; i++) sum += p(i);
  return Math.min(1, 2 * sum);
}

/** 95% bootstrap interval of the mean (seeded, so reruns match). */
function bootstrapCi(xs: number[], reps = 2000): [number, number] | null {
  if (xs.length < 2) return null;
  let seed = 890;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const means = Array.from({ length: reps }, () =>
    mean(xs.map(() => xs[Math.floor(rand() * xs.length)])),
  );
  means.sort((a, b) => a - b);
  return [means[Math.floor(reps * 0.025)], means[Math.floor(reps * 0.975)]];
}

type EdgeResult = {
  edge: string;
  kgSource: string;
  kgTarget: string;
  measure: string;
  unit: string;
  expected: 'higher' | 'lower';
  dataset: string;
  testable: number;
  agree: number;
  agreeShare: number | null;
  medianDifference: number | null;
  meanDifference: number | null;
  ci95: [number, number] | null;
  signTestP: number | null;
  nightsWith: number;
  nightsWithout: number;
};

function testEdges(data: Dataset): EdgeResult[] {
  return EDGES.map((test) => {
    const diffs: number[] = [];
    let nightsWith = 0;
    let nightsWithout = 0;
    for (const p of data.participants) {
      const withB: number[] = [];
      const withoutB: number[] = [];
      for (const n of p.nights) {
        const g = test.group(n, p.nights);
        const v = test.value(n);
        if (g === undefined || v === undefined || !Number.isFinite(v)) continue;
        (g ? withB : withoutB).push(v);
      }
      if (withB.length >= MIN_PER_SIDE && withoutB.length >= MIN_PER_SIDE) {
        diffs.push(mean(withB) - mean(withoutB));
        nightsWith += withB.length;
        nightsWithout += withoutB.length;
      }
    }
    const nonzero = diffs.filter((d) => d !== 0);
    const agree = nonzero.filter((d) => Math.sign(d) === test.expected).length;
    return {
      edge: test.edge,
      kgSource: test.kgSource,
      kgTarget: test.kgTarget,
      measure: test.measure,
      unit: test.unit,
      expected: test.expected > 0 ? 'higher' : 'lower',
      dataset: data.label,
      testable: diffs.length,
      agree,
      agreeShare: nonzero.length ? agree / nonzero.length : null,
      medianDifference: diffs.length ? median(diffs) : null,
      meanDifference: diffs.length ? mean(diffs) : null,
      ci95: bootstrapCi(diffs),
      signTestP: nonzero.length ? signTest(agree, nonzero.length) : null,
      nightsWith,
      nightsWithout,
    };
  });
}

// ── Part B: the app's pipeline on 28-night windows ─────────────────────────────

const WINDOW = 28;
/** A window counts when at least this many of its nights have sleep data. */
const MIN_NIGHTS_IN_WINDOW = 21;

function atClock(day: Date, minutes: number) {
  const d = new Date(day);
  d.setHours(0, 0, 0, 0);
  return new Date(d.getTime() + minutes * 60_000);
}

/** The app's night summary. Without a stage timeline, stage totals become blocks. */
export function summaryOf(n: Night): NightSummary | null {
  if (n.asleepMin === undefined || n.bedMin === undefined || n.outMin === undefined) return null;
  const wakeDate = new Date(`${n.date}T00:00:00`);
  const inBedStart = atClock(wakeDate, n.bedMin);
  const add = (m: number) => new Date(inBedStart.getTime() + m * 60_000);
  let segments: SleepSegment[];
  if (n.segments?.length) {
    segments = n.segments.map(([stage, start, length]) => ({
      stage: stage as SleepStage,
      start: add(start),
      end: add(start + length),
    }));
  } else {
    const blocks: [SleepStage, number][] = [
      ['core', n.coreMin ?? n.asleepMin - (n.deepMin ?? 0) - (n.remMin ?? 0)],
      ['deep', n.deepMin ?? 0],
      ['rem', n.remMin ?? 0],
      ['awake', n.awakeMin ?? 0],
    ];
    let t = 0;
    segments = blocks
      .filter(([, m]) => m > 0)
      .map(([stage, m]) => {
        const s = { stage, start: add(t), end: add(t + m) };
        t += m;
        return s;
      });
  }
  return {
    wakeDate,
    inBedStart,
    inBedEnd: atClock(wakeDate, n.outMin),
    segments,
    wakings: n.wakings ?? NaN,
    awakeMinutes: n.awakeMin ?? NaN,
    hrvMs: n.hrvMs ?? NaN,
    restingHr: n.restingHr ?? NaN,
    respiratoryRate: n.respiratoryRate ?? NaN,
    wristTempDeltaC: n.wristTempDeltaC ?? NaN,
  };
}

export function sourceOf(data: Dataset, nights: Night[]): NightsSource {
  const has = (field: DataField) => {
    const pick: Record<DataField, (n: Night) => unknown> = {
      sleep: (n) => n.asleepMin,
      restingHr: (n) => n.restingHr,
      self: (n) => n.self,
      behaviors: (n) => n.behaviors,
      hrvMs: (n) => n.hrvMs,
      respiratoryRate: (n) => n.respiratoryRate,
      wristTempDeltaC: (n) => n.wristTempDeltaC,
    };
    return nights.some((n) => pick[field](n) !== undefined);
  };
  const sourceNights: SourceNight[] = nights.flatMap((n) => {
    const summary = summaryOf(n);
    if (!summary) return [];
    return [
      {
        summary,
        self: n.self
          ? { totalSleepMinutes: n.self.totalSleepMin, sleepQuality: n.self.sleepQuality }
          : null,
        behaviors: n.behaviors ?? null,
        estimated: [],
      },
    ];
  });
  return {
    kind: 'dataset',
    nights: sourceNights,
    deviceLabel: data.device,
    hrvMetric: data.hrvMetric ?? 'HRV',
    personaName: null,
    note: null,
    hasField: has,
    comparable: (a, b) => has(a) && has(b),
  };
}

/** The evening check-in the app would have had, from the last night's logged habits. */
export function answersOf(last: Night): CheckInAnswers {
  const b = last.behaviors;
  if (!b) return {};
  // The inverse of behaviorsFromCheckIn (habit-definitions.ts) for what the dataset logged.
  const beforeBed = [b.alcohol ? 'alcohol' : null, b.lateExercise ? 'exercise' : null].filter(
    Boolean,
  ) as string[];
  const askedBeforeBed = b.alcohol !== undefined || b.lateExercise !== undefined;
  return {
    evening: {
      ...(askedBeforeBed ? { beforeBed: beforeBed.length ? beforeBed : ['none'] } : {}),
      ...(b.exercise !== undefined ? { exercise: b.exercise ? ['afternoon'] : ['none'] } : {}),
      ...(last.context?.napMin !== undefined ? { nap: { minutes: last.context.napMin } } : {}),
    },
  };
}

/**
 * Check-in questions each rule reads. In the app every check-in asks all of them; a dataset
 * only "answers" the ones it recorded, so a rule whose questions are all missing is reported as
 * needing data rather than as not needed.
 */
const RULE_QUESTIONS: Record<string, string[]> = {
  r02: ['routine'],
  r03: ['fellAsleep'],
  r05: ['nap'],
  r07: ['disturbances'],
  r08: ['medications'],
  r09: ['caffeineTiming'],
  r10: ['routine'],
  r11: ['disturbances'],
  r13: ['mealTimes'],
  r14: ['nicotine'],
  r15: ['stress', 'disturbances'],
  r16: ['clockChecking'],
  r17: ['caffeineAmount'],
};

type WindowResult = {
  dataset: string;
  participant: string;
  end: string;
  nights: number;
  rules: Record<string, string>;
  safety: string;
  safetyChecks: string[];
  patterns: number;
  bedtimeSdMinutes: number;
  wakeSdMinutes: number;
};

export function windowsOf(nights: Night[], minNights = MIN_NIGHTS_IN_WINDOW) {
  const byDate = new Map(nights.map((n) => [n.date, n]));
  const sorted = [...nights].sort((a, b) => a.date.localeCompare(b.date));
  const out: Night[][] = [];
  let cursor = sorted.length ? new Date(`${sorted[sorted.length - 1].date}T00:00:00`) : null;
  const first = sorted.length ? new Date(`${sorted[0].date}T00:00:00`) : null;
  // Non-overlapping windows, newest first.
  while (cursor && first && cursor >= first) {
    const days: Night[] = [];
    for (let i = WINDOW - 1; i >= 0; i--) {
      const d = new Date(cursor);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const n = byDate.get(key);
      if (n && summaryOf(n)) days.push(n);
    }
    if (days.length >= minNights) out.push(days);
    cursor.setDate(cursor.getDate() - WINDOW);
  }
  return out;
}

function runPipeline(data: Dataset): WindowResult[] {
  const results: WindowResult[] = [];
  for (const p of data.participants) {
    for (const nights of windowsOf(p.nights)) {
      const source = sourceOf(data, nights);
      setSource(source);
      const history = buildHistory(undefined, source);
      const answers = answersOf(nights[nights.length - 1]);
      const asked = new Set([
        ...Object.keys(answers.morning ?? {}),
        ...Object.keys(answers.evening ?? {}),
      ]);
      const rules = evaluateRules(history, answers).map((r) =>
        RULE_QUESTIONS[r.id] && !RULE_QUESTIONS[r.id].some((q) => asked.has(q))
          ? { ...r, status: 'needsData' as const }
          : r,
      );
      const spread = (pick: (n: (typeof history)[number]) => Date) => {
        const xs = history
          .slice(-7)
          .map((n) => (pick(n).getTime() - new Date(n.date).setHours(0, 0, 0, 0)) / 60_000);
        const m = mean(xs);
        return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
      };
      const bedtimeSd = spread((n) => n.watch.bedtime);
      const wakeSd = spread((n) => n.watch.outOfBed);
      const safety = evaluateSafety(history, undefined);
      const patterns = behaviorPatterns(history).filter(isClearPattern);
      results.push({
        dataset: data.label,
        participant: p.id,
        end: nights[nights.length - 1].date,
        nights: nights.length,
        rules: Object.fromEntries(rules.map((r) => [r.id, r.status])),
        safety: safety.level,
        safetyChecks: safety.checks.filter((c) => c.status === 'flag').map((c) => c.id),
        bedtimeSdMinutes: Math.round(bedtimeSd),
        wakeSdMinutes: Math.round(wakeSd),
        patterns: patterns.length,
      });
    }
  }
  return results;
}

// ── Part C: between people (datasets with an intake survey) ───────────────────

type PersonSummary = Record<string, number | undefined>;

function personSummary(nights: Night[]): PersonSummary {
  const vals = (pick: (n: Night) => number | undefined) =>
    nights.map(pick).filter((v): v is number => v !== undefined && Number.isFinite(v));
  const beds = vals((n) => n.bedMin);
  const avg = (xs: number[]) => (xs.length >= 7 ? mean(xs) : undefined);
  const bm = beds.length >= 7 ? mean(beds) : undefined;
  return {
    medianBedtime: beds.length >= 7 ? median(beds) : undefined,
    bedtimeSd: bm === undefined ? undefined : Math.sqrt(mean(beds.map((b) => (b - bm) ** 2))),
    latency: avg(vals((n) => n.latencyMin)),
    efficiency: avg(vals(efficiency)),
    totalSleep: avg(vals((n) => n.asleepMin)),
  };
}

type TraitTest = {
  edge: string;
  trait: string;
  traitLabel: string;
  measure: keyof ReturnType<typeof personSummary> & string;
  measureLabel: string;
  expected: 1 | -1;
};

/** Survey codes: coffee/drinking 1 = none ... 5 = most; regular 1 = very regular ... 5 = very
 * irregular; exercise 1 = 5+ times a week ... 5 = rarely; MEQ higher = more of a morning type. */
const TRAIT_TESTS: TraitTest[] = [
  {
    edge: 'Individual factors → Circadian rhythm',
    trait: 'MEQ',
    traitLabel: 'Morningness (MEQ)',
    measure: 'medianBedtime',
    measureLabel: 'usual bedtime',
    expected: -1,
  },
  {
    edge: 'Stress → Sleep',
    trait: 'GAD7_1',
    traitLabel: 'Anxiety (GAD-7)',
    measure: 'latency',
    measureLabel: 'time to fall asleep',
    expected: 1,
  },
  {
    edge: 'Caffeine → Sleep',
    trait: 'coffee',
    traitLabel: 'Coffee per day',
    measure: 'latency',
    measureLabel: 'time to fall asleep',
    expected: 1,
  },
  {
    edge: 'Caffeine → Sleep',
    trait: 'coffee',
    traitLabel: 'Coffee per day',
    measure: 'totalSleep',
    measureLabel: 'total sleep',
    expected: -1,
  },
  {
    edge: 'Alcohol → Sleep',
    trait: 'drinking',
    traitLabel: 'Drinking frequency',
    measure: 'efficiency',
    measureLabel: 'sleep efficiency',
    expected: -1,
  },
  {
    edge: 'Exercise → Sleep',
    trait: 'exercise',
    traitLabel: 'Exercise (1 = often, 5 = rarely)',
    measure: 'totalSleep',
    measureLabel: 'total sleep',
    expected: -1,
  },
  {
    edge: 'Routine / consistency → Circadian rhythm',
    trait: 'regular',
    traitLabel: 'Irregular lifestyle (self-rated)',
    measure: 'bedtimeSd',
    measureLabel: 'bedtime spread (SD)',
    expected: 1,
  },
  {
    edge: 'Sleep (outcome check)',
    trait: 'ISI_1',
    traitLabel: 'Insomnia severity (ISI)',
    measure: 'efficiency',
    measureLabel: 'sleep efficiency',
    expected: -1,
  },
];

function ranks(xs: number[]) {
  const order = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

function pearson(a: number[], b: number[]) {
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/** Spearman's rho with a two-sided permutation p-value (seeded). */
function spearman(x: number[], y: number[], reps = 5000) {
  const rx = ranks(x);
  const ry = ranks(y);
  const rho = pearson(rx, ry);
  let seed = 890;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  let extreme = 0;
  const shuffled = [...ry];
  for (let r = 0; r < reps; r++) {
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (Math.abs(pearson(rx, shuffled)) >= Math.abs(rho) - 1e-12) extreme++;
  }
  return { rho, p: (extreme + 1) / (reps + 1) };
}

type TraitResult = TraitTest & {
  dataset: string;
  n: number;
  rho: number | null;
  p: number | null;
  agrees: boolean | null;
};

function testTraits(data: Dataset): TraitResult[] {
  const people = data.participants.filter((p) => p.traits);
  if (people.length === 0) return [];
  const summaries = people.map((p) => ({ traits: p.traits!, s: personSummary(p.nights) }));
  return TRAIT_TESTS.map((t) => {
    const pairs = summaries.flatMap(({ traits, s }) => {
      const a = traits[t.trait];
      const b = s[t.measure];
      return a === undefined || a === null || b === undefined ? [] : [[a, b] as const];
    });
    if (pairs.length < 10)
      return { ...t, dataset: data.label, n: pairs.length, rho: null, p: null, agrees: null };
    const { rho, p } = spearman(
      pairs.map((x) => x[0]),
      pairs.map((x) => x[1]),
    );
    return {
      ...t,
      dataset: data.label,
      n: pairs.length,
      rho,
      p,
      agrees: Math.sign(rho) === t.expected,
    };
  });
}

// ── Report ─────────────────────────────────────────────────────────────────────

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
const num = (x: number | null, unit: string) =>
  x === null ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(unit === '%' ? 1 : 0)} ${unit}`;
const pval = (p: number | null) => (p === null ? '—' : p < 0.001 ? '<0.001' : p.toFixed(3));

function report(
  datasets: Dataset[],
  edges: EdgeResult[],
  windows: WindowResult[],
  traits: TraitResult[],
) {
  const lines: string[] = [];
  lines.push('# Cross-dataset validation', '');
  lines.push(`Generated ${new Date().toISOString()}.`, '');
  lines.push('## Datasets', '');
  lines.push('| Dataset | Brand / device | Participants | Nights | 28-night windows |');
  lines.push('|---|---|---|---|---|');
  for (const d of datasets) {
    const nights = d.participants.reduce((s, p) => s + p.nights.length, 0);
    const w = windows.filter((x) => x.dataset === d.label).length;
    lines.push(
      `| ${d.label} | ${d.brand} / ${d.device}${d.sleepSource === 'diary' ? ' (sleep from diaries)' : ''} | ${d.participants.length} | ${nights} | ${w} |`,
    );
  }
  lines.push('', '## A. Knowledge-graph edges, within each person', '');
  lines.push(
    `Each participant with at least ${MIN_PER_SIDE} nights with and ${MIN_PER_SIDE} without the behavior is one test: the difference of their means (with − without). "Agree" = the direction the literature expects. Sign test against 50%.`,
    '',
  );
  lines.push(
    '| Edge | Measure (expected) | Dataset | Testable people | Agree | Median difference | Mean difference [95% CI] | Sign test p |',
  );
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const e of edges) {
    lines.push(
      `| ${e.edge} | ${e.measure} (${e.expected}) | ${e.dataset} | ${e.testable} | ${e.testable ? `${e.agree} (${pct(e.agreeShare)})` : '—'} | ${num(e.medianDifference, e.unit)} | ${num(e.meanDifference, e.unit)} ${e.ci95 ? `[${e.ci95[0].toFixed(1)}, ${e.ci95[1].toFixed(1)}]` : ''} | ${pval(e.signTestP)} |`,
    );
  }
  lines.push('', '## B. The app pipeline on 28-night windows', '');
  const ruleIds = [...new Set(windows.flatMap((w) => Object.keys(w.rules)))].sort();
  for (const d of datasets) {
    const ws = windows.filter((w) => w.dataset === d.label);
    if (ws.length === 0) continue;
    lines.push(
      `### ${d.label} (${ws.length} windows, ${new Set(ws.map((w) => w.participant)).size} people)`,
      '',
    );
    lines.push('| Rule | Suggested | Not needed | Needs data |');
    lines.push('|---|---|---|---|');
    for (const id of ruleIds) {
      const count = (s: string) => ws.filter((w) => w.rules[id] === s).length / ws.length;
      lines.push(
        `| ${id} | ${pct(count('fired'))} | ${pct(count('notNeeded'))} | ${pct(count('needsData'))} |`,
      );
    }
    const safety = (level: string) => ws.filter((w) => w.safety === level).length;
    lines.push(
      '',
      `Safety: clear ${safety('clear')}, see a clinician ${safety('clinician')}, urgent ${safety('urgent')}. Windows with at least one clear personal habit pattern: ${pct(ws.filter((w) => w.patterns > 0).length / ws.length)}. Safety checks raised: ${
        Object.entries(
          ws
            .flatMap((w) => w.safetyChecks)
            .reduce<Record<string, number>>(
              (acc, id) => ({ ...acc, [id]: (acc[id] ?? 0) + 1 }),
              {},
            ),
        )
          .map(([id, n]) => `${id} ${n}`)
          .join(', ') || 'none'
      }. Spread over the last 7 nights (SD), median: bedtime ${median(ws.map((w) => w.bedtimeSdMinutes))} min, wake time ${median(ws.map((w) => w.wakeSdMinutes))} min (r01 fires when either is above ${TRIGGERS.r01.varyMinutes}, per the knowledge graph; bedtime alone would fire in ${pct(ws.filter((w) => w.bedtimeSdMinutes > TRIGGERS.r01.varyMinutes).length / ws.length)}).`,
      '',
    );
  }
  if (traits.length) {
    lines.push('## C. Between people (intake survey vs. their nights)', '');
    lines.push(
      'Spearman correlation across participants (at least 7 nights each); permutation p-value.',
      '',
    );
    lines.push('| Edge | Survey item | Measure | Dataset | People | rho | Expected sign? | p |');
    lines.push('|---|---|---|---|---|---|---|---|');
    for (const t of traits) {
      lines.push(
        `| ${t.edge} | ${t.traitLabel} | ${t.measureLabel} (${t.expected > 0 ? '+' : '−'}) | ${t.dataset} | ${t.n} | ${t.rho === null ? '—' : t.rho.toFixed(2)} | ${t.agrees === null ? '—' : t.agrees ? 'yes' : 'no'} | ${pval(t.p)} |`,
      );
    }
    lines.push('');
  }
  lines.push('## Sources', '');
  for (const d of datasets) lines.push(`- ${d.label}: ${d.citation}`);
  return lines.join('\n');
}

/** Shared datasets; personal files (own-*, e.g. your Apple Health export) only when asked. */
export function loadDatasets(includeOwn = false): Dataset[] {
  if (!existsSync(PROCESSED)) {
    throw new Error(
      'No processed data. Run pipeline/download_datasets.sh and pipeline/build_validation_data.py first.',
    );
  }
  return readdirSync(PROCESSED)
    .filter((f) => f.endsWith('.json') && (includeOwn || !f.startsWith('own-')))
    .map((f) => JSON.parse(readFileSync(new URL(f, PROCESSED), 'utf8')));
}

async function main() {
  const datasets = loadDatasets();
  const edges = datasets.flatMap(testEdges);
  const traits = datasets.flatMap(testTraits);
  const windows = datasets.flatMap(runPipeline);
  await mkdir(OUT, { recursive: true });
  const md = report(datasets, edges, windows, traits);
  await writeFile(new URL('report.md', OUT), md);
  await writeFile(
    new URL('results.json', OUT),
    JSON.stringify({ edges, traits, windows }, null, 1),
  );
  console.log(md);
  console.log(`\nWrote ${OUT.pathname}`);
}

// Only when run directly (semi-synthetic.ts imports the helpers above).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
