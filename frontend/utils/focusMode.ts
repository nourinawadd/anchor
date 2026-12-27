// Focus Modes: pure logic shared by the session screens (docs/focus-modes.md).
// No React / React Native imports so it runs under `node --test`
// (utils/focusMode.test.ts).

export type FocusMode = 'EASY' | 'MEDIUM' | 'STRICT' | 'HARD';
export type StrikeReason = 'LEFT_APP' | 'ENDED_EARLY' | 'TOO_MANY_ATTEMPTS';

/** The mode a first-time user gets when no blocked apps are set up (see initialFocusMode). */
export const DEFAULT_FOCUS_MODE: FocusMode = 'EASY';
/** AsyncStorage key for the last mode picked on New Session. */
export const FOCUS_MODE_STORAGE_KEY = 'anchor.focusMode';
/** AsyncStorage key for the "left a Strict session" marker (see App.reconcileOrphans). */
export const STRICT_AWAY_STORAGE_KEY = 'anchor.strictAway';

export type ModeOption = {
  key: FocusMode;
  label: string;
  description: string;
};

export const MODES: readonly ModeOption[] = [
  { key: 'EASY',   label: 'Easy',   description: 'No apps blocked. End any time.' },
  { key: 'MEDIUM', label: 'Medium', description: 'Your chosen apps are blocked. End any time.' },
  { key: 'HARD',   label: 'Hard',
    description: 'Apps stay blocked until the end. Only your NFC tag ends it early. 3 tries to open a blocked app is a strike.' },
  { key: 'STRICT', label: 'Strict',
    description: 'Stay in Anchor. Leaving for more than 10 s or ending early is a strike.' },
];

/** The modes New Session offers. Hard is hidden where it can't work (see hardAvailable). */
export const pickableModes = (hard: boolean): readonly ModeOption[] =>
  hard ? MODES : MODES.filter(m => m.key !== 'HARD');

/** Hard needs the iOS shield extensions, a phone with NFC and a registered tag. */
export function hardAvailable(i: { lockReady: boolean; nfc: boolean; tags: number }): boolean {
  return i.lockReady && i.nfc && i.tags > 0;
}

/** A stored or passed value as a FocusMode, or null when it isn't one. */
export function parseFocusMode(v: unknown): FocusMode | null {
  return v === 'EASY' || v === 'MEDIUM' || v === 'STRICT' || v === 'HARD' ? v : null;
}

/**
 * The mode New Session opens with: the last one the user picked on this
 * device; the first time, Medium when blocked apps are already set up
 * (Screen Time access plus at least one app, category or site), else Easy.
 * A saved Hard counts only while Hard is offered.
 */
export function initialFocusMode(saved: unknown, blockedAppsReady: boolean, hard = false): FocusMode {
  const mode = parseFocusMode(saved);
  if (mode && (mode !== 'HARD' || hard)) return mode;
  return blockedAppsReady ? 'MEDIUM' : DEFAULT_FOCUS_MODE;
}

export type MediumIssue = 'NO_ACCESS' | 'NO_APPS';

/**
 * Why a Medium or Hard session can't start yet, or null when it can. Both need
 * Screen Time access and at least one blocked app. Where Screen Time doesn't
 * exist (not iOS) there is nothing to set up, so it never blocks the start.
 */
export function mediumStartIssue(i: {
  supported: boolean;
  status: string;            // ScreenTimeAuthStatus
  blockedCount: number;      // apps + categories + sites selected
}): MediumIssue | null {
  if (!i.supported) return null;
  if (i.status !== 'approved') return 'NO_ACCESS';
  if (i.blockedCount <= 0) return 'NO_APPS';
  return null;
}

/**
 * Whether the mode blocks apps: Medium and Hard. A
 * session with no mode (made before Focus Modes, or by an older build) keeps
 * the old behaviour: shielded.
 */
export function shieldsApps(mode: FocusMode | null | undefined): boolean {
  return mode == null || mode === 'MEDIUM' || mode === 'HARD';
}

// The Strict leave-the-app rule (deadline, lock, strike) lives in
// utils/presence.ts: strictDeadline / decideStrictAbsence.

/** One line for the result screen and History. */
export function strikeMessage(reason: StrikeReason | null | undefined): string {
  if (reason === 'TOO_MANY_ATTEMPTS') return 'You tried to open a blocked app 3 times.';
  return reason === 'LEFT_APP'
    ? 'You left Anchor for more than 10 seconds.'
    : 'You ended a Strict session early.';
}

/** Short mode name for labels ("Strict"), or '' for no mode. */
export function modeLabel(mode: FocusMode | null | undefined): string {
  return MODES.find(m => m.key === mode)?.label ?? '';
}

/**
 * Whether stopping early needs the NFC tag. Hard always does; Easy, Medium and
 * Strict never do. A session with no mode, started before Focus
 * Modes, keeps the old rule: a registered tag is needed to stop.
 */
export function tagNeededToStop(mode: FocusMode | null | undefined, hasTag: boolean): boolean {
  return mode === 'HARD' || (hasTag && mode == null);
}

/**
 * The strike to show when the server's answer isn't available (offline, or
 * the session never reached the server). Same rule as the server: a Strict
 * session that isn't completed is a strike, ENDED_EARLY unless a reason is
 * known; a Hard one only at the attempt limit.
 */
export function localStrike(
  mode: FocusMode | null | undefined,
  status: 'COMPLETED' | 'ABANDONED',
  reason: StrikeReason | null,
): { reason: StrikeReason } | null {
  if (mode === 'HARD') return reason === 'TOO_MANY_ATTEMPTS' ? { reason } : null;
  if (mode !== 'STRICT' || status === 'COMPLETED') return null;
  return { reason: reason ?? 'ENDED_EARLY' };
}
