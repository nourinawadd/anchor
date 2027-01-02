// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PlanBlock, StudyTask } from '../api/planner';
import type { FocusStreak } from './streak';
import { buildWidgetData, nextBlock } from './widgetData.ts';

const NOW = new Date(2026, 11, 28, 16, 20);   // Mon 28 Dec 2026, 16:20
const at  = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);

const block = (id: string, dateStr: string, startMinute: number, status: PlanBlock['status'] = 'PLANNED', taskTitle: string | null = id) =>
  ({ id, dateStr, startMinute, durationMinutes: 45, status, taskTitle }) as PlanBlock;
const task = (title: string, deadline: string, deadlineTime: string | null = null, status: StudyTask['status'] = 'OPEN') =>
  ({ id: title, title, deadline, deadlineTime, status }) as StudyTask;
const streak = (more: Partial<FocusStreak> = {}): FocusStreak => ({
  current: 16, unit: 'days', mode: 'DAILY', weeklyTarget: 5, longest: 20, freezes: 1, freezeUsesUnseen: [], pendingChange: null, ...more,
});

const hm = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
const build = (more: Partial<Parameters<typeof buildWidgetData>[0]> = {}) => buildWidgetData({
  now: NOW, goal: 120, createdAt: undefined, sessions: [], streak: null, streakDay: null,
  blocks: [], deadlines: [], events: [], running: null,
  write: { range: (a, b) => `${hm(a)}-${hm(b)}`, deadline: t => `${t.deadline} ${t.deadlineTime ?? ''}`.trim() }, ...more,
});

test('focus minutes by day: completed sessions of the last days only', () => {
  const s = (dateStr: string, duration: number, completed = true) => ({ dateStr, duration, completed });
  const d = build({ sessions: [
    s('2026-12-28', 25), s('2026-12-28', 47.4), s('2026-12-28', 60, false), s('2026-12-22', 120), s('2026-12-01', 90),
  ] });
  assert.deepEqual(d.minutes, { '2026-12-28': 72, '2026-12-22': 120 });
  assert.equal(d.goal, 120);
  assert.equal(build({ goal: 0 }).goal, 1);   // never a goal of nothing
});

test('the plan: planned and running blocks from today on, in order, with events between them', () => {
  const d = build({
    blocks: [
      block('late', '2026-12-29', 600), block('ielts', '2026-12-28', 960), block('done', '2026-12-28', 500, 'DONE'),
      block('now', '2026-12-28', 900, 'IN_PROGRESS', null), block('old', '2026-12-27', 960), block('far', '2027-03-01', 960),
    ],
    events: [{ title: 'Lab meeting', startDate: at(28, 15, 30), endDate: at(28, 19) }],
  });
  assert.deepEqual(d.items.map(i => i.title), ['Study', 'Lab meeting', 'ielts', 'late']);
  const ielts = d.items[2];
  assert.deepEqual([ielts.plan, ielts.day, ielts.time, ielts.canStart], [true, '2026-12-28', '16:00-16:45', true]);
  assert.equal(ielts.startMs, at(28, 16).getTime());
  assert.equal(ielts.endMs, at(28, 16, 45).getTime());
  assert.equal(d.items[0].canStart, false);   // already running
  assert.equal(d.items[1].plan, false);
});

test('events: all day, and over midnight on both days', () => {
  const d = build({ events: [
    { title: 'Holiday', startDate: at(29, 0), endDate: at(29, 23, 59), allDay: true },
    { title: 'Trip', startDate: at(28, 22), endDate: at(29, 2) },
    { title: 'Gone', startDate: at(27, 10), endDate: at(27, 11) },
    { title: 'Too far', startDate: at(31, 10), endDate: at(31, 11) },
  ] });
  assert.deepEqual(d.items.map(i => [i.title, i.day, i.time]), [
    ['Trip', '2026-12-28', '22:00-2:00'], ['Holiday', '2026-12-29', 'All day'], ['Trip', '2026-12-29', '22:00-2:00'],
  ]);
  assert.equal(d.items[0].endMs, at(29, 0).getTime());
  assert.equal(d.items[2].startMs, at(29, 0).getTime());
});

test('deadlines: open ones from today on, the next one first', () => {
  const d = build({ deadlines: [
    task('far', '2027-01-09'), task('past', '2026-12-20'), task('day', '2026-12-31'), task('quiz', '2026-12-31', '10:00'),
    task('done', '2026-12-28', null, 'DONE'),
  ] });
  assert.deepEqual(d.deadlines.map(t => t.title), ['quiz', 'day', 'far']);
  assert.deepEqual(d.deadlines[0], { title: 'quiz', day: '2026-12-31', line: '2026-12-31 10:00' });
});

test('the streak counts today only when the server said so today', () => {
  assert.equal(build().streak, null);
  const today = build({ streak: streak({ todayIsFocusDay: true }), streakDay: '2026-12-28' }).streak!;
  assert.deepEqual([today.count, today.weekly, today.freezes, today.asOf, today.countedOn], [16, false, 1, '2026-12-28', '2026-12-28']);
  assert.equal(build({ streak: streak({ todayIsFocusDay: false }), streakDay: '2026-12-28' }).streak!.countedOn, null);
  // The one kept on the phone: nobody knows which day it was about.
  const kept = build({ streak: streak({ todayIsFocusDay: true }), streakDay: null }).streak!;
  assert.deepEqual([kept.asOf, kept.countedOn], [null, null]);
});

test('a weekly streak brings its week', () => {
  const s = build({
    streak: streak({ current: 5, unit: 'weeks', mode: 'WEEKLY', week: { start: '2026-12-26', end: '2027-01-01', focusDays: 2, target: 4, daysLeft: 4 } }),
    streakDay: '2026-12-28',
  }).streak!;
  assert.deepEqual([s.weekly, s.weekEnd, s.weekDays, s.weekTarget], [true, '2027-01-01', 2, 4]);
});

test('the running session, as the Live Activity has it', () => {
  const d = build({ running: { sessionName: 'IELTS writing', phase: 'break', endDateMs: 1000.4, paused: false, remainingSecs: 90.2, endsSession: false } });
  assert.deepEqual(d.session, { name: 'IELTS writing', onBreak: true, endMs: 1000, paused: false, leftSecs: 90, endsSession: false });
  assert.equal(build().session, null);
});

test('Start on Up next: the first planned block of today that is not over', () => {
  const blocks = [
    block('evening', '2026-12-28', 1080), block('over', '2026-12-28', 900), block('running', '2026-12-28', 950, 'IN_PROGRESS'),
    block('ielts', '2026-12-28', 960), block('tomorrow', '2026-12-29', 540),
  ];
  assert.equal(nextBlock(blocks, NOW)?.id, 'ielts');            // it started at 16:00 and ends at 16:45
  assert.equal(nextBlock(blocks, at(28, 17))?.id, 'evening');
  assert.equal(nextBlock(blocks, at(28, 23)), undefined);
  assert.equal(nextBlock([], NOW), undefined);
});
