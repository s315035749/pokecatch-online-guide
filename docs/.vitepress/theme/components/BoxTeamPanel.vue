<script setup>
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import {computed,onMounted,ref,useId,watch} from 'vue';
import {readSetting,saveSetting,rememberFields,storageWarning} from '../utils/boxTeam/session';
import {withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {useBox} from '../utils/useBox';
import {useBoxRecommendations} from '../utils/boxTeam/useBoxRecommendations';
import {poolLimit} from '../utils/boxTeam/blockPool.mjs';
import TeamSimulationLink from './TeamSimulationLink.vue';
import {boxSimulation} from '../utils/boxTeam/simulationLink.mjs';
import BoxTieNotice from './BoxTieNotice.vue';
import BoxTeamArena from './BoxTeamArena.vue';
import EliteBoxRankings from './EliteBoxRankings.vue';
import BoxDayCareNotice from './BoxDayCareNotice.vue';

const props=defineProps({
  source:{type:String,default:'public'},
  mode:{type:String,required:true},
  target:Object,
  previewTarget:Object,
  dispatchPlan:String,
  undergroundFocus:String,
  undergroundRequest:Function,
  alternateRevision:[Number,String],
  context:{type:Object,default:()=>({})},
  night:{type:Boolean,default:undefined}
});
const emit=defineEmits(['update:source']);
const {t,localePath}=useLocale();
const {box,error,revision}=useBox();
const memoryOnly=storageWarning();
const boxPath=computed(()=>withBase(localePath('/tools/box')));
const quality=ref('quick'),group=useId();
// The thread limit belongs to this tab, outside the persisted plan key.
const maxWorkers=ref(1);
const workersOpen=ref(props.mode==='underground');
const automaticLimit=computed(()=>t('自动','Auto')+' ('+Math.min(2,maxWorkers.value)+')');
const workerChoices=computed(()=>[1,2,4,6,8].filter(n=>n<=maxWorkers.value));
rememberFields(props.mode,{quality});
const sourceKey=props.mode+'/source';
onMounted(()=>{
  if(['underground','elite'].includes(props.mode))maxWorkers.value=poolLimit(8);
  if(box.value&&readSetting(sourceKey)==='box')emit('update:source','box');
});
watch(()=>props.source,value=>saveSetting(sourceKey,value));
const levels=[
  ['quick','快速','Quick',100],
  ['standard','标准','Standard',1000],
  ['deep','深度','Deep',10000]
];
const baseRequest=computed(()=>props.source==='box'&&box.value?{
  mode:props.mode,target:props.target,context:props.context,night:props.night,
  ...(props.mode==='underground'&&props.context?.goal?.candy&&props.context.goal.stones.length
    ?{undergroundFocus:props.undergroundFocus??'balanced'}:{}),
  box:box.value,revision:revision.value,quality:quality.value
}:null);
const request=computed(()=>props.undergroundRequest&&baseRequest.value?props.undergroundRequest(baseRequest.value):baseRequest.value);
const {report,steps,progress,restored,workerLimit,generate,cancel}=useBoxRecommendations(request,undefined,props.mode);
const hasResult=computed(()=>(props.mode!=='underground'||!progress.value)&&['complete','partial'].includes(report.value?.status));
const asking=ref(null);
const incomplete=()=>props.mode==='underground'&&box.value?.undergroundSeed?.shown.length!==4;
function requestTeams(){
  if(progress.value)return cancel();
  if(incomplete()&&!hasResult.value)asking.value=revision.value;
  else generate(workerLimit.value);
}
function finishPrompt(proceed){
  const current=asking.value===revision.value;
  asking.value=null;
  if(current&&proceed&&request.value?.target)generate(workerLimit.value);
}
watch(()=>props.source,()=>{asking.value=null;});
const arenaTarget=computed(()=>props.target??props.previewTarget);
const teamIndex=ref(0);
watch(report,()=>{teamIndex.value=0},{flush:'sync'});
const mainPlan=computed(()=>{
  if(props.mode==='bloc')return report.value.recommended;
  if(props.mode==='candy')return report.value.recommendation;
  if(props.mode==='elite')return report.value.plans[teamIndex.value];
});
const simulation=computed(()=>mainPlan.value&&boxSimulation(request.value,mainPlan.value));
const phases={
  loading:['正在加载计算模块','Loading solver'],starting:['正在读取队伍条件','Checking requirements'],
  profile:['分析库存','Evaluating members'],scout:['初筛队伍','Screening teams'],
  promoted:['筛选入围队伍','Shortlisting teams'],runoff:['比较入围队伍','Comparing finalists'],
  shortlist:['筛选派遣队伍','Selecting expedition teams'],plan:['编排全天计划','Planning the day'],
  borrow:['比较借位收益','Comparing loan options'],
  pilot:['试算候选队伍','Testing candidates'],swap:['调整队序','Testing orders'],
  edits:['比较招式调整','Testing move changes'],screen:['初筛复算','Rechecking candidates'],
  verify:['独立复测','Verifying teams'],ties:['复核多人同速','Checking multi-way speed ties']
};
const phase=computed(()=>t(...(phases[progress.value?.phase]??['正在计算','Computing'])));
const fields={
  unlocked:['关卡解锁','unlock status'],night:['昼夜','time of day'],eliteBest:['最高已过难度','highest tier cleared'],
  linkTo:['未合流地区','linked region'],windowOpen:['开放时段','availability window'],
  capDone:['团体战捕捉进度','raid capture'],allForms:['形态收集进度','form collection'],
  foe:['当前对手','current opponent'],slots:['坑位数','slot count'],maxTrips:['每日最多趟数','daily trip limit'],
  starts:['可选起层','starting floors'],themes:['可见洞窟','visible caves'],
  returnedBeforeStart:['出发前是否归队','return before departure'],inCandy:['工厂占用成员','factory team'],
  factoryRunning:['工厂是否进行中','active factory run'],borrowed:['借出成员','borrowed members'],
  todayType:['今日主题','today’s theme'],playedToday:['今日挑战状态','today’s challenge status']
};
const reasons={
  ALREADY_CLEARED:['该难度已通过，请选择下一难度。','This tier is already cleared. Select the next tier.'],
  PREVIOUS_TIER:['请先通过前一难度。','Clear the previous tier first.'],
  TARGET_NOT_HELD:['尚未持有所选首领需要的宝可梦。','The Pokémon required for this boss is missing from your Box.'],
  CLOSED_WINDOW:['所选时段未开放挑战。','This challenge is closed at the selected time.'],
  RAID_CAPTURE_REQUIRED:['请先完成对应团体战捕捉。','Complete the required raid capture first.'],
  FORMS_REQUIRED:['请先集齐所需形态。','Collect the required forms first.'],
  ROTATING_FOE:['暂不支持当前轮换形态。','This rotating form is not supported yet.'],
  FACTORY_BUSY:['工厂挑战进行中，结束后才能重开。','Finish the active factory run before starting another.'],
  PLAYED_TODAY:['今天已完成挑战。','Today’s challenge is already complete.'],
  CALENDAR_MISMATCH:['首领或口味与所选日期不符。','The boss or flavor does not match this date.'],
  THEME_MISMATCH:['所选属性与今日主题不符。','The selected type does not match today’s theme.'],
  INVALID_BOX:['无法使用这份 Box，请重新导入。','This Box cannot be read. Import it again.'],
  RULE_MISMATCH:['规则版本不一致，请刷新页面。','Rules are out of date. Reload the page.'],
  LOAD_FAILED:['计算模块加载失败，请重试或刷新页面。','Could not load the solver. Try again or reload the page.']
};
const notice=computed(()=>{
  const r=report.value;
  if(!r||r.status==='complete')return '';
  if(props.mode==='underground'){
    if(r.reason==='DAY_EXPIRED')return t('累计用时已达 24 小时，不能继续派遣。','The 24-hour dispatch limit has been reached.');
    if(r.reason==='NO_BORROW_GAIN')return t('本次借位方案预计没有收益，请尝试降低起层。','The suggested loans yielded no rewards. Try a lower starting floor.');
    if(r.reason==='WAIT_FOR_WAVE_OR_CAVES')return t('整波收齐后，补全当前洞窟再续排。','Collect the whole wave and enter all visible caves before replanning.');
    if(r.reason==='NO_LEGAL_TEAM')return t('可用成员无法组成合法的三人队。请核对同队限制，补充可搭配的成员后重新导入。','No legal trio can be formed. Check team restrictions, add compatible members and reimport.');
    if(r.reason==='BUDGET_EXHAUSTED')return r.status==='partial'
      ?t('本次搜索只排出部分趟次，以下为可用计划。','This search found a partial schedule. The available trips are shown below.')
      :t('本次搜索未找到可行排程。请核对当前洞窟和起层后重试。','This search found no schedule. Check the visible caves and starting floor, then retry.');
  }
  if(r.status==='partial')return r.reason==='INSUFFICIENT_STOCK'
    ?t('可用成员不足，以下为能排出的部分计划。','There are too few eligible members for a full day. A partial plan follows.')
    :t('本次搜索只排出了部分计划，可尝试更深的搜索。','Only a partial plan was found. Try a deeper search.');
  if(r.status==='pending'){
    const labels=[...new Set(r.missing)].filter(k=>fields[k]).map(k=>t(...fields[k]));
    return labels.length?t('请确认'+labels.join('、')+'后再生成。','Confirm '+labels.join(', ')+' before generating.')
      :t('请先补充挑战条件。','Complete the challenge settings first.');
  }
  if(r.reason==='NO_ELITE_GUEST')return t('没有符合条件的借员，请改用全自有。','No eligible guest. Choose Owned only.');
  if(reasons[r.reason])return t(...reasons[r.reason]);
  if(r.status==='locked')return t('尚未解锁这个挑战。','This challenge is locked.');
  if(r.status==='impossible')return t('当前库存无法组成符合条件的队伍。','No eligible team can be formed from this Box.');
  if(r.status==='not-found')return t('本次搜索范围内未找到方案，可调整条件或提高搜索深度。','No plan was found within this search budget. Change the settings or search deeper.');
  if(r.status==='invalid')return t('请检查所选目标和挑战条件。','Check the target and challenge settings.');
  return t('计算失败，请重试。','Calculation failed. Please try again.');
});
</script>

<template>
  <section class="box-team-panel" :aria-label="t('配队推荐','Team recommendations')">
    <div class="panel-head">
      <div class="source" role="group" :aria-label="t('推荐来源','Recommendation source')">
        <button type="button" :aria-pressed="source==='public'" @click="emit('update:source','public')">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m12 3 2.9 5.8 6.5 1-4.7 4.5 1.1 6.4L12 17.6l-5.8 3.1 1.1-6.4-4.7-4.5 6.5-1Z"/></svg>
          {{ t('大众推荐','Public teams') }}
        </button>
        <button type="button" :aria-pressed="source==='box'" @click="emit('update:source','box')">
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 7h16v10H2zM2 7l3-4h10l3 4M7 10h6"/></svg>
          {{ t('我的 Box','My Box') }}
        </button>
      </div>
      <div v-if="source==='box'" class="inventory">
        <slot name="target-link" />
        <strong v-if="box" role="status">
          <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="9" r="7.5"/><path d="m5 9 3 3 5-6"/></svg>
          {{ t('已导入 '+box.mons.length+' 只',box.mons.length+' Pokémon imported') }}
        </strong>
        <a v-if="box" :href="boxPath">{{ t('管理 Box','Manage Box') }} →</a>
        <BoxBookmarkVersion v-if="box" :box="box" />
      </div>
    </div>
    <div v-if="source==='box'" class="workspace">
      <div v-if="!box" class="privacy" :role="error?'alert':'status'">
        <strong>{{ error || t('尚未导入 Box','No Box imported') }}</strong>
        <a :href="boxPath">{{ error?t('重新导入 Box','Reimport Box'):t('导入 Box','Import Box') }} →</a>
      </div>
      <template v-else>
        <BoxTeamArena v-if="mode==='elite' || (mode==='bloc' && arenaTarget) || (mode==='candy' && hasResult)"
          :mode="mode" :target="arenaTarget" :night="night" :box="box" :dispatch-plan="dispatchPlan"
          :report="hasResult ? report : null" :team-index="teamIndex" />
        <slot name="planner" :box="box" :revision="revision" :running="!!progress" :report="hasResult?report:null"
          :asking="asking===revision" :finish="finishPrompt" :askSeed="()=>asking=revision" :ready="!!request?.target" :boxPath="boxPath" />
        <div v-show="alternateRevision!==revision" class="setup">
          <slot name="settings" :worker-limit="workerLimit" :box="box" :revision="revision" :running="!!progress" :input="baseRequest" :invalid="request?.invalid" />
          <details v-if="mode==='underground'||mode==='elite'" class="worker-options" :open="workersOpen" @toggle="workersOpen=$event.target.open">
            <summary>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <rect x="5" y="5" width="14" height="14" rx="3"/>
                <rect x="9" y="9" width="6" height="6" rx="1"/>
                <path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>
              </svg>
              {{ t('计算线程','Workers') }}
              <span>{{ workerLimit==='auto'?automaticLimit:workerLimit }}</span>
            </summary>
            <div class="worker-choice">
              <select v-model="workerLimit" :aria-label="t('计算线程上限','Worker limit')" :disabled="!!progress">
                <option value="auto">{{ automaticLimit }}</option>
                <option v-for="n in workerChoices" :key="n" :value="n">{{ n }}</option>
              </select>
              <p v-if="mode==='underground'">{{ t('切到后台保留线程上限。更多线程会占用更多处理器和内存，边玩边算建议选自动。','The worker limit stays the same in background tabs. More workers use more CPU and memory. Use Auto while playing.') }}</p>
            </div>
          </details>
          <div class="actions">
            <div class="quality" role="radiogroup" :aria-label="t('搜索深度','Search depth')">
              <label v-for="([key,zh,en,n],index) in levels" :key="key">
                <input v-model="quality" type="radio" :name="group" :value="key">
                <span><i aria-hidden="true" :class="'bars-'+index"></i>{{ t(zh,en) }}</span>
                <small>{{ t(n.toLocaleString('en-US')+' 场',n.toLocaleString('en-US')+' trials') }}</small>
              </label>
            </div>
            <button type="button" class="run" :disabled="!progress&&!request?.target&&!incomplete()" @click="requestTeams">
              <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><path :d="progress?'M4 4h12v12H4z':'M5 2l13 8-13 8z'"/></svg>
              {{ progress?t('取消计算','Cancel'):hasResult?t('重新计算','Recalculate'):t('生成推荐','Generate teams') }}
            </button>
          </div>
          <slot v-if="steps" name="steps" :steps="steps" :progress="progress" />
          <div v-else-if="progress" class="progress">
            <span role="status">{{ phase }}</span>
            <template v-if="progress.total">
              <progress :aria-label="phase" :value="progress.done" :max="progress.total"></progress>
              <span>{{ progress.done }} / {{ progress.total }}</span>
            </template>
            <template v-else>
              <progress :aria-label="phase"></progress>
              <span v-if="progress.computed!=null">{{ t('已算 '+progress.computed,progress.computed+' computed') }}</span>
            </template>
          </div>
          <p v-if="mode==='underground' && progress" class="run-note">{{ t('可切换攻略页或标签页，返回后查看进度。刷新或关闭会中断计算，浏览器也可能暂停后台任务。','You can browse other guides or tabs and return to check progress. Reloading or closing stops the run. Your browser may pause background work.') }}</p>
          <div v-if="notice" class="message" role="status">{{ notice }}</div>
        </div>
        <div v-if="hasResult" v-show="alternateRevision!==revision" class="output">
          <div v-if="memoryOnly" class="message" role="status">{{ t('浏览器未能保存方案或设置，关闭后可能需要重算。','Could not save this plan or settings. You may need to recalculate after closing the page.') }}</div>
          <div v-else-if="restored" class="restored" role="status">{{ t('已恢复上次方案','Previous result restored') }}</div>
          <EliteBoxRankings v-if="mode==='elite'" v-model="teamIndex" :plans="report.plans" :box="box" />
          <BoxTieNotice v-if="report.tieImpact && teamIndex===0" :impact="report.tieImpact" :box="box" />
          <BoxDayCareNotice v-if="mainPlan" :box="box" :order="mainPlan.order" />
          <TeamSimulationLink v-if="simulation" :request="simulation" class="simulate-plan" />
          <slot name="result" :worker-limit="workerLimit" :report="report" :box="box" :revision="revision" :simulation="simulation" :team-index="teamIndex" :input="request" />
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.box-team-panel {
  --surface:var(--pc-surface,var(--vp-c-bg));
  --line:var(--pc-border,var(--vp-c-divider));
  --tone:#125883;
  --wash:color-mix(in srgb,var(--tone) 7%,var(--surface));
  margin:14px 0 18px;min-width:0;font-size:14px;line-height:1.5;
  font-variant-numeric:tabular-nums;color:var(--vp-c-text-1);container-type:inline-size;
}
:global(.dark .box-team-panel) {--tone:#86d7ff}
.panel-head,.source,.actions,.inventory,.progress {display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.panel-head {justify-content:space-between}
.source {gap:6px;max-width:100%}
.source button,.run {
  display:inline-flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;
  background:var(--surface);color:inherit;font:inherit;font-weight:650;
  min-height:42px;padding:7px 16px;border:1px solid var(--line);border-radius:8px;
  transition:color .15s,background-color .15s,border-color .15s;
}
.source svg {color:var(--tone);flex:none;stroke-linejoin:round}
.source button[aria-pressed=true],.run {
  color:#fff;background:#125883;border-color:#125883;box-shadow:inset 0 -3px #0a3f66;
}
.source button[aria-pressed=true] svg,.run svg {color:#ffda79}
.source button[aria-pressed=false]:hover,.quality label:hover {background:var(--wash);color:var(--tone);border-color:var(--tone)}
.inventory {color:var(--vp-c-text-2);font-size:13px;gap:12px}
.inventory strong {display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:6px;background:#ddf5ec;color:#075c43;font-size:14px;font-weight:750}
.dark .inventory strong {color:#99eccf;background:#123f37}
.privacy strong {color:var(--vp-c-text-1)}
.inventory a,.privacy a {color:var(--tone);font-weight:700;text-decoration:none}
.inventory a:hover,.privacy a:hover {text-decoration:underline}
.workspace {margin-top:10px;overflow-wrap:anywhere}
.privacy,.setup,.output {border:1px solid var(--line);border-radius:10px;background:var(--surface);padding:14px 16px}
.privacy {color:var(--vp-c-text-2);display:flex;justify-content:space-between;flex-wrap:wrap;gap:5px}
.setup {display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
.arena + .setup {border-top:0;border-radius:0 0 10px 10px}
.simulate-plan {margin:0 0 10px}
.restored {color:var(--tone);font-size:13px;margin-bottom:8px}
.setup :deep(select) {border-radius:6px;color:var(--vp-c-text-1);background-color:var(--surface);border-color:var(--pc-border-strong)}
.setup :deep(select:focus-visible) {outline:2px solid var(--tone);outline-offset:2px}
.worker-options,.run-note {font-size:13px;color:var(--vp-c-text-2)}
.run-note {margin:0}
.worker-options {
  background:var(--wash);border:1px solid color-mix(in srgb,var(--tone) 42%,var(--line));
  border-radius:12px;min-width:0
}
.worker-options summary {
  display:flex;align-items:center;gap:8px;min-height:46px;padding:10px 14px;margin:0;border-radius:11px;
  list-style:none;color:var(--tone);font-size:16px;font-weight:700;cursor:pointer
}
.worker-options summary::-webkit-details-marker {display:none}
.worker-options summary span {margin-inline-start:auto;font-size:14px}
.worker-options[open] summary span {display:none}
.worker-options summary::after {
  content:"";width:8px;height:8px;border:solid currentColor;border-width:0 2px 2px 0;
  transform:translateY(-2px) rotate(45deg);margin-inline:5px 3px
}
.worker-options[open] summary::after {margin-inline-start:auto;transform:translateY(2px) rotate(225deg)}
.worker-choice {display:flex;align-items:center;gap:8px 14px;padding:0 14px 14px}
.worker-options select {
  appearance:auto;min-height:42px;min-width:132px;padding:6px 10px;
  border:1px solid var(--tone);font-size:15px;font-weight:650;cursor:pointer
}
.worker-options select:disabled {cursor:not-allowed;opacity:.65}
.worker-options p {margin:0;line-height:1.55}
.worker-options summary:focus-visible {outline:2px solid var(--tone);outline-offset:2px}
@container(max-width:510px){
  .worker-choice {flex-direction:column;align-items:stretch;padding:0 12px 12px}
  .worker-options summary {padding-inline:12px}
}
.actions {display:grid;grid-template-columns:minmax(0,1fr) minmax(155px,23%);align-items:stretch;gap:14px}
.quality {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.quality label {
  position:relative;display:flex;align-items:center;justify-content:center;gap:8px;
  border:1px solid var(--line);border-radius:7px;cursor:pointer;padding:8px 2px;
}
.quality input {position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.quality label:has(:checked) {color:var(--tone);background:var(--wash);border-color:var(--tone);box-shadow:inset 0 0 0 1px var(--tone)}
.quality small {font-size:12px;color:var(--vp-c-text-2)}
.quality span {display:flex;align-items:center;justify-content:center;gap:8px;font-weight:700}
.quality i {width:3px;height:6px;box-shadow:5px -3px 0 currentColor,10px -6px 0 currentColor;background:currentColor;margin:6px 10px 0 0}
.quality .bars-0 {box-shadow:5px -3px 0 var(--line),10px -6px 0 var(--line)}
.quality .bars-1 {box-shadow:5px -3px 0 currentColor,10px -6px 0 var(--line)}
.run {min-height:44px}
.run:disabled {opacity:.55;cursor:not-allowed}
.run:not(:disabled):hover {background:#166a9b}
.source button:focus-visible,.inventory a:focus-visible,.run:focus-visible,.quality label:has(:focus-visible) {outline:3px solid var(--tone);outline-offset:3px}
.progress,.message {border-radius:6px;background:var(--wash);padding:10px 12px;color:var(--tone)}
.progress progress {min-width:70px;flex:1 1 96px;accent-color:var(--tone)}
.output {
  --accent:var(--tone);--tint:var(--wash);--ink:#125883;
  --keyline:color-mix(in srgb,var(--tone) 25%,var(--surface));
  --vp-c-brand-1:var(--tone);--vp-c-brand-3:var(--ink);--vp-c-brand-soft:var(--wash);
  margin-top:14px;border-top:3px solid var(--tone)
}
.output :deep(:is(.bloc-result,.candy-report,.eb-result,.ug-plans):first-child) {margin-top:0;padding-top:0;border-top:0}
.output :deep(:is(.result-heading,.candy-report header,.eb-result header,.ug-head) strong) {font-size:17px;color:var(--tone)}
@container(max-width:780px){
  .quality label {flex-direction:column;gap:0;padding-block:6px}
}
@container(max-width:580px){
  .source,.inventory {width:100%}
  .source button {flex:1;white-space:nowrap;padding-inline:4px;font-size:13px;gap:5px}
  .inventory {justify-content:space-between}
  .setup,.output {padding:12px}
  .actions {grid-template-columns:minmax(0,1fr);gap:9px}
  .quality label {font-size:13px}
  .quality small {font-size:11px}
  .quality i {display:none}
}
</style>
