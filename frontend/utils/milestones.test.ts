// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseMilestones, allMilestones, progressText, progressRatio, earnedFromEndReply,
  milestonesParam, milestoneLines, focusTotalText, mergeEarned, progressShort, newestEarned, nextMilestone, PHONE_MILESTONES,
  phoneMilestones, newPhoneMilestones,
} from './milestones.ts';

const SERVER_KEYS = [
  'FIRST_DROP', 'HANDS_ON', 'DEEP_DIVE', 'UNBROKEN_CHAIN', 'STEADY_WEEK', 'MOORED',
  'BACK_IN_THE_WATER', 'TEN_FATHOMS', 'HUNDRED_FATHOMS', 'SHARP_MEMORY',
];
const serverReply = {
  milestones: SERVER_KEYS.map((key, i) => ({
    key, title: key, requirement: `req ${key}`,
    earned: i === 0, earnedAt: i === 0 ? '2026-12-20T10:00:00.000Z' : null, fromHistory: false,
    progress: i === 0 ? null : { current: 0, target: 10, unit: 'hours' },
  })),
};

test('all 12 milestones, the phone ones before Sharp Memory, locked with no progress', () => {
  const list = allMilestones(parseMilestones(serverReply));
  assert.equal(list.length, 12);
  assert.deepEqual(list.map(m => m.key).slice(8), ['HUNDRED_FATHOMS', 'HOLDING_THE_LINE', 'IRON_GRIP', 'SHARP_MEMORY']);
  for (const p of PHONE_MILESTONES) {
    const m = list.find(x => x.key === p.key)!;
    assert.equal(m.earned, false);
    assert.equal(m.progress, null);
  }
  assert.equal(list.find(m => m.key === 'IRON_GRIP')!.requirement, 'Resist 250 temptations');
});

test('a server without Sharp Memory, or one already listing a phone milestone', () => {
  const noSharp = { milestones: serverReply.milestones.filter(m => m.key !== 'SHARP_MEMORY') };
  assert.deepEqual(allMilestones(parseMilestones(noSharp)).map(m => m.key).slice(-2), ['HOLDING_THE_LINE', 'IRON_GRIP']);
  const dup = { milestones: [...serverReply.milestones, { key: 'IRON_GRIP', title: 'X', earned: true }] };
  const list = allMilestones(parseMilestones(dup));
  assert.equal(list.filter(m => m.key === 'IRON_GRIP').length, 1);
  assert.equal(list.find(m => m.key === 'IRON_GRIP')!.earned, false);
});

test('parseMilestones drops bad entries and never keeps progress on an earned one', () => {
  assert.deepEqual(parseMilestones(null), []);
  assert.deepEqual(parseMilestones({ milestones: 'x' }), []);
  const list = parseMilestones({ milestones: [
    null, { title: 'no key' },
    { key: 'A', title: 'A', earned: true, earnedAt: '2026-12-01', progress: { current: 1, target: 1, unit: 'sessions' } },
    { key: 'B', title: 'B', earned: false, progress: { current: 1, target: 0, unit: 'x' } },
  ] });
  assert.deepEqual(list.map(m => [m.key, m.progress]), [['A', null], ['B', null]]);
  assert.equal(list[0].earnedAt, '2026-12-01');
});

test('progress text and ratio', () => {
  assert.equal(progressText({ current: 6.5, target: 10, unit: 'hours' }), '6.5 of 10 hours');
  assert.equal(progressText({ current: 0, target: 1, unit: 'sessions' }), '0 of 1 session');
  assert.equal(progressText({ current: 0, target: 1, unit: 'weeks' }), '0 of 1 week');
  assert.equal(progressRatio({ current: 6.5, target: 10, unit: 'hours' }), 0.65);
  assert.equal(progressRatio({ current: 12, target: 10, unit: 'hours' }), 1);
});

test('summary lines: one per newly earned milestone, never carried over', () => {
  const earned = earnedFromEndReply({ milestonesEarned: [
    { key: 'DEEP_DIVE', title: 'Deep Dive', earnedAt: 'x' }, { key: 1 }, { key: 'FIRST_DROP', title: 'First Drop' },
  ] });
  assert.deepEqual(earned, [{ key: 'DEEP_DIVE', title: 'Deep Dive' }, { key: 'FIRST_DROP', title: 'First Drop' }]);
  assert.deepEqual(milestoneLines(milestonesParam(earned).milestonesEarned), [
    { key: 'DEEP_DIVE', text: 'Milestone: Deep Dive' }, { key: 'FIRST_DROP', text: 'Milestone: First Drop' },
  ]);
  // An older server, or nothing earned: the param is still set, to ''.
  assert.deepEqual(earnedFromEndReply({}), []);
  assert.deepEqual(earnedFromEndReply(null), []);
  assert.deepEqual(milestonesParam([]), { milestonesEarned: '' });
  assert.deepEqual(milestoneLines(''), []);
  assert.deepEqual(milestoneLines(undefined), []);
  assert.deepEqual(milestoneLines('{bad'), []);
});

test('milestones from several sessions ended at launch: in order, each once', () => {
  const a = [{ key: 'FIRST_DROP', title: 'First Drop' }];
  const b = [{ key: 'DEEP_DIVE', title: 'Deep Dive' }, { key: 'FIRST_DROP', title: 'First Drop' }];
  assert.deepEqual(mergeEarned(a, b).map(m => m.key), ['FIRST_DROP', 'DEEP_DIVE']);
  assert.deepEqual(mergeEarned(), []);
  assert.deepEqual(mergeEarned([], []), []);
});

test('phone milestones: progress, earned once, and locked where temptations are not counted', () => {
  assert.deepEqual(phoneMilestones(null), PHONE_MILESTONES);
  const [line, grip] = phoneMilestones({ lifetime: 60, earned: { HOLDING_THE_LINE: '2027-01-03T10:00:00.000Z' } });
  assert.deepEqual([line.earned, line.earnedAt, line.progress], [true, '2027-01-03T10:00:00.000Z', null]);
  assert.deepEqual([grip.earned, grip.progress], [false, { current: 60, target: 250, unit: 'temptations' }]);
  assert.deepEqual(allMilestones(parseMilestones(serverReply), [line, grip]).filter(m => m.earned).map(m => m.key), ['FIRST_DROP', 'HOLDING_THE_LINE']);

  assert.deepEqual(newPhoneMilestones(49, {}), []);
  assert.deepEqual(newPhoneMilestones(50, {}), [{ key: 'HOLDING_THE_LINE', title: 'Holding the Line' }]);
  assert.deepEqual(newPhoneMilestones(250, { HOLDING_THE_LINE: 'x' }).map(m => m.key), ['IRON_GRIP']);
  assert.deepEqual(newPhoneMilestones(999, { HOLDING_THE_LINE: 'x', IRON_GRIP: 'x' }), []);
});

test('lifetime focus text', () => {
  assert.equal(focusTotalText(0), '0 min');
  assert.equal(focusTotalText(45 * 60 + 59), '45 min');
  assert.equal(focusTotalText(3600), '1 h');
  assert.equal(focusTotalText(10 * 3600 - 1), '9.9 h');   // never rounds up to 10
  assert.equal(focusTotalText(12.5 * 3600), '12.5 h');
});

test('progress under a badge names only hours and minutes', () => {
  assert.equal(progressShort({ current: 84, target: 100, unit: 'hours' }), '84 of 100 h');
  assert.equal(progressShort({ current: 45, target: 90, unit: 'minutes' }), '45 of 90 min');
  assert.equal(progressShort({ current: 16, target: 30, unit: 'days' }), '16 of 30');
});

const ms = (key: string, over: object) => ({
  key, title: key, requirement: '', earned: false, earnedAt: null, fromHistory: false, progress: null, ...over,
});

test('the Profile shows the newest earned milestones, undated ones last', () => {
  const list = [
    ms('A', { earned: true, earnedAt: '2026-10-02T10:00:00Z' }),
    ms('B', { earned: true }),
    ms('C', { progress: { current: 1, target: 2, unit: 'days' } }),
    ms('D', { earned: true, earnedAt: '2026-12-28T10:00:00Z' }),
    ms('E', { earned: true, earnedAt: '2026-10-02T10:00:00Z' }),
  ];
  assert.deepEqual(newestEarned(list).map(m => m.key), ['D', 'A', 'E', 'B']);
  assert.deepEqual(newestEarned(list, 2).map(m => m.key), ['D', 'A']);
});

test('the next milestone is the locked one furthest along', () => {
  const p = (current: number, target: number) => ({ progress: { current, target, unit: 'days' } });
  assert.equal(nextMilestone([ms('A', p(6, 10)), ms('B', p(84, 100)), ms('C', p(9, 25))])?.key, 'B');
  assert.equal(nextMilestone([ms('A', p(0, 1)), ms('B', p(0, 7))])?.key, 'A');
  assert.equal(nextMilestone([ms('A', { earned: true }), ms('B', {})]), null);
});
