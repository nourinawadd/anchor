import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

// Strict focus mode helpers (see ios/AnchorAppPresenceModule.swift).
interface AnchorAppPresenceNativeModule {
  startMonitoring():     void;
  stopMonitoring():      void;
  lastLockAtMs():        number;
  beginBackgroundTask(): Promise<void>;
  endBackgroundTask():   Promise<void>;
}

const noopModule: AnchorAppPresenceNativeModule = {
  startMonitoring:     () => {},
  stopMonitoring:      () => {},
  lastLockAtMs:        () => 0,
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

export const beginBackgroundTask = () => native.beginBackgroundTask().catch(() => {});
export const endBackgroundTask   = () => native.endBackgroundTask().catch(() => {});
