/**
 * 神兽挑战「一次性首通最低配置 + 胜率递增帕累托梯度 + 17档口味细分」一体化高速求解 Worker
 *
 * 100% 对齐原版 cache/app.js 与图鉴推荐口味（pokedex-full.json）：
 * 1. 传说与幻兽原版锁闪，一律强制 shiny = false；
 * 2. 每只宝可梦固定采用图鉴推荐口味（辣=物攻嫌弃特攻 / 涩=特攻嫌弃物攻），精确覆盖 0..17 档（裸 0% / 天然 +10% 起步喂 0~16 颗至 +20%）；
 * 3. 从已知首通配置或阶梯摸底结果按成本降配，复验完整梯度。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { isTeamLegal } from '../../sim/core/pools.mjs';
import { FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, tasteSteps } from './elite-frontier.mjs';
import { verifyNormal } from './elite-worker.mjs';
import {
  MAX_SHINY_DEX_STEP,
  REGION_ORDER,
  buildShinyDexReqs,
  createShinyDexApplier,
  formatMonBuildLabelWithShinyDex,
  formatTeamCostSummaryWithShinyDex,
  normalizeBuildsShiny,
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
const applyShinyDex = createShinyDexApplier(g);

for (const rz of [...(g.LegendZones.ROAM_ZONES || []), ...(g.LegendZones.MEGA_ZONES || [])]) {
  if (!g.LegendZones.ZONES.some((z) => z.id === rz.id)) {
    g.LegendZones.ZONES.push(rz);
  }
}

// 由原版 g.TASTES.feed() 精确预生成从天然 +10.0% 起步喂 k = 0..16 颗单色方块的全部 17 档
const TASTE_STEPS = tasteSteps(g.TASTES);
const MAX_TASTE_IDX = TASTE_STEPS.length - 1; // 17 (k = 16 颗 = +20.0%)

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
const GEM_COST_BY_TIER = [100, 170, 340, 1000, 1000, 3000];
const signature = (ids, builds) => `${ids.join(',')}|${builds.map(build => `${+Boolean(build.s)}:${build.s ? (build.sd || 0) : 0}:${build.t}:${build.r}`).join(',')}`;
const probeCache = new Map();
const trialSeed = (foeId, elite, phase, trial) => ((foeId * 5 + elite) * 1024 + phase * 256 + trial + 12000000);

// 全 6 区合法通池（#1~#721 终极形态与 50 只 Mega，排除阿尔宙斯与未知图腾/特别皮卡丘）
const GLOBAL_POOL = [];
const LEGEND_SET = new Set();
const NON_LEGEND_POOL = [];
const LEGEND_POOL = [];
{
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
}

// 合法 8 档探测阶梯（含非传说闪）与 7 档全队 0 异色探测阶梯
const LEGAL_LADDER = [
  { idx: 0, key: 'raw_R0', label: '裸面板 R0', s: false, t: 0, r: 0 },
  { idx: 1, key: 'taste20_R0', label: '单味+20% R0', s: false, t: MAX_TASTE_IDX, r: 0 },
  { idx: 2, key: 'shiny_R0', label: '非传说闪+单味 R0', s: true, t: MAX_TASTE_IDX, r: 0 },
  { idx: 3, key: 'shiny_R1', label: '非传说闪+单味 R1', s: true, t: MAX_TASTE_IDX, r: 1 },
  { idx: 4, key: 'shiny_R2', label: '非传说闪+单味 R2', s: true, t: MAX_TASTE_IDX, r: 2 },
  { idx: 5, key: 'shiny_R3', label: '非传说闪+单味 R3', s: true, t: MAX_TASTE_IDX, r: 3 },
  { idx: 6, key: 'shiny_R4', label: '非传说闪+单味 R4', s: true, t: MAX_TASTE_IDX, r: 4 },
  { idx: 7, key: 'shiny_R5', label: '非传说闪+单味 R5', s: true, t: MAX_TASTE_IDX, r: 5 }
];

const NO_SHINY_LADDER = [
  { idx: 0, key: 'raw_R0', label: '裸面板 R0', s: false, t: 0, r: 0 },
  { idx: 1, key: 'taste20_R0', label: '单味+20% R0', s: false, t: MAX_TASTE_IDX, r: 0 },
  { idx: 2, key: 'noshiny_R1', label: '0闪+单味 R1', s: false, t: MAX_TASTE_IDX, r: 1 },
  { idx: 3, key: 'noshiny_R2', label: '0闪+单味 R2', s: false, t: MAX_TASTE_IDX, r: 2 },
  { idx: 4, key: 'noshiny_R3', label: '0闪+单味 R3', s: false, t: MAX_TASTE_IDX, r: 3 },
  { idx: 5, key: 'noshiny_R4', label: '0闪+单味 R4', s: false, t: MAX_TASTE_IDX, r: 4 },
  { idx: 6, key: 'noshiny_R5', label: '0闪+单味 R5', s: false, t: MAX_TASTE_IDX, r: 5 }
];

const NO_TASTE_NS_LADDER = [0, 1, 2, 3, 4, 5].map((r) => ({ idx: r, key: `notaste_R${r}`, label: `0味 R${r}`, s: false, t: 0, r }));

const compKeyOf = (ids) => [...ids].sort((a, b) => a - b).join(',');

function getMonMetaForBoss(id, foeTypes) {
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
  return { isLegend, isMega, mainOff, dump, flavorZh, gemCost, sreg };
}

function teamTotalCost(metas, builds) {
  return teamTotalCostWithShinyDex(metas, normalizeBuildsShiny(metas, builds));
}

function formatMonBuildLabel(meta, b) {
  return formatMonBuildLabelWithShinyDex(meta, b, TASTE_STEPS);
}

function formatTeamCostSummary(metas, builds) {
  return formatTeamCostSummaryWithShinyDex(metas, normalizeBuildsShiny(metas, builds));
}

function deriveTierMeta(builds) {
  const maxR = Math.max(...builds.map((b) => b.r || 0));
  if (maxR > 0) return { idx: 2 + maxR, key: `shiny_R${maxR}`, label: `R${maxR}` };
  if (builds.some((b) => b.s)) return { idx: 2, key: 'shiny_R0', label: '闪·R0' };
  if (builds.some((b) => b.t > 0)) return { idx: 1, key: 'taste20_R0', label: '口味·R0' };
  return { idx: 0, key: 'raw_R0', label: '裸面板 R0' };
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

function applyTeamToState(ids, metas, rawBuilds, region, zoneId) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  applyShinyDex(metas, builds);
  const G = g.Game;
  const S = G.S;
  S.mons = [];
  S.team = [];
  for (let i = 0; i < ids.length; i++) {
    const b = builds[i];
    const m = metas[i];
    const legalShiny = !m.isLegend && Boolean(b.s) && (b.sd || 0) > 0;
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
  S.zoneTeams = S.zoneTeams || {};
  S.zoneTeams[zoneId] = [...S.team];
}

let DBG_BATTLES = 0;
function runFastSingleBattle(zone, foeId, elite, teamLen) {
  DBG_BATTLES++;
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
  let totalDmg = 0;
  if (lastMeter?.rows?.length) {
    bossHp = lastMeter.bossHp || 0;
    ko = lastMeter.rows.filter((x) => x.ko).length;
    for (const r of lastMeter.rows) totalDmg += (r.dealt || 0) + (r.dot || 0);
  } else {
    const alive = G.S.mons.filter((m) => m.hp > 0).length;
    ko = Math.max(0, teamLen - alive);
  }

  return { cleared, totalTurns, ko, bossHp, totalDmg };
}

function evalPassFast(zone, spec, elite, ids, metas, builds, runs = 20, minWins = 2) {
  const key = `${signature(ids, builds)}|${runs}:${minWins}`;
  if (probeCache.has(key)) return probeCache.get(key);
  applyTeamToState(ids, metas, builds, spec.region, zone.id);
  const maxLosses = runs - minWins;
  let wins = 0;
  let losses = 0;
  for (let i = 0; i < runs; i++) {
    eng.setSeed(trialSeed(spec.foeId, elite, 0, i));
    const r = runFastSingleBattle(zone, spec.foeId, elite, ids.length);
    if (r.cleared) {
      wins++;
      if (wins >= minWins) break;
    } else {
      losses++;
      if (losses > maxLosses) break;
    }
  }
  probeCache.set(key, wins >= minWins);
  return wins >= minWins;
}

function evalFullFast(zone, spec, elite, ids, metas, builds, runs, phase = 0) {
  applyTeamToState(ids, metas, builds, spec.region, zone.id);
  let wins = 0;
  let totalTurns = 0;
  let totalKo = 0;
  let bossHp = 0;
  for (let i = 0; i < runs; i++) {
    eng.setSeed(trialSeed(spec.foeId, elite, phase, i));
    const r = runFastSingleBattle(zone, spec.foeId, elite, ids.length);
    if (r.cleared) wins++;
    totalTurns += r.totalTurns;
    totalKo += r.ko;
    if (r.bossHp) bossHp = r.bossHp;
  }
  return {
    wins,
    runs,
    winRate: +(wins / runs * 100).toFixed(1),
    avgKo: +(totalKo / runs).toFixed(2),
    avgTurns: +(totalTurns / runs).toFixed(1),
    bossHp
  };
}

function scoreCandidatesForBoss(spec) {
  const G = g.Game;
  const foeDex = G.DEX[spec.foeId];
  const foeMon = G.makeMon(spec.foeId, 100, { shiny: false });
  const fst = G.statsOf(foeMon);
  const zone = g.LegendZones.get?.(spec.zoneId) || g.LegendZones.ZONES.find((z) => z.id === spec.zoneId);
  const burstMove = zone?.burst ? g.MOVES?.[zone.burst] : null;
  const wMod = (type) => {
    if (spec.weather === 'sun') return type === 'fire' ? 1.5 : type === 'water' ? 0.5 : 1;
    if (spec.weather === 'rain' || spec.weather === 'storm') return type === 'water' ? 1.5 : type === 'fire' ? 0.5 : 1;
    return 1;
  };
  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;

  const scoreOne = (id) => {
    if (id === spec.foeId || (g.FORMS?.baseOf?.(id) ?? id) === selfBase) return -1;
    const dex = G.DEX[id];
    if (!dex) return -1;
    const isLeg = LEGEND_SET.has(id);
    const mon = G.makeMon(id, 100, { shiny: !isLeg, rank: 2 });
    const mainOff = pokedexTasteMap.get(id) ?? (dex.stats?.atk >= dex.stats?.spa ? 'atk' : 'spa');
    mon.taste = { h: mainOff === 'atk' ? 'spa' : 'atk', up: { [mainOff]: TASTE_STEPS[MAX_TASTE_IDX].n }, sw: {}, n: MAX_TASTE_IDX - 1 };
    const st = G.statsOf(mon);
    const myMove = G.bestMoveAgainst(mon, foeDex.types);
    const foeMove = G.bestMoveAgainst(foeMon, dex.types);
    const myOff = myMove.cat === 'phys' ? st.atk : st.spa;
    const foeDef = myMove.cat === 'phys' ? fst.def : fst.spd;
    let myEff = 1;
    for (const t of foeDex.types) myEff *= g.TYPE_CHART[myMove.type]?.[t] ?? 1;
    const myStab = dex.types.includes(myMove.type) ? 1.5 : 1;
    const myDps = (myMove.power || 40) * ((myMove.acc || 100) / 100) * myStab * myEff * wMod(myMove.type) * (myOff / Math.max(1, foeDef));

    const foeOff = foeMove.cat === 'phys' ? fst.atk : fst.spa;
    const myDef = foeMove.cat === 'phys' ? st.def : st.spd;
    let foeEff = 1;
    for (const t of dex.types) foeEff *= g.TYPE_CHART[foeMove.type]?.[t] ?? 1;
    const foeStab = foeDex.types.includes(foeMove.type) ? 1.5 : 1;
    let foeDps = Math.max(1, (foeMove.power || 40) * ((foeMove.acc || 100) / 100) * foeStab * foeEff * wMod(foeMove.type) * (foeOff / Math.max(1, myDef)));

    if (burstMove?.power) {
      const bOff = burstMove.cat === 'phys' ? fst.atk : fst.spa;
      const bDef = burstMove.cat === 'phys' ? st.def : st.spd;
      let bEff = 1;
      for (const t of dex.types) bEff *= g.TYPE_CHART[burstMove.type]?.[t] ?? 1;
      const bStab = foeDex.types.includes(burstMove.type) ? 1.5 : 1;
      const burstDps = burstMove.power * bStab * bEff * wMod(burstMove.type) * (bOff / Math.max(1, bDef));
      foeDps = Math.max(foeDps, foeDps * 0.7 + burstDps * 0.45);
    }

    const surv = st.hp / foeDps;
    return myDps * Math.pow(Math.max(0.1, surv), 0.72) * (st.spe >= fst.spe ? 1.08 : 1.0);
  };

  const legRanked = LEGEND_POOL
    .map((id) => ({ id, s: scoreOne(id) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);

  const nonLegRanked = NON_LEGEND_POOL
    .map((id) => ({ id, s: scoreOne(id) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);

  return { legRanked, nonLegRanked };
}

function buildDiverseEliteTeams(spec, rankings = null, maxTeams = 36) {
  const { legRanked, nonLegRanked } = rankings || scoreCandidatesForBoss(spec);
  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const legalPoolSet = new Set(
    GLOBAL_POOL.filter((id) => id !== spec.foeId && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase)
  );

  const seenSig = new Set();
  const teams = [];

  const canAddTo = (picked, id) => {
    if (picked.includes(id)) return false;
    if (g.FORMS?.isMega?.(id) && picked.some((p) => g.FORMS?.isMega?.(p))) return false;
    const fam = g.Game.candyFamily?.(id) ?? id;
    for (const p of picked) {
      if ((g.Game.candyFamily?.(p) ?? p) === fam) return false;
      const pk = g.FORMS?.single?.(p) || `sp:${p}`;
      const ik = g.FORMS?.single?.(id) || `sp:${id}`;
      if (pk === ik) return false;
    }
    for (const [a, blist] of g.CONFIG.TEAM_APART || []) {
      if ((id === a && picked.some((p) => blist.includes(p))) || (blist.includes(id) && picked.includes(a))) return false;
    }
    return true;
  };

  const tryPush = (ids) => {
    if (teams.length >= maxTeams) return;
    if (ids.length !== 6) return;
    if (!isTeamLegal(g, ids, legalPoolSet)) return;
    const legCount = ids.filter((id) => LEGEND_SET.has(id)).length;
    if (legCount > 1) return;
    const sig = compKeyOf(ids);
    if (seenSig.has(sig)) return;
    seenSig.add(sig);
    teams.push(ids);
  };

  const pickNonLegs = (lead, skipSet = new Set(), count = 5, maxSameType = 6, allowMega = true) => {
    const arr = lead != null ? [lead] : [];
    const typeCnt = {};
    if (lead != null) {
      const t0 = g.Game.DEX[lead]?.types?.[0] || 'normal';
      typeCnt[t0] = 1;
    }
    for (const nid of nonLegRanked) {
      if (arr.length >= (lead != null ? count + 1 : count)) break;
      if (skipSet.has(nid)) continue;
      if (!allowMega && g.FORMS?.isMega?.(nid)) continue;
      const t0 = g.Game.DEX[nid]?.types?.[0] || 'normal';
      if ((typeCnt[t0] || 0) >= maxSameType) continue;
      if (canAddTo(arr, nid)) {
        arr.push(nid);
        typeCnt[t0] = (typeCnt[t0] || 0) + 1;
      }
    }
    return arr;
  };

  const nonMegaRanked = nonLegRanked.filter((id) => !g.FORMS?.isMega?.(id));
  const topNon = nonMegaRanked.slice(0, 18);

  // 1. 不同传说核心（Top 8）+ 最强 5 非传说（覆盖无 Mega 与含 1 Mega）
  for (const lid of legRanked.slice(0, 8)) {
    tryPush(pickNonLegs(lid, new Set(), 5, 6, false));
    tryPush(pickNonLegs(lid, new Set(), 5, 6, true));
  }

  // 2. 纯 0 传说队伍（含无 Mega / 1 Mega 及单删/双删核心位，保证无神兽与无 Mega 石玩家都有方案）
  tryPush(pickNonLegs(null, new Set(), 6, 6, false));
  tryPush(pickNonLegs(null, new Set(), 6, 6, true));
  for (let skipIdx = 0; skipIdx < Math.min(6, topNon.length); skipIdx++) {
    tryPush(pickNonLegs(null, new Set([topNon[skipIdx]]), 6, 6, false));
  }
  for (const [a, b] of [[0, 1], [0, 2], [1, 2], [2, 3]]) {
    if (topNon[a] && topNon[b]) {
      tryPush(pickNonLegs(null, new Set([topNon[a], topNon[b]]), 6, 6, false));
    }
  }
  tryPush(pickNonLegs(null, new Set(), 6, 1, false));
  tryPush(pickNonLegs(null, new Set(), 6, 2, false));

  // 3. 强传说配合轮换禁用核心非传说（单删与双删，避免单一非传说卡死全部方案）
  for (let li = 0; li < Math.min(2, legRanked.length); li++) {
    const lid = legRanked[li];
    for (let skipIdx = 0; skipIdx < Math.min(6, topNon.length); skipIdx++) {
      tryPush(pickNonLegs(lid, new Set([topNon[skipIdx]]), 5, 6, false));
    }
    for (const [a, b] of [[0, 1], [0, 2], [1, 2], [2, 3], [3, 4]]) {
      if (topNon[a] && topNon[b]) {
        tryPush(pickNonLegs(lid, new Set([topNon[a], topNon[b]]), 5, 6, false));
      }
    }
    tryPush(pickNonLegs(lid, new Set(), 5, 1, false));
    tryPush(pickNonLegs(lid, new Set(), 5, 2, false));
  }

  return teams.slice(0, maxTeams);
}

function scoreCandidatesEmpirical(zone, spec, elite, foeTypes, statRankings = null) {
  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const sr = statRankings || scoreCandidatesForBoss(spec);
  const tipIds = (zone?.tips || []).filter((id) => GLOBAL_POOL.includes(id) && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase);
  const tipLegs = tipIds.filter((id) => LEGEND_SET.has(id));
  const tipNonLegs = tipIds.filter((id) => !LEGEND_SET.has(id));
  const legSubset = [...new Set([...tipLegs, ...sr.legRanked.slice(0, 16)])];
  const poisonGhost = sr.nonLegRanked
    .filter((id) => {
      const ts = g.Game.DEX[id]?.types || [];
      return ts.includes('poison') || ts.includes('ghost');
    })
    .slice(0, 18);
  const nonLegSubset = [...new Set([...tipNonLegs, ...sr.nonLegRanked.slice(0, 48), ...poisonGhost])];

  const evalSolo = (id) => {
    if (id === spec.foeId || (g.FORMS?.baseOf?.(id) ?? id) === selfBase) return -1;
    const meta = getMonMetaForBoss(id, foeTypes);
    const build = { s: !meta.isLegend, t: MAX_TASTE_IDX, r: 5 };
    let dmg = 0;
    const runs = 2;
    for (let i = 0; i < runs; i++) {
      applyTeamToState([id], [meta], [build], spec.region, zone.id);
      eng.setSeed(trialSeed(spec.foeId, elite, 2, i));
      const r = runFastSingleBattle(zone, spec.foeId, elite, 1);
      dmg += r.cleared ? Math.max(r.bossHp || 50000, r.totalDmg) : r.totalDmg;
    }
    return dmg / runs;
  };
  const legRanked = legSubset
    .map((id) => ({ id, s: evalSolo(id) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);
  const nonLegRanked = nonLegSubset
    .map((id) => ({ id, s: evalSolo(id) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);
  return { legRanked, nonLegRanked };
}

function buildEmpiricalMixTeams(spec, zone, elite, foeTypes) {
  const statRankings = scoreCandidatesForBoss(spec);
  const empRankings = scoreCandidatesEmpirical(zone, spec, elite, foeTypes, statRankings);
  const empTeams = buildDiverseEliteTeams(spec, empRankings, 16);
  const existingSigs = new Set(empTeams.map((t) => [...t].sort((a, b) => a - b).join(',')));
  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const legalSet = new Set(GLOBAL_POOL.filter((id) => id !== spec.foeId && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase));

  const pushExtra = (ids) => {
    if (ids.length !== 6) return;
    if (!isTeamLegal(g, ids, legalSet)) return;
    const sig = [...ids].sort((a, b) => a - b).join(',');
    if (!existingSigs.has(sig)) {
      existingSigs.add(sig);
      empTeams.push(ids);
    }
  };
  const canJoin = (arr, nid) => {
    if (arr.includes(nid)) return false;
    if (g.FORMS?.isMega?.(nid) && arr.some((p) => g.FORMS?.isMega?.(p))) return false;
    if (LEGEND_SET.has(nid) && arr.some((p) => LEGEND_SET.has(p))) return false;
    const fam = g.Game.candyFamily?.(nid) ?? nid;
    const pk = g.FORMS?.single?.(nid) || `sp:${nid}`;
    if (!arr.every((p) => (g.Game.candyFamily?.(p) ?? p) !== fam && (g.FORMS?.single?.(p) || `sp:${p}`) !== pk)) return false;
    for (const [a, blist] of g.CONFIG.TEAM_APART || []) {
      if ((nid === a && arr.some((p) => blist.includes(p))) || (blist.includes(nid) && arr.includes(a))) return false;
    }
    return true;
  };
  const topEmpNon = empRankings.nonLegRanked.slice(0, 20);
  const topStatNon = statRankings.nonLegRanked.slice(0, 8);
  const topLegs = [...new Set([...empRankings.legRanked.slice(0, 6), ...statRankings.legRanked.slice(0, 3)])];
  const pickDiverseEmp = (maxSameType, count) => {
    const picked = [];
    const typeCnt = {};
    for (const nid of topEmpNon) {
      if (picked.length >= count) break;
      const t0 = g.Game.DEX[nid]?.types?.[0] || 'normal';
      if ((typeCnt[t0] || 0) >= maxSameType) continue;
      if (canJoin(picked, nid)) {
        picked.push(nid);
        typeCnt[t0] = (typeCnt[t0] || 0) + 1;
      }
    }
    return picked;
  };
  const empGhosts = topEmpNon.filter((id) => g.Game.DEX[id]?.types?.includes('ghost')).slice(0, 4);
  const empNonGhosts = topEmpNon.filter((id) => !g.Game.DEX[id]?.types?.includes('ghost'));
  const divEmp2 = pickDiverseEmp(2, 5);
  const divEmp1 = pickDiverseEmp(1, 5);
  const coreDot3 = pickDiverseEmp(2, 3);
  const nonPoisonCap = [];
  let purePoisonCnt = 0;
  let anyPoisonCnt = 0;
  for (const nid of topEmpNon) {
    if (nonPoisonCap.length >= 5) break;
    const types = g.Game.DEX[nid]?.types || [];
    if (types.length === 1 && types[0] === 'poison') {
      if (purePoisonCnt >= 1) continue;
      purePoisonCnt++;
    } else if (types.includes('poison')) {
      if (anyPoisonCnt >= 3) continue;
      anyPoisonCnt++;
    }
    if (canJoin(nonPoisonCap, nid)) nonPoisonCap.push(nid);
  }
  const nonPoisonCore = nonPoisonCap.slice(0, 3);
  const nonPurePoisonTop = topEmpNon.filter((nid) => {
    const types = g.Game.DEX[nid]?.types || [];
    return !(types.length === 1 && types[0] === 'poison');
  });

  for (const lid of topLegs) {
    if (divEmp2.length === 5) pushExtra([lid, ...divEmp2]);
    if (divEmp1.length === 5) pushExtra([lid, ...divEmp1]);
    if (nonPoisonCap.length === 5) pushExtra([lid, ...nonPoisonCap]);
    for (const baseCore of [coreDot3, nonPoisonCore, nonPurePoisonTop.slice(0, 2)]) {
      const mix = [lid];
      for (const nid of [...baseCore, ...topStatNon]) {
        if (mix.length >= 6) break;
        if (canJoin(mix, nid)) mix.push(nid);
      }
      pushExtra(mix);
    }
    if (empGhosts.length >= 2) {
      for (const tail of [empNonGhosts.slice(0, 4), []]) {
        const gMix = [lid];
        for (const nid of [...empGhosts.slice(0, 3), ...tail, ...topStatNon]) {
          if (gMix.length >= 6) break;
          if (canJoin(gMix, nid)) gMix.push(nid);
        }
        pushExtra(gMix);
      }
    }
  }
  return empTeams;
}

function makeLadderBuilds(metas, ladderObj) {
  return metas.map((m) => ({
    s: m.isLegend ? false : ladderObj.s,
    sd: !m.isLegend && ladderObj.s ? MAX_SHINY_DEX_STEP : 0,
    t: ladderObj.t,
    r: ladderObj.r
  }));
}

function cloneBuilds(builds) {
  return builds.map((b) => ({ ...b }));
}

// 按真实可省成本从高到低逐只剥离至目标胜率下限 (runs / minWins)
function peelTeamByCost(zone, spec, elite, ids, metas, startBuilds, runs, minWins, coarseTaste = false) {
  let builds = cloneBuilds(startBuilds);
  const tryCommit = (nb) => {
    if (evalPassFast(zone, spec, elite, ids, metas, nb, runs, minWins)) {
      builds = nb;
      return true;
    }
    return false;
  };

  // 1. 组清后排 [3,4,5] -> 逐只从后向前尝试直接退回裸 R0
  if (builds.slice(3).some((b) => b.r > 0 || b.s || b.t > 0)) {
    tryCommit(builds.map((b, i) => (i >= 3 ? { s: false, t: 0, r: 0 } : { ...b })));
  }
  for (let idx = ids.length - 1; idx >= 0; idx--) {
    const b = builds[idx];
    if (b.r === 0 && !b.s && b.t === 0) continue;
    tryCommit(builds.map((x, i) => (i === idx ? { s: false, t: 0, r: 0 } : { ...x })));
  }

  // 2. 收集大项削减动作（宝石降阶与去闪）并严格按单位成本降序执行，避免先削廉价口味而留下昂贵宝石
  const bigOps = [];
  for (let idx = 0; idx < ids.length; idx++) {
    if (builds[idx].r > 0) bigOps.push({ idx, kind: 'r', unitSave: metas[idx].gemCost * 10 });
    if (builds[idx].s) bigOps.push({ idx, kind: 's', unitSave: 1200 });
  }
  bigOps.sort((a, b) => b.unitSave - a.unitSave || b.idx - a.idx);

  // 组直降非传说宝石到 0（仅当存在多只带宝石的非传说）
  if (builds.filter((b, i) => !metas[i].isLegend && b.r > 0).length > 1) {
    tryCommit(builds.map((b, i) => (!metas[i].isLegend ? { ...b, r: 0 } : { ...b })));
  }

  for (const op of bigOps) {
    if (op.kind === 's') {
      if (!builds[op.idx].s) continue;
      tryCommit(builds.map((b, i) => (i === op.idx ? { ...b, s: false, sd: 0 } : { ...b })));
    } else {
      const origR = builds[op.idx].r;
      if (origR <= 0) continue;
      if (tryCommit(builds.map((b, i) => (i === op.idx ? { ...b, r: 0 } : { ...b })))) continue;
      if (origR === 1) continue;
      let lo = 1;
      let hi = origR;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (evalPassFast(zone, spec, elite, ids, metas, builds.map((b, i) => (i === op.idx ? { ...b, r: mid } : { ...b })), runs, minWins)) {
          hi = mid;
        } else {
          lo = mid + 1;
        }
      }
      builds[op.idx].r = hi;
    }
  }

  // 2b. 分地区二分降档异色图鉴 sd (10 -> 1)
  for (const reg of REGION_ORDER) {
    const curSd = Math.max(0, ...builds.filter((b, i) => b.s && metas[i].sreg === reg).map((b) => b.sd || 0));
    if (curSd <= 1) continue;
    let lo = 1;
    let hi = curSd;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (evalPassFast(zone, spec, elite, ids, metas, builds.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: mid } : { ...b })), runs, minWins)) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    builds = builds.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: hi } : { ...b }));
  }

  // 3. 口味探底（组试探全裸 / 全天然 +10% → 细档二分或粗档快捷阶梯）
  const tryAllT = (targetT) => {
    let ch = false;
    const nb = builds.map((b) => (b.t > targetT ? ((ch = true), { ...b, t: targetT }) : { ...b }));
    return ch && tryCommit(nb);
  };
  if (!tryAllT(0)) tryAllT(1);

  for (let idx = ids.length - 1; idx >= 0; idx--) {
    const curT = builds[idx].t;
    if (curT <= 0) continue;
    if (tryCommit(builds.map((b, i) => (i === idx ? { ...b, t: 0 } : { ...b })))) continue;
    if (curT === 1) continue;
    if (tryCommit(builds.map((b, i) => (i === idx ? { ...b, t: 1 } : { ...b })))) continue;
    if (curT === 2) continue;
    if (coarseTaste) {
      for (const stepT of [5, 11]) {
        if (stepT < curT && tryCommit(builds.map((b, i) => (i === idx ? { ...b, t: stepT } : { ...b })))) break;
      }
      continue;
    }
    let lo = 2;
    let hi = curT;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (evalPassFast(zone, spec, elite, ids, metas, builds.map((b, i) => (i === idx ? { ...b, t: mid } : { ...b })), runs, minWins)) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    builds[idx].t = hi;
  }

  return builds;
}

// 极速组降配（约 50~70 局，用于第 2~8 套差异化阵容快速剥离冗余星级/后排/口味，再进 100 局终验）
function fastPeelTeam(zone, spec, elite, ids, metas, startBuilds, runs, minWins) {
  let builds = cloneBuilds(startBuilds);
  const tryCommit = (nb) => {
    if (evalPassFast(zone, spec, elite, ids, metas, nb, runs, minWins)) {
      builds = nb;
      return true;
    }
    return false;
  };

  // 1. 尝试后排 [3,4,5] 整体退回裸 R0；不行再试 [4,5] 和 [5]
  if (builds.slice(3).some((b) => b.r > 0 || b.s || b.t > 0)) {
    if (!tryCommit(builds.map((b, i) => (i >= 3 ? { s: false, t: 0, r: 0 } : { ...b })))) {
      if (!tryCommit(builds.map((b, i) => (i >= 4 ? { s: false, t: 0, r: 0 } : { ...b })))) {
        tryCommit(builds.map((b, i) => (i === 5 ? { s: false, t: 0, r: 0 } : { ...b })));
      }
    }
  }

  // 2. 尝试非传说宝石整组清零 / 逐只降阶前 4 高成本位
  if (builds.filter((b, i) => !metas[i].isLegend && b.r > 0).length > 1) {
    tryCommit(builds.map((b, i) => (!metas[i].isLegend ? { ...b, r: 0 } : { ...b })));
  }
  const rankSlots = builds
    .map((b, idx) => ({ idx, r: b.r, unit: metas[idx].gemCost * 10 }))
    .filter((x) => x.r > 0)
    .sort((a, b) => b.unit - a.unit || b.idx - a.idx);
  for (const { idx, r } of rankSlots.slice(0, 4)) {
    if (tryCommit(builds.map((b, i) => (i === idx ? { ...b, r: 0 } : { ...b })))) continue;
    if (r >= 2) {
      const mid = r >> 1;
      if (!tryCommit(builds.map((b, i) => (i === idx ? { ...b, r: mid } : { ...b }))) && r >= 3) {
        tryCommit(builds.map((b, i) => (i === idx ? { ...b, r: r - 1 } : { ...b })));
      }
    }
  }

  // 3. 若有异色，尝试整组去闪；保留闪光则分地区二分最小图鉴档位 sd (10 -> 1)
  if (builds.some((b) => b.s)) {
    if (!tryCommit(builds.map((b) => ({ ...b, s: false, sd: 0 })))) {
      for (const reg of REGION_ORDER) {
        const curSd = Math.max(0, ...builds.filter((b, i) => b.s && metas[i].sreg === reg).map((b) => b.sd || 0));
        if (curSd <= 1) continue;
        let lo = 1;
        let hi = curSd;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (evalPassFast(zone, spec, elite, ids, metas, builds.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: mid } : { ...b })), runs, minWins)) {
            hi = mid;
          } else {
            lo = mid + 1;
          }
        }
        builds = builds.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: hi } : { ...b }));
      }
    }
  }

  // 4. 口味整组直探全裸 / 全天然 +10% / 半档
  const tryAllT = (targetT) => {
    let ch = false;
    const nb = builds.map((b) => (b.t > targetT ? ((ch = true), { ...b, t: targetT }) : { ...b }));
    return ch && tryCommit(nb);
  };
  if (!tryAllT(0)) {
    if (!tryAllT(1)) tryAllT(7);
  }

  return builds;
}

function finalizeEntry(ids, metas, rawBuilds, vr) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  const costScore = teamTotalCost(metas, builds);
  const costSummary = formatTeamCostSummary(metas, builds);
  const tierMeta = deriveTierMeta(builds);
  const monBuilds = toMonBuildRecords(metas, builds, TASTE_STEPS);
  const shinyDexReqs = buildShinyDexReqs(metas, builds);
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
    isZeroLegend: ids.every((id) => !LEGEND_SET.has(id)),
    costScore,
    costSummary,
    ...(shinyDexReqs ? { shinyDexReqs } : {}),
    monBuilds,
    _wins: vr.wins
  };
}

function buildParetoFrontier(entries) {
  const sorted = entries
    .filter((entry) => entry._wins >= 2)
    .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.avgKo - b.avgKo || a.avgTurns - b.avgTurns);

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

function buildParetoTop10(entries) {
  const frontier = buildParetoFrontier(entries);
  const picked = sampleFrontier(frontier, 10);
  return picked.map(({ _wins, ...entry }, index) => ({ ...entry, rank: index + 1 }));
}

function toSquadVariant(entry, variantIdx) {
  const isZeroShiny = entry.monBuilds.every((b) => b.s === 0);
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

function buildSquadFromEntries(compKey, entries) {
  const valid = entries.filter((e) => e._wins >= 2);
  if (!valid.length) return null;

  // 若同一 6 人无序集合存在多种出战顺序，选择最低成本合法变体所属的精确站位顺序，确保所有变体胜率与展示站位严格一致
  const byOrder = new Map();
  for (const e of valid) {
    const ok = e.ids.join(',');
    if (!byOrder.has(ok)) byOrder.set(ok, []);
    byOrder.get(ok).push(e);
  }
  let chosenOrderEntries = null;
  let bestOrderScore = Infinity;
  for (const list of byOrder.values()) {
    const hasNS = list.some((e) => e.monBuilds.every((b) => b.s === 0));
    const minCost = Math.min(...list.map((e) => e.costScore));
    const maxWr = Math.max(...list.map((e) => e.winRate));
    const score = minCost - (hasNS ? 500 : 0) - (maxWr >= 80 ? 300 : 0);
    if (score < bestOrderScore) {
      bestOrderScore = score;
      chosenOrderEntries = list;
    }
  }

  const noShinyFrontier = sampleFrontier(buildParetoFrontier(chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.s === 0))), 3);
  const noTasteFrontier = sampleFrontier(buildParetoFrontier(chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.t === 0))), 2);
  const noRankFrontier = sampleFrontier(buildParetoFrontier(chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.r === 0))), 1);
  const allFrontier = sampleFrontier(buildParetoFrontier(chosenOrderEntries), 3);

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
  pushE(noTasteFrontier.at(-1));
  for (const e of [...noShinyFrontier, ...allFrontier, ...noTasteFrontier]) {
    if (mergedMap.size >= MAX_VARIANTS_PER_SQUAD) break;
    pushE(e);
  }
  const merged = [...mergedMap.values()]
    .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.avgKo - b.avgKo)
    .slice(0, MAX_VARIANTS_PER_SQUAD);

  const variants = merged.map((e, idx) => toSquadVariant(e, idx + 1));
  const sample = chosenOrderEntries[0];
  const noShinyVariants = variants.filter((v) => v.isZeroShiny);
  const noTasteVariants = variants.filter((v) => v.isZeroTaste);
  const noRankVariants = variants.filter((v) => v.isZeroRank);

  return {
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
}

function selectDiverseSquads(allSquads, bestCompKey, maxSquads = MAX_SQUADS_PER_BUCKET) {
  if (allSquads.length <= maxSquads) {
    return allSquads
      .slice()
      .sort((a, b) => {
        if (a.compKey === bestCompKey) return -1;
        if (b.compKey === bestCompKey) return 1;
        return a.minCostScore - b.minCostScore || b.maxWinRate - a.maxWinRate;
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

  // 1. 必保席位：全局最低首通 / 0 异色最低 / 0 传说最低 / 双零最低 / 0 异色稳过 / 全局最高胜率稳过
  addSquad(allSquads.find((s) => s.compKey === bestCompKey));

  const bestNoShiny = allSquads
    .filter((s) => s.hasZeroShiny)
    .sort((a, b) => (a.minNoShinyCostScore ?? a.minCostScore) - (b.minNoShinyCostScore ?? b.minCostScore) || b.maxWinRate - a.maxWinRate)[0];
  addSquad(bestNoShiny);

  const bestZeroLeg = allSquads
    .filter((s) => s.isZeroLegend)
    .sort((a, b) => a.minCostScore - b.minCostScore || b.maxWinRate - a.maxWinRate)[0];
  addSquad(bestZeroLeg);

  const bestBothZero = allSquads
    .filter((s) => s.isZeroLegend && s.hasZeroShiny)
    .sort((a, b) => (a.minNoShinyCostScore ?? a.minCostScore) - (b.minNoShinyCostScore ?? b.minCostScore) || b.maxWinRate - a.maxWinRate)[0];
  addSquad(bestBothZero);

  const bestSteadyNoShiny = allSquads
    .filter((s) => s.variants.some((v) => v.isZeroShiny && v.winRate >= 80))
    .sort((a, b) => {
      const ca = a.variants.find((v) => v.isZeroShiny && v.winRate >= 80).costScore;
      const cb = b.variants.find((v) => v.isZeroShiny && v.winRate >= 80).costScore;
      return ca - cb || b.maxWinRate - a.maxWinRate;
    })[0];
  addSquad(bestSteadyNoShiny);

  const bestSteadyAny = allSquads
    .filter((s) => s.maxWinRate >= 80)
    .sort((a, b) => {
      const ca = a.variants.find((v) => v.winRate >= 80).costScore;
      const cb = b.variants.find((v) => v.winRate >= 80).costScore;
      return ca - cb || b.maxWinRate - a.maxWinRate;
    })[0];
  addSquad(bestSteadyAny);

  // 2. MMR 多样性贪心补足至 maxSquads：兼顾成本质量、0 异色、0 传说与成员差异化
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
      const wrBonus = (s.maxWinRate >= 80 ? 0.65 : s.maxWinRate / 160);
      const nsBonus = s.hasZeroShiny ? (zeroShinyCount < 4 ? 0.9 : 0.35) : 0;
      const zlBonus = s.isZeroLegend && zeroLegCount < 2 ? 0.55 : 0;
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

async function handleSolveAndPruneBucket(task) {
  const { spec, elite, existingTop10 = [] } = task;
  const DBG = Boolean(process.env.DEBUG_BENCH);
  const tStart = Date.now();
  DBG_BATTLES = 0;
  probeCache.clear();
  const zone = g.LegendZones.get?.(spec.zoneId) || g.LegendZones.ZONES.find((z) => z.id === spec.zoneId);
  if (!zone) throw new Error(`未找到精英区域 zoneId=${spec.zoneId}`);
  const foeTypes = g.Game.DEX[spec.foeId]?.types || [];
  const metasFor = (ids) => ids.map((id) => getMonMetaForBoss(id, foeTypes));

  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const legalPoolSet = new Set(
    GLOBAL_POOL.filter((id) => id !== spec.foeId && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase)
  );

  // 1. 构造多样化候选阵容池（优先保留历史合法帕累托、首通阵容与官方 tips 对策队，再叠加多核/轮换禁用/纯非传说阵容）
  const candidates = [];
  const candSigSet = new Set();
  const pushCand = (ids) => {
    if (!ids || ids.length !== 6) return;
    if (!isTeamLegal(g, ids, legalPoolSet)) return;
    if (ids.filter((id) => LEGEND_SET.has(id)).length > 1) return;
    const sig = compKeyOf(ids);
    if (!candSigSet.has(sig)) {
      candSigSet.add(sig);
      candidates.push(ids);
    }
  };
  for (const t of existingTop10) pushCand(t.ids);
  if (task.fcBuilds?.length === 6) pushCand(task.fcBuilds.map((m) => m.id));
  const statRanks = scoreCandidatesForBoss(spec);
  if (Array.isArray(zone.tips) && zone.tips.length) {
    const validTips = zone.tips.filter((id) => legalPoolSet.has(id));
    const tipLegs = validTips.filter((id) => LEGEND_SET.has(id));
    const tipMegas = validTips.filter((id) => !LEGEND_SET.has(id) && g.FORMS?.isMega?.(id));
    const tipNonMega = validTips.filter((id) => !LEGEND_SET.has(id) && !g.FORMS?.isMega?.(id));
    const fillSix = (seedList, allowMega) => {
      const arr = [];
      const add = (id) => {
        if (arr.length >= 6 || !legalPoolSet.has(id)) return;
        if (!allowMega && g.FORMS?.isMega?.(id)) return;
        if (g.FORMS?.isMega?.(id) && arr.some((p) => g.FORMS?.isMega?.(p))) return;
        if (LEGEND_SET.has(id) && arr.some((p) => LEGEND_SET.has(p))) return;
        const base = g.FORMS?.baseOf?.(id) ?? id;
        const sk = g.FORMS?.single?.(id) || `sp:${base}`;
        if (arr.some((p) => (g.FORMS?.baseOf?.(p) ?? p) === base || (g.FORMS?.single?.(p) || `sp:${g.FORMS?.baseOf?.(p) ?? p}`) === sk)) return;
        if ((g.CONFIG.TEAM_APART || []).some(([a, bl]) => (id === a && arr.some((p) => bl.includes(p))) || (bl.includes(id) && arr.includes(a)))) return;
        arr.push(id);
      };
      for (const id of seedList) add(id);
      for (const id of statRanks.nonLegRanked) add(id);
      return arr;
    };
    const leadLeg = tipLegs[0] ?? statRanks.legRanked[0];
    if (leadLeg) {
      pushCand(fillSix([leadLeg, ...tipMegas, ...tipNonMega], true));
      pushCand(fillSix([leadLeg, ...tipNonMega], false));
    }
    pushCand(fillSix([...tipMegas, ...tipNonMega], true));
    pushCand(fillSix([...tipNonMega], false));
    for (const altLeg of statRanks.legRanked.slice(0, 3)) {
      pushCand(fillSix([altLeg, ...tipMegas, ...tipNonMega], true));
      pushCand(fillSix([altLeg, ...tipNonMega], false));
    }
  }
  for (const ids of buildDiverseEliteTeams(spec, statRanks, 22)) {
    if (candidates.length >= 26) break;
    pushCand(ids);
  }

  const initTeam = candidates[0].map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: spec.region }));
  if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] cands=${candidates.length} first=${candidates[0]?.join(',')} time=${spec.time} isBossBefore=${g.MegaRaid?.isBoss?.(spec.foeId)}`);
  await eng.runOnce(
    { mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite, team: initTeam, env: buildZoneEnv(spec) },
    210000 + spec.foeId * 59 + elite * 521,
    false
  );
  if (spec.time != null) g.Game.setClock(spec.time);
  if (zone.mega) g.MegaRaid?.force?.(spec.foeId);
  if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] after runOnce isBoss=${g.MegaRaid?.isBoss?.(spec.foeId)} clock=${g.Game.time?.()} S.elite=${JSON.stringify(g.Game.S.elite?.[spec.zoneId])}`);

  const verified = new Map();
  const evalAndPush = (ids, metas, builds) => {
    const key = signature(ids, builds);
    if (!verified.has(key)) {
      const vr = evalFullFast(zone, spec, elite, ids, metas, builds, FINAL_EVAL_RUNS, 1);
      verified.set(key, finalizeEntry(ids, metas, builds, vr));
    }
    return verified.get(key);
  };

  // 先复验已有合法帕累托前 2 档与首通解作热启动种子（其余候选已在 candidates 中竞争 shortlist，避免前置空耗）
  for (const team of existingTop10.slice(0, 2)) {
    if (!isTeamLegal(g, team.ids, legalPoolSet)) continue;
    if (team.ids.filter((id) => LEGEND_SET.has(id)).length > 1) continue;
    const metas = metasFor(team.ids);
    const builds = team.monBuilds
      ? team.monBuilds.map((build, slot) => ({
          s: !metas[slot].isLegend && Boolean(build.s) && (build.sd || 0) > 0,
          sd: !metas[slot].isLegend && Boolean(build.s) ? (build.sd || 0) : 0,
          t: build.k === undefined ? ([0, 1, 7, MAX_TASTE_IDX][build.t] ?? build.t) : build.t,
          r: build.r
        }))
      : makeLadderBuilds(metas, LEGAL_LADDER[team.tierIdx]);
    evalAndPush(team.ids, metas, builds);
  }
  if (task.fcBuilds?.length === 6) {
    const ids = task.fcBuilds.map((member) => member.id);
    if (isTeamLegal(g, ids, legalPoolSet) && ids.filter((id) => LEGEND_SET.has(id)).length <= 1) {
      const builds = task.fcBuilds.map((member) => ({
        s: false,
        t: [0, 1, 5, 9, 13, MAX_TASTE_IDX][member.t] ?? MAX_TASTE_IDX,
        r: member.r
      }));
      evalAndPush(ids, metasFor(ids), builds);
    }
  }

  // 2. 双梯顶层快筛 + 二分定位（淘汰无解队仅需 1 次最高档检查，定位起通与稳过仅需 2~3 次二分）
  const bsearchLadder = (ids, metas, ladder, loInit, hiInit, runs, minWins) => {
    if (!evalPassFast(zone, spec, elite, ids, metas, makeLadderBuilds(metas, ladder[hiInit]), runs, minWins)) {
      return -1;
    }
    let lo = loInit;
    let hi = hiInit;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (evalPassFast(zone, spec, elite, ids, metas, makeLadderBuilds(metas, ladder[mid]), runs, minWins)) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    return hi;
  };

  const probeCandidate = (ids) => {
    const metas = metasFor(ids);
    const compKey = compKeyOf(ids);
    const isZeroLegend = ids.every((id) => !LEGEND_SET.has(id));

    const nsTop = NO_SHINY_LADDER.length - 1;
    const nsFirst = bsearchLadder(ids, metas, NO_SHINY_LADDER, 0, nsTop, 6, 1);
    const nsSteady = nsFirst !== -1 ? bsearchLadder(ids, metas, NO_SHINY_LADDER, nsFirst, nsTop, 6, 5) : -1;

    let shFirst = -1;
    let shSteady = -1;
    const hasNonLeg = metas.some((m) => !m.isLegend);
    if (hasNonLeg && (nsFirst === -1 || nsSteady === -1 || nsFirst >= 2)) {
      const shTop = LEGAL_LADDER.length - 1;
      const shHi = nsFirst === -1 ? shTop : Math.min(shTop, nsFirst + 1);
      if (shHi >= 2) {
        shFirst = bsearchLadder(ids, metas, LEGAL_LADDER, 2, shHi, 6, 1);
      }
      if (nsSteady === -1) {
        const steadyLo = shFirst !== -1 ? shFirst : 2;
        shSteady = bsearchLadder(ids, metas, LEGAL_LADDER, steadyLo, shTop, 6, 5);
        if (shFirst === -1 && shSteady !== -1) shFirst = bsearchLadder(ids, metas, LEGAL_LADDER, 2, shSteady, 6, 1);
      }
    }

    const bestFirst = nsFirst !== -1 ? nsFirst : shFirst !== -1 ? shFirst + 0.35 : 99;
    return { ids, metas, compKey, isZeroLegend, nsFirst, nsSteady, shFirst, shSteady, bestFirst };
  };

  let probed = candidates.map(probeCandidate).filter((p) => p.nsFirst !== -1 || p.shFirst !== -1);
  if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] probed=${probed.length}/${candidates.length} battles=${DBG_BATTLES} +${Date.now() - tStart}ms`);

  // 若 0 异色可通不足 2 套或总可通不足 6 套，启用实测单挑混编池补充最多 8 套
  const needEmpirical =
    probed.length < 6 ||
    probed.filter((p) => p.nsFirst !== -1).length < 2;

  if (needEmpirical) {
    const empTeams = buildEmpiricalMixTeams(spec, zone, elite, foeTypes);
    let added = 0;
    for (const ids of empTeams) {
      if (added >= 8) break;
      const sig = compKeyOf(ids);
      if (!candSigSet.has(sig)) {
        candSigSet.add(sig);
        const r = probeCandidate(ids);
        if (r.nsFirst !== -1 || r.shFirst !== -1) probed.push(r);
        added++;
      }
    }
    if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] after emp probed=${probed.length} battles=${DBG_BATTLES} +${Date.now() - tStart}ms`);
  }

  // 3. MMR 多样性初选最多 5 套高潜力差异化阵容进入双路径降配（叠加历史/首通阵容自然覆盖 5~8 套）
  const TARGET_SHORTLIST = 5;
  const shortlist = [];
  const shortKeys = new Set();
  const shortFreq = new Map();
  const pushShort = (p) => {
    if (!p || shortKeys.has(p.compKey) || shortlist.length >= TARGET_SHORTLIST) return;
    shortKeys.add(p.compKey);
    shortlist.push(p);
    for (const id of p.ids) shortFreq.set(id, (shortFreq.get(id) || 0) + 1);
  };

  const existingBestKey = existingTop10[0] ? compKeyOf(existingTop10[0].ids) : null;
  const fcKey = task.fcBuilds?.length === 6 ? compKeyOf(task.fcBuilds.map((m) => m.id)) : null;
  if (existingBestKey) pushShort(probed.find((p) => p.compKey === existingBestKey));
  if (fcKey) pushShort(probed.find((p) => p.compKey === fcKey));

  pushShort(
    probed
      .filter((p) => p.nsFirst !== -1)
      .sort((a, b) => a.nsFirst - b.nsFirst || (a.nsSteady === -1 ? 99 : a.nsSteady) - (b.nsSteady === -1 ? 99 : b.nsSteady))[0]
  );
  pushShort(
    probed
      .filter((p) => p.isZeroLegend)
      .sort((a, b) => a.bestFirst - b.bestFirst)[0]
  );
  pushShort(
    probed
      .filter((p) => p.isZeroLegend && p.nsFirst !== -1)
      .sort((a, b) => a.nsFirst - b.nsFirst)[0]
  );
  pushShort(
    probed
      .filter((p) => p.nsSteady !== -1)
      .sort((a, b) => a.nsSteady - b.nsSteady || a.nsFirst - b.nsFirst)[0]
  );
  pushShort(
    probed
      .filter((p) => p.shSteady !== -1)
      .sort((a, b) => a.shSteady - b.shSteady)[0]
  );

  while (shortlist.length < TARGET_SHORTLIST) {
    let bestP = null;
    let bestSc = -Infinity;
    const zlCnt = shortlist.filter((s) => s.isZeroLegend).length;
    const nsCnt = shortlist.filter((s) => s.nsFirst !== -1).length;
    for (const p of probed) {
      if (shortKeys.has(p.compKey)) continue;
      let maxOv = 0;
      for (const s of shortlist) {
        const sSet = new Set(s.ids);
        const ov = p.ids.filter((id) => sSet.has(id)).length;
        if (ov > maxOv) maxOv = ov;
      }
      const avgF = p.ids.reduce((acc, id) => acc + (shortFreq.get(id) || 0), 0) / 6;
      const sc =
        3.0 -
        p.bestFirst * 0.55 +
        (p.nsFirst !== -1 ? (nsCnt < 5 ? 1.1 : 0.45) : 0) +
        (p.nsSteady !== -1 ? 0.85 : p.shSteady !== -1 ? 0.45 : 0) +
        (p.isZeroLegend && zlCnt < 3 ? 0.65 : 0) -
        (maxOv / 6) * 2.4 -
        avgF * 0.4;
      if (sc > bestSc) {
        bestSc = sc;
        bestP = p;
      }
    }
    if (!bestP) break;
    pushShort(bestP);
  }

  // 4. 对入选阵容执行「全队 0 异色」与按需「含闪 / 0 口味」降配 + 100 局固定种子终验
  const bestZeroLegSi = shortlist.findIndex((p) => p.isZeroLegend);
  for (let si = 0; si < shortlist.length; si++) {
    if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] shortlist[${si}/${shortlist.length}] battles=${DBG_BATTLES} +${Date.now() - tStart}ms`);
    const p = shortlist[si];
    const { ids, metas } = p;
    const isPrioritySquad = si === 0 || si === bestZeroLegSi;
    const alreadyHasZeroShiny = [...verified.values()].some(
      (e) => e._wins >= 2 && compKeyOf(e.ids) === p.compKey && e.monBuilds.every((b) => b.s === 0)
    );
    const useFine = si === 0 && !alreadyHasZeroShiny;
    const peelFn = (startB, r, mw) =>
      useFine
        ? peelTeamByCost(zone, spec, elite, ids, metas, startB, r, mw, false)
        : fastPeelTeam(zone, spec, elite, ids, metas, startB, r, mw);
    let bestNsWr = 0;
    let lowEntry = null;

    // 4a. 0 异色路径
    if (p.nsFirst !== -1) {
      if (p.nsFirst === 0) {
        lowEntry = evalAndPush(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[0]));
      } else {
        const startLow = makeLadderBuilds(metas, NO_SHINY_LADDER[p.nsFirst]);
        const peeledLow = peelFn(startLow, useFine ? 10 : 6, 2);
        lowEntry = evalAndPush(ids, metas, peeledLow);
        if (lowEntry._wins < 2) {
          lowEntry = evalAndPush(ids, metas, startLow);
        }
      }
      if (lowEntry._wins >= 2) {
        bestNsWr = Math.max(bestNsWr, lowEntry.winRate);
      }

      if (bestNsWr < 80 && (p.nsSteady !== -1 || isPrioritySquad || si <= 2)) {
        const steadyLi = p.nsSteady !== -1 ? p.nsSteady : NO_SHINY_LADDER.length - 1;
        const steadyStart = makeLadderBuilds(metas, NO_SHINY_LADDER[steadyLi]);
        let highEntry = null;
        if (evalPassFast(zone, spec, elite, ids, metas, steadyStart, 8, 7)) {
          const peeledHigh = fastPeelTeam(zone, spec, elite, ids, metas, steadyStart, 8, 7);
          highEntry = evalAndPush(ids, metas, peeledHigh);
          if (highEntry.winRate < 80) {
            const rawSteady = evalAndPush(ids, metas, steadyStart);
            if (rawSteady.winRate > highEntry.winRate) highEntry = rawSteady;
          }
        } else {
          highEntry = evalAndPush(ids, metas, steadyStart);
        }
        if (highEntry?._wins >= 2) {
          bestNsWr = Math.max(bestNsWr, highEntry.winRate);
        }
      }
    }

    // 4b. 含非传说闪路径（仅当 0 异色无解，或高优/可稳过 80% 时补充）
    if (p.shFirst !== -1) {
      if (p.nsFirst === -1) {
        const shLadderStart = makeLadderBuilds(metas, LEGAL_LADDER[p.shFirst]);
        const peeledShLow = peelFn(shLadderStart, useFine ? 10 : 6, 2);
        const shLowEntry = evalAndPush(ids, metas, peeledShLow);
        if (shLowEntry._wins < 2) evalAndPush(ids, metas, shLadderStart);
      }

      if (bestNsWr < 80 && ((p.shSteady !== -1 && (isPrioritySquad || si <= 2)) || p.nsFirst === -1)) {
        const shSteadyLi = p.shSteady !== -1 ? p.shSteady : LEGAL_LADDER.length - 1;
        const shSteadyStart = makeLadderBuilds(metas, LEGAL_LADDER[shSteadyLi]);
        if (evalPassFast(zone, spec, elite, ids, metas, shSteadyStart, 8, 7)) {
          const peeledShHigh = fastPeelTeam(zone, spec, elite, ids, metas, shSteadyStart, 8, 7);
          const shHigh = evalAndPush(ids, metas, peeledShHigh);
          if (shHigh.winRate < 80) evalAndPush(ids, metas, shSteadyStart);
        } else {
          evalAndPush(ids, metas, shSteadyStart);
        }
      }
    }

    // 4c. 补探「全队 0 口味 + 0 异色」路径（优先覆盖前 2 套主力及 0 传说主力）
    const lowAlreadyZeroTaste = Boolean(lowEntry && lowEntry._wins >= 2 && lowEntry.monBuilds.every((b) => b.t === 0));
    if ((isPrioritySquad || si <= 1) && (!lowAlreadyZeroTaste || lowEntry.winRate < 80)) {
      const ntFirst = lowAlreadyZeroTaste
        ? lowEntry.monBuilds.reduce((mx, b) => Math.max(mx, b.r), 0)
        : bsearchLadder(ids, metas, NO_TASTE_NS_LADDER, 0, NO_TASTE_NS_LADDER.length - 1, 6, 1);
      if (ntFirst !== -1) {
        let ntLow = lowAlreadyZeroTaste ? lowEntry : null;
        if (!ntLow) {
          const ntStartLow = makeLadderBuilds(metas, NO_TASTE_NS_LADDER[ntFirst]);
          const ntPeeledLow = ntFirst === 0 ? ntStartLow : fastPeelTeam(zone, spec, elite, ids, metas, ntStartLow, 6, 2);
          ntLow = evalAndPush(ids, metas, ntPeeledLow);
          if (ntLow._wins < 2) ntLow = evalAndPush(ids, metas, ntStartLow);
        }
        if (ntLow.winRate < 80 && isPrioritySquad) {
          const ntSteady = bsearchLadder(ids, metas, NO_TASTE_NS_LADDER, ntFirst, NO_TASTE_NS_LADDER.length - 1, 6, 5);
          if (ntSteady !== -1) {
            const ntStartHi = makeLadderBuilds(metas, NO_TASTE_NS_LADDER[ntSteady]);
            const ntPeeledHi = fastPeelTeam(zone, spec, elite, ids, metas, ntStartHi, 8, 7);
            const ntHi = evalAndPush(ids, metas, ntPeeledHi);
            if (ntHi.winRate < 80) evalAndPush(ids, metas, ntStartHi);
          }
        }
      }
    }
  }

  if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] before step5 verified=${verified.size} battles=${DBG_BATTLES} +${Date.now() - tStart}ms`);
  // 5. 全局帕累托榜首再深度下探（仅当发现新榜首或榜首含闪可尝试去闪时执行，避免重复下探已收敛的旧榜首）
  const existingTop0Sig = existingTop10[0]?.monBuilds
    ? signature(existingTop10[0].ids, existingTop10[0].monBuilds.map((b) => ({ s: Boolean(b.s), t: b.t, r: b.r })))
    : null;
  const frontier = () => buildParetoTop10([...verified.values()]);
  for (const seed of frontier().slice(0, 1)) {
    if (seed.costScore === 0) continue;
    const seedSig = signature(seed.ids, seed.monBuilds.map((b) => ({ s: Boolean(b.s), t: b.t, r: b.r })));
    if (seedSig === existingTop0Sig) continue;
    const { ids } = seed;
    const metas = metasFor(ids);
    let cur = seed.monBuilds.map(({ s, sd, t, r }, i) => ({ s: !metas[i].isLegend && Boolean(s) && (sd || 0) > 0, sd: sd || 0, t, r }));
    if (cur.some((build) => build.s)) {
      const noShiny = cur.map((build) => ({ ...build, s: false, sd: 0 }));
      if (evalPassFast(zone, spec, elite, ids, metas, noShiny, 14, 2)) {
        cur = noShiny;
        evalAndPush(ids, metas, cur);
      }
    }
    const peeled = peelTeamByCost(zone, spec, elite, ids, metas, cur, 12, 2, false);
    evalAndPush(ids, metas, peeled);
  }

  const paretoList = frontier();
  const best = paretoList[0];
  if (!best) throw new Error(`首通终验无方案：${spec.foeId}/${elite}`);

  // 6. 按无序 6 人集合归组全部 100 局实测配置，精选最多 8 套差异化阵容（每套内含 1~5 档实测配置变体）
  const byComp = new Map();
  for (const entry of verified.values()) {
    if (entry._wins < 2) continue;
    const ck = compKeyOf(entry.ids);
    if (!byComp.has(ck)) byComp.set(ck, []);
    byComp.get(ck).push(entry);
  }
  const allSquads = [];
  for (const [ck, list] of byComp.entries()) {
    const sq = buildSquadFromEntries(ck, list);
    if (sq) allSquads.push(sq);
  }
  const squads = selectDiverseSquads(allSquads, compKeyOf(best.ids), MAX_SQUADS_PER_BUCKET);

  return {
    id: task.id,
    foeId: spec.foeId,
    elite,
    bucket: {
      elite,
      minTierKey: best.tierKey,
      minTierLabel: best.tierLabel,
      minCostSummary: best.costSummary,
      minCostScore: best.costScore,
      bossHp: best.bossHp,
      top10: paretoList,
      squads
    }
  };
}

async function solveNormal(spec, runs = 40) {
  const zone = g.LegendZones.ZONES.find((z) => z.id === spec.zoneId);
  const env = buildZoneEnv(spec);
  const rankings = scoreCandidatesForBoss(spec);
  const { legRanked, nonLegRanked } = rankings;
  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const legalPoolSet = new Set(
    GLOBAL_POOL.filter((id) => id !== spec.foeId && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase)
  );
  const candidates = buildDiverseEliteTeams(spec, rankings, 18);
  const seenSig = new Set(candidates.map(compKeyOf));
  // 普通难度允许不限传说数量，额外补充几套多传说纯面板候选
  const addMultiLeg = (legCount) => {
    const picked = [];
    for (const lid of legRanked) {
      if (picked.length >= legCount) break;
      const pk = g.FORMS?.single?.(lid) || `sp:${lid}`;
      if (g.FORMS?.isMega?.(lid) && picked.some((p) => g.FORMS?.isMega?.(p))) continue;
      if (picked.some((p) => (g.FORMS?.single?.(p) || `sp:${p}`) === pk)) continue;
      if ((g.CONFIG.TEAM_APART || []).some(([a, bl]) => (lid === a && picked.some((p) => bl.includes(p))) || (bl.includes(lid) && picked.includes(a)))) continue;
      picked.push(lid);
    }
    for (const nid of nonLegRanked) {
      if (picked.length >= 6) break;
      const pk = g.FORMS?.single?.(nid) || `sp:${nid}`;
      if (g.FORMS?.isMega?.(nid) && picked.some((p) => g.FORMS?.isMega?.(p))) continue;
      if (picked.some((p) => (g.FORMS?.single?.(p) || `sp:${p}`) === pk)) continue;
      if ((g.CONFIG.TEAM_APART || []).some(([a, bl]) => (nid === a && picked.some((p) => bl.includes(p))) || (bl.includes(nid) && picked.includes(a)))) continue;
      picked.push(nid);
    }
    if (picked.length === 6 && isTeamLegal(g, picked, legalPoolSet)) {
      const sig = compKeyOf(picked);
      if (!seenSig.has(sig)) {
        seenSig.add(sig);
        candidates.push(picked);
      }
    }
  };
  addMultiLeg(6);
  addMultiLeg(4);
  addMultiLeg(2);

  const results = [];
  for (let index = 0; index < candidates.length; index++) {
    const ids = candidates[index];
    const team = ids.map((id) => ({ id, level: 100, rank: 0, shiny: false, reg: spec.region }));
    const request = spec.kind === 'roam'
      ? { mode: 'roam', target: spec.foeId, team, env }
      : { mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite: 0, team, env };
    const baseSeed = 81000 + spec.foeId * 17 + index * 31;
    let wins = 0;
    let turns = 0;
    let knockouts = 0;
    let bossHp = 0;
    for (let trial = 0; trial < runs; trial++) {
      const r = await eng.runOnce(request, baseSeed + trial, false);
      if (r.cleared) wins++;
      turns += r.totalTurns;
      bossHp = r.meter?.bossHp || bossHp;
      knockouts += r.meter?.rows?.filter((row) => row.ko).length ?? r.survivors.filter((mon) => !mon.alive).length;
    }
    const winRate = +(100 * wins / runs).toFixed(1);
    results.push({
      ids,
      namesZh: ids.map((id) => pokedexNameMap.get(id) || eng.getMonName(id)),
      tierKey: 'raw_R0',
      tierLabel: '裸面板 R0',
      winRate,
      avgAlive: +(6 - knockouts / runs).toFixed(2),
      avgKo: +(knockouts / runs).toFixed(2),
      avgTurns: +(turns / runs).toFixed(1),
      bossHp,
      isZeroLegend: ids.every((id) => !LEGEND_SET.has(id)),
      costScore: 0,
      costSummary: ids.some((id) => g.FORMS?.isMega?.(id)) ? '1 Mega · 全员裸面板 R0' : '全员裸面板 R0',
      monBuilds: ids.map(() => ({ s: 0, t: 0, k: -1, pct: 0, r: 0, lbl: '裸R0' }))
    });
  }
  results.sort((a, b) => b.winRate - a.winRate || a.avgKo - b.avgKo || a.avgTurns - b.avgTurns);
  const top10 = results.slice(0, 10).map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  return { foeId: spec.foeId, maxDrift: 0, bossHp: top10[0]?.bossHp || (zone ? g.Game.maxHp(g.Game.makeMon(spec.foeId, 100)) : 0), top10 };
}

export { handleSolveAndPruneBucket };

if (parentPort) {
  parentPort.on('message', async (task) => {
    try {
      const result = task.kind === 'verify-normal'
        ? await verifyNormal(eng, task, buildZoneEnv(task.spec))
        : task.kind === 'solve-normal'
          ? await solveNormal(task.spec, task.runs || 40)
          : await handleSolveAndPruneBucket(task);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } catch (err) {
      parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
    }
  });
}
