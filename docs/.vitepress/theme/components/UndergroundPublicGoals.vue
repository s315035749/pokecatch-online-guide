<script setup>
import { computed } from 'vue';
import UndergroundResourceIcon from './UndergroundResourceIcon.vue';
import { useLocale } from '../utils/i18n';
import { goalFromMask, maskFor } from '../utils/undergroundPublic.mjs';

const props=defineProps({goal:Object});
const emit=defineEmits(['change']);
const { t }=useLocale();
const mask=computed(()=>maskFor(props.goal));
const names=computed(()=>t(['普通','少见','稀有','传说','至尊','神奇糖果'],
  ['Common','Uncommon','Rare','Legendary','Supreme','Rare Candy'], ['ふつう','ややめずらしい','めずらしい','伝説','至高','ふしぎなアメ']));
const selected=i=>!!(mask.value & (1<<i));
</script>

<template>
  <div class="ug-goals">
    <div class="ug-goal-head">
      <strong>{{ t('目标奖励','Rewards', '狙う報酬') }}</strong>
      <button type="button" @click="emit('change',goalFromMask(31))">{{ t('恢复默认','Reset', '初期設定に戻す') }}</button>
      <button type="button" @click="emit('change',goalFromMask(0))">{{ t('清空','Clear', '全解除') }}</button>
    </div>
    <div class="ug-targets" role="group" :aria-label="t('进阶石与神奇糖果，可多选','Select gems and Rare Candy', 'ランクアップ用ジュエルとふしぎなアメ（複数選択可）')">
      <button v-for="(name,i) in names" :key="i" type="button" :data-stone="i<5?i:null" :data-ug="i===5?'candy':null" :aria-pressed="selected(i)"
        @click="emit('change',goalFromMask(mask ^ (1<<i)))">
        <UndergroundResourceIcon :tier="i===5?'candy':i" :label="name" />
        <span>{{ name }}</span>
        <i aria-hidden="true">{{ selected(i)?'✓':'' }}</i>
      </button>
    </div>
    <p v-if="!mask" role="alert">{{ t('请至少选择一项奖励。','Select at least one reward.', '報酬を1つ以上選んでください。') }}</p>
    <p v-else-if="mask===32">{{ t('只计算地下直接掉落的神奇糖果。','Only Rare Candy from Underground drops counts.', '地下通路で直接手に入るふしぎなアメだけを数えます。') }}</p>
    <p v-else-if="mask!==31">
      <template v-if="goal.stones.length<5">
        {{ mask===16||mask===48?t('至尊只能直接开出，不可购买或粉碎。','Supreme gems come only from geodes. They cannot be bought or salvaged.', '至高はジオードからのみ入手でき、購入も粉砕もできません。'):
          t('优先高档石。保留所选，其余可粉碎的换成碎片，用于兑换所选中可购买的最高档。至尊不可购买或粉碎。','Higher tiers come first. Keep selected gems. Salvage eligible others for the highest selected tier you can buy. Supreme gems cannot be bought or salvaged.', '上位のジュエルを優先します。選んだ種類は残し、それ以外で砕けるものはかけらにして、選択中の購入可能な最上位と交換します。至高は購入も粉砕もできません。') }}
      </template>
      {{ goal.candy?t('混选默认兼顾糖果和进阶石。','Mixed goals balance candy and gems.', '両方を選ぶと、初期設定ではアメとジュエルをバランスよく狙います。') : '' }}
    </p>
  </div>
</template>

<style scoped>
.ug-goals {grid-column:1/-1;min-width:0;}
.ug-goal-head {display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px;}
.ug-goal-head strong {margin-inline-end:auto;font-size:15px;}
.ug-goals button {cursor:pointer;line-height:1.3;}
.ug-goals button:focus-visible {outline:3px solid var(--accent);outline-offset:2px;}
.ug-goal-head button {font-size:13px;font-weight:600;min-height:32px;color:var(--accent);}
.ug-targets {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:7px;}
.ug-targets button {display:flex;align-items:center;justify-content:center;gap:6px;min-height:48px;background:var(--pc-surface);border-radius:9px;border:1px solid var(--keyline);padding:8px 5px;position:relative;font-size:14px;font-weight:600;}
.ug-targets i {display:grid;place-content:center;border-radius:50%;width:15px;height:15px;border:1px solid var(--vp-c-text-3);font-size:11px;font-style:normal;flex-shrink:0;}
.ug-targets button[aria-pressed=true] {background:var(--ug-wash);border-color:var(--ug-tone);color:var(--ug-tone);box-shadow:inset 0 0 0 1px var(--ug-tone);}
.ug-targets button[aria-pressed=true] i {background:var(--ug-tone);border-color:var(--ug-tone);color:white;}
.ug-targets button:hover {border-color:var(--accent);}
.ug-goals p {font-size:13px;color:var(--vp-c-text-2);margin:7px 0 0;line-height:1.5;}
.ug-goals p[role=alert] {color:var(--vp-c-danger-1);font-weight:600;}
@container dispatch (max-width:900px){.ug-targets {grid-template-columns:repeat(3,minmax(0,1fr));}}
@container dispatch (max-width:510px){
  .ug-goal-head {gap:6px;}
  .ug-targets button {flex-direction:column;gap:4px;font-size:13px;padding:7px 2px;}
  .ug-targets i {position:absolute;inset-inline-end:5px;top:5px;}
}
</style>
