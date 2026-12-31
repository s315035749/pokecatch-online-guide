<script setup lang="ts">
import { computed, nextTick, onMounted, ref, toRef, watch } from 'vue';
import layout from '../../data/pokedex-grid.json';
import pokedex from '../../data/pokedex-full.json';
import {
  clearDexProgress, exportDexProgress, formatDexNum, importDexProgress, readDexStorage,
  setDexCaught, toggleDexCaught, writeDexStorage
} from '../utils/dexProgress';
import { guideJa, jaName } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';
import { pokedexRegion } from '../utils/pageContext';
import { openQuickDex, quickDexId } from '../utils/quickDex';
import PokedexSprite from './PokedexSprite.vue';

const props = defineProps<{
  filtersActive: boolean;
  caughtFilter: 'all' | 'uncaught' | 'caught';
  caught: ReadonlySet<number>;
  counts: Record<string, {base: number; total: number; bonus?: number}> | null;
  fromBox: boolean;
  shiny: boolean;
  imageState: (id: number) => 'caught' | 'seen' | 'unknown' | undefined;
  matches: (id: number) => boolean;
  exactIds?: ReadonlySet<number>;
}>();
const emit = defineEmits<{ clear: [] }>();
const { isJa, t, tf, isEn } = useLocale();
const caught = toRef(props, 'caught');
const byId = new Map(pokedex.list.map((entry) => [entry.id, entry]));
const canMark = computed(() => !props.fromBox);

const COLUMNS = 11;
const soften = ref(false);
const fastMark = ref(false);
const folded = ref(new Set(layout.regions.map(({ key }) => key)));
const board = ref<HTMLElement | null>(null);
const importInput = ref<HTMLInputElement | null>(null);
const hoveredId = ref<number>();
const focusedId = ref<number>();
const importStatus = ref<string>();
watch(caught, () => { importStatus.value = undefined; });
watch([() => props.fromBox, () => props.shiny], () => { fastMark.value = false; });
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
  name: isJa?.value ? guideJa(region.nameZh) : isEn.value ? region.nameEn : region.nameZh,
  ids: region.unlockedIds
})));

const exact = computed(() => Object.fromEntries(groups.value.map(group => [group.key,
  group.ids.filter(id => caught.value.has(id)).length
])));

// Keep the original coordinates even when only a few slots match.
const matchingSlots = computed(() => groups.value.flatMap(group => group.ids.flatMap((id, index) => {
  if (props.caughtFilter !== 'all' && caught.value.has(id) !== (props.caughtFilter === 'caught')) return [];
  return props.matches(id) ? [{ id, index, group }] : [];
})));
const matchingIds = computed(() => new Set(matchingSlots.value.map(({ id }) => id)));
const matchCounts = computed(() => Object.fromEntries(groups.value.map(group => [
  group.key, group.ids.filter(id => matchingIds.value.has(id)).length
])));
const matchOffset = ref(0);
const batchSize = 4;
// Rank the jump list only; every slot keeps its original region and index.
const rankedMatches = computed(() => {
  const exact = props.exactIds;
  if (!exact?.size) return matchingSlots.value;
  return [...matchingSlots.value].sort((a, b) => Number(exact.has(b.id)) - Number(exact.has(a.id)));
});
const visibleMatches = computed(() => rankedMatches.value.slice(matchOffset.value, matchOffset.value + batchSize));
watch(matchingSlots, () => { matchOffset.value = 0; });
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
  }, '{row}行{col}列');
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

async function jumpToMatch(id: number) {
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
  if (canMark.value && fastMark.value) {
    toggleDexCaught(id, props.shiny);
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
  if (window.confirm(t('清空本区的已抓标记？', 'Clear caught marks for this region?', 'この地方の捕獲済みマークを消しますか？'))) {
    setDexCaught(ids, false, props.shiny);
  }
}

function clearAll() {
  if (window.confirm(t('清空所有已抓标记？', 'Clear all caught marks?', 'すべての捕獲済みマークを消しますか？'))) clearDexProgress(props.shiny);
}

function downloadProgress() {
  const url = URL.createObjectURL(new Blob([exportDexProgress(props.shiny)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = props.shiny ? 'pokedex-shiny-progress.json' : 'pokedex-progress.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function uploadProgress(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const shiny = props.shiny;
    const text = await file.text();
    if (shiny !== props.shiny || !canMark.value) return;
    const before = caught.value.size;
    importDexProgress(text, shiny);
    await nextTick();
    importStatus.value = tf('进度已合并，新增 {added} 个标记，共 {total} 个。', 'Progress merged. Added {added} marks, {total} in total.', {
      added: caught.value.size - before, total: caught.value.size
    }, '進行状況を統合しました。{added}件追加、合計{total}件。');
  } catch {
    importStatus.value = t('导入失败，请选择从图鉴导出的 JSON 文件。', 'Import failed. Choose a JSON file exported from the Pokédex.', '読み込めません。図鑑から書き出したJSONファイルを選んでください。');
  } finally {
    input.value = '';
  }
}

function monName(id: number) {
  const entry = byId.get(id)!;
  return isJa?.value ? jaName(id) : isEn.value ? entry.nameEn : entry.nameZh;
}

function dexNumber(id: number) {
  return formatDexNum(byId.get(id)!);
}
</script>

<template>
  <div ref="board" class="game-dex" :class="{ 'soften-caught': canMark && soften }">
    <div class="game-dex-toolbar">
      <div class="game-dex-controls game-dex-status">
        <strong role="status">{{ filtersActive
          ? tf('匹配 {n} 格', 'Matching slots: {n}', { n: matchingIds.size }, '一致するマス {n}件')
          : tf('共 {n} 格', 'Total slots: {n}', { n: matchingIds.size }, '全{n}マス') }}</strong>
        <template v-if="matchingIds.size">
          <button class="game-dex-action" type="button" @click="jumpToMatch(rankedMatches[0].id)">
            {{ filtersActive ? t('定位首个结果', 'Go to first match', '最初の結果へ') : t('定位首格', 'Go to first slot', '先頭のマスへ') }}
          </button>
          <div v-if="filtersActive && matchingIds.size > batchSize" class="game-dex-controls game-dex-pages">
            <button class="pc-btn pc-btn-sm" type="button" :disabled="!matchOffset" @click="matchOffset -= batchSize">{{ t('上一组', 'Previous', '前のグループ') }}</button>
            <span>{{ matchOffset + 1 }}–{{ matchOffset + visibleMatches.length }} / {{ matchingIds.size }}</span>
            <button class="pc-btn pc-btn-sm" type="button" :disabled="matchOffset + batchSize >= matchingIds.size" @click="matchOffset += batchSize">{{ t('下一组', 'Next', '次のグループ') }}</button>
          </div>
        </template>
        <template v-else>
          <span>{{ t('没有符合条件的宝可梦。', 'No Pokémon match these filters.', '条件に一致するポケモンがいません。') }}</span>
          <button type="button" class="game-dex-action" @click="emit('clear')">{{ t('清空筛选', 'Clear filters', '条件をクリア') }}</button>
          <button v-if="pokedexRegion !== 'all'" type="button" class="game-dex-action" @click="pokedexRegion = 'all'">{{ t('搜索全部地区', 'Search all regions', '全地方から検索') }}</button>
        </template>
      </div>
      <div v-if="filtersActive && matchingIds.size" class="game-dex-results" role="group" :aria-label="t('定位匹配格子', 'Locate matching slots', '一致するマスへ')">
        <button
          v-for="slot in visibleMatches"
          :key="slot.id"
          type="button"
          :aria-label="tf('定位 {name}，{region}，{pos}', 'Locate {name}, {region}, {pos}', { name: monName(slot.id), region: slot.group.name, pos: coordinate(slot.index) }, '{name}を表示、{region}、{pos}')"
          @click="jumpToMatch(slot.id)"
        >
          <PokedexSprite :mon-id="slot.id" :shiny="shiny" :data-box-dex="imageState(slot.id)" width="42" height="42" alt="" />
          <span>
            <strong>{{ monName(slot.id) }}</strong>
            <span>{{ slot.group.name }} · No.{{ dexNumber(slot.id) }}</span>
            <span>{{ coordinate(slot.index) }}</span>
          </span>
        </button>
      </div>
      <div v-if="canMark" class="game-dex-controls game-dex-progress-actions">
        <label
          class="game-dex-check"
          :title="t('开启后点击头像直接切换已抓状态，不会弹出详情卡片', 'When enabled, clicking a portrait directly toggles caught instead of opening the detail modal', 'オンにするとアイコンを押すだけで捕獲済みを切り替えられます。詳細カードは開きません。')"
        >
          <input v-model="fastMark" type="checkbox" />
          {{ t('点格标抓', 'Quick mark', 'タップで捕獲済みに') }}
          <strong v-if="fastMark">{{ t('不打开图鉴', 'No popup', '詳細を開かない') }}</strong>
        </label>
        <label class="game-dex-check">
          <input v-model="soften" type="checkbox" />
          {{ t('柔化已抓', 'Soften caught', '捕獲済みを薄く表示') }}
        </label>
        <details class="game-dex-progress-btns">
          <summary>{{ tf('管理进度 · {n}', 'Manage progress ({n})', { n: caught.size }, '進行状況の管理・{n}') }}</summary>
          <p v-if="shiny" class="pc-meta">{{ t('仅管理异色标记，普通图鉴和交换异色的手动记录不受影响。','These marks belong to the Shiny Pokédex only. Normal and Shiny trade marks stay separate.', '色違いのマークだけを管理します。通常図鑑と色違い交換の手動記録には影響しません。') }}</p>
          <p v-else class="pc-meta">{{ t('和游戏图鉴进度圈一样，基础收集只算 1 种未知图腾和 1 种彩粉蝶。不同字母和花纹可分别标记。', 'As on the in-game Pokédex ring, Unown and Vivillon each count once. You can mark each letter and pattern separately.', 'ゲーム内の図鑑と同様、基本収集ではアンノーンとビビヨンを各1種と数えます。文字や模様ごとにマークできます。') }}</p>
          <div class="game-dex-controls">
            <button class="pc-btn pc-btn-sm" type="button" @click="downloadProgress">{{ t('导出进度', 'Export progress', '進行状況を書き出す') }}</button>
            <button class="pc-btn pc-btn-sm" type="button" @click="importInput?.click()">{{ t('导入进度', 'Import progress', '進行状況を読み込む') }}</button>
            <input ref="importInput" type="file" accept=".json,application/json" hidden @change="uploadProgress" />
            <button class="pc-btn pc-btn-sm" type="button" :disabled="!caught.size" @click="clearAll">{{ t('清空全部标记', 'Clear all marks', '全マークを消す') }}</button>
            <span class="pc-meta" role="status">{{ importStatus }}</span>
          </div>
        </details>
      </div>
    </div>

    <div class="game-dex-navigation game-dex-controls">
      <template v-if="pokedexRegion === 'all'">
        <nav class="game-dex-jump" :aria-label="t('地区快速跳转', 'Jump to region', '地方に移動')">
          <button
            v-for="group in groups"
            :key="group.key"
            class="pc-btn pc-btn-sm"
            type="button"
            :style="{ '--region-color': group.color }"
            @click="jumpToRegion(group.key)"
          >{{ group.name }}</button>
        </nav>
        <button class="pc-btn pc-btn-sm" type="button" @click="folded.clear()">{{ t('全部展开', 'Expand all', 'すべて開く') }}</button>
        <button class="pc-btn pc-btn-sm" type="button" @click="folded = new Set(layout.regions.map(({ key }) => key))">{{ t('全部折叠', 'Collapse all', 'すべて閉じる') }}</button>
      </template>
      <span class="pc-meta game-dex-position">
        {{ activePosition ? `${activePosition.group.name} · ${coordinate(activePosition.index)}` : t('格子坐标', 'Slot coordinates', 'マスの位置') }}
      </span>
    </div>

    <section
      v-for="group in groups"
      :key="group.key"
      class="game-dex-region"
      :data-region="group.key"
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
          <strong v-if="filtersActive" class="game-dex-hits">{{ tf('匹配 {n} 格', 'Matches: {n}', { n: matchCounts[group.key] }, '一致するマス {n}件') }}</strong>
          <template v-if="counts">
            <span class="base-count">{{ shiny ? t('异色登记','Shiny registered', '色違い登録') : t('基础收集','Base collected', '基本収集') }} {{ counts[group.key].base }} / {{ counts[group.key].total }}</span>
            <strong v-if="shiny" class="dex-bonus">{{ t('异色加成','Shiny bonus', '色違いボーナス') }} +{{ counts[group.key].bonus }}%</strong>
          </template>
          <span v-if="canMark">{{ tf('已标格数 {n} / {total}', 'Marked slots {n} / {total}', { n: exact[group.key], total: group.ids.length }, 'マーク済み {n} / {total} マス') }}</span>
        </div>
        <div v-if="canMark && !isFolded(group.key)" class="game-dex-controls game-dex-region-actions">
          <button class="pc-btn pc-btn-sm" type="button" :disabled="exact[group.key] === group.ids.length" @click="setDexCaught(group.ids, true, shiny)">
            {{ t('本区全标已抓', 'Mark region caught', 'この地方を全て捕獲済みに') }}
          </button>
          <button class="pc-btn pc-btn-sm" type="button" :disabled="!exact[group.key]" @click="clearRegion(group.ids)">
            {{ t('清空本区', 'Clear region', 'この地方をクリア') }}
          </button>
        </div>
        <progress
          v-if="counts"
          class="game-dex-progress"
          :class="{ segmented: shiny }"
          :value="counts[group.key].base"
          :max="counts[group.key].total"
          :aria-label="group.name + ' ' + (shiny ? t('异色登记','Shiny registered', '色違い登録') : t('基础收集','Base collected', '基本収集'))"
        />
      </div>
      <div v-show="!isFolded(group.key)" :id="`dex-grid-region-${group.key}`" class="game-dex-scroll">
        <div v-if="!isFolded(group.key)" class="game-dex-tiles" :style="{ '--dex-columns': COLUMNS }" @mouseleave="hoveredId = undefined">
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
              <PokedexSprite :mon-id="id" :shiny="shiny" :data-box-dex="imageState(id)" alt="" width="42" height="42" loading="lazy" decoding="async" />
              <span class="game-dex-no">No.{{ dexNumber(id) }}</span>
              <span class="game-dex-name">{{ monName(id) }}</span>
            </button>
            <button
              v-if="canMark"
              type="button"
              class="game-dex-mark"
              :title="caught.has(id) ? t('取消已抓', 'Unmark caught', '捕獲済みを解除') : t('标记已抓', 'Mark caught', '捕獲済みにする')"
              :aria-label="tf('标记 {name} 已抓', 'Mark {name} caught', { name: monName(id) }, '{name}を捕獲済みにする')"
              :aria-pressed="caught.has(id)"
              @click.stop="toggleDexCaught(id, shiny)"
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
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.game-dex-toolbar {
  display: grid;
  gap: 8px;
  padding-top: 8px;
}
.game-dex-status strong, .game-dex-action, .game-dex-hits,
.game-dex-progress-btns summary { margin: 0; color: var(--accent); font-weight: 700; }
.game-dex-action, .game-dex-progress-btns summary { padding-block: 6px; cursor: pointer; }
.game-dex-action:hover { text-decoration: underline; }
.game-dex-pages { margin-inline-start: auto; font-size: 13px; }
.game-dex-results {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.game-dex-results button {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  text-align: start;
  padding: 6px;
  border-left: 3px solid var(--keyline);
  background: var(--tint);
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.game-dex-results img { flex: none; image-rendering: pixelated; }
.game-dex-results strong { color: var(--vp-c-text-1); font-size: 14px; }
.game-dex-results span { display: block; }
.game-dex-results button:hover { border-color: var(--accent); }
.game-dex button:focus-visible, .game-dex summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.game-dex .pc-meta, .game-dex .pc-btn { font-size: 13px; }
.game-dex .pc-btn { min-height: 34px; }
@container (max-width: 800px) {
  .game-dex-results { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 390px) {
  .game-dex-results { grid-template-columns: minmax(0, 1fr); }
  .game-dex-results span span { display: inline; margin-inline-start: 6px; }
  .game-dex .game-dex-pages { margin-inline-start: 0; }
}

.game-dex-controls,
.game-dex-jump {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.game-dex-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--pc-fs-sm);
}

.game-dex-check input {
  appearance: auto;
  width: 17px;
  height: 17px;
  accent-color: var(--accent);
}

.game-dex-progress-actions {
  padding-top: 8px;
  border-top: 1px solid var(--pc-border);
}

.game-dex-progress-btns { margin-inline-start: auto; }
.game-dex-progress-btns[open] { flex: 1 0 100%; min-width: 0; }
.game-dex-progress-btns .game-dex-controls { padding-bottom: 8px; }
.game-dex-navigation { margin-block: 8px; }

.game-dex-position {
  margin-inline-start: auto;
  flex: 0 1 28ch;
  min-width: min(28ch, 100%);
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.game-dex-jump button {
  border-block-end: 2px solid var(--region-color);
}

@container (max-width: 580px) {
  .game-dex-jump { width: 100%; gap: 4px; }
  .game-dex-jump .pc-btn { flex: 1 0 auto; padding-inline: 4px; }
  .game-dex-jump:lang(en) .pc-btn { flex-basis: 28%; }
  .game-dex-navigation .game-dex-position { flex: 0 0 100%; min-width: 0; line-height: 1.4; }
  .game-dex .game-dex-region-name button:lang(en) { scroll-margin-top: 152px; }
  .game-dex-navigation > .pc-btn { flex: 1; }
  .game-dex-region-head .game-dex-counts { gap: 2px 8px; }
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
  background: color-mix(in srgb, var(--region-color) 7%, var(--pc-surface));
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
  padding: 6px 8px 6px 0;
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

.game-dex-progress.segmented {
  height: 7px;
  mask-image: repeating-linear-gradient(to right, #000 0 calc(10% - 3px), transparent calc(10% - 3px) 10%);
}
.dex-bonus { color: var(--accent); }
.game-dex-progress::-webkit-progress-bar {
  background: var(--pc-border);
}

/* Preserve the client tint on the header. The thin fill needs more contrast against the track. */
.game-dex-region[data-region="kalos"] .game-dex-progress {
  --progress-color: color-mix(in srgb, var(--region-color) 80%, var(--vp-c-text-1));
}

.game-dex-progress::-webkit-progress-value {
  background: var(--progress-color, var(--region-color));
}

.game-dex-progress::-moz-progress-bar {
  background: var(--progress-color, var(--region-color));
}

.game-dex-scroll {
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  scrollbar-color: var(--keyline) var(--tint);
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
  border-color: var(--accent);
  background: var(--tint);
  box-shadow: inset 0 -3px var(--accent);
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
  grid-template-rows: 42px minmax(16px, auto) minmax(32px, auto);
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
  width: 28px;
  height: 28px;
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

.game-dex-no,
.game-dex-name {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.2;
}

.game-dex-no {
  color: var(--pc-muted);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.game-dex-name { font-weight: 600; }

.game-dex button:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
