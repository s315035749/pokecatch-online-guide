<script setup>
import {computed,ref} from 'vue';
import targets from '../../data/win-targets.json';
import {useLocale} from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { routeJapanese } from '../utils/ja-route.mjs';
import PokedexSprite from './PokedexSprite.vue';

const props=defineProps({mode:String,result:Object,pct:Function});
const {t,pokeName,typeName}=useLocale();
const { jaRouteTerm } = routeJapanese(useDomainI18n().trTerm);
const chapter=props.mode==='chapter';
const {battles,frequent,hardest}=props.result.route;
const stops=battles.filter(b=>b.loss.n).sort((a,b)=>b.loss.n-a.loss.n||a.entered-b.entered);
const highest=battles.find(b=>b.key===hardest);
const selected=ref(frequent),expanded=ref(false),panel=ref(null);
const current=computed(()=>battles.find(b=>b.key===selected.value));
const shown=computed(()=>{
  if(!chapter||expanded.value)return battles;
  return stops.length?stops.slice(0,3):[battles.at(-1)];
});
const finalPosition=computed(()=>{
  const {first,last}=battles.at(-1);
  const range=first===last?first:first+'–'+last;
  return t('第 '+range+' 战','Battle '+range, '第'+range+'戦');
});
const count=n=>n.toLocaleString('en-US');
const rate=row=>props.pct(row.loss.n/row.entered);
const label=row=>{
  const where=chapter&&row.final?t('章末战','Final battle', '章の最終戦'):t('第 '+row.first+' 战','Battle '+row.first, '第'+row.first+'戦');
  const gym=targets.gyms.find(g=>g.id===row.gym);
  const who=gym?t(gym.name,gym.english, jaRouteTerm(gym.name)):row.opponent?pokeName(row.opponent):
    row.kind==='trainer'?t('训练家','Trainer', 'トレーナー'):t('野生对手','Wild', '野生ポケモン');
  return where+' · '+who;
};
function inspect(row){
  selected.value=row.key;
  panel.value.focus({preventScroll:true});
  panel.value.scrollIntoView({block:'start'});
}

const effects=computed(()=>[
  ...(chapter?[['hp',t('平均进场体力','Mean HP at entry', '開始時の平均HP')]]:[]),
  ...(chapter&&props.result.damage.length>1?[['short',t('进场时已有队员倒下','Started short-handed', '開始時にすでにひんしの仲間あり')]]:[]),
  ['blocked',t('因异常少出手','Lost actions to status', '状態異常で行動できず')],
  ['missed',t('我方攻击未命中','Team missed an attack', '味方の攻撃が外れた')],
  ['crit',t('对手打出暴击','Foe scored a critical hit', '相手の攻撃が急所に当たった')]
]);
const status={
  freeze:t('冰冻','freeze', 'こおり'),paralysis:t('麻痹','paralysis', 'まひ'),sleep:t('睡眠','sleep', 'ねむり'),
  confusion:t('混乱自伤','confusion damage', 'こんらんで自分を攻撃'),burn:t('灼伤','burn', 'やけど'),poison:t('中毒','poison', 'どく'),
  stall:t('僵局判负','Stalemate ruling', 'こう着で敗北'),limit:t('回合上限判负','Round limit', 'ターン上限で敗北')
};
function ending(e){
  return e.id?t('最后一击来自'+pokeName(e.id),'Final KO by '+pokeName(e.id), 'とどめを刺したのは'+pokeName(e.id)):status[e.cause];
}
function finishText(f){
  if(!f.victim)return status[f.cause];
  const name=pokeName(f.victim);
  if(!f.id)return t(name+'因'+status[f.cause]+'倒下',name+' fainted from '+status[f.cause], name+'が'+status[f.cause]+'でひんしに');
  const foe=pokeName(f.id);
  const attack=f.type?t('用'+typeName(f.type)+'系招式',' with a '+typeName(f.type)+'-type move', typeName(f.type)+'タイプの技で'):'';
  const tags=[f.effective&&t('效果绝佳','super effective', '効果はバツグン'),f.critical&&t('暴击','critical hit', '急所')].filter(Boolean);
  return t(foe+attack+'击倒了'+name,foe+' knocked out '+name+attack, foe+'が'+attack+name+'を倒した')+(tags.length?' ('+tags.join(' · ')+')':'');
}
function events(b){
  const items=Object.entries(b.missedActions).map(([k,n])=>t(
    status[k]+'导致少出手 '+n+' 次',n+(n===1?' action lost to ':' actions lost to ')+status[k], status[k]+'で'+n+'回行動できず'));
  if(b.misses)items.push(t('我方未命中 '+b.misses+' 次','Team misses × '+b.misses, '味方の攻撃が外れた回数 '+b.misses));
  if(b.allyCrits)items.push(t('我方暴击 '+b.allyCrits+' 次','Team crits × '+b.allyCrits, '味方が急所に当てた回数 '+b.allyCrits));
  if(b.foeCrits)items.push(t('对方暴击 '+b.foeCrits+' 次','Foe crits × '+b.foeCrits, '相手が急所に当てた回数 '+b.foeCrits));
  return items.join(' · ');
}
</script>

<template>
  <section class="route-report">
    <div class="overview">
      <div>
        <small>{{ t('通关率','Clear rate', 'クリア率') }}</small>
        <strong>{{ pct(result.rate) }}</strong>
        <small>{{ t(count(result.wins)+' / '+count(result.n)+' 次通关',count(result.wins)+' of '+count(result.n)+' cleared', count(result.wins)+' / '+count(result.n)+'回クリア') }}</small>
      </div>
      <template v-if="frequent">
        <div>
          <small>{{ t('最常止步','Most losses', '最もよく敗れた戦闘') }}</small>
          <strong>{{ label(stops[0]) }}</strong>
          <small>{{ t(count(stops[0].loss.n)+' 场，占全部败场的 '+pct(stops[0].loss.n/(result.n-result.wins)),
            count(stops[0].loss.n)+' lost · '+pct(stops[0].loss.n/(result.n-result.wins))+' of all losses', count(stops[0].loss.n)+'敗・敗北全体の'+pct(stops[0].loss.n/(result.n-result.wins))) }}</small>
        </div>
        <div>
          <small>{{ hardest===frequent?t('该战战败率（全程最高）','Loss rate here · highest overall', 'この戦闘の敗北率（全戦中最高）'):t('进场后战败率最高','Highest loss rate on entry', '挑戦後の敗北率が最高') }}</small>
          <strong>{{ hardest===frequent?rate(highest):label(highest) }}</strong>
          <small><template v-if="hardest!==frequent">{{ rate(highest) }} · </template>{{ t('进场 '+count(highest.entered)+' 场，败 '+count(highest.loss.n)+' 场',
            count(highest.loss.n)+' lost of '+count(highest.entered)+' entered', '挑戦'+count(highest.entered)+'回・敗北'+count(highest.loss.n)+'回') }}</small>
        </div>
      </template>
      <b v-else>{{ t('本次全部通关，没有战败记录。','All runs cleared. No losses to review.', '今回はすべてクリアし、敗北の記録はありません。') }}</b>
    </div>
    <small class="note">{{ chapter?t('只给战斗编号，回复点不占战次。同一战次按遭遇类型分开统计，章末战合并统计。',
      'Only battles are numbered. Encounter types are split at each position. Final battles are grouped across routes.', '戦闘だけに番号を振り、回復地点は数えません。同じ戦闘番号でも遭遇の種類別に集計し、章の最終戦はまとめています。'):
      t('联盟每战前回复全队。战败率只计算实际进入该战的场次。','The team heals before each League battle. Loss rates use only runs that reached that battle.', 'リーグでは毎戦前に全員が回復します。敗北率の分母は実際にその戦闘に入った回数です。') }}</small>

    <div v-if="current" ref="panel" class="review" tabindex="-1">
      <div class="heading">
        <label>{{ t('战败复盘','Loss review', '敗因を振り返る') }}
          <select v-model="selected">
            <option v-for="b in stops" :key="b.key" :value="b.key">{{ label(b) }} · {{ count(b.loss.n) }} {{ t('败','lost', '敗') }}</option>
          </select>
        </label>
        <small>
          <template v-if="chapter&&current.final">{{ finalPosition }} · </template>
          {{ t('进场 '+count(current.entered)+' 场，战败率 '+rate(current),count(current.entered)+' entered · '+rate(current)+' lost', '挑戦'+count(current.entered)+'回・敗北率'+rate(current)) }}
        </small>
      </div>
      <div class="diagnosis">
        <div>
          <b>{{ t('这一战怎么输的','How this battle ended', 'この戦闘での敗因') }}</b>
          <div v-for="e in current.endings.slice(0,3)" :key="e.id??e.cause" class="ending">
            <PokedexSprite v-if="e.id" :mon-id="e.id" alt=""/>
            <span>{{ ending(e) }}</span>
            <b>{{ count(e.n) }} {{ t('场','lost', '戦') }} · {{ pct(e.n/current.loss.n) }}</b>
          </div>
          <small>{{ t('按本关败场统计，最多列出三种结局。','Up to three most common endings, as a share of losses here.', 'この戦闘で敗れたケースから、最大3種類の結末を表示します。') }}</small>
          <div v-if="current.multi" class="remaining">{{ t(
            '对手有多只宝可梦的 '+count(current.multi)+' 场败局中，'+count(current.lastFoe)+' 场只剩最后一只没打倒。',
            'In '+count(current.lastFoe)+' of '+count(current.multi)+' losses against teams of two or more, only one opponent remained.', '相手が2匹以上の敗北'+count(current.multi)+'回のうち、最後の1匹だけを倒せなかったのは'+count(current.lastFoe)+'回です。') }}</div>
        </div>
        <div>
          <div class="metric"><b>{{ t('本关胜败对照','Battle outcomes', 'この戦闘の勝敗比較') }}</b><b>{{ t('败','Lost', '敗') }} {{ count(current.loss.n) }}</b><b>{{ t('胜','Won', '勝') }} {{ count(current.win.n) }}</b></div>
          <div v-for="[key,title] in effects" :key="key" class="metric">
            <span>{{ title }}</span>
            <b>{{ pct(current.loss[key]/current.loss.n) }}</b>
            <span>{{ current.win.n?pct(current.win[key]/current.win.n):'—' }}</span>
          </div>
          <small>{{ t((chapter?'除平均体力外，':'')+'各项为发生过该情况的场次占比，可同时出现。',
            (chapter?'Except for HP, figures':'Figures')+' show how often each event occurred. Events can overlap.', (chapter?'平均HPを除き、':'')+'各項目はその事象が起きた戦闘の割合です。複数の事象が同時に起こる場合があります。') }}</small>
        </div>
      </div>
      <div class="heading">
        <b>{{ current.example.win?t('同一组对手的胜败实例','Same opponent lineup, different outcomes', '同じ相手との勝敗例'):t('战败实例','Example loss', '敗北例') }}</b>
        <small v-if="!current.example.win">{{ t('本次没有同路线、同关的胜场可供对照。','No win against this battle on the same route was recorded.', '今回は同じルート・同じ戦闘の勝利例がありません。') }}</small>
      </div>
      <div class="examples">
        <div v-for="(b,i) in [current.example.loss,current.example.win].filter(Boolean)" :key="b.trial">
          <b>{{ i?t('过关','Won', 'クリア'):t('战败','Lost', '敗北') }} · {{ t('第 '+count(b.trial)+' 场','Run '+count(b.trial), count(b.trial)+'回目') }}</b>
          <span>{{ t('开局 '+Math.min(b.active,b.slots)+' 对 '+b.slots+'，全队体力 '+pct(b.hp)+'，共 '+b.turns+' 回合。',
            Math.min(b.active,b.slots)+' vs '+b.slots+' · '+pct(b.hp)+' team HP at entry · '+b.turns+(b.turns===1?' round.':' rounds.'), '開始時は'+Math.min(b.active,b.slots)+'対'+b.slots+'、味方全体のHPは'+pct(b.hp)+'。全'+b.turns+'ターン。') }}</span>
          <span v-if="b.finish">{{ finishText(b.finish) }}{{ t('，对方还剩 '+b.remaining+' 只。','. Opponents left · '+b.remaining, '。相手は残り'+b.remaining+'匹。') }}</span>
          <small>{{ events(b) }}</small>
        </div>
      </div>
    </div>
    <div class="heading">
      <b>{{ chapter&&!expanded&&stops.length?t('最常止步的战斗','Most frequent stops', '最もよく敗れた戦闘'):t('逐战统计','Battle breakdown', '戦闘別の集計') }}</b>
      <button v-if="chapter" type="button" @click="expanded=!expanded" :aria-expanded="expanded">
        {{ expanded?t('收起','Collapse', '閉じる'):t('查看全部战斗','Show all battles', 'すべての戦闘を表示') }}
      </button>
    </div>
    <div class="battle-row cols"><span>{{ t('战斗','Battle', '戦闘') }}</span><span>{{ t('进场','Entered', '挑戦') }}</span><span>{{ t('战败','Lost', '敗北') }}</span><span>{{ t('战败率','Loss rate', '敗北率') }}</span></div>
    <div v-for="b in shown" :key="b.key" class="battle-row" :class="{chosen:b===current}">
      <button v-if="b.loss.n" type="button" @click="inspect(b)" :aria-pressed="b===current">{{ label(b) }}</button>
      <span v-else>{{ label(b) }}</span>
      <span>{{ count(b.entered) }}</span>
      <span>{{ count(b.loss.n) }}</span>
      <b v-if="b.entered"><i :style="{width:100*b.loss.n/b.entered+'%'}"></i>{{ rate(b) }}</b>
      <span v-else>—</span>
    </div>
    <small class="note">{{ t('战败率 = 本关战败场次 ÷ 进场场次。未进场的关卡用横线表示。','Loss rate = losses divided by entries. A dash means no run reached that battle.', '敗北率＝この戦闘での敗北数÷挑戦数。未挑戦の戦闘は横線で示します。') }}</small>
  </section>
</template>

<style scoped>
.route-report {font-variant-numeric:tabular-nums;line-height:1.55}
.overview {display:grid;grid-template-columns:.8fr 1fr 1fr;align-items:center;gap:12px 20px;background:var(--tint);border-radius:6px;padding:14px 16px}
.overview strong {display:block;color:var(--accent);font-size:19px;line-height:1.35;margin:3px 0}
.overview>:first-child strong {font-size:25px}
.overview>b {grid-column:span 2}
small {display:block;color:var(--quiet);font-size:13px;line-height:1.5}
.note {margin:6px 0}
.review {scroll-margin-top:200px}
.heading,label,.ending {display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap}
.heading {justify-content:space-between;margin:16px 0 9px}
label,.heading b {font-size:15px;font-weight:700}
label {max-width:100%}
button,select {font:inherit;color:inherit;background:var(--pc-surface);padding:5px 8px;min-height:34px;max-width:100%;border:1px solid var(--line);border-radius:6px;cursor:pointer}
select {appearance:auto}
button:hover,select:hover {background:var(--tint)}
.diagnosis,.examples {display:grid;grid-template-columns:1fr 1fr;gap:12px}
.diagnosis>div,.examples>div {min-width:0;border:1px solid var(--pc-border);border-radius:6px;padding:10px 12px}
.ending {gap:6px;min-height:40px;margin:4px 0}
.ending img {width:36px;height:36px;object-fit:contain}
.ending b {margin-left:auto}
.remaining {margin-top:8px;color:var(--accent)}
.metric,.battle-row {display:grid;align-items:center;text-align:right;gap:8px;padding:5px 0}
.metric {grid-template-columns:1fr minmax(65px,21%) minmax(65px,21%)}
.metric>:first-child,.battle-row>:first-child {text-align:left}
.metric:not(:first-child) {border-top:1px solid var(--pc-border)}
.examples>div {background:var(--vp-c-bg-soft)}
.examples>div:only-child {grid-column:1/-1}
.examples b {display:block;color:var(--accent);margin-bottom:4px}
.examples small {margin-top:4px}
.battle-row {grid-template-columns:1.6fr .55fr .55fr 1fr;border-bottom:1px solid var(--pc-border);padding:5px 9px;min-height:37px}
.cols {color:var(--quiet)}
.battle-row.chosen {background:var(--tint)}
.battle-row button {justify-self:start;color:var(--accent);border:0;background:none;padding:0;text-decoration:underline;text-underline-offset:3px;font-weight:650}
.battle-row b {position:relative;padding:2px 5px}
.battle-row i {position:absolute;inset:0 auto 0 0;background:var(--accent);opacity:.13;border-radius:3px}
@container (max-width:760px){
  .diagnosis,.examples {grid-template-columns:1fr}
  .overview {grid-template-columns:1fr 1fr;gap:10px;padding:12px}
  .overview>:first-child {grid-column:1/-1;border-bottom:1px solid var(--pc-border);padding-bottom:7px}
  .overview strong {font-size:16px}
  .battle-row {grid-template-columns:1fr 15% 15% 23%;font-size:13px;gap:4px;padding:5px 1px}
  .battle-row b {padding:2px 0}
  .metric {font-size:13px;gap:4px}
  .ending {font-size:13px}
  .heading label {width:100%}
}
</style>
