import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import Session from '../models/Session.js';
import { computeFocusScore } from '../routes/sessions.js';

const app = createApp();

// dateStr in UTC, matching the server's default-timezone "today".
const today = new Date().toISOString().slice(0, 10);

let userSeq = 0;
async function makeUser() {
  const email = `session-user-${userSeq++}@example.test`;
  const reg = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Session User', email, password: 'sup3rsecret' });
  return { token: reg.body.accessToken, userId: reg.body.user.id };
}

async function createSession(token, overrides = {}) {
  let categoryId = overrides.categoryId;
  if (!categoryId) {
    const cats = await request(app)
      .get('/api/user/categories')
      .set('Authorization', `Bearer ${token}`);
    categoryId = cats.body[0].id;
  }
  return request(app)
    .post('/api/sessions')
    .set('Authorization', `Bearer ${token}`)
    .send({
      categoryId,
      timerMode:   'COUNTDOWN',
      timerConfig: { plannedDuration: 25 },
      dateStr:     today,
      // Started well in the past so a claimed focus time isn't clamped by the
      // server's wall-clock bound (actual ≤ endedAt − startedAt).
      startedAt:   new Date(Date.now() - 3 * 3600_000).toISOString(),
      ...overrides,
    });
}

describe('session lifecycle', () => {
  it('create → log blocked attempts → end → score, logs, stats, streak', async () => {
    const { token } = await makeUser();

    // ── create ──
    const created = await createSession(token);
    expect(created.status).toBe(201);
    const id = created.body.id;
    expect(id).toBeTruthy();

    // ── log two blocked-app attempts ──
    for (let i = 0; i < 2; i++) {
      const log = await request(app)
        .post(`/api/sessions/${id}/log`)
        .set('Authorization', `Bearer ${token}`)
        .send({ event: 'APP_BLOCKED', metadata: { packageName: 'com.example.app' } });
      expect(log.status).toBe(201);
    }

    // ── end (completed) ──
    const ended = await request(app)
      .patch(`/api/sessions/${id}/end`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'COMPLETED', timerState: { actualDuration: 25 } });
    expect(ended.status).toBe(200);
    expect(ended.body.session.completed).toBe(true);
    // ratio 1 → 80, +12 → 92. Blocked attempts are counted but no longer
    // lower the score. Score is server-computed.
    expect(ended.body.session.focusScore).toBe(92);
    expect(ended.body.distractionCount).toBe(2);
    expect(ended.body.blockedAppAttempts).toBe(2);
    expect(ended.body.streak).toBe(1);

    // ── focus log count: STARTED + 2×APP_BLOCKED + ENDED = 4 ──
    const logs = await request(app)
      .get(`/api/sessions/${id}/logs`)
      .set('Authorization', `Bearer ${token}`);
    expect(logs.status).toBe(200);
    expect(logs.body).toHaveLength(4);

    // ── statistics rebuilt for the day ──
    const stats = await request(app)
      .get(`/api/analytics/statistics?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${token}`);
    expect(stats.status).toBe(200);
    expect(stats.body).toHaveLength(1);
    expect(stats.body[0]).toMatchObject({
      sessionsCompleted: 1,
      totalFocusMinutes: 25,
      dailyFocusScore:   92,
      currentStreak:     1,
    });
  });

  it('ignores a client-supplied focusScore and recomputes server-side', async () => {
    const { token } = await makeUser();
    const created = await createSession(token);
    const ended = await request(app)
      .patch(`/api/sessions/${created.body.id}/end`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'COMPLETED', timerState: { actualDuration: 25 }, focusScore: 100 });
    expect(ended.status).toBe(200);
    // No distractions: 80 + 12 = 92, not the client's 100.
    expect(ended.body.session.focusScore).toBe(92);
  });

  it('rejects ending an already-ended session with 400', async () => {
    const { token } = await makeUser();
    const created = await createSession(token);
    const end = () => request(app)
      .patch(`/api/sessions/${created.body.id}/end`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'COMPLETED', timerState: { actualDuration: 25 } });

    expect((await end()).status).toBe(200);
    expect((await end()).status).toBe(400);
  });

  it("returns 404 when ending another user's session", async () => {
    const owner = await makeUser();
    const created = await createSession(owner.token);

    const intruder = await makeUser();
    const res = await request(app)
      .patch(`/api/sessions/${created.body.id}/end`)
      .set('Authorization', `Bearer ${intruder.token}`)
      .send({ status: 'COMPLETED', timerState: { actualDuration: 25 } });
    expect(res.status).toBe(404);
  });

  it('rejects out-of-bounds plannedDuration with 400', async () => {
    const { token } = await makeUser();
    const tooLow  = await createSession(token, { timerConfig: { plannedDuration: 0 } });
    const tooHigh = await createSession(token, { timerConfig: { plannedDuration: 9999 } });
    expect(tooLow.status).toBe(400);
    expect(tooHigh.status).toBe(400);
  });

  it('rejects a malformed session id with 400', async () => {
    const { token } = await makeUser();
    const res = await request(app)
      .get('/api/sessions/not-an-object-id/logs')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
  });
});

describe('focus score formula', () => {
  // Drive one session end through the server-side score computation.
  // `distractions` = detected distractions (DISTRACTION, the only events that
  // lower the score); `blocked` = blocked-app attempts (APP_BLOCKED, no penalty).
  async function scoreFor({ timerMode = 'COUNTDOWN', planned = 25, actual = 25, distractions = 0, blocked = 0 }) {
    const { token } = await makeUser();
    const created = await createSession(token, { timerMode, timerConfig: { plannedDuration: planned } });
    const log = (event) => request(app).post(`/api/sessions/${created.body.id}/log`)
      .set('Authorization', `Bearer ${token}`)
      .send({ event, metadata: { packageName: 'com.example.app' } });
    for (let i = 0; i < distractions; i++) await log('DISTRACTION');
    for (let i = 0; i < blocked; i++) await log('APP_BLOCKED');
    const ended = await request(app).patch(`/api/sessions/${created.body.id}/end`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'COMPLETED', timerState: { actualDuration: actual } });
    expect(ended.status).toBe(200);
    return ended.body.session.focusScore;
  }

  it('adds the +8 Pomodoro bonus, clamped to 99', async () => {
    // ratio 1 → 80, +8 pomo, +12 = 100 → clamped to 99.
    expect(await scoreFor({ timerMode: 'POMODORO' })).toBe(99);
  });

  it('gives no bonus for COUNTDOWN', async () => {
    expect(await scoreFor({ timerMode: 'COUNTDOWN' })).toBe(92);   // 80 + 12
  });

  // A completed session now always reaches its plan, so a partial ratio is
  // only reachable through the formula itself.
  it('scales with the actual/planned ratio', () => {
    expect(computeFocusScore(25 * 60, 50 * 60, false, 0)).toBe(52);  // ratio 0.5 → 40 + 12
  });

  it('takes 4 points per detected distraction', async () => {
    expect(await scoreFor({ distractions: 2 })).toBe(84);          // 92 − 8
  });

  it('caps the distraction penalty at 24 (≥6 detected distractions)', async () => {
    expect(await scoreFor({ distractions: 6 })).toBe(68);          // 92 − 24
    expect(await scoreFor({ distractions: 10 })).toBe(68);         // still −24 (capped)
  });

  it('never penalises blocked-app attempts', async () => {
    expect(await scoreFor({ blocked: 6 })).toBe(92);
    expect(await scoreFor({ blocked: 5, distractions: 1 })).toBe(88);   // only the DISTRACTION counts
  });

  it('never drops below the floor of 20', () => {
    expect(computeFocusScore(0, 25 * 60, false, 0)).toBe(20);       // 0 + 12 → clamped up to 20
  });
});

describe('DELETE /api/sessions (all finished sessions)', () => {
  const end = (token, id, status) => request(app)
    .patch(`/api/sessions/${id}/end`)
    .set('Authorization', `Bearer ${token}`)
    .send({ status, timerState: { actualDuration: 25 } });

  it('refuses without the confirm body', async () => {
    const { token } = await makeUser();
    const res = await request(app).delete('/api/sessions').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
  });

  it('deletes completed and abandoned sessions, keeps the running one, and rebuilds stats and streak', async () => {
    const { token } = await makeUser();
    const a = await createSession(token);
    await end(token, a.body.id, 'COMPLETED');
    const b = await createSession(token);
    await end(token, b.body.id, 'ABANDONED');
    const live = await createSession(token);   // still ACTIVE

    const res = await request(app)
      .delete('/api/sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirm: 'DELETE_ALL' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ deleted: 2, streak: 0 });

    const left = await request(app).get('/api/sessions').set('Authorization', `Bearer ${token}`);
    expect(left.body.map(s => s.id)).toEqual([live.body.id]);

    const logs = await request(app).get(`/api/sessions/${a.body.id}/logs`).set('Authorization', `Bearer ${token}`);
    expect(logs.body).toHaveLength(0);

    const stats = await request(app)
      .get(`/api/analytics/statistics?from=${today}&to=${today}`)
      .set('Authorization', `Bearer ${token}`);
    expect(stats.body[0]).toMatchObject({ sessionsCompleted: 0, sessionsAbandoned: 0, totalFocusMinutes: 0, currentStreak: 0 });
  });

  it("never touches another user's sessions", async () => {
    const me    = await makeUser();
    const other = await makeUser();
    const theirs = await createSession(other.token);
    await end(other.token, theirs.body.id, 'COMPLETED');

    const res = await request(app)
      .delete('/api/sessions')
      .set('Authorization', `Bearer ${me.token}`)
      .send({ confirm: 'DELETE_ALL' });
    expect(res.body).toEqual({ deleted: 0 });

    const left = await request(app).get('/api/sessions').set('Authorization', `Bearer ${other.token}`);
    expect(left.body).toHaveLength(1);
  });
});

describe('client times are bounded by the server clock', () => {
  it('a future endedAt becomes the server now (any mode)', async () => {
    const reg = await request(createApp()).post('/api/auth/register')
      .send({ name: 'Clock', email: `clock-${Date.now()}@example.test`, password: 'sup3rsecret' });
    const app2 = createApp();
    const token = reg.body.accessToken;
    const cats = await request(app2).get('/api/user/categories').set('Authorization', `Bearer ${token}`);
    const startedAt = new Date(Date.now() - 600_000);
    const s = await request(app2).post('/api/sessions').set('Authorization', `Bearer ${token}`)
      .send({ categoryId: cats.body[0].id, plannedDurationSec: 1500, timezone: 'UTC', startedAt: startedAt.toISOString() });
    const res = await request(app2).patch(`/api/sessions/${s.body.id}/end`).set('Authorization', `Bearer ${token}`)
      .send({ status: 'COMPLETED', actualDurationSec: 1500, endedAt: new Date(Date.now() + 3600_000).toISOString() });
    expect(res.status).toBe(200);
    // Ten minutes ran: the claim of 25 is cut to the real wall-clock time (+60 s tolerance).
    expect(res.body.session.actualDurationSec).toBeLessThanOrEqual(660 + 2);
    const doc = await Session.findById(s.body.id);
    expect(doc.endedAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('a future startedAt becomes the server now', async () => {
    const app2 = createApp();
    const reg = await request(app2).post('/api/auth/register')
      .send({ name: 'Clock', email: `clock2-${Date.now()}@example.test`, password: 'sup3rsecret' });
    const token = reg.body.accessToken;
    const cats = await request(app2).get('/api/user/categories').set('Authorization', `Bearer ${token}`);
    const s = await request(app2).post('/api/sessions').set('Authorization', `Bearer ${token}`)
      .send({ categoryId: cats.body[0].id, plannedDurationSec: 1500, timezone: 'UTC',
              startedAt: new Date(Date.now() + 86_400_000).toISOString() });
    expect(s.status).toBe(201);
    expect(new Date(s.body.startedAtISO).getTime()).toBeLessThanOrEqual(Date.now());
  });
});
