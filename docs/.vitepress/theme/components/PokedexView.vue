<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import pokedexFull from '../../data/pokedex-full.json';
import metaData from '../../data/meta.json';
import { getTypeTextColor } from '../utils/typeColor';
import { pokedexRegion } from '../utils/pageContext';
import { openQuickDex } from '../utils/quickDex';
import { formatDexNum, readDexStorage, writeDexStorage } from '../utils/dexProgress';
import { useLocale } from '../utils/i18n';
import { pokemonSpriteUrl } from '../utils/sprite';
import { RARITY_ORDER, rarityLabel, type RarityKey } from '../utils/rarity';
import PokedexGameGrid from './PokedexGameGrid.vue';

const { t, tf, isEn, pokeName, typeName, regionName } = useLocale();

type EvoLink = { id: number; nameZh: string; nameEn?: string; cond: string; condEn?: string };
type MoveBrief = { lv: number; nameZh: string; nameEn?: string; type: string; typeZh: string; typeEn?: string; power: number };
type LegendInfo = {
  place: string;
  placeEn?: string;
  roamChapters?: string;
  env: string;
  envEn?: string;
  cond: string;
  condEn?: string;
  elite: string;
  eliteEn?: string;
};
type TasteRec = { role: string; main: string; sub: string; hate: string };

type DexEntry = {
  id: number;
  num: number;
  nameZh: string;
  nameEn: string;
  region: string;
  cat: 'regular' | 'legendary' | 'mythical' | 'form' | 'unown' | 'special' | 'mega';
  rarity?: RarityKey;
  megaTag?: string;
  types: string[];
  typesZh: string[];
  typesEn?: string[];
  stats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  bst: number;
  baseExp: number;
  captureRate: number;
  catchPct: number;
  catchKind: 'wild' | 'legend' | 'roaming' | 'evo' | 'mega';
  evoFrom: EvoLink | null;
  evoTo: EvoLink[];
  habitats: string[];
  habitatsEn?: string[];
  legendInfo: LegendInfo | null;
  megaInfo?: { stoneZh: string; stoneEn: string; sourcesZh: string[]; sourcesEn: string[]; raid?: boolean };
  formNote: string | null;
  formNoteEn?: string | null;
  topMoves: MoveBrief[];
  tasteRec?: TasteRec;
  genusZh: string;
  genusEn?: string;
  flavorZh: string;
  flavorEn?: string;
  height: number;
  weight: number;
};

const catOptions = computed(() => [
  { key: 'all' as const, label: t('全部', 'All') },
  { key: 'regular' as const, label: t('常规', 'Regular') },
  { key: 'legendary' as const, label: t('传说', 'Legendary') },
  { key: 'mythical' as const, label: t('幻兽', 'Mythical') },
  { key: 'mega' as const, label: t('超级进化', 'Mega') },
  { key: 'form' as const, label: t('特殊形态', 'Forms') },
  { key: 'unown' as const, label: t('未知图腾', 'Unown') }
]);

const CAT_LABEL_ZH: Record<string, string> = {
  regular: '常规',
  legendary: '传说',
  mythical: '幻兽',
  mega: '超级进化',
  form: '形态',
  unown: '图腾',
  special: '特殊'
};

const CAT_LABEL_EN: Record<string, string> = {
  regular: 'Regular',
  legendary: 'Legendary',
  mythical: 'Mythical',
  mega: 'Mega',
  form: 'Form',
  unown: 'Unown',
  special: 'Special'
};

const allList = (pokedexFull as { list: DexEntry[] }).list || [];
const byIdMap = new Map<number, DexEntry>(allList.map((p) => [p.id, p]));
const typeMap = metaData.types as Record<string, { key: string; zh: string; en?: string; color: string }>;
const typeList = Object.values(typeMap);

const regionFilter = pokedexRegion;
const view = ref<'grid' | 'cards'>('grid');
const VIEW_KEY = 'pc-dex-view';
const catFilter = ref<'all' | 'regular' | 'legendary' | 'mythical' | 'form' | 'unown' | 'mega'>('all');
const rarityFilter = ref<'all' | RarityKey>('all');
const typeFilter = ref('all');
const sortBy = ref<'num' | 'catch-asc' | 'catch-desc' | 'bst-desc'>('num');
const query = ref('');
const pageSize = 48;
const visibleLimit = ref(pageSize);

function baseCatOf(p: DexEntry): DexEntry['cat'] {
  if (p.cat !== 'form' && p.cat !== 'mega') return p.cat;
  return byIdMap.get(p.num)?.cat ?? 'form';
}

function catDisplayLabel(p: DexEntry): string {
  if (p.cat === 'form') {
    const bc = baseCatOf(p);
    if (bc === 'legendary') return t('传说·形态', 'Legendary Form');
    if (bc === 'mythical') return t('幻兽·形态', 'Mythical Form');
  }
  return isEn.value ? CAT_LABEL_EN[p.cat] || p.cat : CAT_LABEL_ZH[p.cat] || p.cat;
}

function setView(next: typeof view.value) {
  view.value = next;
  writeDexStorage(VIEW_KEY, next);
}

function showCatTag(p: DexEntry): boolean {
  if (p.cat === 'regular') return false;
  if (p.rarity && catDisplayLabel(p) === rarityLabel(p.rarity, isEn.value)) return false;
  return true;
}

function matchesCat(p: DexEntry, cat: typeof catFilter.value): boolean {
  if (cat === 'all') return true;
  if (cat === 'legendary') return baseCatOf(p) === 'legendary';
  if (cat === 'mythical') return baseCatOf(p) === 'mythical';
  return p.cat === cat;
}

function openMonFromUrl() {
  if (typeof window === 'undefined') return;
  const raw = new URLSearchParams(window.location.search).get('id');
  if (!raw) return;
  const id = Number(raw);
  if (!Number.isFinite(id)) return;
  if (byIdMap.has(id)) {
    openQuickDex(id);
  }
}

onMounted(() => {
  if (readDexStorage(VIEW_KEY) === 'cards') view.value = 'cards';
  openMonFromUrl();
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', openMonFromUrl);
  }
});

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', openMonFromUrl);
  }
});

watch([regionFilter, catFilter, rarityFilter, typeFilter, sortBy, query], () => {
  visibleLimit.value = pageSize;
});

const regionScoped = computed(() => {
  if (regionFilter.value === 'all') return allList;
  return allList.filter((p) => p.region === regionFilter.value);
});

const catCounts = computed(() => {
  const counts: Record<string, number> = { all: regionScoped.value.length };
  for (const p of regionScoped.value) {
    counts[p.cat] = (counts[p.cat] || 0) + 1;
    if (p.cat === 'form' || p.cat === 'mega') {
      const bc = baseCatOf(p);
      if (bc === 'legendary' || bc === 'mythical') {
        counts[bc] = (counts[bc] || 0) + 1;
      }
    }
  }
  return counts;
});

const rarityCounts = computed(() => {
  const counts: Record<string, number> = { all: regionScoped.value.length };
  for (const p of regionScoped.value) {
    if (p.rarity) counts[p.rarity] = (counts[p.rarity] || 0) + 1;
  }
  return counts;
});

const searchTerm = computed(() => query.value.trim().toLowerCase());

function matchesSearchAndType(p: DexEntry) {
    if (typeFilter.value !== 'all' && !p.types.includes(typeFilter.value)) return false;
    const q = searchTerm.value;
    if (!q) return true;
    const numTag = `#${p.num}`;
    const dexNo = formatDexNum(p).toLowerCase();
    const rZh = p.rarity ? rarityLabel(p.rarity, false).toLowerCase() : '';
    const rEn = p.rarity ? rarityLabel(p.rarity, true).toLowerCase() : '';
    return (
      p.nameZh.toLowerCase().includes(q) ||
      p.nameEn.toLowerCase().includes(q) ||
      numTag.includes(q) ||
      `#${dexNo}`.includes(q) ||
      `no.${dexNo}`.includes(q) ||
      String(p.num) === q ||
      (rZh && rZh.includes(q)) ||
      (rEn && rEn.includes(q)) ||
      Boolean(
        p.legendInfo &&
          (p.legendInfo.place.toLowerCase().includes(q) ||
            (p.legendInfo.placeEn || '').toLowerCase().includes(q) ||
            p.legendInfo.cond.toLowerCase().includes(q) ||
            (p.legendInfo.condEn || '').toLowerCase().includes(q))
      ) ||
      Boolean(p.formNote && (p.formNote.toLowerCase().includes(q) || (p.formNoteEn || '').toLowerCase().includes(q))) ||
      Boolean(p.megaInfo &&
        [p.megaInfo.stoneZh, p.megaInfo.stoneEn, ...p.megaInfo.sourcesZh, ...p.megaInfo.sourcesEn]
          .some((s) => s.toLowerCase().includes(q))) ||
      p.habitats.some((h) => h.toLowerCase().includes(q)) ||
      (p.habitatsEn || []).some((h) => h.toLowerCase().includes(q)) ||
      p.topMoves.some((m) => m.nameZh.toLowerCase().includes(q) || (m.nameEn || '').toLowerCase().includes(q)) ||
      Boolean(p.evoFrom && (p.evoFrom.cond.toLowerCase().includes(q) || (p.evoFrom.condEn || '').toLowerCase().includes(q))) ||
      p.evoTo.some((e) => e.cond.toLowerCase().includes(q) || (e.condEn || '').toLowerCase().includes(q))
    );
}

const filteredList = computed(() => {
  const sorted = regionScoped.value.filter((p) =>
    matchesCat(p, catFilter.value) &&
    (rarityFilter.value === 'all' || p.rarity === rarityFilter.value) &&
    matchesSearchAndType(p)
  );
  if (sortBy.value === 'catch-asc') {
    sorted.sort((a, b) => a.catchPct - b.catchPct || a.num - b.num);
  } else if (sortBy.value === 'catch-desc') {
    sorted.sort((a, b) => b.catchPct - a.catchPct || a.num - b.num);
  } else if (sortBy.value === 'bst-desc') {
    sorted.sort((a, b) => b.bst - a.bst || a.num - b.num);
  } else {
    sorted.sort((a, b) => a.num - b.num || a.id - b.id);
  }
  return sorted;
});

const visibleList = computed(() => filteredList.value.slice(0, visibleLimit.value));
const hasMore = computed(() => visibleList.value.length < filteredList.value.length);

function spriteUrl(p: DexEntry) {
  return pokemonSpriteUrl(p.id, p.num);
}

function getTypeColor(key: string) {
  return typeMap[key]?.color || '#64748b';
}

function catchLabel(p: DexEntry) {
  if (p.catchKind === 'mega') return t('超级进化', 'Mega Evo');
  if (p.catchKind === 'roaming') return tf('游走 {n}%', 'Roaming {n}%', { n: p.catchPct });
  if (p.catchKind === 'legend') return tf('传说 {n}%', 'Legendary {n}%', { n: p.catchPct });
  if (p.catchKind === 'evo') return tf('进化（基准 {n}%）', 'Evo (Base {n}%)', { n: p.catchPct });
  return tf('捕获 {n}%', 'Catch {n}%', { n: p.catchPct });
}

function catchBadgeClass(p: DexEntry) {
  if (p.catchKind === 'mega') return 'pc-badge-neutral';
  if (p.catchPct <= 2) return 'pc-badge-warn';
  if (p.catchPct >= 30) return 'pc-badge-ok';
  return 'pc-badge-neutral';
}

function displayMonName(p: DexEntry): string {
  return isEn.value ? p.nameEn || pokeName(p.id, p.nameZh) : p.nameZh;
}

function briefSummary(p: DexEntry) {
  if (p.legendInfo) {
    const place = isEn.value ? p.legendInfo.placeEn || p.legendInfo.place : p.legendInfo.place;
    const cond = isEn.value ? p.legendInfo.condEn || p.legendInfo.cond : p.legendInfo.cond;
    return `${place} · ${cond}`;
  }
  if (p.formNote) return isEn.value ? p.formNoteEn || p.formNote : p.formNote;
  if (p.evoFrom) {
    const fromName = isEn.value ? p.evoFrom.nameEn || pokeName(p.evoFrom.id, p.evoFrom.nameZh) : p.evoFrom.nameZh;
    const cond = isEn.value ? p.evoFrom.condEn || p.evoFrom.cond : p.evoFrom.cond;
    return tf('由 {name}（{cond}）进化', 'Evolves from {name} ({cond})', { name: fromName, cond });
  }
  if (p.evoTo.length) {
    const targets = p.evoTo
      .map((e) => {
        const name = isEn.value ? e.nameEn || pokeName(e.id, e.nameZh) : e.nameZh;
        const cond = isEn.value ? e.condEn || e.cond : e.cond;
        return `${name} (${cond})`;
      })
      .join(' / ');
    return tf('可进化为 {targets}', 'Evolves into {targets}', { targets });
  }
  if (p.habitats.length) {
    const list = isEn.value && p.habitatsEn?.length ? p.habitatsEn : p.habitats;
    const shown = list.slice(0, 3).join(isEn.value ? ', ' : '、');
    const more = list.length > 3 ? t(` 等 ${list.length} 处`, ` +${list.length - 3} more`) : '';
    return tf('出没：{list}', 'Found in: {list}', { list: shown + more });
  }
  if (isEn.value) return p.genusEn || `${regionName(p.region)} Region`;
  return p.genusZh || `${regionName(p.region)}地区`;
}

function clearFilters() {
  catFilter.value = 'all';
  rarityFilter.value = 'all';
  typeFilter.value = 'all';
  query.value = '';
}
</script>

<template>
  <div class="dex-wrap">
    <div class="dex-view-switch pc-seg" role="group" :aria-label="t('图鉴视图', 'Pokédex view')">
      <button type="button" class="pc-seg-btn" :class="{ active: view === 'grid' }" :aria-pressed="view === 'grid'" @click="setView('grid')">
        {{ t('游戏格子', 'Game Grid') }}
      </button>
      <button type="button" class="pc-seg-btn" :class="{ active: view === 'cards' }" :aria-pressed="view === 'cards'" @click="setView('cards')">
        {{ t('攻略卡片', 'Guide Cards') }}
      </button>
    </div>
    <PokedexGameGrid
      v-if="view === 'grid'"
      v-model:query="query"
      v-model:type-filter="typeFilter"
      :has-search="Boolean(searchTerm)"
      :matches="(id) => matchesSearchAndType(byIdMap.get(id)!)"
    />
    <template v-else>
    <!-- 分类、属性、排序与搜索控制面板 -->
    <div class="pc-panel">
      <div class="dex-controls">
        <div class="pc-seg" role="group" :aria-label="t('按宝可梦类别筛选', 'Filter by category')">
          <button
            v-for="c in catOptions"
            :key="c.key"
            type="button"
            class="pc-seg-btn"
            :class="{ active: catFilter === c.key }"
            @click="catFilter = c.key"
          >
            {{ c.label }} {{ catCounts[c.key] || 0 }}
          </button>
        </div>

        <select v-model="rarityFilter" class="pc-select" :aria-label="t('按稀有度筛选', 'Filter by rarity')">
          <option value="all">{{ t('全部稀有度', 'All Rarities') }}</option>
          <option v-for="rk in RARITY_ORDER" :key="rk" :value="rk">
            {{ rarityLabel(rk, isEn) }} ({{ rarityCounts[rk] || 0 }})
          </option>
        </select>

        <select v-model="typeFilter" class="pc-select" :aria-label="t('按属性筛选', 'Filter by type')">
          <option value="all">{{ t('全部属性', 'All Types') }}</option>
          <option v-for="tp in typeList" :key="tp.key" :value="tp.key">
            {{ isEn ? typeName(tp.key, tp.zh) : `${tp.zh}系` }}
          </option>
        </select>

        <select v-model="sortBy" class="pc-select" :aria-label="t('排序方式', 'Sort by')">
          <option value="num">{{ t('按图鉴编号', 'By Dex #') }}</option>
          <option value="catch-asc">{{ t('捕获率 低 → 高', 'Catch Rate Low → High') }}</option>
          <option value="catch-desc">{{ t('捕获率 高 → 低', 'Catch Rate High → Low') }}</option>
          <option value="bst-desc">{{ t('种族值 高 → 低', 'Base Stat Total High → Low') }}</option>
        </select>

        <input
          v-model="query"
          class="pc-input"
          type="search"
          :placeholder="t('搜索宝可梦、#编号、招式、道具或地点', 'Search Pokémon, #num, move, item, or location')"
          :aria-label="t('搜索宝可梦、编号、招式、道具或地点', 'Search Pokémon, number, move, item, or location')"
        />

        <button
          v-if="catFilter !== 'all' || rarityFilter !== 'all' || typeFilter !== 'all' || query"
          type="button"
          class="pc-btn pc-btn-sm"
          @click="clearFilters"
        >
          {{ t('清空', 'Clear') }}
        </button>
      </div>

      <div class="dex-status-bar">
        <span class="pc-meta">
          <template v-if="!isEn">
            共 <strong>{{ filteredList.length }}</strong> 只
          </template>
          <template v-else>
            <strong>{{ filteredList.length }}</strong> matches
          </template>
        </span>
        <div v-if="catFilter === 'mega' || regionFilter === 'kalos'" class="dex-region-hint">
          <span class="pc-meta">
            <template v-if="catFilter === 'mega'">
              {{ t('v0.6.21 起各 Mega 归入基础种所属地区并排在基础种之后，不计入地区图鉴分母。', 'Since v0.6.21, each Mega sits right after its base species in that species’ regional Pokédex (excluded from denominators).') }}
            </template>
            <template v-else>
              {{ t('卡洛斯地区仅含卡洛斯原种与超级蒂安希，其余 49 只 Mega 归入基础种所属地区。', 'Kalos lists Kalos natives and Mega Diancie; the other 49 Megas appear in their base species’ regional Pokédex.') }}
            </template>
          </span>
          <button
            v-if="catFilter === 'mega' && regionFilter !== 'all'"
            type="button"
            class="pc-btn pc-btn-sm"
            @click="regionFilter = 'all'"
          >
            {{ t('查看全地区 50 只 Mega', 'Show all 50 Megas') }}
          </button>
        </div>
      </div>
    </div>

    <!-- 图鉴卡片网格 -->
    <div v-if="!visibleList.length" class="pc-empty">
      {{ t('没有匹配的宝可梦。清空筛选条件后可查看全部图鉴。', 'No matching Pokémon. Clear filters to view full Pokédex.') }}
    </div>

    <div v-else class="dex-grid">
      <button
        v-for="p in visibleList"
        :key="p.id"
        type="button"
        class="dex-card"
        :class="{
          'is-rare': p.cat === 'legendary' || p.cat === 'mythical',
          'is-supreme': p.rarity === 'supreme'
        }"
        :style="{ '--dex-accent': getTypeColor(p.types[0] || '') }"
        @click="openQuickDex(p.id)"
      >
        <div class="dc-top">
          <img
            :src="spriteUrl(p)"
            :alt="displayMonName(p)"
            width="54"
            height="54"
            class="dc-sprite"
            loading="lazy"
            decoding="async"
          />
          <div class="dc-info">
            <div class="dc-head">
              <span class="dc-num">No.{{ formatDexNum(p) }}</span>
              <span class="dc-name">{{ displayMonName(p) }}</span>
              <span v-if="p.rarity" class="pc-rarity-pill dc-rarity" :class="`is-${p.rarity}`">{{ rarityLabel(p.rarity, isEn) }}</span>
              <span v-if="showCatTag(p)" class="pc-tag dc-cat">{{ catDisplayLabel(p) }}</span>
            </div>
            <div class="dc-types">
              <span
                v-for="(tp, i) in p.types"
                :key="tp"
                class="pc-type-pill"
                :data-type="tp"
                :style="{ backgroundColor: getTypeColor(tp), color: getTypeTextColor(tp) }"
              >
                {{ isEn ? p.typesEn?.[i] || typeName(tp, p.typesZh[i]) : p.typesZh[i] || tp }}
              </span>
              <span class="pc-meta">{{ regionName(p.region) }}</span>
            </div>
          </div>
        </div>

        <div class="dc-metrics">
          <span class="pc-badge" :class="catchBadgeClass(p)">
            {{ catchLabel(p) }}
          </span>
          <span class="pc-meta">BST <strong>{{ p.bst }}</strong></span>
          <span class="pc-meta">{{ t('攻', 'Atk/SpA') }} {{ Math.max(p.stats.atk, p.stats.spa) }} · {{ t('速', 'Spe') }} {{ p.stats.spe }}</span>
        </div>

        <div class="dc-summary">{{ briefSummary(p) }}</div>
      </button>
    </div>

    <div v-if="hasMore" class="dex-more">
      <button type="button" class="pc-btn" @click="visibleLimit += pageSize">
        {{ tf('加载更多（已显示 {shown} / {total}）', 'Load more (showing {shown} / {total})', { shown: visibleList.length, total: filteredList.length }) }}
      </button>
    </div>
    </template>
  </div>
</template>

<style scoped>
.dex-view-switch {
  margin-bottom: 12px;
}

.dex-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dex-status-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--pc-border);
}

.dex-region-hint {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dex-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(290px, 100%), 1fr));
  gap: 10px;
  margin-top: 12px;
}

.dex-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 14px 13px 16px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-xs);
  text-align: left;
  cursor: pointer;
  min-width: 0;
  overflow: hidden;
  transition: border-color 0.16s var(--pc-ease), transform 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
}

.dex-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: color-mix(in srgb, var(--dex-accent, var(--pc-border)) 65%, transparent);
  transition: top 0.16s var(--pc-ease), bottom 0.16s var(--pc-ease), background-color 0.16s var(--pc-ease);
}

.dex-card.is-rare {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--dex-accent, var(--pc-purple)) 7%, var(--pc-surface)) 0%,
    var(--pc-surface) 60%
  );
}

.dex-card.is-supreme {
  border-color: color-mix(in srgb, #f5b84a 52%, var(--pc-border));
  background: linear-gradient(
    135deg,
    color-mix(in srgb, #f5b84a 12%, var(--pc-surface)) 0%,
    var(--pc-surface) 64%
  );
}

.dex-card:hover {
  border-color: color-mix(in srgb, var(--dex-accent, var(--vp-c-brand-1)) 70%, var(--pc-border));
  transform: translateY(-2px);
  box-shadow: var(--pc-shadow-sm);
}

.dex-card:hover::before {
  top: 0;
  bottom: 0;
  background: var(--dex-accent, var(--vp-c-brand-1));
}

.dc-top {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.dc-sprite {
  width: 56px;
  height: 56px;
  object-fit: contain;
  image-rendering: pixelated;
  background: radial-gradient(
    circle at 50% 54%,
    color-mix(in srgb, var(--dex-accent, #7c8696) 18%, var(--pc-surface)) 0%,
    color-mix(in srgb, var(--dex-accent, #7c8696) 5%, var(--vp-c-bg-soft)) 78%
  );
  border: 1px solid color-mix(in srgb, var(--dex-accent, #7c8696) 18%, var(--pc-border));
  border-radius: var(--pc-r-md);
  flex-shrink: 0;
}

:global(.dark) .dc-sprite {
  background: radial-gradient(
    circle at 50% 54%,
    color-mix(in srgb, var(--dex-accent, #94a3b8) 28%, #253248) 0%,
    #161d2a 80%
  );
}

.dc-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  flex: 1;
}

.dc-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.dc-num {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.dc-name {
  font-size: var(--pc-fs-md);
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.dc-cat {
  font-size: 12px;
  padding: 0 6px;
}

.dc-rarity {
  font-size: 11px;
  padding: 0 7px;
}

.dc-types {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.dc-metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dc-summary {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.dex-more {
  display: flex;
  justify-content: center;
  margin-top: 18px;
}
</style>
