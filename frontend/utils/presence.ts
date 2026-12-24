// Strict mode lock detection: what happened while Anchor wasn't on screen
// (docs/focus-modes.md, "Lock detection"). Pure logic with no React Native
// imports, so it runs under `node --test` (utils/presence.test.ts). The
// facts come from the native module `anchor-app-presence` (getFacts).
//
// Results:
//   stayed:  Anchor never went to the background: Control Center,
//            Notification Center, Face ID, or a glance at the app switcher.
//   locked:  the screen locked as Anchor went to the background (within
//            3 s), i.e. the phone was locked from Anchor. Leaving for another
//            app first and locking later is not "locked" (Strict loophole).
//   left:    Anchor went to the background, no lock came in the window, and
//            the detector was watching the whole time; or the user closed
//            Anchor (swiped it away in the app switcher) with no lock first.
//   unknown: anything else. Never guess "left".

export type PresenceResult = 'stayed' | 'locked' | 'left' | 'unknown';

/** How long after leaving the absence is watched (the Strict grace): no lock by then means "left". */
export const LOCK_WINDOW_MS = 10_000;
/**
 * A lock counts only this long after Anchor went to the background: locking
 * from Anchor sends both at about the same moment. A later lock means the user
 * went to another app first; unlocking would put them straight back in it, so
 * it doesn't cover the absence (by default; see lockWindowEndMs).
 */
export const LOCK_FROM_ANCHOR_MS = 3_000;
/** A lock reported this long before the background switch still counts:
 *  iOS can send the lock signal a moment before the app reaches the background. */
export const LOCK_SLACK_MS = 3_000;
/** The public signal (protectedDataWillBecomeUnavailable) comes about 10 s after the lock. */
export const DATA_LOCK_DELAY_MS = 15_000;
/** The native side ticks once a second while it watches in the background. */
export const COVERAGE_SLACK_MS = 2_500;
/**
 * Whether the fast lock signal can be trusted on a phone with no passcode.
 * Off until tested on a real iPhone (TESTING.md, lock detection): while off,
 * an absence with no lock on such a phone is "unknown", never "left".
 */
export const TRUST_LOCK_WITHOUT_PASSCODE = false;
/**
 * Whether a lock that happens while iOS has paused Anchor is always delivered
 * (late) when Anchor comes back. If so, coming back with no lock delivered
 * proves there was no lock, even for long absences (a Strict break). Off
 * until tested on a real iPhone (TESTING.md): while off, an absence longer
 * than the ~30 s Anchor is watched is "unknown".
 */
export const TRUST_LOCK_DELIVERY_AFTER_PAUSE = false;

/** The parts of the native facts (anchor-app-presence getFacts) used here. */
export type PresenceFacts = {
  nativeReady:      boolean;
  lockSignal:       boolean;
  passcodeSet:      boolean | null;
  lockAtMs:         number | null;
  lockEarliestAtMs: number | null;
  dataLockAtMs:     number | null;
  backgroundAtMs:   number | null;
  observedUntilMs:  number | null;
  /** iOS said Anchor was about to close: sent when the user swipes a running
   *  app away, not when iOS kills a paused app or it crashes. */
  terminatedAtMs:   number | null;
};

export type AbsenceInput = {
  /** When Anchor stopped being active ('inactive' or 'background'). */
  startedAtMs: number;
  /** When it was active again; null = not back (yet). */
  returnedAtMs: number | null;
  /** Anchor was closed before it came back (seen at the next launch). */
  closed: boolean;
  /** When this is checked. */
  nowMs: number;
  facts: PresenceFacts;
  /** Watched until this instant: no lock and no return by then is "left".
   *  Default: 10 s after the background switch. */
  windowEndMs?: number;
  /** A lock until this instant counts. Default: 3 s after the background
   *  switch (locked from Anchor). Strict passes the deadline when the user
   *  left during a break, since anything goes until the break ends. */
  lockWindowEndMs?: number;
};

// FOLLOW-UP (decided Dec 2026, after the Focus Modes PR; docs/focus-modes.md
// "Follow-ups"): a lock currently covers the whole absence, so locking from
// Anchor and then unlocking straight into another app (a notification, the
// camera, Notification Center) is never a strike. Record unlocks natively
// (anchor-app-presence) so a lock only lasts until the next unlock, then the
// usual grace applies. In the same native build: time on a phone call
// (CallKit CXCallObserver) should be "unknown" (no strike), not "left".

export type AbsenceVerdict = {
  result: PresenceResult;
  /** When Anchor went to the background (or, closed from the app switcher,
   *  when it stopped being active). null when it never left. */
  leftAtMs: number | null;
  /** One line for the test screen. */
  why: string;
};

const secs = (ms: number) => `${Math.round(ms / 100) / 10} s`;

export function classifyAbsence(i: AbsenceInput): AbsenceVerdict {
  const f = i.facts;

  if (!f.nativeReady || !f.lockSignal) {
    return { result: 'unknown', leftAtMs: null, why: 'Lock detection is not running in this build.' };
  }

  // Background and close times belong to this absence only if they're not older.
  const bg = f.backgroundAtMs != null && f.backgroundAtMs >= i.startedAtMs - 1_000 ? f.backgroundAtMs : null;
  const closedByUser = i.closed && f.terminatedAtMs != null && f.terminatedAtMs >= i.startedAtMs - 1_000;

  if (bg == null) {
    // Locking always reaches the background, so this was never a lock.
    if (closedByUser) {
      return { result: 'left', leftAtMs: i.startedAtMs, why: 'Anchor was swiped away in the app switcher.' };
    }
    if (i.closed) {
      return { result: 'unknown', leftAtMs: null, why: 'Anchor stopped without closing normally (a crash?).' };
    }
    return { result: 'stayed', leftAtMs: null, why: 'Anchor never went to the background.' };
  }

  // The part of the absence that decides: from leaving until the window ends,
  // the user came back, or now, whichever is first.
  const until = Math.min(i.windowEndMs ?? bg + LOCK_WINDOW_MS, i.returnedAtMs ?? Infinity, i.nowMs);
  // A lock counts only up to here: by default, as Anchor went to the background.
  const lockUntil = Math.min(i.lockWindowEndMs ?? bg + LOCK_FROM_ANCHOR_MS, until);

  // Fast signal ("lock complete"). The lock happened between lockEarliestAtMs
  // and lockAtMs: the two differ when it was delivered after iOS had paused Anchor.
  const fastLock = f.lockAtMs != null && f.lockAtMs >= bg - LOCK_SLACK_MS;
  if (fastLock) {
    if (f.lockAtMs! <= lockUntil) {
      return { result: 'locked', leftAtMs: bg, why: `Locked ${secs(Math.max(0, f.lockAtMs! - bg))} after leaving.` };
    }
    const earliest = f.lockEarliestAtMs ?? f.lockAtMs!;
    if (earliest <= lockUntil) {
      return { result: 'unknown', leftAtMs: bg, why: 'A lock was reported late (iOS had paused Anchor), so it may have been in time.' };
    }
    // Otherwise the lock came too late: the user left first, then locked.
  }

  // Public signal: only with a passcode, about 10 s after the lock. Only used
  // when the fast signal saw no lock at all; when it did, it's the exact time.
  if (!fastLock && f.dataLockAtMs != null && f.dataLockAtMs >= bg - LOCK_SLACK_MS
      && f.dataLockAtMs <= lockUntil + DATA_LOCK_DELAY_MS) {
    return { result: 'locked', leftAtMs: bg, why: 'Locked (protected data signal).' };
  }

  // Closed by the user (swiped away) with no lock before it: they left.
  if (closedByUser) {
    return { result: 'left', leftAtMs: bg, why: `Anchor was swiped away ${secs(Math.max(0, f.terminatedAtMs! - bg))} after leaving.` };
  }

  // No lock. Only "left" when a lock would certainly have been seen.
  const passcodeOk = f.passcodeSet === true || (f.passcodeSet === false && TRUST_LOCK_WITHOUT_PASSCODE);
  if (!passcodeOk) {
    return {
      result: 'unknown', leftAtMs: bg,
      why: f.passcodeSet === false ? 'No passcode: a lock may not be reported.' : "iOS didn't say whether a passcode is set.",
    };
  }
  // Watched the whole time, or back in the same process with late delivery trusted.
  const watched = (f.observedUntilMs != null && f.observedUntilMs >= until - COVERAGE_SLACK_MS)
    || (TRUST_LOCK_DELIVERY_AFTER_PAUSE && i.returnedAtMs != null && !i.closed);
  if (!watched) {
    return { result: 'unknown', leftAtMs: bg, why: 'iOS paused or closed Anchor before the window ended.' };
  }
  const awayMs = (i.returnedAtMs ?? i.nowMs) - bg;
  if (fastLock) {
    return { result: 'left', leftAtMs: bg, why: `Left, then locked ${secs(Math.max(0, f.lockAtMs! - bg))} later (too late to count).` };
  }
  return { result: 'left', leftAtMs: bg, why: `Left for ${secs(Math.max(0, awayMs))} with no lock.` };
}

// ─── Strict mode: what an absence means for the session ──────────────────────

/** How long a Strict session may be left during focus before it's a strike. */
export const STRICT_GRACE_MS = 10_000;
/** After a break the user left during ends, they have this long to come back. */
export const STRICT_AFTER_BREAK_GRACE_MS = 60_000;

/**
 * When the user must be back. Left during focus: 10 s after leaving. Left
 * during a running break: 60 s after that break ends.
 */
export function strictDeadline(leftAtMs: number, freeUntilMs: number | null): { deadlineMs: number; graceMs: number } {
  const onBreak = freeUntilMs != null && freeUntilMs > leftAtMs;
  const graceMs = onBreak ? STRICT_AFTER_BREAK_GRACE_MS : STRICT_GRACE_MS;
  return { deadlineMs: (onBreak ? freeUntilMs! : leftAtMs) + graceMs, graceMs };
}

export type StrictAbsenceInput = {
  /** When Anchor stopped being active ('inactive' or 'background'); default leftAtMs. */
  startedAtMs?: number;
  /** When Anchor went to the background: the grace counts from here. */
  leftAtMs: number;
  nowMs: number;
  /** Back in Anchor (same process); null = not back. */
  returnedAtMs: number | null;
  /** Checked at the next launch: Anchor was closed meanwhile. The launch
   *  itself counts as coming back. */
  closed: boolean;
  /** End of the break running when the user left; null = none (or paused:
   *  a paused break never ends, so it gives no free time). */
  freeUntilMs: number | null;
  /** All focus is done by then (the session completes by itself); null = not known. */
  focusEndsAtMs: number | null;
  facts: PresenceFacts;
};

export type StrictDecision =
  /** End the session with a LEFT_APP strike, ended at endedAtMs. */
  | { kind: 'strike'; endedAtMs: number }
  /** Not decided yet: check again at untilMs. `wouldStrike`: the user has
   *  left (no lock) as far as can be seen, so a warning is fair. */
  | { kind: 'wait'; untilMs: number; wouldStrike: boolean }
  /** No strike for this absence; stop watching it. */
  | { kind: 'fine'; reason: 'back' | 'stayed' | 'locked' | 'unknown' | 'focus-done' };

/**
 * Strict mode (docs/focus-modes.md): did this absence earn a strike?
 * - Back before the deadline: fine.
 * - Phone locked from Anchor (or, left during a break, before the deadline):
 *   fine (that time counts as focus). Left for another app, then locked: not.
 * - Unknown (the detector can't tell): fine, no strike.
 * - Left past the deadline: strike, ended at the deadline.
 * - All focus done before the deadline: fine (the session completes).
 */
export function decideStrictAbsence(i: StrictAbsenceInput): StrictDecision {
  const { deadlineMs } = strictDeadline(i.leftAtMs, i.freeUntilMs);
  if (i.focusEndsAtMs != null && deadlineMs >= i.focusEndsAtMs) return { kind: 'fine', reason: 'focus-done' };

  const backAtMs = i.returnedAtMs ?? (i.closed ? i.nowMs : null);
  if (backAtMs != null && backAtMs <= deadlineMs) return { kind: 'fine', reason: 'back' };

  // Left during a break: anything goes until it ends, so a lock up to the
  // deadline counts. Left during focus: only a lock from Anchor (the default).
  const onBreak = i.freeUntilMs != null && i.freeUntilMs > i.leftAtMs;
  const v = classifyAbsence({
    startedAtMs: Math.min(i.startedAtMs ?? i.leftAtMs, i.leftAtMs), returnedAtMs: i.returnedAtMs, closed: i.closed,
    nowMs: i.nowMs, facts: i.facts, windowEndMs: deadlineMs,
    ...(onBreak ? { lockWindowEndMs: deadlineMs } : {}),
  });
  const stillOpen = backAtMs == null && i.nowMs <= deadlineMs;
  switch (v.result) {
    case 'locked': return { kind: 'fine', reason: 'locked' };
    case 'stayed': return { kind: 'fine', reason: 'stayed' };
    case 'unknown':
      return stillOpen ? { kind: 'wait', untilMs: deadlineMs, wouldStrike: false } : { kind: 'fine', reason: 'unknown' };
    case 'left':
      return stillOpen ? { kind: 'wait', untilMs: deadlineMs, wouldStrike: true } : { kind: 'strike', endedAtMs: deadlineMs };
  }
}
