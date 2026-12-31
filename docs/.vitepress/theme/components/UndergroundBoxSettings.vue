<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import UndergroundCaveSelect from './UndergroundCaveSelect.vue';
import { freshDay, conditions, starts, afterVisit, dispatchPreview, restoreDispatch } from '../utils/undergroundBoxPage.mjs';
import UndergroundLoanCount from './UndergroundLoanCount.vue';
import UndergroundMine from './UndergroundMine.vue';
import UndergroundPublicGoals from './UndergroundPublicGoals.vue';
import { sideForSimulation } from '../utils/boxTeam/simulation.mjs';
import { inventory } from '../utils/boxTeam/request.mjs';

const props = defineProps(['box', 'revision', 'saved', 'running', 'priority', 'dayMinutes', 'playing','loanCount']);
const dayLimit = computed(()=>props.dayMinutes??1440);
const emit = defineEmits(['change','remember','prioritize','update:loanCount']);
const { t, tf } = useLocale();
const saved = props.saved?.revision === props.revision ? restoreDispatch(props.saved) : null;
const side = computed(() => sideForSimulation(props.box, 'sinnoh'));
function newPlan() {
  return { ...freshDay(props.box), simulation: true, returned: true,
    link: side.value === undefined ? '' : side.value === 'sinnoh' ? 'sinnoh' : 'other' };
}
const tiers = [
  ['好友','Friend',0,'フレンド'], ['好朋友','Good Friend',3,'仲良し'], ['超级朋友','Great Friend',6,'大の仲良し'],
  ['极好朋友','Ultra Friend',10,'超仲良し'], ['最好的朋友','Best Friend',15,'親友']
];
const stones = [0,1,2,3,4];
const form = reactive({ borrowEnabled:false, borrowTier:0, goal:{stones:[...stones],candy:false},
  ...(saved?.form ?? newPlan()), simulation: true });
const empty = computed(() => !form.goal.candy && !form.goal.stones.length);
const selected = computed(() => Array.from({length:form.slots},(_,i)=>form.themes[i]||''));
const filled = computed(() => selected.value.filter(Boolean).length);
function pickCave(bay,key) {
  form.themes[bay]=key;
}
const state = computed(() => {
  const {borrowEnabled,borrowTier,goal,...dispatch} = form;
  // Use the same fixed daytime battle assumptions as the public daily plan.
  const next = conditions({ ...dispatch, night: false }, props.box);
  if (goal.candy || goal.stones.length!==5) next.context.goal={stones:[...goal.stones],candy:goal.candy};
  if (borrowEnabled && !next.borrowBlocked) next.context.borrowTier = borrowTier;
  return next;
});
const stock = computed(() => inventory(props.revision, props.box));
const preview = computed(() => {
  const own = dispatchPreview(stock.value, state.value);
  if (own.issue==='members' || own.issue==='groups') {
    // The owned-only preview misses both committed guests and potential new ones.
    if (form.resume?.trips.some(trip=>trip.loan)) return {...own, issue:null};
    if (state.value.context.borrowTier!==undefined && own.groups >= 2) return {...own, issue:null, needsGuest:true};
  }
  return own;
});
const pending = ref(saved?.pending ?? null);
const collected = ref(saved?.collected ?? []);
const elapsed = ref(saved?.elapsed ?? null);
watch([form,pending,collected,elapsed],()=>emit('remember',{revision:props.revision,form,pending:pending.value,
  collected:collected.value,elapsed:elapsed.value}),{deep:true});
const root = ref(null);
const active = computed(() => pending.value?.trips.filter(row => row.claim > pending.value.now) ?? []);
const frozen = computed(() => !!(pending.value || form.resume));
const needsNew = i => pending.value && collected.value.includes(i);
const canApply = computed(() => pending.value && collected.value.length && state.value.target &&
  (form.slots<3 || collected.value.length===active.value.length) &&
  elapsed.value > pending.value.now && elapsed.value < dayLimit.value);
watch([state, pending, preview], () => {
  const {target, context, night} = state.value;
  emit('change', {target:pending.value || preview.value.issue || empty.value ? null : target, context, night, revision:props.revision});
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
  form.resume = afterVisit(pending.value, collected.value, elapsed.value, dayLimit.value);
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
    <div class="ud-routing">
      <div v-if="!pending" class="ud-selector">
        <div class="ud-scene">
          <div>
            <strong>{{ t('我的 Box','My Box', 'マイボックス') }} · {{ form.borrowEnabled && !state.borrowBlocked ? t('自由借位','Loans allowed', 'レンタル可') : t('全自有','Owned only', '自分のポケモンのみ') }}</strong>
            <p v-if="form.slots" data-ug="progress">{{ tf('{n} 坑 · 最高起层 F{f}',form.slots===1?'1 bay · Highest start F{f}':'{n} bays · Highest start F{f}',{n:form.slots,f:state.levels.at(-1)}, '{n}枠 · 最高開始階 F{f}') }}</p>
          </div>
          <UndergroundMine />
        </div>
        <UndergroundPublicGoals data-ug="goals" :goal="form.goal" @change="form.goal=$event" />
        <div v-if="form.goal.candy && form.goal.stones.length" class="ug-priority" role="group"
          :aria-label="t('本次计算侧重', 'Focus for this run', '今回の優先度')">
          <strong>{{ t('本次计算侧重','Focus for this run', '今回の優先度') }}</strong>
          <button v-for="[id,zh,en,ja] in [['balanced','兼顾两项','Balanced','バランス重視'],['stones','偏重进阶石','More stones','ジュエル優先'],['candy','偏重糖果','More candy','アメ優先']]"
            :key="id" type="button" :data-priority="id" :aria-pressed="priority===id" :disabled="running"
            @click="emit('prioritize',id)">{{ t(zh,en, ja) }}</button>
        </div>
        <div v-if="!frozen && !playing" class="ud-step">
          <div class="ud-head">
            <h3><i aria-hidden="true">1</i>{{ t('按坑位选当前洞窟','Choose caves by bay', '枠ごとに今の洞窟を選ぶ') }}</h3>
            <span class="ud-count" aria-live="polite">{{ filled }} / {{ form.slots }}</span>
          </div>
          <p v-if="!box.underground" class="ug-legacy">{{ t('旧 Box 没有地下进度。补选坑位和起层即可继续。','This Box lacks expedition settings. Choose your bays and starting floor to continue.', 'このボックスには地下通路の進捗がありません。枠数と開始階を選んでください。') }}</p>
          <p v-else-if="box.underground.top===undefined && state.levels.at(-1)<starts.at(-1)" class="ug-legacy">{{ t('若游戏中可选更高起层，请到「我的 Box」更新书签，从游戏重新导出并导入。','If the game allows a higher start, update the bookmark in My Box and import a fresh export from the game.', 'ゲーム内でもっと深い階から始められる場合は、「マイボックス」でブックマークを更新し、ゲームから再度エクスポートして読み込んでください。') }}</p>
          <div v-if="!box.underground || side === undefined" class="ug-row">
            <label v-if="!box.underground">{{ t('已开坑位', 'Open bays', '解放済みの枠数') }}
              <select v-model.number="form.slots" data-ug="slots">
                <option :value="0" disabled>{{ t('请选择', 'Select', '選択してください') }}</option>
                <option v-for="n in 4" :key="n" :value="n">{{ n }}</option>
              </select>
            </label>
            <label v-if="!box.underground">{{ t('已开最高起层', 'Highest unlocked start', '解放済みの最高開始階') }}
              <select v-model.number="form.highest" data-ug="highest">
                <option :value="0" disabled>{{ t('请选择', 'Select', '選択してください') }}</option>
                <option v-for="n in starts" :key="n" :value="n">F{{ n }}</option>
              </select>
            </label>
            <label v-if="side === undefined">
              {{ t('旧 Box 分为两地，神奥属于哪一侧？','This older Box has two sides. Which includes Sinnoh?', '旧ボックスは2つに分かれています。シンオウはどちらですか？') }}
              <select v-model="form.link" data-ug="link">
                <option value="" disabled>{{ t('选择地区归属','Choose side', '地方を選択') }}</option>
                <option value="other">{{ t('原有地区','Home side', '元の地方') }}</option>
                <option value="sinnoh">{{ t('正在连接的新地区','Newly linked side', '連結中の新しい地方') }}</option>
              </select>
            </label>
          </div>
          <div v-if="form.slots" class="ud-caves" role="group" :aria-label="t('首屏洞窟','Opening caves', '最初の洞窟')">
            <UndergroundCaveSelect v-for="(theme,i) in selected" :key="i" :bay="i" :opening="selected"
              :label="tf('坑 {n}', 'Bay {n}', {n:i+1}, '枠{n}')" :disabled="running"
              :model-value="theme" @update:model-value="pickCave(i,$event)" />
          </div>
        </div>
        <div class="ud-step" :class="{'ug-resuming':frozen}">
          <h3><i v-if="!frozen && !playing" aria-hidden="true">2</i>{{ playing?t('后续派遣','Remaining trips', '残りの派遣'):t('选择全天方案','Choose a daily plan', '1日分のプランを選ぶ') }}</h3>
          <div class="ud-profiles" role="group" :aria-label="t('派队方案','Dispatch profile', '派遣プラン')">
            <button v-for="loan in [true,false]" :key="String(loan)" type="button" :data-ug="loan?'borrow':'owned'"
              :aria-pressed="form.borrowEnabled===loan" :class="{'ud-selected':form.borrowEnabled===loan}" @click="form.borrowEnabled=loan">
              <b class="ud-plan-title"><i class="ud-check" aria-hidden="true">{{ form.borrowEnabled===loan?'✓':'' }}</i>
                {{ loan?t('自由借位','Loans allowed', 'レンタル可'):t('全自有','Owned only', '自分のポケモンのみ') }}
              </b>
              <span class="ud-rule">{{ loan?t('每趟最多借 1 只，按全天收益选队','Up to one guest per trip, chosen for daily yield', '1回につき最大1匹まで借りられます。1日分の報酬を優先して編成します。'):t('只使用已导入的宝可梦','Use only your imported Pokémon', '読み込んだポケモンだけで編成') }}</span>
            </button>
          </div>
          <div v-if="form.borrowEnabled" class="ug-borrow">
            <small v-if="state.borrowBlocked" data-ug="borrow-blocked" role="status">{{ t('关都或神奥尚未合流，地下只能派自有成员。合流后重新导入 Box 再试借位。','While Kanto or Sinnoh is separate, only your own Pokémon can go underground. Reimport your Box after merging to try a guest.', 'カントーまたはシンオウが未合流のため、自分のポケモンだけを派遣できます。合流後にボックスを読み込み直すとレンタルできます。') }}</small>
            <small v-else-if="!form.goal.candy && form.goal.stones.length===1 && form.goal.stones[0]===4" data-ug="supreme-only">{{ t('亲密度不增加至尊掉落。借员可以帮助队伍挑战更高层。','Friendship does not boost Supreme drops. Guests can help the team reach higher floors.', '友情で至高のドロップは増えません。レンタルでさらに深い階を狙えます。') }}</small>
            <template v-else>
              <label>{{ t('亲密度','Friendship', '友情') }}
                <select v-model.number="form.borrowTier" data-ug="tier">
                  <option v-for="([zh,en,pct,ja],i) in tiers" :key="i" :value="i">{{ t(zh,en, ja) }} · +{{ pct }}%</option>
                </select>
              </label>
              <small>{{ t('亲密度加成适用于直接掉落的碎片和神奇糖果，不影响晶洞。','Friendship boosts shard drops and Rare Candy. Geodes are unaffected.', '友情ボーナスは直接入手するかけらとふしぎなアメに適用されます。ジオードは増えません。') }}</small>
            </template>
            <UndergroundLoanCount v-if="!state.borrowBlocked" :model-value="loanCount" :disabled="running" @update:model-value="emit('update:loanCount',$event)" />
          </div>
        </div>
      </div>
    </div>
    <div v-if="frozen" class="ug-record">
      <strong>{{ tf('已派 {n} 趟，个体不再复用', 'Trips sent {n} · Members reserved', {n:(pending || form.resume).trips.length}, '{n}回派遣済み · 使用済みの個体は再利用しません') }}</strong>
      <button type="button" @click="restart">{{ t('清空本页排程', 'Reset this plan', 'このページのプランを消す') }}</button>
    </div>
    <div v-if="pending" class="ug-return">
      <strong>{{ form.slots>=3 ? t('整波收齐后，勾选全部坑位并填写新洞窟', 'Collect the whole wave, then check all returned bays and select the new caves', '全チームを回収したら、全枠にチェックして新しい洞窟を入力してください') : t('收队后勾选已收回的坑位', 'After collection, check the bays you collected', '回収した枠にチェックしてください') }}</strong>
      <div class="ug-confirm">
        <label v-for="row in active" :key="row.slot">
          <input type="checkbox" :data-collected="row.slot" :checked="needsNew(row.slot)" @change="toggle(row.slot)">
          {{ tf('坑 {i} · 预计第 {m} 分钟结束', 'Bay {i} · due at +{m} min', {i:row.slot+1,m:Math.ceil(row.end)}, '枠{i} · 開始から{m}分後に終了予定') }}
        </label>
      </div>
      <label>{{ t('实际收队距首次派出（分钟，可修正预填值）', 'Minutes since first dispatch at collection (edit the estimate)', '初回の出発から実際の回収まで（分、修正可）') }}
        <input v-model.number="elapsed" data-ug="elapsed" type="number" :min="Math.floor(pending.now)+1" :max="dayLimit-1">
      </label>
    </div>
    <div v-if="frozen" class="ug-row caves">
      <UndergroundCaveSelect v-for="i in form.slots" :key="i" :bay="i-1" v-model="form.themes[i-1]"
        :label="tf('坑 {i}', 'Bay {i}', {i}, '枠{i}') + (needsNew(i-1) ? t(' · 新主题', ' · new cave', ' · 新しい洞窟') : '')"
        :disabled="running || !needsNew(i-1)" />
    </div>
    <p v-if="state.duplicate" role="alert">{{ t('当前洞窟不能重复，请核对坑位。', 'Current caves must be distinct. Check the bays.', '同じ洞窟を複数の枠に選べません。各枠を確認してください。') }}</p>
    <p v-if="state.mismatch" role="alert">{{ t('坑数与扩格记录不一致，请重新导入。', 'Bay count and expansions conflict. Please reimport.', '枠数が拡張記録と一致しません。読み込み直してください。') }}</p>
    <div v-if="!frozen && (preview.issue || (!form.borrowEnabled && preview.possible && preview.shortfall))"
      class="ug-check" role="status" data-ug="eligibility" :data-issue="preview.issue">
      <p v-if="preview.issue==='link'">{{ t('导出时已打通神奥联盟，选原有地区。还在挑战神奥，选新地区。','Choose Home after clearing the Sinnoh League, or the newly linked side if still playing through Sinnoh at export.', 'エクスポート時にシンオウリーグを制覇済みなら元の地方、まだ挑戦中なら新しい地方を選んでください。') }}</p>
      <p v-else-if="preview.issue==='invalid'">{{ t('请核对坑位、起层和当前洞窟。','Check your bays, starting floors and visible caves.', '派遣枠、開始階、現在の洞窟を確認してください。') }}</p>
      <template v-else>
        <p v-if="state.context.borrowTier!==undefined && (preview.issue==='members' || preview.issue==='groups')">{{ t('每队最多借 1 只，还需要 2 只可同队的自有成员。','Each trio needs two compatible Pokémon from your Box and can include one guest.', '借りられるのは1チームに1匹までです。一緒に編成できる自分のポケモンが2匹必要です。') }}</p>
        <p v-else-if="preview.issue==='members'">{{ tf('每趟需要 3 只，还差 {n} 只才能出发。','Each trip needs 3 members. You need {n} more to dispatch.',{n:3-preview.available}, '1回の派遣には3匹必要です。あと{n}匹で出発できます。') }}</p>
        <p v-else-if="preview.issue==='groups'">{{ tf('同队需要 3 个不同组，目前只有 {n} 组。同形态同色的重复个体算一组，Mega 和原始形态合计限 1 只。请补充可同队的成员后重新导入。','Your members cover {n} of the 3 groups needed. Copies of the same form and color count as one group. Mega and Primal forms share one slot. Add compatible members and reimport.',{n:preview.groups}, '1チームには異なる3組から1匹ずつ必要です。現在は{n}組です。同じ姿・色の個体は1組と数え、メガシンカとゲンシカイキは合わせて1匹までです。一緒に編成できるポケモンを増やして読み込み直してください。') }}</p>
        <template v-if="preview.issue==='members' || preview.issue==='groups'">
          <p v-if="preview.excluded.REGION && state.link==='sinnoh'">{{ t('神奥尚未合流时，只能派神奥一侧的成员。请核对连接状态。若仍未合流，请在神奥补齐队员，或合流后重新导出并导入。','Until Sinnoh merges, only members on the Sinnoh side can go. Check the link status. If it is still separate, add members there or export and reimport after merging.', 'シンオウが未合流の間は、シンオウ側のポケモンしか派遣できません。連結状況を確認し、未合流ならシンオウ側でそろえるか、合流後に再度エクスポートして読み込んでください。') }}</p>
          <p v-else-if="preview.excluded.REGION">{{ t('其他尚未合流地区的成员无法派往神奥。请核对连接状态，合流后重新导出并导入。','Members in another unmerged region cannot go to Sinnoh. Check the link and export and reimport after merging.', '未合流のほかの地方からシンオウへは派遣できません。連結状況を確認し、合流後に再度エクスポートして読み込んでください。') }}</p>
          <p v-if="!form.borrowEnabled && preview.issue==='members' && preview.available===preview.total">{{ t('补齐可同队的成员后，请重新导出并导入 Box。','Add eligible members, then export and reimport your Box.', '一緒に編成できるポケモンをそろえて、ボックスを再度エクスポートして読み込んでください。') }}</p>
        </template>
        <p v-if="state.context.borrowTier===undefined && preview.possible && preview.shortfall" data-ug="short">{{ tf('按人数最多可派 {n} 趟，派满还差 {gap} 只。可尝试生成部分计划。','By headcount, up to {n} of {max} trips are possible. You need {gap} more for a full day. Try generating a partial plan.',{n:preview.tripUpperBound,max:state.maxTrips,gap:preview.shortfall}, '現在の匹数では最大{n}回派遣できます。全{max}回にはあと{gap}匹必要です。可能な回数だけでもプランを作成できます。') }}</p>
      </template>
    </div>
    <button v-if="pending" class="apply" type="button" data-ug="apply" :disabled="!canApply" @click="applyVisit">
      {{ t('确认归队和新主题，再点生成', 'Confirm returns and caves, then generate again', '帰還と新しい洞窟を確認してから、おすすめを作成してください') }}
    </button>
    <p v-else-if="form.resume" tabindex="-1" data-ug="resume">{{ form.resume.now===0
      ?t('已保留上次派出的队伍。生成剩余排程后，等已派队伍全部收回再继续。','Your dispatched teams are reserved. Generate the remaining waves and collect all active teams before continuing.', '前回派遣したチームを確保しています。残りのプランを作成し、全チームが戻ってから続けてください。')
      :t('当前条件已更新，点击生成续排。已派趟次的收益仍为预估。', 'Conditions updated. Generate to replan. Previous trips still use estimated yields.', '条件が変わりました。おすすめを作成して続きを組んでください。派遣済みの報酬は見込みのままです。') }}</p>
  </div>
</template>
<style scoped src="./undergroundOpening.css"></style>
<style scoped>
.ug-priority {display:flex;flex-wrap:wrap;align-items:center;gap:6px;grid-column:1/-1;}
.ug-priority button {min-height:42px;cursor:pointer;border:1px solid var(--keyline);border-radius:8px;padding:5px 12px;font-weight:600;}
.ug-priority button[aria-pressed=true] {color:var(--accent);background:var(--tint);border-color:currentColor;}
.ug-priority button:focus-visible {outline:3px solid var(--accent);outline-offset:2px;}
@container (max-width:480px) {
  .ug-priority {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));}
  .ug-priority strong {grid-column:1/-1;}
  .ug-priority button {padding:5px 3px;}
}
.ug-settings { --vp-c-brand-1:var(--tone); --vp-c-brand-soft:var(--wash); scroll-margin-top:120px; font-size:14px; line-height:1.55; }
.ud-routing { --ink:#125883; --accent:var(--tone); --keyline:var(--line); --tint:var(--wash); }
.ug-resuming {grid-column:1/-1}
.ud-profiles button .ud-rule {margin-inline-start:28px}
.ug-record, .ug-row, .ug-confirm {display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px;margin:9px 0}
.ug-record {justify-content:space-between}
.ug-settings .ug-legacy {font-size:14px;color:var(--tone);font-weight:600;}
.ug-settings .ug-borrow {margin-top:14px;border-top:1px solid var(--line);padding-top:12px;}
.ug-settings .ug-borrow small {flex:1 1 300px;}
.ug-settings .ug-record button {min-height:40px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;}
.ug-row label:has([data-ug=link]) {max-width:100%;}
.ug-settings [data-ug=resume] {scroll-margin-top:120px;}
.ug-settings :is(select,button,input):focus-visible { outline:3px solid var(--tone); outline-offset:2px; }
.ug-settings > p { color: var(--vp-c-text-2); margin: 6px 0; }
button { color: var(--vp-c-brand-1); font-weight: 600; }
.ug-confirm label { display: flex; align-items: center; gap: 7px; cursor: pointer; min-height: 32px; }
input[type=checkbox] { appearance: auto; width: 16px; height: 16px; flex: none; accent-color: var(--vp-c-brand-1); }
.ug-row { align-items: end; }
.ug-row label, .ug-return > label { display: grid; gap: 4px; min-width: 0; }
.caves:empty { display:none; }
@container (min-width:310px) and (max-width:460px) {
  .ug-row.caves { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
}
.ug-borrow label {display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;font-weight:600}
.ug-borrow select {min-width:0;flex:1}
.ug-borrow select {font-weight:500; color:var(--tone); border-color:var(--ug-border); background:var(--ug-wash);}
@container underground (max-width:480px) {
  .ug-borrow label {width:100%;}
  .ug-borrow select {flex:1; min-width:0;}
}
.ug-borrow small { flex-basis:100%; font-size:13px; color:var(--vp-c-text-2); }
.ug-check { padding: 10px 12px; background: var(--vp-c-bg-soft); border-radius: 8px; margin-top: 12px; }
.ug-check:empty { display:none; }
.ug-check p { margin: 0; }
.ug-check p + p {margin-top:5px;}
select, input[type=number] { appearance: auto; border: 1px solid var(--vp-c-border); border-radius: 8px; padding: 6px 10px; min-height: 38px; background: var(--vp-c-bg); color: var(--vp-c-text-1); max-width: 100%; }
.ug-return { background: var(--vp-c-bg-soft); padding: 12px; border-radius: 10px; }
.apply { padding: 9px 14px; background: var(--vp-c-brand-soft); border-radius: 8px; }
.apply:disabled { opacity: .55; cursor: not-allowed; }
.ug-settings [role=alert] { color: var(--vp-c-danger-1); }
</style>
