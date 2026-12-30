<script setup>
import { useLocale } from '../utils/i18n';
import PokedexSprite from './PokedexSprite.vue';
import TrainingDetails from './TrainingDetails.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import TrainingGuest from './TrainingGuest.vue';
import TrainingRank from './TrainingRank.vue';
import TrainingShiny from './TrainingShiny.vue';

// The simulator owns the button and focus. This content must stay non-interactive.
defineProps({ member: { type: Object, required: true }, position: [String, Number], guest: String, fixedBonus: Number });
const { pokeName } = useLocale();
</script>

<template>
  <span class="training-unit">
    <span class="top">
      <span class="position">{{ position }}</span>
      <TrainingGuest v-if="guest" :label="guest" />
      <TrainingRank :rank="member.rank" />
    </span>
    <PokedexSprite :mon-id="member.id" :shiny="member.shiny" alt="" />
    <b>{{ pokeName(member.id) }}
      <TrainingShiny v-if="member.shiny" :bonus="member.shinyBonus" :fixed-bonus="fixedBonus" />
    </b>
    <TrainingDetails :member="member" simulator :hide-taste="fixedBonus != null" />
    <BoxMoveSettings v-if="!member.eliteGuest && fixedBonus == null" :ban="member.ban" :locked="member.source === 'loan'" />
  </span>
</template>

<style scoped>
.training-unit { display: flex; flex-direction: column; align-items: center; width: 100%; min-width: 0; }
.top, b { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 4px; max-width: 100%; }
.top { width: 100%; }
.position { border-radius: 5px; padding: 2px 5px; font-size: 11px; font-weight: 750; color: var(--accent); background: var(--tint); }
[aria-pressed=true] .position { background: var(--ink); color: white; }
.training-unit > img { width: min(100%, 66px); height: 58px; object-fit: contain; image-rendering: pixelated; margin: 0; }
b { justify-content: center; overflow-wrap: anywhere; line-height: 1.3; }
</style>
