// Focus Modes — see docs/focus-modes.md for the full rules.
//
//   EASY    no blocked apps; ending early is allowed, no strike.
//   MEDIUM  blocked apps;    ending early is allowed, no strike.
//   STRICT  no blocked apps, but the user must stay on the session screen.
//           Leaving the app (>10 s, outside a break) or ending early is a strike.
//   HARD    blocked apps until the planned end. Ending early needs the user's
//           NFC tag (no strike). The 3rd attempt to open a blocked app is a
//           strike, and the apps stay blocked until the planned end.
//           Needs a registered NFC tag to start.
//
// A session created without a mode (older app builds) stores focusMode: null
// and keeps the pre-Focus-Modes behaviour: blockApps as sent, never a strike.

export const FOCUS_MODE = Object.freeze({
  EASY:   'EASY',
  MEDIUM: 'MEDIUM',
  STRICT: 'STRICT',
  HARD:   'HARD',
});

/** Modes POST /api/sessions accepts. */
export const ACCEPTED_FOCUS_MODES = Object.freeze([FOCUS_MODE.EASY, FOCUS_MODE.MEDIUM, FOCUS_MODE.STRICT, FOCUS_MODE.HARD]);

/** Why a session got a strike. The server decides, except TOO_MANY_ATTEMPTS: the phone counts those. */
export const STRIKE_REASON = Object.freeze({
  LEFT_APP:          'LEFT_APP',            // Strict
  ENDED_EARLY:       'ENDED_EARLY',         // Strict
  TOO_MANY_ATTEMPTS: 'TOO_MANY_ATTEMPTS',   // Hard
});

export const STRIKE_REASONS = Object.freeze(Object.values(STRIKE_REASON));

/** Hard: the attempt that fails the session ("Attempt 3 of 3"). */
export const HARD_MAX_ATTEMPTS = 3;

/** Whether a mode blocks apps. MEDIUM and HARD do. */
export function modeBlocksApps(mode) {
  return mode === FOCUS_MODE.MEDIUM || mode === FOCUS_MODE.HARD;
}

/** Whether a session in this mode can end with a strike. STRICT and HARD. */
export function modeAllowsStrikes(mode) {
  return mode === FOCUS_MODE.STRICT || mode === FOCUS_MODE.HARD;
}
