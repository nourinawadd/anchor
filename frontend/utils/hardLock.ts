// Hard mode: when the apps are blocked, and when attempts give a strike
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

/** A tap counts in Hard unless it was made in a break that unlocked the apps ([from, until]). */
export const countsInHard = (ms: number, openBreaks: [number, number][]): boolean =>
  !openBreaks.some(([from, until]) => ms >= from && ms < until);

/**
 * Hard's attempts so far, and whether they give the strike. The phone decides
 * this: the attempts are never sent. `openBreaks` are the breaks that unlocked
 * the apps, [from, until]: a tap in one doesn't count.
 */
export function hardAttempts(
  timesMs: number[], openBreaks: [number, number][] = [],
): { count: number; limitReached: boolean } {
  const count = timesMs.filter(t => countsInHard(t, openBreaks)).length;
  return { count, limitReached: count >= HARD_MAX_ATTEMPTS };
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
