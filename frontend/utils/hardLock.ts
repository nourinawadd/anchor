// Hard mode: when the apps are blocked, and which attempts are still to send
// (docs/focus-modes.md, "Hard"). Pure, so it runs under `node --test`.

export const HARD_MAX_ATTEMPTS = 3;

export type HardPlan = {
  endsAtMs: number;             // the planned end: when all focus is done
  breaks: [number, number][];   // [from, until] of each break that unlocks apps
};

/**
 * The lock for a Hard session as it stands now, or null once all focus is done.
 * Paused, no break is open: a paused break never ends, so it would unlock the
 * apps for free.
 */
export function hardLockPlan(i: {
  nowMs: number;
  running: boolean;
  focusLeftSecs: number;          // left in this focus phase (or frozen by a Custom Break)
  pomo?: {
    phase: 'focus' | 'break';
    breakLeftSecs: number;        // in a break: what's left of it
    round: number; maxRounds: number;
    focusSecs: number; breakSecs: number;
  };
  customBreak?: { leftSecs: number; unlocks: boolean } | null;
  plannedBreakSecs?: number;      // Custom Breaks still to come
}): HardPlan | null {
  const breaks: [number, number][] = [];
  let t = i.nowMs;

  if (i.pomo) {
    // Pomodoro runs on the clock and every break unlocks apps, so all of them
    // are known now, even if iOS suspends Anchor. The last round's break comes
    // after all the focus: the lock is over by then.
    const { phase, breakLeftSecs, maxRounds, focusSecs, breakSecs } = i.pomo;
    let round = i.pomo.round;
    const addBreak = (secs: number) => {
      breaks.push([t, t + secs * 1000]);
      t += secs * 1000;
    };
    if (phase === 'focus') {
      t += i.focusLeftSecs * 1000;
    } else {
      if (round >= maxRounds) return null;
      addBreak(breakLeftSecs);
      t += focusSecs * 1000;
      round += 1;
    }
    for (; round < maxRounds; round++) {
      addBreak(breakSecs);
      t += focusSecs * 1000;
    }
  } else {
    if (i.customBreak) {
      const until = t + i.customBreak.leftSecs * 1000;
      if (i.customBreak.unlocks) breaks.push([t, until]);
      t = until;
    }
    if (i.focusLeftSecs <= 0) return null;
    t += (i.focusLeftSecs + (i.plannedBreakSecs ?? 0)) * 1000;
  }

  if (t <= i.nowMs) return null;
  return { endsAtMs: t, breaks: i.running ? breaks : [] };
}

export type AttemptReply = { hardAttempts?: { attempts: number; limitReached: boolean } | null };

/**
 * Send the attempts the server doesn't have yet, oldest first. Stops at the
 * first one that can't be delivered; one the server refuses (the session is
 * over) is not sent again. `limitReached` is the server's answer when it gave
 * one, else the count on the phone.
 */
export async function sendAttempts(
  timesMs: number[],
  alreadySent: number,
  post: (timeMs: number) => Promise<AttemptReply>,
  isRetryable: (e: unknown) => boolean,
): Promise<{ sent: number; unsent: number[]; limitReached: boolean }> {
  let sent = Math.min(alreadySent, timesMs.length);
  let last: AttemptReply | null = null;
  while (sent < timesMs.length) {
    try {
      last = await post(timesMs[sent]);
    } catch (e) {
      if (isRetryable(e)) break;
    }
    sent += 1;
  }
  const unsent = timesMs.slice(sent);
  const answer = unsent.length === 0 ? last?.hardAttempts : null;
  return { sent, unsent, limitReached: answer ? answer.limitReached : timesMs.length >= HARD_MAX_ATTEMPTS };
}

/**
 * When a strike's lock ends, or null when there's nothing the tag may unblock.
 * Only a lock whose session has already ended with a strike counts: any other
 * belongs to a session that's still running, and that one ends in its own screen.
 */
export function strikeLockEnd(
  lock: { sessionKey: string; endsAtMs: number } | null,
  strikeSessionId: string | null,
  nowMs: number,
): number | null {
  return lock && lock.sessionKey === strikeSessionId && lock.endsAtMs > nowMs ? lock.endsAtMs : null;
}

/** "3:45 PM", in the phone's own format. */
export const clockTime = (ms: number): string =>
  new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
