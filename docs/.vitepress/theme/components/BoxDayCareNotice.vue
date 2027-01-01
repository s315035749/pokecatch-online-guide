<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';

const props = defineProps({ box: Object, order: Array });
const { t, pokeName } = useLocale();
const team = computed(() => props.order.filter(key=>!key.startsWith('loan:')).map(key => props.box.mons[Number(key.split(':')[1])]));
const names = (source,helper=false) => team.value.filter(m => m.source === source && !!m.support===helper)
  .map(m => pokeName(m.id) + (m.shiny ? ' ★' : '')).join(t('、', ', ','、'));
const pickups = computed(() => names('daycare'));
const helpers = computed(() => names('daycare',true));
const returning = computed(() => names('under'));
</script>

<template>
  <div v-if="pickups" class="daycare-pickup">
    <strong>{{ t('组队前从培育屋取回', 'Collect from Day Care before teaming up','編成前に育て屋から引き取ってください') }}</strong>
    {{ pickups }}
  </div>
  <div v-if="helpers" class="daycare-pickup">
    <strong>{{ t('组队前从培育屋辅助位取回','Collect from Day Care support slots before teaming up','編成前に育て屋のサポート枠から引き取ってください') }}</strong>
    {{ helpers }}
  </div>
  <div v-if="returning" class="daycare-pickup">
    <strong>{{ t('若仍在地下通道，组队前先收队', 'Recall from the Underground before teaming up if still away','地下通路に派遣中なら、編成前に帰還させてください') }}</strong>
    {{ returning }}
  </div>
</template>

<style scoped>
.daycare-pickup { margin:6px 0; font-size:13px; line-height:1.55; overflow-wrap:anywhere; }
strong { color:var(--vp-c-brand-1); margin-inline-end:6px; }
</style>
