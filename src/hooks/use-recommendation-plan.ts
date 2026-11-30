import { useEffect, useMemo, useState } from 'react';

import { useFeedback } from '@/data/feedback-store';
import { buildHistory } from '@/data/history';
import { useCheckIns } from '@/data/journal-store';
import { evaluateRules, type CheckInAnswers } from '@/data/recommend';
import {
  applySelection,
  buildSelectorInput,
  rulePlan,
  type SelectorOutput,
} from '@/data/selector';

/**
 * Selector service base URL (see server/). Unset, e.g. on the GitHub Pages demo, the app ranks
 * with the fixed rule order. Set it in .env.local:  EXPO_PUBLIC_SELECTOR_URL=http://localhost:8787
 */
const SELECTOR_URL = process.env.EXPO_PUBLIC_SELECTOR_URL;
const TIMEOUT_MS = 60_000;

export type SelectorStatus = 'off' | 'loading' | 'selector' | 'fallback';

type Result = { key: string; output?: SelectorOutput; error?: string };

/** Answers already fetched, by input, so moving between tabs doesn't ask again. */
const cache = new Map<string, SelectorOutput>();

async function requestSelection(input: unknown, signal: AbortSignal): Promise<SelectorOutput> {
  const response = await fetch(`${SELECTOR_URL}/select`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
  const history = useMemo(() => buildHistory(checkIns.morning?.answers), [checkIns]);
  const answers: CheckInAnswers = useMemo(
    () => ({ morning: checkIns.morning?.answers, evening: checkIns.evening?.answers }),
    [checkIns],
  );
  const evaluations = useMemo(() => evaluateRules(history, answers), [history, answers]);
  const input = useMemo(
    () => buildSelectorInput(evaluations, history, answers, feedback),
    [evaluations, history, answers, feedback],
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

  const cached = cache.get(key);
  const current: Result | null = cached
    ? { key, output: cached }
    : result?.key === key
      ? result
      : null;
  const plan = useMemo(() => {
    if (current?.output) return applySelection(evaluations, current.output);
    if (current?.error) return rulePlan(evaluations, [`selector unavailable: ${current.error}`]);
    return rulePlan(evaluations);
  }, [current, evaluations]);

  const status: SelectorStatus = !needed
    ? 'off'
    : !current
      ? 'loading'
      : plan.source === 'selector'
        ? 'selector'
        : 'fallback';

  return { history, answers, evaluations, plan, status };
}
