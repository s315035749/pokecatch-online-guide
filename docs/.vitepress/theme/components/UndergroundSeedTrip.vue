<script>
import pokemonIndex from '../../data/pokemon-index.json';

// Item names such as しずくプレート differ from the type name plus a suffix.
const plateTerms = Object.fromEntries(Object.values(pokemonIndex)
  .filter(p => p.num === 493 && p.plate).map(p => [p.types[0], p.plate.zh]));
</script>

<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { openQuickDex } from '../utils/quickDex';
import { caveNames } from '../utils/undergroundNames.mjs';
import UndergroundTraining from './UndergroundTraining.vue';
import UndergroundTypes from './UndergroundTypes.vue';
import { caveTypes } from '../utils/undergroundThemes.mjs';
import UndergroundResourceIcon from './UndergroundResourceIcon.vue';

const props = defineProps({ row: Object, launchStep: Number, sent: Boolean, duration: String,
  alternates: Number, choice: Number, changing: Boolean, busy: Boolean });
defineEmits(['next-guest']);
const { t, tf, pokeName, typeName } = useLocale();
const { trUgTheme, trTerm } = useDomainI18n();
const plateName = key => tf('{type}石板', '{type} Plate', {type:typeName(key)},
  plateTerms[key] ? trTerm(plateTerms[key]) : '{type}のプレート');
const canCycle = computed(() => !props.sent && props.alternates > 0);
const pick = computed(() => props.choice < 0 ? t('换回首选','Restore top pick', '第一候補に戻す') :
  props.choice ? tf('备选 {i}/{n}','Alt. {i}/{n}',{i:props.choice,n:props.alternates}, '候補 {i}/{n}') : t('首选','Top pick', '第一候補'));
const format = v => (v*(1+props.row.bonus/100)).toLocaleString(undefined,{maximumFractionDigits:2});
const drops = computed(() => {
  const labels = t(['普通','少见','稀有','传说','至尊'], ['Common','Uncommon','Rare','Legendary','Supreme'], ['ふつう','ややめずらしい','めずらしい','伝説','至高']);
  const { geodes, shards, candy } = props.row;
  const list = geodes.flatMap((amount, tier) => amount ? [{
    tier, amount, name: labels[tier] + t('晶洞', ' Geode', tier===1 || tier===2 ? 'ジオード' : 'のジオード')
  }] : []);
  if (!list.length) list.push({ name: t('晶洞', 'Geodes', 'ジオード'), amount: 0 });
  return [...list, { tier: 'shards', name: t('真碎片', 'Shards', '直接入手するかけら'), amount: format(shards) },
    { tier: 'candy', name: t('神奇糖果', 'Rare Candy', 'ふしぎなアメ'), amount: format(candy) }];
});
</script>

<template>
  <article class="seed-trip" :data-trip="row.slot">
    <header>
      <strong v-if="launchStep" class="dispatch-step" :data-step="launchStep">
        {{ tf('第 {n} 个出发','Launch #{n}',{n:launchStep}, '{n}番目に出発') }}
      </strong>
      <div class="ug-cave-title">
        <b>{{ tf('坑 {n}', 'Bay {n}', { n: row.slot + 1 }, '枠{n}') }} · {{ trUgTheme(caveNames[row.theme]) }}</b>
        <span><UndergroundTypes :types="caveTypes[row.theme]" /></span>
      </div>
    </header>
    <dl>
      <div><dt>{{ t('预计到达','Predicted', '予想到達階') }}</dt><dd>F{{ row.floor }}</dd></div>
      <div><dt>{{ t('起始层','Start', '開始階') }}</dt><dd><strong class="seed-start">F{{ row.fromFloor }}</strong></dd></div>
      <div><dt>{{ t('预计耗时','Est. time', '予想時間') }}</dt><dd>{{ duration }}</dd></div>
      <div><dt :title="t('至尊晶洞','Supreme', '至高のジオード')">{{ t('至尊晶洞','Supreme', '至高') }}</dt><dd>{{ row.geodes[4] }}</dd></div>
    </dl>
    <strong v-if="row.cleared<row.fromFloor">{{ t('未通过起层','Starting floor not cleared', '開始階で敗退') }}</strong>
    <ol :aria-label="t('编队顺序','Team slots', '編成順')">
      <li v-for="(m,i) in row.members" :key="i" :class="{'ug-guest':m.source==='loan'}">
        <UndergroundTraining :member="m" :name="pokeName(m.id)" :slot-no="i+1" :borrowed="sent"
          :separate-dex="m.source==='loan' && canCycle" />
        <div v-if="m.source==='loan' && canCycle" class="guest-actions">
          <button type="button" class="next-guest" data-ug="seed-next-guest" :aria-disabled="busy"
            :aria-label="tf('坑 {bay} 更换借员 {name}，{pick}，共 {n} 个备选','Change guest {name} in Bay {bay}, {pick}, {n} alternatives',{bay:row.slot+1,name:pokeName(m.id),pick,n:alternates}, '枠{bay}で借りる{name}を交代、{pick}、候補は全{n}匹')"
            @click="!busy && $emit('next-guest')">
            <span aria-hidden="true">↻</span> {{ changing ? t('重算中','Updating', '再計算中') : pick }}
          </button>
          <button type="button" class="guest-dex" data-ug="seed-guest-dex"
            :aria-label="tf('查看 {name} 图鉴','View {name} in the Pokédex',{name:pokeName(m.id)}, '{name}の図鑑を見る')"
            @click.stop="openQuickDex(m.id)">{{ t('图鉴','Dex', '図鑑') }} ↗</button>
        </div>
      </li>
    </ol>
    <details>
      <summary>{{ t('收益明细','Yield details', '報酬の内訳') }}</summary>
      <div class="drops">
        <span v-for="item in drops" :key="item.name">
          <UndergroundResourceIcon v-if="item.tier !== undefined" :tier="item.tier" :label="item.name" />
          {{ item.name }} <b>{{ item.amount }}</b>
        </span>
        <span v-for="key in row.plates" :key="key">{{ plateName(key) }}</span>
      </div>
      <small v-if="row.bonus">{{ tf('糖果和真碎片含 {pct}% 加成，领取时取整。','Candy and shards include {pct}% and round on collection.', {pct:row.bonus}, 'アメとかけらは{pct}%のボーナス込みで、回収時に整数に丸められます。') }}</small>
    </details>
  </article>
</template>

<style scoped>
.seed-start {display:inline-block;padding:0 6px;border-radius:5px;color:#873600;background:#fff0cf;font-weight:800}
</style>

<style scoped src="./undergroundBoxTrip.css"></style>
<style scoped>
.seed-trip {container:trip / inline-size;min-width:0;}
header:has(.dispatch-step) {justify-content:flex-start;gap:6px 10px;}
.dispatch-step {display:inline-flex;align-items:center;white-space:nowrap;border-radius:6px;padding:4px 9px;
  font-size:14px;font-weight:750;color:var(--order-ink);background:var(--order-bg);border:1px solid var(--order-line);}
.dispatch-step[data-step="1"] {background:var(--order-hot);border-color:var(--order-hot);color:white;}
.seed-trip:has([data-step="1"]) {border-color:var(--order-line);box-shadow:0 0 0 1px var(--order-line);}
dl {display:grid;grid-template-columns:1.15fr .95fr 1.55fr 1fr;margin:0;}
dl div {padding-inline:9px;border-inline-start:1px solid var(--keyline);}
dl div:first-child {border:0;padding-inline-start:0;}
dt {color:var(--vp-c-text-2);font-size:13px;line-height:1.35;font-weight:550;}
dd {font-size:17px;font-weight:750;color:var(--accent);margin:3px 0 0;line-height:1.25;}
dl div:first-child dd {color:var(--ug-good);}
.seed-trip details {border:0;border-top:1px solid var(--keyline);padding:7px 0 0;margin:0;background:transparent;}
summary {cursor:pointer;padding:4px 0;color:var(--tone);font-size:13px;font-weight:650;}
.drops,.drops span {display:flex;align-items:center;flex-wrap:wrap;gap:5px 12px;}
.drops span {gap:4px;font-size:13px;}
.drops :deep(img) {width:21px;height:21px;}
li.ug-guest {position:relative;}
.guest-actions {display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:2px 5px;margin-top:4px;}
.guest-actions button {font-size:12px;font-weight:650;line-height:1.35;min-height:34px;color:var(--accent);cursor:pointer;}
.next-guest {background:var(--keyline);padding:4px 8px;border-radius:18px;}
.next-guest::after {content:"";position:absolute;inset:0;z-index:1;border-radius:8px;}
.next-guest[aria-disabled="true"] {cursor:wait;opacity:.7;}
.next-guest[aria-disabled="false"]:hover {background:var(--accent);color:var(--vp-c-bg);}
.next-guest:focus-visible::after,.guest-dex:focus-visible {outline:3px solid var(--accent);outline-offset:2px;}
.guest-dex {position:relative;z-index:2;padding:4px;text-decoration:underline;text-underline-offset:3px;}
@container trip (max-width:410px) {
  article ol {grid-template-columns:1fr;}
  article li :deep(.ps-card) {display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;gap:3px;}
  article li :deep(.ps-avatar-box) {grid-column:1;grid-row:2/5;max-width:100%;height:64px;}
  article li :deep(.ps-card-top) {grid-column:1/-1;justify-content:flex-start;}
  article li :deep(.box-moves) {grid-column:2;}
  article li {padding-inline:6px;}
  article li :deep(.ps-sprite) {object-fit:contain;}
  dl div {padding-inline:4px;}dt {font-size:12px;}dd {font-size:14px;}
}
</style>
