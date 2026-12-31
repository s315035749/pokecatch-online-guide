<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';

const { t, tf } = useLocale();

const props = withDefaults(
  defineProps<{
    placeholder?: string;
    presets?: string[];
  }>(),
  {
    placeholder: '',
    presets: () => []
  }
);

const effectivePlaceholder = computed(() => props.placeholder || t('搜索表格内容', 'Search table', '表内を検索'));

const rootEl = ref<HTMLElement | null>(null);
const query = ref('');
const activePreset = ref('');
const visibleCount = ref(0);
const totalCount = ref(0);
const searchEl = ref<HTMLInputElement | null>(null);
const sections = ref<{ id: string; label: string; count: number }[]>([]);

// The two generated reference pages contain tables, regional subheadings and
// standalone notes. Index their original cells once, including the form ID column.
const rates = ref<string[]>([]);
const regionPresets = ref<string[]>([]);
const groups: {
  heading: HTMLElement;
  label: string;
  blocks: {
    nodes: HTMLElement[];
    rows: { element: HTMLElement; text: string }[];
  }[];
}[] = [];

function indexPage(panel: HTMLElement) {
  const intro = panel.previousElementSibling;
  if (intro instanceof HTMLUListElement) {
    rates.value = Array.from(intro.children, li => li.textContent || '');
    intro.style.display = 'none';
  }

  let group: typeof groups[number] | undefined;
  let notes: HTMLElement[] = [];
  for (let node = panel.nextElementSibling; node instanceof HTMLElement; node = node.nextElementSibling) {
    if (node.tagName === 'H2') {
      const label = (node.textContent || '').replace(/\u200b/g, '').replace(/^\s*#?\s*\d+\.\s*/, '').replace(/\s*[（(][^）)]*[）)]\s*#?\s*$/, '').trim();
      group = { heading: node, label, blocks: [] };
      groups.push(group);
      notes = [];
    } else if (group && node.tagName === 'H3') {
      notes.push(node);
    } else if (group && node instanceof HTMLTableElement) {
      const fields = Array.from(node.querySelectorAll('thead th'), th => th.textContent || '');
      const primary = fields.findIndex(field => ['宝可梦', 'Pokémon', '游走宝可梦', 'Roaming Pokémon', '目标神兽', 'Target', '基础宝可梦', 'Base Pokémon', 'ポケモン', '徘徊ポケモン', '移動するポケモン', '対象', '対象の伝説ポケモン', '進化前のポケモン', '基本ポケモン'].includes(field));
      const formId = fields[0] === '形态ID' || fields[0] === 'Form ID' || /^フォルム\s*ID$/.test(fields[0]);
      const rows = Array.from(node.querySelectorAll<HTMLTableRowElement>('tbody tr'), element => {
        const cells = Array.from(element.cells, (cell, i) => {
          cell.dataset.field = fields[i];
          if (i === primary) cell.classList.add('tqf-name');
          return cell.textContent || '';
        });
        if (fields[0] === '#' && !regionPresets.value.includes(cells[1])) regionPresets.value.push(cells[1]);
        if (formId) cells[0] = '#' + cells[0];
        return { element, text: cells.join(' ').toLowerCase() };
      });
      node.classList.add('tqf-results');
      group.blocks.push({ nodes: [...notes, node], rows });
      notes = [];
    } else if (group && node instanceof HTMLUListElement) {
      if (node.nextElementSibling instanceof HTMLTableElement) {
        notes.push(node); // Roaming duration, level and catch rate apply to all rows here.
      } else {
        const rows = Array.from(node.querySelectorAll('li'), element => ({ element, text: (element.textContent || '').toLowerCase() }));
        group.blocks.push({ nodes: [node], rows });
      }
    }
  }
}

const singleSection = computed(() => sections.value.length === 1 && visibleCount.value < totalCount.value);
const shortcuts = computed(() => [...new Set([...regionPresets.value, ...props.presets])]);

function applyFilter() {
  const terms = [activePreset.value, query.value].join(' ').toLowerCase().split(/\s+/).filter(Boolean);
  const matched = [];
  let total = 0;
  let visible = 0;
  for (const { heading, label, blocks } of groups) {
    let count = 0;
    for (const { nodes, rows } of blocks) {
      let hits = 0;
      for (const { element, text } of rows) {
        const show = terms.every(term => text.includes(term));
        element.style.display = show ? '' : 'none';
        if (show) hits++;
      }
      for (const node of nodes) node.style.display = hits ? '' : 'none';
      count += hits;
      total += rows.length;
    }
    if (blocks.length) heading.style.display = count ? '' : 'none';
    if (count && heading.id) matched.push({ id: heading.id, label, count });
    visible += count;
  }
  sections.value = matched;
  totalCount.value = total;
  visibleCount.value = visible;
}

function togglePreset(preset: string) {
  activePreset.value = activePreset.value === preset ? '' : preset;
}

function clearFilter() {
  query.value = '';
  activePreset.value = '';
  searchEl.value?.focus();
}

watch([query, activePreset], () => {
  applyFilter();
});

onMounted(async () => {
  await nextTick();
  if (!rootEl.value) return;
  indexPage(rootEl.value);
  applyFilter();
});

onBeforeUnmount(() => {
  const intro = rootEl.value?.previousElementSibling;
  if (intro instanceof HTMLUListElement) intro.style.display = '';
  for (const { heading, blocks } of groups) {
    heading.style.display = '';
    for (const { nodes, rows } of blocks) {
      for (const node of nodes) {
        node.style.display = '';
        node.classList.remove('tqf-results');
      }
      for (const { element } of rows) {
        element.style.display = '';
        for (const cell of element.querySelectorAll('td')) {
          delete cell.dataset.field;
          cell.classList.remove('tqf-name');
        }
      }
    }
  }
});
</script>

<template>
  <div ref="rootEl" class="tqf-panel" :class="{ 'tqf-single': singleSection }">
    <div class="tqf-row">
      <input
        ref="searchEl"
        v-model="query"
        class="pc-input tqf-input"
        type="search"
        :placeholder="effectivePlaceholder"
        :aria-label="effectivePlaceholder"
      />
      <span v-if="totalCount > 0" class="pc-meta tqf-count" role="status">
        <strong v-if="singleSection">{{ sections[0].label }} · </strong>
        {{ visibleCount === totalCount ? tf('共 {n} 条', '{n} entries', { n: totalCount }, '全{n}件') : tf('匹配 {n} 条', 'Matches: {n}', { n: visibleCount }, '{n}件が一致') }}
      </span>
      <button
        v-if="query || activePreset"
        type="button"
        class="pc-btn pc-btn-sm"
        @click="clearFilter"
      >
        {{ t('清空筛选', 'Clear', 'クリア') }}
      </button>
    </div>

    <div v-if="shortcuts.length" class="tqf-presets">
      <button
        v-for="p in shortcuts"
        :key="p"
        type="button"
        class="pc-chip"
        :class="{ active: activePreset === p }"
        :aria-pressed="activePreset === p"
        @click="togglePreset(p)"
      >
        {{ p }}
      </button>
    </div>

    <div v-if="sections.length > 1 || rates.length" class="tqf-tools">
      <details v-if="sections.length > 1">
        <summary>{{ t('跳到分组', 'Jump to section', '項目へ移動') }}</summary>
        <nav class="tqf-sections" :aria-label="t('匹配的分组', 'Matching sections', '一致する項目')">
          <a v-for="section in sections" :key="section.id" :href="`#${section.id}`">
            {{ section.label }} <span>{{ section.count }}</span>
          </a>
        </nav>
      </details>
      <details v-if="rates.length">
        <summary>{{ t('野生出现与捕获参数', 'Spawn and catch rates', '野生の出現率と捕獲率') }}</summary>
        <ul><li v-for="rate in rates" :key="rate">{{ rate }}</li></ul>
      </details>
    </div>
    <div v-if="(query || activePreset) && visibleCount === 0" class="pc-empty tqf-empty">
      {{ t('没有匹配的记录。清空筛选条件后可查看全部条目。', 'No matching rows. Clear filters to view all entries.', '一致する項目がありません。絞り込みを解除するとすべて表示されます。') }}
    </div>
  </div>
</template>

<style scoped>
.tqf-panel {
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-lg);
  background: var(--tint, var(--pc-card-bg));
  padding: 12px 14px 6px;
  margin: 12px 0 16px;
}

.tqf-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.tqf-input {
  flex: 1 1 180px;
  min-width: 0;
  max-width: none;
  min-height: 40px;
}

.tqf-count {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
.tqf-tools { display: flex; flex-wrap: wrap; align-items: start; gap: 0 20px; margin-top: 6px; }
.tqf-tools details[open] { flex: 1 0 100%; }
.tqf-tools summary { margin: 0; width: fit-content; padding: 6px 0; cursor: pointer; color: var(--accent); font-size: var(--pc-fs-sm); font-weight: 650; }
.tqf-panel :is(button, summary, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tqf-sections {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  border-top: 1px solid var(--keyline, var(--pc-border));
  padding-top: 4px;
}
.tqf-sections a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  font-weight: 650;
  color: var(--accent, var(--vp-c-brand-1));
  text-decoration: none;
}
.tqf-sections a:hover { text-decoration: underline; }
.tqf-sections span { font-size: 13px; color: var(--pc-muted); font-variant-numeric: tabular-nums; }

.tqf-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.tqf-empty {
  margin-top: 12px;
  padding: 16px 12px;
}

@media (max-width: 640px) {
  .tqf-input { flex-basis: 100%; font-size: 16px; }
  .tqf-count { margin-left: 0; margin-right: auto; }
  .tqf-presets { margin-top: 6px; }
  .tqf-tools { gap: 0 12px; }
}
</style>

<style>
/* Keep long acquisition conditions inside the generated tables on these two pages. */
.vp-doc .tqf-panel ~ table:not(.pc-table) tr :is(td, th),
.vp-doc .tqf-panel ~ table:not(.pc-table) td code {
  white-space: normal;
  overflow-wrap: anywhere;
}
.vp-doc .tqf-single ~ :is(h2, h3) {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  overflow: hidden;
}
@media (min-width: 821px) {
  .vp-doc .tqf-panel ~ table:not(.pc-table) { table-layout: fixed; }
  .vp-doc table.tqf-results thead tr:has(> :nth-child(7)) th:first-child { width: 5%; }
  .vp-doc table.tqf-results thead tr:has(> :nth-child(7)) th:nth-child(2) { width: 10%; }
  .vp-doc table.tqf-results thead tr:has(> :nth-child(7)) th:nth-child(6) { width: 25%; }
  .vp-doc table.tqf-results thead tr:has(> :nth-child(7)) th:last-child { width: 10%; }
  .vp-doc table.tqf-results thead tr:has(> :nth-child(5):last-child) th:last-child { width: 40%; }
  .vp-doc table.tqf-results thead tr:has(> :nth-child(3):last-child) th:last-child { width: 48%; }
  .vp-doc table.tqf-results thead tr:has(> :nth-child(2):last-child) th:last-child { width: 72%; }
}
@media (max-width: 820px) {
  .vp-doc .tqf-panel ~ table.tqf-results,
  .vp-doc .tqf-panel ~ table.tqf-results tbody {
    display: block;
    width: 100%;
    margin: 0;
    border: 0;
    background: none;
  }
  .vp-doc table.tqf-results thead {
    position: absolute;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
    overflow: hidden;
  }
  .vp-doc table.tqf-results tbody tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px 12px;
    margin-block: 8px;
    padding: 10px 12px;
    border: 1px solid var(--pc-border);
    border-radius: var(--pc-r-md);
    background: var(--pc-surface);
  }
  .vp-doc table.tqf-results tbody tr td {
    display: grid;
    grid-template-columns: 31% minmax(0, 1fr);
    gap: 8px;
    width: auto;
    min-width: 0;
    padding: 0;
    border: 0;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.55;
  }
  .vp-doc table.tqf-results td::before {
    content: attr(data-field);
    font-size: var(--pc-fs-sm);
    color: var(--pc-muted);
  }
  .vp-doc table.tqf-results tbody tr td.tqf-name {
    order: -1;
    font-weight: 700;
    color: var(--accent);
  }
  .vp-doc table.tqf-results tbody tr td:last-child:not(:nth-child(7)) { display: block; }
  .vp-doc table.tqf-results tbody tr td:last-child::before { display: block; }
  .vp-doc table.tqf-results tr:has(> td:nth-child(3):last-child) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .vp-doc table.tqf-results tr:has(> td:nth-child(3):last-child) td {
    display: block;
    font-weight: 650;
  }
  .vp-doc table.tqf-results tr:has(> td:nth-child(3):last-child) td::before { display: block; font-weight: 400; }
  .vp-doc table.tqf-results tr:has(> td:nth-child(3):last-child) td:last-child {
    grid-column: 1 / -1;
    color: var(--accent);
  }
  .vp-doc table.tqf-results tr:has(> td:nth-child(3):last-child) td:last-child::before { display: inline; margin-right: 8px; }
}
</style>
