<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import meta from '../../data/meta.json';
import pokemonIndex from '../../data/pokemon-index.json';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';

const regions = [
  { key: 'kanto', color: '#4A92CA' },
  { key: 'johto', color: '#D49E37' },
  { key: 'hoenn', color: '#329D81' },
  { key: 'sinnoh', color: '#8B74CD' },
  { key: 'unova', color: '#CD6579' },
  { key: 'kalos', color: '#3B6FE0' }
] as const;
type Region = typeof regions[number]['key'];
type RaidDay = Partial<Record<Region, number>>;
type RaidArchive = { schemaVersion: 1; latestDate: string | null; days: Record<string, RaidDay> };

const { t, tf, regionName, pokeName, typeName } = useLocale();
const pokedex = pokemonIndex as Record<string, { types: string[] }>;
const typeMeta = meta.types as Record<string, { color: string }>;
const archive = shallowRef<RaidArchive | null>(null);
const loadFailed = ref(false);
const parisToday = ref('');
const countdown = ref('');
const historyOpen = ref(false);
const showAll = ref(false);
const recentLimit = 14;

const today = computed(() => archive.value?.days[parisToday.value]);
const latestDate = computed(() => archive.value?.latestDate);
const mainDay = computed(() => today.value || (latestDate.value ? archive.value?.days[latestDate.value] : undefined));
const historyDates = computed(() => Object.keys(archive.value?.days || {}).sort().reverse());
const visibleDates = computed(() => showAll.value ? historyDates.value : historyDates.value.slice(0, recentLimit));

const weekdays = [
  ['周日', 'Sun'], ['周一', 'Mon'], ['周二', 'Tue'], ['周三', 'Wed'],
  ['周四', 'Thu'], ['周五', 'Fri'], ['周六', 'Sat']
] as const;
const rarities = {
  common: ['普通档', 'Common'],
  uncommon: ['不常见档', 'Uncommon'],
  rare: ['稀有档', 'Rare'],
  soughtAfter: ['热门稀有档', 'Rare · Sought-after']
} as const;
const weeklyTiers = ['soughtAfter', 'common', 'common', 'uncommon', 'common', 'uncommon', 'rare'] as const;
const weekIndex = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const weekday = (date: string) => t(...weekdays[weekIndex(date)]);
const rarity = (date: string) => weeklyTiers[weekIndex(date)];
const rarityLabel = (date: string) => t(...rarities[rarity(date)]);

const activeRegions = (day?: RaidDay) =>
  day ? regions.filter(({ key }) => day[key] != null) : [];

const spriteRoot = `${import.meta.env.BASE_URL}sprites/pokemon/`;
const shinySprite = (id: number) => `${spriteRoot}shiny/${id}.png`;

function useRegularSprite(event: Event, id: number) {
  const img = event.currentTarget as HTMLImageElement;
  if (img.getAttribute('src') === shinySprite(id)) img.src = `${spriteRoot}${id}.png`;
}

function dexLabel(region: Region, id: number) {
  return tf('打开{region}首领 {name} 的临时图鉴', 'Open Quick Pokédex for {region} boss {name}', {
    region: regionName(region),
    name: pokeName(id)
  });
}

const parisCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});
let nextReset = 0;
let timer: number;
let request: AbortController | undefined;

function nextParisMidnight(now: number, date: string) {
  let low = now;
  let high = now + 26 * 60 * 60 * 1000; // The longest Paris calendar day is 25 hours.
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (parisCalendar.format(mid) === date) low = mid;
    else high = mid;
  }
  return high;
}

async function loadRaidArchive() {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/daily-raids.json`, {
      cache: 'no-cache',
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data: RaidArchive = await response.json();
    if (data.schemaVersion !== 1 || !data.days) throw new Error('Invalid raid archive');
    if (controller.signal.aborted) return;
    archive.value = data;
    loadFailed.value = false;
  } catch {
    if (!controller.signal.aborted) loadFailed.value = true;
  }
}

function updateClock() {
  const now = Date.now();
  const date = parisCalendar.format(now);
  if (date !== parisToday.value) {
    parisToday.value = date;
    nextReset = nextParisMidnight(now, date);
    void loadRaidArchive();
  }
  const seconds = Math.ceil((nextReset - now) / 1000);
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
  request?.abort();
});
</script>

<template>
  <section class="daily-raids" aria-labelledby="daily-raids-title">
    <div class="raid-header">
      <h2 id="daily-raids-title">{{ t('每日异色团体战', 'Daily Shiny Raids') }}</h2>
      <div v-if="countdown" class="raid-reset" role="timer">
        {{ t('距巴黎零点', 'Paris midnight in') }}
        <strong>{{ countdown }}</strong>
      </div>
    </div>

    <div v-if="parisToday" class="raid-status">
      <span>{{ tf('今日（{date} · {weekday}）', 'Today ({date} · {weekday})', { date: parisToday, weekday: weekday(parisToday) }) }}</span>
      <span class="raid-tier" :data-tier="rarity(parisToday)">{{ rarityLabel(parisToday) }}</span>
      <span v-if="archive" class="raid-sync" :class="{ 'is-synced': today }">
        {{ today ? t('已同步', 'Synced') : t('待同步', 'Awaiting sync') }}
      </span>
    </div>
    <p v-if="loadFailed" class="raid-notice" role="status">
      {{ t('团体战记录加载失败。请刷新页面重试。', 'Could not load raid records. Refresh the page to try again.') }}
    </p>
    <p v-else-if="!archive" class="raid-notice" role="status">
      {{ t('正在加载团体战记录…', 'Loading raid records…') }}
    </p>

    <template v-if="mainDay">
      <h3 v-if="!today && latestDate" class="raid-latest">
        {{ tf('最近一期记录 · {date}', 'Latest record · {date}', { date: latestDate }) }}
      </h3>
      <div class="raid-grid raid-bosses">
        <button
          v-for="{ key, color } in activeRegions(mainDay)"
          :key="key"
          type="button"
          class="raid-boss"
          :style="{ '--raid-region': color }"
          :aria-label="dexLabel(key, mainDay[key]!)"
          @click="openQuickDex(mainDay[key]!)"
        >
          <span class="raid-region">{{ regionName(key) }}</span>
          <span class="raid-sprite">
            <img
              :key="mainDay[key]"
              :src="shinySprite(mainDay[key]!)"
              alt=""
              width="56"
              height="56"
              decoding="async"
              @error="useRegularSprite($event, mainDay[key]!)"
            />
            <span class="raid-sparkle" aria-hidden="true">✨</span>
          </span>
          <span class="raid-name">{{ pokeName(mainDay[key]!) }} <small>#{{ mainDay[key] }}</small></span>
          <span class="raid-types">
            <span
              v-for="type in pokedex[mainDay[key]!]?.types"
              :key="type"
              class="raid-type"
              :style="{ '--raid-type': typeMeta[type]?.color || '#7B8C9E' }"
            >{{ typeName(type) }}</span>
          </span>
        </button>
      </div>
    </template>
    <p v-else-if="archive" class="raid-notice">
      {{ t('暂无团体战记录。同步后会在这里显示六区首领。', 'No raid records yet. The six regional bosses will appear here after sync.') }}
    </p>

    <div v-if="archive && historyDates.length" class="raid-history">
      <button
        type="button"
        class="raid-history-toggle"
        :aria-expanded="historyOpen"
        aria-controls="daily-raids-history"
        @click="historyOpen = !historyOpen"
      >
        {{ tf('近期历史（共 {count} 天）', 'Recent history ({count} days)', { count: historyDates.length }) }}
        <span class="raid-chevron" aria-hidden="true"></span>
      </button>
      <div v-if="historyOpen" id="daily-raids-history">
        <button
          v-if="historyDates.length > recentLimit"
          type="button"
          class="raid-history-more"
          @click="showAll = !showAll"
        >
          {{ showAll
            ? tf('仅显示最近 {count} 天', 'Show latest {count} days', { count: recentLimit })
            : tf('展开全部 {count} 天', 'Show all {count} days', { count: historyDates.length }) }}
        </button>
        <ul class="raid-history-list">
          <li v-for="date in visibleDates" :key="date" class="raid-history-row">
            <div class="raid-history-date">
              <time :datetime="date">{{ date }}</time>
              <span>{{ weekday(date) }}</span>
              <span class="raid-tier" :data-tier="rarity(date)">{{ rarityLabel(date) }}</span>
            </div>
            <div class="raid-grid">
              <button
                v-for="{ key, color } in activeRegions(archive.days[date])"
                :key="key"
                type="button"
                class="raid-history-boss"
                :style="{ '--raid-region': color }"
                :aria-label="dexLabel(key, archive.days[date][key]!)"
                @click="openQuickDex(archive.days[date][key]!)"
              >
                <img
                  :key="archive.days[date][key]"
                  :src="shinySprite(archive.days[date][key]!)"
                  alt=""
                  width="32"
                  height="32"
                  loading="lazy"
                  decoding="async"
                  @error="useRegularSprite($event, archive.days[date][key]!)"
                />
                <span>{{ pokeName(archive.days[date][key]!) }}</span>
              </button>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.daily-raids {
  --raid-tint: 8%;
  margin: 0 0 26px;
  padding: 20px 24px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-lg);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-sm);
}

:global(.dark) .daily-raids {
  --raid-tint: 14%;
}

.raid-header,
.raid-status,
.raid-history-date {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
}

.raid-header {
  justify-content: space-between;
  gap: 8px 16px;
}

.raid-header h2 {
  border: 0;
  margin: 0;
  padding: 0;
  font-size: 21px;
  font-weight: 800;
  line-height: 1.3;
}

.raid-reset {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
}

.raid-reset strong {
  color: var(--vp-c-text-1);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}

.raid-status,
.raid-notice {
  margin: 10px 0 12px;
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
}

.raid-tier,
.raid-sync,
.raid-type {
  border: 1px solid color-mix(in srgb, var(--raid-badge) 35%, var(--pc-border));
  border-radius: 999px;
  padding: 0 7px;
  background: color-mix(in srgb, var(--raid-badge) var(--raid-tint), var(--pc-surface));
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  line-height: 1.55;
}

.raid-tier { --raid-badge: #7B8C9E; }
.raid-tier[data-tier="uncommon"] { --raid-badge: #36A992; }
.raid-tier[data-tier="rare"] { --raid-badge: #8C74DA; }
.raid-tier[data-tier="soughtAfter"],
.raid-sync { --raid-badge: #D49E37; }
.raid-sync.is-synced { --raid-badge: #329D81; }
.raid-type { --raid-badge: var(--raid-type); }

.raid-latest {
  margin: 0 0 8px;
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  font-weight: 700;
}

.raid-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
  min-width: 0;
}

.raid-boss,
.raid-history-boss {
  min-width: 0;
  border: 1px solid color-mix(in srgb, var(--raid-region) 25%, var(--pc-border));
  border-radius: var(--pc-r-md);
  background: color-mix(in srgb, var(--raid-region) var(--raid-tint), var(--pc-surface));
  box-shadow: var(--pc-shadow-xs);
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
  overflow-wrap: anywhere;
}

.raid-boss {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 10px 6px;
  text-align: center;
  line-height: 1.3;
}

.raid-boss:hover,
.raid-history-boss:hover {
  border-color: var(--raid-region);
  box-shadow: var(--pc-shadow-sm);
}

.raid-boss:focus-visible,
.raid-history-boss:focus-visible,
.raid-history-toggle:focus-visible,
.raid-history-more:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.raid-region,
.raid-types {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.raid-region,
.raid-name small {
  color: var(--pc-muted);
  font-size: var(--pc-fs-xs);
}

.raid-region::before {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--raid-region);
  content: '';
}

.raid-sprite {
  position: relative;
  display: block;
}

.raid-sprite img,
.raid-history-boss img {
  object-fit: contain;
  image-rendering: pixelated;
}

.raid-sparkle {
  position: absolute;
  top: 0;
  right: -8px;
  font-size: 12px;
}

.raid-name {
  font-size: var(--pc-fs-sm);
  font-weight: 800;
}

.raid-name small {
  font-weight: 600;
  white-space: nowrap;
}

.raid-types {
  flex-wrap: wrap;
}

.raid-history {
  margin-top: 12px;
  border-top: 1px solid var(--pc-border);
  padding-top: 8px;
}

.raid-history-toggle,
.raid-history-more {
  padding: 4px 0;
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  cursor: pointer;
}

.raid-history-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  text-align: start;
}

.raid-chevron {
  width: 7px;
  height: 7px;
  margin: 0 3px 3px 0;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(45deg);
}

.raid-history-toggle[aria-expanded="true"] .raid-chevron {
  margin-bottom: 0;
  transform: rotate(225deg);
}

.raid-history-more {
  color: var(--vp-c-brand-1);
}

.raid-history-list {
  display: grid;
  gap: 6px;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}

.raid-history-row {
  display: grid;
  grid-template-columns: 172px minmax(0, 1fr);
  align-items: center;
  gap: 6px 12px;
  border-top: 1px solid var(--pc-border);
  padding-top: 6px;
}

.raid-history-date {
  gap: 4px 6px;
  color: var(--pc-muted);
  font-size: var(--pc-fs-xs);
}

.raid-history-date time {
  color: var(--vp-c-text-1);
  font-weight: 700;
  white-space: nowrap;
}

.raid-history-boss {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px;
  text-align: start;
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  line-height: 1.3;
}

.raid-history-boss img {
  flex: none;
}

@media (max-width: 1000px) {
  .raid-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .raid-history-row { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 640px) {
  .daily-raids { padding: 14px 12px; }
  .raid-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
