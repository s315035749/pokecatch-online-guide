/**
 * 六地区联盟精英挑战（I~V 阶）「多阵容 squads + 多档位 variants + 100 局固定种子终验 + 17 档口味」求解 Worker
 *
 * 原版规则：
 * 1. 联盟精英路径每队最多 1 只传说或幻兽、最多 1 只 Mega，推荐配队中传说与幻兽锁非闪；
 * 2. 全 6 区合法通池（#1~#721 终极形态与 50 只 Mega，排除世界 Boss 阿尔宙斯 #493、未知图腾 #201 与特别皮卡丘/形态 >=90000）；
 * 3. 前四区（关都/城都/丰缘/神奥）连续 5 战、合众连续 6 战、卡洛斯连续 5 战，每战前全队自动复活回满并清除异常状态；
 * 4. 口味采用图鉴推荐方向（pokedex-full.json tasteRec.main，17 档单颗方块精确二分，含废攻 -20%）；
 * 5. 按 v0.6.2 成本模型对入围阵容执行 8 轴降配，以固定种子 100 局终验。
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
const REGION_INDEX = { kanto: 1, johto: 2, hoenn: 3, sinnoh: 4, unova: 5, kalos: 6 };

const signature = (ids, builds) => `${ids.join(',')}|${builds.map((b) => `${+Boolean(b.s)}:${b.s ? (b.sd || 0) : 0}:${b.t}:${b.r}`).join(',')}`;
const compKeyOf = (ids) => [...ids].sort((a, b) => a - b).join(',');
const trialCache = new Map();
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
const isRngMega = (id) => g.FORMS.isMega(id) && !LEGEND_MEGA_IDS.has(id) && !GUARANTEED_MEGA_IDS.has(id);
const CATEGORIES = [
  { key: 'all', match: () => true },
  { key: 'zeroShiny', match: (e) => e.monBuilds.every((b) => !b.s) },
  { key: 'zeroLegend', match: (e) => e.isZeroLegend },
  { key: 'steady80', match: (e) => e.winRate >= 80 },
  { key: 'zeroTaste', match: (e) => e.monBuilds.every((b) => !b.t) },
  { key: 'zeroRank', match: (e) => e.monBuilds.every((b) => !b.r) },
  { key: 'noLegendMega', match: (e) => e.ids.every((id) => !LEGEND_MEGA_IDS.has(id)) },
  { key: 'noRngMega', match: (e) => e.ids.every((id) => !isRngMega(id)) }
];
const compareCost = (a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.avgKo - b.avgKo;

function makeAxisBuilds(metas, axis, rank) {
  return metas.map((meta) => {
    const s = axis.allowShiny && !meta.isLegend;
    return {
      s,
      sd: s ? MAX_SHINY_DEX_STEP : 0,
      t: axis.allowTaste ? MAX_TASTE_IDX : 0,
      r: axis.allowRank ? (R5_MILESTONE_MEGA_IDS.has(meta.id) ? 5 : rank) : 0
    };
  });
}

const metaCache = new Map();
function getMonMeta(id) {
  if (metaCache.has(id)) return metaCache.get(id);
  const dex = g.Game.DEX[id] || {};
  const st = dex.stats || { atk: 100, spa: 100 };
  const isLegend = Boolean(g.Game.isLegend?.(id) ?? (dex.legendary || dex.mythical));
  const isMega = Boolean(g.FORMS?.isMega?.(id));
  const mainOff = pokedexTasteMap.get(id) ?? (st.atk >= st.spa ? 'atk' : 'spa');
  const dump = mainOff === 'atk' ? 'spa' : 'atk';
  const flavorZh = mainOff === 'atk' ? '辣' : '涩';
  const actualGemCost = actualGemUnitOf(g, id);
  const baseRarityTier = baseRarityTierOf(g, id);
  const sreg = shinyDexRegionOf(g, id);
  const meta = { id, isLegend, isMega, actualGemCost, gemCost: actualGemCost, baseRarityTier, mainOff, dump, flavorZh, sreg };
  metaCache.set(id, meta);
  return meta;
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

function getTrials(regKey, elite, ids, metas, builds) {
  const key = signature(ids, builds);
  if (!trialCache.has(key)) trialCache.set(key, []);
  const results = trialCache.get(key);
  return (index) => {
    if (index === results.length) {
      eng.setSeed(trialSeed(regKey, elite, 0, index));
      results.push(runFastSingleLeague(regKey, elite, ids, metas, builds));
    }
    return results[index];
  };
}

function evalPassFast(regKey, elite, ids, metas, builds, runs, minWins) {
  const trial = getTrials(regKey, elite, ids, metas, builds);
  let wins = 0;
  for (let i = 0; i < runs; i++) {
    if (trial(i).cleared) wins++;
    if (wins >= minWins) return true;
    if (wins + runs - i - 1 < minWins) return false;
  }
  return false;
}

function evalFullFast(regKey, elite, ids, metas, builds) {
  const trial = getTrials(regKey, elite, ids, metas, builds);
  let wins = 0;
  let totalTurns = 0;
  let totalKo = 0;
  for (let i = 0; i < FINAL_EVAL_RUNS; i++) {
    const r = trial(i);
    if (r.cleared) wins++;
    totalTurns += r.totalTurns;
    totalKo += r.ko;
  }
  return {
    wins,
    runs: FINAL_EVAL_RUNS,
    winRate: +(wins / FINAL_EVAL_RUNS * 100).toFixed(1),
    avgKo: +(totalKo / FINAL_EVAL_RUNS).toFixed(2),
    avgTurns: +(totalTurns / FINAL_EVAL_RUNS).toFixed(1)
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
    const meta = getMonMeta(id);
    const rank = R5_MILESTONE_MEGA_IDS.has(id) ? 5 : 2;
    const mon = G.makeMon(id, 100, { shiny: false });
    mon.rank = rank;
    mon.taste = makeTasteObj(meta, MAX_TASTE_IDX);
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
    const investment = rankCost(meta, rank) + megaStoneCost(meta, false);
    return totalW > 0 ? (totalScore / totalW) / Math.pow(1 + investment / 10000, 0.25) : -1;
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
  const nonLegSubset = [...new Set([...statRankings.nonLegRanked.slice(0, 30), 55501])];

  const evalSolo = (id) => {
    const meta = getMonMeta(id);
    const r = R5_MILESTONE_MEGA_IDS.has(id) ? 5 : Math.min(5, elite + 2);
    const build = { s: false, t: MAX_TASTE_IDX, r };
    eng.setSeed(trialSeed(regKey, elite, 2, 0));
    const result = runFastSingleLeague(regKey, elite, [id], [meta], [build]);
    const investment = rankCost(meta, build.r) + megaStoneCost(meta, false);
    return ((result.cleared ? 10 : result.battlesWon) * 100 + result.totalTurns) / Math.pow(1 + investment / 10000, 0.25);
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

function buildDiverseLeagueTeams(regKey, rankings, maxTeams = 30, tailRankings = rankings) {
  const DBG = Boolean(process.env.DEBUG_BENCH);
  if (DBG) console.log(`[DBG ${regKey}] BDLT start rankings=${Boolean(rankings)}`);
  const allR = rankings;
  if (DBG) console.log(`[DBG ${regKey}] BDLT allR leg=${allR.legRanked.length} non=${allR.nonLegRanked.length}`);
  const tailR = tailRankings;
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
    const base = g.FORMS.baseOf(id);
    for (const p of picked) {
      if (g.FORMS.baseOf(p) === base) return false;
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

  const pickMix = (legList, nonList, legMax, skipLeg = new Set(), skipNon = new Set(), maxNonSameType = 6, forcedId) => {
    const capLeg = Math.min(1, legMax);
    const arr = forcedId ? [forcedId] : [];
    const nonTypeCnt = {};
    for (const lid of legList) {
      if (arr.filter((id) => LEGEND_SET.has(id)).length >= capLeg) break;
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

  const noRngAll = allR.nonLegRanked.filter((id) => !isRngMega(id));
  const nonMegaLegends = allR.legRanked.filter((id) => !LEGEND_MEGA_IDS.has(id));
  const guaranteedMega = noRngAll.find((id) => GUARANTEED_MEGA_IDS.has(id));
  const milestoneMega = noRngAll.find((id) => R5_MILESTONE_MEGA_IDS.has(id));
  for (const id of new Set([guaranteedMega, milestoneMega, 55501])) {
    if (!id) continue;
    tryPush(pickMix(nonMegaLegends, nonMegaAll, 0, new Set(), new Set(), 6, id));
    tryPush(pickMix(nonMegaLegends, nonMegaAll, 1, new Set(), new Set(), 6, id));
  }
  tryPush(pickMix(nonMegaLegends, noRngAll, 0));
  tryPush(pickMix(nonMegaLegends, noRngAll, 1));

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

function finalizeEntry(ids, metas, rawBuilds, vr) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  const costScore = evalTeamCostV2(metas, builds);
  const costSummary = formatTeamCostSummaryV2(metas, builds);
  const axisCode = axisCodeOf(builds);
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
    axisCode,
    axisLabel: AXIS_LABEL_BY_CODE[axisCode],
    ...(shinyDexReqs ? { shinyDexReqs } : {}),
    monBuilds,
    _wins: vr.wins
  };
}

function buildParetoFrontier(entries) {
  const sorted = entries
    .filter((entry) => entry._wins >= 2)
    .sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.legendCount - b.legendCount || a.avgKo - b.avgKo || a.avgTurns - b.avgTurns);

  const frontier = [];
  for (const item of sorted) {
    const previous = frontier.at(-1);
    if (!previous || (item.costScore > previous.costScore && item.winRate > previous.winRate)) frontier.push(item);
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
    costScore: entry.costScore,
    costSummary: entry.costSummary,
    axisCode: entry.axisCode,
    axisLabel: entry.axisLabel,
    ...(entry.shinyDexReqs ? { shinyDexReqs: entry.shinyDexReqs } : {}),
    isZeroShiny,
    isZeroTaste,
    isZeroRank,
    monBuilds: entry.monBuilds
  };
}

function buildSquadFromEntries(compKey, entries) {
  const sorted = entries.slice().sort(compareCost);
  const protectedEntries = new Set(CATEGORIES.map(({ match }) => sorted.find(match)));
  protectedEntries.delete(undefined);
  // The shared axis cap gives each axis a slot. Reserve the filter minima first.
  const selected = new Set([...protectedEntries, ...select8AxisVariants(entries, MAX_VARIANTS_PER_SQUAD)]);
  const variants = [...selected].slice(0, MAX_VARIANTS_PER_SQUAD).sort(compareCost)
    .map((e, idx) => toSquadVariant(e, idx + 1));
  const sample = sorted[0];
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

  addSquad(allSquads.find((s) => s.compKey === bestCompKey));
  for (const { key, match } of CATEGORIES) {
    if (key === 'all') continue;
    let winner;
    let minCost = Infinity;
    for (const sq of allSquads) {
      const v = sq.variants.find((variant) => match({ ...variant, ids: sq.ids, isZeroLegend: sq.isZeroLegend }));
      if (v && v.costScore < minCost) {
        minCost = v.costScore;
        winner = sq;
      }
    }
    addSquad(winner);
  }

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
  trialCache.clear();

  const statRankings = scoreCandidatesForLeague(regKey, false);
  if (DBG) console.log(`[DBG ${regKey}:E${elite}] statRankings +${Date.now() - tStart}ms`);
  const candidates = [];
  const candSigSet = new Set();
  const candidateOrder = new Map();
  const pushCand = (ids) => {
    if (!isTeamLegal(g, ids, LEGAL_POOL_SET) || ids.filter((id) => LEGEND_SET.has(id)).length > 1) return;
    const sig = compKeyOf(ids);
    if (!candSigSet.has(sig)) {
      candSigSet.add(sig);
      candidateOrder.set(sig, ids.join(','));
      candidates.push(ids);
    }
  };
  const tailRankings = scoreCandidatesForLeague(regKey, true);
  const generated = buildDiverseLeagueTeams(regKey, statRankings, 30, tailRankings);
  for (const entries of [existingTop10, existingSquads]) {
    for (const entry of entries) pushCand(entry.ids);
  }
  for (const ids of generated) {
    if (candidates.length >= 38) break;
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
  const evalAndPush = (ids, metas, rawBuilds) => {
    const builds = normalizeBuildsShiny(metas, rawBuilds);
    const key = signature(ids, builds);
    if (!verified.has(key)) {
      const vr = evalFullFast(regKey, elite, ids, metas, builds);
      verified.set(key, finalizeEntry(ids, metas, builds, vr));
    }
    return verified.get(key);
  };
  const usesCandidateOrder = (ids) => candidateOrder.get(compKeyOf(ids)) === ids.join(',');

  // 复验已有帕累托/多阵容前 2 档作热启动种子（按 v0.6.01 规则剔除 >1 传说或非法队伍）
  for (const team of existingTop10.slice(0, 2)) {
    if (!usesCandidateOrder(team.ids)) continue;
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
    if (!usesCandidateOrder(sq.ids)) continue;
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

  const probeCandidate = (ids) => {
    const metas = ids.map(getMonMeta);
    const isZeroLegend = metas.every((m) => !m.isLegend);
    const options = [];
    const probeRank = Math.min(5, elite + 1);
    for (const axis of AXIS_DEFS) {
      let monBuilds = makeAxisBuilds(metas, axis, probeRank);
      let canClear = evalPassFast(regKey, elite, ids, metas, monBuilds, 8, 1);
      let isSteady = canClear && evalPassFast(regKey, elite, ids, metas, monBuilds, 8, 7);
      const addOption = () => options.push({
        ids, isZeroLegend, monBuilds, axisCode: axis.code,
        winRate: isSteady ? 80 : 2, costScore: evalTeamCostV2(metas, monBuilds)
      });
      if (canClear) addOption();
      if (axis.allowRank && probeRank < 5 && !isSteady) {
        monBuilds = makeAxisBuilds(metas, axis, 5);
        canClear = evalPassFast(regKey, elite, ids, metas, monBuilds, 8, 1);
        isSteady = canClear && evalPassFast(regKey, elite, ids, metas, monBuilds, 8, 7);
        if (canClear) addOption();
      }
    }
    if (!options.length) return null;
    options.sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate);
    return { ids, metas, isZeroLegend, options };
  };

  const probed = candidates.map(probeCandidate).filter(Boolean);
  if (DBG) console.log(`[DBG ${regKey}:E${elite}] probed=${probed.length}/${candidates.length} +${Date.now() - tStart}ms`);

  if (probed.length < 6 || probed.filter((p) => p.isZeroLegend).length < 2) {
    const rankings = scoreCandidatesEmpiricalLeague(regKey, elite, statRankings);
    for (const ids of buildDiverseLeagueTeams(regKey, rankings, 18)) {
      if (candSigSet.has(compKeyOf(ids))) continue;
      pushCand(ids);
      const candidate = probeCandidate(ids);
      if (candidate) probed.push(candidate);
    }
  }

  const shortlist = new Set();
  for (const { match } of CATEGORIES) {
    let bestCandidate;
    let bestOption;
    for (const candidate of probed) {
      const option = candidate.options.find(match);
      if (option && (!bestOption || option.costScore < bestOption.costScore ||
          (option.costScore === bestOption.costScore && option.winRate > bestOption.winRate))) {
        bestCandidate = candidate;
        bestOption = option;
      }
    }
    if (bestCandidate) shortlist.add(bestCandidate);
  }

  // Fill spare shortlist slots with affordable rosters that use different members.
  const ranked = probed.sort((a, b) => a.options[0].costScore - b.options[0].costScore);
  while (shortlist.size < 6 && shortlist.size < ranked.length) {
    let bestCandidate;
    let bestScore = Infinity;
    for (const candidate of ranked) {
      if (shortlist.has(candidate)) continue;
      const overlap = Math.max(0, ...[...shortlist].map((p) => candidate.ids.filter((id) => p.ids.includes(id)).length));
      const score = candidate.options[0].costScore + overlap * 1500;
      if (score < bestScore) {
        bestCandidate = candidate;
        bestScore = score;
      }
    }
    shortlist.add(bestCandidate);
  }

  for (const { ids, metas, options } of shortlist) {
    const raw = evalAndPush(ids, metas, makeAxisBuilds(metas, AXIS_DEFS[0], 0));
    if (raw.winRate >= 100) continue;
    if (raw.winRate >= 80) {
      const peak = options.find((option) => option.winRate >= 80 &&
        evalPassFast(regKey, elite, ids, metas, option.monBuilds, 8, 8));
      if (peak) evalAndPush(ids, metas, peak.monBuilds);
      continue;
    }
    if (DBG) console.log(`[DBG ${regKey}:E${elite}] axes ${ids.join(',')} +${Date.now() - tStart}ms`);

    const peel = (axis, start, runs, minWins) => jointPeelBuilds(
      metas,
      start,
      (next) => evalPassFast(regKey, elite, ids, metas, next, runs, minWins),
      {
        allowRank: axis.allowRank,
        allowTaste: axis.allowTaste,
        allowShiny: axis.allowShiny,
        eliteCap: elite,
        maxMovesPerStep: 14,
        maxSteps: 16
      }
    );

    for (const axis of AXIS_DEFS.slice(1)) {
      const starts = options.filter((option) => option.axisCode === axis.code);
      const low = starts[0];
      if (!low) {
        // A short probe can miss a low win rate, particularly on a rank-free axis.
        if (!axis.allowRank && raw._wins < 2) evalAndPush(ids, metas, makeAxisBuilds(metas, axis, 0));
        continue;
      }
      const steady = starts.find((option) => option.winRate >= 80);
      const lowBuilds = low.monBuilds;
      const peeled = raw._wins < 2 && evalPassFast(regKey, elite, ids, metas, lowBuilds, 12, 2)
        ? peel(axis, lowBuilds, 12, 2)
        : lowBuilds;
      const first = raw._wins >= 2 && steady ? raw : evalAndPush(ids, metas, peeled);
      if (first._wins < 2) {
        for (const start of starts) {
          if (evalAndPush(ids, metas, start.monBuilds)._wins >= 2) break;
        }
      }

      if (first.winRate >= 80) continue;
      if (steady) {
        const start = steady.monBuilds;
        const peeledSteady = peel(axis, start, 8, 7);
        if (evalAndPush(ids, metas, peeledSteady).winRate < 80) evalAndPush(ids, metas, start);
      } else {
        const strongest = starts.reduce((a, b) => a.costScore > b.costScore ? a : b);
        if (strongest !== low) evalAndPush(ids, metas, strongest.monBuilds);
      }
    }
  }

  const paretoList = buildParetoTop10([...verified.values()]);
  const best = paretoList[0];
  if (!best) throw new Error(`首通终验无方案：${regKey}/E${elite}`);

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
