/**
 * 生成新版二维「优先养成」全站数据集（异色推荐 / 口味优先 / 进阶优先）
 * 基于大样本 top = 20 四大终局副本数据（endgame-top20.json），输出 0~100 连续量化分（无 S/A/B 分级）：
 * - 终局分（25% × 4）：精英挑战（场数 × 胜率）、宝可方块首领（R2 均阶归一）、糖果工厂（12 日 R2 均层归一）、地下通道（15 局 R0 均层归一）
 * - 资源分（33.3% × 3 产出）：地下通道 R0 碎片等值、宝可方块首领 R0 周方块、糖果工厂 12 日 R0 总经验（各副本内先归一再均摊）
 *   - 异色推荐：仅非传说（180 只），不计资源消耗，池内双轴独立拉满 0~100
 *   - 口味优先：全图鉴（236 只），不计资源消耗
 *   - 进阶优先：全图鉴（236 只），资源分 = 60% 产出分 + 40% 省时分（100F+ 日刷 12 次真实掉落天数反比 minD/d×100）
 * - 二维综合：50% 终局分 + 50% 资源分
 *
 * 输出：site/docs/.vitepress/data/priority-2d.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const DATA_DIR = path.join(ROOT, 'site/docs/.vitepress/data');

const eng = await createEngine({ autoUpdate: false });
eng.g.Game.load();
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/raw/config.json'), 'utf8'));
const rawPx = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/raw/pokedex.json'), 'utf8'));
const fullPx = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'pokedex-full.json'), 'utf8'));
const meta = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'meta.json'), 'utf8'));
const rp = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'rank-priority.json'), 'utf8'));
const top20Data = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'endgame-top20.json'), 'utf8'));

const FORM_SPRITE_ID = {
  38601: 10001, 38602: 10002, 38603: 10003,
  49201: 10006, 48701: 10007,
  47901: 10008, 47902: 10009, 47903: 10010, 47904: 10011, 47905: 10012,
  64801: 10018, 64101: 10019, 64201: 10020, 64501: 10021, 64601: 10022, 64602: 10023
};

const dexById = new Map(Object.values(rawPx).map((m) => [m.id, m]));
const fullById = new Map(fullPx.list.map((m) => [m.id, m]));
const rpTier = new Map();
for (const k of ['uncommon', 'rare', 'legend']) {
  for (const it of rp.pools[k].items) rpTier.set(it.id, it.gemTier);
}

const QUEST_EGG_SET = new Set(cfg.PENSION?.QUEST_EGG || []);
const NO_EGG_SET = new Set((cfg.PENSION?.NO_EGG || []).filter((id) => !QUEST_EGG_SET.has(id)));
const FOSSIL_IDS = new Set(
  Object.values(cfg.UNDERGROUND?.LOOT?.FOSSILS || {})
    .flat()
    .map(([id]) => id)
);

const isLegend = (id) => !!(dexById.get(id)?.legendary || dexById.get(id)?.mythical);
const nameOf = (id) => fullById.get(id)?.nameZh || dexById.get(id)?.nameZh || `#${id}`;

function inferGemTier(id) {
  if (eng?.g?.Game?.tierIndex && eng.g.Game.DEX?.[id]) {
    return Math.min(3, Math.max(0, eng.g.Game.tierIndex(id)));
  }
  if (rpTier.has(id)) return rpTier.get(id);
  const d = dexById.get(id);
  if (!d) return 1;
  if (d.legendary || d.mythical) return 3;
  if (d.captureRate <= 45 || d.bst >= 500) return 2;
  if (d.captureRate <= 120 || d.bst >= 450) return 1;
  return 0;
}

const GEM_TIER_ZH = ['普通', '罕见', '稀有', '传说'];
const GEM_PRICE = cfg.UNDERGROUND.GEM_PRICE; // [100, 170, 340, 1000]

function calcGemDays(id) {
  const t = Math.min(3, Math.max(0, inferGemTier(id)));
  const types = fullById.get(id)?.types || dexById.get(id)?.types || [1];
  const nt = Math.min(2, Math.max(1, types.length));
  const frac = nt / 18;
  // 游戏真实 100F->135F 每日 12 次掉落期望（墙面+守卫，GEM_FUSE=3，GEM_FUSE_TOP=2）
  const gemsPerDayAll = [2.353, 7.128, 7.543, 2.587];
  const match = gemsPerDayAll.map((g) => g * frac);
  let free = 0;
  if (t === 0) free = match[0];
  else if (t === 1) free = match[1] + match[0] / 3;
  else if (t === 2) free = match[2] + match[1] / 3 + match[0] / 9;
  else free = match[3];
  const shardsRate = (13.57 * 12) / GEM_PRICE[t];
  return 15 / (free + shardsRate);
}

function getBreedInfo(id) {
  const f = fullById.get(id);
  let rootId = id;
  let cur = f;
  const seen = new Set([id]);
  while (cur?.evoFrom?.id && !seen.has(cur.evoFrom.id)) {
    seen.add(cur.evoFrom.id);
    rootId = cur.evoFrom.id;
    cur = fullById.get(rootId);
  }
  if (QUEST_EGG_SET.has(id) || QUEST_EGG_SET.has(rootId)) {
    return { kind: 'breed', label: '任务后可孵蛋' };
  }
  if (NO_EGG_SET.has(id) || NO_EGG_SET.has(rootId)) {
    return { kind: 'no-egg', label: '不可生蛋·野生闪' };
  }
  if (FOSSIL_IDS.has(id) || FOSSIL_IDS.has(rootId)) {
    return { kind: 'fossil', label: '化石复活/孵蛋' };
  }
  return { kind: 'breed', label: rootId === id ? '培育屋孵蛋' : `${nameOf(rootId)}孵蛋` };
}

function normMap(m) {
  let mx = 0;
  for (const v of m.values()) if (v > mx) mx = v;
  const out = new Map();
  for (const [k, v] of m) out.set(k, mx > 0 ? (v / mx) * 100 : 0);
  return out;
}

const r1 = (x) => +Number(x || 0).toFixed(1);

// 固定计算参数 top = 20
const TOP_K = 20;

const eliteRaw = new Map();
const eliteHits = new Map();
for (const b of top20Data.elite) {
  const slice = b.top20.slice(0, TOP_K);
  const denom = Math.max(1, slice.length);
  const seenInBucket = new Set();
  for (const tm of slice) {
    const w = Math.max(0, Math.min(1, (tm.winRate ?? 100) / 100));
    for (const id of new Set(tm.ids)) {
      eliteRaw.set(id, (eliteRaw.get(id) || 0) + w / denom);
      seenInBucket.add(id);
    }
  }
  for (const id of seenInBucket) eliteHits.set(id, (eliteHits.get(id) || 0) + 1);
}

const blocEndRaw = new Map();
const blocResRaw = new Map();
const blocHits = new Map();
for (const b of top20Data.blocBoss) {
  const slice = b.top20.slice(0, TOP_K);
  const denom = Math.max(1, slice.length);
  const maxStep = Math.max(1, ...slice.map((t) => t.r2AvgStep || t.r0AvgStep || 1));
  const maxGot = Math.max(1, ...slice.map((t) => t.r0WeeklyGot || 0));
  const seenBoss = new Set();
  for (const tm of slice) {
    const eNorm = (tm.r2AvgStep || tm.r0AvgStep || 1) / maxStep;
    const rNorm = (tm.r0WeeklyGot || 0) / maxGot;
    for (const id of new Set(tm.ids)) {
      blocEndRaw.set(id, (blocEndRaw.get(id) || 0) + eNorm / denom);
      blocResRaw.set(id, (blocResRaw.get(id) || 0) + rNorm / denom);
      seenBoss.add(id);
    }
  }
  for (const id of seenBoss) blocHits.set(id, (blocHits.get(id) || 0) + 1);
}

const cfEndRaw = new Map();
const cfResRaw = new Map();
const cfHits = new Map();
for (const t of top20Data.candyFactory) {
  const slice = t.top20.slice(0, TOP_K);
  const denom = Math.max(1, slice.length);
  const maxFloor = Math.max(1, ...slice.map((x) => x.r2Avg || 0));
  const maxXp = Math.max(1, ...slice.map((x) => x.r0TotalXp || 0));
  const seenType = new Set();
  for (const tm of slice) {
    const eNorm = (tm.r2Avg || 0) / maxFloor;
    const rNorm = (tm.r0TotalXp || 0) / maxXp;
    for (const id of new Set(tm.ids)) {
      cfEndRaw.set(id, (cfEndRaw.get(id) || 0) + eNorm / denom);
      cfResRaw.set(id, (cfResRaw.get(id) || 0) + rNorm / denom);
      seenType.add(id);
    }
  }
  const ext = t.extendedTop || [];
  if (ext.length) {
    const extDenom = Math.max(20, ext.length);
    for (const tm of ext) {
      const eNorm = ((tm.r2Avg || 0) / maxFloor) * 0.22;
      for (const id of new Set(tm.ids)) {
        cfEndRaw.set(id, (cfEndRaw.get(id) || 0) + eNorm / extDenom);
      }
    }
  }
  for (const id of seenType) cfHits.set(id, (cfHits.get(id) || 0) + 1);
}

const ugEndRaw = new Map();
const ugResRaw = new Map();
const ugHits = new Map();
const ugGlobalList = top20Data.undergroundGlobalTop20 || [];
if (ugGlobalList.length) {
  const slice = ugGlobalList.slice(0, TOP_K);
  const denom = Math.max(1, slice.length);
  const maxFloor = Math.max(1, ...slice.map((x) => x.r5AvgFloor || 0));
  const maxShard = Math.max(1, ...slice.map((x) => x.r0TotalShardEq || 0));
  for (const plan of slice) {
    const eNorm = (plan.r5AvgFloor || 0) / maxFloor;
    const rNorm = (plan.r0TotalShardEq || 0) / maxShard;
    for (const id of new Set(plan.ids)) {
      ugEndRaw.set(id, (ugEndRaw.get(id) || 0) + eNorm / denom);
      ugResRaw.set(id, (ugResRaw.get(id) || 0) + rNorm / denom);
      ugHits.set(id, (ugHits.get(id) || 0) + 1);
    }
  }
  const extUg = top20Data.undergroundExtended || [];
  if (extUg.length) {
    const extByWave = new Map();
    for (const p of extUg) extByWave.set(p.wave, (extByWave.get(p.wave) || 0) + 1);
    for (const plan of extUg) {
      const wCnt = Math.max(8, extByWave.get(plan.wave) || 10);
      const decay = 0.28 / Math.max(1, (plan.wave || 2) - 1);
      const eNorm = ((plan.r5AvgFloor || 0) / maxFloor) * decay;
      for (const id of new Set(plan.ids)) {
        ugEndRaw.set(id, (ugEndRaw.get(id) || 0) + eNorm / wCnt);
      }
    }
  }
} else {
  for (const th of top20Data.underground) {
    const slice = th.top20.slice(0, TOP_K);
    const denom = Math.max(1, slice.length);
    const maxFloor = Math.max(1, ...slice.map((x) => x.avgFloor || 0));
    const maxShard = Math.max(1, ...slice.map((x) => x.shardEq || 0));
    const seenTheme = new Set();
    for (const plan of slice) {
      const eNorm = (plan.avgFloor || 0) / maxFloor;
      const rNorm = (plan.shardEq || 0) / maxShard;
      for (const id of new Set(plan.ids)) {
        ugEndRaw.set(id, (ugEndRaw.get(id) || 0) + eNorm / denom);
        ugResRaw.set(id, (ugResRaw.get(id) || 0) + rNorm / denom);
        seenTheme.add(id);
      }
    }
    for (const id of seenTheme) ugHits.set(id, (ugHits.get(id) || 0) + 1);
  }
}

const allIds = [...new Set([...eliteRaw.keys(), ...blocEndRaw.keys(), ...cfEndRaw.keys(), ...ugEndRaw.keys()])];

const nE = normMap(eliteRaw);
const nB = normMap(blocEndRaw);
const nC = normMap(cfEndRaw);
const nU = normMap(ugEndRaw);

const nBR = normMap(blocResRaw);
const nCR = normMap(cfResRaw);
const nUR = normMap(ugResRaw);

const endPre = new Map();
const genPre = new Map();
for (const id of allIds) {
  endPre.set(id, 0.25 * ((nE.get(id) || 0) + (nB.get(id) || 0) + (nC.get(id) || 0) + (nU.get(id) || 0)));
  genPre.set(id, ((nBR.get(id) || 0) + (nCR.get(id) || 0) + (nUR.get(id) || 0)) / 3);
}

const globalEnd = normMap(endPre);
const globalGen = normMap(genPre);

// 1) 异色推荐（仅非传说，池内重拉 0~100）
const nonLegIds = allIds.filter((id) => !isLegend(id));
const sEnd = normMap(new Map(nonLegIds.map((id) => [id, endPre.get(id)])));
const sGen = normMap(new Map(nonLegIds.map((id) => [id, genPre.get(id)])));
const sE = normMap(new Map(nonLegIds.map((id) => [id, nE.get(id) || 0])));
const sB = normMap(new Map(nonLegIds.map((id) => [id, nB.get(id) || 0])));
const sC = normMap(new Map(nonLegIds.map((id) => [id, nC.get(id) || 0])));
const sU = normMap(new Map(nonLegIds.map((id) => [id, nU.get(id) || 0])));
const sUR = normMap(new Map(nonLegIds.map((id) => [id, nUR.get(id) || 0])));
const sBR = normMap(new Map(nonLegIds.map((id) => [id, nBR.get(id) || 0])));
const sCR = normMap(new Map(nonLegIds.map((id) => [id, nCR.get(id) || 0])));

function buildBaseMeta(id) {
  const f = fullById.get(id);
  const d = dexById.get(id);
  return {
    id,
    num: f?.num || d?.num || id,
    spriteId: FORM_SPRITE_ID[id] ?? (f?.num || d?.num || id),
    nameZh: nameOf(id),
    types: f?.types || d?.types || [],
    typesZh: f?.typesZh || d?.typesZh || [],
    isLegend: isLegend(id),
    tasteMain: f?.tasteRec?.main || (d?.stats?.atk >= d?.stats?.spa ? '辣（物攻 +20%）' : '涩（特攻 +20%）'),
    hits: {
      elite: eliteHits.get(id) || 0,
      bloc: blocHits.get(id) || 0,
      candy: cfHits.get(id) || 0,
      ug: ugHits.get(id) || 0
    }
  };
}

const shinyItems = nonLegIds
  .map((id) => {
    const end = r1(sEnd.get(id));
    const res = r1(sGen.get(id));
    const combo = r1(0.5 * (end + res));
    const breed = getBreedInfo(id);
    return {
      ...buildBaseMeta(id),
      combo,
      end,
      res,
      breedKind: breed.kind,
      breedLabel: breed.label,
      endDetail: {
        elite: r1(sE.get(id)),
        bloc: r1(sB.get(id)),
        candy: r1(sC.get(id)),
        ug: r1(sU.get(id))
      },
      resDetail: {
        gen: res,
        ug: r1(sUR.get(id)),
        bloc: r1(sBR.get(id)),
        candy: r1(sCR.get(id))
      }
    };
  })
  .sort((a, b) => b.combo - a.combo || b.end - a.end);

// 2) 口味优先（全图鉴合表，不计资源消耗）
const tasteItems = allIds
  .map((id) => {
    const end = r1(globalEnd.get(id));
    const res = r1(globalGen.get(id));
    const combo = r1(0.5 * (end + res));
    return {
      ...buildBaseMeta(id),
      combo,
      end,
      res,
      endDetail: {
        elite: r1(nE.get(id)),
        bloc: r1(nB.get(id)),
        candy: r1(nC.get(id)),
        ug: r1(nU.get(id))
      },
      resDetail: {
        gen: res,
        ug: r1(nUR.get(id)),
        bloc: r1(nBR.get(id)),
        candy: r1(nCR.get(id))
      }
    };
  })
  .sort((a, b) => b.combo - a.combo || b.end - a.end);

// 3) 进阶优先（全图鉴，产出 60 : 省时 40，省时按 100F+ 日刷 12 次反比 minD/d×100）
const daysMap = new Map(allIds.map((id) => [id, calcGemDays(id)]));
const minD = Math.min(...daysMap.values());
const costMap = new Map(allIds.map((id) => [id, (minD / daysMap.get(id)) * 100]));
const rankResPre = new Map(allIds.map((id) => [id, 0.6 * globalGen.get(id) + 0.4 * costMap.get(id)]));
const rankResNorm = normMap(rankResPre);

const rankItems = allIds
  .map((id) => {
    const t = Math.min(3, Math.max(0, inferGemTier(id)));
    const end = r1(globalEnd.get(id));
    const gen = r1(globalGen.get(id));
    const costScore = r1(costMap.get(id));
    const res = r1(rankResNorm.get(id));
    const combo = r1(0.5 * (end + res));
    return {
      ...buildBaseMeta(id),
      combo,
      end,
      res,
      gemTier: t,
      gemTierZh: GEM_TIER_ZH[t],
      shardPrice: GEM_PRICE[t],
      days15: r1(daysMap.get(id)),
      endDetail: {
        elite: r1(nE.get(id)),
        bloc: r1(nB.get(id)),
        candy: r1(nC.get(id)),
        ug: r1(nU.get(id))
      },
      resDetail: {
        gen,
        costScore,
        ug: r1(nUR.get(id)),
        bloc: r1(nBR.get(id)),
        candy: r1(nCR.get(id))
      }
    };
  })
  .sort((a, b) => b.combo - a.combo || b.end - a.end);

const out = {
  generatedAt: new Date().toISOString(),
  gameVersion: meta.gameVersion,
  build: meta.build,
  model: {
    topK: TOP_K,
    comboWeights: { end: 0.5, res: 0.5 },
    endWeights: { elite: 0.25, bloc: 0.25, candy: 0.25, ug: 0.25 },
    genWeights: { ug: 1 / 3, bloc: 1 / 3, candy: 1 / 3 },
    rankResWeights: { gen: 0.6, cost: 0.4 },
    undergroundModel: '100F+ 每日12次 R0 刷取（18系分流 + 3:1 低阶合成上限稀有）'
  },
  systems: {
    shiny: {
      key: 'shiny',
      title: '异色推荐',
      poolSize: shinyItems.length,
      items: shinyItems
    },
    taste: {
      key: 'taste',
      title: '口味优先',
      poolSize: tasteItems.length,
      items: tasteItems
    },
    rank: {
      key: 'rank',
      title: '进阶优先',
      poolSize: rankItems.length,
      items: rankItems
    }
  }
};

const dest = path.join(DATA_DIR, 'priority-2d.json');
fs.writeFileSync(dest, JSON.stringify(out), 'utf8');
const kb = (fs.statSync(dest).size / 1024).toFixed(1);
console.log(`✓ 已生成 ${dest} (${kb} KB)`);
console.log(`  池规模: 异色=${shinyItems.length}只 | 口味=${tasteItems.length}只 | 进阶=${rankItems.length}只`);
