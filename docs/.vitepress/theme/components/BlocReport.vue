<script setup>
import {useLocale} from '../utils/i18n';
import {useDomainI18n} from '../utils/domainI18n';
import {blocStageText} from '../utils/ja-candy.mjs';
import targets from '../../data/win-targets.json';

const props=defineProps({result:Object,pct:Function});
const {t,tf}=useLocale();
const {trMove}=useDomainI18n();
const {bloc:r,n}=props.result;
const rows=[...r.rows].sort((a,b)=>b.ended-a.ended);
const title=b=>blocStageText(b,t);
const stage=i=>title(rows.find(b=>b.stage===i));
const num=v=>Number(v.toFixed(2)).toLocaleString('en-US');
const moves=k=>{
  const [zh,en]=targets.bloc.moveNames[k];
  return t(zh,en,trMove(zh));
};
const examples=[r.lowest,r.highest].filter(Boolean);
const span=r.low===r.high?r.low:r.low+'–'+r.high;
</script>

<template>
  <div class="bloc-report">
    <div class="summary">
      <div><small>{{ t('平均突破','Mean advances','平均突破回数') }}</small>
        <strong>{{ num(result.avgStage) }} {{ t('次','advances','回') }}</strong>
        <small>{{ tf('常见范围 {span} 次 · 中位数 {median}', 'Typical range {span} · Median {median}',
          { span, median: r.median }, '主な範囲 {span}回 · 中央値 {median}回') }}</small>
      </div>
      <div><small>{{ t('最常结束于','Most common finish','最も多い終了段階') }}</small>
        <strong>{{ title(rows[0]) }}</strong>
        <small>{{ pct(rows[0].ended/n) }} · {{ num(rows[0].ended) }} {{ t('场','runs','回') }}</small>
      </div>
      <div><small>{{ t('场均伤害','Average damage','平均ダメージ') }}</small>
        <strong>{{ num(Math.round(result.avgDamage)) }}</strong>
        <small>{{ tf('平均坚持 {s} 秒','Average duration {s} s',{ s: num(result.avgTurns) },'平均 {s}秒生存') }}</small>
      </div>
    </div>
    <p class="reward"><b>{{ t('每次预计获得','Per run','1回あたりの予想獲得数') }}</b>
      <span>{{ t('普通方块','Regular blocks','通常ポロック') }} × {{ num(r.blocks) }}</span>
      <span>{{ t('彩虹方块','Rainbow blocks','にじいろポロック') }} × {{ num(r.rainbow) }}</span>
    </p>
    <small>{{ tf('从 Lv.50 开始，首领每升级或进阶一次记为一次突破。常见范围取第 10 至 90 百分位，最多突破 {cap} 次。',
      'Each level or rank increase from Lv.50 counts as one advance. The range spans the 10th to 90th percentiles. Up to {cap} advances are possible.',
      { cap: r.cap }, 'ボスはLv.50から始まり、レベルかランクが上がるたびに突破1回と数えます。主な範囲は10〜90パーセンタイルで、突破は最大{cap}回です。') }}</small>
    <h4>{{ t('挑战如何结束','How runs ended','挑戦の終了理由') }}</h4>
    <div class="meter"><i :style="{width:100*r.knockouts/n+'%'}"></i></div>
    <div class="legend">
      <span>{{ t('全员倒下','Team KO','全滅') }} <b>{{ pct(r.knockouts/n) }}</b> · {{ num(r.knockouts) }}</span>
      <span>{{ t('坚持到 150 秒','Lasted 150 s','150秒間生存') }} <b>{{ pct(1-r.knockouts/n) }}</b> · {{ num(n-r.knockouts) }}</span>
    </div>
    <div v-if="r.knockouts" class="finish">
      <b>{{ t('击倒最后一员的招式','Final KO moves','最後のポケモンを倒したわざ') }}</b>
      <span v-for="[key,count] in r.moves" :key="key">{{ moves(key) }} {{ num(count) }} {{ t('场','runs','回') }} · {{ pct(count/r.knockouts) }}</span>
    </div>
    <h4>{{ r.highest?t('最低与最高伤害场次','Lowest and highest damage','ダメージが最小・最大だった回'):t('所有场次伤害相同','Same damage in every run','すべての回で同じダメージ') }}</h4>
    <div class="examples">
      <article v-for="(b,i) in examples" :key="b.trial">
        <b>{{ tf('第 {n} 场','Run {n}',{ n: num(b.trial) },'{n}回目') }} · {{ stage(b.stage) }} · {{ t('伤害 ','Damage ','ダメージ ') }}{{ num(b.total) }}</b>
        <p v-if="b.finish">{{ tf('{s} 秒时，首领用{move}击倒最后 {n} 只队员。',
          'At {s} s, {move} knocked out the last {n}.', { s: num(b.turns), move: moves(b.finish.move), n: b.finish.knocked },
          '{s}秒で、ボスの「{move}」により最後の{n}匹が倒れました。') }}</p>
        <p v-else>{{ tf('坚持到 150 秒，仍有 {n} 只队员在场。','At 150 s, {n} still standing.',
          { n: b.survivors },'150秒経過時に{n}匹が残っていました。') }}</p>
        <small>{{ tf('首领 {stage} 剩余体力 {hp}','{stage} boss HP left · {hp}',
          { stage: stage(b.stage), hp: pct(b.hpLeft) },'ボスの残りHP（{stage}） {hp}') }}
          <template v-if="b.firstKo"> · {{ tf('首次减员 {s} 秒','First KO at {s} s',{ s: num(b.firstKo) },'最初に倒れたのは{s}秒後') }}</template>
        </small>
      </article>
    </div>
    <h4>{{ t('结束时的首领阶段','Boss stage at the end','終了時のボスの段階') }}</h4>
    <div v-for="b in rows" :key="b.stage" class="stop">
      <b>{{ title(b) }}</b><div class="meter"><i :style="{width:100*b.ended/n+'%'}"></i></div>
      <b>{{ pct(b.ended/n) }}</b>
      <small>{{ tf('{n} 场中 {ko} 场全员倒下，首领平均剩余体力 {hp}',
        '{ko} team KOs in {n} runs · Mean boss HP left {hp}', { n: num(b.ended), ko: num(b.ko), hp: pct(b.hp/b.ended) },
        '{n}回中{ko}回全滅 · ボスの平均残りHP {hp}') }}</small>
    </div>
  </div>
</template>

<style scoped>
.summary,.examples {display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.summary {padding:15px;background:var(--tint);border-radius:10px}
small {display:block;color:var(--quiet);font-size:13px}
.summary strong {display:block;color:var(--accent);font-size:24px;line-height:1.45}
.reward,.legend,.finish {display:flex;gap:4px 22px;align-items:center;flex-wrap:wrap;margin:10px 0}
h4 {font-size:16px;margin:19px 0 9px}
.reward b,.examples b {color:var(--accent)}
.meter {height:9px;overflow:hidden;border-radius:6px;background:#289b81}
.meter i {display:block;height:100%;background:#d58142}
.legend span::before {content:"";display:inline-block;width:10px;height:10px;border-radius:3px;background:#d58142;margin-right:6px}
.legend span:last-child::before {background:#289b81}
.examples {grid-template-columns:repeat(auto-fit,minmax(min(285px,100%),1fr))}
article {padding:12px;border:1px solid var(--pc-border);border-radius:10px}
article p {margin:4px 0;font-size:14px;line-height:1.5}
.stop {display:grid;grid-template-columns:62px 1fr 66px 1.6fr;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--pc-border)}
.stop:lang(ja) {grid-template-columns:5.5em 1fr max-content 1.6fr}
.stop .meter {background:var(--tint)}
.stop i {background:var(--accent)}
@container(max-width:650px){
  .summary {grid-template-columns:1fr 1fr}
  .summary>div:first-child {grid-column:1/-1}
  .summary strong {font-size:20px}
  .stop {grid-template-columns:55px 1fr 65px}
  .stop:lang(ja) {grid-template-columns:5.5em 1fr max-content}
  .stop small {grid-column:1/-1}
}
</style>
