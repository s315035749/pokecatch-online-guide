<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import data from '../../data/underground-public.json';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { caves, clock, restore, storageKey, timing, tripRequest, visibleAt } from '../utils/undergroundPublic.mjs';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import { tasteText } from '../utils/teamSimulation.mjs';
import PokemonSlot from './PokemonSlot.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import UndergroundTripStats from './UndergroundTripStats.vue';
import UndergroundPublicDay from './UndergroundPublicDay.vue';
import UndergroundTypes from './UndergroundTypes.vue';
import UndergroundMine from './UndergroundMine.vue';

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
const goalName = key => key==='growth'?t('培养','Training'):t('毕业回收','Recycling');
const armName = key => key==='A'?t('自由借位','Loans allowed'):t('全自有','Own only');

const tiers = () => t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme']);

const screen = ref(''), goal = ref('growth'), arm = ref('A'), tab = ref(0);
const now = ref(null), progress = ref(null), issue = ref(''), unsaved = ref(false), confirmReset = ref(false);
const waveHead = ref(null), picker = ref(null), overview = ref(null), routeTop = ref(null);
const keyFor = a => [goal.value,a,screen.value].join('/');
const day = computed(()=>data.days[keyFor(arm.value)]);
const plan = computed(()=>({...day.value,trips:day.value.trips.map(k=>data.trips[k])}));
const waves = computed(()=>day.value.waves.map((_,i)=>plan.value.trips.slice(2*i,2*i+2)));
const current = computed(()=>progress.value?.wave??0);
const sent = computed(()=>progress.value?.sent!=null);
const showingCurrent = computed(()=>current.value===tab.value);
const forecast = computed(()=>{
  if (!now.value || current.value===5) return null;
  const minute = now.value.minute;
  return timing(day.value.waves,current.value,progress.value?.sent??Math.max(480,minute),minute);
});

// Until four caves are known, compare all 15 openings with equal weights.
const profiles = computed(()=>['A','C'].map(key=>{
  const id=keyFor(key);
  const rows=day.value?[data.days[id]]:Object.entries(data.days)
    .filter(([k])=>k.startsWith(goal.value+'/'+key+'/')).map(([,d])=>d);
  const mean=fn=>rows.reduce((s,row)=>s+fn(row),0)/rows.length;
  const loans=rows.map(row=>row.loans);
  const low=Math.min(...loans),high=Math.max(...loans);
  return {key,id,eq:mean(r=>r.eq),shards:mean(r=>r.shards),
    minutes:mean(r=>r.waves.reduce((s,n)=>s+n,0)),loans:low===high?low:low+'–'+high};
}));

function pick(i) {
  const key=String(i);
  screen.value=screen.value.includes(key)?screen.value.replace(key,''):[...screen.value,key].sort().join('');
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
    if (value) localStorage.setItem(storageKey,JSON.stringify(value));
    else localStorage.removeItem(storageKey);
    unsaved.value=false;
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
  screen.value=''; arm.value='A'; goal.value='growth';
  clearRecord();
}
function confirmStart() {
  refresh();
  save({day:now.value.day,revision:data.revision,id:keyFor(arm.value),wave:0,sent:null,mismatch:false});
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
    const saved=restore(data,JSON.parse(localStorage.getItem(storageKey)),now.value.day);
    if (typeof saved==='string') issue.value=saved;
    else if (saved) {
      [goal.value,arm.value,screen.value]=saved.id.split('/');
      progress.value=saved;
      tab.value=Math.min(saved.wave,4);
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
      <div class="pc-seg ud-goals" role="group" :aria-label="t('派队目标','Dispatch goal')">
        <button v-for="mode in ['growth','salvage']" :key="mode" type="button" class="pc-seg-btn"
          :aria-pressed="goal===mode" :class="{ active: goal===mode }" @click="goal=mode">{{ goalName(mode) }}</button>
      </div>
      <div class="ud-scene">
        <div>
          <strong>{{ t('毕业阵容','Endgame teams') }} · {{ armName(arm) }}</strong>
          <p>{{ t('需 4 坑全空 · 今日还剩 10 趟','Requires 4 empty bays · 10 trips left') }}</p>
          <span>{{ t('最高起层 F150 · Lv.100 R5 · 各区异色图鉴 +20%','Start up to F150 · Lv.100 R5 · +20% regional Shiny bonus') }}</span>
        </div>
        <UndergroundMine />
      </div>
      <div class="ud-step">
        <div class="ud-head">
          <h3 ref="picker" tabindex="-1"><i aria-hidden="true">1</i>{{ t('选出首屏的 4 个洞窟','Pick 4 opening caves') }}</h3>
          <span class="ud-count" aria-live="polite">{{ screen.length }} / 4</span>
        </div>
        <p class="ud-rule">{{ t('按洞名选择，顺序不限。再点一次可取消。','Match by name in any order. Tap again to remove.') }}</p>
        <div class="ud-caves" role="group" :aria-label="t('首屏洞窟','Opening caves')">
          <button v-for="(key,i) in caves" :key="key" type="button" :aria-pressed="screen.includes(i)"
            :class="{ 'ud-selected':screen.includes(i) }" :disabled="!screen.includes(i) && screen.length===4" @click="pick(i)">
            <span class="ud-check" aria-hidden="true">{{ screen.includes(i)?'✓':'' }}</span>
            <b>{{ cave(key) }}</b>
            <span class="ud-types"><UndergroundTypes :types="caveTypes[key]" /></span>
          </button>
        </div>
      </div>
      <div class="ud-step">
        <h3><i aria-hidden="true">2</i>{{ t('选择全天方案','Choose a daily plan') }}</h3>
        <p class="ud-rule" aria-live="polite">{{ day ? t('收益与耗时已按所选四洞更新。','Yield and time reflect your four caves.') : t('当前为 15 种开局均值，选齐四洞后更新。','Averages across 15 openings. Pick four caves for your estimates.') }}</p>
        <div class="ud-profiles" role="group" :aria-label="t('派队方案','Dispatch profile')">
          <button v-for="p in profiles" :key="p.key" :data-plan="day?p.id:null" type="button"
            :aria-pressed="arm===p.key" :class="{ 'ud-selected': arm===p.key }" @click="arm=p.key">
            <span class="ud-plan-title">
              <span class="ud-check" aria-hidden="true">{{ arm===p.key?'✓':'' }}</span>
              <b>{{ armName(p.key) }}</b>
              <span v-if="p.loans">{{ tf('借 {n} 只','{n} loans',{n:p.loans}) }}</span>
              <span>{{ t('5 波','5 waves') }} · {{ minutes(p.minutes) }}</span>
            </span>
            <span class="ud-yield"><strong>{{ number(p.eq) }}</strong> {{ t('碎片等值','shard value') }}
              <span>{{ t('真碎片','Shards') }} {{ number(p.shards,2) }}</span>
            </span>
          </button>
        </div>
        <p class="ud-rule">{{ goal==='growth'?t('晶洞按培养价值折算','Geodes valued for training'):t('按回收折算，至尊晶洞不计价','Recycling excludes Supreme Geodes') }} · {{ t('借位按 80 点亲密度估算','Loans assume 80 friendship') }}</p>
        <button class="ud-primary" type="button" :disabled="!day" @click="confirmStart">
          {{ day?t('查看第 1 波怎么派 →','Show wave 1 →'):tf('还需选 {n} 个洞窟',screen.length===3?'Pick 1 more cave':'Pick {n} more caves',{n:4-screen.length}) }}
        </button>
      </div>
    </div>

    <div v-else class="ud-result">
      <div class="ud-today" ref="routeTop" tabindex="-1">
        <div class="ud-head">
          <strong>{{ goalName(goal) }} · {{ armName(arm) }}
            <template v-if="day.loans"> · {{ tf('借 {n} 只','{n} loans',{n:day.loans}) }}</template>
          </strong>
          <span>{{ t('共 5 波','5 waves') }} · {{ minutes(day.waves.reduce((sum,n)=>sum+n)) }}</span>
        </div>
        <div class="ud-yield"><strong>{{ number(day.eq) }}</strong> {{ t('全天碎片等值','daily shard value') }}
          <span>{{ t('真碎片','Shards') }} {{ number(day.shards,2) }}</span>
        </div>
        <small>{{ t('含晶洞折价','Includes geode value') }} · {{ tf('每队 {n} 场','{n} runs per team',{n:number(data.runs)}) }} · v{{ data.version }}</small>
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
          <article v-for="(trip,j) in waves[tab]" :key="trip.theme" class="ud-team">
            <h4>
              <span>{{ cave(trip.theme) }}</span>
              <span class="ud-types"><UndergroundTypes :types="caveTypes[trip.theme]" /></span>
              <small>{{ tf('第 {n} 队','Team {n}',{n:tab*2+j+1}) }}</small>
            </h4>
            <UndergroundTripStats :start="trip.fromFloor" :floor="trip.floor" :minutes="trip.minutes" :value="trip.eq" />
            <div class="ud-members" :aria-label="t('编队顺序','Team slots')">
              <PokemonSlot v-for="(code,i) in trip.ids" :key="i" variant="card" :id="Math.abs(code)" :slot-no="i+1"
                :name="pokeName(Math.abs(code))" :shiny="code>0" :sub-text="tasteText(data.members[code],stat)"
                :badge-text="i===trip.guest?t('借入','Guest'):''" badge-tone="brand" />
            </div>
            <div class="ud-replay">
              <details>
                <summary>{{ t('收益明细','Rewards') }}</summary>
                <p>{{ t('真碎片','Shards') }} {{ number(trip.shards,1) }} · {{ t('晶洞折价','Geode value') }} {{ number(trip.geodeEq,1) }}</p>
                <span v-for="(g,index) in trip.geodes" :key="index">{{ tiers()[index] }} {{ number(g,2) }} </span>
              </details>
              <TeamSimulationLink :request="tripRequest(data.members,trip)" />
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
        <button v-if="!current && !sent" @click="clearRecord">{{ t('修改全天方案','Change daily plan') }}</button>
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

<style scoped>
.ud-routing {
  container:dispatch / inline-size;min-width:0;font-size:14px;line-height:1.55;
  font-variant-numeric:tabular-nums;overflow-wrap:anywhere;
}
.ud-routing h3, .ud-routing h4 {margin:0 !important;color:var(--vp-c-text-1);font-size:17px !important;line-height:1.4;}
.ud-today,.ud-routing h3,.ud-supplement summary {scroll-margin-top:135px;}
.ud-routing p {margin:7px 0;line-height:1.55;}
.ud-head,.ud-actions,.ud-team h4,.ud-progress,.ud-plan-title,.ud-yield {display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;}
.ud-head,.ud-team h4 {justify-content:space-between;}
.ud-rule,.ud-team h4 small,.ud-count {color:var(--vp-c-text-2);font-size:13px;}
.ud-head .ud-count {color:var(--accent);font-weight:700;}
.ud-routing button {padding:8px 12px;min-height:42px;border:1px solid var(--keyline);border-radius:8px;background:var(--pc-surface);line-height:1.4;cursor:pointer;}
.ud-routing :is(button,summary):focus-visible {outline:3px solid var(--accent);outline-offset:2px;}
.ud-routing button:hover:not(:disabled) {border-color:var(--accent);background:var(--tint);}
.ud-routing button.ud-selected {background:var(--tint);border-color:var(--accent);color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);}
.ud-routing .ud-primary,.ud-routing .ud-primary:hover:not(:disabled) {background:var(--ink);color:white;box-shadow:inset 0 -3px var(--stamp);border-color:var(--ink);font-weight:700;min-height:46px;}
.ud-routing .ud-primary:hover:not(:disabled) {background:var(--stamp);}
.ud-routing button:disabled {background:var(--vp-c-bg-soft);color:var(--vp-c-text-2);box-shadow:none;border-color:var(--pc-border);cursor:not-allowed;}
.ud-scene,.ud-today {position:relative;isolation:isolate;border-radius:12px;padding:17px 21px;color:white;background:linear-gradient(115deg,#102945,#16476a);overflow:hidden;}
.ud-scene svg {position:absolute;inset:0 0 0 auto;height:100%;width:46%;z-index:-1;mask-image:linear-gradient(90deg,transparent,#000 42%);}
.ud-scene strong {font-size:21px;line-height:1.25;color:white;}
.ud-scene p {margin:3px 0;font-weight:600;}
.ud-scene span,.ud-today small {font-size:13px;color:#c8e8fe;}
.ud-selector {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;}
.ud-scene {grid-column:1/-1;}
.ud-step,.ud-team {background:var(--pc-surface);border:1px solid var(--keyline);border-radius:12px;min-width:0;}
.ud-step {padding:17px;display:flex;flex-direction:column;}
.ud-step h3 i {display:inline-grid;place-items:center;min-width:24px;min-height:24px;font-weight:700;font-size:14px;font-style:normal;color:white;background:var(--ink);border-radius:7px;margin-inline-end:9px;}
.ud-caves,.ud-profiles,.ud-team-grid {display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr));}
.ud-caves {flex:1;align-content:stretch;margin-top:6px;}
.ud-caves button {display:grid;grid-template-columns:auto minmax(0,1fr);align-content:center;align-items:center;gap:6px 9px;text-align:left;}
.ud-check {flex:none;display:inline-grid;place-items:center;border:1.5px solid var(--vp-c-text-2);border-radius:50%;width:18px;height:18px;font-size:13px;font-weight:900;}
.ud-selected .ud-check {border-color:var(--ink);background:var(--ink);color:white;}
.ud-types {display:flex;gap:4px;flex-wrap:wrap;}
.ud-caves .ud-types {grid-column:2;}
.ud-types :deep(.pc-type-pill) {font-size:12px;padding:2px 6px;}
.ud-profiles {grid-template-columns:minmax(0,1fr);gap:8px;margin:6px 0 2px;}
.ud-profiles button {display:grid;gap:4px;text-align:left;padding:10px 14px;}
.ud-plan-title {font-size:15px;}
.ud-plan-title>span:last-child,.ud-yield>span {margin-inline-start:auto;font-size:13px;color:var(--vp-c-text-2);}
.ud-yield {font-size:13px;align-items:baseline;gap:2px 7px;}
.ud-yield strong {color:inherit;font-size:24px;line-height:1.2;letter-spacing:-.03em;}
.ud-profiles .ud-yield {margin-inline-start:28px;}
.ud-step .ud-primary {margin-top:auto;}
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
.ud-members :deep(.ps-sub) {white-space:normal;line-height:1.45;font-size:13px;}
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
@container dispatch (max-width:920px){
  .ud-selector {grid-template-columns:minmax(0,1fr);gap:12px;}
  .ud-caves {grid-template-columns:repeat(3,minmax(0,1fr));}
  .ud-profiles {grid-template-columns:repeat(2,minmax(0,1fr));}
}
@container dispatch (max-width:720px){
  .ud-caves {grid-template-columns:repeat(2,minmax(0,1fr));}
  .ud-profiles {grid-template-columns:minmax(0,1fr);}
  .ud-step {padding:12px;}
  .ud-scene,.ud-today {padding:14px;}
  .ud-scene svg {width:52%;height:100%;opacity:.55;mask-image:linear-gradient(90deg,transparent 20%,#000);}
  .ud-scene strong {font-size:18px;}
  .ud-routing .ud-primary {width:100%;}
  .ud-overview li {grid-template-columns:minmax(0,1fr) auto;}
  .ud-overview li span:first-of-type {grid-area:2/1/3/-1;}
}
@container dispatch (max-width:490px){
  .ud-selector {gap:16px;}
  .ud-step {padding:0;border:0;background:transparent;}
  .ud-step h3 {font-size:16px !important;}
  .ud-scene svg {width:100%;mask-image:linear-gradient(90deg,transparent 50%,#000 85%);transform:translateX(21%);opacity:.42;}
  .ud-step .ud-head {gap:4px;}
  .ud-step .ud-head h3 {flex:1;}
  .ud-step .ud-head .ud-count {white-space:nowrap;}
  .ud-step .ud-head h3 i {margin-right:6px;}
  .ud-caves {gap:7px;}
  .ud-caves button {font-size:13px;padding:9px 7px;gap:6px;align-content:start;}
  .ud-caves .ud-types {grid-column:1/-1;gap:3px;}
  .ud-types :deep(.pc-type-pill) {padding-inline:4px;}
  .ud-profiles button {padding:10px;}
  .ud-profiles .ud-yield {margin:0;}
  .ud-progress {gap:8px;}
  .ud-track {order:3;flex:1 0 100%;}
  .ud-replay :deep(.team-sim-link),.ud-replay :deep(button) {width:100%;}
}
.ud-goals { grid-column:1/-1; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); padding:4px; border-radius:10px; background:var(--ug-wash); border:1px solid var(--keyline); }
.ud-goals button { border:0; background:transparent; padding:6px; font-weight:600; }
.ud-goals button.active { color:white; background:var(--ink); }
.ud-replay details { min-width:0; max-width:100%; font-size:13px; }
.ud-replay summary { cursor:pointer; color:var(--accent); font-weight:650; }
.ud-today,.ud-step h3 { scroll-margin-top:135px; }
.ud-track [aria-current]:not([aria-pressed="true"]) { outline:2px solid var(--accent); }
</style>
