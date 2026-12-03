/**
 * Apple Health access (iOS only; healthkit.ts is the stand-in on web and Android). Read-only:
 * the app never writes to Health. Raw samples go to healthkit-nights.ts to become nights.
 */

import {
  getRequestStatusForAuthorization,
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  queryWorkoutSamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';

import { assembleNights, type AssembledNights } from './healthkit-nights';
import { LIGHT_WORKOUT_CODES } from './habit-definitions';

export const HEALTHKIT_SUPPORTED = true;

const READ = [
  'HKCategoryTypeIdentifierSleepAnalysis',
  'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierRespiratoryRate',
  'HKQuantityTypeIdentifierAppleSleepingWristTemperature',
  'HKWorkoutTypeIdentifier',
] as const;

/** AuthorizationRequestStatus.unnecessary: the person has already answered the permission sheet. */
const ALREADY_ASKED = 2;

export type HealthKitStatus = 'unavailable' | 'notRequested' | 'requested';

/**
 * Whether we've asked before. Apple never tells an app whether reading was allowed (that would
 * reveal what the person has in Health), so "requested" may still mean no data comes back.
 */
export async function healthKitStatus(): Promise<HealthKitStatus> {
  if (!isHealthDataAvailable()) return 'unavailable';
  const status = await getRequestStatusForAuthorization({ toRead: READ });
  return Number(status) === ALREADY_ASKED ? 'requested' : 'notRequested';
}

/** Shows Apple's permission sheet (only the first time), then reads the nights. */
export async function connectHealthKit(days = 28): Promise<AssembledNights> {
  await requestAuthorization({ toRead: READ });
  return loadHealthKitNights(days);
}

export async function loadHealthKitNights(days = 28): Promise<AssembledNights> {
  const end = new Date();
  // A couple of extra days so the first night's evening and baseline are covered.
  const start = new Date(end.getTime() - (days + 2) * 24 * 60 * 60 * 1000);
  const filter = { date: { startDate: start, endDate: end } };
  const options = { filter, limit: 0, ascending: true } as const;

  const [sleep, hrv, restingHr, respiratory, wristTemp, workouts] = await Promise.all([
    queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', options),
    queryQuantitySamples('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', {
      ...options,
      unit: 'ms',
    }),
    queryQuantitySamples('HKQuantityTypeIdentifierRestingHeartRate', {
      ...options,
      unit: 'count/min',
    }),
    queryQuantitySamples('HKQuantityTypeIdentifierRespiratoryRate', {
      ...options,
      unit: 'count/min',
    }),
    queryQuantitySamples('HKQuantityTypeIdentifierAppleSleepingWristTemperature', {
      ...options,
      unit: 'degC',
    }),
    queryWorkoutSamples({ filter, limit: 0, ascending: true }),
  ]);

  const quantity = (samples: readonly { startDate: Date; endDate: Date; quantity: number }[]) =>
    samples.map((s) => ({ start: s.startDate, end: s.endDate, value: s.quantity }));

  return assembleNights(
    {
      sleep: sleep.map((s) => ({
        start: s.startDate,
        end: s.endDate,
        value: Number(s.value),
        source: s.sourceRevision.source.bundleIdentifier,
      })),
      hrvMs: quantity(hrv),
      restingHr: quantity(restingHr),
      respiratoryRate: quantity(respiratory),
      wristTempC: quantity(wristTemp),
      workouts: workouts.map((w) => ({
        start: w.startDate,
        end: w.endDate,
        light: LIGHT_WORKOUT_CODES.has(Number(w.workoutActivityType)),
      })),
    },
    days,
  );
}
