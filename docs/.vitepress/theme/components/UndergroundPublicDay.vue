<script setup>
import { tripOf } from '../utils/undergroundPublic.mjs';
import { evaluateGoal } from '../utils/undergroundGoals.mjs';
import UndergroundPublicYield from './UndergroundPublicYield.vue';
import { computed } from 'vue';
import data from '../../data/underground-public.json';
import { useLocale } from '../utils/i18n';

const props = defineProps({ day: Object, goal: Object, selectedTrips:Array });
const { t, tf, pokeName, isEn } = useLocale();
const number = (n,d=0) => n.toLocaleString(isEn.value?'en-US':'zh-CN',{maximumFractionDigits:d});
const hours = n => tf('{h}时{m}分','{h}h {m}m',{h:Math.floor(Math.round(n)/60),m:Math.round(n)%60});
const tiers = () => t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme']);
const gems = computed(()=>evaluateGoal(props.goal,props.day).gems);
const guests = computed(()=>{
  const counts = new Map();
  for (const {ids,guest} of props.selectedTrips ?? props.day.trips.map(k=>tripOf(data,k))) if (guest!=null && guest>=0) {
    counts.set(ids[guest],(counts.get(ids[guest])??0)+1);
  }
  return [...counts];
});
</script>

<template>
  <details class="ledger">
    <summary>{{ t('全天明细与备队','Rewards & team requirements') }}</summary>
    <p>{{ day.branches?t('全分支期望 · 全部领取','All routes · All collections'):t('预计十趟全部领取','All ten collections') }}</p>
    <UndergroundPublicYield :goal="goal" :loot="day" />
    <p v-if="gems?.purchaseTier!=null">{{ tf('其中约 {credit} 颗{tier}石来自折算。用真碎片和未选石粉碎所得，按整笔余额估算，实买看上架与余款。','Includes about {credit} {tier} gems in exchange value from shards and salvaged gems. Purchases depend on stock and balance.',{credit:number(gems.exchange[gems.purchaseTier],2),tier:tiers()[gems.purchaseTier]}) }}</p>
    <p>{{ t('预计真碎片','Est. shards') }} <b>{{ number(day.shards,2) }}</b> + {{ t('晶洞折价','geode value') }} <b>{{ number(day.geodeEq,2) }}</b> = <b>{{ number(day.eq,2) }}</b></p>
    <p>{{ tf('按 {n} 趟全部领取估算，实际到账以背包为准。','Estimates assume all {n} trips are collected. Check your bag for actual drops.',{n:day.count??10}) }}</p>
    <div class="geodes">
      <div v-for="(n,i) in day.geodes" :key="i">{{ tiers()[i] }} <b>{{ number(n,2) }}</b><small>× {{ number(data.weights.growth[i],4) }}</small></div>
    </div>
    <p v-if="day.loans!=null">
      <template v-if="day.branches">{{ t('日均','Daily average') }} · </template>
      {{t('自有','Owned')}} {{number((day.count??10)*3-day.loans,2)}}<template v-if="day.ownMinutes!=null"> · {{ hours(day.ownMinutes) }}</template>
      / {{t('借入','Loans')}} {{number(day.loans,2)}}<template v-if="day.loanMinutes!=null"> · {{ hours(day.loanMinutes) }} {{ t('（个体累计占用）','(total Pokémon time)') }}</template>
    </p>
    <p>{{ t('六区合流，Lv.100 R5，各区异色图鉴 +20%，招式全开。普通 Mega 需同色石，与原形同时出勤要两只。','Six regions merged, Lv.100 R5, +20% regional Shiny bonus, all moves enabled. Standard Megas need a matching stone and a separate Pokémon if the base form also goes out.') }}</p>
    <template v-if="day.loans">
      <p>{{ t('按 30 位好友可借估计，每趟最多一只，每位每天最多三只。同名也要不同个体。借员用你的图鉴，80 点亲密度给该趟真碎片和糖果加 15%，晶洞不变。','Assumes 30 friends, one guest per trip and up to three per friend daily. Each copy must be distinct. Guests use your Pokédex. At 80 friendship that trip’s shards and candy get +15%. Geodes stay unchanged.') }}</p>
      <p v-if="selectedTrips && guests.length">{{t('已选波次的借员','Guests for selected waves')}}</p>
      <div class="guests"><span v-for="[code,n] in guests" :key="code">{{ code>0?t('异色','Shiny'):t('普通色','Regular') }} {{ pokeName(Math.abs(code)) }} × {{ n }}</span></div>
    </template>
  </details>
</template>
<style scoped src="./undergroundPublic.css"></style>
