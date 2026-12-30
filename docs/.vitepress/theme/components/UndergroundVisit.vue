<script setup>
import {computed, onMounted, ref} from 'vue';
import {useLocale} from '../utils/i18n';
import UndergroundMemberStrip from './UndergroundMemberStrip.vue';
import {refreshChoices,sentCount,finished} from '../utils/undergroundPlay.mjs';
import UndergroundCaveSelect from './UndergroundCaveSelect.vue';
const props=defineProps(['log','input','running','issue','optimizing']);
const emit=defineEmits(['store','collect','optimize']);
const {t,tf}=useLocale();
const clear=ref(false),root=ref(null);
const sent=computed(()=>sentCount(props.log));
const active=i=>props.log.history.at(-1).trips.some(t=>t.slot===i);
function pick(i,key){const draws=props.log.draws.slice();draws[i]=key;emit('store',{...props.log,draws});}
function reload(){window.location.reload();}
onMounted(()=>{if(props.log?.pending)root.value.focus();});
</script>
<template>
  <section class="visit" tabindex="-1" ref="root" data-ug="visit">
    <div v-if="issue==='STALE_DISPATCH'" role="alert">
      <strong>{{t('其他标签页已更新派遣记录，本页已暂停。','Another tab updated your dispatches. This tab is paused.')}}</strong>
      <button type="button" class="collect" @click="reload">{{t('刷新并查看最新记录','Reload to see the latest dispatches')}}</button>
    </div>
    <p v-else-if="issue" role="alert">{{issue==='DAY_EXPIRED'?t('累计用时已达 24 小时，不能继续派遣。','The 24-hour dispatch limit has been reached.'):t('派遣记录与当前 Box 或洞窟不符，已暂停续排。','Dispatch history no longer matches this Box or its caves. Planning paused.')}}</p>
    <template v-else>
      <header><strong>{{tf('已派 {n}/10 趟','Sent {n}/10 trips',{n:sent})}}</strong></header>
      <UndergroundMemberStrip data-ug="latest-wave" :row="log.history.at(-1)" :input="input" :revision="log.revision"
        :aria-label="tf('第 {n} 波','Wave {n}',{n:log.history.length})" />
      <details v-if="log.history.length>1"><summary>{{t('此前派遣记录','Earlier dispatches')}}</summary>
        <div v-for="(row,i) in log.history.slice(0,-1)" :key="i">
          <strong>{{tf('第 {n} 波','Wave {n}',{n:i+1})}}</strong>
          <UndergroundMemberStrip :row="row" :input="input" :revision="log.revision" />
        </div>
      </details>
      <p v-if="finished(log)" data-ug="finished">{{t('今日十趟已全部收齐。','All ten trips collected today.')}}</p>
      <template v-else-if="log.pending">
        <p>{{sent===10?t('末波收齐后确认完成。','Confirm after collecting the last wave.'):t('整波收齐后，按坑选择新洞窟。未派的坑位已保留。','Collect the wave and enter the new caves. Idle bays stay unchanged.')}}</p>
        <div v-if="sent<10" class="bays">
          <UndergroundCaveSelect v-for="(key,i) in log.draws" :key="i" :bay="i" :opening="log.draws" :model-value="key"
            :label="tf('坑 {n}','Bay {n}',{n:i+1})" :disabled="!active(i)" :choices="refreshChoices(log)" @update:model-value="pick(i,$event)" />
        </div>
        <button type="button" class="collect" :disabled="!input.target || (sent<10 && log.draws.includes(''))" @click="emit('collect')">
          {{sent===10?t('全部收齐，完成今日派遣','All collected · Finish day'):t('整波已收齐，查看下一波','Wave collected · View next teams')}}</button>
      </template>
      <template v-else>
        <p v-if="!log.replay || optimizing">{{t('点击生成推荐，按剩余队员续排。','Generate teams with your remaining members.')}}</p>
        <button v-if="log.replay" type="button" data-ug="optimize" :disabled="running" @click="emit('optimize')">
          {{optimizing?t('返回原方案','Back to original plan'):t('改为重新优化剩余行程','Switch to reoptimizing remaining trips')}}
        </button>
      </template>
    </template>
    <template v-if="issue!=='STALE_DISPATCH'">
      <button v-if="!clear" type="button" :disabled="running" @click="clear=true">{{t('清除派遣记录','Clear dispatch history')}}</button>
      <div v-else>{{t('清除不会退回游戏次数。确认今天没有已派队伍后再重开。','Clearing does not restore trips. Restart only if no teams were sent today.')}}
        <button type="button" :disabled="running" @click="emit('store',null)">{{t('确认清除','Confirm clear')}}</button>
        <button type="button" @click="clear=false">{{t('取消','Cancel')}}</button></div>
    </template>
  </section>
</template>
<style scoped>
.visit{--ink:var(--ug-tone);--accent:var(--ug-tone);--keyline:var(--ug-border);--tint:var(--ug-wash);margin:12px 0;padding:14px;border:1px solid var(--keyline);border-radius:12px;background:var(--tint);font-size:14px;scroll-margin:120px;overflow-wrap:anywhere}
strong{font-size:16px;color:var(--ink)}
.bays{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;container:dispatch / inline-size}
button,summary{cursor:pointer;color:var(--accent);font-weight:600;min-height:40px;padding:8px 0}button+button{margin-left:12px}
.collect{display:block;width:100%;margin-top:12px;border-radius:8px;background:#125883;color:white;padding:10px}
button:disabled{opacity:.55;cursor:default}p{margin:6px 0}
</style>
