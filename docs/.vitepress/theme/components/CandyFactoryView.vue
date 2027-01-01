<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import data from '../../data/candy-guide-f43.json';
import { tasteText } from '../utils/teamSimulation.mjs';
import { moveName } from './BoxMoveSettings.vue';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import TrainingCard from './TrainingCard.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { candyGuide, candyModelVersion, candySimulationRequest, historicalGuide, validCandyDate } from '../utils/candySimulation.mjs';
import { useBoxClock } from '../utils/boxTeam/simulation.mjs';
import BoxTeamPanel from './BoxTeamPanel.vue';
import CandyFactoryTypes from './CandyFactoryTypes.vue';
import CandyFactoryPayout from './CandyFactoryPayout.vue';
import CandyBoxSettings from './CandyBoxSettings.vue';
import CandyBoxResult from './CandyBoxResult.vue';
import { rememberFields } from '../utils/boxTeam/session';

const source = ref<'public' | 'box'>('public');
const boxSelection = shallowRef<{revision:number; theme:string; selectedOn?:string}>();
const request = shallowRef<{
  target: { type: string; date: string; fromFloor: number } | null;
  context: Record<string, unknown>;
  night: boolean;
}>();
watch(source, () => { request.value = undefined; });

const { t, tf, pokeName, typeName } = useLocale();
const { trMove } = useDomainI18n();
const moveLabel = (zh: string, en: string) => t(zh, en, trMove(zh));
const results = candyGuide(data);
const selected = ref('grass');
rememberFields('candy', { boxSelection, publicTheme: selected });
const team = computed(() => Object.hasOwn(results, selected.value) ? results[selected.value] : undefined);
const { date: today } = useBoxClock();
const pickedDate = ref<string>();
const date = computed({
  get: () => pickedDate.value ?? today.value,
  set: value => { pickedDate.value = value === today.value ? undefined : value; }
});
const autoSwitch = ref(true);
watch(team, row => { if (row) autoSwitch.value = row.autoSwitch; }, { immediate: true });
const simulation = computed(() => team.value && candySimulationRequest(team.value, {
  date: date.value, autoSwitch: autoSwitch.value
}));
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const checkpoints = computed(() => (team.value.historical ? [50, 70, 90, 110] : [90, 95, 100, 105, 110])
  .filter(floor => Object.hasOwn(team.value.reach, floor)));
const names = computed(() => team.value.team.map(m => pokeName(m.id)));
function flavor(key: string) {
  const labels = {
    atk: t('辣·物攻', 'Spicy Atk', 'からい・こうげき'), spa: t('涩·特攻', 'Dry SpA', 'しぶい・とくこう'), def: t('酸·物防', 'Sour Def', 'すっぱい・ぼうぎょ'),
    spd: t('苦·特防', 'Bitter SpD', 'にがい・とくぼう'), spe: t('甜·速度', 'Sweet Spe', 'あまい・すばやさ')
  };
  return labels[key as keyof typeof labels];
}
const captions = computed(() => team.value.team.map(m => [
  'Lv.' + m.level + ' · R' + m.rank,
  m.shiny ? tf('异色图鉴 +{n}%', 'Shiny Dex +{n}%', { n: m.shinyBonus }, '色違い図鑑 +{n}%') : t('普通色', 'Non-shiny', '通常色'),
  tasteText(m, flavor).replaceAll(' / ', '\n') || t('未开口味', 'No flavor', '味の好み未解放'),
  m.ban.length ? t('禁用 ', 'Disable ', '無効にするわざ ') + m.ban.map(k => moveName(k, moveLabel, typeName)).join(' / ') : ''
].filter(Boolean).join('\n')));
const title = computed(() => tf('{type}属性毕业队', '{type} endgame team', { type: typeName(selected.value) }, '{type}タイプ対策の最終編成'));
const setup = computed(() => [
  t('F1', 'F1', '1階から'), ...(team.value.weather === 'clear' ? [t('晴天', 'Clear', '晴れ')] : []), team.value.night ? t('夜晚', 'Night', '夜') : t('白天', 'Day', '昼'),
  team.value.autoSwitch ? t('自动替换开', 'Auto-switch on', '自動交代オン') : t('自动替换关', 'Auto-switch off', '自動交代オフ'),
  team.value.team.some(m => m.ban.length) ? t('按卡片禁招', 'Disable marked moves', '指定のわざを無効化') : t('招式全开', 'All moves enabled', '全わざ有効')
].join(' · '));
const copyText = computed(() => [
  title.value + ' · ' + setup.value,
  ...names.value.map((name, i) => {
    const m = team.value.team[i];
    const points = m.up ? ' · ' + Object.entries(m.up).map(([k, v]) => flavor(k) + ' ' + v).join(' / ') : '';
    return (i + 1) + '. ' + name + ' · ' + captions.value[i].replaceAll('\n', ' · ') + points;
  })
].join('\n'));

const copyState = ref<'idle' | 'done' | 'error'>('idle');
let timer: ReturnType<typeof setTimeout> | undefined;
function resetCopy() {
  clearTimeout(timer);
  copyState.value = 'idle';
}
watch([selected, source], resetCopy);
onBeforeUnmount(resetCopy);

async function copyTeam() {
  const text = copyText.value;
  const row = team.value;
  resetCopy();
  try {
    await navigator.clipboard.writeText(text);
    if (source.value !== 'public' || row !== team.value) return;
    copyState.value = 'done';
    timer = setTimeout(resetCopy, 1800);
  } catch {
    if (source.value === 'public' && row === team.value) copyState.value = 'error';
  }
}
</script>

<template>
  <BoxTeamPanel class="cf-panel" v-model:source="source" mode="candy" :target="request?.target"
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
    <div v-if="data.gameVersion === '0.6.35'" class="cf-review">
      {{ t('楼层和糖果来自 v0.6.35 实测。v0.6.401 调整了能力和招式，18 队均待复测。',
        'Floors and candy are from v0.6.35. All 18 teams await retesting after the stat and move changes in v0.6.401.',
        '階数とアメは v0.6.35 の実績です。v0.6.401 で能力とわざが変わり、全18チームが再検証待ちです。') }}
    </div>
    <CandyFactoryTypes v-model="selected" :results="results" :historical="historicalGuide(data)" />
    <div v-if="!team" role="status" class="cf-pending">
      {{ tf('{type}属性的毕业队还在验证中。', 'The {type} endgame team is pending verification.', { type: typeName(selected) }, '{type}タイプ対策の最終編成は検証中です。') }}
    </div>
    <template v-else>
      <CandyFactoryPayout :candy="team.daily2" :floors="team.avg" :runs="team.sample.trials"
        :historical="team.historical" :days="team.sample.days">
        <span>v{{ team.sample.version }}<template v-if="team.rewardVersion !== team.sample.version">
          · {{ t('奖励规则', 'Reward rules', '報酬ルール') }} v{{ team.rewardVersion }}</template></span>
      </CandyFactoryPayout>
      <div class="cf-xp">{{ t('每日经验糖合计', 'Exp. Candy per day', 'けいけんアメの総経験値（1日分）') }}
        <strong>{{ fmt.format(team.daily2.xp) }} XP</strong>
        <span v-if="team.sample.version === '0.6.35' && team.ids.includes(289)" class="cf-review">
          {{ t('请假王的攻击、特攻和速度已下调。', 'Slaking now has lower Attack, Sp. Atk and Speed.',
            'ケッキングのこうげき・とくこう・すばやさが下がりました。') }}
        </span>
        <span v-if="team.historical">{{ t('毕业队历史估算，待新版复核', 'Historical endgame estimate · Recheck pending',
          '過去の最終編成に基づく推定値です。現行版での検証待ちです。') }}</span>
        <span v-else-if="selected === 'dragon'">{{ t('30 天里有 9 天两趟都通过了 90 层。', 'Both runs cleared floor 90 on 9 of 30 days.',
          '30日間のうち、2回とも90階をクリアできたのは9日です。') }}</span>
        <span v-else>{{ t('优先神奇糖果，收益接近时看总经验。每日实收会波动。', 'Rare Candy comes first, with XP as a tiebreaker. Daily rewards vary.',
          'ふしぎなアメを優先し、獲得数が近い場合は合計経験値で比較します。獲得数は日によって変わります。') }}</span>
      </div>
      <div class="cf-head">
        <div aria-live="polite" aria-atomic="true">
          <strong class="cf-title">{{ title }}</strong>
          <span class="cf-setup">{{ setup }}</span>
        </div>
        <button type="button" class="pc-btn cf-copy" aria-live="polite" @click="copyTeam">
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path v-if="copyState === 'done'" d="m3 10 5 5 9-10" />
            <g v-else><rect x="7" y="7" width="10" height="11" rx="2" /><path d="M12 4v-1a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v7a1 1 0 0 0 1 1h1" /></g>
          </svg>
          {{ copyState === 'done' ? t('已复制', 'Copied', 'コピーしました') : t('复制队伍', 'Copy team', 'チームをコピー') }}
        </button>
      </div>
      <div v-if="copyState === 'error'" role="alert" class="cf-error">
        {{ t('复制失败，请手动复制 · ', 'Copy failed. Select the team to copy it manually · ',
          'コピーできませんでした。以下を選択してコピーしてください。') }}{{ copyText }}
      </div>
      <div class="cf-lineup" role="list" :aria-label="t('出战顺序', 'Party order', '編成順')">
        <TrainingCard v-for="(m, i) in team.team" :key="i" :member="m" :name="names[i]" :slot-no="i + 1" compact role="listitem">
          <small v-if="m.shiny === false">{{ t('普通色', 'Non-shiny', '通常色') }}</small>
        </TrainingCard>
      </div>
      <div v-if="checkpoints.length" class="cf-reach">
        <b>{{ t('通过率', 'Clear rate', 'クリア率') }}</b>
        <span v-for="floor in checkpoints" :key="floor">
          {{ floor }}{{ t(' 层', 'F', '階') }} <strong>{{ fmt.format(100 * team.reach[floor]) }}%</strong>
        </span>
      </div>
      <div class="cf-sim">
        <template v-if="simulation || !validCandyDate(date)">
          <div class="cf-pool">{{ tf('站点模型 v{v} 按所选日期和卡洛斯通关后的对手池另算单趟。日期或进度不同，对手可能变化。',
            'Site model v{v} simulates a separate run for the date below with the post-Kalos opponent pool. Date and progression affect opponents.',
            { v: candyModelVersion },
            'サイトのモデル v{v} では、指定した日付とカロスリーグ制覇後の対戦相手を使って、1回分を別途計算します。日付や進行状況によって相手が変わります。') }}</div>
          <div v-if="!team.historical && team.sample.version !== candyModelVersion" class="cf-pool">
            {{ tf('带队后可调整配置，结果可能与 v{v} 的原局和实收不同。', 'Edit the team for a new estimate. Results may differ from the v{v} runs and rewards.', { v: team.sample.version },
              'チームを読み込んだ後で設定を変更できます。結果や報酬は v{v} の実測値と異なる場合があります。') }}
            <strong v-if="selected === 'normal' || selected === 'electric'">{{ t('实测这支队伍出现过自动换人差异。', 'Auto-switch choices differed in tests with this team.',
              'このチームでは、実測時とシミュレーションで自動交代の結果が異なるケースがありました。') }}</strong>
          </div>
          <b>{{ team.night ? t('第 1 层起 · 夜晚', 'From floor 1 · Night', '1階から · 夜') : t('第 1 层起 · 白天', 'From floor 1 · Day', '1階から · 昼') }}</b>
          <label class="cf-date">{{ t('巴黎日期', 'Paris date', 'パリの日付') }}
            <input v-model="date" class="pc-input" type="date" required max="9999-12-31" />
          </label>
          <label><input v-model="autoSwitch" type="checkbox" />{{ t('自动替换', 'Auto-switch', '自動交代') }}</label>
          <TeamSimulationLink v-if="simulation" :request="simulation" />
          <span v-else role="status" class="cf-error">{{ t('请选择有效日期。', 'Select a valid date.', '有効な日付を選んでください。') }}</span>
        </template>
        <span v-else role="status" class="cf-error">{{ tf('站点模拟器 v{model} 暂不支持这支队伍的版本或配置，暂不可带队。',
          'Site simulator v{model} does not yet support this build or team configuration. Team import is unavailable.', { model: candyModelVersion },
          'シミュレーター v{model} はこのバージョンまたは編成に未対応のため、チームを読み込めません。') }}</span>
      </div>
      <details class="cf-details">
        <summary>{{ t('每趟收益与通过范围', 'Per-run rewards and clear range', '1回あたりの報酬とクリア階数の範囲') }}</summary>
        <div>{{ tf('每趟平均神奇糖果 {rare} 颗、XL 经验糖 {xl} 颗、特大经验糖 {big} 颗，经验糖合计 {xp} 经验。',
          'Each run averages {rare} Rare Candy, {xl} XL Exp. Candy and {big} Mega XL Exp. Candy for {xp} XP.',
          { rare: fmt.format(team.perRun.rare), xl: fmt.format(team.perRun.xl), big: fmt.format(team.perRun.big), xp: fmt.format(team.perRun.xp) },
          '1回あたりの平均は、ふしぎなアメ{rare}個、けいけんアメXL {xl}個、けいけんアメXXL {big}個です。けいけんアメの合計は{xp} XPです。') }}</div>
        <div>{{ tf('样本最低通过 {min} 层，最高 {max} 层。', 'Clears ranged from {min} to {max} floors.',
          { min: team.min, max: team.max },
          'クリア階数は最低{min}階、最高{max}階でした。') }} · v{{ team.sample.version }} / {{ team.sample.build }}</div>
      </details>
    </template>
  </div>
  <details class="cf-details">
    <summary>{{ t('工厂规则与估算依据', 'Factory rules and estimates', 'アメ工場のルールと計算方法') }}</summary>
    <div>{{ t('通关丰缘联盟后每天可挑战 1 趟，通关卡洛斯联盟后每天 2 趟。两趟可用同一队。',
      'Clear the Hoenn League to unlock one run per day and the Kalos League for two. You can reuse the same team.',
      'ホウエンリーグ制覇後は1日1回、カロスリーグ制覇後は1日2回挑戦できます。2回とも同じチームを使えます。') }}</div>
    <div>{{ t('僵局或达到回合上限时，我方按存活成员的总剩余 HP ÷ 总 HP 上限 × 存活数 ÷ 6 计算。只剩一只且满血时算 16.67%。高于对方全队的剩余 HP 比例才能过层，平局或落后会结束本趟，保留已领奖励。',
      'At a stalemate or the turn limit, your score is the remaining HP of all survivors divided by their total max HP, times the number of survivors divided by six. One survivor at full HP scores 16.67%. You must beat the HP ratio of the opposing team. A tie or loss ends the run and you keep earlier rewards.',
      'こう着状態になるかターン上限に達すると、味方の判定値は「残ったポケモンのHP合計 ÷ その最大HPの合計 × 残った数 ÷ 6」で決まります。残り1匹でHPが満タンなら16.67%です。相手チーム全体の残りHPの割合を上回ればクリアです。同率以下ならそこで挑戦終了となり、獲得済みの報酬は残ります。') }}</div>
    <div>{{ t('双方的电属性宝可梦都免疫麻痹。附带麻痹的攻击仍按属性相性计算伤害。',
      'Electric-type Pokémon on either side cannot be paralyzed. Attacks that can cause paralysis still deal damage based on type matchups.',
      '敵味方とも、でんきタイプのポケモンはまひ状態になりません。まひの追加効果がある攻撃も、ダメージはタイプ相性に応じて計算されます。') }}</div>
    <div>{{ t('每 5 层领奖并回复。第 10、20、30 层各得 5 颗神奇糖果，之后每 20 层再得 5 颗。',
      'Every five floors you collect rewards and heal. You get 5 Rare Candy on floors 10, 20 and 30, then 5 more every 20 floors.',
      '5階ごとに報酬を受け取り、HPなどが回復します。10階・20階・30階でふしぎなアメを5個ずつ、その後は20階ごとに5個ずつもらえます。') }}</div>
    <div>{{ t('通过 48 或 49 层只计至第 45 层的奖励。第 50 层无需战斗，再领 5 颗神奇糖果和 5 颗特大经验糖。',
      'Clearing floor 48 or 49 pays through floor 45. Floor 50 adds 5 Rare Candy and 5 Mega XL Exp. Candy without a battle.',
      '48階や49階までクリアしても、報酬は45階分までです。50階はバトルなしで、ふしぎなアメ5個とけいけんアメXXL 5個が追加されます。') }}</div>
    <div v-if="source === 'public' && team?.historical">{{ t('历史奖励按每趟实际通过的领奖层估算，两趟按单趟均值加倍。',
      'Historical estimates use the reward floors reached in each run. Two-run estimates double the per-run mean.',
      '過去の報酬は各回で実際にクリアした報酬階から推定し、1回分の平均を2倍して2回分を算出しています。') }}</div>
    <div v-if="source === 'public' && team && !team.historical">{{ t('按卡洛斯通关后的对手池，统计离线主题日连续两趟实际领取的糖果。按卡洛斯经验值换算，每颗 XL 经验糖 202,500 经验，每颗特大经验糖 810,000 经验。',
      'Offline theme days use the post-Kalos opponent pool. Counts come from two consecutive runs. Kalos values are 202,500 XP per XL Exp. Candy and 810,000 XP per Mega XL Exp. Candy.',
      'カロスリーグ制覇後の対戦相手を使い、オフラインで同じタイプの日に2回続けて挑戦して受け取ったアメを集計しました。カロス地方では、けいけんアメXLは1個202,500 XP、けいけんアメXXLは1個810,000 XPです。') }}</div>
    <div>{{ t('单打与双打共用同一套组队顺序。关闭自动替换时，单打首发第 1 只，双打首发前 2 只。开启后，游戏会按对手调整上场成员。',
      'Singles and Doubles share the same party order. With auto-switch off, lead with slot 1 in Singles and slots 1–2 in Doubles. With it on, the game picks active Pokémon to match the opponents.',
      'シングルとダブルの編成順は共通です。自動交代がオフなら、シングルは先頭の1匹、ダブルは先頭の2匹が出ます。オンなら相手に合わせて出場するポケモンが選ばれます。') }}</div>
    <div v-if="source === 'box'">{{ t('对手随巴黎日期变化。跨日后请重新核对游戏内的属性主题并生成。',
      'Opponents change at midnight in Paris. Check the type in the game and generate again after the reset.',
      'パリの日付が変わると対戦相手も変わります。ゲーム内で今日のタイプを確認し、もう一度チームを作成してください。') }}</div>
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
.cf-panel :deep(.workspace > .arena) { border-radius: 10px; margin-bottom: 14px; }
.cf-panel :deep(.workspace > .setup) { padding: 0; border: 0; background: transparent; }
.cf-head, .cf-title, .cf-reach, .cf-copy { display: flex; align-items: center; gap: 6px; }
.cf-pending { padding-block: 18px; }
.cf-xp { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin: -8px 0 16px; }
.cf-xp span { color: var(--vp-c-text-2); font-size: 13px; }
.cf-wrap .cf-review { color: var(--pc-warn); font-size: 13px; }
.cf-wrap > .cf-review { margin-bottom: 10px; }
.cf-xp strong { color: var(--accent); }
.cf-wrap :is(button, input):focus-visible, .cf-details summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.cf-head { justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.cf-title { font-size: 17px; }
.cf-setup { display: block; margin-top: 2px; font-weight: 600; }
.cf-lineup { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
.cf-lineup .training-card {
  background: color-mix(in srgb, var(--ps-accent) 7%, var(--pc-surface));
  border: 0; border-bottom: 3px solid color-mix(in srgb, var(--ps-accent) 70%, var(--pc-border));
}
.cf-copy { flex: none; justify-content: center; min-height: 40px; }
.cf-error { white-space: pre-line; margin-bottom: 8px; color: var(--pc-warn); }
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
@container training (max-width: 140px) {
  .cf-lineup:lang(ja) :deep(.training-flavors > span),
  .cf-panel:lang(ja) :deep(.training-flavors > span) {
    max-width: 100%; white-space: normal; font-size: 12px;
  }
}
@container candy (max-width: 750px) {
  .cf-lineup { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container candy (max-width: 365px) {
  .cf-lineup { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container candy (max-width: 660px) {
  .cf-head { align-items: start; gap: 8px; }
  .cf-setup { font-size: 13px; word-break: keep-all; text-wrap: balance; }
  .cf-head:lang(ja) { flex-wrap: wrap; }
  .cf-setup:lang(ja) { word-break: normal; }
  .cf-reach { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; }
  .cf-reach b { grid-column: 1 / -1; }
  .cf-sim b, .cf-date { flex-basis: 100%; }
  .cf-sim .pc-input { height: 40px; font-size: 16px; }
}
</style>
