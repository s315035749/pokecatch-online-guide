<script setup>
import {computed,ref} from 'vue';
import {useLocale} from '../utils/i18n';
import {simMembers} from '../utils/ja-sim.mjs';
import PokedexSprite from './PokedexSprite.vue';

const locale=useLocale();
const {t,pokeName}=locale;
const props=defineProps({opponent:Boolean,team:Array});
const query=defineModel({type:String,required:true});
const emit=defineEmits(['choose']);
const input=ref(null);
const matches=computed(()=>simMembers(query.value,locale));
const used=id=>props.team?.some(m=>m.id===id);
function confirm(e){
  if(e.isComposing||matches.value.length!==1)return;
  const {id}=matches.value[0];
  if(!used(id))emit('choose',id);
}
defineExpose({focus:()=>input.value.focus()});
</script>

<template>
  <div class="search">
    <slot/>
    <input ref="input" type="search" v-model="query" @keydown.enter="confirm"
      :aria-label="opponent?t('搜索对手','Find opponent','相手を検索'):t('搜索宝可梦','Find Pokémon','ポケモンを検索')"
      :placeholder="opponent?t('输入对手名称或编号','Enter opponent name or ID','相手の名前または番号'):t('搜索中文名、英文名或图鉴编号','Search by name or Pokédex number','名前または図鑑番号で検索')"/>
    <template v-if="query.trim()">
      <small role="status">{{ matches.length?t('共 '+matches.length+' 个匹配结果',matches.length+(matches.length===1?' match':' matches'),matches.length+'件見つかりました'):
        t('未找到宝可梦，请换个名称或编号。','No matches. Try another name or number.','見つかりません。別の名前や番号をお試しください。') }}</small>
      <div v-if="matches.length" :key="query" class="matches">
        <button v-for="p in matches" :key="p.id" type="button" :disabled="used(p.id)" @click="emit('choose',p.id)">
          <PokedexSprite :mon-id="p.id" loading="lazy" alt=""/>{{ pokeName(p.id) }} <small>#{{ p.num }}</small>
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.search {margin-top:10px}
input,button {color:inherit;font:inherit;background:var(--pc-surface);border:1px solid var(--line);border-radius:7px}
input {width:100%;padding:8px 11px;line-height:1.5}
small {font-size:13px;color:var(--quiet)}
.search>small {display:block;margin:7px 0}
.matches {display:flex;flex-wrap:wrap;gap:5px;max-height:270px;overflow:auto;padding:3px;overscroll-behavior:contain;scrollbar-color:var(--accent) var(--tint)}
.matches button {display:flex;align-items:center;gap:5px;padding:2px 8px 2px 2px;cursor:pointer;font-weight:600;text-align:left}
.matches button:not(:disabled):hover {background:var(--tint);border-color:var(--accent)}
.matches button:disabled {opacity:.45;cursor:default}
.matches img {width:36px;height:36px;image-rendering:pixelated;object-fit:contain;margin:0}
</style>
