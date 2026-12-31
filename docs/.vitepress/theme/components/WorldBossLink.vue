<script setup>
import { useLocale } from '../utils/i18n';
import TeamSimulationLink from './TeamSimulationLink.vue';

defineProps({ request:Object });
const { t } = useLocale();
</script>

<template>
  <div class="world-link">
    <template v-if="request">
      <span v-if="request.mode==='worldboss'">{{ t('模拟目标','Damage goal', 'シミュレーション対象') }}
        {{ request.targetDmg.toLocaleString(t('zh-CN', 'en-US', 'ja-JP')) }}</span>
      <TeamSimulationLink :request="request" />
    </template>
    <span v-else>{{ t('模拟器不支持这组出战配置。','The simulator does not support this lineup.', 'この出場設定にはシミュレーターが対応していません。') }}</span>
  </div>
</template>

<style scoped>
.world-link {display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px 12px;margin-top:10px;font-size:13px;color:var(--vp-c-text-2);}
</style>
