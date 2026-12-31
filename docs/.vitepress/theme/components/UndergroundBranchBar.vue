<script setup>
import { ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { caveNames } from '../utils/undergroundThemes.mjs';
import { advanceBranch, previousBranch, editBranch } from '../utils/undergroundBranchView.mjs';
import UndergroundCaveSelect from './UndergroundCaveSelect.vue';

const props=defineProps({view:Object,state:Object,count:Number,actions:Boolean});
const emit=defineEmits(['change']);
const {t,tf}=useLocale();
const {trUgTheme}=useDomainI18n();
const head=ref(null);
watch(()=>[props.view.wave,props.view.done].join('/'),()=>{
  head.value?.focus({preventScroll:true});
  head.value?.scrollIntoView({block:'start'});
},{flush:'post'});
</script>

<template>
  <div v-if="actions">
    <button v-if="view.trips.length && !view.done" class="advance" type="button"
      @click="emit('change',advanceBranch(view,state))">
      {{view.last?t('本波已收齐，完成派遣','Collected · Finish dispatches', '全チーム回収済み · 派遣を完了'):t('本波已收齐，选择刷新洞窟 →','Collected · Enter new caves →', '全チーム回収済み · 新しい洞窟を選ぶ →')}}
    </button>
  </div>
  <div v-else class="branch" ref="head" tabindex="-1">
    <div class="heading">
      <strong aria-live="polite">
        {{ view.done?t('已收齐','Collected', 'すべて回収済み'):tf('第 {n} 波','Wave {n}',{n:(view.wave??state.refreshes.length)+1}, '第{n}陣') }}
        <small v-if="!view.invalid"> · {{tf('已领 {r}/{n} 趟','Collected {r}/{n} trips',{r:view.collected,n:count}, '{r}/{n}回分を回収済み')}}</small>
      </strong>
      <button v-if="(state.refreshes.length || state.done) && !state.visits?.[view.wave] && !state.visits?.[view.wave-1]" type="button" @click="emit('change',previousBranch(state))">
        {{state.done?t('撤销完成','Undo finish', '完了を取り消す'):t('← 返回上一波','← Previous wave', '← 前の陣に戻る')}}
      </button>
    </div>
    <p v-if="view.next?.some(Boolean)" class="idle">
      {{t('本波保留','Keep idle this wave', '今回は見送り')}} ·
      <template v-for="(theme,i) in view.next" :key="i">
        <b v-if="theme">{{tf('坑 {n}','Bay {n}',{n:i+1}, '枠{n}')}} {{trUgTheme(caveNames[theme])}}</b>
      </template>
    </p>
    <template v-if="view.refresh && !view.done && !state.visits?.[view.wave]">
      <p>{{t('按坑位选收队后实际刷出的洞窟，选齐即显示配队。','Choose the new cave in each bay to see the teams.', '回収後に出現した洞窟を枠ごとに選んでください。すべて選ぶと編成が表示されます。')}}
        <template v-if="view.refresh.blank.some(Boolean)">{{t('未派的坑位已保留。','Idle bays stay unchanged.', '派遣しなかった枠はそのまま残ります。')}}</template>
      </p>
      <div class="new-bays" role="group" :aria-label="t('刷新洞窟','Refreshed caves', '更新後の洞窟')">
        <UndergroundCaveSelect v-for="(theme,i) in view.bays" :key="i" :bay="i" :opening="view.bays"
          :label="tf('坑 {n}','Bay {n}',{n:i+1}, '枠{n}')" :model-value="theme" :disabled="!!view.refresh.blank[i]"
          :choices="view.refresh.options" @update:model-value="emit('change',editBranch(view,state,i,$event))" />
      </div>
    </template>
    <p v-if="view.invalid" role="alert">{{t('当前洞窟没有匹配的配队，请核对坑位或返回上一波。','No matching team. Check the bays or return to the previous wave.', '今の洞窟に合う編成がありません。枠を確認するか、前の陣に戻ってください。')}}</p>
    <details v-if="view.waves.length>1 || view.done" class="route">
      <summary>{{t('查看已选路线','Review selected route', '選択したルートを見る')}}</summary>
      <p v-for="row in view.waves" :key="row.wave">
        <b>{{tf('第 {n} 波','Wave {n}',{n:row.wave+1}, '第{n}陣')}}</b>
        <span v-for="trip in row.trips" :key="trip.slot">{{tf('坑 {n}','Bay {n}',{n:trip.slot+1}, '枠{n}')}} · {{trUgTheme(caveNames[trip.theme])}}</span>
      </p>
    </details>
    <div v-if="view.last" class="route-total"><slot /></div>
  </div>
</template>

<style scoped>
.branch{scroll-margin-top:130px;margin:14px 0;font-size:14px;line-height:1.5;min-width:0}
.heading,.route p,.route-total{display:flex;gap:6px 14px;align-items:center;flex-wrap:wrap}
.heading{justify-content:space-between;font-size:17px}
.heading small,.branch p{font-size:13px;color:var(--vp-c-text-2);font-weight:400}
.heading button,.advance{font-size:14px;font-weight:650;color:var(--accent);border:1px solid var(--keyline);border-radius:8px;background:var(--pc-surface);padding:8px 12px;min-height:42px}
.advance{margin:14px 0;color:white;background:var(--ink);min-height:46px}
.branch p{margin:6px 0}
.idle b{display:inline-block;margin-inline-end:9px;color:var(--accent)}
.new-bays{container:dispatch / inline-size;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;max-width:620px;margin:10px 0}
.new-bays:has(>:only-child){grid-template-columns:1fr}
.route summary{font-size:13px;color:var(--accent);font-weight:650;cursor:pointer}
.route-total:not(:empty){margin-top:8px;padding:9px 12px;background:var(--tint);border-radius:8px}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
</style>
