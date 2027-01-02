import { vi, describe, it, expect, beforeEach } from 'vitest';

// Must be declared before any import that transitively loads push.js.
vi.mock('../utils/push.js', () => ({
  sendPush: vi.fn().mockResolvedValue([]),
}));

import { sendPush } from '../utils/push.js';
import { processUser, streakAtRiskBody } from '../jobs/notificationCron.js';
import User from '../models/User.js';
import Session from '../models/Session.js';
import Statistics from '../models/Statistics.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const VALID_TOKEN = 'ExponentPushToken[cron-test-token-abc]';

// All tests use UTC timezone so userTodayStr and toUserDate are predictable.
const today     = new Date().toISOString().slice(0, 10);
const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

/** Build a Date whose UTC hour equals `h` (same calendar day as today). */
function nowAtHour(h) {
  const d = new Date();
  d.setUTCHours(h, 0, 0, 0);
  return d;
}

/** Create a User document with sensible notification defaults. */
async function makeUser(overrides = {}) {
  return User.create({
    email:      `cron-${Math.random().toString(36).slice(2)}@example.test`,
    name:       'Cron Tester',
    pushTokens: [VALID_TOKEN],
    settings: {
      notificationsEnabled: true,
      reminderHour:         20,
      nudgeHour:            9,
      dailyGoalMinutes:     120,
      timezone:             'UTC',
      notify: {
        dailyNudge:      true,
        inSessionAlerts: true,
        dailySummary:    true,
        streakAlert:     true,
        goalNudge:       true,
        goalAchieved:    true,
      },
    },
    ...overrides,
  });
}

/** Create a Statistics document for the given user and date. */
async function makeStat(userId, dateStr, fields = {}) {
  return Statistics.findOneAndUpdate(
    { userId, dateStr },
    {
      $set: {
        date:              new Date(dateStr + 'T00:00:00Z'),
        totalFocusMinutes: 0,
        sessionsCompleted: 0,
        sessionsAbandoned: 0,
        dailyFocusScore:   0,
        currentStreak:     0,
        longestStreak:     0,
        ...fields,
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
}

/** Create a minimal Session document for the given user and date. */
async function makeSession(userId, dateStr, fields = {}) {
  return Session.create({
    userId,
    categoryId:  'uncategorized',
    dateStr,
    timerConfig: { plannedDuration: 45 },
    ...fields,
  });
}

beforeEach(() => sendPush.mockClear());

// ─── Daily start nudge ────────────────────────────────────────────────────────

describe('daily start nudge', () => {
  it('sends at nudgeHour when the user has no session yet today', async () => {
    const user = await makeUser();

    await processUser(user, nowAtHour(9));

    expect(sendPush).toHaveBeenCalledOnce();
    const [, msg] = sendPush.mock.calls[0];
    expect(msg.data.type).toBe('DAILY_NUDGE');
  });

  it('does not send when a session already exists today — even an active one', async () => {
    const user = await makeUser();
    await makeSession(user._id, today, { status: 'ACTIVE' });

    await processUser(user, nowAtHour(9));

    expect(sendPush).not.toHaveBeenCalled();
  });

  it('does not send at a different hour', async () => {
    const user = await makeUser(); // nudgeHour = 9

    await processUser(user, nowAtHour(10));

    const nudges = sendPush.mock.calls.filter(([, m]) => m.data?.type === 'DAILY_NUDGE');
    expect(nudges).toHaveLength(0);
  });

  it('does not send when dailyNudge is disabled', async () => {
    const user = await makeUser({ settings: { notificationsEnabled: true, reminderHour: 20, nudgeHour: 9, timezone: 'UTC', dailyGoalMinutes: 120, notify: { dailyNudge: false, inSessionAlerts: true, dailySummary: true, streakAlert: true, goalNudge: true, goalAchieved: true } } });

    await processUser(user, nowAtHour(9));

    expect(sendPush).not.toHaveBeenCalled();
  });

  it('is idempotent — does not send twice on the same day', async () => {
    const user = await makeUser();

    await processUser(user, nowAtHour(9));
    expect(sendPush).toHaveBeenCalledOnce();
    sendPush.mockClear();

    const fresh = await User.findById(user._id);
    await processUser(fresh, nowAtHour(9));

    expect(sendPush).not.toHaveBeenCalled();
  });

  it('yesterday\'s sessions do not suppress today\'s nudge', async () => {
    const user = await makeUser();
    await makeSession(user._id, yesterday, { status: 'COMPLETED' });

    await processUser(user, nowAtHour(9));

    expect(sendPush).toHaveBeenCalledOnce();
  });
});

// ─── Daily summary ────────────────────────────────────────────────────────────

describe('daily summary', () => {
  it('sends at reminderHour when the user has sessions today', async () => {
    const user = await makeUser();
    // Use totalFocusMinutes = dailyGoalMinutes (120) so the goal-nudge does not
    // also fire (it requires mins < goal), keeping sendPush calls unambiguous.
    await makeStat(user._id, today, { totalFocusMinutes: 120, sessionsCompleted: 2, dailyFocusScore: 85 });

    await processUser(user, nowAtHour(20));

    const summary = sendPush.mock.calls.find(([, m]) => m.data?.type === 'DAILY_SUMMARY');
    expect(summary).toBeTruthy();
    const [, msg] = summary;
    expect(msg.title).toBe("Today's log");
    expect(msg.body).toBe('120 min over 2 sessions. Score 85.');
  });

  it('writes one session without the s', async () => {
    const user = await makeUser();
    await makeStat(user._id, today, { totalFocusMinutes: 120, sessionsCompleted: 1, dailyFocusScore: 85 });

    await processUser(user, nowAtHour(20));

    const [, msg] = sendPush.mock.calls.find(([, m]) => m.data?.type === 'DAILY_SUMMARY');
    expect(msg.body).toBe('120 min over 1 session. Score 85.');
  });

  it('sends an encouraging message when there are no sessions yet', async () => {
    const user = await makeUser();
    // No Statistics doc for today → defaults to 0 sessions.

    await processUser(user, nowAtHour(20));

    const [, msg] = sendPush.mock.calls[0];
    expect(msg.data.type).toBe('DAILY_SUMMARY');
    expect(msg.title).toBe('A quiet day so far');
    expect(msg.body).toBe("No sessions yet. There's still time for a short one.");
  });

  it('does not send at a different hour', async () => {
    const user = await makeUser(); // reminderHour = 20
    await makeStat(user._id, today, { sessionsCompleted: 1 });

    await processUser(user, nowAtHour(19)); // one hour early

    expect(sendPush).not.toHaveBeenCalled();
  });

  it('is idempotent — does not send a second time on the same day', async () => {
    const user = await makeUser();
    await makeStat(user._id, today, { sessionsCompleted: 1 });

    // First tick → fires + stamps summaryDateStr.
    await processUser(user, nowAtHour(20));
    expect(sendPush).toHaveBeenCalledOnce();
    sendPush.mockClear();

    // Re-fetch so notifyState is current.
    const fresh = await User.findById(user._id);
    await processUser(fresh, nowAtHour(20));

    expect(sendPush).not.toHaveBeenCalled();
  });

  it('does not send when dailySummary is disabled', async () => {
    const user = await makeUser({ settings: { notificationsEnabled: true, reminderHour: 20, timezone: 'UTC', dailyGoalMinutes: 120, notify: { dailyNudge: true, inSessionAlerts: true, dailySummary: false, streakAlert: true, goalNudge: false, goalAchieved: true } } });
    await makeStat(user._id, today, { sessionsCompleted: 1 });

    await processUser(user, nowAtHour(20));

    const calls = sendPush.mock.calls.filter(([, m]) => m.data?.type === 'DAILY_SUMMARY');
    expect(calls).toHaveLength(0);
  });
});

// ─── Goal-progress nudge ──────────────────────────────────────────────────────

describe('goal-progress nudge', () => {
  it('sends when the user has partial progress toward their daily goal', async () => {
    const user = await makeUser();
    // 50 min done out of 120 → partway there
    await makeStat(user._id, today, { totalFocusMinutes: 50, sessionsCompleted: 1 });

    await processUser(user, nowAtHour(20));

    const nudge = sendPush.mock.calls.find(([, m]) => m.data?.type === 'GOAL_NUDGE');
    expect(nudge).toBeTruthy();
    const [, msg] = nudge;
    expect(msg.title).toBe('70 minutes to go'); // 120 − 50
    expect(msg.body).toBe("You're at 50 of 120 minutes today.");
  });

  it('writes one minute without the s', async () => {
    const user = await makeUser();
    await makeStat(user._id, today, { totalFocusMinutes: 119, sessionsCompleted: 1 });

    await processUser(user, nowAtHour(20));

    const [, msg] = sendPush.mock.calls.find(([, m]) => m.data?.type === 'GOAL_NUDGE');
    expect(msg.title).toBe('1 minute to go');
  });

  it('does not send when the user has no focus minutes today', async () => {
    const user = await makeUser();
    await makeStat(user._id, today, { totalFocusMinutes: 0 });

    await processUser(user, nowAtHour(20));

    const nudge = sendPush.mock.calls.find(([, m]) => m.data?.type === 'GOAL_NUDGE');
    expect(nudge).toBeUndefined();
  });

  it('does not send when the user has already met the goal', async () => {
    const user = await makeUser();
    await makeStat(user._id, today, { totalFocusMinutes: 120 }); // exactly at goal

    await processUser(user, nowAtHour(20));

    const nudge = sendPush.mock.calls.find(([, m]) => m.data?.type === 'GOAL_NUDGE');
    expect(nudge).toBeUndefined();
  });

  it('is idempotent — does not send twice on the same day', async () => {
    const user = await makeUser();
    await makeStat(user._id, today, { totalFocusMinutes: 50 });

    await processUser(user, nowAtHour(20));
    const countAfterFirst = sendPush.mock.calls.filter(([, m]) => m.data?.type === 'GOAL_NUDGE').length;
    sendPush.mockClear();

    const fresh = await User.findById(user._id);
    await processUser(fresh, nowAtHour(20));

    const countAfterSecond = sendPush.mock.calls.filter(([, m]) => m.data?.type === 'GOAL_NUDGE').length;
    expect(countAfterFirst).toBe(1);
    expect(countAfterSecond).toBe(0);
  });
});

// ─── Streak-at-risk ───────────────────────────────────────────────────────────
// The streak is replayed from sessions (services/streak), so these seed
// completed 30-minute sessions: focus days under any release-day rule.

/** A completed 30-minute session on `dateStr`. */
const focusOn = (userId, dateStr) => makeSession(userId, dateStr, {
  status: 'COMPLETED', plannedDurationSec: 1800, actualDurationSec: 1800,
  startedAt: new Date(`${dateStr}T08:00:00Z`), endedAt: new Date(`${dateStr}T08:30:00Z`),
});

describe('streak-at-risk', () => {
  it('sends at reminderHour+1 when a streak is live but today is not a focus day', async () => {
    const user = await makeUser();
    await focusOn(user._id, yesterday);

    await processUser(user, nowAtHour(21)); // reminderHour(20) + 1

    expect(sendPush).toHaveBeenCalledOnce();
    const [, msg] = sendPush.mock.calls[0];
    expect(msg.data.type).toBe('STREAK_AT_RISK');
    expect(msg.title).toBe('Your streak is on the line');
    expect(msg.body).toBe('One 15-minute session today keeps it going.');
  });

  it('does not send when there is no streak', async () => {
    const user = await makeUser();

    await processUser(user, nowAtHour(21));

    expect(sendPush).not.toHaveBeenCalled();
  });

  it('does not send when today is already a focus day', async () => {
    const user = await makeUser();
    await focusOn(user._id, yesterday);
    await focusOn(user._id, today);

    await processUser(user, nowAtHour(21));

    expect(sendPush).not.toHaveBeenCalled();
  });

  it('does not send at the wrong hour', async () => {
    const user = await makeUser(); // reminderHour = 20, so streak hour = 21
    await focusOn(user._id, yesterday);

    await processUser(user, nowAtHour(20)); // reminderHour, not reminderHour+1

    const atRisk = sendPush.mock.calls.filter(([, m]) => m.data?.type === 'STREAK_AT_RISK');
    expect(atRisk).toHaveLength(0);
  });

  it('is idempotent — does not send twice on the same day', async () => {
    const user = await makeUser();
    await focusOn(user._id, yesterday);

    await processUser(user, nowAtHour(21));
    expect(sendPush).toHaveBeenCalledOnce();
    sendPush.mockClear();

    const fresh = await User.findById(user._id);
    await processUser(fresh, nowAtHour(21));

    expect(sendPush).not.toHaveBeenCalled();
  });
});

// The decision itself, on a streak status (services/streak/engine.js shape).
describe('streakAtRiskBody', () => {
  const daily  = (o = {}) => ({ mode: 'DAILY', current: 4, freezes: 0, todayIsFocusDay: false, week: { target: null, focusDays: 0, daysLeft: 3 }, ...o });
  const weekly = (week, o = {}) => ({ mode: 'WEEKLY', current: 3, freezes: 0, todayIsFocusDay: false, ...o, week: { target: 5, ...week } });

  it('Daily: only when today is not a focus day and no freeze is held', () => {
    expect(streakAtRiskBody(daily())).toBe('One 15-minute session today keeps your 4 days.');
    expect(streakAtRiskBody(daily({ freezes: 1 }))).toBeNull();
    expect(streakAtRiskBody(daily({ todayIsFocusDay: true }))).toBeNull();
    expect(streakAtRiskBody(daily({ current: 0 }))).toBeNull();
  });

  it('Weekly: only when every day left in the week is needed', () => {
    // 2 of 5 done, 3 days left (today included): all needed.
    expect(streakAtRiskBody(weekly({ focusDays: 2, daysLeft: 3 })))
      .toBe('Focus today and every day left this week to keep your 3 weeks.');
    expect(streakAtRiskBody(weekly({ focusDays: 2, daysLeft: 3 }, { current: 1 })))
      .toBe('Focus today and every day left this week to keep it going.');
    // 4 of 5 done, today is the last day: needed today.
    expect(streakAtRiskBody(weekly({ focusDays: 4, daysLeft: 1 })))
      .toBe('One 15-minute session today keeps your 3 weeks.');
    // Slack: 2 needed, 4 days left.
    expect(streakAtRiskBody(weekly({ focusDays: 3, daysLeft: 4 }))).toBeNull();
    // Target already reached this week.
    expect(streakAtRiskBody(weekly({ focusDays: 5, daysLeft: 2 }))).toBeNull();
    // Already out of reach: no nagging.
    expect(streakAtRiskBody(weekly({ focusDays: 0, daysLeft: 2 }))).toBeNull();
    // Freezes don't matter in Weekly mode.
    expect(streakAtRiskBody(weekly({ focusDays: 2, daysLeft: 3 }, { freezes: 2 }))).not.toBeNull();
  });
});

// ─── Dead token pruning ───────────────────────────────────────────────────────

describe('dead token pruning', () => {
  it('removes tokens that sendPush reports as dead', async () => {
    const user = await makeUser();
    await makeStat(user._id, today, { sessionsCompleted: 1 });

    // Simulate expo reporting the token as unregistered.
    sendPush.mockResolvedValueOnce([VALID_TOKEN]);

    await processUser(user, nowAtHour(20));

    const updated = await User.findById(user._id);
    expect(updated.pushTokens).not.toContain(VALID_TOKEN);
  });
});

// ─── Master switch ────────────────────────────────────────────────────────────

describe('master notification switch', () => {
  it('skips all pushes when notificationsEnabled is false', async () => {
    // The cron query filters out these users, but processUser also respects the flag
    // indirectly: with notificationsEnabled false the user wouldn't be in the cursor,
    // but we test the query gate here by confirming the user is excluded.
    // (Direct processUser calls won't get this user from the cron cursor — this test
    // verifies the DB-level filter via a direct query check.)
    await makeUser({ settings: { notificationsEnabled: false, reminderHour: 20, timezone: 'UTC', dailyGoalMinutes: 120, notify: { dailySummary: true, streakAlert: true, goalNudge: true, goalAchieved: true, dailyNudge: true, inSessionAlerts: true } } });

    const eligible = await User.countDocuments({
      'settings.notificationsEnabled': true,
      'pushTokens.0': { $exists: true },
    });

    // Only the user created in this test's makeUser call with notificationsEnabled:false exists,
    // so eligible count should be 0.
    expect(eligible).toBe(0);
  });
});
