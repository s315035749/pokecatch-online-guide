<script setup>
import { computed, ref, watch } from 'vue';
import CandyFactoryTypes from './CandyFactoryTypes.vue';
import { useLocale } from '../utils/i18n';
import { useBoxClock } from '../utils/boxTeam/simulation.mjs';
import { availability } from '../utils/boxTeam/request.mjs';
import { candyMoveControl } from '../utils/candyBoxControl.mjs';

const props = defineProps({ box: { type: Object, required: true }, selection: Object });
const emit = defineEmits(['change', 'selection']);
const { t, tf } = useLocale();
const { date, night } = useBoxClock();
// Older manual choices have no Paris day stamp. Keep them on the first visit.
const saved = props.selection;
const theme = ref(saved?.selectedOn && saved.selectedOn !== date.value ? '' : saved?.theme ?? '');
watch(date, () => { theme.value = ''; });
const context = { simulation: true, snapshot: 'new-day', factoryRunning: false,
  candyOriginal: candyMoveControl(props.box) };
const eligible = computed(() => props.box.mons.filter(m => !availability(m, 'candy', null, context)).length);
watch([theme, date, night, eligible], () => {
  emit('selection', { theme: theme.value, selectedOn: date.value });
  emit('change', {
    target: theme.value && eligible.value ? { type: theme.value, date: date.value, fromFloor: 1 } : null,
    context,
    night: night.value
  });
}, { immediate: true });
</script>

<template>
  <div class="candy-settings">
    <CandyFactoryTypes v-model="theme" data-candy="type" />
    <div role="status" class="conditions">
      <div v-if="!eligible">{{ t('没有可用成员。请检查地区归属。', 'No eligible members. Check the linked region.',
        '編成できるポケモンがいません。所属地方を確認してください。') }}</div>
      <template v-else>
        <div v-if="box.factoryIndices" class="busy">{{ t('工厂运行中，按本趟结束后从第 1 层重新开局模拟。', 'Simulating a fresh start on floor 1 after the current run ends.',
          'アメ工場に挑戦中です。終了後に1階から再挑戦する想定で計算します。') }}</div>
        <div v-else>{{ t('从第 1 层开始 · 优先神奇糖果', 'From floor 1 · Rare Candy first', '1階からスタート · ふしぎなアメ優先') }}</div>
        <div>{{ t('按通关卡洛斯联盟后的对手池配队。进度较早时，对手可能不同。',
          'Teams assume the opponent pool after the Kalos League. Earlier opponents may differ.',
          'カロスリーグ制覇後の対戦相手を想定しています。進行状況によっては相手が異なります。') }}</div>
        <div v-if="eligible < box.mons.length">{{ tf('可用 {n} 只。未合流地区的成员暂不可用。',
          '{n} eligible. Members in an unmerged region are unavailable.', { n: eligible },
          '編成可能なポケモンは{n}匹です。まだ合流していない地方のポケモンは使えません。') }}</div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.conditions { margin-top: 6px; font-size: 14px; line-height: 1.5; color: var(--vp-c-text-2); padding-block: 5px; }
.busy { color:var(--pc-warn); font-weight:650; }
</style>
