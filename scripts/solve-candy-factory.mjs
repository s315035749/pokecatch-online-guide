/**
 * 18 核并行求解「糖果工厂（CandyRun）」双目标全攻略数据：
 * - 目标一：评测纯常规、3 传说 + 3 常规和高配 6 人队的 50 层通用表现
 * - 目标二（冲击高层 · 特大糖复利爆发）：每日 18 种属性专属 6 人顶配与纯非传说队 + 4 档练度 + 替补池 + 通用冲层对比
 * - 附：引擎层级奖励与商店经验糖果性价比
 * 输出：site/docs/.vitepress/data/candy-factory.json
 */

import fs from 'node:fs';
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

export function canAddMon(g, picked, id) {
  if (!hasUniqueTeamSpecies(g, [...picked, id])) return false;
  const family = g.Game.candyFamily?.(id) ?? id;
  if (picked.some((p) => (g.Game.candyFamily?.(p) ?? p) === family)) return false;
  return !(g.CONFIG.TEAM_APART || []).some(([a, others]) =>
    (id === a && picked.some((p) => others.includes(p))) || (others.includes(id) && picked.includes(a))
  );
}

export function assertCandyTeam(g, ids, label) {
  if (ids.length !== g.CONFIG.CANDY_RUN.TEAM || !ids.every((id, i) =>
    g.Game.DEX[id] && canAddMon(g, ids.slice(0, i), id)
  )) {
    throw new Error(`糖果工厂队伍不合法（${label}）：${ids.join(', ')}`);
  }
}

export function isCandyLegend(g, id) {
  const d = g.Game.DEX[id];
  return Boolean(g.Game.isLegend?.(id) ?? (d?.legendary || d?.mythical));
}

export async function runCandyOnce(eng, req, seed, captureTrace = false) {
  const candy = eng.g.CandyRun;
  try {
    const result = await eng.runOnce({ ...req, mode: 'candy' }, seed, captureTrace);
    return { ...result, got: (candy.run() ?? candy.last()).got };
  } finally {
    // 达到模拟上限时引擎会保留进行中的挑战。结算后才会清空成员缓存。
    candy.finish();
  }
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

function runWorkerBatch(tasks, onProgress) {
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
  const megas = rankedIds(new Map([...legAgg, ...nonLegAgg])).filter(isMega);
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

  const candidates = [
    { key: 'nonLegHoenn', group: 'nonLegend', ids: hoennCore },
    { key: 'nonLegBalanced', group: 'nonLegend', ids: [289, 376, 248, 130, 306, 373] },
    { key: 'nonLegAuto', group: 'nonLegend', ids: fillTeam([...regulars, ...hoennCore]) },
    { key: 'mixedBalanced', group: 'mixed', ids: [289, 483, 382, 150, 376, 445] },
    { key: 'mixedHoenn', group: 'mixed', ids: [289, 382, 383, 150, 376, 130] },
    { key: 'legBalancedA', group: 'legend', ids: legendCore },
    { key: 'legKyuremW', group: 'legend', ids: [64602, 150, 384, 382, 383, 644] },
    { key: 'legAuto', group: 'legend', ids: fillTeam([...legends, ...legendCore]) },
    ...[...new Set([73841, ...megas.slice(0, 2)])].map((id) => ({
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
      legend: megaCount === 1 || legendaryCount === ids.length
    };
    if (!fitsGroup[group]) throw new Error(`糖果工厂候选队伍不符合 ${group} 档：${key}`);
    const lineup = `${group}:${ids.join(',')}`;
    if (seen.has(lineup)) return false;
    seen.add(lineup);
    return true;
  });
}

async function main() {
  const t0 = Date.now();
  const siteMeta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
  const { eng, g, getTaste } = await createCandyContext();

  const types = [...g.CandyRun.TYPES];
  const typeZhMap = Object.fromEntries(Object.entries(siteMeta.types || {}).map(([k, v]) => [k, v.zh]));
  const rules = g.CONFIG.CANDY_RUN;
  const baselineFloor = rules.SB_AT + (Math.ceil(rules.SB_DAY / rules.SB_N) - 1) * rules.SB_EVERY;

  // ===== 阶段一：18 核并行求解全部 18 种属性专属冲层配队（支持 --universal-only 复用已有 18 属性结果） =====
  const universalOnly = process.argv.includes('--universal-only') && fs.existsSync(OUT_PATH);
  let rawTypeResults;
  let typeResultsVersion = siteMeta.gameVersion;
  if (universalOnly) {
    const prev = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
    rawTypeResults = prev.types || [];
    typeResultsVersion = prev.typeResultsVersion ?? prev.gameVersion;
    console.log(`阶段 1/2：复用已有 ${rawTypeResults.length} 种属性冲层结果（--universal-only）`);
  } else {
    console.log(`阶段 1/2：启动 ${types.length} 核并行求解 18 种每日属性冲层配队...`);
    rawTypeResults = await runWorkerBatch(
      types.map((typeKey) => ({ kind: 'solve-type', typeKey })),
      (r) => {
        console.log(
          `  ✓ ${r.typeZh.padEnd(3)} | 顶配 R0:${r.legendTeam.tiers.r0.avg} / R2:${r.legendTeam.tiers.r2.avg} / R5:${r.legendTeam.tiers.r5.avg}层 | 非传说 R0:${r.nonLegendTeam.tiers.r0.avg} / R2:${r.nonLegendTeam.tiers.r2.avg} / R5:${r.nonLegendTeam.tiers.r5.avg}层 (${((Date.now() - t0) / 1000).toFixed(1)}s)`
        );
      }
    );
  }

  const candidateUnivTeams = buildUniversalCandidates(g, rawTypeResults);

  // ===== 阶段二：18 核并行评测通用队在全 18 属性 × 4 档练度下的真实表现 =====
  console.log(`\n阶段 2/2：18 核并行验证 ${candidateUnivTeams.length} 支通用候选队在全 18 属性 × 4 档练度的表现...`);
  const univByType = await runWorkerBatch(
    types.map((typeKey) => ({
      kind: 'eval-universal-type',
      typeKey,
      teams: candidateUnivTeams,
      tierKeys: ['r0', 't20', 'r2', 'r5']
    }))
  );

  // 聚合每支通用候选队在 18 属性上的全局指标
  const summarizeUniversal = (cand) => {
    const tiers = {};
    for (const tk of ['r0', 't20', 'r2', 'r5']) {
      const perType = [];
      let sumAvg = 0;
      let sumBig = 0;
      let sumXp = 0;
      let sumSell = 0;
      let passTypes = 0;
      let fullPassTypes = 0;

      for (const row of univByType) {
        const st = row.results[cand.key][tk];
        perType.push({
          type: row.type,
          typeZh: typeZhMap[row.type] || row.type,
          color: siteMeta.types?.[row.type]?.color || '#7c8696',
          avg: st.avg,
          min: st.min,
          max: st.max,
          pass50Rate: st.pass50Rate,
          xl: st.xl,
          big: st.big,
          totalXp: st.totalXp,
          sellGold: st.sellGold
        });
        sumAvg += st.avg;
        sumBig += st.big;
        sumXp += st.totalXp;
        sumSell += st.sellGold;
        if (st.avg >= baselineFloor) passTypes++;
        if (st.pass50Rate === 100) fullPassTypes++;
      }

      const sortedByAvg = [...perType].sort((a, b) => a.avg - b.avg);
      const worst = sortedByAvg[0];
      const best = sortedByAvg[sortedByAvg.length - 1];
      const overallPass50Rate = Math.round(
        perType.reduce((a, x) => a + x.pass50Rate, 0) / perType.length
      );

      tiers[tk] = {
        avgFloor: +(sumAvg / perType.length).toFixed(1),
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
  };

  const summarizedAll = candidateUnivTeams.map(summarizeUniversal);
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

  const bestNonLegUniv = pickBestGroup(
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
  const bestLegUniv = pickBestGroup(
    'legend',
    (x) =>
      x.tiers.r0.fullPass50Types * 300 +
      x.tiers.r0.pass50Types * 120 +
      x.tiers.r0.worstFloor * 12 +
      x.tiers.t20.fullPass50Types * 150 +
      x.tiers.r5.avgFloor * 6 +
      x.tiers.r2.avgFloor * 4
  );

  // 构建「目标一：50 层低保通吃队」列表（3 档门槛）
  const baselineTeams = [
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
    {
      id: 'legend',
      tierTag: '推荐懒人稳保',
      title: '高配通用 6 人队（免每日换队）',
      featured: true,
      recommendedTier: bestLegUniv.tiers.r0.fullPass50Types === 18 ? 'r0' : 't20',
      note:
        bestLegUniv.tiers.r0.fullPass50Types === 18
          ? '0 闪、0 口味、0 升阶裸面板即可全 18 属性 100% 稳过 50 层拿满 25 颗神奇糖，高练度亦可用于懒人冲层。'
          : `裸 R0 全 18 属性均 ${bestLegUniv.tiers.r0.avgFloor} 层（${bestLegUniv.tiers.r0.fullPass50Types}/18 属性 100% 稳过，最弱${bestLegUniv.tiers.r0.worstTypeZh} ${bestLegUniv.tiers.r0.worstFloor} 层），单味 +20% 达 ${bestLegUniv.tiers.t20.fullPass50Types}/18 满额稳保。`,
      ...bestLegUniv
    }
  ];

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
  const specSummary = {};
  for (const tk of ['r0', 't20', 'r2', 'r5']) {
    const legFloors = typeGuides.map((t) => t.legendTeam.tiers[tk].avg);
    const nonLegFloors = typeGuides.map((t) => t.nonLegendTeam.tiers[tk].avg);
    const legBigs = typeGuides.map((t) => t.legendTeam.tiers[tk].big);
    const nonLegBigs = typeGuides.map((t) => t.nonLegendTeam.tiers[tk].big);
    specSummary[tk] = {
      specLegAvgFloor: avgOf(legFloors),
      univLegAvgFloor: bestLegUniv.tiers[tk].avgFloor,
      legFloorGain: +(avgOf(legFloors) - bestLegUniv.tiers[tk].avgFloor).toFixed(1),
      specLegAvgBig: Math.round(legBigs.reduce((a, b) => a + b, 0) / legBigs.length),
      univLegAvgBig: bestLegUniv.tiers[tk].avgBig,
      specNonLegAvgFloor: avgOf(nonLegFloors),
      univNonLegAvgFloor: bestNonLegUniv.tiers[tk].avgFloor,
      nonLegFloorGain: +(avgOf(nonLegFloors) - bestNonLegUniv.tiers[tk].avgFloor).toFixed(1),
      specNonLegAvgBig: Math.round(nonLegBigs.reduce((a, b) => a + b, 0) / nonLegBigs.length),
      univNonLegAvgBig: bestNonLegUniv.tiers[tk].avgBig
    };
  }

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
    universalHigh: {
      legend: bestLegUniv,
      nonLegend: bestNonLegUniv
    },
    specSummary,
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
