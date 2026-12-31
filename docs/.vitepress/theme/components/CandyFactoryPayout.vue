<script setup lang="ts">
import { useLocale } from '../utils/i18n';
import CandyRewardLabel, { candyKinds } from './CandyRewardLabel.vue';

defineProps<{
  candy: { rare: number; xl: number; big: number };
  floors: number;
  runs: number;
  historical?: boolean;
  days?: number;
}>();

const { t, tf } = useLocale();
const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
</script>

<template>
  <div class="factory-yield">
    <div class="heading">
      <b>{{ historical ? t('每日两趟估算', 'Two-run daily estimate', '1日2回分の推定獲得数') : days
        ? t('每日两趟平均实收', 'Daily average over two runs', '1日2回分の平均獲得数') : t('每趟预计实收', 'Expected per run', '1回あたりの予想獲得数') }}</b>
      <span>{{ historical
        ? tf('历史样本 · {n} 趟', 'Historical sample · {n} runs', { n: amount.format(runs) }, '過去の記録 · {n}回')
        : days ? tf('{days} 天 · {n} 趟', '{days} days · {n} runs', { days, n: runs }, '{days}日間 · {n}回')
        : tf('模拟 {n} 场', '{n} simulated runs', { n: amount.format(runs) }, 'シミュレーション{n}回') }}</span>
      <slot />
    </div>
    <dl class="metrics">
      <div v-for="kind in candyKinds" :key="kind">
        <dt><CandyRewardLabel :kind="kind" /></dt>
        <dd><strong :data-reward="kind">{{ amount.format(candy[kind]) }}</strong></dd>
      </div>
      <div class="floors">
        <dt>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 20h6v-5h6v-5h6V4M4 12l8-8M5 4h7v7" />
          </svg>
          <span>{{ days || historical ? t('每趟平均通过', 'Floors per run', '平均クリア階数/回') : t('平均通过', 'Average clear', '平均クリア階数') }}</span>
        </dt>
        <dd><strong>{{ amount.format(floors) }}</strong>{{ t('层', 'floors', '階') }}</dd>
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
.metrics > div {
  --candy-size: clamp(40px, 5cqi, 52px);
  display: flex; justify-content: center; align-items: center; gap: 6px;
}
.metrics > div + div { border-left: 1px solid var(--keyline); }
.metrics .floors {
  display: grid; grid-template-columns: var(--candy-size) auto; gap: 2px 8px;
}
.floors dt { display: contents; }
.metrics svg { grid-row: 1 / 3; justify-self: center; color: var(--accent); width: 60%; height: auto; }
.metrics dd { margin: 0; font-size: 13px; line-height: 1.25; white-space: nowrap; }
.floors strong { margin-right: 4px; }
.metrics strong { font-size: clamp(19px, 2.5cqi, 23px); letter-spacing: -.025em; }
.metrics div:first-child strong, .metrics div:last-child strong { color: var(--accent); }
@container factory-yield (max-width: 720px) {
  .metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 0; padding: 8px 0 0; }
  .metrics > div { flex-direction: column; gap: 0; }
  .metrics dt, .metrics dd { font-size: 12px; }
  .metrics strong { font-size: clamp(17px, 6cqi, 21px); }
  .metrics .floors {
    display: flex; grid-column: 1 / -1; flex-direction: row; gap: 6px; align-items: baseline;
    border-left: 0; border-top: 1px solid var(--keyline); padding: 6px;
  }
  .metrics svg { width: 17px; }
  .metrics .floors strong { font-size: 16px; }
}
</style>
