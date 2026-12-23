<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import data from '../../data/underground-full.json';
import { freshDay, conditions, starts, afterVisit, dispatchPreview, restoreDispatch } from '../utils/undergroundBoxPage.mjs';
import { sideForSimulation, useBoxClock } from '../utils/boxTeam/simulation.mjs';
import { inventory } from '../utils/boxTeam/request.mjs';

const props = defineProps(['box', 'revision', 'saved']);
const emit = defineEmits(['change','remember']);
const { t, tf } = useLocale();
const { trUgTheme } = useDomainI18n();
const saved = props.saved?.revision === props.revision ? restoreDispatch(props.saved) : null;
const { night } = useBoxClock();
const side = computed(() => sideForSimulation(props.box, 'sinnoh'));
function newPlan() {
  return { ...freshDay(props.box), simulation: true, returned: true,
    link: side.value === undefined ? '' : side.value === 'sinnoh' ? 'sinnoh' : 'other' };
}
const form = reactive(saved?.form ?? newPlan());
const state = computed(() => conditions({ ...form, night: night.value }, props.box));
const stock = computed(() => inventory(props.revision, props.box));
const preview = computed(() => dispatchPreview(stock.value, state.value));
const exclusions = computed(() => ({
  REGION:t('地区不符','Wrong region'),
  UNDERGROUND_BUSY:t('地下在途','On expedition'),
  FACTORY_BUSY:t('工厂占用','In factory')
}));
const pending = ref(saved?.pending ?? null);
const collected = ref(saved?.collected ?? []);
const elapsed = ref(saved?.elapsed ?? null);
watch([form,pending,collected,elapsed],()=>emit('remember',{revision:props.revision,form,pending:pending.value,
  collected:collected.value,elapsed:elapsed.value}),{deep:true});
const root = ref(null);
const away = computed(() => props.box.mons.filter(m => m.source === 'under').length);
const active = computed(() => pending.value?.trips.filter(row => row.claim > pending.value.now) ?? []);
const frozen = computed(() => !!(pending.value || form.resume));
const needsNew = i => pending.value && collected.value.includes(i);
const canApply = computed(() => pending.value && collected.value.length && state.value.target &&
  (form.slots<3 || collected.value.length===active.value.length) &&
  elapsed.value > pending.value.now && elapsed.value < 1440);
watch([state, pending, preview], () => {
  const {target, context, night} = state.value;
  emit('change', {target:pending.value || preview.value.issue ? null : target, context, night, revision:props.revision});
}, {immediate:true});

function record(prefix) {
  pending.value = prefix;
  collected.value = [];
  elapsed.value = null;
  nextTick(() => {
    root.value.querySelector('[data-collected]').focus({preventScroll:true});
    root.value.scrollIntoView({block:'start'});
  });
}
function toggle(i) {
  const was = collected.value.includes(i);
  collected.value = was ? collected.value.filter(x => x !== i) : [...collected.value, i];
  form.themes[i] = was ? active.value.find(row => row.slot === i).theme : '';
  const times = active.value.filter(row => collected.value.includes(row.slot)).map(row => row.end);
  elapsed.value = times.length ? Math.max(Math.floor(pending.value.now) + 1, Math.ceil(Math.max(...times))) : null;
}
function applyVisit() {
  if (!canApply.value) return;
  form.resume = afterVisit(pending.value, collected.value, elapsed.value);
  pending.value = null;
  nextTick(() => root.value.querySelector('[data-ug="resume"]').focus());
}
function restart() {
  pending.value = null;
  Object.assign(form, newPlan());
}
defineExpose({record});
</script>

<template>
  <div ref="root" class="ug-settings">
    <div v-if="!frozen" class="ug-start">
      <strong>{{ form.slots>=3?t('选好首屏洞窟，一次排完全天','Choose opening caves to plan the day'):t('按坑位选择当前洞窟','Select the cave in each bay') }}</strong>
      <span v-if="box.underground" data-ug="progress">{{ tf('已导入 {n} 坑 · 最高起层 F{f}',form.slots===1?'Imported 1 bay · Highest start F{f}':'Imported {n} bays · Highest start F{f}',{n:form.slots,f:state.levels.at(-1)}) }}</span>
    </div>
    <div v-if="!frozen && (!box.underground || side === undefined)" class="ug-row">
      <label v-if="!box.underground">{{ t('已开坑位', 'Open bays') }}
        <select v-model.number="form.slots" data-ug="slots">
          <option :value="0" disabled>{{ t('请选择', 'Select') }}</option>
          <option v-for="n in 4" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
      <label v-if="!box.underground">{{ t('已开最高起层', 'Highest unlocked start') }}
        <select v-model.number="form.highest" data-ug="highest">
          <option :value="0" disabled>{{ t('请选择', 'Select') }}</option>
          <option v-for="n in starts" :key="n" :value="n">F{{ n }}</option>
        </select>
      </label>
      <label v-if="side === undefined">
        {{ t('旧 Box 分为两地，神奥属于哪一侧？','This older Box has two sides. Which includes Sinnoh?') }}
        <select v-model="form.link" data-ug="link">
          <option value="" disabled>{{ t('选择地区归属','Choose side') }}</option>
          <option value="other">{{ t('原有地区','Home side') }}</option>
          <option value="sinnoh">{{ t('正在连接的新地区','Newly linked side') }}</option>
        </select>
      </label>
    </div>
    <div v-if="frozen" class="ug-record">
      <strong>{{ tf('已派 {n} 趟，个体不再复用', 'Trips sent {n} · Members reserved', {n:(pending || form.resume).trips.length}) }}</strong>
      <button type="button" @click="restart">{{ t('清空本页排程', 'Reset this plan') }}</button>
    </div>
    <div v-if="pending" class="ug-return">
      <strong>{{ form.slots>=3 ? t('整波收齐后，勾选全部坑位并填写新洞窟', 'Collect the whole wave, then check all returned bays and select the new caves') : t('收队后勾选已收回的坑位', 'After collection, check the bays you collected') }}</strong>
      <div class="ug-confirm">
        <label v-for="row in active" :key="row.slot">
          <input type="checkbox" :data-collected="row.slot" :checked="needsNew(row.slot)" @change="toggle(row.slot)">
          {{ tf('坑 {i} · 预计第 {m} 分钟结束', 'Bay {i} · due at +{m} min', {i:row.slot+1,m:Math.ceil(row.end)}) }}
        </label>
      </div>
      <label>{{ t('实际收队距首次派出（分钟，可修正预填值）', 'Minutes since first dispatch at collection (edit the estimate)') }}
        <input v-model.number="elapsed" data-ug="elapsed" type="number" :min="Math.floor(pending.now)+1" max="1439">
      </label>
    </div>
    <div class="ug-row caves">
      <label v-for="i in form.slots" :key="i">{{ tf('坑 {i}', 'Bay {i}', {i}) }}
        {{ needsNew(i-1) ? t('· 新主题', '· new cave') : '' }}
        <select v-model="form.themes[i-1]" :data-cave="i-1" :disabled="frozen && !needsNew(i-1)">
          <option value="" disabled>{{ t('选当前洞窟', 'Current cave') }}</option>
          <option v-for="th in data.themes" :key="th.key" :value="th.key">{{ trUgTheme(th.shortZh) }}</option>
        </select>
      </label>
    </div>
    <p v-if="state.duplicate" role="alert">{{ t('当前洞窟不能重复，请核对坑位。', 'Current caves must be distinct. Check the bays.') }}</p>
    <p v-if="state.mismatch" role="alert">{{ t('坑数与扩格记录不一致，请重新导入。', 'Bay count and expansions conflict. Please reimport.') }}</p>
    <div v-if="!frozen" class="ug-check" role="status" data-ug="eligibility"
      :data-available="preview.available" :data-issue="preview.issue">
      <p v-if="preview.issue==='link'">{{ t('导出时已打通神奥联盟，选原有地区。还在挑战神奥，选新地区。','Choose Home after clearing the Sinnoh League, or the newly linked side if still playing through Sinnoh at export.') }}</p>
      <p v-else-if="preview.issue==='factory'">{{ t('工厂占用记录不全，请在工厂结束后重新导出并导入。','Factory assignments are missing. Export and import again after the run ends.') }}</p>
      <p v-else-if="preview.issue==='invalid'">{{ t('请核对坑位、起层和当前洞窟。','Check your bays, starting floors and visible caves.') }}</p>
      <template v-else>
        <div class="ug-count">
          <strong>{{ tf('可用 {n} / {total} 只','{n} of {total} available',{n:preview.available,total:preview.total}) }}</strong>
          <span v-if="form.slots" class="ug-cap">{{ tf('按全天 {n} 趟规划，不扣今日已派次数','Plans all {n} daily trips, ignoring trips already sent today',{n:state.maxTrips}) }}</span>
          <span v-for="(n,reason) in preview.excluded" :key="reason" :data-exclusion="reason">{{ exclusions[reason] }} {{ n }}</span>
        </div>
        <p v-if="away || (!state.imported && box.factoryIndices === undefined)" class="ug-assumption">
          <template v-if="away">{{ tf('按开局前 {n} 只地下队员已归队模拟。','Assumes {n} expedition members return before the day starts.',{n:away}) }}</template>
          <template v-if="away && !box.ownedOnly">{{ t('若导出时队里有借来的成员，请用新版书签重新导出并导入。','If a team included a borrowed member at export, use the updated bookmark and import a fresh Box.') }}</template>
          <template v-if="!state.imported && box.factoryIndices === undefined">{{ t('旧书签未记录工厂占用，按工厂已结束模拟。','Older bookmarks omit Factory assignments. This assumes the run has ended.') }}</template>
        </p>
        <p v-if="preview.issue==='members'">{{ tf('每趟需要 3 只，还差 {n} 只才能出发。','Each trip needs 3 members. You need {n} more to dispatch.',{n:3-preview.available}) }}</p>
        <p v-if="preview.issue==='groups'">{{ tf('同队需要 3 个不同组，目前只有 {n} 组。同形态同色的重复个体算一组，Mega 和原始形态合计限 1 只。请补充可同队的成员后重新导入。','Your members cover {n} of the 3 groups needed. Copies of the same form and color count as one group. Mega and Primal forms share one slot. Add compatible members and reimport.',{n:preview.groups}) }}</p>
        <template v-if="preview.issue==='members' || preview.issue==='groups'">
          <p v-if="preview.excluded.REGION && state.link==='sinnoh'">{{ t('神奥尚未合流时，只能派神奥一侧的成员。请核对连接状态。若仍未合流，请在神奥补齐队员，或合流后重新导出并导入。','Until Sinnoh merges, only members on the Sinnoh side can go. Check the link status. If it is still separate, add members there or export and reimport after merging.') }}</p>
          <p v-else-if="preview.excluded.REGION">{{ t('其他尚未合流地区的成员无法派往神奥。请核对连接状态，合流后重新导出并导入。','Members in another unmerged region cannot go to Sinnoh. Check the link and export and reimport after merging.') }}</p>
          <p v-if="preview.excluded.FACTORY_BUSY">{{ t('工厂结束后重新导入，可使用这些成员。','Reimport when the Factory run ends to include its members.') }}</p>
          <p v-if="preview.issue==='members' && preview.available===preview.total">{{ t('补齐可同队的成员后，请重新导出并导入 Box。','Add eligible members, then export and reimport your Box.') }}</p>
        </template>
        <p v-if="preview.possible && preview.shortfall" data-ug="short">{{ tf('按人数最多可派 {n} 趟，派满还差 {gap} 只。可尝试生成部分计划。','By headcount, up to {n} of {max} trips are possible. You need {gap} more for a full day. Try generating a partial plan.',{n:preview.tripUpperBound,max:state.maxTrips,gap:preview.shortfall}) }}</p>
      </template>
    </div>
    <button v-if="pending" class="apply" type="button" data-ug="apply" :disabled="!canApply" @click="applyVisit">
      {{ t('确认归队和新主题，再点生成', 'Confirm returns and caves, then generate again') }}
    </button>
    <p v-else-if="form.resume" tabindex="-1" data-ug="resume">{{ form.resume.now===0
      ?t('已保留上次派出的队伍。生成剩余排程后，等已派队伍全部收回再继续。','Your dispatched teams are reserved. Generate the remaining waves and collect all active teams before continuing.')
      :t('当前条件已更新，点击生成续排。已派趟次的收益仍为预估。', 'Conditions updated. Generate to replan. Previous trips still use estimated yields.') }}</p>
  </div>
</template>

<style scoped>
.ug-settings { scroll-margin-top: 120px; font-size: 14px; line-height: 1.55; }
.ug-record, .ug-row, .ug-confirm, .ug-start { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; margin: 9px 0; }
.ug-record, .ug-start { justify-content: space-between; }
.ug-start { margin-top:0; gap:3px 12px; }
.ug-start span { font-size:13px; color:var(--vp-c-text-2); }
.ug-settings :is(select,button,input):focus-visible { outline:3px solid var(--tone); outline-offset:2px; }
.ug-settings p { color: var(--vp-c-text-2); margin: 6px 0; }
.ug-cap, button { color: var(--vp-c-brand-1); font-weight: 600; }
.ug-confirm label { display: flex; align-items: center; gap: 7px; cursor: pointer; min-height: 32px; }
input[type=checkbox] { appearance: auto; width: 16px; height: 16px; flex: none; accent-color: var(--vp-c-brand-1); }
.ug-row { align-items: end; }
.ug-row label, .ug-return > label { display: grid; gap: 4px; min-width: 0; }
.caves label { flex: 1 1 158px; }
.caves:empty { display:none; }
@container (min-width:310px) and (max-width:460px) {
  .ug-row.caves { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
  .caves select { padding-inline:5px; }
}
.caves select { min-width: 0; width: 100%; }
.ug-check { padding: 10px 12px; background: var(--vp-c-bg-soft); border-radius: 8px; margin-top: 12px; }
.ug-check p { margin: 0; }
.ug-check p + p, .ug-count + p { margin-top: 5px; }
.ug-count { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; }
.ug-count span { font-size: 13px; color: var(--vp-c-text-2); }
.ug-check:is([data-issue=members],[data-issue=groups]) strong { color: var(--vp-c-warning-1); }
select, input[type=number] { appearance: auto; border: 1px solid var(--vp-c-border); border-radius: 8px; padding: 6px 10px; min-height: 38px; background: var(--vp-c-bg); color: var(--vp-c-text-1); max-width: 100%; }
.ug-return { background: var(--vp-c-bg-soft); padding: 12px; border-radius: 10px; }
.apply { padding: 9px 14px; background: var(--vp-c-brand-soft); border-radius: 8px; }
.apply:disabled { opacity: .55; cursor: not-allowed; }
.ug-settings [role=alert] { color: var(--vp-c-danger-1); }
</style>
