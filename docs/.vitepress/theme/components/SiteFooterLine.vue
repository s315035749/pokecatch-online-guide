<script setup lang="ts">
import { computed } from 'vue';
import { useData } from 'vitepress';
import metaData from '../../data/meta.json';
import { data as farmingRelease } from '../utils/farmingRelease.data';
import { version as siteVersion } from '../../../../package.json';
import { useLocale } from '../utils/i18n';

const props = defineProps<{ atHeading?: boolean }>();
declare const __PC_LOCAL_GAME_VERSION__: string;
const { page } = useData();
const isFarming = computed(() => !props.atHeading && page.value.relativePath.replace(/^en\//, '') === 'guide/farming.md');
const gameVersion = computed(() => isFarming.value ? farmingRelease.version : __PC_LOCAL_GAME_VERSION__);
const { t, tf } = useLocale();
const syncedDate = computed(() => isFarming.value ? farmingRelease.updatedAt : (metaData.syncedAt || '').slice(0, 10));
</script>

<template>
  <component :is="atHeading ? 'div' : 'footer'" class="site-footer-line" :class="{ 'site-metadata-heading': atHeading }">
    <template v-if="atHeading">{{ t('全站信息：', 'Site info: ') }}</template>
    <template v-if="isFarming">{{ tf('挂机模拟版本 v{ver} · 网站版本 v{site}', 'Farming engine v{ver} · Site v{site}', { ver: gameVersion, site: siteVersion }) }}</template>
    <template v-else>{{ tf('游戏版本 v{ver} · 网站版本 v{site}', 'Game v{ver} · Site v{site}', { ver: gameVersion, site: siteVersion }) }}</template>
    <template v-if="syncedDate"> · {{ tf('数据更新于 {date}', 'Data updated {date}', { date: syncedDate }) }}</template>
  </component>
</template>

<style scoped>
.site-footer-line {
  margin-top: 48px;
  padding-top: 16px;
  border-top: 1px solid var(--pc-border);
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}
.site-metadata-heading {
  margin-top: 8px;
  padding-top: 0;
  border-top: 0;
}
</style>
