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

const effectivePlaceholder = computed(() => props.placeholder || t('搜索表格内容', 'Search table'));

const rootEl = ref<HTMLElement | null>(null);
const query = ref('');
const activePreset = ref('');
const visibleCount = ref(0);
const totalCount = ref(0);
const searchEl = ref<HTMLInputElement | null>(null);
const sections = ref<{ id: string; label: string; count: number }[]>([]);

function groupFor(table: HTMLTableElement) {
  let heading = table.previousElementSibling;
  while (heading && heading.tagName !== 'H2') heading = heading.previousElementSibling;
  return heading;
}

function getDocTables(): HTMLTableElement[] {
  const container = rootEl.value?.closest('.vp-doc');
  if (!container) return [];
  return Array.from(container.querySelectorAll('table'));
}

function applyFilter() {
  const tables = getDocTables();
  const terms = [activePreset.value, query.value]
    .join(' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  let total = 0;
  let visible = 0;
  const groups = new Map<string, { id: string; label: string; count: number }>();

  for (const table of tables) {
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    let tableVisible = 0;
    for (const row of rows) {
      total++;
      const text = (row.textContent || '').toLowerCase();
      const matched = terms.every((t) => text.includes(t));
      (row as HTMLElement).style.display = matched ? '' : 'none';
      if (matched) {
        visible++;
        tableVisible++;
      }
    }
    const heading = groupFor(table);
    if (heading?.id) {
      const group = groups.get(heading.id) ?? {
        id: heading.id,
        label: (heading.textContent || '').replace(/\u200b/g, '').replace(/^\s*#?\s*\d+\.\s*/, '').replace(/\s*[（(][^）)]*[）)]\s*#?\s*$/, '').trim(),
        count: 0
      };
      group.count += tableVisible;
      groups.set(heading.id, group);
    }
    const hideTable = tableVisible === 0 && terms.length > 0;
    table.style.display = hideTable ? 'none' : '';
    // 若紧邻上方为 h3 分组小标题，同步隐藏空分组标题
    const prev = table.previousElementSibling as HTMLElement | null;
    if (prev && prev.tagName === 'H3') {
      prev.style.display = hideTable ? 'none' : '';
    }
  }

  sections.value = [...groups.values()].filter(group => group.count > 0);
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
  applyFilter();
});

onBeforeUnmount(() => {
  const tables = getDocTables();
  for (const table of tables) {
    table.style.display = '';
    const prev = table.previousElementSibling as HTMLElement | null;
    if (prev && prev.tagName === 'H3') prev.style.display = '';
    for (const row of Array.from(table.querySelectorAll('tbody tr'))) {
      (row as HTMLElement).style.display = '';
    }
  }
});
</script>

<template>
  <div ref="rootEl" class="tqf-panel">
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
        {{ tf('显示 {v} / {tot} 条', 'Showing {v} / {tot}', { v: visibleCount, tot: totalCount }) }}
      </span>
      <button
        v-if="query || activePreset"
        type="button"
        class="pc-btn pc-btn-sm"
        @click="clearFilter"
      >
        {{ t('清空筛选', 'Clear') }}
      </button>
    </div>

    <div v-if="presets.length" class="tqf-presets">
      <button
        v-for="p in presets"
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

    <nav v-if="sections.length" class="tqf-sections" :aria-label="t('匹配的分组', 'Matching sections')">
      <a v-for="section in sections" :key="section.id" :href="`#${section.id}`">
        {{ section.label }} <span>{{ tf('{n} 条', '{n} rows', { n: section.count }) }}</span>
      </a>
    </nav>
    <div v-if="(query || activePreset) && visibleCount === 0" class="pc-empty tqf-empty">
      {{ t('没有匹配的记录。清空筛选条件后可查看全部条目。', 'No matching rows. Clear filters to view all entries.') }}
    </div>
  </div>
</template>

<style scoped>
.tqf-panel {
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-lg);
  background: var(--tint, var(--pc-card-bg));
  padding: 16px;
  margin: 16px 0 20px;
}

.tqf-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.tqf-input {
  flex: 1 1 280px;
  min-width: 0;
  max-width: min(100%, 460px);
}

.tqf-count {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
.tqf-sections {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  border-top: 1px solid var(--keyline, var(--pc-border));
  margin-top: 12px;
  padding-top: 8px;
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
  .tqf-count {
    margin-left: 0;
  }
}
</style>
