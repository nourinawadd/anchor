import express from 'express';
import auth from '../middleware/auth.js';
import AIInsight from '../models/AIInsight.js';
import { getOrGenerateInsight, isInsightFresh, MIN_SESSIONS } from '../services/aiInsightsService.js';
import { getSuggestion } from '../services/aiSuggestionService.js';
import rateLimit from 'express-rate-limit';
import asyncHandler from '../middleware/asyncHandler.js';
import { requireObjectId } from '../middleware/validate.js';
import Session from '../models/Session.js';
import { getRecap, ENDED_STATUSES } from '../services/sessions/recap.js';
import { suggestNextSession } from '../services/sessions/nextSession.js';
import coachRoutes from './coach.js';
import assistantRoutes from './assistant.js';

const router = express.Router();

router.use(auth);

// AI Focus Coach conversations (auth applied above).
router.use('/coach', coachRoutes);

// AI assistant orchestrator: routes a message to the coach / planner agents.
router.use('/assistant', assistantRoutes);

// Session recap / next-session suggestion can call the LLM; cap bursts per
// user on top of the daily AI quota. Disabled in tests.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `ai-session:${req.user._id}`,
  skip: () => process.env.NODE_ENV === 'test',
  message: { message: 'Too many requests, please slow down' },
});

// Provider failures never reach here: llm/generate falls back to a rule-based
// answer (insight.source === 'fallback'). What's left is "not enough data" and
// genuine bugs.
function handleAIError(err, req, res) {
  if (err.code === 'NOT_ENOUGH_DATA') {
    return res.status(400).json({
      message: err.message,
      code: err.code,
      sessionCount: err.sessionCount,
      sessionsNeeded: MIN_SESSIONS,
    });
  }
  if (err.code === 'AI_UNAVAILABLE') return res.status(503).json({ message: err.message, code: err.code });
  req.log.error({ err }, 'AI route error');
  return res.status(500).json({ message: err.message || 'AI service error' });
}

// POST /api/ai/insights/generate - force regenerate
router.post('/insights/generate', async (req, res) => {
  try {
    const { insight, cached } = await getOrGenerateInsight(req.user._id, { force: true });
    res.json({ insight, cached });
  } catch (err) {
    handleAIError(err, req, res);
  }
});

// GET /api/ai/insights - return latest cached or generate
router.get('/insights', async (req, res) => {
  try {
    const existing = await AIInsight.findOne({ userId: req.user._id }).sort({ generatedAt: -1 });
    if (isInsightFresh(existing)) {
      return res.json({ insight: existing, cached: true });
    }

    // No existing or stale — try to generate new one
    try {
      const { insight, cached } = await getOrGenerateInsight(req.user._id, { force: true });
      res.json({ insight, cached });
    } catch (genErr) {
      // If can't generate (not enough data) but we have an old one, return the old one
      if ((genErr.code === 'NOT_ENOUGH_DATA' || genErr.code === 'AI_UNAVAILABLE') && existing) {
        return res.json({ insight: existing, cached: true, stale: true });
      }
      // If no insight exists at all and can't generate, tell the client how
      // close the user is so the empty state can show real progress.
      if (genErr.code === 'NOT_ENOUGH_DATA' && !existing) {
        return res.json({
          insight: null,
          needsMoreData: true,
          sessionCount: genErr.sessionCount,
          sessionsNeeded: MIN_SESSIONS,
        });
      }
      throw genErr;
    }
  } catch (err) {
    handleAIError(err, req, res);
  }
});

// GET /api/ai/suggestion - lightweight Dashboard tip
router.get('/suggestion', async (req, res) => {
  try {
    const { suggestion, source, cached } = await getSuggestion(req.user._id);
    res.json({ suggestion, source, cached });
  } catch (err) {
    if (err.code === 'NOT_ENOUGH_DATA') {
      return res.status(204).end();
    }
    handleAIError(err, req, res);
  }
});

// GET /api/ai/sessions/:id/recap - two-line recap for "Session complete"
// 409 while the session is still running. Written once, then served saved.
router.get('/sessions/:id/recap', aiLimiter, asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);
  const session = await Session.findOne({ _id: req.params.id, userId: req.user._id });
  if (!session) return res.status(404).json({ message: 'Session not found' });
  if (!ENDED_STATUSES.includes(session.status))
    return res.status(409).json({ message: 'The session has not ended yet', code: 'SESSION_NOT_ENDED' });
  const { text, source, cached, facts, next } = await getRecap(req.user, session, { log: req.log });
  res.json({ recap: { text, source, cached }, facts, next });
}));

// GET /api/ai/next-session - smart suggestion for the next focus session
// (subject, length, time, plan block / routine). Fields map onto POST /api/sessions.
router.get('/next-session', aiLimiter, asyncHandler(async (req, res) => {
  const suggestion = await suggestNextSession(req.user, { log: req.log });
  res.json({ suggestion });
}));

export default router;
