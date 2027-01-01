<script setup>
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { readSetting, saveSetting, rememberFields } from '../utils/boxTeam/session';
import { shieldHit } from '../utils/worldBossShield.mjs';
import WorldBossRaid from './WorldBossRaid.vue';
import { openQuickDex } from '../utils/quickDex';
import PokedexSprite from './PokedexSprite.vue';
import EliteLineup from './EliteLineup.vue';
import boss from '../../data/world-teams.json';

const WorldBossBox = defineAsyncComponent(() => import('./WorldBossBox.vue'));
const phase = defineModel('phase', {type:String, required:true});
const {t,tf,pokeName} = useLocale();
// The parent exposes the two original URL keys. Keep the two new steps local.
const stage=ref(phase.value);
watch(phase,value=>stage.value=value);
function show(key){
  stage.value=key;
  if(key==='shield'||key==='capture')phase.value=key;
}
const steps=[['shield',t('首盾','First shield','第1シールド')],['capture',t('普通捕获','Capture','通常捕獲')],
  ['second',t('二盾','Second shield','第2シールド')],['elite',t('精英与异色','Elite & shiny','エリートと色違い')]];
const boost=ref(1);
const source = ref(readSetting('world/source')==='box' ? 'box' : 'public');
watch(source, value=>saveSetting('world/source',value));
const roster = ref('starter');
const selected = ref('starter2');
rememberFields('world-guide',{roster,selected});
const card = computed(()=>boss.capture.find(c=>c.key===selected.value));
const teams = computed(()=>boss.shield[roster.value].map(row=>{
  const members=row.order.map(code=>({id:Math.abs(code),shiny:code>0,rank:5,level:100}));
  return {damage:shieldHit(members,{boost:boost.value}).expected,members};
}));
const sum = computed(()=>teams.value.reduce((s,team)=>s+team.damage,0));
const number = n=>Math.round(n).toLocaleString(t('zh-CN', 'en-US', 'ja-JP'));
</script>

<template>
  <section class="we">
    <header class="we-head">
      <div class="we-title">
        <button type="button" class="we-boss" @click="openQuickDex(boss.bossId)">
          <PokedexSprite :mon-id="boss.bossId" alt="" />
          {{ pokeName(boss.bossId) }}
        </button>
        <FeatureVersion feature="guide/world-boss" :label="t('世界首领','World Boss', 'ワールドボス')" />
      </div>
      <div class="pc-seg" role="group" :aria-label="t('配队来源','Team source', '編成の選択')">
        <button class="pc-seg-btn" type="button" :class="{active:source==='public'}" :aria-pressed="source==='public'" @click="source='public'">{{ t('大众攻略','Guide','攻略') }}</button>
        <button class="pc-seg-btn" type="button" :class="{active:source==='box'}" :aria-pressed="source==='box'" @click="source='box'">{{ t('我的 Box','My Box', 'マイボックス') }}</button>
      </div>
    </header>
    <div class="pc-seg we-steps" role="group" :aria-label="t('首领阶段','Phase','ボスの段階')">
      <button v-for="[key,label] in steps" :key="key" class="pc-seg-btn" type="button"
        :class="{active:stage===key}" :aria-pressed="stage===key" :data-stage="key" @click="show(key)">{{ label }}</button>
    </div>
    <WorldBossRaid v-model:boost="boost" :stage="stage" :personal="source==='box'" />
    <details v-if="source==='box' && stage==='shield'" class="we-history">
      <summary>{{ t('另看首盾全天方案（假定今天还没打）','Plan a fresh day of first-shield attacks','第1シールドの1日分を試算（本日未出場）') }}</summary>
      <WorldBossBox :boss-id="boss.bossId" phase="shield" :daily-boost="boost" />
    </details>
    <template v-if="source==='public' && stage==='shield'">
      <small class="we-origin">{{ t('沿用旧队，仅按 0.6.401 重算首盾伤害。未重新选队。','Existing lineups with first-shield damage recalculated for 0.6.401. No new team search.','旧編成のまま、0.6.401 の第1シールドへのダメージを再計算しています。') }}</small>
      <div class="we-total">
        <div>
          <span>{{ t('全天预计破盾伤害','Daily shield damage', '1日の予想シールドダメージ') }}</span>
          <strong>{{ number(sum) }}</strong>
          <small>{{ t('3 次','3 attacks','3回') }} · ×{{ boost }}</small>
        </div>
        <div class="pc-seg" role="group" :aria-label="t('培养范围','Roster', '育成範囲')">
          <button v-for="[key,label] in [['starter',t('起步 9 只','Starter 9', '最初の9匹')],['bridge','9 + 5'],['small',t('合计培养 39 只','Trained 39', '合計39匹を育成')]]"
            :key="key" class="pc-seg-btn" type="button" :class="{active:roster===key}" :aria-pressed="roster===key" @click="roster=key">{{ label }}</button>
        </div>
      </div>
      <article v-for="(team,i) in teams" :key="i" class="we-team">
        <header>
          <strong>{{ tf('第 {n} 队','Team {n}',{n:i+1}, '第{n}チーム') }}</strong>
          <span>{{ t('预计伤害','Expected damage', '予想ダメージ') }} <b>{{ number(team.damage) }}</b></span>
        </header>
        <EliteLineup :team="team.members" shield />
      </article>
    </template>
    <details v-else-if="source==='public' && stage==='capture'" class="we-history">
      <summary>{{ t('旧版队伍与战绩','Historical teams and results','旧版の編成と戦績') }} · v{{ boss.game }}</summary>
      <p>{{ t('仅供回顾。新版对手强度已变，旧击败率不适用。','The boss power changed. These old win rates do not apply.','ボスの強さが変わったため、旧版の勝率は使えません。') }}</p>
      <div class="pc-seg we-choices" role="group" :aria-label="t('捕捉队伍','Capture roster', '捕獲チーム')">
        <button v-for="[key,label] in [['starter2',t('起步 R2','Starter R2', '基本 R2')],['starter',t('起步 R5','Starter R5', '基本 R5')],['small',t('效率队','Faster team', '効率重視')]]"
          :key="key" class="pc-seg-btn" type="button" :class="{active:selected===key}" :aria-pressed="selected===key" @click="selected=key">{{ label }}</button>
      </div>
      <article class="we-team">
        <header>
          <strong>{{ card.key==='small' ? t('合计培养内','Trained pool', '育成対象内') : t('起步 9 只','Starter 9', '最初の9匹') }}</strong>
          <span>v{{ boss.game }} · {{ t('击败','Wins','勝利') }} {{ card.wins }} / {{ card.n }}</span>
        </header>
        <EliteLineup :team="card.team" />
        <footer>{{ t('获胜平均','Avg. win', '勝利時の平均') }} {{ Number(card.turns.toFixed(1)) }} {{ t('回合','turns', 'ターン') }} · {{ t('基础捕捉率','Base catch rate', '基本捕獲率') }} {{ card.catchRate*100 }}%</footer>
      </article>
    </details>
  </section>
</template>

<style scoped>
.we {container-type:inline-size;min-width:0;}
.we-steps {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));}
.we-steps button {min-width:0;white-space:normal;line-height:1.35;min-height:42px;}
.we-history {margin-block:14px;}
.we-history summary {cursor:pointer;color:var(--vp-c-brand-1);font-weight:600;margin-bottom:12px;}
@container (max-width:480px) { .we-steps {grid-template-columns:repeat(2,minmax(0,1fr));} }
.we-origin {display:block;color:var(--vp-c-text-2);font-size:13px;margin-bottom:10px;}
.we-head,.we-total,.we-team header,.we-boss {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;}
.we-title {display:flex;align-items:center;flex-wrap:wrap;gap:8px;}
.we-head {padding:8px 0 14px;}
.we-boss {font-size:19px;font-weight:750;color:var(--vp-c-text-1);}
.we-boss img {width:68px;height:68px;image-rendering:pixelated;}
.we-total {background:var(--vp-c-brand-soft);border-radius:12px;padding:14px 18px;}
.we-total>div:first-child {display:flex;flex-wrap:wrap;align-items:baseline;gap:5px 12px;font-weight:600;font-size:14px;}
.we-total strong {font-size:26px;color:var(--vp-c-brand-1);font-variant-numeric:tabular-nums;}
.we-total small,.we-team footer {font-size:13px;color:var(--vp-c-text-2);}
.we-team {border:1px solid var(--vp-c-divider);border-radius:10px;padding:12px;margin:12px 0;background:var(--vp-c-bg);}
.we-team header {margin-bottom:10px;}
.we-team header span {font-size:13px;}
.we-team header b {font-size:20px;color:var(--vp-c-brand-1);}
.we-team footer {margin-top:10px;}
@container (max-width:590px) {
  .we-head .pc-seg:last-child {width:100%;display:grid;grid-template-columns:1fr 1fr;}
  .we-total,.we-team {padding:10px;}
  .we-head .pc-seg-btn {padding:7px 10px;}
  .we-total .pc-seg,.we-choices {width:100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));}
  .we-total .pc-seg-btn,.we-choices .pc-seg-btn {font-size:12px;white-space:normal;padding:6px 3px;min-width:0;height:auto;min-height:36px;line-height:1.35;}
  .we-boss {font-size:16px;gap:4px;}
  .we-boss img {width:42px;height:42px;}
}
</style>
