<script setup>
import { computed, nextTick, ref } from 'vue';
import { useLocale } from '../utils/i18n';
import { caveNames, caveNamesEn, caveTypes } from '../utils/undergroundThemes.mjs';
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
const { state, seed, rows, draws, filling, editing, running, progress, error, blocked,
  calculate, cancel, mismatch, sendWave, history, range, editBays, collect, cycle } = useSeedWave(props);
const { menus, indices, phase, switching, advance, cancelChange, prepare } = cycle;
const pricing = computed(() => switching.value >= 0);
const panel = ref(null);
const done = computed(() => state.value?.sent === 10 && !state.value.pending.length);
const bay = row=>tf('坑 {n}','Bay {n}',{n:row.slot+1});
const launchOrder = count=>rows.value.slice(0,count).map(bay).join(' → ');
const returning = computed(() => editing.value ? state.value.last : state.value);
const changed = i => returning.value.pending.some(row => row.slot === i);
const issue = computed(() => {
  switch (blocked.value || error.value) {
    case 'IMPORT': return t('无法核对今日四坑数据。请在游戏中收齐队伍，用新版书签重新导出并导入 Box。', 'Could not verify today’s bays. Collect all teams, export with the latest bookmark and import the new Box.');
    case 'EXPIRED': return t('游戏已跨日。请重新导出并导入今天的 Box。', 'The game day changed. Export and import today’s Box again.');
    case 'STALE': return t('派遣进度已变。请在游戏中收齐队伍，重新导出并导入 Box。', 'Dispatch progress changed. Collect your teams, then export and import a fresh Box.');
    case 'STORAGE': return t('无法核对本机派遣记录。请允许浏览器存储并重新导入。', 'Dispatch history is unavailable. Allow site storage and import a fresh Box.');
    case 'EMPTY': return t('没有可派的队伍。请检查空闲成员和借位设置。', 'No teams available. Check idle Pokémon and guest settings.');
    case 'DRAW': return t('新洞与游戏刷新规则不符，请按坑号重新核对。', 'These caves cannot appear together. Check each bay against the game.');
    case 'LIMIT': return t('本波会使累计行程达到或超过 24 小时，无法继续。', 'This wave would reach or exceed the 24-hour trip limit.');
    case 'OCCUPIED': return t('队伍里有已派或被占用的成员。请核对当前 Box。', 'A team includes a busy or previously sent Pokémon. Check your Box.');
    case 'GUEST': return t('借员或亲密度与当前设置不符，请核对后重算。', 'Guest availability or friendship changed. Check the settings and recalculate.');
    case 'MISMATCH': return t('出发顺序、洞窟或队伍与当前进度不符。请核对补洞，或收齐后重新导入。', 'Trip order, caves or teams do not match. Check the new caves or reimport after collection.');
    case 'FAILED': return t('本波未算出结果。可重试，或收齐后重新导入 Box。', 'This wave could not be calculated. Retry or reimport after collection.');
    default: return '';
  }
});
function duration(ms) {
  const seconds = Math.ceil(ms / 1000);
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
  return [h && h + t('时','h'), (m || h && s) && String(m).padStart(h?2:1,'0') + t('分','m'), (s || !m && !h) && s + t('秒','s')].filter(Boolean).join(t('', ' '));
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
  <section ref="panel" class="seed-panel" data-ug="seed" tabindex="-1" :aria-label="t('种子模式', 'Seed mode')">
    <p v-if="issue" role="alert" class="warning">{{ issue }}</p>
    <template v-if="state && !blocked">
      <UndergroundSeedSummary v-if="rows.length || history.length" :rows="rows" :history="history"
        :sent="seed.sent" :range="range" :pricing="pricing" :loading="phase==='loading'" :duration="duration" />
      <p v-if="done" class="finish" data-ug="seed-done">{{ t('今日派遣已完成。','All teams collected today.') }}</p>
      <template v-else>
        <header v-if="!rows.length && !editing" class="heading">
          <strong>{{ t('当前洞窟', 'Current caves') }}</strong>
          <span role="status">{{ tf('今日已派 {n}/10', 'Sent today · {n}/10', {n:state.sent}) }}</span>
        </header>
        <div v-if="!editing && !rows.length" class="bays" :aria-label="t('当前洞窟','Current caves')">
          <div v-for="(key,i) in state.shown" :key="i">
            <b>{{ tf('坑 {n}', 'Bay {n}', {n:i+1}) }} · {{ t(caveNames,caveNamesEn)[key] }}</b>
            <span><UndergroundTypes :types="caveTypes[key]" /></span>
          </div>
        </div>
        <div v-if="running" class="working" role="status">
          <span>{{ t('正在计算本波', 'Calculating this wave') }}
            <template v-if="progress">{{ progress.done }} / {{ progress.total }}</template>
          </span>
          <progress v-if="progress" :value="progress.done" :max="progress.total" :aria-label="t('已完成','Completed')" />
          <button type="button" data-ug="seed-cancel" @click="cancel">{{ t('取消', 'Cancel') }}</button>
        </div>
        <div v-else-if="!editing && !state.pending.length && !rows.length" class="actions">
          <button type="button" class="primary" data-ug="seed-run" :disabled="!runWave" @click="$event.detail < 2 && calculate()">
            {{ t('生成推荐','Generate recommendations') }}
          </button>
          <button v-if="state.last" type="button" data-ug="seed-edit" @click="editBays">{{ t('更正补洞','Correct new caves') }}</button>
          <span v-if="!runWave" role="alert">{{ t('本页暂不能计算种子结果，可先使用普通模式。', 'Seed results are unavailable here. Use regular mode for now.') }}</span>
        </div>

        <template v-if="rows.length">
          <h3 class="wave">
            <strong>{{ seed.sent?tf('本波 · {n} 队','This wave · {n} teams',{n:rows.length}):
              tf('第 {n} 波 · {m} 队','Wave {n} · {m} teams',{n:history.length+1,m:rows.length}) }}</strong>
            <small>{{ t('整波预计','Wave estimate') }} {{ duration(waveTime(rows)) }}</small>
          </h3>
          <div v-if="!filling && rows.length>1" class="launch" data-ug="seed-order" role="note">
            <div class="instruction">
              <strong>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path fill="currentColor" d="M10.3 3.8a2 2 0 0 1 3.4 0l9 15.1a2 2 0 0 1-1.7 3H3a2 2 0 0 1-1.7-3z"/>
                  <path stroke="var(--order-bg)" stroke-linecap="round" stroke-width="2.4" d="M12 9v5m0 3.5v.1"/>
                </svg>
                {{ t('务必按此顺序出发','Launch in this exact order') }}
              </strong>
              <span>{{ t('换序会改变种子，层数和奖励可能不同。','Changing the order can change the seeds, floors and rewards.') }}</span>
            </div>
            <ol :aria-label="t('游戏内点击顺序','Launch order in game')">
              <li v-for="row in rows" :key="row.number" :data-bay="row.slot+1">{{ bay(row) }}</li>
            </ol>
            <span class="parallel">{{ t('依次点击出发，同波并行，无需等待。','Launch back to back. Teams explore together.') }}</span>
          </div>
          <div v-else-if="filling" class="sent-order">
            {{ t('已派出','Sent') }} · {{ launchOrder(rows.length) }}
          </div>
          <div v-if="phase" class="guest-status" role="status" data-ug="seed-cycle-status">
            <template v-if="phase==='loading'">
              {{ t('正在准备备选借员，可直接派出当前队伍。','Finding guest options. You can send the teams shown now.') }}
            </template>
            <template v-else-if="pricing">
              {{ tf('正在更换坑 {n} 的借员，整波重算完成后再出发。','Changing the guest in Bay {n}. Wait for the whole wave to update before launching.',{n:rows[switching].slot+1}) }}
            </template>
            <template v-else-if="phase==='failed'">
              {{ t('备选借员暂不可用，当前队伍仍可派出。','Guest options are unavailable. You can still send the teams shown.') }}
              <button type="button" data-ug="seed-cycle-retry" @click="prepare">{{ t('重试','Retry') }}</button>
            </template>
            <template v-else>{{ t('未能换员，已保留原队伍和收益。','Could not change the guest. The previous teams and rewards are unchanged.') }}</template>
            <button v-if="phase==='loading' || pricing" type="button" data-ug="seed-cycle-cancel" @click="cancelChange">{{ t('取消','Cancel') }}</button>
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
                {{ t('确认已按顺序派出','Confirm I launched in this order') }}
                <span class="check-order">{{ launchOrder(rows.length) }}</span>
              </template>
              <template v-else>{{ tf('确认已派出坑 {n} 的队伍','Confirm team sent to Bay {n}',{n:rows[0].slot+1}) }}</template>
            </button>
            <details v-if="rows.length>1">
              <summary>{{ t('只派了部分队伍','Only sent some teams') }}</summary>
              <button v-for="n in rows.length-1" :key="n" type="button" data-ug="seed-partial" :disabled="pricing" @click="sendWave(n)">
                {{ t('记录已派出','Record sent') }} · {{ launchOrder(n) }}
              </button>
            </details>
            <button type="button" data-ug="seed-run" @click="calculate()">{{t('重新计算本波','Recalculate wave')}}</button>
            <button v-if="state.last" type="button" data-ug="seed-edit" @click="editBays">{{t('更正补洞','Correct new caves')}}</button>
          </div>
        </template>
        <div v-if="filling || editing" class="return" data-ug="seed-return">
          <template v-if="state.sent < 10">
            <strong>{{ editing ? t('更正上波补洞','Correct last wave’s caves') : t('整波收齐后，按坑号填新洞','After collection, enter new caves by bay') }}</strong>
            <div class="draws">
              <UndergroundCaveSelect v-for="(key,i) in draws" :key="i" :bay="i" :opening="draws" :model-value="key"
                :label="tf('坑 {n}', 'Bay {n}', {n:i+1})" :disabled="!changed(i)" :choices="refreshOptions(returning)"
                @update:model-value="draws[i]=$event" />
            </div>
          </template>
          <button type="button" data-ug="seed-collect" class="primary" :disabled="state.sent < 10 && draws.includes('')" @click="proceed">
            {{ state.sent === 10 ? t('末波已收齐，完成今日派遣', 'Last wave collected · Finish day') :
              editing ? t('按更正后的洞窟重算','Recalculate with corrected caves') : t('本波已收齐，计算下一波','Wave collected · Calculate next wave') }}
          </button>
        </div>
        <details class="correction">
          <summary>{{ t('实际洞窟、顺序或队伍不同？', 'Different caves, order or teams?') }}</summary>
          <p>{{ t('只填错新洞且还没派下一波，可更正补洞。若游戏中已派的顺序、队伍、招式或起层不同，请停止使用本次结果。收齐后重新导出并导入 Box，已派次数不会退回。', 'If only the cave entry is wrong, correct it before the next dispatch. If the order, team, moves or starting floor changed in the game, stop using these results. Collect all teams and import a fresh Box. Sent trips still count.') }}</p>
          <button type="button" data-ug="seed-resync" @click="mismatch">{{ t('停用本次结果，准备重新导入','Stop using this import') }}</button>
        </details>
      </template>
    </template>
  </section>
</template>

<style scoped src="./UndergroundSeedPanel.css"></style>
