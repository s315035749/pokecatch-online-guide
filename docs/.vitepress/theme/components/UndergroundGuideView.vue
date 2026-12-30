<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref } from 'vue';
import { withBase } from 'vitepress';
import { undergroundGuideMode } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import UndergroundBoxPlanner from './UndergroundBoxPlanner.vue';

const UndergroundDailyBatches = defineAsyncComponent(() => import('./UndergroundDailyBatches.vue'));
const { localePath } = useLocale();
const source = ref<'public' | 'box'>('public');
onMounted(() => {
  undergroundGuideMode.value = 'push';
  if (window.location.hash === '#sec-geode-shop') {
    window.location.replace(withBase(localePath('/reference/mega?tab=rules#sec-geode-shop')));
  }
});
</script>

<template>
  <div class="ug-wrap">
    <UndergroundBoxPlanner v-model:source="source" />
    <div v-show="source === 'public'" class="ug-public">
      <UndergroundDailyBatches :active="source === 'public'" />
    </div>
  </div>
</template>

<style scoped>
.ug-wrap {
  --ug-tone:#125883;
  --ug-good:#096957;
  --ug-wash:color-mix(in srgb,var(--ug-tone) 7%,var(--pc-surface));
  --ug-border:color-mix(in srgb,var(--ug-tone) 19%,var(--pc-surface));
  container: underground / inline-size;
  min-width: 0;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.dark .ug-wrap { --ug-tone:#8ad8ff; --ug-good:#78e6c6; }
.ug-public {
  --ink:#125883;
  --accent:var(--ug-tone);
  --tint:var(--ug-wash);
  --stamp:#0b3e60;
  --keyline:var(--ug-border);
  --vp-c-brand-1:var(--ug-tone);
  --vp-c-brand-3:#125883;
  --vp-c-brand-soft:var(--ug-wash);
}
.ug-wrap :deep(.box-team-panel) { margin-bottom:12px; }
.ug-wrap :deep(.panel-head) { gap:10px; }
.ug-wrap :deep(.inventory strong) { font-size:15px; padding:7px 12px; }
.ug-wrap :deep(.source button:focus-visible) { outline:3px solid var(--ug-tone); outline-offset:3px; }
.ug-public :is(button,summary,select):focus-visible { outline:3px solid var(--accent); outline-offset:2px; }
</style>
