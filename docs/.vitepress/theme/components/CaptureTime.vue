<script setup>
import {computed} from 'vue';
import {captureClock} from '../utils/captureClock.mjs';
import {useLocale} from '../utils/i18n';

const props=defineProps({condition:Object,stats:Object});
const {t}=useLocale();
const speed=defineModel('speed',{type:Number,default:1});
const clock=computed(()=>captureClock(props.condition,props.stats,{speed:speed.value}));
function duration(seconds){
  const s=Math.round(seconds);
  if(s<60)return s+t(' 秒',' s');
  const minutes=Math.round(seconds/60);
  if(minutes>=60){
    const rest=minutes%60;
    return Math.floor(minutes/60)+t(' 小时',' h')+(rest?' '+rest+t(' 分',' min'):'');
  }
  return Math.floor(s/60)+t(' 分',' min')+(s%60?' '+s%60+t(' 秒',' s'):'');
}
</script>

<template>
  <div v-if="clock.battleSeconds!=null" class="catch-clock" data-capture-time>
    <span>{{ t('平均每战约','Avg. battle') }} <b>{{ duration(clock.battleSeconds) }}</b></span>
    <span v-if="clock.expectedSeconds!=null">{{ t('连续挑战平均捕获用时约','Avg. time to catch with repeated attempts') }} <b>{{ duration(clock.expectedSeconds) }}</b></span>
    <div role="group" :aria-label="t('游戏速度','Game speed')">
      <button v-for="s in [1,4]" :key="s" type="button" :aria-pressed="s===speed" @click="speed=s">{{ s }}×</button>
    </div>
    <small v-if="clock.expectedSeconds!=null">{{ t('按在线自动挑战估算，不含等待开放和额外动画时间。','Estimated for continuous online play. Excludes availability gaps and extra animation time.') }}</small>
    <small v-else-if="clock.status==='approach'">{{ t('仅计首领战，不含沿途野怪。','Boss battle only. Excludes wild encounters on the way.') }}</small>
    <small v-else-if="['roaming','world-window'].includes(clock.status)">{{ t('仅计本场战斗，不含等待下一次出现。','Battle only. Excludes waiting for another encounter.') }}</small>
  </div>
</template>

<style scoped>
.catch-clock {display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px;margin:8px 0 12px;padding:10px 12px;background:var(--vp-c-bg-soft);border-radius:8px;font-size:14px;line-height:1.5}
.catch-clock b {white-space:nowrap;color:var(--vp-c-brand-1)}
.catch-clock small {flex-basis:100%;color:var(--vp-c-text-2);font-size:13px}
.catch-clock [role=group] {display:flex;margin-inline-start:auto;gap:2px}
.catch-clock button {min-width:44px;min-height:34px;color:var(--vp-c-text-1);border-radius:6px;font-weight:600}
.catch-clock button[aria-pressed=true] {color:var(--vp-c-brand-1);background:var(--vp-c-bg);box-shadow:0 0 0 1px currentColor}
</style>
