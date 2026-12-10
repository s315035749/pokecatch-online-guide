/**
 * 6 核常驻并行求解「地下通道（Underground）」全局最优配队（对齐游戏 v0.6.21 / 1000 层 / 每日 10 趟）：
 * 1. 单主题 8 队裸 R0 轮换梯队（保留兼容字段）
 * 2. 全局每日 10 趟日刷优化（4 槽满买共计 10 趟 = 30 只不重复形态 ID）：
 *    - 单队严格遵守原版 EventTeam.We -> Game.keepOne（至多 1 Mega、FORMS.single 同组互斥、TEAM_APART 互斥，排除 493 阿尔宙斯）
 *    - 跨队允许使用不同 Mega 与同一形态族的独立形态（如 64601 与 64602 分属不同队），按每日总碎片等值最大化分配 6 副本（1..2 队/副本，合计 10 趟）
 *    - 4 槽 10 趟精确最小化最大槽耗时排班（按样本平均耗时估算控制在 24 小时内）
 * 3. 新增需求：不考虑每日跨副本出场限制时，6 大副本各自最高冲层 3 人队与全起步层配置（含传说 & 不含传说各 Top 3）
 * 4. 懒人单卡池（12 传说 + 24 非传说）
 * 输出：site/docs/.vitepress/data/underground-full.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const WORKER_PATH = path.resolve(__dirname, 'underground-worker.mjs');
const DATA_DIR = path.join(SITE_DIR, 'docs', '.vitepress', 'data');
const META_PATH = path.join(DATA_DIR, 'meta.json');
const CACHE_MANIFEST_PATH = path.resolve(__dirname, '../../cache/manifest.json');
const OUT_PATH = path.join(DATA_DIR, 'underground-full.json');

const THEME_ZH = {
  flooded: '淹没洞窟（水 / 草 / 电）',
  volcanic: '熔岩洞窟（火 / 岩 / 地）',
  crystal: '结晶洞窟（冰 / 超能 / 钢）',
  dark: '幽暗洞窟（幽灵 / 恶 / 毒）',
  ancient: '远古洞窟（龙 / 格斗）',
  galleries: '普通坑道（一般 / 虫 / 飞行）'
};

const THEME_SHORT_ZH = {
  flooded: '淹没洞窟',
  volcanic: '熔岩洞窟',
  crystal: '结晶洞窟',
  dark: '幽暗洞窟',
  ancient: '远古洞窟',
  galleries: '普通坑道'
};

class ThemeWorkerPool {
  constructor(themeKeys) {
    this.workers = new Map();
    this.pendingByWorker = new Map();
    this.seq = 0;
    for (const key of themeKeys) {
      const w = new Worker(WORKER_PATH);
      const pending = new Map();
      this.pendingByWorker.set(key, pending);
      const failAll = (err) => {
        for (const [reqId, entry] of pending.entries()) {
          pending.delete(reqId);
          entry.reject(err);
        }
      };
      w.on('message', (msg) => {
        const entry = pending.get(msg.reqId);
        if (!entry) return;
        pending.delete(msg.reqId);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error));
      });
      w.on('error', (err) => {
        console.error(`Worker [${key}] 错误:`, err);
        failAll(err instanceof Error ? err : new Error(String(err)));
      });
      w.on('exit', (code) => {
        if (code !== 0 && pending.size > 0) {
          failAll(new Error(`Worker [${key}] 异常退出 (code=${code})`));
        }
      });
      this.workers.set(key, w);
    }
  }

  call(themeKey, payload) {
    const w = this.workers.get(themeKey);
    const pending = this.pendingByWorker.get(themeKey);
    const reqId = ++this.seq;
    return new Promise((resolve, reject) => {
      pending.set(reqId, { resolve, reject });
      w.postMessage({ reqId, themeKey, ...payload });
    });
  }

  async terminateAll() {
    await Promise.all([...this.workers.values()].map((w) => w.terminate()));
  }
}

function isExcludedUgId(g, id) {
  const base = g.FORMS?.baseOf?.(id) ?? id;
  return base === 493 || id === 493 || Math.floor(id / 100) === 493;
}

const KANTO_STARTER_MEGA_SET = new Set([70031, 70061, 70062, 70091]);

// 主线赠送 + 里程碑必给的非传说 Mega（共 13 只，关闭“含刷取非传说 Mega”时仍保留）
const FREE_OR_MILESTONE_REG_MEGA_SET = new Set([
  74481, 72481, 73031,
  70031, 70061, 70062, 70091,
  72821, 73731, 74451,
  73761,
  71151, 75311
]);

const POOL_MODES = {
  withLegend: {
    key: 'withLegend',
    label: '含传说（全池）',
    pushField: 'pushWithLegendTeams',
    maxPushField: 'maxPushWithLegendTeams',
    allowLegend: true,
    allowLegMega: true,
    allowFarmRegMega: true,
    subsets: ['noLegMega', 'noFarmRegMega', 'noLegOrFarmMega', 'nonLegend', 'nonLegendNoFarmMega']
  },
  noLegMega: {
    key: 'noLegMega',
    label: '不含传说Mega',
    pushField: 'pushNoLegMegaTeams',
    maxPushField: 'maxPushNoLegMegaTeams',
    allowLegend: true,
    allowLegMega: false,
    allowFarmRegMega: true,
    subsets: ['noLegOrFarmMega', 'nonLegend', 'nonLegendNoFarmMega']
  },
  noFarmRegMega: {
    key: 'noFarmRegMega',
    label: '不含刷取非传说Mega',
    pushField: 'pushNoFarmRegMegaTeams',
    maxPushField: 'maxPushNoFarmRegMegaTeams',
    allowLegend: true,
    allowLegMega: true,
    allowFarmRegMega: false,
    subsets: ['noLegOrFarmMega', 'nonLegendNoFarmMega']
  },
  noLegOrFarmMega: {
    key: 'noLegOrFarmMega',
    label: '不含传说Mega与刷取Mega',
    pushField: 'pushNoLegOrFarmMegaTeams',
    maxPushField: 'maxPushNoLegOrFarmMegaTeams',
    allowLegend: true,
    allowLegMega: false,
    allowFarmRegMega: false,
    subsets: ['nonLegendNoFarmMega']
  },
  nonLegend: {
    key: 'nonLegend',
    label: '不含传说',
    pushField: 'pushNonLegendTeams',
    maxPushField: 'maxPushNonLegendTeams',
    allowLegend: false,
    allowLegMega: false,
    allowFarmRegMega: true,
    subsets: ['nonLegendNoFarmMega']
  },
  nonLegendNoFarmMega: {
    key: 'nonLegendNoFarmMega',
    label: '不含传说与刷取Mega',
    pushField: 'pushNonLegendNoFarmMegaTeams',
    maxPushField: 'maxPushNonLegendNoFarmMegaTeams',
    allowLegend: false,
    allowLegMega: false,
    allowFarmRegMega: false,
    subsets: []
  }
};

const MODE_ORDER = [
  'nonLegendNoFarmMega',
  'nonLegend',
  'noLegOrFarmMega',
  'noFarmRegMega',
  'noLegMega',
  'withLegend'
];

function isLegendMon(g, id) {
  const d = g.Game.DEX?.[id];
  return Boolean(d?.legendary || d?.mythical);
}

function isMegaMon(g, id) {
  return Boolean(g.FORMS?.isMega?.(id) || g.Game.DEX?.[id]?.mega);
}

function isLegendMega(g, id) {
  return isLegendMon(g, id) && isMegaMon(g, id);
}

function isFarmedRegMega(g, id) {
  return !isLegendMon(g, id) && isMegaMon(g, id) && !FREE_OR_MILESTONE_REG_MEGA_SET.has(id);
}

function hasTeamApart(g, a, b) {
  for (const [apA, apList] of g.CONFIG.TEAM_APART || []) {
    if ((a === apA && apList.includes(b)) || (b === apA && apList.includes(a))) return true;
  }
  return false;
}

/**
 * 原版 EventTeam.We -> Game.keepOne 单支 3 人队合法性校验
 */
function isSingleTeamLegal(g, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 3) return false;
  if (ids.length !== new Set(ids).size) return false;
  let megaCount = 0;
  const singleKeys = new Set();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (isExcludedUgId(g, id)) return false;
    if (isMegaMon(g, id)) {
      megaCount++;
      if (megaCount > 1) return false;
    }
    const sk = g.FORMS?.single?.(id);
    if (sk != null) {
      if (singleKeys.has(sk)) return false;
      singleKeys.add(sk);
    }
    for (let j = i + 1; j < ids.length; j++) {
      if (hasTeamApart(g, id, ids[j])) return false;
    }
  }
  return true;
}

/**
 * 判断某主题下的 3 或 6 只成员集合是否能合法拆分为 1 队或 2 队
 */
function canFormTeams(g, ids, teamCount) {
  if (ids.length !== new Set(ids).size) return false;
  if (ids.some((id) => isExcludedUgId(g, id))) return false;
  if (teamCount === 1) {
    return ids.length <= 3 && isSingleTeamLegal(g, ids);
  }
  // 2 队（最多 6 只）：先检查快速全局上限，若满 6 只再验证至少存在一组 3+3 合法拆分
  let megaCount = 0;
  const singleCounts = new Map();
  for (const id of ids) {
    if (isMegaMon(g, id)) {
      megaCount++;
      if (megaCount > 2) return false;
    }
    const sk = g.FORMS?.single?.(id);
    if (sk != null) {
      const cnt = (singleCounts.get(sk) || 0) + 1;
      if (cnt > 2) return false;
      singleCounts.set(sk, cnt);
    }
  }
  if (ids.length < 6) {
    // 验证能否装入两个 ≤3 人的合法半成品桶
    const backtrack = (idx, a, b) => {
      if (idx === ids.length) return true;
      const x = ids[idx];
      if (a.length < 3 && isSingleTeamLegal(g, [...a, x])) {
        if (backtrack(idx + 1, [...a, x], b)) return true;
      }
      if (b.length < 3 && isSingleTeamLegal(g, [...b, x])) {
        if (backtrack(idx + 1, a, [...b, x])) return true;
      }
      return false;
    };
    return backtrack(0, [], []);
  }
  for (let b = 1; b < 6; b++) {
    for (let c = b + 1; c < 6; c++) {
      const aSet = new Set([0, b, c]);
      const rest = [0, 1, 2, 3, 4, 5].filter((x) => !aSet.has(x));
      const A = [0, b, c].map((i) => ids[i]);
      const B = rest.map((i) => ids[i]);
      if (isSingleTeamLegal(g, A) && isSingleTeamLegal(g, B)) return true;
    }
  }
  return false;
}

/**
 * 枚举所有把 dailyTrips 趟分配给 numThemes 个副本（每副本 1..2 趟）的向量
 */
function buildTripCountVectors(numThemes, dailyTrips) {
  const vectors = [];
  const cur = new Array(numThemes).fill(1);
  const dfs = (idx, rem) => {
    if (idx === numThemes) {
      if (rem === 0) vectors.push([...cur]);
      return;
    }
    const maxHere = Math.min(2, rem - (numThemes - idx - 1));
    const minHere = Math.max(1, rem - 2 * (numThemes - idx - 1));
    for (let c = minHere; c <= maxHere; c++) {
      cur[idx] = c;
      dfs(idx + 1, rem - c);
    }
  };
  dfs(0, dailyTrips);
  return vectors;
}

function solveInitialNAssignment(poolResults, g, tripCounts, candidates, { maxKantoStarterMega = Infinity } = {}) {
  const themeKeys = poolResults.map((r) => r.key);
  const numThemes = themeKeys.length;
  const scoreOf = (thIdx, id) => poolResults[thIdx].r5ScoreById?.[id] || 0;
  const assigned = themeKeys.map(() => []);
  const targetSizes = tripCounts.map((c) => c * 3);
  const maxSlotsPerTheme = Math.max(...targetSizes);

  const isGloballyUnused = (id, ignore = []) => {
    if (isExcludedUgId(g, id)) return false;
    const ign = new Set(ignore);
    let starterCount = 0;
    for (const arr of assigned) {
      for (const x of arr) {
        if (ign.has(x)) continue;
        if (x === id) return false;
        if (maxKantoStarterMega < Infinity && KANTO_STARTER_MEGA_SET.has(x)) starterCount++;
      }
    }
    if (maxKantoStarterMega < Infinity && KANTO_STARTER_MEGA_SET.has(id) && starterCount >= maxKantoStarterMega) {
      return false;
    }
    return true;
  };

  for (let round = 0; round < maxSlotsPerTheme; round++) {
    const order = themeKeys
      .map((_, i) => i)
      .filter((i) => assigned[i].length < targetSizes[i])
      .sort((a, b) => {
        const bestA = Math.max(
          0,
          ...candidates
            .filter((id) => isGloballyUnused(id) && canFormTeams(g, [...assigned[a], id], tripCounts[a]))
            .map((id) => scoreOf(a, id))
        );
        const bestB = Math.max(
          0,
          ...candidates
            .filter((id) => isGloballyUnused(id) && canFormTeams(g, [...assigned[b], id], tripCounts[b]))
            .map((id) => scoreOf(b, id))
        );
        return bestA - bestB;
      });
    for (const thIdx of order) {
      const legal = candidates.filter(
        (id) => isGloballyUnused(id) && canFormTeams(g, [...assigned[thIdx], id], tripCounts[thIdx])
      );
      legal.sort((a, b) => {
        const avgOtherA =
          themeKeys.reduce((acc, _, j) => (j === thIdx ? acc : acc + scoreOf(j, a)), 0) / Math.max(1, numThemes - 1);
        const avgOtherB =
          themeKeys.reduce((acc, _, j) => (j === thIdx ? acc : acc + scoreOf(j, b)), 0) / Math.max(1, numThemes - 1);
        return scoreOf(thIdx, b) - avgOtherB * 0.35 - (scoreOf(thIdx, a) - avgOtherA * 0.35) || scoreOf(thIdx, b) - scoreOf(thIdx, a);
      });
      if (legal[0] != null) assigned[thIdx].push(legal[0]);
    }
  }

  // 局部代理精调
  let improved = true;
  let iter = 0;
  while (improved && iter < 80) {
    improved = false;
    iter++;
    for (let t1 = 0; t1 < numThemes; t1++) {
      for (let t2 = t1 + 1; t2 < numThemes; t2++) {
        for (let i = 0; i < assigned[t1].length; i++) {
          for (let j = 0; j < assigned[t2].length; j++) {
            const a = assigned[t1][i];
            const b = assigned[t2][j];
            if (scoreOf(t1, b) + scoreOf(t2, a) <= scoreOf(t1, a) + scoreOf(t2, b)) continue;
            const n1 = [...assigned[t1]];
            const n2 = [...assigned[t2]];
            n1[i] = b;
            n2[j] = a;
            if (!canFormTeams(g, n1, tripCounts[t1]) || !canFormTeams(g, n2, tripCounts[t2])) continue;
            assigned[t1] = n1;
            assigned[t2] = n2;
            improved = true;
          }
        }
      }
    }
    for (let t = 0; t < numThemes; t++) {
      for (let i = 0; i < assigned[t].length; i++) {
        const cur = assigned[t][i];
        let bestId = cur;
        let bestScore = scoreOf(t, cur);
        for (const cand of candidates) {
          const s = scoreOf(t, cand);
          if (s <= bestScore) continue;
          if (!isGloballyUnused(cand, [cur])) continue;
          const nextArr = [...assigned[t]];
          nextArr[i] = cand;
          if (canFormTeams(g, nextArr, tripCounts[t])) {
            bestScore = s;
            bestId = cand;
          }
        }
        if (bestId !== cur) {
          assigned[t][i] = bestId;
          improved = true;
        }
      }
    }
  }

  const complete = assigned.every((arr, ti) => arr.length === targetSizes[ti] && canFormTeams(g, arr, tripCounts[ti]));
  const proxySum = assigned.reduce((acc, arr, ti) => acc + arr.reduce((s, id) => s + scoreOf(ti, id), 0), 0);
  return { assigned, proxySum, complete };
}

/**
 * 阶段 2B：跨副本联合实战优化（以 dailyTrips 趟真实碎片等值之和最大化为目标）
 */
async function optimizeGlobalByRealShardEq(
  pool,
  poolResults,
  g,
  {
    allowLegend,
    allowLegMega = true,
    allowFarmRegMega = true,
    dailyTrips,
    label,
    fastTrials = false,
    warmStartRosters = []
  }
) {
  const themeKeys = poolResults.map((r) => r.key);
  const numThemes = themeKeys.length;
  const scoreOf = (thIdx, id) => poolResults[thIdx].r5ScoreById?.[id] || 0;
  const maxKantoStarterMega = allowFarmRegMega ? Infinity : 1;

  const candidateSet = new Set();
  for (const r of poolResults) {
    for (const idStr of Object.keys(r.r5ScoreById || {})) {
      const id = Number(idStr);
      const isLeg = isLegendMon(g, id);
      if (!allowLegend && isLeg) continue;
      if (!allowLegMega && isLeg && isMegaMon(g, id)) continue;
      if (!allowFarmRegMega && isFarmedRegMega(g, id)) continue;
      if (!isExcludedUgId(g, id)) candidateSet.add(id);
    }
  }
  const candidates = [...candidateSet];

  // 从所有合法且满员的 10 趟副本分配向量中选代理总分最高的前 3 个进行真实初始评估
  const countVectors = buildTripCountVectors(numThemes, dailyTrips);
  const vectorRanked = countVectors
    .map((vc) => ({
      tripCounts: vc,
      ...solveInitialNAssignment(poolResults, g, vc, candidates, { maxKantoStarterMega })
    }))
    .filter((v) => v.complete)
    .sort((a, b) => b.proxySum - a.proxySum);

  const isRosterLegal = (roster) => {
    if (!roster || !Array.isArray(roster.assigned) || roster.assigned.length !== numThemes) return false;
    const seen = new Set();
    let starterCount = 0;
    for (let ti = 0; ti < numThemes; ti++) {
      const arr = roster.assigned[ti];
      const tc = roster.tripCounts?.[ti];
      if (!Array.isArray(arr) || (tc !== 1 && tc !== 2) || arr.length !== tc * 3) return false;
      if (!canFormTeams(g, arr, tc)) return false;
      for (const id of arr) {
        if (!candidateSet.has(id) || seen.has(id)) return false;
        seen.add(id);
        if (maxKantoStarterMega < Infinity && KANTO_STARTER_MEGA_SET.has(id)) {
          starterCount++;
          if (starterCount > maxKantoStarterMega) return false;
        }
      }
    }
    return seen.size === dailyTrips * 3;
  };

  const evalTheme = (ti, ids, tripCount, light = fastTrials) => {
    if (tripCount === 1) return pool.call(themeKeys[ti], { kind: 'eval-3-fast', ids3: ids, light });
    return pool.call(themeKeys[ti], { kind: 'eval-6-fast', ids6: ids, light });
  };
  const evalThemeLight = (ti, ids, tripCount) => evalTheme(ti, ids, tripCount, true);
  const evalThemeExact = (ti, ids, tripCount) => evalTheme(ti, ids, tripCount, false);

  const initCandidates = [];
  const initSigs = new Set();
  const pushInitCand = (cand, isWarm = false) => {
    if (!isRosterLegal(cand)) return;
    const sig = cand.assigned.map((a) => [...a].sort((x, y) => x - y).join(',')).join('|');
    if (initSigs.has(sig)) return;
    initSigs.add(sig);
    initCandidates.push({ ...cand, isWarm });
  };
  for (const ws of warmStartRosters) pushInitCand(ws, true);
  const proxyInitLimit = warmStartRosters.length > 0 && fastTrials ? 2 : 3;
  for (const cand of vectorRanked.slice(0, Math.min(proxyInitLimit, vectorRanked.length))) {
    pushInitCand(cand, false);
  }

  // 初值选择：先在快筛下初评（复用缓存），再对全部热启动 + 最优新初始解用 4 局同口径精确比对择优
  const initLightScored = [];
  for (const cand of initCandidates) {
    const lightEvals = fastTrials
      ? await Promise.all(themeKeys.map((_, ti) => evalThemeLight(ti, cand.assigned[ti], cand.tripCounts[ti])))
      : null;
    if (lightEvals && lightEvals.some((e) => !e)) continue;
    const lightSum = lightEvals ? lightEvals.reduce((a, x) => a + x.totalShardEq, 0) : 0;
    initLightScored.push({ cand, lightEvals, lightSum });
  }
  initLightScored.sort((a, b) => b.lightSum - a.lightSum);
  const exactInitPool = [];
  const exactInitSigs = new Set();
  for (const item of initLightScored) {
    const sig = item.cand.assigned.map((a) => [...a].sort((x, y) => x - y).join(',')).join('|');
    if (item.cand.isWarm || exactInitPool.length < 3) {
      if (!exactInitSigs.has(sig)) {
        exactInitSigs.add(sig);
        exactInitPool.push(item);
      }
    }
  }

  let bestInit = null;
  for (const item of exactInitPool) {
    const { cand, lightEvals } = item;
    const exactEvals = await Promise.all(
      themeKeys.map((_, ti) => evalThemeExact(ti, cand.assigned[ti], cand.tripCounts[ti]))
    );
    if (exactEvals.some((e) => !e)) continue;
    const sum = exactEvals.reduce((a, x) => a + x.totalShardEq, 0);
    if (!bestInit || sum > bestInit.sum) {
      bestInit = {
        tripCounts: [...cand.tripCounts],
        assigned: cand.assigned.map((a) => [...a]),
        themeEvals: exactEvals,
        lightThemeEvals: lightEvals || exactEvals,
        sum
      };
    }
  }
  if (!bestInit) {
    throw new Error(`[${label}] 无法找到满足 ${dailyTrips} 趟合法满员分配的初始解`);
  }

  const tripCounts = bestInit.tripCounts;
  const assigned = bestInit.assigned;
  const themeEvals = bestInit.themeEvals;
  const lightThemeEvals = bestInit.lightThemeEvals;
  const sumTotal = () => themeEvals.reduce((a, x) => a + x.totalShardEq, 0);
  const initSum = sumTotal();
  const countStr = themeKeys.map((tk, i) => `${THEME_SHORT_ZH[tk]}×${tripCounts[i]}`).join(' ');
  console.log(`  [${label}] 初始 ${dailyTrips} 趟(${countStr}) 4 局实战总碎片等值 = ${initSum}`);

  const isGlobalFree = (candId, ignoreIds = []) => {
    if (isExcludedUgId(g, candId)) return false;
    const ign = new Set(ignoreIds);
    const used = assigned.flat();
    let starterCount = 0;
    for (const x of used) {
      if (ign.has(x)) continue;
      if (x === candId) return false;
      if (maxKantoStarterMega < Infinity && KANTO_STARTER_MEGA_SET.has(x)) starterCount++;
    }
    if (maxKantoStarterMega < Infinity && KANTO_STARTER_MEGA_SET.has(candId) && starterCount >= maxKantoStarterMega) {
      return false;
    }
    return true;
  };

  // Pass 1：替补升级（2 局快筛入围 -> 4 局精确复验确认真提升，彻底杜绝 2 局噪声倒退）
  const unusedTopK = fastTrials ? 4 : 6;
  for (let pass = 0; pass < 2; pass++) {
    let anyChanged = false;
    const candTasks = [];
    for (let ti = 0; ti < numThemes; ti++) {
      const weakestSlots = assigned[ti]
        .map((id, slotIdx) => ({ id, slotIdx, sc: scoreOf(ti, id) }))
        .sort((a, b) => a.sc - b.sc)
        .slice(0, 2);

      const trials = [];
      for (const w of weakestSlots) {
        const legalUnused = candidates
          .filter((id) => isGlobalFree(id, [w.id]))
          .sort((a, b) => scoreOf(ti, b) - scoreOf(ti, a))
          .slice(0, unusedTopK);
        for (const u of legalUnused) {
          if (scoreOf(ti, u) >= w.sc - 25) {
            const nextArr = [...assigned[ti]];
            nextArr[w.slotIdx] = u;
            if (canFormTeams(g, nextArr, tripCounts[ti])) {
              trials.push({ ti, slotIdx: w.slotIdx, newId: u, nextArr });
            }
          }
        }
      }
      candTasks.push({ ti, trials });
    }

    const positivePerTheme = await Promise.all(
      candTasks.map(async ({ ti, trials }) => {
        const shortlisted = [];
        for (const tr of trials) {
          if (fastTrials) {
            const evLight = await evalThemeLight(ti, tr.nextArr, tripCounts[ti]);
            if (!evLight) continue;
            const lightGain = evLight.totalShardEq - lightThemeEvals[ti].totalShardEq;
            if (lightGain > 0) shortlisted.push({ ...tr, evLight, lightGain });
          } else {
            shortlisted.push({ ...tr, evLight: null, lightGain: 1 });
          }
        }
        shortlisted.sort((a, b) => b.lightGain - a.lightGain);
        const verifyList = fastTrials ? shortlisted.slice(0, 3) : shortlisted;
        const wins = [];
        for (const tr of verifyList) {
          const evExact = await evalThemeExact(ti, tr.nextArr, tripCounts[ti]);
          if (!evExact) continue;
          const gain = evExact.totalShardEq - themeEvals[ti].totalShardEq;
          if (gain > 0) wins.push({ ...tr, ev: evExact, evLight: tr.evLight || evExact, gain });
        }
        return wins;
      })
    );

    const allWins = positivePerTheme.flat().sort((a, b) => b.gain - a.gain);
    const claimed = new Set();
    const updatedThemes = new Set();
    for (const bt of allWins) {
      if (updatedThemes.has(bt.ti) || claimed.has(bt.newId)) continue;
      if (!isGlobalFree(bt.newId, [assigned[bt.ti][bt.slotIdx]])) continue;
      claimed.add(bt.newId);
      updatedThemes.add(bt.ti);
      const oldName = assigned[bt.ti][bt.slotIdx];
      const prevEq = themeEvals[bt.ti].totalShardEq;
      assigned[bt.ti][bt.slotIdx] = bt.newId;
      themeEvals[bt.ti] = bt.ev;
      lightThemeEvals[bt.ti] = bt.evLight;
      anyChanged = true;
      console.log(
        `    + [${label}] 替补升级(4局确认) ${THEME_SHORT_ZH[themeKeys[bt.ti]]}: #${oldName} -> #${bt.newId} (+${bt.ev.totalShardEq - prevEq} -> 副本${bt.ev.totalShardEq}, 总计=${sumTotal()})`
      );
    }
    if (!anyChanged) break;
  }

  // Pass 2：跨副本两两互换实战检验（2 局快筛 -> 4 局精确确认，完整阵容签名去重）
  const testedPairKeys = new Set();
  const maxSwapRounds = fastTrials ? 4 : 5;
  for (let round = 0; round < maxSwapRounds; round++) {
    const swapCands = [];
    for (let t1 = 0; t1 < numThemes; t1++) {
      for (let t2 = t1 + 1; t2 < numThemes; t2++) {
        for (let i = 0; i < assigned[t1].length; i++) {
          for (let j = 0; j < assigned[t2].length; j++) {
            const a = assigned[t1][i];
            const b = assigned[t2][j];
            const delta = scoreOf(t1, b) + scoreOf(t2, a) - (scoreOf(t1, a) + scoreOf(t2, b));
            if (delta < -22) continue;
            const n1 = [...assigned[t1]];
            const n2 = [...assigned[t2]];
            n1[i] = b;
            n2[j] = a;
            if (!canFormTeams(g, n1, tripCounts[t1]) || !canFormTeams(g, n2, tripCounts[t2])) continue;
            const sig1 = [...assigned[t1]].sort((x, y) => x - y).join(',');
            const sig2 = [...assigned[t2]].sort((x, y) => x - y).join(',');
            const pk = `${t1}[${sig1}]:${a}<->${t2}[${sig2}]:${b}`;
            if (!testedPairKeys.has(pk)) {
              swapCands.push({ t1, t2, i, j, a, b, n1, n2, delta, pk });
            }
          }
        }
      }
    }
    swapCands.sort((x, y) => y.delta - x.delta);

    const usedThemes = new Set();
    const batch = [];
    for (const sc of swapCands) {
      if (usedThemes.has(sc.t1) || usedThemes.has(sc.t2)) continue;
      usedThemes.add(sc.t1);
      usedThemes.add(sc.t2);
      testedPairKeys.add(sc.pk);
      batch.push(sc);
      if (batch.length >= 3) break;
    }
    if (!batch.length) break;

    const batchResults = await Promise.all(
      batch.map(async (sc) => {
        let ev1L = null;
        let ev2L = null;
        if (fastTrials) {
          [ev1L, ev2L] = await Promise.all([
            evalThemeLight(sc.t1, sc.n1, tripCounts[sc.t1]),
            evalThemeLight(sc.t2, sc.n2, tripCounts[sc.t2])
          ]);
          if (!ev1L || !ev2L) return { ...sc, gain: -1 };
          const lightBefore = lightThemeEvals[sc.t1].totalShardEq + lightThemeEvals[sc.t2].totalShardEq;
          const lightAfter = ev1L.totalShardEq + ev2L.totalShardEq;
          if (lightAfter <= lightBefore) return { ...sc, gain: -1 };
        }
        const [ev1, ev2] = await Promise.all([
          evalThemeExact(sc.t1, sc.n1, tripCounts[sc.t1]),
          evalThemeExact(sc.t2, sc.n2, tripCounts[sc.t2])
        ]);
        if (!ev1 || !ev2) return { ...sc, gain: -1 };
        const beforeSum = themeEvals[sc.t1].totalShardEq + themeEvals[sc.t2].totalShardEq;
        const afterSum = ev1.totalShardEq + ev2.totalShardEq;
        return { ...sc, ev1, ev2, ev1L: ev1L || ev1, ev2L: ev2L || ev2, gain: afterSum - beforeSum };
      })
    );

    let accepted = 0;
    for (const br of batchResults) {
      if (br.gain > 0) {
        assigned[br.t1] = br.n1;
        assigned[br.t2] = br.n2;
        themeEvals[br.t1] = br.ev1;
        themeEvals[br.t2] = br.ev2;
        lightThemeEvals[br.t1] = br.ev1L;
        lightThemeEvals[br.t2] = br.ev2L;
        accepted++;
        console.log(
          `    ⇄ [${label}] 跨副本互换提升(4局确认): ${THEME_SHORT_ZH[themeKeys[br.t1]]}(#${br.a}) <-> ${THEME_SHORT_ZH[themeKeys[br.t2]]}(#${br.b}) (+${br.gain} 碎片等值, 总计=${sumTotal()})`
        );
      }
    }
    if (accepted === 0 && round >= 2) break;
  }

  // Pass 3：趟数迁移实测（2 局快筛 -> 4 局精确确认）
  const maxShiftRounds = fastTrials ? 2 : 3;
  for (let shiftRound = 0; shiftRound < maxShiftRounds; shiftRound++) {
    const twoIdx = themeKeys.map((_, i) => i).filter((i) => tripCounts[i] === 2);
    const oneIdx = themeKeys.map((_, i) => i).filter((i) => tripCounts[i] === 1);
    if (!twoIdx.length || !oneIdx.length) break;

    const shiftCandidates = [];
    for (const tFrom of twoIdx) {
      const sortedTeams = [...themeEvals[tFrom].teams].sort((a, b) => b.r5.shardEq - a.r5.shardEq);
      const keepIds = [...sortedTeams[0].ids];
      const dropIds = [...sortedTeams[1].ids];
      const evKeepL = fastTrials ? await evalThemeLight(tFrom, keepIds, 1) : null;
      if (fastTrials && !evKeepL) continue;

      const globalAfterDrop = new Set(assigned.flat().filter((id) => !dropIds.includes(id)));
      const baseStarterCount = [...globalAfterDrop].filter((id) => KANTO_STARTER_MEGA_SET.has(id)).length;
      for (const tTo of oneIdx) {
        const poolAdd = candidates
          .filter((id) => !globalAfterDrop.has(id))
          .sort((a, b) => scoreOf(tTo, b) - scoreOf(tTo, a));
        const add3 = [];
        let curStarterCount = baseStarterCount;
        for (const id of poolAdd) {
          if (add3.length >= 3) break;
          if (maxKantoStarterMega < Infinity && KANTO_STARTER_MEGA_SET.has(id) && curStarterCount >= maxKantoStarterMega) {
            continue;
          }
          if (canFormTeams(g, [...assigned[tTo], ...add3, id], 2)) {
            add3.push(id);
            if (KANTO_STARTER_MEGA_SET.has(id)) curStarterCount++;
          }
        }
        if (add3.length < 3) continue;
        const next6 = [...assigned[tTo], ...add3];
        if (fastTrials) {
          const evExpandL = await evalThemeLight(tTo, next6, 2);
          if (!evExpandL) continue;
          const beforeLight = lightThemeEvals[tFrom].totalShardEq + lightThemeEvals[tTo].totalShardEq;
          const afterLight = evKeepL.totalShardEq + evExpandL.totalShardEq;
          const lightGain = afterLight - beforeLight;
          if (lightGain > 0) {
            shiftCandidates.push({ tFrom, tTo, keepIds, next6, evKeepL, evExpandL, lightGain });
          }
        } else {
          shiftCandidates.push({ tFrom, tTo, keepIds, next6, evKeepL: null, evExpandL: null, lightGain: 1 });
        }
      }
    }
    shiftCandidates.sort((a, b) => b.lightGain - a.lightGain);
    const verifyShifts = fastTrials ? shiftCandidates.slice(0, 3) : shiftCandidates;

    let bestShift = null;
    for (const sc of verifyShifts) {
      const [evKeep, evExpand] = await Promise.all([
        evalThemeExact(sc.tFrom, sc.keepIds, 1),
        evalThemeExact(sc.tTo, sc.next6, 2)
      ]);
      if (!evKeep || !evExpand) continue;
      const beforePair = themeEvals[sc.tFrom].totalShardEq + themeEvals[sc.tTo].totalShardEq;
      const afterPair = evKeep.totalShardEq + evExpand.totalShardEq;
      const gain = afterPair - beforePair;
      if (gain > 0 && (!bestShift || gain > bestShift.gain)) {
        bestShift = {
          ...sc,
          evKeep,
          evExpand,
          evKeepL: sc.evKeepL || evKeep,
          evExpandL: sc.evExpandL || evExpand,
          gain
        };
      }
    }
    if (!bestShift) break;
    tripCounts[bestShift.tFrom] = 1;
    tripCounts[bestShift.tTo] = 2;
    assigned[bestShift.tFrom] = bestShift.keepIds;
    assigned[bestShift.tTo] = bestShift.next6;
    themeEvals[bestShift.tFrom] = bestShift.evKeep;
    themeEvals[bestShift.tTo] = bestShift.evExpand;
    lightThemeEvals[bestShift.tFrom] = bestShift.evKeepL;
    lightThemeEvals[bestShift.tTo] = bestShift.evExpandL;
    console.log(
      `    ⇅ [${label}] 趟数迁移(4局确认): ${THEME_SHORT_ZH[themeKeys[bestShift.tFrom]]}(2→1) -> ${THEME_SHORT_ZH[themeKeys[bestShift.tTo]]}(1→2) (+${bestShift.gain} 碎片等值, 总计=${sumTotal()})`
    );
  }

  const finalSum = sumTotal();
  if (finalSum < initSum) {
    throw new Error(`[${label}] 同口径 4 局联合优化出现倒退: ${initSum} -> ${finalSum}`);
  }
  console.log(`  [${label}] 联合优化完成(4 局同口径): ${initSum} -> ${finalSum} 碎片等值 (+${finalSum - initSum})`);
  const teamsByTheme = {};
  themeKeys.forEach((tk, ti) => {
    teamsByTheme[tk] = themeEvals[ti].teams.map((t) => t.ids);
  });
  return teamsByTheme;
}

/**
 * 精确最小化 4 槽最大耗时的 10 趟分配器（每槽至多 maxTripsPerSlot=3 趟）
 */
function solveExact4SlotSchedule(items, slotCount = 4) {
  const n = items.length;
  const maxPerSlot = n; // 原版 4 个槽位无固定每槽趟数上限，且同一槽位不能重复同一副本
  const durs = items.map((it) => it.options[it.chosenIdx].durationMin);
  const order = items.map((_, i) => i).sort((a, b) => durs[b] - durs[a]);

  // 初始贪心上界（LPT，优先避开同副本同槽）
  const greedyBins = Array.from({ length: slotCount }, () => ({ sum: 0, idx: [], themes: new Set() }));
  for (const id of order) {
    const tk = items[id].themeKey;
    const noDup = greedyBins.filter((b) => !b.themes.has(tk)).sort((a, b) => a.sum - b.sum);
    const target = (noDup.length ? noDup : [...greedyBins].sort((a, b) => a.sum - b.sum))[0];
    target.idx.push(id);
    target.sum += durs[id];
    target.themes.add(tk);
  }
  let bestMax = greedyBins.some((b) => b.themes.size < b.idx.length)
    ? Infinity
    : Math.max(...greedyBins.map((b) => b.sum));
  let bestAssign = greedyBins.map((b) => [...b.idx]);

  const bins = Array.from({ length: slotCount }, () => ({ sum: 0, idx: [], themes: new Set() }));
  const dfs = (pos, curMax) => {
    if (curMax >= bestMax) return;
    if (pos === n) {
      bestMax = curMax;
      bestAssign = bins.map((b) => [...b.idx]);
      return;
    }
    const itemIdx = order[pos];
    const d = durs[itemIdx];
    const tk = items[itemIdx].themeKey;
    const seenStates = new Set();
    for (let s = 0; s < slotCount; s++) {
      if (bins[s].idx.length >= maxPerSlot) continue;
      if (bins[s].themes.has(tk)) continue; // 同一槽位禁止重复安排同一副本，对齐原版换副本机制
      const stateKey = `${bins[s].sum}|${[...bins[s].themes].sort().join(',')}`;
      if (seenStates.has(stateKey)) continue;
      seenStates.add(stateKey);
      const nextSum = bins[s].sum + d;
      if (nextSum >= bestMax) continue;
      bins[s].sum = nextSum;
      bins[s].idx.push(itemIdx);
      bins[s].themes.add(tk);
      dfs(pos + 1, Math.max(curMax, nextSum));
      bins[s].themes.delete(tk);
      bins[s].idx.pop();
      bins[s].sum -= d;
    }
  };
  dfs(0, 0);
  if (!Number.isFinite(bestMax)) {
    bestMax = Math.max(...greedyBins.map((b) => b.sum));
  }

  const slots = bestAssign.map((idxs, slotIdx) => {
    const sortedTrips = [...idxs]
      .sort((a, b) => durs[b] - durs[a])
      .map((i) => {
        const it = items[i];
        const cur = it.options[it.chosenIdx];
        return {
          themeKey: it.themeKey,
          themeZh: it.themeZh,
          tierNo: it.tm.tierNo,
          namesZh: it.tm.namesZh,
          fromFloor: cur.fromFloor,
          avgFloor: cur.avgFloor,
          shardEq: cur.shardEq,
          durationMin: cur.durationMin
        };
      });
    return {
      slotNo: slotIdx + 1,
      totalMin: sortedTrips.reduce((a, t) => a + t.durationMin, 0),
      totalShardEq: sortedTrips.reduce((a, t) => a + t.shardEq, 0),
      trips: sortedTrips
    };
  });

  const dursDesc = [...durs].sort((a, b) => b - a);
  const worst3Min = (dursDesc[0] || 0) + (dursDesc[1] || 0) + (dursDesc[2] || 0);
  const totalShardEq = items.reduce((a, it) => a + it.options[it.chosenIdx].shardEq, 0);
  const totalMin = durs.reduce((a, x) => a + x, 0);
  return { slots, maxSlotMin: bestMax, worst3Min, totalShardEq, totalMin };
}

/**
 * 24 小时（4 槽共 10 趟）巴黎日无缝放置调度与起步层优化器
 * 原版按巴黎日重置次数（10 趟），不再有 8 小时硬中断；目标是让 4 槽均可在 24h 内完成全部 10 趟：
 * - 单槽安全上界：1350 分钟（22.5h，预留波动缓冲）
 * - 最慢 3 趟安全上界：1380 分钟（23.0h）
 */
function apply24hSeamlessSchedule(themes, fieldKey, maxSlots = 4) {
  const MAX_SLOT_MIN = 1350;
  const MAX_WORST3_MIN = 1380;
  const HARD_DAY_MIN = 1440;

  const items = [];
  for (const th of themes) {
    for (const tm of th[fieldKey]) {
      const options = [...tm.r5.byFromFloor];
      let chosenIdx = 0;
      for (let i = 1; i < options.length; i++) {
        if (
          options[i].shardEq > options[chosenIdx].shardEq ||
          (options[i].shardEq === options[chosenIdx].shardEq && options[i].durationMin < options[chosenIdx].durationMin)
        ) {
          chosenIdx = i;
        }
      }
      items.push({ themeKey: th.key, themeZh: th.shortZh, tm, options, chosenIdx });
    }
  }

  let guard = 0;
  while (guard++ < 40) {
    const plan = solveExact4SlotSchedule(items, maxSlots);
    if (plan.maxSlotMin <= MAX_SLOT_MIN && plan.worst3Min <= MAX_WORST3_MIN) break;

    let bestMove = null;
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const cur = it.options[it.chosenIdx];
      for (let oi = 0; oi < it.options.length; oi++) {
        const cand = it.options[oi];
        if (cand.durationMin >= cur.durationMin) continue;
        const savedMin = cur.durationMin - cand.durationMin;
        const lossEq = Math.max(0, cur.shardEq - cand.shardEq);
        // 零损失优先选省时最多的起步层；有损失选每分钟损失最低者
        const score = cur.shardEq > cand.shardEq ? lossEq / savedMin : -savedMin;
        if (!bestMove || score < bestMove.score) {
          bestMove = { idx, oi, score };
        }
      }
    }
    if (!bestMove) break;
    items[bestMove.idx].chosenIdx = bestMove.oi;
  }

  let adjustedCount = 0;
  for (const it of items) {
    const chosen = it.options[it.chosenIdx];
    const r5 = it.tm.r5;
    if (r5.bestFromFloor !== chosen.fromFloor) adjustedCount++;
    r5.bestFromFloor = chosen.fromFloor;
    r5.avgFloor = chosen.avgFloor;
    r5.maxFloor = chosen.maxFloor;
    r5.shardEq = chosen.shardEq;
    r5.directShards = chosen.directShards;
    r5.g2 = chosen.g2;
    r5.g3 = chosen.g3;
    r5.g4 = chosen.g4;
    r5.gold = chosen.gold;
    r5.durationMin = chosen.durationMin;
    r5.shardEqPerHour = chosen.shardEqPerHour;
  }

  const finalPlan = solveExact4SlotSchedule(items, maxSlots);
  const maxSingleMin = Math.max(...items.map((it) => it.options[it.chosenIdx].durationMin));
  const feasible = finalPlan.maxSlotMin <= HARD_DAY_MIN;
  if (!feasible || finalPlan.maxSlotMin > MAX_SLOT_MIN) {
    console.warn(
      `  ⚠ [${fieldKey}] 24h 调度警告: feasible=${feasible}, maxSingle=${maxSingleMin}m, worst3=${finalPlan.worst3Min}m, maxSlot=${finalPlan.maxSlotMin}m`
    );
  }
  return {
    feasible,
    tripCount: items.length,
    adjustedCount,
    totalShardEq: finalPlan.totalShardEq,
    totalDurationMin: finalPlan.totalMin,
    maxSingleMin,
    maxSlotMin: finalPlan.maxSlotMin,
    worst3Min: finalPlan.worst3Min,
    slots: finalPlan.slots
  };
}

async function main() {
  const t0 = Date.now();
  const siteMeta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
  const cacheManifest = JSON.parse(fs.readFileSync(CACHE_MANIFEST_PATH, 'utf8'));
  if (siteMeta.build && cacheManifest.build && siteMeta.build !== cacheManifest.build) {
    throw new Error(`版本不一致: meta.json=${siteMeta.build}, cache/manifest.json=${cacheManifest.build}`);
  }

  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  const ugCfg = g.CONFIG.UNDERGROUND;
  const themeKeys = (ugCfg.THEMES || []).map((t) => t.key);
  const maxSlots = ugCfg.SLOTS + (ugCfg.SLOT_BUY || []).length;
  const maxDailyTrips = ugCfg.PER_DAY + (ugCfg.PER_BOUGHT || []).reduce((a, b) => a + b, 0);
  const maxUniqueMons = maxDailyTrips * ugCfg.TEAM;

  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length) || '';
  const requestedModes = onlyArg
    ? onlyArg
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  for (const mk of requestedModes) {
    if (!POOL_MODES[mk]) {
      throw new Error(`未知模式: ${mk}（允许: ${MODE_ORDER.join(', ')}）`);
    }
  }
  const maxPushOnly = process.argv.includes('--maxpush-only');
  const patchMaxPush = process.argv.includes('--patch-maxpush');
  const incremental = requestedModes.length > 0 || maxPushOnly || patchMaxPush;
  const activeModes = requestedModes.length > 0
    ? MODE_ORDER.filter((mk) => requestedModes.includes(mk))
    : [...MODE_ORDER];
  const skipMaxPushArg = process.argv.find((a) => a.startsWith('--skip-maxpush='))?.slice('--skip-maxpush='.length) || '';
  const skipMaxPushSet = new Set(
    skipMaxPushArg
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const fastTrials = process.argv.includes('--fast-trials') || incremental;

  const pool = new ThemeWorkerPool(themeKeys);

  const verifyDailyTeams = (map, modeCfg) => {
    const allTeams = Object.values(map).flat();
    const allIds = allTeams.flat();
    const uniqueIds = new Set(allIds);
    const illegalTeams = allTeams.filter((tm) => !isSingleTeamLegal(g, tm));
    const excludedCount = allIds.filter((id) => isExcludedUgId(g, id)).length;
    const forbiddenLegCount = !modeCfg.allowLegend
      ? allIds.filter((id) => isLegendMon(g, id)).length
      : 0;
    const forbiddenLegMegaCount = !modeCfg.allowLegMega
      ? allIds.filter((id) => isLegendMega(g, id)).length
      : 0;
    const forbiddenFarmRegMegaCount = !modeCfg.allowFarmRegMega
      ? allIds.filter((id) => isFarmedRegMega(g, id)).length
      : 0;
    const kantoStarterMegaCount = allIds.filter((id) => KANTO_STARTER_MEGA_SET.has(id)).length;
    const kantoViolation = !modeCfg.allowFarmRegMega && kantoStarterMegaCount > 1;
    console.log(
      `  [${modeCfg.label} ${maxUniqueMons}只] 趟=${allTeams.length}/${maxDailyTrips}，去重=${uniqueIds.size}/${maxUniqueMons}，非法单队=${illegalTeams.length}，禁493=${excludedCount}，禁传说=${forbiddenLegCount}，禁传说Mega=${forbiddenLegMegaCount}，禁刷取Mega=${forbiddenFarmRegMegaCount}，关都御三家Mega=${kantoStarterMegaCount}`
    );
    if (
      allTeams.length !== maxDailyTrips ||
      allIds.length !== maxUniqueMons ||
      uniqueIds.size !== maxUniqueMons ||
      illegalTeams.length > 0 ||
      excludedCount > 0 ||
      forbiddenLegCount > 0 ||
      forbiddenLegMegaCount > 0 ||
      forbiddenFarmRegMegaCount > 0 ||
      kantoViolation
    ) {
      throw new Error(`${modeCfg.label} 每日 ${maxDailyTrips} 趟合法性校验失败`);
    }
  };

  const teamsMapToRoster = (teamsMap) => {
    if (!teamsMap) return null;
    const tripCounts = themeKeys.map((tk) => (teamsMap[tk] || []).length);
    const assigned = themeKeys.map((tk) => (teamsMap[tk] || []).flat());
    return { tripCounts, assigned };
  };

  const extractTeamsMapFromThemes = (themesArr, pushField) => {
    if (!Array.isArray(themesArr) || !themesArr.length) return null;
    const byKey = new Map(themesArr.map((th) => [th.key, th]));
    const map = {};
    for (const tk of themeKeys) {
      const list = byKey.get(tk)?.[pushField];
      if (!Array.isArray(list) || !list.length) return null;
      map[tk] = list.map((tm) => [...tm.ids]);
    }
    return map;
  };

  const isTeamLegalForMode = (ids, cfg) => {
    if (!isSingleTeamLegal(g, ids)) return false;
    for (const id of ids) {
      if (!cfg.allowLegend && isLegendMon(g, id)) return false;
      if (!cfg.allowLegMega && isLegendMega(g, id)) return false;
      if (!cfg.allowFarmRegMega && isFarmedRegMega(g, id)) return false;
    }
    return true;
  };

  // 全池双向单调性收口（最高冲层 Top 3）：汇总单副本下 6 池全部已测队伍，按各池资格重筛取 Top 3 并校验严格单调
  const enforceMaxPushMonotonicity = (themesArr) => {
    const scoreMean = (tm) => tm.avgFloorExact ?? tm.avgFloor ?? 0;
    const cmp = (a, b) =>
      scoreMean(b) - scoreMean(a) ||
      b.shardEq - a.shardEq ||
      b.maxFloor - a.maxFloor ||
      a.ids.join(',').localeCompare(b.ids.join(','));

    for (const th of themesArr) {
      const unified = new Map();
      for (const mk of MODE_ORDER) {
        const arr = th[POOL_MODES[mk].maxPushField] || [];
        for (const tm of arr) {
          const sig = [...tm.ids].sort((a, b) => a - b).join(',');
          const prev = unified.get(sig);
          if (!prev || (tm.sampleRuns || 0) > (prev.sampleRuns || 0) || ((tm.sampleRuns || 0) === (prev.sampleRuns || 0) && cmp(tm, prev) < 0)) {
            unified.set(sig, tm);
          }
        }
      }
      const allUnique = [...unified.values()];

      for (const mk of MODE_ORDER) {
        const cfg = POOL_MODES[mk];
        const field = cfg.maxPushField;
        const own = Array.isArray(th[field]) ? th[field] : [];
        const merged = allUnique
          .filter((tm) => isTeamLegalForMode(tm.ids, cfg))
          .sort(cmp)
          .slice(0, 3)
          .map((tm, idx) => ({ ...tm, tierNo: idx + 1 }));
        if (!merged.length) continue;
        const oldTop = own[0];
        const newTop = merged[0];
        if (oldTop && newTop && scoreMean(newTop) > scoreMean(oldTop)) {
          console.log(
            `  ↑ [全池双向回填] ${THEME_SHORT_ZH[th.key]} ${cfg.label}: ${oldTop.namesZh.join('+')}(${scoreMean(oldTop)}F) -> ${newTop.namesZh.join('+')}(${scoreMean(newTop)}F)`
          );
        }
        th[field] = merged;
      }

      // 严格校验格单调性：任意超集冠军均层必须 >= 所有子集冠军均层
      for (const mk of MODE_ORDER) {
        const cfg = POOL_MODES[mk];
        const supTop = th[cfg.maxPushField]?.[0];
        if (!supTop) continue;
        for (const subKey of cfg.subsets) {
          const subTop = th[POOL_MODES[subKey].maxPushField]?.[0];
          if (!subTop) continue;
          if (scoreMean(supTop) + 1e-9 < scoreMean(subTop)) {
            throw new Error(
              `单调性校验失败: ${th.key} ${mk}(${scoreMean(supTop)}) < ${subKey}(${scoreMean(subTop)})`
            );
          }
        }
      }
    }
  };

  // 跨池单调性收口（每日 10 趟）：若某子集在最终 6 轮高精度评估下反超超集，则超集直接继承该子集合法排班
  const enforceDailyMonotonicity = (themesArr, schedules) => {
    for (const mk of MODE_ORDER) {
      const cfg = POOL_MODES[mk];
      let curSched = schedules[mk];
      if (!curSched) continue;
      for (const subKey of cfg.subsets) {
        const subSched = schedules[subKey];
        if (!subSched) continue;
        if (subSched.totalShardEq > curSched.totalShardEq && subSched.feasible) {
          console.log(
            `  ↑ [每日单调性收口] ${cfg.label}(${curSched.totalShardEq}) 低于子集 ${POOL_MODES[subKey].label}(${subSched.totalShardEq})，继承子集排班`
          );
          const subField = POOL_MODES[subKey].pushField;
          for (const th of themesArr) {
            th[cfg.pushField] = JSON.parse(JSON.stringify(th[subField]));
          }
          curSched = apply24hSeamlessSchedule(themesArr, cfg.pushField, maxSlots);
          schedules[mk] = curSched;
        }
      }
    }
  };

  try {
    console.log(
      `版本 ${siteMeta.gameVersion} (${siteMeta.build}) | 上限 ${ugCfg.FLOORS}F | 满 ${maxSlots} 槽每日 ${maxDailyTrips} 趟 (${maxUniqueMons} 只)${maxPushOnly ? ' | 仅重算极限冲层' : incremental ? ` | 增量模式: ${activeModes.join(',')}` : ''}`
    );

    const existing = incremental ? JSON.parse(fs.readFileSync(OUT_PATH, 'utf8')) : null;
    if (existing && existing.build !== siteMeta.build) {
      throw new Error(`现有 underground-full.json 版本不匹配: existing=${existing.build}, meta=${siteMeta.build}`);
    }
    // 全量跨版本重算时仍沿用旧版地下榜单中的冠军队作热启动种子（不复用旧分值，全部按新版重测）
    const seedSource = existing || (fs.existsSync(OUT_PATH) ? JSON.parse(fs.readFileSync(OUT_PATH, 'utf8')) : null);

    if (patchMaxPush) {
      // 全 6 副本历史回归候选（同口径 150F 60 局独立留出 r=100..159 补测并做全池双向重筛）
      const REGRESSION_CANDS = {
        flooded: [[643, 64601, 73841], [643, 64601, 72141], [289, 589, 72141], [214, 598, 70061]],
        volcanic: [[382, 64602, 73821], [382, 64602, 74751], [245, 64602, 74451], [321, 534, 74451]],
        crystal: [[250, 484, 73831], [289, 609, 74451], [250, 643, 73821], [250, 643, 71502]],
        dark: [[289, 376, 72481], [483, 64601, 73831], [250, 483, 73831], [250, 64602, 73761], [250, 483, 72481]],
        ancient: [[249, 64602, 70801], [249, 64602, 73841], [468, 518, 74451], [48701, 64501, 73821]],
        galleries: [[250, 64602, 73761], [250, 64602, 73801], [250, 64602, 73811], [289, 526, 73761], [250, 483, 64602]]
      };
      console.log('补测模式（--patch-maxpush）：6 核并行同口径 60 局留出复核历史回归候选并双向回填...');
      const patchResults = await Promise.all(
        themeKeys.map((tk) =>
          pool.call(tk, {
            kind: 'eval-max-push-patch',
            candidateIdsList: REGRESSION_CANDS[tk] || []
          })
        )
      );
      const patchByKey = new Map(patchResults.map((r) => [r.key, r.teams]));
      for (const th of existing.themes) {
        const extra = patchByKey.get(th.key) || [];
        for (const tm of extra) {
          console.log(
            `  • ${THEME_SHORT_ZH[th.key]} 补测 ${tm.namesZh.join('+')} [${tm.ids.join(',')}]: 150F 均${tm.avgFloorExact}±${tm.seFloor}/最${tm.maxFloor}F (eq=${tm.shardEq})`
          );
        }
        // 将补测候选并入全池数组，由 enforceMaxPushMonotonicity 按 6 池资格统一重筛与断言
        th.maxPushWithLegendTeams = [...(th.maxPushWithLegendTeams || []), ...extra];
      }
      enforceMaxPushMonotonicity(existing.themes);
      existing.generatedAt = new Date().toISOString();
      fs.writeFileSync(OUT_PATH, JSON.stringify(existing), 'utf8');
      const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
      console.log(`\n✓ 已完成 60 局回归补测回填 ${OUT_PATH} (${kb} KB，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      return;
    }

    console.log(
      `阶段 1/4${incremental ? '（增量）' : ''}：启动 ${themeKeys.length} 核求解单卡分与懒人候选池...`
    );
    const poolResults = await Promise.all(
      themeKeys.map((tk) => pool.call(tk, { kind: 'eval-pools', skipR0: incremental }))
    );
    const poolByKey = new Map(poolResults.map((r) => [r.key, r]));
    for (const r of poolResults) {
      console.log(`  ✓ ${THEME_SHORT_ZH[r.key] || r.key} 单卡池完成 (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    }

    let finalByKey = new Map();
    if (!maxPushOnly) {
      console.log(
        `\n阶段 2/4${incremental ? '（增量）' : ''}：跨 6 副本联合优化每日 ${maxDailyTrips} 趟（${activeModes.length} 个组合）...`
      );
      const solvedDailyByMode = {};
      if (seedSource) {
        for (const mk of MODE_ORDER) {
          const prevMap = extractTeamsMapFromThemes(seedSource.themes, POOL_MODES[mk].pushField);
          if (prevMap) solvedDailyByMode[mk] = prevMap;
        }
      }

      for (const mk of activeModes) {
        const cfg = POOL_MODES[mk];
        const warmStartRosters = [];
        if (solvedDailyByMode[mk]) {
          warmStartRosters.push(teamsMapToRoster(solvedDailyByMode[mk]));
        }
        for (const subKey of cfg.subsets) {
          if (solvedDailyByMode[subKey]) {
            warmStartRosters.push(teamsMapToRoster(solvedDailyByMode[subKey]));
          }
        }
        const optMap = await optimizeGlobalByRealShardEq(pool, poolResults, g, {
          allowLegend: cfg.allowLegend,
          allowLegMega: cfg.allowLegMega,
          allowFarmRegMega: cfg.allowFarmRegMega,
          dailyTrips: maxDailyTrips,
          label: cfg.label,
          fastTrials,
          warmStartRosters
        });
        verifyDailyTeams(optMap, cfg);
        solvedDailyByMode[mk] = optMap;
      }

      console.log(`\n阶段 3/4${incremental ? '（增量）' : ''}：高精度（R0 4 次 / R5 6 次）每日 ${maxDailyTrips} 趟复核...`);
      const finalResults = await Promise.all(
        themeKeys.map((tk) => {
          const idsByField = {};
          for (const mk of activeModes) {
            idsByField[POOL_MODES[mk].pushField] = solvedDailyByMode[mk][tk];
          }
          return pool.call(tk, { kind: 'eval-push-final', idsByField });
        })
      );
      finalByKey = new Map(finalResults.map((r) => [r.key, r]));
    }

    const maxPushModes = activeModes.filter((mk) => !skipMaxPushSet.has(mk));
    let maxPushByKey = new Map();
    if (maxPushModes.length > 0) {
      const existingByTheme = new Map((seedSource?.themes || []).map((th) => [th.key, th]));
      const collectThemeSeedTeams = (tk) => {
        const th = existingByTheme.get(tk);
        if (!th) return [];
        const seeds = [];
        for (const mk of MODE_ORDER) {
          for (const tm of th[POOL_MODES[mk].maxPushField] || []) {
            if (Array.isArray(tm?.ids) && tm.ids.length === 3) seeds.push(tm.ids);
          }
          for (const tm of th[POOL_MODES[mk].pushField] || []) {
            if (Array.isArray(tm?.ids) && tm.ids.length === 3) seeds.push(tm.ids);
          }
        }
        return seeds;
      };
      console.log(
        `\n阶段 4/4${incremental ? '（增量）' : ''}：固定 150F 分层扩搜 + 60 局独立留出定榜（${maxPushModes.join(', ')}）...`
      );
      const maxPushResults = await Promise.all(
        themeKeys.map((tk, idx) =>
          pool.call(tk, {
            kind: 'eval-max-push',
            r5ScoreById: poolResults[idx].r5ScoreById,
            modes: maxPushModes,
            seedTeams: collectThemeSeedTeams(tk)
          })
        )
      );
      maxPushByKey = new Map(maxPushResults.map((r) => [r.key, r]));
      for (const r of maxPushResults) {
        const parts = maxPushModes.map((mk) => {
          const top = r[POOL_MODES[mk].maxPushField]?.[0];
          if (!top) throw new Error(`主题 ${r.key} 模式 ${mk} 最高冲层结果为空`);
          const meanStr = top.avgFloorExact != null ? top.avgFloorExact.toFixed(1) : String(top.avgFloor);
          return `${POOL_MODES[mk].label}=${top.namesZh.join('+')}(150F 均${meanStr}/最${top.maxFloor}F)`;
        });
        console.log(`  ✓ ${THEME_SHORT_ZH[r.key]} | ${parts.join(' | ')}`);
      }
    }

    let themes;
    const pushSchedules = existing ? { ...(existing.pushSchedules || {}) } : {};

    if (existing) {
      themes = existing.themes.map((th) => {
        const pr = poolByKey.get(th.key);
        const f = finalByKey.get(th.key) || {};
        const mp = maxPushByKey.get(th.key) || {};
        const next = {
          ...th,
          legPool: pr.legPool,
          legPoolNoLegMega: pr.legPoolNoLegMega,
          nonLegPool: pr.nonLegPool,
          nonLegPoolNoFarmMega: pr.nonLegPoolNoFarmMega
        };
        if (!maxPushOnly) {
          for (const mk of activeModes) {
            const pf = POOL_MODES[mk].pushField;
            if (f[pf]) next[pf] = f[pf];
          }
        }
        for (const mk of maxPushModes) {
          const mpf = POOL_MODES[mk].maxPushField;
          if (mp[mpf]) next[mpf] = mp[mpf];
        }
        return next;
      });
    } else {
      themes = poolResults.map((r) => {
        const f = finalByKey.get(r.key) || {};
        const mp = maxPushByKey.get(r.key) || {};
        const { r0ScoreById, r5ScoreById, ...rest } = r;
        const next = {
          ...rest,
          zh: THEME_ZH[r.key] || r.key,
          shortZh: THEME_SHORT_ZH[r.key] || r.key
        };
        for (const mk of MODE_ORDER) {
          next[POOL_MODES[mk].pushField] = f[POOL_MODES[mk].pushField];
          next[POOL_MODES[mk].maxPushField] = mp[POOL_MODES[mk].maxPushField];
        }
        return next;
      });
    }

    if (!maxPushOnly) {
      for (const mk of activeModes) {
        pushSchedules[mk] = apply24hSeamlessSchedule(themes, POOL_MODES[mk].pushField, maxSlots);
      }
    }

    // 跨池单调性检查与收口
    enforceMaxPushMonotonicity(themes);
    if (!maxPushOnly) {
      enforceDailyMonotonicity(themes, pushSchedules);
    }

    const gemFuseTop = ugCfg.GEM_FUSE_TOP ?? 2;
    const gemFuseMega = ugCfg.GEM_FUSE_MEGA || 5;
    // v0.6.21 柜台已暂撤至尊宝石（Underground.offer 过滤 tier === 4），传说 3 合 1 仍暂停；
    // 至尊晶洞暂沿用配置参考价 GEM_PRICE[4] = 5000 碎片估值
    const supremeGemShardEq =
      gemFuseTop >= 4
        ? Math.min(Number(ugCfg.GEM_PRICE?.[4] || Infinity), (ugCfg.GEM_PRICE?.[3] || 1000) * gemFuseMega)
        : Number(ugCfg.GEM_PRICE?.[4] || 5000);
    const maxPushMeta = {
      startFloor: 150,
      sampleRuns: 60,
      holdoutSeedOffset: 100,
      fixedClock: 1765195200000,
      shinyDexBonusPct: 20,
      shinyDexRegion: 'baseSpecies',
      r5AllShiny: true,
      supremeGemShardEq,
      supremeGemShardEqBasis: 'config_ref_price',
      nativeMegaRankBackInSandbox: true
    };

    if (!maxPushOnly) {
      console.log('\n全 6 组开关组合每日 10 趟汇总：');
      for (const mk of MODE_ORDER) {
        const sc = pushSchedules[mk];
        if (!sc) continue;
        console.log(
          `  ✓ [${POOL_MODES[mk].label}] 总碎片等值=${sc.totalShardEq} | 总耗时=${(sc.totalDurationMin / 60).toFixed(1)}h | 最长槽=${sc.maxSlotMin}m (${(sc.maxSlotMin / 60).toFixed(1)}h) | feasible=${sc.feasible} | 调层=${sc.adjustedCount}队`
        );
      }
    }

    const out = existing
      ? {
          ...existing,
          generatedAt: new Date().toISOString(),
          maxPushMeta,
          pushSchedules,
          themes
        }
      : {
          generatedAt: new Date().toISOString(),
          gameVersion: siteMeta.gameVersion,
          build: siteMeta.build,
          maxPushMeta,
          stamina: {
            teamSize: ugCfg.TEAM,
            baseSlots: ugCfg.SLOTS,
            maxSlots,
            slotCosts: ugCfg.SLOT_BUY || [],
            baseDailyTrips: ugCfg.PER_DAY,
            extraTripsPerSlot: ugCfg.PER_BOUGHT || [],
            maxDailyTrips,
            baseUniqueMons: ugCfg.PER_DAY * ugCfg.TEAM,
            maxUniqueMons,
            maxFloors: ugCfg.FLOORS,
            lootMult: ugCfg.LOOT_MULT || 1,
            gemPrices: ugCfg.GEM_PRICE || [100, 170, 340, 1000, 5000],
            gemFuse: ugCfg.GEM_FUSE || 3,
            gemFuseTop,
            supremeGemShardEq,
            supremeGemInCounter: false,
            startFloors: [1, ...(ugCfg.START_FLOORS || [])],
            startBonus: ugCfg.START_BONUS || {}
          },
          pushSchedules,
          themes
        };

    fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
    const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
    console.log(`\n✓ 已${existing ? '增量合并' : '生成'} ${OUT_PATH} (${kb} KB，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } finally {
    await pool.terminateAll();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
