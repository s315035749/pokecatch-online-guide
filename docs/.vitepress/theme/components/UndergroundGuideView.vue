<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import ugData from '../../data/underground-full.json';
import UndergroundTypes from './UndergroundTypes.vue';
import { caveTypes } from '../utils/undergroundThemes.mjs';
import { undergroundGuideMode, undergroundTheme } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import PokemonSlot from './PokemonSlot.vue';
import UndergroundDailyBatches from './UndergroundDailyBatches.vue';
import UndergroundBoxPlanner from './UndergroundBoxPlanner.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { pushTripRequest } from '../utils/undergroundSimulation.mjs';
import UndergroundTripStats from './UndergroundTripStats.vue';

const { t, tf, pokeName, localePath } = useLocale();
const { trFlavor, trUgTheme } = useDomainI18n();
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
] as const);
onMounted(() => {
  viewMode.value = 'push';
  if (window.location.hash === '#sec-geode-shop') {
    window.location.replace(withBase(localePath('/reference/mega?tab=rules#sec-geode-shop')));
  }
});

const currentTheme = computed(() => ugData.themes.find(th => th.key === undergroundTheme.value) ?? ugData.themes[0]);
const teams = computed(() => currentTheme.value.maxPushWithLegendTeams);

function formatMeanFloor(tm: { avgFloor: number; avgFloorExact?: number }) {
  return tm.avgFloorExact != null ? tm.avgFloorExact.toFixed(1) : String(tm.avgFloor);
}

function shortName(name: string) {
  return name.replace(/^酋雷姆[（(](焰白酋雷姆|暗黑酋雷姆)[）)]$/, '$1');
}

function slotSubText(flavorZh: string, hateFlavorZh: string) {
  return trFlavor(flavorZh) + ' +20% · ' + tf('忌{f}', 'Dislikes {f}', { f:trFlavor(hateFlavorZh) });
}

function formatDuration(min: number) {
  if (min < 60) return tf('{m}分', '{m}m', { m: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? tf('{h}时{m}分', '{h}h {m}m', { h, m }) : tf('{h}小时', '{h}h', { h });
}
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
      <UndergroundDailyBatches v-if="viewMode === 'push'" />
      <div v-else class="ug-push-wrap">
        <div class="ug-theme-title-row">
          <strong class="ug-theme-name">{{ trUgTheme(currentTheme.shortZh) }}</strong>
          <select v-model="undergroundTheme" class="ug-cave" :aria-label="t('选择洞窟', 'Choose cave')">
            <option v-for="th in ugData.themes" :key="th.key" :value="th.key">{{ trUgTheme(th.shortZh) }}</option>
          </select>
          <div class="ug-theme-types"><UndergroundTypes :types="caveTypes[currentTheme.key]" /></div>
          <span class="ug-aim">{{ t('满配 R5', 'Maxed R5') }}</span>
        </div>
        <article v-for="tm in teams" :key="currentTheme.key + '-' + tm.tierNo" class="ug-team-card" :class="{ 'ug-champ-card': tm.tierNo === 1 }">
          <header class="ug-tc-head">
            <strong>{{ tm.tierNo === 1 ? t('首选队伍', 'Top team') : tf('备选队伍 {n}', 'Alternative {n}', { n: tm.tierNo - 1 }) }}</strong>
            <UndergroundTripStats :start="tm.bestPushFromFloor" :floor="tm.avgFloorExact ?? tm.avgFloor"
              :minutes="tm.durationMin" :value="tm.shardEq" />
          </header>
          <div class="ug-team-3">
            <PokemonSlot
              v-for="(id, idx) in tm.ids"
              :key="`mpm-${currentTheme.key}-${tm.tierNo}-${id}`"
              :id="id"
              :name="pokeName(id, shortName(tm.namesZh[idx]))"
              :slot-no="idx + 1"
              :shiny="ugData.maxPushMeta.r5AllShiny"
              :badge-text="tm.isLegends[idx] ? t('传说', 'Legend') : undefined"
              badge-tone="purple"
              :sub-text="slotSubText(tm.flavors[idx], tm.hateFlavors[idx])"
              variant="card"
            />
          </div>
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
    </div>
  </div>
</template>

<style scoped>
.ug-wrap {
  --ug-tone:#125883;
  --ug-good:#096957;
  --ug-wash:color-mix(in srgb,var(--ug-tone) 7%,var(--pc-surface));
  --ug-border:color-mix(in srgb,var(--ug-tone) 19%,var(--pc-surface));
  container: underground / inline-size;
  min-width: 0;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.dark .ug-wrap { --ug-tone:#8ad8ff; --ug-good:#78e6c6; }
.ug-public {
  --ink:#125883;
  --accent:var(--ug-tone);
  --tint:var(--ug-wash);
  --stamp:#0b3e60;
  --keyline:var(--ug-border);
  --vp-c-brand-1:var(--ug-tone);
  --vp-c-brand-3:#125883;
  --vp-c-brand-soft:var(--ug-wash);
}
.ug-wrap :deep(.box-team-panel) { margin-bottom:12px; }
.ug-wrap :deep(.panel-head) { gap:10px; }
.ug-wrap :deep(.inventory strong) { font-size:15px; padding:7px 12px; }
.ug-wrap :deep(.source button:focus-visible) { outline:3px solid var(--ug-tone); outline-offset:3px; }
.ug-public :is(button,summary,select):focus-visible { outline:3px solid var(--accent); outline-offset:2px; }
.ug-modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); margin-block: 10px 16px; border-radius:10px; padding:4px; background:var(--ug-wash); border:1px solid var(--ug-border); }
.ug-modes .pc-seg-btn { white-space: normal; height: auto; min-height: 42px; padding: 6px; }
.ug-modes .pc-seg-btn.active { color:var(--ug-tone);background:var(--pc-surface);box-shadow:0 1px 5px #112c4c1c, inset 0 -3px var(--ug-tone);border-radius:7px; }
@container underground (max-width:480px){
  .ug-modes { margin:8px 0 12px; gap:2px; }
  .ug-modes .pc-seg-btn { padding:5px 3px; font-size:13px; line-height:1.35; text-wrap:balance; }
}
.ug-push-wrap { display:grid; gap:16px; }
.ug-theme-title-row, .ug-theme-types { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; }
.ug-theme-title-row { background: var(--tint); padding: 10px 12px; border-left: 4px solid var(--accent); }
.ug-theme-name { color: var(--accent); font-size: 17px; }
.ug-cave { display:none; }
.ug-aim { margin-left:auto; font-size:13px; color:var(--vp-c-text-2); }
.ug-team-card { container:trip / inline-size; min-width:0; border:1px solid var(--keyline); border-radius:12px; background:var(--pc-surface); padding:0 14px 12px; }
.ug-champ-card { border-color:var(--accent); }
.ug-tc-head { display:grid; align-items:center; grid-template-columns: 140px minmax(0,1fr); gap:12px; background:var(--tint); padding:13px 15px; margin:0 -14px 10px; border-radius:11px 11px 0 0; border-bottom:1px solid var(--keyline); }
.ug-tc-head strong {font-size:17px;line-height:1.3;}
.ug-champ-card .ug-tc-head strong {color:var(--accent);}
@container trip (max-width:680px) {
  .ug-tc-head { grid-template-columns:minmax(0,1fr); gap:9px; }
}
.ug-team-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.ug-team-3 :deep(.ps-card) { min-width: 0; padding: 6px; border: 0; box-shadow: none; background: transparent; }
.ug-team-3 :deep(.ps-sub) { white-space: normal; overflow-wrap: anywhere; line-height: 1.5; font-size: 13px; }
.ug-wrap .pc-table-wrap { max-width: 100%; }
.ug-wrap .pc-table td { font-size: 13px; }
.ug-wrap .is-best-row td { background: var(--tint); }
.ug-opt-tag { margin-left:6px; }
@container underground (max-width:570px) {
  .ug-theme-name { display:none; }
  .ug-cave { display:block; max-width:100%; min-height:38px; appearance:auto; padding:5px 8px; background:var(--pc-surface); border:1px solid var(--keyline); color:var(--accent); border-radius:6px; font-weight:650; }
  .ug-team-card { padding-inline:10px; }
  .ug-tc-head { margin-inline:-10px; padding:12px; }
  .ug-team-3 { gap:3px; }
  .ug-team-3 :deep(.ps-card) { padding-inline:2px; }
  .ug-team-3 :deep(.ps-card-top) { flex-wrap:wrap; }
  .ug-wrap .pc-details { padding-inline:9px; }
}
@container underground (max-width: 450px) {
  .ug-team-3 { grid-template-columns: 1fr; }
  .ug-team-3 :deep(.ps-card) { display: grid; grid-template-columns: 72px minmax(0, 1fr); align-items: center; gap: 4px; }
  .ug-team-3 :deep(.ps-avatar-box) { grid-row: 1 / 5; grid-column: 1; }
  .ug-team-3 :deep(.ps-card-top) { justify-content: center; }
}
</style>
