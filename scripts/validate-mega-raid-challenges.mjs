import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { canUseLegendLineup } from './legend-lineup-rules.mjs';
import { beforeRaidReward, signature, targets, wilson } from './raid-repeat.mjs';
import { checkMisses } from './raid-restrictions.mjs';
import { prepareLegendCandidates } from './prune-worker.mjs';
import { evalTeamCostV2 } from './elite-cost-model.mjs';
import { readCorePool } from './elite-core-preference.mjs';
import { sourceStats } from './union-raid-repeat.mjs';
import { shinyDexRegionOf } from './shiny-dex-helper.mjs';
import { FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, tasteSteps } from './elite-frontier.mjs';
import { assertQuotaGroups, findEliteCostInversions, usesLineupRules, usesQuotaGroups, validationPool } from './validate-legend-challenges.mjs';

const BOSS_COUNT = 8;
const ELITE_TIERS = ['1', '2', '3', '4', '5'];
const GEM_NAMES = { water: '水', psychic: '超能力', dragon: '龙', rock: '岩石', ground: '地面' };

function validateReward(game, boss) {
  const { foeId, eliteReward } = boss;
  const label = `#${foeId} eliteReward`;
  assert.equal(game.LegendZones.eliteReward(1, foeId), 'gem', label);
  const [type, tier] = game.LegendZones.eliteGem(foeId, 1).split(':');
  assert.ok(tier === '4' && Object.hasOwn(GEM_NAMES, type), `${label} unknown gem ${type}:${tier}`);
  assert.deepEqual(eliteReward, {
    kind: 'gem', type, zh: `${GEM_NAMES[type]}属性至尊宝石`,
    en: `${type[0].toUpperCase()}${type.slice(1)} Supreme Gem`,
  }, label);
}

// Check the recorded holdout, including the first 10k window used to decide on expansion.
export function validateEvidence(row, minRate, label) {
  assert.ok(row.evidence, `${label} missing evidence`);
  const { wins, n, start, ci95, initialWins } = row.evidence;
  const capture = minRate !== undefined;
  assert.ok((capture ? (n === 10000 || n === 40000) : n === FINAL_EVAL_RUNS) && Number.isInteger(start) &&
    start >= 100000000 && start + n <= 2 ** 32, `${label} invalid verification window`);
  assert.ok(Number.isInteger(wins) && wins >= 0 && wins <= n, `${label} invalid wins`);
  assert.equal(row.winRate, 100 * wins / n, `${label} measured win rate`);
  if (row._wins !== undefined) assert.equal(row._wins, wins, `${label} wins`);
  assert.deepEqual(ci95, wilson(wins, n), `${label} Wilson CI`);
  if (!capture) {
    assert.equal(initialWins, undefined, `${label} unexpected initialWins`);
    return wins >= 2;
  }
  assert.equal(initialWins !== undefined, n === 40000, `${label} initialWins`);
  if (initialWins !== undefined) {
    assert.ok(Number.isInteger(initialWins) && initialWins >= 0 && initialWins <= 10000 &&
      initialWins <= wins && wins - initialWins <= n - 10000, `${label} initialWins`);
  }
  // Retain completed legacy extensions. New verifications stop at 10,000.
  if (n === 40000) assert.ok(Math.abs(initialWins / 100 - minRate) <= 2, label + ' unexpected extension');
  return ci95[0] >= minRate;
}

function validateMeasurements(bucket, policy, core, label, windows) {
  const { repeat, squads, top10 } = bucket;
  if (policy) {
    assert.ok(repeat, `Missing repeat report for ${label}`);
    for (const key of ['build', 'version', 'minRate', 'catchRate']) {
      assert.equal(repeat[key], policy[key], `${label} repeat.${key}`);
    }
    checkMisses(repeat.misses, policy.minRate, validateEvidence, label);
    assert.ok(repeat.union, `Missing repeat raid union for ${label}`);
  }
  const measured = new Map();
  for (const squad of squads) {
    const key = `${label} squad #${squad.rank}`;
    assert.equal(squad.coreCount, squad.ids.filter(id => core.has(id)).length, `${key} coreCount`);
    for (const variant of squad.variants) {
      const row = { ...variant, ids: variant.orderIds ?? squad.ids };
      const sig = signature(row);
      const ref = `${key} variant #${row.variantIdx}`;
      assert.ok(!measured.has(sig), `${ref} duplicate measured build`);
      assert.ok(Array.isArray(row.sources) && row.sources.length, `${ref} missing sources`);
      assert.deepEqual(row.sources, ['regular', 'preferred', 'special'].filter(s => row.sources.includes(s)), `${ref} sources`);
      assert.ok(validateEvidence(row, policy?.minRate, ref), policy
        ? `${ref} Wilson lower bound below ${policy.minRate}%` : `${ref} requires at least two wins`);
      windows.push({ ...row.evidence, ref });
      measured.set(sig, row);
    }
  }
  if (policy) assert.deepEqual(repeat.union, sourceStats([...measured.values()], core), `${label} source statistics`);
  for (const team of top10) {
    const key = `${label} team #${team.rank}`;
    const row = measured.get(signature(team));
    assert.ok(row, `${key} missing measured lineup`);
    for (const field of ['evidence', 'costScore', 'winRate', 'sources']) {
      assert.deepEqual(team[field], row[field], `${key} measured ${field}`);
    }
  }
}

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
  if (build.shinyDexReqs !== undefined) assert.deepEqual(build.shinyDexReqs, expectedReqs, `${key} shinyDexReqs`);
  return counts;
}

export function validateMegaRaids(data, game) {
  assert.equal(data.totalBosses, BOSS_COUNT, 'totalBosses');
  assert.equal(data.totalBuckets, BOSS_COUNT * ELITE_TIERS.length, 'totalBuckets');
  assert.ok(Array.isArray(data.bosses) && data.bosses.length === BOSS_COUNT, 'boss count');
  assert.equal(game.MegaRaid.BOSSES.length, BOSS_COUNT, 'game MegaRaid.BOSSES count');
  assert.deepEqual(data.bosses.map((boss) => boss.foeId), [...game.MegaRaid.BOSSES], 'MegaRaid.BOSSES order');
  const missing = data.bosses.filter(b => !b.capture).map(b => `#${b.foeId}`);
  assert.ok(!missing.length, `Missing capture buckets: ${missing.join(', ')}`);
  assert.equal(data.totalCaptureBuckets, BOSS_COUNT, 'totalCaptureBuckets');
  assert.equal(data.gameVersion, game.CONFIG.VERSION, 'gameVersion');
  const core = readCorePool();

  const knownIds = new Set(Object.keys(game.Game.DEX).map(Number));
  const dex = new Map(readData('pokedex-full').list.map((mon) => [mon.id, mon]));
  const steps = tasteSteps(game.TASTES);
  assert.equal(steps.length, 18, '17 taste levels plus bare');
  const stats = { bosses: data.bosses.length, buckets: 0, captureBuckets: 0, teams: 0, squads: 0, variants: 0 };

  const modern = usesLineupRules(data.schema);
  const withPairs = usesQuotaGroups(data.schema);
  function validateRoster(roster, excludedBase, key, available) {
    assert.ok(Array.isArray(roster.ids) && roster.ids.length === 6 && roster.ids.every(id => available.has(id)) && canUseLegendLineup(game, roster.ids), `${key} illegal team composition`);
    assert.ok(Array.isArray(roster.namesZh) && roster.namesZh.length === roster.ids.length, `${key} roster names`);
    assert.ok(roster.ids.filter((id) => game.FORMS.isMega(id)).length <= 1, `${key} Mega limit`);
    const members = roster.ids.map((id, slot) => {
      if (excludedBase !== undefined) assert.notEqual(game.FORMS.baseOf(id), excludedBase, `${key} includes the boss species (#${id})`);
      const entry = dex.get(id);
      assert.ok(entry?.nameZh && entry.tasteRec?.main, `${key} missing Pokédex name or taste for #${id}`);
      assert.equal(roster.namesZh[slot], entry.nameZh, `${key} canonical Chinese name for #${id}`);
      const { legendary, mythical } = game.Game.DEX[id];
      return { id, legendary: Boolean(legendary || mythical), flavor: entry.tasteRec.main[0] };
    });
    const legends = members.filter((member) => member.legendary).length;
    assert.ok(legends <= 1, `${key} legendary limit`);
    assert.equal(roster.isZeroLegend, legends === 0, `${key} 0-legend filter`);
    if (roster.legendCount !== undefined) assert.equal(roster.legendCount, legends, `${key} legendCount`);
    return members;
  }

  const inversions = [];
  const windows = [];
  for (const [index, boss] of data.bosses.entries()) {
    assert.equal(boss.rotationOrder, index + 1, `#${boss.foeId} rotationOrder`);
    const baseId = game.FORMS.baseOf(boss.foeId);
    assert.ok(knownIds.has(baseId), `#${boss.foeId} unknown base species`);
    assert.equal(boss.baseId, baseId, `#${boss.foeId} baseId`);
    assert.deepEqual(Object.keys(boss.elites ?? {}), ELITE_TIERS, `#${boss.foeId} tiers`);

    const policy = targets[boss.foeId];
    assert.ok(policy, `Missing capture policy for #${boss.foeId}`);
    assert.equal(data.build, policy.build, `#${boss.foeId} build`);
    assert.equal(data.gameVersion, policy.version, `#${boss.foeId} gameVersion`);
    assert.equal(game.CONFIG.ELITE.CHROMA.CATCH, policy.catchRate, `#${boss.foeId} catchRate`);
    validateReward(game, boss);

    for (const [tier, bucket] of [['capture', boss.capture], ...Object.entries(boss.elites)]) {
      const label = `#${boss.foeId}/${tier}`;
      const capture = tier === 'capture';
      const elite = capture ? 1 : Number(tier);
      assert.ok(bucket, `${label} missing bucket`);
      assert.equal(bucket.elite, elite, `${label} elite`);
      if (!capture) {
        assert.ok(!Object.hasOwn(bucket, 'repeat'), `${label} unexpected repeat`);
        assert.ok(!bucket.mcap, `${label} unexpected mcap`);
        if (modern || elite === 1) assert.equal(bucket.trials, FINAL_EVAL_RUNS, `${label} trials`);
      }
      // The patch replaces only these two buckets; II–V keep their original schema.
      const spec = { zoneId: boss.foeId, foeId: boss.foeId, elite, chroma: 0, ...(capture ? { mcap: true } : {}) };
      const ctx = elite === 1 ? prepareLegendCandidates({ spec, elite, existingTop10: [] }) : null;
      const available = capture ? beforeRaidReward(game, boss.foeId, ctx.spec.legalPool)
        : ctx?.spec.legalPool ?? validationPool(game, knownIds, spec, data.schema);
      const excludedBase = !modern && !ctx ? baseId : undefined;
      function checkBuild(build, members, key) {
        const counts = validateBuild(build, members, steps, key, game);
        if (ctx) {
          const ids = members.map(m => m.id);
          assert.ok(ctx.eligible(ids, build.monBuilds), `${key} ineligible lineup`);
          assert.equal(evalTeamCostV2(ctx.metasFor(ids), build.monBuilds), build.costScore, `${key} measured cost`);
        }
        return counts;
      }
      const { top10, squads } = bucket;
      assert.ok(Array.isArray(top10) && top10.length >= 1 && top10.length <= 10, `${label} team count`);
      assert.equal(bucket.minCostScore, top10[0].costScore, `${label} minimum cost`);
      assert.equal(bucket.minCostSummary, top10[0].costSummary, `${label} minimum summary`);
      assert.equal(bucket.minTierKey, top10[0].tierKey, `${label} minimum tier key`);
      assert.equal(bucket.minTierLabel, top10[0].tierLabel, `${label} minimum tier label`);
      for (const [teamIndex, team] of top10.entries()) {
        const key = `${label} team #${teamIndex + 1}`;
        assert.equal(team.rank, teamIndex + 1, `${key} rank`);
        checkBuild(team, validateRoster(team, excludedBase, key, available), key);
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
        const members = validateRoster(squad, excludedBase, key, available);
        const compKey = [...squad.ids].sort((a, b) => a - b).join(',');
        assert.equal(squad.compKey, compKey, `${key} compKey`);
        assert.ok(!compKeys.has(compKey), `${key} duplicate compKey`);
        compKeys.add(compKey);

        const { variants } = squad;
        assert.ok(Array.isArray(variants) && variants.length >= 1 && variants.length <= MAX_VARIANTS_PER_SQUAD, `${key} variant count`);
        for (const [variantIndex, variant] of variants.entries()) {
          const variantKey = `${key} variant #${variantIndex + 1}`;
          assert.equal(variant.variantIdx, variantIndex + 1, `${variantKey} index`);
          let ordered = members;
          if (variant.orderIds !== undefined) {
            assert.ok(Array.isArray(variant.orderIds), `${variantKey} orderIds`);
            assert.deepEqual([...variant.orderIds].sort(), [...squad.ids].sort(), `${variantKey} orderIds`);
            ordered = variant.orderIds.map(id => members.find(m => m.id === id));
          }
          const { shiny, taste, rank } = checkBuild(variant, ordered, variantKey);
          assert.equal(variant.isZeroShiny, shiny === 0, `${variantKey} 0-shiny`);
          assert.equal(variant.isZeroTaste, taste === 0, `${variantKey} 0-taste`);
          assert.equal(variant.isZeroRank, rank === 0, `${variantKey} 0-rank`);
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
      if (ctx) assert.equal(bucket.minCostScore, Math.min(...squads.map(s => s.minCostScore)), `${label} minimum squad cost`);
      if (ctx) validateMeasurements(bucket, capture ? policy : undefined, core, label, windows);
      assertQuotaGroups(bucket, label, withPairs || elite === 1);
      stats.teams += top10.length;
      stats.squads += squads.length;
      if (capture) stats.captureBuckets++;
      else stats.buckets++;
    }
    // Do not compare 0.6.247's new first clear against a different engine's E2 search.
    const errors = findEliteCostInversions(boss.elites, game, '#'+boss.foeId, withPairs);
    inversions.push(...errors.filter(error => modern || !error.includes(': E1 (')));
  }
  windows.sort((a, b) => a.start - b.start);
  for (let i = 1; i < windows.length; i++) {
    const { start, n, ref } = windows[i - 1];
    assert.ok(start + n <= windows[i].start, `Overlapping verification windows: ${ref} and ${windows[i].ref}`);
  }
  assert.equal(stats.buckets, data.totalBuckets, 'actual bucket count');
  assert.equal(stats.captureBuckets, data.totalCaptureBuckets, 'actual capture bucket count');
  assert.ok(!inversions.length, `Elite cost monotonicity failed (${inversions.length}):\n${inversions.join('\n')}`);
  return stats;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { createEngine } = await import('../../sim/core/engine.mjs');
  const engine = await createEngine({ autoUpdate: false });
  engine.g.Game.load();
  console.log(validateMegaRaids(readData('mega-raid-challenges'), engine.g));
}
