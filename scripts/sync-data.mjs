import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { buildMegaGuide } from './build-mega-guide.mjs';
import { buildHoneyTree } from './build-honey-tree.mjs';
import { createEngine, getCacheManifest } from '../../sim/core/engine.mjs';
import { buildHabitatQuests, createWildDirectory, staticEncounterWindows } from './pokedex-habitats.mjs';
import { buildFriendSafari } from './build-friend-safari.mjs';
import { enrichPokedex, plateName } from './pokedex-acquisition.mjs';
import { buildCasinoMilestones } from './casino-milestones.mjs';
import { checkTradeSource, tradeInfoFor, validateTradeEngine, marketSnapshot } from './reference-special.mjs';
import { buildDexRules, dexDayCare, dexLearnset, dexPowerNotes, validateBasculin } from './pokedex-rules.mjs';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';
import { buildTradeMarket } from './build-trade-market.mjs';


const referenceOnly = process.argv.includes('--reference-only');
// Full reference refresh (including the dictionary and bilingual tables) without importing simulation results.
const preserveRankings = process.argv.includes('--preserve-rankings');
if (referenceOnly && preserveRankings) {
  throw new Error('Choose either --reference-only or --preserve-rankings, not both.');
}
const referenceFiles = new Set([
  'pokemon-index.json', 'pokedex-grid.json', 'pokedex-full.json',
  'honey-tree.json', 'friend-safari.json', 'casino.json', 'mega-guide.json'
]);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');
const DATA_ROOT = path.resolve(SITE_ROOT, '..', 'data');
const OUT_DATA_DIR = path.join(SITE_ROOT, 'docs', '.vitepress', 'data');
const OUT_REF_DIR = path.join(SITE_ROOT, 'docs', 'reference');
const OUT_EN_REF_DIR = path.join(SITE_ROOT, 'docs', 'en', 'reference');

fs.mkdirSync(OUT_DATA_DIR, { recursive: true });
if (!referenceOnly) {
  fs.mkdirSync(OUT_REF_DIR, { recursive: true });
  fs.mkdirSync(OUT_EN_REF_DIR, { recursive: true });
}

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(DATA_ROOT, relPath), 'utf8'));
}

// Keep source-language keys intact; normalize only the Chinese display names.
function displayNameReplacer(key, value) {
  if (value === '負电拍拍' && (key === 'nameZh' || key === 'baseNameZh')) return '负电拍拍';
  return value;
}

function writeJson(filename, data) {
  if (referenceOnly && !referenceFiles.has(filename)) return;
  // Keep simulation provenance intact. A mixed reference must fail, not be relabeled.
  if (referenceFiles.has(filename) && data && typeof data === 'object' && !Array.isArray(data)) {
    if (('gameVersion' in data && data.gameVersion !== meta.gameVersion) ||
        ('build' in data && data.build !== meta.build)) {
      throw new Error(`Reference version mismatch in ${filename}: ${data.gameVersion}/${data.build}`);
    }
  }
  const dest = path.join(OUT_DATA_DIR, filename);
  const json = filename === 'friend-safari.json'
    ? JSON.stringify(data, displayNameReplacer, 2) + '\n'
    : JSON.stringify(data, displayNameReplacer);
  fs.writeFileSync(dest, json, 'utf8');
  const kb = (fs.statSync(dest).size / 1024).toFixed(1);
  console.log(`  ✓ ${filename} (${kb} KB)`);
}

console.log('同步攻略数据到 VitePress...');

// Verify the entire bundle and its manifest before loading it or writing any data.
const referenceApp = fs.readFileSync(path.join(SITE_ROOT, '..', 'cache', 'app.js'), 'utf8');
const manifest = getCacheManifest();
if (!manifest?.build || !manifest.appUrl) throw new Error('Incomplete reference manifest');
const dexReference = verifyReferenceBuild(referenceApp, manifest);
const modernForms = ['facbf5cb7b', '8d943327fc'].includes(dexReference.build);
const eng = await createEngine({ autoUpdate: false });
const g = eng.g;
g.Game.load();
const ST = g.STORY;

const i18nZhDict = g.I18N?.['zh-Hans'] || readJson('raw/i18n_zh_hans.json').dict || {};
const i18nEnDict = g.I18N?.en || {};
const i18nEnData = g.I18N_DATA?.en || {};
const zhToEnDict = {
  愤怒的暴鲤龙: 'Angry Gyarados',
  遥远的孤岛: 'Faraway Island',
  创始之殿: 'Hall of Origin',
  冠军之路: 'Victory Road',
  连接线: 'Link Cable',
  联系绳: 'Linking Cord',
  电力增幅器: 'Electirizer',
  熔岩增幅器: 'Magmarizer',
  锐利之牙: 'Razor Fang',
  锐利之爪: 'Razor Claw',
  护具: 'Protector',
  安抚之铃: 'Soothe Bell',
  金属膜: 'Metal Coat',
  龙之鳞片: 'Dragon Scale',
  冰之石: 'Ice Stone',
  光之石: 'Shiny Stone',
  暗之石: 'Dusk Stone',
  太阳之石: 'Sun Stone',
  日之石: 'Sun Stone',
  月亮之石: 'Moon Stone',
  月之石: 'Moon Stone',
  火之石: 'Fire Stone',
  水之石: 'Water Stone',
  雷之石: 'Thunder Stone',
  叶之石: 'Leaf Stone',
  王者之证: "King's Rock",
  秘密琥珀: 'Old Amber',
  羽毛化石: 'Plume Fossil'
};
for (const [fr, zh] of Object.entries(i18nZhDict)) {
  if (i18nEnDict[fr] && !zhToEnDict[zh]) zhToEnDict[zh] = i18nEnDict[fr];
}
const REGION_EN_MAP = { kanto: 'Kanto', johto: 'Johto', hoenn: 'Hoenn', sinnoh: 'Sinnoh', unova: 'Unova', kalos: 'Kalos' };
for (const [k, v] of Object.entries({ 关都: 'Kanto', 城都: 'Johto', 丰缘: 'Hoenn', 神奥: 'Sinnoh', 合众: 'Unova', 卡洛斯: 'Kalos' })) {
  zhToEnDict[k] = v;
}

const tZh = (s) => (s && i18nZhDict[s]) || s || '';
const tEn = (s) => (s && i18nEnDict[s]) || s || '';
const zh2en = (s) => {
  if (!s) return '';
  if (zhToEnDict[s]) return zhToEnDict[s];
  if (/^\d+(?:-\d+)?号道路$/.test(s)) return s.replace(/^(\d+(?:-\d+)?)号道路$/, 'Route $1');
  const m = s.match(/^(.+?)（(.+?)）$/);
  if (m && zhToEnDict[m[1]]) return `${zhToEnDict[m[1]]} (${zh2en(m[2])})`;
  return s;
};

const TYPE_EN_MAP = {
  normal: 'Normal',
  fire: 'Fire',
  water: 'Water',
  grass: 'Grass',
  electric: 'Electric',
  ice: 'Ice',
  fighting: 'Fighting',
  poison: 'Poison',
  ground: 'Ground',
  flying: 'Flying',
  psychic: 'Psychic',
  bug: 'Bug',
  rock: 'Rock',
  ghost: 'Ghost',
  dragon: 'Dragon',
  dark: 'Dark',
  steel: 'Steel',
  fairy: 'Fairy'
};

const meta = readJson('meta.json');
if (meta.build !== dexReference.build || meta.gameVersion !== dexReference.version ||
    eng.manifest.build !== dexReference.build || g.CONFIG.VERSION !== dexReference.version ||
    meta.sources?.appUrl !== manifest.appUrl) {
  throw new Error(`Extracted data ${meta.gameVersion}/${meta.build} does not match cached engine ${g.CONFIG.VERSION}/${eng.manifest.build} or its appUrl`);
}
checkTradeSource({ ...dexReference, sourceVersion: dexReference.version });
validateTradeEngine(g, dexReference.build, dexReference.sha256);
const { worldTrade } = tradeInfoFor(dexReference.version, dexReference.build, dexReference.sha256);
// The home page and the market share one separately published snapshot. Never
// overwrite it during reference sync, including when generating historical builds.
if (referenceFeatures(dexReference).tradeMarket && !isDeepStrictEqual(buildTradeMarket(g, dexReference.sha256), marketSnapshot(dexReference.build, dexReference.sha256))) {
  throw new Error('交易市场：当前引擎的规则或候选数据与共享快照不符，请重新核验。');
}
const typesRaw = readJson('raw/types.json');
const typeMap = {};
for (const [k, v] of Object.entries(typesRaw.types || {})) {
  typeMap[k] = { key: k, zh: v.zh, en: i18nEnDict[v.fr] || TYPE_EN_MAP[k] || k, color: v.color };
}

function cleanFormName(name) {
  if (!name) return '';
  return name
    .replace(/（([^（）]+)）（\1）/g, '（$1）')
    .replace(/^(.+?)（Méga\s*([XY])）$/i, '超级$1 $2')
    .replace(/^(.+?)（(?:Méga|超级)）$/i, '超级$1')
    .replace(/^(.+?)（Primo）$/i, '原始$1');
}

function cleanFormNameEn(name) {
  if (!name) return '';
  return name.replace(/\(([^()]+)\)\s*\(\1\)/g, '($1)');
}

const pokedexRaw = readJson('raw/pokedex.json');
const dexRules = buildDexRules(g, dexReference, pokedexRaw);
const basePokemon = new Map(pokedexRaw.filter((p) => p.id === p.num).map((p) => [p.id, p]));
const unownLabels = new Map(g.UNOWN.ids.map((id) => [id, g.UI.dexNo(id).slice(4)]));
const itemsRaw = readJson('raw/items.json');
const itemEnMap = {};
for (const it of itemsRaw) {
  const enVal = i18nEnData.items?.[it.key] || it.nameEn;
  if (it?.key) itemEnMap[it.key] = enVal || it.key;
  if (it?.nameZh && enVal && !/[\u4e00-\u9fff]/.test(enVal)) zhToEnDict[it.nameZh] = enVal;
}

const pokemonIndex = {};
for (const p of pokedexRaw) {
  let fullName =
    p.formZh && !p.nameZh.includes(p.formZh)
      ? `${p.nameZh}（${p.formZh}）`
      : p.nameZh;
  const baseNameZh = basePokemon.get(p.num).nameZh;
  const enBase = i18nEnData.pokemon?.[p.num]?.[0] || p.nameEn || p.nameZh;
  let formZh = p.formZh;
  let formEn = p.formFr ? tEn(p.formFr) : null;
  if (p.id === 49307) formEn = 'Poison';
  if (p.id === 49312) formEn = 'Rock';
  let fullNameEn =
    p.id === 90025
      ? 'Pikachu (Special)'
      : p.id === 90125
        ? 'Holiday Pikachu'
        : p.id === 90225
          ? 'Pikachu Illustrator'
          : p.id === 64601
          ? 'Black Kyurem'
          : p.id === 64602
            ? 'White Kyurem'
            : p.nameEn && !/[\u4e00-\u9fff]/.test(p.nameEn)
              ? p.nameEn
              : formEn && !enBase.includes(formEn)
                ? `${enBase} (${formEn})`
                : enBase;
  if (p.id === 49307) fullNameEn = 'Arceus (Poison)';
  if (p.id === 49312) fullNameEn = 'Arceus (Rock)';
  if (p.id === 17201) {
    fullName = '刺刺耳皮丘';
    fullNameEn = 'Spiky-eared Pichu';
    formZh = '刺刺耳';
    formEn = 'Spiky-eared';
  }
  if (g.FORMS?.isKalos?.(p.id) && p.id !== p.num) {
    formEn = fullNameEn.match(/\(([^()]+)\)$/)?.[1] || formEn;
  }
  if (p.id === 72001) fullNameEn = 'Hoopa Unbound';
  if (g.FORMS?.isMega?.(p.id)) {
    const tag = g.FORMS.tagOf(p.id);
    const suffix = tag === 'MX' || tag === 'MY' ? ` ${tag[1]}` : '';
    formZh = tag === 'P' ? '原始回归' : `超级进化${suffix}`;
    formEn = tag === 'P' ? 'Primal' : `Mega${suffix}`;
    fullName = `${tag === 'P' ? '原始' : '超级'}${baseNameZh}${suffix}`;
    fullNameEn = `${tag === 'P' ? 'Primal' : 'Mega'} ${enBase}${suffix}`;
  }
  if (unownLabels.has(p.id)) {
    formZh = formEn = unownLabels.get(p.id);
    fullName = `${baseNameZh.replace(/（A）$/, '')}（${formZh}）`;
    fullNameEn = `Unown (${formEn})`;
  }
  if (modernForms) {
    // These localized form names otherwise describe a status and a colour.
    if (p.id === 49307 || p.id === 49312) {
      formZh = typeMap[p.types[0]].zh;
      fullName = `${baseNameZh}（${formZh}）`;
    }
    // Keep distinct entries for #25 and #90025. Some localized form names
    // already contain the species name (Kyurem and Hoopa).
    if (p.id === 90025) fullName = '皮卡丘（特别个体）';
    if ([64601, 64602, 72001].includes(p.id)) fullName = g.Game.DEX[p.id].name;
  }
  fullNameEn = cleanFormNameEn(fullNameEn).replace(/^Kyurem \((Black Kyurem|White Kyurem)\)$/, '$1');
  if (p.nameZh && fullNameEn) zhToEnDict[cleanFormName(fullName)] = fullNameEn;

  const plateType = g.FORMS.plateOf(p.id);
  pokemonIndex[p.id] = {
    id: p.id,
    num: p.num,
    nameZh: cleanFormName(fullName),
    nameEn: fullNameEn,
    baseNameZh,
    baseNameEn: enBase,
    formZh: formZh || null,
    formEn: formEn || null,
    ...(plateType ? { plate: plateName(g, plateType) } : {}),
    types: p.types || [],
    typesZh: p.typesZh || [],
    bst: p.bst || 0,
    ...(p.unique && { unique: true }),
    ...(g.SPECIALS?.noShiny?.(p.id) && { noShiny: true }),
    legendary: Boolean(p.legendary),
    mythical: Boolean(p.mythical)
  };
}

function plateCondition(type) {
  const plate = pokemonIndex[g.FORMS.plateForm(type)].plate;
  const label = typeMap[type];
  return {
    zh: `消耗${plate.zh}后，阿尔宙斯永久改变形态，制裁光砾变为${label.zh}属性`,
    en: `Using the ${plate.en} consumes it and permanently changes Arceus’s form. Judgment becomes ${label.en}-type.`
  };
}

writeJson('meta.json', {
  gameVersion: meta.gameVersion,
  build: meta.build,
  extractedAt: meta.extractedAt,
  syncedAt: new Date().toISOString(),
  types: typeMap
});

writeJson('pokemon-index.json', pokemonIndex);
const honeyTree = referenceOnly ? buildHoneyTree(g, new Date(meta.extractedAt).getUTCFullYear()) : buildHoneyTree(g);
writeJson('honey-tree.json', honeyTree);
writeJson('friend-safari.json', buildFriendSafari(g));

const WHEN_COND_EN = {
  仅夜晚: 'Night only',
  仅白天: 'Day only',
  仅夜晚进化: 'Night evo',
  仅白天进化: 'Day evo',
  需雨天: 'Rain',
  需暴风雨: 'Storm',
  需雪天: 'Snow',
  需大晴天: 'Sunny',
  需沙暴: 'Sandstorm',
  需雨天或暴风雨或浓雾进化: 'Rain / Storm / Fog evo',
  '需雨/暴风雨/雾进化': 'Rain / Storm / Fog evo',
  仅春季: 'Spring only',
  仅夏季: 'Summer only',
  仅秋季: 'Autumn only',
  仅冬季: 'Winter only',
  游戏城: 'Game Corner',
  香袋: 'Sachet',
  泡沫奶油: 'Whipped Dream'
};

function translateWhenParensEn(inner) {
  return inner
    .split('/')
    .map((part) => WHEN_COND_EN[part.trim()] || part.trim())
    .join(' / ');
}

function translateRestrictedTagEn(tag) {
  const m = tag.match(/^(.+?)\(([^)]+)\)$/);
  if (!m) return cleanFormName(tag);
  const monZh = cleanFormName(m[1].trim());
  const monEn = zh2en(monZh);
  const condRaw = m[2].trim();
  const condEn = WHEN_COND_EN[condRaw] || translateWhenParensEn(condRaw);
  return `${monEn} (${condEn})`;
}

function translateSourceSegEn(seg) {
  if (/^Lv\.(\d+)进化$/.test(seg)) return seg.replace(/^Lv\.(\d+)进化$/, 'Evolves at Lv.$1');
  if (seg === '进化') return 'Evolution';
  if (seg === '初始御三家') return 'Starter';
  if (seg === '隐藏初始（按 Esc 领取）') return 'Hidden Starter (press Esc)';
  if (seg.startsWith('跨区进化(')) return seg.replace('跨区进化', 'Cross-region evo');
  if (seg.startsWith('Ch.70:化石(')) return 'Ch.70: Fossil (Plume Fossil)';

  // <place>野生（...）
  let m = seg.match(/^(.+?)野生(?:（(.+)）)?$/);
  if (m) {
    const placeEn = zh2en(m[1]);
    return m[2] ? `${placeEn} Wild (${translateWhenParensEn(m[2])})` : `${placeEn} Wild`;
  }
  // <place>定点遭遇 / <place>定点（...）
  m = seg.match(/^(.+?)定点遭遇$/);
  if (m) return `${zh2en(m[1])} Static Encounter`;
  m = seg.match(/^(.+?)定点（(.+)）$/);
  if (m) return `${zh2en(m[1])} Static (${translateWhenParensEn(m[2])})`;
  // <place> NPC 交换
  m = seg.match(/^(.+?)\s*NPC\s*交换$/);
  if (m) return `${zh2en(m[1])} NPC Trade`;
  // <place>游戏城兑换
  m = seg.match(/^(.+?)游戏城兑换$/);
  if (m) return `${zh2en(m[1])} Game Corner`;
  // <place>剧情赠送 / <place>赠送
  m = seg.match(/^(.+?)(?:剧情)?赠送$/);
  if (m) {
    const innerM = m[1].match(/^(.+?)（(.+?)）$/);
    if (innerM) return `${zh2en(innerM[1])} (${zh2en(innerM[2])}) Gift`;
    return `${zh2en(m[1])} Gift`;
  }
  // <place>所选化石
  m = seg.match(/^(.+?)所选化石$/);
  if (m) return `Fossil at ${zh2en(m[1])}`;
  // 红莲岛研究所复活（Ch.N ...）
  m = seg.match(/^(.+?)复活（(Ch\.\d+)\s+(.+?)）$/);
  if (m) {
    const lab = zh2en(m[1]);
    const chNo = m[2];
    const sub = m[3]
      .replace(/^(.+?)所选化石$/, (_, p) => `Fossil from ${zh2en(p)}`)
      .replace(/^(.+?)拾取(.+)$/, (_, p, it) => `${zh2en(it)} at ${zh2en(p)}`);
    return `${lab} Revive (${chNo} ${sub})`;
  }
  // <item>进化
  m = seg.match(/^(.+?)进化$/);
  if (m) return `Evolve via ${zh2en(m[1])}`;
  return zh2en(seg);
}

function translateSourceEn(src) {
  if (!src) return '';
  return src
    .split(' → ')
    .map((part) => {
      const m = part.match(/^(Ch\.\d+)\s+(.+)$/);
      if (m) return `${m[1]} ${translateSourceSegEn(m[2])}`;
      return translateSourceSegEn(part);
    })
    .join(' → ');
}

if (!referenceOnly && !preserveRankings) {
// 栏目 1A：全六地区联盟不切队 Top 10
const leaguesRaw = readJson('rankings/leagues_top10.json');
const cleanLeagueEntry = (regData) => ({
  ...regData,
  top10: (regData.top10 || []).map((t) => ({
    ...t,
    namesZh: (t.namesZh || []).map((nm, i) => pokemonIndex[t.ids?.[i]]?.nameZh || cleanFormName(nm))
  }))
});
const cleanLeagues = Array.isArray(leaguesRaw.leagues)
  ? leaguesRaw.leagues.map(cleanLeagueEntry)
  : Object.fromEntries(Object.entries(leaguesRaw.leagues || {}).map(([k, v]) => [k, cleanLeagueEntry(v)]));
writeJson('leagues.json', {
  gameVersion: leaguesRaw.gameVersion,
  build: leaguesRaw.build,
  baseline: leaguesRaw.baseline,
  leagues: cleanLeagues
});

// 栏目 1B：全五地区 84 章 × 御三家 × 化石 × 高门槛开关开荒数据（字典表 + 分支哈希去重压缩）
const chaptersPath = path.join(DATA_ROOT, 'rankings', 'chapters_guide.json');
const buddyOrdersPath = path.join(OUT_DATA_DIR, 'buddy-orders.json');
const buddyOrdersMap = fs.existsSync(buddyOrdersPath)
  ? JSON.parse(fs.readFileSync(buddyOrdersPath, 'utf8'))
  : {};
if (fs.existsSync(chaptersPath)) {
  const chRaw = JSON.parse(fs.readFileSync(chaptersPath, 'utf8'));
  const sourceDict = [];
  const sourceDictEn = [];
  const sourceIdxMap = new Map();
  const internSource = (s) => {
    const clean = cleanFormName(s || '');
    if (sourceIdxMap.has(clean)) return sourceIdxMap.get(clean);
    const idx = sourceDict.length;
    sourceDict.push(clean);
    sourceDictEn.push(translateSourceEn(clean));
    sourceIdxMap.set(clean, idx);
    return idx;
  };

  const buddyPool = [];
  const buddyIdxMap = new Map();
  const internBuddy = (bKey) => {
    const val = buddyOrdersMap[bKey];
    if (!val) return undefined;
    if (buddyIdxMap.has(bKey)) return buddyIdxMap.get(bKey);
    const idx = buddyPool.length;
    buddyPool.push(val);
    buddyIdxMap.set(bKey, idx);
    return idx;
  };

  const serializeTeam = (t, chapterNo) => {
    const lvArr = t.levels?.length ? t.levels : t.ids.map(() => t.level);
    const bKey = `${chapterNo}|${t.ids.join(',')}|${lvArr.join(',')}`;
    const bIdx = internBuddy(bKey);
    return {
    rank: t.rank,
    displayRank: t.displayRank,
    isTied: Boolean(t.isTied),
    ...(t.isLeagueDefault ? { isLeagueDefault: true, leagueChapterCount: t.leagueChapterCount } : {}),
    level: t.level,
    levels: t.levels,
    totalXp: t.totalXp,
    ids: t.ids,
    srcIdx: (t.sources || []).map(internSource),
    winRate: t.winRate,
    ...(t.lv100WinRate != null ? { lv100WinRate: t.lv100WinRate } : {}),
    avgTurns: t.avgTurns,
    easePenalty: t.easePenalty ?? 0,
    hasSeasonOrWeather: Boolean(t.hasSeasonOrWeather),
    isEasyObtain: Boolean(t.isEasyObtain),
    ...(t.restrictedTags?.length
      ? {
          restrictedTags: t.restrictedTags.map((tag) => {
            const m = tag.match(/^(.+?)\(([^)]+)\)$/);
            return m ? `${cleanFormName(m[1].trim())}(${m[2]})` : cleanFormName(tag);
          }),
          restrictedTagsEn: t.restrictedTags.map(translateRestrictedTagEn)
        }
      : {}),
    ...(bIdx != null ? { bIdx } : {}),
    ...(t.diff
      ? {
          diff: {
            k: t.diff.keptCount,
            c: t.diff.changedCount,
            f: Boolean(t.diff.isFirstChapter),
            s: t.diff.slotStatus,
            a: (t.diff.addedNames || []).map(cleanFormName),
            r: (t.diff.removedNames || []).map(cleanFormName)
          }
        }
      : {})
    };
  };

  const slimChapters = (chRaw.chapters || []).map((ch) => {
    const branchPool = [];
    const branchRef = {};
    const hashMap = new Map();

    for (const [bKey, bData] of Object.entries(ch.branches || {})) {
      const cleaned = {
        leaderZh: bData.leaderZh,
        leaderEn: zh2en(bData.leaderZh),
        leaderType: bData.leaderType,
        chapterCap: bData.chapterCap ?? ch.chapterCap,
        enemyMaxLv: bData.enemyMaxLv,
        enemyTeam: (bData.enemyTeam || []).map((f) => ({
          id: f.id,
          nameZh: cleanFormName(f.nameZh),
          nameEn: pokemonIndex[f.id]?.nameEn || cleanFormName(f.nameZh),
          level: f.level
        })),
        weaknesses: bData.weaknesses || [],
        legalPoolSize: bData.legalPoolSize,
        recommendedLevel: bData.recommendedLevel,
        minTotalXp: bData.minTotalXp,
        ...(bData.leagueDefaultTeam ? { leagueDefaultTeam: serializeTeam(bData.leagueDefaultTeam, ch.chapterNo) } : {}),
        teams: (bData.teams || []).map((t) => serializeTeam(t, ch.chapterNo))
      };
      const sig = JSON.stringify(cleaned);
      if (hashMap.has(sig)) {
        branchRef[bKey] = hashMap.get(sig);
      } else {
        const idx = branchPool.length;
        branchPool.push(cleaned);
        hashMap.set(sig, idx);
        branchRef[bKey] = idx;
      }
    }

    const routeParts = (ch.routeSummaryZh || '').split(' → ').map((p) => zh2en(p.trim()));
    return {
      chapterNo: ch.chapterNo,
      chapterCap: ch.chapterCap,
      region: ch.region,
      regionZh: ch.regionZh,
      regionEn: REGION_EN_MAP[ch.region] || ch.region,
      nameZh: ch.nameZh,
      nameEn: zh2en(ch.nameZh),
      routeSummaryZh: ch.routeSummaryZh,
      routeSummaryEn: routeParts.join(' → '),
      isLeague: ch.isLeague,
      isPostLeague: ch.isPostLeague,
      badgeZh: ch.badgeZh,
      badgeEn: ch.badgeZh ? zh2en(ch.badgeZh) : null,
      branchPool,
      branchRef
    };
  });

  writeJson('chapters.json', {
    generatedAt: chRaw.generatedAt,
    refinedAt: chRaw.refinedAt,
    gameVersion: chRaw.gameVersion,
    build: chRaw.build,
    rankingRule: chRaw.rankingRule,
    totalChapters: chRaw.totalChapters,
    regionMeta: chRaw.regionMeta || {},
    sourceDict,
    sourceDictEn,
    buddyPool,
    chapters: slimChapters
  });
}

// 栏目 2：刷钱与刷经验
const farmingPath = path.join(DATA_ROOT, 'rankings', 'farming_guide.json');
if (fs.existsSync(farmingPath)) {
  writeJson('farming.json', JSON.parse(fs.readFileSync(farmingPath, 'utf8')));
}

// 栏目 4：培育异色与进阶优先级
const priorityPath = path.join(DATA_ROOT, 'rankings', 'priority_guide.json');
if (fs.existsSync(priorityPath)) {
  writeJson('priority.json', JSON.parse(fs.readFileSync(priorityPath, 'utf8')));
}

// 栏目 5：各属性宝可梦强度一览
const typeTiersPath = path.join(DATA_ROOT, 'rankings', 'type_tiers.json');
if (fs.existsSync(typeTiersPath)) {
  writeJson('type-tiers.json', JSON.parse(fs.readFileSync(typeTiersPath, 'utf8')));
}

// 栏目 3A：零传说起步全神兽滚雪球路线
const snowballRaw = readJson('rankings/snowball_plan.json');
const mainSteps = snowballRaw.mainSnowball53.steps.map((s) => ({
  step: s.step,
  wave: s.wave,
  foeId: s.foeId,
  kind: s.kind,
  region: s.region,
  nameZh: s.nameZh,
  nameEn: pokemonIndex[s.foeId]?.nameEn || s.nameZh,
  prereqs: (s.prereqIds || s.prereqs || []).map((pid) => ({
    id: pid,
    nameZh: pokemonIndex[pid]?.nameZh || `#${pid}`,
    nameEn: pokemonIndex[pid]?.nameEn || `#${pid}`
  })),
  teamIds: s.teamIds,
  teamNamesZh: s.teamNamesZh,
  winRate: s.winRate,
  avgKo: s.avgKo,
  avgTurns: s.avgTurns,
  bossHp: s.bossHp
}));

function translateEliteLabelEn(lbl) {
  if (!lbl) return '';
  const barrier = lbl.match(/^高面板壁垒[：:]\s*(.+?)(?:（→\s*解锁精英\s*([IVX]+|\d+)）)?$/);
  if (barrier) {
    const mon = zh2en(barrier[1].trim());
    return `Stat Barrier · ${mon}${barrier[2] ? ` (→ Unlocks Elite ${barrier[2]})` : ''}`;
  }
  const m = lbl.match(/^(?:击败)?精英\s*([IVX]+|\d+)(?:\s*阶)?\s*(.+?)(?:（(.+?)）)?$/);
  if (m) {
    const tier = m[1];
    const mon = zh2en(m[2].trim());
    let extra = '';
    if (m[3]) {
      const inner = m[3].replace(/^→\s*/, '');
      const prefix = m[3].startsWith('→') ? '→ ' : '';
      const mapped = inner
        .replace('起源骑拉帝纳', 'Origin Giratina')
        .replace('暗黑酋雷姆', 'Black Kyurem')
        .replace('焰白酋雷姆', 'White Kyurem')
        .replace('解放胡帕', 'Hoopa Unbound');
      extra = ` (${prefix}${mapped === inner ? zh2en(inner) : mapped})`;
    }
    return `Elite ${tier} ${mon}${extra}`;
  }
  return zh2en(lbl);
}

const elitePrereqs = snowballRaw.eliteGatedStage.elitePrereqResults.map((e) => ({
  key: e.key,
  label: e.label,
  labelEn: translateEliteLabelEn(e.label),
  zid: e.zid,
  elite: e.elite,
  team: e.team,
  teamNamesZh: e.teamNamesZh,
  tiers: e.tiers
}));

const specialSteps = snowballRaw.eliteGatedStage.specialNormalSteps.map((s, idx) => ({
  step: mainSteps.length + 1 + idx,
  foeId: s.foeId,
  region: s.region,
  nameZh: s.nameZh,
  nameEn: pokemonIndex[s.foeId]?.nameEn || s.nameZh,
  teamIds: s.teamIds,
  teamNamesZh: s.teamNamesZh,
  winRate: s.winRate,
  bareWinRate: s.bareWinRate,
  minTierKey: s.minTierKey,
  tierLabel: s.tierLabel,
  tierLabelEn: s.tierLabelEn,
  prereqNote: s.prereqNote,
  prereqNoteEn: s.prereqNoteEn,
  avgKo: s.avgKo,
  avgTurns: s.avgTurns
}));

const altSnowballPath = path.join(OUT_DATA_DIR, 'snowball-alt.json');
const altSnowballRaw = fs.existsSync(altSnowballPath)
  ? JSON.parse(fs.readFileSync(altSnowballPath, 'utf8'))
  : null;
const altSnowball = altSnowballRaw
  ? {
      ...altSnowballRaw,
      labelEn:
        altSnowballRaw.labelEn ||
        `No Escavalier (All-Season · ${Math.max(0, ...(altSnowballRaw.mainSteps || []).map((s) => s.wave || 0))} Waves)`,
      noteEn:
        altSnowballRaw.noteEn ||
        'Zero seasonal Escavalier or quest-gated Pokémon required; the starter team is catchable year-round.'
    }
  : null;

const defaultMaxWave = Math.max(0, ...mainSteps.map((s) => s.wave));
const defaultPlan = {
  id: 'with-escavalier',
  label: `含骑士蜗牛（原版 ${defaultMaxWave} 波）`,
  labelEn: `With Escavalier (Original ${defaultMaxWave} Waves)`,
  note: '原版起步方案，骑士蜗牛为季节限定；若当前季节抓不到请切到全季节方案。',
  noteEn: 'Original starter plan. Escavalier is Autumn-exclusive; switch to the All-Season plan if out of season.',
  starters: {
    ids: snowballRaw.mainSnowball53.starterNonLegendIds,
    namesZh: snowballRaw.mainSnowball53.starterNonLegendNamesZh,
    minStepWinRate: snowballRaw.mainSnowball53.minStepWinRate
  },
  mainSteps,
  specialSteps
};

const plans = altSnowball ? [altSnowball, defaultPlan] : [defaultPlan];

writeJson('snowball.json', {
  gameVersion: snowballRaw.gameVersion,
  build: snowballRaw.build,
  rules: snowballRaw.rules,
  starters: defaultPlan.starters,
  mainSteps,
  elitePrereqs,
  specialSteps,
  plans
});

// 栏目 3B：全神兽单 Boss Top 10 速查与单队通刷参考
const legendsProg = readJson('rankings/legends_top10.json');
const legendsGlobal = readJson('rankings/legends_top10_global.json');
const universalRaw = readJson('rankings/universal_team.json');

const PROGRESS_NOTE_EN = {
  '关都全常规池（#1~#149，0 传说）': 'Kanto regular pool (#1-#149, 0 Legendaries)',
  '关都联盟后（#1~#149 + 三圣鸟）': 'Post-Kanto League (#1-#149 + Legendary Birds)',
  '关都全图鉴（#1~#150，含三圣鸟与超梦）': 'Full Kanto Dex (#1-#150, incl. Birds & Mewtwo)',
  '城都联盟后且集齐三圣兽（关都+城都常规 + 关都全神兽 + 游走三圣兽）': 'Post-Johto League & 3 Beasts (Kanto+Johto regular + Kanto Legendaries + 3 Beasts)',
  '城都联盟后解除隔离（关都+城都常规 + 关都全神兽 + 游走三圣兽）': 'Post-Johto League unlocked (Kanto+Johto regular + Kanto Legendaries + 3 Beasts)',
  '城都全图鉴（关都+城都全部含凤王、洛奇亚）': 'Full Johto Dex (Kanto+Johto incl. Ho-Oh & Lugia)',
  '丰缘联盟后解除隔离（前 3 地区常规 + 关都/城都神兽 + 拉帝双神）': 'Post-Hoenn League unlocked (Gen 1-3 regular + Kanto/Johto Legendaries + Lati@s)',
  '丰缘全图鉴（前 3 地区全部含烈空坐与代欧奇希斯）': 'Full Hoenn Dex (Gen 1-3 incl. Rayquaza & Deoxys)',
  '丰缘持极光船票后（前 3 地区 + 丰缘神兽，不含代欧奇希斯与基拉祈）': 'Hoenn with Aurora Ticket (Gen 1-3 + Hoenn Legendaries, excl. Deoxys & Jirachi)',
  '神奥联盟后解除隔离（前 4 地区常规 + 前 3 区全神兽 + 游走艾姆利多）': 'Post-Sinnoh League unlocked (Gen 1-4 regular + Gen 1-3 Legendaries + Roaming Mesprit)',
  '神奥集齐湖中三圣菇后（前 4 地区 + 三圣菇/席多蓝恩/雷吉奇卡斯/克雷色利亚）': 'Sinnoh after Lake Trio (Gen 1-4 + Lake Trio / Heatran / Regigigas / Cresselia)',
  '神奥集齐帝牙卢卡与帕路奇亚后（前 4 地区 + 时空双神等）': 'Sinnoh after Dialga & Palkia (Gen 1-4 + Creation Duo)',
  '神奥击败精英 I 骑拉帝纳获白金宝珠后（前 4 地区 + 骑拉帝纳等）': 'Sinnoh after Elite I Giratina & Griseous Orb (Gen 1-4 + Giratina)',
  '合众联盟与巨人洞窟后（全 5 地区 + 前 4 区神兽 + 三圣剑 + 龙卷云/雷电云化身）': 'Post-Unova League & Giant Chasm (All 5 regions + Gen 1-4 Legendaries + Swords of Justice + Tornadus/Thundurus)',
  '合众集齐莱希拉姆与捷克罗姆后（全 5 地区 + 双龙等）': 'Unova after Reshiram & Zekrom (All 5 regions + Tao Duo)',
  '合众拥有酋雷姆并击败对应精英 I 双龙后（全 5 地区 + 酋雷姆等）': 'Unova with Kyurem & Elite I Tao Duo cleared (All 5 regions + Kyurem)',
  '合众联盟后解除隔离（全 5 地区常规 + 前 4 地区全部神兽）': 'Post-Unova League unlocked (All 5 regions regular + Gen 1-4 Legendaries)',
  '合众击败精英盖诺赛克特获对应卡带后（全 5 地区 + 普通盖诺赛克特等）': 'Unova after Elite Genesect & Drive obtained (All 5 regions + Genesect)',
  '合众全图鉴（全 5 地区全部前置神兽，不含比克提尼与美洛耶塔）': 'Full Unova Dex (All Gen 1-5 prereq Legendaries, excl. Victini & Meloetta)',
  '合众集齐比克提尼与凯路迪欧后（全 5 地区 + 比克提尼/凯路迪欧等）': 'Unova after Victini & Keldeo (All 5 regions + Victini/Keldeo)',
  '合众拥有美洛耶塔（歌声形态）后（全 5 地区全部前置神兽）': 'Unova after Meloetta Aria Forme (All 5 regions + prereq Legendaries)',
  '合众集齐三圣剑后（全 5 地区 + 三圣剑 + 龙卷云/雷电云 + 莱希拉姆/捷克罗姆）': 'Unova after Swords of Justice (All 5 regions + Swords + Tornadus/Thundurus + Reshiram/Zekrom)',
  '合众集齐龙卷云与雷电云后（全 5 地区 + 化身二云/三圣剑/双龙等）': 'Unova after Tornadus & Thundurus (All 5 regions + Kami Trio/Swords/Tao Duo)',
  '合众持现形镜后（全 5 地区 + 对应前置化身神兽等）': 'Unova with Reveal Glass (All 5 regions + Incarnate Formes)',
  '神奥拥有克雷色利亚后（前 4 地区 + 艾姆利多 + 克雷色利亚）': 'Sinnoh after Cresselia (Gen 1-4 + Mesprit + Cresselia)',
  '神奥全图鉴（前 4 地区全部神兽，不含谢米）': 'Full Sinnoh Dex (Gen 1-4 Legendaries, excl. Shaymin)',
  '神奥拥有陆上谢米与葛拉西蒂亚花后（前 4 地区全部含陆上谢米）': 'Sinnoh with Shaymin Land Forme & Gracidea (Gen 1-4 incl. Shaymin Land)',
  '丰缘集齐固拉多与盖欧卡后（前 3 地区 + 固拉多/盖欧卡/三神柱/拉帝双神）': 'Hoenn after Groudon & Kyogre (Gen 1-3 + Groudon/Kyogre/Regis/Lati@s)'
};

function slimBoss(b) {
  return {
    key: b.key,
    kind: b.kind || 'zone',
    foeId: b.foeId,
    nameZh: b.nameZh,
    nameEn: pokemonIndex[b.foeId]?.nameEn || b.nameZh,
    region: b.region,
    regionZh: b.regionZh,
    regionEn: REGION_EN_MAP[b.region] || b.region,
    weather: b.weather || 'clear',
    when: b.when || null,
    progressNote: b.progressNote || '',
    progressNoteEn: PROGRESS_NOTE_EN[b.progressNote] || b.progressNote || '',
    legalPoolSize: b.legalPoolSize || 0,
    bossHp: b.bossHp || 0,
    top10: (b.top10 || []).map((t) => ({
      rank: t.rank,
      ids: t.ids,
      namesZh: t.namesZh,
      winRate: t.winRate,
      avgAlive: t.avgAlive ?? null,
      avgKo: t.avgKo ?? null,
      avgTurns: t.avgTurns
    }))
  };
}

function slimUniversalList(arr) {
  return (arr || []).map((x) => ({
    rank: x.rank,
    ids: x.ids,
    namesZh: x.namesZh,
    bossCount: x.bossCount,
    perfectCount: x.perfectCount,
    minWinRate: x.minWinRate,
    avgWinRate: x.avgWinRate,
    avgKo: x.avgKo,
    avgTurns: x.avgTurns
  }));
}

writeJson('legends-lookup.json', {
  gameVersion: legendsGlobal.gameVersion,
  build: legendsGlobal.build,
  progressionBaseline: legendsProg.baseline,
  globalBaseline: legendsGlobal.baseline,
  progressionBosses: legendsProg.bosses.map(slimBoss),
  globalBosses: legendsGlobal.bosses.map(slimBoss),
  universal: {
    johtoRoamTop5: slimUniversalList(universalRaw.johtoRoamTop5),
    allRoamTop5: slimUniversalList(universalRaw.allRoamTop5),
    allRoamNonLegendTop3: slimUniversalList(universalRaw.allRoamNonLegendTop3),
    universal60Top5: slimUniversalList(universalRaw.universal60Top5)
  }
});

}

// 基础参考手册：内置原始 JSON/法文转译为结构化中文 & 英文表格（支持地区分组与快捷筛选）
const REGION_ORDER = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos'];
const REGION_ZH_MAP = { kanto: '关都', johto: '城都', hoenn: '丰缘', sinnoh: '神奥', unova: '合众', kalos: '卡洛斯' };
const WEATHER_ZH_MAP = {
  clear: '晴朗',
  sun: '大晴天',
  rain: '下雨',
  storm: '雷暴',
  sand: '沙暴',
  snow: '下雪',
  ash: '火山灰',
  fog: '浓雾',
  breeze: '微风',
  gale: '强风',
  blizzard: '暴风雪'
};
const WEATHER_EN_MAP = {
  clear: 'Clear',
  sun: 'Sunny',
  rain: 'Rain',
  storm: 'Storm',
  sand: 'Sandstorm',
  snow: 'Snow',
  ash: 'Volcanic Ash',
  fog: 'Fog',
  breeze: 'Breeze',
  gale: 'Gale',
  blizzard: 'Blizzard'
};
const ITEM_COND_ZH_MAP = {
  auroraticket: '在对战塔商店兑换诞生之岛船票（需 40 层解锁，1,000 BP）',
  'adamant-orb': '在 Ch.51 / Ch.58 天冠山刷图掉落金刚宝珠（掉落率 5%，需集齐三湖神）',
  'lustrous-orb': '在 Ch.51 / Ch.58 天冠山刷图掉落白玉宝珠（掉落率 5%，需集齐三湖神）',
  'griseous-orb': '击败精英 I 阶骑拉帝纳获取白金宝珠（通关必得）',
  'prison-bottle': '击败精英 I 阶胡帕获取惩戒之壶（通关必得）',
  'light-stone': '在 Ch.70 古代城刷图掉落光明石（掉落率 5%）',
  'dark-stone': '在 Ch.70 古代城刷图掉落黑暗石（掉落率 5%）',
  'douse-drive': '击败精英 II 阶盖诺赛克特获取水流卡带（通关必得）',
  'shock-drive': '击败精英 III 阶盖诺赛克特获取闪电卡带（通关必得）',
  'burn-drive': '击败精英 I 阶盖诺赛克特获取火焰卡带（通关必得）',
  'chill-drive': '击败精英 IV 阶盖诺赛克特获取冰冻卡带（通关必得）',
  'reveal-glass': '在 Ch.84 14 号道路刷图掉落现形镜（掉落率 10%，需拥有土地云）',
  gracidea: '白天携带谢米前往 Ch.50 花苑花田获取葛拉西蒂亚花（掉落率 100%）'
};
const ITEM_COND_EN_MAP = {
  auroraticket: 'Redeem Aurora Ticket at Battle Tower Shop (Floor 40, 1,000 BP)',
  'adamant-orb': 'Drop Adamant Orb at Ch.51 / Ch.58 Mt. Coronet (5% rate, requires Lake Trio)',
  'lustrous-orb': 'Drop Lustrous Orb at Ch.51 / Ch.58 Mt. Coronet (5% rate, requires Lake Trio)',
  'griseous-orb': 'Defeat Elite I Giratina for Griseous Orb (guaranteed)',
  'prison-bottle': 'Defeat Elite I Hoopa for the Prison Bottle (guaranteed)',
  'light-stone': 'Drop Light Stone at Ch.70 Relic Castle (5% rate)',
  'dark-stone': 'Drop Dark Stone at Ch.70 Relic Castle (5% rate)',
  'douse-drive': 'Defeat Elite II Genesect for Douse Drive (guaranteed)',
  'shock-drive': 'Defeat Elite III Genesect for Shock Drive (guaranteed)',
  'burn-drive': 'Defeat Elite I Genesect for Burn Drive (guaranteed)',
  'chill-drive': 'Defeat Elite IV Genesect for Chill Drive (guaranteed)',
  'reveal-glass': 'Drop Reveal Glass at Ch.84 Route 14 (10% rate, requires Landorus)',
  gracidea: 'Bring Shaymin to Ch.50 Floaroma Meadow in daytime for Gracidea (100%)'
};
const MOVES_ZH_MAP = {
  overheat: '过热',
  'hydro-pump': '水炮',
  blizzard: '暴风雪',
  'air-slash': '空气斩',
  'leaf-storm': '飞叶风暴',
  'freeze-shock': '冰冻伏特',
  'fusion-bolt': '交错闪电',
  'ice-burn': '极寒冷焰',
  'fusion-flare': '交错火焰'
};
const MOVES_EN_MAP = {
  overheat: 'Overheat',
  'hydro-pump': 'Hydro Pump',
  blizzard: 'Blizzard',
  'air-slash': 'Air Slash',
  'leaf-storm': 'Leaf Storm',
  'freeze-shock': 'Freeze Shock',
  'fusion-bolt': 'Fusion Bolt',
  'ice-burn': 'Ice Burn',
  'fusion-flare': 'Fusion Flare'
};
const SEASON_ZH_MAP = { summer: '夏季', autumn: '秋季', winter: '冬季' };
const SEASON_EN_MAP = { summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
const DRIVE_ZH_MAP = {
  'douse-drive': '水流卡带',
  'shock-drive': '闪电卡带',
  'burn-drive': '火焰卡带',
  'chill-drive': '冰冻卡带'
};
const DRIVE_EN_MAP = {
  'douse-drive': 'Douse Drive',
  'shock-drive': 'Shock Drive',
  'burn-drive': 'Burn Drive',
  'chill-drive': 'Chill Drive'
};
const ROMAN_MAP = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
const pokeNameById = (id) => pokemonIndex[id]?.nameZh || `#${id}`;
const pokeNameEnById = (id) => pokemonIndex[id]?.nameEn || `#${id}`;

const percent = (rate) => `${+(rate * 100).toFixed(4)}%`;
const itemNameZh = (key) => g.I18N_DATA['zh-Hans'].items[key] || tZh(key);
const formatWhen = (when, isEn) => {
  if (when === 'day') return isEn ? 'Daytime' : '白天';
  if (when === 'night') return isEn ? 'Nighttime' : '夜晚';
  return (isEn ? WEATHER_EN_MAP : WEATHER_ZH_MAP)[when];
};

// Use the same rules and localized descriptions for both views, without reading a previous dex.
const megaGuide = await buildMegaGuide({ write: false, pokemon: Object.values(pokemonIndex), types: typeMap });
if (referenceOnly) megaGuide.generatedAt = meta.extractedAt;
const { official } = megaGuide.mechanics;
if (megaGuide.gameVersion !== dexReference.version || megaGuide.build !== dexReference.build ||
    official?.version !== dexReference.version || official?.build !== dexReference.build) {
  throw new Error('Mega guide, official tips and Pokédex must use the same reference build');
}

function buildMegaInfo() {
  const info = new Map();
  for (const stone of megaGuide.stones) {
    const { key, megaId, stoneZh, stoneEn, sources } = stone;
    // The guide renders wildLocations in its own table; the dex only displays the two source lists.
    const sourcesZh = [...new Set([...stone.normalSourcesZh, ...stone.shinySourcesZh]), ...stone.wildLocations.map(l => l.zh)];
    const sourcesEn = [...new Set([...stone.normalSourcesEn, ...stone.shinySourcesEn]), ...stone.wildLocations.map(l => l.en)];
    if (!sources.length || !sourcesZh.length || sourcesZh.length !== sourcesEn.length) {
      throw new Error(`Incomplete Mega Stone sources: ${key}`);
    }
    info.set(megaId, { stoneKey: key, stoneZh, stoneEn, sources, sourcesZh, sourcesEn });
  }

  // Raid icons are not stones. A victory grants one throw, not a guaranteed Pokémon.
  const raidIcons = {
    71501: ['超梦进化石 X', 'Mewtwonite X'],
    71502: ['超梦进化石 Y', 'Mewtwonite Y'],
    73801: ['拉帝亚斯进化石', 'Latiasite'],
    73811: ['拉帝欧斯进化石', 'Latiosite'],
    73821: ['靛蓝色宝珠', 'Blue Orb'],
    73831: ['朱红色宝珠', 'Red Orb'],
    73841: ['陨石', 'Meteorite'],
    77191: ['蒂安希进化石', 'Diancite']
  };
  const capture = megaGuide.mechanics.normalCapture;
  const separate = capture.stage === 7;
  const tier = ROMAN_MAP[separate ? capture.battleTier : capture.tier];
  const retry = ROMAN_MAP[capture.retryTier];
  const rate = capture.rate * 100;
  if (!tier || separate !== (g.CONFIG.MEGA_RAID.REWARDS[1] === 'gem') || capture.ballsPerWin !== 1 ||
      capture.rate !== g.CONFIG.ELITE.CHROMA.CATCH || (separate ? capture.unlocksTier !== 1 : !retry)) {
    throw new Error('Unexpected Legendary Mega Raid capture rules');
  }
  const captureZh = capture.pity ? megaGuide.mechanics.normalCaptureZh : separate
    ? `先打普通形态捕获战（使用精英 ${tier} 的战斗参数）。胜利后投 1 球，捕获率为 ${rate}%。失败须重打捕获战，成功后才开放正式精英 I。`
    : `击败精英 ${tier} 后投 1 球，普通形态捕获率为 ${rate}%。捕获失败须重新击败精英 ${retry}。`;
  const captureEn = capture.pity ? megaGuide.mechanics.normalCaptureEn : separate
    ? `Win the separate normal-form capture battle (Elite ${tier} battle stats) for one throw with a ${rate}% catch rate. Retry the capture battle after a miss. Only a successful catch unlocks Elite I.`
    : `Defeat Elite ${tier} for one throw with a ${rate}% chance to catch the normal form. If it escapes, defeat Elite ${retry} again.`;
  for (const id of g.Mega.legendMegas()) {
    const zone = g.MegaRaid.zone(id);
    const [stoneZh, stoneEn] = raidIcons[id];
    info.set(id, {
      stoneZh, stoneEn, raid: true, normalCapture: capture,
      sourcesZh: [`通关卡洛斯联盟并拥有${pokeNameById(zone.base)}。巴黎时间周二，若活动页显示该首领，可在${tZh(zone.zone)}参加传说超级团体战。${captureZh}击败精英 V 后解锁异色捕获战。`],
      sourcesEn: [`Clear the Kalos League and own ${pokeNameEnById(zone.base)}. On Tuesday (Paris time), check the event page for this boss before joining the Legendary Mega Raid at ${tEn(zone.zone)}. ${captureEn} Defeat Elite V to unlock the Shiny capture battle.`]
    });
  }
  return info;
}

const megaInfoById = buildMegaInfo();

const formNotes = new Map([
  [412, ['草木蓑衣在卡洛斯可直接遇到。在神奥，只在当天的甜甜蜜树出现，蓑衣取决于树所在的地形。', 'Plant Cloak is found in the wild in Kalos. In Sinnoh, the daily Honey Tree location determines the cloak.']],
  [41201, ['仅当神奥的甜甜蜜树轮换到 Ch.51 206号道路或 Ch.54 211号道路时，才能遇到野生砂土蓑衣结草儿。', 'Wild Sandy Cloak Burmy appear only when the Sinnoh Honey Tree is on Ch.51 Route 206 or Ch.54 Route 211.']],
  [41202, ['仅当神奥的甜甜蜜树轮换到 Ch.51 互动广场时，才能遇到野生垃圾蓑衣结草儿。', 'Wild Trash Cloak Burmy appear only when the Sinnoh Honey Tree is in Ch.51 Amity Square.']],
  [17201, [
    '皮卡丘或雷丘在培育屋产下的皮丘蛋有 1% 概率孵出刺刺耳皮丘，不可再孵蛋。单存档限持有 1 只且不可在线交易；重复孵出的刺刺耳皮丘蛋会转为家族经验。',
    'Pichu eggs laid by Pikachu or Raichu at Day Care have a 1% chance to hatch Spiky-eared Pichu, which cannot breed. Limited to 1 per save and untradeable online; duplicate Spiky-eared Pichu eggs convert into family XP.'
  ]],
  [42101, ['Ch.84 12号道路大晴天野生出现。樱花儿蛋在培育屋大晴天孵化时也会获得此形态。', 'Wild at Ch.84 Route 12 in sunny weather. Cherrim eggs also hatch in this form in sunny weather at Day Care.']],
  [52101, ['高傲雉鸡的雌性形态：野生遭遇、培育屋孵蛋与咕咕鸽 Lv.32 进化时均有 50% 概率获得。', 'Female form of Unfezant: 50% chance in wild encounters, hatching at Day Care, and evolving Tranquill at Lv.32.']],
  [55001, dexRules.target
    ? ['清晨和白天遇到蓝条纹，夜晚遇到红条纹。洞窟内也按时段区分。', 'Blue stripes appear in the morning and daytime, red stripes at night. This also applies in caves.']
    : ['蓝条纹形态的出没时段因地点而异，室内不受昼夜限制。', 'Blue-Striped encounters vary by location. Indoor encounters have no time restriction.']],
  [55501, ['Ch.70 荒野名胜区沙暴天气野生出现。', 'Wild at Ch.70 Desert Resort during sandstorms.']],
  [59201, ['轻飘飘的雌性形态：野生遭遇与培育屋孵蛋均有 50% 概率获得，Lv.40 进化为雌性胖嘟嘟。', 'Female form of Frillish: 50% chance in wild encounters and hatching at Day Care; evolves into female Jellicent at Lv.40.']],
  [59301, ['胖嘟嘟的雌性形态：由雌性轻飘飘 Lv.40 进化，或野生遭遇/孵蛋 50% 概率获得。', 'Female form of Jellicent: evolves from female Frillish at Lv.40, or 50% chance in wild encounters / hatching.']],
  [66801, ['火炎狮的雌性形态：野生遭遇、培育屋孵蛋与小狮狮 Lv.35 进化时均有 50% 概率获得。', 'Female form of Pyroar: 50% chance in wild encounters, hatching at Day Care, and evolving Litleo at Lv.35.']],
  [67801, ['妙喵 Lv.25 进化的雌性外观分支，由个体决定。', 'Female appearance branch of Espurr evolution at Lv.25, determined by the individual Pokémon.']],
  [68101, ['双剑鞘使用觉醒之石进化为刀剑形态。暗之石进化为盾牌形态。', 'Use a Dawn Stone on Doublade for Blade Forme, or a Dusk Stone for Shield Forme.']],
  [72001, ['拥有胡帕并击败精英 I 阶胡帕获得惩戒之壶后，在奇楠市解锁独立传说捕获战。', 'Own Hoopa and obtain the Prison Bottle by defeating Elite I Hoopa to unlock a separate legendary encounter in Kiloude City.']]
]);

if (dexRules.target) formNotes.set(550, formNotes.get(55001));

// Since v0.6.22 the engine reads the Vivillon region from the save, not the time-zone argument.
const vivillonPatterns = new Map();
for (const [zone, tz, zh, en] of [
  ['cn', 'Asia/Shanghai', '中国大陆', 'Mainland China'],
  ['east', 'Asia/Tokyo', '东亚（含港澳）', 'East Asia (including Hong Kong and Macau)'],
  ['am', 'America/New_York', '美洲', 'Americas'],
  ['sea', 'Asia/Singapore', '东南亚、大洋洲及台湾', 'Southeast Asia, Oceania and Taiwan'],
  ['eu', 'Europe/Paris', '其他时区', 'Other time zones']
]) {
  const readPool = () => g.FORMS.vivillonPool(tz).map((id) => ({ id, tier: g.FORMS.vivillonTier(id, tz) }));
  const pool = g.FORMS.vivillonZone
    ? g.Game.sandbox({ vivz: { z: zone, at: g.Game.time() } }, readPool)
    : readPool();
  for (const { id, tier } of pool) {
    const weight = [0.6, 0.3, 0.1][tier];
    if (!weight || vivillonPatterns.has(id)) throw new Error(`Invalid Vivillon pattern ${id} in ${zone}`);
    const count = pool.filter((other) => other.tier === tier).length;
    vivillonPatterns.set(id, { zh, en, rate: percent(weight / count) });
  }
}
const raidVivillon = g.Raids.RAID_FORMS[666];
// A wish for the base ID is not a wish for that particular pattern.
const patternWishes = new Map();
if (worldTrade.formWishes) {
  for (const id of vivillonPatterns.keys()) {
    patternWishes.set(id, id === 666
      ? [`愿望单选本体 #666 时，报价会从 ${vivillonPatterns.size} 种常规花纹中随机选一种。`,
         `A wish for base #666 yields a random offer from the ${vivillonPatterns.size} regular patterns.`]
      : [`在愿望单中选 #${id} 可指定此花纹。`, `Select #${id} on the wish list to request this pattern.`]);
  }
}
for (const id of g.FORMS.formsOf(666)) {
  if (raidVivillon.includes(id)) {
    formNotes.set(id, ['普通团体战轮换限定花纹。', 'Pattern exclusive to rotating regular raids.']);
    continue;
  }
  const pattern = vivillonPatterns.get(id);
  if (!pattern) throw new Error(`Missing Vivillon region for pattern ${id}`);
  const { zh, en, rate } = pattern;
  formNotes.set(id, [
    `世界分区为${zh}时，野生彩粉蝶或粉蝶蛹 Lv.12 进化有 ${rate} 概率获得此花纹。进化不受朋友狩猎轮换限制。首次遇到彩粉蝶时按设备时区绑定分区，每 30 天最多变更 1 次。其他分区可通过交换获得。`,
    `In the ${en} world region, wild Vivillon and Spewpa evolving at Lv.12 have a ${rate} chance of this pattern. Evolution is independent of the Friend Safari rotation. Your device time zone sets the region on first encounter; it can change once every 30 days. Trade for patterns from other regions.`
  ]);
}
const flavorZh = { atk: '辣', def: '酸', spa: '涩', spd: '苦', spe: '甜' };
const trimPairs = new Map();
for (const [like, dislikes] of Object.entries(g.CONFIG.FURFROU_TRIMS)) {
  for (const [dislike, id] of Object.entries(dislikes)) {
    if (!trimPairs.has(id)) trimPairs.set(id, []);
    trimPairs.get(id).push([like, dislike]);
  }
}
for (const [id, pairs] of trimPairs) {
  const flavors = g.CONFIG.TASTES.FLAVORS;
  formNotes.set(id, [
    `在 Ch.87 5号道路捕获多丽米亚后喂能量方块，最高喜爱口味 / 讨厌口味组合为 ${pairs.map(([like, dislike]) => `${flavorZh[like]} / ${flavorZh[dislike]}`).join('、')} 时切换为此造型。`,
    `Catch Furfrou on Ch.87 Route 5 and feed it Pokéblocks until its dominant liked / disliked flavor pair is ${pairs.map(([like, dislike]) => `${flavors[like]} / ${flavors[dislike]}`).join(' or ')} to change to this trim.`
  ]);
}
for (const { id, slug } of g.FORMS.LIST) {
  if (/^(flabebe|floette|florges)-/.test(slug || '')) {
    const colors = {
      yellow: ['Ch.86 4号道路', 'Ch.86 Route 4'],
      orange: ['Ch.87 7号道路', 'Ch.87 Route 7'],
      blue: ['Ch.87 7号道路（雨天）', 'Ch.87 Route 7 (rain)'],
      white: ['Ch.87 7号道路', 'Ch.87 Route 7']
    };
    const [zh, en] = colors[slug.split('-').at(-1)];
    formNotes.set(id, [
      `对应颜色的花蓓蓓在${zh}出现，Lv.19 进化为同色花叶蒂，再使用光之石进化为同色花洁夫人。培育屋孵蛋继承颜色。`,
      `Matching-color Flabébé is found at ${en}, evolves at Lv.19 into Floette and with a Shiny Stone into Florges. Eggs inherit the flower color.`
    ]);
  } else if (/^(pumpkaboo|gourgeist)-/.test(slug || '')) {
    formNotes.set(id, ['夜晚在 Ch.93 16号道路捕获对应尺寸的南瓜精，使用连接线进化为同尺寸的南瓜怪人。孵蛋继承尺寸。', 'Catch a matching-size Pumpkaboo on Ch.93 Route 16 at night. Use a Link Cable to evolve it into a Gourgeist of the same size. Eggs inherit the size.']);
  }
}

function formatZoneCond(c, regionZh) {
  if (!c) return '-';
  switch (c.kind) {
    case 'type':
      return `收集${regionZh}图鉴全部${typeMap[c.type]?.zh || c.type}系宝可梦`;
    case 'types': {
      const ts = (c.types || []).map((t) => typeMap[t]?.zh || t).join(' / ');
      const range = c.dex ? `#${c.dex[0]}~#${c.dex[1]} ` : '';
      return `收集 ${range}全部${ts}系宝可梦`;
    }
    case 'league':
      return `通关${REGION_ZH_MAP[c.region] || regionZh}联盟`;
    case 'dex':
      return `完成${regionZh}地区图鉴（全图鉴）`;
    case 'owns':
      return `已拥有 ${(c.ids || []).map(pokeNameById).join('、')}`;
    case 'door':
      return '解开对应传说谜题（见第 4 节）';
    case 'item':
      return ITEM_COND_ZH_MAP[c.item] || c.item;
    case 'count':
      return `${regionZh}图鉴收集达到 ${c.need} 种`;
    case 'tally':
      return `在${regionZh}击败 ${c.need.toLocaleString()} 名训练家`;
    case 'elite':
      return `击败精英 ${ROMAN_MAP[c.tier] || c.tier} 阶${pokeNameById(c.zone)}`;
    case 'eggs':
      return `孵化 ${c.need.toLocaleString()} 颗蛋`;
    case 'stat':
      return c.field === 'ko'
        ? `累计击败 ${c.need.toLocaleString()} 只宝可梦`
        : `${c.field} 达到 ${c.need.toLocaleString()}`;
    case 'items':
      return `收集 ${c.need.toLocaleString()} 个${c.item === 'zygarde-cell' ? '基格尔德细胞' : itemNameZh(c.item)}`;
    case 'all':
      return (c.list || []).map((x) => formatZoneCond(x, regionZh)).join('；');
    default:
      return JSON.stringify(c);
  }
}

function formatZoneCondEn(c, regionEn) {
  if (!c) return '-';
  switch (c.kind) {
    case 'type':
      return `Collect all ${typeMap[c.type]?.en || c.type}-type Pokémon in ${regionEn} Dex`;
    case 'types': {
      const ts = (c.types || []).map((t) => typeMap[t]?.en || t).join(' / ');
      const range = c.dex ? `#${c.dex[0]}~#${c.dex[1]} ` : '';
      return `Collect all ${ts}-type Pokémon (${range.trim() || 'all'})`;
    }
    case 'league':
      return `Clear ${REGION_EN_MAP[c.region] || regionEn} League`;
    case 'dex':
      return `Complete ${regionEn} Pokédex`;
    case 'owns':
      return `Own ${(c.ids || []).map(pokeNameEnById).join(', ')}`;
    case 'door':
      return 'Solve corresponding puzzle (see Section 4)';
    case 'item':
      return ITEM_COND_EN_MAP[c.item] || itemEnMap[c.item] || c.item;
    case 'count':
      return `Register ${c.need} Pokémon in ${regionEn} Dex`;
    case 'tally':
      return `Defeat ${c.need.toLocaleString()} Trainers in ${regionEn}`;
    case 'elite':
      return `Defeat Elite ${ROMAN_MAP[c.tier] || c.tier} ${pokeNameEnById(c.zone)}`;
    case 'eggs':
      return `Hatch ${c.need.toLocaleString()} eggs`;
    case 'stat':
      return c.field === 'ko'
        ? `Defeat ${c.need.toLocaleString()} Pokémon`
        : `Reach ${c.need.toLocaleString()} ${c.field}`;
    case 'items':
      return `Collect ${c.need.toLocaleString()} ${c.item === 'zygarde-cell' ? 'Zygarde Cells' : itemEnMap[c.item] || c.item}`;
    case 'all':
      return (c.list || []).map((x) => formatZoneCondEn(x, regionEn)).join('; ');
    default:
      return JSON.stringify(c);
  }
}

function parsePokeRef(str) {
  const m = (str || '').match(/#(\d+)/);
  return m ? Number(m[1]) : null;
}

function buildLegendaryObtainingMd(rawText, isEn = false) {
  const lines = rawText.split(/\r?\n/);
  const byRegion = new Map(REGION_ORDER.map((r) => [r, []]));
  let totalZones = 0;

  for (const line of lines) {
    const m = line.match(
      /^\|\s*(\d+)\s*\|\s*(\w+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*`(\{.*\})`\s*\|$/
    );
    if (!m) continue;
    const [, num, reg, place, poke, eliteMult, jsonStr] = m;
    const obj = JSON.parse(jsonStr.replace(/\\\|/g, '|'));
    const regName = isEn ? REGION_EN_MAP[reg] || reg : REGION_ZH_MAP[reg] || reg;
    const envParts = [];
    if (obj.weather) envParts.push((isEn ? WEATHER_EN_MAP : WEATHER_ZH_MAP)[obj.weather] || obj.weather);
    if (obj.when === 'day') envParts.push(isEn ? 'Day' : '白天');
    if (obj.when === 'night') envParts.push(isEn ? 'Night' : '夜晚');
    if (obj.moon === 'full') envParts.push(isEn ? 'Full Moon' : '满月');
    if (obj.moon === 'new') envParts.push(isEn ? 'New Moon' : '新月');
    const envStr = envParts.length ? envParts.join(' · ') : isEn ? 'Any' : '无限制';
    const condStr = isEn ? formatZoneCondEn(obj.cond, regName) : formatZoneCond(obj.cond, regName);
    const eliteStr = obj.noElite ? (isEn ? 'No Elite' : '无精英战') : eliteMult;
    const placeOut = isEn ? zh2en(place.trim()) : place;
    const pokeId = obj.id || parsePokeRef(poke);
    const pokeOut = isEn && pokeId ? `${pokeNameEnById(pokeId)} (#${pokeId})` : poke;
    if (!byRegion.has(reg)) byRegion.set(reg, []);
    byRegion.get(reg).push(`| ${num} | ${regName} | ${placeOut} | ${pokeOut} | ${envStr} | ${condStr} | ${eliteStr} |`);
    totalZones++;
  }

  const eventRows = [];
  let inEvent = false;
  for (const line of lines) {
    if (line.startsWith('## 3. 活动传说 Boss')) {
      inEvent = true;
      continue;
    }
    if (line.startsWith('## 4.')) {
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;
    const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([\d.]+)\s*\|\s*([^|]*?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/);
    if (!m) continue;
    const [, poke, coeff, area, types, aura] = m;
    let weatherStr = isEn ? 'Any' : '无固定天气';
    if (aura && aura.startsWith('{')) {
      const aObj = JSON.parse(aura);
      if (aObj.weather) weatherStr = (isEn ? WEATHER_EN_MAP : WEATHER_ZH_MAP)[aObj.weather] || aObj.weather;
    }
    const pokeId = parsePokeRef(poke);
    const pokeOut = isEn && pokeId ? `${pokeNameEnById(pokeId)} (#${pokeId})` : poke;
    const areaOut = isEn
      ? area.trim()
        ? zh2en(area.trim())
        : 'Random Wild / Faraway Island'
      : area.trim() || '随机野生 / 遥远的孤岛';
    const typesOut = isEn
      ? types
          .split(/[/、,]+/)
          .map((t) => zh2en(t.trim()))
          .join(' / ')
      : types;
    eventRows.push(`| ${pokeOut} | ${coeff} | ${areaOut} | ${typesOut} | ${weatherStr} |`);
  }

  const megaRows = g.Mega.legendMegas().map((id) => {
    const info = megaInfoById.get(id);
    return `| ${isEn ? pokeNameEnById(id) : pokeNameById(id)} (#${id}) | ${isEn ? info.sourcesEn.join('; ') : info.sourcesZh.join('；')} |`;
  });
  const regionBlocks = [];
  for (const [regKey, rows] of byRegion.entries()) {
    if (!rows.length) continue;
    if (isEn) {
      regionBlocks.push(
        `### ${REGION_EN_MAP[regKey] || regKey} (${rows.length})`,
        '',
        '| # | Region | Location | Pokémon | Weather / Time | Unlock Condition | Elite Mult |',
        '| --- | --- | --- | --- | --- | --- | --- |',
        ...rows,
        ''
      );
    } else {
      regionBlocks.push(
        `### ${REGION_ZH_MAP[regKey] || regKey}（${rows.length} 处）`,
        '',
        '| # | 地区 | 地点 | 宝可梦 | 天气 / 时段 | 解锁条件 | 精英强度 |',
        '| --- | --- | --- | --- | --- | --- | --- |',
        ...rows,
        ''
      );
    }
  }

  if (isEn) {
    return [
      '---',
      'aside: false',
      '---',
      '',
      '# Legendary & Mythical Obtaining Guide',
      '',
      '- **Mew Wild Spawn Rate**: `0.0003` (~1 / 3,333)',
      '- **Rare Wild Share**: `3%`',
      '- **Legendary Base Catch Rate Param**: `3`',
      '',
      '<TableQuickFilter placeholder="Search legendary, region, location, weather, or unlock condition" :presets="[\'Kanto\', \'Johto\', \'Hoenn\', \'Sinnoh\', \'Unova\', \'Pokédex\', \'Elite\']" />',
      '',
      `## 1. Legendary Zones (${totalZones} total)`,
      '',
      ...regionBlocks,
      '## 2. Roaming Legendaries (8 total)',
      '',
      '- **Mechanics**: Stays `15 min` per route, base catch rate `4%`, fixed at `Lv.100`.',
      '',
      '| Region | Unlock Requirement | Roaming Pokémon | Weather |',
      '| --- | --- | --- | --- |',
      '| Johto | Clear Johto League | Raikou (#243) | Storm |',
      '| Johto | Clear Johto League | Entei (#244) | Sunny |',
      '| Johto | Clear Johto League | Suicune (#245) | Rain |',
      '| Hoenn | Clear Hoenn League | Latias (#380) / Latios (#381) | Breeze |',
      '| Sinnoh | Clear Sinnoh League | Mesprit (#481) | Any |',
      '| Unova | Clear Unova League | Tornadus (#641) | Gale |',
      '| Unova | Clear Unova League | Thundurus (#642) | Storm |',
      '',
      `## 3. Event Legendary Bosses (${eventRows.length} total)`,
      '',
      '| Pokémon | Power Mult | Spawn Area | Weakness / Types | Weather |',
      '| --- | --- | --- | --- | --- |',
      ...eventRows,
      '',
      '## Legendary Mega Raids (8 forms)',
      '',
      '| Pokémon | Acquisition |',
      '| --- | --- |',
      ...megaRows,
      '',
      '## 4. Legendary Puzzle Solutions (6 total)',
      '',
      '| Target | Region | Location | Solution |',
      '| --- | --- | --- | --- |',
      '| Regirock (#377) | Hoenn | Desert Ruins | Bring any Fighting-type Pokémon in your party |',
      '| Registeel (#379) | Hoenn | Ancient Tomb | Bring any Flying-type Pokémon in your party |',
      '| Regice (#378) | Hoenn | Island Cave | Enter the chamber and wait still to unlock |',
      '| Regigigas (#486) | Sinnoh | Snowpoint Temple | Bring Regirock, Regice, and Registeel together |',
      '| Keldeo (#647) | Unova | Moor of Icirrus | Bring Cobalion, Terrakion, and Virizion together |',
      '| Landorus (#645) | Unova | Abundant Shrine | Bring Tornadus and Thundurus together |',
      ''
    ].join('\n');
  }

  return [
    '---',
    'aside: false',
    '---',
    '',
    '# 传说与幻之宝可梦获取指南',
    '',
    '- **梦幻野生出现概率**：`0.0003`（约 1 / 3,333）',
    '- **稀有野生占比**：`3%`',
    '- **传说基础捕获率参数**：`3`',
    '',
    '<TableQuickFilter placeholder="搜索神兽名、地区、地点、天气或解锁条件" :presets="[\'关都\', \'城都\', \'丰缘\', \'神奥\', \'合众\', \'全图鉴\', \'精英\']" />',
    '',
    `## 1. 传说区域（共 ${totalZones} 处）`,
    '',
    ...regionBlocks,
    '## 2. 游走传说宝可梦（共 8 只）',
    '',
    '- **刷新机制**：每次停留 `15 分钟`，基础捕获率 `4%`，出现等级固定 `Lv.100`。',
    '',
    '| 地区 | 解锁前提 | 游走宝可梦 | 伴随天气 |',
    '| --- | --- | --- | --- |',
    '| 城都 | 通关城都联盟 | 雷公 (#243) | 雷暴 |',
    '| 城都 | 通关城都联盟 | 炎帝 (#244) | 大晴天 |',
    '| 城都 | 通关城都联盟 | 水君 (#245) | 下雨 |',
    '| 丰缘 | 通关丰缘联盟 | 拉帝亚斯 (#380) / 拉帝欧斯 (#381) | 微风 |',
    '| 神奥 | 通关神奥联盟 | 艾姆利多 (#481) | 无固定天气 |',
    '| 合众 | 通关合众联盟 | 龙卷云 (#641) | 强风 |',
    '| 合众 | 通关合众联盟 | 雷电云 (#642) | 雷暴 |',
    '',
    `## 3. 活动传说 Boss（共 ${eventRows.length} 只）`,
    '',
    '| 宝可梦 | 战力系数 | 出现区域 | 弱点 / 关联属性 | 场地天气 |',
    '| --- | --- | --- | --- | --- |',
    ...eventRows,
    '',
    '## 传说超级团体战（8 种形态）',
    '',
    '| 宝可梦 | 获取条件 |',
    '| --- | --- |',
    ...megaRows,
    '',
    '## 4. 传说谜题解法（共 6 处）',
    '',
    '| 目标神兽 | 地区 | 谜题地点 | 解法要求 |',
    '| --- | --- | --- | --- |',
    '| 雷吉洛克 (#377) | 丰缘 | 沙漠遗迹 | 队伍中携带任意格斗系宝可梦 |',
    '| 雷吉斯奇鲁 (#379) | 丰缘 | 古代墓穴 | 队伍中携带任意飞行系宝可梦 |',
    '| 雷吉艾斯 (#378) | 丰缘 | 小岛横穴 | 进入房间后原地等待即可开启 |',
    '| 雷吉奇卡斯 (#486) | 神奥 | 雪峰神殿 | 队伍同时携带雷吉洛克、雷吉艾斯、雷吉斯奇鲁 |',
    '| 凯路迪欧 (#647) | 合众 | 雪花湿地 | 队伍同时携带勾帕路翁、代拉基翁、毕力吉翁 |',
    '| 土地云 (#645) | 合众 | 丰饶之祠 | 队伍同时携带龙卷云、雷电云 |',
    ''
  ].join('\n');
}

function translateEvoCondCellEn(cond) {
  let c = cond
    .replace('等级 1；{"party":223}', 'Level up with Remoraid in party')
    .replace('等级 1；{"party":616}', 'Level up with Shelmet in party')
    .replace('等级 1；{"party":588}', 'Level up with Karrablast in party');
  c = c.replace(/等级\s*(\d+)/g, 'Level $1');
  c = c.replace(/道具：([^(`]+)\(`([^`]+)`\)/g, (_, _zh, key) => `Item: ${itemEnMap[key] || zh2en(_zh.trim())} (\`${key}\`)`);
  c = c.replace(/亲密度达标/g, 'High Friendship').replace(/亲密/g, 'Friendship');
  c = c.replace(/时段[:：]\s*day/g, 'Daytime').replace(/时段[:：]\s*night/g, 'Nighttime');
  c = c.replace(/招式[:：]\s*([^\s；]+)/g, (_, mv) => `Move: ${zh2en(mv)}`);
  c = c.replace(/招式属性[:：]\s*([^\s；]+)/g, (_, tp) => `Move Type: ${zh2en(tp)}`);
  c = c.replace(/；/g, '; ');
  return c;
}

const DROP_ITEM_NOTE = {
  'deep-sea-tooth': '（Ch.34 弃船刷图掉落，掉落率 10%）',
  'deep-sea-scale': '（Ch.41 海底刷图掉落，掉落率 10%）',
  'prism-scale': '（Ch.40 冰之间刷图掉落，掉落率 10%）',
  'sachet': '（Ch.87 刷图掉落，10%，或商店 500,000）',
  'whipped-dream': '（Ch.86 刷图掉落，10%，或商店 500,000）'
};
const DROP_ITEM_NOTE_EN = {
  'deep-sea-tooth': ' (Ch.34 Abandoned Ship drop, 10%)',
  'deep-sea-scale': ' (Ch.41 Underwater drop, 10%)',
  'prism-scale': ' (Ch.40 Ice Room drop, 10%)',
  'sachet': ' (Ch.87 drop, 10%, or ₽500,000 in shop)',
  'whipped-dream': ' (Ch.86 drop, 10%, or ₽500,000 in shop)'
};
const formatItemEvolution = (e, isEn) => {
  const item = isEn ? itemEnMap[e.item] || tEn(e.item) : e.itemNameZh || tZh(e.item);
  const note = (isEn ? DROP_ITEM_NOTE_EN : DROP_ITEM_NOTE)[e.item] || '';
  const when = g.CONFIG.TIME_EVOLUTIONS[e.toId];
  return (isEn ? 'Item: ' : '道具：') + item + note + (when ? ' · ' + formatWhen(when, isEn) : '');
};
const formatEvoCond = (e) => {
  if (e.itemNameZh || e.item) return formatItemEvolution(e, false);
  if (e.party) return `队伍携带${pokeNameById(e.party)}时升级`;
  if (e.level) {
    const flip = g.CONFIG.FLIP_EVOLUTIONS[e.toId];
    const conditions = [`Lv.${e.level}` + (flip ? '+' : '')];
    if (e.weather) conditions.push(e.weather.map((w) => formatWhen(w, false)).join('或'));
    const when = g.CONFIG.TIME_EVOLUTIONS[e.toId];
    if (when) conditions.push(formatWhen(when, false));
    if (flip) conditions.push('翻转资料卡（电脑按住 ↻ 拖动半圈，支持方向感应的手机点 ↻ 后按提示倒转），再点「进化」');
    return conditions.join(' · ');
  }
  return '特殊条件';
};
const formatEvoCondEn = (e) => {
  if (e.item) return formatItemEvolution(e, true);
  if (e.party) return `Level up with ${pokeNameEnById(e.party)} in party`;
  if (e.level) {
    const flip = g.CONFIG.FLIP_EVOLUTIONS[e.toId];
    const conditions = [`Lv.${e.level}` + (flip ? '+' : '')];
    if (e.weather) conditions.push(e.weather.map((w) => formatWhen(w, true)).join(' or '));
    const when = g.CONFIG.TIME_EVOLUTIONS[e.toId];
    if (when) conditions.push(formatWhen(when, true));
    if (flip) conditions.push('Flip the card with ↻ (drag half a turn on desktop or follow the motion prompt on mobile), then select Evolve');
    return conditions.join(' · ');
  }
  return 'Special condition';
};

const evosRaw = readJson('raw/evolutions.json');
const evoByPair = new Map(evosRaw.list.map((e) => [`${e.fromId}:${e.toId}`, e]));

function buildEvolutionsMd(rawText, isEn = false) {
  const lines = rawText.split(/\r?\n/);
  const out = ['---', 'aside: false', '---', ''];
  let inEvo = false;
  let inForms = false;
  for (let line of lines) {
    if (line === '# 进化条件与特殊形态大全') {
      if (isEn) {
        out.push(
          '# Evolutions & Special Forms',
          '',
          '<TableQuickFilter placeholder="Search Pokémon, evolution item, condition, or form" :presets="[\'Linking Cord\', \'Soothe Bell\', \'Stone\', \'party\', \'Form\', \'Drive\']" />'
        );
      } else {
        out.push(
          line,
          '',
          '<TableQuickFilter placeholder="搜索宝可梦、进化道具、条件或特殊形态" :presets="[\'连接线\', \'安抚之铃\', \'之石\', \'携带\', \'形态\', \'卡带\']" />'
        );
      }
      continue;
    }
    if (line.startsWith('## 1. 进化链总表')) {
      inEvo = true;
      inForms = false;
      const count = line.match(/共\s*(\d+)\s*条/)?.[1];
      const title = count ? `## 1. Evolution Chains (${count} total)` : '## 1. Evolution Chains';
      out.push(isEn ? title : line);
      continue;
    }
    if (line.startsWith('## 2. 多形态宝可梦')) {
      inEvo = false;
      inForms = true;
      const count = new Set(pokedexRaw.filter((p) => p.isForm).map((p) => p.num)).size;
      out.push(isEn ? `## 2. Multi-Form Pokémon (${count} species)` : `## 2. 多形态宝可梦（共 ${count} 种）`);
      continue;
    }
    if (line.startsWith('## 3.')) {
      inEvo = false;
      inForms = false;
      if (isEn) {
        out.push('## 3. Unown & Special Forms');
      } else {
        out.push(line);
      }
      continue;
    }

    if (isEn) {
      if (line === '| 进化前 | 进化后 | 条件 |') {
        out.push('| Evolves From | Evolves To | Condition |');
        continue;
      }
      if (line === '| 形态ID | 基础宝可梦 | 形态中文名 | 属性 | 转换/出现条件 |') {
        out.push('| Form ID | Base Pokémon | Form Name | Types | Condition |');
        continue;
      }
      if (inEvo && line.startsWith('| ') && !line.startsWith('| ---')) {
        const parts = line.split('|').slice(1, -1).map((s) => s.trim());
        if (parts.length === 3) {
          const fromId = parsePokeRef(parts[0]);
          const toId = parsePokeRef(parts[1]);
          const fromOut = fromId ? `${pokeNameEnById(fromId)} (#${fromId})` : parts[0];
          const toOut = toId ? `${pokeNameEnById(toId)} (#${toId})` : parts[1];
          const edge = evoByPair.get(`${fromId}:${toId}`);
          const condition = edge && (edge.weather || g.CONFIG.TIME_EVOLUTIONS[toId] || g.CONFIG.FLIP_EVOLUTIONS[toId] || DROP_ITEM_NOTE_EN[edge.item]) ? formatEvoCondEn(edge) : translateEvoCondCellEn(parts[2]);
          out.push(`| ${fromOut} | ${toOut} | ${condition} |`);
          continue;
        }
      }
      if (line.startsWith('- 未知图腾形态数：')) {
        out.push(line.replace('- 未知图腾形态数：', '- Unown Forms: ').replace('（', ' (').replace('）', ')'));
        continue;
      }
      if (line.startsWith('- 特殊个体 ID：')) {
        const items = line
          .slice('- 特殊个体 ID：'.length)
          .split('、')
          .map((s) => {
            const id = parsePokeRef(s);
            return id ? `${pokeNameEnById(id)} (#${id})` : s;
          });
        out.push(`- Special Form IDs: ${items.join(', ')}`);
        continue;
      }
    }

    if (inEvo && line.startsWith('| ') && !line.startsWith('| ---')) {
      const parts = line.split('|').slice(1, -1).map((part) => part.trim());
      const edge = evoByPair.get(`${parsePokeRef(parts[0])}:${parsePokeRef(parts[1])}`);
      if (edge && (edge.weather || g.CONFIG.TIME_EVOLUTIONS[edge.toId] || g.CONFIG.FLIP_EVOLUTIONS[edge.toId] || DROP_ITEM_NOTE[edge.item])) {
        out.push(`| ${parts[0]} | ${parts[1]} | ${formatEvoCond(edge)} |`);
        continue;
      }
    }
    line = line
      .replace('等级 1；{"party":223}', '队伍携带铁炮鱼时升级')
      .replace('等级 1；{"party":616}', '队伍携带小嘴蜗时升级')
      .replace('等级 1；{"party":588}', '队伍携带盖盖虫时升级');

    if (inForms && line.startsWith('| ') && !line.startsWith('| 形态ID') && !line.startsWith('| ---')) {
      const parts = line
        .split('|')
        .slice(1, -1)
        .map((s) => s.trim());
      if (parts.length === 5) {
        let [fid, base, formZh, types, condRaw] = parts;
        if (fid === '49307' && formZh === '中毒') formZh = '毒';
        if (fid === '49312' && formZh === '灰色') formZh = '岩石';
        let condText = isEn ? 'No special extra condition' : '无特殊附加条件';
        const jm = condRaw.match(/^`(\{.*\})`$/);
        if (jm) {
          const o = JSON.parse(jm[1]);
          const segs = [];
          if (isEn) {
            if (o.weather) segs.push(`Switches when weather is ${o.weather.map((w) => WEATHER_EN_MAP[w] || w).join(' or ')}`);
            if (o.season) segs.push(`${SEASON_EN_MAP[o.season] || o.season}-exclusive form`);
            if (o.plate) segs.push(plateCondition(o.plate).en);
            if (o.drive)
              segs.push(`Hold ${DRIVE_EN_MAP[o.drive] || o.drive} (Techno Blast becomes ${typeMap[o.techno]?.en || o.techno})`);
            if (o.move) segs.push(`Signature Move: ${MOVES_EN_MAP[o.move] || o.move}`);
            if (o.moves) segs.push(`Signature Moves: ${o.moves.map((mv) => MOVES_EN_MAP[mv] || mv).join(', ')}`);
            if (o.evo) segs.push(`Evolves: ${o.evo.map((e) => `${pokeNameEnById(e.to)} (${e.item ? itemEnMap[e.item] : `Lv.${e.level}`})`).join(' / ')}`);
            if (o.egg && !o.evo) segs.push('Inherited from egg');
            if (o.stats) {
              const st = o.stats;
              segs.push(`Base Stats HP ${st.hp} / Atk ${st.atk} / Def ${st.def} / SpA ${st.spa} / SpD ${st.spd} / Spe ${st.spe}`);
            }
            condText = segs.length ? segs.join('; ') : 'Standalone special form';
          } else {
            if (o.weather) segs.push(`天气为${o.weather.map((w) => WEATHER_ZH_MAP[w] || w).join('或')}时切换`);
            if (o.season) segs.push(`${SEASON_ZH_MAP[o.season] || o.season}限定形态`);
            if (o.plate) segs.push(plateCondition(o.plate).zh);
            if (o.drive)
              segs.push(`装备${DRIVE_ZH_MAP[o.drive] || o.drive}（高科技光炮转为${typeMap[o.techno]?.zh || o.techno}系）`);
            if (o.move) segs.push(`专属招式：${MOVES_ZH_MAP[o.move] || o.move}`);
            if (o.moves) segs.push(`专属招式：${o.moves.map((mv) => MOVES_ZH_MAP[mv] || mv).join('、')}`);
            if (o.evo) segs.push(`进化：${o.evo.map((e) => `${pokeNameById(e.to)} (${e.item ? itemNameZh(e.item) : `Lv.${e.level}`})`).join(' / ')}`);
            if (o.egg && !o.evo) segs.push('孵蛋继承形态');
            if (o.stats) {
              const st = o.stats;
              segs.push(
                `种族值 HP ${st.hp} / 攻 ${st.atk} / 防 ${st.def} / 特攻 ${st.spa} / 特防 ${st.spd} / 速 ${st.spe}`
              );
            }
            condText = segs.length ? segs.join('；') : '独立特殊形态';
          }
        } else if (condRaw === '-' && (Number(fid) === 42201 || Number(fid) === 42301)) {
          condText = isEn
            ? 'East Sea regional form (evolves from East Sea Shellos at Lv.30)'
            : '东海区域形态（由东海无壳海兔 Lv.30 进化）';
        }
        const mega = megaInfoById.get(Number(fid));
        const note = formNotes.get(Number(fid));
        if (mega) {
          formZh = pokemonIndex[Number(fid)].formZh;
          condText = isEn ? mega.sourcesEn.join('; ') : mega.sourcesZh.join('；');
        } else if (note) {
          const lang = isEn ? 1 : 0;
          const wish = patternWishes.get(Number(fid));
          condText = note[lang] + (wish ? (isEn ? ' ' : '') + wish[lang] : '');
        }
        if (isEn) {
          const baseId = parsePokeRef(base);
          const baseOut = baseId ? `${pokeNameEnById(baseId)} (#${baseId})` : base;
          const formEn = pokemonIndex[Number(fid)]?.formEn || zh2en(formZh);
          const typesOut = types.split('/').map((t) => typeMap[t.trim()]?.en || zh2en(t.trim())).join(' / ');
          out.push(`| ${fid} | ${baseOut} | ${formEn} | ${typesOut} | ${condText} |`);
        } else {
          out.push(`| ${fid} | ${base} | ${formZh} | ${types} | ${condText} |`);
        }
        continue;
      }
    }
    out.push(line);
  }
  return out.join('\n');
}

const refTransforms = [
  ['guide/03-传说与幻之宝可梦获取指南.md', 'legendary-obtaining.md', buildLegendaryObtainingMd],
  ['guide/04-进化条件与特殊形态大全.md', 'evolutions.md', buildEvolutionsMd]
];

for (const [srcRel, dstName, transform] of referenceOnly ? [] : refTransforms) {
  const srcPath = path.join(DATA_ROOT, srcRel);
  const dstPath = path.join(OUT_REF_DIR, dstName);
  const dstEnPath = path.join(OUT_EN_REF_DIR, dstName);
  if (fs.existsSync(srcPath)) {
    const rawContent = fs.readFileSync(srcPath, 'utf8');
    fs.writeFileSync(dstPath, transform(rawContent, false), 'utf8');
    fs.writeFileSync(dstEnPath, transform(rawContent, true), 'utf8');
    console.log(`  ✓ reference/${dstName} & en/reference/${dstName}`);
  }
}

// 完整图鉴大全数据：分类、地区、精确捕获率、进化链、形态、神兽获取、原版引擎真实出没、高威力招式
{
  const lzRaw = readJson('raw/legend_zones.json');
  const storyRaw = readJson('raw/story.json');
  const movesRaw = readJson('raw/moves.json');
  const cfgRaw = readJson('raw/config.json');

  // 招式字典
  const MOVE_EN_FALLBACK = {
    'become-god': 'Become God',
    'judgment': 'Judgment',
    'techno-blast': 'Techno Blast',
    '制裁光砾': 'Judgment',
    '高科技光炮': 'Techno Blast'
  };
  const moveMap = {};
  const moveZhToEn = { '制裁光砾': 'Judgment', '高科技光炮': 'Techno Blast' };
  for (const m of Array.isArray(movesRaw) ? movesRaw : Object.values(movesRaw)) {
    if (m?.key) {
      moveMap[m.key] = m;
      const rawEn = i18nEnData.moves?.[m.key] || (m.nameEn && !/[\u4e00-\u9fff]/.test(m.nameEn) ? m.nameEn : '') || MOVE_EN_FALLBACK[m.key] || MOVE_EN_FALLBACK[m.nameZh] || m.key;
      if (m.nameZh && rawEn) moveZhToEn[m.nameZh] = rawEn;
    }
  }
  const slimTerms = {};
  for (const [zh, en] of Object.entries(zhToEnDict)) {
    if (zh === en && (zh === 'RATE' || zh === 'VALUE')) continue;
    if (zh.length <= 32 && !/[。！？\n]/.test(zh)) slimTerms[zh] = en;
  }
  if (modernForms) Object.assign(slimTerms, { '代币': 'Coins', '碎片': 'Shard' });
  writeJson('en-dict.json', {
    moves: moveZhToEn,
    terms: slimTerms
  });

  const wildLocations = createWildDirectory(g, typeMap);
  const wildRows = [];
  const windowsById = new Map();
  const FOSSIL_MON = {
    'helix-fossil': 138,
    'dome-fossil': 140,
    'old-amber': 142,
    'root-fossil': 345,
    'claw-fossil': 347,
    'skull-fossil': 408,
    'armor-fossil': 410,
    'cover-fossil': 564,
    'plume-fossil': 566
  };

  const regionOrder = [...Object.keys(REGION_EN_MAP), 'other'];
  const firstTownChapter = new Map();
  const randomEggGifts = [];
  // Keep both locales in the same record so habitat selection stays aligned.
  const habitatsByMon = new Map();
  const addHabitat = (monId, labelZh, labelEn, priority, { region } = {}) => {
    if (!monId || !labelZh) return;
    const chapter = Number(labelZh.match(/^Ch\.(\d+)/)?.[1]) || Infinity;
    const chapterRegion = Number.isFinite(chapter) ? ST.CHAPTERS[chapter - 1].reg || 'kanto' : 'other';
    if (!habitatsByMon.has(monId)) habitatsByMon.set(monId, new Map());
    const m = habitatsByMon.get(monId);
    const prev = m.get(labelZh);
    if (!prev || priority < prev.priority) {
      m.set(labelZh, { zh: labelZh, en: labelEn || labelZh, priority, chapter, region: region || chapterRegion });
    }
  };

  for (let ci = 0; ci < (ST.CHAPTERS || []).length; ci++) {
    const ch = ST.CHAPTERS[ci];
    const chNo = ci + 1;
    const routeSteps = (ch.steps || []).filter((s) => s.kind === 'route');
    let routeIdx = 0;
    for (const st of ch.steps || []) {
      const placeZh = tZh(st.name);
      const placeEn = tEn(st.name);
      if (st.kind === 'heal' && !firstTownChapter.has(st.name)) firstTownChapter.set(st.name, chNo);
      if (st.kind === 'route') {
        if (st.wild) {
          const node = { ...st, ch: ci, lv: st.lv || ST.routeBand(ci, routeIdx, routeSteps.length) };
          for (const row of wildLocations(node, ci)) {
            const zh = 'Ch.' + chNo + ' ' + placeZh + (row.zh ? '（' + row.zh + '）' : '');
            const en = 'Ch.' + chNo + ' ' + placeEn + (row.en ? ' (' + row.en + ')' : '');
            wildRows.push(row);
            if (!windowsById.has(row.id)) windowsById.set(row.id, []);
            windowsById.get(row.id).push(...row.encounterWindows);
            addHabitat(row.id, zh, en, row.zh ? 3 : 2);
          }
        }
        routeIdx++;
      } else if (st.kind === 'static' && st.spirit) {
        for (const id of st.reward?.choices || []) {
          addHabitat(id, 'Ch.' + chNo + ' ' + placeZh + '（取得西尔佛检视镜并击败幽灵后获赠）',
            'Ch.' + chNo + ' ' + placeEn + ' (Gift after defeating the ghost with the Silph Scope)', 1);
        }
      } else if (st.kind === 'static' && st.id && !st.nocatch) {
        // Keep the one-time roll separate from wild encounters after quest completion.
        const staticWindows = staticEncounterWindows(g, st, ci);
        if (staticWindows.length) {
          if (!windowsById.has(st.id)) windowsById.set(st.id, []);
          windowsById.get(st.id).push(...staticWindows);
        }
        const conds = [];
        const condsEn = [];
        if (st.night) {
          conds.push('夜晚');
          condsEn.push('Night');
        }
        if (st.day) {
          conds.push('白天');
          condsEn.push('Day');
        }
        if (st.skies?.length) {
          conds.push(st.skies.map(key => WEATHER_ZH_MAP[key]).join('或'));
          condsEn.push(st.skies.map(key => WEATHER_EN_MAP[key]).join(' or '));
        }
        if (st.caught?.length) {
          conds.push('需先捕获' + st.caught.map(pokeNameById).join('、'));
          condsEn.push('First catch ' + st.caught.map(pokeNameEnById).join(', '));
        }
        if (st.chance) {
          conds.push('出现概率 ' + percent(st.chance));
          condsEn.push(percent(st.chance) + ' encounter chance');
        }
        if (st.needs === 'soul' && st.needN) {
          conds.push(`需刷神奥幽灵系收集 ${st.needN} 个灵魂，单次掉落率 20%`);
          condsEn.push(`Collect ${st.needN} Souls from Sinnoh Ghost-types (20% drop)`);
        } else if (st.needs === 'axew-fang' && st.needN) {
          conds.push(`需在 Ch.73 吹寄洞穴收集 ${st.needN} 个牙牙之牙，单次掉落率 10%`);
          condsEn.push(`Collect ${st.needN} Axew Fangs at Ch.73 Mistralton Cave (10% drop)`);
        }
        const suffix = conds.length ? `·${conds.join('，')}` : '';
        const suffixEn = condsEn.length ? ` · ${condsEn.join(', ')}` : '';
        addHabitat(st.id, `Ch.${chNo} ${placeZh}（定点${suffix}）`, `Ch.${chNo} ${placeEn} (Static${suffixEn})`, 0);
      } else if (st.kind === 'egg' && st.id) {
        const labelZh = `Ch.${chNo} ${placeZh}（剧情赠蛋）`;
        const labelEn = `Ch.${chNo} ${placeEn} (Story Egg Gift)`;
        if (Array.isArray(st.id)) {
          randomEggGifts.push({ ids: st.id, labelZh, labelEn });
        } else {
          addHabitat(st.id, labelZh, labelEn, 1);
        }
      }

      // 刷图掉落特殊蛋（玛纳霏 / 燃烧虫）
      if (st.loot) {
        for (const [lk, lv] of Object.entries(st.loot)) {
          if (lk.startsWith('egg:')) {
            const eggMonId = Number(lk.slice(4));
            const isSure = typeof lv === 'object' && Boolean(lv?.sure);
            const pct = Math.round(((typeof lv === 'object' ? lv.p : lv) ?? 1) * 100);
            const rateText = isSure ? '首访必掉' : `掉落率 ${pct}%`;
            const rateTextEn = isSure ? 'First clear guaranteed' : `${pct}% drop`;
            const extra = [];
            const extraEn = [];
            if (lv?.skies?.includes('sun')) {
              extra.push('大晴天');
              extraEn.push('Sunny');
            }
            if (lv?.eggs) {
              extra.push(`累计孵蛋 ≥ ${lv.eggs} 颗`);
              extraEn.push(`${lv.eggs}+ eggs hatched`);
            }
            if (lv?.badge) {
              extra.push(`需通关${tZh(lv.badge).replace(/冠军|大师/g, '')}联盟`);
              extraEn.push(`Requires ${tEn(lv.badge).replace(/Champion|Master/gi, '').trim()} League`);
            }
            addHabitat(
              eggMonId,
              `Ch.${chNo} ${placeZh}（刷图掉蛋·${rateText}${extra.length ? '，' + extra.join('、') : ''}）`,
              `Ch.${chNo} ${placeEn} (Egg drop · ${rateTextEn}${extraEn.length ? ', ' + extraEn.join(', ') : ''})`,
              0
            );
          }
        }
      }

      if (st.kind === 'find' && st.item && FOSSIL_MON[st.item]) {
        const revSuffix = chNo === 1 ? '，Ch.7 红莲岛实验室复活' : '';
        const revSuffixEn = chNo === 1 ? ', revive at Ch.7 Cinnabar Lab' : '';
        addHabitat(
          FOSSIL_MON[st.item],
          `Ch.${chNo} ${placeZh}（拾取化石${revSuffix}）`,
          `Ch.${chNo} ${placeEn} (Fossil pickup${revSuffixEn})`,
          1
        );
      }

      if (st.gift) {
        const { gift } = st;
        const ids = [
          ...(gift.choices || []),
          ...(gift.id ? [gift.id] : []),
          ...(gift.items || []).map((it) => FOSSIL_MON[it]).filter(Boolean)
        ];
        let baseTag = gift.items?.length
          ? (chNo === 2 ? '获取化石，Ch.7 红莲岛实验室复活' : '化石复活')
          : '剧情赠送';
        let baseTagEn = gift.items?.length
          ? (chNo === 2 ? 'Fossil, revive at Ch.7 Cinnabar Lab' : 'Fossil Revival')
          : 'Story Gift';
        const choiceCount = gift.choices?.length || gift.items?.length || 0;
        if (choiceCount > 1) {
          const pickZh = choiceCount === 2 ? '二选一' : choiceCount === 3 ? '三选一' : `${choiceCount}选一`;
          const pickEn = `Pick 1 of ${choiceCount}`;
          if (gift.items?.length || gift.key.startsWith('fossil')) {
            baseTag = chNo === 2 ? `获取化石·${pickZh}，Ch.7 红莲岛实验室复活` : `化石${pickZh}`;
            baseTagEn = chNo === 2 ? `Fossil · ${pickEn}, revive at Ch.7 Cinnabar Lab` : `Fossil · ${pickEn}`;
          } else if (/^starter(?:-(?:johto|hoenn|sinnoh|unova|kalos))?$/.test(gift.key)) {
            baseTag = `初始御三家·${pickZh}`;
            baseTagEn = `Starter · ${pickEn}`;
          } else {
            baseTag = `剧情赠送·${pickZh}`;
            baseTagEn = `Story Gift · ${pickEn}`;
          }
        }
        const badgeNote = st.badge
          ? `，需通关${tZh(st.badge).replace(/冠军|大师/g, '')}联盟`
          : '';
        const badgeNoteEn = st.badge
          ? `, requires ${tEn(st.badge).replace(/Champion|Master/gi, '').trim()} League`
          : '';
        for (const id of ids) {
          addHabitat(id, `Ch.${chNo} ${placeZh}（${baseTag}${badgeNote}）`, `Ch.${chNo} ${placeEn} (${baseTagEn}${badgeNoteEn})`, 1);
        }
        if (gift.key === 'starter') {
          addHabitat(
            25,
            `Ch.${chNo} ${placeZh}（隐藏初始，选御三家时按 Esc 领取）`,
            `Ch.${chNo} ${placeEn} (Hidden Starter, press Esc on starter pick)`,
            1
          );
        }
      }

      if (st.byStarter) {
        for (const [sk, sv] of Object.entries(st.byStarter)) {
          if (sk === 'starter' || !sv?.gift) continue;
          const ids = [
            ...(sv.gift.choices || []),
            ...(sv.gift.id ? [sv.gift.id] : [])
          ];
          for (const id of ids) {
            addHabitat(
              id,
              `Ch.${chNo} ${placeZh}（按初始宝可梦分支剧情赠送）`,
              `Ch.${chNo} ${placeEn} (Starter-dependent story gift)`,
              1
            );
          }
        }
      }

      if (st.phenom) {
        for (const [wk, pool] of Object.entries(st.phenom)) {
          const wZh = WEATHER_ZH_MAP[wk] || wk;
          const wEn = WEATHER_EN_MAP[wk] || wk;
          for (const idStr of Object.keys(pool || {})) {
            const pid = Number(idStr);
            if (Number.isInteger(pid)) {
              addHabitat(pid, `Ch.${chNo} ${placeZh}（${wZh}现象遭遇）`, `Ch.${chNo} ${placeEn} (${wEn} Phenomenon)`, 3);
            }
          }
        }
      }
    }
  }

  // 合众道路现象遭遇（摇晃草丛 / 尘土 / 桥上阴影 / 水面波纹）
  const PHENOM_KIND_ZH = {
    grass: '摇晃草丛',
    dust: '洞穴/山路尘土',
    shadow: '桥上阴影',
    ripple: '水面波纹'
  };
  const PHENOM_KIND_EN = {
    grass: 'Rustling Grass',
    dust: 'Dust Cloud',
    shadow: 'Bridge Shadow',
    ripple: 'Rippling Water'
  };
  for (const [pk, pInfo] of Object.entries(g.CONFIG?.PHENOMENA?.KINDS || {})) {
    const kindZh = PHENOM_KIND_ZH[pk] || pk;
    const kindEn = PHENOM_KIND_EN[pk] || pk;
    for (const [ci, ch] of ST.CHAPTERS.entries()) {
      if (!g.CONFIG.PHENOMENA.REGIONS.includes(ST.regionOf(ci).key)) continue;
      for (const route of ch.steps.filter(s => s.kind === 'route' && s.wild && pInfo.bg.includes(s.bg))) {
        const timeZh = route.day ? '，白天' : route.night ? '，夜晚' : '';
        const timeEn = route.day ? ', Day' : route.night ? ', Night' : '';
        for (const [id, weight] of Object.entries(pInfo.pool)) {
          if (!Number.isInteger(Number(id)) || weight <= 0) continue;
          addHabitat(Number(id), `Ch.${ci + 1} ${tZh(route.name)}（现象遭遇·${kindZh}${timeZh}）`,
            `Ch.${ci + 1} ${tEn(route.name)} (Phenomenon · ${kindEn}${timeEn})`, 3);
        }
      }
    }
  }

  // 游戏城代币兑换（多边兽２型、多边兽乙型、沙铃仙人掌、铁哑铃等）
  for (const cas of g.CONFIG?.CASINOS || []) {
    const casZh = tZh(cas.name);
    const casEn = tEn(cas.name);
    for (const pr of cas.prizes || []) {
      if (pr?.id) {
        addHabitat(pr.id, `${casZh}（${pr.price} 代币兑换）`, `${casEn} (${pr.price.toLocaleString()} Coins)`, 2, { region: cas.regions?.[0] });
      }
    }
  }

  // 培育屋生蛋限定（无野生/剧情来源的幼年宝可梦与霏欧纳）
  for (const dm of g.POKEDEX || []) {
    if (dm?.baby && !habitatsByMon.has(dm.id)) {
      addHabitat(dm.id, '培育屋生蛋孵出（携带对应进化型）', 'Day Care Egg Hatch (bring evolved parent)', 2);
    }
  }
  for (const [parentStr, childId] of Object.entries(g.CONFIG?.PENSION?.LAYS || {})) {
    const parentId = Number(parentStr);
    if (childId && parentId !== childId) {
      addHabitat(
        childId,
        `培育屋生蛋孵出（携带 ${pokeNameById(parentId)}）`,
        `Day Care Egg Hatch (bring ${pokeNameEnById(parentId)})`,
        2
      );
    }
  }

  // The casino guide uses the full encounter list in its original priority order.
  const casinoSourcesByMon = new Map();
  for (const { prizes } of g.CONFIG.CASINOS || []) {
    for (const { id } of prizes) {
      const sources = [...(habitatsByMon.get(id)?.values() || [])];
      casinoSourcesByMon.set(id, sources.sort((a, b) => a.priority - b.priority));
    }
  }

  // A random story egg supplements the standard breeding source.
  for (const { ids, labelZh, labelEn } of randomEggGifts) {
    for (const id of ids) addHabitat(id, labelZh, labelEn, 1);
  }

  for (const [town, trades] of Object.entries(storyRaw.TOWN_TRADES || {})) {
    const chapter = firstTownChapter.get(town);
    const prefix = chapter ? `Ch.${chapter} ` : '';
    for (const [give, get] of trades) {
      addHabitat(
        get,
        `${prefix}${tZh(town)}（NPC 交换·用 ${pokeNameById(give)}）`,
        `${prefix}${tEn(town)} (NPC Trade for ${pokeNameEnById(give)})`,
        1
      );
    }
  }

  const dexHabitatsByMon = new Map();
  for (const [mid, entries] of habitatsByMon) {
    const sorted = [...entries.values()].sort((a, b) =>
      regionOrder.indexOf(a.region) - regionOrder.indexOf(b.region) ||
      a.priority - b.priority || a.chapter - b.chapter
    );
    // Keep all routes, including mutually exclusive time/weather windows.
    dexHabitatsByMon.set(mid, sorted);
  }

  // 进化链正反向映射（为刷图掉落进化道具补全掉落概率）
  const evoFromMap = new Map();
  const evoToMap = new Map();
  const vivillonEvo = evosRaw.list.find((e) => e.toId === 666);
  const vivillonEvos = g.FORMS.formsOf(666).filter((id) => id !== 666 && !raidVivillon.includes(id))
    .map((id) => ({ ...vivillonEvo, toId: id }));
  for (const e of [...evosRaw.list, ...vivillonEvos]) {
    const cond = formatEvoCond(e);
    const condEn = formatEvoCondEn(e);
    if (!evoToMap.has(e.fromId)) evoToMap.set(e.fromId, []);
    evoToMap.get(e.fromId).push({ id: e.toId, nameZh: pokeNameById(e.toId), nameEn: pokeNameEnById(e.toId), cond, condEn });
    if (!evoFromMap.has(e.toId)) {
      evoFromMap.set(e.toId, { id: e.fromId, nameZh: pokeNameById(e.fromId), nameEn: pokeNameEnById(e.fromId), cond, condEn });
    }
  }

  // 传说区域与游走映射
  const legendInfoMap = new Map();
  const eliteP = lzRaw.ELITE_P || {};
  for (const z of lzRaw.ZONES || []) {
    const regZh = REGION_ZH_MAP[z.region] || z.region;
    const regEn = REGION_EN_MAP[z.region] || z.region;
    const envParts = [];
    const envPartsEn = [];
    if (z.weather) {
      envParts.push(WEATHER_ZH_MAP[z.weather] || z.weather);
      envPartsEn.push(WEATHER_EN_MAP[z.weather] || z.weather);
    }
    if (z.when === 'day') {
      envParts.push('白天');
      envPartsEn.push('Day');
    }
    if (z.when === 'night') {
      envParts.push('夜晚');
      envPartsEn.push('Night');
    }
    if (z.moon === 'full') {
      envParts.push('满月');
      envPartsEn.push('Full Moon');
    }
    if (z.moon === 'new') {
      envParts.push('新月');
      envPartsEn.push('New Moon');
    }
    const zoneInfo = {
      place: `${regZh} · ${tZh(z.zone)}`,
      placeEn: `${regEn} · ${tEn(z.zone)}`,
      env: envParts.length ? envParts.join(' · ') : '无特殊限制',
      envEn: envPartsEn.length ? envPartsEn.join(' · ') : 'No restriction',
      cond: formatZoneCond(z.cond, regZh),
      condEn: formatZoneCondEn(z.cond, regEn),
      elite: z.noElite ? '无精英战' : eliteP[String(z.id)] != null ? String(eliteP[String(z.id)]) : '-',
      eliteEn: z.noElite ? 'No Elite' : eliteP[String(z.id)] != null ? String(eliteP[String(z.id)]) : '-'
    };
    for (const id of new Set([z.id, ...(z.forms || [])])) legendInfoMap.set(id, zoneInfo);
  }
  if (!legendInfoMap.has(493)) {
    legendInfoMap.set(493, {
      place: '神奥 · 创始之殿（世界 Boss）',
      placeEn: 'Sinnoh · Hall of Origin (World Boss)',
      env: '全服协同挑战（随世界 Boss 轮换开放）',
      envEn: 'Global Co-op Challenge (rotates with World Boss)',
      cond: '世界 Boss 活动阶段达成捕获条件',
      condEn: 'Meet catch condition during World Boss event',
      elite: '无精英战',
      eliteEn: 'No Elite'
    });
  }

  // 计算每组游走传说真实可刷新的章节号（严格按原版 Roaming：联盟前且含室外野生路线）
  const isOutdoorStep = (s, chIdx) =>
    s.indoor != null ? !s.indoor : !(g.DAYTIME?.indoorNode?.({ ...s, ch: chIdx }) ?? /cave|gym/.test(s.bg || ''));
  const formatChRanges = (nums, sep = '、') => {
    if (!nums.length) return '';
    const segs = [];
    let start = nums[0];
    let prev = nums[0];
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] === prev + 1) {
        prev = nums[i];
      } else {
        segs.push(start === prev ? `Ch.${start}` : `Ch.${start}~Ch.${prev}`);
        start = prev = nums[i];
      }
    }
    segs.push(start === prev ? `Ch.${start}` : `Ch.${start}~Ch.${prev}`);
    return segs.join(sep);
  };

  const roamingSet = new Set();
  const roamWeather = cfgRaw.ROAMING?.WEATHER || {};
  for (const grp of cfgRaw.ROAMING?.GROUPS || []) {
    const regKey = grp.regions?.[0] || 'johto';
    const regZh = REGION_ZH_MAP[regKey] || regKey;
    const regEn = REGION_EN_MAP[regKey] || regKey;
    const regChs = ST.chaptersOf(regKey) || [];
    const firstLeague = Math.min(...regChs.filter((i) => ST.CHAPTERS[i]?.league));
    const roamChNums = regChs
      .filter(
        (ci) =>
          ci < firstLeague &&
          (ST.CHAPTERS[ci]?.steps || []).some((s) => s.kind === 'route' && s.wild > 0 && isOutdoorStep(s, ci))
      )
      .map((ci) => ci + 1);
    const chRangeText = formatChRanges(roamChNums, '、');
    const chRangeTextEn = formatChRanges(roamChNums, ', ');
    for (const id of grp.ids || []) {
      roamingSet.add(id);
      if (!legendInfoMap.has(id)) {
        const w = roamWeather[String(id)];
        legendInfoMap.set(id, {
          place: `${regZh}游走 · ${chRangeText}（每 15 分钟换章）`,
          placeEn: `${regEn} Roaming · ${chRangeTextEn} (moves every 15m)`,
          roamChapters: chRangeText,
          roamChaptersEn: chRangeTextEn,
          env: w ? WEATHER_ZH_MAP[w] || w : '无固定天气',
          envEn: w ? WEATHER_EN_MAP[w] || w : 'Any weather',
          cond: `通关${regZh}联盟（仅在联盟前室外路线章刷新）`,
          condEn: `Clear ${regEn} League (spawns in pre-League outdoor route chapters)`,
          elite: eliteP[String(id)] != null ? String(eliteP[String(id)]) : '-',
          eliteEn: eliteP[String(id)] != null ? String(eliteP[String(id)]) : '-'
        });
      }
    }
  }

  const getRegionByNum = (num) => {
    if (num <= 151) return 'kanto';
    if (num <= 251) return 'johto';
    if (num <= 386) return 'hoenn';
    if (num <= 493) return 'sinnoh';
    if (num <= 649) return 'unova';
    return 'kalos';
  };

  const formatFormNote = (p) => {
    if (!p.isForm || !p.formCondition) return null;
    const o = p.formCondition;
    const segs = [];
    if (o.weather) segs.push(`天气为${o.weather.map((w) => WEATHER_ZH_MAP[w] || w).join('或')}时切换`);
    if (o.season) segs.push(`${SEASON_ZH_MAP[o.season] || o.season}限定形态`);
    if (o.plate) segs.push(plateCondition(o.plate).zh);
    if (o.drive) segs.push(`装备${DRIVE_ZH_MAP[o.drive] || o.drive}（高科技光炮转${typeMap[o.techno]?.zh || o.techno}系）`);
    if (o.move) segs.push(`专属招式：${MOVES_ZH_MAP[o.move] || moveMap[o.move]?.nameZh || o.move}`);
    if (o.moves) segs.push(`专属招式：${o.moves.map((mv) => MOVES_ZH_MAP[mv] || moveMap[mv]?.nameZh || mv).join('、')}`);
    return segs.length ? segs.join('；') : null;
  };

  const formatFormNoteEn = (p) => {
    if (!p.isForm || !p.formCondition) return null;
    const o = p.formCondition;
    const segs = [];
    if (o.weather) segs.push(`Switches when weather is ${o.weather.map((w) => WEATHER_EN_MAP[w] || w).join(' or ')}`);
    if (o.season) segs.push(`${SEASON_EN_MAP[o.season] || o.season}-exclusive form`);
    if (o.plate) segs.push(plateCondition(o.plate).en);
    if (o.drive) segs.push(`Hold ${DRIVE_EN_MAP[o.drive] || o.drive} (Techno Blast becomes ${typeMap[o.techno]?.en || o.techno})`);
    if (o.move) segs.push(`Signature Move: ${MOVES_EN_MAP[o.move] || moveMap[o.move]?.nameEn || o.move}`);
    if (o.moves) segs.push(`Signature Moves: ${o.moves.map((mv) => MOVES_EN_MAP[mv] || moveMap[mv]?.nameEn || mv).join(', ')}`);
    return segs.length ? segs.join('; ') : null;
  };

  const CAP_BONUS = cfgRaw.CAPTURE_BONUS ?? 0.6;
  const CAP_MAX = cfgRaw.CAPTURE_MAX ?? 0.6;
  const LEG_RATE = cfgRaw.LEGENDARY_CAPTURE_RATE ?? 3;
  const ROAM_CATCH = cfgRaw.ROAMING?.CATCH ?? 0.04;
  const BLACKLIST_MOVES = new Set(g.CONFIG?.MOVE_BLACKLIST || cfgRaw.MOVE_BLACKLIST || []);

  const TIER_KEY_MAP = {
    common: 'common',
    uncommon: 'uncommon',
    rare: 'rare',
    legendary: 'legendary',
    unique: 'unique',
    mega: 'supreme'
  };

  validateBasculin(windowsById, dexRules.target);
  const fullList = pokedexRaw.map((p) => {
    let formZh = p.formZh || null;
    if (p.id === 49307 && formZh === '中毒') formZh = '毒';
    if (p.id === 49312 && formZh === '灰色') formZh = '岩石';
    let nameZh = formZh && !p.nameZh.includes(formZh) ? `${p.nameZh}（${formZh}）` : p.nameZh;
    if (p.id === 49307) nameZh = '阿尔宙斯（毒）';
    if (p.id === 49312) nameZh = '阿尔宙斯（岩石）';
    if (p.id === 90025) nameZh = '皮卡丘（特别个体）';
    if (p.id === 90125) nameZh = '圣诞皮卡丘';
    if (p.id === 90225) nameZh = '插画家皮卡丘';
    nameZh = cleanFormName(nameZh)
      .replace(/^酋雷姆[（(](暗黑酋雷姆|焰白酋雷姆)[）)]$/, '$1');

    const nameEn = pokemonIndex[p.id]?.nameEn || p.nameEn || nameZh;
    if (g.FORMS.isMega(p.id) || p.id === 17201 || unownLabels.has(p.id) ||
        (p.id === 72001 && modernForms)) nameZh = pokeNameById(p.id);
    const megaInfo = megaInfoById.get(p.id);
    const formSources = formNotes.get(p.id);
    const enMonEntry = i18nEnData.pokemon?.[p.num];

    const isRoam = roamingSet.has(p.id);
    const isLegOrMyth = Boolean(p.legendary || p.mythical);
    const cat = megaInfo ? 'mega' : p.isUnown
      ? 'unown'
      : p.isForm || p.unique
        ? 'form'
        : p.mythical
          ? 'mythical'
          : p.legendary
            ? 'legendary'
            : 'regular';

    const rawTier = g.Game?.DEX?.[p.id] ? g.Game.tierOf(p.id) : null;
    const rarity = rawTier
      ? (TIER_KEY_MAP[rawTier.key] || rawTier.key)
      : (p.unique ? 'unique' : isLegOrMyth ? 'legendary' : 'common');

    const rawRate = p.captureRate ?? 45;
    let catchPct = Math.round(Math.min(CAP_MAX, (rawRate * CAP_BONUS) / 255) * 10000) / 100;
    let catchKind = 'wild';
    if (p.id === 90125) {
      // The Christmas gift is received directly. The species catch rate is not a wild encounter.
      catchKind = 'gift';
      catchPct = 0;
    } else if (megaInfo) {
      catchKind = 'mega';
      catchPct = megaInfo.raid ? megaInfo.normalCapture.rate * 100 : 0;
    } else if (isRoam) {
      catchPct = Math.round(ROAM_CATCH * 10000) / 100;
      catchKind = 'roaming';
    } else if (isLegOrMyth) {
      catchPct = Math.round((LEG_RATE / 255) * 10000) / 100;
      catchKind = 'legend';
    }

    // Never turn a parent species' route, gift or static battle into a form encounter.
    const sources = dexHabitatsByMon.get(p.id) || [];
    let habitats = sources.map(({ zh }) => zh);
    let habitatsEn = sources.map(({ en }) => en);
    if (p.id === 90025 && habitats.length === 0) {
      habitats = ['非正常捕获流程（Unique 特殊个体，不可野生刷新/孵蛋/交易）'];
      habitatsEn = ['Not obtainable normally (Unique special form; no wild spawns, breeding, or trading)'];
    } else if (p.id === 90125 && habitats.length === 0) {
      habitats = ['圣诞礼物第 25 日限定。巴黎时间 2026 年 12 月 25 日零点起重新加载游戏，在 2027 年 1 月 1 日零点前领取普通色 Lv.30 个体。'];
      habitatsEn = ['Christmas Gifts, day 25. Reload the game from midnight on Dec 25, 2026 and claim the non-Shiny Lv. 30 gift before midnight on Jan 1, 2027 (Paris time).'];
    } else if (p.id === 90225 && habitats.length === 0) {
      habitats = ['Discord 表情包大赛优胜者专属（Unique 特殊个体，不可野生刷新/孵蛋/交易）'];
      habitatsEn = ['Discord Emote Contest winner exclusive (Unique special form; no wild spawns, breeding, or trading)'];
    }
    if (p.num === 351 && p.id !== p.num) {
      const weather = p.formCondition.weather;
      habitats = ['Ch.38 天气研究所（获赠普通飘浮泡泡，' + weather.map(k => WEATHER_ZH_MAP[k]).join('或') + '时切换形态）'];
      habitatsEn = ['Ch.38 Weather Institute (Receive regular Castform; changes form in ' + weather.map(k => WEATHER_EN_MAP[k]).join(' or ') + ')'];
    }
    if (megaInfo) {
      habitats = megaInfo.sourcesZh;
      habitatsEn = megaInfo.sourcesEn;
    }
    if (catchKind === 'wild' && habitats.length === 0 && evoFromMap.has(p.id)) {
      catchKind = 'evo';
    }

    // 使用原版引擎重算后的真实学习表（learnAll）与真实战斗威力（movePower，含覆写/专属/多段期望，剔除黑名单与 Lv.101 彩蛋技）
    const rawLearnList = dexRules.learnsets.get(p.id) || g.Game.DEX[p.id].learnAll;
    const seenMoveKeys = new Set();
    const learnedMoves = [];
    for (const entry of rawLearnList) {
      const lv = entry[0];
      const key = entry[1];
      if (lv > 100 || BLACKLIST_MOVES.has(key) || seenMoveKeys.has(key)) continue;
      const m = moveMap[key];
      if (!m) continue;
      const rawPow = g.Game?.movePower
        ? g.Game.movePower(key, { id: p.id })
        : (m.effectivePowerOverride ?? m.signaturePower ?? m.power ?? 0);
      const power = Math.round(rawPow * 10) / 10;
      if (power <= 0) continue;
      const acc = g.Game?.moveAcc ? g.Game.moveAcc(key, { id: p.id }) : 100;
      seenMoveKeys.add(key);
      learnedMoves.push({
        lv,
        nameZh: m.nameZh,
        nameEn: moveZhToEn[m.nameZh] || i18nEnData.moves?.[key] || m.nameEn || key,
        type: m.type,
        typeZh: m.typeZh,
        typeEn: typeMap[m.type]?.en || m.type,
        cat: m.cat,
        power,
        acc
      });
    }

    const pTypes = p.types || [];
    const topMoves = [...learnedMoves]
      .sort(
        (a, b) =>
          b.power - a.power ||
          (pTypes.includes(b.type) ? 1 : 0) - (pTypes.includes(a.type) ? 1 : 0) ||
          a.lv - b.lv
      )
      .filter((m, i, arr) => arr.findIndex((x) => x.nameZh === m.nameZh) === i)
      .slice(0, 4);

    // 按实际最高本系期望威力招式（威力×本系×原版命中曲线）与面板计算合法口味推荐（原版单只总上限 +20%，最多双味分摊；辣=物攻 酸=物防 涩=特攻 苦=特防 甜=速度）
    const st = p.stats || { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    let bestPhys = 0;
    let bestSpec = 0;
    for (const m of learnedMoves) {
      const stab = pTypes.includes(m.type) ? 1.5 : 1;
      const effP = m.power * stab * ((m.acc ?? 100) / 100);
      if (m.cat === 'phys' && effP > bestPhys) bestPhys = effP;
      if (m.cat === 'spec' && effP > bestSpec) bestSpec = effP;
    }
    const physScore = (st.atk || 1) * (bestPhys || 40);
    const specScore = (st.spa || 1) * (bestSpec || 40);
    const altStat = st.spe >= 90 ? '甜（速度）' : st.def >= st.spd ? '酸（物防）' : '苦（特防）';
    const altStatEn = st.spe >= 90 ? 'Sweet (Spe)' : st.def >= st.spd ? 'Sour (Def)' : 'Bitter (SpD)';
    let tasteRec;
    let tasteRecEn;
    if (physScore >= specScore * 1.12) {
      tasteRec = {
        role: '物攻手',
        main: '辣（物攻 +20%）',
        sub: altStat,
        hate: '涩（特攻 -20%）'
      };
      tasteRecEn = {
        role: 'Physical Attacker',
        main: 'Spicy (Atk +20%)',
        sub: altStatEn,
        hate: 'Dry (SpA -20%)'
      };
    } else if (specScore >= physScore * 1.12) {
      tasteRec = {
        role: '特攻手',
        main: '涩（特攻 +20%）',
        sub: altStat,
        hate: '辣（物攻 -20%）'
      };
      tasteRecEn = {
        role: 'Special Attacker',
        main: 'Dry (SpA +20%)',
        sub: altStatEn,
        hate: 'Spicy (Atk -20%)'
      };
    } else if (physScore === specScore) {
      const preferAtk = st.atk >= st.spa;
      tasteRec = {
        role: '双刀均衡',
        main: preferAtk ? '辣（物攻 +20%）' : '涩（特攻 +20%）',
        sub: altStat,
        hate: preferAtk ? '涩（特攻 -20%）' : '辣（物攻 -20%）'
      };
      tasteRecEn = {
        role: 'Mixed (Balanced)',
        main: preferAtk ? 'Spicy (Atk +20%)' : 'Dry (SpA +20%)',
        sub: altStatEn,
        hate: preferAtk ? 'Dry (SpA -20%)' : 'Spicy (Atk -20%)'
      };
    } else if (physScore > specScore) {
      tasteRec = {
        role: '双刀偏物攻',
        main: '辣（物攻 +20%）',
        sub: altStat,
        hate: '涩（特攻 -20%）'
      };
      tasteRecEn = {
        role: 'Mixed (Atk-lean)',
        main: 'Spicy (Atk +20%)',
        sub: altStatEn,
        hate: 'Dry (SpA -20%)'
      };
    } else {
      tasteRec = {
        role: '双刀偏特攻',
        main: '涩（特攻 +20%）',
        sub: altStat,
        hate: '辣（物攻 -20%）'
      };
      tasteRecEn = {
        role: 'Mixed (SpA-lean)',
        main: 'Dry (SpA +20%)',
        sub: altStatEn,
        hate: 'Spicy (Atk -20%)'
      };
    }

    return {
      id: p.id,
      num: p.num,
      nameZh,
      nameEn,
      region: getRegionByNum(p.num),
      cat,
      rarity,
      ...(g.FORMS.isMega(p.id) ? { megaTag: g.FORMS.tagOf(p.id) } : {}),
      types: p.types || [],
      typesZh: p.typesZh || [],
      typesEn: (p.types || []).map((t) => typeMap[t]?.en || t),
      stats: st,
      bst: p.bst || 0,
      baseExp: p.baseExp || 0,
      captureRate: rawRate,
      catchPct,
      catchKind,
      evoFrom: evoFromMap.get(p.id) || null,
      evoTo: evoToMap.get(p.id) || [],
      habitats,
      habitatsEn,
      ...(dexRules.learnsets.has(p.id) && { learnset: dexLearnset(rawLearnList, moveMap, i18nEnData.moves || {}) }),
      ...(dexRules.winterEggs.has(p.id) && { winterEgg: dexRules.winterEggs.get(p.id) }),
      ...(windowsById.has(p.id) && { encounterWindows: windowsById.get(p.id) }),
      legendInfo: megaInfo ? null : legendInfoMap.get(p.id) || (p.num === 493 ? legendInfoMap.get(493) : null) || null,
      ...(megaInfo ? { megaInfo } : {}),
      formNote:
        megaInfo ? (megaInfo.raid ? megaInfo.sourcesZh.join('；') : `使用${megaInfo.stoneZh}使${pokeNameById(p.num)}超级进化（普通与闪光进化石分别对应普通与闪光个体）。`) :
        formSources ? formSources[0] :
        p.id === 90025
          ? '特别个体（无法进化、不可孵蛋/交易）'
          : p.id === 90125
            ? '圣诞礼物限定，不能野外捕获、进化、孵蛋或交换，仅有普通色。'
            : p.id === 90225
              ? '表情包大赛优胜者专属（无法进化、锁非闪、不可孵蛋/交易）'
              : formatFormNote(p),
      formNoteEn:
        megaInfo ? (megaInfo.raid ? megaInfo.sourcesEn.join('; ') : `Use ${megaInfo.stoneEn} to Mega Evolve ${pokeNameEnById(p.num)}. Normal and shiny stones match normal and shiny Pokémon respectively.`) :
        formSources ? formSources[1] :
        p.id === 90025
          ? 'Special Form (cannot evolve, breed, or trade)'
          : p.id === 90125
            ? 'Christmas gift only. Cannot be caught in the wild, evolved, bred or traded. Shiny-locked.'
            : p.id === 90225
              ? 'Emote Contest Exclusive (cannot evolve, shiny-locked, untradeable)'
              : formatFormNoteEn(p),
      topMoves: topMoves.map(({ lv, nameZh: mn, nameEn: mne, type, typeZh, typeEn, power }) => ({
        lv,
        nameZh: mn,
        nameEn: mne,
        type,
        typeZh,
        typeEn,
        power
      })),
      tasteRec,
      tasteRecEn,
      genusZh: p.genusZh || '',
      genusEn: enMonEntry?.[1] || '',
      flavorZh: p.flavorZh || '',
      flavorEn: enMonEntry?.[2] || '',
      height: p.height || 0,
      weight: p.weight || 0
    };
  });

  enrichPokedex(fullList, { g, honeyTree });
  for (const entry of fullList) {
    const wish = patternWishes.get(entry.id);
    if (!wish) continue;
    entry.formNote += wish[0];
    entry.formNoteEn += ` ${wish[1]}`;
  }
  // Keep structured engine steps separate from each entry's localized questSteps.
  const habitatQuests = buildHabitatQuests(g, wildRows);

  // The client Pokédex's ee() groups forms by base, then appends regional forms.
  // Its Ve() predicate is true while the region is locked.
  const forms = g.FORMS.LIST;
  function gridIds(region, baseIds, kalosLocked) {
    const alongsideBase = (form) => !form.region || (form.mega && g.Mega.open() && !kalosLocked);
    return [
      ...baseIds.flatMap((id) => [
        id,
        ...(id === 201 ? g.UNOWN.ids.slice(1) : []),
        ...forms.filter((form) => form.base === id && alongsideBase(form)).map((form) => form.id)
      ]),
      ...forms.filter((form) => form.region === region.key && !alongsideBase(form)).map((form) => form.id)
    ];
  }

  const gridRegions = Object.keys(REGION_EN_MAP).map((key) => {
    const region = ST.REGIONS.find((entry) => entry.key === key);
    const baseIds = g.Game.regionDexIds(region);
    return {
      key,
      nameZh: tZh(region.name),
      nameEn: REGION_EN_MAP[key],
      color: region.color,
      dexRange: region.dex,
      normalCount: baseIds.length,
      baseIds,
      shinyCount: g.Game.shinyDexIds(region).length,
      lockedIds: gridIds(region, baseIds, true),
      unlockedIds: gridIds(region, baseIds, false)
    };
  });
  const dexNoById = {};
  const formIds = [];
  const baseById = {};
  const guideIds = new Set(fullList.map(p => p.id));
  const gridIdsExpected = new Set(g.POKEDEX.filter(p => !g.SPECIALS.has(p.id)).map(p => p.id));
  if (guideIds.size !== fullList.length || guideIds.size !== g.POKEDEX.length ||
      g.POKEDEX.some(p => !guideIds.has(p.id))) throw new Error('Pokédex IDs differ from engine');
  for (const key of ['lockedIds', 'unlockedIds']) {
    const ids = gridRegions.flatMap(region => region[key]);
    if (ids.length !== gridIdsExpected.size || new Set(ids).size !== ids.length ||
        ids.some(id => !gridIdsExpected.has(id))) {
      throw new Error(`Unexpected Pokédex grid for ${key}`);
    }
  }
  for (const p of g.POKEDEX) {
    if (g.SPECIALS.has(p.id)) continue;
    dexNoById[p.id] = g.UI.dexNo(p.id);
    const isUnownForm = p.id !== 201 && unownLabels.has(p.id);
    if (isUnownForm || g.FORMS.isForm(p.id)) {
      formIds.push(p.id);
      baseById[p.id] = isUnownForm ? 201 : g.FORMS.baseOf(p.id);
    }
  }
  writeJson('pokedex-grid.json', { regions: gridRegions, dexNoById, formIds, baseById });

  // 游戏城攻略精确数据（全 8,000 组合老虎机数学期望 + 地区奖品表 + 弹珠机保底与掉落）
  const SLOT_REELS = [
    'seven berry psy koki pika bar magneti berry psy koki seven pika magneti berry koki psy bar pika magneti berry',
    'bar psy seven koki berry magneti pika koki psy bar berry magneti seven pika koki psy berry magneti pika koki',
    'koki seven psy berry magneti pika bar koki psy berry magneti psy pika koki bar berry magneti psy pika koki'
  ].map((s) => s.split(' '));
  const SLOT_PAY = { seven: 220, bar: 66, pika: 15, magneti: 12, psy: 10, koki: 8, berry: 6 };
  const SLOT_LINES = [
    [1, 1, 1],
    [0, 0, 0],
    [2, 2, 2],
    [0, 1, 2],
    [2, 1, 0]
  ];
  const SLOT_LABELS = {
    '3x_seven': { label: '7-7-7（头奖）', labelEn: '7-7-7 (Jackpot)', pay: 220 },
    '3x_bar': { label: 'BAR-BAR-BAR（大奖）', labelEn: 'BAR-BAR-BAR (Grand)', pay: 66 },
    '3x_pika': { label: '皮卡丘 ×3', labelEn: 'Pikachu ×3', pay: 15 },
    '3x_magneti': { label: '小磁怪 ×3', labelEn: 'Magnemite ×3', pay: 12 },
    '3x_psy': { label: '可达鸭 ×3', labelEn: 'Psyduck ×3', pay: 10 },
    '3x_koki': { label: '大舌贝 ×3', labelEn: 'Shellder ×3', pay: 8 },
    '3x_berry': { label: '蔓莓果 ×3', labelEn: 'Razz Berry ×3', pay: 6 },
    '2x_berry': { label: '前两列 蔓莓果 ×2', labelEn: 'First 2 Razz Berry ×2', pay: 2 },
    '2x_koki': { label: '前两列 大舌贝 ×2', labelEn: 'First 2 Shellder ×2', pay: 1 }
  };
  const mod = (a, b) => ((a % b) + b) % b;
  const spinTable = new Uint16Array(8000);
  let sumPay = 0;
  let sumSq = 0;
  let hitSpins = 0;
  const lineHits = {};
  let ti = 0;
  for (let a = 0; a < 20; a++) {
    for (let b = 0; b < 20; b++) {
      for (let c = 0; c < 20; c++) {
        const grid = [0, 1, 2].map((col) => [0, 1, 2].map((r) => SLOT_REELS[col][mod([a, b, c][col] + r, 20)]));
        let tot = 0;
        for (const rows of SLOT_LINES) {
          const s0 = grid[0][rows[0]];
          const s1 = grid[1][rows[1]];
          const s2 = grid[2][rows[2]];
          if (s0 === s1 && s1 === s2) {
            tot += SLOT_PAY[s0];
            const k = `3x_${s0}`;
            lineHits[k] = (lineHits[k] || 0) + 1;
          } else if (s0 === 'berry' && s1 === 'berry') {
            tot += 2;
            lineHits['2x_berry'] = (lineHits['2x_berry'] || 0) + 1;
          } else if (s0 === 'koki' && s1 === 'koki') {
            tot += 1;
            lineHits['2x_koki'] = (lineHits['2x_koki'] || 0) + 1;
          }
        }
        if (tot > 0) hitSpins++;
        sumPay += tot;
        sumSq += tot * tot;
        spinTable[ti++] = tot;
      }
    }
  }
  const evPerSpin = sumPay / 8000;
  const sdPerSpin = Math.sqrt(sumSq / 8000 - evPerSpin * evPerSpin);
  const goldPerCoin = 2500 / evPerSpin;
  const shinyPity = buildCasinoMilestones(g, referenceApp, goldPerCoin);
  const dexById = new Map(fullList.map(entry => [entry.id, entry]));
  for (const [index, milestone] of shinyPity.entries()) {
    const { id, at, unlock, unlockEn } = milestone;
    const mon = dexById.get(id);
    if (!mon) throw new Error(`Unknown Pachinko reward: ${id}`);
    const coins = at.toLocaleString('en-US');
    mon.habitats.push(`游戏城弹珠机（异色）：${unlock}，第 ${index + 1} 档需在该档投入 ${coins} 枚代币，限领一次。`);
    mon.habitatsEn.push(`Game Corner Pachinko (Shiny): ${unlockEn}. Spend ${coins} Coins in tier ${index + 1} for this one-time reward.`);
  }
  writeJson('pokedex-full.json', {
    total: fullList.length, list: fullList, habitatQuests,
    ...(dexReference.build === '8d943327fc' && { dayCare: dexDayCare(g) }),
    ...(modernForms && { powerNotes: dexPowerNotes(g, moveMap) }),
    ...(dexRules.rules && { dexRules: dexRules.rules })
  });

  const symbolBreakdown = Object.entries(SLOT_LABELS)
    .map(([key, meta]) => {
      const cnt = lineHits[key] || 0;
      const evContrib = (cnt * meta.pay) / 8000;
      return {
        key,
        label: meta.label,
        labelEn: meta.labelEn,
        pay: meta.pay,
        probPct: +(cnt / 80).toFixed(2),
        evContrib: +evContrib.toFixed(4),
        sharePct: +((evContrib / evPerSpin) * 100).toFixed(1)
      };
    })
    .sort((a, b) => b.evContrib - a.evContrib);

  // 确定性伪随机蒙特卡洛（20,000 次）对比 100 万金币预算在 6 个倍率下的真实分布
  let seed = 20261129;
  const rng = () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 7), 61 | seed) ^ seed;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const SPEED_MAP = { 1: 1, 5: 1.5, 10: 2, 50: 3, 100: 4, 250: 5 };
  const budgetComparison = [1, 5, 10, 50, 100, 250].map((mult) => {
    const spins = Math.floor(1_000_000 / (2500 * mult));
    const trials = 20000;
    const out = new Uint32Array(trials);
    let zeros = 0;
    let total = 0;
    for (let tr = 0; tr < trials; tr++) {
      let coins = 0;
      for (let s = 0; s < spins; s++) coins += spinTable[(rng() * 8000) | 0] * mult;
      out[tr] = coins;
      total += coins;
      if (coins === 0) zeros++;
    }
    out.sort();
    return {
      mult,
      betGold: 2500 * mult,
      speedMult: SPEED_MAP[mult],
      skipIntro: mult >= 10,
      spinsPer1M: spins,
      avgCoins: Math.round(total / trials),
      p10Coins: out[Math.floor(trials * 0.1)],
      p50Coins: out[Math.floor(trials * 0.5)],
      p90Coins: out[Math.floor(trials * 0.9)],
      zeroPct: +((zeros / trials) * 100).toFixed(1),
      safeBudgetWan: Math.round((2500 * mult * 200) / 10000)
    };
  });

  const CASINO_BADGE_ZH = {
    Foudre: '雷电徽章',
    Plaine: '标准徽章',
    Dynamo: '电力徽章',
    'Pavé': '铺石徽章',
    Volt: '伏特徽章',
    Tension: '电压徽章'
  };
  const ACHIEVE_REGIONS = new Set(['kanto', 'unova']);
  const casinos = (g.CONFIG.CASINOS || []).map((c) => {
    const regKey = c.regions?.[0] || 'kanto';
    const hasAchieve = ACHIEVE_REGIONS.has(regKey);
    let sumCoins = 0;
    let exclusiveCoins = 0;
    const prizes = (c.prizes || []).map((pr) => {
      const sources = casinoSourcesByMon.get(pr.id) || [];
      const habs = sources.map(({ zh }) => zh);
      const habsEn = sources.map(({ en }) => en);
      const hasSeasonOnly = habs.length > 0 && habs.every((h) => /仅[春夏秋冬]/.test(h));
      let tag = 'wild';
      let tagLabel = '野外可抓（可省）';
      let tagLabelEn = 'Wild Catchable (Skip)';
      if (habs.length === 0) {
        tag = 'exclusive';
        tagLabel = '游戏城独占（必换）';
        tagLabelEn = 'Casino Exclusive (Must Buy)';
        exclusiveCoins += pr.price;
      } else if (hasSeasonOnly) {
        tag = 'seasonal';
        tagLabel = '野外仅限定季（建议换）';
        tagLabelEn = 'Seasonal Wild Only (Recommended)';
      } else if (hasAchieve) {
        tag = 'achieve';
        tagLabel = '仅冲全兑成就换';
        tagLabelEn = 'Achievement Only';
      }
      sumCoins += pr.price;
      return {
        id: pr.id,
        nameZh: pokeNameById(pr.id),
        nameEn: pokeNameEnById(pr.id),
        level: pr.level,
        price: pr.price,
        estGold: Math.round(pr.price * goldPerCoin),
        tag,
        tagLabel,
        tagLabelEn,
        altSources: habs.slice(0, 2),
        altSourcesEn: habsEn.slice(0, 2)
      };
    });
    return {
      region: regKey,
      regionZh: REGION_ZH_MAP[regKey] || regKey,
      regionEn: REGION_EN_MAP[regKey] || regKey,
      nameZh: tZh(c.name),
      nameEn: tEn(c.name),
      badgeZh: CASINO_BADGE_ZH[c.after] || tZh(c.after),
      badgeEn: tEn(c.after),
      hasAchievement: hasAchieve,
      totalCoins: sumCoins,
      totalEstGold: Math.round(sumCoins * goldPerCoin),
      exclusiveCoins,
      prizes
    };
  });

  const allPrizes = casinos.flatMap((c) => c.prizes);
  const totalAllCoins = allPrizes.reduce((a, b) => a + b.price, 0);
  const totalExclusiveCoins = allPrizes.filter((p) => p.tag === 'exclusive').reduce((a, b) => a + b.price, 0);

  writeJson('casino.json', {
    coinPusher: megaGuide.mechanics.coinPusher,
    slots: {
      baseBet: 2500,
      lines: 5,
      totalCombos: 8000,
      evCoinsPerSpin1x: +evPerSpin.toFixed(4),
      sdPerSpin1x: +sdPerSpin.toFixed(2),
      hitRatePct: +((hitSpins / 8000) * 100).toFixed(2),
      goldPerCoin: Math.round(goldPerCoin),
      coinsPer1MGold: Math.round((1_000_000 / 2500) * evPerSpin),
      symbolBreakdown,
      budgetComparison
    },
    prizesSummary: {
      totalCount: allPrizes.length,
      exclusiveCount: allPrizes.filter((p) => p.tag === 'exclusive').length,
      totalAllCoins,
      totalAllEstGold: Math.round(totalAllCoins * goldPerCoin),
      totalExclusiveCoins,
      totalExclusiveEstGold: Math.round(totalExclusiveCoins * goldPerCoin),
      kantoAchieveCoins: casinos.find((c) => c.region === 'kanto')?.totalCoins || 0,
      unovaAchieveCoins: casinos.find((c) => c.region === 'unova')?.totalCoins || 0
    },
    casinos,
    pachinko: {
      unlockNote: '通关关都联盟后解锁',
      unlockNoteEn: 'Unlocked after clearing the Kanto League',
      coinsPerBall: 5,
      multipliers: [
        { qty: 1, cost: 5, intervalMs: 260 },
        { qty: 5, cost: 25, intervalMs: 220 },
        { qty: 10, cost: 50, intervalMs: 150 },
        { qty: 50, cost: 250, intervalMs: 55 },
        { qty: 100, cost: 500, intervalMs: 20 }
      ],
      sidePocketGold: 750,
      centerPocketReward: '神奇糖果 ×1',
      centerPocketRewardEn: 'Rare Candy ×1',
      shinyPity,
      holeDrops: [
        {
          tier: '常见 (53.5%)',
          tierEn: 'Common (53.5%)',
          items: '经验糖果 S (19%)、橙橙果 (17%)、桃桃果 (9%)、蔓莓果 (8.5%)',
          itemsEn: 'Exp. Candy S (19%), Oran Berry (17%), Pecha Berry (9%), Razz Berry (8.5%)'
        },
        {
          tier: '进阶 (25.0%)',
          tierEn: 'Uncommon (25.0%)',
          items: '经验糖果 M (10%)、凰梨果 (5%)、兰萨果 (5%)、文柚果 (5%)',
          itemsEn: 'Exp. Candy M (10%), Pinap Berry (5%), Lansat Berry (5%), Sitrus Berry (5%)'
        },
        {
          tier: '稀有 (16.0%)',
          tierEn: 'Rare (16.0%)',
          items: '随机进化石 (4%)、金色蔓莓果 (3%)、蕉香果 (3%)、谜芝果 (3%)、雾莲果 (3%)',
          itemsEn: 'Random Evolution Stone (4%), Golden Razz Berry (3%), Nanab Berry (3%), Enigma Berry (3%), Rowap Berry (3%)'
        },
        {
          tier: '极稀有 (5.5%)',
          tierEn: 'Ultra Rare (5.5%)',
          items: '靛莓果 (2.5%)、星桃果 (1.5%)、神奇糖果 (1%)、经验糖果 XL (0.5%)',
          itemsEn: 'Bluk Berry (2.5%), Starf Berry (1.5%), Rare Candy (1%), Exp. Candy XL (0.5%)'
        }
      ]
    }
  });
}

writeJson('mega-guide.json', megaGuide);
console.log('同步完成。');
