<script setup lang="ts">
import { computed } from 'vue';
import data from '../../data/bloc-boss.json';
import { useLocale } from '../utils/i18n';
import { pokemonSpriteUrl } from '../utils/sprite';

const props = defineProps<{ selectedBossId?: number }>();
const selected = computed(() => data.bosses.find(b => b.bossId === props.selectedBossId));
const emit = defineEmits<{ select: [id:number] }>();
const { t, tf, pokeName, typeName } = useLocale();
</script>

<template>
  <details open class="bb-picker">
    <summary>
      {{ tf('选择首领（{n} 只）', 'Choose a boss ({n})', { n: data.bosses.length }, 'ボスを選択（全{n}匹）') }}
      <span v-if="selected"> · {{ pokeName(selected.bossId, selected.nameZh) }}</span>
    </summary>
    <div class="bb-boss-grid">
      <button
        v-for="b in data.bosses"
        :key="b.bossId"
        type="button"
        class="bb-boss-btn"
        :class="{ active: selectedBossId === b.bossId }"
        :aria-pressed="selectedBossId === b.bossId"
        @click="emit('select', b.bossId)"
      >
        <img :src="pokemonSpriteUrl(b.bossId)" alt="" width="38" height="38" class="bb-boss-spr" loading="lazy" />
        <div class="bb-boss-info">
          <strong class="bb-boss-name">{{ pokeName(b.bossId, b.nameZh) }}</strong>
          <span class="pc-meta">
            {{ b.types.map((tp, i) => typeName(tp, b.typesZh[i])).join('/') }}
            <template v-if="b.hasSpread"> · {{ t('含群攻', 'Hits all', '全体攻撃') }}</template>
          </span>
        </div>
      </button>
    </div>
  </details>
</template>

<style scoped>
.bb-picker { background:var(--tint); padding:8px 12px; border-radius: 8px; margin-bottom: 12px; }
.bb-picker summary { scroll-margin-top: 160px; color: var(--accent); cursor: pointer; font-weight: 700; line-height: 1.75; }
.bb-picker[open] summary span { display: none; }
.bb-picker :is(summary, button):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.pc-meta:lang(ja) { text-wrap: balance; }
.pc-meta { font-size:13px; color:var(--vp-c-text-2); }
.bb-boss-spr { image-rendering: pixelated; object-fit: contain; flex: none; }
.bb-boss-grid {
  display: grid;
  gap: 6px;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 12px 0 6px;
}
.bb-boss-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  border: 1px solid transparent;
  border-radius: 5px;
  text-align: start;
  cursor: pointer;
  background: var(--pc-surface);
}
.bb-boss-btn.active, .bb-boss-btn:hover { color: var(--accent); border-color: var(--accent); }
.bb-boss-btn.active { box-shadow: inset 3px 0 var(--accent); }
.bb-boss-info { display: grid; line-height: 1.35; min-width: 0; }
@container boss (max-width: 680px) {
  .bb-boss-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container boss (max-width: 520px) {
  .bb-picker { padding-inline: 6px; }
  .bb-boss-spr { width: 30px; height: 30px; }
  .bb-boss-btn { gap: 4px; padding-inline: 4px; }
}
@container boss (max-width: 350px) {
  .bb-boss-btn { display: grid; grid-template-columns: 22px 1fr; gap: 2px; }
  .bb-boss-info { display: contents; }
  .bb-boss-spr { width: 22px; height: 22px; }
  .bb-boss-name { font-size: 13px; }
  .pc-meta { grid-column: 1 / -1; line-height: 1.35; }
}
</style>
