/**
 * Mock self-reports for watch-only data: a check-in for every night, so the app's whole pipeline
 * (rules that read the journal, Insights' habit patterns) can run on real watch nights from any
 * device. Everything here is synthetic and labelled as such in the reports.
 *
 * Each participant gets a persona (how often they drink, have late caffeine, exercise, use
 * screens, nap; how they misjudge their sleep). Habits are drawn independently of sleep, so in
 * "null" mode any pattern Insights finds is a false alarm. In "planted" mode a known effect is
 * added to the night after each habit, to measure whether the app finds it.
 */

import type { Answer } from '../src/data/journal-questions.ts';

export type Habit = 'alcohol' | 'lateCaffeine' | 'exercise' | 'screens' | 'nap';
export const HABITS: Habit[] = ['alcohol', 'lateCaffeine', 'exercise', 'screens', 'nap'];

/** Seeded PRNG (mulberry32). */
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

const gaussian = (rand: () => number) =>
  Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

export type Persona = {
  /** Chance per evening of each habit. */
  rates: Record<Habit, number>;
  /** Minutes the person over- (+) or under- (−) estimates their sleep, and the night-to-night noise. */
  perceptionBias: number;
  perceptionNoise: number;
  stressProne: number;
};

export function makePersona(rand: () => number): Persona {
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
  return {
    // Each habit on roughly 15-60% of evenings, so both sides get nights.
    rates: {
      alcohol: between(0.15, 0.45),
      lateCaffeine: between(0.15, 0.5),
      exercise: between(0.2, 0.6),
      screens: between(0.3, 0.7),
      nap: between(0.1, 0.35),
    },
    perceptionBias: gaussian(rand) * 25,
    perceptionNoise: between(15, 45),
    stressProne: between(0.1, 0.5),
  };
}

/** The watch measures that mocks read and planted effects change. */
export type WatchValues = {
  bedMin: number;
  outMin: number;
  asleepMin: number;
  deepMin?: number;
  coreMin?: number;
  wakings?: number;
  latencyMin?: number;
  restingHr?: number;
  hrvMs?: number;
};

/**
 * Effects added in "planted" mode, on the night after the habit. Moderate sizes in line with the
 * literature; HRV as a share of the person's value.
 */
export const PLANTED: Record<
  Habit,
  { asleepMin?: number; deepMin?: number; restingHr?: number; hrvShare?: number }
> = {
  alcohol: { deepMin: -10, restingHr: 3, hrvShare: -0.15 },
  lateCaffeine: { asleepMin: -25, deepMin: -5 },
  exercise: { asleepMin: 20, deepMin: 8 },
  screens: { asleepMin: -15 },
  nap: { asleepMin: -20 },
};

export function plant(w: WatchValues, habits: Record<Habit, boolean>): WatchValues {
  const out = { ...w };
  for (const h of HABITS) {
    if (!habits[h]) continue;
    const e = PLANTED[h];
    if (e.asleepMin) {
      out.asleepMin += e.asleepMin;
      // Extra or lost sleep comes out of core (light) sleep.
      if (out.coreMin !== undefined) out.coreMin = Math.max(0, out.coreMin + e.asleepMin);
    }
    if (e.deepMin && out.deepMin !== undefined) {
      const d = Math.max(-out.deepMin, e.deepMin);
      out.deepMin += d;
      if (out.coreMin !== undefined) out.coreMin = Math.max(0, out.coreMin - d);
    }
    if (e.restingHr && out.restingHr !== undefined) out.restingHr += e.restingHr;
    if (e.hrvShare && out.hrvMs !== undefined) out.hrvMs *= 1 + e.hrvShare;
  }
  return out;
}

const at = (wakeDate: Date, minutes: number) => {
  const d = new Date(wakeDate);
  d.setHours(0, 0, 0, 0);
  return new Date(d.getTime() + Math.round(minutes / 15) * 15 * 60_000);
};

export type MockDay = {
  habits: Record<Habit, boolean>;
  /** The evening check-in before the night (habits that evening). */
  evening: Record<string, Answer>;
  /** The morning check-in about the night, from the watch's night plus the person's misjudgement. */
  morning: Record<string, Answer>;
};

export function mockDay(
  persona: Persona,
  w: WatchValues,
  wakeDate: Date,
  rand: () => number,
): MockDay {
  const habits = Object.fromEntries(HABITS.map((h) => [h, rand() < persona.rates[h]])) as Record<
    Habit,
    boolean
  >;
  const stressed = rand() < persona.stressProne;
  const pick = <T>(items: T[]) => items[Math.floor(rand() * items.length)];

  const evening: Record<string, Answer> = {
    caffeineTiming: habits.lateCaffeine
      ? pick([['afternoon'], ['morning', 'afternoon'], ['evening']])
      : pick([['morning'], ['none']]),
    caffeineAmount: {
      drinks: habits.lateCaffeine ? 2 + Math.floor(rand() * 3) : Math.floor(rand() * 2),
    },
    exercise: habits.exercise ? pick([['morning'], ['afternoon']]) : ['none'],
    nap: { minutes: habits.nap ? 20 + 5 * Math.floor(rand() * 9) : 0 },
    dozeOff: pick(['noChance', 'slight', 'slight', 'moderate']),
    mood: stressed ? pick(['unpleasant', 'pleasant']) : pick(['veryPleasant', 'pleasant']),
    stress: stressed ? pick(['quite', 'very']) : pick(['notAtAll', 'aLittle']),
    mealTimes: rand() < 0.8 ? 'usual' : 'irregular',
    nicotine: 'no',
    beforeBed: habits.alcohol ? ['alcohol'] : ['none'],
    routine: habits.screens ? ['screens'] : pick([['reading'], ['bath'], ['relaxation']]),
    medications: '',
  };

  // Perceived sleep: the watch value, the person's usual bias, night-to-night noise.
  const perceived = Math.max(
    120,
    w.asleepMin + persona.perceptionBias + gaussian(rand) * persona.perceptionNoise,
  );
  const latency = w.latencyMin ?? 15;
  const times = Math.max(0, Math.round((w.wakings ?? 1) * 0.6 + gaussian(rand) * 0.7));
  const morning: Record<string, Answer> = {
    bedtime: at(wakeDate, w.bedMin + gaussian(rand) * 10),
    outOfBed: at(wakeDate, w.outMin + gaussian(rand) * 10),
    fellAsleep: latency > 30 ? 'withDifficulty' : latency > 15 ? 'afterSomeTime' : 'easily',
    nightWaking: { times, minutes: times * 5 * (1 + Math.floor(rand() * 3)) },
    clockChecking: times === 0 ? 'notAwake' : pick(['no', 'no', 'clock', 'phone']),
    totalSleep: { hours: Math.round((perceived / 60) * 4) / 4 },
    disturbances:
      stressed && rand() < 0.4
        ? ['stress']
        : rand() < 0.15
          ? [pick(['noise', 'light', 'temperature'])]
          : ['nothing'],
    nightSymptoms: rand() < 0.02 ? ['snoring'] : ['none'],
    wokeFeeling:
      perceived >= 420 ? 'refreshed' : perceived >= 360 ? 'somewhatRefreshed' : 'fatigued',
    morningNotes: '',
  };
  return { habits, evening, morning };
}
