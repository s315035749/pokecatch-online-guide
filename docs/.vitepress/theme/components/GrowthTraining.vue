<script setup>
import { useLocale } from '../utils/i18n';
import TrainingFlavors from './TrainingFlavors.vue';
import TrainingRank from './TrainingRank.vue';

// A route stage records a positive feeding step and (sometimes) a preference
// pair. Neither the negative percentage nor a regional Dex is supplied.
defineProps({ rank: Number, boost: String, pair: Array, inline: Boolean });
const { t } = useLocale();
</script>

<template>
  <span class="progress-build" :class="{ inline }">
    <span class="step">
      <span v-if="!inline && rank === 0 && boost === ''">{{ t('裸', 'Bare', '未強化') }}</span>
      <TrainingRank :rank="rank" />
    </span>
    <slot />
    <TrainingFlavors v-if="boost && pair" :pair="pair" :boost="boost" />
    <span v-else-if="boost">{{ boost }}</span>
    <span v-else-if="!inline && boost === '' && rank !== 0">{{ t('无口味', 'No taste', '味の好みなし') }}</span>
  </span>
</template>

<style scoped>
.progress-build { width: 100%; gap: 5px; flex-direction: column; font-size: 12px; overflow-wrap: anywhere; container: training / inline-size; }
.progress-build, .step { display: flex; align-items: center; }
.step { width: 100%; color: var(--vp-c-text-2); }
.inline { flex-wrap: wrap; flex-direction: row; width: auto; max-width: 100%; container-type: normal; gap: 3px 6px; }
.inline .step { width: auto; }
.inline .training-rank { font-size: 13px; }
</style>
