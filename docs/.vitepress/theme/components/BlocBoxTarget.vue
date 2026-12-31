<script setup lang="ts">
import { useLocale } from '../utils/i18n';
import BlocBossPicker from './BlocBossPicker.vue';

const { t } = useLocale();
const boss = defineModel<number>('boss');
const flavor = defineModel<string>('flavor', { required: true });
const options = [
  ['atk','辣','Spicy','からい','#f06156'], ['def','酸','Sour','すっぱい','#e7b62c'], ['spa','涩','Dry','しぶい','#4a8ee5'],
  ['spd','苦','Bitter','にがい','#47ad79'], ['spe','甜','Sweet','あまい','#ec77ad'], ['all','周末全色','Weekend mix','週末・全色','']
];
</script>

<template>
  <div class="bloc-target">
    <BlocBossPicker :selected-boss-id="boss" @select="boss = $event" />
    <fieldset>
      <legend>{{ t('选择口味','Choose a flavor', '味を選択') }}</legend>
      <div class="bloc-flavors">
        <label v-for="[key,zh,en,ja,color] in options" :key="key">
          <input v-model="flavor" type="radio" name="bloc-flavor" :value="key" />
          <i :style="{ backgroundColor:color }" aria-hidden="true"></i>{{ t(zh,en,ja) }}
        </label>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
fieldset { border:0; padding:0; margin:0; min-width:0; }
legend { font-weight:700; padding:0; margin-bottom:6px; }
.bloc-flavors { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:6px; }
label { position:relative; display:flex; align-items:center; justify-content:center; gap:6px; min-height:42px; padding:4px; cursor:pointer; border:1px solid var(--line); border-radius:7px; font-size:14px; line-height:1.25; }
input { position:absolute; inset:0; width:100%; height:100%; margin:0; opacity:0; cursor:pointer; }
label:has(:checked), label:hover { color:var(--accent); border-color:var(--accent); background:var(--tint); }
label:has(:checked) { font-weight:700; box-shadow:inset 0 0 0 1px var(--accent); }
label:has(:focus-visible) { outline:2px solid var(--accent); outline-offset:2px; }
i { width:12px; height:12px; border-radius:50%; flex:none; }
input[value="all"] + i { background:conic-gradient(#f06156 20%,#e7b62c 20% 40%,#4a8ee5 40% 60%,#47ad79 60% 80%,#ec77ad 80%); }
@container boss (max-width: 780px) {
  .bloc-flavors { grid-template-columns:repeat(3,minmax(0,1fr)); }
}
@container boss (max-width: 480px) {
  .bloc-flavors { grid-template-columns:1fr 1fr 1.4fr; }
  label { text-align:center; gap:4px; }
}
@container boss (max-width: 350px) {
  .bloc-flavors { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
</style>
