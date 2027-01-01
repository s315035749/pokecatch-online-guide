<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import { hasGuideFixes } from '../../../../scripts/reference-special.mjs';
import { splitMegaQuery, chapterNumber, farmRoutes } from '../../../../scripts/mega-lookup.mjs';
import MegaFormResult from './MegaFormResult.vue';
import SupremeGeodeGuide from './SupremeGeodeGuide.vue';
import MegaAttemptCost from './MegaAttemptCost.vue';
import { raidPosters } from '../utils/legendaryRaidSchedule';
import { isChapterRaidOpen } from '../utils/chapterRaidSchedule';
import megaGuide from '../../data/mega-guide.json';
import metaData from '../../data/meta.json';
import { megaTab, megaDetail, type MegaTabKey } from '../utils/pageContext';
import { guideJa, kana } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';
import { getTypeTextColor } from '../utils/typeColor';
import PokemonSlot from './PokemonSlot.vue';

const { isJa, isEn, t, tf, typeName, localePath, pokeName } = useLocale();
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
  lookupQuery.value = form ? t(form.nameZh, form.nameEn, guideJa(form.nameZh)) : activeTab.value === 'lookup' ? q : '';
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
  return (isJa?.value ? kana(str) : str)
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
  return curve === geodeCurve ? t('至尊晶洞 · 开启', 'Supreme Geode · openings', '至高のジオード・開封')
    : tf('野生 {rate} · 有效判定', 'Wild {rate} · eligible rolls', { rate: pct(curve.base) }, '野生 {rate}・有効判定');
}
// Older snapshots have no base or gap inside the curve itself.
const costOptions = computed(() => [
  ...(standardRaid?.pity ? colors.map(color => ({
    key: 'chapter_raid:' + color, label: color === 'normal' ? t('章节普通 · 同色胜场', 'Chapter · normal wins', '章の通常色・同色への勝利') : t('章节异色 · 同色胜场', 'Chapter · shiny wins', '章の色違い・同色への勝利'),
    curve: { ...standardRaid.pity![color], base: standardRaid.dropRate }
  })) : []),
  ...(standardSpot.pity ? [{ key: 'spot', label: t('定点 · 有效判定', 'Spot · eligible checks', '固定地点・有効判定'),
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
const query = computed(() => {
  const value = lookupQuery.value;
  return splitMegaQuery(isJa?.value ? value.replace('色違い', '✦').replace('通常色', '普通') : value);
});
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
const posterGroups = raidPosters.map(ids => ids.map(id => raidsByForm.get(id)!));
const formsById = new Map(megaGuide.forms.map(f => [f.id, f] as const));

function matchesFamily(id: number, query: string) {
  const form = formsById.get(id) as (MegaForm & { family?: { id: number; zh: string; en: string }[] }) | undefined;
  return form?.family?.some(member => query === `#${member.id}` || query === String(member.id) ||
    (isJa?.value && normalizeQuery(guideJa(member.zh)).includes(query)) || normalizeQuery(member.zh).includes(query) || normalizeQuery(member.en).includes(query));
}

function matchesStone(s: Stone, q: string) {
  return [
    s.nameZh, s.nameEn, s.baseNameZh, s.baseNameEn,
    s.stoneZh, s.stoneEn, s.stoneFr, s.hintZh, s.hintEn, s.hintFr,
    ...s.normalSourcesZh, ...s.normalSourcesEn, ...s.shinySourcesZh, ...s.shinySourcesEn,
    ...s.wildLocations.flatMap(({ zh, en }) => [zh, en])
  ].some(text => (normalizeQuery(text).includes(q) || (isJa?.value && normalizeQuery(guideJa(text)).includes(q))));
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
      ![raid?.zoneZh, raid?.zoneEn, raid?.burstZh, raid?.burstEn].some(text => text && (normalizeQuery(text).includes(q) || (isJa?.value && normalizeQuery(guideJa(text)).includes(q))))) continue;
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
      .some(text => (normalizeQuery(text).includes(q) || (isJa?.value && normalizeQuery(guideJa(text)).includes(q)))) && !matchesForm(form, q));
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
    farmPhase.value === 'night' ? t('夜间', 'Night', '夜') : farmPhase.value === 'day' ? t('白天（含早晨）', 'Day & morning', '昼（朝を含む）') : '',
    weather.key === 'all' ? '' : weather.key === 'none' ? t('不限天气', 'No weather required', '天気不問') : t(weather.zh, weather.en, guideJa(weather.zh))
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
  if (!normalCapture) return t('击败精英 I 后投球捕获普通形态。未捕获须重新击败精英 I。', 'Beat Elite I for a chance to catch the normal form. If the catch fails, beat Elite I again.', 'エリートIに勝って通常色を捕獲。捕まらなければエリートIに再挑戦します。');
  if ('stage' in normalCapture) return t(megaGuide.mechanics.normalCaptureZh, megaGuide.mechanics.normalCaptureEn, guideJa(megaGuide.mechanics.normalCaptureZh));
  const { tier, ballsPerWin, rate, retryTier } = normalCapture;
  return tf('每次击败精英 {tier} 后可投 {balls} 球，每球捕获普通形态的概率为 {rate}。未捕获须重新击败精英 {retry}。',
    'Each Elite {tier} win gives you {balls} throw with a {rate} chance to catch the normal form. If it fails, beat Elite {retry} again.', {
      tier: tierNames[tier - 1], balls: ballsPerWin, rate: pct(rate), retry: tierNames[retryTier - 1]
    }, 'エリート{tier}に勝つごとに{balls}球投げられ、通常色の捕獲率は1球あたり{rate}です。失敗したらエリート{retry}に再挑戦します。');
});
const LEGEND_TIERS = [
  separateCapture
    ? { tier: 'I', zh: '主属性至尊宝石 ×1', en: 'Primary Supreme Gem ×1', tone: 'neutral' }
    : { tier: 'I', zh: '投球捕获普通形态', en: 'Normal form catch attempt', tone: 'brand' },
  { tier: 'II', zh: '主属性至尊宝石 ×1', en: 'Primary Supreme Gem ×1', tone: 'neutral' },
  { tier: 'III', zh: '专属动态相框', en: 'Animated Frame', tone: 'purple' },
  { tier: 'IV', zh: '主属性至尊宝石 ×1', en: 'Primary Supreme Gem ×1', tone: 'neutral' },
  { tier: 'V', zh: '副属性至尊宝石 ×1，解锁异色捕获战', en: 'Secondary Supreme Gem ×1 + unlock shiny capture battle', tone: 'ok' },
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
        ...(isJa?.value ? [f.nameZh, f.baseNameZh, f.rarityZh, f.rankGemZh, stone?.stoneZh,
          ...f.movesAdded.map(m => m.zh), ...f.movesRemoved.map(m => m.zh)].map(guideJa) : []),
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
  lookupQuery.value = t(form.nameZh, form.nameEn, guideJa(form.nameZh));
  goTo('lookup', 'sec-lookup');
}

function viewForm(id: number) {
  const form = formsById.get(id);
  if (!form) return;
  formQuery.value = t(form.nameZh, form.nameEn, guideJa(form.nameZh));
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
            <span>{{ t('各玩法能带几只 Mega？', 'How many Megas can you bring?', 'メガシンカしたポケモンは何匹まで？') }}</span>
            <span class="pc-meta">{{ t('8 只传说／原始 Mega 同步占用精英模式的 1 传说席位', 'The 8 Legendary/Primal Megas also use the 1-Legendary slot in Elite modes', '伝説のメガシンカ・ゲンシカイキ8種はエリートの伝説枠も使用') }}</span>
          </div>

          <p class="pc-meta">{{ t('借用需登录，并通关出战地区和所借宝可梦所属地区的联盟。传说区域及其精英、联盟精英、章节与传说 Mega 团战、地下通道每队最多借 1 只。每日异色团战另有 4 个借用位。', 'Sign in and beat the League in both the battle region and the borrowed Pokémon’s home region. Legendary zones and their Elite tiers, Elite Leagues, chapter and Legendary Mega Raids, and Underground trips allow 1 loan per team. Daily Shiny Raids have 4 support slots.', '借りるにはログインし、挑戦する地方と借りるポケモンの出身地方のリーグを両方制覇する必要があります。伝説エリアとそのエリート戦、エリートリーグ、章・伝説のメガレイド、地下通路は1チーム1匹まで。毎日の色違いレイドには別途4枠あります。') }}</p>
          <div class="pc-table-wrap">
            <table class="pc-table route-table mode-table">
              <thead>
                <tr>
                  <th>{{ t('玩法', 'Mode', 'モード') }}</th>
                  <th>{{ t('Mega 上限', 'Mega Limit', 'メガシンカ上限') }}</th>
                  <th>{{ t('解锁前置', 'Unlock', '解放条件') }}</th>
                  <th>{{ t('一键优化', 'Optimize', '自動編成') }}</th>
                  <th>{{ t('关键细节', 'Details', '注意点') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in MODE_RULES" :key="m.modeEn">
                  <td><strong>{{ t(m.modeZh, m.modeEn, guideJa(m.modeZh)) }}</strong></td>
                  <td>
                    <span class="pc-badge" :class="`pc-badge-${m.tone}`">{{ t(m.limitZh, m.limitEn, guideJa(m.limitZh)) }}</span>
                  </td>
                  <td :data-label="t('解锁前置', 'Unlock', '解放条件')">{{ t(m.unlockZh, m.unlockEn, guideJa(m.unlockZh)) }}</td>
                  <td :data-label="t('一键优化', 'Optimize', '自動編成')">{{ t(m.optZh, m.optEn, guideJa(m.optZh)) }}</td>
                  <td :data-label="t('关键细节', 'Details', '注意点')">{{ t(m.noteZh, m.noteEn, guideJa(m.noteZh)) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <div class="jump-row">
          <a class="jump" :href="withBase(localePath('/reference/boss-aura#scope'))">{{ t('查看首领光环适用范围', 'When Boss Aura applies', 'ボスオーラの適用範囲を見る') }}</a>
          <a v-if="hasGuideFixes(megaGuide)" class="jump" :href="withBase(localePath('/reference/secrets#day-care-prices'))">{{ t('培育屋栏位价格', 'Day Care slot prices', '育て屋の枠の価格') }}</a>
        </div>
      </template>
      <template v-else-if="detail === 'compare'">
        <section id="sec-form-diffs" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('进化后，属性、能力和招式怎么变？', 'How do types, stats and moves change?', '進化でタイプ・能力・わざはどう変わる？') }}</span>
            <span class="pc-meta">{{ t('种族值总和均增加 100，HP 不变', 'All forms gain 100 base stat points. HP stays the same.', '種族値の合計は一律＋100、HPは変化なし') }}</span>
          </div>

          <div class="pc-controls" style="margin-bottom: 12px;">
            <input
              v-model="formQuery"
              type="search"
              class="pc-input mega-search"
              :placeholder="t('搜家族成员、形态、稀有度、属性或招式…', 'Search family member, form, rarity, type or move…', '進化系統・フォルム・レア度・タイプ・わざで検索…')"
              :aria-label="t('搜索 Mega 形态', 'Search Mega Forms', 'メガシンカを検索')"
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
                <span>{{ t(f.zh, f.en, guideJa(f.zh)) }}</span>
                <span class="mega-chip-cnt">{{ f.cnt }}</span>
              </button>
            </div>
          </div>

          <div class="jump-row">
            <span role="status" class="pc-meta">{{ tf('匹配 {n} / {total} 种形态', '{n} of {total} forms', { n: filteredForms.length, total: megaGuide.forms.length }, '{total}種中{n}種が一致') }}</span>
            <button v-if="formQuery || formFilter !== 'all'" class="jump" type="button" @click="formQuery = ''; formFilter = 'all'">{{ t('重置筛选', 'Reset filters', '絞り込みを解除') }}</button>
            <button class="jump" type="button" @click="goTo('rules', 'sec-rank-table')">{{ t('查升阶消耗', 'Rank costs', 'ランクアップ費用を見る') }}</button>
          </div>
          <p v-if="!filteredForms.length" class="pc-empty">{{ t('没有匹配的形态。换个关键词或重置筛选。', 'No matching forms. Try another keyword or reset filters.', '該当するフォルムがありません。検索語を変えるか、絞り込みを解除してください。') }}</p>
          <div v-else class="pc-table-wrap">
            <table class="pc-table mega-forms-table">
              <thead>
                <tr>
                  <th>{{ t('形态', 'Form', 'フォルム') }}</th>
                  <th>{{ t('稀有度 / 升阶宝石', 'Rarity / Rank Gem', 'レア度／ランクアップ用のジュエル') }}</th>
                  <th>{{ t('属性（变化标明）', 'Type (Changes Marked)', 'タイプ（変更箇所を表示）') }}</th>
                  <th>{{ t('种族总和', 'BST', '種族値合計') }}</th>
                  <th v-for="sh in STAT_HEADERS" :key="sh.en" class="pc-num">{{ t(sh.zh, sh.en, guideJa(sh.zh)) }}</th>
                  <th>{{ t('相对基础种的招式增减', 'Move Diff vs. Base', '進化前と比べたわざの増減') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="f in filteredForms" :key="f.id">
                  <td>
                    <PokemonSlot
                      :id="f.id"
                      :name="isJa ? guideJa(f.nameZh) : isEn ? f.nameEn : f.nameZh"
                      variant="inline"
                    />
                    <button class="jump" type="button" @click="viewSource(f.id)">{{ stonesByForm.has(f.id) ? t('查超级石来源', 'Find stone', 'メガストーンの入手先') : t('查周二团体战', 'Find Tuesday raid', '火曜レイドを見る') }}</button>
                  </td>
                  <td class="mega-rarity-cell">
                    <span class="pc-rarity-pill" :class="`is-${f.rarity}`">
                      {{ isJa ? guideJa(f.rarityZh) : isEn ? f.rarityEn : f.rarityZh }}
                    </span>
                    <div class="pc-meta">{{ isJa ? guideJa(f.rankGemZh) : isEn ? f.rankGemEn : f.rankGemZh }}</div>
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
                          + {{ isJa ? guideJa(m.zh) : isEn ? m.en : m.zh }}
                        </span>
                      </div>
                      <div v-if="f.movesRemoved.length" class="mega-move-line">
                        <span v-for="m in f.movesRemoved" :key="`-${m.key}`" class="mega-move-pill rem">
                          - {{ isJa ? guideJa(m.zh) : isEn ? m.en : m.zh }}
                        </span>
                      </div>
                    </template>
                    <span v-else class="pc-meta">{{ t('招式集合相同', 'Same move keys', 'わざの変化なし') }}</span>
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
            <span>{{ t('相框奖励', 'Profile frames', 'フレーム報酬') }}</span>
            <span class="pc-meta">{{ t('按图鉴历史登记判定，放生不扣进度', 'Based on Pokédex history. Release does not erase credit.', '図鑑の登録履歴で判定。逃がしても進捗は維持') }}</span>
          </div>
          <div class="mega-tri-grid">
            <div v-for="fr in megaGuide.collection.frames" :key="fr.id" class="mega-info-card">
              <div class="mega-card-head">
                <strong>{{ t(fr.nameZh, fr.nameEn, guideJa(fr.nameZh)) }}</strong>
                <span class="pc-badge pc-badge-purple">{{ t(fr.kindZh, fr.kindEn, guideJa(fr.kindZh)) }}</span>
              </div>
              <p class="mega-step-desc" style="margin-top: 8px;">{{ t(fr.condZh, fr.condEn, guideJa(fr.condZh)) }}</p>
            </div>
          </div>
        </section>

        <section id="sec-looks" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('训练家装扮', 'Trainer looks', 'トレーナーの衣装') }}</span>
            <span class="pc-meta">{{ t('图鉴登记对应 Mega 即永久解锁，普通／异色均可', 'Permanently unlocked on Pokédex registration (normal or shiny)', '対象のメガシンカを図鑑に登録すると永久解放。通常色・色違いどちらでも可') }}</span>
          </div>
          <div class="mega-looks-grid">
            <div v-for="lk in megaGuide.collection.looks" :key="lk.id" class="mega-look-card">
              <PokemonSlot
                :id="lk.megaId"
                :name="isJa ? guideJa(lk.megaZh) : isEn ? lk.megaEn : lk.megaZh"
                :sub-text="tf('解锁装扮：{name}', 'Unlocks: {name}', { name: isJa ? guideJa(lk.nameZh) : isEn ? lk.nameEn : lk.nameZh }, '解放される衣装：{name}')"
                variant="inline"
              />
            </div>
          </div>
        </section>

        <section id="sec-cutscenes" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('可回放过场动画', 'Replayable cutscenes', '見返せるムービー') }}</span>
            <span class="pc-meta">{{ t('于“收藏 › 过场动画”解锁回放', 'Unlock replay in Collection › Cutscenes', '「コレクション › ムービー」で再生可能') }}</span>
          </div>
          <div class="mega-looks-grid">
            <div v-for="cs in megaGuide.collection.cutscenes" :key="cs.foeId" class="mega-look-card">
              <PokemonSlot
                :id="cs.foeId"
                :name="isJa ? guideJa(cs.nameZh) : isEn ? cs.nameEn : cs.nameZh"
                :sub-text="isJa ? guideJa(cs.zoneZh) : isEn ? cs.zoneEn : cs.zoneZh"
                variant="inline"
              />
            </div>
          </div>
          <p class="pc-meta" style="margin: 12px 0 0;">
            {{ t('说明：超级呆壳兽、超级暴鲤龙、超级阿勃梭鲁与超级暴雪王，在章节团体战连续开放时段首次遭遇时会触发专属登场演出。', 'Note: In Chapter Mega Raids, Mega Slowbro, Mega Gyarados, Mega Absol, and Mega Abomasnow also play dedicated intro cutscenes on the first encounter of each continuous raid window.', 'メガヤドラン、メガギャラドス、メガアブソル、メガユキノオーは、章のレイドの連続開催中に初めて出会うと専用の登場演出が流れます。') }}
          </p>
        </section>
        <section id="sec-dex" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('异色 Mega 怎么计入图鉴？', 'How do Shiny Megas count toward the Pokédex?', '色違いのメガシンカはどう図鑑に反映される？') }}</span>
          </div>
          <ul class="mega-list">
            <li>
              <strong>{{ t('不计入地区分母：', 'Excluded from denominators: ', '地方図鑑の総数') }}</strong>
              {{ t('全部 50 只 Mega 不计入 6 区普通或异色图鉴分母。关都至卡洛斯异色分母依次为 146 / 94 / 125 / 91 / 138 / 66。', 'All 50 Megas do not inflate regular or Shiny Dex denominators (Shiny denominators Kanto→Kalos: 146 / 94 / 125 / 91 / 138 / 66).', 'メガシンカ50種は6地方の通常図鑑・色違い図鑑の総数に含みません。色違い図鑑の総数はカントーからカロスの順に146、94、125、91、138、66です。') }}
            </li>
            <li>
              <strong>{{ t('反哺原地区异色格：', 'Credits base species: ', '元の地方の色違い登録') }}</strong>
              {{ t('拥有某基础种的异色 Mega 登记，即视同点亮原基础种在原地区的异色图鉴格。', 'Registering a Shiny Mega credits its base species in that base species’ regional Shiny Dex.', '色違いのメガシンカを登録すると、出身地方の進化前の色違いも登録済みになります。') }}
            </li>
            <li>
              <strong>{{ t('异色加成按基础种原地区计算：', 'Shiny bonuses use the base species’ region: ', '色違いボーナスは進化前の出身地方で決定') }}</strong>
              {{ t('开启卡洛斯后，各 Mega 归入基础种所属地区并紧随基础种排列。异色 Mega 战斗全属性加成读基础种原地区异色图鉴，每满 10% 加 2%（上限 +20%）；如异色超级喷火龙读关都、异色超级巨金怪读丰缘、异色超级蒂安希读卡洛斯。', 'Once Kalos opens, each Mega sits right after its base species in that species’ regional Pokédex. A Shiny Mega’s stat bonus uses its base species’ regional Shiny Dex (+2% per 10%, up to +20%; e.g., Kanto for Shiny Mega Charizard, Hoenn for Shiny Mega Metagross, Kalos for Shiny Mega Diancie).', 'カロス解放後は進化前と同じ地方に分類され、その直後に並びます。色違いの戦闘時の全能力は、その地方の色違い図鑑が10%埋まるごとに2%上昇します（上限＋20%）。メガリザードンはカントー、メガメタグロスはホウエン、メガディアンシーはカロスを参照します。') }}
            </li>
            <li>
              <strong>{{ t('副本特例：', 'Mode notes: ', '例外') }}</strong>
              {{ t('v0.6.1 已修复地下远征正确读取异色图鉴加成；世界首领破盾阶段异色固定按 +10% 计。', 'v0.6.1 fixed Underground expeditions to apply Shiny Dex bonus; World Boss shield phase uses a flat +10% for shinies.', 'v0.6.1で地下探検にも色違い図鑑ボーナスが正しく適用されるようになりました。ワールドボスのシールド破壊時は色違い一律＋10%です。') }}
            </li>
          </ul>
        </section>
      </template>
      <template v-else-if="detail === 'history'">
        <section id="sec-changelog" class="pc-panel mega-sec">
          <h2 class="pc-section-title">{{ t('旧存档与版本记录', 'Older saves and version history', '旧セーブデータと更新履歴') }}</h2>
              <details v-if="drops.length" class="pc-details">
                <summary>{{ t('旧档如何继承野生和晶洞计数？', 'How do older saves carry over misses?', '野生とジオードのカウントはどう引き継ぐ？') }}</summary>
                <p>{{ t('已有失败次数原样保留，包括 0。缺少记录时，若已持有同组任一石的任一颜色（含使用中），从 0 开始。否则野生沿用该组历史判定次数，晶洞沿用此前开启的至尊晶洞数，不含本次。通关卡洛斯联盟前开启至尊晶洞会清零晶洞计数。', 'Existing miss counts, including zero, carry over. If a count is absent and you own any color in that pool, including stones in use, start at zero. Otherwise use past wild rolls for that group or previous Supreme Geode openings, excluding the current one. Opening a Supreme Geode before clearing the Kalos League resets its counter.', '既存の失敗回数は0も含めて維持します。記録がなく、同じグループの石をいずれかの色で所持していれば、使用中も含めて0から開始。未所持なら、野生はそのグループの過去の判定回数、ジオードは今回を除く至高のジオードの開封数を引き継ぎます。カロスリーグ制覇前に開けるとジオードのカウントは0に戻ります。') }}</p>
              </details>
            <details v-if="standardSpot.pity" class="pc-details">
              <summary>{{ t('旧存档怎样继承定点计数？', 'How do older saves carry over spot checks?', '固定地点のカウントはどう引き継ぐ？') }}</summary>
              <p>{{ t('已有计数原样保留，包括 0。没有新计数时，已获得任一颜色（含使用中）就从 0 开始；两色都缺才沿用该石原有的非负整数计数，没有记录则从 0 开始。总战斗数不计入。原来待拾取的石头保留颜色。', 'Existing counts, including zero, stay unchanged. If the new count is missing, owning either color (including one in use) starts it at zero. With neither color, use the stone’s previous nonnegative whole count, or zero if absent. Total battles do not count. Pending pickups retain their color.', '既存のカウントは0も含めて維持します。新しい記録がなく、どちらかの色を入手済みなら使用中も含めて0から開始。両方未入手なら旧記録の0以上の整数を引き継ぎ、記録がなければ0から始めます。総戦闘数は含めません。未回収の石の色は変わりません。') }}</p>
            </details>
              <details v-if="standardRaid?.pity" class="pc-details">
                <summary>{{ t('旧存档怎样折算胜场？', 'How are older wins carried over?', '旧データの勝利数の換算方法') }}</summary>
                <p>{{ t('仅当首领没有分色记录时，普通计数才沿用历史总胜场，异色计数取总胜场的 10% 向下取整。已有记录（包括 0）不变。下次同色胜利按该色计数加 1 查表，达到保底胜场后按 100% 计算。', 'Only bosses without color records inherit past wins. The normal count starts at total wins and the shiny count at 10% of that total, rounded down. Existing counts, including zero, stay unchanged. For the next matching win, add one to that color’s count. At or beyond the guarantee, the chance is 100%.', 'ボスに色別の記録がない場合のみ、通常色は過去の総勝利数、色違いはその10%（切り捨て）を引き継ぎます。0を含む既存の記録は維持。次の同色への勝利はその色の回数＋1で判定し、天井到達で100%になります。') }}</p>
              </details>
            <details v-if="separateCapture" class="pc-details">
              <summary>{{ t('原始盖欧卡：旧存档的宝石数量为什么会变？', 'Primal Kyogre: Why did the gem count change in older saves?', 'ゲンシカイオーガのジュエル数が変わった理由') }}</summary>
              <ul class="mega-list">
                <li>{{ t('误发追回：旧版最多发放 15 枚水属性至尊宝石，按资格应得 0 或 1 枚。读档时只追回多发部分，不超过当前持有量，并将追回数计回消耗记录。', 'Excess gems: Older saves could get up to 15 Water Supreme Gems instead of 0 or 1. Loading a save reclaims only the excess, up to the current balance, and adds that amount back to the gems spent.', '旧版では本来0個または1個の至高のみずのジュエルが最大15個配られました。読込時に現在の所持数を上限に超過分だけを回収し、回収数を消費記録に戻します。') }}</li>
                <li>{{ t('升阶返还：仓库和培育屋中与有效捕获记录相符的原始盖欧卡会保留。不符的个体会被移除，并返还升阶时消耗的宝石，例如 III 阶返还 6 枚。', 'Rank refunds: In storage and Day Care, only Primal Kyogre with a matching catch record stay. Each removed Pokémon refunds the gems spent on its rank, such as 6 gems at Rank III.', 'ボックス・育て屋のゲンシカイオーガは有効な捕獲記録と一致する個体を残します。一致しない個体は削除され、ランクアップに使ったジュエルが戻ります（ランクIIIなら6個）。') }}</li>
              </ul>
              <p class="pc-meta">{{ t('再次读档不会重复扣除或返还。', 'Reloading the save won’t repeat either adjustment.', '再読込で回収や返却が繰り返されることはありません。') }}</p>
            </details>
          <details class="pc-details">
            <summary>{{ t('旧存档的石头和精英进度', 'Stones and Elite progress in older saves', '旧データの石とエリート進捗') }}</summary>
            <ul class="mega-list">
              <li>{{ t('载入旧档时会清理多余的可用石。若有多余的普通石且缺异色石，只补 1 颗异色石。', 'Loading an old save removes surplus available stones. An extra normal stone fills a missing shiny slot once.', '読込時に余分な未使用の石を整理します。通常色用が余り、色違い用がない場合は色違い用を1個だけ補います。') }}</li>
              <li v-if="separateCapture">{{ t('旧档已领精英 I 捕获奖励的首领保留进度，可继续挑战精英 II。', 'If your save already claimed the Elite I catch reward, you can continue to Elite II.', '旧データでエリートIの捕獲報酬を受け取ったボスは、そのままエリートIIに進めます。') }}</li>
            </ul>
          </details>
          <ul class="mega-list">
            <li>
              <span class="pc-badge pc-badge-neutral">v0.6.0</span>
              {{ t('开放卡洛斯地区与超级石盒。上线 42 种双色超级石、8 只周二传说团体战、章节超级团体战与地下 150F+ 第 5 档晶洞。', 'Added Kalos, Mega Stone case, 42 dual-color stones, 8 Tuesday Legendary Mega Raids, chapter Mega Raids, and 150F+ Tier-5 Geodes.', 'カロス地方とメガストーンボックスを解放。2色の石42種、火曜の伝説レイド8種、章のメガレイド、地下150階以降の第5段階ジオードを追加。') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-neutral">v0.6.01</span>
              {{ t('修复整条进化链招式继承。新增放生返石、旧档补发、高阶宝石合成（v0.6.2 暂撤）、联盟前限区与多余喷火龙石回收。', 'Fixed full-line move inheritance; added release refunds, high-tier gem fusion (temporarily removed in v0.6.2), pre-League stone side lock, and duplicate Charizardite cleanup.', '進化系統全体のわざの引き継ぎを修正。逃がした際の石の返却、旧データへの補填、上位ジュエルの合成（v0.6.2で一時撤去）、リーグ前の地方制限、余分なリザードナイトの回収を追加。') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-neutral">v0.6.1</span>
              {{ t('石盒进化开始检查队内 Mega 数量。超级大嘴娃和超级班基拉斯改为必胜首领。', 'Evolution from the stone case started checking party limits. Mega Mawile and Mega Tyranitar became mandatory bosses.', 'ボックスからの進化時に手持ちのメガシンカ数を確認。メガクチートとメガバンギラスは勝利必須のボスに変更。') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-purple">v0.6.2</span>
              {{ t('新增至尊稀有度。8 种传说或原始形态使用至尊宝石，42 种非传说形态改用常规宝石。差不多娃娃的照看要求降至 25 颗蛋。', 'Introduced Supreme rarity for the 8 Legendary or Primal forms. The 42 non-legendary forms switched to regular gems. Audino now needs to watch over 25 eggs.', '至高のレア度を追加。伝説・ゲンシカイキの8種は至高のジュエル、ほかの42種は通常のジュエルを使用。タブンネの見守り条件をタマゴ25個に緩和。') }}
            </li>
            <li>
              <span class="pc-badge pc-badge-ok">v{{ megaGuide.gameVersion }}</span>
              {{ separateCapture
            ? t('章节天气团体战按首领和颜色分别计数，定点拾取按石种计数。周二传说团体战先捕获普通形态，再挑战精英 I。', 'Weather raids count wins by boss and color. Team spots count checks per stone. In Tuesday raids, catch the normal form before challenging Elite I.', '章の天候レイドはボスと色ごと、固定地点は石の種類ごとに集計。火曜の伝説レイドは通常色を捕獲してからエリートIに挑戦。')
            : t('章节天气团体战按首领和颜色分别累计胜场，定点拾取按石种累计有效判定。周二团体战须捕获普通形态才能进入精英 II。', 'Weather raids track wins by boss and color. Team spots track eligible checks per stone. Catch the normal form in a Tuesday raid to unlock Elite II.', '章の天候レイドはボスと色別に勝利数を、固定地点は石の種類別に有効判定を集計。火曜レイドでは通常色の捕獲後にエリートIIへ進めます。') }}
              <span v-if="wildCurves.length && geodeCurve">{{ t('野生掉落和至尊晶洞也有保底。', 'Wild drops and Supreme Geodes now have guarantees too.', '野生ドロップと至高のジオードにも天井を追加。') }}</span>
            </li>
            <li>
              <span class="pc-badge pc-badge-neutral">v0.6.21</span>
              {{ t('异色 Mega 战斗加成与图鉴排布改归基础种原地区（紧随基础种之后）。章节天气超级团体战支持离线推进，天气结束后剩余时间回原章节继续。地下柜台暂撤至尊宝石；修复远征带阶 Mega 归零。差不多娃娃单独配百变怪恢复产自己蛋，仅同屋有其他亲代时照看孵蛋。9 只基础种升档，与对应 Mega 稀有度统一。', 'Shiny Mega combat bonus and Pokédex placement now follow the base species’ region (listed right after their base form). Chapter weather Mega Raids progress offline and resume the origin chapter after weather ends. Removed Supreme Gems from the Underground Counter and fixed ranked Megas resetting in expeditions. Audino alone with Ditto lays its own eggs again (watches over births only with another parent). Raised 9 base species to match their Megas’ rarities.', '色違いボーナスと図鑑の表示位置を進化前の出身地方に変更し、進化前の直後に配置。章の天候メガレイドはオフラインでも進み、終了後の残り時間は元の章に戻ります。地下の交換所から至高のジュエルを一時撤去。探検中のメガシンカのランクが0に戻る不具合を修正。タブンネはメタモンと2匹だけなら自身のタマゴを産み、ほかの親がいるときだけ孵化を見守ります。進化前9種のレア度を対応するメガシンカと統一。') }}
            </li>
          </ul>
        </section>
      </template>
      <template v-else-if="detail === 'routes'">
        <section id="sec-multi-farm" class="pc-panel mega-sec">
          <h2 class="pc-section-title">{{ t('同刷条件与推荐树果', 'Shared conditions and recommended berries', '同時に狙える条件とおすすめのきのみ') }}</h2>
          <div class="pc-table-wrap">
            <table class="pc-table route-table mega-multi-table">
              <thead>
                <tr>
                  <th>{{ t('章节', 'Chapter', '章') }}</th>
                  <th>{{ t('同刷上限', 'Max', '同時に狙える上限') }}</th>
                  <th>{{ t('生效条件与同步产出', 'Active Window & Stones', '条件と同時入手の目安') }}</th>
                  <th>{{ t('推荐树果', 'Berry', 'おすすめのきのみ') }}</th>
                  <th>{{ t('实战要点 / 同章团体战', 'Notes & Chapter Raid', '攻略のポイント／同じ章のレイド') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in megaGuide.multiStoneRoutes" :key="r.chapter" :id="'farm-route-' + r.chapter">
                  <td class="mega-nowrap">
                    <div><strong>Ch.{{ r.chapter }} {{ isJa ? guideJa(r.regionZh) : isEn ? r.regionEn : r.regionZh }}</strong></div>
                    <div class="pc-meta">{{ isJa ? guideJa(r.chapterNameZh) : isEn ? r.chapterNameEn : r.chapterNameZh }} · {{ tf('{n} 战/轮', '{n} fights/loop', { n: r.totalBattles }, '1周{n}戦') }}</div>
                  </td>
                  <td class="mega-nowrap">
                    <span class="pc-badge" :class="r.maxStones >= 3 ? 'pc-badge-ok' : 'pc-badge-purple'">
                      {{ tf('{n} 石同刷', '{n} Stones', { n: r.maxStones }, '石{n}種類を同時に狙える') }}
                    </span>
                  </td>
                  <td :data-label="t('生效条件与同步产出', 'Active Window & Stones', '条件と同時入手の目安')">
                    <div v-for="(w, wi) in r.windows" :key="wi" class="mega-multi-win">
                      <span class="pc-tag mega-multi-cond">{{ isJa ? guideJa(w.condZh) : isEn ? w.condEn : w.condZh }}</span>
                      <div class="mega-multi-stones">
                        <span v-for="st in w.stones" :key="st.key" class="mega-multi-item">
                          <PokemonSlot
                            :id="st.megaId"
                            :name="isJa ? guideJa(st.stoneZh) : isEn ? st.stoneEn : st.stoneZh"
                            variant="mini"
                          />
                          <span class="pc-meta">
                            {{ isJa ? guideJa(st.nodeZh) : isEn ? st.nodeEn : st.nodeZh }} ·
                            <template v-if="st.kind === 'wild'">
                              <template v-if="st.berryExpDropPct != null && st.berryExpDropPct !== st.expDropPct">
                                {{ st.expDropPct ?? 0 }} → <strong :class="st.berryExpDropPct > (st.expDropPct ?? 0) ? 'mega-berry-lift' : ''">{{ st.berryExpDropPct }}</strong>{{ t(' 颗/100 轮', ' stones/100 loops', '個／100周') }}
                              </template>
                              <template v-else>
                                {{ tf('{p} 颗/100 轮', '{p} stones/100 loops', { p: st.expDropPct ?? 0 }, '100周あたり{p}個') }}
                              </template><template v-if="st.shared">{{ t('（X/Y 共享）', ' (X/Y shared)', '（X・Y共有）') }}</template>
                            </template>
                            <template v-else>
                              {{ tf('携带 {team}，按有效判定累计保底', 'Bring {team}; eligible checks count toward the guarantee', { team: (isJa ? st.teamZh?.map(guideJa) : isEn ? st.teamEn : st.teamZh)?.join('+') || '' }, '{team}を入れ、有効判定で天井までカウント') }}
                            </template>
                          </span>
                        </span>
                      </div>
                    </div>
                  </td>
                  <td class="mega-multi-berry" :data-label="t('推荐树果', 'Berry', 'おすすめのきのみ')">
                    <div class="mega-berry-head">
                      <span class="pc-rarity-pill" :class="`is-${r.recommendedBerry.rarity}`">
                        <span class="pc-rarity-dot" aria-hidden="true"></span>
                        {{ isJa ? guideJa(r.recommendedBerry.zh) : isEn ? r.recommendedBerry.en : r.recommendedBerry.zh }} · {{ isJa ? guideJa(r.recommendedBerry.effectZh) : isEn ? r.recommendedBerry.effectEn : r.recommendedBerry.effectZh }}
                      </span>
                      <span v-if="r.recommendedBerry.liftPct > 0" class="pc-badge pc-badge-ok">
                        +{{ r.recommendedBerry.liftPct }}%
                      </span>
                    </div>
                    <div v-if="r.recommendedBerry.conditionalZh" class="pc-meta" style="margin-top: 4px;">
                      {{ isJa ? guideJa(r.recommendedBerry.conditionalZh) : isEn ? r.recommendedBerry.conditionalEn : r.recommendedBerry.conditionalZh }}
                    </div>
                    <div v-if="r.recommendedBerry.alt" class="pc-meta" style="margin-top: 4px;">
                      {{ tf('{cond}可换：{berry}', '{cond}: switch to {berry}', {
                        cond: isJa ? guideJa(r.recommendedBerry.alt.condZh) : isEn ? r.recommendedBerry.alt.condEn : r.recommendedBerry.alt.condZh,
                        berry: isJa ? guideJa(r.recommendedBerry.alt.zh) : isEn ? r.recommendedBerry.alt.en : r.recommendedBerry.alt.zh
                      }, '{cond}なら{berry}も可') }}
                    </div>
                    <div class="mega-berry-note">{{ isJa ? guideJa(r.recommendedBerry.noteZh) : isEn ? r.recommendedBerry.noteEn : r.recommendedBerry.noteZh }}</div>
                  </td>
                  <td class="mega-multi-note" :data-label="t('实战要点 / 同章团体战', 'Notes & Chapter Raid', '攻略のポイント／同じ章のレイド')">
                    <div>{{ isJa ? guideJa(r.noteZh) : isEn ? r.noteEn : r.noteZh }}</div>
                    <div v-if="r.chapterRaids.length" class="mega-multi-raids">
                      <span v-for="cr in r.chapterRaids" :key="cr.key" class="pc-badge pc-badge-warn">
                        {{ tf('同章团体战：{stone}（{w}）', 'Raid: {stone} ({w})', { stone: isJa ? guideJa(cr.stoneZh) : isEn ? cr.stoneEn : cr.stoneZh, w: isJa ? guideJa(cr.weatherZh) : isEn ? cr.weatherEn : cr.weatherZh }, '同じ章のレイド：{stone}（{w}）') }}
                      </span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <ul class="mega-list" style="margin-top: 10px;">
            <li>
              <strong>{{ t('树果生效边界：', 'Berry scope: ', 'きのみの効果範囲') }}</strong>
              <template v-if="wildCurves.length">{{ t('表中按单敌战估算每 100 轮的长期平均产量，已计入保底，未加群战的额外判定。', 'Estimated yields per 100 loops assume one foe per battle and include pity. Extra horde rolls are excluded.', '敵が1匹の場合の100周あたりの長期平均です。天井を含み、群れバトルの追加判定は含みません。') }}</template>
              <template v-else>{{ t('表中按基础掉率估算每 100 轮的平均产量。', 'Yields per 100 loops use the base drop rates.', '基本ドロップ率から算出した100周あたりの平均です。') }}</template>
              {{ t('假设候选石都还缺至少一种颜色。喷火龙 X 和 Y 平分一次判定。树果只改变遇敌权重，不提高掉石率或异色石概率。群战胜利后按敌人数逐次判定，首次出石即停止，一场最多一颗。', 'These estimates assume every candidate still lacks at least one color. X and Y split one shared roll. Berries change encounters, not stone rates or color odds. Hordes roll once per foe after victory, stopping at the first stone.', '候補の石はすべて少なくとも1色が未入手と仮定。リザードンX・Yは1回の判定を半分ずつ分けます。きのみは出現の重みだけを変え、石のドロップ率や色違い用の確率は上げません。群れバトルは勝利後に敵ごとに判定し、最初の1個で終了します。') }}
            </li>
            <li>
              <strong>{{ t('注意（Ch.102 朋友狩猎不能多石同刷）：', 'Caution (Ch.102 Friend Safari cannot multi-farm): ', '第102章のフレンドサファリでは複数の石を同時に狙えません') }}</strong>
              {{ t('朋友狩猎场按每日单属性轮换，幼基拉斯／沙基拉斯（岩／地）与大嘴娃（钢／妖精）不会同日刷新；戴鲁比在此仅白天出现，无法满足黑鲁加进化石的夜晚条件。', 'Friend Safari rotates one type per day, so Larvitar/Pupitar (Rock/Ground) and Mawile (Steel/Fairy) never spawn on the same day; Houndour only spawns during daytime there, so Houndoominite (Night) cannot drop.', '毎日1タイプずつ入れ替わるため、ヨーギラス・サナギラス（いわ／じめん）とクチート（はがね／フェアリー）は同日に出ません。デルビルは昼限定で、ヘルガナイトの夜という条件を満たせません。') }}
            </li>
            <li>
              <strong>{{ t('说明（Ch.39 送神山山顶）：', 'Ch.39 Mt. Pyre Summit: ', '第39章・おくりび山の頂上') }}</strong>
              {{ t('夜间浓雾时同时携带恰雷姆和诅咒娃娃，两种石头分别计数。恰雷姆进化石待拾取时，诅咒娃娃进化石仍可判定。', 'Bring Medicham and Banette on foggy nights. Each stone has its own counter. A pending Medichamite pickup does not block Banettite checks.', '夜の濃霧時にチャーレムとジュペッタを同時に連れていくと、石ごとに別々に判定されます。チャーレムナイトの回収待ちでもジュペッタナイトの判定は続きます。') }}
            </li>
          </ul>
        </section>
      </template>
      <template v-else-if="detail === 'chapters'">
        <section id="sec-chapter-raids" class="pc-panel mega-sec">
          <div class="pc-section-title">
            <span>{{ t('章节团体战在哪开打？', 'Where can you start a chapter raid?', '章のレイドに挑める場所は？') }}</span>
            <span class="pc-meta">{{ t('通关卡洛斯联盟后开启 · Lv.100 六槽，最多借 1 只 · 不可捕捉 · 支持离线推进', 'After the Kalos League · Lv.100 · 6 slots, up to 1 loan · No capture · Offline progress supported', 'カロスリーグ制覇後・Lv.100の6枠、借りられるのは1匹まで・捕獲不可・オフライン進行対応') }}</span>
          </div>

          <details class="pc-details">
            <summary>{{ t('开放时段、离线推进和首领光环', 'Opening hours, offline battles and Boss Aura', '開催時間・オフライン進行・ボスのオーラ') }}</summary>
          <div class="mega-dual-alerts">
            <div class="mega-alert warn">
              <strong>{{ t('连续时段与离线推进', 'Consecutive hours and offline battles', '連続開催とオフライン進行') }}</strong>
              <span>{{ t('常规时段按小时判定，7.5% 是判定阈值，连中奇数次开放。雷暴和暴风雪团战在未开放时，指定地点的这两种天气分别转为雨和雪。相邻时段可连开，雾莲果延长的小时本身不能再触发延长。窗口结束后，剩余离线时间回原章节继续。', 'The regular hourly check uses a 7.5% threshold. Odd streaks open a raid. Outside storm and blizzard raid windows, those conditions ease to rain and snow at the designated sites. Consecutive hours can form a single window. A Rowap extension alone cannot trigger another. Offline battles return to the original chapter when the window ends.', '通常枠は毎時、7.5%を基準に判定し、連続で当たった回数が奇数のときに開催されます。雷雨・吹雪レイドの開催外は、対象地の雷雨は雨に、吹雪は雪に変わります。連続開催もありますが、レンブのみで延長した枠は再延長できません。終了後のオフライン時間は元のチャプターで進みます。') }}</span>
            </div>
            <div class="mega-alert ok">
              <strong>{{ t('首领光环：', 'Boss Aura: ', 'ボスのオーラ：') }}</strong>
              <span>{{ t('章节超级团体战中，普通队员的光环贡献值越高，首领的血量和伤害系数就越高。异色队员的光环贡献值始终为 1。', 'In Chapter Mega Raids, higher contributions from non-Shiny teammates raise boss HP and the damage multiplier. Each Shiny teammate always contributes 1.', 'チャプターのメガレイドでは、通常色のメンバーがオーラに与える値が高いほど、ボスのHPとダメージ倍率が上がります。色違いは常に1です。') }}</span>
              <a :href="withBase(localePath('/reference/boss-aura#calculator'))">{{ t('计算队伍的首领光环倍率', 'Calculate your team’s Boss Aura', 'パーティのボスオーラ倍率を計算') }}</a>
            </div>
          </div>
          </details>
          <p class="pc-meta">{{ t('指定地点自然下雨时，超级呆壳兽和超级巨牙鲨可出现。自然下雪时，超级冰鬼护可出现。下表已计入这些时段。', 'At the listed locations, natural rain can bring out Mega Slowbro or Mega Sharpedo, and natural snow can bring out Mega Glalie. These hours are included below.', '対象地で自然に雨が降るとメガヤドランとメガサメハダーが、雪が降るとメガオニゴーリが出現することがあります。下表にはこの時間帯も含みます。') }}</p>
          <p class="pc-meta">{{ t('雾莲果在开放小时内生效过，该场可延续到下一小时。个人延长不计入表内。章节团体战与每日异色团体战分开。', 'A Rowap Berry active at any point during a listed hour can extend that raid through the next hour. Personal extensions are omitted. Chapter raids are separate from Daily Shiny Raids.', '開催中にレンブのみの効果があれば、次の時間帯まで延長できます。個別の延長は表に含みません。チャプターのレイドと日替わり色違いレイドは別枠です。') }}</p>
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
              {{ t(w.zh, w.en, guideJa(w.zh)) }}
            </button>
          </div>

          <div class="pc-table-wrap">
            <table class="pc-table route-table chapter-table">
              <thead>
                <tr>
                  <th>{{ t('章节', 'Ch.', '章') }}</th>
                  <th>{{ t('首领', 'Boss', 'ボス') }}</th>
                  <th>{{ t('唯一开战节点', 'Battle Node', '戦える場所') }}</th>
                  <th>{{ t('天气', 'Weather', '天気') }}</th>
                  <th>{{ t('基准普通 / 异色 HP (A=1)', 'Base Normal / Shiny HP (A=1)', '基準HP 通常色 / 色違い（A=1）') }}</th>
                  <th>{{ t('掉落与特性', 'Drop & Notes', 'ドロップと特性') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in filteredChapterRaids" :key="r.key" :id="`chapter-raid-${r.megaId}`">
                  <td class="pc-num mega-nowrap"><strong>Ch.{{ r.chapter }}</strong></td>
                  <td>
                    <PokemonSlot
                      :id="r.megaId"
                      :name="isJa ? guideJa(r.nameZh) : isEn ? r.nameEn : r.nameZh"
                      :sub-text="r.trainerZh ? tf('{tr} 专属战', '{tr} Battle', { tr: isJa ? guideJa(r.trainerZh) : isEn ? r.trainerEn || '' : r.trainerZh }, '{tr}専用バトル') : (isJa ? guideJa(r.stoneZh) : isEn ? r.stoneEn : r.stoneZh)"
                      :shiny="r.shinyOnly"
                      variant="inline"
                    />
                    <button class="jump" type="button" @click="chooseForm(r.megaId, r.shinyOnly || color === true)">{{ t('查看获取卡片', 'View acquisition card', '入手カードを見る') }}</button>
                    <a class="jump" :href="withBase(localePath('/guide/legendary-challenges?mode=chapter-mega-raid&boss=' + r.megaId + '&diff=' + (r.shinyOnly || color === true ? 'shiny' : 'normal')))">{{ t('查看配队', 'View teams', '編成を見る') }} →</a>
                  </td>
                  <td :data-label="t('唯一开战节点', 'Battle Node', '戦える場所')">
                    <div><strong>{{ isJa ? guideJa(r.placeZh) : isEn ? r.placeEn : r.placeZh }}</strong></div>
                    <div v-if="r.extraWeatherPlacesZh.length" class="pc-meta">
                      {{
                        tf(
                          '{p} 仅同步天气，不开战',
                          '{p} syncs weather only',
                          { p: (isJa ? r.extraWeatherPlacesZh.map(guideJa) : isEn ? r.extraWeatherPlacesEn : r.extraWeatherPlacesZh).join(isEn ? ', ' : '、') }, '{p}は天気のみ連動。バトルなし'
                        )
                      }}
                    </div>
                  </td>
                  <td class="mega-nowrap" :data-label="t('天气', 'Weather', '天気')">
                    <span class="pc-tag">{{ isJa ? guideJa(r.weatherZh) : isEn ? r.weatherEn : r.weatherZh }}</span>
                    <div v-if="now != null" class="pc-meta">{{ openKeys.has(r.key) ? t('本小时开放', 'Open this hour', 'この時間帯は開催中') : t('本小时未排期', 'Not scheduled this hour', 'この時間は開催なし') }}</div>
                    <div v-if="r.offWindowWeather" class="pc-meta">{{ r.offWindowWeather === 'rain' ? t('窗口外：雷暴转雨', 'Outside: storm to rain', '時間外は雷雨→雨') : t('窗口外：暴风雪转雪', 'Outside: blizzard to snow', '時間外は吹雪→雪') }}</div>
                  </td>
                  <td class="pc-num mega-nowrap" :data-label="t('基准普通 / 异色 HP (A=1)', 'Base Normal / Shiny HP (A=1)', '基準HP 通常色 / 色違い（A=1）')">
                    {{ r.normalHp ? fmtNum(r.normalHp) : '—' }} / <strong>{{ fmtNum(r.shinyHp) }}</strong>
                  </td>
                  <td :data-label="t('掉落与特性', 'Drop & Notes', 'ドロップと特性')">
                    <template v-if="r.shinyOnly">
                      <span class="pc-badge pc-badge-ok">{{ t('100% 必掉异色石', '100% Shiny Stone', '色違いの石が必ずドロップ') }}</span>
                      <span class="pc-meta" style="margin-left: 6px;">{{ t('固定异色首领，领后关闭', 'Guaranteed shiny; closes after drop', 'ボスは色違い固定。受け取ると終了') }}</span>
                    </template>
                    <template v-else>
                      <span>{{ tf('同色掉落率从 {p} 起，普通和异色分别保底。', 'Drops start at {p} per matching win, with separate counters for normal and shiny.', { p: pct(r.dropRate) }, '同色の石は{p}から。通常色と色違いは別々に天井を計算。') }}</span>
                      <span v-if="r.hasIntroCutscene" class="pc-badge pc-badge-purple" style="margin-left: 6px;">{{ t('含首演过场', 'Intro Cutscene', '初回演出あり') }}</span>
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
          <div class="pc-section-title">{{ t('还要尝试多少次？', 'How many more attempts?', 'あと何回挑戦すればいい？') }}</div>
          <div class="source-chooser">
            <label>{{ t('计算目标', 'Target', '計算対象') }}
              <select v-model="targetKey" class="pc-input pc-select">
                <option value="">{{ t('任意出石或拾取点', 'Any drop or pickup', 'いずれかの石または拾える場所') }}</option>
                <option v-for="stone in targetStones" :key="stone.key" :value="stone.key">{{ t(stone.stoneZh, stone.stoneEn, guideJa(stone.stoneZh)) }}</option>
              </select>
            </label>
            <label v-if="costStone">{{ t('目标颜色', 'Target color', '狙う色') }}
              <select v-model="targetShiny" class="pc-input pc-select">
                <option :value="false">{{ t('普通', 'Normal', '通常色') }}</option>
                <option :value="true">{{ t('异色', 'Shiny', '色違い') }}</option>
              </select>
            </label>
            <label v-else>{{ t('来源与计数单位', 'Source and unit', '入手先とカウント単位') }}
              <select v-model.number="costIndex" class="pc-input pc-select">
                <option v-for="(opt, i) in costOptions" :key="opt.key" :value="i">{{ opt.label }}</option>
              </select>
            </label>
          </div>
          <MegaAttemptCost v-if="costOption" :key="costStone?.key ?? costOption.key" :option="costOption" :stone="costStone" :shiny="targetShiny" />
        </section>
        <details class="mega-fold">
          <summary>{{ t('普通石和异色石怎么掉落？', 'How do normal and shiny stones drop?', '通常色と色違いの石はどう落ちる？') }}</summary>
          <ul class="mega-list" style="margin-top: 6px;">
            <li>
              <strong>{{ t('缺色 90 / 10 补齐（野怪、带队拾取、推币机、至尊晶洞）：', '90 / 10 Missing-Color Fill (Wild, Spots, Coin Pusher, Supreme Geodes): ', '未所持の色を補う90対10の抽選（野生・連れ歩き・コインプッシャー・至高のジオード）') }}</strong>
              {{ t('两色都缺时 90% 出普通石、10% 出异色石；已有一色时下次必定出另一色；两色集齐后移出候选。与野怪或队员是否异色无关。', 'When missing both colors: 90% Normal / 10% Shiny. Owning one guarantees the other next; owning both removes it from the pool. Independent of foe/team shininess.', '両方未所持なら通常色90%、色違い10%。片方を持っていれば次は必ずもう一方です。両方そろうと候補から外れます。野生や手持ちの色は関係ありません。') }}
            </li>
            <li>
              <strong>{{ t('首领颜色直掉（旧地区 9 场章节天气团体战）：', 'Boss-Color Drop (9 Chapter Weather Raids): ', 'ボスと同色の石がドロップ（既存地方の天候レイド9種）') }}</strong>
              {{ t('战败也会推进下次首领颜色抽取。持有普通石后，首领必为异色。保底只计算缺少对应颜色石头时的同色胜场。', 'A loss also advances the next boss color roll. Once you own the normal stone, the boss is always Shiny. Only wins against the matching color count toward a missing stone’s guarantee.', '負けても次のボスの色が抽選されます。通常色の石を持っているとボスは必ず色違い。天井には、持っていない色と同色のボスに勝った回数だけが入ります。') }}
            </li>
            <li>
              {{ wildCurves.length ? t('野生只计有效判定。群战胜利后按敌人数判定，首次出石即停止。定点只计有效判定。两种来源分别计数，普通与异色共用各自的计数。', 'Count eligible rolls. Hordes roll once per foe after victory until the first drop. Spots count eligible checks. Each source tracks both colors together.', '野生は有効な抽選のみカウント。群れに勝つと相手の数だけ抽選し、石が出た時点で終了します。固定地点も有効な抽選のみ。入手先ごとに別カウントで、各カウントは両色共通です。')
                : t('每次符合条件的野生击败独立判定，没有保底。定点拾取按石种累计有效判定，不分颜色。', 'Each eligible wild defeat rolls independently, with no pity. Team spots count eligible checks per stone across both colors.', '対象の野生を倒すたびに独立抽選。天井なし。固定地点は色を問わず石ごとに有効な抽選を累計します。') }}
            </li>
            <li>
              <strong>{{ t('精确分色（剧情、可尔妮、R5 升阶、对战塔、培育屋）：', 'Exact Color Split (Story, Korrina, Rank 5, Tower, Day Care): ', '色が決まっている入手先（ストーリー・コルニ・R5昇格・バトルタワー・育て屋）') }}</strong>
              {{ t('剧情 4 处仅给普通石；Ch.90 通关后可尔妮战 100% 给异色石；对战塔 165F 普通 / 200F 异色；R5 升阶与培育屋分别按普通／异色个体发放。', 'Story grants normal stones only; post-League Korrina guarantees shiny Lucarionite; Battle Tower 165F/200F; Rank 5 and Day Care match the Pokémon’s color.', 'ストーリー4か所は通常色のみ。Ch.90クリア後のコルニ戦は必ず色違い。バトルタワーは165Fで通常色、200Fで色違い。R5昇格と育て屋は個体の色に対応します。') }}
            </li>
          </ul>
        </details>
        <details v-if="drops.length" class="mega-fold">
          <summary>{{ t('野生掉落与至尊晶洞的逐次概率', 'Wild drops and Supreme Geodes by attempt', '野生ドロップと至高のジオードの抽選確率') }}</summary>
          <p>{{ t('从零开始，每次未出石就累计一次，出石后清零。野生掉落按掉落组分别计数，同档概率不共用计数。喷火龙 X、Y 共用一次判定和计数。至尊晶洞的三种石头共用另一个计数。保底只保证下一颗石头，不能指定石种或颜色。', 'From zero, each miss adds one and a drop resets the count. Wild groups track misses separately even at the same rate. Charizard X and Y share one roll and counter. The three Supreme Geode stones share a separate counter. A guarantee covers the next stone, not a specific stone or color.', '0から始まり、石が出なければ1加算、出たらリセット。野生はドロップグループごとに別カウントで、同じ確率でも共有しません。リザードンX・Yは抽選とカウントを共有します。至高のジオードの3種は別の共通カウントです。天井で保証されるのは次の石1個で、種類や色は選べません。') }}</p>
          <div class="pc-table-wrap">
            <table class="pc-table">
              <thead><tr><th>{{ t('来源', 'Source', '入手先') }}</th><th>{{ t('基础概率', 'Base', '基本確率') }}</th><th>{{ t('首次加成序号', 'First boost', '上昇開始回') }}</th><th>{{ t('每次增加（百分点）', 'Gain per attempt (pp)', '1回ごとの上昇幅（ポイント）') }}</th><th>{{ t('平均次数', 'Mean', '平均回数') }}</th><th>{{ t('最迟次数', 'Guaranteed by', '最大回数') }}</th></tr></thead>
              <tbody><tr v-for="c in drops" :key="c.base">
                <td>{{ dropLabel(c) }}</td><td>{{ pct(c.base) }}</td><td>{{ c.firstBoost }}</td><td>{{ c.step * 100 }}</td>
                <td>{{ (c.expectedDefeats ?? c.expectedOpens)?.toFixed(2) }}</td><td>{{ c.guarantee }}</td>
              </tr></tbody>
            </table>
          </div>
          <details v-for="c in drops" :key="c.base" class="pc-details">
            <summary>{{ dropLabel(c) }} · {{ t('逐次概率', 'Chances by attempt', '各回の確率') }}</summary>
            <div class="pc-table-wrap mega-curve"><table class="pc-table">
              <thead><tr><th>{{ t('第几次', 'Attempt', '回数') }}</th><th>{{ t('本次', 'This attempt', '今回') }}</th><th>{{ t('累计', 'Cumulative', '累計') }}</th></tr></thead>
              <tbody><tr v-for="(row, i) in c.rows" :key="i"><td>{{ i + 1 }}</td><td>{{ pct(row.rate) }}</td><td>{{ cumulativePct(row.cumulative, i + 1, c.guarantee) }}</td></tr></tbody>
            </table></div>
          </details>

        </details>
        <details v-if="standardSpot?.pity" class="mega-fold">
          <summary>{{ t('带队拾取的判定间隔与逐次概率', 'Team pickup intervals and odds by check', '連れ歩きの抽選間隔と各回の確率') }}</summary>
          <div class="pc-section-title">
            <span>{{ t('定点拾取：每种石头单独保底，普通和异色共用计数', 'Team spots: one counter per stone, shared by both colors', '固定地点の天井は石ごと。通常色と色違いは共通') }}</span>
          </div>
          <p>{{ tf('从零开始，前 {after} 次有效判定的出现率为 {base}。第 {start} 次起，每次增加 {step} 个百分点。拾取点平均需要 {avg} 次有效判定，最迟第 {last} 次出现。', 'Starting from zero, each of the first {after} eligible checks has a {base} chance to spawn a pickup. From check {start}, the chance rises by {step} percentage points per check. A pickup takes {avg} eligible checks on average and is guaranteed by check {last}.', {
            after: standardSpot.pity.after, base: pct(standardSpot.rate), start: standardSpot.pity.after + 1,
            step: standardSpot.pity.step * 100, avg: standardSpot.pity.expectedChecks.toFixed(2), last: standardSpot.pity.guarantee
          }, '最初の{after}回は出現率{base}。{start}回目から毎回{step}ポイントずつ上昇します。平均{avg}回、遅くとも{last}回目の有効抽選で拾える場所が出現します。') }}</p>
          <ul class="mega-list">
            <li>{{ tf('通关卡洛斯联盟后，地点、队伍、时段和天气都符合要求才判定。首次无需等待。同一颗石的两次有效判定至少间隔 {gap} 场战斗，等得再久也只判定一次。', 'After the Kalos League, the location, party, time and weather must all match. The first check has no delay. Checks for the same stone must be at least {gap} battles apart. Extra battles do not bank more checks.', { gap: standardSpot.gap }, 'カロスリーグ制覇後、場所・パーティ・時間帯・天気がすべて合うと抽選。初回の待ち時間はありません。同じ石の次の抽選には最低{gap}戦が必要で、長く待っても抽選は1回です。') }}</li>
            <li>{{ t('未出现时只增加该石的计数。拾取点一出现就清零。该石待拾取或两色齐全时不再判定，不影响其他石头。拾取时不会额外判定。', 'A miss increments only that stone’s counter. It resets as soon as a pickup appears. A pending pickup or owning both colors blocks checks for that stone only. Collecting it gives no extra check.', '出現しなければその石のカウントだけが増え、出現時にリセット。未回収または両色所持の石は抽選されず、ほかの石に影響しません。拾う際の追加抽選はありません。') }}</li>
          </ul>
          <details v-if="standardSpot.pity.rows?.length" class="pc-details">
            <summary>{{ t('查看每次有效判定的出现率和累计概率', 'Pickup chance by eligible check and cumulative chance', '有効抽選ごとの出現率と累積確率を見る') }}</summary>
            <div class="pc-table-wrap mega-curve">
              <table class="pc-table">
                <thead><tr><th>{{ t('有效判定', 'Eligible check', '有効判定') }}</th><th>{{ t('本次', 'This check', '今回') }}</th><th>{{ t('累计', 'Cumulative', '累計') }}</th></tr></thead>
                <tbody><tr v-for="(row, i) in standardSpot.pity.rows" :key="i">
                  <td>{{ row.check ?? i + 1 }}</td><td>{{ pct(row.rate) }}</td><td>{{ cumulativePct(row.cumulative, row.check ?? i + 1, standardSpot.pity.guarantee) }}</td>
                </tr></tbody>
              </table>
            </div>
          </details>

        </details>
        <details v-if="standardRaid?.pity" class="mega-fold">
          <summary>{{ t('同色胜场、保底与逐次概率', 'Matching wins, guarantees and odds by attempt', '同色の勝利数・天井・各回の確率') }}</summary>
          <strong>{{ t('9 场天气团战：同一首领按颜色分别累计', 'Nine weather raids: separate counts per boss and color', '天候レイド9種はボスごと、色ごとに累計') }}</strong>
          <ul class="mega-list">
            <li>{{ t('持有普通石后，首领必为异色。两色齐全后不再掉石。使用中的石头也算持有。', 'Once you own the normal stone, the boss is always shiny. Owning both colors stops drops. Stones in use count as owned.', '通常色の石を持っているとボスは必ず色違い。両色そろうとドロップ終了。使用中の石も所持に含みます。') }}</li>
            <li>{{ t('只统计缺少该色石时击败同色首领的胜场。未掉石只累加该色，掉石只清零该色。挑战失败、另一颜色和等待时间不计入。', 'Only wins against a matching boss while missing that color count. A miss increments that color alone. A drop resets only that color. Losses, other colors and waiting do not count.', '未所持の色と同色のボスに勝った回数のみカウント。石が出なければその色に加算、出ればその色だけリセット。敗北、別の色、待ち時間は対象外です。') }}</li>
          </ul>
          <div class="mega-pity-grid">
            <div v-for="color in colors" :key="color">
              <strong>{{ color === 'normal' ? t('普通石', 'Normal stone', '通常色用の石') : t('异色石', 'Shiny stone', '色違い用の石') }}</strong>
              <p>{{ tf('前 {after} 胜掉落率为 {base}。第 {start} 胜起，每胜增加 {step} 个百分点。平均 {avg} 胜，最迟第 {last} 胜必掉。', 'Each of the first {after} matching wins has a {base} drop chance. From win {start}, it rises by {step} percentage point per win. Average: {avg} wins. Guaranteed by win {last}.', {
                after: standardRaid.pity[color].after, base: pct(standardRaid.dropRate), start: standardRaid.pity[color].after + 1,
                step: standardRaid.pity[color].step * 100, last: standardRaid.pity[color].guarantee,
                avg: standardRaid.pity[color].expectedWins.toFixed(2)
              }, '最初の{after}勝は{base}。{start}勝目から1勝ごとに{step}ポイント上昇。平均{avg}勝、遅くとも{last}勝目で必ず落ちます。') }}</p>
              <details class="pc-details">
                <summary>{{ t('查看逐胜累计概率', 'Cumulative chance by win', '勝利ごとの累積確率を見る') }}</summary>
                <div class="pc-table-wrap mega-curve">
                  <table class="pc-table">
                    <thead><tr><th>{{ t('同色胜场', 'Wins', '同じ色のボスへの勝利') }}</th><th>{{ t('本次', 'This win', '今回') }}</th><th>{{ t('累计', 'Cumulative', '累計') }}</th></tr></thead>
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
              :aria-label="t('搜索超级进化与超级石', 'Search Mega forms and stones', 'メガシンカとメガストーンを検索')"
              :placeholder="t('名称、编号、石名、地点、章节或谜面', 'Name, #, stone, place, chapter or hint', '名前・番号・石の名前・場所・チャプター・ヒント')" />
            <div class="colors" role="group" :aria-label="t('目标颜色', 'Target color', '狙う色')">
              <button type="button" :aria-pressed="color === undefined" @click="setColor()">{{ t('全部', 'All', 'すべて') }}</button>
              <button type="button" :aria-pressed="color === false" @click="setColor(false)">{{ t('普通', 'Normal', '通常色') }}</button>
              <button type="button" :aria-pressed="color === true" @click="setColor(true)">✦ {{ t('异色', 'Shiny', '色違い') }}</button>
            </div>
          </div>
          <div id="sec-stone-hints" class="finder-filters">
            <select v-model="stoneCategory" class="pc-input pc-select" :aria-label="t('获取方式', 'Acquisition method', '入手方法')">
              <option v-for="cat in STONE_CATS" :key="cat.key" :value="cat.key">
                {{ t(cat.zh, cat.en, guideJa(cat.zh)) }}{{ cat.key === 'open' && now !== null ? ' (' + openKeys.size + ')' : '' }}
              </option>
            </select>
            <button class="conditions-toggle" type="button" aria-controls="mega-conditions"
              :aria-expanded="conditionsOpen" @click="conditionsOpen = !conditionsOpen">
              {{ conditionsOpen ? t('收起条件', 'Hide filters', '条件を閉じる') : conditionSummary || t('章节、时段与天气', 'Chapter, time & weather', 'チャプター・時間帯・天気') }}
              <span aria-hidden="true">{{ conditionsOpen ? '−' : '+' }}</span>
            </button>
            <div id="mega-conditions" :class="{ expanded: conditionsOpen }">
              <select class="pc-input pc-select" :aria-label="t('同刷章节', 'Multi-stone chapters', '同時に狙えるチャプター')" :value="sharedChapter?.chapter ?? ''" @change="pickRoute">
                <option value="">{{ t('同刷章节', 'Shared routes', '同時に狙えるチャプター') }}</option>
                <option v-for="route in sharedRoutes" :key="route.chapter" :value="route.chapter">
                  Ch.{{ route.chapter }} · {{ tf('同刷 {n} 种', '{n} at once', { n: route.maxStones }, '同時に{n}種') }}
                </option>
              </select>
              <select v-model="farmPhase" class="pc-input pc-select" :aria-label="t('刷取时段', 'Time of day', '周回時間帯')">
                <option value="all">{{ t('全部时段', 'All times', '全時間帯') }}</option>
                <option value="day">{{ t('白天（含早晨）', 'Day & morning', '昼（朝を含む）') }}</option>
                <option value="night">{{ t('夜间', 'Night', '夜') }}</option>
              </select>
              <select v-model="farmWeather" class="pc-input pc-select" :aria-label="t('天气要求', 'Weather requirement', '天気の条件')">
                <option v-for="w in FARM_WEATHERS" :key="w.key" :value="w.key">{{ w.key === 'all' ? t('全部天气', 'All weather', 'すべての天気') : w.key === 'none' ? t('不限天气', 'No weather required', '天気不問') : t(w.zh, w.en, guideJa(w.zh)) }}</option>
              </select>
            </div>
          </div>
          <div class="finder-info">
            <span role="status">{{ isEn && lookupResults.length === 1 ? '1 form' : tf('共 {n} 种形态', '{n} forms', { n: lookupResults.length }, '全{n}形態') }}</span>
            <button v-if="hasFilters" type="button" @click="resetFilters(); lookupInput?.focus()">{{ t('重置筛选', 'Reset', '絞り込みを解除') }}</button>
            <button v-if="sharedChapter" type="button" @click="goTo('lookup', 'farm-route-' + sharedChapter.chapter)">
              {{ t('同刷条件与树果', 'Conditions & berries', '同時に狙える条件ときのみ') }} →
            </button>
            <button v-else-if="stoneCategory === 'chapter_raid' || stoneCategory === 'open'" type="button" @click="chapterWeatherFilter = 'all'; goTo('lookup', 'sec-chapter-raids')">
              {{ t('全部开战条件', 'All raid conditions', 'すべてのバトル条件') }} →
            </button>
            <span v-if="lookupResults.length && stoneCategory !== 'story'">{{ t('除剧情赠送外，需先通关卡洛斯联盟。', 'Clear the Kalos League first, except for story gifts.', 'ストーリーの報酬以外はカロスリーグ制覇が必要です。') }}</span>
          </div>
        </div>
        <div id="sec-stone-list" class="mega-sec card-grid">
          <MegaFormResult v-for="result in lookupResults" :key="result.form.id"
            v-bind="result" :shiny="color === true" :accent="typeStyle(result.form.types[0]).backgroundColor"
            :open-now="now === null || !result.stone ? null : openKeys.has(result.stone.key)"
            @chapter="viewChapterRaid(result.form.id)" @boss="viewSource(result.form.id)" @geode="goTo('lookup', 'sec-geode-shop')" />
          <div v-if="!lookupResults.length" class="pc-empty">
            {{ stoneCategory === 'open' && !openKeys.size
              ? t('本小时没有排期。雾莲果延长的场次请在游戏内确认。', 'No raids scheduled this hour. Check in-game for Rowap Berry extensions.', 'この時間は開催予定なし。レンブのみで延長したレイドはゲーム内で確認してください。')
              : t('没有符合条件的形态，请更换关键词或重置筛选。', 'No matching forms. Try a different search or reset the filters.', '条件に一致する形態がありません。検索語を変えるか条件をリセットしてください。') }}
          </div>
        </div>
      </section>
    </template>

    <template v-else-if="activeTab === 'raids'">
      <!-- 3.1 周二传说超级团体战 -->
      <section id="sec-legend-raids" class="pc-panel mega-sec">
        <div class="pc-section-title">
          <span>{{ t('周二能捕获哪些形态？', 'Which forms can you catch on Tuesdays?', '火曜日に捕まえられる形態は？') }}</span>
          <a class="pc-btn pc-btn-sm" :href="withBase(localePath('/guide/legendary-challenges?mode=mega-raid'))">
            {{ t('查看精英配队', 'View Raid Teams', 'エリート編成を見る') }} →
          </a>
        </div>

        <div class="mega-facts-strip">
          <span><strong>{{ t('开放时段：', 'Window: ', '開催時間：') }}</strong>{{ t('巴黎时间周二 00:00 至周三 00:00。北京时间冬季 07:00、夏季 06:00 开始。', 'Tuesday 00:00 to Wednesday 00:00 in Paris (UTC+1 in winter, UTC+2 in summer).', 'パリ時間の火曜0時から水曜0時まで。北京時間では冬は7時、夏は6時開始です。') }}</span>
          <span><strong>{{ t('前置要求：', 'Requirement: ', '解放条件：') }}</strong>{{ t('通关卡洛斯联盟 + 持有对应基础传说／幻兽', 'Clear Kalos League + own the base Legendary/Mythical', 'カロスリーグ制覇＋対応する伝説・幻のポケモンの基本形を所持') }}</span>
          <span>{{ t('开放期间可反复挑战。满 8 怒时首领释放专属招式。', 'Unlimited retries. The boss uses its signature move at 8 rage.', '挑戦回数に制限はありません。怒りが8たまるとボスが専用技を使います。') }}</span>
        </div>

        <p>
          <a :href="withBase(localePath('/#legend-raid-title'))">{{ t('查看首页活动日历', 'Check the home calendar', 'ホームの開催予定を見る') }} →</a>
          {{ t('以游戏内活动页为准。每次开放一组，组内首领全天可切换，顺序不代表日期。', 'Check the in-game event page for the confirmed group. Switch between its bosses all day. Groups are listed without dates.', '開催グループはゲーム内のイベントページで確認してください。同じ組のボスは当日中いつでも切り替えられます。表示順は開催順ではありません。') }}
        </p>
        <ul class="raid-posters">
          <li v-for="group in posterGroups" :key="group[0].foeId">
            <button v-for="boss in group" :key="boss.foeId" type="button" @click="goTo('raids', 'legend-' + boss.foeId)">
              {{ isJa ? pokeName(boss.foeId) : isEn ? boss.nameEn : boss.nameZh }}
            </button>
          </li>
        </ul>
        <p>{{ t('不用先打完一只。每种首领形态分别保存难度、队伍和奖励，跨周保留。捕获异色后，若还有可挑战的首领，保持冒险画面在前台即可重新选择首领。', 'Switch before finishing a boss. Each form keeps its difficulty, team and rewards across weeks. After a shiny catch, keep the adventure screen open to choose again if another eligible boss remains.', 'クリア前でも切り替え可能です。難易度・編成・報酬はボスの形態ごとに翌週以降も保存されます。色違いを捕まえた後、冒険画面を開いたままにしておくと、挑戦できるボスが残っていれば再び選べます。') }}</p>
        <p v-if="!separateCapture">{{ captureSummary }}</p>
        <div v-if="separateCapture" class="raid-flow">
          <div><b>{{ t('普通捕获战', 'Normal capture', '通常色の捕獲戦') }}</b><span>{{ t('每胜一场投一球', 'One throw per win', '勝利ごとに1球') }}</span></div>
          <div><b>{{ t('精英 I – V', 'Elite I – V', 'エリート I～V') }}</b><span>{{ t('捕获普通后开放 · 第 III 阶相框', 'After normal catch · frame at III', '通常色の捕獲で解放・IIIでフレーム') }}</span></div>
          <div><b>{{ t('异色捕获战', 'Shiny capture', '色違いの捕獲戦') }}</b><span>{{ t('首通精英 V 后 · 每胜一球', 'After Elite V · one throw per win', 'エリートV初クリア後・勝利ごとに1球') }}</span></div>
        </div>
        <p v-if="separateCapture" class="raid-catch">
          <strong>{{ t('每种首领形态的普通和异色分开计数。', 'Each boss form has separate normal and shiny counters.', 'ボスの形態ごとに通常色と色違いを別々にカウントします。') }}</strong>
          {{ t('前 250 球每球 1%。连续失败 250 球后，第 251 球为 1.1%，之后每球增加 0.1 个百分点，最迟第 1240 球捕获。跨周保留，只计周二捕获战实际投出的球。战败、未投球和精英通关都不计。', 'The first 250 throws each have a 1% chance. After 250 misses, throw 251 has a 1.1% chance. Each further throw adds 0.1 percentage points, reaching 100% on throw 1240. Counts carry across weeks. Only balls thrown in Tuesday capture battles count. Losses, skipped throws and Elite clears add nothing.', '最初の250球は1球につき1%。250球連続で失敗すると251球目は1.1%になり、以降は1球ごとに0.1ポイント上がって1240球目で100%になります。火曜の捕獲戦で実際に投げた球だけを翌週以降も累計します。敗北・未投球・エリートクリアは対象外です。') }}
        </p>
        <details class="pc-details">
          <summary>{{ t('各阶首通奖励与战斗规则', 'First-clear rewards and battle rules', '各段階の初回報酬とバトルルール') }}</summary>
          <p v-if="separateCapture">{{ t('普通形态有独立捕获战，使用精英 I 的战斗参数。投球失败须重打捕获战。获胜不发超级石，也不算精英 I 首通。', 'The separate capture battle for the normal form uses Elite I battle stats. Retry it after a failed throw. Winning gives no stone and does not clear Elite I.', '通常色にはエリートIと同じ戦闘設定の専用捕獲戦があります。捕獲失敗時は再戦が必要です。勝ってもメガストーンは手に入らず、エリートIの初クリアにも数えません。') }}</p>

          <p class="pc-meta">{{ separateCapture
                ? t('精英 I 至 V 的奖励仅限各阶首通。', 'Elite I through V grant rewards only on the first clear of each tier.', 'エリートI～Vの報酬は各段階の初クリア時のみです。')
                : t('投球失败只记战斗胜利。成功捕获才获得普通形态并解锁精英 II，不发超级石。II 至 V 阶仅首通发奖。', 'A failed throw counts only as a battle win. Catching the normal form unlocks Elite II. No Mega Stone is awarded. Tiers II to V give first-clear rewards only.', '捕獲失敗時は勝利だけが記録されます。捕まえると通常色を入手し、エリートIIが解放されます。メガストーンは手に入りません。II～Vの報酬は各段階の初回のみです。') }}</p>
          <p>
            {{ t('周二传说超级团体战的普通捕获和精英挑战都不启用首领光环。', 'Boss Aura is off for both normal captures and Elite battles in Tuesday Legendary Mega Raids.', '火曜の伝説メガレイドは通常捕獲戦・エリート戦のどちらにもボスのオーラはありません。') }}
            <a :href="withBase(localePath('/reference/boss-aura#elite'))">{{ t('查看超阶衰减规则', 'How excess ranks scale', 'ランク超過時の減衰を見る') }}</a>
          </p>
          <div class="mega-tier-strip">
            <div v-for="tr in LEGEND_TIERS" :key="tr.tier" class="mega-tier-pill">
              <span class="pc-badge" :class="`pc-badge-${tr.tone}`">{{ tr.tier }}</span>
              <span>{{ t(tr.zh, tr.en, guideJa(tr.zh)) }}<template v-if="tr.tier === 'I' && normalCapture && !separateCapture"> · {{ pct(normalCapture.rate) }}</template></span>
            </div>
          </div>

        </details>
        <div class="pc-table-wrap" style="margin-top: 12px;">
          <table class="pc-table legend-bosses">
            <caption class="pc-meta">{{ tf('首领参数与推荐 · 游戏 {version}', 'Boss stats and picks · game {version}', { version: megaGuide.gameVersion }, 'ボスの能力とおすすめ・ゲーム {version}') }}</caption>
            <thead>
              <tr>
                <th>{{ t('首领', 'Boss', 'ボス') }}</th>
                <th>{{ t('场地与天气', 'Zone & Weather', 'フィールドと天気') }}</th>
                <th>{{ t('满怒招式', 'Rage Move', '怒り最大時の技') }}</th>
                <th>{{ separateCapture ? t('至尊宝石 (I·II·IV→V)', 'Supreme Gems (I·II·IV→V)', '至高のジュエル（I・II・IV→V）') : t('至尊宝石 (II·IV→V)', 'Supreme Gems (II·IV→V)', '至高のジュエル（II・IV→V）') }}</th>
                <th>{{ t('I / V / ✦ 阶 HP', 'I / V / ✦ HP', 'I / V / ✦ のHP') }}</th>
                <th>{{ t('配队', 'Teams', '編成') }}</th>
              </tr>
            </thead>
            <tbody v-for="b in bosses" :key="b.foeId">
              <tr :id="`legend-${b.foeId}`">
                <td>
                  <PokemonSlot
                    :id="b.foeId"
                    :name="isJa ? pokeName(b.foeId) : isEn ? b.nameEn : b.nameZh"
                    :sub-text="tf('需持有 {base}', 'Needs {base}', { base: isJa ? pokeName(b.baseId) : isEn ? b.baseNameEn : b.baseNameZh }, '{base}の所持が必要')"
                    variant="inline"
                  />
                  <button class="jump" type="button" @click="viewForm(b.foeId)">{{ t('看形态变化', 'Compare form', '形態変化を見る') }}</button>
                </td>
                <td :data-label="t('场地与天气', 'Zone & Weather', 'フィールドと天気')">
                  <div>{{ isJa ? guideJa(b.zoneZh) : isEn ? b.zoneEn : b.zoneZh }}</div>
                  <div class="pc-meta">{{ isJa ? guideJa(b.weatherZh) : isEn ? b.weatherEn : b.weatherZh }}</div>
                  <div v-for="(factor, kind) in b.weatherDamage" :key="kind" class="pc-meta">{{ typeName(String(kind)) }} ×{{ factor }}</div>
                </td>
                <td class="mega-nowrap" :data-label="t('满怒招式', 'Rage Move', '怒り最大時の技')">{{ isJa ? guideJa(b.burstZh) : isEn ? b.burstEn : b.burstZh }}</td>
                <td class="mega-nowrap" :data-label="separateCapture ? t('至尊宝石 (I·II·IV→V)', 'Supreme Gems (I·II·IV→V)', '至高のジュエル（I・II・IV→V）') : t('至尊宝石 (II·IV→V)', 'Supreme Gems (II·IV→V)', '至高のジュエル（II・IV→V）')">
                  <span class="pc-type-pill" :data-type="b.gemMain" :style="typeStyle(b.gemMain)">{{ typeName(b.gemMain) }}</span>
                  <span class="mega-arrow">→</span>
                  <span class="pc-type-pill" :data-type="b.gemSub" :style="typeStyle(b.gemSub)">{{ typeName(b.gemSub) }}</span>
                </td>
                <td class="pc-num" :data-label="t('I / V / ✦ 阶 HP', 'I / V / ✦ HP', 'I / V / ✦ のHP')">
                  {{ fmtNum(b.hps[1]) }} / {{ fmtNum(b.hps[5]) }} / <strong>{{ fmtNum(b.hps.chroma) }}</strong>
                </td>
                <td class="mega-nowrap">
                  <a
                    class="mega-link"
                    :href="withBase(localePath(`/guide/legendary-challenges?mode=mega-raid&boss=${b.foeId}`))"
                  >
                    {{ t('查看配队', 'Teams', '編成を見る') }} →
                  </a>
                  <button v-if="official" type="button" class="jump" :aria-expanded="activeTips === b.foeId"
                    :aria-controls="'tips-' + b.foeId" @click="activeTips = activeTips === b.foeId ? null : b.foeId">
                    {{ activeTips === b.foeId ? t('收起推荐', 'Hide picks', 'おすすめを閉じる') : t('官方推荐', 'Official picks', '公式のおすすめ') }}
                  </button>
                </td>
              </tr>
              <tr v-if="official" v-show="activeTips === b.foeId" :id="'tips-' + b.foeId" class="tip-row">
                <td colspan="6">
                  <strong>{{ isJa ? pokeName(b.foeId) : isEn ? b.nameEn : b.nameZh }} · {{ t('官方推荐宝可梦', 'Official Pokémon suggestions', '公式おすすめポケモン') }}</strong>
                  <p class="pc-meta">{{ tf('按游戏顺序列出通关精英时常用的 {n} 只，供选角参考。每队最多 1 只传说或幻兽，不能带与首领同种的宝可梦。', 'These {n} common Elite picks appear in game order. Build a team with at most one Legendary or Mythical and exclude the boss’s base species.', { n: official.perBoss }, 'エリート攻略でよく使われる{n}匹をゲーム内の順に掲載。編成の参考にしてください。伝説・幻は合計1匹まで。ボスと同種のポケモンは参加できません。') }}</p>
                  <div class="mega-official-list">
                    <PokemonSlot v-for="mon in b.officialTips" :key="mon.id" :id="mon.id" :name="isJa ? pokeName(mon.id) : isEn ? mon.nameEn : mon.nameZh" variant="inline" />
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
          <h2><span>01</span>{{ t('什么时候能进化？', 'When can I Mega Evolve?', 'いつ進化できる？') }}</h2>
          <dl>
            <div>
              <dt>{{ t('抵达卡洛斯', 'Reach Kalos', 'カロスに到着') }}</dt>
              <dd>{{ t('通关合众后前往卡洛斯，在「收藏 › 超级石」使用同色石。联盟前只能给卡洛斯侧的宝可梦进化。', 'After Unova, travel to Kalos. Use a stone of the same color in Collection › Mega Stones. Only Kalos-side Pokémon qualify before the League.', 'イッシュ制覇後にカロスへ進み、「コレクション › メガストーン」で同色の石を使います。リーグ制覇前はカロス側のポケモンだけ進化できます。') }}</dd>
            </div>
            <div>
              <dt>{{ t('通关卡洛斯联盟', 'Clear the Kalos League', 'カロスリーグ制覇') }}</dt>
              <dd>{{ t('解除地区限制，开放剧情外的超级石来源和周二传说团体战。', 'Pokémon from other regions now qualify. Non-story stones and Tuesday raids unlock.', '地方制限が解除され、ストーリー以外でもメガストーンを入手可能に。火曜の伝説レイドも解放されます。') }}</dd>
            </div>
          </dl>
          <p class="check">{{ t('有石头却不能进化？', 'Still blocked?', '石があるのに進化できない？') }}
            {{ t('确认同色石可用，且没有同形态同色个体。宝可梦在培育屋、远征、交易或寄售中也无法进化。', 'Check that the stone is free and you don’t already own this form and color. Take the Pokémon out of Day Care, expeditions, trades or market listings.', '同色の石が使えるか、同じ形態・色の個体がすでにいないか確認してください。育て屋・遠征・交換・出品中も進化できません。') }}
          </p>
          <details>
            <summary>{{ t('剧情送哪 4 颗普通石？', 'Which four normal stones are in the story?', 'ストーリーでもらえる通常色の石4個は？') }}</summary>
            <p>{{ t('Ch.86 选一只关都御三家，选小火龙时再选 X 或 Y。其余三颗来自 Ch.87 超级大嘴娃、Ch.90 可尔妮和 Ch.96 超级班基拉斯。', 'Choose one Kanto starter in Ch.86 and pick X or Y for Charmander. Beat Mega Mawile in Ch.87, Korrina in Ch.90 and Mega Tyranitar in Ch.96.', 'Ch.86でカントーの最初の3匹から1匹選択。ヒトカゲの場合はXかYも選びます。残りはCh.87のメガクチート、Ch.90のコルニ、Ch.96のメガバンギラスで入手します。') }}</p>
            <p>{{ t('42 种石各有普通和异色两格，剧情占 4 格，联盟后开放其余 80 格。每色限一颗，使用中也算持有。', 'Each of the 42 stones has a normal and shiny slot. The story fills four and the League unlocks the other 80. Stones in use count toward the one-per-color limit.', '42種の石に通常色と色違いの2枠ずつ。ストーリーで4枠、リーグ制覇後に残り80枠が解放されます。各色1個までで、使用中も所持に含みます。') }}</p>
          </details>
        </section>

        <section id="sec-lifecycle" class="rule mega-sec">
          <h2><span>02</span>{{ t('进化后会发生什么？', 'What changes after evolution?', '進化するとどうなる？') }}</h2>
          <p><b>{{ t('保留培养进度', 'Training carries over', '育成状況を引き継ぐ') }}</b> · {{ t('任意等阶都能进化。等级、经验、等阶、口味、禁招、异色、出身和图鉴登记保留，生命值按比例换算。', 'Evolve at any rank. Level, XP, rank, taste, banned moves, shiny status, origin and Dex records carry over. HP scales proportionally.', 'どのランクでも進化できます。レベル・経験値・ランク・好み・封印技・色違い・出身・図鑑登録を引き継ぎ、HPは割合を維持します。') }}</p>
          <p><b>{{ t('家族容量', 'Family space', '進化系統の所持枠') }}</b> · {{ t('抵达卡洛斯后，每种可用的非传说超级形态增加 1 个家族位，能同时保留本体和超级形态。喷火龙 X、Y 共增加 2 个。', 'In Kalos, each available non-legendary Mega adds one family slot. You can keep the base and Mega together. Charizard X and Y add two slots in total.', 'カロス到着後、伝説以外のメガシンカ可能な形態1種につき所持枠が1つ増え、通常形態とメガシンカを同時に所持できます。リザードンはX・Yで計2枠増えます。') }}</p>
          <p>{{ t('周二直接捕获的 8 种形态不消耗超级石，也不增加家族位。', 'The eight Tuesday catches use no stone and add no family slots.', '火曜日に直接捕まえる8形態はメガストーンを使わず、所持枠も増えません。') }}</p>
          <aside class="release-note">
            <strong>{{ t('放生不可撤销', 'Release is permanent', '逃がすと元に戻せない') }}</strong>
            {{ t('放生非传说 Mega 会失去该个体及其培养成果，拿不回基础个体。只返还它正在使用的同色超级石。', 'Releasing a non-legendary Mega deletes it and its training. You get back only its matching stone in use. The base Pokémon is lost.', '伝説以外のメガシンカポケモンを逃がすと、個体と育成内容を失い、進化前の個体も戻りません。使用中の同色のメガストーンだけが戻ります。') }}
          </aside>
        </section>

        <section id="sec-modes" class="rule mega-sec">
          <h2><span>03</span>{{ t('队伍能带几只 Mega？', 'How many Megas can I bring?', 'メガシンカは何匹まで編成できる？') }}</h2>
          <p class="highlight">{{ t('通常每队 1 只。', 'Usually one per team.', '原則1パーティに1匹です。') }} {{ t('从石盒进化时，系统会自动移出队内冲突的 Mega。', 'Evolving through the stone case removes conflicting Megas from your team.', 'メガストーンのケースから進化すると、同時に編成できないメガシンカポケモンは自動でパーティから外れます。') }}</p>
          <dl class="exceptions">
            <div><dt>{{ t('对战塔', 'Battle Tower', 'バトルタワー') }}</dt><dd>{{ t('可同时上场多只，普通与异色同形态只留一只。', 'Multiple Megas allowed. Only one per form across colors.', '複数参加可能。同じ形態の通常色と色違いはどちらか1匹だけです。') }}</dd></div>
            <div><dt>{{ t('地下远征', 'Underground', '地下遠征') }}</dt><dd>{{ t('每队各 1 只，多队可带不同 Mega。', 'One per party. Separate parties can bring different Megas.', '各隊1匹まで。別の隊では別のメガシンカを使えます。') }}</dd></div>
            <div><dt>{{ t('世界首领破盾', 'World Boss shields', 'ワールドボスのシールド破壊') }}</dt><dd>{{ t('每波 1 只，每天最多 3 只，不可重复上场。', 'One per wave, up to three different Megas per day.', '各ウェーブ1匹、1日3匹まで。同じ個体の再出場はできません。') }}</dd></div>
            <div><dt>{{ t('精英与周二团战', 'Elite & Tuesday raids', 'エリート・火曜レイド') }}</dt><dd>{{ t('传说或原始形态还会占用传说席位。', 'Legendary and Primal Megas also use the Legendary slot.', '伝説・ゲンシカイキの形態は伝説枠も使います。') }}</dd></div>
            <div><dt>{{ t('每日异色团战', 'Daily shiny raids', '日替わり色違いレイド') }}</dt><dd>{{ t('自有与借用共用 1 个 Mega 名额，整队最多 1 只传说或幻之宝可梦。', 'Your Pokémon and borrowed allies share 1 Mega slot. The team can include at most 1 Legendary or Mythical.', '自分のポケモンと借りたポケモンを合わせてメガシンカは1匹まで。伝説・幻も合計1匹までです。') }}</dd></div>
          </dl>
          <button class="jump" type="button" @click="goTo('rules', 'sec-mode-list')">{{ tf('查看全部 {n} 种玩法限制', 'All {n} mode restrictions', { n: MODE_RULES.length }, '全{n}モードの制限を見る') }} →</button>
        </section>

        <section id="sec-rank-table" class="rule mega-sec">
          <h2><span>04</span>{{ t('如何升阶？', 'How do I rank up?', 'ランクを上げるには？') }}</h2>
          <p class="highlight">{{ t('达到 Lv.100 后升阶，每次重置至 Lv.5。升满 R5 共需 15 枚宝石。', 'Rank up at Lv.100. Each rank resets the level to 5. Reaching R5 costs 15 gems in total.', 'Lv.100で昇格すると毎回Lv.5に戻ります。R5までに必要なジュエルは計15個です。') }}</p>
          <table class="pc-table rank-table">
            <thead>
              <tr>
                <th>{{ t('阶位', 'Rank', 'ランク') }}</th>
                <th>{{ t('本阶', 'Gems', '今回') }}</th>
                <th>{{ t('累计', 'Total', '累計') }}</th>
                <th>{{ t('全属性', 'Stats', '全能力') }}</th>
                <th>{{ t('经验', 'XP', '経験値') }}</th>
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
          <p>{{ t('按当前形态的属性用宝石，双属性可混用。非传说形态用罕见或稀有宝石，8 种传说或原始形态用至尊宝石。', 'Match the current form’s types. Dual types can mix gems. Non-legendary Megas use Uncommon or Rare Gems. The eight Legendary and Primal forms use Supreme Gems.', '現在の形態と同じタイプのジュエルを使用。複合タイプなら混ぜて使えます。伝説以外は「ややめずらしい」か「めずらしい」のジュエル、伝説・ゲンシカイキの8形態は至高のジュエルが必要です。') }}</p>
          <p>{{ t('至尊宝石来自', 'Find Supreme Gems in ', '至高のジュエルの入手先は') }}<button type="button" @click="goTo('rules', 'sec-geode-shop')">{{ t('地下 150 层起的至尊晶洞', 'Supreme Geodes from floor 150', '地下150階以降の至高のジオード') }}</button>{{ t('和', ' and ', 'と') }}<button type="button" @click="goTo('raids', 'sec-legend-raids')">{{ t('周二团体战首通奖励', 'Tuesday raid first clears', '火曜レイドの初回報酬') }}</button>{{ t('。', '.', '。') }}</p>
          <details id="sec-gem-sources" class="mega-sec">
            <summary>{{ t('宝石属性、合成与升阶限制', 'Gem types, fusion and rank scaling', 'ジュエルのタイプ・合成・昇格制限') }}</summary>
            <p>{{ t('16 种形态用罕见宝石，26 种用稀有宝石。双属性优先用库存多的宝石。普通和罕见宝石可 3 合 1，最高合成稀有宝石。至尊宝石不能合成。', '16 forms use Uncommon Gems and 26 use Rare Gems. Dual types spend the more abundant type first. Fuse three matching gems into one up to Rare. Supreme Gems cannot be fused.', '16形態は「ややめずらしい」、26形態は「めずらしい」のジュエルを使用。複合タイプなら所持数が多い方を優先。「ふつう」と「ややめずらしい」は3個で1個に合成でき、上限は「めずらしい」です。至高は合成できません。') }}</p>
            <p>{{ t('精英神兽、精英联盟及周二团战中，超出当前挑战阶位的 Rank 按 1/10 折算。', 'In Elite Legendary, Elite League and Tuesday raids, ranks above the current tier count at one tenth of their usual value.', '伝説エリート・エリートリーグ・火曜レイドでは、挑戦段階を超えたランク分の効果が1/10になります。') }}</p>
            <p>{{ separateCapture ? t('周二首通精英 I、II、IV 各得一枚主属性至尊宝石，V 得一枚副属性宝石。', 'Tuesday first clears give a primary-type Supreme Gem at Elite I, II and IV and a secondary-type gem at V.', '火曜日のエリート初クリアでI・II・IVは第1タイプ、Vは第2タイプの至高のジュエルを各1個獲得。') : t('周二首通精英 II、IV 各得一枚主属性至尊宝石，V 得一枚副属性宝石。', 'Tuesday first clears give a primary-type Supreme Gem at Elite II and IV and a secondary-type gem at V.', '火曜日のエリート初クリアでII・IVは第1タイプ、Vは第2タイプの至高のジュエルを各1個獲得。') }}</p>
            <div class="mega-supreme-types">
              <span class="pc-meta">{{ t('9 种至尊属性：', '9 Supreme Types: ', '至高の9タイプ：') }}</span>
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
      <nav class="extensions" :aria-label="t('扩展资料', 'More resources', '関連情報')">
        <button v-for="link in extensions" :key="link.id" type="button" @click="goTo('rules', link.id)">{{ t(link.zh, link.en, guideJa(link.zh)) }} <span aria-hidden="true">→</span></button>
      </nav>
    </template>
  </div>
</template>

<style scoped>
.raid-posters { display: flex; flex-wrap: wrap; gap: 8px; padding: 0; list-style: none; }
.raid-posters li { display: flex; flex-wrap: wrap; gap: 0 12px; padding-inline: 10px; border-radius: 8px; background: var(--tint); }
.raid-posters button { color: var(--accent); min-height: 42px; font-size: var(--pc-fs-sm); font-weight: 600; }
.raid-posters button:hover { text-decoration: underline; }
.raid-catch strong { color: var(--accent); }
.legend-bosses caption { grid-column: 1 / -1; text-align: start; }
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
