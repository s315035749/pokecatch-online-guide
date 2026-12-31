<script setup>
import {withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {useDomainI18n} from '../utils/domainI18n';
import {caveNames} from '../utils/undergroundThemes.mjs';
import PokemonSlot from './PokemonSlot.vue';
import TrainingGuest from './TrainingGuest.vue';

const props=defineProps(['row','input','revision']);
const {t,tf,pokeName}=useLocale();
const {trUgTheme}=useDomainI18n();
const unknown=()=>t('旧记录缺少信息','Missing from earlier record', '旧記録に情報がありません');
function cave(trip){
  const name=Object.hasOwn(caveNames,trip.theme)?trUgTheme(caveNames[trip.theme]):unknown();
  return Number.isInteger(trip.slot)?tf('坑 {n}','Bay {n}',{n:trip.slot+1}, '枠{n}')+' · '+name:name;
}
// A recorded order contains revision:index keys and, for the guest only,
// loan:revision:owner:key. Never substitute a current offer or another Box.
function team({order,loan}){
  const revision=props.revision;
  const guestKey=loan?.owner!=null && loan.key!=null?'loan:'+revision+':'+loan.owner+':'+loan.key:null;
  return [0,1,2].map(slot=>{
    const key=order?.[slot];
    if(typeof key!=='string')return;
    const guest=key===guestKey;
    const index=Number(key.split(':')[1]);
    const owned=props.input?.revision===revision && key===revision+':'+index;
    const m=guest?loan:owned?props.input.box?.mons[index]:null;
    if(!m?.id || typeof m.shiny!=='boolean')return;
    const name=pokeName(m.id);
    const title=[name,m.shiny?t('异色','Shiny', '色違い'):t('普通色','Regular', '通常色'),guest&&t('借员','Guest', 'レンタル')].filter(Boolean).join(' · ');
    return {id:m.id,shiny:m.shiny,guest,name,title};
  });
}
</script>

<template>
  <div class="ug-recorded" role="group">
    <div v-for="trip in row.trips" :key="trip.slot" class="ug-party" :data-dispatched-bay="trip.slot">
      <img v-if="Object.hasOwn(caveNames,trip.theme)" class="rock" :src="withBase('/underground/rock-'+trip.theme+'.png')"
        :alt="cave(trip)" :title="cave(trip)" width="44" height="36" />
      <span v-else role="img" :aria-label="cave(trip)" :title="cave(trip)" class="rock">?</span>
      <span v-for="(member,i) in team(trip)" :key="i" class="avatar" role="img" :data-guest="member?.guest||undefined"
        :title="member?.title??unknown()" :aria-label="member?.title??unknown()">
        <PokemonSlot v-if="member" variant="avatar" size="sm" :id="member.id" :name="member.name" :shiny="member.shiny" disable-dex-link />
        <template v-else>?</template>
        <TrainingGuest v-if="member?.guest" class="borrowed" borrowed aria-hidden="true" />
      </span>
    </div>
  </div>
</template>

<style scoped>
.ug-recorded{display:flex;flex-wrap:wrap;gap:6px 12px;margin:6px 0;}
.ug-party{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-items:center;width:min(100%,200px);padding:3px 4px;gap:3px;border-radius:10px;background:var(--pc-surface);}
.rock,.avatar{display:grid;place-items:center;min-width:0;margin:0;height:42px;position:relative;}
.rock{width:100%;image-rendering:pixelated;object-fit:contain;padding-right:6px;border-right:1px solid var(--keyline);}
.avatar :deep(.ps-avatar-chip){pointer-events:none;width:100%;min-width:0;padding:0;background:transparent;border:0;}
.avatar :deep(.ps-sprite-av){max-width:100%;object-fit:contain;}
.borrowed{position:absolute;top:-2px;left:-2px;}
</style>
