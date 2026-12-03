/**
 * When each recommendation fires, taken from the knowledge graph's trigger column
 * (knowledge-graph/recommendations.csv -> kg.json `trigger`). The rules in recommend.ts read
 * their thresholds from here, and `npm run check:kg` (eval/check-kg.ts) fails if the
 * knowledge graph's text changes without these numbers changing with it.
 *
 * Words in the triggers, defined once:
 *   "most nights"          more than half of the last 7 days that have an answer (3+ answered)
 *   "several recent days"  3 or more of the last 7 days
 *   "varies by more than"  the standard deviation over the nights (a typical night is that far
 *                          from the average)
 */

import { LATE_EXERCISE_HOURS, SHORT_NAP_MINUTES } from './habit-definitions';
import kg from './kg.json';

/** The window "last 7 nights" / "recent days" refers to. */
export const RECENT_DAYS = 7;
/** "Most nights" needs at least this many answered days to be judged. */
export const MOST_MIN_ANSWERED = 3;
/** "Several recent days". */
export const SEVERAL_DAYS = 3;

type Trigger = {
  /** The knowledge graph's trigger text this implements (must match kg.json). */
  kg: string;
  /** Pieces of the text the thresholds below come from (checked to appear in it). */
  numbers: string[];
  /** The rule's thresholds (minutes, days, cups...). */
  [threshold: string]: string | string[] | number;
};

export const TRIGGERS = {
  r01: {
    kg: 'Bed or wake time varies by more than 60 min across the last 7 nights',
    numbers: ['60 min', '7 nights'],
    varyMinutes: 60,
  },
  r02: {
    kg: 'Evening check-in: work / screens in the hour before bed on most nights',
    numbers: [],
  },
  r03: { kg: 'Takes a long time to fall asleep on most nights', numbers: [] },
  r04: {
    kg: 'Bedtime moved by more than 1 hour versus the previous night',
    numbers: ['1 hour'],
    shiftMinutes: 60,
  },
  r05: {
    kg: 'Nap longer than 20 minutes logged',
    numbers: ['20 minutes'],
    napMinutes: SHORT_NAP_MINUTES,
  },
  r06: { kg: 'Alcohol logged and deep sleep / HRV worse on those nights', numbers: [] },
  r07: { kg: 'Noise / light / temperature selected as a disturbance', numbers: [] },
  r08: { kg: 'Medication logged and sleep problems persist', numbers: [] },
  r09: { kg: 'Afternoon or evening caffeine logged', numbers: [] },
  r10: { kg: 'Screens in the hour before bed on most nights', numbers: [] },
  r11: { kg: 'Discomfort or devices / TV in the bedroom reported', numbers: [] },
  r12: {
    kg: 'Exercise on fewer than 3 of the last 7 days, or exercise within 3 hours of bedtime',
    numbers: ['fewer than 3', '7 days', '3 hours'],
    minDays: 3,
    lateHours: LATE_EXERCISE_HOURS,
  },
  r13: { kg: 'Heavy meal within 2-3 hours of bedtime logged', numbers: ['3 hours'] },
  r14: { kg: 'Nicotine use logged', numbers: [] },
  r15: { kg: 'Stress rated high on several recent days', numbers: [] },
  r16: { kg: 'Checks the clock or phone when awake at night', numbers: [] },
  r17: {
    kg: 'More than 2 cups of coffee (about 200 mg) logged in a day',
    numbers: ['2 cups'],
    maxCups: 2,
  },
} satisfies Record<string, Trigger>;

export type RuleId = keyof typeof TRIGGERS;

/** The knowledge graph's own trigger text for a rule. */
export const kgTrigger = (id: string) =>
  (kg.recommendations as { id: string; trigger?: string }[]).find((r) => r.id === id)?.trigger ??
  '';

/** "On most nights": undefined until enough days are answered. */
export function onMostNights(values: (boolean | undefined)[]) {
  const answered = values.filter((v): v is boolean => v !== undefined);
  if (answered.length < MOST_MIN_ANSWERED) return undefined;
  return {
    yes: answered.filter(Boolean).length,
    of: answered.length,
    met: answered.filter(Boolean).length > answered.length / 2,
  };
}

/** "On several recent days". */
export function onSeveralDays(values: (boolean | undefined)[]) {
  const answered = values.filter((v): v is boolean => v !== undefined);
  const yes = answered.filter(Boolean).length;
  if (yes < SEVERAL_DAYS && answered.length < MOST_MIN_ANSWERED) return undefined;
  return { yes, of: answered.length, met: yes >= SEVERAL_DAYS };
}
