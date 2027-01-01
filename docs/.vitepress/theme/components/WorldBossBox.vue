<script setup>
import {computed,onBeforeUnmount,ref,shallowRef,watch} from 'vue';
import {withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {useBox} from '../utils/useBox';
import {findReport,storedReport,keepReport,rememberFields,storageWarning} from '../utils/boxTeam/session';
import {restores} from '../utils/boxTeam/openMoves.mjs';
import TrainingRow from './TrainingRow.vue';
import {worldRequest,worldKey} from '../utils/worldBossBox.mjs';
import {worldReplay} from '../utils/worldBossReplay.mjs';
import {shieldSample} from '../utils/worldBossTransfer.mjs';
import rules from '../../data/win-rules.json';
import WorldBossLink from './WorldBossLink.vue';
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import BoxDayCareNotice from './BoxDayCareNotice.vue';
import PokedexSprite from './PokedexSprite.vue';

const props=defineProps({bossId:{type:Number,default:493},phase:{type:String,default:'shield'},dailyBoost:Number});
const {t,localePath}=useLocale();
const {box,members,revision,error}=useBox();
const shield=computed(()=>props.phase==='shield');
const quality=ref('quick'),boost=ref(1);
rememberFields('world-box',{quality,boost});
const report=shallowRef(null),progress=shallowRef(null),failed=ref(false),restored=ref(false);
const memoryOnly=storageWarning();
const supported=computed(()=>props.bossId===493&&['shield','capture'].includes(props.phase));
const request=computed(()=>box.value&&supported.value?worldRequest({
  box:box.value,revision:revision.value,bossId:props.bossId,phase:props.phase,
  quality:quality.value,boost:props.dailyBoost??boost.value
}):null);
const key=computed(()=>request.value&&worldKey(request.value));
const reportKey=ref(null);
const store=computed(()=>'world-'+props.phase);
let worker,epoch=0;
function stop(){
  epoch++;
  worker?.terminate();
  worker=null;
  progress.value=null;
}
onBeforeUnmount(stop);
watch(key,async id=>{
  stop();
  report.value=null;failed.value=false;restored.value=false;
  if(!id)return;
  const ticket=epoch;
  const saved=findReport(store.value,id)??await storedReport(store.value,id);
  if(ticket===epoch&&saved){reportKey.value=id;report.value=saved;restored.value=true}
},{immediate:true});
function run(){
  stop();
  const ticket=epoch;
  const id=key.value;
  failed.value=false;
  progress.value={done:0,total:1};
  worker=new Worker(new URL('../utils/worldBoss.worker.mjs',import.meta.url),{type:'module'});
  worker.onerror=()=>{
    if(ticket!==epoch)return;
    stop();failed.value=true;
  };
  worker.onmessage=({data})=>{
    if(ticket!==epoch)return;
    if(data.progress){progress.value=data.progress;return}
    stop();reportKey.value=id;report.value=data.report;restored.value=false;
    if(data.report.status==='complete')keepReport(store.value,id,data.report);
  };
  worker.postMessage(request.value);
}
const number=n=>n.toLocaleString('en-US',{maximumFractionDigits:1});
const lineups=computed(()=>{
  if(report.value?.status!=='complete'||reportKey.value!==key.value)return [];
  const teams=shield.value?report.value.teams:[report.value];
  return teams.map((team,i)=>({...team,
    replay:worldReplay(request.value,reportKey.value,report.value,shield.value?shieldSample(team.expected,i):undefined),
    rows:team.order.map(k=>{
    const index=Number(k.split(':')[1]),m=members.value[index];
    return {index,m,restore:restores(m,[])};
  })}));
});
</script>

<template>
  <section class="world-box" data-world-box>
    <header>
      <strong role="status">{{ box?t('已导入 '+box.mons.length+' 只',box.mons.length+' Pokémon imported', box.mons.length+'匹を読み込み済み'):t('我的 Box','My Box', 'マイボックス') }}</strong>
      <a :href="withBase(localePath('/tools/box'))">{{ box?t('管理 Box','Manage Box', 'ボックスを管理'):t('导入 Box','Import Box', 'ボックスを読み込む') }} →</a>
    </header>
    <BoxBookmarkVersion v-if="box" :box="box" />
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="!supported">{{ t('暂不支持该首领或阶段。','Unsupported boss or phase.', 'このボスまたは段階にはまだ対応していません。') }}</p>
    <p v-else-if="!box">{{ t('导入后可按实际练度配队。','Import your Box to plan with your own Pokémon.', '読み込むと実際の育成状況に合わせて編成できます。') }}</p>
    <template v-else>
      <p v-if="!box.eliteProgress?.access?.regions.includes('sinnoh')">{{ t('可提前试算，游戏内需通关神奥联盟。','You can plan ahead here. In the game, clear the Sinnoh League first.', '事前に試算できます。ゲーム内ではシンオウリーグ制覇が必要です。') }}</p>
      <template v-if="shield">
        <p>{{ t('按今日尚未出战计算，每只最多上场一次。破盾只看等级、进阶、颜色和基础攻击，招式无需调整。',
          'Plans a fresh day. Each Pokémon attacks once. Shield damage uses level, rank, color and base attack. No move changes needed.', '今日は全員未出場として、1匹につき1回まで出場できます。シールド破壊に影響するのはレベル、ランク、色、攻撃の基礎値のみです。技の変更は不要です。') }}</p>
        <label v-if="!dailyBoost">{{ t('今日倍率','Daily boost', '今日の倍率') }}
          <select v-model="boost" class="pc-select" data-world-boost>
            <option v-for="b in [1,1.5,2]" :key="b" :value="b">×{{ b }}</option>
          </select>
        </label>
        <strong v-else>{{ t('今日倍率','Daily boost','今日の倍率') }} ×{{ dailyBoost }}</strong>
      </template>
      <template v-else>
        <strong>{{ t('历史模拟 0.6.342，结果不适用于新版。','Legacy 0.6.342 simulation. Results do not apply to the current game.','旧版 0.6.342 の試算です。現行版には適用できません。') }}</strong>
        <p>{{ t('按当前练度和口味比较候选队。招式全开，优先单场击败率，同分取胜利回合更少的队。自动替换',
          'Tests current training and tastes with all moves enabled. Win rate comes first, then fewer turns per win. Auto-switch', '現在の育成状況と味の好みで候補を比較します。全技を有効にし、1戦での撃破率が高い順、同率なら勝利時のターンが短い順に選びます。自動交代は') }}
          {{ box.autoSwitch?t('已开。','on.', 'オンです。'):t('已关。','off.', 'オフです。') }}</p>
        <div class="modes" role="group" :aria-label="t('复测场次','Final trials', '再検証の試行数')">
          <button v-for="([id,name,count]) in [['quick',t('快速','Quick', '高速'),100],['standard',t('标准','Standard', '標準'),1000],['deep',t('深度','Deep', '詳細'),10000]]"
            :key="id" type="button" :aria-pressed="quality===id" :data-quality="id" @click="quality=id">
            {{ name }}<small>{{ number(count) }} {{ t('场','trials', '戦') }}</small>
          </button>
        </div>
      </template>
      <button v-if="!progress" class="go" type="button" data-world-run @click="run">
        {{ report?t('重新计算','Recalculate', '再計算'):shield?t('安排全天破盾队','Plan shield teams', '1日分のシールド破壊編成を組む'):t('计算捕捉队','Find a capture team', '捕獲編成を計算') }}
      </button>
      <div v-else class="progress" role="status">
        <span>{{ progress.stage==='verify'?t('整队复测','Verifying', 'チーム全体の再検証'):t('计算中','Planning', '計算中') }}
          {{ Math.floor(100*progress.done/progress.total) }}%</span>
        <button type="button" data-world-cancel @click="stop">{{ t('取消','Cancel', 'キャンセル') }}</button>
      </div>
      <p v-if="failed" role="alert">{{ t('配队失败，请重新计算或检查 Box。','Could not finish. Retry or check your Box.', '編成できませんでした。再計算するかボックスを確認してください。') }}</p>
      <p v-if="report?.status==='empty'">{{ t('当前没有可在神奥出战的成员。','No eligible Pokémon on the Sinnoh side.', 'シンオウで出場できるメンバーがいません。') }}</p>
      <div v-if="lineups.length" data-world-result>
        <small v-if="restored" data-world-restored>{{ t('已恢复上次方案','Restored previous plan', '前回の編成を復元しました') }}</small>
        <small v-else-if="memoryOnly">{{ t('此前未能访问本机存储，重开后可能需要重算。','Browser storage was unavailable. You may need to recalculate after reopening.', '前回はこの端末のストレージにアクセスできませんでした。次回は再計算が必要な場合があります。') }}</small>
        <div v-if="shield" class="summary">
          <div>{{ t('全天预期伤害','Expected daily damage', '1日の予想ダメージ') }}<strong>{{ number(report.expected) }}</strong></div>
          <div>{{ t('可排次数','Attacks', '出場可能回数') }}<strong>{{ lineups.length }} / 3</strong></div>
        </div>
        <template v-else>
          <div class="summary">
            <div>{{ t('击败率','Win rate', '撃破率') }}<strong>{{ +(report.winRate*100).toFixed(2) }}%</strong>
              {{ number(report.wins) }} / {{ number(report.runs) }}</div>
            <div>{{ t('胜场平均回合','Turns per win', '勝利時の平均ターン') }}<strong>{{ report.wins?number(report.meanWinTurns):'—' }}</strong></div>
          </div>
          <p v-if="!report.wins">{{ t('本次未观察到胜利，以下为试算队。','No wins observed. Showing the team tested.', '今回は勝利がありませんでした。以下は試算用の編成です。') }}</p>
          <p>{{ t('胜后投球的基础捕获率为','Base catch chance on a throw after victory is', '勝利後のボール投球時の基本捕獲率は') }}
            {{ report.catchGivenWin*100 }}%{{ t('。以上仅统计战斗，未模拟投球。','. Battle trials exclude throws.', 'です。集計はバトルのみで、投球はシミュレートしていません。') }}</p>
        </template>
        <article v-for="(team,i) in lineups" :key="i" data-world-team>
          <header v-if="shield">
            <strong>{{ t('第 ','Team ', '第') }}{{ i+1 }}{{ t(' 队','', 'チーム') }} · {{ number(team.seconds) }} s</strong>
            <b>{{ t('预计','Expected', '予想') }} {{ number(team.expected) }}</b>
          </header>
          <div class="slots">
            <TrainingRow v-for="{m,index,restore} in team.rows" :key="index" class="member" :data-index="index"
              :member="m" :fixed-bonus="shield ? rules.shinyFoe * 100 : undefined" :restore="restore">
              <template #sprite><PokedexSprite :mon-id="m.id" :shiny="m.shiny" alt=""/></template>
              <small>Box {{ index+1 }}</small>
            </TrainingRow>
          </div>
          <BoxDayCareNotice :box="box" :order="team.order" />
          <WorldBossLink v-if="!progress && team.replay" :request="team.replay" />
        </article>
      </div>
      <small>{{ t('仅用自有成员，出战前请解除临时占用。','Owned Pokémon only. Free any busy members before battle.', '自分のポケモンのみを使用します。出場前に一時的な割り当てを解除してください。') }}</small>
    </template>
  </section>
</template>

<style scoped>
.world-box { margin:16px 0; font-size:14px; line-height:1.55; overflow-wrap:anywhere; }
header,.progress { display:flex; flex-wrap:wrap; gap:6px; align-items:center; justify-content:space-between; }
header strong { font-size:16px; }
.world-box p { margin:10px 0; line-height:1.55; }
.world-box small { display:block; font-size:13px; color:var(--vp-c-text-2); }
label,article { display:block; margin-top:12px; }
select { margin-inline-start:6px; min-width:84px; padding:6px; }
button { border:1px solid var(--vp-c-divider); border-radius:8px; min-height:44px; padding:6px 12px; font-weight:650; }
.go { margin:12px 0; width:100%; color:var(--vp-c-white); background:var(--vp-c-brand-3); }
.go:hover { background:var(--vp-c-brand-2); }
.progress { margin:12px 0; }
.modes,.slots { display:grid; gap:6px; }
.modes { grid-template-columns:repeat(3,minmax(0,1fr)); }
.modes button { padding:6px 2px; }
.modes [aria-pressed=true] { color:var(--vp-c-brand-1); border-color:currentColor; background:var(--vp-c-brand-soft); }
.summary { display:flex; flex-wrap:wrap; justify-content:space-between; background:var(--vp-c-brand-soft); padding:14px; border-radius:10px; gap:10px; margin-top:10px; }
.summary strong { display:block; color:var(--vp-c-brand-1); font-size:23px; }
article { border-top:1px solid var(--vp-c-divider); padding:12px 0; }
.slots { grid-template-columns:repeat(auto-fit,minmax(min(100%,188px),1fr)); margin:8px 0; }
.member { background:var(--vp-c-bg-soft); border-radius:8px; padding:8px; }
.member img { width:48px; height:48px; object-fit:contain; flex:none; }
</style>
