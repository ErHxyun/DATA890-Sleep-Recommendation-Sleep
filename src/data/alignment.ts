import { behaviorsFromCheckIn, LATE_EXERCISE_HOURS, type NightWorkout } from './habit-definitions';
import type { Answer } from './journal-questions';
import { dayKey, type DayCheckIns } from './journal-store';
import type { NightsSource } from './source';
import {
  asleepMinutes,
  formatClock,
  formatDuration,
  formatSignedMinutes,
  minutesBetween,
} from './sleep-math';
import type { NightSummary } from './types';

/**
 * Aligns the morning self-report with what the watch measured for the same night.
 * Each row keeps both values; the difference is data, not an error to correct.
 */
export type AlignmentRow = {
  id: string;
  label: string;
  self: string;
  watch: string;
  /** e.g. "+20 min"; empty when the two agree. */
  difference: string;
  agrees: boolean;
};

/** How far apart two values can be and still count as agreeing. */
export const TOLERANCE = {
  clockMinutes: 15,
  totalSleepMinutes: 30,
  wakings: 1,
  awakeMinutes: 15,
};

function signedCount(count: number) {
  return `${count > 0 ? '+' : '−'}${Math.abs(count)}`;
}

/** Last evening's check-in answer about late exercise and the watch's last workout before bed. */
export type LateExerciseInput = {
  ticked: boolean | undefined;
  workout: NightWorkout | null | undefined;
};

/** For the night that just ended: what yesterday's evening check-in said and what the watch saw. */
export function lastNightExercise(
  source: NightsSource,
  log: Record<string, DayCheckIns>,
): LateExerciseInput {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return {
    ticked: behaviorsFromCheckIn(log[dayKey(yesterday)]?.evening?.answers).lateExercise,
    workout: source.nights[source.nights.length - 1]?.lastWorkout,
  };
}

export function alignMorningCheckIn(
  answers: Record<string, Answer>,
  night: NightSummary,
  exercise?: LateExerciseInput,
): AlignmentRow[] {
  // The device's own wake count, which leaves out the brief blips people don't notice.
  const watchWakings = night.wakings;
  const watchAwakeMinutes = night.awakeMinutes;
  const nightWaking = answers.nightWaking as Record<string, number> | undefined;
  const totalSleep = answers.totalSleep as Record<string, number> | undefined;

  const rows: AlignmentRow[] = [];

  function addClock(id: string, label: string, self: Answer | undefined, watch: Date) {
    if (!(self instanceof Date)) return;
    const diff = minutesBetween(watch, self);
    const agrees = Math.abs(diff) <= TOLERANCE.clockMinutes;
    rows.push({
      id,
      label,
      self: formatClock(self),
      watch: formatClock(watch),
      difference: agrees ? '' : formatSignedMinutes(diff),
      agrees,
    });
  }

  addClock('bedtime', 'Went to bed', answers.bedtime, night.inBedStart);
  addClock('outOfBed', 'Got out of bed', answers.outOfBed, night.inBedEnd);

  if (totalSleep?.hours !== undefined) {
    const selfMinutes = totalSleep.hours * 60;
    const diff = selfMinutes - asleepMinutes(night);
    const agrees = Math.abs(diff) <= TOLERANCE.totalSleepMinutes;
    rows.push({
      id: 'totalSleep',
      label: 'Total sleep',
      self: formatDuration(Math.round(selfMinutes)),
      watch: formatDuration(asleepMinutes(night)),
      difference: agrees ? '' : formatSignedMinutes(diff),
      agrees,
    });
  }

  if (nightWaking?.times !== undefined) {
    const diff = nightWaking.times - watchWakings;
    const agrees = Math.abs(diff) <= TOLERANCE.wakings;
    rows.push({
      id: 'wakings',
      label: 'Times awake',
      self: `${nightWaking.times}×`,
      watch: `${watchWakings}×`,
      difference: agrees ? '' : signedCount(diff),
      agrees,
    });
  }

  if (nightWaking?.minutes !== undefined) {
    const diff = nightWaking.minutes - watchAwakeMinutes;
    const agrees = Math.abs(diff) <= TOLERANCE.awakeMinutes;
    rows.push({
      id: 'awakeMinutes',
      label: 'Time awake',
      self: formatDuration(nightWaking.minutes),
      watch: formatDuration(watchAwakeMinutes),
      difference: agrees ? '' : formatSignedMinutes(diff),
      agrees,
    });
  }

  // Hard exercise close to bed: last evening's check-in vs the watch's workouts, by the same
  // definition (habit-definitions.ts). Only when both exist (the demo has no workouts).
  if (exercise && exercise.ticked !== undefined && exercise.workout !== undefined) {
    const w = exercise.workout;
    const watchLate = Boolean(w && !w.light && w.hoursBeforeBed <= LATE_EXERCISE_HOURS);
    const agrees = watchLate === exercise.ticked;
    rows.push({
      id: 'lateExercise',
      label: `Hard exercise in the ${LATE_EXERCISE_HOURS} h before bed`,
      self: exercise.ticked ? 'Yes' : 'No',
      watch: !w
        ? 'No workout'
        : `${watchLate ? 'Yes' : 'No'}, ended ${formatClock(w.end)}${w.light ? ' (light)' : ''}`,
      difference: agrees ? '' : exercise.ticked ? 'said yes' : 'said no',
      agrees,
    });
  }

  return rows;
}
