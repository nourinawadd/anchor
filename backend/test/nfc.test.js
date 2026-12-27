// NFC tags (utils/nfc.js): UID and label checks on the tag routes, and the
// server-side tag check on session start and end. Only a tag registered to the
// user counts: it is logged NFC_VERIFIED; any other tag is NFC_REJECTED.
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import Session from '../models/Session.js';
import FocusLog from '../models/FocusLog.js';
import { readTagUid } from '../utils/nfc.js';

const app = createApp();
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

let seq = 0;
async function makeUser() {
  const reg = await request(app).post('/api/auth/register')
    .send({ name: 'Tag User', email: `nfc-${seq++}@example.test`, password: 'sup3rsecret' });
  const token = reg.body.accessToken;
  const cats = await request(app).get('/api/user/categories').set(bearer(token));
  return { token, categoryId: cats.body[0].id };
}

const registerTag = (u, body) => request(app).post('/api/user/nfc-tags').set(bearer(u.token)).send(body);

function start(u, body = {}) {
  return request(app).post('/api/sessions').set(bearer(u.token)).send({
    categoryId: u.categoryId, timerMode: 'COUNTDOWN', plannedDurationSec: 1500, timezone: 'UTC',
    startedAt: new Date(Date.now() - 3600_000).toISOString(), ...body,
  });
}

const end = (u, id, body = {}) =>
  request(app).patch(`/api/sessions/${id}/end`).set(bearer(u.token))
    .send({ status: 'COMPLETED', actualDurationSec: 1500, ...body });

const nfcEvents = async (sessionId) =>
  (await FocusLog.find({ sessionId, event: { $in: ['NFC_VERIFIED', 'NFC_REJECTED'] } }).sort({ _id: 1 }).lean())
    .map(l => [l.event, l.metadata.tagUid]);

describe('readTagUid', () => {
  it('trims and upper-cases, and treats a missing or empty value as no tag', () => {
    expect(readTagUid(' 04:a2:b3 ')).toBe('04:A2:B3');
    expect(readTagUid(undefined)).toBeNull();
    expect(readTagUid(null)).toBeNull();
    expect(readTagUid('   ')).toBeNull();
  });

  it('refuses non-strings, other characters and over-long values', () => {
    expect(() => readTagUid(1234)).toThrow(/must be a string/);
    expect(() => readTagUid('04 A2')).toThrow(/may only contain/);
    expect(() => readTagUid('<script>')).toThrow(/may only contain/);
    expect(() => readTagUid('A'.repeat(65))).toThrow(/at most 64/);
    expect(readTagUid('A'.repeat(64))).toBe('A'.repeat(64));
  });
});

describe('POST /api/user/nfc-tags — validation', () => {
  it('refuses a malformed or over-long uid', async () => {
    const u = await makeUser();
    expect((await registerTag(u, { uid: 'not a uid!' })).status).toBe(400);
    expect((await registerTag(u, { uid: 'A'.repeat(65) })).status).toBe(400);
    expect((await registerTag(u, { uid: { $gt: '' } })).status).toBe(400);
  });

  it('limits the label to 32 characters and defaults an empty one', async () => {
    const u = await makeUser();
    expect((await registerTag(u, { uid: 'AA01', label: 'x'.repeat(33) })).status).toBe(400);
    expect((await registerTag(u, { uid: 'AA01', label: 42 })).status).toBe(400);
    const ok = await registerTag(u, { uid: 'AA01', label: '   ' });
    expect(ok.status).toBe(201);
    expect(ok.body.label).toBe('My Tag');
    const named = await registerTag(u, { uid: 'AA02', label: '  Desk  ' });
    expect(named.body.label).toBe('Desk');
  });

  it('nfc-verify refuses a malformed uid', async () => {
    const u = await makeUser();
    const res = await request(app).post('/api/user/nfc-verify').set(bearer(u.token)).send({ uid: 'bad uid' });
    expect(res.status).toBe(400);
  });
});

describe('session start with a tag', () => {
  it("keeps the user's own tag and logs NFC_VERIFIED before SESSION_STARTED", async () => {
    const u = await makeUser();
    await registerTag(u, { uid: '04:A2:B3' });
    const s = await start(u, { nfcTagUid: '04:a2:b3' });
    expect(s.status).toBe(201);
    expect((await Session.findById(s.body.id)).nfcTagUid).toBe('04:A2:B3');
    const events = (await FocusLog.find({ sessionId: s.body.id }).sort({ _id: 1 }).lean()).map(l => l.event);
    expect(events).toEqual(['NFC_VERIFIED', 'SESSION_STARTED']);
  });

  it("starts with another user's tag but doesn't keep it, and logs NFC_REJECTED", async () => {
    const owner = await makeUser();
    const other = await makeUser();
    await registerTag(owner, { uid: 'OWNER01' });
    const s = await start(other, { nfcTagUid: 'OWNER01' });
    expect(s.status).toBe(201);
    expect((await Session.findById(s.body.id)).nfcTagUid).toBeNull();
    expect(await nfcEvents(s.body.id)).toEqual([['NFC_REJECTED', 'OWNER01']]);
  });

  it('starts with an unknown tag the same way (NFC_REJECTED, not kept)', async () => {
    const u = await makeUser();
    const s = await start(u, { nfcTagUid: 'UNKNOWN' });
    expect(s.status).toBe(201);
    expect((await Session.findById(s.body.id)).nfcTagUid).toBeNull();
    expect(await nfcEvents(s.body.id)).toEqual([['NFC_REJECTED', 'UNKNOWN']]);
  });

  it('refuses a malformed tag with 400 and creates nothing', async () => {
    const u = await makeUser();
    const before = await Session.countDocuments();
    expect((await start(u, { nfcTagUid: 'x'.repeat(500) })).status).toBe(400);
    expect(await Session.countDocuments()).toBe(before);
  });

  it('a start without a tag logs no NFC event', async () => {
    const u = await makeUser();
    const s = await start(u);
    expect((await Session.findById(s.body.id)).nfcTagUid).toBeNull();
    expect(await nfcEvents(s.body.id)).toEqual([]);
  });
});

describe('session end with a tag', () => {
  it("verifies the user's own tag (any case) and says so", async () => {
    const u = await makeUser();
    await registerTag(u, { uid: 'DESK01' });
    const s = await start(u);
    const e = await end(u, s.body.id, { nfcTagUid: 'desk01' });
    expect(e.status).toBe(200);
    expect(e.body.nfcVerified).toBe(true);
    expect(await nfcEvents(s.body.id)).toEqual([['NFC_VERIFIED', 'DESK01']]);
  });

  it("logs NFC_REJECTED for another user's tag, and still ends the session", async () => {
    const owner = await makeUser();
    const other = await makeUser();
    await registerTag(owner, { uid: 'OWNER02' });
    const s = await start(other);
    const e = await end(other, s.body.id, { nfcTagUid: 'OWNER02' });
    expect(e.status).toBe(200);
    expect(e.body.session.status).toBe('COMPLETED');
    expect(e.body.nfcVerified).toBe(false);
    expect(await nfcEvents(s.body.id)).toEqual([['NFC_REJECTED', 'OWNER02']]);
  });

  it('a deleted tag no longer verifies', async () => {
    const u = await makeUser();
    const reg = await registerTag(u, { uid: 'GONE01' });
    await request(app).delete(`/api/user/nfc-tags/${reg.body._id}`).set(bearer(u.token));
    const s = await start(u);
    const e = await end(u, s.body.id, { nfcTagUid: 'GONE01' });
    expect(e.body.nfcVerified).toBe(false);
  });

  it('nfcVerified is null when no tag is sent', async () => {
    const u = await makeUser();
    const s = await start(u);
    const e = await end(u, s.body.id);
    expect(e.body.nfcVerified).toBeNull();
    expect(await nfcEvents(s.body.id)).toEqual([]);
  });

  it('refuses a malformed tag with 400 and leaves the session running', async () => {
    const u = await makeUser();
    const s = await start(u);
    const e = await end(u, s.body.id, { nfcTagUid: ['04A2'] });
    expect(e.status).toBe(400);
    expect((await Session.findById(s.body.id)).status).toBe('ACTIVE');
  });
});
