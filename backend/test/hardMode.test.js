// Hard mode (docs/focus-modes.md): needs a registered NFC tag, blocks apps,
// ends early only with the user's own tag, and gives a TOO_MANY_ATTEMPTS strike
// when the phone reports it, or at 3 APP_BLOCKED logs from an older build.
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import Session from '../models/Session.js';
import FocusLog from '../models/FocusLog.js';
import { decideHardEnd } from '../routes/sessions.js';

const app = createApp();
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

let seq = 0;
async function makeUser({ tag = 'HARD01' } = {}) {
  const reg = await request(app).post('/api/auth/register')
    .send({ name: 'Hard User', email: `hard-${seq++}@example.test`, password: 'sup3rsecret' });
  const token = reg.body.accessToken;
  const cats = await request(app).get('/api/user/categories').set(bearer(token));
  const u = { token, categoryId: cats.body[0].id, tag };
  if (tag) await request(app).post('/api/user/nfc-tags').set(bearer(token)).send({ uid: tag });
  return u;
}

const HOURS_AGO = 3;
function create(u, body = {}, { realClock = false } = {}) {
  const req = request(app).post('/api/sessions').set(bearer(u.token));
  // realClock: the server's real clock, not the startedAt (test/setup.js).
  if (realClock) req.set('x-test-real-clock', '1');
  return req.send({
    categoryId: u.categoryId, timerMode: 'COUNTDOWN', plannedDurationSec: 1500, timezone: 'UTC',
    startedAt: new Date(Date.now() - HOURS_AGO * 3600_000).toISOString(), focusMode: 'HARD', ...body,
  });
}

/** Hard is bounded by the server clock from creation: make the session look like it really ran. */
async function ranSince(id, msAgo = HOURS_AGO * 3600_000) {
  await Session.collection.updateOne(
    { _id: new Session.base.Types.ObjectId(id) },
    { $set: { createdAt: new Date(Date.now() - msAgo) } },
  );
}

const end = (u, id, body = {}) =>
  request(app).patch(`/api/sessions/${id}/end`).set(bearer(u.token)).send(body);

const attempt = (u, id, body = {}) =>
  request(app).post(`/api/sessions/${id}/log`).set(bearer(u.token))
    .send({ event: 'APP_BLOCKED', metadata: { packageName: 'com.example.game', source: 'shield' }, ...body });

const ended = async (id) => FocusLog.exists({ sessionId: id, event: 'SESSION_ENDED' });

describe('decideHardEnd', () => {
  const base = { requestedStatus: 'COMPLETED', endReason: null, actualSec: 1500, plannedSec: 1500, attempts: 0, tagVerified: false };
  it('completes at the planned end with no tag', () => {
    expect(decideHardEnd(base)).toEqual({ refused: false, strike: false, reason: null, status: 'COMPLETED' });
    expect(decideHardEnd({ ...base, actualSec: 1440 }).status).toBe('COMPLETED');   // 60 s tolerance
  });
  it('refuses an early end without the tag, and allows it with the tag (no strike)', () => {
    for (const early of [{ requestedStatus: 'ABANDONED' }, { actualSec: 1439 }]) {
      expect(decideHardEnd({ ...base, ...early }).refused).toBe(true);
      expect(decideHardEnd({ ...base, ...early, tagVerified: true }))
        .toEqual({ refused: false, strike: false, reason: null, status: 'ABANDONED' });
    }
  });
  it('the 3rd attempt is a strike, whatever was asked and with or without the tag', () => {
    for (const extra of [{}, { requestedStatus: 'ABANDONED' }, { tagVerified: true }, { attempts: 5 }])
      expect(decideHardEnd({ ...base, attempts: 3, ...extra }))
        .toEqual({ refused: false, strike: true, reason: 'TOO_MANY_ATTEMPTS', status: 'ABANDONED' });
    expect(decideHardEnd({ ...base, attempts: 2 }).strike).toBe(false);
  });
  it('a strike reported by the phone needs no attempts here; other reasons are ignored', () => {
    for (const extra of [{}, { requestedStatus: 'ABANDONED' }, { tagVerified: true }])
      expect(decideHardEnd({ ...base, endReason: 'TOO_MANY_ATTEMPTS', ...extra }))
        .toEqual({ refused: false, strike: true, reason: 'TOO_MANY_ATTEMPTS', status: 'ABANDONED' });
    for (const endReason of ['LEFT_APP', 'ENDED_EARLY']) {
      expect(decideHardEnd({ ...base, endReason }).status).toBe('COMPLETED');
      expect(decideHardEnd({ ...base, endReason, requestedStatus: 'ABANDONED' }).refused).toBe(true);
    }
  });
});

describe('POST /api/sessions — HARD', () => {
  it('starts with a registered tag and blocks apps (a blockApps sent is ignored)', async () => {
    const u = await makeUser();
    const res = await create(u, { blockApps: false });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ focusMode: 'HARD', blockApps: true, strike: false, strikeReason: null });
  });

  it('refuses HARD when the user has no NFC tag', async () => {
    const u = await makeUser({ tag: null });
    const res = await create(u);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Hard mode needs an NFC tag/);
  });

  it("another user's tag doesn't count as having one", async () => {
    await makeUser({ tag: 'SHARED-HARD' });
    const u = await makeUser({ tag: null });
    expect((await create(u)).status).toBe(400);
  });
});

describe('POST /api/sessions/:id/log — Hard attempts (older builds)', () => {
  it('each APP_BLOCKED reports the attempt count ("Attempt 2 of 3")', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    const seen = [];
    for (let i = 0; i < 3; i++) seen.push((await attempt(u, s.id)).body.hardAttempts);
    expect(seen).toEqual([
      { attempts: 1, maxAttempts: 3, attemptsLeft: 2, limitReached: false },
      { attempts: 2, maxAttempts: 3, attemptsLeft: 1, limitReached: false },
      { attempts: 3, maxAttempts: 3, attemptsLeft: 0, limitReached: true },
    ]);
  });

  it('an attempt sent twice with the same time counts once', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    const timestamp = new Date(Date.now() - 60_000).toISOString();
    for (let i = 0; i < 3; i++) {
      const res = await attempt(u, s.id, { timestamp });
      expect(res.status).toBe(201);
      expect(res.body.hardAttempts.attempts).toBe(1);
    }
    const later = await attempt(u, s.id, { timestamp: new Date(Date.now() - 30_000).toISOString() });
    expect(later.body.hardAttempts.attempts).toBe(2);
  });

  it('the attempt count is kept on the session record', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    expect(s.blockedAttempts).toBe(null);
    for (let i = 0; i < 3; i++) await attempt(u, s.id);
    await end(u, s.id, { status: 'ABANDONED' });
    const { body: easy } = await create(u, { focusMode: 'EASY' });
    await end(u, easy.id, { status: 'ABANDONED' });
    // Medium's attempts stay on the phone: none reported is null, not 0.
    const { body: medium } = await create(u, { focusMode: 'MEDIUM' });
    await end(u, medium.id, { status: 'ABANDONED' });
    const list = (await request(app).get('/api/sessions').set(bearer(u.token))).body;
    expect(list.find(x => x.id === medium.id).blockedAttempts).toBe(null);
    expect(list.find(x => x.id === s.id).blockedAttempts).toBe(3);
    expect(list.find(x => x.id === easy.id).blockedAttempts).toBe(null);   // blocks nothing
  });

  it('DISTRACTION events are not attempts, and other modes get no attempt info', async () => {
    const u = await makeUser();
    const { body: hard } = await create(u);
    const d = await request(app).post(`/api/sessions/${hard.id}/log`).set(bearer(u.token))
      .send({ event: 'DISTRACTION', metadata: { packageName: 'com.example.game' } });
    expect(d.body.hardAttempts).toBeUndefined();
    expect((await attempt(u, hard.id)).body.hardAttempts.attempts).toBe(1);

    const { body: medium } = await create(u, { focusMode: 'MEDIUM' });
    const m = await attempt(u, medium.id);
    expect(m.body.hardAttempts).toBeUndefined();
  });

  it("Medium's attempts are accepted but never stored", async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { focusMode: 'MEDIUM' });
    const res = await attempt(u, s.id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ignored: true });
    expect(await FocusLog.exists({ sessionId: s.id, event: 'APP_BLOCKED' })).toBeFalsy();
    // Detected distractions are still kept.
    const d = await request(app).post(`/api/sessions/${s.id}/log`).set(bearer(u.token)).send({ event: 'DISTRACTION' });
    expect(d.status).toBe(201);
    const done = await end(u, s.id, { status: 'ABANDONED' });
    expect(done.body).toMatchObject({ blockedAppAttempts: 0, detectedDistractions: 1 });
    expect(done.body.session.blockedAttempts).toBe(null);
  });
});

describe('PATCH /api/sessions/:id/end — HARD', () => {
  it('completes at the planned end without a tag; attempts below the limit cost nothing', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    await ranSince(s.id);
    await attempt(u, s.id);
    await attempt(u, s.id);
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.status).toBe(200);
    expect(res.body.session).toMatchObject({ status: 'COMPLETED', strike: false, focusScore: 92 });
    expect(res.body.hardAttempts).toEqual({ attempts: 2, maxAttempts: 3, attemptsLeft: 1, limitReached: false });
    expect(res.body.streak).toBe(1);
  });

  it('refuses an early end without the tag and leaves the session running', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    const res = await end(u, s.id, { status: 'ABANDONED', actualDurationSec: 300 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('HARD_NEEDS_TAG');
    expect((await Session.findById(s.id)).status).toBe('ACTIVE');
    expect(await ended(s.id)).toBeFalsy();
  });

  it("refuses an early end with someone else's tag", async () => {
    await makeUser({ tag: 'OTHER-HARD' });
    const u = await makeUser();
    const { body: s } = await create(u);
    const res = await end(u, s.id, { status: 'ABANDONED', nfcTagUid: 'OTHER-HARD' });
    expect(res.status).toBe(403);
    expect((await Session.findById(s.id)).status).toBe('ACTIVE');
  });

  it('"COMPLETED" before the planned end is an early end too (refused without the tag)', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { startedAt: new Date().toISOString() });
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.status).toBe(403);
  });

  it('ends early with the user\'s own tag: ABANDONED, no strike, no score, no streak', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    const res = await end(u, s.id, { status: 'ABANDONED', actualDurationSec: 300, nfcTagUid: u.tag.toLowerCase() });
    expect(res.status).toBe(200);
    expect(res.body.session).toMatchObject({ status: 'ABANDONED', strike: false, strikeReason: null, focusScore: null });
    expect(res.body.nfcVerified).toBe(true);
    expect(res.body.streak).toBe(0);
  });

  it('3 attempts: strike TOO_MANY_ATTEMPTS, score 0, even if the app says COMPLETED', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    await ranSince(s.id);
    for (let i = 0; i < 3; i++) await attempt(u, s.id);
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.status).toBe(200);
    expect(res.body.session).toMatchObject({
      status: 'ABANDONED', strike: true, strikeReason: 'TOO_MANY_ATTEMPTS', focusScore: 0,
    });
    expect(res.body.hardAttempts.limitReached).toBe(true);
    expect(res.body.streak).toBe(0);
  });

  it('3 attempts: the strike needs no tag (the app ends the session at the limit)', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    for (let i = 0; i < 3; i++) await attempt(u, s.id);
    const res = await end(u, s.id, { status: 'ABANDONED', endReason: 'TOO_MANY_ATTEMPTS' });
    expect(res.status).toBe(200);
    expect(res.body.session).toMatchObject({ strike: true, strikeReason: 'TOO_MANY_ATTEMPTS' });
  });

  it('the phone reports the strike and sends no attempts: strike, count unknown', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    const res = await end(u, s.id, { status: 'ABANDONED', endReason: 'TOO_MANY_ATTEMPTS' });
    expect(res.status).toBe(200);
    expect(res.body.session).toMatchObject({
      status: 'ABANDONED', strike: true, strikeReason: 'TOO_MANY_ATTEMPTS', focusScore: 0, blockedAttempts: null,
    });
    expect(res.body.hardAttempts).toBe(null);
    expect(res.body.streak).toBe(0);
  });

  it('completes with no attempts sent: count unknown, not 0', async () => {
    const u = await makeUser();
    const { body: s } = await create(u);
    await ranSince(s.id);
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.body.session).toMatchObject({ status: 'COMPLETED', strike: false, blockedAttempts: null });
    expect(res.body.hardAttempts).toBe(null);
  });

  it('a backdated startedAt is not a completion (server clock bound applies to Hard)', async () => {
    const u = await makeUser();
    const { body: s } = await create(u, { startedAt: new Date(Date.now() - 1500_000).toISOString() }, { realClock: true });
    const res = await end(u, s.id, { status: 'COMPLETED', actualDurationSec: 1500 });
    expect(res.status).toBe(403);
  });
});

describe('Hard attempts during Custom Breaks', () => {
  async function withBreak(u, unlockAppsDuringBreak) {
    const { body: s } = await create(u, {
      breakPlan: { allowance: { maxBreaks: 1, maxMinutes: 10 }, unlockAppsDuringBreak },
    });
    const b = await request(app).post(`/api/sessions/${s.id}/breaks/start`).set(bearer(u.token))
      .send({ type: 'ON_DEMAND', duration: 5 });
    expect(b.status).toBe(200);
    return s;
  }

  it("don't count when the break unlocks apps", async () => {
    const u = await makeUser();
    const s = await withBreak(u, true);
    expect((await attempt(u, s.id)).body.hardAttempts.attempts).toBe(0);
  });

  it('still count when the break keeps apps blocked', async () => {
    const u = await makeUser();
    const s = await withBreak(u, false);
    expect((await attempt(u, s.id)).body.hardAttempts.attempts).toBe(1);
  });
});
