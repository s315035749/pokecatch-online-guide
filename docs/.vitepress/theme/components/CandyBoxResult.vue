<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import TrainingCard from './TrainingCard.vue';
import CandyFactoryPayout from './CandyFactoryPayout.vue';
import CandyRewardLabel, { candyKinds } from './CandyRewardLabel.vue';
import BoxSwitchState from './BoxSwitchState.vue';
import { candyModelVersion } from '../utils/candySimulation.mjs';

const props = defineProps({ report: { type: Object, required: true } });
const { t, tf, typeName, pokeName } = useLocale();
const plan = computed(() => props.report.recommendation);
const receipt = computed(() => plan.value.selected);
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
const num = value => fmt.format(value);
const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format;
const signed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format;
const percent = rate => num(100 * rate) + '%';

// The solver has applied only accepted changes to team. Keep every remaining
// ban, including imported ones, and show the moves the player must re-enable.
const party = computed(() => plan.value.team.map(mon => ({
  mon,
  restore: plan.value.changes.find(change => change.key === mon.key)?.restore
})));
const needsRestore = computed(() => party.value.some(({ restore }) => restore?.length));
const fewerRare = computed(() => plan.value.original?.rare > receipt.value.rare);
const floors = computed(() => {
  const { claims, highest, n } = receipt.value;
  const milestones = claims.filter(row => row.rare || row.floor === 5);
  const lastFull = milestones.findLast(row => row.paid === n);
  const relevant = milestones.filter(row => row === lastFull || row.paid < n).map(row => row.floor);
  if (highest >= 45) relevant.push(48, 49, 50);
  return [...new Set(relevant)].sort((a, b) => a - b);
});
</script>

<template>
  <section class="candy-report" data-candy="result" aria-live="polite"
    :aria-label="t('本次搜索推荐', 'Recommended in this search', '今回のおすすめチーム')">
    <CandyFactoryPayout :candy="receipt" :floors="receipt.mean" :runs="receipt.n">
      <span>{{ tf('模型 v{v}', 'Model v{v}', { v: candyModelVersion }, 'モデル v{v}') }}</span>
      <span class="target">{{ typeName(report.target.type) }} · {{ report.target.date }}</span>
    </CandyFactoryPayout>
    <p v-if="candyModelVersion === '0.6.342'" class="restore-note warning">
      {{ t('此模型未计入 v0.6.401 的能力和招式变化。',
        'This model predates the stat and move changes in v0.6.401.',
        'このモデルには v0.6.401 の能力・わざの変更が反映されていません。') }}
    </p>
    <div v-if="!receipt.rare" class="missing">
      {{ receipt.xl
        ? t('本次没有拿到神奇糖果。首次领取需通过第 10 层。', 'No Rare Candy in these runs. Clear floor 10 for the first payout.',
          '今回はふしぎなアメを獲得できませんでした。最初の獲得は10階クリア時です。')
        : t('本次没有领到糖果。首次领奖需通过第 5 层。', 'No candy in these runs. Clear floor 5 for the first payout.',
          '今回はアメを獲得できませんでした。最初の報酬は5階クリア時にもらえます。') }}
    </div>

    <div class="row-title">
      <b>{{ tf('按此顺序组队 · {n}/6', 'Party order · {n}/6', { n: party.length }, 'この順で編成 · {n}/6匹') }}</b>
      <BoxSwitchState :enabled="report.autoSwitch" />
    </div>
    <div class="party" role="list" :aria-label="t('组队顺序', 'Party order', '編成順')" :style="{ '--size': party.length }">
      <TrainingCard v-for="({ mon, restore }, i) in party" :key="mon.key" role="listitem" compact
        :member="mon" :name="pokeName(mon.id)" :slot-no="i + 1" :restore="restore" />
    </div>

    <p v-if="needsRestore && !fewerRare" class="restore-note">
      {{ t('请按标记恢复招式以使用本方案。恢复效果未逐招验证。',
        'Re-enable the marked moves for this setup. Restores were not tested individually.',
        'この編成では、指定のわざを有効に戻してください。戻した効果はわざごとに検証していません。') }}
    </p>
    <p v-if="plan.invalidOriginal" class="restore-note warning">
      {{ t('无法对比导入设置。请检查每只宝可梦是否保留了可用的攻击招式。',
        'Imported settings could not be compared. Check that each Pokémon has a damaging move enabled.',
        '読み込み時の設定と比較できません。各ポケモンに使える攻撃わざがあるか確認してください。') }}
    </p>
    <p v-if="fewerRare" class="restore-note warning">
      {{ t('本次模拟中，同队沿用导入设置获得的神奇糖果更多。若优先神奇糖果，可保留原设置。',
        'In these runs, this team earned more Rare Candy with the imported moves. Keep those settings if Rare Candy is your priority.',
        '今回は同じチームで読込時の設定のほうがふしぎなアメを多く獲得しました。ふしぎなアメを優先するなら、元の設定のままにしてください。') }}
    </p>
    <details v-if="plan.original" :open="fewerRare">
      <summary>{{ t('同队每趟收益 · 对比导入设置', 'Same team per run vs. imported moves', '同じチームでの1回分の報酬比較') }}</summary>
      <table class="pc-table comparison">
        <thead><tr>
          <th scope="col">{{ t('招式设置', 'Moves', 'わざ設定') }}</th>
          <th v-for="key in candyKinds" :key="key" scope="col"><CandyRewardLabel :kind="key" /></th>
        </tr></thead>
        <tbody>
          <tr><th scope="row">{{ t('导入时', 'Imported', '読込時') }}</th>
            <td v-for="key in candyKinds" :key="key">{{ amount(plan.original[key]) }}</td></tr>
          <tr v-if="plan.gain > 0"><th scope="row">{{ t('招式全开', 'All moves enabled', '全わざ有効時') }}</th>
            <td v-for="key in candyKinds" :key="key">{{ amount(plan.baseline[key]) }}</td></tr>
          <tr><th scope="row">{{ plan.gain > 0 ? t('本方案', 'This setup', 'この編成') : t('本方案（全开）', 'This setup (all enabled)', 'この編成（全わざ有効時）') }}</th>
            <td v-for="key in candyKinds" :key="key">{{ amount(receipt[key]) }}</td></tr>
          <tr class="difference"><th scope="row">{{ t('较导入时', 'Change', '読込時との差') }}</th>
            <td v-for="key in candyKinds" :key="key" :class="{ warning: receipt[key] < plan.original[key] }">{{ signed(receipt[key] - plan.original[key]) }}</td></tr>
        </tbody>
      </table>
    </details>
    <details v-else-if="plan.changes.length">
      <summary>{{ t('每趟收益对比', 'Rewards per run by move setting', 'わざの設定別の報酬比較（1回あたり）') }}</summary>
      <table class="pc-table comparison">
        <thead><tr>
          <th scope="col">{{ t('每趟（颗）', 'Candy', '1回（個）') }}</th>
          <th scope="col">{{ t('招式全开', 'All moves enabled', '全わざ有効時') }}</th>
          <th scope="col">{{ t('本方案', 'This setup', 'この編成') }}</th>
          <th scope="col">{{ t('增量', '+/−', '増減') }}</th>
        </tr></thead>
        <tbody><tr v-for="key in candyKinds" :key="key" :data-change="key">
          <th scope="row"><CandyRewardLabel :kind="key" /></th>
          <td>{{ amount(plan.baseline[key]) }}</td><td>{{ amount(receipt[key]) }}</td>
          <td>{{ signed(plan.delta[key]) }}</td>
        </tr></tbody>
      </table>
    </details>

    <details v-if="floors.length">
      <summary>{{ t('关键层通过率与每趟实收分布', 'Floor clear rates and rewards per run', '主な階のクリア率と1回あたりの報酬分布') }}</summary>
      <div class="reach">
        <div v-for="floor in floors" :key="floor" :data-floor="floor">
          <b>{{ floor }}{{ t(' 层', 'F', '階') }}</b>
          <span class="track" aria-hidden="true"><i :style="{ width: percent(receipt.reach[floor].rate) }" /></span>
          <span>{{ num(receipt.reach[floor].count) }} / {{ num(receipt.n) }} {{ t('场', 'runs', '回') }}</span>
          <strong>{{ percent(receipt.reach[floor].rate) }}</strong>
        </div>
      </div>
      <table class="pc-table">
        <thead><tr>
          <th scope="col">{{ t('末次领奖', 'Last reward', '最終報酬階') }}</th>
          <th scope="col">{{ t('场次', 'Runs', '回数') }}</th>
          <th v-for="key in candyKinds" :key="key" scope="col"><CandyRewardLabel :kind="key" /></th>
        </tr></thead>
        <tbody><tr v-for="out in receipt.outcomes" :key="out.last">
          <th scope="row">{{ out.last ? out.last + t(' 层', 'F', '階') : t('未领奖', 'None', '報酬なし') }}</th>
          <td>{{ num(out.count) }}</td><td v-for="key in candyKinds" :key="key">{{ out[key] }}</td>
        </tr></tbody>
      </table>
    </details>
  </section>
</template>

<style scoped>
.candy-report {
  container: candy-result / inline-size;
  margin-top: 12px; min-width: 0; font-size: 14px;
  font-variant-numeric: tabular-nums; line-height: 1.55;
}
.row-title { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px 12px; }
.candy-report .target { margin-left: auto; font-size: 14px; font-weight: 650; color: var(--accent); }
.missing { margin-bottom: 12px; color: var(--pc-warn); }
.row-title { margin-bottom: 8px; }
.row-title b { font-size: 16px; }
.party {
  display: grid; grid-template-columns: repeat(var(--size), minmax(0, 1fr)); gap: 8px;
  max-width: calc(var(--size) * 190px); margin-bottom: 14px;
}
.candy-report .pc-table :is(th, td) {
  font-size: 13px; padding: 7px 9px; white-space: normal; text-align: right;
  border: 0; border-bottom: 1px solid var(--pc-border); overflow-wrap: anywhere;
}
.candy-report .pc-table th:first-child { text-align: left; }
.candy-report .pc-table td { white-space: nowrap; }
.comparison tr[data-change] td:last-child, .comparison .difference td { font-weight: 650; }
.candy-report .warning { color: var(--pc-warn); }
.candy-report .restore-note { margin: 0 0 12px; font-size: 13px; line-height: 1.55; }
.reach { display: grid; gap: 6px; margin-bottom: 12px; }
.reach > div { display: grid; grid-template-columns: 3.5em 1fr 10em 5em; gap: 10px; align-items: center; text-align: right; }
.reach b { text-align: left; }
.reach strong { color: var(--accent); }
.track { background: var(--pc-border); border-radius: 5px; overflow: hidden; }
.track i { display: block; height: 8px; background: var(--accent); border-radius: 5px; }
.candy-report details { margin: 0; padding: 0; border-top: 1px solid var(--keyline); }
.candy-report summary { cursor: pointer; padding-block: 10px; color: var(--vp-c-brand-1); font-weight: 650; }
.candy-report summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@container candy-result (max-width: 720px) {
  .candy-report .target { margin-left: 0; }
  .party { grid-template-columns: repeat(min(3, var(--size)), minmax(0, 1fr)); gap: 8px 5px; }
  .reach > div { grid-template-columns: 3em 1fr auto 5.5em; gap: 6px; font-size: 13px; }
  .candy-report .pc-table :is(th, td) { font-size: 12px; padding: 6px 4px; }
}
@container candy-result (max-width: 365px) {
  .party { grid-template-columns: repeat(min(2, var(--size)), minmax(0, 1fr)); }
}
@container candy-result (max-width: 300px) {
  .reach > div { grid-template-columns: 3em 1fr 5.5em; font-size: 12px; }
  .track { display: none; }
  .candy-report .pc-table :is(th, td) { padding-inline: 2px; }
  .candy-report .pc-table th { text-wrap: balance; word-break: normal; overflow-wrap: normal; }
  .candy-report .comparison th:last-child { white-space: nowrap; }
}
</style>
