<script setup lang="ts">
import { computed } from 'vue';
import PokemonSlot from './PokemonSlot.vue';
import type { TeamIconSizeKey } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';

const { tf } = useLocale();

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

// Keep full teams on balanced rows, including ten-member lineups.
const lanes = computed(() => {
  const n = props.ids.length;
  return n <= 6 ? Math.max(1, n) : Math.ceil(n / Math.ceil(n / 6));
});
const effectiveSize = computed<TeamIconSizeKey>(() => props.size ?? 'md');
</script>

<template>
  <div v-if="ids.length" class="team-strip" :class="`ts-${effectiveSize}`">
    <div class="ts-lineup" :style="{ '--lanes': lanes }" role="list"
      :aria-label="showOrder ? tf('出战顺序，共 {n} 只', 'Battle order, {n} members', { n: ids.length }, '出場順、全{n}匹')
        : tf('出战阵容，共 {n} 只', 'Team, {n} members', { n: ids.length }, '出場チーム、全{n}匹')">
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
  </div>
</template>

<style scoped>
.team-strip {
  container: lineup / inline-size;
  width: 100%;
  min-width: 0;
  max-width: 100%;
}
.ts-lineup {
  display: grid;
  grid-template-columns: repeat(var(--lanes), minmax(0, 1fr));
  gap: 6px;
  max-width: calc(var(--lanes) * 152px);
}
.ts-sm .ts-lineup { max-width: calc(var(--lanes) * 82px); }
.ts-lg .ts-lineup { max-width: none; gap: 8px; }
.ts-lineup :deep(.ps-avatar-chip) {
  min-width: 0;
  width: 100%;
  padding: 6px 4px 8px;
  justify-content: flex-start;
  text-align: center;
  background: color-mix(in srgb, var(--ps-accent) 7%, var(--pc-surface));
  border: 0;
  border-bottom: 3px solid color-mix(in srgb, var(--ps-accent) 70%, var(--pc-border));
  border-radius: 6px;
}
.ts-lineup :deep(.ps-avatar-chip.highlight) {
  box-shadow: inset 0 0 0 2px var(--pc-warn);
  background: var(--pc-warn-bg);
  border-bottom-color: var(--pc-warn);
}
.ts-lineup :deep(.ps-avatar-name) { max-width: none; font-size: 13px; }
.ts-lineup :deep(.ps-avatar-cap) { margin-top: 3px; }
.ts-lineup :deep(.ps-avatar-idx) {
  font-size: 13px;
  font-weight: 800;
  left: 4px;
  top: 4px;
  min-width: 18px;
  line-height: 18px;
  opacity: 1;
  color: white;
  background: var(--ink, #424b62);
  border-radius: 3px;
}
.ts-lineup :deep(.ps-avatar-dex-badge) { opacity: 0; }
.ts-lineup :deep(.ps-avatar-sprite-link:is(:focus-visible, :hover) .ps-avatar-dex-badge) { opacity: 1; }
.ts-lineup :deep(.ps-avatar-sprite-link) { width: 100%; }
.ts-lineup :deep(.ps-avatar-chip:has(.ps-avatar-idx, .ps-avatar-buddy)) { padding-top: 16px; }
@container lineup (max-width: 555px) {
  .ts-lineup { grid-template-columns: repeat(min(3, var(--lanes)), minmax(0, 1fr)); }
  .ts-lineup[style] { gap: 5px; }
}
@container lineup (max-width: 262px) {
  .ts-lineup { grid-template-columns: repeat(min(2, var(--lanes)), minmax(0, 1fr)); }
}
@container lineup (max-width: 150px) {
  .ts-lineup { grid-template-columns: 1fr; }
}
</style>
