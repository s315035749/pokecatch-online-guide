<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { pokemonSpriteId, shinySpriteUrl } from '../utils/sprite';
import { data as shinyFiles } from '../utils/shinySprites.data';
import PokedexSprite from './PokedexSprite.vue';
import { boxMembers } from '../utils/box.mjs';
import { editMoves } from '../utils/boxTeam/party.mjs';
import CaptureTime from './CaptureTime.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import BoxSwitchState from './BoxSwitchState.vue';

type Score = { n:number; wins:number; rate:number; avgTurns:number };
type Change = { key:string; disable?:string[]; restore?:string[] };
type Plan = {
  condition:{ autoSwitch:boolean; encounter?:string };
  catchRate?:number; openingSlots?:number;
  order:string[]; opening:string[]; changes:Change[];
  selected:Score;
};
const availableShiny = new Set(shinyFiles);
type Member = {id:number; shiny:boolean; level:number; rank:number; shinyBonus:number; ban:string[]};
const props=defineProps<{
  report:{plans:Plan[]; revision:number|string};
  box:Parameters<typeof boxMembers>[0]; revision:number|string;
}>();
const { t, tf, pokeName }=useLocale();
const plan=computed(()=>props.report.revision===props.revision?props.report.plans[0]:null);
const members=computed(()=>new Map<string,Member>(boxMembers(props.box).map((m:Member,i:number)=>[props.revision+':'+i,m])));
const score=computed(()=>plan.value?.selected);
const format=(n:number)=>Number(n.toFixed(2)).toString();
const pct=(p:number)=>format(p*100)+'%';
const lineup=computed(()=>{
  const p=plan.value;
  if(!p)return [];
  const leads=p.opening.slice(0,p.openingSlots??0);
  return p.order.map(key=>{
    const member=members.value.get(key)!;
    const edit=p.changes.find(change=>change.key===key);
    return {key,member,lead:leads.includes(key),restore:edit?.restore,
      ban:edit?editMoves(member,edit).ban:member.ban};
  });
});
</script>

<template>
  <section v-if="plan && score" class="eb-result" data-elite-result>
    <header>
      <div class="eb-heading">
        <strong>{{ score.wins ? t('推荐编队','Recommended team') : t('本次尝试','Team tested') }}</strong>
        <BoxSwitchState :enabled="plan.condition.autoSwitch" />
      </div>
      <div class="eb-score">
        <div>
          {{ plan.condition.encounter==='league' ? t('通关率','Clear rate') : t('胜率','Win rate') }}
          <b>{{ pct(score.rate) }}</b>
        </div>
        <span class="eb-secondary">
          {{ plan.condition.encounter==='league' ? tf('{won}/{n} 次通关','{won}/{n} clears',{won:score.wins,n:score.n}) : tf('{won}/{n} 胜','{won}/{n} wins',{won:score.wins,n:score.n}) }}
          · {{ tf('平均 {n} 回合','{n} turns on average',{n:format(score.avgTurns)}) }}
        </span>
      </div>
    </header>
    <div v-if="plan.catchRate" class="eb-capture" data-elite-capture>
      <strong>{{ tf('每次进场预计捕获率 {p}','Catch chance per encounter {p}',{p:pct(score.rate*plan.catchRate)}) }}</strong>
      <span>{{ tf('击败后每球 {p}','Per throw after a win {p}',{p:pct(plan.catchRate)}) }}</span>
      <span v-if="plan.condition.encounter==='roam'">{{ t('不计树果和大师球','Without berries or a Master Ball') }}</span>
      <span v-else-if="plan.condition.encounter==='zone'">{{ t('不计树果加成','Without berry bonuses') }}</span>
    </div>
    <CaptureTime v-if="plan.catchRate" :condition="plan.condition" :stats="{...score,catchRate:plan.catchRate}" />
    <p v-if="score.wins===0" class="eb-warning" data-elite-zero>
      {{ t('本次模拟未获胜，请尝试较低难度或调整队伍。','No wins in this sample. Try an easier difficulty or a different team.') }}
    </p>
    <ol class="eb-order" data-elite-input :aria-label="t('编队顺序','Party order')">
      <li v-for="({key,member,lead,ban,restore},i) in lineup" :key="key">
        <span class="eb-position">{{ i+1 }}</span>
        <img v-if="member.shiny && availableShiny.has(`${pokemonSpriteId(member.id)}.png`)"
          :src="shinySpriteUrl(member.id)" alt="" width="40" height="40" />
        <PokedexSprite v-else :mon-id="member.id" alt="" width="40" height="40" />
        <div>
          <strong>{{ pokeName(member.id) }} <span v-if="member.shiny" class="eb-shiny" :aria-label="t('异色','Shiny')">★</span></strong>
          <b v-if="lead" class="eb-lead">{{ t('首发','Lead') }}</b>
          <div class="eb-secondary">Lv.{{ member.level }} · R{{ member.rank }}<template v-if="member.shiny"> · {{ t('图鉴','Dex') }} +{{ member.shinyBonus }}%</template></div>
          <BoxMoveSettings :ban="ban" :restore="restore" />
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.eb-result{container-type:inline-size;display:grid;gap:12px;min-width:0;color:var(--vp-c-text-1);font-size:14px;line-height:1.55;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.eb-result header,.eb-heading,.eb-score{display:flex;align-items:center;justify-content:space-between;gap:4px 12px;flex-wrap:wrap}
.eb-heading,.eb-score{justify-content:flex-start}
.eb-heading>strong{font-size:18px}
.eb-score>div{display:flex;align-items:center;gap:6px}
.eb-score{color:var(--vp-c-brand-1);font-weight:600}
.eb-capture{display:flex;align-items:center;flex-wrap:wrap;gap:4px 16px;padding:8px 12px;border-radius:8px;background:var(--vp-c-brand-soft);font-size:14px}
.eb-capture strong{color:var(--vp-c-brand-1)}
.eb-score b{font-size:26px;line-height:1.2}
.eb-secondary{color:var(--vp-c-text-2);font-size:13px}
.eb-result .eb-order{list-style:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0;padding:0}
.eb-result .eb-order li{display:flex;align-items:center;gap:5px;margin:0;padding:8px 6px;min-width:0;border:1px solid var(--pc-border);border-radius:var(--pc-r-md);background:var(--pc-surface)}
.eb-position{font-size:12px;font-weight:700;color:var(--vp-c-brand-1)}
.eb-order img{margin:0;flex:none;object-fit:contain;image-rendering:pixelated}
.eb-order .eb-secondary{font-size:12px}
.eb-shiny,.eb-warning{color:var(--pc-warn)}
.eb-lead{font-size:12px;color:var(--vp-c-brand-1);background:var(--vp-c-brand-soft);padding:2px 5px;margin-left:4px;border-radius:4px}
.eb-result p{margin:0;font-size:13px;line-height:1.6}
@container (max-width:655px){.eb-result .eb-order{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (max-width:425px){.eb-result .eb-order{grid-template-columns:1fr}}
</style>
