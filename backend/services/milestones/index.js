// Milestones (docs/gamification.md §4 + "Build decisions → Milestones").
// The server decides them; the app only shows them.
//
// - Checked at every session end (routes/sessions.js) against the whole
//   history; each one is saved once per user (unique index) and never taken
//   away, even when its sessions are deleted.
// - The first check for a user (a session end or GET /api/milestones) also
//   unlocks what the past history had already earned, marked fromHistory so the
//   app doesn't announce it. "Past" means finished sessions that didn't end
//   through the milestone check (Session.afterMilestonesRelease unset), so two
//   first sessions ending together still sort old from new correctly.
import Milestone from '../../models/Milestone.js';
import Session from '../../models/Session.js';
import User from '../../models/User.js';
import { streakRulesInput } from '../streak/index.js';
import { MILESTONES, milestoneByKey } from './definitions.js';
import { factsFromSessions } from './facts.js';
import { countRememberedCards } from './recallCards.js';

const SESSION_FIELDS = {
  status: 1, dateStr: 1, startedAt: 1, endedAt: 1, createdAt: 1,
  actualDurationSec: 1, 'timerState.actualDuration': 1, nfcTagUid: 1, afterMilestonesRelease: 1,
};

/** The sessions milestones are judged on, in one query. */
function loadSessions(userId) {
  return Session.find(
    { userId, status: { $in: ['COMPLETED', 'ABANDONED', 'ACTIVE'] } },
    SESSION_FIELDS,
  ).lean();
}

/** Facts for these sessions. `user` is as loaded at the start of the request. */
async function factsFor(user, sessions, now) {
  return factsFromSessions(sessions, {
    streakInput:           streakRulesInput(user, { now }),
    recallCardsRemembered: await countRememberedCards(user._id),
  });
}

const earnedKeys = (facts) => MILESTONES.filter(m => m.evaluate(facts).earned).map(m => m.key);

/**
 * Save these keys for the user, each only if not saved yet. Returns the keys
 * this call inserted. Racing callers can't both insert one: the unique index
 * turns the loser's upsert into an update (or a duplicate-key error).
 */
export async function saveEarned(userId, keys, fields) {
  const inserted = [];
  for (const key of keys) {
    try {
      const res = await Milestone.updateOne(
        { userId, key },
        { $setOnInsert: { userId, key, ...fields } },
        { upsert: true },
      );
      if (res.upsertedCount === 1) inserted.push(key);
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
  }
  return inserted;
}

/**
 * First check only: unlock what the past history earned, quietly. Safe to run
 * twice at once (both save the same keys; $setOnInsert keeps the first).
 */
async function ensureHistoryUnlocked(user, sessions, now) {
  if (user.milestonesCheckedAt) return;
  const past = sessions.filter(s => !s.afterMilestonesRelease && s.status !== 'ACTIVE');
  if (past.length) {
    const facts = await factsFor(user, past, now);
    await saveEarned(user._id, earnedKeys(facts), { earnedAt: now, sessionId: null, fromHistory: true });
  }
  await User.updateOne({ _id: user._id, milestonesCheckedAt: null }, { $set: { milestonesCheckedAt: now } });
}

/**
 * After a session ended: save what the history earns now and return the
 * milestones this session newly earned, for the session summary:
 * [{ key, title, earnedAt }]. Unlocked-from-history ones are never listed.
 */
export async function checkMilestonesAfterSessionEnd(user, session, { now = new Date() } = {}) {
  const sessions = await loadSessions(user._id);
  await ensureHistoryUnlocked(user, sessions, now);
  const facts = await factsFor(user, sessions, now);
  const inserted = await saveEarned(user._id, earnedKeys(facts), {
    earnedAt: now, sessionId: session._id, fromHistory: false,
  });
  return inserted.map(key => ({ key, title: milestoneByKey.get(key).title, earnedAt: now.toISOString() }));
}

/**
 * Every milestone, in list order: { key, title, requirement, earned,
 * earnedAt, fromHistory, progress }. Earned means saved (never taken away);
 * progress is { current, target, unit } while locked, null once earned.
 */
export async function getMilestones(user, { now = new Date() } = {}) {
  const sessions = await loadSessions(user._id);
  await ensureHistoryUnlocked(user, sessions, now);
  const [facts, saved] = await Promise.all([
    factsFor(user, sessions, now),
    Milestone.find({ userId: user._id }).lean(),
  ]);
  const byKey = new Map(saved.map(m => [m.key, m]));

  return MILESTONES.map((m) => {
    const got = byKey.get(m.key);
    const { current, target, unit } = m.evaluate(facts);
    return {
      key:         m.key,
      title:       m.title,
      requirement: m.requirement(facts),
      earned:      Boolean(got),
      earnedAt:    got ? got.earnedAt.toISOString() : null,
      fromHistory: got ? Boolean(got.fromHistory) : false,
      progress:    got ? null : { current, target, unit },
    };
  });
}
