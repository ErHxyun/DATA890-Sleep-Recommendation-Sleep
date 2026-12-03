/**
 * One definition of each habit, shared by everything that reads habits: the check-in, the watch
 * (Apple Health workouts), the rules (recommend.ts), goals (goals.ts), Insights (insights.ts) and
 * the validation (eval/, pipeline/). Change a threshold here and every part agrees.
 *
 * Exercise:
 *   - "exercised"   20+ minutes that day. Check-in: the exercise question isn't "none".
 *                   Watch: a workout of 20+ minutes in the day before bed.
 *   - "late"        HARD exercise ending within 3 hours of going to bed. Check-in: "Hard exercise"
 *                   under "In the 3 hours before bed". Watch: a workout of 20+ minutes that isn't a
 *                   light type (walking, yoga, ...) ending in the 3 hours before that night's bedtime.
 *                   Same 3 hours as r12's advice ("stop strenuous exercise at least 3 hours before
 *                   bed"). Evening exercise in general is fine (Stutz et al., 2019); hard sessions
 *                   close to bed are the problem (Leota et al., 2025).
 *
 * When the check-in and the watch disagree: "exercised" follows the check-in (the watch misses
 * workouts that weren't recorded); "late" is true if either says so (people forget to tick it).
 */

import type { Answer } from './journal-questions';

export type Behavior = 'alcohol' | 'lateCaffeine' | 'exercise' | 'lateExercise' | 'screens' | 'nap';
export type Behaviors = Partial<Record<Behavior, boolean>>;

/** Minimum length of a workout (or of the day's exercise) to count. */
export const MIN_EXERCISE_MINUTES = 20;
/** Hard exercise ending this close to bedtime counts as late. */
export const LATE_EXERCISE_HOURS = 3;
/** How far before bedtime a workout still belongs to "that day". */
const DAY_WINDOW_HOURS = 20;
/** Naps up to this long are "short" (goals.ts shortNaps); any nap counts as a nap. */
export const SHORT_NAP_MINUTES = 20;

/**
 * Workout types that are not hard exercise. HealthKit WorkoutActivityType names and codes
 * (react-native-healthkit) and the HKWorkoutActivityType... names in an Apple Health export.
 */
export const LIGHT_WORKOUT_NAMES = new Set([
  'walking',
  'yoga',
  'mindAndBody',
  'flexibility',
  'cooldown',
  'pilates',
  'taiChi',
  'preparationAndRecovery',
  'fishing',
  'golf',
  'bowling',
]);
export const LIGHT_WORKOUT_CODES = new Set([52, 57, 29, 62, 80, 66, 72, 33, 19, 21, 7]);

/** "HKWorkoutActivityTypeWalking" or "walking" -> light? */
export function isLightWorkoutName(name: string | undefined) {
  if (!name) return false;
  const short = name.replace(/^HKWorkoutActivityType/, '');
  return LIGHT_WORKOUT_NAMES.has(short.charAt(0).toLowerCase() + short.slice(1));
}

export type Workout = { start: Date; end: Date; light?: boolean };

/** The workout that decides "late" for one night: the last one that ended before bed. */
export type NightWorkout = { end: Date; minutes: number; light: boolean; hoursBeforeBed: number };

const minutesOf = (w: Workout) => (w.end.getTime() - w.start.getTime()) / 60_000;

/** Exercise for the night starting at `bedtime`, from the watch's workouts. */
export function exerciseFromWorkouts(
  workouts: Workout[],
  bedtime: Date,
): { behaviors: Behaviors; lastWorkout: NightWorkout | null } {
  const from = bedtime.getTime() - DAY_WINDOW_HOURS * 3_600_000;
  const day = workouts.filter(
    (w) =>
      w.end.getTime() <= bedtime.getTime() &&
      w.end.getTime() > from &&
      minutesOf(w) >= MIN_EXERCISE_MINUTES,
  );
  const hard = day.filter((w) => !w.light);
  const last = [...day].sort((a, b) => b.end.getTime() - a.end.getTime())[0];
  const hoursBefore = (w: Workout) => (bedtime.getTime() - w.end.getTime()) / 3_600_000;
  return {
    behaviors: {
      exercise: day.length > 0,
      lateExercise: hard.some((w) => hoursBefore(w) <= LATE_EXERCISE_HOURS),
    },
    lastWorkout: last
      ? {
          end: last.end,
          minutes: Math.round(minutesOf(last)),
          light: Boolean(last.light),
          hoursBeforeBed: hoursBefore(last),
        }
      : null,
  };
}

const picked = (answers: Record<string, Answer>, id: string) =>
  Array.isArray(answers[id]) ? (answers[id] as string[]) : undefined;

/** The habits an evening check-in reports (a habit it didn't ask about is left out). */
export function behaviorsFromCheckIn(evening: Record<string, Answer> | undefined): Behaviors {
  if (!evening) return {};
  const beforeBed = picked(evening, 'beforeBed');
  const timing = picked(evening, 'caffeineTiming');
  const exercise = picked(evening, 'exercise');
  const routine = picked(evening, 'routine');
  const nap = (evening.nap as Record<string, number> | undefined)?.minutes;
  const out: Behaviors = {};
  if (beforeBed) {
    out.alcohol = beforeBed.includes('alcohol');
    out.lateExercise = beforeBed.includes('exercise');
  }
  if (timing || beforeBed) {
    out.lateCaffeine =
      (timing ?? []).some((t) => t === 'afternoon' || t === 'evening') ||
      (beforeBed ?? []).includes('caffeine');
  }
  if (exercise) out.exercise = !exercise.includes('none');
  if (routine) out.screens = routine.includes('screens');
  if (nap !== undefined) out.nap = nap > 0;
  return out;
}

/**
 * Check-in and watch together. Everything follows the check-in when it answered, except "late
 * exercise", which is true if either the check-in or the watch says so.
 */
export function combineBehaviors(
  checkIn: Behaviors,
  watch: Behaviors | null | undefined,
): Behaviors {
  const out: Behaviors = { ...(watch ?? {}), ...checkIn };
  if (checkIn.lateExercise !== undefined || watch?.lateExercise !== undefined) {
    out.lateExercise = Boolean(checkIn.lateExercise) || Boolean(watch?.lateExercise);
  }
  // A late workout is a workout: the watch can fill in "exercised" the check-in left out.
  if (out.lateExercise && out.exercise === undefined) out.exercise = true;
  return out;
}

/** Exercise as the goal counts it: 20+ minutes that day, finished 3+ hours before bed. */
export const exercisedWell = (b: Behaviors) =>
  b.exercise === undefined ? null : Boolean(b.exercise) && !b.lateExercise;
