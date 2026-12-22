<script>
import dictionary from '../../data/en-dict.json';

const slug = x => x.toLowerCase().replace(/[^a-z0-9]/g, '');
const names = new Map(Object.entries(dictionary.moves).map(([zh, en]) => [slug(en), [zh, en]]));
export function moveName(key,t,typeName) {
  const form = /^(judgment|techno-blast)-([a-z]+)$/.exec(key);
  const entry = names.get(slug(form?.[1] ?? (key === 'vice-grip' ? 'vise-grip' : key)));
  const label = entry ? t(...entry) : key;
  return form ? label + ' · ' + typeName(form[2]) : label;
}
</script>

<script setup>
import { useLocale } from '../utils/i18n';

// ban is the final setting, including any moves already disabled in the Box.
defineProps({ ban: Array, restore: Array });
const { t, typeName } = useLocale();
const move=key=>moveName(key,t,typeName);
</script>

<template>
  <span v-if="ban?.length" class="box-move-setting" data-action="disable">
    {{ t('禁用', 'Disable') }} {{ ban.map(move).join(' / ') }}
  </span>
  <span v-if="restore?.length" class="box-move-setting restore" data-action="restore">
    {{ t('恢复', 'Enable') }} {{ restore.map(move).join(' / ') }}
  </span>
</template>

<style scoped>
.box-move-setting {
  display:block; width:fit-content; margin-top:4px; padding:3px 7px;
  font-size:13px; line-height:1.4; font-weight:750; text-align:start;
  color:#9c2537; background:#fff0f0; border-radius:5px; overflow-wrap:anywhere;
}
.restore { color:#086049; background:#dbf6ee }
.dark .box-move-setting { color:#ffbdc5; background:#4a212d }
.dark .restore { color:#92ead2; background:#123e35 }
</style>
