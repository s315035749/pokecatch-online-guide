/**
 * v0.6.01 跨精英阶（E5 -> E4 -> E3 -> E2 -> E1）自顶向下单调性传播 Worker
 * - 统一支持 league（6 地区）、mega-raid（8 只团体战 Boss）、boss（60 只全局神兽）
 * - 对同一目标按 E4 -> E3 -> E2 -> E1 依次检测 8 项筛选口径：
 *   all / zeroShiny / zeroLegend / steady80 / zeroTaste / zeroRank / noLegendMega / noRngMega
 * - 若更高阶 E(k+1) 在任一口径存在更低成本（或低阶缺失而高阶存在）的方案，
 *   将高阶候选注入 E(k) 用完全一致的固定种子做 100 局终验，并在重构 squads/variants 时优先保留 8 项口径最优席位，
 *   彻底消除跨精英阶倒挂。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, tasteSteps } from './elite-frontier.mjs';
import {
  MAX_SHINY_DEX_STEP,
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

const LEGEND_SET = new Set();
for (const d of Object.values(g.Game.DEX || {})) {
  if (!d?.id) continue;
  if (g.Game.isLegend?.(d.id) ?? (d.legendary || d.mythical)) LEGEND_SET.add(d.id);
}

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

const compKeyOf = (ids) => [...ids].sort((a, b) => a - b).join(',');
const signature = (ids, builds) =>
  `${ids.join(',')}|${builds.map((b) => `${b.s ? 1 : 0}:${b.s ? (b.sd || 0) : 0}:${b.t || 0}:${b.r || 0}`).join(',')}`;

const leagueTrialSeed = (regKey, elite, phase, trial) =>
  (((REGION_INDEX[regKey] || 9) * 5 + elite) * 1024 + phase * 256 + trial + 18000000);
const bossTrialSeed = (foeId, elite, phase, trial) =>
  ((foeId * 5 + elite) * 1024 + phase * 256 + trial + 12000000);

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
  const sreg = g.Game.regionOfDex?.(id) || 'kanto';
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

function applyTeamToState(ids, metas, rawBuilds, region, zoneId = null) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  applyShinyDex(metas, builds);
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

function runFastSingleLeague(regKey, elite, ids, metas, builds) {
  const G = g.Game;
  const Adv = g.Adventure;
  const adv = Adv.state;
  applyTeamToState(ids, metas, builds, regKey, null);
  G.S.eliteLeague = elite > 1 ? { [regKey]: { t: elite - 1 } } : {};
  adv.event = null;
  adv.zone = null;
  adv.tower = null;
  adv.league = null;
  if (!Adv.startLeague(regKey, elite)) throw new Error(`startLeague(${regKey}, ${elite}) failed`);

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
  if (mode === 'league') entry.legendCount = legendCount;
  else entry.bossHp = vr.bossHp || 0;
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

  const allFrontier = buildParetoFrontier(mode, chosenOrderEntries, minWins);
  const noShinyFrontier = buildParetoFrontier(mode, chosenOrderEntries.filter((e) => e.monBuilds.every((b) => !b.s)), minWins);
  const noTasteFrontier = buildParetoFrontier(mode, chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.t === 0)), minWins);
  const noRankFrontier = buildParetoFrontier(mode, chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.r === 0)), minWins);
  const steadyFirst = allFrontier.find((e) => e.winRate >= 80);
  const steadyNoShiny = noShinyFrontier.find((e) => e.winRate >= 80);

  const mergedMap = new Map();
  const pushE = (e) => {
    if (!e || mergedMap.size >= MAX_VARIANTS_PER_SQUAD) return;
    const k = signature(e.ids, e.monBuilds);
    if (!mergedMap.has(k)) mergedMap.set(k, e);
  };
  // 严格优先保留全部单队内口径最省解（防止截断导致某口径丢失）
  pushE(allFrontier[0]);
  pushE(noShinyFrontier[0]);
  pushE(steadyFirst);
  pushE(noTasteFrontier[0]);
  pushE(noRankFrontier[0]);
  pushE(steadyNoShiny);
  pushE(allFrontier.at(-1));
  for (const e of [...sampleFrontier(noShinyFrontier, 3), ...sampleFrontier(allFrontier, 3), ...sampleFrontier(noTasteFrontier, 2)]) {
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

function squadCatMin(sq, catKey) {
  let best = Infinity;
  for (const v of sq.variants) {
    const e = { ...v, ids: sq.ids, isZeroLegend: sq.isZeroLegend };
    const cat = CATEGORIES.find((c) => c.key === catKey);
    if (cat.match(e) && v.costScore < best) best = v.costScore;
  }
  return best;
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

  // 1. 必保 8 项校验口径的全局最优阵容（至多占用 8 席，保证零跨阶口径丢失）
  addSquad(allSquads.find((s) => s.compKey === bestCompKey));
  for (const cat of CATEGORIES) {
    if (cat.key === 'all') continue;
    const winner = allSquads
      .map((s) => ({ s, c: squadCatMin(s, cat.key) }))
      .filter((x) => Number.isFinite(x.c))
      .sort((a, b) => a.c - b.c || b.s.maxWinRate - a.s.maxWinRate)[0]?.s;
    addSquad(winner);
  }

  // 2. 余量席位按 MMR 多样性补足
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

function bucketEntriesFlat(bucket) {
  const out = [];
  for (const sq of bucket.squads || []) {
    for (const v of sq.variants || []) {
      out.push({ ...v, ids: sq.ids, isZeroLegend: sq.isZeroLegend });
    }
  }
  return out;
}

function computeCatMins(bucket) {
  const flat = bucketEntriesFlat(bucket);
  const mins = {};
  for (const cat of CATEGORIES) {
    let best = Infinity;
    if (cat.key === 'all') {
      best = bucket.minCostScore ?? Infinity;
    } else {
      for (const e of flat) {
        if (cat.match(e) && e.costScore < best) best = e.costScore;
      }
    }
    mins[cat.key] = best;
  }
  return mins;
}

async function propagateEntity(task) {
  const { mode, elites } = task;
  const isLeague = mode === 'league';
  const regKey = isLeague ? task.region : task.spec.region;
  const spec = isLeague ? null : task.spec;
  const zone = isLeague
    ? null
    : g.LegendZones.get?.(spec.zoneId) || g.LegendZones.ZONES.find((z) => z.id === spec.zoneId);
  if (!isLeague && !zone) throw new Error(`Missing zone ${spec.zoneId}`);
  const foeTypes = isLeague ? null : (g.Game.DEX[spec.foeId]?.types || []);
  const metasFor = (ids) => ids.map((id) => getMonMeta(id, foeTypes));

  const nextElites = { ...elites };
  let totalEvalCount = 0;
  let fixedTiers = 0;

  // 自顶向下 E4 -> E3 -> E2 -> E1 传播
  for (let elite = 4; elite >= 1; elite--) {
    const ek = String(elite);
    const upEk = String(elite + 1);
    const curBucket = nextElites[ek];
    const upBucket = nextElites[upEk];
    if (!curBucket || !upBucket) continue;

    const curMins = computeCatMins(curBucket);
    const upMins = computeCatMins(upBucket);

    // 找出存在跨阶倒挂的口径（高阶更便宜，或低阶缺失而高阶有解）
    const invertedCats = CATEGORIES.filter((cat) => upMins[cat.key] < curMins[cat.key]);
    if (invertedCats.length === 0) continue;

    // 收集当前桶已有全部已验配置
    const verified = new Map();
    const existingBossHp = curBucket.bossHp || 0;
    const ingest = (ids, item) => {
      if (!ids || ids.length !== 6 || !item?.monBuilds?.length) return;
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
    for (const t of curBucket.top10 || []) ingest(t.ids, t);
    for (const sq of curBucket.squads || []) {
      for (const v of sq.variants || []) ingest(sq.ids, v);
    }

    // 收集高阶桶中能消除任一倒挂口径的候选配置（按成本升序）
    const upCandidates = new Map();
    const collectUp = (ids, item) => {
      if (!ids || ids.length !== 6 || !item?.monBuilds?.length) return;
      const metas = metasFor(ids);
      const builds = normalizeBuildsShiny(
        metas,
        item.monBuilds.map((b) => ({ s: Boolean(b.s), sd: b.sd || 0, t: b.t || 0, r: b.r || 0 }))
      );
      const key = signature(ids, builds);
      if (verified.has(key) || upCandidates.has(key)) return;
      const entryLike = {
        ids,
        isZeroLegend: ids.every((id) => !LEGEND_SET.has(id)),
        winRate: item.winRate,
        costScore: teamTotalCostWithShinyDex(metas, builds),
        monBuilds: toMonBuildRecords(metas, builds, TASTE_STEPS)
      };
      const helps = invertedCats.some((cat) => {
        if (cat.key === 'steady80') {
          return item.winRate >= 60 && entryLike.costScore < curMins.steady80;
        }
        return cat.match(entryLike) && entryLike.costScore < curMins[cat.key];
      });
      if (helps) {
        upCandidates.set(key, { ids, metas, builds, costScore: entryLike.costScore, upWr: item.winRate });
      }
    };
    for (const t of upBucket.top10 || []) collectUp(t.ids, t);
    for (const sq of upBucket.squads || []) {
      for (const v of sq.variants || []) collectUp(sq.ids, v);
    }

    const candList = [...upCandidates.values()].sort((a, b) => a.costScore - b.costScore || b.upWr - a.upWr);
    const needSteadyFallback = invertedCats.some((c) => c.key === 'steady80');
    if (candList.length === 0 && !needSteadyFallback) continue;

    // 初始化当前精英阶引擎
    const initIds = candList[0]?.ids || curBucket.squads?.[0]?.ids || curBucket.top10?.[0]?.ids;
    if (!initIds) continue;
    const initTeam = initIds.map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: regKey }));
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

    const eval100 = (ids, metas, builds) => {
      totalEvalCount++;
      const phase = isLeague ? 0 : 1;
      if (!isLeague) applyTeamToState(ids, metas, builds, regKey, zone.id);
      let wins = 0;
      let totalTurns = 0;
      let totalKo = 0;
      let bossHp = existingBossHp;
      for (let i = 0; i < FINAL_EVAL_RUNS; i++) {
        let r;
        if (isLeague) {
          eng.setSeed(leagueTrialSeed(regKey, elite, phase, i));
          r = runFastSingleLeague(regKey, elite, ids, metas, builds);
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
        runs: FINAL_EVAL_RUNS,
        winRate: +((wins / FINAL_EVAL_RUNS) * 100).toFixed(1),
        avgKo: +(totalKo / FINAL_EVAL_RUNS).toFixed(2),
        avgTurns: +(totalTurns / FINAL_EVAL_RUNS).toFixed(1),
        bossHp
      };
    };

    const stillInverted = () => {
      const valid = [...verified.values()].filter((e) => e._wins >= 2);
      return invertedCats.filter((cat) => {
        const best = valid.filter((e) => cat.match(e)).reduce((m, e) => Math.min(m, e.costScore), Infinity);
        return best > upMins[cat.key];
      });
    };

    for (const cand of candList) {
      const rem = stillInverted();
      if (rem.length === 0) break;
      const entryLike = {
        ids: cand.ids,
        isZeroLegend: cand.ids.every((id) => !LEGEND_SET.has(id)),
        winRate: cand.upWr,
        costScore: cand.costScore,
        monBuilds: toMonBuildRecords(cand.metas, cand.builds, TASTE_STEPS)
      };
      const stillUseful = rem.some((cat) => {
        if (cat.key === 'steady80') return cand.costScore <= upMins.steady80;
        return cat.match(entryLike) && cand.costScore <= upMins[cat.key];
      });
      if (!stillUseful) continue;

      const vr = eval100(cand.ids, cand.metas, cand.builds);
      const entry = finalizeEntry(mode, cand.ids, cand.metas, cand.builds, vr);
      verified.set(signature(cand.ids, cand.builds), entry);
    }

    // 兜底：若因不同精英阶随机种子波动导致 steady80 仍差几个百分点（如 76% vs 80%），对已有高胜率低价队做定向小幅补阶/补闪至 ≥80% 且成本 ≤ upMins.steady80
    if (stillInverted().some((c) => c.key === 'steady80')) {
      const budget = upMins.steady80;
      const nearSteady = [...verified.values()]
        .filter((e) => e.winRate >= 55 && e.winRate < 80 && e.costScore < budget)
        .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate)
        .slice(0, 4);
      for (const seed of nearSteady) {
        if (!stillInverted().some((c) => c.key === 'steady80')) break;
        const metas = metasFor(seed.ids);
        let cur = normalizeBuildsShiny(
          metas,
          seed.monBuilds.map((b) => ({ s: Boolean(b.s), sd: b.sd || 0, t: b.t || 0, r: b.r || 0 }))
        );
        // 按宝石单价从低到高逐阶补阶，直到 ≥80% 或逼近成本上限
        const slots = metas.map((m, i) => ({ i, gemCost: m.gemCost })).sort((a, b) => a.gemCost - b.gemCost);
        for (let round = 0; round < 6; round++) {
          let bumped = false;
          for (const { i } of slots) {
            if (cur[i].r >= 5) continue;
            const next = cur.map((b, idx) => (idx === i ? { ...b, r: b.r + 1 } : b));
            if (teamTotalCostWithShinyDex(metas, next) > budget) continue;
            cur = next;
            bumped = true;
            const key = signature(seed.ids, cur);
            if (!verified.has(key)) {
              const vr = eval100(seed.ids, metas, cur);
              const entry = finalizeEntry(mode, seed.ids, metas, cur, vr);
              verified.set(key, entry);
              if (entry.winRate >= 80) break;
            }
          }
          if (!bumped || !stillInverted().some((c) => c.key === 'steady80')) break;
        }
      }
    }

    // 重建 E(k) 桶并保留全部 8 口径最优解
    const allEntries = [...verified.values()];
    const paretoList = buildParetoTop10(mode, allEntries);
    const best = paretoList[0];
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

    nextElites[ek] = {
      elite,
      minTierKey: best.tierKey,
      minTierLabel: best.tierLabel,
      minCostSummary: best.costSummary,
      minCostScore: best.costScore,
      ...(isLeague ? {} : { bossHp: best.bossHp || existingBossHp }),
      top10: paretoList,
      squads
    };
    fixedTiers++;
  }

  return { id: task.id, fixedTiers, totalEvalCount, elites: nextElites };
}

export { propagateEntity };

if (parentPort) {
  parentPort.on('message', async (task) => {
    try {
      const result = await propagateEntity(task);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } catch (err) {
      parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
    }
  });
}
