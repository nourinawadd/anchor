// Focus Modes (docs/focus-modes.md): mode on create, mode-driven app
// blocking, server-decided Strict strikes, strike sessions kept out of every
// focus-score average and the streak, and the new scoring (blocked-app
// attempts counted but not penalised).
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { useFixedClock } from './helpers/clock.js';
import { createApp } from '../app.js';
import Session from '../models/Session.js';
import Statistics from '../models/Statistics.js';
import { buildUserProfile } from '../services/aiInsightsService.js';
import { buildLightStats } from '../services/aiSuggestionService.js';
import { hourScoresFor } from '../services/planner/planService.js';
import { executeTool, toolContextFor } from '../services/coach/tools.js';
import { decideStrike } from '../routes/sessions.js';
import { userTodayStr, shiftDateStr, localDayStartUtc } from '../utils/datetime.js';

const app = createApp();

// A fixed afternoon, so "today" has room for its sessions at any time of day.
useFixedClock();
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

let seq = 0;
async function makeUser() {
  const reg = await request(app).post('/api/auth/register')
    .send({ name: 'Mode User', email: `mode-${seq++}@example.test`, password: 'sup3rsecret' });
  const token = reg.body.accessToken;
  const cats = await request(app).get('/api/user/categories').set(bearer(token));
  return { token, userId: reg.body.user.id, categoryId: cats.body[0].id };
}

// Started well in the past so reported focus time isn't clamped by wall-clock.
const HOURS_AGO = 3;
function create(u, body = {}, { realClock = false } = {}) {
  const req = request(app).post('/api/sessions').set(bearer(u.token));
  // realClock: the server's real clock, not the startedAt (test/setup.js).
  if (realClock) req.set('x-test-real-clock', '1');
  return req.send({
    categoryId:         u.categoryId,
    timerMode:          'COUNTDOWN',
    plannedDurationSec: 1500,
    timezone:           'UTC',
    startedAt:          new Date(Date.now() - HOURS_AGO * 3600_000).toISOString(),
    ...body,
  });
}

function end(u, id, body = {}) {
  return request(app).patch(`/api/sessions/${id}/end`).set(bearer(u.token)).send(body);
}

/**
 * Strict sessions are also bounded by the server's clock from creation, so a
 * test that "ran" a full session moves createdAt back with startedAt (the raw
 * collection, because mongoose keeps createdAt immutable).
 */
async function ranSince(id, msAgo = HOURS_AGO * 3600_000) {
  await Session.collection.updateOne(
    { _id: new Session.base.Types.ObjectId(id) },
    { $set: { createdAt: new Date(Date.now() - msAgo) } },
  );
}

function logEvent(u, id, event, packageName = 'com.example.app') {
  return request(app).post(`/api/sessions/${id}/log`).set(bearer(u.token))
    .send({ event, metadata: { packageName } });
}

/** A completed session (score 92 with no distractions). */
async function completed(u, body = {}) {
  const s = await create(u, body);
  const e = await end(u, s.body.id, { status: 'COMPLETED', actualDurationSec: 1500 });
  expect(e.status).toBe(200);
  return e.body;
}

/** A Strict session ended early → strike, score 0. */
async function strikeSession(u, body = {}) {
  const s = await create(u, { focusMode: 'STRICT', ...body });
  const e = await end(u, s.body.id, { status: 'ABANDONED', actualDurationSec: 300 });
  expect(e.status).toBe(200);
  expect(e.body.session).toMatchObject({ strike: true, focusScore: 0, status: 'ABANDONED' });
  return e.body;
}

// ─── Create ──────────────────────────────────────────────────────────────────

describe('POST /api/sessions — focusMode', () => {
  it.each([
    ['EASY',   false],
    ['MEDIUM', true],
    ['STRICT', false],
  ])('%s saves the mode and blockApps=%s with every timer type', async (focusMode, blocks) => {
    const u = await makeUser();
    for (const timerMode of ['COUNTDOWN', 'POMODORO']) {
      const res = await create(u, { focusMode, timerMode });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ focusMode, timerMode, blockApps: blocks, strike: false, strikeReason: null });
      const doc = await Session.findById(res.body.id);
      expect(doc.focusMode).toBe(focusMode);
      expect(doc.blockApps).toBe(blocks);
    }
  });

  it('the mode wins over a blockApps value that disagrees', async () => {
    const u = await makeUser();
    expect((await create(u, { focusMode: 'EASY',   blockApps: true  })).body.blockApps).toBe(false);
    expect((await create(u, { focusMode: 'STRICT', blockApps: true  })).body.blockApps).toBe(false);
    expect((await create(u, { focusMode: 'MEDIUM', blockApps: false })).body.blockApps).toBe(true);
  });

  it('refuses HARD without a registered NFC tag (see hardMode.test.js)', async () => {
    const u = await makeUser();
    const res = await create(u, { focusMode: 'HARD' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Hard mode needs an NFC tag/);
    expect(await Session.countDocuments()).toBe(0);
  });

  it('refuses an unknown mode', async () => {
    const u = await makeUser();
    for (const focusMode of ['easy', 'TURBO', 3, true]) {
      const res = await create(u, { focusMode });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/focusMode must be one of: EASY, MEDIUM, STRICT/);
    }
  });

  it('with no mode, saves none and keeps blockApps as sent (default true)', async () => {
    const u = await makeUser();
    const plain = await create(u);
    expect(plain.status).toBe(201);
    expect(plain.body).toMatchObject({ focusMode: null, blockApps: true, strike: false, strikeReason: null });
    expect((await create(u, { blockApps: false })).body.blockApps).toBe(false);
    expect((await create(u, { focusMode: null, blockApps: false })).body).toMatchObject({ focusMode: null, blockApps: false });
  });
});

// ─── End: strikes ────────────────────────────────────────────────────────────

describe('PATCH /api/sessions/:id/end — Strict strikes', () => {
  it('a Strict session ended early is a strike (default reason ENDED_EARLY)', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'STRICT' });
    const res = await end(u, s.id, { status: 'ABANDONED', actualDurationSec: 600 });
    expect(res.status).toBe(200);
    expect(res.body.session).toMatchObject({
      status: 'ABANDONED', completed: false, focusScore: 0,
      focusMode: 'STRICT', strike: true, strikeReason: 'ENDED_EARLY',
    });
    const doc = await Session.findById(s.id);
    expect(doc).toMatchObject({ status: 'ABANDONED', focusScore: 0, strike: true, strikeReason: 'ENDED_EARLY' });
  });

  it('keeps the reason the app sends (LEFT_APP)', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'STRICT' });
    const res = await end(u, s.id, { status: 'ABANDONED', endReason: 'LEFT_APP' });
    expect(res.body.session).toMatchObject({ status: 'ABANDONED', strike: true, strikeReason: 'LEFT_APP', focusScore: 0 });
  });

  it('a missing or unknown status on a Strict session is a strike too', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'STRICT' });
    const res = await end(u, s.id, {});
    expect(res.body.session).toMatchObject({ status: 'ABANDONED', strike: true, strikeReason: 'ENDED_EARLY' });
  });

  it('a full Strict session is completed with no strike', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'STRICT' });
    await ranSince(s.id);
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.body.session).toMatchObject({ status: 'COMPLETED', strike: false, strikeReason: null, focusScore: 92 });
  });

  it('"completed" but clearly shorter than planned is a strike (ENDED_EARLY)', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'STRICT' });
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 600 });
    expect(res.body.session).toMatchObject({
      status: 'ABANDONED', completed: false, strike: true, strikeReason: 'ENDED_EARLY', focusScore: 0,
    });
  });

  it('ignores an endReason on a "completed" session that is too short (always ENDED_EARLY)', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'STRICT' });
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 600, endReason: 'LEFT_APP' });
    expect(res.body.session).toMatchObject({ strike: true, strikeReason: 'ENDED_EARLY' });
  });

  it('allows up to the 60 s clock tolerance short of planned', async () => {
    const u = await makeUser();
    const a = await create(u, { focusMode: 'STRICT' });
    await ranSince(a.body.id);
    const ok = await end(u, a.body.id, { status: 'COMPLETED', actualDurationSec: 1440 });   // 60 s short
    expect(ok.body.session).toMatchObject({ status: 'COMPLETED', strike: false });

    const b = await create(u, { focusMode: 'STRICT' });
    await ranSince(b.body.id);
    const bad = await end(u, b.body.id, { status: 'COMPLETED', actualDurationSec: 1439 });  // 61 s short
    expect(bad.body.session).toMatchObject({ status: 'ABANDONED', strike: true, strikeReason: 'ENDED_EARLY' });
  });

  it('uses the server-clamped focus time, not the claimed one', async () => {
    const u = await makeUser();
    // Started 5 minutes ago: a claim of the full 25 minutes is clamped to ~6.
    const { body: s } = await create(u, { focusMode: 'STRICT', startedAt: new Date(Date.now() - 5 * 60_000).toISOString() });
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.body.session).toMatchObject({ status: 'ABANDONED', strike: true, strikeReason: 'ENDED_EARLY' });
  });

  it('a backdated startedAt is a strike: focus time is bounded by when the server created the session', async () => {
    const u = await makeUser();
    // Created just now, but claims to have started 25 minutes ago.
    const { body: s } = await create(u, { focusMode: 'STRICT', startedAt: new Date(Date.now() - 1500_000).toISOString() }, { realClock: true });
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.body.session).toMatchObject({ status: 'ABANDONED', strike: true, strikeReason: 'ENDED_EARLY', focusScore: 0 });
    expect(res.body.streak).toBe(0);
  });

  it('a future endedAt is a strike: it is clamped to the server clock', async () => {
    const u = await makeUser();
    const now = Date.now();
    const { body: s } = await create(u, { focusMode: 'STRICT', startedAt: new Date(now).toISOString() });
    const res = await end(u, s.id, {
      status: 'COMPLETED', actualDurationSec: 1500, endedAt: new Date(now + 1500_000).toISOString(),
    });
    expect(res.body.session).toMatchObject({ status: 'ABANDONED', strike: true, strikeReason: 'ENDED_EARLY', focusScore: 0 });
    expect((await Session.findById(s.id)).endedAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('works with Pomodoro timers', async () => {
    const u = await makeUser();
    for (const timerMode of ['POMODORO']) {
      const s = await create(u, { focusMode: 'STRICT', timerMode });
      const res = await end(u, s.body.id, { status: 'ABANDONED', endReason: 'LEFT_APP' });
      expect(res.body.session).toMatchObject({ timerMode, strike: true, strikeReason: 'LEFT_APP', focusScore: 0 });
    }
  });

  it('rejects an invalid endReason with 400 and leaves the session running', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'STRICT' });
    const res = await end(u, s.id, { status: 'ABANDONED', endReason: 'BORED' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/endReason must be one of: LEFT_APP, ENDED_EARLY/);
    expect((await Session.findById(s.id)).status).toBe('ACTIVE');
  });
});

describe('PATCH /api/sessions/:id/end — no strike outside Strict', () => {
  it.each(['EASY', 'MEDIUM'])('%s: ending early is allowed, no strike, endReason ignored; COMPLETED before the plan is ended early', async (focusMode) => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode });
    const res = await end(u, s.id, { status: 'ABANDONED', endReason: 'LEFT_APP' });
    expect(res.body.session).toMatchObject({ status: 'ABANDONED', focusScore: null, strike: false, strikeReason: null });

    const { body: t } = await create(u, { focusMode });
    // The app asks for COMPLETED, but 10 of 25 minutes is an early end: kept
    // as ended early (no strike), so it never counts toward streaks or milestones.
    const short = await end(u, t.id, { status: 'COMPLETED', actualDurationSec: 600 });
    expect(short.body.session).toMatchObject({ status: 'ABANDONED', strike: false, focusScore: null });
    expect(short.body.streak).toBe(0);
  });

  it('no mode (older builds): exactly the old behaviour', async () => {
    const u = await makeUser();
    const { body: a } = await create(u);
    const abandoned = await end(u, a.id, { status: 'ABANDONED', endReason: 'LEFT_APP' });
    expect(abandoned.body.session).toMatchObject({ status: 'ABANDONED', focusScore: null, strike: false, strikeReason: null });

    const { body: b } = await create(u);
    const short = await end(u, b.id, { status: 'COMPLETED', actualDurationSec: 750 });
    // Half the plan: an early end, whatever the app asked for (no strike).
    expect(short.body.session).toMatchObject({ status: 'ABANDONED', focusScore: null, strike: false, focusMode: null });

    const { body: c } = await create(u);
    const full = await end(u, c.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(full.body.session).toMatchObject({ status: 'COMPLETED', strike: false, focusMode: null });
  });
});

describe('decideStrike', () => {
  const base = { focusMode: 'STRICT', requestedStatus: 'COMPLETED', endReason: null, actualSec: 1500, plannedSec: 1500 };
  it('only Strict can strike here (Hard is decideHardEnd)', () => {
    for (const focusMode of [null, undefined, 'EASY', 'MEDIUM', 'HARD'])
      expect(decideStrike({ ...base, focusMode, requestedStatus: 'ABANDONED', actualSec: 0 })).toEqual({ strike: false, reason: null });
  });
  it('decides the reason', () => {
    expect(decideStrike(base)).toEqual({ strike: false, reason: null });
    expect(decideStrike({ ...base, requestedStatus: 'ABANDONED' })).toEqual({ strike: true, reason: 'ENDED_EARLY' });
    expect(decideStrike({ ...base, requestedStatus: 'ABANDONED', endReason: 'LEFT_APP' })).toEqual({ strike: true, reason: 'LEFT_APP' });
    expect(decideStrike({ ...base, actualSec: 1000 })).toEqual({ strike: true, reason: 'ENDED_EARLY' });
    // A Hard-only reason sent for a Strict session is ignored.
    expect(decideStrike({ ...base, requestedStatus: 'ABANDONED', endReason: 'TOO_MANY_ATTEMPTS' }))
      .toEqual({ strike: true, reason: 'ENDED_EARLY' });
  });
});

// ─── Every session response carries the fields ───────────────────────────────

describe('session records', () => {
  it('GET /api/sessions returns mode, strike and reason, with defaults for legacy rows', async () => {
    const u = await makeUser();
    await strikeSession(u);
    const legacy = await create(u);
    // A row written before Focus Modes has none of the fields at all.
    await Session.collection.updateOne(
      { _id: (await Session.findById(legacy.body.id))._id },
      { $unset: { focusMode: '', strike: '', strikeReason: '' } },
    );

    const res = await request(app).get('/api/sessions').set(bearer(u.token));
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.map(s => [s.id, s]));
    expect(byId[legacy.body.id]).toMatchObject({ focusMode: null, strike: false, strikeReason: null });
    const strike = res.body.find(s => s.strike);
    expect(strike).toMatchObject({ focusMode: 'STRICT', strikeReason: 'ENDED_EARLY', focusScore: 0 });
  });
});

// ─── Streak ──────────────────────────────────────────────────────────────────

describe('strikes and the streak', () => {
  const today = () => userTodayStr('UTC');
  const todayStart = () => localDayStartUtc(today(), 'UTC');

  it('a strike today does not break yesterday\'s streak and does not extend it', async () => {
    const u = await makeUser();
    const yNoon = new Date(localDayStartUtc(shiftDateStr(today(), -1), 'UTC').getTime() + 12 * 3600_000);
    const y = await create(u, { startedAt: yNoon.toISOString() });
    const yEnd = await end(u, y.body.id, {
      status: 'COMPLETED', actualDurationSec: 1500, endedAt: new Date(yNoon.getTime() + 1500_000).toISOString(),
    });
    expect(yEnd.body.session.dateStr).toBe(shiftDateStr(today(), -1));

    const s = await create(u, { focusMode: 'STRICT', startedAt: todayStart().toISOString() });
    const res = await end(u, s.body.id, { status: 'ABANDONED', endReason: 'LEFT_APP' });
    expect(res.body.session).toMatchObject({ dateStr: today(), strike: true });
    expect(res.body.streak).toBe(1);

    const summary = await request(app).get('/api/analytics/summary?period=week').set(bearer(u.token));
    expect(summary.body.currentStreak).toBe(1);
  });

  it('a strike plus a completed session today counts as one day', async () => {
    const u = await makeUser();
    const start = todayStart();
    const s = await create(u, { focusMode: 'STRICT', startedAt: start.toISOString() });
    await end(u, s.body.id, { status: 'ABANDONED' });

    // 25 minutes: a focus day under the 15-minute rule (docs/gamification.md).
    const c = await create(u, { plannedDurationSec: 1500, startedAt: start.toISOString() });
    const res = await end(u, c.body.id, {
      status: 'COMPLETED', actualDurationSec: 1500, endedAt: new Date(start.getTime() + 1500_000).toISOString(),
    });
    expect(res.body.session.status).toBe('COMPLETED');
    expect(res.body.streak).toBe(1);

    const stat = await Statistics.findOne({ dateStr: today() });
    expect(stat).toMatchObject({ sessionsCompleted: 1, sessionsAbandoned: 1, currentStreak: 1 });
  });
});

// ─── Strike scores of 0 never lower an average ───────────────────────────────

describe('strike scores are kept out of every focus-score average', () => {
  it('Statistics.dailyFocusScore and /analytics/summary averageFocusScore', async () => {
    const u = await makeUser();
    const c = await completed(u);
    await strikeSession(u);
    await strikeSession(u);

    const stat = await Statistics.findOne({ dateStr: c.session.dateStr });
    expect(stat.dailyFocusScore).toBe(92);
    expect(stat.sessionsAbandoned).toBe(2);

    const summary = await request(app).get('/api/analytics/summary?period=week').set(bearer(u.token));
    expect(summary.body.averageFocusScore).toBe(92);
  });

  it('AI insights profile (avgScore) and AI suggestion stats (avgScore)', async () => {
    const u = await makeUser();
    for (let i = 0; i < 3; i++) await completed(u);
    const profileBefore = await buildUserProfile(u.userId);
    const statsBefore   = await buildLightStats(u.userId);
    expect(profileBefore.avgScore).toBe(92);
    expect(statsBefore.avgScore).toBe(92);

    for (let i = 0; i < 3; i++) await strikeSession(u);
    const profileAfter = await buildUserProfile(u.userId);
    const statsAfter   = await buildLightStats(u.userId);
    expect(profileAfter.avgScore).toBe(92);
    expect(profileAfter.sessionCount).toBe(3);
    expect(statsAfter.avgScore).toBe(92);
    expect(statsAfter.recentSessions).toBe(3);
  });

  it('AI coach daily and hourly averages', async () => {
    const u = await makeUser();
    const c = await completed(u);
    const ctx = toolContextFor({ _id: u.userId, settings: { timezone: 'UTC' } });
    const range = { from: shiftDateStr(c.session.dateStr, -1), to: c.session.dateStr };
    const run = async (name) => {
      const out = await executeTool(ctx, name, range);
      expect(out.ok, out.error).toBe(true);
      return out.result;
    };
    const dailyBefore  = await run('getDailyAggregates');
    const hourlyBefore = await run('getHourlyAverages');

    await strikeSession(u);
    const dailyAfter  = await run('getDailyAggregates');
    const hourlyAfter = await run('getHourlyAverages');

    expect(dailyAfter.days[0].avgFocusScore).toBe(92);
    expect(dailyAfter.days[0].avgFocusScore).toBe(dailyBefore.days[0].avgFocusScore);
    expect(dailyAfter.days[0].sessionsAbandoned).toBe(1);
    expect(hourlyAfter.hours).toEqual(hourlyBefore.hours);

    // The per-session list labels the strike so its 0 isn't read as a real score.
    const list = await run('getSessionsByRange');
    expect(list.sessions.find(s => s.strike)).toMatchObject({
      status: 'ABANDONED', focusScore: 0, focusMode: 'STRICT', strike: true, strikeReason: 'ENDED_EARLY',
    });
    expect(list.sessions.find(s => !s.strike)).toMatchObject({ focusMode: null, strikeReason: null });
  });

  it('Study Planner hour scores', async () => {
    const u = await makeUser();
    for (let i = 0; i < 5; i++) await completed(u);
    const before = await hourScoresFor(u.userId, 'UTC');
    expect(before.basedOnHistory).toBe(true);

    for (let i = 0; i < 3; i++) await strikeSession(u);
    const after = await hourScoresFor(u.userId, 'UTC');
    expect(after).toEqual(before);
  });
});

// ─── Scoring: blocked-app attempts are counted but not penalised ─────────────

describe('scoring', () => {
  it('blocked-app attempts do not lower the score; detected distractions do; both are counted', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);   // no mode: Medium's attempts are ignored (hardMode.test.js)
    for (let i = 0; i < 3; i++) await logEvent(u, s.id, 'APP_BLOCKED');
    await logEvent(u, s.id, 'DISTRACTION');

    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    // 80 + 12 − 1×4 (one detected distraction) = 88; the 3 blocks cost nothing.
    expect(res.body.session.focusScore).toBe(88);
    expect(res.body).toMatchObject({ distractionCount: 4, blockedAppAttempts: 3, detectedDistractions: 1 });
  });

  it('only blocked-app attempts → full score', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    for (let i = 0; i < 6; i++) await logEvent(u, s.id, 'APP_BLOCKED');
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.body.session.focusScore).toBe(92);
    expect(res.body).toMatchObject({ distractionCount: 6, blockedAppAttempts: 6, detectedDistractions: 0 });
  });

  it('a strike scores 0 whatever the events', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'STRICT' });
    await logEvent(u, s.id, 'DISTRACTION');
    const res = await end(u, s.id, { status: 'ABANDONED', endReason: 'LEFT_APP' });
    expect(res.body.session.focusScore).toBe(0);
    expect(res.body).toMatchObject({ distractionCount: 1, detectedDistractions: 1, blockedAppAttempts: 0 });
  });
});
