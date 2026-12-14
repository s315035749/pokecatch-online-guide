<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import megaGuide from '../../data/mega-guide.json';
import metaData from '../../data/meta.json';
import { megaTab, syncMegaTabFromUrl, type MegaTabKey } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import { getTypeTextColor } from '../utils/typeColor';
import { pokemonSpriteUrl } from '../utils/sprite';
import PokemonSlot from './PokemonSlot.vue';

const { isEn, t, tf, typeName, localePath } = useLocale();
const activeTab = megaTab;

const typeMap = (metaData.types || {}) as Record<string, { key: string; zh: string; en?: string; color: string }>;

// --- Tab & URL sync ---
const TABS: { key: MegaTabKey; zh: string; en: string; cnt?: number }[] = [
  { key: 'rules', zh: '规则总览', en: 'Rules' },
  { key: 'stones', zh: '超级石速查', en: 'Mega Stones', cnt: megaGuide.counts.regularMegas },
  { key: 'raids', zh: '团体战与晶洞', en: 'Raids & Geodes' },
  { key: 'gems', zh: '至尊宝石与形态', en: 'Supreme Gems & Forms', cnt: megaGuide.counts.totalForms },
  { key: 'collection', zh: '收藏奖励', en: 'Collection' }
];

type TocItem = { id: string; zh: string; en: string; badge?: string | number };

const currentToc = computed<TocItem[]>(() => {
  switch (activeTab.value) {
    case 'rules':
      return [
        { id: 'sec-lookup', zh: '查进化来源', en: 'Find a form' },
        { id: 'sec-unlock', zh: '解锁条件', en: 'Requirements' },
        { id: 'sec-lifecycle', zh: '进化 / 取回 / 放生', en: 'Evolve / Revert / Release' },
        { id: 'sec-modes', zh: '玩法限制', en: 'Team limits' },
        { id: 'sec-dex', zh: '图鉴与异色加成', en: 'Dex & Shiny Bonus' },
        { id: 'sec-changelog', zh: 'v0.6.0–0.6.21 变更', en: 'v0.6.0–0.6.21 Notes' }
      ];
    case 'stones':
      return [
        { id: 'sec-stone-finder', zh: '搜索与筛选', en: 'Search & Filter' },
        { id: 'sec-multi-farm', zh: '多石同图连刷', en: 'Multi-Stone Routes', badge: megaGuide.multiStoneRoutes.length },
        { id: 'sec-stone-list', zh: '超级石清单', en: 'Stone Directory', badge: `${filteredStones.value.length}/${megaGuide.counts.regularMegas}` }
      ];
    case 'raids':
      return [
        { id: 'sec-legend-raids', zh: '周二传说超级团体战', en: 'Tuesday Legendary Raids', badge: megaGuide.counts.legendRaids },
        { id: 'sec-chapter-raids', zh: '章节天气超级团体战', en: 'Chapter Mega Raids', badge: megaGuide.counts.chapterRaids },
        { id: 'sec-geode-shop', zh: '地下至尊晶洞', en: 'Supreme Geode' },
        { id: 'sec-coin-pusher', zh: '密阿雷推币机', en: 'Coin Pusher' }
      ];
    case 'gems':
      return [
        { id: 'sec-gem-sources', zh: '至尊宝石 2 大来源', en: '2 Supreme Gem Sources' },
        { id: 'sec-rank-table', zh: 'R1–R5 升阶与倍率', en: 'Rank 1–5 Scaling' },
        { id: 'sec-form-diffs', zh: '形态变化', en: 'Form changes', badge: filteredForms.value.length }
      ];
    case 'collection':
      return [
        { id: 'sec-frames', zh: '相框奖励', en: 'Frames' },
        { id: 'sec-looks', zh: '训练家装扮', en: 'Trainer Looks', badge: megaGuide.collection.looks.length },
        { id: 'sec-cutscenes', zh: '可回放过场', en: 'Cutscenes', badge: megaGuide.collection.cutscenes.length }
      ];
    default:
      return [];
  }
});

function scrollToSection(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  if (target instanceof HTMLDetailsElement) target.open = true;
  target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}

async function goTo(tab: MegaTabKey, id: string) {
  activeTab.value = tab;
  await nextTick();
  scrollToSection(id);
}

function syncFromLocation() {
  syncMegaTabFromUrl();
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q');
  if (q && activeTab.value === 'gems') formQuery.value = q;
  if (q && activeTab.value === 'rules' && params.get('tab') === 'rules') lookupQuery.value = q;
  if (q) {
    stoneQuery.value = q;
    if (!params.get('tab')) activeTab.value = 'stones';
  }
  const cat = params.get('cat');
  if (cat && STONE_CAT_KEYS.has(cat)) {
    stoneCategory.value = cat as StoneCategoryFilter;
    if (!params.get('tab')) activeTab.value = 'stones';
  }
}

watch(activeTab, (tab) => {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (tab === 'rules' && !url.searchParams.has('q') && !url.searchParams.has('cat')) url.searchParams.delete('tab');
  else url.searchParams.set('tab', tab);
  window.history.replaceState(window.history.state, '', url.toString());
});

onMounted(() => {
  syncFromLocation();
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', syncFromLocation);
  }
});

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', syncFromLocation);
  }
});

// --- Helpers ---
function typeStyle(tp: string) {
  return {
    backgroundColor: typeMap[tp]?.color || '#7c8696',
    color: getTypeTextColor(tp)
  };
}

function normalizeQuery(str: string): string {
  return str
    .toLowerCase()
    .replace(/ｘ/g, 'x')
    .replace(/ｙ/g, 'y')
    .replace(/\s+/g, '')
    .trim();
}

function fmtNum(n: number | null | undefined): string {
  return typeof n === 'number' ? n.toLocaleString() : '—';
}

// --- Tab 1: Rules static structured data ---
const UNLOCK_STEPS = [
  {
    step: 1,
    titleZh: '抵达卡洛斯地区',
    titleEn: 'Reach Kalos',
    descZh: '通关合众主线，前往卡洛斯后即可打开「收藏 › 超级石」。',
    descEn: 'Clear the Unova story and travel to Kalos to unlock Collection › Mega Stones.'
  },
  {
    step: 2,
    titleZh: '剧情必得 4 颗普通超级石',
    titleEn: 'Get four normal stones in the story',
    descZh: 'Ch.86 博士研究所选御三家、Ch.87 胜超级大嘴娃、Ch.90 胜可尔妮、Ch.96 胜超级班基拉斯。',
    descEn: 'Ch.86 Sycamore Lab starter, Ch.87 Mega Mawile, Ch.90 Korrina, and Ch.96 Mega Tyranitar.'
  },
  {
    step: 3,
    titleZh: '联盟前限制出身地区',
    titleEn: 'Before the Kalos League',
    descZh: '通关卡洛斯联盟前，卡洛斯超级石仅用于卡洛斯侧宝可梦，已升阶个体可直接进化并保留等阶。',
    descEn: 'Until the Kalos League is cleared, Kalos Mega Stones only work on Kalos-side Pokémon (ranked Pokémon can Mega Evolve and keep their rank).'
  },
  {
    step: 4,
    titleZh: '通关卡洛斯联盟',
    titleEn: 'Clear the Kalos League',
    descZh: '解除跨区限制，开放其余 80 个超级石收集槽和周二传说超级团体战。至尊晶洞有 10% 的概率掉落超级石。',
    descEn: 'Lifts region separation and unlocks the remaining 80 stone slots, 10% Supreme Geode stone drops, and Tuesday Legendary Mega Raids.'
  }
];

interface ModeRule {
  modeZh: string;
  modeEn: string;
  unlockZh: string;
  unlockEn: string;
  limitZh: string;
  limitEn: string;
  tone: 'ok' | 'purple' | 'neutral' | 'warn' | 'danger';
  optZh: string;
  optEn: string;
  noteZh: string;
  noteEn: string;
}

const MODE_RULES: ModeRule[] = [
  {
    modeZh: '主线冒险',
    modeEn: 'Adventure',
    unlockZh: '默认开放',
    unlockEn: 'Always open',
    limitZh: '每队 1 只',
    limitEn: '1 per team',
    tone: 'neutral',
    optZh: '无',
    optEn: 'No',
    noteZh: '隔离期按出身侧；从超级石盒进化会同步清理冲突 Mega。',
    noteEn: 'Side-locked before League; evolving from Mega Stones enforces the 1-Mega party limit.'
  },
  {
    modeZh: '精英神兽',
    modeEn: 'Elite Legends',
    unlockZh: '地下通道 + 捕获本体',
    unlockEn: 'Underground + base owned',
    limitZh: '每队 1 只',
    limitEn: '1 per team',
    tone: 'neutral',
    optZh: '无',
    optEn: 'No',
    noteZh: '传说／原始 Mega 同时占用每队 1 只传说／幻兽席位。',
    noteEn: 'Legendary/Primal Megas also consume the 1 Legendary/Mythical slot.'
  },
  {
    modeZh: '精英联盟',
    modeEn: 'Elite Leagues',
    unlockZh: '地下通道 + 通关该区联盟',
    unlockEn: 'Underground + region League',
    limitZh: '每队 1 只',
    limitEn: '1 per team',
    tone: 'neutral',
    optZh: '无',
    optEn: 'No',
    noteZh: '按地区过滤候选；传说 Mega 同步占 1 传说位。',
    noteEn: 'Filtered by region; Legendary Megas also count toward the 1-Legendary limit.'
  },
  {
    modeZh: '周二传说超级团体战',
    modeEn: 'Tuesday Legendary Mega Raid',
    unlockZh: '卡洛斯联盟 + 持有基础种',
    unlockEn: 'Kalos League + base owned',
    limitZh: '每队 1 只',
    limitEn: '1 per team',
    tone: 'neutral',
    optZh: '无',
    optEn: 'No',
    noteZh: '传说 Mega 同步占 1 传说位；禁止带与首领相同的基础物种。',
    noteEn: 'Legendary Megas take the 1-Legendary slot; same base species as boss is blocked.'
  },
  {
    modeZh: '对战塔',
    modeEn: 'Battle Tower',
    unlockZh: '丰缘联盟',
    unlockEn: 'Hoenn League',
    limitZh: '可多只同场',
    limitEn: 'Multiple allowed',
    tone: 'ok',
    optZh: '自动按总面板取前 6',
    optEn: 'Auto top-6 by stats',
    noteZh: '自动从仓库和地下快照取存活前 6；同形态 ID 普通与异色仅留 1 只。',
    noteEn: 'Auto-picks top 6 living Pokémon; normal & shiny of the same Mega ID share one slot.'
  },
  {
    modeZh: '地下通道',
    modeEn: 'Underground',
    unlockZh: '神奥森林徽章',
    unlockEn: 'Sinnoh Forest Badge',
    limitZh: '每队 1 只（并发各队可各带 1 只）',
    limitEn: '1 per expedition (multiple across slots)',
    tone: 'purple',
    optZh: '支持',
    optEn: 'Yes',
    noteZh: '每队恰 3 人，每日最多 10 次；多支远征队可各派 1 只不同 Mega。',
    noteEn: '3-slot teams, up to 10 runs/day; concurrent expeditions may each bring a different Mega.'
  },
  {
    modeZh: '世界首领（破盾）',
    modeEn: 'World Boss (Shield)',
    unlockZh: '神奥联盟',
    unlockEn: 'Sinnoh League',
    limitZh: '每波 1 只（日计最多 3 只）',
    limitEn: '1 per wave (up to 3/day)',
    tone: 'purple',
    optZh: '自动配队',
    optEn: 'Auto-team',
    noteZh: '每天 3 波 × 6 人，当天出战个体不可复用；异色破盾加成固定 +10%。',
    noteEn: '3 waves of 6/day, no same-day reuse; shinies get a flat +10% bonus in shield phase.'
  },
  {
    modeZh: '世界首领（捕捉）',
    modeEn: 'World Boss (Capture)',
    unlockZh: '破盾阶段结束后',
    unlockEn: 'After shield breaks',
    limitZh: '每队 1 只',
    limitEn: '1 per team',
    tone: 'neutral',
    optZh: '支持',
    optEn: 'Yes',
    noteZh: '使用常规 6 人事件队。',
    noteEn: 'Uses standard 6-slot event team.'
  },
  {
    modeZh: '糖果工厂',
    modeEn: 'Candy Factory',
    unlockZh: '丰缘冠军',
    unlockEn: 'Hoenn Champion',
    limitZh: '每队 1 只',
    limitEn: '1 per team',
    tone: 'neutral',
    optZh: '无',
    optEn: 'No',
    noteZh: '每日 1 次，最多 6 人，排除隔离侧。',
    noteEn: 'Once daily, up to 6 slots; excludes separated region side.'
  },
  {
    modeZh: '宝可方块首领',
    modeEn: 'Pokéblock Boss',
    unlockZh: '合众联盟',
    unlockEn: 'Unova League',
    limitZh: '每队 1 只',
    limitEn: '1 per team',
    tone: 'neutral',
    optZh: '支持',
    optEn: 'Yes',
    noteZh: '每日 1 次，最多 10 人，排除隔离侧。',
    noteEn: 'Once daily, up to 10 slots; excludes separated region side.'
  },
  {
    modeZh: '每日异色团体战',
    modeEn: 'Daily Shiny Raid',
    unlockZh: '关都冠军 + 对应区通关',
    unlockEn: 'Kanto Champ + region clear',
    limitZh: '己方 2 人限 1 只',
    limitEn: '1 in your 2 slots',
    tone: 'neutral',
    optZh: '支持',
    optEn: 'Yes',
    noteZh: '好友盟友快照若带 Mega 不占己方名额。',
    noteEn: 'Friend ally snapshots with Megas do not count against your limit.'
  },
  {
    modeZh: '活动传说',
    modeEn: 'Event Legends',
    unlockZh: '当前构建未启用',
    unlockEn: 'Disabled in current build',
    limitZh: '启用时每队 1 只',
    limitEn: '1 per team when active',
    tone: 'neutral',
    optZh: '启用时支持',
    optEn: 'Yes when active',
    noteZh: 'v0.6.21 中 CONFIG.EVENT.ENABLED = false。',
    noteEn: 'CONFIG.EVENT.ENABLED = false in v0.6.21.'
  },
  {
    modeZh: '培育屋',
    modeEn: 'Day Care',
    unlockZh: '默认开放',
    unlockEn: 'Always open',
    limitZh: '可入住，禁产蛋',
    limitEn: 'Allowed; no eggs',
    tone: 'warn',
    optZh: '—',
    optEn: '—',
    noteZh: '全部 50 只不可产蛋；每 5 分钟产糖并练级，糖果家族与基础种分离。',
    noteEn: 'None of the 50 forms lay eggs; generates candy & XP every 5 min (separate candy family from base).'
  },
  {
    modeZh: '玩家交换 / 放生',
    modeEn: 'Trades / Release',
    unlockZh: '—',
    unlockEn: '—',
    limitZh: '禁止交换 / 非传说可放生',
    limitEn: 'No trades / non-legend releasable',
    tone: 'danger',
    optZh: '—',
    optEn: '—',
    noteZh: '所有 Mega 不可交易；放生非传说 Mega 自动返还同色超级石。',
    noteEn: 'Megas cannot be traded; releasing a non-legendary Mega refunds its matching Mega Stone.'
  }
];

// --- Tab 2: Mega Stones Finder ---
type StoneCategoryFilter = 'all' | 'story' | 'milestone' | 'chapter_raid' | 'spot' | 'wild' | 'geode' | 'casino';

const STONE_CATS: { key: StoneCategoryFilter; zh: string; en: string }[] = [
  { key: 'all', zh: '全部', en: 'All' },
  { key: 'story', zh: '主线剧情', en: 'Story' },
  { key: 'milestone', zh: '里程碑与培育', en: 'Milestones & Day Care' },
  { key: 'chapter_raid', zh: '章节团体战', en: 'Chapter Raids' },
  { key: 'spot', zh: '带队拾取', en: 'Team Spots' },
  { key: 'wild', zh: '野怪掉落', en: 'Wild Drops' },
  { key: 'geode', zh: '地下至尊晶洞', en: 'Supreme Geode' },
  { key: 'casino', zh: '游戏城推币机', en: 'Coin Pusher' }
];
const STONE_CAT_KEYS = new Set<string>(STONE_CATS.map((c) => c.key));
const STONE_CAT_LABEL: Record<string, { zh: string; en: string }> = Object.fromEntries(
  STONE_CATS.map((c) => [c.key, { zh: c.zh, en: c.en }])
);

const stoneCategory = ref<StoneCategoryFilter>('all');
const stoneQuery = ref('');
const showHints = ref(true);

const stoneCatCounts = computed<Record<StoneCategoryFilter, number>>(() => {
  const counts: Record<string, number> = { all: megaGuide.stones.length };
  for (const c of STONE_CATS) {
    if (c.key === 'all') continue;
    counts[c.key] = megaGuide.stones.filter((s) => s.categories.includes(c.key)).length;
  }
  return counts as Record<StoneCategoryFilter, number>;
});

type Stone = typeof megaGuide.stones[number];
type MegaForm = typeof megaGuide.forms[number];
const stonesByForm = new Map(megaGuide.stones.map(s => [s.megaId, s] as const));
const raidsByForm = new Map(megaGuide.legendRaids.map(r => [r.foeId, r] as const));
const formsById = new Map(megaGuide.forms.map(f => [f.id, f] as const));

function matchesStone(s: Stone, q: string) {
    const chapterQuery = q.match(/^(?:ch\.?([0-9]+)|第([0-9]+)章)$/);
    if (q === String(s.megaId) || q === `#${s.baseId}`) return true;
    const sources = [
      ...s.normalSourcesZh,
      ...s.normalSourcesEn,
      ...s.shinySourcesZh,
      ...s.shinySourcesEn
    ];
    if (chapterQuery) {
      const chapter = Number(chapterQuery[1] ?? chapterQuery[2]);
      return s.wildLocations.some((location) => location.chapter === chapter) ||
        sources.some((source) => [...source.matchAll(/\bCh\.\s*([0-9]+)\b/gi)].some((match) => Number(match[1]) === chapter));
    }
    const hay = normalizeQuery(
      [
        s.nameZh,
        s.nameEn,
        s.baseNameZh,
        s.baseNameEn,
        s.stoneZh,
        s.stoneEn,
        s.stoneFr,
        s.hintZh,
        s.hintEn,
        s.hintFr,
        ...sources,
        ...s.wildLocations.flatMap(({ zh, en }) => [zh, en])
      ].join(' ')
    );
    return hay.includes(q);
}

const filteredStones = computed(() => {
  const q = normalizeQuery(stoneQuery.value);
  return megaGuide.stones.filter(s =>
    (stoneCategory.value === 'all' || s.categories.includes(stoneCategory.value)) && (!q || matchesStone(s, q))
  );
});

// Group by primaryCategory when viewing "all" without search query, so the 42 stones form a clear hierarchy
const groupedStones = computed(() => {
  if (stoneCategory.value !== 'all' || stoneQuery.value.trim()) {
    const label = STONE_CAT_LABEL[stoneCategory.value] || { zh: '筛选结果', en: 'Filtered Results' };
    return [
      {
        key: stoneCategory.value,
        zh: stoneQuery.value.trim() ? '搜索结果' : label.zh,
        en: stoneQuery.value.trim() ? 'Search Results' : label.en,
        items: filteredStones.value
      }
    ].filter((g) => g.items.length > 0);
  }
  const order: Exclude<StoneCategoryFilter, 'all'>[] = [
    'story',
    'milestone',
    'chapter_raid',
    'spot',
    'wild',
    'geode',
    'casino'
  ];
  return order
    .map((key) => ({
      key,
      zh: STONE_CAT_LABEL[key].zh,
      en: STONE_CAT_LABEL[key].en,
      items: filteredStones.value.filter((s) => s.primaryCategory === key)
    }))
    .filter((g) => g.items.length > 0);
});

function isSameNormalAndShiny(s: typeof megaGuide.stones[number]): boolean {
  return (
    s.dualRule === 'split_90_10' &&
    s.normalSourcesZh.length === s.shinySourcesZh.length &&
    s.normalSourcesZh.every((v, i) => v === s.shinySourcesZh[i])
  );
}

function resetStoneFilters() {
  stoneCategory.value = 'all';
  stoneQuery.value = '';
}

// --- Tab 3: Raids & Geodes ---
const chapterWeatherFilter = ref<string>('all');
const CHAPTER_WEATHERS = [
  { key: 'all', zh: '全部', en: 'All' },
  { key: 'gale', zh: '狂风', en: 'Gale' },
  { key: 'rain', zh: '下雨', en: 'Rain' },
  { key: 'storm', zh: '雷暴', en: 'Storm' },
  { key: 'snow', zh: '下雪', en: 'Snow' },
  { key: 'blizzard', zh: '暴风雪', en: 'Blizzard' },
  { key: 'none', zh: '无天气要求', en: 'Any Weather' }
];

const filteredChapterRaids = computed(() => {
  if (chapterWeatherFilter.value === 'all') return megaGuide.chapterRaids;
  if (chapterWeatherFilter.value === 'none') return megaGuide.chapterRaids.filter((r) => !r.weather);
  return megaGuide.chapterRaids.filter((r) => r.weather === chapterWeatherFilter.value);
});

const LEGEND_TIERS = [
  { tier: 'I', zh: '直获普通 Lv.100 形态', en: 'Direct Normal Lv.100 Form', tone: 'brand' },
  { tier: 'II', zh: '主属性至尊宝石 ×1', en: 'Primary Supreme Gem ×1', tone: 'neutral' },
  { tier: 'III', zh: '专属动态相框', en: 'Animated Frame', tone: 'purple' },
  { tier: 'IV', zh: '主属性至尊宝石 ×1', en: 'Primary Supreme Gem ×1', tone: 'neutral' },
  { tier: 'V', zh: '副属性至尊宝石 ×1 + 开 ✦', en: 'Secondary Supreme Gem ×1 + Unlock ✦', tone: 'ok' },
  { tier: '✦', zh: '异色 1% 捕获（无保底）', en: '1% Shiny Catch (No Pity)', tone: 'warn' }
];

// --- Tab 4: Supreme Gems & Forms ---
type FormFilterKey = 'all' | 'supreme' | 'rare' | 'uncommon' | 'type_changed' | 'stat_drop' | 'move_diff';
const formFilter = ref<FormFilterKey>('all');
const formQuery = ref('');

const FORM_FILTERS: { key: FormFilterKey; zh: string; en: string; cnt: number }[] = [
  { key: 'all', zh: '全部形态', en: 'All Forms', cnt: megaGuide.counts.totalForms },
  { key: 'supreme', zh: '至尊（传说／原始）', en: 'Supreme (Legend/Primal)', cnt: megaGuide.counts.supremeForms },
  { key: 'rare', zh: '稀有', en: 'Rare', cnt: megaGuide.counts.rareForms },
  { key: 'uncommon', zh: '罕见', en: 'Uncommon', cnt: megaGuide.counts.uncommonForms },
  { key: 'type_changed', zh: '属性变化', en: 'Type Changed', cnt: megaGuide.counts.typeChanged },
  { key: 'stat_drop', zh: '能力降档', en: 'Stat Drops', cnt: megaGuide.counts.statDrop },
  { key: 'move_diff', zh: '招式增减', en: 'Move Changes', cnt: megaGuide.counts.moveDiff }
];

const filteredForms = computed(() => {
  const q = normalizeQuery(formQuery.value);
  return megaGuide.forms.filter((f) => {
    if (formFilter.value === 'supreme' && f.rarity !== 'supreme') return false;
    if (formFilter.value === 'rare' && f.rarity !== 'rare') return false;
    if (formFilter.value === 'uncommon' && f.rarity !== 'uncommon') return false;
    if (formFilter.value === 'type_changed' && !f.typeChanged) return false;
    if (formFilter.value === 'stat_drop' && !f.hasStatDrop) return false;
    if (formFilter.value === 'move_diff' && !f.hasMoveDiff) return false;
    return !q || matchesForm(f, q);
  });
});

function matchesForm(f: MegaForm, q: string) {
    if (q === String(f.id) || q === `#${f.baseId}`) return true;
    const stone = stonesByForm.get(f.id);
    const hay = normalizeQuery(
      [
        stone?.stoneZh, stone?.stoneEn, stone?.stoneFr,
        f.nameZh,
        f.nameEn,
        f.baseNameZh,
        f.baseNameEn,
        f.rarityZh,
        f.rarityEn,
        f.rankGemZh,
        f.rankGemEn,
        ...f.types.flatMap(tp => [typeName(tp), typeMap[tp]?.zh, typeMap[tp]?.en, tp]),
        ...f.movesAdded.map((m) => `${m.zh} ${m.en}`),
        ...f.movesRemoved.map((m) => `${m.zh} ${m.en}`)
      ].join(' ')
    );
    return hay.includes(q);
}

const lookupQuery = ref('');
const lookupResults = computed(() => {
  const q = normalizeQuery(lookupQuery.value);
  if (!q) return [];
  return megaGuide.forms.flatMap(form => {
    const stone = stonesByForm.get(form.id);
    const raid = raidsByForm.get(form.id);
    const raidMatch = raid && [raid.zoneZh, raid.zoneEn, raid.burstZh, raid.burstEn]
      .some(text => normalizeQuery(text).includes(q));
    if (!matchesForm(form, q) && !(stone && matchesStone(stone, q)) && !raidMatch) return [];
    return [{ form, stone, raid }];
  });
});

function viewForm(id: number) {
  const form = formsById.get(id);
  if (!form) return;
  formQuery.value = t(form.nameZh, form.nameEn);
  formFilter.value = 'all';
  goTo('gems', 'sec-form-diffs');
}

function viewSource(id: number) {
  const stone = stonesByForm.get(id);
  if (stone) {
    stoneQuery.value = t(stone.stoneZh, stone.stoneEn);
    stoneCategory.value = 'all';
    goTo('stones', 'sec-stone-finder');
  } else if (raidsByForm.has(id)) {
    goTo('raids', `legend-${id}`);
  }
}

function viewChapterRaid(id: number) {
  chapterWeatherFilter.value = 'all';
  goTo('raids', `chapter-raid-${id}`);
}

const STAT_HEADERS = [
  { zh: 'HP', en: 'HP' },
  { zh: '物攻', en: 'Atk' },
  { zh: '防御', en: 'Def' },
  { zh: '特攻', en: 'SpA' },
  { zh: '特防', en: 'SpD' },
  { zh: '速度', en: 'Spe' }
];

const RANK_ROWS = [
  { rank: 1, need: 1, cum: 1, mult: '×1.150', xp: '×1.50' },
  { rank: 2, need: 2, cum: 3, mult: '×1.323', xp: '×2.25' },
  { rank: 3, need: 3, cum: 6, mult: '×1.521', xp: '×3.38' },
  { rank: 4, need: 4, cum: 10, mult: '×1.749', xp: '×5.06' },
  { rank: 5, need: 5, cum: 15, mult: '×2.011', xp: '×7.59' }
];

function fmtDiff(v: number): string {
  if (v > 0) return `+${v}`;
  return String(v);
}
</script>

<template>
  <div class="mega-wrap">
    <!-- 移动端一级页签兜底 -->
    <div class="pc-tabs pc-mobile-only" role="tablist" :aria-label="t('切换超级进化板块', 'Select Mega Evolution Section')">
      <button
        v-for="tab in TABS"
        :key="tab.key"
        type="button"
        role="tab"
        :aria-selected="activeTab === tab.key"
        class="pc-tab"
        :class="{ active: activeTab === tab.key }"
        @click="activeTab = tab.key"
      >
        <span>{{ t(tab.zh, tab.en) }}</span>
        <span v-if="tab.cnt" class="mega-tab-cnt">{{ tab.cnt }}</span>
      </button>
    </div>

    <nav class="mega-toc-bar" :aria-label="t('本页目录', 'On this tab')">
      <span class="mega-toc-label">{{ t('直达', 'Jump to') }}</span>
      <button
        v-for="item in currentToc"
        :key="item.id"
        type="button"
        class="mega-toc-btn"
        @click="scrollToSection(item.id)"
      >
        <span>{{ t(item.zh, item.en) }}</span>
        <span v-if="item.badge !== undefined" class="mega-toc-badge">{{ item.badge }}</span>
      </button>
    </nav>

    <!-- ================================================================
         Tab 1：规则总览
         ================================================================ -->
    <template v-if="activeTab === 'rules'">
      <section id="sec-lookup" class="mega-sec lookup">
        <h2><label for="mega-lookup">{{ t('想获得哪种形态？', 'Which form do you want?') }}</label></h2>
        <div class="lookup-search">
          <input id="mega-lookup" v-model="lookupQuery" type="search" class="pc-input"
            :placeholder="t('搜宝可梦、超级石、招式或章节，如 Ch.86', 'Search Pokémon, stone, move or chapter, e.g. Ch.86')" />
          <span role="status">{{ lookupQuery.trim() ? tf('匹配 {n} / {total} 种形态', '{n} of {total} forms', { n: lookupResults.length, total: megaGuide.forms.length }) : tf('共 {n} 种形态', '{n} forms', { n: megaGuide.forms.length }) }}</span>
        </div>
        <template v-if="lookupQuery.trim()">
          <div v-if="!lookupResults.length" class="lookup-empty">
            {{ t('没有匹配的形态。试试基础种名称或超级石名称。', 'No matching forms. Try a base species or Mega Stone name.') }}
            <button type="button" class="jump" @click="lookupQuery = ''">{{ t('清空搜索', 'Clear search') }}</button>
          </div>
          <div v-else class="lookup-results">
            <div v-for="{ form, stone, raid } in lookupResults" :key="form.id" class="lookup-entry">
              <img :src="pokemonSpriteUrl(form.id)" width="64" height="64" alt="" loading="lazy" />
              <div>
                <strong>{{ t(form.nameZh, form.nameEn) }}</strong>
                <div v-if="stone">{{ tf('{base} + 同色{stone}', '{base} + matching {stone}', { base: t(form.baseNameZh, form.baseNameEn), stone: t(stone.stoneZh, stone.stoneEn) }) }}</div>
                <div v-else-if="raid">{{ tf('通关卡洛斯联盟并持有{base}，周二在{zone}挑战。', 'Clear the Kalos League and own {base}. Battle at {zone} on Tuesday.', { base: t(form.baseNameZh, form.baseNameEn), zone: t(raid.zoneZh, raid.zoneEn) }) }}</div>
                <span class="pc-meta">{{ tf('升阶：{gem}', 'Rank up: {gem}', { gem: t(form.rankGemZh, form.rankGemEn) }) }}</span>
              </div>
              <div class="jump-row">
                <button class="jump" type="button" @click="viewSource(form.id)">{{ stone ? t('查超级石来源', 'Find stone') : t('查团体战', 'Find raid') }}</button>
                <button class="jump" type="button" @click="viewForm(form.id)">{{ t('看形态变化', 'Compare form') }}</button>
              </div>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="lookup-entry">
            <img :src="pokemonSpriteUrl(megaGuide.stones[0].megaId)" width="64" height="64" alt="" />
            <div>
              <strong>{{ tf('{n} 种形态需要超级石', '{n} forms need a Mega Stone', { n: megaGuide.counts.regularMegas }) }}</strong>
              <div>{{ tf('抵达卡洛斯后，用与基础种同色的超级石进化。普通石和异色石共占 {n} 个收集槽。', 'Reach Kalos and match the stone to the base Pokémon’s color. Normal and shiny stones fill {n} collection slots.', { n: megaGuide.counts.stoneSlots }) }}</div>
            </div>
            <button type="button" class="jump" @click="goTo('stones', 'sec-stone-finder')">{{ t('查超级石来源', 'Find a stone') }} →</button>
          </div>
          <div class="lookup-entry">
            <img :src="pokemonSpriteUrl(megaGuide.legendRaids[0].foeId)" width="64" height="64" alt="" />
            <div>
              <strong>{{ tf('{n} 种形态从周二团体战直接获得', 'Get {n} forms directly from Tuesday raids', { n: megaGuide.counts.legendRaids }) }}</strong>
              <div>{{ t('通关卡洛斯联盟并持有对应基础种。首次通过 I 阶可获得普通 Lv.100 形态，无需超级石。', 'Clear the Kalos League and own the base species. Tier I awards the normal Lv.100 form, no stone needed.') }}</div>
            </div>
            <button type="button" class="jump" @click="goTo('raids', 'sec-legend-raids')">{{ t('查周二轮换', 'Check rotation') }} →</button>
          </div>
        </template>
        <div class="jump-row">
          <button class="jump" type="button" @click="goTo('gems', 'sec-form-diffs')">{{ t('比较形态', 'Compare forms') }}</button>
          <button class="jump" type="button" @click="goTo('gems', 'sec-rank-table')">{{ t('查升阶消耗', 'Rank costs') }}</button>
          <a class="jump" :href="withBase(localePath('/guide/legendary-challenges?mode=mega-raid'))">{{ t('查看传说团体战配队', 'Legendary raid teams') }}</a>
        </div>
      </section>

      <!-- 1.1 解锁进度 -->
      <section id="sec-unlock" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('什么时候能用超级石？', 'When can you use Mega Stones?') }}</span>
          <span class="pc-meta">v{{ megaGuide.gameVersion }}</span>
        </div>
        <div class="mega-steps-grid">
          <div v-for="s in UNLOCK_STEPS" :key="s.step" class="mega-step-card">
            <div class="mega-step-head">
              <span class="mega-step-no">{{ s.step }}</span>
              <strong>{{ t(s.titleZh, s.titleEn) }}</strong>
            </div>
            <p class="mega-step-desc">{{ t(s.descZh, s.descEn) }}</p>
          </div>
        </div>
      </section>

      <!-- 1.2 进化 / 取回 / 放生 -->
      <section id="sec-lifecycle" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('为什么不能进化或取回超级石？', 'What blocks evolution or stone recovery?') }}</span>
        </div>

        <div class="mega-alert ok">
          <strong>{{ t('进化和取回都保留等阶。', 'Evolution and stone recovery keep your rank. ') }}</strong>
          <span>{{ t('42 种超级石形态按稀有度使用罕见或稀有宝石。只有 8 种传说或原始形态需要至尊宝石。', 'The 42 stone forms use Uncommon or Rare Gems. Only the 8 Legendary or Primal forms need Supreme Gems.') }}</span>
        </div>

        <div class="mega-tri-grid">
          <div class="mega-info-card">
            <div class="mega-card-head">
              <strong>{{ t('超级进化', 'Mega Evolve') }}</strong>
              <span class="pc-badge pc-badge-ok">{{ t('保留等阶', 'Keeps Rank') }}</span>
            </div>
            <ul class="mega-list">
              <li>{{ t('须为对应基础种（任意等阶均可直接进化并保留 Rank）；普通石配普通、异色石配异色。', 'Requires exact base species at any rank (preserves current Rank); normal stone for normal, shiny stone for shiny.') }}</li>
              <li>{{ t('在培育屋、地下远征、交易／寄售中或已持有同形态同色时不可进化。', 'Blocked while in Day Care, Underground, trade/market, or if you already own that same form and color.') }}</li>
              <li>{{ t('保留等级、XP、等阶（Rank）、口味、禁招、闪光、出身地区与按比例换算的当前 HP。', 'Keeps level, XP, Rank, Taste, banned moves, shiny status, origin region, and proportional HP.') }}</li>
              <li>{{ t('从超级石盒进化同样执行每队 1 Mega，自动移出队内冲突 Mega。', 'Evolving from Mega Stones enforces the 1-Mega limit across active and saved teams.') }}</li>
            </ul>
          </div>

          <div class="mega-info-card">
            <div class="mega-card-head">
              <strong>{{ t('取回超级石', 'Take Back Mega Stone') }}</strong>
              <span class="pc-badge pc-badge-purple">{{ t('v0.6.2 支持带阶取回', 'Rank Kept in v0.6.2') }}</span>
            </div>
            <ul class="mega-list">
              <li>{{ t('在 Mega 宝可梦资料卡操作，退回基础形态并返还同色超级石，同时保留当前等阶。', 'Reverts the Pokémon on its card to base form, returns its matching stone to your bag, and preserves its current Rank.') }}</li>
              <li>{{ t('适用于全部 42 种超级石形态（各等阶均可取回）；仅 8 只周二传说直获形态无超级石可取回。', 'Works for all 42 stone-evolved Megas at any rank; only the 8 Tuesday raid-obtained forms have no stone to take back.') }}</li>
              <li>{{ t('在培育屋、地下远征或交易中不可取回；当前在冒险队内允许直接取回。', 'Blocked in Day Care, Underground, or trade; allowed while inside your adventure party.') }}</li>
              <li>{{ t('保留等级、XP、等阶、口味、禁招、闪光及已登记的 Mega 图鉴。', 'Preserves level, XP, Rank, Taste, banned moves, shiny status, and Mega Pokédex registration.') }}</li>
            </ul>
          </div>

          <div class="mega-info-card">
            <div class="mega-card-head">
              <strong>{{ t('放生返还与家族位', 'Release Refund & Family Room') }}</strong>
              <span class="pc-badge pc-badge-neutral">{{ t('v0.6.01+', 'v0.6.01+') }}</span>
            </div>
            <ul class="mega-list">
              <li>{{ t('放生非传说 Mega（含已升阶个体）后，同色超级石自动返还至可用库存。', 'Releasing a non-legendary Mega (even if ranked) refunds its matching Mega Stone.') }}</li>
              <li>{{ t('旧档历史放生记录在重新加载游戏时由系统自动核对补发。', 'Historically released Megas are reconciled and refunded automatically on load.') }}</li>
              <li>{{ t('抵达卡洛斯后，每个可用的非传说 Mega 形态为其家族额外增加 +1 容量（喷火龙 X/Y 共 +2）。', 'In Kalos, each available non-legendary Mega adds +1 family storage slot (+2 for Charizard X/Y).') }}</li>
              <li>{{ t('既可直接对已有高阶基础种超级进化并保阶，也可利用额外家族位同时保留基础种与 Mega 形态。', 'You can either Mega Evolve an already-ranked base Pokémon directly (keeping its rank) or use the extra family slot to keep both base and Mega forms.') }}</li>
            </ul>
          </div>
        </div>
      </section>

      <!-- 1.3 全 14 玩法准入矩阵 -->
      <section id="sec-modes" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('各玩法能带几只 Mega？', 'How many Megas can you bring?') }}</span>
          <span class="pc-meta">{{ t('8 只传说／原始 Mega 同步占用精英模式的 1 传说席位', 'The 8 Legendary/Primal Megas also use the 1-Legendary slot in Elite modes') }}</span>
        </div>

        <div class="pc-table-wrap">
          <table class="pc-table">
            <thead>
              <tr>
                <th>{{ t('玩法', 'Mode') }}</th>
                <th>{{ t('解锁前置', 'Unlock') }}</th>
                <th>{{ t('Mega 上限', 'Mega Limit') }}</th>
                <th>{{ t('一键优化', 'Optimize') }}</th>
                <th>{{ t('关键细节', 'Details') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in MODE_RULES" :key="m.modeEn">
                <td class="mega-nowrap"><strong>{{ t(m.modeZh, m.modeEn) }}</strong></td>
                <td class="mega-nowrap">{{ t(m.unlockZh, m.unlockEn) }}</td>
                <td class="mega-nowrap">
                  <span class="pc-badge" :class="`pc-badge-${m.tone}`">{{ t(m.limitZh, m.limitEn) }}</span>
                </td>
                <td class="mega-nowrap">{{ t(m.optZh, m.optEn) }}</td>
                <td>{{ t(m.noteZh, m.noteEn) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 1.4 图鉴与异色加成 + 1.5 版本演进 -->
      <div class="mega-dual-grid">
        <section id="sec-dex" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('异色 Mega 怎么计入图鉴？', 'How do Shiny Megas count toward the Pokédex?') }}</span>
          </div>
          <ul class="mega-list">
            <li>
              <strong>{{ t('不计入地区分母：', 'Excluded from denominators: ') }}</strong>
              {{ t('全部 50 只 Mega 不计入 6 区普通或异色图鉴分母。关都至卡洛斯异色分母依次为 146 / 94 / 125 / 91 / 138 / 66。', 'All 50 Megas do not inflate regular or Shiny Dex denominators (Shiny denominators Kanto→Kalos: 146 / 94 / 125 / 91 / 138 / 66).') }}
            </li>
            <li>
              <strong>{{ t('反哺原地区异色格：', 'Credits base species: ') }}</strong>
              {{ t('拥有某基础种的异色 Mega 登记，即视同点亮原基础种在原地区的异色图鉴格。', 'Registering a Shiny Mega credits its base species in that base species’ regional Shiny Dex.') }}
            </li>
            <li>
              <strong>{{ t('异色加成按基础种原地区计算（v0.6.21）：', 'Shiny combat bonus reads base species’ region (v0.6.21): ') }}</strong>
              {{ t('开启卡洛斯后，各 Mega 归入基础种所属地区并紧随基础种排列。异色 Mega 战斗全属性加成读基础种原地区异色图鉴，每满 10% 加 2%（上限 +20%）；如异色超级喷火龙读关都、异色超级巨金怪读丰缘、异色超级蒂安希读卡洛斯。', 'Once Kalos opens, each Mega sits right after its base species in that species’ regional Pokédex. A Shiny Mega’s stat bonus uses its base species’ regional Shiny Dex (+2% per 10%, up to +20%; e.g., Kanto for Shiny Mega Charizard, Hoenn for Shiny Mega Metagross, Kalos for Shiny Mega Diancie).') }}
            </li>
            <li>
              <strong>{{ t('副本特例：', 'Mode notes: ') }}</strong>
              {{ t('v0.6.1 已修复地下远征正确读取异色图鉴加成；世界首领破盾阶段异色固定按 +10% 计。', 'v0.6.1 fixed Underground expeditions to apply Shiny Dex bonus; World Boss shield phase uses a flat +10% for shinies.') }}
            </li>
          </ul>
        </section>

        <details id="sec-changelog" class="mega-sec guide-notes">
          <summary>{{ t('查看 v0.6.0 至 v0.6.21 的变化', 'See changes from v0.6.0 to v0.6.21') }}</summary>
          <ul class="mega-list">
            <li>
              <span class="pc-badge pc-badge-neutral">v0.6.0</span>
              {{ t('开放卡洛斯地区与超级石盒。上线 42 种双色超级石、8 只周二传说团体战、章节超级团体战与地下 150F+ 第 5 档晶洞。', 'Added Kalos, Mega Stone case, 42 dual-color stones, 8 Tuesday Legendary Mega Raids, chapter Mega Raids, and 150F+ Tier-5 Geodes.') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-neutral">v0.6.01</span>
              {{ t('修复整条进化链招式继承。新增放生返石、旧档补发、高阶宝石合成（v0.6.2 暂撤）、联盟前限区与多余喷火龙石回收。', 'Fixed full-line move inheritance; added release refunds, high-tier gem fusion (temporarily removed in v0.6.2), pre-League stone side lock, and duplicate Charizardite cleanup.') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-neutral">v0.6.1</span>
              {{ t('新增“取回超级石”与柜台 5,000 碎片高阶宝石（v0.6.21 暂撤）。石盒进化执行 1 Mega 限制，超级大嘴娃／班基拉斯改为必胜首领，并修复呆壳兽贴图与远征异色加成。', 'Added "Take back the Mega Stone", 1-Mega enforcement from Mega Stones, 5,000-Shard high-tier counter offers (removed in v0.6.21), mandatory Mega Mawile/Tyranitar boss rules, Mega Slowbro sprite, and Underground shiny bonus.') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-purple">v0.6.2</span>
              {{ t('支持带阶双向进化与取回超级石。新增“至尊”稀有度：仅 8 只传说／原始 Mega 消耗 9 属性至尊宝石，42 只非传说 Mega 改用常规宝石并退还历史投入。更名至尊宝石与至尊晶洞，移除 3 传说宝石合成。章节团体战掉石 5%→3%，6 颗野外石下调，至尊晶洞权重 1/4 但掉石 5%→10%，差不多娃娃进化石 100→25 蛋。', 'Enabled rank-preserving bidirectional Mega Evolve & Take Back Stone; added Supreme rarity (only the 8 Legendary/Primal Megas use 9-type Supreme Gems; the 42 non-legendary Megas use regular gems with past gem refunds); renamed Supreme Gem / Supreme Geode and removed 3-Legendary-Gem fusion; chapter raid drop 5%→3%, 6 wild stone drops lowered, Supreme Geode weight cut to 1/4 with stone drop raised 5%→10%, and Audinite lowered 100→25 eggs.') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-ok">v0.6.21</span>
              {{ t('异色 Mega 战斗加成与图鉴排布改归基础种原地区（紧随基础种之后）。章节天气超级团体战支持离线推进，天气结束后剩余时间回原章节继续。地下柜台暂撤至尊宝石；修复远征带阶 Mega 归零。差不多娃娃单独配百变怪恢复产自己蛋，仅同屋有其他亲代时照看孵蛋。9 只基础种升档，与对应 Mega 稀有度统一。', 'Shiny Mega combat bonus and Pokédex placement now follow the base species’ region (listed right after their base form). Chapter weather Mega Raids progress offline and resume the origin chapter after weather ends. Removed Supreme Gems from the Underground Counter and fixed ranked Megas resetting in expeditions. Audino alone with Ditto lays its own eggs again (watches over births only with another parent). Raised 9 base species to match their Megas’ rarities.') }}
            </li>
          </ul>
        </details>
      </div>
    </template>

    <!-- ================================================================
         Tab 2：超级石速查（42 种 / 84 槽）
         ================================================================ -->
    <template v-else-if="activeTab === 'stones'">
      <section id="sec-stone-finder" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('在哪里获得超级石？', 'Where can you find a Mega Stone?') }}</span>
          <span class="pc-meta" role="status">{{ tf('匹配 {n} / {total} 种', '{n} of {total} stones', { n: filteredStones.length, total: megaGuide.stones.length }) }}</span>
        </div>
        <div class="pc-controls mega-stone-controls">
          <input
            v-model="stoneQuery"
            type="search"
            class="pc-input mega-search"
            :placeholder="t('搜章节号、地点、宝可梦、石名或谜面…', 'Search by chapter (Ch.53), location, Pokémon, stone, or hint…')"
            :aria-label="t('搜索超级石', 'Search Mega Stones')"
          />
          <button type="button" class="pc-btn" :aria-pressed="showHints" @click="showHints = !showHints">
            {{ showHints ? t('隐藏谜面', 'Hide Hints') : t('显示谜面', 'Show Hints') }}
          </button>
          <button
            v-if="stoneQuery || stoneCategory !== 'all'"
            type="button"
            class="pc-btn"
            @click="resetStoneFilters"
          >
            {{ t('重置筛选', 'Reset') }}
          </button>
        </div>

        <!-- 7 大获取渠道快捷筛选 -->
        <div class="mega-chip-row" role="group" :aria-label="t('按获取渠道筛选超级石', 'Filter Mega Stones by Source')">
          <button
            v-for="c in STONE_CATS"
            :key="c.key"
            type="button"
            class="pc-chip"
            :class="{ active: stoneCategory === c.key }"
            :aria-pressed="stoneCategory === c.key"
            @click="stoneCategory = c.key"
          >
            <span>{{ t(c.zh, c.en) }}</span>
            <span class="mega-chip-cnt">{{ stoneCatCounts[c.key] }}</span>
          </button>
        </div>

        <details class="pc-details" style="margin-top: 12px;">
          <summary>{{ t('普通石和异色石怎么掉落？', 'How do normal and shiny stones drop?') }}</summary>
          <ul class="mega-list" style="margin-top: 6px;">
            <li>
              <strong>{{ t('缺色 90 / 10 补齐（野怪、带队拾取、推币机、至尊晶洞）：', '90 / 10 Missing-Color Fill (Wild, Spots, Coin Pusher, Supreme Geodes): ') }}</strong>
              {{ t('两色都缺时 90% 出普通石、10% 出异色石；已有一色时下次必定出另一色；两色集齐后移出候选。与野怪或队员是否异色无关。', 'When missing both colors: 90% Normal / 10% Shiny. Owning one guarantees the other next; owning both removes it from the pool. Independent of foe/team shininess.') }}
            </li>
            <li>
              <strong>{{ t('首领颜色直掉（旧地区 9 场章节天气团体战）：', 'Boss-Color Drop (9 Chapter Weather Raids): ') }}</strong>
              {{ t('每场独立 10% 刷出异色首领，胜后 3% 掉同色石（双缺时每胜普通 2.7%、异色 0.3%）。抽到已拥有颜色作废，不会转为另一色。', 'Each battle rolls 10% shiny boss; winning has a 3% chance to drop that boss’s color (2.7% normal / 0.3% shiny when missing both). Duplicate colors are discarded.') }}
            </li>
            <li>
              <strong>{{ t('精确分色（剧情、可尔妮、R5 升阶、对战塔、培育屋）：', 'Exact Color Split (Story, Korrina, Rank 5, Tower, Day Care): ') }}</strong>
              {{ t('剧情 4 处仅给普通石；Ch.90 通关后可尔妮战 100% 给异色石；对战塔 165F 普通 / 200F 异色；R5 升阶与培育屋分别按普通／异色个体发放。', 'Story grants normal stones only; post-League Korrina guarantees shiny Lucarionite; Battle Tower 165F/200F; Rank 5 and Day Care match the Pokémon’s color.') }}
            </li>
          </ul>
        </details>
      </section>

      <!-- 多石同图连刷速查（全 102 章自动核算可同时刷取 2–3 种超级石的最优章节） -->
      <details id="sec-multi-farm" class="mega-sec guide-notes">
        <summary>{{ t('通关卡洛斯联盟后，哪些章节能同时刷 2 至 3 种超级石？', 'Which chapters offer 2 or 3 stones per loop after the Kalos League?') }}</summary>

        <div class="pc-table-wrap">
          <table class="pc-table mega-multi-table">
            <thead>
              <tr>
                <th>{{ t('章节', 'Chapter') }}</th>
                <th>{{ t('同刷上限', 'Max') }}</th>
                <th>{{ t('生效条件与同步产出', 'Active Window & Stones') }}</th>
                <th>{{ t('推荐树果', 'Berry') }}</th>
                <th>{{ t('实战要点 / 同章团体战', 'Notes & Chapter Raid') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in megaGuide.multiStoneRoutes" :key="r.chapter">
                <td class="mega-nowrap">
                  <div><strong>Ch.{{ r.chapter }} {{ isEn ? r.regionEn : r.regionZh }}</strong></div>
                  <div class="pc-meta">{{ isEn ? r.chapterNameEn : r.chapterNameZh }} · {{ tf('{n} 战/轮', '{n} fights/loop', { n: r.totalBattles }) }}</div>
                </td>
                <td class="mega-nowrap">
                  <span class="pc-badge" :class="r.maxStones >= 3 ? 'pc-badge-ok' : 'pc-badge-purple'">
                    {{ tf('{n} 石同刷', '{n} Stones', { n: r.maxStones }) }}
                  </span>
                </td>
                <td>
                  <div v-for="(w, wi) in r.windows" :key="wi" class="mega-multi-win">
                    <span class="pc-tag mega-multi-cond">{{ isEn ? w.condEn : w.condZh }}</span>
                    <div class="mega-multi-stones">
                      <span v-for="st in w.stones" :key="st.key" class="mega-multi-item">
                        <PokemonSlot
                          :id="st.megaId"
                          :name="isEn ? st.stoneEn : st.stoneZh"
                          variant="mini"
                        />
                        <span class="pc-meta">
                          {{ isEn ? st.nodeEn : st.nodeZh }} ·
                          <template v-if="st.kind === 'wild'">
                            <template v-if="st.berryExpDropPct != null && st.berryExpDropPct !== st.expDropPct">
                              {{ st.expDropPct ?? 0 }}% → <strong :class="st.berryExpDropPct > (st.expDropPct ?? 0) ? 'mega-berry-lift' : ''">{{ st.berryExpDropPct }}%</strong>{{ t('/轮', '/loop') }}
                            </template>
                            <template v-else>
                              {{ tf('{p}%/轮', '{p}%/loop', { p: st.expDropPct ?? 0 }) }}
                            </template><template v-if="st.shared">{{ t('（X/Y 共享）', ' (X/Y shared)') }}</template>
                          </template>
                          <template v-else>
                            {{ tf('带 {team} 拾取 1%', 'Bring {team} (1% spot)', { team: (isEn ? st.teamEn : st.teamZh)?.join('+') || '' }) }}
                          </template>
                        </span>
                      </span>
                    </div>
                  </div>
                </td>
                <td class="mega-multi-berry">
                  <div class="mega-berry-head">
                    <span class="pc-rarity-pill" :class="`is-${r.recommendedBerry.rarity}`">
                      <span class="pc-rarity-dot" aria-hidden="true"></span>
                      {{ isEn ? r.recommendedBerry.en : r.recommendedBerry.zh }} · {{ isEn ? r.recommendedBerry.effectEn : r.recommendedBerry.effectZh }}
                    </span>
                    <span v-if="r.recommendedBerry.liftPct > 0" class="pc-badge pc-badge-ok">
                      +{{ r.recommendedBerry.liftPct }}%
                    </span>
                  </div>
                  <div v-if="r.recommendedBerry.conditionalZh" class="pc-meta" style="margin-top: 4px;">
                    {{ isEn ? r.recommendedBerry.conditionalEn : r.recommendedBerry.conditionalZh }}
                  </div>
                  <div v-if="r.recommendedBerry.alt" class="pc-meta" style="margin-top: 4px;">
                    {{ tf('{cond}可换：{berry}', '{cond}: switch to {berry}', {
                      cond: isEn ? r.recommendedBerry.alt.condEn : r.recommendedBerry.alt.condZh,
                      berry: isEn ? r.recommendedBerry.alt.en : r.recommendedBerry.alt.zh
                    }) }}
                  </div>
                  <div class="mega-berry-note">{{ isEn ? r.recommendedBerry.noteEn : r.recommendedBerry.noteZh }}</div>
                </td>
                <td class="mega-multi-note">
                  <div>{{ isEn ? r.noteEn : r.noteZh }}</div>
                  <div v-if="r.chapterRaids.length" class="mega-multi-raids">
                    <span v-for="cr in r.chapterRaids" :key="cr.key" class="pc-badge pc-badge-warn">
                      {{ tf('同章团体战：{stone}（{w}）', 'Raid: {stone} ({w})', { stone: isEn ? cr.stoneEn : cr.stoneZh, w: isEn ? cr.weatherEn : cr.weatherZh }) }}
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <ul class="mega-list" style="margin-top: 10px;">
          <li>
            <strong>{{ t('树果生效边界：', 'Berry scope: ') }}</strong>
            {{ t('树果不直接提高掉石率或 10% 异色石概率，仅通过改变野生遇敌权重提速；星桃果（异色 ×2）对异色超级石无效，榴石果（群战 ×2）为负收益（群战仅最后 1 只判 1 次掉石，拉长单轮耗时）。', 'Berries never raise drop rates or the 10% shiny stone roll—they only shift wild encounter weights. Starf Berry (Shiny ×2) does not affect shiny Mega Stones, and Pomeg Berry (Horde ×2) slows farming because a horde rolls Mega.drop only once on the final KO.') }}
          </li>
          <li>
            <strong>{{ t('注意（Ch.102 朋友狩猎不能多石同刷）：', 'Caution (Ch.102 Friend Safari cannot multi-farm): ') }}</strong>
            {{ t('朋友狩猎场按每日单属性轮换，幼基拉斯／沙基拉斯（岩／地）与大嘴娃（钢／妖精）不会同日刷新；戴鲁比在此仅白天出现，无法满足黑鲁加进化石的夜晚条件。', 'Friend Safari rotates one type per day, so Larvitar/Pupitar (Rock/Ground) and Mawile (Steel/Fairy) never spawn on the same day; Houndour only spawns during daytime there, so Houndoominite (Night) cannot drop.') }}
          </li>
          <li>
            <strong>{{ t('说明（Ch.39 送神山山顶双拾取顺序）：', 'Note (Ch.39 Mt. Pyre dual-spot priority): ') }}</strong>
            {{ t('夜雾同时携带恰雷姆与诅咒娃娃时，系统先判恰雷姆进化石；待其出点等待拾取或双色集齐后，才会轮到诅咒娃娃进化石。', 'On Foggy Nights with Medicham and Banette, Medichamite rolls first; Banettite rolls once Medichamite is waiting on the ground or both colors are owned.') }}
          </li>
        </ul>
      </details>

      <section id="sec-stone-list" class="mega-sec">
        <div v-if="!groupedStones.length" class="pc-empty">
          <p style="margin: 0 0 10px;">{{ t('没有找到匹配的超级石。换个关键词或清空筛选试试。', 'No matching Mega Stones. Try another keyword or reset filters.') }}</p>
          <button type="button" class="pc-btn" @click="resetStoneFilters">{{ t('重置筛选', 'Reset') }}</button>
        </div>

        <div v-for="group in groupedStones" :key="group.key" class="mega-stone-group">
          <div class="mega-group-head">
            <h2 class="mega-group-title">{{ t(group.zh, group.en) }}</h2>
            <span class="pc-badge pc-badge-neutral">{{ group.items.length }}</span>
            <span v-if="group.key === 'story'" class="pc-meta">
              {{ t('单档必得 4 颗（Ch.86 关都御三家四选一，其余 3 颗须野生 1% 刷取）', '4 guaranteed per save (pick 1 of 4 Kanto starters in Ch.86; other 3 are 1% wild drops)') }}
            </span>
          </div>

          <div class="mega-stone-grid">
            <article v-for="s in group.items" :key="s.key" class="mega-stone-card">
              <div class="msc-head">
                <PokemonSlot
                  :id="s.megaId"
                  :name="isEn ? s.nameEn : s.nameZh"
                  :sub-text="isEn ? `${s.stoneEn} · ${s.stoneFr}` : `${s.stoneZh} · ${s.stoneEn}`"
                  variant="inline"
                />
                <div class="msc-badges">
                  <span
                    v-for="tp in s.types"
                    :key="tp"
                    class="pc-type-pill"
                    :data-type="tp"
                    :style="typeStyle(tp)"
                  >
                    {{ typeName(tp) }}
                  </span>
                </div>
              </div>

              <div class="msc-tags">
                <span v-for="cat in s.categories" :key="cat" class="pc-tag">
                  {{ t(STONE_CAT_LABEL[cat]?.zh || cat, STONE_CAT_LABEL[cat]?.en || cat) }}
                </span>
                <span v-if="s.typeChanged" class="pc-badge pc-badge-purple">{{ t('进化变属性', 'Type Change') }}</span>
                <span v-if="s.dualRule === 'raid_boss_color'" class="pc-badge pc-badge-warn">{{ t('重色作废', 'Dupes Discarded') }}</span>
              </div>

              <div class="msc-sources">
                <div class="msc-src-row">
                  <span class="msc-color-tag normal">{{ t('普通石', 'Normal') }}</span>
                  <div class="msc-src-text">
                    <div v-for="(line, i) in (isEn ? s.normalSourcesEn : s.normalSourcesZh)" :key="i">{{ line }}</div>
                  </div>
                </div>
                <div class="msc-src-row">
                  <span class="msc-color-tag shiny">{{ t('异色石', 'Shiny') }}</span>
                  <div class="msc-src-text">
                    <template v-if="isSameNormalAndShiny(s)">
                      <span class="pc-meta">{{ t('同普通石途径（双缺时 90% 普通 / 10% 异色，已有普通后必出异色）', 'Same source as Normal (90% Normal / 10% Shiny when missing both; guaranteed Shiny once Normal is owned)') }}</span>
                    </template>
                    <template v-else>
                      <div v-for="(line, i) in (isEn ? s.shinySourcesEn : s.shinySourcesZh)" :key="i">{{ line }}</div>
                    </template>
                  </div>
                </div>
              </div>

              <div v-if="s.wildLocations.length" class="msc-hint">
                <span class="msc-hint-label">{{ t('野生掉落路线', 'Wild Drop Locations') }}</span>
                <ul class="msc-location-list">
                  <li v-for="location in s.wildLocations" :key="location.en">{{ isEn ? location.en : location.zh }}</li>
                </ul>
              </div>

              <div class="jump-row">
                <button class="jump" type="button" @click="viewForm(s.megaId)">{{ t('看形态变化', 'Compare form') }}</button>
                <button v-if="s.categories.includes('chapter_raid')" class="jump" type="button" @click="viewChapterRaid(s.megaId)">{{ t('查开战条件', 'Raid conditions') }}</button>
                <button v-if="s.categories.includes('geode')" class="jump" type="button" @click="goTo('raids', 'sec-geode-shop')">{{ t('查晶洞掉落', 'Geode drops') }}</button>
                <button v-if="s.categories.includes('casino')" class="jump" type="button" @click="goTo('raids', 'sec-coin-pusher')">{{ t('查推币机奖励', 'Coin pusher rewards') }}</button>
                <button class="jump" type="button" @click="goTo('rules', 'sec-lifecycle')">{{ t('查进化条件', 'Evolution requirements') }}</button>
              </div>
              <div v-if="showHints" class="msc-hint">
                <span class="msc-hint-label">{{ t('石盒谜面', 'Case Hint') }}</span>
                <span>{{ isEn ? s.hintEn : s.hintZh }}</span>
              </div>
            </article>
          </div>
        </div>
      </section>
    </template>

    <!-- ================================================================
         Tab 3：团体战与晶洞
         ================================================================ -->
    <template v-else-if="activeTab === 'raids'">
      <!-- 3.1 周二传说超级团体战 -->
      <section id="sec-legend-raids" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('周二能直接获得哪些形态？', 'Which forms can you earn on Tuesdays?') }}</span>
          <a class="pc-btn pc-btn-sm" :href="withBase(localePath('/guide/legendary-challenges?mode=mega-raid'))">
            {{ t('查看精英配队', 'View Raid Teams') }} →
          </a>
        </div>

        <div class="mega-facts-strip">
          <span><strong>{{ t('开放时段：', 'Window: ') }}</strong>{{ t('巴黎时间每周二 00:00–24:00（北京时间冬令时周二 07:00–周三 07:00）', 'Tuesdays 00:00–24:00 Europe/Paris (UTC+1/+2)') }}</span>
          <span><strong>{{ t('前置要求：', 'Requirement: ') }}</strong>{{ t('通关卡洛斯联盟 + 持有对应基础传说／幻兽', 'Clear Kalos League + own the base Legendary/Mythical') }}</span>
          <span><strong>{{ t('跨周进度：', 'Progress: ') }}</strong>{{ t('按首领跨周永久保留，无每日次数上限，满 8 怒释放专属招式', 'Saved per boss across weeks; unlimited retries; 8-rage burst') }}</span>
        </div>

        <!-- 6 阶奖励流 -->
        <div class="mega-tier-strip">
          <div v-for="tr in LEGEND_TIERS" :key="tr.tier" class="mega-tier-pill">
            <span class="pc-badge" :class="`pc-badge-${tr.tone}`">{{ tr.tier }}</span>
            <span>{{ t(tr.zh, tr.en) }}</span>
          </div>
        </div>

        <div class="pc-table-wrap" style="margin-top: 12px;">
          <table class="pc-table">
            <thead>
              <tr>
                <th>{{ t('位次', '#') }}</th>
                <th>{{ t('首领', 'Boss') }}</th>
                <th>{{ t('场地与天气', 'Zone & Weather') }}</th>
                <th>{{ t('满怒招式', 'Rage Move') }}</th>
                <th>{{ t('至尊宝石 (II·IV→V)', 'Supreme Gems (II·IV→V)') }}</th>
                <th>{{ t('I / V / ✦ 阶 HP', 'I / V / ✦ HP') }}</th>
                <th>{{ t('本地兜底排期*', 'Fallback Date*') }}</th>
                <th>{{ t('配队', 'Teams') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in megaGuide.legendRaids" :key="b.foeId" :id="`legend-${b.foeId}`">
                <td class="pc-num"><strong>#{{ b.rotationOrder }}</strong></td>
                <td>
                  <PokemonSlot
                    :id="b.foeId"
                    :name="isEn ? b.nameEn : b.nameZh"
                    :sub-text="tf('需持有 {base}', 'Needs {base}', { base: isEn ? b.baseNameEn : b.baseNameZh })"
                    variant="inline"
                  />
                  <button class="jump" type="button" @click="viewForm(b.foeId)">{{ t('看形态变化', 'Compare form') }}</button>
                </td>
                <td>
                  <div>{{ isEn ? b.zoneEn : b.zoneZh }}</div>
                  <div class="pc-meta">{{ isEn ? b.weatherEn : b.weatherZh }}</div>
                </td>
                <td class="mega-nowrap">{{ isEn ? b.burstEn : b.burstZh }}</td>
                <td class="mega-nowrap">
                  <span class="pc-type-pill" :data-type="b.gemMain" :style="typeStyle(b.gemMain)">{{ typeName(b.gemMain) }}</span>
                  <span class="mega-arrow">→</span>
                  <span class="pc-type-pill" :data-type="b.gemSub" :style="typeStyle(b.gemSub)">{{ typeName(b.gemSub) }}</span>
                </td>
                <td class="pc-num">
                  {{ fmtNum(b.hps[1]) }} / {{ fmtNum(b.hps[5]) }} / <strong>{{ fmtNum(b.hps.chroma) }}</strong>
                </td>
                <td class="pc-num mega-nowrap">{{ b.previewDate }}</td>
                <td class="mega-nowrap">
                  <a
                    class="mega-link"
                    :href="withBase(localePath(`/guide/legendary-challenges?mode=mega-raid&boss=${b.foeId}`))"
                  >
                    {{ t('查看配队', 'Teams') }} →
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p class="pc-meta" style="margin: 8px 0 0;">
          {{ t('*正式服每周首领由服务器 RPC（mega_week）决定，表中日期仅按本地 2026-12-01 锚点公式推算兜底，实际轮换以游戏内为准。', '*Live weekly bosses are determined by the server mega_week RPC; dates above are local 2026-12-01 anchor fallback estimates only.') }}
        </p>

        <details class="pc-details">
          <summary>{{ t('排期口径说明与 ✦ 阶已知问题', 'Rotation Source & Known ✦ Bug') }}</summary>
          <ul class="mega-list" style="margin-top: 6px;">
            <li>
              <strong>{{ t('说明：', 'Note: ') }}</strong>
              {{ t('官方公告首场为 2026-12-15。正式服每周首领由服务器 RPC（mega_week）决定。表中“预览排期*”按本地 2026-12-01 锚点推算，实际轮换以游戏内为准。', 'Official launch date is 2026-12-15. Live weekly bosses are determined by the server mega_week RPC; preview dates follow the local 2026-12-01 anchor rotation formula.') }}
            </li>
            <li>
              <strong>{{ t('注意（v0.6.1–0.6.21 客户端已知缺陷）：', 'Caution (Known v0.6.1–0.6.21 Client Bug): ') }}</strong>
              {{ t('新存档击败 V 阶后直接进入 ✦ 捕获战，此时未初始化 S.elite[id].cx。捕获成功会入仓，但不记录次数，也不关闭 ✦ 入口。', 'On fresh saves after Elite V, chromaStage jumps to 2 without initializing S.elite[id].cx; catching the shiny adds it to storage but does not record tries/caught or close the ✦ entry.') }}
            </li>
          </ul>
        </details>
      </section>

      <!-- 3.2 旧地区章节天气超级团体战 + 可尔妮 -->
      <section id="sec-chapter-raids" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('章节团体战在哪开打？', 'Where can you start a chapter raid?') }}</span>
          <span class="pc-meta">{{ t('通关卡洛斯联盟后开启 · Lv.100 六槽不可捕捉 · 支持离线推进', 'Post-Kalos League · Lv.100 6-slot uncatchable · Offline progress supported') }}</span>
        </div>

        <div class="mega-dual-alerts">
          <div class="mega-alert warn">
            <strong>{{ t('注意（小时窗口与离线推进）：', 'Caution (Hourly Window & Offline Progress): ') }}</strong>
            <span>{{ t('7.5% 是逐小时哈希阈值，并非每场战斗概率；当前小时向前连续命中为奇数次才开窗（实际开窗率约 6.98%）。v0.6.21 起支持离线推进；窗口或天气结束后团体战停止，剩余离线时间自动回到原章节继续。', '7.5% is an hourly hash threshold (not per-battle); the raid opens only when consecutive hits are odd (~6.98% uptime). Since v0.6.21, chapter Mega Raids progress while offline; when the window/weather ends, the raid stops and any remaining away time resumes on your origin chapter.') }}</span>
          </div>
          <div class="mega-alert ok">
            <strong>{{ t('注意（带异色压低 Boss 数值）：', 'Tip (Bring Shinies to Lower Boss Scaling): ') }}</strong>
            <span>{{ t('章节首领受队伍光环 rankAura 缩放（HP×A、伤害×A²）。普通满级 R5 队员贡献 2.011，会抬高首领血攻；异色队员贡献恒为 1，上异色主力可将首领压在 1 倍基准。', 'Chapter Mega bosses scale with party rankAura (HP×A, damage×A²). Normal R5 allies contribute 2.011 and inflate boss stats, while Shiny allies contribute 1—bring Shinies to keep boss stats at baseline.') }}</span>
          </div>
        </div>

        <div class="mega-chip-row" style="margin: 12px 0;">
          <button
            v-for="w in CHAPTER_WEATHERS"
            :key="w.key"
            type="button"
            class="pc-chip"
            :class="{ active: chapterWeatherFilter === w.key }"
            :aria-pressed="chapterWeatherFilter === w.key"
            @click="chapterWeatherFilter = w.key"
          >
            {{ t(w.zh, w.en) }}
          </button>
        </div>

        <div class="pc-table-wrap">
          <table class="pc-table">
            <thead>
              <tr>
                <th>{{ t('章节', 'Ch.') }}</th>
                <th>{{ t('首领', 'Boss') }}</th>
                <th>{{ t('唯一开战节点', 'Battle Node') }}</th>
                <th>{{ t('天气', 'Weather') }}</th>
                <th>{{ t('基准普通 / 异色 HP (A=1)', 'Base Normal / Shiny HP (A=1)') }}</th>
                <th>{{ t('掉落与特性', 'Drop & Notes') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in filteredChapterRaids" :key="r.key" :id="`chapter-raid-${r.megaId}`">
                <td class="pc-num mega-nowrap"><strong>Ch.{{ r.chapter }}</strong></td>
                <td>
                  <PokemonSlot
                    :id="r.megaId"
                    :name="isEn ? r.nameEn : r.nameZh"
                    :sub-text="r.trainerZh ? tf('{tr} 专属战', '{tr} Battle', { tr: isEn ? r.trainerEn || '' : r.trainerZh }) : (isEn ? r.stoneEn : r.stoneZh)"
                    :shiny="r.shinyOnly"
                    variant="inline"
                  />
                  <button class="jump" type="button" @click="viewSource(r.megaId)">{{ t('查超级石来源', 'Find stone') }}</button>
                </td>
                <td>
                  <div><strong>{{ isEn ? r.placeEn : r.placeZh }}</strong></div>
                  <div v-if="r.extraWeatherPlacesZh.length" class="pc-meta">
                    {{
                      tf(
                        '{p} 仅同步天气，不开战',
                        '{p} syncs weather only',
                        { p: (isEn ? r.extraWeatherPlacesEn : r.extraWeatherPlacesZh).join(isEn ? ', ' : '、') }
                      )
                    }}
                  </div>
                </td>
                <td class="mega-nowrap">
                  <span class="pc-tag">{{ isEn ? r.weatherEn : r.weatherZh }}</span>
                </td>
                <td class="pc-num mega-nowrap">
                  {{ r.normalHp ? fmtNum(r.normalHp) : '—' }} / <strong>{{ fmtNum(r.shinyHp) }}</strong>
                </td>
                <td>
                  <template v-if="r.shinyOnly">
                    <span class="pc-badge pc-badge-ok">{{ t('100% 必掉异色石', '100% Shiny Stone') }}</span>
                    <span class="pc-meta" style="margin-left: 6px;">{{ t('固定异色首领，领后关闭', 'Guaranteed shiny; closes after drop') }}</span>
                  </template>
                  <template v-else>
                    <span>{{ t('胜 3% 掉同色石（双缺时普通 2.7% / 异色 0.3%，重色作废）', '3% boss-color drop on win (2.7% normal / 0.3% shiny when missing both; dupes discarded)') }}</span>
                    <span v-if="r.hasIntroCutscene" class="pc-badge pc-badge-purple" style="margin-left: 6px;">{{ t('含首演过场', 'Intro Cutscene') }}</span>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 3.3 地下至尊晶洞 + 3.4 密阿雷游戏城推币机 -->
      <div class="mega-dual-grid">
        <section id="sec-geode-shop" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('地下通道至尊晶洞', 'Underground Supreme Geode') }}</span>
          </div>
          <div class="pc-table-wrap" style="margin-bottom: 12px;">
            <table class="pc-table">
              <thead>
                <tr>
                  <th>{{ t('楼层区间', 'Floor Band') }}</th>
                  <th>{{ t('晶洞权重', 'Weight') }}</th>
                  <th>{{ t('满池墙壁单抽', 'Wall Roll*') }}</th>
                  <th>{{ t('满池守卫单抽', 'Guard Roll*') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(gb, idx) in megaGuide.mechanics.geode4Bands" :key="gb.band">
                  <td><strong v-if="idx === megaGuide.mechanics.geode4Bands.length - 1">{{ gb.band }}</strong><template v-else>{{ gb.band }}</template></td>
                  <td class="pc-num"><strong v-if="idx === megaGuide.mechanics.geode4Bands.length - 1">{{ gb.weight }}</strong><template v-else>{{ gb.weight }}</template></td>
                  <td class="pc-num"><strong v-if="idx === megaGuide.mechanics.geode4Bands.length - 1">{{ gb.wallPct ? `${gb.wallPct.toFixed(3)}%` : '0%' }}</strong><template v-else>{{ gb.wallPct ? `${gb.wallPct.toFixed(3)}%` : '0%' }}</template></td>
                  <td class="pc-num"><strong v-if="idx === megaGuide.mechanics.geode4Bands.length - 1">{{ gb.guardPct ? `${gb.guardPct.toFixed(3)}%` : '0%' }}</strong><template v-else>{{ gb.guardPct ? `${gb.guardPct.toFixed(3)}%` : '0%' }}</template></td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul class="mega-list">
            <li>{{ t('开启至尊晶洞 100% 必得 1 枚随机 9 属性至尊宝石（卡洛斯开放即掉晶洞；v0.6.2 权重下调至原 1/4）。', 'Opening a Supreme Geode always awards 1 random Supreme Gem from the 9-type pool (geodes drop once Kalos is open; drop weight cut to 1/4 in v0.6.2).') }}</li>
            <li>{{ t('通关卡洛斯联盟后，开洞追加独立 10% 概率（v0.6.2 由 5% 上调）。命中时从未齐的化石翼龙／大钢蛇／勾魂眼 3 石中均分抽 1 颗（90/10 缺色补齐）。', 'Post-Kalos League: adds an independent 10% roll (raised from 5% in v0.6.2) shared evenly across incomplete Aerodactylite / Steelixite / Sablenite (90/10 color fill).') }}</li>
            <li>{{ t('地下柜台（v0.6.21 暂撤）：地下柜台已临时过滤 tier 4，不再刷新 5,000 碎片至尊宝石（仅售常规与传说宝石）。', 'Underground Counter (removed in v0.6.21): Tier 4 gems are temporarily filtered out of counter offers; 5,000-Shard Supreme Gems are no longer sold there.') }}</li>
          </ul>
        </section>

        <section id="sec-coin-pusher" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('密阿雷游戏城推币机（胡地进化石）', 'Lumiose Coin Pusher (Alakazite)') }}</span>
            <a class="pc-btn pc-btn-sm" :href="withBase(localePath('/reference/casino'))">
              {{ t('前往游戏城', 'Game Corner') }} →
            </a>
          </div>
          <div class="mega-pusher-mon">
            <PokemonSlot :id="70651" :sub-text="t('胡地进化石 · 普通 / 异色', 'Alakazite · Normal / Shiny')" variant="inline" />
          </div>
          <ul class="mega-list" style="margin-top: 10px;">
            <li>{{ t('解锁条件：通关卡洛斯联盟后开启推币机。', 'Unlock: Available after clearing the Kalos League.') }}</li>
            <li>{{ t('投币成本：每次投币 10 游戏城代币（每 100 枚的普通天降分支优先，不推进超级石计数）。', 'Cost: 10 Game Corner Coins per drop (every-100th sky drop branch takes priority and skips the stone counter).') }}</li>
            <li>{{ t('保底出盘：两色未齐且盘面与队列无石、冷却结束时，第 2,000 次合资格投币必定排入中央展示位。', 'Pity spawn: While missing a color and no stone is on tray/queue, the 2,000th eligible coin guarantees a center spawn.') }}</li>
            <li>{{ t('领取与落侧：实际推入有效奖槽才发奖（90/10 缺色补齐）；落入侧边损失格触发回传与 1,400 ms 冷却后需重新累计。', 'Award & side loss: Must fall into a prize slot (90/10 color fill); side-loss triggers return animation and 1,400 ms cooldown before counting restarts.') }}</li>
          </ul>
        </section>
      </div>
    </template>

    <!-- ================================================================
         Tab 4：至尊宝石与形态变化
         ================================================================ -->
    <template v-else-if="activeTab === 'gems'">
      <div class="mega-dual-grid">
        <!-- 4.1 至尊宝石 2 大来源 -->
        <section id="sec-gem-sources" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('至尊宝石从哪里获得？', 'Where can you get Supreme Gems?') }}</span>
            <span class="pc-meta">{{ t('仅限 9 种属性 · 专供 8 只至尊 Mega', '9 types only · 8 Supreme Megas') }}</span>
          </div>
          <div class="pc-table-wrap">
            <table class="pc-table">
              <thead>
                <tr>
                  <th>{{ t('渠道', 'Source') }}</th>
                  <th>{{ t('成本 / 产出', 'Cost / Yield') }}</th>
                  <th>{{ t('属性范围', 'Types') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>{{ t('地下至尊晶洞', 'Supreme Geode') }}</strong></td>
                  <td>{{ t('150F+ 掉落（权重 0.1 / 0.3），开洞必得 1 枚', 'Drops 150F+ (weight 0.1 / 0.3); 1 guaranteed') }}</td>
                  <td>{{ t('9 种至尊属性均匀随机', 'Uniform random (9 types)') }}</td>
                </tr>
                <tr>
                  <td><strong>{{ t('周二传说超级团体战', 'Tuesday Legend Raid') }}</strong></td>
                  <td>{{ t('首通 II / IV / V 阶各固定 1 枚', '1 each at Elite II, IV, and V') }}</td>
                  <td>{{ t('II·IV 主属性 / V 副属性', 'II·IV primary / V secondary') }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="mega-supreme-types">
            <span class="pc-meta">{{ t('9 种至尊属性：', '9 Supreme Types: ') }}</span>
            <span
              v-for="tp in megaGuide.mechanics.supremeGemTypes"
              :key="tp"
              class="pc-type-pill"
              :data-type="tp"
              :style="typeStyle(tp)"
            >
              {{ typeName(tp) }}
            </span>
          </div>
          <p class="pc-meta" style="margin: 8px 0 0;">
            {{ t('说明：v0.6.2 已移除“3 枚传说宝石合成 1 枚至尊宝石”（普通／罕见宝石仍可 3 合 1 升至稀有宝石）；v0.6.21 亦暂撤地下柜台 5,000 碎片至尊宝石。当前仅可经 150F+ 至尊晶洞与周二传说超级团体战获取至尊宝石；42 只非传说 Mega 均使用常规罕见／稀有宝石升阶。', 'Note: v0.6.2 removed 3-Legendary-Gem fusion into Supreme Gems (Common/Uncommon Gems still fuse 3→1 up to Rare), and v0.6.21 temporarily removed 5,000-Shard Supreme Gems from the Underground Counter. Supreme Gems currently come only from 150F+ Supreme Geodes and Tuesday Legendary Mega Raids; all 42 non-legendary Megas rank up with regular Uncommon/Rare Gems.') }}
          </p>
        </section>

        <!-- 4.2 R1-R5 升阶消耗与倍率 -->
        <section id="sec-rank-table" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('升到每一阶需要多少宝石？', 'How many gems does each rank cost?') }}</span>
            <span class="pc-meta">{{ t('需 Lv.100，满阶共 15 枚对应宝石', 'Lv.100 required · 15 tier-matching Gems total') }}</span>
          </div>
          <div class="pc-table-wrap">
            <table class="pc-table">
              <thead>
                <tr>
                  <th>{{ t('阶位', 'Rank') }}</th>
                  <th>{{ t('单阶宝石', 'Gems') }}</th>
                  <th>{{ t('累计宝石', 'Total') }}</th>
                  <th>{{ t('全属性倍率', 'Stat Mult') }}</th>
                  <th>{{ t('升级经验倍率', 'XP Mult') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in RANK_ROWS" :key="r.rank">
                  <td><strong>R{{ r.rank }}</strong></td>
                  <td class="pc-num">{{ r.need }}</td>
                  <td class="pc-num">{{ r.cum }}</td>
                  <td class="pc-num"><strong>{{ r.mult }}</strong></td>
                  <td class="pc-num">{{ r.xp }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul class="mega-list" style="margin-top: 8px;">
            <li>{{ t('稀有度分轨（v0.6.2–0.6.21）：8 只传说／原始 Mega 为“至尊”，消耗至尊宝石；42 只非传说 Mega 与各自基础种同稀有度（16 只罕见、26 只稀有；v0.6.21 已将胡地、耿鬼、暴鲤龙、电龙、大钢蛇、黑鲁加、波士可多拉升至稀有，勾魂眼、大嘴娃升至罕见），消耗对应常规宝石。', 'Rarity split (v0.6.2–0.6.21): The 8 Legendary/Primal Megas belong to Supreme rarity and use Supreme Gems; all 42 non-legendary Megas share their base species’ rarity (16 Uncommon, 26 Rare—v0.6.21 aligned Alakazam, Gengar, Gyarados, Ampharos, Steelix, Houndoom, and Aggron to Rare, and Sableye and Mawile to Uncommon) and rank up with regular gems.') }}</li>
            <li>{{ t('属性按 Mega 变化后的当前属性计算，双属性可任意混付（默认优先消耗库存较多的一种）；带阶超级进化或取回超级石均保留当前等阶。', 'Material type uses the Mega form’s current type(s); dual-type Megas accept any mix (spends higher stock first). Both Mega Evolving a ranked base and taking back a Mega Stone keep the current Rank.') }}</li>
            <li>{{ t('每次升阶重置至 Lv.5；精英神兽、精英联盟与周二传说团体战中，超过当前阶位的 Rank 按 1/10 折算。', 'Each rank-up resets level to Lv.5; ranks above the current Elite tier count at 1/10 in Elite modes.') }}</li>
          </ul>
        </section>
      </div>

      <!-- 4.3 50 形态数值、属性与招式变化速查 -->
      <section id="sec-form-diffs" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('进化后，属性、能力和招式怎么变？', 'How do types, stats and moves change?') }}</span>
          <span class="pc-meta">{{ t('全员种族值总和 +100、HP +0 · 含 v0.6.21 实际稀有度与升阶宝石', 'All 50 gain +100 BST and +0 HP · with v0.6.21 rarity & rank gem tier') }}</span>
        </div>

        <div class="pc-controls" style="margin-bottom: 12px;">
          <input
            v-model="formQuery"
            type="search"
            class="pc-input mega-search"
            :placeholder="t('搜形态名、稀有度、属性或招式名…', 'Search form, rarity, type, or move…')"
            :aria-label="t('搜索 Mega 形态', 'Search Mega Forms')"
          />
          <div class="mega-chip-row">
            <button
              v-for="f in FORM_FILTERS"
              :key="f.key"
              type="button"
              class="pc-chip"
              :class="{ active: formFilter === f.key }"
              :aria-pressed="formFilter === f.key"
              @click="formFilter = f.key"
            >
              <span>{{ t(f.zh, f.en) }}</span>
              <span class="mega-chip-cnt">{{ f.cnt }}</span>
            </button>
          </div>
        </div>

        <div class="jump-row">
          <span role="status" class="pc-meta">{{ tf('匹配 {n} / {total} 种形态', '{n} of {total} forms', { n: filteredForms.length, total: megaGuide.forms.length }) }}</span>
          <button v-if="formQuery || formFilter !== 'all'" class="jump" type="button" @click="formQuery = ''; formFilter = 'all'">{{ t('重置筛选', 'Reset filters') }}</button>
          <button class="jump" type="button" @click="scrollToSection('sec-rank-table')">{{ t('查升阶消耗', 'Rank costs') }}</button>
        </div>
        <p v-if="!filteredForms.length" class="pc-empty">{{ t('没有匹配的形态。换个关键词或重置筛选。', 'No matching forms. Try another keyword or reset filters.') }}</p>
        <div v-else class="pc-table-wrap">
          <table class="pc-table mega-forms-table">
            <thead>
              <tr>
                <th>{{ t('形态', 'Form') }}</th>
                <th>{{ t('稀有度 / 升阶宝石', 'Rarity / Rank Gem') }}</th>
                <th>{{ t('属性（变化标明）', 'Type (Changes Marked)') }}</th>
                <th>{{ t('种族总和', 'BST') }}</th>
                <th v-for="sh in STAT_HEADERS" :key="sh.en" class="pc-num">{{ t(sh.zh, sh.en) }}</th>
                <th>{{ t('相对基础种的招式增减', 'Move Diff vs. Base') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="f in filteredForms" :key="f.id">
                <td>
                  <PokemonSlot
                    :id="f.id"
                    :name="isEn ? f.nameEn : f.nameZh"
                    variant="inline"
                  />
                  <button class="jump" type="button" @click="viewSource(f.id)">{{ stonesByForm.has(f.id) ? t('查超级石来源', 'Find stone') : t('查周二团体战', 'Find Tuesday raid') }}</button>
                </td>
                <td class="mega-rarity-cell">
                  <span class="pc-rarity-pill" :class="`is-${f.rarity}`">
                    {{ isEn ? f.rarityEn : f.rarityZh }}
                  </span>
                  <div class="pc-meta">{{ isEn ? f.rankGemEn : f.rankGemZh }}</div>
                </td>
                <td>
                  <div class="mega-type-flow">
                    <template v-if="f.typeChanged">
                      <span
                        v-for="tp in f.baseTypes"
                        :key="`b-${tp}`"
                        class="pc-type-pill mega-pill-dim"
                        :data-type="tp"
                        :style="typeStyle(tp)"
                      >
                        {{ typeName(tp) }}
                      </span>
                      <span class="mega-arrow">→</span>
                    </template>
                    <span
                      v-for="tp in f.types"
                      :key="`m-${tp}`"
                      class="pc-type-pill"
                      :data-type="tp"
                      :style="typeStyle(tp)"
                    >
                      {{ typeName(tp) }}
                    </span>
                  </div>
                </td>
                <td class="pc-num mega-nowrap">
                  <strong>{{ f.bstMega }}</strong>
                  <span class="pc-meta"> ({{ f.bstBase }})</span>
                </td>
                <td
                  v-for="(diff, idx) in f.statsDiff"
                  :key="idx"
                  class="pc-num"
                  :class="diff > 0 ? 'stat-up' : diff < 0 ? 'stat-down' : 'stat-zero'"
                >
                  <div>{{ f.stats[idx] }}</div>
                  <div class="stat-delta">{{ fmtDiff(diff) }}</div>
                </td>
                <td class="mega-moves-cell">
                  <template v-if="f.hasMoveDiff">
                    <div v-if="f.movesAdded.length" class="mega-move-line">
                      <span v-for="m in f.movesAdded" :key="`+${m.key}`" class="mega-move-pill add">
                        + {{ isEn ? m.en : m.zh }}
                      </span>
                    </div>
                    <div v-if="f.movesRemoved.length" class="mega-move-line">
                      <span v-for="m in f.movesRemoved" :key="`-${m.key}`" class="mega-move-pill rem">
                        - {{ isEn ? m.en : m.zh }}
                      </span>
                    </div>
                  </template>
                  <span v-else class="pc-meta">{{ t('招式集合相同', 'Same move keys') }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <!-- ================================================================
         Tab 5：收藏奖励
         ================================================================ -->
    <template v-else>
      <section id="sec-frames" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('相框奖励', 'Profile frames') }}</span>
          <span class="pc-meta">{{ t('均按图鉴历史登记判定，取回或放生不扣进度', 'Based on Pokédex history; reverting or releasing keeps credit') }}</span>
        </div>
        <div class="mega-tri-grid">
          <div v-for="fr in megaGuide.collection.frames" :key="fr.id" class="mega-info-card">
            <div class="mega-card-head">
              <strong>{{ t(fr.nameZh, fr.nameEn) }}</strong>
              <span class="pc-badge pc-badge-purple">{{ t(fr.kindZh, fr.kindEn) }}</span>
            </div>
            <p class="mega-step-desc" style="margin-top: 8px;">{{ t(fr.condZh, fr.condEn) }}</p>
          </div>
        </div>
      </section>

      <section id="sec-looks" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('训练家装扮', 'Trainer looks') }}</span>
          <span class="pc-meta">{{ t('图鉴登记对应 Mega 即永久解锁，普通／异色均可', 'Permanently unlocked on Pokédex registration (normal or shiny)') }}</span>
        </div>
        <div class="mega-looks-grid">
          <div v-for="lk in megaGuide.collection.looks" :key="lk.id" class="mega-look-card">
            <PokemonSlot
              :id="lk.megaId"
              :name="isEn ? lk.megaEn : lk.megaZh"
              :sub-text="tf('解锁装扮：{name}', 'Unlocks: {name}', { name: isEn ? lk.nameEn : lk.nameZh })"
              variant="inline"
            />
          </div>
        </div>
      </section>

      <section id="sec-cutscenes" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('可回放过场动画', 'Replayable cutscenes') }}</span>
          <span class="pc-meta">{{ t('于“收藏 › 过场动画”解锁回放', 'Unlock replay in Collection › Cutscenes') }}</span>
        </div>
        <div class="mega-looks-grid">
          <div v-for="cs in megaGuide.collection.cutscenes" :key="cs.foeId" class="mega-look-card">
            <PokemonSlot
              :id="cs.foeId"
              :name="isEn ? cs.nameEn : cs.nameZh"
              :sub-text="isEn ? cs.zoneEn : cs.zoneZh"
              variant="inline"
            />
          </div>
        </div>
        <p class="pc-meta" style="margin: 12px 0 0;">
          {{ t('说明：超级呆壳兽、超级暴鲤龙、超级阿勃梭鲁与超级暴雪王，在章节团体战每小时窗口首次遭遇时会触发专属登场演出。', 'Note: In Chapter Mega Raids, Mega Slowbro, Mega Gyarados, Mega Absol, and Mega Abomasnow also play dedicated intro cutscenes on the first encounter of each hourly window.') }}
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.mega-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* 二级分级目录条 */
.mega-toc-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 5px;
  border: 1px solid var(--keyline);
  background: var(--tint);
}

.mega-toc-label {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
  margin-right: 4px;
  white-space: nowrap;
}

.mega-toc-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 40px;
  padding: 4px 8px;
  border-radius: 4px;
  color: var(--accent);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  white-space: normal;
  text-align: start;
}

.mega-toc-btn:hover { background: var(--pc-surface); text-decoration: underline; }

.mega-toc-badge, .mega-tab-cnt, .mega-chip-cnt {
  color: inherit;
  font-size: var(--pc-fs-xs);
  font-variant-numeric: tabular-nums;
}

.mega-sec, .mega-wrap tr[id] { scroll-margin-top: 144px; }
.mega-sec { margin: 0 !important; min-width: 0; }
.mega-wrap .pc-panel.mega-sec {
  border: none;
  border-top: 1px solid var(--keyline);
  border-radius: 0;
  background: transparent;
  padding: 16px 0 0;
}
.mega-wrap :is(button, a, summary, input):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.mega-wrap tr[id]:focus > td { background: var(--tint); box-shadow: inset 0 -2px var(--accent); }
.mega-wrap .pc-table-wrap { max-width: 100%; overflow-x: auto; }
.mega-wrap .pc-controls { flex-wrap: wrap; min-width: 0; }
.mega-wrap .pc-input { min-width: 0; flex: 1 1 280px; min-height: 44px; }
.mega-wrap .pc-chip { min-height: 36px; }
.mega-wrap .pc-chip[aria-pressed='true'] { background: var(--tint); color: var(--accent); border-color: var(--accent); }
.mega-wrap .pc-section-title { flex-wrap: wrap; }
.mega-wrap .guide-notes { border-block: 1px solid var(--keyline); padding-block: 4px; }
.guide-notes > summary { padding-block: 10px; color: var(--accent); font-weight: 700; cursor: pointer; }
#sec-modes + .mega-dual-grid { grid-template-columns: minmax(0, 1fr); }
.lookup { font-size: var(--pc-fs-md); line-height: 1.55; }
.lookup h2 { margin: 0 0 12px !important; }
.lookup-search, .jump-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 16px; }
.lookup-search { margin-bottom: 8px; }
.lookup-search span { color: var(--pc-muted); font-size: var(--pc-fs-sm); font-variant-numeric: tabular-nums; }
.lookup-results { max-height: 54vh; overflow-y: auto; }
.lookup-entry {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto;
  gap: 8px 16px;
  align-items: center;
  padding: 12px 6px;
  border-top: 1px solid var(--keyline);
  overflow-wrap: anywhere;
}
.lookup-entry:hover, .lookup-entry:focus-within { background: var(--tint); }
.lookup-entry img { image-rendering: pixelated; }
.lookup-entry strong { display: block; margin-bottom: 2px; }
.lookup-entry .jump-row { display: grid; gap: 0; }
.lookup > .jump-row { border-top: 1px solid var(--keyline); padding-top: 6px; }
.mega-wrap .jump {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  line-height: 1.45;
  text-align: start;
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 4px;
  text-decoration-color: var(--keyline);
}
.mega-wrap .jump:hover { text-decoration-color: currentColor; }
.mega-wrap td .jump { display: flex; }
.mega-wrap .mega-group-head, .mega-wrap .msc-head { flex-wrap: wrap; }
.mega-wrap .msc-hint { overflow-wrap: anywhere; }
.mega-wrap .mega-stone-card { border-radius: 6px; box-shadow: none; border-top: 3px solid var(--keyline); }
.mega-wrap .mega-tri-grid .mega-info-card { border: none; padding: 0; box-shadow: none; background: none; }
@media (max-width: 720px) {
  .mega-wrap .mega-toc-bar { gap: 2px; }
  .mega-wrap .mega-toc-label { display: none; }
  .mega-wrap .mega-toc-btn { padding-inline: 6px; min-height: 44px; }
  .lookup-entry { grid-template-columns: 48px minmax(0, 1fr); gap: 0 10px; padding-inline: 0; }
  .lookup-entry img { width: 48px; height: 48px; }
  .lookup-entry > .jump, .lookup-entry > .jump-row { grid-column: 2; justify-self: start; }
  .lookup-entry .jump-row { display: flex; gap: 0 14px; }
  .mega-wrap .jump, .mega-wrap .pc-chip { min-height: 44px; }
  .mega-wrap .msc-hint { flex-direction: column; gap: 4px; }
  .mega-wrap .pc-input { flex-basis: 100%; font-size: 16px; }
  .mega-wrap .mega-chip-row { flex-wrap: nowrap; overflow-x: auto; max-width: 100%; padding: 4px; }
  .mega-wrap .mega-chip-row button { flex: none; }
  .mega-wrap .mega-looks-grid { grid-template-columns: minmax(0, 1fr); }
}

/* 解锁步骤条 */
.mega-steps-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 960px) {
  .mega-steps-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .mega-steps-grid {
    grid-template-columns: 1fr;
  }
}

.mega-step-card {
  padding: 10px 12px;
  border-top: 2px solid var(--keyline);
  background: var(--tint);
}

.mega-step-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-size: var(--pc-fs-md);
  color: var(--vp-c-text-1);
}

.mega-step-no {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
  color: #ffffff;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.mega-step-desc {
  margin: 0;
  font-size: var(--pc-fs-sm);
  line-height: 1.55;
  color: var(--pc-muted);
}

/* 提示横幅 */
.mega-alert {
  padding: 10px 14px;
  border-radius: var(--pc-r-md);
  font-size: var(--pc-fs-sm);
  line-height: 1.55;
  margin-bottom: 12px;
  border: 1px solid transparent;
}

.mega-alert.danger {
  background: var(--pc-danger-bg);
  border-color: color-mix(in srgb, var(--pc-danger) 30%, transparent);
  color: var(--vp-c-text-1);
}

.mega-alert.danger strong {
  color: var(--pc-danger);
}

.mega-alert.warn {
  background: var(--pc-warn-bg);
  border-color: color-mix(in srgb, var(--pc-warn) 30%, transparent);
  color: var(--vp-c-text-1);
}

.mega-alert.warn strong {
  color: var(--pc-warn);
}

.mega-alert.ok {
  background: var(--pc-ok-bg);
  border-color: color-mix(in srgb, var(--pc-ok) 30%, transparent);
  color: var(--vp-c-text-1);
}

.mega-alert.ok strong {
  color: var(--pc-ok);
}

.mega-dual-alerts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.mega-dual-alerts .mega-alert {
  margin-bottom: 0;
}

@media (max-width: 820px) {
  .mega-dual-alerts {
    grid-template-columns: 1fr;
  }
}

/* 三列与双列网格 */
.mega-tri-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 960px) {
  .mega-tri-grid {
    grid-template-columns: 1fr;
  }
}

.mega-dual-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  align-items: start;
}

@media (max-width: 960px) {
  .mega-dual-grid {
    grid-template-columns: 1fr;
  }
}

.mega-info-card {
  padding: 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  min-width: 0;
}

.mega-card-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px 8px;
  margin-bottom: 8px;
  font-size: var(--pc-fs-md);
  color: var(--vp-c-text-1);
}

.mega-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--pc-fs-sm);
  line-height: 1.55;
  color: var(--vp-c-text-1);
}

/* 超级石速查 */
.mega-stone-controls {
  margin-bottom: 10px !important;
}

.mega-search {
  max-width: 440px !important;
}

.mega-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* 多石同图连刷表 */
.mega-multi-win {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 5px 0;
  border-bottom: 1px dashed var(--pc-border);
}

.mega-multi-win:first-child {
  padding-top: 0;
}

.mega-multi-win:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.mega-multi-cond {
  align-self: flex-start;
}

.mega-multi-stones {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: center;
}

.mega-multi-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.mega-multi-note {
  min-width: 200px;
  font-size: var(--pc-fs-xs);
  line-height: 1.5;
  color: var(--vp-c-text-2);
}

.mega-multi-berry {
  min-width: 195px;
  font-size: var(--pc-fs-xs);
  line-height: 1.5;
  color: var(--vp-c-text-2);
}

.mega-berry-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.mega-berry-note {
  margin-top: 5px;
}

.mega-berry-lift {
  color: var(--pc-ok);
  font-weight: 700;
}

.mega-multi-raids {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}

.mega-stone-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
}

.mega-stone-group:first-child {
  margin-top: 0;
}

.mega-group-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mega-group-title {
  margin: 0 !important;
  font-size: 17px !important;
}

.mega-stone-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 350px), 1fr));
  gap: 12px;
}

@media (max-width: 900px) {
  .mega-stone-grid {
    grid-template-columns: 1fr;
  }
}

.mega-stone-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-xs);
}

.msc-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.msc-badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;
  flex-shrink: 0;
}

.msc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.msc-sources {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--pc-border);
}

.msc-src-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: var(--pc-fs-sm);
  line-height: 1.5;
  color: var(--vp-c-text-1);
}

.msc-color-tag {
  flex-shrink: 0;
  min-width: 48px;
  text-align: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
}

.msc-color-tag.normal {
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  border: 1px solid var(--pc-border);
}

.msc-color-tag.shiny {
  background: var(--pc-warn-bg);
  color: var(--pc-warn);
}

.msc-src-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.msc-hint {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  font-size: var(--pc-fs-xs);
  line-height: 1.5;
  color: var(--pc-muted);
}

.msc-location-list {
  margin: 0 !important;
  padding-inline-start: 1.25em !important;
}

.msc-hint-label {
  flex-shrink: 0;
  font-weight: 700;
  color: var(--vp-c-text-2);
}

/* 团体战与晶洞 */
.mega-facts-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  padding: 10px 12px;
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-1);
  margin-bottom: 10px;
}

.mega-tier-strip {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 1024px) {
  .mega-tier-strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .mega-tier-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.mega-tier-pill {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 8px 10px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  font-size: var(--pc-fs-xs);
  line-height: 1.4;
  color: var(--vp-c-text-1);
}

.mega-pusher-mon {
  padding: 10px 12px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
}

.mega-link {
  color: var(--vp-c-brand-1);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.mega-link:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.mega-nowrap {
  white-space: nowrap;
}

.mega-arrow {
  margin: 0 4px;
  color: var(--pc-muted);
  font-weight: 700;
}

/* 形态变化表 */
.mega-supreme-types {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 10px;
}

.mega-rarity-cell {
  white-space: nowrap;
}

.mega-rarity-cell .pc-meta {
  margin-top: 2px;
}

.mega-type-flow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.mega-pill-dim {
  opacity: 0.58;
}

.mega-forms-table td.stat-up {
  color: var(--pc-ok);
}

.mega-forms-table td.stat-down {
  color: var(--pc-danger);
  font-weight: 700;
}

.mega-forms-table td.stat-zero {
  color: var(--pc-muted);
}

.stat-delta {
  font-size: 11px;
  opacity: 0.85;
}

.mega-moves-cell {
  min-width: 190px;
}

.mega-move-line {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 4px;
}

.mega-move-line:last-child {
  margin-bottom: 0;
}

.mega-move-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.mega-move-pill.add {
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
}

.mega-move-pill.rem {
  background: var(--pc-danger-bg);
  color: var(--pc-danger);
}

/* 收藏网格：按 220px 最小列宽自适应，防止中宽屏截断英文长名 */
.mega-looks-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}

.mega-look-card {
  padding: 10px 12px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  min-width: 0;
}
</style>
