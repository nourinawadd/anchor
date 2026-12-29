// Global test setup: spin up an in-memory MongoDB, point mongoose at it, and
// provide the env vars the app expects. Collections are wiped after every test
// so cases stay isolated. No external infrastructure required.
import { beforeAll, afterEach, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

// ── Sessions started in the past ─────────────────────────────────────────────
// The server only accepts a start time close to when it receives the start
// (routes/sessions.js clampStart), and bounds focus time by its own clock, so
// a session can't be backdated. Tests that need history (past days, a session
// that ran 30 minutes) send POST /api/sessions with the startedAt they want:
// for that request the server's clock reads that time, as if the user had
// tapped Start then. Ending it later, at the real time, then works as for a
// real session. A test about backdating itself sends the header
// `x-test-real-clock` to keep the real clock.
const { Test } = request;
const realEnd = Test.prototype.end;
Test.prototype.end = function end(fn) {
  const body = this._data;
  const startsInPast = this.method === 'POST'
    && /\/api\/sessions\/?(\?.*)?$/.test(this.url)
    && body && typeof body === 'object' && body.startedAt
    && !this._header?.['x-test-real-clock']
    && Date.parse(body.startedAt) < Date.now() - 1000;
  if (!startsInPast) return realEnd.call(this, fn);
  // A test may already run on a fixed clock (test/helpers/clock.js): go back to it after.
  const wasFake = vi.isFakeTimers();
  const resumeAt = Date.now();
  const sentAt = performance.now();
  if (!wasFake) vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(body.startedAt));
  return realEnd.call(this, (err, res) => {
    if (wasFake) vi.setSystemTime(resumeAt + (performance.now() - sentAt));
    else vi.useRealTimers();
    fn(err, res);
  });
};

// Must be set before any module reads them (createApp reads CORS_ORIGINS;
// utils/jwt reads the secrets at call time). NODE_ENV=test also silences the
// logger and disables auth rate limiting.
process.env.NODE_ENV           = 'test';
process.env.JWT_SECRET         = 'test-jwt-secret-at-least-32-characters-long';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-also-quite-long-enough';
process.env.JWT_EXPIRES_IN     = '1h';
process.env.CORS_ORIGINS       = 'http://localhost:3000';

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  await mongoose.connect(process.env.MONGO_URI);
});

afterEach(async () => {
  const { collections } = mongoose.connection;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});
