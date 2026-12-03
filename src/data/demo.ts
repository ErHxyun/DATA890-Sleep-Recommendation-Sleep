/**
 * The demo user, re-dated so that the last night in the file is last night.
 *
 * demo-user.json is a simulated person (pipeline/simulate_demo_user.py): typical values from a
 * real dataset participant, with habits whose effects follow the knowledge graph, so the demo
 * shows the whole pipeline at work. demo-user-real.json (pipeline/build_demo_user.py) holds the
 * real-data composite it is based on.
 *
 * Every field records which source it came from. Analyses that link one field to another (e.g.
 * alcohol -> HRV) check `sameParticipant` first; linking across people would invent a pattern.
 */

import demoUser from './demo/demo-user.json';
import type { DataField, NightSummary, SleepSegment, SleepStage } from './types';

export type DemoSource = keyof typeof demoUser.meta.sources;

export type DemoField = DataField;

export type DemoNight = (typeof demoUser.nights)[number];

export const DEMO_META = demoUser.meta;

/** The person the demo is presented as (fictional). */
export const DEMO_PERSONA = {
  name: 'Sam',
  basedOn: demoUser.meta.basedOn,
};

/** HRV metric and device for labels, e.g. "HRV (RMSSD)" and "Fitbit". */
export const HRV_METRIC = demoUser.meta.hrvMetric;
export const DEVICE_LABEL = demoUser.meta.device;

export function sourceOf(field: DemoField): DemoSource {
  for (const [source, info] of Object.entries(demoUser.meta.sources)) {
    if ((info.fields as string[]).includes(field)) return source as DemoSource;
  }
  throw new Error(`No source recorded for ${field}`);
}

/** Whether two fields were measured on the same person, so they can be compared. */
export function sameParticipant(a: DemoField, b: DemoField) {
  return sourceOf(a) === sourceOf(b);
}

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

/**
 * Wall-clock time `minutes` after (or before) midnight on `day`. Setting the clock fields
 * rather than adding milliseconds keeps 4:02 AM at 4:02 AM on daylight-saving nights.
 */
function clockTime(day: Date, minutes: number) {
  const date = new Date(day);
  date.setHours(0, minutes, 0, 0);
  return date;
}

/** The morning a demo night ends on, relative to today. */
export function wakeDateOf(night: Pick<DemoNight, 'offset'>) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + night.offset);
  return date;
}

/**
 * The demo person's goals and when they set them (two weeks ago in the story), so Insights can
 * show the change since. Shapes match goals.ts (kept loose here to avoid an import cycle).
 */
export const DEMO_GOAL = (() => {
  const goal = (
    demoUser.meta as {
      goal?: {
        outcome: { id: string; target?: number };
        habits: { id: string; target?: number }[];
        setOffset: number;
      };
    }
  ).goal;
  if (!goal) return null;
  return {
    outcome: goal.outcome,
    habits: goal.habits,
    since: wakeDateOf({ offset: goal.setOffset }).toISOString(),
  };
})();

export function summarize(night: DemoNight): NightSummary {
  const wakeDate = wakeDateOf(night);
  const inBedStart = clockTime(wakeDate, night.bedMin);
  const segments: SleepSegment[] = night.segments.map(([stage, start, duration]) => ({
    stage: stage as SleepStage,
    start: addMinutes(inBedStart, start as number),
    end: addMinutes(inBedStart, (start as number) + (duration as number)),
  }));
  return {
    wakeDate,
    inBedStart,
    inBedEnd: clockTime(wakeDate, night.outMin),
    segments,
    wakings: night.wakings,
    awakeMinutes: night.awakeMin,
    hrvMs: night.hrvMs,
    restingHr: night.restingHr,
    respiratoryRate: night.respiratoryRate,
    wristTempDeltaC: night.wristTempDeltaC,
  };
}

export const demoNights: DemoNight[] = demoUser.nights;

/** Shown wherever demo data is on screen, so nobody mistakes it for one real person. */
export const DEMO_NOTE = `Demo data: a simulated person. Typical sleep and heart values come from a public dataset participant; habits and their effects are simulated to follow the knowledge graph.`;

export const lastNight: NightSummary = summarize(demoNights[demoNights.length - 1]);
