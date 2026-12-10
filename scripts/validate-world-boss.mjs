import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEngine } from '../../sim/core/engine.mjs';
import { TASTE_CONFIG_VERSION, getTasteProfile } from '../../sim/core/taste-config.mjs';
import { tasteSteps } from './elite-frontier.mjs';

const dataDir = new URL('../docs/.vitepress/data/', import.meta.url);
const readData = (file) => JSON.parse(fs.readFileSync(new URL(file, dataDir), 'utf8'));
const output = readData('world-boss.json');
const dexPages = new Map(readData('pokedex-full.json').list.map((entry) => [entry.id, entry]));
const meta = readData('meta.json');
const eng = await createEngine({ autoUpdate: false, indexStoryForSimulation: true });
const g = eng.g;
g.Game.load();

const pools = ['legend', 'nonLegend', 'sinnohNonLegend'];
const shieldTiers = ['r0', 's0', 'r1', 'r2', 'r5'];
const captureTiers = ['r0', 't20', 'r2', 'r5'];
const shieldLabels = ['裸 R0', '异色 R0', '闪·R1', '闪·R2', '闪·R5'];
const captureLabels = ['裸 R0', '单味+20% R0', '闪·单味 R2', '闪·单味 R5'];
const shieldMetrics = {
  expectedDmg: [1, 0.5], minDmg: [1, 0], maxDmg: [1, 1], boost15Dmg: [1.5, 0.5], boost20Dmg: [2, 0.5]
};
const gemCosts = [100, 170, 340, 1000, 1000, 5000];
const captureShinyDexStep = 10;
const steps = tasteSteps(g.TASTES);
const zone = g.LegendZones.get(493);
const cfg = g.CONFIG.WORLDBOSS;
const dex = (id) => g.Game.DEX[id];
const isLegend = (id) => Boolean(dex(id).legendary || dex(id).mythical);
const baseOf = (id) => g.FORMS.baseOf(id) ?? id;
const isSinnoh = (id) => baseOf(id) <= 493;
const maxOff = (id) => Math.max(dex(id).stats.atk, dex(id).stats.spa);
const offStat = (id) => dex(id).stats.atk >= dex(id).stats.spa ? 'atk' : 'spa';
const sum = (values) => values.reduce((total, value) => total + value, 0);
const sameList = (actual, expected, label) => assert.deepEqual(actual, Array.from(expected), label);
const zhTypes = (types) => Array.from(types, (type) => meta.types[type].zh);
const unique = (items, label) => assert.equal(new Set(items).size, items.length, label);

function shape(row, keys, label) {
  assert(row && typeof row === 'object' && !Array.isArray(row), label);
  for (const key of keys.split(' ')) {
    assert(Object.hasOwn(row, key) && row[key] !== undefined, `${label}.${key} missing`);
    const value = row[key];
    if (Array.isArray(value) || typeof value === 'string') assert(value.length, `${label}.${key} empty`);
  }
}

function validId(id) {
  const entry = dex(id);
  return Number.isInteger(id) && entry && id !== 493 && baseOf(id) !== 493 && id < 90000
    && !g.SPECIALS.has(id) && !g.FORMS?.isMega?.(id) && !entry.isUnown && Math.floor(id / 100) !== 201 && baseOf(id) <= 649
    && (!g.EVOLUTIONS[id]?.length || isLegend(id));
}

const validIds = Object.values(g.Game.DEX).map(({ id }) => id).filter(validId);

function monInfo(row, label) {
  shape(row, 'id nameZh types typesZh isLegend sinnohAccessible', label);
  assert(validId(row.id), `${label} illegal ID ${row.id}`);
  assert.equal(row.nameZh, eng.getMonName(row.id), label);
  sameList(row.types, dex(row.id).types, label);
  sameList(row.typesZh, zhTypes(row.types), label);
  assert.equal(row.isLegend, isLegend(row.id), label);
  assert.equal(row.sinnohAccessible, isSinnoh(row.id), label);
}

function formationLegal(ids) {
  const single = ids.map((id) => g.FORMS.single(id)).filter(Boolean);
  return new Set(single).size === single.length && !g.CONFIG.TEAM_APART.some(([id, others]) =>
    ids.includes(id) && others.some((other) => ids.includes(other)));
}

function checkTeam(team, pool, label, capture = false, legendCap = 6) {
  shape(team, 'ids namesZh isLegendFlags', label);
  assert.equal(team.ids.length, cfg.TEAM, label);
  unique(team.ids, label);
  for (const id of team.ids) {
    assert(validId(id), `${label} illegal ID ${id}`);
    if (pool !== 'legend') assert(!isLegend(id), `${label} legendary ${id}`);
    if (pool === 'sinnohNonLegend') assert(isSinnoh(id), `${label} post-Sinnoh ${id}`);
  }
  assert(formationLegal(team.ids), `${label} FORMS.single or TEAM_APART`);
  sameList(team.namesZh, team.ids.map(eng.getMonName), label);
  sameList(team.isLegendFlags, team.ids.map(isLegend), label);
  if (capture) {
    unique(team.ids.map((id) => g.Game.candyFamily(id)), `${label} duplicate candy family`);
    unique(team.ids.map((id) => g.Game.beingOf(g.Game.makeMon(id, 100, { shiny: false }))), `${label} duplicate being`);
    assert.equal(team.sinnohAccessible, team.ids.every(isSinnoh), label);
    assert(team.isLegendFlags.filter(Boolean).length <= legendCap, `${label} legendary limit`);
  }
}

function shieldMon(id, tier) {
  const shiny = !isLegend(id) && tier !== 'r0';
  const mon = g.Game.makeMon(id, 100, { shiny });
  mon.rank = tier === 's0' ? 0 : Number(tier[1]);
  assert(!isLegend(id) || !mon.shiny);
  return mon;
}

function greedyDamage(ranked, tier) {
  const groups = [ranked.slice(0, 6), ranked.slice(6, 12), ranked.slice(12, 18)];
  const queue = [groups];
  const seen = new Set([groups.flat().join(',')]);
  for (const teams of queue) {
    const broken = teams.findIndex((ids) => !formationLegal(ids));
    if (broken < 0) return sum(teams.map((ids) => g.WorldBoss.plan(ids.map((id) => shieldMon(id, tier)), 1, 0.5).dmg));
    for (const [otherIndex, other] of teams.entries()) {
      if (otherIndex === broken) continue;
      for (const [left, leftId] of teams[broken].entries()) {
        for (const [right, rightId] of other.entries()) {
          const next = teams.map((ids) => [...ids]);
          next[broken][left] = rightId;
          next[otherIndex][right] = leftId;
          const signature = next.map((ids) => [...ids].sort((first, second) => first - second)).flat().join(',');
          if (seen.has(signature)) continue;
          seen.add(signature);
          queue.push(next);
        }
      }
    }
  }
  assert.fail(`No legal greedy repair for ${tier}`);
}

function checkTierLabels(actual, keys, labels, location) {
  assert.deepEqual(actual, keys.map((key, index) => ({ key, label: labels[index] })), location);
}

function validateShield(shield) {
  shape(shield, 'tierLabels pools arceusPower powerRanking', 'shield');
  checkTierLabels(shield.tierLabels, shieldTiers, shieldLabels, 'shield.tierLabels');
  shape(shield.pools, pools.join(' '), 'shield.pools');
  shape(shield.arceusPower, shieldTiers.join(' '), 'shield.arceusPower');
  const power = new Map(validIds.map((id) => [id, Object.fromEntries(shieldTiers.map((tier) => [
    tier, g.WorldBoss.power(shieldMon(id, tier))
  ]))]));
  const being = new Map(validIds.map((id) => [id, g.Game.beingOf(shieldMon(id, 'r0'))]));
  const rankUnique = (ids, compare, limit) => Array.from(new Map(ids.slice().sort(compare).reverse()
    .map((id) => [being.get(id), id])).values()).sort(compare).slice(0, limit);
  const compareRanking = (left, right) => power.get(right).r2 - power.get(left).r2
    || power.get(right).r0 - power.get(left).r0 || left - right;
  sameList(shield.powerRanking.map(({ id }) => id), rankUnique(validIds, compareRanking, 60), 'shield.powerRanking order');
  for (const row of shield.powerRanking) {
    monInfo(row, `powerRanking ${row.id}`);
    shape(row, 'region atk spa maxOff offStat pow', `powerRanking ${row.id}`);
    assert.equal(row.region, dexPages.get(row.id).region);
    assert.equal(row.atk, dex(row.id).stats.atk);
    assert.equal(row.spa, dex(row.id).stats.spa);
    assert.equal(row.maxOff, maxOff(row.id));
    assert.equal(row.offStat, offStat(row.id));
    assert.deepEqual(row.pow, power.get(row.id));
  }
  for (const tier of shieldTiers) {
    assert.equal(shield.arceusPower[tier], g.WorldBoss.power(shieldMon(493, tier)), `Arceus ${tier}`);
  }
  const metricKeys = Object.keys(shieldMetrics);
  const totals = metricKeys.map((key) => `total${key[0].toUpperCase()}${key.slice(1)}`);
  for (const pool of pools) {
    shape(shield.pools[pool], shieldTiers.join(' '), `shield.pools.${pool}`);
    for (const tier of shieldTiers) {
      const label = `shield ${pool} ${tier}`;
      const entry = shield.pools[pool][tier];
      shape(entry, `${totals.join(' ')} greedyTotalDmg rebalanceGain teams`, label);
      assert.equal(entry.teams.length, cfg.PER_DAY, label);
      const eligible = validIds.filter((id) => pool === 'legend' || (!isLegend(id) && (pool !== 'sinnohNonLegend' || isSinnoh(id))));
      const ranking = rankUnique(eligible, (left, right) =>
        power.get(right)[tier] - power.get(left)[tier] || maxOff(right) - maxOff(left) || left - right, 18);
      const allIds = entry.teams.flatMap(({ ids }) => ids);
      unique(allIds.map((id) => being.get(id)), `${label} duplicate being across teams`);
      sameList([...allIds].sort(), [...ranking].sort(), `${label} top 18`);
      assert.equal(entry.greedyTotalDmg, greedyDamage(ranking, tier), `${label} greedy`);
      assert(entry.totalExpectedDmg >= entry.greedyTotalDmg, label);
      assert.equal(entry.rebalanceGain, entry.totalExpectedDmg - entry.greedyTotalDmg, `${label} gain`);
      for (const [index, team] of entry.teams.entries()) {
        checkTeam(team, pool, `${label} team ${index + 1}`);
        shape(team, `teamNo powers maxOffs offStats sumPower durSec ${metricKeys.join(' ')}`, label);
        assert.equal(team.teamNo, index + 1, label);
        if (index) assert(entry.teams[index - 1].expectedDmg >= team.expectedDmg, `${label} order`);
        const mons = team.ids.map((id) => shieldMon(id, tier));
        const powers = mons.map(g.WorldBoss.power);
        sameList(team.powers, powers, label);
        sameList(team.maxOffs, team.ids.map(maxOff), label);
        sameList(team.offStats, team.ids.map(offStat), label);
        assert.equal(team.sumPower, sum(powers), label);
        assert.equal(team.durSec, g.WorldBoss.duration(mons), label);
        for (const [key, [boost, rng]] of Object.entries(shieldMetrics)) {
          assert.equal(team[key], g.WorldBoss.plan(mons, boost, rng).dmg, `${label} ${key}`);
        }
      }
      for (const [index, key] of metricKeys.entries()) {
        assert.equal(entry[totals[index]], sum(entry.teams.map((team) => team[key])), `${label} ${totals[index]}`);
      }
    }
  }
}

function captureStats(row, label, speed = false) {
  shape(row, `winRate avgTurns avgKo expectedBattles100 expectedTurns100${speed ? ' minTurns maxTurns' : ''}`, label);
  assert(Number.isInteger(row.winRate) && row.winRate >= 0 && row.winRate <= 100, label);
  assert(Number.isFinite(row.avgTurns) && row.avgTurns > 0, label);
  assert(Number.isFinite(row.avgKo) && row.avgKo >= 0 && row.avgKo <= cfg.TEAM, label);
  assert.equal(row.avgKo, +row.avgKo.toFixed(2), label);
  if (speed) {
    assert(Number.isInteger(row.minTurns) && Number.isInteger(row.maxTurns) && row.minTurns <= row.avgTurns
      && row.avgTurns <= row.maxTurns, label);
  }
  const probability = row.winRate / 100;
  assert.equal(row.expectedBattles100, probability ? Math.round(100 / probability) : null, label);
  assert.equal(row.expectedTurns100, probability ? Math.round(100 * row.avgTurns / probability) : null, label);
}

function captureProfile(id) {
  return getTasteProfile(id, dexPages.has(id) ? dexPages : g.Game.DEX);
}

function checkBuild(build, id, label) {
  shape(build, 's t k pct r flavorZh lbl', label);
  assert(build.s === 0 || (build.s === 1 && !isLegend(id)), `${label} shininess`);
  assert(Number.isInteger(build.t) && build.t >= 0 && build.t < steps.length, `${label} taste`);
  assert(Number.isInteger(build.r) && build.r >= 0 && build.r <= g.CONFIG.UNDERGROUND.RANK_MAX, `${label} rank`);
  assert.equal(build.k, steps[build.t].k, label);
  assert.equal(build.pct, steps[build.t].pct, label);
  assert.equal(build.flavorZh, captureProfile(id).flavorZh, label);
  const gem = isLegend(id) ? 1000 : gemCosts[g.Game.tierIndex(id)];
  return build.s * 1200 + (build.t > 0 ? 20 + (build.t - 1) * 6 : 0) + build.r * gem * 10;
}

async function replay(ids, builds, expected, label) {
  const team = ids.map((id, index) => {
    const { s, t, r } = builds[index];
    const { boost, penalty } = captureProfile(id);
    const step = steps[t];
    return { id, level: 100, shiny: Boolean(s), rank: r,
      taste: t > 0 ? { h: penalty, up: { [boost]: step.n }, sw: {}, n: step.k } : undefined };
  });
  const result = await eng.simulate({ mode: 'zone', target: 493, elite: 0, runs: 100, seed: 20260493, team, env: { shinyDex: captureShinyDexStep } });
  assert.equal(result.winRate, expected.winRate, `${label} winRate`);
  assert.equal(result.avgTurns, expected.avgTurns, `${label} avgTurns`);
  assert.equal(result.sampleMeter.bossHp, output.capture.boss.hp, `${label} boss HP`);
}

async function validateCapture(capture) {
  shape(capture, 'boss tierLabels costFrontier speedTeams counterPool plates', 'capture');
  checkTierLabels(capture.tierLabels, captureTiers, captureLabels, 'capture.tierLabels');
  shape(capture.speedTeams, pools.join(' '), 'capture.speedTeams');
  shape(capture.costFrontier, pools.join(' '), 'capture.costFrontier');
  const boss = capture.boss;
  shape(boss, 'id nameZh types typesZh level hp hpMult powerMult zoneZh zoneEn weak2x immune burst keyMoves', 'capture.boss');
  assert.equal(boss.id, 493);
  assert.equal(boss.nameZh, eng.getMonName(493));
  assert.equal(boss.level, zone.level);
  assert.equal(boss.hp, 15356);
  assert.equal(boss.hpMult, zone.hp);
  assert.equal(boss.powerMult, zone.power);
  assert.equal(boss.zoneZh, g.I18N['zh-Hans'][zone.zone]);
  assert.equal(boss.zoneEn, g.I18N.en[zone.zone]);
  sameList(boss.types, dex(493).types, 'boss types');
  sameList(boss.typesZh, zhTypes(boss.types), 'boss typesZh');
  const effectiveness = (attack) => boss.types.reduce((total, type) => total * (g.TYPE_CHART[attack][type] ?? 1), 1);
  sameList(boss.weak2x, zhTypes(Object.keys(g.TYPE_CHART).filter((type) => effectiveness(type) === 2)), 'boss weaknesses');
  sameList(boss.immune, zhTypes(Object.keys(g.TYPE_CHART).filter((type) => effectiveness(type) === 0)), 'boss immunities');
  assert.equal(boss.burst.key, zone.burst);
  const keys = ['future-sight', 'earth-power', 'hyper-voice', 'extreme-speed', 'hyper-beam', 'swift', 'seismic-toss'];
  const categoryLabel = { phys: '物攻', spec: '特攻', status: '变化' };
  sameList(boss.keyMoves.map(({ key }) => key), keys, 'boss moves');
  for (const [index, move] of [boss.burst, ...boss.keyMoves].entries()) {
    shape(move, `key nameZh type typeZh cat power${index ? ' noteZh' : ''}`, `boss move ${move.key}`);
    const actual = g.MOVES[move.key];
    assert(g.Game.DEX[493].learn.some(([level, key]) => level <= zone.level && key === move.key));
    assert.equal(move.nameZh, eng.getMoveName(move.key));
    assert.equal(move.type, actual.type);
    assert.equal(move.typeZh, meta.types[actual.type].zh);
    assert.equal(move.cat, categoryLabel[actual.cat]);
    assert.equal(move.power, g.Game.movePower(move.key) || actual.power);
    if (index) assert(['常规', '动态反击常见', '狂暴全体'].includes(move.noteZh));
  }
  assert.equal(capture.counterPool.length, 16);
  unique(capture.counterPool.map(({ id }) => id), 'counter IDs');
  for (const [index, row] of capture.counterPool.entries()) {
    monInfo(row, `counter ${row.id}`);
    shape(row, 'flavorZh roleZh roleEn soloScore', `counter ${row.id}`);
    assert.equal(row.flavorZh, captureProfile(row.id).flavorZh);
    assert(Number.isFinite(row.soloScore) && row.soloScore > 0);
    if (index) assert(row.soloScore <= capture.counterPool[index - 1].soloScore);
  }
  const plateEntries = Object.entries(g.CONFIG.UNDERGROUND.LOOT.PLATES);
  assert.equal(capture.plates.length, plateEntries.length);
  unique(capture.plates.map(({ formId }) => formId), 'plate forms');
  for (const [type, french] of plateEntries) {
    const row = capture.plates.find(({ type: current }) => current === type);
    shape(row, 'plateKey plateFr plateZh plateEn formId type typeZh', `plate ${type}`);
    assert.equal(row.plateKey, `plate-${type}`);
    assert.equal(row.plateFr, french);
    assert.equal(row.plateZh, g.I18N['zh-Hans'][french]);
    assert.equal(row.plateEn, g.I18N.en[french]);
    assert.equal(row.formId, g.FORMS.plateForm(type));
    assert.equal(dex(row.formId).types[0], type);
    assert.equal(row.typeZh, meta.types[type].zh);
  }
  for (const pool of pools) {
    const frontier = capture.costFrontier[pool];
    assert(frontier.length >= 4 && frontier.length <= 8, `${pool} frontier length`);
    for (const [index, entry] of frontier.entries()) {
      const label = `${pool} frontier ${index + 1}`;
      shape(entry, 'rank isZeroLegend sinnohAccessible costScore costSummary monBuilds', label);
      checkTeam(entry, pool, label, true, pool === 'legend' ? 1 : 0);
      captureStats(entry, label);
      assert.equal(entry.rank, index + 1, label);
      assert.equal(entry.isZeroLegend, !entry.isLegendFlags.some(Boolean), label);
      assert.equal(entry.monBuilds.length, entry.ids.length, label);
      assert.equal(entry.costScore, sum(entry.monBuilds.map((build, slot) => checkBuild(build, entry.ids[slot], `${label} slot ${slot + 1}`))), label);
      if (index) {
        assert(entry.costScore > frontier[index - 1].costScore, `${label} costScore order`);
        assert(entry.winRate > frontier[index - 1].winRate, `${label} winRate order`);
      }
    }
    const speed = capture.speedTeams[pool];
    shape(speed, 'flavors sinnohAccessible tiers', `${pool} speed`);
    shape(speed.tiers, captureTiers.join(' '), `${pool} speed tiers`);
    checkTeam(speed, pool, `${pool} speed`, true);
    sameList(speed.flavors, speed.ids.map((id) => captureProfile(id).flavorZh), `${pool} speed flavors`);
    for (const tier of captureTiers) captureStats(speed.tiers[tier], `${pool} speed ${tier}`, true);
    const speedBuilds = speed.ids.map((id) => ({ s: Number(!isLegend(id)), t: steps.length - 1, r: 2 }));
    await replay(speed.ids, speedBuilds, speed.tiers.r2, `${pool} speed R2`);
    for (const entry of [frontier[0], frontier.at(-1)]) {
      await replay(entry.ids, entry.monBuilds, entry, `${pool} frontier ${entry.rank}`);
    }
    console.log(`PASS capture ${pool} · ${frontier.length} frontier steps · 3 deterministic replays`);
  }
}

function validateMechanics(mechanics) {
  const fromEngine = {
    unlockRegion: cfg.UNLOCK, unlockZh: '通关神奥联盟', shieldDays: cfg.SHIELD_DAYS, captureHours: cfg.CAPTURE_H,
    perDay: cfg.PER_DAY, teamSize: cfg.TEAM, bars: cfg.BARS, fallDays: cfg.FALL_DAYS, runS: cfg.RUN_S, refPower: cfg.REF,
    runExp: cfg.RUN_EXP, minS: cfg.MIN_S, maxS: cfg.MAX_S,
    capPowerThreshold: +(cfg.REF * (cfg.MAX_S / cfg.RUN_S) ** (1 / cfg.RUN_EXP)).toFixed(2),
    spread: cfg.SPREAD, boostThresholds: JSON.parse(JSON.stringify(cfg.BOOST)), catchRate: cfg.CATCH,
    catchExpectedWins: 1 / cfg.CATCH, offlineHours: g.CONFIG.OFFLINE_MAX_MS / 3600000,
    plateCount: Object.keys(g.CONFIG.UNDERGROUND.LOOT.PLATES).length, totalForms: g.FORMS.formsOf(493).length
  };
  shape(mechanics, `${Object.keys(fromEngine).join(' ')} scheduleZh catchP50Wins catchP90Wins catchP95Wins`, 'mechanics');
  for (const [key, value] of Object.entries(fromEngine)) assert.deepEqual(mechanics[key], value, `mechanics.${key}`);
  for (const pct of [50, 90, 95]) {
    const attempts = mechanics[`catchP${pct}Wins`];
    assert(Number.isInteger(attempts) && 1 - (1 - cfg.CATCH) ** attempts >= pct / 100
      && 1 - (1 - cfg.CATCH) ** (attempts - 1) < pct / 100, `catch P${pct}`);
  }
}

shape(output, 'generatedAt gameVersion build tasteConfigVersion mechanics shield capture', 'world-boss');
assert(Number.isFinite(Date.parse(output.generatedAt)));
assert.equal(output.gameVersion, g.CONFIG.VERSION);
assert.equal(output.build, eng.manifest.build);
assert.equal(output.tasteConfigVersion, TASTE_CONFIG_VERSION);
validateMechanics(output.mechanics);
validateShield(output.shield);
console.log('PASS shield · 15 partitions · 45 exact team recomputations');
await validateCapture(output.capture);
console.log('PASS world-boss.json · schema, legality, exact shield math, capture replays and Pareto ordering');
