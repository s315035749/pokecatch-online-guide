<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { publicClient } from '../utils/undergroundPublicClient.mjs';
import { observedPlan } from '../utils/undergroundPublicResponse.mjs';
import data from '../../data/underground-public.json';
import ranges from '../../data/underground-floor-ranges.json';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { caves, restore, storageKey, tripRequest, visibleAt, routes, publicDay, tripOf, selection, goalFromMask, maskFor } from '../utils/undergroundPublic.mjs';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import { tripLimit } from '../utils/boxTeam/request.mjs';
import { tasteText } from '../utils/teamSimulation.mjs';
import UndergroundResourceIcon from './UndergroundResourceIcon.vue';
import UndergroundTraining from './UndergroundTraining.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import UndergroundTripStats from './UndergroundTripStats.vue';
import UndergroundPublicDay from './UndergroundPublicDay.vue';
import UndergroundPublicSource from './UndergroundPublicSource.vue';
import { publicProfile } from '../utils/undergroundPublicProfile.mjs';
import { publicDistribution } from '../utils/undergroundPublicDepth.mjs';
import UndergroundTypes from './UndergroundTypes.vue';
import UndergroundPublicGoals from './UndergroundPublicGoals.vue';
import UndergroundPublicYield from './UndergroundPublicYield.vue';
import UndergroundPublicDepth from './UndergroundPublicDepth.vue';
import UndergroundRouteRange from './UndergroundRouteRange.vue';
import UndergroundMine from './UndergroundMine.vue';
import UndergroundCaveSelect from './UndergroundCaveSelect.vue';
import UndergroundBranchBar from './UndergroundBranchBar.vue';
import { screenKey, themeKeys } from '../utils/undergroundBranches.mjs';
import { branchView, initialBranch, dispatchKey } from '../utils/undergroundBranchView.mjs';
import { durationPlan, routeEstimate, routeKey, validDurationLog } from '../utils/undergroundPublicVisit.mjs';

const props=defineProps(['active']);
const source=publicProfile(data);
const { t, tf, pokeName } = useLocale();
const { trUgTheme } = useDomainI18n();
const cave = key => trUgTheme(caveNames[key]);
const stat = k => ({atk:t('物攻','Atk', 'こうげき'),spa:t('特攻','SpA', 'とくこう'),spd:t('特防','SpD', 'とくぼう'),def:t('物防','Def', 'ぼうぎょ'),spe:t('速度','Spe', 'すばやさ')})[k];
const number = (n,d=0) => n.toLocaleString(t('zh-CN', 'en-US', 'ja-JP'),{maximumFractionDigits:d});
const minutes = n => {
  const m = Math.ceil(n);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return tf('{m} 分钟', '{m} min', { m }, '{m}分');
  return tf('{h} 小时 {m} 分', '{h}h {m}m', { h, m: String(r).padStart(2, '0') }, '{h}時間{m}分');
};
const priority = i => [t('兼顾两项','Balanced', 'バランス重視'),t('侧重进阶石','Favor gems', 'ジュエル優先'),t('侧重糖果','Favor candy', 'アメ優先')][i];
const armName = key => key==='A'?t('自由借位','Loans allowed', 'レンタル可'):t('全自有','Own only', '自分のポケモンのみ');

const tiers = () => t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme'], ['ふつう','ややめずらしい','めずらしい','伝説','至高']);

const goal = ref(goalFromMask(31)), side = ref(0), arm = ref('A'), tab = ref(0);
// Bay order belongs to the player. Only the lookup key is sorted.
const bays = ref(Array(4).fill(''));
const classic = caves.length===6 && Object.keys(caveTypes).length===6;
const variableBays = !classic && caves.length===themeKeys.length && routes(data,31,'A','0').length>0;
const capacity = computed(()=>bays.value.length);
const limit = computed(()=>tripLimit(capacity.value));
const filled = computed(()=>bays.value.filter(Boolean).length);
const ready = computed(()=>filled.value===capacity.value);
function resizeBays(n){
  bays.value=Array.from({length:n},(_,i)=>bays.value[i]??'');
  rememberBays();
}
const openingKey = rows => classic
  ? rows.filter(Boolean).map(key=>caves.indexOf(key)).sort().join('')
  : screenKey(rows.filter(Boolean));
const screen = computed(()=>openingKey(bays.value));
const draftKey = storageKey + ':bays';
const easy = ref(false);
const planLabel = useEasy=>useEasy?t('省操作优先','Fewer visits', '手間を減らす'):t('总收益优先','Yield first', '総報酬優先');
const dispatch = (row,useEasy)=>useEasy && row?.easy?.branches ? row.easy : row;
function validBays(rows) {
  return Array.isArray(rows) && (variableBays?rows.length>=1&&rows.length<=4:rows.length===4) &&
    rows.every((k,i)=>k==='' || (Object.hasOwn(caveTypes,k) && rows.indexOf(k)===i));
}
const progress = ref(null), issue = ref(''), unsaved = ref(false), confirmReset = ref(false);
const waveHead = ref(null), picker = ref(null), overview = ref(null), routeTop = ref(null);
const mask = computed(()=>maskFor(goal.value));
const openings = classic ? [...new Set(Object.values(data.days).map(row=>row.screen))] : [];
const client=publicClient(data.revision);
const reply=shallowRef(null),restoring=shallowRef(null);
const failed=ref(false),attempt=ref(0);
const mixed = computed(()=>goal.value.candy && goal.value.stones.length>0);
const request=computed(()=>!classic && mask.value && ready.value && !issue.value ?
  {screen:screen.value,mask:mask.value,arm:arm.value,side:mixed.value?side.value:0}:null);
const results=computed(()=>reply.value?.input===request.value?reply.value.choices:null);
const loading=computed(()=>request.value && !results.value && !failed.value);
watch([request,attempt,()=>props.active],([input])=>{
  // Switching tabs hides this component without unmounting it.
  if(props.active===false){client.stop();return;}
  if(results.value)return;
  reply.value=null;
  failed.value=false;
  if(!input){client.stop();return;}
  client.request(input,choices=>{
    if(request.value!==input)return;
    reply.value={input,choices};
    if(restoring.value)resumeRecord(restoring.value);
  },()=>{if(request.value===input)failed.value=true;});
});
const schedules = computed(()=>({mask:mask.value,screen:screen.value,cache:new Map()}));
const chosen = (a,s,focus=0)=>{
  if(!mask.value || (!classic && (!ready.value || caves.length!==themeKeys.length)))return;
  if(!classic)return results.value?.[a+focus];
  const {cache}=schedules.value;
  const id=[a,s,focus].join('/');
  if(!cache.has(id)){
    const result=publicDay(data,mask.value,a,s,focus,0);
    cache.set(id,classic || result?.branches?result:undefined);
  }
  return cache.get(id);
};
const screens = computed(()=>ready.value ? [screen.value] : openings);
const options = computed(()=>mixed.value ? [0,1,2].map(i=>{
  const day=dispatch(chosen(arm.value,screen.value,i),easy.value);
  const available=classic ? screens.value.some(s=>routes(data,mask.value,arm.value,s)[i]!=null)
    : !results.value || !!day;
  return {side:i,available,day};
}) : []);
const applied = computed(()=>options.value[side.value]?.available ? side.value : 0);
const primary = computed(()=>chosen(arm.value,screen.value,applied.value));
const day = computed(()=>observedPlan(dispatch(primary.value,easy.value),progress.value?.refreshes));
const plans = computed(()=>primary.value?.easy?.branches ? [primary.value,primary.value.easy] : []);
const useEasy = computed(()=>easy.value && plans.value.length>0);
const plan = computed(()=>classic?{...day.value,trips:day.value.trips.map(k=>tripOf(data,k))}:day.value);
const readTrip = (key,ordinal) => typeof key==='object'?key:tripOf(data,key,ordinal);
const branch = computed(()=>day.value?.branches &&
  branchView(day.value.branches,bays.value,day.value.count??10,progress.value??initialBranch(),readTrip));
const route = computed(()=>branch.value && !branch.value.invalid ? routeEstimate(data,day.value,branch.value) : null);
// The opening bays identify the forecast. Draws and stamps affect only the
// dispatch view and its time checks, including when restoring a saved wave.
const openingQuery=computed(()=>!primary.value?.branches||restoring.value||issue.value?null:
  {variant:useEasy.value?'easy':'income',bays:[...bays.value],refreshes:[],done:false});
const forecast=shallowRef(null);
watch([primary,openingQuery,()=>props.active],([row,query,active],[previous,lastQuery],onCleanup)=>{
  if(row!==previous || query!==lastQuery)forecast.value=null;
  if(!query || active===false || forecast.value?.opening)return;
  let current=true;
  onCleanup(()=>{current=false;});
  const compare=!progress.value?.visits?.length && plans.value.length===2;
  client.range(row,{...query,compare},answer=>{
    if(current)forecast.value=answer;
  });
});
const waves = computed(()=>branch.value ? branch.value.waves.map(row=>row.trips)
  : day.value.waves.map((_,i)=>plan.value.trips.slice(2*i,2*i+2)));
const activeTeams = computed(()=>(branch.value?.trips??waves.value[tab.value]).map((trip,j)=>{
  const request=tripRequest(data.members,trip);
  const cards=request.team.map((member,i)=>{
    const taste=tasteText(member,stat);
    const subText=[
      member.shiny && t('异色图鉴','Shiny Dex', '色違い図鑑')+' +'+member.shinyBonus+'%',
      taste && t('口味','Taste', '味の補正')+' '+taste
    ].filter(Boolean).join('\n');
    return {id:member.id,shiny:member.shiny,name:pokeName(member.id),subText,
      badgeText:i===trip.guest?t('借入','Guest', 'レンタル'):''};
  });
  const key=branch.value?trip.sourceKey:day.value.trips[tab.value*2+j];
  return {trip,request,cards,distribution:publicDistribution(data,ranges,key,trip)};
}));
const current = computed(()=>progress.value?.wave??0);
const sent = computed(()=>progress.value?.sent!=null || !!progress.value?.visits?.[current.value]);
const firstWave=row=>tf('首派 {n} 队 · 随刷新调整','Send {n} first · Adaptive',{n:row.branches.nodes[''].trips.length}, '初回は{n}チーム · 洞窟更新に応じて調整');
const showingCurrent = computed(()=>current.value===tab.value);

// Never generate all decision tables just to render the opening picker.
const profiles = computed(()=>mask.value?['A','C'].map(key=>{
  const focus=ready.value && chosen(key,screen.value,side.value) ? side.value : 0;
  const rows=screens.value.map(s=>dispatch(chosen(key,s,side.value) ?? chosen(key,s),useEasy.value));
  if(!rows.length || rows.some(row=>!row))return {key,unavailable:ready.value && !!results.value};
  const mean=fn=>rows.reduce((s,row)=>s+fn(row),0)/rows.length;
  return {key,id:ready.value?rows[0].id:null,focus,waveCount:rows[0].waves.length,shape:rows[0].shape,adaptive:rows[0].shapes&&firstWave(rows[0]),
    paid:{shards:mean(r=>r.paid.shards),geodes:tiers().map((_,i)=>mean(r=>r.paid.geodes[i])),
      candy:goal.value.candy?mean(r=>r.paid.candy):0},
    risk:rows.some(r=>r.late>0),minutes:mean(r=>r.waves.reduce((s,n)=>s+n,0))};
}):[]);

function changeGoal(next) {
  if (progress.value) return;
  goal.value=next;
  if (!mixed.value) side.value=0;
}
function changeArm(next) {
  if (progress.value) return;
  arm.value=next;
}
function pick(i,key) {
  if (progress.value) return;
  bays.value[i]=key;
  rememberBays();
}
function rememberBays() {
  try {
    if (progress.value || (!screen.value && capacity.value===4)) sessionStorage.removeItem(draftKey);
    else sessionStorage.setItem(draftKey,bays.value.join('/'));
  } catch (e) {
    if (!(e instanceof DOMException)) throw e;
    unsaved.value=true;
  }
}
function viewWave(i) {
  tab.value=i;
  focus(waveHead);
}
function openOverview() {
  if (!overview.value) return;
  overview.value.open = true;
  const summary = overview.value.querySelector('summary');
  summary?.focus({preventScroll:true});
  summary?.scrollIntoView({block:'start'});
}

async function focus(target) {
  await nextTick();
  target.value?.focus({preventScroll:true});
  if (target.value?.getBoundingClientRect().top<110 || target.value?.getBoundingClientRect().top>window.innerHeight/2)
    target.value.scrollIntoView({block:'start'});
}
function anotherTab(event){
  if(event.key===storageKey && (progress.value||event.newValue))issue.value='other';
}
function save(value) {
  progress.value=value;
  try {
    if (value) localStorage.setItem(storageKey,JSON.stringify({...value,bays:bays.value}));
    else localStorage.removeItem(storageKey);
    unsaved.value=false;
    rememberBays();
  } catch (e) {
    if (!(e instanceof DOMException)) throw e;
    unsaved.value=true;
  }
}

function clearRecord() {
  restoring.value=null;
  save(null);
  issue.value=''; confirmReset.value=false;
  tab.value=0;
  focus(picker);
}
function reset() {
  bays.value.fill(''); easy.value=false; arm.value='A'; goal.value=goalFromMask(31); side.value=0;
  clearRecord();
}
function confirmStart() {
  if (!day.value || progress.value || issue.value || restoring.value) return;
  client.pin();
  save({day:durationPlan,revision:data.revision,id:primary.value.id,easy:useEasy.value,wave:0,sent:null,mismatch:false,
    ...(!classic ? initialBranch() : {})});
  focus(routeTop);
}
function recordStart(){
  if(issue.value||sent.value||!route.value?.within||!branch.value.trips.length||branch.value.done)return;
  const visits=[...(progress.value.visits??[])];
  visits[branch.value.wave]={start:route.value.elapsed[branch.value.wave],keys:dispatchKey(branch.value.waves.at(-1))};
  const next={...progress.value,visits,bays:bays.value,lock:routeKey(progress.value,bays.value)};
  if(!validDurationLog(next,branch.value,route.value)){issue.value='mismatch';return;}
  save(next);
}
function updateBranch(state) {
  if(issue.value)return;
  const wave=state.refreshes.length+Number(state.done);
  if(wave>current.value && !route.value?.within)return;
  const visits=[...(progress.value.visits??[])];
  if(sent.value){
    if(wave!==current.value+1)return;
    visits[current.value]={...visits[current.value],end:route.value.total};
  }
  save({...progress.value,...state,visits,wave});
}
function setWave(wave) {
  if (issue.value) return;
  save({...progress.value,wave,sent:null,mismatch:false});
  viewWave(Math.min(wave,day.value.waves.length-1));
}
function resumeRecord({saved,record}){
  client.pin();
  if(!day.value || day.value.id!==saved.id || (easy.value && !useEasy.value))issue.value='mismatch';
  else if(classic){
    progress.value=saved;
    tab.value=Math.min(saved.wave,day.value.waves.length-1);
  }else{
    progress.value={...saved,visits:record.visits??[],lock:record.lock};
    if(!validDurationLog(record,branch.value,route.value))issue.value='mismatch';
  }
  restoring.value=null;
}
onMounted(()=>{
  try {
    const record=JSON.parse(localStorage.getItem(storageKey));
    const saved=restore(data,record,durationPlan);
    if (typeof saved==='string') issue.value=saved==='expired'?'legacy':saved;
    else if (saved) {
      const restored=selection(data,saved.id);
      goal.value=restored.goal;
      arm.value=restored.arm;
      const matches=validBays(record.bays) && openingKey(record.bays)===restored.screen;
      side.value=restored.side;
      easy.value=record.easy===true;
      if(restored.minute!==0 || saved.tailMinute!=null || saved.mismatch || (!classic&&!matches))issue.value='mismatch';
      else{
        restoring.value={saved,record};
        bays.value=matches ? record.bays : Array.from(restored.screen,i=>caves[i]);
        if(classic)resumeRecord(restoring.value);
      }
    } else {
      const draft=sessionStorage.getItem(draftKey)?.split('/');
      if (validBays(draft)) bays.value=draft;
    }
  } catch (e) {
    if (e instanceof SyntaxError) issue.value='mismatch';
    else if (e instanceof DOMException) unsaved.value=true;
    else throw e;
  }
  window.addEventListener('storage',anotherTab);
});
onUnmounted(()=>{
  client.stop();
  window.removeEventListener('storage',anotherTab);
});
</script>

<template>
  <section class="ud-routing" :aria-label="t('地下通道日常派队', 'Underground daily dispatch', '地下通路の1日分の派遣')">
    <UndergroundPublicSource v-if="source.battle==='0.6.35'" :source="source" />
    <p v-if="unsaved" role="alert">{{ t('本机无法保存进度，请自行记下波次。','Progress cannot be saved here. Note your wave before leaving.', 'この端末に進捗を保存できません。何陣目まで進んだかメモしてください。') }}</p>
    <div v-if="issue==='other'" class="notice" role="alert">
      {{ t('其他标签页已更改派遣记录，请刷新后继续。','Dispatches changed in another tab. Reload to continue.', '別のタブで派遣記録が更新されました。ページを再読み込みしてください。') }}
    </div>
    <div v-else-if="issue" class="notice" role="alert">
      <strong v-if="issue==='legacy'">{{ t('派队规则已更新，旧方案已暂停，原记录仍保留。','Dispatch rules have changed. The previous plan is paused and your record is saved.', '派遣ルールが変わったため、以前のプランを一時停止しました。記録は残っています。') }}</strong>
      <strong v-else>{{ t('保存的进度与当前排班不符，已暂停。','Saved progress does not match this schedule. Dispatch paused.', '保存した進捗が今のプランと一致しないため、一時停止しました。') }}</strong>
      <p>{{ t('先检查在途队伍。所有坑位空闲、当天次数未用时才能重新选洞。','Check active teams first. Restart only with all bays idle and no trips used today.', 'まず派遣中のチームを確認してください。全枠が空いていて、今日まだ派遣していない場合のみ洞窟を選び直せます。') }}</p>
      <button class="ud-primary" @click="reset">{{ t('清除记录并重选','Clear saved day', '記録を消して選び直す') }}</button>
    </div>

    <p v-else-if="restoring && !failed" role="status" data-ug="calculating" class="ud-working">{{t('正在恢复派遣记录…','Restoring your dispatches…', '派遣記録を復元中…')}}</p>
    <div v-else-if="!progress && !restoring" class="ud-selector">
      <div class="ud-scene">
        <div>
          <strong>{{ t('毕业阵容','Endgame teams', '育成済みの編成') }} · {{ armName(arm) }}</strong>
          <p>{{ tf('需 {n} 坑全空 · 最多 {m} 趟',capacity===1?'Requires 1 empty bay · Up to {m} trips':'Requires {n} empty bays · Up to {m} trips',{n:capacity,m:limit}, '{n}枠すべて空き · 最大{m}回') }}</p>
          <span>{{ t('最高起层 F150 · Lv.100 R5 · 各区异色图鉴 +20%','Start up to F150 · Lv.100 R5 · +20% regional Shiny bonus', '最高開始階 F150 · Lv.100 R5 · 各地方の色違い図鑑 +20%') }}</span>
        </div>
        <UndergroundMine />
      </div>
      <UndergroundPublicGoals :goal="goal" @change="changeGoal" />
      <div v-if="mixed" class="ud-choices" role="group" :aria-label="t('收益侧重','Reward priority', '報酬の優先度')">
        <div class="ud-focus-title">
          <strong>{{ t('收益侧重','Reward priority', '報酬の優先度') }}</strong>
          <span>{{ armName(arm) }}</span>
        </div>
        <div class="ud-priorities" :class="{compared:day}">
          <button v-for="opt in options" :key="opt.side" type="button" :data-focus="opt.side"
            :disabled="!opt.available" :aria-pressed="opt.side===applied" @click="side=opt.side">
            <span class="ud-focus-name">
              <b>{{ priority(opt.side) }}</b>
              <small v-if="opt.day">{{ minutes(opt.day.waves.reduce((a,b)=>a+b)) }}</small>
            </span>
            <UndergroundPublicYield v-if="opt.day" compact :goal="goal" :loot="opt.day.paid" />
            <small v-else-if="day">{{ t('无单独方案','No separate plan', '専用プランなし') }}</small>
          </button>
        </div>
        <p v-if="side!==applied" role="status">{{ tf('本组合没有单独的「{focus}」方案，当前兼顾两项。','No separate “{focus}” plan here. Using Balanced.',{focus:priority(side)}, 'この組み合わせには「{focus}」専用のプランがないため、両方をバランスよく狙います。') }}</p>
      </div>
      <div class="ud-step">
        <div class="ud-head">
          <h3 ref="picker" tabindex="-1"><i aria-hidden="true">1</i>{{ t('选择首屏洞窟','Pick opening caves', '最初の洞窟を選ぶ') }}</h3>
          <label v-if="variableBays" class="ud-slots">{{t('坑位','Bays', '派遣枠')}}
            <select :value="capacity" data-ug="public-slots" @change="resizeBays(Number($event.target.value))">
              <option v-for="n in 4" :key="n" :value="n">{{n}}</option>
            </select>
          </label>
          <span class="ud-count" aria-live="polite">{{ filled }} / {{capacity}}</span>
        </div>
        <div class="ud-caves" role="group" :aria-label="t('首屏洞窟','Opening caves', '最初の洞窟')">
          <UndergroundCaveSelect v-for="(theme,i) in bays" :key="i" :bay="i" :opening="bays"
            :label="tf('坑 {n}', 'Bay {n}', {n:i+1}, '枠{n}')" :model-value="theme" @update:model-value="pick(i,$event)" />
        </div>
      </div>
      <div class="ud-step ud-end">
        <h3><i aria-hidden="true">2</i>{{ t('选择全天方案','Choose a daily plan', '1日分のプランを選ぶ') }}</h3>
        <p v-if="loading" role="status" data-ug="calculating" class="ud-working">{{t('正在计算全天方案，可继续调整选项…','Calculating your day. You can still change options…', '1日分のプランを計算中… 設定は引き続き変更できます。')}}</p>
        <p v-else-if="mask && !failed" class="ud-rule" aria-live="polite">
          <template v-if="classic">
            {{ day ? t('收益与耗时已按所选四洞更新。','Yield and time reflect your four caves.', '選択した4つの洞窟に合わせて報酬と所要時間を更新しました。') : t('当前为 15 种开局均值，选齐四洞后更新。','Averages across 15 openings. Pick four caves for your estimates.', '現在は15通りの初期配置の平均です。4つの洞窟を選ぶと更新されます。') }}
            {{ !day && side ? t('无单独方案的开局按兼顾两项估算。','Openings without a separate plan use Balanced.', '専用プランがない初期配置は、バランス重視で見積もります。') : '' }}
          </template>
          <template v-else>{{ !ready ? t('选齐洞窟后显示收益和用时。','Fill all bays to see rewards and duration.', 'すべての洞窟を選ぶと報酬と所要時間が表示されます。') :
            t('按 24 小时内可收预估。','Estimated returns within 24 hours.', '24時間以内に回収できる分を見積もります。') }}</template>
        </p>
        <div v-if="mask" class="ud-profiles" role="group" :aria-label="t('派队方案','Dispatch profile', '派遣プラン')">
          <button v-for="p in profiles" :key="p.key" :data-plan="p.id" type="button"
            :aria-pressed="arm===p.key" :class="{ 'ud-selected': arm===p.key }" @click="changeArm(p.key)">
            <span class="ud-plan-title">
              <span class="ud-check" aria-hidden="true">{{ arm===p.key?'✓':'' }}</span>
              <b>{{ armName(p.key) }}<template v-if="day && mixed"> · {{ priority(p.focus) }}</template></b>
              <span v-if="p.paid"><template v-if="p.shape">{{p.shape.join(' + ')}} · </template><template v-else-if="p.adaptive">{{p.adaptive}} · </template>{{ tf('{n} 波','{n} waves',{n:p.waveCount}, '全{n}陣') }} · {{ minutes(p.minutes) }}</span>
              <small v-else-if="p.unavailable">{{ t('暂无匹配方案','No matching plan', '条件に合うプランなし') }}</small>
            </span>
            <UndergroundPublicYield v-if="p.paid" :goal="goal" :loot="p.paid" />
            <span v-if="p.risk" class="ud-risk">{{ t('已扣除超出 24 小时的波次收益。','Rewards outside the 24-hour limit are excluded.', '24時間を超える陣の報酬は除外済みです。') }}</span>
          </button>
        </div>
        <div v-if="plans.length" class="ud-profiles ud-method" role="group" :aria-label="t('派遣节奏','Dispatch schedule', '派遣のペース')">
          <button v-for="(row,i) in plans" :key="i" type="button" :data-schedule="i?'easy':'income'"
            :aria-pressed="useEasy===!!i" :class="{'ud-selected':useEasy===!!i}" @click="easy=!!i">
            <span class="ud-plan-title"><b>{{planLabel(i)}}</b>
              <span v-if="row.shape">{{row.shape.join(' + ')}}</span>
              <span v-else-if="row.shapes">{{firstWave(row)}}</span>
              <span><b>{{minutes(row.waves.reduce((a,b)=>a+b,0))}}</b></span>
            </span>
            <UndergroundPublicYield compact :goal="goal" :loot="row.paid" />
            <UndergroundPublicDepth :pending="!forecast" :depth="forecast?.depths?.[i?'easy':'income']" />
            <span v-if="row.late" class="ud-full">{{ t('全部领取预期','All collections', '全回収時の見込み') }}
              <UndergroundPublicYield compact :goal="goal" :loot="row" />
            </span>
          </button>
        </div>
        <details v-if="mask" class="ud-rule ud-loan-info">
          <summary>{{t('借位加成','Guest bonus', 'レンタルボーナス')}}</summary>
          <p data-loan-rewards>
          <template v-if="!goal.candy && goal.stones.length===1 && goal.stones[0]===4">{{ t('亲密度不增加至尊掉落。借员可以帮助队伍挑战更高层。','Friendship does not boost Supreme drops. Guests can help by clearing more high floors.', '友情で至高のドロップは増えません。レンタルでさらに深い階を狙えます。') }}</template>
          <template v-else-if="goal.candy && goal.stones.every(i=>i===4)">{{ t('借位趟按 80 点亲密度计算，神奇糖果 +15%，晶洞不加成。','At 80 friendship, trips with a guest earn 15% more Rare Candy. Geodes are unaffected.', 'レンタルを含む回は友情80で計算します。ふしぎなアメは+15%、ジオードは増えません。') }}</template>
          <template v-else-if="goal.candy">{{ t('借位趟按 80 点亲密度计算，直接掉落的碎片和神奇糖果 +15%，晶洞不加成。','At 80 friendship, trips with a guest earn 15% more shard drops and Rare Candy. Geodes are unaffected.', 'レンタルを含む回は友情80で計算します。直接手に入るかけらとふしぎなアメは+15%、ジオードは増えません。') }}</template>
          <template v-else>{{ t('借位趟按 80 点亲密度计算，直接掉落的碎片 +15%，晶洞不加成。','At 80 friendship, trips with a guest earn 15% more shard drops. Geodes are unaffected.', 'レンタルを含む回は友情80で計算します。直接手に入るかけらは+15%、ジオードは増えません。') }}</template>
          </p>
        </details>
        <p v-if="day?.missing" role="status" class="ud-warning">{{ tf('本方案可派 {n} 趟，尚缺 {x} 趟。','This plan covers {n} trips, {x} short of the limit.',{n:day.count,x:day.missing}, 'このプランでは{n}回派遣できます。残り{x}回分は未編成です。') }}</p>
        <button class="ud-primary" type="button" :disabled="!day" @click="confirmStart">
          {{ !mask?t('至少选择一项奖励','Choose a reward', '報酬を1つ以上選んでください'):loading?t('计算中…','Calculating…', '計算中…'):failed?t('暂无结果','No result', '結果なし'):day?t('查看第 1 波怎么派 →','Show wave 1 →', '第1陣の派遣方法を見る →'):ready?t('暂无匹配方案','No matching plan', '条件に合うプランなし'):tf('还需选 {n} 个洞窟',capacity-filled===1?'Pick 1 more cave':'Pick {n} more caves',{n:capacity-filled}, 'あと{n}か所選択') }}
        </button>
      </div>
      <UndergroundRouteRange v-if="openingQuery" :report="forecast" :label="planLabel(useEasy)" :show-depth="!plans.length" />
    </div>

    <div v-else-if="progress" class="ud-result">
      <div class="ud-today" ref="routeTop" tabindex="-1">
        <div class="ud-head">
          <strong>{{ armName(arm) }}<template v-if="plans.length"> · {{planLabel(useEasy)}}</template><template v-if="mixed"> · {{ priority(applied) }}</template>
          </strong>
          <span><template v-if="day.shape">{{day.shape.join(' + ')}} · </template><template v-else-if="day.shapes">{{firstWave(day)}} · </template>{{ tf('共 {n} 波','{n} waves',{n:day.waves.length}, '全{n}陣') }} · {{ minutes(forecast?.opening?.minutes.mean??day.waves.reduce((sum,n)=>sum+n)) }}</span>
        </div>
        <div v-if="!forecast?.opening" class="ud-income">
          <small>{{ t('开局预计 · 24 小时内合计','Opening estimate · Rewards within 24 hours', '開始時の見込み · 24時間以内の合計') }}</small>
          <UndergroundPublicYield :goal="goal" :loot="day.paid" />
        </div>
        <div v-if="day.late" class="ud-income">
          <small>{{ t('开局 · 全部领取预期','Opening · All collections', '開始時の見込み · 全回収時') }}</small>
          <UndergroundPublicYield compact :goal="goal" :loot="day" />
        </div>
      </div>
      <p v-if="day.missing" role="status" class="ud-warning">{{ tf('本方案可派 {n} 趟，尚缺 {x} 趟。','This plan covers {n} trips, {x} short of the limit.',{n:day.count,x:day.missing}, 'このプランでは{n}回派遣できます。残り{x}回分は未編成です。') }}</p>
      <p v-if="progress.visits?.some(Boolean)" class="ud-rule" data-ug="visits">
        {{t('派遣记录','Dispatch log', '派遣記録')}}
        <template v-for="(row,i) in progress.visits" :key="i"><span v-if="row"> · {{tf('第 {n} 波','Wave {n}',{n:i+1}, '第{n}陣')}} {{row.end==null?t('待收队','Out', '回収待ち'):t('已收齐','Collected', 'すべて回収済み')}}</span></template>
      </p>
      <UndergroundBranchBar v-if="branch" :view="branch" :state="progress" :count="day.count??10" @change="updateBranch" />
      <div v-else class="ud-progress">
        <strong aria-live="polite">{{ tf('已领 {r}/10 趟','{r}/10 trips collected',{r:current*2}, '{r}/10回分を回収済み') }}</strong>
        <div class="ud-track" :aria-label="t('派队进度','Dispatch progress', '派遣の進捗')">
          <button v-for="(_,i) in waves" :key="i" :class="{recorded:i<current}" :aria-pressed="tab===i"
            :aria-current="i===current?'step':undefined" :aria-label="tf('第 {n} 波','Wave {n}',{n:i+1}, '第{n}陣')" @click="viewWave(i)">
            {{ i<current?'✓':i+1 }}
          </button>
        </div>
        <button type="button" class="ud-overview-link" @click="openOverview">{{ t('查看全部波次','All waves', 'すべての陣を見る') }} ↓</button>
      </div>
      <UndergroundRouteRange v-if="openingQuery" :report="forecast" show-depth />
      <div v-if="activeTeams.length" class="ud-wave" :key="branch?.wave??tab">
        <div v-if="!branch" class="ud-head">
          <h3 ref="waveHead" tabindex="-1">
            {{ tf('第 {n} 波','Wave {n}',{n:tab+1}, '第{n}陣') }} ·
            {{ tab<current?t('已收齐','Collected', 'すべて回収済み'):showingCurrent?(sent?t('已派出','Dispatched', '派遣済み'):t('现在派','Dispatch now', '今すぐ派遣')):t('预览','Preview', 'プレビュー') }}
          </h3>
        </div>
        <p v-if="!branch" class="ud-rule">{{ t('本波四洞','Check caves', '今回の4つの洞窟') }} · {{ visibleAt(plan,tab).map(cave).join(' / ') }}</p>
        <template v-if="branch?!branch.done:showingCurrent">
          <p v-if="branch"><strong>{{sent?t('已派出','Dispatched', '派遣済み'):tf('本波 {n} 队',activeTeams.length===1?'1 team this wave':'{n} teams this wave',{n:activeTeams.length}, '今回は{n}チーム')}}</strong> · {{t('整波预计','Wave estimate', '今回の見込み')}} {{minutes(route.waves[current])}}</p>
          <p><strong>{{ t('按编号编队 · 自动首发与替换 · 招式全开','Use numbered slots · Automatic lead and switching · All moves enabled', '番号順に編成 · 先発と交代は自動 · 全わざ有効') }}</strong></p>
          <p v-if="branch && !route.within" class="ud-warning" role="status">{{ t('本波预计达到或超过 24 小时总用时上限，已暂停派遣。','This wave would reach or exceed the 24-hour limit. Dispatch paused.', '今回の派遣で合計時間が24時間以上になる見込みのため、派遣を一時停止しました。') }}</p>
          <p v-else class="ud-warning">{{ t('等本波全部结束，收齐后再派下一波。','Collect the entire wave before the next dispatch.', '全チームの探索が終わり、すべて回収してから次の陣を派遣してください。') }}</p>
        </template>
        <div class="ud-team-grid">
          <article v-for="({trip,request,cards,distribution},j) in activeTeams" :key="trip.theme" class="ud-team">
            <h4>
              <span><template v-if="branch">{{ tf('坑 {n}','Bay {n}',{n:trip.slot+1}, '枠{n}') }} · </template>{{ cave(trip.theme) }}</span>
              <span class="ud-types"><UndergroundTypes :types="caveTypes[trip.theme]" /></span>
              <small>{{ tf('第 {n} 队','Team {n}',{n:(branch?branch.all.length-branch.trips.length:tab*2)+j+1}, '第{n}チーム') }}</small>
            </h4>
            <UndergroundTripStats v-if="distribution || !source.conditional" :start="trip.fromFloor" :floor="trip.floor"
              :distribution="distribution"
              :minutes="trip.minutes" :value="trip.eq" />
            <p v-else role="status">{{ t('缺少本版楼层分布。','No floor distribution for this revision.', 'この版の到達階分布はありません。') }}</p>
            <div v-if="mask!==31" class="ud-target-trip"><UndergroundPublicYield compact :goal="goal" :loot="trip" /></div>
            <div class="ud-members" :aria-label="t('编队顺序','Team slots', '編成順')">
              <UndergroundTraining v-for="(card,i) in cards" :key="i" :slot-no="i+1" :member="request.team[i]"
                :name="card.name" :title="card.subText" :class="{'ud-loan':card.badgeText}"
                :borrowed="branch?!!progress.visits?.[trip.wave]:tab<current || (showingCurrent && sent)" />
            </div>
            <div class="ud-replay">
              <details>
                <summary>{{ t('收益明细','Rewards', '報酬の内訳') }}</summary>
                <p><UndergroundResourceIcon tier="shards" :label="t('真碎片','Shards', '直接入手するかけら')" /> {{ t('真碎片','Shards', '直接入手するかけら') }} {{ number(trip.shards,1) }} · {{ t('晶洞折价','Geode value', 'ジオード換算分') }} {{ number(trip.geodeEq,1) }}</p>
                <span v-for="(g,index) in trip.geodes" :key="index" class="ud-geode">
                  <UndergroundResourceIcon :tier="index" :label="tiers()[index]" />{{ tiers()[index] }} {{ number(g,2) }}
                </span>
              </details>
              <TeamSimulationLink :request="request" />
            </div>
          </article>
        </div>
        <template v-if="branch">
          <button v-if="!branch.done && !sent && route.within" type="button" data-ug="stamp" class="ud-overview-link" @click="recordStart">{{t('记录本波已派出','Mark this wave as dispatched', '今回の派遣を記録')}}</button>
          <UndergroundBranchBar v-if="route.within" actions :view="branch" :state="progress" @change="updateBranch" />
        </template>
        <div v-else class="ud-actions">
          <button v-if="current===waves.length" disabled>{{ t('今日 10 趟已全部记录','All ten trips recorded', '今日の10回分をすべて記録しました') }}</button>
          <button v-else-if="!showingCurrent" class="ud-primary" @click="viewWave(current)">{{ t('回当前波','Current wave', '現在の陣に戻る') }}</button>
          <button v-else class="ud-primary" @click="setWave(current+1)">
            {{ current===waves.length-1?t('本波领完，完成今日 10 趟','Wave collected · Finish all ten trips', '全チームを回収し、今日の10回を完了'):t('本波全部领完，查看下一波','Wave collected · Show next wave', '全チームを回収し、次の陣を見る') }}
          </button>
        </div>
      </div>
      <div class="ud-actions ud-utilities">
        <button v-if="classic && current && !sent" @click="setWave(current-1)">{{ t('撤销上一波记录','Undo last wave record', '前の陣の記録を取り消す') }}</button>
        <button v-if="!current && !sent" @click="clearRecord">{{ t('尚未派队，修改方案','Change plan before dispatch', '派遣前にプランを変更') }}</button>
        <button v-if="!confirmReset" @click="confirmReset=true">{{ t('清除本页记录','Clear this page’s record', 'このページの記録を消す') }}</button>
      </div>
      <div v-if="confirmReset" class="ud-reset">
        <p>{{ t('清除记录不会退回游戏次数。所有坑位空闲、当天次数未用时才重开。','Clearing only affects this page. Restart only with all bays idle and no trips used today.', '記録を消してもゲーム内の派遣回数は戻りません。全枠が空き、今日まだ派遣していない場合のみやり直してください。') }}</p>
        <div class="ud-actions"><button @click="reset">{{ t('确认清除','Clear record', '記録を消す') }}</button><button @click="confirmReset=false">{{ t('取消','Cancel', 'キャンセル') }}</button></div>
      </div>
      <div class="ud-supplement">
        <details>
          <summary>{{t('估算依据','Estimate details', '見積もりの条件')}}</summary>
          <p>{{t('每波用时按最慢一队计算。','Each wave takes as long as its slowest team.', '各陣の所要時間には、最も遅いチームの時間を使います。')}}</p>
          <small><template v-if="day.runs">{{ tf('每队 {n} 场','{n} runs per team',{n:number(day.runs)}, '1チームあたり{n}戦') }} · </template>{{ tf('{n} 组耗时样本','{n} timing samples',{n:day.timeSamples}, '所要時間のサンプル{n}組') }}<template v-if="source.clock"> · {{ tf('借员计时 v{v}','Guest timing v{v}',{v:source.clock}, 'レンタルの所要時間 v{v}') }}</template></small>
        </details>
        <details v-if="classic" ref="overview">
          <summary>{{ t('查看今天的全部波次','See all waves for today', '今日の全派遣を見る') }}</summary>
          <p>{{ t('首屏洞窟','Opening caves', '最初の洞窟') }} · {{ visibleAt(plan,0).map(cave).join(' / ') }}</p>
          <ol class="ud-overview">
            <li v-for="(wave,i) in waves" :key="i" :aria-current="i===current?'step':undefined">
              <button @click="viewWave(i)">{{ tf('第 {n} 波','Wave {n}',{n:i+1}, '第{n}陣') }}</button>
              <span>{{ wave.map(trip=>cave(trip.theme)).join(' / ') }}</span>
              <span>{{ i<current?t('已收齐','Collected', 'すべて回収済み'):minutes(day.waves[i]) }}</span>
            </li>
          </ol>
        </details>
        <UndergroundPublicDay :day="day" :selected-trips="branch?.all" :goal="goal" :key="progress.id" />
      </div>
    </div>
    <div v-if="failed && !issue" role="alert" class="notice" data-ug="failed">
      {{restoring?t('暂时无法恢复方案，已保留派遣记录。','Could not restore the plan. Your dispatches are saved.', 'プランを復元できません。派遣記録は残っています。'):t('暂时无法计算方案。','Could not calculate the plan.', 'プランを計算できませんでした。')}}
      <button type="button" class="ud-primary" @click="attempt++">{{t('重试','Retry', '再試行')}}</button>
    </div>
  </section>
</template>

<style scoped src="./undergroundOpening.css"></style>
<style scoped>
.ud-full {display:grid;gap:3px;width:100%;border-top:1px solid var(--keyline);padding-top:6px;font-size:12px;color:var(--vp-c-text-2);}
.ud-today .ud-head strong,.ud-today .ud-yield strong {color:white;}
.ud-today .ud-head {font-size:16px;font-weight:650;}
.ud-today .ud-yield {margin-block:5px;}
.ud-slots {display:flex;align-items:center;gap:6px;color:var(--accent);font-weight:600;}
.ud-slots select {appearance:auto;border:1px solid var(--keyline);border-radius:8px;min-height:42px;padding:4px 8px;background:var(--pc-surface);}
.ud-method {padding-top:8px;border-top:1px solid var(--keyline);}
.ud-loan-info summary {cursor:pointer;min-height:32px;display:list-item;padding:6px 0;}
@container dispatch (min-width:921px){
  .ud-selector:has(> .ud-range) .ud-end {grid-row:span 2;}
}
.ud-working {display:flex;align-items:center;gap:8px;font-weight:650;color:var(--ink);font-size:14px}
.ud-working::before {content:'';flex:none;width:14px;height:14px;border:2px solid var(--keyline);border-top-color:var(--ink);border-radius:50%;animation:ud-spin .75s linear infinite}
@keyframes ud-spin {to{transform:rotate(1turn)}}
@media (prefers-reduced-motion:reduce){.ud-working::before{animation:none}}
.ud-today .ud-yield strong {font-size:28px;color:#ffdf92;}
.ud-today .ud-yield>span {color:white;font-size:15px;}
.ud-progress {margin:9px 0 14px;gap:8px 18px;font-size:13px;}
.ud-track {display:flex;align-items:center;gap:4px;}
.ud-routing .ud-track button {padding:0;min-height:28px;border:0;display:grid;place-items:center;background:var(--vp-c-bg-soft);width:28px;height:28px;border-radius:50%;font-weight:700;}
.ud-routing .ud-track .recorded {color:white;background:#096957;}
.ud-routing .ud-track [aria-pressed="true"] {background:var(--ink);color:white;}
.ud-routing .ud-overview-link {margin-inline-start:auto;min-height:38px;color:var(--accent);font-weight:650;}
.ud-team-grid {gap:16px;margin-block:12px;align-items:start;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));}
.ud-team h4 {padding:11px 13px;border-radius:11px 11px 0 0;border-bottom:1px solid var(--keyline);background:var(--tint);color:var(--accent);}
.ud-team h4 small {font-size:14px;font-weight:700;}
.ud-replay {padding:9px 12px;display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;justify-content:space-between;border-top:1px solid var(--keyline);}
.ud-overview { margin: 6px 0; padding: 0; list-style: none; }
.ud-overview li { display: grid; align-items: center; gap: 8px; margin: 0; line-height: 1.45; padding: 6px 4px; border-bottom: 1px dashed var(--keyline); }
.ud-team {container:trip / inline-size;}
.ud-team .trip-stats {margin:12px;}
.ud-members {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:10px;}
.ud-members :deep(.ps-card) {padding:6px;border:0;box-shadow:none;background:var(--tint);}
.ud-members :deep(.ps-dex-dot) {right:0;bottom:0;}
.ud-members :deep(.ps-card.ud-loan) {box-shadow:inset 0 0 0 2px var(--accent);}
.ud-geode {display:inline-flex;align-items:center;gap:3px;margin-inline-end:8px;}
@container trip (max-width:410px) {
  .ud-members {grid-template-columns:1fr;}
  .ud-members :deep(.ps-card) {display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;gap:3px;}
  .ud-members :deep(.ps-avatar-box) {grid-column:1;grid-row:2/5;max-width:100%;}
  .ud-members :deep(.ps-card-top) {grid-column:1/-1;justify-content:flex-start;}
}
.ud-warning {color:color-mix(in srgb,var(--pc-warn) 82%,var(--vp-c-text-1));font-weight:650;}
.ud-wave .ud-warning {border-inline-start:3px solid currentColor;padding:7px 10px;background:var(--vp-c-warning-soft);border-radius:5px;}
.ud-actions {margin:12px 0;}
.ud-utilities button {min-height:38px;font-size:13px;}
.ud-reset {border-top:1px solid var(--keyline);}
.ud-supplement {margin-top:20px;color:var(--vp-c-text-2);}
.ud-supplement details {border-top:1px solid var(--keyline);padding:0 4px;}
.ud-supplement summary {color:var(--vp-c-text-1);cursor:pointer;font-weight:650;padding:13px 0;}
.ud-supplement summary::marker {color:var(--accent);}
.ud-overview li {grid-template-columns:auto minmax(0,1fr) auto;}
.ud-overview [aria-current] {background:var(--tint);color:var(--accent);}
@container dispatch (max-width:720px){
  .ud-overview li {grid-template-columns:minmax(0,1fr) auto;}
  .ud-overview li span:first-of-type {grid-area:2/1/3/-1;}
}
@container dispatch (max-width:490px){
  .ud-progress {gap:8px;}
  .ud-track {order:3;flex:1 0 100%;}
  .ud-replay :deep(.team-sim-link),.ud-replay :deep(button) {width:100%;}
}
.ud-risk {color:var(--vp-c-text-2);font-size:12px;}
.ud-choices {
  grid-column:1/-1;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:8px 18px;
  padding:12px 14px;background:var(--tint);border:1px solid var(--keyline);border-radius:12px;
}
.ud-focus-title {display:grid;gap:2px;color:var(--accent);font-size:16px;}
.ud-focus-title span,.ud-priorities small {font-size:13px;}
.ud-priorities {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}
.ud-priorities button {min-width:0;min-height:44px;padding:8px 12px;}
.ud-priorities button[aria-pressed=true],.ud-priorities button[aria-pressed=true]:hover:not(:disabled) {
  background:var(--ink);border-color:var(--ink);color:white;
}
.ud-priorities button:disabled {opacity:.7;}
.ud-priorities.compared button {display:grid;align-content:center;text-align:left;gap:4px;}
.ud-focus-name {display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px 8px;}
.compared .ud-focus-name {justify-content:space-between;}
.ud-choices p {grid-column:1/-1;margin:0;color:var(--accent);}
@container dispatch (max-width:850px){
  .ud-choices {grid-template-columns:minmax(0,1fr);padding:10px;}
  .ud-focus-title {display:flex;justify-content:space-between;align-items:center;}
}
@container dispatch (max-width:600px){
  .ud-priorities {gap:5px;}
  .ud-priorities:not(.compared) button {padding:6px 2px;font-size:13px;}
  .ud-priorities.compared {grid-template-columns:minmax(0,1fr);}
  .ud-priorities.compared button {padding:8px 10px;}
  .ud-priorities.compared button:disabled {display:flex;align-items:center;justify-content:space-between;}
}
.ud-income {margin:4px 0;}
.ud-income :deep(b) {color:#ffdf92;}
/* Preserve the shared yield formatter and its precision on profile buttons. */
.ud-routing :deep(.ug-yields>[data-tier]::before) {
  content:'';display:inline-block;width:19px;height:19px;vertical-align:middle;margin-inline-end:4px;
  image-rendering:pixelated;background-position:center;background-size:contain;background-repeat:no-repeat;
}
.ud-routing :deep(.ug-yields>[data-tier="0"]::before) {background-image:url('/underground/geode-common.png');}
.ud-routing :deep(.ug-yields>[data-tier="1"]::before) {background-image:url('/underground/geode-uncommon.png');}
.ud-routing :deep(.ug-yields>[data-tier="2"]::before) {background-image:url('/underground/geode-rare.png');}
.ud-routing :deep(.ug-yields>[data-tier="3"]::before) {background-image:url('/underground/geode-legendary.png');}
.ud-routing :deep(.ug-yields>[data-tier="4"]::before) {background-image:url('/underground/geode-mega.png');}
.ud-routing :deep(.ug-yields>[data-tier="candy"]::before) {background-image:url('/underground/rare-candy.png');}
.ud-routing :deep(.ug-yields>[data-tier="eq"]::before) {background-image:url('/underground/event-shard.png');}
.ud-target-trip {margin:0 12px;color:var(--ug-good);}
.ud-replay details { min-width:0; max-width:100%; font-size:13px; }
.ud-replay summary { cursor:pointer; color:var(--accent); font-weight:650; }
.ud-today,.ud-step h3 { scroll-margin-top:135px; }
.ud-track [aria-current]:not([aria-pressed="true"]) { outline:2px solid var(--accent); }
</style>
