<script setup lang="ts">
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';

const { t, localePath } = useLocale();
</script>

<template>
  <nav class="pool-links" :aria-label="t('按用途查成员', 'Find members by role', '役割別に探す')">
    <a href="#endgame">{{ t('终局出战', 'Endgame', '終盤の主力') }} <strong>72</strong></a>
    <a href="#battle">{{ t('前置出战', 'Unlock battles', '解放バトル') }} <strong>12</strong></a>
    <a href="#gate">{{ t('持有或带队', 'Keep or bring', '所持・同行') }} <strong>12</strong></a>
    <a :href="withBase(localePath('/guide/core-growth'))">{{ t('搜索成员', 'Search roster', 'メンバー検索') }} →</a>
  </nav>
</template>

<style scoped>
.pool-links {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin-block: 16px;
}
.pool-links a {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 4px;
  min-height: 40px;
  background: var(--tint);
  border-radius: var(--pc-r-md);
  color: var(--accent);
  font-size: 14px;
  line-height: 1.4;
  text-align: center;
  text-decoration: none;
}
.pool-links a:hover { text-decoration: underline; }
.pool-links a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 760px) {
  .pool-links { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
