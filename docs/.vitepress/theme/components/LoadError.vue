<script setup lang="ts">
import { useLocale } from '../utils/i18n';

defineProps<{ slow?: boolean }>();
const { t } = useLocale();
function reload() {
  window.location.reload();
}
</script>

<template>
  <div class="pc-load-retry" role="alert">
    {{ slow ? t('加载较慢', 'Taking longer than usual') : t('部分内容加载失败', 'Some content could not load') }}
    <button type="button" @click="reload">{{ t('重新加载页面', 'Reload page') }}</button>
  </div>
</template>
