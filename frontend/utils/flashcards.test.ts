// Run with: npm test (node --test, native TypeScript type stripping; Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countRight, missedCards, resultOrder, type Mark } from './flashcards.ts';

const marks: Mark[] = ['right', 'skipped', 'wrong', 'right', 'wrong'];

test('only cards marked right count', () => {
  assert.equal(countRight(marks), 2);
  assert.equal(countRight(['skipped', 'skipped']), 0);
  assert.equal(countRight([null, 'right']), 1);
});

test('wrong and skipped cards are practised, and only those of the round', () => {
  assert.deepEqual(missedCards([0, 1, 2, 3, 4], marks), [1, 2, 4]);
  // A practice round over cards 1, 2 and 4, where 2 is right this time.
  assert.deepEqual(missedCards([1, 2, 4], [null, 'wrong', 'right', null, 'skipped']), [1, 4]);
  assert.deepEqual(missedCards([0, 1], ['right', 'right']), []);
});

test('results list wrong, then skipped, then right, each in card order', () => {
  assert.deepEqual(resultOrder(marks), [2, 4, 1, 0, 3]);
});
