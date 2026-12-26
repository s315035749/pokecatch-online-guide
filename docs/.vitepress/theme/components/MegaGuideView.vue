<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import { hasGuideFixes } from '../../../../scripts/reference-special.mjs';
import { splitMegaQuery, chapterNumber, farmRoutes } from '../../../../scripts/mega-lookup.mjs';
import MegaFormResult from './MegaFormResult.vue';
import SupremeGeodeGuide from './SupremeGeodeGuide.vue';
import MegaAttemptCost from './MegaAttemptCost.vue';
import { isChapterRaidOpen } from '../utils/chapterRaidSchedule';
import megaGuide from '../../data/mega-guide.json';
import metaData from '../../data/meta.json';
import { megaTab, megaDetail, type MegaTabKey } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import { getTypeTextColor } from '../utils/typeColor';
import PokemonSlot from './PokemonSlot.vue';

const { isEn, t, tf, typeName, localePath } = useLocale();
const activeTab = megaTab;

const typeMap = (metaData.types || {}) as Record<string, { key: string; zh: string; en?: string; color: string }>;

// Each detail replaces the tab body. Keep previous bookmarks, including
// chapter and route rows, while keeping the main screens small.
const details = {
  'sec-geode-shop': 'geodes',
  'sec-stone-cost': 'cost',
  'sec-form-diffs': 'compare',
  'sec-frames': 'collection',
  'sec-looks': 'collection',
  'sec-cutscenes': 'collection',
  'sec-dex': 'collection',
  'sec-changelog': 'history',
  'sec-mode-list': 'modes',
  'sec-multi-farm': 'routes',
  'sec-chapter-raids': 'chapters'
} as const;
function detailFor(id: string) {
  if (id.startsWith('farm-route-')) return 'routes';
  if (id.startsWith('chapter-raid-')) return 'chapters';
  return Object.hasOwn(details, id) ? details[id as keyof typeof details] : '';
}
const detail = computed(() => detailFor(megaDetail.value));
const extensions = [
  { id: 'sec-stone-cost', zh: '保底计算', en: 'Drop calculator' },
  { id: 'sec-form-diffs', zh: '形态对比', en: 'Compare forms' },
  { id: 'sec-frames', zh: '收藏奖励', en: 'Collection' },
  { id: 'sec-changelog', zh: '历史记录', en: 'Version history' }
];
const lookupSections = ['sec-lookup', 'sec-stone-finder', 'sec-stone-list', 'sec-stone-hints'];
const ruleSections = ['sec-unlock', 'sec-lifecycle', 'sec-modes', 'sec-rank-table', 'sec-gem-sources'];
function scrollToSection(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  for (let el: HTMLElement | null = target; el; el = el.parentElement) {
    if (el instanceof HTMLDetailsElement) el.open = true;
  }
  target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}

async function goTo(tab: MegaTabKey, id: string) {
  activeTab.value = tab;
  megaDetail.value = detailFor(id) ? id : '';
  rememberLocation(id, true);
  await nextTick();
  scrollToSection(id);
}

function syncFromLocation() {
  restoring = true;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('tab');
  const q = params.get('q') || '';
  const cat = params.get('cat');
  let anchor = window.location.hash.slice(1);
  if (!anchor) {
    if (raw === 'collection') anchor = 'sec-frames';
    if (raw === 'opals' || raw === 'gems') anchor = q ? 'sec-form-diffs' : 'sec-gem-sources';
  }
  if (anchor === 'sec-coin-pusher') {
    window.location.replace(withBase(localePath('/reference/casino#sec-coin-pusher')));
    return;
  }
  const view = detailFor(anchor);
  megaDetail.value = view ? anchor : '';
  if (view === 'chapters' || view === 'routes' || (view === 'geodes' && raw !== 'rules') || lookupSections.includes(anchor)) activeTab.value = 'lookup';
  else if (view || ruleSections.includes(anchor)) activeTab.value = 'rules';
  else if (anchor === 'sec-legend-raids' || anchor.startsWith('legend-')) activeTab.value = 'raids';
  else if (raw === 'rules' && q) activeTab.value = 'lookup';
  else activeTab.value = raw === 'raids' || raw === 'rules' ? raw : 'lookup';
  if (view === 'chapters') chapterWeatherFilter.value = 'all';
  const form = formsById.get(Number(params.get('form')));
  lookupQuery.value = form ? t(form.nameZh, form.nameEn) : activeTab.value === 'lookup' ? q : '';
  const rawColor = params.get('color');
  selectedColor.value = rawColor === 'shiny' ? true : rawColor === 'normal' ? false : undefined;
  formQuery.value = anchor === 'sec-form-diffs' ? q : '';
  stoneCategory.value = anchor === 'sec-stone-hints' ? 'hints' : cat && STONE_CAT_KEYS.has(cat) ? cat : raw === 'stones' ? 'stones' : 'all';
  farmPhase.value = ['day', 'night'].includes(params.get('phase')!) ? params.get('phase')! : 'all';
  farmWeather.value = FARM_WEATHERS.some(w => w.key === params.get('weather')) ? params.get('weather')! : 'all';
  nextTick(() => {
    restoring = false;
    if (anchor) scrollToSection(anchor);
  });
}

function rememberLocation(anchor = '', push = false) {
  const url = new URL(window.location.href);
  const params = url.searchParams;
  for (const key of ['tab', 'form', 'q', 'cat', 'color', 'phase', 'weather']) params.delete(key);
  const tab = activeTab.value;
  if (tab !== 'lookup' || lookupQuery.value) params.set('tab', tab);
  if (anchor === 'sec-form-diffs' && formQuery.value) params.set('q', formQuery.value);
  if (tab === 'lookup') {
    if (lookupQuery.value) params.set('q', lookupQuery.value);
    if (selectedColor.value !== undefined) params.set('color', selectedColor.value ? 'shiny' : 'normal');
    if (farmPhase.value !== 'all') params.set('phase', farmPhase.value);
    if (farmWeather.value !== 'all') params.set('weather', farmWeather.value);
    if (stoneCategory.value !== 'all') params.set('cat', stoneCategory.value);
  }
  url.hash = anchor;
  if (push) window.history.pushState(window.history.state, '', url);
  else window.history.replaceState(window.history.state, '', url);
}
const now = ref<number | null>(null);
const daily = (megaGuide.mechanics as { partyRules?: { bloc: { baseRuns: number; extraAfter: string[]; partySize: number } } }).partyRules?.bloc;
const blocRuns = daily?.baseRuns ?? 1;
const blocMaxRuns = blocRuns + (daily?.extraAfter.length ?? 1);
const blocSize = daily?.partySize ?? 10;
let clock: number | undefined;
const openKeys = computed(() => {
  if (now.value == null) return new Set<string>();
  const slot = Math.floor(now.value / 3_600_000);
  return new Set(megaGuide.chapterRaids.filter(r => isChapterRaidOpen(r.key, slot, megaGuide.mechanics.chapterWindowThreshold)).map(r => r.key));
});

onMounted(() => {
  syncFromLocation();
  now.value = Date.now();
  clock = window.setInterval(() => { now.value = Date.now(); }, 30_000);

  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', syncFromLocation);
  }
});

onUnmounted(() => {
  if (clock != null) window.clearInterval(clock);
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

// --- Rules static structured data ---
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

type Curve = { after: number; step: number; guarantee: number; expectedWins: number;
  rows: { win: number; rate: number; cumulative: number }[] };
type ChapterRule = typeof megaGuide.chapterRaids[number] & {
  pity?: { normal: Curve; shiny: Curve } | null;
  offWindowWeather?: string | null;
};
const chapterRules: ChapterRule[] = megaGuide.chapterRaids;
const standardRaid = chapterRules.find(r => r.pity);
type SpotRule = {
  rate: number;
  gap: number;
  pity?: { after: number; step: number; guarantee: number; expectedChecks: number;
    rows?: { check?: number; rate: number; cumulative: number }[] };
};
// New source records carry summaries. The full check table is shared by all six stones.
const standardSpot = { rate: megaGuide.mechanics.spotRate, gap: megaGuide.mechanics.spotGap,
  pity: megaGuide.mechanics.spotPity } as SpotRule;
const colors = ['normal', 'shiny'] as const;
function pct(n: number) {
  return `${Number((n * 100).toFixed(2))}%`;
}

function cumulativePct(value: number, attempt: number, guarantee: number) {
  // A cumulative probability can round to 1 before the guaranteed roll.
  return attempt < guarantee && value > 0.9999 ? '>99.99%' : pct(value);
}

type NormalCapture = { ballsPerWin: number; rate: number } & (
  { tier: number; retryTier: number } | { stage: 7; battleTier: number; unlocksTier: number }
);
const normalCapture = megaGuide.mechanics.normalCapture as NormalCapture;
const separateCapture = normalCapture && 'stage' in normalCapture && normalCapture.stage === 7;
type DropCurve = {
  base: number; firstBoost: number; after: number; step: number; guarantee: number;
  expectedDefeats?: number; expectedOpens?: number;
  rows: { rate: number; cumulative: number }[];
};
type Tip = { id: number; nameZh: string; nameEn: string };
const mechanics = megaGuide.mechanics as typeof megaGuide.mechanics & {
  wildPity?: Record<string, DropCurve> | null; geodePity?: DropCurve | null;
  sharedCandyFamily?: boolean;
  official?: { perBoss: number; version: string; build: string };
};
const official = mechanics.official?.version === megaGuide.gameVersion && mechanics.official.build === megaGuide.build
  ? mechanics.official : null;
const activeTips = ref<number | null>(null);
const bosses: (typeof megaGuide.legendRaids[number] & {
  officialTips?: Tip[]; weatherDamage?: Record<string, number>
})[] = megaGuide.legendRaids;
const sharedCandyFamily = mechanics.sharedCandyFamily ?? separateCapture;
const wildCurves = Object.values(mechanics.wildPity ?? {}).sort((a, b) => b.base - a.base);
const geodeCurve = mechanics.geodePity ?? null;
const drops = [...wildCurves, ...(geodeCurve ? [geodeCurve] : [])];
function dropLabel(curve: DropCurve) {
  return curve === geodeCurve ? t('至尊晶洞 · 开启', 'Supreme Geode · openings')
    : tf('野生 {rate} · 有效判定', 'Wild {rate} · eligible rolls', { rate: pct(curve.base) });
}
// Older snapshots have no base or gap inside the curve itself.
const costOptions = computed(() => [
  ...(standardRaid?.pity ? colors.map(color => ({
    key: 'chapter_raid:' + color, label: color === 'normal' ? t('章节普通 · 同色胜场', 'Chapter · normal wins') : t('章节异色 · 同色胜场', 'Chapter · shiny wins'),
    curve: { ...standardRaid.pity![color], base: standardRaid.dropRate }
  })) : []),
  ...(standardSpot.pity ? [{ key: 'spot', label: t('定点 · 有效判定', 'Spot · eligible checks'),
    curve: { ...standardSpot.pity, base: standardSpot.rate, gap: standardSpot.gap } }] : []),
  ...drops.map(curve => ({ key: curve === geodeCurve ? 'geode' : 'wild:' + curve.base, label: dropLabel(curve), curve }))
]);
const costIndex = ref(0);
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
    noteZh: '最多借 1 只。传说 Mega 同时占传说位，不能带与首领同一基础物种的成员。',
    noteEn: 'Borrow up to 1 Pokémon. A Legendary Mega also uses the Legendary slot. The boss’s base species is excluded.'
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
    noteZh: '每队 3 只，最多借 1 只。借来的成员从出发起占用至次日。每天最多 10 趟。',
    noteEn: 'Teams of 3 can borrow 1 Pokémon. Once dispatched, it is unavailable until the next day. Up to 10 trips per day.'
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
    noteZh: '每天 1 次，通关卡洛斯联盟后每天 2 次，可重复使用同一队。每队最多 6 只，不含隔离侧。',
    noteEn: 'One daily run, two after the Kalos League. Both can use the same team of up to six, excluding the separated region.'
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
    noteZh: `每天 ${blocRuns} 次，通关卡洛斯联盟后每天 ${blocMaxRuns} 次。每队最多 ${blocSize} 只，不含隔离侧。`,
    noteEn: `${blocRuns} run per day, ${blocMaxRuns} after the Kalos League. Up to ${blocSize} Pokémon, excluding the separated region.`
  },
  {
    modeZh: '每日异色团体战',
    modeEn: 'Daily Shiny Raid',
    unlockZh: '关都冠军 + 对应区通关',
    unlockEn: 'Kanto Champ + region clear',
    limitZh: '整队共 1 只',
    limitEn: '1 shared by the team',
    tone: 'neutral',
    optZh: '支持',
    optEn: 'Yes',
    noteZh: '自带 1–2 只，最多借 4 只，空余助战位由当日训练家补齐。整队最多 1 只传说或幻之宝可梦。借用成员入场后占用至次日。',
    noteEn: 'Bring 1 or 2 of your own and borrow up to 4. Daily trainers fill unused support slots. The team can include at most 1 Legendary or Mythical. Borrowed Pokémon are busy until the next day once the raid starts.'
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
    noteZh: '活动未开放时不能组队。',
    noteEn: 'Teams are unavailable while the event is closed.'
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
    noteZh: sharedCandyFamily
      ? '每 5 分钟产糖，异色产量为普通的 10 倍。超级形态按本体归入家族。只有与寄存宝可梦同侧、同家族且未满级的成员平分糖果份额，各自按每颗糖果的经验值换算。'
      : '全部 50 只不可产蛋；每 5 分钟产糖并练级，糖果家族与基础种分离。',
    noteEn: sharedCandyFamily
      ? 'Deposits produce candy every 5 minutes, 10× as much for Shinies. Megas share their base form’s family. Only family members below their level cap on the same side as the deposited Pokémon split the candy equally. XP per candy varies by Pokémon.'
      : 'None of the 50 forms lay eggs; generates candy & XP every 5 min (separate candy family from base).'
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
    noteZh: '放生非传说 Mega 会失去该个体，仅返还使用中的同色超级石。',
    noteEn: 'Releasing a non-legendary Mega deletes the Pokémon and only refunds its matching stone in use.'
  }
];

// --- Mega Stones Finder ---
const STONE_CATS = [
  { key: 'all', zh: '全部来源', en: 'All sources' },
  { key: 'stones', zh: '全部超级石', en: 'All Mega Stones' },
  { key: 'hints', zh: '石盒谜面', en: 'Stone case hints' },
  { key: 'story', zh: '主线剧情', en: 'Story' },
  { key: 'wild', zh: '野外掉落', en: 'Wild drops' },
  { key: 'spot', zh: '带队拾取', en: 'Team pickups' },
  { key: 'chapter_raid', zh: '章节团体战', en: 'Chapter raids' },
  { key: 'open', zh: '本小时开放的团体战', en: 'Chapter raids open now' },
  { key: 'milestone', zh: '里程碑与培育', en: 'Milestones & Day Care' },
  { key: 'geode', zh: '地下至尊晶洞', en: 'Supreme Geodes' },
  { key: 'casino', zh: '游戏城推币机', en: 'Coin Pusher' },
  { key: 'legend', zh: '周二直接捕获', en: 'Tuesday catches' }
];
const STONE_CAT_KEYS = new Set(STONE_CATS.map(c => c.key));
const farmPhase = ref('all');
const farmWeather = ref('all');
const stoneCategory = ref('all');
const lookupQuery = ref('');
const lookupInput = ref<HTMLInputElement>();
const conditionsOpen = ref(false);
const selectedColor = ref<boolean>();
const query = computed(() => splitMegaQuery(lookupQuery.value));
const color = computed(() => query.value.shiny ?? selectedColor.value);
const chapter = computed(() => chapterNumber(normalizeQuery(query.value.text)));
const sharedRoutes = [...megaGuide.multiStoneRoutes].sort((a, b) => a.chapter - b.chapter);
const sharedChapter = computed(() => sharedRoutes.find(r => r.chapter === chapter.value));
function setColor(value?: boolean) {
  selectedColor.value = value;
  lookupQuery.value = query.value.text;
}
function pickRoute(event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  selectedColor.value = color.value;
  lookupQuery.value = value ? 'Ch.' + value : '';
}

type Stone = typeof megaGuide.stones[number];
type MegaForm = typeof megaGuide.forms[number];
const stonesByForm = new Map(megaGuide.stones.map(s => [s.megaId, s] as const));
const raidsByForm = new Map(megaGuide.legendRaids.map(r => [r.foeId, r] as const));
const formsById = new Map(megaGuide.forms.map(f => [f.id, f] as const));

function matchesFamily(id: number, query: string) {
  const form = formsById.get(id) as (MegaForm & { family?: { id: number; zh: string; en: string }[] }) | undefined;
  return form?.family?.some(member => query === `#${member.id}` || query === String(member.id) ||
    normalizeQuery(member.zh).includes(query) || normalizeQuery(member.en).includes(query));
}

function matchesStone(s: Stone, q: string) {
  return [
    s.nameZh, s.nameEn, s.baseNameZh, s.baseNameEn,
    s.stoneZh, s.stoneEn, s.stoneFr, s.hintZh, s.hintEn, s.hintFr,
    ...s.normalSourcesZh, ...s.normalSourcesEn, ...s.shinySourcesZh, ...s.shinySourcesEn,
    ...s.wildLocations.flatMap(({ zh, en }) => [zh, en])
  ].some(text => normalizeQuery(text).includes(q));
}

const lookupResults = computed(() => {
  const q = normalizeQuery(query.value.text);
  const cat = stoneCategory.value;
  const results: Array<{
    form: MegaForm; stone?: Stone; raid?: typeof megaGuide.legendRaids[number];
    routes: ReturnType<typeof farmRoutes>; showHint?: boolean;
  }> = [];
  for (const form of megaGuide.forms) {
    const stone = stonesByForm.get(form.id);
    const raid = raidsByForm.get(form.id);
    if (q && chapter.value === undefined && !matchesForm(form, q) && !(stone && matchesStone(stone, q)) &&
      ![raid?.zoneZh, raid?.zoneEn, raid?.burstZh, raid?.burstEn].some(text => text && normalizeQuery(text).includes(q))) continue;
    if (!stone) {
      if ((cat === 'all' || cat === 'legend') && chapter.value === undefined && farmPhase.value === 'all' && farmWeather.value === 'all') {
        results.push({ form, raid, routes: [] });
      }
      continue;
    }
    if (cat === 'legend' || (cat === 'open' && !openKeys.value.has(stone.key))) continue;
    const routes = farmRoutes(stone, {
      category: cat === 'open' ? 'chapter_raid' : (cat === 'stones' || cat === 'hints') ? 'all' : cat,
      chapter: chapter.value, phase: farmPhase.value, weather: farmWeather.value, shiny: color.value
    });
    if (!routes.length) continue;
    const showHint = cat === 'hints' || (!!q && [stone.hintZh, stone.hintEn, stone.hintFr, stone.stoneFr]
      .some(text => normalizeQuery(text).includes(q)) && !matchesForm(form, q));
    results.push({ form, stone, routes, showHint });
  }
  return results;
});
const hasFilters = computed(() => !!lookupQuery.value || color.value !== undefined ||
  stoneCategory.value !== 'all' || farmWeather.value !== 'all' || farmPhase.value !== 'all');

function resetFilters() {
  lookupQuery.value = '';
  selectedColor.value = undefined;
  stoneCategory.value = 'all';
  farmPhase.value = 'all';
  farmWeather.value = 'all';
  conditionsOpen.value = false;
}

// --- Raids & Geodes ---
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

const FARM_WEATHERS = [...CHAPTER_WEATHERS,
  { key: 'fog', zh: '浓雾', en: 'Fog' },
  { key: 'sun', zh: '烈日', en: 'Sun' }
];

const conditionSummary = computed(() => {
  const weather = FARM_WEATHERS.find(w => w.key === farmWeather.value)!;
  return [
    sharedChapter.value && 'Ch.' + sharedChapter.value.chapter,
    farmPhase.value === 'night' ? t('夜间', 'Night') : farmPhase.value === 'day' ? t('白天（含早晨）', 'Day & morning') : '',
    weather.key === 'all' ? '' : weather.key === 'none' ? t('不限天气', 'No weather required') : t(weather.zh, weather.en)
  ].filter(Boolean).join(' · ');
});
watch(conditionSummary, (summary) => {
  if (summary) conditionsOpen.value = true;
});

const filteredChapterRaids = computed(() => {
  if (chapterWeatherFilter.value === 'all') return chapterRules;
  if (chapterWeatherFilter.value === 'none') return chapterRules.filter((r) => !r.weather);
  return chapterRules.filter((r) => r.weather === chapterWeatherFilter.value);
});

const tierNames = ['I', 'II', 'III', 'IV', 'V'];
const captureSummary = computed(() => {
  if (!normalCapture) return t('击败精英 I 后投球捕获普通形态。未捕获须重新击败精英 I。', 'Beat Elite I for a chance to catch the normal form. If the catch fails, beat Elite I again.');
  if ('stage' in normalCapture) return t(megaGuide.mechanics.normalCaptureZh, megaGuide.mechanics.normalCaptureEn);
  const { tier, ballsPerWin, rate, retryTier } = normalCapture;
  return tf('每次击败精英 {tier} 后可投 {balls} 球，每球捕获普通形态的概率为 {rate}。未捕获须重新击败精英 {retry}。',
    'Each Elite {tier} win gives you {balls} throw with a {rate} chance to catch the normal form. If it fails, beat Elite {retry} again.', {
      tier: tierNames[tier - 1], balls: ballsPerWin, rate: pct(rate), retry: tierNames[retryTier - 1]
    });
});
const LEGEND_TIERS = [
  separateCapture
    ? { tier: 'I', zh: '主属性至尊宝石 ×1', en: 'Primary Supreme Gem ×1', tone: 'neutral' }
    : { tier: 'I', zh: '投球捕获普通形态', en: 'Normal form catch attempt', tone: 'brand' },
  { tier: 'II', zh: '主属性至尊宝石 ×1', en: 'Primary Supreme Gem ×1', tone: 'neutral' },
  { tier: 'III', zh: '专属动态相框', en: 'Animated Frame', tone: 'purple' },
  { tier: 'IV', zh: '主属性至尊宝石 ×1', en: 'Primary Supreme Gem ×1', tone: 'neutral' },
  { tier: 'V', zh: '副属性至尊宝石 ×1，解锁异色捕获战', en: 'Secondary Supreme Gem ×1 + unlock shiny capture battle', tone: 'ok' },
  { tier: '✦', zh: '异色 1% 捕获（无保底）', en: '1% Shiny Catch (No Pity)', tone: 'warn' }
];

// --- Supreme Gems & Forms ---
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
    if (q === String(f.id) || q === `#${f.id}` || q === `#${f.baseId}` || matchesFamily(f.id, q)) return true;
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

function costFor(stone: Stone | undefined, isShiny: boolean) {
  const source = stone?.sources.find(s => s.channel !== 'story' && (s.color === 'both' || s.color === (isShiny ? 'shiny' : 'normal')));
  if (!source || source.rate === 1) return;
  let key: string = source.channel;
  if (key === 'chapter_raid') key += isShiny ? ':shiny' : ':normal';
  if (key === 'wild') key += ':' + source.rate;
  return costOptions.value.find(opt => opt.key === key);
}

// The calculator is independent of the Pokémon search. Only random sources
// with an actual counter are available as calculation targets.
const targetKey = ref('');
const targetShiny = ref(false);
const targetStones = computed(() => megaGuide.stones.filter(s => costFor(s, false) || costFor(s, true)));
const costStone = computed(() => targetStones.value.find(s => s.key === targetKey.value));
const costOption = computed(() => costStone.value ? costFor(costStone.value, targetShiny.value) : costOptions.value[costIndex.value]);
let restoring = false;
watch([lookupQuery, selectedColor, stoneCategory, farmPhase, farmWeather, activeTab, megaDetail, formQuery], () => {
  if (!restoring) rememberLocation(megaDetail.value);
});
watch([activeTab, megaDetail], () => {
  if (!restoring) window.scrollTo({ top: 0 });
}, { flush: 'post' });

function chooseForm(id: number, shiny?: boolean) {
  const form = formsById.get(id)!;
  resetFilters();
  selectedColor.value = shiny;
  lookupQuery.value = t(form.nameZh, form.nameEn);
  goTo('lookup', 'sec-lookup');
}

function viewForm(id: number) {
  const form = formsById.get(id);
  if (!form) return;
  formQuery.value = t(form.nameZh, form.nameEn);
  formFilter.value = 'all';
  goTo('rules', 'sec-form-diffs');
}

function viewSource(id: number) {
  if (raidsByForm.has(id)) goTo('raids', `legend-${id}`);
  else chooseForm(id);
}

function viewChapterRaid(id: number) {
  chapterWeatherFilter.value = 'all';
  goTo('lookup', `chapter-raid-${id}`);
}

function showGeodeStones() {
  resetFilters();
  stoneCategory.value = 'geode';
  goTo('lookup', 'sec-lookup');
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
    <template v-if="detail">
      <SupremeGeodeGuide v-if="detail === 'geodes'" @stones="showGeodeStones" @cost="goTo('rules', 'sec-stone-cost')" />
      <template v-else-if="detail === 'modes'">
        <section id="sec-mode-list" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('各玩法能带几只 Mega？', 'How many Megas can you bring?') }}</span>
            <span class="pc-meta">{{ t('8 只传说／原始 Mega 同步占用精英模式的 1 传说席位', 'The 8 Legendary/Primal Megas also use the 1-Legendary slot in Elite modes') }}</span>
          </div>

          <p class="pc-meta">{{ t('借用需登录，并通关出战地区和所借宝可梦所属地区的联盟。传说区域及其精英、联盟精英、章节与传说 Mega 团战、地下通道每队最多借 1 只。每日异色团战另有 4 个借用位。', 'Sign in and beat the League in both the battle region and the borrowed Pokémon’s home region. Legendary zones and their Elite tiers, Elite Leagues, chapter and Legendary Mega Raids, and Underground trips allow 1 loan per team. Daily Shiny Raids have 4 support slots.') }}</p>
          <div class="pc-table-wrap">
            <table class="pc-table route-table mode-table">
              <thead>
                <tr>
                  <th>{{ t('玩法', 'Mode') }}</th>
                  <th>{{ t('Mega 上限', 'Mega Limit') }}</th>
                  <th>{{ t('解锁前置', 'Unlock') }}</th>
                  <th>{{ t('一键优化', 'Optimize') }}</th>
                  <th>{{ t('关键细节', 'Details') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in MODE_RULES" :key="m.modeEn">
                  <td><strong>{{ t(m.modeZh, m.modeEn) }}</strong></td>
                  <td>
                    <span class="pc-badge" :class="`pc-badge-${m.tone}`">{{ t(m.limitZh, m.limitEn) }}</span>
                  </td>
                  <td :data-label="t('解锁前置', 'Unlock')">{{ t(m.unlockZh, m.unlockEn) }}</td>
                  <td :data-label="t('一键优化', 'Optimize')">{{ t(m.optZh, m.optEn) }}</td>
                  <td :data-label="t('关键细节', 'Details')">{{ t(m.noteZh, m.noteEn) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <div class="jump-row">
          <a class="jump" :href="withBase(localePath('/reference/boss-aura#scope'))">{{ t('查看首领光环适用范围', 'When Boss Aura applies') }}</a>
          <a v-if="hasGuideFixes(megaGuide)" class="jump" :href="withBase(localePath('/reference/secrets#day-care-prices'))">{{ t('培育屋栏位价格', 'Day Care slot prices') }}</a>
        </div>
      </template>
      <template v-else-if="detail === 'compare'">
        <section id="sec-form-diffs" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('进化后，属性、能力和招式怎么变？', 'How do types, stats and moves change?') }}</span>
            <span class="pc-meta">{{ t('种族值总和均增加 100，HP 不变', 'All forms gain 100 base stat points. HP stays the same.') }}</span>
          </div>

          <div class="pc-controls" style="margin-bottom: 12px;">
            <input
              v-model="formQuery"
              type="search"
              class="pc-input mega-search"
              :placeholder="t('搜家族成员、形态、稀有度、属性或招式…', 'Search family member, form, rarity, type or move…')"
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
            <button class="jump" type="button" @click="goTo('rules', 'sec-rank-table')">{{ t('查升阶消耗', 'Rank costs') }}</button>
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
      <template v-else-if="detail === 'collection'">
        <section id="sec-frames" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('相框奖励', 'Profile frames') }}</span>
            <span class="pc-meta">{{ t('按图鉴历史登记判定，放生不扣进度', 'Based on Pokédex history. Release does not erase credit.') }}</span>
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
            {{ t('说明：超级呆壳兽、超级暴鲤龙、超级阿勃梭鲁与超级暴雪王，在章节团体战连续开放时段首次遭遇时会触发专属登场演出。', 'Note: In Chapter Mega Raids, Mega Slowbro, Mega Gyarados, Mega Absol, and Mega Abomasnow also play dedicated intro cutscenes on the first encounter of each continuous raid window.') }}
          </p>
        </section>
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
              <strong>{{ t('异色加成按基础种原地区计算：', 'Shiny bonuses use the base species’ region: ') }}</strong>
              {{ t('开启卡洛斯后，各 Mega 归入基础种所属地区并紧随基础种排列。异色 Mega 战斗全属性加成读基础种原地区异色图鉴，每满 10% 加 2%（上限 +20%）；如异色超级喷火龙读关都、异色超级巨金怪读丰缘、异色超级蒂安希读卡洛斯。', 'Once Kalos opens, each Mega sits right after its base species in that species’ regional Pokédex. A Shiny Mega’s stat bonus uses its base species’ regional Shiny Dex (+2% per 10%, up to +20%; e.g., Kanto for Shiny Mega Charizard, Hoenn for Shiny Mega Metagross, Kalos for Shiny Mega Diancie).') }}
            </li>
            <li>
              <strong>{{ t('副本特例：', 'Mode notes: ') }}</strong>
              {{ t('v0.6.1 已修复地下远征正确读取异色图鉴加成；世界首领破盾阶段异色固定按 +10% 计。', 'v0.6.1 fixed Underground expeditions to apply Shiny Dex bonus; World Boss shield phase uses a flat +10% for shinies.') }}
            </li>
          </ul>
        </section>
      </template>
      <template v-else-if="detail === 'history'">
        <section id="sec-changelog" class="pc-panel mega-sec">
          <h2 class="pc-section-title">{{ t('旧存档与版本记录', 'Older saves and version history') }}</h2>
              <details v-if="drops.length" class="pc-details">
                <summary>{{ t('旧档如何继承野生和晶洞计数？', 'How do older saves carry over misses?') }}</summary>
                <p>{{ t('已有失败次数原样保留，包括 0。缺少记录时，若已持有同组任一石的任一颜色（含使用中），从 0 开始。否则野生沿用该组历史判定次数，晶洞沿用此前开启的至尊晶洞数，不含本次。通关卡洛斯联盟前开启至尊晶洞会清零晶洞计数。', 'Existing miss counts, including zero, carry over. If a count is absent and you own any color in that pool, including stones in use, start at zero. Otherwise use past wild rolls for that group or previous Supreme Geode openings, excluding the current one. Opening a Supreme Geode before clearing the Kalos League resets its counter.') }}</p>
              </details>
            <details v-if="standardSpot.pity" class="pc-details">
              <summary>{{ t('旧存档怎样继承定点计数？', 'How do older saves carry over spot checks?') }}</summary>
              <p>{{ t('已有计数原样保留，包括 0。没有新计数时，已获得任一颜色（含使用中）就从 0 开始；两色都缺才沿用该石原有的非负整数计数，没有记录则从 0 开始。总战斗数不计入。原来待拾取的石头保留颜色。', 'Existing counts, including zero, stay unchanged. If the new count is missing, owning either color (including one in use) starts it at zero. With neither color, use the stone’s previous nonnegative whole count, or zero if absent. Total battles do not count. Pending pickups retain their color.') }}</p>
            </details>
              <details v-if="standardRaid?.pity" class="pc-details">
                <summary>{{ t('旧存档怎样折算胜场？', 'How are older wins carried over?') }}</summary>
                <p>{{ t('仅当首领没有分色记录时，普通计数才沿用历史总胜场，异色计数取总胜场的 10% 向下取整。已有记录（包括 0）不变。下次同色胜利按该色计数加 1 查表，达到保底胜场后按 100% 计算。', 'Only bosses without color records inherit past wins. The normal count starts at total wins and the shiny count at 10% of that total, rounded down. Existing counts, including zero, stay unchanged. For the next matching win, add one to that color’s count. At or beyond the guarantee, the chance is 100%.') }}</p>
              </details>
            <details v-if="separateCapture" class="pc-details">
              <summary>{{ t('原始盖欧卡：旧存档的宝石数量为什么会变？', 'Primal Kyogre: Why did the gem count change in older saves?') }}</summary>
              <ul class="mega-list">
                <li>{{ t('误发追回：旧版最多发放 15 枚水属性至尊宝石，按资格应得 0 或 1 枚。读档时只追回多发部分，不超过当前持有量，并将追回数计回消耗记录。', 'Excess gems: Older saves could get up to 15 Water Supreme Gems instead of 0 or 1. Loading a save reclaims only the excess, up to the current balance, and adds that amount back to the gems spent.') }}</li>
                <li>{{ t('升阶返还：仓库和培育屋中与有效捕获记录相符的原始盖欧卡会保留。不符的个体会被移除，并返还升阶时消耗的宝石，例如 III 阶返还 6 枚。', 'Rank refunds: In storage and Day Care, only Primal Kyogre with a matching catch record stay. Each removed Pokémon refunds the gems spent on its rank, such as 6 gems at Rank III.') }}</li>
              </ul>
              <p class="pc-meta">{{ t('再次读档不会重复扣除或返还。', 'Reloading the save won’t repeat either adjustment.') }}</p>
            </details>
          <details class="pc-details">
            <summary>{{ t('旧存档的石头和精英进度', 'Stones and Elite progress in older saves') }}</summary>
            <ul class="mega-list">
              <li>{{ t('载入旧档时会清理多余的可用石。若有多余的普通石且缺异色石，只补 1 颗异色石。', 'Loading an old save removes surplus available stones. An extra normal stone fills a missing shiny slot once.') }}</li>
              <li v-if="separateCapture">{{ t('旧档已领精英 I 捕获奖励的首领保留进度，可继续挑战精英 II。', 'If your save already claimed the Elite I catch reward, you can continue to Elite II.') }}</li>
            </ul>
          </details>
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
              {{ t('石盒进化开始检查队内 Mega 数量。超级大嘴娃和超级班基拉斯改为必胜首领。', 'Evolution from the stone case started checking party limits. Mega Mawile and Mega Tyranitar became mandatory bosses.') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-purple">v0.6.2</span>
              {{ t('新增至尊稀有度。8 种传说或原始形态使用至尊宝石，42 种非传说形态改用常规宝石。差不多娃娃的照看要求降至 25 颗蛋。', 'Introduced Supreme rarity for the 8 Legendary or Primal forms. The 42 non-legendary forms switched to regular gems. Audino now needs to watch over 25 eggs.') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-ok">v{{ megaGuide.gameVersion }}</span>
              {{ separateCapture
            ? t('章节天气团体战按首领和颜色分别计数，定点拾取按石种计数。周二传说团体战先捕获普通形态，再挑战精英 I。', 'Weather raids count wins by boss and color. Team spots count checks per stone. In Tuesday raids, catch the normal form before challenging Elite I.')
            : t('章节天气团体战按首领和颜色分别累计胜场，定点拾取按石种累计有效判定。周二团体战须捕获普通形态才能进入精英 II。', 'Weather raids track wins by boss and color. Team spots track eligible checks per stone. Catch the normal form in a Tuesday raid to unlock Elite II.') }}
              <span v-if="wildCurves.length && geodeCurve">{{ t('野生掉落和至尊晶洞也有保底。', 'Wild drops and Supreme Geodes now have guarantees too.') }}</span>
            </li>
            <li>
              <span class="pc-badge pc-badge-neutral">v0.6.21</span>
              {{ t('异色 Mega 战斗加成与图鉴排布改归基础种原地区（紧随基础种之后）。章节天气超级团体战支持离线推进，天气结束后剩余时间回原章节继续。地下柜台暂撤至尊宝石；修复远征带阶 Mega 归零。差不多娃娃单独配百变怪恢复产自己蛋，仅同屋有其他亲代时照看孵蛋。9 只基础种升档，与对应 Mega 稀有度统一。', 'Shiny Mega combat bonus and Pokédex placement now follow the base species’ region (listed right after their base form). Chapter weather Mega Raids progress offline and resume the origin chapter after weather ends. Removed Supreme Gems from the Underground Counter and fixed ranked Megas resetting in expeditions. Audino alone with Ditto lays its own eggs again (watches over births only with another parent). Raised 9 base species to match their Megas’ rarities.') }}
            </li>
          </ul>
        </section>
      </template>
      <template v-else-if="detail === 'routes'">
        <section id="sec-multi-farm" class="pc-panel mega-sec">
          <h2 class="pc-section-title">{{ t('同刷条件与推荐树果', 'Shared conditions and recommended berries') }}</h2>
          <div class="pc-table-wrap">
            <table class="pc-table route-table mega-multi-table">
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
                <tr v-for="r in megaGuide.multiStoneRoutes" :key="r.chapter" :id="'farm-route-' + r.chapter">
                  <td class="mega-nowrap">
                    <div><strong>Ch.{{ r.chapter }} {{ isEn ? r.regionEn : r.regionZh }}</strong></div>
                    <div class="pc-meta">{{ isEn ? r.chapterNameEn : r.chapterNameZh }} · {{ tf('{n} 战/轮', '{n} fights/loop', { n: r.totalBattles }) }}</div>
                  </td>
                  <td class="mega-nowrap">
                    <span class="pc-badge" :class="r.maxStones >= 3 ? 'pc-badge-ok' : 'pc-badge-purple'">
                      {{ tf('{n} 石同刷', '{n} Stones', { n: r.maxStones }) }}
                    </span>
                  </td>
                  <td :data-label="t('生效条件与同步产出', 'Active Window & Stones')">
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
                                {{ st.expDropPct ?? 0 }} → <strong :class="st.berryExpDropPct > (st.expDropPct ?? 0) ? 'mega-berry-lift' : ''">{{ st.berryExpDropPct }}</strong>{{ t(' 颗/100 轮', ' stones/100 loops') }}
                              </template>
                              <template v-else>
                                {{ tf('{p} 颗/100 轮', '{p} stones/100 loops', { p: st.expDropPct ?? 0 }) }}
                              </template><template v-if="st.shared">{{ t('（X/Y 共享）', ' (X/Y shared)') }}</template>
                            </template>
                            <template v-else>
                              {{ tf('携带 {team}，按有效判定累计保底', 'Bring {team}; eligible checks count toward the guarantee', { team: (isEn ? st.teamEn : st.teamZh)?.join('+') || '' }) }}
                            </template>
                          </span>
                        </span>
                      </div>
                    </div>
                  </td>
                  <td class="mega-multi-berry" :data-label="t('推荐树果', 'Berry')">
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
                  <td class="mega-multi-note" :data-label="t('实战要点 / 同章团体战', 'Notes & Chapter Raid')">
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
              <template v-if="wildCurves.length">{{ t('表中按单敌战估算每 100 轮的长期平均产量，已计入保底，未加群战的额外判定。', 'Estimated yields per 100 loops assume one foe per battle and include pity. Extra horde rolls are excluded.') }}</template>
              <template v-else>{{ t('表中按基础掉率估算每 100 轮的平均产量。', 'Yields per 100 loops use the base drop rates.') }}</template>
              {{ t('假设候选石都还缺至少一种颜色。喷火龙 X 和 Y 平分一次判定。树果只改变遇敌权重，不提高掉石率或异色石概率。群战胜利后按敌人数逐次判定，首次出石即停止，一场最多一颗。', 'These estimates assume every candidate still lacks at least one color. X and Y split one shared roll. Berries change encounters, not stone rates or color odds. Hordes roll once per foe after victory, stopping at the first stone.') }}
            </li>
            <li>
              <strong>{{ t('注意（Ch.102 朋友狩猎不能多石同刷）：', 'Caution (Ch.102 Friend Safari cannot multi-farm): ') }}</strong>
              {{ t('朋友狩猎场按每日单属性轮换，幼基拉斯／沙基拉斯（岩／地）与大嘴娃（钢／妖精）不会同日刷新；戴鲁比在此仅白天出现，无法满足黑鲁加进化石的夜晚条件。', 'Friend Safari rotates one type per day, so Larvitar/Pupitar (Rock/Ground) and Mawile (Steel/Fairy) never spawn on the same day; Houndour only spawns during daytime there, so Houndoominite (Night) cannot drop.') }}
            </li>
            <li>
              <strong>{{ t('说明（Ch.39 送神山山顶）：', 'Ch.39 Mt. Pyre Summit: ') }}</strong>
              {{ t('夜间浓雾时同时携带恰雷姆和诅咒娃娃，两种石头分别计数。恰雷姆进化石待拾取时，诅咒娃娃进化石仍可判定。', 'Bring Medicham and Banette on foggy nights. Each stone has its own counter. A pending Medichamite pickup does not block Banettite checks.') }}
            </li>
          </ul>
        </section>
      </template>
      <template v-else-if="detail === 'chapters'">
        <section id="sec-chapter-raids" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('章节团体战在哪开打？', 'Where can you start a chapter raid?') }}</span>
            <span class="pc-meta">{{ t('通关卡洛斯联盟后开启 · Lv.100 六槽，最多借 1 只 · 不可捕捉 · 支持离线推进', 'After the Kalos League · Lv.100 · 6 slots, up to 1 loan · No capture · Offline progress supported') }}</span>
          </div>

          <details class="pc-details">
            <summary>{{ t('开放时段、离线推进和首领光环', 'Opening hours, offline battles and Boss Aura') }}</summary>
          <div class="mega-dual-alerts">
            <div class="mega-alert warn">
              <strong>{{ t('连续时段与离线推进', 'Consecutive hours and offline battles') }}</strong>
              <span>{{ t('常规时段按小时判定，7.5% 是判定阈值，连中奇数次开放。雷暴和暴风雪团战在未开放时，指定地点的这两种天气分别转为雨和雪。相邻时段可连开，雾莲果延长的小时本身不能再触发延长。窗口结束后，剩余离线时间回原章节继续。', 'The regular hourly check uses a 7.5% threshold. Odd streaks open a raid. Outside storm and blizzard raid windows, those conditions ease to rain and snow at the designated sites. Consecutive hours can form a single window. A Rowap extension alone cannot trigger another. Offline battles return to the original chapter when the window ends.') }}</span>
            </div>
            <div class="mega-alert ok">
              <strong>{{ t('首领光环：', 'Boss Aura: ') }}</strong>
              <span>{{ t('章节超级团体战中，普通队员的光环贡献值越高，首领的血量和伤害系数就越高。异色队员的光环贡献值始终为 1。', 'In Chapter Mega Raids, higher contributions from non-Shiny teammates raise boss HP and the damage multiplier. Each Shiny teammate always contributes 1.') }}</span>
              <a :href="withBase(localePath('/reference/boss-aura#calculator'))">{{ t('计算队伍的首领光环倍率', 'Calculate your team’s Boss Aura') }}</a>
            </div>
          </div>
          </details>
          <p class="pc-meta">{{ t('指定地点自然下雨时，超级呆壳兽和超级巨牙鲨可出现。自然下雪时，超级冰鬼护可出现。下表已计入这些时段。', 'At the listed locations, natural rain can bring out Mega Slowbro or Mega Sharpedo, and natural snow can bring out Mega Glalie. These hours are included below.') }}</p>
          <p class="pc-meta">{{ t('雾莲果在开放小时内生效过，该场可延续到下一小时。个人延长不计入表内。章节团体战与每日异色团体战分开。', 'A Rowap Berry active at any point during a listed hour can extend that raid through the next hour. Personal extensions are omitted. Chapter raids are separate from Daily Shiny Raids.') }}</p>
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
            <table class="pc-table route-table chapter-table">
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
                    <button class="jump" type="button" @click="chooseForm(r.megaId, r.shinyOnly || color === true)">{{ t('查看获取卡片', 'View acquisition card') }}</button>
                    <a class="jump" :href="withBase(localePath('/guide/legendary-challenges?mode=chapter-mega-raid&boss=' + r.megaId + '&diff=' + (r.shinyOnly || color === true ? 'shiny' : 'normal')))">{{ t('查看配队', 'View teams') }} →</a>
                  </td>
                  <td :data-label="t('唯一开战节点', 'Battle Node')">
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
                  <td class="mega-nowrap" :data-label="t('天气', 'Weather')">
                    <span class="pc-tag">{{ isEn ? r.weatherEn : r.weatherZh }}</span>
                    <div v-if="now != null" class="pc-meta">{{ openKeys.has(r.key) ? t('本小时开放', 'Open this hour') : t('本小时未排期', 'Not scheduled this hour') }}</div>
                    <div v-if="r.offWindowWeather" class="pc-meta">{{ r.offWindowWeather === 'rain' ? t('窗口外：雷暴转雨', 'Outside: storm to rain') : t('窗口外：暴风雪转雪', 'Outside: blizzard to snow') }}</div>
                  </td>
                  <td class="pc-num mega-nowrap" :data-label="t('基准普通 / 异色 HP (A=1)', 'Base Normal / Shiny HP (A=1)')">
                    {{ r.normalHp ? fmtNum(r.normalHp) : '—' }} / <strong>{{ fmtNum(r.shinyHp) }}</strong>
                  </td>
                  <td :data-label="t('掉落与特性', 'Drop & Notes')">
                    <template v-if="r.shinyOnly">
                      <span class="pc-badge pc-badge-ok">{{ t('100% 必掉异色石', '100% Shiny Stone') }}</span>
                      <span class="pc-meta" style="margin-left: 6px;">{{ t('固定异色首领，领后关闭', 'Guaranteed shiny; closes after drop') }}</span>
                    </template>
                    <template v-else>
                      <span>{{ tf('同色掉落率从 {p} 起，普通和异色分别保底。', 'Drops start at {p} per matching win, with separate counters for normal and shiny.', { p: pct(r.dropRate) }) }}</span>
                      <span v-if="r.hasIntroCutscene" class="pc-badge pc-badge-purple" style="margin-left: 6px;">{{ t('含首演过场', 'Intro Cutscene') }}</span>
                    </template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
      <template v-else-if="detail === 'cost'">
        <section id="sec-stone-cost" class="pc-panel mega-sec">
          <div class="pc-section-title">{{ t('还要尝试多少次？', 'How many more attempts?') }}</div>
          <div class="source-chooser">
            <label>{{ t('计算目标', 'Target') }}
              <select v-model="targetKey" class="pc-input pc-select">
                <option value="">{{ t('任意出石或拾取点', 'Any drop or pickup') }}</option>
                <option v-for="stone in targetStones" :key="stone.key" :value="stone.key">{{ t(stone.stoneZh, stone.stoneEn) }}</option>
              </select>
            </label>
            <label v-if="costStone">{{ t('目标颜色', 'Target color') }}
              <select v-model="targetShiny" class="pc-input pc-select">
                <option :value="false">{{ t('普通', 'Normal') }}</option>
                <option :value="true">{{ t('异色', 'Shiny') }}</option>
              </select>
            </label>
            <label v-else>{{ t('来源与计数单位', 'Source and unit') }}
              <select v-model.number="costIndex" class="pc-input pc-select">
                <option v-for="(opt, i) in costOptions" :key="opt.key" :value="i">{{ opt.label }}</option>
              </select>
            </label>
          </div>
          <MegaAttemptCost v-if="costOption" :key="costStone?.key ?? costOption.key" :option="costOption" :stone="costStone" :shiny="targetShiny" />
        </section>
        <details class="mega-fold">
          <summary>{{ t('普通石和异色石怎么掉落？', 'How do normal and shiny stones drop?') }}</summary>
          <ul class="mega-list" style="margin-top: 6px;">
            <li>
              <strong>{{ t('缺色 90 / 10 补齐（野怪、带队拾取、推币机、至尊晶洞）：', '90 / 10 Missing-Color Fill (Wild, Spots, Coin Pusher, Supreme Geodes): ') }}</strong>
              {{ t('两色都缺时 90% 出普通石、10% 出异色石；已有一色时下次必定出另一色；两色集齐后移出候选。与野怪或队员是否异色无关。', 'When missing both colors: 90% Normal / 10% Shiny. Owning one guarantees the other next; owning both removes it from the pool. Independent of foe/team shininess.') }}
            </li>
            <li>
              <strong>{{ t('首领颜色直掉（旧地区 9 场章节天气团体战）：', 'Boss-Color Drop (9 Chapter Weather Raids): ') }}</strong>
              {{ t('战败也会推进下次首领颜色抽取。持有普通石后，首领必为异色。保底只计算缺少对应颜色石头时的同色胜场。', 'A loss also advances the next boss color roll. Once you own the normal stone, the boss is always Shiny. Only wins against the matching color count toward a missing stone’s guarantee.') }}
            </li>
            <li>
              {{ wildCurves.length ? t('野生只计有效判定。群战胜利后按敌人数判定，首次出石即停止。定点只计有效判定。两种来源分别计数，普通与异色共用各自的计数。', 'Count eligible rolls. Hordes roll once per foe after victory until the first drop. Spots count eligible checks. Each source tracks both colors together.')
                : t('每次符合条件的野生击败独立判定，没有保底。定点拾取按石种累计有效判定，不分颜色。', 'Each eligible wild defeat rolls independently, with no pity. Team spots count eligible checks per stone across both colors.') }}
            </li>
            <li>
              <strong>{{ t('精确分色（剧情、可尔妮、R5 升阶、对战塔、培育屋）：', 'Exact Color Split (Story, Korrina, Rank 5, Tower, Day Care): ') }}</strong>
              {{ t('剧情 4 处仅给普通石；Ch.90 通关后可尔妮战 100% 给异色石；对战塔 165F 普通 / 200F 异色；R5 升阶与培育屋分别按普通／异色个体发放。', 'Story grants normal stones only; post-League Korrina guarantees shiny Lucarionite; Battle Tower 165F/200F; Rank 5 and Day Care match the Pokémon’s color.') }}
            </li>
          </ul>
        </details>
        <details v-if="drops.length" class="mega-fold">
          <summary>{{ t('野生掉落与至尊晶洞的逐次概率', 'Wild drops and Supreme Geodes by attempt') }}</summary>
          <p>{{ t('从零开始，每次未出石就累计一次，出石后清零。野生掉落按掉落组分别计数，同档概率不共用计数。喷火龙 X、Y 共用一次判定和计数。至尊晶洞的三种石头共用另一个计数。保底只保证下一颗石头，不能指定石种或颜色。', 'From zero, each miss adds one and a drop resets the count. Wild groups track misses separately even at the same rate. Charizard X and Y share one roll and counter. The three Supreme Geode stones share a separate counter. A guarantee covers the next stone, not a specific stone or color.') }}</p>
          <div class="pc-table-wrap">
            <table class="pc-table">
              <thead><tr><th>{{ t('来源', 'Source') }}</th><th>{{ t('基础概率', 'Base') }}</th><th>{{ t('首次加成序号', 'First boost') }}</th><th>{{ t('每次增加（百分点）', 'Gain per attempt (pp)') }}</th><th>{{ t('平均次数', 'Mean') }}</th><th>{{ t('最迟次数', 'Guaranteed by') }}</th></tr></thead>
              <tbody><tr v-for="c in drops" :key="c.base">
                <td>{{ dropLabel(c) }}</td><td>{{ pct(c.base) }}</td><td>{{ c.firstBoost }}</td><td>{{ c.step * 100 }}</td>
                <td>{{ (c.expectedDefeats ?? c.expectedOpens)?.toFixed(2) }}</td><td>{{ c.guarantee }}</td>
              </tr></tbody>
            </table>
          </div>
          <details v-for="c in drops" :key="c.base" class="pc-details">
            <summary>{{ dropLabel(c) }} · {{ t('逐次概率', 'Chances by attempt') }}</summary>
            <div class="pc-table-wrap mega-curve"><table class="pc-table">
              <thead><tr><th>{{ t('第几次', 'Attempt') }}</th><th>{{ t('本次', 'This attempt') }}</th><th>{{ t('累计', 'Cumulative') }}</th></tr></thead>
              <tbody><tr v-for="(row, i) in c.rows" :key="i"><td>{{ i + 1 }}</td><td>{{ pct(row.rate) }}</td><td>{{ cumulativePct(row.cumulative, i + 1, c.guarantee) }}</td></tr></tbody>
            </table></div>
          </details>

        </details>
        <details v-if="standardSpot?.pity" class="mega-fold">
          <summary>{{ t('带队拾取的判定间隔与逐次概率', 'Team pickup intervals and odds by check') }}</summary>
          <div class="pc-section-title">
            <span>{{ t('定点拾取：每种石头单独保底，普通和异色共用计数', 'Team spots: one counter per stone, shared by both colors') }}</span>
          </div>
          <p>{{ tf('从零开始，前 {after} 次有效判定的出现率为 {base}。第 {start} 次起，每次增加 {step} 个百分点。拾取点平均需要 {avg} 次有效判定，最迟第 {last} 次出现。', 'Starting from zero, each of the first {after} eligible checks has a {base} chance to spawn a pickup. From check {start}, the chance rises by {step} percentage points per check. A pickup takes {avg} eligible checks on average and is guaranteed by check {last}.', {
            after: standardSpot.pity.after, base: pct(standardSpot.rate), start: standardSpot.pity.after + 1,
            step: standardSpot.pity.step * 100, avg: standardSpot.pity.expectedChecks.toFixed(2), last: standardSpot.pity.guarantee
          }) }}</p>
          <ul class="mega-list">
            <li>{{ tf('通关卡洛斯联盟后，地点、队伍、时段和天气都符合要求才判定。首次无需等待。同一颗石的两次有效判定至少间隔 {gap} 场战斗，等得再久也只判定一次。', 'After the Kalos League, the location, party, time and weather must all match. The first check has no delay. Checks for the same stone must be at least {gap} battles apart. Extra battles do not bank more checks.', { gap: standardSpot.gap }) }}</li>
            <li>{{ t('未出现时只增加该石的计数。拾取点一出现就清零。该石待拾取或两色齐全时不再判定，不影响其他石头。拾取时不会额外判定。', 'A miss increments only that stone’s counter. It resets as soon as a pickup appears. A pending pickup or owning both colors blocks checks for that stone only. Collecting it gives no extra check.') }}</li>
          </ul>
          <details v-if="standardSpot.pity.rows?.length" class="pc-details">
            <summary>{{ t('查看每次有效判定的出现率和累计概率', 'Pickup chance by eligible check and cumulative chance') }}</summary>
            <div class="pc-table-wrap mega-curve">
              <table class="pc-table">
                <thead><tr><th>{{ t('有效判定', 'Eligible check') }}</th><th>{{ t('本次', 'This check') }}</th><th>{{ t('累计', 'Cumulative') }}</th></tr></thead>
                <tbody><tr v-for="(row, i) in standardSpot.pity.rows" :key="i">
                  <td>{{ row.check ?? i + 1 }}</td><td>{{ pct(row.rate) }}</td><td>{{ cumulativePct(row.cumulative, row.check ?? i + 1, standardSpot.pity.guarantee) }}</td>
                </tr></tbody>
              </table>
            </div>
          </details>

        </details>
        <details v-if="standardRaid?.pity" class="mega-fold">
          <summary>{{ t('同色胜场、保底与逐次概率', 'Matching wins, guarantees and odds by attempt') }}</summary>
          <strong>{{ t('9 场天气团战：同一首领按颜色分别累计', 'Nine weather raids: separate counts per boss and color') }}</strong>
          <ul class="mega-list">
            <li>{{ t('持有普通石后，首领必为异色。两色齐全后不再掉石。使用中的石头也算持有。', 'Once you own the normal stone, the boss is always shiny. Owning both colors stops drops. Stones in use count as owned.') }}</li>
            <li>{{ t('只统计缺少该色石时击败同色首领的胜场。未掉石只累加该色，掉石只清零该色。挑战失败、另一颜色和等待时间不计入。', 'Only wins against a matching boss while missing that color count. A miss increments that color alone. A drop resets only that color. Losses, other colors and waiting do not count.') }}</li>
          </ul>
          <div class="mega-pity-grid">
            <div v-for="color in colors" :key="color">
              <strong>{{ color === 'normal' ? t('普通石', 'Normal stone') : t('异色石', 'Shiny stone') }}</strong>
              <p>{{ tf('前 {after} 胜掉落率为 {base}。第 {start} 胜起，每胜增加 {step} 个百分点。平均 {avg} 胜，最迟第 {last} 胜必掉。', 'Each of the first {after} matching wins has a {base} drop chance. From win {start}, it rises by {step} percentage point per win. Average: {avg} wins. Guaranteed by win {last}.', {
                after: standardRaid.pity[color].after, base: pct(standardRaid.dropRate), start: standardRaid.pity[color].after + 1,
                step: standardRaid.pity[color].step * 100, last: standardRaid.pity[color].guarantee,
                avg: standardRaid.pity[color].expectedWins.toFixed(2)
              }) }}</p>
              <details class="pc-details">
                <summary>{{ t('查看逐胜累计概率', 'Cumulative chance by win') }}</summary>
                <div class="pc-table-wrap mega-curve">
                  <table class="pc-table">
                    <thead><tr><th>{{ t('同色胜场', 'Wins') }}</th><th>{{ t('本次', 'This win') }}</th><th>{{ t('累计', 'Cumulative') }}</th></tr></thead>
                    <tbody><tr v-for="row in standardRaid.pity[color].rows" :key="row.win">
                      <td>{{ row.win }}</td><td>{{ pct(row.rate) }}</td><td>{{ cumulativePct(row.cumulative, row.win, standardRaid.pity[color].guarantee) }}</td>
                    </tr></tbody>
                  </table>
                </div>
              </details>
            </div>
          </div>

        </details>
      </template>
    </template>
    <template v-else-if="activeTab === 'lookup'">
      <section id="sec-lookup" class="mega-sec lookup">
        <div id="sec-stone-finder" class="mega-sec finder">
          <div class="finder-search">
            <input id="mega-lookup" ref="lookupInput" v-model="lookupQuery" type="search" class="pc-input"
              :aria-label="t('搜索超级进化与超级石', 'Search Mega forms and stones')"
              :placeholder="t('名称、编号、石名、地点、章节或谜面', 'Name, #, stone, place, chapter or hint')" />
            <div class="colors" role="group" :aria-label="t('目标颜色', 'Target color')">
              <button type="button" :aria-pressed="color === undefined" @click="setColor()">{{ t('全部', 'All') }}</button>
              <button type="button" :aria-pressed="color === false" @click="setColor(false)">{{ t('普通', 'Normal') }}</button>
              <button type="button" :aria-pressed="color === true" @click="setColor(true)">✦ {{ t('异色', 'Shiny') }}</button>
            </div>
          </div>
          <div id="sec-stone-hints" class="finder-filters">
            <select v-model="stoneCategory" class="pc-input pc-select" :aria-label="t('获取方式', 'Acquisition method')">
              <option v-for="cat in STONE_CATS" :key="cat.key" :value="cat.key">
                {{ t(cat.zh, cat.en) }}{{ cat.key === 'open' && now !== null ? ' (' + openKeys.size + ')' : '' }}
              </option>
            </select>
            <button class="conditions-toggle" type="button" aria-controls="mega-conditions"
              :aria-expanded="conditionsOpen" @click="conditionsOpen = !conditionsOpen">
              {{ conditionsOpen ? t('收起条件', 'Hide filters') : conditionSummary || t('章节、时段与天气', 'Chapter, time & weather') }}
              <span aria-hidden="true">{{ conditionsOpen ? '−' : '+' }}</span>
            </button>
            <div id="mega-conditions" :class="{ expanded: conditionsOpen }">
              <select class="pc-input pc-select" :aria-label="t('同刷章节', 'Multi-stone chapters')" :value="sharedChapter?.chapter ?? ''" @change="pickRoute">
                <option value="">{{ t('同刷章节', 'Shared routes') }}</option>
                <option v-for="route in sharedRoutes" :key="route.chapter" :value="route.chapter">
                  Ch.{{ route.chapter }} · {{ tf('同刷 {n} 种', '{n} at once', { n: route.maxStones }) }}
                </option>
              </select>
              <select v-model="farmPhase" class="pc-input pc-select" :aria-label="t('刷取时段', 'Time of day')">
                <option value="all">{{ t('全部时段', 'All times') }}</option>
                <option value="day">{{ t('白天（含早晨）', 'Day & morning') }}</option>
                <option value="night">{{ t('夜间', 'Night') }}</option>
              </select>
              <select v-model="farmWeather" class="pc-input pc-select" :aria-label="t('天气要求', 'Weather requirement')">
                <option v-for="w in FARM_WEATHERS" :key="w.key" :value="w.key">{{ w.key === 'all' ? t('全部天气', 'All weather') : w.key === 'none' ? t('不限天气', 'No weather required') : t(w.zh, w.en) }}</option>
              </select>
            </div>
          </div>
          <div class="finder-info">
            <span role="status">{{ isEn && lookupResults.length === 1 ? '1 form' : tf('共 {n} 种形态', '{n} forms', { n: lookupResults.length }) }}</span>
            <button v-if="hasFilters" type="button" @click="resetFilters(); lookupInput?.focus()">{{ t('重置筛选', 'Reset') }}</button>
            <button v-if="sharedChapter" type="button" @click="goTo('lookup', 'farm-route-' + sharedChapter.chapter)">
              {{ t('同刷条件与树果', 'Conditions & berries') }} →
            </button>
            <button v-else-if="stoneCategory === 'chapter_raid' || stoneCategory === 'open'" type="button" @click="chapterWeatherFilter = 'all'; goTo('lookup', 'sec-chapter-raids')">
              {{ t('全部开战条件', 'All raid conditions') }} →
            </button>
            <span v-if="lookupResults.length && stoneCategory !== 'story'">{{ t('除剧情赠送外，需先通关卡洛斯联盟。', 'Clear the Kalos League first, except for story gifts.') }}</span>
          </div>
        </div>
        <div id="sec-stone-list" class="mega-sec card-grid">
          <MegaFormResult v-for="result in lookupResults" :key="result.form.id"
            v-bind="result" :shiny="color === true" :accent="typeStyle(result.form.types[0]).backgroundColor"
            :open-now="now === null || !result.stone ? null : openKeys.has(result.stone.key)"
            @chapter="viewChapterRaid(result.form.id)" @boss="viewSource(result.form.id)" @geode="goTo('lookup', 'sec-geode-shop')" />
          <div v-if="!lookupResults.length" class="pc-empty">
            {{ stoneCategory === 'open' && !openKeys.size
              ? t('本小时没有排期。雾莲果延长的场次请在游戏内确认。', 'No raids scheduled this hour. Check in-game for Rowap Berry extensions.')
              : t('没有符合条件的形态，请更换关键词或重置筛选。', 'No matching forms. Try a different search or reset the filters.') }}
          </div>
        </div>
      </section>
    </template>

    <template v-else-if="activeTab === 'raids'">
      <!-- 3.1 周二传说超级团体战 -->
      <section id="sec-legend-raids" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('周二能捕获哪些形态？', 'Which forms can you catch on Tuesdays?') }}</span>
          <a class="pc-btn pc-btn-sm" :href="withBase(localePath('/guide/legendary-challenges?mode=mega-raid'))">
            {{ t('查看精英配队', 'View Raid Teams') }} →
          </a>
        </div>

        <div class="mega-facts-strip">
          <span><strong>{{ t('开放时段：', 'Window: ') }}</strong>{{ t('巴黎时间周二 00:00 至周三 00:00。北京时间冬季 07:00、夏季 06:00 开始。', 'Tuesday 00:00 to Wednesday 00:00 in Paris (UTC+1 in winter, UTC+2 in summer).') }}</span>
          <span><strong>{{ t('前置要求：', 'Requirement: ') }}</strong>{{ t('通关卡洛斯联盟 + 持有对应基础传说／幻兽', 'Clear Kalos League + own the base Legendary/Mythical') }}</span>
          <span><strong>{{ t('跨周进度：', 'Progress: ') }}</strong>{{ t('按首领跨周永久保留，无每日次数上限，满 8 怒释放专属招式', 'Saved per boss across weeks; unlimited retries; 8-rage burst') }}</span>
        </div>

        <p>{{ t('当周首领以游戏内活动页为准。下表列出所有首领，顺序不代表出场日期。', 'Check the in-game event page for this week’s boss. The roster does not indicate event dates.') }}</p>
        <p v-if="!separateCapture">{{ captureSummary }}</p>
        <div v-if="separateCapture" class="raid-flow">
          <div><b>{{ t('普通捕获战', 'Normal capture') }}</b><span>{{ t('每胜一场投一球 · 1% · 无保底', 'One throw per win · 1% · no pity') }}</span></div>
          <div><b>{{ t('精英 I – V', 'Elite I – V') }}</b><span>{{ t('捕获普通后开放 · 第 III 阶相框', 'After normal catch · frame at III') }}</span></div>
          <div><b>{{ t('异色捕获战', 'Shiny capture') }}</b><span>{{ t('首通精英 V 后 · 每胜一球 · 1% · 无保底', 'After Elite V · one throw per win · 1% · no pity') }}</span></div>
        </div>
        <details class="pc-details">
          <summary>{{ t('各阶首通奖励与战斗规则', 'First-clear rewards and battle rules') }}</summary>
          <p v-if="separateCapture">{{ t('普通形态有独立捕获战，使用精英 I 的战斗参数。投球失败须重打捕获战。获胜不发超级石，也不算精英 I 首通。', 'The separate capture battle for the normal form uses Elite I battle stats. Retry it after a failed throw. Winning gives no stone and does not clear Elite I.') }}</p>

          <p class="pc-meta">{{ separateCapture
                ? t('精英 I 至 V 的奖励仅限各阶首通。', 'Elite I through V grant rewards only on the first clear of each tier.')
                : t('投球失败只记战斗胜利，没有捕获保底。成功捕获才获得普通形态并解锁精英 II，不发超级石。II 至 V 阶仅首通发奖。', 'A failed throw counts only as a battle win. There is no guaranteed catch. Catching the normal form unlocks Elite II. No Mega Stone is awarded. Tiers II to V give first-clear rewards only.') }}</p>
          <p>
            {{ t('周二传说超级团体战的普通捕获和精英挑战都不启用首领光环。', 'Boss Aura is off for both normal captures and Elite battles in Tuesday Legendary Mega Raids.') }}
            <a :href="withBase(localePath('/reference/boss-aura#elite'))">{{ t('查看超阶衰减规则', 'How excess ranks scale') }}</a>
          </p>
          <div class="mega-tier-strip">
            <div v-for="tr in LEGEND_TIERS" :key="tr.tier" class="mega-tier-pill">
              <span class="pc-badge" :class="`pc-badge-${tr.tone}`">{{ tr.tier }}</span>
              <span>{{ t(tr.zh, tr.en) }}<template v-if="tr.tier === 'I' && normalCapture && !separateCapture"> · {{ pct(normalCapture.rate) }}</template></span>
            </div>
          </div>

        </details>
        <div class="pc-table-wrap" style="margin-top: 12px;">
          <table class="pc-table legend-bosses">
            <thead>
              <tr>
                <th>{{ t('首领', 'Boss') }}</th>
                <th>{{ t('场地与天气', 'Zone & Weather') }}</th>
                <th>{{ t('满怒招式', 'Rage Move') }}</th>
                <th>{{ separateCapture ? t('至尊宝石 (I·II·IV→V)', 'Supreme Gems (I·II·IV→V)') : t('至尊宝石 (II·IV→V)', 'Supreme Gems (II·IV→V)') }}</th>
                <th>{{ t('I / V / ✦ 阶 HP', 'I / V / ✦ HP') }}</th>
                <th>{{ t('配队', 'Teams') }}</th>
              </tr>
            </thead>
            <tbody v-for="b in bosses" :key="b.foeId">
              <tr :id="`legend-${b.foeId}`">
                <td>
                  <PokemonSlot
                    :id="b.foeId"
                    :name="isEn ? b.nameEn : b.nameZh"
                    :sub-text="tf('需持有 {base}', 'Needs {base}', { base: isEn ? b.baseNameEn : b.baseNameZh })"
                    variant="inline"
                  />
                  <button class="jump" type="button" @click="viewForm(b.foeId)">{{ t('看形态变化', 'Compare form') }}</button>
                </td>
                <td :data-label="t('场地与天气', 'Zone & Weather')">
                  <div>{{ isEn ? b.zoneEn : b.zoneZh }}</div>
                  <div class="pc-meta">{{ isEn ? b.weatherEn : b.weatherZh }}</div>
                  <div v-for="(factor, kind) in b.weatherDamage" :key="kind" class="pc-meta">{{ typeName(String(kind)) }} ×{{ factor }}</div>
                </td>
                <td class="mega-nowrap" :data-label="t('满怒招式', 'Rage Move')">{{ isEn ? b.burstEn : b.burstZh }}</td>
                <td class="mega-nowrap" :data-label="separateCapture ? t('至尊宝石 (I·II·IV→V)', 'Supreme Gems (I·II·IV→V)') : t('至尊宝石 (II·IV→V)', 'Supreme Gems (II·IV→V)')">
                  <span class="pc-type-pill" :data-type="b.gemMain" :style="typeStyle(b.gemMain)">{{ typeName(b.gemMain) }}</span>
                  <span class="mega-arrow">→</span>
                  <span class="pc-type-pill" :data-type="b.gemSub" :style="typeStyle(b.gemSub)">{{ typeName(b.gemSub) }}</span>
                </td>
                <td class="pc-num" :data-label="t('I / V / ✦ 阶 HP', 'I / V / ✦ HP')">
                  {{ fmtNum(b.hps[1]) }} / {{ fmtNum(b.hps[5]) }} / <strong>{{ fmtNum(b.hps.chroma) }}</strong>
                </td>
                <td class="mega-nowrap">
                  <a
                    class="mega-link"
                    :href="withBase(localePath(`/guide/legendary-challenges?mode=mega-raid&boss=${b.foeId}`))"
                  >
                    {{ t('查看配队', 'Teams') }} →
                  </a>
                  <button v-if="official" type="button" class="jump" :aria-expanded="activeTips === b.foeId"
                    :aria-controls="'tips-' + b.foeId" @click="activeTips = activeTips === b.foeId ? null : b.foeId">
                    {{ activeTips === b.foeId ? t('收起推荐', 'Hide picks') : t('官方推荐', 'Official picks') }}
                  </button>
                </td>
              </tr>
              <tr v-if="official" v-show="activeTips === b.foeId" :id="'tips-' + b.foeId" class="tip-row">
                <td colspan="6">
                  <strong>{{ t(b.nameZh, b.nameEn) }} · {{ t('官方推荐宝可梦', 'Official Pokémon suggestions') }}</strong>
                  <p class="pc-meta">{{ tf('按游戏顺序列出通关精英时常用的 {n} 只，供选角参考。每队最多 1 只传说或幻兽，不能带与首领同种的宝可梦。', 'These {n} common Elite picks appear in game order. Build a team with at most one Legendary or Mythical and exclude the boss’s base species.', { n: official.perBoss }) }}</p>
                  <div class="mega-official-list">
                    <PokemonSlot v-for="mon in b.officialTips" :key="mon.id" :id="mon.id" :name="t(mon.nameZh, mon.nameEn)" variant="inline" />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

      </section>
    </template>
    <template v-else-if="activeTab === 'rules'">
      <div class="rules-grid">
        <section id="sec-unlock" class="rule mega-sec">
          <h2><span>01</span>{{ t('什么时候能进化？', 'When can I Mega Evolve?') }}</h2>
          <dl>
            <div>
              <dt>{{ t('抵达卡洛斯', 'Reach Kalos') }}</dt>
              <dd>{{ t('通关合众后前往卡洛斯，在「收藏 › 超级石」使用同色石。联盟前只能给卡洛斯侧的宝可梦进化。', 'After Unova, travel to Kalos. Use a stone of the same color in Collection › Mega Stones. Only Kalos-side Pokémon qualify before the League.') }}</dd>
            </div>
            <div>
              <dt>{{ t('通关卡洛斯联盟', 'Clear the Kalos League') }}</dt>
              <dd>{{ t('解除地区限制，开放剧情外的超级石来源和周二传说团体战。', 'Pokémon from other regions now qualify. Non-story stones and Tuesday raids unlock.') }}</dd>
            </div>
          </dl>
          <p class="check">{{ t('有石头却不能进化？', 'Still blocked?') }}
            {{ t('确认同色石可用，且没有同形态同色个体。宝可梦在培育屋、远征、交易或寄售中也无法进化。', 'Check that the stone is free and you don’t already own this form and color. Take the Pokémon out of Day Care, expeditions, trades or market listings.') }}
          </p>
          <details>
            <summary>{{ t('剧情送哪 4 颗普通石？', 'Which four normal stones are in the story?') }}</summary>
            <p>{{ t('Ch.86 选一只关都御三家，选小火龙时再选 X 或 Y。其余三颗来自 Ch.87 超级大嘴娃、Ch.90 可尔妮和 Ch.96 超级班基拉斯。', 'Choose one Kanto starter in Ch.86 and pick X or Y for Charmander. Beat Mega Mawile in Ch.87, Korrina in Ch.90 and Mega Tyranitar in Ch.96.') }}</p>
            <p>{{ t('42 种石各有普通和异色两格，剧情占 4 格，联盟后开放其余 80 格。每色限一颗，使用中也算持有。', 'Each of the 42 stones has a normal and shiny slot. The story fills four and the League unlocks the other 80. Stones in use count toward the one-per-color limit.') }}</p>
          </details>
        </section>

        <section id="sec-lifecycle" class="rule mega-sec">
          <h2><span>02</span>{{ t('进化后会发生什么？', 'What changes after evolution?') }}</h2>
          <p><b>{{ t('保留培养进度', 'Training carries over') }}</b> · {{ t('任意等阶都能进化。等级、经验、等阶、口味、禁招、异色、出身和图鉴登记保留，生命值按比例换算。', 'Evolve at any rank. Level, XP, rank, taste, banned moves, shiny status, origin and Dex records carry over. HP scales proportionally.') }}</p>
          <p><b>{{ t('家族容量', 'Family space') }}</b> · {{ t('抵达卡洛斯后，每种可用的非传说超级形态增加 1 个家族位，能同时保留本体和超级形态。喷火龙 X、Y 共增加 2 个。', 'In Kalos, each available non-legendary Mega adds one family slot. You can keep the base and Mega together. Charizard X and Y add two slots in total.') }}</p>
          <p>{{ t('周二直接捕获的 8 种形态不消耗超级石，也不增加家族位。', 'The eight Tuesday catches use no stone and add no family slots.') }}</p>
          <aside class="release-note">
            <strong>{{ t('放生不可撤销', 'Release is permanent') }}</strong>
            {{ t('放生非传说 Mega 会失去该个体及其培养成果，拿不回基础个体。只返还它正在使用的同色超级石。', 'Releasing a non-legendary Mega deletes it and its training. You get back only its matching stone in use. The base Pokémon is lost.') }}
          </aside>
        </section>

        <section id="sec-modes" class="rule mega-sec">
          <h2><span>03</span>{{ t('队伍能带几只 Mega？', 'How many Megas can I bring?') }}</h2>
          <p class="highlight">{{ t('通常每队 1 只。', 'Usually one per team.') }} {{ t('从石盒进化时，系统会自动移出队内冲突的 Mega。', 'Evolving through the stone case removes conflicting Megas from your team.') }}</p>
          <dl class="exceptions">
            <div><dt>{{ t('对战塔', 'Battle Tower') }}</dt><dd>{{ t('可同时上场多只，普通与异色同形态只留一只。', 'Multiple Megas allowed. Only one per form across colors.') }}</dd></div>
            <div><dt>{{ t('地下远征', 'Underground') }}</dt><dd>{{ t('每队各 1 只，多队可带不同 Mega。', 'One per party. Separate parties can bring different Megas.') }}</dd></div>
            <div><dt>{{ t('世界首领破盾', 'World Boss shields') }}</dt><dd>{{ t('每波 1 只，每天最多 3 只，不可重复上场。', 'One per wave, up to three different Megas per day.') }}</dd></div>
            <div><dt>{{ t('精英与周二团战', 'Elite & Tuesday raids') }}</dt><dd>{{ t('传说或原始形态还会占用传说席位。', 'Legendary and Primal Megas also use the Legendary slot.') }}</dd></div>
            <div><dt>{{ t('每日异色团战', 'Daily shiny raids') }}</dt><dd>{{ t('自有与借用共用 1 个 Mega 名额，整队最多 1 只传说或幻之宝可梦。', 'Your Pokémon and borrowed allies share 1 Mega slot. The team can include at most 1 Legendary or Mythical.') }}</dd></div>
          </dl>
          <button class="jump" type="button" @click="goTo('rules', 'sec-mode-list')">{{ tf('查看全部 {n} 种玩法限制', 'All {n} mode restrictions', { n: MODE_RULES.length }) }} →</button>
        </section>

        <section id="sec-rank-table" class="rule mega-sec">
          <h2><span>04</span>{{ t('如何升阶？', 'How do I rank up?') }}</h2>
          <p class="highlight">{{ t('达到 Lv.100 后升阶，每次重置至 Lv.5。升满 R5 共需 15 枚宝石。', 'Rank up at Lv.100. Each rank resets the level to 5. Reaching R5 costs 15 gems in total.') }}</p>
          <table class="pc-table rank-table">
            <thead>
              <tr>
                <th>{{ t('阶位', 'Rank') }}</th>
                <th>{{ t('本阶', 'Gems') }}</th>
                <th>{{ t('累计', 'Total') }}</th>
                <th>{{ t('全属性', 'Stats') }}</th>
                <th>{{ t('经验', 'XP') }}</th>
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
          <p>{{ t('按当前形态的属性用宝石，双属性可混用。非传说形态用罕见或稀有宝石，8 种传说或原始形态用至尊宝石。', 'Match the current form’s types. Dual types can mix gems. Non-legendary Megas use Uncommon or Rare Gems. The eight Legendary and Primal forms use Supreme Gems.') }}</p>
          <p>{{ t('至尊宝石来自', 'Find Supreme Gems in ') }}<button type="button" @click="goTo('rules', 'sec-geode-shop')">{{ t('地下 150 层起的至尊晶洞', 'Supreme Geodes from floor 150') }}</button>{{ t('和', ' and ') }}<button type="button" @click="goTo('raids', 'sec-legend-raids')">{{ t('周二团体战首通奖励', 'Tuesday raid first clears') }}</button>{{ t('。', '.') }}</p>
          <details id="sec-gem-sources" class="mega-sec">
            <summary>{{ t('宝石属性、合成与升阶限制', 'Gem types, fusion and rank scaling') }}</summary>
            <p>{{ t('16 种形态用罕见宝石，26 种用稀有宝石。双属性优先用库存多的宝石。普通和罕见宝石可 3 合 1，最高合成稀有宝石。至尊宝石不能合成。', '16 forms use Uncommon Gems and 26 use Rare Gems. Dual types spend the more abundant type first. Fuse three matching gems into one up to Rare. Supreme Gems cannot be fused.') }}</p>
            <p>{{ t('精英神兽、精英联盟及周二团战中，超出当前挑战阶位的 Rank 按 1/10 折算。', 'In Elite Legendary, Elite League and Tuesday raids, ranks above the current tier count at one tenth of their usual value.') }}</p>
            <p>{{ separateCapture ? t('周二首通精英 I、II、IV 各得一枚主属性至尊宝石，V 得一枚副属性宝石。', 'Tuesday first clears give a primary-type Supreme Gem at Elite I, II and IV and a secondary-type gem at V.') : t('周二首通精英 II、IV 各得一枚主属性至尊宝石，V 得一枚副属性宝石。', 'Tuesday first clears give a primary-type Supreme Gem at Elite II and IV and a secondary-type gem at V.') }}</p>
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
          </details>
        </section>
      </div>
      <nav class="extensions" :aria-label="t('扩展资料', 'More resources')">
        <button v-for="link in extensions" :key="link.id" type="button" @click="goTo('rules', link.id)">{{ t(link.zh, link.en) }} <span aria-hidden="true">→</span></button>
      </nav>
    </template>
  </div>
</template>

<style scoped>
.mega-official-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: 8px; margin-block: 12px; }
.mega-pity-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 16px; margin-block: 12px; }
.mega-pity-grid > div { min-width: 0; }
.mega-curve { max-height: 18rem; overflow: auto; font-variant-numeric: tabular-nums; }
.mega-curve th { position: sticky; top: 0; background: var(--vp-c-bg); }
.mega-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
  scroll-margin-top: 144px;
}
.raid-flow { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.mega-fold, .raid-flow > div {
  border-radius: 10px;
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  min-width: 0;
}
.mega-fold > summary {
  cursor: pointer; list-style: none; display: flex; gap: 8px; align-items: center;
  min-height: 48px; text-align: start; font-size: var(--pc-fs-md); line-height: 1.45;
}
.mega-fold > summary::after { content: '+'; margin-left: auto; color: var(--accent); font-size: 1.18rem; font-weight: 500; }
.mega-fold[open] > summary::after { content: '−'; }
.mega-fold { padding: 0 15px; }
.mega-fold > summary { padding: 12px 0; font-weight: 650; color: var(--accent); }
.mega-fold[open] { padding-bottom: 16px; }
.mega-fold .mega-sec + .mega-sec { margin-top: 16px !important; }
.source-chooser label { display: grid; gap: 6px; }
.source-chooser select { max-width: 100%; }
.raid-flow { gap: 8px; align-items: stretch; margin-block: 14px; }
.raid-flow > div { flex: 1 1 145px; padding: 10px 14px; background: var(--tint); }
.raid-flow b, .raid-flow span { display: block; }
.raid-flow b { color: var(--accent); }
@media (max-width: 1100px) {
  .mega-wrap .legend-bosses { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,320px),1fr)); gap: 10px; min-width: 0; width: 100%; }
  .legend-bosses thead { display: none; }
  .legend-bosses tbody { display: block; min-width: 0; }
  .legend-bosses tr { display: grid; align-content: start; border: 1px solid var(--keyline); border-radius: 12px; background: var(--pc-surface); }
  .mega-wrap .legend-bosses td { display: block; padding: 6px 12px; white-space: normal; text-align: left; border: 0; }
  .legend-bosses td:first-child { background: var(--tint); border-radius: 12px 12px 0 0; }
  .legend-bosses [data-label]::before { content: attr(data-label); display: block; color: var(--pc-muted); font-size: var(--pc-fs-xs); }
  .legend-bosses .mega-link { display: inline-flex; align-items: center; min-height: 40px; }
}
.raid-flow span { font-size: var(--pc-fs-sm); margin-top: 2px; }
.jump-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; }
.lookup { font-size: var(--pc-fs-md); line-height: 1.55; }
.mega-chip-cnt {
  color: inherit;
  font-size: var(--pc-fs-xs);
  font-variant-numeric: tabular-nums;
}

.mega-sec, .mega-wrap [id].mega-fold, .mega-wrap tr[id] { scroll-margin-top: 144px; }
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
@media (max-width: 1100px) {
  .mega-wrap .legend-bosses tr[id]:focus { border-color: var(--accent); }
  .mega-wrap .legend-bosses tr[id]:focus > td { box-shadow: none; }
}
.mega-wrap .pc-table-wrap { max-width: 100%; overflow-x: auto; }
.mode-table .pc-badge { white-space: normal; }
.mode-table td:last-child { width: 36%; }
@media (max-width: 1150px) {
  .mega-wrap table.mode-table { display: block !important; }
  .mega-wrap .mode-table tr { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mega-wrap .mode-table td:last-child { width: auto; }
}
.mega-wrap .pc-controls { flex-wrap: wrap; min-width: 0; }
.mega-wrap .pc-input { min-width: 0; flex: 1 1 280px; min-height: 44px; }
.mega-wrap .pc-chip { min-height: 36px; }
.mega-wrap .pc-chip[aria-pressed='true'] { background: var(--tint); color: var(--accent); border-color: var(--accent); }
.mega-wrap .pc-section-title { flex-wrap: wrap; }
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
.mega-wrap .mega-tri-grid .mega-info-card { border: none; padding: 0; box-shadow: none; background: none; }
@media (max-width: 720px) {

  .mega-wrap, .mega-sec, .mega-wrap [id].mega-fold, .mega-wrap tr[id] { scroll-margin-top: 200px; }
  .mega-fold { padding-inline: 10px; }
  .raid-flow { display: grid; }
  .raid-flow > div { display: grid; grid-template-columns: 36% 1fr; gap: 8px; padding: 8px; align-items: center; }
  .mega-wrap .mega-chip-row { gap: 4px; }
  .mega-wrap .mega-chip-row button { flex: 1 1 auto; justify-content: center; }
  .mega-wrap .jump, .mega-wrap .pc-chip { min-height: 44px; }
  .mega-wrap .pc-input { flex-basis: 100%; font-size: 16px; }
  .mega-wrap .mega-looks-grid { grid-template-columns: minmax(0, 1fr); }
}

.rules-grid {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px; align-items: start;
}
.rule {
  padding: 16px 18px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  box-shadow: var(--pc-shadow-xs);
  background: var(--pc-surface);
  font-size: var(--pc-fs-md);
  line-height: 1.58;
}
.rule h2 {
  display: flex; align-items: center; gap: 10px;
  border: 0; margin: 0 0 12px !important; padding: 0;
  font-size: 1.09rem; line-height: 1.4; letter-spacing: normal;
}
.rule h2 span {
  font-size: var(--pc-fs-sm); font-variant-numeric: tabular-nums;
  font-weight: 700; color: var(--accent); background: var(--tint);
  border-radius: 7px; padding: 5px 7px;
}
.rule p, .rule dl { margin: 9px 0 0; line-height: inherit; }
.rule dl { display: grid; gap: 8px; }
.rule dt { color: var(--accent); font-weight: 650; }
.rule dd { margin: 0; }
.rule .exceptions { margin: 12px 0 4px; }
.exceptions div { display: grid; grid-template-columns: minmax(96px, 30%) 1fr; gap: 10px; padding-top: 8px; border-top: 1px dashed var(--pc-border); }
.rule .check, .release-note { margin: 12px 0 0; padding: 10px 12px; border-radius: 8px; }
.rule .check { background: var(--tint); }
.release-note { background: light-dark(#fff4e6, #442c20); color: light-dark(#813b12, #ffd5ad); border-inline-start: 3px solid #e99747; }
.release-note strong { display: block; }
.rule summary, .rule button, .rule a { cursor: pointer; font-weight: 600; color: var(--accent); }
.rule summary { padding: 11px 0 1px; margin: 0; }
.rule details[open] { padding-bottom: 4px; }
.rule .rank-table { table-layout: fixed; border-collapse: collapse; margin-block: 10px !important; font-size: var(--pc-fs-sm); font-variant-numeric: tabular-nums; }
.rule .rank-table :is(th, td) { text-align: center; padding: 5px 2px; font-size: inherit; line-height: 1.35; border: none; border-bottom: 1px solid var(--pc-border); }
.rank-table th { font-weight: 600; color: var(--pc-muted); background: var(--tint); }
.rank-table td:nth-child(4) { color: var(--accent); }
.extensions { display: flex; justify-content: center; align-items: center; gap: 6px 22px; flex-wrap: wrap; }
.extensions button { color: var(--accent); font-size: var(--pc-fs-md); padding: 8px; min-height: 42px; font-weight: 600; }
.extensions button:hover, .rule button:hover { text-decoration: underline; }
@media (max-width: 930px) {
  .rules-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 660px) {
  .rule { padding: 14px 12px; }
  .rule summary { min-height: 40px; }
  .rule h2 { font-size: 1rem; }
  .extensions { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 4px; }
  .rule .rank-table { font-size: .79rem; }
  .rule .rank-table :is(th, td) { padding: 6px 0; white-space: normal; }
  .exceptions div { grid-template-columns: minmax(82px, 32%) 1fr; }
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

.finder { display: grid; gap: 9px; }
.finder-search { display: flex; gap: 10px; }
.finder .pc-input { width: 100%; max-width: none; font-size: var(--pc-fs-md); }
.finder-search input { flex: 1; min-width: 0; }
.conditions-toggle { display: none; }
#mega-conditions { display: contents; }
.finder-filters { display: grid; gap: 8px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.colors {
  display: flex;
  border: 1px solid var(--pc-border);
  border-radius: 10px;
  padding: 3px;
  background: var(--pc-surface);
}
.colors button { flex: 1 0 auto; min-height: 36px; border-radius: 7px; padding: 4px 16px; font-weight: 600; }
.colors button[aria-pressed=true] { background: var(--ink); color: white; }
.finder-info { display: flex; gap: 2px 14px; flex-wrap: wrap; align-items: center; font-size: var(--pc-fs-sm); color: var(--pc-muted); }
.finder-info [role=status] { color: var(--vp-c-text-1); font-weight: 650; }
.finder-info button { color: var(--accent); font-weight: 600; min-height: 32px; }
.finder-info span:last-child { margin-inline-start: auto; }
.card-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill,minmax(min(100%, 308px),1fr)); padding-top: 12px; }
.card-grid:has(> article:only-child) { grid-template-columns: minmax(0, 510px); }
.card-grid .pc-empty { grid-column: 1 / -1; }
.source-chooser { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; }
@media (max-width: 720px) {
  .finder-search { display: grid; gap: 8px; }
  .finder-filters { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .finder-search input { font-size: 16px; }
  .conditions-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding: 4px 8px;
    color: var(--accent);
    font-size: var(--pc-fs-sm);
    font-weight: 650;
    line-height: 1.35;
    background: var(--tint);
    border: 1px solid var(--keyline);
    border-radius: var(--pc-r-md);
  }
  .conditions-toggle:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  #mega-conditions:not(.expanded) { display: none; }
  #mega-conditions select:first-child { grid-column: 1 / -1; }
  .finder select.pc-input { padding-inline: 8px 24px; background-position: right 5px center; text-overflow: ellipsis; }
  .finder-info span:last-child { margin: 0; }
  .colors button { min-height: 40px; }
  .finder-info button { min-height: 36px; }
  .source-chooser { grid-template-columns: minmax(0,1fr); }
}

/* Keep one route together on narrow screens, including its drop units and berry. */
@media (max-width: 1150px) {
  .mega-wrap table.route-table { display: block; min-width: 0; width: 100%; }
  .route-table thead { display: none; }
  .route-table tbody { display: grid; gap: 12px; }
  .route-table tr { display: grid; grid-template-columns: minmax(0,1fr) auto; border: 1px solid var(--keyline); border-radius: 10px; background: var(--pc-surface); }
  .route-table.chapter-table tr { grid-template-columns: auto minmax(0,1fr); }
  .mega-wrap .route-table td { display: block; white-space: normal; min-width: 0; padding: 7px 10px; border: 0; text-align: left; overflow-wrap: anywhere; }
  .mega-wrap .route-table td:nth-child(-n+2) { background: var(--tint); align-content: center; }
  .mega-wrap .route-table td[data-label] { grid-column: 1 / -1; }
  .route-table td[data-label]::before { display: block; content: attr(data-label); font-size: var(--pc-fs-xs); color: var(--pc-muted); font-weight: 600; margin-bottom: 3px; }
  .mega-wrap .route-table .mega-multi-stones { display: grid; gap: 6px; }
  .mega-wrap .route-table tr[id]:focus > td { box-shadow: none; background: transparent; }
  .mega-wrap .route-table tr[id]:focus { border-color: var(--accent); }
  .mega-wrap .route-table td .jump { display: inline-flex; margin-right: 10px; }
  .mega-wrap .route-table .pc-badge { white-space: normal; }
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
