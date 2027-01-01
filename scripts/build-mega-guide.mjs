/**
 * 从本地离线引擎 (cache/app.js) 自动生成网站「超级进化」资料页数据源
 * 输出：site/docs/.vitepress/data/mega-guide.json
 */

import { buildMegaRules, matchesAt, readMegaApp } from './mega-rules.mjs';
import { extractMegaOfficial } from './mega-official.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(SITE_ROOT, '..');
const OUT_PATH = path.join(SITE_ROOT, 'docs', '.vitepress', 'data', 'mega-guide.json');
const POKEDEX_PATH = path.join(SITE_ROOT, 'docs', '.vitepress', 'data', 'pokedex-full.json');

// The secrets guide shares this verified source with the Mega and egg notes.
// Earlier guides retain their original price table and JSON shape.
export function dayCareProgress(build, pension) {
  if (!['facbf5cb7b', '8d943327fc'].includes(build)) return {};
  const { LEVELS, POINTS, SLOTS, INCUBATOR, SUPPORT } = pension;
  const unlocks = { slots: [], eggs: [], support: [] };
  LEVELS.forEach(([points, kind], index) => {
    unlocks[kind].push({ level: index + 2, points });
  });
  if (pension.SLOT_SHOP || unlocks.slots.length + 1 !== SLOTS || unlocks.eggs.length + 1 !== INCUBATOR ||
      unlocks.support.length + 1 !== SUPPORT) {
    throw new Error('Day Care slot progression does not match the verified capacities');
  }
  return { dayCare: { ...unlocks, xpMinutes: pension.CANDY_MIN, points: { ...POINTS } } };
}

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
  ash: '火山灰',
  psyche: '精神场地'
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
  ash: 'Volcanic Ash',
  psyche: 'Psychic Terrain'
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

// Probe a boss outside its current raid. Before the fix its frame stayed hidden
// even with an Elite III clear, unless it had already been claimed that day.
function canClaimRaidFrameLater({ Game, MegaRaid, LegendZones, EliteFrames }) {
  const id = MegaRaid.BOSSES.find(boss => !LegendZones.eliteShown(LegendZones.get(boss)));
  const lock = EliteFrames.locks[`el-${id}-3`];
  if (!lock || lock.elite !== id || lock.tier !== 3) throw new Error('Mega guide: missing Elite III frame');
  return Game.sandbox({ ...Game.S, elite: { [id]: { t: 3 } } }, () => !lock.hidden());
}

// Generate Tuesday data independently of stone sources and farming routes.
export function buildTuesdayRaids(g, { idsByBoss, pokemonById, monNameZh, monNameEn, moveMap, tZh, tEn }) {
  // --- 2. 8 Legendary Mega Raids (Tuesday Paris time) ---
  const legendRaidIds = [...g.MegaRaid.BOSSES];
  // BOSSES is a directory. Neither its order nor local preview dates identify a live boss.

  // A Mega battle uses full party slots even with a single ally. Game.maxHp
  // needs the zone context to avoid applying the overworld HP boost.
  const { TEAM_SIZE, ENEMY_HP_PER_ALLY, MAX_LEVEL } = g.CONFIG;
  const slotMultiplier = 1 + ENEMY_HP_PER_ALLY * (TEAM_SIZE - 1);
  const hpState = g.Game.freshState();
  const calcLegendHp = (id, tier, shiny) => {
    hpState.adv = { zone: { id, elite: tier, ...(shiny ? { chroma: 2 } : {}) } };
    return g.Game.sandbox(hpState, () => {
      const knobs = g.LegendZones.eliteKnobs(id, id, tier, shiny);
      return g.Game.maxHp({ id, level: MAX_LEVEL, rank: tier, elite: tier, foe: true, shiny,
        hpMult: slotMultiplier * knobs.hp });
    });
  };

  const legendRaids = legendRaidIds.map((foeId) => {
    const z = g.LegendZones.get(foeId);
    const mDex = g.Game.DEX[foeId];
    const bDex = g.Game.DEX[z.base];
    const zLabel = ZONE_LABELS[z.zone] || { zh: tZh(z.zone), en: tEn(z.zone) };
    const burstMove = moveMap.get(z.burst);
    const icon = RAID_ICONS[foeId] || { zh: '', en: '' };
    return {
      officialTips: idsByBoss[foeId].map(id => pokemonById[id]),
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
      weatherDamage: { ...g.WEATHER.damageOf(z) },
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
  return legendRaids;
}

// Full unlocks, one direct item roll. Resolve the item category only, before
// its contents, extra rolls or any per-run bonuses are applied.
export function buildSupremeGeodeBands({ FLOORS, LOOT: { BANDS, ITEMS } }) {
  function pool(index, guard) {
    let target = 0, total = 0;
    for (const item of ITEMS) {
      if (guard && !item.guard) continue;
      // The game selects the entire vector first. A zero in g stays zero.
      const weight = (guard && item.g ? item.g : item.w)[index];
      if (weight > 0) {
        total += weight;
        if (item.id === 'geode4') target += weight;
      }
    }
    // Drop floating-point summation noise from the displayed denominator.
    return { target, total: Number(total.toPrecision(15)), pct: total ? Number((100 * target / total).toFixed(3)) : 0 };
  }
  return BANDS.map((start, index) => {
    const end = (BANDS[index + 1] ?? FLOORS + 1) - 1;
    const wall = pool(index, false);
    const guard = pool(index, true);
    return {
      band: `${start}–${end}F`,
      wallWeight: wall.target, wallTotal: wall.total, wallPct: wall.pct,
      guardWeight: guard.target, guardTotal: guard.total, guardPct: guard.pct
    };
  });
}

export async function buildMegaGuide({ write = true, pokemon, types, inputRoot = REPO_ROOT } = {}) {
  const cacheDir = path.resolve(inputRoot, 'cache');
  const dataRoot = path.resolve(inputRoot, 'data');
  const appSrc = readMegaApp(cacheDir);
  const eng = await createEngine({ autoUpdate: false, cacheDir });
  const { g } = eng;
  g.Game.load();

  const metaRaw = JSON.parse(fs.readFileSync(path.join(dataRoot, 'meta.json'), 'utf8'));
  const { idsByBoss, pokemonById, ...official } = extractMegaOfficial(g, { appSrc, manifest: eng.manifest });
  if (metaRaw.gameVersion !== official.version || metaRaw.build !== official.build) {
    throw new Error('Mega guide: extracted data and verified engine build do not match');
  }
  const movesRaw = JSON.parse(fs.readFileSync(path.join(dataRoot, 'raw', 'moves.json'), 'utf8'));
  // Sync already has the current names and types. Standalone runs use the published index.
  const list = pokemon ?? JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8')).list;
  const typeLabels = types ?? JSON.parse(fs.readFileSync(path.join(SITE_ROOT, 'docs', '.vitepress', 'data', 'meta.json'), 'utf8')).types;
  const pdMap = new Map(list.map((p) => [p.id, p]));
  const moveMap = new Map(movesRaw.map((m) => [m.key, m]));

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
  const rules = buildMegaRules(g, { appSrc, types: typeLabels });
  const { coinPusher, stonePolicy, partyRules, spotPity, wildPity, geodePity, normalCapture } = rules;
  const sources = Object.values(rules.sourcesByKey).flat();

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
  const routeLabel = (route, isEn) => {
    const reg = (isEn ? REGION_EN : REGION_ZH)[route.region] || route.region;
    return `Ch.${route.chapter} ${reg} · ${isEn ? route.placeEn : route.placeZh}`;
  };
  const findWildLocations = (source) => source.locations.map(({ chapter, name, windows }) => {
    const route = chapterRoutes.find(r => r.chapter === chapter && r.node.name === name);
    const phases = directoryPhases.filter(phase => windows.some(w => w.phase.includes(phase)));
    const observedWeather = [...new Set(windows.flatMap(w => w.weather))];
    const types = [...new Set(windows.flatMap(w => w.rotation))];
    const label = (isEn) => {
      const conditions = [];
      if (phases.length === 2 && phases.includes('morning') && phases.includes('day')) {
        conditions.push(isEn ? 'daytime, including morning' : '白天（含早晨）');
      } else if (phases.length && phases.length < directoryPhases.length) {
        conditions.push(phases.map((phase) => phase === 'morning' ? (isEn ? 'Morning' : '早晨') : (isEn ? WEATHER_EN : WEATHER_ZH)[phase]).join(isEn ? ' or ' : '或'));
      }
      if (!observedWeather.includes('clear')) {
        conditions.push(observedWeather.map((weather) => (isEn ? WEATHER_EN : WEATHER_ZH)[weather] || weather).join(isEn ? ' or ' : '或'));
      }
      if (types.length) {
        const names = types.map((type) => (isEn ? typeLabels[type]?.en : typeLabels[type]?.zh) || type);
        conditions.push(isEn ? `${names.join(' or ')} rotation` : `${names.join('或')}属性轮换`);
      }
      return `${routeLabel(route, isEn)}${conditions.length ? (isEn ? ` (${conditions.join('; ')})` : `：${conditions.join('、')}`) : ''}`;
    };
    return { chapter, region: route.region, zh: label(false), en: label(true) };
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
      sources: rules.sourcesByKey[key],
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
  for (const source of sources.filter(s => s.channel === 'wild' && s.stoneKey === s.candidates[0])) {
    const keys = source.candidates;
    const drop = { fam: source.familyIds, when: source.conditions.when, rate: source.rate };
    const shared = keys.length > 1;
    const famZh = drop.fam.map(monNameZh).join(' / ');
    const famEn = drop.fam.map(monNameEn).join(' / ');
    const locations = findWildLocations(source);
    if (!locations.length) throw new Error(`No eligible chapter route for ${keys.join(', ')}`);
    const rateTxt = fmtPct(drop.rate);
    const sharedZh = shared ? '（X / Y 共享判定，命中后从未集齐候选中均分）' : '';
    const sharedEn = shared ? ' (shared roll for X & Y; picks evenly among incomplete stones)' : '';

    const p = source.pity;
    const zhText = p
      ? `通关卡洛斯联盟后，在下列路线击败符合条件的野生${famZh}。群战胜利后按敌人数逐次判定，首次出石即停止。基础掉率 ${rateTxt}${sharedZh}。第 ${p.firstBoost} 次起每次增加 ${p.step * 100} 个百分点。平均 ${p.expectedDefeats.toFixed(2)} 次，最迟第 ${p.guarantee} 次出石，出石后清零。`
      : `通关卡洛斯联盟后，在下列路线每击败一只符合条件的野生${famZh}，有 ${rateTxt} 概率掉落${sharedZh}。`;
    const enText = p
      ? `After the Kalos League, defeat eligible wild ${famEn} on these routes. Hordes roll once per foe after victory until a stone drops. Base chance: ${rateTxt}${sharedEn}. Add ${p.step * 100} percentage points per roll from roll ${p.firstBoost}. A stone drops after ${p.expectedDefeats.toFixed(2)} rolls on average, by roll ${p.guarantee} at the latest. A drop resets the counter.`
      : `After the Kalos League, each eligible wild ${famEn} defeated on these routes has a ${rateTxt} drop chance${sharedEn}.`;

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

  // 1c. Hidden spots: one discovery counter per stone, shared by both colors
  for (const source of sources.filter(s => s.channel === 'spot')) {
    const spot = { gem: source.stoneKey, when: source.conditions.when, team: source.team };
    const row = stoneEntries.get(spot.gem);
    if (!row) continue;
    pushUnique(row.categories, 'spot');
    const locations = chapterRoutes.filter(({ node, chapter }) => source.locations.some(l => l.chapter === chapter && l.name === node.name));
    if (!locations.length) throw new Error(`No chapter pickup route for ${spot.gem}`);
    for (const { region } of locations) pushUnique(row.regions, region);
    if (spot.when) row.weather = spot.when;
    const teamZh = spot.team.map(monNameZh).join(' + ');
    const teamEn = spot.team.map(monNameEn).join(' + ');
    const pZh = locations.map((route) => routeLabel(route, false)).join('、');
    const pEn = locations.map((route) => routeLabel(route, true)).join(' or ');
    const wZh = spot.when ? `（${WEATHER_ZH[spot.when] || spot.when}）` : '';
    const wEn = spot.when ? ` (${WEATHER_EN[spot.when] || spot.when})` : '';
    row.pickup = {
      placeZh: pZh, placeEn: pEn, teamZh, teamEn,
      whenZh: spot.when ? WEATHER_ZH[spot.when] : '不限时段和天气',
      whenEn: spot.when ? WEATHER_EN[spot.when] : 'Any time and weather'
    };
    const { after, step, guarantee, expectedChecks } = source.pity;
    const zhText = `通关卡洛斯联盟后，带上${teamZh}，在${pZh}${wZh}战斗。首次符合条件即可判定，之后同一颗石至少间隔 ${source.gap} 场战斗。前 ${after} 次有效判定的出现率为 ${fmtPct(source.rate)}，第 ${after + 1} 次起每次增加 ${step * 100} 个百分点。平均 ${expectedChecks.toFixed(2)} 次，最迟第 ${guarantee} 次出现拾取点。两色共用计数，出现时清零，待拾取期间只暂停这颗石的判定。`;
    const enText = `After the Kalos League, battle at ${pEn}${wEn} with ${teamEn}. The first eligible battle counts immediately. Later checks for this stone are at least ${source.gap} battles apart. The first ${after} checks have a ${fmtPct(source.rate)} chance each, rising by ${step * 100} percentage points per check from check ${after + 1}. A pickup appears after ${expectedChecks.toFixed(2)} checks on average and by check ${guarantee} at the latest. Both colors share a counter. It resets on spawn and pauses only for this stone until pickup.`;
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
    const rule = rules.chapterRaids.find(r => r.key === raid.key);
    const { dropRate, pity } = rule;

    chapterRaids.push({
      ...rule,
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
      row.shinySourcesZh.push(`通关卡洛斯联盟后，尚未持有异色石时，在 Ch.${chNo} ${placeZh}的开放时段击败可尔妮，必得异色石。无天气要求。`);
      row.shinySourcesEn.push(`After the Kalos League, defeat Korrina during a Ch.${chNo} ${placeEn} window for the missing shiny stone. Any weather.`);
    } else {
      row.dualRule = 'raid_boss_color';
      const wZh = raid.when ? WEATHER_ZH[raid.when] || raid.when : '';
      const wEn = raid.when ? WEATHER_EN[raid.when] || raid.when : '';
      const extraNoteZh = extraZh.length ? `（${extraZh.join('、')}仅同步天气，不开战）` : '';
      const extraNoteEn = extraEn.length ? ` (${extraEn.join(', ')} syncs weather only)` : '';
      const shiny = fmtPct(rule.bossColorRule.shinyBeforeNormal);
      for (const [color, curve] of Object.entries(pity)) {
        const normal = color === 'normal';
        row[`${color}SourcesZh`].push(`通关卡洛斯联盟后，在 Ch.${chNo} ${placeZh}（${wZh}）开放时段击败${normal ? '普通' : '异色'}首领${extraNoteZh}。只计缺少该色石时对该首领的同色胜场。前 ${curve.after} 胜掉率为 ${fmtPct(dropRate)}，第 ${curve.after + 1} 胜起每胜增加 ${curve.step * 100} 个百分点。平均 ${curve.expectedWins.toFixed(2)} 胜，最迟第 ${curve.guarantee} 胜获得。${normal ? '' : `未得普通石时首领有 ${shiny} 概率为异色，已有普通石后必为异色。`}`);
        row[`${color}SourcesEn`].push(`After the Kalos League, defeat the ${color} boss during a Ch.${chNo} ${placeEn} (${wEn}) window${extraNoteEn}. Only wins against this boss of the matching color count while the stone is missing. The first ${curve.after} wins have a ${fmtPct(dropRate)} drop chance each, rising by ${curve.step * 100} percentage point per win from win ${curve.after + 1}. The stone drops after ${curve.expectedWins.toFixed(2)} wins on average and by win ${curve.guarantee} at the latest.${normal ? '' : ` Shiny boss chance: ${shiny} before the normal stone, then 100%.`}`);
      }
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
    const zhText = `通关卡洛斯联盟后，开启地下 150 层起掉落的至尊晶洞。必得 1 枚至尊宝石，另有机会掉落超级石，三种候选中只抽未集齐的石头，概率均分。${geodePity
      ? `基础概率 ${fmtPct(geodePity.base)}，第 ${geodePity.firstBoost} 个起每个增加 ${geodePity.step * 100} 个百分点。三石共用计数，平均开 ${geodePity.expectedOpens.toFixed(2)} 个，最迟第 ${geodePity.guarantee} 个出石。`
      : `出石概率 ${fmtPct(geodeCfg.RATE)}。`}`;
    const enText = `After the Kalos League, open Supreme Geodes from floor 150+ for a guaranteed Supreme Gem and a bonus roll split evenly among incomplete stones in the three-stone pool. ${geodePity
      ? `Base chance: ${fmtPct(geodePity.base)}. Add ${geodePity.step * 100} percentage points per opening from geode ${geodePity.firstBoost}. All three share a counter: ${geodePity.expectedOpens.toFixed(2)} openings on average, guaranteed by geode ${geodePity.guarantee}.`
      : `Stone chance: ${fmtPct(geodeCfg.RATE)}.`}`;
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
      const count = coinPusher.eligibleThreshold.toLocaleString('en-US');
      const zhText = `通关卡洛斯联盟后，在密阿雷市游戏城玩推币机。每枚 ${coinPusher.cost} 代币，普通天降不计数。第 ${count} 枚有效币使石头进入中央展示位，推入有效奖槽才发奖。`;
      const enText = `After the Kalos League, use the Lumiose Game Corner Coin Pusher. Each drop costs ${coinPusher.cost} Coins. Regular sky drops do not count. Eligible drop ${count} queues the stone at center. Only a prize slot awards it.`;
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

  const legendRaids = buildTuesdayRaids(g, { idsByBoss, pokemonById, monNameZh, monNameEn, moveMap, tZh, tEn });

  // --- 3. All 50 Mega / Primal Forms (Stats, Types, Moves diff) ---
  const legendSet = new Set(legendRaids.map(raid => raid.foeId));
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
      shinyRegion: g.Game.shinyRegion(f.id),
      rarityIndex: g.Game.tierIndex(f.id),
      family: [...g.Game.familyOf(f.base)].map(id => ({ id, zh: monNameZh(id), en: monNameEn(id) })),
      familySlots: { extra: legendSet.has(f.id) ? 0 : g.Game.familyOf(f.base).reduce((n, id) => n + g.Mega.gemsFor(id).length, 0) },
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
  const claimFrameLater = canClaimRaidFrameLater(g);
  const collection = {
    frames: [
      {
        id: 'mega',
        nameZh: '超级进化相框',
        nameEn: 'Mega Evolution Frame',
        kindZh: '旋转超级石框',
        kindEn: 'Spinning Frame',
        condZh: '图鉴登记 40 种不同 Mega（50 选 40，普通或异色均可；放生不扣进度）',
        condEn: 'Register 40 different Megas in Pokédex (out of 50; normal or shiny; releasing keeps progress)'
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
        condZh: claimFrameLater
          ? '首次通关某位首领的精英 III 即可获得对应动态相框，无需在团体战当天打开相框页。'
          : '每只传说超级团体战首领首通精英 III 阶解锁对应动态相框',
        condEn: claimFrameLater
          ? 'Clear Elite III for a boss to earn its animated frame. You don’t need to open the Frames page on raid day.'
          : 'Clear Elite III for each of the 8 Legendary Mega Raid bosses to unlock its animated frame'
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

  const geode4Bands = buildSupremeGeodeBands(g.CONFIG.UNDERGROUND);

  // --- 5. Multi-Stone Farming Overlap Routes (computed from engine zone pools + DROPS + SPOTS + Chapter Raids) ---
  const MULTI_TIMES = ['day', 'night'];
  const MULTI_WEATHERS = ['clear', 'rain', 'sun', 'fog', 'storm', 'snow', 'gale', 'blizzard'];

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
  // Query active encounters for the selected window. Reconstructing inactive
  // weights from a different hour loses weather-specific additions.
  const normalizePool = (node, time, weather, berryKey) => {
    const pool = g.Adventure.zonePool(node, node.ch, false, { phase: time, weather: weather === 'clear' ? null : weather }, true);
    const active = pool.filter(r => r.on && r.pct > 0).map(r => ({ id: r.id, rawW: r.pct }));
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
      zh: '白天无天气限制，自然公园同节点可刷凯罗斯和巨钳螳螂，基础掉率均为 3%（注意关都狩猎地带不掉巨钳螳螂石）。',
      en: 'Daytime with any weather: National Park farms both Pinsirite and Scizorite (3% base rate each) on the same node (Kanto Safari Zone does not drop Scizorite).'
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
      zh: '提高御三家遇敌权重。樱子果会排除稀有种，不适合同刷。',
      en: 'Raises starter encounter weights. Cheri Berry excludes Rare species, so avoid it for this route.'
    },
    2: {
      zh: '雨夜可同时找小火龙和杰尼龟。X 和 Y 共享一次掉落判定，两种都未集齐时各分一半。',
      en: 'Look for Charmander and Squirtle on rainy nights. X and Y split one drop roll equally when both are incomplete.'
    },
    33: {
      zh: '同刷时优先提高大嘴娃的遇敌权重。只缺波士可多拉石时可换樱子果。',
      en: 'Prioritize Mawile encounters. Switch to Cheri Berry when only Aggronite is missing.'
    },
    18: {
      zh: '凯罗斯和飞天螳螂都是稀有种，蕉香果对两者都生效。',
      en: 'Nanab Berry boosts both Pinsir and Scyther because both are Rare.'
    },
    5: {
      zh: '提高凯罗斯遇敌权重，不影响耿鬼石拾取判定。',
      en: 'Boosts Pinsir encounters without changing Gengarite pickup checks.'
    },
    32: {
      zh: '蕉香果提高丰缘御三家的遇敌权重，雨天昼夜都适用。',
      en: 'Nanab Berry boosts Hoenn starter encounters by day and night in rain.'
    },
    39: {
      zh: '白天起雾时提高凯罗斯遇敌权重。夜间两处拾取判定都不看遇敌种类。',
      en: 'Boosts Pinsir in daytime fog. Neither nighttime pickup check depends on the species encountered.'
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
        routes.push({ st, isSafari, node: Aa, wild: st.wild });
        rIdx++;
      }
    }

    const evalWindowDrops = (time, weather, berryKey) => {
      const active = new Map();
      const wildByTag = new Map();
      for (const { st, isSafari, node, wild } of routes) {
        if (isSafari) continue;
        const effRows = normalizePool(node, time, weather, berryKey);

        for (const drop of g.Mega.DROPS) {
          if (!matchesAt(drop.at, st.name, reg)) continue;
          if (!isDropCondActive(drop.when, time, weather)) continue;
          const encP = effRows.filter((row) => drop.fam.includes(row.id)).reduce((sum, r) => sum + r.ep, 0);
          if (encP <= 0) continue;
          const keys = [].concat(drop.gem);
          // Compare equal sets of eligible encounters. One renewal of a shared
          // counter yields one stone, even when more than one stone is eligible.
          const yieldPerDefeat = wildPity ? 1 / wildPity[drop.rate].expectedDefeats : drop.rate;
          const expDrop = encP * wild * yieldPerDefeat;
          const tag = drop.tag || drop.gem;
          wildByTag.set(tag, (wildByTag.get(tag) || 0) + expDrop);
          for (const key of keys) {
            const sEntry = stoneEntries.get(key);
            const prev = active.get(key);
            // Per-stone estimates assume all candidates still lack a color.
            const totalExp = (prev?.expDrop || 0) + expDrop / keys.length;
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
      (r) => g.MegaChapters.chapterOf(r.key) === ci && r.reg === reg && (ch.steps || []).some((st) => st.name === r.at[0])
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
      ...dayCareProgress(official.build, g.CONFIG.PENSION),
      chapterWindowThreshold: g.CONFIG.MEGA_CHAPTER.EVENT,
      // Event path only. Natural rain/snow and individual Rowap effects can add hours.
      chapterWindowEffectivePct: Number((100 * g.CONFIG.MEGA_CHAPTER.EVENT / (1 + g.CONFIG.MEGA_CHAPTER.EVENT)).toFixed(2)),
      chapterDropRate: g.CONFIG.MEGA_CHAPTER.GEM,
      chapterShinyRate: g.CONFIG.MEGA_CHAPTER.SHINY,
      spotGap: g.Mega.SPOT_GAP,
      spotRate: g.Mega.SPOT_RATE,
      spotPity, wildPity, geodePity, official,
      sharedCandyFamily: forms.every(({ id, baseId }) => g.Game.candyFamily(id) === g.Game.candyFamily(baseId)),
      migrationZh: `旧档保留已有计数。若首领没有分色记录，普通石沿用该首领的历史总胜场，异色石取总胜场的 ${fmtPct(g.CONFIG.MEGA_CHAPTER.SHINY)}，向下取整。若定点石没有未出现次数，两色都没拿到才沿用该石的历史判定次数，缺记录按 0 次算。已有任一色（含使用中）则从 0 开始。待拾取的石头保留原色。`,
      migrationEn: `Old saves keep existing counters. If a boss has no color counters, normal starts at all past wins against that boss and shiny at ${fmtPct(g.CONFIG.MEGA_CHAPTER.SHINY)} of those wins, rounded down. A missing spot counter starts at the stone's past check count (or zero if absent) only if neither color is owned. Owning either color, including one in use, starts it at zero. Pending pickups keep their color.`,
      normalCapture,
      normalCaptureZh: normalCapture.pity
        ? '普通形态捕获战使用精英 I 的战斗参数。每胜投 1 球，基础捕获率 1%。失败须重打捕获战，成功后开放正式精英 I。同一首领的普通与异色分开累计，跨周保留。连续失败 250 球后，从第 251 球起每球增加 0.1 个百分点，最高 100%。'
        : normalCapture.stage === 7
        ? `普通形态有独立捕获战，使用精英 I 的战斗参数。每次获胜可投 ${normalCapture.ballsPerWin} 球，捕获率为 ${fmtPct(normalCapture.rate)}。捕获失败须重打独立捕获战，成功捕获后才开放精英 I。`
        : `每次战胜精英 I 可投 ${normalCapture.ballsPerWin} 球，捕获率为 ${fmtPct(normalCapture.rate)}。失败只记胜场，须再胜精英 I 才能重试。成功捕获才获得普通形态并解锁精英 II，不发超级石。`,
      normalCaptureEn: normalCapture.pity
        ? 'Win the separate normal-form capture battle (Elite I battle stats) for 1 throw at a base rate of 1%. Retry the capture battle after a miss. A successful catch unlocks Elite I. Each boss tracks regular and Shiny throws separately across weeks. Starting with throw 251, each throw adds 0.1 percentage points, up to 100%.'
        : normalCapture.stage === 7
        ? `The separate capture battle for the normal form uses Elite I stats. Each win gives ${normalCapture.ballsPerWin} throw at a ${fmtPct(normalCapture.rate)} catch rate. After a miss, win the capture battle again. Only a successful catch unlocks Elite I.`
        : `Each Elite I win gives ${normalCapture.ballsPerWin} throw at a ${fmtPct(normalCapture.rate)} catch rate. A miss counts as a win, but you must beat Elite I again to retry. Only a successful catch awards the normal form and unlocks Elite II. No Mega Stone is awarded.`,
      coinPusher, stonePolicy, partyRules,
      legendRewards: { ...g.CONFIG.MEGA_RAID.REWARDS },
      coinPusherCost: coinPusher.cost,
      coinPusherPity: coinPusher.eligibleThreshold,
      coinPusherCooldownMs: coinPusher.cooldownMs,
      // An empty sentinel keeps legacy readers from matching two undefined dates.
      firstRaidDate: '',
      shinyDexDenominators: { kanto: 146, johto: 94, hoenn: 125, sinnoh: 91, unova: 138, kalos: 66 }
    },
    stones: [...stoneEntries.values()],
    multiStoneRoutes,
    chapterRaids,
    legendRaids,
    forms,
    collection
  };

  if (!write) return payload;
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`✓ mega-guide.json (${kb} KB) — ${payload.counts.totalForms} forms, ${payload.counts.regularMegas} stones (${payload.counts.stoneSlots} slots), ${payload.counts.chapterRaids} chapter raids, ${payload.counts.legendRaids} legend raids`);
  return payload;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildMegaGuide();
}
