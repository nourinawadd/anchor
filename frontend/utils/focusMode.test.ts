// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shieldsApps, parseFocusMode, strikeMessage, modeLabel, MODES,
  DEFAULT_FOCUS_MODE, pickableModes, hardAvailable, initialFocusMode, mediumStartIssue,
  tagNeededToStop, localStrike,
} from './focusMode.ts';

test('mode handling', () => {
  assert.equal(DEFAULT_FOCUS_MODE, 'EASY');
  assert.equal(shieldsApps('MEDIUM'), true);
  assert.equal(shieldsApps('HARD'), true);
  assert.equal(shieldsApps('EASY'), false);
  assert.equal(shieldsApps('STRICT'), false);
  assert.equal(shieldsApps(null), true);        // no mode: shield as before
  assert.equal(shieldsApps(undefined), true);
  assert.equal(parseFocusMode('STRICT'), 'STRICT');
  assert.equal(parseFocusMode('HARD'), 'HARD');
  assert.equal(parseFocusMode(''), null);
  assert.equal(parseFocusMode('strict'), null);
  assert.deepEqual(MODES.map(m => m.key), ['EASY', 'MEDIUM', 'STRICT', 'HARD']);
  assert.equal(modeLabel('STRICT'), 'Strict');
  assert.equal(modeLabel(null), '');
});

test('strike messages', () => {
  assert.match(strikeMessage('LEFT_APP'), /left Anchor/);
  assert.match(strikeMessage('ENDED_EARLY'), /ended a Strict session early/);
  assert.match(strikeMessage(null), /early/);
  assert.match(strikeMessage('TOO_MANY_ATTEMPTS'), /blocked app 3 times/);
});

test('Hard is offered only with the shield extensions, NFC and a tag', () => {
  assert.deepEqual(pickableModes(false).map(m => m.key), ['EASY', 'MEDIUM', 'STRICT']);
  assert.deepEqual(pickableModes(true).map(m => m.key), ['EASY', 'MEDIUM', 'STRICT', 'HARD']);
  const ok = { lockReady: true, nfc: true, tags: 1 };
  assert.equal(hardAvailable(ok), true);
  assert.equal(hardAvailable({ ...ok, lockReady: false }), false);   // Android, or an older build
  assert.equal(hardAvailable({ ...ok, nfc: false }), false);
  assert.equal(hardAvailable({ ...ok, tags: 0 }), false);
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
  assert.equal(initialFocusMode('HARD', true, true), 'HARD');
  assert.equal(initialFocusMode('HARD', true, false), 'MEDIUM');   // tag removed since
  assert.equal(initialFocusMode('HARD', false, false), 'EASY');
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

test('Stop needs the tag for Hard, and for sessions with no mode', () => {
  assert.equal(tagNeededToStop('HARD', true), true);
  assert.equal(tagNeededToStop('HARD', false), true);     // tag removed mid-session: no way around it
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
  assert.deepEqual(localStrike('HARD', 'ABANDONED', 'TOO_MANY_ATTEMPTS'), { reason: 'TOO_MANY_ATTEMPTS' });
  assert.equal(localStrike('HARD', 'ABANDONED', null), null);   // ended with the tag
});
