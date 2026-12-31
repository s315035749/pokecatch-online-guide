<script setup>
import {ref,shallowRef,watch} from 'vue';
import {useLocale} from '../utils/i18n';
import {findReport,storedReport} from '../utils/boxTeam/session';
import {playRequest} from '../utils/undergroundPlay.mjs';
import {continuation,originalKey} from '../utils/undergroundReplay.mjs';
import UndergroundBoxResults from './UndergroundBoxResults.vue';

const props=defineProps(['input','log','loanCount','workerLimit']);
const emit=defineEmits(['send']);
const {t}=useLocale();
const selected=ref(props.log.replay.plan);
const route=shallowRef(null);
const status=ref('');
watch([()=>props.input,()=>props.log],async ([base,log],_,onCleanup)=>{
  let active=true;
  onCleanup(()=>{active=false;});
  route.value=null;
  selected.value=log.replay.plan;
  status.value='loading';
  try{
    const key=originalKey(base,log);
    if(!key){status.value='settings';return;}
    const report=findReport('underground',key)??await storedReport('underground',key);
    if(!active)return;
    if(!report){status.value='missing';return;}
    const input=playRequest(base,log);
    const plans=continuation(report,log,input,{actionsOnly:true});
    if(!plans){status.value='prefix';return;}
    route.value={report,input,plans};
  }catch(error){
    if(!(error instanceof RangeError))throw error;
    status.value=error.message==='DAY_EXPIRED'?'limit':'prefix';
  }
},{immediate:true});

function send(trips){
  emit('send',route.value.input,trips,{...props.log.replay,plan:selected.value});
}
</script>
<template>
  <div data-ug="replay">
    <UndergroundBoxResults v-if="route" v-model:plan="selected" :continuation="route.plans"
      :loan-count="loanCount" :worker-limit="workerLimit"
      :report="route.report" :target="route.input.target" :night="input.night" :box="input.box"
      :revision="input.revision" :live="log" :borrow-tier="input.context.borrowTier" @send="send" />
    <p v-else role="status">
      <template v-if="status==='loading'">{{t('正在读取原方案…','Loading the original plan…', '元のプランを読み込み中…')}}</template>
      <template v-else-if="status==='settings'">{{t('条件已更改。请恢复原设置或重新优化剩余行程。','Settings changed. Restore them or reoptimize the remaining trips.', '条件が変わりました。元の設定に戻すか、残りの派遣を組み直してください。')}}</template>
      <template v-else-if="status==='limit'">{{t('按原方案将达到 24 小时上限，请重新优化剩余行程。','The original plan would reach the 24-hour limit. Reoptimize the remaining trips.', '元のプランでは24時間の上限に達します。残りの派遣を組み直してください。')}}</template>
      <template v-else-if="status==='missing'">{{t('原方案缓存已失效。已派记录仍保留，请重新优化剩余行程。','The original plan is no longer cached. Dispatches are saved. Reoptimize the remaining trips.', '元のプランのキャッシュが無効になりました。派遣済みの記録は残っています。残りの派遣を組み直してください。')}}</template>
      <template v-else>{{t('原方案与已派记录不匹配，请重新优化剩余行程。','The original plan no longer matches your dispatches. Reoptimize the remaining trips.', '元のプランと派遣記録が一致しません。残りの派遣を組み直してください。')}}</template>
    </p>
  </div>
</template>
