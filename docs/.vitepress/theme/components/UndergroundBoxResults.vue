<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { sections, commitWave, tripMembers, waveGroups, dispatchNotes } from '../utils/undergroundBoxPage.mjs';
import { boxMembers } from '../utils/box.mjs';
import { boxTripRequest } from '../utils/undergroundSimulation.mjs';
import { collectionsBefore } from '../utils/undergroundBoxGoals.mjs';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import UndergroundTripStats from './UndergroundTripStats.vue';
import UndergroundTypes from './UndergroundTypes.vue';
import PokemonSlot from './PokemonSlot.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';

const props = defineProps(['report','box','revision','target','resume','night','borrowTier','remaining']);
const emit = defineEmits(['record']);
const { t, tf, pokeName } = useLocale();
const { trUgTheme } = useDomainI18n();
const selected = defineModel('plan', { default:'income' });
// Use the original solver's entire no-new-guest schedules. Swapping one
// member in a trip would leave the rest of the day and its yield invalid.
const ownKey = defineModel('ownKey',{default:''});
const preferenceKey = defineModel('preferenceKey',{default:''});
const fallback = computed(() => props.report.borrow?.fallback);
const canCompare = computed(() => fallback.value && ['income','easy'].some(id=>props.report.borrow[id].used ||
  Object.values(props.report.preferences?.[id]??{}).some(p=>p.trips.some(t=>t.loan&&!t.protected))));
const reportKey = computed(() => JSON.stringify([props.revision,props.report.rules,props.target,
  props.night,props.report.quality,props.borrowTier,props.report.goal,props.report.windowMinutes,
  props.resume?.now,props.resume?.trips.map(t=>t.order)]));
const own = computed(() => !!canCompare.value && ownKey.value===reportKey.value);
const pair = computed(() => own.value ? fallback.value : props.report);
const alternatives = computed(() => pair.value.preferences?.[selected.value]??{});
const choiceKey = focus => JSON.stringify([reportKey.value,own.value,selected.value,focus]);
const focus = computed(() => Object.keys(alternatives.value).find(k=>preferenceKey.value===choiceKey(k)));
const plans = computed(() => focus.value ? {...pair.value,[selected.value]:alternatives.value[focus.value]} : pair.value);
const plan = computed(() => plans.value[selected.value]);
const goals = computed(() => props.report.goal);
const labels = computed(() => t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme']));
const focusLabels = computed(() => ({balanced:t('兼顾两项','Balanced'),candy:t('偏重糖果','More candy'),stones:t('偏重进阶石','More stones')}));
function yieldsFor(totals){
  if(!goals.value)return [{name:t('碎片等值','Shard value'),amount:num(totals.scores[0])}];
  const items=[];
  if(goals.value.candy)items.push([t('神奇糖果','Rare Candy'),totals.candy]);
  if(goals.value.stones.length===5)items.push([t('碎片等值','Shard value'),totals.scores[0]]);
  else totals.scores.forEach((v,i)=>items.push([labels.value[goals.value.stones.at(-1-i)],v]));
  return items.map(([name,v])=>({name,amount:v>0&&v<.01?'<0.01':num(v)}));
}
const tripYield = computed(()=>{
  if(!goals.value)return new Map();
  const totals=plan.value.goalTotals;
  return new Map(plan.value.trips.filter(t=>t.terminal).map((t,i)=>[t,yieldsFor(totals.byTrip[i])]));
});
const borrow = computed(() => own.value ? null : props.report.borrow);
const stock = computed(() => ({ mons: boxMembers(props.box) }));
const replay = computed(() => ({ night: props.night, seed: props.report.seeds.verify }));
const now = computed(() => props.resume?.now ?? 0);
// Collection is per planned visit, including the slowest team in a fixed
// wave. Keep this live projection out of the persisted whole-day scores.
const today = computed(()=>{
  if(props.remaining===undefined)return;
  const {total,scheduled,prompt}=collectionsBefore(plan.value,now.value,now.value+props.remaining);
  if(!goals.value&&scheduled.count===total)return;
  return {total,count:scheduled.count,items:yieldsFor(scheduled),
    early:prompt.count>scheduled.count?{count:prompt.count,items:yieldsFor(prompt)}:null};
});
// The guest needs the borrower's dex. Only owned members have assignment offsets.
const roster = trip => trip.loan && trip.loanShinyBonus==null ? props.box : stock.value;
function lineup(trip){
  return tripMembers(roster(trip),trip).map(m => ({...m,
    notes:m.source==='loan' ? {} : dispatchNotes(props.box,trip,m.index,now.value)
  }));
}
const suggestions = computed(() => {
  const groups = new Map();
  for (const trip of plan.value.trips) {
    if (!trip.loan || trip.protected) continue;
    const {id,shiny} = trip.loan;
    const key = id + '/' + Number(shiny);
    if (!groups.has(key)) groups.set(key,{key,id,shiny,count:0});
    groups.get(key).count++;
  }
  return [...groups.values()];
});
const rows = computed(() => sections(plan.value,props.target.themes,now.value));
const fixed = computed(() => props.report.forecast==='fixed-waves');
const waves = computed(() => fixed.value ? waveGroups(plan.value) : []);
const groups = computed(() => {
  const list=fixed.value ? [...waves.value] : [{type:'current',trips:rows.value.current}];
  if(!fixed.value&&rows.value.later.length)list.push({type:'later',trips:rows.value.later});
  if(rows.value.protected.length)list.push({type:'protected',trips:rows.value.protected});
  return list;
});
const label = id => trUgTheme(caveNames[id]);
const num = v => v.toFixed(2);
const minutes = v => tf('{n} 分钟','{n} min',{n:v.toFixed(1)});
const time = v => '+'+Math.ceil(v);
const names = computed(() => ({
  current:t('本轮可派','Dispatch now'), later:t('后续条件预案','Conditional later trips'),
  protected:t('已派出 · 成员已保留','Already sent · members reserved')
}));
function record() {
  emit('record',commitWave(plan.value, props.target.themes, props.revision, now.value, props.resume, replay.value));
}
</script>

<template>
  <section class="ug-plans" data-ug="results" :data-own="own" :data-alternate="!!focus" :aria-label="t('我的派遣计划','My dispatch plan')">
    <div class="ug-heading" aria-live="polite">
      <h3>{{ report.windowMinutes<1440 ? tf('{n} 分钟内的方案','Plans for {n} min',{n:report.windowMinutes}) : t('全天方案','Daily plans') }}</h3>
      <button v-if="canCompare" type="button" class="ug-fallback" :aria-pressed="own" @click="ownKey=own?'':reportKey">
        {{ own?t('返回借位方案','Show guest plans'):t('查看不借方案','Show own teams') }}
      </button>
    </div>
    <p v-if="!own && resume && report.pool.shortfall" class="ug-warning" data-ug="short">
      {{ tf('派满还缺 {n} 只，先列可排趟次。', 'Short by {n} members for a full day. Showing feasible trips.', {n:report.pool.shortfall}) }}
    </p>
    <div class="ug-choices" role="group" :aria-label="t('选择方案','Choose a plan')">
      <button v-for="id in ['income','easy']" :key="id" type="button" :data-plan="id" :aria-pressed="selected === id" @click="selected=id">
        <span class="ug-line">
          <b><i class="ug-pick" aria-hidden="true">{{ selected===id?'✓':'' }}</i>{{ id==='income'?t('总收益优先','Yield first'):t('省操作优先','Fewer visits') }}</b>
          <span>{{ tf('{n}/{max} 趟','{n}/{max} trips',{n:plans[id].count,max:target.maxTrips}) }}</span>
        </span>
        <span v-if="goals" class="ug-totals" data-ug="totals">
          <span v-for="item in yieldsFor(plans[id].goalTotals)" :key="item.name"><b>{{ item.amount }}</b> {{ item.name }}</span>
        </span>
        <span v-else class="ug-value"><strong>{{ num(plans[id].eq) }}</strong> {{ t('预计碎片等值','est. shard value') }}</span>
        <span class="ug-duration">
          <span>{{ tf('回访 {n} 次',plans[id].visits===1?'1 visit':'{n} visits',{n:plans[id].visits}) }}</span>
          <span>{{ minutes(plans[id].minutes) }}</span>
        </span>
        <span v-if="!goals" class="ug-parts">
          <span>{{ t('真碎片','Shards') }} {{ num(plans[id].shards) }}</span>
          <span>{{ t('晶洞折价','Geode value') }} {{ num(plans[id].geodeEq) }}</span>
        </span>
      </button>
    </div>
    <div v-if="Object.keys(alternatives).length" class="ug-focus" role="group" :aria-label="t('调整收益侧重','Adjust reward focus')">
      <button v-for="id in ['balanced',...Object.keys(alternatives)]" :key="id" type="button" :data-focus="id"
        :aria-pressed="(focus??'balanced')===id" @click="preferenceKey=id==='balanced'?'':choiceKey(id)">{{ focusLabels[id] }}</button>
    </div>
    <div v-if="today" class="ug-today" data-ug="today" aria-live="polite">
      <strong>{{ tf('按计划回访，巴黎午夜前预计还可收 {n}/{total} 趟','Scheduled visits before Paris midnight · {n}/{total} trips',{n:today.count,total:today.total}) }}</strong>
      <div class="ug-totals"><span v-for="item in today.items" :key="item.name">{{ item.name }} <b>{{ item.amount }}</b></span></div>
      <template v-if="today.early">
        <strong>{{ tf('若逐趟及时领，预计共收 {n}/{total} 趟，需额外回访','With extra visits as teams finish · {n}/{total} trips in total',{n:today.early.count,total:today.total}) }}</strong>
        <div class="ug-totals" data-ug="early"><span v-for="item in today.early.items" :key="item.name">{{ item.name }} <b>{{ item.amount }}</b></span></div>
      </template>
    </div>
    <p v-if="goals" class="ug-estimate">
      {{ t('方案卡按全部收齐估算。今日可收按预计回访时间计算，实际耗时会波动。','Plan cards assume full collection. Today’s estimate uses scheduled visits. Actual durations vary.') }}
      <template v-if="goals.stones.length>0 && goals.stones.length<5">
        {{ t('保留所选进阶石，其余可碎档和真碎片只折算一次，优先换所选最高可买档。至尊不买不碎。','Keep selected stones. Shards and recycled tiers count once toward the highest selected purchasable tier. Supreme stones cannot be bought or recycled.') }}
      </template>
      <strong v-if="plan.goalTotals.excluded">{{ tf('有 {n} 趟旧记录缺少逐层分布，已保留队伍，目标收益不含这些趟次。','Excluded {n} earlier trips without floor distributions from these estimates. Their teams stay reserved.',{n:plan.goalTotals.excluded}) }}</strong>
    </p>
    <div v-if="suggestions.length" class="ug-advice" data-ug="borrow-result" aria-live="polite">
      <strong>{{ t('建议借','Borrow') }}</strong>
      <div v-for="{key,id,shiny,count} in suggestions" :key="key" class="ug-borrow-member">
        <PokemonSlot variant="avatar" size="sm" :id="id" :name="pokeName(id)" :shiny="shiny" />
        <b>{{ pokeName(id) }}</b>
        <span>{{ shiny?t('异色','Shiny'):t('普通色','Regular') }}</span>
        <b v-if="count>1" class="ug-quantity">×{{ count }}</b>
      </div>
    </div>
    <p v-else-if="borrow?.status==='budget-exhausted'" class="ug-warning" role="status">{{ t('借位比较未完成，保留原排程。','Loan comparison incomplete. Original plan kept.') }}</p>
    <p v-else-if="borrowTier!==undefined && !borrow && !own" class="ug-warning" role="status">{{ t('本次没有借位对照数据，无法判断借位收益。','Loan comparison unavailable. This result cannot show how much borrowing would help.') }}</p>
    <p v-if="!fixed && plan.conditional" class="ug-warning">{{ t('后续洞窟仅为假设，收队后请按实际洞窟续排。','Future caves are estimates. Replan with the caves revealed after collection.') }}</p>
    <template v-for="{type,start,claim,wave,trips} in groups" :key="wave??type">
      <component :is="type==='wave'||type==='current'?'section':'details'" :data-section="type">
        <h3 v-if="type==='wave'" :data-wave="wave" tabindex="-1" class="ug-section ug-wave">
          <span>{{ tf('第 {n} 波 · {count} 趟','Wave {n} · Trips {count}',{n:wave+1,count:trips.length}) }}</span>
          <small>{{ t('派出','Send') }} {{ time(start) }} · {{ t('整波收队','Collect all') }} {{ time(claim) }} {{ t('分','min') }}</small>
        </h3>
        <component v-else :is="type==='current'?'div':'summary'" class="ug-section">
          {{ names[type] }} · {{ trips.length }}
          <small v-if="type==='later'">{{ t('收队后按实际洞窟续排，暂勿派出。','Wait for collection and replan with the revealed caves.') }}</small>
        </component>
        <p v-if="type==='current' && !trips.length">{{ rows.protected.some(trip=>trip.claim>now)
          ? t('先收队，再按实际主题续排。','Collect first, then replan with the revealed caves.')
          : t('本次未排出新队伍。','No new teams were scheduled.') }}</p>
        <div class="ug-trips">
          <article v-for="trip in trips" :key="trip.order.join()" :data-trip="trip.slot">
            <header>
              <div class="ug-cave-title">
                <b><template v-if="type!=='wave' || rows.current.includes(trip)">{{ tf('坑 {n}', 'Bay {n}', {n:trip.slot+1}) }} · </template>{{ label(trip.theme) }}</b>
                <span><UndergroundTypes :types="caveTypes[trip.theme]" /></span>
              </div>
              <span v-if="type==='wave'">{{ t('预计结束','Est. finish') }} {{ time(trip.end) }} {{ t('分','min') }}</span>
              <span v-else class="ug-timing">
                <span>{{ t('派出','Send') }} {{ time(trip.start) }}</span>
                <span>{{ t('结束','End') }} {{ time(trip.end) }}</span>
                <span>{{ t('收队','Collect') }} {{ time(trip.claim) }}</span>
              </span>
            </header>
            <UndergroundTripStats :start="trip.fromFloor" :floor="trip.meanFloor" :terminal="trip.terminal"
              :minutes="trip.minutes" :value="trip.eq" />
            <div v-if="tripYield.has(trip)" class="ug-totals ug-trip-goals">
              <span v-for="item in tripYield.get(trip)" :key="item.name">{{ item.name }} <b>{{ item.amount }}</b></span>
            </div>
            <strong v-if="trip.meanFloor<=trip.fromFloor-1" class="ug-warning">{{ t('未通过起层','Starting floor not cleared') }}</strong>
            <ol :aria-label="t('编队顺序','Team slots')">
              <li v-for="(m,i) in lineup(trip)" :key="trip.order[i]" :data-member="m.index" :class="{'ug-guest':m.source==='loan'}">
                <PokemonSlot variant="card" :id="m.id" :name="pokeName(m.id)" :slot-no="i+1" :shiny="m.shiny"
                  :badge-text="m.source==='loan' ? (trip.protected?t('已借','Borrowed'):t('建议借','Borrow')) : ''" badge-tone="brand" />
                <div class="ug-training">
                  <small>Lv.{{ m.level }} · R{{ m.rank }}<template v-if="m.shiny"> · {{ t('异色图鉴','Shiny Dex') }} +{{ m.shinyBonus }}%</template></small>
                  <small><slot name="training" :member="m" /></small>
                  <strong v-if="m.source==='daycare' && type!=='protected'" class="daycare-pickup">{{ t('组队前从培育屋取回','Collect from Day Care before dispatch') }}</strong>
                  <strong v-for="bay in m.notes.drafts" :key="bay" class="daycare-pickup">{{ tf('若仍在坑 {n} 待命，先移出','If still assigned to bay {n}, remove it first',{n:bay}) }}</strong>
                  <strong v-if="m.notes.road" class="daycare-pickup">{{ t('若仍在出战，派出时需确认离队','Confirm removal if still battling') }}</strong>
                  <strong v-if="m.notes.raid" class="daycare-pickup">{{ t('派出前核对团战队伍','Check the raid lineup before dispatch') }}</strong>
                  <BoxMoveSettings :ban="m.ban" :restore="m.restore" />
                </div>
              </li>
            </ol>
            <div class="ug-trip-actions">
              <details class="ug-breakdown">
                <summary>{{ t('收益明细','Yield details') }}</summary>
                <p>{{ t('预计真碎片','Est. shards') }} {{ num(trip.shards) }} · {{ t('晶洞折价','Geode value') }} {{ num(trip.geodeEq) }} · {{ t('合计等值','Value') }} {{ num(trip.eq) }} · {{ tf('模拟 {n} 场','{n} simulations',{n:trip.trials}) }}</p>
                <p v-if="trip.changes.length && !trip.gainUnit">{{ tf('其中招式调整约增加 {n} 碎片等值','Includes an estimated gain of {n} in shard value from move changes',{n:num(trip.acceptedGain)}) }}</p>
              </details>
              <small v-if="trip.protected && trip.replay">{{ trip.replay.night?t('派出时为夜间','Sent at night'):t('派出时为白天','Sent by day') }}</small>
              <TeamSimulationLink v-if="!trip.protected || trip.replay" :request="boxTripRequest(roster(trip), trip, replay)" />
              <small v-else>{{ t('这趟旧记录缺少派出时段，无法准确带入模拟。','This earlier dispatch has no time of day recorded for replay.') }}</small>
            </div>
          </article>
        </div>
        <button v-if="type==='current' && rows.later.length" class="ug-next" type="button" data-ug="record" @click="record">
          {{ rows.current.length ? t('本轮已派出，记录并准备收队','Record this dispatch and prepare to collect') : t('登记收队和新主题','Record returns and new caves') }}
        </button>
      </component>
    </template>
  </section>
</template>

<style scoped>
.ug-plans { min-width:0; font-size:14px; line-height:1.55; color:var(--vp-c-text-1); font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.ug-line, header, .ug-trip-actions { display:flex; align-items:center; gap:5px 10px; flex-wrap:wrap; }
.ug-line, header, .ug-trip-actions { justify-content:space-between; }
.ug-heading {display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin:15px 0 10px;}
.ug-heading h3 {margin:0 !important;font-size:18px !important;}
.ug-fallback {color:var(--tone);font-size:14px;font-weight:650;min-height:36px;border-radius:8px;padding:5px 12px;border:1px solid var(--keyline);background:var(--surface);}
.ug-fallback:hover {background:var(--wash);border-color:var(--tone);}
.ug-pick {display:inline-grid;place-items:center;vertical-align:middle;border:1.5px solid var(--vp-c-text-2);width:18px;height:18px;border-radius:50%;margin-right:7px;font:normal 800 13px/1 system-ui;}
[aria-pressed=true] .ug-pick {color:white;background:var(--ink);border-color:var(--ink);}
.ug-choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.ug-choices button { display:grid; text-align:start; align-content:start;gap:6px; padding:14px 16px 10px; min-width:0; border:1px solid var(--keyline); border-radius:12px; font-size:13px; background:var(--vp-c-bg); color:var(--vp-c-text-1); }
.ug-line b, header b { font-size:15px; }
.ug-cave-title, .ug-cave-title span { display:flex; flex-wrap:wrap; align-items:center; gap:4px; }
.ug-cave-title { column-gap:9px; }
.ug-line>span {color:var(--vp-c-text-2);}
.ug-value {display:flex;align-items:baseline;gap:2px 7px;flex-wrap:wrap;color:var(--vp-c-text-2);}
.ug-value strong {font-size:26px;line-height:1.3;letter-spacing:-.025em;color:var(--vp-c-text-1);}
.ug-totals, .ug-focus {display:flex;align-items:baseline;gap:4px 14px;flex-wrap:wrap;}
.ug-totals b {font-weight:750;font-size:19px;}
.ug-trip-goals {color:var(--ug-good);padding:6px 0;font-size:13px;}
.ug-trip-goals b {font-size:15px;}
.ug-focus {margin-top:12px;gap:6px;}
.ug-focus button {border:1px solid var(--keyline);border-radius:8px;min-height:42px;padding:5px 12px;font-weight:600;}
.ug-focus [aria-pressed=true] {border-color:var(--accent);background:var(--tint);color:var(--accent);}
.ug-estimate {font-size:13px;color:var(--vp-c-text-2);}
.ug-today {margin-top:12px;padding:10px 12px;border-radius:9px;background:var(--wash);}
.ug-today b {font-size:16px;}
.ug-choices button[aria-pressed=true] strong {color:var(--accent);}
.ug-duration, .ug-parts {display:flex;gap:2px 14px;flex-wrap:wrap;}
.ug-duration {font-size:14px;font-weight:600;}
.ug-parts {border-top:1px solid var(--keyline);padding-top:7px;margin-top:3px;color:var(--vp-c-text-2);}
.ug-choices button[aria-pressed=true] { background:var(--tint); border-color:var(--accent); box-shadow:inset 0 0 0 1px var(--accent); }
.ug-choices button:hover { border-color:var(--accent); }
.ug-choices button[aria-pressed=true] b, .ug-section, .daycare-pickup { color:var(--accent); }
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
article {border:1px solid var(--keyline); padding:0 14px 10px; border-radius:12px; background:var(--pc-surface);}
header {border-radius:11px 11px 0 0;background:var(--wash);padding:10px 14px;margin:0 -14px 10px;font-size:13px;}
header b {color:var(--tone); font-size:16px;}
.ug-cave-title span :deep(.pc-type-pill) {font-size:12px;padding:2px 6px;}
.ug-trip-actions {border-top:1px solid var(--keyline);padding-top:8px;}

.ug-trips {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:14px;margin-bottom:12px;}
.ug-trips article {container:trip / inline-size;min-width:0;}
.ug-plans ol {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:0;margin:12px 0;list-style:none;}
.ug-plans li {background:var(--tint);border-radius:8px;min-width:0;margin:0;padding:7px 4px;text-align:center;}
.ug-plans li.ug-guest {box-shadow:inset 0 0 0 2px var(--accent);}
.ug-plans li :deep(.ps-card) {padding:0 2px;border:0;box-shadow:none;background:transparent;}
.ug-training {margin-top:5px;line-height:1.45;}
.ug-training :deep(.box-move-setting) {margin-inline:auto;}
li small, .daycare-pickup {display:block;font-size:13px;}
.ug-breakdown {margin:0;border:0;flex:1 1 130px;}
.ug-breakdown summary {cursor:pointer;padding:7px 0;color:var(--tone);font-weight:650;}
@container trip (max-width:410px) {
  .ug-plans ol {grid-template-columns:1fr;}
  .ug-plans li :deep(.ps-card) {display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;gap:3px;}
  .ug-plans li :deep(.ps-avatar-box) {grid-column:1;grid-row:1/4;max-width:100%;height:64px;}
  .ug-plans li :deep(.ps-card-top) {justify-content:center;}
  .ug-training {padding-inline-start:67px;}
  .ug-plans li {padding-inline:6px;}
  .ug-plans li :deep(.ps-sprite) {object-fit:contain;}
}
.ug-next { background:var(--ink); color:white; border-radius:7px; padding:10px 15px; font-weight:600; }
@container underground (max-width:690px) {
  .ug-choices { grid-template-columns:1fr; }
  .ug-choices button { padding:9px 12px; gap:4px; }
  .ug-value strong { font-size:22px; }
  .ug-advice {padding:5px 10px;gap:4px 8px;}
  .ug-choices {gap:8px;}
  .ug-parts {margin-top:1px;padding-top:5px;}
  .ug-section small { display:block; margin-inline-start:0; }
  article {padding:0 10px 10px;}
  header {padding:9px 10px;margin-inline:-10px;}
  .ug-next,.ug-trip-actions :deep(.team-sim-link),.ug-trip-actions :deep(button) {width:100%;min-height:42px;}
}
</style>
