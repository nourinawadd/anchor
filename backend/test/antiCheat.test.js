// Progress needs real focus (docs/gamification.md, "Build decisions → All
// features"): the server checks every session, whatever the app sends.
//   - A start time far before the server received the start isn't used.
//   - Focus time can't exceed the time the server saw the session run.
//   - COMPLETED before the plan is reached is stored as ended early.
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
import { clampStart, MAX_START_LAG_SEC } from '../routes/sessions.js';
import { localDayOf } from '../utils/datetime.js';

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
