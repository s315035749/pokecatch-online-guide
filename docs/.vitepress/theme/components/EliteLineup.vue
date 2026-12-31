<script setup>
import { useLocale } from '../utils/i18n';
import TrainingDetails from './TrainingDetails.vue';
import TrainingGuest from './TrainingGuest.vue';
import TrainingRank from './TrainingRank.vue';
import TrainingShiny from './TrainingShiny.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import { shinySpriteUrl, pokemonSpriteUrl } from '../utils/sprite';
import { openQuickDex } from '../utils/quickDex';
import rules from '../../data/win-rules.json';

const props=defineProps({ team:Array, shield:Boolean, lead:Number, leads:Array, compact:Boolean, changes:Array });
const { t, pokeName } = useLocale();
const mark=(i,key)=>props.changes?.[i]?.includes(key)?'el-changed':undefined;
</script>

<template>
  <ol class="el-list" :class="{'el-compact':compact}">
    <li v-for="(m,i) in team" :key="i" class="el-member" :class="{loan:m.eliteGuest}">
      <div class="el-flags">
        <span class="el-position" :class="mark(i,'position')">{{ i+1 }}</span>
        <b v-if="leads?.includes(i)" class="el-lead">{{ t('先发','Lead', '先発') }} {{ leads.flatMap((n,j)=>n===i?[j+1]:[]).join('·') }}</b>
        <b v-else-if="!leads && lead===i" class="el-lead">{{ t('先发','Lead', '先発') }}</b>
        <TrainingGuest v-if="m.eliteGuest" :label="t('借入','Loan', '借用')" :class="mark(i,'role')" />
        <b v-else-if="mark(i,'role')" class="el-changed">{{ t('自有','Owned', '自前') }}</b>
        <TrainingRank :rank="m.rank" :class="mark(i,'rank')" />
      </div>
      <button type="button" class="el-profile" @click="openQuickDex(m.id)">
        <img :src="m.shiny ? shinySpriteUrl(m.id) : pokemonSpriteUrl(m.id)" alt="" />
        <strong>{{ pokeName(m.id) }}
          <TrainingShiny v-if="m.shiny" :bonus="m.shinyBonus" :fixed-bonus="shield ? rules.shinyFoe * 100 : undefined" :class="mark(i,'dex')" />
        </strong>
      </button>
      <span v-if="m.shiny === false" :class="mark(i,'dex')">{{ t('普通色','Regular', '通常色') }}</span>
      <TrainingDetails :member="m" :changes="changes?.[i]" :hide-taste="shield"
        :off-label="compact ? t('口味未开','Taste off', '味の好み未解放') : t('无口味','No flavor', '味の好みなし')" />
      <BoxMoveSettings v-if="!shield && !m.eliteGuest && m.ban?.length" :ban="m.ban" :class="mark(i,'ban')" />
      <b v-else-if="!shield && mark(i,'ban')" class="el-changed">{{ t('无禁招','No moves disabled', '禁止技なし') }}</b>
    </li>
  </ol>
</template>

<style scoped>
.el-list {
  display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;
  list-style:none;margin:0;padding:0;font-size:12px;line-height:1.6;
}
.el-list .el-member {
  position:relative;text-align:center;margin:0;padding:8px 3px;border:1px solid transparent;
  color:var(--vp-c-text-2);background:var(--vp-c-bg-soft);border-radius:8px;min-width:0;
}
.el-flags {display:flex;flex-wrap:wrap;width:100%;gap:3px;align-items:center;min-height:19px}
.el-position {min-width:19px;border-radius:4px;background:var(--vp-c-brand-1);color:var(--vp-c-bg);font-size:11px;line-height:19px;font-weight:700}
.el-member.loan {border-color:var(--vp-c-brand-1);}
.el-profile {width:100%;min-width:0;cursor:pointer;color:var(--vp-c-text-1);font-size:13px;line-height:1.4;}
.el-profile:hover {color:var(--vp-c-brand-1);}
.el-profile:focus-visible {outline:2px solid var(--vp-c-brand-1);outline-offset:1px;border-radius:4px}
.el-profile img {display:block;margin:7px auto 0;width:64px;height:64px;image-rendering:pixelated;object-fit:contain;}
.el-profile strong {display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:1px 4px;min-height:2.8em;overflow-wrap:anywhere;}
.el-lead{display:inline-block;background:var(--vp-c-tip-soft);color:var(--vp-c-tip-1);border-radius:5px;padding:0 6px;line-height:1.6}
.el-compact {gap:8px}
.el-compact .el-member {
  display:flex; flex-direction:column; align-items:center;
  padding:6px 5px 9px; border-radius:10px; line-height:1.5;
  background:color-mix(in srgb,var(--blue) 5%,var(--vp-c-bg)); overflow-wrap:anywhere;
}
.el-compact .el-member.loan {
  border-color:color-mix(in srgb,var(--blue) 47%,var(--vp-c-bg));
  background:color-mix(in srgb,var(--blue) 8%,var(--vp-c-bg));
}
.el-compact .el-position {background:var(--vp-c-bg);color:var(--muted)}
.el-compact .el-lead {color:var(--vp-c-bg);background:var(--red);font-size:11px;padding:0 4px}
.el-compact .el-profile {
  flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;
  padding:0 0 6px; font-weight:650;
}
.el-compact .el-profile img {
  margin:-1px auto 1px; width:62px;height:62px;
  background:radial-gradient(circle, color-mix(in srgb,var(--vp-c-bg) 78%,transparent) 60%, transparent 62%);
}
.el-compact .el-profile strong {min-height:0;text-wrap:balance;max-width:100%}
.el-compact .training-details {padding-top:5px;border-top:1px solid var(--line);color:var(--ink)}
.el-compact .el-changed, .el-compact :deep(.training-changed) {
  font-weight:700;outline:1.5px solid var(--blue);outline-offset:1px;border-radius:4px;
  background:color-mix(in srgb,var(--blue) 10%,var(--vp-c-bg));color:var(--ink);
}
@container(max-width:760px){
  .el-flags .el-lead {order:1;flex-basis:100%}
}
@container(max-width:520px){
  .el-compact {gap:5px}
  .el-compact .el-member {padding:4px 3px 7px;font-size:11px}
  .el-compact .el-profile {font-size:12px}
  .el-compact .el-profile img {width:54px;height:54px}
  .el-flags .el-lead {font-size:10px;padding:0 3px}
}
@container (max-width:760px) {.el-list{grid-template-columns:repeat(3,minmax(0,1fr));}}
@container (max-width:360px) {.el-list{grid-template-columns:repeat(2,minmax(0,1fr));}}
</style>
