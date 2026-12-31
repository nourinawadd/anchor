// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockHour, clockOfMinutes, clockRange, clockText, clockTime, setUses24Hour } from './clock.ts';

test('a phone set to 24-hour time', () => {
  setUses24Hour(true);
  assert.equal(clockText('16:30'), '16:30');
  assert.equal(clockText('9:05'), '09:05');
  assert.equal(clockRange('16:00', '16:45'), '16:00–16:45');
  assert.equal(clockOfMinutes(0), '00:00');
  assert.equal(clockTime(new Date(2026, 11, 31, 18, 5)), '18:05');
  assert.equal(clockHour(9), '09:00');
});

test('a phone set to 12-hour time', () => {
  setUses24Hour(false);
  assert.equal(clockText('16:30'), '4:30 PM');
  assert.equal(clockText('00:05'), '12:05 AM');
  assert.equal(clockText('12:00'), '12:00 PM');
  assert.equal(clockRange('16:00', '16:45'), '4:00–4:45 PM');
  assert.equal(clockRange('11:30', '12:15'), '11:30 AM–12:15 PM');
  assert.equal(clockOfMinutes(24 * 60), '12:00 AM');
  assert.equal(clockTime(new Date(2026, 11, 31, 18, 5).getTime()), '6:05 PM');
  assert.equal(clockHour(0), '12 AM');
  assert.equal(clockHour(17), '5 PM');
});

test('something that is not a time stays as it is', () => {
  assert.equal(clockText(''), '');
  assert.equal(clockText('soon'), 'soon');
});
