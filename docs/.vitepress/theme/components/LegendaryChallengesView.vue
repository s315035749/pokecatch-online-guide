<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import challengesData from '../../data/legend-challenges.json';
import { challengeRegion } from '../utils/pageContext';
import TeamAvatarStrip from './TeamAvatarStrip.vue';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';

const { isEn, t, tf, pokeName, regionName } = useLocale();
const { trCostText: trCostStr } = useDomainI18n();

const FORM_SPRITE_ID: Record<number, number> = {
  38601: 10001,
  38602: 10002,
  38603: 10003,
  49201: 10006,
  48701: 10007,
  64801: 10018,
  64101: 10019,
  64201: 10020,
  64501: 10021,
  64601: 10022,
  64602: 10023
};

const WEATHER_LABEL: Record<string, { zh: string; en: string }> = {
  clear: { zh: '晴朗', en: 'Clear' },
  sun: { zh: '大晴天', en: 'Sunny' },
  rain: { zh: '下雨', en: 'Rain' },
  storm: { zh: '雷暴', en: 'Storm' },
  snow: { zh: '下雪', en: 'Snow' },
  sand: { zh: '沙暴', en: 'Sandstorm' },
  fog: { zh: '浓雾', en: 'Fog' },
  breeze: { zh: '微风', en: 'Breeze' },
  gale: { zh: '强风', en: 'Gale' },
  ash: { zh: '火山灰', en: 'Volcanic Ash' }
};

type DiffKey = '0' | '1' | '2' | '3' | '4' | '5';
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

const SORT_OPTIONS: { key: SortMode; zh: string; en: string }[] = [
  { key: 'default', zh: '推荐', en: 'Best' },
  { key: 'cost', zh: '最省', en: 'Cost' },
  { key: 'winRate', zh: '最稳', en: 'Win%' }
];

function trNoEliteReason(r?: string | null): string {
  if (!r || !isEn.value) return r || '';
  if (r.includes('代欧奇希斯')) return 'Elite mode always fights Normal Forme Deoxys (#386)';
  if (r.includes('卡带形态')) return 'Drive formes have no separate Elite mode (clear base Genesect Elite first)';
  return r;
}

interface MonBuild {
  s: number;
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
  monBuilds?: MonBuild[];
  winRate: number;
  oldWinRate?: number;
  avgKo: number;
  avgTurns: number;
  bossHp?: number;
  isZeroLegend?: boolean;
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
  bossHp: number;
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

const bosses = (challengesData as unknown as { bosses: BossChallenge[] }).bosses || [];
const universal = (challengesData as unknown as { universal?: Record<string, any[]> }).universal || {};

const regionFilter = challengeRegion;
const searchQuery = ref('');
const selectedFoeId = ref<number>(bosses[0]?.foeId ?? 150);
const selectedDiff = ref<DiffKey>('1');
const sortMode = ref<SortMode>('default');
const filtersOpen = ref(false);
const onlyZeroLegend = ref(false);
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

function selectBossFromUrl() {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('boss');
  if (!raw) return;
  const bid = Number(raw);
  if (!Number.isFinite(bid)) return;
  const target = bosses.find((b) => b.foeId === bid);
  if (!target) return;
  regionFilter.value = 'all';
  searchQuery.value = '';
  selectedFoeId.value = target.foeId;
  const diffRaw = params.get('diff');
  if (!target.hasElite) {
    selectedDiff.value = '0';
  } else if (diffRaw && (['0', '1', '2', '3', '4', '5'] as const).includes(diffRaw as DiffKey)) {
    selectedDiff.value = diffRaw as DiffKey;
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
  selectBossFromUrl();
  document.addEventListener('click', closeMemberOptionsOutside);
  nextTick(revealActiveBoss);
});

onUnmounted(() => document.removeEventListener('click', closeMemberOptionsOutside));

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

watch(selectedFoeId, () => nextTick(revealActiveBoss));

const currentBoss = computed<BossChallenge | null>(
  () => filteredBosses.value.find((b) => b.foeId === selectedFoeId.value) || filteredBosses.value[0] || null
);

watch(
  currentBoss,
  (b) => {
    if (!b) return;
    if (!b.hasElite && selectedDiff.value !== '0') {
      selectedDiff.value = '0';
    }
  },
  { immediate: true }
);

function getBucket(b: BossChallenge, diff: DiffKey): DiffBucket | null {
  if (diff === '0') return b.normal;
  return b.elites?.[diff] || null;
}

const currentBucket = computed<DiffBucket | null>(() => {
  if (!currentBoss.value) return null;
  return getBucket(currentBoss.value, selectedDiff.value);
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
  onlyZeroShiny.value = false;
  onlyZeroTaste.value = false;
  onlyZeroRank.value = false;
  onlySteady80.value = false;
  clearMemberFilters();
}

watch(currentBucket, () => {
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
    [onlyZeroLegend, onlyZeroShiny, onlyZeroTaste, onlyZeroRank, onlySteady80].filter((flag) => flag.value).length +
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

function matchesBoxBuild(ids: number[], builds?: MonBuild[]): boolean {
  return ids.every((id, index) => {
    const constraints = memberConstraints[id];
    if (constraints?.missing) return false;
    return !(constraints?.noShiny && builds?.[index]?.s === 1) && !(constraints?.noTaste && (builds?.[index]?.t ?? 0) > 0);
  });
}

const activeQuickFilters = computed(() => ({
  zeroShiny: onlyZeroShiny.value,
  zeroTaste: onlyZeroTaste.value,
  zeroRank: onlyZeroRank.value,
  zeroLegend: onlyZeroLegend.value,
  steady80: onlySteady80.value
}));

type QuickFilters = typeof activeQuickFilters.value;

function matchesQuickFilters(build: SquadVariant | ChallengeTeam, zeroLegend: boolean | undefined, filters: QuickFilters): boolean {
  if (filters.zeroLegend && !zeroLegend) return false;
  if (filters.zeroShiny && !isBuildZeroShiny(build)) return false;
  if (filters.zeroTaste && !isZeroTaste(build)) return false;
  if (filters.zeroRank && !isZeroRank(build)) return false;
  return !filters.steady80 || build.winRate >= 80;
}

function isVariantAllowed(squad: ChallengeSquad, variant: SquadVariant, filters: QuickFilters): boolean {
  return matchesQuickFilters(variant, squad.isZeroLegend, filters) && matchesBoxBuild(squad.ids, variant.monBuilds);
}

function isFrontierTeamAllowed(team: ChallengeTeam, filters: QuickFilters): boolean {
  return matchesQuickFilters(team, team.isZeroLegend, filters) && matchesBoxBuild(team.ids, team.monBuilds);
}

interface ResolvedSquadRow {
  squad: ChallengeSquad;
  eligibleVariants: SquadVariant[];
  activeVariant: SquadVariant;
  isLowestFirstClear: boolean;
}

const bestFrontierCompKey = computed(() => {
  const top = currentBucket.value?.top10?.[0];
  if (!top) return '';
  return [...top.ids].sort((a, b) => a - b).join(',');
});

const resolvedSquads = computed<ResolvedSquadRow[]>(() => {
  const squads = currentBucket.value?.squads || [];
  const rows: ResolvedSquadRow[] = [];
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
      activeVariant: active,
      isLowestFirstClear: sq.compKey === bestFrontierCompKey.value
    });
  }

  if (sortMode.value === 'cost') {
    rows.sort((a, b) => a.activeVariant.costScore - b.activeVariant.costScore || b.activeVariant.winRate - a.activeVariant.winRate);
  } else if (sortMode.value === 'winRate') {
    rows.sort((a, b) => b.activeVariant.winRate - a.activeVariant.winRate || a.activeVariant.costScore - b.activeVariant.costScore);
  }
  return rows;
});

// 回退列表（无多阵容数据时，如普通难度）
const displayedTeams = computed<ChallengeTeam[]>(() => {
  const filters = activeQuickFilters.value;
  const list = (currentBucket.value?.top10 || []).filter((team) => isFrontierTeamAllowed(team, filters));
  if (sortMode.value === 'cost') {
    list.sort((a, b) => (a.costScore ?? 0) - (b.costScore ?? 0) || b.winRate - a.winRate || a.rank - b.rank);
  } else if (sortMode.value === 'winRate') {
    list.sort((a, b) => b.winRate - a.winRate || (a.costScore ?? 0) - (b.costScore ?? 0) || a.rank - b.rank);
  }
  return list;
});

// 回退列表的最低首通队（精英难度下 top10 首位）
const lowestFallbackTeam = computed<ChallengeTeam | null>(() =>
  selectedDiff.value !== '0' ? currentBucket.value?.top10?.[0] ?? null : null
);

// 当前难度下各快捷筛选的总可选数（决定是否显示该筛选）
const bucketFilterStats = computed(() => {
  if (hasSquads.value) {
    const squads = currentBucket.value?.squads || [];
    return {
      zeroShiny: squads.filter((s) => s.hasZeroShiny).length,
      zeroTaste: squads.filter((s) => s.hasZeroTaste ?? s.variants.some(isZeroTaste)).length,
      zeroRank: squads.filter((s) => s.hasZeroRank ?? s.variants.some(isZeroRank)).length,
      zeroLegend: squads.filter((s) => s.isZeroLegend).length,
      steady80: squads.filter((s) => s.maxWinRate >= 80).length
    };
  }
  const teams = currentBucket.value?.top10 || [];
  return {
    zeroShiny: teams.filter(isFrontierZeroShiny).length,
    zeroTaste: teams.filter(isZeroTaste).length,
    zeroRank: teams.filter(isZeroRank).length,
    zeroLegend: teams.filter((team) => team.isZeroLegend).length,
    steady80: teams.filter((team) => team.winRate >= 80).length
  };
});

// 在现有筛选基础上再勾选某项后的可选数
const filterStats = computed(() => {
  const counts = { zeroShiny: 0, zeroTaste: 0, zeroRank: 0, zeroLegend: 0, steady80: 0 };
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
  return {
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

function spriteUrl(foeId: number) {
  const baseNum = foeId > 1000 ? Math.floor(foeId / 100) : foeId;
  const sid = FORM_SPRITE_ID[foeId] ?? baseNum;
  return `${import.meta.env.BASE_URL}sprites/pokemon/${sid}.png`;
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

function slotCaption(b: MonBuild): string {
  const label = b.s === 1 ? b.lbl.replace(/^闪·?/, '') : b.lbl;
  return trCostStr(label || 'R0');
}

function compactVariantCost(v: SquadVariant): string {
  const ranks = v.monBuilds.reduce((total, member) => total + member.r, 0);
  const shinies = v.monBuilds.filter((member) => member.s === 1).length;
  const opened = v.monBuilds.filter((member) => member.t > 0);
  const cubes = opened.reduce((total, member) => total + (member.k ?? member.t - 1), 0);
  if (ranks === 0 && shinies === 0 && opened.length === 0) return t('裸R0', 'Bare R0');
  if (isEn.value) {
    const taste = !opened.length ? '0T' : cubes === 0 ? `${opened.length} Nat` : `${opened.length}T(${cubes}c)`;
    return `${ranks}R · ${shinies}S · ${taste}`;
  }
  const taste = !opened.length ? '0味' : cubes === 0 ? `${opened.length}天然` : `${opened.length}味(${cubes}颗)`;
  return `${ranks > 0 ? '共' : ''}${ranks}阶·${shinies}闪·${taste}`;
}

function formatWeather(w?: string) {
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

function jumpToBaseBoss(foeId: number) {
  const baseId = foeId >= 64901 ? 649 : 386;
  regionFilter.value = 'all';
  searchQuery.value = '';
  selectedFoeId.value = baseId;
  selectedDiff.value = '1';
}

async function copyBuild(key: string, ids: number[], namesZh: string[], monBuilds: MonBuild[] | undefined, summaryRaw: string, winRate: number, avgTurns?: number) {
  const bossName = currentBoss.value ? pokeName(currentBoss.value.foeId, currentBoss.value.nameZh) : '';
  const diffMeta = DIFF_META.find((d) => d.key === selectedDiff.value);
  const diffLabel = diffMeta ? (isEn.value ? diffMeta.en : diffMeta.zh) : '';
  const summary = trCostStr(summaryRaw);
  const members = ids
    .map((id, i) => {
      const n = pokeName(id, namesZh[i]);
      return monBuilds?.[i] ? `${n}(${trCostStr(monBuilds[i].lbl)})` : n;
    })
    .join(' / ');
  const text = `${bossName} (${diffLabel} · ${summary} · ${tf('胜率 {r}%', 'Win {r}%', { r: winRate })}${turnsSuffix(avgTurns)}): ${members}`;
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
  { key: 'universal60Top5', title: t('全 60 神兽普通难度通刷', 'All 60 Normal Bosses Sweep') }
]);
</script>

<template>
  <div class="lc-wrap">
    <div class="lc-layout">
      <!-- 左栏：神兽列表（移动端为横向滑动条） -->
      <aside class="pc-panel lc-side" :aria-label="t('神兽列表', 'Boss List')">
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

      <!-- 右栏：神兽详情与配队 -->
      <section class="lc-main">
        <div v-if="!currentBoss" class="pc-empty lc-main-empty">{{ t('没有匹配的神兽。', 'No matching bosses.') }}</div>

        <div v-else class="pc-panel">
          <div class="boss-hero">
            <button
              type="button"
              class="bh-sprite-link"
              :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: pokeName(currentBoss.foeId, currentBoss.nameZh) })"
              :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: pokeName(currentBoss.foeId, currentBoss.nameZh) })"
              @click="openQuickDex(currentBoss.foeId)"
            >
              <img :src="spriteUrl(currentBoss.foeId)" :alt="pokeName(currentBoss.foeId, currentBoss.nameZh)" width="64" height="64" class="bh-sprite" />
              <span class="bh-dex-dot" aria-hidden="true">↗</span>
            </button>
            <div class="bh-meta">
              <strong class="bh-name">{{ pokeName(currentBoss.foeId, currentBoss.nameZh) }}</strong>
              <span class="pc-meta">
                {{ regionName(currentBoss.region) }} · {{ formatWeather(currentBoss.weather) }}
                <template v-if="currentBoss.when"> · {{ currentBoss.when === 'day' ? t('白天', 'Day') : t('夜晚', 'Night') }}</template>
              </span>
            </div>
          </div>

          <div class="diff-tabs" role="tablist" :aria-label="t('切换挑战难度', 'Select Difficulty')">
            <button
              v-for="d in DIFF_META"
              :key="d.key"
              type="button"
              role="tab"
              :aria-selected="selectedDiff === d.key"
              :disabled="d.key !== '0' && !currentBoss.hasElite"
              class="diff-tab"
              :class="{ active: selectedDiff === d.key, disabled: d.key !== '0' && !currentBoss.hasElite }"
              @click="selectedDiff = d.key"
            >
              {{ isEn ? d.en : d.zh }}
            </button>
          </div>

          <!-- 无独立精英的特殊形态提示 -->
          <div v-if="!currentBoss.hasElite && currentBoss.noEliteReason" class="no-elite-note">
            <span>{{ trNoEliteReason(currentBoss.noEliteReason) }}</span>
            <button type="button" class="pc-btn pc-btn-sm" @click="jumpToBaseBoss(currentBoss.foeId)">
              {{ t('查看本体精英 I~V →', 'View Base Forme Elite I–V →') }}
            </button>
          </div>

          <template v-if="currentBucket">
            <!-- 更多筛选 -->
            <div class="list-toolbar">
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
            </div>

            <div v-show="filtersOpen" id="lc-more-filters" class="more-filters">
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
                  <span>{{ tf('0 传说 ({n})', '0-Legend ({n})', { n: filterStats.zeroLegend }) }}</span>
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
                    {{ t('缺这只（排除含它阵容）', 'Missing (exclude teams with it)') }}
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
                >
                  <div class="tr-head">
                    <div class="tr-meta">
                      <span class="tr-rank">#{{ rIdx + 1 }}</span>
                      <span class="tr-wr" :class="winClass(row.activeVariant.winRate)">
                        {{ tf('胜率 {r}%', 'Win {r}%', { r: row.activeVariant.winRate }) }}
                      </span>
                      <span v-if="formatTurns(row.activeVariant.avgTurns)" class="tr-turns">{{ tf('平均 {n} 回合', 'Avg {n} turns', { n: formatTurns(row.activeVariant.avgTurns) }) }}</span>
                      <span
                        v-if="conclusionBadge(row.isLowestFirstClear, row.squad.isZeroLegend)"
                        class="pc-badge"
                        :class="row.isLowestFirstClear ? 'pc-badge-purple' : 'pc-badge-neutral'"
                      >
                        {{ conclusionBadge(row.isLowestFirstClear, row.squad.isZeroLegend) }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="pc-btn pc-btn-sm"
                      @click="
                        copyBuild(
                          `${currentBoss.foeId}-${selectedDiff}-${row.squad.compKey}-${row.activeVariant.variantIdx}`,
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
                        copiedKey === `${currentBoss.foeId}-${selectedDiff}-${row.squad.compKey}-${row.activeVariant.variantIdx}`
                          ? t('已复制', 'Copied')
                          : t('复制', 'Copy')
                      }}
                    </button>
                  </div>

                  <!-- 同阵容养成档位切换（仅当存在 >=2 个满足条件的变体时展示） -->
                  <div v-if="row.eligibleVariants.length > 1" class="variant-bar" role="tablist" :aria-label="t('切换同阵容养成档位', 'Select Build Tier')">
                    <span class="vb-label">{{ t('养成档位', 'Builds') }}</span>
                    <button
                      v-for="v in row.eligibleVariants"
                      :key="v.variantIdx"
                      type="button"
                      role="tab"
                      :aria-selected="v.variantIdx === row.activeVariant.variantIdx"
                      class="vb-pill"
                      :class="{ active: v.variantIdx === row.activeVariant.variantIdx }"
                      :title="trCostStr(v.costSummary) + turnsSuffix(v.avgTurns)"
                      @click="selectVariant(row.squad.compKey, v.variantIdx)"
                    >
                      <span class="vb-wr" :class="winClass(v.winRate)">{{ v.winRate }}%</span>
                      <span class="vb-cost">{{ compactVariantCost(v) }}</span>
                    </button>
                  </div>

                  <TeamAvatarStrip
                    :ids="row.squad.ids"
                    :names="row.squad.ids.map((id, i) => pokeName(id, row.squad.namesZh[i]))"
                    :captions="row.activeVariant.monBuilds.map(slotCaption)"
                    :shinies="row.activeVariant.monBuilds.map((b) => b.s === 1)"
                    :highlights="row.activeVariant.monBuilds.map((b) => b.r > 0 || b.s === 1 || b.t > 0)"
                    size="md"
                    show-order
                  />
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
                        v-if="conclusionBadge(tm === lowestFallbackTeam, tm.isZeroLegend)"
                        class="pc-badge"
                        :class="tm === lowestFallbackTeam ? 'pc-badge-purple' : 'pc-badge-neutral'"
                      >
                        {{ conclusionBadge(tm === lowestFallbackTeam, tm.isZeroLegend) }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="pc-btn pc-btn-sm"
                      @click="copyBuild(`${currentBoss.foeId}-${selectedDiff}-${tm.rank}`, tm.ids, tm.namesZh, tm.monBuilds, tm.costSummary || tm.tierLabel, tm.winRate, tm.avgTurns)"
                    >
                      {{ copiedKey === `${currentBoss.foeId}-${selectedDiff}-${tm.rank}` ? t('已复制', 'Copied') : t('复制', 'Copy') }}
                    </button>
                  </div>

                  <TeamAvatarStrip
                    :ids="tm.ids"
                    :names="tm.ids.map((id, i) => pokeName(id, tm.namesZh[i]))"
                    :captions="tm.monBuilds?.map(slotCaption)"
                    :shinies="tm.monBuilds?.map((b) => b.s === 1)"
                    :highlights="tm.monBuilds?.map((b) => b.r > 0 || b.s === 1 || b.t > 0)"
                    size="md"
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
        <details v-if="currentBoss && selectedDiff === '0'" class="pc-details">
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
/* 布局：移动端上下堆叠，桌面端左右分栏 */
.lc-layout {
  display: flex;
  flex-direction: column;
  min-width: 0;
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
  max-height: 260px;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.lc-group-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: 4px;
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
  font-size: 11px;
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
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.lc-main-empty {
  margin: 12px 0;
}

@media (min-width: 960px) {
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
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  margin-bottom: 12px;
}

.bh-sprite {
  width: 64px;
  height: 64px;
  object-fit: contain;
  image-rendering: pixelated;
  background: var(--vp-c-bg);
  border-radius: var(--pc-r-md);
  flex-shrink: 0;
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

.bh-sprite-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: var(--pc-r-md);
  cursor: pointer;
  text-decoration: none !important;
  flex-shrink: 0;
  transition: box-shadow 0.14s ease, transform 0.14s ease;
}

.bh-sprite-link:hover {
  transform: translateY(-1px);
  box-shadow: 0 0 0 2px var(--vp-c-brand-1);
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
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.bh-sprite-link:hover .bh-dex-dot {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #ffffff;
}

/* 难度切换 */
.diff-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}

.diff-tab {
  padding: 7px 10px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-md);
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.diff-tab:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
}

.diff-tab.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-1);
  color: #ffffff;
}

.diff-tab.disabled {
  opacity: 0.48;
  cursor: not-allowed;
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

.mfp-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sort-seg-btn {
  height: 26px;
  padding: 0 10px;
  font-size: var(--pc-fs-xs);
}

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
  white-space: nowrap;
}

.mf-cnt {
  font-size: 11px;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.mf-tag {
  font-size: 10.5px;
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

.vb-label {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--pc-muted);
  margin-right: 2px;
}

.vb-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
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
  white-space: nowrap;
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
  background: var(--vp-c-bg);
  min-width: 0;
  overflow: hidden;
}

.tr-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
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
  white-space: nowrap;
}

@media (max-width: 480px) {
  .lc-layout {
    margin-inline: -12px;
  }

  .lc-main > .pc-panel,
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
