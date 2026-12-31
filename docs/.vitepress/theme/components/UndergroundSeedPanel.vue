<script setup>
import { computed, nextTick, ref } from 'vue';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import UndergroundSeedSummary from './UndergroundSeedSummary.vue';
import UndergroundTypes from './UndergroundTypes.vue';
import { refreshOptions, waveTime } from '../utils/ugSeedUi.mjs';
import { useSeedWave } from '../utils/ugSeedUiSession.mjs';
import UndergroundCaveSelect from './UndergroundCaveSelect.vue';
import UndergroundSeedTrip from './UndergroundSeedTrip.vue';

const props = defineProps({
  box: Object, revision: [Number, String], seed: Object, initialTrips: Array, goal: Object,
  focus: String, night: Boolean, friendship: Number, loanCount: Number, runWave: Function
});
const { t, tf } = useLocale();
const { trUgTheme } = useDomainI18n();
const { state, seed, rows, draws, filling, editing, calculation, error, blocked,
  calculate, cancel, mismatch, sendWave, history, range, editBays, collect, cycle } = useSeedWave(props);
const progress = computed(() => calculation.value?.progress);
const { menus, indices, phase, switching, advance, cancelChange, prepare } = cycle;
const pricing = computed(() => switching.value >= 0);
const panel = ref(null);
const done = computed(() => state.value?.sent === 10 && !state.value.pending.length);
const bay = row=>tf('坑 {n}','Bay {n}',{n:row.slot+1}, '枠{n}');
const launchOrder = count=>rows.value.slice(0,count).map(bay).join(' → ');
const returning = computed(() => editing.value ? state.value.last : state.value);
const changed = i => returning.value.pending.some(row => row.slot === i);
const issue = computed(() => {
  switch (blocked.value || error.value) {
    case 'IMPORT': return t('无法核对今日四坑数据。请在游戏中收齐队伍，用新版书签重新导出并导入 Box。', 'Could not verify today’s bays. Collect all teams, export with the latest bookmark and import the new Box.', '今日の4枠を確認できません。ゲームで全チームを回収し、最新のブックマークでボックスを再度エクスポートして読み込んでください。');
    case 'EXPIRED': return t('游戏已跨日。请重新导出并导入今天的 Box。', 'The game day changed. Export and import today’s Box again.', 'ゲーム内の日付が変わりました。今日のボックスを再度エクスポートして読み込んでください。');
    case 'STALE': return t('派遣进度已变。请在游戏中收齐队伍，重新导出并导入 Box。', 'Dispatch progress changed. Collect your teams, then export and import a fresh Box.', '派遣の進捗が変わりました。ゲームで全チームを回収し、ボックスを再度エクスポートして読み込んでください。');
    case 'STORAGE': return t('无法核对本机派遣记录。请允许浏览器存储并重新导入。', 'Dispatch history is unavailable. Allow site storage and import a fresh Box.', 'この端末の派遣記録を確認できません。ブラウザでデータの保存を許可し、読み込み直してください。');
    case 'EMPTY': return t('没有可派的队伍。请检查空闲成员和借位设置。', 'No teams available. Check idle Pokémon and guest settings.', '派遣できるチームがありません。空いているポケモンとレンタル設定を確認してください。');
    case 'DRAW': return t('新洞与游戏刷新规则不符，请按坑号重新核对。', 'These caves cannot appear together. Check each bay against the game.', '新しい洞窟の組み合わせがゲームの更新ルールと合いません。枠番号ごとに確認してください。');
    case 'LIMIT': return t('本波会使累计行程达到或超过 24 小时，无法继续。', 'This wave would reach or exceed the 24-hour trip limit.', '今回の派遣で合計時間が24時間以上になるため、続けられません。');
    case 'OCCUPIED': return t('队伍里有已派或被占用的成员。请核对当前 Box。', 'A team includes a busy or previously sent Pokémon. Check your Box.', '派遣済みか使用中のポケモンが含まれています。今のボックスを確認してください。');
    case 'GUEST': return t('借员或亲密度与当前设置不符，请核对后重算。', 'Guest availability or friendship changed. Check the settings and recalculate.', 'レンタルまたは友情が今の設定と一致しません。確認して計算し直してください。');
    case 'MISMATCH': return t('出发顺序、洞窟或队伍与当前进度不符。请核对补洞，或收齐后重新导入。', 'Trip order, caves or teams do not match. Check the new caves or reimport after collection.', '出発順、洞窟、編成のいずれかが現在の進捗と一致しません。新しい洞窟を確認するか、全回収後に読み込み直してください。');
    case 'FAILED': return t('本波未算出结果。可重试，或收齐后重新导入 Box。', 'This wave could not be calculated. Retry or reimport after collection.', '今回の結果を計算できませんでした。再試行するか、全回収後にボックスを読み込み直してください。');
    default: return '';
  }
});
function duration(ms) {
  const seconds = Math.ceil(ms / 1000);
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
  return [h && h + t('时','h', '時間'), (m || h && s) && String(m).padStart(h?2:1,'0') + t('分','m', '分'), (s || !m && !h) && s + t('秒','s', '秒')].filter(Boolean).join(t('', ' ', ''));
}
async function proceed() {
  const task = collect();
  await nextTick();
  panel.value?.focus({ preventScroll:true });
  panel.value?.scrollIntoView({ block:'start' });
  await task;
}
</script>

<template>
  <section ref="panel" class="seed-panel" data-ug="seed" tabindex="-1" :aria-label="t('种子模式', 'Seed mode', 'シードモード')">
    <p v-if="issue" role="alert" class="warning">{{ issue }}</p>
    <div v-if="calculation" class="working" role="status" :data-stage="calculation.stage">
      <span>
        <template v-if="calculation.stage==='wave'">{{ t('正在计算本波', 'Calculating this wave', '今回の編成を計算中') }}</template>
        <template v-else-if="calculation.stage==='guests'">{{ t('正在准备备选借员','Finding guest options', 'レンタル候補を準備中') }}</template>
        <template v-else>{{ t('正在估算全天资源', 'Estimating daily rewards', '1日の報酬を計算中') }}</template>
        <b v-if="progress">{{ progress.done }} / {{ progress.total }}</b>
      </span>
      <progress :value="progress?.done" :max="progress?.total" :aria-label="t('已完成','Completed', '完了')" />
      <button type="button" data-ug="seed-cancel" @click="cancel">{{ t('取消', 'Cancel', 'キャンセル') }}</button>
    </div>
    <template v-else-if="state && !blocked">
      <UndergroundSeedSummary v-if="rows.length || history.length" :rows="rows" :history="history"
        :sent="seed.sent" :range="range" :pricing="pricing" :loading="phase==='loading'" :duration="duration" />
      <p v-if="done" class="finish" data-ug="seed-done">{{ t('今日派遣已完成。','All teams collected today.', '今日の派遣は完了しました。') }}</p>
      <template v-else>
        <header v-if="!rows.length && !editing" class="heading">
          <strong>{{ t('当前洞窟', 'Current caves', '現在の洞窟') }}</strong>
          <span role="status">{{ tf('今日已派 {n}/10', 'Sent today · {n}/10', {n:state.sent}, '今日の派遣 {n}/10回') }}</span>
        </header>
        <div v-if="!editing && !rows.length" class="bays" :aria-label="t('当前洞窟','Current caves', '現在の洞窟')">
          <div v-for="(key,i) in state.shown" :key="i">
            <b>{{ tf('坑 {n}', 'Bay {n}', {n:i+1}, '枠{n}') }} · {{ trUgTheme(caveNames[key]) }}</b>
            <span><UndergroundTypes :types="caveTypes[key]" /></span>
          </div>
        </div>
        <div v-if="!editing && !state.pending.length && !rows.length" class="actions">
          <button type="button" class="primary" data-ug="seed-run" :disabled="!runWave" @click="$event.detail < 2 && calculate()">
            {{ t('生成推荐','Generate recommendations', 'おすすめを作成') }}
          </button>
          <button v-if="state.last" type="button" data-ug="seed-edit" @click="editBays">{{ t('更正补洞','Correct new caves', '洞窟の入力を訂正') }}</button>
          <span v-if="!runWave" role="alert">{{ t('本页暂不能计算种子结果，可先使用普通模式。', 'Seed results are unavailable here. Use regular mode for now.', 'このページでは現在シードによる計算ができません。通常モードをご利用ください。') }}</span>
        </div>

        <template v-if="rows.length">
          <h3 class="wave">
            <strong>{{ seed.sent?tf('本波 · {n} 队','This wave · {n} teams',{n:rows.length}, '今回は{n}チーム'):
              tf('第 {n} 波 · {m} 队','Wave {n} · {m} teams',{n:history.length+1,m:rows.length}, '第{n}陣 · {m}チーム') }}</strong>
            <small>{{ t('整波预计','Wave estimate', '今回の見込み') }} {{ duration(waveTime(rows)) }}</small>
          </h3>
          <div v-if="!filling && rows.length>1" class="launch" data-ug="seed-order" role="note">
            <div class="instruction">
              <strong>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path fill="currentColor" d="M10.3 3.8a2 2 0 0 1 3.4 0l9 15.1a2 2 0 0 1-1.7 3H3a2 2 0 0 1-1.7-3z"/>
                  <path stroke="var(--order-bg)" stroke-linecap="round" stroke-width="2.4" d="M12 9v5m0 3.5v.1"/>
                </svg>
                {{ t('务必按此顺序出发','Launch in this exact order', '必ずこの順に出発') }}
              </strong>
              <span>{{ t('逐队核对起始层。换序或改起始层都会影响层数和奖励。','Check each starting floor. Changing the order or starting floor can change the outcome.', '各チームの開始階を確認してください。出発順や開始階が変わると、到達階や報酬も変わります。') }}</span>
            </div>
            <ol :aria-label="t('游戏内点击顺序','Launch order in game', 'ゲームでタップする順番')">
              <li v-for="row in rows" :key="row.number" :data-bay="row.slot+1">{{ bay(row) }}</li>
            </ol>
            <span class="parallel">{{ t('依次点击出发，同波并行，无需等待。','Launch back to back. Teams explore together.', '順に出発をタップ。各チームは同時に進むので、帰還を待たずに次を出せます。') }}</span>
          </div>
          <div v-else-if="filling" class="sent-order">
            {{ t('已派出','Sent', '派遣済み') }} · {{ launchOrder(rows.length) }}
          </div>
          <div v-if="phase" class="guest-status" role="status" data-ug="seed-cycle-status">
            <template v-if="phase==='loading'">
              {{ t('正在准备备选借员，可直接派出当前队伍。','Finding guest options. You can send the teams shown now.', 'レンタル候補を準備中です。今の編成のまま出発できます。') }}
            </template>
            <template v-else-if="pricing">
              {{ tf('正在更换坑 {n} 的借员，整波重算完成后再出发。','Changing the guest in Bay {n}. Wait for the whole wave to update before launching.',{n:rows[switching].slot+1}, '枠{n}のレンタルを交代中です。今回の全チームの再計算が終わってから出発してください。') }}
            </template>
            <template v-else-if="phase==='failed'">
              {{ t('备选借员暂不可用，当前队伍仍可派出。','Guest options are unavailable. You can still send the teams shown.', 'レンタル候補を表示できません。今の編成で出発できます。') }}
              <button type="button" data-ug="seed-cycle-retry" @click="prepare">{{ t('重试','Retry', '再試行') }}</button>
            </template>
            <template v-else>{{ t('未能换员，已保留原队伍和收益。','Could not change the guest. The previous teams and rewards are unchanged.', '交代できませんでした。元の編成と報酬を維持しています。') }}</template>
            <button v-if="phase==='loading' || pricing" type="button" data-ug="seed-cycle-cancel" @click="cancelChange">{{ t('取消','Cancel', 'キャンセル') }}</button>
          </div>
          <div class="trips" :aria-busy="pricing">
            <UndergroundSeedTrip v-for="(row,i) in rows" :key="row.number" :row="row" :duration="duration(row.ms)"
              :alternates="menus[i]?.length" :choice="indices[i]" :changing="switching===i" :busy="pricing"
              @next-guest="advance(i)"
              :launch-step="!filling && rows.length>1 ? i+1 : undefined" :sent="!!filling" />
          </div>
          <div v-if="!filling" class="record">
            <button type="button" data-ug="seed-confirm" class="primary" :disabled="pricing" @click="sendWave(rows.length)">
              <template v-if="rows.length>1">
                {{ t('确认已按顺序派出','Confirm I launched in this order', 'この順で派遣したことを確認') }}
                <span class="check-order">{{ launchOrder(rows.length) }}</span>
              </template>
              <template v-else>{{ tf('确认已派出坑 {n} 的队伍','Confirm team sent to Bay {n}',{n:rows[0].slot+1}, '枠{n}のチームを派遣済み') }}</template>
            </button>
            <details v-if="rows.length>1">
              <summary>{{ t('只派了部分队伍','Only sent some teams', '一部のチームだけ派遣した') }}</summary>
              <button v-for="n in rows.length-1" :key="n" type="button" data-ug="seed-partial" :disabled="pricing" @click="sendWave(n)">
                {{ t('记录已派出','Record sent', '派遣を記録') }} · {{ launchOrder(n) }}
              </button>
            </details>
            <button type="button" data-ug="seed-run" @click="calculate()">{{t('重新计算本波','Recalculate wave', '今回の編成を再計算')}}</button>
            <button v-if="state.last" type="button" data-ug="seed-edit" @click="editBays">{{t('更正补洞','Correct new caves', '洞窟の入力を訂正')}}</button>
          </div>
        </template>
        <div v-if="filling || editing" class="return" data-ug="seed-return">
          <template v-if="state.sent < 10">
            <strong>{{ editing ? t('更正上波补洞','Correct last wave’s caves', '前回の洞窟入力を訂正') : t('整波收齐后，按坑号填新洞','After collection, enter new caves by bay', '全チームを回収したら、枠番号に合わせて新しい洞窟を入力') }}</strong>
            <div class="draws">
              <UndergroundCaveSelect v-for="(key,i) in draws" :key="i" :bay="i" :opening="draws" :model-value="key"
                :label="tf('坑 {n}', 'Bay {n}', {n:i+1}, '枠{n}')" :disabled="!changed(i)" :choices="refreshOptions(returning)"
                @update:model-value="draws[i]=$event" />
            </div>
          </template>
          <button type="button" data-ug="seed-collect" class="primary" :disabled="state.sent < 10 && draws.includes('')" @click="proceed">
            {{ state.sent === 10 ? t('末波已收齐，完成今日派遣', 'Last wave collected · Finish day', '最終陣を回収済み · 今日の派遣を完了') :
              editing ? t('按更正后的洞窟重算','Recalculate with corrected caves', '訂正した洞窟で再計算') : t('本波已收齐，计算下一波','Wave collected · Calculate next wave', '全チーム回収済み · 次の陣を計算') }}
          </button>
        </div>
        <details class="correction">
          <summary>{{ t('实际洞窟、顺序或队伍不同？', 'Different caves, order or teams?', '実際の洞窟・順番・編成が違う場合') }}</summary>
          <p>{{ t('只填错新洞且还没派下一波，可更正补洞。若游戏中已派的顺序、队伍、招式或起层不同，请停止使用本次结果。收齐后重新导出并导入 Box，已派次数不会退回。', 'If only the cave entry is wrong, correct it before the next dispatch. If the order, team, moves or starting floor changed in the game, stop using these results. Collect all teams and import a fresh Box. Sent trips still count.', '新しい洞窟の入力だけを間違え、まだ次の陣を派遣していない場合は訂正できます。ゲームで出発順・編成・わざ・開始階のいずれかが違っていた場合は、この結果の使用をやめてください。全チームを回収したらボックスを再度エクスポートし、読み込み直してください。派遣回数は戻りません。') }}</p>
          <button type="button" data-ug="seed-resync" @click="mismatch">{{ t('停用本次结果，准备重新导入','Stop using this import', 'この結果の使用をやめて再読み込みの準備へ') }}</button>
        </details>
      </template>
    </template>
  </section>
</template>

<style scoped src="./UndergroundSeedPanel.css"></style>
