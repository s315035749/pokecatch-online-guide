<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { tasteText } from '../utils/teamSimulation.mjs';
import EliteBattleReport from './EliteBattleReport.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import BoxSwitchState from './BoxSwitchState.vue';

type Plan = {
  order:string[]; opening:string[]; openingSlots?:number;
  changes:{key:string; restore?:string[]}[];
  selected:{n:number; wins:number;rate:number};
  loan?:Member & {key:string};
};
type Member = {id:number; level:number; rank:number; shiny:boolean; shinyBonus:number; ban:string[]};
const props=defineProps<{
  report:{plans:Plan[]; revision:number|string;guest?:{used:boolean}}; revision:number|string;
  teamIndex?:number;
  simulation:{team:Member[]; autoSwitch:boolean; seed:number};
}>();
const {t,pokeName}=useLocale();
const plan=computed(()=>props.report.revision===props.revision?props.report.plans[props.teamIndex??0]:null);
const score=computed(()=>plan.value?.selected);
const statName=(key:string)=>({atk:t('物攻','Atk'),spa:t('特攻','SpA'),def:t('物防','Def'),
  spd:t('特防','SpD'),spe:t('速度','Spe')}[key]);
// Use the very same team that the simulator receives, including accepted
// changes. Automatic openers do not reorder the player's formation.
const lineup=computed(()=>{
  const p=plan.value;
  if(!p)return [];
  const leads=p.opening.slice(0,p.openingSlots??0);
  return props.simulation.team.map((member,i)=>({
    member,guest:p.order[i]===p.loan?.key,lead:leads.includes(p.order[i]),taste:tasteText(member,statName),
    restore:p.changes.find(change=>change.key===p.order[i])?.restore
  }));
});
</script>

<template>
  <section v-if="plan && score" class="eb-result" data-elite-result>
    <header>
      <strong>{{ score.wins ? t('推荐编队','Recommended team') : t('本次尝试','Team tested') }}<template v-if="teamIndex!=null"> {{ String(teamIndex+1).padStart(2,'0') }}</template></strong>
      <BoxSwitchState :enabled="simulation.autoSwitch" />
      <b class="samples">{{ score.n.toLocaleString('en-US') }} {{ t('场','trials') }}</b>
    </header>
    <p v-if="!score.wins" class="eb-warning" data-elite-zero>
      {{ t('本次模拟未获胜，请尝试较低难度或调整队伍。','No wins in this sample. Try an easier difficulty or a different team.') }}
    </p>
    <EliteBattleReport :condition="simulation" :stats="score" :team="simulation.team" data-elite-input>
      <template #setup>
        <details class="used">
          <summary>{{ t('核对出战配置','Check battle setup') }}</summary>
          <div>{{ t('种子','Seed') }} {{ simulation.seed }}</div>
          <div v-for="({member,taste},i) in lineup" :key="i">
            {{ i+1 }}. {{ lineup[i].guest?t('借员 · ','Guest · '):'' }}{{ pokeName(member.id) }}{{ member.shiny?' ★':'' }} · Lv.{{ member.level }} · R{{ member.rank }}<template v-if="member.shiny"> · {{ t('图鉴','Dex') }} +{{ member.shinyBonus }}%</template><template v-if="taste"> · {{ taste }}</template>
            <BoxMoveSettings :ban="member.ban" />
          </div>
        </details>
      </template>
      <template #member="{ i }">
        <div class="eb-member">
          <div class="eb-build">
            <b class="eb-position" :aria-label="t('编队位置 ','Party slot ')+(i+1)">{{ i+1 }}</b>
            <b class="guest-mark" v-if="lineup[i].guest" data-guest-icon>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="7" cy="6" r="3"/><path d="M1 17v-2a6 5 0 0 1 12 0v2M12 3a3 3 0 0 1 0 6m2 2q5 0 5 6"/>
              </svg>{{ t('好友借员','Guest') }}
            </b>
            <b v-if="lineup[i].lead" class="eb-lead">{{ t('首发','Lead') }}</b>
            <span>Lv.{{ lineup[i].member.level }} · R{{ lineup[i].member.rank }}<template v-if="lineup[i].member.shiny"> · {{ t('图鉴','Dex') }} +{{ lineup[i].member.shinyBonus }}%</template></span>
          </div>
          <BoxMoveSettings :ban="lineup[i].member.ban" :restore="lineup[i].restore" />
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
.guest-mark {display:flex;align-items:center;gap:4px;border:1px solid currentColor;border-radius:6px;color:var(--accent);padding:2px 6px}
.eb-warning {color:var(--pc-warn);font-size:13px;margin:6px 0 12px}
.used {border-block:1px solid var(--pc-border);margin-top:12px;padding:10px 0;font-size:13px}
.used summary {cursor:pointer;font-weight:700;color:var(--accent)}
.used>div {margin-top:6px}
</style>
