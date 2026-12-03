/**
 * Personal goals: one sleep target (what the person wants to improve, measured each night) and
 * up to three rules (habits from the sleep journal they want to keep). Rules are checked against
 * the person's own check-in answers first, then against the data source when a day has no
 * check-in (the demo's logged habits, or the watch's bedtime). Insights then compares the target's
 * measure on nights a rule was kept and nights it wasn't (goal-insights.ts).
 *
 * Each goal lists the recommendations (knowledge graph rule ids) that serve it, so those come
 * first in today's plan. Saved on the device only.
 */

import { useSyncExternalStore } from 'react';

import {
  behaviorsFromCheckIn,
  exercisedWell,
  LATE_EXERCISE_HOURS,
  MIN_EXERCISE_MINUTES,
  SHORT_NAP_MINUTES,
} from './habit-definitions';
import type { Behavior, NightRecord } from './history';
import type { Answer, CheckInKind } from './journal-questions';
import { dayKey, type DayCheckIns } from './journal-store';
import { clockMinutes, formatClock, formatDuration } from './sleep-math';
import { DEMO_GOAL } from './demo';
import { getSource, useSource } from './source';
import { loadJson, saveJson } from './storage';

type Answers = Record<string, Answer>;
type TargetSpec = {
  type: 'clock' | 'hours' | 'count';
  default: number;
  min: number;
  max: number;
  step: number;
};

export function clockLabel(minutes: number) {
  const date = new Date();
  date.setHours(0, ((Math.round(minutes) % 1440) + 1440) % 1440, 0, 0);
  return formatClock(date);
}

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  next.setDate(next.getDate() + days);
  return next;
};

// ── Sleep targets ──────────────────────────────────────────────────────────────

export type OutcomeId = 'sleepHours' | 'deepSleep' | 'fewerWakings';

export type OutcomeDef = {
  id: OutcomeId;
  label: (target?: number) => string;
  /** The measure on its own, e.g. "Total sleep". */
  metric: string;
  unit: 'minutes' | 'count';
  /** Whether more of the measure is better. */
  higherIsBetter: boolean;
  target?: TargetSpec;
  /** Target in the measure's own unit (minutes or count), or null without a fixed target. */
  targetValue: (target?: number) => number | null;
  /** The measure for one night: watch first, the morning check-in when there is no watch night. */
  value: (night: NightRecord | undefined, morning: Answers | undefined) => OutcomeValue | null;
  recommendations: string[];
};

export type OutcomeValue = { value: number; from: 'watch' | 'journal' };

const fromJournal = (value: number | undefined): OutcomeValue | null =>
  value === undefined ? null : { value, from: 'journal' };

export const OUTCOMES: OutcomeDef[] = [
  {
    id: 'sleepHours',
    label: (t = 7) => `Sleep ${t} hours or more`,
    metric: 'Total sleep',
    unit: 'minutes',
    higherIsBetter: true,
    target: { type: 'hours', default: 7, min: 5, max: 10, step: 0.5 },
    targetValue: (t = 7) => t * 60,
    value: (night, morning) =>
      night
        ? { value: night.watch.asleepMinutes, from: 'watch' }
        : fromJournal(
            (morning?.totalSleep as Record<string, number> | undefined)?.hours !== undefined
              ? (morning!.totalSleep as Record<string, number>).hours * 60
              : undefined,
          ),
    recommendations: ['r01', 'r05', 'r09', 'r12', 'r17'],
  },
  {
    id: 'deepSleep',
    label: () => 'More deep sleep',
    metric: 'Deep sleep',
    unit: 'minutes',
    higherIsBetter: true,
    targetValue: () => null,
    value: (night) => (night ? { value: night.watch.deepMinutes, from: 'watch' } : null),
    recommendations: ['r06', 'r12', 'r13', 'r09'],
  },
  {
    id: 'fewerWakings',
    label: (t = 2) => `Wake up at most ${t} ${t === 1 ? 'time' : 'times'} a night`,
    metric: 'Times awake',
    unit: 'count',
    higherIsBetter: false,
    target: { type: 'count', default: 2, min: 0, max: 6, step: 1 },
    targetValue: (t = 2) => t,
    value: (night, morning) =>
      night
        ? { value: night.watch.wakings, from: 'watch' }
        : fromJournal((morning?.nightWaking as Record<string, number> | undefined)?.times),
    recommendations: ['r07', 'r11', 'r06', 'r16', 'r13'],
  },
];

/** Formats a value of a target's measure, e.g. "7h 5m" or "2.5×". */
export function formatOutcome(def: OutcomeDef, value: number, signed = false) {
  const sign = signed ? (value > 0 ? '+' : value < 0 ? '−' : '') : '';
  if (def.unit === 'minutes') return `${sign}${formatDuration(Math.round(Math.abs(value)))}`;
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  return `${sign}${rounded}×`;
}

// ── Rules (habits) ─────────────────────────────────────────────────────────────

export type HabitId =
  | 'bedtimeBy'
  | 'upBy'
  | 'noAlcoholBeforeBed'
  | 'exercise'
  | 'shortNaps'
  | 'caffeineCutoff'
  | 'screenFreeHour';

export type HabitDef = {
  id: HabitId;
  /** Which check-in answers it. Evening rules are about that day; morning ones about last night. */
  kind: CheckInKind;
  /** Journal question it is checked against. */
  question: string;
  label: (target?: number) => string;
  /** Short name for charts, e.g. "Alcohol". */
  short: string;
  /** clock = minutes from midnight (negative = evening before). */
  target?: TargetSpec;
  /** true / false, or null when that check-in didn't answer it. */
  met: (answers: Answers, completedAt: Date, target?: number) => boolean | null;
  /** Fallback when there's no check-in: the night's recorded habits or the watch. */
  fromNight: (night: NightRecord, target?: number) => boolean | null;
  recommendations: string[];
};

const picked = (answers: Answers, id: string) =>
  Array.isArray(answers[id]) ? (answers[id] as string[]) : null;

/** Minutes from midnight of the check-in day (negative = the evening before). */
function minutesOf(date: Answer | undefined, completedAt: Date) {
  if (!(date instanceof Date)) return null;
  const midnight = new Date(completedAt);
  midnight.setHours(0, 0, 0, 0);
  return Math.round((date.getTime() - midnight.getTime()) / 60_000);
}

/** A habit the data source logged for the night, when it may be linked to that night's sleep. */
function logged(night: NightRecord, behavior: Behavior, kept: (value: boolean) => boolean) {
  const value = night.behaviors?.[behavior];
  if (value === undefined || !getSource().comparable('sleep', 'behaviors')) return null;
  return kept(value);
}

export const HABITS: HabitDef[] = [
  {
    id: 'bedtimeBy',
    kind: 'morning',
    question: 'bedtime',
    short: 'Bedtime',
    label: (t = -60) => `In bed by ${clockLabel(t)}`,
    target: { type: 'clock', default: -60, min: -240, max: 120, step: 15 },
    met: (a, at, t = -60) => {
      const m = minutesOf(a.bedtime, at);
      return m === null ? null : m <= t;
    },
    fromNight: (n, t = -60) => clockMinutes(n.watch.bedtime, n.date) <= t,
    recommendations: ['r01', 'r04', 'r02', 'r10'],
  },
  {
    id: 'upBy',
    kind: 'morning',
    question: 'outOfBed',
    short: 'Wake time',
    label: (t = 420) => `Up by ${clockLabel(t)}`,
    target: { type: 'clock', default: 420, min: 240, max: 660, step: 15 },
    met: (a, at, t = 420) => {
      const m = minutesOf(a.outOfBed, at);
      return m === null ? null : m <= t;
    },
    fromNight: (n, t = 420) => clockMinutes(n.watch.outOfBed, n.date) <= t,
    recommendations: ['r01', 'r04'],
  },
  {
    id: 'noAlcoholBeforeBed',
    kind: 'evening',
    question: 'beforeBed',
    short: 'No alcohol',
    label: () => `No alcohol in the ${LATE_EXERCISE_HOURS} hours before bed`,
    met: (a) => {
      const b = behaviorsFromCheckIn(a);
      return b.alcohol === undefined ? null : !b.alcohol;
    },
    fromNight: (n) => logged(n, 'alcohol', (had) => !had),
    recommendations: ['r06'],
  },
  {
    // Same definition as r12 and the watch (habit-definitions.ts): exercise, but not hard
    // exercise in the last 3 hours before bed.
    id: 'exercise',
    kind: 'evening',
    question: 'exercise',
    short: 'Exercise',
    label: () =>
      `Exercise ${MIN_EXERCISE_MINUTES}+ min, finished ${LATE_EXERCISE_HOURS}+ h before bed`,
    met: (a) => exercisedWell(behaviorsFromCheckIn(a)),
    fromNight: (n) =>
      n.behaviors?.exercise === undefined || !getSource().comparable('sleep', 'behaviors')
        ? null
        : exercisedWell(n.behaviors),
    recommendations: ['r12'],
  },
  {
    id: 'shortNaps',
    kind: 'evening',
    question: 'nap',
    short: 'Short naps',
    label: () => `No naps longer than ${SHORT_NAP_MINUTES} minutes`,
    met: (a) => {
      const minutes = (a.nap as Record<string, number> | undefined)?.minutes;
      return minutes === undefined ? null : minutes <= SHORT_NAP_MINUTES;
    },
    // The demo only records whether there was a nap, not how long.
    fromNight: (n) => logged(n, 'nap', (napped) => !napped),
    recommendations: ['r05'],
  },
  {
    id: 'caffeineCutoff',
    kind: 'evening',
    question: 'caffeineTiming',
    short: 'Caffeine cutoff',
    label: () => 'No caffeine after lunch',
    met: (a) => {
      if (!picked(a, 'caffeineTiming')) return null;
      return !behaviorsFromCheckIn(a).lateCaffeine;
    },
    fromNight: (n) => logged(n, 'lateCaffeine', (late) => !late),
    recommendations: ['r09', 'r17'],
  },
  {
    id: 'screenFreeHour',
    kind: 'evening',
    question: 'routine',
    short: 'No screens',
    label: () => 'No screens in the last hour',
    met: (a) => {
      const b = behaviorsFromCheckIn(a);
      return b.screens === undefined ? null : !b.screens;
    },
    fromNight: (n) => logged(n, 'screens', (used) => !used),
    recommendations: ['r10', 'r02', 'r16'],
  },
];

// ── Chosen goals ───────────────────────────────────────────────────────────────

export type GoalSetting<Id extends string = OutcomeId | HabitId> = { id: Id; target?: number };

export type Goals = {
  outcome: GoalSetting<OutcomeId> | null;
  habits: GoalSetting<HabitId>[];
  /** When the goals were last changed (ISO), to compare before and after. */
  since: string | null;
};

export const MAX_HABITS = 3;

export const outcomeDef = (id: OutcomeId) => OUTCOMES.find((g) => g.id === id)!;
export const habitDef = (id: HabitId) => HABITS.find((g) => g.id === id)!;
export const outcomeLabel = (goal: GoalSetting<OutcomeId>) =>
  outcomeDef(goal.id).label(goal.target);
export const habitLabel = (goal: GoalSetting<HabitId>) => habitDef(goal.id).label(goal.target);

export const hasGoals = (goals: Goals) => goals.outcome !== null || goals.habits.length > 0;

/** Recommendations that serve any of the goals, for putting them first. */
export const goalRecommendations = (goals: Goals) => [
  ...new Set([
    ...(goals.outcome ? outcomeDef(goals.outcome.id).recommendations : []),
    ...goals.habits.flatMap((g) => habitDef(g.id).recommendations),
  ]),
];

// ── Daily status ───────────────────────────────────────────────────────────────

export type DayStatus = 'met' | 'missed' | 'none';
const statusOf = (met: boolean | null | undefined): DayStatus =>
  met === null || met === undefined ? 'none' : met ? 'met' : 'missed';

/** Nights by the day they ended on. */
export const nightsByDay = (history: NightRecord[]) =>
  new Map(history.map((night) => [dayKey(night.date), night]));

/**
 * Was a rule kept on calendar day `day`? Evening rules are about that day's habits (so they
 * show up in the night that ends the next morning); morning rules about the night ending that
 * morning. The person's check-in wins; without one, the source's record of that night.
 */
export function habitOnDay(
  goal: GoalSetting<HabitId>,
  day: Date,
  log: Record<string, DayCheckIns>,
  nights: Map<string, NightRecord>,
): boolean | null {
  const def = habitDef(goal.id);
  const record = log[dayKey(day)]?.[def.kind];
  if (record) {
    const met = def.met(record.answers, record.completedAt, goal.target);
    if (met !== null) return met;
  }
  const night = nights.get(dayKey(def.kind === 'evening' ? addDays(day, 1) : day));
  return night ? def.fromNight(night, goal.target) : null;
}

/** The rule as it applies to the night ending on `wakeDay`. */
export const habitForNight = (
  goal: GoalSetting<HabitId>,
  wakeDay: Date,
  log: Record<string, DayCheckIns>,
  nights: Map<string, NightRecord>,
) =>
  habitOnDay(
    goal,
    habitDef(goal.id).kind === 'evening' ? addDays(wakeDay, -1) : wakeDay,
    log,
    nights,
  );

/** The target's measure for the night ending on `wakeDay`. */
export function outcomeForNight(
  goal: GoalSetting<OutcomeId>,
  wakeDay: Date,
  log: Record<string, DayCheckIns>,
  nights: Map<string, NightRecord>,
) {
  const key = dayKey(wakeDay);
  return outcomeDef(goal.id).value(nights.get(key), log[key]?.morning?.answers);
}

/** Did the night reach the target? For a target without a number, at or above the person's average. */
export function outcomeMet(goal: GoalSetting<OutcomeId>, value: number, average: number) {
  const def = outcomeDef(goal.id);
  const target = def.targetValue(goal.target) ?? average;
  return def.higherIsBetter ? value >= target : value <= target;
}

export type GoalDay = { day: string; date: Date; status: DayStatus };
export type GoalProgress = {
  key: string;
  type: 'outcome' | 'habit';
  label: string;
  days: GoalDay[];
  met: number;
  answered: number;
  recommendations: string[];
};

const lastDays = (days: number) =>
  Array.from({ length: days }, (_, i) => addDays(new Date(), -(days - 1 - i)));

function summarize(
  key: string,
  type: GoalProgress['type'],
  label: string,
  recommendations: string[],
  days: GoalDay[],
): GoalProgress {
  return {
    key,
    type,
    label,
    days,
    met: days.filter((d) => d.status === 'met').length,
    answered: days.filter((d) => d.status !== 'none').length,
    recommendations,
  };
}

/** The last `days` days of each goal, oldest first: target first, then the rules. */
export function goalsProgress(
  goals: Goals,
  history: NightRecord[],
  log: Record<string, DayCheckIns>,
  days = 7,
): GoalProgress[] {
  const nights = nightsByDay(history);
  const dates = lastDays(days);
  const list: GoalProgress[] = [];

  if (goals.outcome) {
    const goal = goals.outcome;
    const values = dates.map((date) => outcomeForNight(goal, date, log, nights));
    const known = history.map((n) => outcomeForNight(goal, n.date, log, nights)?.value);
    const numbers = known.filter((v): v is number => v !== undefined);
    const average = numbers.reduce((a, b) => a + b, 0) / Math.max(1, numbers.length);
    list.push(
      summarize(
        goal.id,
        'outcome',
        outcomeLabel(goal),
        outcomeDef(goal.id).recommendations,
        dates.map((date, i) => ({
          day: dayKey(date),
          date,
          status: statusOf(values[i] ? outcomeMet(goal, values[i]!.value, average) : null),
        })),
      ),
    );
  }

  for (const goal of goals.habits) {
    list.push(
      summarize(
        goal.id,
        'habit',
        habitLabel(goal),
        habitDef(goal.id).recommendations,
        dates.map((date) => ({
          day: dayKey(date),
          date,
          status: statusOf(habitOnDay(goal, date, log, nights)),
        })),
      ),
    );
  }
  return list;
}

/** Rules a check-in just answered, with whether each was kept. */
export function rulesMetBy(goals: Goals, kind: CheckInKind, answers: Answers, at: Date) {
  return goals.habits.flatMap((goal) => {
    const def = habitDef(goal.id);
    const met = def.kind === kind ? def.met(answers, at, goal.target) : null;
    return met === null ? [] : [{ label: def.label(goal.target), met }];
  });
}

// ── Store ──────────────────────────────────────────────────────────────────────

const KEY = 'goals';
const EMPTY: Goals = { outcome: null, habits: [], since: null };
let goals: Goals = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const isOutcome = (id: string): id is OutcomeId => OUTCOMES.some((d) => d.id === id);
const isHabit = (id: string): id is HabitId => HABITS.some((d) => d.id === id);

/** Accepts the saved object, or the earlier format (one list of goals). */
function normalize(saved: unknown): Goals {
  if (Array.isArray(saved)) {
    const list = saved as GoalSetting<string>[];
    const outcome = list.find((g) => isOutcome(g.id)) as GoalSetting<OutcomeId> | undefined;
    return {
      outcome: outcome ?? null,
      habits: list.filter((g) => isHabit(g.id)).slice(0, MAX_HABITS) as GoalSetting<HabitId>[],
      since: null,
    };
  }
  if (saved && typeof saved === 'object') {
    const value = saved as Partial<Goals>;
    return {
      outcome: value.outcome && isOutcome(value.outcome.id) ? value.outcome : null,
      habits: (value.habits ?? []).filter((g) => isHabit(g.id)).slice(0, MAX_HABITS),
      since: typeof value.since === 'string' ? value.since : null,
    };
  }
  return EMPTY;
}

export async function loadGoals() {
  goals = normalize(await loadJson<unknown>(KEY));
  loaded = true;
  notify();
}

export async function saveGoals(next: Omit<Goals, 'since'>) {
  goals = {
    outcome: next.outcome,
    habits: next.habits.slice(0, MAX_HABITS),
    since: new Date().toISOString(),
  };
  loaded = true;
  notify();
  await saveJson(KEY, goals);
}

const getGoals = () => goals;
const isLoaded = () => loaded;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The chosen goals (empty before any are set). */
export function useGoals() {
  return useSyncExternalStore(subscribe, getGoals, getGoals);
}

/**
 * Goals to analyse and coach on. On the demo person: the goals you set, or theirs if you haven't,
 * always dated from when the demo person set them (two weeks into their data), so the change
 * since then shows straight away. `demo` is true when the demo person's own goals are used.
 */
export function useActiveGoals(): { goals: Goals; demo: boolean } {
  const saved = useGoals();
  const source = useSource();
  if (source.kind !== 'demo' || !DEMO_GOAL) return { goals: saved, demo: false };
  if (hasGoals(saved)) return { goals: { ...saved, since: DEMO_GOAL.since }, demo: false };
  return { goals: DEMO_GOAL as Goals, demo: true };
}

export function useGoalsLoaded() {
  return useSyncExternalStore(subscribe, isLoaded, isLoaded);
}
