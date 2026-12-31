<script setup>
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { readSetting, saveSetting, rememberFields } from '../utils/boxTeam/session';
import { guideShield, guideCapture } from '../utils/worldBossTransfer.mjs';
import WorldBossLink from './WorldBossLink.vue';
import { openQuickDex } from '../utils/quickDex';
import PokedexSprite from './PokedexSprite.vue';
import EliteLineup from './EliteLineup.vue';
import boss from '../../data/world-teams.json';

const WorldBossBox = defineAsyncComponent(() => import('./WorldBossBox.vue'));
const phase = defineModel('phase', {type:String, required:true});
const {t,tf,pokeName} = useLocale();
const source = ref(readSetting('world/source')==='box' ? 'box' : 'public');
watch(source, value=>saveSetting('world/source',value));
const roster = ref('starter');
const selected = ref('starter2');
rememberFields('world-guide',{roster,selected});
const card = computed(()=>boss.capture.find(c=>c.key===selected.value));
const teams = computed(()=>boss.shield[roster.value].map(row=>({
  damage:row.expected, members:row.order.map(code=>({id:Math.abs(code),shiny:code>0,rank:5,level:100}))
})));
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
      <div class="pc-seg" role="group" :aria-label="t('首领阶段','Phase', 'ボスの段階')">
        <button v-for="[key,label] in [['shield',t('破盾','Shield', 'シールド破壊')],['capture',t('捕捉','Capture', '捕獲')]]"
          :key="key" class="pc-seg-btn" type="button" :class="{active:phase===key}" :aria-pressed="phase===key" @click="phase=key">{{ label }}</button>
      </div>
      <div class="pc-seg" role="group" :aria-label="t('配队来源','Team source', '編成の選択')">
        <button class="pc-seg-btn" type="button" :class="{active:source==='public'}" :aria-pressed="source==='public'" @click="source='public'">{{ t('大众推荐','Guide teams', 'おすすめ') }}</button>
        <button class="pc-seg-btn" type="button" :class="{active:source==='box'}" :aria-pressed="source==='box'" @click="source='box'">{{ t('我的 Box','My Box', 'マイボックス') }}</button>
      </div>
    </header>
    <WorldBossBox v-if="source==='box'" :boss-id="boss.bossId" :phase="phase" />
    <small v-else class="we-origin">{{ t('推荐数据','Guide data', 'おすすめデータ') }} v{{ boss.game }} ·
      {{ t('模拟按当前规则重算。','Simulations use the current rules.', '現在のルールで再計算します。') }}</small>
    <template v-if="source==='public' && phase==='shield'">
      <div class="we-total">
        <div>
          <span>{{ t('全天预计破盾伤害','Daily shield damage', '1日の予想シールドダメージ') }}</span>
          <strong>{{ number(sum) }}</strong>
          <small>{{ t('3 次 · 倍率 ×1','3 attacks · ×1 boost', '3回・倍率 ×1') }}</small>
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
        <WorldBossLink :request="guideShield(boss.bossId,team.members,team.damage)" />
      </article>
    </template>
    <template v-else-if="source==='public'">
      <div class="pc-seg we-choices" role="group" :aria-label="t('捕捉队伍','Capture roster', '捕獲チーム')">
        <button v-for="[key,label] in [['starter2',t('起步 R2','Starter R2', '基本 R2')],['starter',t('起步 R5','Starter R5', '基本 R5')],['small',t('效率队','Faster team', '効率重視')]]"
          :key="key" class="pc-seg-btn" type="button" :class="{active:selected===key}" :aria-pressed="selected===key" @click="selected=key">{{ label }}</button>
      </div>
      <article class="we-team">
        <header>
          <strong>{{ card.key==='small' ? t('合计培养内','Trained pool', '育成対象内') : t('起步 9 只','Starter 9', '最初の9匹') }}</strong>
          <span>{{ t('击败率','Win rate', '撃破率') }} <b>{{ Number((100*card.wins/card.n).toFixed(1)) }}%</b></span>
        </header>
        <EliteLineup :team="card.team" />
        <footer>{{ t('获胜平均','Avg. win', '勝利時の平均') }} {{ Number(card.turns.toFixed(1)) }} {{ t('回合','turns', 'ターン') }} · {{ t('基础捕捉率','Base catch rate', '基本捕獲率') }} {{ card.catchRate*100 }}%</footer>
        <WorldBossLink :request="guideCapture(boss.bossId,card)" />
      </article>
    </template>
  </section>
</template>

<style scoped>
.we {container-type:inline-size;min-width:0;}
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
  .we-total .pc-seg-btn,.we-choices .pc-seg-btn {font-size:12px;white-space:normal;padding:6px 3px;min-width:0;}
  .we-boss {font-size:16px;gap:4px;}
  .we-boss img {width:42px;height:42px;}
}
</style>
