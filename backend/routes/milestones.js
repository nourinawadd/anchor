// Milestones (docs/gamification.md §4). The server decides them at session end
// (PATCH /api/sessions/:id/end → milestonesEarned); this router lists them.
import express from 'express';
import auth from '../middleware/auth.js';
import asyncHandler from '../middleware/asyncHandler.js';
import { getMilestones } from '../services/milestones/index.js';

const router = express.Router();
router.use(auth);

// ─── GET /api/milestones ─────────────────────────────────────────────────────
// { milestones: [{ key, title, requirement, earned, earnedAt, fromHistory,
//   progress: { current, target, unit } | null }] }, in list order. Earned
// ones have earnedAt and no progress; locked ones have progress, e.g.
// { current: 6.5, target: 10, unit: 'hours' }.
router.get('/', asyncHandler(async (req, res) => {
  res.json({ milestones: await getMilestones(req.user) });
}));

export default router;
