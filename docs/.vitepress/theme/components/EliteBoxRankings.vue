<script setup>
import { computed, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { rankTeams } from '../utils/eliteBoxRanking.mjs';
import { pokemonSpriteId, shinySpriteUrl } from '../utils/sprite';
import { data as shinyFiles } from '../utils/shinySprites.data';
import PokedexSprite from './PokedexSprite.vue';
import { battleRate } from './EliteBattleReport.vue';

const props=defineProps({plans:Array,box:Object,modelValue:Number,goal:String});
const emit=defineEmits(['update:modelValue']);
const {t,pokeName}=useLocale();
const shiny=new Set(shinyFiles);
const sort=ref('rate');
watch(()=>props.plans,()=>{sort.value='rate'});
function duration(seconds){
  if(seconds==null)return '—';
  if(seconds<60)return seconds.toFixed(1)+t(' 秒',' s', '秒');
  if(seconds<3600)return (seconds/60).toFixed(1)+t(' 分',' min', '分');
  return (seconds/3600).toFixed(1)+t(' 小时',' h', '時間');
}
// A goal-aware search has already ranked the independent results. Older
// reports can still use the two display-only sorts, without reselecting.
const goal=computed(()=>props.goal??props.plans[0]?.goal);
const timed=computed(()=>goal.value?goal.value!=='rate':sort.value==='time');
const teams=computed(()=>(goal.value
  ?props.plans.map((p,index)=>({index,seconds:p.seconds}))
  :rankTeams(props.plans,sort.value)).map(({index,seconds})=>{
  const p=props.plans[index];
  const members=p.order.map(key=>{
    const guest=key===p.loan?.key;
    const m=guest?p.loan:props.box.mons[Number(key.split(':')[1])];
    const label=(guest?t('借入 ','Guest ', '借りるポケモン '):'')+pokeName(m.id)+(m.shiny?' ★':'');
    const sprite=m.shiny&&shiny.has(pokemonSpriteId(m.id)+'.png')?shinySpriteUrl(m.id):null;
    return {id:m.id,guest,label,sprite};
  });
  return {index,rank:String(index+1).padStart(2,'0'),members,rate:battleRate(p.selected),seconds};
}));
</script>

<template>
  <section class="eb-rankings" v-if="plans.length>1">
    <div class="eb-title"><strong>{{ t('推荐队伍','Teams', 'おすすめチーム') }} · {{ teams.length }}</strong>
      <strong v-if="goal">{{ goal==='capture'?t('捕获用时 ↑','Time to catch ↑','捕獲時間 ↑'):goal==='time'?t('获胜用时 ↑','Time to win ↑','勝利時間 ↑'):t('胜率 ↓','Win rate ↓','勝率 ↓') }}</strong>
      <div v-else class="eb-sort" role="group" :aria-label="t('队伍排序','Sort teams', '並び順')">
        <button type="button" data-team-sort="rate" :aria-pressed="sort==='rate'" @click="sort='rate'"
          :aria-label="t('胜率从高到低','Win rate, highest first', '勝率が高い順')">{{ t('胜率 ↓','Win rate ↓', '勝率 ↓') }}</button>
        <button type="button" data-team-sort="time" :aria-pressed="sort==='time'" @click="sort='time'"
          :aria-label="t('期望用时从短到长','Time to win, shortest first', '予想時間が短い順')">{{ t('期望用时 ↑','Time to win ↑', '予想時間 ↑') }}</button>
      </div>
    </div>
    <p v-if="!goal" class="eb-clock">{{ t('按 4× 估算打赢一次的战斗用时，含失败重试，不计捕获、等待和页面计算。',
      'Expected battle time per win at 4× includes failed attempts. It excludes catching, waiting and page calculations.', '4倍速で1勝するまでのバトル時間の目安です。負けた後の再挑戦を含み、捕獲・待機・ページの計算時間は除きます。') }}
      <template v-if="teams.some(team=>team.seconds==null)">{{ t('— 表示零胜或缺少战斗步数。','— means no wins or missing battle steps.', '勝利がない場合やバトルのステップ数が不明な場合は「—」と表示します。') }}</template>
    </p>
    <div class="eb-list" role="group" :aria-label="t('选择队伍查看战报','Choose a team for its battle report', 'チームを選んでバトル結果を確認')">
      <button v-for="team in teams" :key="team.index" type="button" :data-team-rank="team.index+1"
        :aria-pressed="modelValue===team.index" @click="emit('update:modelValue',team.index)">
        <span class="num">{{ team.rank }}</span>
        <span class="members">
          <span v-for="(m,j) in team.members" :key="j" :class="{guest:m.guest}" :title="m.label">
            <img v-if="m.sprite" :src="m.sprite" :alt="m.label">
            <PokedexSprite v-else :mon-id="m.id" :alt="m.label" />
            <b v-if="m.guest" aria-hidden="true">{{ t('借','G', '借') }}</b>
          </span>
        </span>
        <span class="scores">
          <strong>{{ timed?duration(team.seconds):team.rate }}</strong>
          <small v-if="timed||!goal">{{ timed?team.rate:duration(team.seconds) }}</small>
          <small v-else>{{ team.members.length }} {{ t('只','members','匹') }}</small>
        </span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.eb-rankings {container-type:inline-size;min-width:0;margin-bottom:18px;font-variant-numeric:tabular-nums}
.eb-title {display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;color:var(--vp-c-text-2);font-size:13px}
.eb-title strong {color:var(--vp-c-text-1);font-size:16px}
.eb-sort {display:flex;gap:3px;padding:3px;background:var(--tint);border-radius:9px}
.eb-sort button {min-height:36px;padding:4px 10px;border-radius:6px;font-weight:600;cursor:pointer}
.eb-sort button[aria-pressed=true] {background:var(--accent);color:white}
.eb-clock {margin:6px 0 10px;color:var(--vp-c-text-2);font-size:13px;line-height:1.5}
.eb-list {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px}
.eb-list button {color:var(--vp-c-text-1);display:grid;grid-template-columns:26px minmax(0,1fr) auto;gap:6px;align-items:center;padding:6px 10px;border:1px solid var(--pc-border);border-radius:9px;min-height:48px;cursor:pointer}
.eb-list button:hover,.eb-list button[aria-pressed=true] {background:var(--tint);border-color:var(--accent)}
.eb-list button[aria-pressed=true] {box-shadow:inset 0 0 0 1px var(--accent)}
button:focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.num {padding:2px 0;background:var(--vp-c-bg-soft);color:var(--vp-c-text-2);border-radius:5px;font-size:12px;font-weight:700}
button[aria-pressed=true] .num {background:var(--accent);color:white}
.scores {display:grid;min-width:70px;text-align:right;white-space:nowrap;line-height:1.3}
.scores strong {font-size:16px;color:var(--accent)}
.scores small {font-size:12px;color:var(--vp-c-text-2)}
.members {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));align-items:center;justify-items:center;gap:2px}
.members>span {position:relative;display:grid;place-items:center;width:100%;max-width:38px;aspect-ratio:1}
.members :deep(img),.members :deep(svg) {width:100%;height:100%;max-height:38px;object-fit:contain;image-rendering:pixelated}
.guest {background:color-mix(in srgb,#1281bc 12%,transparent);border-radius:6px}
.guest b {position:absolute;bottom:-3px;right:-2px;padding:1px 2px;font:700 10px/1.1 system-ui;background:#096a96;color:white;border-radius:4px}
@container (max-width:660px){.eb-list{grid-template-columns:minmax(0,1fr)}}
@container (max-width:340px){
  .eb-sort {flex:1 0 100%;box-sizing:border-box}
  .eb-sort button {flex:1;padding-inline:4px}
  .eb-list button {grid-template-columns:21px minmax(0,1fr) auto;padding:4px;gap:3px;min-height:43px}
  .scores {min-width:55px}
  .scores strong {font-size:13px}
}
</style>
