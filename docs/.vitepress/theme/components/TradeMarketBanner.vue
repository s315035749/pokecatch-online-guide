<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, unref } from 'vue';
import { useData, withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';
import { marketMoodsJa } from '../utils/ja-home.mjs';
import { HOUR, countdown, marketWindow, watchMarketClock } from '../utils/homeMarket.mjs';
type TradeSource = typeof import('../../../../shared/trade-market.mjs');

const { t, tf, isJa, localePath } = useLocale();
const { theme } = useData();
// During the separate guide rollout only link to a page published in this locale.
const guideLink = computed(() => {
  const path = localePath('/reference/trade-market');
  const groups = theme.value.sidebar;
  const published = Array.isArray(groups) && groups.some(group =>
    group.items?.some((item: { link?: string }) => item.link === path));
  return withBase(published ? path : localePath('/reference/secrets#world-trade'));
});
const source = shallowRef<TradeSource | null>(null);
const loading = ref(true);
const now = ref<number | null>(null);
const expanded = ref(false);
const hour = computed(() => now.value === null ? null : Math.floor(now.value / HOUR) * HOUR);
const market = computed(() => hour.value === null ? null : marketWindow(hour.value, source.value));
const current = computed(() => market.value?.current);
const labels = computed(() => [t('市场冷清', 'Quiet market', '静かなマーケット'), t('市场平稳', 'Steady market', 'いつものマーケット'),
  t('市场活跃', 'Busy market', 'にぎやかなマーケット'), t('市场火爆', 'Market rush', '大にぎわいのマーケット')]);
const jumpLabel = computed(() => {
  const slot = current.value;
  if (!slot) return;
  return unref(isJa) ? '市場：' + marketMoodsJa[slot.key] : labels.value[slot.index];
});
defineExpose({ jumpLabel });
const tips = computed(() => [
  t('低需求挂单可能来不及判定，建议等活跃时段。', 'Low-demand listings may expire before the first check. Wait for a busier hour.', '需要が少ないと初回判定が期限に間に合わないことがあります。にぎやかな時間帯を待ちましょう。'),
  t('先查交换需求，再决定送出哪只。', 'Check demand before choosing which Pokémon to offer.', '需要を調べてから、交換に出すポケモンを選びましょう。'),
  t('先看异色报价，有需求的交换可趁早挂单。', 'Check Shiny offers and list pairs in demand early.', '色違いの交換募集を確認し、需要のある組み合わせは早めに出品しましょう。'),
  t('先接合适的异色报价，再用剩余额度挂单。', 'Take good Shiny offers first, then list with your remaining quota.', '希望に合う色違いの募集に応じてから、残りの回数で出品しましょう。')
]);
const highlights = computed(() => [
  { label: t('下次活跃', 'Next busy hour', '次の「にぎやか」'), slot: market.value?.busy, level: 2 },
  { label: t('下次火爆', 'Next rush', '次の「大にぎわい」'), slot: market.value?.rush, level: 3 }
]);
const clock = computed(() => new Intl.DateTimeFormat(t('zh-CN', 'en-GB', 'ja-JP'), {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
}));
function localTime(ms: number) {
  const date = new Date(ms);
  const time = clock.value.format(date);
  const day = new Date(hour.value!);
  return date.toDateString() === day.toDateString() ? time : `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}
function remaining(ms: number) { return countdown(ms, now.value!); }
let stop: (() => void) | undefined;
onMounted(async () => {
  stop = watchMarketClock(window, document, (ms: number) => { now.value = ms; });
  try {
    source.value = await import('../../../../shared/trade-market.mjs');
  } catch {
    // Keep the rest of the homepage usable if the rules chunk is unavailable.
    source.value = null;
  } finally {
    loading.value = false;
  }
});
onUnmounted(() => stop?.());
</script>

<template>
  <section class="trade-market" aria-labelledby="trade-market-title">
    <div class="market-header">
      <h2 id="trade-market-title" tabindex="-1">{{ t('交易市场行情', 'Trade market', 'マーケットの状況') }}<FeatureVersion feature="home/market" :label="t('交易市场行情', 'Trade market', 'マーケットの状況')"/></h2>
      <a :href="guideLink">
        {{ t('查交换需求与规则', 'Check demand and rules', '交換の需要とルールを見る') }}<span class="vpi-arrow-right" aria-hidden="true" />
      </a>
    </div>
    <template v-if="market && current">
      <div class="market-state" :data-level="current.index">
        <div class="market-lead" role="status">
          <strong><span class="signal" aria-hidden="true"><i v-for="n in 4" :key="n" :class="{ lit: n <= current.index + 1 }" /></span>{{ labels[current.index] }}</strong>
          <b v-if="current.isGolden" class="gold">{{ t('限时黄金时段', 'Limited golden hour', '期間限定ゴールデンタイム') }}</b>
          <span>{{ tips[current.index] }}</span>
        </div>
        <div class="rates">
          <span>{{ t('可接受异色报价判定', 'Eligible Shiny offer check', '応じられる色違い募集の生成判定') }} <b>×{{ current.acceptMultiplier }}</b></span>
          <span>{{ t('挂单判定速度', 'Listing check speed', '出品の判定速度') }} <b>×{{ current.speedMultiplier }}</b></span>
        </div>
      </div>
      <div class="market-actions">
        <div role="timer">{{ t('距更新', 'Updates in', '更新まで') }} <b>{{ remaining(current.endsAtMs) }}</b></div>
        <div>{{ t('本地时间', 'Local time', '端末の時刻') }} <time :datetime="new Date(current.endsAtMs).toISOString()">{{ localTime(current.endsAtMs) }}</time></div>
        <div v-if="market.future.length" class="market-next" :data-level="market.future[0].index">
          {{ t('下小时预计', 'Forecast', '次の1時間') }} <strong>{{ isJa ? marketMoodsJa[market.future[0].key] : labels[market.future[0].index] }}</strong>
        </div>
        <button v-if="market.future.length" type="button" aria-controls="market-outlook" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ expanded ? t('收起行情', 'Hide outlook', '予想を閉じる') : t('未来 24 小时', 'Next 24 hours', '今後24時間') }}
          <span class="vpi-chevron-down" aria-hidden="true" />
        </button>
      </div>
      <div v-if="market.future.length" v-show="expanded" id="market-outlook">
        <div class="highlights">
          <div v-for="item in highlights" :key="item.level" :data-level="item.level">
            <strong>{{ item.label }}</strong>
            <template v-if="item.slot">
              <time :datetime="new Date(item.slot.startsAtMs).toISOString()">{{ localTime(item.slot.startsAtMs) }}</time>
              <span>{{ t('还需', 'in', 'あと') }} {{ remaining(item.slot.startsAtMs) }}</span>
            </template>
            <span v-else>{{ t('24 小时内暂无', 'None in the next 24 h', '24時間以内はなし') }}</span>
          </div>
        </div>
        <p>{{ tf('按客户端 v{version} 规则推算，时间为本地时间。临时活动以官方公告为准。', 'Based on client v{version} rules, in local time. Check official announcements for special events.', { version: current.version }, 'クライアント v{version} のルールに基づく予想です。時刻は端末の現地時間です。臨時イベントは公式のお知らせをご確認ください。') }}</p>
        <ol :aria-label="t('未来 24 小时行情', 'Hourly market outlook', '今後24時間のマーケット予想')">
          <li v-for="slot in market.future" :key="slot.startsAtMs" :data-level="slot.index">
            <time :datetime="new Date(slot.startsAtMs).toISOString()">{{ localTime(slot.startsAtMs) }}</time>
            <b>{{ isJa ? marketMoodsJa[slot.key] : labels[slot.index] }}</b>
            <small v-if="slot.isGolden">{{ t('限时黄金时段', 'Golden hour', 'ゴールデンタイム') }}</small>
          </li>
        </ol>
        <p>{{ t('倍率仅用于判定，不代表成交率或最终收益。', 'These multipliers apply to checks only, not trade success rates or payouts.', '倍率は判定にのみ適用されます。交換の成立率や最終的な報酬を示すものではありません。') }}</p>
      </div>
    </template>
    <div v-else class="market-wait" role="status">
      {{ loading || now === null ? t('正在读取行情…', 'Loading market…', 'マーケットの状況を読み込み中…') : t('行情暂不可用，请查看游戏内市场。', 'Market unavailable. Check the in-game board.', 'マーケットの状況を取得できません。ゲーム内でご確認ください。') }}
    </div>
  </section>
</template>

<style scoped>
.trade-market { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 12px 30px; }
.market-header, .market-actions { display: flex; flex-direction: column; align-items: flex-start; }
.market-header a, .market-actions button { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; min-height: 32px; color: var(--home-accent); }
.market-header a:hover, .market-actions button:hover { text-decoration: underline; }
.market-header a { margin-top: 4px; }
.market-actions { text-align: right; align-items: flex-end; color: var(--pc-muted); font-size: var(--pc-fs-xs); }
.market-actions b, .market-actions time { color: var(--vp-c-text-1); font-weight: 700; }
.market-actions b { font-size: 16px; }
.market-actions button { margin-top: 2px; }
[aria-expanded="true"] .vpi-chevron-down { transform: rotate(180deg); }
[data-level="0"] { --tone: #315a9a; }
[data-level="1"] { --tone: #5a5474; }
[data-level="2"] { --tone: #067056; }
[data-level="3"] { --tone: #b23b13; }
:global(.dark .trade-market [data-level="0"]) { --tone: #92bdff; }
:global(.dark .trade-market [data-level="1"]) { --tone: #c0b9e6; }
:global(.dark .trade-market [data-level="2"]) { --tone: #63e5bb; }
:global(.dark .trade-market [data-level="3"]) { --tone: #ffac76; }
.market-state { min-width: 0; }
.market-lead, .rates, .highlights, .highlights > div { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 12px; }
.market-lead strong { display: inline-flex; align-items: center; gap: 8px; color: var(--tone); font-size: 20px; font-weight: 900; }
.signal { display: inline-flex; align-items: end; height: 20px; gap: 2px; }
.signal i { width: 4px; background: var(--tone); opacity: .2; height: 5px; }
.signal i:nth-child(2) { height: 10px; }
.signal i:nth-child(3) { height: 15px; }
.signal i:nth-child(4) { height: 20px; }
.signal .lit { opacity: 1; }
.rates { margin-top: 7px; gap: 2px 18px; font-size: var(--pc-fs-xs); color: var(--pc-muted); }
.rates b { font-size: 15px; color: var(--vp-c-text-1); }
.market-wait { grid-column: 2 / -1; color: var(--pc-muted); }
#market-outlook { grid-column: 1 / -1; }
.highlights { gap: 8px 28px; }
.market-next strong, .highlights strong, li b, .gold, li small { color: var(--tone); }
.highlights time { font-weight: 700; }
.highlights span, p { color: var(--pc-muted); font-size: var(--pc-fs-xs); }
p { margin: 8px 0 0; }
ol { list-style: none; padding: 0; margin: 12px 0 0; display: grid; gap: 6px; grid-template-columns: repeat(auto-fit, minmax(102px,1fr)); }
li { display: flex; flex-direction: column; align-items: center; padding: 6px 2px; border-radius: 5px; border-top: 3px solid var(--tone); background: color-mix(in srgb, var(--tone) 8%, var(--vp-c-bg)); font-size: var(--pc-fs-xs); }
@media (min-width: 1160px) { ol { grid-template-columns: repeat(8, minmax(0, 1fr)); } }
@media (max-width: 1159px) {
  .trade-market { grid-template-columns: minmax(0,1fr) auto; column-gap: 16px; }
  .market-header { grid-column: 1 / -1; flex-flow: row wrap; align-items: center; gap: 3px 14px; justify-content: space-between; }
  .market-wait { grid-column: 1 / -1; }
}
@media (max-width: 720px) {
  .trade-market { grid-template-columns: minmax(0,1fr); gap: 8px; }
  .market-header a { font-size: 13px; margin: 0; }
  .market-lead { gap: 2px 10px; }
  .market-lead strong { font-size: 18px; }
  .rates { margin-top: 4px; gap: 0 12px; }
  .market-actions { display: grid; grid-template-columns: 1fr auto; text-align: left; align-items: center; }
  .market-actions button { grid-column: 2; grid-row: 1 / 4; min-height: 44px; }
  .highlights { gap: 4px; }
  .highlights > div { gap: 2px 8px; width: 100%; }
  ol { grid-template-columns: repeat(auto-fit, minmax(min(96px, 100%),1fr)); gap: 4px; }
}
</style>
