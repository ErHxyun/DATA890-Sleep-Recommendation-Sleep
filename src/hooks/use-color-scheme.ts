import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

import { loadJson, removeKey, saveJson } from '@/data/storage';

export type AppColorScheme = 'light' | 'dark';
/** What the person picked in Settings: follow the phone, or always light / dark. */
export type ColorSchemePreference = 'system' | AppColorScheme;

/**
 * The app's appearance. Follows the phone's light / dark setting unless the person picks one in
 * Settings; that choice is remembered on the device (and in the browser).
 */
const STORAGE_KEY = 'color-scheme';

const systemScheme = (): AppColorScheme =>
  Platform.OS !== 'web' && Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';

let scheme: AppColorScheme = systemScheme();
let preference: ColorSchemePreference = 'system';
let listening = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function followSystem() {
  if (Platform.OS !== 'web') Appearance.setColorScheme('auto');
  scheme = systemScheme();
  if (!listening && Platform.OS !== 'web') {
    listening = true;
    // e.g. the phone switching to dark mode at night.
    Appearance.addChangeListener(({ colorScheme }) => {
      if (preference !== 'system') return;
      scheme = colorScheme === 'dark' ? 'dark' : 'light';
      notify();
    });
  }
}

function apply(next: ColorSchemePreference) {
  preference = next;
  if (next === 'system') {
    followSystem();
  } else {
    scheme = next;
    // Native system UI (keyboard, alerts) follows the app's choice rather than the device's.
    if (Platform.OS !== 'web') Appearance.setColorScheme(next);
  }
  notify();
}

export function setColorSchemePreference(next: ColorSchemePreference) {
  apply(next);
  if (next === 'system') void removeKey(STORAGE_KEY);
  else void saveJson(STORAGE_KEY, next);
}

/** Restores the saved choice. Called once after mount so server and client first render match. */
export async function restoreColorScheme() {
  const saved = await loadJson<AppColorScheme>(STORAGE_KEY);
  apply(saved === 'light' || saved === 'dark' ? saved : 'system');
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useColorScheme(): AppColorScheme {
  return useSyncExternalStore(
    subscribe,
    () => scheme,
    () => 'light',
  );
}

export function useColorSchemePreference(): ColorSchemePreference {
  return useSyncExternalStore(
    subscribe,
    () => preference,
    () => 'system',
  );
}
