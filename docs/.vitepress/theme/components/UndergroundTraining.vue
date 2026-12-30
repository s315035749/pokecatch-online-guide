<script setup>
import TrainingCard from './TrainingCard.vue';

// A protected trip is already dispatched. A new recommendation only suggests a loan.
defineProps({ member: { type: Object, required: true }, slotNo: Number, name: String, borrowed: Boolean, separateDex: Boolean });
</script>

<template>
  <TrainingCard class="ug-card" :member="member" :slot-no="slotNo" :name="name" :borrowed="borrowed"
    :restore="member.restore" :separate-dex="separateDex" />
</template>
