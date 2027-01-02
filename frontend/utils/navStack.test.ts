import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEEP, mountedEntries, swipeGoesBack, type Entry } from './navStack.ts';

const e = (id: number, screen = `S${id}`): Entry => ({ id, screen, params: {} });
const ids = (list: Entry[]) => list.map(x => x.id).sort((a, b) => a - b);

test('keeps the near history, the tabs and what is on screen, each once', () => {
  const stack = Array.from({ length: KEEP + 3 }, (_, i) => e(i + 1));
  const top = stack[stack.length - 1];
  const got = mountedEntries({ stack, shown: [top, e(50)], moving: true, preview: false }, [e(1), e(40)]);
  assert.deepEqual(ids(got), [1, 4, 5, 6, 7, 8, 40, 50]);
});

test('the history wins over an older copy of the same screen', () => {
  const now = { ...e(1), params: { planSaved: '2' } };
  const [got] = mountedEntries({ stack: [now], shown: [e(1)], moving: false, preview: false }, [e(1)]);
  assert.equal(got, now);
});

test('a back swipe goes through when far or fast enough', () => {
  assert.equal(swipeGoesBack(0.5, 0), true);
  assert.equal(swipeGoesBack(0.2, 0), false);
  assert.equal(swipeGoesBack(0.15, 2), true);    // a flick
  assert.equal(swipeGoesBack(0.7, -1), false);   // flicked back
});
