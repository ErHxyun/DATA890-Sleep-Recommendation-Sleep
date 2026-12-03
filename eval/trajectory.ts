/**
 * Trajectory replay: what the app would have shown the demo person on each day of their 28 nights.
 *
 *   npm run eval:trajectory          # -> eval/trajectory/results.json
 *   npm run eval:trajectory -- --demo eval/trajectory/sam-caffeine.json --out results-caffeine.json
 *        (another simulated person in the demo-user.json format, e.g. the one-goal story from
 *         pipeline/simulate_demo_user.py --story caffeine)
 *   python3 pipeline/trajectory_figures.py   # -> eval/figures/10-*.png, 11-*.png
 *
 * Each day the app sees only the nights up to that morning (plus that evening's check-in, built
 * from the person's logged habits) and runs its own code: the knowledge-graph rules
 * (evaluateRules), the goal-first ordering that picks today's focus (rankRecommendations), and the
 * personal habit -> sleep patterns (behaviorPatterns). Nothing here is re-implemented; it records
 * what the app's functions return, day by day.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { DEMO_GOAL, summarize, wakeDateOf, type DemoNight } from '../src/data/demo.ts';
import { goalRecommendations, type Goals } from '../src/data/goals.ts';
import type { Behaviors } from '../src/data/habit-definitions.ts';
import { buildHistory, type NightRecord } from '../src/data/history.ts';
import { behaviorPatterns } from '../src/data/insights.ts';
import type { Answer } from '../src/data/journal-questions.ts';
import { evaluateRules, rankRecommendations } from '../src/data/recommend.ts';
import { DEMO_SOURCE, setSource, type NightsSource } from '../src/data/source.ts';

const OUT = new URL('./trajectory/', import.meta.url);
const { values: args } = parseArgs({
  options: { demo: { type: 'string' }, out: { type: 'string', default: 'results.json' } },
});

type DemoFile = {
  meta: { goal?: { outcome: unknown; habits: unknown[]; setOffset: number } };
  nights: DemoNight[];
};

/** The app's demo person, or another simulated person in the same file format. */
async function loadPerson(): Promise<{ source: NightsSource; goal: typeof DEMO_GOAL }> {
  if (!args.demo) return { source: DEMO_SOURCE, goal: DEMO_GOAL };
  const file = JSON.parse(await readFile(args.demo, 'utf8')) as DemoFile;
  const source: NightsSource = {
    ...DEMO_SOURCE,
    nights: file.nights.map((night) => ({
      summary: summarize(night),
      self: night.self
        ? { totalSleepMinutes: night.self.totalSleepMin, sleepQuality: night.self.sleepQuality }
        : null,
      behaviors: night.behaviors,
      estimated: [],
    })),
  };
  const g = file.meta.goal;
  const goal = g
    ? ({
        outcome: g.outcome,
        habits: g.habits,
        since: wakeDateOf({ offset: g.setOffset }).toISOString(),
      } as typeof DEMO_GOAL)
    : null;
  return { source, goal };
}
/** The first day the rules have a full week to look at. */
const FIRST_DAY = 7;

/** That evening's check-in, as the person would have answered it (inverse of behaviorsFromCheckIn). */
function eveningFrom(b: Behaviors | null | undefined): Record<string, Answer> | undefined {
  if (!b) return undefined;
  const beforeBed = [b.alcohol && 'alcohol', b.lateExercise && 'exercise'].filter(Boolean);
  return {
    beforeBed: (beforeBed.length ? beforeBed : ['none']) as string[],
    caffeineTiming: b.lateCaffeine ? ['morning', 'afternoon'] : ['morning'],
    exercise: b.exercise ? ['afternoon'] : ['none'],
    routine: b.screens ? ['screens'] : ['reading'],
    nap: { minutes: b.nap ? 45 : 0 },
  };
}

const minutesAfterMidnight = (d: Date) => {
  const m = d.getHours() * 60 + d.getMinutes();
  return m > 12 * 60 ? m - 24 * 60 : m;
};

async function main() {
  const person = await loadPerson();
  setSource(person.source);
  const history: NightRecord[] = buildHistory(undefined, person.source);
  if (!person.goal) throw new Error('The simulated person has no goal (meta.goal)');
  const goals = person.goal as unknown as Goals & { since: string };
  const goalRules = goalRecommendations(goals);
  const goalSet = new Date(goals.since).getTime();
  const goalIndex = history.findIndex((n) => n.date.getTime() > goalSet);

  const nights = history.map((n, i) => ({
    index: i,
    date: n.date.toISOString().slice(0, 10),
    asleep: n.watch.asleepMinutes,
    deep: n.watch.deepMinutes,
    hrv: n.watch.hrvMs,
    restingHr: n.watch.restingHr,
    bedtime: minutesAfterMidnight(n.watch.bedtime),
    behaviors: n.behaviors ?? {},
  }));

  const days = [];
  for (let d = FIRST_DAY; d <= history.length; d++) {
    const upTo = history.slice(0, d);
    const evaluations = evaluateRules(upTo, { evening: eveningFrom(history[d]?.behaviors) });
    const { focus, others } = rankRecommendations(evaluations, goalRules);
    const patterns = behaviorPatterns(upTo).map((p) => ({
      behavior: p.behavior,
      nightsWith: p.nightsWith,
      nightsWithout: p.nightsWithout,
      outcomes: p.outcomes.map((o) => ({
        outcome: o.outcome,
        difference: Math.round(o.difference * 10) / 10,
        t: Math.round(o.t * 100) / 100,
        clear: o.clear,
      })),
    }));
    days.push({
      night: d - 1,
      date: nights[d - 1].date,
      rules: evaluations.map((e) => ({
        id: e.id,
        name: e.name,
        status: e.status,
        level: e.level,
        reason: e.reason,
      })),
      focus: focus.id,
      others: others.map((r) => r.id),
      patterns,
    });
  }

  await mkdir(OUT, { recursive: true });
  await writeFile(
    new URL(args.out, OUT),
    JSON.stringify(
      { goal: { ...goals, rules: goalRules, nightIndex: goalIndex }, nights, days },
      null,
      1,
    ),
  );

  // Short console summary.
  console.log(`Goal set before night ${goalIndex + 1}; goal rules ${goalRules.join(', ')}`);
  for (const day of days) {
    const fired = day.rules.filter((r) => r.status === 'fired').map((r) => r.id);
    const clear = day.patterns.flatMap((p) =>
      p.outcomes.filter((o) => o.clear).map((o) => `${p.behavior}->${o.outcome}`),
    );
    console.log(
      `${day.date}  focus ${day.focus.padEnd(4)} fired [${fired.join(' ')}]  clear [${clear.join(' ')}]`,
    );
  }
}

await main();
