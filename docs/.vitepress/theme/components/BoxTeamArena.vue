<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { challengeLabelsJa } from '../utils/ja-sim.mjs';
import { challengeHeading } from '../utils/eliteBoxView.mjs';
import { pokemonSpriteId, shinySpriteUrl } from '../utils/sprite';
import { data as shinyFiles } from '../utils/shinySprites.data';
import PokedexSprite from './PokedexSprite.vue';
import SimArena from './SimArena.vue';

const props = defineProps(['mode','target','night','box','report','dispatchPlan','teamIndex']);
const locale = useLocale();
const { t, pokeName, typeName } = locale;
const challenge = computed(() => props.mode === 'elite' && props.target ? challengeHeading(props.target,{
  ...locale, t: (zh,en,ja) => t(zh,en,ja ?? challengeLabelsJa[zh])
}) : null);
const shiny = new Set(shinyFiles);
const foe = computed(() => {
  if (props.mode === 'bloc') return props.target?.id;
  if (props.mode === 'elite') return challenge.value?.foe;
});
const title = computed(() => {
  if (foe.value) return pokeName(foe.value);
  if (props.mode === 'elite') return challenge.value?.name ?? t('精英挑战','Elite Challenges','エリートチャレンジ');
  if (props.mode === 'bloc') return t('宝可方块首领','Pokéblock Boss','ポロックボス');
  if (props.mode === 'candy') return props.target
    ? t(typeName(props.target.type) + '属性工厂', typeName(props.target.type) + ' Factory', typeName(props.target.type) + 'タイプの工場')
    : t('糖果工厂','Candy Factory','アメ工場');
  return t('地下通道','Underground','地下通路');
});
const subtitle = computed(() => {
  if (props.mode === 'bloc' && foe.value) return t('宝可方块首领', 'Pokéblock Boss','ポロックボス') + ' · #' + foe.value;
  if (props.mode === 'elite') return challenge.value?.label ?? t('精英挑战','Elite','エリートチャレンジ');
  if (props.mode === 'candy') return t('推荐队伍','Recommended team','おすすめチーム');
  return props.dispatchPlan === 'easy' ? t('省操作优先 · 首队','Fewer visits · Team 1','手間を減らす · 第1チーム') : t('总收益优先 · 首队','Yield first · Team 1','総報酬優先 · 第1チーム');
});
const member = key => props.box.mons[Number(key.split(':')[1])];
const party = computed(() => {
  const { report, mode } = props;
  if (!report) return [];
  if (mode === 'bloc') return report.recommended.team;
  if (mode === 'elite') {
    const plan=report.plans[props.teamIndex];
    return plan.order.map(key=>key===plan.loan?.key?plan.loan:member(key));
  }
  if (mode === 'candy') return report.recommendation.team;
  const first = report[props.dispatchPlan].trips.find(trip => !trip.protected);
  return first ? first.order.map(key => key.startsWith('loan:') ? first.loan : member(key)) : [];
});
</script>

<template>
  <SimArena compact :mode="mode" :night="night" :title="title" :subtitle="subtitle"
    :foes="foe ? [[foe]] : []" :party="party">
    <template #member="{ member: mon }">
      <img v-if="mon.shiny && shiny.has(pokemonSpriteId(mon.id) + '.png')" :src="shinySpriteUrl(mon.id)" alt="" />
      <PokedexSprite v-else :mon-id="mon.id" alt="" />
    </template>
  </SimArena>
</template>
