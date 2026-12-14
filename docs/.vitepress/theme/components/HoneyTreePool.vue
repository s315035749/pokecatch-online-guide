<script setup lang="ts">
import schedule from '../../data/honey-tree.json';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

const { t, tf, pokeName } = useLocale();
const pool = schedule.pool.map(mon => ({
  ...mon,
  localShare: Number((schedule.share * mon.percent).toFixed(2))
}));
</script>

<template>
  <div id="honey-encounters" class="pool">
    <p>{{ tf(
      '甜甜蜜树约占当地基础遭遇权重的 {share}%。当地占比为估算值，不是每场战斗的遇见率或捕获率。',
      'The Honey Tree accounts for about {share}% of local base encounter weight. Local shares are estimates, not per-battle encounter rates or catch rates.',
      { share: schedule.share * 100 }
    ) }}</p>
    <div class="head" aria-hidden="true">
      <span>{{ t('宝可梦', 'Pokémon') }}</span>
      <span>{{ t('蜜树内占比', 'Tree share') }}</span>
      <span>{{ t('当地占比', 'Local share') }}</span>
    </div>
    <button v-for="mon in pool" :key="mon.id" type="button" @click="openQuickDex(mon.id)"
      :aria-label="tf('查看{name}图鉴，蜜树内占比 {tree}%，当地占比约 {local}%', 'View {name} in the Pokédex. Tree share: {tree}%. Estimated local share: {local}%.', { name: pokeName(mon.id), tree: mon.percent, local: mon.localShare })">
      <img :src="pokemonSpriteUrl(mon.id)" alt="" width="48" height="48" />
      <span>{{ pokeName(mon.id) }}</span>
      <span class="track" aria-hidden="true"><span :style="{ width: `${mon.percent}%` }" /></span>
      <strong>{{ mon.percent }}%</strong>
      <span class="estimate">≈ {{ mon.localShare }}%</span>
    </button>
    <a href="#honey-schedule">↑ {{ t('查看今日地点和结草儿蓑衣', 'Check today’s location and Burmy cloak') }}</a>
  </div>
</template>

<style scoped>
.pool { scroll-margin-top: 156px; font-variant-numeric: tabular-nums; }
.pool .head, .pool button {
  display: grid; width: 100%; grid-template-columns: 48px 8em 1fr 7em 7em; align-items: center;
  gap: 8px; padding-inline: 8px; text-align: start; font-size: var(--pc-fs-md); border-bottom: 1px solid var(--pc-border);
}
.pool .head { background: var(--tint); border-block: 1px solid var(--keyline); padding-block: 8px; font-weight: 700; }
.head span:first-child { grid-column: 1 / 4; }
.head span:not(:first-child), .pool strong, .estimate { text-align: end; }
.pool button:hover { background: var(--tint); }
.pool button:hover, .pool strong, .pool a { color: var(--accent); }
.pool a { display: inline-block; padding-top: 12px; font-weight: 650; }
.pool :is(button, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.pool img { image-rendering: pixelated; }
.track { height: 8px; background: var(--tint); box-shadow: inset 0 0 0 1px var(--keyline); }
.track span { display: block; height: 100%; background: var(--accent); }
@media (max-width: 620px) {
  .pool .head, .pool button { grid-template-columns: 36px minmax(0, 1fr) 24% 24%; gap: 4px; padding-inline: 4px; }
  .pool .head { font-size: var(--pc-fs-sm); line-height: 1.35; }
  .head span:first-child { grid-column: 1 / 3; }
  .pool button { min-height: 50px; overflow-wrap: anywhere; }
  .pool img { width: 36px; height: 36px; }
  .track { display: none; }
}
</style>
