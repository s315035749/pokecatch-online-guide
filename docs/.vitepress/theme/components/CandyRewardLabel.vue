<script lang="ts">
export const candyKinds = ['rare', 'xl', 'big'] as const;
const icons = {
  rare: 'underground/rare-candy.png',
  xl: 'candy-factory/exp-candy-xl.png',
  big: 'candy-factory/exp-candy-big.png'
};
</script>

<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';

const props = defineProps<{ kind: typeof candyKinds[number] }>();
const { t } = useLocale();
const base = import.meta.env.BASE_URL;
const name = computed(() => ({
  rare: t('神奇糖果', 'Rare Candy', 'ふしぎなアメ'),
  xl: t('XL 经验糖', 'XL Exp. Candy', 'けいけんアメXL'),
  big: t('特大经验糖', 'Mega XL Exp. Candy', 'けいけんアメXXL')
})[props.kind]);
</script>

<template>
  <img class="candy-icon" :src="base + icons[kind]" :title="name" :alt="name" width="32" height="32" />
</template>

<style scoped>
.candy-icon {
  display: inline-block; vertical-align: middle; width: var(--candy-size, 28px);
  height: auto; image-rendering: pixelated;
}
</style>
