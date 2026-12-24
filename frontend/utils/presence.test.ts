// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAbsence, decideStrictAbsence, strictDeadline, STRICT_GRACE_MS, STRICT_AFTER_BREAK_GRACE_MS,
  type AbsenceInput, type PresenceFacts, type StrictAbsenceInput,
} from './presence.ts';

const T = 1_000_000;            // the absence starts ('inactive')
const s = (n: number) => n * 1000;
const BG = T + 200;             // reaches the background 0.2 s later

const facts: PresenceFacts = {
  nativeReady: true, lockSignal: true, passcodeSet: true,
  lockAtMs: null, lockEarliestAtMs: null, dataLockAtMs: null,
  backgroundAtMs: BG, observedUntilMs: BG + s(30),   // a full ~30 s background task
  terminatedAtMs: null,
};
const away = (over: Partial<AbsenceInput> & { f?: Partial<PresenceFacts> } = {}): AbsenceInput => {
  const { f, ...rest } = over;
  return { startedAtMs: T, returnedAtMs: null, closed: false, nowMs: BG + s(60), facts: { ...facts, ...f }, ...rest };
};
const result = (i: AbsenceInput) => classifyAbsence(i).result;

test('Control Center / notifications (never in the background): stayed', () => {
  assert.equal(result(away({ returnedAtMs: T + s(20), f: { backgroundAtMs: null } })), 'stayed');
});

test('a background time from an earlier absence does not count', () => {
  assert.equal(result(away({ returnedAtMs: T + s(20), f: { backgroundAtMs: T - s(300) } })), 'stayed');
});

test('swiped away from the app switcher (never reached the background): left', () => {
  const v = classifyAbsence(away({ closed: true, f: { backgroundAtMs: null, terminatedAtMs: T + s(2) } }));
  assert.equal(v.result, 'left');
  assert.equal(v.leftAtMs, T);
});

test('stopped while inactive with no close signal (a crash): unknown', () => {
  assert.equal(result(away({ closed: true, f: { backgroundAtMs: null } })), 'unknown');
});

test('swiped away just after reaching the background: left, from the background time', () => {
  const v = classifyAbsence(away({ closed: true, f: { observedUntilMs: BG + s(1), terminatedAtMs: BG + s(1) } }));
  assert.equal(v.result, 'left');
  assert.equal(v.leftAtMs, BG);
});

test('swiped away from another app within 5 s: left', () => {
  assert.equal(result(away({ closed: true, f: { observedUntilMs: BG + s(4), terminatedAtMs: BG + s(4) } })), 'left');
});

test('a close signal from an earlier run does not count', () => {
  assert.equal(result(away({ closed: true, f: { observedUntilMs: BG + s(3), terminatedAtMs: T - s(600) } })), 'unknown');
});

test('locked, then swiped away later: still locked (the lock came first)', () => {
  const f = { lockAtMs: BG + 300, lockEarliestAtMs: BG + 300, observedUntilMs: BG + s(20), terminatedAtMs: BG + s(60) };
  assert.equal(result(away({ closed: true, f })), 'locked');
});

test('swiped away works without a passcode too (no lock is involved)', () => {
  assert.equal(result(away({ closed: true, f: { passcodeSet: false, observedUntilMs: BG + s(2), terminatedAtMs: BG + s(2) } })), 'left');
});

test('lock right away: locked, whether back after 5 s or 10 min', () => {
  for (const back of [s(5), s(30), s(600)]) {
    assert.equal(result(away({ returnedAtMs: BG + back, f: { lockAtMs: BG + 300, lockEarliestAtMs: BG + 300 } })), 'locked');
  }
});

test('lock reported just before the background switch: locked', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(30), f: { lockAtMs: BG - s(1), lockEarliestAtMs: BG - s(1) } })), 'locked');
});

test('a lock from before this absence does not count', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(30), f: { lockAtMs: T - s(600), lockEarliestAtMs: T - s(600) } })), 'left');
});

test('another app for 5, 15 and 60 s with no lock: left', () => {
  for (const back of [s(5), s(15), s(60)]) {
    const v = classifyAbsence(away({ returnedAtMs: BG + back }));
    assert.equal(v.result, 'left', String(back));
    assert.equal(v.leftAtMs, BG);
  }
});

test('locking after the window (left, then locked later): still left', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(120), f: { lockAtMs: BG + s(40), lockEarliestAtMs: BG + s(40) } })), 'left');
});

test('locked from Anchor (within 3 s of leaving): locked', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(120), f: { lockAtMs: BG + s(1), lockEarliestAtMs: BG + s(1) } })), 'locked');
  assert.equal(result(away({ returnedAtMs: BG + s(120), f: { lockAtMs: BG + s(3), lockEarliestAtMs: BG + s(3) } })), 'locked');
});

test('left for another app, then locked within 10 s: left (unlocking goes straight back to that app)', () => {
  const v = classifyAbsence(away({ returnedAtMs: BG + s(120), f: { lockAtMs: BG + s(5), lockEarliestAtMs: BG + s(5) } }));
  assert.equal(v.result, 'left');
  assert.match(v.why, /then locked/);
});

test('a lock window passed by the caller (left during a break) counts up to its end', () => {
  const f = { lockAtMs: BG + s(8), lockEarliestAtMs: BG + s(8) };
  assert.equal(result(away({ returnedAtMs: BG + s(120), lockWindowEndMs: BG + s(10), f })), 'locked');
});

test('a late lock (delivered after a suspension) that may have been in time: unknown', () => {
  const f = { lockAtMs: BG + s(90), lockEarliestAtMs: BG + s(5), observedUntilMs: BG + s(5) };
  assert.equal(result(away({ returnedAtMs: BG + s(90), f })), 'unknown');
});

test('a late lock delivered within 3 s of leaving still proves it was locked from Anchor', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(9), f: { lockAtMs: BG + s(2.5), lockEarliestAtMs: BG + s(1) } })), 'locked');
});

test('a late lock that may have been from Anchor: unknown', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(9), f: { lockAtMs: BG + s(8), lockEarliestAtMs: BG + s(2) } })), 'unknown');
});

test('a late lock whose earliest time is after the window: not a lock', () => {
  const f = { lockAtMs: BG + s(90), lockEarliestAtMs: BG + s(30) };
  assert.equal(result(away({ returnedAtMs: BG + s(90), f })), 'left');
});

test('public signal (about 10 s after the lock) also means locked, when the fast one saw nothing', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { dataLockAtMs: BG + s(10) } })), 'locked');
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { dataLockAtMs: BG + s(18) } })), 'locked');   // locked at ~3 s at most
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { dataLockAtMs: BG + s(25) } })), 'left');
});

test('public signal is ignored when the fast signal shows the lock came too late', () => {
  const f = { lockAtMs: BG + s(5), lockEarliestAtMs: BG + s(5), dataLockAtMs: BG + s(15) };
  assert.equal(result(away({ returnedAtMs: BG + s(60), f })), 'left');
});

test('public signal long after the window: not a lock', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(120), f: { dataLockAtMs: BG + s(60) } })), 'left');
});

test('no passcode, no lock seen: unknown (never guess left)', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { passcodeSet: false } })), 'unknown');
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { passcodeSet: null } })), 'unknown');
});

test('no passcode but a lock was seen: locked', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { passcodeSet: false, lockAtMs: BG + 100 } })), 'locked');
});

test('iOS paused Anchor before the window ended: unknown', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { observedUntilMs: BG + s(4) } })), 'unknown');
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { observedUntilMs: null } })), 'unknown');
});

test('back before the window ended: watched until then is enough', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(5), f: { observedUntilMs: BG + s(4) } })), 'left');
});

test('killed by iOS (no close signal) at 3 s: unknown (a lock after that is unseen)', () => {
  assert.equal(result(away({ closed: true, f: { observedUntilMs: BG + s(3) } })), 'unknown');
});

test('closed after the window was fully watched with no lock: left', () => {
  assert.equal(result(away({ closed: true, f: { observedUntilMs: BG + s(25) } })), 'left');
});

test('detector not running (no native module, or listener not registered): unknown', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { nativeReady: false } })), 'unknown');
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { lockSignal: false } })), 'unknown');
  assert.equal(result(away({ returnedAtMs: T + s(5), f: { lockSignal: false, backgroundAtMs: null } })), 'unknown');
});

test('checked while still away: only the time so far counts', () => {
  assert.equal(result(away({ nowMs: BG + s(4), f: { observedUntilMs: BG + s(4) } })), 'left');
});

// ─── Strict mode decisions ────────────────────────────────────────────────────
// The user leaves at T; Anchor reaches the background at BG (0.2 s later).

const strict = (over: Partial<StrictAbsenceInput> & { f?: Partial<PresenceFacts> } = {}): StrictAbsenceInput => {
  const { f, ...rest } = over;
  return {
    leftAtMs: T, nowMs: T, returnedAtMs: null, closed: false,
    freeUntilMs: null, focusEndsAtMs: null, facts: { ...facts, ...f }, ...rest,
  };
};
const decide = (i: StrictAbsenceInput) => decideStrictAbsence(i);

test('grace: 10 s during focus, 60 s after the break the user left in', () => {
  assert.equal(STRICT_GRACE_MS, 10_000);
  assert.equal(STRICT_AFTER_BREAK_GRACE_MS, 60_000);
  assert.deepEqual(strictDeadline(T, null), { deadlineMs: T + s(10), graceMs: s(10) });
  assert.deepEqual(strictDeadline(T, T + s(300)), { deadlineMs: T + s(360), graceMs: s(60) });
  assert.deepEqual(strictDeadline(T, T - s(5)), { deadlineMs: T + s(10), graceMs: s(10) });   // break already over
});

test('back within 10 s: the session continues', () => {
  assert.deepEqual(decide(strict({ nowMs: T + s(9), returnedAtMs: T + s(9) })), { kind: 'fine', reason: 'back' });
  assert.deepEqual(decide(strict({ nowMs: T + s(10), returnedAtMs: T + s(10) })), { kind: 'fine', reason: 'back' });
});

test('still away, before the deadline: wait for it, a warning is fair', () => {
  assert.deepEqual(decide(strict({ nowMs: T + s(2), f: { observedUntilMs: T + s(2) } })),
    { kind: 'wait', untilMs: T + s(10), wouldStrike: true });
});

test('left for more than 10 s: strike, ended when the 10 s ran out', () => {
  assert.deepEqual(decide(strict({ nowMs: T + s(11) })), { kind: 'strike', endedAtMs: T + s(10) });
  assert.deepEqual(decide(strict({ nowMs: T + s(60), returnedAtMs: T + s(60) })), { kind: 'strike', endedAtMs: T + s(10) });
});

test('phone locked: the session continues, however long', () => {
  const f = { lockAtMs: BG + 300, lockEarliestAtMs: BG + 300 };
  assert.deepEqual(decide(strict({ nowMs: T + s(3600), returnedAtMs: T + s(3600), f })), { kind: 'fine', reason: 'locked' });
  assert.deepEqual(decide(strict({ nowMs: T + s(1), f })), { kind: 'fine', reason: 'locked' });   // decided at once
});

test('left for another app, then locked within the 10 s: strike (the lock came too late)', () => {
  const f = { lockAtMs: BG + s(5), lockEarliestAtMs: BG + s(5) };
  assert.deepEqual(decide(strict({ nowMs: T + s(6), f: { ...f, observedUntilMs: T + s(6) } })),
    { kind: 'wait', untilMs: T + s(10), wouldStrike: true });
  assert.deepEqual(decide(strict({ nowMs: T + s(60), returnedAtMs: T + s(60), f })), { kind: 'strike', endedAtMs: T + s(10) });
});

test('locked only after the 10 s ran out: still a strike', () => {
  const f = { lockAtMs: BG + s(40), lockEarliestAtMs: BG + s(40) };
  assert.deepEqual(decide(strict({ nowMs: T + s(60), returnedAtMs: T + s(60), f })), { kind: 'strike', endedAtMs: T + s(10) });
});

test('unknown: no strike, and no warning while waiting', () => {
  assert.deepEqual(decide(strict({ nowMs: T + s(60), returnedAtMs: T + s(60), f: { passcodeSet: false } })),
    { kind: 'fine', reason: 'unknown' });
  assert.deepEqual(decide(strict({ nowMs: T + s(3), f: { passcodeSet: false } })),
    { kind: 'wait', untilMs: T + s(10), wouldStrike: false });
  assert.deepEqual(decide(strict({ nowMs: T + s(60), returnedAtMs: T + s(60), f: { nativeReady: false } })),
    { kind: 'fine', reason: 'unknown' });
});

test('paused is not a break: leaving while paused gets the 10 s', () => {
  // The caller passes freeUntilMs null when paused.
  assert.equal(decide(strict({ nowMs: T + s(20), returnedAtMs: T + s(20) })).kind, 'strike');
});

test('leaving during a break is allowed, then 60 s after it ends', () => {
  const brk = { freeUntilMs: T + s(300) };   // left at the start of a 5-min break
  assert.deepEqual(decide(strict({ ...brk, nowMs: T + s(200), returnedAtMs: T + s(200) })), { kind: 'fine', reason: 'back' });
  assert.deepEqual(decide(strict({ ...brk, nowMs: T + s(350), returnedAtMs: T + s(350) })), { kind: 'fine', reason: 'back' });
});

test('locking during the break counts as locked', () => {
  const f = { lockAtMs: T + s(200), lockEarliestAtMs: T + s(200), observedUntilMs: T + s(30) };
  assert.deepEqual(decide(strict({ freeUntilMs: T + s(300), nowMs: T + s(900), returnedAtMs: T + s(900), f })),
    { kind: 'fine', reason: 'locked' });
});

test('back more than 60 s after the break: unknown until late lock delivery is trusted', () => {
  // Anchor is only watched for ~30 s, so the rest of a long break is unseen.
  assert.deepEqual(decide(strict({ freeUntilMs: T + s(300), nowMs: T + s(400), returnedAtMs: T + s(400) })),
    { kind: 'fine', reason: 'unknown' });
});

test('break ends inside the watched time and the user stays away: strike 60 s after it', () => {
  const brk = { freeUntilMs: T + s(5) };
  const f = { observedUntilMs: T + s(70) };
  assert.deepEqual(decide(strict({ ...brk, nowMs: T + s(66), f })), { kind: 'strike', endedAtMs: T + s(65) });
});

test('all focus done within the grace: no strike (the session completes)', () => {
  assert.deepEqual(decide(strict({ focusEndsAtMs: T + s(8), nowMs: T + s(60), returnedAtMs: T + s(60) })),
    { kind: 'fine', reason: 'focus-done' });
  assert.equal(decide(strict({ focusEndsAtMs: T + s(600), nowMs: T + s(60), returnedAtMs: T + s(60) })).kind, 'strike');
});

test('next launch: swiped away, reopened after the 10 s: strike', () => {
  const f = { observedUntilMs: BG + s(1), terminatedAtMs: BG + s(1) };
  assert.deepEqual(decide(strict({ closed: true, nowMs: T + s(120), f })), { kind: 'strike', endedAtMs: T + s(10) });
});

test('next launch: swiped away and reopened within the 10 s: the session continues', () => {
  const f = { observedUntilMs: BG + s(1), terminatedAtMs: BG + s(1) };
  assert.deepEqual(decide(strict({ closed: true, nowMs: T + s(8), f })), { kind: 'fine', reason: 'back' });
});

test('next launch: killed by iOS with no lock seen: unknown, no strike', () => {
  const f = { observedUntilMs: BG + s(3) };
  assert.deepEqual(decide(strict({ closed: true, nowMs: T + s(120), f })), { kind: 'fine', reason: 'unknown' });
});

test('next launch: locked, then killed by iOS: no strike', () => {
  const f = { lockAtMs: BG + 200, lockEarliestAtMs: BG + 200, observedUntilMs: BG + s(25) };
  assert.deepEqual(decide(strict({ closed: true, nowMs: T + s(3600), f })), { kind: 'fine', reason: 'locked' });
});

test('the background switch is matched even when the JS event comes late', () => {
  // 'inactive' at T, native background at BG, the JS 'background' event 2 s later.
  const i = strict({ startedAtMs: T, leftAtMs: BG + s(2), nowMs: BG + s(30), returnedAtMs: BG + s(30) });
  assert.deepEqual(decide(i), { kind: 'strike', endedAtMs: BG + s(12) });
});
