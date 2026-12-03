import type { SymbolViewProps } from 'expo-symbols';

import { TOLERANCE } from './alignment';
import { LATE_EXERCISE_HOURS, MIN_EXERCISE_MINUTES } from './habit-definitions';
import { getSource } from './source';
import type { DataField } from './types';
import type { Behavior, NightRecord, SelfReport, WatchNight } from './history';
import { minutesBetween } from './sleep-math';

// ── Self-report vs. watch ──────────────────────────────────────────────────────

export type AlignmentMetric = {
  id: string;
  label: string;
  unit: 'minutes' | 'count';
  /** Nights that have both a self-report and a watch value. */
  nights: number;
  /** Mean of (self − watch). Positive = the user reports later / more. */
  meanGap: number;
  agreeing: number;
};

const ALIGNMENT_METRICS: {
  id: string;
  label: string;
  unit: AlignmentMetric['unit'];
  tolerance: number;
  /** null when the self-report doesn't include this measure. */
  gap: (self: SelfReport, watch: WatchNight) => number | null;
}[] = [
  {
    id: 'totalSleep',
    label: 'Total sleep',
    unit: 'minutes',
    tolerance: TOLERANCE.totalSleepMinutes,
    gap: (s, w) =>
      s.totalSleepMinutes === undefined ? null : s.totalSleepMinutes - w.asleepMinutes,
  },
  {
    id: 'bedtime',
    label: 'Bedtime',
    unit: 'minutes',
    tolerance: TOLERANCE.clockMinutes,
    gap: (s, w) => (s.bedtime ? minutesBetween(w.bedtime, s.bedtime) : null),
  },
  {
    id: 'outOfBed',
    label: 'Out of bed',
    unit: 'minutes',
    tolerance: TOLERANCE.clockMinutes,
    gap: (s, w) => (s.outOfBed ? minutesBetween(w.outOfBed, s.outOfBed) : null),
  },
  {
    id: 'wakings',
    label: 'Times awake',
    unit: 'count',
    tolerance: TOLERANCE.wakings,
    gap: (s, w) => (s.wakings === undefined ? null : s.wakings - w.wakings),
  },
  {
    id: 'awakeMinutes',
    label: 'Time awake',
    unit: 'minutes',
    tolerance: TOLERANCE.awakeMinutes,
    gap: (s, w) => (s.awakeMinutes === undefined ? null : s.awakeMinutes - w.awakeMinutes),
  },
];

export function alignmentSummary(nights: NightRecord[]): AlignmentMetric[] {
  const paired = nights.filter((night) => night.self !== null);
  return ALIGNMENT_METRICS.map((metric) => {
    const gaps = paired
      .map((night) => metric.gap(night.self as SelfReport, night.watch))
      .filter((gap): gap is number => gap !== null);
    return {
      id: metric.id,
      label: metric.label,
      unit: metric.unit,
      nights: gaps.length,
      meanGap: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0,
      agreeing: gaps.filter((gap) => Math.abs(gap) <= metric.tolerance).length,
    };
  });
}

// ── Behavior × sleep ───────────────────────────────────────────────────────────

export const BEHAVIORS: Record<
  Behavior,
  { label: string; detail: string; icon: SymbolViewProps['name'] }
> = {
  alcohol: {
    label: 'Alcohol near bedtime',
    detail: 'within 2–3 h of bed',
    icon: { ios: 'wineglass.fill', android: 'wine_bar', web: 'wine_bar' },
  },
  lateCaffeine: {
    label: 'Afternoon caffeine',
    detail: 'afternoon or evening',
    icon: { ios: 'cup.and.saucer.fill', android: 'coffee', web: 'coffee' },
  },
  exercise: {
    label: 'Exercise',
    detail: `${MIN_EXERCISE_MINUTES}+ minutes that day`,
    icon: { ios: 'figure.run', android: 'directions_run', web: 'directions_run' },
  },
  lateExercise: {
    label: 'Hard exercise near bedtime',
    detail: `ended within ${LATE_EXERCISE_HOURS} h of bed`,
    icon: { ios: 'figure.run.circle', android: 'sprint', web: 'sprint' },
  },
  screens: {
    label: 'Screens before bed',
    detail: 'phone or TV in the last hour',
    icon: { ios: 'iphone', android: 'smartphone', web: 'smartphone' },
  },
  nap: {
    label: 'Daytime nap',
    detail: 'any nap that day',
    icon: { ios: 'powersleep', android: 'airline_seat_flat', web: 'airline_seat_flat' },
  },
};

export type OutcomeId = 'asleep' | 'deep' | 'restingHr' | 'hrv';

/**
 * Watch outcomes compared across behaviors. `field` says which dataset the value comes
 * from; an outcome is only compared with habits logged by the same person.
 */
export const OUTCOMES: Record<
  OutcomeId,
  { label: string; unit: string; field: DataField; pick: (w: WatchNight) => number }
> = {
  asleep: { label: 'Total sleep', unit: 'min', field: 'sleep', pick: (w) => w.asleepMinutes },
  deep: { label: 'Deep sleep', unit: 'min', field: 'sleep', pick: (w) => w.deepMinutes },
  restingHr: {
    label: 'Resting heart rate',
    unit: 'bpm',
    field: 'restingHr',
    pick: (w) => w.restingHr,
  },
  hrv: { label: 'HRV', unit: 'ms', field: 'hrvMs', pick: (w) => w.hrvMs },
};

export type OutcomeComparison = {
  outcome: OutcomeId;
  withMean: number;
  withoutMean: number;
  /** withMean − withoutMean. */
  difference: number;
  /** difference relative to the "without" mean, for ranking. */
  relative: number;
  /** Welch t statistic: the difference in units of the person's own night-to-night variation. */
  t: number;
  /** Big enough to matter (MIN_EFFECT) and beyond normal variation (T_CLEAR). */
  clear: boolean;
};

export type BehaviorPattern = {
  behavior: Behavior;
  nightsWith: number;
  nightsWithout: number;
  /** Too few nights on one side to say much yet. */
  early: boolean;
  outcomes: OutcomeComparison[];
};

/** Fewer nights than this on either side and the pattern is flagged as early. */
const MIN_NIGHTS = 4;

/** Below this relative difference on every outcome, a habit shows no clear pattern. */
export const MIN_EFFECT = 0.03;

/**
 * A difference must also stand out from the person's own night-to-night variation: |t| at least
 * this. With a 3% bar alone, random habits looked like clear patterns for over 90% of people in
 * the semi-synthetic validation (eval/semi-synthetic.ts), which calibrates this value.
 */
export const T_CLEAR = 2.5;

/** Fewest nights on each side before a difference can count as clear. */
const MIN_CLEAR_NIGHTS = 3;

/** Largest relative difference across outcomes, used to rank patterns. */
export function patternStrength(pattern: BehaviorPattern) {
  return Math.max(0, ...pattern.outcomes.map((o) => Math.abs(o.relative)));
}

/** Whether Insights shows the habit as a clear pattern. */
export const isClearPattern = (pattern: BehaviorPattern) => pattern.outcomes.some((o) => o.clear);

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const variance = (values: number[]) => {
  const m = mean(values);
  return values.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, values.length - 1);
};

/** Welch t for two groups of nights (0 when either side has fewer than two). */
export function welch(a: number[], b: number[]) {
  if (a.length < 2 || b.length < 2) return 0;
  const se = Math.sqrt(variance(a) / a.length + variance(b) / b.length);
  return se > 0 ? (mean(a) - mean(b)) / se : 0;
}

export function behaviorPatterns(nights: NightRecord[]): BehaviorPattern[] {
  const comparable = (Object.keys(OUTCOMES) as OutcomeId[]).filter((outcome) =>
    getSource().comparable(OUTCOMES[outcome].field, 'behaviors'),
  );

  const patterns = (Object.keys(BEHAVIORS) as Behavior[]).flatMap((behavior) => {
    // Only nights where this habit was actually asked about count, on either side.
    const logged = nights.filter((night) => night.behaviors?.[behavior] !== undefined);
    const withB = logged.filter((night) => night.behaviors?.[behavior]);
    const withoutB = logged.filter((night) => !night.behaviors?.[behavior]);
    // A comparison needs at least one night on each side.
    if (withB.length === 0 || withoutB.length === 0) return [];

    const outcomes = comparable.flatMap((outcome) => {
      const pick = OUTCOMES[outcome].pick;
      // Nights missing this measure are left out of it, not counted as zero.
      const withValues = withB.map((night) => pick(night.watch)).filter(Number.isFinite);
      const withoutValues = withoutB.map((night) => pick(night.watch)).filter(Number.isFinite);
      if (withValues.length === 0 || withoutValues.length === 0) return [];
      const withMean = mean(withValues);
      const withoutMean = mean(withoutValues);
      // A measure the device doesn't record (e.g. deep sleep without sleep stages) reads 0.
      if (withoutMean === 0) return [];
      const relative = (withMean - withoutMean) / withoutMean;
      const t = welch(withValues, withoutValues);
      return [
        {
          outcome,
          withMean,
          withoutMean,
          difference: withMean - withoutMean,
          relative,
          t,
          clear:
            Math.abs(relative) >= MIN_EFFECT &&
            Math.abs(t) >= T_CLEAR &&
            Math.min(withValues.length, withoutValues.length) >= MIN_CLEAR_NIGHTS,
        },
      ];
    });

    return [
      {
        behavior,
        nightsWith: withB.length,
        nightsWithout: withoutB.length,
        early: Math.min(withB.length, withoutB.length) < MIN_NIGHTS,
        outcomes,
      },
    ];
  });

  return patterns.sort((a, b) => patternStrength(b) - patternStrength(a));
}

// ── Plain-language takeaways ───────────────────────────────────────────────────

/** One sentence summarizing which way the user's total-sleep estimates lean. */
export function alignmentTakeaway(nights: NightRecord[]): string {
  const gaps = nights
    .filter((n) => n.self?.totalSleepMinutes !== undefined)
    .map((n) => (n.self?.totalSleepMinutes as number) - n.watch.asleepMinutes);
  if (gaps.length === 0)
    return 'Complete a few morning check-ins to compare your own sense of sleep with the watch.';

  const tol = TOLERANCE.totalSleepMinutes;
  const over = gaps.filter((g) => g > tol);
  const under = gaps.filter((g) => g < -tol);
  const avg = (values: number[]) =>
    Math.round(values.reduce((a, b) => a + Math.abs(b), 0) / values.length);

  if (over.length > gaps.length / 2) {
    return `On ${over.length} of ${gaps.length} nights you felt you slept more than your watch measured, by about ${avg(over)} minutes. That’s common: brief wakings are easy to forget, and watches count quiet wakefulness as awake.`;
  }
  if (under.length > gaps.length / 2) {
    return `On ${under.length} of ${gaps.length} nights you felt you slept less than your watch measured, by about ${avg(under)} minutes. Sleep can feel shorter when it isn’t refreshing, and this gap is something your coach can help with.`;
  }
  return `Your own sense of how long you slept usually matches your watch: ${gaps.length - over.length - under.length} of ${gaps.length} nights were within ${tol} minutes.`;
}

const OUTCOME_WORDS: Record<OutcomeId, { up: string; down: string }> = {
  asleep: { up: 'longer', down: 'shorter' },
  deep: { up: 'longer', down: 'shorter' },
  restingHr: { up: 'higher', down: 'lower' },
  hrv: { up: 'higher', down: 'lower' },
};

/** e.g. "After alcohol near bedtime, your deep sleep was 19 min shorter and HRV 10 ms lower than on other nights." */
export function patternTakeaway(pattern: BehaviorPattern): string {
  const label =
    pattern.behavior === 'nap' ? 'a daytime nap' : BEHAVIORS[pattern.behavior].label.toLowerCase();
  const clear = pattern.outcomes.filter((o) => o.clear);
  // Big enough to notice but within the person's usual ups and downs: show it, say so.
  const possible = pattern.outcomes.filter((o) => !o.clear && Math.abs(o.relative) >= MIN_EFFECT);
  if (clear.length === 0 && possible.length === 0) {
    return `Nights after ${label} looked about the same as other nights.`;
  }
  const notable = clear.length > 0 ? clear : possible.slice(0, 2);

  const parts = notable.map((o) => {
    const { label: name, unit } = OUTCOMES[o.outcome];
    const amount = Math.abs(Math.round(o.difference));
    const word = o.difference > 0 ? OUTCOME_WORDS[o.outcome].up : OUTCOME_WORDS[o.outcome].down;
    return `${name === 'HRV' ? 'HRV' : name.toLowerCase()} was ${amount} ${unit} ${word}`;
  });
  const joined =
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  if (clear.length === 0) {
    return `After ${label}, your ${joined} than on other nights, but that’s within your usual night-to-night ups and downs, so it may be chance. Keep logging to see if it holds.`;
  }
  return `After ${label}, your ${joined} than on other nights.`;
}
