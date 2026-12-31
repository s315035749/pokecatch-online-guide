<script setup>
import {computed} from 'vue';
import {useLocale} from '../utils/i18n';
import UndergroundPublicDepth from './UndergroundPublicDepth.vue';
import UndergroundResourceIcon from './UndergroundResourceIcon.vue';

const props=defineProps({report:Object,label:String,showDepth:Boolean});
const {t,tf}=useLocale();
const tiers=computed(()=>t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme'], ['ふつう','ややめずらしい','めずらしい','伝説','至高']));
const name=k=>k==='eq'?t('碎片等值','Shard value', 'かけら換算'):k==='candy'?t('神奇糖果','Rare Candy', 'ふしぎなアメ'):tiers.value[k];
const fmt=(n,d=0)=>n.toLocaleString(t('zh-CN', 'en-US', 'ja-JP'),{maximumFractionDigits:d});
const digits=k=>k===4?3:k==='eq'?0:2;
const interval=(n,d)=>fmt(n.p10,d)+'–'+fmt(n.p90,d);
// Only an empty prefix is equivalent to the original estimate. Older
// replies can include a conditional total alongside an explicit opening.
const original=computed(()=>props.report?.opening??(props.report?.collected===0?props.report.total:null));
const paid=computed(()=>original.value?.paid);
const title=computed(()=>props.report.missing
  ?tf('开局 {n} 趟预估',props.report.count===1?'Opening estimate · 1 trip':'Opening estimate · {n} trips',{n:props.report.count}, '開始時の見込み（{n}回分）')
  :t('开局全天预估','Initial full-day estimate', '開始時の見込み（1日分）'));
const drops=computed(()=>{
  const r=paid.value;
  const rows=[{label:t('真碎片','Shards', '直接入手するかけら'),tier:'shards',n:r.shards,d:0},
    ...r.geodes.map((n,k)=>({label:tiers.value[k]+t('晶洞',' geodes', k===1 || k===2 ? 'ジオード' : 'のジオード'),tier:k,n,d:digits(k)})),
    {label:t('神奇糖果','Rare Candy', 'ふしぎなアメ'),tier:'candy',n:r.candy,d:2}];
  if(r.legendary.credit?.mean>0)rows.push({label:t('传说 · 开洞','Legendary from geodes', '伝説 · ジオードから入手'),n:r.legendary.direct,d:2});
  for(const row of r.targets)if(row.credit.mean>0)rows.push({
    label:name(row.tier)+t(' · 折算部分',' from exchange', ' · 交換分'),n:row.credit,d:2
  });
  return rows;
});
</script>

<template>
  <section class="ud-range" :data-ug-range="report?.status??'loading'" :aria-busy="!report">
    <div v-if="paid" class="range-layout" :style="{'--metrics':paid.targets.length+(showDepth?2:0)}">
      <div class="periods">
        <span class="legend">{{ t('刷新范围','Refresh range', '洞窟更新による幅') }} <span>P10–P90</span></span>
        <strong data-period="opening">{{ title }}</strong>
      </div>
      <div class="metrics" :class="{trip:showDepth}">
        <div v-for="row in paid.targets" :key="row.tier" class="metric" :data-reward="row.tier">
          <span class="metric-label">
            <UndergroundResourceIcon :tier="row.tier" :label="name(row.tier)" />
            <span>{{name(row.tier)}}<small v-if="row.credit.mean>0">{{t('含折算','incl. exchange', '交換分込み')}}</small></span>
          </span>
          <div class="reading" role="group" :aria-label="title+' · '+name(row.tier)" data-period="opening">
            <b :data-mean="row.tier" :data-opening-mean="row.tier">{{fmt(row.n.mean,digits(row.tier))}}</b>
            <small :data-range="row.tier" :data-opening-range="row.tier"
              :aria-label="t('刷新范围','Refresh range', '洞窟更新による幅')+' P10–P90 '+interval(row.n,digits(row.tier))">{{interval(row.n,digits(row.tier))}}</small>
          </div>
        </div>
        <template v-if="showDepth">
          <div class="metric floors">
            <span class="metric-label">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/></svg>
              {{t('期望均层','Avg. floor', '平均到達階')}}
            </span>
            <UndergroundPublicDepth class="reading" grouped data-period="opening" :depth="original.depth" />
          </div>
          <div class="metric duration">
            <span class="metric-label">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>
              {{t('预计用时','Duration', '予想時間')}}
            </span>
            <div class="reading" role="group" :aria-label="title+' · '+t('预计用时','Duration', '予想時間')" data-period="opening">
              <b>{{ tf('{n} 分钟','{n} min',{n:fmt(Math.ceil(original.minutes.mean))}, '{n}分') }}</b>
            </div>
          </div>
        </template>
      </div>
    </div>
    <div v-if="report?.collected===0 && report.late" class="hint">{{t('仅计 24 小时内可收。','Only returns within 24 hours count.', '24時間以内に回収できる分のみ。')}}</div>
    <div v-if="!report" class="hint" role="status">{{t('正在统计刷新路线…','Checking refresh paths…', '洞窟の更新ルートを集計中…')}}</div>
    <div v-else-if="!paid" class="hint" role="status">{{t('暂无可靠的刷新范围，仍可按方案派队。','Range unavailable. You can still dispatch these teams.', '更新による幅を算出できません。プランどおりの派遣は可能です。')}}</div>
    <details v-else>
      <summary>{{label?label+' · ':''}}{{t('掉落与折算','Drops and exchange', 'ドロップと交換分')}}</summary>
      <div class="hint"><template v-if="report.collected===0">{{tf('{n} 条刷新路线',report.paths===1?'1 refresh path':'{n} refresh paths',{n:fmt(report.paths)}, '洞窟の更新ルート{n}通り')}} · </template>
        {{t('均层含倒下层。区间仅反映刷新差异，实际掉落会波动。','Floors include the one reached on defeat. Ranges reflect cave refreshes only. Actual drops vary.', '平均到達階には倒れた階も含みます。幅は洞窟の更新による差だけを示し、実際のドロップ数は変動します。')}}</div>
      <div class="raw">
        <template v-for="row in drops" :key="row.label">
          <span class="resource"><UndergroundResourceIcon v-if="row.tier!=null" :tier="row.tier" :label="row.label" />{{row.label}}</span>
          <b>{{fmt(row.n.mean,row.d)}}</b><span>{{interval(row.n,row.d)}}</span>
        </template>
      </div>
      <div class="hint">{{t('晶洞按开洞前计。','Geodes are counted before opening.', 'ジオードは開ける前の個数です。')}}
        <template v-if="paid.targets.some(r=>r.credit.mean>0)">{{t('折算部分已计入上方奖励。',' Exchange amounts are included above.', '交換分は上の報酬に含まれています。')}}</template>
      </div>
    </details>
  </section>
</template>

<style scoped>
.ud-range {
  container:forecast / inline-size;min-width:0;align-self:start;
  border:1px solid var(--keyline);border-radius:12px;background:var(--pc-surface);
  padding:14px 18px 10px;font-variant-numeric:tabular-nums;line-height:1.35;
}
.ud-result .ud-range{margin:12px 0}
.range-layout {
  --space:clamp(10px,2cqi,24px);
  font-size:14px;
  min-width:0;overflow-wrap:anywhere;
}
.metrics{display:grid;grid-template-columns:repeat(var(--metrics),minmax(0,1fr));row-gap:4px}
.periods,.metric-label,.resource{display:flex;align-items:center;gap:6px;min-width:0}
.periods{flex-wrap:wrap;gap:3px 12px;margin-bottom:8px}
.periods strong{order:-1;font-size:15px;font-weight:700;color:var(--vp-c-text-1)}
.legend,.metric-label small,.reading small,.hint{color:var(--vp-c-text-2);font-size:12px;font-weight:400}
.legend span{white-space:nowrap}
.metric {display:grid;grid-template-rows:subgrid;grid-row:span 2;min-width:0}
.metric-label,.resource{font-size:14px;font-weight:650;color:var(--vp-c-text-1)}
.metric-label small{display:inline-block;margin-inline-start:4px}
.metric-label svg{width:19px;height:19px;flex:none;fill:none;stroke:var(--accent);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.reading {
  --value-size:clamp(22px,2.7cqi,28px);--value-color:var(--accent);
  min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:2px;
}
.reading b{font-size:var(--value-size);font-weight:750;color:var(--value-color);letter-spacing:-.025em;line-height:1.2}
.duration b{font-size:calc(var(--value-size) * .83);line-height:1.45}
.hint{margin-top:5px}
.raw{display:grid;align-items:center;text-align:end;grid-template-columns:minmax(0,1fr) auto auto;gap:5px 10px;margin:6px 0;font-size:13px;max-width:480px;overflow-wrap:anywhere}
.raw .resource{text-align:start;font-size:inherit}
@container forecast (min-width:800px){
  .metric+.metric {border-inline-start:1px solid var(--keyline);padding-inline-start:var(--space)}
}
@container forecast (max-width:799px){
  .metrics{grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));column-gap:12px}
  .metric{padding-block-end:6px}
}
@container forecast (max-width:365px){
  .metric-label{font-size:13px}
  .metric-label small{display:block;margin:0}
  .metrics{grid-template-columns:repeat(auto-fit,minmax(min(100%,105px),1fr));column-gap:8px}
  .reading{--value-size:20px}
  .reading small,.legend,.metric-label small{font-size:11.5px}
  .metric-label,.resource{gap:4px}
  .resource{flex-wrap:wrap}
  .metric-label :deep(img),.resource :deep(img){width:21px;height:21px}
  .raw{grid-template-columns:minmax(0,1fr) minmax(0,.6fr) minmax(0,1fr);font-size:12px;gap:7px 5px}
}
/* In a short card keep floor and duration together, even with one reward. */
@container forecast (min-width:218px) and (max-width:555px){
  .metrics.trip{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:8px}
  .metrics.trip [data-reward]:nth-child(odd):nth-last-child(3){grid-column:1/-1}
}
@container forecast (min-width:556px) and (max-width:799px){
  .metrics.trip{grid-template-columns:repeat(4,minmax(0,1fr))}
  .metrics.trip .floors:nth-child(4){grid-column:1}
}
@container dispatch (max-width:490px){.ud-range{padding:10px}}
.ud-range details{border-top:1px solid var(--keyline);margin-top:10px;padding:0}
.ud-range summary{margin:0;padding:8px 0 0;cursor:pointer;color:var(--accent);font-weight:600;font-size:13px}
.ud-range details[open] summary{padding-bottom:6px}
</style>
