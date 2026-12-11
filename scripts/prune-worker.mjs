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
import { hasUniqueTeamSpecies, isTeamLegal } from '../../sim/core/pools.mjs';
import { FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, tasteSteps } from './elite-frontier.mjs';
import { verifyNormal } from './elite-worker.mjs';
import {
  AXIS_DEFS,
  AXIS_LABEL_BY_CODE,
  GUARANTEED_MEGA_IDS,
  LEGEND_MEGA_IDS,
  R5_MILESTONE_MEGA_IDS,
  actualGemUnitOf,
  axisCodeOf,
  baseRarityTierOf,
  evalTeamCostV2,
  formatTeamCostSummaryV2,
  jointPeelBuilds,
  megaStoneCost,
  rankCost,
  select8AxisVariants
} from './elite-cost-model.mjs';
import {
  MAX_SHINY_DEX_STEP,
  buildShinyDexReqs,
  createShinyDexApplier,
  normalizeBuildsShiny,
  shinyDexRegionOf,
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

// 兼容仅记录 tierIdx 的历史配置。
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
  const actualGemCost = actualGemUnitOf(g, id);
  const baseRarityTier = baseRarityTierOf(g, id);
  const sreg = shinyDexRegionOf(g, id);
  return { id, isLegend, isMega, mainOff, dump, flavorZh, actualGemCost, gemCost: actualGemCost, baseRarityTier, sreg };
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

let battleCount = 0;
function runFastSingleBattle(zone, foeId, elite, teamLen) {
  battleCount++;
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

function evalFastPrefix(zone, spec, elite, ids, metas, builds, runs, minWins = null) {
  const key = signature(ids, builds);
  let prefix = probeCache.get(key);
  if (!prefix) {
    prefix = [0];
    probeCache.set(key, prefix);
  }
  let trial = Math.min(runs, prefix.length - 1);
  const maxLosses = runs - minWins;
  const decided = () => minWins !== null && (prefix[trial] >= minWins || trial - prefix[trial] > maxLosses);
  if (trial === runs || decided()) return prefix[trial];
  applyTeamToState(ids, metas, builds, spec.region, zone.id);
  while (trial < runs) {
    eng.setSeed(trialSeed(spec.foeId, elite, 0, trial));
    const { cleared } = runFastSingleBattle(zone, spec.foeId, elite, ids.length);
    const wins = prefix[trial] + Number(cleared);
    prefix.push(wins);
    trial++;
    if (decided()) break;
  }
  return prefix[trial];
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

function isRngMega(id) {
  return g.FORMS.isMega(id) && !GUARANTEED_MEGA_IDS.has(id) && !LEGEND_MEGA_IDS.has(id);
}

function canAddEliteMember(ids, id) {
  if (LEGEND_SET.has(id) && ids.some((p) => LEGEND_SET.has(p))) return false;
  if (!hasUniqueTeamSpecies(g, [...ids, id])) return false;
  return !(g.CONFIG.TEAM_APART || []).some(([a, blocked]) =>
    (id === a && ids.some((p) => blocked.includes(p))) || (blocked.includes(id) && ids.includes(a))
  );
}

function investmentWeight(meta, r) {
  return Math.pow(1 + (rankCost(meta, r) + megaStoneCost(meta, false)) / 6000, 0.2);
}

function scoreCandidatesForBoss(spec, elite = 0) {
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
    const rank = elite && R5_MILESTONE_MEGA_IDS.has(id) ? elite : 2;
    const mon = G.makeMon(id, 100, { shiny: !isLeg });
    mon.rank = elite ? rank : 0;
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
    const power = myDps * Math.pow(Math.max(0.1, surv), 0.72) * (st.spe >= fst.spe ? 1.08 : 1.0);
    return elite ? power / investmentWeight(getMonMetaForBoss(id, foeDex.types), rank) : power;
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

function buildDiverseEliteTeams(spec, rankings, maxTeams = 22) {
  const { legRanked, nonLegRanked } = rankings;
  const selfBase = g.FORMS.baseOf(spec.foeId);
  const legalPoolSet = new Set(GLOBAL_POOL.filter((id) => g.FORMS.baseOf(id) !== selfBase));
  const nonMega = nonLegRanked.filter((id) => !g.FORMS.isMega(id));
  const noRng = nonLegRanked.filter((id) => !isRngMega(id));
  const regularLegends = legRanked.filter((id) => !LEGEND_MEGA_IDS.has(id));
  const seen = new Set();
  const teams = [];

  const addTeam = (leads, pool, skip = null, maxSameType = 6) => {
    if (teams.length >= maxTeams) return;
    const ids = [];
    const typeCount = new Map();
    for (const id of [...leads, ...pool]) {
      if (ids.length === 6) break;
      const type = g.Game.DEX[id].types[0];
      const count = typeCount.get(type) || 0;
      if (id === skip || count >= maxSameType || !canAddEliteMember(ids, id)) continue;
      ids.push(id);
      typeCount.set(type, count + 1);
    }
    if (ids.length !== 6 || !isTeamLegal(g, ids, legalPoolSet)) return;
    const key = compKeyOf(ids);
    if (!seen.has(key)) {
      seen.add(key);
      teams.push(ids);
    }
  };

  const legend = regularLegends[0];
  const bestLegendMega = legRanked.find((id) => LEGEND_MEGA_IDS.has(id));
  for (const leads of [[], ...(legend ? [[legend]] : [])]) {
    addTeam(leads, nonLegRanked);
    addTeam(leads, nonMega);
    addTeam(leads, noRng);
    for (const mega of new Set([
      nonLegRanked.find((id) => g.FORMS.isMega(id)),
      noRng.find((id) => GUARANTEED_MEGA_IDS.has(id)),
      noRng.find((id) => R5_MILESTONE_MEGA_IDS.has(id))
    ])) {
      if (mega) addTeam([...leads, mega], nonMega);
    }
  }
  if (bestLegendMega) addTeam([bestLegendMega], nonMega);
  for (const id of regularLegends.slice(1, 6)) {
    addTeam([id], nonLegRanked);
    addTeam([id], nonMega);
  }
  for (const skip of nonMega.slice(0, 4)) {
    addTeam([], nonLegRanked, skip);
    if (legend) addTeam([legend], nonLegRanked, skip);
  }
  addTeam([], nonLegRanked, null, 2);
  if (legend) addTeam([legend], nonLegRanked, null, 2);

  return teams;
}

function scoreCandidatesEmpirical(zone, spec, elite, foeTypes, statRankings) {
  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const fullAxis = AXIS_DEFS.find((axis) => axis.code === '111');
  const tipIds = (zone?.tips || []).filter((id) => GLOBAL_POOL.includes(id) && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase);
  const tipLegs = tipIds.filter((id) => LEGEND_SET.has(id));
  const tipNonLegs = tipIds.filter((id) => !LEGEND_SET.has(id));
  const legSubset = [...new Set([...tipLegs, ...statRankings.legRanked.slice(0, 16)])];
  const poisonGhost = statRankings.nonLegRanked
    .filter((id) => {
      const ts = g.Game.DEX[id]?.types || [];
      return ts.includes('poison') || ts.includes('ghost');
    })
    .slice(0, 18);
  const nonLegSubset = [...new Set([...tipNonLegs, ...statRankings.nonLegRanked.slice(0, 48), ...poisonGhost])];

  const evalSolo = (id) => {
    if (id === spec.foeId || (g.FORMS?.baseOf?.(id) ?? id) === selfBase) return -1;
    const meta = getMonMetaForBoss(id, foeTypes);
    const build = makeAxisBuilds([meta], fullAxis, 5, elite)[0];
    let dmg = 0;
    const runs = 2;
    for (let i = 0; i < runs; i++) {
      applyTeamToState([id], [meta], [build], spec.region, zone.id);
      eng.setSeed(trialSeed(spec.foeId, elite, 2, i));
      const r = runFastSingleBattle(zone, spec.foeId, elite, 1);
      dmg += r.cleared ? Math.max(r.bossHp || 50000, r.totalDmg) : r.totalDmg;
    }
    return dmg / runs / investmentWeight(meta, R5_MILESTONE_MEGA_IDS.has(id) ? elite : 2);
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

function buildEmpiricalMixTeams(spec, zone, elite, foeTypes, statRankings) {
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
      if (canAddEliteMember(picked, nid)) {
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
    if (canAddEliteMember(nonPoisonCap, nid)) nonPoisonCap.push(nid);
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
        if (canAddEliteMember(mix, nid)) mix.push(nid);
      }
      pushExtra(mix);
    }
    if (empGhosts.length >= 2) {
      for (const tail of [empNonGhosts.slice(0, 4), []]) {
        const gMix = [lid];
        for (const nid of [...empGhosts.slice(0, 3), ...tail, ...topStatNon]) {
          if (gMix.length >= 6) break;
          if (canAddEliteMember(gMix, nid)) gMix.push(nid);
        }
        pushExtra(gMix);
      }
    }
  }
  return empTeams;
}

function makeAxisBuilds(metas, axis, r, elite) {
  const { allowRank, allowShiny, allowTaste } = axis;
  return metas.map((meta) => {
    const s = allowShiny && !meta.isLegend;
    return {
      s,
      sd: s ? MAX_SHINY_DEX_STEP : 0,
      t: allowTaste ? MAX_TASTE_IDX : 0,
      r: allowRank ? (R5_MILESTONE_MEGA_IDS.has(meta.id) ? elite : r) : 0
    };
  });
}

function finalizeEntry(ids, metas, rawBuilds, vr) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  const costScore = evalTeamCostV2(metas, builds);
  const costSummary = formatTeamCostSummaryV2(metas, builds);
  const tierMeta = deriveTierMeta(builds);
  const monBuilds = toMonBuildRecords(metas, builds, TASTE_STEPS);
  const axisCode = axisCodeOf(builds);
  const legendCount = metas.filter((m) => m.isLegend).length;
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
    legendCount,
    isZeroLegend: legendCount === 0,
    axisCode,
    axisLabel: AXIS_LABEL_BY_CODE[axisCode],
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
    axisCode: entry.axisCode,
    axisLabel: entry.axisLabel,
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

  const merged = select8AxisVariants(chosenOrderEntries, MAX_VARIANTS_PER_SQUAD);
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
    legendCount: sample.legendCount,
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

const SQUAD_CATEGORIES = ['all', 'zeroShiny', 'zeroLegend', 'steady80', 'zeroTaste', 'zeroRank', 'noLegendMega', 'noRngMega'];

function matchesCategory(category, ids, variant) {
  switch (category) {
    case 'zeroShiny': return variant.isZeroShiny;
    case 'zeroLegend': return ids.every((id) => !LEGEND_SET.has(id));
    case 'steady80': return variant.winRate >= 80;
    case 'zeroTaste': return variant.isZeroTaste;
    case 'zeroRank': return variant.isZeroRank;
    case 'noLegendMega': return ids.every((id) => !LEGEND_MEGA_IDS.has(id));
    case 'noRngMega': return ids.every((id) => !isRngMega(id));
    default: return true;
  }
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

  addSquad(allSquads.find((s) => s.compKey === bestCompKey));
  for (const category of SQUAD_CATEGORIES) {
    let bestSquad;
    let bestCost = Infinity;
    for (const squad of allSquads) {
      const cost = squad.variants.find((v) => matchesCategory(category, squad.ids, v))?.costScore ?? Infinity;
      if (cost < bestCost || (cost === bestCost && bestSquad && squad.maxWinRate > bestSquad.maxWinRate)) {
        bestCost = cost;
        bestSquad = squad;
      }
    }
    addSquad(bestSquad);
  }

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
  battleCount = 0;
  probeCache.clear();
  const zone = g.LegendZones.get?.(spec.zoneId) || g.LegendZones.ZONES.find((z) => z.id === spec.zoneId);
  if (!zone) throw new Error(`未找到精英区域 zoneId=${spec.zoneId}`);
  const foeTypes = g.Game.DEX[spec.foeId]?.types || [];
  const metasFor = (ids) => ids.map((id) => getMonMetaForBoss(id, foeTypes));

  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const legalPoolSet = new Set(
    GLOBAL_POOL.filter((id) => id !== spec.foeId && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase)
  );

  // 优先探测新阵容与官方 tips，并保留历史最低成本和首通阵容。
  const candidates = [];
  const candidateLimit = 22;
  const candSigSet = new Set();
  const pushCand = (ids) => {
    if (candidates.length >= candidateLimit || !ids || ids.length !== 6) return;
    if (!isTeamLegal(g, ids, legalPoolSet)) return;
    if (ids.filter((id) => LEGEND_SET.has(id)).length > 1) return;
    const sig = compKeyOf(ids);
    if (!candSigSet.has(sig)) {
      candSigSet.add(sig);
      candidates.push(ids);
    }
  };
  const statRanks = scoreCandidatesForBoss(spec, elite);
  const diverseTeams = buildDiverseEliteTeams(spec, statRanks);
  for (const ids of diverseTeams.slice(0, 12)) pushCand(ids);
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
        if (!canAddEliteMember(arr, id)) return;
        arr.push(id);
      };
      for (const id of seedList) add(id);
      for (const id of statRanks.nonLegRanked) add(id);
      return arr;
    };
    const tipLimit = candidates.length + 4;
    for (const lead of [undefined, ...new Set([...tipLegs, ...statRanks.legRanked.slice(0, 3)])]) {
      const leads = lead === undefined ? [] : [lead];
      for (const allowMega of [true, false]) {
        if (candidates.length >= tipLimit) break;
        pushCand(fillSix([...leads, ...(allowMega ? tipMegas : []), ...tipNonMega], allowMega));
      }
      if (candidates.length >= tipLimit) break;
    }
  }
  for (const t of existingTop10.slice(0, 4)) pushCand(t.ids);
  if (task.fcBuilds?.length === 6) pushCand(task.fcBuilds.map((m) => m.id));
  for (const ids of diverseTeams.slice(12)) {
    pushCand(ids);
  }

  const initTeam = candidates[0].map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: spec.region }));
  if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] cands=${candidates.length} first=${candidates[0]?.join(',')} time=${spec.time} isBossBefore=${g.MegaRaid?.isBoss?.(spec.foeId)}`);
  // Initialize the save and encounter state. Scored battles use the fast path below.
  await eng.runOnce(
    { mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite, team: initTeam, env: { ...buildZoneEnv(spec), maxSteps: 1 } },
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

  // 复验历史最低成本档和首通解，其余历史阵容参与候选筛选。
  for (const team of existingTop10.slice(0, 1)) {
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
      : metas.map((m) => {
          const { s, t, r } = LEGAL_LADDER[team.tierIdx];
          return { s: s && !m.isLegend, sd: s && !m.isLegend ? MAX_SHINY_DEX_STEP : 0, t, r };
        });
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

  const probeAxes = AXIS_DEFS.filter((axis) => !axis.allowShiny || axis.code === '111');
  const probeCandidate = (ids) => {
    const metas = metasFor(ids);
    const probe = (builds, runs, wins) => evalFastPrefix(zone, spec, elite, ids, metas, builds, runs, wins);
    const passes = (builds, runs, wins) => probe(builds, runs, wins) >= wins;
    const seeds = (axis, ranks = [1, elite, 5]) => [...new Set(axis.allowRank ? ranks : [0])]
      .map((r) => makeAxisBuilds(metas, axis, r, elite))
      .map((builds) => ({ builds, cost: evalTeamCostV2(metas, builds) }))
      .sort((a, b) => a.cost - b.cost);

    const costs = Object.fromEntries(SQUAD_CATEGORIES.map((category) => [category, Infinity]));
    for (const axis of probeAxes) {
      for (const { builds, cost } of seeds(axis, [elite, 5])) {
        if (cost >= costs.steady80 && (axis.allowShiny || costs.zeroShiny < Infinity)
          && (axis.allowTaste || costs.zeroTaste < Infinity) && (axis.allowRank || costs.zeroRank < Infinity)) break;
        if (!passes(builds, 2, 1)) continue;
        const winRate = cost < costs.steady80 && passes(builds, 5, 4) ? 80 : 0;
        const variant = { isZeroShiny: !axis.allowShiny, isZeroTaste: !axis.allowTaste, isZeroRank: !axis.allowRank, winRate };
        for (const category of SQUAD_CATEGORIES) {
          if (cost < costs[category] && matchesCategory(category, ids, variant)) costs[category] = cost;
        }
        if (winRate >= 80 || cost >= costs.steady80) break;
      }
    }
    return { ids, metas, compKey: compKeyOf(ids), costs, probe, passes, seeds };
  };

  const probed = candidates.map(probeCandidate).filter((p) => p.costs.all < Infinity);
  if (probed.length < 5 || probed.filter((p) => p.costs.zeroShiny < Infinity).length < 2) {
    const empTeams = buildEmpiricalMixTeams(spec, zone, elite, foeTypes, statRanks);
    let added = 0;
    for (const ids of empTeams) {
      if (added >= 8) break;
      const key = compKeyOf(ids);
      if (candSigSet.has(key)) continue;
      candSigSet.add(key);
      const candidate = probeCandidate(ids);
      if (candidate.costs.all < Infinity) probed.push(candidate);
      added++;
    }
  }

  const shortlist = new Set();
  for (const category of SQUAD_CATEGORIES) {
    const best = probed.filter((p) => p.costs[category] < Infinity)
      .sort((a, b) => a.costs[category] - b.costs[category] || a.costs.steady80 - b.costs.steady80)[0];
    if (best) shortlist.add(best);
  }
  const target = Math.min(MAX_SQUADS_PER_BUCKET, Math.max(shortlist.size, 6));
  const byCost = probed.sort((a, b) => a.costs.all - b.costs.all);
  for (const { ids } of [...existingTop10.slice(0, 1), { ids: task.fcBuilds?.map((m) => m.id) }]) {
    if (shortlist.size >= target || !ids) continue;
    const candidate = probed.find((p) => p.compKey === compKeyOf(ids));
    if (candidate) shortlist.add(candidate);
  }
  while (shortlist.size < target && shortlist.size < probed.length) {
    const overlap = (p) => Math.max(...[...shortlist].map((s) => p.ids.filter((id) => s.ids.includes(id)).length));
    const scores = byCost.map((p, idx) => ({ p, score: idx / byCost.length + overlap(p) / 6 }));
    const next = scores.filter(({ p }) => !shortlist.has(p)).sort((a, b) => a.score - b.score)[0];
    shortlist.add(next.p);
  }
  if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] shortlist=${shortlist.size}/${probed.length} battles=${battleCount} +${Date.now() - tStart}ms`);

  // Short simulations guide the search. Only filter minima and diverse finalists
  // advance to the independent 100-trial seed window.
  const isSteady = (passes, builds) => passes(builds, 6, 5) && passes(builds, 12, 10);
  const finalists = new Map();
  for (const { ids, metas, probe, passes, seeds, compKey } of shortlist) {
    const queue = (builds, peeled) => {
      const key = signature(ids, builds);
      const existing = finalists.get(key);
      if (existing) {
        existing.peeled ||= peeled;
        return;
      }
      const code = axisCodeOf(builds);
      const steady = isSteady(passes, builds);
      const wins = probe(builds, 6);
      finalists.set(key, {
        ids, metas, builds, compKey, code, peeled,
        cost: evalTeamCostV2(metas, builds),
        isZeroRank: code[0] === '0',
        isZeroTaste: code[1] === '0',
        isZeroShiny: code[2] === '0',
        winRate: steady ? wins / 6 * 100 : Math.min(79, wins / 6 * 100)
      });
    };
    for (const axis of AXIS_DEFS) {
      const axisSeeds = seeds(axis);
      const peel = (start, runs, wins) => jointPeelBuilds(metas, start, (builds) => passes(builds, runs, wins), {
        ...axis,
        eliteCap: elite,
        maxSteps: 18,
        maxMovesPerStep: 12
      });

      const first = axisSeeds.find(({ builds }) => passes(builds, 4, 1));
      if (first) {
        queue(peel(first.builds, 4, 1), true);
        queue(first.builds, false);
      }
      const steady = axisSeeds.find(({ builds }) => isSteady(passes, builds));
      if (steady) {
        queue(peel(steady.builds, 6, 5), true);
        queue(steady.builds, false);
      }
    }
  }

  const ranked = [...finalists.values()].sort((a, b) => a.cost - b.cost || b.winRate - a.winRate);
  const maxFinalEvaluations = 28;
  const release = new Set();
  for (const category of SQUAD_CATEGORIES) {
    const match = ranked.find((v) => matchesCategory(category, v.ids, v));
    if (match) release.add(match);
  }
  const perSquad = [...shortlist].map(({ compKey, ids }) => {
    const builds = ranked.filter((v) => v.compKey === compKey);
    const peeled = builds.filter((v) => v.peeled);
    const picks = new Set(builds.filter((v) => release.has(v)));
    for (const category of ['all', 'steady80', 'zeroShiny', 'zeroTaste', 'zeroRank']) {
      const match = peeled.find((v) => matchesCategory(category, ids, v))
        ?? builds.find((v) => matchesCategory(category, ids, v));
      if (match) picks.add(match);
    }
    // Compare the discovery estimates within each axis, then prefer unused axes.
    const orthogonal = select8AxisVariants(peeled.map((v) => ({
      ...v, axisCode: v.code, costScore: v.cost, monBuilds: v.builds, avgKo: 0,
      finalist: v
    })), MAX_VARIANTS_PER_SQUAD);
    const axes = new Set([...picks].map((v) => v.code));
    for (const { finalist } of orthogonal) {
      if (axes.has(finalist.code)) continue;
      picks.add(finalist);
      axes.add(finalist.code);
    }
    for (const { finalist } of orthogonal) picks.add(finalist);
    return [...picks].slice(0, 5);
  });
  // Round-robin keeps the shortlist represented when category winners overlap.
  for (let slot = 0; slot < 5; slot++) {
    for (const picks of perSquad) {
      if (verified.size + release.size >= maxFinalEvaluations - 2) break;
      if (picks[slot]) release.add(picks[slot]);
    }
  }
  for (const { ids, metas, builds } of release) evalAndPush(ids, metas, builds);

  // A borderline finalist may miss the independent threshold. Try the next
  // screened build for a missing category when the final budget allows.
  const hasCategory = (category) => [...verified.values()].some((entry) =>
    entry._wins >= 2 && matchesCategory(category, entry.ids, {
      isZeroRank: entry.axisCode[0] === '0',
      isZeroTaste: entry.axisCode[1] === '0',
      isZeroShiny: entry.axisCode[2] === '0',
      winRate: entry.winRate
    })
  );
  for (const category of ['steady80', ...SQUAD_CATEGORIES.filter((key) => key !== 'steady80')]) {
    if (verified.size >= maxFinalEvaluations) break;
    if (hasCategory(category)) continue;
    const next = ranked.find((v) => matchesCategory(category, v.ids, v) && !verified.has(signature(v.ids, v.builds)));
    if (next) evalAndPush(next.ids, next.metas, next.builds);
  }
  if (verified.size < maxFinalEvaluations && !hasCategory('steady80')) {
    const next = ranked.find((v) => v.winRate >= 80 && !verified.has(signature(v.ids, v.builds)));
    if (next) evalAndPush(next.ids, next.metas, next.builds);
  }
  if (DBG) console.log('[DBG]', spec.foeId, elite, 'verified', verified.size, 'battles', battleCount, 'ms', Date.now() - tStart);

  if (![...verified.values()].some((entry) => entry._wins >= 2)) {
    // A small discovery sample can miss rare clears. Recheck a few full-strength teams.
    const fullAxis = AXIS_DEFS.find((axis) => axis.code === '111');
    for (const ids of new Set([...diverseTeams.slice(0, 5), ...candidates.slice(0, 3)])) {
      if (verified.size >= maxFinalEvaluations) break;
      const metas = metasFor(ids);
      const result = evalAndPush(ids, metas, makeAxisBuilds(metas, fullAxis, 5, elite));
      if (result._wins >= 2) break;
    }
  }

  const paretoList = buildParetoTop10([...verified.values()]);
  const best = paretoList[0];
  if (!best) throw new Error(`首通终验无方案：${spec.foeId}/${elite}`);

  // 按无序阵容归组终验结果，再按实际轴码筛选变体。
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
