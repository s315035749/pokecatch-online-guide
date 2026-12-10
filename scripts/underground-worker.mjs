/**
 * 地下通道（Underground）常驻并行求解 Worker（对齐游戏 v0.6.21 / 1000 层 / 每日 10 趟）
 * 严格遵循原版 cache/app.js Underground 与 CONFIG.UNDERGROUND.LOOT：
 * - 单队规则（对齐 EventTeam.We -> Game.keepOne）：
 *   1. 全队至多 1 只 Mega（isMega）；
 *   2. FORMS.single 同组（如 646/64601/64602）单队至多 1 只；
 *   3. 遵守 TEAM_APART（如 643/64602、644/64601 单队互斥）；
 *   4. 成员 id 唯一；排除限时世界 Boss 493（阿尔宙斯本尊及 493xx 石板形态）；
 *   5. 对种族值、属性、100 级招式池与基础形态完全一致的外观形态（含 v0.6.1 新增雌性形态）归并去重；
 *   6. 裸 R0 轮换梯队排除需本体 R5 解锁的 RANK_GEMS Mega（72821/73731/74451）。
 * - 跨队规则：仅限每日出场唯一（按形态 ID / UID 唯一），支持不同队伍使用不同 Mega 或 64601/64602。
 * - 异色口径（地下沙盒保留地区异色图鉴加成；v0.6.21 异色 Mega 按基础种原地区计算）：
 *   - 满配 R5：全员可异色宝可梦（含传说与传说 Mega，与 bloc-boss 终局顶配一致）按异色 + 全 6 区满异色图鉴（+20%）评估；
 *   - 裸 R0：全员无异色（+0%）、无口味（+0%）；同一队 R0/R5 共用配对种子消除跨练度随机噪声。
 * - 沙盒保真：v0.6.21 原生 Mega.rankBack() 已在 Game.inSandbox() 内跳过迁移，带阶 Mega 远征自动保留原阶数，无需额外补丁。
 * - 掉落公式：完整计入 LOOT_MULT(1.2) × START_BONUS、BANDS[1..200]、geode4 至尊晶洞（v0.6.21 柜台已暂撤至尊宝石，传说 3 合 1 仍暂停且权重维持 1/4，暂沿用配置参考价 GEM_PRICE[4] = 5000 碎片折算）与链式 GEODE_UP。
 * - 口味配置：直接复用 sim/core/taste-config.mjs（含混伤特例与满 16 颗 +20%/-20%）。
 * 支持指令：
 * 1. eval-pools：求解单主题 R0 / R5 单卡效率池（懒人展示池按物种 baseOf 去重）+ 单主题 8 队裸 R0 轮换梯队
 * 2. eval-3-fast / eval-6-fast：评估单队或 6 人合法 3+3 分队的最大碎片等值
 * 3. eval-max-push：不考虑每日跨副本出场限制，搜索单主题最高冲层 3 人队（6 组开关各 Top 3）
 * 4. eval-push-final：高精度复核定稿日刷冲层队（R0 4 次 / R5 6 次）
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { getTasteProfile, buildTasteObject } from '../../sim/core/taste-config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../docs/.vitepress/data');
const POKEDEX_PATH = path.join(DATA_DIR, 'pokedex-full.json');
const META_PATH = path.join(DATA_DIR, 'meta.json');
const CACHE_MANIFEST_PATH = path.resolve(__dirname, '../../cache/manifest.json');

const FIXED_UG_NOW = 1765195200000;
Date.now = () => FIXED_UG_NOW;

const eng = await createEngine({ autoUpdate: false });
const g = eng.g;
g.Game.setClock?.(FIXED_UG_NOW);
const ANALYTIC_SLOT_UID = 'ug_analytic_slot';

function applyMaxShinyDexAndAnalyticSlot() {
  for (const region of g.STORY?.REGIONS || []) {
    if (!region?.dex) continue;
    for (const id of g.Game.shinyDexIds(region)) {
      g.Game.registerDex(id, true, region.key);
    }
  }
  if (typeof g.Game.registerDex === 'function') {
    delete g.Game.S?.dex?.[-1];
    g.Game.registerDex(-1, true);
    delete g.Game.S?.dex?.[-1];
    delete g.Game.S?.seen?.[-1];
    delete g.Game.S?.seenShiny?.[-1];
  }
  if (g.Game?.S) {
    const mons = g.Game.S.mons || (g.Game.S.mons = []);
    if (!mons.some((m) => m?.uid === ANALYTIC_SLOT_UID)) {
      mons.push({ uid: ANALYTIC_SLOT_UID, id: 1, level: 100 });
    }
  }
  for (const region of g.STORY?.REGIONS || []) {
    if (!region?.dex) continue;
    const bonus = g.Game.shinyDex?.(region.key)?.bonus ?? 0;
    if (bonus < 0.199) {
      throw new Error(`地下通道满异色图鉴初始化失败: ${region.key} bonus=${bonus}`);
    }
  }
}

g.Game.load();
g.Game.save = () => {};
applyMaxShinyDexAndAnalyticSlot();

const siteMeta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
const cacheManifest = JSON.parse(fs.readFileSync(CACHE_MANIFEST_PATH, 'utf8'));
if (siteMeta.build && cacheManifest.build && siteMeta.build !== cacheManifest.build) {
  throw new Error(`站点 meta.json(${siteMeta.build}) 与 cache/manifest.json(${cacheManifest.build}) 版本不一致，请先运行 npm --prefix site run sync`);
}

const pdData = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
const pdMap = new Map((pdData.list || []).map((p) => [p.id, p]));
const tasteDexMap = new Map();
for (const d of Object.values(g.Game.DEX || {})) {
  if (d?.id) tasteDexMap.set(d.id, pdMap.get(d.id) || d);
}
for (const [id, entry] of pdMap.entries()) {
  if (!tasteDexMap.has(id)) tasteDexMap.set(id, entry);
}

const typeZhMap = Object.fromEntries(Object.entries(siteMeta.types || {}).map(([k, v]) => [k, v.zh]));

const ugCfg = g.CONFIG.UNDERGROUND;
const lootCfg = ugCfg.LOOT;
const LOOT_MULT = +(ugCfg.LOOT_MULT || 1);
const GEM_PRICE = ugCfg.GEM_PRICE || [100, 170, 340, 1000, 5000];
const GEM_FUSE_TOP = ugCfg.GEM_FUSE_TOP ?? 2;
const GEM_FUSE_MEGA = ugCfg.GEM_FUSE_MEGA || 5;
const GEODE_UP = ugCfg.GEODE_UP || [0.1, 0.06, 0.03];
// v0.6.21 柜台已暂撤至尊宝石（Underground.offer 过滤 tier === 4），且传说 3 合 1 仍暂停（GEM_FUSE_TOP=2，GEM_FUSE_MEGA=5 亦对应 5000）；
// tier 4 至尊晶洞暂沿用配置参考价 GEM_PRICE[4] = 5000 碎片估值
const SUPREME_GEM_SHARD_EQ =
  GEM_FUSE_TOP >= 4
    ? Math.min(Number(GEM_PRICE[4] || Infinity), (GEM_PRICE[3] || 1000) * GEM_FUSE_MEGA)
    : Number(GEM_PRICE[4] || 5000);
const GEODE_SHARD_EQ = (() => {
  const eq = [0, 0, 0, 0, 0];
  // 0..3 档晶洞沿 GEODE_UP 链式递推（最高到 tier 3，不与 tier 4 至尊晶洞混算）
  for (let tier = 3; tier >= 0; tier--) {
    const up = GEODE_UP[tier] ?? 0;
    eq[tier] = (1 - up) * (GEM_PRICE[tier] || 0) + up * (eq[tier + 1] || 0);
  }
  eq[4] = SUPREME_GEM_SHARD_EQ;
  return eq;
})();

function isExcludedUgId(id) {
  const base = g.FORMS?.baseOf?.(id) ?? id;
  return base === 493 || id === 493 || Math.floor(id / 100) === 493;
}

function isMegaMon(id) {
  return Boolean(g.FORMS?.isMega?.(id) || g.Game.DEX?.[id]?.mega);
}

// 主线赠送 + 里程碑必给的非传说 Mega（共 13 只，关闭“含刷取非传说 Mega”时仍保留）：
// - 卡洛斯主线必送/剧情战必掉 (3): 74481 超级路卡利欧, 72481 超级班基拉斯, 73031 超级大嘴娃
// - 关都御三家主线 4 选 1 (4): 70031 超级妙蛙花, 70061 超级喷火龙X, 70062 超级喷火龙Y, 70091 超级水箭龟
// - R5 自动送 RANK_GEMS (3): 72821 超级沙奈朵, 73731 超级暴飞龙, 74451 超级烈咬陆鲨
// - 战斗塔 165F 自动送 TOWER_GEM (1): 73761 超级巨金怪
// - 饲育屋孵蛋必给 Pension (2): 71151 超级袋兽, 75311 超级差不多娃娃
const FREE_OR_MILESTONE_REG_MEGA_SET = new Set([
  74481, 72481, 73031,
  70031, 70061, 70062, 70091,
  72821, 73731, 74451,
  73761,
  71151, 75311
]);

// R5 里程碑自动解锁的 3 只 Mega（原版 RANK_GEMS: 需先将本体 282/373/445 升至 R5，故裸 R0 梯队排除）
const RANK_GEMS_MEGA_SET = new Set([72821, 73731, 74451]);

function isLegendMega(id) {
  return LEGEND_SET.has(id) && isMegaMon(id);
}

function isFarmedRegMega(id) {
  return !LEGEND_SET.has(id) && isMegaMon(id) && !FREE_OR_MILESTONE_REG_MEGA_SET.has(id);
}

const FORM_META_BY_ID = new Map((g.FORMS?.LIST || []).map((x) => [x.id, x]));
const ALL_TYPE_KEYS = Object.keys(g.TYPES || {});

function isCosmeticDuplicateForm(d) {
  const baseId = g.FORMS?.baseOf?.(d.id) ?? d.id;
  if (baseId === d.id || isMegaMon(d.id)) return false;
  const baseDex = g.Game.DEX?.[baseId];
  if (!baseDex) return false;
  if (JSON.stringify(d.stats) !== JSON.stringify(baseDex.stats)) return false;
  if (JSON.stringify(d.types) !== JSON.stringify(baseDex.types)) return false;
  // v0.6.1 新增雌性形态（#52101/#59201/#59301/#66801 等）直接归并至基础形态
  if (FORM_META_BY_ID.get(d.id)?.female) return true;
  // 其余同种族同属性形态按 18 属性实战最优招式比对：完全一致即归并，保留盖诺赛克特异属卡带
  const mForm = g.Game.makeMon(d.id, 100, { shiny: false });
  const mBase = g.Game.makeMon(baseId, 100, { shiny: false });
  for (const tk of ALL_TYPE_KEYS) {
    if (g.Game.bestMoveAgainst(mForm, [tk])?.key !== g.Game.bestMoveAgainst(mBase, [tk])?.key) {
      return false;
    }
  }
  return true;
}

const LEGEND_SET = new Set();
const LEG_POOL = [];
const NON_LEG_POOL = [];

for (const d of Object.values(g.Game.DEX || {})) {
  if (!d?.id) continue;
  if (isExcludedUgId(d.id)) continue;
  if (d.id >= 90000 || g.SPECIALS?.has?.(d.id) || d.isUnown || Math.floor(d.id / 100) === 201) continue;
  if (isCosmeticDuplicateForm(d)) continue;
  const evos = g.EVOLUTIONS?.[d.id];
  if (evos?.length && !d.legendary && !d.mythical && !d.mega) continue;
  if (d.legendary || d.mythical) {
    LEGEND_SET.add(d.id);
    LEG_POOL.push(d.id);
  } else {
    NON_LEG_POOL.push(d.id);
  }
}

const TIERS = {
  r0: { shiny: false, taste: false, rank: 0 },
  r5: { shiny: true, taste: true, rank: ugCfg.RANK_MAX || 5 }
};

function getTasteSummary(id) {
  return getTasteProfile(id, tasteDexMap, { level: 5, mode: 'ug' });
}

function makeMonObj(id, tierKey, uidSuffix) {
  const tier = TIERS[tierKey];
  const allowShiny = Boolean(tier.shiny && !g.SPECIALS?.noShiny?.(id));
  const mon = g.Game.makeMon(id, 100, { shiny: allowShiny });
  mon.uid = `ug_${uidSuffix}_${id}`;
  mon.reg = 'sinnoh';
  mon.rank = tier.rank;
  if (tier.taste) {
    mon.taste = buildTasteObject(id, tasteDexMap, 5, { mode: 'ug' });
  }
  mon.hp = g.Game.maxHp(mon);
  return mon;
}

/**
 * 校验单支 3 人队是否符合原版 EventTeam.We -> Game.keepOne 选队规则：
 * - 无重复 id、无禁用 493
 * - 全队至多 1 只 Mega
 * - FORMS.single 同组（如 646/64601/64602）至多 1 只
 * - 遵守 TEAM_APART（如 643/64602、644/64601 互斥）
 */
function isTeamLegal(ids) {
  if (!Array.isArray(ids) || !ids.length) return false;
  if (ids.length !== new Set(ids).size) return false;
  let megaCount = 0;
  const singleKeys = new Set();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (isExcludedUgId(id)) return false;
    if (isMegaMon(id)) {
      megaCount++;
      if (megaCount > 1) return false;
    }
    const sk = g.FORMS?.single?.(id);
    if (sk != null) {
      if (singleKeys.has(sk)) return false;
      singleKeys.add(sk);
    }
    for (let j = i + 1; j < ids.length; j++) {
      const b = ids[j];
      for (const [apA, apList] of g.CONFIG.TEAM_APART || []) {
        if ((id === apA && apList.includes(b)) || (b === apA && apList.includes(id))) {
          return false;
        }
      }
    }
  }
  return true;
}

function canAddMon(picked, id) {
  if (picked.includes(id) || isExcludedUgId(id)) return false;
  return true;
}

function analyticScoreAgainstTypes(id, foeTypesList, rank = 0) {
  const G = g.Game;
  const dex = G.DEX[id];
  if (!dex) return 0;
  // v0.6.1 地下通道沙盒保留地区异色图鉴加成（+20%）：R5 预筛启用异色并挂入固定占位 UID，R0 保持无异色
  const allowShiny = rank > 0 && !g.SPECIALS?.noShiny?.(id);
  const mon = G.makeMon(id, 100, { shiny: allowShiny });
  mon.uid = ANALYTIC_SLOT_UID;
  mon.rank = rank;
  if (rank > 0) {
    mon.taste = buildTasteObject(id, tasteDexMap, 5, { mode: 'ug' });
  }
  const st = G.statsOf(mon);
  let sum = 0;
  for (const fType of foeTypesList) {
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
  return sum / Math.max(1, foeTypesList.length);
}

/**
 * 基于原版 cache/app.js fe/X/Be 逻辑计算单趟期望掉落（无抽样抖动）
 * Be(fromFloor) = START_BONUS[fromFloor] * LOOT_MULT(1.2)
 */
function calcExpectedLoot(fromFloor, reachedFloor) {
  if (reachedFloor < fromFloor) {
    return { directShards: 0, geodeShards: 0, shardEq: 0, g2: 0, g3: 0, g4: 0, gold: 0 };
  }
  const bonus = (+ugCfg.START_BONUS?.[fromFloor] || 1) * LOOT_MULT;
  let directShards = 0;
  let geodeShards = 0;
  let gold = 0;
  let g2 = 0;
  let g3 = 0;
  let g4 = 0;
  for (let f = fromFloor; f <= reachedFloor; f++) {
    let b = 0;
    lootCfg.BANDS.forEach((lim, idx) => {
      if (f >= lim) b = idx;
    });
    gold += lootCfg.FIGHT[b] * bonus;

    const wallPool = lootCfg.ITEMS.filter((it) => it.w[b] > 0 && it.kind !== 'plate');
    const wallTot = wallPool.reduce((a, x) => a + x.w[b], 0);
    const wallRolls = lootCfg.WALL_ROLLS * bonus;
    for (const it of wallPool) {
      const p = it.w[b] / wallTot;
      if (it.kind === 'shards') directShards += wallRolls * p * lootCfg.SHARDS[b];
      if (it.kind === 'money') gold += wallRolls * p * lootCfg.MONEY[b];
      if (it.kind === 'geode') {
        geodeShards += wallRolls * p * (GEODE_SHARD_EQ[it.tier] || 0);
        if (it.tier === 2) g2 += wallRolls * p;
        if (it.tier === 3) g3 += wallRolls * p;
        if (it.tier === 4) g4 += wallRolls * p;
      }
    }

    if (ugCfg.GUARD_EVERY && f % ugCfg.GUARD_EVERY === 0) {
      directShards += lootCfg.GUARD_SHARDS[b] * bonus;
      const gPool = lootCfg.ITEMS.filter((it) => it.w[b] > 0 && it.guard && it.kind !== 'plate');
      const gTot = gPool.reduce((a, x) => a + x.w[b], 0);
      const gRolls = lootCfg.GUARD_ROLLS * bonus;
      for (const it of gPool) {
        const p = it.w[b] / gTot;
        if (it.kind === 'shards') directShards += gRolls * p * lootCfg.SHARDS[b] * lootCfg.GUARD_MULT;
        if (it.kind === 'money') gold += gRolls * p * lootCfg.MONEY[b] * lootCfg.GUARD_MULT;
        if (it.kind === 'geode') {
          geodeShards += gRolls * p * (GEODE_SHARD_EQ[it.tier] || 0);
          if (it.tier === 2) g2 += gRolls * p;
          if (it.tier === 3) g3 += gRolls * p;
          if (it.tier === 4) g4 += gRolls * p;
        }
      }
    }
  }
  return {
    directShards: +directShards.toFixed(1),
    geodeShards: Math.round(geodeShards),
    shardEq: Math.round(directShards + geodeShards),
    g2: +g2.toFixed(2),
    g3: +g3.toFixed(2),
    g4: +g4.toFixed(2),
    gold: Math.round(gold)
  };
}

// 确定性单局仿真缓存：相同 (theme, tier, fromFloor, runIdx, canonIds) 复用 (fl, endStep)，跨模式与跨轮次零误差提速
const singleRunCache = new Map();

async function simTeam(ids, themeObj, tierKey, fromFloor = 1, runs = 3, seedOffset = 0) {
  const canonIds = [...ids].sort((a, b) => a - b);
  let floorSum = 0;
  let maxFloor = 0;
  let maxHits = 0;
  let endStepsSum = 0;
  let directShardsSum = 0;
  let geodeShardsSum = 0;
  let g2Sum = 0;
  let g3Sum = 0;
  let g4Sum = 0;
  let goldSum = 0;
  const floorsList = [];
  const capFloor = ugCfg.FLOORS || 1000;
  const idsKey = canonIds.join(',');
  for (let i = 0; i < runs; i++) {
    const r = seedOffset + i;
    const runKey = `${themeObj.key}|${tierKey}|${fromFloor}|${r}|${idsKey}`;
    let cached = singleRunCache.get(runKey);
    if (!cached) {
      const mons = canonIds.map((id, idx) => makeMonObj(id, tierKey, `${r}_${idx}`));
      // R0/R5 共用配对种子（不含 tierKey），消除同队跨练度随机噪声
      const seed = `${themeObj.key}_${fromFloor}_${r}`;
      const res = await g.Underground.simulate(mons, themeObj, fromFloor, seed);
      const fl = res?.floors ?? res?.floor ?? res?.reached ?? 0;
      const endStep = Math.max(res?.end ?? 0, res?.at?.at(-1) ?? res?.steps ?? 0);
      cached = { fl, endStep };
      singleRunCache.set(runKey, cached);
    }
    const { fl, endStep } = cached;
    floorsList.push(fl);
    floorSum += fl;
    if (fl > maxFloor) maxFloor = fl;
    if (fl >= capFloor) maxHits++;
    endStepsSum += endStep + 1;
    const runLoot = calcExpectedLoot(fromFloor, fl);
    directShardsSum += runLoot.directShards;
    geodeShardsSum += runLoot.geodeShards;
    g2Sum += runLoot.g2;
    g3Sum += runLoot.g3;
    g4Sum += runLoot.g4;
    goldSum += runLoot.gold;
  }
  const exactMean = floorSum / runs;
  const variance = floorsList.reduce((acc, x) => acc + (x - exactMean) ** 2, 0) / Math.max(1, runs - 1);
  const seFloor = runs > 1 ? +(Math.sqrt(variance) / Math.sqrt(runs)).toFixed(1) : 0;
  const avgFloorExact = +exactMean.toFixed(1);
  const avgFloor = Math.round(exactMean);
  const durationMin = Math.max(1, Math.round(((endStepsSum / runs) * ugCfg.STEP_MS) / 60000));
  const directShards = +(directShardsSum / runs).toFixed(1);
  const geodeShards = Math.round(geodeShardsSum / runs);
  const shardEq = Math.round((directShardsSum + geodeShardsSum) / runs);
  const loot = {
    directShards,
    geodeShards,
    shardEq,
    g2: +(g2Sum / runs).toFixed(2),
    g3: +(g3Sum / runs).toFixed(2),
    g4: +(g4Sum / runs).toFixed(2),
    gold: Math.round(goldSum / runs)
  };
  const shardEqPerHour = Math.round((loot.shardEq * 60) / durationMin);
  return {
    fromFloor,
    avgFloor,
    avgFloorExact,
    seFloor,
    runs,
    maxFloor,
    hitMaxRate: +(maxHits / runs).toFixed(2),
    durationMin,
    shardEqPerHour,
    ...loot
  };
}

async function evalTeamAcrossStarts(ids, themeObj, tierKey, startList, runs = 3) {
  const byFromFloor = [];
  for (const ff of startList) {
    byFromFloor.push(await simTeam(ids, themeObj, tierKey, ff, runs));
  }
  let best = byFromFloor[0];
  let bestPush = byFromFloor[0];
  for (const row of byFromFloor) {
    if (row.shardEq > best.shardEq || (row.shardEq === best.shardEq && row.durationMin < best.durationMin)) {
      best = row;
    }
    if (
      row.avgFloor > bestPush.avgFloor ||
      (row.avgFloor === bestPush.avgFloor && row.maxFloor > bestPush.maxFloor) ||
      (row.avgFloor === bestPush.avgFloor && row.maxFloor === bestPush.maxFloor && row.shardEq > bestPush.shardEq)
    ) {
      bestPush = row;
    }
  }
  const from1 = byFromFloor.find((x) => x.fromFloor === 1) || null;
  return {
    bestFromFloor: best.fromFloor,
    avgFloor: best.avgFloor,
    maxFloor: best.maxFloor,
    bestPushFromFloor: bestPush.fromFloor,
    bestPushAvgFloor: bestPush.avgFloor,
    bestPushMaxFloor: bestPush.maxFloor,
    bestPushShardEq: bestPush.shardEq,
    bestPushDurationMin: bestPush.durationMin,
    hitMaxRate: bestPush.hitMaxRate,
    from1AvgFloor: from1 ? from1.avgFloor : best.avgFloor,
    from1MaxFloor: from1 ? from1.maxFloor : best.maxFloor,
    shardEq: best.shardEq,
    directShards: best.directShards,
    g2: best.g2,
    g3: best.g3,
    g4: best.g4,
    gold: best.gold,
    durationMin: best.durationMin,
    shardEqPerHour: best.shardEqPerHour,
    byFromFloor
  };
}

let activeThemeKey = null;
let activeThemeObj = null;
const fastSubsetCache = new Map();
const midSubsetCache = new Map();
const fast6Cache = new Map();
const pairStatsCache = new Map();

async function ensureTheme(themeKey) {
  if (activeThemeKey === themeKey && activeThemeObj) return activeThemeObj;
  await eng.runOnce(
    {
      mode: 'underground',
      theme: themeKey,
      fromFloor: 1,
      team: [
        { id: 384, level: 100 },
        { id: 150, level: 100 },
        { id: 445, level: 100 }
      ]
    },
    310000 + themeKey.length * 97,
    false
  );
  activeThemeKey = themeKey;
  activeThemeObj = g.Underground.themeOf(themeKey);
  // 固定时钟、训练家 ID 与建档时间戳，确保原版 awayDice 与天气/昼夜跨进程 100% 可复现
  g.Game.setClock?.(FIXED_UG_NOW);
  if (g.Game?.S) {
    g.Game.S.startedAt = 1700000000000;
    if (g.Game.S.trainer && typeof g.Game.S.trainer === 'object') {
      g.Game.S.trainer.id = 'ug_sim_fixed';
      g.Game.S.trainer.since = 1700000000000;
    }
  }
  // eng.runOnce 会重置 S.dex 与 S.mons，须在初始化主题后重新注入全 6 区满异色图鉴与预筛占位 UID
  applyMaxShinyDexAndAnalyticSlot();
  fastSubsetCache.clear();
  midSubsetCache.clear();
  fast6Cache.clear();
  return activeThemeObj;
}

function buildMonEntry(id, soloR0, soloR5) {
  const dex = g.Game.DEX[id];
  const tp = getTasteSummary(id);
  return {
    id,
    nameZh: eng.getMonName(id),
    types: dex.types || [],
    typesZh: (dex.types || []).map((t) => typeZhMap[t] || t),
    flavorZh: tp.flavorZh,
    hateZh: tp.hateZh,
    isLegend: LEGEND_SET.has(id),
    isMega: isMegaMon(id),
    soloR0,
    soloR5
  };
}

function selectCandidatesForTheme(foeTypes) {
  const legR0Cand = [...LEG_POOL]
    .sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 0) - analyticScoreAgainstTypes(a, foeTypes, 0))
    .slice(0, 26);

  const nonLegMegas = NON_LEG_POOL.filter((id) => isMegaMon(id));
  const nonLegMegasR0 = nonLegMegas.filter((id) => !RANK_GEMS_MEGA_SET.has(id));
  const nonLegBase = NON_LEG_POOL.filter((id) => !isMegaMon(id));

  const nonLegR0Cand = [
    ...new Set([
      ...nonLegBase.sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 0) - analyticScoreAgainstTypes(a, foeTypes, 0)).slice(0, 40),
      ...nonLegMegasR0.sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 0) - analyticScoreAgainstTypes(a, foeTypes, 0)).slice(0, 12)
    ])
  ];

  // R5 全部传说（含所有传说 Mega 与卡洛斯形态）全测；非传说覆盖综合 Top 50 + 各单属性专精 Top 8 + Mega Top 20
  const legR5Cand = [...LEG_POOL];
  const nonLegR5Set = new Set(
    [...NON_LEG_POOL].sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 5) - analyticScoreAgainstTypes(a, foeTypes, 5)).slice(0, 50)
  );
  for (const id of [...nonLegMegas].sort((a, b) => analyticScoreAgainstTypes(b, foeTypes, 5) - analyticScoreAgainstTypes(a, foeTypes, 5)).slice(0, 20)) {
    nonLegR5Set.add(id);
  }
  for (const ft of foeTypes) {
    for (const id of [...NON_LEG_POOL].sort((a, b) => analyticScoreAgainstTypes(b, [ft], 5) - analyticScoreAgainstTypes(a, [ft], 5)).slice(0, 10)) {
      nonLegR5Set.add(id);
    }
  }
  const nonLegR5Cand = [...nonLegR5Set];
  return { legR0Cand, nonLegR0Cand, legR5Cand, nonLegR5Cand };
}

async function handleEvalPools(themeKey, { skipR0 = false } = {}) {
  const themeObj = await ensureTheme(themeKey);
  const foeTypes = themeObj.types || [];
  const { legR0Cand, nonLegR0Cand, legR5Cand, nonLegR5Cand } = selectCandidatesForTheme(foeTypes);

  const r0ScoreById = {};
  const r5ScoreById = {};

  if (!skipR0) {
    for (const id of new Set([...legR0Cand, ...nonLegR0Cand])) {
      const res = await simTeam([id, id, id], themeObj, 'r0', 1, 2);
      r0ScoreById[id] = res.avgFloor;
    }
  }
  for (const id of new Set([...legR5Cand, ...nonLegR5Cand])) {
    const res = await simTeam([id, id, id], themeObj, 'r5', 150, 2);
    r5ScoreById[id] = res.avgFloor;
  }

  const pickUnique = (ids, scoreMap, limit, { dedupByBase = false } = {}) => {
    const sorted = [...ids].sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));
    const pickedIds = [];
    const seenBases = new Set();
    for (const id of sorted) {
      if (pickedIds.length >= limit) break;
      if (!canAddMon(pickedIds, id)) continue;
      if (dedupByBase) {
        const base = g.FORMS?.baseOf?.(id) ?? id;
        if (seenBases.has(base)) continue;
        seenBases.add(base);
      }
      pickedIds.push(id);
    }
    return pickedIds;
  };

  // 懒人有啥上啥展示池按物种 baseOf 去重（每个切片只保留该物种最强形态，避免超梦/盖欧卡/烈咬陆鲨等多形态重复占位）
  const legPoolIds = pickUnique([...new Set([...legR5Cand, ...legR0Cand])], r5ScoreById, 12, { dedupByBase: true });
  const legPoolNoLegMegaIds = pickUnique(
    [...new Set([...legR5Cand, ...legR0Cand])].filter((id) => !isLegendMega(id)),
    r5ScoreById,
    12,
    { dedupByBase: true }
  );
  const nonLegPoolIds = pickUnique([...new Set([...nonLegR5Cand, ...nonLegR0Cand])], r5ScoreById, 24, { dedupByBase: true });
  const nonLegPoolNoFarmMegaIds = pickUnique(
    [...new Set([...nonLegR5Cand, ...nonLegR0Cand])].filter((id) => !isFarmedRegMega(id)),
    r5ScoreById,
    24,
    { dedupByBase: true }
  );
  if (skipR0) {
    for (const id of new Set([...legPoolIds, ...legPoolNoLegMegaIds, ...nonLegPoolIds, ...nonLegPoolNoFarmMegaIds])) {
      if (RANK_GEMS_MEGA_SET.has(id)) continue;
      const res = await simTeam([id, id, id], themeObj, 'r0', 1, 2);
      r0ScoreById[id] = res.avgFloor;
    }
  }
  const legPool = legPoolIds.map((id) => buildMonEntry(id, r0ScoreById[id] || 0, r5ScoreById[id] || 0));
  const legPoolNoLegMega = legPoolNoLegMegaIds.map((id) => buildMonEntry(id, r0ScoreById[id] || 0, r5ScoreById[id] || 0));
  const nonLegPool = nonLegPoolIds.map((id) => buildMonEntry(id, r0ScoreById[id] || 0, r5ScoreById[id] || 0));
  const nonLegPoolNoFarmMega = nonLegPoolNoFarmMegaIds.map((id) =>
    buildMonEntry(id, r0ScoreById[id] || 0, r5ScoreById[id] || 0)
  );

  if (skipR0) {
    return {
      key: themeKey,
      types: foeTypes,
      typesZh: foeTypes.map((t) => typeZhMap[t] || t),
      legPool,
      legPoolNoLegMega,
      nonLegPool,
      nonLegPoolNoFarmMega,
      r0ScoreById,
      r5ScoreById
    };
  }

  const legR0Ids = pickUnique(legR0Cand, r0ScoreById, 16);
  const nonLegR0Ids = pickUnique(nonLegR0Cand, r0ScoreById, 28);
  const mergedR0Candidates = [...legR0Ids, ...nonLegR0Ids].sort(
    (a, b) => (r0ScoreById[b] || 0) - (r0ScoreById[a] || 0)
  );

  const buildR0RotationTeams = async (poolIds, teamCount = 8) => {
    const avail = [...poolIds];
    const teams = [];
    for (let ti = 0; ti < teamCount; ti++) {
      const picked = [];
      for (let i = 0; i < avail.length && picked.length < 3; i++) {
        const cand = avail[i];
        if (picked.length === 0 || isTeamLegal([...picked, cand])) {
          picked.push(cand);
          avail.splice(i, 1);
          i--;
        }
      }
      if (picked.length < 3 || !isTeamLegal(picked)) break;
      const r0Stat = await evalTeamAcrossStarts(picked, themeObj, 'r0', [1, 25, 50, 75], 3);
      const isLegends = picked.map((id) => LEGEND_SET.has(id));
      teams.push({
        tierNo: ti + 1,
        ids: picked,
        namesZh: picked.map((id) => eng.getMonName(id)),
        typesZh: picked.map((id) => (g.Game.DEX[id]?.types || []).map((t) => typeZhMap[t] || t)),
        isLegends,
        isMegas: picked.map((id) => isMegaMon(id)),
        legendCount: isLegends.filter(Boolean).length,
        r0Avg: r0Stat.from1AvgFloor,
        bestFromFloor: r0Stat.bestFromFloor,
        bestAvgFloor: r0Stat.avgFloor,
        shardEq: r0Stat.shardEq,
        directShards: r0Stat.directShards,
        gold: r0Stat.gold,
        durationMin: r0Stat.durationMin,
        shardEqPerHour: r0Stat.shardEqPerHour,
        byFromFloor: r0Stat.byFromFloor
      });
    }
    teams.sort((a, b) => b.shardEq - a.shardEq || b.bestAvgFloor - a.bestAvgFloor || b.r0Avg - a.r0Avg);
    teams.forEach((tm, idx) => {
      tm.tierNo = idx + 1;
    });
    return teams;
  };

  const withLegendTeams = await buildR0RotationTeams(mergedR0Candidates, 8);
  const nonLegendTeams = await buildR0RotationTeams(nonLegR0Ids, 8);
  const legendTeams = await buildR0RotationTeams(legR0Ids, 4);

  return {
    key: themeKey,
    types: foeTypes,
    typesZh: foeTypes.map((t) => typeZhMap[t] || t),
    legPool,
    legPoolNoLegMega,
    nonLegPool,
    nonLegPoolNoFarmMega,
    r0ScoreById,
    r5ScoreById,
    withLegendTeams,
    nonLegendTeams,
    legendTeams
  };
}

function build10Partitions(ids6) {
  const parts = [];
  for (let b = 1; b < 6; b++) {
    for (let c = b + 1; c < 6; c++) {
      const aSet = new Set([0, b, c]);
      const rest = [0, 1, 2, 3, 4, 5].filter((x) => !aSet.has(x));
      const A = [0, b, c].map((i) => ids6[i]);
      const B = rest.map((i) => ids6[i]);
      if (isTeamLegal(A) && isTeamLegal(B)) {
        parts.push([A, B]);
      }
    }
  }
  return parts;
}

/**
 * 给定 3 只宝可梦（1 队方案），评估其在不同起步层下的 R5 收益
 */
async function handleEval3Fast(themeKey, ids3, light = false) {
  if (!Array.isArray(ids3) || ids3.length !== 3 || !isTeamLegal(ids3)) return null;
  const themeObj = await ensureTheme(themeKey);
  const k = [...ids3].sort((a, b) => a - b).join(',');
  if (light) {
    if (fastSubsetCache.has(k)) {
      const sa = fastSubsetCache.get(k);
      return { totalShardEq: sa.shardEq, teams: [{ ids: ids3, r5: sa }] };
    }
    const sa = await evalTeamAcrossStarts(ids3, themeObj, 'r5', [50, 100, 150], 2);
    fastSubsetCache.set(k, sa);
    return { totalShardEq: sa.shardEq, teams: [{ ids: ids3, r5: sa }] };
  }
  let r5 = midSubsetCache.get(k);
  if (!r5) {
    r5 = await evalTeamAcrossStarts(ids3, themeObj, 'r5', [1, 25, 50, 75, 100, 150], 4);
    midSubsetCache.set(k, r5);
  }
  return { totalShardEq: r5.shardEq, teams: [{ ids: ids3, r5 }] };
}

/**
 * 给定 6 只宝可梦，利用常驻子集缓存选出两队总碎片等值最高的合法 3+3 分队方案
 */
async function handleEval6Fast(themeKey, ids6, light = false) {
  if (!Array.isArray(ids6) || ids6.length !== 6) return null;
  const themeObj = await ensureTheme(themeKey);
  const sig6 = `${themeKey}:${light ? 'L' : 'F'}:${[...ids6].sort((a, b) => a - b).join(',')}`;
  if (fast6Cache.has(sig6)) return fast6Cache.get(sig6);
  const parts = build10Partitions(ids6);
  if (!parts.length) return null;

  const getFast = async (ids3) => {
    const k = [...ids3].sort((a, b) => a - b).join(',');
    if (fastSubsetCache.has(k)) return fastSubsetCache.get(k);
    const stat = await evalTeamAcrossStarts(ids3, themeObj, 'r5', [50, 100, 150], 2);
    fastSubsetCache.set(k, stat);
    return stat;
  };

  const ranked = [];
  for (const [A, B] of parts) {
    const sa = await getFast(A);
    const sb = await getFast(B);
    ranked.push({ A, B, sa, sb, fastTotal: sa.shardEq + sb.shardEq });
  }
  ranked.sort((x, y) => y.fastTotal - x.fastTotal);

  if (light) {
    const top = ranked[0];
    const out = {
      totalShardEq: top.fastTotal,
      teams: [
        { ids: top.A, r5: top.sa },
        { ids: top.B, r5: top.sb }
      ]
    };
    fast6Cache.set(sig6, out);
    return out;
  }

  const getMid = async (ids3) => {
    const k = [...ids3].sort((a, b) => a - b).join(',');
    if (midSubsetCache.has(k)) return midSubsetCache.get(k);
    const stat = await evalTeamAcrossStarts(ids3, themeObj, 'r5', [1, 25, 50, 75, 100, 150], 4);
    midSubsetCache.set(k, stat);
    return stat;
  };

  let best = null;
  for (const cand of ranked.slice(0, 2)) {
    const rA = await getMid(cand.A);
    const rB = await getMid(cand.B);
    const totalShardEq = rA.shardEq + rB.shardEq;
    if (!best || totalShardEq > best.totalShardEq) {
      best = {
        totalShardEq,
        teams: [
          { ids: cand.A, r5: rA },
          { ids: cand.B, r5: rB }
        ]
      };
    }
  }
  fast6Cache.set(sig6, best);
  return best;
}

const MAX_PUSH_MODE_DEFS = {
  withLegend: {
    field: 'maxPushWithLegendTeams',
    allowLegend: true,
    allowLegMega: true,
    allowFarmRegMega: true
  },
  noLegMega: {
    field: 'maxPushNoLegMegaTeams',
    allowLegend: true,
    allowLegMega: false,
    allowFarmRegMega: true
  },
  noFarmRegMega: {
    field: 'maxPushNoFarmRegMegaTeams',
    allowLegend: true,
    allowLegMega: true,
    allowFarmRegMega: false
  },
  noLegOrFarmMega: {
    field: 'maxPushNoLegOrFarmMegaTeams',
    allowLegend: true,
    allowLegMega: false,
    allowFarmRegMega: false
  },
  nonLegend: {
    field: 'maxPushNonLegendTeams',
    allowLegend: false,
    allowLegMega: false,
    allowFarmRegMega: true
  },
  nonLegendNoFarmMega: {
    field: 'maxPushNonLegendNoFarmMegaTeams',
    allowLegend: false,
    allowLegMega: false,
    allowFarmRegMega: false
  }
};

const ALL_MAX_PUSH_MODES = Object.keys(MAX_PUSH_MODE_DEFS);

const HOLDOUT_SEED_OFFSET = 100;
const BENCH_START_FLOOR = 150;
const SCREEN_RUNS = 6;
const MID_RUNS = 16;
const HOLDOUT_RUNS = 30;
const FINAL_HOLDOUT_RUNS = 60;
const REF_START_RUNS = 8;

function isTeamLegalForMode(ids, modeCfg) {
  if (!isTeamLegal(ids)) return false;
  for (const id of ids) {
    if (!modeCfg.allowLegend && LEGEND_SET.has(id)) return false;
    if (!modeCfg.allowLegMega && isLegendMega(id)) return false;
    if (!modeCfg.allowFarmRegMega && isFarmedRegMega(id)) return false;
  }
  return true;
}

/**
 * 新需求：不考虑每日跨副本出场限制，单主题最高冲层 3 人队求解（支持全部 6 种开关组合，各返回 Top 3）
 * 核心去偏设计：
 * 1. 分层保留全部 8 只传说 Mega + 顶级赠送/里程碑 Mega + 顶级刷取 Mega + 顶级非 Mega，杜绝强 Mega 被单卡剪枝淘汰；
 * 2. 统一在 150F 做 6 局初筛 -> 多根爬山 -> 16 局复筛 -> 30 局独立留出 -> 头部 60 局独立留出定榜，彻底消除 6 起点取 max 的赢家诅咒；
 * 3. 全主题 6 池共享同一 60 局留出池并按资格重筛，数学保证任意扩池均严格单调不降、无漏回填。
 */
async function handleEvalMaxPush(themeKey, r5ScoreById, modes = ALL_MAX_PUSH_MODES, seedTeams = []) {
  const themeObj = await ensureTheme(themeKey);
  const foeTypes = themeObj.types || [];
  const activeModeKeys = modes.filter((mk) => MAX_PUSH_MODE_DEFS[mk]);

  const allUniverseIds = [...new Set([...LEG_POOL, ...Object.keys(r5ScoreById || {}).map(Number)])];
  const localScore = {};
  for (const id of allUniverseIds) {
    if ((r5ScoreById || {})[id] != null) {
      localScore[id] = r5ScoreById[id];
    } else if (isMegaMon(id) || LEGEND_SET.has(id)) {
      const res = await simTeam([id, id, id], themeObj, 'r5', BENCH_START_FLOOR, 2);
      localScore[id] = res.avgFloorExact;
    } else {
      localScore[id] = 0;
    }
  }

  const byScoreDesc = (a, b) => (localScore[b] || 0) - (localScore[a] || 0);
  const addSpecialists = (poolIds, limitPerType = 2) => {
    const out = new Set(poolIds);
    for (const ft of foeTypes) {
      const topFt = [...poolIds]
        .sort((a, b) => analyticScoreAgainstTypes(b, [ft], 5) - analyticScoreAgainstTypes(a, [ft], 5))
        .slice(0, limitPerType);
      for (const id of topFt) out.add(id);
    }
    return [...out].sort(byScoreDesc);
  };

  // 1. 分层构建候选池，避免某一档位挤掉其他档位
  const allLegMegas = LEG_POOL.filter((id) => isLegendMega(id)).sort(byScoreDesc);
  const allFreeRegMegas = NON_LEG_POOL.filter((id) => isMegaMon(id) && !isFarmedRegMega(id)).sort(byScoreDesc);
  const allFarmRegMegas = NON_LEG_POOL.filter((id) => isFarmedRegMega(id)).sort(byScoreDesc);

  const nonMegaAll = allUniverseIds.filter((id) => !isMegaMon(id)).sort(byScoreDesc);
  const nonMegaLegTop = [
    ...new Set([
      ...nonMegaAll.slice(0, 10),
      ...addSpecialists(nonMegaAll.slice(0, 45), 2).slice(0, 12)
    ])
  ]
    .sort(byScoreDesc)
    .slice(0, 12);

  const nonMegaRegBase = NON_LEG_POOL.filter((id) => !isMegaMon(id) && (localScore[id] || 0) > 0).sort(byScoreDesc);
  const nonMegaRegTop = [
    ...new Set([
      ...nonMegaRegBase.slice(0, 10),
      ...addSpecialists(nonMegaRegBase.slice(0, 45), 2).slice(0, 12)
    ])
  ]
    .sort(byScoreDesc)
    .slice(0, 12);

  const topFreeMegas = allFreeRegMegas.slice(0, 6);
  const topFarmMegas = [
    ...new Set([
      ...allFarmRegMegas.slice(0, 6),
      ...addSpecialists(allFarmRegMegas, 1).slice(0, 8)
    ])
  ]
    .sort(byScoreDesc)
    .slice(0, 7);

  const sumRank = (tri) => (localScore[tri[0]] || 0) + (localScore[tri[1]] || 0) + (localScore[tri[2]] || 0);

  const buildMegaPairs = (megaIds, teammatePool, pairsPerMega) => {
    const out = [];
    const mates = teammatePool.slice(0, 6);
    for (const m of megaIds) {
      const cands = [];
      for (let i = 0; i < mates.length; i++) {
        for (let j = i + 1; j < mates.length; j++) {
          const tri = [m, mates[i], mates[j]];
          if (isTeamLegal(tri)) cands.push(tri);
        }
      }
      cands.sort((a, b) => sumRank(b) - sumRank(a));
      out.push(...cands.slice(0, pairsPerMega));
    }
    return out;
  };

  const buildNoMegaTriples = (teammatePool, limit) => {
    const mates = teammatePool.slice(0, 10);
    const out = [];
    for (let i = 0; i < mates.length; i++) {
      for (let j = i + 1; j < mates.length; j++) {
        for (let k = j + 1; k < mates.length; k++) {
          const tri = [mates[i], mates[j], mates[k]];
          if (isTeamLegal(tri)) out.push(tri);
        }
      }
    }
    out.sort((a, b) => sumRank(b) - sumRank(a));
    return out.slice(0, limit);
  };

  const seedMap = new Map();
  const addSeed = (tri) => {
    if (!Array.isArray(tri) || tri.length !== 3) return;
    const sorted = [...tri].sort((a, b) => a - b);
    if (!isTeamLegal(sorted)) return;
    const sig = sorted.join(',');
    if (!seedMap.has(sig)) seedMap.set(sig, sorted);
  };

  // 注入历史上已发现的候选队，防止任何回归
  for (const tri of seedTeams || []) addSeed(tri);

  const needLegend = activeModeKeys.some((mk) => MAX_PUSH_MODE_DEFS[mk].allowLegend);
  const needNonLegend = activeModeKeys.some((mk) => !MAX_PUSH_MODE_DEFS[mk].allowLegend);

  if (needLegend) {
    // 全部 8 只传说 Mega 强制各配 5 组顶级队友
    for (const tri of buildMegaPairs(allLegMegas, nonMegaLegTop, 5)) addSeed(tri);
    // 赠送/里程碑 Mega + 顶级传说队友
    for (const tri of buildMegaPairs(topFreeMegas, nonMegaLegTop, 4)) addSeed(tri);
    // 刷取 Mega + 顶级传说队友
    for (const tri of buildMegaPairs(topFarmMegas, nonMegaLegTop, 3)) addSeed(tri);
    // 0-Mega 传说队
    for (const tri of buildNoMegaTriples(nonMegaLegTop, 10)) addSeed(tri);
  }
  if (needNonLegend) {
    // 赠送/里程碑 Mega + 非传说队友
    for (const tri of buildMegaPairs(topFreeMegas, nonMegaRegTop, 4)) addSeed(tri);
    // 刷取 Mega + 非传说队友
    for (const tri of buildMegaPairs(topFarmMegas, nonMegaRegTop, 4)) addSeed(tri);
    // 0-Mega 非传说队
    for (const tri of buildNoMegaTriples(nonMegaRegTop, 8)) addSeed(tri);
  }

  const cmpStat = (a, b) =>
    b.avgFloorExact - a.avgFloorExact ||
    b.shardEq - a.shardEq ||
    b.maxFloor - a.maxFloor ||
    a.ids.join(',').localeCompare(b.ids.join(','));

  // 2. 初筛：150F × 6 局（r = 0..5）
  const screenMap = new Map();
  const evalScreen = async (ids) => {
    if (!Array.isArray(ids) || ids.length !== 3) return null;
    const sorted = [...ids].sort((a, b) => a - b);
    const sig = sorted.join(',');
    if (screenMap.has(sig)) return screenMap.get(sig);
    if (!isTeamLegal(sorted)) return null;
    const stat = await simTeam(sorted, themeObj, 'r5', BENCH_START_FLOOR, SCREEN_RUNS, 0);
    const item = { ids: sorted, ...stat };
    screenMap.set(sig, item);
    return item;
  };

  for (const tri of seedMap.values()) {
    await evalScreen(tri);
  }

  // 3. 分模式多根局部 1-swap 爬山（150F × 6 局，去重共享单局缓存）
  const hillVisitedRoots = new Set();
  for (const mk of activeModeKeys) {
    const mcfg = MAX_PUSH_MODE_DEFS[mk];
    const legalScreened = [...screenMap.values()]
      .filter((x) => isTeamLegalForMode(x.ids, mcfg))
      .sort(cmpStat);
    const megaRoots = legalScreened.filter((x) => x.ids.some((id) => isMegaMon(id))).slice(0, 2);
    const nonMegaRoots = legalScreened.filter((x) => !x.ids.some((id) => isMegaMon(id))).slice(0, 1);
    const roots = [...megaRoots, ...nonMegaRoots];

    const hillPool = [
      ...new Set([
        ...(mcfg.allowLegend && mcfg.allowLegMega ? allLegMegas : []),
        ...topFreeMegas,
        ...(mcfg.allowFarmRegMega ? topFarmMegas : []),
        ...(mcfg.allowLegend ? nonMegaLegTop.slice(0, 10) : nonMegaRegTop.slice(0, 10))
      ])
    ];

    for (const root of roots) {
      const rootKey = `${mk}:${root.ids.join(',')}`;
      if (hillVisitedRoots.has(rootKey)) continue;
      hillVisitedRoots.add(rootKey);
      let cur = root;
      for (let iter = 0; iter < 2; iter++) {
        let bestNext = cur;
        for (let slot = 0; slot < 3; slot++) {
          for (const repl of hillPool) {
            if (cur.ids.includes(repl)) continue;
            const nextIds = [...cur.ids];
            nextIds[slot] = repl;
            if (!isTeamLegalForMode(nextIds, mcfg)) continue;
            const res = await evalScreen(nextIds);
            if (res && cmpStat(res, bestNext) < 0) {
              bestNext = res;
            }
          }
        }
        if (bestNext === cur) break;
        cur = bestNext;
      }
    }
  }

  // 4. 复筛：每模式取 Top 8（确保含 Mega 与非 Mega）并保留全部注入历史种子，去重后扩至 150F × 16 局（r = 0..15，复用 r = 0..5）
  const midCands = new Map();
  for (const tri of seedTeams || []) {
    if (!Array.isArray(tri) || tri.length !== 3) continue;
    const sorted = [...tri].sort((a, b) => a - b);
    if (!isTeamLegal(sorted)) continue;
    const sig = sorted.join(',');
    if (!midCands.has(sig)) midCands.set(sig, sorted);
  }
  const allScreened = [...screenMap.values()];
  for (const mk of activeModeKeys) {
    const mcfg = MAX_PUSH_MODE_DEFS[mk];
    const legal = allScreened.filter((x) => isTeamLegalForMode(x.ids, mcfg)).sort(cmpStat);
    const pick = [
      ...legal.slice(0, 6),
      ...legal.filter((x) => x.ids.some((id) => isMegaMon(id))).slice(0, 6),
      ...legal.filter((x) => !x.ids.some((id) => isMegaMon(id))).slice(0, 2)
    ];
    for (const it of pick) {
      const sig = it.ids.join(',');
      if (!midCands.has(sig)) midCands.set(sig, it.ids);
    }
  }

  const midMap = new Map();
  for (const [sig, ids] of midCands.entries()) {
    const stat = await simTeam(ids, themeObj, 'r5', BENCH_START_FLOOR, MID_RUNS, 0);
    midMap.set(sig, { ids, ...stat });
  }

  // 5. 独立留出估分：每模式取 16 局复筛 Top 6，去重后在独立种子 r = 100..129（30 局）评估
  const holdoutCands = new Map();
  const allMid = [...midMap.values()];
  for (const mk of activeModeKeys) {
    const mcfg = MAX_PUSH_MODE_DEFS[mk];
    const legal = allMid.filter((x) => isTeamLegalForMode(x.ids, mcfg)).sort(cmpStat);
    for (const it of legal.slice(0, 6)) {
      const sig = it.ids.join(',');
      if (!holdoutCands.has(sig)) holdoutCands.set(sig, it.ids);
    }
  }

  const holdout30Map = new Map();
  for (const [sig, ids] of holdoutCands.entries()) {
    const stat = await simTeam(ids, themeObj, 'r5', BENCH_START_FLOOR, HOLDOUT_RUNS, HOLDOUT_SEED_OFFSET);
    holdout30Map.set(sig, { ids, ...stat });
  }

  // 6. 高精度定榜：每模式取 30 局留出 Top 4（及距第一 6F 内的候选，最多 5 支），统一扩至 60 局独立留出（r = 100..159）
  const final60Cands = new Map();
  const allH30 = [...holdout30Map.values()];
  for (const mk of activeModeKeys) {
    const mcfg = MAX_PUSH_MODE_DEFS[mk];
    const legal = allH30.filter((x) => isTeamLegalForMode(x.ids, mcfg)).sort(cmpStat);
    const bestMean = legal[0]?.avgFloorExact ?? 0;
    const picked = legal.filter((x, idx) => idx < 4 || (idx < 5 && bestMean - x.avgFloorExact <= 6));
    for (const it of picked) {
      const sig = it.ids.join(',');
      if (!final60Cands.has(sig)) final60Cands.set(sig, it.ids);
    }
  }

  const holdout60Map = new Map();
  for (const [sig, ids] of final60Cands.entries()) {
    const stat = await simTeam(ids, themeObj, 'r5', BENCH_START_FLOOR, FINAL_HOLDOUT_RUNS, HOLDOUT_SEED_OFFSET);
    holdout60Map.set(sig, { ids, ...stat });
  }

  // 7. 全主题统一从 60 局共享留出池按各模式资格重筛 Top 3（数学保证任意扩池单调不降、绝无漏回填）
  const allH60 = [...holdout60Map.values()];
  const modeTop3Ids = {};
  const needFullBreakdown = new Map();
  for (const mk of activeModeKeys) {
    const mcfg = MAX_PUSH_MODE_DEFS[mk];
    const top3 = allH60.filter((x) => isTeamLegalForMode(x.ids, mcfg)).sort(cmpStat).slice(0, 3);
    modeTop3Ids[mk] = top3;
    for (const it of top3) {
      const sig = it.ids.join(',');
      if (!needFullBreakdown.has(sig)) needFullBreakdown.set(sig, it);
    }
  }

  // 8. 仅对最终入围各池 Top 3 的去重队伍补测 1/25/50/75/100F 对照表（8 局独立留出），150F 直接复用 60 局结果
  const fullR5BySig = new Map();
  for (const [sig, h60] of needFullBreakdown.entries()) {
    const byFromFloor = [];
    for (const ff of [1, 25, 50, 75, 100]) {
      byFromFloor.push(await simTeam(h60.ids, themeObj, 'r5', ff, REF_START_RUNS, HOLDOUT_SEED_OFFSET));
    }
    const row150 = { ...h60 };
    delete row150.ids;
    byFromFloor.push(row150);

    let bestLoot = byFromFloor[0];
    for (const row of byFromFloor) {
      if (row.shardEq > bestLoot.shardEq || (row.shardEq === bestLoot.shardEq && row.durationMin < bestLoot.durationMin)) {
        bestLoot = row;
      }
    }
    const from1 = byFromFloor[0];
    fullR5BySig.set(sig, {
      bestFromFloor: bestLoot.fromFloor,
      avgFloor: bestLoot.avgFloor,
      avgFloorExact: bestLoot.avgFloorExact,
      maxFloor: bestLoot.maxFloor,
      bestPushFromFloor: BENCH_START_FLOOR,
      bestPushAvgFloor: row150.avgFloor,
      bestPushAvgFloorExact: row150.avgFloorExact,
      bestPushSeFloor: row150.seFloor,
      bestPushRuns: row150.runs,
      bestPushMaxFloor: row150.maxFloor,
      bestPushShardEq: row150.shardEq,
      bestPushDurationMin: row150.durationMin,
      hitMaxRate: row150.hitMaxRate,
      from1AvgFloor: from1.avgFloor,
      from1MaxFloor: from1.maxFloor,
      shardEq: bestLoot.shardEq,
      directShards: bestLoot.directShards,
      g2: bestLoot.g2,
      g3: bestLoot.g3,
      g4: bestLoot.g4,
      gold: bestLoot.gold,
      durationMin: bestLoot.durationMin,
      shardEqPerHour: bestLoot.shardEqPerHour,
      byFromFloor
    });
  }

  const formatTeamSummary = (rankNo, ids, r5) => {
    const isLegends = ids.map((id) => LEGEND_SET.has(id));
    const isMegas = ids.map((id) => isMegaMon(id));
    const profiles = ids.map((id) => getTasteSummary(id));
    return {
      tierNo: rankNo,
      ids,
      namesZh: ids.map((id) => eng.getMonName(id)),
      typesZh: ids.map((id) => (g.Game.DEX[id]?.types || []).map((t) => typeZhMap[t] || t)),
      flavors: profiles.map((p) => p.flavorZh),
      hateFlavors: profiles.map((p) => p.hateZh),
      isLegends,
      isMegas,
      legendCount: isLegends.filter(Boolean).length,
      megaCount: isMegas.filter(Boolean).length,
      bestPushFromFloor: r5.bestPushFromFloor,
      avgFloor: r5.bestPushAvgFloor,
      avgFloorExact: r5.bestPushAvgFloorExact,
      seFloor: r5.bestPushSeFloor,
      sampleRuns: r5.bestPushRuns,
      maxFloor: r5.bestPushMaxFloor,
      hitMaxRate: r5.hitMaxRate,
      shardEq: r5.bestPushShardEq,
      durationMin: r5.bestPushDurationMin,
      r5
    };
  };

  const out = { key: themeKey };
  for (const mk of activeModeKeys) {
    const field = MAX_PUSH_MODE_DEFS[mk].field;
    out[field] = modeTop3Ids[mk].map((item, idx) =>
      formatTeamSummary(idx + 1, item.ids, fullR5BySig.get(item.ids.join(',')))
    );
  }
  return out;
}

/**
 * 同口径 60 局独立留出（150F, r=100..159）补测指定候选队，供历史回归候选回填使用
 */
async function handleEvalMaxPushPatch(themeKey, candidateIdsList = []) {
  const themeObj = await ensureTheme(themeKey);
  const uniq = new Map();
  for (const tri of candidateIdsList || []) {
    if (!Array.isArray(tri) || tri.length !== 3) continue;
    const sorted = [...tri].sort((a, b) => a - b);
    if (!isTeamLegal(sorted)) continue;
    const sig = sorted.join(',');
    if (!uniq.has(sig)) uniq.set(sig, sorted);
  }
  const out = [];
  for (const ids of uniq.values()) {
    const row150 = await simTeam(ids, themeObj, 'r5', BENCH_START_FLOOR, FINAL_HOLDOUT_RUNS, HOLDOUT_SEED_OFFSET);
    const byFromFloor = [];
    for (const ff of [1, 25, 50, 75, 100]) {
      byFromFloor.push(await simTeam(ids, themeObj, 'r5', ff, REF_START_RUNS, HOLDOUT_SEED_OFFSET));
    }
    byFromFloor.push(row150);
    let bestLoot = byFromFloor[0];
    for (const row of byFromFloor) {
      if (row.shardEq > bestLoot.shardEq || (row.shardEq === bestLoot.shardEq && row.durationMin < bestLoot.durationMin)) {
        bestLoot = row;
      }
    }
    const from1 = byFromFloor[0];
    const r5 = {
      bestFromFloor: bestLoot.fromFloor,
      avgFloor: bestLoot.avgFloor,
      avgFloorExact: bestLoot.avgFloorExact,
      maxFloor: bestLoot.maxFloor,
      bestPushFromFloor: BENCH_START_FLOOR,
      bestPushAvgFloor: row150.avgFloor,
      bestPushAvgFloorExact: row150.avgFloorExact,
      bestPushSeFloor: row150.seFloor,
      bestPushRuns: row150.runs,
      bestPushMaxFloor: row150.maxFloor,
      bestPushShardEq: row150.shardEq,
      bestPushDurationMin: row150.durationMin,
      hitMaxRate: row150.hitMaxRate,
      from1AvgFloor: from1.avgFloor,
      from1MaxFloor: from1.maxFloor,
      shardEq: bestLoot.shardEq,
      directShards: bestLoot.directShards,
      g2: bestLoot.g2,
      g3: bestLoot.g3,
      g4: bestLoot.g4,
      gold: bestLoot.gold,
      durationMin: bestLoot.durationMin,
      shardEqPerHour: bestLoot.shardEqPerHour,
      byFromFloor
    };
    const isLegends = ids.map((id) => LEGEND_SET.has(id));
    const isMegas = ids.map((id) => isMegaMon(id));
    const profiles = ids.map((id) => getTasteSummary(id));
    out.push({
      tierNo: 1,
      ids,
      namesZh: ids.map((id) => eng.getMonName(id)),
      typesZh: ids.map((id) => (g.Game.DEX[id]?.types || []).map((t) => typeZhMap[t] || t)),
      flavors: profiles.map((p) => p.flavorZh),
      hateFlavors: profiles.map((p) => p.hateZh),
      isLegends,
      isMegas,
      legendCount: isLegends.filter(Boolean).length,
      megaCount: isMegas.filter(Boolean).length,
      bestPushFromFloor: r5.bestPushFromFloor,
      avgFloor: r5.bestPushAvgFloor,
      avgFloorExact: r5.bestPushAvgFloorExact,
      seFloor: r5.bestPushSeFloor,
      sampleRuns: r5.bestPushRuns,
      maxFloor: r5.bestPushMaxFloor,
      hitMaxRate: r5.hitMaxRate,
      shardEq: r5.bestPushShardEq,
      durationMin: r5.bestPushDurationMin,
      r5
    });
  }
  return { key: themeKey, teams: out };
}

/**
 * 对最终定稿的每日冲层队做高精度全起步层复核（R0 4 次 / R5 6 次）
 */
async function handleEvalPushFinal(themeKey, idsByField) {
  const themeObj = await ensureTheme(themeKey);

  const evalList = async (teamIdsList) => {
    const out = [];
    for (const ids of teamIdsList) {
      if (!isTeamLegal(ids)) {
        throw new Error(`最终团队 ${themeKey} [${ids.join(',')}] 违反单队 UI 合法性约束`);
      }
      const r0 = await evalTeamAcrossStarts(ids, themeObj, 'r0', [1, 25, 50, 75], 4);
      const r5 = await evalTeamAcrossStarts(ids, themeObj, 'r5', [1, 25, 50, 75, 100, 150], 6);
      const isLegends = ids.map((id) => LEGEND_SET.has(id));
      const isMegas = ids.map((id) => isMegaMon(id));
      const profiles = ids.map((id) => getTasteSummary(id));
      out.push({
        tierNo: 1,
        ids,
        namesZh: ids.map((id) => eng.getMonName(id)),
        flavors: profiles.map((p) => p.flavorZh),
        hateFlavors: profiles.map((p) => p.hateZh),
        isLegends,
        isMegas,
        legendCount: isLegends.filter(Boolean).length,
        megaCount: isMegas.filter(Boolean).length,
        r0,
        r5
      });
    }
    out.sort((a, b) => b.r5.shardEq - a.r5.shardEq || b.r5.avgFloor - a.r5.avgFloor);
    out.forEach((tm, idx) => {
      tm.tierNo = idx + 1;
    });
    return out;
  };

  const out = { key: themeKey };
  for (const [fieldKey, list] of Object.entries(idsByField || {})) {
    if (Array.isArray(list)) {
      out[fieldKey] = await evalList(list);
    }
  }
  return out;
}

async function handleEval3R0R5(themeKey, ids3) {
  const themeObj = await ensureTheme(themeKey);
  const sorted = [...ids3].sort((a, b) => a - b);
  const key = `${themeKey}:${sorted.join(',')}`;
  if (pairStatsCache.has(key)) return pairStatsCache.get(key);
  const r0 = await evalTeamAcrossStarts(ids3, themeObj, 'r0', [1, 25, 50, 75], 3);
  const r5 = await evalTeamAcrossStarts(ids3, themeObj, 'r5', [1, 25, 50, 75, 100, 150], 4);
  const val = { r0ShardEq: r0.shardEq, r0AvgFloor: r0.avgFloor, r5ShardEq: r5.shardEq, r5AvgFloor: r5.avgFloor };
  pairStatsCache.set(key, val);
  return val;
}

parentPort.on('message', async (task) => {
  try {
    let result;
    if (task.kind === 'eval-pools') {
      result = await handleEvalPools(task.themeKey, { skipR0: Boolean(task.skipR0) });
    } else if (task.kind === 'eval-3-fast') {
      result = await handleEval3Fast(task.themeKey, task.ids3, Boolean(task.light));
    } else if (task.kind === 'eval-6-fast') {
      result = await handleEval6Fast(task.themeKey, task.ids6, Boolean(task.light));
    } else if (task.kind === 'eval-max-push') {
      result = await handleEvalMaxPush(task.themeKey, task.r5ScoreById, task.modes, task.seedTeams);
    } else if (task.kind === 'eval-max-push-patch') {
      result = await handleEvalMaxPushPatch(task.themeKey, task.candidateIdsList);
    } else if (task.kind === 'eval-3-r0-r5') {
      result = await handleEval3R0R5(task.themeKey, task.ids3);
    } else if (task.kind === 'eval-push-final') {
      const idsByField =
        task.idsByField || {
          ...(Array.isArray(task.withLegendIdsList) ? { pushWithLegendTeams: task.withLegendIdsList } : {}),
          ...(Array.isArray(task.noLegMegaIdsList) ? { pushNoLegMegaTeams: task.noLegMegaIdsList } : {}),
          ...(Array.isArray(task.nonLegendIdsList) ? { pushNonLegendTeams: task.nonLegendIdsList } : {})
        };
      result = await handleEvalPushFinal(task.themeKey, idsByField);
    } else {
      throw new Error(`未知任务类型: ${task.kind}`);
    }
    parentPort.postMessage({ reqId: task.reqId, ok: true, result });
  } catch (err) {
    parentPort.postMessage({ reqId: task.reqId, ok: false, error: err?.stack || err?.message || String(err) });
  }
});
