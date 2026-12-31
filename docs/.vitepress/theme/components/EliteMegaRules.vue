<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { eliteSource } from '../utils/eliteBoxStages.mjs';

const props = defineProps({ id: Number });
const { t, pokeName } = useLocale();
const group = computed(() => eliteSource.groups.find(ids => ids.includes(props.id)));
</script>

<template>
  <p data-mega-group>{{ t('同周开放', 'Same Tuesday', '同じ火曜に開催') }} · {{ group.map(id => pokeName(id)).join(' / ') }}</p>
  <p data-mega-pity>{{ t(
    '各首领的普通与异色投空次数分开累计，跨周保留。基础捕获率 1%，投空 250 次后从第 251 球起每球增加 0.1 个百分点，最高 100%。',
    'Misses carry over between weeks, separately for each boss and its normal and shiny forms. Catch chance starts at 1%. From throw 251, each throw adds 0.1 percentage points, up to 100%.',
    '捕獲失敗回数はボスごとに通常と色違いで別々に記録され、翌週以降も引き継がれます。基本捕獲率は1%。251球目から1球ごとに0.1ポイント上がり、最大100%になります。'
  ) }}</p>
</template>
