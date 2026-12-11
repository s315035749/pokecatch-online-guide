import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isTeamLegal } from '../../sim/core/pools.mjs';
import { shinyDexRegionOf } from './shiny-dex-helper.mjs';
import { MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, tasteSteps } from './elite-frontier.mjs';
import { findEliteCostInversions } from './validate-legend-challenges.mjs';

const REGIONS = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos'];
const ELITE_TIERS = ['1', '2', '3', '4', '5'];

function readData(file) {
  return JSON.parse(fs.readFileSync(new URL(`../docs/.vitepress/data/${file}.json`, import.meta.url)));
}

function assertRoster(roster, key, game, knownIds) {
  assert.ok(Array.isArray(roster.ids) && roster.ids.length === 6, `${key} roster size`);
  assert.ok(Array.isArray(roster.namesZh) && roster.namesZh.length === 6, `${key} roster names`);
  const legendarySlots = roster.ids.map((id) => {
    const mon = game.Game.DEX[id];
    assert.ok(Number.isInteger(id) && mon, `${key} unknown Pokémon #${id}`);
    return Boolean(mon.legendary || mon.mythical);
  });
  assert.ok(isTeamLegal(game, roster.ids, knownIds), `${key} illegal team composition`);
  const legendCount = legendarySlots.filter(Boolean).length;
  assert.ok(legendCount <= 1, `${key} legendary limit`);
  assert.equal(roster.legendCount, legendCount, `${key} legendCount`);
  assert.equal(roster.isZeroLegend, legendCount === 0, `${key} 0-legend filter`);
  return legendarySlots;
}

function assertMonBuilds(ids, { monBuilds, shinyDexReqs }, legendarySlots, key, game, dex, steps) {
  assert.ok(Array.isArray(monBuilds) && monBuilds.length === 6, `${key} build count`);
  let tasted = 0;
  let ranked = 0;
  let shinies = 0;
  const expectedReqs = {};
  for (const [slot, build] of monBuilds.entries()) {
    const id = ids[slot];
    const name = `${key} slot ${slot + 1} (#${id})`;
    assert.ok(build.s === 0 || (build.s === 1 && !legendarySlots[slot]), `${name} shiny`);
    assert.ok(Number.isInteger(build.r) && build.r >= 0 && build.r <= 5, `${name} rank`);
    const step = steps[build.t];
    assert.ok(Number.isInteger(build.t) && step, `${name} taste level`);
    assert.equal(build.k, step.k, `${name} cubes`);
    assert.equal(build.pct, step.pct, `${name} taste percent`);
    const flavor = dex.get(id)?.tasteRec?.main[0];
    assert.ok(flavor, `${name} missing Pokédex taste recommendation`);
    const parts = [];
    const { sd = 0, spct = 0, sreg = 0 } = build;
    if (build.s === 1) {
      assert.ok(Number.isInteger(sd) && sd >= 1 && sd <= 10, `${name} shiny dex step`);
      assert.equal(spct, sd * 2, `${name} shiny bonus percent`);
      assert.equal(sreg, shinyDexRegionOf(game, id), `${name} shiny dex region`);
      const requirement = sd * 10;
      assert.equal(expectedReqs[sreg] ?? requirement, requirement, `${name} inconsistent shiny dex step for ${sreg}`);
      expectedReqs[sreg] = requirement;
      parts.push(`闪+${spct}%`);
    } else {
      assert.ok(sd === 0 && spct === 0 && sreg === 0, `${name} non-shiny dex fields`);
    }
    if (build.t) parts.push(`${flavor}+${step.pct}%`);
    parts.push(`R${build.r}`);
    assert.equal(build.lbl, parts.length === 1 && !build.r ? '裸R0' : parts.join('·'), `${name} build label`);
    if (build.t) tasted++;
    if (build.r) ranked++;
    if (build.s) shinies++;
  }
  if (shinyDexReqs !== undefined) assert.deepEqual(shinyDexReqs, expectedReqs, `${key} shinyDexReqs`);
  return { tasted, ranked, shinies };
}

function assertBuildScores(build, key) {
  assert.ok(Number.isFinite(build.costScore) && build.costScore >= 0, `${key} cost`);
  // Published builds qualify with at least two wins in 100 final runs.
  assert.ok(Number.isFinite(build.winRate) && build.winRate >= 2 && build.winRate <= 100, `${key} win rate`);
}

function validateFrontier(bucket, label, game, knownIds, dex, steps, stats) {
  const teams = bucket.top10;
  assert.ok(Array.isArray(teams) && teams.length >= 1 && teams.length <= 10, `${label} team count`);
  assert.equal(bucket.minCostScore, teams[0].costScore, `${label} minimum cost`);
  assert.equal(bucket.minCostSummary, teams[0].costSummary, `${label} minimum summary`);
  assert.equal(bucket.minTierKey, teams[0].tierKey, `${label} minimum tier key`);
  assert.equal(bucket.minTierLabel, teams[0].tierLabel, `${label} minimum tier label`);
  for (const [index, team] of teams.entries()) {
    const key = `${label} team#${index + 1}`;
    assert.equal(team.rank, index + 1, `${key} rank`);
    assertBuildScores(team, key);
    if (index > 0) {
      const previous = teams[index - 1];
      assert.ok(previous.costScore < team.costScore && previous.winRate < team.winRate, `${key} frontier`);
    }
    const legendarySlots = assertRoster(team, key, game, knownIds);
    const { tasted } = assertMonBuilds(team.ids, team, legendarySlots, key, game, dex, steps);
    stats.teams++;
    stats.slots += team.ids.length;
    stats.tasted += tasted;
  }
  if (teams.some((team) => team.isZeroLegend)) stats.zeroLegendBuckets++;
}

function validateSquads(squads, label, game, knownIds, dex, steps, stats) {
  assert.ok(Array.isArray(squads) && squads.length >= 1 && squads.length <= MAX_SQUADS_PER_BUCKET, `${label} squad count`);
  const seenComp = new Set();
  for (const [index, squad] of squads.entries()) {
    const key = `${label} squad#${index + 1}`;
    assert.equal(squad.rank, index + 1, `${key} rank`);
    const legendarySlots = assertRoster(squad, key, game, knownIds);
    const compKey = [...squad.ids].sort((a, b) => a - b).join(',');
    assert.equal(squad.compKey, compKey, `${key} compKey`);
    assert.ok(!seenComp.has(compKey), `${key} duplicate compKey`);
    seenComp.add(compKey);

    const variants = squad.variants;
    assert.ok(Array.isArray(variants) && variants.length >= 1 && variants.length <= MAX_VARIANTS_PER_SQUAD, `${key} variant count`);
    for (const [variantIndex, variant] of variants.entries()) {
      const variantKey = `${key} v#${variantIndex + 1}`;
      assert.equal(variant.variantIdx, variantIndex + 1, `${variantKey} index`);
      assertBuildScores(variant, variantKey);
      // Variants may come from different filter-specific frontiers. Keep the cheapest first.
      if (variantIndex > 0) assert.ok(variants[variantIndex - 1].costScore <= variant.costScore, `${variantKey} cost order`);
      const { tasted, ranked, shinies } = assertMonBuilds(squad.ids, variant, legendarySlots, variantKey, game, dex, steps);
      assert.equal(variant.isZeroShiny, shinies === 0, `${variantKey} 0-shiny`);
      assert.equal(variant.isZeroTaste, tasted === 0, `${variantKey} 0-taste`);
      assert.equal(variant.isZeroRank, ranked === 0, `${variantKey} 0-rank`);
    }

    const cheapestNoShiny = variants.find((variant) => variant.isZeroShiny);
    assert.equal(squad.hasZeroShiny, Boolean(cheapestNoShiny), `${key} hasZeroShiny`);
    assert.equal(squad.hasZeroTaste, variants.some((variant) => variant.isZeroTaste), `${key} hasZeroTaste`);
    assert.equal(squad.hasZeroRank, variants.some((variant) => variant.isZeroRank), `${key} hasZeroRank`);
    assert.equal(squad.maxWinRate, Math.max(...variants.map((variant) => variant.winRate)), `${key} maxWinRate`);
    assert.equal(squad.minCostScore, variants[0].costScore, `${key} minimum cost`);
    assert.equal(squad.minCostSummary, variants[0].costSummary, `${key} minimum summary`);
    if (squad.minNoShinyCostScore !== undefined) {
      assert.equal(squad.minNoShinyCostScore, cheapestNoShiny?.costScore, `${key} minimum 0-shiny cost`);
    }
    stats.squads++;
    stats.variants += variants.length;
  }
  if (squads.some((squad) => squad.hasZeroShiny)) stats.zeroShinyBuckets++;
  if (squads.some((squad) => squad.hasZeroTaste)) stats.zeroTasteBuckets++;
  if (squads.some((squad) => squad.hasZeroRank)) stats.zeroRankBuckets++;
  if (squads.some((squad) => squad.maxWinRate >= 80)) stats.steady80Buckets++;
  if (squads.some((squad) => squad.isZeroLegend)) stats.squadZeroLegendBuckets++;
}

export function validateLeagues(data, game) {
  assert.ok(Array.isArray(data.leagues), 'league regions');
  assert.deepEqual(data.leagues.map((league) => league.region).sort(), [...REGIONS].sort(), 'league regions');
  assert.equal(data.totalRegions, REGIONS.length, 'totalRegions');
  const knownIds = new Set(Object.keys(game.Game.DEX).map(Number));
  const dex = new Map(readData('pokedex-full').list.map((mon) => [mon.id, mon]));
  const steps = tasteSteps(game.TASTES);
  assert.equal(steps.length, 18, '17 taste levels plus bare');
  const stats = {
    regions: data.leagues.length,
    buckets: 0,
    teams: 0,
    slots: 0,
    tasted: 0,
    zeroLegendBuckets: 0,
    squads: 0,
    variants: 0,
    zeroShinyBuckets: 0,
    zeroTasteBuckets: 0,
    zeroRankBuckets: 0,
    steady80Buckets: 0,
    squadZeroLegendBuckets: 0
  };
  const inversions = [];
  for (const league of data.leagues) {
    assert.deepEqual(Object.keys(league.elites), ELITE_TIERS, `${league.region} tiers`);
    for (const [tier, bucket] of Object.entries(league.elites)) {
      const label = `${league.region}/${tier}`;
      assert.equal(bucket.elite, Number(tier), `${label} elite`);
      validateFrontier(bucket, label, game, knownIds, dex, steps, stats);
      validateSquads(bucket.squads, label, game, knownIds, dex, steps, stats);
      stats.buckets++;
    }
    inversions.push(...findEliteCostInversions(league.elites, game, league.region));
  }
  assert.equal(data.totalBuckets, stats.buckets, 'totalBuckets');
  assert.ok(!inversions.length, `Elite cost monotonicity failed (${inversions.length}):\n${inversions.join('\n')}`);
  return stats;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { createEngine } = await import('../../sim/core/engine.mjs');
  const engine = await createEngine({ autoUpdate: false });
  console.log(validateLeagues(readData('league-challenges'), engine.g));
}
