<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import schedule from '../../data/honey-tree.json';
import { useLocale } from '../utils/i18n';
import { nextVisits, parisDay } from '../utils/honeyTree';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

const { t, tf, pokeName } = useLocale();
const day = ref<number | null>(null);
const visits = computed(() => day.value === null ? [] : nextVisits(schedule, day.value));
const today = computed(() => visits.value[0]);
const cloaks = [
  { id: 412, zh: '草木蓑衣', en: 'Plant Cloak' },
  { id: 41201, zh: '砂土蓑衣', en: 'Sandy Cloak' },
  { id: 41202, zh: '垃圾蓑衣', en: 'Trash Cloak' }
];
const upcoming = computed(() => cloaks.map(cloak => ({
  ...cloak, visit: visits.value.find(v => v.cloak === cloak.id)
})));

// nextVisits skips repeat locations. Read the first stop for each calendar day.
const nextDays = computed(() => {
  const start = day.value;
  if (start === null || !today.value) return [];
  return [1, 2, 3].flatMap(offset => nextVisits(schedule, start + offset).slice(0, 1));
});

function cloakName(id: number) {
  const cloak = cloaks.find(c => c.id === id);
  return cloak ? t(cloak.zh, cloak.en) : pokeName(id);
}

// A climate restriction is not a weather observation.
function allowsNaturalSun(spot: { en: string; allowedWeather?: { day: string[] } }) {
  return spot.allowedWeather?.day.includes('sun');
}

function refresh() { day.value = parisDay(new Date()); }
let timer: number;
onMounted(() => {
  refresh();
  timer = window.setInterval(refresh, 30_000);
  document.addEventListener('visibilitychange', refresh);
});
onUnmounted(() => {
  window.clearInterval(timer);
  document.removeEventListener('visibilitychange', refresh);
});
</script>

<template>
  <div id="honey-schedule" class="honey-schedule">
    <div v-if="today" class="itinerary" :class="{ split: nextDays.length }">
      <div class="today" aria-live="polite">
        <div class="label">{{ t('今日蜜树轮换预测', 'Today’s predicted Honey Tree') }} · <time :datetime="today.date">{{ today.date }}</time></div>
        <strong>Ch.{{ today.chapter }} {{ t(today.zh, today.en) }}</strong>
        <button type="button" class="burmy" @click="openQuickDex(today.cloak)">
          <img :src="pokemonSpriteUrl(today.cloak)" alt="" width="72" height="72" />
          <span>{{ tf('结草儿（{cloak}）', 'Burmy ({cloak})', { cloak: cloakName(today.cloak) }) }}</span>
        </button>
        <span>{{ t('解锁该地点后，在甜甜蜜图标处进行野生战斗。', 'Once you unlock this location, battle wild Pokémon at the Honey icon.') }}</span>
        <span v-if="allowsNaturalSun(today) === false">{{ t('这里可轮到蜜树，但不会自然出现大晴天。', 'The tree can rotate here, but Sunny weather never occurs naturally.') }}</span>
        <span v-else-if="allowsNaturalSun(today)">{{ t('此处白天遇到大晴天时，蜜树还会吸引晴天形态的樱花儿。', 'If this stop has Sunny weather during the day, the tree also attracts Sunshine Form Cherrim.') }}</span>
        <a href="#honey-encounters">{{ t('查看宝可梦和遭遇率', 'See Pokémon and encounter rates') }} ↓</a>
      </div>
      <div v-if="nextDays.length" class="next-days">
        <strong>{{ t('接下来去哪？', 'Where to go next') }}</strong>
        <div v-for="spot in nextDays" :key="spot.date" class="stop">
          <time :datetime="spot.date">{{ spot.date }}</time>
          <div>
            <b>Ch.{{ spot.chapter }} {{ t(spot.zh, spot.en) }}</b>
            <span>{{ cloakName(spot.cloak) }}</span>
            <span v-if="allowsNaturalSun(spot) === false">{{ t('无自然大晴天', 'No natural Sunny weather') }}</span>
          </div>
          <img :src="pokemonSpriteUrl(spot.cloak)" alt="" width="44" height="44" />
        </div>
      </div>
    </div>
    <p v-else-if="day !== null">{{ t('今天的轮换表暂不可用，请在游戏图鉴中查看「甜甜蜜树」。', 'No forecast is available for today. Check the Honey Tree entry in the in-game Pokédex.') }}</p>
    <p class="reset">{{ t('日期按巴黎时间计算，每天 00:00 轮换。巴黎夏令时对应北京时间 06:00，冬令时对应 07:00。', 'All dates use Paris time. The tree rotates at midnight in Paris (06:00 in Beijing during Paris summer time, 07:00 in winter).') }}</p>

    <h2 v-if="today">{{ t('每种蓑衣最近在哪天出现？', 'When can you find each Burmy cloak?') }}</h2>
    <div v-for="cloak in today ? upcoming : []" :key="cloak.id" class="visit" :class="{ active: cloak.visit?.today }">
      <button type="button" :aria-label="tf('查看结草儿（{cloak}）图鉴', 'View Burmy ({cloak}) in the Pokédex', { cloak: t(cloak.zh, cloak.en) })" @click="openQuickDex(cloak.id)">
        <img :src="pokemonSpriteUrl(cloak.id)" alt="" width="48" height="48" />
        {{ t(cloak.zh, cloak.en) }}
      </button>
      <template v-if="cloak.visit">
        <time :datetime="cloak.visit.date" :class="{ current: cloak.visit.today }">
          {{ cloak.visit.today ? t('今天', 'Today') : cloak.visit.date }}
        </time>
        <span>Ch.{{ cloak.visit.chapter }} {{ t(cloak.visit.zh, cloak.visit.en) }}</span>
      </template>
      <span v-else>{{ t('暂无日期', 'No date available') }}</span>
    </div>
    <details v-if="visits.length">
      <summary>{{ t('查看各地点最近的轮换日期', 'View the next date for each location') }}</summary>
      <div v-for="spot in visits" :key="spot.date" class="visit full">
        <time :datetime="spot.date" :class="{ current: spot.today }">{{ spot.date }}</time>
        <span>Ch.{{ spot.chapter }} {{ t(spot.zh, spot.en) }}
          <small v-if="allowsNaturalSun(spot) === false">{{ t('无自然大晴天', 'No natural Sunny weather') }}</small>
        </span>
        <span>{{ cloakName(spot.cloak) }}</span>
      </div>
    </details>
  </div>
</template>

<style scoped>
.honey-schedule { font-size: var(--pc-fs-md); line-height: 1.55; scroll-margin-top: 132px; }
.itinerary { display: grid; gap: 18px; }
.itinerary.split { grid-template-columns: minmax(0, 1fr) minmax(310px, 1.15fr); }
.today {
  display: grid; align-content: center; justify-items: start; gap: 6px;
  padding: 16px 20px; border: 1px solid var(--keyline); border-radius: 6px;
}
.today strong { font-size: var(--pc-fs-xl); line-height: 1.35; }
.today a, .label, .stop span { font-size: var(--pc-fs-sm); }
.today a, .honey-schedule summary { color: var(--accent); font-weight: 700; }
.next-days { display: grid; align-content: center; }
.next-days > strong { padding-bottom: 8px; }
.stop {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center;
  gap: 12px; border-top: 1px solid var(--keyline); padding-block: 8px;
}
.stop span, .full small { display: block; color: var(--pc-muted); font-size: var(--pc-fs-sm); }
.visit.active { box-shadow: inset 3px 0 var(--accent); background: var(--tint); }
.honey-schedule :is(button, summary, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.honey-schedule .reset { color: var(--pc-muted); margin-block: 8px; font-size: var(--pc-fs-sm); line-height: 1.6; }
.visit {
  display: grid; align-items: center; grid-template-columns: 1fr 1fr 1.5fr;
  gap: 10px; min-height: 54px; padding-inline: 8px; border-bottom: 1px solid var(--pc-border);
}
.visit.full { grid-template-columns: 1fr 1.5fr 1fr; min-height: 40px; }
.honey-schedule button { display: flex; align-items: center; gap: 6px; text-align: start; font-weight: 650; text-decoration: underline dotted; text-underline-offset: 4px; }
.honey-schedule button:hover { color: var(--accent); }
img { flex: none; image-rendering: pixelated; }
time { font-variant-numeric: tabular-nums; white-space: nowrap; }
.stop time, .current { color: var(--accent); font-weight: 700; }
summary { cursor: pointer; padding-block: 12px; }
@media (max-width: 720px) {
  .itinerary.split { grid-template-columns: 1fr; }
  .today { padding: 14px 16px; }
  .stop { gap: 6px; }
  .today img { width: 62px; height: 62px; }
  .visit, .visit.full { grid-template-columns: 44% 1fr; gap: 0 6px; padding-block: 8px; }
  .visit > :first-child { grid-row: span 2; }
  .visit > :last-child { grid-column: 2; }
  .visit button { gap: 2px; }
  .visit img { width: 40px; height: 40px; }
  .full > :last-child { color: var(--pc-muted); font-size: var(--pc-fs-sm); }
}
</style>
