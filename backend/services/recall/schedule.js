// Recall Card schedule (docs/gamification.md "Build decisions → Recall Cards").
// Pure functions on local YYYY-MM-DD days; no database. Separate from SM-2.
//
//   A card is due 1, 3 and 7 days after the day it was created.
//   Got it  → next step (created + 3 or + 7). If that day is today or has
//             already passed (a late review), it's due tomorrow.
//   Forgot  → the same step again tomorrow.
//   Got it on the 7-day step → retired and counted as remembered, even if it
//             was forgotten before.
//   A skipped card isn't answered, so it simply stays due.
import { shiftDateStr } from '../../utils/datetime.js';

export const GOT_IT = 'GOT_IT';
export const FORGOT = 'FORGOT';

const NEXT_STEP = { 1: 3, 3: 7 };

/** Schedule of a card created on `createdDay`. */
export function initialState(createdDay) {
  return { step: 1, dueDay: shiftDateStr(createdDay, 1), retired: false };
}

/**
 * The card's state after an answer given on `today`.
 * @param card   { step, dueDay, createdDay }
 * @returns      { step, dueDay, retired, remembered }
 */
export function nextState(card, result, today) {
  const tomorrow = shiftDateStr(today, 1);
  if (result === FORGOT) return { step: card.step, dueDay: tomorrow, retired: false, remembered: false };
  if (result !== GOT_IT) throw new TypeError(`Unknown recall result: ${result}`);

  if (card.step === 7) return { step: 7, dueDay: card.dueDay, retired: true, remembered: true };

  const step = NEXT_STEP[card.step];
  if (!step) throw new TypeError(`Unknown recall step: ${card.step}`);
  const planned = shiftDateStr(card.createdDay, step);
  return { step, dueDay: planned <= today ? tomorrow : planned, retired: false, remembered: false };
}
