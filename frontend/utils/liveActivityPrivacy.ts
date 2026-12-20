// "Hide session names on Lock Screen & Watch" — a device-only preference.
// The Live Activity shows on the Lock Screen and the Apple Watch Smart Stack,
// where anyone nearby can read it without unlocking. When this is on, the
// activity gets a generic name instead of the session's real one.
import AsyncStorage from '@react-native-async-storage/async-storage';

const HIDE_NAMES_KEY = 'liveActivity.hideSessionNames';
export const GENERIC_SESSION_NAME = 'Focus session';

export async function isHideSessionNamesEnabled(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(HIDE_NAMES_KEY)) === 'true';
  } catch {
    return false;
  }
}

export async function setHideSessionNamesEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(HIDE_NAMES_KEY, enabled ? 'true' : 'false');
}

/** The name to put on the Live Activity for a session called `name`. */
export async function liveActivityName(name: string): Promise<string> {
  return (await isHideSessionNamesEnabled()) ? GENERIC_SESSION_NAME : name;
}
