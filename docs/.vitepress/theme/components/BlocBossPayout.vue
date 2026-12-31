<script setup lang="ts">
import { useLocale } from '../utils/i18n';

defineProps<{ label: string; runs: number; regular: number; rainbow: number }>();
const { t, tf } = useLocale();
const amount = (n: number) => Number(n.toFixed(4));
</script>

<template>
  <div class="payout">
    <div class="payout-heading">
      <strong>{{ label }}</strong>
      <span>{{ tf('{n} 场模拟均值', 'Avg. of {n} simulations', { n: runs }, 'シミュレーション{n}回の平均') }}</span>
    </div>
    <dl class="totals">
      <div>
        <dt>{{ t('每趟合计', 'Total per run', '1回の合計') }}</dt>
        <dd class="total-value">{{ amount(regular + rainbow) }}</dd>
      </div>
      <div>
        <dt>{{ t('普通方块', 'Regular', '通常ポロック') }}</dt>
        <dd class="regular">{{ amount(regular) }}</dd>
      </div>
      <div>
        <dt><i aria-hidden="true"></i>{{ t('虹色方块', 'Rainbow', 'にじいろポロック') }}</dt>
        <dd class="rainbow-value">{{ amount(rainbow) }}</dd>
      </div>
    </dl>
    <slot />
  </div>
</template>

<style scoped>
.payout {
  min-width: 0; border: 1px solid var(--keyline); border-radius: 8px; overflow: hidden;
  font-variant-numeric: tabular-nums; color: var(--vp-c-text-1); text-align: center;
}
.payout-heading {
  display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap;
  gap: 2px 8px; padding: 7px 12px; background: var(--tint); text-align: start;
}
.payout-heading strong { font-size: 15px; }
.payout-heading span, .totals dt { font-size: 13px; color: var(--vp-c-text-2); }
.totals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 10px 0; }
.totals div { display: flex; flex-direction: column; justify-content: space-between; gap: 3px; }
.totals div + div { border-inline-start: 1px solid var(--keyline); }
.totals dd { margin: 0; font-size: 21px; font-weight: 700; line-height: 1.2; }
.totals .total-value { color: var(--accent); }
.totals i {
  display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 4px;
  background: linear-gradient(135deg, #f06156, #f8cd4a, #47ad79, #4a8ee5, #cd63e4);
}
@container boss (max-width: 430px) {
  .totals dt:lang(ja) { text-wrap: balance; }
  .totals dd { font-size: 18px; }
}
</style>
