<script setup>
import {useLocale} from '../utils/i18n';
import {blocStageLabel} from '../utils/blocBoxRewards.mjs';
import targets from '../../data/win-targets.json';

const props=defineProps({result:Object,pct:Function});
const {t}=useLocale();
const {bloc:r,n}=props.result;
const rows=[...r.rows].sort((a,b)=>b.ended-a.ended);
const title=b=>blocStageLabel(b,t);
const stage=i=>title(rows.find(b=>b.stage===i));
const num=v=>Number(v.toFixed(2)).toLocaleString('en-US');
const moves=k=>t(...targets.bloc.moveNames[k]);
const examples=[r.lowest,r.highest].filter(Boolean);
const span=r.low===r.high?r.low:r.low+'–'+r.high;
</script>

<template>
  <div class="bloc-report">
    <div class="summary">
      <div><small>{{ t('平均突破','Mean advances') }}</small>
        <strong>{{ num(result.avgStage) }} {{ t('次','advances') }}</strong>
        <small>{{ t('常见范围 '+span+' 次 · 中位数 '+r.median, 'Typical range '+span+' · Median '+r.median) }}</small>
      </div>
      <div><small>{{ t('最常结束于','Most common finish') }}</small>
        <strong>{{ title(rows[0]) }}</strong>
        <small>{{ pct(rows[0].ended/n) }} · {{ num(rows[0].ended) }} {{ t('场','runs') }}</small>
      </div>
      <div><small>{{ t('场均伤害','Average damage') }}</small>
        <strong>{{ num(Math.round(result.avgDamage)) }}</strong>
        <small>{{ t('平均坚持 '+num(result.avgTurns)+' 秒','Average duration '+num(result.avgTurns)+' s') }}</small>
      </div>
    </div>
    <p class="reward"><b>{{ t('每次预计获得','Per run') }}</b>
      <span>{{ t('普通方块','Regular blocks') }} × {{ num(r.blocks) }}</span>
      <span>{{ t('彩虹方块','Rainbow blocks') }} × {{ num(r.rainbow) }}</span>
    </p>
    <small>{{ t('从 Lv.50 开始，首领每升级或进阶一次记为一次突破。常见范围取第 10 至 90 百分位，最多突破 '+r.cap+' 次。','Each level or rank increase from Lv.50 counts as one advance. The range spans the 10th to 90th percentiles. Up to '+r.cap+' advances are possible.') }}</small>
    <h4>{{ t('挑战如何结束','How runs ended') }}</h4>
    <div class="meter"><i :style="{width:100*r.knockouts/n+'%'}"></i></div>
    <div class="legend">
      <span>{{ t('全员倒下','Team KO') }} <b>{{ pct(r.knockouts/n) }}</b> · {{ num(r.knockouts) }}</span>
      <span>{{ t('坚持到 150 秒','Lasted 150 s') }} <b>{{ pct(1-r.knockouts/n) }}</b> · {{ num(n-r.knockouts) }}</span>
    </div>
    <div v-if="r.knockouts" class="finish">
      <b>{{ t('击倒最后一员的招式','Final KO moves') }}</b>
      <span v-for="[key,count] in r.moves" :key="key">{{ moves(key) }} {{ num(count) }} {{ t('场','runs') }} · {{ pct(count/r.knockouts) }}</span>
    </div>
    <h4>{{ r.highest?t('最低与最高伤害场次','Lowest and highest damage'):t('所有场次伤害相同','Same damage in every run') }}</h4>
    <div class="examples">
      <article v-for="(b,i) in examples" :key="b.trial">
        <b>{{ t('第 '+num(b.trial)+' 场','Run '+num(b.trial)) }} · {{ stage(b.stage) }} · {{ t('伤害 ','Damage ') }}{{ num(b.total) }}</b>
        <p v-if="b.finish">{{ t(num(b.turns)+' 秒时，首领用'+moves(b.finish.move)+'击倒最后 '+b.finish.knocked+' 只队员。',
          'At '+num(b.turns)+' s, '+moves(b.finish.move)+' knocked out the last '+b.finish.knocked+'.') }}</p>
        <p v-else>{{ t('坚持到 150 秒，仍有 '+b.survivors+' 只队员在场。','At 150 s, '+b.survivors+' still standing.') }}</p>
        <small>{{ t('首领 '+stage(b.stage)+' 剩余体力 '+pct(b.hpLeft),stage(b.stage)+' boss HP left · '+pct(b.hpLeft)) }}
          <template v-if="b.firstKo"> · {{ t('首次减员 '+num(b.firstKo)+' 秒','First KO at '+num(b.firstKo)+' s') }}</template>
        </small>
      </article>
    </div>
    <h4>{{ t('结束时的首领阶段','Boss stage at the end') }}</h4>
    <div v-for="b in rows" :key="b.stage" class="stop">
      <b>{{ title(b) }}</b><div class="meter"><i :style="{width:100*b.ended/n+'%'}"></i></div>
      <b>{{ pct(b.ended/n) }}</b>
      <small>{{ t(num(b.ended)+' 场中 '+num(b.ko)+' 场全员倒下，首领平均剩余体力 '+pct(b.hp/b.ended),
        num(b.ko)+' team KOs in '+num(b.ended)+' runs · Mean boss HP left '+pct(b.hp/b.ended)) }}</small>
    </div>
  </div>
</template>

<style scoped>
.summary,.examples {display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.summary {padding:15px;background:var(--tint);border-radius:10px}
small {display:block;color:var(--quiet);font-size:13px}
.summary strong {display:block;color:var(--accent);font-size:24px;line-height:1.45}
.reward,.legend,.finish {display:flex;gap:4px 22px;align-items:center;flex-wrap:wrap;margin:10px 0}
h4 {font-size:16px;margin:19px 0 9px}
.reward b,.examples b {color:var(--accent)}
.meter {height:9px;overflow:hidden;border-radius:6px;background:#289b81}
.meter i {display:block;height:100%;background:#d58142}
.legend span::before {content:"";display:inline-block;width:10px;height:10px;border-radius:3px;background:#d58142;margin-right:6px}
.legend span:last-child::before {background:#289b81}
.examples {grid-template-columns:repeat(auto-fit,minmax(min(285px,100%),1fr))}
article {padding:12px;border:1px solid var(--pc-border);border-radius:10px}
article p {margin:4px 0;font-size:14px;line-height:1.5}
.stop {display:grid;grid-template-columns:62px 1fr 66px 1.6fr;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--pc-border)}
.stop .meter {background:var(--tint)}
.stop i {background:var(--accent)}
@container(max-width:650px){
  .summary {grid-template-columns:1fr 1fr}
  .summary>div:first-child {grid-column:1/-1}
  .summary strong {font-size:20px}
  .stop {grid-template-columns:55px 1fr 65px}
  .stop small {grid-column:1/-1}
}
</style>
