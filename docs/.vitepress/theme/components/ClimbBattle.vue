<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import {towerMinimum} from '../utils/winStats.mjs';
import targets from '../../data/win-targets.json';

const props=defineProps({run:Object,mode:String,teamSize:Number,pct:Function,limit:Number});
const {t,typeName}=useLocale();
const factory=computed(()=>props.mode==='candy');
const last=computed(()=>props.run.end);
const caption=computed(()=>{
  const {claims,rare,bosses,bp}=props.run;
  return factory.value
    ?t(`领奖 ${claims} 次，获得 ${rare} 颗神奇糖果`,`${claims} ${claims===1?'reward stop':'reward stops'} · ${rare} Rare Candy`)
    :t(`击败 ${bosses} 名首领，僵局退出 ${props.run.exits} 次，本周首次通过可得 ${bp} BP`,
      `${bosses} bosses beaten · stalemate exits ${props.run.exits} · ${bp} BP for first clears this week`);
});
const stopTitle=computed(()=>{
  const {floor,theme}=last.value;
  if(factory.value){
    const next=Math.ceil(floor/targets.candy.reward)*targets.candy.reward;
    return t(`第 ${floor} 层战败，再赢 ${next-floor} 场就能在第 ${next} 层领奖`,
      `Lost on floor ${floor}, ${next-floor} ${next-floor===1?'win':'wins'} short of the reward on floor ${next}`);
  }
  const boss=floor%targets.tower.bossEvery===0;
  return t(`第 ${floor} 层${boss?'首领战':'普通战'}失利`,`Lost on floor ${floor} (${boss?'boss':'regular battle'})`)+
    ' · '+theme.map(type=>typeName(type)).join(' / ');
});

function entry(b){
  const format=Math.min(b.active,b.slots)+' '+t('对','vs')+' '+b.slots;
  if(!factory.value)return t(`开局 ${format}，备战的 ${b.active} 只还剩 ${props.pct(b.partyHp)} 体力。`,`${format} with ${b.active} ready at ${props.pct(b.partyHp)} combined HP. `);
  const available=props.teamSize>1?t(`我方剩 ${b.active} 只，`,`${b.active} of ${props.teamSize} available, `):'';
  const hp=props.pct(b.partyHp);
  return t(`开局 ${format}，${available}全队体力 ${hp}。`,`${format}, ${available}${hp} team HP at entry. `);
}
function actions(b){
  const labels={freeze:t('冰冻','freeze'),sleep:t('睡眠','sleep'),paralysis:t('麻痹','paralysis'),
    confusion:t('混乱','confusion'),poison:t('中毒','poison'),burn:t('灼伤','burn')};
  const parts=[];
  if(b.statuses.length){
    const status=b.statuses.map(key=>labels[key]).join(' / ');
    parts.push(t('进场时有队员处于'+status+'状态','Status on entry · '+status));
  }
  for(const [key,n] of Object.entries(b.missedActions)){
    parts.push(t(`因${labels[key]}少出手 ${n} 次`,`${n} missed ${n===1?'action':'actions'} due to ${labels[key]}`));
  }
  if(b.misses)parts.push(t(`我方未命中 ${b.misses} 次`,`Attacks missed · ${b.misses}`));
  if(b.allyCrits)parts.push(t(`我方暴击 ${b.allyCrits} 次`,`Team critical hits · ${b.allyCrits}`));
  if(b.foeCrits)parts.push(t(`对方暴击 ${b.foeCrits} 次`,`Opponent critical hits · ${b.foeCrits}`));
  return parts.join(t('，',' · '));
}
function crossing(b){
  if(b.exited)return t(`第 ${b.floor} 层僵局退出，仍进入下一层。`,`A stalemate exit on floor ${b.floor} still advanced the run.`);
  return t(`同在第 ${b.floor} 层，`,`On floor ${b.floor}, `)+entry(b)+
    t(`用 ${b.turns} 回合过关。`,`Cleared in ${b.turns} ${b.turns===1?'round':'rounds'}.`);
}
</script>

<template>
  <div class="review">
    <small>{{ caption }}</small>
    <template v-if="run.crossing">
      <p>{{ crossing(run.crossing) }}</p>
      <small>{{ actions(run.crossing) }}</small>
    </template>
    <template v-if="last">
      <b>{{ stopTitle }}</b>
      <p>{{ entry(last) }}{{ t(last.turns+' 回合后，对方还剩 '+last.remaining+' 只。','After '+last.turns+(last.turns===1?' round, ':' rounds, ')+last.remaining+'/'+last.teamSize+' opponents remained.') }}</p>
      <small>{{ actions(last) }}</small>
    </template>
    <p v-else-if="run.levelStop">{{ t(`第 ${run.levelStop} 层要求 Lv.${towerMinimum(run.levelStop)}，剩余成员等级不足，未进入战斗。`,`Floor ${run.levelStop} requires Lv.${towerMinimum(run.levelStop)}. No remaining member could enter.`) }}</p>
    <p v-else>{{ t('已通过模拟上限第 '+limit+' 层。','Cleared floor '+limit+', the simulation cutoff.') }}</p>
  </div>
</template>

<style scoped>
.review p {font-size:14px;line-height:1.55;margin:3px 0 0}
.review b {display:block;margin-top:9px}
.review small {display:block;font-size:13px;color:var(--quiet);line-height:1.55;margin-top:3px}
.review small:empty {display:none}
</style>
