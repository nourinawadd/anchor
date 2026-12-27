// Focus Streak (docs/gamification.md §1). The server decides the streak; the
// app only shows it. Mode / target changes go through PATCH /api/user/settings
// (streakMode, weeklyTarget); this router reads, previews and acknowledges.
import express from 'express';
import User from '../models/User.js';
import auth from '../middleware/auth.js';
import asyncHandler from '../middleware/asyncHandler.js';
import { requireEnum, requireInt, requireDateStr } from '../middleware/validate.js';
import { getStreakStatus, previewStreakRule, markFreezeNotesSeen } from '../services/streak/index.js';
import { STREAK_MODES, WEEKLY_TARGET_MIN, WEEKLY_TARGET_MAX } from '../constants/streak.js';

const router = express.Router();
router.use(auth);

export const readStreakMode = (v) => requireEnum(v, STREAK_MODES, { field: 'streakMode' });
export const readWeeklyTarget = (v) => requireInt(v, { min: WEEKLY_TARGET_MIN, max: WEEKLY_TARGET_MAX, field: 'weeklyTarget' });

// ─── GET /api/streak ─────────────────────────────────────────────────────────
// The Focus Streak: { current, unit, mode, weeklyTarget, longest, longestDays,
// longestWeeks, freezes, maxFreezes, freezeUsesUnseen: [{date, streak}],
// todayIsFocusDay, week: {start, end, focusDays, target, daysLeft},
// pendingChange: {mode, weeklyTarget, startsOn} | null }.
router.get('/', asyncHandler(async (req, res) => {
  res.json(await getStreakStatus(req.user));
}));

// ─── GET /api/streak/preview?mode=DAILY|WEEKLY&weeklyTarget=1..7 ─────────────
// What the streak would become with this choice, for the settings sheet before
// the user confirms. Either parameter may be left out (the user's last choice
// fills it). { change: NEW|REPLACED|CANCELLED|NONE, startsOn, current, unit,
// mode, weeklyTarget }. Assumes the user keeps a focus day every day until the
// change starts.
router.get('/preview', asyncHandler(async (req, res) => {
  const requested = {};
  if (req.query.mode !== undefined) requested.mode = readStreakMode(req.query.mode);
  if (req.query.weeklyTarget !== undefined) requested.weeklyTarget = readWeeklyTarget(req.query.weeklyTarget);
  res.json(await previewStreakRule(req.user, requested));
}));

// ─── POST /api/streak/freeze-notes/seen ──────────────────────────────────────
// Body: { through?: YYYY-MM-DD }. The "A freeze kept your streak alive" note
// was shown: freeze uses up to `through` (default: every one in the last
// response) aren't returned again. Returns the streak.
router.post('/freeze-notes/seen', asyncHandler(async (req, res) => {
  const through = req.body?.through === undefined || req.body?.through === null
    ? null
    : requireDateStr(req.body.through, { field: 'through' });
  await markFreezeNotesSeen(req.user, through);
  const user = await User.findById(req.user._id);
  res.json(await getStreakStatus(user));
}));

export default router;
