<script setup>
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import PokemonSlot from './PokemonSlot.vue';
import CandyFactoryPayout from './CandyFactoryPayout.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import BoxSwitchState from './BoxSwitchState.vue';

const props = defineProps({ report: { type: Object, required: true } });
const { t, tf, typeName, pokeName } = useLocale();
const plan = computed(() => props.report.recommendation);
const receipt = computed(() => plan.value.selected);
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
const num = value => fmt.format(value);
const signed = value => (value > 0 ? '+' : '') + num(value);
const percent = rate => num(100 * rate) + '%';
const items = computed(() => [
  ['rare', t('神奇糖果', 'Rare Candy')],
  ['xl', t('XL 经验糖', 'XL')],
  ['big', t('特大经验糖', 'Mega XL')]
]);

// The solver has applied only accepted changes to team. Keep every remaining
// ban, including imported ones, and show the moves the player must re-enable.
const party = computed(() => plan.value.team.map(mon => ({
  mon,
  restore: plan.value.changes.find(change => change.key === mon.key)?.restore,
  caption: 'Lv.' + mon.level + ' · R' + mon.rank + (mon.shiny
    ? tf(' · 异色图鉴 +{n}%', ' · Shiny Dex +{n}%', { n: mon.shinyBonus }) : '')
})));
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
    :aria-label="t('本次搜索推荐', 'Recommended in this search')">
    <CandyFactoryPayout :candy="receipt" :floors="receipt.mean" :runs="receipt.n">
      <span class="target">{{ typeName(report.target.type) }} · {{ report.target.date }}</span>
    </CandyFactoryPayout>
    <div v-if="!receipt.rare" class="missing">
      {{ receipt.xl
        ? t('本次没有拿到神奇糖果。首次领取需通过第 10 层。', 'No Rare Candy in these runs. Clear floor 10 for the first payout.')
        : t('本次没有领到糖果。首次领奖需通过第 5 层。', 'No candy in these runs. Clear floor 5 for the first payout.') }}
    </div>

    <div class="row-title">
      <b>{{ tf('按此顺序组队 · {n}/6', 'Party order · {n}/6', { n: party.length }) }}</b>
      <BoxSwitchState :enabled="report.autoSwitch" />
    </div>
    <div class="party" role="list" :aria-label="t('组队顺序', 'Party order')" :style="{ '--size': party.length }">
      <div v-for="({ mon, restore, caption }, i) in party" :key="mon.key" role="listitem">
        <PokemonSlot :id="mon.id" :name="pokeName(mon.id)" :slot-no="i + 1" :shiny="mon.shiny"
          :caption="caption" variant="avatar" size="lg" />
        <BoxMoveSettings :ban="mon.ban" :restore="restore" />
      </div>
    </div>

    <details v-if="plan.changes.length">
      <summary>{{ t('调整招式后的每趟收益变化', 'Effect of move changes per run') }}</summary>
      <table class="pc-table comparison">
        <thead><tr>
          <th scope="col">{{ t('每趟（颗）', 'Candy') }}</th>
          <th scope="col">{{ t('原设置', 'Before') }}</th>
          <th scope="col">{{ t('调整后', 'After') }}</th>
          <th scope="col">{{ t('增量', '+/−') }}</th>
        </tr></thead>
        <tbody><tr v-for="[key, label] in items" :key="key" :data-change="key">
          <th scope="row">{{ label }}</th>
          <td>{{ num(plan.baseline[key]) }}</td><td>{{ num(receipt[key]) }}</td>
          <td>{{ signed(plan.delta[key]) }}</td>
        </tr></tbody>
      </table>
    </details>

    <details v-if="floors.length">
      <summary>{{ t('关键层通过率与每趟实收分布', 'Floor clear rates and rewards per run') }}</summary>
      <div class="reach">
        <div v-for="floor in floors" :key="floor" :data-floor="floor">
          <b>{{ floor }}{{ t(' 层', 'F') }}</b>
          <span class="track" aria-hidden="true"><i :style="{ width: percent(receipt.reach[floor].rate) }" /></span>
          <span>{{ num(receipt.reach[floor].count) }} / {{ num(receipt.n) }} {{ t('场', 'runs') }}</span>
          <strong>{{ percent(receipt.reach[floor].rate) }}</strong>
        </div>
      </div>
      <table class="pc-table">
        <thead><tr>
          <th scope="col">{{ t('末次领奖', 'Last reward') }}</th>
          <th scope="col">{{ t('场次', 'Runs') }}</th>
          <th scope="col">{{ t('神奇', 'Rare') }}</th><th scope="col">XL</th>
          <th scope="col">{{ t('特大', 'Mega XL') }}</th>
        </tr></thead>
        <tbody><tr v-for="out in receipt.outcomes" :key="out.last">
          <th scope="row">{{ out.last ? out.last + t(' 层', 'F') : t('未领奖', 'None') }}</th>
          <td>{{ num(out.count) }}</td><td>{{ out.rare }}</td><td>{{ out.xl }}</td><td>{{ out.big }}</td>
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
.party > div { min-width: 0; }
.party :deep(.ps-avatar-chip) { padding: 16px 4px 8px; text-align: center; }
.party :deep(.ps-avatar-idx) {
  top: 4px; left: 4px; min-width: 20px; line-height: 20px;
  font-size: 13px; color: white; background: var(--ink); border-radius: 4px; opacity: 1;
}
.party :deep(.ps-avatar-dex-badge) { display: none; }
.party :deep(.ps-avatar-name-text), .party :deep(.ps-avatar-cap) { white-space: normal; overflow-wrap: anywhere; }
.party :deep(.ps-avatar-sprite-link:focus-visible) { outline: 2px solid var(--accent); }
.party :deep(.box-move-setting) { max-width: 100%; }
.candy-report .pc-table :is(th, td) {
  font-size: 13px; padding: 7px 9px; white-space: normal; text-align: right;
  border: 0; border-bottom: 1px solid var(--pc-border); overflow-wrap: anywhere;
}
.candy-report .pc-table th:first-child { text-align: left; }
.candy-report .pc-table td { white-space: nowrap; }
.comparison td:last-child { font-weight: 650; }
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
  .reach > div { grid-template-columns: 3em 1fr auto 4.4em; gap: 6px; font-size: 13px; }
  .candy-report .pc-table :is(th, td) { font-size: 12px; padding: 6px 4px; }
}
@container candy-result (max-width: 300px) {
  .party { grid-template-columns: repeat(min(2, var(--size)), minmax(0, 1fr)); }
  .reach > div { grid-template-columns: 3em 1fr 4em; font-size: 12px; }
  .track { display: none; }
  .candy-report .comparison :is(th, td) { padding-inline: 2px; }
  .candy-report .comparison th:not(:first-child) { white-space: nowrap; }
}
</style>
