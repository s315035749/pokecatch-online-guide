import test from 'node:test';
import assert from 'node:assert/strict';
import {nextScreens, screenKey, themeKeys} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';

const first = themeKeys.slice(0, 4);
test('screen keys ignore bay order and do not split indices 10 and 11', () => {
  const screen = ['meteor', 'hideout', 'volcanic', 'flooded'];
  assert.equal(screenKey(screen), '0,1,10,11');
  assert.equal(screenKey(screen.reverse()), '0,1,10,11');
  assert.throws(() => screenKey(['unknown']), /UNKNOWN/);
  assert.throws(() => screenKey(['dark','dark']), /CONFLICTING/);
  assert.throws(() => nextScreens(first,['meteor']), /UNAVAILABLE/);
});

test('all 495 initial screens have 70 disjoint and equiprobable second screens', () => {
  const openings = new Set();
  for (const b of nextScreens(first)) {
    for (const c of nextScreens(b)) openings.add(screenKey(c));
  }
  assert.equal(openings.size, 495);
  for (const key of openings) {
    const a = key.split(',').map(i => themeKeys[i]);
    const next = nextScreens(a);
    assert.equal(next.length, 70);
    assert.equal(new Set(next.map(screenKey)).size, 70);
    assert.ok(next.every(b => new Set([...a, ...b]).size === 8));
    assert.ok(next.every(b => nextScreens(b).length === 70));
  }
});

test('ordered game draws give 24 arrangements per second screen, 4900 complete paths', () => {
  const counts = new Map();
  function reserve(next) {
    if (next.length === 4) {
      const key = screenKey(next);
      counts.set(key, (counts.get(key) || 0) + 1);
      return;
    }
    for (const k of themeKeys) if (!first.includes(k) && !next.includes(k)) reserve([...next,k]);
  }
  reserve([]);
  assert.equal(counts.size, 70);
  const paths = new Set();
  for (const b of nextScreens(first)) {
    assert.equal(counts.get(screenKey(b)), 24);
    for (const c of nextScreens(b)) paths.add(screenKey(b) + '/' + screenKey(c));
  }
  assert.equal(paths.size, 4900);
});

test('idle bays keep their current cave and fewer bays use the actual draw pool', () => {
  const partial = nextScreens(first, first.slice(0, 2));
  assert.equal(partial.length, 28);
  for (const screen of partial) {
    assert.ok(first.slice(2).every(k => screen.includes(k)));
    assert.ok(first.slice(0,2).every(k => !screen.includes(k)));
  }
  assert.deepEqual(nextScreens(first, []), [first]);
  assert.deepEqual([1,2,3,4].map(n => nextScreens(first.slice(0,n)).length), [11,45,84,70]);
});
