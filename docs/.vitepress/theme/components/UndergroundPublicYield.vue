<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { rewards } from '../utils/undergroundPublic.mjs';

const props = defineProps({goal:Object,loot:Object,compact:Boolean});
const { t, isEn } = useLocale();
const lines=computed(()=>rewards(props.goal,props.loot));
const names=computed(()=>t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme']));
const label=k=>k==='eq'?t('碎片等值','Shard value'):k==='candy'?t('神奇糖果','Rare Candy'):names.value[k];
const number=(n,k)=>n.toLocaleString(isEn.value?'en-US':'zh-CN',{maximumFractionDigits:k==='eq'?0:2});
</script>

<template>
  <span class="ug-yields" :class="{compact}">
    <span v-for="r in lines" :key="r.tier" :data-tier="r.tier">
      <b>{{ number(r.n,r.tier) }}</b> {{ label(r.tier) }}<span v-if="r.credit>0" class="exchange">{{ t('含折算','incl. exchange') }}</span>
    </span>
  </span>
</template>

<style scoped>
.ug-yields {display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;align-items:baseline;line-height:1.45;}
.ug-yields>span {display:inline-block;}
.exchange {margin-inline-start:.3em;}
.ug-yields b {font-size:18px;font-variant-numeric:tabular-nums;letter-spacing:-.02em;}
.ug-yields>span:first-child b {font-size:22px;}
.ug-yields.compact b {font-size:14px;}
.ug-yields.compact {gap:2px 9px;}
</style>
