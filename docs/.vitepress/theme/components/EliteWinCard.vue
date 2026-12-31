<script setup>
import { computed, shallowRef } from 'vue';
import { useLocale } from '../utils/i18n';
import { winBand } from '../utils/eliteWinBands.mjs';
import { trainingChanges } from '../utils/eliteTraining.mjs';
import { moveName } from './BoxMoveSettings.vue';
import EliteLineup from './EliteLineup.vue';
import loanOptions from '../../data/elite-loan-options.json';

const props=defineProps({card:Object,number:Number});
const locale=useLocale();
const {t,tf,pokeName}=locale;
const owned=shallowRef(false);
const available=computed(()=>props.card.variants.filter(v=>owned.value||!v.needsOwn));
const variant=shallowRef(available.value[0]);
const tier=shallowRef(variant.value?.initial);
const active=shallowRef(tier.value?.options[0]);
const changes=shallowRef();
const bands=computed(()=>variant.value?.bands??[]);
const current=computed(()=>bands.value.find(b=>b.index===winBand(tier.value)));
// A different loan card is an independent measurement, never a step on the upgrade chain.
const loanChoices=computed(()=>{
  const row=loanOptions.choices[props.card.key];
  if(!row || variant.value?.version!==loanOptions.version || variant.value.slot!==row.slot ||
    variant.value.needsOwn || variant.value.extra.length!==row.extra.length ||
    !variant.value.extra.every((m,i)=>m.shiny && m.id===row.extra[i]) ||
    current.value.anchor.build.id!==row.base || props.card.night!==row.night ||
    !row.team.every((m,i)=>m.id===props.card.ids[i]))return;
  const {id,wins,n,turns,cost,lead,night,slot}=row;
  const team=row.team.map((m,i)=>({...m,level:100,shiny:true,...(i===slot?{eliteGuest:true,source:'loan'}:{})}));
  const build={id,wins,n,turns,cost,lead,night,measured:loanOptions.version,training:true,request:{team}};
  const alternative={tier:{wins,n,options:[build],label:Number((wins*100/n).toFixed(2))+'%'},build};
  return [current.value.anchor,alternative];
});
const ranges=['<20%','20–<50%','50–<80%','≥80%'];
const required=computed(()=>variant.value?variant.value.extra.filter(m=>!variant.value.needsOwn||
  m.id!==props.card.condition.id||m.shiny!==props.card.condition.shiny):[]);
function selectVariant(next){
  if(next===variant.value)return;
  variant.value=next;
  tier.value=next?.initial;
  active.value=tier.value?.options[0];
  changes.value=undefined;
}
function setOwned(checked){
  owned.value=checked;
  if(!available.value.includes(variant.value))selectVariant(available.value[0]);
}
function source(v){
  const title=v.guest?t('借入 ','Loan · ', '借用・')+pokeName(v.guest):t('全自有','All owned', 'すべて自前');
  const same=available.value.filter(o=>o.guest===v.guest);
  if(same.length===1)return title;
  const orders=same.filter(o=>o.version===v.version);
  const version=same.length>orders.length?' · '+v.version:'';
  const order=orders.length>1?' · '+tf('队序 {n}','Order {n}',{n:orders.indexOf(v)+1}, '編成順 {n}'):'';
  return title+version+order;
}
function selectBand(band){
  if(band!==current.value)pick(band.anchor.tier,band.anchor.build);
}
function pick(tab,build){
  if(active.value===build)return;
  // A path fixes the slots, including two copies of the same form.
  changes.value=build.request.team.map((m,i)=>trainingChanges(
    [active.value.request.team[i]],[m],locale,k=>moveName(k,t,locale.typeName)
  ).fields[0]);
  active.value=build;
  tier.value=tab;
}
function preference(row){
  const others=tier.value.options.filter(b=>b!==row);
  const benefits=[t('省图鉴','Less Dex', '図鑑を節約'),t('省至尊石','Fewer Supreme gems', '至高のジュエルを節約'),t('少开味','Fewer unlocks', '味の解放が少ない'),
    t('少喂食','Less feeding', '餌やりが少ない'),t('少进阶','Fewer gems', 'ランク強化少なめ'),t('省经验','Less XP', '経験値を節約')];
  const benefit=row.cost&&benefits.find((_,i)=>others.every(b=>b.cost&&row.cost[i]<b.cost[i]));
  const bonus=row.request.team.find(m=>m.eliteGuest)?.shinyBonus;
  const different=others.some(b=>b.request.team.find(m=>m.eliteGuest)?.shinyBonus!==bonus);
  return [benefit,different&&bonus!=null&&t('借卡','Loan', 'フレンド枠')+' +'+bonus+'%'].filter(Boolean).join(' · ');
}
const options=computed(()=>{
  const labels=tier.value.options.map(preference);
  return labels.map((label,i)=>label&&labels.indexOf(label)===labels.lastIndexOf(label)
    ?label:tf('配法 {n}','Build {n}',{n:i+1}, '育成例 {n}'));
});
</script>

<template>
  <article class="ec-card" :data-group="card.group">
    <header>
      <strong class="ec-heading">{{ t('队伍','Team', 'チーム') }} {{ String(number).padStart(2,'0') }}</strong>
      <span v-if="available.length===1" class="ec-source">{{ source(variant) }}</span>
      <span v-if="!card.variants.length" class="ec-record">{{ t('暂无合格实测','No qualifying results', '条件を満たす実測なし') }}</span>
      <span v-if="active" class="ec-record" aria-live="polite">{{ active.wins }}/{{ active.n }} {{ t('胜','wins', '勝') }}</span>
    </header>
    <div v-if="required.length||card.condition||available.length>1" class="ec-choices">
      <span v-if="required.length" class="ec-required">
        {{ t('另需自备','Also own', '別途自前で必要') }} {{ required.map(m=>pokeName(m.id)+(m.shiny?' ✦':'')).join(t('、',', ', '、')) }}
      </span>
      <label v-if="card.condition" class="ec-owned">
        <input type="checkbox" :checked="owned" @change="setOwned($event.target.checked)" />
        {{ card.condition.shiny
          ?tf('已有异色{name}','I own Shiny {name}',{name:pokeName(card.condition.id)}, '色違いの{name}を所持')
          :tf('已有普通色{name}','I own regular {name}',{name:pokeName(card.condition.id)}, '通常色の{name}を所持') }}
      </label>
      <div v-if="available.length>1" class="ec-paths" role="group" :aria-label="t('借员选择','Loan choice', '借りるポケモン')">
        <button v-for="v in available" :key="v.key" type="button" :aria-pressed="v===variant"
          @click="selectVariant(v)">{{ source(v) }}</button>
      </div>
    </div>
    <template v-if="active">
      <div class="ec-rates">
        <span class="ec-label">{{ t('击败率','Win rate', '撃破率') }}</span>
        <div v-if="bands.length>1" class="ec-bands" role="group" :aria-label="t('击败率区间','Win rate range', '撃破率の範囲')">
          <button v-for="band in bands" :key="band.index" type="button" :aria-pressed="band===current"
            @click="selectBand(band)">{{ ranges[band.index] }}</button>
        </div>
        <div class="ec-points" role="group" :aria-label="t('实测击败率','Tested win rates', '実測撃破率')" aria-live="polite">
          <strong v-if="current.points.length===1" class="ec-single">{{ tier.label }}</strong>
          <template v-else>
            <button v-for="point in current.points" :key="point.tier.label" type="button" class="ec-rate"
              :aria-pressed="point.tier===tier" @click="pick(point.tier,point.build)">{{ point.tier.label }}</button>
          </template>
        </div>
      </div>
      <div v-if="loanChoices" class="ec-ties ec-loan" role="group"
        :aria-label="t('好友卡图鉴','Loan card Dex','フレンドの図鑑ボーナス')">
        <span class="ec-label">{{ t('好友卡图鉴','Loan card Dex','フレンドの図鑑ボーナス') }}</span>
        <button v-for="point in loanChoices" :key="point.build.id" type="button"
          :aria-pressed="active.id===point.build.id" @click="pick(point.tier,point.build)">
          +{{ point.build.request.team[variant.slot].shinyBonus }}%
        </button>
      </div>
      <div v-if="tier.options.length>1" class="ec-ties" role="group" :aria-label="t('同胜率练度','Training at this win rate', '同じ勝率の育成例')">
        <button v-for="(row,i) in tier.options" type="button" :key="row.id" :aria-pressed="active===row"
          @click="pick(tier,row)">{{ options[i] }}</button>
      </div>
      <EliteLineup compact :team="active.request.team" :changes="changes" />
    </template>
    <p v-else class="ec-roster">
      {{ t('全异色','All Shiny', '全員色違い') }} · {{ card.ids.map(id=>pokeName(id)).join(t('、',', ', '、')) }}
    </p>
  </article>
</template>

<style scoped>
.ec-card{padding:14px;margin-bottom:14px;border:1px solid var(--line);border-radius:14px;background:var(--vp-c-bg);color:var(--ink)}
header,.ec-ties{display:flex;flex-wrap:wrap;align-items:center}
header{gap:4px 10px}
.ec-heading{font-size:16px;line-height:1.4}
.ec-source{font-size:12px;font-weight:650;color:var(--blue)}
.ec-card .ec-roster{font-size:13px;color:var(--muted);margin:6px 0 0;overflow-wrap:anywhere}
.ec-record{margin-left:auto;color:var(--muted);font-size:13px;white-space:nowrap}
.ec-choices,.ec-paths,.ec-owned{display:flex;align-items:center;flex-wrap:wrap;font-size:12px;gap:5px}
.ec-choices{margin:7px 0;gap:5px 14px}
.ec-required{color:var(--muted);overflow-wrap:anywhere}
.ec-owned{cursor:pointer;min-height:26px}
.ec-owned input{appearance:auto;accent-color:var(--blue);width:15px;height:15px;cursor:pointer}
.ec-paths button{border-radius:7px;border:1px solid var(--line);padding:5px 9px;line-height:1.4;cursor:pointer}
.ec-paths button[aria-pressed=true]{color:var(--blue);background:color-mix(in srgb,var(--blue) 8%,var(--vp-c-bg));border-color:var(--blue);font-weight:650}
.ec-paths button:hover{border-color:var(--blue)}
.ec-rates,.ec-ties{gap:6px;margin:9px 0}
.ec-rates{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;column-gap:10px}
.ec-label{font-size:12px;color:var(--muted)}
.ec-bands,.ec-points{display:flex;align-items:center;justify-self:start;gap:5px;grid-column:2}
.ec-bands{padding:3px;gap:2px;border-radius:9px;background:var(--vp-c-bg-soft)}
.ec-bands button,.ec-rate,.ec-ties button{
  font:inherit;font-size:13px;font-weight:650;cursor:pointer;line-height:1.3;
  padding:6px 10px;border:1px solid var(--line);border-radius:8px;color:var(--ink);background:var(--vp-c-bg)
}
.ec-bands button{border-color:transparent;background:transparent;border-radius:6px;
  font-size:12px;padding:5px 10px;color:var(--muted);white-space:nowrap}
.ec-bands button[aria-pressed=true]{color:var(--blue);background:var(--vp-c-bg);box-shadow:0 1px 4px #0002}
.ec-bands button:hover,.ec-rate:hover,.ec-ties button:hover{border-color:var(--blue)}
.ec-rate[aria-pressed=true]{background:var(--blue);color:var(--vp-c-bg);border-color:var(--blue)}
.ec-single{color:var(--blue);font-size:15px;line-height:1.9}
.ec-ties button{font-size:12px;font-weight:500}
.ec-ties button[aria-pressed=true]{color:var(--blue);border-color:var(--blue);background:color-mix(in srgb,var(--blue) 8%,var(--vp-c-bg))}
.ec-card :focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.ec-card :deep(.el-member:has(.el-changed)){border-color:var(--blue)}
.ec-card :deep(.el-compact .el-changed){
  outline:0;background:var(--blue);color:var(--vp-c-bg);font-weight:700;border-radius:4px;padding-inline:3px
}
.ec-card :deep(.el-compact .el-flavor.el-changed span:first-of-type){color:inherit}
@container(max-width:600px){
  .ec-card{padding:10px;margin-bottom:10px}
  header{gap:3px 7px}
  .ec-heading{font-size:14px}
  .ec-source,.ec-record{font-size:12px}
  .ec-rate,.ec-bands button,.ec-ties button{font-size:12px;min-height:32px;padding:5px 7px}
  .ec-rates,.ec-ties{gap:4px;margin:8px 0}
  .ec-ties button{flex:auto}
  .ec-paths{width:100%;gap:4px}
  .ec-paths button{flex:auto;min-height:32px;padding-inline:6px}
  .ec-owned{min-height:32px}
}
@container(max-width:440px){
  .ec-rates:has(.ec-bands){grid-template-columns:minmax(0,1fr)}
  .ec-rates:has(.ec-bands) .ec-label{display:none}
  .ec-bands,.ec-bands + .ec-points{grid-column:1;justify-self:stretch}
  .ec-bands button{padding-inline:2px;flex:auto}
  .ec-points{gap:4px}
  .ec-rate{padding-inline:3px;flex:1}
  .ec-single{padding-inline:4px}
}
</style>
