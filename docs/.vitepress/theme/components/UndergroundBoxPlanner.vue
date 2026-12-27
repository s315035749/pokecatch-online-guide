<script setup>
import { onMounted, onBeforeUnmount, ref, shallowRef } from 'vue';
import { raidWindow } from '../utils/legendaryRaidSchedule';
import { boxRevision, readSetting, saveSetting, rememberFields } from '../utils/boxTeam/session';
import { useLocale } from '../utils/i18n';
import { tasteText } from '../utils/teamSimulation.mjs';
import BoxTeamPanel from './BoxTeamPanel.vue';
import UndergroundBoxSettings from './UndergroundBoxSettings.vue';
import UndergroundBoxResults from './UndergroundBoxResults.vue';

const { t } = useLocale();
const statName = key => ({atk:t('物攻','Atk'),spa:t('特攻','SpA'),def:t('物防','Def'),spd:t('特防','SpD'),spe:t('速度','Spe')})[key];
const source = defineModel('source');
const settings = ref(null);
const query = shallowRef({target:null,context:{}});
const saved = shallowRef(readSetting('underground/form'));
const ownKey = ref('');
const dispatchPlan = ref('income');
const remaining = ref();
let timer;
function updateClock() {
  const now=Date.now();
  remaining.value=(raidWindow(now).expires-now)/60000;
}
onMounted(()=>{
  updateClock();
  timer=setInterval(updateClock,30000);
  window.addEventListener('focus',updateClock);
});
onBeforeUnmount(()=>{
  clearInterval(timer);
  window.removeEventListener('focus',updateClock);
});
const preferenceKey = ref('');
rememberFields('underground',{dispatchPlan,ownKey,preferenceKey});
function remember(state) {
  if (state.revision !== boxRevision()) return;
  saved.value = state;
  saveSetting('underground/form',state);
}
</script>

<template>
  <BoxTeamPanel v-model:source="source" mode="underground" :dispatch-plan="dispatchPlan"
    :target="query.target" :context="query.context" :night="query.night">
    <template #settings="{box, revision, running}">
      <UndergroundBoxSettings :key="revision" ref="settings" :box="box" :revision="revision"
        :saved="saved" :running="running" @remember="remember" @change="query=$event" />
    </template>
    <template #result="{report, box, revision}">
      <UndergroundBoxResults v-if="query.target && report.revision === revision" v-model:plan="dispatchPlan" v-model:own-key="ownKey"
        v-model:preference-key="preferenceKey" :remaining="remaining"
        :report="report" :box="box" :revision="revision" :target="query.target" :night="query.night"
        :resume="query.context.undergroundResume" :borrow-tier="query.context.borrowTier" @record="settings.record($event)">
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
