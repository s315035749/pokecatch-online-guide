<script setup>
import { useLocale } from '../utils/i18n';
import { tasteText } from '../utils/teamSimulation.mjs';
import { trainingStat } from '../utils/eliteTraining.mjs';
import { moveName } from './BoxMoveSettings.vue';
import { shinySpriteUrl, pokemonSpriteUrl } from '../utils/sprite';
import { openQuickDex } from '../utils/quickDex';
import rules from '../../data/win-rules.json';

const props=defineProps({ team:Array, shield:Boolean, lead:Number, leads:Array, compact:Boolean, changes:Array });
const { t, pokeName, typeName } = useLocale();
const stat=key=>trainingStat(key,t);
const mark=(i,key)=>props.changes?.[i].includes(key)?'el-changed':undefined;
</script>

<template>
  <ol class="el-list" :class="{'el-compact':compact}">
    <li v-for="(m,i) in team" :key="i" class="el-member" :class="{loan:m.eliteGuest}">
      <div :class="compact?'el-flags':'el-default-flags'">
        <span class="el-position" :class="mark(i,'position')">{{ i+1 }}</span>
        <b v-if="leads?.includes(i)" class="el-lead">{{ t('先发','Lead') }} {{ leads.flatMap((n,j)=>n===i?[j+1]:[]).join('·') }}</b>
        <b v-else-if="!leads && lead===i" class="el-lead">{{ t('先发','Lead') }}</b>
        <b v-if="m.eliteGuest" class="el-donor" :class="mark(i,'role')">{{ t('借入','Loan') }}</b>
      </div>
      <button type="button" class="el-profile" @click="openQuickDex(m.id)">
        <img :src="m.shiny ? shinySpriteUrl(m.id) : pokemonSpriteUrl(m.id)" alt="" />
        <strong>{{ pokeName(m.id) }}<span v-if="m.shiny" class="el-star" :aria-label="t('异色','Shiny')"> ✦</span></strong>
      </button>
      <div v-if="compact" class="el-level"><span :class="mark(i,'level')">Lv.{{ m.level }}</span> · <b :class="mark(i,'rank')">R{{ m.rank }}</b></div>
      <div v-else class="el-level">Lv.{{ m.level }} · {{ t('进阶','Rank') }} {{ m.rank }}</div>
      <div v-if="!m.shiny" class="el-regular" :class="mark(i,'dex')">{{ t('普通色','Regular') }}</div>
      <div v-else-if="shield" class="el-shield">{{ t('异色固定','Fixed shiny bonus') }} <span>+{{ rules.shinyFoe * 100 }}%</span></div>
      <div v-else class="el-dex">{{ t('异色图鉴','Shiny Dex') }} <span :class="mark(i,'dex')">+{{ m.shinyBonus }}%</span></div>
      <div v-if="!shield && (m.taste || (m.up && (!compact || m.h || Object.keys(m.up).length)))" class="el-flavor" :class="mark(i,'taste')">
        <small>{{ t('口味','Taste') }}</small>
        <span v-for="part in tasteText(m,stat).split(' / ')" :key="part">{{ part }}</span>
      </div>
      <div v-else-if="!shield" :class="mark(i,'taste')">{{ compact?t('口味未开','Taste off'):t('无口味','No flavor') }}</div>
      <b v-if="!shield && m.ban?.length" class="el-ban" :class="mark(i,'ban')">{{ t('禁用','Disable') }} {{ m.ban.map(k=>moveName(k,t,typeName)).join(' / ') }}</b>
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
.el-position,.el-donor { position:absolute;top:5px;font-size:11px;line-height:19px;font-weight:700; }
.el-position { left:5px;min-width:19px;border-radius:4px;background:var(--vp-c-brand-1);color:var(--vp-c-bg); }
.el-member.loan {border-color:var(--vp-c-brand-1);}
.el-donor { right:5px;color:var(--vp-c-brand-1); }
.el-profile {width:100%;min-width:0;cursor:pointer;color:var(--vp-c-text-1);font-size:13px;line-height:1.4;}
.el-profile:hover {color:var(--vp-c-brand-1);}
.el-profile img {display:block;margin:7px auto 0;width:64px;height:64px;image-rendering:pixelated;object-fit:contain;}
.el-profile strong {display:block;min-height:2.8em;overflow-wrap:anywhere;}
.el-star {color:#f3b82a;text-shadow:0 0 1px #684603;}
.el-flavor {display:flex;flex-wrap:wrap;justify-content:center;align-items:baseline;column-gap:4px}
.el-flavor small {font-size:inherit}
.el-flavor span {white-space:nowrap;}
.el-lead{display:inline-block;background:var(--vp-c-tip-soft);color:var(--vp-c-tip-1);border-radius:5px;padding:0 6px;line-height:1.6}
.el-ban {display:inline-block;overflow-wrap:anywhere;padding:2px 5px;border-radius:4px;background:var(--vp-c-danger-soft);color:var(--vp-c-danger-1);}
.el-default-flags {display:contents}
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
.el-flags {display:flex;flex-wrap:wrap;width:100%;gap:2px;align-items:center;min-height:18px}
.el-flags .el-position,.el-flags .el-donor,.el-flags .el-lead {
  position:static;font-size:11px;line-height:18px; padding:0 4px;border-radius:5px;
}
.el-flags .el-position {min-width:18px; background:var(--vp-c-bg);color:var(--muted)}
.el-flags .el-lead {color:var(--vp-c-bg);background:var(--red)}
.el-flags .el-donor {margin-left:auto;color:var(--vp-c-bg);background:var(--blue)}
.el-compact .el-profile {
  flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;
  padding:0 0 6px; font-weight:650;
}
.el-compact .el-profile img {
  margin:-1px auto 1px; width:62px;height:62px;
  background:radial-gradient(circle, color-mix(in srgb,var(--vp-c-bg) 78%,transparent) 60%, transparent 62%);
}
.el-compact .el-profile strong {min-height:0;text-wrap:balance;max-width:100%}
.el-compact .el-star {white-space:nowrap}
.el-compact .el-level {width:100%;padding-top:5px;border-top:1px solid var(--line);color:var(--ink)}
.el-compact .el-level b {white-space:nowrap}
.el-dex span,.el-shield span {white-space:nowrap;font-weight:600}
.el-compact .el-flavor {margin-top:3px;gap:0 4px}
.el-compact .el-flavor span:first-of-type {color:var(--blue);font-weight:600}
.el-compact .el-ban {margin-top:4px}
.el-compact .el-changed {
  font-weight:700;outline:1.5px solid var(--blue);outline-offset:1px;border-radius:4px;
  background:color-mix(in srgb,var(--blue) 10%,var(--vp-c-bg));color:var(--ink);
}
.el-compact .el-level .el-changed,.el-compact .el-dex .el-changed{padding:0 2px}
.el-compact .el-flavor.el-changed{margin-top:5px}
@container(max-width:520px){
  .el-compact {gap:5px}
  .el-compact .el-member {padding:4px 3px 7px;font-size:11px}
  .el-compact .el-profile {font-size:12px}
  .el-compact .el-profile img {width:54px;height:54px}
  .el-flags .el-donor,.el-flags .el-lead {font-size:10px;padding:0 3px}
}
@container (max-width:760px) {.el-list{grid-template-columns:repeat(3,minmax(0,1fr));}}
@container (max-width:324px) {.el-list{grid-template-columns:repeat(2,minmax(0,1fr));}}
</style>
