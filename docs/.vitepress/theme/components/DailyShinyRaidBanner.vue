<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import meta from '../../data/meta.json';
import pokemonIndex from '../../data/pokemon-index.json';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';

const regions = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos'] as const;
type Region = typeof regions[number];
type RaidDay = Partial<Record<Region, number>>;
type RaidArchive = { schemaVersion: 1; latestDate: string | null; days: Record<string, RaidDay> };

const { t, tf, regionName, pokeName, typeName } = useLocale();
const pokedex = pokemonIndex as Record<string, { types: string[] }>;
const typeMeta = meta.types as Record<string, { color: string }>;
const archive = shallowRef<RaidArchive | null>(null);
const loadFailed = ref(false);
const parisToday = ref('');
const historyOpen = ref(false);
const showAll = ref(false);
const recentLimit = 14;
const recordDate = computed(() => archive.value?.days[parisToday.value] ? parisToday.value : archive.value?.latestDate);
const mainDay = computed(() => recordDate.value && archive.value?.days[recordDate.value]);
const historyDates = computed(() => Object.keys(archive.value?.days || {}).sort().reverse());
const visibleDates = computed(() => showAll.value ? historyDates.value : historyDates.value.slice(0, recentLimit));
const rarities = {
  common: ['普通档', 'Common'], uncommon: ['不常见档', 'Uncommon'],
  rare: ['稀有档', 'Rare'], soughtAfter: ['热门稀有档', 'Sought-after']
} as const;
const weeklyTiers = ['soughtAfter', 'common', 'common', 'uncommon', 'common', 'uncommon', 'rare'] as const;
const rarity = (date: string) => weeklyTiers[new Date(`${date}T00:00:00Z`).getUTCDay()];
const rarityLabel = (date: string) => t(...rarities[rarity(date)]);
const dateFormat = computed(() => new Intl.DateTimeFormat(t('zh-CN', 'en-US'), {
  month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC'
}));
const dateLabel = (date: string) => dateFormat.value.format(new Date(date + 'T00:00:00Z'));
const activeRegions = (day: RaidDay) => regions.flatMap(key => {
  const id = day[key];
  return id == null ? [] : [{ key, id }];
});
const spriteRoot = `${import.meta.env.BASE_URL}sprites/pokemon/`;
const meadow = `url(${import.meta.env.BASE_URL}raid-meadow.png)`;
const shinySprite = (id: number) => `${spriteRoot}shiny/${id}.png`;
function useRegularSprite(event: Event, id: number) {
  const img = event.currentTarget as HTMLImageElement;
  if (img.getAttribute('src') === shinySprite(id)) img.src = `${spriteRoot}${id}.png`;
}
function dexLabel(region: Region, id: number) {
  return tf('打开{region}首领 {name} 的临时图鉴', 'Open Quick Pokédex for {region} boss {name}', {
    region: regionName(region), name: pokeName(id)
  });
}

const parisCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit'
});
let timer: number;
let request: AbortController | undefined;
async function loadRaidArchive() {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/daily-raids.json`, {
      cache: 'no-cache', signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data: RaidArchive = await response.json();
    if (controller.signal.aborted) return;
    if (data.schemaVersion !== 1 || !data.days) throw new Error('Invalid raid archive');
    archive.value = data;
    loadFailed.value = false;
  } catch {
    if (!controller.signal.aborted) loadFailed.value = true;
  }
}
function checkDate() {
  const date = parisCalendar.format(Date.now());
  if (date !== parisToday.value) {
    parisToday.value = date;
    void loadRaidArchive();
  }
}
function refreshWhenVisible() {
  if (document.visibilityState === 'visible') checkDate();
}
onMounted(() => {
  checkDate();
  timer = window.setInterval(checkDate, 1000);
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
      <h1 id="daily-raids-title">{{ t('每日异色团体战', 'Daily Shiny Raids') }}</h1>
      <slot />
    </div>
    <div v-if="parisToday" class="raid-status">
      <time :datetime="parisToday">{{ dateLabel(parisToday) }} · {{ t('巴黎时间', 'Paris time') }}</time>
      <strong :data-tier="rarity(parisToday)">{{ rarityLabel(parisToday) }}</strong>
      <button v-if="historyDates.length" type="button" class="raid-history-toggle" :aria-expanded="historyOpen"
        aria-controls="daily-raids-history" @click="historyOpen = !historyOpen">
        {{ t('历史记录', 'History') }}<span class="vpi-chevron-down" aria-hidden="true" />
      </button>
    </div>
    <p v-if="loadFailed" role="status">{{ t('团体战记录加载失败。请刷新页面重试。', 'Could not load raid records. Refresh the page to try again.') }}</p>
    <p v-else-if="!archive" class="loading" role="status">{{ t('正在加载首领…', 'Loading bosses…') }}</p>
    <template v-if="mainDay">
      <p v-if="recordDate !== parisToday && recordDate" role="status">
        {{ tf('今日记录尚未同步，以下为 {date} 的首领。', 'Today’s raids are pending. Showing bosses for {date}.', { date: recordDate }) }}
      </p>
      <div class="raid-bosses" :style="{ '--meadow': meadow }">
        <button v-for="{ key, id } in activeRegions(mainDay)" :key="key" type="button" class="raid-boss"
          :aria-label="dexLabel(key, id)" :title="dexLabel(key, id)" @click="openQuickDex(id)">
          <span class="raid-sprite">
            <img :key="id" :src="shinySprite(id)" alt="" width="112" height="112" decoding="async" @error="useRegularSprite($event, id)" />
          </span>
          <span class="raid-name">{{ pokeName(id) }}</span>
          <span class="raid-caption">
            <span>{{ regionName(key) }}</span>
            <span class="raid-types">
              <span v-for="type in pokedex[id]?.types" :key="type" class="raid-type"
                :style="{ '--type-color': typeMeta[type]?.color || '#7B8C9E' }">{{ typeName(type) }}</span>
            </span>
          </span>
        </button>
      </div>
    </template>
    <p v-else-if="archive">{{ t('暂无记录。同步后会显示六区首领。', 'Regional bosses will appear after the next sync.') }}</p>
    <div v-if="archive && historyOpen" id="daily-raids-history">
      <div v-for="date in visibleDates" :key="date" class="history-row">
        <div class="history-date">
          <time :datetime="date">{{ date }}</time><span :data-tier="rarity(date)">{{ rarityLabel(date) }}</span>
        </div>
        <div class="history-team">
          <button v-for="{ key, id } in activeRegions(archive.days[date])" :key="key" type="button"
            :aria-label="dexLabel(key, id)" :title="dexLabel(key, id)" @click="openQuickDex(id)">
            <img :key="id" :src="shinySprite(id)" alt="" width="36" height="36" loading="lazy" decoding="async" @error="useRegularSprite($event, id)" />
            {{ pokeName(id) }}
          </button>
        </div>
      </div>
      <button v-if="historyDates.length > recentLimit" type="button" class="history-more" @click="showAll = !showAll">
        {{ showAll ? tf('只看最近 {count} 天', 'Show latest {count} days', { count: recentLimit }) : tf('展开全部 {count} 天', 'Show all {count} days', { count: historyDates.length }) }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.daily-raids { --scene-height: 158px; }
.raid-header, .raid-status, .raid-caption, .raid-types, .raid-type, .raid-history-toggle, .history-date, .history-team button {
  display: flex;
  align-items: center;
}
.raid-header { justify-content: space-between; flex-wrap: wrap; gap: 2px 12px; }
h1 { margin: 0; font-size: 30px; font-weight: 800; line-height: 1.3; letter-spacing: 0; }
.raid-status { gap: 0 12px; flex-wrap: wrap; min-height: 34px; margin: 4px 0 12px; color: var(--pc-muted); }
.raid-status strong { font-size: 13px; }
[data-tier="soughtAfter"] { color: var(--pc-warn); }
[data-tier="rare"] { color: var(--pc-purple); }
[data-tier="uncommon"] { color: var(--pc-ok); }
.raid-history-toggle { gap: 4px; min-height: 34px; margin-left: auto; font-weight: 600; }
.raid-history-toggle[aria-expanded="true"] span { transform: rotate(180deg); }
p { color: var(--pc-warn); margin-bottom: 10px; }
.loading { min-height: var(--scene-height); background: var(--vp-c-bg-soft); text-align: center; line-height: var(--scene-height); color: var(--pc-muted); }
.raid-bosses, .history-team { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); }
.raid-bosses { position: relative; isolation: isolate; }
.raid-bosses::before, .raid-bosses::after {
  position: absolute;
  inset: 0 0 auto;
  z-index: -1;
  height: var(--scene-height);
  background: #a7dfff var(--meadow) center / 100% 100% no-repeat;
  image-rendering: pixelated;
  border-radius: var(--pc-r-md);
  filter: var(--scene-filter, none);
}
.raid-bosses::before { content: ''; }
:global(.dark .daily-raids) { --scene-filter: brightness(.78) saturate(.85); }
.raid-boss { display: flex; align-items: center; flex-direction: column; gap: 3px; min-width: 0; }
.raid-sprite { position: relative; width: 100%; height: var(--scene-height); display: grid; place-items: center; }
.raid-sprite::before {
  content: '';
  position: absolute;
  width: 44%;
  height: 9%;
  bottom: 13%;
  border-radius: 50%;
  background: #34653f48;
}
.raid-sprite img {
  position: relative;
  width: min(100%, 140px);
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
  transform: translateY(3%);
  filter: drop-shadow(0 2px 1px #223f3433);
}
.raid-name { margin-top: 8px; font-size: 16px; font-weight: 750; overflow-wrap: anywhere; }
.raid-caption { gap: 2px 10px; flex-wrap: wrap; justify-content: center; font-size: 13px; color: var(--pc-muted); }
.raid-types { flex-wrap: wrap; gap: 0 6px; justify-content: center; }
.raid-type { gap: 4px; }
.raid-type::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--type-color); }
#daily-raids-history { margin-top: 14px; }
.history-row { display: grid; grid-template-columns: 130px 1fr; align-items: center; border-top: 1px solid var(--pc-border); padding: 8px 0; font-size: 13px; }
.history-date { gap: 0 10px; flex-wrap: wrap; color: var(--pc-muted); }
.history-date time { font-weight: 650; color: var(--vp-c-text-1); }
.history-team button { justify-content: center; gap: 3px; overflow-wrap: anywhere; }
.history-team img { image-rendering: pixelated; flex: none; }
.history-more, button:hover, .raid-boss:focus-visible { color: var(--home-accent); }
.history-more { display: block; margin: 8px auto; padding: 6px 12px; }
@media (prefers-reduced-motion: no-preference) and (hover: hover) {
  .raid-sprite img { transition: transform .18s var(--pc-ease); }
  .raid-boss:hover .raid-sprite img { transform: translateY(-2%) scale(1.05); }
}
@media (max-width: 1000px) {
  .daily-raids { --scene-height: 130px; }
  .history-row { grid-template-columns: 1fr; gap: 4px; }
  .history-team button { flex-direction: column; }
  .raid-caption { flex-direction: column; }
}
@media (max-width: 720px) {
  .daily-raids { --scene-height: 98px; --row-height: 186px; }
  h1 { font-size: 23px; }
  .raid-status { font-size: 13px; gap: 0 8px; margin: 0 0 8px; }
  .raid-bosses { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: var(--row-height); row-gap: 10px; }
  .raid-bosses::before, .raid-bosses::after { background-size: auto 100%; background-position: left center; }
  .raid-bosses:has(:nth-child(4))::after { content: ''; top: calc(var(--row-height) + 10px); background-position: right center; }
  .raid-sprite { flex-shrink: 0; }
  .raid-sprite img { width: 96px; }
  .raid-name { margin-top: 4px; font-size: 14px; }
  .raid-boss { gap: 0; }
  .history-team { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
