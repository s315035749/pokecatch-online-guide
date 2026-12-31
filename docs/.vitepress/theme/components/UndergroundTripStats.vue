<script setup lang="ts">
import { computed, ref } from 'vue';
import { useLocale } from '../utils/i18n';
import { floorSeries, reachedFloor, reachedStats } from '../utils/undergroundFloorRange.mjs';
import UndergroundFloorChart from './UndergroundFloorChart.vue';

const props = defineProps<{
  start: number; floor: number; minutes: number; value: number;
  terminal?: Record<number, number>; distribution?: { min: number; counts: number[] };
}>();
const { t, tf } = useLocale();
const expanded = ref(true);
const stats = computed(() => {
  const series = props.distribution ?? floorSeries(props.terminal);
  return reachedStats(props.start, series);
});
const mean = computed(() => stats.value?.mean ?? reachedFloor(props.floor));
const floorHint = computed(() => stats.value
  ? t('按实际到达的楼层统计，包含队伍倒下的那一层。','Includes the floor where the team fell.', '挑戦した最後の階で集計します。チームが倒れた階も含みます。')
  : t('旧记录仅有平均通过层，估算到达层，无法还原分布。','Estimated from the old mean cleared floor. No distribution was saved.', '旧記録には平均突破階しかないため、到達階は推定値です。分布は復元できません。'));
function duration(min: number) {
  const total = Math.ceil(min);
  const h = Math.floor(total / 60), m = total % 60;
  if (!h) return tf('{m} 分', '{m}m', { m }, '{m}分');
  if (!m) return tf('{h} 小时', '{h}h', { h }, '{h}時間');
  return tf('{h}时{m}分', '{h}h {m}m', { h, m: String(m).padStart(2, '0') }, '{h}時間{m}分');
}
</script>

<template>
  <div class="trip-stats">
    <dl class="floors" :title="floorHint" :aria-label="t('到达层统计','Floors reached', '到達階の統計')">
      <div><dt>{{ stats ? t('期望到达','Avg. floor', '平均到達階') : t('估算到达','Est. floor', '推定到達階') }}</dt><dd>F{{ mean.toFixed(1) }}</dd></div>
      <div>
        <dt :title="t('第 10 至 90 百分位','10th–90th percentiles', '第10〜第90パーセンタイル')">{{ t('80% 范围','Mid 80%', '中央80%の範囲') }}</dt>
        <dd v-if="stats" class="typical">F{{ stats.low }}<template v-if="stats.high !== stats.low">–{{ stats.high }}</template></dd>
        <dd v-else>—</dd>
      </div>
      <div><dt>{{ t('实测最低','Lowest', '実測最低') }}</dt><dd>{{ stats ? 'F'+stats.min : '—' }}</dd></div>
      <div><dt>{{ t('实测最高','Highest', '実測最高') }}</dt><dd>{{ stats ? 'F'+stats.max : '—' }}</dd></div>
    </dl>
    <div class="details">
      <dl>
        <div><dt>{{ t('起始层', 'Start', '開始階') }}</dt><dd>F{{ start }}</dd></div>
        <div><dt>{{ t('预计耗时', 'Est. time', '予想時間') }}</dt><dd>{{ duration(minutes) }}</dd></div>
        <div><dt>{{ t('碎片等值', 'Shard eq.', 'かけら換算') }}</dt><dd>{{ Math.round(value).toLocaleString(t('zh-CN', 'en-US', 'ja-JP')) }}</dd></div>
      </dl>
      <button v-if="stats" type="button" class="plot-toggle" :aria-expanded="expanded" @click="expanded=!expanded">
        <svg viewBox="0 0 20 18" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2 2v14h16M5 12l4-5 3 3 5-7"/>
        </svg>
        {{ t('分布图','Chart', '分布図') }}
        <i aria-hidden="true"></i>
      </button>
    </div>
    <UndergroundFloorChart v-if="expanded && stats" :stats="stats" />
  </div>
</template>

<style scoped>
.trip-stats {align-self:stretch;font-variant-numeric:tabular-nums;}
.trip-stats dl {display:grid;grid-template-columns:1fr 1.35fr 1fr 1fr;margin:0;}
dl > div {padding-inline:10px;border-inline-start:1px solid var(--keyline);}
dl > div:first-child {padding-inline-start:0;border:0;}
dl > div:last-child {padding-inline-end:0;}
dt {font-size:13px;font-weight:550;line-height:1.35;color:var(--vp-c-text-2);}
dd {margin:3px 0 0;color:var(--accent);line-height:1.25;font-size:18px;font-weight:750;white-space:nowrap;}
.floors div:first-child dd,.typical {color:var(--ug-good);}
.details {display:flex;align-items:center;margin-top:9px;padding-top:8px;border-top:1px solid var(--keyline);}
.details dl {flex:1;grid-template-columns:1fr 1.35fr 1fr;}
.details dd {font-size:16px;}
.plot-toggle {flex:0 0 23%;display:flex;justify-content:center;align-items:center;gap:6px;min-height:36px;
  border:1px solid var(--keyline);border-radius:8px;background:var(--wash,var(--vp-c-bg-soft));color:var(--accent);font-weight:700;font-size:13px;cursor:pointer;}
.plot-toggle:hover,.plot-toggle[aria-expanded=true] {border-color:currentColor;}
.plot-toggle i {width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg);}
.plot-toggle[aria-expanded=true] i {transform:translateY(2px) rotate(225deg);}
.plot-toggle:focus-visible {outline:2px solid var(--accent);outline-offset:2px;}
@container trip (max-width:460px) {
  dl > div {padding-inline:5px;}
  dt {font-size:12px;}
  dd {font-size:16px;}
  .details dd {font-size:14px;}
  .plot-toggle {gap:4px;font-size:12px;}
}
@container trip (max-width:330px) {
  dl > div {padding-inline:3px;}
  dt {font-size:11px;white-space:nowrap;}
  dd {font-size:14px;}
  .details dd {font-size:13px;}
  .plot-toggle {padding:0;}
  .plot-toggle svg {display:none;}
}
</style>
