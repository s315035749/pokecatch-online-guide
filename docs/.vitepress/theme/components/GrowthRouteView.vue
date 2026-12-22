<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';
import growthRouteData from '../../data/growth-route.json';
import metaData from '../../data/meta.json';
import pokemonIndex from '../../data/pokemon-index.json';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { getTypeTextColor } from '../utils/typeColor';
import { pokemonSpriteUrl } from '../utils/sprite';

const { isEn, pokeName, typeName, regionName, localePath } = useLocale();

const LEADER_EN: Record<string, string> = {
  科拿: 'Lorelei', 希巴: 'Bruno', 菊子: 'Agatha', 阿渡: 'Lance', 青绿: 'Blue',
  一树: 'Will', 阿桔: 'Koga', 梨花: 'Karen',
  花月: 'Sidney', 芙蓉: 'Phoebe', 波妮: 'Glacia', 源治: 'Drake', 大吾: 'Steven',
  阿柳: 'Aaron', 菊野: 'Bertha', 大叶: 'Flint', 悟松: 'Lucian', 竹兰: 'Cynthia',
  婉龙: 'Shauntal', 越橘: 'Grimsley', 嘉德丽雅: 'Caitlin', 连武: 'Marshal', N: 'N', 魁奇思: 'Ghetsis'
};
const leaderName = (zh: string) => (isEn.value ? (LEADER_EN[zh] || zh) : zh);

const ITEM_LABELS: Record<string, [string, string]> = {
  'dna-splicers': ['基因之楔', 'DNA Splicers'],
  'griseous-orb': ['白金宝珠', 'Griseous Orb'],
  'burn-drive': ['火焰卡带', 'Burn Drive'],
  'douse-drive': ['水流卡带', 'Douse Drive'],
  'shock-drive': ['闪电卡带', 'Shock Drive'],
  'chill-drive': ['冰冻卡带', 'Chill Drive']
};
const itemLabel = (key: string) => (ITEM_LABELS[key] ? ITEM_LABELS[key][Number(isEn.value)] : key);

const FORM_SPRITE_ID: Record<number, number> = {
  38601: 10001, 38602: 10002, 38603: 10003,
  49201: 10006, 48701: 10007,
  47901: 10008, 47902: 10009, 47903: 10010, 47904: 10011, 47905: 10012,
  64801: 10018, 64101: 10019, 64201: 10020, 64501: 10021, 64601: 10022, 64602: 10023
};

interface NodeKpi {
  ugDailyShards: number;
  ugDailyRealShards?: number;
  ugSlots?: number;
  ugDailyTripCap?: number;
  candyDailyXp: number;
  blocDailyCubes: number;
  blocDailyRainbow: number;
  blocSteadyR5Count: number;
  towerAvgFloor?: number | null;
  towerWeeklyBp?: number;
  towerEggs?: number;
  bpWeeklyCubes?: number;
  bpWeeklyCandy?: number;
  eliteZoneCleared?: number;
  eliteZoneTotal?: number;
  eliteZoneGemClears?: number;
  eliteLeagueCleared?: number;
  eliteLeagueTotal?: number;
  eliteGemsEarned?: number;
}

interface PrerequisiteMon {
  id: number;
  nameZh: string;
  modes?: string[];
}

interface Prerequisites {
  regularCount: number;
  legendCount: number;
  benchLegendCount: number;
  regularIds: PrerequisiteMon[];
  legendIds: PrerequisiteMon[];
  benchLegendIds: PrerequisiteMon[];
}

interface TowerMilestone {
  floor: 80 | 150 | 200;
  achieved: boolean;
  opening: boolean;
  atUid: string | null;
}

interface UgMilestone {
  floor: 150 | 200 | 350 | 500;
  achieved: boolean;
  atUid: string | null;
  atCol: number | null;
  reachedFloor?: number;
}

interface UgSlotMilestone {
  slot: number;
  fromSlots: number;
  fromTrips: number;
  toTrips: number;
  realShardsSpent: number;
  week: number;
  day: number;
  atUid: string | null;
  atCol: number;
  beforeDailyShards: number | null;
  afterDailyShards: number | null;
  beforeRealShardsDaily: number | null;
  afterRealShardsDaily: number | null;
}

interface UgBreakthrough {
  uid?: string;
  eventIndex: number;
  week: number;
  day: number;
  afterUid: string | null;
  col: number;
  target: number;
  theme: CavernTheme;
  start: number;
  ids: number[];
  probHitTarget: number;
  netValue: number;
  dailyTripCap: number;
  reachedFloor: number | null;
  succeeded: boolean;
}

interface V7StageAnchor {
  kind: 'unlock' | 'ug_slot' | 'ug_floor' | 'bloc_r5' | 'tower' | 'first_r5' | 'league_all';
  formId?: number;
  id?: number;
  nameZh?: string;
  nameEn?: string;
  slot?: number;
  floor?: number;
  reachedFloor?: number;
  count?: number;
  bossNameZh?: string;
}

interface V7InlineMilestone {
  kind: 'bloc_r5';
  bossId: number;
  nameZh: string;
  steadyR5Count: number;
  afterNodeUid: string | null;
}

interface V7StageStep {
  stepNo: number;
  type: 'battle_wave' | 'unlock_battle' | 'training_wave' | 'ug_action' | 'milestone';
  actionUids: string[];
  phase?: 'pre' | 'mid' | 'post_unlock' | 'post';
  clearKeys?: string[];
  zoneCount?: number;
  leagueCount?: number;
  gemsEarned?: number;
  gemTypeCounts?: Record<string, number>;
  leagueCompleted25?: boolean;
  clearKey?: string;
  formId?: number;
  replacedCount?: number;
  nodeUids?: string[];
  inlineMilestones?: V7InlineMilestone[];
  subType?: 'ug_slot' | 'ug_breakthrough';
  slot?: number;
  fromSlots?: number;
  fromTrips?: number;
  toTrips?: number;
  realShardsSpent?: number;
  btUid?: string;
  target?: number;
  theme?: CavernTheme;
  start?: number;
  reachedFloor?: number | null;
  succeeded?: boolean;
  achievedFloor?: number | null;
  milestoneKind?: 'ug' | 'tower' | 'bloc_r5';
  ref?: string;
  floor?: number | null;
  avgFloor?: number | null;
  weeklyBp?: number | null;
  eggs?: number | null;
  bossId?: number | null;
  nameZh?: string | null;
  steadyR5Count?: number | null;
}

interface V7Stage {
  id: string;
  number: number;
  titleZh: string;
  titleEn: string;
  startEventIndex: number;
  endEventIndex: number;
  startActionUid: string;
  endActionUid: string;
  startCol: number;
  endCol: number;
  weekRange: [number, number];
  anchors: V7StageAnchor[];
  beforeSnapshotIdx: number;
  afterSnapshotIdx: number;
  beforeKpi: NodeKpi;
  afterKpi: NodeKpi;
  summary: {
    trainActions: number;
    rawTrainEvents: number;
    battleCount: number;
    zoneClears: number;
    leagueClears: number;
    gemsEarned: number;
    gemTypeCounts: Record<string, number>;
    unlocks: number[];
    ugSlotBought: boolean;
    ugFloorsHit: number[];
    towerFloorsHit: number[];
    blocR5Gained: number;
    r5Reached: number[];
    maxTasteReached: number[];
  };
  steps: V7StageStep[];
}

interface EliteClearEntry extends BattleResult {
  key: string;
  mode: 'zone' | 'league';
  eventIndex: number;
  week: number;
  day: number;
  afterUid: string | null;
  col: number;
  tier: number;
  foeId: number | null;
  region: string | null;
  nameZh: string;
  rewardType: string;
  gemKey: string | null;
  gemType: string | null;
  item: string | null;
  frame: boolean;
  window: { when: string | null; moon: string | null };
  builds: ClearBuild[];
  unlockFormId: number | null;
}

interface LeagueMetaEntry {
  region: string;
  regionZh: string;
  regionEn: string;
  battleCount: number;
  members: { leader: string; type: string | null; champion: boolean }[];
}

interface ArceusEvalEntry {
  week: number;
  day: number;
  ids: number[];
  builds: { id: number; rank: number; taste: number }[];
  wins: number;
  trials: number;
  winRate: number;
  catchProbPerStart: number;
  expectedStarts: number;
  p50Starts: number;
  p90Starts: number;
  p95Starts: number;
}

interface ArceusBranch {
  readOnly: boolean;
  catchRatePerWin: number;
  note: string;
  latest: ArceusEvalEntry | null;
  history: ArceusEvalEntry[];
}

interface OpeningProvenance {
  planId: string;
  startingForms: number[];
  boxCount: number;
  regularCount: number;
  legendCount: number;
  ugSlots: number;
  dailyTripCap: number;
  ugSlot4Cost: number;
  realShardBank: number;
  expBankM: number;
  rareCandyBank: number;
  bpBank: number;
  candyBank: number;
  spicyBank: number;
  dryBank: number;
  rawGeodes: number[];
  itemizedExpCandies?: {
    candyFactory: { runs: number; xl: number; big: number; kantoEqXpM: number; rc: number };
    underground: { trips: number; s: number; m: number; xl: number; big: number; kantoEqXpM: number; rc: number };
  } | null;
}

interface MilestoneBadge {
  number: number;
  type: string;
  bossId: number;
  nameZh: string;
}

type CavernTheme = 'flooded' | 'volcanic' | 'crystal' | 'dark' | 'ancient' | 'galleries';

type ImpactTag =
  | { kind: 'gate' | 'bloc_r5' | 'bloc_push'; key: number; nameZh?: string }
  | { kind: 'ug'; key: CavernTheme }
  | { kind: 'candy' | 'relevel' | 'tower'; key: string };

interface ImpactDetails {
  bloc: {
    bossId: number;
    nameZh: string;
    beforePct: number;
    afterPct: number;
    reachedR5: boolean;
    deltaRbWeekly: number;
    deltaCubesWeekly: number;
  }[];
  ug: { theme: CavernTheme; deltaShardsDaily: number; beforeFloor: number; afterFloor: number }[];
  candy: { type: string; deltaXpDaily: number }[];
}

interface TrackNode {
  uid: string;
  track: 'gem' | 'rainbow' | 'spicy' | 'dry' | 'exp';
  seq: number;
  col: number;
  id: number;
  nameZh: string;
  fromLabel: string;
  toLabel: string;
  milestones: MilestoneBadge[];
  pair: string[];
  benefits: string[];
  impactTags?: ImpactTag[];
  impactDetails?: ImpactDetails;
  bundleKind?: 'rank2' | 'rank3';
  clears: number[];
  eliteUses: number[];
  eliteClearKeys?: string[];
  kpi?: NodeKpi | null;
  expKind?: 'rank_relevel' | 'tower_level' | 'elite_level' | 'bench_level';
  backfill?: boolean;
  benchJointAction?: boolean;
  forGate?: number;
  afterGemUid?: string;
  targetRank?: number;
  rankLabel?: string;
  expCostM?: number | null;
  rareCandies?: number | null;
  relevelCost?: { expM: number; rareCandies: number };
}

interface BattleResult {
  wins: number;
  trials: number;
  winRate: number;
}

interface GateMember {
  id: number;
  reqRank: number;
  reqTastePct: string;
  pair: string[];
}

interface Gate extends BattleResult {
  id: number;
  foeId: number;
  tier: number;
  nameZh: string;
  opening: boolean;
  checkpointNumber?: number | null;
  members: GateMember[];
}

interface DungeonChange {
  bucket: string;
  mode: string;
  beforeIds: number[];
  afterIds: number[];
  beforeVal: number;
  afterVal: number;
}

interface ClearBuild {
  id: number;
  r: number;
  t: number;
}

interface Clear extends BattleResult {
  id: number;
  number: number | null;
  opening: boolean;
  after: string | null;
  builds: ClearBuild[];
  squadChanges?: DungeonChange[];
}

interface RouteStage {
  key: string;
  startCol: number;
  endCol: number;
  endNode: TrackNode;
  milestoneNodeUids: Set<string>;
  numbers: number[];
  unlockIds: number[];
  r5BossIds: number[];
  towerFloors: number[];
  ugFloors: number[];
  hasUgSlot: boolean;
  swapCount: number;
}

const data = growthRouteData as any;
const isV5 = data.schemaVersion >= 5;
const isV6 = data.schemaVersion >= 6;
const isV7 = data.schemaVersion >= 7;
const normalizeVer = (ver?: string | null) => (ver ? (String(ver).startsWith('v') ? String(ver) : `v${ver}`) : '');
const routeGameVersion = normalizeVer(data.gameVersion);
const siteGameVersion = normalizeVer((metaData as any).gameVersion);
const routeGeneratedDate = typeof data.generatedAt === 'string' ? data.generatedAt.slice(0, 10) : '';
const routeVersionMismatch = Boolean(routeGameVersion && siteGameVersion && routeGameVersion !== siteGameVersion);
const opening = data.opening as OpeningProvenance | undefined;
const ugSlotMilestone = (data.ugSlotMilestone ?? null) as UgSlotMilestone | null;
const ugBreakthroughs = (data.ugBreakthroughs ?? []) as UgBreakthrough[];
const ugBreakthroughByUid = new Map<string, UgBreakthrough>(
  ugBreakthroughs.filter(bt => bt.uid).map(bt => [bt.uid!, bt])
);
const v7Stages = (data.stages ?? []) as V7Stage[];
const useChapterFlow = isV7 && v7Stages.length > 0;
const v7StageById = new Map<string, V7Stage>(v7Stages.map(st => [st.id, st]));
const eliteClears = (data.eliteClears ?? []) as EliteClearEntry[];
const eliteClearsByKey = new Map<string, EliteClearEntry>(eliteClears.map(entry => [entry.key, entry]));
const stageNumberByClearKey = new Map<string, number>();
for (const st of v7Stages) {
  for (const step of st.steps) {
    if (step.clearKey) stageNumberByClearKey.set(step.clearKey, st.number);
    for (const key of step.clearKeys ?? []) stageNumberByClearKey.set(key, st.number);
  }
}
const leagueMetaList = (data.v7Meta?.leagueMeta ?? []) as LeagueMetaEntry[];
const leagueMetaByRegion = new Map<string, LeagueMetaEntry>(leagueMetaList.map(entry => [entry.region, entry]));
const arceusBranch = data.arceusBranch as ArceusBranch | undefined;
const prerequisites = data.prerequisites as Prerequisites | undefined;
const PREREQ_STORAGE_KEY = 'pco-growth-prereq-lv100-v1';
const markedPrereqIds = ref<Set<number>>(new Set());
const hideMarkedPrereq = ref(false);
const marksSaved = ref(true);

function prereqModesOf(member: PrerequisiteMon, groupKey: string): string[] {
  if (member.modes?.length) return member.modes;
  return groupKey === 'bench' ? ['tower'] : [];
}

function prereqModeLabel(mode: string): string {
  const names: Record<string, [string, string]> = {
    ug: ['地下通道', 'Underground'],
    candy: ['糖果工厂', 'Candy Factory'],
    bloc: ['方块首领', 'Block Boss'],
    open: ['开局过关', 'Opening Clear'],
    tower: ['对战塔', 'Battle Tower']
  };
  const pair = names[mode];
  return pair ? pair[Number(isEn.value)] : mode;
}

function isPrereqMarked(id: number): boolean {
  return markedPrereqIds.value.has(id);
}

function saveMarkedPrereqs(next: Set<number>) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(PREREQ_STORAGE_KEY, JSON.stringify([...next]));
    marksSaved.value = true;
  } catch {
    marksSaved.value = false;
  }
}

function togglePrereqMark(id: number) {
  const next = new Set(markedPrereqIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  markedPrereqIds.value = next;
  saveMarkedPrereqs(next);
}

function clearPrereqMarks() {
  const next = new Set<number>();
  markedPrereqIds.value = next;
  saveMarkedPrereqs(next);
}

const markedRegularCount = computed(() =>
  (prerequisites?.regularIds ?? []).filter(m => markedPrereqIds.value.has(m.id)).length
);
const markedTotalCount = computed(() => {
  if (!prerequisites) return 0;
  const all = [...prerequisites.regularIds, ...prerequisites.legendIds, ...prerequisites.benchLegendIds];
  return all.filter(m => markedPrereqIds.value.has(m.id)).length;
});
const prereqTotalCount = computed(() =>
  prerequisites ? prerequisites.regularCount + prerequisites.legendCount + prerequisites.benchLegendCount : 0
);

const prerequisiteGroups = computed(() => prerequisites ? [
  {
    key: 'regular',
    title: isEn.value
      ? `Regular Pokémon · Train to Lv. 100 (${prerequisites.regularCount})`
      : `常规宝可梦 · 需提前练满 Lv.100（${prerequisites.regularCount} 只）`,
    members: prerequisites.regularIds,
    markedCount: prerequisites.regularIds.filter(m => markedPrereqIds.value.has(m.id)).length
  },
  {
    key: 'legend',
    title: isEn.value
      ? `Legendary and Mythical Pokémon · Caught at Lv. 100 (${prerequisites.legendCount} starters)`
      : `传说与幻兽 · 实捕即 Lv.100（${prerequisites.legendCount} 只上阵）`,
    members: prerequisites.legendIds,
    markedCount: prerequisites.legendIds.filter(m => markedPrereqIds.value.has(m.id)).length
  },
  {
    key: 'bench',
    title: isEn.value
      ? `Zero-to-All Legendaries · Battle Tower Bench (${prerequisites.benchLegendCount})`
      : `从零神兽满级板凳 · 参与对战塔（${prerequisites.benchLegendCount} 只）`,
    members: prerequisites.benchLegendIds,
    markedCount: prerequisites.benchLegendIds.filter(m => markedPrereqIds.value.has(m.id)).length
  }
] : []);
const pIndex = pokemonIndex as Record<string, { num: number; nameZh: string; nameEn?: string }>;
const typeMap = metaData.types as Record<string, { color: string }>;
const cavernTypes: Record<string, string[]> = {
  flooded: ['water', 'grass', 'electric'],
  volcanic: ['fire', 'rock', 'ground'],
  crystal: ['ice', 'psychic', 'steel'],
  dark: ['ghost', 'dark', 'poison'],
  ancient: ['dragon', 'fighting'],
  galleries: ['normal', 'bug', 'flying']
};

const resourceTabs = [
  { key: 'ug', zh: '地下通道', en: 'Underground', countZh: '6 窟 12 队', countEn: '6 caverns, 12 teams' },
  { key: 'candy', zh: '糖果工厂', en: 'Candy Factory', countZh: '18 关', countEn: '18' },
  { key: 'bloc', zh: '方块首领', en: 'Block Bosses', countZh: '16 只', countEn: '16' }
] as const;
type ResourceMode = (typeof resourceTabs)[number]['key'];

interface PreviewMember {
  id: number;
  nameZh: string;
  isNew: boolean;
  training: string[];
}

interface PreviewTeam {
  team: PreviewMember[];
  updated: boolean;
  replaced: number[];
  unlockedBy: number | null;
  detail?: string;
}

interface ResourceOption {
  key: string;
  label: string;
  types: string[];
  summary: string;
  updated: boolean;
  teams: PreviewTeam[];
  bossId?: number;
  loot?: string;
  bossStatus?: string;
}

const baselineTab = ref<ResourceMode>('ug');
const previewExpanded = ref(!useChapterFlow);
const openingClearExpanded = ref(false);
const openingCarryoverExpanded = ref(false);
const eliteDrawerOpen = ref(false);
const eliteDrawerMode = ref<'zone' | 'league'>('zone');
const eliteDrawerScope = ref<'stage' | 'cumulative'>('stage');
const eliteLookupStage = ref<string>('all');
const eliteOddsFilter = ref<'all' | 'high' | 'mid' | 'low'>('all');
const focusedEliteNodeUid = ref<string | null>(null);
const activeStageKey = ref<string>(useChapterFlow ? v7Stages[0].id : 'opening'); // 'opening' | 'all' | stage.id / stage.key
const chapterSnapMode = ref<'after' | 'before'>('after');
const expandedStepKeys = ref<Set<string>>(new Set());
const stepWaveFilters = ref<Record<string, { mode: 'all' | 'zone' | 'league'; odds: 'all' | 'high' | 'mid' | 'low' }>>({});
const fullTrackOverviewOpen = ref(false);
const selectedStep = ref<TrackNode | null>(null);
const hoveredMonId = ref<number | null>(null);
const scrollEl = ref<HTMLElement | null>(null);

const activeHighlightId = computed(() => selectedStep.value?.id ?? hoveredMonId.value);

const monDisplayName = (id: number, fallbackZh = '') =>
  isEn.value ? pIndex[String(id)]?.nameEn || `#${id}` : pokeName(id, fallbackZh);
const tasteLabel = (value: string) => (isEn.value && value === '无口味' ? 'No Taste' : value);

function spriteUrl(id: number) {
  const num = pIndex[String(id)]?.num ?? id;
  const target = FORM_SPRITE_ID[id] ?? num;
  return `${import.meta.env.BASE_URL}sprites/pokemon/${target}.png`;
}

function pairLabel(pair: string[]) {
  const stats: Record<string, string[]> = {
    atk: ['物攻', 'Atk'], spa: ['特攻', 'SpA'], def: ['物防', 'Def'], spd: ['特防', 'SpD'], spe: ['速度', 'Spe']
  };
  const lang = Number(isEn.value);
  return `+${stats[pair[0]][lang]} / −${stats[pair[1]][lang]}`;
}

function formatActionShort(n: TrackNode) {
  if (n.track === 'rainbow') return pairLabel(n.pair);
  if (n.track === 'gem') return `${n.fromLabel}→${n.toLabel}`;
  if (n.track === 'exp') return `${n.fromLabel} → ${n.toLabel}`;
  return `${tasteLabel(n.fromLabel)}→${tasteLabel(n.toLabel)}`;
}

function benefitLabel(mode: string) {
  const names: Record<string, string[]> = {
    ug: ['地下通道', 'Underground'], candy: ['糖果工厂', 'Candy Factory'], bloc: ['方块首领', 'Block Boss'],
    tower: ['对战塔', 'Battle Tower']
  };
  return names[mode][Number(isEn.value)];
}

function expBadgeLabel(node: TrackNode) {
  if (node.expKind === 'bench_level') return isEn.value ? 'Bench Lv.100' : '替补练满';
  if (node.expKind !== 'rank_relevel') return benefitLabel('tower');
  const rank = node.rankLabel || `R${node.targetRank}`;
  return isEn.value ? `${rank} Re-level` : `${rank} 重练`;
}

const cavernShortNames: Record<CavernTheme, [string, string]> = {
  flooded: ['浸水暗道', 'Flooded'],
  volcanic: ['熔岩洞窟', 'Volcanic'],
  crystal: ['水晶洞窟', 'Crystal'],
  dark: ['幽暗洞穴', 'Dark'],
  ancient: ['太古遗迹', 'Ancient'],
  galleries: ['晶壁回廊', 'Galleries']
};

const cavernShortName = (theme: CavernTheme) => cavernShortNames[theme][Number(isEn.value)];
const candyImpactLabel = (type: string) => isEn.value ? `Candy · ${typeName(type)}` : `工厂·${typeName(type)}`;

function impactBadge(tag: ImpactTag, node?: TrackNode): { kind: string; label: string; bossId?: number } {
  switch (tag.kind) {
    case 'gate': {
      const name = monDisplayName(tag.key, tag.nameZh);
      return { kind: 'elite', label: isEn.value ? `Unlock · ${name}` : `解锁·${name}` };
    }
    case 'bloc_r5':
    case 'bloc_push': {
      const name = monDisplayName(tag.key, tag.nameZh);
      const bossId = Number(tag.key);
      if (tag.kind === 'bloc_r5') {
        return { kind: 'bloc', bossId, label: isEn.value ? `${name} · R5` : `${name}·稳5阶` };
      }
      const detail = node?.impactDetails?.bloc?.find(b => Number(b.bossId) === bossId);
      if (detail && detail.beforePct >= 80) {
        const pct = Math.round(detail.afterPct);
        return { kind: 'bloc', bossId, label: isEn.value ? `${name} · ${pct}% R5` : `${name}·5阶${pct}%` };
      }
      return { kind: 'bloc', bossId, label: isEn.value ? `${name} · Push R5` : `${name}·冲5阶` };
    }
    case 'ug':
      return { kind: 'ug', label: cavernShortName(tag.key) };
    case 'candy':
      return { kind: 'candy', label: candyImpactLabel(tag.key) };
    case 'relevel':
      return { kind: 'relevel', label: isEn.value ? `${tag.key} Re-level` : `${tag.key} 重练` };
    case 'tower':
      return { kind: 'tower', label: benefitLabel('tower') };
  }
}

function nodeBadges(node: TrackNode, skipR5BossIds?: Set<number>) {
  if (node.expKind === 'elite_level' && node.forGate != null) {
    const name = monDisplayName(node.forGate, forms.get(node.forGate)?.nameZh);
    return [{ kind: 'elite', label: isEn.value ? `Elite · ${name}` : `精英·${name}` }];
  }
  if (node.expKind === 'bench_level') {
    return [{ kind: 'relevel', label: isEn.value ? 'Bench Lv.100' : '替补练满' }];
  }
  if (node.impactTags) {
    const base = node.impactTags
      .filter(tag => !(skipR5BossIds?.size && tag.kind === 'bloc_r5' && skipR5BossIds.has(Number(tag.key))))
      .slice(0, 2)
      .map(tag => impactBadge(tag, node));
    if (node.backfill && base.length < 2) {
      base.push({ kind: 'ug', label: isEn.value ? '0-Shard Fill' : '0碎片回填' });
    }
    return base;
  }
  const badges = node.track === 'exp'
    ? [{ kind: node.expKind === 'rank_relevel' ? 'relevel' : 'tower', label: expBadgeLabel(node) }]
    : node.benefits.map(mode => ({ kind: mode, label: benefitLabel(mode) }));
  return [...badges, ...node.eliteUses.map(id => ({ kind: 'elite', label: monDisplayName(id) }))].slice(0, 2);
}

function inlineMilestoneBossSet(step: V7StageStep, uid: string) {
  return new Set(inlineMilestonesForNode(step, uid).map(m => Number(m.bossId)));
}

const expNodes: TrackNode[] = data.grid.tracks.exp ?? [];
const allTrackNodes: TrackNode[] = [
  ...data.grid.tracks.gem,
  ...data.grid.tracks.rainbow,
  ...data.grid.tracks.spicy,
  ...data.grid.tracks.dry,
  ...expNodes
].sort((a: TrackNode, b: TrackNode) => a.col - b.col);

const nodesByUid = new Map<string, TrackNode>(allTrackNodes.map(node => [node.uid, node]));
const maxCol = allTrackNodes.reduce((m, n) => Math.max(m, n.col), 1);
const openingTowerFloors: number[] = [];
const towerFloorsByUid = new Map<string, number[]>();
for (const milestone of (data.grid.towerMilestones ?? []) as TowerMilestone[]) {
  if (!milestone.achieved) continue;
  if (milestone.opening) {
    openingTowerFloors.push(milestone.floor);
  } else if (milestone.atUid) {
    const floors = towerFloorsByUid.get(milestone.atUid) ?? [];
    floors.push(milestone.floor);
    towerFloorsByUid.set(milestone.atUid, floors);
  }
}

function towerLabel(floors: number[]) {
  return `${benefitLabel('tower')} ${floors.map(floor => `${floor}F`).join(' / ')}`;
}

const ugMilestones: UgMilestone[] = data.grid.ugMilestones ?? [];
const ugFloorsByUid = new Map<string, number[]>();
for (const milestone of ugMilestones) {
  if (!milestone.achieved || !milestone.atUid) continue;
  const floors = ugFloorsByUid.get(milestone.atUid) ?? [];
  floors.push(milestone.floor);
  ugFloorsByUid.set(milestone.atUid, floors);
}

function ugLabel(floors: number[]) {
  return `${benefitLabel('ug')} ${floors.map(floor => `${floor}F`).join(' / ')}`;
}

const clears = data.clears as Clear[];
const clearsById = new Map(clears.map(clear => [clear.id, clear]));
const openingForms: number[] = [
  ...new Set<number>([...data.startingForms, ...clears.filter(c => c.opening).map(c => c.id)])
];
const gateEntries = (data.gates ?? data.eliteSprints) as Gate[];
const forms = new Map(gateEntries.map(gate => [gate.id, gate]));
const openingGate = gateEntries.find(gate => gate.opening) ?? null;
const clearTastePcts = ['', '+10.0%', '+13.4%', '+16.2%', '+18.4%', '+20.0%'];

function eliteLabel(tier: number) {
  return `${isEn.value ? 'Elite' : '精英'} ${['I', 'II', 'III', 'IV', 'V'][tier - 1] ?? tier}`;
}

function retryBand(winRate: number): 'high' | 'mid' | 'low' {
  if (winRate >= 20) return 'high';
  if (winRate >= 5) return 'mid';
  return 'low';
}

function retryBandLabel(band: 'high' | 'mid' | 'low') {
  if (band === 'high') return isEn.value ? 'Higher odds' : '较高胜率';
  if (band === 'mid') return isEn.value ? 'Expect retries' : '需多次尝试';
  return isEn.value ? 'Very low odds' : '胜率很低，预留重试时间';
}

function windowLabel(w?: { when: string | null; moon: string | null }) {
  if (!w) return '';
  const parts: string[] = [];
  if (w.when === 'day') parts.push(isEn.value ? 'Day (08–20h)' : '白天');
  else if (w.when === 'night') parts.push(isEn.value ? 'Night (20–08h)' : '夜晚');
  if (w.moon === 'full') parts.push(isEn.value ? 'Full Moon' : '满月');
  else if (w.moon === 'new') parts.push(isEn.value ? 'New Moon' : '新月');
  return parts.join(' · ');
}

function eliteChallengeUrl(entry: EliteClearEntry) {
  const base = withBase(localePath('/guide/legendary-challenges'));
  const params = new URLSearchParams();
  if (entry.mode === 'league' && entry.region) {
    params.set('mode', 'league');
    params.set('region', entry.region);
    params.set('diff', String(entry.tier));
  } else if (entry.foeId != null) {
    params.set('boss', String(entry.foeId));
    params.set('diff', String(entry.tier));
  }
  return `${base}?${params.toString()}`;
}

function nodeEliteGemCount(node: TrackNode) {
  let count = 0;
  for (const key of node.eliteClearKeys ?? []) {
    if (eliteClearsByKey.get(key)?.gemType) count++;
  }
  return count;
}

function bossLabel(gate: Gate) {
  return `${monDisplayName(gate.foeId)} · ${eliteLabel(gate.tier)}`;
}

function challengeLabel(id: number) {
  const gate = forms.get(id);
  if (!gate) return monDisplayName(id);
  const form = monDisplayName(id, gate.nameZh);
  return isEn.value ? `${bossLabel(gate)} → Unlock ${form}` : `${bossLabel(gate)} → 解锁 ${form}`;
}

function winRateLabel({ winRate }: BattleResult) {
  return isEn.value ? `Win rate ${winRate}%` : `胜率 ${winRate}%`;
}

function clearTraining(rank: number, taste: string, pair: string[]) {
  if (taste) return [`R${rank}`, taste, pairLabel(pair)];
  return [rank ? `R${rank}` : (isEn.value ? 'Bare R0' : '裸 R0')];
}

const openingClearTeam = computed(() => (openingGate?.members ?? []).map(member => ({
  id: member.id,
  training: clearTraining(member.reqRank, member.reqTastePct === '无口味' ? '' : member.reqTastePct, member.pair)
})));

function stepLabel(node: TrackNode) {
  const names = {
    gem: ['宝石', 'Gem'], rainbow: ['彩虹', 'Rainbow'], spicy: ['辣方块', 'Spicy'], dry: ['涩方块', 'Dry'],
    exp: ['经验', 'EXP']
  };
  return `${names[node.track][Number(isEn.value)]} #${node.seq}`;
}

function checkpointLabel(first: number, last = first) {
  const range = first === last ? String(first) : `${first}–${last}`;
  return isEn.value ? `Milestone ${range}` : `节点 ${range}`;
}

function clearLabel(id: number) {
  const number = forms.get(id)?.checkpointNumber;
  return number != null ? checkpointLabel(number) : (isEn.value ? 'Opening battle' : '开局解锁战');
}

// Build ordered route stages by grouping milestones that occur on the same column
const rawMilestones = [
  ...clears.filter(c => !c.opening && c.after).map(c => ({
    number: c.number!, kind: 'form', id: c.id, node: nodesByUid.get(c.after!)!, swapCount: c.squadChanges?.length ?? 0
  })),
  ...data.grid.milestones.map((m: any) => ({
    number: m.number as number, kind: 'bloc', id: m.bossId as number, node: nodesByUid.get(m.uid)!, swapCount: 0
  })),
  ...[...towerFloorsByUid].flatMap(([uid, floors]) => floors.map(floor => ({
    number: null, kind: 'tower', id: floor, node: nodesByUid.get(uid)!, swapCount: 0
  }))),
  ...[...ugFloorsByUid].flatMap(([uid, floors]) => floors.map(floor => ({
    number: null, kind: 'ug', id: floor, node: nodesByUid.get(uid)!, swapCount: 0
  }))),
  ...(ugSlotMilestone?.atUid && nodesByUid.has(ugSlotMilestone.atUid) ? [{
    number: null, kind: 'ug_slot', id: ugSlotMilestone.slot, node: nodesByUid.get(ugSlotMilestone.atUid)!, swapCount: 0
  }] : [])
].sort((a, b) => a.node.col - b.node.col || (a.number ?? Infinity) - (b.number ?? Infinity));

const stages: RouteStage[] = [];
{
  const grouped = new Map<number, typeof rawMilestones>();
  for (const m of rawMilestones) {
    const list = grouped.get(m.node.col) ?? [];
    list.push(m);
    grouped.set(m.node.col, list);
  }
  const cols = [...grouped.keys()].sort((a, b) => a - b);
  let prevEnd = 0;
  cols.forEach((col, idx) => {
    const items = grouped.get(col)!;
    const isLast = idx === cols.length - 1;
    const endCol = !isV5 && isLast ? maxCol : col;
    stages.push({
      key: `stage-${idx + 1}`,
      startCol: prevEnd + 1,
      endCol,
      endNode: items[items.length - 1].node,
      milestoneNodeUids: new Set(items.map(item => item.node.uid)),
      numbers: items.flatMap(item => item.number == null ? [] : [item.number]).sort((a, b) => a - b),
      unlockIds: items.filter(item => item.kind === 'form').map(item => item.id),
      r5BossIds: items.filter(item => item.kind === 'bloc').map(item => item.id),
      towerFloors: items.filter(item => item.kind === 'tower').map(item => item.id),
      ugFloors: items.filter(item => item.kind === 'ug').map(item => item.id),
      hasUgSlot: items.some(item => item.kind === 'ug_slot'),
      swapCount: items.reduce((s, i) => s + i.swapCount, 0)
    });
    prevEnd = endCol;
  });
  const lastNode = allTrackNodes.at(-1);
  if (isV5 && lastNode && maxCol > prevEnd) {
    stages.push({
      key: 'endgame', startCol: prevEnd + 1, endCol: maxCol, endNode: lastNode,
      milestoneNodeUids: new Set(allTrackNodes.filter(node => node.col === maxCol).map(node => node.uid)),
      numbers: [], unlockIds: [], r5BossIds: [], towerFloors: [], ugFloors: [], hasUgSlot: false, swapCount: 0
    });
  }
}

function stageR5Label(ids: number[]) {
  if (ids.length === 1) return `${monDisplayName(ids[0])} R5`;
  return isEn.value ? `${ids.length} bosses at R5` : `${ids.length} 只首领 R5`;
}

function stageTitleText(stage: RouteStage, detailed = false) {
  const parts: string[] = [];
  if (stage.hasUgSlot) {
    parts.push(isEn.value ? 'Unlock 4th UG Slot (10→12 trips/d)' : '解锁地下第 4 槽（10→12 趟/日）');
  }
  if (stage.r5BossIds.length) {
    parts.push(detailed ? stage.r5BossIds.map(id => `${monDisplayName(id)} R5`).join(', ') : stageR5Label(stage.r5BossIds));
  }
  if (stage.unlockIds.length) {
    const forms = !detailed && stage.unlockIds.length > 1
      ? (isEn.value ? `${stage.unlockIds.length} forms` : `${stage.unlockIds.length} 个形态`)
      : stage.unlockIds.map(id => monDisplayName(id)).join(', ');
    parts.push(isEn.value ? `Unlock ${forms}` : `解锁 ${forms}`);
  }
  if ((stage.numbers.length || stage.hasUgSlot) && stage.ugFloors.length) parts.push(ugLabel(stage.ugFloors));
  return parts.join(' · ');
}

function stageLabel(stage: RouteStage) {
  if (stage.numbers.length) return checkpointLabel(stage.numbers[0], stage.numbers.at(-1)!);
  if (stage.hasUgSlot) return isEn.value ? 'UG Slot 4' : '地下第 4 槽';
  if (stage.ugFloors.length) return ugLabel(stage.ugFloors);
  if (stage.towerFloors.length) return towerLabel(stage.towerFloors);
  return isEn.value ? 'Further Training' : '后续养成';
}

const activeV7Stage = computed<V7Stage | null>(() =>
  useChapterFlow ? (v7StageById.get(activeStageKey.value) ?? null) : null
);
const activeV7Index = computed(() =>
  activeV7Stage.value ? v7Stages.findIndex(s => s.id === activeV7Stage.value!.id) : -1
);
const prevV7Stage = computed<V7Stage | null>(() =>
  activeV7Index.value > 0 ? v7Stages[activeV7Index.value - 1] : null
);
const nextV7Stage = computed<V7Stage | null>(() =>
  activeV7Index.value >= 0 && activeV7Index.value < v7Stages.length - 1
    ? v7Stages[activeV7Index.value + 1]
    : null
);

function stageTitle(st: V7Stage) {
  return isEn.value ? st.titleEn : st.titleZh;
}

const chapterStops = computed(() => v7Stages.map(stage => {
  const { unlocks, r5Reached, maxTasteReached } = stage.summary;
  const portrait = unlocks[0] ?? r5Reached[0] ?? maxTasteReached[0];
  return {
    id: stage.id,
    number: stage.number,
    label: isEn.value ? `Chapter ${stage.number}: ${stage.titleEn}` : `第 ${stage.number} 章：${stage.titleZh}`,
    portrait
  };
}));

// A selected chapter is a preview, not a record of clears.
const chapterOpener = computed(() => {
  const step = activeV7Stage.value?.steps[0];
  if (!step) return '';
  const node = stepTrainingNodes(step)[0];
  if (node) return `${monDisplayName(node.id, node.nameZh)} · ${trackShortName(node.track)} ${formatActionShort(node)}`;
  const battle = unlockBattleEntry(step) ?? stepClearsList(step)[0];
  if (battle) return isEn.value ? `Challenge ${shortClearTitle(battle)}` : `挑战${shortClearTitle(battle)}`;
  if (step.subType === 'ug_slot') return isEn.value ? `Buy Underground slot ${step.slot}` : `购入地下第 ${step.slot} 槽`;
  if (step.subType === 'ug_breakthrough' && step.target) return ugLabel([step.target]);
  return '';
});

function focusSection(id: string) {
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: 'start' });
}

const chapterFirstFight = computed(() => {
  const first = activeV7Stage.value?.steps[0];
  return first?.type === 'battle_wave' ? stepClearsList(first)[0] : undefined;
});

async function showChapterSteps() {
  const chapter = activeV7Stage.value!;
  const first = chapter.steps[0];
  if (chapterFirstFight.value && !isStepExpanded(chapter.id, first.stepNo)) {
    toggleStepExpanded(chapter.id, first.stepNo);
    await nextTick();
  }
  focusSection('chapter-flow-section');
}

const stageChoices = computed(() => {
  if (useChapterFlow) {
    const totalClears = eliteClears.length;
    return [
      {
        key: 'opening',
        label: isEn.value ? 'Opening · Bare R0' : '初始状态 · 裸 R0',
        target: opening
          ? (isEn.value ? `${opening.boxCount} Pokémon, ${opening.ugSlots} Underground slots` : `${opening.boxCount} 只宝可梦，地下 ${opening.ugSlots} 槽`)
          : (isEn.value ? 'Opening teams & carryover' : '开局阵容与结余'),
        detail: '',
        status: '',
        towerFloors: openingTowerFloors
      },
      ...v7Stages.map(st => ({
        key: st.id,
        label: isEn.value ? `Chapter ${st.number}` : `章节 ${st.number}`,
        target: stageTitle(st),
        detail: stageTitle(st),
        towerFloors: st.summary.towerFloorsHit,
        status: isEn.value
          ? `${st.summary.battleCount} clears · +${st.summary.gemsEarned} gems`
          : `${st.summary.battleCount} 首通 · +${st.summary.gemsEarned} 宝石`
      })),
      {
        key: 'all',
        label: isEn.value ? `Full Route (${v7Stages.length} Chapters)` : `全程总览（${v7Stages.length} 章）`,
        target: isEn.value ? `All ${totalClears} elite clears & 5-track matrix` : `全部 ${totalClears} 场首通与 5 轨总览`,
        detail: '',
        status: '',
        towerFloors: []
      }
    ];
  }
  return [
    {
      key: 'opening', label: isEn.value ? 'Initial Node: Bare R0' : '初始节点：裸 R0',
      target: '', detail: '', status: '', towerFloors: openingTowerFloors
    },
    ...stages.map(stage => ({
      key: stage.key,
      label: stageLabel(stage),
      target: stageTitleText(stage),
      detail: stageTitleText(stage, true),
      towerFloors: stage.numbers.length || stage.ugFloors.length ? stage.towerFloors : [],
      status: stage.swapCount
        ? (isEn.value ? `${stage.swapCount} swaps` : `${stage.swapCount} 队换人`)
        : ''
    })),
    { key: 'all', label: isEn.value ? 'Full Route' : '全程总览', target: '', detail: '', status: '', towerFloors: [] }
  ];
});

const activeStageChoice = computed(() => stageChoices.value.find(stage => stage.key === activeStageKey.value) ?? stageChoices.value[0]);
const activeStageLabel = computed(() => activeStageChoice.value.label);
const resourceHeading = computed(() => {
  if (useChapterFlow) {
    if (activeStageKey.value === 'opening') {
      return isEn.value ? 'Baseline — Resource Yields & Opening Teams' : '初始状态——开局收益与阵容';
    }
    if (activeStageKey.value === 'all') {
      return isEn.value ? 'Full Route — Final Yields & Teams' : '全程总览——终态收益与阵容';
    }
    const st = activeV7Stage.value;
    if (st) {
      return isEn.value ? `Chapter ${st.number} · Yields and teams` : `第 ${st.number} 章 · 收益与阵容`;
    }
  }
  let label = activeStageLabel.value;
  if (selectedStep.value) {
    label = stepLabel(selectedStep.value);
  } else if (activeStageKey.value === 'opening') {
    label = isEn.value ? 'Initial Node' : '初始节点';
  }
  return isEn.value ? `${label} — Resource Yields` : `${label}——副本收益`;
});

const viewedStage = computed<RouteStage | null>(() => {
  if (useChapterFlow) return null;
  if (activeStageKey.value === 'all') return null;
  if (activeStageKey.value === 'opening') return stages[0] ?? null;
  return stages.find(s => s.key === activeStageKey.value) ?? stages[0] ?? null;
});
const viewedR5BossIds = computed(() => viewedStage.value?.r5BossIds ?? []);

const stageClearTeams = computed(() => (viewedStage.value?.unlockIds ?? []).map(id => {
  const clear = clearsById.get(id)!;
  const gate = forms.get(id)!;
  const team = clear.builds.map(build => {
    const taste = clearTastePcts[build.t];
    const pair = gate.members.find(member => member.id === build.id)?.pair ?? data.tastePairs?.[build.id] ?? ['atk', 'spa'];
    return { id: build.id, training: clearTraining(build.r, taste, pair) };
  });
  return { clear, team };
}));

// Active progress node / column driving Top KPIs & Resource Mode Squads
const activeProgressNode = computed<TrackNode | null>(() => {
  if (useChapterFlow) {
    if (activeStageKey.value === 'opening') return null;
    if (activeStageKey.value === 'all') return allTrackNodes[allTrackNodes.length - 1] ?? null;
    const st = activeV7Stage.value;
    if (!st) return null;
    const colLimit = chapterSnapMode.value === 'before'
      ? (st.number === 1 ? 0 : v7Stages[st.number - 2].endCol)
      : st.endCol;
    if (colLimit <= 0) return null;
    return [...allTrackNodes].reverse().find(n => n.col <= colLimit) ?? null;
  }
  if (selectedStep.value) return selectedStep.value;
  if (activeStageKey.value === 'opening') return null;
  if (activeStageKey.value === 'all') return allTrackNodes[allTrackNodes.length - 1] ?? null;
  return viewedStage.value?.endNode ?? null;
});

const ugMilestoneStatus = computed(() => {
  const col = activeProgressNode.value?.col ?? 0;
  const milestones = ugMilestones.map(m => ({
    floor: m.floor,
    reached: m.achieved && m.atCol != null && m.atCol <= col
  }));
  // Show the last floor reached and the next objective.
  return milestones.filter((m, i) => m.reached ? !milestones[i + 1]?.reached : !i || milestones[i - 1].reached);
});

const weekendCount = data.baseline.blocDetails.filter((boss: any) => boss.weekendR5Pct >= 80).length;
const formatXp = (xp: number) => (isEn.value ? `${(xp / 1e6).toFixed(2)}M` : `${(xp / 1e4).toFixed(0)}万`);

// Live progress snapshot: updates ALL KPIs + all 3 resource modes (supports Chapter Before/After toggle in v7)
const progressSnapshot = computed(() => {
  const activeNode = activeProgressNode.value;
  const activeCol = activeNode?.col ?? 0;
  const v7St = activeV7Stage.value;
  const isChapterBefore = Boolean(useChapterFlow && v7St && chapterSnapMode.value === 'before');
  const isInitial = useChapterFlow
    ? (activeStageKey.value === 'opening' || (isChapterBefore && v7St?.number === 1))
    : activeNode === null;
  const isFullSnapshot = activeStageKey.value === 'all' && (!selectedStep.value || useChapterFlow);
  const stageMilestones = selectedStep.value ? null : viewedStage.value?.milestoneNodeUids;
  const includesNode = (node: TrackNode) =>
    useChapterFlow
      ? node.col <= activeCol
      : (node.col < activeCol || node.uid === activeNode?.uid ||
        (node.col === activeCol && (isFullSnapshot || stageMilestones?.has(node.uid))));

  const openingBaseKpi: NodeKpi = {
    ugDailyShards: data.baseline.ugTotalDailyShards,
    ugDailyRealShards: data.baseline.ugDailyRealShards,
    ugSlots: data.baseline.ugSlots,
    ugDailyTripCap: data.baseline.ugDailyTripCap,
    candyDailyXp: data.baseline.candyAvgDailyXp,
    blocDailyCubes: data.baseline.blocAvgDailyCubes,
    blocDailyRainbow: data.baseline.blocAvgDailyRainbow,
    blocSteadyR5Count: data.baseline.blocSteadyR5Count,
    towerAvgFloor: data.baseline.towerAvgFloor,
    towerWeeklyBp: data.baseline.towerWeeklyBp,
    towerEggs: data.baseline.towerEggs,
    eliteZoneCleared: data.baseline.eliteZoneCleared,
    eliteZoneTotal: data.baseline.eliteZoneTotal,
    eliteZoneGemClears: data.baseline.eliteZoneGemClears,
    eliteLeagueCleared: data.baseline.eliteLeagueCleared,
    eliteLeagueTotal: data.baseline.eliteLeagueTotal,
    eliteGemsEarned: data.baseline.eliteGemsEarned
  };

  let baseKpi: NodeKpi = openingBaseKpi;
  let kpi: NodeKpi;
  if (useChapterFlow) {
    if (activeStageKey.value === 'opening') {
      kpi = openingBaseKpi;
    } else if (activeStageKey.value === 'all') {
      kpi = v7Stages[v7Stages.length - 1].afterKpi;
    } else if (v7St) {
      baseKpi = v7St.beforeKpi;
      kpi = chapterSnapMode.value === 'before' ? v7St.beforeKpi : v7St.afterKpi;
    } else {
      kpi = openingBaseKpi;
    }
  } else {
    const nodeKpi = activeNode?.kpi ?? openingBaseKpi;
    kpi = isFullSnapshot ? {
      ...nodeKpi,
      blocSteadyR5Count: allTrackNodes.reduce((count, node) =>
        Math.max(count, node.kpi?.blocSteadyR5Count ?? 0), openingBaseKpi.blocSteadyR5Count)
    } : nodeKpi;
  }

  const realShards = kpi.ugDailyRealShards ?? (data.schemaVersion === 4
    ? Math.round((kpi.ugDailyShards / Math.max(1, openingBaseKpi.ugDailyShards)) * 197)
    : undefined);

  // 2. Per-Pokémon cumulative Rank & Taste state up to activeCol
  const trained = new Map<number, { rank: number; taste: string }>();
  if (!isInitial) {
    for (const node of allTrackNodes) {
      if (node.col > activeCol) break;
      if (!includesNode(node) || node.track === 'exp') continue;
      const cur = trained.get(node.id) ?? { rank: 0, taste: '' };
      if (node.track === 'gem') {
        const parsed = Number(node.toLabel.replace(/^R/i, ''));
        if (Number.isFinite(parsed)) cur.rank = Math.max(cur.rank, parsed);
      } else {
        cur.taste = node.toLabel;
      }
      trained.set(node.id, cur);
    }
  }

  // 3. Drive live yields/floors/lineups directly from stageSnapshots (Before vs After in v7!)
  const stageSnapshots: any[] = data.stageSnapshots ?? [];
  let activeStageSnap: any = null;
  let compareSnap: any = null;
  if (useChapterFlow && stageSnapshots.length) {
    if (activeStageKey.value === 'opening') {
      activeStageSnap = stageSnapshots[0];
      compareSnap = stageSnapshots[0];
    } else if (activeStageKey.value === 'all') {
      activeStageSnap = stageSnapshots[stageSnapshots.length - 1];
      compareSnap = stageSnapshots[0];
    } else if (v7St) {
      const idx = chapterSnapMode.value === 'before' ? v7St.beforeSnapshotIdx : v7St.afterSnapshotIdx;
      activeStageSnap = stageSnapshots[idx] ?? stageSnapshots[0];
      compareSnap = stageSnapshots[v7St.beforeSnapshotIdx] ?? stageSnapshots[0];
    }
  } else if (!isInitial && stageSnapshots.length) {
    activeStageSnap = isFullSnapshot
      ? stageSnapshots[stageSnapshots.length - 1]
      : [...stageSnapshots].reverse().find((s: any) => s.col <= activeCol) ?? stageSnapshots[0];
  }

  const ugBaseBySlot = new Map<number, any>();
  data.baseline.ugDetails.forEach((u: any, idx: number) => ugBaseBySlot.set(u.slot ?? idx, u));
  const ugCompareBySlot = new Map<number, any>();
  (compareSnap?.ugDetails ?? []).forEach((u: any, idx: number) => ugCompareBySlot.set(u.slot ?? idx, u));

  const ug = activeStageSnap?.ugDetails?.length
    ? activeStageSnap.ugDetails.map((snapU: any, idx: number) => {
        const baseU = ugBaseBySlot.get(snapU.slot ?? idx) ?? data.baseline.ugDetails[idx];
        const compU = ugCompareBySlot.get(snapU.slot ?? idx);
        const openingIds = (compU?.ids ?? (baseU?.team ?? []).map((m: any) => m.id)) as number[];
        const currentIds = [...(snapU.ids ?? openingIds)] as number[];
        return {
          ...baseU,
          theme: snapU.theme,
          startFloor: snapU.startFloor ?? baseU?.startFloor ?? 1,
          avgClearedFloors: snapU.avgClearedFloors ?? baseU?.avgClearedFloors ?? 0,
          openingIds,
          currentIds,
          currentShards: snapU.dailyShards ?? baseU?.dailyShards ?? 0,
          updated: currentIds.join(',') !== openingIds.join(','),
          unlockedBy: null as number | null
        };
      })
    : data.baseline.ugDetails.map((u: any) => ({
        ...u,
        openingIds: u.team.map((m: any) => m.id) as number[],
        currentIds: u.team.map((m: any) => m.id) as number[],
        currentShards: u.dailyShards as number,
        updated: false,
        unlockedBy: null as number | null
      }));

  const candySnapMap = new Map<string, any>((activeStageSnap?.candyDetails ?? []).map((c: any) => [c.type, c]));
  const candyCompMap = new Map<string, any>((compareSnap?.candyDetails ?? []).map((c: any) => [c.type, c]));
  const candy = data.baseline.candyDetails.map((c: any) => {
    const openingIds = (candyCompMap.get(c.type)?.ids ?? c.team.map((m: any) => m.id)) as number[];
    const snapC = candySnapMap.get(c.type);
    const currentIds = snapC?.ids ? ([...snapC.ids] as number[]) : [...openingIds];
    return {
      ...c,
      avgFloors: snapC?.avgFloors ?? c.avgFloors,
      openingIds,
      currentIds,
      currentXp: snapC?.dailyXp ?? (c.dailyXp as number),
      updated: currentIds.join(',') !== openingIds.join(','),
      unlockedBy: null as number | null
    };
  });

  const blocSnapMap = new Map<number, any>((activeStageSnap?.blocDetails ?? []).map((b: any) => [Number(b.bossId), b]));
  const blocCompMap = new Map<number, any>((compareSnap?.blocDetails ?? []).map((b: any) => [Number(b.bossId), b]));
  const bloc = data.baseline.blocDetails.map((b: any) => {
    const openingIds = (blocCompMap.get(Number(b.bossId))?.ids ?? b.team.map((m: any) => m.id)) as number[];
    const snapB = blocSnapMap.get(Number(b.bossId));
    const currentIds = snapB?.ids ? ([...snapB.ids] as number[]) : [...openingIds];
    return {
      ...b,
      weekdayAvgStep: snapB?.weekdayAvgStep ?? b.weekdayAvgStep,
      weekdayR5Pct: snapB?.weekdayR5Pct ?? b.weekdayR5Pct,
      weekendR5Pct: snapB?.weekendR5Pct ?? b.weekendR5Pct,
      avgRainbowPerDay: snapB?.avgRainbowPerDay ?? b.avgRainbowPerDay,
      status: snapB?.status ?? b.status,
      openingIds,
      currentIds,
      currentCubes: snapB?.avgCubesPerDay ?? (b.avgCubesPerDay as number),
      updated: currentIds.join(',') !== openingIds.join(','),
      unlockedBy: null as number | null,
      reachedR5Milestone: null as number | null
    };
  });

  const appliedClears = isInitial
    ? []
    : clears
        .filter(c => !c.opening && c.after && includesNode(nodesByUid.get(c.after)!))
        .sort((a, b) => (nodesByUid.get(a.after!)?.col ?? 0) - (nodesByUid.get(b.after!)?.col ?? 0));

  const sigOf = (ids: number[]) => [...ids].sort((a, b) => a - b).join(',');

  if (!activeStageSnap) {
    for (const clear of appliedClears) {
      for (const ch of clear.squadChanges ?? []) {
        const [mode, key] = ch.bucket.split('/');
        if (mode === 'ug') {
          const beforeSig = sigOf(ch.beforeIds);
          const slot = ug.find((u: any) => u.theme === key && sigOf(u.currentIds) === beforeSig);
          if (slot) {
            slot.currentIds = [...ch.afterIds];
            slot.currentShards = ch.afterVal;
            slot.updated = slot.currentIds.join(',') !== slot.openingIds.join(',');
            slot.unlockedBy = clear.id;
          }
        } else if (mode === 'candy') {
          const slot = candy.find((c: any) => c.type === key);
          if (slot) {
            slot.currentIds = [...ch.afterIds];
            slot.currentXp = ch.afterVal;
            slot.updated = slot.currentIds.join(',') !== slot.openingIds.join(',');
            slot.unlockedBy = clear.id;
          }
        } else if (mode === 'bloc') {
          const slot = bloc.find((b: any) => String(b.bossId) === key);
          if (slot) {
            slot.currentIds = [...ch.afterIds];
            slot.currentCubes = ch.afterVal;
            slot.updated = slot.currentIds.join(',') !== slot.openingIds.join(',');
            slot.unlockedBy = clear.id;
          }
        }
      }
    }
  } else {
    for (const clear of appliedClears) {
      for (const u of ug) if (u.currentIds.includes(clear.id)) u.unlockedBy = clear.id;
      for (const c of candy) if (c.currentIds.includes(clear.id)) c.unlockedBy = clear.id;
      for (const b of bloc) if (b.currentIds.includes(clear.id)) b.unlockedBy = clear.id;
    }
  }

  if (!isInitial) {
    for (const ms of data.grid.milestones) {
      if (includesNode(nodesByUid.get(ms.uid)!)) {
        const slot = bloc.find((b: any) => b.bossId === ms.bossId);
        if (slot && slot.status !== 'steady') {
          slot.status = 'steady';
          slot.reachedR5Milestone = ms.number;
        }
      }
    }
  }

  const decorateTeam = (openingIds: number[], currentIds: number[]) => {
    const openSet = new Set(openingIds);
    const curSet = new Set(currentIds);
    const team = currentIds.map((id): PreviewMember => {
      const st = trained.get(id);
      const training = [`R${st?.rank ?? 0}`];
      if (st?.taste) training.push(tasteLabel(st.taste));
      return {
        id,
        nameZh: pIndex[String(id)]?.nameZh || String(id),
        isNew: !isInitial && !isChapterBefore && !openSet.has(id),
        training
      };
    });
    const replaced = isInitial || isChapterBefore ? [] : openingIds.filter(id => !curSet.has(id));
    return { team, replaced };
  };

  const ugView = ug.map((u: any) => ({ ...u, ...decorateTeam(u.openingIds, u.currentIds) }));
  const candyView = candy.map((c: any) => ({ ...c, ...decorateTeam(c.openingIds, c.currentIds) }));
  const blocView = bloc.map((b: any) => ({ ...b, ...decorateTeam(b.openingIds, b.currentIds) }));

  // 4. Pair the 2 Underground teams of each cavern into 6 grouped cavern cards
  const ugByTheme = new Map<string, any>();
  for (const u of ugView) {
    if (!ugByTheme.has(u.theme)) {
      ugByTheme.set(u.theme, {
        theme: u.theme,
        themeZh: u.themeZh,
        themeEn: u.themeEn,
        teams: [] as any[],
        totalShards: 0,
        anyUpdated: false
      });
    }
    const group = ugByTheme.get(u.theme)!;
    group.teams.push(u);
    group.totalShards += u.currentShards;
    if (u.updated) group.anyUpdated = true;
  }
  const ugGroups = [...ugByTheme.values()]
    .map(g => ({
      ...g,
      teams: g.teams.sort((a: any, b: any) => b.currentShards - a.currentShards)
    }))
    .sort((a, b) => b.totalShards - a.totalShards);

  return {
    isInitial,
    baseKpi,
    kpi,
    realShards,
    ugGroups,
    candy: candyView,
    bloc: blocView,
    updates: {
      ug: ugView.filter((team: { updated: boolean }) => team.updated).length,
      candy: candyView.filter((team: { updated: boolean }) => team.updated).length,
      bloc: blocView.filter((boss: { updated: boolean; reachedR5Milestone: number | null }) =>
        boss.updated || boss.reachedR5Milestone != null).length
    }
  };
});

// Chapter Execution Flow Helpers (v7)
function stepUiKey(stageId: string, stepNo: number) {
  return `${stageId}:${stepNo}`;
}

function isStepExpanded(stageId: string, stepNo: number) {
  return expandedStepKeys.value.has(stepUiKey(stageId, stepNo));
}

function toggleStepExpanded(stageId: string, stepNo: number) {
  const key = stepUiKey(stageId, stepNo);
  const next = new Set(expandedStepKeys.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedStepKeys.value = next;
}

function getStepFilter(stageId: string, stepNo: number) {
  return stepWaveFilters.value[stepUiKey(stageId, stepNo)] ?? { mode: 'all' as const, odds: 'all' as const };
}

function setStepFilter(stageId: string, stepNo: number, patch: Partial<{ mode: 'all' | 'zone' | 'league'; odds: 'all' | 'high' | 'mid' | 'low' }>) {
  const key = stepUiKey(stageId, stepNo);
  const prev = getStepFilter(stageId, stepNo);
  stepWaveFilters.value = { ...stepWaveFilters.value, [key]: { ...prev, ...patch } };
}

function battlePhaseLabel(phase?: string) {
  switch (phase) {
    case 'pre': return isEn.value ? 'Pre-Training' : '战前首通';
    case 'post_unlock': return isEn.value ? 'Post-Unlock Sweep' : '解锁后扫荡';
    case 'post': return isEn.value ? 'Post-Training Sweep' : '战后扫荡';
    default: return isEn.value ? 'Mid-Chapter' : '阶段首通';
  }
}

function waveGemEntries(counts?: Record<string, number>) {
  return Object.entries(counts ?? {})
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}

function stepClearsList(step: V7StageStep): EliteClearEntry[] {
  return (step.clearKeys ?? [])
    .map(k => eliteClearsByKey.get(k))
    .filter((e): e is EliteClearEntry => Boolean(e));
}

function filteredWaveClears(stageId: string, step: V7StageStep): EliteClearEntry[] {
  const list = stepClearsList(step);
  const f = getStepFilter(stageId, step.stepNo);
  return list.filter(e => {
    if (f.mode !== 'all' && e.mode !== f.mode) return false;
    if (f.odds !== 'all' && retryBand(e.winRate) !== f.odds) return false;
    return true;
  });
}

function shortClearTitle(entry: EliteClearEntry) {
  const tierRoman = ['I', 'II', 'III', 'IV', 'V'][entry.tier - 1] ?? String(entry.tier);
  if (entry.mode === 'league' && entry.region) {
    const meta = leagueMetaByRegion.get(entry.region);
    const rName = meta ? (isEn.value ? `${meta.regionEn} League` : `${meta.regionZh}联盟`) : regionName(entry.region);
    return `${rName} ${tierRoman}`;
  }
  return entry.foeId != null ? `${monDisplayName(entry.foeId)} ${tierRoman}` : entry.nameZh;
}

function unlockBattleEntry(step: V7StageStep): EliteClearEntry | null {
  return step.clearKey ? (eliteClearsByKey.get(step.clearKey) ?? null) : null;
}

function stepTrainingNodes(step: V7StageStep): TrackNode[] {
  return (step.nodeUids ?? [])
    .map(uid => nodesByUid.get(uid))
    .filter((n): n is TrackNode => Boolean(n));
}

function trackIcon(track: TrackNode['track']) {
  const icons: Record<TrackNode['track'], string> = {
    gem: '💎', rainbow: '🌈', spicy: '🌶️', dry: '🍇', exp: '🍬'
  };
  return icons[track];
}

function trackShortName(track: TrackNode['track']) {
  const names: Record<TrackNode['track'], [string, string]> = {
    gem: ['升阶', 'Rank'], rainbow: ['开味', 'Open'], spicy: ['辣味', 'Spicy'], dry: ['涩味', 'Dry'], exp: ['练满', 'Lv.100']
  };
  return names[track][Number(isEn.value)];
}

function waveTrackCounts(step: V7StageStep) {
  const order: TrackNode['track'][] = ['exp', 'gem', 'rainbow', 'spicy', 'dry'];
  const map = new Map<TrackNode['track'], number>();
  for (const n of stepTrainingNodes(step)) {
    map.set(n.track, (map.get(n.track) ?? 0) + 1);
  }
  return order.filter(k => map.has(k)).map(k => ({ track: k, icon: trackIcon(k), label: trackShortName(k), count: map.get(k)! }));
}

function inlineMilestonesForNode(step: V7StageStep, uid: string) {
  return (step.inlineMilestones ?? []).filter(m => m.afterNodeUid === uid);
}

function stepBreakthrough(step: V7StageStep): UgBreakthrough | null {
  return step.btUid ? (ugBreakthroughByUid.get(step.btUid) ?? null) : null;
}

function v7StageOfNode(node: TrackNode): V7Stage | null {
  return v7Stages.find(st => node.col >= st.startCol && node.col <= st.endCol) ?? null;
}

function toggleFlowNode(node: TrackNode) {
  if (selectedStep.value?.uid === node.uid) {
    selectedStep.value = null;
  } else {
    selectedStep.value = node;
  }
}

const chapterDeltaBadges = computed(() => {
  const st = activeV7Stage.value;
  if (!st) return [];
  const list: { key: string; label: string; tone?: string }[] = [];
  const before = st.beforeKpi.ugDailyRealShards;
  const after = st.afterKpi.ugDailyRealShards;
  if (before != null && after != null) {
    list.push({
      key: 'ug',
      label: isEn.value ? `Real shards/day ${before} → ${after}` : `地下真碎片 ${before} → ${after} 枚/日`
    });
  }
  const r5Before = st.beforeKpi.blocSteadyR5Count;
  const r5After = st.afterKpi.blocSteadyR5Count;
  if (r5After > r5Before) {
    list.push({
      key: 'r5',
      tone: 'ok',
      label: isEn.value
        ? `Steady R5 ${r5Before}→${r5After}/${data.baseline.blocTotalCount}`
        : `方块稳 5 阶 ${r5Before}→${r5After}/${data.baseline.blocTotalCount}`
    });
  }
  if (st.summary.unlocks.length) {
    list.push({
      key: 'unlocks',
      tone: 'brand',
      label: isEn.value
        ? `Unlock ${st.summary.unlocks.map(id => monDisplayName(id)).join(' & ')}`
        : `解锁 ${st.summary.unlocks.map(id => monDisplayName(id)).join('、')}`
    });
  }
  if (st.summary.ugSlotBought) {
    list.push({
      key: 'slot',
      tone: 'warn',
      label: isEn.value ? 'UG Slot 4 (10→12 trips/d)' : '地下第 4 槽（10→12 趟/日）'
    });
  }
  if (st.summary.ugFloorsHit.length) {
    list.push({
      key: 'ugf',
      tone: 'ok',
      label: isEn.value
        ? `UG ${st.summary.ugFloorsHit.map(f => `${f}F`).join(' / ')}`
        : `地下 ${st.summary.ugFloorsHit.map(f => `${f}F`).join(' / ')}`
    });
  }
  if (st.summary.towerFloorsHit.length) {
    list.push({
      key: 'tower',
      tone: 'brand',
      label: isEn.value
        ? `Tower ${st.summary.towerFloorsHit.map(f => `${f}F`).join(' / ')}`
        : `对战塔 ${st.summary.towerFloorsHit.map(f => `${f}F`).join(' / ')}`
    });
  }
  list.push({
    key: 'elites',
    label: isEn.value
      ? `${st.summary.battleCount} clears (+${st.summary.gemsEarned} T3 gems)`
      : `首通 ${st.summary.battleCount} 场（+${st.summary.gemsEarned} 宝石）`
  });
  return list;
});

const towerDelta = computed(() => {
  const { kpi, baseKpi } = progressSnapshot.value;
  return kpi.towerAvgFloor != null && baseKpi.towerAvgFloor != null
    ? kpi.towerAvgFloor - baseKpi.towerAvgFloor
    : 0;
});

const ugDeltaPct = computed(() => {
  const { kpi, baseKpi } = progressSnapshot.value;
  if (!baseKpi.ugDailyShards || kpi.ugDailyShards <= baseKpi.ugDailyShards) return null;
  return (((kpi.ugDailyShards - baseKpi.ugDailyShards) / baseKpi.ugDailyShards) * 100).toFixed(1);
});

const stageBreakthroughs = computed(() => {
  if (!ugBreakthroughs.length) return [];
  const activeCol = activeProgressNode.value?.col ?? 0;
  if (activeStageKey.value === 'opening' && !selectedStep.value) return [];
  return ugBreakthroughs.filter(bt => bt.col <= activeCol);
});

const eliteStageRange = computed(() => {
  if (focusedEliteNodeUid.value) {
    return { mode: 'node' as const, uid: focusedEliteNodeUid.value, minCol: 0, maxCol };
  }
  if (selectedStep.value) {
    return { mode: 'node' as const, uid: selectedStep.value.uid, minCol: 0, maxCol: selectedStep.value.col };
  }
  if (activeStageKey.value === 'opening') {
    return { mode: 'opening' as const, uid: null, minCol: 0, maxCol: 0 };
  }
  if (activeStageKey.value === 'all') {
    return { mode: 'all' as const, uid: null, minCol: 0, maxCol };
  }
  const st = viewedStage.value;
  if (!st) return { mode: 'all' as const, uid: null, minCol: 0, maxCol };
  return {
    mode: 'stage' as const,
    uid: null,
    minCol: st.startCol === 1 ? 0 : st.startCol,
    maxCol: st.endCol
  };
});

const eliteStageFiltered = computed(() => {
  if (!eliteClears.length) return [];
  if (useChapterFlow) {
    if (focusedEliteNodeUid.value) {
      return eliteClears.filter(entry => entry.afterUid === focusedEliteNodeUid.value);
    }
    if (eliteLookupStage.value !== 'all') {
      const targetNo = Number(eliteLookupStage.value);
      return eliteClears.filter(entry => stageNumberByClearKey.get(entry.key) === targetNo);
    }
    return eliteClears;
  }
  const range = eliteStageRange.value;
  if (range.mode === 'node' && range.uid) {
    return eliteClears.filter(entry => entry.afterUid === range.uid);
  }
  if (range.mode === 'opening') {
    return eliteClears.filter(entry => entry.col === 0);
  }
  if (eliteDrawerScope.value === 'cumulative' || range.mode === 'all') {
    return eliteClears.filter(entry => entry.col <= range.maxCol);
  }
  return eliteClears.filter(entry => entry.col >= range.minCol && entry.col <= range.maxCol);
});

const eliteVisibleEntries = computed(() => {
  const mode = eliteDrawerMode.value;
  const odds = eliteOddsFilter.value;
  return eliteStageFiltered.value.filter(entry => {
    if (entry.mode !== mode) return false;
    if (odds !== 'all' && retryBand(entry.winRate) !== odds) return false;
    return true;
  });
});

const eliteStageSummary = computed(() => {
  const list = eliteStageFiltered.value;
  const zoneList = list.filter(e => e.mode === 'zone');
  const leagueList = list.filter(e => e.mode === 'league');
  const gemMap = new Map<string, number>();
  let totalGems = 0;
  for (const e of list) {
    if (e.gemType) {
      totalGems++;
      gemMap.set(e.gemType, (gemMap.get(e.gemType) ?? 0) + 1);
    }
  }
  const gemTypes = [...gemMap.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return {
    total: list.length,
    zoneCount: zoneList.length,
    leagueCount: leagueList.length,
    totalGems,
    gemTypes
  };
});

const groupedZoneClears = computed(() => {
  const byBoss = new Map<number, { foeId: number; entries: EliteClearEntry[]; firstEvent: number }>();
  for (const entry of eliteVisibleEntries.value) {
    if (entry.mode !== 'zone' || entry.foeId == null) continue;
    let group = byBoss.get(entry.foeId);
    if (!group) {
      group = { foeId: entry.foeId, entries: [], firstEvent: entry.eventIndex };
      byBoss.set(entry.foeId, group);
    }
    group.entries.push(entry);
  }
  return [...byBoss.values()]
    .map(g => ({ ...g, entries: g.entries.sort((a, b) => a.tier - b.tier) }))
    .sort((a, b) => a.firstEvent - b.firstEvent);
});

const groupedLeagueClears = computed(() => {
  const order = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova'];
  const byRegion = new Map<string, EliteClearEntry[]>();
  for (const entry of eliteVisibleEntries.value) {
    if (entry.mode !== 'league' || !entry.region) continue;
    const list = byRegion.get(entry.region) ?? [];
    list.push(entry);
    byRegion.set(entry.region, list);
  }
  return order
    .filter(r => byRegion.has(r))
    .map(region => ({
      region,
      meta: leagueMetaByRegion.get(region) ?? null,
      entries: (byRegion.get(region) ?? []).sort((a, b) => a.tier - b.tier)
    }));
});

function openEliteDrawerFromKpi() {
  focusedEliteNodeUid.value = null;
  if (useChapterFlow && activeV7Stage.value) {
    eliteLookupStage.value = String(activeV7Stage.value.number);
  } else {
    eliteLookupStage.value = 'all';
  }
  eliteDrawerOpen.value = true;
  if (eliteStageSummary.value.zoneCount === 0 && eliteStageSummary.value.leagueCount > 0) {
    eliteDrawerMode.value = 'league';
  }
  nextTick(() => {
    document.getElementById('elite-harvest-drawer')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
}

function openEliteBatchForNode(node: TrackNode) {
  focusedEliteNodeUid.value = node.uid;
  eliteOddsFilter.value = 'all';
  const entries = eliteClears.filter(e => e.afterUid === node.uid);
  const hasZone = entries.some(e => e.mode === 'zone');
  const hasLeague = entries.some(e => e.mode === 'league');
  if (!hasZone && hasLeague) eliteDrawerMode.value = 'league';
  else if (hasZone) eliteDrawerMode.value = 'zone';
  eliteDrawerOpen.value = true;
  nextTick(() => {
    document.getElementById('elite-harvest-drawer')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
}

async function jumpToV7Chapter(stageNo: number) {
  const st = v7Stages.find(s => s.number === stageNo);
  if (!st) return;
  await selectStage(st.id);
  focusSection('chapter-flow-section');
}

async function jumpToPrepNode(afterUid: string | null) {
  focusedEliteNodeUid.value = null;
  if (!afterUid) {
    await selectStage(useChapterFlow ? v7Stages[0].id : 'opening');
    document.getElementById(useChapterFlow ? 'chapter-flow-section' : 'resource-squads')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return;
  }
  const node = nodesByUid.get(afterUid);
  if (!node) return;
  if (useChapterFlow) {
    const st = v7StageOfNode(node);
    if (st) {
      await selectStage(st.id);
      selectedStep.value = node;
      await nextTick();
      const flowEl = document.getElementById(`flow-node-${node.uid}`);
      if (flowEl) {
        flowEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
    }
    fullTrackOverviewOpen.value = true;
    selectedStep.value = node;
    await nextTick();
    document.getElementById(`step-${node.uid}`)?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    return;
  }
  const targetStage = stages.find(st => node.col >= st.startCol && node.col <= st.endCol);
  if (targetStage && activeStageKey.value !== targetStage.key && activeStageKey.value !== 'all') {
    await selectStage(targetStage.key);
  }
  selectedStep.value = node;
  await nextTick();
  const el = document.getElementById(`step-${node.uid}`);
  el?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
}

function bpConversion(kpi: NodeKpi) {
  const parts: string[] = [];
  if (kpi.bpWeeklyCubes) {
    parts.push(isEn.value ? `${kpi.bpWeeklyCubes} mono blocks` : `${kpi.bpWeeklyCubes} 颗单色方块`);
  }
  if (kpi.bpWeeklyCandy) {
    parts.push(isEn.value ? `${kpi.bpWeeklyCandy} Mystery Candy` : `${kpi.bpWeeklyCandy} 颗神秘糖果`);
  }
  return parts.length ? (isEn.value ? `BP/week → ${parts.join(' · ')}` : `周 BP → ${parts.join(' · ')}`) : '';
}
const activeBpConversion = computed(() => bpConversion(progressSnapshot.value.kpi));

function towerEggLabel(eggs: number) {
  const floor = [0, 80, 150, 200][eggs];
  const reward = isEn.value ? `${eggs} Shiny ${eggs === 1 ? 'Egg' : 'Eggs'}/wk` : `${eggs} 闪蛋/周`;
  return floor ? `${floor}F → ${reward}` : reward;
}

const previewSelection = ref<Record<ResourceMode, string>>({
  ug: progressSnapshot.value.ugGroups[0].theme,
  candy: progressSnapshot.value.candy[0].type,
  bloc: String(progressSnapshot.value.bloc[0].bossId)
});

const resourceOptions = computed<ResourceOption[]>(() => {
  const { ugGroups, candy, bloc } = progressSnapshot.value;
  switch (baselineTab.value) {
    case 'ug':
      return ugGroups.map(cavern => {
        const avgCavernFloor = cavern.teams.length
          ? Math.round(cavern.teams.reduce((s: number, t: any) => s + (t.avgClearedFloors || 0), 0) / cavern.teams.length)
          : 0;
        return {
          key: cavern.theme,
          label: isEn.value ? cavern.themeEn : cavern.themeZh,
          types: cavernTypes[cavern.theme],
          summary: isEn.value
            ? `2 teams · avg ${avgCavernFloor}F · ${cavern.totalShards.toLocaleString()} eq./d`
            : `2 队均 ${avgCavernFloor} 层 · ${cavern.totalShards.toLocaleString()} 等效/天`,
          teams: cavern.teams.map((team: any) => ({
            ...team,
            detail: isEn.value
              ? `${team.startFloor && team.startFloor > 1 ? `${team.startFloor}→` : ''}${team.avgClearedFloors} F · ${team.currentShards} eq./d`
              : `${team.startFloor && team.startFloor > 1 ? `${team.startFloor}→` : ''}${team.avgClearedFloors} 层 · ${team.currentShards} 等效/天`
          })),
          updated: cavern.anyUpdated
        };
      });
    case 'candy':
      return candy.map((stage: any) => ({
        key: stage.type,
        label: typeName(stage.type),
        types: [stage.type],
        summary: isEn.value
          ? `${stage.avgFloors.toFixed(1)} F · ${formatXp(stage.currentXp)} XP`
          : `${stage.avgFloors.toFixed(1)} 层 · ${formatXp(stage.currentXp)} XP`,
        teams: [stage],
        updated: stage.updated
      }));
    case 'bloc':
      return bloc.map((boss: any) => ({
        key: String(boss.bossId),
        label: monDisplayName(boss.bossId, boss.nameZh),
        types: [],
        bossId: boss.bossId,
        summary: boss.status === 'steady'
          ? (isEn.value ? 'Steady Stage 5' : '稳拿第 5 段') +
            (boss.reachedR5Milestone != null ? ` (#${boss.reachedR5Milestone})` : '')
          : (isEn.value
            ? `Stage 5 · weekday ${boss.weekdayR5Pct}% / weekend ${boss.weekendR5Pct}%`
            : `第 5 段 · 工作日 ${boss.weekdayR5Pct}% / 周末 ${boss.weekendR5Pct}%`),
        loot: isEn.value
          ? `Cubes ${boss.currentCubes}/d · Rainbow ${boss.avgRainbowPerDay}/d`
          : `单色 ${boss.currentCubes}/天 · 彩虹 ${boss.avgRainbowPerDay}/天`,
        bossStatus: boss.status,
        teams: [boss],
        updated: boss.updated
      }));
  }
});

const activeResource = computed(() =>
  resourceOptions.value.find(option => option.key === previewSelection.value[baselineTab.value])!
);

function showResourceTab(mode: ResourceMode) {
  resourcePicker.close();
  baselineTab.value = mode;
  previewExpanded.value = true;
}

function togglePreview() {
  resourcePicker.close();
  previewExpanded.value = !previewExpanded.value;
}

function onResourceTabKeydown(event: KeyboardEvent, index: number) {
  const count = resourceTabs.length;
  let nextIndex: number;
  switch (event.key) {
    case 'ArrowRight': nextIndex = (index + 1) % count; break;
    case 'ArrowLeft': nextIndex = (index + count - 1) % count; break;
    case 'Home': nextIndex = 0; break;
    case 'End': nextIndex = count - 1; break;
    default: return;
  }
  event.preventDefault();
  const { key } = resourceTabs[nextIndex];
  showResourceTab(key);
  document.getElementById(`resource-tab-${key}`)?.focus();
}

// Full 5-track causal layout (v7 always uses strictly causal global cols without local inversion)
const trackLayout = computed(() => {
  const stage = viewedStage.value;
  const isFull = useChapterFlow || activeStageKey.value === 'all';
  const minCol = stage && !useChapterFlow ? stage.startCol : 1;
  const maxLocalCol = stage && !useChapterFlow ? stage.endCol : maxCol;

  const filterTrack = (key: 'gem' | 'rainbow' | 'spicy' | 'dry') =>
    (data.grid.tracks[key] as TrackNode[]).filter(n => n.col >= minCol && n.col <= maxLocalCol);

  const gemNodes = filterTrack('gem');
  const rainbowNodes = filterTrack('rainbow');
  const spicyNodes = filterTrack('spicy');
  const dryNodes = filterTrack('dry');
  const localExpNodes = expNodes.filter(node => node.col >= minCol && node.col <= maxLocalCol);

  const localCols = new Map<string, number>();

  if (isFull) {
    const used = [...new Set(allTrackNodes.map(n => n.col))].sort((a, b) => a - b);
    const remap = new Map(used.map((c, idx) => [c, idx + 1]));
    for (const n of allTrackNodes) localCols.set(n.uid, remap.get(n.col)!);
  } else {
    gemNodes.forEach((n, idx) => localCols.set(n.uid, idx + 1));
    const localRainbowCol = new Map<number, number>();
    rainbowNodes.forEach((n, idx) => {
      const c = idx + 1;
      localCols.set(n.uid, c);
      localRainbowCol.set(n.id, c);
    });
    const packMono = (nodes: TrackNode[]) => {
      let prev = 0;
      for (const n of nodes) {
        const rb = localRainbowCol.get(n.id);
        const c = Math.max(prev + 1, rb != null ? rb + 1 : 1);
        localCols.set(n.uid, c);
        prev = c;
      }
    };
    packMono(spicyNodes);
    packMono(dryNodes);
    let expCol = 0;
    for (const node of localExpNodes) {
      const gemCol = node.afterGemUid ? localCols.get(node.afterGemUid) : undefined;
      expCol = Math.max(expCol, gemCol ?? 0) + 1;
      localCols.set(node.uid, expCol);
    }
  }

  const allConfigs: { key: TrackNode['track']; icon: string; title: string; sub: string; nodes: TrackNode[] }[] = [
    {
      key: 'gem' as const,
      icon: '💎',
      title: isEn.value ? 'Gem Rank Track' : '进阶宝石线',
      sub: isEn.value ? `${gemNodes.length} steps` : `${gemNodes.length} 节点`,
      nodes: gemNodes
    },
    {
      key: 'rainbow' as const,
      icon: '🌈',
      title: isEn.value ? 'Rainbow Open' : '彩虹方块线',
      sub: isEn.value ? `Open +10% (${rainbowNodes.length})` : `开口味 (${rainbowNodes.length})`,
      nodes: rainbowNodes
    },
    {
      key: 'spicy' as const,
      icon: '🌶️',
      title: isEn.value ? 'Spicy Cubes (Atk)' : '单色·辣方块',
      sub: isEn.value ? `Atk feed (${spicyNodes.length})` : `物攻升味 (${spicyNodes.length})`,
      nodes: spicyNodes
    },
    {
      key: 'dry' as const,
      icon: '🍇',
      title: isEn.value ? 'Dry Cubes (SpA)' : '单色·涩方块',
      sub: isEn.value ? `SpA feed (${dryNodes.length})` : `特攻升味 (${dryNodes.length})`,
      nodes: dryNodes
    }
  ];
  if (expNodes.length) {
    allConfigs.push({
      key: 'exp',
      icon: '🍬',
      title: isEn.value ? (useChapterFlow ? 'Lv. 1→100 Prep Track' : 'EXP & Re-level Track') : (useChapterFlow ? 'Lv.1→100 拉新线' : '经验练级线'),
      sub: isEn.value
        ? (useChapterFlow ? `New Lv. 100 units (${localExpNodes.length})` : 'Rank Re-level · Tower Roster' + (isV5 ? ' · Elite Prep' : ''))
        : (useChapterFlow ? `新增满级（${localExpNodes.length}）` : '升阶重练 · 对战塔扩充' + (isV5 ? ' · 精英备战' : '')),
      nodes: localExpNodes
    });
  }

  const tracks = allConfigs.filter(track => track.nodes.length > 0 || (!useChapterFlow && (isFull || track.key === 'exp')));
  const colCount = Math.max(1, ...[...localCols.values()]);

  return {
    tracks: tracks.map(track => ({
      ...track,
      railEnd: isFull || !track.nodes.length ? colCount : localCols.get(track.nodes.at(-1)!.uid)!
    })),
    localCols, colCount, stage
  };
});

const highlightedMonSummary = computed(() => {
  const mid = selectedStep.value?.id;
  if (!mid) return null;
  const hits = allTrackNodes.filter(x => x.id === mid);
  if (!hits.length) return null;
  const gemNodes = hits.filter(x => x.track === 'gem');
  const openNode = hits.find(x => x.track === 'rainbow');
  const cubeNodes = hits.filter(x => x.track === 'spicy' || x.track === 'dry');
  return {
    id: mid,
    name: monDisplayName(mid, hits[0].nameZh),
    gemText: gemNodes.length ? gemNodes.map(g => `${g.fromLabel}→${g.toLabel}`).join(' , ') : isEn.value ? 'Stay R0' : '保持 R0',
    openText: openNode ? (isEn.value ? 'Opened (+10%)' : '已开初始口味') : isEn.value ? 'Unopened' : '暂未开口味',
    cubeText: cubeNodes.length ? `${tasteLabel(cubeNodes[0].fromLabel)}→${tasteLabel(cubeNodes[cubeNodes.length - 1].toLabel)}` : '—'
  };
});

const selectedGates = computed(() => {
  const node = selectedStep.value;
  if (!node) return [];
  const targets = [...node.clears, ...node.eliteUses];
  if (node.expKind === 'elite_level' && node.forGate != null) targets.unshift(node.forGate);
  return [...new Set(targets)];
});

const deltaSign = (value: number) => value < 0 ? '−' : value > 0 ? '+' : '';
const signedFixed = (value: number, digits: number) => `${deltaSign(value)}${Math.abs(value).toFixed(digits)}`;

const selectedImpacts = computed<{ key: string; label: string; title?: string; tone?: string }[]>(() => {
  const node = selectedStep.value;
  const details = node?.impactDetails;
  if (!details || node?.track === 'exp') return [];
  const english = isEn.value;
  return [
    ...details.bloc.map(impact => {
      const name = monDisplayName(impact.bossId, impact.nameZh);
      const rate = `${impact.beforePct.toFixed(1)}%→${impact.afterPct.toFixed(1)}%`;
      const parts = [`${name} ${rate}`];
      if (impact.reachedR5) parts.push(english ? 'R5' : '稳5阶');
      if (impact.deltaRbWeekly) {
        parts.push(`${signedFixed(impact.deltaRbWeekly, 2)} ${english ? 'rainbow/wk' : '彩虹/周'}`);
      }
      if (impact.deltaCubesWeekly) {
        parts.push(`${signedFixed(impact.deltaCubesWeekly, 2)} ${english ? 'cubes/wk' : '方块/周'}`);
      }
      return {
        key: `bloc/${impact.bossId}`,
        label: parts.join(' · '),
        title: english ? 'Weekday R5 rate' : '工作日 5 阶达标率'
      };
    }),
    ...details.ug.map(impact => ({
      key: `ug/${impact.theme}`,
      label: `${cavernShortName(impact.theme)} ${signedFixed(impact.deltaShardsDaily, 1)} ${english ? 'eq./d' : '等效/日'}`
        + ` · ${impact.beforeFloor.toFixed(1)}→${impact.afterFloor.toFixed(1)}F`
    })),
    ...details.candy.map(impact => ({
      key: `candy/${impact.type}`,
      label: `${candyImpactLabel(impact.type)} ${deltaSign(impact.deltaXpDaily)}${formatXp(Math.abs(impact.deltaXpDaily))} ${english ? 'XP/d' : 'XP/日'}`,
      tone: impact.deltaXpDaily > 0 ? 'gain' : impact.deltaXpDaily < 0 ? 'dip' : ''
    }))
  ];
});

function clearStep() {
  selectedStep.value = null;
  hoveredMonId.value = null;
}

async function selectStage(key: string) {
  activeStageKey.value = key;
  focusedEliteNodeUid.value = null;
  if (useChapterFlow) {
    chapterSnapMode.value = 'after';
    expandedStepKeys.value = new Set();
    if (key === 'opening') previewExpanded.value = true;
    else previewExpanded.value = false;
    if (key === 'all') fullTrackOverviewOpen.value = true;
  }
  clearStep();
  isDragging.value = false;
  dragMoved = false;
  await nextTick();
  if (scrollEl.value) scrollEl.value.scrollLeft = 0;
  updateScrollHints();
}

function useRoutePicker(count: () => number, selectedIndex: () => number, select: (index: number) => void) {
  const open = ref(false);
  const highlighted = ref(0);
  const controls = ref<HTMLElement | null>(null);
  const trigger = ref<HTMLButtonElement | null>(null);
  const menu = ref<HTMLUListElement | null>(null);

  async function highlight(index: number) {
    highlighted.value = Math.min(Math.max(index, 0), count() - 1);
    await nextTick();
    if (open.value) menu.value?.children[highlighted.value]?.scrollIntoView({ block: 'nearest' });
  }

  function show() {
    open.value = true;
    highlight(selectedIndex());
  }

  function close() {
    open.value = false;
  }

  function toggle() {
    if (open.value) close();
    else show();
  }

  function choose(index: number) {
    close();
    select(index);
    trigger.value?.focus({ preventScroll: true });
  }

  function onKeydown(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (open.value) {
          highlight(highlighted.value + (event.key === 'ArrowDown' ? 1 : -1));
        } else {
          show();
        }
        break;
      case 'Home':
      case 'End':
        if (!open.value) return;
        event.preventDefault();
        highlight(event.key === 'Home' ? 0 : count() - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (event.repeat) return;
        if (open.value) choose(highlighted.value);
        else show();
        break;
      case 'Escape':
        if (!open.value) return;
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
    }
  }

  function closeOnOutside(event: PointerEvent) {
    if (open.value && !controls.value?.contains(event.target as Node)) close();
  }

  return { open, highlighted, controls, trigger, menu, close, toggle, choose, onKeydown, closeOnOutside };
}

const stagePicker = useRoutePicker(
  () => stageChoices.value.length,
  () => stageChoices.value.indexOf(activeStageChoice.value),
  index => selectStage(stageChoices.value[index].key)
);
const { open: stageMenuOpen, highlighted: highlightedStageIndex, controls: stageControls, trigger: stageTrigger, menu: stageMenu } = stagePicker;

const resourcePicker = useRoutePicker(
  () => resourceOptions.value.length,
  () => resourceOptions.value.indexOf(activeResource.value),
  index => { previewSelection.value[baselineTab.value] = resourceOptions.value[index].key; }
);
const { open: resourceMenuOpen, highlighted: highlightedResourceIndex, controls: resourceControls, trigger: resourceTrigger, menu: resourceMenu } = resourcePicker;

function closePickersOnOutside(event: PointerEvent) {
  stagePicker.closeOnOutside(event);
  resourcePicker.closeOnOutside(event);
}

function selectStep(node: TrackNode) {
  selectedStep.value = node;
}

function scrollToYields() {
  focusSection('resource-squads');
}

async function focusStageClear(form: number) {
  if (useChapterFlow) {
    const st = v7Stages.find(s => s.summary.unlocks.includes(form));
    if (st) {
      if (activeStageKey.value !== st.id) await selectStage(st.id);
      await nextTick();
      const target = document.getElementById(`flow-unlock-${form}`);
      if (target) {
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
    }
  }
  const stage = stages.find(stage => stage.unlockIds.includes(form));
  if (!stage) return;
  if (activeStageKey.value !== stage.key) await selectStage(stage.key);
  const target = document.getElementById(`growth-clear-${form}`);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function scrollStep(dir: -1 | 1) {
  scrollEl.value?.scrollBy({ left: dir * 560, behavior: 'smooth' });
}

const canScrollLeft = ref(false);
const canScrollRight = ref(false);
const isDragging = ref(false);
let dragStartX = 0;
let dragStartScrollLeft = 0;
let dragMoved = false;

function updateScrollHints() {
  const el = scrollEl.value;
  if (!el) return;
  canScrollLeft.value = el.scrollLeft > 0;
  canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
}

function onTrackPointerDown(e: MouseEvent) {
  const el = scrollEl.value;
  if (!el || e.button !== 0 || (e.target as HTMLElement).closest('.gr-ms-button, .gr-sprite')) return;
  isDragging.value = true;
  dragMoved = false;
  dragStartX = e.clientX;
  dragStartScrollLeft = el.scrollLeft;
}

function onTrackPointerMove(e: MouseEvent) {
  if (!isDragging.value || !scrollEl.value) return;
  const dx = e.clientX - dragStartX;
  if (Math.abs(dx) > 5) dragMoved = true;
  if (dragMoved) scrollEl.value.scrollLeft = dragStartScrollLeft - dx;
}

function onTrackPointerUp() {
  isDragging.value = false;
}

function onNodeClick(node: TrackNode) {
  if (dragMoved) {
    dragMoved = false;
    return;
  }
  selectStep(node);
}

onMounted(() => {
  try {
    const saved = window.localStorage.getItem(PREREQ_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        markedPrereqIds.value = new Set(parsed.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)));
      }
    }
  } catch {
    marksSaved.value = false;
  }
  updateScrollHints();
  document.addEventListener('pointerdown', closePickersOnOutside);
  window.addEventListener('resize', updateScrollHints);
  window.addEventListener('mouseup', onTrackPointerUp);
});

onUnmounted(() => {
  document.removeEventListener('pointerdown', closePickersOnOutside);
  window.removeEventListener('resize', updateScrollHints);
  window.removeEventListener('mouseup', onTrackPointerUp);
});
</script>

<template>
  <div class="gr-wrap">
    <div class="gr-version-note" :class="{ 'is-mismatch': routeVersionMismatch }">
      <strong>{{ isEn ? `Game ${routeGameVersion}` : `适用游戏 ${routeGameVersion}` }}</strong>
      <span v-if="routeVersionMismatch">
        {{ isEn
          ? `The site covers ${siteGameVersion}. This route predates Mega Evolution and other changes in v0.6.0. Check current teams before spending.`
          : `本站游戏版本 ${siteGameVersion}。本路线未适配 v0.6.0 起的超级进化等改动，投入前请核对当前配队。` }}
      </span>
    </div>

    <div class="gr-prep">
    <details class="gr-opening-notes">
      <summary>{{ isEn ? 'Starting inventory and rules' : '开局库存与规则' }}</summary>
      <div class="gr-eligibility">
      <div v-if="isV7 && opening">
        <strong>{{ isEn ? 'Requirements' : '适用条件' }}</strong> ·
        {{ isEn
          ? `Lv. 100 · Bare R0 · Non-Shiny · No Taste · ${opening.boxCount} Pokémon (${opening.regularCount} regular + ${opening.legendCount} legendary/mythical, 0 locked forms) · ${opening.ugSlots} UG slots (${opening.dailyTripCap} trips/day) · 0 Real Shards`
          : `Lv.100 · 全 R0 · 非异色 · 无口味 · ${opening.boxCount} 宠（${opening.regularCount} 常规 + ${opening.legendCount} 传说/幻兽，0 锁定形态） · ${opening.ugSlots} 地下槽（每日 ${opening.dailyTripCap} 趟） · 真碎片 0` }}
        <button
          type="button"
          class="gr-opening-toggle"
          aria-controls="growth-opening-carryover"
          :aria-expanded="openingCarryoverExpanded"
          @click="openingCarryoverExpanded = !openingCarryoverExpanded"
        >
          {{ isEn ? 'Opening Carryover' : '查看开局结余' }}
          <span aria-hidden="true">{{ openingCarryoverExpanded ? '▴' : '▾' }}</span>
        </button>
      </div>
      <div v-else>
        <strong>{{ isEn ? 'Requirements' : '适用条件' }}</strong> ·
        {{ isEn
          ? 'Lv. 100 · Non-Shiny · No Taste · Standard Legendaries +'
          : '以 Lv.100、非异色、无口味队伍开局，已持有常规传说与' }}
        <template v-for="(form, index) in openingForms" :key="form">
          {{ index ? (isEn ? ', ' : '、') : '' }}{{ monDisplayName(form) }}
        </template>
        <button
          v-if="openingGate"
          type="button"
          class="gr-opening-toggle"
          aria-controls="growth-opening-clear"
          :aria-expanded="openingClearExpanded"
          @click="openingClearExpanded = !openingClearExpanded"
        >
          {{ eliteLabel(openingGate.tier) }} {{ isEn ? 'Bare R0 Clear' : '裸 R0 过关队' }}
          <span aria-hidden="true">{{ openingClearExpanded ? '▴' : '▾' }}</span>
        </button>
      </div>
      <span v-if="routeGeneratedDate" class="pc-meta">{{ isEn ? 'Route data from' : '路线生成于' }} {{ routeGeneratedDate }}</span>
      <nav class="gr-related-links" :aria-label="isEn ? 'Related guides' : '相关指南'">
        <a :href="withBase(localePath('/guide/core-growth'))">{{ isEn ? 'Core Training' : '核心养成' }}</a>
        <span aria-hidden="true">·</span>
        <a :href="withBase(localePath('/guide/shiny-priority'))">{{ isEn ? 'Shiny Picks' : '异色推荐' }}</a>
        <span aria-hidden="true">·</span>
        <a :href="withBase(localePath('/guide/legendary-challenges'))">{{ isEn ? 'Elite Challenges' : '精英挑战' }}</a>
        <span aria-hidden="true">·</span>
        <a :href="withBase(localePath('/guide/legendary-route'))">{{ isEn ? 'Zero-to-All Legendaries' : '从零神兽' }}</a>
        <template v-if="isV7">
          <span aria-hidden="true">·</span>
          <a :href="withBase(localePath('/guide/world-boss'))">{{ isEn ? 'World Boss' : '世界首领' }}</a>
        </template>
      </nav>
      <section
        v-if="isV7 && opening"
        v-show="openingCarryoverExpanded"
        id="growth-opening-carryover"
        class="gr-carryover-panel"
        aria-labelledby="growth-carryover-title"
      >
        <h3 id="growth-carryover-title" class="gr-carryover-title">
          {{ isEn ? 'Opening Carryover Inventory (from Zero-to-All Legendaries)' : '开局结余库存（承接自“从零神兽”）' }}
        </h3>
        <div class="gr-carryover-pills">
          <span class="gr-trace-chip">{{ isEn ? `Net Bankable XP: ${opening.expBankM}M` : `净可用经验：${opening.expBankM}M` }}</span>
          <span class="gr-trace-chip">{{ isEn ? `Rare Candy: ${opening.rareCandyBank}` : `神奇糖果：${opening.rareCandyBank}` }}</span>
          <span class="gr-trace-chip">{{ isEn ? `BP: ${opening.bpBank}` : `对战点：${opening.bpBank} BP` }}</span>
          <span class="gr-trace-chip">{{ isEn ? `Rainbow: ${opening.candyBank}` : `彩虹方块：${opening.candyBank}` }}</span>
          <span class="gr-trace-chip">{{ isEn ? `Spicy / Dry: ${opening.spicyBank} / ${opening.dryBank}` : `辣 / 涩方块：${opening.spicyBank} / ${opening.dryBank}` }}</span>
          <span class="gr-trace-chip">{{ isEn ? `Geodes (T1–T4): ${opening.rawGeodes.join(' / ')}` : `待开晶洞（1–4 阶）：${opening.rawGeodes.join(' / ')}` }}</span>
          <span class="gr-trace-chip">{{ isEn ? `4th UG Slot Cost: ${opening.ugSlot4Cost} Real Shards` : `地下第 4 槽售价：${opening.ugSlot4Cost} 真碎片` }}</span>
        </div>
        <div v-if="opening.itemizedExpCandies" class="gr-carryover-audit">
          <span>
            {{ isEn
              ? `Candy Factory (${opening.itemizedExpCandies.candyFactory.runs} runs): ${opening.itemizedExpCandies.candyFactory.xl} XL + ${opening.itemizedExpCandies.candyFactory.big} Big → ${opening.itemizedExpCandies.candyFactory.kantoEqXpM}M Kanto-eq XP`
              : `糖果工厂（${opening.itemizedExpCandies.candyFactory.runs} 轮）：${opening.itemizedExpCandies.candyFactory.xl} XL + ${opening.itemizedExpCandies.candyFactory.big} Big → ${opening.itemizedExpCandies.candyFactory.kantoEqXpM}M 关都等值经验` }}
          </span>
          <span>
            {{ isEn
              ? `Underground (${opening.itemizedExpCandies.underground.trips} trips): ${opening.itemizedExpCandies.underground.s} S + ${opening.itemizedExpCandies.underground.m} M + ${opening.itemizedExpCandies.underground.xl} XL + ${opening.itemizedExpCandies.underground.big} Big → ${opening.itemizedExpCandies.underground.kantoEqXpM}M Kanto-eq XP (minus 31.6M for 4 starters)`
              : `地下通道（${opening.itemizedExpCandies.underground.trips} 趟）：${opening.itemizedExpCandies.underground.s} S + ${opening.itemizedExpCandies.underground.m} M + ${opening.itemizedExpCandies.underground.xl} XL + ${opening.itemizedExpCandies.underground.big} Big → ${opening.itemizedExpCandies.underground.kantoEqXpM}M 关都等值经验（扣 4 起手常规 31.6M）` }}
          </span>
        </div>
      </section>
      <section
        v-if="openingGate"
        v-show="openingClearExpanded"
        id="growth-opening-clear"
        class="gr-clear-team gr-opening-clear"
        aria-labelledby="growth-opening-clear-title"
      >
        <div class="gr-clear-head">
          <h3 id="growth-opening-clear-title">{{ challengeLabel(openingGate.id) }}</h3>
          <span class="gr-win-rate">{{ winRateLabel(openingGate) }}</span>
        </div>
        <div class="gr-team-grid gr-team-grid-six">
          <button
            v-for="member in openingClearTeam"
            :key="member.id"
            type="button"
            class="gr-mon-card"
            @click="openQuickDex(member.id)"
          >
            <span class="gr-mon-sprite"><img :src="spriteUrl(member.id)" alt="" loading="lazy" /></span>
            <strong class="gr-mon-name">{{ monDisplayName(member.id) }}</strong>
            <span class="gr-mon-tags">
              <span v-for="tag in member.training" :key="tag" class="gr-mon-tag">{{ tag }}</span>
            </span>
          </button>
        </div>
      </section>
      </div>
    </details>

    <details v-if="prerequisites" class="gr-card gr-prerequisites">
      <summary>
        <strong>{{ isEn ? 'Lv. 100 starters' : '开局满级清单' }}</strong>
        <span class="gr-prereq-progress">
          {{ isEn ? `${markedTotalCount}/${prereqTotalCount} marked` : `已标记 ${markedTotalCount}/${prereqTotalCount}` }}
        </span>
        <span class="gr-prereq-toggle gr-prereq-expand">{{ isEn ? 'Expand ▾' : '展开 ▾' }}</span>
        <span class="gr-prereq-toggle gr-prereq-collapse">{{ isEn ? 'Collapse ▴' : '收起 ▴' }}</span>
      </summary>
      <p class="gr-checklist-intro">
        {{ isEn
          ? `Train ${prerequisites.regularCount} regular Pokémon to Lv. 100 (${markedRegularCount} marked). Catch ${prerequisites.legendCount + prerequisites.benchLegendCount} at Lv. 100: ${prerequisites.legendCount} starters and ${prerequisites.benchLegendCount} Battle Tower reserves.`
          : `先把 ${prerequisites.regularCount} 只常规宝可梦练到 Lv.100（已标记 ${markedRegularCount} 只）。另需捕获 ${prerequisites.legendCount + prerequisites.benchLegendCount} 只满级传说与形态，其中 ${prerequisites.legendCount} 只上阵，${prerequisites.benchLegendCount} 只作对战塔替补。` }}
      </p>
      <p class="gr-checklist-intro" :class="{ 'gr-storage-warning': !marksSaved }" role="status">
        {{ marksSaved
          ? (isEn ? 'Mark your own progress here. Marks stay in this browser and do not change the route.' : '按实际进度手动勾选。标记保存在本机，不改变路线。')
          : (isEn ? 'Local marks are unavailable. Keep a separate record before leaving.' : '无法读写本机标记，请在离开前另行记录。') }}
      </p>
      <div class="gr-prereq-toolbar">
        <div class="gr-prereq-actions">
          <button
            type="button"
            class="gr-prereq-action"
            :class="{ 'is-active': hideMarkedPrereq }"
            :aria-pressed="hideMarkedPrereq"
            @click="hideMarkedPrereq = !hideMarkedPrereq"
          >
            {{ isEn ? 'Hide marked' : '仅看未标记' }}
          </button>
          <button
            v-if="markedTotalCount > 0"
            type="button"
            class="gr-prereq-action"
            @click="clearPrereqMarks"
          >
            {{ isEn ? 'Clear Marks' : '清空标记' }}
          </button>
        </div>
      </div>
      <section v-for="group in prerequisiteGroups" :key="group.key" class="gr-prereq-group">
        <div class="gr-prereq-group-head">
          <h3>{{ group.title }}</h3>
          <span class="gr-prereq-group-stat">
            {{ isEn
              ? `${group.markedCount}/${group.members.length} Lv. 100`
              : `已标 ${group.markedCount}/${group.members.length}` }}
          </span>
        </div>
        <p
          v-if="hideMarkedPrereq && group.markedCount >= group.members.length"
          class="gr-prereq-all-done"
        >
          {{ isEn ? 'All Pokémon in this group are marked Lv. 100.' : '本组已全部标记为 Lv.100。' }}
        </p>
        <div v-else class="gr-team-grid gr-prereq-grid">
          <div
            v-for="member in (hideMarkedPrereq ? group.members.filter(m => !isPrereqMarked(m.id)) : group.members)"
            :key="member.id"
            class="gr-prereq-item"
            :class="{ 'is-marked': isPrereqMarked(member.id) }"
          >
            <button
              type="button"
              class="gr-mon-card gr-prereq-card"
              :aria-pressed="isPrereqMarked(member.id)"
              @click="togglePrereqMark(member.id)"
            >
              <span class="gr-prereq-check" aria-hidden="true">{{ isPrereqMarked(member.id) ? '✓' : '' }}</span>
              <span class="gr-mon-sprite"><img :src="spriteUrl(member.id)" alt="" loading="lazy" /></span>
              <strong class="gr-mon-name">{{ monDisplayName(member.id, member.nameZh) }}</strong>
              <span class="gr-prereq-modes">
                <span
                  v-for="mode in prereqModesOf(member, group.key)"
                  :key="mode"
                  class="gr-prereq-mode"
                  :class="`gr-purpose-${mode}`"
                >{{ prereqModeLabel(mode) }}</span>
              </span>
            </button>
            <button
              type="button"
              class="gr-prereq-dex"
              :title="isEn ? 'Pokédex' : '查看图鉴'"
              :aria-label="isEn ? `Pokédex: ${monDisplayName(member.id, member.nameZh)}` : `查看${monDisplayName(member.id, member.nameZh)}图鉴`"
              @click="openQuickDex(member.id)"
            >i</button>
          </div>
        </div>
      </section>
    </details>

    </div>

    <section class="gr-card gr-stage-picker" :class="{ 'is-v7-picker': useChapterFlow }">
      <div class="gr-stage-picker-row">
        <h2 id="growth-milestones" class="gr-title gr-stage-heading">
          {{ useChapterFlow ? (isEn ? 'Route Chapters' : '养成章节') : (isEn ? 'Milestones' : '养成节点') }}
        </h2>
        <div ref="stageControls" class="gr-stage-controls">
          <button
            ref="stageTrigger"
            type="button"
            role="combobox"
            class="gr-stage-trigger"
            aria-labelledby="growth-milestones growth-current-stage"
            aria-controls="growth-stage-menu"
            :aria-expanded="stageMenuOpen"
            :aria-activedescendant="stageMenuOpen ? `growth-stage-option-${highlightedStageIndex}` : undefined"
            @click="stagePicker.toggle"
            @keydown="stagePicker.onKeydown"
            @blur="stagePicker.close"
          >
            <span class="gr-stage-trigger-text">
              <span id="growth-current-stage" class="gr-stage-name" :title="activeStageChoice.detail || undefined">
                <strong>{{ activeStageChoice.label }}</strong>
                <span v-if="activeStageChoice.target">· {{ activeStageChoice.target }}</span>
              </span>
              <span v-if="activeStageChoice.towerFloors.length" class="gr-tower-badge">
                {{ towerLabel(activeStageChoice.towerFloors) }}
              </span>
            </span>
            <svg class="gr-stage-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <button
            v-if="!useChapterFlow && !progressSnapshot.isInitial"
            type="button"
            class="gr-clear-btn"
            @click="stagePicker.choose(0)"
          >
            ↺ {{ isEn ? 'Reset' : '恢复初始节点' }}
          </button>
          <ul
            v-show="stageMenuOpen"
            id="growth-stage-menu"
            ref="stageMenu"
            class="gr-stage-menu"
            role="listbox"
            aria-labelledby="growth-milestones"
          >
            <li
              v-for="(choice, index) in stageChoices"
              :id="`growth-stage-option-${index}`"
              :key="choice.key"
              class="gr-stage-option"
              role="option"
              :aria-selected="activeStageKey === choice.key"
              :class="{ 'is-highlighted': highlightedStageIndex === index }"
              @mousedown.prevent
              @click="stagePicker.choose(index)"
            >
              <span class="gr-stage-check" aria-hidden="true">{{ activeStageKey === choice.key ? '✓' : '' }}</span>
              <span class="gr-stage-name" :title="choice.detail || undefined">
                <strong>{{ choice.label }}</strong>
                <span v-if="choice.target">· {{ choice.target }}</span>
              </span>
              <span v-if="choice.towerFloors.length" class="gr-tower-badge">{{ towerLabel(choice.towerFloors) }}</span>
              <span v-if="choice.status" class="gr-stage-status">{{ choice.status }}</span>
            </li>
          </ul>
        </div>
      </div>
      <nav v-if="useChapterFlow" class="gr-trail" :aria-label="isEn ? 'Growth route' : '成长路线'">
        <button
          v-for="stop in chapterStops" :key="stop.id" type="button"
          :title="stop.label" :aria-label="stop.label"
          :aria-current="activeStageKey === stop.id ? 'step' : undefined"
          @click="activeStageKey !== stop.id && selectStage(stop.id)"
        >
          <img v-if="stop.portrait" :src="pokemonSpriteUrl(stop.portrait)" width="48" height="48" alt="" />
          <span>{{ stop.number }}</span>
        </button>
      </nav>
      <div v-if="activeV7Stage" class="gr-itinerary">
        <button type="button" class="gr-neighbor" @click="selectStage(prevV7Stage?.id ?? 'opening')">
          <strong>{{ prevV7Stage ? (isEn ? `Previous · ${prevV7Stage.number}` : `上一章 · 第 ${prevV7Stage.number} 章`) : (isEn ? 'Opening teams' : '查看开局阵容') }}</strong>
          <span v-if="prevV7Stage">{{ stageTitle(prevV7Stage) }}</span>
          <span v-if="prevV7Stage && activeV7Stage.beforeKpi.eliteZoneCleared != null && activeV7Stage.beforeKpi.eliteLeagueCleared != null" class="gr-entry-state">
            {{ isEn
              ? `At entry: ${activeV7Stage.beforeKpi.eliteZoneCleared} zone and ${activeV7Stage.beforeKpi.eliteLeagueCleared} league clears`
              : `本章起点：区域首通 ${activeV7Stage.beforeKpi.eliteZoneCleared} 场，联盟首通 ${activeV7Stage.beforeKpi.eliteLeagueCleared} 场` }}
          </span>
          <span v-if="!prevV7Stage && opening">{{ isEn ? `${opening.boxCount} regular Lv. 100, R0 · No flavors` : `${opening.boxCount} 只满级 · 普通色 R0 · 无口味` }}</span>
          <span v-else-if="!prevV7Stage">{{ stageChoices[0].label }}</span>
        </button>
        <div class="gr-current-action" aria-live="polite">
          <strong>{{ isEn ? `Chapter ${activeV7Stage.number} · First step` : `当前第 ${activeV7Stage.number} 章 · 第一步` }}</strong>
          <span>{{ chapterOpener || stageTitle(activeV7Stage) }}</span>
          <span v-if="chapterFirstFight" class="gr-entry-state" :class="{ 'gr-low-odds': chapterFirstFight.winRate < 5 }">
            {{ isEn ? 'Win rate' : '胜率' }} {{ chapterFirstFight.winRate }}% ({{ chapterFirstFight.wins }}/{{ chapterFirstFight.trials }})
            <template v-if="chapterFirstFight.winRate < 5"> · {{ isEn ? 'Allow for retries' : '预留重试时间' }}</template>
          </span>
          <div class="gr-actions">
            <button type="button" @click="showChapterSteps">
              {{ chapterFirstFight ? (isEn ? 'See first team' : '查看首战阵容') : (isEn ? 'View chapter steps' : '查看本章步骤') }}
            </button>
            <button type="button" class="gr-compare" @click="scrollToYields">{{ isEn ? 'Compare yields' : '对比收益' }}</button>
          </div>
        </div>
        <button type="button" class="gr-neighbor" @click="selectStage(nextV7Stage?.id ?? 'all')">
          <strong>{{ nextV7Stage ? (isEn ? `Next · ${nextV7Stage.number}` : `下一章 · 第 ${nextV7Stage.number} 章`) : (isEn ? 'End of route' : '路线终点') }}</strong>
          <span>{{ nextV7Stage ? stageTitle(nextV7Stage) : (isEn ? 'View the full route' : '查看全程总览') }}</span>
        </button>
      </div>
      <div v-if="useChapterFlow && chapterDeltaBadges.length" class="gr-chapter-delta-bar">
        <span
          v-for="badge in chapterDeltaBadges"
          :key="badge.key"
          class="gr-delta-chip"
          :class="badge.tone && `is-${badge.tone}`"
        >{{ badge.label }}</span>
      </div>
    </section>

    <section
      v-if="useChapterFlow && activeStageKey === 'opening'"
      id="chapter-flow-section"
      class="gr-card gr-baseline-cta"
    >
      <div class="gr-section-head">
        <h2 class="gr-title">{{ isEn ? 'Baseline Opening State' : '开局基线状态' }}</h2>
        <button type="button" class="gr-flow-primary-btn" @click="jumpToV7Chapter(v7Stages[0].number)">
          {{ isEn ? `Start Chapter 1: ${v7Stages[0].titleEn} →` : `进入章节 1：${v7Stages[0].titleZh} →` }}
        </button>
      </div>
      <p class="gr-baseline-summary">
        {{ isEn
          ? 'All 54 starting Pokémon are Lv. 100, Rank 0, Non-Shiny, No Taste, with 3 Underground slots (10 trips/day) and 0 Real Shards. No upgrades or elite clears have been run yet.'
          : '当前为开局基线：54 只宝可梦全 Lv.100、裸 R0、非异色、无口味，地下通道 3 槽（每日 10 趟）、真碎片 0，尚未执行任何养成或精英首通。' }}
      </p>
    </section>

    <section
      v-if="useChapterFlow && activeV7Stage"
      id="chapter-flow-section"
      tabindex="-1"
      class="gr-card gr-flow-card"
    >
      <div class="gr-section-head">
        <h2 class="gr-title">
          {{ isEn ? `Chapter ${activeV7Stage.number} · Steps` : `第 ${activeV7Stage.number} 章 · 执行顺序` }}
        </h2>
        <span class="gr-flow-count">
          {{ isEn
            ? `${activeV7Stage.steps.length} steps · ${activeV7Stage.summary.trainActions} upgrades · ${activeV7Stage.summary.battleCount} clears`
            : `共 ${activeV7Stage.steps.length} 步 · ${activeV7Stage.summary.trainActions} 项养成 · ${activeV7Stage.summary.battleCount} 场首通` }}
        </span>
      </div>

      <ol class="gr-flow-list">
        <li
          v-for="(step, sIdx) in activeV7Stage.steps"
          :key="stepUiKey(activeV7Stage.id, step.stepNo)"
          class="gr-flow-item"
          :class="`is-${step.type}`"
        >
          <div class="gr-flow-rail" aria-hidden="true">
            <span class="gr-flow-num">{{ step.stepNo }}</span>
            <span v-if="sIdx < activeV7Stage.steps.length - 1" class="gr-flow-line" />
          </div>

          <div
            v-if="step.type === 'battle_wave'"
            class="gr-step-box gr-step-battle"
            :class="{ 'is-pre': step.phase === 'pre' }"
          >
            <div class="gr-step-head">
              <span class="gr-step-kind is-battle">⚔️ {{ battlePhaseLabel(step.phase) }}</span>
              <strong class="gr-step-title">
                <template v-if="step.zoneCount && step.leagueCount">
                  {{ isEn
                    ? `${step.clearKeys?.length ?? 0} Elite Clears (${step.zoneCount} Zones · ${step.leagueCount} Leagues)`
                    : `${step.clearKeys?.length ?? 0} 场精英首通（${step.zoneCount} 神兽 · ${step.leagueCount} 联盟）` }}
                </template>
                <template v-else-if="step.leagueCount">
                  {{ isEn
                    ? `${step.leagueCount} Elite League ${step.leagueCount === 1 ? 'Clear' : 'Clears'}`
                    : `${step.leagueCount} 场区域精英联盟` }}
                </template>
                <template v-else>
                  {{ isEn
                    ? `${step.zoneCount ?? 0} Legend Zone ${(step.zoneCount ?? 0) === 1 ? 'Clear' : 'Clears'}`
                    : `${step.zoneCount ?? 0} 场神兽精英` }}
                </template>
              </strong>
              <span v-if="step.gemsEarned" class="gr-step-gem-total">
                +{{ step.gemsEarned }} {{ isEn ? (step.gemsEarned === 1 ? 'Gem' : 'Gems') : '传说宝石' }}
              </span>
              <span v-if="step.leagueCompleted25" class="gr-step-ms-badge">
                🏆 {{ isEn ? 'All 25/25 Elite Leagues' : '五大精英联盟 25/25 全通' }}
              </span>
              <button
                type="button"
                class="gr-step-expand-btn"
                :aria-expanded="isStepExpanded(activeV7Stage.id, step.stepNo)"
                @click="toggleStepExpanded(activeV7Stage.id, step.stepNo)"
              >
                {{ isStepExpanded(activeV7Stage.id, step.stepNo)
                  ? (isEn ? 'Hide Teams ▴' : '收起阵容 ▴')
                  : (isEn ? `Show Teams (${step.clearKeys?.length ?? 0}) ▾` : `展开阵容 (${step.clearKeys?.length ?? 0}) ▾`) }}
              </button>
            </div>

            <div v-if="waveGemEntries(step.gemTypeCounts).length" class="gr-step-gems">
              <span
                v-for="gt in waveGemEntries(step.gemTypeCounts)"
                :key="gt.type"
                class="pc-type-pill gr-gem-pill"
                :style="{ backgroundColor: typeMap[gt.type]?.color, color: getTypeTextColor(gt.type) }"
              >{{ typeName(gt.type) }} ×{{ gt.count }}</span>
            </div>

            <div
              v-if="(step.clearKeys?.length ?? 0) <= 5 && !isStepExpanded(activeV7Stage.id, step.stepNo)"
              class="gr-wave-preview-chips"
            >
              <button
                v-for="entry in stepClearsList(step)"
                :key="entry.key"
                type="button"
                class="gr-wave-chip"
                @click="toggleStepExpanded(activeV7Stage.id, step.stepNo)"
              >
                <img v-if="entry.foeId" :src="spriteUrl(entry.foeId)" alt="" loading="lazy" />
                <strong>{{ shortClearTitle(entry) }}</strong>
                <span class="gr-odds-dot" :class="`is-${retryBand(entry.winRate)}`">{{ entry.winRate }}% ({{ entry.wins }}/{{ entry.trials }})</span>
                <span
                  v-if="entry.gemType"
                  class="gr-wave-chip-gem"
                  :style="{ backgroundColor: typeMap[entry.gemType]?.color, color: getTypeTextColor(entry.gemType) }"
                >+1 {{ typeName(entry.gemType) }}</span>
                <span v-else-if="entry.frame" class="gr-wave-chip-frame">{{ isEn ? 'Frame→IV' : '相框→IV' }}</span>
              </button>
            </div>

            <div v-if="isStepExpanded(activeV7Stage.id, step.stepNo)" class="gr-wave-detail">
              <div v-if="(step.clearKeys?.length ?? 0) > 5" class="gr-wave-filter-bar">
                <div v-if="step.zoneCount && step.leagueCount" class="gr-odds-pills">
                  <button
                    v-for="m in (['all', 'zone', 'league'] as const)"
                    :key="m"
                    type="button"
                    class="gr-prereq-action"
                    :class="{ 'is-active': getStepFilter(activeV7Stage.id, step.stepNo).mode === m }"
                    :aria-pressed="getStepFilter(activeV7Stage.id, step.stepNo).mode === m"
                    @click="setStepFilter(activeV7Stage.id, step.stepNo, { mode: m })"
                  >
                    {{ m === 'all'
                      ? (isEn ? `All (${step.clearKeys?.length ?? 0})` : `全部 (${step.clearKeys?.length ?? 0})`)
                      : m === 'zone'
                        ? (isEn ? `Zones (${step.zoneCount})` : `神兽区 (${step.zoneCount})`)
                        : (isEn ? `Leagues (${step.leagueCount})` : `联盟 (${step.leagueCount})`) }}
                  </button>
                </div>
                <div class="gr-odds-pills">
                  <button
                    v-for="opt in (['all', 'high', 'mid', 'low'] as const)"
                    :key="opt"
                    type="button"
                    class="gr-prereq-action"
                    :class="{ 'is-active': getStepFilter(activeV7Stage.id, step.stepNo).odds === opt }"
                    :aria-pressed="getStepFilter(activeV7Stage.id, step.stepNo).odds === opt"
                    @click="setStepFilter(activeV7Stage.id, step.stepNo, { odds: opt })"
                  >
                    {{ opt === 'all'
                      ? (isEn ? 'All Odds' : '全部胜率')
                      : opt === 'high' ? '≥20%' : opt === 'mid' ? '5–<20%' : '<5%' }}
                  </button>
                </div>
              </div>

              <div v-if="!filteredWaveClears(activeV7Stage.id, step).length" class="gr-flow-count" role="status">
                {{ isEn ? 'No teams match. Try all battles and all win rates.' : '暂无匹配的阵容，请切回全部战斗和全部胜率。' }}
              </div>
              <div class="gr-wave-rows">
                <div v-for="entry in filteredWaveClears(activeV7Stage.id, step)" :key="entry.key" class="gr-elite-row">
                  <div class="gr-elite-row-top">
                    <button
                      v-if="entry.foeId"
                      type="button"
                      class="gr-boss-link gr-boss-link-sm"
                      @click="openQuickDex(entry.foeId)"
                    >
                      <img :src="spriteUrl(entry.foeId)" alt="" loading="lazy" />
                      <strong>{{ shortClearTitle(entry) }}</strong>
                    </button>
                    <strong v-else class="gr-elite-tier-badge">{{ shortClearTitle(entry) }}</strong>
                    <span
                      v-if="entry.gemType"
                      class="pc-type-pill gr-gem-pill"
                      :style="{ backgroundColor: typeMap[entry.gemType]?.color, color: getTypeTextColor(entry.gemType) }"
                    >
                      {{ entry.mode === 'league'
                        ? (isEn ? `Picked +1 ${typeName(entry.gemType)}` : `自选 +1 ${typeName(entry.gemType)}`)
                        : `+1 ${typeName(entry.gemType)}` }}
                    </span>
                    <span v-else-if="entry.frame" class="gr-elite-frame-pill">
                      {{ isEn ? 'Frame · Unlocks Elite IV' : '相框 · 解锁精英 IV' }}
                    </span>
                    <span v-if="entry.mode === 'league' && (entry.tier === 3 || entry.tier === 5)" class="gr-elite-frame-pill">
                      {{ isEn ? '+ Border' : '含边框' }}
                    </span>
                    <span v-if="windowLabel(entry.window)" class="gr-elite-win-pill">{{ windowLabel(entry.window) }}</span>
                    <span class="gr-odds-badge" :class="`is-${retryBand(entry.winRate)}`">
                      {{ entry.winRate }}% ({{ entry.wins }}/{{ entry.trials }}) · {{ retryBandLabel(retryBand(entry.winRate)) }}
                    </span>
                  </div>
                  <div class="gr-elite-row-mid">
                    <div class="gr-elite-squad">
                      <button
                        v-for="b in entry.builds"
                        :key="b.id"
                        type="button"
                        class="gr-mini-mon"
                        @click="openQuickDex(b.id)"
                      >
                        <img :src="spriteUrl(b.id)" alt="" loading="lazy" />
                        <span>{{ monDisplayName(b.id) }}</span>
                        <em>R{{ b.r }}<template v-if="b.t > 0">·{{ clearTastePcts[b.t] }}</template></em>
                      </button>
                    </div>
                    <a :href="eliteChallengeUrl(entry)" class="gr-elite-link">
                      {{ entry.mode === 'league' ? (isEn ? 'League ↗' : '查看联盟 ↗') : (isEn ? 'Challenge ↗' : '查看挑战 ↗') }}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div
            v-else-if="step.type === 'unlock_battle'"
            :id="step.formId ? `flow-unlock-${step.formId}` : undefined"
            class="gr-step-box gr-step-unlock"
          >
            <template v-if="unlockBattleEntry(step)">
              <div class="gr-step-head">
                <span class="gr-step-kind is-unlock">★ {{ isEn ? 'Unlock Battle' : '关键解锁战' }}</span>
                <strong class="gr-step-title">
                  {{ shortClearTitle(unlockBattleEntry(step)!) }} → {{ isEn ? `Unlock ${monDisplayName(step.formId!)}` : `解锁 ${monDisplayName(step.formId!)}` }}
                </strong>
                <span
                  v-if="unlockBattleEntry(step)!.gemType"
                  class="pc-type-pill gr-gem-pill"
                  :style="{ backgroundColor: typeMap[unlockBattleEntry(step)!.gemType!]?.color, color: getTypeTextColor(unlockBattleEntry(step)!.gemType!) }"
                >+1 {{ typeName(unlockBattleEntry(step)!.gemType!) }}</span>
                <span v-if="step.replacedCount" class="gr-step-ms-badge">
                  {{ isEn ? `Updates ${step.replacedCount} squads` : `替换 ${step.replacedCount} 队副本` }}
                </span>
                <span class="gr-odds-badge" :class="`is-${retryBand(unlockBattleEntry(step)!.winRate)}`">
                  {{ unlockBattleEntry(step)!.winRate }}% ({{ unlockBattleEntry(step)!.wins }}/{{ unlockBattleEntry(step)!.trials }}) · {{ retryBandLabel(retryBand(unlockBattleEntry(step)!.winRate)) }}
                </span>
                <a :href="eliteChallengeUrl(unlockBattleEntry(step)!)" class="gr-elite-link">
                  {{ isEn ? 'Challenge ↗' : '查看挑战 ↗' }}
                </a>
              </div>
              <div class="gr-team-grid gr-team-grid-six gr-unlock-grid">
                <button
                  v-for="b in unlockBattleEntry(step)!.builds"
                  :key="b.id"
                  type="button"
                  class="gr-mon-card"
                  @click="openQuickDex(b.id)"
                >
                  <span class="gr-mon-sprite"><img :src="spriteUrl(b.id)" alt="" loading="lazy" /></span>
                  <strong class="gr-mon-name">{{ monDisplayName(b.id) }}</strong>
                  <span class="gr-mon-tags">
                    <span class="gr-mon-tag">{{ b.r ? `R${b.r}` : (isEn ? 'Bare R0' : '裸 R0') }}</span>
                    <span v-if="b.t > 0" class="gr-mon-tag">{{ clearTastePcts[b.t] }}</span>
                  </span>
                </button>
              </div>
              <div v-if="step.inlineMilestones?.length" class="gr-inline-ms-strip">
                <span v-for="ms in step.inlineMilestones" :key="ms.bossId" class="gr-step-ms-badge">
                  ✓ {{ isEn
                    ? `Triggered: ${monDisplayName(ms.bossId, ms.nameZh)} Steady R5 (${ms.steadyR5Count}/${data.baseline.blocTotalCount})`
                    : `解锁即达标：方块首领 ${monDisplayName(ms.bossId, ms.nameZh)} 稳 5 阶（${ms.steadyR5Count}/${data.baseline.blocTotalCount}）` }}
                </span>
              </div>
            </template>
          </div>

          <div v-else-if="step.type === 'training_wave'" class="gr-step-box gr-step-training">
            <div class="gr-step-head">
              <span class="gr-step-kind is-train">🔧 {{ isEn ? 'Training' : '养成' }}</span>
              <strong class="gr-step-title">
                {{ isEn
                  ? `${stepTrainingNodes(step).length} ${stepTrainingNodes(step).length === 1 ? 'Upgrade' : 'Upgrades'}`
                  : `${stepTrainingNodes(step).length} 项养成` }}
              </strong>
              <span v-for="tc in waveTrackCounts(step)" :key="tc.track" class="gr-track-pill" :class="`track-${tc.track}`">
                {{ tc.icon }} {{ tc.label }} ×{{ tc.count }}
              </span>
            </div>

            <div class="gr-train-cards">
              <template v-for="(node, nIdx) in stepTrainingNodes(step)" :key="node.uid">
                <div
                  :id="`flow-node-${node.uid}`"
                  class="gr-flow-node"
                  :class="[
                    'track-' + node.track,
                    {
                      'is-match': activeHighlightId === node.id,
                      'is-dim': activeHighlightId !== null && activeHighlightId !== node.id,
                      'is-selected': selectedStep?.uid === node.uid
                    }
                  ]"
                  @mouseenter="hoveredMonId = node.id"
                  @mouseleave="hoveredMonId = null"
                  @click="toggleFlowNode(node)"
                >
                  <div class="gr-flow-node-top">
                    <span class="gr-flow-node-order">{{ nIdx + 1 }}</span>
                    <span class="gr-flow-node-icon">{{ trackIcon(node.track) }}</span>
                    <img
                      :src="spriteUrl(node.id)"
                      :alt="monDisplayName(node.id, node.nameZh)"
                      class="gr-flow-sprite"
                      loading="lazy"
                      @click.stop="openQuickDex(node.id)"
                    />
                  </div>
                  <strong class="gr-flow-node-name" :title="monDisplayName(node.id, node.nameZh)">
                    {{ monDisplayName(node.id, node.nameZh) }}
                  </strong>
                  <div class="gr-node-act">{{ formatActionShort(node) }}</div>
                  <span v-if="node.relevelCost" class="gr-relevel-pill">
                    {{ isEn
                      ? `Retrain Lv.5→100 (${node.relevelCost.expM}M · ${node.relevelCost.rareCandies} RC)`
                      : `重练 Lv.5→100（${node.relevelCost.expM}M · ${node.relevelCost.rareCandies} 糖）` }}
                  </span>
                  <span v-else-if="node.track === 'exp' && node.expCostM != null" class="gr-relevel-pill">
                    {{ isEn
                      ? `${node.expCostM}M XP${node.rareCandies ? ` · ${node.rareCandies} RC` : ''}`
                      : `${node.expCostM}M 经验${node.rareCandies ? ` · ${node.rareCandies} 糖` : ''}` }}
                  </span>
                  <div v-if="nodeBadges(node, inlineMilestoneBossSet(step, node.uid)).length" class="gr-purposes">
                    <span
                      v-for="badge in nodeBadges(node, inlineMilestoneBossSet(step, node.uid))"
                      :key="`${badge.kind}/${badge.label}`"
                      class="gr-purpose"
                      :class="`gr-purpose-${badge.kind}`"
                      :title="badge.label"
                    >{{ badge.label }}</span>
                  </div>
                  <span
                    v-for="ms in inlineMilestonesForNode(step, node.uid)"
                    :key="ms.bossId"
                    class="gr-step-ms-badge gr-node-inline-ms"
                  >
                    ✓ {{ monDisplayName(ms.bossId, ms.nameZh) }} {{ isEn ? 'R5' : '稳5阶' }}
                  </span>
                </div>
                <span v-if="nIdx < stepTrainingNodes(step).length - 1" class="gr-train-arrow" aria-hidden="true">→</span>
              </template>
            </div>

            <div v-if="step.inlineMilestones?.length" class="gr-inline-ms-strip">
              <span v-for="ms in step.inlineMilestones" :key="ms.bossId" class="gr-step-ms-badge">
                ✓ {{ isEn
                  ? `Block Boss ${monDisplayName(ms.bossId, ms.nameZh)} Steady R5 (${ms.steadyR5Count}/${data.baseline.blocTotalCount})`
                  : `方块首领 ${monDisplayName(ms.bossId, ms.nameZh)} 稳 5 阶（${ms.steadyR5Count}/${data.baseline.blocTotalCount}）` }}
              </span>
            </div>

            <div
              v-if="selectedStep && step.nodeUids?.includes(selectedStep.uid) && selectedImpacts.length"
              class="gr-flow-impact-box"
            >
              <div class="gr-flow-impact-head">
                <strong>{{ monDisplayName(selectedStep.id, selectedStep.nameZh) }} · {{ formatActionShort(selectedStep) }}</strong>
                <button type="button" class="gr-clear-btn" @click="clearStep">✕ {{ isEn ? 'Close' : '关闭' }}</button>
              </div>
              <ul class="gr-trace-impacts" role="list">
                <li
                  v-for="impact in selectedImpacts"
                  :key="impact.key"
                  class="gr-trace-chip"
                  :class="impact.tone && `gr-impact-${impact.tone}`"
                  :title="impact.title"
                >{{ impact.label }}</li>
              </ul>
            </div>
          </div>

          <div v-else-if="step.type === 'ug_action'" class="gr-step-box gr-step-ug">
            <template v-if="step.subType === 'ug_slot'">
              <div class="gr-step-head">
                <span class="gr-step-kind is-ug">⛏️ {{ isEn ? 'Underground Upgrade' : '地下专项操作' }}</span>
                <strong class="gr-step-title">
                  {{ isEn ? `Buy Underground Slot ${step.slot}` : `购入地下第 ${step.slot} 探索槽` }}
                </strong>
                <span class="gr-step-cost-pill">
                  -{{ step.realShardsSpent?.toLocaleString() }} {{ isEn ? 'Real Shards' : '真碎片' }}
                </span>
                <span class="gr-step-ms-badge">
                  {{ isEn
                    ? `${step.fromSlots}→${step.slot} slots · ${step.fromTrips}→${step.toTrips} trips/day`
                    : `${step.fromSlots}→${step.slot} 槽 · 每日 ${step.fromTrips}→${step.toTrips} 趟` }}
                </span>
              </div>
              <div v-if="ugSlotMilestone?.beforeDailyShards != null && ugSlotMilestone?.afterDailyShards != null" class="gr-ug-slot-detail">
                {{ isEn
                  ? `Daily Shard-Equiv: ${ugSlotMilestone.beforeDailyShards.toLocaleString()} → ${ugSlotMilestone.afterDailyShards.toLocaleString()} eq./d (Real shards: ${ugSlotMilestone.beforeRealShardsDaily} → ${ugSlotMilestone.afterRealShardsDaily}/d)`
                  : `地下日等效碎片：${ugSlotMilestone.beforeDailyShards.toLocaleString()} → ${ugSlotMilestone.afterDailyShards.toLocaleString()} 等效/日（真实碎片 ${ugSlotMilestone.beforeRealShardsDaily} → ${ugSlotMilestone.afterRealShardsDaily}/日）` }}
              </div>
            </template>
            <template v-else-if="step.subType === 'ug_breakthrough'">
              <div class="gr-step-head">
                <span class="gr-step-kind is-ug">⛏️ {{ isEn ? 'Depth Breakthrough' : '地下单趟冲层' }}</span>
                <strong class="gr-step-title">
                  {{ step.theme ? cavernShortName(step.theme) : '' }} {{ step.start }}→{{ step.target }}F
                </strong>
                <span v-if="stepBreakthrough(step)" class="gr-trace-chip">
                  {{ isEn ? `Est. ${stepBreakthrough(step)!.probHitTarget}%` : `预估 ${stepBreakthrough(step)!.probHitTarget}%` }}
                </span>
                <span class="gr-bt-outcome" :class="step.succeeded ? 'is-ok' : 'is-miss'">
                  {{ step.reachedFloor != null
                    ? (step.achievedFloor
                      ? (isEn ? `Reached ${step.reachedFloor}F · Cleared ${step.achievedFloor}F` : `实达 ${step.reachedFloor}F · 突破 ${step.achievedFloor}F`)
                      : (isEn ? `Reached ${step.reachedFloor}F · Raises start floor` : `实达 ${step.reachedFloor}F · 积累起始层`))
                    : (isEn ? 'Pending' : '待结算') }}
                </span>
              </div>
              <div v-if="stepBreakthrough(step)?.ids.length" class="gr-bt-borrow-row">
                <span class="gr-kpi-sub">{{ isEn ? '1-Trip Borrow Team:' : '单趟借调 3 宠：' }}</span>
                <div class="gr-elite-squad">
                  <button
                    v-for="id in stepBreakthrough(step)!.ids"
                    :key="id"
                    type="button"
                    class="gr-mini-mon"
                    @click="openQuickDex(id)"
                  >
                    <img :src="spriteUrl(id)" alt="" loading="lazy" />
                    <span>{{ monDisplayName(id) }}</span>
                  </button>
                </div>
              </div>
            </template>
          </div>

          <div v-else-if="step.type === 'milestone'" class="gr-step-box gr-step-milestone">
            <div class="gr-step-head">
              <span class="gr-step-kind is-ms">🏁 {{ isEn ? 'Milestone' : '阶段里程碑' }}</span>
              <strong v-if="step.milestoneKind === 'ug'" class="gr-step-title">
                {{ isEn
                  ? `Underground Reaches ${step.floor}F`
                  : `地下探索达到 ${step.floor}F` }}
              </strong>
              <strong v-else-if="step.milestoneKind === 'tower'" class="gr-step-title">
                {{ isEn
                  ? `Battle Tower Clears ${step.floor}F`
                  : `对战塔稳过 ${step.floor}F` }}
              </strong>
              <span v-if="step.milestoneKind === 'tower' && step.avgFloor != null" class="gr-trace-chip">
                {{ isEn
                  ? `Avg ${Number(step.avgFloor).toFixed(1)}F · ${step.weeklyBp?.toLocaleString()} BP/wk · ${step.eggs} Shiny Egg/wk`
                  : `均层 ${Number(step.avgFloor).toFixed(1)} 层 · ${step.weeklyBp?.toLocaleString()} BP/周 · ${step.eggs} 闪蛋/周` }}
              </span>
            </div>
          </div>
        </li>
      </ol>

      <nav class="gr-chapter-footer" :aria-label="isEn ? 'Chapter navigation' : '章节翻页'">
        <button
          v-if="prevV7Stage"
          type="button"
          class="gr-chapter-nav-btn"
          @click="jumpToV7Chapter(prevV7Stage.number)"
        >
          ← {{ isEn ? `Ch ${prevV7Stage.number}: ${prevV7Stage.titleEn}` : `上一章（章节 ${prevV7Stage.number}）：${prevV7Stage.titleZh}` }}
        </button>
        <button type="button" class="gr-chapter-nav-btn" @click="scrollToYields">
          {{ isEn ? 'Check yields and teams' : '核对收益与阵容' }} ↓
        </button>
        <button
          v-if="nextV7Stage"
          type="button"
          class="gr-chapter-nav-btn is-next"
          @click="jumpToV7Chapter(nextV7Stage.number)"
        >
          {{ isEn ? `Ch ${nextV7Stage.number}: ${nextV7Stage.titleEn}` : `下一章（章节 ${nextV7Stage.number}）：${nextV7Stage.titleZh}` }} →
        </button>
      </nav>
    </section>

    <section id="resource-squads" tabindex="-1" class="gr-card gr-base-card">
      <div class="gr-section-head">
        <h2 class="gr-title">{{ resourceHeading }}</h2>
        <div
          v-if="useChapterFlow && activeV7Stage"
          class="pc-seg gr-snap-toggle"
          role="group"
          :aria-label="isEn ? 'Chapter state snapshot' : '章节前后状态切换'"
        >
          <button
            type="button"
            class="pc-seg-btn"
            :class="{ active: chapterSnapMode === 'before' }"
            :aria-pressed="chapterSnapMode === 'before'"
            @click="chapterSnapMode = 'before'"
          >{{ isEn ? 'Before Chapter' : '章节前状态' }}</button>
          <button
            type="button"
            class="pc-seg-btn"
            :class="{ active: chapterSnapMode === 'after' }"
            :aria-pressed="chapterSnapMode === 'after'"
            @click="chapterSnapMode = 'after'"
          >{{ isEn ? 'After Chapter' : '完成后状态' }}</button>
        </div>
      </div>

      <div class="gr-kpi-grid" :class="{ 'has-tower': progressSnapshot.kpi.towerAvgFloor != null && !isV7, 'has-elite': isV7 }">
        <div class="gr-kpi">
          <div class="gr-kpi-lbl">{{ isEn ? 'Daily Shard-Equiv' : '地下日等效碎片' }}</div>
          <div class="gr-kpi-val">
            {{ progressSnapshot.kpi.ugDailyShards.toLocaleString() }}
            <span v-if="progressSnapshot.kpi.ugDailyShards > progressSnapshot.baseKpi.ugDailyShards" class="gr-kpi-delta">
              +{{ (progressSnapshot.kpi.ugDailyShards - progressSnapshot.baseKpi.ugDailyShards).toLocaleString() }}<template v-if="ugDeltaPct"> (+{{ ugDeltaPct }}%)</template>
            </span>
          </div>
          <div v-if="progressSnapshot.realShards != null" class="gr-kpi-sub">
            {{ progressSnapshot.kpi.ugDailyRealShards == null ? '≈' : '' }}{{ progressSnapshot.realShards.toLocaleString(isEn ? 'en-US' : 'zh-CN', { maximumFractionDigits: 1 }) }}
            {{ isEn ? 'actual shards/day' : '真实碎片/日' }}
            <template v-if="isV7 && progressSnapshot.kpi.ugSlots != null">
              · {{ isEn
                ? `${progressSnapshot.kpi.ugSlots} slots (${progressSnapshot.kpi.ugDailyTripCap} trips/d)`
                : `${progressSnapshot.kpi.ugSlots} 槽 · ${progressSnapshot.kpi.ugDailyTripCap} 趟/日` }}
            </template>
          </div>
          <div v-if="ugMilestoneStatus.length" class="gr-kpi-badges">
            <span
              v-for="milestone in ugMilestoneStatus"
              :key="milestone.floor"
              class="gr-tower-badge"
              :class="{ 'gr-ug-pending': !milestone.reached }"
            >{{ milestone.floor }}F · {{ milestone.reached ? (isEn ? 'Reached' : '已达成') : (isEn ? 'Next target' : '下一目标') }}</span>
          </div>
        </div>
        <div class="gr-kpi">
          <div class="gr-kpi-lbl">{{ isEn ? 'Bloc Weekday Steady Stage 5' : '方块工作日稳拿第 5 段' }}</div>
          <div class="gr-kpi-val">
            {{ progressSnapshot.kpi.blocSteadyR5Count }} / {{ data.baseline.blocTotalCount }}
            <span v-if="progressSnapshot.kpi.blocSteadyR5Count > progressSnapshot.baseKpi.blocSteadyR5Count" class="gr-kpi-delta">
              +{{ progressSnapshot.kpi.blocSteadyR5Count - progressSnapshot.baseKpi.blocSteadyR5Count }}
            </span>
          </div>
        </div>
        <div class="gr-kpi">
          <div class="gr-kpi-lbl">{{ isEn ? 'Daily Blocks (Mono / Rainbow)' : '方块日均掉落（单色 / 彩虹）' }}</div>
          <div class="gr-kpi-val">
            {{ progressSnapshot.kpi.blocDailyCubes }} / {{ progressSnapshot.kpi.blocDailyRainbow }}
            <span
              v-if="progressSnapshot.kpi.blocDailyCubes > progressSnapshot.baseKpi.blocDailyCubes || progressSnapshot.kpi.blocDailyRainbow > progressSnapshot.baseKpi.blocDailyRainbow"
              class="gr-kpi-delta"
            >
              +{{ (progressSnapshot.kpi.blocDailyCubes - progressSnapshot.baseKpi.blocDailyCubes).toFixed(1) }}
              / +{{ (progressSnapshot.kpi.blocDailyRainbow - progressSnapshot.baseKpi.blocDailyRainbow).toFixed(2) }}
            </span>
          </div>
          <div v-if="activeBpConversion" class="gr-kpi-sub">{{ activeBpConversion }}</div>
        </div>
        <div class="gr-kpi">
          <div class="gr-kpi-lbl">{{ isEn ? 'Candy Factory Avg Daily XP' : '糖果工厂日均经验' }}</div>
          <div class="gr-kpi-val">
            {{ formatXp(progressSnapshot.kpi.candyDailyXp) }}
            <span v-if="progressSnapshot.kpi.candyDailyXp > progressSnapshot.baseKpi.candyDailyXp" class="gr-kpi-delta">
              +{{ formatXp(progressSnapshot.kpi.candyDailyXp - progressSnapshot.baseKpi.candyDailyXp) }}
            </span>
          </div>
        </div>
        <div v-if="progressSnapshot.kpi.towerAvgFloor != null" class="gr-kpi">
          <div class="gr-kpi-lbl">{{ isEn ? 'Battle Tower Avg Floor' : '对战塔预期层数' }}</div>
          <div class="gr-kpi-val">
            {{ progressSnapshot.kpi.towerAvgFloor.toFixed(1) }}{{ isEn ? 'F' : ' 层' }}
            <span v-if="towerDelta >= 0.05" class="gr-kpi-delta">+{{ towerDelta.toFixed(1) }}</span>
          </div>
          <div class="gr-kpi-badges">
            <span v-if="progressSnapshot.kpi.towerWeeklyBp != null" class="gr-tower-badge">
              {{ progressSnapshot.kpi.towerWeeklyBp.toLocaleString(isEn ? 'en-US' : 'zh-CN') }} {{ isEn ? 'BP/wk' : 'BP/周' }}
            </span>
            <span v-if="progressSnapshot.kpi.towerEggs != null" class="gr-tower-badge">
              {{ towerEggLabel(progressSnapshot.kpi.towerEggs) }}
            </span>
          </div>
        </div>
        <div v-if="isV7 && eliteClears.length" class="gr-kpi gr-kpi-elite">
          <div class="gr-kpi-lbl">{{ isEn ? 'Elite first clears' : '精英首通奖励' }}</div>
          <div class="gr-kpi-val">
            +{{ progressSnapshot.kpi.eliteGemsEarned ?? 0 }}
            <span class="gr-kpi-unit">{{ isEn ? 'T3 gems' : '传说宝石' }}</span>
          </div>
          <div class="gr-kpi-sub">
            {{ isEn
              ? `Zones ${progressSnapshot.kpi.eliteZoneCleared ?? 0}/${progressSnapshot.kpi.eliteZoneTotal ?? 212} (${progressSnapshot.kpi.eliteZoneGemClears ?? 0} gem) · Leagues ${progressSnapshot.kpi.eliteLeagueCleared ?? 0}/${progressSnapshot.kpi.eliteLeagueTotal ?? 25}`
              : `神兽 ${progressSnapshot.kpi.eliteZoneCleared ?? 0}/${progressSnapshot.kpi.eliteZoneTotal ?? 212}（宝石 ${progressSnapshot.kpi.eliteZoneGemClears ?? 0}） · 联盟 ${progressSnapshot.kpi.eliteLeagueCleared ?? 0}/${progressSnapshot.kpi.eliteLeagueTotal ?? 25}` }}
          </div>
          <div class="gr-kpi-badges">
            <button type="button" class="gr-kpi-jump" @click="openEliteDrawerFromKpi">
              {{ isEn ? 'View Clears' : '查看首通明细' }}
            </button>
          </div>
        </div>
      </div>

      <div class="gr-preview-bar">
        <h3 id="growth-team-preview" class="gr-preview-label">{{ isEn ? 'Team Preview' : '副本阵容预览' }}</h3>
        <button
          type="button"
          class="gr-preview-toggle"
          aria-controls="growth-preview-panels"
          :aria-expanded="previewExpanded"
          @click="togglePreview"
        >
          {{ previewExpanded ? (isEn ? 'Collapse ▴' : '收起 ▴') : (isEn ? 'Expand ▾' : '展开 ▾') }}
        </button>
        <div class="pc-seg gr-resource-tabs" role="tablist" aria-labelledby="growth-team-preview">
          <button
            v-for="(tab, index) in resourceTabs"
            :id="`resource-tab-${tab.key}`"
            :key="tab.key"
            type="button"
            role="tab"
            class="pc-seg-btn"
            :class="{ active: baselineTab === tab.key }"
            :aria-selected="baselineTab === tab.key"
            aria-controls="growth-resource-panel"
            :tabindex="baselineTab === tab.key ? 0 : -1"
            @click="showResourceTab(tab.key)"
            @keydown="onResourceTabKeydown($event, index)"
          >
            <span class="gr-resource-tab-name">{{ isEn ? tab.en : tab.zh }}</span>
            <span class="gr-resource-tab-meta">
              ({{ isEn ? tab.countEn : tab.countZh }})
              <span
                v-if="progressSnapshot.updates[tab.key]"
                class="gr-tab-update"
                :title="isEn ? `${progressSnapshot.updates[tab.key]} updated` : `${progressSnapshot.updates[tab.key]} 项更新`"
              >+{{ progressSnapshot.updates[tab.key] }}</span>
            </span>
          </button>
        </div>
      </div>

      <div v-show="previewExpanded" id="growth-preview-panels">
        <div
          id="growth-resource-panel"
          class="gr-detail-panel"
          role="tabpanel"
          :aria-labelledby="`resource-tab-${baselineTab}`"
        >
          <template v-if="previewExpanded">
            <div ref="resourceControls" class="gr-stage-controls">
              <button
                ref="resourceTrigger"
                type="button"
                role="combobox"
                class="gr-stage-trigger"
                :aria-labelledby="`resource-tab-${baselineTab} growth-current-resource`"
                aria-controls="growth-resource-menu"
                :aria-expanded="resourceMenuOpen"
                :aria-activedescendant="resourceMenuOpen ? `growth-resource-option-${highlightedResourceIndex}` : undefined"
                @click="resourcePicker.toggle"
                @keydown="resourcePicker.onKeydown"
                @blur="resourcePicker.close"
              >
                <span id="growth-current-resource" class="gr-stage-trigger-text gr-resource-choice">
                  <img v-if="activeResource.bossId" :src="spriteUrl(activeResource.bossId)" alt="" />
                  <strong v-if="baselineTab !== 'candy'">{{ activeResource.label }}</strong>
                  <span
                    v-for="type in activeResource.types"
                    :key="type"
                    class="pc-type-pill"
                    :data-type="type"
                    :style="{ backgroundColor: typeMap[type].color, color: getTypeTextColor(type) }"
                  >{{ typeName(type) }}</span>
                  <span class="gr-resource-summary">{{ activeResource.summary }}</span>
                  <span v-if="activeResource.updated" class="gr-upd-pill">{{ isEn ? 'Updated' : '已换队' }}</span>
                </span>
                <svg class="gr-stage-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
              <ul
                v-show="resourceMenuOpen"
                id="growth-resource-menu"
                ref="resourceMenu"
                class="gr-stage-menu"
                role="listbox"
                :aria-labelledby="`resource-tab-${baselineTab}`"
              >
                <li
                  v-for="(option, index) in resourceOptions"
                  :id="`growth-resource-option-${index}`"
                  :key="option.key"
                  class="gr-stage-option"
                  role="option"
                  :aria-selected="activeResource.key === option.key"
                  :class="{ 'is-highlighted': highlightedResourceIndex === index }"
                  @mousedown.prevent
                  @click="resourcePicker.choose(index)"
                >
                  <span class="gr-stage-check" aria-hidden="true">{{ activeResource.key === option.key ? '✓' : '' }}</span>
                  <span class="gr-resource-choice">
                    <img v-if="option.bossId" :src="spriteUrl(option.bossId)" alt="" loading="lazy" />
                    <strong v-if="baselineTab !== 'candy'">{{ option.label }}</strong>
                    <span
                      v-for="type in option.types"
                      :key="type"
                      class="pc-type-pill"
                      :data-type="type"
                      :style="{ backgroundColor: typeMap[type].color, color: getTypeTextColor(type) }"
                    >{{ typeName(type) }}</span>
                    <span class="gr-resource-summary">{{ option.summary }}</span>
                  </span>
                  <span v-if="option.updated" class="gr-upd-pill">{{ isEn ? 'Updated' : '已换队' }}</span>
                </li>
              </ul>
            </div>

            <div :key="activeResource.key" class="gr-mini-card" :class="{ 'gr-card-updated': activeResource.updated }">
              <div v-if="activeResource.bossId" class="gr-mini-top">
                <button type="button" class="gr-boss-link" @click="openQuickDex(activeResource.bossId)">
                  <img :src="spriteUrl(activeResource.bossId)" alt="" />
                  <strong>{{ activeResource.label }}</strong>
                </button>
                <span class="gr-st-pill" :class="activeResource.bossStatus">{{ activeResource.summary }}</span>
                <span class="gr-mini-meta">{{ activeResource.loot }}</span>
              </div>
              <div :class="{ 'gr-cavern-teams': baselineTab === 'ug' }">
                <div
                  v-for="(team, index) in activeResource.teams"
                  :key="index"
                  :class="{ 'gr-cavern-slot': baselineTab === 'ug', 'is-slot-updated': team.updated }"
                >
                  <div v-if="team.detail" class="gr-slot-meta">
                    <span class="gr-slot-label">{{ isEn ? `Team ${index + 1}` : (index === 0 ? '一队' : '二队') }}</span>
                    <span class="gr-slot-stat">{{ team.detail }}</span>
                  </div>
                  <div class="gr-team-grid" :class="`gr-team-grid-${baselineTab}`">
                    <button
                      v-for="member in team.team"
                      :key="member.id"
                      type="button"
                      class="gr-mon-card"
                      :class="{ 'gr-arrival': member.isNew }"
                      @click="openQuickDex(member.id)"
                    >
                      <span class="gr-mon-sprite">
                        <img :src="spriteUrl(member.id)" alt="" loading="lazy" />
                      </span>
                      <strong class="gr-mon-name">{{ monDisplayName(member.id, member.nameZh) }}</strong>
                      <span class="gr-mon-tags">
                        <span v-for="tag in member.training" :key="tag" class="gr-mon-tag">{{ tag }}</span>
                        <span v-if="member.isNew" class="gr-new-tag">{{ isEn ? 'New' : '新' }}</span>
                      </span>
                    </button>
                  </div>
                  <div v-if="team.updated" class="gr-replaced-line">
                    <span v-if="team.replaced.length">{{ isEn ? 'Replaced:' : '换下：' }} {{ team.replaced.map(id => monDisplayName(id)).join(isEn ? ', ' : '、') }}</span>
                    <span v-if="team.unlockedBy" class="gr-unlock-tag">
                      {{ isEn ? `After unlocking ${monDisplayName(team.unlockedBy)}` : `解锁 ${monDisplayName(team.unlockedBy)} 触发` }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="baselineTab === 'ug' && stageBreakthroughs.length" class="gr-bt-strip">
              <div class="gr-bt-head">
                <strong>{{ isEn ? 'Single-Trip Depth Breakthroughs' : '地下单趟深度突破记录' }}</strong>
                <span class="gr-kpi-sub">{{ isEn ? 'Borrow top 3 for 1 trip to unlock deeper start floors' : '单日借调最强 3 宠冲层，拉高后续起始层数' }}</span>
              </div>
              <div class="gr-bt-list">
                <div v-for="bt in stageBreakthroughs" :key="bt.eventIndex" class="gr-bt-item">
                  <span class="gr-bt-meta">
                    <strong>W{{ bt.week }} D{{ bt.day }}</strong> · {{ cavernShortName(bt.theme) }} {{ bt.start }}→{{ bt.target }}F
                  </span>
                  <span class="gr-bt-squad">
                    <button v-for="id in bt.ids" :key="id" type="button" class="gr-mini-mon" @click="openQuickDex(id)">
                      <img :src="spriteUrl(id)" alt="" loading="lazy" />
                      <span>{{ monDisplayName(id) }}</span>
                    </button>
                  </span>
                  <span class="gr-bt-outcome" :class="bt.succeeded ? 'is-ok' : 'is-miss'">
                    {{ isEn
                      ? `Est. ${bt.probHitTarget}% · ${bt.reachedFloor != null ? `Reached ${bt.reachedFloor}F` : 'Pending'}`
                      : `预估 ${bt.probHitTarget}% · ${bt.reachedFloor != null ? `实达 ${bt.reachedFloor}F` : '待结算'}` }}
                  </span>
                </div>
              </div>
            </div>
          </template>
        </div>
      </div>
    </section>

    <section class="gr-card" :class="{ 'gr-collapsible-card': useChapterFlow }">
      <div class="gr-section-head">
        <h2 class="gr-title">
          {{ useChapterFlow ? (isEn ? 'Training by resource' : '按资源查看养成顺序') : (isEn ? 'Training Order' : '养成顺序') }}
          <span v-if="!useChapterFlow" class="gr-title-context">· {{ activeStageLabel }}</span>
          <span v-else class="gr-title-context">
            · {{ isEn ? `${allTrackNodes.length} upgrades` : `${allTrackNodes.length} 项养成` }}
          </span>
        </h2>
        <div class="gr-nav-btns">
          <button
            v-if="useChapterFlow"
            type="button"
            class="gr-preview-toggle"
            aria-controls="growth-full-matrix-body"
            :aria-expanded="fullTrackOverviewOpen"
            @click="fullTrackOverviewOpen = !fullTrackOverviewOpen"
          >
            {{ fullTrackOverviewOpen ? (isEn ? 'Collapse ▴' : '收起 ▴') : (isEn ? 'Expand ▾' : '展开 ▾') }}
          </button>
          <template v-if="!useChapterFlow || fullTrackOverviewOpen">
            <button
              type="button"
              class="gr-step-btn"
              :aria-label="isEn ? 'Scroll left' : '向左滚动'"
              :disabled="!canScrollLeft"
              @click="scrollStep(-1)"
            >‹</button>
            <button
              type="button"
              class="gr-step-btn"
              :aria-label="isEn ? 'Scroll right' : '向右滚动'"
              :disabled="!canScrollRight"
              @click="scrollStep(1)"
            >›</button>
          </template>
        </div>
      </div>

      <div v-show="!useChapterFlow || fullTrackOverviewOpen" id="growth-full-matrix-body">
        <div v-if="stageClearTeams.length" class="gr-stage-goal">
          <section
            v-for="{ clear, team } in stageClearTeams"
            :id="`growth-clear-${clear.id}`"
            :key="clear.id"
            :aria-labelledby="`growth-clear-title-${clear.id}`"
            class="gr-clear-team gr-stage-clear"
            tabindex="-1"
          >
            <div class="gr-clear-head">
              <h3 :id="`growth-clear-title-${clear.id}`">{{ challengeLabel(clear.id) }}</h3>
              <span class="gr-win-rate">{{ winRateLabel(clear) }}</span>
              <span
                v-if="viewedR5BossIds.length && clear.id === viewedStage?.unlockIds[0]"
                class="gr-st-pill steady"
                :title="viewedR5BossIds.map(id => monDisplayName(id)).join(', ')"
              >{{ stageR5Label(viewedR5BossIds) }}</span>
            </div>
            <div class="gr-team-grid gr-team-grid-six">
              <button
                v-for="member in team"
                :key="member.id"
                type="button"
                class="gr-mon-card"
                @click="openQuickDex(member.id)"
              >
                <span class="gr-mon-sprite"><img :src="spriteUrl(member.id)" alt="" loading="lazy" /></span>
                <strong class="gr-mon-name">{{ monDisplayName(member.id) }}</strong>
                <span class="gr-mon-tags">
                  <span v-for="tag in member.training" :key="tag" class="gr-mon-tag">{{ tag }}</span>
                </span>
              </button>
            </div>
          </section>
        </div>

        <div v-if="highlightedMonSummary" class="gr-trace-bar">
          <span class="gr-trace-title">
            {{ isEn ? 'Selected:' : '当前选中：' }} <strong>{{ highlightedMonSummary.name }}</strong>
          </span>
          <span v-if="selectedStep">{{ stepLabel(selectedStep) }} · {{ formatActionShort(selectedStep) }}</span>
          <span class="gr-trace-chip">💎 {{ highlightedMonSummary.gemText }}</span>
          <span class="gr-trace-chip">🌈 {{ highlightedMonSummary.openText }}</span>
          <span class="gr-trace-chip">🧊 {{ highlightedMonSummary.cubeText }}</span>
          <button
            v-if="useChapterFlow && selectedStep && v7StageOfNode(selectedStep)"
            type="button"
            class="gr-sync-jump"
            @click="jumpToPrepNode(selectedStep.uid)"
          >
            ↑ {{ isEn ? `Chapter ${v7StageOfNode(selectedStep)!.number}` : `查看章节 ${v7StageOfNode(selectedStep)!.number}` }}
          </button>
          <button v-else type="button" class="gr-sync-jump" @click="scrollToYields">
            ↑ {{ isEn ? 'View Yields' : '查看收益' }}
          </button>
          <button type="button" class="gr-clear-btn" @click="clearStep">
            ✕ {{ isEn ? 'Clear' : '取消选中' }}
          </button>
          <div v-if="selectedGates.length" class="gr-mon-row gr-trace-gates">
            <span v-for="form in selectedGates" :key="form" class="gr-challenge-pill">
              {{ challengeLabel(form) }}
            </span>
          </div>
        </div>
        <ul
          v-if="selectedImpacts.length"
          class="gr-trace-impacts"
          role="list"
          :aria-label="isEn ? 'Selected node impacts' : '当前节点影响'"
        >
          <li
            v-for="impact in selectedImpacts"
            :key="impact.key"
            class="gr-trace-chip"
            :class="impact.tone && `gr-impact-${impact.tone}`"
            :title="impact.title"
          >{{ impact.label }}</li>
        </ul>

        <div class="gr-scroll-frame" :class="{ 'fade-left': canScrollLeft, 'fade-right': canScrollRight }">
          <div
            ref="scrollEl"
            class="gr-scroll-shell"
            :class="{ 'is-dragging': isDragging }"
            @scroll="updateScrollHints"
            @mousedown="onTrackPointerDown"
            @mousemove="onTrackPointerMove"
          >
            <div
              class="gr-grid"
              :style="{ '--cols': trackLayout.colCount, '--rows': trackLayout.tracks.length }"
            >
              <div class="gr-sticky-cell gr-corner">
                {{ isEn ? 'Tracks \\ Order →' : '资源线 \\ 先后次序 →' }}
              </div>
              <div
                v-for="colIdx in trackLayout.colCount"
                :key="colIdx"
                class="gr-col-hd"
                :style="{ gridColumn: colIdx + 1, gridRow: 1 }"
              >
                {{ colIdx === 1 || colIdx % 5 === 0 ? `#${colIdx}` : '·' }}
              </div>

              <template v-for="(tr, rIdx) in trackLayout.tracks" :key="tr.key">
                <div
                  class="gr-sticky-cell gr-rail-head"
                  :class="'track-' + tr.key"
                  :style="{ gridColumn: 1, gridRow: rIdx + 2 }"
                >
                  <div class="gr-rail-title">{{ tr.icon }} {{ tr.title }}</div>
                  <div class="gr-rail-sub">{{ tr.sub }}</div>
                </div>

                <div
                  class="gr-rail-bg"
                  :class="'track-' + tr.key"
                  :style="{ gridColumn: `2 / ${tr.railEnd + 2}`, gridRow: rIdx + 2 }"
                />

                <div
                  v-for="node in tr.nodes"
                  :key="node.uid"
                  :id="`step-${node.uid}`"
                  class="gr-node"
                  :class="[
                    'track-' + node.track,
                    {
                      'is-relevel': node.expKind === 'rank_relevel',
                      'is-match': activeHighlightId === node.id,
                      'is-dim': activeHighlightId !== null && activeHighlightId !== node.id,
                      'has-ms': node.milestones.length > 0 || node.clears.length > 0 || towerFloorsByUid.has(node.uid) || ugFloorsByUid.has(node.uid) || ugSlotMilestone?.atUid === node.uid,
                      'is-selected': selectedStep?.uid === node.uid
                    }
                  ]"
                  :style="{ gridColumn: (trackLayout.localCols.get(node.uid) ?? 1) + 1, gridRow: rIdx + 2 }"
                  @mouseenter="hoveredMonId = node.id"
                  @mouseleave="hoveredMonId = null"
                  @click="onNodeClick(node)"
                >
                  <div class="gr-node-top">
                    <span class="gr-seq">{{ node.seq }}</span>
                    <img
                      :src="spriteUrl(node.id)"
                      :alt="monDisplayName(node.id, node.nameZh)"
                      class="gr-sprite"
                      loading="lazy"
                      draggable="false"
                      @click.stop="openQuickDex(node.id)"
                    />
                  </div>
                  <button
                    type="button"
                    class="gr-node-name"
                    :title="monDisplayName(node.id, node.nameZh)"
                    @click.stop="$event.detail ? onNodeClick(node) : selectStep(node)"
                  >
                    {{ monDisplayName(node.id, node.nameZh) }}
                  </button>
                  <div class="gr-node-act">
                    {{ formatActionShort(node) }}
                    <span v-if="node.track === 'gem' && node.bundleKind" class="gr-node-focus">{{ isEn ? 'Focus' : '集中' }}</span>
                  </div>
                  <span
                    v-if="node.relevelCost"
                    class="gr-kpi-sub"
                    :title="isEn
                      ? `${node.relevelCost.expM}M XP · ${node.relevelCost.rareCandies} Rare Candy`
                      : `${node.relevelCost.expM} 百万经验 · ${node.relevelCost.rareCandies} 颗神奇糖果`"
                  >{{ isEn ? 'Retrain Lv. 5 → 100' : '重练 Lv.5 → 100' }}</span>
                  <div v-if="node.expKind === 'elite_level' || node.impactTags?.length !== 0" class="gr-purposes">
                    <span
                      v-for="badge in nodeBadges(node)"
                      :key="`${badge.kind}/${badge.label}`"
                      class="gr-purpose"
                      :class="`gr-purpose-${badge.kind}`"
                      :title="badge.label"
                    >{{ badge.label }}</span>
                  </div>
                  <button
                    v-for="form in node.clears"
                    :key="form"
                    type="button"
                    class="gr-ms-tag gr-ms-button"
                    :aria-label="`${clearLabel(form)} · ${challengeLabel(form)}`"
                    @click.stop="focusStageClear(form)"
                  >{{ clearLabel(form) }}</button>
                  <div
                    v-if="node.milestones.length"
                    class="gr-ms-tag"
                    :title="node.milestones.map(ms => monDisplayName(ms.bossId)).join(', ')"
                  >
                    {{ checkpointLabel(node.milestones[0].number, node.milestones.at(-1)!.number) }}
                  </div>
                  <span v-if="ugSlotMilestone?.atUid === node.uid" class="gr-tower-badge gr-node-tower">
                    {{ isEn ? 'UG Slot 4 (10→12)' : '地下第 4 槽' }}
                  </span>
                  <span v-if="towerFloorsByUid.has(node.uid)" class="gr-tower-badge gr-node-tower">
                    {{ towerLabel(towerFloorsByUid.get(node.uid)!) }}
                  </span>
                  <span v-if="ugFloorsByUid.has(node.uid)" class="gr-tower-badge gr-node-tower">
                    {{ ugLabel(ugFloorsByUid.get(node.uid)!) }}
                  </span>
                  <button
                    v-if="node.eliteClearKeys?.length"
                    type="button"
                    class="gr-node-elite-btn"
                    @click.stop="openEliteBatchForNode(node)"
                  >
                    ★ {{ isEn
                      ? `${node.eliteClearKeys.length} Elite${nodeEliteGemCount(node) ? ` (+${nodeEliteGemCount(node)})` : ''}`
                      : `首通 ${node.eliteClearKeys.length} 场${nodeEliteGemCount(node) ? ` (+${nodeEliteGemCount(node)}宝石)` : ''}` }}
                  </button>
                </div>
              </template>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section v-if="isV7 && eliteClears.length" id="elite-harvest-drawer" class="gr-card gr-elite-drawer">
      <div class="gr-elite-head">
        <div class="gr-elite-title-row">
          <h2 class="gr-title gr-stage-heading">
            {{ useChapterFlow
              ? (isEn ? `All ${eliteClears.length} Elite First Clears` : `全 ${eliteClears.length} 场精英首通总表`)
              : (isEn ? 'Elite first clears' : '精英首通明细') }}
          </h2>
          <span class="gr-elite-count-pill">
            {{ isEn
              ? `${eliteStageSummary.total} clears · +${eliteStageSummary.totalGems} Gems`
              : `${eliteStageSummary.total} 场首通 · +${eliteStageSummary.totalGems} 传说宝石` }}
          </span>
          <span v-if="focusedEliteNodeUid && nodesByUid.has(focusedEliteNodeUid)" class="gr-elite-focus-pill">
            {{ isEn ? 'Filtered:' : '定位节点：' }} {{ stepLabel(nodesByUid.get(focusedEliteNodeUid)!) }}
            <button type="button" class="gr-elite-clear-focus" @click="focusedEliteNodeUid = null">✕</button>
          </span>
        </div>
        <button
          type="button"
          class="gr-preview-toggle"
          aria-controls="growth-elite-drawer-body"
          :aria-expanded="eliteDrawerOpen"
          @click="eliteDrawerOpen = !eliteDrawerOpen"
        >
          {{ eliteDrawerOpen ? (isEn ? 'Collapse ▴' : '收起 ▴') : (isEn ? 'Expand ▾' : '展开 ▾') }}
        </button>
      </div>

      <div v-show="eliteDrawerOpen" id="growth-elite-drawer-body" class="gr-elite-body">
        <div class="gr-elite-toolbar">
          <div class="pc-seg gr-elite-mode-tabs" role="tablist" :aria-label="isEn ? 'Challenge category' : '精英首通分类'">
            <button
              type="button"
              role="tab"
              class="pc-seg-btn"
              :class="{ active: eliteDrawerMode === 'zone' }"
              :aria-selected="eliteDrawerMode === 'zone'"
              @click="eliteDrawerMode = 'zone'"
            >
              {{ isEn ? `Legend Zones I–IV (${eliteStageSummary.zoneCount})` : `神兽精英区 I–IV（${eliteStageSummary.zoneCount}）` }}
            </button>
            <button
              type="button"
              role="tab"
              class="pc-seg-btn"
              :class="{ active: eliteDrawerMode === 'league' }"
              :aria-selected="eliteDrawerMode === 'league'"
              @click="eliteDrawerMode = 'league'"
            >
              {{ isEn ? `Regional Leagues I–V (${eliteStageSummary.leagueCount})` : `五大区域精英联盟 I–V（${eliteStageSummary.leagueCount}）` }}
            </button>
          </div>

          <div class="gr-elite-filters">
            <div v-if="useChapterFlow && !focusedEliteNodeUid" class="gr-odds-pills" role="group" :aria-label="isEn ? 'Filter by chapter' : '按章节筛选'">
              <button
                type="button"
                class="gr-prereq-action"
                :class="{ 'is-active': eliteLookupStage === 'all' }"
                @click="eliteLookupStage = 'all'"
              >{{ isEn ? 'All Chapters' : '全部章节' }}</button>
              <button
                v-for="st in v7Stages"
                :key="st.id"
                type="button"
                class="gr-prereq-action"
                :class="{ 'is-active': eliteLookupStage === String(st.number) }"
                @click="eliteLookupStage = String(st.number)"
              >{{ isEn ? `Ch ${st.number}` : `章 ${st.number}` }}</button>
            </div>
            <button
              v-else-if="!focusedEliteNodeUid && activeStageKey !== 'opening' && activeStageKey !== 'all'"
              type="button"
              class="gr-prereq-action"
              :class="{ 'is-active': eliteDrawerScope === 'cumulative' }"
              @click="eliteDrawerScope = eliteDrawerScope === 'stage' ? 'cumulative' : 'stage'"
            >
              {{ eliteDrawerScope === 'stage'
                ? (isEn ? 'Show Cumulative' : '查看截至本阶段全部')
                : (isEn ? 'Current Stage Only' : '仅看本阶段新增') }}
            </button>
            <div class="gr-odds-pills" role="group" :aria-label="isEn ? 'Filter by win rate' : '按胜率档筛选'">
              <button
                v-for="opt in (['all', 'high', 'mid', 'low'] as const)"
                :key="opt"
                type="button"
                class="gr-prereq-action"
                :class="{ 'is-active': eliteOddsFilter === opt }"
                @click="eliteOddsFilter = opt"
              >
                {{ opt === 'all'
                  ? (isEn ? 'All Odds' : '全部胜率')
                  : opt === 'high'
                    ? (isEn ? '≥20%' : '较高 ≥20%')
                    : opt === 'mid'
                      ? (isEn ? '5–<20%' : '5–<20%')
                      : (isEn ? '<5%' : '低于 5%') }}
              </button>
            </div>
          </div>
        </div>

        <div v-if="eliteStageSummary.gemTypes.length" class="gr-elite-gem-bar">
          <span
            v-for="gt in eliteStageSummary.gemTypes"
            :key="gt.type"
            class="pc-type-pill gr-gem-pill"
            :style="{ backgroundColor: typeMap[gt.type]?.color, color: getTypeTextColor(gt.type) }"
          >{{ typeName(gt.type) }} ×{{ gt.count }}</span>
        </div>

        <p v-if="!eliteVisibleEntries.length" class="gr-elite-empty">
          {{ isEn
            ? 'No first clears match the current filter. Switch chapter, category, or odds filter to view other clears.'
            : '当前筛选条件下没有对应首通记录，切换章节、分类或胜率档可查看其他首通。' }}
        </p>

        <div v-else-if="eliteDrawerMode === 'zone'" class="gr-elite-groups">
          <article v-for="group in groupedZoneClears" :key="group.foeId" class="gr-elite-group">
            <header class="gr-elite-group-head">
              <button type="button" class="gr-boss-link" @click="openQuickDex(group.foeId)">
                <img :src="spriteUrl(group.foeId)" alt="" loading="lazy" />
                <strong>{{ monDisplayName(group.foeId) }}</strong>
              </button>
              <span class="gr-elite-tier-summary">
                {{ group.entries.map(e => eliteLabel(e.tier)).join(' · ') }}
              </span>
            </header>
            <div class="gr-elite-rows">
              <div v-for="entry in group.entries" :key="entry.key" class="gr-elite-row">
                <div class="gr-elite-row-top">
                  <span class="gr-elite-tier-badge">{{ eliteLabel(entry.tier) }}</span>
                  <span
                    v-if="entry.gemType"
                    class="pc-type-pill gr-gem-pill"
                    :style="{ backgroundColor: typeMap[entry.gemType]?.color, color: getTypeTextColor(entry.gemType) }"
                  >+1 {{ typeName(entry.gemType) }}{{ isEn ? ' Gem' : '宝石' }}</span>
                  <span v-if="entry.unlockFormId" class="gr-elite-unlock-pill">
                    {{ isEn ? `Unlock ${monDisplayName(entry.unlockFormId)}` : `解锁 ${monDisplayName(entry.unlockFormId)}` }}
                  </span>
                  <span v-else-if="entry.item" class="gr-elite-unlock-pill">{{ itemLabel(entry.item) }}</span>
                  <span v-else-if="entry.frame" class="gr-elite-frame-pill">
                    {{ isEn ? 'Frame · Unlocks Elite IV' : '相框 · 解锁精英 IV' }}
                  </span>
                  <span v-if="windowLabel(entry.window)" class="gr-elite-win-pill">{{ windowLabel(entry.window) }}</span>
                  <span class="gr-odds-badge" :class="`is-${retryBand(entry.winRate)}`">
                    {{ entry.winRate }}% ({{ entry.wins }}/{{ entry.trials }}) · {{ retryBandLabel(retryBand(entry.winRate)) }}
                  </span>
                </div>
                <div class="gr-elite-row-mid">
                  <div class="gr-elite-squad">
                    <button
                      v-for="b in entry.builds"
                      :key="b.id"
                      type="button"
                      class="gr-mini-mon"
                      @click="openQuickDex(b.id)"
                    >
                      <img :src="spriteUrl(b.id)" alt="" loading="lazy" />
                      <span>{{ monDisplayName(b.id) }}</span>
                      <em>R{{ b.r }}<template v-if="b.t > 0">·{{ clearTastePcts[b.t] }}</template></em>
                    </button>
                  </div>
                  <div class="gr-elite-row-actions">
                    <button
                      v-if="useChapterFlow && stageNumberByClearKey.has(entry.key)"
                      type="button"
                      class="gr-prereq-action"
                      @click="jumpToV7Chapter(stageNumberByClearKey.get(entry.key)!)"
                    >
                      {{ isEn ? `Ch ${stageNumberByClearKey.get(entry.key)}` : `章节 ${stageNumberByClearKey.get(entry.key)}` }}
                    </button>
                    <button v-else type="button" class="gr-prereq-action" @click="jumpToPrepNode(entry.afterUid)">
                      {{ entry.afterUid && nodesByUid.has(entry.afterUid)
                        ? (isEn ? `Prep: ${stepLabel(nodesByUid.get(entry.afterUid)!)}` : `前置：${stepLabel(nodesByUid.get(entry.afterUid)!)}`)
                        : (isEn ? 'Opening R0' : '开局裸 R0') }}
                    </button>
                    <a :href="eliteChallengeUrl(entry)" class="gr-elite-link">
                      {{ isEn ? 'Challenge ↗' : '查看挑战 ↗' }}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </article>
        </div>

        <div v-else class="gr-elite-groups">
          <article v-for="group in groupedLeagueClears" :key="group.region" class="gr-elite-group">
            <header class="gr-elite-group-head gr-league-head">
              <strong>
                {{ group.meta
                  ? (isEn ? `${group.meta.regionEn} League` : `${group.meta.regionZh}联盟`)
                  : regionName(group.region) }}
              </strong>
              <span v-if="group.meta" class="gr-league-roster">
                {{ group.meta.members.map(m => m.champion ? `${isEn ? 'Champion ' : '冠军'}${leaderName(m.leader)}` : leaderName(m.leader)).join(' / ') }}
              </span>
            </header>
            <div class="gr-elite-rows">
              <div v-for="entry in group.entries" :key="entry.key" class="gr-elite-row">
                <div class="gr-elite-row-top">
                  <span class="gr-elite-tier-badge">{{ eliteLabel(entry.tier) }}</span>
                  <span
                    v-if="entry.gemType"
                    class="pc-type-pill gr-gem-pill"
                    :style="{ backgroundColor: typeMap[entry.gemType]?.color, color: getTypeTextColor(entry.gemType) }"
                  >{{ isEn ? `Picked +1 ${typeName(entry.gemType)} Gem` : `自选 +1 ${typeName(entry.gemType)}宝石` }}</span>
                  <span v-if="entry.tier === 3 || entry.tier === 5" class="gr-elite-frame-pill">
                    {{ isEn ? '+ Border' : '含边框' }}
                  </span>
                  <span class="gr-odds-badge" :class="`is-${retryBand(entry.winRate)}`">
                    {{ entry.winRate }}% ({{ entry.wins }}/{{ entry.trials }}) · {{ retryBandLabel(retryBand(entry.winRate)) }}
                  </span>
                </div>
                <div class="gr-elite-row-mid">
                  <div class="gr-elite-squad">
                    <button
                      v-for="b in entry.builds"
                      :key="b.id"
                      type="button"
                      class="gr-mini-mon"
                      @click="openQuickDex(b.id)"
                    >
                      <img :src="spriteUrl(b.id)" alt="" loading="lazy" />
                      <span>{{ monDisplayName(b.id) }}</span>
                      <em>R{{ b.r }}<template v-if="b.t > 0">·{{ clearTastePcts[b.t] }}</template></em>
                    </button>
                  </div>
                  <div class="gr-elite-row-actions">
                    <button
                      v-if="useChapterFlow && stageNumberByClearKey.has(entry.key)"
                      type="button"
                      class="gr-prereq-action"
                      @click="jumpToV7Chapter(stageNumberByClearKey.get(entry.key)!)"
                    >
                      {{ isEn ? `Ch ${stageNumberByClearKey.get(entry.key)}` : `章节 ${stageNumberByClearKey.get(entry.key)}` }}
                    </button>
                    <button v-else type="button" class="gr-prereq-action" @click="jumpToPrepNode(entry.afterUid)">
                      {{ entry.afterUid && nodesByUid.has(entry.afterUid)
                        ? (isEn ? `Prep: ${stepLabel(nodesByUid.get(entry.afterUid)!)}` : `前置：${stepLabel(nodesByUid.get(entry.afterUid)!)}`)
                        : (isEn ? 'Opening R0' : '开局裸 R0') }}
                    </button>
                    <a :href="eliteChallengeUrl(entry)" class="gr-elite-link">
                      {{ isEn ? 'League ↗' : '查看联盟 ↗' }}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>

    <details v-if="isV7 && arceusBranch?.latest" class="gr-card gr-arceus-branch">
      <summary>
        <strong>{{ isEn ? 'Optional Side-Track: Arceus World Boss' : '可选支线：阿尔宙斯世界首领' }}</strong>
        <span class="gr-arceus-tag">{{ isEn ? 'Not required for this route' : '主线无需捕获' }}</span>
        <span class="gr-arceus-stat">
          {{ isEn
            ? `W${arceusBranch.latest.week}: ${(arceusBranch.latest.winRate * 100).toFixed(1)}% win · ~${Math.round(arceusBranch.latest.expectedStarts)} starts expected`
            : `W${arceusBranch.latest.week} 实测 ${(arceusBranch.latest.winRate * 100).toFixed(1)}% 胜 · 期望 ${Math.round(arceusBranch.latest.expectedStarts)} 战捕获` }}
        </span>
        <span class="gr-prereq-toggle gr-prereq-expand">{{ isEn ? 'Expand ▾' : '展开 ▾' }}</span>
        <span class="gr-prereq-toggle gr-prereq-collapse">{{ isEn ? 'Collapse ▴' : '收起 ▴' }}</span>
      </summary>
      <div class="gr-arceus-body">
        <div class="gr-arceus-top">
          <div class="gr-arceus-metrics">
            <span class="gr-trace-chip">
              {{ isEn
                ? `Win Rate: ${arceusBranch.latest.wins}/${arceusBranch.latest.trials} (${(arceusBranch.latest.winRate * 100).toFixed(1)}%)`
                : `实测胜率：${arceusBranch.latest.wins}/${arceusBranch.latest.trials}（${(arceusBranch.latest.winRate * 100).toFixed(1)}%）` }}
            </span>
            <span class="gr-trace-chip">
              {{ isEn
                ? `Catch / Start: ${(arceusBranch.latest.catchProbPerStart * 100).toFixed(2)}% (1% per win)`
                : `单次捕获率：${(arceusBranch.latest.catchProbPerStart * 100).toFixed(2)}%（胜后 1%）` }}
            </span>
            <span class="gr-trace-chip">
              {{ isEn
                ? `Allow about ${arceusBranch.latest.p90Starts} starts for a 90% catch chance at this rate.`
                : `按此概率估算，约需 ${arceusBranch.latest.p90Starts} 战才有 90% 机会捕获。` }}
            </span>
          </div>
          <a :href="withBase(localePath('/guide/world-boss'))" class="gr-elite-link">
            {{ isEn ? 'World Boss Guide ↗' : '查看世界首领指南 ↗' }}
          </a>
        </div>

        <div class="gr-team-grid gr-team-grid-six">
          <button
            v-for="member in arceusBranch.latest.builds"
            :key="member.id"
            type="button"
            class="gr-mon-card"
            @click="openQuickDex(member.id)"
          >
            <span class="gr-mon-sprite"><img :src="spriteUrl(member.id)" alt="" loading="lazy" /></span>
            <strong class="gr-mon-name">{{ monDisplayName(member.id) }}</strong>
            <span class="gr-mon-tags">
              <span class="gr-mon-tag">R{{ member.rank }}</span>
              <span v-if="member.taste > 0" class="gr-mon-tag">{{ clearTastePcts[member.taste] }}</span>
            </span>
          </button>
        </div>

        <p class="gr-arceus-note">
          {{ isEn
            ? 'Note: Arceus opens a 24-hour capture window after the server shield breaks. Defer Poison Plate conversion until the 17th form to avoid diluting the Underground Rank 3 gem pool from 16 to 17 types.'
            : '注意：阿尔宙斯需等全服破盾开启 24 小时捕获窗口。毒石板建议留到第 17 形态再转化，避免提前将地下 3 阶宝石池从 16 属性稀释为 17 属性。' }}
        </p>
      </div>
    </details>
  </div>
</template>

<style scoped>
.gr-version-note {
  font-size: var(--pc-fs-xs);
  line-height: 1.6;
  color: var(--vp-c-text-2);
}
.gr-version-note > * + * { margin-inline-start: 6px; }
.gr-version-note.is-mismatch {
  border-inline-start: 3px solid var(--pc-warn);
  padding-inline-start: 10px;
  color: var(--vp-c-text-1);
}
.gr-version-note.is-mismatch strong { color: var(--pc-warn); }
.gr-wrap :is(button, a, summary, section[tabindex]):focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.gr-wrap .gr-prep {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
}
.gr-prep > details { margin: 0; padding: 0; border: 0; background: transparent; }
.gr-prep > details[open] { flex-basis: 100%; }
.gr-prep > details[open] > summary { margin-bottom: 8px; }
.gr-prep .gr-prerequisites { flex: 1 1 auto; min-width: 0; }
.gr-prep > details > summary { margin: 0; min-height: 36px; line-height: 1.55; }
.gr-prep .gr-prerequisites > summary { padding: 6px 10px; border-radius: var(--pc-r-md); background: var(--tint); }
.gr-opening-notes > summary {
  color: var(--accent);
  font-weight: 700;
  font-size: var(--pc-fs-sm);
  padding-block: 6px;
  cursor: pointer;
}
.gr-checklist-intro { font-size: var(--pc-fs-sm); }
.gr-wrap .gr-card.gr-prerequisites { padding: 0; box-shadow: none; }
.gr-storage-warning, .gr-low-odds { color: var(--pc-warn); }
.gr-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; }
.gr-current-action .gr-compare { color: var(--accent); background: var(--pc-surface); box-shadow: inset 0 0 0 1px var(--keyline); }
.gr-current-action .gr-compare:hover { background: var(--pc-surface); text-decoration: underline; }
@media (max-width: 700px) {
  .gr-prep > details { flex-basis: 100%; }
  .gr-actions { width: 100%; }
  .gr-actions button { flex: 1 1 100px; }
}
.gr-wrap .gr-title { padding-inline-start: 14px !important; letter-spacing: 0; }

.gr-eligibility {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 16px;
  padding: 8px 12px;
  background: var(--tint);
  border-radius: var(--pc-r-md);
  font-size: var(--pc-fs-sm);
}

.gr-related-links {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 6px;
  font-size: var(--pc-fs-xs);
}

.gr-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.gr-card {
  background: var(--pc-card-bg);
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-lg);
  box-shadow: var(--pc-shadow-xs);
  padding: 18px 20px;
  min-width: 0;
}

.gr-base-card {
  scroll-margin-top: calc(var(--vp-nav-height) + 56px);
}

.gr-section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px 12px;
  flex-wrap: wrap;
}

.gr-title {
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  font-size: var(--pc-fs-xl) !important;
  font-weight: 800 !important;
  letter-spacing: -0.015em;
  color: var(--vp-c-text-1);
}

.gr-title-context {
  font-size: var(--pc-fs-sm);
  font-weight: 600;
  color: var(--pc-muted);
}

.gr-card.gr-stage-picker {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  padding-block: 10px;
}

.gr-stage-heading {
  flex: none;
  font-size: var(--pc-fs-md) !important;
}

.gr-stage-controls {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.gr-stage-controls > .gr-clear-btn {
  flex: none;
  margin: 0;
  padding-inline: 6px;
  white-space: nowrap;
}

.gr-stage-trigger {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  min-height: 36px;
  padding: 4px 9px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  line-height: 1.35;
  text-align: start;
  cursor: pointer;
}

.gr-stage-trigger:hover,
.gr-stage-trigger[aria-expanded='true'] {
  border-color: var(--vp-c-brand-1);
}

.gr-stage-trigger:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.gr-stage-trigger-text {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 3px 8px;
  min-width: 0;
}

.gr-stage-chevron {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--pc-muted);
  transition: transform 0.16s var(--pc-ease);
}

.gr-stage-trigger[aria-expanded='true'] .gr-stage-chevron {
  transform: rotate(180deg);
}

.gr-wrap .gr-stage-menu {
  position: absolute;
  z-index: 10;
  inset-block-start: calc(100% + 4px);
  inset-inline: 0;
  max-height: min(21rem, 50vh);
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-md);
  list-style: none;
}

.gr-stage-menu > .gr-stage-option {
  display: grid;
  grid-template-columns: 14px minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  margin: 0;
  padding: 5px 7px;
  border-radius: var(--pc-r-sm);
  font-size: var(--pc-fs-sm);
  line-height: 1.35;
  cursor: pointer;
}

.gr-stage-option:hover,
.gr-stage-option.is-highlighted {
  background: var(--vp-c-bg-soft);
  box-shadow: inset 0 0 0 1px var(--pc-border-strong);
}

.gr-stage-option[aria-selected='true'] {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.gr-stage-check {
  font-weight: 700;
  text-align: center;
}

.gr-stage-name {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}

.gr-stage-name > strong {
  flex: none;
}

.gr-stage-name > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gr-stage-status {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  white-space: nowrap;
}

@media (max-width: 600px) {
  .gr-card.gr-stage-picker {
    flex-wrap: wrap;
  }

  .gr-stage-picker .gr-stage-controls {
    flex-basis: 100%;
  }
}

.gr-preview-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 12px;
  margin-top: 14px;
  padding: 8px 10px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg-soft);
}

.gr-preview-bar .gr-preview-label {
  margin: 0;
  font-size: var(--pc-fs-md);
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.gr-preview-toggle,
.gr-opening-toggle {
  padding: 5px 10px;
  border: 1px solid var(--pc-border-strong);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  line-height: 1.35;
  white-space: nowrap;
}

.gr-preview-toggle {
  margin-inline-start: auto;
}

.gr-opening-toggle {
  padding: 2px 7px;
  font-size: var(--pc-fs-xs);
}

.gr-preview-toggle:hover,
.gr-opening-toggle:hover,
.gr-boss-link:hover {
  color: var(--vp-c-brand-1);
}

.gr-preview-toggle:hover,
.gr-opening-toggle:hover {
  border-color: var(--vp-c-brand-1);
}

.gr-preview-toggle:focus-visible,
.gr-opening-toggle:focus-visible,
.gr-mon-card:focus-visible,
.gr-boss-link:focus-visible,
.gr-node-name:focus-visible,
.gr-ms-button:focus-visible,
.gr-stage-clear:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.gr-resource-tabs {
  max-width: 100%;
}

.gr-resource-tabs .pc-seg-btn {
  height: auto;
  min-height: 30px;
  padding: 4px 8px;
  line-height: 1.35;
  white-space: normal;
}

.gr-resource-tabs .pc-seg-btn.active {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.gr-resource-tabs .pc-seg-btn:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: -2px;
}

.gr-tab-update {
  display: inline-block;
  margin-inline-start: 3px;
  padding: 1px 4px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
  font-size: var(--pc-fs-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .gr-resource-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    width: 100%;
  }

  .gr-resource-tabs .pc-seg-btn {
    padding-inline: 3px;
    font-size: 11px;
    overflow-wrap: normal;
  }

  .gr-resource-tab-name,
  .gr-resource-tab-meta {
    display: block;
  }
}

.gr-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
}

.gr-kpi-grid.has-tower {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.gr-kpi-grid.has-elite {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

@media (max-width: 1200px) {
  .gr-kpi-grid.has-tower,
  .gr-kpi-grid.has-elite {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .gr-kpi-grid,
  .gr-kpi-grid.has-tower,
  .gr-kpi-grid.has-elite {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.gr-kpi-sub,
.gr-tower-badge {
  font-size: var(--pc-fs-xs);
  line-height: 1.35;
}

.gr-kpi-sub {
  color: var(--pc-muted);
  margin-top: 4px;
}

.gr-kpi-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}

.gr-tower-badge {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  border-radius: var(--pc-r-sm);
  padding: 2px 5px;
}

.gr-node-tower {
  margin-top: 4px;
}

.gr-ug-pending {
  color: var(--pc-muted);
  background: var(--vp-c-default-soft);
}

.gr-prerequisites > summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  list-style: none;
  cursor: pointer;
  font-size: var(--pc-fs-sm);
}

.gr-prerequisites > summary::-webkit-details-marker,
.gr-prerequisites[open] .gr-prereq-expand,
.gr-prerequisites:not([open]) .gr-prereq-collapse {
  display: none;
}

.gr-prereq-progress {
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.gr-prereq-toggle {
  margin-left: auto;
  color: var(--vp-c-brand-1);
  white-space: nowrap;
}

.gr-prereq-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-top: 12px;
  padding: 8px 10px;
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  font-size: var(--pc-fs-xs);
}

.gr-prereq-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.gr-prereq-action {
  padding: 3px 9px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), background 0.16s var(--pc-ease), color 0.16s var(--pc-ease);
}

.gr-prereq-action:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.gr-prereq-action.is-active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.gr-prereq-group-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin: 14px 0 6px;
}

.gr-prereq-group-head > h3 {
  margin: 0;
  font-size: var(--pc-fs-sm);
}

.gr-prereq-group-stat {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.gr-prereq-all-done {
  margin: 4px 0 8px;
  font-size: var(--pc-fs-xs);
  color: var(--pc-ok);
  font-weight: 600;
}

.gr-prereq-grid {
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
}

.gr-prereq-item {
  position: relative;
  display: flex;
}

.gr-prereq-card {
  width: 100%;
  justify-content: flex-start;
  padding: 10px 6px 8px;
  cursor: pointer;
  position: relative;
}

.gr-prereq-check {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1.5px solid var(--pc-border);
  background: var(--pc-surface);
  color: #fff;
  font-size: 11px;
  font-weight: 800;
  display: grid;
  place-items: center;
  line-height: 1;
  transition: background 0.16s var(--pc-ease), border-color 0.16s var(--pc-ease);
}

.gr-prereq-item.is-marked .gr-prereq-card {
  border-color: var(--pc-ok);
  background: color-mix(in srgb, var(--pc-ok-bg) 52%, var(--pc-card-bg));
}

.gr-prereq-item.is-marked .gr-prereq-check {
  border-color: var(--pc-ok);
  background: var(--pc-ok);
}

.gr-prereq-item.is-marked .gr-mon-sprite img {
  opacity: 0.85;
}

.gr-prereq-dex {
  position: absolute;
  top: 5px;
  left: 5px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--pc-muted);
  font-size: 11px;
  font-weight: 700;
  font-style: italic;
  font-family: Georgia, serif;
  display: grid;
  place-items: center;
  line-height: 1;
  cursor: pointer;
  opacity: 0.72;
  transition: opacity 0.16s var(--pc-ease), border-color 0.16s var(--pc-ease), color 0.16s var(--pc-ease);
}

.gr-prereq-dex:hover {
  opacity: 1;
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.gr-prereq-modes {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 3px;
  width: 100%;
  margin-top: auto;
  padding-top: 4px;
}

.gr-prereq-mode {
  padding: 1px 5px;
  border-radius: var(--pc-r-pill);
  font-size: 10.5px;
  line-height: 1.35;
  font-weight: 600;
  white-space: nowrap;
}

.gr-kpi {
  display: flex;
  flex-direction: column;
  justify-content: center;
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  box-shadow: var(--pc-shadow-xs);
  padding: 10px 14px;
}

.gr-kpi-lbl {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--pc-muted);
}

.gr-kpi-val {
  font-size: 21px;
  font-weight: 800;
  color: var(--vp-c-text-1);
  margin: 4px 0 0;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
}

.gr-kpi-delta {
  display: inline-block;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-ok);
  margin-left: 4px;
}

.gr-detail-panel {
  margin-top: 10px;
}

.gr-resource-choice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
  gap: 3px 6px;
}

.gr-resource-choice img {
  width: 26px;
  height: 26px;
  object-fit: contain;
  image-rendering: pixelated;
}

.gr-resource-summary {
  color: var(--pc-muted);
  font-size: var(--pc-fs-xs);
  font-variant-numeric: tabular-nums;
}

.gr-cavern-teams {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.gr-cavern-slot {
  padding: 8px;
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg-soft);
  border: 1px solid color-mix(in srgb, var(--pc-border) 70%, transparent);
}

.gr-cavern-slot.is-slot-updated {
  border-color: color-mix(in srgb, var(--pc-ok) 50%, var(--pc-border));
  background: color-mix(in srgb, var(--pc-ok-bg) 35%, var(--vp-c-bg-soft));
}

.gr-slot-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  font-size: var(--pc-fs-xs);
}

.gr-slot-label {
  font-weight: 700;
  color: var(--vp-c-text-2);
}

.gr-slot-stat {
  font-weight: 600;
  color: var(--vp-c-brand-1);
  font-variant-numeric: tabular-nums;
}

.gr-team-grid {
  display: grid;
  gap: 10px;
}

.gr-team-grid-ug {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.gr-team-grid-candy,
.gr-team-grid-six {
  grid-template-columns: repeat(6, minmax(0, 1fr));
}

.gr-team-grid-bloc {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

@media (max-width: 1100px) {
  .gr-cavern-teams {
    grid-template-columns: minmax(0, 1fr);
  }

  .gr-team-grid-candy,
  .gr-team-grid-six {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .gr-team-grid-bloc {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (max-width: 750px) {
  .gr-team-grid-bloc {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 540px) {
  .gr-team-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
}

.gr-mini-card {
  margin-top: 8px;
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  padding: 10px 12px;
}

.gr-card-updated {
  border-color: color-mix(in srgb, var(--pc-ok) 50%, var(--pc-border));
  background: color-mix(in srgb, var(--pc-ok-bg) 30%, var(--pc-surface));
}

.gr-mini-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-bottom: 10px;
  font-size: var(--pc-fs-sm);
}

.gr-upd-pill {
  padding: 1px 7px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.gr-mon-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.gr-mon-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  padding: 8px 5px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-card-bg);
  color: var(--vp-c-text-1);
  line-height: 1.25;
  text-align: center;
  transition: background 0.16s var(--pc-ease), border-color 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
}

.gr-mon-card:hover {
  background: var(--vp-c-bg-soft);
  border-color: var(--vp-c-brand-1);
  box-shadow: var(--pc-shadow-xs);
  color: var(--vp-c-brand-1);
}

.gr-mon-sprite {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border-radius: var(--pc-r-md);
  background: color-mix(in srgb, var(--vp-c-text-2) 7%, var(--vp-c-bg-soft));
}

.gr-mon-sprite img {
  width: 54px;
  height: 54px;
  object-fit: contain;
  image-rendering: pixelated;
}

.gr-mon-name {
  font-size: 13px;
  font-weight: 700;
}

.gr-mon-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 3px;
  margin-top: auto;
}

.gr-mon-card.gr-arrival {
  border-color: var(--pc-ok);
  background: color-mix(in srgb, var(--pc-ok-bg) 45%, var(--pc-card-bg));
}

.gr-mon-tag,
.gr-new-tag {
  padding: 2px 6px;
  border-radius: var(--pc-r-pill);
  font-size: 11px;
  font-weight: 700;
}

.gr-mon-tag {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-variant-numeric: tabular-nums;
}

.gr-new-tag {
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
}

.gr-replaced-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  width: 100%;
  margin-top: 6px;
  padding-top: 5px;
  border-top: 1px dashed var(--pc-border);
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
}

.gr-boss-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: none;
  border: none;
  padding: 0;
  color: var(--vp-c-text-1);
  cursor: pointer;
  text-align: left;
  min-width: 0;
}

.gr-boss-link img {
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  object-fit: contain;
  image-rendering: pixelated;
}

.gr-st-pill {
  font-size: var(--pc-fs-xs);
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.gr-st-pill.steady {
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
}

.gr-st-pill.partial {
  background: var(--pc-warn-bg);
  color: var(--pc-warn);
}

.gr-st-pill.stuck7,
.gr-st-pill.stuck6 {
  background: var(--vp-c-default-soft);
  color: var(--pc-muted);
}

.gr-mini-meta {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.gr-nav-btns {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.gr-step-btn {
  height: 32px;
  padding: 0 11px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--pc-shadow-xs);
  transition: border-color 0.16s var(--pc-ease), color 0.16s var(--pc-ease);
}

.gr-step-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.gr-stage-goal {
  display: grid;
  gap: 8px;
  margin-top: 10px;
}

.gr-clear-team {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
}

.gr-opening-clear {
  flex: 1 1 100%;
  margin-top: 4px;
}

.gr-stage-clear {
  scroll-margin-top: calc(var(--vp-nav-height) + 24px);
}

.gr-clear-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-bottom: 8px;
}

.gr-clear-head h3 {
  margin: 0;
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  line-height: 1.4;
}

.gr-win-rate {
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.gr-trace-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  margin-top: 10px;
  padding: 9px 12px;
  border-radius: var(--pc-r-md);
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 45%, var(--pc-border));
  background: var(--pc-surface);
  font-size: var(--pc-fs-sm);
}

.gr-trace-gates {
  flex-basis: 100%;
}

.gr-trace-chip {
  padding: 2px 9px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  font-size: var(--pc-fs-xs);
}

.gr-trace-impacts {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 5px;
  margin: 5px 0 0;
  padding: 0;
  list-style: none;
}

.gr-trace-impacts > li {
  margin: 0;
  line-height: 1.35;
}

.gr-impact-gain { color: var(--pc-ok); background: var(--pc-ok-bg); }
.gr-impact-dip { color: var(--pc-warn); background: var(--pc-warn-bg); }

.gr-clear-btn {
  margin-left: auto;
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-sm);
  padding: 3px 10px;
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  color: var(--pc-muted);
  transition: border-color 0.16s var(--pc-ease), color 0.16s var(--pc-ease);
}

.gr-clear-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.gr-sync-jump {
  padding: 3px 10px;
  border-radius: var(--pc-r-pill);
  border: 1px solid color-mix(in srgb, var(--pc-ok) 50%, var(--pc-border));
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  cursor: pointer;
}

.gr-unlock-tag {
  color: var(--vp-c-brand-1);
  font-weight: 600;
}

.gr-challenge-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: var(--pc-r-pill);
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 45%, var(--pc-border));
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
}

/* Horizontal track canvas */
.gr-scroll-frame {
  --rail: 132px;
  --node-width: 136px;
  position: relative;
  margin-top: 12px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  overflow: hidden;
  box-shadow: var(--pc-shadow-xs);
}

.gr-scroll-frame::before,
.gr-scroll-frame::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 36px;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s var(--pc-ease);
}

.gr-scroll-frame::before {
  left: var(--rail);
  background: linear-gradient(to right, var(--pc-surface), transparent);
}

.gr-scroll-frame::after {
  right: 0;
  background: linear-gradient(to left, var(--pc-surface), transparent);
}

.gr-scroll-frame.fade-left::before,
.gr-scroll-frame.fade-right::after {
  opacity: 1;
}

.gr-scroll-shell {
  overflow-x: auto;
  padding-bottom: 6px;
  cursor: grab;
}

.gr-scroll-shell.is-dragging {
  cursor: grabbing;
  user-select: none;
}

.gr-grid {
  display: grid;
  grid-template-columns: var(--rail) repeat(var(--cols), var(--node-width));
  grid-template-rows: auto repeat(var(--rows, 4), minmax(138px, auto));
  column-gap: 8px;
  row-gap: 10px;
  padding: 10px 18px 12px 0;
  width: max-content;
  align-items: stretch;
}

.gr-sticky-cell {
  position: sticky;
  left: 0;
  z-index: 7;
  background: var(--vp-c-bg);
  border-right: 1px solid var(--pc-border);
  padding: 6px 12px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.gr-corner {
  grid-column: 1;
  grid-row: 1;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
}

.gr-col-hd {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--vp-c-text-3);
  font-variant-numeric: tabular-nums;
}

.gr-rail-head {
  box-shadow: 4px 0 10px rgba(15, 23, 42, 0.04);
}

.gr-rail-title {
  font-size: var(--pc-fs-sm);
  font-weight: 800;
  color: var(--vp-c-text-1);
}

.gr-rail-sub {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  margin-top: 2px;
  line-height: 1.35;
}

.gr-rail-bg {
  border-radius: var(--pc-r-sm);
  z-index: 0;
  pointer-events: none;
}

.gr-rail-bg.track-gem { background: rgba(59, 130, 246, 0.055); }
.gr-rail-bg.track-rainbow { background: rgba(245, 158, 11, 0.065); }
.gr-rail-bg.track-spicy { background: rgba(239, 68, 68, 0.055); }
.gr-rail-bg.track-dry { background: rgba(99, 102, 241, 0.055); }
.gr-rail-bg.track-exp { background: var(--vp-c-brand-soft); }

.gr-node {
  position: relative;
  z-index: 2;
  background: var(--pc-surface);
  border: 1.5px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  padding: 10px 9px 11px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  text-align: center;
  cursor: pointer;
  box-shadow: var(--pc-shadow-xs);
  transition: transform 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease), opacity 0.16s var(--pc-ease), border-color 0.16s var(--pc-ease);
}

.gr-node.track-gem { border-color: rgba(59, 130, 246, 0.36); }
.gr-node.track-rainbow { border-color: rgba(245, 158, 11, 0.44); }
.gr-node.track-spicy { border-color: rgba(239, 68, 68, 0.36); }
.gr-node.track-dry { border-color: rgba(99, 102, 241, 0.36); }
.gr-node.track-exp { border-color: var(--vp-c-brand-soft); }
.gr-node.is-relevel { border-color: color-mix(in srgb, var(--pc-purple) 45%, transparent); }

.gr-node:hover {
  transform: translateY(-2px);
  box-shadow: var(--pc-shadow-sm);
}

.gr-node.is-match {
  border-width: 2px;
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 0 0 3px var(--vp-c-brand-soft);
  z-index: 3;
}

.gr-node.is-dim {
  opacity: 0.28;
}

.gr-node.has-ms {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--pc-warn) 45%, transparent);
}

.gr-node.is-selected {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 1px;
}

.gr-purposes {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
  width: 100%;
  margin-top: 8px;
  padding-top: 7px;
  border-top: 1px dashed color-mix(in srgb, var(--pc-border) 80%, transparent);
}

.gr-purpose {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 66px;
  padding: 2px 7px;
  border-radius: var(--pc-r-pill);
  font-size: var(--pc-fs-xs);
  line-height: 1.35;
  font-weight: 600;
}

.gr-purposes .gr-purpose {
  display: block;
  min-width: 0;
  max-width: 100%;
  padding: 1px 5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gr-node-focus {
  padding: 0 3px;
  border-radius: var(--pc-r-sm);
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  font-size: 9px;
  white-space: nowrap;
}

.gr-node-act:has(.gr-node-focus) {
  white-space: nowrap;
}

.gr-purpose-ug { color: var(--vp-c-indigo-1); background: var(--vp-c-indigo-soft); }
.gr-purpose-candy { color: var(--pc-purple); background: var(--pc-purple-bg); }
.gr-purpose-bloc { color: var(--pc-ok); background: var(--pc-ok-bg); }
.gr-purpose-open { color: var(--pc-warn); background: var(--pc-warn-bg); }
.gr-purpose-tower { color: var(--vp-c-brand-1); background: var(--vp-c-brand-soft); }
.gr-purpose-relevel { color: var(--pc-purple); background: var(--pc-purple-bg); }
.gr-purpose-elite { color: var(--vp-c-brand-1); background: var(--vp-c-brand-soft); }

.gr-node-top {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  position: relative;
}

.gr-seq {
  position: absolute;
  left: 1px;
  top: 0;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--vp-c-text-3);
  font-variant-numeric: tabular-nums;
}

.gr-sprite {
  width: 54px;
  height: 54px;
  padding: 3px;
  border-radius: 50%;
  background: var(--vp-c-bg-soft);
  object-fit: contain;
  image-rendering: pixelated;
}

.gr-node-name {
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  color: var(--vp-c-text-1);
  max-width: 100%;
  margin-top: 5px;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.gr-node-act {
  margin-top: 5px;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  padding: 2px 6px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  white-space: nowrap;
  border: 1px solid var(--pc-border);
  font-variant-numeric: tabular-nums;
}

.gr-ms-tag {
  margin-top: 4px;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  line-height: 1.3;
  color: var(--pc-warn);
  background: var(--pc-warn-bg);
  border-radius: var(--pc-r-sm);
  padding: 2px 6px;
  max-width: 100%;
  word-break: break-word;
}

.gr-ms-button:hover {
  background: var(--pc-warn);
  color: #fff;
}

@media (max-width: 540px) {
  .gr-card {
    padding: 12px;
  }

  .gr-scroll-frame {
    --rail: 94px;
    --node-width: 118px;
  }

  .gr-sticky-cell {
    padding-inline: 6px;
  }
}

/* === v7 Carryover, KPI Elite Card, Breakthroughs, Elite Harvest Drawer & Arceus Branch === */
.gr-carryover-panel {
  flex-basis: 100%;
  margin-top: 8px;
  padding: 10px 12px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
}

.gr-carryover-title {
  margin: 0 0 8px;
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.gr-carryover-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.gr-carryover-audit {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
}

.gr-kpi-unit {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--pc-muted);
  margin-inline-start: 4px;
}

.gr-kpi-jump {
  padding: 2px 8px;
  border: 1px solid var(--vp-c-brand-1);
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  cursor: pointer;
}

.gr-kpi-jump:hover {
  background: var(--vp-c-brand-1);
  color: #fff;
}

.gr-bt-strip {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg-soft);
}

.gr-bt-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin-bottom: 8px;
  font-size: var(--pc-fs-sm);
}

.gr-bt-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.gr-bt-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 6px 8px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-sm);
  background: var(--pc-surface);
  font-size: var(--pc-fs-xs);
}

.gr-bt-squad {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.gr-bt-outcome {
  margin-inline-start: auto;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: var(--pc-r-sm);
}

.gr-bt-outcome.is-ok {
  color: var(--pc-ok);
  background: var(--pc-ok-bg);
}

.gr-bt-outcome.is-miss {
  color: var(--pc-warn);
  background: var(--pc-warn-bg);
}

.gr-elite-drawer {
  scroll-margin-top: calc(var(--vp-nav-height) + 20px);
}

.gr-elite-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.gr-elite-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.gr-elite-count-pill {
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.gr-elite-focus-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-warn-bg);
  color: var(--pc-warn);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
}

.gr-elite-clear-focus {
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-weight: 700;
  padding: 0 2px;
}

.gr-elite-body {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gr-elite-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 8px 10px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg-soft);
}

.gr-elite-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.gr-odds-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.gr-elite-gem-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.gr-gem-pill {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  padding: 2px 7px;
  border-radius: var(--pc-r-pill);
  font-variant-numeric: tabular-nums;
}

.gr-elite-empty {
  margin: 4px 0;
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
}

.gr-elite-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
  gap: 10px;
}

@media (max-width: 640px) {
  .gr-elite-groups {
    grid-template-columns: minmax(0, 1fr);
  }
}

.gr-elite-group {
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gr-elite-group-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--pc-border);
}

.gr-league-head {
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}

.gr-league-roster,
.gr-elite-tier-summary {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
}

.gr-elite-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gr-elite-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 7px 9px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
}

.gr-elite-row-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.gr-elite-tier-badge {
  font-size: var(--pc-fs-xs);
  font-weight: 800;
  color: var(--vp-c-text-1);
}

.gr-elite-unlock-pill {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  padding: 1px 7px;
  border-radius: var(--pc-r-pill);
  color: var(--pc-purple);
  background: var(--pc-purple-bg);
}

.gr-elite-frame-pill,
.gr-elite-win-pill {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  padding: 1px 6px;
  border-radius: var(--pc-r-sm);
  color: var(--pc-muted);
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
}

.gr-odds-badge {
  margin-inline-start: auto;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  padding: 1px 7px;
  border-radius: var(--pc-r-sm);
  font-variant-numeric: tabular-nums;
}

.gr-odds-badge.is-high {
  color: var(--pc-ok);
  background: var(--pc-ok-bg);
}

.gr-odds-badge.is-mid {
  color: var(--pc-warn);
  background: var(--pc-warn-bg);
}

.gr-odds-badge.is-low {
  color: var(--vp-c-danger-1, #dc2626);
  background: var(--vp-c-danger-soft, rgba(220, 38, 38, 0.12));
}

.gr-elite-row-mid {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 8px;
}

.gr-elite-squad {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.gr-mini-mon {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 5px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-sm);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: 11px;
  cursor: pointer;
}

.gr-mini-mon:hover {
  border-color: var(--vp-c-brand-1);
}

.gr-mini-mon img {
  width: 20px;
  height: 20px;
  object-fit: contain;
  image-rendering: pixelated;
}

.gr-mini-mon em {
  font-style: normal;
  font-weight: 700;
  color: var(--vp-c-brand-1);
}

.gr-elite-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.gr-elite-link {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--vp-c-brand-1);
  text-decoration: none;
  white-space: nowrap;
}

.gr-elite-link:hover {
  text-decoration: underline;
}

.gr-node-elite-btn {
  margin-top: 4px;
  padding: 2px 6px;
  border: 1px solid var(--vp-c-brand-1);
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.3;
  cursor: pointer;
  max-width: 100%;
  word-break: break-word;
}

.gr-node-elite-btn:hover {
  background: var(--vp-c-brand-1);
  color: #fff;
}

.gr-arceus-branch > summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  list-style: none;
  cursor: pointer;
  font-size: var(--pc-fs-sm);
}

.gr-arceus-branch > summary::-webkit-details-marker,
.gr-arceus-branch[open] .gr-prereq-expand,
.gr-arceus-branch:not([open]) .gr-prereq-collapse {
  display: none;
}

.gr-arceus-tag {
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-purple-bg);
  color: var(--pc-purple);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
}

.gr-arceus-stat {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.gr-arceus-body {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gr-arceus-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.gr-arceus-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.gr-arceus-note {
  margin: 0;
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  line-height: 1.5;
}

/* v7 Chapter Picker, Before/After Toggle & Unified Vertical Execution Flow */
.gr-card.gr-stage-picker.is-v7-picker {
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  padding: 14px;
  border-color: var(--keyline);
  box-shadow: 0 2px 0 var(--keyline);
}
.gr-stage-picker .gr-stage-name > span { white-space: normal; overflow: visible; }
.gr-stage-picker .gr-stage-name { flex-wrap: wrap; }
.gr-stage-picker .gr-stage-status { white-space: normal; }

.gr-trail {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  align-items: end;
}
.gr-trail button {
  position: relative;
  display: grid;
  justify-items: center;
  align-content: end;
  min-width: 0;
  min-height: 50px;
  padding: 0 0 4px;
  font-size: var(--pc-fs-xs);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.gr-trail button:not(:last-child)::after {
  content: '';
  position: absolute;
  inset: auto auto 15px 50%;
  width: 100%;
  border-bottom: 3px dashed var(--keyline);
  pointer-events: none;
}
.gr-trail img { width: min(100%, 52px); height: auto; image-rendering: pixelated; }
.gr-trail span {
  position: relative;
  z-index: 1;
  width: 26px;
  line-height: 22px;
  border: 2px solid var(--keyline);
  background: var(--pc-surface);
  color: var(--vp-c-text-2);
  border-radius: 4px;
}
.gr-trail button:is(:hover, :focus-visible) span { border-color: var(--accent); }
.gr-trail button[aria-current] span {
  background: var(--ink);
  color: white;
  border-color: var(--ink);
  box-shadow: 0 3px 0 var(--trim);
}
.gr-itinerary {
  display: grid;
  grid-template-columns: 1fr 1.25fr 1fr;
  align-items: stretch;
  gap: 8px;
  font-size: var(--pc-fs-sm);
  line-height: 1.5;
}
.gr-itinerary > * {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: start;
  padding: 10px;
  gap: 4px;
  border-radius: 5px;
}
.gr-itinerary strong { color: var(--accent); font-size: var(--pc-fs-xs); }
.gr-entry-state { font-size: var(--pc-fs-xs); font-variant-numeric: tabular-nums; }
.gr-neighbor { color: var(--vp-c-text-2); }
.gr-neighbor:hover { color: var(--accent); text-decoration: underline; }
.gr-current-action { background: var(--tint); font-weight: 700; }
.gr-current-action button {
  margin-top: auto;
  font-size: var(--pc-fs-xs);
  padding: 6px 10px;
  min-height: 36px;
  border-radius: 4px;
  color: white;
  background: var(--ink);
  box-shadow: inset 0 -2px var(--stamp);
}
.gr-current-action button:hover { background: var(--stamp); }
@media (max-width: 700px) {
  .gr-card.gr-stage-picker.is-v7-picker { padding: 10px; gap: 8px; }
  .gr-stage-picker .gr-stage-controls { flex-basis: 100%; }
  .gr-itinerary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .gr-itinerary > * { padding: 6px; }
  .gr-current-action { grid-column: 1 / -1; grid-row: 1; }
  .gr-current-action button { width: 100%; min-height: 40px; }
  .gr-trail span { width: 24px; }
}
@media (prefers-reduced-motion: reduce) {
  .gr-wrap * { transition: none !important; }
}

.gr-stage-picker-row {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  flex-wrap: wrap;
}

.gr-chapter-delta-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  padding-top: 8px;
  border-top: 1px dashed var(--keyline);
}
.gr-chapter-delta-bar .gr-delta-chip {
  background: none;
  border: none;
  padding: 0;
  font-size: var(--pc-fs-xs);
}

.gr-delta-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.gr-delta-chip.is-ok {
  color: var(--pc-ok);
  background: var(--pc-ok-bg);
  border-color: color-mix(in srgb, var(--pc-ok) 35%, var(--pc-border));
}

.gr-delta-chip.is-brand {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  border-color: color-mix(in srgb, var(--vp-c-brand-1) 35%, var(--pc-border));
}

.gr-delta-chip.is-warn {
  color: var(--pc-warn);
  background: var(--pc-warn-bg);
  border-color: color-mix(in srgb, var(--pc-warn) 35%, var(--pc-border));
}

.gr-snap-toggle {
  flex: none;
}

.gr-baseline-cta {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gr-baseline-summary {
  margin: 0;
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
  line-height: 1.55;
}

.gr-flow-primary-btn {
  padding: 6px 14px;
  border: 1px solid var(--vp-c-brand-1);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-brand-1);
  color: #fff;
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  cursor: pointer;
  transition: opacity 0.16s var(--pc-ease);
}

.gr-flow-primary-btn:hover {
  opacity: 0.9;
}

.gr-flow-card {
  scroll-margin-top: calc(var(--vp-nav-height) + 56px);
}

.gr-flow-count {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.gr-wrap .gr-flow-list {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.gr-flow-item {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  gap: 10px;
  margin: 0;
  padding-bottom: 12px;
}

.gr-flow-item:last-child {
  padding-bottom: 0;
}

.gr-flow-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.gr-flow-num {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--pc-fs-xs);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  border: 1.5px solid var(--pc-border-strong);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  flex: none;
}

.gr-flow-item.is-unlock_battle .gr-flow-num {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #fff;
}

.gr-flow-item.is-battle_wave .gr-flow-num {
  background: var(--pc-warn-bg);
  border-color: color-mix(in srgb, var(--pc-warn) 50%, var(--pc-border));
  color: var(--pc-warn);
}

.gr-flow-item.is-training_wave .gr-flow-num {
  background: var(--vp-c-brand-soft);
  border-color: color-mix(in srgb, var(--vp-c-brand-1) 45%, var(--pc-border));
  color: var(--vp-c-brand-1);
}

.gr-flow-item.is-ug_action .gr-flow-num {
  background: var(--vp-c-indigo-soft);
  border-color: color-mix(in srgb, var(--vp-c-indigo-1) 45%, var(--pc-border));
  color: var(--vp-c-indigo-1);
}

.gr-flow-item.is-milestone .gr-flow-num {
  background: var(--pc-ok-bg);
  border-color: color-mix(in srgb, var(--pc-ok) 45%, var(--pc-border));
  color: var(--pc-ok);
}

.gr-flow-line {
  width: 2px;
  flex: 1;
  margin-top: 4px;
  min-height: 14px;
  background: var(--pc-border);
  border-radius: 2px;
}

.gr-step-box {
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.gr-step-battle.is-pre {
  border-color: color-mix(in srgb, var(--pc-warn) 50%, var(--pc-border));
  background: color-mix(in srgb, var(--pc-warn-bg) 35%, var(--pc-surface));
}

.gr-step-unlock {
  border-color: color-mix(in srgb, var(--vp-c-brand-1) 55%, var(--pc-border));
  background: color-mix(in srgb, var(--vp-c-brand-soft) 45%, var(--pc-surface));
}

.gr-step-ug {
  border-color: color-mix(in srgb, var(--vp-c-indigo-1) 45%, var(--pc-border));
  background: color-mix(in srgb, var(--vp-c-indigo-soft) 35%, var(--pc-surface));
}

.gr-step-milestone {
  border-color: color-mix(in srgb, var(--pc-ok) 45%, var(--pc-border));
  background: color-mix(in srgb, var(--pc-ok-bg) 40%, var(--pc-surface));
}

.gr-step-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.gr-step-kind {
  font-size: var(--pc-fs-xs);
  font-weight: 800;
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  white-space: nowrap;
}

.gr-step-kind.is-battle { color: var(--pc-warn); background: var(--pc-warn-bg); }
.gr-step-kind.is-unlock { color: #fff; background: var(--vp-c-brand-1); }
.gr-step-kind.is-train { color: var(--vp-c-brand-1); background: var(--vp-c-brand-soft); }
.gr-step-kind.is-ug { color: var(--vp-c-indigo-1); background: var(--vp-c-indigo-soft); }
.gr-step-kind.is-ms { color: var(--pc-ok); background: var(--pc-ok-bg); }

.gr-step-title {
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-1);
}

.gr-step-gem-total {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  padding: 1px 7px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
  white-space: nowrap;
}

.gr-step-ms-badge {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
}

.gr-step-cost-pill {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-warn-bg);
  color: var(--pc-warn);
  font-variant-numeric: tabular-nums;
}

.gr-step-expand-btn {
  margin-inline-start: auto;
  padding: 3px 9px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.gr-step-expand-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.gr-step-gems,
.gr-wave-preview-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.gr-wave-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  cursor: pointer;
}

.gr-wave-chip:hover {
  border-color: var(--vp-c-brand-1);
}

.gr-wave-chip img {
  width: 20px;
  height: 20px;
  object-fit: contain;
  image-rendering: pixelated;
}

.gr-odds-dot {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.gr-odds-dot.is-high { color: var(--pc-ok); }
.gr-odds-dot.is-mid { color: var(--pc-warn); }
.gr-odds-dot.is-low { color: var(--vp-c-danger-1, #dc2626); }

.gr-wave-chip-gem {
  font-size: 11px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: var(--pc-r-pill);
}

.gr-wave-chip-frame {
  font-size: 11px;
  color: var(--pc-muted);
}

.gr-wave-detail {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--pc-border);
}

.gr-wave-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}

.gr-wave-rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.gr-boss-link-sm {
  font-size: var(--pc-fs-xs);
}

.gr-boss-link-sm img {
  width: 24px;
  height: 24px;
}

.gr-unlock-grid {
  margin-top: 2px;
}

.gr-track-pill {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  white-space: nowrap;
}

.gr-train-cards {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 6px;
}

.gr-train-arrow {
  align-self: center;
  font-size: var(--pc-fs-sm);
  font-weight: 800;
  color: var(--vp-c-text-3);
  user-select: none;
}

.gr-flow-node {
  width: 146px;
  padding: 8px 8px 9px;
  border: 1.5px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 3px;
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease), opacity 0.16s var(--pc-ease);
}

.gr-flow-node.track-gem { border-top: 3px solid #3b82f6; }
.gr-flow-node.track-rainbow { border-top: 3px solid #f59e0b; }
.gr-flow-node.track-spicy { border-top: 3px solid #ef4444; }
.gr-flow-node.track-dry { border-top: 3px solid #6366f1; }
.gr-flow-node.track-exp { border-top: 3px solid var(--vp-c-brand-1); }

.gr-flow-node.is-match,
.gr-flow-node.is-selected {
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 0 0 2px var(--vp-c-brand-soft);
}

.gr-flow-node.is-dim {
  opacity: 0.45;
}

.gr-flow-node-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}

.gr-flow-node-order {
  position: absolute;
  left: 0;
  top: 0;
  font-size: 10px;
  font-weight: 800;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.gr-flow-node-icon {
  position: absolute;
  right: 0;
  top: 0;
  font-size: 12px;
}

.gr-flow-sprite {
  width: 44px;
  height: 44px;
  padding: 2px;
  border-radius: 50%;
  background: var(--vp-c-bg-soft);
  object-fit: contain;
  image-rendering: pixelated;
}

.gr-flow-node-name {
  font-size: var(--pc-fs-xs);
  line-height: 1.25;
  color: var(--vp-c-text-1);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gr-relevel-pill {
  font-size: 10px;
  line-height: 1.3;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.gr-node-inline-ms {
  margin-top: 2px;
  font-size: 10px;
  padding: 1px 6px;
}

.gr-inline-ms-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 4px;
}

.gr-flow-impact-box {
  margin-top: 4px;
  padding: 8px 10px;
  border-radius: var(--pc-r-sm);
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 40%, var(--pc-border));
  background: var(--vp-c-bg-soft);
}

.gr-flow-impact-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--pc-fs-xs);
}

.gr-ug-slot-detail {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.gr-bt-borrow-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.gr-chapter-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--pc-border);
}

.gr-chapter-nav-btn {
  padding: 6px 12px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  cursor: pointer;
}

.gr-chapter-nav-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.gr-chapter-nav-btn.is-next {
  border-color: color-mix(in srgb, var(--vp-c-brand-1) 50%, var(--pc-border));
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

@media (max-width: 640px) {
  .gr-flow-item {
    grid-template-columns: 24px minmax(0, 1fr);
    gap: 8px;
  }

  .gr-flow-num {
    width: 22px;
    height: 22px;
  }

  .gr-flow-node {
    width: calc(50% - 10px);
    min-width: 128px;
  }

  .gr-train-arrow {
    display: none;
  }
}
</style>
