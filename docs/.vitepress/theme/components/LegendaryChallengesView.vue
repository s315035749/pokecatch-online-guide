<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vitepress';
import challengesData from '../../data/legend-challenges.json';
import leagueChallengesData from '../../data/league-challenges.json';
import megaRaidData from '../../data/mega-raid-challenges.json';
import chapterMegaRaidData from '../../data/chapter-mega-raids.json';
import metaData from '../../data/meta.json';
import pokedexFull from '../../data/pokedex-full.json';
import { challengeRegion, DEX_REGIONS, type ChallengeRegionKey, type TeamIconSizeKey } from '../utils/pageContext';
import TeamAvatarStrip from './TeamAvatarStrip.vue';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';

const { isEn, t, tf, pokeName, regionName, typeName } = useLocale();
const { trCostText: trCostStr, trMove, trTerm } = useDomainI18n();
const router = useRouter();

const dexNumById = new Map(pokedexFull.list.map(({ id, num }) => [id, num]));

const WEATHER_LABEL: Record<string, { zh: string; en: string }> = {
  clear: { zh: '晴朗', en: 'Clear' },
  sun: { zh: '大晴天', en: 'Sunny' },
  rain: { zh: '下雨', en: 'Rain' },
  storm: { zh: '雷暴', en: 'Storm' },
  snow: { zh: '下雪', en: 'Snow' },
  blizzard: { zh: '暴风雪', en: 'Blizzard' },
  sand: { zh: '沙暴', en: 'Sandstorm' },
  fog: { zh: '浓雾', en: 'Fog' },
  breeze: { zh: '微风', en: 'Breeze' },
  gale: { zh: '强风', en: 'Gale' },
  ash: { zh: '火山灰', en: 'Volcanic Ash' }
};

type EliteDiffKey = '1' | '2' | '3' | '4' | '5';
type DiffKey = '0' | EliteDiffKey;
type ChapterDiffKey = 'normal' | 'shiny';
type ChallengeMode = 'boss' | 'league' | 'mega-raid' | 'chapter-mega-raid';
type SortMode = 'default' | 'cost' | 'winRate';
type MemberConstraint = 'noShiny' | 'noTaste' | 'missing';

const DIFF_META: { key: DiffKey; zh: string; en: string }[] = [
  { key: '0', zh: '普通', en: 'Normal' },
  { key: '1', zh: '精英 I', en: 'Elite I' },
  { key: '2', zh: '精英 II', en: 'Elite II' },
  { key: '3', zh: '精英 III', en: 'Elite III' },
  { key: '4', zh: '精英 IV', en: 'Elite IV' },
  { key: '5', zh: '精英 V', en: 'Elite V' }
];

const ICON_SIZES: { key: TeamIconSizeKey; zh: string; en: string }[] = [
  { key: 'sm', zh: '小', en: 'Small' },
  { key: 'md', zh: '中', en: 'Medium' },
  { key: 'lg', zh: '大', en: 'Large' }
];

const SORT_OPTIONS: { key: SortMode; zh: string; en: string }[] = [
  { key: 'default', zh: '推荐', en: 'Best' },
  { key: 'cost', zh: '最省', en: 'Cost' },
  { key: 'winRate', zh: '最稳', en: 'Win%' }
];

function trNoEliteReason(r?: string | null): string {
  if (r?.includes('代欧奇希斯')) {
    return t('精英配队列在代欧奇希斯普通形态（#386）下。', 'Elite builds are listed under Normal Forme Deoxys (#386).');
  }
  if (isEn.value && r?.includes('卡带形态')) return 'Drive formes have no separate Elite mode (clear base Genesect Elite first)';
  return r || '';
}

interface MonBuild {
  s: number;
  sd?: number;
  spct?: number;
  sreg?: string;
  t: number;
  k?: number;
  pct?: number;
  r: number;
  lbl: string;
}

interface ChallengeTeam {
  rank: number;
  ids: number[];
  namesZh: string[];
  tierIdx?: number;
  tierKey: string;
  tierLabel: string;
  costScore?: number;
  costSummary?: string;
  shinyDexReqs?: Record<string, number>;
  monBuilds?: MonBuild[];
  winRate: number;
  oldWinRate?: number;
  avgKo: number;
  avgTurns: number;
  bossHp?: number;
  isZeroLegend?: boolean;
  legendCount?: number;
}

interface SquadVariant {
  variantIdx: number;
  tierIdx?: number;
  tierKey: string;
  tierLabel: string;
  winRate: number;
  avgKo: number;
  avgTurns: number;
  bossHp?: number;
  costScore: number;
  costSummary: string;
  shinyDexReqs?: Record<string, number>;
  isZeroShiny: boolean;
  isZeroTaste?: boolean;
  isZeroRank?: boolean;
  monBuilds: MonBuild[];
}

interface ChallengeSquad {
  rank: number;
  compKey: string;
  ids: number[];
  namesZh: string[];
  isZeroLegend: boolean;
  legendCount?: number;
  hasZeroShiny: boolean;
  hasZeroTaste?: boolean;
  hasZeroRank?: boolean;
  maxWinRate: number;
  minCostScore: number;
  minCostSummary: string;
  minNoShinyCostScore?: number;
  variants: SquadVariant[];
}

interface DiffBucket {
  elite?: number;
  minTierKey: string;
  minTierLabel: string;
  minCostSummary?: string;
  minCostScore?: number;
  bossHp?: number;
  top10: ChallengeTeam[];
  squads?: ChallengeSquad[];
}

interface BossChallenge {
  key: string;
  foeId: number;
  nameZh: string;
  kind: string;
  region: string;
  regionZh: string;
  weather: string;
  when: string | null;
  hasElite: boolean;
  noEliteReason: string | null;
  normal: DiffBucket;
  elites: Record<string, DiffBucket> | null;
}

interface LeagueChallenge {
  region: ChallengeRegionKey;
  regionZh: string;
  regionEn: string;
  battleCount: number;
  members: { leader: string; sprite: string; type: string; champion: boolean }[];
  elites: Partial<Record<EliteDiffKey, DiffBucket>>;
}

interface MegaRaidChallenge {
  rotationOrder: number;
  foeId: number;
  baseId: number;
  nameZh: string;
  nameEn: string;
  baseNameZh: string;
  baseNameEn: string;
  zoneZh: string;
  zoneEn: string;
  weather: string;
  burstZh: string;
  elites: Partial<Record<EliteDiffKey, DiffBucket>>;
}

interface ChapterMegaRaidChallenge {
  foeId: number;
  baseId: number;
  nameZh: string;
  nameEn: string;
  baseNameZh: string;
  baseNameEn: string;
  stoneZh: string;
  stoneEn: string;
  regionZh: string;
  regionEn: string;
  chapterNum: number;
  zoneZh: string;
  zoneEn: string;
  weather: string | null;
  trainerZh: string | null;
  trainerEn: string | null;
  shinyOnly: boolean;
  dropRate: number;
  shinyEncounterRate: number;
  encounters: { normal?: DiffBucket; shiny: DiffBucket };
}

const bosses = (challengesData as unknown as { bosses: BossChallenge[] }).bosses || [];
const universal = (challengesData as unknown as { universal?: Record<string, any[]> }).universal || {};
const leagues = (leagueChallengesData as { leagues: LeagueChallenge[] }).leagues;
const megaRaids = [...(megaRaidData as { bosses: MegaRaidChallenge[] }).bosses]
  .sort((a, b) => a.rotationOrder - b.rotationOrder);
const chapterMegaRaids = (chapterMegaRaidData as { bosses: ChapterMegaRaidChallenge[] }).bosses;
const LEGENDARY_MEGA_IDS = new Set(megaRaids.map((b) => b.foeId));
// 主线赠送（Ch.86 关都御三家 4 只 + Ch.87 大嘴娃 + Ch.90 路卡利欧 + Ch.96 班基拉斯）
// + 里程碑必给（R5 自动送：沙奈朵/暴飞龙/烈咬陆鲨；战斗塔 165F：巨金怪；饲育屋孵蛋：袋兽/差不多娃娃）
const GUARANTEED_MEGA_IDS = new Set([
  70031, 70061, 70062, 70091, 72481, 73031, 74481,
  71151, 72821, 73731, 73761, 74451, 75311
]);
const FARMED_NON_LEGEND_MEGA_IDS = new Set(
  (pokedexFull.list as { id: number; cat?: string }[])
    .filter((p) => p.cat === 'mega' && !LEGENDARY_MEGA_IDS.has(p.id) && !GUARANTEED_MEGA_IDS.has(p.id))
    .map((p) => p.id)
);
const typeColors: Record<string, { color: string }> = metaData.types;

const regionFilter = challengeRegion;
const mode = ref<ChallengeMode>('boss');
const selectedLeagueRegion = ref<ChallengeRegionKey>('kanto');
const searchQuery = ref('');
const selectedFoeId = ref<number>(bosses[0]?.foeId ?? 150);
const selectedMegaRaidId = ref(megaRaids[0].foeId);
const selectedChapterMegaRaidId = ref(chapterMegaRaids[0].foeId);
const bossDiff = ref<DiffKey>('1');
const leagueDiff = ref<EliteDiffKey>('1');
const megaRaidDiff = ref<EliteDiffKey>('1');
const chapterMegaRaidDiff = ref<ChapterDiffKey>('normal');
const isBoss = computed(() => mode.value === 'boss');
const isLeague = computed(() => mode.value === 'league');
const isMegaRaid = computed(() => mode.value === 'mega-raid');
const isChapterMegaRaid = computed(() => mode.value === 'chapter-mega-raid');
const currentChapterMegaRaid = computed(() => isChapterMegaRaid.value
  ? chapterMegaRaids.find((raid) => raid.foeId === selectedChapterMegaRaidId.value) ?? chapterMegaRaids[0]
  : null
);
function chapterEncounter(raid: ChapterMegaRaidChallenge): ChapterDiffKey {
  return raid.shinyOnly ? 'shiny' : chapterMegaRaidDiff.value;
}

const selectedDiff = computed(() => {
  if (currentChapterMegaRaid.value) return chapterEncounter(currentChapterMegaRaid.value);
  if (isMegaRaid.value) return megaRaidDiff.value;
  return isLeague.value ? leagueDiff.value : bossDiff.value;
});
const iconSize = ref<TeamIconSizeKey>('md');
const sortMode = ref<SortMode>('default');
const filtersOpen = ref(false);
const onlyZeroLegend = ref(false);
const onlyNoLegendMega = ref(false);
const onlyNoRegularMega = ref(false);
const onlyZeroShiny = ref(false);
const onlyZeroTaste = ref(false);
const onlyZeroRank = ref(false);
const onlySteady80 = ref(false);
const showAllMembers = ref(false);
const memberFilterBar = ref<HTMLElement | null>(null);
const bossListEl = ref<HTMLElement | null>(null);
const activeMemberId = ref<number | null>(null);
const copiedKey = ref('');

type MemberConstraints = Partial<Record<MemberConstraint, boolean>>;
const memberConstraints = reactive<Partial<Record<number, MemberConstraints>>>({});
// 每张阵容卡片手动选中的变体序号（key 为 squad.compKey）
const selectedVariantIdx = reactive<Record<string, number>>({});
let restoreRouteHook: (() => void) | undefined;

function selectChallengeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('boss');
  const requestedMode = params.get('mode');
  const region = DEX_REGIONS.find((key) => key === params.get('region'));
  const diff = DIFF_META.find((d) => d.key === params.get('diff'))?.key;
  const target = bosses.find((boss) => boss.foeId === Number(raw));
  const raid = megaRaids.find((boss) => boss.foeId === Number(raw));
  if (requestedMode === 'chapter-mega-raid') {
    mode.value = 'chapter-mega-raid';
    const chapterRaid = chapterMegaRaids.find((boss) => boss.foeId === Number(raw)) ?? chapterMegaRaids[0];
    selectedChapterMegaRaidId.value = chapterRaid.foeId;
    chapterMegaRaidDiff.value = params.get('diff') === 'shiny' ? 'shiny' : 'normal';
    return;
  }
  if (requestedMode === 'mega-raid' || (requestedMode === null && raid && !target)) {
    mode.value = 'mega-raid';
    selectedMegaRaidId.value = (raid ?? megaRaids[0]).foeId;
    megaRaidDiff.value = diff && diff !== '0' ? diff : '1';
    return;
  }
  mode.value = raw === null && requestedMode === 'league' ? 'league' : 'boss';
  if (isLeague.value) {
    if (region && region !== 'all') {
      regionFilter.value = 'all';
      selectedLeagueRegion.value = region;
    }
    leagueDiff.value = diff && diff !== '0' ? diff : '1';
    return;
  }
  if (raw === null) {
    if (region) {
      regionFilter.value = region;
      searchQuery.value = '';
    }
    if (diff) bossDiff.value = diff;
    return;
  }
  if (!target) return;
  regionFilter.value = 'all';
  searchQuery.value = '';
  selectedFoeId.value = target.foeId;
  if (!target.hasElite) {
    bossDiff.value = '0';
  } else if (diff) {
    bossDiff.value = diff;
  }
}

function selectDifficulty(diff: DiffKey | ChapterDiffKey) {
  if (diff === 'normal' || diff === 'shiny') chapterMegaRaidDiff.value = diff;
  else if (isBoss.value) bossDiff.value = diff;
  else if (diff !== '0') {
    if (isMegaRaid.value) megaRaidDiff.value = diff;
    else leagueDiff.value = diff;
  }
}

function selectMode(nextMode: ChallengeMode) {
  if (nextMode === mode.value) return;
  const previousMode = mode.value;
  mode.value = nextMode;
  if (nextMode === 'boss') {
    const url = new URL(window.location.href);
    for (const key of ['mode', 'region', 'diff']) url.searchParams.delete(key);
    if (previousMode === 'mega-raid' || previousMode === 'chapter-mega-raid') url.searchParams.delete('boss');
    window.history.replaceState(window.history.state, '', url);
  }
}

// 只滚动神兽列表容器，让当前神兽进入可视区，不带动整页滚动
function revealActiveBoss() {
  const list = bossListEl.value;
  const item = list?.querySelector<HTMLElement>('.lc-boss.active');
  if (!list || !item) return;
  const box = list.getBoundingClientRect();
  const rect = item.getBoundingClientRect();
  if (rect.top < box.top) list.scrollTop += rect.top - box.top - 8;
  else if (rect.bottom > box.bottom) list.scrollTop += rect.bottom - box.bottom + 8;
  if (rect.left < box.left) list.scrollLeft += rect.left - box.left - 8;
  else if (rect.right > box.right) list.scrollLeft += rect.right - box.right + 8;
}

onMounted(() => {
  selectChallengeFromUrl();
  // VitePress reuses the page instance when only its query string changes.
  const pagePath = router.route.data.relativePath;
  const previous = router.onAfterRouteChange;
  const previousHandler = previous ?? router.onAfterRouteChanged;
  const onRouteChange = async (href: string) => {
    await previousHandler?.(href);
    if (router.route.data.relativePath === pagePath) selectChallengeFromUrl();
  };
  router.onAfterRouteChange = onRouteChange;
  restoreRouteHook = () => {
    if (router.onAfterRouteChange === onRouteChange) router.onAfterRouteChange = previous;
  };
  document.addEventListener('click', closeMemberOptionsOutside);
  nextTick(revealActiveBoss);
});

onUnmounted(() => {
  restoreRouteHook?.();
  document.removeEventListener('click', closeMemberOptionsOutside);
});

const filteredBosses = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return bosses.filter((b) => {
    if (regionFilter.value !== 'all' && b.region !== regionFilter.value) return false;
    if (q) {
      const hitName =
        b.nameZh.toLowerCase().includes(q) ||
        pokeName(b.foeId, b.nameZh).toLowerCase().includes(q) ||
        String(b.foeId).includes(q);
      const hitReg = b.regionZh.toLowerCase().includes(q) || regionName(b.region).toLowerCase().includes(q);
      const hitTeam =
        b.normal.top10.some((tm) => tm.ids.some((id, idx) => (tm.namesZh[idx] || '').toLowerCase().includes(q) || pokeName(id).toLowerCase().includes(q))) ||
        Object.values(b.elites || {}).some(
          (eb) =>
            eb.top10.some((tm) => tm.ids.some((id, idx) => (tm.namesZh[idx] || '').toLowerCase().includes(q) || pokeName(id).toLowerCase().includes(q))) ||
            (eb.squads || []).some((sq) => sq.ids.some((id, idx) => (sq.namesZh[idx] || '').toLowerCase().includes(q) || pokeName(id).toLowerCase().includes(q)))
        );
      if (!hitName && !hitReg && !hitTeam) return false;
    }
    return true;
  });
});

// 左栏按地区分组（保持数据原有顺序）
const groupedBosses = computed(() => {
  const groups = new Map<string, BossChallenge[]>();
  for (const b of filteredBosses.value) {
    const list = groups.get(b.region);
    if (list) list.push(b);
    else groups.set(b.region, [b]);
  }
  return [...groups.entries()].map(([region, list]) => ({ region, bosses: list }));
});

watch(
  filteredBosses,
  (list) => {
    if (!list.length) return;
    if (!list.some((b) => b.foeId === selectedFoeId.value)) {
      selectedFoeId.value = list[0].foeId;
    }
  },
  { immediate: true }
);

watch([selectedFoeId, selectedMegaRaidId, selectedChapterMegaRaidId, mode], () => nextTick(revealActiveBoss));

const currentBoss = computed<BossChallenge | null>(
  () => filteredBosses.value.find((b) => b.foeId === selectedFoeId.value) || filteredBosses.value[0] || null
);

const baseEliteBoss = computed(() => {
  const boss = currentBoss.value;
  if (!boss || boss.hasElite) return undefined;
  const num = dexNumById.get(boss.foeId);
  return bosses.find((entry) => entry.foeId === num && entry.hasElite);
});

watch(
  currentBoss,
  (b) => {
    if (!b) return;
    if (!b.hasElite && bossDiff.value !== '0') {
      bossDiff.value = '0';
    }
  },
  { immediate: true }
);

function getBucket(b: BossChallenge, diff: DiffKey): DiffBucket | null {
  if (diff === '0') return b.normal;
  return b.elites?.[diff] || null;
}

const currentLeague = computed(() => {
  if (!isLeague.value) return null;
  const region = regionFilter.value === 'all' ? selectedLeagueRegion.value : regionFilter.value;
  return leagues.find((league) => league.region === region) ?? null;
});

const currentMegaRaid = computed(() => isMegaRaid.value
  ? megaRaids.find((boss) => boss.foeId === selectedMegaRaidId.value) ?? megaRaids[0]
  : null
);

const diffOptions = computed(() => {
  const chapterRaid = currentChapterMegaRaid.value;
  if (chapterRaid) {
    const encounters: ChapterDiffKey[] = chapterRaid.shinyOnly ? ['shiny'] : ['normal', 'shiny'];
    return encounters.map((key) => {
      const rate = Math.round(100 * (key === 'shiny' ? chapterRaid.shinyEncounterRate : 1 - chapterRaid.shinyEncounterRate));
      return {
        key,
        zh: key === 'shiny' ? `闪光（${rate}%）` : `普通（${rate}%）`,
        en: key === 'shiny' ? `Shiny (${rate}%)` : `Normal (${rate}%)`,
        bucket: chapterRaid.encounters[key]
      };
    });
  }
  return DIFF_META.filter((d) => isBoss.value || d.key !== '0').map(({ key, zh, en }) => ({
    key, zh, en,
    bucket: key === '0' ? undefined : currentMegaRaid.value?.elites[key] ?? currentLeague.value?.elites[key]
  }));
});

watch([currentLeague, currentMegaRaid, currentChapterMegaRaid, selectedDiff], ([league, raid, chapterRaid, diff]) => {
  const raidBoss = chapterRaid ?? raid;
  if (!league && !raidBoss) return;
  const url = new URL(window.location.href);
  if (raidBoss) {
    url.searchParams.set('mode', chapterRaid ? 'chapter-mega-raid' : 'mega-raid');
    url.searchParams.set('boss', String(raidBoss.foeId));
    url.searchParams.delete('region');
  } else if (league) {
    url.searchParams.set('mode', 'league');
    url.searchParams.set('region', league.region);
    url.searchParams.delete('boss');
  }
  url.searchParams.set('diff', diff);
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
});

const heroBoss = computed(() => currentChapterMegaRaid.value ?? currentMegaRaid.value ?? (isBoss.value ? currentBoss.value : null));
const challengeKey = computed(() => currentLeague.value?.region ?? heroBoss.value?.foeId);
const challengeName = computed(() => {
  const league = currentLeague.value;
  if (league) return tf('{region}联盟', '{region} League', { region: t(league.regionZh, league.regionEn) });
  const raid = currentChapterMegaRaid.value ?? currentMegaRaid.value;
  if (raid) return t(raid.nameZh, raid.nameEn);
  const boss = heroBoss.value;
  return boss ? pokeName(boss.foeId, boss.nameZh) : '';
});

const currentBucket = computed<DiffBucket | null>(() => {
  const chapterRaid = currentChapterMegaRaid.value;
  if (chapterRaid) return chapterRaid.encounters[chapterEncounter(chapterRaid)] ?? null;
  if (isMegaRaid.value) return currentMegaRaid.value?.elites[megaRaidDiff.value] ?? null;
  if (isLeague.value) return currentLeague.value?.elites[leagueDiff.value] ?? null;
  if (!currentBoss.value) return null;
  return getBucket(currentBoss.value, bossDiff.value);
});

// 有多阵容数据时用阵容列表，否则回退到 top10 列表
const hasSquads = computed(() => Boolean(currentBucket.value?.squads?.length));

function clearMemberFilters() {
  activeMemberId.value = null;
  for (const k of Object.keys(memberConstraints)) {
    delete memberConstraints[Number(k)];
  }
}

function clearAllFilters() {
  onlyZeroLegend.value = false;
  onlyNoLegendMega.value = false;
  onlyNoRegularMega.value = false;
  onlyZeroShiny.value = false;
  onlyZeroTaste.value = false;
  onlyZeroRank.value = false;
  onlySteady80.value = false;
  clearMemberFilters();
}

watch([mode, currentBucket], () => {
  clearAllFilters();
  showAllMembers.value = false;
  for (const k of Object.keys(selectedVariantIdx)) {
    delete selectedVariantIdx[k];
  }
});

interface PoolMember {
  id: number;
  nameZh: string;
  count: number;
  everShiny: boolean;
  everTaste: boolean;
}

const bucketMembers = computed<PoolMember[]>(() => {
  const bucket = currentBucket.value;
  if (!bucket) return [];
  const members = new Map<number, PoolMember>();
  const squadsView = hasSquads.value;
  const rows = [...(bucket.squads ?? []), ...bucket.top10];
  for (const row of rows) {
    const builds = 'variants' in row ? row.variants.map((variant) => variant.monBuilds) : [row.monBuilds];
    row.ids.forEach((id, index) => {
      const member = members.get(id) ?? { id, nameZh: row.namesZh[index], count: 0, everShiny: false, everTaste: false };
      if (('variants' in row) === squadsView) member.count++;
      member.everShiny ||= builds.some((team) => team?.[index]?.s === 1);
      member.everTaste ||= builds.some((team) => (team?.[index]?.t ?? 0) > 0);
      members.set(id, member);
    });
  }
  return [...members.values()].filter((member) => member.count > 0).sort((a, b) => b.count - a.count ||
    Number(b.everShiny || b.everTaste) - Number(a.everShiny || a.everTaste) || a.id - b.id);
});

const visiblePoolMembers = computed(() => showAllMembers.value ? bucketMembers.value : bucketMembers.value.filter(
  (member, index) => index < 12 || member.id === activeMemberId.value || memberConstraints[member.id]
));
const activeMember = computed(() => bucketMembers.value.find((member) => member.id === activeMemberId.value));
const activeFilterCount = computed(
  () =>
    [onlyNoLegendMega, onlyNoRegularMega, onlyZeroLegend, onlyZeroShiny, onlyZeroTaste, onlyZeroRank, onlySteady80].filter((flag) => flag.value).length +
    Object.keys(memberConstraints).length
);

function closeMemberOptionsOutside(event: MouseEvent) {
  if (!memberFilterBar.value?.contains(event.target as Node)) activeMemberId.value = null;
}

function getMemberState(id: number) {
  const constraints = memberConstraints[id];
  if (constraints?.missing) return 'missing';
  if (constraints?.noShiny && constraints.noTaste) return 'no-shiny-no-taste';
  if (constraints?.noShiny) return 'no-shiny';
  if (constraints?.noTaste) return 'no-taste';
  return 'none';
}

function toggleMemberConstraint(id: number, key: MemberConstraint) {
  const constraints = { ...memberConstraints[id] };
  if (constraints[key]) delete constraints[key];
  else constraints[key] = true;
  if (Object.keys(constraints).length) memberConstraints[id] = constraints;
  else delete memberConstraints[id];
}

function selectBoxMember(member: PoolMember) {
  if (member.everShiny || member.everTaste) {
    activeMemberId.value = activeMemberId.value === member.id ? null : member.id;
  } else {
    activeMemberId.value = null;
    toggleMemberConstraint(member.id, 'missing');
  }
}

function isZeroTaste(build: { isZeroTaste?: boolean; monBuilds?: MonBuild[] }): boolean {
  return build.isZeroTaste ?? (build.monBuilds?.every((member) => member.t === 0) ?? false);
}

function isZeroRank(build: { isZeroRank?: boolean; monBuilds?: MonBuild[] }): boolean {
  return build.isZeroRank ?? (build.monBuilds?.every((member) => member.r === 0) ?? false);
}

function isFrontierZeroShiny(team: ChallengeTeam): boolean {
  return team.monBuilds?.every((member) => member.s === 0) ?? false;
}

function isBuildZeroShiny(build: SquadVariant | ChallengeTeam): boolean {
  return 'isZeroShiny' in build ? build.isZeroShiny : isFrontierZeroShiny(build);
}

function isNoLegendMega(ids: number[]): boolean {
  return ids.every((id) => !LEGENDARY_MEGA_IDS.has(id));
}

function isNoRegularMega(ids: number[]): boolean {
  return ids.every((id) => !FARMED_NON_LEGEND_MEGA_IDS.has(id));
}

function matchesBoxBuild(ids: number[], builds?: MonBuild[]): boolean {
  return ids.every((id, index) => {
    const constraints = memberConstraints[id];
    if (constraints?.missing) return false;
    return !(constraints?.noShiny && builds?.[index]?.s === 1) && !(constraints?.noTaste && (builds?.[index]?.t ?? 0) > 0);
  });
}

const activeQuickFilters = computed(() => ({
  noLegendMega: onlyNoLegendMega.value,
  noRegularMega: onlyNoRegularMega.value,
  zeroShiny: onlyZeroShiny.value,
  zeroTaste: onlyZeroTaste.value,
  zeroRank: onlyZeroRank.value,
  zeroLegend: onlyZeroLegend.value,
  steady80: onlySteady80.value
}));

type QuickFilters = typeof activeQuickFilters.value;

function matchesQuickFilters(
  build: SquadVariant | ChallengeTeam,
  ids: number[],
  zeroLegend: boolean | undefined,
  filters: QuickFilters
): boolean {
  if (filters.noLegendMega && !isNoLegendMega(ids)) return false;
  if (filters.noRegularMega && !isNoRegularMega(ids)) return false;
  if (filters.zeroLegend && !zeroLegend) return false;
  if (filters.zeroShiny && !isBuildZeroShiny(build)) return false;
  if (filters.zeroTaste && !isZeroTaste(build)) return false;
  if (filters.zeroRank && !isZeroRank(build)) return false;
  return !filters.steady80 || build.winRate >= 80;
}

function isVariantAllowed(squad: ChallengeSquad, variant: SquadVariant, filters: QuickFilters): boolean {
  return matchesQuickFilters(variant, squad.ids, squad.isZeroLegend, filters) && matchesBoxBuild(squad.ids, variant.monBuilds);
}

function isFrontierTeamAllowed(team: ChallengeTeam, filters: QuickFilters): boolean {
  return matchesQuickFilters(team, team.ids, team.isZeroLegend, filters) && matchesBoxBuild(team.ids, team.monBuilds);
}

interface ResolvedSquadRow {
  squad: ChallengeSquad;
  eligibleVariants: SquadVariant[];
  activeVariant: SquadVariant;
  isLowestFirstClear: boolean;
}

function compareFirstClearBuilds(a: ChallengeTeam | SquadVariant, b: ChallengeTeam | SquadVariant): number {
  return (a.costScore ?? 0) - (b.costScore ?? 0) || b.winRate - a.winRate;
}

function lowestFirstClear<T extends ChallengeTeam | SquadVariant>(builds: T[]): T | undefined {
  let lowest: T | undefined;
  for (const build of builds) {
    if (build.winRate > 0 && (!lowest || compareFirstClearBuilds(build, lowest) < 0)) lowest = build;
  }
  return lowest;
}

const resolvedSquads = computed<ResolvedSquadRow[]>(() => {
  const squads = currentBucket.value?.squads || [];
  const rows: Omit<ResolvedSquadRow, 'isLowestFirstClear'>[] = [];
  const filters = activeQuickFilters.value;

  for (const sq of squads) {
    const eligible = sq.variants.filter((v) => isVariantAllowed(sq, v, filters));
    if (!eligible.length) continue;

    const manualIdx = selectedVariantIdx[sq.compKey];
    let active = eligible.find((v) => v.variantIdx === manualIdx);
    if (!active) {
      if (sortMode.value === 'winRate') {
        active = eligible.slice().sort((a, b) => b.winRate - a.winRate || a.costScore - b.costScore)[0];
      } else {
        active = eligible[0];
      }
    }

    rows.push({
      squad: sq,
      eligibleVariants: eligible,
      activeVariant: active
    });
  }

  const lowest = lowestFirstClear(rows.map((row) => row.activeVariant));
  if (sortMode.value === 'cost') {
    rows.sort((a, b) => compareFirstClearBuilds(a.activeVariant, b.activeVariant));
  } else if (sortMode.value === 'winRate') {
    rows.sort((a, b) => b.activeVariant.winRate - a.activeVariant.winRate || a.activeVariant.costScore - b.activeVariant.costScore);
  }
  return rows.map((row) => ({ ...row, isLowestFirstClear: row.activeVariant === lowest }));
});

// 回退列表（无多阵容数据时，如普通难度）
const displayedTeams = computed<ChallengeTeam[]>(() => {
  const filters = activeQuickFilters.value;
  const list = (currentBucket.value?.top10 || []).filter((team) => isFrontierTeamAllowed(team, filters));
  if (sortMode.value === 'cost') {
    list.sort((a, b) => compareFirstClearBuilds(a, b) || a.rank - b.rank);
  } else if (sortMode.value === 'winRate') {
    list.sort((a, b) => b.winRate - a.winRate || (a.costScore ?? 0) - (b.costScore ?? 0) || a.rank - b.rank);
  }
  return list;
});

const lowestFallbackTeam = computed(() => lowestFirstClear(displayedTeams.value));
const visibleBuilds = computed(() => hasSquads.value ? resolvedSquads.value.map((row) => row.activeVariant) : displayedTeams.value);
const bestWinRate = computed(() => {
  const builds = activeFilterCount.value ? visibleBuilds.value : currentBucket.value?.top10 ?? [];
  return Math.max(0, ...builds.map((build) => build.winRate));
});
const minCostSummary = computed(() => {
  if (!activeFilterCount.value) return compactBucketCost(currentBucket.value ?? undefined);
  const cheapest = hasSquads.value
    ? resolvedSquads.value.find((row) => row.isLowestFirstClear)?.activeVariant
    : lowestFallbackTeam.value;
  return cheapest ? trCostStr(cheapest.costSummary || cheapest.tierLabel) : '—';
});
const noObservedNormalClear = computed(() =>
  selectedDiff.value === '0' && displayedTeams.value.length > 0 && bestWinRate.value === 0
);

// 当前难度下各快捷筛选的总可选数（决定是否显示该筛选）
const bucketFilterStats = computed(() => {
  if (hasSquads.value) {
    const squads = currentBucket.value?.squads || [];
    return {
      noLegendMega: squads.filter((s) => isNoLegendMega(s.ids)).length,
      noRegularMega: squads.filter((s) => isNoRegularMega(s.ids)).length,
      zeroShiny: squads.filter((s) => s.hasZeroShiny).length,
      zeroTaste: squads.filter((s) => s.hasZeroTaste ?? s.variants.some(isZeroTaste)).length,
      zeroRank: squads.filter((s) => s.hasZeroRank ?? s.variants.some(isZeroRank)).length,
      zeroLegend: squads.filter((s) => s.isZeroLegend).length,
      steady80: squads.filter((s) => s.maxWinRate >= 80).length
    };
  }
  const teams = currentBucket.value?.top10 || [];
  return {
    noLegendMega: teams.filter((team) => isNoLegendMega(team.ids)).length,
    noRegularMega: teams.filter((team) => isNoRegularMega(team.ids)).length,
    zeroShiny: teams.filter(isFrontierZeroShiny).length,
    zeroTaste: teams.filter(isZeroTaste).length,
    zeroRank: teams.filter(isZeroRank).length,
    zeroLegend: teams.filter((team) => team.isZeroLegend).length,
    steady80: teams.filter((team) => team.winRate >= 80).length
  };
});

// 在现有筛选基础上再勾选某项后的可选数
const filterStats = computed(() => {
  const counts = { noLegendMega: 0, noRegularMega: 0, zeroShiny: 0, zeroTaste: 0, zeroRank: 0, zeroLegend: 0, steady80: 0 };
  const squads = currentBucket.value?.squads ?? [];
  const teams = currentBucket.value?.top10 ?? [];
  const active = activeQuickFilters.value;

  for (const key of Object.keys(counts) as (keyof QuickFilters)[]) {
    const filters = { ...active, [key]: true };
    counts[key] = hasSquads.value
      ? squads.filter((squad) => squad.variants.some((variant) => isVariantAllowed(squad, variant, filters))).length
      : teams.filter((team) => isFrontierTeamAllowed(team, filters)).length;
  }
  return counts;
});

const quickChipVisible = computed(() => {
  const stats = bucketFilterStats.value;
  const elite = selectedDiff.value !== '0';
  const totalCount = (hasSquads.value ? currentBucket.value?.squads : currentBucket.value?.top10)?.length ?? 0;
  return {
    noLegendMega: (isMegaRaid.value && selectedDiff.value === '1') ||
      (isChapterMegaRaid.value && stats.noLegendMega < totalCount) ||
      (elite && (onlyNoLegendMega.value || (stats.noLegendMega > 0 && stats.noLegendMega < totalCount))),
    noRegularMega: elite && (stats.noRegularMega > 0 || onlyNoRegularMega.value),
    zeroShiny: elite && (stats.zeroShiny > 0 || onlyZeroShiny.value),
    zeroTaste: elite && (stats.zeroTaste > 0 || onlyZeroTaste.value),
    zeroRank: elite && (stats.zeroRank > 0 || onlyZeroRank.value),
    zeroLegend: stats.zeroLegend > 0 || onlyZeroLegend.value,
    steady80: elite && (stats.steady80 > 0 || onlySteady80.value)
  };
});

const hasQuickChips = computed(() => Object.values(quickChipVisible.value).some(Boolean));

function selectVariant(compKey: string, variantIdx: number) {
  selectedVariantIdx[compKey] = variantIdx;
}

function spriteUrl(id: number) {
  return pokemonSpriteUrl(id, dexNumById.get(id));
}

function winClass(winRate: number) {
  return winRate >= 80 ? 'wr-hi' : winRate >= 25 ? 'wr-mid' : 'wr-lo';
}

function formatTurns(turns?: number): string {
  return turns !== undefined && Number.isFinite(turns) ? String(Number(turns.toFixed(1))) : '';
}

function turnsSuffix(avgTurns?: number): string {
  const turns = formatTurns(avgTurns);
  return turns ? ` · ${tf('平均 {n} 回合', 'Avg {n} turns', { n: turns })}` : '';
}

// 队伍卡结论标签：最多 1 个
function conclusionBadge(isLowest: boolean, zeroLegend?: boolean): string {
  if (isLowest) return t('最低首通', 'Min Cost');
  if (zeroLegend) return t('纯非传说', '0-Legend');
  return '';
}

function teamLegendBadge(team: Pick<ChallengeTeam, 'isZeroLegend' | 'legendCount'>): string {
  if (team.legendCount === 0 || team.isZeroLegend) return t('纯非传说', '0-Legend');
  const count = team.legendCount ?? (isMegaRaid.value && team.isZeroLegend === false ? 1 : undefined);
  return count === undefined ? '' : tf('{n} 传说', '{n} Legendary', { n: count });
}

function slotCaption(b: MonBuild): string {
  const label = b.s === 1 ? b.lbl.replace(/^闪(?:·|$)/, '') : b.lbl;
  return trCostStr(label || 'R0');
}

function shinyDexCost(summary?: string): string {
  const label = summary?.match(/\d+\s*闪\([^)]+\)/)?.[0];
  return label ? trCostStr(label) : '';
}

function compactBuildCost(builds: MonBuild[], summary?: string): string {
  const ranks = builds.reduce((total, member) => total + member.r, 0);
  const shinies = builds.filter((member) => member.s === 1).length;
  const opened = builds.filter((member) => member.t > 0);
  const cubes = opened.reduce((total, member) => total + (member.k ?? member.t - 1), 0);
  if (ranks === 0 && shinies === 0 && opened.length === 0) return t('裸R0', 'Bare R0');
  const shinyCost = shinyDexCost(summary);
  if (isEn.value) {
    const taste = !opened.length ? '0T' : cubes === 0 ? `${opened.length} Nat` : `${opened.length}T(${cubes}c)`;
    return `${ranks}R · ${shinyCost || `${shinies}S`} · ${taste}`;
  }
  const taste = !opened.length ? '0味' : cubes === 0 ? `${opened.length}天然` : `${opened.length}味(${cubes}颗)`;
  return `${ranks > 0 ? '共' : ''}${ranks}阶·${shinyCost || `${shinies}闪`}·${taste}`;
}

function compactBucketCost(bucket?: DiffBucket): string {
  if (!bucket?.top10.length) return '—';
  const firstClear = bucket.top10[0];
  if (!firstClear.monBuilds) return trCostStr(bucket.minCostSummary || bucket.minTierLabel);
  const hasMega = firstClear.ids.some((id) =>
    LEGENDARY_MEGA_IDS.has(id) || GUARANTEED_MEGA_IDS.has(id) || FARMED_NON_LEGEND_MEGA_IDS.has(id)
  );
  return `${hasMega ? '1M·' : ''}${compactBuildCost(firstClear.monBuilds)}`;
}

function leagueBattleCount(league: LeagueChallenge): string {
  return tf('{n} 战', '{n} Battles', { n: league.battleCount });
}

function formatWeather(w?: string | null) {
  if (w === null) return t('任意天气', 'Any Weather');
  if (!w) return t('晴朗', 'Clear');
  const entry = WEATHER_LABEL[w];
  if (entry) return isEn.value ? entry.en : entry.zh;
  const m = w.match(/^([a-z]+)(\(.*\))$/i);
  if (m && WEATHER_LABEL[m[1].toLowerCase()]) {
    const e = WEATHER_LABEL[m[1].toLowerCase()];
    const suffix = isEn.value ? m[2].replace('(动态)', ' (Dynamic)') : m[2];
    return `${isEn.value ? e.en : e.zh}${suffix}`;
  }
  return w;
}

function selectBoss(foeId: number) {
  selectedFoeId.value = foeId;
}

function jumpToBaseBoss(baseId: number) {
  regionFilter.value = 'all';
  searchQuery.value = '';
  selectedFoeId.value = baseId;
  bossDiff.value = '1';
}

async function copyBuild(key: string, ids: number[], namesZh: string[], monBuilds: MonBuild[] | undefined, summaryRaw: string, winRate: number, avgTurns?: number) {
  const diffMeta = diffOptions.value.find((d) => d.key === selectedDiff.value);
  const diffLabel = diffMeta ? (isEn.value ? diffMeta.en : diffMeta.zh) : '';
  const summary = trCostStr(summaryRaw);
  const members = ids
    .map((id, i) => {
      const n = pokeName(id, namesZh[i]);
      return monBuilds?.[i] ? `${n}(${trCostStr(monBuilds[i].lbl)})` : n;
    })
    .join(' / ');
  const text = `${challengeName.value} (${diffLabel} · ${summary} · ${tf('胜率 {r}%', 'Win {r}%', { r: winRate })}${turnsSuffix(avgTurns)}): ${members}`;
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = key;
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1500);
  } catch {
    // 忽略无剪贴板权限
  }
}

const UNIVERSAL_GROUPS = computed(() => [
  { key: 'johtoRoamTop5', title: t('城都三圣兽通刷（雷公 / 炎帝 / 水君）', 'Johto Beasts Sweep (Raikou / Entei / Suicune)') },
  { key: 'allRoamTop5', title: t('全 8 只游走神兽单队通刷', 'All 8 Roamers Single-Team Sweep') },
  { key: 'allRoamNonLegendTop3', title: t('纯非传说通刷全 8 只游走神兽', '0-Legendary Sweep for All 8 Roamers') },
  { key: 'universal60Top5', title: t('旧版 60 只神兽普通难度通刷', 'Previous 60-Boss Normal Sweep') }
]);
</script>

<template>
  <div class="lc-wrap">
    <div class="pc-seg lc-mode" role="group" :aria-label="t('挑战模式', 'Challenge Mode')">
      <button type="button" class="pc-seg-btn" :class="{ active: isBoss }" :aria-pressed="isBoss" @click="selectMode('boss')">
        {{ tf('神兽挑战 ({n})', 'Legendary Bosses ({n})', { n: bosses.length }) }}
      </button>
      <button type="button" class="pc-seg-btn" :class="{ active: isLeague }" :aria-pressed="isLeague" @click="selectMode('league')">
        {{ tf('联盟挑战 ({n} 地区)', 'League Elites ({n} Regions)', { n: leagues.length }) }}
      </button>
      <button type="button" class="pc-seg-btn" :class="{ active: isMegaRaid }" :aria-pressed="isMegaRaid" @click="selectMode('mega-raid')">
        {{ tf('传说超级团体战（{n}）', 'Legendary Mega Raids ({n})', { n: megaRaids.length }) }}
      </button>
      <button type="button" class="pc-seg-btn" :class="{ active: isChapterMegaRaid }" :aria-pressed="isChapterMegaRaid" @click="selectMode('chapter-mega-raid')">
        {{ tf('章节超级团体战（{n}）', 'Chapter Mega Raids ({n})', { n: chapterMegaRaids.length }) }}
      </button>
    </div>
    <details class="lc-freeze-alert" :class="{ 'is-offline-ok': isChapterMegaRaid }">
      <summary>
        {{ isChapterMegaRaid
          ? t('章节团体战可离线补算，天气时段结束后自动返回原章节。', 'Chapter raids allow offline progress until the weather changes.')
            : isBoss && selectedDiff === '0'
              ? t('离线限制：精英挑战和异色试炼须保持前台。', 'Elite battles and the Shiny Trial require the game in the foreground.')
              : t('精英挑战和异色试炼切到后台会暂停，超过 15 分钟会退出。', 'Elite battles and Shiny Trials pause in the background and end after 15 minutes.') }}
      </summary>
      <template v-if="isChapterMegaRaid">
        <p class="lc-freeze-title">
          {{ t(
            '从 v0.6.21 起，手动进入章节超级团体战后，即使切到后台、锁屏或关闭页面，战斗和掉落也会离线补算。',
            'Since v0.6.21, battles and drops in a chapter raid continue offline after you enter, even if you switch apps, lock the screen or close the tab.'
          ) }}
        </p>
        <p class="lc-freeze-detail">
          <strong>{{ t('章节超级团体战：', 'Chapter Mega Raids: ') }}</strong>
          {{ t(
            '每轮约 1 小时天气窗口；若离线期间天气时段结束，系统会自动退出团体战，并将剩余离线时长顺延补算到你进入前的普通章节。',
            'Each spawn lasts ~1 weather hour. If the weather window ends while you are offline, you exit automatically and remaining offline time plays out on your previous chapter.'
          ) }}
        </p>
      </template>
      <template v-else>
        <p class="lc-freeze-title">
          {{ t(
            '精英挑战和异色试炼期间，切到后台、锁屏或关闭页面会暂停战斗。离开不超过 15 分钟可继续，超过 15 分钟则在返回时退出挑战，回到普通章节。',
            'During Elite battles and Shiny Trials, switching apps, locking the screen or closing the tab pauses combat. Return within 15 minutes to resume. After that, you return to the regular chapter.'
          ) }}
        </p>
        <p class="lc-freeze-detail">
          <template v-if="isBoss">
            <strong>{{ t('神兽挑战：', 'Legendary Bosses: ') }}</strong>
            {{ t(
              '精英 I–V 阶及异色一阶段试炼均不可离线挂机（打通精英 V、进入二阶段抓闪光循环后才恢复离线补算）。',
              'Elite Tiers I–V and Shiny Phase 1 cannot run offline (offline catch-up resumes only after clearing Elite V and entering the Phase 2 Shiny capture loop).'
            ) }}
          </template>
          <template v-else-if="isLeague">
            <strong>{{ t('联盟挑战：', 'League Elites: ') }}</strong>
            {{ t(
              '6 大地区联盟精英 I–V 阶连战全程受 15 分钟冻结/踢出限制，不可切后台或离线挂机。',
              'All 6 regional League Elite I–V gauntlets are subject to the 15-min freeze/kick rule and cannot run in the background or offline.'
            ) }}
          </template>
          <template v-else>
            <strong>{{ t('传说超级团体战：', 'Legendary Mega Raids: ') }}</strong>
            {{ t(
              '周二首领的精英 I–V 阶阶段均不可离线挂机（仅通关精英 V 进入抓闪光阶段后恢复离线补算）。',
              'Tuesday Mega Raid Elite Tiers I–V cannot run offline (offline catch-up resumes only after clearing Elite V for the Shiny capture phase).'
            ) }}
          </template>
          {{ t(
            ' 桌面端建议用独立窗口挂在前台不最小化，手机端可开启游戏内“省电待机模式”保持前台黑屏不断线。',
            ' Keep a non-minimized standalone window visible on desktop, or enable the in-game Power-Saving Standby Mode on mobile.'
          ) }}
        </p>
      </template>
    </details>
    <div class="lc-layout" :class="{ 'lc-layout-league': isLeague }">
      <!-- 左栏：神兽列表（移动端为横向滑动条） -->
      <aside v-if="isBoss" class="pc-panel lc-side" :aria-label="t('神兽列表', 'Boss List')">
        <input
          v-model="searchQuery"
          type="search"
          class="pc-input lc-search"
          :placeholder="t('搜索神兽或队员名', 'Search boss or member')"
          :aria-label="t('搜索神兽或队员名', 'Search boss or member')"
        />
        <div ref="bossListEl" class="lc-boss-list">
          <div v-for="g in groupedBosses" :key="g.region" class="lc-group" role="group" :aria-label="regionName(g.region)">
            <div class="lc-region" aria-hidden="true">{{ regionName(g.region) }}</div>
            <div class="lc-group-grid">
              <button
                v-for="b in g.bosses"
                :key="b.foeId"
                type="button"
                class="lc-boss"
                :class="{ active: currentBoss?.foeId === b.foeId }"
                :aria-current="currentBoss?.foeId === b.foeId ? 'true' : undefined"
                :title="pokeName(b.foeId, b.nameZh)"
                @click="selectBoss(b.foeId)"
              >
                <img :src="spriteUrl(b.foeId)" alt="" width="40" height="40" class="lc-boss-sprite" loading="lazy" />
                <span class="lc-boss-name">{{ pokeName(b.foeId, b.nameZh) }}</span>
              </button>
            </div>
          </div>
          <div v-if="!groupedBosses.length" class="lc-boss-empty">{{ t('没有匹配的神兽。', 'No matching bosses.') }}</div>
        </div>
      </aside>
      <aside v-else-if="isMegaRaid" class="pc-panel lc-side" :aria-label="t('团体战首领', 'Mega Raid Bosses')">
        <div ref="bossListEl" class="lc-boss-list">
          <div class="lc-group-grid mega-raid-grid">
            <button
              v-for="raid in megaRaids"
              :key="raid.foeId"
              type="button"
              class="lc-boss"
              :class="{ active: currentMegaRaid?.foeId === raid.foeId }"
              :aria-current="currentMegaRaid?.foeId === raid.foeId ? 'true' : undefined"
              @click="selectedMegaRaidId = raid.foeId"
            >
              <span class="mega-raid-order">#{{ raid.rotationOrder }}</span>
              <img :src="spriteUrl(raid.foeId)" alt="" width="40" height="40" class="lc-boss-sprite" loading="lazy" />
              <span>{{ t(raid.nameZh, raid.nameEn) }}</span>
              <span class="mega-raid-cost">{{ compactBucketCost(raid.elites[megaRaidDiff]) }}</span>
            </button>
          </div>
        </div>
      </aside>
      <aside v-else-if="isChapterMegaRaid" class="pc-panel lc-side" :aria-label="t('章节团体战首领', 'Chapter Mega Raid Bosses')">
        <div ref="bossListEl" class="lc-boss-list">
          <div class="lc-group-grid mega-raid-grid">
            <button
              v-for="raid in chapterMegaRaids"
              :key="raid.foeId"
              type="button"
              class="lc-boss"
              :class="{ active: currentChapterMegaRaid?.foeId === raid.foeId }"
              :aria-current="currentChapterMegaRaid?.foeId === raid.foeId ? 'true' : undefined"
              @click="selectedChapterMegaRaidId = raid.foeId"
            >
              <span class="pc-badge pc-badge-purple">Ch.{{ raid.chapterNum }} · {{ t(raid.regionZh, raid.regionEn) }}</span>
              <img :src="spriteUrl(raid.foeId)" alt="" width="40" height="40" class="lc-boss-sprite" loading="lazy" />
              <span>{{ t(raid.nameZh, raid.nameEn) }}</span>
              <span class="pc-badge pc-badge-neutral">
                {{ raid.shinyOnly ? t('必定闪光', 'Always Shiny') : formatWeather(raid.weather) }}
              </span>
              <span class="mega-raid-cost">{{ compactBucketCost(raid.encounters[chapterEncounter(raid)]) }}</span>
            </button>
          </div>
        </div>
      </aside>

      <!-- 挑战详情与配队 -->
      <section class="lc-main">
        <div v-if="isBoss && !currentBoss" class="pc-empty lc-main-empty">{{ t('没有匹配的神兽。', 'No matching bosses.') }}</div>

        <div v-else class="lc-sheet">
          <template v-if="currentLeague">
            <div v-if="regionFilter === 'all'" class="diff-tabs league-regions" role="group" :aria-label="t('联盟地区', 'League Region')">
              <button
                v-for="league in leagues"
                :key="league.region"
                type="button"
                class="diff-tab"
                :class="{ active: currentLeague.region === league.region }"
                :aria-pressed="currentLeague.region === league.region"
                @click="selectedLeagueRegion = league.region"
              >
                <span>{{ t(league.regionZh, league.regionEn) }}</span>
                <span class="tab-detail">{{ leagueBattleCount(league) }}</span>
              </button>
            </div>
            <div class="league-hero">
              <div class="league-title">
                <strong class="bh-name">{{ challengeName }}</strong>
                <span class="pc-meta">{{ leagueBattleCount(currentLeague) }}</span>
              </div>
              <ul class="league-members" :aria-label="t('联盟成员', 'League Opponents')">
                <li v-for="member in currentLeague.members" :key="member.leader" class="league-member">
                  <strong>{{ trTerm(member.leader) }}</strong>
                  <span
                    v-if="member.type"
                    :class="typeColors[member.type] ? 'pc-type-pill' : 'pc-badge pc-badge-neutral'"
                    :data-type="member.type"
                    :style="{ backgroundColor: typeColors[member.type]?.color }"
                  >
                    {{ typeName(member.type) }}
                  </span>
                  <span v-if="member.champion" class="pc-badge pc-badge-purple">{{ t('冠军', 'Champion') }}</span>
                </li>
              </ul>
            </div>
            <details class="lc-rules">
              <summary>{{ t('联盟配队限制与首通奖励', 'League team limits and first-clear rewards') }}</summary>
              <p class="league-rules">
                {{ t(
                  '每队限 1 只传说或幻兽，最多 1 只 Mega · 推荐配队的传说与幻兽仅用非闪形态 · 跨区通池 #1–#721（含 Mega） · 每战前自动复活、回满生命值并清除异常 · I–IV 阶首通可自选传说宝石，V 阶解锁边框 · 超过当前精英阶的星级仅按 10% 折算 · 不可切后台/离线（≤15 分钟冻结，>15 分钟踢出）',
                  'Up to 1 Legendary or Mythical Pokémon and 1 Mega per team · Recommended builds use non-Shiny Legendary and Mythical Pokémon · Cross-region pool #1–#721 (including Mega forms) · The team revives, heals to full, and clears status before each battle · First clears of Tiers I–IV grant a Legendary Gem of your choice. Tier V unlocks a border · Ranks above the current Elite tier count at 10% · No background/offline AFK (≤15 min freezes, >15 min kicks out).'
                ) }}
              </p>
            </details>
          </template>

          <div v-else-if="heroBoss" class="boss-hero">
            <button
              type="button"
              class="bh-sprite-link"
              :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: challengeName })"
              :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: challengeName })"
              :disabled="!dexNumById.has(heroBoss.foeId)"
              @click="openQuickDex(heroBoss.foeId)"
            >
              <img :src="spriteUrl(heroBoss.foeId)" alt="" width="64" height="64" class="bh-sprite" />
              <span v-if="dexNumById.has(heroBoss.foeId)" class="bh-dex-dot" aria-hidden="true">↗</span>
            </button>
            <div class="bh-meta">
              <strong class="bh-name">{{ challengeName }}</strong>
              <div v-if="currentMegaRaid" class="mega-raid-tags">
                <span class="pc-badge pc-badge-purple">
                  {{ tf('周二轮换 #{order} / {total}', 'Tuesday Rotation #{order} / {total}', { order: currentMegaRaid.rotationOrder, total: megaRaids.length }) }}
                </span>
                <button type="button" class="pc-btn pc-btn-sm" @click="openQuickDex(currentMegaRaid.baseId)">
                  {{ tf('需持有 {name}', 'Requires {name}', { name: t(currentMegaRaid.baseNameZh, currentMegaRaid.baseNameEn) }) }} ↗
                </button>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('地点 {zone}', 'Location · {zone}', { zone: t(currentMegaRaid.zoneZh, currentMegaRaid.zoneEn) }) }}
                </span>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('天气 {weather}', 'Weather · {weather}', { weather: formatWeather(currentMegaRaid.weather) }) }}
                </span>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('满怒气大招 {move}', 'Max-Rage Move · {move}', { move: trMove(currentMegaRaid.burstZh) }) }}
                </span>
              </div>
              <div v-else-if="currentChapterMegaRaid" class="mega-raid-tags">
                <span class="pc-badge pc-badge-purple">
                  Ch.{{ currentChapterMegaRaid.chapterNum }}
                  {{ t(currentChapterMegaRaid.regionZh, currentChapterMegaRaid.regionEn) }} ·
                  {{ t(currentChapterMegaRaid.zoneZh, currentChapterMegaRaid.zoneEn) }}
                </span>
                <span class="pc-badge pc-badge-neutral">
                  {{ currentChapterMegaRaid.weather === null
                    ? formatWeather(null)
                    : tf('天气 · {weather}', 'Weather · {weather}', { weather: formatWeather(currentChapterMegaRaid.weather) }) }}
                </span>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('掉落 {stone}', 'Drops {stone}', { stone: t(currentChapterMegaRaid.stoneZh, currentChapterMegaRaid.stoneEn) }) }} ·
                  {{ currentChapterMegaRaid.shinyOnly
                    ? t('100% 必掉闪光石', '100% Guaranteed Shiny Stone')
                    : tf('{rate}% 掉落', '{rate}% Drop Rate', { rate: Math.round(currentChapterMegaRaid.dropRate * 100) }) }}
                </span>
                <button type="button" class="pc-btn pc-btn-sm" @click="openQuickDex(currentChapterMegaRaid.baseId)">
                  {{ tf('需持有 {name}', 'Requires {name}', { name: t(currentChapterMegaRaid.baseNameZh, currentChapterMegaRaid.baseNameEn) }) }} ↗
                </button>
                <span v-if="currentChapterMegaRaid.trainerZh" class="pc-badge pc-badge-neutral">
                  {{ tf('训练家 · {name}', 'Trainer · {name}', { name: t(currentChapterMegaRaid.trainerZh, currentChapterMegaRaid.trainerEn ?? currentChapterMegaRaid.trainerZh) }) }}
                </span>
              </div>
              <span v-else-if="isBoss && currentBoss" class="pc-meta">
                {{ regionName(currentBoss.region) }} · {{ formatWeather(currentBoss.weather) }}
                <template v-if="currentBoss.when"> · {{ currentBoss.when === 'day' ? t('白天', 'Day') : t('夜晚', 'Night') }}</template>
              </span>
            </div>
            <div v-if="currentBucket && visibleBuilds.length" class="lc-peak" aria-live="polite">
              <span>{{ t('筛选后最高胜率', 'Best matching win rate') }}</span>
              <strong>{{ bestWinRate }}%</strong>
            </div>
          </div>

          <details v-if="isMegaRaid" class="lc-rules mega-raid-rules">
            <summary>{{ t('周二开放条件、配队限制与奖励', 'Tuesday raid requirements, team limits and rewards') }}</summary>
            <p>{{ t(
              '卡洛斯联盟通关后，每周二（巴黎时间）开放 · 每队限 1 只传说或幻兽、最多 1 只 Mega · 推荐配队的传说与幻兽仅用非闪形态 · 跨区通池 #1–#721（含 Mega）',
              'Opens on Tuesdays (Paris time) after clearing the Kalos League · Up to 1 Legendary or Mythical Pokémon and 1 Mega per team · Recommended teams use non-Shiny Legendary and Mythical Pokémon · Cross-region pool #1–#721 (including Mega forms)'
            ) }}</p>
            <p>{{ t(
              'I 阶首通直接获得普通 Mega 或原始形态 · II、IV、V 阶获对应属性至尊宝石 · III 阶解锁边框 · 通关 V 阶后解锁闪光捕获战 · 超过当前精英阶的星级仅按 10% 折算 · 精英 I–V 阶不可切后台/离线（仅通关 V 阶后抓闪光阶段恢复离线补算）',
              'The first Tier I clear grants the regular Mega or Primal form · Tiers II, IV, and V award type-specific Supreme Gems · Tier III unlocks a border · Clearing Tier V unlocks the Shiny capture battle · Ranks above the current Elite tier count at 10% · Elite Tiers I–V cannot run offline (offline catch-up resumes only in the post-V Shiny capture phase)'
            ) }}</p>
          </details>
          <details v-else-if="isChapterMegaRaid" class="lc-rules mega-raid-rules">
            <summary>{{ t('推荐 R0：阶级光环与掉落规则', 'R0 recommended: rank aura and drops') }}</summary>
            <p>
              {{ t('卡洛斯联盟通关后开放，按 7.5% 概率在对应天气时段轮换', 'Unlocks after the Kalos League with a 7.5% rotation chance in matching weather slots') }} ·
              <strong>{{ t('传说与幻兽数量不限', 'No Legendary or Mythical limit') }}</strong> ·
              {{ t('最多 1 只 Mega · 推荐配队的传说与幻兽仅用非闪形态 · 跨区通池 #1–#721（含 Mega）',
                'Max 1 Mega · Recommended teams use non-Shiny Legendary and Mythical Pokémon · Cross-region pool #1–#721 (including Mega forms)') }}
            </p>
            <p>
              <strong>{{ t('阶级光环（AURA = 1）', 'Rank Aura (AURA = 1)') }}</strong>
              {{ t('下，非闪光 R1–R5 会放大首领生命值（×Xt）与攻击（×Xt²）。', ' makes non-Shiny R1–R5 amplify boss HP (×Xt) and Attack (×Xt²).') }}
              <strong>{{ t('推荐使用 R0 配队。', 'Use R0 builds for best results.') }}</strong>
              {{ t('闪光宝可梦免受光环惩罚，享地区异色图鉴 +2%–+20% 加成。9 场天气团体战有 90% 普通、10% 闪光（属性 +10%）。Ch.90 超级路卡利欧 100% 闪光，首胜必掉闪光进化石。v0.6.21 起已支持离线挂机补算，天气窗口结束后自动退回进入前的普通章节继续补算。',
                'Shiny Pokémon ignore the aura penalty and gain +2%–+20% from the regional Shiny Dex. The nine weather raids are 90% Normal and 10% Shiny (+10% stats). Ch.90 Mega Lucario is always Shiny and guarantees a Shiny Stone on the first win. Since v0.6.21, offline catch-up is supported; once the weather window ends, remaining offline time continues on your previous chapter.') }}
            </p>
          </details>

          <div class="diff-tabs" :class="{ 'league-diffs': !isBoss }" role="group" :aria-label="t('切换挑战难度', 'Select Difficulty')">
            <button
              v-for="d in diffOptions"
              :key="d.key"
              type="button"
              :aria-pressed="selectedDiff === d.key"
              :disabled="isBoss && d.key !== '0' && !currentBoss?.hasElite"
              class="diff-tab"
              :class="{ active: selectedDiff === d.key }"
              @click="selectDifficulty(d.key)"
            >
              <span>{{ isEn ? d.en : d.zh }}</span>
              <span v-if="!isBoss && d.key !== '0'" class="tab-detail">
                {{ compactBucketCost(d.bucket) }}
              </span>
            </button>
          </div>

          <!-- 无独立精英的特殊形态提示 -->
          <div v-if="isBoss && currentBoss && !currentBoss.hasElite && currentBoss.noEliteReason" class="no-elite-note">
            <span>{{ trNoEliteReason(currentBoss.noEliteReason) }}</span>
            <button v-if="baseEliteBoss" type="button" class="pc-btn pc-btn-sm" @click="jumpToBaseBoss(baseEliteBoss.foeId)">
              {{ t('查看本体精英 I~V →', 'View Base Forme Elite I–V →') }}
            </button>
          </div>

          <p v-if="isBoss && currentBoss && selectedDiff === '0'" class="normal-rules">
            {{ t(
              '普通难度推荐使用 Lv.100 裸面板（无闪、无口味、R0） · 全 6 区通池 #1–#721（含 Mega）',
              'Normal builds use Lv.100 Pokémon with no Shinies, no taste boosts, and Rank 0 · All 6 regions, #1–#721 (including Mega forms)'
            ) }}
          </p>
          <p v-else-if="isBoss && currentBoss && selectedDiff !== '0'" class="normal-rules">
            {{ t(
              '精英 I–V 阶：超过当前精英阶的星级仅按 10% 折算（ELITE.OVER = 0.1） · 精英 I–V 阶及异色一阶段试炼不可切后台/离线（≤15 分钟冻结，>15 分钟踢出；仅通关精英 V 进入二阶段抓闪光循环后恢复离线补算）',
              'Elite Tiers I–V: Ranks above the current Elite tier count at 10% (ELITE.OVER = 0.1) · Elite I–V and Shiny Phase 1 cannot run offline (≤15 min freezes, >15 min kicks out; offline catch-up resumes only in Phase 2 Shiny capture after clearing Elite V)'
            ) }}
          </p>

          <div v-if="!isBoss && !currentBucket?.top10.length" class="pc-empty lc-main-empty">
            {{ t('本阶暂无配队数据。', 'Team builds are not available for this tier yet.') }}
          </div>
          <template v-else-if="currentBucket">
            <div v-if="!isBoss" class="pc-kpi-row league-kpis">
              <div class="pc-kpi">
                <span class="pc-kpi-label">{{ t('最低首通配置', 'Minimum First-Clear Build') }}</span>
                <strong class="pc-kpi-val">{{ minCostSummary }}</strong>
              </div>
              <div class="pc-kpi">
                <span class="pc-kpi-label">{{ t('榜首胜率', 'Best Win Rate') }}</span>
                <strong class="pc-kpi-val">{{ activeFilterCount && !visibleBuilds.length ? '—' : `${bestWinRate}%` }}</strong>
              </div>
            </div>
            <div v-if="noObservedNormalClear" class="normal-clear-note">
              <span class="pc-badge pc-badge-neutral">{{ t('裸面板 R0 暂未观测到通关（0%）', 'No observed Bare R0 clear (0%)') }}</span>
            </div>
            <!-- 更多筛选 -->
            <div class="list-toolbar">
              <strong class="lc-count" aria-live="polite">{{ tf('配队 {n}', 'Teams: {n}', { n: visibleBuilds.length }) }}</strong>
              <button
                type="button"
                class="pc-btn pc-btn-sm more-filter-btn"
                :class="{ active: activeFilterCount > 0 }"
                :aria-expanded="filtersOpen"
                aria-controls="lc-more-filters"
                @click="filtersOpen = !filtersOpen"
              >
                {{ activeFilterCount ? tf('更多筛选 · {n}', 'More Filters · {n}', { n: activeFilterCount }) : t('更多筛选', 'More Filters') }}
                <span class="mfb-caret" :class="{ open: filtersOpen }" aria-hidden="true">▾</span>
              </button>
              <button v-if="activeFilterCount" type="button" class="mf-clear-btn" @click="clearAllFilters">
                {{ t('重置筛选', 'Reset') }}
              </button>
              <div v-if="!isBoss" class="pc-seg lc-icon-size" role="group" :aria-label="t('配队图标大小', 'Team Icon Size')">
                <button
                  v-for="size in ICON_SIZES"
                  :key="size.key"
                  type="button"
                  class="pc-seg-btn"
                  :class="{ active: iconSize === size.key }"
                  :aria-pressed="iconSize === size.key"
                  @click="iconSize = size.key"
                >
                  {{ t(size.zh, size.en) }}
                </button>
              </div>
            </div>

            <div v-show="filtersOpen" id="lc-more-filters" class="more-filters">
              <details class="lc-rules">
                <summary>{{ t('异色图鉴加成与最低要求', 'Shiny Dex bonuses and requirements') }}</summary>
                <p class="shiny-dex-note">
                {{ t(
                  '所属地区的异色图鉴完成度每提高 10%，异色加成提高 2%（+2% 至 +20%）。Mega 按基础种所属地区计算异色图鉴加成。配置所列图鉴百分比为最低门槛。',
                  'Each 10% of regional Shiny Dex completion adds 2% to the Shiny bonus (+2% to +20%). Mega forms use their base species\' region. Builds show the minimum required Dex completion.'
                ) }}
                </p>
              </details>
              <div class="mfp-row">
                <span class="mf-title">{{ t('排序', 'Sort') }}</span>
                <div class="pc-seg" role="group" :aria-label="t('配队排序方式', 'Sort Teams')">
                  <button
                    v-for="opt in SORT_OPTIONS"
                    :key="opt.key"
                    type="button"
                    class="pc-seg-btn sort-seg-btn"
                    :class="{ active: sortMode === opt.key }"
                    :aria-pressed="sortMode === opt.key"
                    @click="sortMode = opt.key"
                  >
                    {{ isEn ? opt.en : opt.zh }}
                  </button>
                </div>
              </div>

              <div v-if="hasQuickChips" class="mfp-row">
                <label
                  v-if="quickChipVisible.noLegendMega"
                  class="filter-chip"
                  :class="{ active: onlyNoLegendMega }"
                  :title="t('排除 8 只传说超级团体战获取的传说/幻兽 Mega 与原始形态', 'Exclude the 8 Legendary/Mythical Mega & Primal forms from Mega Raids')"
                >
                  <input v-model="onlyNoLegendMega" type="checkbox" :disabled="!onlyNoLegendMega && filterStats.noLegendMega === 0" />
                  <span>{{ tf('不含传说 Mega ({n})', 'No Legendary Mega ({n})', { n: filterStats.noLegendMega }) }}</span>
                </label>
                <label
                  v-if="quickChipVisible.noRegularMega"
                  class="filter-chip"
                  :class="{ active: onlyNoRegularMega }"
                  :title="t('排除 29 只看概率刷取的非传说 Mega（保留主线赠送池：Ch.86 关都御三家四选一 + 大嘴娃/路卡利欧/班基拉斯，单档必得 4 只、其余 3 只御三家需野生刷取；以及 6 只里程碑必给：R5 沙奈朵/暴飞龙/烈咬陆鲨、对战塔 165F 巨金怪、培育屋孵蛋袋兽/差不多娃娃）', 'Exclude the 29 RNG-farmed non-legendary Megas (keeps the 7-form story pool—4 guaranteed per save: 1 of 4 Kanto starters in Ch.86 plus Mawile/Lucario/Tyranitar, while the other 3 starters require wild drops—plus 6 milestone Megas: R5 Gardevoir/Salamence/Garchomp, Tower 165F Metagross, and Day Care Kangaskhan/Audino)')"
                >
                  <input v-model="onlyNoRegularMega" type="checkbox" :disabled="!onlyNoRegularMega && filterStats.noRegularMega === 0" />
                  <span>{{ tf('不含刷取 Mega ({n})', 'No RNG Mega ({n})', { n: filterStats.noRegularMega }) }}</span>
                </label>
                <label v-if="quickChipVisible.zeroShiny" class="filter-chip" :class="{ active: onlyZeroShiny }">
                  <input v-model="onlyZeroShiny" type="checkbox" :disabled="!onlyZeroShiny && filterStats.zeroShiny === 0" />
                  <span>{{ tf('0 异色 ({n})', '0-Shiny ({n})', { n: filterStats.zeroShiny }) }}</span>
                </label>
                <label v-if="quickChipVisible.zeroTaste" class="filter-chip" :class="{ active: onlyZeroTaste }">
                  <input v-model="onlyZeroTaste" type="checkbox" :disabled="!onlyZeroTaste && filterStats.zeroTaste === 0" />
                  <span>{{ tf('0 口味 ({n})', '0-Taste ({n})', { n: filterStats.zeroTaste }) }}</span>
                </label>
                <label v-if="quickChipVisible.zeroRank" class="filter-chip" :class="{ active: onlyZeroRank }">
                  <input v-model="onlyZeroRank" type="checkbox" :disabled="!onlyZeroRank && filterStats.zeroRank === 0" />
                  <span>{{ tf('R0 ({n})', 'R0 ({n})', { n: filterStats.zeroRank }) }}</span>
                </label>
                <label v-if="quickChipVisible.zeroLegend" class="filter-chip" :class="{ active: onlyZeroLegend }">
                  <input v-model="onlyZeroLegend" type="checkbox" :disabled="!onlyZeroLegend && filterStats.zeroLegend === 0" />
                  <span>{{ !isBoss
                    ? tf('仅看 0 传说 ({n})', '0-Legend Only ({n})', { n: filterStats.zeroLegend })
                    : tf('0 传说 ({n})', '0-Legend ({n})', { n: filterStats.zeroLegend }) }}</span>
                </label>
                <label v-if="quickChipVisible.steady80" class="filter-chip" :class="{ active: onlySteady80 }">
                  <input v-model="onlySteady80" type="checkbox" :disabled="!onlySteady80 && filterStats.steady80 === 0" />
                  <span>{{ tf('稳过 ≥80% ({n})', '≥80% ({n})', { n: filterStats.steady80 }) }}</span>
                </label>
              </div>

              <div
                v-if="selectedDiff !== '0' && bucketMembers.length"
                ref="memberFilterBar"
                class="member-filter-bar"
                @keydown.esc="activeMemberId = null"
              >
                <div class="mf-head">
                  <span class="mf-title">{{ t('按持有情况筛选', 'Filter by Box') }}</span>
                  <button
                    v-if="bucketMembers.length > 12"
                    type="button"
                    class="mf-link-btn"
                    :aria-expanded="showAllMembers"
                    @click="showAllMembers = !showAllMembers"
                  >
                    {{ showAllMembers ? t('收起成员', 'Show Less') : tf('全部 {n} 只', 'All {n}', { n: bucketMembers.length }) }}
                  </button>
                </div>

                <div class="mf-chips">
                  <button
                    v-for="m in visiblePoolMembers"
                    :key="m.id"
                    type="button"
                    class="mf-chip"
                    :class="[`state-${getMemberState(m.id)}`, { 'options-open': activeMemberId === m.id }]"
                    :aria-expanded="m.everShiny || m.everTaste ? activeMemberId === m.id : undefined"
                    :aria-pressed="m.everShiny || m.everTaste ? undefined : getMemberState(m.id) === 'missing'"
                    :title="
                      m.everShiny || m.everTaste
                        ? t('设置持有条件', 'Set box filters')
                        : t('切换缺这只', 'Toggle Missing')
                    "
                    @click="selectBoxMember(m)"
                  >
                    <img :src="spriteUrl(m.id)" :alt="pokeName(m.id, m.nameZh)" width="22" height="22" class="mf-sprite" loading="lazy" />
                    <span class="mf-name">{{ pokeName(m.id, m.nameZh) }}</span>
                    <span v-if="getMemberState(m.id) === 'no-shiny'" class="mf-tag">{{ t('无闪', 'No Shiny') }}</span>
                    <span v-else-if="getMemberState(m.id) === 'no-taste'" class="mf-tag">{{ t('无味', 'No Taste') }}</span>
                    <span v-else-if="getMemberState(m.id) === 'no-shiny-no-taste'" class="mf-tag">{{ t('无闪无味', 'No Shiny / Taste') }}</span>
                    <span v-else-if="getMemberState(m.id) === 'missing'" class="mf-tag">{{ t('缺', 'Missing') }}</span>
                    <span v-else class="mf-cnt">×{{ m.count }}</span>
                  </button>
                </div>
                <div v-if="activeMember" class="mf-options" role="group" :aria-label="pokeName(activeMember.id, activeMember.nameZh)">
                  <span class="mf-name">{{ pokeName(activeMember.id, activeMember.nameZh) }}</span>
                  <button
                    type="button"
                    class="mf-chip mf-option state-no-shiny"
                    :aria-pressed="!!memberConstraints[activeMember.id]?.noShiny"
                    :disabled="!activeMember.everShiny || memberConstraints[activeMember.id]?.missing"
                    @click="toggleMemberConstraint(activeMember.id, 'noShiny')"
                  >
                    {{ t('缺异色（仍可普通）', 'No Shiny (regular allowed)') }}
                  </button>
                  <button
                    type="button"
                    class="mf-chip mf-option state-no-taste"
                    :aria-pressed="!!memberConstraints[activeMember.id]?.noTaste"
                    :disabled="!activeMember.everTaste || memberConstraints[activeMember.id]?.missing"
                    @click="toggleMemberConstraint(activeMember.id, 'noTaste')"
                  >
                    {{ t('未开口味（仅无味）', 'Taste not unlocked (untasted only)') }}
                  </button>
                  <button
                    type="button"
                    class="mf-chip mf-option state-missing"
                    :aria-pressed="!!memberConstraints[activeMember.id]?.missing"
                    @click="toggleMemberConstraint(activeMember.id, 'missing')"
                  >
                    {{ t('缺这只（排除相关阵容）', 'Missing (exclude teams with this Pokémon)') }}
                  </button>
                </div>
              </div>
            </div>

            <!-- 配队列表：有多阵容数据时用阵容卡，否则回退到 top10 -->
            <template v-if="hasSquads">
              <div v-if="resolvedSquads.length" class="teams-list">
                <div
                  v-for="(row, rIdx) in resolvedSquads"
                  :key="`${selectedDiff}-${row.squad.compKey}`"
                  class="team-row"
                  :class="{ 'is-featured': row.isLowestFirstClear }"
                >
                  <div class="tr-head">
                    <div class="tr-meta">
                      <span class="tr-rank">#{{ rIdx + 1 }}</span>
                      <span class="tr-wr" :class="winClass(row.activeVariant.winRate)">
                        {{ tf('胜率 {r}%', 'Win {r}%', { r: row.activeVariant.winRate }) }}
                      </span>
                      <span v-if="formatTurns(row.activeVariant.avgTurns)" class="tr-turns">{{ tf('平均 {n} 回合', 'Avg {n} turns', { n: formatTurns(row.activeVariant.avgTurns) }) }}</span>
                      <span
                        v-if="conclusionBadge(row.isLowestFirstClear, isBoss && row.squad.isZeroLegend)"
                        class="pc-badge"
                        :class="row.isLowestFirstClear ? 'pc-badge-purple' : 'pc-badge-neutral'"
                      >
                        {{ conclusionBadge(row.isLowestFirstClear, isBoss && row.squad.isZeroLegend) }}
                      </span>
                      <span v-if="!isBoss && teamLegendBadge(row.squad)" class="pc-badge pc-badge-neutral">
                        {{ teamLegendBadge(row.squad) }}
                      </span>
                      <span v-if="row.eligibleVariants.length === 1 && shinyDexCost(row.activeVariant.costSummary)" class="tr-turns">
                        {{ shinyDexCost(row.activeVariant.costSummary) }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="pc-btn pc-btn-sm"
                      @click="
                        copyBuild(
                          `${challengeKey}-${selectedDiff}-${row.squad.compKey}-${row.activeVariant.variantIdx}`,
                          row.squad.ids,
                          row.squad.namesZh,
                          row.activeVariant.monBuilds,
                          row.activeVariant.costSummary,
                          row.activeVariant.winRate,
                          row.activeVariant.avgTurns
                        )
                      "
                    >
                      {{
                        copiedKey === `${challengeKey}-${selectedDiff}-${row.squad.compKey}-${row.activeVariant.variantIdx}`
                          ? t('已复制', 'Copied')
                          : t('复制配队', 'Copy team')
                      }}
                    </button>
                  </div>

                  <TeamAvatarStrip
                    :ids="row.squad.ids"
                    :names="row.squad.ids.map((id, i) => pokeName(id, row.squad.namesZh[i]))"
                    :captions="row.activeVariant.monBuilds.map(slotCaption)"
                    :shinies="row.activeVariant.monBuilds.map((b) => b.s === 1)"
                    :highlights="row.activeVariant.monBuilds.map((b) => b.r > 0 || b.s === 1 || b.t > 0)"
                    :size="isBoss ? 'md' : iconSize"
                    show-order
                  />
                  <details v-if="row.eligibleVariants.length > 1" class="lc-rules tr-builds">
                    <summary>
                      {{ tf('切换养成档位（{n}）', 'Switch builds ({n})', { n: row.eligibleVariants.length }) }}
                      <span>{{ compactBuildCost(row.activeVariant.monBuilds, row.activeVariant.costSummary) }}</span>
                    </summary>
                    <div class="variant-bar" role="group" :aria-label="t('切换同阵容养成档位', 'Select Build Tier')">
                    <button
                      v-for="v in row.eligibleVariants"
                      :key="v.variantIdx"
                      type="button"
                      :aria-pressed="v.variantIdx === row.activeVariant.variantIdx"
                      class="vb-pill"
                      :class="{ active: v.variantIdx === row.activeVariant.variantIdx }"
                      :title="trCostStr(v.costSummary) + turnsSuffix(v.avgTurns)"
                      @click="selectVariant(row.squad.compKey, v.variantIdx)"
                    >
                      <span class="vb-wr" :class="winClass(v.winRate)">{{ v.winRate }}%</span>
                      <span class="vb-cost">{{ compactBuildCost(v.monBuilds, v.costSummary) }}</span>
                    </button>
                    </div>
                  </details>
                  <span v-else class="tr-turns">{{ compactBuildCost(row.activeVariant.monBuilds, row.activeVariant.costSummary) }}</span>
                </div>
              </div>
              <div v-else class="pc-empty empty-filter-box">
                <span>{{ t('没有符合筛选的阵容。', 'No squads match the filters.') }}</span>
                <button type="button" class="pc-btn pc-btn-sm" @click="clearAllFilters">{{ t('重置筛选', 'Reset Filters') }}</button>
              </div>
            </template>

            <template v-else>
              <div v-if="displayedTeams.length" class="teams-list">
                <div v-for="(tm, tIdx) in displayedTeams" :key="`${selectedDiff}-${tm.rank}-${tm.ids.join('-')}`" class="team-row">
                  <div class="tr-head">
                    <div class="tr-meta">
                      <span class="tr-rank">#{{ tIdx + 1 }}</span>
                      <span class="tr-wr" :class="winClass(tm.winRate)">{{ tf('胜率 {r}%', 'Win {r}%', { r: tm.winRate }) }}</span>
                      <span v-if="formatTurns(tm.avgTurns)" class="tr-turns">{{ tf('平均 {n} 回合', 'Avg {n} turns', { n: formatTurns(tm.avgTurns) }) }}</span>
                      <span
                        v-if="conclusionBadge(tm === lowestFallbackTeam, isBoss && tm.isZeroLegend)"
                        class="pc-badge"
                        :class="tm === lowestFallbackTeam ? 'pc-badge-purple' : 'pc-badge-neutral'"
                      >
                        {{ conclusionBadge(tm === lowestFallbackTeam, isBoss && tm.isZeroLegend) }}
                      </span>
                      <span v-if="!isBoss && teamLegendBadge(tm)" class="pc-badge pc-badge-neutral">
                        {{ teamLegendBadge(tm) }}
                      </span>
                      <span v-if="shinyDexCost(tm.costSummary)" class="tr-turns">{{ shinyDexCost(tm.costSummary) }}</span>
                    </div>
                    <button
                      type="button"
                      class="pc-btn pc-btn-sm"
                      @click="copyBuild(`${challengeKey}-${selectedDiff}-${tm.rank}`, tm.ids, tm.namesZh, tm.monBuilds, tm.costSummary || tm.tierLabel, tm.winRate, tm.avgTurns)"
                    >
                      {{ copiedKey === `${challengeKey}-${selectedDiff}-${tm.rank}` ? t('已复制', 'Copied') : t('复制', 'Copy') }}
                    </button>
                  </div>

                  <TeamAvatarStrip
                    :ids="tm.ids"
                    :names="tm.ids.map((id, i) => pokeName(id, tm.namesZh[i]))"
                    :captions="tm.monBuilds?.map(slotCaption)"
                    :shinies="tm.monBuilds?.map((b) => b.s === 1)"
                    :highlights="tm.monBuilds?.map((b) => b.r > 0 || b.s === 1 || b.t > 0)"
                    :size="isBoss ? 'md' : iconSize"
                    show-order
                  />
                </div>
              </div>
              <div v-else class="pc-empty empty-filter-box">
                <span>{{ t('没有符合筛选的配队。', 'No teams match the filters.') }}</span>
                <button type="button" class="pc-btn pc-btn-sm" @click="clearAllFilters">{{ t('重置筛选', 'Reset Filters') }}</button>
              </div>
            </template>
          </template>
        </div>

        <!-- 普通难度单队通刷参考 -->
        <details v-if="isBoss && currentBoss && selectedDiff === '0'" class="pc-details">
          <summary>{{ t('普通难度单队通刷参考', 'Normal Single-Team Sweeps') }}</summary>
          <div class="univ-stack">
            <div v-for="grp in UNIVERSAL_GROUPS" :key="grp.key" class="univ-group">
              <div class="univ-title">{{ grp.title }}</div>
              <div class="teams-list">
                <div v-for="u in (universal[grp.key] || []).slice(0, 3)" :key="`${grp.key}-${u.rank}`" class="team-row">
                  <div class="tr-head">
                    <div class="tr-meta">
                      <span class="tr-rank">#{{ u.rank }}</span>
                      <span class="pc-badge pc-badge-ok">{{ tf('最低 {m}% · 平均 {a}%', 'Min {m}% · Avg {a}%', { m: u.minWinRate, a: u.avgWinRate }) }}</span>
                      <span v-if="formatTurns(u.avgTurns)" class="tr-turns">{{ tf('平均 {n} 回合', 'Avg {n} turns', { n: formatTurns(u.avgTurns) }) }}</span>
                    </div>
                  </div>
                  <TeamAvatarStrip :ids="u.ids" :names="u.ids.map((id: number, i: number) => pokeName(id, u.namesZh[i]))" size="md" show-order />
                </div>
              </div>
            </div>
          </div>
        </details>
      </section>
    </div>
  </div>
</template>

<style scoped>
.lc-wrap {
  --vp-c-brand-1: var(--accent);
  --vp-c-brand-soft: var(--tint);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.lc-wrap .lc-mode {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-bottom: 8px;
}
.lc-mode .pc-seg-btn { white-space: normal; min-width: 0; }

.lc-freeze-alert, .lc-rules {
  font-size: var(--pc-fs-sm);
  line-height: 1.5;
  color: var(--vp-c-text-2);
}
.lc-freeze-alert {
  border-inline-start: 3px solid var(--pc-warn);
  padding-inline: 10px;
  margin-bottom: 12px;
}
.lc-freeze-alert.is-offline-ok { border-color: var(--pc-ok); }
.lc-freeze-alert summary, .lc-rules summary {
  padding: 6px 0;
  color: var(--vp-c-text-1);
  font-weight: 600;
  cursor: pointer;
}
.lc-wrap summary::marker, .lc-wrap summary:hover { color: var(--accent); }
.lc-wrap .lc-freeze-alert p { margin: 0 0 6px; line-height: 1.55; }
.lc-sheet { container-type: inline-size; }
.lc-sheet > .lc-rules { margin-bottom: 8px; }
.lc-sheet > .lc-rules[open] { padding-bottom: 8px; border-bottom: 1px dashed var(--keyline); }

/* 布局：移动端上下堆叠，桌面端左右分栏 */
.lc-layout {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.lc-layout.lc-layout-league {
  display: block;
}

.lc-main {
  min-width: 0;
}

.lc-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  margin-bottom: 0;
  min-width: 0;
}

.lc-side .lc-search {
  flex: none;
  width: 100%;
  min-width: 0;
  max-width: none;
  height: 32px;
  font-size: var(--pc-fs-sm);
}

/* 神兽列表：所有宽度都按地区分组；窄屏限高可滚动，桌面端为吸顶侧栏 */
.lc-boss-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 146px;
  padding: 3px;
  scroll-padding: 32px 0 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.lc-group-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: 4px;
}

.lc-group-grid.mega-raid-grid {
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
}

.mega-raid-order,
.mega-raid-cost {
  font-size: var(--pc-fs-xs);
  font-variant-numeric: tabular-nums;
  color: var(--pc-muted);
}

.mega-raid-cost {
  margin-top: auto;
  overflow-wrap: anywhere;
}

.lc-region {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 6px 4px 4px;
  background: var(--pc-card-bg);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
}

.lc-boss-empty {
  padding: 12px 4px;
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
}

.lc-boss {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding: 4px;
  border-radius: var(--pc-r-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: var(--pc-fs-xs);
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.lc-boss:hover {
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
}

.lc-boss.active {
  background: var(--vp-c-brand-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  font-weight: 700;
}

.lc-boss-sprite {
  width: 40px;
  height: 40px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.lc-boss-name {
  max-width: 100%;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.lc-main-empty {
  margin: 12px 0;
}

@media (min-width: 1080px) {
  .lc-layout {
    display: grid;
    grid-template-columns: 232px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  .lc-side {
    position: sticky;
    top: calc(var(--vp-nav-height, 64px) + 16px);
    max-height: calc(100vh - var(--vp-nav-height, 64px) - 32px);
    margin-bottom: 12px;
  }

  .lc-boss-list {
    flex: 1 1 auto;
    min-height: 0;
    max-height: none;
  }

  .lc-group-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

/* 神兽详情头 */
.boss-hero {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 14px;
  padding: 8px 14px 8px 8px;
  border-block: 1px solid var(--keyline);
  border-radius: 6px;
  margin-bottom: 8px;
}

.lc-peak {
  display: grid;
  gap: 2px;
  padding-inline-start: 14px;
  border-inline-start: 1px dashed var(--keyline);
  text-align: end;
  font-size: var(--pc-fs-xs);
  line-height: 1.3;
}
.lc-peak strong { font-size: var(--pc-fs-xl); color: var(--accent); }

.bh-sprite {
  width: 84px;
  height: 84px;
  object-fit: contain;
  image-rendering: pixelated;
  filter: drop-shadow(0 2px 0 var(--stamp)) drop-shadow(0 -1px 0 white);
}

.bh-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bh-name {
  font-size: var(--pc-fs-xl);
  color: var(--vp-c-text-1);
}

.mega-raid-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.lc-wrap :is(.mega-raid-tags, .mega-raid-grid, .league-member) .pc-badge {
  padding: 0;
  background: none;
  border: none;
  color: var(--vp-c-text-2);
  font-size: var(--pc-fs-xs);
  white-space: normal;
  line-height: 1.45;
}
.lc-wrap .mega-raid-tags > span + span { border-left: 1px solid var(--keyline); padding-left: 6px; }
.mega-raid-tags .pc-btn { max-width: 100%; white-space: normal; height: auto; }

.lc-wrap .mega-raid-rules p {
  margin: 0;
}

.lc-wrap .mega-raid-rules p + p {
  margin-top: 4px;
}

.bh-sprite-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  width: 124px;
  height: 88px;
  background: var(--atlas-places) 60% calc(var(--entry) * 100% / 12) / auto 1300% no-repeat;
  image-rendering: pixelated;
  border-radius: 4px;
  cursor: pointer;
}
.bh-sprite-link:disabled { cursor: default; }
.bh-sprite-link:enabled:hover {
  box-shadow: 0 0 0 2px var(--accent);
}

.bh-dex-dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--vp-c-bg);
  border: 1px solid var(--pc-border);
  color: var(--pc-muted);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.bh-sprite-link:hover .bh-dex-dot {
  background: var(--ink);
  border-color: var(--stamp);
  color: #ffffff;
}

/* 难度切换 */
.diff-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 68px), 1fr));
  gap: 4px;
  margin-bottom: 8px;
}

.diff-tab {
  padding: 7px 4px;
  min-height: 36px;
  border-radius: 5px;
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  line-height: 1.35;
  white-space: normal;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.diff-tab:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
}

.diff-tab.active,
.diff-tab.active:hover:not(:disabled),
.diff-tab.active:focus-visible {
  border-color: var(--keyline);
  background: var(--tint);
  color: var(--accent);
}

.diff-tab:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.league-regions,
.league-diffs {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 110px), 1fr));
}

.league-regions .diff-tab,
.league-diffs .diff-tab {
  white-space: normal;
}

.tab-detail {
  display: block;
  margin-top: 4px;
  font-size: var(--pc-fs-xs);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.league-hero {
  padding: 12px 14px;
  border-block: 1px solid var(--keyline);
  border-radius: 6px;
}
.league-title::before {
  content: '';
  width: 38px;
  height: 38px;
  background: var(--atlas-marks) 0 calc(var(--entry) * 100% / 12) / 100% 1300% no-repeat;
  image-rendering: pixelated;
}

.league-title,
.league-member {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.lc-wrap .league-members {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0;
  padding: 0;
  list-style-type: none;
}

.lc-wrap .league-member {
  margin: 0;
  padding: 2px 8px 2px 0;
  border-right: 1px solid var(--keyline);
  font-size: var(--pc-fs-sm);
}

.lc-wrap .league-rules,
.lc-wrap .normal-rules {
  margin: 0;
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
  line-height: 1.5;
}

.league-kpis {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
  font-size: var(--pc-fs-sm);
}
.league-kpis strong, .tr-verdict, .lc-count { color: var(--accent); font-weight: 750; }
.league-kpis, .lc-wrap .elite-note { margin-bottom: 10px; }

.lc-recommendation .pc-seg-btn {
  flex: 1 1 auto;
  padding-inline: 8px;
}

.lc-icon-size {
  margin-inline-start: auto;
}

.no-elite-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  margin-bottom: 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
}

/* 更多筛选 */
.list-toolbar {
  padding: 6px 8px;
  border-block: 1px solid var(--keyline);
  font-size: var(--pc-fs-sm);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.more-filter-btn.active {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.mfb-caret {
  display: inline-block;
  transition: transform 0.16s ease;
}

.mfb-caret.open {
  transform: rotate(180deg);
}

.more-filters {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
}

.lc-wrap .shiny-dex-note {
  margin: 0;
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
}

.mfp-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.lc-recommendation { margin-inline-start: auto; max-width: 100%; }
.lc-wrap :is(.mf-chip, .filter-chip, .vb-pill, .mf-link-btn, .mf-clear-btn, .pc-btn) {
  min-height: 34px;
  max-width: 100%;
  border-radius: 5px;
  font-size: var(--pc-fs-xs);
}
.lc-wrap .member-filter-bar { padding: 10px; border-radius: 5px; }

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--vp-c-text-2);
  cursor: pointer;
  user-select: none;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.filter-chip input {
  margin: 0;
  accent-color: var(--vp-c-brand-1);
}

.filter-chip:has(input:disabled) {
  opacity: 0.55;
  cursor: not-allowed;
}

.filter-chip:hover:not(:has(input:disabled)) {
  border-color: var(--vp-c-brand-1);
}

.filter-chip.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

/* 成员持有筛选 */
.member-filter-bar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--pc-border);
}

.mf-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px 10px;
}

.mf-title {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.mf-link-btn,
.mf-clear-btn {
  padding: 2px 8px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: transparent;
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  color: var(--vp-c-brand-1);
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.mf-clear-btn {
  color: var(--vp-c-danger-1, #e5484d);
  border-color: rgba(229, 72, 77, 0.35);
}

.mf-link-btn:hover {
  background: var(--vp-c-brand-soft);
  border-color: var(--vp-c-brand-1);
}

.mf-clear-btn:hover {
  background: rgba(229, 72, 77, 0.08);
  border-color: var(--vp-c-danger-1, #e5484d);
}

.mf-chips,
.mf-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mf-options {
  align-items: center;
  padding-top: 6px;
  border-top: 1px solid var(--pc-border);
  font-size: var(--pc-fs-xs);
}

.mf-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px 2px 4px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.mf-chip:hover {
  border-color: var(--vp-c-brand-1);
}

.mf-chip.state-no-shiny {
  --mf-state: #a15c00;
}

.mf-chip.state-no-taste {
  --mf-state: #087782;
}

.mf-chip.state-no-shiny-no-taste {
  --mf-state: #753fad;
}

.mf-chip.state-missing {
  --mf-state: #bd333b;
}

.mf-chip:not(.mf-option, .state-none),
.mf-option[aria-pressed='true']:not(:disabled) {
  border-color: var(--mf-state, var(--pc-border));
}

.mf-chip.options-open,
.mf-option[aria-pressed='true']:not(:disabled) {
  box-shadow: 0 0 0 1px var(--mf-state, var(--vp-c-brand-1)) inset;
}

.mf-option {
  padding: 2px 8px;
}

.mf-option:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.mf-chip.state-missing .mf-name {
  text-decoration: line-through;
  opacity: 0.72;
}

.mf-sprite {
  width: 22px;
  height: 22px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.mf-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.mf-cnt {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.mf-tag {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  padding: 0 5px;
  border-radius: var(--pc-r-pill);
  line-height: 1.45;
  background: var(--mf-state);
  color: #ffffff;
  white-space: nowrap;
}

/* 胜率配色 */
.wr-hi {
  color: var(--pc-ok);
}

.wr-mid {
  color: var(--pc-warn);
}

.wr-lo {
  color: var(--pc-muted);
}

/* 养成档位切换栏 */
.variant-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  padding: 4px 8px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
}

.tr-builds summary { color: var(--accent); }
.tr-builds summary span { margin-inline-start: 6px; color: var(--vp-c-text-2); }
.tr-materials summary { color: var(--vp-c-text-2); font-weight: 500; }
.tr-builds + .tr-materials { margin-top: -8px; }

.vb-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  max-width: 100%;
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: var(--pc-fs-xs);
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, box-shadow 0.14s ease;
}

.vb-pill:hover {
  border-color: var(--vp-c-brand-1);
}

.vb-pill.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-text-1);
  box-shadow: 0 0 0 1px var(--vp-c-brand-1) inset;
}

.vb-wr {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.vb-cost {
  color: var(--vp-c-text-2);
  white-space: normal;
  overflow-wrap: anywhere;
}

/* 配队卡 */
.empty-filter-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 24px 16px;
}

.teams-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.team-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  min-width: 0;
  font-size: var(--pc-fs-sm);
}
.team-row.is-featured { border-color: var(--keyline); border-top: 3px solid var(--accent); }
.tr-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  border-bottom: 1px dashed var(--keyline);
  padding-bottom: 8px;
  align-items: center;
  gap: 8px;
}

.tr-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.tr-rank {
  font-weight: 800;
  font-size: var(--pc-fs-md);
  color: var(--vp-c-text-1);
  min-width: 28px;
  font-variant-numeric: tabular-nums;
}

.tr-wr {
  font-size: var(--pc-fs-lg);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.tr-turns {
  font-size: var(--pc-fs-sm);
  font-weight: 500;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

@media (max-width: 1079px) {
  .lc-wrap .lc-mode { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lc-layout { gap: 10px; }
  .lc-side { padding: 6px; }
  .lc-boss-list { flex-direction: row; overflow: auto; }
  .lc-group, .lc-group-grid.mega-raid-grid { flex: none; }
  .lc-group-grid, .lc-group-grid.mega-raid-grid { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: 88px; }
  .lc-group-grid.mega-raid-grid { grid-auto-columns: 154px; align-items: start; }
  .lc-region { left: 0; width: fit-content; padding-block: 0; }
  .lc-boss-list:has(.mega-raid-grid) { max-height: 196px; }
}
@container (max-width: 520px) {
  .boss-hero { grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; padding: 6px; }
  .bh-sprite-link { width: 86px; height: 74px; }
  .bh-sprite { width: 72px; height: 72px; }
  .lc-peak { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; border: 0; border-top: 1px dashed var(--keyline); padding: 5px 4px 0; }
  .lc-peak strong { font-size: var(--pc-fs-lg); }
  .lc-recommendation { width: 100%; }
  .lc-recommendation .pc-seg-btn { min-width: 0; flex: 1; padding-inline: 3px; white-space: normal; }
  .more-filters { padding: 4px; }
  .lc-wrap .member-filter-bar { padding: 6px; }
  .team-row { padding: 9px; }
}
@media (prefers-reduced-motion: reduce) {
  .lc-wrap :is(button, .filter-chip, .mfb-caret, .bh-dex-dot) { transition: none; }
}
@media (max-width: 480px) {
  .team-row {
    padding-inline: 8px;
  }

  .tr-head,
  .tr-meta {
    column-gap: 4px;
  }

  .tr-rank {
    min-width: 0;
  }

  .tr-wr {
    font-size: var(--pc-fs-md);
  }

  .tr-head .pc-badge,
  .tr-head .pc-btn {
    padding-inline: 5px;
  }
}

/* 普通难度通刷参考 */
.univ-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.univ-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.univ-title {
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  color: var(--vp-c-text-1);
}
</style>
