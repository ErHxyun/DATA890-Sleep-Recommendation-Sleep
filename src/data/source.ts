/**
 * Where the app's nights come from: the demo user (public datasets) or the person's own Apple
 * Health data. Everything that used to read the demo directly (history, labels, which measures
 * can be compared) reads the current source instead, so switching is one call to `setSource`.
 */

import { useSyncExternalStore } from 'react';

import {
  DEMO_NOTE,
  DEMO_PERSONA,
  demoNights,
  DEVICE_LABEL,
  HRV_METRIC,
  sameParticipant,
  summarize,
} from './demo';
import type { Behavior, NightWorkout } from './habit-definitions';
import type { DataField, NightSummary } from './types';

export type SourceNight = {
  summary: NightSummary;
  /** Morning self-report for this night, when the source has one. */
  self: { totalSleepMinutes?: number; sleepQuality?: number } | null;
  /** Habits from the evening before; a habit not recorded is left out, not set to false. */
  behaviors: Partial<Record<Behavior, boolean>> | null;
  /** Measures this night didn't have; their values are the person's own average instead. */
  estimated: DataField[];
  /** Last workout before bedtime (sources with workouts). */
  lastWorkout?: NightWorkout | null;
};

export type NightsSource = {
  /** dataset = a public dataset participant, used by the validation runner (eval/validate.ts). */
  kind: 'demo' | 'healthkit' | 'dataset';
  /** Oldest first; the last one is last night. */
  nights: SourceNight[];
  /** e.g. "Fitbit", "Apple Watch". */
  deviceLabel: string;
  /** "RMSSD" (Fitbit) or "SDNN" (Apple Watch): not interchangeable, so always labelled. */
  hrvMetric: string;
  /** Name to greet; null for a real person (we don't ask for a name). */
  personaName: string | null;
  /** Shown wherever data appears, e.g. that it is demo data. Null for the person's own data. */
  note: string | null;
  /** Whether the source records this measure at all. */
  hasField: (field: DataField) => boolean;
  /** Whether two measures come from the same person and can be linked to each other. */
  comparable: (a: DataField, b: DataField) => boolean;
};

export const DEMO_SOURCE: NightsSource = {
  kind: 'demo',
  nights: demoNights.map((night) => ({
    summary: summarize(night),
    self: night.self
      ? { totalSleepMinutes: night.self.totalSleepMin, sleepQuality: night.self.sleepQuality }
      : null,
    behaviors: night.behaviors,
    estimated: [],
  })),
  deviceLabel: DEVICE_LABEL,
  hrvMetric: HRV_METRIC,
  personaName: DEMO_PERSONA.name,
  note: DEMO_NOTE,
  hasField: () => true,
  comparable: sameParticipant,
};

let current: NightsSource = DEMO_SOURCE;
const listeners = new Set<() => void>();

export function getSource() {
  return current;
}

export function setSource(source: NightsSource) {
  current = source;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current source; components re-render when it changes. */
export function useSource() {
  return useSyncExternalStore(subscribe, getSource, getSource);
}

/** Last night's summary from the current source. */
export const lastNightOf = (source: NightsSource) =>
  source.nights[source.nights.length - 1].summary;
