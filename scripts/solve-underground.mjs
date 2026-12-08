/**
 * 6 核常驻并行求解「地下通道（Underground）」全局最优配队：
 * 1. 单主题 8 队裸 R0 零重复轮换梯队（保留兼容字段）
 * 2. 全局 6 副本 12 队（36 坑位按宝可梦形态 ID / 独立 UID 互不重复，排除 493 阿尔宙斯）冲层配置：
 *    - 阶段 2A：单卡 R5 评分构建合法 36 只初始解（含传说 / 不含传说）
 *    - 阶段 2B：跨副本实战总碎片联合搜索（利用常驻 Worker 缓存做未入选强力替补尝试 + 跨副本两两互换实战检验，直接最大化 12 趟总碎片等值）
 *    - 阶段 2C：高精度全起步层复核 + 4 槽 × 3 轮 ≤ 24 小时无缝放置约束（保证最坏 3 趟撞槽 ≤ 1440 分钟且产出 4 槽排班参考）
 * 3. 懒人单卡池（12 传说 + 24 非传说）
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

/**
 * 为 6 个副本各自维护 1 个常驻 Worker，避免反复启停与重复初始化引擎
 */
class ThemeWorkerPool {
  constructor(themeKeys) {
    this.workers = new Map();
    this.pending = new Map();
    this.seq = 0;
    for (const key of themeKeys) {
      const w = new Worker(WORKER_PATH);
      w.on('message', (msg) => {
        const entry = this.pending.get(msg.reqId);
        if (!entry) return;
        this.pending.delete(msg.reqId);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error));
      });
      w.on('error', (err) => {
        console.error(`Worker [${key}] 错误:`, err);
      });
      this.workers.set(key, w);
    }
  }

  call(themeKey, payload) {
    const w = this.workers.get(themeKey);
    const reqId = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(reqId, { resolve, reject });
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

function buildLegalityChecker(g) {
  return (list, candidateId, ignoreIds = []) => {
    if (isExcludedUgId(g, candidateId)) return false;
    const ignoreSet = new Set(ignoreIds);
    for (const p of list) {
      if (ignoreSet.has(p)) continue;
      if (p === candidateId) return false;
    }
    return true;
  };
}

function solveInitial36Assignment(poolResults, g, isLegalWith, { allowLegend }) {
  const themeKeys = poolResults.map((r) => r.key);
  const candidateSet = new Set();
  for (const r of poolResults) {
    for (const idStr of Object.keys(r.r5ScoreById || {})) {
      const id = Number(idStr);
      const d = g.Game.DEX[id];
      const isLeg = Boolean(d?.legendary || d?.mythical);
      if (!allowLegend && isLeg) continue;
      candidateSet.add(id);
    }
  }
  const candidates = [...candidateSet];
  const scoreOf = (thIdx, id) => poolResults[thIdx].r5ScoreById?.[id] || 0;

  const assigned = themeKeys.map(() => []);
  const globalPicked = () => assigned.flat();

  for (let round = 0; round < 6; round++) {
    const order = themeKeys
      .map((_, i) => i)
      .sort((a, b) => {
        const bestA = Math.max(0, ...candidates.filter((id) => isLegalWith(globalPicked(), id)).map((id) => scoreOf(a, id)));
        const bestB = Math.max(0, ...candidates.filter((id) => isLegalWith(globalPicked(), id)).map((id) => scoreOf(b, id)));
        return bestA - bestB;
      });
    for (const thIdx of order) {
      const allUsed = globalPicked();
      const legal = candidates.filter((id) => isLegalWith(allUsed, id));
      legal.sort((a, b) => {
        const avgOtherA =
          themeKeys.reduce((acc, _, j) => (j === thIdx ? acc : acc + scoreOf(j, a)), 0) / Math.max(1, themeKeys.length - 1);
        const avgOtherB =
          themeKeys.reduce((acc, _, j) => (j === thIdx ? acc : acc + scoreOf(j, b)), 0) / Math.max(1, themeKeys.length - 1);
        return scoreOf(thIdx, b) - avgOtherB * 0.35 - (scoreOf(thIdx, a) - avgOtherA * 0.35) || scoreOf(thIdx, b) - scoreOf(thIdx, a);
      });
      if (legal[0] != null) assigned[thIdx].push(legal[0]);
    }
  }

  let improved = true;
  let iter = 0;
  while (improved && iter < 80) {
    improved = false;
    iter++;
    for (let t1 = 0; t1 < 6; t1++) {
      for (let t2 = t1 + 1; t2 < 6; t2++) {
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 6; j++) {
            const a = assigned[t1][i];
            const b = assigned[t2][j];
            if (scoreOf(t1, b) + scoreOf(t2, a) > scoreOf(t1, a) + scoreOf(t2, b)) {
              assigned[t1][i] = b;
              assigned[t2][j] = a;
              improved = true;
            }
          }
        }
      }
    }
    const allUsed = globalPicked();
    for (let t = 0; t < 6; t++) {
      for (let i = 0; i < 6; i++) {
        const cur = assigned[t][i];
        let bestId = cur;
        let bestScore = scoreOf(t, cur);
        for (const cand of candidates) {
          const s = scoreOf(t, cand);
          if (s > bestScore && isLegalWith(allUsed, cand, [cur])) {
            bestScore = s;
            bestId = cand;
          }
        }
        if (bestId !== cur) {
          assigned[t][i] = bestId;
          const idx = allUsed.indexOf(cur);
          if (idx >= 0) allUsed[idx] = bestId;
          improved = true;
        }
      }
    }
  }

  return { assigned, candidates };
}

/**
 * 阶段 2B：跨副本联合实战优化（以 12 支 3 人队真实碎片等值之和最大化为目标）
 */
async function optimizeGlobalByRealShardEq(pool, poolResults, g, isLegalWith, { allowLegend, label }) {
  const themeKeys = poolResults.map((r) => r.key);
  const scoreOf = (thIdx, id) => poolResults[thIdx].r5ScoreById?.[id] || 0;
  const { assigned, candidates } = solveInitial36Assignment(poolResults, g, isLegalWith, { allowLegend });

  // 并行评估 6 个副本初始 3+3 最优碎片收益
  const themeEvals = await Promise.all(
    themeKeys.map((tk, ti) => pool.call(tk, { kind: 'eval-6-fast', ids6: assigned[ti] }))
  );
  const sumTotal = () => themeEvals.reduce((a, x) => a + x.totalShardEq, 0);
  const initSum = sumTotal();
  console.log(`  [${label}] 初始 12 队实战总碎片等值 = ${initSum}`);

  // Pass 1：尝试用未入选的高分候选替换各副本最弱/可提升槽位（6 副本并行验证）
  for (let pass = 0; pass < 2; pass++) {
    let anyChanged = false;
    const allUsed = assigned.flat();
    const candTasks = [];
    for (let ti = 0; ti < 6; ti++) {
      // 找出该副本未入选的合法高分候选 Top 3
      const legalUnused = candidates
        .filter((id) => isLegalWith(allUsed, id))
        .sort((a, b) => scoreOf(ti, b) - scoreOf(ti, a))
        .slice(0, 3);
      // 尝试替换该副本中单卡分最低的 2 只
      const weakestSlots = assigned[ti]
        .map((id, slotIdx) => ({ id, slotIdx, sc: scoreOf(ti, id) }))
        .sort((a, b) => a.sc - b.sc)
        .slice(0, 2);

      const trials = [];
      for (const w of weakestSlots) {
        for (const u of legalUnused) {
          // 仅尝试单卡分差距在 -25 以内的强潜力替补，避免盲目试弱卡
          if (scoreOf(ti, u) >= w.sc - 25) {
            const next6 = [...assigned[ti]];
            next6[w.slotIdx] = u;
            trials.push({ ti, slotIdx: w.slotIdx, newId: u, next6 });
          }
        }
      }
      candTasks.push({ ti, trials });
    }

    // 跨 6 个主题并行跑每个主题的替补候选，保留全部正收益试换，避免冲突时丢掉次优解
    const positiveTrialsPerTheme = await Promise.all(
      candTasks.map(async ({ ti, trials }) => {
        const wins = [];
        for (const tr of trials) {
          const ev = await pool.call(themeKeys[ti], { kind: 'eval-6-fast', ids6: tr.next6 });
          const gain = ev.totalShardEq - themeEvals[ti].totalShardEq;
          if (gain > 0) wins.push({ ...tr, ev, gain });
        }
        return wins;
      })
    );

    // 按实际增益从高到低应用不冲突的优胜替换（同一轮每个主题至多替换 1 槽）
    const allPositiveTrials = positiveTrialsPerTheme.flat().sort((a, b) => b.gain - a.gain);
    const claimed = new Set();
    const updatedThemes = new Set();
    for (const bt of allPositiveTrials) {
      if (updatedThemes.has(bt.ti) || claimed.has(bt.newId)) continue;
      if (!isLegalWith(assigned.flat(), bt.newId, [assigned[bt.ti][bt.slotIdx]])) continue;
      claimed.add(bt.newId);
      updatedThemes.add(bt.ti);
      const oldName = assigned[bt.ti][bt.slotIdx];
      const prevEq = themeEvals[bt.ti].totalShardEq;
      assigned[bt.ti][bt.slotIdx] = bt.newId;
      themeEvals[bt.ti] = bt.ev;
      anyChanged = true;
      console.log(
        `    + [${label}] 替补升级 ${THEME_SHORT_ZH[themeKeys[bt.ti]]}: #${oldName} -> #${bt.newId} (+${bt.ev.totalShardEq - prevEq} -> 副本${bt.ev.totalShardEq})`
      );
    }
    if (!anyChanged) break;
  }

  // Pass 2：跨副本两两互换实战检验（挑出单卡交叉潜力最高的不相交副本对并行验证）
  const testedPairKeys = new Set();
  for (let round = 0; round < 5; round++) {
    const swapCands = [];
    for (let t1 = 0; t1 < 6; t1++) {
      for (let t2 = t1 + 1; t2 < 6; t2++) {
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 6; j++) {
            const a = assigned[t1][i];
            const b = assigned[t2][j];
            const delta = scoreOf(t1, b) + scoreOf(t2, a) - (scoreOf(t1, a) + scoreOf(t2, b));
            // 考虑阈值跳变与团队协同：允许单卡分略降 (-22 以内) 的跨副本互换进入实战测试
            if (delta >= -22) {
              const sig1 = [...assigned[t1]].sort((x, y) => x - y).join(',');
              const sig2 = [...assigned[t2]].sort((x, y) => x - y).join(',');
              const pk = `${t1}[${sig1}]:${a}<->${t2}[${sig2}]:${b}`;
              if (!testedPairKeys.has(pk)) {
                swapCands.push({ t1, t2, i, j, a, b, delta, pk });
              }
            }
          }
        }
      }
    }
    swapCands.sort((x, y) => y.delta - x.delta);

    // 贪心挑选一组主题互不重叠的批次同时在 6 个 Worker 上并行实测（每轮最多试 9 组，分批并行）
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
        const next1 = [...assigned[sc.t1]];
        const next2 = [...assigned[sc.t2]];
        next1[sc.i] = sc.b;
        next2[sc.j] = sc.a;
        const [ev1, ev2] = await Promise.all([
          pool.call(themeKeys[sc.t1], { kind: 'eval-6-fast', ids6: next1 }),
          pool.call(themeKeys[sc.t2], { kind: 'eval-6-fast', ids6: next2 })
        ]);
        const beforeSum = themeEvals[sc.t1].totalShardEq + themeEvals[sc.t2].totalShardEq;
        const afterSum = ev1.totalShardEq + ev2.totalShardEq;
        return { ...sc, next1, next2, ev1, ev2, gain: afterSum - beforeSum };
      })
    );

    let accepted = 0;
    for (const br of batchResults) {
      if (br.gain > 0) {
        assigned[br.t1] = br.next1;
        assigned[br.t2] = br.next2;
        themeEvals[br.t1] = br.ev1;
        themeEvals[br.t2] = br.ev2;
        accepted++;
        console.log(
          `    ⇄ [${label}] 跨副本互换提升: ${THEME_SHORT_ZH[themeKeys[br.t1]]}(#${br.a}) <-> ${THEME_SHORT_ZH[themeKeys[br.t2]]}(#${br.b}) (+${br.gain} 碎片等值, 总计=${sumTotal()})`
        );
      }
    }
    if (accepted === 0 && round >= 2) break;
  }

  console.log(`  [${label}] 联合优化完成: ${initSum} -> ${sumTotal()} 碎片等值`);
  const pairsByTheme = {};
  themeKeys.forEach((tk, ti) => {
    pairsByTheme[tk] = themeEvals[ti].teams.map((t) => t.ids);
  });
  return pairsByTheme;
}

/**
 * 24 小时（4 槽 × 3 轮 = 12 趟）无缝放置调度与起步层优化器
 * 原版硬上限为 480 / 1440 / 1380 分钟，此处采用更保守的安全阈（450 / 1350 / 1260）吸收随机波动：
 * 1. 每支队伍单趟平均耗时 ≤ 450 分钟（7.5 小时，给 8 小时上界留缓冲）
 * 2. 任意 3 趟耗时总和（最慢 3 趟之和）≤ 1350 分钟（22.5 小时，给 24 小时留缓冲）
 * 3. LPT 4 槽每槽 3 趟均衡排班的最大槽位耗时 ≤ 1260 分钟（21 小时）
 */
function apply24hSeamlessSchedule(themes, fieldKey) {
  const MAX_SINGLE_MIN = 450;
  const MAX_WORST3_MIN = 1350;
  const MAX_SLOT_MIN = 1260;

  const items = [];
  for (const th of themes) {
    for (const tm of th[fieldKey]) {
      const options = [...tm.r5.byFromFloor];
      // 每队先取各自单趟 shardEq 最大的起步层作为起点
      let chosenIdx = 0;
      for (let i = 1; i < options.length; i++) {
        if (
          options[i].shardEq > options[chosenIdx].shardEq ||
          (options[i].shardEq === options[chosenIdx].shardEq && options[i].durationMin < options[chosenIdx].durationMin)
        ) {
          chosenIdx = i;
        }
      }
      // 若单趟超过 480 分钟，优先切到 ≤480 分钟里收益最高的一档
      if (options[chosenIdx].durationMin > MAX_SINGLE_MIN) {
        const valid = options
          .map((o, idx) => ({ o, idx }))
          .filter((x) => x.o.durationMin <= MAX_SINGLE_MIN)
          .sort((a, b) => b.o.shardEq - a.o.shardEq || a.o.durationMin - b.o.durationMin);
        if (valid.length) chosenIdx = valid[0].idx;
      }
      items.push({ themeKey: th.key, themeZh: th.shortZh, tm, options, chosenIdx });
    }
  }

  // 计算 4 槽 × 3 轮贪心平衡排班（按耗时降序优先填入当前耗时最轻且不足 3 趟的槽位）
  const compute4SlotPlan = () => {
    const slots = Array.from({ length: 4 }, (_, idx) => ({ slotNo: idx + 1, totalMin: 0, totalShardEq: 0, trips: [] }));
    const sorted = [...items]
      .map((it) => ({ ...it, cur: it.options[it.chosenIdx] }))
      .sort((a, b) => b.cur.durationMin - a.cur.durationMin);
    for (const it of sorted) {
      const avail = slots.filter((s) => s.trips.length < 3).sort((a, b) => a.totalMin - b.totalMin);
      const target = avail[0];
      target.trips.push({
        themeKey: it.themeKey,
        themeZh: it.themeZh,
        tierNo: it.tm.tierNo,
        namesZh: it.tm.namesZh,
        fromFloor: it.cur.fromFloor,
        avgFloor: it.cur.avgFloor,
        shardEq: it.cur.shardEq,
        durationMin: it.cur.durationMin
      });
      target.totalMin += it.cur.durationMin;
      target.totalShardEq += it.cur.shardEq;
    }
    const maxSlotMin = Math.max(...slots.map((s) => s.totalMin));
    const dursDesc = items.map((it) => it.options[it.chosenIdx].durationMin).sort((a, b) => b - a);
    const worst3Min = (dursDesc[0] || 0) + (dursDesc[1] || 0) + (dursDesc[2] || 0);
    const totalShardEq = items.reduce((a, it) => a + it.options[it.chosenIdx].shardEq, 0);
    const totalMin = items.reduce((a, it) => a + it.options[it.chosenIdx].durationMin, 0);
    return { slots, maxSlotMin, worst3Min, totalShardEq, totalMin };
  };

  // 若最坏 3 趟超过 24 小时或最大槽位超过 23 小时，按单位时间牺牲最少收益的方式把高耗时队伍切换到更高起步层
  let guard = 0;
  while (guard++ < 40) {
    const plan = compute4SlotPlan();
    if (plan.worst3Min <= MAX_WORST3_MIN && plan.maxSlotMin <= MAX_SLOT_MIN) break;

    let bestMove = null;
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const cur = it.options[it.chosenIdx];
      for (let oi = 0; oi < it.options.length; oi++) {
        const cand = it.options[oi];
        if (cand.durationMin >= cur.durationMin) continue;
        const savedMin = cur.durationMin - cand.durationMin;
        const lossEq = Math.max(0, cur.shardEq - cand.shardEq);
        const penaltyPerMin = lossEq / savedMin;
        // 若收益反而上升（lossEq == 0）或单位省时损失最低，优先选择
        const score = cur.shardEq > cand.shardEq ? penaltyPerMin : -1000 / savedMin;
        if (!bestMove || score < bestMove.score) {
          bestMove = { idx, oi, score };
        }
      }
    }
    if (!bestMove) break;
    items[bestMove.idx].chosenIdx = bestMove.oi;
  }

  // 把最终选定的起步层写回每支队伍的 r5 主字段（保留完整 byFromFloor 供玩家对照）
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
    r5.gold = chosen.gold;
    r5.durationMin = chosen.durationMin;
    r5.shardEqPerHour = chosen.shardEqPerHour;
  }

  const finalPlan = compute4SlotPlan();
  const maxSingleMin = Math.max(...items.map((it) => it.options[it.chosenIdx].durationMin));
  if (maxSingleMin > MAX_SINGLE_MIN || finalPlan.worst3Min > MAX_WORST3_MIN || finalPlan.maxSlotMin > MAX_SLOT_MIN) {
    console.warn(
      `  ⚠ [${fieldKey}] 24h 调度未完全满足安全阈: maxSingle=${maxSingleMin}m/${MAX_SINGLE_MIN}m, worst3=${finalPlan.worst3Min}m/${MAX_WORST3_MIN}m, maxSlot=${finalPlan.maxSlotMin}m/${MAX_SLOT_MIN}m`
    );
  }
  return {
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
  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  const ugCfg = g.CONFIG.UNDERGROUND;
  const themeKeys = (ugCfg.THEMES || []).map((t) => t.key);
  const isLegalWith = buildLegalityChecker(g);
  const pool = new ThemeWorkerPool(themeKeys);

  try {
    console.log(`阶段 1/3：启动 ${themeKeys.length} 核常驻 Worker 求解单卡池与 R0 轮换梯队...`);
    const poolResults = await Promise.all(
      themeKeys.map((tk) => pool.call(tk, { kind: 'eval-pools' }))
    );
    for (const r of poolResults) {
      console.log(
        `  ✓ ${THEME_SHORT_ZH[r.key] || r.key} 单卡与 R0 完成 (${((Date.now() - t0) / 1000).toFixed(1)}s)`
      );
    }

    console.log('\n阶段 2/3：跨 6 副本联合优化 12 支 3 人队实战总碎片等值（含传说 & 不含传说）...');
    const optWithLegend = await optimizeGlobalByRealShardEq(pool, poolResults, g, isLegalWith, {
      allowLegend: true,
      label: '含传说'
    });
    const optNonLegend = await optimizeGlobalByRealShardEq(pool, poolResults, g, isLegalWith, {
      allowLegend: false,
      label: '不含传说'
    });

    const verifyUnique36 = (map, label) => {
      const allIds = Object.values(map).flat(2);
      const uniqueIds = new Set(allIds);
      const singles = new Set(allIds.map((id) => g.FORMS?.single?.(id) || `sp:${id}`));
      const excludedCount = allIds.filter((id) => isExcludedUgId(g, id)).length;
      console.log(`  [${label}] 总人数=${allIds.length}，去重形态ID=${uniqueIds.size}，参考去重物种=${singles.size}，禁用493数量=${excludedCount}`);
      if (allIds.length !== 36 || uniqueIds.size !== 36 || excludedCount > 0) {
        throw new Error(`${label} 全局 UID 不重复/禁用493校验失败`);
      }
    };
    verifyUnique36(optWithLegend, '含传说 36 只');
    verifyUnique36(optNonLegend, '不含传说 36 只');

    console.log('\n阶段 3/3：高精度（R0 4 次 / R5 6 次）全起步层复核 + 24 小时 4 槽 3 轮排班优化...');
    const finalResults = await Promise.all(
      themeKeys.map((tk) =>
        pool.call(tk, {
          kind: 'eval-push-final',
          withLegendIdsPair: optWithLegend[tk],
          nonLegendIdsPair: optNonLegend[tk]
        })
      )
    );
    const finalByKey = new Map(finalResults.map((r) => [r.key, r]));

    const themes = poolResults.map((r) => {
      const f = finalByKey.get(r.key);
      const { r0ScoreById, r5ScoreById, ...rest } = r;
      return {
        ...rest,
        zh: THEME_ZH[r.key] || r.key,
        shortZh: THEME_SHORT_ZH[r.key] || r.key,
        pushWithLegendTeams: f.pushWithLegendTeams,
        pushNonLegendTeams: f.pushNonLegendTeams
      };
    });

    const withLegendSchedule = apply24hSeamlessSchedule(themes, 'pushWithLegendTeams');
    const nonLegendSchedule = apply24hSeamlessSchedule(themes, 'pushNonLegendTeams');

    console.log(
      `  ✓ [含传说 12 趟] 总碎片等值=${withLegendSchedule.totalShardEq} | 总耗时=${Math.round(withLegendSchedule.totalDurationMin / 60 * 10) / 10}h | 最长槽=${withLegendSchedule.maxSlotMin}m (${(withLegendSchedule.maxSlotMin / 60).toFixed(1)}h) | 最慢3趟=${withLegendSchedule.worst3Min}m (${(withLegendSchedule.worst3Min / 60).toFixed(1)}h) | 调层=${withLegendSchedule.adjustedCount}队`
    );
    console.log(
      `  ✓ [不含传说 12 趟] 总碎片等值=${nonLegendSchedule.totalShardEq} | 总耗时=${Math.round(nonLegendSchedule.totalDurationMin / 60 * 10) / 10}h | 最长槽=${nonLegendSchedule.maxSlotMin}m (${(nonLegendSchedule.maxSlotMin / 60).toFixed(1)}h) | 最慢3趟=${nonLegendSchedule.worst3Min}m (${(nonLegendSchedule.worst3Min / 60).toFixed(1)}h) | 调层=${nonLegendSchedule.adjustedCount}队`
    );

    const maxDailyTrips = ugCfg.PER_DAY + (ugCfg.PER_BOUGHT || []).reduce((a, b) => a + b, 0);
    const out = {
      generatedAt: new Date().toISOString(),
      gameVersion: siteMeta.gameVersion,
      build: siteMeta.build,
      stamina: {
        teamSize: ugCfg.TEAM,
        baseSlots: ugCfg.SLOTS,
        maxSlots: ugCfg.SLOTS + (ugCfg.SLOT_BUY || []).length,
        slotCosts: ugCfg.SLOT_BUY || [],
        baseDailyTrips: ugCfg.PER_DAY,
        extraTripsPerSlot: ugCfg.PER_BOUGHT || [],
        maxDailyTrips,
        baseUniqueMons: ugCfg.PER_DAY * ugCfg.TEAM,
        maxUniqueMons: maxDailyTrips * ugCfg.TEAM,
        maxFloors: ugCfg.FLOORS,
        startFloors: [1, ...(ugCfg.START_FLOORS || [])],
        startBonus: ugCfg.START_BONUS || {}
      },
      pushSchedules: {
        withLegend: withLegendSchedule,
        nonLegend: nonLegendSchedule
      },
      themes
    };

    fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
    const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
    console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } finally {
    await pool.terminateAll();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
