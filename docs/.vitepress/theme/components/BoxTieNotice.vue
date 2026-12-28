<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { editMoves } from '../utils/boxTeam/party.mjs';
import BoxDayCareNotice from './BoxDayCareNotice.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';

const props = defineProps({ impact: Object, box: Object });
const { t, pokeName } = useLocale();
// A change in who moves first can switch the leading team. Keep that
// alternative separate from the instructions for the recommended lineup.
const alternative = computed(() => props.impact.state === 'reversal' ? props.impact.alternative : null);
const team = computed(() => alternative.value?.order.map(key => {
  if(key.startsWith('loan:'))return {key,member:alternative.value.loan,ban:[]};
  const member = props.box.mons[Number(key.split(':')[1])];
  const edit = alternative.value.changes.find(change => change.key === key);
  return { key, member, ban: edit ? editMoves(member, edit).ban : member.ban, restore: edit?.restore };
}));
</script>

<template>
  <div v-if="impact.state !== 'stable'" class="tie-notice" :data-ties="impact.state">
    <details v-if="alternative">
      <summary>{{ t('同速时，出手顺序可能改变推荐。查看备选编队', 'Speed ties may change the preferred team. View the alternative') }}</summary>
      <BoxDayCareNotice :box="box" :order="alternative.order" />
      <ol>
        <li v-for="{ key, member, ban, restore } in team" :key="key">
          <b v-if="member.eliteGuest">{{ t('好友借员','Guest') }} · </b>
          {{ pokeName(member.id) }}{{ member.shiny ? ' ★' : '' }} · Lv.{{ member.level }} · R{{ member.rank }}
          <BoxMoveSettings :ban="ban" :restore="restore" />
        </li>
      </ol>
    </details>
    <span v-else>{{ t('有多只宝可梦同速，出手顺序可能影响结果。', 'Several Pokémon tie on Speed. The turn order may affect the result.') }}</span>
  </div>
</template>

<style scoped>
.tie-notice { margin-block:6px; font-size:13px; line-height:1.55; overflow-wrap:anywhere }
summary {color:var(--tone);cursor:pointer}
ol {margin-bottom:0}
</style>
