import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APPEARANCES, forcedLook, isNightLook, parseAppearance } from './appearance.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('nothing saved, or something unknown, follows the phone', () => {
  for (const saved of [null, undefined, '', 'night', 'auto']) assert.equal(parseAppearance(saved), 'auto');
});

test('every choice is read back as it was saved', () => {
  for (const { id } of APPEARANCES) assert.equal(parseAppearance(id), id);
});

test('Auto follows the phone', () => {
  assert.equal(isNightLook('auto', 'dark'), true);
  assert.equal(isNightLook('auto', 'light'), false);
  assert.equal(isNightLook('auto', null), false);
  assert.equal(forcedLook('auto'), null);
});

test('Light and Dark ignore the phone', () => {
  for (const scheme of ['light', 'dark', null]) {
    assert.equal(isNightLook('light', scheme), false);
    assert.equal(isNightLook('dark', scheme), true);
  }
  assert.equal(forcedLook('light'), 'light');
  assert.equal(forcedLook('dark'), 'dark');
});

// The Swift code is only compiled in an EAS build. iOS matches the app's Live
// Activity to the widget by this struct, so a difference would hide the card.
test('the app and the widget have the same Live Activity attributes', () => {
  const struct = (path: string) => read(path).match(/struct AnchorSessionAttributes[\s\S]*?\n}\n/)?.[0];
  const app = struct('modules/anchor-live-activity/ios/AnchorLiveActivityModule.swift');
  assert.ok(app?.includes('var appearance: String?'));
  assert.equal(struct('targets/widget/Attributes.swift'), app);
});
