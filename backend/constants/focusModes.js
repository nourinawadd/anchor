// Focus Modes — see docs/focus-modes.md for the full rules.
//
//   EASY    no blocked apps; ending early is allowed, no strike.
//   MEDIUM  blocked apps;    ending early is allowed, no strike.
//   STRICT  no blocked apps, but the user must stay on the session screen.
//           Leaving the app (>10 s, outside a break) or ending early is a strike.
//   HARD    not built yet — refused by the API.
//
// A session created without a mode (older app builds) stores focusMode: null
// and keeps the pre-Focus-Modes behaviour: blockApps as sent, never a strike.

export const FOCUS_MODE = Object.freeze({
  EASY:   'EASY',
  MEDIUM: 'MEDIUM',
  STRICT: 'STRICT',
  HARD:   'HARD',
});

/** Modes POST /api/sessions accepts today. HARD is refused with a clear message. */
export const ACCEPTED_FOCUS_MODES = Object.freeze([FOCUS_MODE.EASY, FOCUS_MODE.MEDIUM, FOCUS_MODE.STRICT]);

/** Why a session got a strike. The app may send one; the server decides. */
export const STRIKE_REASON = Object.freeze({
  LEFT_APP:    'LEFT_APP',
  ENDED_EARLY: 'ENDED_EARLY',
});

export const STRIKE_REASONS = Object.freeze(Object.values(STRIKE_REASON));

/** Whether a mode blocks apps. Only MEDIUM does. */
export function modeBlocksApps(mode) {
  return mode === FOCUS_MODE.MEDIUM;
}

/** Whether a session in this mode can end with a strike. Only STRICT today. */
export function modeAllowsStrikes(mode) {
  return mode === FOCUS_MODE.STRICT;
}
