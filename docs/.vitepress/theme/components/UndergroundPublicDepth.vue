<script setup>
import {computed} from 'vue';
import {useLocale} from '../utils/i18n';

const props=defineProps({depth:Object,pending:Boolean,grouped:Boolean});
const {t}=useLocale();
const label=computed(()=>t('期望均层','Expected avg. floor', '平均到達階'));
const floor=n=>'F'+n.toFixed(1);
</script>

<template>
  <span class="ud-depth" :class="{grouped}" :data-ug-depth="pending?'loading':depth?'ready':'unavailable'" :aria-busy="pending">
    <template v-if="depth && !pending">
      <span class="avg">
        <template v-if="!grouped">{{ label }}</template>
        <b :aria-label="grouped?label+' '+floor(depth.mean):undefined">{{ floor(depth.mean) }}</b>
        <small v-if="depth.estimated">{{t('（估算）',' (est.)', '（推定）')}}</small>
      </span>
      <span class="interval">
        <template v-if="!grouped">{{t('刷新范围','Refresh range', '洞窟更新による幅')}} P10–P90</template>
        <b>{{floor(depth.p10)}}–{{floor(depth.p90)}}</b>
      </span>
    </template>
    <template v-else>{{pending?t('正在统计均层…','Calculating average floor…', '平均到達階を集計中…'):t('均层数据不足','Average floor unavailable', '平均到達階のデータ不足')}}</template>
  </span>
</template>

<style scoped>
.ud-depth{font-size:13px;color:var(--vp-c-text-2);font-variant-numeric:tabular-nums;line-height:1.5}
.ud-depth:not(.grouped){display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 14px}
.ud-depth>span {display:inline-flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;max-width:100%}
.ud-depth b{font-weight:700;color:var(--vp-c-text-1)}
.ud-depth:not(.grouped) b{white-space:nowrap}
.ud-depth .avg b{font-size:19px;color:var(--accent)}
.grouped .avg b{font-size:var(--value-size);color:var(--value-color);line-height:1.2;letter-spacing:-.025em}
.ud-depth small{font-size:inherit}
.grouped .interval b{font-size:12px;font-weight:400;color:inherit;line-height:1.35}
</style>
