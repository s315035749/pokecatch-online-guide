<script setup>
import { computed, defineAsyncComponent, ref, shallowRef } from 'vue';
import { boxRevision, readSetting, saveSetting, rememberFields, useGuardedSetting } from '../utils/boxTeam/session';
import BoxTeamPanel from './BoxTeamPanel.vue';
import UndergroundBoxSettings from './UndergroundBoxSettings.vue';
import UndergroundBoxResults from './UndergroundBoxResults.vue';
import UndergroundBoxSteps from './UndergroundBoxSteps.vue';
import UndergroundVisit from './UndergroundVisit.vue';
import {playKey, playRequest, dispatch, claim, checkLog, restoreLog, planMinutes, finished} from '../utils/undergroundPlay.mjs';
import {anchor} from '../utils/undergroundReplay.mjs';
import UndergroundReplay from './UndergroundReplay.vue';
const UndergroundBoxSeed=defineAsyncComponent(()=>import('./UndergroundBoxSeed.vue'));
const alternateRevision=ref(null);

const source = defineModel('source');
const settings = ref(null);
const query = shallowRef({target:null,context:{}});
const saved = shallowRef(readSetting('underground/form'));
const dispatchPlan = ref('income');
const dispatchSetting = useGuardedSetting(playKey);
const log = shallowRef(restoreLog(dispatchSetting.initial));
const problem = ref('');
const issue = computed(()=>dispatchSetting.stale.value?'STALE_DISPATCH':problem.value||checkLog(log.value,query.value.revision));
const optimize=ref(false);
const canReplay=computed(()=>!issue.value && log.value?.replay && !log.value.pending && !finished(log.value));
const replaying=computed(()=>canReplay.value && !optimize.value);
function store(value){
  if(!dispatchSetting.save(value))return;
  log.value=value;
  optimize.value=false;
  problem.value='';
}
function request(input){
  if(issue.value||replaying.value||query.value.revision!==input.revision)return {...input,target:null};
  try{return playRequest(input,log.value);}
  catch(e){
    if(!(e instanceof RangeError))throw e;
    return {...input,target:null,invalid:e.message};
  }
}
function record(input,trips,replay){
  // Two clicks can arrive before Vue replaces the dispatch/collection button.
  // The first successful write already moved this wave to the other state.
  if(dispatchSetting.stale.value || (trips?log.value?.pending:!log.value?.pending))return;
  try{
    const next=trips?dispatch(input,log.value,trips):claim(input,log.value);
    const pin=trips?replay:log.value.replay;
    if(pin)next.replay=pin;
    store(next);
  }catch(e){
    if(!(e instanceof RangeError))throw e;
    problem.value=e.message;
  }
}
const priority = ref('balanced');
const loanCount=ref(0);
rememberFields('underground',{dispatchPlan,priority,loanCount});
function prioritize(value) {
  priority.value = value;
}
function remember(state) {
  if (state.revision !== boxRevision()) return;
  saved.value = state;
  saveSetting('underground/form',state);
}
</script>

<template>
  <BoxTeamPanel v-model:source="source" mode="underground" :dispatch-plan="dispatchPlan" :class="{'ug-replaying':replaying}"
    :underground-focus="priority" :underground-request="request" :alternate-revision="alternateRevision"
    :target="query.target" :context="query.context" :night="query.night">
    <template #planner="{box,revision,running,report,asking,finish,askSeed,ready,boxPath,threads}">
      <UndergroundBoxSeed :key="revision" :box="box" :revision="revision" :threads="threads"
        :asking="asking" :ready="ready" :box-path="boxPath" @finish="finish" @request="askSeed"
        :report="!log&&!issue?report:null" :plan="dispatchPlan" :target="query.target"
        :running="running" :active="alternateRevision===revision" @change="alternateRevision=$event?revision:null" />
    </template>
    <template #settings="{box, revision, running, input, invalid, workerLimit}">
      <UndergroundBoxSettings v-model:loan-count="loanCount" :key="revision" ref="settings" :box="box" :revision="revision"
        :priority="priority" :day-minutes="planMinutes" :playing="!!log" @prioritize="prioritize"
        :saved="saved" :running="running" @remember="remember" @change="query=$event" />
      <UndergroundVisit v-if="log || issue || invalid" :log="log" :issue="issue||invalid"
        :input="input" :running="running" :optimizing="optimize" @optimize="optimize=!optimize"
        @store="store" @collect="record(input)" />
      <UndergroundReplay v-if="replaying" :loan-count="loanCount" :worker-limit="workerLimit" :input="input" :log="log" @send="record" />
    </template>
    <template #steps="{steps, progress}">
      <UndergroundBoxSteps :steps="steps" :progress="progress" />
    </template>
    <template #result="{report, box, revision, input, workerLimit}">
      <UndergroundBoxResults v-if="!issue && input?.target && report.income && report.revision === revision" v-model:plan="dispatchPlan"
        :loan-count="loanCount" :worker-limit="workerLimit"
        :remaining="planMinutes-(input.resume?.now??query.context.undergroundResume?.now??0)" :borrow-tier="query.context.borrowTier"
        :report="report" :box="box" :revision="revision" :target="input.target" :night="query.night"
        :live="log" @send="record(input,$event,report.dynamic ? anchor(input,log,dispatchPlan) : null)"
        :resume="query.context.undergroundResume" @record="settings.record($event)" />
    </template>
  </BoxTeamPanel>
</template>

<style scoped>
.ug-replaying :deep(.worker-options),.ug-replaying :deep(.actions .run){display:none}
.box-team-panel :deep(.setup) {padding:0;border:0;background:transparent;}
.box-team-panel :deep(.output) { padding:0; background:transparent; border:0; }
.box-team-panel :deep(.restored) {font-weight:650;}
.box-team-panel :deep(.privacy) {padding:20px;align-items:center;gap:12px;}
.box-team-panel :deep(.privacy a) {display:inline-flex;align-items:center;border-radius:8px;min-height:44px;background:var(--wash);padding-inline:14px;}
.box-team-panel :deep(.actions .run) {min-height:44px;}
</style>
