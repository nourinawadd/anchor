// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isFocusStreak, unitWord, streakText, extendedLine, freezeNote, lastFreezeUseDate,
  streakGoalLabel, streakFromEndReply, streakParams, type FocusStreak,
} from './streak.ts';

const fs = (o: Partial<FocusStreak> = {}): FocusStreak => ({
  current: 8, unit: 'days', mode: 'DAILY', weeklyTarget: 5, longest: 8,
  freezes: 1, freezeUsesUnseen: [], pendingChange: null, ...o,
});

test('units and labels', () => {
  assert.equal(unitWord(1, 'days'), 'day');
  assert.equal(unitWord(0, 'days'), 'days');
  assert.equal(unitWord(1, 'weeks'), 'week');
  assert.equal(streakText(8, 'days'), '8 days');
  assert.equal(streakText(1, 'weeks'), '1 week');
  assert.equal(streakGoalLabel('DAILY', 5), 'Daily');
  assert.equal(streakGoalLabel('WEEKLY', 5), 'Weekly · 5 days');
  assert.equal(streakGoalLabel('WEEKLY', 1), 'Weekly · 1 day');
});

test('the summary line when a session extended the streak', () => {
  assert.equal(extendedLine(8, 'days'), 'Day 8. Streak extended.');
  assert.equal(extendedLine(3, 'weeks'), 'Week 3. Streak extended.');
});

test('the freeze note, and what to mark seen', () => {
  assert.equal(freezeNote([]), null);
  assert.equal(freezeNote(undefined), null);
  assert.equal(freezeNote([{ date: '2027-01-11', streak: 12 }]), 'A freeze kept your 12-day streak alive.');
  const two = [{ date: '2027-01-12', streak: 12 }, { date: '2027-01-11', streak: 12 }];
  assert.equal(freezeNote(two), '2 freezes kept your 12-day streak alive.');
  assert.equal(lastFreezeUseDate(two), '2027-01-12');
  assert.equal(lastFreezeUseDate([]), null);
});

test('reading the /end reply: the server decides, the app never counts', () => {
  const weekly = fs({ current: 3, unit: 'weeks', mode: 'WEEKLY' });
  assert.deepEqual(
    streakFromEndReply({ streak: 3, focusStreak: weekly, streakExtended: true }),
    { current: 3, unit: 'weeks', extended: true, focusStreak: weekly },
  );
  // Not extended unless the server says so.
  assert.equal(streakFromEndReply({ streak: 8, focusStreak: fs() })?.extended, false);
  // An older server: the number only, in days, never "extended".
  assert.deepEqual(streakFromEndReply({ streak: 4 }), { current: 4, unit: 'days', extended: false, focusStreak: null });
  // No answer (offline).
  assert.equal(streakFromEndReply(null), null);
  assert.equal(streakFromEndReply({}), null);
});

test('summary params', () => {
  assert.deepEqual(
    streakParams(streakFromEndReply({ streak: 8, focusStreak: fs(), streakExtended: true })),
    { streak: '8', streakUnit: 'days', streakExtended: '1' },
  );
  // Always set, so a previous session's values can't carry over in merged params.
  assert.deepEqual(streakParams(null), { streak: '', streakUnit: '', streakExtended: '' });
});

test('recognises a server streak', () => {
  assert.equal(isFocusStreak(fs()), true);
  assert.equal(isFocusStreak({ current: 1 }), false);
  assert.equal(isFocusStreak(null), false);
  assert.equal(isFocusStreak({ ...fs(), unit: 'months' }), false);
});
