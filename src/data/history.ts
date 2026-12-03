/**
 * Four weeks of nights for Insights, trends and coaching. Each night pairs the watch's
 * measurement with the user's own morning report and the previous evening's habits.
 *
 * Nights come from the current source (`source.ts`): the demo user or the person's Apple Health
 * data. Last night uses today's real morning check-in when there is one, so what the user just
 * entered shows up here.
 */

import {
  behaviorsFromCheckIn,
  combineBehaviors,
  type Behavior,
  type NightWorkout,
} from './habit-definitions';
import type { Answer } from './journal-questions';
import { dayKey, getCheckInLog, type DayCheckIns } from './journal-store';
import { asleepMinutes, stageMinutes } from './sleep-math';
import { getSource, type NightsSource, type SourceNight } from './source';
import type { NightSummary } from './types';

export type { Behavior } from './habit-definitions';

export type WatchNight = {
  bedtime: Date;
  outOfBed: Date;
  asleepMinutes: number;
  deepMinutes: number;
  wakings: number;
  awakeMinutes: number;
  hrvMs: number;
  restingHr: number;
  respiratoryRate: number;
  /** Deviation from the user's baseline, °C. */
  wristTempDeltaC: number;
};

/** Datasets record different parts of the diary, so every field is optional. */
export type SelfReport = {
  bedtime?: Date;
  outOfBed?: Date;
  totalSleepMinutes?: number;
  wakings?: number;
  awakeMinutes?: number;
  /** 1 (very poor) – 5 (very good). */
  sleepQuality?: number;
};

export type NightRecord = {
  /** Morning the user woke up. */
  date: Date;
  watch: WatchNight;
  /** Missing when the morning check-in was skipped. */
  self: SelfReport | null;
  /**
   * From the previous evening's check-in; missing when it was skipped. A habit that was
   * not asked about is left out rather than recorded as "no".
   */
  behaviors: Partial<Record<Behavior, boolean>> | null;
  /** The watch's last workout before this night's bedtime, when the source has workouts. */
  lastWorkout?: NightWorkout | null;
};

function watchOf(summary: NightSummary): WatchNight {
  return {
    bedtime: summary.inBedStart,
    outOfBed: summary.inBedEnd,
    asleepMinutes: asleepMinutes(summary),
    deepMinutes: stageMinutes(summary).deep,
    wakings: summary.wakings,
    awakeMinutes: summary.awakeMinutes,
    hrvMs: summary.hrvMs,
    restingHr: summary.restingHr,
    respiratoryRate: summary.respiratoryRate,
    wristTempDeltaC: summary.wristTempDeltaC,
  };
}

/**
 * One night. For the person's own data, the habits are the watch's combined with the evening
 * check-in before the night (habit-definitions.ts); the demo person's habits are their own.
 */
function recordOf(night: SourceNight, log: Record<string, DayCheckIns> | null): NightRecord {
  let behaviors = night.behaviors;
  if (log) {
    const evening = new Date(night.summary.wakeDate);
    evening.setDate(evening.getDate() - 1);
    const checkIn = behaviorsFromCheckIn(log[dayKey(evening)]?.evening?.answers);
    if (Object.keys(checkIn).length > 0 || behaviors)
      behaviors = combineBehaviors(checkIn, behaviors);
  }
  return {
    date: night.summary.wakeDate,
    watch: watchOf(night.summary),
    self: night.self,
    behaviors,
    lastWorkout: night.lastWorkout,
  };
}

/** Turns a saved morning check-in into a self-report. */
function selfFromAnswers(answers: Record<string, Answer> | undefined): SelfReport | null {
  if (!answers) return null;
  const { bedtime, outOfBed } = answers;
  const nightWaking = answers.nightWaking as Record<string, number> | undefined;
  const totalSleep = answers.totalSleep as Record<string, number> | undefined;
  return {
    bedtime: bedtime instanceof Date ? bedtime : undefined,
    outOfBed: outOfBed instanceof Date ? outOfBed : undefined,
    totalSleepMinutes: totalSleep?.hours !== undefined ? totalSleep.hours * 60 : undefined,
    wakings: nightWaking?.times,
    awakeMinutes: nightWaking?.minutes,
  };
}

/**
 * All nights, oldest first. Last night's self-report only exists once the user has done
 * this morning's check-in, matching the Today screen, which waits for it too.
 */
export function buildHistory(
  morningAnswers?: Record<string, Answer>,
  source: NightsSource = getSource(),
): NightRecord[] {
  // Your check-ins describe your nights, not the demo person's.
  const log = source.kind === 'healthkit' ? getCheckInLog() : null;
  const records = source.nights.map((night) => recordOf(night, log));
  const last = records[records.length - 1];
  return [...records.slice(0, -1), { ...last, self: selfFromAnswers(morningAnswers) }];
}
