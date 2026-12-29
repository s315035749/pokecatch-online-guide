<script>
// Expand the public records once, independently of the selected boss or tab.
import { reviewedTable } from '../utils/eliteCards.mjs';
import localGame from '../../data/local-game-version.json';
import baseTable from '../../data/elite-cards.json';
import measured from '../../data/elite-measured.json';
import { measuredTable } from '../utils/eliteMeasured.mjs';
const data=reviewedTable(measuredTable(baseTable,measured),localGame.gameVersion)??{schema:'elite-cards-pending',plans:{small:{}}};
</script>

<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { stageId } from '../utils/eliteCore.mjs';
import { cardsFor, replayAvailable, alternatives } from '../utils/eliteCards.mjs';
import { trainingList, fullTraining, trainingChanges } from '../utils/eliteTraining.mjs';
import { moveName } from './BoxMoveSettings.vue';
import EliteLineup from './EliteLineup.vue';
import EliteDexComparison from './EliteDexComparison.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';

const props = defineProps({target:Object});
const locale=useLocale();
const {t,tf,pokeName}=locale;
const names=ids=>ids.map(id=>pokeName(id)).join(t('、',', '));
const wrap=ref();
const roster=ref('all');
const repeat=ref(false);
const selection=ref({});
const trainingView=ref({});
const stage=computed(()=>stageId(props.target));
const baseStage=computed(()=>stage.value+(repeat.value?'/repeat':''));
const result=computed(()=>cardsFor(data,props.target,'small',repeat.value,roster.value));
const choices=computed(()=>alternatives(result.value));
watch(stage,()=>{repeat.value=false});
watch([stage,repeat,roster],()=>{selection.value={};trainingView.value={}});
const number=i=>String(i+1).padStart(2,'0');
async function jump({index,build}){
  trainingView.value[cards.value[index].key]=true;
  selection.value[cards.value[index].key]=build.id;
  await nextTick();
  const article=wrap.value.querySelectorAll('.ec-card')[index];
  article.focus({preventScroll:true});
  article.scrollIntoView({block:'start',behavior:'instant'});
}
const rate=row=>Number((100*row.wins/row.n).toFixed(2))+'%';
const compare=(base,active)=>trainingChanges(base.request.team,active.request.team,locale,k=>moveName(k,t,locale.typeName));
function trainingLabel(build,first,count){
  if(build.training && build.id===first.id && !fullTraining(build)){
    return build.request.team.every(m=>m.level===100)?t('Lv.100 最低实测','Lowest tested at Lv.100'):t('最低实测','Lowest tested');
  }
  if(fullTraining(build))return t('满配对照','Max training');
  if(build.requirements?.early)return t('提前规划','Plan ahead');
  return count===1?t('仅此档','Single build'):t('实测练度','Tested build');
}
const cards=computed(()=>result.value.groups.map(primary=>{
  const key=primary[0].id;
  const builds=trainingList(primary,result.value.friends.get(key));
  const history=result.value.history.get(key);
  const rows=[];
  if(builds.length>1 || history)rows.push({label:builds.length===1?t('当前实测','Current build'):t('切换练度','Training'),options:builds});
  if(history)rows.push({label:t('旧版对照','Previous version'),options:history});
  const legacy=history?.find(v=>v.id===selection.value[key]);
  const active=legacy??builds.find(v=>v.id===selection.value[key])??primary[0];
  const label=legacy?t('旧版对照','Legacy comparison'):trainingLabel(active,primary[0],builds.length);
  const base=builds[0];
  const diff=active===base?null:compare(base,active);
  const match=legacy && builds.find(b=>b.night===legacy.night && !compare(b,legacy).groups.length);
  const study=base.training&&data.dexComparisons?.[key];
  const dex=study && study.stage===baseStage.value ? study : null;
  const anchor=dex&&primary[dex.anchor];
  return {...active,key,label,rows,base,diff,match,legacy:!!legacy,canReplay:replayAvailable(data,localGame.gameVersion,active),
    dex,anchor,showDex:!!dex&&!trainingView.value[key]};
}));
const pairedIndex=computed(()=>cards.value.findIndex(c=>c.dex));
</script>

<template>
  <section ref="wrap" class="ec-wrap">
    <div class="ec-tools">
      <span class="ec-total">{{ tf('{n} 支配队','{n} teams',{n:cards.length}) }}</span>
      <span v-if="cards.length" class="ec-time" :class="{night:cards[0].night}">
        <svg v-if="cards[0].night" width="15" height="15" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d="M17.8 12A8 8 0 0 1 8 2.2 8 8 0 1 0 17.8 12Z"/>
        </svg>
        <svg v-else width="15" height="15" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
          <circle cx="10" cy="10" r="3.4" fill="currentColor"/><path d="M10 1v2m0 14v2M1 10h2m14 0h2M3.6 3.6l1.5 1.5m9.8 9.8 1.5 1.5m-12.8 0 1.5-1.5m9.8-9.8 1.5-1.5"/>
        </svg>
        {{ cards[0].night?t('夜间','Night'):t('白天','Day') }}
      </span>
      <div v-if="result.hasRepeat" class="pc-seg ec-repeat">
        <button v-for="v in [false,true]" :key="String(v)" class="pc-seg-btn" type="button"
          :class="{active:repeat===v}" :aria-pressed="repeat===v" @click="repeat=v">
          {{ v?t('复战','Rematch'):t('首通','First clear') }}
        </button>
      </div>
      <select v-model="roster" class="ec-roster" :aria-label="t('本方成员范围','Owned roster')">
        <option value="all">{{ t('起步 8 优先','Starter 8 first') }}</option>
        <option value="starter">{{ t('仅起步 8','Starter 8 only') }}</option>
        <option value="plus">{{ t('仅限 8 + 4','8 + 4 only') }}</option>
        <option value="pool">{{ t('累计培养内','Core pool') }}</option>
      </select>
    </div>
    <div v-if="cards.length" class="ec-scope">
      <span v-if="pairedIndex>=0">{{ tf('仅队伍 {n} 满练档有图鉴对照，其他配对未测。','Only team {n} at max training has a Dex comparison. Other pairs are untested.',{n:number(pairedIndex)}) }}</span>
      <span v-else>{{ t('本组未测固定练度下的图鉴对照。','No paired Dex tests at fixed training for these teams.') }}</span>
      <span v-if="cards[0].request.team.some(m=>m.eliteGuest)">{{ t('借员取用规则有变，未在 0.6.351 复测。','Loan handling changed in 0.6.351. Results predate this change.') }}</span>
    </div>
    <div v-if="choices.length" class="ec-compare">
      <button v-for="(choice,i) in choices" :key="choice.index" type="button" @click="jump(choice)">
        <span>{{ i?t('跳至高胜备选','Go to higher win rate'):choice.build.layer===0?t('起步 8 · 跳至首档','Starter 8 · First build'):t('优先复用 · 跳至首档','Core · First build') }}</span>
        <span>{{ t('队伍','Team') }} {{ number(choice.index) }}</span>
        <strong>{{ rate(choice.build) }}</strong>
      </button>
    </div>
    <p v-if="!cards.length" class="pc-empty ec-empty" role="status">
      {{ t('当前名单没有已核验的配队。','No verified teams for this roster.') }}
      <button v-if="roster!=='all'" type="button" @click="roster='all'">{{ t('查看全部','Show all') }}</button>
    </p>
    <article v-for="(card,i) in cards" :key="card.key" class="ec-card" :class="{'ec-chart':card.showDex}" tabindex="-1">
      <header>
        <strong class="ec-heading">{{ t('队伍','Team') }} {{ number(i) }}</strong>
        <div v-if="card.dex" class="pc-seg ec-modes">
          <button v-for="training in [false,true]" :key="String(training)" class="pc-seg-btn" type="button"
            :class="{active:card.showDex!==training}" :aria-pressed="card.showDex!==training" @click="trainingView[card.key]=training">
            {{ training?t('练度与旧版','Training & history'):t('图鉴对照','Dex comparison') }}
          </button>
        </div>
        <div v-if="!card.showDex" class="ec-rate" aria-live="polite">
          {{ t('击败率','Win rate') }} <strong>{{ rate(card) }}</strong> <span>{{ card.wins }}/{{ card.n }}</span>
        </div>
      </header>
      <EliteDexComparison v-if="card.showDex" :lines="card.dex.lines" :anchor="card.anchor" :target="target" :regions="data.regions" />
      <template v-else>
      <div class="ec-fixed">
        <div class="ec-summary" aria-live="polite">
          <strong v-if="data.training?.fixture && card.training">{{ t('测试夹具 · 非实测','Test fixture · Synthetic') }}</strong>
          <span v-else>{{ card.label }}</span>
          <span>{{ tf('胜均 {n} 回合','{n} turns per win',{n:Number((card.turns/card.wins).toFixed(2))}) }}</span>
          <span class="ec-version">{{ data.training && !card.training && !card.legacy ? t('旧版 ','Legacy ') + card.measured : card.measured }}</span>
        </div>
        <div v-if="card.requirements || card.planningOnly" class="ec-conditions" aria-live="polite">
          <span v-if="card.requirements?.extra">{{ tf('需另练{names}','Also train {names}',{names:names(card.requirements.extra)}) }}</span>
          <span v-if="card.requirements?.train">{{ tf('需提前培养{names}','Train {names} in advance',{names:names(card.requirements.train)}) }}</span>
          <span v-if="card.requirements?.early || card.planningOnly">{{ t('可切换对比。游戏内无法调低进阶和口味。','Compare builds here. Ranks and taste boosts cannot be lowered in-game.') }}</span>
        </div>
      </div>
      <EliteLineup compact :team="card.request.team" :changes="card.diff?.fields" />
      <div v-if="card.rows.length" class="ec-builds">
        <div v-for="(row,j) in card.rows" :key="j" class="ec-row" role="group" :aria-label="row.label">
          <span class="ec-label">{{ row.label }}</span>
          <div class="ec-options">
            <button v-for="(build,k) in row.options" :key="build.id" class="vb-pill" type="button"
              :aria-label="[row.label,k+1,rate(build),build.measured].join(' ')"
              :aria-pressed="card.id===build.id" @click="selection[card.key]=build.id">
              <span v-if="build.requirements?.early">{{ t('提前','Early') }}</span>
              <b>{{ rate(build) }}</b>
            </button>
          </div>
        </div>
        <div class="ec-diff" aria-live="polite" aria-atomic="true">
          <span v-if="!card.diff">{{ t('当前为首档。选择其他击败率查看练度差异。','First build selected. Choose another win rate to compare.') }}</span>
          <template v-else>
            <span>{{ card.legacy?t('旧版对照 · 相比新版首档','Legacy vs. current baseline'):t('相比首档','Compared with first build') }} {{ rate(card.base) }}</span>
            <div v-for="group in card.diff.groups" :key="group.names" class="ec-change">
              <strong>{{ group.names }}</strong>
              <span v-for="change in group.changes" :key="change">{{ change }}</span>
            </div>
            <div v-if="card.match">{{ tf('与新版 {rate} 档练度相同，实测版本不同。','Same training as the current {rate} build, tested on a different version.',{rate:rate(card.match)}) }}</div>
            <div v-else-if="!card.diff.groups.length">{{ t('队员配置与首档相同。','Same team settings as the first build.') }}</div>
          </template>
        </div>
      </div>
      <div class="ec-actions">
        <TeamSimulationLink v-if="card.canReplay" :key="card.id" :request="card.request" />
        <span v-else class="ec-locked">{{ t('暂不可模拟','Replay unavailable') }}</span>
      </div>
      </template>
    </article>
  </section>
</template>

<style scoped>
.ec-wrap {
  container-type:inline-size; min-width:0; margin:4px 0 12px;
  font-size:14px; line-height:1.45; font-variant-numeric:tabular-nums;
  --line:var(--pc-border,var(--vp-c-divider));
  --ink:var(--vp-c-text-1);
  --muted:var(--vp-c-text-2);
  --red:var(--vp-c-brand-1);
  --blue:#155b84;
}
:global(.dark .ec-wrap){--blue:#91d6ff}
.ec-scope {font-size:12px;color:var(--muted);margin:6px 0;display:flex;flex-wrap:wrap;column-gap:8px}
.ec-tools,.ec-card header,.ec-time,.ec-rate,.vb-pill {
  display:flex; align-items:center;
}
.ec-tools {flex-wrap:wrap;gap:7px 14px}
.ec-tools {min-height:32px; margin:0 0 6px; font-size:13px; color:var(--muted)}
.ec-total {font-weight:600}
.ec-roster {
  appearance:auto;cursor:pointer;border:1px solid var(--line);border-radius:7px;
  color:var(--ink);background:var(--vp-c-bg);font:inherit;font-weight:600;
  min-height:32px;padding:4px 6px;max-width:100%;
}
.ec-roster {margin-left:auto}
.ec-empty button {font-weight:600;color:var(--blue);padding:5px 8px}
.ec-roster:focus-visible {outline:2px solid var(--blue);outline-offset:2px}
.ec-repeat .pc-seg-btn {padding:5px 10px;font-size:13px}
.ec-compare {display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
.ec-compare button {
  display:flex;align-items:center;gap:3px 9px;flex-wrap:wrap;padding:9px 12px;
  cursor:pointer;color:var(--muted);font-size:12px;font-weight:600;
  background:var(--vp-c-bg-soft);border:1px solid var(--line);border-radius:10px;
}
.ec-compare button:hover {border-color:var(--blue)}
.ec-compare span:first-child {color:var(--blue);font-size:13px}
.ec-compare strong {margin-left:auto;color:var(--ink);font-size:16px}
.ec-card {scroll-margin-top:112px}
.ec-card.ec-chart {display:block}
.ec-modes {max-width:100%;flex-wrap:wrap}
.ec-modes .pc-seg-btn {font-size:12px;padding:6px 9px}
.ec-card:focus {outline:2px solid var(--blue);outline-offset:2px}
.ec-card :deep(.el-ban) {border:1px solid currentColor}
.ec-summary {display:flex;align-items:baseline;gap:3px 12px;flex-wrap:wrap;font-weight:500}
.ec-summary strong {color:var(--red)}
.ec-version {font-size:11px}
.ec-empty {padding:24px 8px}
.ec-card {
  display:grid; grid-template-columns:minmax(0,1fr) auto;
  grid-template-areas:"head action" "fixed fixed" "lineup lineup" "builds builds";
  padding:12px 14px; gap:11px 12px; min-width:0; margin-bottom:14px;
  background:var(--vp-c-bg); border:1px solid var(--line);border-radius:14px;
  box-shadow:0 3px 9px rgba(24,57,90,.045);
}
.ec-card:not(:has(.ec-builds)) {grid-template-areas:"head action" "fixed fixed" "lineup lineup"}
.ec-locked {font-size:12px;color:var(--muted)}
.ec-card header {grid-area:head;flex-wrap:wrap;gap:4px 12px}
.ec-heading {display:flex;align-items:center;gap:8px;color:var(--ink);font-size:17px;line-height:1.4}
.ec-heading::before {content:'';width:5px;height:17px;border-radius:2px;transform:skewX(-13deg);background:var(--red)}
.ec-time {gap:4px;color:var(--muted);font-size:12px}
.ec-time svg {color:#ce8316}
.ec-time.night svg {color:var(--blue)}
.ec-rate {margin-left:auto;gap:7px;color:var(--muted);font-size:13px;white-space:nowrap}
.ec-rate strong {color:var(--red);font-size:23px;line-height:1.1;letter-spacing:-.4px}
.ec-rate span {font-size:12px;min-width:8ch;text-align:right}
.ec-card :deep(.el-list) {grid-area:lineup}
.ec-builds {grid-area:builds;min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:8px;font-size:12px;color:var(--muted)}
.ec-fixed {grid-area:fixed;color:var(--muted);font-size:13px;font-weight:600;margin-top:-3px}
.ec-conditions {display:flex;flex-wrap:wrap;gap:3px 10px;color:var(--blue);font-size:12px;margin-top:4px}
.ec-row {display:grid;grid-template-columns:minmax(96px,auto) 1fr;align-items:start;gap:6px 12px}
.ec-label {font-weight:600;text-wrap:balance;align-self:center;max-width:145px;overflow-wrap:anywhere}
.ec-options {display:flex;flex-wrap:wrap;gap:5px}
.ec-diff {line-height:1.55;overflow-wrap:anywhere}
.ec-diff:has(.ec-change) {border-left:3px solid var(--blue);padding:3px 9px;background:var(--vp-c-bg-soft);border-radius:0 6px 6px 0}
.ec-change {display:flex;flex-wrap:wrap;gap:1px 12px;color:var(--ink);font-size:13px}
.ec-change strong {color:var(--blue)}
.ec-change span {text-wrap:pretty}
.vb-pill {
  cursor:pointer;gap:4px 7px;justify-content:center;flex-wrap:wrap;min-height:36px;
  padding:5px 8px;border:1px solid transparent;border-radius:8px;
  background:var(--vp-c-bg-soft);color:var(--muted);font-size:13px;max-width:100%;overflow-wrap:anywhere
}
.vb-pill b{color:var(--ink);font-size:14px}
.vb-pill[aria-pressed=true] b{color:inherit}
.vb-pill[aria-pressed=true]::before {content:'';width:5px;height:9px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg);margin-top:-3px}
.vb-pill:hover {border-color:var(--line); color:var(--blue)}
.vb-pill[aria-pressed=true] {
  color:var(--blue); background:color-mix(in srgb,var(--blue) 8%,var(--vp-c-bg));
  border-color:color-mix(in srgb,var(--blue) 55%,var(--vp-c-bg));
}
.ec-actions{grid-area:action;display:flex;align-items:center;gap:8px;justify-content:end;flex-wrap:wrap}
.ec-card :deep(.team-sim-link button) {
  min-height:34px;border-radius:8px;font-size:13px;
  border-color:color-mix(in srgb,var(--blue) 35%,var(--vp-c-bg));color:var(--blue);
}
.ec-card :deep(.team-sim-link button:hover) {background:color-mix(in srgb,var(--blue) 7%,var(--vp-c-bg))}
.ec-wrap button:focus-visible {outline:2px solid var(--blue);outline-offset:2px}
@container(max-width:520px){
  .ec-card {padding:10px;gap:9px;grid-template-areas:"head head" "fixed fixed" "lineup lineup" "builds builds" "action action"}
  .ec-card:not(:has(.ec-builds)) {grid-template-areas:"head head" "fixed fixed" "lineup lineup" "action action"}
  .ec-row {grid-template-columns:1fr;gap:4px}
  .ec-fixed {font-size:12px}
  .ec-label {max-width:none}
  .ec-options {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,74px),1fr))}
  .ec-options:has(> :only-child) {display:flex}
  .ec-card header {gap:6px}
  .ec-heading {font-size:15px;gap:5px}
  .ec-rate {font-size:12px;gap:4px}
  .ec-rate span {min-width:0}
  .ec-rate strong {font-size:20px}
  .vb-pill {font-size:12px;min-height:34px;padding:5px 4px;column-gap:5px}
  .ec-change {font-size:12px;gap:1px 9px}
  .ec-card :deep(.team-sim-link),.ec-card :deep(.team-sim-link button) {width:100%}
  .ec-rate{flex-wrap:wrap;justify-content:end}
}
@container(max-width:490px){
  .ec-compare button {padding:7px 9px;gap:1px 4px;font-size:11px}
  .ec-compare span:first-child {width:100%;text-align:left}
  .ec-compare strong {font-size:14px}
  .ec-tools {gap:6px}
  .ec-tools:has(.ec-repeat) .ec-time {display:none}
  .ec-roster {font-size:12px;padding-inline:3px}
}
@container(max-width:335px){
  .ec-tools:has(.ec-repeat) .ec-total {display:none}
  .ec-summary {column-gap:8px}
}
</style>
