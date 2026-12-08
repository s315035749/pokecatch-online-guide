/**
 * 「异色推荐（Shiny Priority）」跨四大终局实测评分生成器
 * 基于原版引擎 v0.6.01（Build c8699192f6）的培育屋与异色机制：
 * - 异色全属性 +10%、培育屋糖果产出 ×10；
 * - 精英神兽挑战中传说/幻兽锁非闪，仅非传说可带闪参战（全 265 场共 900 个 Top1 席位需闪）；
 * - 按培育屋可孵蛋（1/8，含任务完成后开放孵蛋的花岩怪/洛托姆）、化石复活后孵蛋、禁产蛋定点/野生三类标注获取路径。
 *
 * 输出：site/docs/.vitepress/data/shiny-priority.json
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

const cfg = g.CONFIG;
const pensionCfg = cfg.PENSION;
const questEggSet = new Set(pensionCfg.QUEST_EGG || []);
const noEggSet = new Set((pensionCfg.NO_EGG || []).filter((id) => !questEggSet.has(id)));
const fossilBaseIds = new Set(
  Object.values(cfg.UNDERGROUND?.LOOT?.FOSSILS || {})
    .flat()
    .map(([id]) => id)
);

const { meta, dexById, statsById } = loadEndgameStats(DATA_DIR);

function resolveRoot(id) {
  let cur = dexById.get(id);
  const guard = new Set();
  while (cur?.evoFrom?.id && dexById.has(cur.evoFrom.id) && !guard.has(cur.id)) {
    guard.add(cur.id);
    cur = dexById.get(cur.evoFrom.id);
  }
  return cur;
}

const candidates = [];
for (const e of statsById.values()) {
  if (e.isLegend) continue;

  const blocHits = Math.max(e.blocLegHits, e.blocNonLegHits);
  const ugTeamHits = e.ugNonLegTeams + e.ugWithLegTeams + e.ugPushTeams * 1.5;
  const rawScore =
    e.eliteShinyTop1 * 2.8 +
    e.eliteShinyTop3 * 1.1 +
    blocHits * 3.5 +
    e.ugThemes.size * 3.5 +
    ugTeamHits * 2.2 +
    e.candyBaseHits * 3.0 +
    e.candyHighTypes * 0.9 +
    e.candyHighNonLegHits * 0.6;

  if (rawScore <= 10) continue;

  const root = resolveRoot(e.id);
  const rootId = root?.id ?? e.id;
  const isQuestEgg = questEggSet.has(e.id) || questEggSet.has(rootId);
  const isNoEgg = !isQuestEgg && (noEggSet.has(e.id) || noEggSet.has(rootId));
  const isFossil = !isNoEgg && fossilBaseIds.has(rootId);

  let breedKind = 'breed';
  let breedLabel = isQuestEgg ? '任务后 1/8 孵蛋' : '培育屋 1/8 孵蛋';
  let obtainTip = isQuestEgg
    ? '完成对应任务后放入培育屋，配异色亲代与靛莓果 1/8 刷闪'
    : `抓捕${root && root.id !== e.id ? `初阶「${root.nameZh}」` : '本体'}放入培育屋，配异色亲代与靛莓果出闪`;
  if (isNoEgg) {
    breedKind = 'no-egg';
    breedLabel = '禁产蛋 · 定点/野生刷闪';
    const firstHab = dexById.get(e.id)?.habitats?.[1] || dexById.get(e.id)?.habitats?.[0] || '';
    const cleanedHab = firstHab.replace(/完成花岩怪任务后/g, '').trim();
    obtainTip = cleanedHab
      ? `禁产蛋名单：前往 ${cleanedHab} 刷闪`
      : '培育屋禁产蛋名单，需通过野生或定点遇敌刷闪';
  } else if (isFossil) {
    breedKind = 'fossil';
    breedLabel = '化石复活后 1/8 孵蛋';
    obtainTip = `先通过主线或地下挖掘复活「${root.nameZh}」，再放进培育屋 1/8 刷闪`;
  }

  // 依据实测数据标注推荐搭配练度
  const needRank = e.eliteRankTop1 >= 15 ? 'Rank 2~5' : e.eliteRankTop1 >= 4 ? 'Rank 1~3' : '';
  const needTaste = e.eliteTastedTop1 >= 5 || blocHits >= 2 || e.candyBaseHits >= 1;
  const buildParts = ['异色（+10%）'];
  if (needTaste) buildParts.push('满口味（+20%）');
  if (needRank) buildParts.push(needRank);
  const targetBuild = buildParts.join(' + ');

  const scenes = [];
  if (e.eliteShinyTop1 > 0) {
    scenes.push(`精英 Top1 需闪 ${e.eliteShinyTop1} 场`);
  } else if (e.eliteShinyTop3 > 0) {
    scenes.push(`精英 Top3 需闪 ${e.eliteShinyTop3} 场`);
  }
  if (blocHits > 0) {
    scenes.push(`方块首领 ${blocHits}/16 场${e.inBlocUniversal ? '（通用主力）' : ''}`);
  }
  if (e.ugThemes.size > 0) {
    scenes.push(`地下通道 ${e.ugThemes.size}/6 主题`);
  }
  if (e.candyLabel) {
    scenes.push(e.candyLabel);
  }

  candidates.push({
    e,
    rawScore,
    breedKind,
    breedLabel,
    obtainTip,
    targetBuild,
    scenes,
    blocHits
  });
}

candidates.sort((a, b) => b.rawScore - a.rawScore || b.e.eliteShinyTop1 - a.e.eliteShinyTop1);
const picked = candidates.slice(0, 28);
const maxRaw = picked[0]?.rawScore || 1;

const list = picked.map(({ e, rawScore, breedKind, breedLabel, obtainTip, targetBuild, scenes, blocHits }, idx) => {
  const score = Math.round((rawScore / maxRaw) * 100);
  let tier = 'B';
  if (idx < 5 || score >= 60) tier = 'S';
  else if (idx < 14 || score >= 40) tier = 'A';

  return {
    rank: idx + 1,
    tier,
    score,
    id: e.id,
    nameZh: e.nameZh,
    types: e.types,
    typesZh: e.typesZh,
    breedKind,
    breedLabel,
    obtainTip,
    targetBuild,
    scenes,
    metrics: {
      eliteShinyTop1: e.eliteShinyTop1,
      eliteShinyTop3: e.eliteShinyTop3,
      blocHits,
      ugThemes: e.ugThemes.size,
      candyFactory: e.inCandyFactory
    }
  };
});

const pensionMechanics = {
  unlock: '击败华蓝道馆（小霞，蓝色徽章）后解锁',
  wildShinyRate: `1 / ${Math.round(1 / cfg.SHINY_RATE)}（${(cfg.SHINY_RATE * 100).toFixed(3)}%）`,
  eggBaseShinyRate: `1 / ${Math.round(1 / pensionCfg.SHINY_RATE)}（${(pensionCfg.SHINY_RATE * 100).toFixed(3)}%，野生 4 倍）`,
  eggShinyParentRate: `1 / ${Math.round(1 / pensionCfg.SHINY_PARENT_RATE)}（${(pensionCfg.SHINY_PARENT_RATE * 100).toFixed(2)}%，亲代含异色）`,
  eggShinyParentWithBerry: `1 / ${Math.round(1 / (pensionCfg.SHINY_PARENT_RATE * pensionCfg.SHINY_BERRY_MULT))}（${(pensionCfg.SHINY_PARENT_RATE * pensionCfg.SHINY_BERRY_MULT * 100).toFixed(1)}%，异色亲代 + 百变怪喂靛莓果 ×${pensionCfg.SHINY_BERRY_MULT}）`,
  eggTimeHours: pensionCfg.EGG_MIN / 60,
  hatchTimeHours: pensionCfg.HATCH_MIN / 60,
  candyIntervalMin: pensionCfg.CANDY_MIN,
  candyMult: pensionCfg.SHINY_CANDY_MULT,
  belueBerrySource: `对战塔 75 层以上商店 250 BP 兑换，百变怪最多存 ${pensionCfg.SHINY_BERRY_MAX} 颗（每颗作用于下 1 颗蛋）`,
  noEggNames: (pensionCfg.NO_EGG || [])
    .filter((id) => id < 1000 && !questEggSet.has(id))
    .map((id) => dexById.get(id)?.nameZh || `#${id}`)
};

const out = {
  generatedAt: new Date().toISOString(),
  gameVersion: meta.gameVersion,
  build: meta.build,
  pensionMechanics,
  items: list
};

const outPath = path.join(DATA_DIR, 'shiny-priority.json');
fs.writeFileSync(outPath, JSON.stringify(out), 'utf8');
const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
console.log(`✓ 已生成 ${outPath} (${kb} KB) [v${out.gameVersion} / ${out.build}]`);
console.log(
  '  异色 Top 8:',
  list
    .slice(0, 8)
    .map((x) => `${x.nameZh}[${x.tier}·${x.score}]`)
    .join(' / ')
);
