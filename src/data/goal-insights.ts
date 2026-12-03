/**
 * Insights for the person's goals: their sleep target's measure night by night, and for each
 * rule, that measure on nights the rule was kept vs. nights it wasn't. Needs a few nights of
 * data first (MIN_NIGHTS); until then the screen asks for more check-ins.
 */

import {
  formatOutcome,
  habitDef,
  habitForNight,
  nightsByDay,
  outcomeDef,
  outcomeForNight,
  outcomeMet,
  type GoalSetting,
  type Goals,
  type HabitId,
  type OutcomeDef,
  type OutcomeId,
  type OutcomeValue,
} from './goals';
import type { NightRecord } from './history';
import { T_CLEAR, welch } from './insights';
import { dayKey, type DayCheckIns } from './journal-store';

/** Nights of data needed before comparing anything. */
export const MIN_NIGHTS = 3;
/** Fewer nights than this on either side and a comparison is marked as early. */
const STEADY_NIGHTS = 4;
/** Nights counted as "lately" for the trend. */
const RECENT_NIGHTS = 3;

/** The measure used when no target is set. */
const DEFAULT_OUTCOME: GoalSetting<OutcomeId> = { id: 'sleepHours' };

export type GoalNight = {
  date: Date;
  day: string;
  value: OutcomeValue | null;
  /** Per rule: kept, not kept, or null when nothing recorded it. */
  habits: Partial<Record<HabitId, boolean | null>>;
};

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN;

/** The last `days` nights, by the morning they ended, oldest first. */
export function goalNights(
  goals: Goals,
  history: NightRecord[],
  log: Record<string, DayCheckIns>,
  days: number,
): GoalNight[] {
  const nights = nightsByDay(history);
  const outcome = goals.outcome ?? DEFAULT_OUTCOME;
  return Array.from({ length: days }, (_, i) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (days - 1 - i));
    return {
      date,
      day: dayKey(date),
      value: outcomeForNight(outcome, date, log, nights),
      habits: Object.fromEntries(
        goals.habits.map((goal) => [goal.id, habitForNight(goal, date, log, nights)]),
      ),
    };
  });
}

// ── Target ─────────────────────────────────────────────────────────────────────

export type OutcomeSummary = {
  goal: GoalSetting<OutcomeId>;
  def: OutcomeDef;
  /** Whether the person chose it, or it is the default measure. */
  chosen: boolean;
  /** Target in the measure's unit; for "more deep sleep", the person's own average. */
  target: number;
  nightsWithData: number;
  reached: number;
  average: number;
  /** Last few nights vs. the nights before them. */
  recent: { mean: number; nights: number; earlierMean: number; change: number } | null;
  /** Since the goals were set vs. before, once there are enough nights since. */
  sinceGoals: {
    since: Date;
    mean: number;
    nights: number;
    beforeMean: number;
    change: number;
  } | null;
  /** Whether a change is an improvement. */
  improved: (change: number) => boolean;
};

export function outcomeSummary(goals: Goals, nights: GoalNight[]): OutcomeSummary {
  const goal = goals.outcome ?? DEFAULT_OUTCOME;
  const def = outcomeDef(goal.id);
  const known = nights.filter((n) => n.value !== null);
  const values = known.map((n) => n.value!.value);
  const average = mean(values);
  const target = def.targetValue(goal.target) ?? average;

  let recent: OutcomeSummary['recent'] = null;
  if (known.length >= RECENT_NIGHTS + MIN_NIGHTS) {
    const last = values.slice(-RECENT_NIGHTS);
    const earlier = values.slice(0, -RECENT_NIGHTS);
    recent = {
      mean: mean(last),
      nights: last.length,
      earlierMean: mean(earlier),
      change: mean(last) - mean(earlier),
    };
  }

  let sinceGoals: OutcomeSummary['sinceGoals'] = null;
  if (goals.since) {
    const since = new Date(goals.since);
    since.setHours(0, 0, 0, 0);
    // Nights ending after the day the goals were set.
    const after = known.filter((n) => n.date > since).map((n) => n.value!.value);
    const before = known.filter((n) => n.date <= since).map((n) => n.value!.value);
    if (after.length >= MIN_NIGHTS && before.length >= MIN_NIGHTS) {
      sinceGoals = {
        since,
        mean: mean(after),
        nights: after.length,
        beforeMean: mean(before),
        change: mean(after) - mean(before),
      };
    }
  }

  return {
    goal,
    def,
    chosen: goals.outcome !== null,
    target,
    nightsWithData: known.length,
    reached: known.filter((n) => outcomeMet(goal, n.value!.value, average)).length,
    average,
    recent,
    sinceGoals,
    improved: (change) => (def.higherIsBetter ? change > 0 : change < 0),
  };
}

/** e.g. "Your last 3 nights averaged 7h 12m, 24m more than the nights before." */
export function trendTakeaway(summary: OutcomeSummary): string | null {
  const { def, recent, sinceGoals } = summary;
  const name = def.metric.toLowerCase();
  if (sinceGoals) {
    const change = changeWords(def, sinceGoals.change);
    return `Since you set your goals: ${name} averaged ${formatOutcome(def, sinceGoals.mean)} over ${sinceGoals.nights} nights, ${compared(change)} before (${formatOutcome(def, sinceGoals.beforeMean)}).`;
  }
  if (recent) {
    const change = changeWords(def, recent.change);
    return `Last ${recent.nights} nights: ${name} averaged ${formatOutcome(def, recent.mean)}, ${compared(change)} the nights before (${formatOutcome(def, recent.earlierMean)}).`;
  }
  return null;
}

/** "24m more than" / "about the same as". */
const compared = (words: string) =>
  words === 'about the same' ? 'about the same as' : `${words} than`;

function changeWords(def: OutcomeDef, change: number) {
  const amount = formatOutcome(def, Math.abs(change));
  if (Math.abs(change) < (def.unit === 'minutes' ? 5 : 0.3)) return 'about the same';
  if (def.unit === 'minutes') return `${amount} ${change > 0 ? 'more' : 'less'}`;
  return `${amount.replace('×', '')} ${change > 0 ? 'more' : 'fewer'} times`;
}

// ── Rules ──────────────────────────────────────────────────────────────────────

/** How a kept rule reads in a sentence: "On nights you …". */
const KEPT_PHRASE: Record<HabitId, (target?: number) => string> = {
  bedtimeBy: () => 'were in bed on time',
  upBy: () => 'got up on time',
  noAlcoholBeforeBed: () => 'had no alcohol before bed',
  exercise: () => 'exercised and finished well before bed',
  shortNaps: () => 'kept naps short',
  caffeineCutoff: () => 'had no caffeine after lunch',
  screenFreeHour: () => 'stayed off screens before bed',
};

export type RuleComparison = {
  goal: GoalSetting<HabitId>;
  /** Nights with both the rule and the measure recorded. */
  logged: number;
  kept: number;
  broken: number;
  keptMean: number;
  brokenMean: number;
  /** keptMean − brokenMean. */
  difference: number;
  /** Too few nights on one side to say much yet. */
  early: boolean;
  state: 'needMore' | 'allKept' | 'allBroken' | 'compare';
  takeaway: string;
};

export function ruleComparisons(
  goals: Goals,
  nights: GoalNight[],
  summary: OutcomeSummary,
): RuleComparison[] {
  const { def } = summary;
  const name = def.metric.toLowerCase();
  return goals.habits.map((goal) => {
    const both = nights.filter((n) => n.value !== null && typeof n.habits[goal.id] === 'boolean');
    const kept = both.filter((n) => n.habits[goal.id]).map((n) => n.value!.value);
    const broken = both.filter((n) => !n.habits[goal.id]).map((n) => n.value!.value);
    const keptMean = mean(kept);
    const brokenMean = mean(broken);
    const difference = keptMean - brokenMean;
    const phrase = KEPT_PHRASE[goal.id](goal.target);
    const state: RuleComparison['state'] =
      both.length < MIN_NIGHTS
        ? 'needMore'
        : broken.length === 0
          ? 'allKept'
          : kept.length === 0
            ? 'allBroken'
            : 'compare';

    let takeaway: string;
    if (state === 'needMore') {
      takeaway = `${both.length} of ${MIN_NIGHTS} nights logged so far. Keep checking in and the comparison will show up here.`;
    } else if (state === 'allKept') {
      takeaway = `You kept this rule on all ${kept.length} nights, with ${formatOutcome(def, keptMean)} of ${name} on average. A night without it will give us something to compare.`;
    } else if (state === 'allBroken') {
      takeaway = `This rule wasn’t kept on any of the ${broken.length} nights logged (${formatOutcome(def, brokenMean)} of ${name} on average). Try it for a few nights to see what changes.`;
    } else {
      const words = changeWords(def, difference);
      const numbers = `(${formatOutcome(def, keptMean)} vs ${formatOutcome(def, brokenMean)})`;
      takeaway =
        words === 'about the same'
          ? def.unit === 'minutes'
            ? `On nights you ${phrase}, your ${name} was about the same as on other nights ${numbers}.`
            : `On nights you ${phrase}, you woke up about as often as on other nights ${numbers}.`
          : def.unit === 'minutes'
            ? `On nights you ${phrase}, you got ${words} ${name} than on other nights ${numbers}.`
            : `On nights you ${phrase}, you woke up ${words} than on other nights ${numbers}.`;
      // Same bar as Insights: a difference inside the person's usual variation may be chance.
      if (words !== 'about the same' && Math.abs(welch(kept, broken)) < T_CLEAR) {
        takeaway +=
          ' That’s still within your usual night-to-night ups and downs, so it may be chance.';
      }
    }

    return {
      goal,
      logged: both.length,
      kept: kept.length,
      broken: broken.length,
      keptMean,
      brokenMean,
      difference,
      early: Math.min(kept.length, broken.length) < STEADY_NIGHTS,
      state,
      takeaway,
    };
  });
}

export const ruleLabel = (goal: GoalSetting<HabitId>) => habitDef(goal.id).label(goal.target);
