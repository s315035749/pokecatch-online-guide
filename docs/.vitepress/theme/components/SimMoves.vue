<script setup>
import {computed} from 'vue';
import {useLocale} from '../utils/i18n';
import {editMoves,moveOptions} from '../utils/boxTeam/party.mjs';
import {moveName} from './BoxMoveSettings.vue';

const props=defineProps({member:{type:Object,required:true}});
const emit=defineEmits(['change']);
const {t,typeName}=useLocale();
const options=computed(()=>{
  const m=props.member;
  return moveOptions(m).map(key=>{
    const off=m.ban?.includes(key)??false;
    const edit=editMoves(m,off?{restore:[key]}:{disable:[key]});
    return {key,off,next:edit?.ban};
  });
});
</script>

<template>
  <details v-if="options.length" class="moves">
    <summary>{{ t('招式设置','Move settings','技の設定') }}</summary>
    <p>{{ t('选中要禁用的招式，至少保留一个伤害招式。','Select moves to disable. Keep at least one damaging move.','無効にする技を選びます。攻撃技を必ず1つ以上残してください。') }}</p>
    <div>
      <button v-for="{key,off,next} in options" :key="key" type="button" :data-move="key"
        :aria-pressed="off" :disabled="!next" @click="emit('change',next)">
        {{ off?t('禁用 · ','Disabled · ','無効 · '):'' }}{{ moveName(key,t,typeName) }}
      </button>
    </div>
  </details>
</template>

<style scoped>
.moves {font-size:13px;padding:4px 0}
.moves summary {cursor:pointer;color:var(--accent);font-weight:650}
.moves p {margin:4px 0 8px}
.moves div {display:flex;flex-wrap:wrap;gap:6px}
.moves button {font:inherit;padding:5px 9px;border:1px solid var(--pc-border);background:var(--pc-surface);border-radius:6px}
.moves button[aria-pressed=true] {color:#fff;background:#ad3041;border-color:#ad3041;font-weight:700}
.moves button:disabled {opacity:.55;cursor:not-allowed}
</style>
