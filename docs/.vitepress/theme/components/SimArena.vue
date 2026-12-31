<script setup>
import {computed} from 'vue';
import {withBase} from 'vitepress';
import PokedexSprite from './PokedexSprite.vue';
import {useLocale} from '../utils/i18n';
import dex from '../../data/pokemon-index.json';

const props=defineProps({mode:String,modeLabel:String,night:Boolean,title:String,subtitle:String,party:Array,foes:Array,canChoose:Boolean,open:Boolean,compact:Boolean});
defineEmits(['toggle']);
const {t,isEn,isJa,typeName}=useLocale();
const opponent=computed(()=>props.foes.at(-1));
const terrain=computed(()=>{
  const type=dex[opponent.value?.[0]]?.types[0];
  if(props.night||['underground','worldboss','worldCatch'].includes(props.mode))return 'moon';
  return ({psychic:'moon',ghost:'moon',dark:'moon',ice:'snow',fire:'desert',ground:'desert',rock:'desert',
    water:'sea',flying:'sea',normal:'flower',fairy:'flower'})[type]||'forest';
});
</script>

<template>
  <div class="arena" :class="{compact}" :style="{'--scene':'url('+withBase('/home/'+terrain+'.png')+')'}">
    <div class="screen" aria-hidden="true">
      <template v-if="opponent">
        <div v-if="party.length" class="pad player"><slot name="member" :member="party[0]"><PokedexSprite :mon-id="party[0].id" alt=""/></slot></div>
        <b v-if="party.length">VS</b>
        <div class="pad rival"><PokedexSprite :mon-id="opponent[0]" alt=""/></div>
      </template>
      <div class="formation" :class="{wide:party.length>3}" v-else>
        <template v-for="(p,i) in party" :key="i">
          <slot name="member" :member="p"><PokedexSprite :mon-id="p.id" alt=""/></slot>
        </template>
      </div>
    </div>
    <div class="hud">
      <small>{{ subtitle }}</small>
      <div class="arena-title">
        <strong>{{ title }}</strong>
        <FeatureVersion v-if="!compact" :key="mode" :feature="'sim/'+mode" :label="modeLabel"/>
      </div>
      <div class="meta" v-if="opponent&&foes.length===1">
        <span v-if="opponent[1]">Lv.{{ opponent[1] }}</span>
        <span v-for="x in (isJa ? dex[opponent[0]].types.map(k=>typeName(k)) : isEn ? dex[opponent[0]].types : dex[opponent[0]].typesZh)" :key="x">{{ x }}</span>
      </div>
      <button v-if="canChoose" type="button" :aria-expanded="open" @click="$emit('toggle')">{{ open?t('收起首领列表','Close list','ボス一覧を閉じる'):t('切换首领','Choose boss','ボスを変更') }} {{ open?'▴':'▾' }}</button>
    </div>
  </div>
</template>

<style scoped>
.arena {position:relative;isolation:isolate;overflow:hidden;border-radius:13px;background:#102846;color:white;display:flex;align-items:center;min-height:165px;box-shadow:0 3px 0 #0a1c35}
.screen {position:absolute;inset:0 0 0 36%;display:flex;align-items:center;justify-content:space-evenly;padding:0 2% 0 9%;background-image:var(--scene);background-position:center;background-size:100% 100%;image-rendering:pixelated}
.screen::before {content:"";position:absolute;inset:0;background:linear-gradient(102deg,#102846 0%,#102846 9%,#102846b0 9%,transparent 30%),linear-gradient(transparent 65%,#02183755)}
.screen b {font:italic 1000 30px/1 system-ui;z-index:1;color:#ffe285;transform:rotate(-8deg);text-shadow:0 3px #132544,2px 0 #132544,-2px 0 #132544,0 -2px #132544}
.pad {position:relative;display:grid;place-items:end center;width:33%;height:78%;margin-top:12px}
.pad::before {content:"";position:absolute;bottom:3%;width:93%;height:20%;border-radius:50%;background:#15345566;border:2px solid #ffffff99;box-shadow:0 4px #0a1c384a}
.screen img {position:relative;image-rendering:pixelated;object-fit:contain;margin:0;filter:drop-shadow(0 4px 0 #12274752);width:124px;height:124px;max-width:100%;padding-bottom:7px}
.player img {transform:scaleX(-1)}
.formation {position:relative;display:flex;justify-content:center;align-items:end;width:100%;height:80%}
.formation img {width:min(30%,114px);min-width:0}
.hud {position:relative;display:grid;justify-items:start;gap:6px;width:45%;padding:16px 12px 16px 22px}
.hud small {color:#a7dcff;font-size:13px;font-weight:650;letter-spacing:.04em}
.hud strong {font-weight:850;font-size:clamp(19px,2.7cqi,28px);line-height:1.25;color:#fff;overflow-wrap:anywhere;max-width:100%}
.meta {display:flex;flex-wrap:wrap;gap:4px 7px;font-size:12px;line-height:1.6}
.meta span {background:#ffffff21;border-radius:5px;padding:0 7px;text-transform:capitalize}
.arena-title {display:flex;flex-wrap:wrap;align-items:center;gap:5px 10px;max-width:100%;min-width:0}
.hud>button {background:#ffdc87;color:#1d334f;border-radius:7px;box-shadow:inset 0 -3px #e39b46;padding:6px 12px;font-size:13px;font-weight:750;cursor:pointer;margin-top:3px}
.hud>button:hover {background:#ffebb1}
.arena.compact {min-height:124px;border-radius:10px 10px 0 0;box-shadow:none;border-bottom:3px solid #102846}
.compact .hud {padding-block:14px;gap:4px}
.compact .hud strong {font-size:clamp(21px,2.4cqi,26px)}
.compact .screen :deep(img) {position:relative;image-rendering:pixelated;object-fit:contain;margin:0;filter:drop-shadow(0 3px 0 #12274752);width:112px;height:108px;min-width:0}
.compact .formation {align-items:center}
.compact .formation :deep(img) {max-width:32%}
.compact .pad {margin-top:0;height:108px;align-items:center}
.compact .pad :deep(img) {max-width:100%}
.compact .pad.player :deep(img) {transform:scaleX(-1)}
@container(max-width:600px){
  .arena.compact {min-height:108px}
  .compact .hud {width:54%;padding:10px 0 10px 12px}
  .compact .hud small {font-size:11px;letter-spacing:0;line-height:1.3}
  .compact .hud strong {font-size:18px}
  .compact .formation {height:100%;flex-wrap:nowrap}
  .compact .formation :deep(img) {max-width:40%;height:76px}
  .compact .formation.wide {flex-wrap:wrap}
  .compact .formation.wide :deep(img) {width:33%;height:50px;padding:0}
  .compact .pad {width:42%;height:76px}
  .compact .pad :deep(img) {height:76px;max-width:125%}
  .compact .screen {left:40%;padding-left:10%}
  .arena {min-height:146px}
  .hud {width:54%;padding:11px 8px 11px 12px;gap:5px;text-shadow:0 1px 2px #102846}
  .hud button {text-shadow:none}
  .screen {left:38%;padding:0 0 0 13%}
  .screen::before {background:linear-gradient(95deg,#102846 8%,transparent 62%)}
  .screen img {height:83px;width:86px;max-width:115%}
  .screen b {font-size:18px}
  .pad {height:96px;width:40%}
  .formation {align-content:center;flex-wrap:wrap}
  .formation img {height:66px;width:33%}
  .meta {gap:3px}
  .meta span {padding:0 4px}
}
</style>
