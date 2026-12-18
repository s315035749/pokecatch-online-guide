/**
 * 神兽挑战「一次性首通最低配置 + 胜率递增帕累托梯度 + 17档口味细分」一体化高速求解 Worker
 *
 * 采用 cache/app.js 战斗规则和图鉴推荐口味（pokedex-full.json）：
 * 1. 攻略不要求玩家持有异色传说或幻兽；这不限制捉闪目标的颜色；
 * 2. 每只宝可梦固定采用图鉴推荐口味（辣=物攻嫌弃特攻 / 涩=特攻嫌弃物攻），精确覆盖 0..17 档（裸 0% / 天然 +10% 起步喂 0~16 颗至 +20%）；
 * 3. 从已知首通配置或阶梯摸底结果按成本降配，复验完整梯度。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createEngine, prepareRoamTrial, prepareZoneTrial, zoneStepOutcome } from '../../sim/core/engine.mjs';
import { challengePool } from '../../sim/core/pools.mjs';
import { eliteFinalSeed, selectionScore } from './elite-core-preference.mjs';
import { canUseLegendLineup, colorAssignments, distinctBases, familyOverlap, getChallengeLegendPool, rankDiverseSquads } from './legend-lineup-rules.mjs';
import { FINAL_EVAL_RUNS, MAX_SQUADS_PER_BUCKET, MAX_VARIANTS_PER_SQUAD, NORMAL_MIN_WIN_RATE, SQUAD_QUOTA, selectRecommendationPoints, tasteSteps } from './elite-frontier.mjs';
import { QUOTA_KEYS, matchesQuota, quotaGroups, searchQuotaKeys } from '../shared/challenge-quotas.mjs';
import { compareRecommendation, variantLineup, WIN_RATE_TARGETS } from '../shared/challenge-recommendations.mjs';
import {
  AXIS_DEFS,
  AXIS_LABEL_BY_CODE,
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

// 六区攻略通池，保留可替代的独立战斗形态，同面板花色不能叠加。
const GLOBAL_POOL = challengePool(g);
const LEGEND_SET = new Set(GLOBAL_POOL.filter(id => g.Game.isLegend(id)));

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
  S.eventTeams ??= {};
  S.eventTeams[`zone:${zoneId}`] = [...S.team];
}

let battleCount = 0;
function isCaptureRaid(zone, elite, spec) {
  return !!zone.mega && elite === 1 && !spec.chroma && spec.mcap === true && spec.foeId === zone.id;
}

function runFastSingleBattle(zone, spec, elite, teamLen, seed) {
  const { foeId, chroma = 0, mcap } = spec;
  battleCount++;
  // A failed raid capture still emits victory, but not eliteWin.
  const singleAttempt = Boolean(chroma) || !elite || isCaptureRaid(zone, elite, spec);
  const G = g.Game;
  const Adv = g.Adventure;
  const roam = zone.roam && !elite && !chroma;
  if (roam) prepareRoamTrial(g, foeId, g.CONFIG.ROAMING.WEATHER[foeId] ?? 'clear');
  else prepareZoneTrial(g, zone, foeId, { elite, chroma, mcap });
  eng.setSeed(seed);
  const adv = Adv.state;
  if (G.activeTeam().length !== teamLen) throw new Error(`Invalid active lineup for #${foeId}: ${G.activeTeam().length}/${teamLen}`);

  let cleared = false;
  let totalTurns = 0;
  let lastMeter = null;

  let steps = 0;
  for (; steps < 6000;) {
    steps++;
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

    for (const ev of evs) {
      if (ev.type === 'meter') lastMeter = ev;
    }
    const outcome = zoneStepOutcome(evs, singleAttempt);
    if (outcome) cleared = outcome.cleared;
    if (outcome || (!roam && !adv.zone)) break;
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

  return { cleared, steps, totalTurns, ko, bossHp, totalDmg };
}

// The raid route owns a separate offline session earned through normal encounters.
function measureTrial(zone, spec, elite, ids, metas, builds, seed) {
  if (spec.raidTrial) {
    battleCount++;
    return spec.raidTrial(ids, metas, builds, seed);
  }
  applyTeamToState(ids, metas, builds, spec.region, zone.id);
  return runFastSingleBattle(zone, spec, elite, ids.length, seed);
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
  while (trial < runs) {
    const seed = trialSeed(spec.foeId, spec.chroma ? 6 + spec.chroma : elite, 0, trial);
    const { cleared } = measureTrial(zone, spec, elite, ids, metas, builds, seed);
    const wins = prefix[trial] + Number(cleared);
    prefix.push(wins);
    trial++;
    if (decided()) break;
  }
  return prefix[trial];
}

function evalFullFast(zone, spec, elite, ids, metas, builds, runs, phase = 0) {
  let wins = 0;
  let totalSteps = 0;
  let totalTurns = 0;
  let totalKo = 0;
  let bossHp = 0;
  for (let i = 0; i < runs; i++) {
    // Both capture searches measure identical builds on the same stage-specific trials.
    const seed = spec.preferredCore && elite > 0 && !spec.chroma && phase === 1
      ? eliteFinalSeed(spec.foeId, elite, i)
      : trialSeed(spec.foeId, spec.chroma ? 6 + spec.chroma : elite, phase, i);
    const r = measureTrial(zone, spec, elite, ids, metas, builds, seed);
    if (r.cleared) wins++;
    totalSteps += r.steps;
    totalTurns += r.totalTurns;
    totalKo += r.ko;
    if (r.bossHp) bossHp = r.bossHp;
  }
  return {
    wins,
    runs,
    avgSteps: totalSteps / runs,
    winRate: +(wins / runs * 100).toFixed(1),
    avgKo: +(totalKo / runs).toFixed(2),
    avgTurns: +(totalTurns / runs).toFixed(1),
    bossHp
  };
}

const AXIS_BY_CODE = Object.fromEntries(AXIS_DEFS.map(axis => [axis.code, axis]));
const QUOTA_AXES = {
  zeroShiny: '110', zeroRank: '011', zeroTaste: '101',
  zeroShinyRank: '010', zeroShinyTaste: '100', zeroRankTaste: '001'
};
const PAIR_SOURCES = {
  zeroShinyRank: ['zeroShiny', 'zeroRank'],
  zeroShinyTaste: ['zeroShiny', 'zeroTaste'],
  zeroRankTaste: ['zeroRank', 'zeroTaste']
};

function canAddEliteMember(ids, id) {
  return canUseLegendLineup(g, [...ids, id]);
}

function investmentWeight(meta, r, shiny = false) {
  return Math.pow(1 + (rankCost(meta, r) + megaStoneCost(meta, shiny)) / 6000, 0.2);
}

export function scoreCandidatesForBoss(spec, elite, axes) {
  const G = g.Game;
  const env = buildZoneEnv(spec);
  G.setClock(env.time);
  g.DAYTIME.force(env.daytime ?? null);
  G.S.adv = null;
  const foe = G.makeMon(spec.foeId, 100, { shiny: Boolean(spec.chroma) });
  foe.foe = true;
  foe.rank = elite;
  const fst = G.statsOf(foe);
  const burst = g.LegendZones.get(spec.zoneId).burst;
  const weather = new Map();
  // Match the game's per-target move choice, including signature and multi-hit overrides.
  const damage = (mon, st, defender, dst, onlyMove) => {
    const types = G.DEX[mon.id].types;
    const targets = G.DEX[defender.id].types;
    let best = 0;
    for (const [level, key] of onlyMove ? [[0, onlyMove]] : G.learnOf(mon)) {
      if (level > mon.level || g.CONFIG.MOVE_BLACKLIST.includes(key)) continue;
      const move = g.MOVES[key];
      const power = move && G.movePower(key, mon);
      if (!power) continue;
      const { type, cat } = move;
      if (!weather.has(type)) weather.set(type, g.WEATHER.damageMult(env, type));
      const eff = targets.reduce((v, t) => v * (g.TYPE_CHART[type]?.[t] ?? 1), 1);
      const mult = Math.max(g.CONFIG.TYPE_EFF_MIN, Math.min(g.CONFIG.TYPE_EFF_MAX, eff));
      const ratio = cat === 'phys' ? st.atk / dst.def : st.spa / dst.spd;
      const raw = (2 * G.lvl(mon) / 5 + 2) * power * ratio / 50 + 2;
      best = Math.max(best, raw * G.moveAcc(key, mon) / 100 * (types.includes(type) ? 1.5 : 1) * weather.get(type) * mult);
    }
    return best;
  };
  const metas = [...spec.legalPool].map(id => getMonMetaForBoss(id, G.DEX[foe.id].types));
  const rankLane = axis => {
    const builds = makeAxisBuilds(metas, axis, 5, elite);
    applyShinyDex(metas, builds);
    const ranked = metas.map((meta, i) => {
      const build = builds[i];
      const mon = G.makeMon(meta.id, 100, { shiny: build.s });
      mon.rank = build.r;
      if (build.t) mon.taste = makeTasteObj(meta, build.t);
      G.S.mons = [mon];
      const st = G.statsOf(mon);
      const out = damage(mon, st, foe, fst);
      const incoming = damage(foe, fst, mon, st);
      const spike = burst ? damage(foe, fst, mon, st, burst) : 0;
      const surv = st.hp / Math.max(1, incoming, incoming * 0.7 + spike * 0.45);
      const power = out * surv ** 0.72 * (st.spe >= fst.spe ? 1.08 : 1);
      const score = elite ? power / investmentWeight(meta, build.r, build.s) : power;
      return { ...meta, score: selectionScore(score, meta.id, spec.preferredCore) };
    }).sort((a, b) => b.score - a.score);
    return {
      legRanked: ranked.filter(m => m.isLegend).map(m => m.id),
      nonLegRanked: ranked.filter(m => !m.isLegend).map(m => m.id)
    };
  };
  return Object.fromEntries(axes.map(axis => [axis.code, rankLane(axis)]));
}

export function buildDiverseEliteTeams(spec, rankings, maxTeams = 36) {
  const { legRanked, nonLegRanked } = rankings;
  const legalPoolSet = spec.legalPool;
  const seen = new Set();
  const teams = [];

  const addTeam = (leads, pool, skip = null, maxSameType = 6, distinct = false) => {
    if (teams.length >= maxTeams) return;
    const ids = [];
    const typeCount = new Map();
    for (const id of [...leads, ...pool]) {
      if (ids.length === 6) break;
      if (distinct && !distinctBases(g, [...ids, id])) continue;
      const type = g.Game.DEX[id].types[0];
      const count = typeCount.get(type) || 0;
      if (!legalPoolSet.has(id) || id === skip || count >= maxSameType || !canAddEliteMember(ids, id)) continue;
      ids.push(id);
      typeCount.set(type, count + 1);
    }
    if (ids.length !== 6 || !ids.every(id => legalPoolSet.has(id)) || !canUseLegendLineup(g, ids)) return;
    const key = compKeyOf(ids);
    if (!seen.has(key)) {
      seen.add(key);
      teams.push(ids);
    }
  };

  const legend = legRanked[0];
  for (const leads of [[], ...(legend ? [[legend]] : [])]) {
    addTeam(leads, nonLegRanked, null, 6, true);
    addTeam(leads, nonLegRanked);
  }
  for (const id of legRanked.slice(1, 6)) addTeam([id], nonLegRanked);
  for (const skip of nonLegRanked.slice(0, 6)) {
    addTeam([], nonLegRanked, skip);
    if (legend) addTeam([legend], nonLegRanked, skip);
  }
  addTeam([], nonLegRanked, null, 2);
  if (legend) addTeam([legend], nonLegRanked, null, 2);

  return teams;
}

function scoreCandidatesEmpirical(zone, spec, elite, foeTypes, statRankings) {
  const fullAxis = AXIS_BY_CODE['111'];
  const tipIds = (zone?.tips || []).filter(id => spec.legalPool.has(id));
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
    if (!spec.legalPool.has(id)) return -1;
    const meta = getMonMetaForBoss(id, foeTypes);
    const build = makeAxisBuilds([meta], fullAxis, 5, elite)[0];
    let dmg = 0;
    const runs = 2;
    for (let i = 0; i < runs; i++) {

      const seed = trialSeed(spec.foeId, spec.chroma ? 6 + spec.chroma : elite, 2, i);
      const r = measureTrial(zone, spec, elite, [id], [meta], [build], seed);
      dmg += r.cleared ? Math.max(r.bossHp || 50000, r.totalDmg) : r.totalDmg;
    }
    const weight = elite ? investmentWeight(meta, build.r, build.s) : investmentWeight(meta, 2);
    return selectionScore(dmg / runs / weight, id, spec.preferredCore);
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
  const legalSet = spec.legalPool;

  const pushExtra = (ids) => {
    if (ids.length !== 6) return;
    if (!ids.every(id => legalSet.has(id)) || !canUseLegendLineup(g, ids)) return;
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
      r: allowRank ? (R5_MILESTONE_MEGA_IDS.has(meta.id) ? (elite || 5) : r) : 0
    };
  });
}

// 只转移一档高阶投入，接收者最多升到 R2。异色、口味和站位均保持不变。
function lowRankSplits(metas, builds, elite) {
  const moves = [];
  for (const [from, donor] of builds.entries()) {
    if (donor.r < 2) continue;
    const saved = rankCost(metas[from], donor.r) - rankCost(metas[from], donor.r - 1);
    if (saved <= 0) continue;
    const receivers = [];
    for (const [slot, b] of builds.entries()) {
      if (b.r >= Math.min(2, elite, donor.r - 1)) continue;
      const cost = rankCost(metas[slot], b.r + 1) - rankCost(metas[slot], b.r);
      if (cost > 0 && cost <= saved) receivers.push({ slot, cost });
    }
    for (const [i, first] of receivers.entries()) {
      for (const second of [null, ...receivers.slice(i + 1)]) {
        const saving = saved - first.cost - (second?.cost ?? 0);
        if (saving < 0) continue;
        const next = builds.map((b, j) => ({ ...b,
          r: b.r + (j === from ? -1 : j === first.slot || j === second?.slot ? 1 : 0)
        }));
        moves.push({ builds: next, saving });
      }
    }
  }
  return moves.sort((a, b) => b.saving - a.saving);
}

function finalizeEntry(ids, metas, rawBuilds, vr) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  const costScore = evalTeamCostV2(metas, builds);
  const { costSummary, rankMaterials } = formatTeamCostSummaryV2(metas, builds, { includeRankMaterials: true });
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
    avgSteps: vr.avgSteps,
    bossHp: vr.bossHp || 0,
    legendCount,
    isZeroLegend: legendCount === 0,
    axisCode,
    axisLabel: AXIS_LABEL_BY_CODE[axisCode],
    costScore,
    costSummary,
    rankMaterials,
    ...(shinyDexReqs ? { shinyDexReqs } : {}),
    monBuilds,
    _wins: vr.wins
  };
}

function bucketEntries(bucket, normal) {
  return [
    ...(bucket.top10 ?? []), ...(bucket.rawTop10 ?? []),
    ...(bucket.squads ?? []).flatMap(s => (s?.variants ?? [])
      .map(v => ({ ...v, ids: variantLineup(s.ids, v, normal) })))
  ];
}

// 历史成本和摘要标志均不可信。先恢复实际配置，按站位和每个槽位的配置去重。
function rescoreHistory(teams, eligible, metasFor, legacy = false) {
  const unique = new Map();
  for (const team of teams) {
    if (!team || !eligible(team.ids)) continue;
    const { ids, monBuilds, tierIdx, winRate = 0 } = team;
    const metas = metasFor(ids);
    let raw = monBuilds;
    if (!raw && legacy && LEGAL_LADDER[tierIdx]) {
      const { s, t, r } = LEGAL_LADDER[tierIdx];
      raw = metas.map(m => ({ s: s && !m.isLegend, sd: s && !m.isLegend ? MAX_SHINY_DEX_STEP : 0, t, r }));
    } else if (legacy && Array.isArray(raw)) {
      raw = raw.map(b => b && b.k === undefined ? { ...b, t: [0, 1, 7, MAX_TASTE_IDX][b.t] ?? b.t } : b);
    }
    if (!Array.isArray(raw) || raw.length !== ids.length || raw.some((b, i) =>
      !Number.isInteger(b?.r) || b.r < 0 || b.r > 5 || !Number.isInteger(b.t) || b.t < 0 || b.t > MAX_TASTE_IDX ||
      (b.id != null && b.id !== ids[i]) || ![0, 1, false, true].includes(b.s) ||
      (b.s && (metas[i].isLegend || !Number.isInteger(b.sd) || b.sd < 1 || b.sd > MAX_SHINY_DEX_STEP)))) continue;
    const builds = normalizeBuildsShiny(metas, raw);
    if (!eligible(ids, builds)) continue;
    const key = signature(ids, builds);
    const previous = unique.get(key);
    if (previous) previous.winRate = Math.max(previous.winRate, winRate);
    else unique.set(key, { ids, metas, builds, costScore: evalTeamCostV2(metas, builds), winRate });
  }
  return [...unique.values()].sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate);
}

// 精英 V 只给异色战提供起点，不能把它的胜率当作本桶终验。兼顾便宜和高胜率的种子。
function captureSeeds(sorted, limit = 12) {
  const frontier = paretoByCost(sorted);
  const picks = new Set(sampleFrontier(frontier, limit));
  for (const entry of [...sorted].sort((a, b) => b.winRate - a.winRate || a.costScore - b.costScore)) {
    if (picks.size >= limit) break;
    picks.add(entry);
  }
  return [...picks];
}

function paretoByCost(sorted) {
  const frontier = [];
  for (const item of sorted) {
    if (item.winRate > (frontier.at(-1)?.winRate ?? -Infinity)) frontier.push(item);
  }
  return frontier;
}

function buildParetoFrontier(entries) {
  const sorted = entries
    .filter((entry) => entry._wins >= 2)
    .sort((a, b) => compareRecommendation(a, b, 'cost') || a.avgKo - b.avgKo);

  return paretoByCost(sorted);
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

function buildParetoTop10(entries, normal) {
  const frontier = buildParetoFrontier(entries);
  if (frontier.length <= 10) return frontier;
  // 只在严格前沿内选档位，保留两端，再用原抽样补足空位。
  const picks = new Set(selectRecommendationPoints(frontier, { normal }));
  for (const entry of sampleFrontier(frontier, 10)) {
    if (picks.size >= 10) break;
    picks.add(entry);
  }
  return frontier.filter(entry => picks.has(entry));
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
    avgSteps: entry.avgSteps,
    bossHp: entry.bossHp || 0,
    costScore: entry.costScore,
    costSummary: entry.costSummary,
    rankMaterials: entry.rankMaterials,
    ...(entry.shinyDexReqs ? { shinyDexReqs: entry.shinyDexReqs } : {}),
    isZeroShiny,
    isZeroTaste,
    isZeroRank,
    monBuilds: entry.monBuilds
  };
}

function chooseOrder(valid, priority = []) {
  // 短测和非普通榜按单一站位计算覆盖率。
  const byOrder = new Map();
  for (const e of valid) {
    const ok = e.ids.join(',');
    if (!byOrder.has(ok)) byOrder.set(ok, []);
    byOrder.get(ok).push(e);
  }
  if (byOrder.size === 1) return valid;
  for (const entry of priority) {
    const order = byOrder.get(entry.ids.join(','));
    if (order?.includes(entry)) return order;
  }
  let chosenOrderEntries = null;
  let bestCoverage = -1;
  let bestOrderScore = Infinity;
  for (const list of byOrder.values()) {
    const coverage = QUOTA_KEYS.filter(key => list.some(e => matchesQuota(key, e))).length;
    const hasNS = list.some((e) => e.monBuilds.every((b) => b.s === 0));
    const minCost = Math.min(...list.map((e) => e.costScore));
    const maxWr = Math.max(...list.map((e) => e.winRate));
    const score = minCost - (hasNS ? 500 : 0) - (maxWr >= 80 ? 300 : 0);
    if (coverage > bestCoverage || (coverage === bestCoverage && score < bestOrderScore)) {
      bestCoverage = coverage;
      bestOrderScore = score;
      chosenOrderEntries = list;
    }
  }
  return chosenOrderEntries;
}

function buildSquadFromEntries(compKey, entries, { normal = false, priority = [] } = {}) {
  // 普通首捕按阵容共用十档，不能先按站位截掉不同推荐模式的实测解。
  const candidates = normal ? entries : chooseOrder(entries, priority);
  if (!candidates?.length) return null;
  const merged = select8AxisVariants(candidates, MAX_VARIANTS_PER_SQUAD, { normal, priority });
  if (!merged.length) return null;
  const sample = merged[0];
  const variants = merged.map((e, idx) => {
    const variant = toSquadVariant(e, idx + 1);
    if (e.ids.some((id, i) => id !== sample.ids[i])) variant.orderIds = e.ids;
    return variant;
  });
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

const COMPAT_CATEGORIES = ['all', 'zeroLegend', 'steady80'];

// 只裁剪搜索入口；历史复验、站位选择和输出仍看全部六组。
export function searchPlan({ spec, elite, forceAllQuotas }) {
  const chroma = Number(spec.chroma ?? 0) > 0;
  const effectiveElite = Number(spec.effectiveElite ?? elite ?? 0);
  const keys = forceAllQuotas === true ? QUOTA_KEYS : searchQuotaKeys({ mode: 'legend', elite: effectiveElite, chroma });
  const codes = ['111', ...keys.map(key => QUOTA_AXES[key])];
  if (keys.includes('zeroRank')) codes.push('000');
  return {
    keys, codes,
    axes: AXIS_DEFS.filter(axis => codes.includes(axis.code)),
    pairs: Object.entries(PAIR_SOURCES).filter(([key]) => keys.includes(key)),
    categories: [...COMPAT_CATEGORIES, ...keys]
  };
}

function matchesCategory(category, ids, variant) {
  switch (category) {
    case 'all': return true;
    case 'zeroLegend': return ids.every((id) => !LEGEND_SET.has(id));
    case 'steady80': return variant.winRate >= 80;
    default: return matchesQuota(category, variant);
  }
}

// 组队、变异和历史复验共用本次挑战的可用池，不使用旧攻略里的路线池。
export function prepareLegendCandidates(task) {
  const elite = Number(task.elite ?? task.spec.elite ?? 0);
  const spec = { ...task.spec, elite, chroma: Number(task.spec.chroma ?? 0) };
  const { zoneId, foeId, chroma } = spec;
  if (!Number.isInteger(zoneId) || !Number.isInteger(foeId)) throw new Error('缺少有效的 zoneId 或 foeId');
  const legalPool = new Set(getChallengeLegendPool(g, GLOBAL_POOL, spec));
  spec.legalPool = legalPool;
  const eligible = (ids, builds) => Array.isArray(ids) && ids.length === 6 && ids.every(id => legalPool.has(id)) &&
    canUseLegendLineup(g, ids, { elite: Boolean(elite || chroma), builds });
  const foeTypes = g.Game.DEX[foeId]?.types || [];
  const metasFor = ids => ids.map(id => getMonMetaForBoss(id, foeTypes));
  const historyEntries = bucket => bucketEntries(bucket, !elite && !chroma);
  const existingTop10 = task.seedBucket
    ? captureSeeds(rescoreHistory(historyEntries(task.seedBucket), eligible, metasFor))
    : rescoreHistory(task.existingTop10 ?? [], eligible, metasFor, true);
  // 12 条上限只用于搜索起点。普通首捕的同桶历史还要完整复验。
  const replayBuckets = new Set([task.recheckFrom, task.previousBucket]);
  if (!elite && !chroma) replayBuckets.add(task.seedBucket);
  const replay = () => rescoreHistory([...replayBuckets].filter(Boolean).flatMap(historyEntries), eligible, metasFor);
  return { spec, eligible, foeTypes, metasFor, existingTop10, replay };
}

// 补搜和出榜共用站位、档位和阵容上限，避免把被裁掉的配置计入覆盖率。
function recommendationSquads(qualified, normal, frontier = buildParetoTop10(qualified, normal)) {
  if (!frontier.length) return [];
  const priority = selectRecommendationPoints(qualified, { normal });
  priority.sort((a, b) => Number(frontier.includes(a)) - Number(frontier.includes(b)));
  const squads = [];
  for (const [ck, list] of Map.groupBy(qualified, entry => compKeyOf(entry.ids))) {
    const sq = buildSquadFromEntries(ck, list, { normal, priority });
    if (sq) squads.push(sq);
  }
  return rankDiverseSquads(g, squads, compKeyOf(frontier[0].ids), MAX_SQUADS_PER_BUCKET);
}

export function historySearchPlan(verified, activeKeys, minFinalWins, normal = false) {
  const passed = [...verified]
    .filter(v => !v.finalist && Number.isInteger(v._wins) && v._wins >= minFinalWins && v._wins <= FINAL_EVAL_RUNS)
    .map(v => ({ ...v, winRate: v._wins * 100 / FINAL_EVAL_RUNS }));
  const teams = recommendationSquads(passed, normal);
  if (teams.length < SQUAD_QUOTA) return { mode: 'full', teams: teams.length };
  const lanes = [];
  for (const key of ['all', ...activeKeys]) {
    const matching = teams.map(team => team.variants.filter(v => key === 'all' || matchesQuota(key, v))).filter(team => team.length);
    const peak = Math.max(0, ...matching.flat().map(v => v.winRate));
    const missing = WIN_RATE_TARGETS.filter(t => t * FINAL_EVAL_RUNS >= minFinalWins * 100 && peak < t);
    const shortage = Math.max(0, SQUAD_QUOTA - matching.length);
    if (key === 'all' || shortage || missing.length) {
      // 每个缺口最多三次终验。即使全榜已有百胜，也保留两次新阵容探索。
      const limit = shortage || missing.length ? 3 : 2;
      lanes.push({ key, shortage, missing, limit });
    }
  }
  return { mode: 'targeted', teams: teams.length, lanes };
}

async function handleSolveAndPruneBucket(task, raidTrial = null) {
  const { spec, eligible, foeTypes, metasFor, existingTop10, replay } = prepareLegendCandidates(task);
  const { elite, legalPool: legalPoolSet } = spec;
  task = { ...task, elite };
  const { keys: activeKeys, codes, axes, pairs, categories } = searchPlan(task);
  const repeat = task.repeatMinRate != null;
  const capture = repeat || elite === 0 || spec.chroma > 0;
  if (!repeat && (spec.mcap || task.repeatLegalPool != null)) throw new Error('Missing repeat raid threshold');
  if (repeat) {
    const zone = g.LegendZones.get(spec.zoneId);
    if (!isCaptureRaid(zone, elite, spec) ||
        !Number.isFinite(task.repeatMinRate) || task.repeatMinRate <= 0 || task.repeatMinRate > 100 ||
        !(task.repeatLegalPool instanceof Set)) throw new Error('Invalid repeat raid task');
    for (const id of legalPoolSet) if (!task.repeatLegalPool.has(id)) legalPoolSet.delete(id);
  }
  const minFinalWins = capture ? Math.ceil((task.repeatMinRate ?? NORMAL_MIN_WIN_RATE) * FINAL_EVAL_RUNS / 100) : 2;
  if (task.preferredCore instanceof Set && task.preferredCore.size) {
    spec.preferredCore = task.preferredCore;
  } else {
    delete spec.preferredCore;
  }
  if (task.captureAudit) {
    if (!capture || repeat || !task.includeQualifiedArchive) throw new Error('Expected a capture archive');
    task = { ...task, preferredCore: spec.preferredCore };
  }
  const maxLegends = elite ? g.CONFIG.ELITE.LEGENDS : 6;
  const DBG = Boolean(process.env.DEBUG_BENCH);
  const tStart = Date.now();
  battleCount = 0;
  probeCache.clear();
  const zone = g.LegendZones.get?.(spec.zoneId) || g.LegendZones.ZONES.find((z) => z.id === spec.zoneId);
  if (!zone) throw new Error(`未找到精英区域 zoneId=${spec.zoneId}`);

  // 优先探测新阵容与官方 tips，并保留历史最低成本和首通阵容。
  const candidates = [];
  const candidateLimit = 64;
  const candSigSet = new Set();
  const pushCand = (ids) => {
    if (candidates.length >= candidateLimit || !ids || ids.length !== 6) return;
    if (!eligible(ids)) return;
    if (ids.filter((id) => LEGEND_SET.has(id)).length > maxLegends) return;
    const sig = compKeyOf(ids);
    if (!candSigSet.has(sig)) {
      candSigSet.add(sig);
      candidates.push(ids);
    }
  };
  // 每条轴轮流提供候选，双项不依赖全开或某个单项的排名。
  const rankings = scoreCandidatesForBoss(spec, elite, axes);
  const statRanks = rankings['111'];
  const lanes = codes.map(code => buildDiverseEliteTeams(spec, rankings[code]));
  const diverseTeams = Array.from({ length: Math.max(...lanes.map(lane => lane.length)) },
    (_, i) => lanes.map(lane => lane[i])).flat().filter(Boolean);
  for (const ids of diverseTeams.slice(0, 16)) pushCand(ids);
  // Try shape replacements and same-family lineups before the candidate cap fills.
  const formPairs = [...existingTop10.slice(0, 4).map(t => t.ids), ...diverseTeams.slice(0, 4)];
  for (const ids of formPairs) {
    const mega = ids.find(id => g.FORMS.isMega(id));
    if (!mega) {
      for (const [slot, base] of ids.entries()) {
        const form = GLOBAL_POOL.find(id => legalPoolSet.has(id) && g.FORMS.isMega(id) && g.FORMS.baseOf(id) === base);
        if (form) pushCand(ids.map((id, i) => i === slot ? form : id));
      }
      continue;
    }
    const base = g.FORMS.baseOf(mega);
    const replace = (lineup, id) => {
      const slot = lineup.findLastIndex(member => member !== mega && member !== base);
      if (slot < 0) return lineup;
      return lineup.map((member, i) => i === slot ? id : member);
    };
    const pair = ids.includes(base) ? ids : replace(ids, base);
    pushCand(pair);
  }
  if (!elite) {
    for (const count of [2, 4, 6]) {
      const ids = [];
      const add = (id) => {
        if (!legalPoolSet.has(id) || !canUseLegendLineup(g, [...ids, id], { elite: false, builds: [...ids, id].map(() => ({})) })) return;
        ids.push(id);
      };
      for (const id of statRanks.legRanked) {
        if (ids.length === count) break;
        add(id);
      }
      for (const id of statRanks.nonLegRanked) {
        if (ids.length === 6) break;
        add(id);
      }
      pushCand(ids);
    }
  }
  if (Array.isArray(zone.tips) && zone.tips.length) {
    const validTips = zone.tips.filter((id) => legalPoolSet.has(id));
    const tipLegs = validTips.filter((id) => LEGEND_SET.has(id));
    const tipNonLegs = validTips.filter((id) => !LEGEND_SET.has(id));
    const fillSix = (seedList) => {
      const arr = [];
      const add = (id) => {
        if (arr.length >= 6 || !legalPoolSet.has(id)) return;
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
      pushCand(fillSix([...leads, ...tipNonLegs]));
      if (candidates.length >= tipLimit) break;
    }
  }
  for (const t of existingTop10.slice(0, capture ? 12 : 4)) pushCand(t.ids);
  if (task.fcBuilds?.length === 6) pushCand(task.fcBuilds.map((m) => m.id));
  for (const ids of diverseTeams.slice(16)) {
    pushCand(ids);
  }

  if (zone.mega && spec.chroma) {
    if (elite !== 5 || spec.chroma !== 2 || typeof raidTrial !== 'function') {
      throw new Error('Raid chroma requires a completed raid route');
    }
    spec.raidTrial = raidTrial;
  } else {
    if (raidTrial) throw new Error('Encounter adapter only valid for raid chroma');
    const initTeam = candidates[0].map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: spec.region }));
    if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] cands=${candidates.length} first=${candidates[0]?.join(',')} time=${spec.time} isBossBefore=${g.MegaRaid?.isBoss?.(spec.foeId)}`);
    // Initialize the save and encounter state. Scored battles use the fast path below.
    await eng.runOnce(
      { mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite, chroma: spec.chroma,
        ...(spec.mcap ? { mcap: true } : {}), team: initTeam, env: { ...buildZoneEnv(spec), maxSteps: 1 } },
      210000 + spec.foeId * 59 + elite * 521,
      false
    );
    if (spec.time != null) g.Game.setClock(spec.time);
    if (zone.mega) g.MegaRaid?.force?.(spec.foeId);
    if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] after runOnce isBoss=${g.MegaRaid?.isBoss?.(spec.foeId)} clock=${g.Game.time?.()} S.elite=${JSON.stringify(g.Game.S.elite?.[spec.zoneId])}`);
  }

  const verified = new Map();
  // 回退到完整搜索时，缓存只复用本轮战绩，不占用原有的探索名额。
  const historyCache = new Map();
  const measure = (ids, metas, builds) => finalizeEntry(ids, metas, builds,
    evalFullFast(zone, spec, elite, ids, metas, builds, FINAL_EVAL_RUNS, 1));
  const passedByComp = new Map();
  const rosters = Object.fromEntries(categories.map(key => [key, new Set()]));
  const evalAndPush = (ids, metas, builds) => {
    if (!eligible(ids, builds)) return { _wins: 0 };
    const key = signature(ids, builds);
    if (!verified.has(key)) {
      const entry = historyCache.get(key) ?? measure(ids, metas, builds);
      verified.set(key, entry);
      if (entry._wins >= minFinalWins) {
        const compKey = compKeyOf(ids);
        if (!passedByComp.has(compKey)) passedByComp.set(compKey, []);
        const entries = passedByComp.get(compKey);
        entries.push(entry);
        const chosen = chooseOrder(entries);
        for (const category of categories) {
          if (chosen.some(v => matchesCategory(category, ids, v))) rosters[category].add(compKey);
          else rosters[category].delete(compKey);
        }
      }
    }
    return verified.get(key);
  };

  const replayHistory = () => {
    // 只复用本轮同站位、同配置的终验，不沿用历史胜率。
    for (const { ids, metas, builds } of replay()) evalAndPush(ids, metas, builds);
  };
  if (task.recheckFrom) {
    replayHistory();
    return finishBucket(task, verified, minFinalWins, activeKeys);
  }

  let historyPlan;
  if (task.historyFirst && !task.forceAllQuotas) {
    for (const { ids, metas, builds } of replay()) {
      const key = signature(ids, builds);
      if (!historyCache.has(key)) historyCache.set(key, measure(ids, metas, builds));
    }
    historyPlan = historySearchPlan(historyCache.values(), activeKeys, minFinalWins, !elite && !spec.chroma);
    if (historyPlan.mode === 'targeted') replayHistory();
  }

  for (const { ids, metas, builds } of existingTop10) evalAndPush(ids, metas, builds);
  if (task.fcBuilds?.length === 6) {
    const ids = task.fcBuilds.map((member) => member.id);
    if (eligible(ids)) {
      const builds = task.fcBuilds.map((member) => ({
        s: false,
        t: [0, 1, 5, 9, 13, MAX_TASTE_IDX][member.t] ?? MAX_TASTE_IDX,
        r: member.r
      }));
      evalAndPush(ids, metasFor(ids), builds);
    }
  }

  const finishSearch = () => {
    const result = finishBucket(task, verified, minFinalWins, activeKeys);
    if (historyPlan) {
      result.bucket.historySearch = {
        ...historyPlan, replayed: historyCache.size, replayBattles: historyCache.size * FINAL_EVAL_RUNS,
        newFinals: verified.size - historyCache.size, probes: battleCount - verified.size * FINAL_EVAL_RUNS
      };
    }
    return result;
  };

  if (historyPlan?.mode === 'targeted') {
    const tried = new Set(verified.keys());
    for (const lane of historyPlan.lanes) {
      const code = QUOTA_AXES[lane.key] ?? '111';
      const axis = AXIS_BY_CODE[code];
      const seeds = buildDiverseEliteTeams(spec, rankings[code], 12);
      // 前一组的新结果可能改变同队的入选站位。
      const squads = recommendationSquads([...passedByComp.values()].flat(), !elite && !spec.chroma);
      const accepted = new Set(squads.filter(s => s.variants.some(v => matchesCategory(lane.key, s.ids, v))).map(s => s.compKey));
      const options = [...seeds, ...candidates].sort((a, b) =>
        Number(accepted.has(compKeyOf(a))) - Number(accepted.has(compKeyOf(b))));
      lane.screened = 0;
      lane.finals = 0;
      for (const ids of options) {
        if (lane.screened >= 12 || lane.finals >= lane.limit) break;
        if (!eligible(ids)) continue;
        const metas = metasFor(ids);
        const builds = makeAxisBuilds(metas, axis, 5, elite);
        const key = signature(ids, builds);
        if (tried.has(key) || !eligible(ids, builds)) continue;
        tried.add(key);
        lane.screened++;
        const need = capture ? 4 : 1;
        if (evalFastPrefix(zone, spec, elite, ids, metas, builds, capture ? 5 : 4, need) < need) continue;
        evalAndPush(ids, metas, builds);
        lane.finals++;
      }
    }
    return finishSearch();
  }

  const probeCandidate = (ids) => {
    const metas = metasFor(ids);
    const probe = (builds, runs, wins) => eligible(ids, builds) ? evalFastPrefix(zone, spec, elite, ids, metas, builds, runs, wins) : 0;
    const passes = (builds, runs, wins) => probe(builds, runs, wins) >= wins;
    const seeds = (axis, ranks = capture ? [1, 2, 3, 4, 5] : [1, elite, 5], compact = false) => [...new Set(axis.allowRank ? ranks : [0])]
      .flatMap((r) => {
        const builds = makeAxisBuilds(metas, axis, r, elite);
        const probes = [builds];
        if (axis.allowShiny) probes.push(builds.map(b => b.s ? { ...b, sd: 5 } : b));
        if (!compact && capture && r > 0 && !spec.chroma) {
          for (const slots of [[0], [1], [2], [3], [4], [5], [0, 1], [0, 2], [1, 2]]) {
            probes.push(builds.map((build, i) => ({ ...build, r: slots.includes(i) ? r : 0 })));
          }
        }
        if (!compact && capture && axis.allowShiny && r <= 1 && !spec.chroma) {
          for (const slots of [[0], [1], [2], [3], [4], [5], [0, 1]]) {
            probes.push(builds.map((build, i) => slots.includes(i) ? build : { ...build, s: false, sd: 0 }));
          }
        }
        return elite ? probes : probes.flatMap(probe => colorAssignments(g, ids, probe));
      })
      .map((builds) => ({ builds, cost: evalTeamCostV2(metas, builds) }))
      .sort((a, b) => a.cost - b.cost);

    const costs = Object.fromEntries([...categories, 'lowDex'].map(category => [category, Infinity]));
    const screened = new Map();
    const screen = (builds, cost) => {
      const sig = signature(ids, builds);
      if (screened.has(sig)) return;
      if (!passes(builds, capture ? 5 : 4, capture ? 4 : 1)) return;
      const steady = capture || passes(builds, 5, 4);
      const variant = { builds, cost, axisCode: axisCodeOf(builds), winRate: steady ? 80 : 0 };
      screened.set(sig, variant);
      if (builds.some(b => b.s) && builds.every(b => !b.s || b.sd <= 5)) costs.lowDex = Math.min(costs.lowDex, cost);
      for (const category of categories) {
        if (cost < costs[category] && matchesCategory(category, ids, variant)) costs[category] = cost;
      }
    };
    // 每条轴都测上限和较低成本档，不能因全局或单项已有稳过解而跳过双项。
    for (const axis of axes) {
      for (const { builds, cost } of seeds(axis, capture ? [3, 5] : [elite, 5], true)) screen(builds, cost);
    }
    return { ids, metas, compKey: compKeyOf(ids), costs, probe, passes, seeds, screened };
  };

  const probed = candidates.map(probeCandidate).filter((p) => p.costs.all < Infinity);
  if (activeKeys.some(key => probed.filter(p => p.costs[key] < Infinity).length < SQUAD_QUOTA)) {
    const empTeams = buildEmpiricalMixTeams(spec, zone, elite, foeTypes, statRanks);
    let added = 0;
    for (const ids of empTeams) {
      if (added >= 8) break;
      const key = compKeyOf(ids);
      if (!eligible(ids) || candSigSet.has(key)) continue;
      candSigSet.add(key);
      const candidate = probeCandidate(ids);
      if (candidate.costs.all < Infinity) probed.push(candidate);
      added++;
    }
  }

  const bestFor = (category, limit) => probed.filter(p => p.costs[category] < Infinity)
    .sort((a, b) => a.costs[category] - b.costs[category] || a.costs.steady80 - b.costs.steady80)
    .slice(0, limit);
  // 从两个单项各取一批阵容，按双项排名替换成员。两个方向共享去重表，独立限次。
  for (const [key, sources] of pairs) {
    const ranks = rankings[QUOTA_AXES[key]];
    for (const source of sources) {
      let added = 0;
      const parents = bestFor(source, SQUAD_QUOTA);
      for (const parent of parents) {
        if (added >= 3) break;
        const ids = parent.ids.slice();
        const slot = ids.findLastIndex(id => !LEGEND_SET.has(id));
        if (slot < 0) continue;
        for (const member of ranks.nonLegRanked.slice(0, 16)) {
          ids[slot] = member;
          const compKey = compKeyOf(ids);
          if (candSigSet.has(compKey) || !eligible(ids)) continue;
          candSigSet.add(compKey);
          const candidate = probeCandidate(ids);
          if (candidate.costs.all < Infinity) probed.push(candidate);
          added++;
          break;
        }
      }
    }
  }
  const shortlist = new Set();
  for (const category of [...categories, 'lowDex']) {
    const limit = activeKeys.includes(category) ? SQUAD_QUOTA : category === 'lowDex' ? 4 : 1;
    for (const candidate of bestFor(category, limit)) shortlist.add(candidate);
  }
  for (const p of probed.filter(p => distinctBases(g, p.ids)).sort((a,b) => a.costs.all - b.costs.all).slice(0, 5)) shortlist.add(p);
  const target = Math.max(shortlist.size, 16);
  const byCost = probed.sort((a, b) => a.costs.all - b.costs.all);
  for (const { ids } of [...existingTop10.slice(0, 1), { ids: task.fcBuilds?.map((m) => m.id) }]) {
    if (shortlist.size >= target || !ids) continue;
    const candidate = probed.find((p) => p.compKey === compKeyOf(ids));
    if (candidate) shortlist.add(candidate);
  }
  const overlap = new Map();
  let newPicks = [...shortlist];
  while (shortlist.size < target && shortlist.size < byCost.length) {
    let best, bestScore = Infinity;
    for (const [idx, p] of byCost.entries()) {
      if (shortlist.has(p)) continue;
      let shared = overlap.get(p) ?? 0;
      for (const s of newPicks) shared = Math.max(shared, familyOverlap(g, p.ids, s.ids));
      overlap.set(p, shared);
      const score = idx / byCost.length + shared / 6;
      if (score < bestScore) { best = p; bestScore = score; }
    }
    shortlist.add(best);
    newPicks = [best];
  }
  if (DBG) console.log(`[DBG ${spec.foeId}:E${elite}] shortlist=${shortlist.size}/${probed.length} battles=${battleCount} +${Date.now() - tStart}ms`);

  // Short simulations guide the search. Only filter minima and diverse finalists
  // advance to the independent 100-trial seed window.
  const isSteady = (passes, builds) => passes(builds, 6, 5) && passes(builds, 12, 10);
  const finalists = new Map();
  for (const candidate of probed) {
    const { ids, metas, probe, passes, seeds, compKey, screened } = candidate;
    const queue = (builds, peeled) => {
      const key = signature(ids, builds);
      const existing = finalists.get(key);
      if (existing) {
        existing.peeled ||= peeled;
        return;
      }
      const axisCode = axisCodeOf(builds);
      const steady = isSteady(passes, builds);
      const wins = probe(builds, 6);
      finalists.set(key, {
        ids, metas, builds, compKey, axisCode, peeled,
        cost: evalTeamCostV2(metas, builds),
        winRate: steady ? wins / 6 * 100 : Math.min(79, wins / 6 * 100)
      });
    };
    // 短名单外的初筛结果可在终验落选时递补，不再跑完整降配。
    for (const { builds } of screened.values()) queue(builds, false);
    if (!shortlist.has(candidate)) continue;
    for (const axis of axes) {
      const axisSeeds = seeds(axis);
      const peel = (start, runs, wins) => jointPeelBuilds(metas, start, (builds) => passes(builds, runs, wins), {
        ...axis,
        eliteCap: elite || null,
        maxSteps: 18,
        maxMovesPerStep: 12
      });

      // 单项降配后再关掉另一项，按实际配置重测。正反方向只复用完全相同的配置。
      const queuePeeled = builds => {
        queue(builds, true);
        for (const [key, sources] of pairs) {
          if (!sources.some(source => QUOTA_AXES[source] === axis.code)) continue;
          const target = AXIS_BY_CODE[QUOTA_AXES[key]];
          const next = builds.map(b => ({
            r: target.allowRank ? b.r : 0, t: target.allowTaste ? b.t : 0,
            s: target.allowShiny && b.s, sd: target.allowShiny ? b.sd : 0
          }));
          if (passes(next, capture ? 6 : 4, capture ? 4 : 1)) queue(next, true);
        }
      };
      const first = !capture && axisSeeds.find(({ builds }) => passes(builds, 4, 1));
      if (first) {
        queuePeeled(peel(first.builds, 4, 1));
        queue(first.builds, false);
      }
      const steady = axisSeeds.find(({ builds }) => isSteady(passes, builds));
      if (steady) {
        queuePeeled(peel(steady.builds, capture ? 12 : 6, capture ? 10 : 5));
        queue(steady.builds, false);
      }
      if (capture) {
        const strong = [...axisSeeds].reverse().find(({ builds }) => passes(builds, 6, 4));
        if (strong) queue(strong.builds, false);
      }
    }
  }

  const byReliability = [...finalists.values()].sort((a, b) =>
    (capture && Number(b.winRate >= NORMAL_MIN_WIN_RATE) - Number(a.winRate >= NORMAL_MIN_WIN_RATE)) ||
    a.cost - b.cost || b.winRate - a.winRate);
  // 只为启用的专项预留终验次数。
  const generalBudget = capture ? 120 : 96;
  const groupBudget = SQUAD_QUOTA + 8;
  const maxFinalEvaluations = generalBudget + activeKeys.length * groupBudget;
  const checked = v => verified.has(signature(v.ids, v.builds));
  const verify = v => evalAndPush(v.ids, v.metas, v.builds);
  const release = new Set();
  for (const category of COMPAT_CATEGORIES) {
    const match = byReliability.find(v => matchesCategory(category, v.ids, v));
    if (match) release.add(match);
  }
  const byComp = Map.groupBy(byReliability, v => v.compKey);
  const perSquad = [...shortlist].map(({ compKey }) => {
    const builds = byComp.get(compKey) ?? [];
    const picks = new Set(builds.slice(0, 1));
    for (const key of activeKeys) {
      const first = builds.find(v => matchesQuota(key, v));
      if (first) picks.add(first);
    }
    const steady = builds.find(v => v.winRate >= 80);
    if (steady) picks.add(steady);
    const peak = builds.reduce((best, v) => !best || v.winRate > best.winRate ? v : best, null);
    if (peak) release.add(peak);
    const peeled = builds.filter(v => v.peeled).map(v => ({
      ...v, costScore: v.cost, monBuilds: v.builds, avgKo: 0, finalist: v
    }));
    // 停搜时按通用成本和胜率挑降配解，不为自然落入 R0 的轴单独占位。
    const extra = activeKeys.length === QUOTA_KEYS.length
      ? select8AxisVariants(peeled, MAX_VARIANTS_PER_SQUAD)
      : paretoByCost(peeled.sort((a, b) => a.cost - b.cost || b.winRate - a.winRate));
    for (const { finalist } of extra) picks.add(finalist);
    return [...picks];
  });
  for (let slot = 0; slot < MAX_VARIANTS_PER_SQUAD; slot++) {
    for (const picks of perSquad) if (picks[slot]) release.add(picks[slot]);
  }
  for (const v of release) {
    if (verified.size >= generalBudget - 20) break;
    verify(v);
  }

  // 首轮每组按同一变体取不同阵容。即使其他组已满，也独立比较这一组的低成本解。
  const queues = new Map();
  for (const key of activeKeys) {
    const matches = byReliability.filter(v => matchesQuota(key, v));
    const before = verified.size;
    const distinct = new Set();
    for (const v of matches) {
      if (distinct.has(v.compKey)) continue;
      distinct.add(v.compKey);
      verify(v);
      if (distinct.size >= SQUAD_QUOTA) break;
    }
    queues.set(key, { matches, remaining: groupBudget - (verified.size - before) });
  }

  // 先补不同阵容，再试同阵容的其他配置。换人时只打开本组允许的轴。
  const retry = (category, queue, budget) => {
    const accepted = rosters[category];
    const limit = Math.min(maxFinalEvaluations, verified.size + budget);
    const needs = () => accepted.size < SQUAD_QUOTA && verified.size < limit;
    const alternatives = queue.filter(v => !checked(v))
      .sort((a, b) => b.winRate - a.winRate || a.cost - b.cost);
    const attempted = new Set();
    for (const v of alternatives) {
      if (!needs() || verified.size >= limit - 4) break;
      if (accepted.has(v.compKey) || attempted.has(v.compKey)) continue;
      attempted.add(v.compKey);
      verify(v);
    }
    if (!needs()) return;
    const code = QUOTA_AXES[category] ?? '111';
    const axis = AXIS_BY_CODE[code];
    const ranks = rankings[code];
    const pool = new Set([...(zone.tips || []).filter(id => legalPoolSet.has(id)), ...ranks.nonLegRanked.slice(0, 32)]);
    const tried = new Set(accepted);
    const sources = [...passedByComp.values()].flatMap(entries => chooseOrder(entries))
      .filter(v => matchesCategory(category, v.ids, v))
      .sort((a, b) => b._wins - a._wins || a.costScore - b.costScore);
    // 短测可能漏掉低胜率解。没有通过的种子时，直接复验本组排名靠前的阵容。
    if (!sources.length) {
      for (const ids of buildDiverseEliteTeams(spec, ranks, 2)) {
        if (!needs()) break;
        const metas = metasFor(ids);
        const builds = makeAxisBuilds(metas, axis, 5, elite);
        const entry = evalAndPush(ids, metas, builds);
        if (entry._wins >= minFinalWins) sources.push(entry);
      }
    }
    let probes = 0;
    outer: for (const src of sources) {
      for (const slot of [5, 4, 3, 2, 1, 0]) for (const replacement of pool) {
        if (!needs() || probes >= (category === 'all' ? 120 : 48)) break outer;
        const ids = src.ids.with(slot, replacement);
        const comp = compKeyOf(ids);
        if (tried.has(comp) || accepted.has(comp) || !eligible(ids)) continue;
        tried.add(comp);
        const metas = metasFor(ids);
        const builds = makeAxisBuilds(metas, axis, 5, elite);
        if (!eligible(ids, builds) || verified.has(signature(ids, builds))) continue;
        probes++;
        const wins = capture ? 10 : 1;
        if (evalFastPrefix(zone, spec, elite, ids, metas, builds, capture ? 12 : 6, wins) >= wins) {
          evalAndPush(ids, metas, builds);
        }
      }
    }
    for (const v of alternatives) {
      if (!needs()) break;
      if (!accepted.has(v.compKey) && !checked(v)) verify(v);
    }
  };
  for (const [key, { matches, remaining }] of queues) retry(key, matches, remaining);
  if (capture) retry('all', byReliability, 12);
  for (const category of ['steady80', 'zeroLegend', 'all']) {
    const attempts = category === 'steady80' ? 2 : 1;
    for (let i = 0; i < attempts && !rosters[category].size; i++) {
      const next = byReliability.find(v => matchesCategory(category, v.ids, v) && !checked(v));
      if (!next) break;
      verify(next);
    }
  }
  if (DBG) console.log('[DBG]', spec.foeId, elite, 'verified', verified.size, 'battles', battleCount, 'ms', Date.now() - tStart);

  if (![...verified.values()].some((entry) => entry._wins >= minFinalWins)) {
    // A small discovery sample can miss rare clears. Recheck a few full-strength teams.
    const fullAxis = AXIS_BY_CODE['111'];
    for (const ids of new Set([...diverseTeams.slice(0, 5), ...candidates.slice(0, 3)])) {
      if (verified.size >= maxFinalEvaluations) break;
      const metas = metasFor(ids);
      for (const builds of elite ? [makeAxisBuilds(metas, fullAxis, 5, elite)] : colorAssignments(g, ids, makeAxisBuilds(metas, fullAxis, 5, elite))) {
        if (verified.size >= maxFinalEvaluations) break;
        evalAndPush(ids, metas, builds);
      }
      if ([...verified.values()].some(entry => entry._wins >= minFinalWins)) break;
    }
  }

  // When the whole bucket requires high dex, lower one region at a time from
  // verified seeds. Commit a reduction only after the full independent trial.
  const passed = [...verified.values()].filter(v => v._wins >= minFinalWins);
  if (capture && !passed.some(v => v.monBuilds.every(b => !b.s || b.sd <= 5))) {
    const visited = new Set();
    for (const src of passed.sort((a, b) => a.costScore - b.costScore)) {
      if (verified.size >= maxFinalEvaluations) break;
      const key = compKeyOf(src.ids);
      if (visited.has(key)) continue;
      visited.add(key);
      const metas = metasFor(src.ids);
      let builds = normalizeBuildsShiny(metas, src.monBuilds);
      const regions = new Set(src.monBuilds.filter(b => b.s).sort((a,b) => b.sd - a.sd).map(b => b.sreg));
      for (const reg of regions) {
        const step = builds.find((b, i) => b.s && metas[i].sreg === reg).sd;
        for (const sd of [0, 5, 7, 8, 9]) {
          if (sd >= step || verified.size >= maxFinalEvaluations) break;
          const next = builds.map((b, i) => b.s && metas[i].sreg === reg ? { ...b, s: sd > 0, sd } : b);
          if (!eligible(src.ids, next) || evalFastPrefix(zone, spec, elite, src.ids, metas, next, 12, 10) < 10) continue;
          if (evalAndPush(src.ids, metas, next)._wins >= minFinalWins) {
            builds = next;
            break;
          }
        }
      }
    }
  }
  // 拆分占通用终验余量，每桶至多 4 次。历史复验独立于搜索预算。
  let splitBudget = Math.min(4, Math.max(0, maxFinalEvaluations - verified.size));
  replayHistory();
  if (splitBudget > 0) {
    const sources = [...verified.values()].filter(v => v._wins >= minFinalWins && v.monBuilds.some(b => b.r >= 2))
      .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate);
    const peak = paretoByCost(sources).at(-1);
    for (const src of new Set([sources[0], peak, ...sources])) {
      if (!src || splitBudget <= 0) break;
      const metas = metasFor(src.ids);
      // 普通捕获的难度编号是 0，但可使用 R1–R5。
      const moves = lowRankSplits(metas, normalizeBuildsShiny(metas, src.monBuilds), capture ? 5 : elite);
      // 分别试节省最多和投入最接近原解的配置，某个配置未通过不排除另一个。
      for (const move of new Set([moves[0], moves.at(-1)])) {
        if (!move || splitBudget <= 0) break;
        if (verified.has(signature(src.ids, move.builds)) || !eligible(src.ids, move.builds)) continue;
        splitBudget--;
        evalAndPush(src.ids, metas, move.builds);
      }
    }
  }
  return finishSearch();
}

export function finishBucket(task, verified, minFinalWins, activeKeys) {
  const { elite } = task;
  const spec = { ...task.spec, chroma: Number(task.spec.chroma ?? 0) };
  const capture = elite === 0 || spec.chroma > 0;
  const evaluated = [...verified.values()];
  const qualified = evaluated.filter((entry) => entry._wins >= minFinalWins);
  const normal = elite === 0 && !spec.chroma;
  const frontier = buildParetoTop10(qualified, normal);
  const paretoList = frontier.map(({ _wins, ...entry }, index) => ({ ...entry, rank: index + 1 }));
  const best = paretoList[0];
  if (!best && !capture && !(task.includeQualifiedArchive && (task.preferredCore?.size || task.repeatMinRate))) {
    throw new Error(`首通终验无方案：${spec.foeId}/${elite}`);
  }

  const squads = recommendationSquads(qualified, normal, frontier);

  return {
    id: task.id,
    foeId: spec.foeId,
    elite,
    bucket: {
      elite,
      minTierKey: best?.tierKey ?? '',
      minTierLabel: best?.tierLabel ?? '',
      minCostSummary: best?.costSummary ?? '',
      minCostScore: best?.costScore ?? 0,
      bossHp: best?.bossHp ?? (evaluated.find(e => e.bossHp)?.bossHp ?? 0),
      top10: paretoList,
      squads,
      quotaGroups: quotaGroups(squads),
      ...(normal ? {
        rawTop10: qualified.filter(entry => entry.tierKey === 'raw_R0')
          .sort((a, b) => compareRecommendation(a, b, 'stable'))
          .slice(0, 10).map(({ _wins, ...entry }, i) => ({ ...entry, rank: i + 1 })),
      } : {}),
      trials: FINAL_EVAL_RUNS,
      testedBuilds: evaluated.length,
      searchQuotaKeys: activeKeys,
      // 仅计实际执行的短测、单体探测和终验，不计缓存命中或初始化。
      searchBattles: battleCount,
      ...(task.includeQualifiedArchive ? { qualifiedArchive: qualified } : {}),
      ...(task.captureAudit ? { captureAudit: {
        preference: task.preferredCore?.size ?? 0,
        minimumWins: minFinalWins,
        candidates: evaluated.length,
      } } : {}),
      bestTestedWinRate: Math.max(0, ...evaluated.map(e => e.winRate)),
      ...(spec.chroma ? { chromaPhase: spec.chroma } : {})
    }
  };
}

export { handleSolveAndPruneBucket, finalizeEntry, buildSquadFromEntries };

export async function replayZoneTrials(spec, elite, ids, builds, seeds) {
  const zone = g.LegendZones.get(spec.zoneId);
  if (zone.mega && spec.chroma) throw new Error('Replay raid chroma via openRoute');
  const metas = ids.map(id => getMonMetaForBoss(id, g.Game.DEX[spec.foeId].types));
  builds = normalizeBuildsShiny(metas, builds);
  const shinyDex = Object.fromEntries(Object.entries(buildShinyDexReqs(metas, builds) ?? {})
    .map(([region, percent]) => [region, percent / 10]));
  const env = { ...buildZoneEnv(spec), bossOnly: true, shinyDex };
  const team = ids.map((id, i) => ({
    id, level: 100, reg: spec.region, rank: builds[i].r, shiny: builds[i].s,
    ...(builds[i].t ? { taste: makeTasteObj(metas[i], builds[i].t) } : {}),
  }));
  const zoneAttempt = Boolean(spec.chroma) || !elite || isCaptureRaid(zone, elite, spec);
  const request = { mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite, chroma: spec.chroma,
    ...(spec.mcap ? { mcap: true } : {}), zoneAttempt, team, env };
  await eng.runOnce(request, seeds[0], false);
  const results = seeds.map(seed => {
    applyTeamToState(ids, metas, builds, spec.region, zone.id);
    return runFastSingleBattle(zone, spec, elite, ids.length, seed);
  });
  return { request, results };
}

if (parentPort) {
  parentPort.on('message', async (task) => {
    if (task.repeatTask) return;
    try {
      const result = await handleSolveAndPruneBucket(task.kind?.endsWith("-normal") ? { ...task, elite: 0 } : task);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } catch (err) {
      parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
    }
  });
}
