import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { checkTradeSource, marketSnapshot, tradeInfoFor } from './reference-special.mjs';

const next = marketSnapshot('facbf5cb7b');
const previous = marketSnapshot('ab134b0fa7');
const digest = market => createHash('sha256').update(JSON.stringify(market)).digest('hex');

// Import the real reader against each fixture without replacing the live market.
async function reader(snapshot) {
  const url = new URL('../shared/trade-market.mjs?' + snapshot.build, import.meta.url);
  const hook = registerHooks({
    resolve(specifier, context, resolve) {
      if (context.parentURL === url.href && specifier === './trade-market-data.json') {
        return { url: 'data:application/json,' + encodeURIComponent(JSON.stringify(snapshot)), shortCircuit: true };
      }
      return resolve(specifier, context);
    }
  });
  try { return await import(url); } finally { hook.deregister(); }
}

test('0.6.401 exchange source is exact and the old package stays distinct', () => {
  assert.equal(digest(previous), 'edd04c175d36057b6f2c9f28bca7e0afa496d5f3d08ce36ab7038c610572140b');
  assert.equal(digest(next), '8047574053c3e1859969b3054a47ff978f8c334b794c4d6cf74a2e4340a8c388');
  const { version, build, sha256 } = next;
  const source = checkTradeSource({ sourceVersion: version, build, sha256 });
  assert.equal(tradeInfoFor(version, build).worldTrade, source);
  assert.equal(tradeInfoFor(version, build, sha256).worldTrade, source);
  for (const hash of [previous.sha256, sha256.slice(0, 10), sha256.slice(0, -1) + '0']) {
    assert.throws(() => tradeInfoFor(version, build, hash), /指纹/);
    assert.equal(marketSnapshot(build, hash), undefined);
  }
  assert.throws(() => tradeInfoFor(version, previous.build, sha256), /构建/);
  assert.throws(() => tradeInfoFor(previous.version, build, sha256), /构建/);
  assert.throws(() => tradeInfoFor('0.6.40', '4e68b45bee'), /版本/);
});

test('0.6.401 has four regular score changes and two tier changes, with separate Shiny prices', () => {
  const { species, version, build, sha256, ...rest } = next;
  assert.equal(species.length, 769);
  assert.deepEqual({ ...rest, species: previous.species, version: previous.version, build: previous.build,
    sha256: previous.sha256 }, previous);
  const changed = index => species.filter((row, i) => row[index] !== previous.species[i][index]).map(row => row[0]);
  assert.deepEqual(changed(0), []);
  assert.deepEqual(changed(1), [287, 288]);
  assert.deepEqual(changed(2), [184, 289, 308, 660]);
  assert.deepEqual(changed(3), []);
});

test('Slaking wait uses the new base stats, but Shiny demand and same-tier eligibility stay separate', async () => {
  const old = await reader(previous), current = await reader(next);
  for (const [giveId, wantId, before, after] of [
    [289, 3, 6.5307442955815995, 11.462127404650548],
    [3, 289, 9.799801845449597, 5.583605707787994],
    [1, 289, null, 45.34874683437166],
    [6, 289, 33.656595375961956, 19.176424279761598]
  ]) {
    const pair = { giveId, wantId, shiny: false };
    assert.equal(old.getTradeDemand(pair).delayMin, before);
    assert.equal(current.getTradeDemand(pair).delayMin, after);
    const shiny = { ...pair, shiny: true, postedAtMs: Date.UTC(2026, 11, 19) };
    assert.equal(current.getTradeDemand(shiny).delayMin, old.getTradeDemand(shiny).delayMin);
  }
  for (const giveId of [287, 288]) {
    for (const shiny of [false, true]) {
      const was = { giveId, wantId: 289, shiny }, now = { giveId, wantId: 184, shiny };
      assert.equal(old.getTradeDemand(was).tier, 2);
      assert.throws(() => current.getTradeDemand(was), /same tier/);
      assert.throws(() => old.getTradeDemand(now), /same tier/);
      assert.equal(current.getTradeDemand(now).tier, 1);
    }
  }
});
