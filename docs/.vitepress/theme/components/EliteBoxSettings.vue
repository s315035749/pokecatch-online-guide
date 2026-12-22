<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { challengeRegion, eliteScope, eliteNight } from '../utils/eliteBoxGate.mjs';
import { sideForSimulation, useBoxClock } from '../utils/boxTeam/simulation.mjs';
import { rememberFields } from '../utils/boxTeam/session';

const props = defineProps<{
  box: {linkTo?: string | null; mons: unknown[]};
  revision: number | string;
  target: {id: number | string; tier: number};
}>();
const emit = defineEmits<{
  change: [value: {ready: boolean; night: boolean; context: Record<string, unknown>}];
}>();
const { t, tf, regionName } = useLocale();
const { night } = useBoxClock();
const phase = computed(() => eliteNight(props.target.id, night.value));
const region = computed(() => challengeRegion(props.target));
const side = computed(() => sideForSimulation(props.box, region.value));
const choice = ref('');
rememberFields('elite/'+region.value,{choice});
const context = computed(() => ({
  simulation: true,
  linkTo: side.value !== undefined ? side.value : choice.value === 'home' ? null : choice.value || undefined
}));
const check = computed(() => eliteScope({ ...props, night: phase.value, context: context.value }));
watch(check, value => emit('change', {
  ready: value.status === 'ready', night: phase.value, context: context.value
}), {immediate:true});
</script>

<template>
  <section v-if="side === undefined || check.status !== 'ready'" class="eb-settings" data-elite-settings>
    <label v-if="side === undefined">
      {{ tf('这份旧 Box 分为两地。{region}属于哪一侧？','This older Box has two sides. Which includes {region}?',{region:regionName(region)}) }}
      <select v-model="choice" class="pc-select" data-elite-field="linkTo">
        <option value="" disabled>{{ t('选择地区归属','Choose side') }}</option>
        <option value="home">{{ t('原有地区','Home side') }}</option>
        <option :value="region">{{ t('正在连接的新地区','Newly linked side') }}</option>
      </select>
    </label>
    <div v-if="check.reason === 'NO_LEGAL_TEAM'" role="status" data-elite-issue="NO_LEGAL_TEAM">
      {{ t('这个地区没有可出战的成员，请检查地区归属和派遣情况。','No eligible members here. Check the region and active expeditions.') }}
    </div>
    <div v-else-if="check.status === 'invalid'" role="status">{{ t('请检查目标和 Box 文件。','Check your target and Box file.') }}</div>
  </section>
</template>

<style scoped>
.eb-settings { font-size:14px;color:var(--vp-c-text-2); }
.eb-settings label { display:grid;gap:5px; }
.eb-settings select { width:min(100%,320px);min-height:40px; }
</style>
