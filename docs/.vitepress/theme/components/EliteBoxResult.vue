<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { eliteSource } from '../utils/eliteBoxStages.mjs';
import TrainingRow from './TrainingRow.vue';
import EliteBattleReport from './EliteBattleReport.vue';
import BoxSwitchState from './BoxSwitchState.vue';

type Plan = {
  seconds?:number|null;
  condition?:{misses?:number};
  order:string[]; opening:string[]; openingSlots?:number;
  changes:{key:string; restore?:string[]}[];
  selected:{n:number; wins:number;rate:number};
  loan?:Member & {key:string};
};
type Member = {id:number; level:number; rank:number; shiny:boolean; shinyBonus:number; ban:string[]};
const props=defineProps<{
  report:{plans:Plan[]; revision:number|string;guest?:{used:boolean};goal?:string;
    model?:{version:string;build:string;bossOnly:boolean}}; revision:number|string;
  teamIndex?:number;
  simulation:{team:Member[]; autoSwitch:boolean; seed:number};
}>();
const {t}=useLocale();
const plan=computed(()=>props.report.revision===props.revision?props.report.plans[props.teamIndex??0]:null);
const score=computed(()=>plan.value?.selected);
// Use the very same team that the simulator receives, including accepted
// changes. Automatic openers do not reorder the player's formation.
const lineup=computed(()=>{
  const p=plan.value;
  if(!p)return [];
  const leads=p.opening.slice(0,p.openingSlots??1);
  return props.simulation.team.map((member,i)=>({
    member,guest:p.order[i]===p.loan?.key,lead:leads.includes(p.order[i]),
    restore:p.changes.find(change=>change.key===p.order[i])?.restore
  }));
});
</script>

<template>
  <section v-if="plan && score" class="eb-result" data-elite-result>
    <header>
      <strong>{{ score.wins && (!report.goal||report.goal==='rate'||plan.seconds!=null) ? t('推荐编队','Recommended team', 'おすすめ編成') : t('本次尝试','Team tested', '今回の試行') }}{{ teamIndex==null?'':' '+String(teamIndex+1).padStart(2,'0') }}</strong>
      <span v-if="report.goal">{{ lineup.length }} {{ t('只参战','in battle','匹で挑戦') }}</span>
      <BoxSwitchState :enabled="simulation.autoSwitch" />
      <b class="samples">{{ score.n.toLocaleString('en-US') }} {{ t('场','trials', '戦') }}</b>
    </header>
    <small v-if="report.model" data-elite-result-source :title="report.model.build">
      {{ t('模型估算','Model estimate','モデル推定') }} {{ report.model.version }}
      <template v-if="report.model.version!==eliteSource.release.version"> · {{ t('旧版模型','Legacy model','旧版モデル') }}</template>
      <template v-if="report.model.bossOnly"> · {{ t('仅首领战，带队模拟也不含前四战','Boss only. Transfer also excludes all four wild battles.','ボス戦のみ。シミュレーターにも道中の4戦は含まれません。') }}</template>
    </small>
    <p v-if="report.goal && report.goal!=='rate'" class="eb-time" data-elite-duration>
      {{ report.goal==='capture'?t('捕获一次期望用时','Expected time to catch','捕獲までの予想時間'):t('打赢一次期望用时','Expected time to win','1勝までの予想時間') }}
      <b>{{ plan.seconds==null?'—':plan.seconds.toFixed(1)+t(' 秒',' s','秒') }}</b>
      · {{ t('4× 模型估算','4× model estimate','4倍速での推定値') }}
      <span v-if="plan.seconds==null&&score.wins">{{ t('缺少计时或重试数据。','Missing timing or retry data.','所要時間または再挑戦の情報が不足しています。') }}</span>
    </p>
    <p v-if="!score.wins" class="eb-warning" data-elite-zero>
      {{ t('本次模拟未获胜，请尝试较低难度或调整队伍。','No wins in this sample. Try an easier difficulty or a different team.', '今回は勝てませんでした。難易度を下げるか、編成を変えてみましょう。') }}
    </p>
    <EliteBattleReport :condition="simulation" :stats="score" :team="simulation.team" :goal="report.goal" :misses="plan.condition?.misses"
      :guest-index="lineup.findIndex(row => row.guest)" :restores="lineup.map(row => row.restore)" data-elite-input>
      <template #setup>
        <details class="used">
          <summary>{{ t('核对出战配置','Check battle setup', '出場時の設定を確認') }}</summary>
          <div>{{ t('种子','Seed', 'シード') }} {{ simulation.seed }}</div>
          <TrainingRow v-for="({member,guest},i) in lineup" :key="i" :member="member" :guest="guest">
            <template #sprite><b class="eb-position">{{ i+1 }}</b></template>
          </TrainingRow>
        </details>
      </template>
      <template #member="{ i }">
        <div class="eb-member">
          <div class="eb-build">
            <b class="eb-position" :aria-label="t('编队位置 ','Party slot ', '編成位置 ')+(i+1)">{{ i+1 }}</b>
            <b v-if="lineup[i].lead" class="eb-lead">{{ plan.openingSlots ? t('首发','Lead','先発') : t('出场队首','First in formation','出場時の先頭') }}</b>
          </div>
        </div>
      </template>
    </EliteBattleReport>
  </section>
</template>

<style scoped>
.eb-result {min-width:0;color:var(--vp-c-text-1);font-size:14px;line-height:1.55;overflow-wrap:anywhere}
header,.eb-build {display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap}
header {border-bottom:3px solid var(--accent);padding-bottom:10px;margin-bottom:12px}
header>strong {font-size:18px}
.samples,.eb-lead {color:var(--accent);background:var(--tint);border-radius:5px;padding:3px 8px}
.samples {margin-inline-start:auto}
.eb-build {font-size:13px;color:var(--vp-c-text-2);gap:4px 6px}
.eb-position {display:inline-grid;place-items:center;min-width:22px;height:22px;background:var(--accent);color:var(--pc-surface);border-radius:6px}
.eb-lead {padding:1px 5px}
.eb-warning {color:var(--pc-warn);font-size:13px;margin:6px 0 12px}
.used {border-block:1px solid var(--pc-border);margin-top:12px;padding:10px 0;font-size:13px}
.used summary {cursor:pointer;font-weight:700;color:var(--accent)}
.used>div {margin-top:6px}
</style>
