/**
 * Checks that the rules' thresholds (src/data/triggers.ts) still match the knowledge graph's
 * trigger text (knowledge-graph/recommendations.csv -> src/data/kg.json).
 *
 *   npm run knowledge && npm run check:kg
 *
 * Fails when a trigger in the knowledge graph was changed (or a rule added) without updating
 * triggers.ts, or when a number a threshold is based on no longer appears in the text.
 */

import kg from '../src/data/kg.json';
import { TRIGGERS } from '../src/data/triggers.ts';

const problems: string[] = [];
const recommendations = kg.recommendations as { id: string; trigger?: string }[];

for (const rec of recommendations) {
  const t = (TRIGGERS as Record<string, { kg: string; numbers: string[] }>)[rec.id];
  if (!t) {
    problems.push(`${rec.id}: in the knowledge graph but has no entry in triggers.ts`);
    continue;
  }
  if ((rec.trigger ?? '') !== t.kg) {
    problems.push(
      `${rec.id}: knowledge graph says "${rec.trigger}", triggers.ts implements "${t.kg}"`,
    );
  }
  for (const n of t.numbers) {
    if (!(rec.trigger ?? '').includes(n))
      problems.push(`${rec.id}: "${n}" no longer appears in the trigger text`);
  }
}
for (const id of Object.keys(TRIGGERS)) {
  if (!recommendations.some((r) => r.id === id))
    problems.push(`${id}: in triggers.ts but not in the knowledge graph`);
}

if (problems.length) {
  console.error(`Rules and knowledge graph disagree:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`All ${recommendations.length} rule triggers match the knowledge graph.`);
