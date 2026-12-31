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
    ?t(`领奖 ${claims} 次，获得 ${rare} 颗神奇糖果`,`${claims} ${claims===1?'reward stop':'reward stops'} · ${rare} Rare Candy`, `報酬を${claims}回受け取り、ふしぎなアメを${rare}個獲得`)
    :t(`击败 ${bosses} 名首领，本周首次通过可得 ${bp} BP`,
      `${bosses} bosses beaten · ${bp} BP for first clears this week`, `ボスを${bosses}人倒し、今週の初回クリアで${bp} BP`);
});
const stopTitle=computed(()=>{
  const {floor,theme}=last.value;
  if(factory.value){
    const next=Math.ceil(floor/targets.candy.reward)*targets.candy.reward;
    return t(`第 ${floor} 层战败，再赢 ${next-floor} 场就能在第 ${next} 层领奖`,
      `Lost on floor ${floor}, ${next-floor} ${next-floor===1?'win':'wins'} short of the reward on floor ${next}`, `第${floor}階で敗北。あと${next-floor}勝で第${next}階の報酬`);
  }
  const boss=floor%targets.tower.bossEvery===0;
  return t(`第 ${floor} 层${boss?'首领战':'普通战'}失利`,`Lost on floor ${floor} (${boss?'boss':'regular battle'})`, `第${floor}階の${boss?'ボス戦':'通常戦'}で敗北`)+
    ' · '+theme.map(type=>typeName(type)).join(' / ');
});

function entry(b){
  const format=Math.min(b.active,b.slots)+' '+t('对','vs', '対')+' '+b.slots;
  if(!factory.value)return t(`开局 ${format}，备战的 ${b.active} 只还剩 ${props.pct(b.partyHp)} 体力。`,`${format} with ${b.active} ready at ${props.pct(b.partyHp)} combined HP. `, `開始時は${format}。戦える${b.active}匹の合計HPは残り${props.pct(b.partyHp)}。`);
  const available=props.teamSize>1?t(`我方剩 ${b.active} 只，`,`${b.active} of ${props.teamSize} available, `, `味方は残り${b.active}匹、`):'';
  const hp=props.pct(b.partyHp);
  return t(`开局 ${format}，${available}全队体力 ${hp}。`,`${format}, ${available}${hp} team HP at entry. `, `開始時は${format}。${available}チームの残りHPは${hp}。`);
}
function actions(b){
  const labels={freeze:t('冰冻','freeze', 'こおり'),sleep:t('睡眠','sleep', 'ねむり'),paralysis:t('麻痹','paralysis', 'まひ'),
    confusion:t('混乱','confusion', 'こんらん'),poison:t('中毒','poison', 'どく'),burn:t('灼伤','burn', 'やけど')};
  const parts=[];
  if(b.statuses.length){
    const status=b.statuses.map(key=>labels[key]).join(' / ');
    parts.push(t('进场时有队员处于'+status+'状态','Status on entry · '+status, '開始時に'+status+'の仲間がいた'));
  }
  for(const [key,n] of Object.entries(b.missedActions)){
    parts.push(t(`因${labels[key]}少出手 ${n} 次`,`${n} missed ${n===1?'action':'actions'} due to ${labels[key]}`, `${labels[key]}で${n}回行動できず`));
  }
  if(b.misses)parts.push(t(`我方未命中 ${b.misses} 次`,`Attacks missed · ${b.misses}`, `味方の攻撃ミス ${b.misses}回`));
  if(b.allyCrits)parts.push(t(`我方暴击 ${b.allyCrits} 次`,`Team critical hits · ${b.allyCrits}`, `味方が急所に当てた回数 ${b.allyCrits}回`));
  if(b.foeCrits)parts.push(t(`对方暴击 ${b.foeCrits} 次`,`Opponent critical hits · ${b.foeCrits}`, `相手が急所に当てた回数 ${b.foeCrits}回`));
  return parts.join(t('，',' · ', '、'));
}
function crossing(b){
  return t(`同在第 ${b.floor} 层，`,`On floor ${b.floor}, `, `同じ第${b.floor}階を`)+entry(b)+
    t(`用 ${b.turns} 回合过关。`,`Cleared in ${b.turns} ${b.turns===1?'round':'rounds'}.`, ` ${b.turns}ターンでクリア。`);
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
      <p>{{ entry(last) }}{{ t(last.turns+' 回合后，对方还剩 '+last.remaining+' 只。','After '+last.turns+(last.turns===1?' round, ':' rounds, ')+last.remaining+'/'+last.teamSize+' opponents remained.', last.turns+'ターン後、相手は残り'+last.remaining+'匹。') }}</p>
      <small v-if="last.stalled">{{ t('僵局判定时，我方按存活人数折算的剩余体力比例未超过对方。','At the stalemate check, your HP share adjusted for survivors did not exceed the opponent’s.', '膠着時の判定で、生存数を反映した味方の残りHPの割合が相手を上回りませんでした。') }}</small>
      <small>{{ actions(last) }}</small>
    </template>
    <p v-else-if="run.levelStop">{{ t(`第 ${run.levelStop} 层要求 Lv.${towerMinimum(run.levelStop)}，剩余成员等级不足，未进入战斗。`,`Floor ${run.levelStop} requires Lv.${towerMinimum(run.levelStop)}. No remaining member could enter.`, `第${run.levelStop}階はLv.${towerMinimum(run.levelStop)}以上が必要です。残ったメンバーが条件を満たさず、戦闘に入れませんでした。`) }}</p>
    <p v-else>{{ t('已通过模拟上限第 '+limit+' 层。','Cleared floor '+limit+', the simulation cutoff.', 'シミュレーション上限の'+limit+'階をクリアしました。') }}</p>
  </div>
</template>

<style scoped>
.review p {font-size:14px;line-height:1.55;margin:3px 0 0}
.review b {display:block;margin-top:9px}
.review small {display:block;font-size:13px;color:var(--quiet);line-height:1.55;margin-top:3px}
.review small:empty {display:none}
</style>
