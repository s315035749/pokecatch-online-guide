<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import ClimbBattle from './ClimbBattle.vue';
import targets from '../../data/win-targets.json';
import PokedexSprite from './PokedexSprite.vue';

const props=defineProps({mode:String,result:Object,fromFloor:Number,pct:Function});
const {t,pokeName,typeName}=useLocale();
const d=computed(()=>props.result.depth);
const report=computed(()=>props.result.underground??props.result.scheduled);
const factory=computed(()=>props.mode==='candy');
const underground=computed(()=>props.mode==='underground');
const examples=computed(()=>[report.value.lowest,report.value.highest].filter(Boolean));
const primary=computed(()=>underground.value?report.value.guardDefeats:report.value.special);
const secondary=computed(()=>props.result.n-props.result.wins-primary.value-props.result.levelStops);
const labels=computed(()=>{
  if(underground.value)return [t('败给守卫','Lost to guards', 'ガードに敗北'),t('败给野生对手','Lost to wild opponents', '野生ポケモンに敗北')];
  if(factory.value)return [t('差一战领奖','Lost the last battle before a reward', '報酬まであと1勝'),t('更早战败','Lost earlier in the cycle', 'それより前に敗北')];
  return [t('败给首领','Lost to bosses', 'ボスに敗北'),t('败给普通训练家','Lost to regular trainers', '一般トレーナーに敗北')];
});
const checkpoint=computed(()=>{
  const n=report.value.milestone;
  if(underground.value)return t('通过第 '+n+' 层','Cleared floor '+n, n+'階をクリア');
  if(factory.value)return report.value.rareStep?t('第 '+n+' 层神奇糖果领取率','Claimed Rare Candy on floor '+n, n+'階のふしぎなアメ受取率'):t('第 '+n+' 层领奖率','Claimed floor '+n+' reward', n+'階の報酬受取率');
  return t('第 '+n+' 层首领通过率','Cleared the boss on floor '+n, n+'階のボス突破率');
});
const rule=computed(()=>{
  if(underground.value)return t('通关率按中位数向上取到最近的守卫层。','The clear rate uses the first guard floor at or above the median.', 'クリア率は中央値以上で最も近いガード階が対象です。');
  if(factory.value&&!report.value.rareStep)return t('已按最后一个奖励层统计。','The checkpoint is the last reward floor in this simulation.', '最後の報酬階を基準に集計しました。');
  if(factory.value)return t('从中位数往上看最近一次神奇糖果奖励。每 '+targets.candy.reward+' 层领奖并回复全队。',
    'The checkpoint is the first Rare Candy reward at or above the median. Every '+targets.candy.reward+' floors, the team gets a reward and heals.', '中央値以上で最初にふしぎなアメをもらえる階です。'+targets.candy.reward+'階ごとに報酬を受け取り、全員が回復します。');
  return t('从中位数往上看最近的首领层。每 '+targets.tower.bossEvery+' 层挑战一次首领，体力跨层保留。',
    'The checkpoint is the first boss at or above the median. Bosses appear every '+targets.tower.bossEvery+' floors. HP carries over.', '中央値以上で最初のボス階です。'+targets.tower.bossEvery+'階ごとにボスが登場し、HPは次の階に引き継がれます。');
});
function stopLabel(stop){
  const n=stop.floor;
  if(factory.value){
    const left=targets.candy.reward-n%targets.candy.reward;
    return t('还差 '+left+' 战领奖',left+(left===1?' win':' wins')+' to reward', '報酬まであと'+left+'勝');
  }
  const boss=n%targets.tower.bossEvery===0;
  return (boss?t('首领','Boss', 'ボス'):t('普通','Regular', '通常'))+' · '+stop.theme.map(x=>typeName(x)).join(' / ');
}
const count=n=>n.toLocaleString('en-US');
const number=n=>Number(n.toFixed(2));
const floor=n=>t(number(n)+' 层','Floor '+number(n), number(n)+'階');
const runs=n=>t(count(n)+' 场',count(n)+(n===1?' run':' runs'), count(n)+'回');

function crossingText(c){
  const guard=c.guard?pokeName(c.guard):'';
  return guard
    ?t(`同在第 ${c.floor} 层，这场遇到守卫${guard}，整层用 ${c.turns} 回合通过。`,
       `On floor ${c.floor}, the guard was ${guard}. The team cleared the floor in ${c.turns} rounds.`, `同じ第${c.floor}階でガードの${guard}と対戦し、合計${c.turns}ターンでクリア。`)
    :t(`这场用 ${c.turns} 回合通过第 ${c.floor} 层，共打赢 ${c.battles} 场战斗。`,
       `The team cleared floor ${c.floor} in ${c.turns} rounds across ${c.battles} ${c.battles===1?'battle':'battles'}.`, `第${c.floor}階で${c.battles}勝し、合計${c.turns}ターンでクリア。`);
}
function guardText(run){
  const top=report.value.guards[0];
  const total=t(`全程打赢 ${run.guardWins} 场守卫战`,`The team beat ${run.guardWins} ${run.guardWins===1?'guard':'guards'}`, `ガード戦で合計${run.guardWins}勝`);
  if(!top||(run.end?.guard&&run.end.id===top.id&&!run.topGuardWins))return total+t('。','.', '。');
  const name=pokeName(top.id);
  return total+(run.topGuardWins
    ?t(`，其中 ${run.topGuardWins} 次击败${name}。`,`, including ${run.topGuardWins} ${run.topGuardWins===1?'win':'wins'} against ${name}.`, `、うち${name}に${run.topGuardWins}勝。`)
    :t(`，途中没遇到守卫${name}。`,` without facing ${name} as a guard.`, `。途中でガードの${name}とは遭遇しませんでした。`));
}
function lossText(end){
  const hp=props.pct(end.partyHp);
  const opener=end.partyHp===1?t('全队满血迎战','The team started at full HP', '全員HP満タンで開始')
    :t(`连战 ${end.fightsSinceHeal} 场后，全队剩余 ${hp} 体力`,
      `After ${end.fightsSinceHeal} ${end.fightsSinceHeal===1?'fight':'fights'} without a full heal, the team started with ${hp} HP`, `${end.fightsSinceHeal}連戦後、チームの残りHPは${hp}`);
  const status={freeze:t('冰冻','Freezing', 'こおり'),sleep:t('睡眠','Sleep', 'ねむり'),paralysis:t('麻痹','Paralysis', 'まひ'),confusion:t('混乱','Confusion', 'こんらん')};
  const missed=Object.entries(end.missedActions).map(([key,n])=>
    t(`${status[key]}让队伍少出手 ${n} 次。`,`${status[key]} cost the team ${n} ${n===1?'action':'actions'}. `, `${status[key]}で${n}回行動できませんでした。`)).join('');
  return opener+t('。','. ', '。')+missed+t(
    `${end.turns} 回合后，对手还剩 ${props.pct(end.foeHp)} 体力。`,
    `After ${end.turns} ${end.turns===1?'round':'rounds'}, the foe had ${props.pct(end.foeHp)} HP left.`, `${end.turns}ターン後、相手の残りHPは${props.pct(end.foeHp)}。`);
}
</script>

<template>
  <div class="climb-report">
    <div class="overview">
      <div>
        <small>{{ t('常见通过范围','Typical last floor cleared', 'よくクリアする階の範囲') }}</small>
        <strong>{{ d.high<fromFloor?t('未过首层','No floor cleared', '最初の階で敗北'):d.low===d.high?floor(d.low):t(d.low+'–'+d.high+' 层','Floors '+d.low+'–'+d.high, d.low+'～'+d.high+'階') }}</strong>
        <small>{{ t('本次有 '+pct(report.typical/result.n)+' 的挑战落在此范围',pct(report.typical/result.n)+' of runs in this range', '今回は全挑戦の'+pct(report.typical/result.n)+'がこの範囲でした') }}</small>
      </div>
      <div>
        <small>{{ t('平均通过至','Average clear', '平均クリア階') }}</small>
        <strong>{{ floor(d.mean) }}</strong>
        <small>{{ t('中位数','Median', '中央値') }} {{ floor(d.median) }}</small>
      </div>
      <div>
        <small>{{ checkpoint }}</small>
        <strong>{{ pct(report.passed/result.n) }}</strong>
        <small>{{ count(report.passed) }} / {{ runs(result.n) }}</small>
      </div>
    </div>
    <div v-if="factory" class="yield">
      <b>{{ t('每次预计获得','Average per run', '1回あたりの期待値') }}</b>
      <span>{{ t('神奇糖果','Rare Candy', 'ふしぎなアメ') }} × {{ number(report.rare) }}</span>
      <span>{{ t('XL 经验糖','XL Exp. Candy', 'けいけんアメXL') }} × {{ number(report.xl) }}</span>
      <span>{{ t('特大经验糖','Mega XL Exp. Candy', 'けいけんアメXXL') }} × {{ number(report.big) }}</span>
    </div>
    <div v-if="mode==='tower'" class="yield">
      <b>{{ t('本周首次通过这些楼层','First clears this week', '今週初めてこの階までクリアした場合') }}</b>
      <span>{{ t('预计获得 ','Expected ', '獲得見込み ') }}{{ number(report.bp) }} BP</span>
      <span>{{ t('平均击败 '+number(report.bosses)+' 名首领',number(report.bosses)+' bosses beaten on average', '平均'+number(report.bosses)+'体のボスを撃破') }}</span>
      <small>{{ t('重打只发超过本周最佳的新楼层 BP 和未领档位奖励。','Repeat runs only pay for new weekly highs and unclaimed milestones.', '再挑戦では今週の最高記録を超えた階のBPと、未受取の報酬のみ獲得できます。') }}</small>
    </div>
    <small class="note">{{ t('平均打到 '+floor(d.reached)+'，战败层不算通过。','Runs reached floor '+number(d.reached)+' on average. The failed floor is excluded from clears.', '平均で'+floor(d.reached)+'に到達。敗れた階はクリア数に含みません。') }}</small>
    <p v-if="fromFloor>1" class="note">{{ t('从第 '+fromFloor+' 层出发，首层战败记为通过至第 '+(fromFloor-1)+' 层。','Starting at floor '+fromFloor+' means a first-floor loss counts as clearing through floor '+(fromFloor-1)+'.', fromFloor+'階から開始し、最初の階で敗れた場合は'+(fromFloor-1)+'階までクリアしたものとします。') }}</p>

    <div class="caption"><b>{{ t('挑战结束原因','How runs ended', 'チャレンジ終了の理由') }}</b></div>
    <div class="segments" aria-hidden="true">
      <i :style="{flex:primary}"></i><i :style="{flex:secondary}"></i><i class="level" :style="{flex:result.levelStops}"></i><i :style="{flex:result.wins}"></i>
    </div>
    <div class="legend">
      <span v-if="primary">{{ labels[0] }} <b>{{ pct(primary/result.n) }}</b> · {{ runs(primary) }}</span>
      <span v-if="secondary" class="wild">{{ labels[1] }} <b>{{ pct(secondary/result.n) }}</b> · {{ runs(secondary) }}</span>
      <span v-if="result.levelStops" class="level">{{ t('无人达到下一层等级要求','No one met the next level requirement', '次の階のレベル条件を満たすメンバーなし') }} <b>{{ pct(result.levelStops/result.n) }}</b> · {{ runs(result.levelStops) }}</span>
      <span v-if="result.wins" class="cleared">{{ underground?t('通关','Cleared', 'クリア'):t('达到模拟上限','Reached the cutoff', 'シミュレーション上限に到達') }} <b>{{ pct(result.rate) }}</b> · {{ runs(result.wins) }}</span>
    </div>
    <div v-if="!underground && report.stops.length" class="stop-list">
      <div class="caption"><b>{{ t('最常止步的楼层','Most common stopping floors', '最もよく止まる階') }}</b>
        <small>{{ t('战败率按进入该层的场次计算','Loss rate among runs that entered each floor', '敗北率の分母はその階に到達した回数です') }}</small>
      </div>
      <div v-for="s in report.stops" :key="s.floor" class="stop-row">
        <b>{{ floor(s.floor) }}</b>
        <span>{{ stopLabel(s) }}</span>
        <span>{{ t('进入 '+count(s.entered)+' 场，战败 '+count(s.n)+' 场',count(s.entered)+' entered · '+count(s.n)+' lost', '挑戦'+count(s.entered)+'回・敗北'+count(s.n)+'回') }}</span>
        <b>{{ pct(s.n/s.entered) }}</b>
      </div>
    </div>
    <div v-if="underground && report.guards.length" class="guards">
      <small>{{ t('最常败给的守卫','Most frequent guard losses', '最も多く負けたガード') }}</small>
      <span v-for="g in report.guards.slice(0,3)" :key="g.id">{{ pokeName(g.id) }} · {{ runs(g.n) }}</span>
    </div>

    <div class="caption">
      <b>{{ report.highest?t('最低与最高场次对照','Lowest and highest runs', '最低記録と最高記録を比較'):t('所有场次通过层数相同','All runs cleared the same number of floors', '全試行でクリア階が同じです') }}</b>
      <small>{{ t('并列时展示最早一场','Ties show the first matching run', '同じ記録なら最初の試行を表示') }}</small>
    </div>
    <div class="examples">
      <div v-for="(run,i) in examples" :key="run.trial" class="example">
        <div class="headline">
          <b v-if="run.cleared<fromFloor">{{ t('未通过起始层','Lost on the first floor', '開始階で敗北') }}</b>
          <b v-else>{{ !report.highest?t('均通过至','All cleared through', '全試行のクリア階'):i?t('最高通过至','Best clear', '最高クリア階'):t('最低通过至','Lowest clear', '最低クリア階') }} {{ floor(run.cleared) }}</b>
          <small><template v-if="run.ties>1">{{ t('共 '+runs(run.ties),runs(run.ties)+' tied', '同記録'+runs(run.ties)) }} · </template>{{ t('第 '+count(run.trial)+' 场','Run '+count(run.trial), count(run.trial)+'回目') }}</small>
        </div>
        <ClimbBattle v-if="!underground" :run="run" :mode="mode" :team-size="result.damage.length" :pct="pct" :limit="d.limit"/>
        <template v-else>
          <p v-if="run.crossing">{{ crossingText(run.crossing) }}</p>
          <p v-if="run.crossing && run.guardWins">{{ guardText(run) }}</p>
          <div v-if="run.end" class="encounter">
            <PokedexSprite :mon-id="run.end.id" alt=""/>
            <div>
              <b>{{ t('第 '+run.end.floor+' 层败给','Lost on floor '+run.end.floor+' to ', run.end.floor+'階で敗北・相手は') }}{{ run.end.guard?t('守卫','guard ', 'ガード'):t('野生','wild ', '野生') }}{{ pokeName(run.end.id) }}</b>
              <p>{{ lossText(run.end) }}</p>
            </div>
          </div>
          <p v-else>{{ t('已通过第 '+d.limit+' 层，到达地下通道终点。','Cleared the final floor, '+count(d.limit)+'.', '地下通路の最終階（'+count(d.limit)+'階）をクリアしました。') }}</p>
        </template>
      </div>
    </div>
    <details>
      <summary>{{ mode==='tower'?t('楼层与 BP 怎么算','Floor and BP rules', '階数とBPの計算方法'):t('楼层怎么算','Floor rules', '階数の計算方法') }}</summary>
      <p>{{ t('常见范围取通过楼层的第 10 至 90 百分位。','The typical range spans the 10th to 90th percentiles of floors cleared. ', 'クリア階の10～90パーセンタイルを表示します。') }}{{ rule }}</p>
      <p v-if="mode==='tower'||mode==='candy'">{{ t('僵局时，我方存活成员的剩余体力占比乘以存活数 ÷ 6，必须高于对方全队的剩余体力占比，否则本层失败，挑战结束。','In a stalemate, your survivors’ combined HP percentage is multiplied by the number of survivors divided by six. It must exceed the opposing team’s HP percentage or the run ends on this floor.', '膠着時は味方の生存メンバーの残りHP割合に生存数を掛け、6で割ります。この値が相手全体の残りHP割合以下なら敗北となり、挑戦は終了します。') }}</p>
      <p v-if="mode==='tower'">{{ t(`共战胜 ${count(result.stage)} 场。BP 含每 10 层的首次奖励，假设起始层之前已领。`,`Battles won · ${count(result.stage)}. BP includes first clears every 10 floors. Earlier floors are assumed paid.`, `合計${count(result.stage)}勝。BPには10階ごとの初回報酬を含み、開始階より前の分は受取済みとします。`) }}</p>
    </details>
  </div>
</template>

<style scoped>
.climb-report {--wild:#ce8536;--clear:#34926d;line-height:1.55}
.climb-report small,.note {display:block;color:var(--quiet);font-size:13px}
.yield {display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 18px;margin-top:12px}
.yield b {color:var(--accent)}
.yield small {width:100%}
.climb-report details {margin-top:10px}
.climb-report summary {cursor:pointer;font-weight:650;color:var(--accent);margin:0}
.stop-row {display:grid;grid-template-columns:100px 1fr 1fr 74px;align-items:center;gap:4px 12px;border-top:1px solid var(--pc-border);padding:7px 0}
.stop-row b:last-child {text-align:right}
.note {margin-top:6px}
.climb-report p {margin:4px 0 0;line-height:1.55;font-size:14px}
.overview,.examples {display:grid;gap:12px}
.overview {grid-template-columns:1.2fr 1fr 1fr;padding:14px 18px;background:var(--tint);border-radius:6px}
.overview strong {display:block;color:var(--accent);font-size:23px;line-height:1.4;margin:2px 0}
.caption,.headline,.legend,.guards {display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 16px}
.caption,.headline {justify-content:space-between}
.caption {margin:16px 0 8px}
.caption b {font-size:16px}
.examples {grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.example {padding:12px 14px;border:1px solid var(--pc-border);border-radius:6px}
.headline b {font-size:17px;color:var(--accent)}
.encounter {display:flex;align-items:center;gap:10px;margin-top:8px}
.encounter img {width:48px;height:48px;image-rendering:pixelated;flex:none}
.encounter p {margin:0}
.segments {display:flex;overflow:hidden;height:8px;border-radius:3px}
.segments i,.legend span::before {background:var(--accent)}
.segments i:nth-child(2),.legend .wild::before {background:var(--wild)}
.segments i.level,.legend .level::before {background:#9468c7}
.segments i:last-child,.legend .cleared::before {background:var(--clear)}
.legend span::before {content:"";display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:2px}
.legend,.guards {margin-top:8px}
@container (max-width:760px){
  .examples {grid-auto-flow:row}
  .stop-row {grid-template-columns:auto 1fr auto}
  .stop-row span:nth-child(3) {grid-row:2;grid-column:1/-1;font-size:13px;color:var(--quiet)}
  .yield b {width:100%}
  .overview {padding:12px}
  .overview strong {font-size:19px}
}
@container (max-width:580px){
  .overview {grid-template-columns:1fr 1fr;gap:10px}
  .overview>div:first-child {grid-column:1/-1;border-bottom:1px solid var(--pc-border);padding-bottom:8px}
  .overview>div:first-child strong {font-size:23px}
  .example {padding:10px}
  .guards small {width:100%}
}
</style>
