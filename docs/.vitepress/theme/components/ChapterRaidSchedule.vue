<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';
import megaGuide from '../../data/mega-guide.json';
import { chapterRaidSchedule } from '../utils/chapterRaidSchedule';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { routeJapanese } from '../utils/ja-route.mjs';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

const { t, tf, localePath, pokeName } = useLocale();
const { jaRaidPlace, jaRouteTerm } = routeJapanese(useDomainI18n().trTerm);
const week = ref(false);
const showPast = ref(false);
const now = ref<number | null>(null);
const schedule = computed(() => now.value === null ? null : chapterRaidSchedule(
  megaGuide.chapterRaids, megaGuide.mechanics.chapterWindowThreshold, now.value, week.value ? 7 : 1
));
const remainingRows = computed(() => {
  const data = schedule.value;
  return data?.rows.filter(row => row.cells[0] && row.cells[0].start >= data.currentHour) ?? [];
});
const featured = computed(() => remainingRows.value[0]);
const pastCount = computed(() => (schedule.value?.rows.length ?? 0) - remainingRows.value.length);
const agenda = computed(() => showPast.value ? schedule.value?.rows : remainingRows.value);
const ridge = `url(${import.meta.env.BASE_URL}home/ridge.png)`;
const spotlight = computed(() => {
  if (now.value === null || !schedule.value) return null;
  const current = featured.value?.cells[0];
  if (current) {
    const active = current.start === schedule.value.currentHour;
    return {
      ...current, time: featured.value.time,
      label: active ? t('进行中', 'In progress', '開催中') : t('下一场', 'Up next', '次の開催'),
      jumpLabel: active ? t('章节团战进行中', 'Chapter raid live', 'チャプターレイド開催中') :
        tf('章节团战 {time}', 'Chapter raids {time}', { time: featured.value.time }, 'チャプターレイド {time}')
    };
  }
  const tomorrow = new Date(now.value);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const first = chapterRaidSchedule(megaGuide.chapterRaids, megaGuide.mechanics.chapterWindowThreshold, tomorrow.getTime(), 1).rows[0];
  if (!first?.cells[0]) return null;
  return {
    ...first.cells[0], time: first.time, label: t('明天首场', 'Tomorrow', '明日の初回'),
    jumpLabel: tf('明日团战 {time}', 'Raids tomorrow {time}', { time: first.time }, '明日のレイド {time}')
  };
});
defineExpose({ jumpLabel: computed(() => spotlight.value?.jumpLabel) });
const showLucarioNote = computed(() => {
  const hasLucario = (raid: { key: string }) => raid.key === 'lucarionite';
  const rows = week.value ? schedule.value?.rows : agenda.value;
  return spotlight.value?.raids.some(hasLucario) || rows?.some(row => row.cells.some(cell => cell?.raids.some(hasLucario)));
});
const dateFormat = computed(() => new Intl.DateTimeFormat(t('zh-CN', 'en-US', 'ja-JP'), {
  month: 'numeric', day: 'numeric', weekday: 'short'
}));

function chapterLabel(chapter: number) {
  return tf('第 {n} 章', 'Ch. {n}', { n: chapter }, '第{n}章');
}
function teamLink(id: number) {
  return withBase(localePath(`/guide/legendary-challenges?mode=chapter-mega-raid&boss=${id}`));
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
        <h2 id="chapter-raid-title" tabindex="-1">{{ t('章节团体战', 'Chapter Mega Raids', 'チャプターレイド') }}<FeatureVersion feature="home/chapter" :label="t('章节团体战', 'Chapter Mega Raids', 'チャプターレイド')"/></h2>
        <div class="raid-meta">{{ t('本地时间 · 按小时列出，可连开 · 需通关卡洛斯联盟', 'Local time · Hourly slots may run back to back · Clear the Kalos League first', '現地時間・1時間ごと（連続開催あり）・カロスリーグ制覇後に解放') }}</div>
      </div>
      <div class="raid-range" role="group" :aria-label="t('显示范围', 'Date range', '表示期間')">
        <button type="button" :aria-pressed="!week" @click="week = false">{{ t('今天', 'Today', '今日') }}</button>
        <button type="button" :aria-pressed="week" @click="week = true">{{ t('未来七天', 'Next 7 days', '今後7日間') }}</button>
      </div>
    </div>

    <p class="raid-note conditions">
      {{ t('表内含自然雨天的超级呆壳兽、超级巨牙鲨和雪天的超级冰鬼护。雾莲果在表内时段生效过，该场可延续到下一小时，延长时段不列入表内。',
        'Includes Mega Slowbro and Mega Sharpedo in natural rain and Mega Glalie in snow. A Rowap Berry active during a listed hour can extend that raid through the next hour. Personal extensions are not shown.', '自然に雨が降ると出現するメガヤドラン・メガサメハダーと、雪で出現するメガオニゴーリも含みます。開催中にレンブのみが有効になると次の時間帯まで続く場合があります。延長分は表に含みません。') }}
    </p>
    <div v-if="spotlight" class="raid-summit" :style="{ '--ridge': ridge }">
      <div class="summit-clock">
        <strong>{{ spotlight.label }}</strong>
        <time :datetime="new Date(spotlight.start).toISOString()">{{ spotlight.time }}</time>
      </div>
      <div class="summit-stage">
        <div v-for="raid in spotlight.raids" :key="raid.key" class="summit-boss">
          <button type="button" :title="t(raid.placeZh, raid.placeEn, jaRaidPlace(raid.placeZh))" @click="openQuickDex(raid.megaId)">
            <img :src="pokemonSpriteUrl(raid.megaId)" width="96" height="96" alt="" />
            <span>{{ t(raid.nameZh, raid.nameEn, pokeName(raid.megaId)) }}</span>
          </button>
          <a :href="teamLink(raid.megaId)"
            :aria-label="tf('查看{name}配队', 'Teams for {name}', { name: t(raid.nameZh, raid.nameEn, pokeName(raid.megaId)) }, '{name}の編成を見る')">
            {{ chapterLabel(raid.chapter) }} · {{ t('配队', 'Teams', '編成') }} <span class="vpi-arrow-right" aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
    <div v-if="!week && schedule?.rows.length" class="agenda-options">
      <strong>{{ remainingRows.length ? tf('今日还剩 {n} 个时段', 'Slots left today · {n}', { n: remainingRows.length }, '今日は残り{n}枠') : t('今日表内时段已结束', 'No more listed hours today', '本日の予定は終了しました') }}</strong>
      <button v-if="pastCount" type="button" :aria-pressed="showPast" @click="showPast = !showPast">
        {{ showPast ? t('隐藏已结束时段', 'Hide past slots', '終了した時間帯を隠す') : tf('查看已结束时段 ({n})', 'Show past slots ({n})', { n: pastCount }, '終了した時間帯を表示（{n}）') }}
      </button>
    </div>
    <ol v-if="!week && schedule?.rows.length" class="raid-agenda" :aria-label="t('今日刷新时间表', 'Today’s schedule', '今日の出現時刻')">
      <li v-for="row in agenda" :key="row.time + row.repeated" :class="{ 'is-featured': row === featured }">
        <time :datetime="row.time">{{ row.time }}<small v-if="row.repeated">{{ t('第二次', 'Second', '2回目') }}</small></time>
        <div>
          <button v-for="raid in row.cells[0]?.raids" :key="raid.key" type="button" class="raid-mon"
            :title="t(raid.placeZh, raid.placeEn, jaRaidPlace(raid.placeZh)) + ' · ' + t(raid.weatherZh, raid.weatherEn, jaRouteTerm(raid.weatherZh))" @click="openQuickDex(raid.megaId)">
            <img :src="pokemonSpriteUrl(raid.megaId)" width="40" height="40" alt="" loading="lazy" decoding="async" />
            <span>
              <b>{{ t(raid.nameZh, raid.nameEn, pokeName(raid.megaId)) }}</b>
              <small>{{ chapterLabel(raid.chapter) }} · {{ t(raid.placeZh, raid.placeEn, jaRaidPlace(raid.placeZh)) }} · {{ t(raid.weatherZh, raid.weatherEn, jaRouteTerm(raid.weatherZh)) }}</small>
            </span>
          </button>
        </div>
      </li>
    </ol>
    <div v-else-if="schedule?.rows.length" class="raid-scroll is-week" tabindex="0" role="region" :aria-label="t('七天刷新时间表', 'Seven-day schedule', '7日間の出現時刻')">
      <table aria-labelledby="chapter-raid-title">
        <thead>
          <tr>
            <th scope="col">{{ t('时段', 'Hour', '時間帯') }}</th>
            <th v-for="(day, index) in schedule.days" :key="day.getTime()" scope="col" :class="{ 'is-today': index === 0 }">
              <time :datetime="day.toLocaleDateString('en-CA')">{{ dateFormat.format(day) }}</time>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in schedule.rows" :key="row.time + row.repeated">
            <th scope="row" :class="{ 'is-featured': row === featured }">
              {{ row.time }}
              <small v-if="row.repeated">{{ t('第二次', 'Second', '2回目') }}</small>
              <small v-if="row === featured">{{ row.cells[0]?.start === schedule.currentHour ? t('进行中', 'Now', '開催中') : t('下一场', 'Next', '次の開催') }}</small>
            </th>
            <td v-for="(cell, index) in row.cells" :key="index"
              :class="{ 'is-featured': index === 0 && row === featured, 'is-past': cell && cell.start < schedule.currentHour }">
              <div v-if="cell" class="raid-list">
                <button v-for="raid in cell.raids" :key="raid.key" type="button" class="raid-mon"
                  :title="t(raid.placeZh, raid.placeEn, jaRaidPlace(raid.placeZh)) + ' · ' + t(raid.weatherZh, raid.weatherEn, jaRouteTerm(raid.weatherZh))"
                  @click="openQuickDex(raid.megaId)">
                  <img :src="pokemonSpriteUrl(raid.megaId)" width="40" height="40" alt="" loading="lazy" decoding="async" />
                  <span>
                    <b>{{ t(raid.nameZh, raid.nameEn, pokeName(raid.megaId)) }}</b>
                    <small>{{ chapterLabel(raid.chapter) }}</small>
                  </span>
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="schedule">{{ t('这段时间没有章节团体战。', 'No chapter raids in this period.', 'この期間にチャプターレイドはありません。') }}</p>
    <p v-if="showLucarioNote" class="raid-note">
      {{ t('获得路卡利欧的闪光进化石后，超级路卡利欧不再出现。', 'Mega Lucario stops appearing once you obtain Shiny Lucarionite.', 'ルカリオの色違いメガストーンを入手すると、メガルカリオは出現しなくなります。') }}
    </p>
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
.summit-boss, .summit-boss button {
  display: grid;
  justify-items: center;
  align-content: start;
  min-width: 0;
  color: white;
  line-height: 1.35;
  font-weight: 750;
  text-shadow: 0 1px 3px #0a0a21, 1px 0 2px #0a0a21, -1px 0 2px #0a0a21;
}
.summit-boss { padding: 0 4px; text-align: center; }
.summit-boss button:hover, .summit-boss a { color: #ffdf8e; }
.summit-boss a {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 5px 7px;
  margin-top: 3px;
  font-size: 13px;
  background: #171330db;
  border-radius: 5px;
}
.summit-boss a:hover { text-decoration: underline; }
.summit-boss :is(a, button):focus-visible { outline-color: white; }
.summit-stage img { width: 96px; height: 96px; image-rendering: pixelated; filter: drop-shadow(0 2px 1px #1b154284); }
@media (max-width: 720px) {
  .raid-summit { grid-template-columns: 31% minmax(0, 1fr); min-height: 128px; }
  .summit-clock { padding: 8px; }
  .summit-clock strong { font-size: 13px; }
  .summit-clock time { font-size: 26px; }
  .summit-stage { gap: 6px 2px; padding: 6px 4px; }
  .summit-boss { padding: 0; width: 48%; font-size: 13px; overflow-wrap: anywhere; }
  .summit-boss:only-child { width: 100%; }
  .summit-boss a { padding: 7px 4px; }
  .summit-stage img { width: 76px; height: 76px; }
  .raid-summit:has(.summit-boss:nth-child(3)) { grid-template-columns: 1fr; }
  .raid-summit:has(.summit-boss:nth-child(3)) .summit-clock { display: flex; align-items: center; gap: 12px; }
  .summit-stage:has(.summit-boss:nth-child(3)) .summit-boss { width: 32%; }
}
@media (max-width: 480px) {
  .raid-summit:has(.summit-boss:nth-child(2)) { grid-template-columns: 1fr; }
  .raid-summit:has(.summit-boss:nth-child(2)) .summit-clock { display: flex; align-items: center; gap: 10px; padding-bottom: 0; }
  .summit-stage:has(.summit-boss:nth-child(3)) .summit-boss { width: 48%; }
}
.agenda-options { display: flex; flex-wrap: wrap; gap: 0 10px; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.agenda-options button { color: var(--home-accent); font-weight: 600; min-height: 36px; }
.agenda-options button:hover { text-decoration: underline; }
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
.raid-meta, .raid-note {
  color: var(--pc-muted);
  line-height: 1.6;
}
.raid-meta {
  margin-top: 5px;
  gap: 2px 14px;
  flex-wrap: wrap;
}
.raid-note { margin: 12px 0 0; font-size: var(--pc-fs-xs); }
.raid-note.conditions { margin: 0 0 12px; }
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
.is-week:lang(ja) table { min-width: 1170px; }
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
