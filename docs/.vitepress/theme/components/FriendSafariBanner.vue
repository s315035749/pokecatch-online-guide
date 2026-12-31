<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import meta from '../../data/meta.json';
import friendSafari from '../../data/friend-safari.json';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

type ConditionKey = 'day' | 'night' | 'rain' | 'sun' | 'storm';
type SafariEntry = { id: number; conds?: ConditionKey[] };
type CondFilter = 'all' | 'always' | 'time' | 'weather';

const { t, tf, pokeName, typeName } = useLocale();
const typeMeta = (meta.types || {}) as Record<string, { zh: string; en?: string; color: string }>;
const cycle = friendSafari.cycle as string[];
const pools = friendSafari.pools as Record<string, SafariEntry[]>;
const habitats: Record<string, string> = {
  grass: 'forest', bug: 'forest', fighting: 'forest',
  water: 'sea', flying: 'sea', dragon: 'sea',
  ice: 'snow', steel: 'snow',
  fire: 'desert', rock: 'desert', ground: 'desert', electric: 'desert',
  ghost: 'moon', dark: 'moon', poison: 'moon',
  psychic: 'flower', normal: 'flower', fairy: 'flower'
};

const parisToday = ref('');
const selectedOffset = ref(0);
const calendarExpanded = ref(false);
const poolExpanded = ref(false);
const condFilter = ref<CondFilter>('all');
const countdown = ref('');

const weekdays = [
  ['周日', 'Sun', '日'], ['周一', 'Mon', '月'], ['周二', 'Tue', '火'], ['周三', 'Wed', '水'],
  ['周四', 'Thu', '木'], ['周五', 'Fri', '金'], ['周六', 'Sat', '土']
] as const;

const condLabels: Record<ConditionKey, { icon: string; zh: string; en: string; ja: string }> = {
  day: { icon: '☀️', zh: '白天', en: 'Day', ja: '昼' },
  night: { icon: '🌙', zh: '夜晚', en: 'Night', ja: '夜' },
  rain: { icon: '🌧️', zh: '雨天', en: 'Rain', ja: '雨' },
  sun: { icon: '🔆', zh: '晴天', en: 'Sun', ja: '晴れ' },
  storm: { icon: '⛈️', zh: '暴风雨', en: 'Storm', ja: '嵐' }
};

const parisCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

function dateToDayIndex(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

function dayIndexToDate(dayIndex: number): string {
  return new Date(dayIndex * 86400000).toISOString().slice(0, 10);
}

function safariTypeForDayIndex(dayIndex: number): string {
  const len = cycle.length;
  return cycle[((dayIndex % len) + len) % len];
}

function weekdayLabel(date: string): string {
  const idx = new Date(`${date}T00:00:00Z`).getUTCDay();
  return t(...weekdays[idx]);
}

function typeColor(typeKey: string): string {
  return typeMeta[typeKey]?.color || '#7B8C9E';
}

const baseDayIndex = computed(() => (parisToday.value ? dateToDayIndex(parisToday.value) : null));

const calendarDays = computed(() => {
  if (baseDayIndex.value === null) return [];
  return Array.from({ length: cycle.length }, (_, offset) => {
    const idx = baseDayIndex.value! + offset;
    const date = dayIndexToDate(idx);
    const type = safariTypeForDayIndex(idx);
    const entries = pools[type] || [];
    const preview = entries.find(entry => !entry.conds?.length) ?? entries[0];
    return {
      previewId: preview?.id,
      scene: `url(${import.meta.env.BASE_URL}home/${habitats[type] || 'forest'}.png)`,
      offset,
      date,
      shortDate: date.slice(5),
      weekday: weekdayLabel(date),
      type,
      color: typeColor(type),
      count: entries.length
    };
  });
});

const visibleDays = computed(() =>
  calendarExpanded.value ? calendarDays.value : calendarDays.value.slice(0, 6)
);

const selectedDay = computed(() => calendarDays.value[selectedOffset.value] || calendarDays.value[0] || null);

const allSelectedEntries = computed<SafariEntry[]>(() => {
  if (!selectedDay.value) return [];
  return pools[selectedDay.value.type] || [];
});

function classifyEntry(entry: SafariEntry): Exclude<CondFilter, 'all'> {
  if (!entry.conds || !entry.conds.length) return 'always';
  if (entry.conds.includes('day') || entry.conds.includes('night')) return 'time';
  return 'weather';
}

const filterCounts = computed(() => {
  const counts = { all: 0, always: 0, time: 0, weather: 0 };
  for (const entry of allSelectedEntries.value) {
    counts.all++;
    counts[classifyEntry(entry)]++;
  }
  return counts;
});

const filteredEntries = computed(() => {
  if (condFilter.value === 'all') return allSelectedEntries.value;
  return allSelectedEntries.value.filter((entry) => classifyEntry(entry) === condFilter.value);
});

function selectDay(offset: number) {
  selectedOffset.value = offset;
  condFilter.value = 'all';
}

function nextParisMidnight(now: number, date: string) {
  let low = now;
  let high = now + 26 * 60 * 60 * 1000;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (parisCalendar.format(mid) === date) low = mid;
    else high = mid;
  }
  return high;
}

let nextReset = 0;
let timer: number;

function updateClock() {
  const now = Date.now();
  const date = parisCalendar.format(now);
  if (date !== parisToday.value) {
    parisToday.value = date;
    selectDay(0);
    nextReset = nextParisMidnight(now, date);
  }
  const seconds = Math.max(0, Math.ceil((nextReset - now) / 1000));
  countdown.value = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((unit) => String(unit).padStart(2, '0'))
    .join(':');
}

function refreshWhenVisible() {
  if (document.visibilityState === 'visible') updateClock();
}

onMounted(() => {
  updateClock();
  timer = window.setInterval(updateClock, 1000);
  document.addEventListener('visibilitychange', refreshWhenVisible);
});

onUnmounted(() => {
  window.clearInterval(timer);
  document.removeEventListener('visibilitychange', refreshWhenVisible);
});
</script>

<template>
  <section
    class="safari-banner"
    :style="selectedDay ? { '--safari-accent': selectedDay.color } : undefined"
    aria-labelledby="friend-safari-title"
  >
    <div class="safari-header">
      <div class="safari-title-wrap">
        <h2 id="friend-safari-title">{{ t('朋友狩猎', 'Friend Safari', 'フレンドサファリ') }}<FeatureVersion feature="home/safari" :label="t('朋友狩猎', 'Friend Safari', 'フレンドサファリ')"/></h2>
        <span v-if="selectedDay" class="safari-count-meta">{{ t('卡洛斯', 'Kalos', 'カロス') }}</span>
      </div>
      <div v-if="countdown" class="safari-calendar-actions">
        <div class="safari-reset" role="timer">
          {{ t('距属性轮换', 'Rotates in', 'タイプ変更まで') }}
          <strong>{{ countdown }}</strong>
        </div>
        <button
          type="button"
          class="safari-expand-btn"
          aria-controls="safari-calendar"
          :aria-expanded="calendarExpanded"
          @click="calendarExpanded = !calendarExpanded"
        >
          {{ calendarExpanded ? t('收起日历', 'Hide calendar', 'カレンダーを閉じる') : t('展开 18 天日历', '18-day calendar', '18日分のカレンダー') }}
          <span class="safari-chevron" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div v-if="selectedDay" class="safari-status">
      <span class="safari-date-label">
        <template v-if="selectedDay.offset === 0">
          {{ t('今天（巴黎）', 'Today (Paris)', '今日（パリ時間）') }}
        </template>
        <template v-else>
          {{ selectedDay.shortDate }} · {{ selectedDay.weekday }}
        </template>
      </span>
      <span class="safari-type-pill" :style="{ '--pill-color': selectedDay.color }">
        {{ tf('{type}属性', '{type} Type', { type: typeName(selectedDay.type) }, '{type}タイプ') }}
      </span>
      <span class="safari-count-meta">
        {{ tf('{n} 种宝可梦', '{n} species', { n: selectedDay.count }, 'ポケモン{n}種') }}
      </span>
      <button
        v-if="selectedDay.offset !== 0"
        type="button"
        class="safari-back-today"
        @click="selectDay(0)"
      >
        {{ t('回到今日', 'Back to today', '今日に戻る') }}
      </button>
    </div>

    <div v-if="visibleDays.length" class="safari-calendar-wrap">
      <div id="safari-calendar" class="safari-calendar-grid" :class="{ 'is-expanded': calendarExpanded }">
        <button
          v-for="day in visibleDays"
          :key="day.date"
          type="button"
          class="safari-day-btn"
          :class="{ 'is-active': day.offset === selectedOffset, 'is-today': day.offset === 0 }"
          :style="{ '--day-color': day.color }"
          :aria-pressed="day.offset === selectedOffset"
          :title="tf('{n} 种宝可梦', '{n} species', { n: day.count }, 'ポケモン{n}種')"
          @click="selectDay(day.offset)"
        >
          <span class="safari-day-top">
            <time :datetime="day.date">{{ day.offset === 0 ? t('今日', 'Today', '今日') : day.shortDate }}</time>
            <small>{{ day.weekday }}</small>
          </span>
          <span class="safari-landscape" :style="{ backgroundImage: day.scene }">
            <img v-if="day.previewId" :src="pokemonSpriteUrl(day.previewId)" :alt="pokeName(day.previewId)"
              width="68" height="68" loading="lazy" decoding="async" />
          </span>
          <span class="safari-day-type">
            <i class="safari-type-dot" aria-hidden="true" />
            {{ typeName(day.type) }}
            <small>{{ tf('{n} 种', '{n}', { n: day.count }, '{n}種') }}</small>
          </span>
        </button>
      </div>

      <div class="safari-calendar-bar">
        <div v-if="poolExpanded" class="safari-filters" role="group" :aria-label="t('按出没条件筛选', 'Filter by spawn condition', '出現条件で絞り込む')">
          <button
            type="button"
            class="safari-filter-btn"
            :class="{ 'is-active': condFilter === 'all' }"
            :aria-pressed="condFilter === 'all'"
            @click="condFilter = 'all'"
          >
            {{ tf('全部 ({n})', 'All ({n})', { n: filterCounts.all }, 'すべて（{n}）') }}
          </button>
          <button
            v-if="filterCounts.always"
            type="button"
            class="safari-filter-btn"
            :class="{ 'is-active': condFilter === 'always' }"
            :aria-pressed="condFilter === 'always'"
            @click="condFilter = 'always'"
          >
            {{ tf('全天常驻 ({n})', 'Always ({n})', { n: filterCounts.always }, 'いつでも（{n}）') }}
          </button>
          <button
            v-if="filterCounts.time"
            type="button"
            class="safari-filter-btn"
            :class="{ 'is-active': condFilter === 'time' }"
            :aria-pressed="condFilter === 'time'"
            @click="condFilter = 'time'"
          >
            {{ tf('昼夜限定 ({n})', 'Day / Night ({n})', { n: filterCounts.time }, '昼・夜限定（{n}）') }}
          </button>
          <button
            v-if="filterCounts.weather"
            type="button"
            class="safari-filter-btn"
            :class="{ 'is-active': condFilter === 'weather' }"
            :aria-pressed="condFilter === 'weather'"
            @click="condFilter = 'weather'"
          >
            {{ tf('天气限定 ({n})', 'Weather ({n})', { n: filterCounts.weather }, '天気限定（{n}）') }}
          </button>
        </div>

        <button
          type="button"
          class="safari-expand-btn"
          aria-controls="safari-pool"
          :aria-expanded="poolExpanded"
          @click="poolExpanded = !poolExpanded"
        >
          {{ poolExpanded ? t('收起宝可梦列表', 'Hide Pokémon list', 'ポケモン一覧を閉じる') : t('查看宝可梦与出没条件', 'View Pokémon and conditions', 'ポケモンと出現条件を見る') }}
          <span class="safari-chevron" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div id="safari-pool" v-show="poolExpanded" class="safari-pool-grid">
      <button
        v-for="entry in filteredEntries"
        :key="entry.id"
        type="button"
        class="safari-mon"
        :title="tf('查看 {name} 临时图鉴', 'Inspect {name} in Quick Pokédex', { name: pokeName(entry.id) }, '{name}をクイック図鑑で見る')"
        @click="openQuickDex(entry.id)"
      >
        <img
          :src="pokemonSpriteUrl(entry.id)"
          :alt="pokeName(entry.id)"
          width="40"
          height="40"
          loading="lazy"
          decoding="async"
        />
        <span class="safari-mon-info">
          <span class="safari-mon-name">{{ pokeName(entry.id) }} <small>#{{ entry.id }}</small></span>
          <span class="safari-mon-conds">
            <span v-if="!entry.conds?.length" class="safari-cond is-always">
              {{ t('全天', 'Anytime', 'いつでも') }}
            </span>
            <span
              v-for="cond in entry.conds"
              :key="cond"
              class="safari-cond"
              :data-cond="cond"
            >
              {{ condLabels[cond].icon }} {{ t(condLabels[cond].zh, condLabels[cond].en, condLabels[cond].ja) }}
            </span>
          </span>
        </span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.safari-banner {
  --safari-tint: 9%;
  --safari-accent: #7B8C9E;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 16px;
}
.safari-header { display: contents; }
.safari-title-wrap { grid-area: 1 / 1; }
.safari-calendar-actions { grid-area: 1 / 2 / 3; }
.safari-status { grid-area: 2 / 1; }
.safari-calendar-wrap, .safari-pool-grid { grid-column: 1 / -1; }

.safari-title-wrap,
.safari-status,
.safari-calendar-bar,
.safari-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}

.safari-title-wrap { gap: 10px; }

.safari-calendar-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.safari-reset {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
}

.safari-reset strong {
  color: var(--vp-c-text-1);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}

.safari-status {
  gap: 6px 10px;
  margin: 0;
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
}

.safari-type-pill {
  border-left: 4px solid var(--pill-color);
  padding-left: 7px;
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 800;
  line-height: 1.55;
}

.safari-count-meta {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-weight: 600;
}

.safari-back-today {
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 40%, var(--pc-border));
  border-radius: 999px;
  padding: 1px 10px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-brand-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), background-color 0.16s var(--pc-ease);
}

.safari-back-today:hover {
  border-color: var(--vp-c-brand-1);
}

.safari-calendar-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

.safari-day-btn {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--pc-border);
  border-radius: 8px;
  background: var(--pc-surface);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease), transform 0.16s var(--pc-ease);
}

.safari-day-btn:hover {
  border-color: var(--day-color);
  box-shadow: var(--pc-shadow-xs);
}

.safari-day-btn.is-active {
  --selected-ink: color-mix(in srgb, var(--day-color) 62%, var(--vp-c-text-1));
  border-color: var(--selected-ink);
  background: color-mix(in srgb, var(--day-color) 14%, var(--pc-surface));
  box-shadow: 0 0 0 1px var(--selected-ink);
}

.safari-landscape {
  width: 100%;
  height: 64px;
  display: grid;
  place-items: center;
  position: relative;
  background-size: 100% 100%;
  image-rendering: pixelated;
}
.safari-landscape::before {
  content: '';
  position: absolute;
  bottom: 5px;
  width: 44px;
  height: 6px;
  background: #182b4140;
  border-radius: 50%;
}
.safari-landscape img {
  display: block;
  position: absolute;
  bottom: -2px;
  width: 68px;
  height: 68px;
  object-fit: contain;
  image-rendering: pixelated;
  filter: drop-shadow(0 1px 0 #ffffffa8);
}
.safari-day-top, .safari-day-type { padding: 7px 10px; }
.safari-day-type small { margin-left: auto; font-weight: 500; color: var(--pc-muted); }
.safari-day-btn small { font-size: 13px; }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .safari-landscape img { transition: transform .18s var(--pc-ease); }
  .safari-day-btn:hover img { transform: translateY(-3px); }
}

.safari-day-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.safari-day-top time {
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.safari-day-btn.is-today .safari-day-top time {
  color: var(--vp-c-brand-1);
}

.safari-day-type {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--pc-fs-sm);
  font-weight: 800;
  color: var(--vp-c-text-1);
  line-height: 1.25;
}

.safari-type-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--day-color);
  flex-shrink: 0;
}

.safari-calendar-bar {
  justify-content: space-between;
  gap: 8px 14px;
  margin-top: 8px;
}
.safari-calendar-bar .safari-expand-btn { margin-left: auto; }
.safari-calendar-actions .safari-expand-btn { color: var(--pc-muted); font-weight: 500; }
.safari-expand-btn:hover { text-decoration: underline; }

.safari-filters {
  gap: 6px;
}

.safari-filter-btn {
  padding: 3px 10px;
  border: 1px solid var(--pc-border);
  border-radius: 999px;
  background: var(--vp-c-bg-soft);
  color: var(--pc-muted);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), color 0.16s var(--pc-ease), background-color 0.16s var(--pc-ease);
}

.safari-filter-btn:hover {
  color: var(--vp-c-text-1);
  border-color: color-mix(in srgb, var(--safari-accent) 60%, var(--pc-border));
}

.safari-filter-btn.is-active {
  border-color: var(--safari-accent);
  background: color-mix(in srgb, var(--safari-accent) calc(var(--safari-tint) + 8%), var(--pc-surface));
  color: var(--vp-c-text-1);
}

.safari-expand-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 2px;
  color: var(--vp-c-brand-1);
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  cursor: pointer;
}

.safari-chevron {
  width: 7px;
  height: 7px;
  margin-bottom: 3px;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(45deg);
}

.safari-expand-btn[aria-expanded="true"] .safari-chevron {
  margin-bottom: 0;
  transform: rotate(225deg);
}

.safari-pool-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 8px;
  margin-top: 0;
}

.safari-mon {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg-soft);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease), transform 0.16s var(--pc-ease);
}

.safari-mon:hover {
  border-color: var(--safari-accent);
  box-shadow: var(--pc-shadow-xs);
  transform: translateY(-1px);
}

.safari-mon img {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  object-fit: contain;
  image-rendering: pixelated;
}

.safari-mon-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.safari-mon-name {
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  color: var(--vp-c-text-1);
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.safari-mon-name small {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--pc-muted);
}

.safari-mon-conds {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.safari-cond {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--pc-muted);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
}

.safari-cond.is-always {
  border-color: color-mix(in srgb, #329D81 35%, var(--pc-border));
  color: var(--vp-c-text-2);
}

.safari-cond[data-cond="day"] {
  border-color: color-mix(in srgb, #D49E37 40%, var(--pc-border));
}

.safari-cond[data-cond="night"] {
  border-color: color-mix(in srgb, #6F7FD8 45%, var(--pc-border));
}

.safari-cond[data-cond="rain"],
.safari-cond[data-cond="storm"] {
  border-color: color-mix(in srgb, #4A92CA 45%, var(--pc-border));
}

.safari-cond[data-cond="sun"] {
  border-color: color-mix(in srgb, #EE8130 45%, var(--pc-border));
}

.safari-day-btn:focus-visible,
.safari-filter-btn:focus-visible,
.safari-expand-btn:focus-visible,
.safari-back-today:focus-visible,
.safari-mon:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

@media (max-width: 1000px) {
  .safari-calendar-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .safari-banner { gap: 6px; }
  .safari-calendar-grid { gap: 6px; }
  .safari-landscape { height: 54px; }
  .safari-landscape img { width: 58px; height: 58px; }
  .safari-day-top, .safari-day-type { padding: 6px; }
  .safari-day-type { gap: 3px; flex-wrap: wrap; font-size: 13px; }
  .safari-day-top { flex-wrap: wrap; gap: 3px; }
  .safari-day-top small { font-size: 13px; }
  .safari-reset, .safari-expand-btn { font-size: 13px; }
  .safari-reset { flex-wrap: wrap; justify-content: flex-end; gap: 2px 5px; }
  .safari-calendar-actions { max-width: 164px; text-align: right; }
  .safari-expand-btn { min-height: 36px; }
  .safari-title-wrap .safari-count-meta { display: none; }
  .safari-pool-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 560px) {
  .safari-title-wrap { grid-column: 1 / -1; }
  .safari-calendar-actions { grid-area: 2 / 2; }
  .safari-status { gap: 3px 6px; }
}
@media (max-width: 374px) {
  .safari-calendar-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .safari-banner { grid-template-columns: minmax(0, 1fr); }
  .safari-calendar-actions { grid-area: auto; max-width: none; flex-flow: row wrap; justify-content: space-between; gap: 0 6px; }
  .safari-status { grid-area: auto; }
}
</style>
