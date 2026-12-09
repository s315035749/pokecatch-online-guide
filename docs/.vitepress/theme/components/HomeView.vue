<script setup lang="ts">
import { computed } from 'vue';
import { withBase } from 'vitepress';
import metaData from '../../data/meta.json';
import { version as siteVersion } from '../../../../package.json';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';
import DailyShinyRaidBanner from './DailyShinyRaidBanner.vue';
import FriendSafariBanner from './FriendSafariBanner.vue';
import SiteFooterLine from './SiteFooterLine.vue';

interface StageMon {
  id: number;
  nameZh: string;
  nameEn: string;
  accent: string;
}

const { t, tf, localePath } = useLocale();

const spriteUrl = (id: number) => pokemonSpriteUrl(id);
const dexTotal = metaData.counts?.pokedexTotal ?? 908;

const stageMons: StageMon[] = [
  { id: 6, nameZh: '喷火龙', nameEn: 'Charizard', accent: '#EE8130' },
  { id: 150, nameZh: '超梦', nameEn: 'Mewtwo', accent: '#F95587' },
  { id: 384, nameZh: '烈空坐', nameEn: 'Rayquaza', accent: '#6F35FC' },
  { id: 445, nameZh: '烈咬陆鲨', nameEn: 'Garchomp', accent: '#E2BF65' },
  { id: 493, nameZh: '阿尔宙斯', nameEn: 'Arceus', accent: '#A8A77A' },
  { id: 646, nameZh: '酋雷姆', nameEn: 'Kyurem', accent: '#6390F0' }
];

const versionLabel = computed(() =>
  tf('游戏版本 v{ver} · 网站版本 v{site}', 'Game v{ver} · Site v{site}', {
    ver: metaData.gameVersion,
    site: siteVersion
  })
);
</script>

<template>
  <div class="home-shell">
    <!-- 现代图鉴仪器风紧凑首屏横幅 -->
    <header class="home-hero">
      <div class="home-hero-main">
        <h1 class="home-title">{{ t('PokeCatch Online 攻略站', 'PokeCatch Online Guide') }}</h1>
        <p class="home-sub">
          {{
            tf(
              '地区开荒、养成路线、神兽与精英挑战、宝可方块首领、地下通道、糖果工厂、{n} 项互动图鉴与超级进化全资料。',
              'Progression teams, Growth Route, Legendary & Elite Challenges, Pokéblock Boss, Underground, Candy Factory, {n}-entry Pokédex, and Mega Evolution guide.',
              { n: dexTotal }
            )
          }}
        </p>
        <div class="home-actions">
          <a class="home-cta primary" :href="withBase(localePath('/guide/progression-teams'))">
            {{ t('开始地区开荒', 'Start Progression') }}
            <span class="cta-arrow" aria-hidden="true">→</span>
          </a>
          <a class="home-cta secondary" :href="withBase(localePath('/reference/pokedex'))">
            {{ t('查阅图鉴大全', 'Browse Pokédex') }}
          </a>
        </div>
        <div class="home-hero-facts">
          <span>{{ versionLabel }}</span>
        </div>
      </div>

      <!-- 右侧互动图鉴展台：消除大块空白，点击任意精灵即开临时图鉴 -->
      <div class="home-hero-stage" :aria-label="t('精选宝可梦快速图鉴', 'Featured Quick Pokédex')">
        <div class="stage-grid">
          <button
            v-for="mon in stageMons"
            :key="mon.id"
            type="button"
            class="stage-tile"
            :style="{ '--tile-accent': mon.accent }"
            :title="tf('点击查看 {name} 临时图鉴', 'Inspect {name} in Quick Pokédex', { name: t(mon.nameZh, mon.nameEn) })"
            @click="openQuickDex(mon.id)"
          >
            <img :src="spriteUrl(mon.id)" :alt="t(mon.nameZh, mon.nameEn)" width="52" height="52" decoding="async" />
            <span class="stage-name">{{ t(mon.nameZh, mon.nameEn) }}</span>
          </button>
        </div>
      </div>
    </header>

    <DailyShinyRaidBanner />

    <FriendSafariBanner />

    <SiteFooterLine />
  </div>
</template>

<style scoped>
.home-shell {
  max-width: 1320px;
  margin: 0;
  padding: 24px var(--pc-page-gutter, 32px) 52px;
}

/* 现代图鉴仪器风首屏横幅 */
.home-hero {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.28fr) minmax(300px, 0.92fr);
  align-items: center;
  gap: 24px 32px;
  padding: 28px 32px;
  border-radius: var(--pc-r-lg);
  border: 1px solid var(--pc-border);
  background:
    radial-gradient(circle at 0% 0%, rgba(217, 72, 52, 0.08) 0%, transparent 48%),
    radial-gradient(circle at 100% 100%, rgba(37, 99, 235, 0.05) 0%, transparent 46%),
    radial-gradient(color-mix(in srgb, var(--vp-c-text-3) 14%, transparent) 1px, transparent 1px),
    var(--pc-surface);
  background-size: auto, auto, 18px 18px, auto;
  box-shadow: var(--pc-shadow-sm);
  margin-bottom: 28px;
  overflow: hidden;
}

:global(.dark) .home-hero {
  background:
    radial-gradient(circle at 0% 0%, rgba(240, 106, 86, 0.14) 0%, transparent 50%),
    radial-gradient(circle at 100% 100%, rgba(59, 130, 246, 0.09) 0%, transparent 48%),
    radial-gradient(rgba(148, 163, 184, 0.1) 1px, transparent 1px),
    var(--pc-surface);
  background-size: auto, auto, 18px 18px, auto;
}

.home-hero-main {
  min-width: 0;
}

.home-title {
  margin: 0;
  font-size: clamp(26px, 2.7vw, 34px);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.18;
  color: var(--vp-c-text-1);
}

.home-sub {
  margin: 10px 0 0;
  font-size: 15px;
  color: var(--pc-muted);
  line-height: 1.6;
  max-width: 54ch;
}

.home-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 20px;
}

.home-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 40px;
  padding: 0 20px;
  border-radius: var(--pc-r-md);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  transition: transform 0.16s var(--pc-ease), background-color 0.16s var(--pc-ease), border-color 0.16s var(--pc-ease), color 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
}

.home-cta.primary {
  background: var(--vp-c-brand-1);
  color: #ffffff;
  box-shadow: 0 4px 14px color-mix(in srgb, var(--vp-c-brand-1) 30%, transparent);
}

.home-cta.primary:hover {
  background: var(--vp-c-brand-3);
  transform: translateY(-1px);
  box-shadow: 0 6px 18px color-mix(in srgb, var(--vp-c-brand-1) 38%, transparent);
}

.cta-arrow {
  transition: transform 0.16s var(--pc-ease);
}

.home-cta.primary:hover .cta-arrow {
  transform: translateX(3px);
}

.home-cta.secondary {
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  box-shadow: var(--pc-shadow-xs);
}

.home-cta.secondary:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  transform: translateY(-1px);
}

.home-hero-facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 16px;
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

/* 右侧互动图鉴展台 */
.home-hero-stage {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.stage-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  max-width: 390px;
}

.stage-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 10px 6px 8px;
  border-radius: var(--pc-r-md);
  border: 1px solid color-mix(in srgb, var(--tile-accent) 22%, var(--pc-border));
  background: radial-gradient(
    circle at 50% 42%,
    color-mix(in srgb, var(--tile-accent) 16%, var(--pc-surface)) 0%,
    var(--pc-surface) 76%
  );
  box-shadow: var(--pc-shadow-xs);
  cursor: pointer;
  transition: transform 0.16s var(--pc-ease), border-color 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
}

:global(.dark) .stage-tile {
  background: radial-gradient(
    circle at 50% 42%,
    color-mix(in srgb, var(--tile-accent) 26%, #232f44) 0%,
    var(--vp-c-bg-soft) 78%
  );
  border-color: color-mix(in srgb, var(--tile-accent) 32%, var(--pc-border));
}

.stage-tile:hover {
  transform: translateY(-2px);
  border-color: var(--tile-accent);
  box-shadow: var(--pc-shadow-sm);
}

.stage-tile img {
  width: 52px;
  height: 52px;
  object-fit: contain;
  image-rendering: pixelated;
}

.stage-name {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--vp-c-text-2);
  white-space: nowrap;
}

.stage-tile:hover .stage-name {
  color: var(--vp-c-text-1);
}

/* 响应式适配 */
@media (max-width: 1120px) {
  .home-hero {
    grid-template-columns: 1fr;
    padding: 24px;
  }
  .home-hero-stage {
    justify-content: flex-start;
  }
  .stage-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    max-width: none;
  }
}

@media (max-width: 640px) {
  .home-shell {
    padding: 18px 16px 36px;
  }
  .home-hero {
    padding: 20px;
    gap: 18px;
  }
  .stage-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
