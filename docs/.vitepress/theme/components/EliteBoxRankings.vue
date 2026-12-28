<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { pokemonSpriteId, shinySpriteUrl } from '../utils/sprite';
import { data as shinyFiles } from '../utils/shinySprites.data';
import PokedexSprite from './PokedexSprite.vue';
import { battleRate } from './EliteBattleReport.vue';

const props=defineProps({plans:Array,box:Object,modelValue:Number});
const emit=defineEmits(['update:modelValue']);
const {t,pokeName}=useLocale();
const shiny=new Set(shinyFiles);
const teams=computed(()=>props.plans.map((p,i)=>{
  const members=p.order.map(key=>{
    const guest=key===p.loan?.key;
    const m=guest?p.loan:props.box.mons[Number(key.split(':')[1])];
    const label=(guest?t('借入 ','Guest '):'')+pokeName(m.id)+(m.shiny?' ★':'');
    const sprite=m.shiny&&shiny.has(pokemonSpriteId(m.id)+'.png')?shinySpriteUrl(m.id):null;
    return {id:m.id,guest,label,sprite};
  });
  return {rank:String(i+1).padStart(2,'0'),members,rate:battleRate(p.selected)};
}));
</script>

<template>
  <section class="eb-rankings" v-if="teams.length>1">
    <div class="eb-title"><strong>{{ t('推荐队伍','Teams') }} · {{ teams.length }}</strong>
      <span>{{ t('击败率 ↓','Win rate ↓') }}</span>
    </div>
    <div class="eb-list" role="group" :aria-label="t('选择队伍查看战报','Choose a team for its battle report')">
      <button v-for="(team,i) in teams" :key="i" type="button" :data-team-rank="i+1"
        :aria-pressed="modelValue===i" @click="emit('update:modelValue',i)">
        <span class="num">{{ team.rank }}</span>
        <span class="members">
          <span v-for="(m,j) in team.members" :key="j" :class="{guest:m.guest}" :title="m.label">
            <img v-if="m.sprite" :src="m.sprite" :alt="m.label">
            <PokedexSprite v-else :mon-id="m.id" :alt="m.label" />
            <b v-if="m.guest" aria-hidden="true">{{ t('借','G') }}</b>
          </span>
        </span>
        <strong>{{ team.rate }}</strong>
      </button>
    </div>
  </section>
</template>

<style scoped>
.eb-rankings {container-type:inline-size;min-width:0;margin-bottom:18px;font-variant-numeric:tabular-nums}
.eb-title {display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;color:var(--vp-c-text-2);font-size:13px}
.eb-title strong {color:var(--vp-c-text-1);font-size:16px}
.eb-list {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px}
button {color:var(--vp-c-text-1);display:grid;grid-template-columns:26px minmax(0,1fr) 70px;gap:6px;align-items:center;padding:6px 10px;border:1px solid var(--pc-border);border-radius:9px;min-height:48px;cursor:pointer}
button:hover,button[aria-pressed=true] {background:var(--tint);border-color:var(--accent)}
button[aria-pressed=true] {box-shadow:inset 0 0 0 1px var(--accent)}
button:focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.num {padding:2px 0;background:var(--vp-c-bg-soft);color:var(--vp-c-text-2);border-radius:5px;font-size:12px;font-weight:700}
button[aria-pressed=true] .num {background:var(--accent);color:white}
button strong {text-align:right;font-size:16px;color:var(--accent)}
.members {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));align-items:center;justify-items:center;gap:2px}
.members>span {position:relative;display:grid;place-items:center;width:100%;max-width:38px;aspect-ratio:1}
.members :deep(img),.members :deep(svg) {width:100%;height:100%;max-height:38px;object-fit:contain;image-rendering:pixelated}
.guest {background:color-mix(in srgb,#1281bc 12%,transparent);border-radius:6px}
.guest b {position:absolute;bottom:-3px;right:-2px;padding:1px 2px;font:700 10px/1.1 system-ui;background:#096a96;color:white;border-radius:4px}
@container (max-width:660px){.eb-list{grid-template-columns:minmax(0,1fr)}}
@container (max-width:340px){button{grid-template-columns:21px minmax(0,1fr) 55px;padding:4px;gap:3px;min-height:43px}button strong{font-size:13px}}
</style>
