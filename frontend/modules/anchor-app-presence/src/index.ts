import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

// Strict focus mode helpers (see ios/AnchorAppPresenceModule.swift).

/** Raw facts from the native side. Times are ms since 1970, 0 = never. */
interface NativeFacts {
  monitoring:       boolean;
  lockSignal:       boolean;   // the "lock complete" listener is registered
  passcode:         number;    // 1 set, 0 none, -1 unknown
  lockAtMs:         number;
  lockEarliestAtMs: number;
  dataLockAtMs:     number;
  backgroundAtMs:   number;
  foregroundAtMs:   number;
  observedUntilMs:  number;
  terminatedAtMs:   number;
}

interface AnchorAppPresenceNativeModule {
  startMonitoring():     void;
  stopMonitoring():      void;
  lastLockAtMs():        number;
  getFacts():            NativeFacts;
  beginBackgroundTask(): Promise<void>;
  endBackgroundTask():   Promise<void>;
}

const NO_FACTS: NativeFacts = {
  monitoring: false, lockSignal: false, passcode: -1,
  lockAtMs: 0, lockEarliestAtMs: 0, dataLockAtMs: 0,
  backgroundAtMs: 0, foregroundAtMs: 0, observedUntilMs: 0, terminatedAtMs: 0,
};

const noopModule: AnchorAppPresenceNativeModule = {
  startMonitoring:     () => {},
  stopMonitoring:      () => {},
  lastLockAtMs:        () => 0,
  getFacts:            () => NO_FACTS,
  beginBackgroundTask: async () => {},
  endBackgroundTask:   async () => {},
};

let nativeLoadError: Error | null = null;

function loadNative(): AnchorAppPresenceNativeModule {
  if (Platform.OS !== 'ios') return noopModule;
  try {
    return requireNativeModule<AnchorAppPresenceNativeModule>('AnchorAppPresence');
  } catch (err) {
    nativeLoadError = err instanceof Error ? err : new Error(String(err));
    console.warn(
      '[anchor-app-presence] native module not available — lock detection is off.',
      nativeLoadError.message,
    );
    return noopModule;
  }
}

const native: AnchorAppPresenceNativeModule = loadNative();

/** Whether lock detection works (iOS, with the module in this build). */
export const isNativeReady = (): boolean => Platform.OS === 'ios' && nativeLoadError === null;

export const startMonitoring = () => native.startMonitoring();
export const stopMonitoring  = () => native.stopMonitoring();

/** Last device lock seen (ms since 1970), or null if none was ever seen. */
export function lastLockAtMs(): number | null {
  try {
    const v = native.lastLockAtMs();
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

/** What the device reported, with "never" as null. See utils/presence.ts. */
export type PresenceFacts = {
  /** The native module is in this build (false in Expo Go or on Android). */
  nativeReady:      boolean;
  /** Monitoring is on, and the "lock complete" listener registered. */
  lockSignal:       boolean;
  /** Whether a passcode is set; null when iOS won't say. */
  passcodeSet:      boolean | null;
  /** Last lock signal delivered (the lock happened at or before this). */
  lockAtMs:         number | null;
  /** Earliest the last lock can have happened: lockAtMs, unless it was
   *  delivered after the app had been suspended. */
  lockEarliestAtMs: number | null;
  /** Last protectedDataWillBecomeUnavailable (public; passcode only, ~10 s late). */
  dataLockAtMs:     number | null;
  backgroundAtMs:   number | null;
  foregroundAtMs:   number | null;
  /** The app ran without a break from backgroundAtMs until this moment. */
  observedUntilMs:  number | null;
  /** Last time iOS said Anchor was about to close (swiped away while running). */
  terminatedAtMs:   number | null;
};

const orNull = (v: unknown): number | null => (typeof v === 'number' && v > 0 ? v : null);

export function getFacts(): PresenceFacts {
  let f: NativeFacts = NO_FACTS;
  try { f = native.getFacts() ?? NO_FACTS; } catch { /* keep NO_FACTS */ }
  const lockAtMs = orNull(f.lockAtMs);
  return {
    nativeReady:      isNativeReady(),
    lockSignal:       !!f.monitoring && !!f.lockSignal,
    passcodeSet:      f.passcode === 1 ? true : f.passcode === 0 ? false : null,
    lockAtMs,
    lockEarliestAtMs: orNull(f.lockEarliestAtMs) ?? lockAtMs,
    dataLockAtMs:     orNull(f.dataLockAtMs),
    backgroundAtMs:   orNull(f.backgroundAtMs),
    foregroundAtMs:   orNull(f.foregroundAtMs),
    observedUntilMs:  orNull(f.observedUntilMs),
    terminatedAtMs:   orNull(f.terminatedAtMs),
  };
}

export const beginBackgroundTask = () => native.beginBackgroundTask().catch(() => {});
export const endBackgroundTask   = () => native.endBackgroundTask().catch(() => {});
