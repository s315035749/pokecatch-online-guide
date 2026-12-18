import test from 'node:test';
import assert from 'node:assert/strict';
import { readCorePool, selectionScore, eliteFinalSeed, mergeEliteCandidates } from './elite-core-preference.mjs';

const pool = readCorePool();
const ids = [72481, 409, 464, 639, 697, 142];
const build = (costScore, wins, lineup = ids, rank = 0) => ({
  ids: lineup, costScore, winRate: wins, _wins: wins,
  monBuilds: lineup.map((id, i) => ({ s: 0, t: 0, r: i ? 0 : rank }))
});

test('core is a soft prior, not a whitelist or a price adjustment', () => {
  assert(ids.every(id => pool.has(id)));
  assert(pool.has(720) && pool.has(248));
  assert.equal(selectionScore(10, 720), 10);
  assert.equal(selectionScore(10, 1, pool), 10);
  assert(selectionScore(10, 720, pool) > 10);
  assert(selectionScore(25, 1, pool) > selectionScore(10, 720, pool));
});

test('same 100 final seeds as the existing elite archive', () => {
  assert.equal(eliteFinalSeed(144, 1, 0), 2401315964);
  assert.equal(eliteFinalSeed(144, 1, 99), 2401315964 + 93931 * 99);
});

test('preserves order, builds and both sources and sorts by real cost first', () => {
  const cheap = build(3, 2);
  const reversed = build(20, 100, [...ids].reverse());
  const plus = build(6, 20, ids, 1);
  const other = build(6, 30, [1, ...ids.slice(1)]);
  const rows = mergeEliteCandidates([cheap, plus, build(0, 1)], [cheap, reversed, other], pool);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].variants.map(v => v._wins), [2, 20, 100]);
  assert.deepEqual(rows[0].variants[0].sources, ['regular', 'preferred']);
  assert.deepEqual(rows[0].variants[2].ids, reversed.ids);
  assert.equal(rows[1].coreCount, 5);
  assert.equal(mergeEliteCandidates([plus], [other], pool)[0].variants[0]._wins, 30);
  assert.equal(mergeEliteCandidates([cheap], [], pool)[0].variants[0].costScore, 3);
  assert.throws(() => mergeEliteCandidates([cheap], [build(3, 3)], pool), /Conflicting/);
});
