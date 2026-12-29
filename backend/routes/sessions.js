import express from 'express';
import Session, { plannedSecOf, SESSION_TYPES } from '../models/Session.js';
import FocusLog from '../models/FocusLog.js';
import UserTag from '../models/UserTag.js';
import Statistics from '../models/Statistics.js';
import User from '../models/User.js';
import auth from '../middleware/auth.js';
import asyncHandler from '../middleware/asyncHandler.js';
import {
  requireObjectId, requireInt, requireEnum, requireString, requireDateStr, requireBool, badRequest,
} from '../middleware/validate.js';
import { invalidateSuggestion } from '../services/aiSuggestionService.js';
import { assertStartableBlock, linkSessionToBlock, onPlannedSessionEnded } from '../services/planner/planService.js';
import { resolveRoutineLink } from '../services/routines/routineService.js';
import { linkPredictionToSession } from '../services/focusRisk/service.js';
import { sendPush } from '../utils/push.js';
import { resolveTimezone, isValidTimezone, localDayOf, diffDays, userTodayStr, userDayOf, guardDayOf } from '../utils/datetime.js';
import { getStreakStatus, streakAfterSessionEnd } from '../services/streak/index.js';
import { FOCUS_TOLERANCE_SEC } from '../constants/streak.js';
import { checkMilestonesAfterSessionEnd } from '../services/milestones/index.js';
import {
  FOCUS_EVENT, CLIENT_LOGGABLE_EVENTS, normalizeEventMetadata,
} from '../constants/focusEvents.js';
import {
  BREAK_TYPES, MAX_BREAK_LEN, validateBreakPlan, openBreak, breakDeadline, clampBreakEnd,
  allowanceRemaining, totalBreakSec, hasCustomBreaks, requireBreakInt,
} from '../utils/breaks.js';
import {
  FOCUS_MODE, ACCEPTED_FOCUS_MODES, STRIKE_REASON, STRIKE_REASONS, HARD_MAX_ATTEMPTS, modeBlocksApps, modeAllowsStrikes,
} from '../constants/focusModes.js';
import { readTagUid, findUserTag } from '../utils/nfc.js';

const router = express.Router();

/** Log an NFC tag check for a session: NFC_VERIFIED when the tag is the user's, else NFC_REJECTED. */
function logTagCheck(session, userId, uid, ok, timestamp) {
  return FocusLog.create({
    sessionId: session._id,
    userId,
    event:     ok ? FOCUS_EVENT.NFC_VERIFIED : FOCUS_EVENT.NFC_REJECTED,
    timestamp,
    metadata:  { tagUid: uid },
  });
}

/** Hard: what the shield and the app show ("Attempt 2 of 3"). */
function hardAttemptInfo(attempts) {
  return {
    attempts,
    maxAttempts:  HARD_MAX_ATTEMPTS,
    attemptsLeft: Math.max(0, HARD_MAX_ATTEMPTS - attempts),
    limitReached: attempts >= HARD_MAX_ATTEMPTS,
  };
}

router.use(auth);

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Client and server clocks can disagree slightly when endedAt is server-filled;
// allow this much slack before clamping reported focus time to wall-clock time.
// Same 60 s the Focus Streak allows on its 15-minute minimum.
const CLOCK_SKEW_TOLERANCE_SEC = FOCUS_TOLERANCE_SEC;
const MAX_PLANNED_SEC = 480 * 60;

// The app sends the start request the moment the user taps Start, so a
// startedAt much earlier than the server received it is not a real start
// time (a slow device clock, or a backdated request). Past this lag the
// server's own time is used, so a session can't be dated on a past day.
// Generous enough for a slow network and a device clock a few minutes off.
export const MAX_START_LAG_SEC = 5 * 60;

/**
 * Focus score. `distractionCount` is DETECTED distractions only (DISTRACTION
 * events during focus time): blocked-app attempts (APP_BLOCKED) no longer
 * lower the score. The frontend ActiveSessionScreen preview still uses the
 * old count and must be updated to match (see docs/focus-modes.md).
 */
export function computeFocusScore(actualSec, plannedSec, isPomo, distractionCount) {
  const ratio    = Math.min(1, actualSec / Math.max(60, plannedSec));
  const pomoBon  = isPomo ? 8 : 0;
  const penalty  = Math.min(24, distractionCount * 4);
  return Math.min(99, Math.max(20, Math.round(ratio * 80) + pomoBon - penalty + 12));
}

/** Optional focusMode on create: null when absent (older builds). */
function readFocusMode(v) {
  if (v === undefined || v === null) return null;
  return requireEnum(v, ACCEPTED_FOCUS_MODES, { field: 'focusMode' });
}

/** Whether the focus time reaches the plan, within the clock tolerance. No plan → yes. */
function reachedPlan(actualSec, plannedSec) {
  return typeof plannedSec !== 'number' || actualSec + CLOCK_SKEW_TOLERANCE_SEC >= plannedSec;
}

/**
 * Server-side strike decision at /end for STRICT (docs/focus-modes.md). A
 * STRICT session that isn't completed is a strike (reason from the app:
 * LEFT_APP, else ENDED_EARLY); one reported COMPLETED with clearly less focus
 * time than planned is a strike too (ENDED_EARLY). Other modes never strike
 * here (HARD is decided by decideHardEnd). Returns { strike, reason }.
 */
export function decideStrike({ focusMode, requestedStatus, endReason, actualSec, plannedSec }) {
  if (focusMode !== FOCUS_MODE.STRICT) return { strike: false, reason: null };
  if (requestedStatus !== 'COMPLETED')
    return { strike: true, reason: endReason === STRIKE_REASON.LEFT_APP ? STRIKE_REASON.LEFT_APP : STRIKE_REASON.ENDED_EARLY };
  if (!reachedPlan(actualSec, plannedSec)) return { strike: true, reason: STRIKE_REASON.ENDED_EARLY };
  return { strike: false, reason: null };
}

/**
 * How a HARD session ends (docs/focus-modes.md). Returns
 * { refused, strike, reason, status }:
 *   - The app says endReason TOO_MANY_ATTEMPTS → strike (ABANDONED, score 0),
 *     whatever status it asked for. The phone counts the attempts and never
 *     sends them (docs/gamification.md §2). Older builds log each attempt
 *     instead: HARD_MAX_ATTEMPTS or more logs give the same strike.
 *   - Focus time reaches the plan and the app says COMPLETED → COMPLETED.
 *   - Anything earlier is an early end: allowed only with the user's own NFC
 *     tag (ABANDONED, no strike, like Medium); without it the end is refused
 *     and the session keeps running.
 */
export function decideHardEnd({ requestedStatus, endReason, actualSec, plannedSec, attempts, tagVerified }) {
  if (endReason === STRIKE_REASON.TOO_MANY_ATTEMPTS || attempts >= HARD_MAX_ATTEMPTS)
    return { refused: false, strike: true, reason: STRIKE_REASON.TOO_MANY_ATTEMPTS, status: 'ABANDONED' };
  if (requestedStatus === 'COMPLETED' && reachedPlan(actualSec, plannedSec))
    return { refused: false, strike: false, reason: null, status: 'COMPLETED' };
  if (!tagVerified) return { refused: true, strike: false, reason: null, status: null };
  return { refused: false, strike: false, reason: null, status: 'ABANDONED' };
}

/** Parse an optional ISO timestamp from the body; 400 on garbage. */
function parseInstant(v, field) {
  if (v === undefined || v === null || v === '') return null;
  const d = new Date(v);
  if (typeof v !== 'string' && typeof v !== 'number') throw badRequest(`${field} must be an ISO timestamp`);
  if (Number.isNaN(d.getTime())) throw badRequest(`${field} must be an ISO timestamp`);
  return d;
}

/**
 * A client time can't be in the future: past the clock tolerance, it becomes
 * the server's now. (A future endedAt would otherwise buy focus time that was
 * never spent.)
 */
export function clampToNow(d, now = new Date()) {
  return d.getTime() > now.getTime() + CLOCK_SKEW_TOLERANCE_SEC * 1000 ? now : d;
}

/**
 * A client start time can't be in the future (clampToNow) nor more than
 * MAX_START_LAG_SEC before the server received the start: past either bound
 * it becomes the server's now.
 */
export function clampStart(d, now = new Date()) {
  const c = clampToNow(d, now);
  return now.getTime() - c.getTime() > MAX_START_LAG_SEC * 1000 ? now : c;
}

/**
 * Which local day a session counts toward. New clients send `timezone`, and
 * the day is derived from startedAt in that zone. Older app builds send only a
 * device-local `dateStr`: it is trusted when it's within a day of the derived
 * value (settings.timezone may lag a device that just changed zone), else the
 * derived value wins.
 * `floorDay` is the earliest day allowed: the user's day in their settings
 * zone, or in a zone they left in the last 24 hours (utils/datetime.js), so a
 * device switched to a zone further west can't date a session on a day that
 * has already ended for the user. A zone further east is still followed.
 */
export function resolveSessionDay({ startedAt, clientTz, clientDateStr, userTz, floorDay = null }) {
  let day;
  if (clientTz) day = localDayOf(startedAt, clientTz);
  else {
    const derived = localDayOf(startedAt, userTz);
    day = clientDateStr && Math.abs(diffDays(derived, clientDateStr)) <= 1 ? clientDateStr : derived;
  }
  return floorDay && floorDay > day ? floorDay : day;
}

/** Planned focus seconds from either the new or the legacy (minutes) field. */
function readPlannedSec(body) {
  if (body.plannedDurationSec !== undefined)
    return requireInt(body.plannedDurationSec, { min: 60, max: MAX_PLANNED_SEC, field: 'plannedDurationSec' });
  if (body.timerConfig?.plannedDuration !== undefined)
    return 60 * requireInt(body.timerConfig.plannedDuration, { min: 1, max: 480, field: 'timerConfig.plannedDuration' });
  throw badRequest('plannedDurationSec is required');
}

/** Client-reported focus seconds (new or legacy minutes field), or null. */
function readReportedActualSec(body) {
  if (body.actualDurationSec !== undefined && body.actualDurationSec !== null)
    return requireInt(body.actualDurationSec, { min: 0, max: 24 * 3600, field: 'actualDurationSec' });
  const legacy = body.timerState?.actualDuration;
  if (legacy !== undefined && legacy !== null)
    return 60 * requireInt(legacy, { min: 0, max: 24 * 60, field: 'timerState.actualDuration' });
  return null;
}

/** Validate + normalize the blockedApps array (≤50 items, each ≤200 chars). */
function validateBlockedApps(arr) {
  if (arr === undefined || arr === null) return [];
  if (!Array.isArray(arr)) throw badRequest('blockedApps must be an array');
  if (arr.length > 50)     throw badRequest('blockedApps may contain at most 50 items');
  return arr.map((a, i) => requireString(a, { max: 200, field: `blockedApps[${i}]` }));
}

/**
 * After any session mutation: rebuild the affected day's metrics, replay the
 * Focus Streak from the session history (services/streak), and copy it onto
 * the day's Statistics doc. Statistics is never mutated directly.
 * With `endedSession`, also says whether that session extended the streak.
 * Returns { status, extended }.
 */
async function syncStats(user, dateStr, tz, endedSession = null) {
  await Statistics.rebuildForDay(user._id, dateStr, tz);
  const { status, extended } = endedSession
    ? await streakAfterSessionEnd(user, endedSession)
    : { status: await getStreakStatus(user), extended: false };
  await Statistics.setStreak(user._id, dateStr, status.current, status.longest);
  return { status, extended };
}

// ─── GET /api/sessions ────────────────────────────────────────────────────────
// Query params: ?status=COMPLETED&dateStr=YYYY-MM-DD&limit=50
router.get('/', asyncHandler(async (req, res) => {
  const filter = { userId: req.user._id };
  if (req.query.status)  filter.status  = req.query.status;
  if (req.query.dateStr) filter.dateStr = req.query.dateStr;

  let sessions = await Session
    .find(filter)
    .sort({ dateStr: -1, startedAt: -1 })
    .limit(Number(req.query.limit) || 100);

  // Custom Breaks: a break whose time ran out without being closed (app was
  // killed) is closed at its deadline on read. Untouched for every other doc.
  const now = new Date();
  sessions = await Promise.all(sessions.map(s => (
    s.status === 'ACTIVE' && openBreak(s) ? closeElapsedBreak(s, req.user._id, now) : s
  )));

  const tz = resolveTimezone(req.user);
  res.json(sessions.map(s => Session.toFrontendRecord(s, tz)));
}));

// ─── POST /api/sessions ───────────────────────────────────────────────────────
// Create a new session (ACTIVE state) when the user taps "Start".
// Body: { categoryId, customName, timerMode, plannedDurationSec, timerConfig?,
//         blockedApps, startedAt, timezone?, dateStr? (legacy), nfcTagUid?,
//         riskPredictionId? (Focus-Risk prediction shown before Start),
//         planBlockId?, routineId? (Routines), blockApps? (default true),
//         focusMode? (EASY|MEDIUM|STRICT|HARD), sessionType? (STUDY|OTHER) }
// sessionType: older builds send none and the session is saved with none.
// A session started from a Study Planner block is always STUDY.
// timerConfig.plannedDuration (minutes) is still accepted from older builds.
// With a focusMode, blockApps is derived from it (MEDIUM and HARD block) and
// any blockApps sent alongside is ignored. Without one, nothing changes.
// HARD needs at least one NFC tag registered to the user (its only early way
// out), else 400.
// nfcTagUid: kept only when the tag is registered to the user, and logged as
// NFC_VERIFIED; any other tag is logged as NFC_REJECTED and not kept. It never
// stops the start (the app checks the tag first; its tag list may be stale).
router.post('/', asyncHandler(async (req, res) => {
  const { categoryId, customName, timerMode, blockedApps, dateStr } = req.body;
  const timerConfig = req.body.timerConfig ?? {};
  const startTagUid = readTagUid(req.body.nfcTagUid, { field: 'nfcTagUid' });

  // Study Planner: a session started from a plan block (optional).
  const planBlockId = req.body.planBlockId == null ? null : requireObjectId(req.body.planBlockId, { field: 'planBlockId' });
  if (planBlockId) await assertStartableBlock(req.user._id, planBlockId);

  if (dateStr !== undefined) requireDateStr(dateStr);
  const categoryIdStr = requireString(categoryId, { field: 'categoryId' });
  const customNameStr = customName ? requireString(customName, { max: 100, field: 'customName' }) : 'Untitled';

  if (typeof timerConfig !== 'object' || Array.isArray(timerConfig))
    throw badRequest('timerConfig must be an object');
  if (req.body.timezone !== undefined && !isValidTimezone(req.body.timezone))
    throw badRequest('timezone must be a valid IANA timezone');

  // Validate that the category exists for this user
  const category = req.user.categories?.find(c => c.id === categoryIdStr);
  if (!category) throw badRequest('Invalid categoryId');

  const finalMode = timerMode === undefined
    ? 'COUNTDOWN'
    : requireEnum(timerMode, ['COUNTDOWN', 'POMODORO'], { field: 'timerMode' });

  const plannedDurationSec = readPlannedSec(req.body);
  const pomodoroWork = timerConfig.pomodoroWork === undefined
    ? req.user.settings.pomodoroWork
    : requireInt(timerConfig.pomodoroWork, { min: 1, max: 60, field: 'timerConfig.pomodoroWork' });
  const pomodoroBreak = timerConfig.pomodoroBreak === undefined
    ? req.user.settings.pomodoroBreak
    : requireInt(timerConfig.pomodoroBreak, { min: 1, max: 60, field: 'timerConfig.pomodoroBreak' });
  const pomodoroRounds = timerConfig.pomodoroRounds === undefined
    ? 4
    : requireInt(timerConfig.pomodoroRounds, { min: 1, max: 20, field: 'timerConfig.pomodoroRounds' });

  const apps = validateBlockedApps(blockedApps);

  // Custom Breaks (optional). Rejected for POMODORO, which has its own cycle.
  // The app sends it at the top level; timerConfig.breakPlan is still accepted
  // (top level wins when both are present).
  const rawBreakPlan = req.body.breakPlan !== undefined ? req.body.breakPlan : timerConfig.breakPlan;
  const breakPlan = validateBreakPlan(rawBreakPlan, { timerMode: finalMode, plannedDurationSec });

  // Focus Modes (optional): the mode decides whether apps are blocked.
  const focusMode = readFocusMode(req.body.focusMode);
  // Hard can only be ended early with the user's NFC tag, so it needs one.
  if (focusMode === FOCUS_MODE.HARD && !(await UserTag.exists({ userId: req.user._id })))
    throw badRequest('Hard mode needs an NFC tag. Register one in Settings first.');

  // Without a mode: older builds don't send blockApps; they always apply the shield.
  const blockApps = focusMode !== null
    ? modeBlocksApps(focusMode)
    : req.body.blockApps === undefined || req.body.blockApps === null
      ? true
      : requireBool(req.body.blockApps, { field: 'blockApps' });

  const userTz   = resolveTimezone(req.user);
  const sessionTz = req.body.timezone ?? userTz;
  const createNow = new Date();
  const startedAt = clampStart(parseInstant(req.body.startedAt, 'startedAt') ?? createNow, createNow);
  const sessionDay = resolveSessionDay({
    startedAt, clientTz: req.body.timezone, clientDateStr: dateStr, userTz,
    // App builds that send their zone also sync it to settings on launch, so
    // the settings zone's day is a safe floor. Older builds may never have
    // synced it: they only get the zone-change guard.
    floorDay: req.body.timezone
      ? userDayOf(req.user, startedAt, createNow)
      : guardDayOf(req.user, startedAt, createNow),
  });

  // Routines (optional): soft link, never a 400 (see resolveRoutineLink). A
  // plan block wins if both are sent.
  const routineId = planBlockId
    ? null
    : await resolveRoutineLink(req.user, req.body.routineId, sessionDay, req.log);

  const sessionType = planBlockId
    ? 'STUDY'
    : req.body.sessionType == null
      ? null
      : requireEnum(req.body.sessionType, SESSION_TYPES, { field: 'sessionType' });

  const startTagOk = startTagUid !== null && (await findUserTag(req.user._id, startTagUid)) !== null;

  const session = await Session.create({
    userId:      req.user._id,
    categoryId:  categoryIdStr,
    customName:  customNameStr,
    status:      'ACTIVE',
    timerMode:   finalMode,
    timerConfig: {
      // Legacy minutes, dual-written for rollback safety (see models/Session.js).
      plannedDuration: Math.max(1, Math.round(plannedDurationSec / 60)),
      pomodoroWork, pomodoroBreak, pomodoroRounds,
      breakPlan,
    },
    plannedDurationSec,
    blockedApps: apps,
    dateStr:     sessionDay,
    timezone:    sessionTz,
    startedAt,
    nfcTagUid:   startTagOk ? startTagUid : null,
    planBlockId,
    routineId,
    blockApps,
    focusMode,
    sessionType,
  });

  if (planBlockId) await linkSessionToBlock(req.user._id, planBlockId, session._id, req.log);
  // Focus-Risk (optional): link the prediction shown before Start. Best-effort
  // and owner-scoped — a bad or foreign id is ignored, never a 400.
  if (req.body.riskPredictionId !== undefined)
    await linkPredictionToSession(req.user._id, req.body.riskPredictionId, session._id);

  // The tag scan comes before the start, so its event is logged first.
  if (startTagUid !== null) await logTagCheck(session, req.user._id, startTagUid, startTagOk, session.startedAt);

  await FocusLog.create({
    sessionId: session._id,
    userId:    req.user._id,
    event:     FOCUS_EVENT.SESSION_STARTED,
    timestamp: session.startedAt,
  });

  const tz = userTz;
  res.status(201).json(Session.toFrontendRecord(session, tz));
}));

// ─── PATCH /api/sessions/:id/end ─────────────────────────────────────────────
// Body: { status: 'COMPLETED'|'ABANDONED', actualDurationSec?, endedAt?, nfcTagUid?,
//         timerState? (pomodoroRoundsCompleted, breaks; legacy actualDuration minutes),
//         endReason? (LEFT_APP|ENDED_EARLY for STRICT, TOO_MANY_ATTEMPTS for HARD) }
// The server decides strikes (decideStrike). A strike session is stored as
// ABANDONED with focusScore 0, strike: true and strikeReason.
// nfcTagUid is checked against the user's tags: NFC_VERIFIED when it is one of
// theirs, else NFC_REJECTED. The session still ends either way; the reply's
// nfcVerified says which (null when no tag was sent).
router.patch('/:id/end', asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);
  const endReason = req.body.endReason === undefined || req.body.endReason === null
    ? null
    : requireEnum(req.body.endReason, STRIKE_REASONS, { field: 'endReason' });
  const endTagUid = readTagUid(req.body.nfcTagUid, { field: 'nfcTagUid' });

  const session = await Session.findOne({ _id: req.params.id, userId: req.user._id });
  if (!session) return res.status(404).json({ message: 'Session not found' });
  if (session.status !== 'ACTIVE')
    return res.status(400).json({ message: `Session is already ${session.status}` });

  const { status, timerState } = req.body;
  const endTagOk = endTagUid !== null && (await findUserTag(req.user._id, endTagUid)) !== null;
  const requestedStatus = ['COMPLETED', 'ABANDONED'].includes(status) ? status : 'ABANDONED';
  const serverNow   = new Date();
  const endTime     = clampToNow(parseInstant(req.body.endedAt, 'endedAt') ?? serverNow, serverNow);
  const startTime   = session.startedAt ?? session.createdAt;
  if (endTime < startTime) throw badRequest('endedAt must not be before the session start');

  // actualDurationSec = focus time the client measured (excludes pauses and
  // Pomodoro breaks), bounded by real wall-clock time between the UTC start
  // and end instants. Without a client figure, wall-clock time is used.
  // Every mode is also bounded by the server's own clock (the session was
  // created when the user tapped Start), so a backdated startedAt or endedAt
  // can't buy focus time, streak days or milestones that were never spent.
  const clientWallSec = Math.floor((endTime - startTime) / 1000);
  const wallSec = Math.max(0, Math.min(clientWallSec, Math.floor((serverNow - session.createdAt) / 1000)));
  const reportedSec = readReportedActualSec(req.body);

  // Custom Breaks: close a break still open at session end (clamped to its
  // length), then take break time out of the wall-clock bound so it can never
  // be reported as focus time.
  const customBreaks = hasCustomBreaks(session);
  const openAtRead = openBreak(session);
  const breaks = (session.breaks ?? []).map(b => b.toObject());
  const autoClosed = [];
  for (const b of breaks) {
    if (!b.endedAt) { Object.assign(b, clampBreakEnd(b, endTime)); autoClosed.push(b); }
  }
  const breakDurationSec = customBreaks ? totalBreakSec({ breaks }) : 0;
  const focusWallSec     = Math.max(0, wallSec - breakDurationSec);

  const actualDurationSec = reportedSec === null
    ? focusWallSec
    : Math.min(reportedSec, focusWallSec + CLOCK_SKEW_TOLERANCE_SEC);

  // Focus Modes: the server decides strikes, except Hard's, which the phone
  // reports (it never sends the attempts themselves). A strike is kept
  // as ABANDONED (no new status) with a score of 0.
  const plannedSec = plannedSecOf(session);
  const isHard = session.focusMode === FOCUS_MODE.HARD;
  let strike, strikeReason, finalStatus, hardAttempts = null;
  if (isHard) {
    // Attempts logged by an older build (0 from a current one), counted with
    // this end's break times.
    hardAttempts = await FocusLog.countHardAttempts({ _id: session._id, breaks, timerConfig: session.timerConfig });
    const d = decideHardEnd({
      requestedStatus, endReason, actualSec: actualDurationSec, plannedSec, attempts: hardAttempts, tagVerified: endTagOk,
    });
    // Nothing has been written yet, so a refused end leaves the session as it was.
    if (d.refused) {
      return res.status(403).json({
        code:    'HARD_NEEDS_TAG',
        message: 'A Hard session can only end early with your NFC tag.',
      });
    }
    ({ strike, reason: strikeReason, status: finalStatus } = d);
  } else {
    ({ strike, reason: strikeReason } = decideStrike({
      focusMode: session.focusMode, requestedStatus, endReason, actualSec: actualDurationSec, plannedSec,
    }));
    // Easy, Medium and no mode: COMPLETED only when the focus time reaches
    // the plan. An earlier end is kept as ended early (ABANDONED, no strike),
    // so it never counts toward the streak or milestones. The app only asks
    // for COMPLETED once the timer has run out, so honest ends are unchanged.
    finalStatus = strike
      ? 'ABANDONED'
      : requestedStatus === 'COMPLETED' && !reachedPlan(actualDurationSec, plannedSec)
        ? 'ABANDONED'
        : requestedStatus;
  }

  // Focus score is computed server-side from authoritative sources only.
  // Client-supplied focusScore / distractionCount values are ignored.
  // Distractions during a Custom Break don't count (focus time only). Only
  // detected distractions lower the score; blocked-app attempts are counted
  // but not penalised.
  const counts = await FocusLog.countFocusDistractionsByKind({ _id: session._id, breaks });
  const distractionCount = counts.total;
  const isPomo     = session.timerMode === 'POMODORO';
  const focusScore = strike
    ? 0
    : finalStatus === 'COMPLETED'
      ? computeFocusScore(actualDurationSec, plannedSec ?? 0, isPomo, counts.detected)
      : null;

  // Atomic transition: the guard on status:'ACTIVE' means only the first of two
  // racing end requests wins. The loser gets null and does no side effects, so
  // logs and stats can't be double-counted.
  // For Custom Breaks the break array must be unchanged since we read it, so a
  // break started concurrently can't be left open on an ended session, and a
  // break we're closing here can't also be closed by a concurrent /breaks/end.
  const endFilter = { _id: session._id, userId: req.user._id, status: 'ACTIVE' };
  if (customBreaks) {
    endFilter.$and = [{ breaks: { $size: breaks.length } }];
    if (openAtRead) {
      endFilter.$and.push({ breaks: { $elemMatch: { startedAt: openAtRead.startedAt, endedAt: null } } });
    }
  }
  const updated = await Session.findOneAndUpdate(
    endFilter,
    {
      $set: {
        status:     finalStatus,
        actualDurationSec,
        timerState: {
          // Legacy minutes, dual-written for rollback safety.
          actualDuration:          Math.round(actualDurationSec / 60),
          pomodoroRoundsCompleted: timerState?.pomodoroRoundsCompleted ?? 0,
          // Custom Breaks: server-counted; Pomodoro: client-reported.
          breaks: customBreaks ? breaks.length : (timerState?.breaks ?? 0),
        },
        ...(customBreaks ? { breaks, breakDurationSec } : {}),
        focusScore,
        strike,
        strikeReason,
        // The app doesn't send attempts (docs/gamification.md §2), so none here
        // means "not told", not 0. Older builds still send them.
        blockedAttempts: session.blockApps === false ? null : ((hardAttempts ?? counts.appBlocked) || null),
        endedAt: endTime,
        afterMilestonesRelease: true,
      },
    },
    { returnDocument: 'after' },
  );
  if (!updated) return res.status(409).json({ message: 'Session already ended or changed; retry' });

  for (const b of autoClosed) {
    await FocusLog.create({
      sessionId: updated._id,
      userId:    req.user._id,
      event:     FOCUS_EVENT.BREAK_ENDED,
      timestamp: b.endedAt,
      metadata:  {
        reason:     b.endedEarly ? 'SESSION_ENDED' : 'ELAPSED',
        breakType:  b.type,
        breakIndex: b.plannedIndex,
      },
    });
  }

  // Log the tag check before SESSION_ENDED so the event order is chronological.
  if (endTagUid !== null) await logTagCheck(updated, req.user._id, endTagUid, endTagOk, endTime);

  await FocusLog.create({
    sessionId: updated._id,
    userId:    req.user._id,
    event:     FOCUS_EVENT.SESSION_ENDED,
    timestamp: endTime,
    metadata:  { reason: finalStatus },
  });

  const tz = resolveTimezone(req.user);

  // Snapshot today's minutes before rebuilding so we can detect the goal crossing.
  const prevStat = await Statistics.findOne(
    { userId: req.user._id, dateStr: updated.dateStr },
    { totalFocusMinutes: 1 },
  );
  const prevMinutes = prevStat?.totalFocusMinutes ?? 0;

  const streak = await syncStats(req.user, updated.dateStr, tz, updated);

  // Goal-achieved push — fires once when the session that crosses the daily goal completes.
  if (
    finalStatus === 'COMPLETED' &&
    req.user.settings?.notificationsEnabled &&
    req.user.settings?.notify?.goalAchieved &&
    req.user.pushTokens?.length
  ) {
    const goal = req.user.settings.dailyGoalMinutes ?? 120;
    const afterStat = await Statistics.findOne(
      { userId: req.user._id, dateStr: updated.dateStr },
      { totalFocusMinutes: 1 },
    );
    const nextMinutes = afterStat?.totalFocusMinutes ?? 0;
    if (prevMinutes < goal && nextMinutes >= goal) {
      const dead = await sendPush(req.user.pushTokens, {
        title: 'Daily goal achieved! 🎉',
        body:  `You hit your ${goal}-minute focus goal for today. Keep it up!`,
        data:  { type: 'GOAL_ACHIEVED' },
      });
      if (dead.length) {
        await User.findByIdAndUpdate(req.user._id, { $pull: { pushTokens: { $in: dead } } });
      }
    }
  }

  invalidateSuggestion(req.user._id);
  await onPlannedSessionEnded(updated, req.log);

  // Milestones. The session has already ended, so a failure here is logged
  // and the reply goes out without them (a 5xx would make the app retry /end
  // into a 400). The next session end picks up anything missed.
  let milestonesEarned = [];
  try {
    milestonesEarned = await checkMilestonesAfterSessionEnd(req.user, updated);
  } catch (err) {
    req.log?.error({ err, sessionId: String(updated._id) }, '[milestones] check failed');
  }

  res.json({
    session: Session.toFrontendRecord(updated, tz),
    // Current streak (number, kept for older app builds), the full Focus
    // Streak (unit, longest, freezes, unseen freeze uses…), and whether this
    // session extended it.
    streak:          streak.status.current,
    focusStreak:     streak.status,
    streakExtended:  streak.extended,
    // Milestones this session earned: [{ key, title, earnedAt }]. Ones
    // unlocked from past history are never listed here.
    milestonesEarned,
    // Total of both kinds (unchanged), plus the split.
    distractionCount,
    blockedAppAttempts:   counts.appBlocked,
    detectedDistractions: counts.detected,
    nfcVerified: endTagUid === null ? null : endTagOk,
    // Hard, from an older build that logs its attempts: the count. Else null.
    hardAttempts: hardAttempts ? hardAttemptInfo(hardAttempts) : null,
  });
}));

// ─── POST /api/sessions/:id/log ───────────────────────────────────────────────
// Append a client-observed event to an ACTIVE session.
// Body: { event: APP_BLOCKED|DISTRACTION|BREAK_STARTED|BREAK_ENDED,
//         metadata?: { appName?, packageName?, source? }, timestamp? (ISO) }
// See constants/focusEvents.js for semantics.
router.post('/:id/log', asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);

  const event = requireEnum(req.body.event, CLIENT_LOGGABLE_EVENTS, { field: 'event' });
  const { metadata, error } = normalizeEventMetadata(req.body.metadata);
  if (error) throw badRequest(error);

  const session = await Session.findOne({ _id: req.params.id, userId: req.user._id });
  if (!session) return res.status(404).json({ message: 'Session not found' });
  // Scoring happens at /end, so events after that would silently disagree
  // with the stored score.
  if (session.status !== 'ACTIVE')
    return res.status(409).json({ message: `Session is already ${session.status}` });

  // Medium's blocked attempts stay on the phone (docs/gamification.md §2). Older
  // builds still send them: never store them, but answer OK so they don't retry.
  if (session.focusMode === FOCUS_MODE.MEDIUM && event === FOCUS_EVENT.APP_BLOCKED)
    return res.json({ ignored: true });

  // Client-logged BREAK_* events are for Pomodoro only. Custom Breaks are
  // recorded by the server via /breaks/start and /breaks/end.
  if (session.timerMode !== 'POMODORO' &&
      (event === FOCUS_EVENT.BREAK_STARTED || event === FOCUS_EVENT.BREAK_ENDED))
    throw badRequest('Use /breaks/start and /breaks/end for breaks in this session');

  // A client may queue events briefly offline; accept its timestamp when it
  // lies inside the session, otherwise stamp server time.
  const now = new Date();
  const ts  = parseInstant(req.body.timestamp, 'timestamp');
  const timestamp = ts && ts >= session.startedAt && ts <= now ? ts : now;

  // An attempt sent again (the reply was lost, or the app was closed) is the
  // same attempt, not a new one: in Hard a duplicate could give a strike.
  const resent = event === FOCUS_EVENT.APP_BLOCKED && timestamp === ts
    ? await FocusLog.findOne({ sessionId: session._id, event, timestamp })
    : null;
  const log = resent ?? await FocusLog.create({
    sessionId: session._id,
    userId:    req.user._id,
    event,
    timestamp,
    metadata,
  });

  // Hard, older builds only (current ones count on the phone): each
  // APP_BLOCKED is an attempt (one per tap on the shield's button).
  // The reply carries the count so far; at the limit the app ends the session
  // and /end gives the strike (the apps stay blocked until the planned end).
  if (session.focusMode === FOCUS_MODE.HARD && event === FOCUS_EVENT.APP_BLOCKED) {
    const attempts = await FocusLog.countHardAttempts(session);
    return res.status(201).json({ ...log.toJSON(), hardAttempts: hardAttemptInfo(attempts) });
  }

  res.status(201).json(log);
}));

// ─── Custom Breaks ───────────────────────────────────────────────────────────
// COUNTDOWN sessions with a timerConfig.breakPlan. The server
// records every break's real start/end so allowance, focus time and
// temptation counting can't be gamed by the client. See utils/breaks.js.

function breakFail(res, status, code, message) {
  return res.status(status).json({ code, message });
}

// A break whose time ran out but was never closed (e.g. the app was killed):
// close it at its deadline so it doesn't block the next break.
async function closeElapsedBreak(session, userId, now) {
  const open = openBreak(session);
  if (!open || breakDeadline(open) > now) return session;
  const deadline = breakDeadline(open);
  const updated = await Session.findOneAndUpdate(
    { _id: session._id, userId, breaks: { $elemMatch: { startedAt: open.startedAt, endedAt: null } } },
    { $set: { 'breaks.$.endedAt': deadline, 'breaks.$.endedEarly': false } },
    { returnDocument: 'after' },
  );
  if (!updated) return Session.findOne({ _id: session._id, userId });
  await FocusLog.create({
    sessionId: session._id, userId, event: FOCUS_EVENT.BREAK_ENDED, timestamp: deadline,
    metadata:  { reason: 'ELAPSED', breakType: open.type, breakIndex: open.plannedIndex },
  });
  return updated;
}

// ─── POST /api/sessions/:id/breaks/start ─────────────────────────────────────
// Body: { type: 'PLANNED', plannedIndex } | { type: 'ON_DEMAND', duration (min) }
router.post('/:id/breaks/start', asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);
  const type = requireEnum(req.body.type, BREAK_TYPES, { field: 'type' });

  let session = await Session.findOne({ _id: req.params.id, userId: req.user._id });
  if (!session) return res.status(404).json({ message: 'Session not found' });
  if (session.status !== 'ACTIVE')
    return breakFail(res, 409, 'SESSION_NOT_ACTIVE', `Session is already ${session.status}`);
  const plan = session.timerConfig?.breakPlan;
  if (!plan) throw badRequest('This session has no break plan');

  const now = new Date();
  session = await closeElapsedBreak(session, req.user._id, now);
  if (openBreak(session))
    return breakFail(res, 409, 'BREAK_ALREADY_OPEN', 'A break is already in progress');

  let brk;
  if (type === 'PLANNED') {
    if (!plan.planned?.length) throw badRequest('This session has no planned breaks');
    const idx = requireBreakInt(req.body.plannedIndex, { min: 0, max: plan.planned.length - 1, field: 'plannedIndex' });
    if (session.breaks.some(b => b.type === 'PLANNED' && b.plannedIndex === idx))
      return breakFail(res, 409, 'PLANNED_BREAK_TAKEN', 'This planned break was already taken');
    // Focus time can't exceed wall-clock time, so a break isn't due before
    // startAfter minutes of wall-clock time have passed (with clock slack).
    const wallSec = (now - (session.startedAt ?? session.createdAt)) / 1000;
    if (wallSec + CLOCK_SKEW_TOLERANCE_SEC < plan.planned[idx].startAfter * 60)
      return breakFail(res, 409, 'PLANNED_BREAK_NOT_DUE', 'This planned break is not due yet');
    brk = { type, plannedIndex: idx, duration: plan.planned[idx].duration, startedAt: now };
  } else {
    const duration = requireBreakInt(req.body.duration, { min: 1, max: MAX_BREAK_LEN, field: 'duration' });
    const left = allowanceRemaining(session);
    if ((left.breaks !== null && left.breaks < 1) || (left.minutes !== null && left.minutes < duration))
      return breakFail(res, 403, 'ALLOWANCE_EXCEEDED', 'Break allowance exceeded for this session');
    brk = { type, plannedIndex: null, duration, startedAt: now };
  }

  // The $size guard makes the open-break and allowance checks race-safe: two
  // concurrent starts can't both push.
  const updated = await Session.findOneAndUpdate(
    { _id: session._id, userId: req.user._id, status: 'ACTIVE', breaks: { $size: session.breaks.length } },
    { $push: { breaks: brk } },
    { returnDocument: 'after' },
  );
  if (!updated) {
    const fresh = await Session.findOne({ _id: session._id, userId: req.user._id }, { status: 1 });
    return fresh?.status === 'ACTIVE'
      ? breakFail(res, 409, 'BREAK_ALREADY_OPEN', 'A break is already in progress')
      : breakFail(res, 409, 'SESSION_NOT_ACTIVE', 'Session is no longer active');
  }

  await FocusLog.create({
    sessionId: updated._id,
    userId:    req.user._id,
    event:     FOCUS_EVENT.BREAK_STARTED,
    timestamp: now,
    metadata:  { breakType: brk.type, breakIndex: brk.plannedIndex },
  });

  res.json(Session.toFrontendRecord(updated, resolveTimezone(req.user)));
}));

// ─── POST /api/sessions/:id/breaks/end ───────────────────────────────────────
// Body: { endedAt? (ISO) }. Clamped to [break start, min(now, start + length)].
router.post('/:id/breaks/end', asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);

  const session = await Session.findOne({ _id: req.params.id, userId: req.user._id });
  if (!session) return res.status(404).json({ message: 'Session not found' });
  if (session.status !== 'ACTIVE')
    return breakFail(res, 409, 'SESSION_NOT_ACTIVE', `Session is already ${session.status}`);

  const open = openBreak(session);
  if (!open) return breakFail(res, 409, 'NO_OPEN_BREAK', 'No break is in progress');

  const now = new Date();
  const requested = parseInstant(req.body.endedAt, 'endedAt');
  const { endedAt, endedEarly } = clampBreakEnd(open, requested && requested < now ? requested : now);

  const updated = await Session.findOneAndUpdate(
    {
      _id: session._id, userId: req.user._id, status: 'ACTIVE',
      breaks: { $elemMatch: { startedAt: open.startedAt, endedAt: null } },
    },
    { $set: { 'breaks.$.endedAt': endedAt, 'breaks.$.endedEarly': endedEarly } },
    { returnDocument: 'after' },
  );
  if (!updated) return breakFail(res, 409, 'NO_OPEN_BREAK', 'No break is in progress');

  await FocusLog.create({
    sessionId: updated._id,
    userId:    req.user._id,
    event:     FOCUS_EVENT.BREAK_ENDED,
    timestamp: endedAt,
    metadata:  { reason: endedEarly ? 'EARLY' : 'ELAPSED', breakType: open.type, breakIndex: open.plannedIndex },
  });

  res.json(Session.toFrontendRecord(updated, resolveTimezone(req.user)));
}));

// ─── GET /api/sessions/:id/logs ──────────────────────────────────────────────
router.get('/:id/logs', asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);

  const logs = await FocusLog
    .find({ sessionId: req.params.id, userId: req.user._id })
    .sort({ timestamp: 1 });
  res.json(logs);
}));

// ─── DELETE /api/sessions ─────────────────────────────────────────────────────
// Deletes every finished (COMPLETED / ABANDONED) session of the user in one
// request, with their focus logs, then rebuilds the stats of each affected
// day and the streak once. A running or not-yet-started session is never
// touched. The body must be { confirm: 'DELETE_ALL' }, so a stray call can't
// wipe a history.
const FINISHED = ['COMPLETED', 'ABANDONED'];

router.delete('/', asyncHandler(async (req, res) => {
  if (req.body?.confirm !== 'DELETE_ALL') {
    throw badRequest("Send { confirm: 'DELETE_ALL' } to delete all finished sessions");
  }

  const userId = req.user._id;
  const filter = { userId, status: { $in: FINISHED } };
  const sessions = await Session.find(filter, { _id: 1, dateStr: 1 }).lean();
  if (sessions.length === 0) return res.json({ deleted: 0 });

  const ids = sessions.map(s => s._id);
  await Session.deleteMany({ userId, _id: { $in: ids } });
  await FocusLog.deleteMany({ sessionId: { $in: ids } });

  const tz = resolveTimezone(req.user);
  const days = [...new Set(sessions.map(s => s.dateStr).filter(Boolean))];
  for (const day of days) await Statistics.rebuildForDay(userId, day, tz);
  const status = await getStreakStatus(req.user);
  await Statistics.setStreak(userId, userTodayStr(tz), status.current, status.longest);

  invalidateSuggestion(userId);

  res.json({
    deleted: sessions.length, streak: status.current, longestStreak: status.longest, focusStreak: status,
  });
}));

// ─── DELETE /api/sessions/:id ─────────────────────────────────────────────────
router.delete('/:id', asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);

  const session = await Session.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!session) return res.status(404).json({ message: 'Session not found' });

  await FocusLog.deleteMany({ sessionId: session._id });
  const tz = resolveTimezone(req.user);
  const { status } = await syncStats(req.user, session.dateStr, tz);

  invalidateSuggestion(req.user._id);

  res.json({ deleted: true, focusStreak: status });
}));

export default router;
