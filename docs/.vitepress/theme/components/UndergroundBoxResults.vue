<script>
// A report is immutable. Switching tabs can remount this component without
// changing the report. Never carry observations over to another calculation.
const observed = new WeakMap();
const openingDepths = new WeakMap();
</script>

<script setup>
import { computed, ref, shallowRef, toRaw, watch } from 'vue';
import UndergroundBranchBar from './UndergroundBranchBar.vue';
import UndergroundResourceIcon from './UndergroundResourceIcon.vue';
import UndergroundTraining from './UndergroundTraining.vue';
import {currentPlans,currentWave,sentCount,fitsWave,waveDuration} from '../utils/undergroundPlay.mjs';
import { initialBranch, boxRouteIdentity } from '../utils/undergroundBranchView.mjs';
import { planDepth } from '../utils/undergroundBoxReach.mjs';
import { evaluate } from '../utils/undergroundGoals.mjs';
import { openQuickDex } from '../utils/quickDex';
import { useUndergroundLoanCycle } from '../utils/useUndergroundLoanCycle.mjs';
import { confirmLoanBranch, loanBranchView } from '../utils/undergroundLoanSwap.mjs';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { sections, commitWave, tripMembers, waveGroups } from '../utils/undergroundBoxPage.mjs';
import { boxMembers } from '../utils/box.mjs';
import { boxTripRequest } from '../utils/undergroundSimulation.mjs';
import { goalModel, normalizeGoal } from '../utils/undergroundBoxGoals.mjs';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import UndergroundTripStats from './UndergroundTripStats.vue';
import UndergroundTypes from './UndergroundTypes.vue';
import PokemonSlot from './PokemonSlot.vue';

const props = defineProps(['report','box','revision','target','resume','night','remaining','borrowTier','live','continuation','loanCount','workerLimit']);
const emit = defineEmits(['record','send']);
const { t, tf, pokeName } = useLocale();
const { trUgTheme } = useDomainI18n();
const selected = defineModel('plan', { default:'income' });
const now = computed(() => props.live?.minute ?? props.resume?.now ?? 0);
const dynamic=computed(()=>!!props.report.dynamic);
const plans = computed(() => props.continuation ?? (dynamic.value?currentPlans(props.report,props.target.themes):{income:props.report.income,easy:props.report.easy}));
const choices = computed(()=>['income','easy'].filter(id=>plans.value[id]));
const plan = computed(() => plans.value[selected.value]);
const sent=computed(()=>props.live?sentCount(props.live):0);
const left=computed(()=>props.target.maxTrips-sent.value);
const goals = computed(() => props.report.goal);
const state = ref(null);
// Store only the visible bays. Keep the two paths separate even when the
// solver returns a single shared plan.
const progressKey = id=>'pokecatch-guide:underground:route:'+id;
const planIdentity = id=>boxRouteIdentity(props,id);
function resumeBranch(report,id){
  const inMemory=observed.get(report)?.[id];
  if(inMemory?.identity===planIdentity(id))return inMemory;
  if(typeof window==='undefined')return initialBranch();
  try{
    const saved=JSON.parse(sessionStorage.getItem(progressKey(id)));
    if(saved?.identity===planIdentity(id) && Array.isArray(saved.refreshes) && typeof saved.done==='boolean'){
      if(!loanBranchView(report[id],saved,props).invalid)return {refreshes:saved.refreshes,done:saved.done,swaps:saved.swaps};
    }
  }catch(e){if(!(e instanceof DOMException || e instanceof SyntaxError))throw e;}
  return initialBranch();
}
watch([()=>props.report,selected],([report,id])=>{
  state.value=!report.dynamic&&report[id]?.branches ? resumeBranch(report,id) : null;
},{immediate:true,flush:'sync'});
function changeBranch(next){
  const report=props.report;
  next=confirmLoanBranch(state.value,next,branch.value,shown.value);
  const saved={...next,identity:planIdentity(selected.value)};
  observed.set(report,{...observed.get(report),[selected.value]:saved});
  state.value=next;
  if(typeof window!=='undefined'){
    try{sessionStorage.setItem(progressKey(selected.value),JSON.stringify(saved));}
    catch(e){if(!(e instanceof DOMException))throw e;} // Same-page navigation still uses the report.
  }
}
const branch = computed(()=>state.value && loanBranchView(plan.value,state.value,props));
const rows = computed(() => sections(plan.value,props.target.themes,now.value));
const visible=computed(()=>dynamic.value?plan.value.trips:branch.value?.trips??rows.value.current);
const swappable=computed(()=>branch.value?.done?[]:visible.value);
const {phase,percent,indices,changed,cancel,retry,advance,resolve,size}=useUndergroundLoanCycle(props,swappable,selected,now);
const shown=computed(()=>{
  const original=visible.value;
  const trips=changed.value?original.map(t=>({...resolve(t),ordinal:t.ordinal})):original;
  if(dynamic.value)return currentWave({trips},now.value);
  if(!changed.value)return original;
  const start=trips[0].start,claim=start+Math.max(...trips.map(t=>t.minutes));
  return trips.map(t=>({...t,end:start+t.minutes,claim}));
});
const dispatches=computed(()=>dynamic.value?shown.value:[]);
const picked=ref([]);
watch(visible,rows=>{picked.value=rows.map(t=>t.slot);},{immediate:true});
const sendRows=computed(()=>dispatches.value.filter(t=>picked.value.includes(t.slot)));
const overLimit=computed(()=>sendRows.value.length>0 && !fitsWave(now.value,waveDuration(sendRows.value)));
const late=computed(()=>!dynamic.value&&(changed.value||state.value?.swaps?.length)&&shown.value.some(t=>!fitsWave(t.start,t.claim-t.start)));
function withChoices(){
  if(!changed.value)return plan.value;
  return {...plan.value,trips:plan.value.trips.map(t=>rows.value.current.includes(t)?shown.value.find(x=>x.slot===t.slot):t)};
}
const num = v => v.toFixed(2);
const labels = computed(() => t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme'], ['ふつう','ややめずらしい','めずらしい','伝説','至高']));
function yieldsFor(totals){
  if(!goals.value)return [{tier:'eq',name:t('碎片等值','Shard value', 'かけら換算'),amount:num(totals.eq??totals.scores[0])}];
  const items=[];
  if(goals.value.stones.length===5)items.push([t('碎片等值','Shard value', 'かけら換算'),totals.scores[0]]);
  else if(goals.value.stones.length){
    const stones=goals.value.stones;
    const exchange=totals.geodes ? evaluate(totals,stones).exchange : null;
    totals.scores.forEach((v,i)=>{
      const tier=stones.at(-1-i);
      const note=exchange?.[tier]>0 ? t('（含折算）',' (incl. exchange)', '（交換分込み）') : '';
      items.push([labels.value[tier],v,note,tier]);
    });
  }
  if(goals.value.candy)items.push([t('神奇糖果','Rare Candy', 'ふしぎなアメ'),totals.candy,null,'candy']);
  return items.map(([name,v,note,icon])=>({name,note,tier:icon??'eq',amount:v>0&&v<.01?'<0.01':num(v)}));
}
const stock = computed(() => ({ mons: boxMembers(props.box) }));
const replay = computed(() => ({ night: props.night, seed: props.report.seeds.verify }));
const pricing=computed(()=>goalModel(normalizeGoal(goals.value),props.report.profile??{}));
// Replay validates the dispatch prefix before it passes us a continuation.
// That plan describes the actions still available, never the opening quote.
function openingFor(id){
  const p=id==='income' && dynamic.value?props.report.dynamic:props.report[id];
  if(!p || props.resume?.trips?.length || p.prefix?.length || p.now>0)return;
  if(props.continuation){
    if(props.live?.replay?.start!==0 || !sent.value || p.count!==sent.value+plans.value[id].count)return;
  }else if(sent.value)return;
  // Older fixed plans may need a projection. Never project a branch table
  // from its first wave alone, or price an opening with the current clock.
  const today=!dynamic.value && !p.branches && props.remaining!==undefined
    ?pricing.value.project(p,0,props.remaining):p.today;
  const paid=today?.scheduled;
  if(!paid || paid.excluded)return;
  if(goals.value){
    if(goals.value.candy && !Number.isFinite(paid.candy))return;
    const tiers=goals.value.stones.length;
    if(tiers && (paid.scores?.length!==(tiers===5?1:tiers) || !paid.scores.every(Number.isFinite)))return;
  }else if(!Number.isFinite(paid.eq??paid.scores?.[0]))return;
  const count=dynamic.value?p.count:today.total??p.count;
  const layouts=p.hist && Object.keys(p.hist);
  return {plan:toRaw(p),count,items:yieldsFor(paid),paidCount:paid.count,full:today.full,minutes:p.minutes,
    sizes:layouts?.length===1?[...layouts[0]].map(Number):p.sizes,
    limited:(dynamic.value || p.branches) && paid.count<count-.001};
}
const openings=computed(()=>Object.fromEntries(choices.value.map(id=>[id,openingFor(id)])));
const chosenOpening=computed(()=>openings.value[selected.value]);
function estimateTitle(n){
  return tf('开局 {n} 趟预估',n===1?'Opening estimate · 1 trip':'Opening estimate · {n} trips',{n}, '初期予想（{n}回分）');
}
// Plan identity survives a tab switch or wave change in the session cache.
// A different calculation (including a cold read) gets its own measurement.
const depths=shallowRef({});
watch(openings,async (rows,_,cleanup)=>{
  const controller=new AbortController();
  cleanup(()=>controller.abort());
  depths.value={};
  for(const [id,opening] of Object.entries(rows)){
    if(!opening)continue;
    const {plan}=opening;
    if(!openingDepths.has(plan)){
      const row=await planDepth(plan,{signal:controller.signal});
      if(controller.signal.aborted)return;
      openingDepths.set(plan,row?.count===opening.count?row:null);
    }
    depths.value={...depths.value,[id]:openingDepths.get(plan)};
  }
},{immediate:true});
// The guest needs the borrower's dex. Only owned members have assignment offsets.
const roster = trip => trip.loan && trip.loanShinyBonus==null ? props.box : stock.value;
const lineup = trip => tripMembers(roster(trip),trip);
const suggestions = computed(() => {
  const groups = new Map();
  for (const trip of dynamic.value?sendRows.value:branch.value?shown.value:withChoices().trips) {
    if (!trip.loan || trip.protected) continue;
    const {id,shiny} = trip.loan;
    const key = id + '/' + Number(shiny);
    if (!groups.has(key)) groups.set(key,{key,id,shiny,count:0});
    groups.get(key).count++;
  }
  return [...groups.values()];
});
function tripRewards(trip){
  const {goalTotals}=pricing.value.price({trips:[trip]});
  return yieldsFor({...trip,...goalTotals});
}
const fixed = computed(() => props.report.forecast==='fixed-waves');
const waves = computed(() => fixed.value ? waveGroups(withChoices()) : []);
const groups = computed(() => {
  if(dynamic.value)return [{type:'wave',wave:props.live?.history.length??0,start:now.value,claim:dispatches.value[0].claim,trips:dispatches.value}];
  if(branch.value)return shown.value.length ? [{type:'wave',...branch.value.waves.at(-1),trips:shown.value,claim:shown.value[0].claim}] : [];
  const list=fixed.value ? [...waves.value] : [{type:'current',trips:shown.value}];
  if(!fixed.value&&rows.value.later.length)list.push({type:'later',trips:rows.value.later});
  if(rows.value.protected.length)list.push({type:'protected',trips:rows.value.protected});
  return list;
});
const label = id => trUgTheme(caveNames[id]);
const minutes = v => tf('{n} 分钟','{n} min',{n:v.toFixed(1)}, '{n}分');
const time = v => '+'+Math.ceil(v);
const names = computed(() => ({
  current:t('本轮可派','Dispatch now', '今回派遣できるチーム'), later:t('后续条件预案','Conditional later trips', '次回以降の仮の編成'),
  protected:t('已派出 · 成员已保留','Already sent · members reserved', '派遣済み · メンバー確保済み')
}));
function record() {
  emit('record',commitWave(withChoices(), props.target.themes, props.revision, now.value, props.resume, replay.value));
}
</script>

<template>
  <section class="ug-plans" data-ug="results" :aria-label="t('我的派遣计划','My dispatch plan', '自分の派遣プラン')">
    <p v-if="resume && report.pool?.shortfall" class="ug-warning" data-ug="short">
      {{ tf('派满还缺 {n} 只，先列可排趟次。', 'Short by {n} members for a full day. Showing feasible trips.', {n:report.pool.shortfall}, 'すべて派遣するにはあと{n}匹必要です。今組めるチームを表示します。') }}
    </p>
    <div class="ug-choices" :class="{'ug-only':choices.length===1}" role="group" :aria-label="t('选择方案','Choose a plan', 'プランを選ぶ')">
      <button v-for="id in choices" :key="id" type="button" :data-plan="id" :aria-pressed="selected === id" @click="selected=id">
        <span class="ug-line">
          <b><i class="ug-pick" aria-hidden="true">{{ selected===id?'✓':'' }}</i>{{ id==='income'?t('总收益优先','Yield first', '総報酬優先'):t('省操作优先','Fewer visits', '手間を減らす') }}</b>
          <strong v-if="openings[id]" class="ug-scope" data-ug="estimate-scope">{{ estimateTitle(openings[id].count) }}</strong>
        </span>
        <span v-if="openings[id]" class="ug-resources" data-ug="resources">
          <span class="ug-totals" data-ug="totals">
            <span v-for="item in openings[id].items" :key="item.name" class="ug-resource">
              <span class="ug-item">
                <UndergroundResourceIcon :tier="item.tier" :label="item.name" />
                <span>{{ item.name }}<small v-if="item.note">{{ item.note }}</small></span>
              </span>
              <b>{{ item.amount }}</b>
            </span>
          </span>
        </span>
        <span v-else>{{t('暂无开局预估','Opening estimate unavailable', '開始時の見込みなし')}}</span>
        <span v-if="openings[id]" class="ug-metrics">
          <span v-if="depths[id]" class="ug-depth" data-ug="depth">
            <span>{{ t('期望均层','Expected avg. floor', '平均到達階') }} <b>F{{ depths[id].mean.toFixed(1) }}</b></span>
            <span>{{ t('刷新范围','Refresh range', '洞窟更新による幅') }} P10–P90 <b>F{{ depths[id].low.toFixed(1) }}–F{{ depths[id].high.toFixed(1) }}</b></span>
            <span v-if="depths[id].estimated">{{ t('旧记录估算','Estimated from legacy data', '旧記録から推定') }}</span>
          </span>
          <span v-else-if="depths[id]===undefined" class="ug-depth">{{t('正在统计均层…','Calculating average floor…', '平均到達階を集計中…')}}</span>
          <span v-if="openings[id].limited" class="ug-warning">
            {{tf('24 小时内预计收回 {n} 趟','Est. {n} trips within 24 hours',{n:num(openings[id].paidCount)}, '24時間以内に{n}回分を回収予定')}}
          </span>
          <span class="ug-duration">
            <span v-if="openings[id].sizes" class="ug-flow" role="img" :aria-label="tf('各波趟数 {n}','Trips by wave · {n}',{n:openings[id].sizes.join(' + ')}, '各陣の派遣数 {n}')">
              <span v-for="(size,i) in openings[id].sizes" :key="i">{{ size }}</span>
            </span>
            <span v-else-if="dynamic">{{t('随刷新调整','Adaptive', '洞窟の更新に応じて調整')}}</span>
            <span v-if="openings[id].minutes!=null" class="ug-elapsed">{{ t('用时','Duration', '所要時間') }} <b>{{ minutes(openings[id].minutes) }}</b></span>
          </span>
        </span>
      </button>
    </div>
    <p v-if="chosenOpening?.limited && chosenOpening.full" class="ug-full">
      {{t('开局 · 全部领取预期','Opening · All collections', '開始時の見込み · 全回収時')}} ·
      <span v-for="item in yieldsFor(chosenOpening.full)" :key="item.name"><UndergroundResourceIcon :tier="item.tier" :label="item.name" /> {{item.name}}{{item.note}} <b>{{item.amount}}</b> </span>
    </p>
    <p v-if="(branch || dynamic) && plan.count<left" class="ug-warning">{{tf('本方案可派 {n} 趟，尚缺 {x} 趟。','This plan covers {n} trips, {x} short of the limit.',{n:plan.count,x:left-plan.count}, 'このプランでは{n}回派遣できます。残り{x}回分は未編成です。')}}</p>
    <UndergroundBranchBar v-if="branch" :state="state" :view="branch" :count="plan.count" @change="changeBranch" />
    <p v-if="!continuation && plan.goalTotals?.excluded" class="ug-warning">{{ tf('有 {n} 趟旧记录缺少逐层分布，已保留队伍，收益不含这些趟次。','Excluded {n} earlier trips without floor distributions. Their teams stay reserved.',{n:plan.goalTotals.excluded}, '旧記録のうち{n}回分は階ごとの分布がないため、チームだけを残し、報酬の集計から除外しました。') }}</p>
    <div v-if="suggestions.length" class="ug-advice" data-ug="borrow-result" aria-live="polite">
      <strong>{{ branch||dynamic?t('本波借员','Guests this wave', '今回のレンタル'):t('建议借','Borrow', 'おすすめのレンタル') }}</strong>
      <div v-for="{key,id,shiny,count} in suggestions" :key="key" class="ug-borrow-member">
        <PokemonSlot variant="avatar" size="sm" :id="id" :name="pokeName(id)" :shiny="shiny" />
        <b>{{ pokeName(id) }}</b>
        <span>{{ shiny?t('异色','Shiny', '色違い'):t('普通色','Regular', '通常色') }}</span>
        <b v-if="count>1" class="ug-quantity">×{{ count }}</b>
      </div>
    </div>
    <p v-if="!branch && !fixed && plan.conditional" class="ug-warning">{{ t('后续洞窟仅为假设，收队后请按实际洞窟续排。','Future caves are estimates. Replan with the caves revealed after collection.', '次回以降の洞窟は仮のものです。全チームが戻ったら、実際の洞窟で続きを組んでください。') }}</p>
    <div v-if="phase" class="ug-switch-status" role="status" data-ug="loan-status">
      <template v-if="phase==='pending'">
        {{ t('正在准备本波备选借员','Preparing alternate guests for this wave', '今回のレンタル候補を準備中') }} · {{percent}}%
        <button type="button" @click="cancel">{{t('取消','Cancel', 'キャンセル')}}</button>
      </template>
      <template v-else-if="phase!=='ready'">
        {{phase==='failed'?t('备选评估失败，保留原队。','Could not evaluate alternates. Original teams kept.', '候補を評価できませんでした。元の編成を維持します。'):t('已取消备选评估。','Alternate evaluation cancelled.', '候補の評価をキャンセルしました。')}}
        <button type="button" @click="retry">{{t('重新准备','Retry', '準備をやり直す')}}</button>
      </template>
      <template v-else-if="changed">{{t('点借员卡切换。每趟按当前队伍显示，开局预估保留原方案。','Tap a guest to cycle. Trip results follow the selected teams. Opening estimates keep the original plan.', 'レンタル枠をタップして交代。各回の表示は今の編成に合わせて変わります。開始時の見込みは元のプランのままです。')}}</template>
      <template v-else-if="shown.some(size)">{{t('当前为全天方案推荐，点借员卡切换。','Showing the day plan. Tap a guest to cycle.', '1日分のおすすめ編成です。レンタル枠をタップすると交代できます。')}}</template>
    </div>
    <template v-for="{type,start,claim,wave,trips} in groups" :key="wave??type">
      <component :is="type==='wave'||type==='current'?'section':'details'" :data-section="type">
        <h3 v-if="type==='wave'" :data-wave="wave" tabindex="-1" class="ug-section ug-wave">
          <span v-if="branch">{{tf('本波 {n} 队','Teams this wave · {n}',{n:trips.length}, '今回は{n}チーム')}}</span>
          <span v-else>{{ tf('第 {n} 波 · {count} 趟','Wave {n} · Trips {count}',{n:wave+1,count:trips.length}, '第{n}陣 · {count}回') }}</span>
          <small>{{ t('整波预计','Wave estimate', '今回の見込み') }} {{ minutes(claim-start) }}</small>
        </h3>
        <component v-else :is="type==='current'?'div':'summary'" class="ug-section">
          {{ names[type] }} · {{ trips.length }}
          <small v-if="type==='later'">{{ t('收队后按实际洞窟续排，暂勿派出。','Wait for collection and replan with the revealed caves.', 'まだ派遣せず、全チームが戻ってから実際の洞窟で続きを組んでください。') }}</small>
        </component>
        <p v-if="type==='current' && !trips.length">{{ rows.protected.some(trip=>trip.claim>now)
          ? t('先收队，再按实际主题续排。','Collect first, then replan with the revealed caves.', '帰還後、実際の洞窟で続きを組んでください。')
          : t('本次未排出新队伍。','No new teams were scheduled.', '今回は新しいチームを組めませんでした。') }}</p>
        <div class="ug-trips">
          <article v-for="trip in trips" :key="type==='protected'||type==='later'?trip.order.join():trip.slot+'-'+trip.theme" :data-trip="trip.slot">
            <header>
              <div class="ug-cave-title">
                <b><template v-if="branch || dynamic || type!=='wave' || rows.current.includes(trip)">{{ tf('坑 {n}', 'Bay {n}', {n:trip.slot+1}, '枠{n}') }} · </template>{{ label(trip.theme) }}</b>
                <span><UndergroundTypes :types="caveTypes[trip.theme]" /></span>
              </div>
              <span v-if="type!=='wave'" class="ug-timing">
                <span>{{ t('派出','Send', '出発') }} {{ time(trip.start) }}</span>
                <span>{{ t('结束','End', '終了') }} {{ time(trip.end) }}</span>
                <span>{{ t('收队','Collect', '回収') }} {{ time(trip.claim) }}</span>
              </span>
            </header>
            <UndergroundTripStats :start="trip.fromFloor" :floor="trip.meanFloor" :terminal="trip.terminal"
              :minutes="trip.minutes" :value="trip.eq" />
            <strong v-if="trip.meanFloor<=trip.fromFloor-1" class="ug-warning">{{ t('未通过起层','Starting floor not cleared', '開始階で敗退') }}</strong>
            <p v-if="trip.loan && trip.borrowTier!==undefined && !trip.protected && !trip.conditional && trip.terminal" class="ug-trip-yield" data-ug="trip-yield">
              <span v-for="item in tripRewards(trip)" :key="item.name">{{item.name}}{{item.note}} <b>{{item.amount}}</b></span>
            </p>
            <ol :aria-label="t('编队顺序','Team slots', '編成順')">
              <li v-for="(m,i) in lineup(trip)" :key="i" :data-member="m.index" :class="{'ug-guest':m.source==='loan'}">
                <UndergroundTraining :member="m" :name="pokeName(m.id)" :slot-no="i+1" :borrowed="!!trip.protected" :separate-dex="m.source==='loan' && !!size(trip)" />
                <div v-if="m.source==='loan' && size(trip)" class="ug-cycle">
                  <button type="button" class="ug-next-guest" :aria-label="tf('更换借员 {name}，当前 {i}/{n}','Change guest {name}, current {i}/{n}',{name:pokeName(m.id),i:indices[trip.slot]||t('首选','Top pick', '第一候補'),n:size(trip)}, 'レンタルの{name}を交代、現在 {i}/{n}')"
                    @click="advance(trip)">
                    <span aria-hidden="true">↻</span> {{indices[trip.slot]||t('首选','Top pick', '第一候補')}} / {{size(trip)}}
                  </button>
                  <button type="button" class="ug-guest-dex" :aria-label="tf('查看 {name} 图鉴','View {name} in the Pokédex',{name:pokeName(m.id)}, '{name}の図鑑を見る')" @click.stop="openQuickDex(m.id)">{{t('图鉴','Dex', '図鑑')}} ↗</button>
                </div>
                <small v-else-if="m.source==='loan' && !trip.protected && !trip.conditional && phase==='ready' && visible.some(v=>v.slot===trip.slot && v.theme===trip.theme && v.wave===trip.wave)">{{t('暂无其他借员','No alternates', 'ほかのレンタル候補なし')}}</small>
              </li>
            </ol>
            <div class="ug-trip-actions">
              <details class="ug-breakdown">
                <summary>{{ t('收益明细','Yield details', '報酬の内訳') }}</summary>
                <p><UndergroundResourceIcon tier="shards" :label="t('真碎片','Shards', '直接入手するかけら')" /> {{ t('预计真碎片','Est. shards', 'かけらの入手見込み') }} {{ num(trip.shards) }} · {{ t('晶洞折价','Geode value', 'ジオード換算分') }} {{ num(trip.geodeEq) }} · {{ t('合计等值','Value', '換算合計') }} {{ num(trip.eq) }} · {{ tf('模拟 {n} 场','{n} simulations',{n:trip.trials}, 'シミュレーション{n}戦') }}</p>
                <p v-if="trip.changes?.length && !trip.gainUnit">{{ tf('其中招式调整约增加 {n} 碎片等值','Includes an estimated gain of {n} in shard value from move changes',{n:num(trip.acceptedGain)}, 'うち、わざの調整による増加分はかけら換算で約{n}') }}</p>
              </details>
              <small v-if="trip.protected && trip.replay">{{ trip.replay.night?t('派出时为夜间','Sent at night', '夜に出発'):t('派出时为白天','Sent by day', '昼に出発') }}</small>
              <TeamSimulationLink v-if="!trip.protected || trip.replay" :request="boxTripRequest(roster(trip), trip, replay)" />
              <small v-else>{{ t('这趟旧记录缺少派出时段，无法准确带入模拟。','This earlier dispatch has no time of day recorded for replay.', '旧記録に出発時間帯がないため、正確にシミュレーションできません。') }}</small>
            </div>
          </article>
        </div>
        <button v-if="type==='current' && rows.later.length" :disabled="late" class="ug-next" type="button" data-ug="record" @click="record">
          {{ rows.current.length ? t('本轮已派出，记录并准备收队','Record this dispatch and prepare to collect', '今回の派遣を記録し、回収の準備へ') : t('登记收队和新主题','Record returns and new caves', '回収と新しい洞窟を登録') }}
        </button>
      </component>
    </template>
    <p v-if="late" class="ug-warning">{{t('本波预计无法在 24 小时内收齐。','This wave would reach the 24-hour limit before collection.', '今回は24時間以内に全チームを回収できない見込みです。')}}</p>
    <UndergroundBranchBar v-if="branch && !late" actions :state="state" :view="branch" @change="changeBranch" />
    <div v-if="dynamic" class="ug-sent">
      <strong>{{t('实际派出','Teams sent', '実際に派遣したチーム')}}</strong>
      <label v-for="trip in dispatches" :key="trip.slot"><input type="checkbox" v-model="picked" :value="trip.slot" />
        {{tf('坑 {n}','Bay {n}',{n:trip.slot+1}, '枠{n}')}} · {{label(trip.theme)}}</label>
      <small v-if="sendRows.length!==dispatches.length">{{t('只锁定已勾选的队伍。上方期望按原推荐计算。','Only checked teams are locked. Estimates above use the original plan.', 'チェックしたチームだけを確定します。上の見込みは元のおすすめに基づきます。')}}</small>
      <small v-if="overLimit" class="ug-warning">{{t('所选队伍预计无法在 24 小时内收齐。','The selected teams would reach the 24-hour limit before collection.', '選択したチームは24時間以内にすべて回収できない見込みです。')}}</small>
      <button type="button" class="ug-next" data-ug="send" :disabled="overLimit || !sendRows.length" @click="emit('send',sendRows)">{{tf('记录已派出 {n} 队',sendRows.length===1?'Record 1 team sent':'Record {n} teams sent',{n:sendRows.length}, '{n}チームの派遣を記録')}}</button>
    </div>
  </section>
</template>

<style scoped>
.ug-sent{background:var(--tint);padding:10px 12px;border-radius:10px;margin-top:12px;overflow-wrap:anywhere}
.ug-sent{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center}.ug-sent label{padding:9px 0;cursor:pointer}.ug-sent input{accent-color:var(--accent);vertical-align:middle}.ug-sent .ug-next{width:100%;margin:4px 0 0}.ug-sent button:disabled{opacity:.55}
/* A replay is mounted in the settings area, outside the normal result palette. */
.ug-plans {
  --accent:var(--ug-tone); --ink:#125883; --keyline:var(--ug-border); --tint:var(--ug-wash);
  min-width:0; font-size:14px; line-height:1.55; color:var(--vp-c-text-1); font-variant-numeric:tabular-nums; overflow-wrap:anywhere;
}

.ug-line, header, .ug-trip-actions { display:flex; align-items:center; gap:5px 10px; flex-wrap:wrap; }
.ug-line, header, .ug-trip-actions { justify-content:space-between; }
.ug-pick {display:inline-grid;place-items:center;vertical-align:middle;border:1.5px solid var(--vp-c-text-2);width:18px;height:18px;border-radius:50%;margin-right:7px;font:normal 800 13px/1 system-ui;}
[aria-pressed=true] .ug-pick {color:white;background:var(--ink);border-color:var(--ink);}
.ug-choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.ug-choices.ug-only { grid-template-columns:minmax(0,1fr); }
.ug-choices button { display:grid; grid-template-columns:minmax(0,1fr); text-align:start; align-content:start;gap:6px; padding:14px 16px 10px; min-width:0; border:1px solid var(--keyline); border-radius:12px; font-size:13px; background:var(--vp-c-bg); color:var(--vp-c-text-1); }
.ug-line b, header b { font-size:15px; }
.ug-line>span {color:var(--vp-c-text-2);}
.ug-full {display:flex;align-items:baseline;gap:4px 14px;flex-wrap:wrap;}
.ug-resources {
  container: loot / inline-size;
  margin:4px 0;
  font-variant-numeric:tabular-nums; line-height:1.35;
}
.ug-scope {color:var(--vp-c-text-2);font-size:13px;font-weight:600;}
.ug-totals {display:grid;gap:5px;}
.ug-resource {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 6px;}
.ug-item {display:inline-flex;align-items:center;gap:5px;min-width:0;}
.ug-item :deep(img) {width:22px;height:22px;}
.ug-resource small {font-size:12px;white-space:nowrap;}
.ug-resource b {margin-inline-start:auto;font-size:21px;font-weight:750;line-height:1.2;white-space:nowrap;}
@container loot (min-width:370px) {
  .ug-totals {grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:4px 10px;}
  .ug-resource {display:grid;grid-template-rows:subgrid;grid-row:span 2;align-items:end;justify-content:start;}
  .ug-item {font-weight:600;}
  .ug-resource b {margin-inline-start:0;font-size:23px;}
  .ug-resource small {font-weight:400;white-space:normal;}
}
@container loot (max-width:290px) {
  .ug-resource b {font-size:17px;}
  .ug-resource small {display:block;white-space:normal;}
}
.ug-metrics {display:grid;grid-template-columns:minmax(0,1fr);align-content:center;row-gap:inherit;}
.ug-depth {display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 14px;color:var(--vp-c-text-2);font-size:13px;}
.ug-depth b {white-space:nowrap;font-size:14px;color:var(--vp-c-text-1);}
.ug-depth>span:first-child b {font-size:18px;}
.ug-elapsed {font-size:13px;font-weight:400;color:var(--vp-c-text-2);}
.ug-elapsed b {font-size:16px;color:var(--vp-c-text-1);white-space:nowrap;}
.ug-choices button[aria-pressed=true] strong {color:var(--accent);}
.ug-duration {display:flex;align-items:center;justify-content:space-between;gap:4px 14px;flex-wrap:wrap;font-size:14px;font-weight:600;}
.ug-flow {display:flex;align-items:center;flex-wrap:wrap;gap:4px 15px;color:var(--accent);}
.ug-flow span {position:relative;text-align:center;min-width:22px;line-height:22px;border-radius:6px;background:var(--keyline);}
.ug-flow span+span::before {content:'';position:absolute;inset:8px auto auto -12px;width:6px;height:6px;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(45deg);}
.ug-choices button[aria-pressed=true] { background:var(--tint); border-color:var(--accent); }
.ug-choices button:hover { border-color:var(--accent); }
.ug-choices button[aria-pressed=true] b, .ug-section { color:var(--accent); }
.ug-plans :is(button,summary):focus-visible { outline:3px solid var(--accent); outline-offset:3px; }
.ug-plans p { margin:7px 0; line-height:1.5; }
small, .ug-trip-actions { font-size:13px; color:var(--vp-c-text-2); font-weight:400; }
.ug-warning { color:var(--vp-c-warning-1); }
.ug-advice,.ug-borrow-member {display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;}
.ug-advice {margin-top:10px;padding:6px 14px; background:var(--wash);border-radius:10px;}
.ug-advice strong {color:var(--tone);font-size:14px;}
.ug-borrow-member {gap:4px 8px;max-width:100%;}
.ug-borrow-member b {font-size:16px;}
.ug-borrow-member>span:last-of-type {color:var(--tone);font-size:13px;font-weight:600;}
.ug-plans .ug-wave { display:flex; flex-wrap:wrap; align-items:baseline; gap:2px 8px; scroll-margin-top:132px;justify-content:space-between; color:var(--accent); }
.ug-section { margin:17px 0 10px !important; font-size:17px !important; font-weight:650; }
.ug-section small { display:inline-block; margin-inline-start:6px; }
details { border-top:1px solid var(--keyline); margin-top:12px; }
summary.ug-section { margin:0; padding:12px 0 4px; cursor:pointer; }
.ug-timing { display:flex; flex-wrap:wrap; gap:2px 12px; font-size:13px; }
.ug-timing span { white-space:nowrap; }
.ug-timing span:last-child { color:var(--accent); font-weight:650; }
.ug-trip-actions {border-top:1px solid var(--keyline);padding-top:8px;}
.ug-trips {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:14px;margin-bottom:12px;}
.ug-trips article {container:trip / inline-size;min-width:0;}
.ug-plans li.ug-guest {position:relative;}
.ug-cycle,.ug-trip-yield,.ug-switch-status{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;font-size:13px}
.ug-switch-status{margin-block:10px;color:var(--vp-c-text-2)}
.ug-trip-yield{justify-content:center}
.ug-trip-yield b,.ug-switch-status button,.ug-cycle button{color:var(--accent);font-weight:650}
.ug-switch-status button,.ug-guest-dex{text-decoration:underline;text-underline-offset:3px}
.ug-cycle{justify-content:center;gap:3px 8px;margin-top:5px}
.ug-cycle button{min-height:30px;font-size:12px}
.ug-next-guest{border-radius:20px;background:var(--keyline);padding:3px 9px}
.ug-next-guest::after{content:"";position:absolute;inset:0;z-index:1;border-radius:8px;cursor:pointer}
.ug-next-guest:hover::after{box-shadow:inset 0 0 0 3px var(--accent)}
.ug-next-guest:hover{background:var(--accent);color:var(--vp-c-bg)}
.ug-next-guest:focus-visible::after,.ug-guest-dex:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.ug-guest-dex{position:relative;z-index:2;padding:3px}
.ug-breakdown {margin:0;border:0;flex:1 1 130px;}
.ug-breakdown summary {cursor:pointer;padding:7px 0;color:var(--tone);font-weight:650;}
@container trip (max-width:410px) {
  .ug-plans ol {grid-template-columns:1fr;}
  .ug-plans li :deep(.ps-card) {display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;gap:3px;}
  .ug-plans li :deep(.ps-avatar-box) {grid-column:1;grid-row:2/5;max-width:100%;height:64px;}
  .ug-plans li :deep(.ps-card-top) {grid-column:1/-1;justify-content:flex-start;}
  .ug-plans li :deep(.box-moves) {grid-column:1/-1;}
  .ug-plans li {padding-inline:6px;}
  .ug-plans li :deep(.ps-sprite) {object-fit:contain;}
}
.ug-next { background:var(--ink); color:white; border-radius:7px; padding:10px 15px; font-weight:600; }
@container underground (min-width:760px) {
  .ug-only button:has(.ug-resources) {grid-template-columns:min(48%,420px) minmax(0,1fr);column-gap:28px;}
  .ug-only .ug-line {grid-column:1 / -1;}
  .ug-only .ug-metrics {
    display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px clamp(14px,2.4cqi,32px);
    border-inline-start:1px solid var(--keyline);padding-inline-start:clamp(16px,3cqi,40px);
  }
  .ug-only .ug-depth:has(b),.ug-only .ug-duration {display:contents;}
  .ug-only .ug-depth>span:has(b),.ug-only .ug-elapsed {
    display:grid;gap:3px;flex:1 0 auto;max-width:100%;font-size:13px;font-weight:500;color:var(--vp-c-text-2);
  }
  .ug-only .ug-depth b,.ug-only .ug-elapsed b {font-size:18px;line-height:26px;letter-spacing:-.02em;}
  .ug-only .ug-depth>span:first-child b {font-size:23px;}
  .ug-only .ug-depth>span:not(:has(b)),.ug-only .ug-duration>span:not(.ug-elapsed) {order:1;}
  .ug-only .ug-duration>span:not(.ug-elapsed) {flex-basis:100%;}
}
@container underground (max-width:690px) {
  .ug-choices { grid-template-columns:1fr; }
  .ug-choices button { padding:9px 12px; gap:4px; }
  .ug-advice {padding:5px 10px;gap:4px 8px;}
  .ug-choices {gap:8px;}
  .ug-section small { display:block; margin-inline-start:0; }
  .ug-next,.ug-trip-actions :deep(.team-sim-link),.ug-trip-actions :deep(button) {width:100%;min-height:42px;}
}
</style>
<style scoped src="./undergroundBoxTrip.css"></style>
