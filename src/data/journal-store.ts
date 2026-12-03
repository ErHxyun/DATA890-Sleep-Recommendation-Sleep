import { useSyncExternalStore } from 'react';

import type { Answer, CheckInKind } from './journal-questions';
import { loadJson, saveJson } from './storage';

/**
 * Check-ins by day, saved on the device so they survive restarts and build up a history
 * (goal progress, and later the personal graph). Never sent anywhere as a whole.
 */
export type CheckInRecord = {
  kind: CheckInKind;
  completedAt: Date;
  answers: Record<string, Answer>;
};

export type DayCheckIns = Partial<Record<CheckInKind, CheckInRecord>>;

const KEY = 'check-ins';
/** Days of history kept on the device. */
const KEEP_DAYS = 90;
const EMPTY: DayCheckIns = {};

let log: Record<string, DayCheckIns> = {};
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** The check-in that fits the time of day: morning until 3 PM, evening after. */
export const checkInForNow = (now = new Date()): CheckInKind =>
  now.getHours() < 15 ? 'morning' : 'evening';

/** Local calendar day, e.g. "2026-11-30". */
export function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** JSON turns Dates into strings; turn them back (time answers, completedAt). */
function revive(value: unknown): unknown {
  if (typeof value === 'string' && ISO_DATE.test(value)) return new Date(value);
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v)]));
  }
  return value;
}

function prune(entries: Record<string, DayCheckIns>) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - KEEP_DAYS);
  const oldest = dayKey(cutoff);
  return Object.fromEntries(Object.entries(entries).filter(([day]) => day >= oldest));
}

/** Reads saved check-ins once at startup. */
export async function loadCheckIns() {
  const saved = await loadJson<Record<string, DayCheckIns>>(KEY);
  if (saved) log = prune(revive(saved) as Record<string, DayCheckIns>);
  notify();
}

export function saveCheckIn(record: CheckInRecord) {
  const day = dayKey(record.completedAt);
  log = { ...log, [day]: { ...log[day], [record.kind]: record } };
  notify();
  void saveJson(KEY, prune(log));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const today = () => log[dayKey(new Date())] ?? EMPTY;

/** All saved days, outside React (history.ts merges them into the nights). */
export const getCheckInLog = () => log;

/** Today's check-ins (morning and evening). */
export function useCheckIns() {
  return useSyncExternalStore(subscribe, today, today);
}

/** All saved days, keyed by calendar day. */
export function useCheckInLog() {
  return useSyncExternalStore(
    subscribe,
    () => log,
    () => log,
  );
}
