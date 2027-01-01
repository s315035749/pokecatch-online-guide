<script setup lang="ts">
import { ref } from 'vue';
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';
import DailyShinyRaidBanner from './DailyShinyRaidBanner.vue';
import FriendSafariBanner from './FriendSafariBanner.vue';
import LegendaryRaidBanner from './LegendaryRaidBanner.vue';
import TradeMarketBanner from './TradeMarketBanner.vue';
import ChapterRaidSchedule from './ChapterRaidSchedule.vue';
import SiteFooterLine from './SiteFooterLine.vue';

const { t, localePath } = useLocale();
const market = ref<InstanceType<typeof TradeMarketBanner>>();
const chapter = ref<InstanceType<typeof ChapterRaidSchedule>>();
const signs = {
  '--daily-sign': `url(${withBase('/home/shiny.png')})`,
  '--safari-sign': `url(${withBase('/home/safari.png')})`,
  '--market-sign': `url(${withBase('/home/market.svg')})`,
  '--chapter-sign': `url(${withBase('/home/summit.png')})`
};
</script>

<template>
  <div class="home-shell" :style="signs">
    <DailyShinyRaidBanner>
      <nav class="home-links" :aria-label="t('常用攻略', 'Quick links', 'よく使う攻略情報')">
        <!-- Native hash links move keyboard focus to the section as well as scrolling. -->
        <a class="vp-raw" href="#legend-raid-title">
          {{ t('周二团战', 'Tuesday raids', '火曜レイド') }}<span class="vpi-arrow-down" aria-hidden="true" />
        </a>
        <a class="vp-raw" href="#trade-market-title">
          {{ market?.jumpLabel || t('交易市场', 'Trade market', '取引市場') }}<span class="vpi-arrow-down" aria-hidden="true" />
        </a>
        <a class="vp-raw" href="#chapter-raid-title">
          {{ chapter?.jumpLabel || t('章节时间表', 'Chapter raids', 'チャプターレイド') }}<span class="vpi-arrow-down" aria-hidden="true" />
        </a>
        <a :href="withBase(localePath('/guide/progression-teams'))">
          {{ t('地区开荒', 'Progression', '地方別攻略') }}<span class="vpi-arrow-right" aria-hidden="true" />
        </a>
        <a :href="withBase(localePath('/reference/pokedex'))">
          {{ t('宝可梦图鉴', 'Pokédex', 'ポケモン図鑑') }}<span class="vpi-arrow-right" aria-hidden="true" />
        </a>
      </nav>
    </DailyShinyRaidBanner>
    <FriendSafariBanner />
    <LegendaryRaidBanner />
    <TradeMarketBanner ref="market" />
    <ChapterRaidSchedule ref="chapter" />
    <SiteFooterLine />
  </div>
</template>

<style scoped>
.home-shell {
  --home-accent: color-mix(in srgb, var(--vp-c-brand-1) 80%, var(--vp-c-text-1));
  --pc-fs-xs: 13px;
  --pc-fs-sm: 14px;
  max-width: 1240px;
  margin-inline: auto;
  padding: 32px var(--pc-page-gutter, 32px) 44px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  line-height: 1.5;
  color: var(--vp-c-text-1);
}
.home-shell > section + section {
  margin-top: 32px;
  padding-top: 26px;
  border-top: 2px solid var(--pc-border);
}
.home-shell :deep(#daily-raids-title) {
  --sign: var(--daily-sign);
  --paint: #b2313e;
  --edge: #ff8768;
}
.home-shell :deep(#friend-safari-title) {
  --sign: var(--safari-sign);
  --paint: #086353;
  --edge: #5bd398;
}
.home-shell :deep(#legend-raid-title) {
  --sign: var(--chapter-sign);
  --paint: #155782;
  --edge: #73d9ff;
}
.home-shell :deep(#trade-market-title) {
  --sign: var(--market-sign);
  --paint: #90441b;
  --edge: #ffc461;
}
.home-shell :deep(#chapter-raid-title) {
  --sign: var(--chapter-sign);
  --paint: #494196;
  --edge: #aa9bff;
}
.home-shell :deep(:is(h1, h2)) {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  max-width: 100%;
  scroll-margin-top: 128px;
  text-wrap: balance;
  margin: 0 0 4px;
  padding: 4px 36px 5px 10px;
  border: 0;
  color: white;
  font-size: 26px;
  line-height: 1.25;
  font-weight: 900;
  letter-spacing: 0;
  text-shadow: 0 2px 0 #11182e55;
  filter: drop-shadow(0 3px 0 color-mix(in srgb, var(--paint) 55%, #121627));
}
.home-shell :deep(h1) { font-size: 30px; }
.home-shell :deep(:is(h1, h2)::before) {
  content: '';
  flex: none;
  width: 44px;
  height: 44px;
  background: var(--sign) center / contain no-repeat;
  image-rendering: pixelated;
}
.home-shell :deep(:is(h1, h2)::after) {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 0;
  background: var(--paint);
  border-top: 3px solid var(--edge);
  clip-path: polygon(0 5px,5px 5px,5px 0,100% 0,100% 16%,calc(100% - 6px) 16%,calc(100% - 6px) 33%,calc(100% - 12px) 33%,calc(100% - 12px) 66%,calc(100% - 6px) 66%,calc(100% - 6px) 83%,100% 83%,100% 100%,5px 100%,5px calc(100% - 5px),0 calc(100% - 5px));
}
.home-links, .home-links a {
  display: flex;
  align-items: center;
}
.home-links { gap: 0 20px; flex-wrap: wrap; }
.home-links a {
  gap: 5px;
  min-height: 36px;
  font-weight: 600;
  color: var(--pc-muted);
}
.home-links span { color: var(--home-accent); }
.home-links a[href^="#"] { color: var(--vp-c-text-1); font-weight: 700; }
.home-links a:hover { color: var(--home-accent); text-decoration: underline; }
.home-shell :deep(:is(a, button, summary):focus-visible) {
  outline: 2px solid var(--home-accent);
  outline-offset: 2px;
}
.home-shell :deep(.site-footer-line) { margin-top: 24px; font-size: 13px; }
@media (max-width: 720px) {
  .home-shell { padding: 18px 16px 32px; }
  .home-shell > section + section { margin-top: 20px; padding-top: 18px; }
  .home-shell :deep(:is(h1, h2)) { padding: 4px 23px 4px 5px; gap: 5px; font-size: 20px; }
  .home-shell :deep(h1) { font-size: 22px; }
  .home-shell :deep(:is(h1, h2)::before) { width: 32px; height: 32px; }
  .home-shell :deep(.feature-version.version-home) { margin-inline-start: 3px; padding-inline: 6px; }
  .home-links { gap: 0 12px; font-size: 13px; }
  .home-links a { min-height: 34px; gap: 3px; }
}
@media (max-width: 480px) {
  .home-links { display: grid; grid-template-columns: repeat(2, auto); column-gap: 18px; }
  .home-shell :deep(:is(h1, h2)) { font-size: 18px; }
}
@media (max-width: 359px) {
  .home-shell :deep(:is(h1, h2)) { font-size: 17px; }
  .home-shell:lang(ja) :deep(h1) { font-size: 16px; gap: 3px; }
  .home-shell :deep(:is(h1, h2)::before) { width: 26px; height: 26px; }
}
</style>
