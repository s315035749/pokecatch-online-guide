<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { floorChart } from '../utils/undergroundFloorRange.mjs';

const props = defineProps<{stats: {start:number; min:number; max:number; n:number; counts:number[]}}>();
const { t } = useLocale();
const chart = computed(() => floorChart(props.stats));
</script>

<template>
  <figure class="floor-chart" :aria-label="t('到达层分布','Distribution of floors reached', '到達階の分布')">
    <div class="peak-row">
      <span v-for="peak in chart.peaks" :key="peak.floor" class="peak-label">
        <b>F{{ peak.floor }}</b><span>{{ peak.share }}</span>
      </span>
    </div>
    <div class="plot">
      <span class="y-label">{{ t('占比','Share', '割合') }}</span>
      <span v-for="(tick,i) in chart.yTicks" :key="i" class="grid-line" :style="{top:i*25+'%'}"><span>{{ tick }}%</span></span>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline :points="chart.points" fill="none" stroke="currentColor" stroke-width="1.7"
          stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
        <path v-for="peak in chart.peaks" :key="peak.floor"
          :d="`M${peak.labelX} -11 L${peak.x} ${peak.y}`" fill="none"
          stroke="var(--ug-good)" stroke-width="1" opacity=".72" vector-effect="non-scaling-stroke" />
      </svg>
      <i v-for="peak in chart.peaks" :key="peak.floor" class="peak-dot"
        :style="{left:peak.x+'%',top:peak.y+'%'}" aria-hidden="true"></i>
      <span v-for="tick in chart.xTicks" :key="tick.floor" class="x-tick" :style="{left:tick.at+'%'}">{{ tick.floor }}</span>
    </div>
    <figcaption>{{ t('到达层','Floor reached', '到達階') }}</figcaption>
  </figure>
</template>

<style scoped>
.floor-chart {margin:10px 0 0;padding:10px 12px 8px;border:1px solid var(--keyline);border-radius:10px;color:var(--vp-c-text-2);font-size:12px;line-height:1.4;}
.peak-row {display:flex;margin:0 13px 0 42px;color:var(--ug-good);font-weight:650;}
.peak-label {display:flex;justify-content:center;align-items:center;gap:5px;flex:1;white-space:nowrap;}
.peak-label b {color:var(--accent);}
.y-label {position:absolute;right:calc(100% + 7px);bottom:calc(100% + 13px);white-space:nowrap;}
.plot {position:relative;height:134px;margin:20px 13px 25px 42px;border-left:1px solid var(--keyline);border-bottom:1px solid var(--keyline);}
.grid-line {position:absolute;width:100%;left:0;border-top:1px dashed var(--keyline);}
.grid-line span,.x-tick {width:max-content;white-space:nowrap;}
.grid-line span {position:absolute;right:calc(100% + 7px);transform:translateY(-50%);}
.plot svg {position:absolute;inset:0;width:100%;height:100%;color:var(--accent);overflow:visible;}
.x-tick {position:absolute;top:calc(100% + 5px);transform:translateX(-50%);}
figcaption {text-align:center;padding-left:29px;}
.y-label,figcaption {font-weight:600;}
.peak-dot {position:absolute;border:1px solid var(--vp-c-bg);width:7px;height:7px;transform:translate(-50%,-50%);border-radius:50%;background:var(--accent);}
@container trip (max-width:420px) {
  .floor-chart {padding:8px;font-size:11px;}
  .plot {height:112px;margin-left:37px;margin-top:16px;}
  .peak-row {margin-left:37px;}
  .peak-label {flex-direction:column;gap:0;}
}
</style>
