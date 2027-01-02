import type { ComponentType } from 'react';
import { requireNativeModule, requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import { Platform, type ViewProps } from 'react-native';

export type ScreenTimeAuthStatus =
  | 'notDetermined'
  | 'denied'
  | 'approved'
  | 'unknown'
  | 'unsupported';

export interface ScreenTimeSelectionSummary {
  applicationCount: number;
  categoryCount:    number;
  webDomainCount:   number;
}

/** A Hard session's lock. Times are ms since 1970. */
export interface HardLock {
  sessionKey: string;
  endsAtMs:   number;
}

/** Taps on the shield's button during one session. */
export interface ShieldAttempts {
  sessionKey: string;
  attemptsMs: number[];
  /**
   * What each tap was on, in the same order: an opaque text for
   * BlockedTargetLabel, '' when unknown. Missing in older builds. Never send it
   * to a server (docs/gamification.md §2).
   */
  targets?: string[];
}

interface AnchorScreenTimeNativeModule {
  getAuthorizationStatus(): Promise<ScreenTimeAuthStatus>;
  requestAuthorization():   Promise<ScreenTimeAuthStatus>;
  presentPicker():          Promise<ScreenTimeSelectionSummary | null>;
  getSelectionSummary():    Promise<ScreenTimeSelectionSummary | null>;
  hasSelection():           Promise<boolean>;
  clearSelection():         Promise<void>;
  applyShield():            Promise<void>;
  clearShield():            Promise<void>;
  setHardLock(sessionKey: string, endsAtMs: number, breaks: [number, number][]): Promise<void>;
  endHardLock():            Promise<void>;
  getHardLock():            Promise<HardLock | null>;
  beginAttempts(sessionKey: string, maxAttempts: number | null): Promise<void>;
  getAttempts():            Promise<ShieldAttempts | null>;
  endAttempts():            Promise<void>;
  /** Missing in builds made before Settings → Appearance. */
  setAppearance?(look: 'light' | 'dark' | null): Promise<void>;
}

const noopModule: AnchorScreenTimeNativeModule = {
  getAuthorizationStatus: async () => 'unsupported',
  requestAuthorization:   async () => 'unsupported',
  presentPicker:          async () => null,
  getSelectionSummary:    async () => null,
  hasSelection:           async () => false,
  clearSelection:         async () => {},
  applyShield:            async () => {},
  clearShield:            async () => {},
  setHardLock:            async () => { throw new Error('Hard mode needs the iOS Screen Time extensions.'); },
  endHardLock:            async () => {},
  getHardLock:            async () => null,
  beginAttempts:          async () => {},
  getAttempts:            async () => null,
  endAttempts:            async () => {},
};

let nativeLoadError: Error | null = null;

function loadNative(): AnchorScreenTimeNativeModule {
  if (Platform.OS !== 'ios') return noopModule;
  try {
    return requireNativeModule<AnchorScreenTimeNativeModule>('AnchorScreenTime');
  } catch (err) {
    nativeLoadError = err instanceof Error ? err : new Error(String(err));
    console.warn(
      '[anchor-screen-time] native module not available — shield will be a no-op.',
      nativeLoadError.message,
    );
    return noopModule;
  }
}

const native: AnchorScreenTimeNativeModule = loadNative();

export const isSupported   = (): boolean => Platform.OS === 'ios';
export const isNativeReady = (): boolean => Platform.OS === 'ios' && nativeLoadError === null;
export const getLoadError  = (): Error | null => nativeLoadError;

export const getAuthorizationStatus = () => native.getAuthorizationStatus();
export const requestAuthorization   = () => native.requestAuthorization();
export const presentPicker          = () => native.presentPicker();
export const getSelectionSummary    = () => native.getSelectionSummary();
export const hasSelection           = () => native.hasSelection();
export const clearSelection         = () => native.clearSelection();
export const applyShield            = () => native.applyShield();
export const clearShield            = () => native.clearShield();

// ── Hard mode (docs/focus-modes.md, "Hard") ──
// The lock has its own shield: applyShield / clearShield never touch it, and it
// outlives the app. After a strike it ends by itself, or with the user's tag
// (utils/strikeLock.ts).

/** Whether this build has the Hard lock and the shield extensions. */
export const isHardLockReady = (): boolean =>
  isNativeReady() && typeof native.setHardLock === 'function';

/**
 * Block the selected apps until `endsAtMs` (under 23 h away), except during
 * `breaks` ([fromMs, untilMs]). Call it again with the same key whenever the
 * plan changes: it replaces the whole plan. Rejects with ERR_LOCK_ACTIVE while
 * another session's lock is still running.
 */
export const setHardLock = (sessionKey: string, endsAtMs: number, breaks: [number, number][]) =>
  native.setHardLock(sessionKey, endsAtMs, breaks);
/** Unblock now: ended with the NFC tag, completed, or the tag scanned after a strike. */
export const endHardLock  = () => native.endHardLock();
export const getHardLock  = () => native.getHardLock();

/** Count shield taps for a session. `maxAttempts` null = no limit (Medium). */
export const beginAttempts = (sessionKey: string, maxAttempts: number | null) =>
  native.beginAttempts(sessionKey, maxAttempts);
export const getAttempts   = () => native.getAttempts();
/** Stop counting. After a Hard strike, skip it: the shield still shows "Strike". */
export const endAttempts   = () => native.endAttempts();

/** The blocked-app screen's look; null follows the phone. */
export const setShieldAppearance = async (look: 'light' | 'dark' | null) => { await native.setAppearance?.(look); };

/**
 * The icon and name of a blocked app, category or site, drawn by iOS: the app
 * can't read them. null in a build without it.
 */
export const BlockedTargetLabel: ComponentType<ViewProps & { target: string }> | null =
  Platform.OS === 'ios' && requireOptionalNativeModule('AnchorBlockedLabel')
    ? requireNativeViewManager('AnchorBlockedLabel')
    : null;

export function summaryTotal(s: ScreenTimeSelectionSummary | null | undefined): number {
  if (!s) return 0;
  return s.applicationCount + s.categoryCount + s.webDomainCount;
}

export function formatSummary(s: ScreenTimeSelectionSummary | null | undefined): string {
  if (!s || summaryTotal(s) === 0) return 'None selected';
  const parts: string[] = [];
  if (s.applicationCount > 0) parts.push(`${s.applicationCount} app${s.applicationCount === 1 ? '' : 's'}`);
  if (s.categoryCount    > 0) parts.push(`${s.categoryCount} categor${s.categoryCount === 1 ? 'y' : 'ies'}`);
  if (s.webDomainCount   > 0) parts.push(`${s.webDomainCount} site${s.webDomainCount === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
