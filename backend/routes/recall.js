// Recall Cards (docs/gamification.md §3 + "Build decisions → Recall Cards").
// Mounted at /api/recall. Only the signed-in user's own cards and sessions
// are ever read or changed: another user's card or session is a 404. No route
// accepts a schedule field; those come from services/recall/schedule.js.
//
//   POST  /cards               { sessionId, note }          → 201 { card, aiQuestion }
//   PATCH /cards/:id           { choice: AI|EDIT|NOTE, front? } → { card }
//   GET   /cards/due                                        → { today, total, cards } (at most 3)
//   POST  /cards/:id/answers   { answerId, result: GOT_IT|FORGOT } → { card, answer }
//   GET   /stats                                            → { created, remembered, answers, gotIt, accuracy, accuracyByWeek }
import express from 'express';
import auth from '../middleware/auth.js';
import asyncHandler from '../middleware/asyncHandler.js';
import { requireObjectId, requireEnum, badRequest } from '../middleware/validate.js';
import RecallCard from '../models/RecallCard.js';
import { RECALL_RESULTS } from '../models/RecallReview.js';
import {
  createCard, chooseFront, getDueCards, answerCard, getStats,
} from '../services/recall/cardService.js';
import { resolveTimezone, userTodayStr } from '../utils/datetime.js';
import { IDEMPOTENCY_KEY_RE } from './quizzes.js';

const router = express.Router();
router.use(auth);

const todayFor = (user) => userTodayStr(resolveTimezone(user));

function readBody(req, allowed) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('Request body must be a JSON object');
  const extra = Object.keys(body).filter(k => !allowed.includes(k));
  if (extra.length) throw badRequest(`Unexpected field(s): ${extra.join(', ')}`);
  return body;
}

/** Send a service error with its code (and the existing card for CARD_EXISTS). */
const withCodes = (handler) => asyncHandler(async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (err) {
    if (typeof err?.status === 'number' && typeof err.code === 'string')
      return res.status(err.status).json({ message: err.message, code: err.code, ...(err.extra ?? {}) });
    throw err;
  }
});

router.post('/cards', withCodes(async (req, res) => {
  const body = readBody(req, ['sessionId', 'note']);
  const sessionId = requireObjectId(body.sessionId, { field: 'sessionId' });
  const { card, aiQuestion } = await createCard({
    userId: req.user._id, sessionId, note: body.note, today: todayFor(req.user), log: req.log,
  });
  res.status(201).json({ card: RecallCard.toRecord(card), aiQuestion });
}));

router.patch('/cards/:id', withCodes(async (req, res) => {
  const cardId = requireObjectId(req.params.id, { field: 'card id' });
  const body = readBody(req, ['choice', 'front']);
  const choice = requireEnum(body.choice, ['AI', 'EDIT', 'NOTE'], { field: 'choice' });
  if (choice !== 'EDIT' && body.front !== undefined) throw badRequest('front is only allowed with choice EDIT');
  const card = await chooseFront({ userId: req.user._id, cardId, choice, front: body.front });
  res.json({ card: RecallCard.toRecord(card) });
}));

router.get('/cards/due', withCodes(async (req, res) => {
  const today = todayFor(req.user);
  const { cards, total } = await getDueCards(req.user._id, today);
  res.json({ today, total, cards: cards.map(c => RecallCard.toRecord(c)) });
}));

router.post('/cards/:id/answers', withCodes(async (req, res) => {
  const cardId = requireObjectId(req.params.id, { field: 'card id' });
  const body = readBody(req, ['answerId', 'result']);
  if (typeof body.answerId !== 'string' || !IDEMPOTENCY_KEY_RE.test(body.answerId))
    throw badRequest('answerId must be 8–64 characters of A–Z, a–z, 0–9, _ or -');
  const result = requireEnum(body.result, RECALL_RESULTS, { field: 'result' });

  const { card, applied, review } = await answerCard({
    userId: req.user._id, cardId, answerId: body.answerId, result, today: todayFor(req.user), log: req.log,
  });
  res.status(applied ? 201 : 200).json({
    card: RecallCard.toRecord(card),
    answer: { result: review.result, day: review.day, duplicate: !applied },
  });
}));

router.get('/stats', withCodes(async (req, res) => {
  res.json(await getStats(req.user._id, todayFor(req.user)));
}));

export default router;
