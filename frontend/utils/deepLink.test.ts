// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpenSessionUrl, OPEN_SESSION_URL } from './deepLink.ts';

test('accepts the Live Activity open-session link', () => {
  assert.equal(isOpenSessionUrl(OPEN_SESSION_URL), true);
  assert.equal(isOpenSessionUrl('anchor://session/'), true);
});

test('rejects anything carrying data or pointing elsewhere', () => {
  for (const url of [
    'anchor://session?id=665f',
    'anchor://session#end',
    'anchor://session/end',
    'anchor://sessions',
    'anchor://other',
    'anchor://',
    'ANCHOR://session',
    'https://session',
    'evil://session',
    ' anchor://session',
    '',
  ]) {
    assert.equal(isOpenSessionUrl(url), false, url);
  }
});

test('rejects missing values', () => {
  assert.equal(isOpenSessionUrl(null), false);
  assert.equal(isOpenSessionUrl(undefined), false);
});
