import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countsInHard, hardAttempts, hardLockPlan, strikeLockEnd } from './hardLock.ts';

const NOW = 1_000_000_000;
const min = (n: number) => NOW + n * 60_000;
const base = { nowMs: NOW, running: true, focusLeftSecs: 25 * 60 };

test('Countdown: blocked until the focus is done, planned breaks included', () => {
  assert.deepEqual(hardLockPlan(base), { endsAtMs: min(25), breaks: [] });
  assert.deepEqual(hardLockPlan({ ...base, plannedBreakSecs: 300 }), { endsAtMs: min(30), breaks: [] });
  assert.equal(hardLockPlan({ ...base, focusLeftSecs: 0 }), null);
});

test('a Custom Break opens the lock only if it unlocks apps', () => {
  const customBreak = { leftSecs: 300, unlocks: true };
  assert.deepEqual(hardLockPlan({ ...base, customBreak }), { endsAtMs: min(30), breaks: [[NOW, min(5)]] });
  assert.deepEqual(hardLockPlan({ ...base, customBreak: { ...customBreak, unlocks: false } }),
    { endsAtMs: min(30), breaks: [] });
});

test('Pomodoro: every break to come is known, and the last one is not part of the lock', () => {
  const pomo = { phase: 'focus' as const, breakLeftSecs: 0, round: 1, maxRounds: 3, focusSecs: 25 * 60, breakSecs: 5 * 60 };
  assert.deepEqual(hardLockPlan({ ...base, focusLeftSecs: 600, pomo }), {
    endsAtMs: min(10 + 5 + 25 + 5 + 25),
    breaks: [[min(10), min(15)], [min(40), min(45)]],
  });
  assert.deepEqual(hardLockPlan({ ...base, pomo: { ...pomo, phase: 'break', breakLeftSecs: 120, round: 2 } }), {
    endsAtMs: min(27), breaks: [[NOW, min(2)]],
  });
  assert.equal(hardLockPlan({ ...base, pomo: { ...pomo, phase: 'break', breakLeftSecs: 120, round: 3 } }), null);
});

test('paused: no break stays open, so pausing gives no free time', () => {
  const plan = hardLockPlan({ ...base, running: false, customBreak: { leftSecs: 300, unlocks: true } });
  assert.deepEqual(plan, { endsAtMs: min(30), breaks: [] });
});

test('the tag unblocks only the lock a strike left', () => {
  const lock = { sessionKey: 's1', endsAtMs: min(10) };
  assert.equal(strikeLockEnd(lock, 's1', NOW), min(10));
  assert.equal(strikeLockEnd(lock, null, NOW), null);          // still running: no strike yet
  assert.equal(strikeLockEnd(lock, 'older', NOW), null);       // a later session's lock
  assert.equal(strikeLockEnd(lock, 's1', min(10)), null);      // over
  assert.equal(strikeLockEnd(null, 's1', NOW), null);
});

test('the 3rd attempt gives the strike, decided on the phone', () => {
  assert.deepEqual(hardAttempts([]), { count: 0, limitReached: false });
  assert.deepEqual(hardAttempts([1, 2]), { count: 2, limitReached: false });
  assert.deepEqual(hardAttempts([1, 2, 3]), { count: 3, limitReached: true });
  assert.equal(hardAttempts([1, 2, 3, 4]).limitReached, true);
});

test('a tap during a break that unlocks apps does not count', () => {
  const open: [number, number][] = [[min(5), min(10)]];
  assert.deepEqual(hardAttempts([min(1), min(5), min(9)], open), { count: 1, limitReached: false });
  assert.deepEqual([min(1), min(5), min(10)].map(t => countsInHard(t, open)), [true, false, true]);
  assert.deepEqual(hardAttempts([min(1), min(2), min(6), min(10)], open), { count: 3, limitReached: true });
});
