<script setup>
import { ref, shallowRef } from 'vue';
import { boxRevision, readSetting, saveSetting, rememberFields } from '../utils/boxTeam/session';
import BoxTeamPanel from './BoxTeamPanel.vue';
import UndergroundBoxSettings from './UndergroundBoxSettings.vue';
import UndergroundBoxResults from './UndergroundBoxResults.vue';

const source = defineModel('source');
const settings = ref(null);
const query = shallowRef({target:null,context:{}});
const saved = shallowRef(readSetting('underground/form'));
const dispatchPlan = ref('income');
rememberFields('underground',{dispatchPlan});
function remember(state) {
  if (state.revision !== boxRevision()) return;
  saved.value = state;
  saveSetting('underground/form',state);
}
</script>

<template>
  <BoxTeamPanel v-model:source="source" mode="underground" :dispatch-plan="dispatchPlan"
    :target="query.target" :context="query.context" :night="query.night">
    <template #settings="{box, revision}">
      <UndergroundBoxSettings :key="revision" ref="settings" :box="box" :revision="revision"
        :saved="saved" @remember="remember" @change="query=$event" />
    </template>
    <template #result="{report, box, revision}">
      <UndergroundBoxResults v-if="query.target && report.revision === revision" v-model:plan="dispatchPlan"
        :report="report" :box="box" :revision="revision" :target="query.target" :night="query.night"
        :resume="query.context.undergroundResume" :borrow-tier="query.context.borrowTier" @record="settings.record($event)" />
    </template>
  </BoxTeamPanel>
</template>
