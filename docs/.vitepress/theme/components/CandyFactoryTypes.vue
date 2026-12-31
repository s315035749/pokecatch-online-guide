<script setup lang="ts">
import { useId } from 'vue';
import meta from '../../data/meta.json';
import { useLocale } from '../utils/i18n';
import { getTypeTextColor } from '../utils/typeColor';

const types = Object.values(meta.types);
const average = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

defineProps<{ modelValue: string; results?: Record<string, { avg: number }>; historical?: boolean }>();
defineEmits<{ 'update:modelValue': [type: string] }>();
const { t, typeName } = useLocale();
const label = useId();

// The type mark stays the same in both modes. Only public teams have floor averages.
const marks: Record<string, string> = {
  normal: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  fire: 'M13 2c1 6-6 7-4 12-2-1-3-3-3-5-6 8 1 13 6 13s12-6 5-15c0 3-1 4-2 5 2-5-2-10-2-10Z',
  water: 'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13ZM9 15q0 3 3 3',
  grass: 'M20 3C12 7 2 3 4 15c1 7 18 8 16-12ZM3 21l12-11M9 15h5',
  electric: 'M14 2 4 14h7l-1 8 10-13h-7z',
  ice: 'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 11l4-2-1-4M18 19l-1-4 4-2M3 13l4 2-1 4M18 5l-1 4 4 2',
  fighting: 'M4 11V7a2 2 0 0 1 4 0v3-5a2 2 0 0 1 4 0v5-4a2 2 0 0 1 4 0v5-3a2 2 0 0 1 4 0v7l-4 6H9l-5-6v-4h9l-3 4',
  poison: 'M8 20v-3a8 8 0 1 1 8 0v3H8ZM8 11l2 1m6-1-2 1m-2 5v3',
  ground: 'M2 18 10 4l8 14H2Zm6-4h3m4-8 7 12',
  flying: 'M3 20V10c0-3 3-5 6-5h13l-3 5H9m9 0-3 5H9m4 0-3 5H3Z',
  psychic: 'M20 17c4-7-2-15-10-13C1 6 1 19 10 20c8 1 10-10 3-12-5-1-7 6-2 7 2 0 3-2 2-3',
  bug: 'M8 7 5 3m11 4 3-4M5 13a7 7 0 0 1 14 0v1a7 7 0 0 1-14 0zM5 12h14m-7 0v9M2 10l3 2m14 0 3-2M2 18l3-2m14 0 3 2',
  rock: 'M2 15 7 5l9-2 6 12-7 5H6zM7 5l5 7 4-9m-4 9 3 8m-3-8L2 15',
  ghost: 'M4 21V11a8 8 0 1 1 16 0v10l-4-3-4 3-4-3zM9 10v3m6-3v3',
  dragon: 'M4 20c1-4 5-7 10-7L8 9l3-3-1-4 6 3 5 8-4 4-4-1-4 5M9 9 3 7l3 5m9-3h1',
  dark: 'M20 16A9 9 0 0 1 8 4a9 9 0 1 0 12 12ZM17 3v6m-3-3h6',
  steel: 'M7 3h10l5 9-5 9H7L2 12zM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  fairy: 'M10 3c1 7 3 9 8 10-5 1-7 3-8 9-1-6-3-8-8-9 5-1 7-3 8-10Zm9-1v6m-3-3h6'
};
</script>

<template>
  <div class="cf-types" role="group" :aria-labelledby="label">
    <div class="cf-label">
      <b :id="label">{{ results ? t('选择属性主题', 'Select factory type', 'タイプを選択') : t('今日工厂主题', 'Factory type today', '今日の工場のタイプ') }}</b>
      <span>{{ results
        ? (historical ? t('历史平均通过层数 / 趟', 'Historical floors per run', '過去の平均クリア階数（1回あたり）') : t('平均通过层数 / 趟', 'Average floors per run', '平均クリア階数（1回あたり）'))
        : t('请选择游戏内显示的属性', 'Select the type shown in game', 'ゲーム内のタイプを選んでください') }}</span>
    </div>
    <div class="cf-type-grid">
      <button v-for="row in types" :key="row.key" type="button" class="cf-type-btn"
        :data-type="row.key" :aria-pressed="row.key === modelValue"
        @click="$emit('update:modelValue', row.key)">
        <span class="cf-type-name">
          <svg class="cf-mark" viewBox="0 0 24 24" aria-hidden="true" fill="none"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
            :style="{ backgroundColor: row.color, color: getTypeTextColor(row.key) }">
            <path :d="marks[row.key]" />
          </svg>
          {{ typeName(row.key, row.zh) }}
        </span>
        <span v-if="results" class="cf-floor">{{ results[row.key]
          ? average.format(results[row.key].avg) + t(' 层', 'F', '階') : t('待验证', 'Pending', '検証待ち') }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.cf-types { container: factory-types / inline-size; font-size: 14px; line-height: 1.4; }
.cf-label { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 12px; margin-bottom: 8px; }
.cf-label b { font-size: 16px; }
.cf-label span, .cf-floor { color: var(--vp-c-text-2); font-size: 13px; }
.cf-type-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
.cf-type-btn {
  display: flex; align-items: center; gap: 4px; min-height: 44px; padding: 5px 9px;
  color: var(--vp-c-text-1); background: var(--pc-surface); cursor: pointer;
  border: 1px solid var(--keyline); border-radius: 7px;
}
.cf-type-name { display: inline-flex; align-items: center; gap: 6px; font-weight: 650; }
.cf-mark { flex: none; width: 24px; height: 24px; border-radius: 50%; padding: 4px; }
.cf-floor { margin-left: auto; white-space: nowrap; font-variant-numeric: tabular-nums; }
.cf-type-btn:hover { border-color: var(--accent); }
.cf-type-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.cf-type-btn[aria-pressed="true"] {
  border-color: var(--accent); background: var(--tint); color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.cf-type-btn[aria-pressed="true"] .cf-floor { color: inherit; font-weight: 700; }
@container factory-types (max-width: 659px) {
  .cf-type-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container factory-types (max-width: 989px) {
  .cf-type-btn { flex-direction: column; justify-content: center; gap: 2px; padding: 5px 2px; }
  .cf-type-name { gap: 4px; font-size: 13px; }
  .cf-mark { width: 20px; height: 20px; padding: 3px; }
  .cf-floor { margin: 0; font-size: 12px; }
}
@container factory-types (min-width: 990px) and (max-width: 1199px) {
  .cf-type-btn:lang(ja) { padding-inline: 4px; }
  .cf-type-name:lang(ja) { gap: 4px; font-size: 13px; }
  .cf-mark:lang(ja) { width: 20px; height: 20px; }
}
@container factory-types (max-width: 310px) {
  .cf-type-name:lang(ja) { gap: 2px; font-size: 12px; }
  .cf-mark:lang(ja) { width: 18px; height: 18px; }
}
</style>
