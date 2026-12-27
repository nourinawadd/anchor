// After a Hard strike the apps stay blocked until the planned end, unless the
// user scans their own NFC tag (docs/focus-modes.md, "Hard").
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { endHardLock, getHardLock, isHardLockReady } from 'anchor-screen-time';
import { strikeLockEnd } from './hardLock';
import { hMedium, hSuccess, hWarning } from './haptics';
import { initNFC, readTag } from './nfc';

/** The session whose strike left the apps blocked. */
const STRIKE_LOCK_KEY = 'anchor.strikeLock';

/** Call once a Hard session has ended with a strike, never before. */
export const rememberStrikeLock = (sessionId: string) =>
  AsyncStorage.setItem(STRIKE_LOCK_KEY, sessionId).catch(() => {});

/** When the apps unblock (ms), or null when no strike is blocking them. */
export async function getStrikeLockEnd(): Promise<number | null> {
  if (!isHardLockReady()) return null;
  try {
    return strikeLockEnd(await getHardLock(), await AsyncStorage.getItem(STRIKE_LOCK_KEY), Date.now());
  } catch {
    return null;
  }
}

let scanning = false;

/**
 * Scan a tag and, if it's one of the user's, unblock the apps. The strike
 * stays. The attempts are left alone too: they may still have to be sent.
 */
export async function unlockStrikeWithTag(userTagUids: string[]): Promise<boolean> {
  if (scanning) return false;
  scanning = true;
  hMedium();
  try {
    let uid: string;
    try {
      await initNFC();
      uid = await readTag();
    } catch {
      return false;   // the user closed the iOS scan sheet, or it timed out
    }
    if (!userTagUids.includes(uid)) {
      hWarning();
      Alert.alert(
        'Apps still blocked',
        userTagUids.length > 0
          ? "This tag isn't registered to your account."
          : "Your tags haven't loaded. Check your connection and try again.",
      );
      return false;
    }
    // Look again: only ever lift the lock the strike left.
    if (await getStrikeLockEnd() !== null) await endHardLock();
    await AsyncStorage.removeItem(STRIKE_LOCK_KEY).catch(() => {});
    hSuccess();
    return true;
  } catch {
    Alert.alert('Apps still blocked', "Your apps couldn't be unblocked. Try again.");
    return false;
  } finally {
    scanning = false;
  }
}
