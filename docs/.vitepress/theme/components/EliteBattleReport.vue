<script>
// The deep sample resolves a single victory to 0.01 percentage points.
export function battleRate({wins,n}){
  return (wins*100/n).toFixed(n===10000?2:1)+'%';
}
</script>

<script setup>
import {computed} from 'vue';
import {useLocale} from '../utils/i18n';
import {captureMetrics} from '../utils/captureClock.mjs';
import {pokemonSpriteId,shinySpriteUrl} from '../utils/sprite';
import {data as shinyFiles} from '../utils/shinySprites.data';
import meta from '../../data/meta.json';
import index from '../../data/pokemon-index.json';
import PokedexSprite from './PokedexSprite.vue';
import TrainingRow from './TrainingRow.vue';

const props=defineProps({condition:Object,stats:Object,team:Array,guestIndex:Number,simulator:Boolean,restores:Array,goal:String,misses:Number});
const {t}=useLocale();
const availableShiny=new Set(shinyFiles);
const league=computed(()=>(props.condition.encounter??props.condition.mode)==='league');
const capture=computed(()=>props.stats.catchRate>0?captureMetrics(props.condition,props.stats,{misses:props.misses??0}):null);
// The same input position indexes the party, its meters, and the parent's member slot.
// Old Box batches can have aggregate scores but no per-member observations.
const hasMembers=computed(()=>props.stats.damage?.length===props.team.length&&props.stats.alive?.length===props.team.length);
const totalDamage=computed(()=>props.stats.damage.reduce((total,d)=>total+d,0));
const share=i=>totalDamage.value?props.stats.damage[i]/totalDamage.value:0;
const fainted=computed(()=>{
  const {avgFainted,alive,n}=props.stats;
  return avgFainted??(alive?alive.reduce((losses,count)=>losses+(n-count),0)/n:null);
});
const count=n=>Math.round(n).toLocaleString('en-US');
const averageDamage=n=>n>0&&n<0.5?'<1':count(n);
function pct(rate){
  if(rate>0&&rate<0.0005)return '<0.1%';
  if(rate<1&&rate>=0.9995)return '>99.9%';
  return (rate*100).toFixed(1)+'%';
}
function duration(seconds){
  if(seconds==null)return '—';
  const s=Math.round(seconds);
  if(s<60)return s+t(' 秒',' s', '秒');
  if(s<3600)return Math.floor(s/60)+t(' 分',' min', '分')+(s%60?' '+s%60+t(' 秒',' s', '秒'):'');
  const minutes=Math.round(s/60);
  return count(Math.floor(minutes/60))+t(' 小时',' h', '時間')+(minutes%60?' '+minutes%60+t(' 分',' min', '分'):'');
}
</script>

<template>
  <div class="elite-report">
    <div class="numbers">
      <div class="dial" :style="{'--value':stats.rate*100+'%'}">
        <small>{{ league?t('通关率','Clear rate', 'クリア率'):t('击败率','Win rate', '撃破率') }}</small>
        <strong :class="{deep:stats.n===10000}">{{ battleRate(stats) }}</strong>
      </div>
      <div><small>{{ league?t('通关 / 战败','Clears / losses', 'クリア / 敗北'):t('胜 / 负','Wins / losses', '勝 / 敗') }}</small><b>{{ count(stats.wins) }} / {{ count(stats.n-stats.wins-(goal?stats.exits||0:0)) }}</b>
        <small v-if="goal&&stats.exits">{{ t('退出','Exits','途中終了') }} {{ count(stats.exits) }}</small></div>
      <div><small>{{ t('场均伤害','Avg. damage', '平均ダメージ') }}</small><b>{{ averageDamage(stats.avgDamage) }}</b></div>
      <div><small>{{ stats.avgWinTurns===undefined?t('平均回合','Avg. rounds', '平均ターン数'):t('全场平均回合','Avg. rounds per attempt', '全戦平均ターン数') }}</small><b>{{ stats.avgTurns.toFixed(stats.n===10000?2:1) }}</b></div>
      <div><small>{{ t('平均阵亡','Avg. fainted', '平均ひんし数') }}</small><b>{{ fainted==null?'—':Number(fainted.toFixed(2))+t(' 只','', '匹') }}</b></div>
    </div>
    <div v-if="stats.catchRate>0&&(!goal||goal==='capture')" class="capture">
      <div><small>{{ t('基础捕捉率','Base catch rate', '基本捕獲率') }}</small><strong>{{ capture?.baseRate==null?'—':Number((capture.baseRate*100).toFixed(4))+'%' }}</strong></div>
      <div><small>{{ t('单次挑战时间（4×）','Time per attempt (4×)', '1戦の所要時間（4倍速）') }}</small><b>{{ duration(capture?.battleSeconds) }}</b></div>
      <div><small>{{ t('期望捕捉挑战次数','Expected attempts to catch', '捕獲までの予想挑戦回数') }}</small><b>{{ capture?.attempts==null?(stats.wins===0?t('样本无胜场','No wins', '勝利なし'):'—'):capture.attempts.toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1}) }}</b></div>
      <div v-if="!goal"><small>{{ t('期望捕捉总挑战时间','Expected total battle time to catch', '捕獲までの予想合計時間') }}</small><b>{{ duration(capture?.totalSeconds) }}</b></div>
    </div>
    <small v-if="goal==='capture'">{{ t('只模拟到战斗结算，投球和实捕未实测。','Battles end at settlement. Throws and catches are not sampled.','戦闘終了までを集計。投球と捕獲成功は未計測です。') }}</small>
    <slot name="setup"/>
    <div class="metrics">
      <span v-if="stats.avgWinTurns!==undefined">{{ t('胜场平均回合','Avg. rounds per win', '勝利時の平均ターン数') }} {{ stats.avgWinTurns==null?'—':stats.avgWinTurns.toFixed(2) }}</span>
      <span v-if="stats.min!=null&&stats.max!=null">{{ t('伤害范围','Damage range', 'ダメージ幅') }} {{ count(stats.min) }}–{{ count(stats.max) }}</span>
      <span v-if="league&&stats.avgCleared!=null">{{ t('场均击败数','Avg. knockouts', '1戦あたりの平均撃破数') }} {{ stats.avgCleared.toFixed(1) }}</span>
      <small v-if="!hasMembers">{{ t('此结果缺少队员统计，重新模拟可查看。','Run the simulation again for individual stats.', 'この結果には個別の集計がありません。再度シミュレーションすると表示できます。') }}</small>
      <small v-else-if="league">{{ t('阵亡和存活率按每次挑战结束时统计。','Faints and survival are measured at the end of each run.', 'ひんし数と生存率は各挑戦の終了時に集計します。') }}</small>
    </div>
    <div class="performance">
      <article v-for="(m,i) in team" :key="i" :style="{'--element':meta.types[index[m.id].types[0]].color}">
        <TrainingRow class="identity" :member="m" :simulator="simulator"
          :ban="m.ban" :restore="restores?.[i]"
          :guest="guestIndex == null ? m.eliteGuest || m.source === 'loan' : guestIndex === i">
          <template #sprite>
            <img v-if="m.shiny&&availableShiny.has(pokemonSpriteId(m.id)+'.png')" :src="shinySpriteUrl(m.id)" alt=""/>
            <PokedexSprite v-else :mon-id="m.id" alt=""/>
          </template>
          <small v-if="hasMembers">{{ t('场均伤害','Avg. damage', '平均ダメージ') }} {{ averageDamage(stats.damage[i]/stats.n) }}</small>
        </TrainingRow>
        <slot name="member" :i="i"/>
        <div v-if="hasMembers" class="damage-meter"><i :style="{width:share(i)*100+'%'}"></i></div>
        <div v-if="hasMembers" class="ratios">
          <small>{{ t('伤害占比','Share', 'ダメージ割合') }} <b>{{ pct(share(i)) }}</b></small>
          <small>{{ t('存活率','Survival', '生存率') }} <b>{{ pct(stats.alive[i]/stats.n) }}</b></small>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.elite-report {container-type:inline-size;min-width:0;color:var(--vp-c-text-1);font-size:14px;line-height:1.55;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
small {display:block;color:var(--vp-c-text-2);font-size:13px;line-height:1.5}
.numbers,.capture {display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;padding:14px 16px;border-radius:12px}
.numbers {align-items:center;background:var(--tint);margin-bottom:8px}
.numbers b {display:block;margin-top:3px;font-size:17px}
.dial {position:relative;display:grid;place-content:center;width:105px;aspect-ratio:1;background:conic-gradient(var(--accent) var(--value),var(--pc-border) 0);border-radius:50%;text-align:center}
.dial::before {content:"";position:absolute;inset:8px;background:var(--pc-surface);border-radius:50%}
.dial :is(small,strong) {position:relative}
.dial strong {color:var(--accent);font-size:21px;line-height:1.3;white-space:nowrap}
.dial strong.deep {font-size:18px}
.capture {grid-template-columns:repeat(4,minmax(0,1fr));background:var(--pc-surface);margin:12px 0;border:1px solid var(--pc-border)}
.capture>div {display:flex;flex-direction:column;justify-content:space-between;gap:4px;font-size:16px}
.capture strong {color:var(--accent);font-size:18px}
.metrics,.ratios {display:flex;align-items:center;gap:5px 10px}
.metrics {flex-wrap:wrap;gap:6px 18px;margin:12px 0}
.performance {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(265px,100%),1fr));gap:10px}
.performance article {border:1px solid var(--pc-border);border-radius:10px;background:var(--pc-surface);padding:10px 14px;display:flex;flex-direction:column;gap:5px;min-width:0}
.identity img {flex:none;width:50px;height:50px;margin:0;object-fit:contain;image-rendering:pixelated;border-radius:50%;background:color-mix(in srgb,var(--element) 18%,transparent)}
.performance article:has(.identity.loan) {border-color:var(--vp-c-brand-1)}
.damage-meter {margin-top:auto;background:var(--tint);border-radius:6px;height:8px;overflow:hidden}
.damage-meter i {display:block;height:100%;background:linear-gradient(90deg,var(--element),color-mix(in srgb,var(--element) 55%,var(--accent)))}
.ratios {justify-content:space-between;flex-wrap:wrap}
.ratios b {color:var(--vp-c-text-1)}
@container (max-width:700px){
  .numbers {grid-template-columns:auto 1fr 1fr}
  .numbers .dial {grid-row:1/3}
  .capture {grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width:425px){
  .numbers,.capture {padding:10px}
  .numbers {grid-template-columns:auto minmax(0,1fr);gap:4px 12px}
  .numbers .dial {grid-row:1/5;width:94px}
  .dial strong {font-size:18px}
  .dial strong.deep {font-size:16px}
  .numbers>div:not(.dial) {display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0 5px}
  .numbers small {font-size:12px}
  .numbers b,.capture b {font-size:14px;margin-top:0}
}
</style>
