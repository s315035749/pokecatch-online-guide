<script setup>
import { computed } from 'vue';
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';

// The shield uses fixed power, even if a member carries a different Dex bonus.
const props = defineProps({ bonus: [Number, String], fixedBonus: Number });
const { t } = useLocale();
const value = computed(() => {
  const n = props.fixedBonus ?? props.bonus;
  return Number.isFinite(n) ? '+' + n + '%' : '—';
});
const label = computed(() => (props.fixedBonus != null
  ? t('异色固定', 'Fixed shiny bonus','色違い固定ボーナス') : t('异色图鉴', 'Shiny Dex','色違い図鑑')) + ' ' + value.value);
</script>

<template>
  <span class="training-dex" role="img" :title="label" :aria-label="label">
    <img :src="withBase('/underground/shiny.svg')" width="16" height="16" alt="" />({{ value }})
  </span>
</template>

<style scoped>
.training-dex {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  font-size: 12px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex: none;
  vertical-align: middle;
}
.training-dex img { display: block; width: 16px; height: 16px; margin: 0; image-rendering: pixelated; }
</style>
