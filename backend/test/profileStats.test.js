// GET /api/user/stats: the Profile screen's lifetime numbers, worked out from
// the whole history (the app loads only the last 100 sessions).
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
import { userTodayStr, shiftDateStr, localDayStartUtc } from '../utils/datetime.js';

const app = createApp();

// A fixed afternoon, so "today" has room for its sessions at any time of day.
useFixedClock();
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

let seq = 0;
async function makeUser() {
  const reg = await request(app).post('/api/auth/register')
    .send({ name: 'P', email: `profile-${seq++}@example.test`, password: 'sup3rsecret' });
  const token = reg.body.accessToken;
  const cats = await request(app).get('/api/user/categories').set(bearer(token));
  const userId = (await User.findOne({ email: reg.body.user.email }))._id;
  return { token, userId, categoryId: cats.body[0].id };
}

const daysAgo = (n) => shiftDateStr(userTodayStr('UTC'), -n);

function seed(u, dateStr, { sec = 1800, status = 'COMPLETED', hour = 9, legacyMinutes } = {}) {
  const startedAt = new Date(localDayStartUtc(dateStr, 'UTC').getTime() + hour * 3600_000);
  return Session.create({
    userId: u.userId, categoryId: u.categoryId, status, timerMode: 'COUNTDOWN',
    plannedDurationSec: sec, dateStr, timezone: 'UTC',
    ...(legacyMinutes === undefined
      ? { actualDurationSec: sec }
      : { timerState: { actualDuration: legacyMinutes } }),
    startedAt, endedAt: status === 'ACTIVE' ? null : new Date(startedAt.getTime() + sec * 1000),
    focusScore: status === 'COMPLETED' ? 80 : null,
  });
}

const stats = async (u) => {
  const res = await request(app).get('/api/user/stats').set(bearer(u.token));
  expect(res.status).toBe(200);
  return res.body;
};

describe('GET /api/user/stats', () => {
  it('a new user: zeros and a 0-day streak', async () => {
    const u = await makeUser();
    const body = await stats(u);
    expect(body).toMatchObject({ sessions: 0, totalFocusSec: 0 });
    expect(body.focusStreak).toMatchObject({ current: 0, longest: 0, unit: 'days' });
  });

  it('counts completed sessions only, from the whole history (past 100)', async () => {
    const u = await makeUser();
    const docs = [];
    for (let i = 0; i < 105; i++) docs.push(seed(u, daysAgo(200 + (i % 50)), { sec: 600, hour: i % 20 }));
    await Promise.all(docs);
    await seed(u, daysAgo(2), { sec: 1200, status: 'ABANDONED' });
    await seed(u, daysAgo(0), { sec: 1200, status: 'ACTIVE' });
    // An old session with only the legacy minutes field still counts.
    await seed(u, daysAgo(3), { legacyMinutes: 30 });

    const body = await stats(u);
    expect(body.sessions).toBe(106);
    expect(body.totalFocusSec).toBe(105 * 600 + 30 * 60);
  });

  it('the best streak is the longest one, not the current one', async () => {
    const u = await makeUser();
    for (const n of [10, 9, 8]) await seed(u, daysAgo(n));   // 3 days, then broken
    await seed(u, daysAgo(1));                               // a 1-day streak now
    const { focusStreak } = await stats(u);
    expect(focusStreak.current).toBe(1);
    expect(focusStreak.longest).toBe(3);
  });

  it("never counts another user's sessions", async () => {
    const u = await makeUser();
    const other = await makeUser();
    await seed(other, daysAgo(1), { sec: 3600 });
    expect(await stats(u)).toMatchObject({ sessions: 0, totalFocusSec: 0 });
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/user/stats')).status).toBe(401);
  });
});
