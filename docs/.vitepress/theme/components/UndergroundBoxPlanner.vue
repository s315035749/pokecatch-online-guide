<script setup>
import { computed, ref, shallowRef } from 'vue';
import { boxRevision, readSetting, saveSetting, rememberFields, useGuardedSetting } from '../utils/boxTeam/session';
import { useLocale } from '../utils/i18n';
import { tasteText } from '../utils/teamSimulation.mjs';
import BoxTeamPanel from './BoxTeamPanel.vue';
import UndergroundBoxSettings from './UndergroundBoxSettings.vue';
import UndergroundBoxResults from './UndergroundBoxResults.vue';
import UndergroundBoxSteps from './UndergroundBoxSteps.vue';
import UndergroundVisit from './UndergroundVisit.vue';
import {playKey, playRequest, dispatch, claim, checkLog, restoreLog, planMinutes} from '../utils/undergroundPlay.mjs';

const { t } = useLocale();
const statName = key => ({atk:t('物攻','Atk'),spa:t('特攻','SpA'),def:t('物防','Def'),spd:t('特防','SpD'),spe:t('速度','Spe')})[key];
const source = defineModel('source');
const settings = ref(null);
const query = shallowRef({target:null,context:{}});
const saved = shallowRef(readSetting('underground/form'));
const dispatchPlan = ref('income');
const dispatchSetting = useGuardedSetting(playKey);
const log = shallowRef(restoreLog(dispatchSetting.initial));
const problem = ref('');
const issue = computed(()=>dispatchSetting.stale.value?'STALE_DISPATCH':problem.value||checkLog(log.value,query.value.revision));
function store(value){
  if(!dispatchSetting.save(value))return;
  log.value=value;
  problem.value='';
}
function request(input){
  if(issue.value||query.value.revision!==input.revision)return {...input,target:null};
  try{return playRequest(input,log.value);}
  catch(e){
    if(!(e instanceof RangeError))throw e;
    return {...input,target:null,invalid:e.message};
  }
}
function record(input,trips){
  // Two clicks can arrive before Vue replaces the dispatch/collection button.
  // The first successful write already moved this wave to the other state.
  if(dispatchSetting.stale.value || (trips?log.value?.pending:!log.value?.pending))return;
  try{
    if(trips)store(dispatch(input,log.value,trips));
    else store(claim(input,log.value));
  }catch(e){
    if(!(e instanceof RangeError))throw e;
    problem.value=e.message;
  }
}
const priority = ref('balanced');
rememberFields('underground',{dispatchPlan,priority});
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
  <BoxTeamPanel v-model:source="source" mode="underground" :dispatch-plan="dispatchPlan"
    :underground-focus="priority" :underground-request="request"
    :target="query.target" :context="query.context" :night="query.night">
    <template #settings="{box, revision, running, input, invalid}">
      <UndergroundBoxSettings :key="revision" ref="settings" :box="box" :revision="revision"
        :priority="priority" :day-minutes="planMinutes" :playing="!!log" @prioritize="prioritize"
        :saved="saved" :running="running" @remember="remember" @change="query=$event" />
      <UndergroundVisit v-if="log || issue || invalid" :log="log" :issue="issue||invalid"
        :input="input" :running="running" @store="store" @collect="record(input)" />
    </template>
    <template #steps="{steps, progress}">
      <UndergroundBoxSteps :steps="steps" :progress="progress" />
    </template>
    <template #result="{report, box, revision, input}">
      <UndergroundBoxResults v-if="!issue && input?.target && report.income && report.revision === revision" v-model:plan="dispatchPlan"
        :remaining="planMinutes-(input.resume?.now??query.context.undergroundResume?.now??0)" :borrow-tier="query.context.borrowTier"
        :report="report" :box="box" :revision="revision" :target="input.target" :night="query.night"
        :live="log" @send="record(input,$event)"
        :resume="query.context.undergroundResume" @record="settings.record($event)">
        <template #training="{ member }">{{ tasteText(member,statName) || t('无口味','No taste') }}</template>
      </UndergroundBoxResults>
    </template>
  </BoxTeamPanel>
</template>

<style scoped>
.box-team-panel :deep(.setup) {padding:0;border:0;background:transparent;}
.box-team-panel :deep(.output) { padding:0; background:transparent; border:0; }
.box-team-panel :deep(.restored) {font-weight:650;}
.box-team-panel :deep(.privacy) {padding:20px;align-items:center;gap:12px;}
.box-team-panel :deep(.privacy a) {display:inline-flex;align-items:center;border-radius:8px;min-height:44px;background:var(--wash);padding-inline:14px;}
.box-team-panel :deep(.actions .run) {min-height:44px;}
</style>
