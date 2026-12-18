import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { QUOTA_KEYS, matchesQuota, quotaGroups } from '../shared/challenge-quotas.mjs';
import { canUseLegendLineup, getChallengeLegendPool, getUnlockedLegendPool } from './legend-lineup-rules.mjs';
import { variantLineup } from '../shared/challenge-recommendations.mjs';
import { getCausalLegendPool } from '../../sim/core/pools.mjs';
import { shinyDexRegionOf } from './shiny-dex-helper.mjs';
import { CHALLENGE_SCHEMA, FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, NORMAL_MIN_WIN_RATE, tasteSteps } from './elite-frontier.mjs';

const ELITE_TIERS = ['1', '2', '3', '4', '5'];
const LEGACY_KEYS = ['zeroShiny', 'zeroRank', 'zeroTaste'];

// v4 added lineup checks and final trials. v5 added all six quota groups.
export function usesLineupRules(schema) {
  return schema === 4 || usesQuotaGroups(schema);
}

export function usesQuotaGroups(schema) {
  return schema === 5 || schema === 6 || schema === CHALLENGE_SCHEMA;
}

// Historical validation is not checkpoint compatibility. Only v6 assumed
// unlocked bodies in Normal; v4/v5 used causal prerequisites in every mode.
export function validationPool(game, knownIds, spec, schema) {
  if (!usesLineupRules(schema)) return knownIds;
  const pool = schema === 6 ? getUnlockedLegendPool :
    schema === CHALLENGE_SCHEMA ? getChallengeLegendPool : getCausalLegendPool;
  return new Set(pool(game, [...knownIds], spec));
}

export function assertQuotaGroups(bucket, label, required = true) {
  if (!required && !Object.hasOwn(bucket, 'quotaGroups')) return;
  assert.ok(Array.isArray(bucket.squads), `${label} squads`);
  assert.deepEqual(bucket.quotaGroups, quotaGroups(bucket.squads), `${label} quotaGroups`);
}

// Chapter raids also propagate frontier builds; tier propagation uses squad variants
// for each filter and the global frontier minimum for the unrestricted comparison.
export function categoryMinima(bucket, { withPairs = true, includeFrontier = false } = {}) {
  const keys = withPairs ? QUOTA_KEYS : LEGACY_KEYS;
  const costs = {
    all: bucket.minCostScore,
    zeroLegend: Infinity,
    steady80: Infinity,
    ...Object.fromEntries(keys.map(key => [key, Infinity]))
  };
  function record(roster, build) {
    const cost = build.costScore;
    if (includeFrontier) costs.all = Math.min(costs.all, cost);
    if (roster.isZeroLegend) costs.zeroLegend = Math.min(costs.zeroLegend, cost);
    if (build.winRate >= 80) costs.steady80 = Math.min(costs.steady80, cost);
    for (const key of keys) {
      if (cost < costs[key] && matchesQuota(key, build)) costs[key] = cost;
    }
  }
  if (includeFrontier) for (const team of bucket.top10) record(team, team);
  for (const squad of bucket.squads ?? []) {
    for (const variant of squad.variants) record(squad, variant);
  }
  return costs;
}

export function findEliteCostInversions(elites, _game, label, withPairs = true) {
  const minima = ELITE_TIERS.map(tier => categoryMinima(elites[tier], { withPairs }));

  const inversions = [];
  for (let index = 1; index < minima.length; index++) {
    // Only compare adjacent tiers with the same first-clear or farming objective.
    if (elites[ELITE_TIERS[index-1]].repeat?.minRate !== elites[ELITE_TIERS[index]].repeat?.minRate) continue;
    const lower = minima[index - 1];
    const higher = minima[index];
    for (const [category, cost] of Object.entries(higher)) {
      if (lower[category] <= cost) continue;
      const lowerCost = lower[category] === Infinity ? 'no eligible build' : lower[category];
      inversions.push(`${label} ${category}: E${ELITE_TIERS[index - 1]} (${lowerCost}) > E${ELITE_TIERS[index]} (${cost})`);
    }
  }
  return inversions;
}

function assertMonBuilds(ids, { monBuilds, shinyDexReqs }, key, game, dex, steps, legendLimit = 1) {
  assert.equal(monBuilds.length, 6, key);
  let legends = 0;
  let tasted = 0;
  let ranked = 0;
  let shinies = 0;
  const expectedReqs = {};
  for (const [slot, build] of monBuilds.entries()) {
    const id = ids[slot];
    const name = `${key} slot ${slot + 1} (#${id})`;
    const mon = game.Game.DEX[id];
    const legendary = Boolean(mon.legendary || mon.mythical);
    if (legendary) legends++;
    assert.ok(build.s === 0 || (build.s === 1 && !legendary), `${name} shiny`);
    if (build.s) shinies++;
    assert.ok(Number.isInteger(build.r) && build.r >= 0 && build.r <= 5, `${name} rank`);
    const step = steps[build.t];
    assert.ok(Number.isInteger(build.t) && step, `${name} taste level`);
    assert.equal(build.k, step.k, `${name} cubes`);
    assert.equal(build.pct, step.pct, `${name} taste percent`);
    const flavor = dex.get(id).tasteRec.main[0];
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
  }
  if (shinyDexReqs !== undefined) assert.deepEqual(shinyDexReqs, expectedReqs, `${key} shinyDexReqs`);
  assert.ok(legends <= legendLimit, `${key} legendary limit`);
  return { legends, tasted, ranked, shinies };
}

export function validateElites(data, game) {
  const modern = usesLineupRules(data.schema);
  const withPairs = usesQuotaGroups(data.schema);
  const knownIds = new Set(Object.keys(game.Game.DEX).map(Number));
  if (modern) assert.equal(data.bosses.length, 67, 'ordinary coverage');
  for (const boss of data.bosses) {
    assert.ok(Array.isArray(boss.normal?.top10), `#${boss.foeId} normal top10`);
    assertQuotaGroups(boss.normal, `#${boss.foeId} normal`, withPairs);
    // This entry point also runs without a separate shiny raid file.
    if (modern) {
      const available = validationPool(game, knownIds, {
        zoneId: boss.zoneId ?? boss.foeId, foeId: boss.foeId, elite: 0,
      }, data.schema);
      for (const row of [...boss.normal.top10, ...(boss.normal.squads ?? [])]) {
        const illegal = row.ids.filter(id => !available.has(id));
        assert.equal(illegal.length, 0, `#${boss.foeId} normal unavailable: ${illegal.join(',')}`);
      }
    }
    for (const team of boss.normal.top10) {
      assert.ok(Number.isFinite(team.winRate) && team.winRate >= NORMAL_MIN_WIN_RATE && team.winRate <= 100, `#${boss.foeId} normal team below minimum win rate`);
    }
  }
  if (data.schema === CHALLENGE_SCHEMA) {
    const rows = data.bosses.map(b => [b.foeId, b.normal, false, b.zoneId ?? b.foeId]);
    validateCaptureRows(rows, data, null, game);
  }
  const dex = new Map(JSON.parse(fs.readFileSync(new URL('../docs/.vitepress/data/pokedex-full.json', import.meta.url)))
    .list.map(mon => [mon.id, mon]));
  const steps = tasteSteps(game.TASTES);
  assert.equal(steps.length, 18, '17 taste levels plus bare');
  const bosses = data.bosses.filter(boss => boss.hasElite);
  const { ZONES, ROAM_ZONES } = game.LegendZones;
  // Use Normal Forme Deoxys (#386) for the rotating encounter's Elite guide.
  const expectedIds = new Set([...ZONES.filter(zone => !zone.noElite), ...ROAM_ZONES].map(zone => zone.id));
  assert.equal(expectedIds.size, 60, 'eligible Elite boss count');
  assert.equal(bosses.length, 60, 'published Elite boss count');
  assert.deepEqual(new Set(bosses.map(boss => boss.foeId)), expectedIds, 'published Elite boss IDs');
  const stats = {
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
  for (const boss of bosses) {
    assert.deepEqual(Object.keys(boss.elites), ELITE_TIERS, `${boss.foeId} tiers`);
    const rotation = modern && boss.foeId === 386 ? game.LegendZones.get(386).forms : null;
    const buckets = Object.entries(boss.elites).flatMap(([tier, bucket]) => {
      if (!rotation) return [[tier, boss.foeId, bucket]];
      assert.deepEqual(Object.keys(bucket.forms).map(Number).sort(), [...rotation].sort(), `#386/${tier} forms`);
      assertQuotaGroups(bucket, `${boss.foeId}/${tier} primary`, withPairs);
      return rotation.map(id => [tier, id, bucket.forms[id]]);
    });
    for (const [tier, foeId, bucket] of buckets) {
      const label = `${foeId}/${tier}`;
      if (modern) assert.equal(bucket.trials, FINAL_EVAL_RUNS, label);
      const available = validationPool(game, knownIds, {
        zoneId: boss.foeId, foeId, elite: Number(tier),
      }, data.schema);
      const teams = bucket.top10;
      assert.ok(teams.length > 0 && teams.length <= 10, `${label} team count`);
      assert.equal(bucket.minCostScore, teams[0].costScore, `${label} minimum`);
      assert.equal(bucket.minCostSummary, teams[0].costSummary, `${label} summary`);
      stats.buckets++;
      if (teams.some(team => team.isZeroLegend)) stats.zeroLegendBuckets++;
      for (const [index, team] of teams.entries()) {
        const key = `${label} #${index + 1}`;
        assert.equal(team.rank, index + 1, key);
        assert.ok(Number.isFinite(team.costScore) && team.costScore >= 0, `${key} cost`);
        assert.ok(Number.isFinite(team.winRate) && team.winRate > 0 && team.winRate <= 100, `${key} win rate`);
        if (modern) assert.ok(team.winRate >= 200 / FINAL_EVAL_RUNS, `${key} release threshold`);
        if (index) assert.ok(teams[index - 1].costScore < team.costScore && teams[index - 1].winRate < team.winRate, `${key} frontier`);
        assert.ok(team.ids.length === 6 && team.ids.every(id => available.has(id)) && canUseLegendLineup(game, team.ids), `${key} illegal team composition`);
        const { legends, tasted } = assertMonBuilds(team.ids, team, key, game, dex, steps);
        assert.equal(team.isZeroLegend, legends === 0, `${key} 0-legend filter`);
        stats.slots += 6;
        stats.tasted += tasted;
        stats.teams++;
      }

      assertQuotaGroups(bucket, label, withPairs);
      if (bucket.squads) {
        const squads = bucket.squads;
        assert.ok(squads.length >= 1 && squads.length <= MAX_SQUADS_PER_BUCKET, `${label} squad count`);
        const seenComp = new Set();
        let hasZS = false;
        let hasZeroTaste = false;
        let hasZeroRank = false;
        let has80 = false;
        let hasZL = false;
        for (const [si, sq] of squads.entries()) {
          const skey = `${label} squad#${si + 1}`;
          assert.equal(sq.rank, si + 1, skey);
          assert.ok(sq.ids.length === 6 && sq.ids.every(id => available.has(id)) && canUseLegendLineup(game, sq.ids), `${skey} illegal team composition`);
          const expectedComp = [...sq.ids].sort((a, b) => a - b).join(',');
          assert.equal(sq.compKey, expectedComp, `${skey} compKey`);
          assert.ok(!seenComp.has(sq.compKey), `${skey} duplicate compKey`);
          seenComp.add(sq.compKey);
          assert.ok(sq.variants.length >= 1 && sq.variants.length <= MAX_VARIANTS_PER_SQUAD, `${skey} variant count`);

          let sqZeroShiny = false;
          let sqZeroTaste = false;
          let sqZeroRank = false;
          let sqMaxWr = 0;
          for (const [vi, v] of sq.variants.entries()) {
            const vkey = `${skey} v#${vi + 1}`;
            assert.equal(v.variantIdx, vi + 1, vkey);
            assert.ok(Number.isFinite(v.costScore) && v.costScore >= 0, `${vkey} cost`);
            assert.ok(Number.isFinite(v.winRate) && v.winRate > 0 && v.winRate <= 100, `${vkey} win rate`);
            if (modern) assert.ok(v.winRate >= 200 / FINAL_EVAL_RUNS, `${vkey} release threshold`);
            const { legends, tasted, ranked, shinies } = assertMonBuilds(sq.ids, v, vkey, game, dex, steps);
            assert.equal(sq.isZeroLegend, legends === 0, `${vkey} 0-legend`);
            assert.equal(v.isZeroShiny, shinies === 0, `${vkey} 0-shiny`);
            if ('isZeroTaste' in v) assert.equal(v.isZeroTaste, tasted === 0, `${vkey} 0-taste`);
            if ('isZeroRank' in v) assert.equal(v.isZeroRank, ranked === 0, `${vkey} 0-rank`);
            if (shinies === 0) sqZeroShiny = true;
            if (tasted === 0) sqZeroTaste = true;
            if (ranked === 0) sqZeroRank = true;
            if (v.winRate > sqMaxWr) sqMaxWr = v.winRate;
            stats.variants++;
          }
          assert.equal(sq.hasZeroShiny, sqZeroShiny, `${skey} hasZeroShiny`);
          if ('hasZeroTaste' in sq) assert.equal(sq.hasZeroTaste, sqZeroTaste, `${skey} hasZeroTaste`);
          if ('hasZeroRank' in sq) assert.equal(sq.hasZeroRank, sqZeroRank, `${skey} hasZeroRank`);
          assert.equal(sq.maxWinRate, sqMaxWr, `${skey} maxWinRate`);
          if (sqZeroShiny) hasZS = true;
          if (sqZeroTaste) hasZeroTaste = true;
          if (sqZeroRank) hasZeroRank = true;
          if (sqMaxWr >= 80) has80 = true;
          if (sq.isZeroLegend) hasZL = true;
          stats.squads++;
        }
        if (hasZS) stats.zeroShinyBuckets++;
        if (hasZeroTaste) stats.zeroTasteBuckets++;
        if (hasZeroRank) stats.zeroRankBuckets++;
        if (has80) stats.steady80Buckets++;
        if (hasZL) stats.squadZeroLegendBuckets++;
      }
    }
    inversions.push(...findEliteCostInversions(boss.elites, game, `#${boss.foeId}`, withPairs));
    if (rotation && withPairs) {
      for (const foeId of rotation) {
        const tiers = Object.fromEntries(ELITE_TIERS.map(tier => [tier, boss.elites[tier].forms[foeId]]));
        inversions.push(...findEliteCostInversions(tiers, game, `#${foeId}`));
      }
    }
  }
  assert.ok(!inversions.length, `Elite cost monotonicity failed (${inversions.length}):\n${inversions.join('\n')}`);
  return stats;
}

export function validateCaptureBuckets(legacyNormal, chroma, legend, mega, game) {
  const modern = usesLineupRules(chroma.schema);
  const modernLegend = usesLineupRules(legend.schema);
  const expected = [...legend.bosses.filter(b => b.hasElite), ...mega.bosses].map(b => String(b.foeId));
  assert.deepEqual(Object.keys(chroma.bosses).sort(), expected.sort(), 'Shiny Raid Boss coverage');
  assert.equal(chroma.build, legend.build);
  assert.equal(chroma.build, mega.build);
  assert.equal(chroma.catchRate, game.CONFIG.ELITE.CHROMA.CATCH);
  // Old normal lists also contain bare rankings without capture trial data.
  const normals = legend.bosses.filter(boss => modernLegend || boss.normal?.trials != null ||
    (legacyNormal && boss.normal === legacyNormal)).map(boss => [boss.foeId, boss.normal, false, boss.zoneId ?? boss.foeId]);
  const shiny = Object.entries(chroma.bosses).flatMap(([id, bucket]) => {
    const forms = modern && game.LegendZones.get(Number(id))?.forms;
    if (!forms || forms.length < 2) return [[Number(id), bucket, true]];
    assert.deepEqual(Object.keys(bucket.forms).map(Number).sort(), [...forms].sort(), `#${id} shiny forms`);
    assertQuotaGroups(bucket, `chroma #${id} primary`, usesQuotaGroups(chroma.schema));
    return forms.map(foeId => [foeId, bucket.forms[foeId], true, Number(id)]);
  });
  return validateCaptureRows([...normals, ...shiny], legend, chroma, game);
}

// The standalone legend validator must enforce the same Normal checks before publication.
function validateCaptureRows(rows, legend, chroma, game) {
  const dex = new Map(JSON.parse(fs.readFileSync(new URL('../docs/.vitepress/data/pokedex-full.json', import.meta.url)))
    .list.map(mon => [mon.id, mon]));
  const knownIds = new Set(Object.keys(game.Game.DEX).map(Number));
  const steps = tasteSteps(game.TASTES);
  const stats = { buckets: 0, qualified: 0, frontier: 0, squads: 0, variants: 0 };
  for (const [foe, bucket, isChroma, zoneId = foe] of rows) {
    const label = `${isChroma ? 'chroma' : 'normal'} #${foe}`;
    assert.equal(bucket.elite, isChroma ? 5 : 0, label);
    assert.equal(bucket.chromaPhase, isChroma ? 2 : undefined, label);
    assert.equal(bucket.trials, FINAL_EVAL_RUNS, label);
    assert.ok(Number.isInteger(bucket.testedBuilds) && bucket.testedBuilds > 0, label);
    assert.ok(Number.isInteger(bucket.bossHp) && bucket.bossHp > 0, label);
    assert.ok(Number.isInteger(bucket.bestTestedWinRate) && bucket.bestTestedWinRate >= 0 && bucket.bestTestedWinRate <= 100, label);
    assert.equal(bucket.top10.length > 0, bucket.bestTestedWinRate >= NORMAL_MIN_WIN_RATE, label);
    assert.equal(bucket.top10.at(-1)?.winRate ?? bucket.bestTestedWinRate, bucket.bestTestedWinRate, label);
    assert.equal(bucket.minCostScore, bucket.top10[0]?.costScore ?? 0, label);
    assert.ok(bucket.top10.length <= 10 && bucket.squads.length <= MAX_SQUADS_PER_BUCKET, label);
    assert.equal(Boolean(bucket.squads.length), Boolean(bucket.top10.length), label);
    const schema = isChroma ? chroma.schema : legend.schema;
    const modernBucket = usesLineupRules(schema);
    assertQuotaGroups(bucket, label, usesQuotaGroups(schema));
    const available = validationPool(game, knownIds, {
      zoneId, foeId: foe, elite: bucket.elite, chroma: bucket.chromaPhase,
    }, schema);
    const validateBuild = (ids, build, key) => {
      assert.ok(ids.length === 6 && ids.every(id => available.has(id)) && canUseLegendLineup(game, ids, { elite: isChroma, builds: build.monBuilds }), `${key} illegal team`);
      const base = id => game.FORMS.baseOf(id) ?? id;
      if (!modernBucket) assert.ok(ids.every(id => base(id) !== base(foe)), `${key} contains target`);
      assert.ok(ids.filter(id => game.FORMS.isMega(id)).length <= 1, `${key} Mega limit`);
      assert.ok(Number.isInteger(build.winRate) && build.winRate >= NORMAL_MIN_WIN_RATE && build.winRate <= bucket.bestTestedWinRate, `${key} release threshold`);
      assert.ok(Number.isFinite(build.costScore) && build.costScore >= bucket.minCostScore, `${key} cost`);
      if (isChroma && modernBucket) {
        const chance = chroma.catchRate * (build.winRate / 100);
        assert.ok(Number.isFinite(build.avgSteps) && build.avgSteps > 0, `${key} average steps`);
        assert.equal(build.capture.expectedRuns, 1 / chance, key);
        assert.equal(build.capture.expectedSteps, (build.avgSteps + build.winRate / 100 - chance) / chance, key);
        assert.equal(build.capture.expectedSeconds, build.capture.expectedSteps * game.CONFIG.ACTION_MS / 1000, key);
      }
      return assertMonBuilds(ids, build, key, game, dex, steps, isChroma ? 1 : 6);
    };
    for (const [i, team] of bucket.top10.entries()) {
      assert.equal(team.rank, i + 1, label);
      if (i) assert.ok(bucket.top10[i - 1].costScore < team.costScore && bucket.top10[i - 1].winRate < team.winRate, `${label} global Pareto`);
      assert.equal(team.isZeroLegend, validateBuild(team.ids, team, `${label} frontier ${i + 1}`).legends === 0, label);
    }
    const normalV7 = !isChroma && schema === CHALLENGE_SCHEMA;
    if (normalV7) {
      assert.ok(Array.isArray(bucket.rawTop10) && bucket.rawTop10.length <= 10, `${label} rawTop10`);
      for (const [i, team] of bucket.rawTop10.entries()) {
        assert.equal(team.rank, i + 1, label);
        const counts = validateBuild(team.ids, team, `${label} raw ${i + 1}`);
        assert.equal(counts.tasted + counts.ranked + counts.shinies, 0, `${label} raw build`);
      }
    }
    const seen = new Set();
    for (const [i, squad] of bucket.squads.entries()) {
      const key = `${label} squad ${i + 1}`;
      assert.equal(squad.rank, i + 1, key);
      assert.equal(squad.compKey, [...squad.ids].sort((a, b) => a - b).join(','), key);
      assert.ok(!seen.has(squad.compKey), key);
      seen.add(squad.compKey);
      assert.ok(squad.variants.length && squad.variants.length <= MAX_VARIANTS_PER_SQUAD, key);
      for (const [vi, variant] of squad.variants.entries()) {
        assert.equal(variant.variantIdx, vi + 1, key);
        const ids = variantLineup(squad.ids, variant, normalV7);
        assert.ok(ids, `${key}/${vi + 1} invalid order`);
        const { legends, tasted, ranked, shinies } = validateBuild(ids, variant, `${key}/${vi + 1}`);
        assert.equal(squad.isZeroLegend, legends === 0, key);
        assert.equal(variant.isZeroTaste, tasted === 0, key);
        assert.equal(variant.isZeroRank, ranked === 0, key);
        assert.equal(variant.isZeroShiny, shinies === 0, key);
      }
      assert.equal(squad.hasZeroTaste, squad.variants.some(v => v.isZeroTaste), key);
      assert.equal(squad.hasZeroRank, squad.variants.some(v => v.isZeroRank), key);
      assert.equal(squad.hasZeroShiny, squad.variants.some(v => v.isZeroShiny), key);
      assert.equal(squad.maxWinRate, Math.max(...squad.variants.map(v => v.winRate)), key);
      assert.equal(squad.minCostScore, Math.min(...squad.variants.map(v => v.costScore)), key);
      stats.variants += squad.variants.length;
    }
    stats.buckets++;
    stats.qualified += Number(Boolean(bucket.top10.length));
    stats.frontier += bucket.top10.length;
    stats.squads += bucket.squads.length;
  }
  return stats;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { createEngine } = await import('../../sim/core/engine.mjs');
  const engine = await createEngine({ autoUpdate: false });
  const data = JSON.parse(fs.readFileSync(new URL('../docs/.vitepress/data/legend-challenges.json', import.meta.url)));
  console.log(validateElites(data, engine.g));
  const capturePath = new URL('../docs/.vitepress/data/legend-capture-challenges.json', import.meta.url);
  if (fs.existsSync(capturePath)) {
    const capture = JSON.parse(fs.readFileSync(capturePath));
    const mega = JSON.parse(fs.readFileSync(new URL('../docs/.vitepress/data/mega-raid-challenges.json', import.meta.url)));
    console.log('Capture', validateCaptureBuckets(undefined, capture, data, mega, engine.g));
  }
}
