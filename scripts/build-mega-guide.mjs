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

const RARITY_META = {
  common: { key: 'common', zh: '普通', en: 'Common', gemZh: '普通宝石', gemEn: 'Common Gem', gemTier: 0, color: '#9aa4b1' },
  uncommon: { key: 'uncommon', zh: '罕见', en: 'Uncommon', gemZh: '罕见宝石', gemEn: 'Uncommon Gem', gemTier: 1, color: '#3b82f6' },
  rare: { key: 'rare', zh: '稀有', en: 'Rare', gemZh: '稀有宝石', gemEn: 'Rare Gem', gemTier: 2, color: '#a855f7' },
  legendary: { key: 'legendary', zh: '传说', en: 'Legendary', gemZh: '传说宝石', gemEn: 'Legendary Gem', gemTier: 3, color: '#f5c518' },
  mega: { key: 'supreme', zh: '至尊', en: 'Supreme', gemZh: '至尊宝石', gemEn: 'Supreme Gem', gemTier: 4, color: '#f5b84a' }
};

const SUPREME_TYPE_ORDER = ['psychic', 'fighting', 'dragon', 'flying', 'water', 'ground', 'fire', 'rock', 'fairy'];

function fmtPct(v) {
  const p = v * 100;
  return Number.isInteger(p) ? `${p}%` : `${Number(p.toFixed(2))}%`;
}

function extractStoneHints(appSrc, zhDict, enDict) {
  const match = appSrc.match(/[A-Za-z_$][A-Za-z0-9_$]*=\{venusaurite:\(\)=>/);
  const start = match ? match.index : -1;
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
  const typeLabels = JSON.parse(fs.readFileSync(path.join(SITE_ROOT, 'docs', '.vitepress', 'data', 'meta.json'), 'utf8')).types;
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
  const matchesAt = (atList, nodeName, reg) =>
    !atList || atList.some((x) => x === nodeName || x === `${reg}:${nodeName}` || x === `${reg}:*`);

  const chapterRoutes = g.STORY.CHAPTERS.flatMap((ch, ci) => {
    const region = ch.reg || 'kanto';
    const steps = ch.steps.filter((step) => step.kind === 'route');
    return steps.flatMap((step, i) => {
      if (!step.wild) return [];
      const node = { ...step, ch: ci, lv: step.lv || g.STORY.routeBand(ci, i, steps.length) };
      return [{
        chapter: ci + 1,
        region,
        node,
        indoor: g.DAYTIME.indoorNode(node),
        friendSafari: Boolean(g.Adventure.isSafari?.(node)),
        placeZh: tZh(node.name),
        placeEn: tEn(node.name)
      }];
    });
  });
  const directoryPhases = ['morning', 'day', 'night'];
  const routePools = new Map();
  const scenariosFor = (route) => {
    if (routePools.has(route)) return routePools.get(route);
    const { chapter, node, indoor, friendSafari } = route;
    const climate = indoor ? null : g.WEATHER.climateOf(node);
    const weathers = [null, ...Object.keys(climate || {}).filter((key) => climate[key] > 0)];
    const rotation = g.CONFIG.SAFARI_DAYS;
    const rotations = friendSafari ? rotation.types : [null];
    try {
      const scenarios = rotations.flatMap((rotationType) => {
        // Select one rotation in the local simulator without depending on today's date.
        if (rotationType) g.CONFIG.SAFARI_DAYS = { ...rotation, types: [rotationType] };
        return (indoor ? [null] : directoryPhases).flatMap((phase) => weathers.map((weather) => ({
          phase,
          weather,
          rotationType,
          ids: g.Adventure.zonePool(node, chapter - 1, false, { phase, weather }, true)
            .filter((entry) => entry.pct > 0)
            .map((entry) => entry.id)
        })));
      });
      const result = { scenarios, weathers, rotations };
      routePools.set(route, result);
      return result;
    } finally {
      if (friendSafari) g.CONFIG.SAFARI_DAYS = rotation;
    }
  };
  const routeLabel = (route, isEn) => {
    const reg = (isEn ? REGION_EN : REGION_ZH)[route.region] || route.region;
    return `Ch.${route.chapter} ${reg} · ${isEn ? route.placeEn : route.placeZh}`;
  };
  const findWildLocations = (drop) => chapterRoutes.flatMap((route) => {
    if (!matchesAt(drop.at, route.node.name, route.region) || (route.indoor && drop.when)) return [];
    const { scenarios, weathers, rotations } = scenariosFor(route);
    const valid = scenarios.filter(({ phase, weather, ids }) =>
      (!drop.when || drop.when === (phase === 'morning' ? 'day' : phase) || drop.when === weather) &&
      ids.some((id) => drop.fam.includes(id))
    );
    if (!valid.length) return [];
    const phases = directoryPhases.filter((phase) => valid.some((s) => s.phase === phase));
    const observedWeather = weathers.filter((weather) => valid.some((s) => s.weather === weather));
    const types = rotations.filter((type) => type && valid.some((scenario) => scenario.rotationType === type));
    const label = (isEn) => {
      const conditions = [];
      if (phases.length === 2 && phases.includes('morning') && phases.includes('day')) {
        conditions.push(isEn ? 'daytime, including morning' : '白天（含早晨）');
      } else if (phases.length && phases.length < directoryPhases.length) {
        conditions.push(phases.map((phase) => phase === 'morning' ? (isEn ? 'Morning' : '早晨') : (isEn ? WEATHER_EN : WEATHER_ZH)[phase]).join(isEn ? ' or ' : '或'));
      }
      if (observedWeather.length < weathers.length && !observedWeather.includes(null)) {
        conditions.push(observedWeather.map((weather) => (isEn ? WEATHER_EN : WEATHER_ZH)[weather] || weather).join(isEn ? ' or ' : '或'));
      }
      if (types.length) {
        const names = types.map((type) => (isEn ? typeLabels[type]?.en : typeLabels[type]?.zh) || type);
        conditions.push(isEn ? `${names.join(' or ')} rotation` : `${names.join('或')}属性轮换`);
      }
      return `${routeLabel(route, isEn)}${conditions.length ? (isEn ? ` (${conditions.join('; ')})` : `：${conditions.join('、')}`) : ''}`;
    };
    return [{ chapter: route.chapter, region: route.region, zh: label(false), en: label(true) }];
  });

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
      wildLocations: [],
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
    const locations = findWildLocations(drop);
    if (!locations.length) throw new Error(`No eligible chapter route for ${keys.join(', ')}`);
    const rateTxt = fmtPct(drop.rate);
    const sharedZh = shared ? '（X / Y 共享判定，命中后从未集齐候选中均分）' : '';
    const sharedEn = shared ? ' (shared roll for X & Y; picks evenly among incomplete stones)' : '';

    const zhText = `联盟后在下列路线击败野生${famZh}，有 ${rateTxt} 概率掉落${sharedZh}。`;
    const enText = `Post-League: defeat wild ${famEn} on the routes below for a ${rateTxt} drop chance${sharedEn}.`;

    for (const key of keys) {
      const row = stoneEntries.get(key);
      if (!row) continue;
      pushUnique(row.categories, 'wild');
      if (drop.when) row.weather = drop.when;
      row.wildLocations = locations;
      for (const { region } of locations) pushUnique(row.regions, region);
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
    const locations = chapterRoutes.filter(({ node, region }) => spot.at === `${region}:${node.name}`);
    if (!locations.length) throw new Error(`No chapter pickup route for ${spot.gem}`);
    for (const { region } of locations) pushUnique(row.regions, region);
    if (spot.when) row.weather = spot.when;
    const teamZh = spot.team.map(monNameZh).join(' + ');
    const teamEn = spot.team.map(monNameEn).join(' + ');
    const pZh = locations.map((route) => routeLabel(route, false)).join('、');
    const pEn = locations.map((route) => routeLabel(route, true)).join(' or ');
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
      const shinyOverall = fmtPct(dropRate * g.CONFIG.MEGA_CHAPTER.SHINY);
      row.normalSourcesZh.push(`联盟后 Ch.${chNo} ${placeZh}${wZh ? `（${wZh}）` : ''}小时窗口普通首领，胜 ${fmtPct(dropRate)} 掉普通石${extraNoteZh}`);
      row.normalSourcesEn.push(`Post-League: Ch.${chNo} ${placeEn}${wEn ? ` (${wEn})` : ''} hourly normal boss (${fmtPct(dropRate)} drop on win)${extraNoteEn}`);
      row.shinySourcesZh.push(`同地点 10% 刷出异色首领，胜 ${fmtPct(dropRate)} 掉异色石（总计每胜 ${shinyOverall}，重复色作废）`);
      row.shinySourcesEn.push(`Same node: 10% shiny boss spawn, ${fmtPct(dropRate)} shiny stone drop on win (${shinyOverall} overall; duplicate color is discarded)`);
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
    row.normalSourcesZh.push(`联盟后持有普通 R${rankMax} ${monNameZh(baseId)}（须最终形态）必得（支持补发）`);
    row.normalSourcesEn.push(`Post-League: own a normal Rank ${rankMax} ${monNameEn(baseId)} (final form only; retroactive)`);
    row.shinySourcesZh.push(`联盟后持有异色 R${rankMax} ${monNameZh(baseId)}（须最终形态）必得（支持补发）`);
    row.shinySourcesEn.push(`Post-League: own a shiny Rank ${rankMax} ${monNameEn(baseId)} (final form only; retroactive)`);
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
      row.normalSourcesZh.push(`联盟后将普通差不多娃娃留在培育屋（单独配百变怪正常产自己蛋；同屋有其他亲代且未获石时显示“照看新生命 · n / ${need}”），期间累计孵任意蛋 ${need} 颗必得`);
      row.normalSourcesEn.push(`Post-League: keep a normal Audino at Day Care (lays its own eggs when alone with Ditto; shows "Watching over births · n / ${need}" when another parent is present until earned) while hatching ${need} eggs (any species)`);
      row.shinySourcesZh.push(`联盟后将异色差不多娃娃留在培育屋（单独配百变怪同样正常产自己蛋；同屋有其他亲代且未获石时照看孵蛋），独立累计孵任意蛋 ${need} 颗必得（可与普通并行）`);
      row.shinySourcesEn.push(`Post-League: keep a shiny Audino at Day Care (likewise lays own eggs alone with Ditto, or watches over births with another parent until earned) while hatching ${need} eggs (tracked independently; runs in parallel)`);
    }
  }

  // 1f. Underground Supreme Geode (3 stones)
  const geodeCfg = g.CONFIG.UNDERGROUND.MEGA_STONES;
  for (const key of geodeCfg.KEYS) {
    const row = stoneEntries.get(key);
    if (!row) continue;
    pushUnique(row.categories, 'geode');
    const zhText = `联盟后开启地下至尊晶洞（150F 起掉落），在必得 1 枚至尊宝石（9 属性池）外追加 ${fmtPct(geodeCfg.RATE)} 从未齐 3 石中均分抽 1 颗`;
    const enText = `Post-League: open an Underground Supreme Geode (from 150F+) for 1 guaranteed Supreme Gem (9-type pool) plus a ${fmtPct(geodeCfg.RATE)} bonus roll shared evenly across incomplete stones in the 3-stone pool`;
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
      const zhText = '通关卡洛斯联盟后，前往密阿雷市游戏城的推币机（城市索引：Ch.91）。每枚 10 代币，第 2,000 次合资格投币时进化石必定进入中央展示位。推入有效奖槽后领取。';
      const enText = 'After clearing the Kalos League, use the Coin Pusher at the Lumiose City Game Corner (city index: Ch.91). Each drop costs 10 Coins. The stone appears at center on the 2,000th eligible drop and is awarded when pushed into a prize slot.';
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
      gemMain: mDex.types[0],
      gemSub: mDex.types[1] || mDex.types[0],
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

    const tierRaw = g.Game.tierOf(f.id);
    const baseTierRaw = g.Game.tierOf(f.base);
    const rm = RARITY_META[tierRaw?.key] || RARITY_META.uncommon;
    const baseRm = RARITY_META[baseTierRaw?.key] || RARITY_META.common;

    return {
      id: f.id,
      baseId: f.base,
      tag: f.tag,
      kind: legendSet.has(f.id) ? 'legend' : 'stone',
      stoneKey: gemByMega.get(f.id) || null,
      rarity: rm.key,
      rarityZh: rm.zh,
      rarityEn: rm.en,
      rarityColor: rm.color,
      baseRarity: baseRm.key,
      rarityUpgraded: rm.key !== 'supreme' && rm.gemTier > baseRm.gemTier,
      rankGemTier: rm.gemTier,
      rankGemZh: rm.gemZh,
      rankGemEn: rm.gemEn,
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

  const supremeTypeSet = new Set(
    forms.filter((f) => f.rarity === 'supreme').flatMap((f) => f.types)
  );
  const supremeGemTypes = [
    ...SUPREME_TYPE_ORDER.filter((tp) => supremeTypeSet.has(tp)),
    ...[...supremeTypeSet].filter((tp) => !SUPREME_TYPE_ORDER.includes(tp))
  ];

  const lootItems = g.CONFIG.UNDERGROUND.LOOT.ITEMS || [];
  const geode4Item = lootItems.find((it) => it.id === 'geode4');
  const calcGeode4Band = (bandIdx, label) => {
    const w = geode4Item?.w?.[bandIdx] || 0;
    const wallTot = lootItems.reduce((sum, it) => sum + (it.w?.[bandIdx] || 0), 0);
    const guardTot = lootItems.filter((it) => it.guard).reduce((sum, it) => sum + (it.w?.[bandIdx] || 0), 0);
    return {
      band: label,
      weight: w,
      wallPct: wallTot > 0 ? Number(((w / wallTot) * 100).toFixed(3)) : 0,
      guardPct: guardTot > 0 ? Number(((w / guardTot) * 100).toFixed(3)) : 0
    };
  };
  const geode4Bands = [
    { band: '1–149F', weight: 0, wallPct: 0, guardPct: 0 },
    calcGeode4Band(5, '150–199F'),
    calcGeode4Band(6, '200–1000F')
  ];

  // --- 5. Multi-Stone Farming Overlap Routes (computed from engine zone pools + DROPS + SPOTS + Chapter Raids) ---
  const MULTI_TIMES = ['day', 'night'];
  const MULTI_WEATHERS = ['clear', 'rain', 'sun', 'fog', 'storm', 'snow', 'gale', 'blizzard'];
  const isRowActive = (whenArr, time, weather) => {
    if (!whenArr || !whenArr.length) return true;
    const times = whenArr.filter((x) => x === 'day' || x === 'night');
    const weathers = whenArr.filter((x) => x !== 'day' && x !== 'night');
    return (!times.length || times.includes(time)) && (!weathers.length || weathers.includes(weather));
  };
  const isDropCondActive = (when, time, weather) => !when || when === time || when === weather;

  const BERRY_CANDIDATES = [
    { key: 'nanab-berry', zh: '蕉香果', en: 'Nanab Berry', effectZh: '稀有 ×2', effectEn: 'Rare ×2', rarity: 'rare' },
    { key: 'bluk-berry', zh: '墨莓果', en: 'Bluk Berry', effectZh: '罕见 ×2', effectEn: 'Uncommon ×2', rarity: 'uncommon' },
    { key: 'cheri-berry', zh: '樱子果', en: 'Cheri Berry', effectZh: '仅普通', effectEn: 'Common only', rarity: 'common' }
  ];
  const BERRY_META_BY_KEY = Object.fromEntries(BERRY_CANDIDATES.map((b) => [b.key, b]));
  const berryWeight = (id, berryKey) => {
    if (!berryKey) return 1;
    const cfg = g.CONFIG.BUFF_BERRIES?.[berryKey];
    if (!cfg) return 1;
    const tier = g.Game.tierOf(id)?.key;
    if (cfg.only) return tier === cfg.only ? 1 : 0;
    return tier === cfg.tier ? cfg.mult : 1;
  };
  const prepareRawPool = (Aa, ci) => {
    const pool = g.Adventure.zonePool(Aa, ci, true, null, true, false) || [];
    const onSumW = pool.filter((r) => r.on).reduce((s, r) => s + (r.w || 0), 0) || 1;
    const offGroups = new Map();
    for (const r of pool) {
      if (r.on || !(r.pct > 0)) continue;
      const base = g.FORMS?.baseOf?.(r.id) ?? r.id;
      const root = g.Game.candyFamily?.(base) ?? base;
      const gk = `${root}|${(r.when || []).join(',')}`;
      if (!offGroups.has(gk)) offGroups.set(gk, []);
      offGroups.get(gk).push(r);
    }
    const offW = new Map();
    for (const rows of offGroups.values()) {
      const totP = rows.reduce((s, r) => s + r.pct, 0);
      const totW = totP < 1 ? (onSumW * totP) / (1 - totP) : onSumW;
      for (const r of rows) {
        offW.set(r, totP > 0 ? totW * (r.pct / totP) : 0);
      }
    }
    return pool
      .filter((r) => (r.pct || 0) > 0)
      .map((r) => ({ id: r.id, when: r.when, rawW: r.on ? (r.w || 0) : (offW.get(r) || 0) }));
  };
  const normalizePool = (rawPool, time, weather, berryKey) => {
    const active = rawPool.filter((r) => isRowActive(r.when, time, weather) && r.rawW > 0);
    const weighted = active.map((r) => ({ ...r, bw: r.rawW * berryWeight(r.id, berryKey) }));
    const sumBw = weighted.reduce((s, r) => s + r.bw, 0);
    if (sumBw > 0) return weighted.map((r) => ({ ...r, ep: r.bw / sumBw }));
    const sumRaw = active.reduce((s, r) => s + r.rawW, 0) || 1;
    return active.map((r) => ({ ...r, ep: r.rawW / sumRaw }));
  };

  const MULTI_NOTES = {
    1: {
      zh: '每轮仅 10 战，白天下雨同刷 3 石（非雨天白天稳定双刷妙蛙花 + 大针蜂），狂风天可切大比鸟团体战；同路线 Ch.8 亦可但轮次更长、遇率更低。',
      en: 'Only 10 battles/loop: 3 stones on rainy days (2 stones on non-rain days: Venusaurite + Beedrillite), plus Gale Pidgeotite raid. Ch.8 shares these routes but is slower with lower encounter rates.'
    },
    2: {
      zh: '雨夜同时连刷喷火龙 X/Y 与水箭龟 3 石（6 槽）；非雨夜稳定刷喷火龙 X/Y，小火龙遇率略高于 Ch.4 9号道路。',
      en: 'Rainy nights farm Charizardite X/Y + Blastoisinite (3 stones / 6 slots) in one loop; non-rain nights farm X/Y with slightly higher Charmander odds than Ch.4 Route 9.'
    },
    33: {
      zh: '全游戏唯一 24 小时无昼夜与天气限制的双石挂机图，石之洞窟同节点兼出大嘴娃（3%）与波士可多拉（1%）。',
      en: 'The only 24/7 no-time, no-weather dual-stone wild farm in the game: Granite Cave drops both Mawilite (3%) and Aggronite (1%) on the same node.'
    },
    18: {
      zh: '白天无天气限制，自然公园同节点双 3% 掉率同步刷凯罗斯与巨钳螳螂（注意关都狩猎地带不掉巨钳螳螂石）。',
      en: 'Daytime with any weather: National Park farms both Pinsirite (3%) and Scizorite (3%) on the same node (Kanto Safari Zone does not drop Scizorite).'
    },
    5: {
      zh: '白天队伍携带耿鬼，一轮同步推宝可梦塔拾取点与狩猎地带凯罗斯（3%）；雨天开窗时可顺手切 12-13 号道路呆壳兽团体战。',
      en: 'Bring Gengar during daytime to roll both Pokémon Tower spot (Gengarite) and Safari Zone Pinsirite (3%); switch to the Route 12–13 Slowbronite raid during Rain windows.'
    },
    32: {
      zh: '下雨天可昼夜不换章连续双刷丰缘御三家：白天下雨刷蜥蜴王 + 巨沼怪，夜晚下雨刷火焰鸡 + 巨沼怪。',
      en: 'During Rain, stay in Ch.32 across day and night for Hoenn starters: Day+Rain farms Sceptilite + Swampertite, Night+Rain farms Blazikenite + Swampertite.'
    },
    39: {
      zh: '白雾带恰雷姆双刷凯罗斯 + 恰雷姆；夜雾同时带恰雷姆与诅咒娃娃时，引擎先判恰雷姆，待其出点待拾或双色齐后再判诅咒娃娃；下雪可切冰鬼护团体战。',
      en: 'Day+Fog with Medicham farms Pinsirite + Medichamite; on Night+Fog with Medicham + Banette, Medichamite rolls first until waiting on the ground or both colors are owned, then Banettite rolls. Snow opens Glalitite raid.'
    }
  };

  const MULTI_BERRY_NOTES = {
    1: {
      zh: '妙蛙花与水箭龟遇敌近翻倍，大针蜂仍保底 1.68%/轮；勿吃樱子果（御三家归零且大针蜂反降至 1.75%）。',
      en: 'Nearly doubles Venusaurite & Blastoisinite while keeping Beedrillite at 1.68%/loop; avoid Cheri Berry (zeroes starters and lowers Beedrillite to 1.75%).'
    },
    2: {
      zh: '喷火龙 X/Y 与水箭龟均为稀有种，雨夜双线遇敌近翻倍，总期望提升约 +84%。',
      en: 'Both Charizardite X/Y and Blastoisinite targets are Rare, lifting rainy-night total yield by ~+84%.'
    },
    33: {
      zh: '优先补齐大嘴娃瓶颈（+79%），总期望 +25%；若大嘴娃已双色毕业改单刷波士可多拉，可换吃樱子果（0.72% → 0.82%/轮）。',
      en: 'Boosts bottleneck Mawilite (+79%) and total yield (+25%); once both Mawilite colors are done, switch to Cheri Berry for solo Aggronite (0.72% → 0.82%/loop).'
    },
    18: {
      zh: '凯罗斯与飞天螳螂均为稀有种，双石同享 +78% 遇敌提升，单轮总期望 1.48% → 2.64%。',
      en: 'Both Pinsir and Scyther are Rare, giving a +78% lift to both stones (1.48% → 2.64%/loop total).'
    },
    5: {
      zh: '狩猎地带凯罗斯遇敌 +71%（0.63% → 1.08%/轮），且不影响宝可梦塔耿鬼 15 场拾取判定。',
      en: 'Boosts Safari Zone Pinsirite by +71% (0.63% → 1.08%/loop) without affecting Pokémon Tower Gengarite spot rolls.'
    },
    32: {
      zh: '丰缘三只御三家均为稀有种，白天/夜间下雨双线均提升约 +85%～+93%，夜间下雨总期望可达 1.00%/轮。',
      en: 'All three Hoenn starters are Rare (+85%–93% in both rainy windows; Night+Rain reaches 1.00%/loop total).'
    },
    39: {
      zh: '白雾吃蕉香果提速凯罗斯（0.42% → 0.79%/轮，+88%）；夜雾双巡逻不看遇敌种，无需吃遇敌果（可按需吃凰梨果/兰萨果）。',
      en: 'Use Nanab Berry on Day+Fog for Pinsirite (0.42% → 0.79%/loop, +88%); Night+Fog dual spots ignore wild species, so no encounter berry is needed.'
    }
  };

  // Exclude Ch.4 (strictly dominated by Ch.2) and Ch.8 (strictly dominated by Ch.1)
  const DOMINATED_CHAPTERS = new Set([4, 8]);
  const multiStoneRoutes = [];

  for (let ci = 0; ci < g.STORY.CHAPTERS.length; ci++) {
    const chNo = ci + 1;
    if (DOMINATED_CHAPTERS.has(chNo)) continue;
    const ch = g.STORY.CHAPTERS[ci];
    const reg = ch.reg || 'kanto';
    const routeSteps = (ch.steps || []).filter((s) => s.kind === 'route');

    const routes = [];
    let rIdx = 0;
    for (const st of ch.steps || []) {
      if (st.kind === 'route' && st.wild) {
        const Aa = {
          name: st.name,
          bg: st.bg,
          areas: st.areas,
          species: st.species,
          habitat: st.habitat,
          indoor: st.indoor,
          climate: st.climate,
          ch: ci,
          lv: st.lv || g.STORY.routeBand(ci, rIdx, routeSteps.length)
        };
        const isSafari = Boolean(g.Adventure.isSafari?.(Aa));
        const rawPool = isSafari ? [] : prepareRawPool(Aa, ci);
        routes.push({ st, isSafari, rawPool, wild: st.wild });
        rIdx++;
      }
    }

    const evalWindowDrops = (time, weather, berryKey) => {
      const active = new Map();
      const wildByTag = new Map();
      for (const { st, isSafari, rawPool, wild } of routes) {
        if (isSafari) continue;
        const effRows = normalizePool(rawPool, time, weather, berryKey);

        for (const drop of g.Mega.DROPS) {
          if (!matchesAt(drop.at, st.name, reg)) continue;
          if (!isDropCondActive(drop.when, time, weather)) continue;
          const encP = effRows.filter((row) => drop.fam.includes(row.id)).reduce((sum, r) => sum + r.ep, 0);
          if (encP <= 0) continue;
          const expDrop = encP * wild * drop.rate;
          const tag = drop.tag || drop.gem;
          wildByTag.set(tag, (wildByTag.get(tag) || 0) + expDrop);
          for (const key of [].concat(drop.gem)) {
            const sEntry = stoneEntries.get(key);
            const prev = active.get(key);
            const totalExp = (prev?.expDrop || 0) + expDrop;
            active.set(key, {
              key,
              megaId: sEntry?.megaId || 0,
              stoneZh: sEntry?.stoneZh || key,
              stoneEn: sEntry?.stoneEn || key,
              nameZh: sEntry?.nameZh || key,
              nameEn: sEntry?.nameEn || key,
              kind: 'wild',
              nodeZh: tZh(st.name),
              nodeEn: tEn(st.name),
              rate: drop.rate,
              encPct: Number((encP * 100).toFixed(2)),
              wildSlots: wild,
              expDrop: totalExp,
              expDropPct: Number((totalExp * 100).toFixed(2)),
              shared: Array.isArray(drop.gem),
              teamZh: null,
              teamEn: null
            });
          }
        }

        for (const sp of g.Mega.SPOTS) {
          if (sp.at !== `${reg}:${st.name}`) continue;
          if (!isDropCondActive(sp.when, time, weather)) continue;
          if (!active.has(sp.gem)) {
            const sEntry = stoneEntries.get(sp.gem);
            active.set(sp.gem, {
              key: sp.gem,
              megaId: sEntry?.megaId || 0,
              stoneZh: sEntry?.stoneZh || sp.gem,
              stoneEn: sEntry?.stoneEn || sp.gem,
              nameZh: sEntry?.nameZh || sp.gem,
              nameEn: sEntry?.nameEn || sp.gem,
              kind: 'spot',
              nodeZh: tZh(st.name),
              nodeEn: tEn(st.name),
              rate: g.Mega.SPOT_RATE,
              encPct: null,
              wildSlots: null,
              expDropPct: null,
              shared: false,
              teamZh: sp.team.map(monNameZh),
              teamEn: sp.team.map(monNameEn)
            });
          }
        }
      }
      const wildTotal = [...wildByTag.values()].reduce((s, v) => s + v, 0);
      return { active, wildTotal };
    };

    const comboMap = new Map();
    for (const time of MULTI_TIMES) {
      for (const weather of MULTI_WEATHERS) {
        const { active, wildTotal } = evalWindowDrops(time, weather, null);
        if (active.size >= 2) {
          const sig = [...active.keys()].sort().join(',');
          if (!comboMap.has(sig)) comboMap.set(sig, []);
          comboMap.get(sig).push({ time, weather, stones: [...active.values()], wildTotal });
        }
      }
    }

    if (!comboMap.size) continue;

    const formatCond = (times, weathers, isEn) => {
      const timeStr =
        times.length === MULTI_TIMES.length
          ? isEn ? 'Any time' : '全天'
          : times.map((x) => (isEn ? WEATHER_EN[x] : WEATHER_ZH[x])).join('/');
      const wStr =
        weathers.length === MULTI_WEATHERS.length
          ? isEn ? 'Any weather' : '任意天气'
          : weathers.length === MULTI_WEATHERS.length - 1
            ? isEn
              ? `Non-${WEATHER_EN[MULTI_WEATHERS.find((w) => !weathers.includes(w))]}`
              : `非${WEATHER_ZH[MULTI_WEATHERS.find((w) => !weathers.includes(w))]}`
            : weathers.map((x) => (isEn ? WEATHER_EN[x] : WEATHER_ZH[x])).join('/');
      return `${timeStr} · ${wStr}`;
    };

    const windows = [...comboMap.values()]
      .map((list) => {
        const times = [...new Set(list.map((x) => x.time))];
        const weathers = [...new Set(list.map((x) => x.weather))];
        const rep = list[0];
        const baseWildKeys = rep.stones.filter((s) => s.kind === 'wild').map((s) => s.key);
        let bestBerry = null;
        let bestEval = null;
        if (baseWildKeys.length > 0) {
          let bestTotal = rep.wildTotal;
          for (const b of BERRY_CANDIDATES) {
            const ev = evalWindowDrops(rep.time, rep.weather, b.key);
            const keepsAllWild = baseWildKeys.every((k) => ev.active.has(k));
            if (keepsAllWild && ev.wildTotal > bestTotal + 1e-6) {
              bestTotal = ev.wildTotal;
              bestBerry = b;
              bestEval = ev;
            }
          }
        }
        const stones = rep.stones.map(({ expDrop, ...rest }) => ({
          ...rest,
          berryExpDropPct:
            rest.kind === 'wild' && bestEval?.active.has(rest.key)
              ? bestEval.active.get(rest.key).expDropPct
              : null
        }));
        return {
          stoneCount: stones.length,
          anyTime: times.length === MULTI_TIMES.length,
          anyWeather: weathers.length === MULTI_WEATHERS.length,
          condZh: formatCond(times, weathers, false),
          condEn: formatCond(times, weathers, true),
          baseTotalDropPct: Number((rep.wildTotal * 100).toFixed(2)),
          berryKey: bestBerry?.key || null,
          berryTotalDropPct: bestEval ? Number((bestEval.wildTotal * 100).toFixed(2)) : null,
          stones
        };
      })
      .sort((a, b) => b.stoneCount - a.stoneCount || Number(b.anyWeather) - Number(a.anyWeather) || b.baseTotalDropPct - a.baseTotalDropPct);

    const primaryWin = windows.find((w) => w.berryKey) || windows[0];
    const recBerryMeta = primaryWin?.berryKey ? BERRY_META_BY_KEY[primaryWin.berryKey] : null;
    const berryNote = MULTI_BERRY_NOTES[chNo] || { zh: '', en: '' };
    const altBerry =
      chNo === 33
        ? { key: 'cheri-berry', zh: '樱子果', en: 'Cheri Berry', condZh: '单刷波士可多拉', condEn: 'Solo Aggronite' }
        : null;
    const recommendedBerry = {
      key: recBerryMeta?.key || null,
      zh: recBerryMeta?.zh || '无需遇敌果',
      en: recBerryMeta?.en || 'No encounter berry',
      effectZh: recBerryMeta?.effectZh || '仅巡逻判定',
      effectEn: recBerryMeta?.effectEn || 'Spot rolls only',
      rarity: recBerryMeta?.rarity || 'common',
      baseTotalDropPct: primaryWin?.baseTotalDropPct ?? 0,
      berryTotalDropPct: primaryWin?.berryTotalDropPct ?? null,
      liftPct:
        primaryWin?.berryTotalDropPct != null && primaryWin.baseTotalDropPct > 0
          ? Math.round(((primaryWin.berryTotalDropPct - primaryWin.baseTotalDropPct) / primaryWin.baseTotalDropPct) * 100)
          : 0,
      conditionalZh: chNo === 39 ? '仅白雾生效；夜雾无需' : '',
      conditionalEn: chNo === 39 ? 'Day+Fog only; none on Night+Fog' : '',
      alt: altBerry,
      noteZh: berryNote.zh,
      noteEn: berryNote.en
    };

    const chRaids = g.MegaChapters.RAIDS.filter(
      (r) => r.reg === reg && (ch.steps || []).some((st) => st.name === r.at[0])
    ).map((r) => {
      const sEntry = stoneEntries.get(r.key);
      return {
        key: r.key,
        megaId: r.mega,
        stoneZh: sEntry?.stoneZh || r.key,
        stoneEn: sEntry?.stoneEn || r.key,
        weatherZh: r.when ? WEATHER_ZH[r.when] || r.when : '无天气要求',
        weatherEn: r.when ? WEATHER_EN[r.when] || r.when : 'Any weather',
        nodeZh: tZh(r.at[0]),
        nodeEn: tEn(r.at[0])
      };
    });

    const wildBattles = routes.reduce((sum, r) => sum + r.wild, 0);
    const trainers = (ch.steps || []).filter((s) => s.kind === 'trainer' || s.kind === 'gym').length;
    const maxStones = Math.max(...windows.map((w) => w.stoneCount));
    const bestEase = Math.max(...windows.map((w) => (w.anyTime && w.anyWeather ? 3 : w.anyWeather ? 2 : 1)));
    const note = MULTI_NOTES[chNo] || { zh: '', en: '' };

    multiStoneRoutes.push({
      chapter: chNo,
      region: reg,
      regionZh: REGION_ZH[reg] || reg,
      regionEn: REGION_EN[reg] || reg,
      chapterNameZh: tZh(ch.name),
      chapterNameEn: tEn(ch.name),
      wildBattles,
      totalBattles: wildBattles + trainers,
      maxStones,
      bestEase,
      windows,
      recommendedBerry,
      chapterRaids: chRaids,
      noteZh: note.zh,
      noteEn: note.en
    });
  }

  multiStoneRoutes.sort(
    (a, b) => b.maxStones - a.maxStones || b.bestEase - a.bestEase || a.totalBattles - b.totalBattles || a.chapter - b.chapter
  );

  const payload = {
    generatedAt: new Date().toISOString(),
    gameVersion: metaRaw.gameVersion,
    build: metaRaw.build,
    counts: {
      totalForms: forms.length,
      regularMegas: stoneEntries.size,
      stoneSlots: stoneEntries.size * 2,
      legendRaids: legendRaids.length,
      supremeForms: forms.filter((f) => f.rarity === 'supreme').length,
      rareForms: forms.filter((f) => f.rarity === 'rare').length,
      uncommonForms: forms.filter((f) => f.rarity === 'uncommon').length,
      chapterRaids: chapterRaids.length,
      typeChanged: forms.filter((f) => f.typeChanged).length,
      statDrop: forms.filter((f) => f.hasStatDrop).length,
      moveDiff: forms.filter((f) => f.hasMoveDiff).length
    },
    mechanics: {
      rankMax: g.CONFIG.UNDERGROUND.RANK_MAX,
      rankCosts: [1, 2, 3, 4, 5],
      rankTotalGems: 15,
      rankStatBase: g.CONFIG.UNDERGROUND.RANK_STAT,
      rankXpBase: g.CONFIG.UNDERGROUND.RANK_XP,
      eliteOverFactor: g.CONFIG.ELITE.OVER,
      gemFuseTop: g.CONFIG.UNDERGROUND.GEM_FUSE_TOP,
      gemPrices: g.CONFIG.UNDERGROUND.GEM_PRICE,
      supremeGemInShop: false,
      supremeGemShopPrice: null,
      gemShopHours: g.CONFIG.UNDERGROUND.OFFER_HOURS,
      gemShopSlots: g.CONFIG.UNDERGROUND.OFFER,
      gemShopRerollBase: g.CONFIG.UNDERGROUND.REROLL,
      supremeGemTypes,
      geode4Bands,
      geodeStoneRate: g.CONFIG.UNDERGROUND.MEGA_STONES.RATE,
      geodeStoneKeys: g.CONFIG.UNDERGROUND.MEGA_STONES.KEYS,
      audiniteEggs: g.Mega.NURSE_EGGS,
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
    multiStoneRoutes,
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
