// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addSession, attemptsOf, breakRanges, countedAttempts, EMPTY_TEMPTATIONS, parseTemptations, readStrikeAppsParam,
  readTemptationsParam, strikeAppsParam, summarize, temptationLine, temptationsParam, topApps, userIdOf,
} from './temptations.ts';

const at = (sec: number, key = 'A') => ({ ms: sec * 1000, key });

test('repeated attempts on one app within 5 seconds count once; another app counts', () => {
  assert.equal(countedAttempts([at(0), at(3), at(5)]).length, 1);
  assert.equal(countedAttempts([at(0), at(4), at(8), at(12)]).length, 1);   // mashing for 12 s
  assert.equal(countedAttempts([at(0), at(5.1)]).length, 2);
  assert.equal(countedAttempts([at(0, 'A'), at(2, 'B'), at(3, 'A')]).length, 2);
  assert.equal(countedAttempts([]).length, 0);
});

test('attempts during a Custom Break do not count', () => {
  const iso = (sec: number) => new Date(sec * 1000).toISOString();
  const ranges = breakRanges([
    { startedAtISO: iso(100), endedAtISO: iso(130), duration: 5 },    // ended early
    { startedAtISO: iso(1000), endedAtISO: null, duration: 1 },       // capped at its length
    { startedAtISO: 'bad', endedAtISO: null, duration: 1 },
  ]);
  assert.deepEqual(ranges, [[100_000, 130_000], [1_000_000, 1_060_000]]);
  const kept = countedAttempts([at(99), at(100), at(129), at(130), at(1030), at(1060)], ranges);
  assert.deepEqual(kept.map(a => a.ms / 1000), [99, 130, 1060]);
});

test("the phone's log: taps on a known app, and a log from an older build", () => {
  const log = { attemptsMs: [0, 3000, 9000], targets: ['A', 'A', 'B'] };
  assert.deepEqual(attemptsOf(log), [at(0, 'A'), at(3, 'A'), at(9, 'B')]);
  assert.equal(countedAttempts(attemptsOf(log)).length, 2);   // 3 taps on the shield, 2 attempts
  assert.deepEqual(attemptsOf({ attemptsMs: [1000] }), [at(1, '')]);
});

test('summary: total, and apps most attempted first', () => {
  const s = summarize([at(0, 'A'), at(10, 'B'), at(20, 'B')]);
  assert.deepEqual(s, { total: 3, apps: [{ key: 'B', count: 2 }, { key: 'A', count: 1 }] });
  assert.deepEqual(readTemptationsParam(temptationsParam(s).temptations), s);
  assert.deepEqual(temptationsParam(null), { temptations: '' });
  for (const bad of ['', undefined, '{bad', '{}', 'null']) assert.equal(readTemptationsParam(bad), null);
});

test('a session is added once; the total never drops when a week passes', () => {
  const day = 86_400;
  let s = addSession(EMPTY_TEMPTATIONS, 's1', [at(0, 'A'), at(60, 'B')], 100_000);
  assert.equal(addSession(s, 's1', [at(0)], 100_000), s);
  s = addSession(s, 's2', [at(8 * day, 'B'), at(8 * day + 9, '')], (8 * day + 10) * 1000);
  assert.equal(s.lifetime, 4);
  assert.equal(s.recent.length, 2);
  assert.deepEqual(topApps(s, (8 * day + 10) * 1000), [{ key: 'B', count: 1 }]);
  assert.deepEqual(topApps(s, 20 * day * 1000), []);
  assert.equal(EMPTY_TEMPTATIONS.lifetime, 0);
});

test('damaged saved data starts from empty', () => {
  for (const raw of [null, '', '{bad', '5', 'null']) assert.deepEqual(parseTemptations(raw), EMPTY_TEMPTATIONS);
  assert.deepEqual(parseTemptations('{"lifetime":"x","recent":[1,{"ms":1,"key":"A"}],"earned":[]}'),
    { lifetime: 0, sessions: [], recent: [{ ms: 1, key: 'A' }], earned: {} });
  const s = { lifetime: 3, sessions: ['a'], recent: [at(1)], earned: { X: 'y' } };
  assert.deepEqual(parseTemptations(JSON.stringify(s)), s);
});

test('the line is never judgmental, and zero has its own', () => {
  assert.equal(temptationLine(0), 'Not a single reach. Fully anchored.');
  assert.equal(temptationLine(1), 'Reached for a blocked app once, stayed anchored.');
  assert.equal(temptationLine(6), 'Reached for blocked apps 6 times, stayed anchored.');
});

test('the user id in an access token', () => {
  const jwt = `h.${Buffer.from(JSON.stringify({ id: '64ab?>~', iat: 1 })).toString('base64url')}.s`;
  assert.equal(userIdOf(jwt), '64ab?>~');
  for (const bad of [null, '', 'x', 'a.b.c', 'a.e30.c']) assert.equal(userIdOf(bad), null);
});

test('a strike lists every app, also with one attempt on each', () => {
  const { apps } = summarize([at(0, 'A'), at(10, 'B'), at(20, 'C')]);
  assert.deepEqual(apps, [{ key: 'A', count: 1 }, { key: 'B', count: 1 }, { key: 'C', count: 1 }]);
  assert.deepEqual(readStrikeAppsParam(strikeAppsParam(apps).strikeApps), apps);
  assert.deepEqual(strikeAppsParam([]), { strikeApps: '' });
  for (const bad of [undefined, '', 'x', '{}', 'null', '[null,{"key":1}]']) assert.deepEqual(readStrikeAppsParam(bad), []);
});
