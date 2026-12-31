<script setup>
import {computed} from 'vue';
import {useLocale} from '../utils/i18n';
const {t}=useLocale();
const props=defineProps({borrowed:Boolean, label:String});
const title=computed(()=>props.label || (props.borrowed?t('已借','Borrowed','レンタル中'):t('建议借','Suggested loan','レンタル推奨')));
</script>

<template>
  <span class="training-guest" role="img" :title="title" :aria-label="title">
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="7" cy="6" r="3" fill="currentColor"/>
      <path d="M2 16v-1a5 5 0 0 1 10 0v1Zm15-9-3 3 3 3m-3-3h5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
    </svg>
  </span>
</template>

<style scoped>
.training-guest{display:inline-flex;flex:none;border-radius:50%;width:17px;height:17px;background:#125883;color:white;box-shadow:0 0 0 1px var(--pc-surface);vertical-align:middle;}
.training-guest svg{width:100%;height:100%;}
</style>
