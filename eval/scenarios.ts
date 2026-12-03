/**
 * Evaluation scenarios: days built from the demo user's real nights (PMData + LifeSnaps) with
 * varied check-in answers, history length and feedback, each run through the app's own rule
 * engine. Seeded, so the same seed always gives the same scenarios.
 */

import { buildHistory, type NightRecord } from '../src/data/history.ts';
import type { Answer } from '../src/data/journal-questions.ts';
import { evaluateRules, type RuleEvaluation } from '../src/data/recommend.ts';
import { buildSelectorInput, type SelectorInput } from '../src/data/selector.ts';

export type Scenario = {
  id: string;
  /** Nights of history the user has on this day. */
  nights: number;
  answers: { morning?: Record<string, Answer>; evening?: Record<string, Answer> };
  feedback: Record<string, 'up' | 'down'>;
  evaluations: RuleEvaluation[];
  input: SelectorInput;
};

/** Small seeded PRNG (mulberry32). */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function helpers(rand: () => number) {
  const pick = <T>(items: T[]) => items[Math.floor(rand() * items.length)];
  const chance = (p: number) => rand() < p;
  const some = (items: string[], p: number, none: string) => {
    const chosen = items.filter(() => chance(p));
    return chosen.length > 0 ? chosen : [none];
  };
  const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  return { pick, chance, some, int };
}

function morningAnswers(rand: () => number): Record<string, Answer> {
  const { pick, chance, some, int } = helpers(rand);
  const bed = new Date();
  bed.setDate(bed.getDate() - 1);
  bed.setHours(22 + int(0, 2), pick([0, 15, 30, 45]), 0, 0);
  const out = new Date();
  out.setHours(6 + int(0, 2), pick([0, 15, 30, 45]), 0, 0);
  const symptoms = chance(0.15) ? some(['snoring', 'gasping', 'nocturia'], 0.4, 'none') : ['none'];
  return {
    bedtime: bed,
    outOfBed: out,
    fellAsleep: pick(['easily', 'easily', 'afterSomeTime', 'withDifficulty']),
    nightWaking: { times: int(0, 4), minutes: int(0, 6) * 5 },
    clockChecking: pick(['no', 'no', 'clock', 'phone', 'notAwake']),
    totalSleep: { hours: 5 + int(0, 12) * 0.25 },
    disturbances: some(
      ['noise', 'light', 'temperature', 'partnerOrPets', 'stress', 'bed', 'devices', 'shiftWork'],
      0.12,
      'nothing',
    ),
    nightSymptoms: symptoms,
    wokeFeeling: pick(['refreshed', 'somewhatRefreshed', 'fatigued']),
  };
}

function eveningAnswers(rand: () => number): Record<string, Answer> {
  const { pick, chance, some, int } = helpers(rand);
  return {
    caffeineTiming: some(['morning', 'afternoon', 'evening'], 0.4, 'none'),
    caffeineAmount: { drinks: int(0, 5) },
    exercise: some(['morning', 'afternoon', 'evening'], 0.3, 'none'),
    nap: { minutes: chance(0.35) ? int(1, 12) * 5 : 0 },
    dozeOff: pick(['noChance', 'slight', 'moderate', 'high']),
    mood: pick(['veryPleasant', 'pleasant', 'unpleasant', 'veryUnpleasant']),
    stress: pick(['notAtAll', 'aLittle', 'quite', 'very']),
    mealTimes: pick(['usual', 'usual', 'irregular']),
    nicotine: pick(['no', 'no', 'no', 'day', 'evening']),
    beforeBed: some(['alcohol', 'heavyMeal', 'caffeine', 'exercise'], 0.2, 'none'),
    routine: some(['reading', 'screens', 'bath', 'relaxation', 'work', 'other'], 0.3, 'other'),
    medications: '',
  };
}

/** The demo history cut to `count` nights, keeping today's morning report on the last night. */
function historyOf(count: number, morning: Record<string, Answer> | undefined): NightRecord[] {
  const full = buildHistory(morning);
  const cut = full.slice(0, count);
  cut[cut.length - 1] = { ...cut[cut.length - 1], self: full[full.length - 1].self };
  return cut;
}

/**
 * Up to `count` scenarios with at least two coach-level candidates (with fewer, there is
 * nothing to order). Gives up after 20 attempts per scenario.
 */
export function makeScenarios(count: number, seed: number): Scenario[] {
  const rand = random(seed);
  const { chance, int } = helpers(rand);
  const scenarios: Scenario[] = [];
  for (let attempt = 0; scenarios.length < count && attempt < count * 20; attempt++) {
    const which = rand();
    const answers = {
      morning: which < 0.85 ? morningAnswers(rand) : undefined,
      evening: which > 0.15 ? eveningAnswers(rand) : undefined,
    };
    const nights = int(14, 28);
    const history = historyOf(nights, answers.morning);
    const evaluations = evaluateRules(history, answers);
    const fired = evaluations.filter((e) => e.status === 'fired' && e.level === 'coach');
    if (fired.length < 2) continue;
    const feedback: Record<string, 'up' | 'down'> = {};
    for (const e of fired) {
      if (chance(0.15)) feedback[e.id] = chance(0.6) ? 'down' : 'up';
    }
    scenarios.push({
      id: `s${String(scenarios.length + 1).padStart(2, '0')}`,
      nights,
      answers,
      feedback,
      evaluations,
      input: buildSelectorInput(evaluations, history, answers, feedback),
    });
  }
  return scenarios;
}
