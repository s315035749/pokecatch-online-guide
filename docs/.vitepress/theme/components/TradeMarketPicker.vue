<script setup>
import { computed, nextTick, ref } from 'vue';
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';
import { tradeSearchKey } from '../utils/ja-home.mjs';
import { rarityLabel } from '../utils/rarity';
import { pokemonSpriteUrl } from '../utils/sprite';

const props = defineProps({
  label: { type: String, required: true },
  preferredTier: Number,
  options: { type: Array, required: true },
  modelValue: { type: Number, required: true }
});
const emit = defineEmits(['update:modelValue']);
const { t, isEn, isJa, pokeName } = useLocale();
const tiers = ['common', 'uncommon', 'rare'];
const name = row => pokeName(row.id);
const current = computed(() => props.options.find(row => row.id === props.modelValue));
const sprite = computed(() => {
  const { id, num } = current.value;
  return id === num ? withBase(`/sprites/pokemon/shiny/${id}.png`) : pokemonSpriteUrl(id);
});
const open = ref(false);
const trigger = ref(null);
const search = ref(null);
const query = ref('');
const tier = ref(-1);
const matches = computed(() => {
  const key = tradeSearchKey(query.value.trim()).replace(/^#?0*/, '');
  return props.options.filter(row => (tier.value === -1 || row.tier === tier.value) &&
    (row.nameZh.includes(key) || row.nameEn.toLowerCase().includes(key) || String(row.id).startsWith(key) ||
      tradeSearchKey(name(row)).includes(key)));
});
function close() {
  open.value = false;
  trigger.value?.focus({ preventScroll: true });
}
async function toggle() {
  if (open.value) return close();
  query.value = '';
  tier.value = props.preferredTier ?? -1;
  open.value = true;
  await nextTick();
  search.value?.focus();
}
function choose(id) {
  emit('update:modelValue', id);
  close();
}
</script>

<template>
  <div class="picker" @keydown.esc="close">
    <button ref="trigger" type="button" class="pick" :aria-expanded="open" @click="toggle">
      <img v-if="current" :src="sprite" width="76" height="76" alt="" />
      <span>
        <span class="meta">{{ label }}</span>
        <template v-if="current">
          <strong>{{ name(current) }}</strong>
          <span class="meta">#{{ current.id }} · {{ rarityLabel(tiers[current.tier], isEn, isJa) }}</span>
          <span v-if="current.id !== current.num" class="meta">{{ t('图示为普通配色', 'Regular colors shown', '画像は通常色です') }}</span>
        </template>
        <strong v-else>{{ t('选择宝可梦', 'Choose Pokémon', 'ポケモンを選ぶ') }}</strong>
      </span>
    </button>
    <div v-if="open" class="chooser">
      <p v-if="preferredTier !== undefined && tier === preferredTier" class="meta">
        {{ options[0]?.demandLabel
          ? t('同档目标按需求从高到低排列。', 'Same-tier targets are sorted by demand, highest first.', '同じレア度の候補を需要の高い順に表示しています。')
          : t('已筛选与送出方相同的稀有度。', 'Filtered to the offered Pokémon’s tier.', '出すポケモンと同じレア度で絞り込んでいます。') }}
      </p>
      <div class="filters">
        <input ref="search" v-model="query" type="search" class="pc-input" :aria-label="label" :placeholder="t('名称、形态或编号', 'Name, form or ID', '名前・フォルム・番号')" />
        <select v-model="tier" class="pc-select" :aria-label="t('筛选稀有度', 'Filter rarity', 'レア度で絞り込む')">
          <option :value="-1">{{ t('全部档位', 'All tiers', 'すべてのレア度') }}</option>
          <option v-for="(key, i) in tiers" :key="key" :value="i">{{ rarityLabel(key, isEn, isJa) }}</option>
        </select>
      </div>
      <div class="choices" role="group" :aria-label="label">
        <button v-for="row in matches" :key="row.id" type="button" :aria-pressed="row.id === modelValue" @click="choose(row.id)">
          <span>{{ name(row) }}</span>
          <span class="meta"><strong v-if="row.demandLabel">{{ row.demandLabel }}</strong>#{{ row.id }} · {{ rarityLabel(tiers[row.tier], isEn, isJa) }}</span>
        </button>
        <p v-if="!matches.length" role="status">{{ t('没有符合条件的形态。请换个名称或档位。', 'No eligible form found. Try another name or tier.', '条件に合うフォルムがありません。名前かレア度を変えてください。') }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.picker, .picker * { min-width: 0; }
.pick, .choices button { display: flex; align-items: center; width: 100%; text-align: start; gap: 8px; }
.pick { min-height: 98px; background: var(--pc-surface); padding: 8px 14px 8px 4px; border: 1px solid var(--trade-line); border-radius: var(--pc-r-md); }
.pick:hover, .pick[aria-expanded=true] { border-color: var(--trade-accent); }
.pick::after { content: ''; flex: none; width: 8px; height: 8px; border: solid var(--trade-accent); border-width: 0 2px 2px 0; margin-left: auto; transform: rotate(45deg); }
.pick[aria-expanded=true]::after { transform: rotate(225deg); }
.pick strong, .pick .meta { display: block; }
.pick img { flex: none; image-rendering: pixelated; background: radial-gradient(ellipse 43% 7% at 50% 82%, var(--trade-tint) 95%, transparent); }
.filters { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 44%); gap: 6px; margin: 8px 0; }
.filters :is(input,select) { width: 100%; height: 42px; font-size: var(--pc-fs-md); }
.choices { max-height: 232px; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
.choices button { min-height: 44px; padding: 6px 8px; justify-content: space-between; border-bottom: 1px solid var(--pc-border); }
.choices button:focus-visible { outline-offset: -2px; }
.choices button:hover, .choices button[aria-pressed=true] { background: var(--trade-tint); color: var(--trade-accent); }
.choices .meta { text-align: end; flex: none; }
.choices .meta strong { display: block; color: var(--vp-c-text-1); }
.choices button span:first-child { min-width: 0; overflow-wrap: anywhere; text-align: start; }
@container (max-width: 640px) {
  .pick { min-height: 82px; }
  .pick img { width: 64px; height: 64px; }
  .filters :is(input,select) { font-size: var(--pc-fs-lg); }
}
@container (max-width: 380px) {
  .filters { grid-template-columns: 1fr; }
}
</style>
