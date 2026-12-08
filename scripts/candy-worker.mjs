/**
 * 糖果工厂（CandyRun）并行求解 Worker
 * 支持两类任务：
 * 1. kind = 'solve-type'：针对单个每日轮换属性，求解含传说顶配 6 人队、纯非传说 6 人队、替补单卡池，并从 F1 完整实测 4 档练度。
 * 2. kind = 'eval-universal-type'：评测若干通用 6 人队在指定单个属性 × 4 档练度下的从 F1 实测表现。
 *
 * 对齐 v0.6.01 原版引擎规则：
 * - 零传说闪（传说/幻兽 shiny = false），非传说 R2/R5 允许闪光
 * - 按全站口味配置模拟满单味
 * - 每队最多 1 只 Mega，检查同物种、同族、形态和 TEAM_APART 互斥
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { assertCandyTeam, canAddMon, createCandyContext, isCandyLegend, runCandyOnce } from './solve-candy-factory.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../docs/.vitepress/data');
const META_PATH = path.join(DATA_DIR, 'meta.json');

const { eng, g, getTaste } = await createCandyContext();
const siteMeta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
const typeZhMap = Object.fromEntries(Object.entries(siteMeta.types || {}).map(([k, v]) => [k, v.zh]));
const isMega = (id) => Boolean(g.FORMS?.isMega?.(id));

const LEGEND_SET = new Set();
const LEG_POOL = [];
const NON_LEG_POOL = [];

for (const d of Object.values(g.Game.DEX || {})) {
  if (!d?.id) continue;
  const base = g.FORMS?.baseOf?.(d.id) ?? d.id;
  if (base < 1 || base > 721 || base === 493 || base === 201) continue;
  if (d.id >= 90000 || g.SPECIALS?.has?.(d.id) || d.isUnown) continue;
  const evos = g.EVOLUTIONS?.[d.id];
  if (evos?.length && !d.legendary && !d.mythical && !isMega(d.id)) continue;
  if (isCandyLegend(g, d.id)) {
    LEGEND_SET.add(d.id);
    LEG_POOL.push(d.id);
  } else {
    NON_LEG_POOL.push(d.id);
  }
}

const TIERS = {
  r0: { shiny: false, taste: false, rank: 0 },
  t20: { shiny: false, taste: true, rank: 0 },
  r2: { shiny: true, taste: true, rank: 2 },
  r5: { shiny: true, taste: true, rank: 5 }
};

const SCREEN_DATES = ['2026-11-24', '2026-11-27'];
const VERIFY_DATES = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
const UNIV_DATES = ['2026-11-24', '2026-11-26', '2026-11-28', '2026-11-30'];

function buildTaste(id) {
  const { boost, penalty, cubesFed } = getTaste(id);
  return { h: penalty, up: { [boost]: g.CONFIG.TASTES.MAX }, sw: {}, n: cubesFed };
}

const getFlavorZh = (id) => getTaste(id).flavorZh;

export function buildTeamSpecs(ids, tierKey) {
  const tier = TIERS[tierKey];
  return ids.map((id) => ({
    id,
    level: 100,
    shiny: !LEGEND_SET.has(id) && tier.shiny,
    rank: tier.rank,
    ...(tier.taste ? { taste: buildTaste(id) } : {})
  }));
}

// 解析预评分：考虑当日敌池的双属性、克制招式、防守抗性、耐久和速度。
function analyticScoreAgainstPool(id, foes) {
  const G = g.Game;
  const { shiny, rank, taste } = buildTeamSpecs([id], 'r2')[0];
  const mon = G.makeMon(id, 100, { shiny });
  mon.rank = rank;
  mon.taste = taste;
  const { types } = G.DEX[id];
  const st = G.statsOf(mon);

  let sum = 0;
  for (const { types: fTypes, mon: foeMon, stats: fst } of foes) {
    const mv = G.bestMoveAgainst(mon, fTypes);
    const off = mv.cat === 'phys' ? st.atk : st.spa;
    let eff = 1;
    for (const ft of fTypes) eff *= g.TYPE_CHART[mv.type]?.[ft] ?? 1;
    const stab = types.includes(mv.type) ? 1.5 : 1;
    const myDps = (mv.power || 40) * ((mv.acc || 100) / 100) * stab * eff * off;

    // 敌方对我方的最高威胁输出（用敌方实盘最佳招式估算）
    const fmv = G.bestMoveAgainst(foeMon, types);
    const fOff = fmv.cat === 'phys' ? fst.atk : fst.spa;
    let fEff = 1;
    for (const mt of types) fEff *= g.TYPE_CHART[fmv.type]?.[mt] ?? 1;
    const fStab = fTypes.includes(fmv.type) ? 1.5 : 1;
    const myDef = fmv.cat === 'phys' ? st.def : st.spd;
    const foeDps = ((fmv.power || 40) * ((fmv.acc || 100) / 100) * fStab * fEff * fOff) / Math.max(1, myDef);

    const foeDef = mv.cat === 'phys' ? fst.def : fst.spd;
    const turnsToKill = Math.max(1, (fst.hp * foeDef) / Math.max(1, myDps));
    const turnsToDie = Math.max(0.5, st.hp / Math.max(1, foeDps));
    const speedEdge = st.spe >= fst.spe ? 1.18 : 0.92;
    sum += (turnsToDie / turnsToKill) * speedEdge;
  }
  return sum / Math.max(1, foes.length);
}

// 单次或多次模拟队伍推层
async function simCandyTeam(ids, typeKey, tierKey, opts = {}) {
  const {
    fromFloor = 1,
    maxFloors = 135,
    dates = SCREEN_DATES,
    seedBase = 2000
  } = opts;
  const teamSpecs = buildTeamSpecs(ids, tierKey);
  const floors = [];
  const earned = { 'exp-candy-xl': 0, 'exp-candy-big': 0, 'rare-candy': 0 };
  let passes = 0;
  for (let i = 0; i < dates.length; i++) {
    const res = await runCandyOnce(eng,
      {
        type: typeKey,
        date: dates[i],
        fromFloor,
        maxFloors,
        team: teamSpecs
      },
      seedBase + i * 131
    );
    // 如果从 fromFloor=56 起跑但第 56 层就翻车，maxFloorCleared 返回 55
    const f = res.maxFloorCleared ?? (fromFloor - 1);
    floors.push(f);
    if (res.got['rare-candy'] >= g.CONFIG.CANDY_RUN.SB_DAY) passes++;
    for (const id of Object.keys(earned)) earned[id] += res.got[id] ?? 0;
  }
  const avg = +(floors.reduce((a, b) => a + b, 0) / floors.length).toFixed(1);
  const min = Math.min(...floors);
  const max = Math.max(...floors);
  const pass50Rate = Math.round((passes / floors.length) * 100);
  const xl = earned['exp-candy-xl'] / floors.length;
  const big = earned['exp-candy-big'] / floors.length;
  const rare = earned['rare-candy'] / floors.length;
  const totalXp = Math.round(xl * g.Game.expCandyXp('exp-candy-xl') + big * g.Game.expCandyXp('exp-candy-big'));
  const sellGold = Math.round(xl * g.Game.sellPrice('exp-candy-xl') + big * g.Game.sellPrice('exp-candy-big'));
  return { avg, min, max, pass50Rate, xl: +xl.toFixed(1), big: +big.toFixed(1), rare: +rare.toFixed(1), totalXp, sellGold };
}

async function optimizeTeam6(typeKey, rankedPool, fromFloor, requireLegend = false) {
  const teamSize = g.CONFIG.CANDY_RUN.TEAM;
  const rankedIds = rankedPool.map(({ id }) => id);
  const nonMegaIds = rankedIds.filter((id) => !isMega(id));
  const megaIds = rankedIds.filter(isMega).slice(0, 2);
  const shortlist = [...new Set([...rankedIds.slice(0, 16), ...megaIds, ...nonMegaIds.slice(0, teamSize)])];
  const hasRequiredLegend = (ids) => !requireLegend || ids.some((id) => LEGEND_SET.has(id));
  const greedy = (pool, lead) => {
    const team = lead == null ? [] : [lead];
    for (const id of pool) {
      if (team.length === teamSize) break;
      if (team.length === teamSize - 1 && !hasRequiredLegend([...team, id])) continue;
      if (canAddMon(g, team, id)) team.push(id);
    }
    return team;
  };
  const rawSeeds = [greedy(rankedIds), greedy(nonMegaIds), ...megaIds.map((id) => greedy(nonMegaIds, id))];
  const scores = new Map();
  const scoreTeam = async (ids) => {
    const key = ids.join(',');
    if (!scores.has(key)) {
      const { avg, min } = await simCandyTeam(ids, typeKey, 'r2', {
        fromFloor,
        maxFloors: 130,
        dates: SCREEN_DATES,
        seedBase: 4100
      });
      scores.set(key, avg * 10 + min);
    }
    return scores.get(key);
  };

  // 先预评各唯一初始种子，只保留最优前 2 组（含非 Mega 保底）做逐位替换，兼顾全局与耗时。
  const seedEntries = [];
  const seenSeeds = new Set();
  for (const team of rawSeeds) {
    const key = team.join(',');
    if (seenSeeds.has(key)) continue;
    seenSeeds.add(key);
    assertCandyTeam(g, team, `${typeKey} 初始阵容`);
    seedEntries.push({ team, score: await scoreTeam(team), hasMega: team.some(isMega) });
  }
  seedEntries.sort((a, b) => b.score - a.score);
  const seedsToRefine = [seedEntries[0]];
  const altSeed = seedEntries.find((s, i) => i > 0 && s.hasMega !== seedEntries[0].hasMega) ?? seedEntries[1];
  if (altSeed) seedsToRefine.push(altSeed);

  let bestTeam;
  let bestScore = -Infinity;
  for (const entry of seedsToRefine) {
    const team = [...entry.team];
    let teamScore = entry.score;
    for (let slot = team.length - 1; slot >= 0; slot--) {
      const others = team.filter((_, i) => i !== slot);
      let bestId = team[slot];
      for (const id of shortlist) {
        if (id === team[slot] || !canAddMon(g, others, id) || !hasRequiredLegend([...others, id])) continue;
        const next = [...team];
        next[slot] = id;
        const score = await scoreTeam(next);
        if (score > teamScore) {
          teamScore = score;
          bestId = id;
        }
      }
      team[slot] = bestId;
    }
    if (teamScore > bestScore) {
      bestScore = teamScore;
      bestTeam = team;
    }
  }

  assertCandyTeam(g, bestTeam, `${typeKey} 冲层阵容`);
  return bestTeam;
}

// 统计敌池反制属性与代表强敌
function analyzeEnemyPool(typeKey, foePool) {
  const allTypes = g.CandyRun.TYPES;
  // 计算每个进攻属性打整个敌池的平均倍率
  const offScores = allTypes.map((atkType) => {
    let sum = 0;
    let superCnt = 0;
    for (const foe of foePool) {
      let mult = 1;
      for (const ft of foe.types) mult *= g.TYPE_CHART[atkType]?.[ft] ?? 1;
      sum += mult;
      if (mult >= 2) superCnt++;
    }
    return {
      key: atkType,
      zh: typeZhMap[atkType] || atkType,
      avgMult: +(sum / Math.max(1, foePool.length)).toFixed(2),
      superPct: Math.round((superCnt / Math.max(1, foePool.length)) * 100)
    };
  });
  offScores.sort((a, b) => b.avgMult - a.avgMult);
  const bestOffTypes = offScores.filter((x) => x.avgMult >= 1.35).slice(0, 4);

  // 计算每个防守属性抗当天主属性的倍率
  const resistTypes = allTypes
    .map((defType) => ({
      key: defType,
      zh: typeZhMap[defType] || defType,
      mult: g.TYPE_CHART[typeKey]?.[defType] ?? 1
    }))
    .filter((x) => x.mult <= 0.5)
    .sort((a, b) => a.mult - b.mult);

  // 代表强敌（按种族值降序前 6 只）
  const topFoes = [...foePool]
    .sort((a, b) => {
      const ba = Object.values(a.stats || {}).reduce((x, y) => x + y, 0);
      const bb = Object.values(b.stats || {}).reduce((x, y) => x + y, 0);
      return bb - ba;
    })
    .slice(0, 6)
    .map((f) => ({
      id: f.id,
      nameZh: eng.getMonName(f.id),
      typesZh: (f.types || []).map((t) => typeZhMap[t] || t)
    }));

  return {
    poolSize: foePool.length,
    bestOffTypes,
    resistTypes,
    topFoes
  };
}

export async function solveType(typeKey) {
  const foePool = g.CandyRun.poolOf(typeKey, g.CandyRun.maxDex());
  const enemyInfo = analyzeEnemyPool(typeKey, foePool);

  const foes = foePool.map(({ id, types }) => {
    const mon = g.Game.makeMon(id, 100);
    mon.rank = 3;
    return { types, mon, stats: g.Game.statsOf(mon) };
  });
  // 解析初筛，同时保留足够的常规候选和多个 Mega 候选供不同初始阵容比较。
  const screen = (pool, limit) => {
    const ranked = pool.map((id) => ({ id, score: analyticScoreAgainstPool(id, foes) }))
      .sort((a, b) => b.score - a.score).map(({ id }) => id);
    return [...new Set([
      ...ranked.slice(0, limit),
      ...ranked.filter((id) => !isMega(id)).slice(0, 8),
      ...ranked.filter(isMega).slice(0, 2)
    ])];
  };
  const legShort = screen(LEG_POOL, 20);
  const nonLegShort = screen(NON_LEG_POOL, 24);

  // 2. 单卡实测（6 只复制品从 F46 起跑 R2，快速精准衡量单卡冲层上限）
  const rankSolo = async (ids, seedBase) => {
    const out = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const copies = Array(g.CONFIG.CANDY_RUN.TEAM).fill(id);
      const res = await simCandyTeam(copies, typeKey, 'r2', {
        fromFloor: 46,
        maxFloors: 120,
        dates: SCREEN_DATES,
        seedBase: seedBase + i * 17
      });
      out.push({ id, soloR2: res.avg });
    }
    out.sort((a, b) => b.soloR2 - a.soloR2);
    return out;
  };

  const legRanked = await rankSolo(legShort, 3000);
  const nonLegRanked = await rankSolo(nonLegShort, 5000);
  const combinedRanked = [...legRanked, ...nonLegRanked].sort((a, b) => b.soloR2 - a.soloR2);

  // 3. 求解「含传说顶配 6 人队」与「纯非传说 6 人队」
  const legendIds = await optimizeTeam6(typeKey, combinedRanked, 56, true);
  const nonLegendIds = await optimizeTeam6(typeKey, nonLegRanked, 46);

  // 4. 从 F1 完整 6 日蒙特卡洛实测 4 档练度
  const evalAllTiers = async (ids, seedBase) => {
    const tiers = {};
    for (const tk of ['r0', 't20', 'r2', 'r5']) {
      tiers[tk] = await simCandyTeam(ids, typeKey, tk, {
        fromFloor: 1,
        maxFloors: 145,
        dates: VERIFY_DATES,
        seedBase: seedBase + tk.charCodeAt(0) * 19
      });
    }
    return {
      ids,
      namesZh: ids.map((id) => eng.getMonName(id)),
      flavors: ids.map(getFlavorZh),
      isLegendFlags: ids.map((id) => LEGEND_SET.has(id)),
      tiers
    };
  };

  const legendTeam = await evalAllTiers(legendIds, 7000);
  const nonLegendTeam = await evalAllTiers(nonLegendIds, 8000);

  // 5. 每只替补须能合法替换至少一名主力。
  const pickSubs = (ranked, mainIds, limit = 6) => {
    const subs = [];
    for (const item of ranked) {
      if (subs.length >= limit) break;
      if (mainIds.includes(item.id)) continue;
      if (!mainIds.some((_, slot) => canAddMon(g, mainIds.filter((_, i) => i !== slot), item.id))) continue;
      subs.push({
        id: item.id,
        nameZh: eng.getMonName(item.id),
        flavorZh: getFlavorZh(item.id),
        isLegend: LEGEND_SET.has(item.id),
        soloR2: item.soloR2
      });
    }
    return subs;
  };

  const legSubs = pickSubs(legRanked, legendIds, 6);
  const nonLegSubs = pickSubs(nonLegRanked, nonLegendIds, 6);
  const topNonLegScores = [...new Set([
    ...nonLegRanked.slice(0, 12), ...nonLegRanked.filter(({ id }) => !isMega(id)).slice(0, 12)
  ])];

  return {
    type: typeKey,
    typeZh: typeZhMap[typeKey] || typeKey,
    color: siteMeta.types?.[typeKey]?.color || '#7c8696',
    enemy: enemyInfo,
    legendTeam,
    nonLegendTeam,
    legSubs,
    nonLegSubs,
    // 回传单卡榜单用于主进程汇总跨 18 属性全能王
    topLegScores: legRanked.slice(0, 12),
    topNonLegScores
  };
}

export async function evalUniversalOnType(typeKey, teams, tierKeys) {
  const results = {};
  for (const tm of teams) {
    assertCandyTeam(g, tm.ids, tm.key);
    results[tm.key] = {};
    for (const tk of tierKeys) {
      results[tm.key][tk] = await simCandyTeam(tm.ids, typeKey, tk, {
        fromFloor: 1,
        maxFloors: 145,
        dates: UNIV_DATES,
        seedBase: 9100 + typeKey.charCodeAt(0) * 31
      });
    }
  }
  return { type: typeKey, results };
}

parentPort?.on('message', async (task) => {
  try {
    if (task.kind === 'solve-type') {
      const result = await solveType(task.typeKey);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } else if (task.kind === 'eval-universal-type') {
      const result = await evalUniversalOnType(task.typeKey, task.teams, task.tierKeys);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } else {
      throw new Error(`Unknown task kind: ${task.kind}`);
    }
  } catch (err) {
    parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
  }
});
