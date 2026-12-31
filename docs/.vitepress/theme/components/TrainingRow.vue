<script setup>
import { useLocale } from '../utils/i18n';
import TrainingDetails from './TrainingDetails.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import TrainingGuest from './TrainingGuest.vue';
import TrainingRank from './TrainingRank.vue';
import TrainingShiny from './TrainingShiny.vue';

// Rows can show an inventory member with different final move settings.
defineProps({ member: { type: Object, required: true }, guest: Boolean, simulator: Boolean, fixedBonus: Number,
  ban: Array, restore: Array });
const { t, pokeName } = useLocale();
</script>

<template>
  <div class="training-row" :class="{ loan: guest }">
    <slot name="sprite" />
    <div class="body">
      <div class="title">
        <TrainingGuest v-if="guest" :label="t('好友借员', 'Guest','フレンドからレンタル')" data-guest-icon />
        <b>{{ pokeName(member.id) }}</b>
        <TrainingShiny v-if="member.shiny" :bonus="member.shinyBonus" :fixed-bonus="fixedBonus" />
        <TrainingRank :rank="member.rank" />
      </div>
      <TrainingDetails inline :member="member" :simulator="simulator" :hide-taste="fixedBonus != null" />
      <BoxMoveSettings v-if="fixedBonus == null && (!guest || (member.source === 'loan' && !member.eliteGuest))"
        :ban="ban" :restore="restore" :locked="guest" />
      <slot />
    </div>
  </div>
</template>

<style scoped>
.training-row { display: flex; align-items: center; min-width: 0; gap: 8px; overflow-wrap: anywhere; }
.body { flex: 1; min-width: 0; }
.body .box-moves { justify-content: flex-start; }
.title { display: flex; align-items: center; flex-wrap: wrap; gap: 1px 4px; color: var(--vp-c-text-1); }
.loan { border-inline-start: 3px solid var(--vp-c-brand-1); padding-inline-start: 7px; }
</style>
