// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  initialSessionType, recallParam, recallTitle, newAnswerId, accuracyText, isRecallStats,
} from './recall.ts';

test('session type: Study the first time, then the last choice; a plan is always Study', () => {
  assert.equal(initialSessionType(null, false), 'STUDY');
  assert.equal(initialSessionType('junk', false), 'STUDY');
  assert.equal(initialSessionType('OTHER', false), 'OTHER');
  assert.equal(initialSessionType('OTHER', true), 'STUDY');
});

test('the note is offered only for a session the server stored as completed Study', () => {
  const s = { id: 'a1', status: 'COMPLETED', sessionType: 'STUDY', strike: false };
  assert.deepEqual(recallParam(s), { recallSessionId: 'a1' });
  for (const bad of [
    { ...s, status: 'ABANDONED' }, { ...s, sessionType: 'OTHER' }, { ...s, sessionType: null },
    { ...s, strike: true }, { status: 'COMPLETED' }, null, undefined,
  ]) assert.deepEqual(recallParam(bad), { recallSessionId: '' });
});

test('recall title: yesterday, weekday, then a date', () => {
  assert.equal(recallTitle('2026-12-29', '2026-12-29'), 'Quick recall from today');
  assert.equal(recallTitle('2026-12-28', '2026-12-29'), 'Quick recall from yesterday');
  assert.equal(recallTitle('2026-12-22', '2026-12-28'), 'Quick recall from Tuesday');
  assert.equal(recallTitle('2026-12-22', '2026-12-29'), 'Quick recall from 22 Dec');
  assert.equal(recallTitle('2026-12-31', '2027-01-01'), 'Quick recall from yesterday');
  assert.equal(recallTitle('bad', '2026-12-29'), 'Quick recall');
});

test('answer ids are unique and in the format the server accepts', () => {
  const ids = Array.from({ length: 200 }, newAnswerId);
  assert.equal(new Set(ids).size, 200);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{8,64}$/);
});

test('accuracy text and stats shape', () => {
  assert.equal(accuracyText(null), '—');
  assert.equal(accuracyText(0), '0%');
  assert.equal(isRecallStats({ created: 0, remembered: 0, accuracyByWeek: [] }), true);
  assert.equal(isRecallStats({ message: 'Not found' }), false);
  assert.equal(isRecallStats(null), false);
});
