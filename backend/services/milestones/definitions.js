// The milestone list (docs/gamification.md §4 + "Build decisions → Milestones").
// This is the one place milestones are defined: to add one, add an entry here
// (and, if it needs something new, a fact in ./facts.js).
//
// Each entry:
//   key          stable id, stored in models/Milestone.js. Never rename one.
//   title        shown on the profile and the session summary.
//   requirement  (facts) → what it takes, in the user's current streak unit.
//   evaluate     (facts) → { earned, current, target, unit }: whether the
//                history earns it now, and the progress toward it.
//
// Holding the Line and Iron Grip are worked out on the phone (temptations
// never reach the server), so they are not here.
import { FOCUS_TOLERANCE_SEC } from '../../constants/streak.js';
import { COMEBACK_THRESHOLD } from '../streak/engine.js';

const HOUR = 3600;

/** Progress toward a target; earned when `value` reaches `need` (raw units). */
function toward(value, need, { unit, shown = value, target = need }) {
  return { earned: value >= need, current: Math.min(shown, target), target, unit };
}

/** Hours, rounded down to 0.1, so 9.97 h never shows as "10 of 10". */
const hoursOf = (sec) => Math.floor((sec / HOUR) * 10) / 10;

/** A streak milestone: `days` in Daily mode, `weeks` in Weekly mode. */
function streakMilestone({ key, title, days, weeks }) {
  const need = (f) => (f.streak.unit === 'weeks' ? weeks : days);
  return {
    key,
    title,
    requirement: (f) => `Reach a ${need(f)}-${f.streak.unit === 'weeks' ? 'week' : 'day'} streak`,
    evaluate: (f) => ({
      earned:  f.streak.longestDays >= days || f.streak.longestWeeks >= weeks,
      current: Math.min(f.streak.current, need(f)),
      target:  need(f),
      unit:    f.streak.unit,
    }),
  };
}

function fathoms({ key, title, hours }) {
  return {
    key,
    title,
    requirement: () => `Reach ${hours} total hours of focus`,
    evaluate: (f) => toward(f.totalFocusSec, hours * HOUR, {
      unit: 'hours', shown: hoursOf(f.totalFocusSec), target: hours,
    }),
  };
}

const DEEP_DIVE_MIN = 90;
const CHAIN_LENGTH = 10;
const SHARP_MEMORY_CARDS = 25;

export const MILESTONES = Object.freeze([
  {
    key: 'FIRST_DROP',
    title: 'First Drop',
    requirement: () => 'Complete your first full session',
    evaluate: (f) => toward(f.completedSessions, 1, { unit: 'sessions' }),
  },
  {
    key: 'HANDS_ON',
    title: 'Hands-On',
    requirement: () => 'Start a session by tapping your Anchor NFC tag',
    evaluate: (f) => toward(f.tagSessions, 1, { unit: 'sessions' }),
  },
  {
    key: 'DEEP_DIVE',
    title: 'Deep Dive',
    requirement: () => `Complete a ${DEEP_DIVE_MIN}-minute session without ending early`,
    // 90 minutes of focus time, less the clock tolerance.
    evaluate: (f) => toward(f.longestSessionSec, DEEP_DIVE_MIN * 60 - FOCUS_TOLERANCE_SEC, {
      unit: 'minutes', shown: Math.floor(f.longestSessionSec / 60), target: DEEP_DIVE_MIN,
    }),
  },
  {
    key: 'UNBROKEN_CHAIN',
    title: 'Unbroken Chain',
    requirement: () => `Complete ${CHAIN_LENGTH} sessions in a row without ending any early`,
    evaluate: (f) => ({
      earned: f.bestChain >= CHAIN_LENGTH,
      current: Math.min(f.currentChain, CHAIN_LENGTH),
      target: CHAIN_LENGTH,
      unit: 'sessions',
    }),
  },
  streakMilestone({ key: 'STEADY_WEEK', title: 'Steady Week', days: 7, weeks: 1 }),
  streakMilestone({ key: 'MOORED', title: 'Moored', days: 30, weeks: 5 }),
  {
    key: 'BACK_IN_THE_WATER',
    title: 'Back in the Water',
    requirement: (f) => (f.streak.unit === 'weeks'
      ? `Rebuild a ${COMEBACK_THRESHOLD.weeks}-week streak after losing one`
      : `Rebuild a ${COMEBACK_THRESHOLD.days}-day streak after losing one`),
    // Progress counts only once a streak has been lost.
    evaluate: (f) => {
      const target = f.streak.unit === 'weeks' ? COMEBACK_THRESHOLD.weeks : COMEBACK_THRESHOLD.days;
      return {
        earned: f.streak.rebuilt,
        current: f.streak.lost ? Math.min(f.streak.current, target) : 0,
        target,
        unit: f.streak.unit,
      };
    },
  },
  fathoms({ key: 'TEN_FATHOMS', title: 'Ten Fathoms', hours: 10 }),
  fathoms({ key: 'HUNDRED_FATHOMS', title: 'Hundred Fathoms', hours: 100 }),
  {
    // Locked until Recall Cards exist: see ./recallCards.js.
    key: 'SHARP_MEMORY',
    title: 'Sharp Memory',
    requirement: () => `Remember ${SHARP_MEMORY_CARDS} Recall Cards`,
    evaluate: (f) => toward(f.recallCardsRemembered, SHARP_MEMORY_CARDS, { unit: 'cards' }),
  },
]);

export const MILESTONE_KEYS = MILESTONES.map(m => m.key);
export const milestoneByKey = new Map(MILESTONES.map(m => [m.key, m]));
