// Focus Streak rules (docs/gamification.md, section 1 and "Build decisions").
// The streak is worked out from session history by services/streak/engine.js;
// these constants are the only knobs.

/**
 * Release day of the Focus Streak rules. Days before it keep the old rule (any
 * completed session counts, no freezes), so nobody's streak drops when this
 * ships. The 15-minute minimum and freezes apply from this day on.
 *
 * Set in the past on purpose: Anchor has no users yet, so the new rules apply to
 * the test history at once. With real users it must be on or after the day the
 * backend is deployed, or a short session on an earlier day would stop counting.
 */
export const STREAK_RELEASE_DATE = '2026-12-01';

/** Weeks run Saturday to Friday (0 = Sunday … 6 = Saturday). */
export const WEEK_START_WEEKDAY = 6;

/** A focus day needs one completed session with at least this much focus time… */
export const MIN_FOCUS_SEC = 15 * 60;
/**
 * …less this tolerance: the clock can report a few seconds less than planned,
 * so a completed 15-minute session always counts. Same 60 s the server already
 * allows between client and server clocks (routes/sessions.js).
 */
export const FOCUS_TOLERANCE_SEC = 60;

/** Focus seconds a completed session needs to make its day a focus day. */
export const QUALIFYING_FOCUS_SEC = MIN_FOCUS_SEC - FOCUS_TOLERANCE_SEC;

/** One freeze for every 7 consecutive focus days (Daily mode only). */
export const FREEZE_EVERY = 7;
/** At most 2 freezes held at once. */
export const MAX_FREEZES = 2;

export const STREAK_MODE = Object.freeze({ DAILY: 'DAILY', WEEKLY: 'WEEKLY' });
export const STREAK_MODES = Object.values(STREAK_MODE);

/** Weekly target: focus days per week, 1 to 7. */
export const WEEKLY_TARGET_MIN = 1;
export const WEEKLY_TARGET_MAX = 7;
export const WEEKLY_TARGET_DEFAULT = 5;

/**
 * Milestones in Weekly mode (Steady Week, Moored, Back in the Water) count
 * only weeks whose goal is at least this many focus days, so a 1-day goal
 * can't earn Steady Week from a single session. The streak itself still
 * counts every week that met its goal.
 */
export const MILESTONE_MIN_WEEKLY_TARGET = 5;

export const DEFAULT_STREAK_RULE = Object.freeze({
  mode: STREAK_MODE.DAILY, weeklyTarget: WEEKLY_TARGET_DEFAULT,
});

/** Whether a completed session's focus seconds make its day a focus day. */
export function qualifiesForStreak(focusSec) {
  return typeof focusSec === 'number' && focusSec >= QUALIFYING_FOCUS_SEC;
}
