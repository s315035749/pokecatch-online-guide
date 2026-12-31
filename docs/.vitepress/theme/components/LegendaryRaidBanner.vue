<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';
import megaGuide from '../../data/mega-guide.json';
import meta from '../../data/meta.json';
import OfficialMegaRaidTips from './OfficialMegaRaidTips.vue';
import { useLocale } from '../utils/i18n';
import { createLegendaryRaidSync, raidCountdown, type raidWindow } from '../utils/legendaryRaidSchedule';
import { pokemonSpriteUrl } from '../utils/sprite';
import { getTypeTextColor } from '../utils/typeColor';

const { t, tf, typeName, localePath, isJa, pokeName } = useLocale();
const types: Record<string, { color: string }> = meta.types;
const scene = `url(${withBase('/home/moon.png')})`;
const expanded = ref(false);
const now = ref<number | null>(null);
const schedule = ref<ReturnType<typeof raidWindow> | null>(null);
const bossId = ref<number | null>(null);
const featured = computed(() => megaGuide.legendRaids.find(raid => raid.foeId === bossId.value));
const sync = createLegendaryRaidSync(megaGuide.legendRaids, (id, period) => {
  if (bossId.value !== id || schedule.value?.week !== period.week) expanded.value = false;
  bossId.value = id;
  schedule.value = period;
});
const countdown = computed(() => schedule.value && now.value !== null
  ? raidCountdown(schedule.value.deadline, now.value) : null);
const status = computed(() => schedule.value?.active ? t('进行中', 'Open now', '開催中') : t('下一期', 'Up next', '次回'));

function raidLink(id: number) {
  return withBase(localePath(`/guide/legendary-challenges?mode=mega-raid&boss=${id}`));
}

let timer: number;
function refresh() {
  window.clearTimeout(timer);
  now.value = Date.now();
  if (!document.hidden) void sync.check();
  timer = window.setTimeout(refresh, 1000 - now.value % 1000);
}
onMounted(() => {
  refresh();
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
});
onUnmounted(() => {
  sync.stop();
  window.clearTimeout(timer);
  document.removeEventListener('visibilitychange', refresh);
  window.removeEventListener('pageshow', refresh);
});
</script>

<template>
  <section class="legend-raids" aria-labelledby="legend-raid-title">
    <div class="legend-intro">
      <h2 id="legend-raid-title">{{ t('传说超级团体战', 'Legendary Mega Raids', '伝説メガレイド') }}<FeatureVersion feature="home/legendary" :label="t('传说超级团体战', 'Legendary Mega Raids', '伝説メガレイド')"/></h2>
      <div>{{ t('巴黎时间 · 周二 00:00 至周三 00:00', 'Paris time · Tue 00:00 to Wed 00:00', 'パリ時間・火曜 00:00～水曜 00:00') }}</div>
      <div v-if="schedule">{{ tf('北京时间 · 周二 {start} 至周三 {end}', 'Beijing · Tue {start} to Wed {end}', {
        start: schedule.beijingStart, end: schedule.beijingEnd
      }, '北京時間・火曜 {start}～水曜 {end}') }}</div>
    </div>
    <template v-if="schedule && featured && countdown">
      <a class="legend-boss" :href="raidLink(featured.foeId)">
        <span class="legend-scene" :style="{ backgroundImage: scene }">
          <img :src="pokemonSpriteUrl(featured.foeId)" width="96" height="96" alt="" />
        </span>
        <span class="legend-info">
          <span class="legend-date">
            <b>{{ status }}</b>
            <span>{{ t('官方日历', 'Official calendar', '公式カレンダー') }}</span>
            <time :datetime="schedule.week">{{ schedule.week }}</time>
          </span>
          <strong>{{ isJa ? pokeName(featured.foeId) : t(featured.nameZh, featured.nameEn) }}</strong>
          <span class="legend-types">
            <span v-for="key in featured.types" :key="key" class="pc-type-pill" :data-type="key"
              :style="{ backgroundColor: types[key].color, color: getTypeTextColor(key) }">{{ typeName(key) }}</span>
            <span class="legend-team">{{ t('查看配队', 'View teams', '編成を見る') }} <span class="vpi-arrow-right" aria-hidden="true" /></span>
          </span>
        </span>
      </a>
      <div class="legend-actions">
        <div class="legend-clock" role="timer">
          {{ schedule.active ? t('距结束', 'Ends in', '終了まで') : t('距开放', 'Starts in', '開始まで') }}
          <strong><template v-if="countdown.days">{{ tf('{n} 天 ', '{n}d ', { n: countdown.days }, '{n}日 ') }}</template>{{ countdown.time }}</strong>
        </div>
        <button type="button" :aria-expanded="expanded" aria-controls="legend-official-picks" @click="expanded = !expanded">
          {{ expanded ? t('收起官方推荐', 'Hide official picks', '公式おすすめを閉じる') : t('查看官方推荐', 'Official picks', '公式おすすめを見る') }}
          <span class="vpi-chevron-down" aria-hidden="true" />
        </button>
      </div>
      <div v-show="expanded" id="legend-official-picks">
        <OfficialMegaRaidTips :members="featured.officialTips" />
      </div>
    </template>
    <strong v-else class="legend-wait" role="status">{{ t('等待官方公布', 'Awaiting official announcement', '公式発表待ち') }}</strong>
    <div v-if="!featured" class="legend-source">{{ t('以游戏活动页为准', 'Check the in-game event page', 'ゲーム内のイベントページをご確認ください') }}</div>
  </section>
</template>

<style scoped>
.legend-raids {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 16px 24px;
  align-items: center;
}
.legend-intro, .legend-clock, .legend-date { color: var(--pc-muted); }
.legend-intro > div:first-of-type { margin-top: 6px; color: var(--vp-c-text-1); }
.legend-intro > div:last-child { font-size: var(--pc-fs-xs); }
.legend-boss, .legend-types, .legend-date, .legend-actions button {
  display: flex;
  align-items: center;
  gap: 6px;
}
.legend-boss { gap: 16px; width: fit-content; max-width: 100%; }
.legend-scene {
  flex: none;
  display: grid;
  place-items: center;
  width: 132px;
  background: center / cover no-repeat;
  border-radius: 6px;
  box-shadow: inset 0 -3px #10193455;
}
.legend-scene, img { image-rendering: pixelated; }
.legend-scene img { filter: drop-shadow(0 3px 0 #10193470); }
.legend-info { display: grid; min-width: 0; gap: 5px; }
.legend-info strong { font-size: 20px; line-height: 1.3; font-weight: 800; }
.legend-team { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: var(--home-accent); }
.legend-boss:hover .legend-team { text-decoration: underline; }
.legend-types, .legend-date { flex-wrap: wrap; }
.legend-date { font-size: var(--pc-fs-xs); }
.legend-date b, a:hover strong, .legend-actions button { color: var(--home-accent); }
.legend-actions { display: grid; justify-items: end; }
.legend-clock strong { color: var(--vp-c-text-1); margin-inline-start: 4px; white-space: nowrap; }
.legend-actions button { min-height: 40px; font-weight: 700; }
.legend-actions button:hover { text-decoration: underline; }
[aria-expanded='true'] .vpi-chevron-down { transform: rotate(180deg); }
#legend-official-picks { grid-column: 1 / -1; }
.legend-wait { font-size: 18px; color: var(--vp-c-text-1); }
.legend-source { font-size: var(--pc-fs-xs); color: var(--pc-muted); }
@media (max-width: 1159px) {
  .legend-raids { grid-template-columns: minmax(0, 1fr) auto; gap: 12px; }
  .legend-intro { grid-column: 1 / -1; }
}
@media (max-width: 640px) {
  .legend-raids { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .legend-boss { gap: 12px; }
  .legend-scene { width: 104px; }
  .legend-info strong { font-size: 18px; }
  .legend-actions { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; }
  .legend-clock { font-size: var(--pc-fs-xs); }
}
</style>
