import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hardLockPlan, sendAttempts, strikeLockEnd } from './hardLock.ts';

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

const retryable = (e: unknown) => (e as { status?: number }).status == null;
const server = (count = 0) => {
  const got: number[] = [];
  return {
    got,
    post: async (t: number) => {
      got.push(t); count += 1;
      return { hardAttempts: { attempts: count, limitReached: count >= 3 } };
    },
  };
};

test('sends only the attempts not sent yet, and takes the limit from the server', async () => {
  const s = server(1);
  assert.deepEqual(await sendAttempts([1, 2], 1, s.post, retryable), { sent: 2, unsent: [], limitReached: false });
  assert.deepEqual(s.got, [2]);
  assert.deepEqual(await sendAttempts([1, 2, 3], 2, s.post, retryable), { sent: 3, unsent: [], limitReached: true });
  // The server left one out (made during a break).
  assert.equal((await sendAttempts([1, 2, 3], 0, server(-1).post, retryable)).limitReached, false);
});

test('offline: keeps the attempts, and the phone decides the limit', async () => {
  const offline = async () => { throw new Error('network'); };
  assert.deepEqual(await sendAttempts([1, 2], 0, offline, retryable), { sent: 0, unsent: [1, 2], limitReached: false });
  assert.deepEqual(await sendAttempts([1, 2, 3], 1, offline, retryable), { sent: 1, unsent: [2, 3], limitReached: true });
});

test('all sent before the app was closed: still at the limit', async () => {
  assert.equal((await sendAttempts([1, 2, 3], 3, server().post, retryable)).limitReached, true);
});

test('an attempt the server refuses is not sent again', async () => {
  const refuse = async () => { throw { status: 409 }; };
  assert.deepEqual(await sendAttempts([1], 0, refuse, retryable), { sent: 1, unsent: [], limitReached: false });
});
