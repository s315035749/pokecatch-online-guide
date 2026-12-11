/**
 * v0.6.01 10 档地区异色图鉴（SHINY_DEX: +2%~+20%）增量优化 Worker
 * - 统一支持三类精英挑战：league（联盟精英 30 桶）、boss（全局神兽精英 300 桶）、mega-raid（传说超级团体战 40 桶）；
 * - 保留已有 100 局实测通过的 0 异色方案（零重复仿真），剔除旧版 +0% 无效异色残留；
 * - 对含宝石阶数或未达 80% 稳过的阵容探索「非传说异色 + 地区异色图鉴 10 档（10%~100% / +2%~+20%）」降配方案，
 *   按「宝石阶 -> 冗余闪光槽位 -> 分地区异色图鉴档位二分(10->1) -> 口味档位」逐层剥离，全部新方案均走固定种子 100 局终验。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, tasteSteps } from './elite-frontier.mjs';
import {
  MAX_SHINY_DEX_STEP,
  REGION_ORDER,
  buildShinyDexReqs,
  createShinyDexApplier,
  formatTeamCostSummaryWithShinyDex,
  normalizeBuildsShiny,
  shinyDexRegionOf,
  teamTotalCostWithShinyDex,
  toMonBuildRecords
} from './shiny-dex-helper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POKEDEX_PATH = path.resolve(__dirname, '../docs/.vitepress/data/pokedex-full.json');

const pokedexTasteMap = new Map();
const pokedexNameMap = new Map();
{
  const pd = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
  for (const p of pd.list || []) {
    if (p.nameZh) pokedexNameMap.set(p.id, p.nameZh);
    if (p.tasteRec?.main) {
      pokedexTasteMap.set(p.id, p.tasteRec.main.startsWith('辣') ? 'atk' : 'spa');
    }
  }
}

const eng = await createEngine({ autoUpdate: false, indexStoryForSimulation: true });
const g = eng.g;
g.Game.load();
g.Game.save = () => {};

for (const rz of [...(g.LegendZones.ROAM_ZONES || []), ...(g.LegendZones.MEGA_ZONES || [])]) {
  if (!g.LegendZones.ZONES.some((z) => z.id === rz.id)) {
    g.LegendZones.ZONES.push(rz);
  }
}

const applyShinyDex = createShinyDexApplier(g);
const TASTE_STEPS = tasteSteps(g.TASTES);
const MAX_TASTE_IDX = TASTE_STEPS.length - 1;
const GEM_COST_BY_TIER = [100, 170, 340, 1000, 1000, 3000];
const REGION_INDEX = { kanto: 1, johto: 2, hoenn: 3, sinnoh: 4, unova: 5, kalos: 6 };

function findMoonTimestamps() {
  const base = Date.UTC(2026, 10, 27, 12, 0, 0);
  let fullMs = null;
  let newMs = null;
  for (let d = 0; d < 45; d++) {
    const t = base + d * 86400_000;
    g.Game.setClock(t);
    const m = g.LegendZones.moon();
    if (m === 'full' && !fullMs) fullMs = t;
    if (m === 'new' && !newMs) newMs = t;
    if (fullMs && newMs) break;
  }
  return { fullMs, newMs };
}
const MOON = findMoonTimestamps();

const LEGEND_SET = new Set();
for (const d of Object.values(g.Game.DEX || {})) {
  if (!d?.id) continue;
  if (g.Game.isLegend?.(d.id) ?? (d.legendary || d.mythical)) LEGEND_SET.add(d.id);
}

const compKeyOf = (ids) => [...ids].sort((a, b) => a - b).join(',');
const signature = (ids, builds) =>
  `${ids.join(',')}|${builds.map((b) => `${b.s ? 1 : 0}:${b.s ? (b.sd || 0) : 0}:${b.t || 0}:${b.r || 0}`).join(',')}`;

const leagueTrialSeed = (regKey, elite, phase, trial) =>
  (((REGION_INDEX[regKey] || 9) * 5 + elite) * 1024 + phase * 256 + trial + 18000000);
const bossTrialSeed = (foeId, elite, phase, trial) =>
  ((foeId * 5 + elite) * 1024 + phase * 256 + trial + 12000000);

function getMonMeta(id, foeTypes = null) {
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
  const sreg = shinyDexRegionOf(g, id);
  return { id, isLegend, isMega, mainOff, dump, flavorZh, gemCost, sreg };
}

function makeTasteObj(meta, tIdx) {
  if (tIdx <= 0) return null;
  const step = TASTE_STEPS[Math.min(MAX_TASTE_IDX, tIdx)];
  return { h: meta.dump, up: { [meta.mainOff]: step.n }, sw: {}, n: Math.max(0, step.k) };
}

function buildZoneEnv(spec) {
  const env = { time: spec.time ?? Date.UTC(2026, 10, 27, 12) };
  if (spec.when === 'day') env.daytime = 'day';
  else if (spec.when === 'night') env.daytime = 'night';
  if (spec.moon === 'full') env.time = MOON.fullMs;
  else if (spec.moon === 'new') env.time = MOON.newMs;
  env.weather = spec.weather || 'clear';
  return env;
}

function applyTeamToState(ids, metas, rawBuilds, region, zoneId = null, forceDex = false) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  applyShinyDex(metas, builds, forceDex);
  const G = g.Game;
  const S = G.S;
  S.mons = [];
  S.team = [];
  for (let i = 0; i < ids.length; i++) {
    const b = builds[i];
    const m = metas[i];
    const legalShiny = !m.isLegend && Boolean(b.s) && b.sd > 0;
    const mon = G.makeMon(ids[i], g.CONFIG.MAX_LEVEL, { shiny: legalShiny });
    mon.uid = `sim_${i + 1}`;
    mon.reg = region;
    mon.rank = b.r;
    const taste = makeTasteObj(m, b.t);
    if (taste) mon.taste = taste;
    mon.hp = G.maxHp(mon);
    S.mons.push(mon);
    S.team.push(mon.uid);
  }
  S.road = [...S.team];
  if (zoneId != null) {
    S.zoneTeams = S.zoneTeams || {};
    S.zoneTeams[zoneId] = [...S.team];
  }
  return builds;
}

function runFastSingleLeague(regKey, elite, ids, metas, builds, forceDex = false) {
  const G = g.Game;
  const Adv = g.Adventure;
  const adv = Adv.state;

  applyTeamToState(ids, metas, builds, regKey, null, forceDex);
  G.S.eliteLeague = elite > 1 ? { [regKey]: { t: elite - 1 } } : {};
  adv.event = null;
  adv.zone = null;
  adv.tower = null;
  adv.league = null;

  if (!Adv.startLeague(regKey, elite)) {
    throw new Error(`startLeague(${regKey}, ${elite}) failed`);
  }

  let cleared = false;
  let totalTurns = 0;
  let koCount = 0;

  for (let steps = 0; steps < 8000; steps++) {
    if (adv.pending) {
      adv.pending = null;
      adv.node++;
      continue;
    }
    const hadBattle = !!adv.battle;
    const prevTurn = adv.battle?.turn || 0;
    const evs = Adv.step();
    const afterTurn = Adv.state.battle?.turn || 0;
    if (afterTurn > prevTurn) totalTurns += afterTurn - prevTurn;
    else if (hadBattle && !Adv.state.battle && evs.some((e) => e.type === 'attack' || e.type === 'victory' || e.type === 'defeat')) {
      totalTurns += 1;
    }

    let finished = false;
    for (const ev of evs) {
      if (ev.type === 'ko' && ev.side === 'player') koCount++;
      if (ev.type === 'leagueEliteDone') {
        cleared = true;
        finished = true;
        break;
      }
      if (ev.type === 'fled' && ev.legend) continue;
      if (ev.type === 'defeat' || ev.type === 'noTeam' || ev.type === 'fled') {
        cleared = false;
        finished = true;
        break;
      }
    }
    if (finished) break;
  }

  if (koCount === 0 && !cleared) {
    koCount = Math.max(0, ids.length - G.S.mons.filter((m) => m.hp > 0).length);
  }
  return { cleared, totalTurns, ko: koCount, bossHp: 0 };
}

function runFastSingleBoss(zone, foeId, elite, teamLen) {
  const G = g.Game;
  const Adv = g.Adventure;
  const adv = Adv.state;

  adv.event = null;
  adv.tower = null;
  adv.league = null;
  adv.zone = { id: zone.id, foe: foeId, level: g.CONFIG.MAX_LEVEL, back: 0, elite };
  adv.nodes = [
    {
      name: zone.zone,
      bg: zone.bg,
      fallback: zone.fallback,
      scene: zone.scene,
      sky: zone.sky,
      habitat: zone.habitat,
      ch: 0,
      ...('weather' in zone ? { weather: zone.weather } : {}),
      type: 'static',
      id: foeId,
      level: g.CONFIG.MAX_LEVEL,
      zone: zone.id,
      elite,
      text: 'boss'
    }
  ];
  adv.node = 0;
  adv.battle = null;
  adv.pending = null;
  G.healTeam();

  let cleared = false;
  let totalTurns = 0;
  let lastMeter = null;

  for (let steps = 0; steps < 4000; steps++) {
    if (adv.pending) {
      adv.pending = null;
      adv.node++;
      continue;
    }
    const hadBattle = !!adv.battle;
    const prevTurn = adv.battle?.turn || 0;
    const evs = Adv.step();
    const afterTurn = Adv.state.battle?.turn || 0;
    if (afterTurn > prevTurn) totalTurns += afterTurn - prevTurn;
    else if (hadBattle && !Adv.state.battle && evs.some((e) => e.type === 'attack' || e.type === 'victory' || e.type === 'defeat')) {
      totalTurns += 1;
    }

    let finished = false;
    for (const ev of evs) {
      if (ev.type === 'meter') lastMeter = ev;
      if (ev.type === 'zoneDone' || ev.type === 'eliteDone' || ev.type === 'eliteWin' || ev.type === 'zoneLoop') {
        cleared = true;
        finished = true;
        break;
      }
      if (ev.type === 'defeat' || ev.type === 'noTeam' || ev.type === 'fled' || (ev.type === 'meter' && ev.won === false)) {
        cleared = false;
        finished = true;
        break;
      }
    }
    if (finished) break;
  }

  let ko = 0;
  let bossHp = 0;
  if (lastMeter?.rows?.length) {
    bossHp = lastMeter.bossHp || 0;
    ko = lastMeter.rows.filter((x) => x.ko).length;
  } else {
    const alive = G.S.mons.filter((m) => m.hp > 0).length;
    ko = Math.max(0, teamLen - alive);
  }
  return { cleared, totalTurns, ko, bossHp };
}

function deriveTierMeta(builds) {
  const maxR = Math.max(...builds.map((b) => b.r || 0));
  if (maxR > 0) return { idx: 2 + maxR, key: `shiny_R${maxR}`, label: `R${maxR}` };
  if (builds.some((b) => b.s && (b.sd || 0) > 0)) return { idx: 2, key: 'shiny_R0', label: '闪·R0' };
  if (builds.some((b) => b.t > 0)) return { idx: 1, key: 'taste20_R0', label: '口味·R0' };
  return { idx: 0, key: 'raw_R0', label: '裸面板 R0' };
}

function finalizeEntry(mode, ids, metas, rawBuilds, vr) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  const costScore = teamTotalCostWithShinyDex(metas, builds);
  const costSummary = formatTeamCostSummaryWithShinyDex(metas, builds);
  const tierMeta = deriveTierMeta(builds);
  const monBuilds = toMonBuildRecords(metas, builds, TASTE_STEPS);
  const shinyDexReqs = buildShinyDexReqs(metas, builds);
  const legendCount = ids.filter((id) => LEGEND_SET.has(id)).length;
  const entry = {
    rank: 1,
    ids,
    namesZh: ids.map((id) => pokedexNameMap.get(id) || eng.getMonName(id)),
    tierIdx: tierMeta.idx,
    tierKey: tierMeta.key,
    tierLabel: tierMeta.label,
    winRate: vr.winRate,
    avgKo: vr.avgKo,
    avgTurns: vr.avgTurns,
    isZeroLegend: legendCount === 0,
    costScore,
    costSummary,
    ...(shinyDexReqs ? { shinyDexReqs } : {}),
    monBuilds,
    _wins: vr.wins
  };
  if (mode === 'league') {
    entry.legendCount = legendCount;
  } else {
    entry.bossHp = vr.bossHp || 0;
  }
  return entry;
}

function buildParetoFrontier(mode, entries, minWins = 2) {
  const sorted = entries
    .filter((e) => e._wins >= minWins)
    .sort((a, b) =>
      a.costScore - b.costScore ||
      b.winRate - a.winRate ||
      (mode === 'league' ? (a.legendCount || 0) - (b.legendCount || 0) : 0) ||
      a.avgKo - b.avgKo ||
      a.avgTurns - b.avgTurns
    );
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
    const idx = Math.round((step * (frontier.length - 1)) / (maxCount - 1));
    pickIdx.add(idx);
  }
  return [...pickIdx].sort((a, b) => a - b).slice(0, maxCount).map((i) => frontier[i]);
}

function buildParetoTop10(mode, entries) {
  const hasTwo = entries.some((e) => e._wins >= 2);
  const frontier = buildParetoFrontier(mode, entries, hasTwo ? 2 : 1);
  const picked = sampleFrontier(frontier, 10);
  return picked.map(({ _wins, ...entry }, idx) => ({ ...entry, rank: idx + 1 }));
}

function toSquadVariant(mode, entry, variantIdx) {
  const isZeroShiny = entry.monBuilds.every((b) => !b.s);
  const isZeroTaste = entry.monBuilds.every((b) => b.t === 0);
  const isZeroRank = entry.monBuilds.every((b) => b.r === 0);
  const v = {
    variantIdx,
    tierIdx: entry.tierIdx,
    tierKey: entry.tierKey,
    tierLabel: entry.tierLabel,
    winRate: entry.winRate,
    avgKo: entry.avgKo,
    avgTurns: entry.avgTurns,
    costScore: entry.costScore,
    costSummary: entry.costSummary,
    ...(entry.shinyDexReqs ? { shinyDexReqs: entry.shinyDexReqs } : {}),
    isZeroShiny,
    isZeroTaste,
    isZeroRank,
    monBuilds: entry.monBuilds
  };
  if (mode !== 'league') v.bossHp = entry.bossHp || 0;
  return v;
}

function buildSquadFromEntries(mode, compKey, entries, minWins = 2) {
  const valid = entries.filter((e) => e._wins >= minWins);
  if (!valid.length) return null;

  const byOrder = new Map();
  for (const e of valid) {
    const ok = e.ids.join(',');
    if (!byOrder.has(ok)) byOrder.set(ok, []);
    byOrder.get(ok).push(e);
  }
  let chosenOrderEntries = null;
  let bestOrderScore = Infinity;
  for (const list of byOrder.values()) {
    const hasNS = list.some((e) => e.monBuilds.every((b) => !b.s));
    const minCost = Math.min(...list.map((e) => e.costScore));
    const maxWr = Math.max(...list.map((e) => e.winRate));
    const score = minCost - (hasNS ? 500 : 0) - (maxWr >= 80 ? 300 : 0);
    if (score < bestOrderScore) {
      bestOrderScore = score;
      chosenOrderEntries = list;
    }
  }

  const noShinyFrontier = sampleFrontier(buildParetoFrontier(mode, chosenOrderEntries.filter((e) => e.monBuilds.every((b) => !b.s)), minWins), 3);
  const noTasteFrontier = sampleFrontier(buildParetoFrontier(mode, chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.t === 0)), minWins), 2);
  const noRankFrontier = sampleFrontier(buildParetoFrontier(mode, chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.r === 0)), minWins), 1);
  const allFrontier = sampleFrontier(buildParetoFrontier(mode, chosenOrderEntries, minWins), 3);

  const mergedMap = new Map();
  const pushE = (e) => {
    if (!e) return;
    const k = signature(e.ids, e.monBuilds);
    if (!mergedMap.has(k)) mergedMap.set(k, e);
  };
  pushE(allFrontier[0]);
  pushE(noShinyFrontier[0]);
  pushE(noTasteFrontier[0]);
  pushE(noRankFrontier[0]);
  pushE(allFrontier.at(-1));
  pushE(noShinyFrontier.at(-1));
  pushE(noTasteFrontier.at(-1));
  for (const e of [...allFrontier, ...noShinyFrontier, ...noTasteFrontier]) {
    if (mergedMap.size >= MAX_VARIANTS_PER_SQUAD) break;
    pushE(e);
  }
  const merged = [...mergedMap.values()]
    .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.avgKo - b.avgKo)
    .slice(0, MAX_VARIANTS_PER_SQUAD);

  const variants = merged.map((e, idx) => toSquadVariant(mode, e, idx + 1));
  const sample = chosenOrderEntries[0];
  const noShinyVariants = variants.filter((v) => v.isZeroShiny);
  const noTasteVariants = variants.filter((v) => v.isZeroTaste);
  const noRankVariants = variants.filter((v) => v.isZeroRank);

  const sq = {
    rank: 1,
    compKey,
    ids: sample.ids,
    namesZh: sample.namesZh,
    isZeroLegend: sample.isZeroLegend,
    hasZeroShiny: noShinyVariants.length > 0,
    hasZeroTaste: noTasteVariants.length > 0,
    hasZeroRank: noRankVariants.length > 0,
    maxWinRate: Math.max(...variants.map((v) => v.winRate)),
    minCostScore: variants[0].costScore,
    minCostSummary: variants[0].costSummary,
    ...(noShinyVariants.length ? { minNoShinyCostScore: noShinyVariants[0].costScore } : {}),
    variants
  };
  if (mode === 'league') sq.legendCount = sample.legendCount;
  return sq;
}

function selectDiverseSquads(mode, allSquads, bestCompKey, maxSquads = MAX_SQUADS_PER_BUCKET) {
  if (allSquads.length <= maxSquads) {
    return allSquads
      .slice()
      .sort((a, b) => {
        if (a.compKey === bestCompKey) return -1;
        if (b.compKey === bestCompKey) return 1;
        return a.minCostScore - b.minCostScore || (mode === 'league' ? (a.legendCount || 0) - (b.legendCount || 0) : 0) || b.maxWinRate - a.maxWinRate;
      })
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

  addSquad(allSquads.find((s) => s.compKey === bestCompKey));
  addSquad(allSquads.filter((s) => s.hasZeroShiny).sort((a, b) => (a.minNoShinyCostScore ?? a.minCostScore) - (b.minNoShinyCostScore ?? b.minCostScore) || b.maxWinRate - a.maxWinRate)[0]);
  addSquad(allSquads.filter((s) => s.isZeroLegend).sort((a, b) => a.minCostScore - b.minCostScore || b.maxWinRate - a.maxWinRate)[0]);
  addSquad(allSquads.filter((s) => s.isZeroLegend && s.hasZeroShiny).sort((a, b) => (a.minNoShinyCostScore ?? a.minCostScore) - (b.minNoShinyCostScore ?? b.minCostScore) || b.maxWinRate - a.maxWinRate)[0]);
  addSquad(
    allSquads
      .filter((s) => s.variants.some((v) => v.isZeroShiny && v.winRate >= 80))
      .sort((a, b) => a.variants.find((v) => v.isZeroShiny && v.winRate >= 80).costScore - b.variants.find((v) => v.isZeroShiny && v.winRate >= 80).costScore || b.maxWinRate - a.maxWinRate)[0]
  );
  addSquad(
    allSquads
      .filter((s) => s.maxWinRate >= 80)
      .sort((a, b) => a.variants.find((v) => v.winRate >= 80).costScore - b.variants.find((v) => v.winRate >= 80).costScore || b.maxWinRate - a.maxWinRate)[0]
  );

  const costs = allSquads.map((s) => s.minCostScore);
  const minC = Math.min(...costs);
  const spanC = Math.max(1000, Math.max(...costs) - minC);

  while (picked.length < maxSquads) {
    let bestCand = null;
    let bestScore = -Infinity;
    const zeroLegCount = picked.filter((s) => s.isZeroLegend).length;
    const zeroShinyCount = picked.filter((s) => s.hasZeroShiny).length;
    for (const s of allSquads) {
      if (pickedKeys.has(s.compKey)) continue;
      let maxOverlap = 0;
      for (const p of picked) {
        const pSet = new Set(p.ids);
        const ov = s.ids.filter((id) => pSet.has(id)).length;
        if (ov > maxOverlap) maxOverlap = ov;
      }
      const avgFreq = s.ids.reduce((acc, id) => acc + (memberFreq.get(id) || 0), 0) / 6;
      const costNorm = (s.minCostScore - minC) / spanC;
      const wrBonus = s.maxWinRate >= 80 ? 0.65 : s.maxWinRate / 160;
      const nsBonus = s.hasZeroShiny ? (zeroShinyCount < 4 ? 0.9 : 0.35) : 0;
      const zlBonus = s.isZeroLegend && zeroLegCount < 2 ? 0.6 : 0;
      const score = 2.0 - costNorm * 1.15 + wrBonus + nsBonus + zlBonus - (maxOverlap / 6) * 2.2 - avgFreq * 0.38;
      if (score > bestScore) {
        bestScore = score;
        bestCand = s;
      }
    }
    if (!bestCand) break;
    addSquad(bestCand);
  }

  return picked
    .sort((a, b) => {
      if (a.compKey === bestCompKey) return -1;
      if (b.compKey === bestCompKey) return 1;
      const aScore = a.minCostScore - (a.hasZeroShiny ? 2500 : 0) - (a.maxWinRate >= 80 ? 1500 : 0);
      const bScore = b.minCostScore - (b.hasZeroShiny ? 2500 : 0) - (b.maxWinRate >= 80 ? 1500 : 0);
      return aScore - bScore || b.maxWinRate - a.maxWinRate;
    })
    .map((s, idx) => ({ ...s, rank: idx + 1 }));
}

async function optimizeBucket(task) {
  const { mode, elite, bucket } = task;
  const probeCache = new Map();

  const isLeague = mode === 'league';
  const regKey = isLeague ? task.region : task.spec.region;
  const spec = isLeague ? null : task.spec;
  const zone = isLeague
    ? null
    : g.LegendZones.get?.(spec.zoneId) || g.LegendZones.ZONES.find((z) => z.id === spec.zoneId);
  if (!isLeague && !zone) throw new Error(`Missing zone ${spec.zoneId}`);
  const foeTypes = isLeague ? null : (g.Game.DEX[spec.foeId]?.types || []);
  const metasFor = (ids) => ids.map((id) => getMonMeta(id, foeTypes));

  // 收集既有全部 6 人阵容与 0 异色已验记录（旧版 s=1 无 sd 属于无效异色，统一剔除并在需要时复验 0 闪基线）
  const verified = new Map();
  const squadOrderMap = new Map(); // compKey -> ids
  const staleOnlySquads = new Map(); // compKey -> { ids, sampleBuild }
  const existingBossHp = bucket.bossHp || 0;

  const ingestExisting = (ids, item) => {
    if (!ids || ids.length !== 6 || !item?.monBuilds?.length) return;
    const ck = compKeyOf(ids);
    if (!squadOrderMap.has(ck)) squadOrderMap.set(ck, ids);
    const hasAnyShiny = item.monBuilds.some((b) => Boolean(b.s));
    const hasValidSd = !hasAnyShiny || item.monBuilds.every((b) => !b.s || (b.sd >= 1 && b.sd <= MAX_SHINY_DEX_STEP));
    if (hasAnyShiny && !hasValidSd) {
      // 旧版 +0% 异色残留，记录去闪样本以防该队没有 0 闪记录
      if (!staleOnlySquads.has(ck)) {
        staleOnlySquads.set(ck, {
          ids,
          builds: item.monBuilds.map((b) => ({ s: false, sd: 0, t: b.t || 0, r: b.r || 0 }))
        });
      }
      return;
    }
    const metas = metasFor(ids);
    const builds = normalizeBuildsShiny(
      metas,
      item.monBuilds.map((b) => ({ s: Boolean(b.s), sd: b.sd || 0, t: b.t || 0, r: b.r || 0 }))
    );
    const key = signature(ids, builds);
    if (!verified.has(key)) {
      const wins = Math.max(0, Math.round(((item.winRate || 0) * FINAL_EVAL_RUNS) / 100));
      verified.set(
        key,
        finalizeEntry(mode, ids, metas, builds, {
          wins,
          runs: FINAL_EVAL_RUNS,
          winRate: item.winRate,
          avgKo: item.avgKo,
          avgTurns: item.avgTurns,
          bossHp: item.bossHp || existingBossHp
        })
      );
    }
  };

  for (const t of bucket.top10 || []) ingestExisting(t.ids, t);
  for (const sq of bucket.squads || []) {
    for (const v of sq.variants || []) ingestExisting(sq.ids, v);
  }

  // 检查是否需要初始化引擎仿真（若所有阵容都已 0 宝石裸通且 ≥80% 稳过且无旧闪残留，可直接跳过仿真！）
  const squadsWithExisting = new Set([...verified.values()].filter((e) => e._wins >= 2).map((e) => compKeyOf(e.ids)));
  const needResimStale = [...staleOnlySquads.keys()].filter((ck) => !squadsWithExisting.has(ck));

  const squadWorkList = [];
  for (const [ck, ids] of squadOrderMap.entries()) {
    const metas = metasFor(ids);
    const hasNonLeg = metas.some((m) => !m.isLegend);
    const entries = [...verified.values()].filter((e) => compKeyOf(e.ids) === ck && e._wins >= 2);
    const sortedByCost = entries.slice().sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate);
    const baseLow = sortedByCost[0] || null;
    const baseSteady = sortedByCost.find((e) => e.winRate >= 80) || null;
    const baseBest = entries.slice().sort((a, b) => b.winRate - a.winRate || a.costScore - b.costScore)[0] || null;

    const wantLow = hasNonLeg && baseLow && baseLow.monBuilds.some((b) => b.r > 0) && baseLow.costScore > 1150;
    const wantSteady =
      hasNonLeg &&
      ((baseBest && baseBest.winRate < 80) || (baseSteady && baseSteady.monBuilds.some((b) => b.r > 0) && baseSteady.costScore > 2500));
    if (wantLow || wantSteady || needResimStale.includes(ck)) {
      squadWorkList.push({ ck, ids, metas, baseLow, baseSteady, baseBest, wantLow, wantSteady });
    }
  }

  squadWorkList.sort((a, b) => (a.baseLow?.costScore ?? 1e9) - (b.baseLow?.costScore ?? 1e9));
  if (squadWorkList.length === 0 && staleOnlySquads.size === 0) {
    return { id: task.id, changed: false, newShinyCount: 0, bucket };
  }

  let newShinyCount = 0;
  if (squadWorkList.length > 0) {
  // 按需初始化引擎状态（每桶仅 1 次 runOnce）
  const firstIds = squadWorkList[0].ids;
  const initTeam = firstIds.map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: regKey }));
  if (isLeague) {
    await eng.runOnce(
      { mode: 'league', target: regKey, tier: elite, team: initTeam, env: {} },
      310000 + (REGION_INDEX[regKey] || 9) * 97 + elite * 521,
      false
    );
    g.Game.gainXp = () => {};
    if (g.Adventure.tryCapture) g.Adventure.tryCapture = () => false;
  } else {
    await eng.runOnce(
      { mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite, team: initTeam, env: buildZoneEnv(spec) },
      210000 + spec.foeId * 59 + elite * 521,
      false
    );
    if (spec.time != null) g.Game.setClock(spec.time);
    if (zone.mega) g.MegaRaid?.force?.(spec.foeId);
  }
  // 确保每次 runOnce 之后下一次 applyTeamToState 强制重置 S.dex
  let firstApply = true;

  const evalPassFast = (ids, metas, rawBuilds, runs = 10, minWins = 2) => {
    const builds = normalizeBuildsShiny(metas, rawBuilds);
    const key = `${signature(ids, builds)}|${runs}:${minWins}`;
    if (probeCache.has(key)) return probeCache.get(key);
    const maxLosses = runs - minWins;
    let wins = 0;
    let losses = 0;
    if (!isLeague) {
      applyTeamToState(ids, metas, builds, regKey, zone.id, firstApply);
      firstApply = false;
    }
    for (let i = 0; i < runs; i++) {
      if (isLeague) {
        eng.setSeed(leagueTrialSeed(regKey, elite, 0, i));
        const r = runFastSingleLeague(regKey, elite, ids, metas, builds, firstApply);
        firstApply = false;
        if (r.cleared) wins++;
        else losses++;
      } else {
        eng.setSeed(bossTrialSeed(spec.foeId, elite, 0, i));
        const r = runFastSingleBoss(zone, spec.foeId, elite, ids.length);
        if (r.cleared) wins++;
        else losses++;
      }
      if (wins >= minWins) break;
      if (losses > maxLosses) break;
    }
    probeCache.set(key, wins >= minWins);
    return wins >= minWins;
  };

  const evalFullFast = (ids, metas, rawBuilds, runs = FINAL_EVAL_RUNS) => {
    const builds = normalizeBuildsShiny(metas, rawBuilds);
    const phase = isLeague ? 0 : 1;
    if (!isLeague) {
      applyTeamToState(ids, metas, builds, regKey, zone.id, firstApply);
      firstApply = false;
    }
    let wins = 0;
    let totalTurns = 0;
    let totalKo = 0;
    let bossHp = existingBossHp;
    for (let i = 0; i < runs; i++) {
      let r;
      if (isLeague) {
        eng.setSeed(leagueTrialSeed(regKey, elite, phase, i));
        r = runFastSingleLeague(regKey, elite, ids, metas, builds, firstApply);
        firstApply = false;
      } else {
        eng.setSeed(bossTrialSeed(spec.foeId, elite, phase, i));
        r = runFastSingleBoss(zone, spec.foeId, elite, ids.length);
      }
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

  const evalAndRecord = (ids, metas, rawBuilds) => {
    const builds = normalizeBuildsShiny(metas, rawBuilds);
    const key = signature(ids, builds);
    if (!verified.has(key)) {
      const vr = evalFullFast(ids, metas, builds, FINAL_EVAL_RUNS);
      verified.set(key, finalizeEntry(mode, ids, metas, builds, vr));
    }
    return verified.get(key);
  };

  // 先补测因旧版 s=1 被剔除后缺少 0 闪基线的队伍
  for (const ck of needResimStale) {
    const st = staleOnlySquads.get(ck);
    if (!st) continue;
    const metas = metasFor(st.ids);
    evalAndRecord(st.ids, metas, st.builds);
  }

  // 分层剥离：1) 宝石阶（按高价槽位优先二分） -> 2) 冗余闪光槽位 -> 3) 各地区异色图鉴档位(10->1 二分) -> 4) 口味档位
  const peelWithShinyDex = (ids, metas, startBuilds, runs, minWins, fineTaste = false) => {
    let cur = normalizeBuildsShiny(metas, startBuilds);
    const ok = (cand) => evalPassFast(ids, metas, cand, runs, minWins);

    // 1. 剥离宝石阶
    if (cur.some((b) => b.r > 0)) {
      const zeroR = cur.map((b) => ({ ...b, r: 0 }));
      if (ok(zeroR)) {
        cur = zeroR;
      } else {
        const rankSlots = cur
          .map((b, i) => ({ i, r: b.r, gemCost: metas[i].gemCost }))
          .filter((x) => x.r > 0)
          .sort((a, b) => b.gemCost - a.gemCost || b.r - a.r);
        for (const { i } of rankSlots) {
          const curR = cur[i].r;
          const tryZero = cur.map((b, idx) => (idx === i ? { ...b, r: 0 } : b));
          if (ok(tryZero)) {
            cur = tryZero;
            continue;
          }
          if (curR > 1) {
            let lo = 1;
            let hi = curR;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              const cand = cur.map((b, idx) => (idx === i ? { ...b, r: mid } : b));
              if (ok(cand)) hi = mid;
              else lo = mid + 1;
            }
            if (hi < curR) cur = cur.map((b, idx) => (idx === i ? { ...b, r: hi } : b));
          }
        }
      }
    }

    // 2. 剥离冗余闪光槽位（先尝试全去闪，再按地区组剥离，再按单槽剥离）
    if (cur.some((b) => b.s)) {
      const noShiny = cur.map((b) => ({ ...b, s: false, sd: 0 }));
      if (ok(noShiny)) {
        cur = noShiny;
      } else {
        const activeRegs = REGION_ORDER.filter((reg) =>
          cur.some((b, i) => b.s && metas[i].sreg === reg)
        );
        // 整区去闪（若有多个地区）
        if (activeRegs.length > 1) {
          for (const reg of activeRegs) {
            const dropReg = cur.map((b, i) => (metas[i].sreg === reg ? { ...b, s: false, sd: 0 } : b));
            if (ok(dropReg)) cur = dropReg;
          }
        }
        // 单槽去闪
        for (let i = 0; i < cur.length; i++) {
          if (!cur[i].s) continue;
          const dropOne = cur.map((b, idx) => (idx === i ? { ...b, s: false, sd: 0 } : b));
          if (ok(dropOne)) cur = dropOne;
        }
      }
    }

    // 3. 对每个剩余闪光地区二分降档 sd (curSd -> 1)
    const remainingRegs = REGION_ORDER.filter((reg) =>
      cur.some((b, i) => b.s && metas[i].sreg === reg)
    );
    for (const reg of remainingRegs) {
      const curSd = Math.max(...cur.filter((b, i) => b.s && metas[i].sreg === reg).map((b) => b.sd));
      if (curSd <= 1) continue;
      let lo = 1;
      let hi = curSd;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        const cand = cur.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: mid } : b));
        if (ok(cand)) hi = mid;
        else lo = mid + 1;
      }
      if (hi < curSd) {
        cur = cur.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: hi } : b));
      }
    }

    // 4. 剥离口味（先整体 0 -> 1 -> 7，再逐槽精剥）
    if (cur.some((b) => b.t > 0)) {
      const tryAllT = (targetT) => {
        let ch = false;
        const nb = cur.map((b) => {
          if (b.t > targetT) {
            ch = true;
            return { ...b, t: targetT };
          }
          return b;
        });
        if (ch && ok(nb)) {
          cur = nb;
          return true;
        }
        return false;
      };
      if (!tryAllT(0)) {
        if (!tryAllT(1)) tryAllT(7);
      }
      if (fineTaste) {
        for (let i = 0; i < cur.length; i++) {
          const curT = cur[i].t;
          if (curT <= 0) continue;
          const tryZero = cur.map((b, idx) => (idx === i ? { ...b, t: 0 } : b));
          if (ok(tryZero)) {
            cur = tryZero;
            continue;
          }
          if (curT > 1) {
            let lo = 1;
            let hi = curT;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              const cand = cur.map((b, idx) => (idx === i ? { ...b, t: mid } : b));
              if (ok(cand)) hi = mid;
              else lo = mid + 1;
            }
            if (hi < curT) cur = cur.map((b, idx) => (idx === i ? { ...b, t: hi } : b));
          }
        }
      }
    }

    return normalizeBuildsShiny(metas, cur);
  };

  const isBossMode = mode === 'boss';
  const maxLowSquads = isBossMode ? 2 : isLeague ? 4 : 5;
  const maxSteadySquads = isBossMode ? 1 : isLeague ? 2 : 3;
  const lowProbeRuns = 6;
  const lowProbeMinWins = 2;
  const steadyProbeRuns = 6;
  const steadyProbeMinWins = 5;

  for (let wi = 0; wi < squadWorkList.length; wi++) {
    const item = squadWorkList[wi];
    const { ids, metas, baseLow, baseSteady, baseBest, wantLow, wantSteady } = item;

    const toMaxShiny = (monBuilds, rankOverrideFn) =>
      normalizeBuildsShiny(
        metas,
        monBuilds.map((b, i) => ({
          s: !metas[i].isLegend,
          sd: !metas[i].isLegend ? MAX_SHINY_DEX_STEP : 0,
          t: MAX_TASTE_IDX,
          r: rankOverrideFn ? rankOverrideFn(b, i) : b.r
        }))
      );

    // Path A: 尝试用异色图鉴降低首通成本（至少消掉 1 阶宝石）
    if (wantLow && baseLow && wi < maxLowSquads) {
      let seedBuild = null;
      const candAllZeroR = toMaxShiny(baseLow.monBuilds, () => 0);
      if (evalPassFast(ids, metas, candAllZeroR, lowProbeRuns, lowProbeMinWins)) {
        seedBuild = candAllZeroR;
      } else {
        const maxR = Math.max(...baseLow.monBuilds.map((b) => b.r));
        if (maxR >= 2) {
          const candMinusOneAll = toMaxShiny(baseLow.monBuilds, (b) => Math.max(0, b.r - 1));
          if (evalPassFast(ids, metas, candMinusOneAll, lowProbeRuns, lowProbeMinWins)) {
            seedBuild = candMinusOneAll;
          }
        }
        if (!seedBuild) {
          // 尝试削减最贵 1 阶宝石
          const costlySlot = baseLow.monBuilds
            .map((b, i) => ({ i, r: b.r, c: metas[i].gemCost }))
            .filter((x) => x.r > 0)
            .sort((a, b) => b.c - a.c || b.r - a.r)[0];
          if (costlySlot) {
            const candDropTop = toMaxShiny(baseLow.monBuilds, (b, i) => (i === costlySlot.i ? b.r - 1 : b.r));
            if (evalPassFast(ids, metas, candDropTop, lowProbeRuns, lowProbeMinWins)) {
              seedBuild = candDropTop;
            }
          }
        }
      }

      if (seedBuild) {
        const peeled = peelWithShinyDex(ids, metas, seedBuild, lowProbeRuns, lowProbeMinWins, false);
        const peeledCost = teamTotalCostWithShinyDex(metas, peeled);
        if (peeledCost < baseLow.costScore) {
          let entry = evalAndRecord(ids, metas, peeled);
          if (entry._wins < 2 && peeled.some((b) => b.s && b.sd < MAX_SHINY_DEX_STEP)) {
            const bumped = peeled.map((b) => (b.s ? { ...b, sd: Math.min(MAX_SHINY_DEX_STEP, b.sd + 1) } : b));
            if (teamTotalCostWithShinyDex(metas, bumped) < baseLow.costScore) {
              entry = evalAndRecord(ids, metas, bumped);
            }
          }
          if (entry._wins >= 2 && entry.monBuilds.some((b) => b.s)) newShinyCount++;
        }
      }
    }

    // Path B: 尝试用异色图鉴达成更便宜的 ≥80% 稳过解（或解锁原本无 80% 稳过的阵容）
    if (wantSteady && wi < maxSteadySquads) {
      let steadySeed = null;
      if (baseSteady) {
        const candZeroR = toMaxShiny(baseSteady.monBuilds, () => 0);
        if (evalPassFast(ids, metas, candZeroR, steadyProbeRuns, steadyProbeMinWins)) {
          steadySeed = candZeroR;
        } else {
          const costlySlot = baseSteady.monBuilds
            .map((b, i) => ({ i, r: b.r, c: metas[i].gemCost }))
            .filter((x) => x.r > 0)
            .sort((a, b) => b.c - a.c || b.r - a.r)[0];
          if (costlySlot) {
            const candDropTop = toMaxShiny(baseSteady.monBuilds, (b, i) => (i === costlySlot.i ? b.r - 1 : b.r));
            if (evalPassFast(ids, metas, candDropTop, steadyProbeRuns, steadyProbeMinWins)) {
              steadySeed = candDropTop;
            }
          }
        }
      } else if (baseBest && baseBest.winRate < 80) {
        const candSameR = toMaxShiny(baseBest.monBuilds, (b) => b.r);
        if (evalPassFast(ids, metas, candSameR, steadyProbeRuns, steadyProbeMinWins)) {
          steadySeed = candSameR;
        } else {
          const candR5 = toMaxShiny(baseBest.monBuilds, () => 5);
          if (evalPassFast(ids, metas, candR5, steadyProbeRuns, steadyProbeMinWins)) {
            steadySeed = candR5;
          }
        }
      }

      if (steadySeed) {
        const peeled = peelWithShinyDex(ids, metas, steadySeed, steadyProbeRuns, steadyProbeMinWins, false);
        const peeledCost = teamTotalCostWithShinyDex(metas, peeled);
        const worthEval = !baseSteady || peeledCost < baseSteady.costScore;
        if (worthEval) {
          let entry = evalAndRecord(ids, metas, peeled);
          if (entry.winRate < 80 && peeled.some((b) => b.s && b.sd < MAX_SHINY_DEX_STEP)) {
            const bumped = peeled.map((b) => (b.s ? { ...b, sd: Math.min(MAX_SHINY_DEX_STEP, b.sd + 1) } : b));
            if (!baseSteady || teamTotalCostWithShinyDex(metas, bumped) < baseSteady.costScore) {
              const entry2 = evalAndRecord(ids, metas, bumped);
              if (entry2.winRate > entry.winRate) entry = entry2;
            }
          }
          if (entry._wins >= 2 && entry.monBuilds.some((b) => b.s)) newShinyCount++;
        }
      }
    }
  }
  } // end if (squadWorkList.length > 0)

  // 重建桶级 top10 帕累托与 squads
  const allEntries = [...verified.values()];
  const paretoList = buildParetoTop10(mode, allEntries);
  const best = paretoList[0];
  if (!best) throw new Error(`优化后无合法通解: ${mode} E${elite}`);

  const hasTwoWins = allEntries.some((e) => e._wins >= 2);
  const minWins = hasTwoWins ? 2 : 1;
  const byComp = new Map();
  for (const e of allEntries) {
    if (e._wins < minWins) continue;
    const ck = compKeyOf(e.ids);
    if (!byComp.has(ck)) byComp.set(ck, []);
    byComp.get(ck).push(e);
  }
  const allSquads = [];
  for (const [ck, list] of byComp.entries()) {
    const sq = buildSquadFromEntries(mode, ck, list, minWins);
    if (sq) allSquads.push(sq);
  }
  const squads = selectDiverseSquads(mode, allSquads, compKeyOf(best.ids), MAX_SQUADS_PER_BUCKET);

  const nextBucket = {
    elite,
    minTierKey: best.tierKey,
    minTierLabel: best.tierLabel,
    minCostSummary: best.costSummary,
    minCostScore: best.costScore,
    ...(isLeague ? {} : { bossHp: best.bossHp || existingBossHp }),
    top10: paretoList,
    squads
  };

  return { id: task.id, changed: true, newShinyCount, bucket: nextBucket };
}

export { optimizeBucket };

if (parentPort) {
  parentPort.on('message', async (task) => {
    try {
      const result = await optimizeBucket(task);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } catch (err) {
      parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
    }
  });
}
