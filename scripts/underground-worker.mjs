/**
 * 地下通道（Underground）常驻并行求解 Worker
 * 严格遵循原版 g.Underground.simulate(teamMons, themeObj, fromFloor) 与 CONFIG.UNDERGROUND.LOOT：
 * - 零传说闪（传说/幻兽 shiny = false），合法单味（按图鉴推荐口味 +20% / 嫌弃废攻 -20%）
 * - 遵循选项 A（全天 36 坑位按形态 ID / 独立 UID 互不重复，排除 493 阿尔宙斯，不套用同族/FORMS.single/TEAM_APART）
 * 支持常驻多阶段指令（单主题只需初始化 1 次，且内置子集模拟缓存）：
 * 1. eval-pools：求解单主题 R0 / R5 单卡效率池 + 单主题 8 队裸 R0 零重复轮换梯队
 * 2. eval-6-fast：对指定 6 只宝可梦穷举全部 10 种 3+3 分队并做多起步层精筛，返回两队最大碎片等值之和
 * 3. eval-push-final：对最终胜出的 2 支冲层队做高精度（R0 4 次 / R5 6 次）全起步层实测
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../docs/.vitepress/data');
const POKEDEX_PATH = path.join(DATA_DIR, 'pokedex-full.json');
const META_PATH = path.join(DATA_DIR, 'meta.json');

const eng = await createEngine({ autoUpdate: false });
const g = eng.g;
g.Game.load();
g.Game.save = () => {};

const pdData = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
const pokedexTasteMap = new Map();
for (const p of pdData.list || []) {
  if (p.tasteRec?.main) {
    pokedexTasteMap.set(p.id, p.tasteRec.main.startsWith('辣') ? 'atk' : 'spa');
  }
}
const siteMeta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
const typeZhMap = Object.fromEntries(Object.entries(siteMeta.types || {}).map(([k, v]) => [k, v.zh]));

const ugCfg = g.CONFIG.UNDERGROUND;
const lootCfg = ugCfg.LOOT;
const TASTE_MAX = g.CONFIG?.TASTES?.MAX ?? 25;
const GEM_PRICE = ugCfg.GEM_PRICE || [100, 170, 340, 1000];
const GEODE_UP = ugCfg.GEODE_UP || [0.1, 0.06, 0.03];
const GEODE_SHARD_EQ = (() => {
  const eq = [0, 0, 0, 0];
  for (let tier = 3; tier >= 0; tier--) {
    const up = GEODE_UP[tier] ?? 0;
    eq[tier] = (1 - up) * (GEM_PRICE[tier] || 0) + up * (eq[tier + 1] || 0);
  }
  return eq;
})();

const LEGEND_SET = new Set();
const LEG_POOL = [];
const NON_LEG_POOL = [];

for (const d of Object.values(g.Game.DEX || {})) {
  if (!d?.id) continue;
  const base = g.FORMS?.baseOf?.(d.id) ?? d.id;
  if (base === 493 || d.id === 493 || Math.floor(d.id / 100) === 493) continue;
  if (d.id >= 90000 || g.SPECIALS?.has?.(d.id) || d.isUnown || Math.floor(d.id / 100) === 201) continue;
  if (d.num > 649) continue;
  const evos = g.EVOLUTIONS?.[d.id];
  if (evos?.length && !d.legendary && !d.mythical) continue;
  if (d.legendary || d.mythical) {
    LEGEND_SET.add(d.id);
    LEG_POOL.push(d.id);
  } else {
    NON_LEG_POOL.push(d.id);
  }
}

const TIERS = {
  r0: { shiny: false, taste: false, rank: 0 },
  r5: { shiny: true, taste: true, rank: ugCfg.RANK_MAX || 5 }
};

function getFlavorOff(id) {
  const cached = pokedexTasteMap.get(id);
  if (cached) return cached;
  const st = g.Game.DEX[id]?.stats || { atk: 100, spa: 100 };
  return st.atk >= st.spa ? 'atk' : 'spa';
}

function getFlavorZh(id) {
  return getFlavorOff(id) === 'spa' ? '涩' : '辣';
}

function makeMonObj(id, tierKey, uidSuffix) {
  const tier = TIERS[tierKey];
  const isLeg = LEGEND_SET.has(id);
  const mainOff = getFlavorOff(id);
  const dump = mainOff === 'atk' ? 'spa' : 'atk';
  const mon = g.Game.makeMon(id, 100, { shiny: isLeg ? false : tier.shiny });
  mon.uid = `ug_${uidSuffix}_${id}`;
  mon.reg = 'sinnoh';
  mon.rank = tier.rank;
  if (tier.taste) {
    mon.taste = { h: dump, up: { [mainOff]: TASTE_MAX }, sw: {}, n: TASTE_MAX };
  }
  mon.hp = g.Game.maxHp(mon);
  return mon;
}

function canAddMon(picked, id) {
  return !picked.includes(id);
}

function analyticScoreAgainstTypes(id, foeTypesList, rank = 0) {
  const G = g.Game;
  const dex = G.DEX[id];
  if (!dex) return 0;
  const isLeg = LEGEND_SET.has(id);
  const mon = G.makeMon(id, 100, { shiny: rank > 0 && !isLeg });
  mon.rank = rank;
  if (rank > 0) {
    const mainOff = getFlavorOff(id);
    const dump = mainOff === 'atk' ? 'spa' : 'atk';
    mon.taste = { h: dump, up: { [mainOff]: TASTE_MAX }, sw: {}, n: TASTE_MAX };
  }
  const st = G.statsOf(mon);
  let sum = 0;
  for (const fType of foeTypesList) {
    const mv = G.bestMoveAgainst(mon, [fType]);
    const off = mv.cat === 'phys' ? st.atk : st.spa;
    const eff = g.TYPE_CHART[mv.type]?.[fType] ?? 1;
    const stab = dex.types.includes(mv.type) ? 1.5 : 1;
    const dps = (mv.power || 40) * ((mv.acc || 100) / 100) * stab * eff * off;
    let dmgTaken = 1;
    for (const mt of dex.types) dmgTaken *= g.TYPE_CHART[fType]?.[mt] ?? 1;
    const bulk = (st.hp * ((st.def + st.spd) / 2)) / Math.max(0.25, dmgTaken);
    sum += dps * Math.pow(bulk, 0.35);
  }
  return sum / Math.max(1, foeTypesList.length);
}

/**
 * 基于原版 LOOT 表与 START_BONUS 计算单趟期望掉落（无抽样抖动）
 */
function calcExpectedLoot(fromFloor, reachedFloor) {
  if (reachedFloor < fromFloor) {
    return { directShards: 0, geodeShards: 0, shardEq: 0, g2: 0, g3: 0, gold: 0 };
  }
  const bonus = +(ugCfg.START_BONUS?.[fromFloor] || 1);
  let directShards = 0;
  let geodeShards = 0;
  let gold = 0;
  let g2 = 0;
  let g3 = 0;
  for (let f = fromFloor; f <= reachedFloor; f++) {
    let b = 0;
    lootCfg.BANDS.forEach((lim, idx) => {
      if (f >= lim) b = idx;
    });
    gold += lootCfg.FIGHT[b] * bonus;

    const wallPool = lootCfg.ITEMS.filter((it) => it.w[b] > 0 && it.kind !== 'plate');
    const wallTot = wallPool.reduce((a, x) => a + x.w[b], 0);
    const wallRolls = lootCfg.WALL_ROLLS * bonus;
    for (const it of wallPool) {
      const p = it.w[b] / wallTot;
      if (it.kind === 'shards') directShards += wallRolls * p * lootCfg.SHARDS[b];
      if (it.kind === 'money') gold += wallRolls * p * lootCfg.MONEY[b];
      if (it.kind === 'geode') {
        geodeShards += wallRolls * p * (GEODE_SHARD_EQ[it.tier] || 0);
        if (it.tier === 2) g2 += wallRolls * p;
        if (it.tier === 3) g3 += wallRolls * p;
      }
    }

    if (ugCfg.GUARD_EVERY && f % ugCfg.GUARD_EVERY === 0) {
      directShards += lootCfg.GUARD_SHARDS[b] * bonus;
      const gPool = lootCfg.ITEMS.filter((it) => it.w[b] > 0 && it.guard && it.kind !== 'plate');
      const gTot = gPool.reduce((a, x) => a + x.w[b], 0);
      const gRolls = lootCfg.GUARD_ROLLS * bonus;
      for (const it of gPool) {
        const p = it.w[b] / gTot;
        if (it.kind === 'shards') directShards += gRolls * p * lootCfg.SHARDS[b] * lootCfg.GUARD_MULT;
        if (it.kind === 'money') gold += gRolls * p * lootCfg.MONEY[b] * lootCfg.GUARD_MULT;
        if (it.kind === 'geode') {
          geodeShards += gRolls * p * (GEODE_SHARD_EQ[it.tier] || 0);
          if (it.tier === 2) g2 += gRolls * p;
          if (it.tier === 3) g3 += gRolls * p;
        }
      }
    }
  }
  return {
    directShards: +directShards.toFixed(1),
    geodeShards: Math.round(geodeShards),
    shardEq: Math.round(directShards + geodeShards),
    g2: +g2.toFixed(2),
    g3: +g3.toFixed(2),
    gold: Math.round(gold)
  };
}

async function simTeam(ids, themeObj, tierKey, fromFloor = 1, runs = 3) {
  let floorSum = 0;
  let maxFloor = 0;
  let endStepsSum = 0;
  let directShardsSum = 0;
  let geodeShardsSum = 0;
  let g2Sum = 0;
  let g3Sum = 0;
  let goldSum = 0;
  for (let r = 0; r < runs; r++) {
    const mons = ids.map((id, i) => makeMonObj(id, tierKey, `${r}_${i}`));
    const res = await g.Underground.simulate(mons, themeObj, fromFloor);
    const fl = res?.floors ?? res?.floor ?? res?.reached ?? 0;
    floorSum += fl;
    if (fl > maxFloor) maxFloor = fl;
    endStepsSum += res?.end ?? res?.steps ?? 0;
    const runLoot = calcExpectedLoot(fromFloor, fl);
    directShardsSum += runLoot.directShards;
    geodeShardsSum += runLoot.geodeShards;
    g2Sum += runLoot.g2;
    g3Sum += runLoot.g3;
    goldSum += runLoot.gold;
  }
  const avgFloor = Math.round(floorSum / runs);
  const durationMin = Math.max(1, Math.round(((endStepsSum / runs) * ugCfg.STEP_MS) / 60000));
  const directShards = +(directShardsSum / runs).toFixed(1);
  const geodeShards = Math.round(geodeShardsSum / runs);
  const shardEq = Math.round((directShardsSum + geodeShardsSum) / runs);
  const loot = {
    directShards,
    geodeShards,
    shardEq,
    g2: +(g2Sum / runs).toFixed(2),
    g3: +(g3Sum / runs).toFixed(2),
    gold: Math.round(goldSum / runs)
  };
  const shardEqPerHour = Math.round((loot.shardEq * 60) / durationMin);
  return {
    fromFloor,
    avgFloor,
    maxFloor,
    durationMin,
    shardEqPerHour,
    ...loot
  };
}

async function evalTeamAcrossStarts(ids, themeObj, tierKey, startList, runs = 3) {
  const byFromFloor = [];
  for (const ff of startList) {
    byFromFloor.push(await simTeam(ids, themeObj, tierKey, ff, runs));
  }
  let best = byFromFloor[0];
  for (const row of byFromFloor) {
    if (row.shardEq > best.shardEq || (row.shardEq === best.shardEq && row.durationMin < best.durationMin)) {
      best = row;
    }
  }
  const from1 = byFromFloor.find((x) => x.fromFloor === 1) || byFromFloor[0];
  return {
    bestFromFloor: best.fromFloor,
    avgFloor: best.avgFloor,
    maxFloor: best.maxFloor,
    from1AvgFloor: from1.avgFloor,
    from1MaxFloor: from1.maxFloor,
    shardEq: best.shardEq,
    directShards: best.directShards,
    g2: best.g2,
    g3: best.g3,
    gold: best.gold,
    durationMin: best.durationMin,
    shardEqPerHour: best.shardEqPerHour,
    byFromFloor
  };
}

let activeThemeKey = null;
let activeThemeObj = null;
const fastSubsetCache = new Map();
const midSubsetCache = new Map();

async function ensureTheme(themeKey) {
  if (activeThemeKey === themeKey && activeThemeObj) return activeThemeObj;
  await eng.runOnce(
    {
      mode: 'underground',
      theme: themeKey,
      fromFloor: 1,
      team: [
        { id: 384, level: 100 },
        { id: 150, level: 100 },
        { id: 445, level: 100 }
      ]
    },
    310000 + themeKey.length * 97,
    false
  );
  activeThemeKey = themeKey;
  activeThemeObj = g.Underground.themeOf(themeKey);
  fastSubsetCache.clear();
  midSubsetCache.clear();
  fast6Cache.clear();
  return activeThemeObj;
}

function buildMonEntry(id, soloR0, soloR5) {
  const dex = g.Game.DEX[id];
  return {
    id,
    nameZh: eng.getMonName(id),
    types: dex.types || [],
    typesZh: (dex.types || []).map((t) => typeZhMap[t] || t),
    flavorZh: getFlavorZh(id),
    isLegend: LEGEND_SET.has(id),
    soloR0,
    soloR5
  };
}

async function handleEvalPools(themeKey) {
  const themeObj = await ensureTheme(themeKey);
  const foeTypes = themeObj.types || [];

  const legR0Cand = [...LEG_POOL]
    .sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 0) - analyticScoreAgainstTypes(a, foeTypes, 0))
    .slice(0, 20);
  const nonLegR0Cand = [...NON_LEG_POOL]
    .sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 0) - analyticScoreAgainstTypes(a, foeTypes, 0))
    .slice(0, 44);
  const legR5Cand = [...LEG_POOL]
    .sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 5) - analyticScoreAgainstTypes(a, foeTypes, 5));
  const nonLegR5Cand = [...NON_LEG_POOL]
    .sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 5) - analyticScoreAgainstTypes(a, foeTypes, 5))
    .slice(0, 60);

  const r0ScoreById = {};
  const r5ScoreById = {};

  for (const id of new Set([...legR0Cand, ...nonLegR0Cand])) {
    const res = await simTeam([id, id, id], themeObj, 'r0', 1, 2);
    r0ScoreById[id] = res.avgFloor;
  }
  for (const id of new Set([...legR5Cand, ...nonLegR5Cand])) {
    const res = await simTeam([id, id, id], themeObj, 'r5', 100, 2);
    r5ScoreById[id] = res.avgFloor;
  }

  const pickUnique = (ids, scoreMap, limit) => {
    const sorted = [...ids].sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));
    const pickedIds = [];
    for (const id of sorted) {
      if (pickedIds.length >= limit) break;
      if (canAddMon(pickedIds, id)) pickedIds.push(id);
    }
    return pickedIds;
  };

  const legR0Ids = pickUnique(legR0Cand, r0ScoreById, 12);
  const nonLegR0Ids = pickUnique(nonLegR0Cand, r0ScoreById, 24);
  const mergedR0Candidates = [...legR0Ids, ...nonLegR0Ids].sort(
    (a, b) => (r0ScoreById[b] || 0) - (r0ScoreById[a] || 0)
  );
  const mergedR0Ids24 = pickUnique(mergedR0Candidates, r0ScoreById, 24);

  const legPoolIds = pickUnique([...new Set([...legR5Cand, ...legR0Cand])], r5ScoreById, 12);
  const nonLegPoolIds = pickUnique([...new Set([...nonLegR5Cand, ...nonLegR0Cand])], r5ScoreById, 24);
  const legPool = legPoolIds.map((id) => buildMonEntry(id, r0ScoreById[id] || 0, r5ScoreById[id] || 0));
  const nonLegPool = nonLegPoolIds.map((id) => buildMonEntry(id, r0ScoreById[id] || 0, r5ScoreById[id] || 0));

  const buildR0RotationTeams = async (poolIds, teamCount = 8) => {
    const teams = [];
    for (let ti = 0; ti < teamCount; ti++) {
      const slice = poolIds.slice(ti * 3, ti * 3 + 3);
      if (slice.length < 3) break;
      const r0Stat = await evalTeamAcrossStarts(slice, themeObj, 'r0', [1, 25, 50, 75], 3);
      const isLegends = slice.map((id) => LEGEND_SET.has(id));
      teams.push({
        tierNo: ti + 1,
        ids: slice,
        namesZh: slice.map((id) => eng.getMonName(id)),
        typesZh: slice.map((id) => (g.Game.DEX[id]?.types || []).map((t) => typeZhMap[t] || t)),
        isLegends,
        legendCount: isLegends.filter(Boolean).length,
        r0Avg: r0Stat.from1AvgFloor,
        bestFromFloor: r0Stat.bestFromFloor,
        bestAvgFloor: r0Stat.avgFloor,
        shardEq: r0Stat.shardEq,
        directShards: r0Stat.directShards,
        gold: r0Stat.gold,
        durationMin: r0Stat.durationMin,
        shardEqPerHour: r0Stat.shardEqPerHour,
        byFromFloor: r0Stat.byFromFloor
      });
    }
    teams.sort((a, b) => b.shardEq - a.shardEq || b.bestAvgFloor - a.bestAvgFloor || b.r0Avg - a.r0Avg);
    teams.forEach((tm, idx) => {
      tm.tierNo = idx + 1;
    });
    return teams;
  };

  const withLegendTeams = await buildR0RotationTeams(mergedR0Ids24, 8);
  const nonLegendTeams = await buildR0RotationTeams(nonLegR0Ids, 8);
  const legendTeams = await buildR0RotationTeams(legR0Ids, 4);

  return {
    key: themeKey,
    types: foeTypes,
    typesZh: foeTypes.map((t) => typeZhMap[t] || t),
    legPool,
    nonLegPool,
    r0ScoreById,
    r5ScoreById,
    withLegendTeams,
    nonLegendTeams,
    legendTeams
  };
}

function build10Partitions(ids6) {
  const parts = [];
  for (let b = 1; b < 6; b++) {
    for (let c = b + 1; c < 6; c++) {
      const aSet = new Set([0, b, c]);
      const rest = [0, 1, 2, 3, 4, 5].filter((x) => !aSet.has(x));
      parts.push([[0, b, c].map((i) => ids6[i]), rest.map((i) => ids6[i])]);
    }
  }
  return parts;
}

/**
 * 给定 6 只宝可梦，利用常驻子集缓存快速选出两队总碎片等值最高的 3+3 分队方案
 */
const fast6Cache = new Map();

async function handleEval6Fast(themeKey, ids6, light = false) {
  const themeObj = await ensureTheme(themeKey);
  const sig6 = `${themeKey}:${light ? 'L' : 'F'}:${[...ids6].sort((a, b) => a - b).join(',')}`;
  if (fast6Cache.has(sig6)) return fast6Cache.get(sig6);
  const parts = build10Partitions(ids6);

  const getFast = async (ids3) => {
    const k = [...ids3].sort((a, b) => a - b).join(',');
    if (fastSubsetCache.has(k)) return fastSubsetCache.get(k);
    const stat = await evalTeamAcrossStarts(ids3, themeObj, 'r5', [50, 100, 150], 2);
    fastSubsetCache.set(k, stat);
    return stat;
  };

  const ranked = [];
  for (const [A, B] of parts) {
    const sa = await getFast(A);
    const sb = await getFast(B);
    ranked.push({ A, B, sa, sb, fastTotal: sa.shardEq + sb.shardEq });
  }
  ranked.sort((x, y) => y.fastTotal - x.fastTotal);

  if (light) {
    const top = ranked[0];
    const out = {
      totalShardEq: top.fastTotal,
      teams: [
        { ids: top.A, r5: top.sa },
        { ids: top.B, r5: top.sb }
      ]
    };
    fast6Cache.set(sig6, out);
    return out;
  }

  const getMid = async (ids3) => {
    const k = [...ids3].sort((a, b) => a - b).join(',');
    if (midSubsetCache.has(k)) return midSubsetCache.get(k);
    const stat = await evalTeamAcrossStarts(ids3, themeObj, 'r5', [1, 25, 50, 75, 100, 150], 4);
    midSubsetCache.set(k, stat);
    return stat;
  };

  let best = null;
  for (const cand of ranked.slice(0, 2)) {
    const rA = await getMid(cand.A);
    const rB = await getMid(cand.B);
    const totalShardEq = rA.shardEq + rB.shardEq;
    if (!best || totalShardEq > best.totalShardEq) {
      best = {
        totalShardEq,
        teams: [
          { ids: cand.A, r5: rA },
          { ids: cand.B, r5: rB }
        ]
      };
    }
  }
  fast6Cache.set(sig6, best);
  return best;
}

/**
 * 对最终定稿的 2 支冲层队做高精度全起步层实测（R0 4次 / R5 6次）
 */
async function handleEvalPushFinal(themeKey, withLegendIdsPair, nonLegendIdsPair) {
  const themeObj = await ensureTheme(themeKey);

  const evalPair = async (pairIds) => {
    const out = [];
    for (const ids of pairIds) {
      const r0 = await evalTeamAcrossStarts(ids, themeObj, 'r0', [1, 25, 50, 75], 4);
      const r5 = await evalTeamAcrossStarts(ids, themeObj, 'r5', [1, 25, 50, 75, 100, 150], 6);
      const isLegends = ids.map((id) => LEGEND_SET.has(id));
      out.push({
        tierNo: 1,
        ids,
        namesZh: ids.map((id) => eng.getMonName(id)),
        flavors: ids.map((id) => getFlavorZh(id)),
        isLegends,
        legendCount: isLegends.filter(Boolean).length,
        r0,
        r5
      });
    }
    out.sort((a, b) => b.r5.shardEq - a.r5.shardEq || b.r5.avgFloor - a.r5.avgFloor);
    out.forEach((tm, idx) => {
      tm.tierNo = idx + 1;
    });
    return out;
  };

  return {
    key: themeKey,
    pushWithLegendTeams: await evalPair(withLegendIdsPair),
    pushNonLegendTeams: await evalPair(nonLegendIdsPair)
  };
}

const pairStatsCache = new Map();

async function handleEval3R0R5(themeKey, ids3) {
  const themeObj = await ensureTheme(themeKey);
  const sorted = [...ids3].sort((a, b) => a - b);
  const key = `${themeKey}:${sorted.join(',')}`;
  if (pairStatsCache.has(key)) return pairStatsCache.get(key);
  const r0 = await evalTeamAcrossStarts(ids3, themeObj, 'r0', [1, 25, 50, 75], 3);
  const r5 = await evalTeamAcrossStarts(ids3, themeObj, 'r5', [1, 25, 50, 75, 100, 150], 4);
  const val = { r0ShardEq: r0.shardEq, r0AvgFloor: r0.avgFloor, r5ShardEq: r5.shardEq, r5AvgFloor: r5.avgFloor };
  pairStatsCache.set(key, val);
  return val;
}

parentPort.on('message', async (task) => {
  try {
    let result;
    if (task.kind === 'eval-pools') {
      result = await handleEvalPools(task.themeKey);
    } else if (task.kind === 'eval-6-fast') {
      result = await handleEval6Fast(task.themeKey, task.ids6, Boolean(task.light));
    } else if (task.kind === 'eval-3-r0-r5') {
      result = await handleEval3R0R5(task.themeKey, task.ids3);
    } else if (task.kind === 'eval-push-final') {
      result = await handleEvalPushFinal(task.themeKey, task.withLegendIdsPair, task.nonLegendIdsPair);
    } else {
      throw new Error(`未知任务类型: ${task.kind}`);
    }
    parentPort.postMessage({ reqId: task.reqId, ok: true, result });
  } catch (err) {
    parentPort.postMessage({ reqId: task.reqId, ok: false, error: err?.stack || err?.message || String(err) });
  }
});
