<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import snowballData from '../../data/snowball.json';
import pokedexFull from '../../data/pokedex-full.json';
import challengesData from '../../data/legend-challenges.json';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { routeJapanese, jaSpawnCondition } from '../utils/ja-route.mjs';
import { pokemonSpriteUrl } from '../utils/sprite';
import PokemonSlot from './PokemonSlot.vue';
import TeamAvatarStrip from './TeamAvatarStrip.vue';

const { isEn, t, tf, localePath, pokeName, regionName } = useLocale();
const { jaSpawnPlace, jaRouteTerm } = routeJapanese(useDomainI18n().trTerm);

type LegendSpawnInfo = {
  place: string;
  placeEn?: string;
  roamChapters?: string;
  roamChaptersEn?: string;
  env: string;
  envEn?: string;
  cond: string;
  condEn?: string;
  elite: string;
};

const legendInfoMap = new Map<number, LegendSpawnInfo & { num: number }>();
for (const entry of (pokedexFull as { list?: { id: number; num: number; legendInfo?: LegendSpawnInfo | null }[] }).list || []) {
  if (entry.legendInfo) {
    legendInfoMap.set(entry.id, { ...entry.legendInfo, num: entry.num });
  }
}

function getSpawnInfo(foeId: number): LegendSpawnInfo | null {
  return legendInfoMap.get(foeId) || null;
}

function spawnPlace(info: LegendSpawnInfo) {
  return t(info.place, info.placeEn || info.place, jaSpawnPlace(info.place));
}
function spawnRoam(info: LegendSpawnInfo) {
  return isEn.value ? info.roamChaptersEn || info.roamChapters : info.roamChapters;
}
function spawnEnv(info: LegendSpawnInfo) {
  return t(info.env, info.envEn || info.env, jaRouteTerm(info.env));
}
function spawnCond(info: LegendSpawnInfo) {
  return t(info.cond, info.condEn || info.cond, jaSpawnCondition(info.cond, info.condEn));
}

function hasEnvLimit(info: LegendSpawnInfo | null): boolean {
  return Boolean(info?.env && info.env !== '无特殊限制');
}

function hasCondLimit(info: LegendSpawnInfo | null): boolean {
  return Boolean(info?.cond && info.cond !== '无前置限制');
}

function hasExtraSpawnRule(info: LegendSpawnInfo | null): boolean {
  return hasEnvLimit(info) || hasCondLimit(info);
}

function showRoamChapters(info: LegendSpawnInfo | null): boolean {
  const roam = info ? spawnRoam(info) : undefined;
  const place = info ? spawnPlace(info) : '';
  return Boolean(roam && !place.includes(roam));
}

function challengeHref(id: number, diff?: string): string {
  const qs = diff ? `boss=${id}&diff=${diff}` : `boss=${id}`;
  return withBase(localePath(`/guide/legendary-challenges?${qs}`));
}

type ChallengeMonBuild = { lbl: string };
type ChallengeTopTeam = {
  ids: number[];
  namesZh: string[];
  winRate: number;
  avgTurns: number;
  isZeroLegend?: boolean;
  monBuilds?: ChallengeMonBuild[];
};
type ChallengeDiffBucket = {
  minCostSummary?: string;
  minTierLabel?: string;
  top10: ChallengeTopTeam[];
};
type ChallengeBossEntry = {
  foeId: number;
  elites?: Record<string, ChallengeDiffBucket> | null;
};

const ELITE_PREREQ_SPECS = [
  { key: 'elite_487_1', foeId: 487, diff: '1', diffLabelZh: '精英 I', diffLabelEn: 'Elite I', bossNameZh: '骑拉帝纳', unlockNameZh: '起源骑拉帝纳', unlockId: 48701, unlockItemEn: '' },
  { key: 'elite_644_1', foeId: 644, diff: '1', diffLabelZh: '精英 I', diffLabelEn: 'Elite I', bossNameZh: '捷克罗姆', unlockNameZh: '暗黑酋雷姆', unlockId: 64601, unlockItemEn: '' },
  { key: 'elite_643_1', foeId: 643, diff: '1', diffLabelZh: '精英 I', diffLabelEn: 'Elite I', bossNameZh: '莱希拉姆', unlockNameZh: '焰白酋雷姆', unlockId: 64602, unlockItemEn: '' },
  { key: 'elite_649_1', foeId: 649, diff: '1', diffLabelZh: '精英 I', diffLabelEn: 'Elite I', bossNameZh: '盖诺赛克特', unlockNameZh: '火焰卡带', unlockId: 64903, unlockItemEn: 'Burn Drive' },
  { key: 'elite_649_2', foeId: 649, diff: '2', diffLabelZh: '精英 II', diffLabelEn: 'Elite II', bossNameZh: '盖诺赛克特', unlockNameZh: '水流卡带', unlockId: 64901, unlockItemEn: 'Douse Drive' },
  { key: 'elite_649_3', foeId: 649, diff: '3', diffLabelZh: '精英 III', diffLabelEn: 'Elite III', bossNameZh: '盖诺赛克特', unlockNameZh: '闪电卡带', unlockId: 64902, unlockItemEn: 'Shock Drive' },
  { key: 'elite_649_4', foeId: 649, diff: '4', diffLabelZh: '精英 IV', diffLabelEn: 'Elite IV', bossNameZh: '盖诺赛克特', unlockNameZh: '冰冻卡带', unlockId: 64904, unlockItemEn: 'Chill Drive' },
  { key: 'hoopa_720', foeId: 720, diff: '0', diffLabelZh: '高面板壁垒', diffLabelEn: 'Stat Barrier', bossNameZh: '胡帕（本体）', unlockNameZh: '精英 I 胡帕', unlockId: 720, unlockItemEn: 'Unlocks Elite I Hoopa' },
  { key: 'elite_720_1', foeId: 720, diff: '1', diffLabelZh: '精英 I', diffLabelEn: 'Elite I', bossNameZh: '胡帕', unlockNameZh: '解放胡帕', unlockId: 72001, unlockItemEn: 'Prison Bottle' }
] as const;

const challengeBossMap = new Map<number, ChallengeBossEntry>(
  ((challengesData as unknown as { bosses?: ChallengeBossEntry[] }).bosses || []).map((b) => [b.foeId, b])
);

type SavedElitePrereq = {
  key: string;
  team: number[];
  teamNamesZh: string[];
  tiers: Record<string, number>;
};

const savedEliteMap = new Map<string, SavedElitePrereq>(
  (snowballData.elitePrereqs as SavedElitePrereq[]).map((entry) => [entry.key, entry])
);
const eliteTierKeys = ['raw_R0', ...Array.from({ length: 6 }, (_, rank) => `shiny_taste_R${rank}`)];

const planPrereqs = computed(() =>
  ELITE_PREREQ_SPECS.filter(spec => currentPlan.value.specialSteps.some(step => step.foeId === spec.unlockId)).map((spec) => {
    const planStep = spec.diff === '0'
      ? currentPlan.value.specialSteps.find((step) => step.foeId === spec.unlockId)
      : undefined;
    const challengeBucket = spec.diff !== '0'
      ? challengeBossMap.get(spec.foeId)?.elites?.[spec.diff]
      : undefined;
    const saved = savedEliteMap.get(spec.key);
    const tiers = eliteTierKeys.filter((key) => typeof saved?.tiers[key] === 'number');
    const tier = planStep?.minTierKey || tiers.find((key) => saved!.tiers[key] >= 80) || tiers[tiers.length - 1];
    const steadyCost = tier === 'raw_R0'
      ? t('裸面板 R0', 'Bare R0', '未強化 R0')
      : tier ? tf('闪光+2项满口味 {rank}', 'Shiny + 2 Max Tastes {rank}', { rank: tier.split('_').pop()! }, '色違い・味の好み2種最大 {rank}') : '-';
    const unlockName = t(spec.unlockNameZh, spec.unlockItemEn || pokeName(spec.unlockId), spec.unlockItemEn ? jaRouteTerm(spec.unlockNameZh) : pokeName(spec.unlockId));
    return {
      ...spec,
      diffLabel: t(spec.diffLabelZh, spec.diffLabelEn, spec.diff === '0' ? '高ステータス必須' : spec.diffLabelZh.replace('精英', 'エリート')),
      bossName: pokeName(spec.foeId, spec.bossNameZh),
      unlockText: spec.diff === '0'
        ? t(`解锁 ${spec.unlockNameZh}`, spec.unlockItemEn, `${unlockName}を解放`)
        : tf('解锁 {u}', 'Unlocks {u}', { u: unlockName }, '{u}を解放'),
      minCost: steadyCost,
      winRate: planStep?.winRate ?? (tier ? saved!.tiers[tier] : null),
      avgTurns: planStep?.avgTurns ?? null,
      isZeroLegend: false,
      ids: planStep?.teamIds ?? saved?.team ?? [],
      namesZh: planStep?.teamNamesZh ?? saved?.teamNamesZh ?? [],
      hasChallengeData: Boolean(challengeBucket?.top10?.length),
      captions: [] as string[]
    };
  })
);

const STORAGE_KEY = 'pc-snowball-caught-v1';
const REGION_KEYS = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos'] as const;

type SpecialStep = (typeof snowballData.specialSteps)[number] & {
  tierLabel?: string;
  tierLabelEn?: string;
  prereqNote?: string;
  prereqNoteEn?: string;
};

type PlanEntry = {
  id: string;
  label: string;
  labelEn?: string;
  note: string;
  noteEn?: string;
  starters: { ids: number[]; namesZh: string[]; minStepWinRate: number };
  mainSteps: typeof snowballData.mainSteps;
  specialSteps: SpecialStep[];
};

function stepLabel(n: number) {
  return tf('第 {n} 步', 'Step {n}', { n }, 'ステップ{n}');
}

function specialPrereqLabel(step: RouteStep) {
  const gate = planPrereqs.value.find(item => item.unlockId === step.foeId)!;
  return gate.diff === '0'
    ? tf('捕获队需要 {build}', 'Catch team needs {build}', { build: gate.minCost }, '捕獲チームに必要な育成 {build}')
    : tf('先通关 {name} · {tier}（{build}）', 'First clear {name} · {tier} ({build})',
        { name: gate.bossName, tier: gate.diffLabel, build: gate.minCost }, '先に{name}・{tier}をクリア（{build}）');
}

const plans = computed<PlanEntry[]>(() => {
  const rawPlans = (snowballData as unknown as { plans?: PlanEntry[] }).plans;
  if (rawPlans?.length) return rawPlans;
  return [
    {
      id: 'with-escavalier',
      label: '含骑士蜗牛（原版 11 波）',
      note: '',
      starters: snowballData.starters,
      mainSteps: snowballData.mainSteps,
      specialSteps: snowballData.specialSteps
    }
  ];
});

const selectedPlanId = ref(plans.value[0]?.id || 'no-escavalier');
const currentPlan = computed<PlanEntry>(
  () => plans.value.find((p) => p.id === selectedPlanId.value) || plans.value[0]
);

const progressSaved = ref(true);
const caughtSet = ref<Set<number>>(new Set());
const regionFilter = ref('all');
const statusFilter = ref<'all' | 'ready' | 'uncaught'>('all');
const query = ref('');
const confirmReset = ref(false);
const lastMarked = ref<number | null>(null);
const selectedSection = ref('w-1');

watch(selectedPlanId, () => {
  lastMarked.value = null;
  confirmReset.value = false;
  selectedSection.value = isFiltering.value ? 'filtered-all' : resumeSection.value;
});

onMounted(() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        caughtSet.value = new Set(parsed.filter((n) => typeof n === 'number'));
      }
    }
  } catch {
    progressSaved.value = false;
  }
  selectedSection.value = resumeSection.value;
});

watch(
  caughtSet,
  (val) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...val]));
      progressSaved.value = true;
    } catch {
      progressSaved.value = false;
    }
  },
  { deep: true }
);

function toggleCaught(id: number) {
  const next = new Set(caughtSet.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  caughtSet.value = next;
  lastMarked.value = next.has(id) ? id : null;
  confirmReset.value = false;
}

function isCaught(id: number) {
  return caughtSet.value.has(id);
}

function getMissingPrereqs(prereqs: { id: number; nameZh: string }[]) {
  return prereqs.filter((p) => !caughtSet.value.has(p.id));
}

const totalTargets = computed(
  () => currentPlan.value.mainSteps.length + currentPlan.value.specialSteps.length
);

const caughtCount = computed(() => {
  let count = 0;
  for (const s of currentPlan.value.mainSteps) if (caughtSet.value.has(s.foeId)) count++;
  for (const s of currentPlan.value.specialSteps) if (caughtSet.value.has(s.foeId)) count++;
  return count;
});

const progressPct = computed(() =>
  totalTargets.value ? Math.round((caughtCount.value / totalTargets.value) * 100) : 0
);

const readyNowCount = computed(() => {
  return currentPlan.value.mainSteps.filter(
    (s) => !caughtSet.value.has(s.foeId) && getMissingPrereqs(s.prereqs).length === 0
  ).length;
});

const normalizedQuery = computed(() => query.value.trim().toLowerCase());

const isFiltering = computed(() => {
  return (
    regionFilter.value !== 'all' ||
    statusFilter.value !== 'all' ||
    Boolean(normalizedQuery.value)
  );
});

const filteredMainSteps = computed(() => {
  return currentPlan.value.mainSteps.filter((s) => {
    if (regionFilter.value !== 'all' && s.region !== regionFilter.value) return false;
    if (statusFilter.value === 'uncaught' && caughtSet.value.has(s.foeId)) return false;
    if (
      statusFilter.value === 'ready' &&
      (caughtSet.value.has(s.foeId) || getMissingPrereqs(s.prereqs).length > 0)
    ) {
      return false;
    }
    if (normalizedQuery.value) {
      const q = normalizedQuery.value;
      const hitTarget = s.nameZh.toLowerCase().includes(q) || pokeName(s.foeId).toLowerCase().includes(q);
      const hitTeam = s.teamIds.some((id, idx) => (s.teamNamesZh[idx] || '').toLowerCase().includes(q) || pokeName(id).toLowerCase().includes(q));
      if (!hitTarget && !hitTeam) return false;
    }
    return true;
  });
});

// 按波次分组，计算每波步骤范围、已捕获数与可打数
const waveGroups = computed(() => {
  const map = new Map<number, typeof filteredMainSteps.value>();
  for (const s of filteredMainSteps.value) {
    if (!map.has(s.wave)) map.set(s.wave, []);
    map.get(s.wave)!.push(s);
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([wave, steps]) => {
      const caught = steps.filter((s) => caughtSet.value.has(s.foeId)).length;
      const ready = steps.filter(
        (s) => !caughtSet.value.has(s.foeId) && getMissingPrereqs(s.prereqs).length === 0
      ).length;
      return {
        key: `w-${wave}`,
        wave,
        steps,
        caught,
        ready,
        allDone: steps.length > 0 && caught === steps.length
      };
    });
});

const filteredSpecialSteps = computed(() => {
  if (statusFilter.value === 'ready') return [];
  return currentPlan.value.specialSteps.filter((s) => {
    if (regionFilter.value !== 'all' && s.region !== regionFilter.value) return false;
    if (statusFilter.value === 'uncaught' && caughtSet.value.has(s.foeId)) return false;
    if (normalizedQuery.value) {
      const q = normalizedQuery.value;
      const hitTarget = s.nameZh.toLowerCase().includes(q) || pokeName(s.foeId).toLowerCase().includes(q);
      const hitTeam = s.teamIds.some((id, idx) => (s.teamNamesZh[idx] || '').toLowerCase().includes(q) || pokeName(id).toLowerCase().includes(q));
      if (!hitTarget && !hitTeam) return false;
    }
    return true;
  });
});

const specialCaughtCount = computed(
  () => filteredSpecialSteps.value.filter((s) => caughtSet.value.has(s.foeId)).length
);

const totalFilteredCount = computed(
  () => filteredMainSteps.value.length + filteredSpecialSteps.value.length
);

const orderedNavKeys = computed(() => {
  const keys = waveGroups.value.map((g) => g.key);
  if (filteredSpecialSteps.value.length > 0 || !isFiltering.value) keys.push('stage-3');
  return keys;
});

watch(orderedNavKeys, (keys) => {
  if (!keys.length) {
    selectedSection.value = 'filtered-all';
    return;
  }
  if (selectedSection.value === 'filtered-all') return;
  if (!keys.includes(selectedSection.value)) {
    selectedSection.value = isFiltering.value ? 'filtered-all' : keys[0];
  }
}, { immediate: true });

const activeWaveGroup = computed(() =>
  waveGroups.value.find((g) => g.key === selectedSection.value) || null
);

const visibleWaveGroups = computed(() => {
  if (selectedSection.value === 'filtered-all') return waveGroups.value;
  return activeWaveGroup.value ? [activeWaveGroup.value] : [];
});

const showStage3Detail = computed(() => {
  if (selectedSection.value === 'stage-3') return true;
  if (selectedSection.value === 'filtered-all') return filteredSpecialSteps.value.length > 0;
  return false;
});

type RouteStep = PlanEntry['mainSteps'][number] | SpecialStep;
const routeSteps = computed<RouteStep[]>(() => [...currentPlan.value.mainSteps, ...currentPlan.value.specialSteps]);
const routeById = computed(() => new Map(routeSteps.value.map(step => [step.foeId, step])));
const routeNext = computed(() => routeSteps.value.find(step => !isCaught(step.foeId)));
// Browsing another wave never changes the saved catch sequence.
const previewId = ref<number | null>(null);
const taskPanel = ref<HTMLElement | null>(null);
const landscape: Record<string, string> = {
  kanto: 'forest', johto: 'moon', hoenn: 'sea', sinnoh: 'snow', unova: 'desert', kalos: 'flower'
};
const sectionSteps = computed<RouteStep[]>(() => {
  if (selectedSection.value === 'filtered-all') return [...filteredMainSteps.value, ...filteredSpecialSteps.value];
  if (selectedSection.value === 'stage-3') return filteredSpecialSteps.value;
  return activeWaveGroup.value?.steps ?? [];
});
const nextTarget = computed(() => sectionSteps.value.find(s => s.foeId === previewId.value)
  ?? sectionSteps.value.find(s => !isCaught(s.foeId)));
const targetLabel = computed(() => {
  const step = nextTarget.value;
  if (!step) return '';
  if (isCaught(step.foeId)) return t('已捕获', 'Caught', '捕獲済み');
  if (step.foeId === routeNext.value?.foeId) return t('下一只', 'Next catch', '次の1匹');
  return t('当前查看', 'Preview', '表示中');
});
watch([selectedSection, selectedPlanId, regionFilter, statusFilter, query, caughtSet], () => {
  previewId.value = null;
});
const targetStrip = ref<HTMLElement | null>(null);
watch(nextTarget, () => {
  const strip = targetStrip.value;
  const selected = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!strip || !selected) return;
  const bounds = strip.getBoundingClientRect();
  const item = selected.getBoundingClientRect();
  if (item.left < bounds.left || item.right > bounds.right) {
    strip.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
  }
}, { flush: 'post' });
const nextSpawn = computed(() => nextTarget.value ? getSpawnInfo(nextTarget.value.foeId) : null);
const nextGate = computed(() => planPrereqs.value.find(e => e.unlockId === nextTarget.value?.foeId && e.diff !== '0'));
const missingForTask = computed(() => nextTarget.value ? missingMembers(nextTarget.value) : []);

function stepSection(step: RouteStep) {
  return 'wave' in step ? `w-${step.wave}` : 'stage-3';
}
const resumeSection = computed(() => routeNext.value ? stepSection(routeNext.value) : orderedNavKeys.value[0] || 'stage-3');

watch(isFiltering, (filtering) => {
  if (filtering) selectedSection.value = 'filtered-all';
  else if (selectedSection.value === 'filtered-all') selectedSection.value = resumeSection.value;
});

// The route's catch requirements are not the same as the recommended battle team.
function missingMembers(step: RouteStep) {
  const ids = 'prereqs' in step ? step.prereqs.map(p => p.id) : [];
  const gate = planPrereqs.value.find(e => e.unlockId === step.foeId && e.diff !== '0');
  if (gate) {
    // Each Elite-gated form in these plans requires its base form.
    // For Black and White Kyurem the Elite opponent is a different species.
    ids.push(legendInfoMap.get(gate.unlockId)!.num, ...gate.ids);
  }
  return [...new Set([...ids, ...step.teamIds])].filter(id => routeById.value.has(id) && !isCaught(id));
}
function memberNames(ids: number[]) {
  return ids.map(id => pokeName(id)).join(t('、', ', ', '、'));
}

// Compare planned catches in route order, even when filters hide the previous step.
const lineupChanges = computed(() => {
  const changes = new Map<number, string>();
  let previous = currentPlan.value.starters.ids;
  for (const [index, step] of routeSteps.value.entries()) {
    const incoming = step.teamIds.filter(id => !previous.includes(id));
    const outgoing = previous.filter(id => !step.teamIds.includes(id));
    const moved = step.teamIds.some((id, pos) => previous[pos] !== id);
    const parts = [];
    if (incoming.length) parts.push(tf('换上 {names}', 'In: {names}', { names: memberNames(incoming) }, '{names}を入れる'));
    if (outgoing.length) parts.push(tf('换下 {names}', 'Out: {names}', { names: memberNames(outgoing) }, '{names}を外す'));
    if (!parts.length) parts.push(moved ? t('仅调整出战顺序', 'Same team, different order', '順番のみ変更') : t('阵容和顺序不变', 'Same team and order', '編成・順番ともに変更なし'));
    const source = index ? tf('对比第 {n} 步', 'Compared with step {n}', { n: routeSteps.value[index - 1].step }, 'ステップ{n}と比較') : t('对比起步阵容', 'Compared with the starters', '初期編成と比較');
    changes.set(step.foeId, [source, ...parts].join(' · '));
    previous = step.teamIds;
  }
  return changes;
});

async function showRequired(id: number) {
  const step = routeById.value.get(id)!;
  clearFilters();
  selectedSection.value = stepSection(step);
  // Finish the section change before setting the preview it would otherwise clear.
  await nextTick();
  previewId.value = id;
  await nextTick();
  taskPanel.value?.focus({ preventScroll: true });
  taskPanel.value?.scrollIntoView({ block: 'start' });
}

async function locateTarget(id: number) {
  const target = routeById.value.get(id);
  if (!target) return;
  selectedSection.value = stepSection(target);
  await nextTick();
  previewId.value = id;
  const row = document.getElementById(`snowball-target-${id}`);
  row?.querySelector<HTMLInputElement>('.step-checkbox')?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: 'start' });
}

const currentNavIndex = computed(() => orderedNavKeys.value.indexOf(selectedSection.value));
const prevSectionKey = computed(() =>
  currentNavIndex.value > 0 ? orderedNavKeys.value[currentNavIndex.value - 1] : null
);
const nextSectionKey = computed(() =>
  currentNavIndex.value >= 0 && currentNavIndex.value < orderedNavKeys.value.length - 1
    ? orderedNavKeys.value[currentNavIndex.value + 1]
    : null
);

function sectionNavLabel(key: string) {
  if (key === 'stage-3') return t('第三阶段 · 突破与特殊形态', 'Stage 3 · Finale', '第3段階・強化と特殊フォルム');
  const w = Number(key.replace(/^w-/, ''));
  return tf('第 {w} 波', 'Wave {w}', { w }, '第{w}波');
}

async function revealTask() {
  await nextTick();
  const panel = taskPanel.value;
  if (panel && panel.getBoundingClientRect().top < 64) panel.scrollIntoView({ block: 'start' });
}

function selectSection(key: string) {
  selectedSection.value = key;
  previewId.value = null;
  void revealTask();
}

function resumeRoute() {
  previewId.value = null;
  clearFilters();
  void revealTask();
}

function clearFilters() {
  regionFilter.value = 'all';
  statusFilter.value = 'all';
  query.value = '';
  selectedSection.value = resumeSection.value;
}

function resetProgress() {
  caughtSet.value = new Set();
  lastMarked.value = null;
  if (!isFiltering.value) selectedSection.value = resumeSection.value;
  confirmReset.value = false;
}
</script>

<template>
  <div class="snowball-wrap">
    <section class="sn-route-head">
      <div v-if="plans.length > 1" class="plan-switcher">
        <div class="pc-seg" role="group" :aria-label="t('选择起步方案', 'Select Starter Plan', '開始プランを選択')">
          <button
            v-for="p in plans"
            :key="p.id"
            type="button"
            :aria-pressed="selectedPlanId === p.id"
            class="pc-seg-btn"
            :class="{ active: selectedPlanId === p.id }"
            @click="selectedPlanId = p.id"
          >
            <strong>{{ p.id === 'no-escavalier' ? t('全季节起步', 'All seasons', '全季節対応') : t('有骑士蜗牛', 'With Escavalier', 'シュバルゴあり') }}</strong>
            <span>{{ tf('{n} 只起步 · {w} 波', '{n} starters · {w} waves', { n: p.starters.ids.length, w: new Set(p.mainSteps.map(s => s.wave)).size }, '最初の{n}匹・全{w}波') }}</span>
          </button>
        </div>
      </div>

      <div class="sn-opening">
        <strong>{{ t('先备齐', 'Prepare', '最初にそろえる') }}</strong>
        <button v-for="id in currentPlan.starters.ids" :key="id" type="button" @click="openQuickDex(id)">
          <img :src="pokemonSpriteUrl(id)" width="32" height="32" alt="" />{{ pokeName(id) }}
        </button>
      </div>
      <details class="sn-starters sn-rules">
        <summary>{{ t('常规战用普通色 Lv.100 · R0 · 无口味、无树果加成', 'Regular Lv. 100 · R0 · no flavor or Berry buffs', '通常戦は通常色Lv.100・R0・味の好みときのみの補正なし') }} · v{{ snowballData.gameVersion }}</summary>
        <div>{{ t(currentPlan.note, currentPlan.noteEn || currentPlan.note, currentPlan.id === 'no-escavalier' ? '季節限定のシュバルゴやクエスト限定のポケモンは使いません。初期メンバーはどの季節でも捕まえられます。' : '従来のプランです。シュバルゴは秋限定なので、ほかの季節には全季節対応プランに切り替えてください。') }}</div>
        <div>{{ t('按下方阵容从左到右上阵，第一只首发。收官阶段按每场列出的进阶和口味准备。胜率只看对战，抓到后再标记。', 'Field the team in the order shown, leading with the first Pokémon. Follow the listed ranks and flavors for the finale. Win rates cover battles only. Mark a target after the catch.', '下の編成を左から順に並べ、1匹目を先頭にします。最終段階は各戦闘に記載のランクと味の好みを準備してください。勝率はバトルのみの数値です。捕まえてからチェックしましょう。') }}</div>
        <div>{{ t('两种方案共用本机捕获标记。切换方案后，请重新核对队员、地点、天气和解锁条件。', 'Both plans share your catch marks in this browser. Recheck teammates, location, weather and unlocks when switching plans.', '両プランでこの端末の捕獲記録を共有します。切り替え後はメンバー、場所、天候、解放条件を再確認してください。') }}</div>
      </details>
      <div v-if="!progressSaved" class="sn-requirement" role="status">{{ t('无法读写本机进度。请在关闭页面前另行记录已捕获的目标。', 'Local progress is unavailable. Save a copy of your catches before closing the page.', 'この端末で進捗を保存・読み込みできません。ページを閉じる前に捕獲済みの対象を別途記録してください。') }}</div>
      <div class="sn-route-status">
        <strong>{{ tf('已捕获 {c} / {tot}', '{c} / {tot} caught', { c: caughtCount, tot: totalTargets }, '捕獲済み {c} / {tot}') }}</strong>
        <div class="progress-track" role="progressbar" :aria-label="t('捕获进度', 'Catch progress', '捕獲状況')" :aria-valuenow="progressPct" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-fill" :style="{ width: `${progressPct}%` }" />
        </div>
        <span>{{ progressPct }}%</span>
        <button v-if="lastMarked !== null" type="button" class="sn-text-action" @click="toggleCaught(lastMarked)">
          {{ tf('撤销标记：{name}', 'Undo: {name}', { name: pokeName(lastMarked) }, '{name}のチェックを外す') }}
        </button>
      </div>
      <div ref="taskPanel" class="sn-focus" tabindex="-1">
        <div class="sn-focus-bar">
          <div class="sn-wave-heading">
            <div class="sn-wave-picker">
              <span v-if="activeWaveGroup" class="sn-wave-title" aria-hidden="true">
                {{ t('第', 'Wave', '第') }} <b>{{ activeWaveGroup.wave }}</b><template v-if="!isEn"> 波</template>
              </span>
              <span v-else aria-hidden="true">{{ selectedSection === 'stage-3' ? t('收官阶段', 'Stage 3 · Finale', '最終段階') : t('全部匹配结果', 'All matches', 'すべての検索結果') }}</span>
              <select v-model="selectedSection" class="sn-wave-select" :aria-label="t('选择波次或阶段', 'Choose wave or stage', '波または段階を選択')">
                <option v-if="isFiltering" value="filtered-all">{{ tf('全部匹配结果（{n}）', 'All matches ({n})', { n: totalFilteredCount }, 'すべての検索結果（{n}）') }}</option>
                <option v-for="grp in waveGroups" :key="grp.key" :value="grp.key">
                  {{ sectionNavLabel(grp.key) }} · {{ grp.caught }}/{{ grp.steps.length }}
                </option>
                <option v-if="orderedNavKeys.includes('stage-3')" value="stage-3">{{ sectionNavLabel('stage-3') }} · {{ specialCaughtCount }}/{{ filteredSpecialSteps.length }}</option>
              </select>
            </div>
            <span class="pc-meta" v-if="selectedSection === 'filtered-all'">{{ tf('共 {n} 项', '{n} total', { n: totalFilteredCount }, '全{n}件') }}</span>
            <span class="pc-meta" v-else>{{ tf('{c} / {tot} 已捕获', '{c} / {tot} caught', { c: activeWaveGroup?.caught ?? specialCaughtCount, tot: sectionSteps.length }, '{c} / {tot} 捕獲済み') }}</span>
          </div>
          <button v-if="routeNext && (isFiltering || routeNext.foeId !== nextTarget?.foeId)"
            class="sn-text-action" type="button" @click="resumeRoute">
            {{ tf('回到主线：{name}', 'Resume: {name}', { name: pokeName(routeNext.foeId) }, '本筋に戻る・{name}') }}
          </button>
        </div>
        <div v-if="selectedSection !== 'filtered-all' && sectionSteps.length > 1" ref="targetStrip" class="sn-targets" role="group" :aria-label="t('查看本波目标', 'Preview a target', 'この波の対象を見る')">
          <button v-for="step in sectionSteps" :key="step.foeId" type="button" :aria-pressed="step.foeId === nextTarget?.foeId"
            :class="{ 'is-caught': isCaught(step.foeId) }" @click="previewId = step.foeId">
            <img :src="pokemonSpriteUrl(step.foeId)" width="44" height="44" alt="" />
            <span>{{ pokeName(step.foeId, step.nameZh) }}</span>
            <span v-if="isCaught(step.foeId)" class="sn-check" :aria-label="t('已捕获', 'Caught', '捕獲済み')">✓</span>
          </button>
        </div>
      <div v-if="nextTarget" class="sn-task">
        <div class="sn-task-head">
          <button type="button" class="sn-portrait" :style="{ backgroundImage: `url(${withBase('/home/' + (landscape[nextTarget.region] || 'forest') + '.png')})` }" :aria-label="tf('查看 {name} 图鉴', 'View {name} in the Pokédex', { name: pokeName(nextTarget.foeId) }, '{name}の図鑑を見る')" @click="openQuickDex(nextTarget.foeId)">
            <img :src="pokemonSpriteUrl(nextTarget.foeId)" alt="" width="100" height="100" />
          </button>
          <div aria-live="polite">
            <h2 class="sn-task-title">
              <small>{{ targetLabel }}</small>
              {{ pokeName(nextTarget.foeId, nextTarget.nameZh) }}
            </h2>
            <div class="sn-task-meta">
              {{ stepLabel(nextTarget.step) }} · {{ regionName(nextTarget.region) }} ·
              {{ tf('对战胜率 {r}%', 'Battle win rate {r}%', { r: nextTarget.winRate }, 'バトル勝率 {r}%') }}
            </div>
          </div>
          <div class="sn-task-actions">
            <button v-if="!isCaught(nextTarget.foeId)" type="button" class="sn-mark" @click="toggleCaught(nextTarget.foeId)"
              :aria-label="tf('标记 {name} 为已捕获', 'Mark {name} as caught', { name: pokeName(nextTarget.foeId) }, '{name}を捕獲済みにする')">
              {{ t('标记已捕获', 'Mark as caught', '捕獲済みにする') }}
            </button>
            <button type="button" class="sn-text-action" @click="locateTarget(nextTarget.foeId)">
              {{ t('定位到清单', 'Locate in list', 'リストに移動') }}
            </button>
          </div>
        </div>
        <div v-if="missingForTask.length" class="sn-requirement sn-missing">
          <span>{{ t('前置或队员未标记，点名称查看获取步骤', 'Unmarked requirements or teammates. Choose one to see its catch step.', '前提条件やメンバーが未チェックです。名前を押すと入手手順を確認できます') }}</span>
          <button v-for="id in missingForTask" :key="id" type="button" @click="showRequired(id)">{{ pokeName(id) }} →</button>
        </div>
        <div v-if="nextGate" class="sn-requirement">
          {{ specialPrereqLabel(nextTarget) }}
          <a v-if="nextGate.hasChallengeData" :href="challengeHref(nextGate.foeId, nextGate.diff)">{{ t('查看首通配队', 'First-clear teams', '初クリア編成を見る') }}</a>
        </div>
        <div v-else-if="!('wave' in nextTarget)" class="sn-requirement">{{ specialPrereqLabel(nextTarget) }}</div>
        <details v-if="nextGate?.ids.length" :key="nextGate.key" class="sn-starters">
          <summary>{{ t('前置挑战阵容', 'Prerequisite team', '前提となるチャレンジの編成') }}</summary>
          <TeamAvatarStrip :ids="nextGate.ids" :names="nextGate.ids.map((id, i) => pokeName(id, nextGate!.namesZh[i]))" show-order />
        </details>
        <div v-if="nextSpawn" class="sn-encounter">
          <strong>{{ t('地点', 'Location', '場所') }}</strong>
          <span>{{ spawnPlace(nextSpawn) }}</span>
          <span v-if="showRoamChapters(nextSpawn)">{{ spawnRoam(nextSpawn) }}</span>
          <span v-if="hasEnvLimit(nextSpawn)">{{ spawnEnv(nextSpawn) }}</span>
          <span v-if="hasCondLimit(nextSpawn)">{{ spawnCond(nextSpawn) }}</span>
        </div>
        <div class="sn-shift">
          <strong>{{ t('捕获阵容 · 1 号首发', 'Catch team · Lead with #1', '捕獲編成・1匹目が先頭') }}</strong>
          <span>{{ lineupChanges.get(nextTarget.foeId) }}</span>
        </div>
        <TeamAvatarStrip :ids="nextTarget.teamIds" :names="nextTarget.teamIds.map((id, i) => pokeName(id, nextTarget!.teamNamesZh[i]))" show-order size="md" />
      </div>
      <div v-else-if="sectionSteps.length" class="sn-completed" role="status">
        {{ !routeNext ? tf('全部 {n} 只已捕获', 'All {n} targets caught', { n: totalTargets }, '全{n}匹を捕獲済み')
          : isFiltering ? t('匹配的目标均已捕获', 'All matching targets caught', '該当する対象はすべて捕獲済み') : t('本组目标已全部捕获', 'All targets in this group caught', 'このグループはすべて捕獲済み') }}
      </div>
      </div>
    </section>

    <!-- 进度条与左栏分波索引 + 右栏详情（仿精英挑战双栏结构） -->
    <div class="sn-layout">
      <!-- 左栏：波次与阶段分级导航 -->
      <aside class="pc-panel sn-side" :aria-label="t('波次与阶段导航', 'Wave & Stage Navigation', '波と段階を選択')">
        <input
          v-model="query"
          class="pc-input sn-search"
          type="search"
          :placeholder="t('搜索神兽或队员名', 'Search boss or member', '伝説のポケモンやメンバーを検索')"
          :aria-label="t('搜索神兽或队员名', 'Search boss or member', '伝説のポケモンやメンバーを検索')"
        />
        <select v-model="regionFilter" class="pc-select sn-region-select" :aria-label="t('按地区筛选', 'Filter by Region', '地方で絞り込む')">
          <option value="all">{{ t('全部地区', 'All Regions', 'すべての地方') }}</option>
          <option v-for="key in REGION_KEYS" :key="key" :value="key">
            {{ regionName(key) }}
          </option>
        </select>

        <div class="sn-nav-list">
          <button
            v-if="isFiltering"
            type="button"
            class="sn-nav-item sn-nav-all"
            :class="{ active: selectedSection === 'filtered-all' }"
            :aria-current="selectedSection === 'filtered-all' ? 'true' : undefined"
            @click="selectSection('filtered-all')"
          >
            <div class="sn-nav-main">
              <span class="sn-nav-title">{{ t('全部匹配结果', 'All Matches', 'すべての検索結果') }}</span>
              <span class="sn-nav-sub">{{ tf('跨波次共 {n} 项', '{n} total', { n: totalFilteredCount }, '全波で{n}件') }}</span>
            </div>
            <span class="sn-nav-pill">{{ totalFilteredCount }}</span>
          </button>

          <div v-if="waveGroups.length" class="sn-nav-group" role="group" :aria-label="t('第二阶段 · 裸面板路线', 'Stage 2 · Bare Route', '第2段階・未強化ルート')">
            <div class="sn-group-title" aria-hidden="true">{{ tf('第二阶段 · 裸面板（{n} 波）', 'Stage 2 · Bare ({n} Waves)', { n: waveGroups.length }, '第2段階・未強化（全{n}波）') }}</div>
            <div class="sn-group-items">
              <button
                v-for="grp in waveGroups"
                :key="grp.key"
                type="button"
                class="sn-nav-item"
                :class="{ active: selectedSection === grp.key, done: grp.allDone }"
                :aria-current="selectedSection === grp.key ? 'true' : undefined"
                @click="selectSection(grp.key)"
              >
                <div class="sn-nav-main">
                  <span class="sn-nav-title">{{ tf('第 {w} 波', 'Wave {w}', { w: grp.wave }, '第{w}波') }}</span>
                  <span v-if="!grp.allDone" class="sn-nav-sub">{{ pokeName(grp.steps.find(step => !isCaught(step.foeId))!.foeId) }}</span>
                </div>
                <span class="sn-nav-pill" :class="{ ok: grp.allDone }">{{ grp.caught }}/{{ grp.steps.length }}</span>
              </button>
            </div>
          </div>

          <div
            v-if="filteredSpecialSteps.length > 0 || !isFiltering"
            class="sn-nav-group"
            role="group"
            :aria-label="t('第三阶段 · 高门槛与精英前置', 'Stage 3 · Finale', '第3段階・高難度とエリートの前提条件')"
          >
            <div class="sn-group-title" aria-hidden="true">{{ t('第三阶段 · 收官突破', 'Stage 3 · Finale', '第3段階・最終強化') }}</div>
            <div class="sn-group-items">
              <button
                type="button"
                class="sn-nav-item"
                :class="{
                  active: selectedSection === 'stage-3',
                  done: filteredSpecialSteps.length > 0 && specialCaughtCount === filteredSpecialSteps.length
                }"
                :aria-current="selectedSection === 'stage-3' ? 'true' : undefined"
                @click="selectSection('stage-3')"
              >
                <div class="sn-nav-main">
                  <span class="sn-nav-title">{{ t('高门槛与精英前置', 'Barriers & Elites', '高難度とエリートの前提条件') }}</span>
                </div>
                <span class="sn-nav-pill" :class="{ ok: filteredSpecialSteps.length > 0 && specialCaughtCount === filteredSpecialSteps.length }">
                  {{ specialCaughtCount }}/{{ filteredSpecialSteps.length }}
                </span>
              </button>
            </div>
          </div>

          <div v-if="!waveGroups.length && !filteredSpecialSteps.length" class="sn-nav-empty">
            {{ t('没有匹配的波次。', 'No matching waves.', '該当する波がありません。') }}
          </div>
        </div>
      </aside>

      <!-- 右栏：当前波次 / 阶段详情 -->
      <section class="sn-main">
        <div class="pc-panel">
          <div class="progress-head">
            <div class="progress-kpi">
              <span class="progress-main">{{ t('捕获清单', 'Catch checklist', '捕獲リスト') }}</span>
              <span class="pc-meta">{{ t('抓到再勾选，切换方案共用进度', 'Tick after catching. Both plans share progress.', '捕まえたらチェック。進捗はプラン間で共有します') }}</span>
            </div>

            <div class="reset-box">
              <template v-if="!confirmReset">
                <button
                  type="button"
                  class="pc-btn pc-btn-sm pc-btn-danger"
                  :disabled="caughtCount === 0"
                  @click="confirmReset = true"
                >
                  {{ t('重置进度', 'Reset Progress', '進捗をリセット') }}
                </button>
              </template>
              <template v-else>
                <span class="reset-warn">{{ t('清空本地捕获记录，无法恢复', 'Clears local progress — cannot undo', 'この端末の捕獲記録を消去します。元に戻せません') }}</span>
                <button type="button" class="pc-btn pc-btn-sm pc-btn-danger" @click="resetProgress">
                  {{ t('确认重置', 'Confirm Reset', 'リセットする') }}
                </button>
                <button type="button" class="pc-btn pc-btn-sm" @click="confirmReset = false">
                  {{ t('取消', 'Cancel', 'キャンセル') }}
                </button>
              </template>
            </div>
          </div>

          <div class="filter-bar">
            <div class="pc-seg" role="group" :aria-label="t('按捕获状态筛选', 'Filter by Catch Status', '捕獲状況で絞り込む')">
              <button
                type="button"
                :aria-pressed="statusFilter === 'all'"
                class="pc-seg-btn"
                :class="{ active: statusFilter === 'all' }"
                @click="statusFilter = 'all'"
              >
                {{ tf('全部 {n}', 'All {n}', { n: totalTargets }, 'すべて {n}') }}
              </button>
              <button
                type="button"
                :aria-pressed="statusFilter === 'ready'"
                class="pc-seg-btn"
                :class="{ active: statusFilter === 'ready' }"
                @click="statusFilter = 'ready'"
              >
                {{ tf('前置已齐（{n}）', 'Prereqs met ({n})', { n: readyNowCount }, '前提達成（{n}）') }}
              </button>
              <button
                type="button"
                :aria-pressed="statusFilter === 'uncaught'"
                class="pc-seg-btn"
                :class="{ active: statusFilter === 'uncaught' }"
                @click="statusFilter = 'uncaught'"
              >
                {{ tf('未捕获（{n}）', 'Uncaught ({n})', { n: totalTargets - caughtCount }, '未捕獲（{n}）') }}
              </button>
            </div>

            <button v-if="isFiltering" type="button" class="pc-btn" @click="clearFilters">
              {{ t('清空筛选', 'Clear', '絞り込みを解除') }}
            </button>
          </div>

          <div v-if="statusFilter === 'ready'" class="pc-meta">
            {{ t('只检查常规路线中的前置捕获标记。出发前还要核对队员、道具和出现条件。', 'This checks prerequisite catch marks on the regular route only. Check your team, items and encounter conditions before leaving.', '通常ルートの前提となる捕獲記録だけを確認します。出発前にメンバー、道具、出現条件も確認してください。') }}
          </div>
          <!-- 空态 -->
          <div v-if="!visibleWaveGroups.length && !showStage3Detail" class="pc-empty" style="margin-top: 14px;">
            {{ tf('没有符合条件的神兽步骤。清空筛选条件后可查看全部 {n} 步路线。', 'No matching steps. Clear filters to view all {n} steps.', { n: totalTargets }, '該当する伝説のポケモンがいません。絞り込みを解除すると全{n}ステップが表示されます。') }}
          </div>

          <!-- 第二阶段：选中波次（或筛选态跨波次匹配） -->
          <div v-if="visibleWaveGroups.length" class="stage-block">
            <div class="wave-list">
              <div v-for="grp in visibleWaveGroups" :key="grp.key" class="wave-group">
                <div class="wave-detail-head">
                  <div class="wave-detail-left">
                    <span class="wave-name wave-number">{{ sectionNavLabel(grp.key) }}</span>
                    <span class="pc-meta">{{ tf('{c} / {tot} 已捕获', '{c} / {tot} caught', { c: grp.caught, tot: grp.steps.length }, '{c} / {tot} 捕獲済み') }}</span>
                    <span v-if="grp.allDone" class="pc-badge pc-badge-ok">{{ t('本波完成', 'Complete', 'この波は完了') }}</span>
                    <span v-else-if="grp.ready > 0" class="pc-badge pc-badge-ok">{{ tf('前置已齐 {n} 项', '{n} meet prerequisites', { n: grp.ready }, '前提達成 {n}件') }}</span>
                  </div>
                  <div v-if="selectedSection !== 'filtered-all'" class="wave-pager">
                    <button v-if="prevSectionKey" type="button" class="pc-btn pc-btn-sm" @click="selectSection(prevSectionKey)">
                      ← {{ sectionNavLabel(prevSectionKey) }}
                    </button>
                    <button v-if="nextSectionKey" type="button" class="pc-btn pc-btn-sm" @click="selectSection(nextSectionKey)">
                      {{ sectionNavLabel(nextSectionKey) }} →
                    </button>
                  </div>
                </div>

                <div class="wave-rows">
              <div
                v-for="s in grp.steps"
                :key="s.step"
                :id="`snowball-target-${s.foeId}`"
                :aria-current="nextTarget?.foeId === s.foeId ? 'step' : undefined"
                class="step-row"
                :class="{
                  caught: isCaught(s.foeId),
                  ready: !isCaught(s.foeId) && getMissingPrereqs(s.prereqs).length === 0
                }"
              >
                <!-- 已捕获行：自动收起为精简一行 -->
                <template v-if="isCaught(s.foeId)">
                  <label class="caught-line">
                    <input
                      type="checkbox"
                      class="step-checkbox"
                      :checked="true"
                      @change="toggleCaught(s.foeId)"
                    />
                    <span class="caught-name">{{ stepLabel(s.step) }} {{ pokeName(s.foeId, s.nameZh) }}</span>
                    <span class="pc-badge pc-badge-ok">{{ t('已捕获', 'Caught', '捕獲済み') }}</span>
                    <span class="pc-meta">
                      {{ regionName(s.region) }}{{ s.kind === 'roam' ? t(' · 游走', ' · Roaming', '・徘徊') : '' }} · {{ tf('胜率 {r}%', 'Win {r}%', { r: s.winRate }, '勝率 {r}%') }}
                    </span>
                  </label>
                </template>

                <!-- 未捕获行：两行布局（第一行 Boss 与出现条件，第二行出战阵容） -->
                <template v-else>
                  <div class="step-boss-row">
                    <div class="col-target">
                      <input
                        type="checkbox"
                        class="step-checkbox"
                        :aria-label="tf('标记 {name} 为已捕获', 'Mark {name} as caught', { name: pokeName(s.foeId, s.nameZh) }, '{name}を捕獲済みにする')"
                        :checked="false"
                        @change="toggleCaught(s.foeId)"
                      />
                      <PokemonSlot
                        :id="s.foeId"
                        :name="pokeName(s.foeId, s.nameZh)"
                        :sub-text="`${stepLabel(s.step)} · ${regionName(s.region)}${s.kind === 'roam' ? t(' · 游走', ' · Roaming', '・徘徊') : ''}`"
                        variant="inline"
                      />
                    </div>

                    <div class="col-stat">
                      <span
                        class="pc-badge"
                        :class="s.winRate >= 90 ? 'pc-badge-ok' : 'pc-badge-warn'"
                      >
                        {{ tf('胜率 {r}%', 'Win {r}%', { r: s.winRate }, '勝率 {r}%') }}
                      </span>
                      <span class="pc-meta">{{ tf('平均 {n} 回合', '{n} turns on average', { n: s.avgTurns }, '平均{n}ターン') }}</span>
                    </div>

                    <div
                      v-if="getSpawnInfo(s.foeId)"
                      class="boss-spawn-inline"
                      :class="{ 'has-rule': hasExtraSpawnRule(getSpawnInfo(s.foeId)) }"
                    >
                      <span class="spawn-chip loc">
                        <span class="spawn-chip-k">{{ t('地点', 'Location', '場所') }}</span>
                        <strong>{{ spawnPlace(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="showRoamChapters(getSpawnInfo(s.foeId))" class="spawn-chip loc">
                        <span class="spawn-chip-k">{{ t('游走刷新', 'Roam Ch.', '徘徊の更新') }}</span>
                        <strong>{{ spawnRoam(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="hasEnvLimit(getSpawnInfo(s.foeId))" class="spawn-chip env">
                        <span class="spawn-chip-k">{{ t('天气/时段', 'Weather/Time', '天候・時間帯') }}</span>
                        <strong>{{ spawnEnv(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="hasCondLimit(getSpawnInfo(s.foeId))" class="spawn-chip cond">
                        <span class="spawn-chip-k">{{ t('出现条件', 'Unlock', '出現条件') }}</span>
                        <strong>{{ spawnCond(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-else-if="!hasEnvLimit(getSpawnInfo(s.foeId))" class="spawn-chip open">
                        {{ t('到达地点即可遇敌', 'Available on arrival', '現地に着くと遭遇できます') }}
                      </span>
                    </div>
                  </div>

                  <div v-if="missingMembers(s).length" class="sn-requirement">
                    {{ tf('前置或队员尚未标记捕获：{names}', 'Prerequisites or teammates not marked as caught: {names}', { names: memberNames(missingMembers(s)) }, '前提のポケモンまたはメンバーが未チェックです（{names}）') }}
                  </div>
                  <details class="sn-lineup" :open="!!normalizedQuery">
                    <summary>
                      <span class="sn-show-team">{{ t('查看阵容', 'View team', '編成を表示') }}</span>
                      <span class="sn-hide-team">{{ t('收起阵容', 'Hide team', '編成を閉じる') }}</span>
                    </summary>
                    <div class="sn-shift">{{ lineupChanges.get(s.foeId) }}</div>
                  <div class="step-team-row">
                    <div class="col-team">
                      <TeamAvatarStrip
                        :ids="s.teamIds"
                        :names="s.teamIds.map((id, i) => pokeName(id, s.teamNamesZh[i]))"
                        :highlights="s.teamIds.map((id, i) => Boolean(normalizedQuery && ((s.teamNamesZh[i] || '').toLowerCase().includes(normalizedQuery) || pokeName(id).toLowerCase().includes(normalizedQuery))))"
                        show-order
                        size="md"
                      />
                    </div>
                    <a :href="challengeHref(s.foeId)" class="spawn-link primary team-challenge-link">{{ t('挑战配队 →', 'Teams →', 'チャレンジ編成 →') }}</a>
                  </div>
                  </details>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 第三阶段 · 高门槛突破与精英前置特殊形态 -->
      <div v-if="showStage3Detail" class="stage-block">
        <div class="wave-group">
          <div class="wave-detail-head">
            <div class="wave-detail-left">
              <span class="wave-name">{{ tf('第三阶段 · 高门槛与精英前置目标（{n} 个）', 'Stage 3 · Stat Barriers & Elite-Gated Forms ({n} Targets)', { n: currentPlan.specialSteps.length }, '第3段階・高難度とエリートの前提条件（{n}件）') }}</span>
              <span class="pc-meta">{{ tf('{c} / {tot} 已捕获', '{c} / {tot} caught', { c: specialCaughtCount, tot: filteredSpecialSteps.length }, '{c} / {tot} 捕獲済み') }}</span>
            </div>
            <div v-if="selectedSection === 'stage-3' && prevSectionKey" class="wave-pager">
              <button type="button" class="pc-btn pc-btn-sm" @click="selectSection(prevSectionKey)">
                ← {{ sectionNavLabel(prevSectionKey) }}
              </button>
            </div>
          </div>

          <div class="stage3-body">
            <div v-if="!filteredSpecialSteps.length" class="pc-empty">
              {{ tf('没有符合条件的第 3 阶段目标。清空筛选条件后可查看全部 {n} 个目标。', 'No matching Stage 3 entries. Clear filters to view all {n} targets.', { n: currentPlan.specialSteps.length }, '第3段階に該当する対象がありません。絞り込みを解除すると全{n}件が表示されます。') }}
            </div>

            <div v-else class="wave-rows">
              <div
                v-for="s in filteredSpecialSteps"
                :key="s.step"
                :id="`snowball-target-${s.foeId}`"
                :aria-current="nextTarget?.foeId === s.foeId ? 'step' : undefined"
                class="step-row"
                :class="{ caught: isCaught(s.foeId) }"
              >
                <template v-if="isCaught(s.foeId)">
                  <label class="caught-line">
                    <input
                      type="checkbox"
                      class="step-checkbox"
                      :checked="true"
                      @change="toggleCaught(s.foeId)"
                    />
                    <span class="caught-name">{{ stepLabel(s.step) }} {{ pokeName(s.foeId, s.nameZh) }}</span>
                    <span class="pc-badge pc-badge-ok">{{ t('已捕获', 'Caught', '捕獲済み') }}</span>
                    <span class="pc-meta">{{ regionName(s.region) }} · {{ tf('胜率 {r}%', 'Win {r}%', { r: s.winRate }, '勝率 {r}%') }}</span>
                  </label>
                </template>
                <template v-else>
                  <div class="step-boss-row">
                    <div class="col-target">
                      <input
                        type="checkbox"
                        class="step-checkbox"
                        :aria-label="tf('标记 {name} 为已捕获', 'Mark {name} as caught', { name: pokeName(s.foeId, s.nameZh) }, '{name}を捕獲済みにする')"
                        :checked="false"
                        @change="toggleCaught(s.foeId)"
                      />
                      <PokemonSlot
                        :id="s.foeId"
                        :name="pokeName(s.foeId, s.nameZh)"
                        :sub-text="`${stepLabel(s.step)} · ${regionName(s.region)}`"
                        variant="inline"
                      />
                    </div>
                    <div class="col-stat">
                      <span class="pc-badge pc-badge-ok">{{ tf('胜率 {r}%', 'Win {r}%', { r: s.winRate }, '勝率 {r}%') }}</span>
                      <span class="pc-meta">{{ tf('平均 {n} 回合', '{n} turns on average', { n: s.avgTurns }, '平均{n}ターン') }}</span>
                    </div>
                    <div
                      v-if="getSpawnInfo(s.foeId)"
                      class="boss-spawn-inline"
                      :class="{ 'has-rule': hasExtraSpawnRule(getSpawnInfo(s.foeId)) }"
                    >
                      <span class="spawn-chip loc">
                        <span class="spawn-chip-k">{{ t('地点', 'Location', '場所') }}</span>
                        <strong>{{ spawnPlace(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="hasEnvLimit(getSpawnInfo(s.foeId))" class="spawn-chip env">
                        <span class="spawn-chip-k">{{ t('天气/时段', 'Weather/Time', '天候・時間帯') }}</span>
                        <strong>{{ spawnEnv(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="hasCondLimit(getSpawnInfo(s.foeId))" class="spawn-chip cond">
                        <span class="spawn-chip-k">{{ t('出现条件', 'Unlock', '出現条件') }}</span>
                        <strong>{{ spawnCond(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                    </div>
                  </div>

                  <div v-if="missingMembers(s).length" class="sn-requirement">
                    {{ tf('前置或队员尚未标记捕获：{names}', 'Prerequisites or teammates not marked as caught: {names}', { names: memberNames(missingMembers(s)) }, '前提のポケモンまたはメンバーが未チェックです（{names}）') }}
                  </div>
                  <div class="sn-requirement">{{ specialPrereqLabel(s) }}</div>
                  <details class="sn-lineup" :open="!!normalizedQuery">
                    <summary>
                      <span class="sn-show-team">{{ t('查看阵容', 'View team', '編成を表示') }}</span>
                      <span class="sn-hide-team">{{ t('收起阵容', 'Hide team', '編成を閉じる') }}</span>
                    </summary>
                    <div class="sn-shift">{{ lineupChanges.get(s.foeId) }}</div>
                  <div class="step-team-row">
                    <div class="col-team">
                      <TeamAvatarStrip :ids="s.teamIds" :names="s.teamIds.map((id, i) => pokeName(id, s.teamNamesZh[i]))" show-order size="md" />
                    </div>
                    <a :href="challengeHref(s.foeId)" class="spawn-link primary team-challenge-link">{{ t('挑战配队 →', 'Teams →', 'チャレンジ編成 →') }}</a>
                  </div>
                  </details>
                </template>
                <details v-for="e in planPrereqs.filter(item => item.unlockId === s.foeId && item.diff !== '0')" :key="e.key" class="elite-prereq-block">
                  <summary>{{ e.diffLabel }} · {{ e.bossName }} · {{ t('查看前置阵容', 'Prerequisite team', '前提編成を見る') }}</summary>
                  <div class="ep-meta">
                    <span>{{ e.unlockText }}</span>
                    <strong>{{ e.minCost }}</strong>
                    <span v-if="e.winRate !== null">{{ tf('胜率 {r}%', 'Win rate {r}%', { r: e.winRate }, '勝率 {r}%') }}</span>
                    <span v-if="e.avgTurns !== null">{{ tf('平均 {n} 回合', '{n} turns on average', { n: e.avgTurns }, '平均{n}ターン') }}</span>
                    <a v-if="e.hasChallengeData" :href="challengeHref(e.foeId, e.diff)" class="spawn-link primary">
                      {{ t('查看首通配队', 'First-clear teams', '初クリア編成を見る') }}
                    </a>
                  </div>
                  <TeamAvatarStrip :ids="e.ids" :names="e.ids.map((id, i) => pokeName(id, e.namesZh[i]))" :captions="e.captions" show-order size="md" />
                </details>
              </div>
            </div>
          </div>
        </div>
      </div>
          <!-- 底部波次翻页条 -->
          <div v-if="selectedSection !== 'filtered-all' && (prevSectionKey || nextSectionKey)" class="sn-bottom-pager">
            <button v-if="prevSectionKey" type="button" class="pc-btn" @click="selectSection(prevSectionKey)">
              ← {{ sectionNavLabel(prevSectionKey) }}
            </button>
            <span v-else />
            <button v-if="nextSectionKey" type="button" class="pc-btn" @click="selectSection(nextSectionKey)">
              {{ sectionNavLabel(nextSectionKey) }} →
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.snowball-wrap {
  min-width: 0;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.sn-route-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  margin-bottom: 16px;
  font-size: var(--pc-fs-sm);
  line-height: 1.55;
}
.plan-switcher .pc-seg, .filter-bar .pc-seg {
  display: flex;
  width: fit-content;
  max-width: 100%;
  flex-wrap: wrap;
}
.snowball-wrap .pc-seg-btn { white-space: normal; height: auto; min-width: 0; }
.plan-switcher .pc-seg-btn { display: grid; gap: 2px; padding: 6px 16px; line-height: 1.4; }
.plan-switcher .pc-seg-btn span { font-size: var(--pc-fs-xs); font-weight: 500; }
.sn-opening, .sn-opening button, .sn-missing { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; }
.sn-opening button { gap: 4px; min-height: 36px; font-weight: 650; }
.sn-opening img { image-rendering: pixelated; }
.sn-opening button:hover, .sn-missing button { text-decoration: underline; color: var(--accent); }
.sn-missing button { min-height: 36px; font-weight: 650; }
.sn-rules { font-size: var(--pc-fs-xs); color: var(--vp-c-text-2); }
.snowball-wrap :is(button, summary, a, .sn-focus):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.sn-route-status, .sn-shift, .sn-encounter, .sn-task-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 12px;
}
.sn-route-status { color: var(--accent); font-size: var(--pc-fs-xs); }
.sn-route-status .progress-track {
  flex: 1 1 60px;
  border-radius: 2px;
  background: var(--tint);
  border-color: var(--keyline);
}
.sn-route-status .progress-fill { background: var(--accent); }
.sn-focus { min-width: 0; scroll-margin-top: calc(var(--vp-nav-height, 64px) + 54px); }
.sn-focus-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 12px;
  min-height: 36px;
  font-size: 16px;
}
.sn-focus-bar .sn-text-action { font-size: 14px; }
.sn-targets {
  display: flex;
  gap: 5px;
  align-items: stretch;
  max-width: 100%;
  padding: 4px 3px 8px;
  overflow-x: auto;
  scroll-snap-type: x proximity;
  scrollbar-width: thin;
}
.sn-targets button {
  display: grid;
  justify-items: center;
  align-content: start;
  position: relative;
  flex: 1 0 82px;
  max-width: 124px;
  padding: 4px;
  border-bottom: 3px solid var(--pc-border);
  border-radius: 5px 5px 0 0;
  background: var(--vp-c-bg-soft);
  font-weight: 650;
  font-size: 13px;
  color: var(--vp-c-text-2);
  scroll-snap-align: center;
}
.sn-targets img { image-rendering: pixelated; }
.sn-targets button:hover, .sn-targets button[aria-pressed='true'] {
  background: var(--tint);
  color: var(--accent);
  border-color: var(--accent);
}
.sn-targets button[aria-pressed='true'] { box-shadow: inset 0 0 0 1px var(--keyline); }
.sn-check { position: absolute; top: 3px; right: 6px; color: var(--pc-ok); font-weight: 800; }
.sn-completed { padding: 12px 0; color: var(--pc-ok); font-weight: 700; }
.sn-lineup > summary { display: list-item; width: fit-content; font-size: 14px; color: var(--accent); font-weight: 650; cursor: pointer; }
.sn-lineup[open] > summary .sn-show-team,
.sn-lineup:not([open]) > summary .sn-hide-team { display: none; }
.sn-lineup .sn-shift { padding: 6px 0; }
.sn-task {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 8px 0 14px;
  border-bottom: 1px solid var(--keyline);
}
.sn-task-head {
  display: grid;
  grid-template-columns: 174px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 16px;
}
.sn-portrait {
  display: grid;
  place-items: center;
  min-width: 0;
  border-radius: 6px;
  background-position: center;
  background-size: cover;
  image-rendering: pixelated;
}
.sn-portrait img { width: 100px; height: 100px; object-fit: contain; image-rendering: pixelated; filter: drop-shadow(0 2px 1px #15243645); }
.sn-portrait:hover { outline: 2px solid var(--accent); }
.sn-task-title small { display: block; color: var(--accent); font-size: 13px; font-weight: 650; }
.sn-task-meta { margin-top: 4px; }
.sn-task .sn-encounter { border-bottom: 1px dashed var(--pc-border); padding: 0 0 9px; }
.sn-task .sn-encounter strong, .sn-task .sn-shift strong { color: var(--vp-c-text-1); font-size: 14px; }
.sn-task .sn-encounter span:first-of-type { color: var(--vp-c-text-1); font-weight: 700; }
.sn-route-head .sn-task-title {
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xl) !important;
  line-height: 1.4;
  letter-spacing: 0;
}
.sn-task-meta, .sn-shift { color: var(--vp-c-text-2); font-size: var(--pc-fs-xs); }
.sn-shift strong, .sn-task-meta { color: var(--accent); font-weight: 700; }
.sn-mark {
  padding: 7px 14px;
  min-height: 40px;
  background: var(--ink);
  color: white;
  border-radius: 5px;
  box-shadow: inset 0 -3px var(--stamp);
  font-weight: 700;
}
.sn-mark:hover { background: var(--stamp); }
.sn-text-action { min-height: 36px; color: var(--accent); font-weight: 650; }
.sn-text-action:hover { text-decoration: underline; }
.sn-requirement { color: var(--pc-warn); font-size: var(--pc-fs-sm); }
.sn-encounter { padding-block: 4px; }
.sn-encounter span { color: var(--vp-c-text-2); }
.sn-starters > summary, .elite-prereq-block > summary {
  display: list-item;
  margin: 0;
  min-height: 36px;
  color: var(--accent);
  cursor: pointer;
  padding: 6px 0;
  font-weight: 700;
}
.sn-starters[open] > * + * { margin-top: 8px; }
.sn-wave-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-block: 2px 6px;
}
.sn-wave-picker {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 14px;
  min-height: 46px;
  padding: 6px 14px;
  color: white;
  background: var(--ink);
  border-top: 3px solid var(--trim);
  border-radius: 4px;
  box-shadow: 0 3px var(--stamp);
  font-size: 18px;
  font-weight: 800;
  line-height: 1.2;
}
.sn-wave-picker::after {
  content: '';
  width: 0;
  border: 6px solid transparent;
  border-bottom: 0;
  border-top-color: currentColor;
  pointer-events: none;
}
.sn-wave-picker:hover { background: var(--stamp); }
.sn-wave-picker:focus-within { outline: 2px solid var(--accent); outline-offset: 4px; }
.sn-wave-title { font-size: 21px; white-space: nowrap; }
.sn-wave-title b { font-size: 30px; line-height: 1; font-weight: 900; }
/* 原生选择框覆盖路牌，保留键盘操作和移动端系统菜单。 */
.sn-wave-picker .sn-wave-select {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  min-width: 0;
  opacity: 0;
  cursor: pointer;
  font-size: 16px;
}
.step-row { scroll-margin-top: calc(var(--vp-nav-height, 64px) + 64px); }
.step-row[aria-current] { box-shadow: inset 4px 0 var(--accent); background: var(--tint); }
.step-row[aria-current].ready { border-left-color: var(--accent); box-shadow: none; }
.snowball-wrap .step-checkbox { width: 20px; height: 20px; accent-color: var(--accent); }
.snowball-wrap .pc-badge, .sn-bottom-pager button, .wave-pager button {
  white-space: normal;
  height: auto;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.snowball-wrap .col-stat, .snowball-wrap .col-prereq, .snowball-wrap .col-target { max-width: 100%; }
.sn-side .sn-nav-sub, .sn-side .sn-nav-title { white-space: normal; overflow: visible; }
.sn-side .sn-nav-sub, .sn-side .sn-nav-pill { font-size: var(--pc-fs-xs); }
.snowball-wrap .sn-nav-item.active .sn-nav-sub { color: var(--accent); }
.sn-main .pc-panel { margin: 0; padding: 0; border: none; background: transparent; }
.sn-main .step-team-row { border-color: var(--keyline); }
.sn-main .step-team-row .col-team { flex: 1 1 100%; }
.sn-main .spawn-link.primary { color: var(--accent); border-color: var(--keyline); background: var(--tint); border-radius: 5px; }
.sn-main .spawn-link.primary:hover { color: white; background: var(--ink); }
.sn-main .spawn-chip { padding: 0; border: 0; background: transparent; }
@media (max-width: 959px) {
  .sn-layout .sn-side { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); }
  .sn-side .sn-nav-list { display: none; }
  .sn-layout .sn-side :is(input, select) { min-height: 40px; }
}
@media (max-width: 700px) {
  .sn-task-head { grid-template-columns: 112px minmax(0, 1fr); gap: 8px 12px; }
  .sn-portrait img { width: 78px; height: 78px; }
  .sn-targets button { flex-basis: 76px; }
  .sn-focus-bar .sn-text-action { font-size: 13px; }
  .sn-task-actions { grid-column: 1 / -1; }
  .sn-task-actions .sn-mark { flex: 1; }
  .plan-switcher .pc-seg { width: 100%; }
  .sn-opening { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 6px; }
  .sn-opening strong { grid-column: 1 / -1; }
  .sn-opening button { flex-wrap: nowrap; text-align: start; }
  .sn-opening img { flex: none; }
  .plan-switcher .pc-seg-btn { flex: 1 1 0; padding-inline: 4px; }
  .sn-main .stage3-body { padding: 6px 0; }
  .sn-main .step-row { padding: 10px; }
  .sn-main .sn-bottom-pager { flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) {
  .snowball-wrap :is(.sn-nav-item, .progress-fill, .spawn-link) { transition: none; }
}

/* 仿精英挑战双栏结构：左栏波次分级导航 + 右栏当前波次详情 */
.sn-layout {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.sn-main {
  min-width: 0;
}

.sn-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  margin-bottom: 0;
  min-width: 0;
}

.sn-side .sn-search,
.sn-side .sn-region-select {
  flex: none;
  width: 100%;
  min-width: 0;
  max-width: none;
  height: 32px;
  font-size: var(--pc-fs-sm);
}

.sn-side .sn-region-select {
  appearance: none;
  -webkit-appearance: none;
}

.sn-nav-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 260px;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.sn-nav-group {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.sn-group-title {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 5px 4px 3px;
  background: var(--pc-card-bg);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
}

.sn-group-items {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
  gap: 4px;
}

.sn-nav-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: var(--pc-r-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--vp-c-text-2);
  text-align: left;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.sn-nav-item:hover {
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
}

.sn-nav-item.active {
  background: var(--vp-c-brand-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.sn-nav-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}

.sn-nav-title {
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sn-nav-sub {
  font-size: 11px;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sn-nav-item.active .sn-nav-title {
  font-size: 16px;
  font-weight: 800;
}

.sn-nav-item.active .sn-nav-sub {
  color: var(--vp-c-brand-1);
  opacity: 0.85;
}

.sn-nav-pill {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: var(--pc-r-pill);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-2);
}

.sn-nav-pill.ok {
  background: var(--pc-ok-soft, rgba(16, 185, 129, 0.14));
  border-color: var(--pc-ok);
  color: var(--pc-ok);
}

.sn-nav-item.active .sn-nav-pill:not(.ok) {
  background: var(--vp-c-bg);
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.sn-nav-empty {
  padding: 10px 4px;
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
}

.wave-detail-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 12px;
  padding: 10px 14px;
  background: var(--vp-c-bg);
}

.wave-detail-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}

.wave-pager {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.sn-bottom-pager {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--pc-border);
}

@media (min-width: 960px) {
  .sn-layout {
    display: grid;
    grid-template-columns: 232px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  .sn-side {
    position: sticky;
    top: calc(var(--vp-nav-height, 64px) + 16px);
    max-height: calc(100vh - var(--vp-nav-height, 64px) - 32px);
    margin-bottom: 12px;
  }

  .sn-nav-list {
    flex: 1 1 auto;
    min-height: 0;
    max-height: none;
  }

  .sn-group-items {
    display: flex;
    flex-direction: column;
  }
}

.progress-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.progress-kpi {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.progress-main {
  font-size: var(--pc-fs-lg);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.reset-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.reset-warn {
  font-size: var(--pc-fs-xs);
  color: var(--pc-danger);
}

.progress-track {
  height: 8px;
  border-radius: var(--pc-r-pill);
  background: var(--vp-c-bg);
  border: 1px solid var(--pc-border);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--pc-ok);
  transition: width 0.25s ease;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
}

.stage-block {
  margin-top: 16px;
}

.stage-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.stage-head-left {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
}

.stage-title {
  font-size: var(--pc-fs-md);
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.wave-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wave-group {
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg);
  overflow: hidden;
}

.wave-header {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: var(--vp-c-bg);
  border: none;
  cursor: pointer;
  text-align: left;
  color: var(--vp-c-text-1);
  transition: background-color 0.14s ease;
}

.wave-header:hover {
  background: var(--vp-c-bg-soft);
}

.wave-caret {
  display: inline-block;
  font-size: var(--pc-fs-md);
  color: var(--pc-muted);
  transition: transform 0.15s ease;
}

.wave-caret.open {
  transform: rotate(90deg);
}

.wave-name {
  font-size: var(--pc-fs-md);
  font-weight: 700;
}

.wave-number {
  color: var(--accent);
  font-size: 20px;
  font-weight: 800;
  line-height: 1.3;
}

.wave-rows {
  border-top: 1px solid var(--pc-border);
}

.step-row {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
}

.step-row:last-child {
  border-bottom: none;
}

.step-row.ready {
  border-left: 3px solid var(--pc-ok);
  padding-left: 11px;
}

.step-row.caught {
  display: block;
  background: var(--vp-c-bg-soft);
  padding: 8px 14px;
}

.step-boss-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
}

.step-team-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  padding-top: 8px;
  border-top: 1px dashed var(--pc-border);
}

.caught-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}

.caught-name {
  font-size: var(--pc-fs-sm);
  font-weight: 600;
  color: var(--pc-muted);
  text-decoration: line-through;
}

.col-target {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 196px;
  flex: 0 0 auto;
}

.step-checkbox {
  width: 17px;
  height: 17px;
  accent-color: var(--vp-c-brand-1);
  flex-shrink: 0;
  cursor: pointer;
}

.col-stat {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  flex: 0 0 auto;
  min-width: 94px;
}

.boss-spawn-inline {
  flex: 1 1 260px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  min-width: 0;
}

.col-prereq {
  flex: 0 0 auto;
  min-width: 0;
}

.col-team {
  flex: 1 1 auto;
  min-width: 0;
}

.team-challenge-link {
  margin-left: auto;
  flex-shrink: 0;
}

.spawn-chip {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px;
  padding: 3px 9px;
  border-radius: var(--pc-r-sm);
  font-size: var(--pc-fs-xs);
  line-height: 1.45;
  word-break: break-word;
}

.spawn-chip-k {
  font-weight: 600;
  opacity: 0.78;
  flex-shrink: 0;
}

.spawn-chip.loc {
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  color: var(--vp-c-text-1);
}

.spawn-chip.env {
  background: var(--pc-purple-bg);
  color: var(--pc-purple);
}

.spawn-chip.cond {
  background: var(--pc-warn-bg);
  border: 1px solid color-mix(in srgb, var(--pc-warn) 45%, transparent);
  color: var(--pc-warn);
}

.spawn-chip.open {
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
  font-weight: 600;
}

.spawn-links {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  flex-shrink: 0;
}

.spawn-link {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  text-decoration: none !important;
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease;
}

.spawn-link:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.spawn-link.primary {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.spawn-link.primary:hover {
  background: var(--vp-c-brand-1);
  color: #ffffff;
}

.stage3-body {
  padding: 12px;
  border-top: 1px solid var(--pc-border);
}

.elite-prereq-block {
  font-size: var(--pc-fs-sm);
  border-top: 1px dashed var(--keyline);
}
.elite-prereq-block .ep-meta { margin-bottom: 8px; }

.ep-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.ep-cost {
  white-space: normal;
  height: auto;
  line-height: 1.4;
}

@media (max-width: 720px) {
  .col-target {
    min-width: 0;
    flex: 1 1 auto;
  }
  .col-stat {
    min-width: 0;
    align-items: flex-end;
  }
  .boss-spawn-inline {
    flex: 1 0 100%;
  }
  .spawn-links {
    margin-left: 0;
  }
}
</style>
