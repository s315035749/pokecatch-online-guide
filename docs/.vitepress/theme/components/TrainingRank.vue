<script setup>
import { useLocale } from '../utils/i18n';

defineProps({ rank: Number });
const { t } = useLocale();
</script>

<template>
  <span v-if="rank != null" class="training-rank" :title="t('进阶 R', 'Rank R','ランク R') + rank">R{{ rank }}</span>
</template>

<style scoped>
.training-rank {
  flex: none;
  margin-inline-start: auto;
  padding-inline-end: 2px;
  color: var(--vp-c-text-1);
  font: italic 750 16px/1.2 system-ui, sans-serif;
  letter-spacing: -.025em;
  white-space: nowrap;
}
</style>
