// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shieldsApps, parseFocusMode, strikeMessage, modeLabel, MODES,
  DEFAULT_FOCUS_MODE, PICKABLE_MODES, initialFocusMode, mediumStartIssue,
  tagNeededToStop, localStrike,
} from './focusMode.ts';

test('mode handling', () => {
  assert.equal(DEFAULT_FOCUS_MODE, 'EASY');
  assert.equal(shieldsApps('MEDIUM'), true);
  assert.equal(shieldsApps('EASY'), false);
  assert.equal(shieldsApps('STRICT'), false);
  assert.equal(shieldsApps(null), true);        // no mode: shield as before
  assert.equal(shieldsApps(undefined), true);
  assert.equal(parseFocusMode('STRICT'), 'STRICT');
  assert.equal(parseFocusMode('HARD'), null);
  assert.equal(parseFocusMode(''), null);
  assert.equal(parseFocusMode('strict'), null);
  assert.deepEqual(MODES.map(m => [m.key, m.available]), [
    ['EASY', true], ['MEDIUM', true], ['STRICT', true], ['HARD', false],
  ]);
  assert.equal(modeLabel('STRICT'), 'Strict');
  assert.equal(modeLabel(null), '');
});

test('strike messages', () => {
  assert.match(strikeMessage('LEFT_APP'), /left Anchor/);
  assert.match(strikeMessage('ENDED_EARLY'), /ended a Strict session early/);
  assert.match(strikeMessage(null), /early/);
});

test('New Session never offers Hard', () => {
  assert.deepEqual(PICKABLE_MODES.map(m => m.key), ['EASY', 'MEDIUM', 'STRICT']);
});

test('first-time mode: Medium with blocked apps set up, else Easy', () => {
  assert.equal(initialFocusMode(null, true), 'MEDIUM');
  assert.equal(initialFocusMode(null, false), 'EASY');
  assert.equal(initialFocusMode('garbage', false), 'EASY');
});

test('the last mode picked wins over the first-time rule', () => {
  assert.equal(initialFocusMode('STRICT', true), 'STRICT');
  assert.equal(initialFocusMode('EASY', true), 'EASY');
  assert.equal(initialFocusMode('MEDIUM', false), 'MEDIUM');
  assert.equal(initialFocusMode('HARD', true), 'MEDIUM');   // not a pickable mode
});

test('Medium needs Screen Time access and at least one blocked app', () => {
  const ok = { supported: true, status: 'approved', blockedCount: 2 };
  assert.equal(mediumStartIssue(ok), null);
  assert.equal(mediumStartIssue({ ...ok, status: 'notDetermined' }), 'NO_ACCESS');
  assert.equal(mediumStartIssue({ ...ok, status: 'denied' }), 'NO_ACCESS');
  assert.equal(mediumStartIssue({ ...ok, status: 'denied', blockedCount: 0 }), 'NO_ACCESS');  // access first
  assert.equal(mediumStartIssue({ ...ok, blockedCount: 0 }), 'NO_APPS');
});

test('Medium is never held back where Screen Time does not exist', () => {
  assert.equal(mediumStartIssue({ supported: false, status: 'unsupported', blockedCount: 0 }), null);
});

test('Stop needs the tag only for sessions with no mode', () => {
  for (const m of ['EASY', 'MEDIUM', 'STRICT'] as const) {
    assert.equal(tagNeededToStop(m, true), false, m);
    assert.equal(tagNeededToStop(m, false), false, m);
  }
  assert.equal(tagNeededToStop(null, true), true);        // before Focus Modes: as before
  assert.equal(tagNeededToStop(undefined, true), true);
  assert.equal(tagNeededToStop(null, false), false);      // no tag registered
});

test('offline strike follows the server rule', () => {
  assert.deepEqual(localStrike('STRICT', 'ABANDONED', 'LEFT_APP'), { reason: 'LEFT_APP' });
  assert.deepEqual(localStrike('STRICT', 'ABANDONED', null), { reason: 'ENDED_EARLY' });
  assert.equal(localStrike('STRICT', 'COMPLETED', null), null);
  assert.equal(localStrike('MEDIUM', 'ABANDONED', 'ENDED_EARLY'), null);
  assert.equal(localStrike('EASY', 'ABANDONED', null), null);
  assert.equal(localStrike(null, 'ABANDONED', null), null);
});
