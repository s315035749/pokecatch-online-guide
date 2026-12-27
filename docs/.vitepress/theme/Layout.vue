<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { useData, withBase } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import './atlas.css';
import { closeQuickDex, quickDexId } from './utils/quickDex';
import { deferred } from './utils/deferred';
import SiteFooterLine from './components/SiteFooterLine.vue';
import { useLocale } from './utils/i18n';

const { Layout } = DefaultTheme;
const { page } = useData();
const QuickDexModal = deferred(() => import('./components/QuickDexModal.vue'));
watch(() => page.value.relativePath, closeQuickDex);
onMounted(() => window.dispatchEvent(new Event('guide:ready')));
const { t, localePath } = useLocale();
const atlas = computed(() => {
  const path = page.value.relativePath.replace(/^en\//, '').replace(/\.md$/, '');
  return /^(guide|reference|tools)\//.test(path) ? path : undefined;
});
const artwork = {
  '--atlas-marks': `url(${withBase('/atlas/marks.png')})`,
  '--atlas-places': `url(${withBase('/atlas/places.png')})`
};
</script>

<template>
  <Layout :data-atlas="atlas" :style="artwork">
    <template #doc-after>
      <nav
        v-if="atlas === 'guide/legendary-route' || atlas === 'reference/legendary-obtaining' || atlas === 'guide/legendary-challenges'"
        class="aura-related"
        :aria-label="t('相关战斗规则', 'Related battle rules')"
      >
        <a :href="withBase(localePath('/reference/boss-aura#scope'))">{{ t('首领光环适用范围', 'When Boss Aura applies') }}</a>
        <a v-if="atlas === 'guide/legendary-challenges'" :href="withBase(localePath('/reference/boss-aura#elite'))">
          {{ t('精英挑战的超阶衰减', 'Excess ranks in Elite battles') }}
        </a>
      </nav>
      <SiteFooterLine />
    </template>
    <template #layout-bottom>
      <QuickDexModal v-if="quickDexId !== null" />
    </template>
  </Layout>
</template>

<style scoped>
.aura-related {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin-top: 20px;
  font-size: var(--pc-fs-sm);
}
.aura-related a {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
