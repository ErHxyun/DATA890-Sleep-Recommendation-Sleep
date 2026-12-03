/**
 * Recommendation selector, the step between the rule engine and the screen.
 *
 * 1. The rules in recommend.ts decide which clinician-reviewed recommendations apply (the
 *    candidates). Nothing outside that set can ever be shown.
 * 2. `buildSelectorInput` packs the candidates with the evidence behind them: the user's own
 *    numbers, the knowledge-graph path from the habit to sleep, the tip steps, and feedback.
 * 3. A model (server/ in this repo) picks today's focus, orders the rest, and picks a tip step.
 * 4. `applySelection` checks the answer against the candidates. Anything invalid falls back to
 *    the fixed rule order, so the app works the same with no selector at all.
 *
 * The input holds derived numbers only (no raw sensor data, names or free-text notes).
 */

import { bedtimeGoal } from './goal';
import type { NightRecord, Behavior } from './history';
import { behaviorPatterns, OUTCOMES } from './insights';
import kg from './kg.json';
import type { CheckInAnswers, RuleEvaluation } from './recommend';
import { rankRecommendations } from './recommend';
import { clockMinutes } from './sleep-math';
import { tipsForRecommendation, tipText } from './tips';
import type { Profile } from './profile';
import type { Recommendation } from './types';

export const SELECTOR_VERSION = 1;

export type SelectorCandidate = {
  id: string;
  title: string;
  action: string;
  /** Why the rule fired, in the user's own numbers. */
  why: string;
  sources: string[];
  /**
   * Knowledge-graph paths from the habit to sleep, most informative first, e.g.
   * "Caffeine (decreases) → Adenosine (increases) → Sleep drive (increases) → Sleep".
   */
  mechanisms: string[];
  /** Nights with vs without the habit, from the user's own data. Null when not comparable. */
  personalPattern: {
    nightsWith: number;
    nightsWithout: number;
    tooFewNights: boolean;
    differences: {
      outcome: string;
      difference: number;
      unit: string;
      /** False when the difference is within the person's usual night-to-night variation. */
      beyondUsualVariation: boolean;
    }[];
  } | null;
  /** The clinical tip ladder for this recommendation, mildest first. Empty when it has none. */
  steps: string[];
  /** The user's thumbs up / down on this recommendation, if any. */
  feedback: 'up' | 'down' | null;
  /** The person's goals this recommendation helps with (empty if none). */
  servesGoals: string[];
};

export type SelectorInput = {
  version: typeof SELECTOR_VERSION;
  context: {
    nightsTracked: number;
    lastWeek: {
      averageSleepMinutes: number;
      averageDeepMinutes: number;
      bedtimeSpreadMinutes: number;
    };
    goal: { title: string; nightsOnTarget: number; ofNights: number };
    todaysCheckIns: Record<string, string>;
    /** Individual factors from the profile (never the name); null before sign-up. */
    profile: Pick<Profile, 'chronotype' | 'schedule'> | null;
    /** Goals the person chose from the sleep journal, with days met out of days checked in. */
    userGoals: { goal: string; metDays: number; checkInDays: number }[];
  };
  candidates: SelectorCandidate[];
  /** The fixed rule order, best first: the baseline and the fallback. */
  ruleOrder: string[];
};

export type SelectorOutput = {
  focusId: string;
  ranking: string[];
  steps: { id: string; step: number }[];
  explanation: string;
  auditNote: string;
};

export type RecommendationPlan = {
  focus: Recommendation;
  others: Recommendation[];
  source: 'rules' | 'selector';
  /** Plain-language reason for today's focus, from the selector. */
  explanation?: string;
  /** Why the selector's answer was not used, when it wasn't. */
  problems?: string[];
};

// ── Input ──────────────────────────────────────────────────────────────────────

/** Which logged habit each rule is about, for the with / without comparison. */
const RULE_BEHAVIOR: Partial<Record<string, Behavior>> = {
  r06: 'alcohol',
  r09: 'lateCaffeine',
  r17: 'lateCaffeine',
  r12: 'exercise',
  r10: 'screens',
  r05: 'nap',
};

/** Check-in answers that help judge priority. Free-text answers are never sent. */
const CONTEXT_ANSWERS = ['fellAsleep', 'wokeFeeling', 'stress', 'mood', 'dozeOff'];

const label = (id: string) => kg.nodes.find((n) => n.id === id)?.label ?? id;

const MAX_PATH_EDGES = 4;
const MAX_PATHS = 3;

/**
 * Knowledge-graph paths from the rule's target nodes to sleep (up to 4 links, no cycles).
 * Most habits also link straight to sleep, so paths through mechanisms come first: they say
 * why the habit matters, which helps when weighing one suggestion against another.
 */
export function mechanismPaths(ruleId: string): string[] {
  const targets = kg.recommendations.find((r) => r.id === ruleId)?.targetNodes ?? [];
  const causal = kg.edges.filter(
    (e) => e.relation !== 'measured_by' && e.relation !== 'visualized_by',
  );
  const found: string[][] = [];
  const walk = (node: string, path: string[], seen: Set<string>) => {
    if (node === 'sleep') {
      found.push([...path, label(node)]);
      return;
    }
    if (path.length >= MAX_PATH_EDGES) return;
    for (const edge of causal.filter((e) => e.source === node && !seen.has(e.target))) {
      walk(
        edge.target,
        [...path, `${label(node)} (${edge.relation})`],
        new Set([...seen, edge.target]),
      );
    }
  };
  for (const target of targets) walk(target, [], new Set([target]));
  return found
    .sort((a, b) => b.length - a.length)
    .map((path) => path.join(' → '))
    .filter((path, i, all) => all.indexOf(path) === i)
    .slice(0, MAX_PATHS);
}

/** The first stepped tip list for a recommendation, as the card shows it. */
function ladderFor(recommendation: Recommendation) {
  const set = tipsForRecommendation(recommendation.id, recommendation.tipAspect);
  return set.groups.find((g) => g.stepped) ?? null;
}

const stepsFor = (recommendation: Recommendation) => ladderFor(recommendation)?.tips ?? [];

function personalPattern(ruleId: string, nights: NightRecord[]) {
  const behavior = RULE_BEHAVIOR[ruleId];
  const pattern = behavior && behaviorPatterns(nights).find((p) => p.behavior === behavior);
  if (!pattern) return null;
  return {
    nightsWith: pattern.nightsWith,
    nightsWithout: pattern.nightsWithout,
    tooFewNights: pattern.early,
    differences: pattern.outcomes.map((o) => ({
      outcome: OUTCOMES[o.outcome].label,
      difference: Math.round(o.difference * 10) / 10,
      unit: OUTCOMES[o.outcome].unit,
      beyondUsualVariation: o.clear,
    })),
  };
}

const average = (values: number[]) =>
  Math.round(values.reduce((a, b) => a + b, 0) / Math.max(values.length, 1));

function spread(values: number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.round(Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length));
}

/** A goal the person chose, with its progress over the last week (goals.ts). */
export type UserGoalContext = {
  label: string;
  metDays: number;
  answeredDays: number;
  recommendations: string[];
};

/** Coach-level recommendations that fired, goal-related first, then the fixed rule order. */
export function candidatesOf(evaluations: RuleEvaluation[], goalRules: string[] = []) {
  const { focus, others } = rankRecommendations(evaluations, goalRules);
  return focus.id === 'none' ? [] : [focus, ...others];
}

export function buildSelectorInput(
  evaluations: RuleEvaluation[],
  nights: NightRecord[],
  answers: CheckInAnswers,
  feedback: Record<string, 'up' | 'down'>,
  profile: Profile | null = null,
  userGoals: UserGoalContext[] = [],
): SelectorInput {
  const goalRules = [...new Set(userGoals.flatMap((g) => g.recommendations))];
  const recommendations = candidatesOf(evaluations, goalRules);
  const week = nights.slice(-7);
  const goal = bedtimeGoal(nights);
  const todaysCheckIns = Object.fromEntries(
    CONTEXT_ANSWERS.flatMap((id) => {
      const value = answers.morning?.[id] ?? answers.evening?.[id];
      return typeof value === 'string' ? [[id, value]] : [];
    }),
  );
  return {
    version: SELECTOR_VERSION,
    context: {
      nightsTracked: nights.length,
      lastWeek: {
        averageSleepMinutes: average(week.map((n) => n.watch.asleepMinutes)),
        averageDeepMinutes: average(week.map((n) => n.watch.deepMinutes)),
        bedtimeSpreadMinutes: spread(week.map((n) => clockMinutes(n.watch.bedtime, n.date))),
      },
      goal: { title: goal.title, nightsOnTarget: goal.onTarget, ofNights: goal.days.length },
      todaysCheckIns,
      profile: profile ? { chronotype: profile.chronotype, schedule: profile.schedule } : null,
      userGoals: userGoals.map((g) => ({
        goal: g.label,
        metDays: g.metDays,
        checkInDays: g.answeredDays,
      })),
    },
    candidates: recommendations.map((r) => ({
      id: r.id,
      title: r.title,
      action: r.action,
      why: r.why,
      sources: r.sources,
      mechanisms: mechanismPaths(r.id),
      personalPattern: personalPattern(r.id, nights),
      steps: stepsFor(r).map(tipText),
      feedback: feedback[r.id] ?? null,
      servesGoals: userGoals.filter((g) => g.recommendations.includes(r.id)).map((g) => g.label),
    })),
    ruleOrder: recommendations.map((r) => r.id),
  };
}

// ── Output ─────────────────────────────────────────────────────────────────────

const MAX_EXPLANATION = 600;

/** The plan in the rule order (goal-related first): what the app shows without a selector. */
export function rulePlan(
  evaluations: RuleEvaluation[],
  { goalRules = [], problems }: { goalRules?: string[]; problems?: string[] } = {},
): RecommendationPlan {
  const { focus, others } = rankRecommendations(evaluations, goalRules);
  return { focus, others, source: 'rules', problems };
}

/**
 * Checks the selector's answer and turns it into a plan. The focus must be a candidate or the
 * whole answer is ignored; smaller problems (unknown ids, bad steps) are dropped and noted.
 */
export function applySelection(
  evaluations: RuleEvaluation[],
  output: SelectorOutput,
  goalRules: string[] = [],
): RecommendationPlan {
  const candidates = candidatesOf(evaluations, goalRules);
  const byId = new Map(candidates.map((r) => [r.id, r]));
  if (!byId.has(output.focusId)) {
    return rulePlan(evaluations, {
      goalRules,
      problems: [`focus "${output.focusId}" is not a candidate`],
    });
  }
  const problems: string[] = [];

  const order: string[] = [output.focusId];
  for (const id of output.ranking) {
    if (!byId.has(id)) problems.push(`ranking: "${id}" is not a candidate`);
    else if (!order.includes(id)) order.push(id);
  }
  for (const r of candidates) {
    if (!order.includes(r.id)) {
      problems.push(`ranking: "${r.id}" was missing, added in rule order`);
      order.push(r.id);
    }
  }

  const withStep = (r: Recommendation): Recommendation => {
    const step = output.steps.find((s) => s.id === r.id)?.step;
    if (step === undefined || step === 1) return r;
    const ladder = ladderFor(r);
    if (!ladder || !Number.isInteger(step) || step < 1 || step > ladder.tips.length) {
      problems.push(`steps: ${r.id} has no step ${step}`);
      return r;
    }
    const action = `Step ${step} for ${ladder.title.toLowerCase()}: ${tipText(ladder.tips[step - 1])}`;
    return { ...r, tipStep: step, action };
  };

  const [focus, ...others] = order.map((id) => withStep(byId.get(id)!));
  const explanation = output.explanation.trim();
  if (explanation.length > MAX_EXPLANATION) problems.push('explanation too long, not shown');
  return {
    focus,
    others,
    source: 'selector',
    explanation: explanation && explanation.length <= MAX_EXPLANATION ? explanation : undefined,
    problems: problems.length > 0 ? problems : undefined,
  };
}
