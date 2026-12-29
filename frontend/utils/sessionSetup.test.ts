// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nextDuration, prevDuration, ringProgress, formatMinutes,
  plannedBreaksIssue, buildBreakPlan, breaksSummary, resolveCategory,
} from './sessionSetup.ts';

test('duration steps go to the next or previous multiple of 5', () => {
  assert.equal(nextDuration(25), 30);
  assert.equal(nextDuration(27), 30);
  assert.equal(prevDuration(25), 20);
  assert.equal(prevDuration(27), 25);
  assert.equal(nextDuration(1), 5);
  assert.equal(nextDuration(0), 5);
});

test('duration steps stop at 5 min and 8 h 55, and never move the wrong way', () => {
  assert.equal(prevDuration(5), 5);
  assert.equal(prevDuration(3), 3);
  assert.equal(prevDuration(6), 5);
  assert.equal(nextDuration(530), 535);
  assert.equal(nextDuration(534), 535);
  assert.equal(nextDuration(535), 535);
  assert.equal(nextDuration(539), 539);   // 8 h 59, set on the wheels
  assert.equal(prevDuration(539), 535);
});

test('ring and time label', () => {
  assert.equal(ringProgress(0), 0);
  assert.equal(ringProgress(30), 0.5);
  assert.equal(ringProgress(60), 1);
  assert.equal(ringProgress(200), 1);
  assert.equal(formatMinutes(45), '45 min');
  assert.equal(formatMinutes(60), '1 h');
  assert.equal(formatMinutes(535), '8 h 55 min');
});

test('planned breaks must fit the session', () => {
  assert.equal(plannedBreaksIssue([], 25), null);
  assert.equal(plannedBreaksIssue([{ startAfter: 24, duration: 5 }], 25), null);
  assert.match(plannedBreaksIssue([{ startAfter: 25, duration: 5 }], 25) ?? '', /after the session ends/);
  assert.match(plannedBreaksIssue([{ startAfter: 5, duration: 61 }], 25) ?? '', /1–60 minutes/);
  assert.match(plannedBreaksIssue([{ startAfter: 5, duration: 5 }, { startAfter: 5, duration: 1 }], 25) ?? '', /Two breaks/);
  const eleven = Array.from({ length: 11 }, (_, i) => ({ startAfter: i + 1, duration: 1 }));
  assert.match(plannedBreaksIssue(eleven, 60) ?? '', /at most 10/);
});

test('a break plan is built only for "My own" breaks with something set up', () => {
  const planned = [{ startAfter: 10, duration: 5 }];
  const off = { on: false, maxBreaks: 2, maxMinutes: 10 };
  const on  = { ...off, on: true };
  const base = { planned, onDemand: on, modeBlocks: true, unlockApps: true };
  assert.equal(buildBreakPlan({ ...base, kind: 'none' }), null);
  assert.equal(buildBreakPlan({ ...base, kind: 'pomodoro' }), null);
  assert.equal(buildBreakPlan({ ...base, kind: 'custom', planned: [], onDemand: off }), null);
  assert.deepEqual(buildBreakPlan({ ...base, kind: 'custom' }), {
    planned, allowance: { maxBreaks: 2, maxMinutes: 10 }, unlockAppsDuringBreak: true,
  });
  assert.deepEqual(buildBreakPlan({ ...base, kind: 'custom', onDemand: off, modeBlocks: false }), {
    planned, allowance: null, unlockAppsDuringBreak: false,
  });
});

test('breaks summary', () => {
  const base = { presetLabel: '25 / 5', plannedCount: 0, onDemandOn: false, issue: null };
  assert.equal(breaksSummary({ ...base, kind: 'none', plannedCount: 2 }), 'None');
  assert.equal(breaksSummary({ ...base, kind: 'pomodoro' }), 'Pomodoro, 25 / 5');
  assert.equal(breaksSummary({ ...base, kind: 'custom' }), 'None');
  assert.equal(breaksSummary({ ...base, kind: 'custom', plannedCount: 1 }), '1 planned');
  assert.equal(breaksSummary({ ...base, kind: 'custom', onDemandOn: true }), 'When I ask');
  assert.equal(breaksSummary({ ...base, kind: 'custom', plannedCount: 1, onDemandOn: true }), '1 planned, when I ask');
  assert.equal(breaksSummary({ ...base, kind: 'custom', plannedCount: 1, issue: 'x' }), 'Check your breaks');
});

test('which category is selected', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(id => ({ id }));
  const base = { categories: [a, b, c], current: null, prefillId: null, savedId: null, refreshed: false };
  assert.equal(resolveCategory({ ...base, savedId: undefined }), null);            // wait for the saved one
  assert.equal(resolveCategory(base), a);
  assert.equal(resolveCategory({ ...base, savedId: 'b' }), b);
  assert.equal(resolveCategory({ ...base, savedId: 'gone' }), a);
  assert.equal(resolveCategory({ ...base, savedId: 'b', prefillId: 'c' }), c);
  assert.equal(resolveCategory({ ...base, current: a, savedId: 'b', prefillId: 'c' }), a);   // a tap wins
  // A pre-filled one that isn't cached: the default waits for the refresh.
  assert.equal(resolveCategory({ ...base, savedId: 'b', prefillId: 'new' }), null);
  assert.equal(resolveCategory({ ...base, savedId: 'b', prefillId: 'new', refreshed: true }), b);
  // The selected one is gone after a refresh; a renamed one is taken from the new list.
  assert.equal(resolveCategory({ ...base, current: { id: 'gone' }, savedId: 'gone', refreshed: true }), a);
  assert.equal(resolveCategory({ ...base, current: { id: 'b' } }), b);
  assert.equal(resolveCategory({ ...base, categories: [], refreshed: true }), null);
});
