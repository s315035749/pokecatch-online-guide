<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import schedule from '../../data/honey-tree.json';
import { guideJa } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

const { t, tf, pokeName } = useLocale();
type Mode = 'base' | 'sun';
type Row = { id: number; weight: number; poolShare: number };
type Examples = Partial<Record<Mode, Record<number, number>>>;
// Old schedules still have the base pool, but no per-location examples.
const tree: {
  pool: typeof schedule.pool;
  pools?: Record<Mode, Row[]>;
  encounterPctByLocation?: Examples[];
} = schedule;
const mode = ref<Mode>('base');
const props = defineProps<{ visits: { en: string; date: string; today: boolean }[] }>();
const manual = ref<string | null>(null);
const today = computed(() => props.visits[0]?.en);
const selected = computed(() => manual.value ?? today.value ?? schedule.locations[0].en);
const locationIndex = computed(() => schedule.locations.findIndex(loc => loc.en === selected.value));
const visit = computed(() => props.visits.find(v => v.en === selected.value));
const picker = ref<HTMLSelectElement>();
function select(place?: string) {
  manual.value = !place || place === today.value ? null : place;
}
function preview(place?: string) {
  select(place);
  picker.value?.focus({ preventScroll: true });
}
defineExpose({ preview });
const location = computed(() => schedule.locations[locationIndex.value]);
const examples = computed(() => tree.encounterPctByLocation?.[locationIndex.value]);
const naturalSun = computed(() => location.value.allowedWeather?.day.includes('sun'));
const sunnyExample = computed(() => naturalSun.value && examples.value?.sun);
watch(locationIndex, () => { if (!sunnyExample.value) mode.value = 'base'; });
const pool = computed(() => {
  const rates = examples.value?.[mode.value];
  const rows = tree.pools?.[mode.value] ?? tree.pool.map(p => ({ id: p.id, poolShare: p.percent }));
  return rows.map(row => {
    const id = rates && row.id === 412 ? location.value.cloak : row.id;
    const rate = rates?.[id];
    return { id, percent: Number(row.poolShare.toFixed(2)), local: rate == null ? '—' : `${rate.toFixed(3)}%` };
  });
});
</script>

<template>
  <div id="honey-encounters" class="pool">
    <h2>{{ t('当地野生遭遇率', 'Local wild encounters', '現地の野生出現率') }}</h2>
    <template v-if="tree.pools && examples">
      <div class="controls">
        <label class="place">
          {{ t('蜜树地点', 'Tree location', 'あまいミツの木の場所') }}
          <select ref="picker" :value="selected" @change="select(($event.target as HTMLSelectElement).value)">
            <option v-for="loc in schedule.locations" :key="loc.en" :value="loc.en">
              Ch.{{ loc.chapter }} · {{ t(loc.zh, loc.en, guideJa(loc.zh)) }}
            </option>
          </select>
        </label>
        <div class="modes" role="group" :aria-label="t('当地天气示例', 'Local weather examples', '現地の天気の例')">
          <button type="button" :aria-pressed="mode === 'base'" @click="mode = 'base'">{{ t('常规', 'Regular', '通常') }}</button>
          <button type="button" :aria-pressed="mode === 'sun'" :disabled="!sunnyExample" @click="mode = 'sun'">{{ t('大晴天', 'Sunny', 'にほんばれ') }}</button>
        </div>
      </div>
      <div class="place-note">
        <span aria-live="polite">
          <b v-if="visit?.today">{{ t('今日预测', 'Today’s forecast', '今日の予想') }} · {{ visit.date }}</b>
          <b v-else-if="visit">{{ t('地点预览 · 下次轮到', 'Preview · next visit', '場所をプレビュー・次回') }} {{ visit.date }}</b>
          <b v-else>{{ t('仅预览 · 无可用轮换日期', 'Preview only · no scheduled date', 'プレビューのみ・日程なし') }}</b>
        </span>
        <button v-if="today && manual" type="button" @click="select()">{{ t('回到今日地点', 'Use today’s stop', '今日の場所に戻る') }}</button>
      </div>
      <p class="conditions" aria-live="polite">
        {{ mode === 'sun'
          ? t('假设当地白天为大晴天，无树果等加成。请在游戏内核对天气。', 'Assumes Sunny daytime weather without boosts. Check local weather in the game.', '昼のにほんばれで、きのみなどの効果がない場合です。実際の天気はゲーム内で確認してください。')
          : t('假设当地白天无特殊天气，无树果等加成。', 'Assumes daytime without special weather or boosts.', '昼で特殊な天気やきのみなどの効果がない場合です。') }}
        {{ t('看当地遭遇率判断每场遇到的机会，捕获另算。', 'Local rates are per wild encounter. Catch chances are separate.', '1戦ごとの出会いやすさは現地の出現率を参照してください。捕獲率は別です。') }}
        <strong v-if="naturalSun === false">{{ t('此处可轮到蜜树，但不会自然出现大晴天。', 'The tree can rotate here, but Sunny weather never occurs naturally.', 'ここにも木は出ますが、自然ににほんばれにはなりません。') }}</strong>
      </p>
    </template>
    <p v-else>{{ t('当前仅有常规蜜树占比，暂无地点遭遇率。', 'Only regular tree shares are available. Local encounter rates are unavailable.', '通常の木の内訳のみ表示しています。現地の出現率は未集計です。') }}</p>
    <div class="head" aria-hidden="true">
      <span>{{ t('宝可梦', 'Pokémon', 'ポケモン') }}</span>
      <span>{{ t('蜜树内占比', 'Tree share', '木の中での割合') }}</span>
      <span>{{ t('当地遭遇率', 'Local rate', '現地の出現率') }}</span>
    </div>
    <button v-for="mon in pool" :key="mon.id" class="entry" type="button" @click="openQuickDex(mon.id)"
      :aria-label="tf('查看{name}图鉴，蜜树内占比 {tree}%，当地单次遭遇率 {local}', 'View {name} in the Pokédex. Tree share: {tree}%. Local encounter rate: {local}.', { name: pokeName(mon.id), tree: mon.percent, local: mon.local }, '{name}の図鑑を見る。木の中での割合は{tree}%、現地での1戦あたりの出現率は{local}')">
      <img :src="pokemonSpriteUrl(mon.id)" alt="" width="48" height="48" />
      <span>{{ pokeName(mon.id) }}</span>
      <span class="track" aria-hidden="true"><span :style="{ width: `${mon.percent}%` }" /></span>
      <span class="estimate">{{ mon.percent }}%</span>
      <strong>{{ mon.local }}</strong>
    </button>
    <p v-if="mode === 'sun'" class="conditions">{{ t('晴天形态的樱花儿有独立的图鉴编号 #42101。', 'Sunshine Form Cherrim has its own Pokédex entry, #42101.', 'チェリム（ポジフォルム）は図鑑で別番号の #42101 です。') }}</p>
    <a href="#honey-schedule">↑ {{ t('查看今日地点和结草儿蓑衣', 'Check today’s location and Burmy cloak', '今日の場所とミノムッチのミノを見る') }}</a>
  </div>
</template>

<style scoped>
.pool { scroll-margin-top: 156px; font-variant-numeric: tabular-nums; }
.pool h2 { margin: 8px 0 12px !important; padding: 0; border: 0; font-size: var(--pc-fs-xl); }
.place-note { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 10px; }
.place-note button { min-height: 40px; color: var(--accent); font-weight: 700; text-decoration: underline; }
.controls, .place, .modes { display: flex; align-items: center; }
.controls { gap: 12px; flex-wrap: wrap; justify-content: space-between; }
.place { gap: 8px; min-width: 0; flex-wrap: wrap; }
.place select, .modes button {
  padding: 6px 12px; min-height: 40px; border: 1px solid var(--keyline);
  border-radius: 5px; background: var(--vp-c-bg); color: inherit; font: inherit; cursor: pointer;
}
.place select { max-width: 100%; appearance: auto; }
.modes button:first-child { border-radius: 5px 0 0 5px; }
.modes button:last-child { border-radius: 0 5px 5px 0; border-left: none; }
.modes button[aria-pressed="true"] { color: var(--accent); background: var(--tint); font-weight: 700; }
.modes button:disabled { color: var(--pc-muted); cursor: not-allowed; }
.pool .conditions { font-size: var(--pc-fs-sm); color: var(--pc-muted); margin: 6px 0 10px; line-height: 1.5; }
.conditions strong { display: block; }
.pool .head, .pool .entry {
  display: grid; width: 100%; grid-template-columns: 48px minmax(0, 9em) minmax(0, 1fr) 7em 8em; align-items: center;
  gap: 8px; padding-inline: 8px; text-align: start; font-size: var(--pc-fs-md); border-bottom: 1px solid var(--pc-border);
}
.pool .head { background: var(--tint); border-block: 1px solid var(--keyline); padding-block: 8px; font-weight: 700; }
.head span:first-child { grid-column: 1 / 4; }
.head span:not(:first-child), .pool strong, .estimate { text-align: end; }
.pool button:enabled:hover { background: var(--tint); }
.pool button:enabled:hover, .pool strong, .pool a { color: var(--accent); }
.pool a { display: inline-block; padding-top: 12px; font-weight: 650; }
.pool :is(button, select, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.pool img { image-rendering: pixelated; }
.track { height: 8px; background: var(--tint); box-shadow: inset 0 0 0 1px var(--keyline); }
.track span { display: block; height: 100%; background: var(--accent); }
@media (max-width: 620px) {
  .pool .head, .pool .entry { grid-template-columns: 36px minmax(0, 1fr) 21% 27%; gap: 4px; padding-inline: 4px; overflow-wrap: anywhere; }
  .pool .head { font-size: var(--pc-fs-sm); line-height: 1.35; }
  .head span:first-child { grid-column: 1 / 3; }
  .pool .entry { min-height: 50px; }
  .pool img { width: 36px; height: 36px; }
  .track { display: none; }
}
</style>
