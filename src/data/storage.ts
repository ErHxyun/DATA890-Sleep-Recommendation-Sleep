/**
 * Small persistent key-value store for things that should survive an app restart (profile,
 * tour seen, theme). AsyncStorage keeps them on the device on iOS and in localStorage on the
 * web. Every call swallows storage errors: losing a preference must never break the app.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'sleep-app:';

export async function loadJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export async function saveJson(key: string, value: unknown) {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Not saved; the in-memory value still covers this session.
  }
}

export async function removeKey(key: string) {
  try {
    await AsyncStorage.removeItem(PREFIX + key);
  } catch {
    // Nothing to do.
  }
}
