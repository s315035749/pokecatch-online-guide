<script setup lang="ts">
import { computed } from 'vue';
import { useData, withBase } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import './atlas.css';
import QuickDexModal from './components/QuickDexModal.vue';
import SiteFooterLine from './components/SiteFooterLine.vue';

const { Layout } = DefaultTheme;
const { page } = useData();
const atlas = computed(() => {
  const path = page.value.relativePath.replace(/^en\//, '').replace(/\.md$/, '');
  return /^(guide|reference)\//.test(path) ? path : undefined;
});
const artwork = {
  '--atlas-marks': `url(${withBase('/atlas/marks.png')})`,
  '--atlas-places': `url(${withBase('/atlas/places.png')})`
};
</script>

<template>
  <Layout :data-atlas="atlas" :style="artwork">
    <template #doc-after>
      <SiteFooterLine />
    </template>
    <template #layout-bottom>
      <QuickDexModal />
    </template>
  </Layout>
</template>
