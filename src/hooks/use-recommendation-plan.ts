import { useEffect, useMemo, useState } from 'react';

import { useFeedback } from '@/data/feedback-store';
import { buildHistory } from '@/data/history';
import { goalsProgress, useActiveGoals } from '@/data/goals';
import { useCheckIns, useCheckInLog } from '@/data/journal-store';
import { useProfile } from '@/data/profile';
import { useSource } from '@/data/source';
import { evaluateRules, type CheckInAnswers } from '@/data/recommend';
import { applySelection, buildSelectorInput, rulePlan, type SelectorOutput } from '@/data/selector';

/**
 * Selector service base URL (see server/). Unset, e.g. on the GitHub Pages demo, the app ranks
 * with the fixed rule order. Set it in .env.local:  EXPO_PUBLIC_SELECTOR_URL=http://localhost:8787
 */
const SELECTOR_URL = process.env.EXPO_PUBLIC_SELECTOR_URL;
/**
 * Shared key for a deployed selector (server SELECTOR_ACCESS_KEY). It ships inside the app, so it
 * only keeps casual callers out; the server also rate-limits.
 */
const SELECTOR_KEY = process.env.EXPO_PUBLIC_SELECTOR_KEY;
const TIMEOUT_MS = 60_000;

export type SelectorStatus = 'off' | 'loading' | 'selector' | 'fallback';

type Result = { key: string; output?: SelectorOutput; error?: string };

/** Answers already fetched, by input, so moving between tabs doesn't ask again. */
const cache = new Map<string, SelectorOutput>();

async function requestSelection(input: unknown, signal: AbortSignal): Promise<SelectorOutput> {
  const response = await fetch(`${SELECTOR_URL}/select`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(SELECTOR_KEY ? { 'x-selector-key': SELECTOR_KEY } : {}),
    },
    body: JSON.stringify(input),
    signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error ?? `HTTP ${response.status}`);
  return body.output as SelectorOutput;
}

/**
 * Today's recommendations for the current user: rules decide what applies, the selector (when
 * configured) decides the order. Shared by the Today and Coach tabs so they always agree.
 */
export function useRecommendationPlan() {
  const checkIns = useCheckIns();
  const feedback = useFeedback();
  const source = useSource();
  const profile = useProfile();
  const { goals } = useActiveGoals();
  const checkInLog = useCheckInLog();
  const history = useMemo(
    () => buildHistory(checkIns.morning?.answers, source),
    [checkIns, source],
  );
  const userGoals = useMemo(
    () =>
      goalsProgress(goals, history, checkInLog).map((progress) => ({
        label:
          progress.type === 'outcome' ? `Target: ${progress.label}` : `Rule: ${progress.label}`,
        metDays: progress.met,
        answeredDays: progress.answered,
        recommendations: progress.recommendations,
      })),
    [goals, history, checkInLog],
  );
  const goalRules = useMemo(
    () => [...new Set(userGoals.flatMap((g) => g.recommendations))],
    [userGoals],
  );
  // Today's answers plus the saved days, for triggers about "most nights" (triggers.ts).
  const answers: CheckInAnswers = useMemo(
    () => ({ morning: checkIns.morning?.answers, evening: checkIns.evening?.answers, log: checkInLog }),
    [checkIns, checkInLog],
  );
  const evaluations = useMemo(() => evaluateRules(history, answers), [history, answers]);
  const input = useMemo(
    () => buildSelectorInput(evaluations, history, answers, feedback, profile, userGoals),
    [evaluations, history, answers, feedback, profile, userGoals],
  );
  const key = useMemo(() => JSON.stringify(input), [input]);
  const needed = Boolean(SELECTOR_URL) && input.candidates.length > 1;
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!needed || cache.has(key)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    requestSelection(input, controller.signal)
      .then((output) => {
        cache.set(key, output);
        setResult({ key, output });
      })
      .catch((error: Error) => {
        // Aborts from a key change are harmless: the result is stored under the old key.
        setResult({
          key,
          error: error.name === 'AbortError' ? 'timed out or cancelled' : error.message,
        });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [needed, key, input]);

  const current = useMemo<Result | null>(() => {
    const cached = cache.get(key);
    if (cached) return { key, output: cached };
    return result?.key === key ? result : null;
  }, [key, result]);
  const plan = useMemo(() => {
    if (current?.output) return applySelection(evaluations, current.output, goalRules);
    if (current?.error) {
      return rulePlan(evaluations, {
        goalRules,
        problems: [`selector unavailable: ${current.error}`],
      });
    }
    return rulePlan(evaluations, { goalRules });
  }, [current, evaluations, goalRules]);

  const status: SelectorStatus = !needed
    ? 'off'
    : !current
      ? 'loading'
      : plan.source === 'selector'
        ? 'selector'
        : 'fallback';

  return { history, answers, evaluations, plan, status };
}
