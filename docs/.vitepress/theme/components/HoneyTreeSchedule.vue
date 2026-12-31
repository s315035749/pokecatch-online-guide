<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import HoneyTreePool from './HoneyTreePool.vue';
import schedule from '../../data/honey-tree.json';
import { guideJa } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';
import { nextVisits, parisDay } from '../utils/honeyTree';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

const { t, tf, pokeName } = useLocale();
const day = ref<number | null>(null);
const visits = computed(() => day.value === null ? [] : nextVisits(schedule, day.value));
const today = computed(() => visits.value[0]);
const pool = ref<InstanceType<typeof HoneyTreePool>>();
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
  return cloak ? t(cloak.zh, cloak.en, guideJa(cloak.zh)) : pokeName(id);
}

// A climate restriction is not a weather observation.
function allowsNaturalSun(spot: { en: string }) {
  return schedule.locations.find(loc => loc.en === spot.en)?.allowedWeather?.day.includes('sun');
}

function refresh() { day.value = parisDay(new Date()); }
let timer: number;
onMounted(() => {
  refresh();
  timer = window.setInterval(refresh, 30_000);
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
});
onUnmounted(() => {
  window.clearInterval(timer);
  window.removeEventListener('pageshow', refresh);
  document.removeEventListener('visibilitychange', refresh);
});
</script>

<template>
  <div id="honey-schedule" class="honey-schedule">
    <div v-if="today" class="itinerary">
      <div class="today" aria-live="polite">
        <div class="label">{{ t('今日预测 · 巴黎', 'Today’s forecast · Paris', '今日の予想・パリ時間') }} <time :datetime="today.date">{{ today.date }}</time></div>
        <strong>Ch.{{ today.chapter }} · {{ t(today.zh, today.en, guideJa(today.zh)) }}</strong>
        <button type="button" class="burmy" @click="openQuickDex(today.cloak)">
          <img :src="pokemonSpriteUrl(today.cloak)" alt="" width="64" height="64" />
          <span>{{ tf('结草儿（{cloak}）', 'Burmy ({cloak})', { cloak: cloakName(today.cloak) }, 'ミノムッチ（{cloak}）') }}</span>
        </button>
        <span>{{ t('在神奥冒险路线找到甜甜蜜图标，直接刷野生遭遇。无需买蜜或等待。', 'Find the Honey icon on the Sinnoh route and battle wild Pokémon there. No Honey or waiting required.', 'シンオウの冒険ルートであまいミツのマークを探し、そこで野生のポケモンと戦いましょう。ミツの購入や待ち時間は不要です。') }}</span>
        <span v-if="allowsNaturalSun(today) === false">{{ t('此处没有自然大晴天。想找晴天樱花儿，可在白天大晴天去 Ch.84 的 12号道路。', 'No natural Sunny weather here. For Sunshine Cherrim, try Ch.84 Route 12 on a Sunny day.', 'ここでは自然ににほんばれになりません。ポジフォルムのチェリムは第84章の12番道路でにほんばれの昼にも出会えます。') }}</span>
        <span v-else-if="allowsNaturalSun(today)">{{ t('找晴天樱花儿要看当地天气。仅白天（含清晨）大晴天才会出现。', 'For Sunshine Cherrim, check for Sunny weather at this stop during the morning or day.', 'ポジフォルムのチェリムは朝か昼のにほんばれ時限定。現地の天気を確認しましょう。') }}</span>
        <a href="#honey-encounters" @click="pool?.preview()">{{ t('查看今日地点遭遇率', 'See rates for today’s stop', '今日の場所の出現率を見る') }} ↓</a>
      </div>
      <div class="cloaks">
        <strong>{{ t('各蓑衣最近出现日', 'Next dates by Burmy cloak', 'ミノごとの直近の出現日') }}</strong>
        <div v-for="cloak in upcoming" :key="cloak.id" class="visit" :class="{ active: cloak.visit?.today }">
          <button type="button" :aria-label="tf('查看结草儿（{cloak}）图鉴', 'View Burmy ({cloak}) in the Pokédex', { cloak: t(cloak.zh, cloak.en, guideJa(cloak.zh)) }, 'ミノムッチ（{cloak}）の図鑑を見る')" @click="openQuickDex(cloak.id)">
            <img :src="pokemonSpriteUrl(cloak.id)" alt="" width="46" height="46" />
            {{ t(cloak.zh, cloak.en, guideJa(cloak.zh)) }}
          </button>
          <a v-if="cloak.visit" href="#honey-encounters" @click="pool?.preview(cloak.visit.en)">
            <time :datetime="cloak.visit.date">{{ cloak.visit.today ? t('今天', 'Today', '今日') : cloak.visit.date }}</time>
            <span>Ch.{{ cloak.visit.chapter }} · {{ t(cloak.visit.zh, cloak.visit.en, guideJa(cloak.visit.zh)) }} ↓</span>
          </a>
          <span v-else>{{ t('表内暂未排到', 'No date in this schedule', '掲載期間中の予定なし') }}</span>
        </div>
        <span class="label">{{ t('地点决定蓑衣。点日期查看该处遭遇率。', 'The location determines the cloak. Select a date to preview its rates.', 'ミノは場所で決まります。日付を選ぶとその場所の出現率を確認できます。') }}</span>
      </div>
    </div>
    <p v-else-if="day !== null" role="status">{{ t('今天超出轮换表范围。请在游戏图鉴中打开小卡比兽，查看「甜甜蜜树」。', 'Today is outside the forecast. Check Honey Tree in Munchlax’s in-game Pokédex entry.', '今日は予定表の範囲外です。ゲーム内図鑑でゴンベの「あまいミツの木」を確認してください。') }}</p>
    <p class="reset">{{ t('巴黎时间 00:00 换地点（北京时间夏季 06:00、冬季 07:00）。出发前用游戏图鉴中小卡比兽的「甜甜蜜树」核对。', 'Rotates at midnight in Paris. Confirm the stop in Munchlax’s in-game Pokédex entry under Honey Tree.', 'パリ時間の0時に場所が変わります（日本時間は夏7時、冬8時）。出発前にゲーム内図鑑でゴンベの「あまいミツの木」を確認しましょう。') }}</p>
    <details v-if="nextDays.length">
      <summary>{{ t('未来三天与各地点最近的轮换日期', 'Next three days and the next visit to each location', '明日から3日間の予定と各地点の次回出現日') }}</summary>
      <p v-if="nextDays.length < 3" class="label">{{ t('轮换表即将到期，后续地点请查游戏图鉴。', 'The schedule ends soon. Check the in-game Pokédex for later dates.', 'もうすぐ予定表の最終日です。以降の場所はゲーム内図鑑で確認してください。') }}</p>
      <div v-for="spot in nextDays" :key="spot.date" class="visit full">
        <time :datetime="spot.date">{{ spot.date }}</time>
        <span>Ch.{{ spot.chapter }} · {{ t(spot.zh, spot.en, guideJa(spot.zh)) }}</span>
        <span>{{ cloakName(spot.cloak) }}</span>
      </div>
      <strong>{{ t('各地点下次出现', 'Next visit by location', '各地点の次回出現日') }}</strong>
      <div v-for="spot in visits" :key="spot.en" class="visit full">
        <time :datetime="spot.date">{{ spot.date }}</time>
        <span>Ch.{{ spot.chapter }} · {{ t(spot.zh, spot.en, guideJa(spot.zh)) }}
          <small v-if="allowsNaturalSun(spot) === false">{{ t('无自然大晴天', 'No natural Sunny weather', '自然のにほんばれなし') }}</small>
        </span>
        <span>{{ cloakName(spot.cloak) }}</span>
      </div>
    </details>
    <HoneyTreePool ref="pool" :visits="visits" />
  </div>
</template>

<style scoped>
.honey-schedule { font-size: var(--pc-fs-md); line-height: 1.55; scroll-margin-top: 132px; }
.itinerary { display: grid; gap: 16px 24px; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.today, .cloaks { display: grid; align-content: center; gap: 6px; min-width: 0; }
.today { justify-items: start; padding: 16px 20px; border: 1px solid var(--keyline); border-radius: var(--pc-r-md); background: linear-gradient(115deg, var(--tint), transparent); }
.today strong { font-size: var(--pc-fs-xl); line-height: 1.35; }
.label, .reset, .full small { display: block; color: var(--pc-muted); font-size: var(--pc-fs-sm); }
.honey-schedule a, .honey-schedule summary { color: var(--accent); font-weight: 700; }
.honey-schedule :is(button, summary, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.honey-schedule .reset { margin: 10px 0 0; font-size: var(--pc-fs-sm); line-height: 1.6; }
.visit { display: grid; align-items: center; grid-template-columns: 42% minmax(0, 1fr); gap: 6px; padding: 6px; border-bottom: 1px solid var(--pc-border); }
.visit.active { box-shadow: inset 3px 0 var(--accent); background: var(--tint); }
.visit a { display: grid; text-decoration: none; line-height: 1.5; }
.visit a:hover { text-decoration: underline; }
.visit a span { color: var(--vp-c-text-1); font-size: var(--pc-fs-sm); font-weight: 500; }
.visit.full { grid-template-columns: 1fr 1.5fr 1fr; min-height: 40px; }
.honey-schedule button { display: flex; align-items: center; gap: 4px; text-align: start; font-weight: 650; text-decoration: underline dotted; text-underline-offset: 4px; }
.honey-schedule button:hover { color: var(--accent); }
img { flex: none; image-rendering: pixelated; }
time { font-variant-numeric: tabular-nums; white-space: nowrap; }
summary { cursor: pointer; padding-block: 12px; }
details > strong { display: block; margin-block: 16px 4px; }
@media (max-width: 800px) {
  .itinerary { grid-template-columns: minmax(0, 1fr); }
  .today { padding: 12px 14px; }
  .visit.full { grid-template-columns: auto 1fr; gap: 0 12px; }
  .full > :first-child { grid-row: span 2; }
  .full > :last-child { grid-column: 2; color: var(--pc-muted); font-size: var(--pc-fs-sm); }
  .visit img { width: 36px; height: 36px; }
}
</style>
