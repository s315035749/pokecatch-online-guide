<script setup lang="ts">
import { computed } from 'vue';
import PokemonSlot from './PokemonSlot.vue';
import type { TeamIconSizeKey } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';

const { t } = useLocale();

const props = withDefaults(
  defineProps<{
    ids: number[];
    names?: string[];
    captions?: string[];
    highlights?: boolean[];
    shinies?: boolean[];
    buddyRanks?: (number | null)[];
    buddyTips?: string[];
    showOrder?: boolean;
    size?: TeamIconSizeKey;
  }>(),
  {
    showOrder: false
  }
);

// 图标尺寸控件已全站移除，默认固定中号
const effectiveSize = computed<TeamIconSizeKey>(() => props.size ?? 'md');
</script>

<template>
  <div
    class="team-strip"
    :class="`ts-${effectiveSize}`"
    role="list"
    :aria-label="t('出战阵容顺序', 'Battle Team Order')"
  >
    <PokemonSlot
      v-for="(id, idx) in props.ids"
      :key="`${id}-${idx}`"
      role="listitem"
      :id="id"
      :name="props.names?.[idx]"
      :caption="props.captions?.[idx]"
      :slot-no="props.showOrder ? idx + 1 : undefined"
      :highlight="Boolean(props.highlights?.[idx])"
      :shiny="Boolean(props.shinies?.[idx])"
      :buddy-rank="props.buddyRanks?.[idx] ?? null"
      :buddy-tip="props.buddyTips?.[idx]"
      :size="effectiveSize"
      variant="avatar"
    />
  </div>
</template>

<style scoped>
.team-strip {
  display: flex;
  flex-wrap: nowrap;
  align-items: stretch;
  gap: 6px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding-bottom: 2px;
}

.team-strip.ts-md {
  gap: 8px;
}

.team-strip.ts-lg {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
  overflow-x: visible;
}

@media (max-width: 900px) {
  .team-strip.ts-lg {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .team-strip.ts-lg {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
