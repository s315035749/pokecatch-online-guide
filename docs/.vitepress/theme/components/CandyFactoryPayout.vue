<script setup lang="ts">
import { useLocale } from '../utils/i18n';

const props = defineProps<{
  candy: { rare: number; xl: number; big: number };
  floors: number;
  runs: number;
  historical?: boolean;
  days?: number;
}>();

const { t, tf } = useLocale();
const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: props.historical || props.days ? 2 : 4 });
const average = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
</script>

<template>
  <div class="factory-yield">
    <div class="heading">
      <b>{{ historical ? t('每日两趟估算', 'Two-run daily estimate') : days
        ? t('每日两趟平均实收', 'Daily average over two runs') : t('每趟预计实收', 'Expected per run') }}</b>
      <span>{{ historical
        ? tf('历史样本 · {n} 趟', 'Historical sample · {n} runs', { n: amount.format(runs) })
        : days ? tf('{days} 天 · {n} 趟', '{days} days · {n} runs', { days, n: runs })
        : tf('模拟 {n} 场', '{n} simulated runs', { n: amount.format(runs) }) }}</span>
      <slot />
    </div>
    <dl class="metrics">
      <div>
        <dt>{{ t('神奇糖果', 'Rare Candy') }}</dt>
        <dd><strong data-reward="rare">{{ amount.format(candy.rare) }}</strong>{{ t('颗', '') }}</dd>
      </div>
      <div>
        <dt>{{ t('XL 经验糖', 'XL Exp. Candy') }}</dt>
        <dd><strong data-reward="xl">{{ amount.format(candy.xl) }}</strong>{{ t('颗', '') }}</dd>
      </div>
      <div>
        <dt>{{ t('特大经验糖', 'Mega XL Exp. Candy') }}</dt>
        <dd><strong data-reward="big">{{ amount.format(candy.big) }}</strong>{{ t('颗', '') }}</dd>
      </div>
      <div>
        <dt>{{ days || historical ? t('每趟平均通过', 'Floors per run') : t('平均通过', 'Average clear') }}</dt>
        <dd><strong>{{ average.format(floors) }}</strong>{{ t('层', 'floors') }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.factory-yield {
  container: factory-yield / inline-size;
  margin: 12px 0 16px;
  font-variant-numeric: tabular-nums;
}
.heading { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 6px; }
.heading b { font-size: 16px; }
.heading span, .metrics dt { font-size: 13px; color: var(--vp-c-text-2); }
.metrics {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0; padding: 12px 0; background: var(--tint);
  border: 1px solid var(--keyline); border-radius: 8px;
}
.metrics > div { display: flex; flex-direction: column; justify-content: flex-end; padding-inline: clamp(10px, 2cqi, 20px); }
.metrics > div + div { border-left: 1px solid var(--keyline); }
.metrics dd { margin: 3px 0 0; font-size: 13px; line-height: 1.25; }
.metrics strong { margin-right: 4px; font-size: 23px; letter-spacing: -.025em; }
.metrics div:first-child strong, .metrics div:last-child strong { color: var(--accent); }
@container factory-yield (max-width: 620px) {
  .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 0; }
  .metrics > div { padding-block: 9px; }
  .metrics > div:nth-child(odd) { border-left: none; }
  .metrics > div:nth-child(n+3) { border-top: 1px solid var(--keyline); }
  .metrics strong { font-size: 20px; }
  .metrics dd { white-space: nowrap; }
}
</style>
