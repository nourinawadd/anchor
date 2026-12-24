// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  strictAbsence, shieldsApps, parseFocusMode, strikeMessage, modeLabel, MODES,
  DEFAULT_FOCUS_MODE, STRICT_GRACE_MS, PICKABLE_MODES, initialFocusMode, mediumStartIssue,
  tagNeededToStop, localStrike,
  type AbsenceInput,
} from './focusMode.ts';

const T = 1_000_000;   // leftAt
const s = (n: number) => n * 1000;
const base: AbsenceInput = { leftAtMs: T, nowMs: T, lockAtMs: null, freeUntilMs: null, focusEndsAtMs: null };

test('left for 9 s: no strike yet, deadline 10 s after leaving', () => {
  assert.deepEqual(strictAbsence({ ...base, nowMs: T + s(9) }), { strike: false, deadlineMs: T + s(10) });
});

test('left for exactly 10 s is not "more than 10 s"', () => {
  assert.equal(strictAbsence({ ...base, nowMs: T + s(10) }).strike, false);
});

test('left for 11 s: strike, ended when the 10 s ran out', () => {
  assert.deepEqual(strictAbsence({ ...base, nowMs: T + s(11) }), { strike: true, endedAtMs: T + s(10) });
});

test('locking the phone is not leaving, however long', () => {
  assert.equal(strictAbsence({ ...base, nowMs: T + s(3600), lockAtMs: T + s(1) }).strike, false);
});

test('a lock reported just before the background event still counts', () => {
  assert.equal(strictAbsence({ ...base, nowMs: T + s(60), lockAtMs: T - s(2) }).strike, false);
});

test('locking the phone after the 10 s ran out does not undo the strike', () => {
  assert.deepEqual(strictAbsence({ ...base, nowMs: T + s(600), lockAtMs: T + s(120) }), { strike: true, endedAtMs: T + s(10) });
});

test('locking during a break the user left in still counts as locked', () => {
  assert.equal(strictAbsence({ ...base, freeUntilMs: T + s(300), nowMs: T + s(900), lockAtMs: T + s(200) }).strike, false);
});

test('an old lock from before this absence does not count', () => {
  assert.deepEqual(strictAbsence({ ...base, nowMs: T + s(60), lockAtMs: T - s(600) }), { strike: true, endedAtMs: T + s(10) });
});

test('leaving during a break is allowed until the break ends', () => {
  const brk = { ...base, freeUntilMs: T + s(300) };   // a 5-min break left at its start
  assert.deepEqual(strictAbsence({ ...brk, nowMs: T + s(305) }), { strike: false, deadlineMs: T + s(310) });
});

test('still away 10 s after the break ended: strike at break end + 10 s', () => {
  const brk = { ...base, freeUntilMs: T + s(300) };
  assert.deepEqual(strictAbsence({ ...brk, nowMs: T + s(400) }), { strike: true, endedAtMs: T + s(310) });
});

test('a break that already ended before leaving changes nothing', () => {
  assert.deepEqual(strictAbsence({ ...base, freeUntilMs: T - s(5), nowMs: T + s(11) }), { strike: true, endedAtMs: T + s(10) });
});

test('leaving while paused: no break window, so the 10 s applies', () => {
  // The caller passes freeUntilMs null when paused (a paused break never ends).
  assert.equal(strictAbsence({ ...base, nowMs: T + s(20) }).strike, true);
});

test('no strike when focus completes within the 10 s', () => {
  assert.deepEqual(strictAbsence({ ...base, focusEndsAtMs: T + s(8), nowMs: T + s(60) }), { strike: false, deadlineMs: null });
});

test('focus completing after the deadline does not save the session', () => {
  assert.equal(strictAbsence({ ...base, focusEndsAtMs: T + s(600), nowMs: T + s(60) }).strike, true);
});

test('grace defaults to 10 s and can be overridden', () => {
  assert.equal(STRICT_GRACE_MS, 10_000);
  assert.equal(strictAbsence({ ...base, graceMs: s(30), nowMs: T + s(20) }).strike, false);
});

test('mode handling', () => {
  assert.equal(DEFAULT_FOCUS_MODE, 'EASY');
  assert.equal(shieldsApps('MEDIUM'), true);
  assert.equal(shieldsApps('EASY'), false);
  assert.equal(shieldsApps('STRICT'), false);
  assert.equal(shieldsApps(null), true);        // no mode: shield as before
  assert.equal(shieldsApps(undefined), true);
  assert.equal(parseFocusMode('STRICT'), 'STRICT');
  assert.equal(parseFocusMode('HARD'), null);
  assert.equal(parseFocusMode(''), null);
  assert.equal(parseFocusMode('strict'), null);
  assert.deepEqual(MODES.map(m => [m.key, m.available]), [
    ['EASY', true], ['MEDIUM', true], ['STRICT', true], ['HARD', false],
  ]);
  assert.equal(modeLabel('STRICT'), 'Strict');
  assert.equal(modeLabel(null), '');
});

test('strike messages', () => {
  assert.match(strikeMessage('LEFT_APP'), /left Anchor/);
  assert.match(strikeMessage('ENDED_EARLY'), /ended a Strict session early/);
  assert.match(strikeMessage(null), /early/);
});

test('New Session never offers Hard', () => {
  assert.deepEqual(PICKABLE_MODES.map(m => m.key), ['EASY', 'MEDIUM', 'STRICT']);
});

test('first-time mode: Medium with blocked apps set up, else Easy', () => {
  assert.equal(initialFocusMode(null, true), 'MEDIUM');
  assert.equal(initialFocusMode(null, false), 'EASY');
  assert.equal(initialFocusMode('garbage', false), 'EASY');
});

test('the last mode picked wins over the first-time rule', () => {
  assert.equal(initialFocusMode('STRICT', true), 'STRICT');
  assert.equal(initialFocusMode('EASY', true), 'EASY');
  assert.equal(initialFocusMode('MEDIUM', false), 'MEDIUM');
  assert.equal(initialFocusMode('HARD', true), 'MEDIUM');   // not a pickable mode
});

test('Medium needs Screen Time access and at least one blocked app', () => {
  const ok = { supported: true, status: 'approved', blockedCount: 2 };
  assert.equal(mediumStartIssue(ok), null);
  assert.equal(mediumStartIssue({ ...ok, status: 'notDetermined' }), 'NO_ACCESS');
  assert.equal(mediumStartIssue({ ...ok, status: 'denied' }), 'NO_ACCESS');
  assert.equal(mediumStartIssue({ ...ok, status: 'denied', blockedCount: 0 }), 'NO_ACCESS');  // access first
  assert.equal(mediumStartIssue({ ...ok, blockedCount: 0 }), 'NO_APPS');
});

test('Medium is never held back where Screen Time does not exist', () => {
  assert.equal(mediumStartIssue({ supported: false, status: 'unsupported', blockedCount: 0 }), null);
});

test('Stop needs the tag only for sessions with no mode', () => {
  for (const m of ['EASY', 'MEDIUM', 'STRICT'] as const) {
    assert.equal(tagNeededToStop(m, true), false, m);
    assert.equal(tagNeededToStop(m, false), false, m);
  }
  assert.equal(tagNeededToStop(null, true), true);        // before Focus Modes: as before
  assert.equal(tagNeededToStop(undefined, true), true);
  assert.equal(tagNeededToStop(null, false), false);      // no tag registered
});

test('offline strike follows the server rule', () => {
  assert.deepEqual(localStrike('STRICT', 'ABANDONED', 'LEFT_APP'), { reason: 'LEFT_APP' });
  assert.deepEqual(localStrike('STRICT', 'ABANDONED', null), { reason: 'ENDED_EARLY' });
  assert.equal(localStrike('STRICT', 'COMPLETED', null), null);
  assert.equal(localStrike('MEDIUM', 'ABANDONED', 'ENDED_EARLY'), null);
  assert.equal(localStrike('EASY', 'ABANDONED', null), null);
  assert.equal(localStrike(null, 'ABANDONED', null), null);
});
