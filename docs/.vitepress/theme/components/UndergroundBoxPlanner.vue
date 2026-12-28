<script setup>
import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue';
import { raidWindow } from '../utils/legendaryRaidSchedule';
import { boxRevision, readSetting, saveSetting, rememberFields } from '../utils/boxTeam/session';
import { useLocale } from '../utils/i18n';
import { tasteText } from '../utils/teamSimulation.mjs';
import BoxTeamPanel from './BoxTeamPanel.vue';
import UndergroundBoxSettings from './UndergroundBoxSettings.vue';
import UndergroundBoxResults from './UndergroundBoxResults.vue';
import UndergroundBoxSteps from './UndergroundBoxSteps.vue';

const { t } = useLocale();
const statName = key => ({atk:t('物攻','Atk'),spa:t('特攻','SpA'),def:t('物防','Def'),spd:t('特防','SpD'),spe:t('速度','Spe')})[key];
const source = defineModel('source');
const settings = ref(null);
const query = shallowRef({target:null,context:{}});
const saved = shallowRef(readSetting('underground/form'));
const dispatchPlan = ref('income');
const remaining = ref();
const midnight = ref();
const dayMinutes = ref(1440);
// The next Paris midnight is stable for the whole day, including clock
// changes. A ticking remaining-minutes prop must not cancel an active run.
const context = computed(()=>({...query.value.context,undergroundExpires:midnight.value}));
let timer;
function updateClock() {
  const now=Date.now();
  const {starts,expires}=raidWindow(now);
  midnight.value=expires;
  dayMinutes.value=(expires-starts)/60000;
  const ms=midnight.value-now;
  remaining.value=ms/60000;
  clearTimeout(timer);
  timer=setTimeout(updateClock,Math.min(30000,ms));
}
onMounted(()=>{
  updateClock();
  window.addEventListener('focus',updateClock);
  window.addEventListener('pageshow',updateClock);
});
onBeforeUnmount(()=>{
  clearTimeout(timer);
  window.removeEventListener('focus',updateClock);
  window.removeEventListener('pageshow',updateClock);
});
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
    :underground-focus="priority"
    :target="query.target" :context="context" :night="query.night">
    <template #settings="{box, revision, running}">
      <UndergroundBoxSettings :key="revision" ref="settings" :box="box" :revision="revision"
        :priority="priority" :day-minutes="dayMinutes" @prioritize="prioritize"
        :saved="saved" :running="running" @remember="remember" @change="query=$event" />
    </template>
    <template #steps="{steps, progress}">
      <UndergroundBoxSteps :steps="steps" :progress="progress" />
    </template>
    <template #result="{report, box, revision}">
      <UndergroundBoxResults v-if="query.target && report.revision === revision" v-model:plan="dispatchPlan"
        :remaining="remaining" :midnight="midnight"
        :report="report" :box="box" :revision="revision" :target="query.target" :night="query.night"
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
