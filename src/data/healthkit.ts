/**
 * Stand-in for Apple Health on web and Android: there is no HealthKit there, so the app keeps
 * using the demo user. The real implementation is healthkit.ios.ts (same exports).
 */

import type { AssembledNights } from './healthkit-nights';

export const HEALTHKIT_SUPPORTED = false;

export type HealthKitStatus = 'unavailable' | 'notRequested' | 'requested';

export async function healthKitStatus(): Promise<HealthKitStatus> {
  return 'unavailable';
}

export async function connectHealthKit(days = 28): Promise<AssembledNights> {
  void days;
  throw new Error('Apple Health is only available in the iPhone app.');
}

export async function loadHealthKitNights(days = 28): Promise<AssembledNights> {
  return connectHealthKit(days);
}
