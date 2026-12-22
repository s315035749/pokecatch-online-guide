<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import ugData from '../../data/underground-full.json';
import metaData from '../../data/meta.json';
import pokemonIndex from '../../data/pokemon-index.json';
import { undergroundGuideMode, undergroundTheme, type UndergroundThemeKey } from '../utils/pageContext';
import { getTypeTextColor } from '../utils/typeColor';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { pokemonSpriteUrl } from '../utils/sprite';
import PokemonSlot from './PokemonSlot.vue';
import UndergroundDailyBatches from './UndergroundDailyBatches.vue';
import UndergroundBoxPlanner from './UndergroundBoxPlanner.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { pushTripRequest } from '../utils/undergroundSimulation.mjs';
import SupremeGeodeGuide from './SupremeGeodeGuide.vue';

const { t, tf, pokeName, typeName } = useLocale();
const { trFlavor, trUgTheme } = useDomainI18n();

interface PoolMon {
  id: number;
  nameZh: string;
  types: string[];
  typesZh: string[];
  flavorZh: string;
  hateZh?: string;
  isLegend: boolean;
  isMega?: boolean;
  soloR0: number;
  soloR5?: number;
}

interface StartFloorRow {
  fromFloor: number;
  avgFloor: number;
  avgFloorExact?: number;
  seFloor?: number;
  runs: number;
  maxFloor: number;
  hitMaxRate?: number;
  durationMin: number;
  shardEqPerHour: number;
  directShards: number;
  geodeShards: number;
  shardEq: number;
  g2: number;
  g3: number;
  g4?: number;
  gold: number;
}

interface PushTierStat {
  bestFromFloor: number;
  avgFloor: number;
  maxFloor: number;
  bestPushFromFloor?: number;
  bestPushAvgFloor?: number;
  bestPushMaxFloor?: number;
  bestPushShardEq?: number;
  bestPushDurationMin?: number;
  from1AvgFloor: number;
  from1MaxFloor: number;
  shardEq: number;
  directShards: number;
  g2: number;
  g3: number;
  g4?: number;
  gold: number;
  durationMin: number;
  shardEqPerHour: number;
  byFromFloor: StartFloorRow[];
}

interface MaxPushTeam {
  tierNo: number;
  ids: number[];
  namesZh: string[];
  typesZh?: string[][];
  flavors: string[];
  hateFlavors?: string[];
  isLegends: boolean[];
  isMegas?: boolean[];
  legendCount: number;
  megaCount?: number;
  bestPushFromFloor: number;
  avgFloor: number;
  avgFloorExact?: number;
  seFloor?: number;
  sampleRuns: number;
  maxFloor: number;
  hitMaxRate?: number;
  shardEq: number;
  durationMin: number;
  r5: PushTierStat;
}

interface UgTheme {
  key: UndergroundThemeKey;
  zh: string;
  shortZh: string;
  types: string[];
  typesZh: string[];
  legPool: PoolMon[];
  legPoolNoLegMega?: PoolMon[];
  nonLegPool: PoolMon[];
  nonLegPoolNoFarmMega?: PoolMon[];
  maxPushWithLegendTeams?: MaxPushTeam[];
  maxPushNoLegMegaTeams?: MaxPushTeam[];
  maxPushNoFarmRegMegaTeams?: MaxPushTeam[];
  maxPushNoLegOrFarmMegaTeams?: MaxPushTeam[];
  maxPushNonLegendTeams?: MaxPushTeam[];
  maxPushNonLegendNoFarmMegaTeams?: MaxPushTeam[];
}

const data = ugData as unknown as {
  generatedFrom: { gameVersion: string };
  verifiedAgainst: { gameVersion: string };
  maxPushMeta: { r5AllShiny: boolean };
  stamina: {
    teamSize: number;
    baseSlots: number;
    maxSlots: number;
    slotCosts: number[];
    baseDailyTrips: number;
    extraTripsPerSlot?: number[];
    maxDailyTrips: number;
    baseUniqueMons: number;
    maxUniqueMons: number;
    maxFloors: number;
    supremeGemShardEq?: number;
    supremeGemInCounter?: boolean;
    startFloors: number[];
  };
  themes: UgTheme[];
};

const typeMap = metaData.types as Record<string, { zh: string; color: string }>;
const pokedex = pokemonIndex as Record<string, { num?: number }>;

// 三模式切换：四槽日常派队 / 单副本最高冲层（不限出场） / 懒人有啥上啥
const viewMode = undergroundGuideMode;
const source = ref<'public' | 'box'>('public');
let previousMode = viewMode.value;
watch(source, value => {
  if (value === 'box') {
    previousMode = viewMode.value;
    viewMode.value = 'push';
  } else viewMode.value = previousMode;
});
const guideModes = computed(() => [
  { key: 'push', label: t('今天怎么派队', 'Daily dispatch') },
  { key: 'maxpush', label: t('单副本极限冲层', 'Max push') },
  { key: 'pool', label: t('自选队员', 'Choose members') }
] as const);
const themeHeading = ref<HTMLElement | null>(null);

function selectTheme(key: UndergroundThemeKey) {
  undergroundTheme.value = key;
  themeHeading.value?.focus({ preventScroll: true });
  themeHeading.value?.scrollIntoView({ block: 'start' });
}
onMounted(() => { viewMode.value = 'push'; });
// 三个独立候选池开关：含传说 / 含传说 Mega / 含刷取非传说 Mega
const includeLegend = ref<boolean>(true);
const includeLegMega = ref<boolean>(true);
const includeFarmRegMega = ref<boolean>(true);
type PoolMode =
  | 'withLegend'
  | 'noLegMega'
  | 'noFarmRegMega'
  | 'noLegOrFarmMega'
  | 'nonLegend'
  | 'nonLegendNoFarmMega';

const poolMode = computed<PoolMode>(() => {
  if (!includeLegend.value) {
    return includeFarmRegMega.value ? 'nonLegend' : 'nonLegendNoFarmMega';
  }
  if (includeLegMega.value && includeFarmRegMega.value) return 'withLegend';
  if (!includeLegMega.value && includeFarmRegMega.value) return 'noLegMega';
  if (includeLegMega.value && !includeFarmRegMega.value) return 'noFarmRegMega';
  return 'noLegOrFarmMega';
});
const failedSpriteIds = ref<Record<number, number>>({});

const currentTheme = computed<UgTheme>(
  () => data.themes.find((t) => t.key === undergroundTheme.value) || data.themes[0]
);

function pickMaxPushTeams(th: UgTheme, mode: PoolMode): MaxPushTeam[] {
  if (mode === 'nonLegend') return th.maxPushNonLegendTeams || [];
  if (mode === 'nonLegendNoFarmMega') return th.maxPushNonLegendNoFarmMegaTeams || [];
  if (mode === 'noLegMega') return th.maxPushNoLegMegaTeams || [];
  if (mode === 'noFarmRegMega') return th.maxPushNoFarmRegMegaTeams || [];
  if (mode === 'noLegOrFarmMega') return th.maxPushNoLegOrFarmMegaTeams || [];
  return th.maxPushWithLegendTeams || [];
}

function formatMeanFloor(tm: { avgFloor: number; avgFloorExact?: number }) {
  return tm.avgFloorExact != null ? tm.avgFloorExact.toFixed(1) : String(tm.avgFloor);
}

const activeMaxPushTeams = computed<MaxPushTeam[]>(() => {
  const th = currentTheme.value;
  if (!th) return [];
  return pickMaxPushTeams(th, poolMode.value);
});

const allThemeMaxPushChampions = computed(() =>
  data.themes.map((th) => {
    const list = pickMaxPushTeams(th, poolMode.value);
    return {
      theme: th,
      champ: list[0] || null
    };
  })
);

const dailyLimits = computed(() => {
  const limits = [data.stamina.baseDailyTrips];
  for (const extra of data.stamina.extraTripsPerSlot || []) limits.push(limits[limits.length - 1] + extra);
  return limits.join(' / ');
});

const supremeGemEqText = computed(() => (data.stamina.supremeGemShardEq ?? 5000).toLocaleString('en-US'));

const activePool = computed<PoolMon[]>(() => {
  const th = currentTheme.value;
  if (!th) return [];
  const regList = includeFarmRegMega.value
    ? th.nonLegPool || []
    : th.nonLegPoolNoFarmMega || (th.nonLegPool || []).filter((m) => !m.isMega);
  if (!includeLegend.value) {
    return regList;
  }
  const legList = includeLegMega.value
    ? th.legPool || []
    : th.legPoolNoLegMega || (th.legPool || []).filter((m) => !(m.isLegend && m.isMega));
  return [...legList, ...regList].sort(
    (a, b) => (b.soloR5 ?? b.soloR0) - (a.soloR5 ?? a.soloR0) || b.soloR0 - a.soloR0
  );
});

function shortName(name: string) {
  return name.replace(/^酋雷姆[（(](焰白酋雷姆|暗黑酋雷姆)[）)]$/, '$1');
}

function getTypeStyle(typeKey: string) {
  return {
    backgroundColor: typeMap[typeKey]?.color || '#7c8696',
    color: getTypeTextColor(typeKey)
  };
}

function teamCompLabel(legendCount: number, megaCount = 0) {
  const base =
    legendCount === 0
      ? t('纯非传说', '0-Legend')
      : legendCount === 3
        ? t('3 传说', '3 Legendaries')
        : tf('{l} 传说 + {r} 非传说', '{l} Leg + {r} Reg', { l: legendCount, r: 3 - legendCount });
  return megaCount > 0 ? `${base} · 1 Mega` : base;
}

function defaultHateFlavor(flavorZh: string) {
  return flavorZh === '辣' ? '涩' : '辣';
}

function slotSubText(flavorZh: string, hateFlavorZh?: string) {
  const hate = hateFlavorZh || defaultHateFlavor(flavorZh);
  return `${trFlavor(flavorZh)} +20% · ${t('厌恶', 'Hate')} ${trFlavor(hate)}`;
}

function flavorDetail(flavorZh: string, hateFlavorZh?: string) {
  const boost = flavorZh === '涩' ? t('涩（特攻 +20%）', 'Dry (SpA +20%)') : t('辣（物攻 +20%）', 'Spicy (Atk +20%)');
  const hate = hateFlavorZh || defaultHateFlavor(flavorZh);
  return `${boost} · ${t('厌恶', 'Hate')} ${trFlavor(hate)}`;
}

function formatDuration(min: number) {
  if (min < 60) return tf('{m}分', '{m}m', { m: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? tf('{h}时{m}分', '{h}h {m}m', { h, m }) : tf('{h}小时', '{h}h', { h });
}

function poolSpriteUrl(id: number) {
  const stage = failedSpriteIds.value[id] || 0;
  const dexNum = pokedex[String(id)]?.num;
  if (stage === 0) return pokemonSpriteUrl(id, dexNum);
  const fallbackNum = dexNum ?? id;
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${fallbackNum}.png`;
}

function onSpriteError(id: number) {
  const stage = failedSpriteIds.value[id] || 0;
  failedSpriteIds.value = {
    ...failedSpriteIds.value,
    [id]: stage + 1
  };
}

const farmedMegaHelp = computed(() => t( '关闭后排除 29 只概率刷取的非传说 Mega。保留主线赠送池 7 形态（单档必得 4 只：Ch.86 关都御三家四选一 + 大嘴娃/路卡利欧/班基拉斯，其余 3 只御三家需野生刷取；每队关都御三家至多上 1 只）与 6 只里程碑必给 Mega。', 'When off, excludes 29 RNG-farmed regular Megas. Keeps the 7-form story pool (4 guaranteed per save: 1 of 4 Kanto starters in Ch.86 plus Mawile/Lucario/Tyranitar; other 3 starters require wild drops; max 1 Kanto starter per team) and 6 milestone Megas.' ));
</script>

<template>
  <div class="ug-wrap">
    <UndergroundBoxPlanner v-model:source="source" />
    <div v-show="source === 'public'" class="ug-public">
    <div class="pc-seg ug-modes" role="group" :aria-label="t('派队目标', 'Dispatch goal')">
      <button v-for="mode in guideModes" :key="mode.key" type="button" class="pc-seg-btn"
        :aria-pressed="viewMode === mode.key" :class="{ active: viewMode === mode.key }" @click="viewMode = mode.key">
        {{ mode.label }}
      </button>
    </div>
    <div v-if="viewMode !== 'push'" class="ug-target" ref="themeHeading" tabindex="-1">
      <div class="ug-theme-title-row">
        <strong class="ug-theme-name">{{ trUgTheme(currentTheme.shortZh) }}</strong>
        <select v-model="undergroundTheme" class="ug-cave" :aria-label="t('选择洞窟', 'Choose cave')">
          <option v-for="th in data.themes" :key="th.key" :value="th.key">{{ trUgTheme(th.shortZh) }}</option>
        </select>
        <div class="ug-theme-types">
          <span
            v-for="(tk, idx) in currentTheme.types"
            :key="tk"
            class="pc-type-pill"
            :data-type="tk"
            :style="getTypeStyle(tk)"
          >
            {{ typeName(tk, currentTheme.typesZh[idx]) }}
          </span>
        </div>
        <span class="ug-aim" aria-live="polite">
          {{ viewMode === 'maxpush'
            ? tf('满配 R5 · {n} 套方案，每队 {s} 只', 'Maxed R5 · {n} teams of {s}', { n: activeMaxPushTeams.length, s: data.stamina.teamSize })
            : tf('从 {n} 只中选 {s} 只，每队至多 1 只 Mega', 'Pick {s} of {n}, with at most one Mega', { n: activePool.length, s: data.stamina.teamSize }) }}
        </span>
      </div>
      <div class="ug-filter-switches" role="group" :aria-label="t('切换候选宝可梦范围', 'Filter Candidate Pool')">
        <button
          type="button"
          role="switch"
          :aria-checked="includeLegend"
          class="ug-switch-pill"
          :class="{ active: includeLegend }"
          @click="includeLegend = !includeLegend"
        >
          <span class="ug-switch-track" aria-hidden="true"><span class="ug-switch-thumb" /></span>
          <span>{{ t('含传说', 'Legendaries') }}</span>
        </button>
        <button
          type="button"
          role="switch"
          :aria-checked="includeLegend && includeLegMega"
          :disabled="!includeLegend"
          class="ug-switch-pill"
          :class="{ active: includeLegend && includeLegMega, disabled: !includeLegend }"
          :title="!includeLegend ? t('开启“含传说”后可用', 'Enable Legendaries first') : undefined"
          @click="includeLegMega = !includeLegMega"
        >
          <span class="ug-switch-track" aria-hidden="true"><span class="ug-switch-thumb" /></span>
          <span>{{ t('含传说 Mega', 'Legend Megas') }}</span>
        </button>
        <button
          type="button"
          role="switch"
          :aria-checked="includeFarmRegMega"
          class="ug-switch-pill"
          :class="{ active: includeFarmRegMega }"
          :title="farmedMegaHelp"
          @click="includeFarmRegMega = !includeFarmRegMega"
        >
          <span class="ug-switch-track" aria-hidden="true"><span class="ug-switch-thumb" /></span>
          <span>{{ t('含刷取非传说 Mega', 'Farmed Reg. Megas') }}</span>
        </button>
      </div>
      <p class="ug-push-note pc-meta">
        {{ tf('旧版参考 · v{g} 生成，v{v} 复核。当前版本的层数和收益可能不同。', 'Archived estimates from v{g}, checked on v{v}. Floors and yields may differ in the current version.', { g:data.generatedFrom.gameVersion, v:data.verifiedAgainst.gameVersion }) }}
      </p>
      <p v-if="viewMode === 'maxpush'" class="pc-meta">{{ t('按单队平均通关层排序。全异色 Lv.100 R5，口味与地区图鉴加成满级。不计跨队每日出场限制。', 'Ranked by average last floor cleared. All Shiny Lv.100 R5 with maxed taste and regional bonuses. Ignores daily limits across teams.') }}</p>
    </div>

    <p v-if="viewMode !== 'pool'" class="pc-meta">
      {{ t('带队模拟按当前规则重跑所选队伍的单趟战斗，共 1,000 场。', 'Replay the selected team for a single trip under current rules, using 1,000 simulations.') }}
    </p>
    <!-- 视图一：四槽日常派队 -->
    <UndergroundDailyBatches v-if="viewMode === 'push'" />

    <!-- 视图二：单副本最高冲层（不限每日跨副本出场限制） -->
    <div v-else-if="viewMode === 'maxpush'" class="ug-push-wrap">
      <!-- 当前副本不限出场 Top 3 详情卡 -->
      <div v-if="!activeMaxPushTeams.length" class="pc-meta" style="padding: 16px 0;">
        {{ t('当前筛选组合还没有冲层数据。切回其他开关组合即可查看。', 'No max-push data for this filter combination yet. Switch filters to view available teams.') }}
      </div>
      <div v-else class="ug-teams-grid">
        <article
          v-for="tm in activeMaxPushTeams"
          :key="`mp-${currentTheme.key}-${poolMode}-${tm.tierNo}`"
          class="ug-team-card"
          :class="{ 'ug-champ-card': tm.tierNo === 1 }"
        >
          <header class="ug-tc-head">
            <div>
              <strong>{{ tm.tierNo === 1 ? t('首选队伍', 'Top team') : tf('备选队伍 {n}', 'Alternative {n}', { n: tm.tierNo - 1 }) }}</strong>
              <span>{{ teamCompLabel(tm.legendCount, tm.megaCount || 0) }}</span>
            </div>
            <div>
              <strong>{{ tf('预计通过 {n} 层', 'Est. {n} floors cleared', { n: ((tm.avgFloorExact ?? tm.avgFloor)-tm.bestPushFromFloor+1).toFixed(1) }) }}</strong>
              <span>{{ tf('平均通关至 F{f}', 'Avg. last cleared F{f}', { f: formatMeanFloor(tm) }) }}</span>
            </div>
          </header>
          <div class="ug-results">
            <span>{{ tf('F{f} 起 · 模拟 {r} 场', 'From F{f} · {r} simulations', { f: tm.bestPushFromFloor, r: tm.sampleRuns }) }}</span>
            <span>{{ formatDuration(tm.durationMin) }}</span>
            <span>{{ tf('约 {s} 碎片等值', 'Approx. {s} shard equivalents', { s: tm.shardEq }) }}</span>
          </div>
          <div class="ug-team-3">
            <PokemonSlot
              v-for="(id, idx) in tm.ids"
              :key="`mpm-${currentTheme.key}-${tm.tierNo}-${id}`"
              :id="id"
              :name="pokeName(id, shortName(tm.namesZh[idx]))"
              :slot-no="idx + 1"
              :shiny="data.maxPushMeta.r5AllShiny"
              :badge-text="tm.isLegends[idx] ? t('传说', 'Legend') : undefined"
              badge-tone="purple"
              :sub-text="slotSubText(tm.flavors[idx], tm.hateFlavors?.[idx])"
              variant="card"
            />
          </div>

          <p v-if="tm.r5.bestFromFloor !== tm.bestPushFromFloor" class="pc-meta">
            {{ tf('单趟收益最高的起点为 {f} 层，约 {s} 碎片等值。', 'Starting at {f}F gives the most value per trip: {s} shard equivalents.', { f: tm.r5.bestFromFloor, s: tm.r5.shardEq }) }}
          </p>
          <TeamSimulationLink :request="pushTripRequest(currentTheme.key, tm)" />
          <details v-if="tm.r5.byFromFloor?.length" class="pc-details ug-start-details">
            <summary>{{ t('对比各起点的层数和收益', 'Compare floors and rewards by starting floor') }}</summary>
            <div class="pc-table-wrap">
              <table class="pc-table ug-start-table">
                <thead>
                  <tr>
                    <th>{{ t('起步', 'Start') }}</th>
                    <th>{{ t('单趟模拟', 'Single trip') }}</th>
                    <th>{{ t('平均通关层', 'Avg. last cleared') }}</th>
                    <th>{{ t('模拟场次','Simulations') }}</th>
                    <th>{{ t('碎片', 'Shards') }}</th>
                    <th>{{ t('传说晶洞', 'Legendary Geodes') }}</th>
                    <th>{{ t('至尊晶洞', 'Supreme Geodes') }}</th>
                    <th>{{ t('等值', 'Eq.') }}</th>
                    <th>{{ t('耗时', 'Time') }}</th>
                    <th>{{ t('时效', 'Eq/h') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in tm.r5.byFromFloor"
                    :key="row.fromFloor"
                    :class="{ 'is-best-row': row.fromFloor === tm.bestPushFromFloor }"
                  >
                    <td class="pc-num">
                      <strong>{{ row.fromFloor }}F</strong>
                      <span v-if="row.fromFloor === tm.bestPushFromFloor" class="pc-badge pc-badge-ok ug-opt-tag">{{ t('基准', 'Bench') }}</span>
                      <span v-else-if="row.fromFloor === tm.r5.bestFromFloor" class="pc-badge pc-badge-neutral ug-opt-tag">{{ t('最高收益', 'Loot') }}</span>
                    </td>
                    <td><TeamSimulationLink :request="pushTripRequest(currentTheme.key, tm, row.fromFloor)" /></td>
                    <td class="pc-num"><strong>F{{ formatMeanFloor(row) }}</strong></td>
                    <td class="pc-num">{{ row.runs }}</td>
                    <td class="pc-num">{{ row.directShards }}</td>
                    <td class="pc-num">{{ row.g3 }}</td>
                    <td class="pc-num">{{ row.g4 ?? 0 }}</td>
                    <td class="pc-num"><strong>{{ row.shardEq }}</strong></td>
                    <td class="pc-num">{{ formatDuration(row.durationMin) }}</td>
                    <td class="pc-num">{{ row.shardEqPerHour }}/h</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </article>
      </div>
      <details class="pc-details">
        <summary>{{ tf('对比 {n} 个副本的首选队伍', 'Compare top teams across {n} caves', { n: data.themes.length }) }}</summary>
        <div class="pc-table-wrap">
          <table class="pc-table ug-overview-table">
            <thead>
              <tr>
                <th>{{ t('副本', 'Theme') }}</th>
                <th>{{ t('最高冲层 3 人队', 'Top Push Team') }}</th>
                <th>{{ t('单趟模拟', 'Single trip') }}</th>
                <th>{{ t('冲层起点', 'Start') }}</th>
                <th>{{ t('平均通关层', 'Avg. last cleared') }}</th>
                <th>{{ t('耗时', 'Time') }}</th>
                <th>{{ t('期望碎片等值', 'Shard Eq.') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in allThemeMaxPushChampions"
                :key="`ov-${poolMode}-${row.theme.key}`"
                class="ug-overview-row"
                :class="{ 'is-best-row': row.theme.key === currentTheme.key }"
                @click="selectTheme(row.theme.key)"
              >
                <td>
                  <button type="button" class="ug-theme-link" :aria-pressed="row.theme.key === currentTheme.key">{{ trUgTheme(row.theme.shortZh) }}</button>
                </td>
                <td>
                  <template v-if="row.champ">
                      {{ row.champ.ids.map((id, i) => pokeName(id, shortName(row.champ!.namesZh[i]))).join(' + ') }}
                  </template>
                </td>
                <td @click.stop><TeamSimulationLink v-if="row.champ" :request="pushTripRequest(row.theme.key, row.champ)" /></td>
                <td class="pc-num">
                  <span v-if="row.champ" class="pc-badge pc-badge-ok">{{ row.champ.bestPushFromFloor }}F</span>
                </td>
                <td class="pc-num">
                  <strong v-if="row.champ">F{{ formatMeanFloor(row.champ) }}</strong>
                </td>
                <td class="pc-num">
                  <template v-if="row.champ">{{ formatDuration(row.champ.durationMin) }}</template>
                </td>
                <td class="pc-num">
                  <strong v-if="row.champ">{{ row.champ.shardEq }}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </div>

    <div v-else class="ug-pool">
      <p v-if="!activePool.length" class="pc-meta">{{ t('当前条件下没有候选，请调整筛选条件。', 'No matches. Try a different filter.') }}</p>
      <p v-else class="pc-meta">{{ t('按满配 R5 单只模拟层数排序，缺少 R5 数据时参考裸 R0。单只候选没有完整编队，请从日常或冲层队伍带入模拟。', 'Ranked by solo floors at maxed R5, using Bare R0 when R5 is unavailable. To simulate a complete team, choose a daily or push lineup.') }}</p>
      <div class="ug-pool-grid">
        <article
          v-for="(m, idx) in activePool"
          :key="`pool-${currentTheme.key}-${poolMode}-${m.id}`"
          class="ug-mon-card"
          :class="{ 'is-legend': m.isLegend }"
        >
          <div class="ug-mon-head">
            <strong>#{{ idx + 1 }}</strong>
            <span>{{ m.isLegend ? t('传说', 'Legendary') : t('非传说', 'Regular') }}{{ m.isMega ? ' · Mega' : '' }}</span>
            <b>{{ m.soloR5 != null ? `R5 · ${m.soloR5}F` : `R0 · ${m.soloR0}F` }}</b>
          </div>
          <div class="ug-mon-main">
            <button
              type="button"
              class="ug-mon-avatar"
              :title="tf('打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: pokeName(m.id, shortName(m.nameZh)) })"
              :aria-label="tf('打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: pokeName(m.id, shortName(m.nameZh)) })"
              @click="openQuickDex(m.id)"
            >
              <img
                v-if="(failedSpriteIds[m.id] || 0) < 2"
                :src="poolSpriteUrl(m.id)"
                :alt="pokeName(m.id, shortName(m.nameZh))"
                width="64"
                height="64"
                class="ug-mon-sprite"
                loading="lazy"
                decoding="async"
                @error="onSpriteError(m.id)"
              />
              <span v-else class="ug-mon-fallback">{{ pokeName(m.id, shortName(m.nameZh)).slice(0, 1) }}</span>
            </button>

            <div class="ug-mon-info">
              <div class="ug-mon-name">{{ pokeName(m.id, shortName(m.nameZh)) }}</div>
              <div class="ug-mon-types">
                <span
                  v-for="(tk, ti) in m.types"
                  :key="tk"
                  class="pc-type-pill"
                  :data-type="tk"
                  :style="getTypeStyle(tk)"
                >
                {{ typeName(tk, m.typesZh[ti]) }}
                </span>
              </div>
              <div class="ug-mon-flavor">
                <span class="pc-meta">{{ flavorDetail(m.flavorZh, m.hateZh) }}</span>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>

    <details class="pc-details ug-rules-fold">
      <summary>{{ t('每日趟数、队伍限制和宝石来源', 'Daily trips, team limits and gem sources') }}</summary>
      <p>{{ tf('开启 1 至 4 坑，每日最多分别派 {n} 趟。依次扩坑需 {c} 真碎片。每趟 3 只，每只每天限派 1 次，派满 10 趟需 30 只。', 'Daily limits for 1 to 4 bays are {n} trips. Extra bays cost {c} shards in order. Send three distinct Pokémon per trip, once each per day. Ten trips require 30 Pokémon.', { n:dailyLimits, c:data.stamina.slotCosts.join(' / ') }) }}</p>
      <p>{{ t('同队 Mega 和原始形态合计限 1 只。按编号编队，战斗由游戏自动选人。异色享受地区图鉴加成，Mega 按原地区计算。','Mega and Primal forms share one team slot. Use the numbered slots. The game picks each fighter automatically. Shiny Pokémon use regional Dex bonuses, with Megas using their base region.') }}</p>
      <p v-if="viewMode!=='push'"><strong>{{ t('含刷取非传说 Mega', 'Farmed Reg. Megas') }}</strong> · {{ farmedMegaHelp }}</p>
      <div class="ug-rules-inline">
        <span class="ug-rule-pill">
        {{
          tf(
            '至尊宝石仅 9 属性，供 8 只传说 Mega 升阶；柜台已暂撤至尊宝石，当前仅由 150F+ 至尊晶洞与周二传说超级团体战产出。传说 3 合 1 已暂停，至尊晶洞按配置参考价 {eq} 碎片估值（通关卡洛斯联盟后超级石掉率 10%）。',
            'Supreme Gems come in 9 types for the 8 Legendary Megas. Temporarily removed from the counter; obtained only from 150F+ Supreme Geodes and Tuesday Legendary Mega Raids. Legend fusion is paused; Supreme Geodes use the {eq}-shard config reference value (10% Mega Stone rate after Kalos League).',
            { eq: supremeGemEqText }
          )
        }}
        </span>
        <span class="ug-rule-pill">
        {{ t('超级沙奈朵、超级暴飞龙与超级烈咬陆鲨的超级石需先将本体升至 R5 解锁。', 'Gardevoirite, Salamencite, and Garchompite unlock after raising their base form to R5.') }}
        </span>
      </div>
    </details>
    <SupremeGeodeGuide />
    </div>
  </div>
</template>

<style scoped>
.ug-wrap {
  container: underground / inline-size;
  min-width: 0;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.ug-public :is(button,summary,select):focus-visible { outline:3px solid var(--accent); outline-offset:2px; }
.ug-rules-fold { margin-top:16px; }
.ug-wrap p { margin: 8px 0; line-height: 1.6; }
.ug-wrap .pc-meta, .ug-aim, .ug-results, .ug-tc-head span, .ug-mon-head { font-size: 13px; color: var(--vp-c-text-2); }
.ug-modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin-block: 10px 16px; }
.ug-modes .pc-seg-btn { white-space: normal; height: auto; min-height: 42px; padding: 6px; }
.ug-target { scroll-margin-top: 160px; margin-bottom: 14px; }
.ug-theme-title-row, .ug-theme-types, .ug-filter-switches, .ug-tc-head, .ug-tc-head > div,
.ug-mon-head, .ug-results, .ug-mon-main, .ug-mon-types {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.ug-theme-title-row { background: var(--tint); padding: 10px 12px; border-left: 4px solid var(--accent); }
.ug-theme-name, .ug-tc-head strong { color: var(--accent); font-size: 17px; }
.ug-aim { margin-left: auto; }
.ug-cave { display:none; }
.ug-filter-switches { margin: 8px 0; gap: 0 16px; }
.ug-switch-pill { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; font-size: 13px; font-weight: 650; }
.ug-switch-pill.active { color: var(--accent); }
.ug-switch-pill:disabled { opacity: .6; cursor: not-allowed; }
.ug-switch-track { display: flex; align-items: center; padding: 3px; width: 30px; background: var(--vp-c-text-2); border-radius: 5px; }
.ug-switch-thumb { width: 12px; height: 12px; border-radius: 2px; background: var(--pc-surface); }
.ug-switch-pill.active .ug-switch-track { justify-content: flex-end; background: var(--accent); }
.ug-target .ug-push-note { color: var(--pc-warn); }
.ug-rules-inline { display: grid; gap: 8px; }
.ug-teams-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.ug-team-card { padding: 12px; background: var(--pc-surface); border: 1px solid var(--pc-border); }
.ug-tc-head { justify-content: space-between; border-bottom: 1px dashed var(--keyline); padding-bottom: 8px; }
.ug-results { margin: 8px 0; }
.ug-team-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.ug-team-3 :deep(.ps-card) { min-width: 0; padding: 6px; border: 0; box-shadow: none; background: transparent; }
.ug-team-3 :deep(.ps-sub) { white-space: normal; overflow-wrap: anywhere; line-height: 1.5; font-size: 13px; }
.ug-wrap .pc-table-wrap { max-width: 100%; }
.ug-wrap .pc-table td { font-size: 13px; }
.ug-wrap .is-best-row td { background: var(--tint); }
.ug-overview-row { cursor: pointer; }
.ug-theme-link { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
.ug-opt-tag { margin-left: 6px; }
.ug-pool-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); column-gap: 18px; }
.ug-mon-card { border-top: 1px solid var(--keyline); padding: 10px 0 14px; }
.ug-mon-head { margin-bottom: 5px; }
.ug-mon-head strong, .ug-mon-head b { color: var(--accent); }
.ug-mon-head b { margin-left: auto; }
.ug-mon-info { flex: 1; min-width: 0; }
.ug-mon-avatar { width: 64px; height: 64px; background: var(--tint); border-radius: 5px; }
.ug-mon-avatar:hover { outline: 2px solid var(--accent); }
.ug-mon-sprite { image-rendering: pixelated; object-fit: contain; }
.ug-mon-name { font-weight: 700; }
.ug-mon-types { margin: 4px 0; }
@container underground (max-width: 570px) {
  .ug-theme-name { display:none; }
  .ug-cave { display:block; max-width:100%; min-height:38px; appearance:auto; padding:5px 8px; background:var(--pc-surface); border:1px solid var(--keyline); color:var(--accent); border-radius:6px; font-weight:650; }
  .ug-aim { width: 100%; }
  .ug-team-card { padding: 10px 8px; }
  .ug-team-3 { gap: 3px; }
  .ug-team-3 :deep(.ps-card) { padding-inline: 2px; }
  .ug-team-3 :deep(.ps-card-top) { flex-wrap: wrap; }
  .ug-wrap .pc-details { padding-inline: 9px; }
}
@container underground (max-width: 360px) {
  .ug-team-3 { grid-template-columns: 1fr; }
  .ug-team-3 :deep(.ps-card) { display: grid; grid-template-columns: 72px minmax(0, 1fr); align-items: center; gap: 4px; }
  .ug-team-3 :deep(.ps-avatar-box) { grid-row: 1 / 5; grid-column: 1; }
  .ug-team-3 :deep(.ps-card-top) { justify-content: center; }
}
</style>
