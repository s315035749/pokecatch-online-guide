<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import meta from '../../data/meta.json';
import pokemonIndex from '../../data/pokemon-index.json';
import { useLocale } from '../utils/i18n';
import { pokemonSpriteUrl, shinySpriteUrl as shinySprite } from '../utils/sprite';
import { createRaidSync } from '../utils/dailyRaids.mjs';
import { raidWindow } from '../utils/legendaryRaidSchedule';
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
const resetAt = ref<Date>();
const historyOpen = ref(false);
const showAll = ref(false);
const recentLimit = 14;
const mainDay = computed(() => archive.value?.days[parisToday.value]);
const historyDates = computed(() => Object.keys(archive.value?.days || {}).sort().reverse());
const visibleDates = computed(() => showAll.value ? historyDates.value : historyDates.value.slice(0, recentLimit));
const rarities = {
  common: ['普通档', 'Common', 'よくいる'], uncommon: ['不常见档', 'Uncommon', 'ややめずらしい'],
  rare: ['稀有档', 'Rare', 'めずらしい'], soughtAfter: ['热门稀有档', 'Sought-after', '人気のレアポケモン']
} as const;
const weeklyTiers = ['soughtAfter', 'common', 'common', 'uncommon', 'common', 'uncommon', 'rare'] as const;
const rarity = (date: string) => weeklyTiers[new Date(`${date}T00:00:00Z`).getUTCDay()];
const rarityLabel = (date: string) => t(...rarities[rarity(date)]);
const dateFormat = computed(() => new Intl.DateTimeFormat(t('zh-CN', 'en-US', 'ja-JP'), {
  month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC'
}));
const dateLabel = (date: string) => dateFormat.value.format(new Date(date + 'T00:00:00Z'));
const activeRegions = (day: RaidDay) => regions.flatMap(key => {
  const id = day[key];
  return id == null ? [] : [{ key, id }];
});
const meadow = `url(${import.meta.env.BASE_URL}raid-meadow.png)`;
function useRegularSprite(event: Event, id: number) {
  const img = event.currentTarget as HTMLImageElement;
  if (img.getAttribute('src') === shinySprite(id)) img.src = pokemonSpriteUrl(id);
}
function dexLabel(region: Region, id: number) {
  return tf('打开{region}首领 {name} 的临时图鉴', 'Open Quick Pokédex for {region} boss {name}', {
    region: regionName(region), name: pokeName(id)
  }, '{region}のボス「{name}」をクイック図鑑で見る');
}

const sync = createRaidSync({
  archiveUrl: import.meta.env.BASE_URL + 'data/daily-raids.json',
  regions, pokedex,
  onDate(date: string) {
    parisToday.value = date;
    resetAt.value = new Date(raidWindow(Date.now()).expires);
  },
  onRecords(data: RaidArchive | null) {
    archive.value = data;
    loadFailed.value = !data;
  }
});
let timer: number;
function refreshWhenVisible() {
  if (document.visibilityState === 'visible') void sync.check();
}
onMounted(() => {
  refreshWhenVisible();
  timer = window.setInterval(refreshWhenVisible, 1000);
  document.addEventListener('visibilitychange', refreshWhenVisible);
});
onUnmounted(() => {
  window.clearInterval(timer);
  document.removeEventListener('visibilitychange', refreshWhenVisible);
  sync.cancel();
});
</script>

<template>
  <section class="daily-raids" aria-labelledby="daily-raids-title">
    <div class="raid-header">
      <h1 id="daily-raids-title">{{ t('每日异色团体战', 'Daily Shiny Raids', '今日の色違いレイド') }}<FeatureVersion feature="home/daily" :label="t('每日异色团体战', 'Daily Shiny Raids', '今日の色違いレイド')"/></h1>
      <slot />
    </div>
    <div v-if="parisToday" class="raid-status">
      <time :datetime="parisToday">{{ dateLabel(parisToday) }} · {{ t('巴黎时间', 'Paris time', 'パリ時間') }}</time>
      <strong :data-tier="rarity(parisToday)">{{ rarityLabel(parisToday) }}</strong>
      <time v-if="mainDay && resetAt" :datetime="resetAt.toISOString()" class="raid-reset">
        {{ tf('本地 {time} 换榜', 'Resets at {time} local', { time: resetAt.toTimeString().slice(0, 5) }, '端末時刻 {time} に更新') }}
      </time>
      <button v-if="historyDates.length" type="button" class="raid-history-toggle" :aria-expanded="historyOpen"
        aria-controls="daily-raids-history" @click="historyOpen = !historyOpen">
        {{ t('历史记录', 'History', '履歴') }}<span class="vpi-chevron-down" aria-hidden="true" />
      </button>
    </div>
    <p v-if="loadFailed" role="status">{{ t('暂时无法加载团体战记录，1 分钟后自动重试。', 'Could not load raid records. Retrying in 1 minute.', 'レイド履歴を読み込めません。1分後に自動で再試行します。') }}</p>
    <p v-else-if="!archive" class="loading" role="status">{{ t('正在加载首领…', 'Loading bosses…', 'ボスを読み込み中…') }}</p>
    <p v-else-if="!mainDay" role="status">
      {{ tf('今日名单待更新，每分钟自动重试。历史记录已收录至 {date}。', 'Today’s raids are pending. Retrying every minute. History runs through {date}.', { date: archive.latestDate }, '今日のボスは更新待ちです。1分ごとに再確認します。履歴は{date}まで確認できます。') }}
    </p>
    <template v-else>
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
        {{ showAll ? tf('只看最近 {count} 天', 'Show latest {count} days', { count: recentLimit }, '直近{count}日分だけ表示') : tf('展开全部 {count} 天', 'Show all {count} days', { count: historyDates.length }, '全{count}日分を表示') }}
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
.raid-reset { font-weight: 700; color: var(--vp-c-text-1); }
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
  .raid-status { font-size: 13px; gap: 0 8px; margin: 0 0 6px; }
  .raid-bosses { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: var(--row-height); gap: 10px 4px; }
  .raid-bosses::before, .raid-bosses::after { background-size: auto 100%; background-position: left center; }
  .raid-bosses:has(:nth-child(4))::after { content: ''; top: calc(var(--row-height) + 10px); background-position: right center; }
  .raid-sprite { flex-shrink: 0; }
  .raid-sprite img { width: 96px; }
  .raid-name { margin-top: 4px; font-size: 14px; }
  .raid-boss { gap: 0; }
  .history-team { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 490px) {
  .raid-status { display: grid; grid-template-columns: auto 1fr; }
  .raid-history-toggle { grid-column: 2; grid-row: 2; }
  .raid-types { column-gap: 4px; }
  .raid-type { gap: 3px; }
}
</style>
