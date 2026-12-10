/**
 * 四大终局副本 Top 20 并行求解 Worker
 * 支持三种任务：
 * 1. kind = 'candy'       : 单个糖果工厂属性 Top 20 合法 6 人冲层队（R2 筛选排序 + R0 F1 实测收益）
 * 2. kind = 'underground' : 单个地下通道主题 Top 20 套「6 只互不重复 3+3 组队」R0 方案
 * 3. kind = 'elite'       : 保留精英首通梯度，用稳过候选补至最多 20 项
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { isTeamLegal } from '../../sim/core/pools.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../docs/.vitepress/data');
const POKEDEX_PATH = path.join(DATA_DIR, 'pokedex-full.json');

const pokedexTasteMap = new Map();
{
  const pd = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
  for (const p of pd.list || []) {
    if (p.tasteRec?.main) {
      pokedexTasteMap.set(p.id, p.tasteRec.main.startsWith('辣') ? 'atk' : 'spa');
    }
  }
}

const eng = await createEngine({ autoUpdate: false });
const g = eng.g;
g.Game.load();
g.Game.save = () => {};

for (const rz of g.LegendZones.ROAM_ZONES || []) {
  if (!g.LegendZones.ZONES.some((z) => z.id === rz.id)) {
    g.LegendZones.ZONES.push(rz);
  }
}

const TASTE_MAX = g.CONFIG?.TASTES?.MAX ?? 25;
const LEGEND_SET = new Set();
const LEG_POOL = [];
const NON_LEG_POOL = [];
const GLOBAL_POOL = [];

for (const d of Object.values(g.Game.DEX || {})) {
  if (!d?.id) continue;
  const base = g.FORMS?.baseOf?.(d.id) ?? d.id;
  if (base === 493 || d.id === 493 || Math.floor(d.id / 100) === 493) continue;
  if (d.id >= 90000 || g.SPECIALS?.has?.(d.id) || d.isUnown || Math.floor(d.id / 100) === 201) continue;
  if (d.num > 649) continue;
  const evos = g.EVOLUTIONS?.[d.id];
  if (evos?.length && !d.legendary && !d.mythical) continue;
  GLOBAL_POOL.push(d.id);
  if (d.legendary || d.mythical) {
    LEGEND_SET.add(d.id);
    LEG_POOL.push(d.id);
  } else {
    NON_LEG_POOL.push(d.id);
  }
}

function getMainOff(id) {
  const dex = g.Game.DEX[id] || {};
  const st = dex.stats || { atk: 100, spa: 100 };
  return pokedexTasteMap.get(id) ?? (st.atk >= st.spa ? 'atk' : 'spa');
}

function canAddMon(picked, id) {
  if (picked.includes(id)) return false;
  const fam = g.Game.candyFamily?.(id) ?? id;
  for (const p of picked) {
    if ((g.Game.candyFamily?.(p) ?? p) === fam) return false;
    const pk = g.FORMS?.single?.(p) || `sp:${p}`;
    const ik = g.FORMS?.single?.(id) || `sp:${id}`;
    if (pk === ik) return false;
  }
  for (const [a, blist] of g.CONFIG.TEAM_APART || []) {
    if ((id === a && picked.some((p) => blist.includes(p))) || (blist.includes(id) && picked.includes(a))) {
      return false;
    }
  }
  return true;
}

// =========================================================================
// 1. 糖果工厂 (CandyRun) Top 20
// =========================================================================
const CANDY_TIERS = {
  r0: { shiny: false, taste: false, rank: 0 },
  r2: { shiny: true, taste: true, rank: 2 }
};
const CANDY_SCREEN_DATES = ['2026-11-24', '2026-11-27'];
const CANDY_VERIFY_DATES = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];

let candyInited = false;
async function ensureCandyInit() {
  if (candyInited) return;
  await eng.runOnce(
    { mode: 'candy', type: 'fire', date: '2026-11-30', fromFloor: 1, maxFloors: 2, team: [{ id: 150, level: 100 }] },
    101,
    false
  );
  candyInited = true;
}

function calcCandyRewardsAtFloor(floor) {
  const f = Math.max(0, Math.floor(floor));
  let xl = 0;
  let big = 0;
  let rare = 0;
  const sbCap = g.CONFIG.CANDY_RUN.SB_DAY || 25;
  const sbN = g.CONFIG.CANDY_RUN.SB_N || 5;
  for (let fl = 5; fl <= f; fl += 5) {
    const step = g.CandyRun.stepOf(fl);
    const [cid, qty] = step.candy;
    const addCandy = (n) => {
      if (cid === 'exp-candy-xl') xl += n;
      else big += n;
    };
    addCandy(qty);
    if (step.sb > 0) {
      const give = Math.min(sbN, Math.max(0, sbCap - rare));
      rare += give;
      if (give < sbN) addCandy(qty);
    }
  }
  const xlXp = g.Game.expCandyXp('exp-candy-xl');
  const bigXp = g.Game.expCandyXp('exp-candy-big');
  const totalXp = xl * xlXp + big * bigXp;
  return { xl, big, rare, totalXp };
}

function analyticCandyScore(id, foePool) {
  const G = g.Game;
  const dex = G.DEX[id];
  if (!dex) return 0;
  const isLeg = LEGEND_SET.has(id);
  const mon = G.makeMon(id, 100, { shiny: !isLeg, rank: 2 });
  const mainOff = getMainOff(id);
  mon.taste = { h: mainOff === 'atk' ? 'spa' : 'atk', up: { [mainOff]: 25 }, sw: {}, n: 25 };
  const st = G.statsOf(mon);
  let sum = 0;
  for (const foeDex of foePool) {
    const fTypes = foeDex.types || [];
    const mv = G.bestMoveAgainst(mon, fTypes);
    const off = mv.cat === 'phys' ? st.atk : st.spa;
    let eff = 1;
    for (const ft of fTypes) eff *= g.TYPE_CHART[mv.type]?.[ft] ?? 1;
    const stab = dex.types.includes(mv.type) ? 1.5 : 1;
    const myDps = (mv.power || 40) * ((mv.acc || 100) / 100) * stab * eff * off;

    const foeMon = G.makeMon(foeDex.id, 100, { rank: 3 });
    const fst = G.statsOf(foeMon);
    const fmv = G.bestMoveAgainst(foeMon, dex.types);
    const fOff = fmv.cat === 'phys' ? fst.atk : fst.spa;
    let fEff = 1;
    for (const mt of dex.types) fEff *= g.TYPE_CHART[fmv.type]?.[mt] ?? 1;
    const fStab = fTypes.includes(fmv.type) ? 1.5 : 1;
    const myDef = fmv.cat === 'phys' ? st.def : st.spd;
    const foeDps = ((fmv.power || 40) * ((fmv.acc || 100) / 100) * fStab * fEff * fOff) / Math.max(1, myDef);

    const foeDef = mv.cat === 'phys' ? fst.def : fst.spd;
    const turnsToKill = Math.max(1, (fst.hp * foeDef) / Math.max(1, myDps));
    const turnsToDie = Math.max(0.5, st.hp / Math.max(1, foeDps));
    const speedEdge = st.spe >= fst.spe ? 1.18 : 0.92;
    sum += (turnsToDie / turnsToKill) * speedEdge;
  }
  return sum / Math.max(1, foePool.length);
}

async function simCandyTeam(ids, typeKey, tierKey, opts = {}) {
  const { fromFloor = 1, maxFloors = 135, dates = CANDY_SCREEN_DATES, seedBase = 2000 } = opts;
  const tier = CANDY_TIERS[tierKey];
  const teamSpecs = ids.map((id) => {
    const isLeg = LEGEND_SET.has(id);
    const mainOff = getMainOff(id);
    const spec = { id, level: 100, shiny: isLeg ? false : tier.shiny, rank: tier.rank };
    if (tier.taste) spec.taste = { hate: mainOff === 'atk' ? 'spa' : 'atk', up: { [mainOff]: 25 } };
    return spec;
  });
  const floors = [];
  for (let i = 0; i < dates.length; i++) {
    const res = await eng.runOnce(
      { mode: 'candy', type: typeKey, date: dates[i], fromFloor, maxFloors, team: teamSpecs },
      seedBase + i * 131 + ids[0],
      false
    );
    floors.push(res.maxFloorCleared ?? fromFloor - 1);
  }
  const avg = +(floors.reduce((a, b) => a + b, 0) / floors.length).toFixed(1);
  const min = Math.min(...floors);
  const rewards = calcCandyRewardsAtFloor(Math.floor(avg));
  return { avg, min, ...rewards };
}

async function handleCandyTop20(task) {
  await ensureCandyInit();
  const { typeKey, seedIds } = task;
  const foePool = g.CandyRun.poolOf(typeKey, 649);
  const legShort = [...LEG_POOL].sort((a, b) => analyticCandyScore(b, foePool) - analyticCandyScore(a, foePool)).slice(0, 18);
  const nonLegShort = [...NON_LEG_POOL].sort((a, b) => analyticCandyScore(b, foePool) - analyticCandyScore(a, foePool)).slice(0, 22);

  const soloScore = new Map();
  const rankIds = [...new Set([...legShort, ...nonLegShort, ...(seedIds || [])])];
  for (let i = 0; i < rankIds.length; i++) {
    const id = rankIds[i];
    const r = await simCandyTeam([id, id, id, id, id, id], typeKey, 'r2', {
      fromFloor: 46,
      maxFloors: 120,
      dates: CANDY_SCREEN_DATES,
      seedBase: 3000 + i * 17
    });
    soloScore.set(id, r.avg);
  }

  const ranked = [...rankIds].sort((a, b) => (soloScore.get(b) || 0) - (soloScore.get(a) || 0));
  const seenSig = new Set();
  const candTeams = [];
  const pushTeam = (ids) => {
    if (!ids || ids.length !== 6) return false;
    for (let i = 0; i < ids.length; i++) {
      const others = ids.filter((_, idx) => idx !== i);
      if (!canAddMon(others, ids[i])) return false;
    }
    const sig = [...ids].sort((a, b) => a - b).join(',');
    if (seenSig.has(sig)) return false;
    seenSig.add(sig);
    candTeams.push(ids);
    return true;
  };

  if (seedIds?.length === 6) pushTeam(seedIds);
  const greedy = (skipSet = new Set()) => {
    const arr = [];
    for (const id of ranked) {
      if (arr.length >= 6) break;
      if (skipSet.has(id)) continue;
      if (canAddMon(arr, id)) arr.push(id);
    }
    return arr;
  };
  const baseTeam = candTeams[0] || greedy();
  pushTeam(baseTeam);

  // 1-slot 替补扩展与单锚点替换生成 ~36 支合法备选阵
  const topPool = ranked.slice(0, 18);
  for (let slot = 0; slot < 6; slot++) {
    const others = baseTeam.filter((_, i) => i !== slot);
    for (const cand of topPool) {
      if (candTeams.length >= 36) break;
      if (!canAddMon(others, cand)) continue;
      const next = [...baseTeam];
      next[slot] = cand;
      pushTeam(next);
    }
  }
  for (let s1 = 0; s1 < 6 && candTeams.length < 40; s1++) {
    pushTeam(greedy(new Set([baseTeam[s1]])));
    for (let s2 = s1 + 1; s2 < 6 && candTeams.length < 40; s2++) {
      pushTeam(greedy(new Set([baseTeam[s1], baseTeam[s2]])));
    }
  }

  const screened = [];
  for (let i = 0; i < candTeams.length; i++) {
    const ids = candTeams[i];
    const r2 = await simCandyTeam(ids, typeKey, 'r2', {
      fromFloor: 56,
      maxFloors: 130,
      dates: CANDY_SCREEN_DATES,
      seedBase: 4500 + i
    });
    const isSeed = i === 0 && seedIds?.length === 6;
    screened.push({ ids, r2Avg: r2.avg, r2Min: r2.min, score: (isSeed ? 1e6 : 0) + r2.avg * 10 + r2.min });
  }
  screened.sort((a, b) => b.score - a.score);
  const top20 = screened.slice(0, 20);

  const out = [];
  for (let i = 0; i < top20.length; i++) {
    const item = top20[i];
    const r0 = await simCandyTeam(item.ids, typeKey, 'r0', {
      fromFloor: 1,
      maxFloors: 120,
      dates: CANDY_VERIFY_DATES,
      seedBase: 7100 + i * 7
    });
    out.push({
      rank: i + 1,
      ids: item.ids,
      r2Avg: item.r2Avg,
      r0Avg: r0.avg,
      r0TotalXp: r0.totalXp
    });
  }
  return { typeKey, top20: out };
}

// =========================================================================
// 2. 地下通道 (Underground) Top 20 × 6 只互不重复 (3+3)
// =========================================================================
const ugCfg = g.CONFIG.UNDERGROUND;
const lootCfg = ugCfg.LOOT;
const LOOT_MULT = +(ugCfg.LOOT_MULT || 1);
const GEM_PRICE = ugCfg.GEM_PRICE || [100, 170, 340, 1000, 5000];
const GEM_FUSE_TOP = ugCfg.GEM_FUSE_TOP ?? 2;
const GEM_FUSE_MEGA = ugCfg.GEM_FUSE_MEGA || 5;
const GEODE_UP = ugCfg.GEODE_UP || [0.1, 0.06, 0.03];
// v0.6.21 柜台已暂撤至尊宝石且传说 3 合 1 仍暂停，tier 4 至尊晶洞暂沿用配置参考价 GEM_PRICE[4] = 5000 碎片折算
const SUPREME_GEM_SHARD_EQ =
  GEM_FUSE_TOP >= 4
    ? Math.min(Number(GEM_PRICE[4] || Infinity), (GEM_PRICE[3] || 1000) * GEM_FUSE_MEGA)
    : Number(GEM_PRICE[4] || 5000);
const GEODE_SHARD_EQ = (() => {
  const eq = [0, 0, 0, 0, 0];
  for (let tier = 3; tier >= 0; tier--) {
    const up = GEODE_UP[tier] ?? 0;
    eq[tier] = (1 - up) * (GEM_PRICE[tier] || 0) + up * (eq[tier + 1] || 0);
  }
  eq[4] = SUPREME_GEM_SHARD_EQ;
  return eq;
})();

function calcUgExpectedLoot(fromFloor, reachedFloor) {
  if (reachedFloor < fromFloor) return { shardEq: 0 };
  const bonus = +(ugCfg.START_BONUS?.[fromFloor] || 1) * LOOT_MULT;
  let directShards = 0;
  let geodeShards = 0;
  const activeItems = lootCfg.ITEMS.filter((it) => it.kind !== 'plate');
  for (let f = fromFloor; f <= reachedFloor; f++) {
    let b = 0;
    lootCfg.BANDS.forEach((lim, idx) => {
      if (f >= lim) b = idx;
    });
    // 对齐原版 cache/app.js na/te：挖墙抽全物品池（含晶洞），守卫仅抽 guard:true
    const wallPool = activeItems.filter((it) => it.w[b] > 0);
    const wallTot = wallPool.reduce((a, x) => a + x.w[b], 0);
    const wallRolls = lootCfg.WALL_ROLLS * bonus;
    for (const it of wallPool) {
      const p = it.w[b] / wallTot;
      if (it.kind === 'shards') directShards += wallRolls * p * lootCfg.SHARDS[b];
      else if (it.kind === 'geode') geodeShards += wallRolls * p * (GEODE_SHARD_EQ[it.tier] || 0);
    }
    if (ugCfg.GUARD_EVERY && f % ugCfg.GUARD_EVERY === 0) {
      directShards += lootCfg.GUARD_SHARDS[b] * bonus;
      const gPool = activeItems.filter((it) => it.w[b] > 0 && it.guard);
      const gTot = gPool.reduce((a, x) => a + x.w[b], 0);
      const gRolls = lootCfg.GUARD_ROLLS * bonus;
      for (const it of gPool) {
        const p = it.w[b] / gTot;
        if (it.kind === 'shards') directShards += gRolls * p * lootCfg.SHARDS[b] * lootCfg.GUARD_MULT;
        else if (it.kind === 'geode') geodeShards += gRolls * p * (GEODE_SHARD_EQ[it.tier] || 0);
      }
    }
  }
  return { shardEq: Math.round(directShards + geodeShards) };
}

function analyticUgScore(id, foeTypes) {
  const G = g.Game;
  const dex = G.DEX[id];
  if (!dex) return 0;
  const mon = G.makeMon(id, 100, { shiny: false, rank: 0 });
  const st = G.statsOf(mon);
  let sum = 0;
  for (const fType of foeTypes) {
    const mv = G.bestMoveAgainst(mon, [fType]);
    const off = mv.cat === 'phys' ? st.atk : st.spa;
    const eff = g.TYPE_CHART[mv.type]?.[fType] ?? 1;
    const stab = dex.types.includes(mv.type) ? 1.5 : 1;
    const dps = (mv.power || 40) * ((mv.acc || 100) / 100) * stab * eff * off;
    let dmgTaken = 1;
    for (const mt of dex.types) dmgTaken *= g.TYPE_CHART[fType]?.[mt] ?? 1;
    const bulk = (st.hp * ((st.def + st.spd) / 2)) / Math.max(0.25, dmgTaken);
    sum += dps * Math.pow(bulk, 0.35);
  }
  return sum / Math.max(1, foeTypes.length);
}

function makeUgMon(id, uidSuffix) {
  const mon = g.Game.makeMon(id, 100, { shiny: false });
  mon.uid = `ug_${uidSuffix}_${id}`;
  mon.reg = 'sinnoh';
  mon.rank = 0;
  mon.hp = g.Game.maxHp(mon);
  return mon;
}

async function simUgTeam(ids, themeObj, fromFloor, runs) {
  let floorSum = 0;
  for (let r = 0; r < runs; r++) {
    const mons = ids.map((id, i) => makeUgMon(id, `${r}_${i}`));
    const res = await g.Underground.simulate(mons, themeObj, fromFloor);
    floorSum += res?.floors ?? res?.floor ?? res?.reached ?? 0;
  }
  const avgFloor = Math.round(floorSum / runs);
  const { shardEq } = calcUgExpectedLoot(fromFloor, avgFloor);
  return { fromFloor, avgFloor, shardEq };
}

async function evalUgStarts(ids, themeObj, starts, runs) {
  let best = { fromFloor: starts[0], avgFloor: 0, shardEq: 0 };
  for (const ff of starts) {
    const s = await simUgTeam(ids, themeObj, ff, runs);
    if (s.shardEq > best.shardEq || (s.shardEq === best.shardEq && s.avgFloor > best.avgFloor)) best = s;
  }
  return best;
}

async function handleUndergroundTop20(task) {
  const { themeKey } = task;
  await eng.runOnce(
    { mode: 'underground', theme: themeKey, fromFloor: 1, team: [{ id: 384, level: 100 }, { id: 150, level: 100 }, { id: 445, level: 100 }] },
    310000 + themeKey.length * 97,
    false
  );
  const themeObj = g.Underground.themeOf(themeKey);
  const foeTypes = themeObj.types || [];

  const legCand = [...LEG_POOL].sort((a, b) => analyticUgScore(b, foeTypes) - analyticUgScore(a, foeTypes)).slice(0, 18);
  const nonLegCand = [...NON_LEG_POOL].sort((a, b) => analyticUgScore(b, foeTypes) - analyticUgScore(a, foeTypes)).slice(0, 28);

  const r0Solo = new Map();
  for (const id of new Set([...legCand, ...nonLegCand])) {
    const s = await simUgTeam([id, id, id], themeObj, 1, 2);
    r0Solo.set(id, s.avgFloor);
  }
  const rankedAll = [...r0Solo.keys()].sort((a, b) => (r0Solo.get(b) || 0) - (r0Solo.get(a) || 0));

  // 地下通道选项 A（对齐原版 cache/app.js UID 规则）：全天各形态 ID 互不重复，不套用 FORMS.single / TEAM_APART / candyFamily
  const ugRule = process.argv.includes('--ug-rule=conservative') ? 'conservative' : 'uid';
  const canAddUgMon = (picked, id) => (ugRule === 'conservative' ? canAddMon(picked, id) : !picked.includes(id));

  const seen6 = new Set();
  const cand6Sets = [];
  const push6 = (ids) => {
    if (ids.length !== 6) return;
    for (let i = 0; i < 6; i++) {
      if (!canAddUgMon(ids.filter((_, j) => j !== i), ids[i])) return;
    }
    const sig = [...ids].sort((a, b) => a - b).join(',');
    if (seen6.has(sig)) return;
    seen6.add(sig);
    cand6Sets.push([...ids].sort((a, b) => (r0Solo.get(b) || 0) - (r0Solo.get(a) || 0)));
  };

  const greedy6 = (anchor = null, skipSet = new Set()) => {
    const arr = anchor != null ? [anchor] : [];
    for (const id of rankedAll) {
      if (arr.length >= 6) break;
      if (skipSet.has(id)) continue;
      if (canAddUgMon(arr, id)) arr.push(id);
    }
    return arr;
  };
  const base6 = greedy6();
  push6(base6);

  // 单席位替换 + 强制不同传说锚点 + 顺延跳过，生成 >=35 套合法 6 人组合
  const topSwapPool = rankedAll.slice(0, 20);
  for (let slot = 0; slot < 6; slot++) {
    const others = base6.filter((_, i) => i !== slot);
    for (const cand of topSwapPool) {
      if (cand6Sets.length >= 36) break;
      if (canAddUgMon(others, cand)) {
        const next = [...base6];
        next[slot] = cand;
        push6(next);
      }
    }
  }
  for (let i = 0; i < 6 && cand6Sets.length < 40; i++) {
    push6(greedy6(null, new Set([base6[i]])));
    for (let j = i + 1; j < 6 && cand6Sets.length < 40; j++) {
      push6(greedy6(null, new Set([base6[i], base6[j]])));
    }
  }
  for (const lid of legCand.slice(0, 8)) {
    if (cand6Sets.length >= 44) break;
    push6(greedy6(lid));
  }

  // 对每套 6 人组合在主要 3+3 拆分中找最优 R0 收益（缓存每个 3 人子集）
  const fastCache = new Map();
  const evalFast3 = async (ids3) => {
    const k = [...ids3].sort((a, b) => a - b).join(',');
    if (fastCache.has(k)) return fastCache.get(k);
    const stat = await evalUgStarts(ids3, themeObj, [1, 75], 2);
    fastCache.set(k, stat);
    return stat;
  };

  const splitPatterns = [
    [[0, 1, 2], [3, 4, 5]],
    [[0, 2, 4], [1, 3, 5]],
    [[0, 1, 5], [2, 3, 4]]
  ];

  const preliminary = [];
  for (const ids6 of cand6Sets) {
    let bestSplit = null;
    for (const [ia, ib] of splitPatterns) {
      const teamA = ia.map((i) => ids6[i]);
      const teamB = ib.map((i) => ids6[i]);
      const sa = await evalFast3(teamA);
      const sb = await evalFast3(teamB);
      const shardEq = sa.shardEq + sb.shardEq;
      const avgFloor = (sa.avgFloor + sb.avgFloor) / 2;
      if (!bestSplit || shardEq > bestSplit.shardEq || (shardEq === bestSplit.shardEq && avgFloor > bestSplit.avgFloor)) {
        bestSplit = { ids6, teamA, teamB, shardEq, avgFloor };
      }
    }
    preliminary.push(bestSplit);
  }
  preliminary.sort((a, b) => b.shardEq - a.shardEq || b.avgFloor - a.avgFloor);

  // 对 Top 20 方案的 3+3 两支小队做全 4 档起步层（1/25/50/75，3 次）精确核验
  const fullCache = new Map();
  const evalFull3 = async (ids3) => {
    const k = [...ids3].sort((a, b) => a - b).join(',');
    if (fullCache.has(k)) return fullCache.get(k);
    const stat = await evalUgStarts(ids3, themeObj, [1, 25, 50, 75], 3);
    fullCache.set(k, stat);
    return stat;
  };

  const verified = [];
  for (const item of preliminary.slice(0, 22)) {
    const rA = await evalFull3(item.teamA);
    const rB = await evalFull3(item.teamB);
    verified.push({
      ids: item.ids6,
      teamA: item.teamA,
      teamB: item.teamB,
      shardEq: rA.shardEq + rB.shardEq,
      avgFloor: +((rA.avgFloor + rB.avgFloor) / 2).toFixed(1)
    });
  }
  verified.sort((a, b) => b.shardEq - a.shardEq || b.avgFloor - a.avgFloor);
  const top20 = verified.slice(0, 20).map((item, idx) => ({ rank: idx + 1, ...item }));
  return { themeKey, top20 };
}

// =========================================================================
// 3. 精英挑战 (Legend Challenges) 补齐 Top 20
// =========================================================================
const LEGAL_LADDER = [
  { idx: 0, key: 'raw_R0', s: false, t: 0, r: 0 },
  { idx: 1, key: 'taste20_R0', s: false, t: 3, r: 0 },
  { idx: 2, key: 'shiny_R0', s: true, t: 3, r: 0 },
  { idx: 3, key: 'shiny_R1', s: true, t: 3, r: 1 },
  { idx: 4, key: 'shiny_R2', s: true, t: 3, r: 2 },
  { idx: 5, key: 'shiny_R3', s: true, t: 3, r: 3 },
  { idx: 6, key: 'shiny_R4', s: true, t: 3, r: 4 },
  { idx: 7, key: 'shiny_R5', s: true, t: 3, r: 5 }
];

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

function runEliteBattle(zone, foeId, elite, teamLen) {
  const G = g.Game;
  const adv = g.Adventure.state;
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
    const evs = g.Adventure.step();
    const afterTurn = g.Adventure.state.battle?.turn || 0;
    if (afterTurn > prevTurn) totalTurns += afterTurn - prevTurn;
    else if (hadBattle && !g.Adventure.state.battle && evs.some((e) => e.type === 'attack' || e.type === 'victory' || e.type === 'defeat')) {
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
  if (lastMeter?.rows?.length) ko = lastMeter.rows.filter((x) => x.ko).length;
  else ko = Math.max(0, teamLen - G.S.mons.filter((m) => m.hp > 0).length);
  return { cleared, totalTurns, ko };
}

function evalEliteTeam(zone, spec, elite, ids, ladderObj, foeTypes, runs = 10) {
  const G = g.Game;
  const S = G.S;
  S.mons = [];
  S.team = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const dex = G.DEX[id] || {};
    const isLeg = Boolean(dex.legendary || dex.mythical);
    const mainOff = getMainOff(id);
    const mon = G.makeMon(id, g.CONFIG.MAX_LEVEL, { shiny: isLeg ? false : ladderObj.s });
    mon.uid = `sim_${i + 1}`;
    mon.reg = spec.region;
    mon.rank = ladderObj.r;
    if (ladderObj.t > 0) {
      mon.taste = { h: mainOff === 'atk' ? 'spa' : 'atk', up: { [mainOff]: TASTE_MAX }, sw: {}, n: TASTE_MAX };
    }
    mon.hp = G.maxHp(mon);
    S.mons.push(mon);
    S.team.push(mon.uid);
  }
  S.road = [...S.team];
  S.zoneTeams = S.zoneTeams || {};
  S.zoneTeams[zone.id] = [...S.team];

  let wins = 0;
  let totalTurns = 0;
  let totalKo = 0;
  for (let i = 0; i < runs; i++) {
    const r = runEliteBattle(zone, spec.foeId, elite, ids.length);
    if (r.cleared) wins++;
    totalTurns += r.totalTurns;
    totalKo += r.ko;
  }
  return {
    winRate: +((wins / runs) * 100).toFixed(1),
    avgKo: +(totalKo / runs).toFixed(2),
    avgTurns: +(totalTurns / runs).toFixed(1)
  };
}

function buildExpandedEliteCandidates(spec, existingSigs) {
  const G = g.Game;
  const foeDex = G.DEX[spec.foeId];
  const foeMon = G.makeMon(spec.foeId, 100, { shiny: false });
  const fst = G.statsOf(foeMon);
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
    const mainOff = getMainOff(id);
    mon.taste = { h: mainOff === 'atk' ? 'spa' : 'atk', up: { [mainOff]: TASTE_MAX }, sw: {}, n: TASTE_MAX };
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
    const foeDps = Math.max(1, (foeMove.power || 40) * ((foeMove.acc || 100) / 100) * foeStab * foeEff * wMod(foeMove.type) * (foeOff / Math.max(1, myDef)));
    return myDps * Math.pow(Math.max(0.1, st.hp / foeDps), 0.72) * (st.spe >= fst.spe ? 1.08 : 1.0);
  };

  const legRanked = LEG_POOL.map((id) => ({ id, s: scoreOne(id) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.id);
  const nonLegRanked = NON_LEG_POOL.map((id) => ({ id, s: scoreOne(id) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.id);
  const legalPoolSet = new Set(GLOBAL_POOL.filter((id) => id !== spec.foeId && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase));

  const seenSig = new Set(existingSigs);
  const extras = [];
  const tryPush = (ids) => {
    if (ids.length !== 6) return;
    if (!isTeamLegal(g, ids, legalPoolSet)) return;
    if (ids.filter((id) => LEGEND_SET.has(id)).length > 1) return;
    const sig = [...ids].sort((a, b) => a - b).join(',');
    if (seenSig.has(sig)) return;
    seenSig.add(sig);
    extras.push(ids);
  };
  const pickNon = (lead, skipSet = new Set(), count = 5) => {
    const arr = lead != null ? [lead] : [];
    for (const nid of nonLegRanked) {
      if (arr.length >= (lead != null ? count + 1 : count)) break;
      if (skipSet.has(nid)) continue;
      if (canAddMon(arr, nid)) arr.push(nid);
    }
    return arr;
  };

  // 扩展候选：前 20 传说单带 + 前 8 传说跳过 1~2 位核心非传说 + 纯非传说替补
  for (const lid of legRanked.slice(0, 20)) tryPush(pickNon(lid, new Set(), 5));
  const topNon = nonLegRanked.slice(0, 14);
  for (const lid of legRanked.slice(0, 8)) {
    for (let i = 0; i < 6 && extras.length < 36; i++) {
      tryPush(pickNon(lid, new Set([topNon[i]]), 5));
    }
    for (let i = 0; i < 4 && extras.length < 40; i++) {
      for (let j = i + 1; j < 5 && extras.length < 40; j++) {
        tryPush(pickNon(lid, new Set([topNon[i], topNon[j]]), 5));
      }
    }
  }
  for (let i = 0; i < 6 && extras.length < 44; i++) {
    tryPush(pickNon(null, new Set([topNon[i]]), 6));
  }
  return extras.slice(0, 32);
}

async function handleEliteTop20(task) {
  const { spec, elite, existingTop10 } = task;
  const zone = g.LegendZones.ZONES.find((z) => z.id === spec.zoneId);
  if (!zone) throw new Error(`未找到精英区域 zoneId=${spec.zoneId}`);
  const foeTypes = g.Game.DEX[spec.foeId]?.types || [];

  const existingSigs = new Set(existingTop10.map((t) => [...t.ids].sort((a, b) => a - b).join(',')));
  const extras = [];
  const remaining = 20 - existingTop10.length;
  const addExtra = ids => {
    const signature = [...ids].sort((left, right) => left - right).join(',');
    if (!existingSigs.has(signature)) {
      extras.push(ids);
      existingSigs.add(signature);
    }
  };
  for (const team of task.teams || []) addExtra(team.ids);
  if (extras.length < remaining) {
    for (const ids of buildExpandedEliteCandidates(spec, existingSigs)) addExtra(ids);
  }

  const initIds = existingTop10[0]?.ids || extras[0];
  const env = {};
  if (spec.when === 'day') env.daytime = 'day';
  else if (spec.when === 'night') env.daytime = 'night';
  if (spec.moon === 'full') env.time = MOON.fullMs;
  else if (spec.moon === 'new') env.time = MOON.newMs;
  env.weather = spec.weather || 'clear';

  await eng.runOnce(
    { mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite, team: initIds.map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: spec.region })), env },
    210000 + spec.foeId * 59 + elite * 521,
    false
  );
  g.Game.gainXp = () => {};
  if (g.Adventure.tryCapture) g.Adventure.tryCapture = () => false;

  const runs = task.kind === 'refine-elite' ? 25 : 10;
  const evaluated = [];
  for (const ids of extras) {
    let tierIdx = 0;
    let res = evalEliteTeam(zone, spec, elite, ids, LEGAL_LADDER[tierIdx], foeTypes, runs);
    while (res.winRate < 80 && tierIdx < LEGAL_LADDER.length - 1) {
      tierIdx++;
      res = evalEliteTeam(zone, spec, elite, ids, LEGAL_LADDER[tierIdx], foeTypes, runs);
    }
    evaluated.push({ ids, tierIdx, tierKey: LEGAL_LADDER[tierIdx].key, ...res });
  }
  evaluated.sort(
    (a, b) =>
      Number(b.winRate >= 80) - Number(a.winRate >= 80) ||
      a.tierIdx - b.tierIdx ||
      b.winRate - a.winRate ||
      a.avgKo - b.avgKo ||
      a.avgTurns - b.avgTurns
  );
  const topExtras = evaluated.slice(0, remaining).map((item) => {
    const v = runs === 25 ? item : evalEliteTeam(zone, spec, elite, item.ids, LEGAL_LADDER[item.tierIdx], foeTypes, 15);
    return { ids: item.ids, tierIdx: item.tierIdx, tierKey: item.tierKey, winRate: v.winRate };
  });

  const combined20 = [
    ...existingTop10,
    ...topExtras.map((t, idx) => ({
      rank: existingTop10.length + 1 + idx,
      ...t
    }))
  ];
  return { foeId: spec.foeId, elite, top20: combined20 };
}

// =========================================================================
// 4. 大样本复测接口（refine-candy / refine-underground / refine-elite）
// =========================================================================
const CANDY_DATES_12 = Array.from({ length: 12 }, (_, i) => `2026-11-${String(18 + i).padStart(2, '0')}`);

async function handleRefineCandy(task) {
  await ensureCandyInit();
  const { typeKey, teams } = task;
  const rows = [];
  for (let i = 0; i < teams.length; i++) {
    const ids = teams[i].ids;
    const r2 = await simCandyTeam(ids, typeKey, 'r2', {
      fromFloor: 51,
      maxFloors: 130,
      dates: CANDY_DATES_12,
      seedBase: 9100 + i * 19
    });
    const r0 = await simCandyTeam(ids, typeKey, 'r0', {
      fromFloor: 1,
      maxFloors: 115,
      dates: CANDY_DATES_12,
      seedBase: 12100 + i * 23
    });
    rows.push({
      ids,
      r2Avg: r2.avg,
      r2Min: r2.min,
      r0Avg: r0.avg,
      r0TotalXp: r0.totalXp
    });
  }
  rows.sort((a, b) => b.r2Avg - a.r2Avg || b.r2Min - a.r2Min || b.r0Avg - a.r0Avg);
  return {
    typeKey,
    top20: rows.map((r, idx) => ({ rank: idx + 1, ids: r.ids, r2Avg: r.r2Avg, r0Avg: r.r0Avg, r0TotalXp: r.r0TotalXp }))
  };
}

async function handleRefineUnderground(task) {
  const { themeKey, plans } = task;
  await eng.runOnce(
    { mode: 'underground', theme: themeKey, fromFloor: 1, team: [{ id: 384, level: 100 }, { id: 150, level: 100 }, { id: 445, level: 100 }] },
    310000 + themeKey.length * 97,
    false
  );
  const themeObj = g.Underground.themeOf(themeKey);

  // 对 3 人子集去重缓存，每档起步层各跑 runs = 15 局（较原 3 局提升 5 倍样本量）
  const cache = new Map();
  const eval15 = async (ids3) => {
    const k = [...ids3].sort((a, b) => a - b).join(',');
    if (cache.has(k)) return cache.get(k);
    const starts = [1, 25, 50, 75];
    let best = { fromFloor: 1, avgFloor: 0, shardEq: 0 };
    for (const ff of starts) {
      let floorSum = 0;
      const runs = 15;
      for (let r = 0; r < runs; r++) {
        const mons = ids3.map((id, i) => makeUgMon(id, `ref_${r}_${i}`));
        const res = await g.Underground.simulate(mons, themeObj, ff);
        floorSum += res?.floors ?? res?.floor ?? res?.reached ?? 0;
      }
      const avgFloor = +(floorSum / runs).toFixed(1);
      const { shardEq } = calcUgExpectedLoot(ff, Math.round(avgFloor));
      if (shardEq > best.shardEq || (shardEq === best.shardEq && avgFloor > best.avgFloor)) {
        best = { fromFloor: ff, avgFloor, shardEq };
      }
    }
    cache.set(k, best);
    return best;
  };

  const rows = [];
  for (const p of plans) {
    const rA = await eval15(p.teamA);
    const rB = await eval15(p.teamB);
    rows.push({
      ids: p.ids,
      teamA: p.teamA,
      teamB: p.teamB,
      shardEq: rA.shardEq + rB.shardEq,
      avgFloor: +((rA.avgFloor + rB.avgFloor) / 2).toFixed(1)
    });
  }
  rows.sort((a, b) => b.shardEq - a.shardEq || b.avgFloor - a.avgFloor);
  return {
    themeKey,
    top20: rows.map((r, idx) => ({ rank: idx + 1, ...r }))
  };
}

parentPort.on('message', async (task) => {
  try {
    let result;
    if (task.kind === 'candy') result = await handleCandyTop20(task);
    else if (task.kind === 'underground') result = await handleUndergroundTop20(task);
    else if (task.kind === 'elite' || task.kind === 'refine-elite') result = await handleEliteTop20(task);
    else if (task.kind === 'refine-candy') result = await handleRefineCandy(task);
    else if (task.kind === 'refine-underground') result = await handleRefineUnderground(task);
    else throw new Error(`未知任务: ${task.kind}`);
    parentPort.postMessage({ id: task.id, ok: true, result });
  } catch (err) {
    parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
  }
});
