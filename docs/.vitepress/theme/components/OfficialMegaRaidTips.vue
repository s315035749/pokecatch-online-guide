<script setup lang="ts">
import { guideJa } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';

defineProps<{ members: { id: number; nameZh: string; nameEn: string }[] }>();
const { t } = useLocale();
</script>

<template>
  <div v-if="members.length" class="official-tips">
    <div class="pc-meta">{{ t('官方推荐的是可选宝可梦，本站实测阵容另行排名。', 'These official picks are individual Pokémon. Our tested teams are ranked separately.', '公式のおすすめは編成候補です。当サイトで検証した編成は別途ランキングに掲載しています。') }}</div>
    <div class="tip-grid">
      <button v-for="{ id, nameZh, nameEn } in members" :key="id" type="button" @click="openQuickDex(id)">
        <img :src="pokemonSpriteUrl(id)" alt="" width="44" height="44" loading="lazy" />
        <span>{{ t(nameZh, nameEn, guideJa(nameZh)) }}</span>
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
