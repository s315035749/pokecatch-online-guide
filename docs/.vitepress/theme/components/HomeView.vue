<script setup lang="ts">
import { computed } from 'vue';
import { withBase } from 'vitepress';
import metaData from '../../data/meta.json';
import { version as siteVersion } from '../../../../package.json';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import DailyShinyRaidBanner from './DailyShinyRaidBanner.vue';
import SiteFooterLine from './SiteFooterLine.vue';

interface HomeCard {
  spriteId: number;
  accent: string;
  titleZh: string;
  titleEn: string;
  link: string;
  descZh: string;
  descEn: string;
  metaZh: string;
  metaEn: string;
  featured?: boolean;
  previewIds?: number[];
}

interface StageMon {
  id: number;
  nameZh: string;
  nameEn: string;
  accent: string;
}

const { t, tf, localePath } = useLocale();

const spriteUrl = (id: number) =>
  `${import.meta.env.BASE_URL}sprites/pokemon/${id}.png`;

const stageMons: StageMon[] = [
  { id: 6, nameZh: '喷火龙', nameEn: 'Charizard', accent: '#EE8130' },
  { id: 150, nameZh: '超梦', nameEn: 'Mewtwo', accent: '#F95587' },
  { id: 384, nameZh: '烈空坐', nameEn: 'Rayquaza', accent: '#6F35FC' },
  { id: 445, nameZh: '烈咬陆鲨', nameEn: 'Garchomp', accent: '#E2BF65' },
  { id: 493, nameZh: '阿尔宙斯', nameEn: 'Arceus', accent: '#A8A77A' },
  { id: 646, nameZh: '酋雷姆', nameEn: 'Kyurem', accent: '#6390F0' }
];

const teamCards: HomeCard[] = [
  {
    spriteId: 6,
    accent: '#EE8130',
    titleZh: '地区开荒',
    titleEn: 'Progression',
    link: '/guide/progression-teams',
    descZh: '六地区 102 章分章配队，支持御三家、化石与高门槛开关，联盟默认全 5 章单队不换人。',
    descEn: '102-chapter teams across 6 regions with starter, fossil, and restriction toggles plus single-team League clears.',
    metaZh: '6 地区 · 102 章 · 单队通联盟',
    metaEn: '6 Regions · 102 Chapters · No-Swap League'
  },
  /* 暂隐藏待校准栏目：挂机资源
  {
    spriteId: 150,
    accent: '#F95587',
    titleZh: '挂机资源',
    titleEn: 'AFK Farming',
    link: '/guide/farming',
    descZh: '高效率带练升级地图、纯刷金币排行、刷靛莓果与花岩怪灵魂指南。',
    descEn: 'Top Exp carry spots, pure Gold stages, Belue Berry & Spiritomb Soul rates, and AFK settings.',
    metaZh: '经验 · 金币 · 靛莓果 · 灵魂',
    metaEn: 'Exp · Gold · Belue · Souls'
  },
  */
  {
    spriteId: 384,
    accent: '#6F35FC',
    titleZh: '从零神兽',
    titleEn: 'Zero-to-All Route',
    link: '/guide/legendary-route',
    descZh: '3–4 只纯常规起步滚雪球 67/67 捕获追踪，含无骑士蜗牛全季节 10 波方案。',
    descEn: '67/67 legendary snowball tracker from 3–4 regular Pokémon, including an Escavalier-free 10-wave route.',
    metaZh: '67/67 追踪 · 10 波路线',
    metaEn: '67/67 Tracker · 10 Waves'
  },
  {
    spriteId: 487,
    accent: '#735797',
    titleZh: '精英挑战',
    titleEn: 'Elite Challenges',
    link: '/guide/legendary-challenges',
    descZh: '查看三种挑战的推荐配队、最低首通配置和胜率。',
    descEn: 'Find recommended teams, minimum first-clear builds, and win rates across three challenge modes.',
    metaZh: '67 神兽 · 6 地区联盟 · 8 传说超级团体战',
    metaEn: '67 Bosses · 6 Leagues · 8 Mega Raids'
  },
  /* 暂隐藏待校准栏目：宝可方块首领 / 地下通道 / 糖果工厂
  {
    spriteId: 143,
    accent: '#A8A77A',
    titleZh: '宝可方块首领',
    titleEn: 'Pokéblock Boss',
    link: '/guide/bloc-boss',
    descZh: '每日 150 秒 10 人输出战，全 16 只轮换首领顶配、纯非传说与通用懒人队。',
    descEn: '150s 10-slot daily DPS raid guides across 16 rotating bosses, with non-legendary presets.',
    metaZh: '16 轮换首领 · 10 人战',
    metaEn: '16 Bosses · 10-Slot Raid'
  },
  {
    spriteId: 445,
    accent: '#E2BF65',
    titleZh: '地下通道',
    titleEn: 'Underground',
    link: '/guide/underground',
    descZh: '6 大主题 12 队 36 只零重复排班，附裸 R0 与满配 R5 对比及懒人选将名单。',
    descEn: 'Zero-overlap 12-team (36 Pokémon) schedule across 6 themes with Bare R0 vs. Maxed R5 stats and flexible picks.',
    metaZh: '6 主题 · 12 队 36 只',
    metaEn: '6 Themes · 12 Teams'
  },
  {
    spriteId: 382,
    accent: '#6390F0',
    titleZh: '糖果工厂',
    titleEn: 'Candy Factory',
    link: '/guide/candy-factory',
    descZh: '50 层低保免换队稳拿 25 神奇糖，与每日 18 属性特化冲高层爆特大经验糖。',
    descEn: 'Zero-swap 50F team for 25 Rare Candies and 18 type-specialized push teams for Exp. Candy XL.',
    metaZh: '50 层低保 · 18 属性冲层',
    metaEn: '50F Safe · 18 Types'
  },
  */
  {
    spriteId: 493,
    accent: '#D99B26',
    titleZh: '世界首领',
    titleEn: 'World Boss',
    link: '/guide/world-boss',
    descZh: '每周 3 轮 18 人护盾排班与 80 秒封顶均衡，以及阿尔宙斯 24 小时 1% 捕获稳过与速刷队。',
    descEn: 'Weekly 3×6 shield lineups with 80s-cap balancing, plus 24h 1%-catch Arceus clear and speed-farm teams.',
    metaZh: '3 轮 18 人 · 阿尔宙斯捕获',
    metaEn: '3×6 Shield · Arceus Catch'
  }
];

const growthCards: HomeCard[] = [
  /* 暂隐藏待校准栏目：养成路线 / 异色推荐 / 口味优先 / 进阶优先 / 属性强度
  {
    spriteId: 649,
    accent: '#B7B7CE',
    titleZh: '养成路线',
    titleEn: 'Growth Route',
    link: '/guide/growth-route',
    descZh: '宝石、彩虹、红辣、蓝涩四条资源线协同排序，从裸 R0 开局平滑打通全精英形态与终局副本。',
    descEn: 'Coordinated Gem, Rainbow, Spicy, and Dry upgrade order from bare R0 through all Elite forms and endgame dungeons.',
    metaZh: '四轨时序 · 6 里程碑 · 全副本联动',
    metaEn: '4-Track Timeline · 6 Milestones',
    featured: true,
    previewIds: [646, 487, 473, 604]
  },
  {
    spriteId: 132,
    accent: '#A98FF3',
    titleZh: '异色推荐',
    titleEn: 'Shiny Priority',
    link: '/guide/shiny-priority',
    descZh: '四大终局非传说刷闪顺位，区分 1/8 孵蛋、化石复活与禁产蛋定点。',
    descEn: 'Non-legendary Shiny priority across 4 endgame modes, separating breeding, fossils, and fixed spawns.',
    metaZh: '二维象限 · 刷闪成本分级',
    metaEn: '2D Matrix · Shiny Cost'
  },
  {
    spriteId: 384,
    accent: '#7AC74C',
    titleZh: '口味优先',
    titleEn: 'Taste Priority',
    link: '/guide/taste-priority',
    descZh: '跨四大终局实测，分红蓝单色方块池排出最高性价比投喂顺位。',
    descEn: 'Best Spicy (Atk) and Dry (SpA) Pokéblock feeding order tested across all 4 endgame modes.',
    metaZh: '红辣 / 蓝涩分池排序',
    metaEn: 'Spicy & Dry Pools'
  },
  {
    spriteId: 646,
    accent: '#96D9D6',
    titleZh: '进阶优先',
    titleEn: 'Rank Priority',
    link: '/guide/rank-priority',
    descZh: '按传说、稀有、罕见三类宝石池独立排序，附双属性省材与 R1~R5 收益对照。',
    descEn: 'Gem Rank priority split by Legendary, Rare, and Uncommon pools with R1–R5 marginal gains.',
    metaZh: '三类宝石池 · R1~R5 收益',
    metaEn: '3 Gem Pools · R1–R5'
  },
  {
    spriteId: 493,
    accent: '#F7D02C',
    titleZh: '属性强度',
    titleEn: 'Type Tier List',
    link: '/guide/type-tier-list',
    descZh: '377 只终极形态按 18 属性统计 100 回合实战 DPR 与生存回合二维分布。',
    descEn: '100-round DPR vs. survival distribution across 377 final evolutions grouped by all 18 types.',
    metaZh: '18 属性 · 377 终极形态',
    metaEn: '18 Types · 377 Finals'
  }
  */
];

const dataCards: HomeCard[] = [
  {
    spriteId: 25,
    accent: '#F7D02C',
    titleZh: '图鉴大全',
    titleEn: 'Pokédex',
    link: '/reference/pokedex',
    descZh: '全 904 只分类检索，含口味推荐、游走刷新章节、关键道具掉落率与捕获进化信息。',
    descEn: 'All 904 entries with Taste picks, roaming chapters, item drops, catch rates, and evolutions.',
    metaZh: '904 条目 · 弹窗联动',
    metaEn: '904 Entries · Quick View'
  },
  {
    spriteId: 137,
    accent: '#EE99AC',
    titleZh: '游戏城',
    titleEn: 'Game Corner',
    link: '/reference/casino',
    descZh: '老虎机倍率省钱速算、5 区奖品独占避坑表与弹珠机闪光保底。',
    descEn: 'Exact slot EV math, 5-region exclusive prize filter, and Pachinko Shiny pity thresholds.',
    metaZh: '老虎机 EV · 奖品独占 · 保底',
    metaEn: 'Slot EV · Exclusives · Pity'
  },
  {
    spriteId: 201,
    accent: '#705746',
    titleZh: '解密方法',
    titleEn: 'Secrets & Puzzles',
    link: '/reference/secrets',
    descZh: '6 处传说石碑盲文/图腾破译、隐藏机关、特殊收集与 Lv.101 彩蛋汇总。',
    descEn: 'All 6 legendary tablet puzzles, hidden unlocks, special collections, and Lv.101 moves.',
    metaZh: '6 处石碑 · 盲文对照表',
    metaEn: '6 Tablets · Braille Key'
  }
];

const cardTitle = (c: HomeCard) => t(c.titleZh, c.titleEn);
const cardDesc = (c: HomeCard) => t(c.descZh, c.descEn);
const cardMeta = (c: HomeCard) => t(c.metaZh, c.metaEn);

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
            t(
              '地区开荒、神兽与精英挑战、904 项互动图鉴。',
              'Progression teams, Legendary Bosses and Elite Challenges, and a 904-entry interactive Pokédex.'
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

    <!-- 阵容配队：8 项在 4 列 Bento 网格中（4+4 完美满行） -->
    <section class="home-group">
      <div class="home-group-head">
        <span class="home-group-bar" />
        <h2 class="home-group-title">{{ t('阵容配队', 'Team Guides') }}</h2>
        <span class="home-group-count">{{ teamCards.length }}</span>
      </div>
      <div class="home-bento-4">
        <a
          v-for="c in teamCards"
          :key="c.link"
          class="home-card"
          :class="{ 'is-featured': c.featured, 'is-elite-challenges': c.link === '/guide/legendary-challenges' }"
          :style="{ '--card-accent': c.accent }"
          :href="withBase(localePath(c.link))"
        >
          <div class="hc-top">
            <div class="hc-sprite">
              <img :src="spriteUrl(c.spriteId)" :alt="cardTitle(c)" width="46" height="46" loading="lazy" decoding="async" />
            </div>
            <div class="hc-head-text">
              <span class="hc-title">{{ cardTitle(c) }}</span>
              <span class="hc-meta">{{ cardMeta(c) }}</span>
            </div>
            <span class="hc-arrow" aria-hidden="true">→</span>
          </div>
          <p class="hc-desc">{{ cardDesc(c) }}</p>
          <div v-if="c.previewIds?.length" class="hc-preview-strip" aria-hidden="true">
            <span v-for="pid in c.previewIds" :key="pid" class="hc-mini-dot">
              <img :src="spriteUrl(pid)" alt="" width="30" height="30" loading="lazy" decoding="async" />
            </span>
          </div>
        </a>
      </div>
    </section>

    <!-- 优先养成 -->
    <section v-if="growthCards.length" class="home-group">
      <div class="home-group-head">
        <span class="home-group-bar" />
        <h2 class="home-group-title">{{ t('优先养成', 'Priority & Tiers') }}</h2>
        <span class="home-group-count">{{ growthCards.length }}</span>
      </div>
      <div :class="growthCards.length === 1 ? 'home-bento-1' : 'home-bento-3'">
        <a
          v-for="c in growthCards"
          :key="c.link"
          class="home-card"
          :class="{ 'is-featured': c.featured }"
          :style="{ '--card-accent': c.accent }"
          :href="withBase(localePath(c.link))"
        >
          <div class="hc-top">
            <div class="hc-sprite">
              <img :src="spriteUrl(c.spriteId)" :alt="cardTitle(c)" width="46" height="46" loading="lazy" decoding="async" />
            </div>
            <div class="hc-head-text">
              <span class="hc-title">{{ cardTitle(c) }}</span>
              <span class="hc-meta">{{ cardMeta(c) }}</span>
            </div>
            <span class="hc-arrow" aria-hidden="true">→</span>
          </div>
          <p class="hc-desc">{{ cardDesc(c) }}</p>
          <div v-if="c.previewIds?.length" class="hc-preview-strip" aria-hidden="true">
            <span v-for="pid in c.previewIds" :key="pid" class="hc-mini-dot">
              <img :src="spriteUrl(pid)" alt="" width="30" height="30" loading="lazy" decoding="async" />
            </span>
          </div>
        </a>
      </div>
    </section>

    <!-- 数据资料：3 项在 3 列网格中（1+1+1 完美满行） -->
    <section class="home-group">
      <div class="home-group-head">
        <span class="home-group-bar" />
        <h2 class="home-group-title">{{ t('数据资料', 'Reference') }}</h2>
        <span class="home-group-count">{{ dataCards.length }}</span>
      </div>
      <div class="home-bento-3">
        <a
          v-for="c in dataCards"
          :key="c.link"
          class="home-card"
          :style="{ '--card-accent': c.accent }"
          :href="withBase(localePath(c.link))"
        >
          <div class="hc-top">
            <div class="hc-sprite">
              <img :src="spriteUrl(c.spriteId)" :alt="cardTitle(c)" width="46" height="46" loading="lazy" decoding="async" />
            </div>
            <div class="hc-head-text">
              <span class="hc-title">{{ cardTitle(c) }}</span>
              <span class="hc-meta">{{ cardMeta(c) }}</span>
            </div>
            <span class="hc-arrow" aria-hidden="true">→</span>
          </div>
          <p class="hc-desc">{{ cardDesc(c) }}</p>
        </a>
      </div>
    </section>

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

/* 栏目分组头 */
.home-group {
  margin-bottom: 26px;
}

.home-group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.home-group-bar {
  width: 3px;
  height: 15px;
  border-radius: 2px;
  background: var(--vp-c-brand-1);
}

.home-group-title {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--vp-c-text-1);
}

.home-group-count {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

/* Bento 网格：无孤儿卡片，所有行满格对齐 */
.home-bento-4 {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.home-bento-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.home-bento-1 {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
}

.home-card {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 16px 18px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-xs);
  text-decoration: none;
  color: inherit;
  transition: border-color 0.16s var(--pc-ease), transform 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
}

.home-card.is-featured {
  grid-column: span 2;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--card-accent, var(--vp-c-brand-1)) 8%, var(--pc-surface)) 0%,
    var(--pc-surface) 58%
  );
}

.home-card:hover {
  border-color: color-mix(in srgb, var(--card-accent, var(--vp-c-brand-1)) 70%, var(--vp-c-brand-1));
  transform: translateY(-2px);
  box-shadow: var(--pc-shadow-sm);
}

.hc-top {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}

.hc-sprite {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  background: radial-gradient(
    circle at 50% 52%,
    color-mix(in srgb, var(--card-accent, #7c8696) 20%, var(--pc-surface)) 0%,
    color-mix(in srgb, var(--card-accent, #7c8696) 6%, var(--vp-c-bg-soft)) 78%
  );
  border: 1px solid color-mix(in srgb, var(--card-accent, #7c8696) 20%, var(--pc-border));
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

:global(.dark) .hc-sprite {
  background: radial-gradient(
    circle at 50% 52%,
    color-mix(in srgb, var(--card-accent, #94a3b8) 30%, #253248) 0%,
    #161d2a 80%
  );
  border-color: color-mix(in srgb, var(--card-accent, #94a3b8) 30%, var(--pc-border));
}

.hc-sprite img {
  width: 44px;
  height: 44px;
  object-fit: contain;
  image-rendering: pixelated;
}

.hc-head-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.hc-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--vp-c-text-1);
  line-height: 1.3;
}

.hc-meta {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}

.is-elite-challenges .hc-top {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  row-gap: 4px;
}

.is-elite-challenges .hc-head-text {
  display: contents;
}

.is-elite-challenges .hc-meta {
  grid-area: 2 / 1 / 3 / -1;
  white-space: nowrap;
}

.hc-arrow {
  font-size: 14px;
  font-weight: 700;
  color: var(--vp-c-text-3);
  transition: transform 0.16s var(--pc-ease), color 0.16s var(--pc-ease);
  flex-shrink: 0;
}

.home-card:hover .hc-arrow {
  transform: translateX(3px);
  color: var(--vp-c-brand-1);
}

.hc-desc {
  margin: 0;
  font-size: var(--pc-fs-sm);
  line-height: 1.58;
  color: var(--pc-muted);
}

.hc-preview-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed color-mix(in srgb, var(--pc-border) 80%, transparent);
}

.hc-mini-dot {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.hc-mini-dot img {
  width: 30px;
  height: 30px;
  object-fit: contain;
  image-rendering: pixelated;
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
  .home-bento-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .home-bento-3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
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
  .home-bento-4,
  .home-bento-3 {
    grid-template-columns: 1fr;
  }
  .home-card.is-featured {
    grid-column: span 1;
  }
}
</style>
