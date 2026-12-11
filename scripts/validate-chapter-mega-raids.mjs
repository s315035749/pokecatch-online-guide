import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isTeamLegal } from '../../sim/core/pools.mjs';
import { shinyDexRegionOf } from './shiny-dex-helper.mjs';
import { FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, tasteSteps } from './elite-frontier.mjs';

const BOSS_COUNT = 10;
const BUCKET_COUNT = 19;
const GUARANTEED_MEGA_IDS = new Set([
  70031, 70061, 70062, 70091, 72481, 73031, 74481,
  71151, 72821, 73731, 73761, 74451, 75311
]);

function readData(file) {
  return JSON.parse(fs.readFileSync(new URL(`../docs/.vitepress/data/${file}.json`, import.meta.url), 'utf8'));
}

function validateBuild(build, members, steps, key, game) {
  assert.ok(Number.isFinite(build.costScore) && build.costScore >= 0, `${key} cost`);
  assert.ok(
    Number.isFinite(build.winRate) && build.winRate >= 200 / FINAL_EVAL_RUNS && build.winRate <= 100,
    `${key} win rate`
  );
  assert.ok(Array.isArray(build.monBuilds) && build.monBuilds.length === members.length, `${key} build count`);

  const counts = { shiny: 0, taste: 0, rank: 0 };
  const expectedReqs = {};
  for (const [slot, monBuild] of build.monBuilds.entries()) {
    const { id, legendary, flavor } = members[slot];
    const label = `${key} slot ${slot + 1} (#${id})`;
    assert.ok(monBuild.s === 0 || (monBuild.s === 1 && !legendary), `${label} shiny`);
    assert.ok(Number.isInteger(monBuild.r) && monBuild.r >= 0 && monBuild.r <= 5, `${label} rank`);
    const step = steps[monBuild.t];
    assert.ok(Number.isInteger(monBuild.t) && step, `${label} taste level`);
    assert.equal(monBuild.k, step.k, `${label} taste cubes`);
    assert.equal(monBuild.pct, step.pct, `${label} taste percent`);

    const parts = [];
    const { sd = 0, spct = 0, sreg = 0 } = monBuild;
    if (monBuild.s === 1) {
      assert.ok(Number.isInteger(sd) && sd >= 1 && sd <= 10, `${label} shiny dex step`);
      assert.equal(spct, sd * 2, `${label} shiny bonus percent`);
      assert.equal(sreg, shinyDexRegionOf(game, id), `${label} shiny dex region`);
      const requirement = sd * 10;
      assert.equal(expectedReqs[sreg] ?? requirement, requirement, `${label} inconsistent shiny dex step for ${sreg}`);
      expectedReqs[sreg] = requirement;
      parts.push(`闪+${spct}%`);
    } else {
      assert.ok(sd === 0 && spct === 0 && sreg === 0, `${label} non-shiny dex fields`);
    }
    if (monBuild.t) parts.push(`${flavor}+${step.pct}%`);
    parts.push(`R${monBuild.r}`);
    assert.equal(monBuild.lbl, parts.length === 1 && monBuild.r === 0 ? '裸R0' : parts.join('·'), `${label} build label`);
    if (monBuild.s) counts.shiny++;
    if (monBuild.t) counts.taste++;
    if (monBuild.r) counts.rank++;
  }
  if (counts.shiny || build.shinyDexReqs !== undefined) {
    assert.deepEqual(build.shinyDexReqs, expectedReqs, `${key} shinyDexReqs`);
  }
  // Top10 derives its filters from the build. Squad variants also publish explicit flags.
  if (build.variantIdx !== undefined || build.isZeroShiny !== undefined) {
    assert.equal(build.isZeroShiny, counts.shiny === 0, `${key} 0-shiny`);
  }
  if (build.variantIdx !== undefined || build.isZeroTaste !== undefined) {
    assert.equal(build.isZeroTaste, counts.taste === 0, `${key} 0-taste`);
  }
  if (build.variantIdx !== undefined || build.isZeroRank !== undefined) {
    assert.equal(build.isZeroRank, counts.rank === 0, `${key} 0-rank`);
  }
}

function categoryMinima(bucket, legendMegaIds, rngMegaIds) {
  const costs = {
    all: Infinity,
    zeroShiny: Infinity,
    zeroLegend: Infinity,
    steady80: Infinity,
    zeroTaste: Infinity,
    zeroRank: Infinity,
    noLegendMega: Infinity,
    noRngMega: Infinity
  };

  function record(roster, build) {
    const { costScore, monBuilds } = build;
    costs.all = Math.min(costs.all, costScore);
    if (monBuilds.every((mon) => mon.s === 0)) costs.zeroShiny = Math.min(costs.zeroShiny, costScore);
    if (roster.isZeroLegend) costs.zeroLegend = Math.min(costs.zeroLegend, costScore);
    if (build.winRate >= 80) costs.steady80 = Math.min(costs.steady80, costScore);
    if (monBuilds.every((mon) => mon.t === 0)) costs.zeroTaste = Math.min(costs.zeroTaste, costScore);
    if (monBuilds.every((mon) => mon.r === 0)) costs.zeroRank = Math.min(costs.zeroRank, costScore);
    if (roster.ids.every((id) => !legendMegaIds.has(id))) costs.noLegendMega = Math.min(costs.noLegendMega, costScore);
    if (roster.ids.every((id) => !rngMegaIds.has(id))) costs.noRngMega = Math.min(costs.noRngMega, costScore);
  }

  for (const team of bucket.top10) record(team, team);
  for (const squad of bucket.squads) {
    for (const variant of squad.variants) record(squad, variant);
  }
  return costs;
}

export function validateChapterMegaRaids(data, game) {
  assert.equal(data.totalBosses, BOSS_COUNT, 'totalBosses');
  assert.equal(data.totalBuckets, BUCKET_COUNT, 'totalBuckets');
  assert.ok(Array.isArray(data.bosses) && data.bosses.length === BOSS_COUNT, 'boss count');

  const expectedRaids = Array.from(game.MegaChapters.RAIDS, (raid) => ({
    key: raid.key,
    foeId: raid.mega,
    chapterNum: game.MegaChapters.chapterOf(raid.key) + 1
  })).sort((a, b) => a.chapterNum - b.chapterNum);
  assert.equal(expectedRaids.length, BOSS_COUNT, 'game MegaChapters.RAIDS count');
  assert.deepEqual(
    data.bosses.map(({ key, foeId, chapterNum }) => ({ key, foeId, chapterNum })),
    expectedRaids,
    'MegaChapters.RAIDS keys, Mega IDs, and chapter order'
  );

  const knownIds = new Set(Object.values(game.Game.DEX).filter(({ id, isUnown }) => {
    const base = game.FORMS.baseOf(id);
    const formSpecies = Math.floor(id / 100);
    return base >= 1 && base <= 721 && base !== 493 && formSpecies !== 493 &&
      base !== 201 && formSpecies !== 201 && !isUnown && id < 90000 && !game.SPECIALS?.has(id);
  }).map(({ id }) => id));
  const dex = new Map(readData('pokedex-full').list.map((mon) => [mon.id, mon]));
  const legendMegaIds = new Set(game.MegaRaid.BOSSES);
  const rngMegaIds = new Set([...dex.values()]
    .filter(({ id, cat }) => cat === 'mega' && !legendMegaIds.has(id) && !GUARANTEED_MEGA_IDS.has(id))
    .map(({ id }) => id));
  const steps = tasteSteps(game.TASTES);
  assert.equal(steps.length, 18, '17 taste levels plus bare');
  const stats = { bosses: data.bosses.length, buckets: 0, teams: 0, squads: 0, variants: 0 };

  function validateRoster(roster, key) {
    assert.ok(isTeamLegal(game, roster.ids, knownIds), `${key} illegal team composition`);
    assert.ok(Array.isArray(roster.namesZh) && roster.namesZh.length === roster.ids.length, `${key} roster names`);
    assert.ok(roster.ids.filter((id) => game.FORMS.isMega(id)).length <= 1, `${key} Mega limit`);
    const members = roster.ids.map((id, slot) => {
      const entry = dex.get(id);
      assert.ok(entry?.nameZh && entry.tasteRec?.main, `${key} missing Pokédex name or taste for #${id}`);
      assert.equal(roster.namesZh[slot], entry.nameZh, `${key} canonical Chinese name for #${id}`);
      const { legendary, mythical } = game.Game.DEX[id];
      return { id, legendary: Boolean(legendary || mythical), flavor: entry.tasteRec.main[0] };
    });
    const legendCount = members.filter((member) => member.legendary).length;
    assert.ok(legendCount >= 0 && legendCount <= 6, `${key} legend count out of range`);
    assert.equal(roster.legendCount, legendCount, `${key} legendCount`);
    assert.equal(roster.isZeroLegend, legendCount === 0, `${key} 0-legend filter`);
    return members;
  }

  const inversions = [];
  for (const [index, boss] of data.bosses.entries()) {
    const bossLabel = `#${boss.foeId} (${boss.key})`;
    assert.equal(boss.order, index + 1, `${bossLabel} order`);
    assert.equal(boss.baseId, game.FORMS.baseOf(boss.foeId), `${bossLabel} baseId`);
    assert.equal(boss.shinyOnly, boss.key === 'lucarionite', `${bossLabel} shinyOnly`);
    assert.deepEqual(Object.keys(boss.encounters).sort(), boss.shinyOnly ? ['shiny'] : ['normal', 'shiny'], `${bossLabel} encounters`);

    for (const [encounter, bucket] of Object.entries(boss.encounters)) {
      const label = `${bossLabel}/${encounter}`;
      assert.equal(bucket.encounter, encounter, `${label} encounter`);
      const { top10, squads } = bucket;
      assert.ok(Array.isArray(top10) && top10.length >= 1 && top10.length <= 10, `${label} team count`);
      assert.equal(bucket.minCostScore, top10[0].costScore, `${label} minimum cost`);
      assert.equal(bucket.minCostSummary, top10[0].costSummary, `${label} minimum summary`);
      assert.equal(bucket.minTierKey, top10[0].tierKey, `${label} minimum tier key`);
      assert.equal(bucket.minTierLabel, top10[0].tierLabel, `${label} minimum tier label`);
      for (const [teamIndex, team] of top10.entries()) {
        const key = `${label} team #${teamIndex + 1}`;
        assert.equal(team.rank, teamIndex + 1, `${key} rank`);
        validateBuild(team, validateRoster(team, key), steps, key, game);
        if (teamIndex > 0) {
          const previous = top10[teamIndex - 1];
          assert.ok(previous.costScore < team.costScore && previous.winRate < team.winRate, `${key} frontier`);
        }
      }

      assert.ok(Array.isArray(squads) && squads.length >= 1 && squads.length <= MAX_SQUADS_PER_BUCKET, `${label} squad count`);
      const compKeys = new Set();
      for (const [squadIndex, squad] of squads.entries()) {
        const key = `${label} squad #${squadIndex + 1}`;
        assert.equal(squad.rank, squadIndex + 1, `${key} rank`);
        const members = validateRoster(squad, key);
        const compKey = [...squad.ids].sort((a, b) => a - b).join(',');
        assert.equal(squad.compKey, compKey, `${key} compKey`);
        assert.ok(!compKeys.has(compKey), `${key} duplicate compKey`);
        compKeys.add(compKey);

        const { variants } = squad;
        assert.ok(Array.isArray(variants) && variants.length >= 1 && variants.length <= MAX_VARIANTS_PER_SQUAD, `${key} variant count`);
        for (const [variantIndex, variant] of variants.entries()) {
          const variantKey = `${key} variant #${variantIndex + 1}`;
          assert.equal(variant.variantIdx, variantIndex + 1, `${variantKey} index`);
          validateBuild(variant, members, steps, variantKey, game);
          // Merging filter-specific frontiers can retain variants at the same cost or with lower win rates.
          if (variantIndex > 0) {
            assert.ok(variants[variantIndex - 1].costScore <= variant.costScore, `${variantKey} cost order`);
          }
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
        stats.variants += variants.length;
      }
      stats.teams += top10.length;
      stats.squads += squads.length;
      stats.buckets++;
    }
    if (!boss.shinyOnly) {
      const normal = categoryMinima(boss.encounters.normal, legendMegaIds, rngMegaIds);
      const shiny = categoryMinima(boss.encounters.shiny, legendMegaIds, rngMegaIds);
      for (const [category, cost] of Object.entries(shiny)) {
        if (normal[category] <= cost) continue;
        const normalCost = normal[category] === Infinity ? 'no eligible build' : normal[category];
        inversions.push(`${bossLabel} ${category}: Normal (${normalCost}) > Shiny (${cost})`);
      }
    }
  }
  assert.equal(stats.buckets, data.totalBuckets, 'actual bucket count');
  assert.ok(!inversions.length, `Chapter Mega Raid cost monotonicity failed (${inversions.length}):\n${inversions.join('\n')}`);
  return stats;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { createEngine } = await import('../../sim/core/engine.mjs');
  const engine = await createEngine({ autoUpdate: false });
  console.log(validateChapterMegaRaids(readData('chapter-mega-raids'), engine.g));
}
