/** Metrics for comparing recommendation orderings. All pure functions over id lists. */

import type { SelectorInput } from '../src/data/selector.ts';

/** Kendall's tau between two orderings of the same ids (1 = identical, -1 = reversed). */
export function kendallTau(a: string[], b: string[]) {
  const ids = a.filter((id) => b.includes(id));
  if (ids.length < 2) return 1;
  const posB = new Map(b.map((id, i) => [id, i]));
  let concordant = 0;
  let discordant = 0;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      // ids is in a's order, so i before j in a; check b.
      if (posB.get(ids[i])! < posB.get(ids[j])!) concordant++;
      else discordant++;
    }
  }
  return (concordant - discordant) / (concordant + discordant);
}

export const mean = (values: number[]) =>
  values.length === 0 ? NaN : values.reduce((a, b) => a + b, 0) / values.length;

/** Every pair from a list, for run-to-run comparisons. */
export function pairs<T>(items: T[]): [T, T][] {
  const out: [T, T][] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) out.push([items[i], items[j]]);
  }
  return out;
}

/** All numbers that appear in the input, as values or inside its text fields. */
function numbersIn(value: unknown, into = new Set<number>()): Set<number> {
  if (typeof value === 'number') into.add(Math.abs(Math.round(value * 10) / 10));
  else if (typeof value === 'string') {
    for (const match of value.matchAll(/\d+(?:\.\d+)?/g)) into.add(Number(match[0]));
  } else if (Array.isArray(value)) value.forEach((v) => numbersIn(v, into));
  else if (value && typeof value === 'object')
    Object.values(value).forEach((v) => numbersIn(v, into));
  return into;
}

/**
 * Faithfulness check: numbers in the explanation that appear nowhere in the input. Step
 * numbers 1-5 are allowed (the explanation may say "step 2"). An empty list means every number
 * the person is shown can be traced to their data. With `tolerance` 0.5, a number rounded to a
 * whole one (44.3 shown as "44") still counts as traceable.
 */
export function unsupportedNumbers(explanation: string, input: SelectorInput, tolerance = 0) {
  const known = [...numbersIn(input)];
  const found = [...explanation.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  return found.filter(
    (n) =>
      !known.some((k) => Math.abs(k - n) <= tolerance) &&
      !(Number.isInteger(n) && n >= 1 && n <= 5),
  );
}

/**
 * Baseline (b): rank by evidence in the person's own data, with feedback. A candidate with a
 * usable personal pattern scores 1 plus its largest difference in 30-minute units; a thumbs-down
 * subtracts 2 and a thumbs-up adds 0.5. Ties keep the rule order.
 */
export function heuristicOrder(input: SelectorInput): string[] {
  const score = (c: SelectorInput['candidates'][number]) => {
    const p = c.personalPattern;
    const evidence =
      p && !p.tooFewNights
        ? 1 + Math.max(...p.differences.map((d) => Math.abs(d.difference))) / 30
        : 0;
    const feedback = c.feedback === 'down' ? -2 : c.feedback === 'up' ? 0.5 : 0;
    return evidence + feedback;
  };
  const rank = new Map(input.ruleOrder.map((id, i) => [id, i]));
  return [...input.candidates]
    .sort((a, b) => score(b) - score(a) || rank.get(a.id)! - rank.get(b.id)!)
    .map((c) => c.id);
}
