<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import layout from '../../data/pokedex-grid.json';
import pokedex from '../../data/pokedex-full.json';
import meta from '../../data/meta.json';
import {
  clearDexProgress, exportDexProgress, formatDexNum, importDexProgress, readDexStorage,
  setDexCaught, toggleDexCaught, useDexProgress, writeDexStorage
} from '../utils/dexProgress';
import { useLocale } from '../utils/i18n';
import { pokedexRegion } from '../utils/pageContext';
import { openQuickDex, quickDexId } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

const props = defineProps<{ hasSearch: boolean; matches: (id: number) => boolean }>();
const query = defineModel<string>('query', { required: true });
const typeFilter = defineModel<string>('typeFilter', { required: true });
const { t, tf, isEn } = useLocale();
const caught = useDexProgress();
const byId = new Map(pokedex.list.map((entry) => [entry.id, entry]));
const baseById: Partial<Record<number, number>> = layout.baseById;
const unownForms = new Set(layout.regions.flatMap((region) => region.unlockedIds).filter((id) => baseById[id] === 201));
const types = Object.values(meta.types);

const COLUMNS = 11;
const soften = ref(false);
const fastMark = ref(false);
const caughtFilter = ref<'all' | 'uncaught' | 'caught'>('all');
const folded = ref(new Set(layout.regions.map(({ key }) => key)));
const board = ref<HTMLElement | null>(null);
const importInput = ref<HTMLInputElement | null>(null);
const hoveredId = ref<number>();
const focusedId = ref<number>();
const importStatus = ref<'ok' | 'error'>();
let restoreFocusTo: HTMLButtonElement | null = null;

onMounted(() => {
  soften.value = readDexStorage('pc-dex-soften') === 'true';
});

watch(soften, (value) => writeDexStorage('pc-dex-soften', String(value)));
watch(pokedexRegion, () => {
  hoveredId.value = undefined;
  focusedId.value = undefined;
});

const scopedRegions = computed(() => layout.regions.filter((region) =>
  pokedexRegion.value === 'all' || pokedexRegion.value === region.key
));
const groups = computed(() => scopedRegions.value.map((region) => ({
  ...region,
  name: isEn.value ? region.nameEn : region.nameZh,
  ids: region.unlockedIds
})));

const collectedBases = computed(() => {
  const bases = new Set<number>();
  for (const id of caught.value) {
    const base = baseById[id];
    const entry = byId.get(id)!;
    if (entry.num === id) bases.add(id);
    // Game.dexState() folds non-Mega FORMS.LIST entries into their base species.
    else if (base !== undefined && !entry.megaTag && !unownForms.has(id)) bases.add(base);
  }
  return bases;
});

const progress = computed(() => Object.fromEntries(groups.value.map((group) => [group.key, {
  base: group.baseIds.filter((id) => collectedBases.value.has(id)).length,
  exact: group.ids.filter((id) => caught.value.has(id)).length
}])));

const filtersActive = computed(() => props.hasSearch || typeFilter.value !== 'all' || caughtFilter.value !== 'all');
const matchingIds = computed(() => new Set(groups.value.flatMap(({ ids }) => ids).filter((id) => (
  (caughtFilter.value === 'all' || caught.value.has(id) === (caughtFilter.value === 'caught')) && props.matches(id)
))));
const activePosition = computed(() => {
  const id = hoveredId.value ?? focusedId.value;
  if (id === undefined) return null;
  for (const group of groups.value) {
    const index = group.ids.indexOf(id);
    if (index !== -1 && !isFolded(group.key)) return { group, index };
  }
  return null;
});

function coordinate(index: number) {
  return tf('第 {row} 行 第 {col} 列', 'Row {row}, column {col}', {
    row: Math.floor(index / COLUMNS) + 1,
    col: index % COLUMNS + 1
  });
}

function isFolded(key: string) {
  return pokedexRegion.value === 'all' && folded.value.has(key);
}

function toggleFold(key: string) {
  if (folded.value.has(key)) folded.value.delete(key);
  else folded.value.add(key);
}

async function jumpToRegion(key: string) {
  folded.value.delete(key);
  await nextTick();
  const header = board.value?.querySelector<HTMLButtonElement>(`#dex-grid-heading-${key}`);
  header?.scrollIntoView({ block: 'start', inline: 'nearest' });
  header?.focus({ preventScroll: true });
}

async function jumpToMatch() {
  const id = matchingIds.value.values().next().value;
  if (id === undefined) return;
  const group = groups.value.find(({ ids }) => ids.includes(id))!;
  folded.value.delete(group.key);
  hoveredId.value = undefined;
  await nextTick();
  const tile = board.value?.querySelector<HTMLButtonElement>(`#dex-grid-mon-${id}`);
  tile?.scrollIntoView({ block: 'center', inline: 'nearest' });
  tile?.focus({ preventScroll: true });
}

function selectTile(id: number, event: MouseEvent) {
  const button = event.currentTarget as HTMLButtonElement;
  button.focus({ preventScroll: true });
  if (fastMark.value) {
    toggleDexCaught(id);
    return;
  }
  restoreFocusTo = button;
  openQuickDex(id);
}

watch(quickDexId, async (id) => {
  if (id !== null || !restoreFocusTo) return;
  const button = restoreFocusTo;
  restoreFocusTo = null;
  await nextTick();
  if (button.isConnected) button.focus({ preventScroll: true });
});

function clearRegion(ids: number[]) {
  if (window.confirm(t('清空本区的已抓标记？', 'Clear caught marks for this region?'))) {
    setDexCaught(ids, false);
  }
}

function clearAll() {
  if (window.confirm(t('清空所有已抓标记？', 'Clear all caught marks?'))) clearDexProgress();
}

function downloadProgress() {
  const url = URL.createObjectURL(new Blob([exportDexProgress()], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pokedex-progress.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function uploadProgress(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    importDexProgress(await file.text());
    importStatus.value = 'ok';
  } catch {
    importStatus.value = 'error';
  } finally {
    input.value = '';
  }
}

function monName(id: number) {
  const entry = byId.get(id)!;
  return isEn.value ? entry.nameEn : entry.nameZh;
}

function sprite(id: number) {
  return pokemonSpriteUrl(id, byId.get(id)!.num);
}

function dexNumber(id: number) {
  return formatDexNum(byId.get(id)!);
}
</script>

<template>
  <div ref="board" class="game-dex" :class="{ 'soften-caught': soften }">
    <div class="pc-panel game-dex-toolbar">
      <div class="game-dex-controls">
        <input
          v-model="query"
          class="pc-input game-dex-search"
          type="search"
          :placeholder="t('搜索名称、编号或地点', 'Search name, number, or location')"
          :aria-label="t('搜索名称、编号或地点', 'Search name, number, or location')"
        />
        <select v-model="typeFilter" class="pc-select" :aria-label="t('按属性筛选', 'Filter by type')">
          <option value="all">{{ t('全部属性', 'All types') }}</option>
          <option v-for="type in types" :key="type.key" :value="type.key">{{ isEn ? type.en : type.zh }}</option>
        </select>
        <select v-model="caughtFilter" class="pc-select" :aria-label="t('按已抓状态筛选', 'Filter by caught status')">
          <option value="all">{{ t('全部状态', 'All statuses') }}</option>
          <option value="uncaught">{{ t('未抓', 'Uncaught') }}</option>
          <option value="caught">{{ t('已抓', 'Caught') }}</option>
        </select>
        <span class="pc-meta" aria-live="polite">{{ tf('{n} 格匹配', '{n} matching slots', { n: matchingIds.size }) }}</span>
        <button class="pc-btn pc-btn-sm" type="button" :disabled="!matchingIds.size" @click="jumpToMatch">
          {{ t('定位到首个匹配项', 'Go to first match') }}
        </button>
      </div>
      <div class="game-dex-controls game-dex-progress-actions">
        <label
          class="game-dex-check"
          :title="t('开启后点击头像直接切换已抓状态，不会弹出详情卡片', 'When enabled, clicking a portrait directly toggles caught instead of opening the detail modal')"
        >
          <input v-model="fastMark" type="checkbox" />
          {{ t('点格标抓（开启后点头像不弹图鉴）', 'Quick-mark (no card popup on portrait click)') }}
        </label>
        <label class="game-dex-check">
          <input v-model="soften" type="checkbox" />
          {{ t('柔化已抓', 'Soften caught') }}
        </label>
        <div class="game-dex-controls game-dex-progress-btns">
          <button class="pc-btn pc-btn-sm" type="button" @click="downloadProgress">{{ t('导出进度', 'Export progress') }}</button>
          <button class="pc-btn pc-btn-sm" type="button" @click="importInput?.click()">{{ t('导入进度', 'Import progress') }}</button>
          <input ref="importInput" type="file" accept=".json,application/json" hidden @change="uploadProgress" />
          <button class="pc-btn pc-btn-sm" type="button" :disabled="!caught.size" @click="clearAll">{{ t('清空全部标记', 'Clear all marks') }}</button>
          <span v-if="importStatus" class="pc-meta" role="status">
            {{ importStatus === 'ok' ? t('进度已合并', 'Progress merged') : t('无法导入此图鉴进度文件', 'Unable to import this Pokédex progress file') }}
          </span>
        </div>
      </div>
    </div>

    <div class="game-dex-navigation game-dex-controls">
      <template v-if="pokedexRegion === 'all'">
        <nav class="game-dex-jump" :aria-label="t('地区快速跳转', 'Jump to region')">
          <button
            v-for="group in groups"
            :key="group.key"
            class="pc-btn pc-btn-sm"
            type="button"
            :style="{ '--region-color': group.color }"
            @click="jumpToRegion(group.key)"
          >{{ group.name }}</button>
        </nav>
        <button class="pc-btn pc-btn-sm" type="button" @click="folded.clear()">{{ t('全部展开', 'Expand all') }}</button>
        <button class="pc-btn pc-btn-sm" type="button" @click="folded = new Set(layout.regions.map(({ key }) => key))">{{ t('全部折叠', 'Collapse all') }}</button>
      </template>
      <button v-else class="pc-btn pc-btn-sm" type="button" @click="pokedexRegion = 'all'">{{ t('← 全部地区', '← All regions') }}</button>
      <span class="pc-meta game-dex-position">
        {{ activePosition ? `${activePosition.group.name} · ${coordinate(activePosition.index)}` : t('格子坐标', 'Slot coordinates') }}
      </span>
    </div>

    <section
      v-for="group in groups"
      :key="group.key"
      class="game-dex-region"
      :style="{ '--region-color': group.color }"
      :aria-labelledby="`dex-grid-heading-${group.key}`"
    >
      <div class="game-dex-region-head">
        <div class="game-dex-region-name" role="heading" aria-level="2">
          <button
            v-if="pokedexRegion === 'all'"
            :id="`dex-grid-heading-${group.key}`"
            type="button"
            :aria-expanded="!isFolded(group.key)"
            :aria-controls="`dex-grid-region-${group.key}`"
            @click="toggleFold(group.key)"
          ><span aria-hidden="true">{{ isFolded(group.key) ? '▸' : '▾' }}</span> {{ group.name }}</button>
          <span v-else :id="`dex-grid-heading-${group.key}`">{{ group.name }}</span>
        </div>
        <div class="game-dex-counts pc-meta">
          <span>{{ tf('基础收集 {n} / {total}', 'Base collected {n} / {total}', { n: progress[group.key].base, total: group.normalCount }) }}</span>
          <span>{{ tf('已标格数 {n} / {total}', 'Marked slots {n} / {total}', { n: progress[group.key].exact, total: group.ids.length }) }}</span>
        </div>
        <div class="game-dex-controls game-dex-region-actions">
          <button class="pc-btn pc-btn-sm" type="button" :disabled="progress[group.key].exact === group.ids.length" @click="setDexCaught(group.ids, true)">
            {{ t('本区全标已抓', 'Mark region caught') }}
          </button>
          <button class="pc-btn pc-btn-sm" type="button" :disabled="!progress[group.key].exact" @click="clearRegion(group.ids)">
            {{ t('清空本区', 'Clear region') }}
          </button>
        </div>
        <progress
          class="game-dex-progress"
          :value="progress[group.key].base"
          :max="group.normalCount"
          :aria-label="tf('{name}基础收集', '{name} base collection', { name: group.name })"
        />
      </div>
      <div v-show="!isFolded(group.key)" :id="`dex-grid-region-${group.key}`" class="game-dex-scroll">
        <div class="game-dex-tiles" :style="{ '--dex-columns': COLUMNS }" @mouseleave="hoveredId = undefined">
          <div
            v-for="(id, index) in group.ids"
            :key="id"
            class="game-dex-tile"
            :class="{
              'is-caught': caught.has(id),
              'is-match': filtersActive && matchingIds.has(id),
              'is-dim': filtersActive && !matchingIds.has(id)
            }"
            @mouseenter="hoveredId = id"
            @focusin="focusedId = id; hoveredId = undefined"
            @focusout="focusedId = undefined"
          >
            <button
              :id="`dex-grid-mon-${id}`"
              class="game-dex-mon"
              type="button"
              :title="`${monName(id)} · ${coordinate(index)}`"
              :aria-label="`${monName(id)} · No.${dexNumber(id)} · ${coordinate(index)}`"
              :aria-pressed="fastMark ? caught.has(id) : undefined"
              :aria-haspopup="fastMark ? undefined : 'dialog'"
              @click="selectTile(id, $event)"
            >
              <img :src="sprite(id)" alt="" width="42" height="42" loading="lazy" decoding="async" />
              <span class="game-dex-no">No.{{ dexNumber(id) }}</span>
              <span class="game-dex-name">{{ monName(id) }}</span>
            </button>
            <button
              type="button"
              class="game-dex-mark"
              :title="caught.has(id) ? t('取消已抓', 'Unmark caught') : t('标记已抓', 'Mark caught')"
              :aria-label="tf('标记 {name} 已抓', 'Mark {name} caught', { name: monName(id) })"
              :aria-pressed="caught.has(id)"
              @click.stop="toggleDexCaught(id)"
            >{{ caught.has(id) ? '✓' : '○' }}</button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.game-dex {
  min-width: 0;
}

.game-dex-toolbar {
  display: grid;
  gap: 10px;
}

.game-dex-controls,
.game-dex-jump {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.game-dex-toolbar .pc-select {
  max-width: 100%;
}

.game-dex-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--pc-fs-sm);
}

.game-dex-check input {
  appearance: auto;
  accent-color: var(--vp-c-brand-1);
}

.game-dex-search {
  flex: 1 1 210px;
  min-width: 0;
}

.game-dex-progress-actions {
  padding-top: 8px;
  border-top: 1px solid var(--pc-border);
}

.game-dex-progress-btns {
  margin-inline-start: auto;
}

.game-dex-navigation {
  margin: 12px 0;
}

.game-dex-position {
  margin-inline-start: auto;
  min-width: 15ch;
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.game-dex-jump button {
  border-block-end: 2px solid var(--region-color);
}

.game-dex-region {
  margin-block: 12px 18px;
}

.game-dex-region-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding: 8px 10px 6px;
  border-inline-start: 4px solid var(--region-color);
  border-radius: 0 6px 6px 0;
  background: var(--vp-c-bg-soft);
}

.game-dex .game-dex-region-name {
  display: flex;
  align-items: center;
  margin: 0;
  padding: 0;
  border: 0;
  font-size: var(--pc-fs-md);
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.35;
}

.game-dex-region-name button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0;
  font: inherit;
  font-weight: 700;
  color: inherit;
  cursor: pointer;
  scroll-margin-top: calc(var(--vp-nav-height) + 48px);
}

.game-dex-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-variant-numeric: tabular-nums;
}

.game-dex-region-actions {
  margin-inline-start: auto;
}

.game-dex-progress {
  appearance: none;
  flex: 0 0 100%;
  width: 100%;
  height: 4px;
  border: 0;
  border-radius: 4px;
  overflow: hidden;
  background: var(--pc-border);
}

.game-dex-progress::-webkit-progress-bar {
  background: var(--pc-border);
}

.game-dex-progress::-webkit-progress-value {
  background: var(--region-color);
}

.game-dex-progress::-moz-progress-bar {
  background: var(--region-color);
}

.game-dex-scroll {
  overflow-x: auto;
  margin-top: 6px;
}

.game-dex-tiles {
  display: grid;
  grid-template-columns: repeat(var(--dex-columns), minmax(66px, 1fr));
  min-width: calc(var(--dex-columns) * 72px - 6px);
  gap: 6px;
  padding-block: 2px;
}

.game-dex-tile {
  position: relative;
  min-width: 0;
  border: 1px solid var(--pc-border);
  border-radius: 6px;
  background: var(--pc-surface);
}

.game-dex-tile.is-caught {
  border-color: color-mix(in srgb, var(--pc-ok) 48%, var(--pc-border));
}

.game-dex-tile.is-match {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.game-dex-tile.is-dim > button {
  opacity: 0.43;
}

.soften-caught .game-dex-tile.is-caught:not(.is-match) .game-dex-mon {
  opacity: 0.6;
}

.soften-caught .game-dex-tile.is-caught.is-dim .game-dex-mon {
  opacity: 0.36;
}

.game-dex .game-dex-tile:hover > button,
.game-dex .game-dex-tile:focus-within > button {
  opacity: 1;
}

.game-dex-mon {
  display: grid;
  grid-template-rows: 42px 12px 28px;
  justify-items: center;
  align-items: center;
  gap: 1px;
  width: 100%;
  padding: 13px 3px 3px;
  border-radius: inherit;
  cursor: pointer;
}

.game-dex-mon img {
  object-fit: contain;
  image-rendering: pixelated;
}

.game-dex-mark {
  position: absolute;
  inset-block-start: 2px;
  inset-inline-end: 2px;
  display: grid;
  place-items: center;
  width: 23px;
  height: 23px;
  border: 1px solid var(--pc-border);
  border-radius: 5px;
  background: var(--pc-surface);
  color: var(--pc-muted);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.game-dex-mark[aria-pressed="true"] {
  border-color: var(--pc-ok);
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
  font-weight: 700;
}

.game-dex-mon:focus-visible,
.game-dex-mark:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: -2px;
}

.game-dex-no,
.game-dex-name {
  font-size: 11px;
  line-height: 1.2;
}

.game-dex-no {
  color: var(--pc-muted);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.game-dex-name {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.game-dex button:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
