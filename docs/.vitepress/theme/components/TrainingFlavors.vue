<script>
const flavors = {
  atk: ['spicy', '辣', 'Spicy', '物攻', 'Attack', 'からい', 'こうげき'],
  spa: ['dry', '涩', 'Dry', '特攻', 'Sp. Atk', 'しぶい', 'とくこう'],
  def: ['sour', '酸', 'Sour', '物防', 'Defense', 'すっぱい', 'ぼうぎょ'],
  spd: ['bitter', '苦', 'Bitter', '特防', 'Sp. Def', 'にがい', 'とくぼう'],
  spe: ['sweet', '甜', 'Sweet', '速度', 'Speed', 'あまい', 'すばやさ']
};
// Some older reference tables store flavor names instead of stat keys.
export const flavorStat = Object.fromEntries(Object.entries(flavors).map(([key, [, zh]]) => [zh, key]));
</script>

<script setup>
import { computed } from 'vue';
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';

// The core and growth guides can have just a preference pair or one measured
// boost. A preference is not evidence of a maxed feed or a numeric penalty.
const props = defineProps({ parts: Array, pair: Array, boost: String });
const { t } = useLocale();
const items = computed(() => {
  const parts = props.parts ?? [[props.pair[0], props.boost], [props.pair[1], null]];
  return parts.filter(([stat]) => Object.hasOwn(flavors, stat)).map(([key, amount]) => {
    const [icon, zh, en, statZh, statEn, ja, statJa] = flavors[key];
    const flavor = t(zh, en, ja);
    const value = amount ?? (key === props.pair?.[0] ? t('喜', 'Likes','好き') : t('忌', 'Avoid','苦手'));
    return { key, icon, value, flavor, label: t(statZh, statEn, statJa) + ' ' + value + ' · ' + flavor };
  });
});
</script>

<template>
  <span class="training-flavors">
    <span v-for="item in items" :key="item.key" role="img" :title="item.label" :aria-label="item.label" :data-stat="item.key">
      <i class="cube"><img :src="withBase('/underground/taste-'+item.icon+'.png')" width="28" height="28" alt="" /></i>{{ item.value }} {{ item.flavor }}
    </span>
  </span>
</template>

<style scoped>
.training-flavors {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  max-width: 100%;
  gap: 3px 7px;
  font-variant-numeric: tabular-nums;
}
.training-flavors > span { display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; flex: none; }
/* The 32 px sprites have 15 px of visible art centred inside them. */
.cube { display: grid; place-content: center; width: 17px; height: 17px; flex: none; overflow: hidden; }
.cube img { display: block; width: 28px; height: 28px; margin: 0; max-width: none; image-rendering: pixelated; }
@container training (max-width: 118px) {
  .training-flavors > span { max-width: 100%; white-space: normal; font-size: 12px; line-height: 1.25; }
}
</style>
