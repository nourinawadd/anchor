// Recall Cards: creating a card from a Study session, choosing its front,
// the due list, answers and stats. The ONLY code that writes a card's
// schedule. Every query is scoped to the user id the route passes in.
//
// Idempotency (built like the SM-2 review queue in services/review, which
// is not touched):
//   - RecallReview.answerId is unique per user: an answer that already ran is
//     never applied again; the stored result is returned instead.
//     The card's lastAnswer covers the moment before that entry is written.
//   - The schedule update is conditional on the card's version and on it
//     being due, and every answer moves the due day to tomorrow or later (or
//     retires the card), so two different answers can't both count.
import mongoose from 'mongoose';
import Session from '../../models/Session.js';
import RecallCard, { NOTE_MAX_LEN, FRONT_MAX_LEN } from '../../models/RecallCard.js';
import RecallReview from '../../models/RecallReview.js';
import { initialState, nextState, GOT_IT } from './schedule.js';
import { noteFront, writeRecallQuestion } from './question.js';
import { shiftDateStr } from '../../utils/datetime.js';
import { weekStartOf } from '../streak/engine.js';
import logger from '../../utils/logger.js';

export const MAX_DUE_CARDS = 3;
export const STATS_WEEKS   = 8;
const MAX_TRIES = 3;

/** An error the route sends as { message, code, ...extra }. */
function httpError(status, message, code, extra) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  if (extra) err.extra = extra;
  return err;
}

/** One line of text: whitespace (newlines included) collapsed, trimmed. */
function oneLine(v, { field, max }) {
  if (typeof v !== 'string') throw httpError(400, `${field} must be a string`, 'INVALID');
  const s = v.replace(/\s+/g, ' ').trim();
  if (!s) throw httpError(400, `${field} must not be empty`, 'INVALID');
  if (s.length > max) throw httpError(400, `${field} must be at most ${max} characters`, 'INVALID');
  return s;
}

const stateOf = (c) => ({ step: c.step, dueDay: c.dueDay, retired: Boolean(c.retiredAt) });

// ─── Creating a card ─────────────────────────────────────────────────────────

/**
 * Create the card for a completed Study session, at most one per session.
 * The card is saved first (with the note front) so a double submit can't
 * create two or spend two AI calls; the AI's question then replaces the front.
 * @returns { card, aiQuestion: string|null }
 */
export async function createCard({ userId, sessionId, note, today, log = logger }) {
  const text = oneLine(note, { field: 'note', max: NOTE_MAX_LEN });

  const session = await Session.findOne({ _id: sessionId, userId }).lean();
  if (!session) throw httpError(404, 'Session not found', 'NOT_FOUND');
  if (session.status !== 'COMPLETED' || session.strike)
    throw httpError(409, 'Recall Cards are only made from completed sessions', 'NOT_COMPLETED');
  if (session.sessionType !== 'STUDY')
    throw httpError(409, 'Recall Cards are only made from Study sessions', 'NOT_STUDY');

  const sessionName = session.customName || 'Untitled';
  const sessionDay  = session.dateStr;
  const { step, dueDay } = initialState(today);

  let card;
  try {
    card = await RecallCard.create({
      userId, sessionId: session._id, sessionName, sessionDay,
      note: text, front: noteFront({ sessionName, sessionDay }), frontSource: 'NOTE', aiQuestion: null,
      createdDay: today, step, dueDay,
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    const existing = await RecallCard.findOne({ userId, sessionId: session._id });
    throw httpError(409, 'This session already has a Recall Card', 'CARD_EXISTS',
      existing ? { card: RecallCard.toRecord(existing) } : undefined);
  }

  const { question } = await writeRecallQuestion({ userId, note: text, sessionName, sessionDay, log });
  if (question) {
    card = await RecallCard.findOneAndUpdate(
      { _id: card._id, userId },
      { $set: { aiQuestion: question, front: question.slice(0, FRONT_MAX_LEN), frontSource: 'AI' } },
      { returnDocument: 'after' },
    );
  }
  return { card, aiQuestion: question };
}

// ─── Choosing the front ──────────────────────────────────────────────────────

/**
 * choice: 'AI' (accept the AI's question), 'EDIT' (with `front`), or 'NOTE'
 * (keep the note: the front becomes "What did you learn in …?").
 */
export async function chooseFront({ userId, cardId, choice, front }) {
  const card = await RecallCard.findOne({ _id: cardId, userId });
  if (!card) throw httpError(404, 'Recall Card not found', 'NOT_FOUND');

  let set;
  if (choice === 'AI') {
    if (!card.aiQuestion) throw httpError(409, 'This card has no AI question', 'NO_AI_QUESTION');
    set = { front: card.aiQuestion, frontSource: 'AI' };
  } else if (choice === 'EDIT') {
    set = { front: oneLine(front, { field: 'front', max: FRONT_MAX_LEN }), frontSource: 'EDITED' };
  } else if (choice === 'NOTE') {
    set = { front: noteFront(card), frontSource: 'NOTE' };
  } else {
    throw httpError(400, 'choice must be AI, EDIT or NOTE', 'INVALID');
  }
  return RecallCard.findOneAndUpdate({ _id: card._id, userId }, { $set: set }, { returnDocument: 'after' });
}

// ─── Due cards ───────────────────────────────────────────────────────────────

/** Cards due on or before `today` (late ones included), oldest due first, at most 3. */
export async function getDueCards(userId, today) {
  const filter = { userId, retiredAt: null, dueDay: { $lte: today } };
  const [cards, total] = await Promise.all([
    RecallCard.find(filter).sort({ dueDay: 1, createdAt: 1, _id: 1 }).limit(MAX_DUE_CARDS),
    RecallCard.countDocuments(filter),
  ]);
  return { cards, total };
}

// ─── Answers ─────────────────────────────────────────────────────────────────

/**
 * Record Got it / Forgot for a due card, at most once per answerId.
 * @returns { card, applied: boolean, review }
 */
export async function answerCard({ userId, cardId, answerId, result, today, log = logger }) {
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const done = await RecallReview.findOne({ userId, answerId }).lean();
    if (done) {
      if (String(done.cardId) !== String(cardId))
        throw httpError(409, 'This answer id was already used for another card', 'ANSWER_ID_REUSED');
      const card = await RecallCard.findOne({ _id: cardId, userId });
      if (!card) throw httpError(404, 'Recall Card not found', 'NOT_FOUND');
      return { card, applied: false, review: done };
    }

    const card = await RecallCard.findOne({ _id: cardId, userId });
    if (!card) throw httpError(404, 'Recall Card not found', 'NOT_FOUND');
    if (card.lastAnswer?.id === answerId)
      return { card, applied: false, review: { result: card.lastAnswer.result, day: card.lastAnswer.day } };
    if (card.retiredAt) throw httpError(409, 'This card is already done', 'RETIRED');
    if (card.dueDay > today) throw httpError(409, `This card isn't due until ${card.dueDay}`, 'NOT_DUE');

    const after = nextState(card, result, today);
    const now = new Date();
    const updated = await RecallCard.findOneAndUpdate(
      { _id: card._id, userId, version: card.version, retiredAt: null, dueDay: { $lte: today } },
      {
        $set: {
          step: after.step, dueDay: after.dueDay,
          lastAnswer: { id: answerId, result, day: today },
          ...(after.retired ? { retiredAt: now } : {}),
          ...(after.remembered ? { rememberedAt: now } : {}),
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    );
    // Answered at the same time: look again. The same answer sent twice comes
    // back as a duplicate, a different one as "not due".
    if (!updated) continue;

    const review = {
      userId, cardId: card._id, answerId, result, day: today,
      before: stateOf(card), after: { step: after.step, dueDay: after.dueDay, retired: after.retired },
    };
    try {
      await RecallReview.create(review);
    } catch (err) {
      // Duplicate = the same answer logged first by a concurrent request.
      if (err?.code !== 11000) log.warn({ err }, '[recall] failed to write answer log');
    }
    return { card: updated, applied: true, review };
  }
  throw httpError(409, 'This card was answered at the same time. Please try again.', 'CONFLICT');
}

// ─── Stats ───────────────────────────────────────────────────────────────────

const pct = (got, all) => (all > 0 ? Math.round((got / all) * 100) : null);

/**
 * { created, remembered, answers, gotIt, accuracy, accuracyByWeek }.
 * accuracy is Got it answers / all answers, a whole percent (null with no
 * answers). accuracyByWeek covers the last 8 weeks (Saturday to Friday),
 * oldest first.
 */
export async function getStats(userId, today) {
  const uid = new mongoose.Types.ObjectId(String(userId));
  const firstWeek = shiftDateStr(weekStartOf(today), -7 * (STATS_WEEKS - 1));

  const [created, remembered, totals, recent] = await Promise.all([
    RecallCard.countDocuments({ userId: uid }),
    RecallCard.countDocuments({ userId: uid, rememberedAt: { $ne: null } }),
    RecallReview.aggregate([
      { $match: { userId: uid } },
      { $group: { _id: '$result', n: { $sum: 1 } } },
    ]),
    RecallReview.aggregate([
      { $match: { userId: uid, day: { $gte: firstWeek } } },
      { $group: { _id: { day: '$day', result: '$result' }, n: { $sum: 1 } } },
    ]),
  ]);

  const answers = totals.reduce((a, t) => a + t.n, 0);
  const gotIt   = totals.find(t => t._id === GOT_IT)?.n ?? 0;

  const weeks = Array.from({ length: STATS_WEEKS }, (_, i) => ({
    weekStart: shiftDateStr(firstWeek, 7 * i), answers: 0, gotIt: 0,
  }));
  const byStart = new Map(weeks.map(w => [w.weekStart, w]));
  for (const r of recent) {
    const w = byStart.get(weekStartOf(r._id.day));
    if (!w) continue;
    w.answers += r.n;
    if (r._id.result === GOT_IT) w.gotIt += r.n;
  }

  return {
    created, remembered, answers, gotIt,
    accuracy: pct(gotIt, answers),
    accuracyByWeek: weeks.map(w => ({ ...w, accuracy: pct(w.gotIt, w.answers) })),
  };
}

/** Sharp Memory's count. */
export function countRemembered(userId) {
  return RecallCard.countDocuments({ userId, rememberedAt: { $ne: null } });
}
