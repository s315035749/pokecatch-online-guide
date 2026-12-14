import fs from 'node:fs';
import path from 'node:path';
import { loadCandyFactoryUsage } from './candy-factory-usage.mjs';

export function shortFormName(name) {
  return (name || '')
    .replace(/^酋雷姆[（(](焰白酋雷姆|暗黑酋雷姆)[）)]$/, '$1')
    .replace(/（([^（）]+)）（\1）/g, '（$1）');
}

/**
 * 聚合全部四大终局实测玩法数据（完全剔除开荒裸面板与挂机带练噪音）：
 * 1. 神兽挑战 265 场精英（legend-challenges.json）— 精确拆分 s(闪光) / t(口味与颗数) / r(升阶与阶数)
 * 2. 宝可方块首领 16 战（bloc-boss.json）— 统计后期顶配出场次数
 * 3. 地下通道 500 层新版 5 组队列（underground-full.json）— 含 withLegend / legend / nonLegend / push*
 * 4. 糖果工厂双目标动态频次（candy-factory.json）— 低保 3 队 + 18 属性冲层
 */
export function loadEndgameStats(dataDir) {
  const readJson = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));

  const meta = readJson('meta.json');
  const pokedex = readJson('pokedex-full.json');
  const pokemonIndex = readJson('pokemon-index.json');
  const challenges = readJson('legend-challenges.json');
  const blocBoss = readJson('bloc-boss.json');
  const underground = readJson('underground-full.json');
  const candyMap = loadCandyFactoryUsage(dataDir);

  const dexById = new Map((pokedex.list || []).map((p) => [p.id, p]));
  const statsById = new Map();

  function getEntry(id) {
    let e = statsById.get(id);
    if (!e) {
      const p = dexById.get(id);
      if (!p) return null;
      const idxEntry = pokemonIndex[String(id)] || pokemonIndex[String(p.num)] || {};
      const baseEntry = dexById.get(p.num);
      const cf = candyMap.get(id);

      e = {
        id,
        num: p.num,
        nameZh: shortFormName(p.nameZh),
        types: p.types || [],
        typesZh: p.typesZh || [],
        isLegend: Boolean(
          idxEntry.legendary ||
            idxEntry.mythical ||
            p.cat === 'legendary' ||
            p.cat === 'mythical' ||
            baseEntry?.cat === 'legendary' ||
            baseEntry?.cat === 'mythical'
        ),
        tasteRec: p.tasteRec || null,
        // 精英挑战 265 场实测
        eliteShinyTop1: 0,
        eliteShinyTop3: 0,
        eliteShinyHigh: 0,
        eliteTastedTop1: 0,
        eliteTastedTop3: 0,
        eliteHighBlocs: 0,
        eliteTotalBlocs: 0,
        eliteRankTop1: 0,
        eliteRankTop3: 0,
        eliteHighRank: 0,
        eliteMaxRank: 0,
        eliteRankList: [],
        // 宝可方块首领 16 战
        blocLegHits: 0,
        blocNonLegHits: 0,
        inBlocUniversal: false,
        // 地下通道 500 层新版 5 队列
        ugThemes: new Set(),
        ugWithLegTeams: 0,
        ugLegTeams: 0,
        ugNonLegTeams: 0,
        ugPushTeams: 0,
        // 糖果工厂动态频次
        candyBaseHits: cf?.baseHits || 0,
        candyHighTypes: cf?.highTypeCount || 0,
        candyHighHits: cf?.highTotalHits || 0,
        candyHighNonLegHits: cf?.highNonLegHits || 0,
        inCandyFactory: Boolean(cf?.isCore),
        candyLabel: cf?.sceneLabel || null
      };
      statsById.set(id, e);
    }
    return e;
  }

  // 1. 聚合 265 场精英神兽挑战
  for (const b of challenges.bosses || []) {
    if (!b.elites) continue;
    for (const [eStr, bk] of Object.entries(b.elites)) {
      const eliteLv = Number(eStr);
      const seen1 = new Set();
      const seen3 = new Set();
      for (let ti = 0; ti < Math.min(3, (bk.top10 || []).length); ti++) {
        const t = bk.top10[ti];
        for (let i = 0; i < (t.ids || []).length; i++) {
          const id = t.ids[i];
          const ent = getEntry(id);
          if (!ent) continue;
          const mb = t.monBuilds?.[i] || {};

          if (mb.s) {
            if (!seen3.has(`${id}:s`)) {
              seen3.add(`${id}:s`);
              ent.eliteShinyTop3++;
              if (eliteLv >= 4) ent.eliteShinyHigh++;
            }
            if (ti === 0 && !seen1.has(`${id}:s`)) {
              seen1.add(`${id}:s`);
              ent.eliteShinyTop1++;
            }
          }

          if (mb.t > 0) {
            const blocs = Math.max(0, mb.t - 1);
            if (!seen3.has(`${id}:t`)) {
              seen3.add(`${id}:t`);
              ent.eliteTastedTop3++;
              ent.eliteTotalBlocs += blocs;
              if (blocs >= 6 || eliteLv >= 4) ent.eliteHighBlocs++;
            }
            if (ti === 0 && !seen1.has(`${id}:t`)) {
              seen1.add(`${id}:t`);
              ent.eliteTastedTop1++;
            }
          }

          if (mb.r > 0) {
            if (!seen3.has(`${id}:r`)) {
              seen3.add(`${id}:r`);
              ent.eliteRankTop3++;
              ent.eliteRankList.push(mb.r);
              ent.eliteMaxRank = Math.max(ent.eliteMaxRank, mb.r);
              if (mb.r >= 3) ent.eliteHighRank++;
            }
            if (ti === 0 && !seen1.has(`${id}:r`)) {
              seen1.add(`${id}:r`);
              ent.eliteRankTop1++;
              ent.eliteMaxRank = Math.max(ent.eliteMaxRank, mb.r);
            }
          }
        }
      }
    }
  }

  // 2. 聚合 16 只宝可方块首领
  for (const b of blocBoss.bosses || []) {
    for (const id of b.plans.r5.ids) {
      const ent = getEntry(id);
      if (ent) ent.blocLegHits++;
    }
  }

  // 3. 聚合地下通道 500 层全部 5 组队列与单卡池
  for (const th of underground.themes || []) {
    const themeLabel = th.shortZh || th.key;
    const touched = new Set();

    for (const m of [...(th.legPool || []), ...(th.nonLegPool || [])]) {
      touched.add(m.id);
    }
    for (const tm of (th.withLegendTeams || []).slice(0, 2)) {
      for (const id of tm.ids || []) {
        const ent = getEntry(id);
        if (ent) {
          ent.ugWithLegTeams++;
          touched.add(id);
        }
      }
    }
    for (const tm of (th.legendTeams || []).slice(0, 2)) {
      for (const id of tm.ids || []) {
        const ent = getEntry(id);
        if (ent) {
          ent.ugLegTeams++;
          touched.add(id);
        }
      }
    }
    for (const tm of (th.nonLegendTeams || []).slice(0, 2)) {
      for (const id of tm.ids || []) {
        const ent = getEntry(id);
        if (ent) {
          ent.ugNonLegTeams++;
          touched.add(id);
        }
      }
    }
    for (const tm of [...(th.pushWithLegendTeams || []), ...(th.pushNonLegendTeams || [])]) {
      for (const id of tm.ids || []) {
        const ent = getEntry(id);
        if (ent) {
          ent.ugPushTeams++;
          touched.add(id);
        }
      }
    }

    for (const id of touched) {
      const ent = getEntry(id);
      if (ent) ent.ugThemes.add(themeLabel);
    }
  }

  // 4. 确保糖果工厂出场宝可梦均入库
  for (const id of candyMap.keys()) getEntry(id);

  return { meta, dexById, statsById };
}
