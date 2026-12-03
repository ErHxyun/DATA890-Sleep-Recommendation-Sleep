/**
 * "Ask your coach": sends a question with the person's plan context to the coach service
 * (server/ask.ts on Azure) and returns its answer. The context holds only derived numbers and
 * knowledge-graph content: today's plan and rule results, personal patterns, goal progress,
 * profile type, mechanism paths and clinician tips. No name, no journal notes.
 */

import { behaviorPatterns, isClearPattern, patternTakeaway } from './insights';
import kg from './kg.json';
import type { NightRecord } from './history';
import type { GoalProgress } from './goals';
import type { Profile } from './profile';
import type { RuleEvaluation } from './recommend';
import { mechanismPaths, type RecommendationPlan } from './selector';
import { tipsForRecommendation, tipText } from './tips';

const URL_BASE = process.env.EXPO_PUBLIC_SELECTOR_URL;
const KEY = process.env.EXPO_PUBLIC_SELECTOR_KEY;
const TIMEOUT_MS = 60_000;

export const askAvailable = Boolean(URL_BASE);

export type AskAnswer = { answer: string; basedOn: string[] };

export function askContext(input: {
  history: NightRecord[];
  evaluations: RuleEvaluation[];
  plan: RecommendationPlan;
  goals: GoalProgress[];
  profile: Profile | null;
}) {
  const { history, evaluations, plan, goals, profile } = input;
  const ladder = (id: string) =>
    (
      tipsForRecommendation(id).groups.find((g) => g.stepped) ?? tipsForRecommendation(id).groups[0]
    )?.tips.map(tipText) ?? [];
  const last = history[history.length - 1];
  return {
    profile: profile ? { chronotype: profile.chronotype, schedule: profile.schedule } : null,
    lastNight: last
      ? {
          asleepMinutes: Math.round(last.watch.asleepMinutes),
          deepMinutes: Math.round(last.watch.deepMinutes),
          wakings: last.watch.wakings,
        }
      : null,
    plan: {
      focus: {
        id: plan.focus.id,
        title: plan.focus.title,
        action: plan.focus.action,
        why: plan.focus.why,
      },
      alsoSuggested: plan.others.map((r) => ({ id: r.id, title: r.title })),
      whyFirst: plan.explanation ?? null,
      tips: ladder(plan.focus.id),
      mechanisms: mechanismPaths(plan.focus.id),
    },
    ruleResults: evaluations.map((e) => ({
      id: e.id,
      name: e.name,
      status: e.status,
      reason: e.reason,
    })),
    personalPatterns: behaviorPatterns(history).map((p) => ({
      habit: p.behavior,
      clear: isClearPattern(p),
      summary: patternTakeaway(p),
      nightsWith: p.nightsWith,
      nightsWithout: p.nightsWithout,
    })),
    goals: goals.map((g) => ({ goal: g.label, metDays: g.met, ofDays: g.answered })),
    knowledgeGraph: {
      recommendations: (
        kg.recommendations as { id: string; recommendation: string; trigger?: string }[]
      ).map((r) => ({
        id: r.id,
        recommendation: r.recommendation,
        when: r.trigger ?? '',
      })),
      mechanismsForSuggestions: Object.fromEntries(
        [plan.focus, ...plan.others].map((r) => [r.id, mechanismPaths(r.id)]),
      ),
    },
  };
}

export async function askCoach(
  question: string,
  context: ReturnType<typeof askContext>,
): Promise<AskAnswer> {
  if (!URL_BASE) throw new Error('The coach service isn’t connected in this build.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${URL_BASE}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(KEY ? { 'x-selector-key': KEY } : {}) },
      body: JSON.stringify({ question, context }),
      signal: controller.signal,
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body?.error ?? `HTTP ${response.status}`);
    return body.output as AskAnswer;
  } finally {
    clearTimeout(timer);
  }
}
