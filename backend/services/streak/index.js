// Focus Streak service: loads a user's session history once (one aggregation)
// and hands it to the pure engine (./engine.js). Every place that returns a
// streak goes through here: session end, both session deletes, the analytics
// summary, GET /api/streak, the streak-at-risk notification and the coach.
import mongoose from 'mongoose';
import Session, { actualSecOf } from '../../models/Session.js';
import User from '../../models/User.js';
import { shiftDateStr, userDayOf } from '../../utils/datetime.js';
import { STREAK_RELEASE_DATE, QUALIFYING_FOCUS_SEC, DEFAULT_STREAK_RULE } from '../../constants/streak.js';
import { computeStreak, applyRuleChange, previewRuleChange } from './engine.js';

export { weekStartOf, nextWeekStart } from './engine.js';

// Focus seconds of a session, as actualSecOf() reads it (seconds field, else
// the legacy minutes field). Only used on COMPLETED rows.
const FOCUS_SEC = {
  $ifNull: ['$actualDurationSec', { $multiply: ['$timerState.actualDuration', 60] }],
};

const toObjectId = (id) => (id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id)));

/**
 * The whole history the streak needs, in one query: per local day, how many
 * completed sessions, how many of those reach the 15-minute rule, and (for
 * yesterday only) whether a session that started then is still running.
 * "Today" is the user's day in their settings zone, never earlier than in a
 * zone they left in the last 24 hours (utils/datetime.js userDayOf).
 * Returns { days: Map<dateStr, {completed, qualifies, active}>, today, yesterday }.
 */
export async function loadStreakDays(userId, user, now = new Date()) {
  const today     = userDayOf(user, now, now);
  const yesterday = shiftDateStr(today, -1);
  const rows = await Session.aggregate([
    { $match: {
      userId: toObjectId(userId),
      $or: [{ status: 'COMPLETED' }, { status: 'ACTIVE', dateStr: yesterday }],
    } },
    { $group: {
      _id:       '$dateStr',
      completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
      qualifies: { $sum: { $cond: [
        { $and: [{ $eq: ['$status', 'COMPLETED'] }, { $gte: [FOCUS_SEC, QUALIFYING_FOCUS_SEC] }] }, 1, 0,
      ] } },
      active:    { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
    } },
  ]);
  const days = new Map(rows.map(r => [r._id, { completed: r.completed, qualifies: r.qualifies, active: r.active }]));
  return { days, today, yesterday };
}

/** Engine input for a user from loaded days. */
function engineInput(user, { days, today, yesterday }) {
  const openDays = [today];
  if (days.get(yesterday)?.active) openDays.push(yesterday);
  return {
    days,
    openDays,
    rules:         plainRules(user),
    today,
    releaseDate:   STREAK_RELEASE_DATE,
    seenThrough:   user.streakState?.freezeNotesSeenThrough ?? null,
    storedLongest: { days: user.streakState?.longestDays ?? 0, weeks: user.streakState?.longestWeeks ?? 0 },
  };
}

/**
 * Engine input for a user without the day history (rules, release day, stored
 * longest…), for callers that build the days themselves (services/milestones).
 */
export function streakRulesInput(user, { now = new Date() } = {}) {
  const today = userDayOf(user, now, now);
  const { days, openDays, ...rest } = engineInput(user, { days: new Map(), today, yesterday: shiftDateStr(today, -1) });
  return rest;
}

function plainRules(user) {
  return (user.streakRuleHistory ?? []).map(r => ({
    mode: r.mode, weeklyTarget: r.weeklyTarget, effectiveFrom: r.effectiveFrom, setAt: r.setAt ?? null,
  }));
}

/** Raise the stored longest streaks if this replay went higher. Never lowers. */
async function persistLongest(user, status) {
  const s = user.streakState ?? {};
  if (status.longestDays <= (s.longestDays ?? 0) && status.longestWeeks <= (s.longestWeeks ?? 0)) return;
  await User.updateOne(
    { _id: user._id },
    { $max: { 'streakState.longestDays': status.longestDays, 'streakState.longestWeeks': status.longestWeeks } },
  );
}

/**
 * The user's streak now. `persist` (default true) raises the stored longest
 * streaks; read-only callers (the coach, the cron) pass false.
 */
export async function getStreakStatus(user, { now = new Date(), persist = true } = {}) {
  const loaded = await loadStreakDays(user._id, user, now);
  const status = computeStreak(engineInput(user, loaded));
  if (persist) await persistLongest(user, status);
  return status;
}

/**
 * Same, for callers that only have the id and zone (the coach tools).
 * Read-only. Without a user doc, the default rules apply.
 */
export async function getStreakStatusById(userId, { tz = 'UTC', now = new Date() } = {}) {
  const user = await User.findById(userId).select('settings streakRuleHistory streakState timezoneChange').lean()
    ?? { _id: userId, settings: { timezone: tz } };
  return getStreakStatus(user, { now, persist: false });
}

/**
 * After a session ended: the streak, and whether this session extended it
 * (the streak with it is higher than without it). One history load: the
 * "without" replay takes the session back out of its day.
 */
export async function streakAfterSessionEnd(user, session, { now = new Date() } = {}) {
  const loaded = await loadStreakDays(user._id, user, now);
  const after = computeStreak(engineInput(user, loaded));
  await persistLongest(user, after);

  let extended = false;
  if (session.status === 'COMPLETED') {
    const days = new Map(loaded.days);
    const e = days.get(session.dateStr);
    if (e) {
      const sec = actualSecOf(session) ?? 0;
      days.set(session.dateStr, {
        ...e,
        completed: e.completed - 1,
        qualifies: e.qualifies - (sec >= QUALIFYING_FOCUS_SEC ? 1 : 0),
      });
    }
    const before = computeStreak(engineInput(user, { ...loaded, days }));
    extended = after.unit === before.unit && after.current > before.current;
  }
  return { status: after, extended };
}

/** What the streak would become with this mode / target. */
export async function previewStreakRule(user, requested, { now = new Date() } = {}) {
  const loaded = await loadStreakDays(user._id, user, now);
  return previewRuleChange({ ...engineInput(user, loaded), requested: fillRule(user, requested) });
}

/** A partial choice ({mode} or {weeklyTarget}) filled from the user's last choice. */
function fillRule(user, requested) {
  return {
    mode:         requested.mode ?? user.settings?.streakMode ?? DEFAULT_STREAK_RULE.mode,
    weeklyTarget: requested.weeklyTarget ?? user.settings?.weeklyTarget ?? DEFAULT_STREAK_RULE.weeklyTarget,
  };
}

/**
 * Record a mode / target choice. It starts next Saturday (see applyRuleChange):
 * a second choice before then replaces it, choosing the current rule cancels it.
 * Returns the update fragments to $set on the user, and the change made.
 */
export function streakRuleUpdate(user, requested, { now = new Date() } = {}) {
  const day  = userDayOf(user, now, now);
  const want = fillRule(user, requested);
  const { rules, change, startsOn } = applyRuleChange(plainRules(user), want, day, now);
  return {
    set: {
      'settings.streakMode':   want.mode,
      'settings.weeklyTarget': want.weeklyTarget,
      streakRuleHistory:       rules,
    },
    change,
    startsOn,
  };
}

/** Mark the freeze notes the user has seen (default: every one shown now). */
export async function markFreezeNotesSeen(user, through, { now = new Date() } = {}) {
  let seen = through;
  if (!seen) {
    const status = await getStreakStatus(user, { now, persist: false });
    const dates = status.freezeUsesUnseen.map(u => u.date).sort();
    seen = dates[dates.length - 1];
  }
  const prev = user.streakState?.freezeNotesSeenThrough ?? null;
  if (seen && (!prev || seen > prev)) {
    await User.updateOne({ _id: user._id }, { $set: { 'streakState.freezeNotesSeenThrough': seen } });
  }
  return seen ?? prev;
}
