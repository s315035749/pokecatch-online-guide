<script setup lang="ts">
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

defineProps<{ members: { id: number; nameZh: string; nameEn: string }[] }>();
const { t, pokeName } = useLocale();
</script>

<template>
  <div v-if="members.length" class="official-tips">
    <div class="pc-meta">{{ t('按游戏顺序列出选角参考。实测队伍另见配队页。', 'Individual picks in game order. See the teams page for tested lineups.', 'ゲーム内の順に候補を表示しています。検証済みの編成は編成ページで確認できます。') }}</div>
    <div class="tip-grid">
      <button v-for="{ id, nameZh, nameEn } in members" :key="id" type="button" @click="openQuickDex(id)">
        <img :src="pokemonSpriteUrl(id)" alt="" width="44" height="44" loading="lazy" />
        <span>{{ t(nameZh, nameEn, pokeName(id)) }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.official-tips { min-width: 0; }
.tip-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(135px, 100%), 1fr));
  margin-top: 6px;
  gap: 6px;
}
.tip-grid button {
  display: flex;
  align-items: center;
  text-align: left;
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  border-radius: 6px;
  border: 1px solid var(--pc-border);
  padding-right: 4px;
  overflow-wrap: anywhere;
}
.tip-grid button:hover { background: var(--vp-c-brand-soft); }
.tip-grid img { image-rendering: pixelated; flex: none; }
</style>
