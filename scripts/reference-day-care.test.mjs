import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayCareProgress } from './build-mega-guide.mjs';

// Version fixtures are independent of the currently installed game cache.
const levels = [[60, 'slots'], [800, 'eggs'], [2500, 'support'], [6000, 'slots'], [13000, 'eggs'], [25000, 'slots'], [44000, 'eggs']];
const current = { LEVELS: levels, POINTS: { xp: 1, berry: 4, egg: 250, past: 500 }, CANDY_MIN: 5, SLOTS: 4, INCUBATOR: 4, SUPPORT: 2 };

test('0.6.351 keeps the shop branch without adding levels to its JSON', () => {
  const previous = { SLOT_SHOP: [50000, 500000, 2500000].map(price => ({ price })) };
  assert.deepEqual(dayCareProgress('ab134b0fa7', previous), {});
});

for (const [version, build] of [['0.6.401', 'facbf5cb7b'], ['0.6.41', '8d943327fc']]) {
  test(version + ' opens three kinds of slots on the same cumulative point scale', () => {
    const { dayCare } = dayCareProgress(build, current);
    assert.deepEqual(dayCare.points, current.POINTS);
    assert.equal(dayCare.xpMinutes, 5);
    assert.deepEqual(['slots', 'eggs', 'support'].flatMap(kind => dayCare[kind].map(row => [row.level, row.points, kind]))
      .sort(([a], [b]) => a - b), levels.map(([points, kind], i) => [i + 2, points, kind]));
  });

  test(version + ' missing or mixed slot rules must not produce a free slot', () => {
    for (const change of [{ LEVELS: levels.slice(1) }, { SLOT_SHOP: [{ price: 50000 }] }]) {
      assert.throws(() => dayCareProgress(build, { ...current, ...change }), /slot progression/);
    }
  });
}
