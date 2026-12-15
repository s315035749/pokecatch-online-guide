<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';
import megaGuide from '../../data/mega-guide.json';
import meta from '../../data/meta.json';
import { parisDay } from '../utils/honeyTree';
import { useLocale } from '../utils/i18n';
import { legendaryRaidSchedule, raidCountdown } from '../utils/legendaryRaidSchedule';
import { pokemonSpriteUrl } from '../utils/sprite';
import { getTypeTextColor } from '../utils/typeColor';

const { t, tf, typeName, localePath } = useLocale();
const types: Record<string, { color: string }> = meta.types;
const scene = `url(${withBase('/home/moon.png')})`;
const expanded = ref(false);
const now = ref<number | null>(null);
const today = computed(() => now.value === null ? null : parisDay(new Date(now.value)));
const schedule = computed(() => today.value === null ? null : legendaryRaidSchedule(
  megaGuide.legendRaids, megaGuide.mechanics.firstRaidDate, today.value
));
const featured = computed(() => schedule.value?.weeks[0]);
const countdown = computed(() => schedule.value && now.value !== null
  ? raidCountdown(schedule.value.deadline, now.value) : null);
const status = computed(() => schedule.value?.active ? t('进行中', 'Open now') : t('下一期', 'Up next'));

function raidLink(id: number) {
  return withBase(localePath(`/guide/legendary-challenges?mode=mega-raid&boss=${id}`));
}

let timer: number;
function refresh() {
  window.clearTimeout(timer);
  now.value = Date.now();
  timer = window.setTimeout(refresh, 1000 - now.value % 1000);
}
onMounted(() => {
  refresh();
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
});
onUnmounted(() => {
  window.clearTimeout(timer);
  document.removeEventListener('visibilitychange', refresh);
  window.removeEventListener('pageshow', refresh);
});
</script>

<template>
  <section class="legend-raids" aria-labelledby="legend-raid-title">
    <div class="legend-intro">
      <h2 id="legend-raid-title">{{ t('传说超级团体战', 'Legendary Mega Raids') }}</h2>
      <div>{{ t('巴黎时间 · 周二 00:00 至周三 00:00', 'Paris time · Tue 00:00 to Wed 00:00') }}</div>
      <div>{{ t('客户端预测，实际首领以游戏内为准。', 'Client forecast. The live server determines the boss.') }}</div>
    </div>
    <template v-if="schedule && featured && countdown">
      <a class="legend-boss" :href="raidLink(featured.boss.foeId)">
        <span class="legend-scene" :style="{ backgroundImage: scene }">
          <img :src="pokemonSpriteUrl(featured.boss.foeId)" width="96" height="96" alt="" />
        </span>
        <span class="legend-info">
          <span class="legend-date">
            <b>{{ status }}</b>
            <time :datetime="featured.date">{{ featured.date }}</time>
          </span>
          <strong>{{ t(featured.boss.nameZh, featured.boss.nameEn) }} <span class="vpi-arrow-right" aria-hidden="true" /></strong>
          <span class="legend-types">
            <span v-for="key in featured.boss.types" :key="key" class="pc-type-pill" :data-type="key"
              :style="{ backgroundColor: types[key].color, color: getTypeTextColor(key) }">{{ typeName(key) }}</span>
          </span>
        </span>
      </a>
      <div class="legend-actions">
        <div class="legend-clock" role="timer">
          {{ schedule.active ? t('距结束', 'Ends in') : t('距开放', 'Starts in') }}
          <strong><template v-if="countdown.days">{{ tf('{n} 天 ', '{n}d ', { n: countdown.days }) }}</template>{{ countdown.time }}</strong>
        </div>
        <button type="button" :aria-expanded="expanded" aria-controls="legend-rotation" @click="expanded = !expanded">
          {{ expanded ? t('收起轮换', 'Hide rotation') : t('查看 8 周轮换', '8-week rotation') }}
          <span class="vpi-chevron-down" aria-hidden="true" />
        </button>
      </div>
      <ol v-show="expanded" id="legend-rotation" :aria-label="t('8 周轮换预测', '8-week forecast')">
        <li v-for="({ boss, date }, i) in schedule.weeks" :key="date">
          <a :href="raidLink(boss.foeId)" :aria-current="i === 0 ? 'true' : undefined">
            <img :src="pokemonSpriteUrl(boss.foeId)" width="56" height="56" alt="" loading="lazy" />
            <span>
              <span class="legend-date"><b v-if="i === 0">{{ status }}</b><time :datetime="date">{{ date }}</time></span>
              <strong>{{ t(boss.nameZh, boss.nameEn) }}</strong>
            </span>
          </a>
        </li>
      </ol>
    </template>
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
.legend-boss, .legend-types, .legend-date, .legend-actions button, li a {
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
.legend-info .vpi-arrow-right { font-size: 14px; color: var(--home-accent); }
.legend-types, .legend-date { flex-wrap: wrap; }
.legend-date { font-size: var(--pc-fs-xs); }
.legend-date b, a:hover strong, .legend-actions button { color: var(--home-accent); }
.legend-actions { display: grid; justify-items: end; }
.legend-clock strong { color: var(--vp-c-text-1); margin-inline-start: 4px; white-space: nowrap; }
.legend-actions button { min-height: 40px; font-weight: 700; }
.legend-actions button:hover { text-decoration: underline; }
[aria-expanded='true'] .vpi-chevron-down { transform: rotate(180deg); }
ol {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  padding: 0;
  margin: 0;
  list-style: none;
}
li a {
  height: 100%;
  padding: 6px 8px;
  border: 1px solid var(--pc-border);
  border-radius: 6px;
}
li img { flex: none; }
li a:hover, li a[aria-current] {
  background: var(--vp-c-brand-soft);
  border-color: var(--home-accent);
}
li a[aria-current] { box-shadow: inset 3px 0 var(--home-accent); }
@media (max-width: 1020px) {
  .legend-raids { grid-template-columns: minmax(0, 1fr) auto; gap: 12px; }
  .legend-intro { grid-column: 1 / -1; }
  ol { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 640px) {
  .legend-raids { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .legend-boss { gap: 12px; }
  .legend-scene { width: 104px; }
  .legend-info strong { font-size: 18px; }
  .legend-actions { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; }
  .legend-clock { font-size: var(--pc-fs-xs); }
}
@media (max-width: 500px) {
  ol { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  li a { padding-block: 2px; }
}
</style>
