<script setup>
import {ref} from 'vue';
import {useRouter,withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';

const props=defineProps({request:Object});
const router=useRouter();
const {t,localePath}=useLocale();
const failed=ref(false);
function simulate(){
  failed.value=false;
  try{
    sessionStorage.setItem('pokecatch-guide:team-sim:v1',JSON.stringify({version:1,request:props.request}));
  }catch(error){
    if(!['SecurityError','QuotaExceededError'].includes(error.name))throw error;
    failed.value=true;
    return;
  }
  return router.go(withBase(localePath('/tools/win-rate'))+'?from=team');
}
</script>

<template>
  <span v-if="request" class="team-sim-link">
    <button type="button" @click="simulate">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 20V10m5 10v-6m5 6v-9m5 9v-4M3 6l5 3 6-6 6 6m-5 0h5V4"/>
      </svg>
      {{ t('带队去模拟','Simulate this team','このチームで試す') }}
    </button>
    <span v-if="failed" role="alert">{{ t('无法暂存队伍，请允许浏览器使用网站存储后重试。','Allow site storage and try again to transfer this team.','チームを一時保存できません。ブラウザでサイトのデータ保存を許可し、もう一度お試しください。') }}</span>
  </span>
</template>

<style scoped>
.team-sim-link {display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:100%}
.team-sim-link button {display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:5px 12px;border-radius:7px;border:1px solid currentColor;color:var(--vp-c-brand-1);background:var(--vp-c-bg);font:inherit;font-weight:700;font-size:14px;line-height:1.4;cursor:pointer}
.team-sim-link button:hover {background:var(--vp-c-brand-soft)}
.team-sim-link button:focus-visible {outline:2px solid currentColor;outline-offset:2px}
.team-sim-link [role=alert] {color:var(--vp-c-danger-1);font-size:14px}
</style>
