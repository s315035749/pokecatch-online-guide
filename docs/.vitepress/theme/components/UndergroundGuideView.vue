<script setup lang="ts">
import { computed, ref } from 'vue';
import ugData from '../../data/underground-full.json';
import metaData from '../../data/meta.json';
import pokemonIndex from '../../data/pokemon-index.json';
import { undergroundTheme, type UndergroundThemeKey } from '../utils/pageContext';
import { getTypeTextColor } from '../utils/typeColor';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { pokemonSpriteUrl } from '../utils/sprite';
import PokemonSlot from './PokemonSlot.vue';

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
  runs?: number;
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

interface PushTeam {
  tierNo: number;
  ids: number[];
  namesZh: string[];
  flavors: string[];
  hateFlavors?: string[];
  isLegends: boolean[];
  isMegas?: boolean[];
  legendCount: number;
  megaCount?: number;
  r0: PushTierStat;
  r5: PushTierStat;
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
  sampleRuns?: number;
  maxFloor: number;
  hitMaxRate?: number;
  shardEq: number;
  durationMin: number;
  r5: PushTierStat;
}

interface PushScheduleTrip {
  themeKey: UndergroundThemeKey;
  themeZh: string;
  tierNo: number;
  namesZh: string[];
  fromFloor: number;
  avgFloor: number;
  shardEq: number;
  durationMin: number;
}

interface PushScheduleSlot {
  slotNo: number;
  totalMin: number;
  totalShardEq: number;
  trips: PushScheduleTrip[];
}

interface PushScheduleSummary {
  feasible?: boolean;
  tripCount?: number;
  adjustedCount: number;
  totalShardEq: number;
  totalDurationMin: number;
  maxSingleMin?: number;
  maxSlotMin: number;
  worst3Min: number;
  slots: PushScheduleSlot[];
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
  pushWithLegendTeams?: PushTeam[];
  pushNoLegMegaTeams?: PushTeam[];
  pushNoFarmRegMegaTeams?: PushTeam[];
  pushNoLegOrFarmMegaTeams?: PushTeam[];
  pushNonLegendTeams?: PushTeam[];
  pushNonLegendNoFarmMegaTeams?: PushTeam[];
  maxPushWithLegendTeams?: MaxPushTeam[];
  maxPushNoLegMegaTeams?: MaxPushTeam[];
  maxPushNoFarmRegMegaTeams?: MaxPushTeam[];
  maxPushNoLegOrFarmMegaTeams?: MaxPushTeam[];
  maxPushNonLegendTeams?: MaxPushTeam[];
  maxPushNonLegendNoFarmMegaTeams?: MaxPushTeam[];
}

const data = ugData as unknown as {
  maxPushMeta?: {
    startFloor: number;
    sampleRuns: number;
    holdoutSeedOffset?: number;
    fixedClock?: number;
  };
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
  pushSchedules?: {
    withLegend: PushScheduleSummary;
    noLegMega?: PushScheduleSummary;
    noFarmRegMega?: PushScheduleSummary;
    noLegOrFarmMega?: PushScheduleSummary;
    nonLegend: PushScheduleSummary;
    nonLegendNoFarmMega?: PushScheduleSummary;
  };
  themes: UgTheme[];
};

const typeMap = metaData.types as Record<string, { zh: string; color: string }>;
const pokedex = pokemonIndex as Record<string, { num?: number }>;

// 三模式切换：每日 10 趟排班 / 单副本最高冲层（不限出场） / 懒人有啥上啥
const viewMode = ref<'push' | 'maxpush' | 'pool'>('push');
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

function pickPushTeams(th: UgTheme, mode: PoolMode): PushTeam[] {
  if (mode === 'nonLegend') return th.pushNonLegendTeams || [];
  if (mode === 'nonLegendNoFarmMega') return th.pushNonLegendNoFarmMegaTeams || [];
  if (mode === 'noLegMega') return th.pushNoLegMegaTeams || [];
  if (mode === 'noFarmRegMega') return th.pushNoFarmRegMegaTeams || [];
  if (mode === 'noLegOrFarmMega') return th.pushNoLegOrFarmMegaTeams || [];
  return th.pushWithLegendTeams || [];
}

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

const activePushTeams = computed<PushTeam[]>(() => {
  const th = currentTheme.value;
  if (!th) return [];
  return pickPushTeams(th, poolMode.value);
});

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

const slotTripLabel = computed(() => {
  const base = data.stamina.baseDailyTrips;
  const extras = data.stamina.extraTripsPerSlot || [];
  let acc = base;
  const steps = [`1→${acc}`];
  extras.forEach((add, idx) => {
    acc += add;
    steps.push(`${idx + 2}→${acc}`);
  });
  return steps.join(' · ');
});

const supremeGemEqText = computed(() => (data.stamina.supremeGemShardEq ?? 5000).toLocaleString('en-US'));

const activeSchedule = computed<PushScheduleSummary | null>(() => {
  const ps = data.pushSchedules;
  if (!ps) return null;
  return ps[poolMode.value] || null;
});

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
</script>

<template>
  <div class="ug-wrap">
    <!-- 移动端 6 副本切换（桌面端已上移至顶栏） -->
    <div class="pc-tabs pc-mobile-only" role="tablist" :aria-label="t('选择地下通道副本', 'Select Underground Theme')">
      <button
        v-for="th in data.themes"
        :key="th.key"
        type="button"
        role="tab"
        :aria-selected="undergroundTheme === th.key"
        class="pc-tab"
        :class="{ active: undergroundTheme === th.key }"
        @click="undergroundTheme = th.key"
      >
        {{ trUgTheme(th.shortZh) }}
      </button>
    </div>

    <!-- 当前副本概览与三级模式切换 -->
    <div class="pc-panel ug-head-panel">
      <div class="ug-theme-summary">
        <div class="ug-theme-title-row">
          <h2 class="ug-theme-name">{{ trUgTheme(currentTheme.shortZh) }}</h2>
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
        </div>

        <details class="ug-rules-fold">
          <summary>
            {{
              tf('规则：基础 {b} 趟/日 · 满 {s} 槽 {m} 趟/日（{u} 只）· 上限 {f} 层 · 单队至多 1 Mega', 'Rules: Base {b}/day · {s} slots {m}/day ({u} mons) · Cap {f}F · Max 1 Mega/team', {
                b: data.stamina.baseDailyTrips,
                s: data.stamina.maxSlots,
                m: data.stamina.maxDailyTrips,
                u: data.stamina.maxUniqueMons,
                f: data.stamina.maxFloors
              })
            }}
          </summary>
          <div class="ug-rules-inline" style="margin-top: 8px;">
            <span class="ug-rule-pill">
              {{ tf('各槽位日上限：{steps} 趟（满 {s} 槽 {u} 只 · 买槽 {c} 碎片）', 'Trips by slots: {steps}/day ({s} slots {u} unique · unlock {c} shards)', { steps: slotTripLabel, s: data.stamina.maxSlots, u: data.stamina.maxUniqueMons, c: data.stamina.slotCosts.join(' / ') }) }}
            </span>
            <span class="ug-rule-pill">
              {{ t('单队至多 1 只 Mega · 跨队按 UID 每日限 1 次 · 生效地区异色图鉴（最高 +20%，Mega 按原地区）', 'Max 1 Mega/team · 1 trip/UID/day · Regional Shiny Dex bonus active (up to +20%; Shiny Megas use base species\' region)') }}
            </span>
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
      </div>

      <!-- 三模式横幅：每日 10 趟排班 / 单副本最高冲层 / 懒人有啥上啥 -->
      <div class="ug-sub-banners" role="tablist" :aria-label="t('切换副本板块', 'Switch View')">
        <button
          type="button"
          role="tab"
          :aria-selected="viewMode === 'push'"
          class="ug-sub-banner"
          :class="{ active: viewMode === 'push' }"
          @click="viewMode = 'push'"
        >
          <strong>{{ tf('每日 {n} 趟收益排班', 'Daily {n}-Trip Optimal', { n: data.stamina.maxDailyTrips }) }}</strong>
          <span>{{ tf('全 6 副本 {n} 趟 {u} 只互不重复 · R0 与满配 R5 对比', '{n} trips ({u} unique) across 6 themes · Bare R0 vs Maxed R5', { n: data.stamina.maxDailyTrips, u: data.stamina.maxUniqueMons }) }}</span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="viewMode === 'maxpush'"
          class="ug-sub-banner"
          :class="{ active: viewMode === 'maxpush' }"
          @click="viewMode = 'maxpush'"
        >
          <strong>{{ t('单副本极限冲层', 'Max Push Per Theme') }}</strong>
          <span>{{ tf('默认满配 R5 · 忽略跨副本限制 · 6 副本最深冲层阵容（上限 {f}F）', 'Maxed R5 · Unconstrained across themes · Deepest push team (up to {f}F)', { f: data.stamina.maxFloors }) }}</span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="viewMode === 'pool'"
          class="ug-sub-banner"
          :class="{ active: viewMode === 'pool' }"
          @click="viewMode = 'pool'"
        >
          <strong>{{ t('懒人有啥上啥', 'Flexible Pool Picks') }}</strong>
          <span>{{ tf('共 {n} 只 · 按满配 R5 排序 · 按单队规则选 3 只出战', '{n} candidates · ranked at Maxed R5 · pick 3 within team rules', { n: activePool.length }) }}</span>
        </button>
      </div>
    </div>

    <!-- 主内容面板 -->
    <div class="pc-panel">
      <div class="ug-section-head">
        <div class="ug-section-title-group">
          <strong>
            {{ trUgTheme(currentTheme.shortZh) }} ·
            {{
              viewMode === 'push'
                ? tf('每日 {n} 趟收益排班', 'Daily {n}-Trip Optimal', { n: data.stamina.maxDailyTrips })
                : viewMode === 'maxpush'
                  ? t('单副本极限冲层', 'Max Push Per Theme')
                  : t('懒人有啥上啥', 'Flexible Pool Picks')
            }}
          </strong>
        </div>

        <div class="ug-toolbar-right">
          <!-- 含传说 / 含传说 Mega / 含非传说 Mega 三个独立开关 -->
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
              :title="
                t(
                  '关闭后排除 29 只概率刷取的非传说 Mega。保留主线赠送池 7 形态（单档必得 4 只：Ch.86 关都御三家四选一 + 大嘴娃/路卡利欧/班基拉斯，其余 3 只御三家需野生刷取；每队关都御三家至多上 1 只）与 6 只里程碑必给 Mega。',
                  'When off, excludes 29 RNG-farmed regular Megas. Keeps the 7-form story pool (4 guaranteed per save: 1 of 4 Kanto starters in Ch.86 plus Mawile/Lucario/Tyranitar; other 3 starters require wild drops; max 1 Kanto starter per team) and 6 milestone Megas.'
                )
              "
              @click="includeFarmRegMega = !includeFarmRegMega"
            >
              <span class="ug-switch-track" aria-hidden="true"><span class="ug-switch-thumb" /></span>
              <span>{{ t('含刷取非传说 Mega', 'Farmed Reg. Megas') }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 视图一：每日 10 趟收益排班 -->
      <div v-if="viewMode === 'push'" class="ug-push-wrap">
        <details v-if="activeSchedule" class="pc-details ug-sched-details">
          <summary>
            {{
              tf(
                '全 6 副本 {c} 趟排班与收益汇总（{n} 碎片等值 · 4 槽最长 {d}，{status}）',
                '{c}-Trip Schedule & Total Yield ({n} Shard Eq. · Longest 4-slot {d} · {status})',
                {
                  c: activeSchedule.tripCount || data.stamina.maxDailyTrips,
                  n: activeSchedule.totalShardEq,
                  d: formatDuration(activeSchedule.maxSlotMin),
                  status: activeSchedule.feasible === false ? t('超出 24h 上限', 'exceeds 24h') : t('按均值在 24h 内', 'est. within 24h')
                }
              )
            }}
          </summary>
          <div class="ug-sched-kpis" style="margin-bottom: 12px;">
            <div class="pc-kpi">
              <div class="pc-kpi-label">{{ tf('全 6 副本 {c} 趟总收益', '{c}-Trip Total Yield', { c: activeSchedule.tripCount || data.stamina.maxDailyTrips }) }}</div>
              <div class="pc-kpi-val ok">{{ tf('{n} 碎片等值', '{n} Shard Eq.', { n: activeSchedule.totalShardEq }) }}</div>
              <div class="pc-meta">{{ tf('{u} 只形态 ID 互不重复，跨队允许不同 Mega', '{u} unique form IDs · different Megas allowed across teams', { u: data.stamina.maxUniqueMons }) }}</div>
            </div>
            <div class="pc-kpi">
              <div class="pc-kpi-label">{{ t('4 槽最长槽位 / 最慢 3 趟', 'Longest Slot / Worst 3 Trips') }}</div>
              <div class="pc-kpi-val">{{ formatDuration(activeSchedule.maxSlotMin) }} / {{ formatDuration(activeSchedule.worst3Min) }}</div>
              <div class="pc-meta">
                {{
                  tf('{s} 槽均摊 {d} · {status}', 'Avg {d} across {s} slots · {status}', {
                    s: data.stamina.maxSlots,
                    d: formatDuration(Math.round(activeSchedule.totalDurationMin / Math.max(1, data.stamina.maxSlots))),
                    status: activeSchedule.feasible === false ? t('超出 24 小时上限', 'exceeds 24h limit') : t('按均值估算在 24 小时内', 'est. within 24h')
                  })
                }}
              </div>
            </div>
          </div>
          <div class="ug-slots-grid">
            <div v-for="slot in activeSchedule.slots" :key="`sl-${slot.slotNo}`" class="ug-slot-box">
              <div class="ug-slot-head">
                <strong>{{ tf('第 {n} 槽位（{k} 轮）', 'Slot {n} ({k} Rounds)', { n: slot.slotNo, k: slot.trips.length }) }}</strong>
                <span class="pc-badge pc-badge-ok">{{ formatDuration(slot.totalMin) }} · {{ tf('{s} 碎片等值', '{s} Shard Eq.', { s: slot.totalShardEq }) }}</span>
              </div>
              <div class="ug-slot-trips">
                <div v-for="(tr, idx) in slot.trips" :key="`tr-${slot.slotNo}-${idx}`" class="ug-slot-trip">
                  <span>{{ tf('第 {r} 轮', 'R{r}', { r: idx + 1 }) }} · <strong>{{ trUgTheme(tr.themeZh) }} {{ tf('队 {t}', 'Team {t}', { t: tr.tierNo }) }}</strong> ({{ tf('{f} 层起', 'from {f}F', { f: tr.fromFloor }) }})</span>
                  <span class="pc-meta">{{ formatDuration(tr.durationMin) }} · {{ tf('{s} 碎片等值', '{s} Eq.', { s: tr.shardEq }) }}</span>
                </div>
              </div>
            </div>
          </div>
        </details>

        <div class="ug-push-note pc-meta">
          {{
            tf(
              '满 4 槽每日 {n} 趟，6 副本共 {u} 只形态 ID 互不重复。按“碎片 + 晶洞（至尊晶洞按配置参考价 {eq}）”总期望搭配，替补见“单副本极限冲层”。',
              '4 slots allow {n} daily trips ({u} unique form IDs), ranked by shard + geode value (Supreme Geode = {eq} config ref.). See Max Push for backups.',
              { n: data.stamina.maxDailyTrips, u: data.stamina.maxUniqueMons, eq: supremeGemEqText }
            )
          }}
        </div>

        <div v-if="!activePushTeams.length" class="pc-meta" style="padding: 16px 0;">
          {{ t('当前筛选组合还没有排班数据。切回其他开关组合即可查看。', 'No schedule data for this filter combination yet. Switch filters to view available teams.') }}
        </div>
        <div v-else class="ug-teams-grid" :class="{ 'is-single': activePushTeams.length === 1 }">
          <article
            v-for="tm in activePushTeams"
            :key="`pt-${currentTheme.key}-${poolMode}-${tm.tierNo}`"
            class="ug-team-card"
          >
            <header class="ug-tc-head">
              <div class="ug-tc-title">
                <strong>{{ tf('第 {n} 冲层队', 'Push Team #{n}', { n: tm.tierNo }) }}</strong>
                <span
                  class="pc-badge"
                  :class="tm.legendCount > 0 ? 'pc-badge-purple' : 'pc-badge-neutral'"
                >
                  {{ teamCompLabel(tm.legendCount, tm.megaCount || 0) }}
                </span>
              </div>
              <span class="pc-badge pc-badge-ok">{{ tf('满配收益最大：第 {f} 层起', 'Best Maxed Start: {f}F', { f: tm.r5.bestFromFloor }) }}</span>
            </header>

            <!-- 裸 R0 无味 vs 拉满极限 R5 双行对比 -->
            <div class="ug-push-compare">
              <div class="ug-tier-box">
                <div class="ug-tier-head">
                  <span class="pc-tag">{{ t('裸 R0 无味无异色', 'Bare R0 Neutral, Non-Shiny') }}</span>
                  <span class="pc-meta">{{ tf('收益最大：第 {f} 层起', 'Best Start: {f}F', { f: tm.r0.bestFromFloor }) }}</span>
                </div>
                <div class="ug-tier-nums">
                  <strong>{{ tf('均 {f} 层', 'Avg {f}F', { f: tm.r0.avgFloor }) }}</strong>
                  <span class="pc-meta">({{ tf('最高 {f}', 'Max {f}F', { f: tm.r0.maxFloor }) }})</span>
                  <span class="pc-meta">· {{ tf('约 {s} 碎片等值', '~{s} Shard Eq.', { s: tm.r0.shardEq }) }} · {{ formatDuration(tm.r0.durationMin) }}</span>
                </div>
              </div>

              <div class="ug-tier-box is-maxed">
                <div class="ug-tier-head">
                  <span class="pc-badge pc-badge-ok">{{ t('满配 R5（Lv100 · R5 · 单味 +20% · 满异色 +20%）', 'Maxed R5 (Lv100 · R5 · +20% Taste · +20% Shiny)') }}</span>
                </div>
                <div class="ug-tier-nums">
                  <strong class="ok-val">{{ tf('均 {f} 层', 'Avg {f}F', { f: tm.r5.avgFloor }) }}</strong>
                  <span class="pc-meta">({{ tf('最高 {m} · 1 层起均 {f} 层', 'Max {m}F · from 1F avg {f}F', { m: tm.r5.maxFloor, f: tm.r5.from1AvgFloor }) }})</span>
                  <span class="pc-meta">· {{ tf('约 {s} 碎片等值', '~{s} Shard Eq.', { s: tm.r5.shardEq }) }} · {{ formatDuration(tm.r5.durationMin) }} · {{ tm.r5.shardEqPerHour }}/h</span>
                </div>
              </div>
            </div>

            <div class="ug-team-3">
              <PokemonSlot
                v-for="(id, idx) in tm.ids"
                :key="`ptm-${currentTheme.key}-${tm.tierNo}-${id}`"
                :id="id"
                :name="pokeName(id, shortName(tm.namesZh[idx]))"
                :slot-no="idx + 1"
                :badge-text="tm.isLegends[idx] ? t('传说', 'Legend') : undefined"
                badge-tone="purple"
                :sub-text="slotSubText(tm.flavors[idx], tm.hateFlavors?.[idx])"
                variant="card"
              />
            </div>

            <details v-if="tm.r0.byFromFloor?.length" class="pc-details ug-start-details">
              <summary>{{ t('裸 R0 无味起步层收益对照（1 / 25 / 50 / 75 层）', 'Bare R0 Start Floor Comparison (1 / 25 / 50 / 75F)') }}</summary>
              <div class="pc-table-wrap">
                <table class="pc-table ug-start-table">
                  <thead>
                    <tr>
                      <th>{{ t('起步', 'Start') }}</th>
                      <th>{{ t('均/最高', 'Avg/Max') }}</th>
                      <th>{{ t('碎片', 'Shards') }}</th>
                      <th>{{ t('传洞', 'Leg.G') }}</th>
                      <th>{{ t('等值', 'Eq.') }}</th>
                      <th>{{ t('耗时', 'Time') }}</th>
                      <th>{{ t('时效', 'Eq/h') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="row in tm.r0.byFromFloor"
                      :key="row.fromFloor"
                      :class="{ 'is-best-row': row.fromFloor === tm.r0.bestFromFloor }"
                    >
                      <td class="pc-num">
                        <strong>{{ row.fromFloor }}F</strong>
                        <span v-if="row.fromFloor === tm.r0.bestFromFloor" class="pc-badge pc-badge-ok ug-opt-tag">{{ t('最优', 'Best') }}</span>
                      </td>
                      <td class="pc-num">{{ row.avgFloor }}/{{ row.maxFloor }}</td>
                      <td class="pc-num">{{ row.directShards }}</td>
                      <td class="pc-num">{{ row.g3 }}</td>
                      <td class="pc-num"><strong>{{ row.shardEq }}</strong></td>
                      <td class="pc-num">{{ formatDuration(row.durationMin) }}</td>
                      <td class="pc-num">{{ row.shardEqPerHour }}/h</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </details>

            <details v-if="tm.r5.byFromFloor?.length" class="pc-details ug-start-details">
              <summary>{{ t('拉满 R5 起步层收益对照（1 / 25 / 50 / 75 / 100 / 150 层）', 'Maxed R5 Start Floor Comparison (1–150F)') }}</summary>
              <div class="pc-table-wrap">
                <table class="pc-table ug-start-table">
                  <thead>
                    <tr>
                      <th>{{ t('起步', 'Start') }}</th>
                      <th>{{ t('均/最高', 'Avg/Max') }}</th>
                      <th>{{ t('碎片', 'Shards') }}</th>
                      <th>{{ t('传洞', 'Leg.G') }}</th>
                      <th>{{ t('至尊宝石', 'Supreme') }}</th>
                      <th>{{ t('等值', 'Eq.') }}</th>
                      <th>{{ t('耗时', 'Time') }}</th>
                      <th>{{ t('时效', 'Eq/h') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="row in tm.r5.byFromFloor"
                      :key="row.fromFloor"
                      :class="{ 'is-best-row': row.fromFloor === tm.r5.bestFromFloor }"
                    >
                      <td class="pc-num">
                        <strong>{{ row.fromFloor }}F</strong>
                        <span v-if="row.fromFloor === tm.r5.bestFromFloor" class="pc-badge pc-badge-ok ug-opt-tag">{{ t('最优', 'Best') }}</span>
                      </td>
                      <td class="pc-num">{{ row.avgFloor }}/{{ row.maxFloor }}</td>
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
      </div>

      <!-- 视图二：单副本最高冲层（不限每日跨副本出场限制） -->
      <div v-else-if="viewMode === 'maxpush'" class="ug-push-wrap">
        <div class="ug-push-note pc-meta">
          {{
            tf(
              '按满配 R5（Lv100 · R5 · 单味 +20% · 满异色 +20%）评估。固定 {f}F 起步，按 {r} 局独立均值排序。不计每日出场限制，单队仍须合法（至多 1 Mega、同形态组与宿敌互斥）。',
              'Evaluated at Maxed R5 (Lv100 · R5 · +20% Taste · +20% Shiny). Ranked by {r}-run holdout mean from {f}F, ignoring daily UID limits. Single-team rules still apply (max 1 Mega, FORMS.single, TEAM_APART).',
              { f: data.maxPushMeta?.startFloor ?? 150, r: data.maxPushMeta?.sampleRuns ?? 60 }
            )
          }}
        </div>

        <!-- 6 副本不限出场最高冲层总览表 -->
        <div class="pc-table-wrap">
          <table class="pc-table ug-overview-table">
            <thead>
              <tr>
                <th>{{ t('副本', 'Theme') }}</th>
                <th>{{ t('最高冲层 3 人队', 'Top Push Team') }}</th>
                <th>{{ t('冲层起点', 'Start') }}</th>
                <th>{{ t('均 / 最高层', 'Avg / Max') }}</th>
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
                @click="undergroundTheme = row.theme.key"
              >
                <td>
                  <strong>{{ trUgTheme(row.theme.shortZh) }}</strong>
                </td>
                <td>
                  <template v-if="row.champ">
                    {{ row.champ.ids.map((id, i) => pokeName(id, shortName(row.champ!.namesZh[i]))).join(' + ') }}
                  </template>
                </td>
                <td class="pc-num">
                  <span v-if="row.champ" class="pc-badge pc-badge-ok">{{ row.champ.bestPushFromFloor }}F</span>
                </td>
                <td class="pc-num">
                  <strong v-if="row.champ">{{ formatMeanFloor(row.champ) }} / {{ row.champ.maxFloor }}</strong>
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
              <div class="ug-tc-title">
                <strong>{{ tm.tierNo === 1 ? t('第 1 冲层王牌', 'Push Champion #1') : tf('第 {n} 冲层方案', 'Push Contender #{n}', { n: tm.tierNo }) }}</strong>
                <span
                  class="pc-badge"
                  :class="tm.legendCount > 0 ? 'pc-badge-purple' : 'pc-badge-neutral'"
                >
                  {{ teamCompLabel(tm.legendCount, tm.megaCount || 0) }}
                </span>
              </div>
              <span class="pc-badge pc-badge-ok">
                {{
                  tf('基准：{f}F 起（{r} 局）', 'Bench: {f}F ({r} runs)', {
                    f: tm.bestPushFromFloor,
                    r: tm.sampleRuns || data.maxPushMeta?.sampleRuns || 60
                  })
                }}
              </span>
            </header>

            <div class="ug-tier-box is-maxed">
              <div class="ug-tier-head">
                <span class="pc-badge pc-badge-ok">{{ t('满配 R5 冲层极限（Lv100 · R5 · 单味 +20% · 满异色 +20%）', 'Maxed R5 Push (Lv100 · R5 · +20% Taste · +20% Shiny)') }}</span>
              </div>
              <div class="ug-tier-nums">
                <strong class="ok-val">{{ tf('均 {f} 层', 'Avg {f}F', { f: formatMeanFloor(tm) }) }}</strong>
                <span class="pc-meta">({{ tf('最高 {m} 层', 'Max {m}F', { m: tm.maxFloor }) }})</span>
                <span class="pc-meta">· {{ tf('约 {s} 碎片等值', '~{s} Shard Eq.', { s: tm.shardEq }) }} · {{ formatDuration(tm.durationMin) }}</span>
              </div>
              <div v-if="tm.r5.bestFromFloor !== tm.bestPushFromFloor" class="pc-meta" style="font-size: 12px;">
                {{ tf('注：若按单趟碎片等值最高，建议从 {f} 层起（{s} 碎片等值）', 'Note: {f}F start yields highest shards ({s} Shard Eq.)', { f: tm.r5.bestFromFloor, s: tm.r5.shardEq }) }}
              </div>
            </div>

            <div class="ug-team-3">
              <PokemonSlot
                v-for="(id, idx) in tm.ids"
                :key="`mpm-${currentTheme.key}-${tm.tierNo}-${id}`"
                :id="id"
                :name="pokeName(id, shortName(tm.namesZh[idx]))"
                :slot-no="idx + 1"
                :badge-text="tm.isLegends[idx] ? t('传说', 'Legend') : undefined"
                badge-tone="purple"
                :sub-text="slotSubText(tm.flavors[idx], tm.hateFlavors?.[idx])"
                variant="card"
              />
            </div>

            <details v-if="tm.r5.byFromFloor?.length" class="pc-details ug-start-details" :open="tm.tierNo === 1">
              <summary>{{ t('全起步层冲层与收益对照（1 / 25 / 50 / 75 / 100 / 150 层）', 'All Start Floors Comparison (1–150F)') }}</summary>
              <div class="pc-table-wrap">
                <table class="pc-table ug-start-table">
                  <thead>
                    <tr>
                      <th>{{ t('起步', 'Start') }}</th>
                      <th>{{ t('均/最高', 'Avg/Max') }}</th>
                      <th>{{ t('碎片', 'Shards') }}</th>
                      <th>{{ t('传洞', 'Leg.G') }}</th>
                      <th>{{ t('至尊宝石', 'Supreme') }}</th>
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
                      <td class="pc-num"><strong>{{ formatMeanFloor(row) }}</strong>/{{ row.maxFloor }}</td>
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
      </div>

      <!-- 视图三：懒人有啥上啥（宽敞 4 列卡片，纯选将名单） -->
      <div v-else class="ug-pool-grid">
        <article
          v-for="(m, idx) in activePool"
          :key="`pool-${currentTheme.key}-${poolMode}-${m.id}`"
          class="ug-mon-card"
          :class="{ 'is-legend': m.isLegend }"
        >
          <div class="ug-mon-top">
            <div class="ug-mon-top-left">
              <span class="ug-mon-rank">#{{ idx + 1 }}</span>
              <span v-if="m.isLegend" class="pc-badge pc-badge-purple">{{ t('传说', 'Legend') }}</span>
              <span v-else class="pc-tag">{{ t('非传说', 'Regular') }}</span>
              <span v-if="m.isMega" class="pc-badge pc-badge-brand">Mega</span>
            </div>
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
  </div>
</template>

<style scoped>
.ug-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ug-head-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ug-theme-summary {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px 16px;
}

.ug-theme-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.ug-theme-name {
  margin: 0;
  border: 0;
  padding: 0;
  font-size: var(--pc-fs-xl);
  font-weight: 800;
}

.ug-theme-types {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ug-rules-fold {
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  padding: 6px 10px;
  font-size: var(--pc-fs-xs);
}

.ug-rules-fold summary {
  cursor: pointer;
  color: var(--vp-c-text-2);
  font-weight: 600;
}

.ug-rules-inline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.ug-rule-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.ug-rule-pill strong {
  color: var(--vp-c-text-1);
}

.ug-rule-pill.is-warn {
  color: var(--pc-warn);
  border-color: var(--pc-warn-bg);
  background: var(--pc-warn-bg);
  font-weight: 600;
}

/* 三格对称横幅列表 */
.ug-sub-banners {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 820px) {
  .ug-sub-banners {
    grid-template-columns: 1fr;
  }
}

.ug-sub-banner {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 4px;
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.ug-sub-banner strong {
  font-size: var(--pc-fs-md);
  font-weight: 700;
}

.ug-sub-banner span {
  font-size: var(--pc-fs-xs);
  opacity: 0.88;
}

.ug-sub-banner:hover:not(.active) {
  border-color: var(--vp-c-brand-1);
}

.ug-sub-banner.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-1);
  color: #ffffff;
}

/* 内容面板头 + 开关组 */
.ug-section-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px 14px;
  margin-bottom: 16px;
}

.ug-section-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: var(--pc-fs-lg);
}

.ug-toolbar-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ug-filter-switches {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ug-switch-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 11px 0 8px;
  border-radius: 999px;
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.ug-switch-pill:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
}

.ug-switch-pill.active {
  border-color: var(--vp-c-brand-1);
  background: color-mix(in srgb, var(--vp-c-brand-1) 12%, var(--vp-c-bg));
  color: var(--vp-c-text-1);
}

.ug-switch-pill.disabled,
.ug-switch-pill:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ug-switch-track {
  position: relative;
  display: inline-block;
  width: 26px;
  height: 15px;
  border-radius: 999px;
  background: var(--pc-border);
  transition: background-color 0.15s ease;
  flex-shrink: 0;
}

.ug-switch-pill.active .ug-switch-track {
  background: var(--vp-c-brand-1);
}

.ug-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 0.15s ease;
}

.ug-switch-pill.active .ug-switch-thumb {
  transform: translateX(11px);
}

/* 2 列宽敞队卡（仅 1 队时占满宽或保持清爽） */
.ug-teams-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.ug-teams-grid.is-single {
  grid-template-columns: minmax(0, 1fr);
}

@media (max-width: 960px) {
  .ug-teams-grid {
    grid-template-columns: 1fr;
  }
}

.ug-team-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
}

.ug-team-card.ug-champ-card {
  border-color: var(--vp-c-brand-1);
}

.ug-tc-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.ug-tc-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--pc-fs-md);
}

.ug-push-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ug-overview-table th,
.ug-overview-table td {
  padding: 8px 10px;
  font-size: var(--pc-fs-xs);
}

.ug-overview-row {
  cursor: pointer;
}

.ug-overview-row:hover {
  background: var(--vp-c-bg-soft);
}

.ug-sched-kpis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 780px) {
  .ug-sched-kpis {
    grid-template-columns: 1fr;
  }
}

.ug-sched-details {
  margin-top: 0;
}

.ug-slots-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 820px) {
  .ug-slots-grid {
    grid-template-columns: 1fr;
  }
}

.ug-slot-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
}

.ug-slot-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: var(--pc-fs-sm);
}

.ug-slot-trips {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ug-slot-trip {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 4px 8px;
  font-size: var(--pc-fs-xs);
  font-variant-numeric: tabular-nums;
}

.ug-push-compare {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ug-tier-box {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 9px 12px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
}

.ug-tier-box.is-maxed {
  border-color: var(--pc-ok-bg);
  background: var(--pc-ok-bg);
}

.ug-tier-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.ug-tier-nums {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 6px;
  font-size: var(--pc-fs-sm);
  font-variant-numeric: tabular-nums;
}

.ok-val {
  color: var(--pc-ok);
  font-size: var(--pc-fs-md);
}

.ug-team-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 520px) {
  .ug-team-3 {
    grid-template-columns: 1fr;
  }
}

.ug-start-details {
  margin-top: 0;
}

.ug-start-table th,
.ug-start-table td {
  padding: 6px 5px;
  font-size: 11.5px;
  white-space: nowrap;
}

.ug-opt-tag {
  margin-left: 3px;
  padding: 0 5px;
  font-size: 10.5px;
}

/* 懒人有啥上啥：桌面 4 列宽敞大卡 */
.ug-pool-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

@media (max-width: 1120px) {
  .ug-pool-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 780px) {
  .ug-pool-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 480px) {
  .ug-pool-grid {
    grid-template-columns: 1fr;
  }
}

.ug-mon-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  min-width: 0;
  transition: border-color 0.14s ease;
}

.ug-mon-card:hover {
  border-color: var(--vp-c-brand-1);
}

.ug-mon-card.is-legend {
  border-top: 3px solid var(--pc-purple);
}

.ug-mon-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.ug-mon-top-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.ug-mon-rank {
  font-size: var(--pc-fs-sm);
  font-weight: 800;
  color: var(--vp-c-text-1);
  font-variant-numeric: tabular-nums;
}

.ug-mon-main {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.ug-mon-avatar {
  width: 68px;
  height: 68px;
  border-radius: 50%;
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  padding: 0;
  cursor: pointer;
  transition: border-color 0.14s ease, transform 0.14s ease;
}

.ug-mon-avatar:hover {
  border-color: var(--vp-c-brand-1);
  transform: translateY(-1px);
}

.ug-mon-sprite {
  width: 64px;
  height: 64px;
  object-fit: contain;
  image-rendering: pixelated;
}

.ug-mon-fallback {
  font-size: 20px;
  font-weight: 800;
  color: var(--vp-c-text-1);
}

.ug-mon-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  flex: 1 1 auto;
}

.ug-mon-name {
  font-size: var(--pc-fs-md);
  font-weight: 700;
  color: var(--vp-c-text-1);
  line-height: 1.35;
  word-break: break-word;
}

.ug-mon-types {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.ug-mon-flavor {
  line-height: 1.35;
}
</style>
