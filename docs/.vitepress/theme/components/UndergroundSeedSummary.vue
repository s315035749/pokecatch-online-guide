<script setup>
import { computed, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { combine, dailyTotals, sampleCount, summarize } from '../utils/ugSeedRange.mjs';
import UndergroundResourceIcon from './UndergroundResourceIcon.vue';

const props=defineProps({
  rows:Array, history:Array, sent:Number, range:Object, pricing:Boolean, loading:Boolean, duration:Function
});
const {t,tf}=useLocale();
const wave=computed(()=>summarize(props.rows));
const previous=computed(()=>combine(props.history));
const current=computed(()=>combine([...props.history,wave.value]));
const final=computed(()=>props.sent+current.value.count===10);
const totals=computed(()=>props.pricing?[]:dailyTotals(current.value,final.value,props.range));
const detail=ref('wave');
watch([()=>props.rows,()=>props.history],()=>{detail.value='wave';});

const status=computed(()=>{
  if(props.pricing)return t('正在重算本波','Updating this wave', '今回の編成を再計算中');
  if(final.value)return tf('共 {n} 队','{n} teams',{n:current.value.count}, '全{n}チーム');
  const range=props.range;
  if(range?.failed || range?.finished&&!totals.value.length)return t('暂无完整路线','No full route available', '完了したルートがありません');
  if(range?.finished)return tf('{n} 条刷新样本范围','Range · {n} refresh samples',{n:totals.value.length}, '洞窟更新{n}例の範囲');
  if(range)return tf('估算中 {n}/{m}','Sampling {n}/{m}',{n:range.done,m:sampleCount}, '見積もり中 {n}/{m}');
  return props.loading?t('正在准备备选','Preparing guests', '交代候補を準備中'):t('等待本波结果','Awaiting teams', '今回の結果を待っています');
});
const cards=computed(()=>{
  const list=[];
  const accumulated=props.sent?t('导入后累计','Since import', '読み込み後の累計'):t('累计预计','Running total', '累計の見込み');
  if(wave.value.count || final.value)list.push({
    id:'day', name:props.sent?t('导入后资源预估','Since import', '読み込み後の報酬見込み'):t('全天资源预估','Daily forecast', '1日の報酬見込み'), samples:totals.value
  });
  if(wave.value.count || !final.value){
    const id=wave.value.count?detail.value:'total';
    const [name,summary]={
      wave:[t('本波预计','Wave estimate', '今回の見込み'),wave.value],
      total:[accumulated,current.value],
      history:[t('此前已派合计','Earlier teams total', 'これまでの派遣合計'),previous.value]
    }[id];
    list.push({id,name,samples:[summary]});
  }
  return list;
});
const kinds=computed(()=>[
  [4,t('至尊','Supreme', '至高')],[3,t('传说','Legendary', '伝説')],[2,t('稀有','Rare', 'めずらしい')],
  [1,t('少见','Uncommon', 'ややめずらしい')],[0,t('普通','Common', 'ふつう')],
  ['candy',t('神奇糖果','Rare Candy', 'ふしぎなアメ')],['shards',t('真碎片','Shards', '直接入手するかけら')]
]);
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:2,useGrouping:false});
function span(samples,get,format=number.format){
  const values=samples.map(get);
  const lo=format(Math.min(...values)),hi=format(Math.max(...values));
  return lo===hi?lo:lo+'–'+hi;
}
const floor=w=>w.floors/w.count;
const oneDigit=n=>n.toFixed(1);
</script>

<template>
  <div class="summary" data-ug="seed-summary">
    <section v-for="card in cards" :key="card.id==='day'?'day':'detail'" class="summary-card" :data-summary="card.id" :aria-label="card.name">
      <header>
        <strong>{{ card.name }}</strong>
        <small v-if="card.id==='day'"
          :title="range?.finished && !final?t('按完整刷新样本逐项取最低和最高，实际结果可能超出范围。','Each range covers the completed refresh samples. Actual results may fall outside it.', '最後まで進んだ更新例の最小値と最大値を項目別に示します。実際の結果が範囲外になることもあります。'):undefined">
          <span role="status">{{ status }}</span>
          <button v-if="previous.count && wave.count && card.samples.length" type="button"
            :aria-pressed="detail==='history'" @click="detail=detail==='history'?'wave':'history'">
            {{ tf('含此前已派 {n} 队','Includes {n} sent earlier',{n:previous.count}, '前回までの{n}チームを含む') }}
          </button>
        </small>
        <button v-else-if="previous.count && wave.count && (!final || detail==='history')" type="button"
          @click="detail=detail==='wave'?'total':'wave'">
          {{ detail!=='wave'?t('看本波','Show wave', '今回を見る'):t('看累计','Show total', '累計を見る') }}
        </button>
        <div v-if="card.samples.length" class="metrics">
          <span>{{ t('均层','Avg. floor', '平均到達階') }} <b>F{{ span(card.samples,floor,oneDigit) }}</b></span>
          <span>{{ t('用时','Time', '所要時間') }} <b>{{ span(card.samples,w=>w.ms,duration) }}</b></span>
        </div>
      </header>
      <div v-if="card.samples.length" class="rewards">
        <div v-for="[tier,label] in kinds" :key="tier" class="reward" :data-resource="tier">
          <span><UndergroundResourceIcon :tier="tier" :label="label" /><span>{{ label }}</span></span>
          <b :data-ug="tier===4 && card.id==='day'?'seed-bound':undefined">{{ span(card.samples,w=>typeof tier==='number'?w.geodes[tier]:w[tier]) }}</b>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.summary {
  border:1px solid var(--keyline);border-radius:14px;overflow:hidden;
  font-variant-numeric:tabular-nums;line-height:1.3;background:var(--pc-surface);
}
.summary-card {padding:12px 17px 14px;}
.summary-card + .summary-card {border-top:1px solid var(--keyline);}
[data-summary="day"] {background:var(--tint);}
header,.metrics {display:flex;align-items:center;flex-wrap:wrap;gap:5px 14px;}
header {margin-bottom:10px;}
small {display:flex;align-items:center;flex-wrap:wrap;gap:3px 12px;}
strong {color:var(--accent);font-size:16px;font-weight:750;}
small,.metrics,button {font-size:13px;color:var(--vp-c-text-2);}
button {color:var(--accent);text-decoration:underline;text-underline-offset:3px;min-height:26px;}
button[aria-pressed="true"] {font-weight:700;text-decoration-thickness:2px;}
button:focus-visible {outline:2px solid currentColor;outline-offset:2px;}
@media (pointer:coarse) {button {min-height:40px;}}
.metrics {margin-inline-start:auto;}
.metrics b {color:var(--vp-c-text-1);font-size:14px;font-weight:650;}
.rewards {display:grid;grid-template-columns:repeat(5,minmax(0,1fr)) repeat(2,minmax(0,1.55fr));}
.reward {display:grid;justify-items:center;align-content:start;gap:3px;min-width:0;}
.reward[data-resource="candy"] {border-inline-start:1px solid var(--keyline);}
.reward>span {display:flex;align-items:center;justify-content:center;gap:5px;font-size:13px;font-weight:550;}
.reward :deep(img) {width:34px;height:34px;}
.reward b {font-size:clamp(16px,2.15cqi,22px);line-height:1.25;font-weight:700;letter-spacing:-.025em;}
[data-summary="day"] .reward b {color:var(--accent);}
@container seed (max-width:925px){
  .summary-card {padding:11px 10px;}
  .reward>span {flex-direction:column;gap:2px;font-size:12px;}
  .reward b {font-size:clamp(14px,1.95cqi,18px);}
  .reward :deep(img) {width:30px;height:30px;}
}
@container seed (max-width:720px){
  .metrics {margin:0;flex-basis:100%;font-size:12px;gap:3px 12px;}
  .metrics b {font-size:13px;}
  .rewards {grid-template-columns:repeat(10,minmax(0,1fr));row-gap:10px;}
  .reward {grid-column:span 2;}
  .reward b {font-size:17px;}
  .reward[data-resource="candy"],.reward[data-resource="shards"] {
    grid-column:span 5;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;
    gap:3px 7px;padding-top:8px;border-top:1px solid var(--keyline);border-inline:0;
  }
  .reward[data-resource="candy"]>span,.reward[data-resource="shards"]>span {flex-direction:row;gap:4px;}
  .reward>span>span {max-width:100%;}
}
@container seed (max-width:430px){
  header {gap:4px 9px;}
  .summary-card {padding:10px 7px;}
  .reward b {font-size:clamp(13px,4.7cqi,17px);}
  .reward>span>span {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;}
  .reward[data-resource="candy"]>span>span,.reward[data-resource="shards"]>span>span {
    position:static;clip-path:none;width:auto;height:auto;
  }
  .reward[data-resource="candy"],.reward[data-resource="shards"] {flex-direction:column;}
}
</style>
