<script setup lang="ts">
import OfficialMegaRaidTips from './OfficialMegaRaidTips.vue';
import EliteBoxResult from './EliteBoxResult.vue';
import { withLowDex, lowDexMemberMatch } from '../utils/eliteLowDex.mjs';
import { createStoneFilter } from '../utils/eliteStoneFilter.mjs';
import megaGuide from '../../data/mega-guide.json';
import { groudon, groudonSquads } from '../utils/primalGroudon.mjs';
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { readSetting, saveSetting } from '../utils/boxTeam/session';
import { guideTarget } from '../utils/eliteBoxView.mjs';
import { isDeoxys, isGenesectDrive } from '../utils/challengeForms.mjs';
import { useRouter } from 'vitepress';
import { QUOTA_LIMIT, matchesQuota, selectQuotaSquads, quotaKeyFor } from '../../../../shared/challenge-quotas.mjs';
import { compareRecommendation, variantLineup } from '../../../../shared/challenge-recommendations.mjs';
import challengesData from '../../data/legend-challenges.json';
import eliteReleaseRaw from '../../data/legend-elite-v1.json?raw';
import captureUnionRaw from '../../data/capture-union-v1.json?raw';
import dexReleaseRaw from '../../data/capture-dex-101.json?raw';
import { withDexRelease } from '../../../../shared/capture-dex-101.mjs';
import { withEliteRelease, distinctCaptureVariants } from '../../../../shared/elite-release.mjs';
import captureData from '../../data/legend-capture-challenges.json';
import leagueChallengesData from '../../data/league-challenges.json';
import megaRaidData from '../../data/mega-raid-challenges.json';
import chapterMegaRaidData from '../../data/chapter-mega-raids.json';
import metaData from '../../data/meta.json';
import pokedexFull from '../../data/pokedex-full.json';
import { challengeRegion, DEX_REGIONS, type ChallengeRegionKey, type TeamIconSizeKey } from '../utils/pageContext';
import TeamAvatarStrip from './TeamAvatarStrip.vue';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';
import { useLocale, regionZh } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { GEM_FUSE, GEM_FUSE_TOP, GEM_PRICES, NORMAL_ZONE_KNOBS, R5_MILESTONE_MEGA_IDS, RANK_GEM_TIERS } from '../utils/legendChallengeMeta';

const { isEn, t, tf, pokeName, regionName, typeName } = useLocale();
const { trCostText: trCostStr, trMove, trTerm } = useDomainI18n();
const router = useRouter();

const dexNumById = new Map(pokedexFull.list.map(({ id, num }) => [id, num]));
const gemTierById = new Map(pokedexFull.list.map(({ id, rarity }) => [id, RANK_GEM_TIERS[rarity]]));


type EliteDiffKey = '1' | '2' | '3' | '4' | '5';
type DiffKey = '0' | EliteDiffKey | 'chroma';
type RaidDiffKey = 'capture' | EliteDiffKey | 'chroma';
type ChapterDiffKey = 'normal' | 'shiny';
type ChallengeMode = 'boss' | 'league' | 'mega-raid' | 'chapter-mega-raid';
type MemberConstraint = 'noShiny' | 'noTaste' | 'missing';

const DIFF_META: { key: DiffKey; zh: string; en: string }[] = [
  { key: '0', zh: '普通', en: 'Normal' },
  { key: '1', zh: '精英 I', en: 'Elite I' },
  { key: '2', zh: '精英 II', en: 'Elite II' },
  { key: '3', zh: '精英 III', en: 'Elite III' },
  { key: '4', zh: '精英 IV', en: 'Elite IV' },
  { key: '5', zh: '精英 V', en: 'Elite V' },
  { key: 'chroma', zh: '异色', en: 'Shiny Raid' }
];

const ICON_SIZES: { key: TeamIconSizeKey; zh: string; en: string }[] = [
  { key: 'sm', zh: '小', en: 'Small' },
  { key: 'md', zh: '中', en: 'Medium' },
  { key: 'lg', zh: '大', en: 'Large' }
];

function trNoEliteReason(r?: string | null): string {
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

interface RankMaterials {
  counts: number[];
  fusedCommon: number;
  counterValue: number;
}

interface QuotaBuild {
  sources?: ('regular' | 'preferred' | 'special' | 'history')[];
  evidence?: { wins: number; n: number; ci95: number[] };
  rankMaterials?: RankMaterials;
  monBuilds?: MonBuild[];
  axisCode?: string;
  isZeroShiny?: boolean;
  isZeroTaste?: boolean;
  isZeroRank?: boolean;
}

interface ChallengeTeam extends QuotaBuild {
  rank: number;
  ids: number[];
  namesZh: string[];
  tierIdx?: number;
  tierKey: string;
  tierLabel: string;
  costScore?: number;
  costSummary?: string;
  shinyDexReqs?: Record<string, number>;
  winRate: number;
  oldWinRate?: number;
  avgKo: number;
  avgTurns: number;
  bossHp?: number;
  isZeroLegend?: boolean;
  legendCount?: number;
}

interface SquadVariant extends QuotaBuild {
  measured?: object;
  lowDex?: { request: object; registered: Record<string, number> };
  dexCheck?: { wins: number; trials: number; need: number; saved: number; sourceIdx: number };
  orderIds?: number[];
  capture?: { expectedRuns: number; expectedSteps: number; expectedSeconds: number };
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
}

type DisplayVariant = SquadVariant & { monBuilds: MonBuild[]; includesR5Unlock: boolean };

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
  captureUnion?: boolean;
  dexRelease?: string;
  combatOnly?: 'roam' | 'raid';
  union?: { history?: { tested: number } };
  gameVersion?: string;
  release?: string;
  repeat?: {
    minRate: number;
    build: string;
    catchRate: number;
    version: string;
    misses: { label: string; en: string; rate: number; n: number; ci95: number[] }[];
    union?: {
      regular: { teams: number };
      preferred: { teams: number };
      shared: number;
      dual: { teams: number };
      specialOnly: number;
      combined: { teams: number; variants: number };
    };
  };
  forms?: Record<number, DiffBucket>;
  elite?: number;
  minTierKey: string;
  minTierLabel: string;
  minCostSummary?: string;
  minCostScore?: number;
  bossHp?: number;
  top10: ChallengeTeam[];
  squads?: ChallengeSquad[];
  trials?: number;
  testedBuilds?: number;
  bestTestedWinRate?: number;
}

// Keep the large snapshots as strings during bundling, then parse only on the challenge page.
const eliteRelease = JSON.parse(eliteReleaseRaw);
const freshCapture = withDexRelease(JSON.parse(captureUnionRaw), JSON.parse(dexReleaseRaw)) as {
  build?: string; normal: Record<string, DiffBucket>; shiny: Record<string, DiffBucket>; catchRate?: number;
};
// A versioned release owns the entire shiny list, including empty results.
const captureBuckets = freshCapture.build ? freshCapture.shiny
  : { ...(captureData.bosses as Record<string, DiffBucket>), ...freshCapture.shiny };
const shinyCatchRate = freshCapture.catchRate ?? captureData.catchRate;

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
  capture?: DiffBucket;
  eliteReward?: { kind: 'gem'; type: string; zh: string; en: string };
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

const bosses: BossChallenge[] = withEliteRelease((challengesData as unknown as { bosses: BossChallenge[] }).bosses || [], eliteRelease)
  .map((boss: BossChallenge) => freshCapture.normal[boss.foeId]
    ? { ...boss, normal: freshCapture.normal[boss.foeId] } : boss);
const universal = (challengesData as unknown as { universal?: Record<string, any[]> }).universal || {};
const leagues = (leagueChallengesData as { leagues: LeagueChallenge[] }).leagues;
const megaRaids = [...(megaRaidData as { bosses: MegaRaidChallenge[] }).bosses]
  .sort((a, b) => a.rotationOrder - b.rotationOrder);
const chapterMegaRaids = (chapterMegaRaidData as { bosses: ChapterMegaRaidChallenge[] }).bosses;
const LEGENDARY_MEGA_IDS = new Set(megaRaids.map((b) => b.foeId));
const REGULAR_MEGA_IDS = new Set(
  (pokedexFull.list as { id: number; cat?: string }[])
    .filter((p) => p.cat === 'mega' && !LEGENDARY_MEGA_IDS.has(p.id))
    .map((p) => p.id)
);
const isNoRegularMega = createStoneFilter(REGULAR_MEGA_IDS, R5_MILESTONE_MEGA_IDS);
const typeColors: Record<string, { color: string }> = metaData.types;

const regionFilter = challengeRegion;
const mode = ref<ChallengeMode>('boss');
const teamSource = ref<'public' | 'box'>('public');
const selectedLeagueRegion = ref<ChallengeRegionKey>('kanto');
const searchQuery = ref('');
const selectedFoeId = ref<number>(bosses[0]?.foeId ?? 150);
const selectedMegaRaidId = ref(megaRaids[0].foeId);
const selectedChapterMegaRaidId = ref(chapterMegaRaids[0].foeId);
const bossDiff = ref<DiffKey>('1');
const leagueDiff = ref<EliteDiffKey>('1');
const megaRaidDiff = ref<RaidDiffKey>('capture');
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
const challengeResolved = ref(false);

function selectChallengeFromUrl() {
  let params = new URLSearchParams(window.location.search);
  if (readSetting('elite/source') === 'box' && !['mode','boss','region','diff'].some(key => params.has(key))) {
    params = new URLSearchParams(readSetting('elite/challenge'));
  }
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
    megaRaidDiff.value = diff && diff !== '0' ? diff : 'capture';
    return;
  }
  mode.value = raw === null && requestedMode === 'league' ? 'league' : 'boss';
  if (isLeague.value) {
    if (region && region !== 'all') {
      regionFilter.value = 'all';
      selectedLeagueRegion.value = region;
    }
    leagueDiff.value = diff && diff !== '0' && diff !== 'chroma' ? diff : '1';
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
  if (diff === 'chroma' && isGenesectDrive(target.foeId)) {
    teamSource.value = 'box';
    bossDiff.value = diff;
  } else if (!target.hasElite) {
    bossDiff.value = '0';
  } else if (diff) {
    bossDiff.value = diff;
  }
}

function selectDifficulty(diff: DiffKey | RaidDiffKey | ChapterDiffKey) {
  if (diff === 'normal' || diff === 'shiny') chapterMegaRaidDiff.value = diff;
  else if (isMegaRaid.value && diff !== '0') megaRaidDiff.value = diff;
  else if (isBoss.value && diff !== 'capture') bossDiff.value = diff;
  else if (isLeague.value && diff !== '0' && diff !== 'capture' && diff !== 'chroma') leagueDiff.value = diff;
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
  challengeResolved.value = true;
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
        (captureBuckets[b.foeId]?.dexRelease && lowDexMemberMatch(b.foeId, q, pokeName)) ||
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

const driveCapture = computed(() => teamSource.value === 'box' && isGenesectDrive(currentBoss.value?.foeId));
watch(
  [currentBoss,driveCapture],
  ([b,canCapture]) => {
    if (!b) return;
    if (canCapture && bossDiff.value === 'chroma') return;
    if (!b.hasElite && bossDiff.value !== '0') {
      bossDiff.value = '0';
    }
  },
  { immediate: true }
);

// The shiny archive still stores the weekly rotation under its shared zone.
function shinyBucket(id: number): DiffBucket | undefined {
  if (freshCapture.shiny[id]) return freshCapture.shiny[id];
  if (isDeoxys(id)) return captureBuckets[386]?.forms?.[id] ?? captureBuckets[id];
  const bucket = captureBuckets[id];
  return bucket?.forms?.[id] ?? bucket;
}

function getBucket(b: BossChallenge, diff: DiffKey): DiffBucket | null {
  if (diff === '0') return b.normal;
  if (diff === 'chroma') return shinyBucket(b.foeId) ?? null;
  return b.elites?.[diff] ?? null;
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

function getMegaBucket(raid: MegaRaidChallenge, diff: RaidDiffKey): DiffBucket | null {
  if (diff === 'capture') return raid.capture?.repeat ? raid.capture : null;
  if (diff === 'chroma') return captureBuckets[raid.foeId] ?? null;
  // 旧版精英 I 的重复挑战数据不适用于正式首通。
  const bucket = raid.elites[diff];
  return diff === '1' && bucket?.repeat ? null : bucket ?? null;
}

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
  const raid = currentMegaRaid.value;
  const options = DIFF_META.filter(({ key }) => {
    if (key === '0') return isBoss.value;
    if (key !== 'chroma') return true;
    const id = raid?.foeId ?? (isBoss.value ? currentBoss.value?.foeId : undefined);
    return id != null && (Boolean(shinyBucket(id)) || (isBoss.value && driveCapture.value));
  }).map(({ key, zh, en }) => ({
    key, zh, en,
    bucket: key === '0' ? undefined : raid ? getMegaBucket(raid, key) ?? undefined
      : key === 'chroma' ? shinyBucket(currentBoss.value?.foeId ?? 0) : currentLeague.value?.elites[key]
  }));
  return raid ? [
    { key: 'capture' as const, zh: '普通捕获', en: 'Normal Capture', bucket: getMegaBucket(raid, 'capture') ?? undefined },
    ...options
  ] : options;
});

watch([currentLeague, currentMegaRaid, currentChapterMegaRaid, selectedDiff, currentBoss], ([league, raid, chapterRaid, diff, boss]) => {
  const raidBoss = chapterRaid ?? raid;
  if (!league && !raidBoss && !(isBoss.value && boss)) return;
  const url = new URL(window.location.href);
  if (raidBoss) {
    url.searchParams.set('mode', chapterRaid ? 'chapter-mega-raid' : 'mega-raid');
    url.searchParams.set('boss', String(raidBoss.foeId));
    url.searchParams.delete('region');
  } else if (league) {
    url.searchParams.set('mode', 'league');
    url.searchParams.set('region', league.region);
    url.searchParams.delete('boss');
  } else if (isBoss.value && boss) {
    url.searchParams.set('mode', 'boss');
    url.searchParams.set('boss', String(boss.foeId));
    url.searchParams.delete('region');
  }
  url.searchParams.set('diff', diff);
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
});

const heroBoss = computed(() => currentChapterMegaRaid.value ?? currentMegaRaid.value ?? (isBoss.value ? currentBoss.value : null));
// Resolve the client-side challenge link before loading local Box controls.
const BoxTeamPanel = defineAsyncComponent(() => import('./BoxTeamPanel.vue'));
const EliteBoxSettings = defineAsyncComponent(() => import('./EliteBoxSettings.vue'));
const EliteTeamSimulation = defineAsyncComponent(() => import('./EliteTeamSimulation.vue'));
const hasGroudonTeams = computed(() => currentMegaRaid.value?.foeId === groudon.id);
const officialPicks = computed(() => megaGuide.legendRaids.find(r => r.foeId === currentMegaRaid.value?.foeId)?.officialTips ?? []);
const eliteTarget = computed(() => guideTarget(mode.value,
  currentLeague.value ?? heroBoss.value, selectedDiff.value));
const entry = ref<{ ready: boolean; night: boolean; context: Record<string, unknown> }>();
watch([teamSource, eliteTarget], ([source, target]) => {
  if (source !== 'box' || !target) return;
  const chosen = currentLeague.value ? {region:currentLeague.value.region} : {boss:String(heroBoss.value!.foeId)};
  saveSetting('elite/challenge', {mode:mode.value,...chosen,diff:selectedDiff.value});
});
watch([teamSource, () => eliteTarget.value?.id], ([, id]) => {
  if (!id) teamSource.value = 'public';
  entry.value = undefined;
});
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
  if (isMegaRaid.value) return currentMegaRaid.value ? getMegaBucket(currentMegaRaid.value, megaRaidDiff.value) : null;
  if (isLeague.value) return currentLeague.value?.elites[leagueDiff.value] ?? null;
  if (!currentBoss.value) return null;
  return getBucket(currentBoss.value, bossDiff.value);
});

const isNormalCapture = computed(() => isBoss.value && selectedDiff.value === '0');
const normalKnobs = computed(() => {
  const boss = currentBoss.value;
  return isNormalCapture.value && boss?.kind === 'zone' ? NORMAL_ZONE_KNOBS[boss.key] : undefined;
});
const isChroma = computed(() => selectedDiff.value === 'chroma');
const isMegaCapture = computed(() => isMegaRaid.value && selectedDiff.value === 'capture');
const repeatRaid = computed(() => isMegaCapture.value ? currentBucket.value?.repeat : undefined);
const isCaptureRanked = computed(() => isNormalCapture.value || isChroma.value);

const eliteFirstClear = computed(() => isBoss.value && !isNormalCapture.value && !isChroma.value && currentBucket.value?.release === '1.0.0');
const isDualCapture = computed(() => isCaptureRanked.value && currentBucket.value?.captureUnion === true);
function repeatEvidence(build: SquadVariant) {
  const e = build.evidence;
  if (!repeatRaid.value || !e) return '';
  const attempts = e.n / (e.wins * repeatRaid.value.catchRate);
  return tf('成本分 {cost} · {w}/{n} 胜 · 平均约 {a} 次挑战捕获',
    'Cost score {cost} · {w}/{n} wins · About {a} attempts per catch on average',
    { cost: build.costScore, w: e.wins, n: e.n, a: attempts.toFixed(1) });
}
const recommendationLabels = computed(() => ({
  cost: t('最低成本', 'Lowest cost'),
  stable: t('稳定通关', 'Reliable clear'),
  fast: t('快速通关', 'Fast clear')
}));
const recommendationMode = ref<keyof typeof recommendationLabels.value>('cost');
const normalMinWinRate = 80;
const steadyTarget = computed(() => repeatRaid.value?.minRate ?? normalMinWinRate);
function qualifiedBuild(build: ChallengeTeam | SquadVariant) {
  if (eliteFirstClear.value) return build.winRate > 1 && build.winRate <= 100;
  if (!repeatRaid.value) return !isCaptureRanked.value || build.winRate >= normalMinWinRate;
  const e = build.evidence;
  return !!e && e.n >= 10000 && e.ci95?.[0] >= steadyTarget.value &&
    build.winRate === 100 * e.wins / e.n && build.winRate >= steadyTarget.value;
}
const bucketTeams = computed(() => {
  const teams = currentBucket.value?.top10 ?? [];
  return teams.filter(qualifiedBuild);
});

// 有多阵容数据时用阵容列表，否则回退到 top10 列表
const archiveSquads = computed<ChallengeSquad[]>(() => {
  const native = currentBucket.value?.squads;
  if (native?.length) return native.map(squad => {
    const allowOrder = eliteFirstClear.value || isDualCapture.value || isNormalCapture.value ||
      Boolean(repeatRaid.value) || (isMegaRaid.value && selectedDiff.value === '1');
    const valid = squad.variants.filter(v => qualifiedBuild(v) &&
      (v.orderIds === undefined || variantLineup(squad.ids, v, allowOrder)));
    return { ...squad, variants: isDualCapture.value ? distinctCaptureVariants(squad.ids, valid) : valid };
  }).filter(squad => squad.variants.length);
  const groups = new Map<string, ChallengeSquad>();
  for (const team of bucketTeams.value) {
    const compKey = (isNormalCapture.value ? [...team.ids].sort((a, b) => a - b) : team.ids).join(',');
    const squad: ChallengeSquad = groups.get(compKey) ?? {
      ...team, compKey, isZeroLegend: Boolean(team.isZeroLegend), hasZeroShiny: false,
      minCostScore: team.costScore ?? 0, minCostSummary: team.costSummary ?? team.tierLabel,
      maxWinRate: team.winRate, variants: [],
    };
    squad.variants.push({
      ...team, variantIdx: squad.variants.length + 1,
      ...(team.ids !== squad.ids ? { orderIds: team.ids } : {}),
      // 旧榜单可能没有成本分，不能把未知成本当成零成本。
      costScore: team.costScore ?? (isNormalCapture.value ? Infinity : 0),
      costSummary: team.costSummary ?? team.tierLabel,
    });
    groups.set(compKey, squad);
  }
  return [...groups.values()];
});

// Keep archive qualification and per-roster deduplication independent of the new 1,000-trial runs.
// Apply all roster, member and tier filters once to the combined list.
const bucketSquads = computed<ChallengeSquad[]>(() => {
  const squads = hasGroudonTeams.value
    ? [...groudonSquads(megaRaidDiff.value, regionZh), ...archiveSquads.value]
    : archiveSquads.value;
  return isChroma.value && currentBucket.value?.dexRelease ? withLowDex(squads, heroBoss.value?.foeId) : squads;
});
const hasLowDex = computed(() => isChroma.value && bucketSquads.value.some(s => s.variants.some(v => v.lowDex)));

function lowDexRequirements(ids: number[], registered: Record<string, number>): string {
  const counts = Object.entries(registered).map(([key, n]) => regionName(key) + ' ' + n).join(t('、', ', '));
  const need = ids.includes(248)
    ? t('需两只异色班基拉斯。先领一只，用异色班基拉斯石变为超级形态，再领第二只。剧情普通石不适用。',
        'Use two Shiny Tyranitar. Claim the first, Mega Evolve it with Shiny Tyranitarite, then claim the second. The regular story stone will not work.')
    : ids.includes(80)
    ? t('需两只异色呆壳兽。先领一只，用异色呆壳兽石变为超级形态，再领第二只。已练好的个体只能占一个位置。',
        'Use two Shiny Slowbro. Claim the first, Mega Evolve it with Shiny Slowbronite, then claim the second. An existing Slowbro covers one slot.')
    : t('需普通色盖欧卡和一只异色呆壳兽。可复用已练好的异色呆壳兽，仍需异色呆壳兽石。',
        'Use regular Kyogre and one Shiny Slowbro. A trained Shiny Slowbro still needs Shiny Slowbronite.');
  return t('异色登记 ', 'Shiny entries ') + counts + ' · ' + need;
}

function clearVariantSelection() {
  if (isNormalCapture.value) copiedKey.value = '';
  for (const key of Object.keys(selectedVariantIdx)) delete selectedVariantIdx[key];
}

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
  clearVariantSelection();
}

watch([mode, currentBucket], () => {
  clearAllFilters();
  showAllMembers.value = false;
});

interface PoolMember {
  id: number;
  nameZh: string;
  count: number;
  everShiny: boolean;
  everTaste: boolean;
}

const bucketMembers = computed<PoolMember[]>(() => {
  const members = new Map<number, PoolMember>();
  for (const row of bucketSquads.value) {
    row.ids.forEach((id, index) => {
      const member = members.get(id) ?? { id, nameZh: row.namesZh[index], count: 0, everShiny: false, everTaste: false };
      if (row.ids.indexOf(id) === index) member.count++;
      for (const v of row.variants) {
        const build = v.monBuilds?.[v.orderIds ? v.orderIds.indexOf(id) : index];
        member.everShiny ||= build?.s === 1;
        member.everTaste ||= (build?.t ?? 0) > 0;
      }
      members.set(id, member);
    });
  }
  return [...members.values()].sort((a, b) => b.count - a.count ||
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

function isNoLegendMega(ids: number[]): boolean {
  return ids.every((id) => !LEGENDARY_MEGA_IDS.has(id));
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

watch([activeQuickFilters, memberConstraints, recommendationMode], clearVariantSelection);

// 分组只合并阵容键，配置与战绩保留实测站位。
const quotaPool = computed(() => {
  const byKey = new Map<string, ChallengeSquad>();
  for (const squad of bucketSquads.value) {
    const compKey = [...squad.ids].sort((a, b) => a - b).join(',');
    const existing = byKey.get(compKey);
    if (!existing) {
      byKey.set(compKey, { ...squad, compKey });
      continue;
    }
    const variants = squad.variants.map(v => ({ ...v, orderIds: v.orderIds ?? squad.ids }));
    existing.variants = [...existing.variants, ...variants].map((v, i) => ({ ...v, variantIdx: i + 1 }));
  }
  return byKey;
});

// 先在同一实测配置上应用全部条件，再分配十个展示名额。三零也从完整池筛选。
function matchingSquads(filters: QuickFilters): ChallengeSquad[] {
  const key = quotaKeyFor(filters);
  const pool = key ? quotaPool.value.values() : bucketSquads.value;
  const matches: ChallengeSquad[] = [];
  for (const squad of pool) {
    const variants = squad.variants.filter(v => (!key || matchesQuota(key, v)) && isVariantAllowed(squad, v, filters));
    if (variants.length) matches.push({ ...squad, variants });
  }
  return matches;
}

const matchedSquads = computed(() => matchingSquads(activeQuickFilters.value));
const recommendedSquads = computed<ChallengeSquad[]>(() => quotaKeyFor(activeQuickFilters.value)
  ? selectQuotaSquads(matchedSquads.value, { normal: isNormalCapture.value })
  : matchedSquads.value);

function isVariantAllowed(squad: ChallengeSquad, variant: SquadVariant, filters: QuickFilters): boolean {
  if (filters.noLegendMega && !isNoLegendMega(squad.ids)) return false;
  if (filters.noRegularMega && !isNoRegularMega(squad, variant)) return false;
  if (filters.zeroLegend && !squad.isZeroLegend) return false;
  if (filters.steady80 && variant.winRate < steadyTarget.value) return false;
  return matchesBoxBuild(variant.orderIds ?? squad.ids, variant.monBuilds);
}

interface ResolvedSquadRow {
  squad: ChallengeSquad;
  eligibleVariants: DisplayVariant[];
  activeVariant: DisplayVariant;
  materialText: string;
  mixedClock: boolean;
}

function compareFirstClearBuilds(a: ChallengeTeam | SquadVariant, b: ChallengeTeam | SquadVariant): number {
  return (a.costScore ?? 0) - (b.costScore ?? 0) || b.winRate - a.winRate;
}

function lowestFirstClear<T extends ChallengeTeam | SquadVariant>(builds: T[]): T | undefined {
  let lowest: T | undefined;
  for (const build of builds) {
    if (!('measured' in build) && build.winRate > 0 && (!lowest || compareFirstClearBuilds(build, lowest) < 0)) lowest = build;
  }
  return lowest;
}

const resolvedSquads = computed<ResolvedSquadRow[]>(() => {
  const rows: ResolvedSquadRow[] = [];
  const preference = isNormalCapture.value ? recommendationMode.value : null;
  const compare = preference
    ? (a: SquadVariant, b: SquadVariant) => compareRecommendation(a, b, preference)
    : compareFirstClearBuilds;

  for (const sq of recommendedSquads.value) {
    const eligible = (sq.variants[0]?.measured ? sq.variants : [...sq.variants].sort(compare))
      .map(v => displayVariant(v.orderIds ?? sq.ids, v));
    if (!eligible.length) continue;
    const active = eligible.find(v => v.variantIdx === selectedVariantIdx[sq.compKey]) ?? eligible[0];
    const ids = active.orderIds ?? sq.ids;
    rows.push({
      squad: active.orderIds ? { ...sq, ids, namesZh: ids.map(id => sq.namesZh[sq.ids.indexOf(id)]) } : sq,
      eligibleVariants: eligible,
      activeVariant: active,
      materialText: rankMaterialText(ids, active),
      mixedClock: eligible.some(v => v.lowDex) && eligible.some(v => !v.lowDex)
    });
  }

  // 复用队按实测顺序展示，原榜维持原排序。切档不改变队伍排名。
  return rows.sort((a, b) => {
    const x = a.eligibleVariants[0], y = b.eligibleVariants[0];
    if (x.measured || y.measured) return Number(!!y.measured) - Number(!!x.measured);
    return compare(x, y);
  });
});

// 切换展示档位不改变筛选结果中的最低成本。
const lowestVerified = computed(() => lowestFirstClear(resolvedSquads.value.flatMap(row => row.eligibleVariants)));

const minCostSummary = computed(() => {
  const cheapest = lowestVerified.value;
  return cheapest ? trCostStr(cheapest.costSummary || cheapest.tierLabel) : '—';
});
const noQualifiedCaptureTeams = computed(() => isCaptureRanked.value && !bucketSquads.value.length);

// 当前难度下各快捷筛选的总可选数（决定是否显示该筛选）
const bucketFilterStats = computed(() => {
  const squads = bucketSquads.value;
  return {
    noLegendMega: squads.filter((s) => isNoLegendMega(s.ids)).length,
    noRegularMega: squads.filter(s => s.variants.some(v => isNoRegularMega(s, v))).length,
    zeroShiny: squads.some(s => s.variants.some(v => matchesQuota('zeroShiny', v))),
    zeroTaste: squads.some(s => s.variants.some(v => matchesQuota('zeroTaste', v))),
    zeroRank: squads.some(s => s.variants.some(v => matchesQuota('zeroRank', v))),
    zeroLegend: squads.filter((s) => s.isZeroLegend).length,
    steady80: squads.filter((s) => s.variants.some(v => v.winRate >= steadyTarget.value)).length
  };
});

// 在现有筛选基础上再勾选某项后的可选数
const filterStats = computed(() => {
  const counts = { noLegendMega: 0, noRegularMega: 0, zeroShiny: 0, zeroTaste: 0, zeroRank: 0, zeroLegend: 0, steady80: 0 };
  const active = activeQuickFilters.value;

  for (const key of Object.keys(counts) as (keyof QuickFilters)[]) {
    const filters = { ...active, [key]: true };
    const count = matchingSquads(filters).length;
    counts[key] = quotaKeyFor(filters) ? Math.min(count, QUOTA_LIMIT) : count;
  }
  return counts;
});

const quickChipVisible = computed(() => {
  const stats = bucketFilterStats.value;
  const elite = selectedDiff.value !== '0';
  if (isCaptureRanked.value) return { noLegendMega: true, noRegularMega: true, zeroShiny: true, zeroTaste: true, zeroRank: true, zeroLegend: true, steady80: true };
  const totalCount = bucketSquads.value.length;
  return {
    noLegendMega: isMegaCapture.value || (isMegaRaid.value && selectedDiff.value === '1') ||
      (isChapterMegaRaid.value && stats.noLegendMega < totalCount) ||
      (elite && (onlyNoLegendMega.value || (stats.noLegendMega > 0 && stats.noLegendMega < totalCount))),
    noRegularMega: elite && (stats.noRegularMega > 0 || onlyNoRegularMega.value),
    zeroShiny: elite && (stats.zeroShiny || onlyZeroShiny.value),
    zeroTaste: elite && (stats.zeroTaste || onlyZeroTaste.value),
    zeroRank: elite && (stats.zeroRank || onlyZeroRank.value),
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

const lowestLabel = computed(() => hasGroudonTeams.value
  ? t('原榜最低培养成本', 'Lowest archived training cost')
  : isCaptureRanked.value || repeatRaid.value
  ? t('当前已验证最低稳刷成本', 'Lowest verified farming cost')
  : t('当前已验证最低首通成本', 'Lowest verified first-clear cost'));

const featuredBuild = computed(() => isNormalCapture.value
  ? resolvedSquads.value[0]?.eligibleVariants[0]
  : lowestVerified.value);
const featuredLabel = computed(() => {
  if (!isNormalCapture.value) return lowestLabel.value;
  const build = featuredBuild.value;
  if (!build) return '';
  if (recommendationMode.value === 'cost' && !Number.isFinite(build.costScore)) return t('推荐配置', 'Recommended build');
  if (recommendationMode.value === 'fast' && build.winRate < 95) return recommendationLabels.value.stable;
  return recommendationLabels.value[recommendationMode.value];
});

// 队伍卡结论标签：最多 1 个
function conclusionBadge(isFeatured: boolean, zeroLegend?: boolean): string {
  if (isFeatured) return featuredLabel.value;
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
  if (!builds.length) return trCostStr(summary || '—');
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

// 旧数据只记上场阶数，里程碑 Mega 的材料需按基础种解锁时的 R5 计算。
function legacyRankMaterials(ids: number[], builds: MonBuild[]): RankMaterials | undefined {
  if (!builds.length || builds.length !== ids.length) return;
  const counts: number[] = GEM_PRICES.map(() => 0);
  for (const [i, { r }] of builds.entries()) {
    if (!Number.isInteger(r) || r < 0) return;
    const materialRank = R5_MILESTONE_MEGA_IDS.has(ids[i]) ? 5 : r;
    if (!materialRank) continue;
    const tier = gemTierById.get(ids[i]);
    if (tier == null) return;
    counts[tier] += materialRank * (materialRank + 1) / 2;
  }
  return {
    counts,
    fusedCommon: counts.slice(0, GEM_FUSE_TOP + 1).reduce((sum, n, tier) => sum + n * GEM_FUSE ** tier, 0),
    // 地下柜台不出售至尊宝石，配置中的至尊标价不计入换算。
    counterValue: counts.slice(0, 4).reduce((sum, n, tier) => sum + n * GEM_PRICES[tier], 0)
  };
}

function displayVariant(ids: number[], variant: SquadVariant): DisplayVariant {
  const monBuilds = variant.monBuilds ?? [];
  const includesR5Unlock = monBuilds.some(({ r }, i) => r < 5 && R5_MILESTONE_MEGA_IDS.has(ids[i]));
  const display = { ...variant, monBuilds, includesR5Unlock };
  if (!includesR5Unlock) return display;

  // 旧快照的摘要和明细都可能少算。按槽位重算并替换总数，不给已修正的快照重复加宝石。
  const materials = legacyRankMaterials(ids, monBuilds);
  if (!materials) return display;
  const total = materials.counts.reduce((sum, n) => sum + n, 0);
  display.rankMaterials = materials;
  display.costSummary = (variant.costSummary || variant.tierLabel)
    .replace(/\d+ 颗宝石|0 宝石/, `${total} 颗宝石`)
    .replace(/全员裸面板 R0$/, `全员裸面板 R0 · ${total} 颗宝石`);
  return display;
}

function rankMaterialText(ids: number[], variant: DisplayVariant): string {
  const materials = variant.rankMaterials ?? legacyRankMaterials(ids, variant.monBuilds);
  if (!materials) return '';
  const { counts, fusedCommon, counterValue } = materials;
  const names = isEn.value ? ['Common', 'Uncommon', 'Rare', 'Legendary', 'Supreme'] : ['普通', '少见', '稀有', '传说', '至尊'];
  const gems = counts.map((n, i) => n ? `${names[i]} ×${n}` : '').filter(Boolean);
  if (!gems.length) return t('R0 无需进阶宝石', 'R0 requires no rank-up gems');
  const parts = [tf('进阶宝石：{gems}', 'Rank-up gems: {gems}', { gems: gems.join(t('、', ', ')) })];
  if (variant.includesR5Unlock) {
    parts.push(t('含基础种升到 R5 解锁 Mega 所需的宝石', 'Includes gems to raise the base form to R5 to unlock the Mega'));
  }
  if (counts.slice(1, GEM_FUSE_TOP + 1).some(Boolean)) {
    parts.push(tf('普通至稀有按同属性 {ratio} 合 1，折合普通 ×{n}', 'Common through Rare: {n} Common at {ratio}:1 per tier, same type', { ratio: GEM_FUSE, n: fusedCommon }));
  }
  if (counts.slice(GEM_FUSE_TOP + 1).some(Boolean)) {
    parts.push(t('传说和至尊宝石不能合成', 'Legendary and Supreme gems cannot be obtained by fusion'));
  }
  if (counterValue > 0) {
    parts.push(counts[4]
      ? tf('柜台参考价 {n} 碎片（不含至尊）', 'Counter value: {n} shards, excluding Supreme', { n: counterValue })
      : tf('柜台参考价 {n} 碎片', 'Counter value: {n} shards', { n: counterValue }));
  }
  return parts.join(' · ');
}

function compactBucketCost(bucket?: DiffBucket): string {
  if (!bucket?.top10?.length) return '—';
  const firstClear = lowestFirstClear(bucket.top10);
  if (!firstClear) return '—';
  if (!firstClear.monBuilds) return trCostStr(bucket.minCostSummary || bucket.minTierLabel);
  const hasMega = firstClear.ids.some((id) =>
    LEGENDARY_MEGA_IDS.has(id) || REGULAR_MEGA_IDS.has(id)
  );
  return `${hasMega ? '1M·' : ''}${compactBuildCost(firstClear.monBuilds)}`;
}

function leagueBattleCount(league: LeagueChallenge): string {
  return tf('{n} 战', '{n} Battles', { n: league.battleCount });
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
].map(group => ({
  ...group,
  teams: (universal[group.key] ?? []).filter(team => {
    const targets = team.firstCaptureFoeIds;
    return team.minWinRate >= normalMinWinRate && Array.isArray(targets) && targets.length > 0 &&
      targets.length === team.bossCount && new Set(targets).size === targets.length && targets.every(Number.isInteger);
  }).slice(0, 3)
}))
  .filter(group => group.teams.length));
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
              <img :src="spriteUrl(raid.foeId)" alt="" width="40" height="40" class="lc-boss-sprite" loading="lazy" />
              <span>{{ t(raid.nameZh, raid.nameEn) }}</span>
              <span v-if="teamSource === 'public'" class="mega-raid-cost">{{ compactBucketCost(getMegaBucket(raid, megaRaidDiff) ?? undefined) }}</span>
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
              <span v-if="raid.shinyOnly" class="pc-badge pc-badge-neutral">{{ t('必定闪光', 'Always Shiny') }}</span>
              <span v-if="teamSource === 'public'" class="mega-raid-cost">{{ compactBucketCost(raid.encounters[chapterEncounter(raid)]) }}</span>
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
                  '每队限 1 只传说或幻兽，最多 1 只 Mega · 推荐配队的传说与幻兽仅用非闪形态 · 跨区通池 #1–#721（含 Mega） · 每战前自动复活、回满生命值并清除异常 · I–V 阶首通可自选传说宝石，V 阶额外解锁边框 · 超过当前精英阶的星级仅按 10% 折算 · 不可切后台/离线（≤15 分钟冻结，>15 分钟踢出）',
                  'Up to 1 Legendary or Mythical Pokémon and 1 Mega per team · Recommended builds use non-Shiny Legendary and Mythical Pokémon · Cross-region pool #1–#721 (including Mega forms) · The team revives, heals to full, and clears status before each battle · First clears of Tiers I–V grant a Legendary Gem of your choice. Tier V also unlocks a border · Ranks above the current Elite tier count at 10% · No background/offline AFK (≤15 min freezes, >15 min kicks out).'
                ) }}
              </p>
            </details>
          </template>

          <div v-else-if="heroBoss && (!isBoss || teamSource === 'public')" class="boss-hero">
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
                  {{ t('周二传说超级团体战', 'Tuesday Legendary Mega Raid') }}
                </span>
                <button type="button" class="pc-btn pc-btn-sm" @click="openQuickDex(currentMegaRaid.baseId)">
                  {{ tf('需持有 {name}', 'Requires {name}', { name: t(currentMegaRaid.baseNameZh, currentMegaRaid.baseNameEn) }) }} ↗
                </button>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('地点 {zone}', 'Location · {zone}', { zone: t(currentMegaRaid.zoneZh, currentMegaRaid.zoneEn) }) }}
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
            </div>
          </div>

          <details v-if="isMegaRaid" class="lc-rules mega-raid-rules">
            <summary>{{ t('周二开放条件、配队限制与奖励', 'Tuesday raid requirements, team limits and rewards') }}</summary>
            <p>{{ t(
              '卡洛斯联盟通关后，每周二（巴黎时间）开放 · 每队限 1 只传说或幻兽、最多 1 只 Mega · 跨区通池 #1–#721（含 Mega）',
              'Opens on Tuesdays (Paris time) after clearing the Kalos League · Up to 1 Legendary or Mythical Pokémon and 1 Mega per team · Cross-region pool #1–#721 (including Mega forms)'
            ) }}</p>
            <p>{{ t(
              '普通捕获前需持有首领对应的基础形态，捕获成功后解锁精英 I。精英 I、II、IV、V 首通可获得对应属性的至尊宝石，精英 III 首通解锁边框。通关精英 V 后解锁异色捕获。超过当前精英阶的星级加成只计 10%。',
              'You must own the base form of the boss to start Normal Capture. Catching it unlocks Elite I. First clears of Elite I, II, IV and V award type-specific Supreme Gems. Elite III unlocks a border and Elite V unlocks Shiny capture. Rank bonuses above the current Elite tier count at 10%.'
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

          <details v-if="currentMegaRaid" :key="currentMegaRaid.foeId" class="lc-rules">
            <summary>{{ t('官方推荐宝可梦', 'Official Pokémon picks') }}</summary>
            <OfficialMegaRaidTips :members="officialPicks" />
          </details>
          <strong v-if="currentMegaRaid && teamSource === 'public'" class="pc-meta">{{ t('本站实测阵容', 'Our tested teams') }}</strong>
          <div class="diff-tabs" :class="{ 'league-diffs': !isBoss }" role="group" :aria-label="t('切换挑战难度', 'Select Difficulty')">
            <button
              v-for="d in diffOptions"
              :key="d.key"
              type="button"
              :aria-pressed="selectedDiff === d.key"
              :disabled="isBoss && d.key !== '0' && !currentBoss?.hasElite && !(d.key === 'chroma' && driveCapture)"
              class="diff-tab"
              :class="{ active: selectedDiff === d.key }"
              @click="selectDifficulty(d.key)"
            >
              <span>{{ isEn ? d.en : d.zh }}</span>
              <span v-if="teamSource === 'public' && !isBoss && d.key !== '0'" class="tab-detail">
                {{ compactBucketCost(d.bucket) }}
              </span>
            </button>
          </div>

          <BoxTeamPanel
            v-if="challengeResolved && eliteTarget"
            v-model:source="teamSource"
            mode="elite"
            :target="entry?.ready ? eliteTarget : null" :preview-target="eliteTarget"
            :context="entry?.context"
            :night="entry?.night"
          >
            <template #target-link>
              <button v-if="isBoss && heroBoss && dexNumById.has(heroBoss.foeId)" class="pc-btn pc-btn-sm"
                type="button" @click="openQuickDex(heroBoss.foeId)">
                {{ tf('{name}图鉴','{name} Pokédex',{name:challengeName}) }} ↗
              </button>
            </template>
            <template #settings="{ box, revision }">
              <EliteBoxSettings
                :key="eliteTarget.id + ':' + revision"
                :target="eliteTarget" :box="box" :revision="revision"
                @change="entry = $event"
              />
            </template>
            <template #result="{ report, simulation, revision }">
              <EliteBoxResult v-if="simulation" :report="report" :simulation="simulation" :revision="revision" />
            </template>
          </BoxTeamPanel>

          <div v-show="teamSource === 'public'" class="lc-public-recommendations">
          <p v-if="currentMegaRaid && isChroma" class="normal-rules elite-note">
            <strong>{{ t('旧版实测', 'Earlier results') }}</strong> ·
            {{ t('游戏 v0.6.341 将此异色首领的生命值下调 20%，威力也有降低。以下排名、胜率和捕获估时沿用调整前的数据。点「带队去模拟」可按新参数复算。',
              'Game v0.6.341 reduced this Shiny boss’s HP by 20% and lowered its power. Rankings, win rates and catch times below use the earlier stats. Choose “Simulate this team” to recalculate.') }}
          </p>
          <section v-if="currentMegaRaid && selectedDiff === '1'" class="lc-repeat">
            <strong v-if="currentMegaRaid.eliteReward">{{ tf('精英 I 首通奖励：{reward}', 'Elite I first-clear reward: {reward}', {
              reward: t(currentMegaRaid.eliteReward.zh, currentMegaRaid.eliteReward.en)
            }) }}</strong>
            <p>{{ t('普通捕获成功后才能挑战精英 I。精英 I 只需通关一次，不进行捕获。',
              'Catch the normal form to unlock Elite I. Clear it once for the reward. There is no catch attempt in Elite I.') }}</p>
          </section>
          <!-- 无独立精英的特殊形态提示 -->
          <div v-if="isBoss && currentBoss && !currentBoss.hasElite && currentBoss.noEliteReason" class="no-elite-note">
            <span>{{ trNoEliteReason(currentBoss.noEliteReason) }}</span>
            <button v-if="baseEliteBoss" type="button" class="pc-btn pc-btn-sm" @click="jumpToBaseBoss(baseEliteBoss.foeId)">
              {{ t('查看本体精英 I~V →', 'View Base Forme Elite I–V →') }}
            </button>
          </div>

          <p v-if="isBoss && currentBoss && isDeoxys(currentBoss.foeId) && selectedDiff !== '0'" class="normal-rules elite-note">
            {{ t('四种形态共用代欧奇希斯（#386）的精英入口和通关进度。对手每周自动轮换，不能手动选择。请按游戏中本周的形态查看配队。', 'All four formes share the Deoxys (#386) Elite entry and progress. The opponent rotates weekly and cannot be selected manually. Use the teams for this week’s in-game forme.') }}
          </p>
          <p v-if="hasLowDex && !hasGroudonTeams" class="normal-rules elite-note">
            {{ t('各地区异色图鉴要求须同时满足。胜率按击败首领计算，捕获另算。', 'Meet all regional shiny dex requirements together. Win rate measures defeating the boss. Catch chance is separate.') }}
          </p>
          <p v-else-if="isDualCapture && !hasGroudonTeams" class="normal-rules elite-note">
            {{ tf('游戏 v{version} · 每队 100 场，胜率表示击败首领的概率。捕获另算。', 'Game v{version} · 100 battles per team. Win rate measures defeating the boss. Catch chance is separate.', { version: currentBucket?.gameVersion }) }}
          </p>
          <p v-if="isDualCapture && !hasGroudonTeams && !hasLowDex && currentBucket?.dexRelease" class="normal-rules elite-note">
            {{ tf('精英挑战 v{version} · 同一队只列实测达标的最低异色图鉴加成。各地区要求须同时满足。', 'Elite Challenges v{version} · Each team shows only its lowest verified shiny dex bonus. Meet all regional requirements together.', { version: currentBucket.dexRelease }) }}
          </p>
          <p v-if="isDualCapture && currentBucket?.combatOnly === 'roam'" class="normal-rules elite-note">
            {{ t('从遭遇后开始模拟，不计寻找、等待和移动时间。', 'Battles are simulated from the encounter onward. Search, waiting and travel time are excluded.') }}
          </p>
          <p v-else-if="isDualCapture && currentBucket?.combatOnly === 'raid'" class="normal-rules elite-note">
            {{ t('按异色团体战开场条件模拟。击败率只计算战斗，进入挑战仍需先满足游戏内的解锁条件。', 'Simulated from the start of the shiny raid. Win rates cover combat only. You still need to unlock the raid in game.') }}
          </p>
          <p v-if="eliteFirstClear" class="normal-rules elite-note">
            {{ tf('精英挑战 v{version} · 游戏 v{game} 实测。每套 100 场，至少 2 胜入选，优先推荐培养成本低的阵容。', 'Elite Challenges v{version} · Tested on game v{game}. At least 2 wins in 100 battles per build, lowest training cost first.', { version: eliteRelease.version, game: eliteRelease.gameVersion }) }}
          </p>
          <details v-if="isChroma" class="lc-rules">
            <summary>{{ tf('异色捕获循环：击败率 ≥80%，每胜捕获率 {p}%', 'Shiny loop: ≥80% win rate, {p}% catch chance per win', { p: shinyCatchRate * 100 }) }}</summary>
            <p class="normal-rules">
              {{ tf('通过精英 V 后即可离线挑战异色首领。从第一次胜利起，每胜投 1 球，捕获率 {p}%。', 'After Elite V, you can challenge the Shiny boss offline. Every win, including the first, gives one throw at a {p}% catch chance.', { p: shinyCatchRate * 100 }) }}
              <template v-if="hasLowDex && !hasGroudonTeams">{{ t('仅列击败率 ≥80% 的配置。', 'Only builds with a win rate of at least 80% are listed.') }}</template>
              <template v-else-if="!hasGroudonTeams">{{ tf('配队终验 {n} 局，只列单场击败率 ≥80% 的配置。', 'Only builds with at least an 80% win rate over {n} trials are listed.', { n: currentBucket?.trials ?? 100 }) }}</template>
            </p>
          </details>
          <details v-else-if="isNormalCapture" class="lc-rules">
            <summary>{{ t('普通难度：击败率 ≥80%，击败后才尝试捕获', 'Normal: ≥80% win rate, catch attempts only after a win') }}</summary>
            <p class="normal-rules">
            {{ t(
              '普通难度：Lv.100 · 仅列单场击败率 ≥80% 的配队。击败后才会尝试捕获，击败率不等于捕获率。',
              'Normal difficulty: Lv. 100 · Only teams with at least an 80% win rate are listed. A catch is attempted only after a win. Win rate is not catch rate.'
            ) }}
            <template v-if="normalKnobs">
              {{ tf('首领基础倍率：HP ×{hp}，伤害 ×{power}。', 'Base boss multipliers: HP ×{hp}, damage ×{power}.', { hp: normalKnobs.hp, power: normalKnobs.power }) }}
              {{ t('同一形态连续投失 250 次后，第 251 球捕获率增加 0.1 个百分点，之后每次投失再增 0.1 个百分点，最高 60%。', 'After 250 misses on the same form, throw 251 gains 0.1 percentage points. Each further miss adds another 0.1 points, up to 60%.') }}
              {{ t('非异色队员进阶会增强光环，异色队员不会。首领 HP 再乘光环系数，伤害再乘该系数的平方。', 'Ranking up non-Shiny teammates increases the aura. Shiny teammates do not increase it. The aura multiplies boss HP by its factor and damage by the square of that factor.') }}
            </template>
            </p>
          </details>
          <p v-else-if="isBoss && currentBoss" class="normal-rules elite-note">
            {{ t('超过当前精英阶的星级只按 10% 计算。', 'Ranks above the current Elite tier count at 10%.') }}
          </p>

          <section v-if="isMegaCapture" class="lc-repeat">
            <strong>{{ tf('普通捕获：每胜投 1 球，捕获率为 {p}%。', 'Normal Capture: one throw per win, with a {p}% catch chance.', { p: (repeatRaid?.catchRate ?? 0.01) * 100 }) }}</strong>
            <p>{{ t('捕获失败需重打普通捕获，成功后解锁精英 I。普通捕获使用精英 I 的战斗参数，不计入首通。',
              'Retry Normal Capture after a failed throw. A catch unlocks Elite I. The battle uses Elite I stats but does not count as a first clear.') }}</p>
          </section>
          <p v-if="isMegaCapture || (isMegaRaid && selectedDiff === '1')" class="normal-rules elite-note">
            {{ t('超过 R1 的星级加成只计 10%，没有阶级光环。', 'Rank bonuses above R1 count at 10%. There is no rank aura.') }}
          </p>
          <section v-if="repeatRaid" class="lc-repeat">
            <strong>{{ tf('重复挑战：通关率 ≥{r}%', 'Repeat battles: ≥{r}% clear rate', { r: repeatRaid.minRate }) }}</strong>
            <p v-if="!hasGroudonTeams">{{ t('按培养成本排序。平均捕获次数仅供估算。', 'Sorted by training cost. Attempts per catch are estimates.') }}</p>
          </section>
          <div v-if="isMegaCapture && !bucketSquads.length" class="pc-empty lc-main-empty">
            {{ repeatRaid && (currentBucket?.testedBuilds || repeatRaid.misses.length)
              ? t('本次验证没有达到通关率要求的普通捕获配队。', 'No tested Normal Capture teams met the clear rate requirement.')
              : t('普通捕获配队尚未公布，验证完成后会显示在这里。', 'Normal Capture teams will appear here after verification.') }}
          </div>
          <div v-else-if="!isBoss && !isChroma && !isMegaCapture && !currentBucket?.top10?.length" class="pc-empty lc-main-empty">
            {{ t('本阶暂无配队数据。', 'Team builds are not available for this tier yet.') }}
          </div>
          <template v-else-if="currentBucket">
            <div v-if="!isBoss && lowestVerified" class="league-kpis">
              <span>{{ lowestLabel }} · <strong>{{ minCostSummary }}</strong></span>
            </div>
            <!-- 更多筛选 -->
            <div class="list-toolbar">
              <strong class="lc-count" aria-live="polite">{{ tf('配队 {n}', 'Teams: {n}', { n: resolvedSquads.length }) }}</strong>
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
              <div v-if="isNormalCapture" class="pc-seg lc-recommendation" role="group" :aria-label="t('首捕推荐', 'First catch recommendations')">
                <button
                  v-for="(label, key) in recommendationLabels"
                  :key="key"
                  type="button"
                  class="pc-seg-btn"
                  :class="{ active: recommendationMode === key }"
                  :aria-pressed="recommendationMode === key"
                  :title="key === 'fast' ? t('优先选胜率 ≥95% 且平均回合少的配置。没有配置达到 95% 时，按稳定通关排序。', 'Prefer fewer turns at a win rate of 95% or higher. If none qualify, rank by win rate.') : undefined"
                  @click="recommendationMode = key"
                >{{ label }}</button>
              </div>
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
                  :title="t('只保留非传说 Mega 均可必得同色石的档位。第 86 章四选一，只计一枚普通石。传说 Mega 单独筛选。', 'Each non-Legendary Mega needs a guaranteed stone of its color. Chapter 86 covers one of four regular stones. Filter Legendary Megas separately.')"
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
                  <input v-if="isCaptureRanked || repeatRaid" type="checkbox" checked disabled />
                  <input v-else v-model="onlySteady80" type="checkbox" :disabled="!onlySteady80 && filterStats.steady80 === 0" />
                  <span>{{ tf('稳过 ≥{r}% ({n})', '≥{r}% ({n})', { r: steadyTarget, n: filterStats.steady80 }) }}</span>
                </label>
              </div>

              <div
                v-if="bucketMembers.length"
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

              <div v-if="resolvedSquads.length" class="teams-list">
                <div
                  v-for="(row, rIdx) in resolvedSquads"
                  :key="`${selectedDiff}-${row.squad.compKey}`"
                  class="team-row"
                  :class="{ 'is-featured': row.activeVariant === featuredBuild }"
                >
                  <div class="tr-head">
                    <div class="tr-meta">
                      <span class="tr-rank">#{{ rIdx + 1 }}</span>
                      <span class="tr-wr" :class="winClass(row.activeVariant.winRate)">
                        {{ repeatRaid ? tf('通关率 {r}%', 'Clear {r}%', { r: row.activeVariant.winRate }) : tf('胜率 {r}%', 'Win {r}%', { r: row.activeVariant.winRate }) }}
                      </span>
                      <span v-if="formatTurns(row.activeVariant.avgTurns)" class="tr-turns">{{ tf('平均 {n} 回合', 'Avg {n} turns', { n: formatTurns(row.activeVariant.avgTurns) }) }}</span>
                      <span
                        v-if="conclusionBadge(row.activeVariant === featuredBuild, isBoss && row.squad.isZeroLegend)"
                        class="tr-verdict"
                      >
                        {{ conclusionBadge(row.activeVariant === featuredBuild, isBoss && row.squad.isZeroLegend) }}
                      </span>
                      <span v-if="!isBoss && teamLegendBadge(row.squad)" class="tr-turns">
                        {{ teamLegendBadge(row.squad) }}
                      </span>
                      <span v-if="isChroma && row.activeVariant.capture" class="tr-turns">
                        {{ tf('期望 {s} 步 · {r} 局 · {h} 小时', 'Expected {s} steps · {r} battles · {h} h', {
                          s: Math.round(row.activeVariant.capture.expectedSteps),
                          r: Math.round(row.activeVariant.capture.expectedRuns),
                          h: (row.activeVariant.capture.expectedSeconds / 3600).toFixed(1)
                        }) }}
                      </span>
                    </div>
                    <div class="tr-actions">
                      <EliteTeamSimulation
                        v-if="challengeResolved && teamSource === 'public'"
                        :target="eliteTarget"
                        :ids="row.squad.ids"
                        :builds="row.activeVariant.monBuilds"
                        :measured="row.activeVariant.lowDex?.request ?? row.activeVariant.measured"
                      />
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
                  </div>

                  <TeamAvatarStrip
                    :ids="row.squad.ids"
                    :names="row.squad.ids.map((id, i) => pokeName(id, row.squad.namesZh[i]))"
                    :captions="row.activeVariant.monBuilds.map(b => row.activeVariant.lowDex && isEn ? slotCaption(b).replaceAll('·', ' · ') : slotCaption(b))"
                    :shinies="row.activeVariant.monBuilds.map((b) => b.s === 1)"
                    :highlights="row.activeVariant.monBuilds.map((b) => b.r > 0 || b.s === 1 || b.t > 0)"
                    :size="isBoss ? 'md' : iconSize"
                    show-order
                  />
                  <p v-if="hasGroudonTeams && row.activeVariant.measured && !row.activeVariant.lowDex" class="lc-repeat-evidence">
                    {{ tf('历史成绩来自 {version}，带队模拟使用当前规则。', 'Recorded in {version}. Simulations use current rules.', { version: groudon.version }) }}
                  </p>
                  <p v-if="(eliteFirstClear || isDualCapture) && row.activeVariant.sources?.length" class="lc-repeat-evidence">
                    <template v-if="row.activeVariant.dexCheck && isDualCapture">{{ t('最低实测异色加成', 'Lowest tested shiny bonus') }} · </template>{{ tf('{wins} 胜 / 100 场', '{wins} wins / 100 battles', { wins: row.activeVariant.winRate }) }}
                  </p>
                  <p v-if="isDualCapture && row.activeVariant.dexCheck" class="lc-repeat-evidence">
                    {{ tf('独立复测 {wins} 胜 / {trials} 场 · 闪图需 {need} 种', 'Independent check: {wins} wins / {trials} battles · {need} shiny species required', { wins: row.activeVariant.dexCheck.wins, trials: row.activeVariant.dexCheck.trials, need: row.activeVariant.dexCheck.need }) }}
                    <span v-if="row.activeVariant.dexCheck.saved">{{ tf(' · 比原档少 {n} 种', ' · {n} fewer than the original build', { n: row.activeVariant.dexCheck.saved }) }}</span>
                  </p>
                  <p v-if="repeatRaid && row.activeVariant.evidence" class="lc-repeat-evidence">
                    {{ repeatEvidence(row.activeVariant) }}
                  </p>
                  <details v-if="row.eligibleVariants.length > 1" class="lc-rules tr-builds" :class="{ 'mixed-clock': row.mixedClock }">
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
                      <span v-if="v === featuredBuild && v !== row.activeVariant" class="vb-cost">{{ isNormalCapture ? featuredLabel : t('已验证最低', 'Verified lowest') }}</span>
                      <span v-if="row.mixedClock" class="vb-cost">{{ v.lowDex ? t('白天', 'Day') : t('夜间', 'Night') }}</span>
                      <span v-if="v.dexCheck" class="vb-cost">{{ tf('独立复测 {rate}%', 'Independent check: {rate}%', { rate: (100 * v.dexCheck.wins / v.dexCheck.trials).toFixed(1) }) }}</span>
                      <span class="vb-cost">{{ compactBuildCost(v.monBuilds, v.costSummary) }}</span>
                    </button>
                    </div>
                  </details>
                  <span v-else class="tr-turns">{{ compactBuildCost(row.activeVariant.monBuilds, row.activeVariant.costSummary) }}</span>
                  <details v-if="row.materialText" class="lc-rules tr-materials">
                    <summary>{{ row.activeVariant.lowDex ? t('图鉴、形态与进阶材料', 'Dex, forms and rank materials') : t('进阶宝石与碎片', 'Rank gems and shards') }}</summary>
                    <p v-if="row.activeVariant.lowDex" class="normal-rules">{{ lowDexRequirements(row.squad.ids, row.activeVariant.lowDex.registered) }}</p>
                    <p class="normal-rules">{{ row.materialText }}</p>
                  </details>
                </div>
              </div>
              <div v-else class="pc-empty empty-filter-box">
                <span v-if="noQualifiedCaptureTeams && isDualCapture">{{ tf('未找到达标配队。最高实测击败率 {peak}%。', 'No tested team qualified. Highest measured win rate: {peak}%.', { peak: currentBucket?.bestTestedWinRate }) }}</span>
                    <span v-else-if="noQualifiedCaptureTeams">{{ t('暂无单场击败率达到 80% 的配队。', 'No builds reached an 80% win rate.') }}</span>
                <span v-else>{{ t('没有符合筛选的阵容。', 'No squads match the filters.') }}</span>
                <button type="button" class="pc-btn pc-btn-sm" @click="clearAllFilters">{{ t('重置筛选', 'Reset Filters') }}</button>
              </div>

          </template>
          </div>
        </div>

        <!-- 普通难度单队通刷参考 -->
        <details v-if="teamSource === 'public' && isNormalCapture && currentBoss && !activeFilterCount && UNIVERSAL_GROUPS.length" class="pc-details">
          <summary>{{ t('普通难度单队通刷参考', 'Normal Single-Team Sweeps') }}</summary>
          <div class="univ-stack">
            <div v-for="grp in UNIVERSAL_GROUPS" :key="grp.key" class="univ-group">
              <div class="univ-title">{{ grp.title }}</div>
              <div class="teams-list">
                <div v-for="u in grp.teams" :key="`${grp.key}-${u.rank}`" class="team-row">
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
        <details class="lc-freeze-alert" :class="{ 'is-offline-ok': isChapterMegaRaid || isMegaCapture || isChroma }">
          <summary>{{ t('游戏规则','Game rules') }}</summary>
          <p>
            <template v-if="isMegaRaid">
              {{ isMegaCapture ? t('普通捕获支持离线补算。', 'Normal Capture supports offline progress.')
                : isChroma ? t('异色捕获循环支持离线补算。', 'The Shiny capture loop supports offline progress.')
                : t('精英 I–V 不支持离线补算，切到后台会暂停。', 'Elite I–V pause in the background and do not support offline progress.') }}
            </template>
            <template v-else-if="isChroma">{{ t('精英 V 通关后，首次异色挑战即可离线。', 'After Elite V, the first Shiny battle can run offline.') }}</template>
            <template v-else>{{ isChapterMegaRaid
              ? t('章节团体战可离线补算，天气时段结束后自动返回原章节。', 'Chapter raids allow offline progress until the weather changes.')
              : isNormalCapture
                ? t('离线限制：精英 I–V 挑战须保持前台。', 'Elite I–V battles require the game in the foreground.')
                : t('精英 I–V 挑战切到后台会暂停，超过 15 分钟会退出。', 'Elite I–V battles pause in the background and end after 15 minutes.') }}</template>
          </p>
          <p v-if="isMegaRaid" class="lc-freeze-detail">
            {{ isMegaCapture || isChroma
              ? t('离线最多补算最近 8 小时。巴黎时间周二结束后，已开打的一场可以结算，之后不再开新场。首领以当周公告为准。',
                'Offline progress covers up to the last 8 hours. When Tuesday ends in Paris, a battle already in progress can finish, but no new battle can start. Check the weekly announcement for the boss.')
              : t('离开不超过 15 分钟可在开放时段内继续，超过 15 分钟则退出挑战。',
                'Return within 15 minutes while the raid is open to resume. After 15 minutes, the challenge ends.') }}
          </p>
          <template v-else-if="isChapterMegaRaid">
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
                '精英 I–V 挑战期间，切到后台、锁屏或关闭页面会暂停战斗。离开不超过 15 分钟可继续，超过 15 分钟则在返回时退出挑战，回到普通章节。',
                'During Elite I–V battles, switching apps, locking the screen or closing the tab pauses combat. Return within 15 minutes to resume. After that, you return to the regular chapter.'
              ) }}
            </p>
            <p class="lc-freeze-detail">
              <template v-if="isBoss">
                <strong>{{ t('神兽挑战：', 'Legendary Bosses: ') }}</strong>
                {{ t(
                  '精英 I–V 需保持前台。通关精英 V 后，异色捕获从首战起就支持离线补算。',
                  'Keep Elite I–V in the foreground. After Elite V, Shiny raids support offline progress from the first battle.'
                ) }}
              </template>
              <template v-else-if="isLeague">
                <strong>{{ t('联盟挑战：', 'League Elites: ') }}</strong>
                {{ t(
                  '6 大地区联盟精英 I–V 阶连战全程受 15 分钟冻结/踢出限制，不可切后台或离线挂机。',
                  'All 6 regional League Elite I–V gauntlets are subject to the 15-min freeze/kick rule and cannot run in the background or offline.'
                ) }}
              </template>
              {{ t(
                ' 桌面端建议用独立窗口挂在前台不最小化，手机端可开启游戏内“省电待机模式”保持前台黑屏不断线。',
                ' Keep a non-minimized standalone window visible on desktop, or enable the in-game Power-Saving Standby Mode on mobile.'
              ) }}
            </p>
          </template>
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

.lc-repeat { margin: 12px 0; padding-left: 12px; border-left: 3px solid var(--vp-c-brand-1); }
.lc-repeat p, .lc-repeat-evidence { margin: 4px 0; font-size: 13px; line-height: 1.65; color: var(--vp-c-text-2); font-variant-numeric: tabular-nums; }
.lc-freeze-alert, .lc-rules {
  font-size: var(--pc-fs-sm);
  line-height: 1.5;
  color: var(--vp-c-text-2);
}
.lc-freeze-alert { margin: 16px 0 0; border-top: 1px solid var(--pc-border); }
.lc-freeze-alert summary, .lc-rules summary {
  padding: 6px 0;
  color: var(--vp-c-text-1);
  font-weight: 600;
  cursor: pointer;
}
.lc-wrap summary::marker, .lc-wrap summary:hover { color: var(--accent); }
.lc-wrap .lc-freeze-alert p { margin: 0 0 6px; line-height: 1.55; }
.lc-sheet { container-type: inline-size; }
.lc-public-recommendations { display: contents; }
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
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 10px 14px;
  padding: 8px 14px 8px 8px;
  border-block: 1px solid var(--keyline);
  border-radius: 6px;
  margin-bottom: 8px;
}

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

.mixed-clock .vb-pill {
  flex-wrap: wrap;
  text-align: start;
}
.mixed-clock .vb-cost:not(:last-child) { white-space: nowrap; }
@media (max-width: 640px) {
  .mixed-clock .vb-cost:last-child { flex-basis: 100%; }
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

.tr-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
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
  .lc-recommendation { width: 100%; }
  .lc-recommendation .pc-seg-btn { min-width: 0; flex: 1; padding-inline: 3px; white-space: normal; }
  .more-filters { padding: 4px; }
  .lc-wrap .member-filter-bar { padding: 6px; }
  .team-row { padding: 9px; }
}
@media (prefers-reduced-motion: reduce) {
  .lc-wrap :is(button, .filter-chip, .mfb-caret, .bh-dex-dot) { transition: none; }
}
@container (max-width: 620px) {
  .team-row .tr-head { grid-template-columns: minmax(0, 1fr); }
  .tr-actions { justify-content: flex-start; }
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
