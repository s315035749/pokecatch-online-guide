import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createEngine } from '../../sim/core/engine.mjs';
import { buildSupremeGeodeBands } from './build-mega-guide.mjs';
import { verifyReferenceBuild } from './reference-build.mjs';

const bands = (ITEMS, BANDS = [1], FLOORS = 9) => buildSupremeGeodeBands({ FLOORS, LOOT: { BANDS, ITEMS } });

test('guard eligibility, fallback and zeros are applied to numerator and denominator separately', () => {
  const rows = bands([
    { id: 'geode4', guard: true, w: [1, 2], g: [0, 3] },
    { id: 'wall-only', w: [3, 5], g: [499, 499] },
    { id: 'shared', guard: true, w: [2, 1] },
    { id: 'different', guard: true, w: [4, 12], g: [5, 0] }
  ], [1, 7]);
  assert.deepEqual(rows, [
    { band: '1–6F', wallWeight: 1, wallTotal: 10, wallPct: 10, guardWeight: 0, guardTotal: 7, guardPct: 0 },
    { band: '7–9F', wallWeight: 2, wallTotal: 20, wallPct: 10, guardWeight: 3, guardTotal: 4, guardPct: 75 }
  ]);
});

test('a missing guard vector uses wall weights, a missing position in an existing vector does not', () => {
  const [, row] = bands([
    { id: 'geode4', guard: true, w: [0, .4] },
    { id: 'short', guard: true, w: [2, 4], g: [1] },
    { id: 'pool', guard: true, w: [1, .6] }
  ], [1, 5], 13);
  assert.deepEqual(row, { band: '5–13F', wallWeight: .4, wallTotal: 5, wallPct: 8, guardWeight: .4, guardTotal: 1, guardPct: 40 });
});

test('only positive entries participate, including when a guard pool is empty', () => {
  const [row] = bands([{ id: 'geode4', w: [2] }, { id: 'other', guard: true, w: [-1], g: [0] }]);
  assert.deepEqual(row, { band: '1–9F', wallWeight: 2, wallTotal: 2, wallPct: 100, guardWeight: 0, guardTotal: 0, guardPct: 0 });
});

// Explicit isolated inputs only. Expected pairs come from the original full-pool selector.
const cacheDir = process.env.MEGA_TEST_CACHE;
test('0.6.401 has eight distinct intervals and sixteen independently denominated direct rolls',
  { skip: !cacheDir && 'Set MEGA_TEST_CACHE to the isolated facbf5cb7b cache' }, async () => {
    const manifest = JSON.parse(readFileSync(resolve(cacheDir, 'manifest.json'), 'utf8'));
    const ref = verifyReferenceBuild(readFileSync(resolve(cacheDir, 'app.js')), { ...manifest, version: '0.6.401' });
    assert.equal(ref.build, 'facbf5cb7b');
    const { g } = await createEngine({ autoUpdate: false, cacheDir });
    const rows = buildSupremeGeodeBands(g.CONFIG.UNDERGROUND);
    const expected = [
      [1, 24, 0, 866.8, 0, 0, 46.8, 0],
      [25, 49, 0, 840.25, 0, 0, 55.25, 0],
      [50, 74, 0, 815.55, 0, 0, 65.55, 0],
      [75, 99, 0, 791.5, 0, 0, 62, 0],
      [100, 149, 0, 758.9, 0, 0, 85.9, 0],
      [150, 199, .1, 725.6, .014, .13, 88.6, .147],
      [200, 249, .3, 725.8, .041, .38, 88.8, .428],
      [250, 1000, .45, 725.95, .062, .57, 88.99, .641]
    ];
    assert.equal(rows.length, expected.length);
    for (const [i, [first, last, wallWeight, wallTotal, wallPct, guardWeight, guardTotal, guardPct]] of expected.entries()) {
      assert.equal(g.Underground.bandOf(first), i);
      assert.equal(g.Underground.bandOf(last), i);
      assert.deepEqual(rows[i], { band: `${first}–${last}F`, wallWeight, wallTotal, wallPct, guardWeight, guardTotal, guardPct });
    }
  });
