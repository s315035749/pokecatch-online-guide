<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import megaGuide from '../../data/mega-guide.json';
import { chapterRaidSchedule } from '../utils/chapterRaidSchedule';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

const { t, tf } = useLocale();
const week = ref(false);
const now = ref<number | null>(null);
const schedule = computed(() => now.value === null ? null : chapterRaidSchedule(
  megaGuide.chapterRaids, megaGuide.mechanics.chapterWindowThreshold, now.value, week.value ? 7 : 1
));
const featured = computed(() => {
  const data = schedule.value;
  return data?.rows.find(row => row.cells[0] && row.cells[0].start >= data.currentHour);
});
const ridge = `url(${import.meta.env.BASE_URL}home/ridge.png)`;
const spotlight = computed(() => {
  if (now.value === null || !schedule.value) return null;
  const current = featured.value?.cells[0];
  if (current) return {
    ...current,
    time: featured.value!.time,
    label: current.start === schedule.value.currentHour ? t('进行中', 'In progress') : t('下一场', 'Up next')
  };
  const tomorrow = new Date(now.value);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const first = chapterRaidSchedule(megaGuide.chapterRaids, megaGuide.mechanics.chapterWindowThreshold, tomorrow.getTime(), 1).rows[0];
  if (!first?.cells[0]) return null;
  return { ...first.cells[0], time: first.time, label: t('明天首场', 'Tomorrow') };
});
const dateFormat = computed(() => new Intl.DateTimeFormat(t('zh-CN', 'en-US'), {
  month: 'numeric', day: 'numeric', weekday: 'short'
}));

function chapterLabel(chapter: number) {
  return tf('第 {n} 章', 'Ch. {n}', { n: chapter });
}

let timer: number;
function refresh() {
  window.clearTimeout(timer);
  const time = Date.now();
  now.value = time;
  const midnight = new Date(time).setHours(24, 0, 0, 0);
  const nextHour = 3_600_000 - time % 3_600_000;
  timer = window.setTimeout(refresh, Math.min(nextHour, midnight - time));
}

onMounted(() => {
  refresh();
  document.addEventListener('visibilitychange', refresh);
});
onUnmounted(() => {
  window.clearTimeout(timer);
  document.removeEventListener('visibilitychange', refresh);
});
</script>

<template>
  <section class="chapter-raids" aria-labelledby="chapter-raid-title">
    <div class="raid-header">
      <div>
        <h2 id="chapter-raid-title">{{ t('章节团体战', 'Chapter Mega Raids') }}<FeatureVersion feature="home/chapter" :label="t('章节团体战', 'Chapter Mega Raids')"/></h2>
        <div class="raid-meta">{{ t('本地时间 · 每场 1 小时', 'Local time · 1 hour per raid') }}</div>
      </div>
      <div class="raid-range" role="group" :aria-label="t('显示范围', 'Date range')">
        <button type="button" :aria-pressed="!week" @click="week = false">{{ t('今天', 'Today') }}</button>
        <button type="button" :aria-pressed="week" @click="week = true">{{ t('最近七天', 'Next 7 days') }}</button>
      </div>
    </div>

    <div v-if="spotlight" class="raid-summit" :style="{ '--ridge': ridge }">
      <div class="summit-clock">
        <strong>{{ spotlight.label }}</strong>
        <time :datetime="new Date(spotlight.start).toISOString()">{{ spotlight.time }}</time>
      </div>
      <div class="summit-stage">
        <button v-for="raid in spotlight.raids" :key="raid.key" type="button"
          :title="t(raid.placeZh, raid.placeEn)" @click="openQuickDex(raid.megaId)">
          <img :src="pokemonSpriteUrl(raid.megaId)" width="96" height="96" alt="" />
          <span>{{ t(raid.nameZh, raid.nameEn) }}</span>
          <small>{{ chapterLabel(raid.chapter) }}</small>
        </button>
      </div>
    </div>
    <ol v-if="!week && schedule?.rows.length" class="raid-agenda" :aria-label="t('今日刷新时间表', 'Today’s schedule')">
      <li v-for="row in schedule.rows" :key="row.time + row.repeated" :class="{ 'is-featured': row === featured }">
        <time :datetime="row.time">{{ row.time }}<small v-if="row.repeated">{{ t('第二次', 'Second') }}</small></time>
        <div>
          <button v-for="raid in row.cells[0]?.raids" :key="raid.key" type="button" class="raid-mon"
            :title="t(raid.placeZh, raid.placeEn) + ' · ' + t(raid.weatherZh, raid.weatherEn)" @click="openQuickDex(raid.megaId)">
            <img :src="pokemonSpriteUrl(raid.megaId)" width="40" height="40" alt="" loading="lazy" decoding="async" />
            <span>
              <b>{{ t(raid.nameZh, raid.nameEn) }}</b>
              <small>{{ chapterLabel(raid.chapter) }} · {{ t(raid.placeZh, raid.placeEn) }} · {{ t(raid.weatherZh, raid.weatherEn) }}</small>
            </span>
          </button>
        </div>
      </li>
    </ol>
    <div v-else-if="schedule?.rows.length" class="raid-scroll is-week" tabindex="0" role="region" :aria-label="t('七天刷新时间表', 'Seven-day schedule')">
      <table aria-labelledby="chapter-raid-title">
        <thead>
          <tr>
            <th scope="col">{{ t('刷新时间', 'Start') }}</th>
            <th v-for="(day, index) in schedule.days" :key="day.getTime()" scope="col" :class="{ 'is-today': index === 0 }">
              <time :datetime="day.toLocaleDateString('en-CA')">{{ dateFormat.format(day) }}</time>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in schedule.rows" :key="row.time + row.repeated">
            <th scope="row" :class="{ 'is-featured': row === featured }">
              {{ row.time }}
              <small v-if="row.repeated">{{ t('第二次', 'Second') }}</small>
              <small v-if="row === featured">{{ row.cells[0]?.start === schedule.currentHour ? t('进行中', 'Now') : t('下一场', 'Next') }}</small>
            </th>
            <td v-for="(cell, index) in row.cells" :key="index"
              :class="{ 'is-featured': index === 0 && row === featured, 'is-past': cell && cell.start < schedule.currentHour }">
              <div v-if="cell" class="raid-list">
                <button v-for="raid in cell.raids" :key="raid.key" type="button" class="raid-mon"
                  :title="t(raid.placeZh, raid.placeEn) + ' · ' + t(raid.weatherZh, raid.weatherEn)"
                  @click="openQuickDex(raid.megaId)">
                  <img :src="pokemonSpriteUrl(raid.megaId)" width="40" height="40" alt="" loading="lazy" decoding="async" />
                  <span>
                    <b>{{ t(raid.nameZh, raid.nameEn) }}</b>
                    <small>{{ chapterLabel(raid.chapter) }}</small>
                  </span>
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="schedule">{{ t('这段时间没有章节团体战。', 'No chapter raids in this period.') }}</p>
    <details class="raid-note">
      <summary>{{ t('开放条件', 'Unlock requirements') }}</summary>
      <p>{{ t('通关卡洛斯联盟后开放。获得路卡利欧的闪光进化石后，超级路卡利欧不再出现。', 'Unlocks after clearing the Kalos League. Mega Lucario stops appearing once you obtain Shiny Lucarionite.') }}</p>
    </details>
  </section>
</template>

<style scoped>
.raid-summit {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: 34% minmax(0, 1fr);
  align-items: center;
  min-height: 146px;
  border-radius: 8px;
  overflow: hidden;
  margin-bottom: 14px;
  background: #25254f;
  color: white;
}
.raid-summit::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: var(--ridge) center / 100% 100% no-repeat;
  image-rendering: pixelated;
}
.summit-clock { padding-left: 12%; text-shadow: 0 2px #171330; }
.summit-clock strong { color: #ffdc95; font-size: 16px; }
.summit-clock time { display: block; font-weight: 850; font-size: 40px; line-height: 1.2; }
.summit-stage { display: flex; align-items: flex-start; justify-content: center; flex-wrap: wrap; gap: 8px; padding: 4px 8px 8px; }
.summit-stage button {
  display: grid;
  justify-items: center;
  align-content: start;
  min-width: 100px;
  color: white;
  line-height: 1.35;
  font-weight: 750;
  text-shadow: 0 1px 3px #0a0a21, 1px 0 2px #0a0a21, -1px 0 2px #0a0a21;
}
.summit-stage button:hover { color: #ffdf8e; }
.summit-stage img { width: 96px; height: 96px; image-rendering: pixelated; filter: drop-shadow(0 2px 1px #1b154284); }
.summit-stage small { font-size: 13px; color: #f1efff; }
@media (max-width: 720px) {
  .raid-summit { grid-template-columns: 31% minmax(0, 1fr); min-height: 128px; }
  .summit-clock { padding: 8px; }
  .summit-clock strong { font-size: 13px; }
  .summit-clock time { font-size: 26px; }
  .summit-stage { gap: 6px 2px; padding: 6px 4px; }
  .summit-stage button { width: 48%; min-width: 0; font-size: 13px; }
  .summit-stage img { width: 76px; height: 76px; }
  .summit-stage:has(:nth-child(3)) { padding-block: 10px; }
  .summit-stage:has(:nth-child(3)) button { width: 32%; }
  .summit-stage:has(:nth-child(3)) img { width: 60px; height: 60px; }
  .summit-stage:has(:nth-child(3)) span { overflow-wrap: anywhere; }
  .raid-summit:has(.summit-stage :nth-child(4)) { grid-template-columns: 1fr; }
  .raid-summit:has(.summit-stage :nth-child(4)) .summit-clock { display: flex; align-items: center; gap: 12px; }
}
.raid-agenda {
  padding: 0;
  margin: 0;
  list-style: none;
  columns: 2;
  column-gap: 36px;
}
.raid-agenda li {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  break-inside: avoid;
  position: relative;
  padding: 6px 0 6px 12px;
  border-bottom: 1px solid var(--pc-border);
  border-left: 2px solid var(--pc-border);
}
.raid-agenda li::before {
  content: '';
  position: absolute;
  top: 23px;
  left: -5px;
  width: 8px;
  height: 8px;
  background: var(--pc-border-strong);
  box-shadow: 0 0 0 2px var(--vp-c-bg);
}
.raid-agenda li.is-featured::before { background: var(--vp-c-brand-1); }
.raid-agenda time { padding: 11px 0 0 6px; font-weight: 650; color: var(--pc-muted); }
.raid-agenda small { display: block; font-size: 13px; }
.raid-agenda li.is-featured {
  background: var(--vp-c-brand-soft);
  border-left-color: var(--vp-c-brand-1);
}
.raid-agenda .is-featured time { color: var(--home-accent); }
.raid-agenda .raid-mon { width: 100%; min-height: 46px; }
@media (min-width: 1500px) {
  .raid-agenda { columns: 3; column-gap: 24px; }
}
@media (max-width: 880px) {
  .raid-agenda { columns: 1; }
}
.raid-header, .raid-meta, .raid-range, .raid-list, .raid-mon {
  display: flex;
  align-items: center;
}
.raid-header {
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}
.raid-note summary { cursor: pointer; width: fit-content; padding: 6px 0; }
.raid-note p { margin: 0; }
.raid-meta, .raid-note {
  color: var(--pc-muted);
  line-height: 1.6;
}
.raid-meta {
  margin-top: 5px;
  gap: 2px 14px;
  flex-wrap: wrap;
}
.raid-note { margin: 12px 0 0; }
.raid-meta strong, .chapter-raids .is-today { color: var(--vp-c-brand-1); }
.raid-range {
  padding: 3px;
  background: var(--vp-c-bg-soft);
  border-radius: var(--pc-r-md);
}
.raid-range button {
  padding: 6px 16px;
  border-radius: 6px;
  color: var(--pc-muted);
  line-height: 1.5;
  font-weight: 700;
}
.raid-range button[aria-pressed="true"] {
  color: var(--vp-c-brand-1);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-xs);
}
.raid-scroll {
  overflow: auto;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  font-variant-numeric: tabular-nums;
}
.raid-scroll.is-week { max-height: min(70vh, 680px); }
.raid-scroll table {
  display: table;
  table-layout: fixed;
  width: 100%;
  margin: 0;
  border-collapse: separate;
  border-spacing: 0;
}
.is-week table { min-width: 980px; }
.raid-scroll :is(th, td) {
  padding: 4px 8px;
  border: 0;
  background: var(--pc-surface);
  text-align: left;
  vertical-align: middle;
}
.raid-scroll tr:not(:last-child) > *, .raid-scroll thead th { border-bottom: 1px solid var(--pc-border); }
.raid-scroll tr > :not(:last-child) { border-right: 1px solid var(--pc-border); }
.raid-scroll th {
  position: sticky;
  z-index: 1;
  font-weight: 700;
  background: var(--vp-c-bg-soft);
}
.raid-scroll th:first-child {
  width: 88px;
  left: 0;
  text-align: center;
}
.raid-scroll thead th { top: 0; z-index: 2; padding: 10px; }
.raid-scroll thead th:first-child { z-index: 3; }
.raid-scroll .is-featured {
  background: color-mix(in srgb, var(--vp-c-brand-1) 8%, var(--pc-surface));
}
.raid-scroll th.is-featured { color: var(--vp-c-brand-1); box-shadow: inset 3px 0 var(--vp-c-brand-1); }
.raid-scroll .is-past { color: var(--vp-c-text-2); }
.raid-scroll small { display: block; font-size: 13px; line-height: 1.4; }
.raid-list { flex-wrap: wrap; gap: 4px 14px; }
.raid-mon {
  gap: 6px;
  padding: 2px 4px;
  max-width: 100%;
  text-align: left;
  line-height: 1.4;
  border-radius: 6px;
}
.raid-mon img { flex: none; width: 40px; height: 40px; object-fit: contain; image-rendering: pixelated; }
.raid-mon small { color: var(--pc-muted); }
.raid-mon:hover, .raid-range button:hover { color: var(--vp-c-brand-1); }
.raid-mon:hover { background: var(--vp-c-bg-soft); }
.chapter-raids button:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 1px; }
.is-week :is(td, th) { padding-inline: 3px; text-align: center; }
.is-week .raid-mon {
  width: 100%;
  gap: 2px;
  padding-inline: 0;
  font-size: 13px;
}
.is-week .raid-mon img { width: 32px; height: 32px; }
@media (max-width: 640px) {
  .raid-agenda li { grid-template-columns: 52px minmax(0, 1fr); }
  .raid-agenda time { padding-left: 3px; }
  .raid-agenda .raid-mon { gap: 6px; }
  .raid-agenda small { line-height: 1.6; }
  .raid-range { width: 100%; }
  .raid-range button { flex: 1; }
  .raid-scroll th:first-child { width: 76px; padding-inline: 3px; }
  .raid-scroll td { padding-inline: 3px; }
  .raid-mon { gap: 3px; }
  .raid-mon img { width: 32px; height: 32px; }
}
</style>
