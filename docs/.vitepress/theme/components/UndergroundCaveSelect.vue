<script setup>
import { computed, ref, useId, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import UndergroundTypes from './UndergroundTypes.vue';

const value = defineModel();
const props = defineProps({ bay:Number, label:String, disabled:Boolean, opening:Array, choices:Array });
const { t, typeName } = useLocale();
const { trUgTheme } = useDomainI18n();
const themes = Object.entries(caveTypes).map(([key,types]) => ({key, types, shortZh:caveNames[key]}));
const native = typeof window !== 'undefined' && window.matchMedia('(forced-colors: active)').matches;
const placeholder = props.opening ? t('选择洞窟', 'Select cave', '洞窟を選ぶ') : t('选当前洞窟', 'Current cave', '現在の洞窟を選ぶ');
const clear = t('清空此坑', 'Clear bay', 'この枠をクリア');
const selected = computed(() => themes.find(row => row.key === value.value));
const available = computed(() => props.opening
  ? themes.filter(row => row === selected.value ||
      (!props.opening.includes(row.key) && (!props.choices || props.choices.includes(row.key))))
  : themes);
const canClear = computed(() => !!(props.opening && selected.value));
const options = computed(() => canClear.value ? [...available.value,{key:''}] : available.value);
const id = useId();
const trigger = ref(null), menu = ref(null);
const cursor = ref(-1);
const open = computed(() => cursor.value >= 0);
function close() { cursor.value = -1; }
function choose(row) {
  value.value = row.key;
  close();
}
function show() {
  trigger.value.focus({preventScroll:true});
  cursor.value = Math.max(0, options.value.indexOf(selected.value));
}
watch(() => props.disabled, disabled => { if (disabled) close(); });
watch(open, (visible, _, cleanup) => {
  if (!visible) return;
  placeMenu();
  reveal();
  window.addEventListener('resize',placeMenu);
  window.addEventListener('scroll',placeMenu);
  cleanup(() => {
    window.removeEventListener('resize',placeMenu);
    window.removeEventListener('scroll',placeMenu);
  });
}, {flush:'post'});
function placeMenu() {
  const list = menu.value;
  const rect = trigger.value.getBoundingClientRect();
  const below = document.documentElement.clientHeight - rect.bottom - 12, above = rect.top - 112;
  const up = below < list.scrollHeight + 2 && above > below;
  list.style.bottom = up ? 'calc(100% + 4px)' : 'auto';
  list.style.top = up ? 'auto' : 'calc(100% + 4px)';
  list.style.maxHeight = Math.max(80, up ? above : below) + 'px';
  const left = Math.min(0, document.documentElement.clientWidth - 10 - list.offsetWidth - rect.left);
  list.style.left = Math.max(10 - rect.left, left) + 'px';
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
    const last = options.value.length - 1;
    if (key === 'Home') cursor.value = 0;
    if (key === 'End') cursor.value = last;
    if (key === 'ArrowDown' && menu.value) cursor.value = Math.min(last,cursor.value + 1);
    if (key === 'ArrowUp' && menu.value) cursor.value = Math.max(0,cursor.value - 1);
    if (menu.value) reveal();
  } else if (open.value && (key === 'Enter' || key === ' ')) {
    event.preventDefault();
    choose(options.value[cursor.value]);
  }
}
</script>

<template>
  <div class="cave-bay" :class="{opening,filled:selected}">
    <span v-if="!opening || native" :id="id+'-label'">{{ label }}</span>
    <div class="cave-field">
      <select v-model="value" :data-cave="bay" :disabled="disabled" :aria-labelledby="id+'-label'"
        :inert="!native" :aria-hidden="!native" :class="{native}">
        <option value="" :disabled="!canClear">{{ canClear ? clear : placeholder }}</option>
        <option v-for="row in available" :key="row.key" :value="row.key">
          {{ trUgTheme(row.shortZh) }} · {{ row.types.map(k=>typeName(k)).join(' / ') }}
        </option>
      </select>
      <button v-if="!native" ref="trigger" type="button" class="cave-choice" role="combobox" :disabled="disabled"
        :aria-labelledby="id+'-label '+id+'-value'" :aria-expanded="open" :aria-controls="open ? id : undefined"
        :aria-activedescendant="open ? id+'-'+cursor : undefined"
        @click="open ? close() : show()" @keydown="onKey" @blur="close">
        <span v-if="opening" :id="id+'-label'" class="bay-label">{{ label }}</span>
        <span :id="id+'-value'" class="cave-name">{{ selected ? trUgTheme(selected.shortZh) : placeholder }}</span>
        <span v-if="selected" class="types"><UndergroundTypes :types="selected.types" /></span>
      </button>
      <div v-if="open" :id="id" ref="menu" class="cave-list" role="listbox" :aria-labelledby="id+'-label'"
        @mousedown.prevent>
        <div v-for="(row,i) in options" :id="id+'-'+i" :key="row.key" class="cave-choice" role="option" :data-theme="row.key"
          :aria-selected="row.key===value" :class="{highlight:i===cursor}" @pointermove="cursor=i" @click="choose(row)">
          <span>{{ row.key ? trUgTheme(row.shortZh) : clear }}</span>
          <span v-if="row.key" class="types"><UndergroundTypes :types="row.types" /></span>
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
  .cave-bay:not(.opening):lang(en) { grid-column:1 / -1; flex-basis:100%; }
  button.cave-choice { padding-inline:7px 22px; }
  button.cave-choice::after { right:8px; }
  .cave-bay:not(.opening) button:lang(en) .types { flex-basis:100%; }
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
.opening { --tone:var(--accent); --surface:var(--pc-surface); --wash:var(--tint); --line:var(--keyline); }
.opening button.cave-choice {
  display:flex; flex-direction:column; align-items:stretch; justify-content:center; gap:6px;
  height:100%; min-height:110px; padding:14px 16px; border:1px solid var(--pc-border-strong); border-radius:10px;
}
.opening button.cave-choice::after { display:none; }
.bay-label { display:flex; align-items:center; justify-content:space-between; color:var(--tone); font-size:13px; font-weight:700; }
.bay-label::after { content:''; width:8px; height:8px; border:solid currentColor; border-width:0 2px 2px 0;
  margin:0 3px 4px; transform:rotate(45deg); }
[aria-expanded=true] .bay-label::after { transform:rotate(225deg); margin-block:4px 0; }
.opening .cave-name { color:var(--vp-c-text-2); font-size:16px; text-wrap:balance; }
.opening.filled button.cave-choice { border-color:var(--tone); background:var(--wash); }
.opening.filled .cave-name { color:var(--vp-c-text-1); font-weight:700; }
.opening button:disabled { opacity:.65; }
.opening [role=option] { min-height:44px; }
[role=option][data-theme=""] { margin-top:3px; border-top:1px solid var(--line); color:var(--vp-c-text-2); }
@container dispatch (max-width:490px) {
  .opening button.cave-choice { padding:12px 10px; min-height:90px; gap:5px; justify-content:flex-start; }
  .opening .cave-name { font-size:14px; }
  .opening .types { gap:3px; }
  .opening .types :deep(.pc-type-pill) { padding-inline:4px; }
}
/* Use the native control with textual types in system high-contrast mode. */
select { width:100%; appearance:auto; min-height:40px; }
select:not(.native) { position:absolute; inset:0; height:100%; opacity:0; pointer-events:none; }
</style>
