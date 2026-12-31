<script setup lang="ts">
import { computed } from 'vue';
import metaData from '../../data/meta.json';
import pokemonIndex from '../../data/pokemon-index.json';
import { getTypeTextColor } from '../utils/typeColor';
import { useLocale } from '../utils/i18n';

type PokeInfo = {
  id: number;
  types: string[];
  legendary: boolean;
  mythical: boolean;
};

const { tf, typeName } = useLocale();
const pokedex = Object.values(pokemonIndex as Record<string, PokeInfo>);
const typeEntries = Object.values(
  metaData.types as Record<string, { key: string; zh: string; en?: string; color: string }>
);

const typeStats = computed(() => {
  return typeEntries.map((t) => {
    const members = pokedex.filter((p) => p.types.includes(t.key));
    const legends = members.filter((p) => p.legendary || p.mythical).length;
    return {
      ...t,
      total: members.length,
      legends,
      regular: members.length - legends
    };
  });
});
</script>

<template>
  <div class="type-grid">
    <div v-for="tp in typeStats" :key="tp.key" class="type-card">
      <div class="type-card-head">
        <span
          class="pc-type-pill"
          :data-type="tp.key"
          :style="{ backgroundColor: tp.color, color: getTypeTextColor(tp.key) }"
        >
          {{ typeName(tp.key, tp.zh) }}
        </span>
        <span class="type-total">{{ tf('{n} 种', '{n}', { n: tp.total }, '{n}種') }}</span>
      </div>
      <div class="type-meta">
        {{ tf('常规 {r} · 传说/幻兽 {l}', 'Regular {r} · Legend/Myth {l}', { r: tp.regular, l: tp.legends }, '通常 {r}・伝説 / 幻 {l}') }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.type-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  margin: 16px 0;
}

.type-card {
  border: 1px solid var(--pc-border);
  border-radius: 10px;
  background: var(--pc-card-bg);
  padding: 10px 12px;
}

.type-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.type-total {
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.type-meta {
  font-size: 12px;
  color: var(--pc-muted);
}
</style>
