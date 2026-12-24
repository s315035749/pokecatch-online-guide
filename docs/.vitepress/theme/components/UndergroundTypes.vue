<script setup lang="ts">
import meta from '../../data/meta.json';
import { useLocale } from '../utils/i18n';
import { getTypeTextColor } from '../utils/typeColor';

defineProps<{ types: string[] }>();
const { typeName } = useLocale();
const colors = meta.types as Record<string, { color: string }>;
</script>

<template>
  <span v-for="type in types" :key="type" class="pc-type-pill" :data-type="type"
    :style="{ backgroundColor: colors[type]?.color || '#7c8696', color: getTypeTextColor(type) }">
    {{ typeName(type) }}
  </span>
</template>
