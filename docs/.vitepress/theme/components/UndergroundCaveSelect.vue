<script setup>
import { computed, nextTick, ref, useId } from 'vue';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import UndergroundTypes from './UndergroundTypes.vue';

const value = defineModel();
defineProps({ bay:Number, label:String, disabled:Boolean });
const { t, typeName } = useLocale();
const { trUgTheme } = useDomainI18n();
const themes = Object.entries(caveTypes).map(([key,types]) => ({key, types, shortZh:caveNames[key]}));
const native = typeof window !== 'undefined' && window.matchMedia('(forced-colors: active)').matches;
const placeholder = t('选当前洞窟', 'Current cave');
const selected = computed(() => themes.find(row => row.key === value.value));
const id = useId();
const trigger = ref(null), menu = ref(null);
const cursor = ref(-1);
const open = computed(() => cursor.value >= 0);
function close() { cursor.value = -1; }
function choose(row) {
  value.value = row.key;
  close();
}
async function show() {
  trigger.value.focus({preventScroll:true});
  cursor.value = Math.max(0, themes.indexOf(selected.value));
  await nextTick();
  const list = menu.value;
  const rect = trigger.value.getBoundingClientRect();
  const below = document.documentElement.clientHeight - rect.bottom - 12, above = rect.top - 80;
  const up = below < list.offsetHeight && above > below;
  list.style.bottom = up ? 'calc(100% + 4px)' : 'auto';
  list.style.top = up ? 'auto' : 'calc(100% + 4px)';
  list.style.maxHeight = Math.max(80, up ? above : below) + 'px';
  const left = Math.min(0, document.documentElement.clientWidth - 10 - list.offsetWidth - rect.left);
  list.style.left = Math.max(10 - rect.left, left) + 'px';
  reveal();
}
function reveal() {
  const list = menu.value;
  const row = list.children[cursor.value];
  if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
  else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)
    list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
}
function onKey(event) {
  const key = event.key;
  if (key === 'Escape' && open.value) {
    event.preventDefault();
    event.stopPropagation();
    close();
  } else if (['ArrowDown','ArrowUp','Home','End'].includes(key)) {
    event.preventDefault();
    if (!open.value) show();
    const last = themes.length - 1;
    if (key === 'Home') cursor.value = 0;
    if (key === 'End') cursor.value = last;
    if (key === 'ArrowDown' && menu.value) cursor.value = Math.min(last,cursor.value + 1);
    if (key === 'ArrowUp' && menu.value) cursor.value = Math.max(0,cursor.value - 1);
    if (menu.value) reveal();
  } else if (open.value && (key === 'Enter' || key === ' ')) {
    event.preventDefault();
    choose(themes[cursor.value]);
  }
}
</script>

<template>
  <div class="cave-bay">
    <span :id="id+'-label'">{{ label }}</span>
    <div class="cave-field">
      <select v-model="value" :data-cave="bay" :disabled="disabled" :aria-labelledby="id+'-label'"
        :inert="!native" :class="{native}">
        <option value="" disabled>{{ placeholder }}</option>
        <option v-for="row in themes" :key="row.key" :value="row.key">
          {{ trUgTheme(row.shortZh) }} · {{ row.types.map(k=>typeName(k)).join(' / ') }}
        </option>
      </select>
      <button v-if="!native" ref="trigger" type="button" class="cave-choice" role="combobox" :disabled="disabled"
        :aria-labelledby="id+'-label '+id+'-value'" :aria-expanded="open" :aria-controls="open ? id : undefined"
        :aria-activedescendant="open ? id+'-'+cursor : undefined"
        @click="open ? close() : show()" @keydown="onKey" @blur="close">
        <span :id="id+'-value'">{{ selected ? trUgTheme(selected.shortZh) : placeholder }}</span>
        <span v-if="selected" class="types"><UndergroundTypes :types="selected.types" /></span>
      </button>
      <div v-if="open" :id="id" ref="menu" class="cave-list" role="listbox" :aria-labelledby="id+'-label'"
        @mousedown.prevent>
        <div v-for="(row,i) in themes" :id="id+'-'+i" :key="row.key" class="cave-choice" role="option"
          :aria-selected="row.key===value" :class="{highlight:i===cursor}" @pointermove="cursor=i" @click="choose(row)">
          <span>{{ trUgTheme(row.shortZh) }}</span>
          <span class="types"><UndergroundTypes :types="row.types" /></span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cave-bay { flex:1 1 158px; min-width:0; display:grid; gap:4px; }
.cave-field { position:relative; min-width:0; }
.cave-choice { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:3px 8px;
  cursor:pointer; padding:7px 10px; min-height:40px; font-size:14px; line-height:1.4; color:var(--vp-c-text-1); }
button.cave-choice { position:relative; width:100%; padding-right:29px; text-align:left;
  border:1px solid var(--pc-border-strong); border-radius:6px; background:var(--surface); }
button.cave-choice::after { content:''; width:7px; height:7px; border:solid currentColor; border-width:0 2px 2px 0;
  position:absolute; right:12px; top:calc(50% - 5px); transform:rotate(45deg); }
button:disabled { cursor:default; background:var(--vp-c-bg-soft); }
button:focus-visible, button[aria-expanded=true] { outline:2px solid var(--tone); outline-offset:1px; }
.types { display:inline-flex; gap:4px; flex-wrap:wrap; }
.types :deep(.pc-type-pill) { font-size:12px; padding:2px 6px; }
@container (max-width:640px) {
  .cave-bay:lang(en) { grid-column:1 / -1; flex-basis:100%; }
  button.cave-choice { padding-inline:7px 22px; }
  button.cave-choice::after { right:8px; }
  button:lang(en) .types { flex-basis:100%; }
}
.cave-list { position:absolute; z-index:5; left:0; top:calc(100% + 4px); width:max-content; min-width:100%;
  max-width:calc(100vw - 20px); overflow:auto; overscroll-behavior:contain; padding:4px; border:1px solid var(--line);
  border-radius:9px; box-shadow:var(--vp-shadow-3); background:var(--surface); }
[role=option] { border-radius:5px; gap:4px 12px; }
@media (max-width:350px) {
  [role=option] { padding-inline:5px; gap:4px 5px; font-size:13px; }
  .types :deep(.pc-type-pill) { padding-inline:4px; }
}
[aria-selected=true] { color:var(--tone); font-weight:700; box-shadow:inset 3px 0 var(--tone); }
.highlight { background:var(--wash); outline:1px solid var(--tone); outline-offset:-1px; }
/* Use the native control with textual types in system high-contrast mode. */
select { width:100%; appearance:auto; min-height:40px; }
select:not(.native) { position:absolute; inset:0; height:100%; opacity:0; pointer-events:none; }
</style>
