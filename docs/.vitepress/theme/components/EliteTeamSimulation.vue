<script setup>
import { computed } from 'vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { elitePublicRequest } from '../utils/elitePublicSimulation.mjs';
import { useLocale } from '../utils/i18n';

const props = defineProps({ target: Object, ids: Array, builds: Array, measured: Object });
const { t } = useLocale();
const request = computed(() => props.measured ?? elitePublicRequest(props.target, props.ids, props.builds));
</script>

<template>
  <TeamSimulationLink v-if="request" :request="request" />
  <span v-else class="pc-meta">{{ t('缺少可复现的配队条件，暂不能带入模拟。', 'This build lacks the details needed for simulation.', '編成の再現に必要な条件が不足しているため、シミュレーションに移せません。') }}</span>
</template>
