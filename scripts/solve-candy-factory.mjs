/**
 * 18 核并行求解「糖果工厂（CandyRun）」双目标全攻略数据：
 * - 目标一：评测纯常规、3 传说 + 3 常规和高配 6 人队的 50 层通用表现
 * - 目标二（冲击高层 · 特大糖复利爆发）：每日 18 种属性专属 6 人顶配与纯非传说队 + 4 档练度 + 替补池 + 通用冲层对比
 * - 附：引擎层级奖励与商店经验糖果性价比
 * 输出：site/docs/.vitepress/data/candy-factory.json
 */

import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { buildCumulativeNonLegendPool, hasUniqueTeamSpecies } from '../../sim/core/pools.mjs';
import { getTasteProfile } from '../../sim/core/taste-config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const WORKER_PATH = path.resolve(__dirname, 'candy-worker.mjs');
const DATA_DIR = path.join(SITE_DIR, 'docs', '.vitepress', 'data');
const META_PATH = path.join(DATA_DIR, 'meta.json');
const POKEDEX_PATH = path.join(DATA_DIR, 'pokedex-full.json');
const OUT_PATH = path.join(DATA_DIR, 'candy-factory.json');

export const CANDY_ENV = Object.freeze({ time: '2026-11-28T06:00:00Z', daytime: 'day' });
export const CANDY_TIER_KEYS = ['r0', 't20', 'r2', 'r5'];
export const MEGA_BUCKETS = ['legend', 'guaranteed', 'guaranteedR5', 'farmed', 'none'];
export const RANK5_MEGA_IDS = new Set([72821, 73731, 74451]);

export function readExistingCandyOutput() {
  return fs.existsSync(OUT_PATH) ? JSON.parse(fs.readFileSync(OUT_PATH, 'utf8')) : null;
}

export function canAddMon(g, picked, id) {
  if (!hasUniqueTeamSpecies(g, [...picked, id])) return false;
  const family = g.Game.candyFamily?.(id) ?? id;
  if (picked.some((p) => (g.Game.candyFamily?.(p) ?? p) === family)) return false;
  return !(g.CONFIG.TEAM_APART || []).some(([a, others]) =>
    (id === a && picked.some((p) => others.includes(p))) || (others.includes(id) && picked.includes(a))
  );
}

export function isLegalCandyTeam(g, ids) {
  return ids.length === g.CONFIG.CANDY_RUN.TEAM && ids.every((id, i) =>
    g.Game.DEX[id] && canAddMon(g, ids.slice(0, i), id)
  );
}

export function assertCandyTeam(g, ids, label) {
  if (!isLegalCandyTeam(g, ids)) {
    throw new Error(`糖果工厂队伍不合法（${label}）：${ids.join(', ')}`);
  }
}

export function isCandyLegend(g, id) {
  const d = g.Game.DEX[id];
  return Boolean(g.Game.isLegend?.(id) ?? (d?.legendary || d?.mythical));
}

// 主线赠送 + 里程碑必给的 13 个非传说 Mega：
// 卡洛斯主线（关都御三家 4、大嘴娃、路卡利欧、班基拉斯）+ R5 自动送（沙奈朵、暴飞龙、烈咬陆鲨）+ 战斗塔 165F（巨金怪）+ 饲育屋孵蛋（袋兽、差不多娃娃）
export const GUARANTEED_NON_LEGEND_MEGA_IDS = new Set([
  70031, 70061, 70062, 70091, 71151, 72481, 72821, 73031, 73731, 73761, 74451, 74481, 75311
]);

export function isLegendMega(g, id) {
  return Boolean(g.FORMS?.isMega?.(id) && isCandyLegend(g, id));
}

export function isFarmedMega(g, id) {
  return Boolean(g.FORMS?.isMega?.(id) && !isCandyLegend(g, id) && !GUARANTEED_NON_LEGEND_MEGA_IDS.has(id));
}

export function candyMegaBucket(g, ids) {
  const mega = ids.find((id) => g.FORMS.isMega(id));
  if (mega == null) return 'none';
  if (isLegendMega(g, mega)) return 'legend';
  if (RANK5_MEGA_IDS.has(mega)) return 'guaranteedR5';
  return isFarmedMega(g, mega) ? 'farmed' : 'guaranteed';
}

export const CANDY_VARIANTS = {
  legendTeam: { subs: 'legSubs', legend: true, excluded: [] },
  legendTeamNoLegMega: { subs: 'legSubsNoLegMega', legend: true, excluded: ['legend'] },
  legendTeamNoFarmedMega: { subs: 'legSubsNoFarmedMega', legend: true, excluded: ['farmed'] },
  legendTeamNoExtraMega: { subs: 'legSubsNoExtraMega', legend: true, excluded: ['legend', 'farmed'] },
  nonLegendTeam: { subs: 'nonLegSubs', legend: false, excluded: [] },
  nonLegendTeamNoFarmedMega: { subs: 'nonLegSubsNoFarmedMega', legend: false, excluded: ['farmed'] }
};

const LEGEND_EDGES = [
  ['legendTeam', 'legendTeamNoLegMega'],
  ['legendTeam', 'legendTeamNoFarmedMega'],
  ['legendTeamNoLegMega', 'legendTeamNoExtraMega'],
  ['legendTeamNoFarmedMega', 'legendTeamNoExtraMega']
];
const TYPE_EDGES = [...LEGEND_EDGES, ['nonLegendTeam', 'nonLegendTeamNoFarmedMega']];

export function fitsCandyVariant(g, ids, { legend, excluded }) {
  return ids.some((id) => isCandyLegend(g, id)) === legend && !excluded.includes(candyMegaBucket(g, ids));
}

export function fitsCandyTier(g, ids, tierKey) {
  return tierKey === 'r5' || ids.every((id) => !RANK5_MEGA_IDS.has(id));
}

export function canSubCandyMon(g, ids, id, variant, tier) {
  return !ids.includes(id) && ids.some((_, slot) => {
    const others = ids.filter((_, i) => i !== slot);
    const next = [...others, id];
    return canAddMon(g, others, id) && fitsCandyVariant(g, next, variant) && fitsCandyTier(g, next, tier);
  });
}

function assertMonotone(teams, edges, compare, label) {
  for (const [parent, child] of edges) {
    assert(compare(teams[parent], teams[child]) <= 0, `${label}: ${parent} < ${child}`);
  }
}

function assertTeamMetadata(g, getTaste, team, label) {
  assertCandyTeam(g, team.ids, label);
  assert.deepEqual(team.flavors, team.ids.map((id) => getTaste(id).flavorZh), `${label}: flavors`);
  assert.deepEqual(team.isLegendFlags, team.ids.map((id) => isCandyLegend(g, id)), `${label}: isLegendFlags`);
}

export function assertCandyTypeResult(g, getTaste, row) {
  const seen = new Map();
  for (const tier of CANDY_TIER_KEYS) {
    const teams = {};
    for (const [key, variant] of Object.entries(CANDY_VARIANTS)) {
      const label = `${row.type}/${key}/${tier}`;
      const { byTier, subsByTier, ...legacyTeam } = row[key];
      const team = teams[key] = byTier[tier];
      const subs = subsByTier[tier];
      if (tier === 'r2') {
        assert.deepEqual(legacyTeam, team, label);
        assert.deepEqual(row[variant.subs], subs, `${label}: 替补兼容`);
      }
      assertTeamMetadata(g, getTaste, team, label);
      assert(fitsCandyVariant(g, team.ids, variant) && fitsCandyTier(g, team.ids, tier), label);
      const lineup = team.ids.join(',');
      for (const statTier of CANDY_TIER_KEYS) {
        assert(Number.isFinite(team.tiers[statTier].avg) && Number.isInteger(team.tiers[statTier].floorSum), `${label}/${statTier}: 层数`);
      }
      if (seen.has(lineup)) assert.deepEqual(team, seen.get(lineup), label);
      seen.set(lineup, team);
      const usedBases = new Set();
      for (const { id, flavorZh, isLegend } of subs) {
        assert(g.Game.DEX[id] && fitsCandyTier(g, [id], tier), `${label}: 替补 ${id}`);
        const base = g.FORMS?.baseOf?.(id) ?? id;
        assert(!usedBases.has(base), `${label}: 替补物种重复 ${base}`);
        usedBases.add(base);
        assert.equal(flavorZh, getTaste(id).flavorZh, `${label}: 替补口味 ${id}`);
        assert.equal(isLegend, isCandyLegend(g, id), `${label}: 替补传说标记 ${id}`);
        assert.equal(isLegend, variant.legend, `${label}: 替补来源 ${id}`);
        assert(canSubCandyMon(g, team.ids, id, variant, tier), `${label}: 替补 ${id} 无合法位置`);
      }
    }
    assertMonotone(teams, TYPE_EDGES, (a, b) => {
      const left = a.tiers[tier];
      const right = b.tiers[tier];
      return right.floorSum - left.floorSum || right.min - left.min;
    }, `${row.type}/${tier}`);
  }
}

export async function runCandyOnce(eng, req, seed, captureTrace = false) {
  const candy = eng.g.CandyRun;
  const result = await eng.runOnce({ ...req, mode: 'candy', env: { ...req.env, ...CANDY_ENV } }, seed, captureTrace);
  return { ...result, got: candy.last().got };
}

export async function createCandyContext() {
  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();
  g.Game.save = () => {};
  // 初始化满进度存档，敌池上限由 CandyRun 按已通关地区计算。
  await runCandyOnce(eng, {
    type: 'fire', date: '2026-11-30', fromFloor: 1, maxFloors: 2, team: [{ id: 150, level: 100 }]
  }, 101);
  const { list } = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
  const pokedex = new Map(list.map((p) => [p.id, p]));
  const getTaste = (id) => getTasteProfile(id, pokedex.has(id) ? pokedex : g.Game.DEX, { mode: 'candy' });
  return { eng, g, getTaste };
}

export function runWorkerBatch(tasks, onProgress) {
  return Promise.all(
    tasks.map(
      (task, idx) =>
        new Promise((resolve, reject) => {
          const w = new Worker(WORKER_PATH);
          w.on('message', (msg) => {
            w.terminate();
            if (msg.ok) {
              if (onProgress) onProgress(msg.result, idx);
              resolve(msg.result);
            } else {
              reject(new Error(msg.error));
            }
          });
          w.on('error', reject);
          w.postMessage({ id: idx + 1, ...task });
        })
    )
  );
}

export function buildUniversalCandidates(g, typeResults) {
  const legAgg = new Map();
  const nonLegAgg = new Map();
  const rankByFrequency = (agg, scores, ids) => {
    // 旧版 18 属性数据只保留了阵容，按主阵容出场次数补算。
    for (const { id, soloR2 } of scores ?? ids.map((id) => ({ id, soloR2: 1 }))) {
      agg.set(id, (agg.get(id) ?? 0) + soloR2);
    }
  };
  for (const row of typeResults) {
    rankByFrequency(legAgg, row.topLegScores, row.legendTeam.ids);
    rankByFrequency(nonLegAgg, row.topNonLegScores, row.nonLegendTeam.ids);
  }

  const hoennPool = new Set(buildCumulativeNonLegendPool(g, 'hoenn').finalIds);
  const isMega = (id) => g.FORMS.isMega(id);
  const isLegend = (id) => isCandyLegend(g, id);
  const rankedIds = (scores) => [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a));
  const regulars = rankedIds(nonLegAgg).filter((id) => hoennPool.has(id) && id !== 201);
  const legends = rankedIds(legAgg).filter((id) => isLegend(id) && !isMega(id));
  const megaByBucket = Map.groupBy(rankedIds(new Map([...legAgg, ...nonLegAgg])).filter(isMega),
    (id) => candyMegaBucket(g, [id]));
  const dailyLeads = new Map();
  for (const row of typeResults) {
    const leads = new Set(Object.keys(CANDY_VARIANTS).flatMap((key) => {
      const team = row[key];
      return (team?.byTier ? Object.values(team.byTier) : [team]).map((entry) => entry?.ids.find(isMega));
    }));
    for (const id of leads) if (id != null) dailyLeads.set(id, (dailyLeads.get(id) ?? 0) + 1);
  }
  const hoennCore = [289, 376, 248, 130, 149, 212];
  const legendCore = [483, 382, 150, 64602, 383, 250];
  const fillTeam = (pool, seed = []) => {
    const team = [...seed];
    for (const id of pool) {
      if (team.length === g.CONFIG.CANDY_RUN.TEAM) break;
      if (canAddMon(g, team, id)) team.push(id);
    }
    return team;
  };

  const defaultLeads = { legend: [73841, 73831], guaranteed: [73761, 72481], guaranteedR5: [74451], farmed: [72121] };
  const megaLeads = MEGA_BUCKETS.filter((bucket) => bucket !== 'none').flatMap((bucket) => {
    const daily = rankedIds(dailyLeads).filter((id) => candyMegaBucket(g, [id]) === bucket);
    const ranked = megaByBucket.get(bucket) ?? [];
    const defaults = defaultLeads[bucket];
    return [...new Set([...defaults, daily[0] ?? ranked[0] ?? defaults[0]])];
  });
  const candidates = [
    { key: 'nonLegHoenn', group: 'nonLegend', ids: hoennCore },
    { key: 'nonLegBalanced', group: 'nonLegend', ids: [289, 376, 248, 130, 306, 373] },
    { key: 'nonLegAuto', group: 'nonLegend', ids: fillTeam([...regulars, ...hoennCore]) },
    { key: 'mixedBalanced', group: 'mixed', ids: [289, 483, 382, 150, 376, 445] },
    { key: 'mixedHoenn', group: 'mixed', ids: [289, 382, 383, 150, 376, 130] },
    { key: 'legAuto', group: 'legend', ids: fillTeam([...legends, ...legendCore]) },
    { key: 'legBalancedA', group: 'legend', ids: legendCore },
    { key: 'legKyuremW', group: 'legend', ids: [64602, 150, 384, 382, 383, 644] },
    { key: 'legBaselineR0', group: 'legend', ids: [73841, 483, 64601, 250, 643, 484] },
    ...megaLeads.map((id) => ({
      key: `legMega${id}`,
      group: 'legend',
      ids: fillTeam([...legends, ...legendCore], [id])
    }))
  ];
  const seen = new Set();
  return candidates.filter(({ key, ids, group }) => {
    assertCandyTeam(g, ids, key);
    const legendaryCount = ids.filter(isLegend).length;
    const megaCount = ids.filter(isMega).length;
    const fitsGroup = {
      nonLegend: legendaryCount === 0 && megaCount === 0 && ids.every((id) => hoennPool.has(id)),
      mixed: legendaryCount === 3 && megaCount === 0,
      legend: legendaryCount > 0
    };
    if (!fitsGroup[group]) throw new Error(`糖果工厂候选队伍不符合 ${group} 档：${key}`);
    const lineup = `${group}:${ids.join(',')}`;
    if (seen.has(lineup)) return false;
    seen.add(lineup);
    return true;
  });
}

function compareUniversal(a, b, tier) {
  const left = a.tiers[tier];
  const right = b.tiers[tier];
  const pass = right.fullPass50Types - left.fullPass50Types;
  const floors = right.floorSum - left.floorSum;
  if (tier === 'r0' || tier === 't20') return pass || right.pass50Types - left.pass50Types || floors;
  return floors || pass || right.worstMinFloor - left.worstMinFloor;
}

export function selectUniversalLegends(g, candidates) {
  const legends = candidates.filter((team) => team.group === 'legend');
  const selected = {};
  for (const [key, variant] of Object.entries(CANDY_VARIANTS)) {
    if (variant.legend) selected[key] = {};
  }
  for (const tier of CANDY_TIER_KEYS) {
    const ranked = [...legends].sort((a, b) => compareUniversal(a, b, tier));
    const winners = {};
    for (const [key, byTier] of Object.entries(selected)) {
      const team = ranked.find(({ ids }) => fitsCandyVariant(g, ids, CANDY_VARIANTS[key]) && fitsCandyTier(g, ids, tier));
      assert(team, `通用队/${key}/${tier}: 没有合法终选队伍`);
      winners[key] = byTier[tier] = team;
    }
    const label = `通用队/${tier}`;
    assertMonotone(winners, LEGEND_EDGES, (a, b) => compareUniversal(a, b, tier), label);
    assertMonotone(winners, LEGEND_EDGES, (a, b) => b.tiers[tier].floorSum - a.tiers[tier].floorSum, `${label}/均层`);
  }
  return Object.fromEntries(Object.entries(selected).map(([key, byTier]) => [key, { ...byTier.r2, byTier }]));
}

export function summarizeUniversal({ eng, g, getTaste }, cand, univByType, typeMeta, baselineFloor) {
  const tiers = {};
  for (const tk of CANDY_TIER_KEYS) {
    const perType = [];
    let floorSum = 0;
    let sumBig = 0;
    let sumXp = 0;
    let sumSell = 0;
    let passTypes = 0;
    let fullPassTypes = 0;

    for (const row of univByType) {
      const st = row.results[cand.key][tk];
      perType.push({
        type: row.type,
        typeZh: typeMeta[row.type]?.zh || row.type,
        color: typeMeta[row.type]?.color || '#7c8696',
        avg: st.avg,
        min: st.min,
        max: st.max,
        pass50Rate: st.pass50Rate,
        xl: st.xl,
        big: st.big,
        totalXp: st.totalXp,
        sellGold: st.sellGold
      });
      floorSum += st.floorSum;
      sumBig += st.big;
      sumXp += st.totalXp;
      sumSell += st.sellGold;
      if (st.floorSum >= baselineFloor * row.samples) passTypes++;
      if (st.pass50Rate === 100) fullPassTypes++;
    }

    const sortedByAvg = [...perType].sort((a, b) => a.avg - b.avg);
    const worst = sortedByAvg[0];
    const best = sortedByAvg[sortedByAvg.length - 1];
    const overallPass50Rate = Math.round(
      perType.reduce((a, x) => a + x.pass50Rate, 0) / perType.length
    );

    tiers[tk] = {
      floorSum,
      avgFloor: +(floorSum / perType.length / univByType[0].samples).toFixed(1),
      worstFloor: worst.avg,
      worstMinFloor: Math.min(...perType.map((x) => x.min)),
      worstType: worst.type,
      worstTypeZh: worst.typeZh,
      bestFloor: best.avg,
      bestType: best.type,
      bestTypeZh: best.typeZh,
      pass50Types: passTypes,
      fullPass50Types: fullPassTypes,
      overallPass50Rate,
      avgBig: Math.round(sumBig / perType.length),
      avgXp: Math.round(sumXp / perType.length),
      avgSellGold: Math.round(sumSell / perType.length),
      perType
    };
  }

  return {
    key: cand.key,
    group: cand.group,
    ids: cand.ids,
    namesZh: cand.ids.map((id) => eng.getMonName(id)),
    flavors: cand.ids.map((id) => getTaste(id).flavorZh),
    isLegendFlags: cand.ids.map((id) => isCandyLegend(g, id)),
    tiers
  };
}

async function main() {
  const t0 = Date.now();
  const siteMeta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
  const context = await createCandyContext();
  const { eng, g, getTaste } = context;

  const types = [...g.CandyRun.TYPES];
  const rules = g.CONFIG.CANDY_RUN;
  const baselineFloor = rules.SB_AT + (Math.ceil(rules.SB_DAY / rules.SB_N) - 1) * rules.SB_EVERY;

  // 增量模式也用共用种子重新验证历史队伍。
  const prevOut = readExistingCandyOutput();
  const universalOnly = process.argv.includes('--universal-only') && prevOut;
  const typesArg = process.argv.find((arg) => arg.startsWith('--types='));
  const targetTypes = typesArg
    ? new Set(typesArg.slice('--types='.length).split(',').map((s) => s.trim()).filter(Boolean))
    : null;
  const reuseUniversal = process.argv.includes('--reuse-universal') && prevOut?.baselineTeams?.length === 3 && prevOut?.universalHigh?.legendNoExtraMega;
  let rawTypeResults;
  const typeResultsVersion = universalOnly ? prevOut.typeResultsVersion ?? prevOut.gameVersion : siteMeta.gameVersion;
  const historical = new Map(prevOut?.types.map((row) => [row.type, row]));
  if (universalOnly) {
    const tasks = prevOut.types.map((existing) => ({ kind: 'recheck-type', typeKey: existing.type, existing }));
    console.log(`阶段 1/2：复测已有 ${tasks.length} 种属性阵容（--universal-only）`);
    rawTypeResults = await runWorkerBatch(tasks, (r) => {
      console.log(`  ✓ ${r.typeZh.padEnd(3)} | 顶配 R2:${r.legendTeam.tiers.r2.avg} | 无传Mega R2:${r.legendTeamNoLegMega.tiers.r2.avg} | 无刷Mega R2:${r.legendTeamNoFarmedMega.tiers.r2.avg} | 仅赠Mega R2:${r.legendTeamNoExtraMega.tiers.r2.avg} | 非传无刷 R2:${r.nonLegendTeamNoFarmedMega.tiers.r2.avg} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    });
  } else if (targetTypes?.size && prevOut) {
    const solveList = types.filter((tk) => targetTypes.has(tk));
    const tasks = solveList.map((typeKey) => ({ kind: 'solve-type', typeKey, existing: historical.get(typeKey) ?? null }));
    console.log(`阶段 1/2：局部重算 ${solveList.length} 种受影响属性（${solveList.join(', ')}），保留其余 ${types.length - solveList.length} 种属性`);
    const updated = await runWorkerBatch(tasks, (r) => {
      console.log(`  ✓ ${r.typeZh.padEnd(3)} | 顶配 R2:${r.legendTeam.tiers.r2.avg} | 无传Mega R2:${r.legendTeamNoLegMega.tiers.r2.avg} | 无刷Mega R2:${r.legendTeamNoFarmedMega.tiers.r2.avg} | 仅赠Mega R2:${r.legendTeamNoExtraMega.tiers.r2.avg} | 非传无刷 R2:${r.nonLegendTeamNoFarmedMega.tiers.r2.avg} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    });
    const updatedMap = new Map(updated.map((r) => [r.type, r]));
    rawTypeResults = types.map((tk) => updatedMap.get(tk) ?? historical.get(tk));
  } else {
    const tasks = types.map((typeKey) => ({ kind: 'solve-type', typeKey, existing: historical.get(typeKey) ?? null }));
    console.log(`阶段 1/2：并行求解 ${tasks.length} 种每日属性配队${prevOut ? '，并复测仍合法的历史阵容' : ''}`);
    rawTypeResults = await runWorkerBatch(tasks, (r) => {
      console.log(`  ✓ ${r.typeZh.padEnd(3)} | 顶配 R2:${r.legendTeam.tiers.r2.avg} | 无传Mega R2:${r.legendTeamNoLegMega.tiers.r2.avg} | 无刷Mega R2:${r.legendTeamNoFarmedMega.tiers.r2.avg} | 仅赠Mega R2:${r.legendTeamNoExtraMega.tiers.r2.avg} | 非传无刷 R2:${r.nonLegendTeamNoFarmedMega.tiers.r2.avg} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    });
  }
  assert.deepEqual(rawTypeResults.map((row) => row.type).sort(), [...types].sort(), '每日属性必须完整且唯一');
  for (const row of rawTypeResults) assertCandyTypeResult(g, getTaste, row);

  let bestNonLegUniv;
  let bestLegUniv;
  let bestLegUnivNoLegMega;
  let bestLegUnivNoFarmedMega;
  let bestLegUnivNoExtraMega;
  let baselineTeams;
  let baselineLegendNoLegMega;
  let baselineLegendNoFarmedMega;
  let baselineLegendNoExtraMega;

  if (reuseUniversal) {
    console.log('\n阶段 2/2：复用已有全 18 属性通用队评测结果（--reuse-universal）。');
    baselineTeams = prevOut.baselineTeams;
    baselineLegendNoLegMega = prevOut.baselineLegendNoLegMega;
    baselineLegendNoFarmedMega = prevOut.baselineLegendNoFarmedMega;
    baselineLegendNoExtraMega = prevOut.baselineLegendNoExtraMega;
    bestNonLegUniv = prevOut.universalHigh.nonLegend;
    bestLegUniv = prevOut.universalHigh.legend;
    bestLegUnivNoLegMega = prevOut.universalHigh.legendNoLegMega;
    bestLegUnivNoFarmedMega = prevOut.universalHigh.legendNoFarmedMega;
    bestLegUnivNoExtraMega = prevOut.universalHigh.legendNoExtraMega;
  } else {
    const candidateUnivTeams = buildUniversalCandidates(g, rawTypeResults);

    // ===== 阶段二：18 核并行评测通用队在全 18 属性 × 4 档练度下的真实表现 =====
    console.log(`\n阶段 2/2：18 核并行验证 ${candidateUnivTeams.length} 支通用候选队在全 18 属性 × 4 档练度的表现...`);
    const univByType = await runWorkerBatch(
      types.map((typeKey) => ({
        kind: 'eval-universal-type',
        typeKey,
        teams: candidateUnivTeams,
        tierKeys: CANDY_TIER_KEYS
      }))
    );
    const seenByType = new Map(rawTypeResults.map((row) => [
      row.type, new Map(Object.keys(CANDY_VARIANTS).flatMap((key) =>
        Object.values(row[key].byTier).map((team) => [team.ids.join(','), team.tiers])))
    ]));
    for (const row of univByType) {
      const seen = seenByType.get(row.type);
      for (const team of candidateUnivTeams) {
        const ids = team.ids.join(',');
        if (seen.has(ids)) assert.deepEqual(row.results[team.key], seen.get(ids), `${row.type}/${team.key}`);
        seen.set(ids, row.results[team.key]);
      }
    }

    const summarizedAll = candidateUnivTeams.map((team) =>
      summarizeUniversal(context, team, univByType, siteMeta.types ?? {}, baselineFloor));
    for (const s of summarizedAll) {
      console.log(
        `  • ${s.key.padEnd(14)} | R0 均${s.tiers.r0.avgFloor}(最弱${s.tiers.r0.worstTypeZh}${s.tiers.r0.worstFloor}, 稳50:${s.tiers.r0.fullPass50Types}/18) | 单味 均${s.tiers.t20.avgFloor}(稳50:${s.tiers.t20.fullPass50Types}/18) | R2 均${s.tiers.r2.avgFloor} | R5 均${s.tiers.r5.avgFloor}`
      );
    }

    // 每组挑出实测最优的一支通用队
    const pickBestGroup = (group, scoreFn) =>
      summarizedAll
        .filter((x) => x.group === group)
        .sort((a, b) => scoreFn(b) - scoreFn(a))[0];

    bestNonLegUniv = pickBestGroup(
      'nonLegend',
      (x) =>
        x.tiers.r0.fullPass50Types * 300 +
        x.tiers.r0.pass50Types * 120 +
        x.tiers.r0.worstFloor * 12 +
        x.tiers.t20.fullPass50Types * 150 +
        x.tiers.r2.avgFloor * 4
    );
    const bestMixedUniv = pickBestGroup(
      'mixed',
      (x) =>
        x.tiers.r0.fullPass50Types * 300 +
        x.tiers.r0.pass50Types * 120 +
        x.tiers.r0.worstFloor * 12 +
        x.tiers.r0.avgFloor * 5
    );
    const universalLegends = selectUniversalLegends(g, summarizedAll);
    ({
      legendTeam: bestLegUniv,
      legendTeamNoLegMega: bestLegUnivNoLegMega,
      legendTeamNoFarmedMega: bestLegUnivNoFarmedMega,
      legendTeamNoExtraMega: bestLegUnivNoExtraMega
    } = universalLegends);
    for (const team of summarizedAll) assertTeamMetadata(g, getTaste, team, team.key);
    assert.equal(bestLegUniv.byTier.r0.tiers.r0.fullPass50Types, types.length, '高配通用队 R0 必须覆盖全属性稳过 50 层');

    const describeLegendBaseline = (team) => ({
      id: 'legend',
      tierTag: '推荐懒人稳保',
      title: '高配通用 6 人队（免每日换队）',
      featured: true,
      recommendedTier: team.tiers.r0.fullPass50Types === 18 ? 'r0' : 't20',
      note:
        team.tiers.r0.fullPass50Types === 18
          ? '0 闪、0 口味、0 升阶裸面板即可全 18 属性 100% 稳过 50 层拿满 25 颗神奇糖，高练度亦可用于懒人冲层。'
          : `裸 R0 全 18 属性均 ${team.tiers.r0.avgFloor} 层（${team.tiers.r0.fullPass50Types}/18 属性 100% 稳过，最弱${team.tiers.r0.worstTypeZh} ${team.tiers.r0.worstFloor} 层），单味 +20% 达 ${team.tiers.t20.fullPass50Types}/18 满额稳保。`,
      ...team
    });
    const makeLegendBaseline = ({ byTier, ...team }) => ({
      ...describeLegendBaseline(team),
      byTier: Object.fromEntries(Object.entries(byTier).map(([tier, winner]) => [tier, describeLegendBaseline(winner)]))
    });

    // 构建「目标一：50 层低保通吃队」列表（3 档门槛）
    baselineTeams = [
      {
        id: 'non-legend',
        tierTag: '零传说过渡',
        title: '纯非传说通用 6 人队',
        recommendedTier: bestNonLegUniv.tiers.r0.fullPass50Types === 18 ? 'r0' : 't20',
        note:
          bestNonLegUniv.tiers.r0.fullPass50Types === 18
            ? '全程零传说、零口味裸 R0 即可在全 18 属性下 100% 稳拿每日 25 颗神奇糖。'
            : `裸 R0 全 18 属性均 ${bestNonLegUniv.tiers.r0.avgFloor} 层（最弱${bestNonLegUniv.tiers.r0.worstTypeZh} ${bestNonLegUniv.tiers.r0.worstFloor} 层，${bestNonLegUniv.tiers.r0.fullPass50Types}/18 属性 100% 稳过）；喂单味 +20% 即可达 ${bestNonLegUniv.tiers.t20.fullPass50Types}/18 属性稳过 50 层。`,
        ...bestNonLegUniv
      },
      {
        id: 'mixed',
        tierTag: '半神兽过渡',
        title: '3 传说 + 3 常规通用队',
        recommendedTier: bestMixedUniv.tiers.r0.fullPass50Types === 18 ? 'r0' : 't20',
        note:
          bestMixedUniv.tiers.r0.fullPass50Types === 18
            ? '3 只主力传说配 3 只高泛用常规，裸 R0 即可全 18 属性 100% 稳拿每日 25 颗神奇糖。'
            : `3 只主力传说配 3 只常规，裸 R0 全 18 属性均 ${bestMixedUniv.tiers.r0.avgFloor} 层（${bestMixedUniv.tiers.r0.fullPass50Types}/18 属性 100% 稳过，最弱${bestMixedUniv.tiers.r0.worstTypeZh} ${bestMixedUniv.tiers.r0.worstFloor} 层）。`,
        ...bestMixedUniv
      },
      makeLegendBaseline(bestLegUniv)
    ];
    baselineLegendNoLegMega = makeLegendBaseline(bestLegUnivNoLegMega);
    baselineLegendNoFarmedMega = makeLegendBaseline(bestLegUnivNoFarmedMega);
    baselineLegendNoExtraMega = makeLegendBaseline(bestLegUnivNoExtraMega);
  }

  // 汇总层级奖励与商店价格。
  const xlXp = g.Game.expCandyXp('exp-candy-xl');
  const bigXp = g.Game.expCandyXp('exp-candy-big');
  const xlSell = g.Game.sellPrice('exp-candy-xl');
  const bigSell = g.Game.sellPrice('exp-candy-big');

  const calcMilestones = () => {
    const rows = [];
    let xl = 0;
    let big = 0;
    let rare = 0;
    let bigCandyFromFloor;
    const milestones = new Set([20, 30, 40, baselineFloor, 60, 70, 80, 90, 100, 110]);
    const frameTag = { 20: '头像框①', 40: '头像框②', 60: '头像框③' };

    for (let fl = rules.STEP; fl <= Math.max(110, baselineFloor); fl += rules.STEP) {
      const step = g.CandyRun.stepOf(fl);
      const [cid, qty] = step.candy;
      if (cid === 'exp-candy-big' && bigCandyFromFloor == null) bigCandyFromFloor = fl;
      let doubled = false;
      const add = (n) => {
        if (cid === 'exp-candy-xl') xl += n;
        else big += n;
      };
      add(qty);
      if (step.sb > 0) {
        const give = Math.min(step.sb, Math.max(0, rules.SB_DAY - rare));
        rare += give;
        if (give < step.sb) {
          add(qty);
          doubled = true;
        }
      }
      if (milestones.has(fl) || fl === bigCandyFromFloor) {
        const lv = g.CandyRun.levelOf(fl);
        const rk = g.CandyRun.rankOf(fl);
        const sm = +g.CandyRun.statMultOf(fl).toFixed(2);
        const totalXp = xl * xlXp + big * bigXp;
        const sellGold = xl * xlSell + big * bigSell;
        rows.push({
          floor: fl,
          enemyLv: lv,
          enemyRank: rk,
          enemyMult: sm,
          stepCandyId: cid,
          stepCandyQty: doubled ? qty * 2 : qty,
          stepDoubled: doubled,
          cumXl: xl,
          cumBig: big,
          cumRare: rare,
          totalXp,
          sellGold,
          tag: fl === baselineFloor ? `${rules.SB_DAY} 神奇糖满额` : frameTag[fl] || (
            doubled ? '特大糖×2' : fl === bigCandyFromFloor ? '开始掉落特大糖' : ''
          )
        });
      }
    }
    return { milestones: rows, bigCandyFromFloor };
  };
  const { milestones, bigCandyFromFloor } = calcMilestones();

  // 商店经验糖果实时对照。
  const candyNames = {
    'exp-candy-s': '经验糖果 S',
    'exp-candy-m': '经验糖果 M',
    'exp-candy-xl': '经验糖果 XL',
    'exp-candy-big': '特大经验糖果'
  };
  const candyShop = Object.entries(g.CONFIG.EXP_CANDIES || {}).map(([id, cfg]) => {
    const realXp = g.Game.expCandyXp(id);
    const sellPrice = g.Game.sellPrice(id);
    return {
      id,
      nameZh: candyNames[id] || id,
      xp: realXp,
      baseXp: cfg.xp,
      price: cfg.price,
      sellPrice,
      badges: cfg.badges,
      xpPerGold: +(realXp / cfg.price).toFixed(2)
    };
  });

  // 保留单卡排名，供 --universal-only 复用。
  const typeGuides = rawTypeResults;

  // 汇总特化配队 vs 通用队的跨 18 属性冲层平均提升
  const avgOf = (arr) => +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1);
  const buildSpecSummary = (pickLegTeam, univLeg, pickNonLegTeam = (t) => t.nonLegendTeam) => {
    const summary = {};
    for (const tk of CANDY_TIER_KEYS) {
      const legStats = typeGuides.map((t) => pickLegTeam(t).byTier[tk].tiers[tk]);
      const nonLegStats = typeGuides.map((t) => pickNonLegTeam(t).byTier[tk].tiers[tk]);
      const legFloors = avgOf(legStats.map((st) => st.avg));
      const nonLegFloors = avgOf(nonLegStats.map((st) => st.avg));
      const univLegStats = univLeg.byTier[tk].tiers[tk];
      summary[tk] = {
        specLegAvgFloor: legFloors,
        univLegAvgFloor: univLegStats.avgFloor,
        legFloorGain: +(legFloors - univLegStats.avgFloor).toFixed(1),
        specLegAvgBig: Math.round(avgOf(legStats.map((st) => st.big))),
        univLegAvgBig: univLegStats.avgBig,
        specNonLegAvgFloor: nonLegFloors,
        univNonLegAvgFloor: bestNonLegUniv.tiers[tk].avgFloor,
        nonLegFloorGain: +(nonLegFloors - bestNonLegUniv.tiers[tk].avgFloor).toFixed(1),
        specNonLegAvgBig: Math.round(avgOf(nonLegStats.map((st) => st.big))),
        univNonLegAvgBig: bestNonLegUniv.tiers[tk].avgBig
      };
    }
    return summary;
  };
  const specSummary = buildSpecSummary((t) => t.legendTeam, bestLegUniv);
  const specSummaryNoLegMega = buildSpecSummary((t) => t.legendTeamNoLegMega ?? t.legendTeam, bestLegUnivNoLegMega);
  const specSummaryNoFarmedMega = buildSpecSummary(
    (t) => t.legendTeamNoFarmedMega ?? t.legendTeam,
    bestLegUnivNoFarmedMega,
    (t) => t.nonLegendTeamNoFarmedMega ?? t.nonLegendTeam
  );
  const specSummaryNoExtraMega = buildSpecSummary(
    (t) => t.legendTeamNoExtraMega ?? t.legendTeamNoLegMega ?? t.legendTeam,
    bestLegUnivNoExtraMega,
    (t) => t.nonLegendTeamNoFarmedMega ?? t.nonLegendTeam
  );

  const out = {
    generatedAt: new Date().toISOString(),
    gameVersion: siteMeta.gameVersion,
    build: eng.manifest.build,
    typeResultsVersion,
    mechanics: {
      unlock: '通关丰缘联盟冠军后解锁',
      teamSize: rules.TEAM,
      campEvery: rules.CAMP,
      rareCandyStep: rules.SB_N,
      rareCandyEvery: rules.SB_EVERY,
      rareCandyDailyCap: rules.SB_DAY,
      baselineFloor,
      bigCandyFromFloor,
      overPayFloor: rules.CURVE.at(-1)[0],
      overPayRatePct: Math.round(rules.OVER_PAY * 100),
      rewardEvery: rules.STEP,
      rankFromFloor: rules.RANK_FROM,
      rankEvery: rules.RANK_EVERY,
      rankMax: g.CONFIG.UNDERGROUND.RANK_MAX,
      overStatPctPerFloor: Math.round(rules.OVER_AFTER * 100),
      frameFloors: [20, 40, 60],
      firstEnemyLv: g.CandyRun.levelOf(1),
      maxDex: g.CandyRun.maxDex(),
      regionCount: g.STORY.REGIONS.filter((region) => region.dex).length,
      expCandyMult: g.CONFIG.EXP_CANDY_MULT ?? 0.6,
      xlXp,
      bigXp,
      xlSell,
      bigSell
    },
    tierLabels: [
      { key: 'r0', label: '裸 R0' },
      { key: 't20', label: '单味+20% R0' },
      { key: 'r2', label: '闪·单味 R2' },
      { key: 'r5', label: '闪·单味 R5' }
    ],
    milestones,
    baselineTeams,
    baselineLegendNoLegMega,
    baselineLegendNoFarmedMega,
    baselineLegendNoExtraMega,
    universalHigh: {
      legend: bestLegUniv,
      legendNoLegMega: bestLegUnivNoLegMega,
      legendNoFarmedMega: bestLegUnivNoFarmedMega,
      legendNoExtraMega: bestLegUnivNoExtraMega,
      nonLegend: bestNonLegUniv
    },
    specSummary,
    specSummaryNoLegMega,
    specSummaryNoFarmedMega,
    specSummaryNoExtraMega,
    types: typeGuides,
    candyShop
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
