// Focus Streak engine (docs/gamification.md §1 + "Build decisions → Focus
// Streak"). Pure: no database, no clock. The service (./index.js) loads the
// session history once and passes it in; tests call these functions directly.
//
// The streak, freezes and freeze uses are never stored as running counters:
// they are replayed from the history every time, so deleting a session or
// sending an offline one late corrects everything. Only the longest streaks
// are kept as high-water marks (they are never lowered).
import { shiftDateStr, diffDays, weekdayOfDateStr } from '../../utils/datetime.js';
import {
  STREAK_MODE, DEFAULT_STREAK_RULE, WEEK_START_WEEKDAY, FREEZE_EVERY, MAX_FREEZES,
  MILESTONE_MIN_WEEKLY_TARGET,
} from '../../constants/streak.js';

// ─── Weeks ───────────────────────────────────────────────────────────────────

/** First day (Saturday) of the week `dateStr` falls in. */
export function weekStartOf(dateStr) {
  const back = (weekdayOfDateStr(dateStr) - WEEK_START_WEEKDAY + 7) % 7;
  return shiftDateStr(dateStr, -back);
}

/** Last day (Friday) of the week `dateStr` falls in. */
export function weekEndOf(dateStr) {
  return shiftDateStr(weekStartOf(dateStr), 6);
}

/** The next week start strictly after `dateStr` (on a Saturday: 7 days later). */
export function nextWeekStart(dateStr) {
  return shiftDateStr(weekStartOf(dateStr), 7);
}

// ─── Rules ───────────────────────────────────────────────────────────────────

/** Normalize a rule: Daily ignores the target, but keeps it for display. */
function asRule(r) {
  return {
    mode:         r?.mode === STREAK_MODE.WEEKLY ? STREAK_MODE.WEEKLY : STREAK_MODE.DAILY,
    weeklyTarget: r?.weeklyTarget ?? DEFAULT_STREAK_RULE.weeklyTarget,
  };
}

/** Two rules judge days the same way (Daily ignores the weekly target). */
export function sameRule(a, b) {
  return a.mode === b.mode
    && (a.mode === STREAK_MODE.DAILY || a.weeklyTarget === b.weeklyTarget);
}

/** History sorted by effectiveFrom (ties: the later setting wins). */
function sortRules(rules) {
  return [...(rules ?? [])]
    .filter(r => r?.effectiveFrom)
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || a.i - b.i);
}

/** The rule in effect on `dateStr`: the last one that started on or before it. */
export function ruleAt(rules, dateStr) {
  let rule = DEFAULT_STREAK_RULE;
  for (const r of sortRules(rules)) {
    if (r.effectiveFrom <= dateStr) rule = r; else break;
  }
  return asRule(rule);
}

/** A change chosen but not started yet (effectiveFrom after today), or null. */
export function pendingRule(rules, today) {
  const future = sortRules(rules).filter(r => r.effectiveFrom > today);
  const last = future[future.length - 1];
  return last ? { ...asRule(last), startsOn: last.effectiveFrom } : null;
}

// ─── Engine ──────────────────────────────────────────────────────────────────

/**
 * Replay the history and return the streak as of `today`.
 *
 * @param {object}   p
 * @param {Map<string,{completed?:any, qualifies?:any}>} p.days
 *   Local days with sessions: `completed` = a completed session of any length,
 *   `qualifies` = a completed session long enough for the 15-minute rule.
 * @param {Set<string>|string[]} [p.openDays]  Days that haven't ended: today,
 *   and yesterday while a session that started yesterday is still running.
 *   An open day is never missed; it counts as soon as it's a focus day.
 * @param {Array<{mode,weeklyTarget,effectiveFrom}>} [p.rules]  Dated history.
 * @param {string}   p.today        User-local YYYY-MM-DD.
 * @param {string}   p.releaseDate  First day of the new rules.
 * @param {string}   [p.seenThrough]  Freeze uses on or before it were seen.
 * @param {{days?:number, weeks?:number}} [p.storedLongest]  High-water marks.
 */
export function computeStreak(input) {
  return replayStreak(input).status;
}

/** A lost or rebuilt streak "counts" for Back in the Water at this length. */
export const COMEBACK_THRESHOLD = Object.freeze({ days: 3, weeks: 1 });

/**
 * computeStreak, plus what Milestones need from the same replay:
 * `comeback.lost`: a streak at least `comebackThreshold` long (in its unit)
 * was reset by a missed day or week (freezes used up included; a mode
 * recount is not a loss); `comeback.rebuilt`: after such a loss, a streak
 * reached the threshold again.
 * In Weekly mode both only count weeks whose goal is at least
 * `milestoneMinWeeklyTarget` focus days (constants/streak.js).
 * `milestoneWeeks`: { current, longest }, the weekly streak counting only those
 * weeks (Steady Week and Moored in Weekly mode).
 * Returns { status, comeback: { lost, rebuilt }, milestoneWeeks }.
 */
export function replayStreak({
  days, openDays = [], rules = [], today, releaseDate, seenThrough = null, storedLongest = {},
  comebackThreshold = COMEBACK_THRESHOLD, milestoneMinWeeklyTarget = MILESTONE_MIN_WEEKLY_TARGET,
}) {
  const open = openDays instanceof Set ? openDays : new Set(openDays);
  const isFocus = (d) => {
    const e = days.get(d);
    if (!e) return false;
    return d >= releaseDate ? Boolean(e.qualifies) : Boolean(e.completed);
  };
  const focusCount = (from, to) => {
    let n = 0;
    for (let d = from; d <= to; d = shiftDateStr(d, 1)) if (isFocus(d)) n++;
    return n;
  };

  let longestDays  = storedLongest.days  ?? 0;
  let longestWeeks = storedLongest.weeks ?? 0;

  const focusDays = [...days.keys()].filter(d => d <= today && isFocus(d)).sort();
  const start = focusDays[0];

  let rule      = ruleAt(rules, start ?? today);
  let current   = 0;
  let freezes   = 0;
  let earn      = 0;      // focus days toward the next freeze
  let runStart  = null;   // first day of the current Daily run
  let uses      = [];     // freeze uses in the current run
  let weekCount = 0;      // focus days so far in the week being walked
  let weekMet   = false;  // that week already counted (Weekly)

  let lost      = false;  // Back in the Water: a long enough streak was lost…
  let rebuilt   = false;  // …and a long enough one was built after it
  const threshold = () => (rule.mode === STREAK_MODE.WEEKLY ? comebackThreshold.weeks : comebackThreshold.days);
  // Weeks in a row met with a goal of at least milestoneMinWeeklyTarget days:
  // what Milestones count in Weekly mode (a lower goal's weeks restart it).
  const bigGoal = (r) => r.weeklyTarget >= milestoneMinWeeklyTarget;
  let mWeeks        = 0;
  let longestMWeeks = 0;
  // The streak as Milestones count it, in the current unit.
  const counted = () => (rule.mode === STREAK_MODE.WEEKLY ? mWeeks : current);

  // Only a miss resets: mode recounts set `current` directly.
  const reset = () => {
    if (counted() >= threshold()) lost = true;
    current = 0; earn = 0; runStart = null; uses = []; mWeeks = 0;
  };

  if (start) {
    for (let d = start; d <= today; d = shiftDateStr(d, 1)) {
      const isWeekStart = weekdayOfDateStr(d) === WEEK_START_WEEKDAY;
      if (isWeekStart) { weekCount = 0; weekMet = false; }

      // ── Rule boundary (a new rule starts today; always a Saturday) ────────
      const next = ruleAt(rules, d);
      if (!sameRule(next, rule)) {
        const prev = shiftDateStr(d, -1);
        if (rule.mode === STREAK_MODE.DAILY && next.mode === STREAK_MODE.WEEKLY) {
          // Weeks in a row that met the new target, back to the week the
          // current Daily run started in. A broken streak starts at 0.
          let n = 0;
          if (current > 0 && runStart) {
            for (let end = prev; end >= runStart; end = shiftDateStr(end, -7)) {
              if (focusCount(shiftDateStr(end, -6), end) >= next.weeklyTarget) n++;
              else break;
            }
          }
          current = n;
          if (n === 0) uses = [];
          longestWeeks = Math.max(longestWeeks, current);
          mWeeks = bigGoal(next) ? n : 0;
          longestMWeeks = Math.max(longestMWeeks, mWeeks);
          weekMet = !isWeekStart && weekCount >= next.weeklyTarget;
        } else if (rule.mode === STREAK_MODE.WEEKLY && next.mode === STREAK_MODE.DAILY) {
          // Focus days in a row up to the end of the last Weekly week.
          let n = 0;
          let first = null;
          if (current > 0) {
            let d2 = prev;
            if (open.has(d2) && !isFocus(d2)) d2 = shiftDateStr(d2, -1);
            for (; isFocus(d2); d2 = shiftDateStr(d2, -1)) { n++; first = d2; }
          }
          current  = n;
          runStart = first;
          earn     = 0;
          mWeeks   = 0;
          if (n === 0) uses = [];
          longestDays = Math.max(longestDays, current);
        } else if (rule.mode === STREAK_MODE.WEEKLY) {
          // Target change only: the weeks already counted keep counting.
          weekMet = !isWeekStart && weekCount >= next.weeklyTarget;
        }
        rule = next;
      }

      const focus  = isFocus(d);
      const isOpen = open.has(d);
      if (focus) weekCount++;

      if (rule.mode === STREAK_MODE.DAILY) {
        if (focus) {
          if (current === 0) runStart = d;
          current++;
          longestDays = Math.max(longestDays, current);
          if (d >= releaseDate) {
            earn++;
            if (earn >= FREEZE_EVERY) {
              earn = 0;
              if (freezes < MAX_FREEZES) freezes++;
            }
          }
        } else if (isOpen || current === 0) {
          // Still open, or nothing to lose.
          if (current === 0) earn = 0;
        } else if (d >= releaseDate && freezes > 0) {
          // A freeze day keeps the streak alive, adds nothing, and leaves the
          // count toward the next freeze where it was.
          freezes--;
          uses.push({ date: d, streak: current });
        } else {
          reset();
        }
      } else {
        // Weekly: a week counts as soon as its target is reached.
        if (focus && !weekMet && weekCount >= rule.weeklyTarget) {
          weekMet = true;
          current++;
          longestWeeks = Math.max(longestWeeks, current);
          mWeeks = bigGoal(rule) ? mWeeks + 1 : 0;
          longestMWeeks = Math.max(longestMWeeks, mWeeks);
        }
        const weekEnds = d === weekEndOf(d);
        if (weekEnds && !weekMet && !isOpen) reset();
      }

      if (lost && counted() >= threshold()) rebuilt = true;
    }
  }

  // Rule now in effect (no focus day ever → never walked).
  rule = ruleAt(rules, today);
  const unit = rule.mode === STREAK_MODE.WEEKLY ? 'weeks' : 'days';
  const wStart = weekStartOf(today);

  const status = {
    current,
    unit,
    mode:         rule.mode,
    weeklyTarget: rule.weeklyTarget,
    longest:      unit === 'weeks' ? longestWeeks : longestDays,
    longestDays,
    longestWeeks,
    freezes,
    maxFreezes:   MAX_FREEZES,
    // "A freeze kept your N-day streak alive": only while the streak lives.
    freezeUsesUnseen: current > 0
      ? uses.filter(u => !seenThrough || u.date > seenThrough)
      : [],
    todayIsFocusDay: isFocus(today),
    week: {
      start:     wStart,
      end:       shiftDateStr(wStart, 6),
      focusDays: focusCount(wStart, today),
      target:    rule.mode === STREAK_MODE.WEEKLY ? rule.weeklyTarget : null,
      daysLeft:  diffDays(today, shiftDateStr(wStart, 6)) + 1,   // today included
    },
    pendingChange: pendingRule(rules, today),
  };
  return {
    status,
    comeback: { lost, rebuilt },
    milestoneWeeks: { current: mWeeks, longest: longestMWeeks },
  };
}

// ─── Rule changes ────────────────────────────────────────────────────────────

/**
 * Apply a mode / target choice to the history. A change starts on the next
 * Saturday. Choosing again before then replaces the waiting change; choosing
 * the rule already in effect cancels it.
 * Returns { rules, change: 'NEW'|'REPLACED'|'CANCELLED'|'NONE', startsOn }.
 */
export function applyRuleChange(rules, requested, today, setAt = null) {
  const want    = asRule(requested);
  const active  = ruleAt(rules, today);
  const pending = pendingRule(rules, today);
  const kept    = (rules ?? []).filter(r => r.effectiveFrom <= today);

  if (sameRule(want, active)) {
    return { rules: kept, change: pending ? 'CANCELLED' : 'NONE', startsOn: null };
  }
  if (pending && sameRule(want, pending)) {
    return { rules, change: 'NONE', startsOn: pending.startsOn };
  }
  const startsOn = nextWeekStart(today);
  return {
    rules:    [...kept, { mode: want.mode, weeklyTarget: want.weeklyTarget, effectiveFrom: startsOn, setAt }],
    change:   pending ? 'REPLACED' : 'NEW',
    startsOn,
  };
}

/**
 * What the streak would become if the user chose `requested` now: the change
 * is applied as it would be, and the streak is read on the day it starts,
 * assuming the user keeps having a focus day every remaining day until then
 * ("if you keep going"). With no change it's the streak as it stands.
 */
export function previewRuleChange({ requested, ...input }) {
  const { rules, change, startsOn } = applyRuleChange(input.rules, requested, input.today);
  if (!startsOn) {
    const now = computeStreak({ ...input, rules });
    return { change, startsOn: null, current: now.current, unit: now.unit, mode: now.mode, weeklyTarget: now.weeklyTarget };
  }
  const days = new Map(input.days);
  for (let d = input.today; d < startsOn; d = shiftDateStr(d, 1)) {
    if (!days.get(d)?.qualifies) days.set(d, { completed: 1, qualifies: 1 });
  }
  const then = computeStreak({ ...input, days, rules, today: startsOn, openDays: [startsOn] });
  return { change, startsOn, current: then.current, unit: then.unit, mode: then.mode, weeklyTarget: then.weeklyTarget };
}
