<script setup>
import { computed, ref, shallowRef, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { stageId } from '../utils/eliteCore.mjs';
import { readStage } from '../utils/eliteFull.mjs';
import { eliteSource } from '../utils/eliteBoxStages.mjs';
import manifest from '../../data/elite-full.json';
import EliteWinCard from './EliteWinCard.vue';

const packs=import.meta.glob('../../data/elite-full/*.json',{import:'default'});
const props=defineProps({target:Object});
const {t,tf}=useLocale();
const repeat=ref(false);
const base=computed(()=>stageId(props.target));
const hasRepeat=computed(()=>Object.hasOwn(manifest.files,base.value+'/repeat'));
watch(base,()=>{repeat.value=false});
const stage=computed(()=>base.value+(hasRepeat.value && repeat.value?'/repeat':''));
const view=shallowRef();
const failed=ref(false);
watch(stage,async (key,_,onCleanup)=>{
  let stale=false;
  onCleanup(()=>{stale=true});
  view.value=undefined;
  failed.value=false;
  const name=manifest.files[key];
  if(!name){view.value={cards:[]};return}
  try{
    const pack=await packs['../../data/elite-full/'+name+'.json']();
    if(!stale)view.value=readStage(pack,key);
  }catch(error){
    if(!stale){failed.value=true;console.error(error)}
  }
},{immediate:true});
</script>

<template>
  <section class="ec-wrap" :data-stage="stage" :aria-busy="!view && !failed">
    <div class="ec-tools">
      <template v-if="view?.cards.length">
        <span>{{ tf('{n} 支配队','{n} teams',{n:view.cards.length}, '{n} チーム') }}</span>
        <span v-if="view.missing">{{ tf('其中 {n} 队暂无合格实测','{n} without qualifying results',{n:view.missing}, 'うち {n} チームは条件を満たす実測なし') }}</span>
        <span>{{ view.cards[0].night?t('夜间','Night', '夜'):t('白天','Day', '昼') }}</span>
        <span>{{ view.version }} · {{ view.source==='regular'?t('常规区 · 校准模型','Regular · Calibrated model', '通常エリア・補正済みモデル'):t('特殊区 · 原版实测','Special · Game engine', '特殊エリア・ゲーム本体で実測') }}</span>
        <strong v-if="view.version!==eliteSource.release.version" data-elite-history>{{ tf('历史成绩，{v} 尚未复测','Historical results · not retested on {v}',{v:eliteSource.release.version},'過去の成績・{v} では未検証') }}</strong>
        <span v-if="target.encounter==='chroma'">{{ t('异色首领属性 +15%','Shiny boss stats +15%', '色違いボスの能力 +15%') }}</span>
      </template>
      <div v-if="hasRepeat" class="pc-seg ec-repeat">
        <button v-for="v in [false,true]" :key="String(v)" class="pc-seg-btn" type="button"
          :class="{active:repeat===v}" :aria-pressed="repeat===v" @click="repeat=v">
          {{ v?t('复战','Rematch', '再挑戦'):t('首通','First clear', '初回クリア') }}
        </button>
      </div>
    </div>
    <p v-if="failed" role="alert">{{ t('配队加载失败，请刷新重试。','Unable to load teams. Refresh to retry.', '編成を読み込めませんでした。ページを再読み込みしてください。') }}</p>
    <p v-else-if="!view" role="status">{{ t('正在加载配队…','Loading teams…', '編成を読み込み中…') }}</p>
    <p v-else-if="!view.cards.length">{{ t('本关暂无可用实测。','No tested teams for this stage yet.', 'このステージでは利用できる実測がありません。') }}</p>
    <template v-else>
      <EliteWinCard v-for="(card,i) in view.cards" :key="card.key" :card="card" :number="i+1" />
    </template>
  </section>
</template>

<style scoped>
.ec-wrap {
  container-type:inline-size;min-width:0;margin:4px 0 12px;
  font-size:14px;line-height:1.45;font-variant-numeric:tabular-nums;
  --line:var(--pc-border,var(--vp-c-divider));
  --ink:var(--vp-c-text-1);
  --muted:var(--vp-c-text-2);
  --red:var(--vp-c-brand-1);
  --blue:#155b84;
}
:global(.dark .ec-wrap){--blue:#91d6ff}
.ec-tools {display:flex;align-items:center;flex-wrap:wrap;gap:7px 14px;min-height:32px;margin-bottom:6px;font-size:13px;color:var(--muted)}
</style>
