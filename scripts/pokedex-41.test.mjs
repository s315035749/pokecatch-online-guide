// These examples also run on a clean site checkout without the original app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { marketSnapshot, tradeInfoFor } from './reference-special.mjs';

const dex = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/pokedex-full.json', import.meta.url)));
const current = dex.dexRules?.build === '8d943327fc';
const byId = new Map(dex.list.map(p => [p.id, p]));
const sizes = [
  [48701, 6.9, 650], [49201, 0.4, 5.2], [64101, 1.4, 63], [64201, 3, 61],
  [64501, 1.3, 68], [64601, 3.3, 325], [64602, 3.6, 325], [72001, 6.5, 490]
];

test('0.6.41 keeps base sizes distinct from the eight corrected forms', { skip: !current }, () => {
  assert.equal(dex.dexRules.version, '0.6.41');
  assert.equal(byId.size, 910);
  for (const [id, height, weight] of sizes) {
    const form = byId.get(id);
    assert.deepEqual([form.height, form.weight], [height, weight], String(id));
    assert.notEqual(form.height, byId.get(form.num).height);
  }
});

test('support eligibility is form-specific, with Ditto and Jirachi handled separately', { skip: !current }, () => {
  const { roles, hold, forest, wish, shinyEgg } = dex.dayCare;
  assert.equal(Object.keys(roles).length, 62);
  assert.equal(new Set(Object.values(roles)).size, 17);
  for (const key of Object.keys(roles)) assert.ok(byId.has(+key) && !byId.get(+key).megaInfo, key);
  assert.deepEqual([roles[132], roles[765], roles[49201], roles[66904], roles[75311]], ['eggs', undefined, 'spare', 'juice', undefined]);
  assert.deepEqual(hold, { eggs: 4, hatch: 4, level: 4, lift: 4, polish: 4 });
  assert.deepEqual(forest, ['geode', 'polish']);
  assert.deepEqual(shinyEgg, [1.05, 1.08, 1.1, 1.15, 1.2, 1.25]);
  assert.equal(wish, 385);
  assert.equal(roles[wish], undefined);
  assert.match(byId.get(wish).legendInfo.cond, /丰缘/);
});

test('Drive form shortcuts still require a Shiny base and the matching regular form', { skip: !current }, () => {
  for (const [id, tier] of [[64903, 'I'], [64901, 'II'], [64902, 'III'], [64904, 'IV']]) {
    const { eliteEn, condEn, shinyUnlock } = byId.get(id).legendInfo;
    assert.equal(eliteEn, 'No Elite');
    assert.ok(condEn.includes('Elite ' + tier + ' '));
    assert.equal(shinyUnlock.kind, 'chromaOf');
    assert.deepEqual(shinyUnlock.requiresCaught, [649, id]);
    assert.deepEqual(shinyUnlock.requiresHeld, [id]);
  }
});

test('0.6.41 market identity is independent even when the payload matches .401', () => {
  const old = marketSnapshot('facbf5cb7b');
  const next = marketSnapshot('8d943327fc');
  const sha256 = 'b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9';
  assert.deepEqual(next, { ...old, build: '8d943327fc', version: '0.6.41', sha256 });
  assert.equal(next.species.length, 769);
  assert.throws(() => tradeInfoFor(next.version, next.build, old.sha256), /指纹/);
  assert.equal(marketSnapshot(old.build, sha256), undefined);
});
