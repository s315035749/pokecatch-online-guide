<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { tasteText } from '../utils/teamSimulation.mjs';
import { tasteText as simulatorText } from '../utils/tasteOptions.mjs';
import TrainingFlavors from './TrainingFlavors.vue';
import TrainingLevel from './TrainingLevel.vue';

const props = defineProps({
  member: { type: Object, required: true }, simulator: Boolean, hideTaste: Boolean,
  offLabel: String, changes: Array, inline: Boolean
});
const { t } = useLocale();
const parts = computed(() => {
  const m = props.member;
  if (props.hideTaste) return null;
  // An absent profile is different from an explicitly empty one. Keep the
  // simulator's panel precision; other cards use the original guide precision.
  if (!m.up && m.taste == null) return null;
  if (!m.up && m.taste &&
      (!Number.isFinite(m.tastePct) || !Number.isFinite(m.penaltyPct) || !m.penalty)) {
    // Legacy profiles may record just the liked/disliked stats. Don't invent
    // either a boost or a penalty by passing a partial build to the simulator.
    return [[m.taste, Number.isFinite(m.tastePct) ? '+' + m.tastePct + '%' : t('喜', 'Likes','好き')],
      [m.penalty, Number.isFinite(m.penaltyPct) ? '−' + m.penaltyPct + '%' : t('忌', 'Avoid','苦手')]];
  }
  const text = (props.simulator ? simulatorText : tasteText)(m, key => key);
  return text ? text.split(' / ').map(item => item.split(' ')) : [];
});
</script>

<template>
  <span class="training-details" :class="{ inline }">
    <TrainingLevel :level="member.level" :class="{ 'training-changed': changes?.includes('level') }" />
    <span v-if="parts" class="flavors" :class="{ 'training-changed': changes?.includes('taste') }">
      <TrainingFlavors v-if="parts.length" :parts="parts" />
      <span v-else class="plain">{{ offLabel || t('无口味', 'No taste','味未設定') }}</span>
    </span>
  </span>
</template>

<style scoped>
.training-details {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
  width: 100%;
  margin-top: 4px;
  gap: 3px 7px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  container: training / inline-size;
}
.training-details.inline { flex-direction: row; flex-wrap: wrap; margin-top: 1px; }
.flavors { display: flex; max-width: 100%; min-width: 0; }
.inline :deep(.training-flavors) { justify-content: flex-start; }
.plain { font-size: 12px; color: var(--vp-c-text-2); }
</style>
