<script>
import dictionary from '../../data/en-dict.json';
import { japanese } from '../utils/i18n';

const slug = x => x.toLowerCase().replace(/[^a-z0-9]/g, '');
const names = new Map(Object.entries(dictionary.moves).map(([zh, en]) => [slug(en), [zh, en]]));
export function moveName(key,t,typeName) {
  const form = /^(judgment|techno-blast)-([a-z]+)$/.exec(key);
  const entry = names.get(slug(form?.[1] ?? (key === 'vice-grip' ? 'vise-grip' : key)));
  const label = entry ? t(entry[0],entry[1],japanese?.moves[entry[0]]) : key;
  return form ? label + ' · ' + typeName(form[2]) : label;
}
</script>

<script setup>
import { useLocale } from '../utils/i18n';

// ban is the final setting, including any moves already disabled in the Box.
defineProps({ ban: Array, restore: Array, locked: Boolean });
const { t, typeName } = useLocale();
const move=key=>moveName(key,t,typeName);
</script>

<template>
  <span v-if="ban?.length || (!locked && restore?.length)" class="box-moves">
    <span v-for="key in ban" :key="'off:'+key" class="box-move-setting" :data-action="locked ? 'disabled' : 'disable'">
      {{ locked ? t('已禁用', 'Disabled','無効中') : t('禁用', 'Disable','無効にする') }} {{ move(key) }}
    </span>
    <span v-for="key in locked ? [] : restore" :key="'on:'+key" class="box-move-setting restore" data-action="restore">
      {{ t('恢复', 'Enable','有効に戻す') }} {{ move(key) }}
    </span>
  </span>
</template>

<style scoped>
.box-moves {
  display: flex; flex-wrap: wrap; justify-content: center; gap: 4px;
  min-width: 0; max-width: 100%; margin-top: 5px;
}
.box-move-setting {
  display: inline-flex; align-items: center; gap: 4px;
  min-width: 0; max-width: 100%; box-sizing: border-box; padding: 2px 6px;
  font-size: 12px; line-height: 1.45; font-weight: 650; text-align: start;
  white-space: normal; overflow-wrap: anywhere; border-radius: 6px;
  color: #a32639; background: #fff0f1;
}
.box-move-setting:lang(ja) { word-break: keep-all; text-wrap: balance; }
.box-move-setting::before {
  content: ''; box-sizing: border-box; flex: none; width: 12px; height: 12px;
  border: 1.5px solid currentColor; border-radius: 50%;
  background: linear-gradient(45deg, transparent 42%, currentColor 43% 57%, transparent 58%);
}
.restore { color: #086049; background: #dff7ec; }
.restore::before {
  width: 10px; height: 6px; margin: 0 1px 3px; transform: rotate(-45deg);
  border: solid currentColor; border-width: 0 0 2px 2px; border-radius: 0; background: none;
}
.dark .box-move-setting { color: #ffbdc5; background: #4a212d; }
.dark .restore { color: #92ead2; background: #123e35; }
</style>
