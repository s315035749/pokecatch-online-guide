<script setup>
import {useLocale} from '../utils/i18n';
import {tasteText} from '../utils/teamSimulation.mjs';
import PokedexSprite from './PokedexSprite.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import BoxSwitchState from './BoxSwitchState.vue';

const {t,pokeName}=useLocale();
const props=defineProps({mode:String,autoSwitch:Boolean,statName:Function});
const team=defineModel({type:Array,required:true});
function move(i,by){
  const order=team.value.slice();
  order.splice(i+by,0,...order.splice(i,1));
  team.value=order;
}
function identity(m){
  return pokeName(m.id)+(m.shiny?t('（异色）',' (shiny)'):'');
}
</script>

<template>
  <section class="received" :aria-label="t('配队方案','Guide team')">
    <div class="switch">
      <BoxSwitchState v-if="mode==='elite'||mode==='candy'" :enabled="autoSwitch"/>
      <b v-else-if="mode==='underground'">{{ t('地下派遣固定自动换人','Underground always auto-switches') }}</b>
      <b v-else>{{ t('全队同时出战，无需换人','The whole party fights together') }}</b>
      <span>{{ t('可试改等级、进阶和顺序。口味、异色和禁招沿用方案，不会修改 Box。','Try different levels, ranks and positions. Tastes, shiny bonuses and disabled moves stay fixed. My Box is unchanged.') }}</span>
    </div>
    <div class="line" v-for="(m,i) in team" :key="m.id+'-'+m.shiny">
      <div class="mon">
        <b class="number">{{ i+1 }}</b>
        <PokedexSprite :mon-id="m.id" alt=""/>
        <div>
          <b>{{ pokeName(m.id) }}</b>
          <b v-if="m.shiny" class="shiny">★ +{{ m.shinyBonus }}%</b>
          <div class="taste">{{ tasteText(m,props.statName,t)||t('无口味','No taste') }}</div>
          <BoxMoveSettings v-if="m.ban?.length" :ban="m.ban"/>
        </div>
      </div>
      <div class="edits">
        <label>Lv. <input v-model.number="m.level" type="number" inputmode="numeric" min="1" max="100" :aria-label="identity(m)+t('等级',' level')"/></label>
        <select v-model="m.rank" :aria-label="identity(m)+t('进阶',' rank')">
          <option v-for="n in 6" :value="n-1" :key="n">R{{ n-1 }}</option>
        </select>
        <button :disabled="!i" :aria-label="t('上移','Move up ')+identity(m)" @click="move(i,-1)">↑</button>
        <button :disabled="i===team.length-1" :aria-label="t('下移','Move down ')+identity(m)" @click="move(i,1)">↓</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.received {container-type:inline-size;margin:12px 0}
.switch,.line,.edits,.mon,.edits label {display:flex;align-items:center;gap:8px}
.switch,.line {flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--pc-border)}
.switch {color:var(--quiet);font-size:13px}
.switch b {color:var(--accent)}
.line {justify-content:space-between;gap:8px 18px}
.mon {flex:1 1 220px;min-width:0;overflow-wrap:anywhere}
.mon img {width:50px;height:50px;object-fit:contain;image-rendering:pixelated;flex:none}
.number {color:var(--accent);background:var(--tint);text-align:center;border-radius:5px;width:24px;flex:none}
.taste {font-size:13px;color:var(--quiet)}
.shiny {color:var(--pc-warn);margin-left:6px;white-space:nowrap}
.edits :is(input,select,button) {font:inherit;background:var(--pc-surface);border:1px solid var(--line);border-radius:6px;color:inherit;padding:6px;min-height:36px}
.edits :is(button,select) {cursor:pointer}
.edits button {min-width:36px;font-weight:700}
.edits button:disabled {opacity:.42;cursor:default}
.edits button:not(:disabled):hover {background:var(--tint);border-color:var(--accent)}
.edits :focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.edits input {width:62px}
.edits select {appearance:auto;min-width:60px}
@container(max-width:510px){
  .edits {width:100%;justify-content:space-between;gap:4px;flex-wrap:wrap}
  .edits label {gap:4px}
}
</style>
