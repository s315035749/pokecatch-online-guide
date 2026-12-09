/**
 * v0.6.1 章节超级团体战（MegaChapters，共 10 只 / 19 个遇敌难度桶）求解 Worker
 *
 * 100% 对齐原版 cache/app.js v0.6.1 实机规则：
 * 1. 全 6 区通池（#1–#721 含 Mega，排除世界 Boss 阿尔宙斯 #493、未知图腾 #201 与特别形态 >=90000）；
 * 2. 走冒险出战队（activeTeam）：不限传说数量（0–6 只传说均合法），每队最多 1 只 Mega，遵守 oneSpecies / FORMS.single / TEAM_APART；推荐配队中传说与幻兽锁非闪；
 * 3. 原版光环公式 Xn(team)：非闪光 R1–R5 按队均 1.15^rank 反向放大 Boss 血量(×Xt)与攻击(×Xt²)，因此 R0 保持 1.00× 最优，而闪光宠在 Xn 中固定按 1 计入（完全免疫光环惩罚）；
 * 4. 9 只天气团体战同时求解 normal（普通 90% 遇敌）与 shiny（闪光 10% 遇敌，全属性 +10%）；Ch.90 超级路卡利欧仅求解 shiny（100% 闪光遇敌，必掉闪光进化石）；
 * 5. 每桶覆盖 0 传说 / 1 传说 / 多传说、0 异色、0 口味、R0、不含传说 Mega、不含刷取 Mega 与 ≥80% 稳过解，并执行 shiny -> normal 跨遇敌向下传播，全部配置经固定种子 100 局终验。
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
  REGION_ORDER,
  buildShinyDexReqs,
  createShinyDexApplier,
  formatTeamCostSummaryWithShinyDex,
  normalizeBuildsShiny,
  teamTotalCostWithShinyDex,
  toMonBuildRecords
} from './shiny-dex-helper.mjs';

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
const GEM_COST_BY_TIER = [100, 170, 340, 1000, 1000, 3000];

const LEG_MEGA_SET = new Set(g.MegaRaid?.BOSSES || []);
const GUARANTEED_MEGA_SET = new Set([
  70031, 70061, 70062, 70091, 72481, 73031, 74481,
  71151, 72821, 73731, 73761, 74451, 75311
]);
const RNG_MEGA_SET = new Set(
  (pokedexRaw.list || [])
    .filter((p) => p.cat === 'mega' && !LEG_MEGA_SET.has(p.id) && !GUARANTEED_MEGA_SET.has(p.id))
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

// 针对章节超级团体战光环机制（非闪 R1+ 会反向加强 Boss，闪光 R1+ 免疫光环）定制阶梯：
// 优先探测 R0（裸面板 / 单味 / 闪+单味），仅在必要时探测「闪光非传说升阶」
const NO_SHINY_LADDER = [
  { idx: 0, key: 'raw_R0', s: false, sd: 0, t: 0, r: 0 },
  { idx: 1, key: 'taste20_R0', s: false, sd: 0, t: MAX_TASTE_IDX, r: 0 }
];
const SHINY_LADDER = [
  { idx: 0, key: 'raw_R0', s: false, sd: 0, t: 0, r: 0 },
  { idx: 1, key: 'taste20_R0', s: false, sd: 0, t: MAX_TASTE_IDX, r: 0 },
  { idx: 2, key: 'shiny_R0', s: true, sd: MAX_SHINY_DEX_STEP, t: MAX_TASTE_IDX, r: 0 },
  { idx: 3, key: 'shiny_R1', s: true, sd: MAX_SHINY_DEX_STEP, t: MAX_TASTE_IDX, r: 1 },
  { idx: 4, key: 'shiny_R2', s: true, sd: MAX_SHINY_DEX_STEP, t: MAX_TASTE_IDX, r: 2 },
  { idx: 5, key: 'shiny_R3', s: true, sd: MAX_SHINY_DEX_STEP, t: MAX_TASTE_IDX, r: 3 }
];

function getMonMeta(id, foeTypes) {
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
  const tierIdx = g.Game.tierIndex?.(g.Game.candyFamily?.(id) ?? id) ?? (isMega ? 5 : isLegend ? 3 : 2);
  const gemCost = isMega ? 3000 : isLegend ? 1000 : GEM_COST_BY_TIER[Math.min(5, Math.max(0, tierIdx))] || 340;
  const sreg = g.Game.regionOfDex?.(id) || 'kanto';
  return { id, isLegend, isMega, mainOff, dump, flavorZh, gemCost, sreg };
}

function makeTasteObj(meta, tIdx) {
  if (tIdx <= 0) return null;
  const step = TASTE_STEPS[Math.min(MAX_TASTE_IDX, tIdx)];
  return { h: meta.dump, up: { [meta.mainOff]: step.n }, sw: {}, n: Math.max(0, step.k) };
}

function makeLadderBuilds(metas, ladderObj) {
  // 闪光阶梯仅给非传说升阶（传说锁非闪，升阶会触发 Xn 光环惩罚，保持 R0！）
  return normalizeBuildsShiny(
    metas,
    metas.map((m) => ({
      s: !m.isLegend && ladderObj.s,
      sd: !m.isLegend && ladderObj.s ? ladderObj.sd : 0,
      t: ladderObj.t,
      r: !m.isLegend && ladderObj.s ? ladderObj.r : 0
    }))
  );
}

function findRollIndex(raidKey, wantShiny) {
  for (let idx = 0; idx < 200; idx++) {
    g.Game.S.mega = { g: {}, s: {}, r: { [raidKey]: idx } };
    if (Boolean(g.MegaChapters.foe(raidKey).shiny) === wantShiny) return idx;
  }
  return 0;
}

function scoreCandidatesForRaid(raid) {
  const foeDex = g.Game.DEX[raid.mega] || {};
  const fTypes = foeDex.types || [];
  const fMon = g.Game.makeMon(raid.mega, 100, { shiny: false });
  const weather = raid.weather || raid.when || null;

  const scoreId = (id) => {
    const d = g.Game.DEX[id];
    if (!d) return -1;
    const m = g.Game.makeMon(id, 100, { shiny: false });
    const mv = g.Game.bestMoveAgainst(m, fTypes);
    const st = g.Game.statsOf(m);
    const off = mv?.cat === 'phys' ? st.atk : st.spa;
    const stab = (d.types || []).includes(mv?.type) ? 1.5 : 1;
    const eff = fTypes.reduce((acc, t) => acc * (g.TYPE_CHART?.[mv?.type]?.[t] ?? 1), 1);
    const foeMv = g.Game.bestMoveAgainst(fMon, d.types || []);
    const defEff = (d.types || []).reduce((acc, t) => acc * (g.TYPE_CHART?.[foeMv?.type]?.[t] ?? 1), 1);
    let wMult = 1;
    if (weather === 'rain' && mv?.type === 'water') wMult = 1.35;
    if (weather === 'rain' && mv?.type === 'fire') wMult = 0.65;
    if ((weather === 'snow' || weather === 'blizzard') && (d.types || []).includes('ice')) wMult *= 1.15;
    const bulk = (st.hp * (foeMv?.cat === 'phys' ? st.def : st.spd)) / Math.max(0.25, defEff);
    return off * (mv?.power || 60) * stab * eff * wMult * Math.pow(bulk, 0.35);
  };

  const legRanked = LEGEND_POOL.map((id) => ({ id, sc: scoreId(id) })).sort((a, b) => b.sc - a.sc).map((x) => x.id);
  const nonLegRanked = NON_LEGEND_POOL.map((id) => ({ id, sc: scoreId(id) })).sort((a, b) => b.sc - a.sc).map((x) => x.id);
  return { legRanked, nonLegRanked };
}

function buildDiverseTeams(rankings, maxTeams = 28) {
  const { legRanked, nonLegRanked } = rankings;
  const teams = [];
  const seen = new Set();

  const nonLegNoMega = nonLegRanked.filter((id) => !g.FORMS?.isMega?.(id));
  const nonLegNoRngMega = nonLegRanked.filter((id) => !RNG_MEGA_SET.has(id));
  const legNoMega = legRanked.filter((id) => !LEG_MEGA_SET.has(id));

  const buildOne = (legPool, nonPool, legTarget, banned = new Set(), offset = 0) => {
    const picked = [];
    const canAdd = (id) => {
      if (banned.has(id) || !LEGAL_POOL_SET.has(id)) return false;
      const isMega = Boolean(g.FORMS?.isMega?.(id));
      if (isMega && picked.some((p) => g.FORMS?.isMega?.(p))) return false;
      const base = g.FORMS?.baseOf?.(id) ?? id;
      const sk = g.FORMS?.single?.(id) || `sp:${base}`;
      if (picked.some((p) => (g.FORMS?.baseOf?.(p) ?? p) === base || (g.FORMS?.single?.(p) || `sp:${g.FORMS?.baseOf?.(p) ?? p}`) === sk)) return false;
      if ((g.CONFIG.TEAM_APART || []).some(([a, bl]) => (id === a && picked.some((p) => bl.includes(p))) || (bl.includes(id) && picked.includes(a)))) return false;
      return true;
    };
    let lSkip = offset;
    for (const id of legPool) {
      if (picked.length >= legTarget) break;
      if (!canAdd(id)) continue;
      if (lSkip > 0) { lSkip--; continue; }
      picked.push(id);
    }
    let nSkip = offset;
    for (const id of nonPool) {
      if (picked.length >= 6) break;
      if (!canAdd(id)) continue;
      if (nSkip > 0) { nSkip--; continue; }
      picked.push(id);
    }
    for (const id of nonLegNoMega) {
      if (picked.length >= 6) break;
      if (canAdd(id)) picked.push(id);
    }
    if (picked.length !== 6 || !isTeamLegal(g, picked, LEGAL_POOL_SET)) return null;
    return picked;
  };

  const push = (ids) => {
    if (!ids) return;
    const ck = compKeyOf(ids);
    if (!seen.has(ck)) {
      seen.add(ck);
      teams.push(ids);
    }
  };

  // 1. 纯非传说（无 Mega / 仅必得 Mega / 含刷取 Mega + 多样化轮换）
  push(buildOne([], nonLegNoMega, 0));
  push(buildOne([], nonLegNoRngMega, 0));
  push(buildOne([], nonLegRanked, 0));
  push(buildOne([], nonLegNoMega, 0, new Set([nonLegNoMega[0]])));
  push(buildOne([], nonLegNoMega, 0, new Set([nonLegNoMega[1]])));
  push(buildOne([], nonLegNoMega, 0, new Set([nonLegNoMega[0], nonLegNoMega[1]])));
  push(buildOne([], nonLegNoRngMega, 0, new Set([nonLegNoRngMega[0]])));
  push(buildOne([], nonLegRanked, 0, new Set(), 1));
  push(buildOne([], nonLegNoMega, 0, new Set(), 2));

  // 2. 1 传说（无传说 Mega / 含传说 Mega / 无刷取 Mega）
  push(buildOne(legNoMega, nonLegNoMega, 1));
  push(buildOne(legNoMega, nonLegNoRngMega, 1));
  push(buildOne(legRanked, nonLegNoMega, 1));
  push(buildOne(legNoMega, nonLegRanked, 1));
  push(buildOne(legNoMega, nonLegNoMega, 1, new Set([legNoMega[0]])));

  // 3. 多传说（2 / 3 / 4 / 6 传说，充分利用章节超级团体战不限传说规则！）
  push(buildOne(legNoMega, nonLegNoMega, 2));
  push(buildOne(legNoMega, nonLegNoMega, 3));
  push(buildOne(legNoMega, nonLegNoMega, 4));
  push(buildOne(legNoMega, nonLegNoMega, 6));
  push(buildOne(legRanked, nonLegNoMega, 2));
  push(buildOne(legRanked, nonLegNoMega, 4));
  push(buildOne(legRanked, nonLegNoMega, 6));
  push(buildOne(legNoMega, nonLegNoMega, 6, new Set([legNoMega[0]])));
  push(buildOne(legNoMega, nonLegNoMega, 3, new Set([legNoMega[0], nonLegNoMega[0]])));
  push(buildOne(legNoMega, nonLegNoRngMega, 2, new Set(), 1));
  push(buildOne(legRanked, nonLegNoRngMega, 3, new Set(), 1));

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
  const costScore = teamTotalCostWithShinyDex(metas, builds);
  const costSummary = formatTeamCostSummaryWithShinyDex(metas, builds);
  const tierMeta = deriveTierMeta(builds);
  const monBuilds = toMonBuildRecords(metas, builds, TASTE_STEPS);
  const shinyDexReqs = buildShinyDexReqs(metas, builds);
  const legendCount = ids.filter((id) => LEGEND_SET.has(id)).length;
  return {
    rank: 1,
    ids,
    namesZh: ids.map((id) => pokedexNameMap.get(id) || eng.getMonName(id)),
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
  return {
    variantIdx,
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

  const allF = buildParetoFrontier(chosen, minWins);
  const nsF = buildParetoFrontier(chosen.filter((e) => e.monBuilds.every((b) => !b.s)), minWins);
  const ntF = buildParetoFrontier(chosen.filter((e) => e.monBuilds.every((b) => b.t === 0)), minWins);
  const nrF = buildParetoFrontier(chosen.filter((e) => e.monBuilds.every((b) => b.r === 0)), minWins);
  const steadyFirst = allF.find((e) => e.winRate >= 80);
  const steadyNS = nsF.find((e) => e.winRate >= 80);

  const mergedMap = new Map();
  const pushE = (e) => {
    if (!e || mergedMap.size >= MAX_VARIANTS_PER_SQUAD) return;
    const k = signature(e.ids, e.monBuilds);
    if (!mergedMap.has(k)) mergedMap.set(k, e);
  };
  pushE(allF[0]);
  pushE(nsF[0]);
  pushE(steadyFirst);
  pushE(ntF[0]);
  pushE(nrF[0]);
  pushE(steadyNS);
  pushE(allF.at(-1));
  for (const e of [...sampleFrontier(nsF, 3), ...sampleFrontier(allF, 3), ...sampleFrontier(ntF, 2)]) {
    if (mergedMap.size >= MAX_VARIANTS_PER_SQUAD) break;
    pushE(e);
  }
  const merged = [...mergedMap.values()]
    .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.avgKo - b.avgKo)
    .slice(0, MAX_VARIANTS_PER_SQUAD);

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

  // 必保全部 8 项校验口径最优席位
  addSquad(allSquads.find((s) => s.compKey === bestCompKey));
  for (const cat of CATEGORIES) {
    if (cat.key === 'all') continue;
    const winner = allSquads
      .map((s) => ({ s, c: squadCatMin(s, cat.key) }))
      .filter((x) => Number.isFinite(x.c))
      .sort((a, b) => a.c - b.c || a.s.legendCount - b.s.legendCount || b.s.maxWinRate - a.s.maxWinRate)[0]?.s;
    addSquad(winner);
  }
  // 顺带优先保留一套纯非传说稳过（如有）与一套多传说高胜率速刷队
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
  const candidates = buildDiverseTeams(rankings, 26);

  // 初始化有效后卡洛斯存档环境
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
  const encounterKeys = raid.shiny ? ['shiny'] : ['shiny', 'normal']; // 先算更难的 shiny，再向下传播到 normal！

  const solvedBuckets = {};
  let upperVerifiedList = [];

  for (const encKey of encounterKeys) {
    const bossShiny = encKey === 'shiny';
    const encIdx = bossShiny ? 2 : 1;
    const rollIdx = findRollIndex(raid.key, bossShiny);
    const probeCache = new Map();

    const runSingle = (ids, metas, builds) => {
      const S = g.Game.S;
      S.mega = { g: {}, s: {}, r: { [raid.key]: rollIdx } };
      applyShinyDex(metas, builds);
      S.mons = ids.map((id, i) => {
        const b = builds[i];
        const m = metas[i];
        const mon = g.Game.makeMon(id, g.CONFIG.MAX_LEVEL, { shiny: !m.isLegend && Boolean(b.s) && b.sd > 0 });
        mon.uid = `sim_${i + 1}`;
        mon.reg = raid.reg;
        mon.rank = b.r;
        const taste = makeTasteObj(m, b.t);
        if (taste) mon.taste = taste;
        mon.hp = g.Game.maxHp(mon);
        return mon;
      });
      S.team = S.mons.map((m) => m.uid);
      S.road = [...S.team];
      S.zoneTeams = { [zId]: [...S.team] };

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
      return { cleared, totalTurns, ko: Math.max(0, ids.length - alive), bossHp };
    };

    const evalPass = (ids, metas, rawBuilds, runs = 8, minWins = 2) => {
      const builds = normalizeBuildsShiny(metas, rawBuilds);
      const key = `${signature(ids, builds)}|${runs}:${minWins}`;
      if (probeCache.has(key)) return probeCache.get(key);
      const maxLosses = runs - minWins;
      let wins = 0;
      let losses = 0;
      for (let i = 0; i < runs; i++) {
        eng.setSeed(trialSeed(raid.mega, encIdx, 0, i));
        const r = runSingle(ids, metas, builds);
        if (r.cleared) wins++;
        else losses++;
        if (wins >= minWins) break;
        if (losses > maxLosses) break;
      }
      probeCache.set(key, wins >= minWins);
      return wins >= minWins;
    };

    const evalFull = (ids, metas, rawBuilds, runs = FINAL_EVAL_RUNS) => {
      const builds = normalizeBuildsShiny(metas, rawBuilds);
      let wins = 0;
      let totalTurns = 0;
      let totalKo = 0;
      let bossHp = 0;
      for (let i = 0; i < runs; i++) {
        eng.setSeed(trialSeed(raid.mega, encIdx, 1, i));
        const r = runSingle(ids, metas, builds);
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

    const peelBuild = (ids, metas, startBuilds, runs, minWins) => {
      let cur = normalizeBuildsShiny(metas, startBuilds);
      const ok = (cand) => evalPass(ids, metas, cand, runs, minWins);

      // 1. 剥离宝石阶（优先高价槽位）
      if (cur.some((b) => b.r > 0)) {
        const zeroR = cur.map((b) => ({ ...b, r: 0 }));
        if (ok(zeroR)) cur = zeroR;
        else {
          for (let i = cur.length - 1; i >= 0; i--) {
            if (cur[i].r <= 0) continue;
            const z1 = cur.map((b, idx) => (idx === i ? { ...b, r: 0 } : b));
            if (ok(z1)) { cur = z1; continue; }
            let lo = 1, hi = cur[i].r;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              if (ok(cur.map((b, idx) => (idx === i ? { ...b, r: mid } : b)))) hi = mid;
              else lo = mid + 1;
            }
            cur = cur.map((b, idx) => (idx === i ? { ...b, r: hi } : b));
          }
        }
      }

      // 2. 剥离闪光与按地区二分最小图鉴档位 sd (10 -> 1)
      if (cur.some((b) => b.s)) {
        const noSh = cur.map((b) => ({ ...b, s: false, sd: 0 }));
        if (ok(noSh)) cur = noSh;
        else {
          for (let i = cur.length - 1; i >= 0; i--) {
            if (!cur[i].s) continue;
            const drop = cur.map((b, idx) => (idx === i ? { ...b, s: false, sd: 0 } : b));
            if (ok(drop)) cur = drop;
          }
          for (const reg of REGION_ORDER) {
            const curSd = Math.max(0, ...cur.filter((b, i) => b.s && metas[i].sreg === reg).map((b) => b.sd));
            if (curSd <= 1) continue;
            let lo = 1, hi = curSd;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              if (ok(cur.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: mid } : b)))) hi = mid;
              else lo = mid + 1;
            }
            cur = cur.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: hi } : b));
          }
        }
      }

      // 3. 剥离口味（整组 0 -> 1 -> 7，再逐槽精剥）
      if (cur.some((b) => b.t > 0)) {
        const tryAllT = (tVal) => {
          const nb = cur.map((b) => (b.t > tVal ? { ...b, t: tVal } : b));
          if (ok(nb)) { cur = nb; return true; }
          return false;
        };
        if (!tryAllT(0)) {
          if (!tryAllT(1)) tryAllT(7);
        }
        for (let i = cur.length - 1; i >= 0; i--) {
          if (cur[i].t <= 0) continue;
          const tz = cur.map((b, idx) => (idx === i ? { ...b, t: 0 } : b));
          if (ok(tz)) { cur = tz; continue; }
          if (cur[i].t > 1) {
            let lo = 1, hi = cur[i].t;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              if (ok(cur.map((b, idx) => (idx === i ? { ...b, t: mid } : b)))) hi = mid;
              else lo = mid + 1;
            }
            cur = cur.map((b, idx) => (idx === i ? { ...b, t: hi } : b));
          }
        }
      }
      return normalizeBuildsShiny(metas, cur);
    };

    // 1. 若有上一档（shiny）已验优胜解，直接向下注入 normal 做 100 局复验，彻底杜绝跨遇敌倒挂！
    for (const up of upperVerifiedList) {
      const metas = metasFor(up.ids);
      const builds = up.monBuilds.map((b) => ({ s: Boolean(b.s), sd: b.sd || 0, t: b.t || 0, r: b.r || 0 }));
      record100(up.ids, metas, builds);
    }

    // 2. 探测全部候选阵容（裸 R0 -> 单味 R0 -> 闪光 R0/R1..R3）
    const probed = [];
    for (const ids of candidates) {
      const metas = metasFor(ids);
      const rawOk = evalPass(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[0]), 6, 1);
      const tasteOk = rawOk || evalPass(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[1]), 6, 1);
      const rawSteady = rawOk && evalPass(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[0]), 6, 5);
      const tasteSteady = rawSteady || (tasteOk && evalPass(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[1]), 6, 5));

      let shFirst = -1;
      let shSteady = -1;
      if ((!tasteOk || !tasteSteady) && metas.some((m) => !m.isLegend)) {
        for (let li = 2; li < SHINY_LADDER.length; li++) {
          if (shFirst === -1 && evalPass(ids, metas, makeLadderBuilds(metas, SHINY_LADDER[li]), 6, 1)) shFirst = li;
          if (shSteady === -1 && evalPass(ids, metas, makeLadderBuilds(metas, SHINY_LADDER[li]), 6, 5)) { shSteady = li; break; }
        }
      }
      if (rawOk || tasteOk || shFirst !== -1) {
        probed.push({
          ids,
          metas,
          compKey: compKeyOf(ids),
          isZeroLegend: ids.every((id) => !LEGEND_SET.has(id)),
          legendCount: ids.filter((id) => LEGEND_SET.has(id)).length,
          noLM: ids.every((id) => !LEG_MEGA_SET.has(id)),
          noRM: ids.every((id) => !RNG_MEGA_SET.has(id)),
          rawOk,
          tasteOk,
          rawSteady,
          tasteSteady,
          shFirst,
          shSteady
        });
      }
    }

    // 精选最多 12 套高多样性候选进入精细降配 + 100 局终验
    const shortlist = [];
    const sKeys = new Set();
    const pushS = (p) => {
      if (!p || sKeys.has(p.compKey) || shortlist.length >= 12) return;
      sKeys.add(p.compKey);
      shortlist.push(p);
    };
    const rankP = (a, b) =>
      Number(b.rawSteady) - Number(a.rawSteady) ||
      Number(b.rawOk) - Number(a.rawOk) ||
      Number(b.tasteSteady) - Number(a.tasteSteady) ||
      Number(b.tasteOk) - Number(a.tasteOk) ||
      a.legendCount - b.legendCount;

    pushS(probed.filter((p) => p.isZeroLegend && p.noRM).sort(rankP)[0]);
    pushS(probed.filter((p) => p.isZeroLegend && p.noRM && p.rawSteady).sort(rankP)[0]);
    pushS(probed.filter((p) => p.isZeroLegend).sort(rankP)[0]);
    pushS(probed.filter((p) => p.legendCount === 1 && p.noLM && p.noRM).sort(rankP)[0]);
    pushS(probed.filter((p) => p.legendCount >= 2 && p.noLM && p.noRM).sort(rankP)[0]);
    pushS(probed.filter((p) => p.legendCount >= 4 && p.noLM).sort(rankP)[0]);
    pushS(probed.filter((p) => p.rawSteady).sort(rankP)[0]);
    for (const p of probed.slice().sort(rankP)) pushS(p);

    for (const p of shortlist) {
      const { ids, metas } = p;
      // a) 裸 R0 直接 100 局终验
      let bestNsWr = 0;
      if (p.rawOk) {
        const e0 = record100(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[0]));
        if (e0._wins >= 2) bestNsWr = Math.max(bestNsWr, e0.winRate);
      }
      // b) 0 闪口味 R0（若裸 R0 未达 80% 稳过，降配剥离口味并终验）
      if (p.tasteOk && bestNsWr < 80) {
        if (!p.rawOk) {
          const peeledLow = peelBuild(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[1]), 8, 2);
          const eLow = record100(ids, metas, peeledLow);
          if (eLow._wins < 2) record100(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[1]));
          else bestNsWr = Math.max(bestNsWr, eLow.winRate);
        }
        if (p.tasteSteady && bestNsWr < 80) {
          const peeledHi = peelBuild(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[1]), 8, 7);
          const eHi = record100(ids, metas, peeledHi);
          if (eHi.winRate < 80) record100(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[1]));
          else bestNsWr = Math.max(bestNsWr, eHi.winRate);
        } else if (bestNsWr < 80) {
          const eMax = record100(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[1]));
          if (eMax._wins >= 2) bestNsWr = Math.max(bestNsWr, eMax.winRate);
        }
      }
      // c) 仅当 0 闪未能起通或未达 80% 稳过时，探索非传说闪光（免疫光环惩罚！）+ 10 档图鉴二分
      if (!p.tasteOk && p.shFirst !== -1) {
        const peeledSh = peelBuild(ids, metas, makeLadderBuilds(metas, SHINY_LADDER[p.shFirst]), 8, 2);
        const eSh = record100(ids, metas, peeledSh);
        if (eSh._wins < 2) record100(ids, metas, makeLadderBuilds(metas, SHINY_LADDER[p.shFirst]));
      }
      if (bestNsWr < 80 && p.shSteady !== -1) {
        const peeledShHi = peelBuild(ids, metas, makeLadderBuilds(metas, SHINY_LADDER[p.shSteady]), 8, 7);
        const eShHi = record100(ids, metas, peeledShHi);
        if (eShHi.winRate < 80) record100(ids, metas, makeLadderBuilds(metas, SHINY_LADDER[p.shSteady]));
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
      // 把 shiny 全部入选阵容与 top10 留给下一轮 normal 向下传播，保证 normal <= shiny 零倒挂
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
