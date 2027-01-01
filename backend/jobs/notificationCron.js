import cron from 'node-cron';
import User from '../models/User.js';
import Session from '../models/Session.js';
import Statistics from '../models/Statistics.js';
import { sendPush } from '../utils/push.js';
import { getStreakStatus } from '../services/streak/index.js';
import { MIN_FOCUS_SEC, STREAK_MODE } from '../constants/streak.js';
import { localHourOf, userTodayStr, resolveTimezone } from '../utils/datetime.js';
import logger from '../utils/logger.js';

/** "1 minute", "2 minutes". */
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ─── Per-user processing ──────────────────────────────────────────────────────

export async function processUser(user, now) {
  const tz           = resolveTimezone(user);
  const hour         = localHourOf(now, tz);
  const today        = userTodayStr(tz);
  const reminderHour = user.settings?.reminderHour ?? 20;
  const nudgeHour    = user.settings?.nudgeHour    ?? 9;
  const notify       = user.settings?.notify        ?? {};
  const notifyState  = user.notifyState             ?? {};

  const dead         = [];
  const stateUpdates = {};

  // ── At nudgeHour (morning): start nudge ───────────────────────────────────
  // Only when the user hasn't created any session yet that day — a raw Session
  // check, not Statistics, so an in-progress session also counts as "started".
  if (hour === nudgeHour && notify.dailyNudge && notifyState.nudgeDateStr !== today) {
    const hasSessionToday = await Session.exists({ userId: user._id, dateStr: today });
    if (!hasSessionToday) {
      const dead2 = await sendPush(user.pushTokens, {
        title: 'Ready when you are',
        body:  'One session is enough to get today moving.',
        data:  { type: 'DAILY_NUDGE' },
      });
      dead.push(...dead2);
      stateUpdates['notifyState.nudgeDateStr'] = today;
    }
  }

  // ── At reminderHour: daily summary + goal-progress nudge ─────────────────
  if (hour === reminderHour) {
    const stat = await Statistics.findOne(
      { userId: user._id, dateStr: today },
      { totalFocusMinutes: 1, sessionsCompleted: 1, dailyFocusScore: 1 },
    );
    const mins     = stat?.totalFocusMinutes ?? 0;
    const sessions = stat?.sessionsCompleted ?? 0;
    const score    = stat?.dailyFocusScore   ?? 0;

    if (notify.dailySummary && notifyState.summaryDateStr !== today) {
      const text = sessions > 0
        ? { title: "Today's log", body: `${mins} min over ${count(sessions, 'session')}. Score ${score}.` }
        : { title: 'A quiet day so far', body: "No sessions yet. There's still time for a short one." };
      const dead2 = await sendPush(user.pushTokens, {
        ...text,
        data: { type: 'DAILY_SUMMARY' },
      });
      dead.push(...dead2);
      stateUpdates['notifyState.summaryDateStr'] = today;
    }

    // Goal-progress nudge: some progress but not yet at goal.
    const goal = user.settings?.dailyGoalMinutes ?? 120;
    if (notify.goalNudge && notifyState.goalDateStr !== today && mins > 0 && mins < goal) {
      const remaining = goal - mins;
      const dead2 = await sendPush(user.pushTokens, {
        title: `${count(remaining, 'minute')} to go`,
        body:  `You're at ${mins} of ${count(goal, 'minute')} today.`,
        data:  { type: 'GOAL_NUDGE' },
      });
      dead.push(...dead2);
      stateUpdates['notifyState.goalDateStr'] = today;
    }
  }

  // ── At reminderHour+1: streak-at-risk ────────────────────────────────────
  if (hour === (reminderHour + 1) % 24) {
    if (notify.streakAlert && notifyState.streakDateStr !== today) {
      const streak = await getStreakStatus(user, { now, persist: false });
      const body = streakAtRiskBody(streak);
      if (body) {
        const dead2 = await sendPush(user.pushTokens, {
          title: 'Your streak is on the line',
          body,
          data:  { type: 'STREAK_AT_RISK' },
        });
        dead.push(...dead2);
        stateUpdates['notifyState.streakDateStr'] = today;
      }
    }
  }

  // Flush idempotency stamps and prune dead tokens in a single write.
  if (!Object.keys(stateUpdates).length && !dead.length) return;

  const update = {};
  if (Object.keys(stateUpdates).length) update.$set  = stateUpdates;
  if (dead.length)                       update.$pull = { pushTokens: { $in: dead } };
  await User.findByIdAndUpdate(user._id, update);
}

/**
 * The streak-at-risk text, or null when the streak isn't at risk tonight
 * (docs/gamification.md, "Streak-at-risk notification"). Only a live streak
 * with today not yet a focus day can be at risk.
 *   Daily:  only when the user has no freeze to cover today.
 *   Weekly: only when every day left in the week is needed for the target.
 */
export function streakAtRiskBody(streak) {
  if (streak.current <= 0 || streak.todayIsFocusDay) return null;
  const unit  = streak.mode === STREAK_MODE.WEEKLY ? 'weeks' : 'days';
  const kept  = streak.current === 1 ? 'it going' : `your ${streak.current} ${unit}`;
  const today = `One ${MIN_FOCUS_SEC / 60}-minute session today keeps ${kept}.`;
  if (streak.mode === STREAK_MODE.WEEKLY) {
    const needed = streak.week.target - streak.week.focusDays;
    if (needed <= 0 || needed !== streak.week.daysLeft) return null;
    return needed === 1
      ? today
      : `Focus today and every day left this week to keep ${kept}.`;
  }
  if (streak.freezes > 0) return null;
  return today;
}

// ─── Cron tick ────────────────────────────────────────────────────────────────

async function runNotificationCron() {
  const now = new Date();
  logger.info('[notifCron] tick');

  // Stream eligible users; never load the full collection into memory.
  const cursor = User.find({
    'settings.notificationsEnabled': true,
    'pushTokens.0': { $exists: true },
  }).cursor();

  for await (const user of cursor) {
    try {
      await processUser(user, now);
    } catch (err) {
      logger.error({ err, userId: user._id }, '[notifCron] user error');
    }
  }
}

// ─── Export ───────────────────────────────────────────────────────────────────

export function startNotificationCron() {
  cron.schedule('0 * * * *', () => {
    runNotificationCron().catch(err =>
      logger.error({ err }, '[notifCron] run failed'),
    );
  });
  logger.info('[notifCron] scheduled (0 * * * *)');
}
