<script setup>
import { useLocale } from '../utils/i18n';
const { tf } = useLocale();
defineProps({ source: { type: Object, required: true } });
</script>

<template>
  <p class="ud-source" data-ug="public-source">
    <strong>{{ tf('历史战斗 v{battle}', 'Battles from v{battle}', { battle: source.battle }, '戦闘データ v{battle}') }}</strong>
    <span v-if="source.conditional">{{ tf('按 v{loot} 掉落规则换算。层数和用时沿用旧记录。', 'Drops recalculated with v{loot} rules. Floors and times use the original records.', { loot: source.loot }, 'v{loot}のドロップ率で再計算。到達階と所要時間は旧版の記録です。') }}</span>
    <span v-else>{{ tf('收益按 v{loot} 掉落估算，新版的层数、收益和用时可能不同。', 'Estimates use v{loot} drops. Floors, rewards and times may differ in the current game.', { loot: source.loot }, '報酬はv{loot}のドロップ率で計算しています。現行版とは到達階・報酬・所要時間が異なる場合があります。') }}</span>
  </p>
</template>

<style scoped>
.ud-source {display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:0 0 10px;font-size:13px;line-height:1.55;color:var(--vp-c-text-2);}
.ud-source strong {color:var(--vp-c-text-1);}
.ud-source span {flex:1 1 20em;min-width:0;overflow-wrap:anywhere;}
</style>
