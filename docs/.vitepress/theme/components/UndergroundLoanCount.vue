<script setup>
import {useLocale} from '../utils/i18n';
const count=defineModel({type:Number,default:0});
defineProps({disabled:Boolean});
const {t}=useLocale();
</script>

<template>
  <label class="ug-loan-count">
    {{ t('每队备选借员','Alternates per guest', '各チームのレンタル候補数') }}
    <select v-model.number="count" :disabled="disabled" data-ug="loan-count">
      <option :value="0">{{ t('0 · 关闭','0 · Off', '0 · オフ') }}</option>
      <option v-for="n in [1,3,5,10]" :key="n" :value="n">{{ n }}</option>
    </select>
    <small v-if="count">{{t('仅影响可替换数量，不改变全天推荐。','Only the number of alternatives changes. Your day plan stays the same.', '交代候補の数だけを変更します。1日分のおすすめは変わりません。')}}</small>
  </label>
</template>

<style scoped>
.ug-loan-count{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;margin-top:10px;font-weight:600}
.ug-loan-count select{padding:5px 9px;min-height:34px;color:var(--ug-tone);border:1px solid var(--ug-border);border-radius:8px;background:var(--ug-wash)}
.ug-loan-count small{font-size:13px;font-weight:400;color:var(--vp-c-text-2)}
</style>
