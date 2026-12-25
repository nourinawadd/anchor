// Focus Modes: pure logic shared by the session screens (docs/focus-modes.md).
// No React / React Native imports so it runs under `node --test`
// (utils/focusMode.test.ts).

export type FocusMode = 'EASY' | 'MEDIUM' | 'STRICT';
export type StrikeReason = 'LEFT_APP' | 'ENDED_EARLY';

export const DEFAULT_FOCUS_MODE: FocusMode = 'MEDIUM';
/** AsyncStorage key for the last mode picked on New Session. */
export const FOCUS_MODE_STORAGE_KEY = 'anchor.focusMode';
/** AsyncStorage key for the "left a Strict session" marker (see App.reconcileOrphans). */
export const STRICT_AWAY_STORAGE_KEY = 'anchor.strictAway';

/** How long a Strict session may be left before it ends with a strike. */
export const STRICT_GRACE_MS = 10_000;
/** A lock reported this long before the app saw itself leave still counts:
 *  iOS can deliver the lock signal just before the background transition. */
export const LOCK_SLACK_MS = 3_000;

export type ModeOption = {
  key: FocusMode | 'HARD';
  label: string;
  description: string;
  available: boolean;
};

export const MODES: readonly ModeOption[] = [
  { key: 'EASY',   label: 'Easy',   available: true,  description: 'No apps blocked. End any time.' },
  { key: 'MEDIUM', label: 'Medium', available: true,  description: 'Your chosen apps are blocked. End any time.' },
  { key: 'STRICT', label: 'Strict', available: true,
    description: 'Stay in Anchor. Leaving for more than 10 s or ending early is a strike.' },
  { key: 'HARD',   label: 'Hard',   available: false, description: 'Coming soon.' },
];

/** A stored or passed value as a FocusMode, or null when it isn't one. */
export function parseFocusMode(v: unknown): FocusMode | null {
  return v === 'EASY' || v === 'MEDIUM' || v === 'STRICT' ? v : null;
}

/**
 * Whether the Screen Time shield is applied. Only Medium blocks apps. A
 * session with no mode (made before Focus Modes, or by an older build) keeps
 * the old behaviour: shielded.
 */
export function shieldsApps(mode: FocusMode | null | undefined): boolean {
  return mode == null || mode === 'MEDIUM';
}

export type AbsenceInput = {
  leftAtMs: number;            // when the app went to the background
  nowMs: number;               // when this is checked
  lockAtMs: number | null;     // last device lock seen by the native module (null = none)
  /** Leaving is allowed until this instant: the end of the break running when
   *  the user left. null = no break (or a paused one, which never ends). */
  freeUntilMs: number | null;
  /** All focus is done at this instant (the session completes by itself), so
   *  being away after it is fine. null = not known / not running. */
  focusEndsAtMs: number | null;
  graceMs?: number;
};

export type AbsenceResult =
  | { strike: true; endedAtMs: number }
  | { strike: false; deadlineMs: number | null };

/**
 * Strict mode: did this absence earn a strike? Away time counts from when the
 * user left, or from the end of the break they left during. A device lock
 * before the grace ran out means the phone was locked, not left (a lock after
 * that doesn't undo a strike already earned). More than `graceMs` away is a
 * strike, ended at the moment the grace ran out. Returns the deadline still
 * to come otherwise (null when no strike can happen).
 */
export function strictAbsence(i: AbsenceInput): AbsenceResult {
  const grace = i.graceMs ?? STRICT_GRACE_MS;
  const awayFrom = Math.max(i.leftAtMs, i.freeUntilMs ?? i.leftAtMs);
  const deadline = awayFrom + grace;
  if (i.lockAtMs != null && i.lockAtMs >= i.leftAtMs - LOCK_SLACK_MS && i.lockAtMs <= deadline)
    return { strike: false, deadlineMs: null };
  if (i.focusEndsAtMs != null && deadline >= i.focusEndsAtMs) return { strike: false, deadlineMs: null };
  if (i.nowMs > deadline) return { strike: true, endedAtMs: deadline };
  return { strike: false, deadlineMs: deadline };
}

/** One line for the result screen and History. */
export function strikeMessage(reason: StrikeReason | null | undefined): string {
  return reason === 'LEFT_APP'
    ? 'You left Anchor for more than 10 seconds.'
    : 'You ended a Strict session early.';
}

/** Short mode name for labels ("Strict"), or '' for no mode. */
export function modeLabel(mode: FocusMode | null | undefined): string {
  return MODES.find(m => m.key === mode)?.label ?? '';
}
