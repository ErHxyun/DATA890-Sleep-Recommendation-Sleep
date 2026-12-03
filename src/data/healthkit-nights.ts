/**
 * Turns raw Apple Health samples into the nights the app works with. Kept free of the HealthKit
 * library so it runs (and is tested) anywhere; healthkit.ios.ts does the querying.
 *
 * - A night belongs to the morning it ends on (samples ending after 6 PM count for the next day).
 * - When several apps or devices recorded the same night (e.g. Apple Watch and iPhone), the one
 *   with sleep stages is used, so nights aren't double counted.
 * - Nights with under 3 hours asleep (naps, a watch taken off early) are left out.
 * - A night missing a vital gets the person's own average for it and is marked `estimated`. A
 *   vital with no data at all is unavailable: its values are NaN and the app shows "—".
 */

import { exerciseFromWorkouts } from './habit-definitions';
import type { NightsSource, SourceNight } from './source';
import type { DataField, NightSummary, SleepSegment, SleepStage } from './types';

/** HKCategoryValueSleepAnalysis raw values. */
export const SLEEP_VALUE = {
  inBed: 0,
  asleepUnspecified: 1,
  awake: 2,
  asleepCore: 3,
  asleepDeep: 4,
  asleepREM: 5,
} as const;

export type RawSleepSample = { start: Date; end: Date; value: number; source: string };
export type RawQuantitySample = { start: Date; end: Date; value: number };
/** `light`: walking, yoga and similar (habit-definitions.ts), which don't count as hard exercise. */
export type RawWorkout = { start: Date; end: Date; light?: boolean };

export type RawHealthData = {
  sleep: RawSleepSample[];
  hrvMs: RawQuantitySample[];
  restingHr: RawQuantitySample[];
  respiratoryRate: RawQuantitySample[];
  /** Absolute wrist temperature during sleep, °C. */
  wristTempC: RawQuantitySample[];
  workouts: RawWorkout[];
};

const MIN_ASLEEP_MINUTES = 180;

const STAGE_OF: Record<number, SleepStage | null> = {
  [SLEEP_VALUE.inBed]: null,
  [SLEEP_VALUE.asleepUnspecified]: 'core',
  [SLEEP_VALUE.awake]: 'awake',
  [SLEEP_VALUE.asleepCore]: 'core',
  [SLEEP_VALUE.asleepDeep]: 'deep',
  [SLEEP_VALUE.asleepREM]: 'rem',
};
const STAGED = new Set<number>([
  SLEEP_VALUE.asleepCore,
  SLEEP_VALUE.asleepDeep,
  SLEEP_VALUE.asleepREM,
]);

const minutes = (start: Date, end: Date) => (end.getTime() - start.getTime()) / 60_000;
const midnight = (date: Date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};
const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** The morning a sleep sample's night ends on. */
function wakeDay(end: Date) {
  const day = midnight(end);
  if (end.getHours() >= 18) day.setDate(day.getDate() + 1);
  return day;
}

const average = (values: number[]) =>
  values.length === 0 ? undefined : values.reduce((a, b) => a + b, 0) / values.length;

/** Picks the recording to trust for one night: the source with the most staged sleep. */
function chooseSource(samples: RawSleepSample[]) {
  const score = new Map<string, number>();
  for (const s of samples) {
    const weight = STAGED.has(s.value) ? 1000 : s.value === SLEEP_VALUE.asleepUnspecified ? 1 : 0;
    score.set(s.source, (score.get(s.source) ?? 0) + weight * minutes(s.start, s.end));
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

type NightShell = {
  summary: Omit<NightSummary, 'hrvMs' | 'restingHr' | 'respiratoryRate' | 'wristTempDeltaC'>;
};

/** Gap between recordings that starts a new sleep session (e.g. an afternoon nap). */
const SESSION_GAP_MINUTES = 120;

/** Splits a day's segments into separate sleep sessions and keeps the one with most sleep. */
function mainSession(segments: SleepSegment[]) {
  const sessions: SleepSegment[][] = [];
  let lastEnd = 0;
  for (const segment of segments) {
    if (sessions.length === 0 || minutes(new Date(lastEnd), segment.start) > SESSION_GAP_MINUTES) {
      sessions.push([]);
    }
    sessions[sessions.length - 1].push(segment);
    lastEnd = Math.max(lastEnd, segment.end.getTime());
  }
  const asleepIn = (session: SleepSegment[]) =>
    session.filter((s) => s.stage !== 'awake').reduce((sum, s) => sum + minutes(s.start, s.end), 0);
  return sessions.sort((a, b) => asleepIn(b) - asleepIn(a))[0] ?? [];
}

function buildNight(day: Date, samples: RawSleepSample[]): NightShell | null {
  const source = chooseSource(samples);
  const all = samples.filter((s) => s.source === source);
  const segments = mainSession(
    all
      .flatMap((s): SleepSegment[] => {
        const stage = STAGE_OF[s.value];
        return stage ? [{ stage, start: s.start, end: s.end }] : [];
      })
      .sort((a, b) => a.start.getTime() - b.start.getTime()),
  );
  if (segments.length === 0) return null;
  const sessionStart = segments[0].start.getTime();
  const sessionEnd = Math.max(...segments.map((s) => s.end.getTime()));
  // In-bed records that overlap the main session (not the nap's).
  const own = all.filter(
    (s) =>
      s.value !== SLEEP_VALUE.inBed ||
      (s.start.getTime() < sessionEnd && s.end.getTime() > sessionStart),
  );
  const asleep = segments.filter((s) => s.stage !== 'awake');
  const asleepTotal = asleep.reduce((sum, s) => sum + minutes(s.start, s.end), 0);
  if (asleep.length === 0 || asleepTotal < MIN_ASLEEP_MINUTES) return null;

  const firstSleep = asleep[0].start.getTime();
  const lastSleep = Math.max(...asleep.map((s) => s.end.getTime()));
  const inBed = own.filter((s) => s.value === SLEEP_VALUE.inBed);
  const starts = [...inBed, ...segments].map((s) => s.start.getTime());
  const ends = [...inBed, ...segments].map((s) => s.end.getTime());
  const awakeInside = segments.filter(
    (s) => s.stage === 'awake' && s.start.getTime() >= firstSleep && s.end.getTime() <= lastSleep,
  );
  return {
    summary: {
      wakeDate: day,
      inBedStart: new Date(Math.min(...starts)),
      inBedEnd: new Date(Math.max(...ends)),
      segments,
      wakings: awakeInside.length,
      awakeMinutes: Math.round(awakeInside.reduce((sum, s) => sum + minutes(s.start, s.end), 0)),
    },
  };
}

type Vital = 'hrvMs' | 'restingHr' | 'respiratoryRate' | 'wristTempDeltaC';

/** Per-night vital, or undefined when the night has no sample for it. */
function vitalFor(vital: Vital, night: NightShell, data: RawHealthData) {
  const { inBedStart, inBedEnd, wakeDate } = night.summary;
  const during = (s: RawQuantitySample) => s.start >= inBedStart && s.start <= inBedEnd;
  const overlaps = (s: RawQuantitySample) => s.start < inBedEnd && s.end > inBedStart;
  switch (vital) {
    case 'hrvMs':
      return average(data.hrvMs.filter(during).map((s) => s.value));
    case 'respiratoryRate':
      return average(data.respiratoryRate.filter(during).map((s) => s.value));
    case 'wristTempDeltaC':
      return average(data.wristTempC.filter(overlaps).map((s) => s.value));
    case 'restingHr':
      // Apple records resting heart rate once a day; use the one for the wake day.
      return average(
        data.restingHr.filter((s) => dayKey(s.start) === dayKey(wakeDate)).map((s) => s.value),
      );
  }
}

export type AssembledNights = {
  nights: SourceNight[];
  available: Record<DataField, boolean>;
  /** Apps or devices the chosen recordings came from. */
  sources: string[];
};

/** The last `days` nights from raw Apple Health data, oldest first. */
export function assembleNights(data: RawHealthData, days = 28): AssembledNights {
  const byDay = new Map<string, { day: Date; samples: RawSleepSample[] }>();
  for (const sample of data.sleep) {
    const day = wakeDay(sample.end);
    const key = dayKey(day);
    if (!byDay.has(key)) byDay.set(key, { day, samples: [] });
    byDay.get(key)!.samples.push(sample);
  }
  const shells = [...byDay.values()]
    .sort((a, b) => a.day.getTime() - b.day.getTime())
    .flatMap(({ day, samples }) => {
      const night = buildNight(day, samples);
      return night ? [{ night, source: chooseSource(samples)! }] : [];
    })
    .slice(-days);

  const vitals: Vital[] = ['hrvMs', 'restingHr', 'respiratoryRate', 'wristTempDeltaC'];
  const raw = Object.fromEntries(
    vitals.map((v) => [v, shells.map(({ night }) => vitalFor(v, night, data))]),
  ) as Record<Vital, (number | undefined)[]>;
  const means = Object.fromEntries(
    vitals.map((v) => [v, average(raw[v].filter((x): x is number => x !== undefined))]),
  ) as Record<Vital, number | undefined>;
  // Apple shows wrist temperature as the change from your baseline; the app does the same.
  const tempBaseline = means.wristTempDeltaC;

  const hasWorkouts = data.workouts.length > 0;

  const nights: SourceNight[] = shells.map(({ night }, i) => {
    const estimated: DataField[] = [];
    const value = (v: Vital) => {
      const own = raw[v][i];
      if (own !== undefined) return own;
      if (means[v] === undefined) return NaN;
      estimated.push(v);
      return means[v]!;
    };
    const temp = value('wristTempDeltaC');
    return {
      summary: {
        ...night.summary,
        hrvMs: value('hrvMs'),
        restingHr: value('restingHr'),
        respiratoryRate: value('respiratoryRate'),
        wristTempDeltaC: tempBaseline === undefined ? NaN : temp - tempBaseline,
      },
      self: null,
      // Exercise and late exercise by the shared definitions (habit-definitions.ts).
      ...(hasWorkouts
        ? (({ behaviors, lastWorkout }) => ({ behaviors, lastWorkout }))(
            exerciseFromWorkouts(data.workouts, night.summary.inBedStart),
          )
        : { behaviors: null, lastWorkout: null }),
      estimated,
    };
  });

  return {
    nights,
    available: {
      sleep: nights.length > 0,
      self: false,
      behaviors: hasWorkouts,
      hrvMs: means.hrvMs !== undefined,
      restingHr: means.restingHr !== undefined,
      respiratoryRate: means.respiratoryRate !== undefined,
      wristTempDeltaC: means.wristTempDeltaC !== undefined,
    },
    sources: [...new Set(shells.map((s) => s.source))],
  };
}

/** Fewest nights the app needs before it switches from the demo to the person's own data. */
export const MIN_NIGHTS = 7;

/** A nights source for the app from assembled Apple Health data. */
export function healthKitSource(assembled: AssembledNights): NightsSource {
  const has = (field: DataField) => field === 'self' || assembled.available[field];
  return {
    kind: 'healthkit',
    nights: assembled.nights,
    deviceLabel: 'Apple Watch',
    hrvMetric: 'SDNN',
    personaName: null,
    note: null,
    hasField: has,
    // One person, so any two recorded measures can be linked.
    comparable: (a, b) => has(a) && has(b),
  };
}
