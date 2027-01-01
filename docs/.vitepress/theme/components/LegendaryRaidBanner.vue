<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';
import megaGuide from '../../data/mega-guide.json';
import meta from '../../data/meta.json';
import OfficialMegaRaidTips from './OfficialMegaRaidTips.vue';
import { useLocale } from '../utils/i18n';
import { createLegendaryRaidSync, raidGroup, raidCountdown, type raidWindow } from '../utils/legendaryRaidSchedule';
import { pokemonSpriteUrl } from '../utils/sprite';
import { getTypeTextColor } from '../utils/typeColor';

const { t, tf, typeName, localePath, pokeName } = useLocale();
const types: Record<string, { color: string }> = meta.types;
const scene = `url(${withBase('/home/moon.png')})`;
const expanded = ref<number | null>(null);
const now = ref<number | null>(null);
const schedule = ref<ReturnType<typeof raidWindow> | null>(null);
const marker = ref<number | null>(null);
const featured = computed(() => raidGroup(marker.value, megaGuide.legendRaids));
const sync = createLegendaryRaidSync(megaGuide.legendRaids, (id, period) => {
  if (marker.value !== id || schedule.value?.week !== period.week) expanded.value = null;
  marker.value = id;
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
    <div class="legend-actions">
      <div v-if="schedule && countdown" class="legend-clock" role="timer">
        {{ schedule.active ? t('距结束', 'Ends in', '終了まで') : t('距开放', 'Starts in', '開始まで') }}
        <strong><template v-if="countdown.days">{{ tf('{n} 天 ', '{n}d ', { n: countdown.days }, '{n}日 ') }}</template>{{ countdown.time }}</strong>
      </div>
      <a :href="withBase(localePath('/reference/mega#sec-legend-raids'))">
        {{ t('挑战条件与捕获保底', 'Requirements & catch odds', '挑戦条件と捕獲率') }} →
      </a>
    </div>
    <template v-if="schedule && featured.length">
      <div class="legend-date">
        <b>{{ status }}</b>
        <time :datetime="schedule.week">{{ schedule.week }}</time>
        <span>{{ t('官方日历', 'Official calendar', '公式カレンダー') }}</span>
        <span v-if="featured.length > 1">{{ t('全天可换首领，各自保存进度。', 'Switch bosses all day. Progress is saved separately.', '当日はいつでもボスを変更でき、進行状況は個別に保存されます。') }}</span>
      </div>
      <div class="legend-choices">
        <template v-for="boss in featured" :key="boss.foeId">
          <div class="legend-choice">
            <a class="legend-boss" :href="raidLink(boss.foeId)">
              <span class="legend-scene" :style="{ backgroundImage: scene }">
                <img :src="pokemonSpriteUrl(boss.foeId)" width="96" height="96" alt="" />
              </span>
              <span class="legend-info">
                <strong>{{ pokeName(boss.foeId) }}</strong>
                <span class="legend-types">
                  <span v-for="key in boss.types" :key="key" class="pc-type-pill" :data-type="key"
                    :style="{ backgroundColor: types[key].color, color: getTypeTextColor(key) }">{{ typeName(key) }}</span>
                </span>
                <span>{{ tf('需持有 {base}', 'Needs {base}', { base: pokeName(boss.baseId) }, '{base}の所持が必要') }}</span>
                <span class="legend-team">{{ t('查看配队', 'View teams', '編成を見る') }} <span class="vpi-arrow-right" aria-hidden="true" /></span>
              </span>
            </a>
            <button type="button" :aria-expanded="expanded === boss.foeId" :aria-controls="'legend-picks-' + boss.foeId"
              @click="expanded = expanded === boss.foeId ? null : boss.foeId">
              {{ expanded === boss.foeId ? t('收起官方推荐', 'Hide official picks', '公式おすすめを閉じる') : t('查看官方推荐', 'Official picks', '公式おすすめを見る') }}
              <span class="sr-only"> · {{ pokeName(boss.foeId) }}</span>
              <span class="vpi-chevron-down" aria-hidden="true" />
            </button>
          </div>
          <div v-show="expanded === boss.foeId" :id="'legend-picks-' + boss.foeId" class="legend-picks">
            <template v-if="expanded === boss.foeId">
              <strong>{{ pokeName(boss.foeId) }} · {{ t('官方推荐', 'Official picks', '公式のおすすめ') }} · {{ megaGuide.gameVersion }}</strong>
              <OfficialMegaRaidTips :members="boss.officialTips" />
            </template>
          </div>
        </template>
      </div>
    </template>
    <div v-else class="legend-date" role="status">
      <strong>{{ t('等待官方公布', 'Awaiting official announcement', '公式発表待ち') }}</strong>
      {{ t('以游戏活动页为准', 'Check the in-game event page', 'ゲーム内のイベントページをご確認ください') }}
    </div>
  </section>
</template>

<style scoped>
.legend-raids {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px 24px;
  align-items: center;
}
.legend-intro, .legend-date, .legend-clock { color: var(--pc-muted); }
.legend-intro > div:first-of-type { margin-top: 6px; color: var(--vp-c-text-1); }
.legend-intro > div:last-child, .legend-info, .legend-date { font-size: var(--pc-fs-xs); }
.legend-date, .legend-choices, .legend-picks { grid-column: 1 / -1; }
@media (min-width: 721px) { .legend-picks { order: 1; } }
.legend-choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 12px; }
.legend-choice { display: grid; grid-template-rows: 1fr auto; justify-items: start; }
.legend-boss, .legend-types, .legend-date, .legend-choice button {
  display: flex;
  align-items: center;
  gap: 6px;
}
.legend-boss { gap: 12px; max-width: 100%; }
.legend-scene {
  flex: none;
  display: grid;
  place-items: center;
  width: 104px;
  background: center / cover no-repeat;
  border-radius: 6px;
  box-shadow: inset 0 -3px #10193455;
}
.legend-scene, img { image-rendering: pixelated; }
.legend-scene img { filter: drop-shadow(0 3px 0 #10193470); }
.legend-info { display: grid; min-width: 0; gap: 3px; }
.legend-info strong { font-size: 18px; line-height: 1.3; font-weight: 800; }
.sr-only { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; white-space: nowrap; }
.legend-team { display: inline-flex; align-items: center; gap: 4px; font-size: var(--pc-fs-sm); }
.legend-types, .legend-date { flex-wrap: wrap; }
.legend-team, .legend-date b, a:hover strong, .legend-choice button, .legend-actions a { color: var(--home-accent); font-weight: 700; }
.legend-boss:hover .legend-team, .legend-actions a:hover, .legend-choice button:hover { text-decoration: underline; }
.legend-actions { display: grid; justify-items: end; }
.legend-clock strong { color: var(--vp-c-text-1); margin-inline-start: 4px; white-space: nowrap; }
.legend-choice button, .legend-actions a { min-height: 40px; display: flex; align-items: center; }
[aria-expanded='true'] .vpi-chevron-down { transform: rotate(180deg); }
@media (max-width: 720px) {
  .legend-raids { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .legend-choices { grid-template-columns: minmax(0, 1fr); }
  .legend-actions { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; font-size: var(--pc-fs-xs); }
}
</style>
