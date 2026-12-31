<script setup>
import {computed,defineAsyncComponent,onMounted,onBeforeUnmount,shallowRef} from 'vue';
import {useLocale} from '../utils/i18n';
import {currentPlans,currentWave} from '../utils/undergroundPlay.mjs';
import {runSeedWave} from '../utils/ugSeedClient.mjs';
import {seedDay} from '../utils/ugSeedUi.mjs';
import {guestCounts} from '../utils/ugSeedUiCycle.mjs';

import UndergroundMine from './UndergroundMine.vue';
const Panel=defineAsyncComponent(()=>import('./UndergroundSeedPanel.vue'));
const Prompt=defineAsyncComponent(()=>import('./UndergroundSeedPrompt.vue'));
const props=defineProps(['box','revision','running','active','report','plan','target','asking','ready','boxPath','threads']);
const emit=defineEmits(['change','finish','request']);
const {t}=useLocale();
const seed=shallowRef(props.box.undergroundSeed);
const waveBox=shallowRef(props.box);
const start=shallowRef([]);
const complete=computed(()=>seed.value?.shown.length===4);
function checkDate(){
  if(seed.value&&seed.value.day!==seedDay()){
    seed.value=undefined;
    waveBox.value=props.box;
  }
}
let clock;
onMounted(()=>{
  checkDate();
  if(complete.value&&!props.running&&!props.active)enter();
  clock=window.setInterval(checkDate,30000);
  window.addEventListener('focus',checkDate);
});
onBeforeUnmount(()=>{
  window.clearInterval(clock);
  window.removeEventListener('focus',checkDate);
});
const goal={stones:[3,4],candy:true};
const focus=shallowRef('stones');
const tier=shallowRef(null);
const loanCount=shallowRef(0);
const points=[0,1,15,40,80];
const workerLimit=computed({get:()=>props.threads.limit,set:value=>props.threads.set(value)});
const forecastJob=shallowRef(null);
function runWave(args){
  const job=runSeedWave({...args,borrowTier:tier.value,workerLimit:workerLimit.value});
  if(!args.forecastState)return job;
  forecastJob.value=job;
  return job.finally(()=>{if(forecastJob.value===job)forecastJob.value=null;});
}
const ordinary=computed(()=>{
  const {report,revision,target,plan}=props;
  if(!report?.dynamic||report.revision!==revision||seed.value?.sent!==0||
    !target?.themes.every((theme,i)=>theme===seed.value.shown[i]))return [];
  const trips=currentWave(currentPlans(report,target.themes)[plan],0);
  return trips.some(t=>t.loan||t.protected)?[]:trips;
});
function resume(next){
  emit('finish',false);
  seed.value=next;
  waveBox.value=Object.defineProperty({...props.box},'undergroundSeed',{value:next});
  start.value=[];
  emit('change',true);
}
function enter(shown,reuse=false){
  if(shown){
    emit('finish',false);
    const partial=props.box.undergroundSeed;
    if(!partial||partial.shown.length||props.box.undergroundSeedIssue!=='SCREEN')return;
    seed.value={...partial,shown};
    // Keep the imported file unchanged. The panel and its identity check
    // both see this same copy, with only the user-supplied bays filled in.
    waveBox.value=Object.defineProperty({...props.box},'undergroundSeed',{value:seed.value});
  }
  start.value=reuse?ordinary.value:[];
  emit('change',true);
}
</script>

<template>
  <Prompt v-if="asking" :revision="revision" @resume="resume" :box="box" :box-path="boxPath" :ready="ready" :opening="target?.themes"
    @finish="emit('finish',$event)" @regular="emit('change',false);emit('finish',ready)" @fill="enter" />
  <div class="modes" role="group" :aria-label="t('配队模式','Team mode', '編成モード')">
    <button type="button" data-ug="seed" :aria-pressed="active" :disabled="running" @click="!active&&enter()">
      <UndergroundMine />
      <b><i aria-hidden="true">{{ active?'✓':'' }}</i>{{ t('种子模式','Seed mode', 'シードモード') }}</b>
      <span>{{ t('按种子预测层数与奖励','Predict floors and loot', 'シードから到達階と報酬を予測') }}</span>
    </button>
    <button type="button" data-ug="seed-close" :aria-pressed="!active" @click="emit('change',false)">
      <b><i aria-hidden="true">{{ !active?'✓':'' }}</i>{{ t('普通模式','Regular mode', '通常モード') }}</b>
      <span>{{ t('按模拟结果估算收益','Simulate expected loot', 'シミュレーションで報酬を見積もる') }}</span>
    </button>
  </div>
  <template v-if="active&&complete">
    <div class="seed-focus">
      <label>{{ t('奖励偏好','Priority', '報酬の優先度') }}
        <select v-model="focus">
          <option value="stones">{{ t('进阶石优先','Gems first', 'ジュエル優先') }}</option>
          <option value="balanced">{{ t('兼顾两项','Balanced', 'バランス重視') }}</option>
          <option value="candy">{{ t('糖果优先','Candy first', 'アメ優先') }}</option>
        </select>
      </label>
      <label>{{ t('借位','Guests', 'レンタル') }}
        <select v-model="tier" data-ug="seed-tier">
          <option :value="null">{{ t('全自有','Owned only', '自分のポケモンのみ') }}</option>
          <option v-for="(bonus,i) in [0,3,6,10,15]" :key="i" :value="i">
            {{ t('自由借位','Allow guests', 'レンタル可') }} +{{ bonus }}%
          </option>
        </select>
      </label>
      <label v-if="tier!=null" class="guest-count">
        {{ t('每队备选借员','Alternates per guest', '各チームのレンタル候補数') }}
        <select v-model.number="loanCount" data-ug="seed-loan-count">
          <option :value="0">{{ t('0 · 关闭','0 · Off', '0 · オフ') }}</option>
          <option v-for="n in guestCounts" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
      <label>{{ t('全天预估线程','Forecast workers','1日の予測スレッド数') }}
        <select v-model="workerLimit" data-ug="seed-workers" :disabled="!!forecastJob">
          <option value="auto">{{ threads.automatic }}</option>
          <option v-for="n in threads.choices" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
      <small v-if="tier!=null">{{ t('按 30 位假设好友筛选。请核对借员练度和亲密度。','Uses 30 hypothetical friends. Check guest stats and friendship before sending.', 'フレンド30人を想定しています。借りるポケモンの育成状況と友情を確認してください。') }}</small>
    </div>
    <Panel :box="waveBox" :revision="revision" :seed="seed" :initial-trips="start"
      :goal="goal" :focus="focus" :night="false" :friendship="points[tier]"
      :loan-count="tier==null?0:loanCount" :run-wave="runWave" />
  </template>
  <button v-else-if="active" type="button" class="generate" data-ug="seed-request" @click="emit('request')">
    {{ t('生成推荐','Generate recommendations', 'おすすめを作成') }}
  </button>
  <button v-else-if="ordinary.length" type="button" class="reuse" :disabled="running" @click="enter(undefined,true)">
    {{ t('沿用普通首波人选进入种子模式','Use these first-wave teams in seed mode', '通常モードの第1陣でシードモードを開始') }} →
  </button>
</template>

<style scoped>
.seed-focus{display:flex;align-items:center;gap:8px 20px;flex-wrap:wrap}
.seed-focus label{display:flex;align-items:center;gap:10px;font-weight:650;flex-wrap:wrap}
.seed-focus small{color:var(--vp-c-text-2);font-size:13px}
.seed-focus select{appearance:auto;border:1px solid var(--ug-border);border-radius:8px;color:var(--ug-tone);background:var(--ug-wash);padding:8px 12px;min-height:42px}
.modes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:18px}
.modes button{position:relative;isolation:isolate;overflow:hidden;text-align:left;padding:14px 18px;line-height:1.45;
  background:var(--pc-surface);border:1px solid var(--ug-border);border-radius:12px;color:var(--ug-tone);cursor:pointer}
.modes button[aria-pressed=true]{background:linear-gradient(110deg,#123c68,#126b89);color:white;border-color:#145475}
.modes button:hover{border-color:var(--ug-tone)}
.modes svg{position:absolute;right:0;bottom:0;width:58%;height:100%;z-index:-1;mask-image:linear-gradient(90deg,transparent,black 60%)}
.modes [aria-pressed=false] svg{opacity:.22}
.modes b{font-size:19px;font-weight:750;display:flex;align-items:center;gap:9px}
.modes i{width:18px;height:18px;display:grid;place-items:center;border:1.5px solid currentColor;border-radius:50%;font:900 13px/1 system-ui}
.modes [aria-pressed=true] i{color:#143458;background:#ffdc87;border-color:#ffdc87}
.modes span{display:block;margin:3px 0 0 27px;font-size:13px}
.modes button:disabled{opacity:.6;cursor:wait}
.modes button:focus-visible,.generate:focus-visible,.reuse:focus-visible{outline:3px solid var(--ug-tone);outline-offset:3px}
.generate,.reuse{display:block;min-height:44px;border-radius:9px;font-weight:650;padding:9px 16px;cursor:pointer}
.generate{background:#125883;color:white;width:100%}
.reuse{background:var(--ug-wash);color:var(--ug-tone);margin-bottom:12px}
@container underground (max-width:830px){.modes svg{opacity:.23}.modes span{margin-left:0}}
@container underground (max-width:540px){
  .modes,.seed-focus{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .modes button{padding:11px 9px;align-content:start}.modes b{font-size:16px;gap:5px}.modes i{width:15px;height:15px;font-size:11px}
  .modes span{font-size:12px}.modes svg{display:none}
  .seed-focus label{display:grid;gap:4px;font-size:13px}.seed-focus select{width:100%;min-width:0;padding:7px 4px}
  .seed-focus label:last-of-type:nth-child(3){grid-column:1/-1;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .seed-focus small{grid-column:1/-1}
}
</style>
