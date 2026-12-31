<script setup>
import { useLocale } from '../utils/i18n';
defineProps({ enabled: { type:Boolean, required:true } });
const { t } = useLocale();
</script>

<template>
  <strong class="box-switch-state" :data-switch="enabled ? 'on' : 'off'">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
      <path d="M1 5h13l-3.5-3.5M15 11H2l3.5 3.5" />
    </svg>
    {{ enabled ? t('自动替换已开', 'Auto-switch on','自動交代オン') : t('自动替换已关', 'Auto-switch off','自動交代オフ') }}
  </strong>
</template>

<style scoped>
.box-switch-state {
  display:inline-flex; align-items:center; gap:6px; padding:4px 9px;
  color:#104e76; background:#ddeefc; border-radius:6px;
  font-size:14px; line-height:1.45; font-weight:750;
}
.box-switch-state[data-switch=off] {color:#804200;background:#ffedce}
.dark .box-switch-state {color:#bbdfff;background:#183d59}
.dark .box-switch-state[data-switch=off] {color:#ffda9f;background:#4e361c}
</style>
