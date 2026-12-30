<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';
import { useBox } from '../utils/useBox';
import { pokemonSpriteUrl, shinySpriteUrl } from '../utils/sprite';
import { settings, towerWeek } from '../utils/towerPrioritySession.mjs';
import { poolLimit } from '../utils/towerPriorityPool.mjs';
import { towerJob } from '../utils/towerPriorityJob';
import TrainingDetails from './TrainingDetails.vue';
import TrainingLevel from './TrainingLevel.vue';
import TrainingRank from './TrainingRank.vue';
import TrainingShiny from './TrainingShiny.vue';

const { t, pokeName, localePath } = useLocale();
const { box, members, error, revision } = useBox();
const boxPath = computed(() => withBase(localePath('/tools/box')));
const week = ref('');
const { status, progress, stop, workerLimit, stepCount } = towerJob;
const sequential = computed(() => stepCount.value > 0);
const modes = computed(() => [
  [0, t('单只对比 · 最多十选一','Compare up to 10 · Pick one')],
  [5, t('依次练 5 只','Train 5 in order')],
  [10, t('依次练 10 只','Train 10 in order')]
]);
const maxWorkers = ref(1);
const automaticLimit = computed(() => t('自动', 'Auto') + ' (' + Math.min(2, maxWorkers.value) + ')');
const report = computed(() => week.value && box.value ? towerJob.report.value : null);
const unlock = computed(() => !sequential.value && report.value?.entered === false);
const stopReason = computed(() => ({
  blocked: t('当前无法入场，练满任意一只后仍无法入场。','No single upgrade qualifies this Box for F1.'),
  exhausted: t('已没有能改变出战名单的单只培养方案。','No remaining upgrade changes the lineup.'),
  unstable: t('复测后没有可靠的下一步提升，到此停止。','No further gain held up in the retest.'),
  'no-gain': t('继续练满一只未发现平均层数提升，到此停止。','No further single upgrade improved average floors in this comparison.')
})[report.value?.stop]);
const busy = computed(() => status.value === 'running');
const baseline = computed(() => report.value?.base ?? progress.value?.base);
const digits = computed(() => (report.value?.baseRuns ?? report.value?.runs) > 100 ? 3 : 2);
const phases = computed(() => ({
  base: t('测本周基准', 'Simulating this week'), roster: t('重排出战名单', 'Rebuilding teams'),
  screen: t('逐只试算', 'Testing each upgrade'), review: t('复测候选', 'Retesting candidates'),
  final: t('核对通过层数', 'Checking floors'), confirm:t('复测相近结果', 'Retesting close results')
}));
const rows = computed(() => (report.value?.[sequential.value ? 'steps' : unlock.value ? 'unlocks' : 'picks'] ?? []).map(p => {
  const m = members.value[p.slot];
  const changes = [];
  const [main] = Object.keys(p.up);
  if (main && p.up[main] !== m.up[main]) {
    changes.push(m.h ? t('喂满口味', 'Max flavor') : t('开味并喂满', 'Unlock and max flavor'));
  }
  if (m.source === 'under') changes.push(t('地下收队', 'Recall trip'));
  if (m.source === 'daycare') changes.push(t('寄养取回', 'Collect from Day Care'));
  const runs = p.runs ?? report.value.runs;
  return { ...p, m, changes, runs, digits:runs > 100 ? 3 : 2, gain:p.delta === null ? null : p.delta / runs };
}));
const oldTrip = computed(() => box.value && !box.value.ownedOnly && members.value.some(m => m.source === 'under'));
let timer;
function updateWeek() { week.value = towerWeek(); }
function start() {
  updateWeek();
  towerJob.start();
}
watch([box, week, stepCount], () => {
  if (!week.value) return;
  towerJob.bind(box.value && { team:members.value, date:week.value, autoSwitch:box.value.autoSwitch, settings,
    ...(stepCount.value ? { steps:stepCount.value } : {}) }, revision.value);
}, { flush:'sync' });
onMounted(() => {
  maxWorkers.value = poolLimit(8);
  if (!busy.value && workerLimit.value !== 'auto') workerLimit.value = poolLimit(workerLimit.value);
  updateWeek();
  timer = setInterval(updateWeek, 15000);
  window.addEventListener('focus', updateWeek);
  document.addEventListener('visibilitychange', updateWeek);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  window.removeEventListener('focus', updateWeek);
  document.removeEventListener('visibilitychange', updateWeek);
});
</script>

<template>
  <div class="tower-training">
    <div v-if="box" class="modes" role="group" :aria-label="t('培养模式','Training mode')">
      <button v-for="[count,label] in modes" :key="count" type="button" :aria-pressed="stepCount === count"
        :disabled="busy" @click="stepCount = count">{{ label }}</button>
    </div>
    <div class="overview">
      <div class="metric">
        <span>{{ t('我的 Box','My Box') }}</span>
        <strong v-if="error">{{ t('读取失败','Unreadable') }}</strong>
        <strong v-else>{{ members.length }} <small>{{ t('只','imported') }}</small></strong>
      </div>
      <div class="metric">
        <span>{{ t('本周基准 · F1 起','F1 baseline') }}</span>
        <strong v-if="report?.entered === false" data-base>{{ t('未入场','No entry') }}</strong>
        <strong v-else data-base>{{ baseline == null ? '—' : baseline.toFixed(digits) }} <small>{{ t('层','floors') }}</small></strong>
      </div>
      <label v-if="box" class="threads">
        <span>{{ t('计算线程','Workers') }}</span>
        <select v-model="workerLimit" :aria-label="t('计算线程上限','Worker limit')" :disabled="busy">
          <option value="auto">{{ automaticLimit }}</option>
          <option v-for="n in maxWorkers" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
      <a v-if="!box" class="run" :href="boxPath">{{ t('导入 Box','Import My Box') }} →</a>
      <button v-else-if="busy" type="button" class="run cancel" @click="stop('cancelled')">{{ t('取消计算','Cancel') }}</button>
      <button v-else type="button" class="run" @click="start">{{ report ? t('重新计算','Recalculate') : t('开始计算','Calculate') }}</button>
    </div>
    <div class="context">
      <span>{{ t('本周起始','Week of') }} {{ week }} UTC</span>
      <span v-if="box">{{ box.autoSwitch ? t('自动换人开','Auto-switch on') : t('自动换人关','Auto-switch off') }}</span>
      <span v-if="report?.runs">{{ t('每项 ' + report.runs + ' 场均值',report.runs + ' runs per average') }}</span>
      <a v-if="box" :href="boxPath">{{ t('管理 Box','Manage Box') }} →</a>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="oldTrip" class="warning">{{ t('旧版 Box 无法识别地下借员。导出时如有借员，请用新版书签重新导入。','Older files cannot identify loans on trips. If you had a guest, reimport with the current bookmark.') }}</p>
    <div v-if="busy" class="running" role="status">
      <div><span><b v-if="progress?.step">{{ t('第 ' + progress.step + ' / ' + progress.limit + ' 步','Step ' + progress.step + ' of ' + progress.limit) }} · </b>{{ progress ? phases[progress.phase] : t('准备计算','Preparing') }}</span>
        <span v-if="progress && progress.phase !== 'roster'">{{ progress.done }} / {{ progress.total }} {{ t('次','runs') }}</span>
      </div>
      <progress v-if="progress && progress.total && progress.phase !== 'roster'" :max="progress.total" :value="progress.done" />
      <progress v-else />
    </div>
    <p v-else-if="status === 'failed'" role="alert">{{ t('计算中断，请重试。','Calculation interrupted. Please try again.') }}</p>
    <p v-else-if="status === 'cancelled'" role="status">{{ t('已取消，未保存本次结果。','Cancelled. This run was not saved.') }}</p>
    <template v-else-if="report">
      <p v-if="unlock" class="intro">{{ rows.length
        ? t('当前没有首层出战成员。以下任练一只即可入场，只列练满后的平均通过层数。','No Pokémon qualifies for F1. Max any one below to enter. Only the new average is available.')
        : t('当前没有首层出战成员，练满单只也无法入场。','No one qualifies for F1, even after a single upgrade.') }}</p>
      <p v-else-if="!sequential && report.uncertain && rows.length" class="warning">
        <span v-if="report.stability.head && rows.length > 1">{{ t('前两名次序可能互换。','The top two may swap places. ') }}</span>
        <span v-if="report.stability.edge && rows.length === 10">{{ t('第十名附近差距很小。','The last spot is close. ') }}</span>
        <span v-if="report.stability.doubtful">{{ t('未列出复测不稳的提升。','Uncertain gains are omitted.') }}</span>
      </p>
      <div v-if="rows.length" class="ranking" :class="{ unlock }">
        <p v-if="sequential" class="comparison">{{ t('每步练满一只，再用更新后的 Box 选下一只。净增只与该步练前的同批结果比较，不能相加。','Each step updates the simulated Box before the next pick. Gains compare the same runs before and after each step. Do not add them up.') }}</p>
        <p v-else class="comparison">{{ t('每行都与当前 Box 单独比较。练完一只，更新 Box 后重算。','Each row compares one upgrade with your current Box. After training one Pokémon, update your Box and recalculate.') }}
          <span v-if="!unlock">{{ t('增益不能相加，排名不代表培养顺序。','Gains do not add up. The ranking is not a training order.') }}</span>
        </p>
        <div class="line labels">
          <b>{{ sequential ? t('培养步骤','Steps') : unlock ? t('入场候选','F1 candidates') : t('候选','Candidates') }}</b>
          <span>{{ sequential ? t('练后均层','Avg. after') : t('预计通过','Avg. floors') }}</span>
          <span v-if="!unlock">{{ sequential ? t('本步净增','Step gain') : t('净增层数','Gain') }}</span>
        </div>
        <ol>
          <li v-for="(row,i) in rows" :key="row.slot" class="line">
            <div class="who">
              <span class="place">{{ i+1 }}</span>
              <img :src="row.m.shiny ? shinySpriteUrl(row.m.id) : pokemonSpriteUrl(row.m.id)" alt="" width="64" height="64" />
              <div class="identity">
                <div class="member-heading">
                  <strong>{{ pokeName(row.m.id) }}</strong>
                  <TrainingShiny v-if="row.m.shiny" :bonus="row.m.shinyBonus" />
                  <span class="rank-change">
                    <span v-if="row.m.rank !== row.rank">R{{ row.m.rank }} →</span>
                    <TrainingRank :rank="row.rank" />
                  </span>
                </div>
                <div class="changes">
                  <span><TrainingLevel :level="row.m.level" /><template v-if="row.m.level !== row.level"> → {{ row.level }}</template></span>
                  <span v-for="change in row.changes" :key="change">{{ change }}</span>
                </div>
                <TrainingDetails inline :member="{ up:row.up, h:row.h }" />
                <div v-if="sequential" class="changes">
                  <span>{{ row.base === null ? t('练前未入场','No prior entry') : t('练前 ' + row.base.toFixed(row.digits) + ' 层','Before ' + row.base.toFixed(row.digits) + ' floors') }}</span>
                  <span>{{ t(row.runs + ' 场',row.runs + ' runs') }}</span>
                </div>
              </div>
            </div>
            <span class="average">{{ row.mean.toFixed(row.digits) }}</span>
            <strong v-if="!unlock" class="gain">{{ row.gain === null ? t('入场','Entry') : '+' + row.gain.toFixed(row.digits) }}</strong>
          </li>
        </ol>
      </div>
      <p v-else-if="!sequential && !unlock" role="status" class="empty">{{ report.stability.doubtful ? t('复测后未发现稳定提升，建议先保留资源。','No clear gain after retesting. Consider saving resources.')
        : report.groups ? t('这次试算没有找到能提高平均通过层数的单只培养方案。','No tested upgrade improved the average this week.')
        : report.skipped.maxed ? t('可出战成员已练满，或培养后出战名单不变。','Eligible Pokémon are fully trained or leave the lineup unchanged.')
        : t('没有可用于本周对战塔的自有成员。','No eligible Pokémon in this Box.') }}</p>
      <p v-if="stopReason" class="empty" role="status">{{ stopReason }}</p>
      <div v-if="report.screened" class="method">{{ t('大盒已分批筛选，接近的名次可能变化。','Shortlisted from a large Box. Close results may change order.') }}</div>
    </template>
    <p v-else-if="!error && sequential && box" class="intro">{{ t('从本周 Box 逐步试算，没有可靠提升就提前停止。不会修改你的 Box。','Start with this week’s Box and stop when no clear gains remain. Your Box stays unchanged.') }}</p>
    <p v-else-if="!error" class="intro">{{ t('单独练满一只，看看本周平均能多过几层。只列提升最大的前十只。','See how many more floors you could clear this week by maxing one Pokémon. Up to ten positive gains are shown.') }}</p>
    <details>
      <summary>{{ t('怎么算？','How it works') }}</summary>
      <ul>
        <li>{{ t('每周一 00:00 UTC 换对手。从第 1 层满血连打到失败或第 1,000 层，保留残血、替补、禁招与自动换人设置。首战失败记 0 层。','Opponents change on Monday at 00:00 UTC. Start at full HP on F1 and carry HP between floors until defeat or F1,000. Losing on F1 counts as zero. Reserves, move bans and auto-switch follow My Box.') }}</li>
        <li>{{ t('每次只改一只到 Lv.100、R5，保留形态、颜色与图鉴加成。单项口味沿原方向喂满，混喂保留现值。未开时假设已取得图鉴推荐的喜恶。','One at a time to Lv.100 and R5. Form, color and Dex bonuses stay fixed. A single flavor is maxed, mixed boosts stay as imported. Unopened tastes assume the recommended Dex pairing.') }}</li>
        <li>{{ t('按导出顺序先收地下再取寄养。同分时取回顺序可能改变出场顺序。排除异地和塔禁用个体，进度改变后请重新导入。','Recall expeditions before Day Care, in export order. Changing this can break ties differently. Away and Tower-banned Pokémon are excluded. Reimport after changes.') }}</li>
        <li>{{ t('每次按整盒重排，同对手、同种子比较。榜首、前十边界或提升接近随机波动时，用新种子复测，隐藏方向反转或仍不明确的提升。','Rebuild the full roster against the same opponents and seeds. Close leads, cutoffs or gains trigger a fresh paired test. Reversals and unclear gains are hidden.') }}</li>
        <li v-if="sequential">{{ t('每步按当前模拟库存选择，整条路线不保证全局最优。原盒未入场时，先选练满后平均通过层数最高的入场方案。','Each step selects from the current simulated Box. The full sequence may not be optimal. If F1 is locked, the first step unlocks entry with the highest tested average.') }}</li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.tower-training { --ink:#086353; container-type:inline-size; font-size:14px; line-height:1.5; font-variant-numeric:tabular-nums; }
.dark .tower-training { --ink:#72dbb7; }
.modes { display:grid; grid-template-columns:1.55fr 1fr 1fr; gap:4px; padding:4px; margin-bottom:12px; border-radius:var(--pc-r-md); background:var(--pc-surface); border:1px solid var(--pc-border); }
.modes button { padding:8px; min-height:40px; border-radius:var(--pc-r-sm); line-height:1.35; font-weight:600; }
.modes button[aria-pressed="true"] { background:#006858; color:white; }
.modes button[aria-pressed="false"]:enabled:hover { background:var(--pc-ok-bg); }
.modes button:disabled { cursor:default; }
.overview { display:grid; grid-template-columns:1fr 1.4fr auto auto; align-items:center; gap:16px; padding:18px 22px; border:1px solid var(--pc-border); border-radius:var(--pc-r-md); background:var(--pc-surface); }
.overview a.run { grid-column:3/-1; }
.threads { display:grid; gap:3px; font-size:13px; color:var(--pc-muted); }
.threads select { min-height:36px; border:1px solid var(--pc-border-strong); border-radius:var(--pc-r-sm); padding:0 8px; color:var(--vp-c-text-1); background:var(--pc-card-bg); appearance:auto; }
.threads select:disabled { opacity:.65; }
.comparison { margin:0 0 8px; font-size:14px; line-height:1.55; }
.metric { display:grid; gap:3px; }
.metric + .metric { padding-left:22px; border-left:1px solid var(--pc-border); }
.metric span, small, .context, .changes, .labels, .method, .tower-training li, .intro { color:var(--pc-muted); }
.metric strong { font-size:26px; line-height:1.2; }
small, .changes, .labels, .method, .context { font-size:13px; }
small { font-weight:500; }
.tower-training .run { display:inline-flex; justify-content:center; align-items:center; padding:0 24px; min-height:44px; background:#006858; border:1px solid transparent; color:white; border-radius:var(--pc-r-sm); text-decoration:none; font-weight:650; }
.run:hover { background:#005447; }
.run.cancel { color:var(--vp-c-text-1); background:var(--pc-card-bg); border-color:var(--pc-border-strong); }
.context, .running div { display:flex; flex-wrap:wrap; gap:4px 16px; margin:9px 0; align-items:center; }
.context a, .running div span:last-child { margin-left:auto; }
.context a, summary { color:var(--ink); font-weight:600; }
.ranking, .running, .empty, .intro { margin-top:22px; }
progress { display:block; accent-color:var(--ink); width:100%; height:9px; }
.ranking ol { padding:0; margin:0; list-style:none; }
.line { display:grid; grid-template-columns:minmax(0,1fr) 120px 112px; align-items:center; text-align:right; padding:0 18px; }
.line.labels { padding-block:10px; }
.labels b { text-align:left; color:var(--vp-c-text-1); font-size:16px; }
.ranking li { color:var(--vp-c-text-1); margin:0; min-height:82px; padding-block:6px; border-top:1px solid var(--pc-border); }
.ranking li:first-child { background:var(--pc-ok-bg); box-shadow:inset 3px 0 var(--ink); }
.who { display:flex; align-items:center; gap:12px; text-align:left; }
.who img { image-rendering:pixelated; flex:none; }
.identity { min-width:0; flex:1; overflow-wrap:anywhere; }
.member-heading, .rank-change { display:flex; align-items:center; gap:4px; }
.member-heading { flex-wrap:wrap; }
.rank-change { margin-inline-start:auto; color:var(--pc-muted); font-size:13px; white-space:nowrap; }
@container (min-width:880px) {
  .identity { display:grid; grid-template-columns:minmax(0, 280px) minmax(0, 1fr); align-items:center; column-gap:clamp(20px,4cqi,54px); }
  .member-heading, .identity .changes { grid-column:1; }
  .identity .training-details { grid-column:2; grid-row:1/3; }
}
.identity strong,.average { font-size:16px; }
.changes { display:flex; flex-wrap:wrap; gap:0 12px; }
.changes span { white-space:nowrap; }
.place { font-weight:700; color:var(--pc-muted); width:1.4em; text-align:center; }
.gain { font-size:20px; color:var(--ink); }
.method, details { border-top:1px solid var(--pc-border); padding-top:12px; margin-top:16px; }
summary { cursor:pointer; }
.warning { color:var(--pc-warn); }
@container (max-width:680px) {
  .overview { grid-template-columns:1fr 1.3fr; gap:12px; padding:14px; }
  .overview a.run { grid-column:1/-1; }
  .threads select { min-height:42px; }
  .overview button.run { align-self:end; padding:0 8px; }
  .metric + .metric { padding-left:14px; }
  .metric strong { font-size:22px; }
  .context { gap:3px 10px; font-size:12px; }
  .line { padding-inline:6px; grid-template-columns:minmax(0,1fr) 72px 64px; }
  .who { gap:4px; display:grid; grid-template-columns:16px 42px minmax(0,1fr); }
  .who img { width:42px; height:42px; }
  .identity strong,.average { font-size:14px; }
  .changes { font-size:12px; }
  .changes span { white-space:normal; }
  .gain { font-size:16px; }
  .labels { font-size:12px; }
  .labels b { font-size:14px; }
}
@container (max-width:540px) {
  .modes { grid-template-columns:1fr 1fr; }
  .modes button:first-child { grid-column:1/-1; }
}
@container (max-width:390px) {
  .ranking li { grid-template-columns:minmax(0,1fr) 68px 62px; gap:4px; padding-block:10px; }
  .who { grid-column:1/-1; grid-template-columns:16px 46px 1fr; }
  .who img { width:46px; height:46px; }
  .average { grid-column:2; }
  .average::before { content:'→ '; color:var(--pc-muted); }
  .line.labels { grid-template-columns:minmax(0,1fr) 68px 62px; gap:4px; }
  .changes span { white-space:normal; }
}
.ranking.unlock .line { grid-template-columns:minmax(0,1fr) auto; }
</style>
