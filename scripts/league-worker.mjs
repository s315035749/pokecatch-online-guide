/**
 * 六地区联盟精英挑战（I~V 阶）「多阵容 squads + 多档位 variants + 100 局固定种子终验 + 17 档口味」求解 Worker
 *
 * 原版规则（cache/app.js v0.6.01）：
 * 1. 联盟精英路径每队最多 1 只传说或幻兽、最多 1 只 Mega（遵守 oneSpecies / candyFamily / FORMS.single / TEAM_APART），推荐配队中传说与幻兽锁非闪；
 * 2. 全 6 区合法通池（#1~#721 终极形态与 50 只 Mega，排除世界 Boss 阿尔宙斯 #493、未知图腾 #201 与特别皮卡丘/形态 >=90000）；
 * 3. 前四区（关都/城都/丰缘/神奥）连续 5 战、合众连续 6 战、卡洛斯连续 5 战，每战前全队自动复活回满并清除异常状态；
 * 4. 口味采用图鉴推荐方向（pokedex-full.json tasteRec.main，17 档单颗方块精确二分，含废攻 -20%）；
 * 5. 对每阶覆盖「0 传说 / 1 传说」「0 异色」「0 口味」「稳过 ≥80%」多套差异化阵容，双梯降配后经固定种子 100 局终验。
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

const TASTE_STEPS = tasteSteps(g.TASTES);
const MAX_TASTE_IDX = TASTE_STEPS.length - 1; // 17
const GEM_COST_BY_TIER = [100, 170, 340, 1000, 1000, 3000];
const REGION_INDEX = { kanto: 1, johto: 2, hoenn: 3, sinnoh: 4, unova: 5, kalos: 6 };

const signature = (ids, builds) => `${ids.join(',')}|${builds.map((b) => `${+Boolean(b.s)}:${b.s ? (b.sd || 0) : 0}:${b.t}:${b.r}`).join(',')}`;
const compKeyOf = (ids) => [...ids].sort((a, b) => a - b).join(',');
const probeCache = new Map();
const trialSeed = (regKey, elite, phase, trial) =>
  (((REGION_INDEX[regKey] || 9) * 5 + elite) * 1024 + phase * 256 + trial + 18000000);

// 全 6 区合法通池（#1~#721 终极形态与 Mega，排除阿尔宙斯与未知图腾/特别宝可梦）
const GLOBAL_POOL = [];
const LEGEND_SET = new Set();
const MYTHIC_OR_FUSION_SET = new Set();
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
      if (d.mythical || d.id > 1000) MYTHIC_OR_FUSION_SET.add(d.id);
    } else {
      NON_LEGEND_POOL.push(d.id);
    }
  }
}
const LEGAL_POOL_SET = new Set(GLOBAL_POOL);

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

function getMonMeta(id) {
  const dex = g.Game.DEX[id] || {};
  const st = dex.stats || { atk: 100, spa: 100 };
  const isLegend = Boolean(g.Game.isLegend?.(id) ?? (dex.legendary || dex.mythical));
  const isMega = Boolean(g.FORMS?.isMega?.(id));
  const mainOff = pokedexTasteMap.get(id) ?? (st.atk >= st.spa ? 'atk' : 'spa');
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

function applyTeamToState(ids, metas, rawBuilds, region) {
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
}

function runFastSingleLeague(regKey, elite, ids, metas, builds) {
  const G = g.Game;
  const Adv = g.Adventure;
  const adv = Adv.state;

  applyTeamToState(ids, metas, builds, regKey);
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
  let battlesWon = 0;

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
      if (ev.type === 'ko' && ev.side === 'player') {
        koCount++;
      }
      if (ev.type === 'victory' || ev.type === 'eliteWin') {
        battlesWon++;
      }
      if (ev.type === 'leagueEliteDone') {
        cleared = true;
        finished = true;
        break;
      }
      // N 的传说在击败时可能触发 fled(legend:true)，不判负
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
  return { cleared, totalTurns, ko: koCount, battlesWon };
}

function evalPassFast(regKey, elite, ids, metas, builds, runs = 20, minWins = 2) {
  const key = `${signature(ids, builds)}|${runs}:${minWins}`;
  if (probeCache.has(key)) return probeCache.get(key);
  const maxLosses = runs - minWins;
  let wins = 0;
  let losses = 0;
  for (let i = 0; i < runs; i++) {
    eng.setSeed(trialSeed(regKey, elite, 0, i));
    const r = runFastSingleLeague(regKey, elite, ids, metas, builds);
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

function evalFullFast(regKey, elite, ids, metas, builds, runs = FINAL_EVAL_RUNS, phase = 0) {
  let wins = 0;
  let totalTurns = 0;
  let totalKo = 0;
  for (let i = 0; i < runs; i++) {
    eng.setSeed(trialSeed(regKey, elite, phase, i));
    const r = runFastSingleLeague(regKey, elite, ids, metas, builds);
    if (r.cleared) wins++;
    totalTurns += r.totalTurns;
    totalKo += r.ko;
  }
  return {
    wins,
    runs,
    winRate: +(wins / runs * 100).toFixed(1),
    avgKo: +(totalKo / runs).toFixed(2),
    avgTurns: +(totalTurns / runs).toFixed(1)
  };
}

function getLeagueTrainers(regKey) {
  const chs = g.STORY.chaptersOf(regKey).filter((ci) => g.STORY.CHAPTERS[ci].league);
  return chs
    .map((ci) => g.STORY.CHAPTERS[ci].steps.find((st) => st.kind === 'gym'))
    .filter(Boolean);
}

function scoreCandidatesForLeague(regKey, anchorTailOnly = false) {
  const G = g.Game;
  const trainers = getLeagueTrainers(regKey);
  const usedTrainers = anchorTailOnly ? trainers.slice(-2) : trainers;
  const foes = [];
  for (const tr of usedTrainers) {
    const w = (tr.power || 1) * (tr.champion ? 1.5 : 1.0);
    for (const [fid] of tr.team || []) {
      const fDex = G.DEX[fid];
      if (!fDex) continue;
      const fMon = G.makeMon(fid, 100, { shiny: false });
      foes.push({ fDex, fMon, fst: G.statsOf(fMon), weight: w / (tr.team?.length || 6) });
    }
  }

  const scoreOne = (id) => {
    const dex = G.DEX[id];
    if (!dex) return -1;
    const isLeg = LEGEND_SET.has(id);
    const mon = G.makeMon(id, 100, { shiny: !isLeg, rank: 2 });
    const mainOff = pokedexTasteMap.get(id) ?? (dex.stats?.atk >= dex.stats?.spa ? 'atk' : 'spa');
    mon.taste = { h: mainOff === 'atk' ? 'spa' : 'atk', up: { [mainOff]: TASTE_STEPS[MAX_TASTE_IDX].n }, sw: {}, n: MAX_TASTE_IDX - 1 };
    const st = G.statsOf(mon);

    let totalScore = 0;
    let totalW = 0;
    for (const { fDex, fMon, fst, weight } of foes) {
      const myMove = G.bestMoveAgainst(mon, fDex.types);
      const foeMove = G.bestMoveAgainst(fMon, dex.types);
      const myOff = myMove.cat === 'phys' ? st.atk : st.spa;
      const foeDef = myMove.cat === 'phys' ? fst.def : fst.spd;
      let myEff = 1;
      for (const t of fDex.types) myEff *= g.TYPE_CHART[myMove.type]?.[t] ?? 1;
      const myStab = dex.types.includes(myMove.type) ? 1.5 : 1;
      const myDps = (myMove.power || 40) * ((myMove.acc || 100) / 100) * myStab * myEff * (myOff / Math.max(1, foeDef));

      const foeOff = foeMove.cat === 'phys' ? fst.atk : fst.spa;
      const myDef = foeMove.cat === 'phys' ? st.def : st.spd;
      let foeEff = 1;
      for (const t of dex.types) foeEff *= g.TYPE_CHART[foeMove.type]?.[t] ?? 1;
      const foeStab = fDex.types.includes(foeMove.type) ? 1.5 : 1;
      const foeDps = Math.max(1, (foeMove.power || 40) * ((foeMove.acc || 100) / 100) * foeStab * foeEff * (foeOff / Math.max(1, myDef)));

      const surv = st.hp / foeDps;
      const s = myDps * Math.pow(Math.max(0.1, surv), 0.72) * (st.spe >= fst.spe ? 1.08 : 1.0);
      totalScore += s * weight;
      totalW += weight;
    }
    return totalW > 0 ? totalScore / totalW : -1;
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

function scoreCandidatesEmpiricalLeague(regKey, elite, statRankings) {
  const legSubset = statRankings.legRanked.slice(0, 12);
  const nonLegSubset = statRankings.nonLegRanked.slice(0, 30);

  const evalSolo = (id) => {
    const meta = getMonMeta(id);
    const build = { s: !meta.isLegend, t: MAX_TASTE_IDX, r: Math.min(5, elite + 2) };
    eng.setSeed(trialSeed(regKey, elite, 2, 0));
    const r = runFastSingleLeague(regKey, elite, [id], [meta], [build]);
    return (r.cleared ? 10 : r.battlesWon) * 100 + r.totalTurns;
  };

  const legRanked = legSubset
    .map((id) => ({ id, s: evalSolo(id) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);
  const nonLegRanked = nonLegSubset
    .map((id) => ({ id, s: evalSolo(id) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);

  return { legRanked, nonLegRanked };
}

function buildDiverseLeagueTeams(regKey, rankings = null, maxTeams = 30) {
  const DBG = Boolean(process.env.DEBUG_BENCH);
  if (DBG) console.log(`[DBG ${regKey}] BDLT start rankings=${Boolean(rankings)}`);
  const allR = rankings || scoreCandidatesForLeague(regKey, false);
  if (DBG) console.log(`[DBG ${regKey}] BDLT allR leg=${allR.legRanked.length} non=${allR.nonLegRanked.length}`);
  const tailR = rankings || scoreCandidatesForLeague(regKey, true);
  if (DBG) console.log(`[DBG ${regKey}] BDLT tailR ok`);
  const stdAllLeg = allR.legRanked.filter((id) => !MYTHIC_OR_FUSION_SET.has(id));
  const stdTailLeg = tailR.legRanked.filter((id) => !MYTHIC_OR_FUSION_SET.has(id));

  const seenSig = new Set();
  const teams = [];

  const canAddTo = (picked, id) => {
    if (picked.includes(id)) return false;
    const isMega = Boolean(g.FORMS?.isMega?.(id));
    if (isMega && picked.some((p) => g.FORMS?.isMega?.(p))) return false;
    if (LEGEND_SET.has(id) && picked.some((p) => LEGEND_SET.has(p))) return false;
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
    if (teams.length >= maxTeams || ids.length !== 6) return;
    if (!isTeamLegal(g, ids, LEGAL_POOL_SET)) return;
    if (ids.filter((id) => LEGEND_SET.has(id)).length > 1) return;
    const sig = compKeyOf(ids);
    if (seenSig.has(sig)) return;
    seenSig.add(sig);
    teams.push(ids);
  };

  const pickMix = (legList, nonList, legMax, skipLeg = new Set(), skipNon = new Set(), maxNonSameType = 6) => {
    const capLeg = Math.min(1, legMax);
    const arr = [];
    const nonTypeCnt = {};
    for (const lid of legList) {
      if (arr.length >= capLeg) break;
      if (skipLeg.has(lid)) continue;
      if (canAddTo(arr, lid)) arr.push(lid);
    }
    for (const nid of nonList) {
      if (arr.length >= 6) break;
      if (skipNon.has(nid)) continue;
      const t0 = g.Game.DEX[nid]?.types?.[0] || 'normal';
      if ((nonTypeCnt[t0] || 0) >= maxNonSameType) continue;
      if (canAddTo(arr, nid)) {
        arr.push(nid);
        nonTypeCnt[t0] = (nonTypeCnt[t0] || 0) + 1;
      }
    }
    return arr;
  };

  const nonMegaAll = allR.nonLegRanked.filter((id) => !g.FORMS?.isMega?.(id));
  const nonMegaTail = tailR.nonLegRanked.filter((id) => !g.FORMS?.isMega?.(id));
  const topNon = nonMegaAll.slice(0, 18);

  // 1. 纯 0 传说队伍（无 Mega + 含 1 Mega + 轮换禁用 + 彩虹属性，确保无神兽与无 Mega 石玩家均有方案）
  tryPush(pickMix(allR.legRanked, nonMegaAll, 0));
  tryPush(pickMix(allR.legRanked, allR.nonLegRanked, 0));
  tryPush(pickMix(tailR.legRanked, nonMegaTail, 0));
  tryPush(pickMix(tailR.legRanked, tailR.nonLegRanked, 0));
  for (let skipIdx = 0; skipIdx < Math.min(4, topNon.length); skipIdx++) {
    tryPush(pickMix(allR.legRanked, nonMegaAll, 0, new Set(), new Set([topNon[skipIdx]])));
  }
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
    if (topNon[a] && topNon[b]) {
      tryPush(pickMix(allR.legRanked, nonMegaAll, 0, new Set(), new Set([topNon[a], topNon[b]])));
    }
  }
  tryPush(pickMix(allR.legRanked, nonMegaAll, 0, new Set(), new Set(), 1));
  tryPush(pickMix(allR.legRanked, allR.nonLegRanked, 0, new Set(), new Set(), 2));

  // 2. 限 1 传说队伍（v0.6.01 全六区上限为 1 只传说/幻兽，覆盖多核 + 无 Mega / 含 Mega 搭配）
  for (const lid of allR.legRanked.slice(0, 6)) {
    tryPush(pickMix([lid], nonMegaAll, 1));
    tryPush(pickMix([lid], allR.nonLegRanked, 1));
  }
  for (const lid of stdAllLeg.slice(0, 4)) {
    tryPush(pickMix([lid], nonMegaAll, 1));
    tryPush(pickMix([lid], tailR.nonLegRanked, 1));
  }
  for (const lid of stdTailLeg.slice(0, 3)) {
    tryPush(pickMix([lid], nonMegaTail, 1));
  }
  tryPush(pickMix(allR.legRanked, nonMegaAll, 1, new Set(), new Set([topNon[0]])));
  tryPush(pickMix(allR.legRanked, nonMegaAll, 1, new Set(), new Set(), 1));
  tryPush(pickMix(stdAllLeg, allR.nonLegRanked, 1, new Set(), new Set(), 2));

  return teams.slice(0, maxTeams);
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

function peelTeamByCost(regKey, elite, ids, metas, startBuilds, runs, minWins, recordEntry = null) {
  let builds = cloneBuilds(startBuilds);
  const tryCommit = (nb) => {
    if (evalPassFast(regKey, elite, ids, metas, nb, runs, minWins)) {
      builds = nb;
      return true;
    }
    return false;
  };

  if (builds.slice(3).some((b) => b.r > 0 || b.s || b.t > 0)) {
    tryCommit(builds.map((b, i) => (i >= 3 ? { s: false, t: 0, r: 0 } : { ...b })));
  }
  for (let idx = ids.length - 1; idx >= 0; idx--) {
    const b = builds[idx];
    if (b.r === 0 && !b.s && b.t === 0) continue;
    tryCommit(builds.map((x, i) => (i === idx ? { s: false, t: 0, r: 0 } : { ...x })));
  }

  const bigOps = [];
  for (let idx = 0; idx < ids.length; idx++) {
    if (builds[idx].r > 0) bigOps.push({ idx, kind: 'r', unitSave: metas[idx].gemCost * 10 });
    if (builds[idx].s) bigOps.push({ idx, kind: 's', unitSave: 1200 });
  }
  bigOps.sort((a, b) => b.unitSave - a.unitSave || b.idx - a.idx);

  if (builds.filter((b, i) => !metas[i].isLegend && b.r > 0).length > 1) {
    tryCommit(builds.map((b, i) => (!metas[i].isLegend ? { ...b, r: 0 } : { ...b })));
  }

  for (const op of bigOps) {
    if (op.kind === 's') {
      if (!builds[op.idx].s) continue;
      if (tryCommit(builds.map((b, i) => (i === op.idx ? { ...b, s: false, sd: 0 } : { ...b }))) && recordEntry) {
        recordEntry(ids, metas, builds);
      }
    } else {
      const origR = builds[op.idx].r;
      if (origR <= 0) continue;
      if (tryCommit(builds.map((b, i) => (i === op.idx ? { ...b, r: 0 } : { ...b })))) {
        if (recordEntry) recordEntry(ids, metas, builds);
        continue;
      }
      if (origR === 1) continue;
      let lo = 1;
      let hi = origR;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (evalPassFast(regKey, elite, ids, metas, builds.map((b, i) => (i === op.idx ? { ...b, r: mid } : { ...b })), runs, minWins)) {
          hi = mid;
        } else {
          lo = mid + 1;
        }
      }
      builds[op.idx].r = hi;
      if (recordEntry && hi < origR) recordEntry(ids, metas, builds);
    }
  }

  // 按地区二分最小化异色图鉴档位 sd (10 -> 1)
  for (const reg of REGION_ORDER) {
    const curSd = Math.max(0, ...builds.filter((b, i) => b.s && metas[i].sreg === reg).map((b) => b.sd || 0));
    if (curSd <= 1) continue;
    let lo = 1;
    let hi = curSd;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (evalPassFast(regKey, elite, ids, metas, builds.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: mid } : { ...b })), runs, minWins)) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    builds = builds.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: hi } : { ...b }));
  }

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
    let lo = 2;
    let hi = curT;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (evalPassFast(regKey, elite, ids, metas, builds.map((b, i) => (i === idx ? { ...b, t: mid } : { ...b })), runs, minWins)) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    builds[idx].t = hi;
  }

  return builds;
}

function fastPeelTeam(regKey, elite, ids, metas, startBuilds, runs, minWins) {
  let builds = cloneBuilds(startBuilds);
  const tryCommit = (nb) => {
    if (evalPassFast(regKey, elite, ids, metas, nb, runs, minWins)) {
      builds = nb;
      return true;
    }
    return false;
  };

  if (builds.slice(3).some((b) => b.r > 0 || b.s || b.t > 0)) {
    if (!tryCommit(builds.map((b, i) => (i >= 3 ? { s: false, t: 0, r: 0 } : { ...b })))) {
      if (!tryCommit(builds.map((b, i) => (i >= 4 ? { s: false, t: 0, r: 0 } : { ...b })))) {
        tryCommit(builds.map((b, i) => (i === 5 ? { s: false, t: 0, r: 0 } : { ...b })));
      }
    }
  }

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

  if (builds.some((b) => b.s)) {
    if (!tryCommit(builds.map((b) => ({ ...b, s: false, sd: 0 })))) {
      for (const reg of REGION_ORDER) {
        const curSd = Math.max(0, ...builds.filter((b, i) => b.s && metas[i].sreg === reg).map((b) => b.sd || 0));
        if (curSd <= 1) continue;
        let lo = 1;
        let hi = curSd;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (evalPassFast(regKey, elite, ids, metas, builds.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: mid } : { ...b })), runs, minWins)) {
            hi = mid;
          } else {
            lo = mid + 1;
          }
        }
        builds = builds.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: hi } : { ...b }));
      }
    }
  }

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
    .filter((entry) => entry._wins >= minWins)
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
    const idx = Math.round((step * (frontier.length - 1)) / (maxCount - 1));
    pickIdx.add(idx);
  }
  return [...pickIdx].sort((a, b) => a - b).slice(0, maxCount).map((i) => frontier[i]);
}

function buildParetoTop10(entries) {
  const hasTwo = entries.some((e) => e._wins >= 2);
  const frontier = buildParetoFrontier(entries, hasTwo ? 2 : 1);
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

  const noShinyFrontier = sampleFrontier(buildParetoFrontier(chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.s === 0)), minWins), 3);
  const noTasteFrontier = sampleFrontier(buildParetoFrontier(chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.t === 0)), minWins), 2);
  const noRankFrontier = sampleFrontier(buildParetoFrontier(chosenOrderEntries.filter((e) => e.monBuilds.every((b) => b.r === 0)), minWins), 1);
  const allFrontier = sampleFrontier(buildParetoFrontier(chosenOrderEntries, minWins), 3);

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
    legendCount: sample.legendCount,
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
        return a.minCostScore - b.minCostScore || a.legendCount - b.legendCount || b.maxWinRate - a.maxWinRate;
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

  // 1. 必保席位：全局最低首通 / 0 传说最低 / 0 传说+0 异色 / 0 传说稳过 / 1~2 传说最低 / 0 异色最低 / 0 异色稳过 / 全局最高胜率稳过
  addSquad(allSquads.find((s) => s.compKey === bestCompKey));

  const bestZeroLeg = allSquads
    .filter((s) => s.isZeroLegend)
    .sort((a, b) => a.minCostScore - b.minCostScore || b.maxWinRate - a.maxWinRate)[0];
  addSquad(bestZeroLeg);

  const bestBothZero = allSquads
    .filter((s) => s.isZeroLegend && s.hasZeroShiny)
    .sort((a, b) => (a.minNoShinyCostScore ?? a.minCostScore) - (b.minNoShinyCostScore ?? b.minCostScore) || b.maxWinRate - a.maxWinRate)[0];
  addSquad(bestBothZero);

  const bestZeroLegSteady = allSquads
    .filter((s) => s.isZeroLegend && s.maxWinRate >= 80)
    .sort((a, b) => {
      const ca = a.variants.find((v) => v.winRate >= 80).costScore;
      const cb = b.variants.find((v) => v.winRate >= 80).costScore;
      return ca - cb || b.maxWinRate - a.maxWinRate;
    })[0];
  addSquad(bestZeroLegSteady);

  const bestLowLeg = allSquads
    .filter((s) => s.legendCount === 1)
    .sort((a, b) => a.minCostScore - b.minCostScore || b.maxWinRate - a.maxWinRate)[0];
  addSquad(bestLowLeg);

  const bestNoShiny = allSquads
    .filter((s) => s.hasZeroShiny)
    .sort((a, b) => (a.minNoShinyCostScore ?? a.minCostScore) - (b.minNoShinyCostScore ?? b.minCostScore) || a.legendCount - b.legendCount || b.maxWinRate - a.maxWinRate)[0];
  addSquad(bestNoShiny);

  const bestSteadyNoShiny = allSquads
    .filter((s) => s.variants.some((v) => v.isZeroShiny && v.winRate >= 80))
    .sort((a, b) => {
      const ca = a.variants.find((v) => v.isZeroShiny && v.winRate >= 80).costScore;
      const cb = b.variants.find((v) => v.isZeroShiny && v.winRate >= 80).costScore;
      return ca - cb || a.legendCount - b.legendCount || b.maxWinRate - a.maxWinRate;
    })[0];
  addSquad(bestSteadyNoShiny);

  const bestSteadyAny = allSquads
    .filter((s) => s.maxWinRate >= 80)
    .sort((a, b) => {
      const ca = a.variants.find((v) => v.winRate >= 80).costScore;
      const cb = b.variants.find((v) => v.winRate >= 80).costScore;
      return ca - cb || a.legendCount - b.legendCount || b.maxWinRate - a.maxWinRate;
    })[0];
  addSquad(bestSteadyAny);

  // 2. MMR 多样性贪心补足至 maxSquads：兼顾成本质量、少传说、0 异色、0 传说与成员差异化
  const costs = allSquads.map((s) => s.minCostScore);
  const minC = Math.min(...costs);
  const spanC = Math.max(1000, Math.max(...costs) - minC);

  while (picked.length < maxSquads) {
    let bestCand = null;
    let bestScore = -Infinity;
    const zeroLegCount = picked.filter((s) => s.isZeroLegend).length;
    const lowLegCount = picked.filter((s) => s.legendCount <= 2).length;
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
      const nsBonus = s.hasZeroShiny ? (zeroShinyCount < 4 ? 0.85 : 0.35) : 0;
      const zlBonus = s.isZeroLegend ? (zeroLegCount < 2 ? 0.85 : 0.25) : s.legendCount <= 2 && lowLegCount < 3 ? 0.45 : 0;
      const legPenalty = s.legendCount * 0.06;
      const score = 2.0 - costNorm * 1.1 + wrBonus + nsBonus + zlBonus - legPenalty - (maxOverlap / 6) * 2.15 - avgFreq * 0.35;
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
      const aScore = a.minCostScore + a.legendCount * 150 - (a.isZeroLegend ? 2200 : 0) - (a.hasZeroShiny ? 2500 : 0) - (a.maxWinRate >= 80 ? 1500 : 0);
      const bScore = b.minCostScore + b.legendCount * 150 - (b.isZeroLegend ? 2200 : 0) - (b.hasZeroShiny ? 2500 : 0) - (b.maxWinRate >= 80 ? 1500 : 0);
      return aScore - bScore || a.legendCount - b.legendCount || b.maxWinRate - a.maxWinRate;
    })
    .map((s, idx) => ({ ...s, rank: idx + 1 }));
}

async function handleSolveLeagueBucket(task) {
  const { region: regKey, elite, existingTop10 = [], existingSquads = [] } = task;
  const DBG = Boolean(process.env.DEBUG_BENCH);
  const tStart = Date.now();
  probeCache.clear();

  const statRankings = scoreCandidatesForLeague(regKey, false);
  if (DBG) console.log(`[DBG ${regKey}:E${elite}] statRankings +${Date.now() - tStart}ms`);
  const candidates = [];
  const candSigSet = new Set();
  const pushCand = (ids) => {
    if (!ids || ids.length !== 6) return;
    if (!isTeamLegal(g, ids, LEGAL_POOL_SET)) return;
    if (ids.filter((id) => LEGEND_SET.has(id)).length > 1) return;
    const sig = compKeyOf(ids);
    if (!candSigSet.has(sig)) {
      candSigSet.add(sig);
      candidates.push(ids);
    }
  };
  for (const t of existingTop10) pushCand(t.ids);
  for (const s of existingSquads) pushCand(s.ids);
  for (const ids of buildDiverseLeagueTeams(regKey, null, 30)) {
    if (candidates.length >= 32) break;
    pushCand(ids);
  }
  if (DBG) console.log(`[DBG ${regKey}:E${elite}] built ${candidates.length} candidates +${Date.now() - tStart}ms`);

  const initTeam = candidates[0].map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: regKey }));
  await eng.runOnce(
    { mode: 'league', target: regKey, tier: elite, team: initTeam, env: {} },
    310000 + (REGION_INDEX[regKey] || 9) * 97 + elite * 521,
    false
  );
  g.Game.gainXp = () => {};
  if (g.Adventure.tryCapture) g.Adventure.tryCapture = () => false;

  const verified = new Map();
  const evalAndPush = (ids, metas, builds) => {
    const key = signature(ids, builds);
    if (!verified.has(key)) {
      const vr = evalFullFast(regKey, elite, ids, metas, builds, FINAL_EVAL_RUNS, 0);
      verified.set(key, finalizeEntry(ids, metas, builds, vr));
    }
    return verified.get(key);
  };
  const recordEntryQuick = (ids, metas, builds) => {
    const key = signature(ids, builds);
    if (!verified.has(key)) {
      const vr = evalFullFast(regKey, elite, ids, metas, builds, FINAL_EVAL_RUNS, 0);
      if (vr.wins >= 1) verified.set(key, finalizeEntry(ids, metas, builds, vr));
    }
  };

  // 复验已有帕累托/多阵容前 2 档作热启动种子（按 v0.6.01 规则剔除 >1 传说或非法队伍）
  for (const team of existingTop10.slice(0, 2)) {
    if (!isTeamLegal(g, team.ids, LEGAL_POOL_SET)) continue;
    if (team.ids.filter((id) => LEGEND_SET.has(id)).length > 1) continue;
    const metas = team.ids.map(getMonMeta);
    const builds = (team.monBuilds || []).map((b, slot) => ({
      s: !metas[slot].isLegend && Boolean(b.s) && (b.sd || 0) > 0,
      sd: !metas[slot].isLegend && Boolean(b.s) ? (b.sd || 0) : 0,
      t: b.t || 0,
      r: b.r || 0
    }));
    evalAndPush(team.ids, metas, builds);
  }
  for (const sq of existingSquads.slice(0, 2)) {
    if (!isTeamLegal(g, sq.ids, LEGAL_POOL_SET)) continue;
    if (sq.ids.filter((id) => LEGEND_SET.has(id)).length > 1) continue;
    const metas = sq.ids.map(getMonMeta);
    for (const v of (sq.variants || []).slice(0, 1)) {
      const builds = v.monBuilds.map((b, slot) => ({
        s: !metas[slot].isLegend && Boolean(b.s) && (b.sd || 0) > 0,
        sd: !metas[slot].isLegend && Boolean(b.s) ? (b.sd || 0) : 0,
        t: b.t || 0,
        r: b.r || 0
      }));
      evalAndPush(sq.ids, metas, builds);
    }
  }

  const bsearchLadder = (ids, metas, ladder, loInit, hiInit, runs, minWins) => {
    if (!evalPassFast(regKey, elite, ids, metas, makeLadderBuilds(metas, ladder[hiInit]), runs, minWins)) {
      return -1;
    }
    let lo = loInit;
    let hi = hiInit;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (evalPassFast(regKey, elite, ids, metas, makeLadderBuilds(metas, ladder[mid]), runs, minWins)) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    return hi;
  };

  const probeCandidate = (ids) => {
    const metas = ids.map(getMonMeta);
    const compKey = compKeyOf(ids);
    const legendCount = ids.filter((id) => LEGEND_SET.has(id)).length;
    const isZeroLegend = legendCount === 0;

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
    if (DBG) console.log(`[DBG ${regKey}:E${elite}] probe ${ids.join(',')} ns=${nsFirst}/${nsSteady} sh=${shFirst}/${shSteady} +${Date.now() - tStart}ms`);
    return { ids, metas, compKey, legendCount, isZeroLegend, nsFirst, nsSteady, shFirst, shSteady, bestFirst };
  };

  let probed = candidates.map(probeCandidate).filter((p) => p.nsFirst !== -1 || p.shFirst !== -1);
  if (DBG) console.log(`[DBG ${regKey}:E${elite}] probed=${probed.length}/${candidates.length} +${Date.now() - tStart}ms`);

  // 若 0 传说可通不足 2 套、1 传说不足 2 套或 0 异色可通不足 2 套，启用实测单挑联盟混编补充
  const needEmpirical =
    probed.filter((p) => p.isZeroLegend).length < 2 ||
    probed.filter((p) => p.legendCount === 1).length < 2 ||
    probed.filter((p) => p.nsFirst !== -1).length < 2 ||
    probed.length < 6;

  if (needEmpirical) {
    const empRankings = scoreCandidatesEmpiricalLeague(regKey, elite, statRankings);
    if (DBG) console.log(`[DBG ${regKey}:E${elite}] empRankings +${Date.now() - tStart}ms`);
    const empTeams = buildDiverseLeagueTeams(regKey, empRankings, 18);
    for (const ids of empTeams) {
      const sig = compKeyOf(ids);
      if (!candSigSet.has(sig)) {
        candSigSet.add(sig);
        const r = probeCandidate(ids);
        if (r.nsFirst !== -1 || r.shFirst !== -1) probed.push(r);
      }
    }
    if (DBG) console.log(`[DBG ${regKey}:E${elite}] after emp probed=${probed.length} +${Date.now() - tStart}ms`);
  }

  // MMR 多样性初选最多 6 套差异化阵容（叠加历史复用与深度下探仍可涵盖 6~8 套完整维度）
  const TARGET_SHORTLIST = 6;
  const shortlist = [];
  const shortKeys = new Set();
  const shortFreq = new Map();
  const pushShort = (p) => {
    if (!p || shortKeys.has(p.compKey) || shortlist.length >= TARGET_SHORTLIST) return;
    shortKeys.add(p.compKey);
    shortlist.push(p);
    for (const id of p.ids) shortFreq.set(id, (shortFreq.get(id) || 0) + 1);
  };

  pushShort(
    probed
      .slice()
      .sort((a, b) => a.bestFirst - b.bestFirst || a.legendCount - b.legendCount)[0]
  );
  pushShort(
    probed
      .filter((p) => p.isZeroLegend)
      .sort((a, b) => a.bestFirst - b.bestFirst)[0]
  );
  pushShort(
    probed
      .filter((p) => p.isZeroLegend && p.nsFirst !== -1)
      .sort((a, b) => a.nsFirst - b.nsFirst || (a.nsSteady === -1 ? 99 : a.nsSteady) - (b.nsSteady === -1 ? 99 : b.nsSteady))[0]
  );
  pushShort(
    probed
      .filter((p) => p.legendCount === 1)
      .sort((a, b) => a.bestFirst - b.bestFirst)[0]
  );
  pushShort(
    probed
      .filter((p) => p.nsFirst !== -1)
      .sort((a, b) => a.nsFirst - b.nsFirst || a.legendCount - b.legendCount)[0]
  );
  pushShort(
    probed
      .filter((p) => p.nsSteady !== -1)
      .sort((a, b) => a.nsSteady - b.nsSteady || a.legendCount - b.legendCount)[0]
  );
  pushShort(
    probed
      .filter((p) => p.shSteady !== -1)
      .sort((a, b) => a.shSteady - b.shSteady || a.legendCount - b.legendCount)[0]
  );

  while (shortlist.length < TARGET_SHORTLIST) {
    let bestP = null;
    let bestSc = -Infinity;
    const zlCnt = shortlist.filter((s) => s.isZeroLegend).length;
    const lowLCnt = shortlist.filter((s) => s.legendCount === 1).length;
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
        (p.isZeroLegend && zlCnt < 3 ? 0.9 : p.legendCount === 1 && lowLCnt < 3 ? 0.5 : 0) -
        p.legendCount * 0.08 -
        (maxOv / 6) * 2.35 -
        avgF * 0.4;
      if (sc > bestSc) {
        bestSc = sc;
        bestP = p;
      }
    }
    if (!bestP) break;
    pushShort(bestP);
  }

  const bestZeroLegSi = shortlist.findIndex((p) => p.isZeroLegend);
  // 对每套入选阵容走「全队 0 异色 + 含闪 + 全队 0 口味」三路径降配与 100 局固定种子终验
  for (let si = 0; si < shortlist.length; si++) {
    if (DBG) console.log(`[DBG ${regKey}:E${elite}] shortlist[${si}/${shortlist.length}] +${Date.now() - tStart}ms`);
    const p = shortlist[si];
    const { ids, metas } = p;
    const isPrioritySquad = si === 0 || si === bestZeroLegSi;
    const useFine = si === 0 || si === bestZeroLegSi;
    const peelFn = (startB, r, mw) =>
      useFine ? peelTeamByCost(regKey, elite, ids, metas, startB, r, mw) : fastPeelTeam(regKey, elite, ids, metas, startB, r, mw);
    let bestNsWr = 0;
    let lowEntry = null;

    // 4a. 0 异色路径
    if (p.nsFirst !== -1) {
      if (p.nsFirst === 0) {
        lowEntry = evalAndPush(ids, metas, makeLadderBuilds(metas, NO_SHINY_LADDER[0]));
      } else {
        const startLow = makeLadderBuilds(metas, NO_SHINY_LADDER[p.nsFirst]);
        const peeledLow = peelFn(startLow, useFine ? 8 : 6, 2);
        lowEntry = evalAndPush(ids, metas, peeledLow);
        if (lowEntry._wins < 2) {
          lowEntry = evalAndPush(ids, metas, startLow);
        }
      }
      if (lowEntry._wins >= 2) bestNsWr = Math.max(bestNsWr, lowEntry.winRate);

      if (bestNsWr < 80 && (p.nsSteady !== -1 || isPrioritySquad || si <= 2)) {
        const steadyLi = p.nsSteady !== -1 ? p.nsSteady : NO_SHINY_LADDER.length - 1;
        const steadyStart = makeLadderBuilds(metas, NO_SHINY_LADDER[steadyLi]);
        let highEntry = null;
        if (evalPassFast(regKey, elite, ids, metas, steadyStart, 8, 7)) {
          const peeledHigh = fastPeelTeam(regKey, elite, ids, metas, steadyStart, 8, 7);
          highEntry = evalAndPush(ids, metas, peeledHigh);
          if (highEntry.winRate < 80) {
            const rawSteady = evalAndPush(ids, metas, steadyStart);
            if (rawSteady.winRate > highEntry.winRate) highEntry = rawSteady;
          }
        } else {
          highEntry = evalAndPush(ids, metas, steadyStart);
        }
        if (highEntry?._wins >= 2) bestNsWr = Math.max(bestNsWr, highEntry.winRate);
      }
    }

    // 4b. 含非传说闪路径（仅当 0 异色无解或高优/可稳过 80% 时补充）
    if (p.shFirst !== -1) {
      if (p.nsFirst === -1) {
        const shLadderStart = makeLadderBuilds(metas, LEGAL_LADDER[p.shFirst]);
        const peeledShLow = peelFn(shLadderStart, useFine ? 8 : 6, 2);
        const shLowEntry = evalAndPush(ids, metas, peeledShLow);
        if (shLowEntry._wins < 2) evalAndPush(ids, metas, shLadderStart);
      }

      if (bestNsWr < 80 && ((p.shSteady !== -1 && (isPrioritySquad || si <= 2)) || p.nsFirst === -1)) {
        const shSteadyLi = p.shSteady !== -1 ? p.shSteady : LEGAL_LADDER.length - 1;
        const shSteadyStart = makeLadderBuilds(metas, LEGAL_LADDER[shSteadyLi]);
        if (evalPassFast(regKey, elite, ids, metas, shSteadyStart, 8, 7)) {
          const peeledShHigh = fastPeelTeam(regKey, elite, ids, metas, shSteadyStart, 8, 7);
          const shHigh = evalAndPush(ids, metas, peeledShHigh);
          if (shHigh.winRate < 80) evalAndPush(ids, metas, shSteadyStart);
        } else {
          evalAndPush(ids, metas, shSteadyStart);
        }
      }
    }

    // 4c. 补探「全队 0 口味 + 0 异色」路径
    const lowAlreadyZeroTaste = Boolean(lowEntry && lowEntry._wins >= 2 && lowEntry.monBuilds.every((b) => b.t === 0));
    if ((isPrioritySquad || si <= 1) && (!lowAlreadyZeroTaste || lowEntry.winRate < 80)) {
      const ntFirst = lowAlreadyZeroTaste
        ? lowEntry.monBuilds.reduce((mx, b) => Math.max(mx, b.r), 0)
        : bsearchLadder(ids, metas, NO_TASTE_NS_LADDER, 0, NO_TASTE_NS_LADDER.length - 1, 6, 1);
      if (ntFirst !== -1) {
        let ntLow = lowAlreadyZeroTaste ? lowEntry : null;
        if (!ntLow) {
          const ntStartLow = makeLadderBuilds(metas, NO_TASTE_NS_LADDER[ntFirst]);
          const ntPeeledLow = ntFirst === 0 ? ntStartLow : fastPeelTeam(regKey, elite, ids, metas, ntStartLow, 6, 2);
          ntLow = evalAndPush(ids, metas, ntPeeledLow);
          if (ntLow._wins < 2) ntLow = evalAndPush(ids, metas, ntStartLow);
        }
        if (ntLow.winRate < 80 && isPrioritySquad) {
          const ntSteady = bsearchLadder(ids, metas, NO_TASTE_NS_LADDER, ntFirst, NO_TASTE_NS_LADDER.length - 1, 6, 5);
          if (ntSteady !== -1) {
            const ntStartHi = makeLadderBuilds(metas, NO_TASTE_NS_LADDER[ntSteady]);
            const ntPeeledHi = fastPeelTeam(regKey, elite, ids, metas, ntStartHi, 8, 7);
            const ntHi = evalAndPush(ids, metas, ntPeeledHi);
            if (ntHi.winRate < 80) evalAndPush(ids, metas, ntStartHi);
          }
        }
      }
    }
  }

  if (DBG) console.log(`[DBG ${regKey}:E${elite}] before deepSeeds verified=${verified.size} +${Date.now() - tStart}ms`);
  // 对全局榜首与最优 0 传说队再做一轮深度单阶下探（避免漏掉非闪/低阶过渡档）
  const frontier = () => buildParetoTop10([...verified.values()]);
  const deepSeeds = [];
  const f0 = frontier()[0];
  if (f0) deepSeeds.push(f0);
  const zeroLegBest = [...verified.values()]
    .filter((e) => e._wins >= 2 && e.isZeroLegend)
    .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate)[0];
  if (zeroLegBest && compKeyOf(zeroLegBest.ids) !== compKeyOf(f0?.ids || [])) deepSeeds.push(zeroLegBest);

  for (const seed of deepSeeds) {
    if (seed.costScore === 0) continue;
    const { ids } = seed;
    const metas = ids.map(getMonMeta);
    let cur = seed.monBuilds.map(({ s, sd, t, r }, i) => ({ s: !metas[i].isLegend && Boolean(s) && (sd || 0) > 0, sd: sd || 0, t, r }));
    if (cur.some((build) => build.s)) {
      const noShiny = cur.map((build) => ({ ...build, s: false, sd: 0 }));
      if (evalPassFast(regKey, elite, ids, metas, noShiny, 20, 2)) {
        cur = noShiny;
        evalAndPush(ids, metas, cur);
      }
    }
    const peeled = peelTeamByCost(regKey, elite, ids, metas, cur, 16, 2);
    evalAndPush(ids, metas, peeled);
  }

  const paretoList = frontier();
  const best = paretoList[0];
  if (!best) throw new Error(`首通终验无方案：${regKey}/E${elite}`);

  const hasTwoWins = [...verified.values()].some((e) => e._wins >= 2);
  const minWins = hasTwoWins ? 2 : 1;
  const byComp = new Map();
  for (const entry of verified.values()) {
    if (entry._wins < minWins) continue;
    const ck = compKeyOf(entry.ids);
    if (!byComp.has(ck)) byComp.set(ck, []);
    byComp.get(ck).push(entry);
  }
  const allSquads = [];
  for (const [ck, list] of byComp.entries()) {
    const sq = buildSquadFromEntries(ck, list, minWins);
    if (sq) allSquads.push(sq);
  }
  const squads = selectDiverseSquads(allSquads, compKeyOf(best.ids), MAX_SQUADS_PER_BUCKET);

  return {
    id: task.id,
    region: regKey,
    elite,
    bucket: {
      elite,
      minTierKey: best.tierKey,
      minTierLabel: best.tierLabel,
      minCostSummary: best.costSummary,
      minCostScore: best.costScore,
      top10: paretoList,
      squads
    }
  };
}

export { handleSolveLeagueBucket };

if (parentPort) {
  parentPort.on('message', async (task) => {
    try {
      const result = await handleSolveLeagueBucket(task);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } catch (err) {
      parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
    }
  });
}
