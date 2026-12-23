<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import data from '../../data/candy-guide.json';
import { candyTier, candySource as source } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import TeamAvatarStrip from './TeamAvatarStrip.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { candySimulationRequest, validCandyDate } from '../utils/candySimulation.mjs';
import { useBoxClock } from '../utils/boxTeam/simulation.mjs';
import BoxTeamPanel from './BoxTeamPanel.vue';
import CandyFactoryPayout from './CandyFactoryPayout.vue';
import CandyBoxSettings from './CandyBoxSettings.vue';
import CandyBoxResult from './CandyBoxResult.vue';
import { rememberFields } from '../utils/boxTeam/session';

onBeforeUnmount(() => { source.value = 'public'; });
const boxSelection = shallowRef<{revision:number; theme:string}>();
const request = shallowRef<{
  target: { type: string; date: string; fromFloor: number } | null;
  context: Record<string, unknown>;
  night: boolean;
}>();
watch(source, () => { request.value = undefined; });

const { t, tf, pokeName, typeName } = useLocale();
const { trFlavor } = useDomainI18n();
const namesById: Record<string, string> = data.names;
const selected = ref('grass');
rememberFields('candy', { boxSelection, publicTheme: selected });
const current = computed(() => data.types.find(row => row.type === selected.value) ?? data.types[0]);
const tier = computed(() => candyTier.value === 'r5' ? 'r5' : 'r0');
const team = computed(() => current.value[tier.value]);

// A new run uses today's Paris opponents unless the player picks another date.
// The published samples used daytime and the game's default auto-switch.
const { date: today } = useBoxClock();
const pickedDate = ref<string>();
const date = computed({
  get: () => pickedDate.value ?? today.value,
  set: value => { pickedDate.value = value === today.value ? undefined : value; }
});
const night = ref(false);
const autoSwitch = ref(true);
const simulation = computed(() => candySimulationRequest(current.value, tier.value, {
  date: date.value, night: night.value, autoSwitch: autoSwitch.value
}));

const sample = computed(() => 'sample' in team.value ? team.value.sample : undefined);
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const checkpoints = [50, 70, 90, 110] as const;
const high = computed(() => tier.value === 'r5');
const names = computed(() => team.value.ids.map(id => pokeName(id, namesById[id])));
const captions = computed(() => high.value
  ? current.value.r5.flavors?.map(flavor => `${trFlavor(flavor)} +20%`)
  : undefined);
const title = computed(() => tf('{type}属性队', '{type} team', { type: typeName(current.value.type, current.value.zh) }));
const setup = computed(() => high.value
  ? t('异色 R5 · 满单味 · 异色图鉴全满', 'Shiny R5 · Max single flavor · Full Shiny Dex')
  : t('普通 R0 · 未开味', 'Non-shiny R0 · No flavor'));

const copyState = ref<'idle' | 'done' | 'error'>('idle');
let timer: ReturnType<typeof setTimeout> | undefined;
function resetCopy() {
  clearTimeout(timer);
  copyState.value = 'idle';
}
watch([selected, candyTier, source], resetCopy);
onBeforeUnmount(resetCopy);

async function copyTeam() {
  const source = team.value;
  const lineup = names.value.map((name, i) => captions.value ? `${name} (${captions.value[i]})` : name);
  resetCopy();
  try {
    await navigator.clipboard.writeText(`${title.value} · Lv.100 · ${setup.value}\n${lineup.join(' / ')}`);
    if (source !== team.value) return;
    copyState.value = 'done';
    timer = setTimeout(resetCopy, 1800);
  } catch {
    if (source === team.value) copyState.value = 'error';
  }
}
</script>

<template>
  <BoxTeamPanel v-model:source="source" mode="candy" :target="request?.target"
    :context="request?.context" :night="request?.night">
    <template #settings="{ box, revision }">
      <CandyBoxSettings :key="revision" :box="box"
        :selection="boxSelection?.revision === revision ? boxSelection : undefined"
        @selection="boxSelection = { ...$event, revision }" @change="request = $event" />
    </template>
    <template #result="{ report }">
      <CandyBoxResult :report="report" />
    </template>
  </BoxTeamPanel>
  <div v-if="source === 'public'" class="cf-wrap">
    <div class="cf-types" role="group" :aria-label="t('选择属性主题', 'Select factory type')">
      <div class="cf-label">
        <b>{{ t('选择属性主题', 'Select factory type') }}</b>
        <span>{{ t('每趟平均通过层数', 'Average floors cleared per run') }}</span>
      </div>
      <div class="cf-type-grid">
        <button v-for="row in data.types" :key="row.type" type="button" class="cf-type-btn"
          :style="{ '--tp-color': row.color }" :aria-pressed="row.type === current.type"
          @click="selected = row.type">
          <span class="cf-type-name">{{ typeName(row.type, row.zh) }}</span>
          <span class="cf-floor">{{ row[tier].avg }}{{ t(' 层', 'F') }}</span>
        </button>
      </div>
    </div>
    <label class="cf-picker">
      {{ t('属性主题', 'Factory type') }}
      <select v-model="selected" class="pc-select">
        <option v-for="row in data.types" :key="row.type" :value="row.type">
          {{ typeName(row.type, row.zh) }} · {{ tf('平均 {n} 层', 'Avg. {n} floors', { n: row[tier].avg }) }}
        </option>
      </select>
    </label>

    <CandyFactoryPayout :candy="team.perRun" :floors="team.avg" :runs="sample?.trials ?? data.trials" historical />
    <div class="cf-head">
      <div aria-live="polite" aria-atomic="true">
        <strong class="cf-title" :style="{ '--tp-color': current.color }">{{ title }}</strong>
        <span class="cf-setup">Lv.100 · {{ setup }}</span>
      </div>
      <button type="button" class="pc-btn cf-copy" aria-live="polite" @click="copyTeam">
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="copyState === 'done'" d="m3 10 5 5 9-10" />
          <g v-else><rect x="7" y="7" width="10" height="11" rx="2" /><path d="M12 4v-1a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v7a1 1 0 0 0 1 1h1" /></g>
        </svg>
        {{ copyState === 'done' ? t('已复制', 'Copied') : t('复制队伍', 'Copy team') }}
      </button>
    </div>
    <div v-if="copyState === 'error'" role="alert" class="cf-error">
      {{ t('复制失败，请手动复制 · ', 'Copy failed. Select the team to copy it manually · ') }}{{ names.join(' / ') }}
    </div>
    <TeamAvatarStrip
      :ids="team.ids"
      :names="names"
      :captions="captions"
      :shinies="team.ids.map(() => high)"
      show-order
      size="lg"
    />
    <div class="cf-reach">
      <b>{{ t('通过率', 'Clear rate') }}</b>
      <span v-for="floor in checkpoints" :key="floor">
        {{ floor }}{{ t(' 层', 'F') }} <strong>{{ fmt.format(100 * team.reach[floor]) }}%</strong>
      </span>
    </div>
    <div class="cf-sim">
      <div class="cf-pool">{{ t('模拟按通关卡洛斯联盟后的对手池计算。进度较早时，同一天的对手也可能不同。',
        'The simulation uses the opponent pool after the Kalos League. Earlier in the game, you may face different opponents on the same day.') }}</div>
      <b>{{ t('从第 1 层模拟', 'Simulate from floor 1') }}</b>
      <label class="cf-date">{{ t('巴黎日期', 'Paris date') }}
        <input v-model="date" class="pc-input" type="date" required max="9999-12-31" />
      </label>
      <label><input v-model="night" type="checkbox" />{{ t('夜晚', 'Night') }}</label>
      <label><input v-model="autoSwitch" type="checkbox" />{{ t('自动替换', 'Auto-switch') }}</label>
      <TeamSimulationLink v-if="simulation" :request="simulation" />
      <span v-else role="status" class="cf-error">{{ !validCandyDate(date)
        ? t('请选择有效日期。', 'Select a valid date.')
        : t('这支队伍的口味资料不完整，暂时无法导入。', 'Missing flavor data. This team cannot be imported.') }}</span>
    </div>
    <details class="cf-details">
      <summary>{{ t('两趟合计与经验换算', 'Two-run totals and XP') }}</summary>
      <div>{{ tf('通关卡洛斯联盟后，每天两趟预计共得神奇糖果 {rare} 颗、XL 经验糖 {xl} 颗、特大经验糖 {big} 颗。',
        'After clearing the Kalos League, two runs with this team yield an estimated {rare} Rare Candy, {xl} XL Exp. Candy and {big} Mega XL Exp. Candy per day.',
        { rare: fmt.format(team.daily2.rare), xl: fmt.format(team.daily2.xl), big: fmt.format(team.daily2.big) }) }}</div>
      <div>{{ tf('经验糖折合每趟 {one} 经验，两趟 {two} 经验。', 'Exp. Candy gives {one} XP per run or {two} XP over two runs.',
        { one: fmt.format(team.perRun.xp), two: fmt.format(team.daily2.xp) }) }}</div>
    </details>
  </div>
  <details class="cf-details">
    <summary>{{ t('工厂规则与估算依据', 'Factory rules and estimates') }}</summary>
    <div>{{ t('通关丰缘联盟后每天可挑战 1 趟，通关卡洛斯联盟后每天 2 趟。两趟可用同一队。',
      'Clear the Hoenn League to unlock one run per day and the Kalos League for two. You can reuse the same team.') }}</div>
    <div>{{ t('僵局或达到回合上限时，我方按存活成员的总剩余 HP ÷ 总 HP 上限 × 存活数 ÷ 6 计算。只剩一只且满血时算 16.67%。高于对方全队的剩余 HP 比例才能过层，平局或落后会结束本趟，保留已领奖励。',
      'At a stalemate or the turn limit, your score is the remaining HP of all survivors divided by their total max HP, times the number of survivors divided by six. One survivor at full HP scores 16.67%. You must beat the HP ratio of the opposing team. A tie or loss ends the run and you keep earlier rewards.') }}</div>
    <div>{{ t('双方的电属性宝可梦都免疫麻痹。附带麻痹的攻击仍按属性相性计算伤害。',
      'Electric-type Pokémon on either side cannot be paralyzed. Attacks that can cause paralysis still deal damage based on type matchups.') }}</div>
    <div>{{ t('每 5 层领奖并回复。第 10、20、30 层各得 5 颗神奇糖果，之后每 20 层再得 5 颗。',
      'Every five floors you collect rewards and heal. You get 5 Rare Candy on floors 10, 20 and 30, then 5 more every 20 floors.') }}</div>
    <div>{{ t('通过 48 或 49 层只计至第 45 层的奖励。第 50 层无需战斗，再领 5 颗神奇糖果和 5 颗特大经验糖。',
      'Clearing floor 48 or 49 pays through floor 45. Floor 50 adds 5 Rare Candy and 5 Mega XL Exp. Candy without a battle.') }}</div>
    <template v-if="source === 'public'">
      <div>{{ t('模拟使用所选巴黎日期的对手，默认白天、开启自动替换，不禁用招式。调整模拟条件不会改变上方的历史估算。',
        'The simulation uses opponents for the selected Paris date. It defaults to daytime, auto-switch on and no disabled moves. Changing these settings leaves the historical estimates above unchanged.') }}</div>
      <div>{{ tf('这支队伍的历史样本通过了 {min} 至 {max} 层。', 'This team cleared {min} to {max} floors in the historical sample.', { min: team.min, max: team.max }) }}</div>
      <div v-if="sample">{{ tf('按 v{version} 中每场实际通过的层数计算。', 'Based on the floors cleared in each v{version} run.',
        { version: sample.version }) }} · {{ sample.build }}</div>
      <div v-else>{{ tf('层数与通过率来自 v{sample}，实收按历史领奖层分布和 v{reward} 规则估算。',
        'Floors and clear rates come from v{sample}. Candy estimates use the historical reward floors and v{reward} rewards.',
        { sample: data.sampleVersion, reward: data.rewardVersion }) }} · {{ data.rewardBuild }}</div>
    </template>
    <template v-else>
      <div>{{ t('单打与双打共用同一套组队顺序。开启自动替换时，游戏会按对手调整上场成员。',
        'Singles and Doubles use the same party order. With auto-switch on, the game picks active Pokémon to match the opponents.') }}</div>
      <div>{{ t('对手随巴黎日期变化。跨日后请重新核对游戏内的属性主题并生成。',
        'Opponents change at midnight in Paris. Check the type in the game and generate again after the reset.') }}</div>
    </template>
  </details>
</template>

<style scoped>
.cf-wrap {
  container: candy / inline-size;
  min-width: 0;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
}
.cf-head, .cf-label, .cf-title, .cf-reach, .cf-copy, .cf-type-btn, .cf-type-name {
  display: flex; align-items: center; gap: 6px;
}
.cf-label { gap: 12px; align-items: baseline; margin-bottom: 7px; }
.cf-label span, .cf-floor { color: var(--vp-c-text-2); font-size: 13px; }
.cf-label b { font-size: 16px; }
.cf-type-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; margin-bottom: 16px; }
.cf-type-btn {
  justify-content: space-between; min-height: 38px; padding: 4px 9px;
  border: 1px solid var(--keyline); border-radius: 6px; background: var(--pc-surface);
}
.cf-type-name { font-weight: 600; }
.cf-type-name::before, .cf-title::before {
  content: ''; width: 10px; height: 10px; border-radius: 50%;
  background: var(--tp-color); box-shadow: inset 0 0 0 1px #0002;
}
.cf-type-btn:hover, .cf-type-btn[aria-pressed="true"] { border-color: var(--accent); }
.cf-type-btn[aria-pressed="true"] { background: var(--tint); box-shadow: inset 0 0 0 1px var(--accent); }
.cf-type-btn[aria-pressed="true"] .cf-floor { color: var(--accent); font-weight: 700; }
.cf-wrap :is(button, select, input):focus-visible, .cf-details summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.cf-picker { display: none; }
.cf-head { justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.cf-title { font-size: 17px; }
.cf-setup { display: block; margin-top: 2px; font-weight: 600; }
.cf-copy { flex: none; justify-content: center; min-height: 40px; }
.cf-error { margin-bottom: 8px; color: var(--pc-warn); }
.cf-reach { flex-wrap: wrap; gap: 5px 20px; padding: 12px 0; }
.cf-reach span { color: var(--vp-c-text-2); white-space: nowrap; }
.cf-reach strong { color: var(--vp-c-text-1); margin-left: 3px; }
.cf-sim {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px;
  padding-block: 12px; border-top: 1px solid var(--keyline);
}
.cf-pool { flex-basis: 100%; color: var(--vp-c-text-2); }
.cf-sim label { display: flex; align-items: center; gap: 6px; min-height: 40px; cursor: pointer; }
.cf-sim .pc-input { flex: auto; min-width: 0; width: 148px; padding-inline: 8px; font: inherit; }
.cf-sim input[type="checkbox"] { width: 16px; height: 16px; accent-color: var(--accent); }
.cf-details { margin: 0; padding: 0; border-top: 1px solid var(--keyline); font-size: 14px; line-height: 1.6; }
.cf-details summary { cursor: pointer; color: var(--accent); font-weight: 650; padding-block: 10px; }
.cf-details div { margin-bottom: 8px; }
@container candy (max-width: 930px) {
  .cf-type-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container candy (max-width: 660px) {
  .cf-types { display: none; }
  .cf-picker { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 10px; font-weight: 650; }
  .cf-picker select { width: 100%; min-width: 0; min-height: 42px; font: inherit; }
  .cf-head { align-items: start; gap: 8px; }
  .cf-setup { font-size: 13px; word-break: keep-all; text-wrap: balance; }
  .cf-reach { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; }
  .cf-reach b { grid-column: 1 / -1; }
  .cf-sim b, .cf-date { flex-basis: 100%; }
  .cf-sim .pc-input { height: 40px; font-size: 16px; }
}
@container candy (max-width: 345px) {
  .cf-picker { grid-template-columns: 1fr; gap: 5px; }
}
</style>
