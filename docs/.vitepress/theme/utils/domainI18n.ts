import enDictData from '../../data/en-dict.json';
import * as ja from './ja-lex';
import { useLocale } from './i18n';
import { caveTranslations } from './undergroundNames.mjs';

const moveMap = (enDictData.moves || {}) as Record<string, string>;
const termMap = (enDictData.terms || {}) as Record<string, string>;

const FLAVOR_EN: Record<string, string> = {
  辣: 'Spicy',
  涩: 'Dry',
  酸: 'Sour',
  苦: 'Bitter',
  甜: 'Sweet'
};

const CAT_EN: Record<string, string> = {
  物攻: 'Physical',
  特攻: 'Special',
  变化: 'Status',
  物攻手: 'Physical',
  特攻手: 'Special',
  双刀偏物攻: 'Mixed (Atk)',
  双刀偏特攻: 'Mixed (SpA)'
};

const TIER_LABEL_EN: Record<string, string> = {
  '裸 R0': 'Bare R0',
  '异色 R0': 'Shiny R0',
  '闪·R1': 'Shiny R1',
  '闪·R2': 'Shiny R2',
  '闪·R5': 'Shiny R5',
  '单味+20% R0': '1-Taste +20% R0',
  '闪·单味 R2': 'Shiny · 1-Taste R2',
  '闪·单味 R5': 'Shiny · 1-Taste R5',
  '终局顶配 R5': 'Endgame Max R5'
};

const UG_THEME_EN: Record<string, string> = {
  ...caveTranslations,
  '淹没洞窟（水 / 草 / 电）': 'Flooded Cavern (Water / Grass / Electric)',
  '熔岩洞窟（火 / 岩 / 地）': 'Volcanic Cavern (Fire / Rock / Ground)',
  '结晶洞窟（冰 / 超能 / 钢）': 'Crystal Cavern (Ice / Psychic / Steel)',
  '幽暗洞窟（恶 / 毒 / 鬼）': 'Dark Cavern (Dark / Poison / Ghost)',
  '远古洞窟（龙 / 格 / 妖）': 'Ancient Cavern (Dragon / Fighting / Fairy)',
  '普通坑道（一般 / 飞行 / 虫）': 'Standard Galleries (Normal / Flying / Bug)'
};

const GEM_TIER_EN: Record<string, string> = {
  蛋白石: 'Opal',
  传说: 'Legendary',
  稀有: 'Rare',
  罕见: 'Uncommon',
  普通: 'Common'
};

const CANDY_ITEM_EN: Record<string, string> = {
  '经验糖果 S': 'Exp. Candy S',
  '经验糖果 M': 'Exp. Candy M',
  '经验糖果 L': 'Exp. Candy L',
  '经验糖果 XL': 'Exp. Candy XL',
  '特大经验糖果': 'Exp. Candy XL',
  神奇糖果: 'Rare Candy'
};

const SPOT_PREFIX_EN: Record<string, string> = {
  联盟冠军: 'League Champion',
  四天王: 'Elite Four',
  银河队基地: 'Team Galactic HQ',
  广播塔: 'Radio Tower',
  N的城堡: "N's Castle",
  巨人洞窟: 'Giant Chasm',
  魁奇思: 'Ghetsis'
};

const TERM_EXTRA_EN: Record<string, string> = {
  红莲岛实验室: 'Cinnabar Lab',
  背盖化石: 'Cover Fossil',
  闪耀洞窟: 'Glittering Cave',
  布拉塔诺博士的研究所: 'Professor Sycamore’s Lab',
  颚之化石: 'Jaw Fossil',
  鳍之化石: 'Sail Fossil',
  香袋: 'Sachet',
  泡沫奶油: 'Whipped Dream',
  妙蛙花进化石: 'Venusaurite',
  喷火龙进化石X: 'Charizardite X',
  喷火龙进化石Y: 'Charizardite Y',
  水箭龟进化石: 'Blastoisinite',
  大嘴娃进化石: 'Mawilite',
  路卡利欧进化石: 'Lucarionite',
  班基拉斯进化石: 'Tyranitarite',
  超级进化: 'Mega Evolution'
};

export function useDomainI18n() {
  const { lang, isEn, pokeName } = useLocale();
  const isJapanese = () => lang.value.startsWith('ja');

  function trTerm(zh: string): string {
    if (zh && isJapanese()) return ja.terms[zh] ?? TERM_EXTRA_EN[zh] ?? termMap[zh] ?? zh;
    if (!zh || !isEn.value) return zh;
    return TERM_EXTRA_EN[zh] || termMap[zh] || zh;
  }

  function trProgressionRestriction(tag: string, id?: number): string {
    if (tag && isJapanese()) return ja.progression(tag, id);
    if (!isEn.value) return tag;
    const match = tag.match(/^(.+?)\((.*)\)$/);
    if (!match) return tag;
    const conditions = match[2]
      .replace(/需([^()]+?)进化/g, (_, weather: string) => {
        const weatherEn: Record<string, string> = { 雨: 'rain', 雨天: 'rain', 暴风雨: 'storm', 雷雨: 'storm', 雾: 'fog', 浓雾: 'fog' };
        return `Evolves in ${weather.split('/').map(part => weatherEn[part.trim()] || part.trim()).join(' / ')}`;
      })
      .replaceAll('仅白天', 'Day only')
      .replaceAll('仅夜晚', 'Night only');
    return `${id === undefined ? trTerm(match[1]) : pokeName(id)} (${conditions})`;
  }

  function trMove(zh: string): string {
    if (zh && isJapanese()) return ja.moves[zh.normalize('NFKC')] ?? moveMap[zh] ?? trTerm(zh);
    if (!zh || !isEn.value) return zh;
    return moveMap[zh] || termMap[zh] || zh;
  }

  function trFlavor(zh: string): string {
    if (zh && isJapanese()) return trTerm(zh);
    if (!zh || !isEn.value) return zh;
    return FLAVOR_EN[zh] || zh;
  }

  function trTasteExpr(zh: string): string {
    if (zh && isJapanese()) return ja.taste(zh);
    if (!zh || !isEn.value) return zh;
    return zh
      .replace('辣（物攻 +20%）', 'Spicy (Atk +20%)')
      .replace('涩（特攻 +20%）', 'Dry (SpA +20%)')
      .replace('酸（物防 +20%）', 'Sour (Def +20%)')
      .replace('苦（特防 +20%）', 'Bitter (SpD +20%)')
      .replace('甜（速度 +20%）', 'Sweet (Spe +20%)')
      .replace('涩（特攻 -20%）', 'Dry (SpA -20%)')
      .replace('辣（物攻 -20%）', 'Spicy (Atk -20%)')
      .replace('甜（速度）', 'Sweet (Spe)')
      .replace('酸（物防）', 'Sour (Def)')
      .replace('苦（特防）', 'Bitter (SpD)');
  }

  function trCat(zh: string): string {
    if (zh && isJapanese()) return ja.categories[zh] ?? trTerm(zh);
    if (!zh || !isEn.value) return zh;
    return CAT_EN[zh] || zh;
  }

  function trTierLabel(zh: string): string {
    if (zh && isJapanese()) return ja.tier(zh);
    if (!zh || !isEn.value) return zh;
    return TIER_LABEL_EN[zh] || zh;
  }

  function trUgTheme(zh: string): string {
    if (zh && isJapanese()) return ja.cavern(zh);
    if (!zh || !isEn.value) return zh;
    return UG_THEME_EN[zh] || zh;
  }

  function trGemTier(zh: string): string {
    if (zh && isJapanese()) return trTerm(zh);
    if (!zh || !isEn.value) return zh;
    return GEM_TIER_EN[zh] || zh;
  }

  function trCandyItem(zh: string): string {
    if (zh && isJapanese()) return trTerm(zh);
    if (!zh || !isEn.value) return zh;
    return CANDY_ITEM_EN[zh] || termMap[zh] || zh;
  }

  function trSpotName(zh: string): string {
    if (zh && isJapanese()) return ja.spot(zh);
    if (!zh || !isEn.value) return zh;
    if (SPOT_PREFIX_EN[zh]) return SPOT_PREFIX_EN[zh];
    if (termMap[zh]) return termMap[zh];
    if (zh.startsWith('四天王：')) {
      const rest = zh.slice(4);
      return `Elite Four: ${termMap[rest] || rest}`;
    }
    return zh;
  }

  function trBreedLabel(zh: string): string {
    if (zh && isJapanese()) return ja.breedLabel(zh);
    if (!zh || !isEn.value) return zh;
    if (zh === '培育屋 1/8 孵蛋') return 'Day Care 1/8 Egg';
    if (zh === '任务后 1/8 孵蛋') return 'Quest-Unlock 1/8 Egg';
    if (zh === '培育屋孵蛋') return 'Day Care Breed';
    if (zh === '任务后可孵蛋') return 'Quest-Unlock Breed';
    if (zh === '化石复活后 1/8 孵蛋') return 'Fossil + 1/8 Egg';
    if (zh === '化石复活/孵蛋') return 'Fossil Revive / Breed';
    if (zh === '野生/定点/赠蛋（禁产蛋）') return 'Wild / Static / Gift (No Breed)';
    if (zh === '不可生蛋·野生闪') return 'Unbreedable (Wild Shiny)';
    const m = zh.match(/^(.+?)孵蛋$/);
    if (m) return `Breed ${termMap[m[1]] || m[1]}`;
    return zh;
  }

  function trSceneTag(zh: string): string {
    if (zh && isJapanese()) return ja.scene(zh);
    if (!zh || !isEn.value) return zh;
    return zh
      .replace(/^精英 Top1 需闪 (\d+) 场$/, 'Elite Top1 Shiny: $1')
      .replace(/^精英 Top1 需味 (\d+) 场$/, 'Elite Top1 Taste: $1')
      .replace(/^精英 Top1 需升阶 (\d+) 场$/, 'Elite Top1 Rank: $1')
      .replace(/^精英前置硬门槛核心（(\d+) 场刚需）$/, 'Elite Prereq Core ($1 required)')
      .replace(/^零传说起步 4 宠之一$/, '0-Legend Starter (1 of 4)')
      .replace(/^地下大洞窟高效刷宝石主力$/, 'Underground Gem Carry')
      .replace(/^全\s*[五六56]\s*(?:地区|区)神兽通池 (\d+) 项 #1$/, 'Global Legend Pool: $1 × #1')
      .replace(/^全神兽 Top 10 出场 (\d+) 次$/, 'Legend Top-10 ×$1')
      .replace(/^全神兽路线出场 (\d+) 次$/, 'Snowball Route ×$1')
      .replace(/^地区联盟不切队冠军成员$/, 'No-Swap League Champion')
      .replace(/^全游走神兽通刷队员$/, 'All-Roamer Sweep Member')
      .replace(/^方块首领 (\d+)\/(\d+) 场（通用主力）$/, 'Pokéblock Boss $1/$2 (Core)')
      .replace(/^方块首领 (\d+)\/(\d+) 场$/, 'Pokéblock Boss $1/$2')
      .replace(/^地下通道 (\d+)\/(\d+) 主题$/, 'Underground $1/$2 Themes')
      .replace(/^糖果工厂低保 (\d+)\/(\d+) \+ 冲层 (\d+) 次$/, 'Candy 50F $1/$2 + Push ×$3')
      .replace(/^糖果工厂低保 (\d+)\/(\d+)$/, 'Candy 50F $1/$2')
      .replace(/^糖果工厂冲层 (\d+) 次$/, 'Candy Push ×$1');
  }

  function trTargetBuild(zh: string): string {
    if (zh && isJapanese()) return ja.build(zh);
    if (!zh || !isEn.value) return zh;
    return zh
      .replace('异色（+10%）', 'Shiny (+10%)')
      .replace('满口味（+20%）', 'Full Taste (+20%)')
      .replace('直接喂满 16 颗（+20.0%）', 'Feed 16 cubes (+20.0%)')
      .replace('喂满 16 颗（+20.0%）', 'Feed 16 cubes (+20.0%)')
      .replace('培育屋刷闪', 'Daycare Shiny')
      .replace('闪光', 'Shiny')
      .replace('满口味', 'Max Taste')
      .replace('（精英 I 稳过）', ' (Elite I Safe)')
      .replace('（精英 III/IV 刚需）', ' (Elite III/IV Required)')
      .replace('（地下/高难通刷）', ' (Underground / Endgame Carry)');
  }

  function trCostText(s?: string): string {
    if (s && isJapanese()) return ja.cost(s);
    if (!s || !isEn.value) return s || '-';
    return s
      .replace('全员裸面板 R0', 'All Bare R0')
      .replace('裸面板 R0', 'Bare R0')
      .replace('单味+20% R0', '1-Taste +20% R0')
      .replace('零传说', '0-Legend')
      .replace(/全\s*[六6]\s*(?:个\s*)?(?:冒险|地区|区)\s*通池/g, 'Pool Across All 6 Regions')
      .replace(/全\s*[六6]\s*(?:个\s*)?(?:地区|区)/g, 'All 6 Regions')
      .replace(/(\d+)\s*地区/g, '$1 Regions')
      .replace(/(?:Mega\s*石|超级石)/g, 'Mega Stone')
      .replace(/(?:Mega\s*进化|超级进化)/g, 'Mega Evolution')
      .replace(/含\s*Mega/g, 'including Mega forms')
      .replace(/(\d+)\s*颗?\s*蛋白石/g, (_, count: string) => `${count} ${count === '1' ? 'Opal' : 'Opals'}`)
      .replace(/蛋白石/g, 'Opal')
      .replace(/裸\s*R0/g, 'Bare R0')
      .replace(/闪\+满口味\s*/g, 'Shiny+Taste ')
      .replace(/闪\+(\d+)%/g, 'Shiny +$1%')
      .replace(/共\s*(\d+)\s*阶\s*\/\s*(\d+)\s*颗宝石\((?:含传说(\d+)阶|0传说阶)\)/g,
        (_, ranks: string, gems: string, legendary?: string) => {
          const total = ranks + (ranks === '1' ? ' rank' : ' ranks');
          const materials = gems + (gems === '1' ? ' gem' : ' gems');
          return total + ' / ' + materials + ' (' + (legendary ?? '0') + ' Legendary ' + (legendary === '1' ? 'rank' : 'ranks') + ')';
        })
      .replace(/共\s*(\d+)\s*阶宝石\(0传说阶\)/g, '$1 Gems (0 Leg)')
      .replace(/共\s*(\d+)\s*阶宝石\(含传说(\d+)\)/g, '$1 Gems ($2 Leg)')
      .replace(/(\d+)\s*宝石/g, '$1 Gems')
      .replace(/(\d+)\s*闪\(([^)]+)\)/g, (_, count: string, reqs: string) => {
        const translated = reqs.split('/').map((req) =>
          req.trim().replace(/^(.+?)闪图(\d+)%$/, (_, region: string, pct: string) => `${trTerm(region)} Shiny Dex ${pct}%`)
        );
        return `${count} Shiny (${translated.join(' / ')})`;
      })
      .replace(/(\d+)\s*闪/g, '$1 Shiny')
      .replace(/(\d+)\s*口味\(共(\d+)颗\)/g, '$1 Taste ($2 cubes)')
      .replace(/(\d+)\s*口味/g, '$1 Taste')
      .replace(/(\d+)\s*天然味\(0颗\)/g, '$1 Natural Taste (0 cubes)')
      .replace(/(\d+)\s*天然味/g, '$1 Natural Taste')
      .replace(/共(\d+)颗/g, '$1 cubes')
      .replace(/异色/g, 'Shiny')
      .replace(/满味/g, 'Taste')
      .replace(/口味/g, 'Taste')
      .replace(/辣/g, 'Spicy')
      .replace(/涩/g, 'Dry')
      .replace(/酸/g, 'Sour')
      .replace(/苦/g, 'Bitter')
      .replace(/甜/g, 'Sweet')
      .replace(/闪/g, 'Shiny')
      .replace(/味/g, 'Taste');
  }

  function trObtainTip(zh: string, monId?: number): string {
    if (zh && isJapanese()) return ja.obtain(zh, monId);
    if (!zh || !isEn.value) return zh;
    let m = zh.match(/^抓捕初阶「(.+?)」放入培育屋，配异色亲代与靛莓果出闪$/);
    if (m) return `Catch base form "${termMap[m[1]] || m[1]}" and breed with Shiny parent + Bluk Berries (1/8).`;
    m = zh.match(/^先通过主线或地下挖掘复活「(.+?)」，再放进培育屋 1\/8 刷闪$/);
    if (m) return `Revive fossil "${termMap[m[1]] || m[1]}" from story/Underground, then breed at 1/8 Shiny odds.`;
    m = zh.match(/^(.+?)（仅此途径|无法孵蛋）/);
    if (m && monId) return `${pokeName(monId)} cannot breed — obtain via wild/static/gift encounter.`;
    return zh
      .replace('游戏城弹珠机保底或兑换后 1/8 孵蛋', 'Game Corner Pachinko pity or coin exchange, then 1/8 breeding')
      .replace('禁产蛋（仅限野外/定点/剧情刷闪）', 'Cannot breed (wild / static / story encounter only)');
  }

  return {
    trTerm,
    trProgressionRestriction,
    trMove,
    trFlavor,
    trTasteExpr,
    trCat,
    trTierLabel,
    trUgTheme,
    trGemTier,
    trCandyItem,
    trSpotName,
    trBreedLabel,
    trSceneTag,
    trTargetBuild,
    trCostText,
    trObtainTip
  };
}
