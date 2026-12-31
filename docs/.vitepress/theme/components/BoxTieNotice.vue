<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { boxMembers } from '../utils/box.mjs';
import TrainingRow from './TrainingRow.vue';
import { editMoves } from '../utils/boxTeam/party.mjs';
import BoxDayCareNotice from './BoxDayCareNotice.vue';

const props = defineProps({ impact: Object, box: Object });
const { t } = useLocale();
// A change in who moves first can switch the leading team. Keep that
// alternative separate from the instructions for the recommended lineup.
const alternative = computed(() => props.impact.state === 'reversal' ? props.impact.alternative : null);
const members = computed(() => boxMembers(props.box));
const team = computed(() => alternative.value?.order.map(key => {
  if(key.startsWith('loan:'))return {key,member:alternative.value.loan,ban:[]};
  const member = members.value[Number(key.split(':')[1])];
  const edit = alternative.value.changes.find(change => change.key === key);
  return { key, member, ban: edit ? editMoves(member, edit).ban : member.ban, restore: edit?.restore };
}));
</script>

<template>
  <div v-if="impact.state !== 'stable'" class="tie-notice" :data-ties="impact.state">
    <details v-if="alternative">
      <summary>{{ t('同速时，出手顺序可能改变推荐。查看备选编队', 'Speed ties may change the preferred team. View the alternative','同速時は行動順でおすすめが変わることがあります。別の編成を見る') }}</summary>
      <BoxDayCareNotice :box="box" :order="alternative.order" />
      <ol>
        <li v-for="{ key, member, ban, restore } in team" :key="key">
          <TrainingRow :member="member" :guest="key.startsWith('loan:')" :ban="ban" :restore="restore" />
        </li>
      </ol>
    </details>
    <span v-else>{{ t('有多只宝可梦同速，出手顺序可能影响结果。', 'Several Pokémon tie on Speed. The turn order may affect the result.','同速のポケモンが複数います。行動順で結果が変わることがあります。') }}</span>
  </div>
</template>

<style scoped>
.tie-notice { margin-block:6px; font-size:13px; line-height:1.55; overflow-wrap:anywhere }
summary {color:var(--tone);cursor:pointer}
ol {margin-bottom:0}
li + li {margin-top:7px}
</style>
