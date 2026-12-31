<script setup lang="ts">
import { computed, onMounted, provide, watch } from 'vue';
import { dataSymbol, useData, useRouter, withBase } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import './atlas.css';
import { closeQuickDex, quickDexId } from './utils/quickDex';
import { deferred } from './utils/deferred';
import SiteFooterLine from './components/SiteFooterLine.vue';
import { useLanguageFilters } from './utils/ja-shell.langs';
import { useLocale } from './utils/i18n';
import { themeForPage } from './utils/homeSidebar.mjs';

const { Layout } = DefaultTheme;
useLanguageFilters();
const data = useData();
const { page, site } = data;
provide(dataSymbol, {
  ...data,
  theme: computed(() => themeForPage(data.theme.value, page.value.relativePath))
});
const router = useRouter();
const QuickDexModal = deferred(() => import('./components/QuickDexModal.vue'));
watch(() => page.value.relativePath, closeQuickDex);
onMounted(() => {
  // The host serves one root 404.html. Restore the requested locale after hydration.
  watch(page, data => {
    if (!data.isNotFound) return;
    const locale = location.pathname.slice(site.value.base.length).match(/^(ja|en)\//)?.[0] ?? '';
    const relativePath = locale + '404.md';
    if (data.relativePath !== relativePath) router.route.data = { ...data, relativePath };
  }, { immediate: true });
  window.dispatchEvent(new Event('guide:ready'));
});
const { t, localePath } = useLocale();
const atlas = computed(() => {
  const path = page.value.relativePath.replace(/^(?:en|ja)\//, '').replace(/\.md$/, '');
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
        :aria-label="t('相关战斗规则', 'Related battle rules', '関連するバトルルール')"
      >
        <a :href="withBase(localePath('/reference/boss-aura#scope'))">{{ t('首领光环适用范围', 'When Boss Aura applies', 'ボスのオーラの適用範囲') }}</a>
        <a v-if="atlas === 'guide/legendary-challenges'" :href="withBase(localePath('/reference/boss-aura#elite'))">
          {{ t('精英挑战的超阶衰减', 'Excess ranks in Elite battles', 'エリート戦でのランク超過による補正') }}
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
