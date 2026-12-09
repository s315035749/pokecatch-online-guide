/**
 * 从本地离线引擎 (cache/app.js) 自动生成网站「超级进化」资料页数据源
 * 输出：site/docs/.vitepress/data/mega-guide.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(SITE_ROOT, '..');
const DATA_ROOT = path.join(REPO_ROOT, 'data');
const OUT_PATH = path.join(SITE_ROOT, 'docs', '.vitepress', 'data', 'mega-guide.json');
const POKEDEX_PATH = path.join(SITE_ROOT, 'docs', '.vitepress', 'data', 'pokedex-full.json');

const REGION_ZH = {
  kanto: '关都',
  johto: '城都',
  hoenn: '丰缘',
  sinnoh: '神奥',
  unova: '合众',
  kalos: '卡洛斯'
};
const REGION_EN = {
  kanto: 'Kanto',
  johto: 'Johto',
  hoenn: 'Hoenn',
  sinnoh: 'Sinnoh',
  unova: 'Unova',
  kalos: 'Kalos'
};

const WEATHER_ZH = {
  day: '白天',
  night: '夜间',
  clear: '晴朗',
  sun: '烈日',
  rain: '下雨',
  storm: '雷暴',
  snow: '下雪',
  blizzard: '暴风雪',
  sand: '沙暴',
  fog: '浓雾',
  breeze: '微风',
  gale: '狂风',
  ash: '火山灰'
};
const WEATHER_EN = {
  day: 'Day',
  night: 'Night',
  clear: 'Clear',
  sun: 'Sun',
  rain: 'Rain',
  storm: 'Storm',
  snow: 'Snow',
  blizzard: 'Blizzard',
  sand: 'Sandstorm',
  fog: 'Fog',
  breeze: 'Breeze',
  gale: 'Gale',
  ash: 'Volcanic Ash'
};

const ZONE_LABELS = {
  'Caverne Azurée': { zh: '华蓝洞窟', en: 'Cerulean Cave' },
  'Île du Sud': { zh: '南方孤岛', en: 'Southern Island' },
  'Grotte Origine': { zh: '觉醒祠堂', en: 'Cave of Origin' },
  'Grotte Miroitante': { zh: '镜穴', en: 'Reflection Cave' },
  'Pilier Céleste': { zh: '天空柱', en: 'Sky Pillar' }
};

const RAID_ICONS = {
  71501: { zh: '超梦进化石 X', en: 'Mewtwonite X' },
  71502: { zh: '超梦进化石 Y', en: 'Mewtwonite Y' },
  73801: { zh: '拉帝亚斯进化石', en: 'Latiasite' },
  73811: { zh: '拉帝欧斯进化石', en: 'Latiosite' },
  73821: { zh: '靛蓝色宝珠', en: 'Blue Orb' },
  73831: { zh: '朱红色宝珠', en: 'Red Orb' },
  73841: { zh: '陨石', en: 'Meteorite' },
  77191: { zh: '蒂安希进化石', en: 'Diancite' }
};

const PLACE_FALLBACK = {
  'Route 1': { zh: '关都 1 号道路', en: 'Kanto Route 1', region: 'kanto' },
  'Route 2': { zh: '关都 2 号道路', en: 'Kanto Route 2', region: 'kanto' },
  'Route 3': { zh: '关都 3 号道路', en: 'Kanto Route 3', region: 'kanto' },
  'Route 9': { zh: '关都 9 号道路', en: 'Kanto Route 9', region: 'kanto' },
  'Route 12-13': { zh: '关都 12–13 号道路', en: 'Kanto Routes 12–13', region: 'kanto' },
  'Forêt de Jade': { zh: '关都常磐森林', en: 'Viridian Forest', region: 'kanto' },
  'Pont Pépite': { zh: '关都金珠桥', en: 'Nugget Bridge', region: 'kanto' },
  'Tour Pokémon': { zh: '关都宝可梦塔', en: 'Pokémon Tower', region: 'kanto' },
  'Parc Naturel': { zh: '城都自然公园', en: 'National Park', region: 'johto' },
  'Parc Safari': { zh: '狩猎地带', en: 'Safari Zone', region: 'johto' },
  'Route 33': { zh: '城都 33 号道路', en: 'Johto Route 33', region: 'johto' },
  'Route 42': { zh: '城都 42 号道路', en: 'Johto Route 42', region: 'johto' },
  'Lac Colère': { zh: '城都愤怒之湖', en: 'Lake of Rage', region: 'johto' },
  "Phare d'Oliville": { zh: '城都浅葱灯塔', en: 'Olivine Lighthouse', region: 'johto' },
  'Route 101': { zh: '丰缘 101 号道路', en: 'Hoenn Route 101', region: 'hoenn' },
  'Route 102-103': { zh: '丰缘 102–103 号道路', en: 'Hoenn Routes 102–103', region: 'hoenn' },
  'Routes 102-103': { zh: '丰缘 102–103 号道路', en: 'Hoenn Routes 102–103', region: 'hoenn' },
  'Route 102–103': { zh: '丰缘 102–103 号道路', en: 'Hoenn Routes 102–103', region: 'hoenn' },
  'Route 104': { zh: '丰缘 104 号道路', en: 'Hoenn Route 104', region: 'hoenn' },
  'Route 110': { zh: '丰缘 110 号道路', en: 'Hoenn Route 110', region: 'hoenn' },
  'Route 112': { zh: '丰缘 112 号道路', en: 'Hoenn Route 112', region: 'hoenn' },
  'Route 114': { zh: '丰缘 114 号道路', en: 'Hoenn Route 114', region: 'hoenn' },
  'Route 119': { zh: '丰缘 119 号道路', en: 'Hoenn Route 119', region: 'hoenn' },
  'Route 120': { zh: '丰缘 120 号道路', en: 'Hoenn Route 120', region: 'hoenn' },
  'Route 124': { zh: '丰缘 124 号道路', en: 'Hoenn Route 124', region: 'hoenn' },
  'Grotte Granite': { zh: '丰缘石之洞窟', en: 'Granite Cave', region: 'hoenn' },
  'Sommet du Mont Mémoria': { zh: '丰缘送神山山顶', en: 'Mt. Pyre Summit', region: 'hoenn' },
  'Square Paisible': { zh: '神奥互动广场', en: 'Amity Square', region: 'sinnoh' },
  'Prés Floraville': { zh: '神奥花苑花田', en: 'Floaroma Meadow', region: 'sinnoh' },
  'Route 209': { zh: '神奥 209 号道路', en: 'Sinnoh Route 209', region: 'sinnoh' },
  'Route 216': { zh: '神奥 216 号道路', en: 'Sinnoh Route 216', region: 'sinnoh' },
  'Route 217': { zh: '神奥 217 号道路', en: 'Sinnoh Route 217', region: 'sinnoh' },
  'Tour Maîtrise': { zh: '卡洛斯精练之塔', en: 'Tower of Mastery', region: 'kalos' }
};

function fmtPct(v) {
  const p = v * 100;
  return Number.isInteger(p) ? `${p}%` : `${Number(p.toFixed(2))}%`;
}

function extractStoneHints(appSrc, zhDict, enDict) {
  const marker = 've={venusaurite:';
  const start = appSrc.indexOf(marker);
  if (start < 0) throw new Error('Cannot locate Mega Stone hints block in cache/app.js');
  const end = appSrc.indexOf('};', start);
  const block = appSrc.slice(start, end + 2);
  const hints = {};
  const re = /(?:"([a-z0-9-]+)"|([a-z0-9_]+)):\(\)=>e\("((?:[^"\\]|\\.)*)"\)/g;
  for (const m of block.matchAll(re)) {
    const key = m[1] || m[2];
    const fr = JSON.parse(`"${m[3]}"`);
    hints[key] = {
      fr,
      zh: zhDict[fr] || fr,
      en: enDict[fr] || fr
    };
  }
  return hints;
}

function extractChapterIntroCutscenes(appSrc) {
  // Screens.adventure.na maps specific mega stone keys to dedicated first-encounter cutscenes
  const idx = appSrc.indexOf('a.Screens.adventure=');
  const set = new Set();
  if (idx >= 0) {
    const slice = appSrc.slice(idx, idx + 40000);
    for (const k of ['slowbronite', 'gyaradosite', 'absolite', 'abomasite']) {
      if (slice.includes(k)) set.add(k);
    }
  }
  return set;
}

export async function buildMegaGuide() {
  const eng = await createEngine({ autoUpdate: false });
  const { g } = eng;
  g.Game.load();

  const metaRaw = JSON.parse(fs.readFileSync(path.join(DATA_ROOT, 'meta.json'), 'utf8'));
  const movesRaw = JSON.parse(fs.readFileSync(path.join(DATA_ROOT, 'raw', 'moves.json'), 'utf8'));
  const pokedexFull = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
  const pdMap = new Map((pokedexFull.list || []).map((p) => [p.id, p]));
  const moveMap = new Map(movesRaw.map((m) => [m.key, m]));

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'cache', 'app.js'), 'utf8');
  const zhDict = g.I18N?.['zh-Hans'] || {};
  const enDict = g.I18N?.en || {};
  const enData = g.I18N_DATA?.en || {};
  const zhData = g.I18N_DATA?.['zh-Hans'] || {};

  const tZh = (fr) => (fr && zhDict[fr]) || fr || '';
  const tEn = (fr) => (fr && enDict[fr]) || fr || '';

  const monNameZh = (id) => pdMap.get(id)?.nameZh || g.Game.DEX[id]?.name || `#${id}`;
  const monNameEn = (id) => pdMap.get(id)?.nameEn || g.Game.DEX[id]?.key || `#${id}`;

  const placeLabel = (raw, isEn) => {
    const idx = String(raw).indexOf(':');
    const reg = idx >= 0 ? raw.slice(0, idx) : null;
    const frName = idx >= 0 ? raw.slice(idx + 1) : raw;
    const hit = PLACE_FALLBACK[frName];
    if (hit) return isEn ? hit.en : hit.zh;
    const base = isEn ? tEn(frName) : tZh(frName);
    if (reg) {
      const rLabel = isEn ? REGION_EN[reg] || reg : REGION_ZH[reg] || reg;
      return isEn ? `${rLabel} ${base}` : `${rLabel}${base}`;
    }
    return base;
  };
  const placeRegion = (raw) => {
    const idx = String(raw).indexOf(':');
    if (idx >= 0) return raw.slice(0, idx);
    return PLACE_FALLBACK[raw]?.region || null;
  };

  // Extract French Mega Stone names before i18n overwrite
  const frStoneNames = {};
  {
    const marker = 'venusaurite:"Florizarrite"';
    const p = appSrc.indexOf(marker);
    if (p >= 0) {
      const start = appSrc.lastIndexOf('{', p);
      const end = appSrc.indexOf('}', p);
      const block = appSrc.slice(start, end + 1);
      for (const m of block.matchAll(/(?:"([a-z0-9-]+)"|([a-z0-9_]+)):"((?:[^"\\]|\\.)*)"/g)) {
        frStoneNames[m[1] || m[2]] = JSON.parse(`"${m[3]}"`);
      }
    }
  }

  const hintsByKey = extractStoneHints(appSrc, zhDict, enDict);
  const introCutsceneKeys = extractChapterIntroCutscenes(appSrc);

  // --- 1. 42 Mega Stones (84 Normal / Shiny slots) ---
  const stoneEntries = new Map();
  for (const entry of g.MEGA_GEMS) {
    const { key, mega } = entry;
    const base = g.FORMS.baseOf(mega);
    const mDex = g.Game.DEX[mega];
    const bDex = g.Game.DEX[base];
    const hint = hintsByKey[key] || { zh: '', en: '', fr: '' };
    stoneEntries.set(key, {
      key,
      megaId: mega,
      baseId: base,
      nameZh: monNameZh(mega),
      nameEn: monNameEn(mega),
      baseNameZh: monNameZh(base),
      baseNameEn: monNameEn(base),
      stoneZh: zhData.items?.[key] || g.UI?.itemName?.(key) || key,
      stoneEn: enData.items?.[key] || key,
      stoneFr: frStoneNames[key] || g.ITEM_NAMES?.[key] || key,
      types: mDex.types,
      baseTypes: bDex.types,
      typeChanged: JSON.stringify(mDex.types) !== JSON.stringify(bDex.types),
      categories: [],
      primaryCategory: '',
      dualRule: 'split_90_10',
      regions: [],
      weather: null,
      normalSourcesZh: [],
      normalSourcesEn: [],
      shinySourcesZh: [],
      shinySourcesEn: [],
      hintZh: hint.zh,
      hintEn: hint.en,
      hintFr: hint.fr
    });
  }

  const pushUnique = (arr, val) => {
    if (val && !arr.includes(val)) arr.push(val);
  };

  // 1a. Story gifts & mandatory story bosses (normal stones only)
  for (const [ci, ch] of g.STORY.CHAPTERS.entries()) {
    const chNo = ci + 1;
    for (const step of ch.steps || []) {
      const gifts = [
        [null, step.gift],
        ...Object.entries(step.byStarter || {}).map(([starter, opt]) => [Number(starter), opt.gift])
      ];
      for (const [starter, gift] of gifts) {
        for (const key of gift?.items || []) {
          const row = stoneEntries.get(key);
          if (!row) continue;
          pushUnique(row.categories, 'story');
          pushUnique(row.regions, 'kalos');
          if (step.byStarter?.starter) {
            const pickId = starter || 1;
            const xyZh = gift.items.length > 1 ? '（X / Y 二选一）' : '';
            const xyEn = gift.items.length > 1 ? ' (choose X or Y)' : '';
            row.normalSourcesZh.push(`Ch.${chNo} 博士研究所：选${monNameZh(pickId)}并胜布拉塔诺博士必得${xyZh}`);
            row.normalSourcesEn.push(`Ch.${chNo} Sycamore Lab: pick ${monNameEn(pickId)} and defeat Prof. Sycamore${xyEn}`);
          } else if (key === 'lucarionite') {
            row.normalSourcesZh.push(`Ch.${chNo} 精练之塔：领路卡利欧后击败可尔妮必得`);
            row.normalSourcesEn.push(`Ch.${chNo} Tower of Mastery: defeat Korrina after receiving Lucario`);
          }
        }
      }
      for (const key of step.reward?.items || []) {
        const row = stoneEntries.get(key);
        if (!row) continue;
        pushUnique(row.categories, 'story');
        pushUnique(row.regions, 'kalos');
        const placeZh = tZh(step.name);
        const placeEn = tEn(step.name);
        const lv = step.lv ?? step.level;
        const lvZh = lv ? `（Lv.${lv}）` : '';
        const lvEn = lv ? ` (Lv.${lv})` : '';
        row.normalSourcesZh.push(`Ch.${chNo} ${placeZh}：击败剧情首领${monNameZh(step.id)}${lvZh}必得`);
        row.normalSourcesEn.push(`Ch.${chNo} ${placeEn}: defeat mandatory boss ${monNameEn(step.id)}${lvEn}`);
      }
    }
  }

  // 1b. Wild drops (post-Kalos League, 90/10 missing-color rule)
  for (const drop of g.Mega.DROPS) {
    const keys = [].concat(drop.gem);
    const shared = keys.length > 1;
    const famZh = drop.fam.map(monNameZh).join(' / ');
    const famEn = drop.fam.map(monNameEn).join(' / ');
    const placesZh = drop.at?.length ? drop.at.map((a) => placeLabel(a, false)).join('、') : '任意地点';
    const placesEn = drop.at?.length ? drop.at.map((a) => placeLabel(a, true)).join(' or ') : 'anywhere';
    const wZh = drop.when ? `（${WEATHER_ZH[drop.when] || drop.when}）` : '';
    const wEn = drop.when ? ` (${WEATHER_EN[drop.when] || drop.when})` : '';
    const rateTxt = fmtPct(drop.rate);
    const sharedZh = shared ? '（X / Y 共享判定，命中后从未集齐候选中均分）' : '';
    const sharedEn = shared ? ' (shared roll for X & Y; picks evenly among incomplete stones)' : '';

    const zhText = `联盟后在${placesZh}${wZh}击败野生${famZh}，${rateTxt} 掉落${sharedZh}`;
    const enText = `Post-League: defeat wild ${famEn} at ${placesEn}${wEn} (${rateTxt} drop)${sharedEn}`;

    for (const key of keys) {
      const row = stoneEntries.get(key);
      if (!row) continue;
      pushUnique(row.categories, 'wild');
      if (drop.when) row.weather = drop.when;
      for (const a of drop.at || []) pushUnique(row.regions, placeRegion(a));
      row.normalSourcesZh.push(zhText);
      row.normalSourcesEn.push(enText);
      row.shinySourcesZh.push(zhText);
      row.shinySourcesEn.push(enText);
    }
  }

  // 1c. Hidden spots (post-Kalos League, team requirement, 1% every >=15 battles)
  for (const spot of g.Mega.SPOTS) {
    const row = stoneEntries.get(spot.gem);
    if (!row) continue;
    pushUnique(row.categories, 'spot');
    pushUnique(row.regions, placeRegion(spot.at));
    if (spot.when) row.weather = spot.when;
    const teamZh = spot.team.map(monNameZh).join(' + ');
    const teamEn = spot.team.map(monNameEn).join(' + ');
    const pZh = placeLabel(spot.at, false);
    const pEn = placeLabel(spot.at, true);
    const wZh = spot.when ? `（${WEATHER_ZH[spot.when] || spot.when}）` : '';
    const wEn = spot.when ? ` (${WEATHER_EN[spot.when] || spot.when})` : '';
    const zhText = `联盟后队伍携带${teamZh}前往${pZh}${wZh}战斗，每间隔 ≥${g.Mega.SPOT_GAP} 场有 ${fmtPct(g.Mega.SPOT_RATE)} 生成当地拾取点`;
    const enText = `Post-League: bring ${teamEn} to ${pEn}${wEn}; ${fmtPct(g.Mega.SPOT_RATE)} chance to spawn a pickup every ≥${g.Mega.SPOT_GAP} battles`;
    row.normalSourcesZh.push(zhText);
    row.normalSourcesEn.push(enText);
    row.shinySourcesZh.push(zhText);
    row.shinySourcesEn.push(enText);
  }

  // 1d. Chapter Mega Raids (9 weather bosses + Ch.90 Korrina shiny Lucario)
  const chapterRaids = [];
  for (const raid of g.MegaChapters.RAIDS) {
    const row = stoneEntries.get(raid.key);
    const chNo = g.MegaChapters.chapterOf(raid.key) + 1;
    const primaryPlaceFr = raid.at[0];
    const extraPlacesFr = raid.at.slice(1);
    const placeZh = placeLabel(primaryPlaceFr, false);
    const placeEn = placeLabel(primaryPlaceFr, true);
    const extraZh = extraPlacesFr.map((x) => placeLabel(x, false));
    const extraEn = extraPlacesFr.map((x) => placeLabel(x, true));
    const baseHp = g.Game.DEX[raid.mega].stats.hp;
    // Exact engine formula at rankAura A = 1:
    // floor(floor((2*baseHp + 110) * colorMult) * 2.5 * 1.1 * (4.5 * raid.hp * 1))
    const calcChapterHp = (isShiny) =>
      Math.floor(Math.floor((2 * baseHp + 110) * (isShiny ? 1.1 : 1)) * 2.5 * 1.1 * (4.5 * raid.hp));
    const normalHp = raid.shiny ? null : calcChapterHp(false);
    const shinyHp = calcChapterHp(true);
    const dropRate = raid.gem ?? g.CONFIG.MEGA_CHAPTER.GEM;

    chapterRaids.push({
      key: raid.key,
      megaId: raid.mega,
      baseId: g.FORMS.baseOf(raid.mega),
      nameZh: monNameZh(raid.mega),
      nameEn: monNameEn(raid.mega),
      stoneZh: row?.stoneZh || raid.key,
      stoneEn: row?.stoneEn || raid.key,
      chapter: chNo,
      region: raid.reg,
      regionZh: REGION_ZH[raid.reg] || raid.reg,
      regionEn: REGION_EN[raid.reg] || raid.reg,
      placeZh,
      placeEn,
      extraWeatherPlacesZh: extraZh,
      extraWeatherPlacesEn: extraEn,
      weather: raid.when || null,
      weatherZh: raid.when ? WEATHER_ZH[raid.when] || raid.when : '无天气要求',
      weatherEn: raid.when ? WEATHER_EN[raid.when] || raid.when : 'Any weather',
      trainerZh: raid.trainer ? tZh(raid.trainer) : null,
      trainerEn: raid.trainer ? tEn(raid.trainer) : null,
      shinyOnly: Boolean(raid.shiny),
      dropRate,
      power: raid.power,
      hpMult: raid.hp,
      normalHp,
      shinyHp,
      hasIntroCutscene: introCutsceneKeys.has(raid.key)
    });

    if (!row) continue;
    pushUnique(row.categories, 'chapter_raid');
    pushUnique(row.regions, raid.reg);
    if (raid.when) row.weather = raid.when;
    if (raid.shiny) {
      row.dualRule = 'exact_split';
      row.shinySourcesZh.push(`联盟后在 Ch.${chNo} ${placeZh}遇小时窗口击败可尔妮（固定异色），100% 必掉异色石`);
      row.shinySourcesEn.push(`Post-League: defeat Korrina (guaranteed shiny) at Ch.${chNo} ${placeEn} during its hourly window for a 100% shiny stone drop`);
    } else {
      row.dualRule = 'raid_boss_color';
      const wZh = raid.when ? WEATHER_ZH[raid.when] || raid.when : '';
      const wEn = raid.when ? WEATHER_EN[raid.when] || raid.when : '';
      const extraNoteZh = extraZh.length ? `（${extraZh.join('、')}仅同步天气，不开战）` : '';
      const extraNoteEn = extraEn.length ? ` (${extraEn.join(', ')} syncs weather only)` : '';
      row.normalSourcesZh.push(`联盟后 Ch.${chNo} ${placeZh}${wZh ? `（${wZh}）` : ''}小时窗口普通首领，胜 ${fmtPct(dropRate)} 掉普通石${extraNoteZh}`);
      row.normalSourcesEn.push(`Post-League: Ch.${chNo} ${placeEn}${wEn ? ` (${wEn})` : ''} hourly normal boss (${fmtPct(dropRate)} drop on win)${extraNoteEn}`);
      row.shinySourcesZh.push(`同地点 10% 刷出异色首领，胜 ${fmtPct(dropRate)} 掉异色石（总计每胜 0.5%，重复色作废）`);
      row.shinySourcesEn.push(`Same node: 10% shiny boss spawn, ${fmtPct(dropRate)} shiny stone drop on win (0.5% overall; duplicate color is discarded)`);
    }
  }

  // 1e. Milestones & Day Care (Rank 5, Battle Tower, Day Care)
  const rankMax = g.CONFIG.UNDERGROUND.RANK_MAX;
  for (const [baseIdStr, key] of Object.entries(g.Mega.RANK_GEMS)) {
    const baseId = Number(baseIdStr);
    const row = stoneEntries.get(key);
    if (!row) continue;
    pushUnique(row.categories, 'milestone');
    row.dualRule = 'exact_split';
    row.normalSourcesZh.push(`联盟后持有普通 R${rankMax} ${monNameZh(baseId)}进化链必得（支持补发）`);
    row.normalSourcesEn.push(`Post-League: own a normal Rank ${rankMax} ${monNameEn(baseId)} line (retroactive)`);
    row.shinySourcesZh.push(`联盟后持有异色 R${rankMax} ${monNameZh(baseId)}进化链必得（支持补发）`);
    row.shinySourcesEn.push(`Post-League: own a shiny Rank ${rankMax} ${monNameEn(baseId)} line (retroactive)`);
  }

  {
    const tower = g.Mega.TOWER_GEM;
    const row = stoneEntries.get(tower.key);
    if (row) {
      pushUnique(row.categories, 'milestone');
      row.dualRule = 'exact_split';
      row.normalSourcesZh.push(`联盟后对战塔历史最高达 ${tower.floor} 层必得（支持补发）`);
      row.normalSourcesEn.push(`Post-League: reach Battle Tower best floor ${tower.floor} (retroactive)`);
      row.shinySourcesZh.push(`联盟后对战塔历史最高达 ${tower.shiny} 层必得（支持补发）`);
      row.shinySourcesEn.push(`Post-League: reach Battle Tower best floor ${tower.shiny} (retroactive)`);
    }
  }

  {
    const row = stoneEntries.get('kangaskhanite');
    if (row) {
      pushUnique(row.categories, 'milestone');
      row.dualRule = 'exact_split';
      row.normalSourcesZh.push('联盟后培育屋孵化普通袋兽（或持有已有蛋孵记录的普通袋兽）必得');
      row.normalSourcesEn.push('Post-League: hatch a normal Kangaskhan at Day Care (or own a previously hatched one)');
      row.shinySourcesZh.push('联盟后培育屋孵化异色袋兽（或持有已有蛋孵记录的异色袋兽）必得');
      row.shinySourcesEn.push('Post-League: hatch a shiny Kangaskhan at Day Care (or own a previously hatched one)');
    }
  }

  {
    const row = stoneEntries.get('audinite');
    if (row) {
      pushUnique(row.categories, 'milestone');
      row.dualRule = 'exact_split';
      const need = g.Mega.NURSE_EGGS;
      row.normalSourcesZh.push(`联盟后将普通差不多娃娃留在培育屋，期间累计孵任意蛋 ${need} 颗必得`);
      row.normalSourcesEn.push(`Post-League: keep a normal Audino at Day Care while hatching ${need} eggs (any species)`);
      row.shinySourcesZh.push(`联盟后将异色差不多娃娃留在培育屋，独立累计孵任意蛋 ${need} 颗必得（可与普通并行）`);
      row.shinySourcesEn.push(`Post-League: keep a shiny Audino at Day Care while hatching ${need} eggs (tracked independently; runs in parallel)`);
    }
  }

  // 1f. Underground Mega Geode (3 stones)
  const geodeCfg = g.CONFIG.UNDERGROUND.MEGA_STONES;
  for (const key of geodeCfg.KEYS) {
    const row = stoneEntries.get(key);
    if (!row) continue;
    pushUnique(row.categories, 'geode');
    const zhText = `联盟后开启地下超级晶洞（150F 起掉落），在必得 1 蛋白石外追加 ${fmtPct(geodeCfg.RATE)} 从未齐 3 石中均分抽 1 颗`;
    const enText = `Post-League: open an Underground Mega Geode (from 150F+) for a ${fmtPct(geodeCfg.RATE)} bonus roll shared evenly across incomplete stones in the 3-stone pool`;
    row.normalSourcesZh.push(zhText);
    row.normalSourcesEn.push(enText);
    row.shinySourcesZh.push(zhText);
    row.shinySourcesEn.push(enText);
  }

  // 1g. Game Corner Coin Pusher (Alakazite)
  {
    const row = stoneEntries.get('alakazite');
    if (row) {
      pushUnique(row.categories, 'casino');
      pushUnique(row.regions, 'kalos');
      const zhText = '联盟后密阿雷游戏城推币机（10 代币/枚）：第 2,000 次合资格投币必定排入中央展示位，推落有效奖槽后发放';
      const enText = 'Post-League: Lumiose Game Corner Coin Pusher (10 Coins/drop): guaranteed spawn at center on the 2,000th eligible coin; awarded when pushed into a prize slot';
      row.normalSourcesZh.push(zhText);
      row.normalSourcesEn.push(enText);
      row.shinySourcesZh.push(zhText);
      row.shinySourcesEn.push(enText);
    }
  }

  // Sort chapter raids by chapter ascending (Ch.1 -> Ch.90)
  chapterRaids.sort((a, b) => a.chapter - b.chapter);

  // Assign primaryCategory for clean non-overlapping "All" grouping
  const CAT_PRIORITY = ['story', 'milestone', 'chapter_raid', 'spot', 'geode', 'casino', 'wild'];
  for (const row of stoneEntries.values()) {
    row.primaryCategory = CAT_PRIORITY.find((c) => row.categories.includes(c)) || 'wild';
  }

  // --- 2. 8 Legendary Mega Raids (Tuesday Paris time) ---
  const legendRaidIds = [...g.MegaRaid.BOSSES];
  // Local preview anchor 2026-12-01 (Tuesday); official first live raid announced as 2026-12-15 (w = 2 -> index 2 = Kyogre)
  const previewDatesByOrder = new Map();
  const baseTuesday = Date.UTC(2026, 11, 15, 12); // 2026-12-15
  for (let offset = 0; offset < 8; offset++) {
    const dt = new Date(baseTuesday + offset * 7 * 86400_000);
    const iso = dt.toISOString().slice(0, 10);
    const w = Math.round((Date.parse(iso) - Date.parse('2026-12-01')) / (7 * 86400_000));
    const idx = ((w % 8) + 8) % 8;
    previewDatesByOrder.set(idx + 1, iso);
  }

  const calcLegendHp = (foeId, rank, shiny) => {
    const z = g.LegendZones.get(foeId);
    const baseHp = g.Game.DEX[foeId].stats.hp;
    const mult = (1.15 ** rank) * (shiny ? 1.1 : 1);
    const statHp = Math.floor((2 * baseHp + 110) * mult);
    return Math.floor(statHp * 2.5 * 4.5 * z.hp);
  };

  const legendRaids = legendRaidIds.map((foeId, idx) => {
    const z = g.LegendZones.get(foeId);
    const mDex = g.Game.DEX[foeId];
    const bDex = g.Game.DEX[z.base];
    const zLabel = ZONE_LABELS[z.zone] || { zh: tZh(z.zone), en: tEn(z.zone) };
    const burstMove = moveMap.get(z.burst);
    const icon = RAID_ICONS[foeId] || { zh: '', en: '' };
    const order = idx + 1;
    return {
      rotationOrder: order,
      previewDate: previewDatesByOrder.get(order) || '',
      foeId,
      baseId: z.base,
      nameZh: monNameZh(foeId),
      nameEn: monNameEn(foeId),
      baseNameZh: monNameZh(z.base),
      baseNameEn: monNameEn(z.base),
      stoneZh: icon.zh,
      stoneEn: icon.en,
      types: mDex.types,
      baseTypes: bDex.types,
      typeChanged: JSON.stringify(mDex.types) !== JSON.stringify(bDex.types),
      zoneZh: zLabel.zh,
      zoneEn: zLabel.en,
      weather: z.weather || null,
      weatherZh: z.weather ? WEATHER_ZH[z.weather] || z.weather : '无指定天气',
      weatherEn: z.weather ? WEATHER_EN[z.weather] || z.weather : 'Any weather',
      burstKey: z.burst,
      burstZh: burstMove?.nameZh || z.burst,
      burstEn: burstMove?.nameEn || z.burst,
      opalMain: mDex.types[0],
      opalSub: mDex.types[1] || mDex.types[0],
      hpMult: z.hp,
      power: z.power,
      hps: {
        1: calcLegendHp(foeId, 1, false),
        2: calcLegendHp(foeId, 2, false),
        3: calcLegendHp(foeId, 3, false),
        4: calcLegendHp(foeId, 4, false),
        5: calcLegendHp(foeId, 5, false),
        chroma: calcLegendHp(foeId, 5, true)
      }
    };
  });

  // --- 3. All 50 Mega / Primal Forms (Stats, Types, Moves diff) ---
  const legendSet = new Set(legendRaidIds);
  const gemByMega = new Map(g.MEGA_GEMS.map((x) => [x.mega, x.key]));
  const statKeys = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

  const forms = g.FORMS.LIST.filter((f) => g.FORMS.isMega(f.id)).map((f) => {
    const m = g.Game.DEX[f.id];
    const b = g.Game.DEX[f.base];
    const baseStats = statKeys.map((k) => b.stats[k]);
    const stats = statKeys.map((k) => m.stats[k]);
    const statsDiff = stats.map((v, i) => v - baseStats[i]);
    const bstBase = baseStats.reduce((a, c) => a + c, 0);
    const bstMega = stats.reduce((a, c) => a + c, 0);

    const mLearn = m.learnAll || m.learn || [];
    const bLearn = b.learnAll || b.learn || [];
    const mMap = new Map();
    for (const [lv, key] of mLearn) {
      if (!mMap.has(key)) mMap.set(key, lv);
    }
    const bSet = new Set(bLearn.map((x) => x[1]));
    const movesAdded = [...mMap.entries()]
      .filter(([key]) => !bSet.has(key))
      .map(([key, lv]) => ({
        key,
        lv,
        zh: moveMap.get(key)?.nameZh || key,
        en: moveMap.get(key)?.nameEn || key
      }));
    const movesRemoved = [...bSet]
      .filter((key) => !mMap.has(key))
      .map((key) => ({
        key,
        zh: moveMap.get(key)?.nameZh || key,
        en: moveMap.get(key)?.nameEn || key
      }));

    const droppedStats = statKeys
      .map((k, i) => ({ key: k, diff: statsDiff[i] }))
      .filter((x) => x.diff < 0);

    return {
      id: f.id,
      baseId: f.base,
      tag: f.tag,
      kind: legendSet.has(f.id) ? 'legend' : 'stone',
      stoneKey: gemByMega.get(f.id) || null,
      nameZh: monNameZh(f.id),
      nameEn: monNameEn(f.id),
      baseNameZh: monNameZh(f.base),
      baseNameEn: monNameEn(f.base),
      baseTypes: b.types,
      types: m.types,
      typeChanged: JSON.stringify(b.types) !== JSON.stringify(m.types),
      baseStats,
      stats,
      statsDiff,
      bstBase,
      bstMega,
      bstDiff: bstMega - bstBase,
      hasStatDrop: droppedStats.length > 0,
      droppedStats,
      movesAdded,
      movesRemoved,
      hasMoveDiff: movesAdded.length > 0 || movesRemoved.length > 0
    };
  });

  // --- 4. Collection rewards ---
  const collection = {
    frames: [
      {
        id: 'mega',
        nameZh: '超级进化相框',
        nameEn: 'Mega Evolution Frame',
        kindZh: '旋转超级石框',
        kindEn: 'Spinning Frame',
        condZh: '图鉴登记 40 种不同 Mega（50 选 40，普通或异色均可；取回或放生不扣进度）',
        condEn: 'Register 40 different Megas in Pokédex (out of 50; normal or shiny; reverting or releasing keeps progress)'
      },
      {
        id: 'megashiny',
        nameZh: '异色超级进化相框',
        nameEn: 'Shiny Mega Frame',
        kindZh: '动态特效相框',
        kindEn: 'Animated Frame',
        condZh: '图鉴登记 40 种不同异色 Mega（50 选 40）',
        condEn: 'Register 40 different Shiny Megas in Pokédex (out of 50)'
      },
      {
        id: 'el-mega-raid-3',
        nameZh: '周二传说超级团体战动态框（共 8 个）',
        nameEn: 'Tuesday Legendary Mega Raid Frames (8)',
        kindZh: '动态特效相框',
        kindEn: 'Animated Frame',
        condZh: '每只传说超级团体战首领首通精英 III 阶解锁对应动态相框',
        condEn: 'Clear Elite III for each of the 8 Legendary Mega Raid bosses to unlock its animated frame'
      }
    ],
    looks: [
      { id: 'korrina', nameZh: '可尔妮', nameEn: 'Korrina', megaId: 74481, megaZh: monNameZh(74481), megaEn: monNameEn(74481) },
      { id: 'lysandre', nameZh: '弗拉达利', nameEn: 'Lysandre', megaId: 71301, megaZh: monNameZh(71301), megaEn: monNameEn(71301) },
      { id: 'mable', nameZh: '茉蜜姬', nameEn: 'Mable', megaId: 72291, megaZh: monNameZh(72291), megaEn: monNameEn(72291) },
      { id: 'celosia', nameZh: '克蕾儿', nameEn: 'Celosia', megaId: 73101, megaZh: monNameZh(73101), megaEn: monNameEn(73101) }
    ],
    cutscenes: legendRaids.map((r) => ({
      foeId: r.foeId,
      nameZh: r.nameZh,
      nameEn: r.nameEn,
      zoneZh: r.zoneZh,
      zoneEn: r.zoneEn
    }))
  };

  const payload = {
    generatedAt: new Date().toISOString(),
    gameVersion: metaRaw.gameVersion,
    build: metaRaw.build,
    counts: {
      totalForms: forms.length,
      regularMegas: stoneEntries.size,
      stoneSlots: stoneEntries.size * 2,
      legendRaids: legendRaids.length,
      chapterRaids: chapterRaids.length,
      typeChanged: forms.filter((f) => f.typeChanged).length,
      statDrop: forms.filter((f) => f.hasStatDrop).length,
      moveDiff: forms.filter((f) => f.hasMoveDiff).length
    },
    mechanics: {
      rankMax: g.CONFIG.UNDERGROUND.RANK_MAX,
      rankCosts: [1, 2, 3, 4, 5],
      rankTotalOpals: 15,
      rankStatBase: g.CONFIG.UNDERGROUND.RANK_STAT,
      rankXpBase: g.CONFIG.UNDERGROUND.RANK_XP,
      eliteOverFactor: g.CONFIG.ELITE.OVER,
      opalFuseNeed: g.CONFIG.UNDERGROUND.GEM_FUSE,
      opalShopPrice: g.CONFIG.UNDERGROUND.GEM_PRICE[4],
      opalShopHours: g.CONFIG.UNDERGROUND.OFFER_HOURS,
      opalShopSlots: g.CONFIG.UNDERGROUND.OFFER,
      opalShopRerollBase: g.CONFIG.UNDERGROUND.REROLL,
      geodeStoneRate: g.CONFIG.UNDERGROUND.MEGA_STONES.RATE,
      geodeStoneKeys: g.CONFIG.UNDERGROUND.MEGA_STONES.KEYS,
      chapterWindowThreshold: g.CONFIG.MEGA_CHAPTER.EVENT,
      chapterWindowEffectivePct: 6.98,
      chapterDropRate: g.CONFIG.MEGA_CHAPTER.GEM,
      chapterShinyRate: g.CONFIG.MEGA_CHAPTER.SHINY,
      spotGap: g.Mega.SPOT_GAP,
      spotRate: g.Mega.SPOT_RATE,
      coinPusherCost: 10,
      coinPusherPity: 2000,
      coinPusherCooldownMs: 1400,
      firstRaidDate: '2026-12-15',
      shinyDexDenominators: { kanto: 146, johto: 94, hoenn: 125, sinnoh: 91, unova: 138, kalos: 66 }
    },
    stones: [...stoneEntries.values()],
    chapterRaids,
    legendRaids,
    forms,
    collection
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`✓ mega-guide.json (${kb} KB) — ${payload.counts.totalForms} forms, ${payload.counts.regularMegas} stones (${payload.counts.stoneSlots} slots), ${payload.counts.chapterRaids} chapter raids, ${payload.counts.legendRaids} legend raids`);
  return payload;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildMegaGuide();
}
