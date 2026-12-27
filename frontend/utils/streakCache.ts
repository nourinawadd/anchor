// The last Focus Streak the server sent, kept on the device so the home
// screen can show it while offline (docs/gamification.md: "When offline, the
// app shows the last streak the server sent"). Never worked out locally.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isFocusStreak, type FocusStreak } from './streak';

const KEY = 'anchor.lastStreak';

export async function loadCachedStreak(): Promise<FocusStreak | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
    return isFocusStreak(v) ? v : null;
  } catch { return null; }
}

export function saveCachedStreak(s: FocusStreak) {
  AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});
}

export function clearCachedStreak() {
  AsyncStorage.removeItem(KEY).catch(() => {});
}
