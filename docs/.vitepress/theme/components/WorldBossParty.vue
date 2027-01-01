<script setup>
import {computed,ref} from 'vue';
import {useLocale} from '../utils/i18n';
import {partyIssue} from '../utils/boxTeam/party.mjs';

// The parent supplies active, Sinnoh-side, owned non-Arceus candidates only.
const props=defineProps({elite:Boolean,candidates:Array});
const {t,pokeName}=useLocale();
const party=ref([]),expanded=ref(false);
const canAdd=m=>!partyIssue(props.elite?'elite':'worldCatch',[...party.value,m]);
const available=computed(()=>props.candidates.filter(canAdd));
const label=m=>(m.shiny?'★ ':'')+pokeName(m.id)+' Lv.'+m.level+' R'+m.rank+' · Box '+(m.key+1);
function add(event){
  party.value.push(available.value[Number(event.target.value)]);
  event.target.value='';
}
</script>

<template>
  <details class="party" @toggle="expanded=$event.target.open">
    <summary data-party>{{ t('核对自有队伍','Check an owned team','手持ちの編成を確認') }} · {{ party.length }} / 6</summary>
    <template v-if="expanded">
      <small>{{ elite?t('精英与异色战同种限一只，传说与幻之合计最多一只。','Elite and shiny battles allow one per species and one Legendary or Mythical in total.','エリート戦・色違い戦は同じ種類を1匹まで、伝説・幻は合計1匹まで。'):t('普通捕获可选同种不同色，仍受特殊形态互斥限制。','Regular capture allows both colors where form restrictions permit.','通常捕獲ではフォルム制限の範囲で同種の通常色と色違いを併用できます。') }}</small>
      <div v-for="(m,i) in party" :key="m.key">
        <button type="button" @click="party.splice(i,1)">{{ i+1 }} · {{ label(m) }} ×</button>
      </div>
      <select v-if="party.length<6" class="pc-select" data-add :aria-label="t('添加成员','Add Pokémon','ポケモンを追加')" @change="add">
        <option value="" disabled selected>{{ t('可添加','Available','追加可能') }} · {{ available.length }}</option>
        <option v-for="(m,i) in available" :key="m.key" :value="i">{{ label(m) }}</option>
      </select>
    </template>
  </details>
</template>

<style scoped>
.party {min-width:0;border:1px solid var(--vp-c-divider);border-radius:10px;padding:8px 12px;}
summary,button {cursor:pointer;color:var(--vp-c-brand-1);padding:5px 0;}
small {display:block;margin:6px 0;color:var(--vp-c-text-2);}
select {max-width:100%;margin-block:6px;}
</style>
