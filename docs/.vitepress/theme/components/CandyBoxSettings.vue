<script setup>
import { computed, ref, watch } from 'vue';
import data from '../../data/candy-guide.json';
import { useLocale } from '../utils/i18n';
import { useBoxClock } from '../utils/boxTeam/simulation.mjs';
import { availability } from '../utils/boxTeam/request.mjs';

const props = defineProps({ box: { type: Object, required: true }, selection: Object });
const emit = defineEmits(['change', 'selection']);
const { t, tf, typeName } = useLocale();
const { date, night } = useBoxClock();
const theme = ref(props.selection?.theme ?? '');
const context = { simulation: true, snapshot: 'new-day', factoryRunning: false };
const eligible = computed(() => props.box.mons.filter(m => !availability(m, 'candy', null, context)).length);
watch([theme, date, night, eligible], () => {
  emit('selection', { theme: theme.value });
  emit('change', {
    target: theme.value && eligible.value ? { type: theme.value, date: date.value, fromFloor: 1 } : null,
    context,
    night: night.value
  });
}, { immediate: true });
</script>

<template>
  <div class="candy-settings">
    <label>
      {{ t('今日工厂主题', 'Factory type today') }}
      <select v-model="theme" class="pc-select" data-candy="type">
        <option value="" disabled>{{ t('选择游戏内显示的属性', 'Select the type shown in game') }}</option>
        <option v-for="row in data.types" :key="row.type" :value="row.type">{{ typeName(row.type, row.zh) }}</option>
      </select>
    </label>
    <div role="status" class="conditions">
      <div v-if="!eligible">{{ t('没有可用成员。请在派遣或地区连接结束后重新导入。', 'No eligible members. Reimport after expeditions or a region link ends.') }}</div>
      <template v-else>
        <div v-if="box.factoryIndices" class="busy">{{ t('工厂运行中，按本趟结束后从第 1 层重新开局模拟。', 'Simulating a fresh start on floor 1 after the current run ends.') }}</div>
        <div v-else>{{ t('从第 1 层开始 · 优先神奇糖果', 'From floor 1 · Rare Candy first') }}</div>
        <div>{{ t('按通关卡洛斯联盟后的对手池配队。进度较早时，对手可能不同。',
          'Teams assume the opponent pool after the Kalos League. Earlier opponents may differ.') }}</div>
        <div v-if="eligible < box.mons.length">{{ tf('可用 {n} 只。派遣中或未合流地区的成员归队后请重新导入。',
          '{n} eligible. Reimport after expeditions or a region link ends.', { n: eligible }) }}</div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.candy-settings { display:flex;align-items:end;flex-wrap:wrap;gap:6px 16px; }
.candy-settings label { display:grid;gap:5px;width:min(100%,320px);font-size:14px;font-weight:650; }
.candy-settings select { width:100%;min-width:0;min-height:42px;font-size:15px;font-weight:600; }
.conditions { flex: 1 1 230px; font-size: 14px; line-height: 1.5; color: var(--vp-c-text-2); padding-block: 5px; }
.busy { color:var(--pc-warn); font-weight:650; }
</style>
