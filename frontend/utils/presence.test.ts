// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyAbsence, type AbsenceInput, type PresenceFacts } from './presence.ts';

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

test('lock inside the window after leaving to another app: locked', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(120), f: { lockAtMs: BG + s(8), lockEarliestAtMs: BG + s(8) } })), 'locked');
});

test('a late lock (delivered after a suspension) that may have been in time: unknown', () => {
  const f = { lockAtMs: BG + s(90), lockEarliestAtMs: BG + s(5), observedUntilMs: BG + s(5) };
  assert.equal(result(away({ returnedAtMs: BG + s(90), f })), 'unknown');
});

test('a late lock delivered inside the window still proves the lock was in time', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(9), f: { lockAtMs: BG + s(8), lockEarliestAtMs: BG + s(2) } })), 'locked');
});

test('a late lock whose earliest time is after the window: not a lock', () => {
  const f = { lockAtMs: BG + s(90), lockEarliestAtMs: BG + s(30) };
  assert.equal(result(away({ returnedAtMs: BG + s(90), f })), 'left');
});

test('public signal (about 10 s after the lock) also means locked', () => {
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { dataLockAtMs: BG + s(10) } })), 'locked');
  assert.equal(result(away({ returnedAtMs: BG + s(60), f: { dataLockAtMs: BG + s(19) } })), 'locked');   // locked at ~9 s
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
