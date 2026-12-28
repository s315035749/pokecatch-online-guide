<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import data from '../../data/underground-public.json';
import ranges from '../../data/underground-floor-ranges.json';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { caves, clock, restore, storageKey, timing, tripRequest, visibleAt, routes, publicDay, tripOf, selection, goalFromMask, maskFor } from '../utils/undergroundPublic.mjs';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import { tasteText } from '../utils/teamSimulation.mjs';
import PokemonSlot from './PokemonSlot.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import UndergroundTripStats from './UndergroundTripStats.vue';
import UndergroundPublicDay from './UndergroundPublicDay.vue';
import UndergroundTypes from './UndergroundTypes.vue';
import UndergroundPublicGoals from './UndergroundPublicGoals.vue';
import UndergroundPublicYield from './UndergroundPublicYield.vue';
import UndergroundMine from './UndergroundMine.vue';
import UndergroundCaveSelect from './UndergroundCaveSelect.vue';

const { t, tf, pokeName, isEn } = useLocale();
const { trUgTheme } = useDomainI18n();
const cave = key => trUgTheme(caveNames[key]);
const stat = k => ({atk:t('物攻','Atk'),spa:t('特攻','SpA'),spd:t('特防','SpD'),def:t('物防','Def'),spe:t('速度','Spe')})[k];
const number = (n,d=0) => n.toLocaleString(isEn.value?'en-US':'zh-CN',{maximumFractionDigits:d});
const minutes = n => {
  const m = Math.ceil(n);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return tf('{m} 分钟', '{m} min', { m });
  return tf('{h} 小时 {m} 分', '{h}h {m}m', { h, m: String(r).padStart(2, '0') });
};
const two = n => String(n).padStart(2,'0');
function time(n) {
  const m = Math.floor(n);
  return (m>=1440?t('次日 ','+1d '):'')+two(Math.floor(m/60)%24)+':'+two(m%60);
}
const priority = i => [t('兼顾两项','Balanced'),t('侧重进阶石','Favor gems'),t('侧重糖果','Favor candy')][i];
const armName = key => key==='A'?t('自由借位','Loans allowed'):t('全自有','Own only');

const tiers = () => t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme']);

const goal = ref(goalFromMask(31)), side = ref(0), arm = ref('A'), tab = ref(0);
// Bay order belongs to the player. Only the lookup key is sorted.
const bays = ref(Array(4).fill(''));
const openingKey = rows => rows.filter(Boolean).map(key=>caves.indexOf(key)).sort().join('');
const screen = computed(()=>openingKey(bays.value));
const draftKey = storageKey + ':bays';
function validBays(rows) {
  return Array.isArray(rows) && rows.length===4 &&
    rows.every((k,i)=>k==='' || (caves.includes(k) && rows.indexOf(k)===i));
}
const now = ref(null), progress = ref(null), issue = ref(''), unsaved = ref(false), confirmReset = ref(false);
const waveHead = ref(null), picker = ref(null), overview = ref(null), routeTop = ref(null);
const mask = computed(()=>maskFor(goal.value));
const openings = [...new Set(Object.values(data.days).map(row=>row.screen))];
const chosen = (a,s,focus=0)=>publicDay(data,mask.value,a,s,focus);
const mixed = computed(()=>goal.value.candy && goal.value.stones.length>0);
const screens = computed(()=>screen.value.length===4 ? [screen.value] : openings);
// Only separate schedules supplied for this target and profile can be selected.
const options = computed(()=>mixed.value ? [0,1,2].map(i=>({
  side:i,
  available:screens.value.some(s=>routes(data,mask.value,arm.value,s)[i]!=null),
  day:chosen(arm.value,screen.value,i)
})) : []);
const applied = computed(()=>options.value[side.value]?.available ? side.value : 0);
const day = computed(()=>chosen(arm.value,screen.value,applied.value));
const plan = computed(()=>({...day.value,trips:day.value.trips.map(k=>tripOf(data,k))}));
const waves = computed(()=>day.value.waves.map((_,i)=>plan.value.trips.slice(2*i,2*i+2)));
const activeTeams = computed(()=>waves.value[tab.value].map(trip=>{
  const request=tripRequest(data.members,trip);
  const cards=request.team.map((member,i)=>{
    const taste=tasteText(member,stat);
    const subText=[
      member.shiny && t('异色图鉴','Shiny Dex')+' +'+member.shinyBonus+'%',
      taste && t('口味','Taste')+' '+taste
    ].filter(Boolean).join('\n');
    return {id:member.id,shiny:member.shiny,name:pokeName(member.id),subText,
      badgeText:i===trip.guest?t('借入','Guest'):''};
  });
  return {trip,request,cards};
}));
const current = computed(()=>progress.value?.wave??0);
const sent = computed(()=>progress.value?.sent!=null);
const showingCurrent = computed(()=>current.value===tab.value);
const forecast = computed(()=>{
  if (!now.value || current.value===5) return null;
  const minute = now.value.minute;
  return timing(day.value.waves,current.value,progress.value?.sent??Math.max(480,minute),minute);
});

// Until four caves are known, compare all 15 openings with equal weights.
const profiles = computed(()=>mask.value?['A','C'].map(key=>{
  const rows=screens.value.map(s=>chosen(key,s,side.value) ?? chosen(key,s));
  const mean=fn=>rows.reduce((s,row)=>s+fn(row),0)/rows.length;
  const loans=rows.map(row=>row.loans);
  const low=Math.min(...loans),high=Math.max(...loans);
  const focus=day.value && routes(data,mask.value,key,screen.value)[side.value]!=null ? side.value : 0;
  return {key,id:day.value?rows[0].id:null,focus,
    paid:{shards:mean(r=>r.paid.shards),geodes:tiers().map((_,i)=>mean(r=>r.paid.geodes[i])),
      candy:goal.value.candy?mean(r=>r.paid.candy):0},
    risk:rows.some(r=>r.late>0),minutes:mean(r=>r.waves.reduce((s,n)=>s+n,0)),loans:low===high?low:low+'–'+high};
}):[]);

function changeGoal(next) {
  if (progress.value) return;
  goal.value=next;
  if (!mixed.value) side.value=0;
}
function changeArm(next) {
  if (progress.value || next===arm.value) return;
  arm.value=next;
}
function pick(i,key) {
  if (progress.value) return;
  bays.value[i]=key;
  rememberBays();
}
function rememberBays() {
  try {
    if (progress.value || !screen.value) sessionStorage.removeItem(draftKey);
    else sessionStorage.setItem(draftKey,[clock().day,...bays.value].join('/'));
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
function refresh() {
  now.value=clock();
  if (progress.value && progress.value.day!==now.value.day) issue.value='expired';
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
  save(null);
  issue.value=''; confirmReset.value=false;
  tab.value=0;
  focus(picker);
}
function reset() {
  bays.value.fill(''); arm.value='A'; goal.value=goalFromMask(31); side.value=0;
  clearRecord();
}
function confirmStart() {
  if (!day.value || progress.value) return;
  refresh();
  save({day:now.value.day,revision:data.revision,id:day.value.id,wave:0,sent:null,mismatch:false});
  focus(routeTop);
}
function setWave(wave) {
  refresh();
  if (issue.value) return;
  save({...progress.value,wave,sent:null,mismatch:false});
  viewWave(Math.min(wave,4));
}
let interval;
onMounted(()=>{
  refresh();
  try {
    const record=JSON.parse(localStorage.getItem(storageKey));
    const saved=restore(data,record,now.value.day);
    if (typeof saved==='string') issue.value=saved;
    else if (saved) {
      const restored=selection(data,saved.id);
      goal.value=restored.goal;
      arm.value=restored.arm;
      bays.value=validBays(record.bays) && openingKey(record.bays)===restored.screen
        ? record.bays : Array.from(restored.screen,i=>caves[i]);
      side.value=restored.side;
      progress.value=saved;
      tab.value=Math.min(saved.wave,4);
    } else {
      const [date,...draft]=(sessionStorage.getItem(draftKey) || '').split('/');
      if (date===now.value.day && validBays(draft)) bays.value=draft;
    }
  } catch (e) {
    if (e instanceof SyntaxError) issue.value='mismatch';
    else if (e instanceof DOMException) unsaved.value=true;
    else throw e;
  }
  interval=setInterval(refresh,15000);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
});
onUnmounted(()=>{
  clearInterval(interval);
  window.removeEventListener('focus',refresh);
  document.removeEventListener('visibilitychange',refresh);
});
</script>

<template>
  <section class="ud-routing" :aria-label="t('地下通道日常派队', 'Underground daily dispatch')">
    <p v-if="unsaved" role="alert">{{ t('本机无法保存进度，请自行记下波次。','Progress cannot be saved here. Note your wave before leaving.') }}</p>
    <div v-if="issue" class="notice" role="alert">
      <strong>{{ issue==='expired'?t('巴黎已过午夜，旧排班已停用。','A new Paris day has started. The old schedule is closed.'):t('保存的进度与当前排班不符，已暂停。','Saved progress does not match this schedule. Dispatch paused.') }}</strong>
      <p>{{ t('先检查在途队伍。四坑空闲、还剩 10 趟时才能重新选洞。','Check active teams first. Start again only with four idle bays and all ten trips left.') }}</p>
      <button class="ud-primary" @click="reset">{{ t('清除记录并重选','Clear saved day') }}</button>
    </div>

    <div v-else-if="!progress" class="ud-selector">
      <div class="ud-scene">
        <div>
          <strong>{{ t('毕业阵容','Endgame teams') }} · {{ armName(arm) }}</strong>
          <p>{{ t('需 4 坑全空 · 今日还剩 10 趟','Requires 4 empty bays · 10 trips left') }}</p>
          <span>{{ t('最高起层 F150 · Lv.100 R5 · 各区异色图鉴 +20%','Start up to F150 · Lv.100 R5 · +20% regional Shiny bonus') }}</span>
        </div>
        <UndergroundMine />
      </div>
      <UndergroundPublicGoals :goal="goal" @change="changeGoal" />
      <div v-if="mixed" class="ud-choices" role="group" :aria-label="t('收益侧重','Reward priority')">
        <div class="ud-focus-title">
          <strong>{{ t('收益侧重','Reward priority') }}</strong>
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
            <small v-else-if="day">{{ t('无单独方案','No separate plan') }}</small>
          </button>
        </div>
        <p v-if="side!==applied" role="status">{{ tf('本组合没有单独的「{focus}」方案，当前兼顾两项。','No separate “{focus}” plan here. Using Balanced.',{focus:priority(side)}) }}</p>
      </div>
      <div class="ud-step">
        <div class="ud-head">
          <h3 ref="picker" tabindex="-1"><i aria-hidden="true">1</i>{{ t('选出首屏的 4 个洞窟','Pick 4 opening caves') }}</h3>
          <span class="ud-count" aria-live="polite">{{ screen.length }} / 4</span>
        </div>
        <div class="ud-caves" role="group" :aria-label="t('首屏洞窟','Opening caves')">
          <UndergroundCaveSelect v-for="(theme,i) in bays" :key="i" :bay="i" :opening="bays"
            :label="tf('坑 {n}', 'Bay {n}', {n:i+1})" :model-value="theme" @update:model-value="pick(i,$event)" />
        </div>
      </div>
      <div class="ud-step">
        <h3><i aria-hidden="true">2</i>{{ t('选择全天方案','Choose a daily plan') }}</h3>
        <p v-if="mask" class="ud-rule" aria-live="polite">
          {{ day ? t('收益与耗时已按所选四洞更新。','Yield and time reflect your four caves.') : t('当前为 15 种开局均值，选齐四洞后更新。','Averages across 15 openings. Pick four caves for your estimates.') }}
          {{ !day && side ? t('无单独方案的开局按兼顾两项估算。','Openings without a separate plan use Balanced.') : '' }}
        </p>
        <div v-if="mask" class="ud-profiles" role="group" :aria-label="t('派队方案','Dispatch profile')">
          <button v-for="p in profiles" :key="p.key" :data-plan="day?p.id:null" type="button"
            :aria-pressed="arm===p.key" :class="{ 'ud-selected': arm===p.key }" @click="changeArm(p.key)">
            <span class="ud-plan-title">
              <span class="ud-check" aria-hidden="true">{{ arm===p.key?'✓':'' }}</span>
              <b>{{ armName(p.key) }}<template v-if="day && mixed"> · {{ priority(p.focus) }}</template></b>
              <span v-if="p.loans">{{ tf('借 {n} 只','{n} loans',{n:p.loans}) }}</span>
              <span>{{ t('5 波','5 waves') }} · {{ minutes(p.minutes) }}</span>
            </span>
            <UndergroundPublicYield :goal="goal" :loot="p.paid" />
            <span v-if="p.risk" class="ud-risk">{{ t('部分排程可能跨日，已扣除迟收波次。','Some runs cross midnight. Late waves excluded.') }}</span>
          </button>
        </div>
        <p v-if="mask" class="ud-rule" data-loan-rewards>
          {{ t('按巴黎 08:00 出发，计入午夜前可收的奖励。','Estimates count rewards claimed before midnight from an 08:00 Paris start.') }}
          <template v-if="!goal.candy && goal.stones.length===1 && goal.stones[0]===4">{{ t('亲密度不增加至尊掉落。借员可以帮助队伍挑战更高层。','Friendship does not boost Supreme drops. Guests can help by clearing more high floors.') }}</template>
          <template v-else-if="goal.candy && goal.stones.every(i=>i===4)">{{ t('借位趟按 80 点亲密度计算，神奇糖果 +15%，晶洞不加成。','At 80 friendship, trips with a guest earn 15% more Rare Candy. Geodes are unaffected.') }}</template>
          <template v-else-if="goal.candy">{{ t('借位趟按 80 点亲密度计算，直接掉落的碎片和神奇糖果 +15%，晶洞不加成。','At 80 friendship, trips with a guest earn 15% more shard drops and Rare Candy. Geodes are unaffected.') }}</template>
          <template v-else>{{ t('借位趟按 80 点亲密度计算，直接掉落的碎片 +15%，晶洞不加成。','At 80 friendship, trips with a guest earn 15% more shard drops. Geodes are unaffected.') }}</template>
        </p>
        <button class="ud-primary" type="button" :disabled="!day" @click="confirmStart">
          {{ !mask?t('至少选择一项奖励','Choose a reward'):day?t('查看第 1 波怎么派 →','Show wave 1 →'):tf('还需选 {n} 个洞窟',screen.length===3?'Pick 1 more cave':'Pick {n} more caves',{n:4-screen.length}) }}
        </button>
      </div>
    </div>

    <div v-else class="ud-result">
      <div class="ud-today" ref="routeTop" tabindex="-1">
        <div class="ud-head">
          <strong>{{ armName(arm) }}<template v-if="mixed"> · {{ priority(applied) }}</template>
            <template v-if="day.loans"> · {{ tf('借 {n} 只','{n} loans',{n:day.loans}) }}</template>
          </strong>
          <span>{{ t('共 5 波','5 waves') }} · {{ minutes(day.waves.reduce((sum,n)=>sum+n)) }}</span>
        </div>
        <div class="ud-income">
          <small>{{ t('巴黎 08:00 出发 · 预计当日可收','08:00 Paris start · Est. by midnight') }}</small>
          <UndergroundPublicYield :goal="goal" :loot="day.paid" />
          <template v-if="day.late">
            <small>{{ t('可能跨日 · 领完十趟合计','Overnight risk · All ten trips') }}</small>
            <UndergroundPublicYield compact :goal="goal" :loot="day" />
          </template>
        </div>
        <small>{{ tf('每队 {n} 场','{n} runs per team',{n:number(day.runs)}) }} · v{{ data.version }}</small>
      </div>
      <div class="ud-progress">
        <strong aria-live="polite">{{ tf('已领 {r}/10 趟','{r}/10 trips collected',{r:current*2}) }}</strong>
        <div class="ud-track" :aria-label="t('派队进度','Dispatch progress')">
          <button v-for="(_,i) in waves" :key="i" :class="{recorded:i<current}" :aria-pressed="tab===i"
            :aria-current="i===current?'step':undefined" :aria-label="tf('第 {n} 波','Wave {n}',{n:i+1})" @click="viewWave(i)">
            {{ i<current?'✓':i+1 }}
          </button>
        </div>
        <button type="button" class="ud-overview-link" @click="openOverview">{{ t('查看全部波次','All waves') }} ↓</button>
      </div>
      <div class="ud-wave" :key="tab">
        <div class="ud-head">
          <h3 ref="waveHead" tabindex="-1">
            {{ tf('第 {n} 波','Wave {n}',{n:tab+1}) }} ·
            {{ tab<current?t('已收齐','Collected'):showingCurrent?(sent?t('已派出','Dispatched'):t('现在派','Dispatch now')):t('预览','Preview') }}
          </h3>
        </div>
        <p class="ud-rule">{{ t('本波四洞','Check caves') }} · {{ visibleAt(plan,tab).map(cave).join(' / ') }}</p>
        <template v-if="showingCurrent">
          <p><strong>{{ t('按编号编队 · 自动首发与替换 · 招式全开','Use numbered slots · Automatic lead and switching · All moves enabled') }}</strong></p>
          <p class="ud-warning">{{ t('两队都结束后按派出顺序收齐，再派下一波。','Wait for both teams, collect in dispatch order, then send the next wave.') }}</p>
          <p v-if="forecast.lateStart || forecast.overnight" class="ud-warning" role="status">
            {{ forecast.overnight?t('收队可能跨日，影响次日借位。','Overnight collection may affect loans tomorrow.'):t('20:00 后仍可派遣，注意午夜前收齐。','You can dispatch after 20:00. Collect before midnight.') }}
          </p>
        </template>
        <div class="ud-team-grid">
          <article v-for="({trip,request,cards},j) in activeTeams" :key="trip.theme" class="ud-team">
            <h4>
              <span>{{ cave(trip.theme) }}</span>
              <span class="ud-types"><UndergroundTypes :types="caveTypes[trip.theme]" /></span>
              <small>{{ tf('第 {n} 队','Team {n}',{n:tab*2+j+1}) }}</small>
            </h4>
            <UndergroundTripStats :start="trip.fromFloor" :floor="trip.floor" :distribution="ranges.byTrip[day.trips[tab*2+j]]"
              :minutes="trip.minutes" :value="trip.eq" />
            <div v-if="mask!==31" class="ud-target-trip"><UndergroundPublicYield compact :goal="goal" :loot="trip" /></div>
            <div class="ud-members" :aria-label="t('编队顺序','Team slots')">
              <PokemonSlot v-for="(card,i) in cards" :key="i" variant="card" :slot-no="i+1"
                v-bind="card" badge-tone="brand" />
            </div>
            <div class="ud-replay">
              <details>
                <summary>{{ t('收益明细','Rewards') }}</summary>
                <p>{{ t('真碎片','Shards') }} {{ number(trip.shards,1) }} · {{ t('晶洞折价','Geode value') }} {{ number(trip.geodeEq,1) }}</p>
                <span v-for="(g,index) in trip.geodes" :key="index">{{ tiers()[index] }} {{ number(g,2) }} </span>
              </details>
              <TeamSimulationLink :request="request" />
            </div>
          </article>
        </div>
        <div class="ud-actions">
          <button v-if="current===5" disabled>{{ t('今日 10 趟已全部记录','All ten trips recorded') }}</button>
          <button v-else-if="!showingCurrent" class="ud-primary" @click="viewWave(current)">{{ t('回当前波','Current wave') }}</button>
          <button v-else class="ud-primary" @click="setWave(current+1)">
            {{ current===4?t('本波领完，完成今日 10 趟','Wave collected · Finish all ten trips'):t('本波全部领完，查看下一波','Wave collected · Show next wave') }}
          </button>
        </div>
      </div>
      <div class="ud-actions ud-utilities">
        <button v-if="current && !sent" @click="setWave(current-1)">{{ t('撤销上一波记录','Undo last wave record') }}</button>
        <button v-if="!current && !sent" @click="clearRecord">{{ t('尚未派队，修改方案','Change plan before dispatch') }}</button>
        <button v-if="!confirmReset" @click="confirmReset=true">{{ t('清除本页记录','Clear this page’s record') }}</button>
      </div>
      <div v-if="confirmReset" class="ud-reset">
        <p>{{ t('清除记录不会退回游戏次数。只有四坑全空且还剩 10 趟时才重开。','Clearing only affects this page. Restart only with four idle bays and ten trips left.') }}</p>
        <div class="ud-actions"><button @click="reset">{{ t('确认清除','Clear record') }}</button><button @click="confirmReset=false">{{ t('取消','Cancel') }}</button></div>
      </div>
      <div class="ud-supplement">
        <details ref="overview">
          <summary>{{ t('查看今天的全部波次','See all waves for today') }}</summary>
          <p>{{ t('首屏洞窟','Opening caves') }} · {{ visibleAt(plan,0).map(cave).join(' / ') }}</p>
          <ol class="ud-overview">
            <li v-for="(wave,i) in waves" :key="i" :aria-current="i===current?'step':undefined">
              <button @click="viewWave(i)">{{ tf('第 {n} 波','Wave {n}',{n:i+1}) }}</button>
              <span>{{ wave.map(trip=>cave(trip.theme)).join(' / ') }}</span>
              <span>{{ i<current?t('已收齐','Collected'):time(forecast.times[i].at) }}</span>
            </li>
          </ol>
        </details>
        <UndergroundPublicDay :day="day" :goal="goal" :key="progress.id" />
      </div>
    </div>
  </section>
</template>

<style scoped src="./undergroundOpening.css"></style>
<style scoped>
.ud-today .ud-head strong,.ud-today .ud-yield strong {color:white;}
.ud-today .ud-head {font-size:16px;font-weight:650;}
.ud-today .ud-yield {margin-block:5px;}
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
.ud-members :deep(.ps-sub) {white-space:pre-line;line-height:1.35;font-size:13px;text-wrap:balance;}
@container trip (max-width:410px) {
  .ud-members {grid-template-columns:1fr;}
  .ud-members :deep(.ps-card) {display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;gap:3px;}
  .ud-members :deep(.ps-avatar-box) {grid-column:1;grid-row:1/5;}
  .ud-members :deep(.ps-card-top) {justify-content:center;}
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
.ud-target-trip {margin:0 12px;color:var(--ug-good);}
.ud-replay details { min-width:0; max-width:100%; font-size:13px; }
.ud-replay summary { cursor:pointer; color:var(--accent); font-weight:650; }
.ud-today,.ud-step h3 { scroll-margin-top:135px; }
.ud-track [aria-current]:not([aria-pressed="true"]) { outline:2px solid var(--accent); }
</style>
