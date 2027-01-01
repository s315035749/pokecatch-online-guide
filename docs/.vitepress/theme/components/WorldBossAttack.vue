<script setup>
import {computed,ref,watch} from 'vue';
import {useLocale} from '../utils/i18n';
import {nextAttack} from '../utils/worldBossShield.mjs';
import {worldEligible} from '../utils/worldBossRules.mjs';
import {partyIssue} from '../utils/boxTeam/party.mjs';
import PokedexSprite from './PokedexSprite.vue';

const props=defineProps({members:Array,boost:Number,barType:String,ready:Boolean});
const history=defineModel('history',{required:true});
const {t,pokeName}=useLocale();
const selected=ref([]);
const used=computed(()=>new Set(history.value.flat()));
const owned=computed(()=>props.members.filter(m=>m.source==='box'&&worldEligible(m,'shield')));
const available=computed(()=>owned.value.filter(m=>!used.value.has(m.key)));
const proposal=computed(()=>props.ready&&nextAttack(owned.value,history.value,{type:props.barType,boost:props.boost}));
const name=m=>(m.shiny?'★ ':'')+pokeName(m.id)+' Lv.'+m.level+' R'+m.rank;
const label=m=>name(m)+' · Box '+(m.key+1);
const canAdd=m=>selected.value.length<6&&!partyIssue('worldboss',[...selected.value.map(k=>props.members[k]),m]);
function record(keys){
  history.value=[...history.value,keys];
}
watch(history,()=>selected.value=[]);
</script>

<template>
  <div class="attacks">
    <div class="row">
      <strong>{{ t('今日已出战','Attacks used today','本日の出場') }} {{ history.length }} / 3</strong>
      <button v-if="history.length" type="button" @click="history=history.slice(0,-1)">{{ t('撤销上次','Undo last','直前の記録を取り消す') }}</button>
    </div>
    <small>{{ t('仅记录本页操作。先补录今天已打的队伍，离页或重导后需重填。仅列当前 Box，寄养与地下成员需取回后重导。','Log previous teams first. Entries last until you leave or reimport. Retrieve Pokémon from day care or the Underground and import again to include them.','本日使ったチームを先に記録してください。ページを離れるか再読込すると記録は消えます。預けたポケモンや地下通路のメンバーは戻してから再度読み込んでください。') }}</small>
    <details v-for="(keys,i) in history" :key="i">
      <summary>{{ i+1 }} · {{ keys.map(k=>pokeName(members[k].id)).join(' / ') }}</summary>
      <small>{{ keys.map(k=>label(members[k])).join(' / ') }}</small>
    </details>
    <details v-if="history.length<3 && available.length" class="log">
      <summary>{{ t('补录一队','Log a team','出場チームを記録') }}</summary>
      <label>{{ t('已使用的成员','Pokémon used','出場したポケモン') }}
        <select class="pc-select" data-used :value="''" @change="selected.push(Number($event.target.value));$event.target.value=''">
          <option value="" disabled>{{ t('选择成员','Add Pokémon','ポケモンを選ぶ') }}</option>
          <option v-for="m in available" :key="m.key" :value="m.key" :disabled="!canAdd(m)">{{ label(m) }}</option>
        </select>
      </label>
      <button v-for="k in selected" :key="k" type="button" @click="selected=selected.filter(n=>n!==k)">{{ label(members[k]) }} ×</button>
      <button type="button" :disabled="!selected.length" data-save @click="record(selected)">{{ t('记为一次','Save attack','1回分を保存') }}</button>
    </details>
    <p v-if="history.length===3" role="status">{{ t('今天已打满，等本盾下一次重置。','No attacks left on this shield today.','このシールドの本日分は終了しました。') }}</p>
    <p v-else-if="!available.length">{{ t('没有可用成员。','No available Pokémon.','出場できるポケモンがいません。') }}</p>
    <template v-else-if="proposal">
      <div class="row" role="status">
        <strong>{{ t('下一队 · 游戏自动选队规则','Next team · in-game auto pick','次のチーム・ゲーム内の自動選出') }}</strong>
        <b>{{ t('预计伤害','Expected damage','予想ダメージ') }} {{ Math.round(proposal.expected).toLocaleString('en-US') }}</b>
      </div>
      <div class="picks">
        <div v-for="{m,mul} in proposal.slots" :key="m.key" data-slot>
          <PokedexSprite :mon-id="m.id" :shiny="m.shiny" alt="" />
          <span>{{ m.shiny?'★ ':'' }}{{ pokeName(m.id) }} <b v-if="mul>1">×{{ mul }}</b>
            <small>Lv.{{ m.level }} R{{ m.rank }} · Box {{ m.key+1 }}</small></span>
        </div>
      </div>
      <button type="button" class="save" data-record @click="record(proposal.slots.map(r=>r.m.key))">{{ t('已在游戏出战，记下这队','Log this team after attacking in game','ゲームで出場したこのチームを記録') }}</button>
    </template>
  </div>
</template>

<style scoped>
.attacks {padding:12px;border:1px solid var(--vp-c-divider);border-radius:12px;}
.row,.picks>div {display:flex;align-items:center;gap:6px;}
.row {justify-content:space-between;flex-wrap:wrap;margin:6px 0;}
b,summary,button {color:var(--vp-c-brand-1);}
small {display:block;color:var(--vp-c-text-2);line-height:1.55;}
button,select {max-width:100%;min-height:38px;border:1px solid var(--vp-c-divider);border-radius:8px;padding:5px 9px;margin:3px;}
select.pc-select {padding:0 32px 0 9px;}
button:disabled {opacity:.5;}
summary {cursor:pointer;padding:6px 0;}
.picks {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr));gap:5px;margin:8px 0;}
.picks>div {padding:6px;border-radius:8px;background:var(--vp-c-bg-soft);}
.picks img {width:40px;height:40px;image-rendering:pixelated;}
.save {width:100%;margin:4px 0;background:var(--vp-c-brand-soft);font-weight:600;}
</style>
