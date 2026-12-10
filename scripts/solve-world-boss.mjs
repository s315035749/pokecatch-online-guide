import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { TASTE_CONFIG_VERSION, getTasteProfile } from '../../sim/core/taste-config.mjs';
import { tasteSteps } from './elite-frontier.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.resolve(__dirname, '..', 'docs', '.vitepress', 'data');
const OUT_PATH = path.join(DATA_DIR, 'world-boss.json');
const POOLS = ['legend', 'nonLegend', 'sinnohNonLegend'];
const SHIELD_TIERS = { r0: '裸 R0', s0: '异色 R0', r1: '闪·R1', r2: '闪·R2', r5: '闪·R5' };
const CAPTURE_TIERS = { r0: '裸 R0', t20: '单味+20% R0', r2: '闪·单味 R2', r5: '闪·单味 R5' };
const tierLabels = (tiers) => Object.entries(tiers).map(([key, label]) => ({ key, label }));
const BOSS_ID = 493;
const SEED = 20260493;
const SCREEN_RUNS = 15;
const MAX_FINAL_CHECKS = 14;
const TEAM_SIZE = 6;
const CAPTURE_SHINY_DEX_STEP = 10;
const GEM_COST_BY_TIER = [100, 170, 340, 1000, 1000, 5000];
const BARE = { s: false, t: 0, r: 0 };
const FIGHTERS = [68, 214, 286, 297, 448, 257, 392, 475, 237, 534, 620, 560, 538, 539, 639, 638, 640, 647, 64801];
const COUNTERS = [94, 302, 442, 426, 477, 248, 376, 227, 445, 149, 242, 143, 487, 48701, 150, 249,
  609, 563, 623, 593, 635, 621, 612, 545, 571, 630, 64601, 64602];
const KEY_MOVES = {
  'future-sight': '常规', 'earth-power': '常规', 'hyper-voice': '常规',
  'extreme-speed': '常规', 'hyper-beam': '常规',
  swift: '动态反击常见', 'seismic-toss': '常规'
};

const eng = await createEngine({ autoUpdate: false, indexStoryForSimulation: true });
const g = eng.g;
g.Game.load();
const zone = g.LegendZones.get(BOSS_ID);
const wb = g.WorldBoss;
const shieldConfig = g.CONFIG.WORLDBOSS;
const capPower = shieldConfig.REF * (shieldConfig.MAX_S / shieldConfig.RUN_S) ** (1 / shieldConfig.RUN_EXP);
const pokedexEntryMap = new Map(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'pokedex-full.json'), 'utf8')).list.map((entry) => [entry.id, entry]));
const siteMeta = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'meta.json'), 'utf8'));
const moveZhByKey = new Map(JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'raw', 'moves.json'), 'utf8')).map((move) => [move.key, move.nameZh]));
const typeZh = (type) => siteMeta.types[type].zh;
const tasteLadder = tasteSteps(g.TASTES);
const maxTaste = tasteLadder.length - 1;
const legend = (id) => Boolean(g.Game.DEX[id].legendary || g.Game.DEX[id].mythical);
const baseOf = (id) => g.FORMS.baseOf(id) ?? id;
const sinnoh = (id) => baseOf(id) <= 493;
const stats = (id) => g.Game.DEX[id].stats;
const maxOff = (id) => Math.max(stats(id).atk, stats(id).spa);
const offStat = (id) => stats(id).atk >= stats(id).spa ? 'atk' : 'spa';
const family = (id) => g.Game.candyFamily(id);
const single = (id) => g.FORMS.single(id) || `sp:${id}`;
const apart = new Set(g.CONFIG.TEAM_APART.flatMap(([id, others]) => others.flatMap((other) => [`${id}:${other}`, `${other}:${id}`])));
const conflicts = (id, other) => single(id) === single(other) || apart.has(`${id}:${other}`);
const valid = Object.values(g.Game.DEX).filter(({ id, isUnown }) =>
  id !== BOSS_ID && baseOf(id) !== BOSS_ID && id < 90000 && !g.SPECIALS.has(id)
  && !g.FORMS?.isMega?.(id) && !isUnown && Math.floor(id / 100) !== 201 && baseOf(id) <= 649
  && (!g.EVOLUTIONS[id]?.length || legend(id))
).map(({ id }) => id);
const inPool = (id, pool) => pool === 'legend' || (!legend(id) && (pool !== 'sinnohNonLegend' || sinnoh(id)));
const fromPool = (pool) => valid.filter((id) => inPool(id, pool));
const profiles = new Map(valid.map((id) => [id, getTasteProfile(id, pokedexEntryMap.has(id) ? pokedexEntryMap : g.Game.DEX)]));
const teamFields = (ids) => ({ ids, namesZh: ids.map(eng.getMonName), isLegendFlags: ids.map(legend) });
const sum = (values) => values.reduce((total, value) => total + value, 0);

function monInfo(id) {
  const types = Array.from(g.Game.DEX[id].types);
  return { id, nameZh: eng.getMonName(id), types, typesZh: types.map(typeZh), isLegend: legend(id), sinnohAccessible: sinnoh(id) };
}

function shieldMon(id, tier) {
  const mon = g.Game.makeMon(id, 100, { shiny: !legend(id) && tier !== 'r0' });
  mon.rank = tier === 's0' ? 0 : Number(tier.slice(1));
  return mon;
}

function distinctBeings(rows) {
  const seen = new Set();
  return rows.filter(({ being }) => !seen.has(being) && seen.add(being));
}

function repairGreedy(groups, legal) {
  const queue = [groups];
  const seen = new Set();
  for (const teams of queue) {
    const invalid = teams.findIndex((team) => !legal[team]);
    if (invalid === -1) return teams;
    const from = teams[invalid];
    for (let toIndex = 0; toIndex < teams.length; toIndex++) {
      if (toIndex === invalid) continue;
      const to = teams[toIndex];
      for (let fromBit = from; fromBit; fromBit &= fromBit - 1) {
        for (let toBit = to; toBit; toBit &= toBit - 1) {
          const swap = (fromBit & -fromBit) | (toBit & -toBit);
          const next = teams.map((team, index) => index === invalid || index === toIndex ? team ^ swap : team);
          const key = next.join(',');
          if (seen.has(key)) continue;
          seen.add(key);
          queue.push(next);
        }
      }
    }
  }
  throw new Error('无法修复贪心护盾阵容');
}

function shieldPartition(rows) {
  const size = 1 << rows.length;
  const full = size - 1;
  const counts = new Uint8Array(size);
  const powers = new Uint16Array(size);
  const legal = new Uint8Array(size);
  const anchors = [];
  const slotPower = rows.map(({ mon }) => wb.power(mon));
  const conflictMasks = rows.map(({ id }) => rows.reduce((mask, other, index) =>
    conflicts(id, other.id) ? mask | (1 << index) : mask, 0));
  const subset = (mask) => {
    const picked = [];
    for (let bits = mask; bits; bits &= bits - 1) picked.push(rows[31 - Math.clz32(bits & -bits)]);
    return picked;
  };
  legal[0] = 1;
  for (let mask = 1; mask < size; mask++) {
    const rest = mask & (mask - 1);
    counts[mask] = counts[rest] + 1;
    if (counts[mask] > TEAM_SIZE) continue;
    const slot = 31 - Math.clz32(mask ^ rest);
    powers[mask] = powers[rest] + slotPower[slot];
    if (!legal[rest] || (rest & conflictMasks[slot])) continue;
    legal[mask] = 1;
    if (counts[mask] === TEAM_SIZE && (mask & 1)) anchors.push(mask);
  }

  const block = (1 << TEAM_SIZE) - 1;
  const greedy = repairGreedy([block, block << TEAM_SIZE, block << (2 * TEAM_SIZE)], legal);
  const damage = new Int32Array(size);
  const score = (mask) => damage[mask] ||= wb.plan(subset(mask).map(({ mon }) => mon), 1, 0.5).dmg;
  const greedyTotalDmg = sum(greedy.map(score));
  let best = greedy;
  let bestDamage = greedyTotalDmg;
  const { RUN_S, RUN_EXP, REF, MIN_S, MAX_S, DPS } = shieldConfig;
  if (greedy.every((mask) => powers[mask] >= capPower) && Number.isInteger(MAX_S * DPS)) {
    return { teams: best.map(subset), greedyTotalDmg };
  }
  const rawDamage = new Float64Array(powers[block] + 1);
  for (let power = 1; power < rawDamage.length; power++) {
    rawDamage[power] = power * DPS * Math.min(MAX_S, Math.max(MIN_S, RUN_S * (power / REF) ** RUN_EXP));
  }
  const capFloor = Math.floor(capPower);
  const capCeil = Math.ceil(capPower);
  const linearLimit = sum(slotPower) * MAX_S * DPS;
  const secondMasks = [];
  for (let mask = 1; mask < (1 << (2 * TEAM_SIZE)); mask += 2) {
    if (counts[mask] === TEAM_SIZE) secondMasks.push(mask);
  }
  const project = new Uint32Array(1 << (2 * TEAM_SIZE));
  for (const first of anchors) {
    if (bestDamage === linearLimit && Number.isInteger(MAX_S * DPS)) break;
    const rest = full ^ first;
    let weakest = rest;
    for (let count = 0; count < TEAM_SIZE; count++) weakest &= weakest - 1;
    const high = powers[rest ^ weakest];
    const low = powers[weakest];
    let upper = rawDamage[high] + rawDamage[low];
    if (low <= capPower && capPower <= high) {
      for (const kink of [capFloor, capCeil]) {
        if (kink >= low && kink <= high) upper = Math.max(upper, rawDamage[kink] + rawDamage[high + low - kink]);
      }
    }
    if (rawDamage[powers[first]] + upper + 1.5 * TEAM_SIZE <= bestDamage) continue;
    let bits = rest;
    for (let slot = 0; slot < 2 * TEAM_SIZE; slot++) {
      project[1 << slot] = bits & -bits;
      bits &= bits - 1;
    }
    for (const offset of [0, 4, 8]) {
      for (let local = 1; local < 16; local++) {
        const mask = local << offset;
        project[mask] = project[mask & (mask - 1)] | project[mask & -mask];
      }
    }
    const firstDamage = score(first);
    for (const mask of secondMasks) {
      const second = project[mask & 15] | project[mask & 240] | project[mask & 3840];
      const third = rest ^ second;
      if (!legal[second] || !legal[third]) continue;
      if (firstDamage + rawDamage[powers[second]] + rawDamage[powers[third]] + TEAM_SIZE <= bestDamage) continue;
      const total = firstDamage + score(second) + score(third);
      if (total <= bestDamage) continue;
      bestDamage = total;
      best = [first, second, third];
    }
  }
  return { teams: best.map(subset), greedyTotalDmg };
}

function solveShield() {
  const ids = valid.map((id) => {
    const mons = Object.fromEntries(Object.keys(SHIELD_TIERS).map((tier) => [tier, shieldMon(id, tier)]));
    const pow = Object.fromEntries(Object.entries(mons).map(([tier, mon]) => [tier, wb.power(mon)]));
    return { id, mons, pow, being: g.Game.beingOf(mons.r0) };
  });
  const pools = {};
  for (const pool of POOLS) {
    pools[pool] = {};
    for (const tier of Object.keys(SHIELD_TIERS)) {
      const ranked = ids.filter(({ id }) => inPool(id, pool))
        .sort((left, right) => right.pow[tier] - left.pow[tier] || maxOff(right.id) - maxOff(left.id) || left.id - right.id);
      const selected = distinctBeings(ranked).slice(0, 18).map((entry) => ({ ...entry, mon: entry.mons[tier] }));
      const { teams: partitions, greedyTotalDmg } = shieldPartition(selected);
      const teams = partitions.map((rows) => {
        const ids = rows.map(({ id }) => id);
        const mons = rows.map(({ mon }) => mon);
        const powers = mons.map(wb.power);
        return {
          ...teamFields(ids), powers, maxOffs: ids.map(maxOff), offStats: ids.map(offStat),
          sumPower: sum(powers), durSec: wb.duration(mons), expectedDmg: wb.plan(mons, 1, 0.5).dmg,
          minDmg: wb.plan(mons, 1, 0).dmg, maxDmg: wb.plan(mons, 1, 1).dmg,
          boost15Dmg: wb.plan(mons, 1.5, 0.5).dmg, boost20Dmg: wb.plan(mons, 2, 0.5).dmg
        };
      }).sort((left, right) => right.expectedDmg - left.expectedDmg)
        .map((team, index) => ({ teamNo: index + 1, ...team }));
      const totals = Object.fromEntries(['expectedDmg', 'minDmg', 'maxDmg', 'boost15Dmg', 'boost20Dmg'].map((key) =>
        [`total${key[0].toUpperCase()}${key.slice(1)}`, sum(teams.map((team) => team[key]))]));
      pools[pool][tier] = { ...totals, greedyTotalDmg, rebalanceGain: Math.max(0, totals.totalExpectedDmg - greedyTotalDmg), teams };
    }
  }
  const powerRanking = distinctBeings(ids.sort((left, right) => right.pow.r2 - left.pow.r2
    || right.pow.r0 - left.pow.r0 || left.id - right.id)).slice(0, 60).map(({ id, pow }) => ({
    ...monInfo(id), region: pokedexEntryMap.get(id).region, atk: stats(id).atk, spa: stats(id).spa,
    maxOff: maxOff(id), offStat: offStat(id), pow
  }));
  const arceusPower = Object.fromEntries(Object.keys(SHIELD_TIERS).map((tier) => [tier, wb.power(shieldMon(BOSS_ID, tier))]));
  return { tierLabels: tierLabels(SHIELD_TIERS), pools, arceusPower, powerRanking };
}

function makeSpec(id, build) {
  const profile = profiles.get(id);
  const step = tasteLadder[build.t];
  const taste = build.t ? { h: profile.penalty, up: { [profile.boost]: step.n }, sw: {}, n: step.k } : undefined;
  return { id, level: 100, shiny: build.s, rank: build.r, taste };
}

function tierBuilds(ids, tier) {
  return ids.map((id) => ({
    s: !legend(id) && (tier === 'r2' || tier === 'r5'),
    t: tier === 'r0' ? 0 : maxTaste,
    r: tier === 'r2' ? 2 : tier === 'r5' ? 5 : 0
  }));
}

function monCost(id, build) {
  const gem = legend(id) ? 1000 : GEM_COST_BY_TIER[g.Game.tierIndex(id)];
  return build.r * gem * 10 + (build.s ? 1200 : 0) + (build.t ? 20 + (build.t - 1) * 6 : 0);
}

function buildFields(id, build) {
  const { k, pct } = tasteLadder[build.t];
  const flavorZh = profiles.get(id).flavorZh;
  const parts = [build.s && '闪', build.t > 0 && `${flavorZh}+${pct}%`, `R${build.r}`].filter(Boolean);
  return { s: Number(build.s), t: build.t, k, pct, r: build.r, flavorZh, lbl: parts.length === 1 && !build.r ? '裸R0' : parts.join('·') };
}

function costSummary(ids, builds) {
  const ranks = sum(builds.map(({ r }) => r));
  const legendRanks = sum(builds.map(({ r }, index) => legend(ids[index]) ? r : 0));
  const shinies = builds.filter(({ s }) => s).length;
  const tastes = builds.filter(({ t }) => t > 0).length;
  const cubes = sum(builds.map(({ t }) => Math.max(0, t - 1)));
  const bare = builds.filter(({ s, t, r }) => !s && !t && !r).length;
  if (bare === ids.length) return '全员裸面板 R0';
  const gem = ranks ? `共 ${ranks} 阶宝石(${legendRanks ? `含传说${legendRanks}` : '0传说阶'})` : '0 宝石';
  const flavor = !tastes ? '0 口味' : cubes ? `${tastes} 口味(共${cubes}颗)` : `${tastes} 天然味(0颗)`;
  return [gem, `${shinies} 闪`, flavor, bare && `${bare} 裸R0`].filter(Boolean).join(' · ');
}

const request = (team) => ({ mode: 'zone', target: BOSS_ID, elite: 0, team, env: { shinyDex: CAPTURE_SHINY_DEX_STEP } });
const expected100 = (winRate, avgTurns) => ({
  expectedBattles100: winRate ? Math.round(100 / (winRate / 100)) : null,
  expectedTurns100: winRate ? Math.round(100 * avgTurns / (winRate / 100)) : null
});

function cacheStaticBattleValues() {
  const game = g.Game;
  const panels = new WeakMap();
  const statsOf = game.statsOf;
  const maxHp = game.maxHp;
  const curHp = game.curHp;
  const inBattleZone = () => game.S.adv?.zone?.id === BOSS_ID;
  const panel = (mon) => {
    let entry = panels.get(mon);
    const { id, level, shiny, rank, taste, statMult, hpMult } = mon;
    if (!entry || entry.id !== id || entry.level !== level || entry.shiny !== shiny || entry.rank !== rank
        || entry.taste !== taste || entry.statMult !== statMult || entry.hpMult !== hpMult) {
      entry = { id, level, shiny, rank, taste, statMult, hpMult, stats: statsOf(mon), hp: maxHp(mon) };
      panels.set(mon, entry);
    }
    return entry;
  };
  game.statsOf = (mon) => inBattleZone() ? { ...panel(mon).stats } : statsOf(mon);
  game.maxHp = (mon) => inBattleZone() ? panel(mon).hp : maxHp(mon);
  game.curHp = (mon) => inBattleZone() ? Math.min(mon.hp ?? Infinity, panel(mon).hp) : curHp(mon);
  for (const key of ['movePower', 'moveAcc']) {
    const original = game[key];
    const normal = new Map(Object.keys(g.MOVES).map((move) => [move, original(move)]));
    const learned = new Map(Object.keys(g.MOVES).map((move) => [move, original(move, { learn: true })]));
    game[key] = (move, mon) => ((mon?.learn ? learned : normal).get(move) ?? original(move, mon));
  }
}

async function verifyCapture(ids, builds) {
  const team = ids.map((id, index) => makeSpec(id, builds[index]));
  const adventure = g.Adventure;
  const originalStep = adventure.step;
  const turns = [];
  const kos = [];
  adventure.step = (...args) => {
    const before = adventure.state.battle?.turn ?? 0;
    const events = originalStep(...args);
    const meter = events.find((event) => event.type === 'meter' && event.zone === BOSS_ID);
    if (meter) {
      turns.push(before + 1);
      kos.push(meter.rows.filter(({ ko }) => ko).length);
    }
    return events;
  };
  try {
    const result = await eng.simulate({ ...request(team), runs: 100, seed: SEED });
    const { winRate, avgTurns } = result;
    assert.equal(turns.length, 100);
    assert.equal(+(sum(turns) / 100).toFixed(1), avgTurns);
    return { winRate, avgTurns, minTurns: Math.min(...turns), maxTurns: Math.max(...turns),
      avgKo: +(sum(kos) / 100).toFixed(2), ...expected100(winRate, avgTurns) };
  } finally {
    adventure.step = originalStep;
  }
}

function makeScreener() {
  const Game = g.Game;
  const Adventure = g.Adventure;
  const state = Game.S;
  const adv = Adventure.state;
  const nodes = adv.nodes;
  const screenCache = new Map();
  return (ids, builds, runs = SCREEN_RUNS) => {
    const team = ids.map((id, index) => makeSpec(id, builds[index]));
    const key = `${ids.join(',')}|${builds.map(({ s, t, r }) => `${+s}:${t}:${r}`).join(',')}|${runs}`;
    if (screenCache.has(key)) return screenCache.get(key);
    const prototypes = team.map(({ id, level, shiny, rank, taste }, index) => {
      const mon = Game.makeMon(id, level, { shiny });
      return { ...mon, uid: `sim_${index + 1}`, reg: zone.region, rank, ...(taste && { taste }) };
    });
    let wins = 0;
    let turns = 0;
    let damage = 0;
    let kos = 0;
    for (let run = 0; run < runs; run++) {
      eng.setSeed(SEED + run);
      state.mons = prototypes.map((mon) => ({ ...mon }));
      state.team = state.mons.map(({ uid }) => uid);
      state.road = [...state.team];
      state.zoneTeams[BOSS_ID] = [...state.team];
      adv.zone = { id: BOSS_ID, foe: BOSS_ID, level: zone.level, back: 0 };
      adv.nodes = nodes;
      adv.node = 0;
      adv.battle = null;
      adv.pending = null;
      Game.healTeam();
      let meter;
      for (let step = 0; step < 1000 && !meter; step++) {
        const before = adv.battle?.turn ?? 0;
        const events = Adventure.step();
        meter = events.find((event) => event.type === 'meter' && event.zone === BOSS_ID);
        if (meter) turns += before + 1;
      }
      assert(meter, '筛选战斗缺少阿尔宙斯结算');
      wins += Number(meter.won);
      damage += sum(meter.rows.map((row) => row.dealt + row.dot));
      kos += meter.rows.filter(({ ko }) => ko).length;
    }
    const result = { wins, turns: turns / runs, damage: damage / runs, ko: kos / runs };
    screenCache.set(key, result);
    return result;
  };
}

async function initScreener() {
  const originalStep = g.Adventure.step;
  let nodes;
  g.Adventure.step = (...args) => {
    nodes ??= g.Adventure.state.nodes.slice();
    return originalStep(...args);
  };
  try {
    const sample = await eng.runOnce(request([makeSpec(68, BARE)]), SEED, false);
    assert.equal(sample.meter.bossHp, 15356);
  } finally {
    g.Adventure.step = originalStep;
  }
  g.Adventure.state.nodes = nodes;
  return makeScreener();
}

function scoreIndividuals(screen) {
  return [...new Set([...FIGHTERS, ...COUNTERS])].filter((id) => valid.includes(id)).map((id) => {
    const bare = screen([id], [BARE], 5);
    const raised = screen([id], tierBuilds([id], 'r2'), 5);
    const soloScore = Math.round(bare.damage + 0.45 * raised.damage + 35 * (bare.turns + raised.turns));
    return { id, soloScore };
  }).sort((left, right) => right.soloScore - left.soloScore || left.id - right.id);
}

function canAdd(ids, id, legendCap) {
  return !ids.some((other) => family(other) === family(id) || conflicts(id, other))
    && (!legend(id) || ids.filter(legend).length < legendCap);
}

function greedyTeam(order, legendCap, anchors = []) {
  const ids = [...anchors];
  for (const id of order) {
    if (ids.length === TEAM_SIZE) break;
    if (canAdd(ids, id, legendCap)) ids.push(id);
  }
  assert.equal(ids.length, TEAM_SIZE);
  return ids;
}

function candidateTeams(rows, legendCap) {
  const ranked = rows.map(({ id }) => id);
  const fighters = ranked.filter((id) => FIGHTERS.includes(id));
  const counters = ranked.filter((id) => COUNTERS.includes(id));
  const seeds = [greedyTeam(ranked, legendCap), greedyTeam([...fighters, ...ranked], legendCap)];
  for (const supportCount of [1, 2, 3]) {
    const anchors = [];
    for (const id of counters) {
      if (canAdd(anchors, id, legendCap)) anchors.push(id);
      if (anchors.length === supportCount) break;
    }
    seeds.push(greedyTeam([...fighters, ...ranked], legendCap, anchors));
  }
  for (const offset of [1, 4, 7]) {
    const order = [...ranked.slice(offset), ...ranked.slice(0, offset)];
    seeds.push(greedyTeam(order, legendCap));
  }
  return seeds;
}

function compareScreen(left, right, runs = SCREEN_RUNS) {
  return right.wins - left.wins || (left.wins === runs ? left.turns - right.turns : right.damage - left.damage)
    || left.ko - right.ko;
}

function searchTeams(rows, legendCap, buildsFor, screen) {
  const assess = (ids) => ({ ids, ...screen(ids, buildsFor(ids)) });
  const ranked = candidateTeams(rows, legendCap).map(assess).sort(compareScreen);
  let best = ranked[0];
  const trialSlots = [...best.ids.keys()].sort((left, right) =>
    rows.findIndex(({ id }) => id === best.ids[right]) - rows.findIndex(({ id }) => id === best.ids[left]));
  const reserves = rows.filter(({ id }) => !best.ids.includes(id)).slice(0, 6);
  for (const [index, { id }] of reserves.entries()) {
    const slot = trialSlots[index % 3];
    const other = best.ids.filter((_, position) => position !== slot);
    if (!canAdd(other, id, legendCap)) continue;
    const next = assess(best.ids.map((old, position) => position === slot ? id : old));
    ranked.push(next);
    if (compareScreen(next, best) < 0) best = next;
  }
  const swapped = [...best.ids];
  [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  ranked.push(assess(swapped));
  return ranked.sort(compareScreen);
}

async function solveSpeed(rows, pool, screen) {
  const cap = pool === 'legend' ? TEAM_SIZE : 0;
  const teams = searchTeams(rows, cap, (ids) => tierBuilds(ids, 'r2'), screen);
  const sinnohSpeed = [475, 214, 448, 68, 257, 237];
  const unovaSpeed = [534, 620, 475, 214, 448, 68];
  const presetSeeds = pool === 'sinnohNonLegend' ? [sinnohSpeed] : [unovaSpeed, sinnohSpeed];
  const speedCandidates = [...new Map([...teams.slice(0, 3).map(({ ids }) => ids), ...presetSeeds].map((ids) => [ids.join(','), ids])).values()];
  const best = speedCandidates.map((ids) => ({
    ids,
    r2: screen(ids, tierBuilds(ids, 'r2')),
    r5: screen(ids, tierBuilds(ids, 'r5')),
    t20: screen(ids, tierBuilds(ids, 't20')),
    r0: screen(ids, tierBuilds(ids, 'r0'))
  })).sort((left, right) => right.r2.wins - left.r2.wins || right.r5.wins - left.r5.wins
    || left.r2.turns - right.r2.turns || left.r5.turns - right.r5.turns || right.t20.wins - left.t20.wins
    || right.r0.wins - left.r0.wins)[0];
  const { ids } = best;
  const tiers = {};
  for (const tier of Object.keys(CAPTURE_TIERS)) tiers[tier] = await verifyCapture(ids, tierBuilds(ids, tier));
  return { ...teamFields(ids), flavors: ids.map((id) => profiles.get(id).flavorZh), sinnohAccessible: ids.every(sinnoh), tiers };
}

async function solveFrontier(rows, pool, screen) {
  const cap = pool === 'legend' ? 1 : 0;
  const bulkyNonLegend = [534, 560, 143, 214, 475, 448];
  const bulkySinnoh = [297, 143, 475, 214, 448, 68];
  const seeds = {
    legend: [[639, 534, 560, 475, 214, 448], [647, 534, 560, 475, 214, 448], bulkyNonLegend],
    nonLegend: [bulkyNonLegend, [534, 620, 475, 214, 448, 68]],
    sinnohNonLegend: [bulkySinnoh, [477, 143, 475, 214, 448, 376], [475, 214, 448, 68, 257, 237]]
  };
  const bare = searchTeams(rows, cap, (ids) => tierBuilds(ids, 'r0'), screen);
  const teams = [...new Map([...seeds[pool], bare[0].ids].map((ids) => [ids.join(','), ids])).values()];
  const quickRuns = 4;
  const byCost = new Map();
  const test = (ids, builds) => {
    const costScore = sum(ids.map((id, index) => monCost(id, builds[index])));
    const trial = { ids, builds, costScore, ...screen(ids, builds, quickRuns) };
    const trials = byCost.get(costScore) ?? [];
    trials.push(trial);
    byCost.set(costScore, trials);
  };
  for (const ids of teams) {
    test(ids, tierBuilds(ids, 'r0'));
    for (const taste of [1, 5, maxTaste]) {
      test(ids, ids.map(() => ({ ...BARE, t: taste })));
    }
    const slotOrder = [...ids.keys()].sort((left, right) =>
      rows.findIndex(({ id }) => id === ids[left]) - rows.findIndex(({ id }) => id === ids[right]));
    for (const count of [1, 2, 3, 4, 5, 6]) {
      const boosted = new Set(slotOrder.slice(0, count));
      test(ids, ids.map((_, slot) => ({ ...BARE, t: boosted.has(slot) ? 1 : 0 })));
      if (count === 2 || count === 4) test(ids, ids.map((_, slot) => ({ ...BARE, t: boosted.has(slot) ? maxTaste : 0 })));
      test(ids, ids.map((id, slot) => ({ ...BARE, t: maxTaste, s: !legend(id) && boosted.has(slot) })));
      if (count === 1 || count === 3) {
        for (const rank of [1, 2]) {
          test(ids, ids.map((_, slot) => ({ ...BARE, t: maxTaste, r: boosted.has(slot) ? rank : 0 })));
        }
      }
    }
    test(ids, tierBuilds(ids, 'r2'));
  }
  const buckets = [0, 120, 456, 1896, 4296, 5496, 6696, 7896, Infinity];
  const candidates = [...byCost.values()].map((trials) => trials.sort((left, right) => compareScreen(left, right, quickRuns))[0]);
  const lowRankIds = pool === 'sinnohNonLegend' ? bulkySinnoh : bulkyNonLegend;
  const lowRankBuilds = lowRankIds.map((id, slot) => ({ ...BARE, t: maxTaste, s: !legend(id) && (pool === 'sinnohNonLegend' || slot < 5) }));
  const lowRankCost = sum(lowRankIds.map((id, slot) => monCost(id, lowRankBuilds[slot])));
  const lowRankTrial = { ids: lowRankIds, builds: lowRankBuilds, costScore: lowRankCost, ...screen(lowRankIds, lowRankBuilds) };
  const shortlist = buckets.map((ceiling, index) => {
    const band = candidates.filter(({ costScore }) => costScore <= ceiling && (index === 0 || costScore > buckets[index - 1]))
      .sort((left, right) => compareScreen(left, right, quickRuns) || left.costScore - right.costScore);
    const screened = band.slice(0, 2).map(({ ids, builds, costScore }) => ({ ids, builds, costScore, ...screen(ids, builds) }));
    screened.sort((left, right) => compareScreen(left, right) || left.costScore - right.costScore);
    if (lowRankCost <= ceiling && lowRankCost > buckets[index - 1] && lowRankTrial.wins >= SCREEN_RUNS - 1) {
      return [lowRankTrial, ...screened.filter(({ costScore }) => costScore !== lowRankCost)];
    }
    return screened;
  }).filter((band) => band.length);
  const verified = [];
  const check = async ({ ids, builds, costScore }) => {
    const { minTurns, maxTurns, ...stats } = await verifyCapture(ids, builds);
    verified.push({
      ...teamFields(ids), isZeroLegend: ids.every((id) => !legend(id)), sinnohAccessible: ids.every(sinnoh),
      costScore, costSummary: costSummary(ids, builds), ...stats,
      monBuilds: ids.map((id, index) => buildFields(id, builds[index]))
    });
  };
  const frontier = () => {
    let record = 0;
    return verified.sort((left, right) => left.costScore - right.costScore).filter(({ winRate }) => {
      if (winRate <= record) return false;
      record = winRate;
      return true;
    });
  };
  let bestScreenWins = 0;
  for (const [candidate] of shortlist) {
    const top = frontier().at(-1);
    if (top?.winRate === 100) break;
    if (candidate.wins < bestScreenWins - 2 || (top && frontier().length >= 4 && candidate.wins < bestScreenWins)) continue;
    await check(candidate);
    bestScreenWins = Math.max(bestScreenWins, candidate.wins);
  }
  for (const band of shortlist) {
    const top = frontier().at(-1);
    if (verified.length >= MAX_FINAL_CHECKS || (frontier().length >= 4 && top?.winRate === 100)) break;
    for (const candidate of band) {
      if (verified.length >= MAX_FINAL_CHECKS) break;
      if (verified.some(({ costScore }) => costScore === candidate.costScore) || (top?.winRate === 100 && candidate.costScore >= top.costScore)) continue;
      await check(candidate);
      break;
    }
  }
  const result = frontier();
  assert(result.length >= 4, `${pool} 捕获成本前沿仅有 ${result.length} 档`);
  assert.equal(result.at(-1).winRate, 100, `${pool} 捕获成本前沿未达 100%`);
  const sampled = result.length <= 8 ? result : Array.from({ length: 8 }, (_, index) =>
    result[Math.round(index * (result.length - 1) / 7)]);
  return sampled.map((entry, index) => ({ rank: index + 1, ...entry }));
}

function counterInfo({ id, soloScore }) {
  const { types } = g.Game.DEX[id];
  const role = FIGHTERS.includes(id) ? ['格斗输出', 'Fighting attacker']
    : types.includes('ghost') ? ['免疫一般', 'Normal immunity']
      : types.includes('dark') ? ['免疫超能', 'Psychic immunity']
        : types.some((type) => type === 'steel' || type === 'rock') ? ['抗一般', 'Normal resistance']
          : ['耐久输出', 'Bulky attacker'];
  return { ...monInfo(id), flavorZh: profiles.get(id).flavorZh, roleZh: role[0], roleEn: role[1], soloScore };
}

function makeBoss(hp) {
  const categories = { phys: '物攻', spec: '特攻', status: '变化' };
  const moveInfo = (key) => {
    const { type, cat, power } = g.MOVES[key];
    return { key, nameZh: moveZhByKey.get(key), type, typeZh: typeZh(type), cat: categories[cat], power: g.Game.movePower(key) || power };
  };
  const { nameZh, types, typesZh } = monInfo(BOSS_ID);
  const effectiveness = (type) => types.reduce((product, target) => product * (g.TYPE_CHART[type][target] ?? 1), 1);
  return {
    id: BOSS_ID, nameZh, types, typesZh, level: zone.level, hp, hpMult: zone.hp, powerMult: zone.power,
    zoneZh: g.I18N['zh-Hans'][zone.zone], zoneEn: g.I18N.en[zone.zone],
    weak2x: Object.keys(g.TYPE_CHART).filter((type) => effectiveness(type) === 2).map(typeZh),
    immune: Object.keys(g.TYPE_CHART).filter((type) => effectiveness(type) === 0).map(typeZh),
    burst: moveInfo(zone.burst),
    keyMoves: Object.entries(KEY_MOVES).map(([key, noteZh]) => ({ ...moveInfo(key), noteZh }))
  };
}

function makePlates() {
  const loadLang = (lang) => {
    const window = {};
    vm.runInNewContext(fs.readFileSync(path.join(ROOT_DIR, 'cache', `lang-${lang}.js`), 'utf8'), { window });
    return window.I18N_DATA[lang];
  };
  const zh = loadLang('zh-Hans');
  const en = loadLang('en');
  const forms = g.FORMS.formsOf(BOSS_ID);
  return Object.entries(g.CONFIG.UNDERGROUND.LOOT.PLATES).map(([type, plateFr]) => {
    const plateKey = `plate-${type}`;
    const formId = forms.find((id) => g.Game.DEX[id].types[0] === type);
    assert.equal(formId, g.FORMS.plateForm(type));
    return { plateKey, plateFr, plateZh: zh.items[plateKey] ?? g.I18N['zh-Hans'][plateFr],
      plateEn: en.items[plateKey] ?? g.I18N.en[plateFr], formId, type, typeZh: typeZh(type) };
  });
}

function makeMechanics(plates) {
  const config = shieldConfig;
  const runsFor = (chance) => Math.ceil(Math.log1p(-chance) / Math.log1p(-config.CATCH));
  return {
    unlockRegion: config.UNLOCK, unlockZh: '通关神奥联盟', scheduleZh: '巴黎时间每周五 18:00',
    shieldDays: config.SHIELD_DAYS, captureHours: config.CAPTURE_H, perDay: config.PER_DAY, teamSize: config.TEAM,
    bars: config.BARS, fallDays: config.FALL_DAYS, runS: config.RUN_S, refPower: config.REF, runExp: config.RUN_EXP,
    minS: config.MIN_S, maxS: config.MAX_S, capPowerThreshold: +capPower.toFixed(2),
    spread: config.SPREAD, boostThresholds: config.BOOST, catchRate: config.CATCH,
    catchExpectedWins: 1 / config.CATCH, catchP50Wins: runsFor(0.5), catchP90Wins: runsFor(0.9), catchP95Wins: runsFor(0.95),
    offlineHours: g.CONFIG.OFFLINE_MAX_MS / 3600000, plateCount: plates.length, totalForms: g.FORMS.formsOf(BOSS_ID).length
  };
}

function captureWorker(pool, kind, scores) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { pool, kind, scores } });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`${pool} ${kind} worker exited with ${code}`));
    });
  });
}

if (isMainThread) {
  assert.equal(siteMeta.build, eng.manifest.build);
  const started = Date.now();
  const sample = await eng.runOnce(request([makeSpec(68, BARE)]), SEED, false);
  const scores = scoreIndividuals(await initScreener());
  console.log(`阿尔宙斯 HP ${sample.meter.bossHp} · 已评分 ${scores.length} 只候选`);
  const shieldStarted = performance.now();
  const shield = solveShield();
  console.log(`护盾 15 组最优分队 · ${((performance.now() - shieldStarted) / 1000).toFixed(3)}s`);
  const jobs = ['costFrontier', 'speedTeams'].flatMap((kind) => POOLS.map(async (pool) => {
    const result = await captureWorker(pool, kind, scores);
    console.log(`${kind} ${pool}`, kind === 'costFrontier' ? result.map(({ costScore, winRate }) => [costScore, winRate]) : result.tiers);
    return { kind, pool, result };
  }));
  const plates = makePlates();
  const capture = { boss: makeBoss(sample.meter.bossHp), tierLabels: tierLabels(CAPTURE_TIERS), costFrontier: {}, speedTeams: {},
    counterPool: scores.slice(0, 16).map(counterInfo), plates };
  for (const { kind, pool, result } of await Promise.all(jobs)) capture[kind][pool] = result;
  const output = {
    generatedAt: new Date().toISOString(), gameVersion: siteMeta.gameVersion, build: siteMeta.build,
    tasteConfigVersion: TASTE_CONFIG_VERSION, mechanics: makeMechanics(plates), shield, capture
  };
  fs.writeFileSync(OUT_PATH, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`${OUT_PATH} · ${((Date.now() - started) / 1000).toFixed(1)}s`);
} else {
  const { pool, kind, scores } = workerData;
  const rows = scores.filter(({ id }) => inPool(id, pool));
  cacheStaticBattleValues();
  const screen = await initScreener();
  const result = kind === 'costFrontier' ? await solveFrontier(rows, pool, screen) : await solveSpeed(rows, pool, screen);
  parentPort.postMessage(result);
}
