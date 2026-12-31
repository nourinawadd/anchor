// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PlanBlock, StudyTask } from '../api/planner';
import { blocksByDay, blocksLeft, canStartBlock, dueWords, minutesOf, nextDeadline, openTasksLine } from './plan.ts';

const block = (id: string, dateStr: string, startMinute: number, status: PlanBlock['status'] = 'PLANNED') =>
  ({ id, dateStr, startMinute, status, durationMinutes: 45 }) as PlanBlock;
const task = (id: string, deadline: string, deadlineTime: string | null = null, status: StudyTask['status'] = 'OPEN') =>
  ({ id, deadline, deadlineTime, status }) as StudyTask;
const ids = (list: { id: string }[]) => list.map(x => x.id).join('');

test('what is left: planned and running blocks, soonest first', () => {
  const left = blocksLeft([
    block('c', '2026-12-30', 600), block('x', '2026-12-28', 500, 'DONE'), block('b', '2026-12-28', 1020),
    block('y', '2026-12-28', 700, 'SKIPPED'), block('a', '2026-12-28', 960, 'IN_PROGRESS'), block('z', '2026-12-27', 960, 'MISSED'),
  ]);
  assert.equal(ids(left), 'abc');
  assert.equal(minutesOf(left), 135);
  assert.equal(blocksLeft([]).length, 0);
});

test('Start shows on planned blocks of today or later', () => {
  assert.equal(canStartBlock(block('a', '2026-12-28', 960), '2026-12-28'), true);
  assert.equal(canStartBlock(block('a', '2026-12-29', 960), '2026-12-28'), true);
  assert.equal(canStartBlock(block('a', '2026-12-27', 960), '2026-12-28'), false);
  assert.equal(canStartBlock(block('a', '2026-12-28', 960, 'IN_PROGRESS'), '2026-12-28'), false);
});

test('blocks are grouped by day, in order', () => {
  const days = blocksByDay([block('c', '2027-01-02', 960), block('b', '2026-12-28', 1020), block('a', '2026-12-28', 960)]);
  assert.deepEqual(days.map(d => [d.day, ids(d.blocks)]), [['2026-12-28', 'ab'], ['2027-01-02', 'c']]);
});

test('the next deadline is the earliest open one from today on', () => {
  const list = [
    task('late', '2026-12-20'), task('done', '2026-12-28', null, 'DONE'),
    task('allday', '2026-12-31'), task('timed', '2026-12-31', '10:00'), task('far', '2027-01-09'),
  ];
  assert.equal(nextDeadline(list, '2026-12-28')?.id, 'timed');
  assert.equal(nextDeadline(list, '2027-01-10'), undefined);
});

test('how far away a deadline is', () => {
  assert.deepEqual([0, 1, 3].map(dueWords), ['Today', 'Tomorrow', 'In 3 days']);
});

test("the line under a course's name", () => {
  const day = (d: string) => `<${d}>`;
  const exam = { ...task('a', '2027-01-09'), kind: 'EXAM' } as StudyTask;
  const study = { ...task('b', '2027-01-02'), kind: 'STUDY' } as StudyTask;
  assert.equal(openTasksLine([], '2026-12-28', day), 'No open tasks');
  assert.equal(openTasksLine([exam], '2026-12-28', day), '1 open task, exam on <2027-01-09>');
  assert.equal(openTasksLine([exam, study], '2026-12-28', day), '2 open tasks, due on <2027-01-02>');
  assert.equal(openTasksLine([exam], '2027-01-10', day), '1 open task');
});
