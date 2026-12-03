/**
 * Worked examples for the presentation: one false alarm under the old 3% bar, and the demo
 * person's habit effects with permutation p-values.
 *
 *   node --import ./eval/register.mjs eval/significance-examples.ts
 */
import { buildHistory, type NightRecord } from '../src/data/history.ts';
import { behaviorPatterns, BEHAVIORS, OUTCOMES } from '../src/data/insights.ts';
import { setSource } from '../src/data/source.ts';
import { makePersona, mockDay, random } from './mock-self-reports.ts';
import { loadDatasets, sourceOf, windowsOf } from './validate.ts';

/** Two-sided permutation p-value for a difference in means (seeded). */
function permutationP(a: number[], b: number[], reps = 20000) {
  const all = [...a, ...b];
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const observed = Math.abs(mean(a) - mean(b));
  const rand = random(890);
  let extreme = 0;
  for (let r = 0; r < reps; r++) {
    const s = [...all];
    for (let i = s.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [s[i], s[j]] = [s[j], s[i]];
    }
    if (Math.abs(mean(s.slice(0, a.length)) - mean(s.slice(a.length))) >= observed - 1e-9)
      extreme++;
  }
  return (extreme + 1) / (reps + 1);
}

function describe(history: NightRecord[], title: string) {
  console.log(`\n### ${title}\n`);
  console.log(
    '| Habit | Measure | With | Without | Difference | Relative | t | permutation p | Old bar (3%) | New bar (|t| ≥ 2.5) |',
  );
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const p of behaviorPatterns(history)) {
    for (const o of p.outcomes) {
      const pick = OUTCOMES[o.outcome].pick;
      const withV = history
        .filter((n) => n.behaviors?.[p.behavior])
        .map((n) => pick(n.watch))
        .filter(Number.isFinite);
      const withoutV = history
        .filter((n) => n.behaviors && n.behaviors[p.behavior] === false)
        .map((n) => pick(n.watch))
        .filter(Number.isFinite);
      const pval = permutationP(withV, withoutV);
      const unit = OUTCOMES[o.outcome].unit;
      console.log(
        `| ${BEHAVIORS[p.behavior].label} (${p.nightsWith} vs ${p.nightsWithout} nights) | ${OUTCOMES[o.outcome].label} | ${o.withMean.toFixed(1)} | ${o.withoutMean.toFixed(1)} | ${o.difference > 0 ? '+' : ''}${o.difference.toFixed(1)} ${unit} | ${(o.relative * 100).toFixed(1)}% | ${o.t.toFixed(2)} | ${pval < 0.001 ? '<0.001' : pval.toFixed(3)} | ${Math.abs(o.relative) >= 0.03 ? 'shown' : '—'} | ${o.clear ? 'shown' : '—'} |`,
      );
    }
  }
}

// 1. Demo person (simulated; effects follow the knowledge graph).
describe(buildHistory(undefined), 'Demo person (simulated)');

// 2. A real LifeSnaps person with random habits that have nothing to do with their sleep.
const data = loadDatasets().find((d) => d.dataset === 'lifesnaps')!;
const person = data.participants.find((p) => windowsOf(p.nights).length > 0)!;
const window = windowsOf(person.nights)[0];
const rand = random(7);
const persona = makePersona(rand);
const nights = window.map((n) => ({
  ...n,
  behaviors: mockDay(
    persona,
    { bedMin: n.bedMin!, outMin: n.outMin!, asleepMin: n.asleepMin! },
    new Date(`${n.date}T00:00:00`),
    rand,
  ).habits,
}));
const source = sourceOf(data, nights);
setSource(source);
describe(
  buildHistory(undefined, source),
  `Real LifeSnaps person ${person.id.slice(0, 6)}… with RANDOM habits (no real effect)`,
);
