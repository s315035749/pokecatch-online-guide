<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';

const props = defineProps({ box: Object, order: Array });
const { t, pokeName } = useLocale();
const pickups = computed(() => props.order.map(key => Number(key.split(':')[1]))
  .filter(i => props.box.mons[i].source === 'daycare')
  .map(i => pokeName(props.box.mons[i].id) + (props.box.mons[i].shiny ? ' ★' : '')));
</script>

<template>
  <div v-if="pickups.length" class="daycare-pickup">
    <strong>{{ t('组队前从培育屋取回', 'Collect from Day Care before teaming up') }}</strong>
    {{ pickups.join(t('、', ', ')) }}
  </div>
</template>

<style scoped>
.daycare-pickup { margin:6px 0; font-size:13px; line-height:1.55; overflow-wrap:anywhere; }
strong { color:var(--vp-c-brand-1); margin-inline-end:6px; }
</style>
