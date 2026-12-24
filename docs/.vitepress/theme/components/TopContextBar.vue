<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vitepress';
import chaptersData from '../../data/chapters.json';
import { useLocale } from '../utils/i18n';
import {
  candyTier,
  candySource,
  casinoTab,
  challengeRegion,
  DEX_REGIONS,
  farmingTab,
  megaTab,
  megaDetail,
  pokedexRegion,
  priorityDim,
  priorityTier,
  priorityTopN,
  progressionRegion,
  REGIONS,
  secretCategory,
  typeBuild,
  typeCategory,
  typeDim,
  undergroundTheme,
  undergroundGuideMode,
  worldBossPhase,
  type PriorityDimKey,
  type PriorityTopN,
  type MegaTabKey,
  type SecretCategoryKey,
  type TypeBuildKey,
  type TypeDimKey,
  type UndergroundThemeKey
} from '../utils/pageContext';

const route = useRoute();
const { t, regionName } = useLocale();

const CHALLENGE_REGIONS = DEX_REGIONS;

const UNDERGROUND_THEMES: { key: UndergroundThemeKey; zh: string; en: string }[] = [
  { key: 'flooded', zh: '淹没洞窟', en: 'Flooded' },
  { key: 'volcanic', zh: '熔岩洞窟', en: 'Volcanic' },
  { key: 'crystal', zh: '结晶洞窟', en: 'Crystal' },
  { key: 'dark', zh: '幽暗洞窟', en: 'Dark' },
  { key: 'ancient', zh: '远古洞窟', en: 'Ancient' },
  { key: 'galleries', zh: '普通坑道', en: 'Galleries' }
];

const regionCounts = computed(() => {
  const counts: Record<string, number> = {};
  const list = (chaptersData as { chapters?: { region: string }[] }).chapters || [];
  for (const ch of list) counts[ch.region] = (counts[ch.region] || 0) + 1;
  return counts;
});

const path = computed(() => route.path.replace(/\.html$/, '').replace(/\/$/, '') || '/');

const pageKind = computed(() => {
  const p = path.value;
  if (p.endsWith('/guide/progression-teams')) return 'progression';
  if (p.endsWith('/guide/farming')) return 'farming';
  if (p.endsWith('/guide/candy-factory')) return 'candy';
  if (p.endsWith('/guide/world-boss')) return 'world-boss';
  if (p.endsWith('/guide/legendary-challenges')) return 'challenges';
  if (p.endsWith('/guide/underground')) return 'underground';
  if (
    p.endsWith('/guide/shiny-priority') ||
    p.endsWith('/guide/taste-priority') ||
    p.endsWith('/guide/rank-priority')
  ) {
    return 'priority-2d';
  }
  if (p.endsWith('/guide/shiny-rank-priority')) {
    return 'priority';
  }
  if (p.endsWith('/guide/type-tier-list')) return 'type-tier';
  if (p.endsWith('/reference/pokedex')) return 'pokedex';
  if (p.endsWith('/reference/mega')) return 'mega';
  if (p.endsWith('/reference/casino')) return 'casino';
  if (p.endsWith('/reference/secrets')) return 'secrets';
  return 'other';
});

// 吸顶位置：桌面端紧贴顶栏，移动端紧贴“目录”栏（存在时）
const stickyTop = ref('var(--vp-nav-height, 64px)');

function updateStickyTop() {
  const desktop = window.matchMedia('(min-width: 960px)').matches;
  const nav = document.querySelector<HTMLElement>('.VPNavBar');
  const local = document.querySelector<HTMLElement>('.VPLocalNav');
  const localH = local && getComputedStyle(local).display !== 'none' ? local.offsetHeight : 0;
  const navH = desktop ? nav?.offsetHeight ?? 64 : 0;
  stickyTop.value = `${navH + localH}px`;
}

onMounted(() => {
  updateStickyTop();
  window.addEventListener('resize', updateStickyTop, { passive: true });
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateStickyTop);
});
</script>

<template>
  <div
    v-if="pageKind !== 'other' && (pageKind !== 'underground' || undergroundGuideMode !== 'push') && (pageKind !== 'candy' || candySource === 'public')"
    class="top-ctx-bar"
    :style="{ top: stickyTop }"
    :aria-label="t('当前页面快捷切换', 'Page Quick Controls')"
  >
    <!-- 地区开荒：顶栏切换 6 大地区 -->
    <template v-if="pageKind === 'progression'">
      <div class="ctx-group" role="tablist" :aria-label="t('切换冒险地区', 'Select Region')">
        <button
          v-for="r in REGIONS"
          :key="r"
          type="button"
          role="tab"
          :aria-selected="progressionRegion === r"
          class="ctx-btn"
          :class="{ active: progressionRegion === r }"
          @click="progressionRegion = r"
        >
          <span>{{ regionName(r) }}</span>
          <span class="ctx-cnt">{{ regionCounts[r] || 0 }}</span>
        </button>
      </div>
    </template>

    <!-- 挂机资源：顶栏切换 刷经验 / 刷金币 / 刷靛莓果 / 花岩怪灵魂 -->
    <template v-else-if="pageKind === 'farming'">
      <div class="ctx-group farming-tabs" role="tablist" :aria-label="t('切换挂机目标', 'Select Farming Goal')">
        <button
          type="button"
          role="tab"
          :aria-selected="farmingTab === 'exp'"
          class="ctx-btn"
          :class="{ active: farmingTab === 'exp' }"
          @click="farmingTab = 'exp'"
        >
          {{ t('刷经验', 'Exp Farming') }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="farmingTab === 'gold'"
          class="ctx-btn"
          :class="{ active: farmingTab === 'gold' }"
          @click="farmingTab = 'gold'"
        >
          {{ t('刷金币', 'Gold Farming') }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="farmingTab === 'belue'"
          class="ctx-btn"
          :class="{ active: farmingTab === 'belue' }"
          @click="farmingTab = 'belue'"
        >
          {{ t('刷靛莓果', 'Belue Berry') }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="farmingTab === 'soul'"
          class="ctx-btn"
          :class="{ active: farmingTab === 'soul' }"
          @click="farmingTab = 'soul'"
        >
          {{ t('花岩怪灵魂', 'Spiritomb Souls') }}
        </button>
      </div>
    </template>

    <template v-else-if="pageKind === 'candy'">
      <div class="ctx-group" role="group" :aria-label="t('糖果工厂练度', 'Candy Factory build')">
        <button type="button" class="ctx-btn" :class="{ active: candyTier === 'r0' }"
          :aria-pressed="candyTier === 'r0'" @click="candyTier = 'r0'">
          {{ t('裸 R0', 'Bare R0') }}
        </button>
        <button type="button" class="ctx-btn" :class="{ active: candyTier === 'r5' }"
          :aria-pressed="candyTier === 'r5'" @click="candyTier = 'r5'">
          {{ t('后期顶配', 'Endgame') }}
        </button>
      </div>
    </template>

    <!-- 世界首领：顶栏切换 护盾输出战 / 阿尔宙斯捕获战 -->
    <template v-else-if="pageKind === 'world-boss'">
      <div class="ctx-group" role="tablist" :aria-label="t('切换世界首领阶段', 'Select World Boss Phase')">
        <button
          type="button"
          role="tab"
          :aria-selected="worldBossPhase === 'shield'"
          class="ctx-btn"
          :class="{ active: worldBossPhase === 'shield' }"
          @click="worldBossPhase = 'shield'"
        >
          {{ t('护盾输出战', 'Shield Phase') }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="worldBossPhase === 'capture'"
          class="ctx-btn"
          :class="{ active: worldBossPhase === 'capture' }"
          @click="worldBossPhase = 'capture'"
        >
          {{ t('阿尔宙斯捕获战', 'Arceus Capture') }}
        </button>
      </div>
    </template>

    <!-- 精英挑战页按地区筛选 -->
    <template v-else-if="pageKind === 'challenges'">
      <div class="ctx-group" role="tablist" :aria-label="t('按地区筛选精英挑战', 'Filter Elite Challenges by Region')">
        <button
          v-for="r in CHALLENGE_REGIONS"
          :key="r"
          type="button"
          role="tab"
          :aria-selected="challengeRegion === r"
          class="ctx-btn"
          :class="{ active: challengeRegion === r }"
          @click="challengeRegion = r"
        >
          {{ regionName(r) }}
        </button>
      </div>
    </template>

    <!-- 地下通道：顶栏切换 6 大副本 -->
    <template v-else-if="pageKind === 'underground'">
      <div class="ctx-group" role="tablist" :aria-label="t('选择地下通道副本', 'Select Underground Theme')">
        <button
          v-for="th in UNDERGROUND_THEMES"
          :key="th.key"
          type="button"
          role="tab"
          :aria-selected="undergroundTheme === th.key"
          class="ctx-btn"
          :class="{ active: undergroundTheme === th.key }"
          @click="undergroundTheme = th.key"
        >
          {{ t(th.zh, th.en) }}
        </button>
      </div>
    </template>

    <!-- 新版二维优先养成：视角切换与 Top N 选择 -->
    <template v-else-if="pageKind === 'priority-2d'">
      <div class="ctx-group" role="tablist" :aria-label="t('切换优先养成视角', 'Select Priority View')">
        <button
          v-for="d in ([
            { key: 'combo', zh: '二维综合', en: '2D Combined' },
            { key: 'end', zh: '只看终局', en: 'Endgame Only' },
            { key: 'res', zh: '只看资源', en: 'Resource Only' }
          ] as { key: PriorityDimKey; zh: string; en: string }[])"
          :key="d.key"
          type="button"
          role="tab"
          :aria-selected="priorityDim === d.key"
          class="ctx-btn"
          :class="{ active: priorityDim === d.key }"
          @click="priorityDim = d.key"
        >
          {{ t(d.zh, d.en) }}
        </button>
      </div>
      <div class="ctx-group" role="tablist" :aria-label="t('切换展示数量', 'Select Top N')">
        <button
          v-for="n in ([10, 20, 30, 50, 100] as PriorityTopN[])"
          :key="n"
          type="button"
          role="tab"
          :aria-selected="priorityTopN === n"
          class="ctx-btn"
          :class="{ active: priorityTopN === n }"
          @click="priorityTopN = n"
        >
          {{ n }}
        </button>
      </div>
    </template>

    <!-- 异色与进阶汇总（旧页）：顶栏梯度快筛 -->
    <template v-else-if="pageKind === 'priority'">
      <div class="ctx-group" role="group" :aria-label="t('按梯度快速筛选', 'Filter by Tier')">
        <button
          v-for="tr in (['all', 'T0', 'T1', 'T2'] as const)"
          :key="tr"
          type="button"
          class="ctx-btn"
          :class="{ active: priorityTier === tr }"
          @click="priorityTier = tr"
        >
          {{ tr === 'all' ? t('全部梯度', 'All Tiers') : tr }}
        </button>
      </div>
    </template>

    <!-- 属性强度：顶栏视角 / 养成档位 / 常规传说筛选 -->
    <template v-else-if="pageKind === 'type-tier'">
      <div class="ctx-group" role="tablist" :aria-label="t('切换属性强度视角', 'Select Type Tier View')">
        <button
          v-for="d in ([
            { key: 'combo', zh: '二维综合', en: '2D Combined' },
            { key: 'dpr', zh: '只看输出', en: 'DPR Only' },
            { key: 'surv', zh: '只看生存', en: 'Survival Only' }
          ] as { key: TypeDimKey; zh: string; en: string }[])"
          :key="d.key"
          type="button"
          role="tab"
          :aria-selected="typeDim === d.key"
          class="ctx-btn"
          :class="{ active: typeDim === d.key }"
          @click="typeDim = d.key"
        >
          {{ t(d.zh, d.en) }}
        </button>
      </div>
      <div class="ctx-group" role="tablist" :aria-label="t('切换养成档位', 'Select Build Tier')">
        <button
          v-for="b in ([
            { key: 'r0', zh: '裸 R0', en: 'Bare R0' },
            { key: 'max', zh: '满配 R5', en: 'Maxed R5' }
          ] as { key: TypeBuildKey; zh: string; en: string }[])"
          :key="b.key"
          type="button"
          role="tab"
          :aria-selected="typeBuild === b.key"
          class="ctx-btn"
          :class="{ active: typeBuild === b.key }"
          @click="typeBuild = b.key"
        >
          {{ t(b.zh, b.en) }}
        </button>
      </div>
      <div class="ctx-group" role="group" :aria-label="t('按常规或传说筛选', 'Filter Regular / Legendary')">
        <button
          type="button"
          class="ctx-btn"
          :class="{ active: typeCategory === 'all' }"
          @click="typeCategory = 'all'"
        >
          {{ t('全部', 'All') }}
        </button>
        <button
          type="button"
          class="ctx-btn"
          :class="{ active: typeCategory === 'regular' }"
          @click="typeCategory = 'regular'"
        >
          {{ t('仅常规', 'Regular') }}
        </button>
        <button
          type="button"
          class="ctx-btn"
          :class="{ active: typeCategory === 'legend' }"
          @click="typeCategory = 'legend'"
        >
          {{ t('仅传说', 'Legendary') }}
        </button>
      </div>
    </template>

    <!-- 图鉴大全：顶栏按地区快速切换 -->
    <template v-else-if="pageKind === 'pokedex'">
      <div class="ctx-group dex-tabs" role="tablist" :aria-label="t('按地区筛选图鉴', 'Filter Pokédex by Region')">
        <button
          v-for="r in DEX_REGIONS"
          :key="r"
          type="button"
          role="tab"
          :aria-selected="pokedexRegion === r"
          class="ctx-btn"
          :class="{ active: pokedexRegion === r }"
          @click="pokedexRegion = r"
        >
          {{ regionName(r) }}
        </button>
      </div>
    </template>

    <!-- 超级进化 -->
    <template v-else-if="pageKind === 'mega'">
      <div class="ctx-group mega-tabs" role="tablist" :aria-label="t('切换超级进化板块', 'Select Mega Evolution Section')">
        <button
          v-for="tab in ([
            { key: 'lookup', zh: '超级进化查询', en: 'Find a Mega' },
            { key: 'raids', zh: '传说超级团体战', en: 'Legendary Mega Raids' },
            { key: 'rules', zh: '进化规则', en: 'Evolution Rules' }
          ] as { key: MegaTabKey; zh: string; en: string }[])"
          :key="tab.key"
          type="button"
          role="tab"
          :aria-selected="megaTab === tab.key"
          class="ctx-btn"
          :class="{ active: megaTab === tab.key }"
          @click="megaDetail = ''; megaTab = tab.key"
        >
          <span v-if="megaDetail && megaTab === tab.key">← {{ tab.key === 'lookup' ? t('返回查询', 'Back to search') : t('返回进化规则', 'Back to rules') }}</span>
          <span v-else>{{ t(tab.zh, tab.en) }}</span>
        </button>
      </div>
    </template>

    <!-- 游戏城：顶栏切换 老虎机省钱 / 地区奖品 / 弹珠机保底 -->
    <template v-else-if="pageKind === 'casino'">
      <div class="ctx-group" role="tablist" :aria-label="t('切换游戏城板块', 'Select Game Corner Section')">
        <button
          type="button"
          role="tab"
          :aria-selected="casinoTab === 'slots'"
          class="ctx-btn"
          :class="{ active: casinoTab === 'slots' }"
          @click="casinoTab = 'slots'"
        >
          {{ t('老虎机省钱', 'Slot EV') }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="casinoTab === 'prizes'"
          class="ctx-btn"
          :class="{ active: casinoTab === 'prizes' }"
          @click="casinoTab = 'prizes'"
        >
          {{ t('地区奖品', 'Prize Guide') }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="casinoTab === 'pachi'"
          class="ctx-btn"
          :class="{ active: casinoTab === 'pachi' }"
          @click="casinoTab = 'pachi'"
        >
          {{ t('弹珠机保底', 'Pachinko Pity') }}
        </button>
      </div>
    </template>

    <!-- 解密方法：顶栏按解密类型筛选 -->
    <template v-else-if="pageKind === 'secrets'">
      <div class="ctx-group secret-tabs" role="tablist" :aria-label="t('按解密类型筛选', 'Filter Secret Category')">
        <button
          v-for="c in ([
            { key: 'all', zh: '全部', en: 'All' },
            { key: 'riddles', zh: '石碑谜题', en: 'Tablets' },
            { key: 'mechanics', zh: '隐藏机关', en: 'Mechanics' },
            { key: 'collection', zh: '特殊收集', en: 'Collections' },
            { key: 'easter', zh: '彩蛋机制', en: 'Easter Eggs' }
          ] as { key: SecretCategoryKey; zh: string; en: string }[])"
          :key="c.key"
          type="button"
          role="tab"
          :aria-selected="secretCategory === c.key"
          class="ctx-btn"
          :class="{ active: secretCategory === c.key }"
          @click="secretCategory = c.key"
        >
          {{ t(c.zh, c.en) }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.top-ctx-bar {
  position: sticky;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: -6px 0 8px;
  padding: 8px 0;
  background: var(--vp-c-bg);
}

.ctx-link {
  height: 30px;
  padding: 0 11px;
  border-radius: 7px;
  font-size: var(--pc-fs-sm);
  font-weight: 600;
  color: var(--vp-c-text-1);
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  transition: color 0.14s ease, background-color 0.14s ease;
}

.ctx-link:hover {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg);
}

.ctx-group {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 3px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-xs);
}

.ctx-btn {
  height: 30px;
  padding: 0 11px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  transition: background-color 0.16s var(--pc-ease), color 0.16s var(--pc-ease);
}

.ctx-btn:hover:not(.active) {
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
}

.ctx-btn.active {
  background: var(--vp-c-brand-1);
  color: #ffffff;
}

.mega-tabs {
  display: grid;
  width: 100%;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.mega-tabs .ctx-btn {
  justify-content: center;
  min-height: 40px;
  height: auto;
  line-height: 1.3;
  white-space: normal;
  text-align: center;
  padding: 6px;
}
@media (max-width: 760px) {
  .mega-tabs .ctx-btn { min-height: 44px; padding: 4px; }
}

.ctx-cnt {
  font-size: var(--pc-fs-xs);
  opacity: 0.78;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 640px) {
  .farming-tabs { display:grid; width:100%; grid-template-columns:repeat(2,minmax(0,1fr)); }
  .farming-tabs .ctx-btn { height:auto; min-height:38px; justify-content:center; white-space:normal; line-height:1.25; }
  .dex-tabs { width: 100%; flex-wrap: wrap; }
  .dex-tabs .ctx-btn { flex: 1 0 auto; justify-content: center; padding-inline: 3px; }
  .dex-tabs:lang(en) .ctx-btn { flex-basis: 22%; }
  .secret-tabs { min-width: 0; flex-wrap: wrap; }
  .secret-tabs .ctx-btn { flex: 1 0 auto; justify-content: center; }
  .ctx-btn {
    padding: 0 9px;
  }
}
</style>
