// Milestones through the API (docs/gamification.md §4 + "Build decisions →
// Milestones"): each one the server can award now, the NFC tag a session was
// started with, past history, deleted sessions, Weekly mode, and two sessions
// ending together. The lost/rebuilt streak rule itself is covered on a fixed
// calendar in streakEngine.test.js.
import { vi, describe, it, expect } from 'vitest';

// Release day in the past, so the 15-minute rule applies on every date used.
vi.mock('../constants/streak.js', async (importOriginal) => ({
  ...(await importOriginal()),
  STREAK_RELEASE_DATE: '2020-01-01',
}));

import request from 'supertest';
import { useFixedClock } from './helpers/clock.js';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Session from '../models/Session.js';
import Milestone from '../models/Milestone.js';
import { userTodayStr, shiftDateStr, localDayStartUtc } from '../utils/datetime.js';
import { weekStartOf } from '../services/streak/engine.js';
import { MILESTONE_KEYS } from '../services/milestones/definitions.js';

const app = createApp();

// A fixed afternoon, so "today" has room for its sessions at any time of day.
useFixedClock();
const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const HOUR = 3600;

let seq = 0;
async function makeUser() {
  const reg = await request(app).post('/api/auth/register')
    .send({ name: 'M', email: `milestone-${seq++}@example.test`, password: 'sup3rsecret' });
  const token = reg.body.accessToken;
  const cats = await request(app).get('/api/user/categories').set(bearer(token));
  const userId = (await User.findOne({ email: reg.body.user.email }))._id;
  return { token, userId, categoryId: cats.body[0].id };
}

const today = () => userTodayStr('UTC');
const daysAgo = (n) => shiftDateStr(today(), -n);
const at = (dateStr, hour = 9, minute = 0) =>
  new Date(localDayStartUtc(dateStr, 'UTC').getTime() + (hour * 60 + minute) * 60_000);

/** Start a session through the API (UTC user). */
async function start(u, { startedAt = at(daysAgo(1)), sec = 1800, nfcTagUid } = {}) {
  const res = await request(app).post('/api/sessions').set(bearer(u.token)).send({
    categoryId: u.categoryId, timerMode: 'COUNTDOWN',
    plannedDurationSec: Math.min(480 * 60, Math.max(60, sec)),
    startedAt: startedAt.toISOString(), timezone: 'UTC', nfcTagUid,
  });
  expect(res.status).toBe(201);
  return { id: res.body.id, startedAt, body: res.body };
}

/** End a started session after `sec` focus seconds. Returns the reply body. */
async function finish(u, s, { sec = 1800, status = 'COMPLETED' } = {}) {
  const res = await request(app).patch(`/api/sessions/${s.id}/end`).set(bearer(u.token)).send({
    status, actualDurationSec: sec, endedAt: new Date(s.startedAt.getTime() + sec * 1000).toISOString(),
  });
  expect(res.status).toBe(200);
  return res.body;
}

/** A session through the API, start to end. */
async function session(u, { startedAt, sec = 1800, status = 'COMPLETED', nfcTagUid } = {}) {
  return finish(u, await start(u, { startedAt, sec, nfcTagUid }), { sec, status });
}

const earnedKeys = (body) => body.milestonesEarned.map(m => m.key);

async function milestones(u) {
  const res = await request(app).get('/api/milestones').set(bearer(u.token));
  expect(res.status).toBe(200);
  return Object.fromEntries(res.body.milestones.map(m => [m.key, m]));
}

/**
 * Write a finished session straight to the database, as one from before
 * Milestones shipped (no afterMilestonesRelease) unless `released`.
 */
function seed(u, dateStr, { sec = 1800, status = 'COMPLETED', hour = 9, nfcTagUid = null, released = false } = {}) {
  const startedAt = at(dateStr, hour);
  return Session.create({
    userId: u.userId, categoryId: u.categoryId, status, timerMode: 'COUNTDOWN',
    plannedDurationSec: sec, actualDurationSec: sec, dateStr, timezone: 'UTC',
    startedAt, endedAt: new Date(startedAt.getTime() + sec * 1000),
    focusScore: status === 'COMPLETED' ? 80 : null, nfcTagUid, afterMilestonesRelease: released,
  });
}

/** Mark the first check as done, so seeded sessions count as new history. */
const markChecked = (u) => User.updateOne({ _id: u.userId }, { $set: { milestonesCheckedAt: new Date() } });

// ─── The list ────────────────────────────────────────────────────────────────

describe('GET /api/milestones', () => {
  it('lists every server milestone, locked, with its requirement and progress', async () => {
    const u = await makeUser();
    const res = await request(app).get('/api/milestones').set(bearer(u.token));
    expect(res.status).toBe(200);
    expect(res.body.milestones.map(m => m.key)).toEqual([
      'FIRST_DROP', 'HANDS_ON', 'DEEP_DIVE', 'UNBROKEN_CHAIN', 'STEADY_WEEK', 'MOORED',
      'BACK_IN_THE_WATER', 'TEN_FATHOMS', 'HUNDRED_FATHOMS', 'SHARP_MEMORY',
    ]);
    expect(MILESTONE_KEYS).not.toContain('HOLDING_THE_LINE');
    expect(MILESTONE_KEYS).not.toContain('IRON_GRIP');
    expect(res.body.milestones[0]).toEqual({
      key: 'FIRST_DROP', title: 'First Drop', requirement: 'Complete your first full session of 15 minutes or more',
      earned: false, earnedAt: null, fromHistory: false,
      progress: { current: 0, target: 1, unit: 'sessions' },
    });
  });

  it('Sharp Memory stays locked at 0 of 25', async () => {
    const u = await makeUser();
    for (let i = 0; i < 3; i++) await session(u, { startedAt: at(daysAgo(1), 8 + i) });
    const m = await milestones(u);
    expect(m.SHARP_MEMORY).toMatchObject({ earned: false, progress: { current: 0, target: 25, unit: 'cards' } });
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/milestones')).status).toBe(401);
  });
});

// ─── NFC tag on start ────────────────────────────────────────────────────────

describe('session started with an NFC tag', () => {
  it('keeps a tag registered to this user, normalized; ignores any other', async () => {
    const u = await makeUser();
    const other = await makeUser();
    await request(app).post('/api/user/nfc-tags').set(bearer(u.token)).send({ uid: 'AA:BB:01' });
    await request(app).post('/api/user/nfc-tags').set(bearer(other.token)).send({ uid: 'CC:DD:02' });

    const mine = await start(u, { nfcTagUid: ' aa:bb:01 ' });
    expect(mine.body.startedWithTag).toBe(true);
    expect((await Session.findById(mine.id)).nfcTagUid).toBe('AA:BB:01');

    for (const nfcTagUid of ['EE:FF:03', 'CC:DD:02', undefined]) {
      const s = await start(u, { nfcTagUid });
      expect(s.body.startedWithTag).toBe(false);
      expect((await Session.findById(s.id)).nfcTagUid).toBeNull();
    }

    const list = await request(app).get('/api/sessions').set(bearer(u.token));
    expect(list.body.find(s => s.id === mine.id).startedWithTag).toBe(true);
  });
});

// ─── Each milestone ──────────────────────────────────────────────────────────

describe('First Drop and Hands-On', () => {
  it('need a completed session; Hands-On needs one started with a registered tag', async () => {
    const u = await makeUser();
    await request(app).post('/api/user/nfc-tags').set(bearer(u.token)).send({ uid: 'AA:BB:01' });

    const abandoned = await session(u, { startedAt: at(daysAgo(1), 8), sec: 600, status: 'ABANDONED', nfcTagUid: 'AA:BB:01' });
    expect(abandoned.milestonesEarned).toEqual([]);

    const unregistered = await session(u, { startedAt: at(daysAgo(1), 9), nfcTagUid: 'ZZ:ZZ' });
    expect(unregistered.milestonesEarned).toEqual([
      { key: 'FIRST_DROP', title: 'First Drop', earnedAt: expect.any(String) },
    ]);

    const tagged = await session(u, { startedAt: at(daysAgo(1), 10), nfcTagUid: 'AA:BB:01' });
    expect(earnedKeys(tagged)).toEqual(['HANDS_ON']);

    // Earned once: a later session announces neither again.
    const again = await session(u, { startedAt: at(daysAgo(1), 11), nfcTagUid: 'AA:BB:01' });
    expect(again.milestonesEarned).toEqual([]);

    const m = await milestones(u);
    expect(m.FIRST_DROP).toMatchObject({ earned: true, fromHistory: false, progress: null });
    expect(m.FIRST_DROP.earnedAt).toBe(unregistered.milestonesEarned[0].earnedAt);
    expect(await Milestone.findOne({ userId: u.userId, key: 'HANDS_ON' }))
      .toMatchObject({ sessionId: expect.anything(), fromHistory: false });
  });
});

describe('Deep Dive', () => {
  it('needs 90 minutes of focus, less the 60-second tolerance', async () => {
    const u = await makeUser();
    // 88:59 is just under 90 minutes less the tolerance (89:00).
    const short = await session(u, { startedAt: at(daysAgo(1), 8), sec: 89 * 60 - 1 });
    expect(earnedKeys(short)).not.toContain('DEEP_DIVE');
    expect((await milestones(u)).DEEP_DIVE.progress).toEqual({ current: 88, target: 90, unit: 'minutes' });

    // Ended early: an abandoned 2-hour session doesn't count.
    const early = await session(u, { startedAt: at(daysAgo(1), 10), sec: 120 * 60, status: 'ABANDONED' });
    expect(earnedKeys(early)).not.toContain('DEEP_DIVE');

    const deep = await session(u, { startedAt: at(daysAgo(1), 13), sec: 90 * 60 - 30 });
    expect(earnedKeys(deep)).toContain('DEEP_DIVE');
  });
});

describe('Unbroken Chain', () => {
  it('needs 10 completed sessions in a row; one ended early restarts the count', async () => {
    const u = await makeUser();
    const base = at(daysAgo(2), 0);
    let i = 0;
    const next = (status = 'COMPLETED', sec = 15 * 60) =>
      session(u, { startedAt: new Date(base.getTime() + (i++) * 20 * 60_000), sec, status });

    for (let n = 0; n < 9; n++) await next();
    await next('ABANDONED');
    for (let n = 0; n < 9; n++) expect(earnedKeys(await next())).not.toContain('UNBROKEN_CHAIN');
    expect((await milestones(u)).UNBROKEN_CHAIN.progress).toEqual({ current: 9, target: 10, unit: 'sessions' });

    // A completed 2-minute session neither counts nor breaks the chain.
    expect(earnedKeys(await next('COMPLETED', 120))).not.toContain('UNBROKEN_CHAIN');
    expect((await milestones(u)).UNBROKEN_CHAIN.progress).toEqual({ current: 9, target: 10, unit: 'sessions' });

    expect(earnedKeys(await next())).toContain('UNBROKEN_CHAIN');
  });
});

describe('Steady Week and Moored (Daily)', () => {
  it('Steady Week at a 7-day streak', async () => {
    const u = await makeUser();
    await markChecked(u);
    for (let n = 6; n >= 1; n--) await seed(u, daysAgo(n), { released: true });

    const before = await milestones(u);
    expect(before.STEADY_WEEK).toMatchObject({
      earned: false, requirement: 'Reach a 7-day streak', progress: { current: 6, target: 7, unit: 'days' },
    });

    const body = await session(u, { startedAt: at(today(), 0) });
    expect(earnedKeys(body)).toContain('STEADY_WEEK');
    expect(earnedKeys(body)).not.toContain('MOORED');
    expect((await milestones(u)).MOORED.progress).toEqual({ current: 7, target: 30, unit: 'days' });
  });

  it('Moored at a 30-day streak', async () => {
    const u = await makeUser();
    await markChecked(u);
    for (let n = 29; n >= 1; n--) await seed(u, daysAgo(n), { released: true });
    const body = await session(u, { startedAt: at(today(), 0) });
    expect(earnedKeys(body)).toEqual(expect.arrayContaining(['STEADY_WEEK', 'MOORED']));
  });

  it('short sessions don\'t make a streak day', async () => {
    const u = await makeUser();
    await markChecked(u);
    for (let n = 6; n >= 1; n--) await seed(u, daysAgo(n), { released: true });
    const body = await session(u, { startedAt: at(today(), 0), sec: 10 * 60 });
    expect(earnedKeys(body)).not.toContain('STEADY_WEEK');
  });
});

describe('Back in the Water (Daily)', () => {
  it('a 3-day streak lost, then 3 days again', async () => {
    const u = await makeUser();
    await markChecked(u);
    for (const n of [10, 9, 8, 2, 1]) await seed(u, daysAgo(n), { released: true });

    expect((await milestones(u)).BACK_IN_THE_WATER).toMatchObject({
      earned: false, requirement: 'Rebuild a 3-day streak after losing one',
      progress: { current: 2, target: 3, unit: 'days' },
    });
    expect(earnedKeys(await session(u, { startedAt: at(today(), 0) }))).toContain('BACK_IN_THE_WATER');
  });

  it('a lost 2-day streak doesn\'t count, and progress waits for a loss', async () => {
    const u = await makeUser();
    await markChecked(u);
    for (const n of [9, 8, 2, 1]) await seed(u, daysAgo(n), { released: true });
    const body = await session(u, { startedAt: at(today(), 0) });
    expect(earnedKeys(body)).not.toContain('BACK_IN_THE_WATER');
    expect((await milestones(u)).BACK_IN_THE_WATER.progress).toEqual({ current: 0, target: 3, unit: 'days' });
  });
});

describe('Ten and Hundred Fathoms', () => {
  it('count total focus hours, shown to one decimal', async () => {
    const u = await makeUser();
    await session(u, { startedAt: at(daysAgo(2), 1), sec: 6.5 * HOUR });
    expect((await milestones(u)).TEN_FATHOMS.progress).toEqual({ current: 6.5, target: 10, unit: 'hours' });

    // Abandoned focus time doesn't count.
    const abandoned = await session(u, { startedAt: at(daysAgo(2), 9), sec: 4 * HOUR, status: 'ABANDONED' });
    expect(earnedKeys(abandoned)).not.toContain('TEN_FATHOMS');

    // 9.99 h rounds down, never to "10 of 10".
    await session(u, { startedAt: at(daysAgo(1), 1), sec: 3.49 * HOUR });
    expect((await milestones(u)).TEN_FATHOMS.progress).toEqual({ current: 9.9, target: 10, unit: 'hours' });

    const body = await session(u, { startedAt: at(daysAgo(1), 6), sec: 60 });
    expect(earnedKeys(body)).toContain('TEN_FATHOMS');
    expect((await milestones(u)).HUNDRED_FATHOMS.progress).toEqual({ current: 10, target: 100, unit: 'hours' });
  });

  it('Hundred Fathoms at 100 hours', async () => {
    const u = await makeUser();
    await markChecked(u);
    for (let n = 1; n <= 12; n++) await seed(u, daysAgo(n + 1), { sec: 8 * HOUR, released: true });  // 96 h
    const body = await session(u, { startedAt: at(daysAgo(1), 1), sec: 4 * HOUR });
    expect(earnedKeys(body)).toEqual(expect.arrayContaining(['TEN_FATHOMS', 'HUNDRED_FATHOMS']));
  });
});

// ─── Weekly mode ─────────────────────────────────────────────────────────────

describe('Weekly mode', () => {
  // The fixed clock's today (Wed 13 Jan 2027) is the 5th day of its week, so
  // 4 seeded days plus a session today meet a 5-day goal.

  /** A Weekly user (goal `target` days) since 8 weeks ago; the first check already ran. */
  async function weeklyUser(target = 5) {
    const u = await makeUser();
    const since = shiftDateStr(weekStartOf(today()), -56);
    await User.updateOne({ _id: u.userId }, { $set: {
      'settings.streakMode': 'WEEKLY', 'settings.weeklyTarget': target,
      streakRuleHistory: [{ mode: 'WEEKLY', weeklyTarget: target, effectiveFrom: since }],
      milestonesCheckedAt: new Date(),
    } });
    return u;
  }
  /** The first `days` days of the week `n` weeks before this one (0 = this week). */
  const weekDays = (n, days = 5) =>
    Array.from({ length: days }, (_, i) => shiftDateStr(weekStartOf(today()), -7 * n + i));
  const seedWeek = async (u, n, days = 5) => {
    for (const d of weekDays(n, days)) await seed(u, d, { released: true });
  };

  it('Steady Week is 1 week and Moored is 5 weeks, with a goal of 5+ days', async () => {
    const u = await weeklyUser();
    for (const n of [4, 3, 2, 1]) await seedWeek(u, n);
    await seedWeek(u, 0, 4);

    const before = await milestones(u);
    // The seeded weeks were never checked, so nothing is saved yet.
    expect(before.STEADY_WEEK.earned).toBe(false);
    expect(before.MOORED).toMatchObject({
      requirement: 'Reach a 5-week streak with a goal of 5+ focus days a week',
      progress: { current: 4, target: 5, unit: 'weeks' },
    });

    const body = await session(u, { startedAt: at(today(), 0) });
    expect(earnedKeys(body)).toEqual(expect.arrayContaining(['STEADY_WEEK', 'MOORED']));
  });

  it('Steady Week at the first week', async () => {
    const u = await weeklyUser();
    const m = await milestones(u);
    expect(m.STEADY_WEEK).toMatchObject({
      requirement: 'Reach a 1-week streak with a goal of 5+ focus days a week',
      progress: { current: 0, target: 1, unit: 'weeks' },
    });
    await seedWeek(u, 0, 4);
    const body = await session(u, { startedAt: at(today(), 0) });
    expect(earnedKeys(body)).toContain('STEADY_WEEK');
    expect(earnedKeys(body)).not.toContain('MOORED');
  });

  it('a goal under 5 days earns no streak milestone, however many weeks', async () => {
    const u = await weeklyUser(1);
    for (const n of [5, 4, 3, 2, 1]) await seed(u, weekDays(n, 1)[0], { released: true });
    const body = await session(u, { startedAt: at(today(), 0) });
    expect(body.focusStreak).toMatchObject({ current: 6, unit: 'weeks' });
    expect(earnedKeys(body)).not.toContain('STEADY_WEEK');
    expect(earnedKeys(body)).not.toContain('MOORED');
    expect((await milestones(u)).STEADY_WEEK.progress).toEqual({ current: 0, target: 1, unit: 'weeks' });
  });

  it('Back in the Water: a week lost, then 1 week again', async () => {
    const u = await weeklyUser();
    await seedWeek(u, 3);   // weeks 2 and 1 missed
    expect((await milestones(u)).BACK_IN_THE_WATER).toMatchObject({
      requirement: 'Rebuild a 1-week streak with a goal of 5+ focus days a week after losing one',
      progress: { current: 0, target: 1, unit: 'weeks' },
    });
    await seedWeek(u, 0, 4);
    const body = await session(u, { startedAt: at(today(), 0) });
    expect(earnedKeys(body)).toContain('BACK_IN_THE_WATER');
  });
});

describe('full sessions only (15 minutes or more)', () => {
  it('a completed 10-minute session, even with the tag, earns neither First Drop nor Hands-On', async () => {
    const u = await makeUser();
    await request(app).post('/api/user/nfc-tags').set(bearer(u.token)).send({ uid: 'AA:BB:CC:01', label: 'Desk' });
    const short = await session(u, { startedAt: at(today(), 9), sec: 10 * 60, nfcTagUid: 'AA:BB:CC:01' });
    expect(short.session.status).toBe('COMPLETED');
    expect(earnedKeys(short)).toEqual([]);

    const full = await session(u, { startedAt: at(today(), 10), sec: 15 * 60, nfcTagUid: 'AA:BB:CC:01' });
    expect(earnedKeys(full)).toEqual(expect.arrayContaining(['FIRST_DROP', 'HANDS_ON']));
  });
});

// ─── Past history ────────────────────────────────────────────────────────────

describe('past history', () => {
  async function veteran() {
    const u = await makeUser();
    await seed(u, daysAgo(40), { sec: 95 * 60, nfcTagUid: 'AA:01' });
    for (let n = 30; n >= 21; n--) await seed(u, daysAgo(n), { sec: 50 * 60 });   // 10 days in a row
    return u;
  }
  const HISTORY = ['FIRST_DROP', 'HANDS_ON', 'DEEP_DIVE', 'UNBROKEN_CHAIN', 'STEADY_WEEK'];

  it('the first session end unlocks it quietly and announces only what is new', async () => {
    const u = await veteran();
    // 8.33 + 1.58 h so far; this session crosses 10 h.
    const body = await session(u, { startedAt: at(daysAgo(1), 1), sec: 6 * 60 });
    expect(body.milestonesEarned.map(m => m.key)).toEqual(['TEN_FATHOMS']);

    const m = await milestones(u);
    for (const key of HISTORY) {
      expect(m[key]).toMatchObject({ earned: true, fromHistory: true, progress: null });
    }
    expect(m.TEN_FATHOMS).toMatchObject({ earned: true, fromHistory: false });
    expect(m.MOORED.earned).toBe(false);
    expect((await User.findById(u.userId)).milestonesCheckedAt).toBeInstanceOf(Date);

    // History rows carry no session; the date is the first check's.
    const row = await Milestone.findOne({ userId: u.userId, key: 'FIRST_DROP' });
    expect(row.sessionId).toBeNull();
    expect(row.earnedAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it('unlocks it on a GET too, and the next session end announces none of it', async () => {
    const u = await veteran();
    const m = await milestones(u);
    for (const key of HISTORY) expect(m[key]).toMatchObject({ earned: true, fromHistory: true });

    const body = await session(u, { startedAt: at(daysAgo(1), 1), sec: 60 });
    expect(body.milestonesEarned).toEqual([]);
  });

  it('the longest streak kept from before counts as history', async () => {
    const u = await makeUser();
    await seed(u, daysAgo(100));
    await User.updateOne({ _id: u.userId }, { $set: { 'streakState.longestDays': 31 } });
    const body = await session(u, { startedAt: at(daysAgo(1), 1) });
    expect(body.milestonesEarned).toEqual([]);
    const m = await milestones(u);
    expect(m.STEADY_WEEK).toMatchObject({ earned: true, fromHistory: true });
    expect(m.MOORED).toMatchObject({ earned: true, fromHistory: true });
  });
});

// ─── Deleted sessions ────────────────────────────────────────────────────────

describe('deleted sessions', () => {
  it('never take a milestone away', async () => {
    const u = await makeUser();
    const first = await start(u, { startedAt: at(daysAgo(1), 1), sec: 95 * 60 });
    expect(earnedKeys(await finish(u, first, { sec: 95 * 60 }))).toEqual(['FIRST_DROP', 'DEEP_DIVE']);
    await session(u, { startedAt: at(daysAgo(1), 4), sec: 30 * 60 });

    const one = await request(app).delete(`/api/sessions/${first.id}`).set(bearer(u.token));
    expect(one.status).toBe(200);
    let m = await milestones(u);
    expect(m.FIRST_DROP.earned).toBe(true);
    expect(m.DEEP_DIVE.earned).toBe(true);

    const all = await request(app).delete('/api/sessions').set(bearer(u.token)).send({ confirm: 'DELETE_ALL' });
    expect(all.status).toBe(200);
    m = await milestones(u);
    expect(m.FIRST_DROP.earned).toBe(true);
    expect(m.DEEP_DIVE.earned).toBe(true);
    // Locked ones show progress from what is left.
    expect(m.TEN_FATHOMS.progress).toEqual({ current: 0, target: 10, unit: 'hours' });

    // Earning again later doesn't announce it twice.
    expect((await session(u, { startedAt: at(daysAgo(1), 6) })).milestonesEarned).toEqual([]);
  });
});

// ─── Two sessions ending together ────────────────────────────────────────────

describe('two sessions ending at the same moment', () => {
  const endBoth = (u, a, b, sec) => Promise.all([finish(u, a, { sec }), finish(u, b, { sec })]);

  it('a new user: First Drop saved and announced once', async () => {
    const u = await makeUser();
    const a = await start(u, { startedAt: at(daysAgo(1), 8) });
    const b = await start(u, { startedAt: at(daysAgo(1), 8) });
    const [ra, rb] = await endBoth(u, a, b, 1800);

    const announced = [...earnedKeys(ra), ...earnedKeys(rb)];
    expect(announced.filter(k => k === 'FIRST_DROP')).toHaveLength(1);
    expect(await Milestone.countDocuments({ userId: u.userId, key: 'FIRST_DROP' })).toBe(1);
    expect(await Milestone.countDocuments({ userId: u.userId, fromHistory: true })).toBe(0);
  });

  it('two sessions that cross 10 hours together: announced once', async () => {
    const u = await makeUser();
    await markChecked(u);
    // 7 × 77 min = 8.98 h: each session alone reaches 9.65 h, both 10.3 h.
    for (let h = 0; h < 7; h++) await seed(u, daysAgo(3), { sec: 77 * 60, hour: h * 2, released: true });
    await Milestone.create({ userId: u.userId, key: 'FIRST_DROP', earnedAt: new Date() });
    const a = await start(u, { startedAt: at(daysAgo(1), 8), sec: 40 * 60 });
    const b = await start(u, { startedAt: at(daysAgo(1), 8), sec: 40 * 60 });
    const [ra, rb] = await endBoth(u, a, b, 40 * 60);

    expect([...earnedKeys(ra), ...earnedKeys(rb)]).toEqual(['TEN_FATHOMS']);
    expect(await Milestone.countDocuments({ userId: u.userId })).toBe(2);
  });

  it('a user with past history: none of it is announced', async () => {
    const u = await makeUser();
    await seed(u, daysAgo(10), { sec: 95 * 60 });
    const a = await start(u, { startedAt: at(daysAgo(1), 8) });
    const b = await start(u, { startedAt: at(daysAgo(1), 8) });
    const [ra, rb] = await endBoth(u, a, b, 1800);

    expect([...earnedKeys(ra), ...earnedKeys(rb)]).toEqual([]);
    const rows = await Milestone.find({ userId: u.userId }).lean();
    expect(rows.map(r => r.key).sort()).toEqual(['DEEP_DIVE', 'FIRST_DROP']);
    expect(rows.every(r => r.fromHistory)).toBe(true);
  });
});
