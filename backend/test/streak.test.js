// Focus Streak through the API: session end, deletes, offline sessions,
// time zones, mode changes, preview and freeze notes. The rules themselves are
// covered on a fixed calendar in streakEngine.test.js.
import { vi, describe, it, expect } from 'vitest';

// Release day in the past, so the 15-minute rule and freezes apply on every
// date these tests use (the real constant may still be in the future).
vi.mock('../constants/streak.js', async (importOriginal) => ({
  ...(await importOriginal()),
  STREAK_RELEASE_DATE: '2020-01-01',
}));

import request from 'supertest';
import { useFixedClock } from './helpers/clock.js';
import { createApp } from '../app.js';
import User from '../models/User.js';
import { userTodayStr, shiftDateStr, localDayStartUtc } from '../utils/datetime.js';
import { nextWeekStart } from '../services/streak/engine.js';

const app = createApp();

// A fixed afternoon, so "today" has room for its sessions at any time of day.
useFixedClock();
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

let seq = 0;
async function makeUser(timezone = 'UTC') {
  const reg = await request(app).post('/api/auth/register')
    .send({ name: 'S', email: `streak-${seq++}@example.test`, password: 'sup3rsecret' });
  const token = reg.body.accessToken;
  if (timezone !== 'UTC') await request(app).patch('/api/user/settings').set(bearer(token)).send({ timezone });
  const cats = await request(app).get('/api/user/categories').set(bearer(token));
  return { token, categoryId: cats.body[0].id, timezone };
}

const todayIn = (tz) => userTodayStr(tz);
const dayIn = (tz, n) => shiftDateStr(todayIn(tz), -n);

/** Start a session at `hour` local on `dateStr`. */
async function start(u, dateStr, { hour = 9, minutes = 30 } = {}) {
  const startedAt = new Date(localDayStartUtc(dateStr, u.timezone).getTime() + hour * 3600_000);
  const res = await request(app).post('/api/sessions').set(bearer(u.token)).send({
    categoryId: u.categoryId, timerMode: 'COUNTDOWN', plannedDurationSec: minutes * 60,
    startedAt: startedAt.toISOString(), timezone: u.timezone,
  });
  expect(res.status).toBe(201);
  return { id: res.body.id, startedAt, body: res.body };
}

/** End a started session after `sec` focus seconds (default: its plan). */
async function finish(u, s, { sec = 1800, status = 'COMPLETED' } = {}) {
  const res = await request(app).patch(`/api/sessions/${s.id}/end`).set(bearer(u.token)).send({
    status, actualDurationSec: sec, endedAt: new Date(s.startedAt.getTime() + sec * 1000).toISOString(),
  });
  expect(res.status).toBe(200);
  return res.body;
}

/** A completed session on `dateStr` with `sec` focus seconds. */
async function focusOn(u, dateStr, { sec = 1800, hour = 9 } = {}) {
  const s = await start(u, dateStr, { hour, minutes: Math.max(1, Math.ceil(sec / 60)) });
  return finish(u, s, { sec });
}

const getStreak = async (u) => (await request(app).get('/api/streak').set(bearer(u.token))).body;

// ─── Session end ─────────────────────────────────────────────────────────────

describe('session end', () => {
  it('returns the streak, its details, and whether this session extended it', async () => {
    const u = await makeUser();
    await focusOn(u, dayIn('UTC', 1));
    const first = await focusOn(u, dayIn('UTC', 0));
    expect(first.streak).toBe(2);   // old field, still a number
    expect(first.streakExtended).toBe(true);
    expect(first.focusStreak).toMatchObject({
      current: 2, unit: 'days', mode: 'DAILY', longest: 2, longestDays: 2, longestWeeks: 0,
      freezes: 0, maxFreezes: 2, freezeUsesUnseen: [], todayIsFocusDay: true, pendingChange: null,
    });

    // A second session the same day adds nothing.
    const second = await focusOn(u, dayIn('UTC', 0), { hour: 11 });
    expect(second).toMatchObject({ streak: 2, streakExtended: false });
  });

  it('a completed 15-minute session reported a few seconds short still counts', async () => {
    const u = await makeUser();
    const s = await start(u, dayIn('UTC', 0), { minutes: 15 });
    const res = await finish(u, s, { sec: 15 * 60 - 50 });
    expect(res).toMatchObject({ streak: 1, streakExtended: true });
  });

  it('a 13-minute session is not a focus day', async () => {
    const u = await makeUser();
    const res = await focusOn(u, dayIn('UTC', 0), { sec: 13 * 60 });
    expect(res.session.status).toBe('COMPLETED');
    expect(res).toMatchObject({ streak: 0, streakExtended: false });
  });

  it('an abandoned session never counts', async () => {
    const u = await makeUser();
    const s = await start(u, dayIn('UTC', 0));
    const res = await finish(u, s, { status: 'ABANDONED' });
    expect(res).toMatchObject({ streak: 0, streakExtended: false });
  });
});

// ─── History corrections ─────────────────────────────────────────────────────

describe('worked out from the history', () => {
  it('deleting a session corrects the streak, but not the longest streak', async () => {
    const u = await makeUser();
    await focusOn(u, dayIn('UTC', 2));
    const mid = await focusOn(u, dayIn('UTC', 1));
    expect((await focusOn(u, dayIn('UTC', 0))).streak).toBe(3);

    const del = await request(app).delete(`/api/sessions/${mid.session.id}`).set(bearer(u.token));
    expect(del.status).toBe(200);
    expect(del.body.focusStreak).toMatchObject({ current: 1, longest: 3 });

    const summary = await request(app).get('/api/analytics/summary?period=week').set(bearer(u.token));
    expect(summary.body).toMatchObject({ currentStreak: 1, longestStreak: 3 });
    const user = await User.findOne({ email: /streak-/ }).sort({ _id: -1 });
    expect(user.streakState.longestDays).toBe(3);
  });

  it('an offline session sent late fills its own day', async () => {
    const u = await makeUser();
    await focusOn(u, dayIn('UTC', 2));
    expect((await focusOn(u, dayIn('UTC', 0))).streak).toBe(1);

    // Recorded offline yesterday, sent today.
    const late = await focusOn(u, dayIn('UTC', 1));
    expect(late.session.dateStr).toBe(dayIn('UTC', 1));
    expect(late).toMatchObject({ streak: 3, streakExtended: true });
  });

  it('delete-all returns the old fields and the new streak', async () => {
    const u = await makeUser();
    await focusOn(u, dayIn('UTC', 0));
    const res = await request(app).delete('/api/sessions').set(bearer(u.token)).send({ confirm: 'DELETE_ALL' });
    expect(res.body).toMatchObject({ deleted: 1, streak: 0, longestStreak: 1 });
    expect(res.body.focusStreak).toMatchObject({ current: 0, longest: 1 });
  });
});

// ─── Midnight and time zones ─────────────────────────────────────────────────

describe('days and time zones', () => {
  it('yesterday is not missed while a session that started yesterday is still running', async () => {
    const u = await makeUser();
    await focusOn(u, dayIn('UTC', 3));
    await focusOn(u, dayIn('UTC', 2));
    // Started yesterday at 23:50, still running.
    const running = await start(u, dayIn('UTC', 1), { hour: 23 + 50 / 60, minutes: 30 });
    expect((await getStreak(u)).current).toBe(2);

    const done = await finish(u, running, { sec: 30 * 60 });
    expect(done.session.dateStr).toBe(dayIn('UTC', 1));
    expect(done).toMatchObject({ streak: 3, streakExtended: true });
  });

  it('without the running session, yesterday is a missed day', async () => {
    const u = await makeUser();
    await focusOn(u, dayIn('UTC', 3));
    await focusOn(u, dayIn('UTC', 2));
    expect((await getStreak(u)).current).toBe(0);
  });

  it('days follow the user\'s time zone: 11:30 PM counts for that day', async () => {
    const tz = 'America/Los_Angeles';
    const u = await makeUser(tz);
    // 23:30 yesterday in Los Angeles is already today in UTC.
    const res = await focusOn(u, dayIn(tz, 1), { hour: 23.5, sec: 20 * 60 });
    expect(res.session.dateStr).toBe(dayIn(tz, 1));
    expect(res.focusStreak).toMatchObject({ current: 1, todayIsFocusDay: false });
  });

  it('"today" is the user\'s today, not the server\'s', async () => {
    const tz = 'Pacific/Kiritimati';   // UTC+14
    const u = await makeUser(tz);
    const res = await focusOn(u, todayIn(tz), { hour: 0.5, sec: 20 * 60 });
    expect(res.focusStreak).toMatchObject({ current: 1, todayIsFocusDay: true });
    expect(res.focusStreak.week.start <= todayIn(tz)).toBe(true);
  });
});

// ─── Mode and target ─────────────────────────────────────────────────────────

describe('streak mode and weekly target', () => {
  const patch = (u, body) => request(app).patch('/api/user/settings').set(bearer(u.token)).send(body);

  it('a change waits for Saturday, can be replaced, and is cancelled by changing back', async () => {
    const u = await makeUser();
    const saturday = nextWeekStart(todayIn('UTC'));

    const first = await patch(u, { streakMode: 'WEEKLY', weeklyTarget: 3 });
    expect(first.status).toBe(200);
    expect(first.body.settings).toMatchObject({ streakMode: 'WEEKLY', weeklyTarget: 3 });
    expect(first.body.streakRuleHistory).toHaveLength(1);
    expect(first.body.streakRuleHistory[0]).toMatchObject({ mode: 'WEEKLY', weeklyTarget: 3, effectiveFrom: saturday });

    // Still Daily until then.
    expect(await getStreak(u)).toMatchObject({
      mode: 'DAILY', unit: 'days', pendingChange: { mode: 'WEEKLY', weeklyTarget: 3, startsOn: saturday },
    });

    const replaced = await patch(u, { weeklyTarget: 4 });
    expect(replaced.body.streakRuleHistory).toHaveLength(1);
    expect(replaced.body.streakRuleHistory[0]).toMatchObject({ mode: 'WEEKLY', weeklyTarget: 4 });

    const cancelled = await patch(u, { streakMode: 'DAILY' });
    expect(cancelled.body.streakRuleHistory).toEqual([]);
    expect((await getStreak(u)).pendingChange).toBeNull();
  });

  it('rejects a bad mode or target', async () => {
    const u = await makeUser();
    expect((await patch(u, { streakMode: 'MONTHLY' })).status).toBe(400);
    expect((await patch(u, { weeklyTarget: 0 })).status).toBe(400);
    expect((await patch(u, { weeklyTarget: 8 })).status).toBe(400);
  });

  it('previews what the streak would become', async () => {
    const u = await makeUser();
    await focusOn(u, dayIn('UTC', 0));
    const res = await request(app).get('/api/streak/preview?mode=WEEKLY&weeklyTarget=1').set(bearer(u.token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      change: 'NEW', startsOn: nextWeekStart(todayIn('UTC')), current: 1, unit: 'weeks', mode: 'WEEKLY', weeklyTarget: 1,
    });
    // Previewing changes nothing.
    expect((await getStreak(u)).pendingChange).toBeNull();

    const none = await request(app).get('/api/streak/preview?mode=DAILY').set(bearer(u.token));
    expect(none.body).toMatchObject({ change: 'NONE', startsOn: null, current: 1, unit: 'days' });

    expect((await request(app).get('/api/streak/preview?mode=YEARLY').set(bearer(u.token))).status).toBe(400);
  });
});

// ─── Freezes ─────────────────────────────────────────────────────────────────

describe('freeze notes', () => {
  it('a used freeze is reported once, until the app marks it seen', async () => {
    const u = await makeUser();
    // 7 days → 1 freeze; 2 days ago missed (the freeze covers it); yesterday.
    for (let n = 9; n >= 3; n--) await focusOn(u, dayIn('UTC', n));
    await focusOn(u, dayIn('UTC', 1));

    const before = await getStreak(u);
    expect(before).toMatchObject({ current: 8, freezes: 0 });
    expect(before.freezeUsesUnseen).toEqual([{ date: dayIn('UTC', 2), streak: 7 }]);

    const seen = await request(app).post('/api/streak/freeze-notes/seen').set(bearer(u.token)).send({});
    expect(seen.status).toBe(200);
    expect(seen.body.freezeUsesUnseen).toEqual([]);
    expect((await getStreak(u)).freezeUsesUnseen).toEqual([]);

    const bad = await request(app).post('/api/streak/freeze-notes/seen').set(bearer(u.token)).send({ through: 'soon' });
    expect(bad.status).toBe(400);
  });
});

// ─── Migration 002 ───────────────────────────────────────────────────────────

describe('migration 002: keep the old longest streak', () => {
  it('seeds streakState.longestDays from Statistics, never lowering it', async () => {
    const { up } = await import('../migrations/003-streak-longest.js');
    const { default: Statistics } = await import('../models/Statistics.js');
    const mongoose = (await import('mongoose')).default;

    const a = await User.create({ email: `mig-a-${seq++}@example.test`, passwordHash: 'x' });
    const b = await User.create({ email: `mig-b-${seq++}@example.test`, passwordHash: 'x', streakState: { longestDays: 20 } });
    for (const [user, longest, dateStr] of [[a, 4, '2026-01-01'], [a, 9, '2026-02-01'], [b, 5, '2026-01-01']]) {
      await Statistics.create({ userId: user._id, date: new Date(dateStr), dateStr, longestStreak: longest });
    }

    await up(mongoose.connection.db);
    await up(mongoose.connection.db);   // idempotent

    expect((await User.findById(a._id)).streakState.longestDays).toBe(9);
    expect((await User.findById(b._id)).streakState.longestDays).toBe(20);
  });
});
