// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANCHOR_LINKS, anchorLink, asAnchorLink } from './deepLink.ts';

test('accepts the links of the Live Activity and the widgets', () => {
  for (const link of ANCHOR_LINKS) {
    assert.equal(anchorLink(`anchor://${link}`), link);
    assert.equal(anchorLink(`anchor://${link}/`), link);
  }
});

test('rejects anything carrying data or pointing elsewhere', () => {
  for (const url of [
    'anchor://session?id=665f',
    'anchor://session#end',
    'anchor://session/end',
    'anchor://sessions',
    'anchor://start?minutes=600',
    'anchor://next/665f',
    'anchor://other',
    'anchor://',
    'ANCHOR://session',
    'https://session',
    'evil://session',
    ' anchor://session',
    '',
  ]) {
    assert.equal(anchorLink(url), null, url);
  }
});

test('rejects missing values', () => {
  assert.equal(anchorLink(null), null);
  assert.equal(anchorLink(undefined), null);
});

test('the word from the Start button is one of the links', () => {
  assert.equal(asAnchorLink('start'), 'start');
  assert.equal(asAnchorLink('anchor://start'), null);
  assert.equal(asAnchorLink(''), null);
  assert.equal(asAnchorLink(null), null);
});
