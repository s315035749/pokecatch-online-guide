/**
 * v0.6.21 章节超级团体战（MegaChapters，共 10 只 / 19 个遇敌难度桶）求解 Worker
 *
 * 按 cache/app.js v0.6.21（Build f4cf2d402b）规则与共享成本模型求解。
 * 1. 全 6 区通池（#1–#721 含 Mega，排除阿尔宙斯 #493、未知图腾 #201 与特别形态 >=90000）；
 * 2. 不限传说数量（0–6 只传说均合法），每队最多 1 只 Mega，遵守 oneSpecies / FORMS.single / TEAM_APART；推荐配队中传说与幻兽锁非闪；
 * 3. 原版光环公式 Xn(team)：非闪光 R1–R5 按队均 1.15^rank 反向放大 Boss 血量(×Xt)与攻击(×Xt²)，R0 保持 1.00×，闪光宠固定按 1 计入（免疫光环）；
 * 4. 成本沿用 elite-cost-model.mjs。宝石累计 r(r+1)/2 颗，非传说 Mega 单价按 min(base, mega) 稀有度计算。
 *    Underground.offer() 过滤 tier === 4。至尊宝石仅由地下 150F+ 至尊晶洞与周二传说超级团体战产出，
 *    按 CONFIG.UNDERGROUND.GEM_PRICE[4] 的 5000 碎片参考价估算。Mega 入手沿用 10 类权重，口味成本为 20×max(0,t-1)。
 * 5. 同阵容 8 轴（进阶 × 口味 × 异色）正交超参数留档 + 边际成本联合剥离，不强求每队必达 80%，并执行 shiny -> normal 向下传播确保零倒挂。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { isTeamLegal } from '../../sim/core/pools.mjs';
import { FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, tasteSteps } from './elite-frontier.mjs';
import {
  MAX_SHINY_DEX_STEP,
  buildShinyDexReqs,
  createShinyDexApplier,
  normalizeBuildsShiny,
  shinyDexRegionOf,
  toMonBuildRecords
} from './shiny-dex-helper.mjs';
import {
  AXIS_DEFS,
  AXIS_LABEL_BY_CODE,
  GUARANTEED_MEGA_IDS,
  LEGEND_MEGA_IDS,
  actualGemUnitOf,
  axisCodeOf,
  baseRarityTierOf,
  evalTeamCostV2,
  formatTeamCostSummaryV2,
  jointPeelBuilds,
  megaStoneCost,
  select8AxisVariants
} from './elite-cost-model.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POKEDEX_PATH = path.resolve(__dirname, '../docs/.vitepress/data/pokedex-full.json');

const pokedexRaw = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
const pokedexTasteMap = new Map();
const pokedexNameMap = new Map();
for (const p of pokedexRaw.list || []) {
  if (p.nameZh) pokedexNameMap.set(p.id, p.nameZh);
  if (p.tasteRec?.main) {
    pokedexTasteMap.set(p.id, p.tasteRec.main.startsWith('辣') ? 'atk' : 'spa');
  }
}

const eng = await createEngine({ autoUpdate: false, indexStoryForSimulation: true });
const g = eng.g;
g.Game.load();
g.Game.save = () => {};

const applyShinyDex = createShinyDexApplier(g);
const TASTE_STEPS = tasteSteps(g.TASTES);
const MAX_TASTE_IDX = TASTE_STEPS.length - 1;

const LEG_MEGA_SET = new Set([...LEGEND_MEGA_IDS, ...(g.MegaRaid?.BOSSES || [])]);
const RNG_MEGA_SET = new Set(
  (pokedexRaw.list || [])
    .filter((p) => p.cat === 'mega' && !LEG_MEGA_SET.has(p.id) && !GUARANTEED_MEGA_IDS.has(p.id))
    .map((p) => p.id)
);

const GLOBAL_POOL = [];
const LEGEND_SET = new Set();
const NON_LEGEND_POOL = [];
const LEGEND_POOL = [];
for (const d of Object.values(g.Game.DEX || {})) {
  if (!d?.id) continue;
  const base = g.FORMS?.baseOf?.(d.id) ?? d.id;
  if (base < 1 || base > 721) continue;
  if (base === 493 || d.id === 493 || Math.floor(d.id / 100) === 493) continue;
  if (d.id >= 90000 || g.SPECIALS?.has?.(d.id) || d.isUnown || base === 201 || Math.floor(d.id / 100) === 201) continue;
  const isMega = Boolean(g.FORMS?.isMega?.(d.id));
  const evos = g.EVOLUTIONS?.[d.id];
  if (evos?.length && !d.legendary && !d.mythical && !isMega) continue;
  GLOBAL_POOL.push(d.id);
  const isLeg = Boolean(g.Game.isLegend?.(d.id) ?? (d.legendary || d.mythical));
  if (isLeg) {
    LEGEND_SET.add(d.id);
    LEGEND_POOL.push(d.id);
  } else {
    NON_LEGEND_POOL.push(d.id);
  }
}
const LEGAL_POOL_SET = new Set(GLOBAL_POOL);

const compKeyOf = (ids) => [...ids].sort((a, b) => a - b).join(',');
const signature = (ids, builds) =>
  `${ids.join(',')}|${builds.map((b) => `${b.s ? 1 : 0}:${b.s ? (b.sd || 0) : 0}:${b.t || 0}:${b.r || 0}`).join(',')}`;
const trialSeed = (foeId, encIdx, phase, trial) =>
  ((foeId * 5 + encIdx) * 1024 + phase * 256 + trial + 24000000);

const CATEGORIES = [
  { key: 'all', match: () => true },
  { key: 'zeroShiny', match: (e) => e.monBuilds.every((b) => !b.s) },
  { key: 'zeroLegend', match: (e) => Boolean(e.isZeroLegend) },
  { key: 'steady80', match: (e) => e.winRate >= 80 },
  { key: 'zeroTaste', match: (e) => e.monBuilds.every((b) => b.t === 0) },
  { key: 'zeroRank', match: (e) => e.monBuilds.every((b) => b.r === 0) },
  { key: 'noLegendMega', match: (e) => e.ids.every((id) => !LEG_MEGA_SET.has(id)) },
  { key: 'noRngMega', match: (e) => e.ids.every((id) => !RNG_MEGA_SET.has(id)) }
];

const metaCache = new Map();
function getMonMeta(id, foeTypes) {
  const key = `${id}|${(foeTypes || []).join(',')}`;
  if (metaCache.has(key)) return metaCache.get(key);
  const dex = g.Game.DEX[id] || {};
  const st = dex.stats || { atk: 100, spa: 100 };
  const isLegend = Boolean(g.Game.isLegend?.(id) ?? (dex.legendary || dex.mythical));
  const isMega = Boolean(g.FORMS?.isMega?.(id));
  let mainOff = pokedexTasteMap.get(id) ?? null;
  if (!mainOff) {
    mainOff = st.atk >= st.spa ? 'atk' : 'spa';
    if (foeTypes?.length) {
      const tmpMon = g.Game.makeMon(id, g.CONFIG.MAX_LEVEL, { shiny: false });
      const mv = g.Game.bestMoveAgainst(tmpMon, foeTypes);
      if (mv?.cat === 'phys') mainOff = 'atk';
      else if (mv?.cat === 'spec') mainOff = 'spa';
    }
  }
  const dump = mainOff === 'atk' ? 'spa' : 'atk';
  const flavorZh = mainOff === 'atk' ? '辣' : '涩';
  const actualGemCost = actualGemUnitOf(g, id);
  const baseRarityTier = baseRarityTierOf(g, id);
  const sreg = shinyDexRegionOf(g, id);
  const rec = { id, isLegend, isMega, mainOff, dump, flavorZh, actualGemCost, gemCost: actualGemCost, baseRarityTier, sreg };
  metaCache.set(key, rec);
  return rec;
}

function makeTasteObj(meta, tIdx) {
  if (tIdx <= 0) return null;
  const step = TASTE_STEPS[Math.min(MAX_TASTE_IDX, tIdx)];
  return { h: meta.dump, up: { [meta.mainOff]: step.n }, sw: {}, n: Math.max(0, step.k) };
}

function findRollIndex(raidKey, wantShiny) {
  for (let idx = 0; idx < 200; idx++) {
    g.Game.S.mega = { g: {}, s: {}, r: { [raidKey]: idx } };
    if (Boolean(g.MegaChapters.foe(raidKey).shiny) === wantShiny) return idx;
  }
  return 0;
}

// 修复后的生存加权候选评分（考虑双端天气倍率、招式命中与生存幂次 0.72）
function scoreCandidatesForRaid(raid) {
  const foeDex = g.Game.DEX[raid.mega] || {};
  const fTypes = foeDex.types || [];
  const fMon = g.Game.makeMon(raid.mega, 100, { shiny: false });
  const fst = g.Game.statsOf(fMon);
  const weather = raid.weather || raid.when || null;

  const weatherMult = (moveType, types) => {
    let mult = 1;
    if (weather === 'rain' && moveType === 'water') mult *= 1.2;
    if (weather === 'rain' && moveType === 'fire') mult *= 0.85;
    if (weather === 'storm' && moveType === 'electric') mult *= 1.15;
    if (weather === 'gale' && moveType === 'flying') mult *= 1.1;
    if ((weather === 'snow' || weather === 'blizzard') && moveType === 'ice') mult *= 1.15;
    if ((weather === 'snow' || weather === 'blizzard') && types?.includes('ice')) mult *= 1.05;
    return mult;
  };

  const scoreId = (id) => {
    const d = g.Game.DEX[id];
    if (!d) return -1;
    const m = g.Game.makeMon(id, 100, { shiny: false });
    const st = g.Game.statsOf(m);
    const mv = g.Game.bestMoveAgainst(m, fTypes);
    const foeMv = g.Game.bestMoveAgainst(fMon, d.types || []);

    const myOff = mv?.cat === 'phys' ? st.atk : st.spa;
    const foeDef = mv?.cat === 'phys' ? fst.def : fst.spd;
    const myStab = (d.types || []).includes(mv?.type) ? 1.5 : 1;
    const myEff = fTypes.reduce((acc, t) => acc * (g.TYPE_CHART?.[mv?.type]?.[t] ?? 1), 1);
    const myDps = (mv?.power || 40) * ((mv?.acc || 100) / 100) * myStab * myEff * weatherMult(mv?.type, d.types) * (myOff / Math.max(1, foeDef));

    const foeOff = foeMv?.cat === 'phys' ? fst.atk : fst.spa;
    const myDef = foeMv?.cat === 'phys' ? st.def : st.spd;
    const foeStab = fTypes.includes(foeMv?.type) ? 1.5 : 1;
    const foeEff = (d.types || []).reduce((acc, t) => acc * (g.TYPE_CHART?.[foeMv?.type]?.[t] ?? 1), 1);
    const foeDps = Math.max(1, (foeMv?.power || 40) * ((foeMv?.acc || 100) / 100) * foeStab * foeEff * weatherMult(foeMv?.type, fTypes) * (foeOff / Math.max(1, myDef)));

    const surv = st.hp / foeDps;
    return myDps * Math.pow(Math.max(0.1, surv), 0.72) * (st.spe >= fst.spe ? 1.06 : 1.0);
  };

  const legRanked = LEGEND_POOL.map((id) => ({ id, sc: scoreId(id) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).map((x) => x.id);
  const nonLegRanked = NON_LEGEND_POOL.map((id) => ({ id, sc: scoreId(id) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).map((x) => x.id);
  return { legRanked, nonLegRanked };
}

function buildDiverseTeams(rankings, maxTeams = 32) {
  const { legRanked, nonLegRanked } = rankings;
  const teams = [];
  const seen = new Set();

  const nonLegNoMega = nonLegRanked.filter((id) => !g.FORMS?.isMega?.(id));
  const nonLegNoRngMega = nonLegRanked.filter((id) => !RNG_MEGA_SET.has(id));
  const legNoMega = legRanked.filter((id) => !LEG_MEGA_SET.has(id));

  const canAddTo = (picked, id, banned = new Set()) => {
    if (banned.has(id) || !LEGAL_POOL_SET.has(id) || picked.includes(id)) return false;
    if (g.FORMS?.isMega?.(id) && picked.some((p) => g.FORMS?.isMega?.(p))) return false;
    const base = g.FORMS?.baseOf?.(id) ?? id;
    const sk = g.FORMS?.single?.(id) || `sp:${base}`;
    if (picked.some((p) => (g.FORMS?.baseOf?.(p) ?? p) === base || (g.FORMS?.single?.(p) || `sp:${g.FORMS?.baseOf?.(p) ?? p}`) === sk)) return false;
    if ((g.CONFIG.TEAM_APART || []).some(([a, bl]) => (id === a && picked.some((p) => bl.includes(p))) || (bl.includes(id) && picked.includes(a)))) return false;
    return true;
  };

  const buildOne = (legPool, nonPool, legTarget, banned = new Set(), offset = 0, forced = []) => {
    const picked = [];
    for (const id of forced) if (canAddTo(picked, id, banned)) picked.push(id);
    let lSkip = offset;
    for (const id of legPool) {
      if (picked.filter((x) => LEGEND_SET.has(x)).length >= legTarget) break;
      if (!canAddTo(picked, id, banned)) continue;
      if (lSkip > 0) { lSkip--; continue; }
      picked.push(id);
    }
    let nSkip = offset;
    for (const id of nonPool) {
      if (picked.length >= 6) break;
      if (!canAddTo(picked, id, banned)) continue;
      if (nSkip > 0) { nSkip--; continue; }
      picked.push(id);
    }
    for (const id of nonLegNoMega) {
      if (picked.length >= 6) break;
      if (canAddTo(picked, id, banned)) picked.push(id);
    }
    if (picked.length !== 6 || !isTeamLegal(g, picked, LEGAL_POOL_SET)) return null;
    return picked;
  };

  const push = (ids) => {
    if (!ids || ids.length !== 6 || !isTeamLegal(g, ids, LEGAL_POOL_SET)) return;
    const ck = compKeyOf(ids);
    if (!seen.has(ck)) { seen.add(ck); teams.push(ids); }
  };

  // 1. 纯非传说（无 Mega / 剧情必得 Mega / 刷取 Mega + 轮换）
  push(buildOne([], nonLegNoMega, 0));
  push(buildOne([], nonLegNoRngMega, 0));
  push(buildOne([], nonLegRanked, 0));
  push(buildOne([], nonLegNoMega, 0, new Set([nonLegNoMega[0]])));
  push(buildOne([], nonLegNoRngMega, 0, new Set([nonLegNoRngMega[0]])));

  // 2. 1–6 传说 × 无 Mega / 必得 Mega / 传说 Mega
  for (const k of [1, 2, 3, 4, 5, 6]) {
    push(buildOne(legNoMega, nonLegNoMega, k));
    push(buildOne(legNoMega, nonLegNoRngMega, k));
  }
  for (const k of [1, 2, 3, 4]) {
    push(buildOne(legRanked, nonLegNoMega, k));
  }
  // 3. 顶级剧情必得 Mega（如超级班基拉斯/路卡利欧/大嘴娃）显式搭配 0–4 传说核
  const topGuarMega = nonLegNoRngMega.find((id) => g.FORMS?.isMega?.(id));
  if (topGuarMega) {
    for (const k of [0, 1, 2, 3, 4]) {
      push(buildOne(legNoMega, nonLegNoMega, k, new Set(), 0, [topGuarMega]));
    }
  }
  // 4. 对核心 3-传说 0-Mega 队做单槽替换，防止漏掉类似大朝北鼻替换战槌龙的高耐久优解
  const base3 = buildOne(legNoMega, nonLegNoMega, 3);
  if (base3) {
    for (let i = 0; i < 6 && teams.length < maxTeams; i++) {
      for (const cand of [...nonLegNoRngMega.slice(0, 8), ...legNoMega.slice(0, 6)]) {
        if (base3.includes(cand)) continue;
        const swapped = base3.slice();
        swapped[i] = cand;
        if (isTeamLegal(g, swapped, LEGAL_POOL_SET)) push(swapped);
        if (teams.length >= maxTeams) break;
      }
    }
  }
  return teams.slice(0, maxTeams);
}

function deriveTierMeta(builds) {
  const maxR = Math.max(...builds.map((b) => b.r || 0));
  if (maxR > 0) return { idx: 2 + maxR, key: `shiny_R${maxR}`, label: `R${maxR}` };
  if (builds.some((b) => b.s && (b.sd || 0) > 0)) return { idx: 2, key: 'shiny_R0', label: '闪·R0' };
  if (builds.some((b) => b.t > 0)) return { idx: 1, key: 'taste20_R0', label: '口味·R0' };
  return { idx: 0, key: 'raw_R0', label: '裸面板 R0' };
}

function finalizeEntry(ids, metas, rawBuilds, vr) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  const costScore = evalTeamCostV2(metas, builds);
  const costSummary = formatTeamCostSummaryV2(metas, builds);
  const tierMeta = deriveTierMeta(builds);
  const monBuilds = toMonBuildRecords(metas, builds, TASTE_STEPS);
  const shinyDexReqs = buildShinyDexReqs(metas, builds);
  const legendCount = ids.filter((id) => LEGEND_SET.has(id)).length;
  const axisCode = axisCodeOf(builds);
  return {
    rank: 1,
    ids,
    namesZh: ids.map((id) => pokedexNameMap.get(id) || eng.getMonName(id)),
    axisCode,
    axisLabel: AXIS_LABEL_BY_CODE[axisCode],
    tierIdx: tierMeta.idx,
    tierKey: tierMeta.key,
    tierLabel: tierMeta.label,
    winRate: vr.winRate,
    avgKo: vr.avgKo,
    avgTurns: vr.avgTurns,
    bossHp: vr.bossHp || 0,
    isZeroLegend: legendCount === 0,
    legendCount,
    costScore,
    costSummary,
    ...(shinyDexReqs ? { shinyDexReqs } : {}),
    monBuilds,
    _wins: vr.wins
  };
}

function buildParetoFrontier(entries, minWins = 2) {
  const sorted = entries
    .filter((e) => e._wins >= minWins)
    .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.legendCount - b.legendCount || a.avgKo - b.avgKo || a.avgTurns - b.avgTurns);
  const frontier = [];
  for (const item of sorted) {
    if (item.winRate > (frontier.at(-1)?.winRate ?? 0)) frontier.push(item);
  }
  return frontier;
}

function sampleFrontier(frontier, maxCount) {
  if (frontier.length <= maxCount) return frontier;
  const pickIdx = new Set([0, frontier.length - 1]);
  const firstSteadyIdx = frontier.findIndex((x) => x.winRate >= 80);
  if (firstSteadyIdx > 0 && firstSteadyIdx < frontier.length - 1) pickIdx.add(firstSteadyIdx);
  for (let step = 1; pickIdx.size < maxCount && step < maxCount; step++) {
    pickIdx.add(Math.round((step * (frontier.length - 1)) / (maxCount - 1)));
  }
  return [...pickIdx].sort((a, b) => a - b).slice(0, maxCount).map((i) => frontier[i]);
}

function buildParetoTop10(entries) {
  const hasTwo = entries.some((e) => e._wins >= 2);
  const frontier = buildParetoFrontier(entries, hasTwo ? 2 : 1);
  return sampleFrontier(frontier, 10).map(({ _wins, ...entry }, idx) => ({ ...entry, rank: idx + 1 }));
}

function toSquadVariant(entry, variantIdx) {
  const isZeroShiny = entry.monBuilds.every((b) => !b.s);
  const isZeroTaste = entry.monBuilds.every((b) => b.t === 0);
  const isZeroRank = entry.monBuilds.every((b) => b.r === 0);
  const axisCode = entry.axisCode || axisCodeOf(entry.monBuilds);
  return {
    variantIdx,
    axisCode,
    axisLabel: AXIS_LABEL_BY_CODE[axisCode],
    tierIdx: entry.tierIdx,
    tierKey: entry.tierKey,
    tierLabel: entry.tierLabel,
    winRate: entry.winRate,
    avgKo: entry.avgKo,
    avgTurns: entry.avgTurns,
    bossHp: entry.bossHp || 0,
    costScore: entry.costScore,
    costSummary: entry.costSummary,
    ...(entry.shinyDexReqs ? { shinyDexReqs: entry.shinyDexReqs } : {}),
    isZeroShiny,
    isZeroTaste,
    isZeroRank,
    monBuilds: entry.monBuilds
  };
}

function buildSquadFromEntries(compKey, entries, minWins = 2) {
  const valid = entries.filter((e) => e._wins >= minWins);
  if (!valid.length) return null;

  const byOrder = new Map();
  for (const e of valid) {
    const ok = e.ids.join(',');
    if (!byOrder.has(ok)) byOrder.set(ok, []);
    byOrder.get(ok).push(e);
  }
  let chosen = null;
  let bestScore = Infinity;
  for (const list of byOrder.values()) {
    const hasNS = list.some((e) => e.monBuilds.every((b) => !b.s));
    const minC = Math.min(...list.map((e) => e.costScore));
    const maxW = Math.max(...list.map((e) => e.winRate));
    const sc = minC - (hasNS ? 500 : 0) - (maxW >= 80 ? 300 : 0);
    if (sc < bestScore) { bestScore = sc; chosen = list; }
  }

  const merged = select8AxisVariants(chosen, MAX_VARIANTS_PER_SQUAD);
  if (!merged.length) return null;

  const variants = merged.map((e, idx) => toSquadVariant(e, idx + 1));
  const sample = chosen[0];
  const nsV = variants.filter((v) => v.isZeroShiny);
  const ntV = variants.filter((v) => v.isZeroTaste);
  const nrV = variants.filter((v) => v.isZeroRank);
  return {
    rank: 1,
    compKey,
    ids: sample.ids,
    namesZh: sample.namesZh,
    isZeroLegend: sample.isZeroLegend,
    legendCount: sample.legendCount,
    hasZeroShiny: nsV.length > 0,
    hasZeroTaste: ntV.length > 0,
    hasZeroRank: nrV.length > 0,
    maxWinRate: Math.max(...variants.map((v) => v.winRate)),
    minCostScore: variants[0].costScore,
    minCostSummary: variants[0].costSummary,
    ...(nsV.length ? { minNoShinyCostScore: nsV[0].costScore } : {}),
    variants
  };
}

function squadCatMin(sq, catKey) {
  const cat = CATEGORIES.find((c) => c.key === catKey);
  let best = Infinity;
  for (const v of sq.variants) {
    const e = { ...v, ids: sq.ids, isZeroLegend: sq.isZeroLegend };
    if (cat.match(e) && v.costScore < best) best = v.costScore;
  }
  return best;
}

function selectDiverseSquads(allSquads, bestCompKey, maxSquads = MAX_SQUADS_PER_BUCKET) {
  if (allSquads.length <= maxSquads) {
    return allSquads
      .slice()
      .sort((a, b) => (a.compKey === bestCompKey ? -1 : b.compKey === bestCompKey ? 1 : a.minCostScore - b.minCostScore || a.legendCount - b.legendCount || b.maxWinRate - a.maxWinRate))
      .map((s, idx) => ({ ...s, rank: idx + 1 }));
  }

  const picked = [];
  const pickedKeys = new Set();
  const memberFreq = new Map();
  const addSquad = (s) => {
    if (!s || pickedKeys.has(s.compKey) || picked.length >= maxSquads) return false;
    pickedKeys.add(s.compKey);
    picked.push(s);
    for (const id of s.ids) memberFreq.set(id, (memberFreq.get(id) || 0) + 1);
    return true;
  };

  // 必保全部 8 项校验口径最优席位（含桶级稳过，不强求每队都 80%）
  addSquad(allSquads.find((s) => s.compKey === bestCompKey));
  for (const cat of CATEGORIES) {
    if (cat.key === 'all') continue;
    const winner = allSquads
      .map((s) => ({ s, c: squadCatMin(s, cat.key) }))
      .filter((x) => Number.isFinite(x.c))
      .sort((a, b) => a.c - b.c || a.s.legendCount - b.s.legendCount || b.s.maxWinRate - a.s.maxWinRate)[0]?.s;
    addSquad(winner);
  }
  addSquad(allSquads.filter((s) => s.isZeroLegend && s.maxWinRate >= 80).sort((a, b) => a.minCostScore - b.minCostScore || b.maxWinRate - a.maxWinRate)[0]);
  addSquad(allSquads.filter((s) => s.legendCount >= 2 && s.maxWinRate >= 80).sort((a, b) => a.minCostScore - b.minCostScore || b.maxWinRate - a.maxWinRate)[0]);

  const costs = allSquads.map((s) => s.minCostScore);
  const minC = Math.min(...costs);
  const spanC = Math.max(1000, Math.max(...costs) - minC);
  while (picked.length < maxSquads) {
    let bestCand = null;
    let bestSc = -Infinity;
    for (const s of allSquads) {
      if (pickedKeys.has(s.compKey)) continue;
      let maxOv = 0;
      for (const p of picked) {
        const pSet = new Set(p.ids);
        const ov = s.ids.filter((id) => pSet.has(id)).length;
        if (ov > maxOv) maxOv = ov;
      }
      const avgF = s.ids.reduce((acc, id) => acc + (memberFreq.get(id) || 0), 0) / 6;
      const costNorm = (s.minCostScore - minC) / spanC;
      const wrBonus = s.maxWinRate >= 80 ? 0.65 : s.maxWinRate / 160;
      const sc = 2.0 - costNorm * 1.1 + wrBonus + (s.isZeroLegend ? 0.45 : 0) + (s.hasZeroShiny ? 0.45 : 0) - (maxOv / 6) * 2.2 - avgF * 0.35;
      if (sc > bestSc) { bestSc = sc; bestCand = s; }
    }
    if (!bestCand) break;
    addSquad(bestCand);
  }

  return picked
    .sort((a, b) => {
      if (a.compKey === bestCompKey) return -1;
      if (b.compKey === bestCompKey) return 1;
      return a.minCostScore - b.minCostScore || b.maxWinRate - a.maxWinRate || a.legendCount - b.legendCount;
    })
    .map((s, idx) => ({ ...s, rank: idx + 1 }));
}

async function solveChapterRaid(task) {
  const { raidKey } = task;
  const raid = g.MegaChapters.RAIDS.find((r) => r.key === raidKey);
  if (!raid) throw new Error(`Unknown MegaChapters raid: ${raidKey}`);

  const foeTypes = g.Game.DEX[raid.mega]?.types || [];
  const metasFor = (ids) => ids.map((id) => getMonMeta(id, foeTypes));
  const rankings = scoreCandidatesForRaid(raid);
  const candidates = buildDiverseTeams(rankings, 32);

  await eng.runOnce(
    {
      mode: 'league',
      target: 'kalos',
      tier: 1,
      team: candidates[0].map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: raid.reg })),
      env: {}
    },
    410000 + raid.mega * 13,
    false
  );
  if (g.WEATHER?.force) g.WEATHER.force(raid.when || 'clear');

  const node = g.MegaChapters.node(raid.key);
  const zId = g.MegaChapters.zoneId(raid.key);
  const encounterKeys = raid.shiny ? ['shiny'] : ['shiny', 'normal'];

  const solvedBuckets = {};
  let upperVerifiedList = [];

  for (const encKey of encounterKeys) {
    const bossShiny = encKey === 'shiny';
    const encIdx = bossShiny ? 2 : 1;
    const rollIdx = findRollIndex(raid.key, bossShiny);
    const probeCache = new Map();
    let firstApply = true;

    const applyTeam = (ids, metas, rawBuilds) => {
      const builds = normalizeBuildsShiny(metas, rawBuilds);
      applyShinyDex(metas, builds, firstApply);
      firstApply = false;
      const S = g.Game.S;
      S.mons = ids.map((id, i) => {
        const b = builds[i];
        const m = metas[i];
        const mon = g.Game.makeMon(id, g.CONFIG.MAX_LEVEL, { shiny: !m.isLegend && Boolean(b.s) && b.sd > 0 });
        mon.uid = `sim_${i + 1}`;
        mon.reg = raid.reg;
        mon.rank = b.r || 0;
        const taste = makeTasteObj(m, b.t || 0);
        if (taste) mon.taste = taste;
        mon.hp = g.Game.maxHp(mon);
        return mon;
      });
      S.team = S.mons.map((m) => m.uid);
      S.road = [...S.team];
      S.zoneTeams = { [zId]: [...S.team] };
      return builds;
    };

    const runSingle = () => {
      const S = g.Game.S;
      S.mega = { g: {}, s: {}, r: { [raid.key]: rollIdx } };
      const adv = g.Adventure.state;
      adv.event = null;
      adv.tower = null;
      adv.league = null;
      adv.zone = { id: zId, foe: raid.mega, level: g.CONFIG.MAX_LEVEL, back: 0, mch: raid.key };
      adv.nodes = [
        {
          name: node.name,
          bg: node.bg,
          fallback: node.fallback,
          scene: node.scene,
          indoor: node.indoor,
          climate: node.climate,
          habitat: node.habitat,
          ch: node.ch,
          type: 'wild',
          areas: node.areas,
          megaRaid: raid.key
        }
      ];
      adv.node = 0;
      adv.battle = null;
      adv.pending = null;
      g.Game.healTeam();

      let cleared = false;
      let totalTurns = 0;
      let bossHp = 0;
      for (let st = 0; st < 4000; st++) {
        if (adv.pending) { adv.pending = null; adv.node++; continue; }
        const hadBattle = !!adv.battle;
        const prevTurn = adv.battle?.turn || 0;
        const evs = g.Adventure.step();
        if (adv.battle?.enemies?.[0] && !bossHp) bossHp = adv.battle.enemies[0].hp;
        const afterTurn = g.Adventure.state.battle?.turn || 0;
        if (afterTurn > prevTurn) totalTurns += afterTurn - prevTurn;
        else if (hadBattle && !g.Adventure.state.battle && evs.some((e) => e.type === 'attack' || e.type === 'victory' || e.type === 'defeat')) {
          totalTurns += 1;
        }
        if (evs.some((e) => e.type === 'victory' || e.type === 'megaGem' || e.type === 'megaRaidWon')) {
          cleared = true;
          break;
        }
        if (evs.some((e) => e.type === 'defeat' || e.type === 'noTeam' || e.type === 'fled' || e.type === 'megaRaidGone')) {
          cleared = false;
          break;
        }
      }
      const alive = S.mons.filter((m) => m.hp > 0).length;
      return { cleared, totalTurns, ko: Math.max(0, S.mons.length - alive), bossHp };
    };

    const evalPass = (ids, metas, rawBuilds, runs = 16, minWins = 2) => {
      const builds = normalizeBuildsShiny(metas, rawBuilds);
      const key = `${signature(ids, builds)}|${runs}:${minWins}`;
      if (probeCache.has(key)) return probeCache.get(key);
      applyTeam(ids, metas, builds);
      const maxLosses = runs - minWins;
      let wins = 0;
      let losses = 0;
      for (let i = 0; i < runs; i++) {
        eng.setSeed(trialSeed(raid.mega, encIdx, 0, i));
        const r = runSingle();
        if (r.cleared) wins++;
        else losses++;
        if (wins >= minWins) break;
        if (losses > maxLosses) break;
      }
      const ok = wins >= minWins;
      probeCache.set(key, ok);
      return ok;
    };

    const evalFull = (ids, metas, rawBuilds, runs = FINAL_EVAL_RUNS) => {
      const builds = normalizeBuildsShiny(metas, rawBuilds);
      applyTeam(ids, metas, builds);
      let wins = 0;
      let totalTurns = 0;
      let totalKo = 0;
      let bossHp = 0;
      for (let i = 0; i < runs; i++) {
        eng.setSeed(trialSeed(raid.mega, encIdx, 1, i));
        const r = runSingle();
        if (r.cleared) wins++;
        totalTurns += r.totalTurns;
        totalKo += r.ko;
        if (r.bossHp) bossHp = r.bossHp;
      }
      return {
        wins,
        runs,
        winRate: +((wins / runs) * 100).toFixed(1),
        avgKo: +(totalKo / runs).toFixed(2),
        avgTurns: +(totalTurns / runs).toFixed(1),
        bossHp
      };
    };

    const verified = new Map();
    const record100 = (ids, metas, rawBuilds) => {
      const builds = normalizeBuildsShiny(metas, rawBuilds);
      const key = signature(ids, builds);
      if (!verified.has(key)) {
        const vr = evalFull(ids, metas, builds, FINAL_EVAL_RUNS);
        verified.set(key, finalizeEntry(ids, metas, builds, vr));
      }
      return verified.get(key);
    };

    // 1. 向下传播：将 shiny 全部优胜解直接注入 normal 做 100 局复验，彻底杜绝跨遇敌倒挂
    for (const up of upperVerifiedList) {
      const metas = metasFor(up.ids);
      const builds = up.monBuilds.map((b) => ({ s: Boolean(b.s), sd: b.sd || 0, t: b.t || 0, r: b.r || 0 }));
      record100(up.ids, metas, builds);
    }

    // 2. 宽屏初筛（16 局，避免旧版 6 局误杀低胜率裸面板首通解）
    const probed = [];
    for (const ids of candidates) {
      const metas = metasFor(ids);
      const rawB = metas.map(() => ({ s: false, sd: 0, t: 0, r: 0 }));
      const tasteB = metas.map(() => ({ s: false, sd: 0, t: MAX_TASTE_IDX, r: 0 }));
      const shinyB = metas.map((m) => ({ s: !m.isLegend, sd: !m.isLegend ? MAX_SHINY_DEX_STEP : 0, t: MAX_TASTE_IDX, r: 0 }));
      const rawOk = evalPass(ids, metas, rawB, 16, 1);
      const tasteOk = rawOk || evalPass(ids, metas, tasteB, 16, 1);
      const rawSteady = rawOk && evalPass(ids, metas, rawB, 16, 13);
      const tasteSteady = rawSteady || (tasteOk && evalPass(ids, metas, tasteB, 16, 13));
      const shinyOk = tasteOk || (metas.some((m) => !m.isLegend) && evalPass(ids, metas, shinyB, 16, 1));
      const megaC = metas.reduce((s, m) => s + megaStoneCost(m, false), 0);

      if (rawOk || tasteOk || shinyOk) {
        probed.push({
          ids,
          metas,
          compKey: compKeyOf(ids),
          isZeroLegend: ids.every((id) => !LEGEND_SET.has(id)),
          legendCount: ids.filter((id) => LEGEND_SET.has(id)).length,
          noLM: ids.every((id) => !LEG_MEGA_SET.has(id)),
          noRM: ids.every((id) => !RNG_MEGA_SET.has(id)),
          noMega: ids.every((id) => !g.FORMS?.isMega?.(id)),
          megaC,
          rawOk,
          tasteOk,
          rawSteady,
          tasteSteady,
          shinyOk
        });
      }
    }

    // 精选最多 12 套高多样性候选进入 8 轴联合剥离 + 100 局终验
    const shortlist = [];
    const sKeys = new Set();
    const pushS = (p) => {
      if (!p || sKeys.has(p.compKey) || shortlist.length >= 12) return;
      sKeys.add(p.compKey);
      shortlist.push(p);
    };
    const rankP = (a, b) =>
      Number(b.rawSteady) - Number(a.rawSteady) ||
      a.megaC - b.megaC ||
      Number(b.rawOk) - Number(a.rawOk) ||
      Number(b.tasteSteady) - Number(a.tasteSteady) ||
      Number(b.tasteOk) - Number(a.tasteOk) ||
      a.legendCount - b.legendCount;

    pushS(probed.filter((p) => p.noMega && p.rawOk).sort(rankP)[0]);
    pushS(probed.filter((p) => p.noMega && p.tasteSteady).sort(rankP)[0]);
    pushS(probed.filter((p) => !p.noMega && p.megaC === 0 && p.rawOk).sort(rankP)[0]);
    pushS(probed.filter((p) => p.isZeroLegend && p.noRM).sort(rankP)[0]);
    pushS(probed.filter((p) => p.isZeroLegend && p.noMega).sort(rankP)[0]);
    pushS(probed.filter((p) => p.legendCount === 1 && p.noLM && p.noRM).sort(rankP)[0]);
    pushS(probed.filter((p) => p.legendCount >= 2 && p.noLM && p.noRM).sort(rankP)[0]);
    pushS(probed.filter((p) => p.legendCount >= 4 && p.noLM).sort(rankP)[0]);
    for (const p of probed.slice().sort(rankP)) pushS(p);

    // 3. 对每支入围阵容执行 8 轴正交超参数求解（边际成本联合剥离 + 100 局实测确认）
    for (const p of shortlist) {
      const { ids, metas } = p;
      const hasNonLeg = metas.some((m) => !m.isLegend);
      const raw0 = record100(ids, metas, metas.map(() => ({ s: false, sd: 0, t: 0, r: 0 })));
      if (raw0.winRate >= 100) continue; // 纯裸面板已 100%，其余轴均被严格支配

      const tasteMax = record100(ids, metas, metas.map(() => ({ s: false, sd: 0, t: MAX_TASTE_IDX, r: 0 })));

      const runAxisPeel = (ax, startBuilds, runs, minWins) => {
        if (!evalPass(ids, metas, startBuilds, runs, minWins)) return null;
        const peeled = jointPeelBuilds(
          metas,
          startBuilds,
          (cand) => evalPass(ids, metas, cand, runs, minWins),
          { allowRank: ax.allowRank, allowTaste: ax.allowTaste, allowShiny: ax.allowShiny, maxSteps: 36 }
        );
        const rec = record100(ids, metas, peeled);
        // 若独立 100 局回落，则同时登记起点配置作为稳妥备份
        if ((minWins <= 2 && rec._wins < 2) || (minWins >= 12 && rec.winRate < 80)) {
          record100(ids, metas, startBuilds);
        }
        return rec;
      };

      for (const ax of AXIS_DEFS) {
        if (ax.code === '000') continue;
        if (ax.allowShiny && !hasNonLeg) continue;
        // 章节团本非闪升阶受光环惩罚：仅在 0 闪 R0 无法过关时才探 100/110
        if (ax.allowRank && !ax.allowShiny && (raw0._wins >= 2 || tasteMax._wins >= 2)) continue;

        let start = null;
        if (!ax.allowRank) {
          start = metas.map((m) => ({
            s: ax.allowShiny && !m.isLegend,
            sd: ax.allowShiny && !m.isLegend ? MAX_SHINY_DEX_STEP : 0,
            t: ax.allowTaste ? MAX_TASTE_IDX : 0,
            r: 0
          }));
        } else if (ax.allowShiny) {
          // 闪光非传说免疫光环：尝试 R1/R2 搭配中/高闪图，让联合剥离器发现“低闪图 + 1 颗便宜宝石”的甜点解！
          const sLowSdR1 = metas.map((m) => ({
            s: !m.isLegend,
            sd: !m.isLegend ? 2 : 0,
            t: ax.allowTaste ? MAX_TASTE_IDX : 0,
            r: !m.isLegend ? 1 : 0
          }));
          const sFullR1 = metas.map((m) => ({
            s: !m.isLegend,
            sd: !m.isLegend ? MAX_SHINY_DEX_STEP : 0,
            t: ax.allowTaste ? MAX_TASTE_IDX : 0,
            r: !m.isLegend ? 1 : 0
          }));
          const sFullR2 = metas.map((m) => ({
            s: !m.isLegend,
            sd: !m.isLegend ? MAX_SHINY_DEX_STEP : 0,
            t: ax.allowTaste ? MAX_TASTE_IDX : 0,
            r: !m.isLegend ? 2 : 0
          }));
          if (raw0.winRate < 80) {
            if (!runAxisPeel(ax, sLowSdR1, 16, 13)) {
              if (!runAxisPeel(ax, sFullR1, 16, 13)) {
                runAxisPeel(ax, sFullR2, 16, 13);
              }
            }
          }
          if (raw0._wins < 2) {
            if (!runAxisPeel(ax, sLowSdR1, 16, 2)) {
              runAxisPeel(ax, sFullR1, 16, 2);
            }
          }
          continue;
        } else {
          start = metas.map((m) => ({
            s: false,
            sd: 0,
            t: ax.allowTaste ? MAX_TASTE_IDX : 0,
            r: m.isMega ? 0 : 1
          }));
        }

        if (raw0._wins < 2) runAxisPeel(ax, start, 16, 2);
        if (raw0.winRate < 80) {
          const hit = runAxisPeel(ax, start, 16, 13);
          // 即使未达 80%，对 0 阶轴也记录其 100 局上限（不强求每队必达 80%）
          if (!hit && !ax.allowRank) record100(ids, metas, start);
        }
      }
    }

    const allEntries = [...verified.values()];
    const paretoList = buildParetoTop10(allEntries);
    const best = paretoList[0];
    if (!best) throw new Error(`无合法通解: ${raid.key}/${encKey}`);

    const hasTwo = allEntries.some((e) => e._wins >= 2);
    const minWins = hasTwo ? 2 : 1;
    const byComp = new Map();
    for (const e of allEntries) {
      if (e._wins < minWins) continue;
      const ck = compKeyOf(e.ids);
      if (!byComp.has(ck)) byComp.set(ck, []);
      byComp.get(ck).push(e);
    }
    const allSquads = [];
    for (const [ck, list] of byComp.entries()) {
      const sq = buildSquadFromEntries(ck, list, minWins);
      if (sq) allSquads.push(sq);
    }
    const squads = selectDiverseSquads(allSquads, compKeyOf(best.ids), MAX_SQUADS_PER_BUCKET);

    solvedBuckets[encKey] = {
      encounter: encKey,
      minTierKey: best.tierKey,
      minTierLabel: best.tierLabel,
      minCostSummary: best.costSummary,
      minCostScore: best.costScore,
      bossHp: best.bossHp,
      top10: paretoList,
      squads
    };

    if (encKey === 'shiny') {
      const upMap = new Map();
      for (const t of paretoList) upMap.set(signature(t.ids, t.monBuilds), t);
      for (const sq of squads) {
        for (const v of sq.variants) upMap.set(signature(sq.ids, v.monBuilds), { ...v, ids: sq.ids });
      }
      upperVerifiedList = [...upMap.values()];
    }
  }

  return { id: task.id, raidKey, encounters: solvedBuckets };
}

export { solveChapterRaid };

if (parentPort) {
  parentPort.on('message', async (task) => {
    try {
      const result = await solveChapterRaid(task);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } catch (err) {
      parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
    }
  });
}
