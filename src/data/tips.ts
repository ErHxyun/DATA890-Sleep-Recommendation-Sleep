/**
 * The clinical lead's tips library. Source of truth is knowledge-graph/tips.csv; run
 * `npm run knowledge` after editing it to regenerate tips.json. Wording is kept as written there.
 *
 * - tip: something to try. In a `stepped` list each step is stricter than the one before, so
 *   the app starts at step 1 and the user moves on if the pattern continues; `options` are
 *   alternatives to pick from.
 * - flag: a note pointing to a doctor, always shown alongside that topic's tips.
 * - advanced: a deeper topic, shown on the Learn page.
 */

import tipsJson from './tips.json';

export type TipKind = 'tip' | 'flag' | 'advanced';
export type TipAspect = 'dose' | 'timing' | 'general';

export type Tip = {
  id: string;
  topic: string;
  aspect: TipAspect;
  step: number | null;
  listType: 'stepped' | 'options' | null;
  kind: TipKind;
  text: string;
  nodeId: string;
  recommendationIds: string[];
  confirmed: boolean;
};

export type TipGroup = {
  key: string;
  title: string;
  aspect: TipAspect;
  stepped: boolean;
  tips: Tip[];
};

export type TipSet = { groups: TipGroup[]; flags: Tip[]; advanced: Tip[] };

export const TIPS = tipsJson as Tip[];

/** Tip text as written, with a capital first letter and closing period for display. */
export function tipText(tip: Tip) {
  const text = tip.text.trim();
  const capitalized = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

function groupTitle(tip: Tip, afterSteps: boolean) {
  const base = tip.aspect === 'general' ? tip.topic : `${tip.topic}: ${tip.aspect}`;
  return afterSteps ? `${base} (more ideas)` : base;
}

/**
 * Tips grouped as the list groups them (topic + dose / timing). Stepped and option tips under
 * the same heading become two groups, steps first. Stepped lists (the topic's own ladder) come
 * before option lists, and `focus` puts that aspect's groups first of all.
 */
function collect(list: Tip[], focus?: TipAspect): TipSet {
  const groups = new Map<string, TipGroup>();
  for (const tip of list.filter((t) => t.kind === 'tip')) {
    const stepped = tip.listType === 'stepped';
    const key = `${tip.topic}|${tip.aspect}|${stepped ? 'steps' : 'options'}`;
    if (!groups.has(key)) {
      const hasSteps = list.some(
        (t) =>
          t.kind === 'tip' &&
          t.topic === tip.topic &&
          t.aspect === tip.aspect &&
          t.listType === 'stepped',
      );
      groups.set(key, {
        key,
        title: groupTitle(tip, !stepped && hasSteps),
        aspect: tip.aspect,
        stepped,
        tips: [],
      });
    }
    groups.get(key)!.tips.push(tip);
  }
  const ordered = [...groups.values()].map((group) => ({
    ...group,
    tips: [...group.tips].sort((a, b) => (a.step ?? 0) - (b.step ?? 0)),
  }));
  ordered.sort(
    (a, b) =>
      Number(b.aspect === focus) - Number(a.aspect === focus) ||
      Number(b.stepped) - Number(a.stepped),
  );
  return {
    groups: ordered,
    flags: list.filter((t) => t.kind === 'flag'),
    advanced: list.filter((t) => t.kind === 'advanced'),
  };
}

/** Tips, flags and advanced topics linked to one recommendation (e.g. "r09"). */
export function tipsForRecommendation(recommendationId: string, focus?: TipAspect): TipSet {
  return collect(
    TIPS.filter((t) => t.recommendationIds.includes(recommendationId)),
    focus,
  );
}

/** Everything filed under the given knowledge-graph nodes, for a Learn page. */
export function tipsForNodes(nodeIds: string[]): TipSet {
  return collect(TIPS.filter((t) => nodeIds.includes(t.nodeId)));
}

/** A single tip by id, e.g. a flag that a safety check shows. */
export function tipById(id: string) {
  const tip = TIPS.find((t) => t.id === id);
  if (!tip) throw new Error(`No tip ${id} in tips.json`);
  return tip;
}
