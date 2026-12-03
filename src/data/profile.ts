/**
 * The person's profile, set up on first launch and editable later. Stored only on this device
 * (no account, no server). Kept to what changes the coaching: a name for greetings, and the two
 * "individual factors" from the knowledge graph that shape which suggestions fit.
 */

import { useSyncExternalStore } from 'react';

import { loadJson, saveJson } from './storage';

export type Chronotype = 'morning' | 'evening' | 'neither';
export type WorkSchedule = 'regular' | 'shifts' | 'irregular';

export type Profile = {
  /** What the app calls the person; first name or nickname. Never leaves the device. */
  name: string;
  chronotype: Chronotype;
  schedule: WorkSchedule;
  createdAt: string;
};

export const CHRONOTYPE_LABELS: Record<Chronotype, string> = {
  morning: 'Morning person',
  evening: 'Night owl',
  neither: 'In between',
};

export const SCHEDULE_LABELS: Record<WorkSchedule, string> = {
  regular: 'Regular daytime',
  shifts: 'Night or rotating shifts',
  irregular: 'It varies',
};

/** Shift work is flagged in the tips list as hard on sleep (other_flag_2). */
export const shiftWorkSchedule = (profile: Profile | null) => profile?.schedule === 'shifts';

const KEY = 'profile';

/** Profiles saved by the first version of the form used more options; map them across. */
const OLD_CHRONOTYPE: Record<string, Chronotype> = { unsure: 'neither' };
const OLD_SCHEDULE: Record<string, WorkSchedule> = {
  day: 'regular',
  none: 'regular',
  night: 'shifts',
  rotating: 'shifts',
};

function normalize(saved: Record<string, unknown> | null): Profile | null {
  if (!saved || typeof saved.name !== 'string' || !saved.name.trim()) return null;
  const chronotype = String(saved.chronotype);
  const schedule = String(saved.schedule);
  const c =
    chronotype in CHRONOTYPE_LABELS ? (chronotype as Chronotype) : OLD_CHRONOTYPE[chronotype];
  const s = schedule in SCHEDULE_LABELS ? (schedule as WorkSchedule) : OLD_SCHEDULE[schedule];
  if (!c || !s) return null;
  return {
    name: saved.name.trim(),
    chronotype: c,
    schedule: s,
    createdAt: typeof saved.createdAt === 'string' ? saved.createdAt : new Date().toISOString(),
  };
}

let profile: Profile | null = null;
let loaded = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Reads the saved profile once at startup. */
export async function loadProfile() {
  profile = normalize(await loadJson<Record<string, unknown>>(KEY));
  loaded = true;
  notify();
}

export async function saveProfile(next: Omit<Profile, 'createdAt'> & { createdAt?: string }) {
  profile = { ...next, createdAt: next.createdAt ?? new Date().toISOString() };
  notify();
  await saveJson(KEY, profile);
}

export function getProfile() {
  return profile;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProfile() {
  return useSyncExternalStore(subscribe, getProfile, getProfile);
}

/** False until the saved profile has been read, so screens don't redirect too early. */
export function useProfileLoaded() {
  return useSyncExternalStore(
    subscribe,
    () => loaded,
    () => loaded,
  );
}
