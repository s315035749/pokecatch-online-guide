<script setup>
import { computed } from 'vue';
import { deviceVersion } from '../utils/ugSeedDevice.mjs';
import { useLocale } from '../utils/i18n';

const props = defineProps({ latest: { type: String, default: deviceVersion }, box: { type: Object, required: true } });
const { t } = useLocale();
const saved = computed(() => props.box.boxSource === 'save');
const version = computed(() => props.box.bookmarkVersion);
const older = computed(() => version.value &&
  version.value.localeCompare(props.latest, 'en', { numeric: true }) < 0);
</script>

<template>
  <div class="box-bookmark-version">
    <span v-if="saved">{{ t('Box 来源', 'Box source','ボックスの取込元') }} <b>{{ t('游戏存档', 'Game save','ゲームのセーブデータ') }}</b></span>
    <span v-else>{{ t('Box 来源书签版本', 'Box bookmark','使用したブックマーク') }}
      <b :class="{ older }">{{ version ? 'v' + version : t('未知', 'Unknown','不明') }}</b>
    </span>
    <span>{{ t('最新书签版本', 'Latest bookmark','最新のブックマーク') }} <b>v{{ latest }}</b></span>
  </div>
</template>

<style scoped>
.box-bookmark-version {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 14px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
  font-variant-numeric: tabular-nums;
}
.box-bookmark-version span { white-space: nowrap; }
.box-bookmark-version b { color: var(--vp-c-text-1); font-weight: 600; }
.box-bookmark-version .older { color: var(--vp-c-warning-1); }
@media (max-width: 359px) {
  .box-bookmark-version { column-gap: 20px; }
  .box-bookmark-version b { display: block; }
}
</style>
