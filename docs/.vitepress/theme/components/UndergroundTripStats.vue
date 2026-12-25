<script setup lang="ts">
import { useLocale } from '../utils/i18n';

defineProps<{ start: number; floor: number; minutes: number; value: number }>();
const { t, tf, isEn } = useLocale();
function duration(min: number) {
  const total = Math.ceil(min);
  const h = Math.floor(total / 60), m = total % 60;
  if (!h) return tf('{m} 分', '{m}m', { m });
  if (!m) return tf('{h} 小时', '{h}h', { h });
  return tf('{h}时{m}分', '{h}h {m}m', { h, m: String(m).padStart(2, '0') });
}
</script>

<template>
  <dl class="trip-stats">
    <div><dt>{{ t('起始层', 'Start floor') }}</dt><dd>F{{ start }}</dd></div>
    <div><dt>{{ t('预计到达', 'Est. final floor') }}</dt><dd>F{{ floor.toFixed(1) }}</dd></div>
    <div><dt>{{ t('预计耗时', 'Est. time') }}</dt><dd>{{ duration(minutes) }}</dd></div>
    <div><dt>{{ t('碎片等值', 'Shard value') }}</dt><dd>{{ Math.round(value).toLocaleString(isEn ? 'en-US' : 'zh-CN') }}</dd></div>
  </dl>
</template>

<style scoped>
.trip-stats {
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-self:stretch;
  gap:10px 0;margin:0;font-variant-numeric:tabular-nums;
}
.trip-stats div {display:flex;flex-direction:column;justify-content:space-between;padding-inline:12px;border-inline-start:1px solid var(--keyline);}
.trip-stats dt {font-size:13px;font-weight:550;line-height:1.35;color:var(--vp-c-text-2);}
.trip-stats dd {margin:3px 0 0;color:var(--accent);line-height:1.25;font-size:19px;font-weight:750;white-space:nowrap;}
.trip-stats div:nth-child(even) dd {color:var(--ug-good);}
@container trip (max-width:680px) {
  .trip-stats div {padding-inline:8px;}
  .trip-stats div:first-child {padding-inline-start:0;border:0;}
  .trip-stats dd {font-size:17px;}
}
@container trip (max-width:410px) {
  .trip-stats {grid-template-columns:repeat(2,minmax(0,1fr));}
  .trip-stats div:nth-child(odd) {padding-inline-start:0;border:0;}
}
</style>
