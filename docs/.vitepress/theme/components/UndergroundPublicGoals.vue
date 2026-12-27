<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { goalFromMask, maskFor } from '../utils/undergroundPublic.mjs';

const props=defineProps({goal:Object});
const emit=defineEmits(['change']);
const { t }=useLocale();
const mask=computed(()=>maskFor(props.goal));
const names=computed(()=>t(['普通','少见','稀有','传说','至尊','神奇糖果'],
  ['Common','Uncommon','Rare','Legendary','Supreme','Rare Candy']));
const colors=['#7c8da4','#15966e','#3283d5','#a661d5','#dd8b14','#de6378'];
const selected=i=>!!(mask.value & (1<<i));
</script>

<template>
  <div class="ug-goals">
    <div class="ug-goal-head">
      <strong>{{ t('目标奖励','Rewards') }}</strong>
      <button type="button" @click="emit('change',goalFromMask(31))">{{ t('恢复默认','Reset') }}</button>
      <button type="button" @click="emit('change',goalFromMask(0))">{{ t('清空','Clear') }}</button>
    </div>
    <div class="ug-targets" role="group" :aria-label="t('进阶石与神奇糖果，可多选','Select gems and Rare Candy')">
      <button v-for="(name,i) in names" :key="i" type="button" :data-stone="i<5?i:null" :data-ug="i===5?'candy':null" :aria-pressed="selected(i)"
        :style="{'--gem':colors[i]}" @click="emit('change',goalFromMask(mask ^ (1<<i)))">
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <g v-if="i<5">
            <path fill="currentColor" d="M2 9 7 3h10l5 6-10 13Z"/>
            <path fill="#fff" opacity=".42" d="m7 3 2 6h6l-3-6M2 9h7l3 13Z"/>
            <path fill="#152638" opacity=".23" d="M15 9h7L12 22Zm2-6-2 6-3-6Z"/>
            <path d="M2 9h20" fill="none" stroke="white" opacity=".65"/>
          </g>
          <g v-else transform="rotate(-32 12 12)" fill="currentColor">
            <path d="M1 6 8 10v4l-7 4 1-6Zm22 0-7 4v4l7 4-1-6Z"/>
            <circle cx="12" cy="12" r="6.4" stroke="var(--pc-surface)" stroke-width="1"/>
            <path d="M9 10q2-3 5-2" fill="none" stroke="white" stroke-linecap="round" stroke-width="1.6"/>
          </g>
        </svg>
        <span>{{ name }}</span>
        <i aria-hidden="true">{{ selected(i)?'✓':'' }}</i>
      </button>
    </div>
    <p v-if="!mask" role="alert">{{ t('请至少选择一项奖励。','Select at least one reward.') }}</p>
    <p v-else-if="mask===32">{{ t('只计算地下直接掉落的神奇糖果。','Only Rare Candy from Underground drops counts.') }}</p>
    <p v-else-if="mask!==31">
      <template v-if="goal.stones.length<5">
        {{ mask===16||mask===48?t('至尊只能直接开出，不可购买或粉碎。','Supreme gems come only from geodes. They cannot be bought or salvaged.'):
          t('优先高档石。保留所选，其余可粉碎的换成碎片，用于兑换所选中可购买的最高档。至尊不可购买或粉碎。','Higher tiers come first. Keep selected gems. Salvage eligible others for the highest selected tier you can buy. Supreme gems cannot be bought or salvaged.') }}
      </template>
      {{ goal.candy?t('混选默认兼顾糖果和进阶石。','Mixed goals balance candy and gems.') : '' }}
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
.ug-targets svg {width:22px;flex-shrink:0;color:var(--gem);}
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
  .ug-targets svg {width:20px;}
}
</style>
