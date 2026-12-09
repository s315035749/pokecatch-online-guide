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
import {
  assertCandyTeam, CANDY_TIER_KEYS, CANDY_VARIANTS, candyMegaBucket, canAddMon, createCandyContext,
  canSubCandyMon, fitsCandyTier, fitsCandyVariant, isCandyLegend, isLegalCandyTeam, MEGA_BUCKETS,
  readExistingCandyOutput, runCandyOnce, runWorkerBatch
} from './solve-candy-factory.mjs';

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

const SOLO_DATES = ['2026-11-24'];
const SEARCH_DATES = ['2026-11-27'];
const VERIFY_DATES = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];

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
    shiny: tier.shiny && !isCandyLegend(g, id),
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

// 同日四档共用种子，单卡初筛再按图鉴 ID 分配序列。
export function candySeed(date, tierKey, soloId = 0) {
  const day = Date.parse(date) / 86400_000;
  return (day * 131 + Math.imul(soloId, 0x9e3779b1)) >>> 0;
}

// 单次或多次模拟队伍推层
async function simCandyTeam(ids, typeKey, tierKey, opts = {}) {
  const {
    fromFloor = 1,
    maxFloors = 145,
    dates = VERIFY_DATES,
    soloId = 0
  } = opts;
  const teamSpecs = buildTeamSpecs(ids, tierKey);
  const floors = [];
  const earned = { 'exp-candy-xl': 0, 'exp-candy-big': 0, 'rare-candy': 0 };
  let passes = 0;
  for (const date of dates) {
    const res = await runCandyOnce(eng,
      {
        type: typeKey,
        date,
        fromFloor,
        maxFloors,
        team: teamSpecs
      },
      candySeed(date, tierKey, soloId)
    );
    // 如果从 fromFloor=56 起跑但第 56 层就翻车，maxFloorCleared 返回 55
    const f = res.maxFloorCleared ?? (fromFloor - 1);
    floors.push(f);
    if (res.got['rare-candy'] >= g.CONFIG.CANDY_RUN.SB_DAY) passes++;
    for (const id of Object.keys(earned)) earned[id] += res.got[id] ?? 0;
  }
  const floorSum = floors.reduce((a, b) => a + b, 0);
  const avg = +(floorSum / floors.length).toFixed(1);
  const min = Math.min(...floors);
  const max = Math.max(...floors);
  const pass50Rate = Math.round((passes / floors.length) * 100);
  const xl = earned['exp-candy-xl'] / floors.length;
  const big = earned['exp-candy-big'] / floors.length;
  const rare = earned['rare-candy'] / floors.length;
  const totalXp = Math.round(xl * g.Game.expCandyXp('exp-candy-xl') + big * g.Game.expCandyXp('exp-candy-big'));
  const sellGold = Math.round(xl * g.Game.sellPrice('exp-candy-xl') + big * g.Game.sellPrice('exp-candy-big'));
  return { floorSum, avg, min, max, pass50Rate, xl: +xl.toFixed(1), big: +big.toFixed(1), rare: +rare.toFixed(1), totalXp, sellGold };
}

const compareStats = (a, b) => b.floorSum - a.floorSum || b.min - a.min;
const compareSolo = (a, b) => b.soloR2 - a.soloR2 || a.id - b.id;
const bucketOf = (id) => candyMegaBucket(g, [id]);

function screen(pool, foes, limit) {
  return pool
    .map((id) => ({ id, score: analyticScoreAgainstPool(id, foes) }))
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .slice(0, limit)
    .map(({ id }) => id);
}

async function rankSolo(ids, typeKey, fromFloor = 56) {
  const ranked = [];
  for (const id of ids) {
    const { avg } = await simCandyTeam(Array(g.CONFIG.CANDY_RUN.TEAM).fill(id), typeKey, 'r2', {
      fromFloor,
      maxFloors: 100,
      dates: SOLO_DATES,
      soloId: id
    });
    ranked.push({ id, soloR2: avg });
  }
  return ranked.sort(compareSolo);
}

async function findFinalists(typeKey, ranked, requireLegend, historical, oldScores) {
  const teamSize = g.CONFIG.CANDY_RUN.TEAM;
  const rankedIds = ranked.map(({ id }) => id);
  const regulars = rankedIds.filter((id) => !isMega(id));
  const fromFloor = requireLegend ? 61 : 56;
  const seedTeam = (pool, lead) => {
    const ids = lead == null ? [] : [lead];
    for (const id of pool) {
      if (ids.length === teamSize) break;
      if (requireLegend && ids.length === teamSize - 1 && ![...ids, id].some((p) => LEGEND_SET.has(p))) continue;
      if (canAddMon(g, ids, id)) ids.push(id);
    }
    return ids;
  };
  const nonLegendRegulars = regulars.filter((id) => !LEGEND_SET.has(id));
  const legendRegulars = regulars.filter((id) => LEGEND_SET.has(id));
  const mixed = [...regulars.slice(0, 2), ...nonLegendRegulars, ...legendRegulars];

  // 用历史核心试换其他来源的 Mega，保留五位已经实测过的队友。
  const core = historical.find((ids) => candyMegaBucket(g, ids) === 'guaranteed') ?? historical[0];
  const coreMegaSlot = core?.findIndex(isMega) ?? -1;
  const replacements = [...new Set([...oldScores.map(({ id }) => id), ...rankedIds])];
  const finalists = [];
  for (const bucket of MEGA_BUCKETS) {
    const leads = bucket === 'none' ? [null] : rankedIds.filter((id) => bucketOf(id) === bucket).slice(0, 2);
    if (!leads.length) continue;
    const searchTier = bucket === 'guaranteedR5' ? 'r5' : 'r2';
    const discovered = new Map();
    const record = async (ids) => {
      const key = ids.join(',');
      if (!discovered.has(key)) {
        discovered.set(key, {
          ids,
          ...await simCandyTeam(ids, typeKey, searchTier, { fromFloor, maxFloors: 95, dates: SEARCH_DATES })
        });
      }
      return discovered.get(key);
    };
    // 每个 Mega 都先在合法整队里比较，再精修该桶领先的起点。
    for (const lead of leads) {
      const ids = seedTeam(regulars, lead);
      assertCandyTeam(g, ids, `${typeKey}/${bucket}`);
      await record(ids);
      if (requireLegend && lead === leads[0]) {
        const ids = seedTeam(mixed, lead);
        assertCandyTeam(g, ids, `${typeKey}/${bucket} 混编`);
        await record(ids);
      }
    }

    for (const ids of historical.filter((ids) => candyMegaBucket(g, ids) === bucket).slice(0, 2)) await record(ids);
    if (coreMegaSlot >= 0 && bucket !== 'none' && candyMegaBucket(g, core) !== bucket) {
      for (const id of replacements.filter((id) => g.Game.DEX[id] && bucketOf(id) === bucket).slice(0, 2)) {
        const ids = [...core];
        ids[coreMegaSlot] = id;
        if (isLegalCandyTeam(g, ids) && ids.some((p) => LEGEND_SET.has(p)) === requireLegend) {
          await record(ids);
        }
      }
    }
    const start = [...discovered.values()].sort(compareStats)[0];
    let best = start;
    const megaSlot = start.ids.findIndex(isMega);
    for (const slot of new Set([teamSize - 1, Math.max(0, megaSlot)])) {
      const ids = best.ids;
      const others = ids.filter((_, i) => i !== slot);
      const replacingMega = isMega(ids[slot]);
      const choices = replacingMega ? leads : [...regulars.slice(0, 4), ...mixed];
      let tried = 0;
      for (const id of choices) {
        if (id === ids[slot] || !canAddMon(g, others, id)) continue;
        const next = [...ids];
        next[slot] = id;
        if (requireLegend && !next.some((p) => LEGEND_SET.has(p))) continue;
        const candidate = await record(next);
        if (compareStats(candidate, best) < 0) best = candidate;
        if (++tried === 2) break;
      }
    }

    const limit = bucket === 'guaranteed' || bucket === 'legend' ? 2 : 1;
    finalists.push(...[...discovered.values()].sort(compareStats).slice(0, limit).map(({ ids }) => ids));
  }
  return finalists;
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

function historicalTeams(existing, requireLegend) {
  const teams = new Map();
  for (const [key, variant] of Object.entries(CANDY_VARIANTS)) {
    const team = existing?.[key];
    if (!team || variant.legend !== requireLegend) continue;
    for (const { ids } of [team, ...Object.values(team.byTier ?? {})]) {
      if (isLegalCandyTeam(g, ids) && ids.some((id) => LEGEND_SET.has(id)) === requireLegend) teams.set(ids.join(','), ids);
    }
  }
  return [...teams.values()];
}

const verify = (ids, typeKey, tierKey) =>
  simCandyTeam(ids, typeKey, tierKey, { dates: VERIFY_DATES });

async function selectTypeChampions(typeKey, legendIds, nonLegendIds, legRanked, nonLegRanked) {
  const unique = new Map([...legendIds, ...nonLegendIds].map((ids) => [ids.join(','), ids]));
  const candidates = [...unique].map(([key, ids]) => ({ key, ids }));
  let results;
  if (parentPort) {
    ({ results } = await evalUniversalOnType(typeKey, candidates, CANDY_TIER_KEYS));
  } else {
    // 直接调用时并行验证，避免给已按属性并行的外层 worker 再开线程。
    const batches = [[], [], []];
    candidates.forEach((team, i) => batches[i % batches.length].push(team));
    const evaluated = await runWorkerBatch(batches.map((teams) => ({
      kind: 'eval-universal-type', typeKey, teams, tierKeys: CANDY_TIER_KEYS
    })));
    results = Object.assign({}, ...evaluated.map((batch) => batch.results));
  }
  const finalists = candidates.map(({ key, ids }) => ({
    ids,
    namesZh: ids.map((id) => eng.getMonName(id)),
    flavors: ids.map(getFlavorZh),
    isLegendFlags: ids.map((id) => LEGEND_SET.has(id)),
    tiers: results[key]
  }));
  const ranked = Object.fromEntries(CANDY_TIER_KEYS.map((tier) => [tier,
    [...finalists].sort((a, b) => compareStats(a.tiers[tier], b.tiers[tier]))
  ]));
  const teams = {};
  for (const [key, variant] of Object.entries(CANDY_VARIANTS)) {
    const byTier = {};
    const subsByTier = {};
    for (const tier of CANDY_TIER_KEYS) {
      const winner = ranked[tier].find(({ ids }) => fitsCandyVariant(g, ids, variant) && fitsCandyTier(g, ids, tier));
      if (!winner) throw new Error(`没有合法终选队伍（${typeKey}/${key}/${tier}）`);
      byTier[tier] = winner;
      subsByTier[tier] = pickSubs(variant.legend ? legRanked : nonLegRanked, winner.ids, variant, tier);
    }
    teams[key] = { ...byTier.r2, byTier, subsByTier };
    teams[variant.subs] = subsByTier.r2;
  }
  return teams;
}

function pickSubs(ranked, ids, variant, tier) {
  const subs = [];
  const usedBases = new Set();
  for (const { id, soloR2 } of ranked) {
    const base = g.FORMS?.baseOf?.(id) ?? id;
    if (usedBases.has(base) || !fitsCandyTier(g, [id], tier) || !canSubCandyMon(g, ids, id, variant, tier)) continue;
    usedBases.add(base);
    subs.push({ id, nameZh: eng.getMonName(id), flavorZh: getFlavorZh(id), isLegend: LEGEND_SET.has(id), soloR2 });
    if (subs.length === 6) break;
  }
  return subs;
}

export async function solveType(typeKey, existing = readExistingCandyOutput()?.types.find((row) => row.type === typeKey)) {
  const foePool = g.CandyRun.poolOf(typeKey, g.CandyRun.maxDex());
  const foes = foePool.map(({ id, types }) => {
    const mon = g.Game.makeMon(id, 100, { shiny: false });
    mon.rank = 3;
    return { types, mon, stats: g.Game.statsOf(mon) };
  });
  const legRanked = await rankSolo([
    ...screen(LEG_POOL.filter((id) => !isMega(id)), foes, 15),
    ...LEG_POOL.filter(isMega)
  ], typeKey, 56);
  const nonLegRanked = await rankSolo([
    ...screen(NON_LEG_POOL.filter((id) => !isMega(id)), foes, 16),
    ...screen(NON_LEG_POOL.filter((id) => bucketOf(id) === 'guaranteed'), foes, 5),
    ...NON_LEG_POOL.filter((id) => bucketOf(id) === 'guaranteedR5'),
    ...screen(NON_LEG_POOL.filter((id) => bucketOf(id) === 'farmed'), foes, 5)
  ], typeKey, 51);
  const combined = [...legRanked, ...nonLegRanked].sort(compareSolo);
  const legends = historicalTeams(existing, true);
  const regulars = historicalTeams(existing, false);
  const oldNonLegend = existing?.topNonLegScores ?? [];
  const legendIds = await findFinalists(typeKey, combined, true, legends, [...oldNonLegend, ...existing?.topLegScores ?? []]);
  const nonLegendIds = await findFinalists(typeKey, nonLegRanked, false, regulars, oldNonLegend);

  return {
    type: typeKey,
    typeZh: typeZhMap[typeKey] || typeKey,
    color: siteMeta.types?.[typeKey]?.color || '#7c8696',
    enemy: analyzeEnemyPool(typeKey, foePool),
    ...await selectTypeChampions(typeKey, legendIds, nonLegendIds, legRanked, nonLegRanked),
    topLegScores: legRanked.slice(0, 12),
    topNonLegScores: [...new Set([
      ...nonLegRanked.slice(0, 12), ...nonLegRanked.filter(({ id }) => !isMega(id)).slice(0, 12)
    ])]
  };
}

export function solveTypeNoLegMega(typeKey, existing) {
  return solveType(typeKey, existing);
}

export function solveTypeMegaVariants(typeKey, existing) {
  return solveType(typeKey, existing);
}

export async function recheckType(typeKey, existing) {
  const legendIds = historicalTeams(existing, true);
  const nonLegendIds = historicalTeams(existing, false);
  // 旧数据可能只推荐了 R5 才能解锁的 Mega，缺档时重新建队。
  if (Object.values(CANDY_VARIANTS).some((variant) => !(variant.legend ? legendIds : nonLegendIds)
    .some((ids) => fitsCandyVariant(g, ids, variant) && fitsCandyTier(g, ids, 'r2')))) {
    return solveType(typeKey, existing);
  }
  const oldScores = (legend) => {
    const scores = new Map();
    for (const [key, variant] of Object.entries(CANDY_VARIANTS)) {
      if (variant.legend !== legend) continue;
      const pools = Object.values(existing[key]?.subsByTier ?? {});
      for (const row of [...existing[variant.subs] ?? [], ...pools.flat()]) {
        if (g.Game.DEX[row.id] && LEGEND_SET.has(row.id) === legend) scores.set(row.id, row);
      }
    }
    for (const row of (legend ? existing.topLegScores : existing.topNonLegScores) ?? []) {
      if (g.Game.DEX[row.id] && LEGEND_SET.has(row.id) === legend) scores.set(row.id, row);
    }
    return [...scores.values()].sort(compareSolo);
  };
  return {
    ...existing,
    ...await selectTypeChampions(typeKey, legendIds, nonLegendIds, oldScores(true), oldScores(false))
  };
}

export async function evalUniversalOnType(typeKey, teams, tierKeys) {
  const results = {};
  const verified = new Map();
  for (const { ids, key } of teams) {
    const lineup = ids.join(',');
    if (!verified.has(lineup)) {
      assertCandyTeam(g, ids, key);
      const tiers = {};
      for (const tier of tierKeys) tiers[tier] = await verify(ids, typeKey, tier);
      verified.set(lineup, tiers);
    }
    results[key] = verified.get(lineup);
  }
  return { type: typeKey, results, samples: VERIFY_DATES.length };
}

parentPort?.on('message', async (task) => {
  try {
    if (task.kind === 'solve-type') {
      const result = await solveType(task.typeKey, task.existing);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } else if (task.kind === 'solve-type-no-leg-mega') {
      const result = await solveTypeNoLegMega(task.typeKey, task.existing);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } else if (task.kind === 'solve-type-mega-variants') {
      const result = await solveTypeMegaVariants(task.typeKey, task.existing);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } else if (task.kind === 'recheck-type') {
      const result = await recheckType(task.typeKey, task.existing);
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
