// Progress needs real focus (docs/gamification.md, "Build decisions → All
// features"): the server checks every session, whatever the app sends.
//   - A start time far before the server received the start isn't used.
//   - Focus time can't exceed the time the server saw the session run.
//   - COMPLETED before the plan is reached is stored as ended early.
//   - A time zone change can't turn today back into a missed yesterday.
import { vi, describe, it, expect } from 'vitest';

vi.mock('../constants/streak.js', async (importOriginal) => ({
  ...(await importOriginal()),
  STREAK_RELEASE_DATE: '2020-01-01',
}));

import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Session from '../models/Session.js';
import { clampStart, resolveSessionDay, MAX_START_LAG_SEC } from '../routes/sessions.js';
import {
  userDayOf, nextTimezoneChange, localDayOf, TZ_CHANGE_GRACE_MS,
} from '../utils/datetime.js';

const app = createApp();
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

let seq = 0;
async function makeUser(timezone = 'UTC') {
  const reg = await request(app).post('/api/auth/register')
    .send({ name: 'A', email: `anticheat-${seq++}@example.test`, password: 'sup3rsecret' });
  const token = reg.body.accessToken;
  await User.updateOne({ _id: reg.body.user.id }, { $set: { 'settings.timezone': timezone } });
  const cats = await request(app).get('/api/user/categories').set(bearer(token));
  return { token, id: reg.body.user.id, categoryId: cats.body[0].id, timezone };
}

const startBody = (u, extra = {}) => ({
  categoryId: u.categoryId, timerMode: 'COUNTDOWN', plannedDurationSec: 30 * 60, timezone: u.timezone, ...extra,
});

describe('start time', () => {
  it('clampStart keeps a start within the lag and replaces an older or future one', () => {
    const now = new Date('2026-06-10T12:00:00Z');
    const recent = new Date(now.getTime() - (MAX_START_LAG_SEC - 10) * 1000);
    expect(clampStart(recent, now)).toBe(recent);
    expect(clampStart(new Date(now.getTime() - (MAX_START_LAG_SEC + 10) * 1000), now)).toBe(now);
    expect(clampStart(new Date('2026-06-07T09:00:00Z'), now)).toBe(now);
    expect(clampStart(new Date(now.getTime() + 3600_000), now)).toBe(now);
  });

  it('a session sent with a start three days ago is dated today, not on the past day', async () => {
    const u = await makeUser();
    const threeDaysAgo = new Date(Date.now() - 3 * 86_400_000);
    const res = await request(app).post('/api/sessions').set(bearer(u.token))
      .set('x-test-real-clock', '1')   // the real server clock (test/setup.js)
      .send(startBody(u, { startedAt: threeDaysAgo.toISOString() }));
    expect(res.status).toBe(201);
    expect(res.body.dateStr).toBe(localDayOf(new Date(), 'UTC'));
    expect(Date.parse(res.body.startedAtISO)).toBeGreaterThan(Date.now() - 60_000);
  });
});

describe('focus time and completion', () => {
  for (const focusMode of [null, 'EASY', 'MEDIUM']) {
    it(`${focusMode ?? 'no mode'}: a backdated end can't claim focus time, and COMPLETED early is ended early`, async () => {
      const u = await makeUser();
      const s = await request(app).post('/api/sessions').set(bearer(u.token))
        .send(startBody(u, focusMode ? { focusMode } : {}));
      expect(s.status).toBe(201);
      // Claim the whole 30 minutes right away, with an end 30 minutes after
      // a start the app says was 30 minutes ago.
      const res = await request(app).patch(`/api/sessions/${s.body.id}/end`).set(bearer(u.token)).send({
        status: 'COMPLETED', actualDurationSec: 30 * 60, endedAt: new Date().toISOString(),
      });
      expect(res.status).toBe(200);
      expect(res.body.session.status).toBe('ABANDONED');
      expect(res.body.session.actualDurationSec).toBeLessThan(120);
      expect(res.body.streak).toBe(0);
      expect(res.body.milestonesEarned).toEqual([]);
    });
  }

  it('a session that really ran its plan still completes', async () => {
    const u = await makeUser();
    const s = await request(app).post('/api/sessions').set(bearer(u.token))
      .send(startBody(u, { plannedDurationSec: 60 }));
    // The server saw it start 20 minutes ago (as if the user tapped Start then).
    const startedAt = new Date(Date.now() - 20 * 60_000);
    await Session.collection.updateOne({ _id: new mongoose.Types.ObjectId(s.body.id) },
      { $set: { createdAt: startedAt, startedAt } });
    const res = await request(app).patch(`/api/sessions/${s.body.id}/end`).set(bearer(u.token)).send({
      status: 'COMPLETED', actualDurationSec: 60, endedAt: new Date(startedAt.getTime() + 60_000).toISOString(),
    });
    expect(res.status).toBe(200);
    expect(res.body.session.status).toBe('COMPLETED');
  });
});

describe('time zone changes', () => {
  const now = new Date('2026-06-10T06:30:00Z');   // 06:30 Tue in London-ish UTC, 20:30 Mon in Honolulu
  const tokyoToHonolulu = {
    settings: { timezone: 'Pacific/Honolulu' },
    timezoneChange: { from: 'Asia/Tokyo', at: new Date(now.getTime() - 3600_000) },
  };

  it('userDayOf: the settings zone alone, unless a zone further east was left in the last 24 hours', () => {
    expect(userDayOf({ settings: { timezone: 'Pacific/Honolulu' } }, now, now)).toBe('2026-06-09');
    expect(userDayOf(tokyoToHonolulu, now, now)).toBe('2026-06-10');
    const later = new Date(tokyoToHonolulu.timezoneChange.at.getTime() + TZ_CHANGE_GRACE_MS + 1000);
    expect(userDayOf(tokyoToHonolulu, later, later)).toBe(localDayOf(later, 'Pacific/Honolulu'));
    // Moving east: the new zone's day is already the later one.
    const eastward = { settings: { timezone: 'Asia/Tokyo' }, timezoneChange: { from: 'Pacific/Honolulu', at: now } };
    expect(userDayOf(eastward, now, now)).toBe('2026-06-10');
  });

  it('nextTimezoneChange keeps the zone furthest ahead across several quick changes', () => {
    const user = { settings: { timezone: 'America/Los_Angeles' }, timezoneChange: { from: 'Asia/Tokyo', at: now } };
    expect(nextTimezoneChange(user, 'Pacific/Honolulu', now)).toEqual({ from: 'Asia/Tokyo', at: now });
    expect(nextTimezoneChange({ settings: { timezone: 'Asia/Tokyo' } }, 'Pacific/Honolulu', now))
      .toEqual({ from: 'Asia/Tokyo', at: now });
    expect(nextTimezoneChange({ settings: { timezone: 'UTC' } }, 'UTC', now)).toBeNull();
  });

  it('resolveSessionDay never goes below the floor day', () => {
    const startedAt = new Date('2026-06-10T06:30:00Z');
    expect(resolveSessionDay({ startedAt, clientTz: 'Pacific/Honolulu', userTz: 'UTC', floorDay: '2026-06-10' }))
      .toBe('2026-06-10');
    expect(resolveSessionDay({ startedAt, clientTz: 'Asia/Tokyo', userTz: 'UTC', floorDay: '2026-06-10' }))
      .toBe('2026-06-10');
    expect(resolveSessionDay({ startedAt, clientDateStr: '2026-06-09', userTz: 'UTC', floorDay: '2026-06-10' }))
      .toBe('2026-06-10');
  });

  it('a phone switched to a zone where it is still yesterday dates the session today', async () => {
    const u = await makeUser('Asia/Tokyo');
    const res = await request(app).post('/api/sessions').set(bearer(u.token))
      .send(startBody(u, { timezone: 'Etc/GMT+12' }));
    expect(res.status).toBe(201);
    expect(res.body.dateStr).toBe(localDayOf(new Date(), 'Asia/Tokyo'));
  });

  it('a new account sending its phone zone for the first time is not guarded', async () => {
    const u = await makeUser('UTC');
    await request(app).patch('/api/user/settings').set(bearer(u.token)).send({ timezone: 'America/Los_Angeles' });
    expect((await User.findById(u.id).lean()).timezoneChange).toBeNull();
    const res = await request(app).post('/api/sessions').set(bearer(u.token))
      .send({ ...startBody(u), timezone: 'America/Los_Angeles' });
    expect(res.body.dateStr).toBe(localDayOf(new Date(), 'America/Los_Angeles'));
  });

  it('changing the settings zone west keeps today for 24 hours', async () => {
    const u = await makeUser('Asia/Tokyo');
    // A session run in Tokyo: that zone was really the user's.
    await request(app).post('/api/sessions').set(bearer(u.token)).send(startBody(u));
    const patched = await request(app).patch('/api/user/settings').set(bearer(u.token))
      .send({ timezone: 'Etc/GMT+12' });
    expect(patched.status).toBe(200);
    const user = await User.findById(u.id).lean();
    expect(user.timezoneChange.from).toBe('Asia/Tokyo');

    const res = await request(app).post('/api/sessions').set(bearer(u.token))
      .send({ ...startBody(u), timezone: 'Etc/GMT+12' });
    expect(res.body.dateStr).toBe(localDayOf(new Date(), 'Asia/Tokyo'));
  });
});
