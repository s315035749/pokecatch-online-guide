<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';

const props=defineProps(['steps','progress']);
const {t}=useLocale();
const labels=computed(()=>({
  waiting:t('待计算','Waiting', '待機中'),running:t('进行中','Running', '計算中'),done:t('已完成','Done', '完了'),
  skipped:t('已跳过','Skipped', 'スキップ'),cancelled:t('已取消','Cancelled', 'キャンセル済み'),error:t('失败','Failed', '失敗'),
  empty:t('无可用方案','No plan', 'プランなし'),stopped:t('未执行','Not run', '未実行')
}));
function status(value){
  return value==='waiting'&&props.steps.status!=='running'?'stopped':value;
}
function goal(name){
  if(name==='candy')return t('神奇糖果','Rare Candy', 'ふしぎなアメ');
  if(name==='mixed')return t('综合权衡','Balance', 'バランス調整');
  if(name==='stone-equivalent')return t('进阶石综合','All stones', 'ジュエル総合');
  return t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme'], ['ふつう','ややめずらしい','めずらしい','伝説','至高'])[Number(name.slice(6))];
}
const stages=computed(()=>[t('初筛队伍','Screen', '一次選考'),t('试招复测','Moves & trials', 'わざの検証'),t('编排波次','Waves', '派遣順')]);
const current=computed(()=>{
  const p=props.progress;
  if(!p)return '';
  if(p.stage==null)return p.phase==='borrow'?t('筛选借员','Selecting guests', 'レンタル候補の選定'):
    p.phase==='finalize'?t('汇总方案','Finalizing plans', 'プランの集計'):t('核对库存和洞窟','Checking Box and caves', 'ボックスと洞窟を確認中');
  const action=p.phase==='verify'?t('独立复测','Verifying teams', '別の試行で検証'):
    p.phase==='shortlist'&&p.stage===2?t('复核替补','Checking alternatives', '交代候補の確認'):stages.value[p.stage];
  return goal(p.axis?.name??'stone-equivalent')+' · '+action;
});
const summary=computed(()=>[
  [t('库存与洞窟','Box and caves', 'ボックスと洞窟'),props.steps.prepare],
  ...(props.steps.loans?[[t('筛选借员','Guest selection', 'レンタル候補の選定'),props.steps.loans]]:[]),
  [t('汇总方案','Final plans', 'プランの集計'),props.steps.final]
]);
const count=n=>n.toLocaleString(t('en-US','en-US','ja-JP'));
</script>

<template>
  <section class="ug-steps" data-ug="steps" :data-status="steps.status" :aria-label="t('计算步骤','Calculation steps', '計算の手順')">
    <header>
      <strong>{{ t('计算步骤','Calculation steps', '計算の手順') }}</strong>
      <span role="status" :data-state="steps.status">{{ labels[steps.status] }}</span>
    </header>
    <div class="ug-phases">
      <span v-for="[name,state] in summary" :key="name">
        {{ name }} <b :data-state="status(state)">{{ labels[status(state)] }}</b>
      </span>
    </div>
    <div class="ug-grid" role="table" :aria-label="t('各目标进度','Progress by goal', '目標ごとの進捗')">
      <div class="ug-columns" role="row">
        <span role="columnheader">{{ t('目标','Goal', '目標') }}</span>
        <span v-for="s in stages" :key="s" role="columnheader">{{ s }}</span>
      </div>
      <div v-for="row in steps.rows" :key="row.name" :data-goal="row.name" role="row">
        <span role="rowheader">{{ goal(row.name) }}</span>
        <span v-for="(value,i) in row.steps" :key="i" role="cell" :data-state="status(value)">{{ labels[status(value)] }}</span>
      </div>
    </div>
    <div v-if="steps.status==='running' && progress" class="ug-meter">
      <span>{{ current }}</span>
      <span v-if="progress.total">{{ t('本批','Batch', '今回') }} {{ count(progress.done) }} / {{ count(progress.total) }} {{ t('场','battles', '戦') }}</span>
      <progress :aria-label="current" :max="progress.total||1" :value="progress.total?progress.done:undefined" />
    </div>
  </section>
</template>

<style scoped>
.ug-steps {margin:14px 0 0;padding:14px 16px;border:1px solid var(--vp-c-divider);border-radius:12px;color:var(--vp-c-text-1);background:var(--surface);font-size:14px;line-height:1.45;}
header,.ug-meter,.ug-phases {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px 16px;}
header strong {font-size:16px;}
.ug-phases {justify-content:flex-start;color:var(--vp-c-text-2);font-size:13px;margin:8px 0 12px;}
.ug-phases b {margin-left:3px;}
[data-state] {color:var(--vp-c-text-2);font-weight:500;}
[data-state=done] {color:var(--vp-c-green-1);font-weight:600;}
[data-state=done]::before {content:'✓';margin-right:4px;font-weight:bold;}
[data-state=running] {color:var(--tone);font-weight:700;}
[data-state=error] {color:var(--vp-c-danger-1);}
.ug-grid {font-size:13px;}
.ug-grid [role=row] {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-items:stretch;text-align:center;}
.ug-grid [role=row]+[role=row] {border-top:1px solid var(--vp-c-divider);}
.ug-grid span {display:flex;justify-content:center;align-items:center;min-width:0;padding:7px 4px;overflow-wrap:anywhere;text-wrap:balance;}
.ug-grid span:first-child {justify-content:flex-start;text-align:left;padding-left:10px;font-weight:600;}
.ug-columns {font-weight:600;background:var(--wash);color:var(--tone);border-radius:7px 7px 0 0;}
.ug-grid span[data-state=running] {background:var(--wash);}
.ug-meter {margin-top:10px;font-variant-numeric:tabular-nums;color:var(--tone);font-weight:600;}
.ug-meter progress {width:100%;height:10px;accent-color:var(--tone);}
@media(max-width:600px){
  .ug-steps {padding:10px;font-size:12px;}
  .ug-phases {font-size:12px;gap:4px 12px;}
  .ug-grid {font-size:12px;}
  .ug-grid [role=row] {grid-template-columns:1.1fr repeat(3,minmax(0,1fr));}
  .ug-grid span,.ug-grid span:first-child {padding:6px 2px;line-height:1.3;}
  .ug-grid span[data-state=done]::before {content:none;}
}
</style>
