import assert from 'node:assert/strict';
import test from 'node:test';
import { QUOTA_KEYS, protectQuotaVariants, quotaGroups } from '../shared/challenge-quotas.mjs';
import { axisCodeOf } from './elite-cost-model.mjs';
import { CHALLENGE_SCHEMA, updateEliteBucket } from './elite-frontier.mjs';
import { searchQuotaVariants } from './enrich-zero-taste.mjs';
import { canUseLegendLineup, getChallengeLegendPool } from './legend-lineup-rules.mjs';
import { assertQuotaGroups, categoryMinima, usesLineupRules, usesQuotaGroups, validationPool } from './validate-legend-challenges.mjs';

// Synthetic dependency: winning zone 1 unlocks 2. Mega 70001 requires its own first win.
function fixture() {
  const mega = id => id >= 70000;
  const ids = [1, 2, 3, 4, 5, 6, 70001, 70003];
  return {
    CONFIG: { TEAM_SIZE: 6, PENSION: { ONE_ONLY: [] }, ELITE: { LEGENDS: 1, ITEMS: {}, TIERS: [1, 2] } },
    STORY: { CHAPTERS: [] }, EVOLUTIONS: { 5: [{ to: 6 }] }, SPECIALS: new Set([4]),
    FORMS: { isMega: mega, baseOf: id => id % 70000 },
    LegendZones: {
      ZONES: [{ id: 1 }, { id: 2, cond: { kind: 'elite', zone: 1, tier: 1 } }],
      ROAM_ZONES: [], MEGA_ZONES: [{ id: 70001, base: 1, mega: true }]
    },
    Game: {
      DEX: Object.fromEntries(ids.map(id => [id, { id, types: [], stats: {} }])),
      isLegend: id => [1, 2, 70001].includes(id), singleOf: () => false,
      speciesOf: mon => mon.id, beingOf: mon => `${mon.id}/${mon.shiny}`,
      teamApart: (a, b) => mega(a.id) && mega(b.id)
    }
  };
}

test('Normal blocks only the first capture and its dependencies, including Elite rewards', () => {
  const g = fixture();
  const ids = Object.freeze([2, 70001, 1, 3, 4, 5, 999]);
  for (const spec of [{ zoneId: 1 }, { foeId: '1', elite: '0', chroma: '0' },
    { zoneId: 1, foeId: 1, elite: 1, effectiveElite: 0 }]) {
    assert.deepEqual(getChallengeLegendPool(g, ids, spec), [3]);
  }
  assert.deepEqual(getChallengeLegendPool(g, ids, { foeId: 2, elite: 0 }), [70001, 1, 3]);
});

test('Normal follows transitive item gates but accepts an independent source', () => {
  const g = fixture();
  g.CONFIG.ELITE.ITEMS.key = [2, 2];
  g.LegendZones.ZONES.push({ id: 3, cond: { kind: 'item', item: 'key' } });
  const spec = { foeId: 1, elite: 0 };
  assert.deepEqual(getChallengeLegendPool(g, [3], spec), []);
  g.STORY.CHAPTERS.push({ steps: [{ loot: { key: {} } }] });
  assert.deepEqual(getChallengeLegendPool(g, [3], spec), [3]);
});

test('Elite removes acquisition prerequisites, not recommendation or team restrictions', () => {
  const g = fixture();
  const spec = { zoneId: 1, foeId: 1, elite: 1, chroma: 0 };
  const ids = Object.freeze([2, 70001, 1, 3, 4, 5, 999]);
  delete g.LegendZones; // No acquisition graph should be consulted for any Elite mode.
  const raid = { ...spec, zoneId: 70001, foeId: 70001 };
  assert.deepEqual(getChallengeLegendPool(g, ids, raid), [2, 1, 3]);
  assert.deepEqual(getChallengeLegendPool(g, ids, { ...raid, elite: 0, effectiveElite: '1', chroma: '0' }), [2, 1, 3]);
  for (const target of [spec, { ...spec, elite: 0, effectiveElite: '1' }, { ...spec, elite: 0, chroma: 2 },
    { ...raid, elite: 2 }, { ...raid, chroma: 2 }]) {
    assert.deepEqual(getChallengeLegendPool(g, ids, target), [2, 70001, 1, 3]);
  }
  assert.ok(canUseLegendLineup(g, [2, 3]));
  for (const team of [[1, 2], [3, 3], [70001, 70003], [5], [4]]) assert.ok(!canUseLegendLineup(g, team));
});

test('v4–v7 keep their own acquisition rules and only v4 predates six mandatory groups', () => {
  const g = fixture();
  const ids = new Set([1, 2, 3]);
  const spec = { zoneId: 1, foeId: 1, elite: 1 };
  assert.equal(CHALLENGE_SCHEMA, 7);
  assert.equal(usesLineupRules(3), false);
  for (const schema of [4, 5, 6, CHALLENGE_SCHEMA]) {
    assert.ok(usesLineupRules(schema));
    assert.equal(usesQuotaGroups(schema), schema >= 5);
    assert.equal(validationPool(g, ids, spec, schema).has(2), schema >= 6);
    assert.deepEqual([...validationPool(g, ids, { ...spec, elite: 0 }, schema)], schema === 6 ? [1, 2, 3] : [3]);
    assert.deepEqual([...validationPool(g, ids, { ...spec, chroma: 2 }, schema)], [1, 2, 3]);
    const raid = { zoneId: 70001, foeId: 70001, elite: 1 };
    assert.deepEqual([...validationPool(g, new Set([70001, 1]), raid, schema)], [1]);
    assertQuotaGroups({ squads: [], quotaGroups: quotaGroups([]) }, 'fixture', usesQuotaGroups(schema));
  }
  for (const schema of [5, 6, CHALLENGE_SCHEMA]) {
    assert.throws(() => assertQuotaGroups({ squads: [] }, 'fixture', usesQuotaGroups(schema)), /quotaGroups/);
  }
});

test('auxiliary probes only target active axes, including the bare baseline', () => {
  const probes = options => {
    const axes = [];
    searchQuotaVariants({
      ...options, ids: [3], metas: [{ id: 3, isLegend: false, sreg: 'kanto' }], maxTaste: 17, entries: [],
      probe(builds) { axes.push(axisCodeOf(builds)); return false; },
      verify() { assert.fail('rejected probes must not trigger verification'); }
    });
    return axes.sort();
  };
  const all = ['000', '001', '010', '011', '100', '101', '110'];
  const reduced = ['100', '101', '110'];
  for (const options of [{ elite: 0 }, { elite: 3, chroma: 0 }, { mode: 'league', elite: 4 },
    { mode: 'chapter', elite: 5, chroma: 2 }]) assert.deepEqual(probes(options), all);
  for (const options of [{ elite: 4 }, { elite: 5 }, { elite: 0, chroma: 2 },
    { mode: 'league', elite: 5 }]) assert.deepEqual(probes(options), reduced);
});

test('rebuilding a primary bucket keeps natural R0 hits, trials and other forms', () => {
  const entry = (costScore, r, t, s) => ({ costScore, winRate: 80, monBuilds: Array.from({ length: 6 }, () => ({ r, t, s })) });
  const variants = protectQuotaVariants([entry(1, 1, 1, 1), entry(2, 0, 1, 1), entry(3, 1, 0, 0), entry(4, 0, 0, 0)], 10);
  const squads = [{ ids: [1, 2, 3, 4, 5, 6], variants }];
  const old = { trials: 100, forms: { 1: {}, 2: { untouched: true } } };
  const next = updateEliteBucket(old, { squads, minCostScore: 1, quotaGroups: quotaGroups(squads) }, 1);
  assert.equal(next.forms[2], old.forms[2]);
  assert.equal(next.forms[1].trials, 100);
  assert.ok(!('forms' in next.forms[1]));
  assert.deepEqual(old.forms[1], {});
  assertQuotaGroups(next.forms[1], 'primary');
  for (const key of QUOTA_KEYS) assert.deepEqual(next.quotaGroups[key], ['1,2,3,4,5,6']);
  const costs = categoryMinima(next);
  assert.equal(costs.zeroRank, 2);
  assert.equal(costs.zeroShinyTaste, 3);
  assert.equal(costs.zeroRankTaste, 4);
  assert.equal(costs.zeroShinyRank, 4);
});
