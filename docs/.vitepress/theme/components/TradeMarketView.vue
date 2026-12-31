<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';
import { marketMoodsJa } from '../utils/ja-home.mjs';
import {
  getTradeMarket, TRADE_MARKET_BUILD, TRADE_MARKET_TIERS, TRADE_MARKET_VERSION
} from '../../../../shared/trade-market.mjs';
import TradeMarketDemand from './TradeMarketDemand.vue';
import TradeMarketRules from './TradeMarketRules.vue';

const { t, localePath } = useLocale();
// Same regional multiplier of 1 as the reference fee table.
const fees = computed(() => [
  { label: t('普通', 'Common', 'よくいる'), regular: 15000, shiny: 75000, limit: '2–5' },
  { label: t('罕见', 'Uncommon', 'ややめずらしい'), regular: 60000, shiny: 300000, limit: '2' },
  { label: t('稀有', 'Rare', 'めずらしい'), regular: 225000, shiny: 1125000, limit: '1' }
]);
const moods = computed(() => ({
  quiet: t('市场冷清', 'Quiet', marketMoodsJa.quiet), normal: t('市场平稳', 'Steady', marketMoodsJa.normal),
  busy: t('市场活跃', 'Busy', marketMoodsJa.busy), rush: t('市场火爆', 'Booming', marketMoodsJa.rush)
}));
const strategy = computed(() => ({
  quiet: t('先检查送出方的价值。需求低时，首次判定可能赶不上截止时间。', 'Check the value of your offer first. Low demand can push the first check past the cutoff.', 'まずは出すポケモンの価値を確認しましょう。需要が少ないと初回判定が期限に間に合わないことがあります。'),
  normal: t('用平稳行情比较两种报价。想缩短等待，可以换一只价值更高的宝可梦送出。', 'Compare pairs at standard speed. Offer a more valuable Pokémon to shorten the wait.', '標準の速度で組み合わせを比較できます。価値の高いポケモンを出すと待ち時間が短くなります。'),
  busy: t('适合发布有需求的挂单。尽早发布，让首次等待按活跃档计速。', 'Post moderate-demand offers while the market is busy to shorten the first wait.', '需要のある組み合わせを出品するチャンスです。今のうちに出品すると、最初の待ち時間が短くなります。'),
  rush: t('先看能直接接受的系统报价，再用剩余额度挂单。没人想要的组合仍不会成交。', 'Check available system offers first, then post with spare quota. No-demand pairs still cannot sell.', 'まずはすぐに応じられるシステムの募集を確認し、残りの回数で出品しましょう。需要がない組み合わせは成立しません。')
}));

// Keep the prerendered page time-neutral. Re-read the clock after a suspended tab resumes.
const now = ref(null);
const market = computed(() => {
  if (now.value === null) return null;
  try { return getTradeMarket(now.value); }
  catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return null;
    throw error;
  }
});
const next = computed(() => {
  if (!market.value) return null;
  try { return getTradeMarket(market.value.endsAtMs); }
  catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
});
const pad = n => String(n).padStart(2, '0');
const countdown = computed(() => {
  const seconds = Math.ceil(market.value.remainingMs / 1000);
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
});
const tick = () => { now.value = Date.now(); };
let timer;
onMounted(() => {
  tick();
  timer = setInterval(tick, 1000);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
});
onUnmounted(() => {
  clearInterval(timer);
  document.removeEventListener('visibilitychange', tick);
  window.removeEventListener('pageshow', tick);
});
</script>

<template>
  <div class="trade-market">
    <section class="pc-panel ticker" :aria-label="t('当前市场行情', 'Current market', '現在のマーケット')">
      <div class="line">
        <strong class="mood">{{ market ? moods[market.key] : t('当前市场行情', 'Current market', '現在のマーケット') }}</strong>
        <template v-if="market">
          <div class="change">
            {{ t('下次更新', 'Next update', '次の更新') }} {{ new Date(market.endsAtMs).toISOString().slice(11, 16) }} UTC<template v-if="next"> · {{ moods[next.key] }}</template>
            <span role="timer" :aria-label="t('剩余分秒', 'Minutes and seconds left', '残り時間（分・秒）')">{{ countdown }}</span>
          </div>
        </template>
      </div>
      <template v-if="market">
        <div class="rates">
          <span>{{ t('异色挂单速度', 'Shiny listing speed', '色違い出品の判定速度') }} <b>×{{ market.speedMultiplier }}</b></span>
          <span>{{ t('系统异色报价判定', 'Shiny offer check', 'システムの色違い募集の生成判定') }} <b>×{{ market.acceptMultiplier }}</b></span>
        </div>
        <p v-if="market.isGolden"><strong>{{ t('限时黄金时段', 'One-time golden hour', '期間限定ゴールデンタイム') }}</strong></p>
      </template>
      <p v-else-if="now !== null" role="alert">{{ t('无法读取行情。请检查设备时间后刷新。', 'Market unavailable. Check the device clock and reload.', 'マーケットの状況を取得できません。端末の時刻を確認して再読み込みしてください。') }}</p>
    </section>

    <TradeMarketDemand :now="market ? now : null" :moods="moods" :fees="fees" />
    <details>
      <summary>{{ t('比较四档行情与交换策略', 'Compare market conditions and strategies', 'マーケットの4段階と交換のコツを比較する') }}</summary>
      <p class="meta">{{ t('市场规则预览', 'Market rules preview', 'マーケットのルール') }} {{ TRADE_MARKET_VERSION }} · {{ TRADE_MARKET_BUILD }}</p>
      <div v-for="tier in TRADE_MARKET_TIERS" :key="tier.key" class="tier" :aria-current="market?.key === tier.key ? 'true' : undefined">
        <div>
          <b>{{ moods[tier.key] }}</b> · {{ t('权重', 'Weight', '重み') }} {{ Math.round(tier.weight * 100) }}%
          <div class="meta">{{ t('系统判定', 'System check', 'システム判定') }} ×{{ tier.acceptMultiplier }} · {{ t('挂单速度', 'Speed', '出品の判定速度') }} ×{{ tier.speedMultiplier }}</div>
        </div>
        <span>{{ strategy[tier.key] }}</span>
      </div>
      <p>{{ t('所有玩家共享行情，每个 UTC 整点更新，可能连续同档。黄金时段只在 2026 年 12 月 19 日 15:00–16:00 UTC 生效。', 'Everyone shares the same market. It updates on the UTC hour and can repeat. The one-time golden hour ran from 15:00 to 16:00 UTC on 19 December 2026.', 'マーケットの状況は全プレイヤー共通です。UTCの毎正時に更新され、同じ状態が続くこともあります。ゴールデンタイムは2026年12月19日 15:00～16:00（UTC）の1時間限定です。') }}</p>
    </details>
    <TradeMarketRules :fees="fees" />
    <p class="collection">
      {{ t('想按进化路线补齐异色图鉴？', 'Want to fill your Shiny Dex through evolution?', '進化で色違い図鑑を埋めるには？') }}
      <a :href="withBase(localePath('/guide/shiny-trade'))">{{ t('查看交换异色', 'Open Shiny Trades', '色違い交換ガイドを見る') }}</a>
    </p>
  </div>
</template>

<style scoped>
.trade-market {
  container-type: inline-size;
  font-size: var(--pc-fs-md);
  font-variant-numeric: tabular-nums;
  line-height: 1.6;
  overflow-wrap: anywhere;
  --trade-accent: var(--accent, var(--vp-c-brand-1));
  --trade-line: var(--keyline, var(--pc-border));
  --trade-tint: var(--tint, var(--vp-c-brand-soft));
}
.trade-market :deep(p) { margin: 8px 0; line-height: inherit; font-size: inherit; }
.trade-market :deep(h2) { font-size: var(--pc-fs-xl); margin: 28px 0 12px; border: 0; padding: 0; line-height: 1.4; }
.trade-market :deep(details) { padding: 0; border-top: 1px solid var(--trade-line); margin: 0; }
.trade-market :deep(summary) { cursor: pointer; padding-block: 11px; color: var(--trade-accent); font-weight: 700; }
.trade-market :deep(:focus-visible) { outline: 2px solid var(--trade-accent); outline-offset: 2px; }
.trade-market :deep(.meta) { font-size: var(--pc-fs-sm); color: var(--pc-muted); }
.ticker.pc-panel { margin: 0; padding: 12px 18px; border-color: var(--trade-line); background: linear-gradient(110deg, var(--trade-tint), transparent 78%), var(--pc-surface); }
.line, .rates, .change { display: flex; gap: 6px 18px; flex-wrap: wrap; align-items: center; }
.line { justify-content: space-between; }
.mood, [role=timer] { color: var(--trade-accent); font-size: var(--pc-fs-xl); font-weight: 800; }
.rates { margin: 4px 0 0; }
.change { gap: 2px 10px; }
.tier { display: grid; grid-template-columns: minmax(175px, 34%) 1fr; gap: 4px 12px; padding: 10px 0; border-top: 1px solid var(--pc-border); align-items: center; }
.tier[aria-current] b { color: var(--trade-accent); text-decoration: underline; text-underline-offset: 3px; }
.trade-market .collection { margin-top: 20px; }
@container (max-width: 530px) {
  .ticker.pc-panel { padding: 10px 12px; }
  .tier { grid-template-columns: 1fr; }
  .rates { gap: 2px 10px; font-size: var(--pc-fs-sm); }
  .change { font-size: var(--pc-fs-sm); gap: 2px 6px; }
  .trade-market :deep(h2) { margin-top: 16px; }
  .mood, [role=timer] { font-size: var(--pc-fs-lg); }
}
</style>
