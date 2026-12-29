// What the milestone definitions (./definitions.js) are judged on, worked out
// from a session list. Pure: no database, no clock. The service (./index.js)
// loads the sessions; tests can call this directly.
import { actualSecOf } from '../../models/Session.js';
import { qualifiesForStreak } from '../../constants/streak.js';
import { shiftDateStr } from '../../utils/datetime.js';
import { replayStreak } from '../streak/engine.js';

const time = (s) => new Date(s.endedAt ?? s.startedAt ?? s.createdAt ?? 0).getTime();

/** Finished sessions in the order they ended (ties: creation order). */
export function inEndOrder(sessions) {
  return sessions
    .filter(s => s.status === 'COMPLETED' || s.status === 'ABANDONED')
    .sort((a, b) => time(a) - time(b) || String(a._id).localeCompare(String(b._id)));
}

/**
 * @param {object[]} sessions  The user's sessions (lean): COMPLETED and
 *   ABANDONED count; ACTIVE ones only keep yesterday open for the streak.
 * @param {object}   p
 * @param {object}   p.streakInput  Engine input without days/openDays (rules,
 *   today, releaseDate, storedLongest…), from services/streak.
 * @param {number}   [p.recallCardsRemembered]
 */
export function factsFromSessions(sessions, { streakInput, recallCardsRemembered = 0 }) {
  let completedSessions = 0;
  let tagSessions = 0;
  let longestSessionSec = 0;
  let totalFocusSec = 0;
  let currentChain = 0;
  let bestChain = 0;

  // Any session ended early (strikes included) breaks the chain, in every mode.
  // First Drop, Hands-On and Unbroken Chain need a full session of the
  // streak's 15 minutes (qualifiesForStreak): a shorter completed one neither
  // counts nor breaks the chain. Focus time counts every completed session.
  for (const s of inEndOrder(sessions)) {
    if (s.status === 'ABANDONED') { currentChain = 0; continue; }
    const sec = actualSecOf(s) ?? 0;
    longestSessionSec = Math.max(longestSessionSec, sec);
    totalFocusSec += sec;
    if (!qualifiesForStreak(sec)) continue;
    completedSessions++;
    if (s.nfcTagUid) tagSessions++;
    currentChain++;
    bestChain = Math.max(bestChain, currentChain);
  }

  // The streak, replayed from the same sessions (same day rules as
  // services/streak's aggregation).
  const { today } = streakInput;
  const yesterday = shiftDateStr(today, -1);
  const days = new Map();
  const openDays = [today];
  for (const s of sessions) {
    if (s.status === 'ACTIVE' && s.dateStr === yesterday && !openDays.includes(yesterday)) openDays.push(yesterday);
    if (s.status !== 'COMPLETED') continue;
    const e = days.get(s.dateStr) ?? { completed: 0, qualifies: 0 };
    e.completed++;
    if (qualifiesForStreak(actualSecOf(s) ?? 0)) e.qualifies++;
    days.set(s.dateStr, e);
  }
  const { status, comeback, milestoneWeeks } = replayStreak({ ...streakInput, days, openDays });

  return {
    completedSessions,
    tagSessions,
    longestSessionSec,
    totalFocusSec,
    currentChain,
    bestChain,
    streak: {
      current:      status.current,
      unit:         status.unit,
      longestDays:  status.longestDays,
      longestWeeks: status.longestWeeks,
      // Weekly mode, for Milestones: only weeks with a goal of 5+ focus days
      // (MILESTONE_MIN_WEEKLY_TARGET).
      milestoneWeeks:        milestoneWeeks.current,
      longestMilestoneWeeks: milestoneWeeks.longest,
      lost:         comeback.lost,
      rebuilt:      comeback.rebuilt,
    },
    recallCardsRemembered,
  };
}
