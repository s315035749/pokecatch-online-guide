<script setup>
import PokemonSlot from './PokemonSlot.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import TrainingDetails from './TrainingDetails.vue';
import TrainingGuest from './TrainingGuest.vue';
import TrainingRank from './TrainingRank.vue';
import TrainingShiny from './TrainingShiny.vue';

defineProps({
  member: { type: Object, required: true }, slotNo: Number, name: String,
  borrowed: Boolean, compact: Boolean, restore: Array, separateDex: Boolean
});
</script>

<template>
  <PokemonSlot variant="card" class="training-card" :class="{ compact, loan: member.source === 'loan' }"
    :disable-dex-link="separateDex" :id="member.id" :name="name" :slot-no="slotNo" :shiny="member.shiny">
    <template #card-badge>
      <TrainingGuest v-if="member.source === 'loan'" :borrowed="borrowed" />
      <TrainingRank :rank="member.rank" />
    </template>
    <template #card-shiny><TrainingShiny :bonus="member.shinyBonus" /></template>
    <template #card-training>
      <TrainingDetails :member="member" />
      <BoxMoveSettings :ban="member.ban" :restore="restore" :locked="member.source === 'loan'" />
      <slot />
    </template>
  </PokemonSlot>
</template>

<style scoped>
.training-card :deep(.ps-card-top) { justify-content: flex-start; gap: 6px; flex-wrap: wrap; }
.training-card :deep(.ps-name) { flex-wrap: wrap; gap: 1px 4px; }
.training-card :deep(.ps-avatar-name-text) { max-width: 100%; overflow: visible; text-overflow: clip; }
.training-card :deep(.ps-dex-hit:focus-visible) { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }
.training-card.loan { border-color: var(--vp-c-brand-1); }
.training-card.compact { padding: 5px 5px 8px; border-radius: 8px; box-shadow: none; }
.compact :deep(.ps-card-top) { margin-bottom: 2px; }
.compact :deep(.ps-avatar-box) { height: 62px; max-width: min(96px,100%); }
.compact :deep(.ps-sprite) { width: 60px; height: 60px; }
.compact :deep(.ps-name) { font-size: 13px; }
.compact :deep(.ps-types) { display: none; }
</style>
