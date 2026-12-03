/**
 * Which data the app shows - the demo person or the person's own Apple Health - and keeping that
 * choice across launches. Settings (app/settings.tsx) changes it; the app layout restores it.
 */

import { useSyncExternalStore } from 'react';

import {
  connectHealthKit,
  HEALTHKIT_SUPPORTED,
  healthKitStatus,
  loadHealthKitNights,
} from './healthkit';
import { healthKitSource, MIN_NIGHTS, type AssembledNights } from './healthkit-nights';
import { DEMO_SOURCE, getSource, setSource } from './source';
import { loadJson, saveJson } from './storage';

const KEY = 'data-source';
type Choice = 'demo' | 'healthkit';

export type ConnectResult =
  { ok: true } | { ok: false; tooFew: number } | { ok: false; error: string };

let connecting = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Switches to the person's nights when there are enough of them. */
function apply(assembled: AssembledNights): ConnectResult {
  if (assembled.nights.length < MIN_NIGHTS) return { ok: false, tooFew: assembled.nights.length };
  setSource(healthKitSource(assembled));
  return { ok: true };
}

/** At launch: reload Apple Health if the person connected it and hasn't chosen the demo since. */
export async function restoreDataSource() {
  if (!HEALTHKIT_SUPPORTED) return;
  try {
    const choice = await loadJson<Choice>(KEY);
    if (choice === 'demo') return;
    const status = await healthKitStatus();
    if (status === 'requested' && getSource().kind === 'demo') apply(await loadHealthKitNights());
  } catch {
    // Stay on the demo; Settings can still connect.
  }
}

/** Asks for Health access (first time) and loads the person's nights. */
export async function connectAppleHealth(): Promise<ConnectResult> {
  connecting = true;
  notify();
  try {
    const result = apply(await connectHealthKit());
    if (result.ok) void saveJson(KEY, 'healthkit' satisfies Choice);
    return result;
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  } finally {
    connecting = false;
    notify();
  }
}

/** Shows the demo person instead, and remembers that choice. */
export function showDemoData() {
  setSource(DEMO_SOURCE);
  void saveJson(KEY, 'demo' satisfies Choice);
}

const isConnecting = () => connecting;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useConnecting = () => useSyncExternalStore(subscribe, isConnecting, isConnecting);
