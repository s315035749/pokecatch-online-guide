<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import snowballData from '../../data/snowball.json';
import pokedexFull from '../../data/pokedex-full.json';
import challengesData from '../../data/legend-challenges.json';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import PokemonSlot from './PokemonSlot.vue';
import TeamAvatarStrip from './TeamAvatarStrip.vue';

const { isEn, t, tf, localePath, pokeName, regionName } = useLocale();
const { trCostText } = useDomainI18n();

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

const legendInfoMap = new Map<number, LegendSpawnInfo>();
for (const entry of (pokedexFull as { list?: { id: number; legendInfo?: LegendSpawnInfo | null }[] }).list || []) {
  if (entry.legendInfo) {
    legendInfoMap.set(entry.id, entry.legendInfo);
  }
}

function getSpawnInfo(foeId: number): LegendSpawnInfo | null {
  return legendInfoMap.get(foeId) || null;
}

function spawnPlace(info: LegendSpawnInfo) {
  return isEn.value ? info.placeEn || info.place : info.place;
}
function spawnRoam(info: LegendSpawnInfo) {
  return isEn.value ? info.roamChaptersEn || info.roamChapters : info.roamChapters;
}
function spawnEnv(info: LegendSpawnInfo) {
  return isEn.value ? info.envEn || info.env : info.env;
}
function spawnCond(info: LegendSpawnInfo) {
  return isEn.value ? info.condEn || info.cond : info.cond;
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

const liveElitePrereqs = computed(() =>
  ELITE_PREREQ_SPECS.filter((spec) => {
    const targetPool = isFiltering.value ? filteredSpecialSteps.value : currentPlan.value.specialSteps;
    return targetPool.some((step) => step.foeId === spec.unlockId);
  }).map((spec) => {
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
      ? t('裸面板 R0', 'Bare R0')
      : tier ? tf('闪光+2项满口味 {rank}', 'Shiny + 2 Max Tastes {rank}', { rank: tier.split('_').pop()! }) : '-';
    const unlockName = isEn.value ? spec.unlockItemEn || pokeName(spec.unlockId) : spec.unlockNameZh;
    return {
      ...spec,
      diffLabel: isEn.value ? spec.diffLabelEn : spec.diffLabelZh,
      bossName: pokeName(spec.foeId, spec.bossNameZh),
      unlockText: spec.diff === '0'
        ? t(`解锁 ${spec.unlockNameZh}`, spec.unlockItemEn)
        : tf('解锁 {u}', 'Unlocks {u}', { u: unlockName }),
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

function specialWinRateLabel(step: SpecialStep) {
  return (isEn.value ? step.tierLabelEn || step.tierLabel : step.tierLabel)
    || tf('裸面板 {r}%', 'Bare {r}%', { r: step.winRate });
}

function specialPrereqLabel(step: SpecialStep) {
  return (isEn.value ? step.prereqNoteEn || step.prereqNote : step.prereqNote)
    || t('需先过上方精英前置', 'Clear Elite Prereq First');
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

const caughtSet = ref<Set<number>>(new Set());
const regionFilter = ref('all');
const statusFilter = ref<'all' | 'ready' | 'uncaught'>('all');
const query = ref('');
const confirmReset = ref(false);
const selectedSection = ref('w-1');

watch(selectedPlanId, () => {
  selectedSection.value = isFiltering.value
    ? 'filtered-all'
    : (allWaveNumbers.value.length ? `w-${allWaveNumbers.value[0]}` : 'stage-3');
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
    // 忽略本地存储异常
  }
});

watch(
  caughtSet,
  (val) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...val]));
    } catch {
      // 忽略本地存储异常
    }
  },
  { deep: true }
);

function toggleCaught(id: number) {
  const next = new Set(caughtSet.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  caughtSet.value = next;
}

function isCaught(id: number) {
  return caughtSet.value.has(id);
}

function getMissingPrereqs(prereqs: { id: number; nameZh: string }[]) {
  return prereqs.filter((p) => !caughtSet.value.has(p.id));
}

const allWaveNumbers = computed(() => {
  const waves = new Set<number>();
  currentPlan.value.mainSteps.forEach((s) => waves.add(s.wave));
  return [...waves].sort((a, b) => a - b);
});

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

watch(isFiltering, (filtering) => {
  if (filtering) {
    selectedSection.value = 'filtered-all';
  } else if (selectedSection.value === 'filtered-all') {
    selectedSection.value = orderedNavKeys.value[0] || 'w-1';
  }
});

watch(orderedNavKeys, (keys) => {
  if (!keys.length) return;
  if (selectedSection.value === 'filtered-all') {
    if (!isFiltering.value) selectedSection.value = keys[0];
    return;
  }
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
  if (key === 'stage-3') return t('第三阶段 · 突破与特殊形态', 'Stage 3 · Finale');
  const w = Number(key.replace(/^w-/, ''));
  return tf('第 {w} 波', 'Wave {w}', { w });
}

function selectSection(key: string) {
  selectedSection.value = key;
}

function clearFilters() {
  regionFilter.value = 'all';
  statusFilter.value = 'all';
  query.value = '';
  selectedSection.value = orderedNavKeys.value[0] || 'w-1';
}

function resetProgress() {
  caughtSet.value = new Set();
  confirmReset.value = false;
}
</script>

<template>
  <div class="snowball-wrap">
    <!-- 第一阶段：方案切换 + 4 只核心起步非传说 -->
    <div class="pc-panel">
      <div v-if="plans.length > 1" class="plan-switcher">
        <div class="pc-seg" role="tablist" :aria-label="t('选择起步方案', 'Select Starter Plan')">
          <button
            v-for="p in plans"
            :key="p.id"
            type="button"
            role="tab"
            :aria-selected="selectedPlanId === p.id"
            class="pc-seg-btn"
            :class="{ active: selectedPlanId === p.id }"
            @click="selectedPlanId = p.id"
          >
            {{ isEn ? p.labelEn || p.label : p.label }}
          </button>
        </div>
      </div>

      <div class="pc-hero-banner" style="margin-bottom: 14px;">
        <h3 class="banner-title">{{ t('第 1 阶段 · 零传说起步', 'Stage 1 · 0-Legendary Start') }}</h3>
        <div class="pc-kpi-row">
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('起步非传说', 'Starters') }}</div>
            <div class="pc-kpi-val">{{ tf('{n} 只', '{n}', { n: currentPlan.starters.ids.length }) }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('总波次', 'Total Waves') }}</div>
            <div class="pc-kpi-val">{{ tf('{w} 波', '{w}', { w: allWaveNumbers.length }) }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ tf('{n} 步最低胜率', 'Min Win Rate ({n})', { n: currentPlan.mainSteps.length }) }}</div>
            <div class="pc-kpi-val ok">{{ currentPlan.starters.minStepWinRate }}%</div>
          </div>
        </div>
      </div>

      <div class="starter-grid-4" :style="{ '--starter-cols': Math.min(4, currentPlan.starters.ids.length) }">
        <PokemonSlot
          v-for="(id, idx) in currentPlan.starters.ids"
          :key="`${currentPlan.id}-${id}`"
          :id="id"
          :name="pokeName(id, currentPlan.starters.namesZh[idx])"
          :slot-no="idx + 1"
          :badge-text="t('起步必练', 'Core')"
          badge-tone="ok"
          variant="card"
        />
      </div>
    </div>

    <!-- 进度条与左栏分波索引 + 右栏详情（仿精英挑战双栏结构） -->
    <div class="sn-layout">
      <!-- 左栏：波次与阶段分级导航 -->
      <aside class="pc-panel sn-side" :aria-label="t('波次与阶段导航', 'Wave & Stage Navigation')">
        <input
          v-model="query"
          class="pc-input sn-search"
          type="search"
          :placeholder="t('搜索神兽或队员名', 'Search boss or member')"
          :aria-label="t('搜索神兽或队员名', 'Search boss or member')"
        />
        <select v-model="regionFilter" class="pc-select sn-region-select" :aria-label="t('按地区筛选', 'Filter by Region')">
          <option value="all">{{ t('全部地区', 'All Regions') }}</option>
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
              <span class="sn-nav-title">{{ t('全部匹配结果', 'All Matches') }}</span>
              <span class="sn-nav-sub">{{ tf('跨波次共 {n} 项', '{n} total', { n: totalFilteredCount }) }}</span>
            </div>
            <span class="sn-nav-pill">{{ totalFilteredCount }}</span>
          </button>

          <div v-if="waveGroups.length" class="sn-nav-group" role="group" :aria-label="t('第二阶段 · 裸面板路线', 'Stage 2 · Bare Route')">
            <div class="sn-group-title" aria-hidden="true">{{ tf('第二阶段 · 裸面板（{n} 波）', 'Stage 2 · Bare ({n} Waves)', { n: waveGroups.length }) }}</div>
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
                  <span class="sn-nav-title">{{ tf('第 {w} 波', 'Wave {w}', { w: grp.wave }) }}</span>
                </div>
                <span class="sn-nav-pill" :class="{ ok: grp.allDone }">{{ grp.caught }}/{{ grp.steps.length }}</span>
              </button>
            </div>
          </div>

          <div
            v-if="filteredSpecialSteps.length > 0 || !isFiltering"
            class="sn-nav-group"
            role="group"
            :aria-label="t('第三阶段 · 高门槛与精英前置', 'Stage 3 · Finale')"
          >
            <div class="sn-group-title" aria-hidden="true">{{ t('第三阶段 · 收官突破', 'Stage 3 · Finale') }}</div>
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
                  <span class="sn-nav-title">{{ t('高门槛与精英前置', 'Barriers & Elites') }}</span>
                </div>
                <span class="sn-nav-pill" :class="{ ok: filteredSpecialSteps.length > 0 && specialCaughtCount === filteredSpecialSteps.length }">
                  {{ specialCaughtCount }}/{{ filteredSpecialSteps.length }}
                </span>
              </button>
            </div>
          </div>

          <div v-if="!waveGroups.length && !filteredSpecialSteps.length" class="sn-nav-empty">
            {{ t('没有匹配的波次。', 'No matching waves.') }}
          </div>
        </div>
      </aside>

      <!-- 右栏：当前波次 / 阶段详情 -->
      <section class="sn-main">
        <div class="pc-panel">
          <div class="progress-head">
            <div class="progress-kpi">
              <span class="progress-main">
                {{ tf('捕获进度 {c} / {tot}（{pct}%）', 'Caught {c} / {tot} ({pct}%)', { c: caughtCount, tot: totalTargets, pct: progressPct }) }}
              </span>
              <span class="pc-badge pc-badge-ok">{{ tf('当前可打 {n} 只', '{n} Ready Now', { n: readyNowCount }) }}</span>
            </div>

            <div class="reset-box">
              <template v-if="!confirmReset">
                <button
                  type="button"
                  class="pc-btn pc-btn-sm pc-btn-danger"
                  :disabled="caughtCount === 0"
                  @click="confirmReset = true"
                >
                  {{ t('重置进度', 'Reset Progress') }}
                </button>
              </template>
              <template v-else>
                <span class="reset-warn">{{ t('清空本地捕获记录，无法恢复', 'Clears local progress — cannot undo') }}</span>
                <button type="button" class="pc-btn pc-btn-sm pc-btn-danger" @click="resetProgress">
                  {{ t('确认重置', 'Confirm Reset') }}
                </button>
                <button type="button" class="pc-btn pc-btn-sm" @click="confirmReset = false">
                  {{ t('取消', 'Cancel') }}
                </button>
              </template>
            </div>
          </div>

          <div class="progress-track" role="progressbar" :aria-valuenow="progressPct" aria-valuemin="0" aria-valuemax="100">
            <div class="progress-fill" :style="{ width: `${progressPct}%` }" />
          </div>

          <div class="filter-bar">
            <div class="pc-seg" role="tablist" :aria-label="t('按捕获状态筛选', 'Filter by Catch Status')">
              <button
                type="button"
                role="tab"
                :aria-selected="statusFilter === 'all'"
                class="pc-seg-btn"
                :class="{ active: statusFilter === 'all' }"
                @click="statusFilter = 'all'"
              >
                {{ tf('全部 {n}', 'All {n}', { n: totalTargets }) }}
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="statusFilter === 'ready'"
                class="pc-seg-btn"
                :class="{ active: statusFilter === 'ready' }"
                @click="statusFilter = 'ready'"
              >
                {{ tf('阵容已齐（{n}）', 'Ready ({n})', { n: readyNowCount }) }}
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="statusFilter === 'uncaught'"
                class="pc-seg-btn"
                :class="{ active: statusFilter === 'uncaught' }"
                @click="statusFilter = 'uncaught'"
              >
                {{ tf('未捕获（{n}）', 'Uncaught ({n})', { n: totalTargets - caughtCount }) }}
              </button>
            </div>

            <button v-if="isFiltering" type="button" class="pc-btn" @click="clearFilters">
              {{ t('清空筛选', 'Clear') }}
            </button>
          </div>

          <!-- 空态 -->
          <div v-if="!visibleWaveGroups.length && !showStage3Detail" class="pc-empty" style="margin-top: 14px;">
            {{ tf('没有符合条件的神兽步骤。清空筛选条件后可查看全部 {n} 步路线。', 'No matching steps. Clear filters to view all {n} steps.', { n: totalTargets }) }}
          </div>

          <!-- 第二阶段：选中波次（或筛选态跨波次匹配） -->
          <div v-if="visibleWaveGroups.length" class="stage-block">
            <div class="wave-list">
              <div v-for="grp in visibleWaveGroups" :key="grp.key" class="wave-group">
                <div class="wave-detail-head">
                  <div class="wave-detail-left">
                    <span class="wave-name">{{ tf('第 {w} 波', 'Wave {w}', { w: grp.wave }) }}</span>
                    <span class="pc-meta">{{ tf('{c} / {tot} 已捕获', '{c} / {tot} caught', { c: grp.caught, tot: grp.steps.length }) }}</span>
                    <span v-if="grp.allDone" class="pc-badge pc-badge-ok">{{ t('本波完成', 'Complete') }}</span>
                    <span v-else-if="grp.ready > 0" class="pc-badge pc-badge-ok">{{ tf('阵容已齐 {n} 只', '{n} Ready', { n: grp.ready }) }}</span>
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
                    <span class="caught-name">#{{ s.step }} {{ pokeName(s.foeId, s.nameZh) }}</span>
                    <span class="pc-badge pc-badge-ok">{{ t('已捕获', 'Caught') }}</span>
                    <span class="pc-meta">
                      {{ regionName(s.region) }}{{ s.kind === 'roam' ? t(' · 游走', ' · Roaming') : '' }} · {{ tf('胜率 {r}%', 'Win {r}%', { r: s.winRate }) }}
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
                        :aria-label="tf('标记 {name} 为已捕获', 'Mark {name} as caught', { name: pokeName(s.foeId, s.nameZh) })"
                        :checked="false"
                        @change="toggleCaught(s.foeId)"
                      />
                      <PokemonSlot
                        :id="s.foeId"
                        :name="pokeName(s.foeId, s.nameZh)"
                        :sub-text="`#${s.step} · ${regionName(s.region)}${s.kind === 'roam' ? t(' · 游走', ' · Roaming') : ''}`"
                        variant="inline"
                      />
                    </div>

                    <div class="col-stat">
                      <span
                        class="pc-badge"
                        :class="s.winRate >= 90 ? 'pc-badge-ok' : 'pc-badge-warn'"
                      >
                        {{ tf('胜率 {r}%', 'Win {r}%', { r: s.winRate }) }}
                      </span>
                      <span class="pc-meta">{{ tf('{n} 回合', '{n} turns', { n: s.avgTurns }) }}</span>
                    </div>

                    <div
                      v-if="getSpawnInfo(s.foeId)"
                      class="boss-spawn-inline"
                      :class="{ 'has-rule': hasExtraSpawnRule(getSpawnInfo(s.foeId)) }"
                    >
                      <span class="spawn-chip loc">
                        <span class="spawn-chip-k">{{ t('地点', 'Location') }}</span>
                        <strong>{{ spawnPlace(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="showRoamChapters(getSpawnInfo(s.foeId))" class="spawn-chip loc">
                        <span class="spawn-chip-k">{{ t('游走刷新', 'Roam Ch.') }}</span>
                        <strong>{{ spawnRoam(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="hasEnvLimit(getSpawnInfo(s.foeId))" class="spawn-chip env">
                        <span class="spawn-chip-k">{{ t('天气/时段', 'Weather/Time') }}</span>
                        <strong>{{ spawnEnv(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="hasCondLimit(getSpawnInfo(s.foeId))" class="spawn-chip cond">
                        <span class="spawn-chip-k">{{ t('出现条件', 'Unlock') }}</span>
                        <strong>{{ spawnCond(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-else-if="!hasEnvLimit(getSpawnInfo(s.foeId))" class="spawn-chip open">
                        {{ t('到达地点即可遇敌', 'Available on arrival') }}
                      </span>
                    </div>
                  </div>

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
                    <a :href="challengeHref(s.foeId)" class="spawn-link primary team-challenge-link">{{ t('挑战配队 →', 'Teams →') }}</a>
                  </div>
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
              <span class="wave-name">{{ tf('第三阶段 · 高门槛与精英前置目标（{n} 个）', 'Stage 3 · Stat Barriers & Elite-Gated Forms ({n} Targets)', { n: currentPlan.specialSteps.length }) }}</span>
              <span class="pc-meta">{{ tf('{c} / {tot} 已捕获', '{c} / {tot} caught', { c: specialCaughtCount, tot: filteredSpecialSteps.length }) }}</span>
            </div>
            <div v-if="selectedSection === 'stage-3' && prevSectionKey" class="wave-pager">
              <button type="button" class="pc-btn pc-btn-sm" @click="selectSection(prevSectionKey)">
                ← {{ sectionNavLabel(prevSectionKey) }}
              </button>
            </div>
          </div>

          <div class="stage3-body">
            <div class="elite-prereq-block">
              <div class="elite-prereq-head">
                <strong>{{ tf('高门槛突破与精英前置配置（{n} 战）', 'Stat Barrier & Elite Prerequisite Teams ({n} Fights)', { n: liveElitePrereqs.length }) }}</strong>
              </div>

              <div class="elite-prereq-list">
                <div v-for="e in liveElitePrereqs" :key="e.key" class="elite-prereq-card">
                  <div class="ep-top">
                    <div class="ep-title">
                      <span class="pc-badge pc-badge-purple">{{ e.diffLabel }}</span>
                      <strong>{{ e.bossName }}</strong>
                      <span class="pc-meta">→ {{ e.unlockText }}</span>
                      <span v-if="e.isZeroLegend" class="pc-badge pc-badge-ok">{{ t('0 传说', '0 Legend') }}</span>
                    </div>
                    <div class="ep-meta">
                      <span v-if="e.winRate !== null" class="pc-badge" :class="e.winRate >= 80 ? 'pc-badge-ok' : e.winRate >= 25 ? 'pc-badge-warn' : 'pc-badge-neutral'">{{ tf('胜率 {r}%', 'Win {r}%', { r: e.winRate }) }}</span>
                      <span v-if="e.avgTurns !== null" class="pc-meta">{{ tf('{n} 回合', '{n} turns', { n: e.avgTurns }) }}</span>
                      <span class="pc-badge pc-badge-warn ep-cost">{{ e.minCost }}</span>
                      <a v-if="e.hasChallengeData" :href="challengeHref(e.foeId, e.diff)" class="spawn-link primary">
                        {{ t('查看首通配队 →', 'View first-clear teams →') }}
                      </a>
                    </div>
                  </div>
                  <TeamAvatarStrip
                    :ids="e.ids"
                    :names="e.ids.map((id, i) => pokeName(id, e.namesZh[i]))"
                    :captions="e.captions"
                    show-order
                    size="md"
                  />
                </div>
              </div>
            </div>

            <div v-if="!filteredSpecialSteps.length" class="pc-empty">
              {{ tf('没有符合条件的第 3 阶段目标。清空筛选条件后可查看全部 {n} 个目标。', 'No matching Stage 3 entries. Clear filters to view all {n} targets.', { n: currentPlan.specialSteps.length }) }}
            </div>

            <div v-else class="wave-rows">
              <div
                v-for="s in filteredSpecialSteps"
                :key="s.step"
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
                    <span class="caught-name">#{{ s.step }} {{ pokeName(s.foeId, s.nameZh) }}</span>
                    <span class="pc-badge pc-badge-ok">{{ t('已捕获', 'Caught') }}</span>
                    <span class="pc-meta">{{ regionName(s.region) }} · {{ specialWinRateLabel(s) }}</span>
                  </label>
                </template>
                <template v-else>
                  <div class="step-boss-row">
                    <div class="col-target">
                      <input
                        type="checkbox"
                        class="step-checkbox"
                        :aria-label="tf('标记 {name} 为已捕获', 'Mark {name} as caught', { name: pokeName(s.foeId, s.nameZh) })"
                        :checked="false"
                        @change="toggleCaught(s.foeId)"
                      />
                      <PokemonSlot
                        :id="s.foeId"
                        :name="pokeName(s.foeId, s.nameZh)"
                        :sub-text="`#${s.step} · ${regionName(s.region)}`"
                        variant="inline"
                      />
                    </div>
                    <div class="col-stat">
                      <span class="pc-badge pc-badge-ok">{{ specialWinRateLabel(s) }}</span>
                      <span class="pc-meta">{{ tf('{n} 回合', '{n} turns', { n: s.avgTurns }) }}</span>
                    </div>
                    <div
                      v-if="getSpawnInfo(s.foeId)"
                      class="boss-spawn-inline"
                      :class="{ 'has-rule': hasExtraSpawnRule(getSpawnInfo(s.foeId)) }"
                    >
                      <span class="spawn-chip loc">
                        <span class="spawn-chip-k">{{ t('地点', 'Location') }}</span>
                        <strong>{{ spawnPlace(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="hasEnvLimit(getSpawnInfo(s.foeId))" class="spawn-chip env">
                        <span class="spawn-chip-k">{{ t('天气/时段', 'Weather/Time') }}</span>
                        <strong>{{ spawnEnv(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                      <span v-if="hasCondLimit(getSpawnInfo(s.foeId))" class="spawn-chip cond">
                        <span class="spawn-chip-k">{{ t('出现条件', 'Unlock') }}</span>
                        <strong>{{ spawnCond(getSpawnInfo(s.foeId)!) }}</strong>
                      </span>
                    </div>
                  </div>

                  <div class="step-team-row">
                    <div class="col-prereq">
                      <span class="pc-badge pc-badge-warn">{{ specialPrereqLabel(s) }}</span>
                    </div>
                    <div class="col-team">
                      <TeamAvatarStrip :ids="s.teamIds" :names="s.teamIds.map((id, i) => pokeName(id, s.teamNamesZh[i]))" show-order size="md" />
                    </div>
                    <a :href="challengeHref(s.foeId)" class="spawn-link primary team-challenge-link">{{ t('挑战配队 →', 'Teams →') }}</a>
                  </div>
                </template>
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
.plan-switcher {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--pc-border);
}

.banner-title {
  margin: 4px 0 0 !important;
  font-size: var(--pc-fs-lg) !important;
  font-weight: 700 !important;
  border: none !important;
  padding: 0 !important;
}

.starter-grid-4 {
  display: grid;
  grid-template-columns: repeat(var(--starter-cols, 4), minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 820px) {
  .starter-grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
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
  margin-bottom: 14px;
}

.elite-prereq-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 10px;
  margin-bottom: 10px;
  font-size: var(--pc-fs-sm);
}

.elite-prereq-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.elite-prereq-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
}

.ep-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 12px;
}

.ep-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: var(--pc-fs-sm);
}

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
