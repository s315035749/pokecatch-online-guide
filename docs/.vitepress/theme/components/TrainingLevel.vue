<script setup>
import { useLocale } from '../utils/i18n';

defineProps({ level: [Number, String] });
const { t } = useLocale();
</script>

<template>
  <span v-if="level != null && level !== ''" class="training-level" :title="t('等级 ', 'Level ','レベル ') + level">Lv.{{ level }}</span>
</template>

<style scoped>
.training-level { font-size: 13px; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
</style>
