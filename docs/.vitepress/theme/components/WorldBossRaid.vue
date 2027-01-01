<script setup>
import {computed,onMounted,onUnmounted,ref,watch} from 'vue';
import {withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {useBox} from '../utils/useBox';
import {raidTypes,strongTypes,normalForms,raidDay,worldEligible,nextStep,feedbackBoost,
  captureWindow,eliteReward,eliteStages} from '../utils/worldBossRules.mjs';
import WorldBossAttack from './WorldBossAttack.vue';
import WorldBossParty from './WorldBossParty.vue';
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';

const props=defineProps({stage:String,personal:Boolean});
const boost=defineModel('boost',{required:true});
const {box,members,error,revision}=useBox();
const {t,typeName,localePath}=useLocale();
const first=computed(()=>props.stage==='shield');
const second=computed(()=>props.stage==='second');
const elite=computed(()=>props.stage==='elite');
const mine=computed(()=>props.personal&&!!box.value);
const stock=computed(()=>members.value.map((m,key)=>({...m,key})));
const forms=computed(()=>normalForms(stock.value));
const eligible=computed(()=>stock.value.filter(m=>m.source==='box'&&worldEligible(m,props.stage,box.value?.linkTo)));
const history=ref({shield:[],second:[]});
const bar=ref(''),types=ref(['','','']),tier=ref(0),shiny=ref(false);
const caught=ref(false),full=ref(false),sinnoh=ref(false),underground=ref(false),live=ref(false);
const fall=ref(''),now=ref(Date.now()),day=ref(1),percent=ref(0);
const broken=computed(()=>bar.value===4);
const windowInfo=computed(()=>fall.value?captureWindow(Date.parse(fall.value),broken.value,now.value):null);
const current=computed(()=>bar.value>0&&!broken.value?types.value[bar.value-1]:undefined);
const formCount=computed(()=>mine.value?forms.value:full.value?18:0);
const progress=computed(()=>nextStep({sinnoh:sinnoh.value,open:windowInfo.value?.open??live.value,
  caught:caught.value,forms:formCount.value,bar:bar.value,
  underground:underground.value,tier:tier.value,shiny:shiny.value}));
const reward=computed(()=>eliteReward(Math.min(tier.value+1,5),types.value));
const names=keys=>keys.map(key=>typeName(key)).join(' / ');
const tips=computed(()=>({
  sinnoh:t('先通关神奥联盟。','Clear the Sinnoh League first.','まずシンオウリーグを制覇しましょう。'),
  closed:t('在游戏中确认捕获窗口仍开放。过期需等下轮。','Confirm that the capture window is open. If it ended, wait for the next raid.','捕獲期間中か確認してください。終了後は次回を待ちましょう。'),
  capture:formCount.value===18
    ?t('全服首捕前仍可捕获普通色阿尔宙斯。二盾出现后无需重捕。','You can still catch regular Arceus before the first global catch. Once the second shield appears, you can skip the catch.','サーバー初の捕獲前でも通常色のアルセウスに挑戦できます。第2シールド出現後は再捕獲不要です。')
    :t('先捕获本轮普通色阿尔宙斯。','Catch regular Arceus in this raid first.','まず今回の通常色のアルセウスを捕まえましょう。'),
  wait:bar.value===''&&!caught.value
    ?t('请先确认二盾进度。','Check the second shield status first.','まず第2シールドの状況を確認してください。')
    :t('等待全服首次捕获，确认二盾进度。','Wait for the first global catch and check the second shield.','全プレイヤーの初捕獲後、第2シールドを確認しましょう。'),
  second:t('按当前已揭示的属性打二盾。','Attack the visible bar of the second shield.','第2シールドの現在のタイプに合わせて攻撃しましょう。'),
  underground:t('二盾已破。解锁地下通道后可挑战精英。','Second shield down. Unlock the Underground to enter Elite.','第2シールド突破。地下通路を解放するとエリートに挑戦できます。'),
  elite:t('可挑战精英','Next Elite tier','次のエリート')+' '+(eliteStages[tier.value]??''),
  shiny:t('可挑战异色捕获。','Shiny encounter unlocked.','色違いに挑戦できます。'),
  done:t('本轮异色已捕获，记得选定永久属性。','Shiny caught this raid. Choose its permanent type.','今回は色違いを捕獲済みです。タイプを確定しましょう。')
})[progress.value]);
function resetPlayer(){
  const access=mine.value?box.value.eliteProgress?.access:undefined;
  sinnoh.value=!!access?.regions.includes('sinnoh');underground.value=!!access?.underground;
  caught.value=full.value=shiny.value=false;tier.value=0;
}
function reset(){
  resetPlayer();live.value=false;
  history.value={shield:[],second:[]};types.value=['','',''];
  bar.value='';fall.value='';boost.value=day.value=1;percent.value=0;
}
watch([revision,box],reset,{immediate:true});
watch(()=>props.personal,resetPlayer);
watch(bar,n=>{
  if(n<4){tier.value=0;shiny.value=false;types.value=types.value.map((type,i)=>i<n?type:'');}
});
watch(tier,n=>{if(n<5)shiny.value=false;});
let timer;
function tick(){
  const time=Date.now();
  if(raidDay(time)!==raidDay(now.value)){
    history.value={shield:[],second:[]};boost.value=1;live.value=false;
  }
  now.value=time;
}
onMounted(()=>{timer=setInterval(tick,1000);document.addEventListener('visibilitychange',tick);});
onUnmounted(()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);});
</script>

<template>
  <div class="raid">
    <template v-if="personal && !first">
      <div class="row">
        <b>{{ t('普通色形态','Regular forms','通常色のフォルム') }} {{ box?forms:'—' }} / 18</b>
        <a :href="withBase(localePath('/tools/box'))">{{ box?t('管理 Box','Manage Box','ボックス管理'):t('导入 Box','Import Box','ボックスを読み込む') }} →</a>
      </div>
      <BoxBookmarkVersion v-if="box" :box="box" />
      <p v-if="error" role="alert">{{ error }}</p>
      <small v-if="mine&&!second">
        <template v-if="box.linkTo===undefined||box.linkTo==='unknown'">{{ t('缺少分区信息，请重导 Box。','Reimport to check region access.','地域を確認するには再度読み込んでください。') }}</template>
        <template v-else>{{ t('神奥侧可选个体（仅当前 Box）','Sinnoh-side candidates in Box','ボックス内のシンオウ側の候補') }} {{ eligible.length }}</template>
        · {{ t('新版胜率待验证','Win rates pending verification','新版の勝率は未検証') }}
      </small>
    </template>
    <div v-else-if="personal" class="row">
      <b>{{ t('当前 Box','Current Box','現在のボックス') }} · {{ box?eligible.length:'—' }} {{ t('只可选','available','匹が候補') }}</b>
      <a :href="withBase(localePath('/tools/box'))">{{ box?t('管理 Box','Manage Box','ボックス管理'):t('导入 Box','Import Box','ボックスを読み込む') }} →</a>
    </div>
    <p class="rule">{{ t('需通关神奥联盟。捕获、两面盾和精英都禁用己方所有形态及颜色的阿尔宙斯。','Clear the Sinnoh League. Neither color of Arceus, in any form, can join captures, either shield or Elite.','シンオウリーグ制覇が必要です。捕獲・両シールド・エリートでは、色やフォルムを問わずアルセウスを使えません。') }}</p>
    <template v-if="first">
      <div class="row">
        <strong>{{ t('首盾 · 4 条，最多 3 天','First shield · 4 bars, up to 3 days','第1シールド・4本、最長3日') }}</strong>
        <label>{{ t('游戏显示倍率','In-game boost','ゲーム内の倍率') }}
          <select class="pc-select" v-model="boost" data-boost><option v-for="n in [1,1.5,2]" :key="n" :value="n">×{{ n }}</option></select>
        </label>
      </div>
      <details>
        <summary>{{ t('核对首盾落后增伤','Check catch-up boost','進捗による倍率を確認') }}</summary>
        <p>{{ t('按换日时全服累计破盾进度估算。第 2 天目标 50%，第 3 天目标 100%。不足目标一半为 ×2，不足八成为 ×1.5。以游戏显示为准。','Use global damage at reset. Day 2 target is 50%, day 3 is 100%. Below half the target gives ×2, below 80% gives ×1.5. Use the in-game value.','更新時の全体進捗で試算。2日目の目標は50%、3日目は100%。目標の50%未満は×2、80%未満は×1.5。ゲームの表示を優先してください。') }}</p>
        <label>{{ t('天数','Day','日目') }} <select v-model="day" class="pc-select"><option v-for="i in 3" :key="i" :value="i">{{ i }}</option></select></label>
        <label>{{ t('换日累计','At reset','更新時点') }} <input type="number" min="0" max="100" v-model.number="percent"> %</label>
        <b v-if="Number.isFinite(percent)&&percent>=0&&percent<=100"> ×{{ feedbackBoost(day-1,percent,100) }}</b>
      </details>
    </template>
    <template v-else>
      <p v-if="stage==='capture'">{{ t('首盾击破后有 24 小时。胜后每球 1%，禁树果、无大师球进度，每轮普通色限一只。已拥有 18 种普通色形态可跳过重捕，待全服首捕后打二盾。','The first shield opens a 24-hour window. Each throw after victory has a 1% chance, with no berries or Master Ball gauge. One regular catch per raid. With all 18 regular forms, skip the recatch once someone opens the second shield.','第1シールド突破後24時間。勝利後はボール1個につき1%。きのみ・マスターボールゲージなし。通常色は各回1匹まで。通常色18種が揃っていれば、誰かが捕獲した後は再捕獲なしで第2シールドに進めます。') }}</p>
      <p v-else>{{ t('全服首捕开启二盾。首盾破后 24 小时内击破二盾，捕获期限再延长 24 小时并开放精英。需本轮已捕获或持有 18 种普通色形态。','The first global catch reveals shield two. Break it within 24 hours of the first shield falling to add 24 hours and open Elite. Catch Arceus this raid or own all 18 regular forms.','誰かが捕獲すると第2シールドが出現。第1シールド突破後24時間以内に第2シールドを破ると、期間が24時間延長されエリートが解放されます。今回の捕獲か通常色18種の所持が必要です。') }}</p>
      <div class="panel">
        <div class="row"><strong>{{ t('按游戏进度核对','Check in-game progress','ゲーム内の進行状況を確認') }}</strong>
          <button type="button" @click="reset">{{ t('重置本轮','Reset raid','今回の記録をリセット') }}</button></div>
        <div class="fields">
          <label><input type="checkbox" v-model="sinnoh" data-sinnoh> {{ t('神奥已通关','Sinnoh cleared','シンオウ制覇済み') }}</label>
          <label><input type="checkbox" v-model="caught" data-caught> {{ t('本轮已捕获','Caught this raid','今回捕獲済み') }}</label>
          <label v-if="!personal"><input type="checkbox" v-model="full"> {{ t('普通色 18 种齐全','All 18 regular forms','通常色18種所持') }}</label>
          <label v-if="elite"><input type="checkbox" v-model="underground" data-under> {{ t('地下已解锁','Underground unlocked','地下通路解放済み') }}</label>
          <label v-if="!fall"><input type="checkbox" v-model="live" data-live> {{ t('捕获期内','Window open','捕獲期間中') }}</label>
        </div>
        <details>
          <summary>{{ t('按首盾击破时间算截止','Calculate deadline from first shield','第1シールド突破時刻から期限を計算') }}</summary>
          <label>{{ t('本地时间','Local time','端末の時刻') }} <input type="datetime-local" v-model="fall"></label>
        </details>
        <div v-if="windowInfo">{{ t('截止','Ends','終了') }} {{ new Date(windowInfo.end).toLocaleString(t('zh-CN','en-US','ja-JP')) }}</div>
        <label>{{ t('二盾进度','Second shield','第2シールド') }}
          <select v-model="bar" class="pc-select" data-bar>
            <option value="">{{ t('未确认','Not checked','未確認') }}</option>
            <option :value="0">{{ t('等待首捕','Awaiting first catch','初捕獲待ち') }}</option>
            <option v-for="n in 3" :key="n" :value="n">{{ t('当前盾条','Active bar','現在のゲージ') }} {{ n }} / 3</option>
            <option :value="4">{{ t('已按时击破','Broken in time','時間内に突破') }}</option>
          </select>
        </label>
        <div v-if="(second||elite)&&bar" class="types">
          <label v-for="n in 3" :key="n" :class="{active:bar===n}">{{ n }}
            <select v-if="n<=bar" v-model="types[n-1]" class="pc-select" :data-bar-type="n">
              <option value="">{{ t('选择属性','Set type','タイプ') }}</option>
              <option v-for="type in raidTypes" :key="type" :value="type" :disabled="types.includes(type)&&types[n-1]!==type">{{ typeName(type) }}</option>
            </select>
            <span v-else>{{ t('未揭示','Hidden','未判明') }}</span>
          </label>
        </div>
        <template v-if="elite&&broken">
          <label>{{ t('本轮已过','Cleared this raid','今回クリア済み') }}
            <select v-model="tier" class="pc-select" data-tier>
              <option :value="0">—</option><option v-for="(name,i) in eliteStages" :key="name" :value="i+1">{{ name }}</option>
            </select>
          </label>
          <label v-if="tier===5"><input type="checkbox" v-model="shiny" data-shiny> {{ t('本轮异色已捕获','Shiny caught this raid','今回の色違いを捕獲済み') }}</label>
        </template>
        <strong class="step" role="status" :data-step="progress">{{ tips }}</strong>
      </div>
    </template>
    <WorldBossParty v-if="mine&&!first&&!second&&box.linkTo!==undefined&&box.linkTo!=='unknown'"
      :key="stage+':'+revision" :candidates="eligible" :elite="elite" />
    <template v-if="second">
      <p>{{ t('三条属性各不相同，逐条揭示。自身任一属性克制当前盾条就享受 ×1.5，其他成员 ×1。换条后重新确认属性。','Each of the three bars reveals a different type. A Pokémon gets ×1.5 if either of its own types is super effective. Others deal ×1. Check again after each break.','3本のタイプはすべて異なり、順に判明します。自身のタイプのどちらかが弱点を突けば×1.5、それ以外は等倍。突破ごとに確認してください。') }}</p>
      <strong v-if="current" class="step" data-strong>{{ typeName(current) }} · ×1.5 → {{ names(strongTypes(current)) }}</strong>
    </template>
    <template v-if="first||second">
      <small>{{ t('每面盾各限每天 3 次，每次 1–6 只。同一面盾当天不能重复使用同一个体，巴黎时间 18:00 重置。','Each shield allows 3 attacks per day with 1–6 Pokémon. Each individual can attack once per shield per day. Resets at 18:00 Paris time.','各シールドで1日3回、1回に1〜6匹。同じ個体は各シールドで1日1回まで。パリ時間18時にリセットされます。') }}</small>
      <WorldBossAttack v-if="mine" :key="stage" v-model:history="history[stage]" :members="stock"
        :ready="first||(progress==='second'&&!!current)" :boost="boost" :bar-type="second?current:undefined" />
    </template>
    <template v-if="elite">
      <div class="rewards">
        <div><b>I – IV</b>{{ t('每档自选 1 颗本周属性的至尊宝石。','Choose one Supreme Gem of a weekly type per tier.','各段階で今週のタイプから至高のジュエルを1個選べます。') }}</div>
        <div><b>V</b>{{ t('解锁异色捕获。每胜一球，1%，禁树果、无大师球进度，每轮 1 只。捕获后从本周三种属性中选一种，永久固定。','Unlock the shiny encounter. One ball per win at 1%, no berries or Master Ball gauge, one catch per raid. Choose one of the three weekly types permanently after capture.','色違いの捕獲を解放。勝利ごとにボール1個で1%。きのみ・マスターボールゲージなし。各回1匹まで。捕獲後に今週の3タイプから1つを選ぶと変更できません。') }}</div>
      </div>
      <strong v-if="broken&&reward.choices.length" data-choices>{{ t('本周可选','This week','今週の選択肢') }} · {{ names(reward.choices) }}</strong>
      <p>{{ t('需解锁地下通道。每轮从 I 重打。精英及异色战会随机打乱本周三属性，剩余约 2/3 和 1/3 生命时换形。怒满的制裁光砾跟随当前属性，场景天气不影响伤害。','Unlock the Underground. Start again at I each raid. Elite and shiny battles shuffle the weekly trio, changing form around ⅔ and ⅓ HP. At full rage, Judgment uses the active type. Scene weather is cosmetic.','地下通路の解放が必要です。毎回 I から挑戦。エリート戦と色違い戦では今週の3タイプがランダムな順で登場し、残りHP約2/3と1/3で変化します。怒りがたまると現在のタイプの「さばきのつぶて」を使います。背景の天気はダメージに影響しません。') }}</p>
      <small>{{ t('六周覆盖 18 种属性。按游戏当周推荐名单，前六只组队、后六只替补。','All 18 types appear over six weeks. Use the first six in-game suggestions as a team and the next six as backups.','6週間で全18タイプが登場。ゲーム内の今週のおすすめは先頭6匹がチーム、後半6匹が控えです。') }}</small>
    </template>
  </div>
</template>

<style scoped>
.raid {display:grid;gap:12px;margin:12px 0 16px;font-size:14px;line-height:1.55;overflow-wrap:anywhere;}
.raid>* {min-width:0;}
p {margin:0;line-height:1.6;}
.rule,small {color:var(--vp-c-text-2);font-size:13px;}
.row,.fields,.types {display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;}
.row {justify-content:space-between;}
.panel {border-radius:12px;padding:12px;background:var(--vp-c-bg-soft);}
.panel>*+* {margin-top:7px;}
.step {display:block;padding:9px 12px;border-radius:8px;color:var(--vp-c-brand-1);background:var(--vp-c-brand-soft);}
label {display:inline-flex;align-items:center;gap:6px;max-width:100%;flex-wrap:wrap;min-height:32px;}
select,input:not([type=checkbox]) {border-radius:8px;border:1px solid var(--vp-c-divider);min-height:36px;padding:4px 8px;max-width:100%;background-color:var(--vp-c-bg);color:var(--vp-c-text-1);}
select.pc-select {padding:0 32px 0 9px;}
input[type=checkbox] {width:16px;height:16px;accent-color:var(--vp-c-brand-1);}
input[type=number] {width:76px;}
summary,button {color:var(--vp-c-brand-1);cursor:pointer;padding:5px 0;}
.types label {color:var(--vp-c-text-2);}
.types .active {font-weight:700;color:var(--vp-c-brand-1);}
.rewards {border:1px solid var(--vp-c-divider);border-radius:10px;padding:10px 12px;}
.rewards div {display:grid;grid-template-columns:46px 1fr;gap:6px;padding:6px 0;}
.rewards div+div {border-top:1px solid var(--vp-c-divider);}
.rewards b {color:var(--vp-c-brand-1);}
</style>
