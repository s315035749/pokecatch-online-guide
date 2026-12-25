<script setup>
import { ref, shallowRef } from 'vue';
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
rememberFields('underground',{dispatchPlan,ownKey});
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
      <UndergroundBoxResults v-if="query.target && report.revision === revision" v-model:plan="dispatchPlan" v-model:own-key="ownKey"
        :report="report" :box="box" :revision="revision" :target="query.target" :night="query.night"
        :resume="query.context.undergroundResume" :borrow-tier="query.context.borrowTier" @record="settings.record($event)">
        <template #training="{ member }">{{ tasteText(member,statName) || t('无口味','No taste') }}</template>
      </UndergroundBoxResults>
    </template>
  </BoxTeamPanel>
</template>

<style scoped>
/* The shared arena always previews report.income/easy, never the alternative
   no-new-guest itinerary. Avoid showing a guest alongside an owned plan. */
.box-team-panel :deep(.workspace:has([data-own="true"]) .arena) { display:none; }
.box-team-panel :deep(.workspace:has([data-own="true"]) .setup) { border:1px solid var(--line);border-radius:10px; }
.box-team-panel :deep(.output) { padding:0; background:transparent; border:0; }
.box-team-panel :deep(.restored) {font-weight:650;}
.box-team-panel :deep(.privacy) {padding:20px;align-items:center;gap:12px;}
.box-team-panel :deep(.privacy a) {display:inline-flex;align-items:center;border-radius:8px;min-height:44px;background:var(--wash);padding-inline:14px;}
.box-team-panel :deep(.actions .run) {min-height:44px;}
</style>
