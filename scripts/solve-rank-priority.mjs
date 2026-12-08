/**
 * 「进阶优先（Rank Priority）」跨四大终局定量评分生成器
 * 基于原版引擎 v0.6.01（Build c8699192f6）的真实宝石稀有度与合成机制：
 * - 普通(0) / 罕见(1) / 稀有(2) / 传说(3) 四档宝石按「属性:稀有度」严格隔离；
 * - 合成规则为 3 合 1，封顶在稀有（GEM_FUSE_TOP = 2），永远无法合出传说宝石；
 * - 双属性宝可梦升阶可混合消耗自身两种属性的同稀有度宝石（如 Rank II 可用 1+1 混付）。
 *
 * 聚合全部四大终局实测数据（剔除开荒/挂机噪音与通用队重复加分）：
 * 1. 神兽挑战 265 场精英 Top 1 / Top 3（真实 Rank >= 1 出场频次与所需阶数）；
 * 2. 宝可方块首领 16 首领顶配/非传说 10 人队；
 * 3. 地下通道 500 层新版 5 组队列（withLegend / legend / nonLegend / push*）；
 * 4. 糖果工厂低保 3 队与 18 属性冲层队（candy-factory.json）。
 *
 * 输出：site/docs/.vitepress/data/rank-priority.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { loadEndgameStats } from './endgame-usage.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../docs/.vitepress/data');

const eng = await createEngine({ autoUpdate: false });
const g = eng.g;
g.Game.load();
const ugCfg = g.CONFIG.UNDERGROUND;

const { meta, statsById } = loadEndgameStats(DATA_DIR);
const typeMap = meta.types || {};

function totalGemsForRank(r) {
  return (r * (r + 1)) / 2;
}

function calcTargetPlan(e, scoreNorm, tier, ugTeamHits) {
  const sortedR = [...e.eliteRankList].sort((a, b) => a - b);
  const p75 = sortedR.length ? sortedR[Math.min(sortedR.length - 1, Math.floor(sortedR.length * 0.75))] : 0;
  const maxR = e.eliteMaxRank || 0;

  let startRank = 1;
  let endRank = 2;

  if (tier === 'S' || scoreNorm >= 65 || e.eliteRankTop1 >= 14) {
    startRank = 2;
    endRank = 5;
  } else if (tier === 'A' || scoreNorm >= 40 || e.eliteRankTop1 >= 6 || ugTeamHits >= 3) {
    startRank = 2;
    endRank = Math.max(3, Math.min(5, p75 || 4));
  } else if (e.eliteRankTop1 >= 3 || e.eliteRankTop3 >= 5 || e.blocLegHits + e.blocNonLegHits >= 3) {
    startRank = 1;
    endRank = Math.max(2, Math.min(4, p75 || 3));
  } else {
    startRank = 1;
    endRank = Math.max(2, Math.min(3, Math.min(maxR || 2, 3)));
  }

  const label =
    startRank === endRank
      ? `升至 R${endRank}（共 ${totalGemsForRank(endRank)} 颗）`
      : `起步 R${startRank}（${totalGemsForRank(startRank)} 颗）→ 终局 R${endRank}（共 ${totalGemsForRank(endRank)} 颗）`;

  return {
    startRank,
    endRank,
    startGems: totalGemsForRank(startRank),
    endGems: totalGemsForRank(endRank),
    label
  };
}

function buildPool(gemTier, limit, tierCutoffs) {
  const candidates = [];
  for (const e of statsById.values()) {
    if (!g.Game.DEX[e.id]) continue;
    const rawTier = Math.max(0, Math.min(3, g.Game.tierIndex(e.id)));
    if (rawTier !== gemTier) continue;

    const blocHits = gemTier === 3 ? e.blocLegHits : Math.max(e.blocLegHits, e.blocNonLegHits);
    const ugThemeCount = e.ugThemes.size;
    const ugTeamHits = (gemTier === 3 ? e.ugLegTeams + e.ugWithLegTeams : e.ugNonLegTeams + e.ugWithLegTeams) + e.ugPushTeams * 1.5;
    const candyScore = e.candyBaseHits * 2.2 + e.candyHighTypes * 0.65 + e.candyHighHits * 0.25;

    const rawScore =
      e.eliteRankTop1 * 2.8 +
      e.eliteRankTop3 * 1.2 +
      e.eliteHighRank * 0.6 +
      blocHits * 3.8 +
      ugThemeCount * 3.8 +
      ugTeamHits * 2.4 +
      candyScore;

    if (rawScore <= 5) continue;

    const gemTypes = [...new Set(g.Game.DEX[e.id].types || e.types || [])];
    const shardPrice = ugCfg.GEM_PRICE[gemTier] ?? 0;

    candidates.push({ e, blocHits, ugThemeCount, ugTeamHits, gemTypes, shardPrice, rawScore });
  }

  candidates.sort((a, b) => b.rawScore - a.rawScore || b.e.eliteRankTop1 - a.e.eliteRankTop1);
  const picked = candidates.slice(0, limit);
  const maxRaw = picked[0]?.rawScore || 1;

  // 计算本池 Top 榜单各属性宝石的拥挤度
  const typeDemand = {};
  for (let i = 0; i < picked.length; i++) {
    const { gemTypes } = picked[i];
    const weight = i < 8 ? 2 : 1;
    const soloBonus = gemTypes.length === 1 ? 1.5 : 1;
    for (const t of gemTypes) {
      typeDemand[t] = (typeDemand[t] || 0) + weight * soloBonus;
    }
  }

  const typeCounts = {};
  for (const { gemTypes } of picked) {
    for (const t of gemTypes) typeCounts[t] = (typeCounts[t] || 0) + 1;
  }

  const items = picked.map(({ e, blocHits, ugThemeCount, ugTeamHits, gemTypes, shardPrice, rawScore }, idx) => {
    const score = Math.round((rawScore / maxRaw) * 100);
    let tier = 'B';
    if (idx < tierCutoffs.sMax && score >= tierCutoffs.sMinScore) tier = 'S';
    else if (idx < tierCutoffs.aMax && score >= tierCutoffs.aMinScore) tier = 'A';

    const plan = calcTargetPlan(e, score, tier, ugTeamHits);

    let bestGemType = gemTypes[0];
    let gemSaveTip = '';
    if (gemTypes.length >= 2) {
      const sortedTypes = [...gemTypes].sort((a, b) => (typeDemand[a] || 0) - (typeDemand[b] || 0));
      const lowT = sortedTypes[0];
      const highT = sortedTypes[sortedTypes.length - 1];
      bestGemType = lowT;
      if ((typeDemand[highT] || 0) - (typeDemand[lowT] || 0) >= 3) {
        gemSaveTip = `优先消耗${typeMap[lowT]?.zh || lowT}宝石，避开紧缺的${typeMap[highT]?.zh || highT}宝石`;
      } else {
        gemSaveTip = '两属性均可用，按背包库存灵活消耗';
      }
    }

    const scenes = [];
    if (e.eliteRankTop1 > 0) {
      scenes.push(`精英 Top1 升阶 ${e.eliteRankTop1} 场（最高 R${e.eliteMaxRank}）`);
    } else if (e.eliteRankTop3 > 0) {
      scenes.push(`精英 Top3 升阶 ${e.eliteRankTop3} 场（最高 R${e.eliteMaxRank}）`);
    }
    if (blocHits > 0) {
      scenes.push(`方块首领 ${blocHits}/16 场${e.inBlocUniversal ? '（通用主力）' : ''}`);
    }
    if (ugThemeCount > 0) {
      scenes.push(`地下通道 ${ugThemeCount}/6 主题`);
    }
    if (e.candyLabel) {
      scenes.push(e.candyLabel);
    }

    return {
      rank: idx + 1,
      tier,
      score,
      id: e.id,
      nameZh: e.nameZh,
      types: gemTypes,
      typesZh: gemTypes.map((t) => typeMap[t]?.zh || t),
      gemTier,
      shardPrice,
      bestGemType,
      gemSaveTip,
      plan,
      scenes,
      metrics: {
        eliteTop1R: e.eliteRankTop1,
        eliteTop3R: e.eliteRankTop3,
        eliteMaxR: e.eliteMaxRank,
        blocHits,
        inBlocUniversal: e.inBlocUniversal,
        ugThemes: ugThemeCount,
        ugTopTeams: Math.round(ugTeamHits),
        candyFactory: e.inCandyFactory,
        candyBaseHits: e.candyBaseHits,
        candyHighHits: e.candyHighHits
      }
    };
  });

  const crowdedTypes = Object.entries(typeDemand)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => ({ key: t, zh: typeMap[t]?.zh || t, count: typeCounts[t] || 0 }));

  const availableTypes = Object.entries(typeCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([t, count]) => ({ key: t, zh: typeMap[t]?.zh || t, count }));

  return { items, crowdedTypes, availableTypes };
}

// 三大独立宝石池（按实际分数断层划档）
const legendPool = buildPool(3, 20, { sMax: 6, sMinScore: 58, aMax: 12, aMinScore: 35 });
const rarePool = buildPool(2, 24, { sMax: 7, sMinScore: 48, aMax: 15, aMinScore: 40 });
const uncommonPool = buildPool(1, 16, { sMax: 3, sMinScore: 50, aMax: 7, aMinScore: 12 });

const rankTable = Array.from({ length: ugCfg.RANK_MAX }, (_, idx) => {
  const r = idx + 1;
  const stepGems = r;
  const totalGems = totalGemsForRank(r);
  const statMult = +(ugCfg.RANK_STAT ** r).toFixed(2);
  const statPct = `+${((ugCfg.RANK_STAT ** r - 1) * 100).toFixed(1)}%`;
  const xpMult = +(ugCfg.RANK_XP ** r).toFixed(2);
  return {
    rank: r,
    label: `Rank ${r}`,
    stepGems,
    totalGems,
    statMult: `×${statMult.toFixed(2)}`,
    statPct,
    xpMult: `×${xpMult.toFixed(2)}`,
    shardsLegend: totalGems * ugCfg.GEM_PRICE[3],
    shardsRare: totalGems * ugCfg.GEM_PRICE[2],
    shardsUncommon: totalGems * ugCfg.GEM_PRICE[1]
  };
});

const out = {
  generatedAt: new Date().toISOString(),
  gameVersion: meta.gameVersion,
  build: meta.build,
  mechanics: {
    rankMax: ugCfg.RANK_MAX,
    rankStat: ugCfg.RANK_STAT,
    rankXp: ugCfg.RANK_XP,
    gemFuseCount: ugCfg.GEM_FUSE,
    gemFuseTopTier: ugCfg.GEM_FUSE_TOP,
    gemPrices: ugCfg.GEM_PRICE,
    resetLevel: 5,
    eliteLegendLimit: g.CONFIG.ELITE.LEGENDS,
    commonTierFinalCount: 9
  },
  rankTable,
  pools: {
    legend: {
      key: 'legend',
      gemTier: 3,
      name: '传说宝石池',
      shortName: '传说宝石',
      rarityZh: '传说',
      color: g.CONFIG.TIERS[3].color,
      shardPrice: ugCfg.GEM_PRICE[3],
      sourceSummary: '100 层起传说晶洞 + 精英神兽 I/II/IV 阶必得 + 精英联盟自选 + 1,000 碎片直购',
      isolationNote: '无法由稀有宝石合成，库存独立；多只顶级传说同属龙系，双属性优先吃副属性宝石避开龙系拥挤。',
      ...legendPool
    },
    rare: {
      key: 'rare',
      gemTier: 2,
      name: '稀有宝石池',
      shortName: '稀有宝石',
      rarityZh: '稀有',
      color: g.CONFIG.TIERS[2].color,
      shardPrice: ugCfg.GEM_PRICE[2],
      sourceSummary: '50 层起稀有晶洞 + 3 颗同属性罕见宝石合成 + 340 碎片直购',
      isolationNote: '精英战限带 1 只传说，其余 5 席以稀有池为主；不与传说晶洞抢资源，岩石系最紧缺，双属性优先分流。',
      ...rarePool
    },
    uncommon: {
      key: 'uncommon',
      gemTier: 1,
      name: '罕见宝石池',
      shortName: '罕见宝石',
      rarityZh: '罕见',
      color: g.CONFIG.TIERS[1].color,
      shardPrice: ugCfg.GEM_PRICE[1],
      sourceSummary: '全层数罕见晶洞 + 3 颗普通宝石合成 + 170 碎片直购',
      isolationNote: '普通宝石直接 3 合 1 转入本池；先拉满骑士蜗牛等本池核心，多余属性再 3 合 1 合成稀有宝石。',
      ...uncommonPool
    }
  }
};

const outPath = path.join(DATA_DIR, 'rank-priority.json');
fs.writeFileSync(outPath, JSON.stringify(out), 'utf8');
const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
console.log(`✓ 已生成 ${outPath} (${kb} KB) [v${out.gameVersion} / ${out.build}]`);
for (const pk of ['legend', 'rare', 'uncommon']) {
  const p = out.pools[pk];
  console.log(
    `  ${p.name} (${p.items.length}只, 紧缺: ${p.crowdedTypes.map((x) => x.zh).join('/')}):`,
    p.items
      .slice(0, 6)
      .map((x) => `${x.nameZh}[${x.tier}·${x.score}·R${x.plan.startRank}->R${x.plan.endRank}]`)
      .join(' | ')
  );
}
