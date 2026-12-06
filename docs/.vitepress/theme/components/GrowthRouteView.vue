<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';
import growthRouteData from '../../data/growth-route.json';
import metaData from '../../data/meta.json';
import pokemonIndex from '../../data/pokemon-index.json';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { getTypeTextColor } from '../utils/typeColor';

const { isEn, pokeName, typeName, localePath } = useLocale();

const FORM_SPRITE_ID: Record<number, number> = {
  38601: 10001, 38602: 10002, 38603: 10003,
  49201: 10006, 48701: 10007,
  47901: 10008, 47902: 10009, 47903: 10010, 47904: 10011, 47905: 10012,
  64801: 10018, 64101: 10019, 64201: 10020, 64501: 10021, 64601: 10022, 64602: 10023
};

interface NodeKpi {
  ugDailyShards: number;
  ugDailyRealShards?: number;
  candyDailyXp: number;
  blocDailyCubes: number;
  blocDailyRainbow: number;
  blocSteadyR5Count: number;
  towerAvgFloor?: number | null;
  towerWeeklyBp?: number;
  towerEggs?: number;
  bpWeeklyCubes?: number;
  bpWeeklyCandy?: number;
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
  floor: 350 | 500;
  achieved: boolean;
  atUid: string | null;
  atCol: number | null;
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
  kpi?: NodeKpi | null;
  expKind?: 'rank_relevel' | 'tower_level' | 'elite_level' | 'bench_level';
  backfill?: boolean;
  benchJointAction?: boolean;
  forGate?: number;
  afterGemUid?: string;
  targetRank?: number;
  rankLabel?: string;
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
  swapCount: number;
}

const data = growthRouteData as any;
const isV5 = data.schemaVersion >= 5;
const isV6 = data.schemaVersion >= 6;
const prerequisites = data.prerequisites as Prerequisites | undefined;
const PREREQ_STORAGE_KEY = 'pco-growth-prereq-lv100-v1';
const markedPrereqIds = ref<Set<number>>(new Set());
const hideMarkedPrereq = ref(false);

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
  } catch {
    // ignore storage errors in private mode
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
const previewExpanded = ref(true);
const openingClearExpanded = ref(false);
const activeStageKey = ref<string>('opening'); // 'opening' | 'all' | stage.key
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

function impactBadge(tag: ImpactTag): { kind: string; label: string } {
  switch (tag.kind) {
    case 'gate': {
      const name = monDisplayName(tag.key, tag.nameZh);
      return { kind: 'elite', label: isEn.value ? `Unlock · ${name}` : `解锁·${name}` };
    }
    case 'bloc_r5':
    case 'bloc_push': {
      const name = monDisplayName(tag.key, tag.nameZh);
      const reached = tag.kind === 'bloc_r5';
      const status = isEn.value ? (reached ? 'R5' : 'Push') : (reached ? '稳5阶' : '冲5阶');
      return { kind: 'bloc', label: isEn.value ? `${name} · ${status}` : `${name}·${status}` };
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

function nodeBadges(node: TrackNode) {
  if (node.expKind === 'elite_level' && node.forGate != null) {
    const name = monDisplayName(node.forGate, forms.get(node.forGate)?.nameZh);
    return [{ kind: 'elite', label: isEn.value ? `Elite · ${name}` : `精英·${name}` }];
  }
  if (node.expKind === 'bench_level') {
    return [{ kind: 'relevel', label: isEn.value ? 'Bench Lv.100' : '替补练满' }];
  }
  if (node.impactTags) {
    const base = node.impactTags.slice(0, 2).map(impactBadge);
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
const openingGate = gateEntries.find(gate => gate.opening)!;
const clearTastePcts = ['', '+10.0%', '+13.4%', '+16.2%', '+18.4%', '+20.0%'];

function eliteLabel(tier: number) {
  return `${isEn.value ? 'Elite' : '精英'} ${['I', 'II', 'III', 'IV'][tier - 1]}`;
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

const openingClearTeam = computed(() => openingGate.members.map(member => ({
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
  })))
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
      swapCount: items.reduce((s, i) => s + i.swapCount, 0)
    });
    prevEnd = endCol;
  });
  const lastNode = allTrackNodes.at(-1);
  if (isV5 && lastNode && maxCol > prevEnd) {
    stages.push({
      key: 'endgame', startCol: prevEnd + 1, endCol: maxCol, endNode: lastNode,
      milestoneNodeUids: new Set(allTrackNodes.filter(node => node.col === maxCol).map(node => node.uid)),
      numbers: [], unlockIds: [], r5BossIds: [], towerFloors: [], ugFloors: [], swapCount: 0
    });
  }
}

function stageR5Label(ids: number[]) {
  if (ids.length === 1) return `${monDisplayName(ids[0])} R5`;
  return isEn.value ? `${ids.length} bosses at R5` : `${ids.length} 只首领 R5`;
}

function stageTitleText(stage: RouteStage, detailed = false) {
  const parts: string[] = [];
  if (stage.r5BossIds.length) {
    parts.push(detailed ? stage.r5BossIds.map(id => `${monDisplayName(id)} R5`).join(', ') : stageR5Label(stage.r5BossIds));
  }
  if (stage.unlockIds.length) {
    const forms = !detailed && stage.unlockIds.length > 1
      ? (isEn.value ? `${stage.unlockIds.length} forms` : `${stage.unlockIds.length} 个形态`)
      : stage.unlockIds.map(id => monDisplayName(id)).join(', ');
    parts.push(isEn.value ? `Unlock ${forms}` : `解锁 ${forms}`);
  }
  if (stage.numbers.length && stage.ugFloors.length) parts.push(ugLabel(stage.ugFloors));
  return parts.join(' · ');
}

function stageLabel(stage: RouteStage) {
  if (stage.numbers.length) return checkpointLabel(stage.numbers[0], stage.numbers.at(-1)!);
  if (stage.ugFloors.length) return ugLabel(stage.ugFloors);
  if (stage.towerFloors.length) return towerLabel(stage.towerFloors);
  return isEn.value ? 'Further Training' : '后续养成';
}

const stageChoices = computed(() => [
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
]);

const activeStageChoice = computed(() => stageChoices.value.find(stage => stage.key === activeStageKey.value)!);
const activeStageLabel = computed(() => activeStageChoice.value.label);
const resourceHeading = computed(() => {
  let label = activeStageLabel.value;
  if (selectedStep.value) {
    label = stepLabel(selectedStep.value);
  } else if (activeStageKey.value === 'opening') {
    label = isEn.value ? 'Initial Node' : '初始节点';
  }
  return isEn.value ? `${label} — Resource Yields` : `${label}——副本收益`;
});

const viewedStage = computed<RouteStage | null>(() => {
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
    const pair = gate.members.find(member => member.id === build.id)!.pair;
    return { id: build.id, training: clearTraining(build.r, taste, pair) };
  });
  return { clear, team };
}));

// Active progress node driving Top KPIs & Resource Mode Squads
const activeProgressNode = computed<TrackNode | null>(() => {
  if (selectedStep.value) return selectedStep.value;
  if (activeStageKey.value === 'opening') return null;
  if (activeStageKey.value === 'all') return allTrackNodes[allTrackNodes.length - 1] ?? null;
  return viewedStage.value?.endNode ?? null;
});

const ugMilestoneStatus = computed(() => ugMilestones.map(milestone => ({
  floor: milestone.floor,
  reached: milestone.achieved && milestone.atCol != null && milestone.atCol <= (activeProgressNode.value?.col ?? 0)
})));

const weekendCount = data.baseline.blocDetails.filter((boss: any) => boss.weekendR5Pct >= 80).length;
const formatXp = (xp: number) => (isEn.value ? `${(xp / 1e6).toFixed(2)}M` : `${(xp / 1e4).toFixed(0)}万`);

// Live progress snapshot: updates ALL 4 KPIs + all 3 resource modes (with Underground paired by cavern)
const progressSnapshot = computed(() => {
  const activeNode = activeProgressNode.value;
  const activeCol = activeNode?.col ?? 0;
  const isInitial = activeNode === null;
  const isFullSnapshot = activeStageKey.value === 'all' && !selectedStep.value;
  const stageMilestones = selectedStep.value ? null : viewedStage.value?.milestoneNodeUids;
  const includesNode = (node: TrackNode) =>
    node.col < activeCol || node.uid === activeNode?.uid ||
    (node.col === activeCol && (isFullSnapshot || stageMilestones?.has(node.uid)));

  // 1. Live KPIs (from node.kpi when available, falling back to baseline)
  const baseKpi: NodeKpi = {
    ugDailyShards: data.baseline.ugTotalDailyShards,
    ugDailyRealShards: data.baseline.ugDailyRealShards,
    candyDailyXp: data.baseline.candyAvgDailyXp,
    blocDailyCubes: data.baseline.blocAvgDailyCubes,
    blocDailyRainbow: data.baseline.blocAvgDailyRainbow,
    blocSteadyR5Count: data.baseline.blocSteadyR5Count,
    towerAvgFloor: data.baseline.towerAvgFloor,
    towerWeeklyBp: data.baseline.towerWeeklyBp,
    towerEggs: data.baseline.towerEggs
  };
  const nodeKpi = activeNode?.kpi ?? baseKpi;
  const kpi = isFullSnapshot ? {
    ...nodeKpi,
    blocSteadyR5Count: allTrackNodes.reduce((count, node) =>
      Math.max(count, node.kpi?.blocSteadyR5Count ?? 0), baseKpi.blocSteadyR5Count)
  } : nodeKpi;
  const realShards = kpi.ugDailyRealShards ?? (data.schemaVersion === 4
    ? Math.round((kpi.ugDailyShards / Math.max(1, baseKpi.ugDailyShards)) * 197)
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

  // 3. Clone baseline teams for all 3 modes (v6 drives live yields/floors/lineups directly from stageSnapshots!)
  const stageSnapshots: any[] = data.stageSnapshots ?? [];
  const activeStageSnap = !isInitial && stageSnapshots.length
    ? (isFullSnapshot
        ? stageSnapshots[stageSnapshots.length - 1]
        : [...stageSnapshots].reverse().find((s: any) => s.col <= activeCol) ?? stageSnapshots[0])
    : null;

  const ugBaseBySlot = new Map<number, any>();
  data.baseline.ugDetails.forEach((u: any, idx: number) => ugBaseBySlot.set(u.slot ?? idx, u));

  const ug = activeStageSnap?.ugDetails?.length
    ? activeStageSnap.ugDetails.map((snapU: any, idx: number) => {
        const baseU = ugBaseBySlot.get(snapU.slot ?? idx) ?? data.baseline.ugDetails[idx];
        const openingIds = (baseU?.team ?? []).map((m: any) => m.id) as number[];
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
  const candy = data.baseline.candyDetails.map((c: any) => {
    const openingIds = c.team.map((m: any) => m.id) as number[];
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
  const bloc = data.baseline.blocDetails.map((b: any) => {
    const openingIds = b.team.map((m: any) => m.id) as number[];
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
    // Annotate which clear introduced newly unlocked forms in the active snapshot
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
        isNew: !isInitial && !openSet.has(id),
        training
      };
    });
    const replaced = isInitial ? [] : openingIds.filter(id => !curSet.has(id));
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

const towerDelta = computed(() => {
  const { kpi, baseKpi } = progressSnapshot.value;
  return kpi.towerAvgFloor != null && baseKpi.towerAvgFloor != null
    ? kpi.towerAvgFloor - baseKpi.towerAvgFloor
    : 0;
});

function bpConversion(kpi: NodeKpi) {
  const parts: string[] = [];
  if (kpi.bpWeeklyCubes != null) {
    parts.push(isEn.value ? `${kpi.bpWeeklyCubes} mono blocks` : `${kpi.bpWeeklyCubes} 颗单色方块`);
  }
  if (kpi.bpWeeklyCandy != null) {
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

// Local compact 4-track layout for the currently viewed Stage (or full route if 'all')
// Packs each track densely left-to-right while strictly preserving mono > same-stage rainbow
const trackLayout = computed(() => {
  const stage = viewedStage.value;
  const isFull = activeStageKey.value === 'all';
  const minCol = stage ? stage.startCol : 1;
  const maxLocalCol = stage ? stage.endCol : maxCol;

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
    // Pack each track compactly left-to-right; keep mono strictly right of same-stage rainbow open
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
      title: isEn.value ? 'EXP & Re-level Track' : '经验练级线',
      sub: isEn.value ? 'Rank Re-level · Tower Roster' + (isV5 ? ' · Elite Prep' : '')
        : '升阶重练 · 对战塔扩充' + (isV5 ? ' · 精英备战' : ''),
      nodes: localExpNodes
    });
  }

  const tracks = allConfigs.filter(track => isFull || track.key === 'exp' || track.nodes.length > 0);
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
  document.getElementById('resource-squads')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

async function focusStageClear(form: number) {
  const stage = stages.find(stage => stage.unlockIds.includes(form))!;
  if (activeStageKey.value !== stage.key) await selectStage(stage.key);
  const target = document.getElementById(`growth-clear-${form}`)!;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start', behavior: 'smooth' });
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
    // ignore invalid storage payload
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
    <aside class="gr-eligibility">
      <div>
        <strong>{{ isEn ? 'Requirements' : '适用条件' }}</strong> ·
        {{ isEn
          ? 'Lv. 100 · Non-Shiny · No Taste · Standard Legendaries +'
          : '以 Lv.100、非异色、无口味队伍开局，已持有常规传说与' }}
        <template v-for="(form, index) in openingForms" :key="form">
          {{ index ? (isEn ? ', ' : '、') : '' }}{{ monDisplayName(form) }}
        </template>
        <button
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
      <nav class="gr-related-links" :aria-label="isEn ? 'Related guides' : '相关指南'">
        <a :href="withBase(localePath('/guide/shiny-priority'))">{{ isEn ? 'Shiny Picks' : '异色推荐' }}</a>
        <span aria-hidden="true">·</span>
        <a :href="withBase(localePath('/guide/legendary-challenges'))">{{ isEn ? 'Legendary Challenges' : '神兽挑战' }}</a>
        <span aria-hidden="true">·</span>
        <a :href="withBase(localePath('/guide/legendary-route'))">{{ isEn ? 'Zero-to-All Legendaries' : '从零神兽' }}</a>
      </nav>
      <section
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
    </aside>

    <details v-if="prerequisites" class="gr-card gr-prerequisites">
      <summary>
        <strong>{{ isEn ? 'Route Prerequisite: Lv. 100 Roster' : '路线开启前提：Lv.100 必备阵容' }}</strong>
        <span>
          {{ isEn
            ? `Train ${prerequisites.regularCount} regular Pokémon to Lv. 100. Catch ${prerequisites.legendCount + prerequisites.benchLegendCount} at Lv. 100 (${prerequisites.legendCount} starters, ${prerequisites.benchLegendCount} Battle Tower reserves).`
            : `先练满 ${prerequisites.regularCount} 只常规宝可梦。实捕即 Lv.100 的传说与形态共 ${prerequisites.legendCount + prerequisites.benchLegendCount} 只（${prerequisites.legendCount} 只上阵、${prerequisites.benchLegendCount} 只对战塔板凳）。` }}
        </span>
        <span v-if="markedTotalCount > 0" class="gr-prereq-progress">
          {{ isEn
            ? `Lv. 100 Marked: ${markedRegularCount}/${prerequisites.regularCount} Regular`
            : `已标满级：${markedRegularCount}/${prerequisites.regularCount} 常规` }}<template v-if="markedTotalCount > markedRegularCount">
            {{ isEn ? ` · ${markedTotalCount}/${prereqTotalCount} Total` : ` · 总 ${markedTotalCount}/${prereqTotalCount}` }}
          </template>
        </span>
        <span class="gr-prereq-toggle gr-prereq-expand">{{ isEn ? 'Expand ▾' : '展开 ▾' }}</span>
        <span class="gr-prereq-toggle gr-prereq-collapse">{{ isEn ? 'Collapse ▴' : '收起 ▴' }}</span>
      </summary>
      <div class="gr-prereq-toolbar">
        <div class="gr-prereq-actions">
          <button
            type="button"
            class="gr-prereq-action"
            :class="{ 'is-active': hideMarkedPrereq }"
            :aria-pressed="hideMarkedPrereq"
            @click="hideMarkedPrereq = !hideMarkedPrereq"
          >
            {{ isEn ? 'Hide Marked' : '仅看未练' }}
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

    <section class="gr-card gr-stage-picker">
      <h2 id="growth-milestones" class="gr-title gr-stage-heading">{{ isEn ? 'Milestones' : '养成节点' }}</h2>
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
            <span v-if="activeStageChoice.status" class="gr-stage-status">{{ activeStageChoice.status }}</span>
          </span>
          <svg class="gr-stage-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button
          v-if="!progressSnapshot.isInitial"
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
    </section>

    <section id="resource-squads" class="gr-card gr-base-card">
      <h2 class="gr-title">{{ resourceHeading }}</h2>

      <div class="gr-kpi-grid" :class="{ 'has-tower': progressSnapshot.kpi.towerAvgFloor != null }">
        <div class="gr-kpi">
          <div class="gr-kpi-lbl">{{ isEn ? 'Daily Shard-Equiv' : '地下日等效碎片' }}</div>
          <div class="gr-kpi-val">
            {{ progressSnapshot.kpi.ugDailyShards.toLocaleString() }}
            <span v-if="progressSnapshot.kpi.ugDailyShards > progressSnapshot.baseKpi.ugDailyShards" class="gr-kpi-delta">
              +{{ (progressSnapshot.kpi.ugDailyShards - progressSnapshot.baseKpi.ugDailyShards).toLocaleString() }}
            </span>
          </div>
          <div v-if="progressSnapshot.realShards != null" class="gr-kpi-sub">
            {{ progressSnapshot.kpi.ugDailyRealShards == null ? '≈' : '' }}{{ progressSnapshot.realShards.toLocaleString(isEn ? 'en-US' : 'zh-CN', { maximumFractionDigits: 1 }) }}
            {{ isEn ? 'actual shards/day' : '真实碎片/日' }}
          </div>
          <div v-if="ugMilestoneStatus.length" class="gr-kpi-badges">
            <span
              v-for="milestone in ugMilestoneStatus"
              :key="milestone.floor"
              class="gr-tower-badge"
              :class="{ 'gr-ug-pending': !milestone.reached }"
            >{{ milestone.floor }}F · {{ milestone.reached ? (isEn ? 'Reached' : '已达成') : (isEn ? 'Pending' : '未达成') }}</span>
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
          </template>
        </div>
      </div>
    </section>

    <section class="gr-card">
      <div class="gr-section-head">
        <h2 class="gr-title">
          {{ isEn ? 'Training Order' : '养成顺序' }}
          <span class="gr-title-context">· {{ activeStageLabel }}</span>
        </h2>
        <div class="gr-nav-btns">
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
        </div>
      </div>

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
        <button type="button" class="gr-sync-jump" @click="scrollToYields">
          ↑ {{ isEn ? 'View Yields' : '查看收益' }}
        </button>
        <button type="button" class="gr-clear-btn" @click="clearStep">
          ✕ {{ isEn ? 'Clear node' : '取消单点选中' }}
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
                    'has-ms': node.milestones.length > 0 || node.clears.length > 0 || towerFloorsByUid.has(node.uid) || ugFloorsByUid.has(node.uid),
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
                <span v-if="towerFloorsByUid.has(node.uid)" class="gr-tower-badge gr-node-tower">
                  {{ towerLabel(towerFloorsByUid.get(node.uid)!) }}
                </span>
                <span v-if="ugFloorsByUid.has(node.uid)" class="gr-tower-badge gr-node-tower">
                  {{ ugLabel(ugFloorsByUid.get(node.uid)!) }}
                </span>
              </div>
            </template>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.gr-eligibility {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 16px;
  padding: 8px 12px;
  background: var(--vp-c-brand-soft);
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
  gap: 16px;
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
  scroll-margin-top: calc(var(--vp-nav-height) + 24px);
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

@media (max-width: 1200px) {
  .gr-kpi-grid.has-tower {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .gr-kpi-grid,
  .gr-kpi-grid.has-tower {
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
  background: var(--pc-surface);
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
  padding: 2px 9px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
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
</style>
