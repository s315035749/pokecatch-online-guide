<script setup>
import { computed, ref } from 'vue';
import { useLocale } from '../utils/i18n';
import index from '../../data/pokemon-index.json';
import { getTradeDemand, getTradeOfferStages, TRADE_SPECIES } from '../../../../shared/trade-market.mjs';
import TradeMarketPicker from './TradeMarketPicker.vue';

const props = defineProps({ now: Number, fees: { type: Array, required: true }, moods: { type: Object, required: true } });
const { t, tf } = useLocale();
const candidates = TRADE_SPECIES.filter(row => row.shinyAllowed && index[row.id])
  .map(row => ({ ...row, num: index[row.id].num, nameZh: index[row.id].nameZh, nameEn: index[row.id].nameEn }))
  .sort((a, b) => a.num - b.num || a.id - b.id);
const targets = candidates.filter(row => row.canRequest);
const giveId = ref(1);
const wantId = ref(5);
const give = computed(() => candidates.find(row => row.id === giveId.value));
const want = computed(() => targets.find(row => row.id === wantId.value));
function swap() {
  [giveId.value, wantId.value] = [wantId.value, giveId.value];
}
const custom = ref(false);
const ivs = ref([15, 15, 15, 16, 16, 16]);
const stats = computed(() => ['HP', t('攻击', 'Atk'), t('防御', 'Def'), t('特攻', 'Sp. Atk'), t('特防', 'Sp. Def'), t('速度', 'Speed')]);
const validIvs = computed(() => !custom.value || (ivs.value.length === 6 && ivs.value.every(v => Number.isInteger(v) && v >= 0 && v <= 31)));
const invalid = computed(() => {
  if (!give.value || !want.value) return t('找不到这个形态，请重新选择。', 'Form unavailable. Choose another form.');
  if (give.value.tier !== want.value.tier) return t('稀有度不同。请选择同档的宝可梦。', 'Rarity mismatch. Choose two Pokémon of the same tier.');
  if (!validIvs.value) {
    return t('请为六项个体值分别填写 0 至 31 的整数。', 'Enter a whole number from 0 to 31 for each of the six IVs.');
  }
  return '';
});
const pair = computed(() => ({ giveId: giveId.value, wantId: wantId.value, ivs: custom.value ? ivs.value : null }));
const demand = computed(() => invalid.value || props.now === null ? null :
  getTradeDemand({ ...pair.value, postedAtMs: props.now }));
const fee = computed(() => demand.value && props.fees[demand.value.tier]);
// The target list and the selected pair must use the same IVs and market clock.
const rankedTargets = computed(() => {
  if (props.now === null || !give.value || !validIvs.value) return targets;
  return targets.map(row => {
    if (row.tier !== give.value.tier) return row;
    const { rank, key } = getTradeDemand({ ...pair.value, wantId: row.id, postedAtMs: props.now });
    return { ...row, rank, demandLabel: labels.value[key] };
  }).sort((a, b) => (b.rank ?? -1) - (a.rank ?? -1));
});
const roll = ref(0.5);
const schedule = computed(() => {
  if (!demand.value || props.now === null) return null;
  try { return getTradeOfferStages({ ...pair.value, postedAtMs: props.now, jitterRoll: roll.value }); }
  catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return null;
    throw error;
  }
});
// A check can land exactly on the deadline. The guarantee then follows without another wait.
function immediateGuarantee(stage, index) {
  return stage.guaranteed && index > 0 && stage.atMs === schedule.value.stages[index - 1].atMs;
}
const labels = computed(() => ({
  none: t('没人想要', 'No demand'), low: t('需求低', 'Low demand'),
  medium: t('有需求', 'Moderate demand'), high: t('需求高', 'High demand')
}));
const hint = computed(() => ({
  none: t('建议换目标或提高送出方价值。这个组合即使在火爆时段也没有判定机会。', 'Change the target or offer a more valuable Pokémon. Even a booming market gives this pair no checks.'),
  low: t('没有保底。想缩短等待，可提高送出方价值或选择更快的行情。', 'No guarantee. Offer a more valuable Pokémon or post in a faster market to shorten the wait.'),
  medium: t('没有保底。超过第 90 分钟后，单次阈值降至原来的四分之一。', 'No guarantee. After 90 minutes, each threshold drops to a quarter of its usual value.'),
  high: t('最迟在第 120 分钟通过判定，收货时仍需满足额度和目标条件。', 'Guaranteed by minute 120 if quota and delivery requirements are met.')
}));
function elapsed(at) {
  const seconds = Math.round((at - schedule.value.postedAtMs) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
const firstWindow = computed(() => {
  const [a, b] = schedule.value.firstWindowMs.map(elapsed);
  return a === b ? a : `${a}–${b}`;
});
function utcTime(ms) {
  return new Date(ms).toISOString().slice(5, 16).replace('T', ' ') + ' UTC';
}
// After minute 90 the moderate-demand floor becomes 0.225%.
const percent = threshold => `${Number((threshold * 100).toFixed(threshold < .01 ? 3 : 2))}%`;
</script>

<template>
  <section>
    <h2>{{ t('指定异色挂单需求', 'Named Shiny listing demand') }}</h2>
    <div class="pair">
      <TradeMarketPicker v-model="giveId" :options="candidates" :label="t('送出', 'You offer')" />
      <button class="swap" type="button" :disabled="!give?.canRequest || !want" :aria-label="t('互换宝可梦', 'Swap Pokémon')" @click="swap">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M3 7h17l-5-5M21 17H4l5 5" />
        </svg>
      </button>
      <TradeMarketPicker v-model="wantId" :options="rankedTargets" :preferred-tier="give?.tier" :label="t('希望获得', 'You want')" />
    </div>
    <p v-if="give && !give.canRequest">{{ t('这个花纹不能指定为目标，无法互换。', 'This pattern cannot be requested, so the pair cannot be reversed.') }}</p>
    <p v-if="give?.quest || want?.quest" class="warning">{{ t('有一方涉及任务，请先确认任务已解锁。', 'Check quest unlocks for this pair before posting.') }}</p>
    <label class="iv-toggle"><input v-model="custom" type="checkbox" />{{ t('填写送出方个体值', 'Use the offered Pokémon’s IVs') }}</label>
    <div v-if="custom" class="stats">
      <label v-for="(stat, i) in stats" :key="i">{{ stat }}
        <input v-model.number="ivs[i]" class="pc-input" type="number" inputmode="numeric" min="0" max="31" step="1" />
      </label>
    </div>
    <div class="result">
      <div role="status" class="verdict">
        <strong v-if="invalid" class="warning">{{ invalid }}</strong>
        <template v-else-if="demand">
          <strong>{{ labels[demand.key] }}</strong>
          <b v-if="fee" class="upfront">{{ t('挂单预付', 'Upfront fee') }} {{ fee.shiny.toLocaleString('en-US') }} ₽</b>
        </template>
      </div>
      <template v-if="demand">
        <div class="terms">
          <div>
            <span>{{ t('预留异色额度', 'Shiny quota reserved') }}</span>
            <b>{{ tf('{tier} 1 次 / 每日 {limit} 次', '1 {tier} / {limit} daily', { tier: fee.label, limit: fee.limit }) }}</b>
          </div>
          <div v-if="schedule?.firstWindowMs">
            <span>{{ t('现在挂单，首次判定范围（分:秒）', 'Post now · first check window (min:sec)') }}</span>
            <b>{{ firstWindow }}</b>
          </div>
        </div>
        <p>{{ hint[demand.key] }}</p>
        <p v-if="schedule?.firstWindowMs && schedule.firstWindowMs[1] > schedule.cutoffAtMs" class="warning">
          {{ schedule.firstWindowMs[0] > schedule.cutoffAtMs
            ? t('即使首次等待最短，也会错过第 175 分钟的截止时间。请先换组合或等行情变快。', 'Even the shortest wait misses the 175-minute cutoff. Change the pair or wait for a faster market.')
            : t('首次等待若超过 175 分钟，整单将没有判定。', 'A first wait over 175 minutes leaves no chance of a check.') }}
        </p>
        <p v-if="schedule" class="deadline">
          <template v-if="schedule.guaranteedByMs">{{ t('现在发单，符合条件时最迟成交', 'Post now · eligible match by') }} <b>{{ utcTime(schedule.guaranteedByMs) }}</b></template>
          <template v-else>{{ t('现在发单，到期时间', 'Post now · expires') }} <b>{{ utcTime(schedule.expiresAtMs) }}</b></template>
        </p>
        <p class="risk">{{ t('费用按地区倍率 ×1 估算。提前撤单不退费，实际损失以游戏确认框为准。到期未成交退回宝可梦和手续费。', 'Fee assumes a regional multiplier of ×1. Early withdrawal forfeits the fee. Check the exact loss in the game’s confirmation dialog. An unmatched listing returns both the Pokémon and fee at expiry.') }}</p>
      </template>
    </div>
    <template v-if="demand">
      <p class="meta">{{ tf('同等级估算 · 送出价值 {offer} · 目标价值 {request}', 'Same level · Offered value {offer} · Requested value {request}', { offer: demand.giveScore.toFixed(2), request: demand.wantScore.toFixed(2) }) }}
        {{ t('（按 1 级计，未填个体值按中性估算）', '(Lv. 1, neutral IVs unless specified)') }}</p>
      <template v-if="demand.key !== 'none'">
        <template v-if="schedule?.firstWindowMs">
          <details class="timing">
            <summary>{{ t('查看分阶段等待与单次阈值', 'See wait times and individual thresholds') }}</summary>
            <label class="scenario">{{ t('首次等待浮动情景', 'First wait scenario') }}
              <select v-model="roll" class="pc-select">
                <option :value="0">{{ t('最短（低 20%）', 'Shortest (20% less)') }}</option>
                <option :value="0.5">{{ t('无浮动', 'No variation') }}</option>
                <option :value="0.975">{{ t('偏长（高 19%）', 'Longer (19% more)') }}</option>
              </select>
            </label>
            <p>{{ t('每行假设此前都没成交。判定值由挂单编号和判定序号决定，小于该次阈值才成交。阈值不是最终成交率，不能按独立事件累乘。', 'Each row assumes all earlier checks missed. A roll based on the listing ID and check number must fall below that threshold. These are not final odds or independent rolls.') }}</p>
            <div v-if="schedule.stages.length" class="timeline" tabindex="0" role="region" :aria-label="t('判定时间表', 'Check schedule')">
              <table class="pc-table">
                <thead><tr>
                  <th scope="col">{{ t('累计分:秒', 'Min:sec elapsed') }}</th>
                  <th scope="col">{{ t('本段起始行情', 'Market at start of wait') }}</th>
                  <th scope="col">{{ t('单次阈值', 'Threshold') }}</th>
                </tr></thead>
                <tbody>
                  <tr v-for="(stage, index) in schedule.stages" :key="stage.index">
                    <td>{{ immediateGuarantee(stage, index) ? t('同一时刻', 'Same instant') : elapsed(stage.atMs) }}</td>
                    <td>{{ immediateGuarantee(stage, index) ? t('无需再等', 'No extra wait') : moods[stage.marketKey] + ' ×' + stage.speedMultiplier }}</td>
                    <td>
                      <b v-if="immediateGuarantee(stage, index)">{{ t('未命中立即保底', 'Guaranteed if missed') }}</b>
                      <b v-else-if="stage.guaranteed">{{ t('保底', 'Guaranteed') }}</b>
                      <template v-else>{{ percent(stage.threshold) }}</template>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else>{{ t('此情景没有判定机会。未成交仍要等满 180 分钟才退费。', 'No checks in this scenario. The fee is refunded only at expiry after 180 minutes.') }}</p>
            <p>{{ t('首次浮动和挂单编号未知。跨整点不重算当前等待，下一段才按新行情计速。表中时间取整到秒。', 'The actual first variation and listing ID are unknown. Crossing the hour does not restart a wait. The next wait uses the new market. Times round to seconds.') }}</p>
          </details>
        </template>
        <p v-else-if="now !== null" role="alert">{{ t('暂时无法计算等待时间。请检查设备时间。', 'Wait times unavailable. Check the device clock.') }}</p>
      </template>
    </template>
    <p>{{ t('指定异色无需普通色登记。发单前请核对地区联通、任务资格、剩余额度和挂单位。', 'No regular Dex entry is needed for a named Shiny. Check linked regions, quest eligibility, quota and open slots before posting.') }}</p>
  </section>
</template>

<style scoped>
.pair { display: grid; grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1fr); align-items: start; gap: 8px; }
.swap { width: 44px; height: 44px; display: grid; place-items: center; margin: 27px auto 0; border-radius: 50%; color: var(--trade-accent); background: var(--trade-tint); }
.swap:disabled { cursor: not-allowed; opacity: 0.5; }
.swap:not(:disabled):hover { background: var(--trade-accent); color: var(--vp-c-bg); }
.iv-toggle, .verdict, .scenario { display: flex; gap: 4px 10px; align-items: center; flex-wrap: wrap; min-height: 44px; }
.iv-toggle { width: fit-content; cursor: pointer; }
.iv-toggle input { width: 17px; height: 17px; appearance: auto; accent-color: var(--trade-accent); }
.stats { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
.stats .pc-input { width: 100%; min-width: 0; display: block; height: 42px; font-size: var(--pc-fs-lg); }
.result { background: var(--trade-tint); padding: 10px 14px; border-inline-start: 4px solid var(--trade-accent); }
.verdict { min-height: 32px; }
.upfront { margin-inline-start: auto; }
.terms { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; margin-block: 10px; border-block: 1px solid var(--trade-line); padding-block: 10px; }
.terms span, .result .risk { font-size: var(--pc-fs-sm); color: var(--pc-muted); }
.terms b { display: block; font-size: var(--pc-fs-lg); }
.result .risk { margin-bottom: 0; }
.deadline b { white-space: nowrap; }
.result strong { color: var(--trade-accent); font-size: var(--pc-fs-xl); }
.warning, .result .warning { color: var(--pc-warn); font-size: inherit; }
.scenario .pc-select { max-width: 100%; height: 42px; }
.timeline { max-height: 290px; overflow-y: auto; }
.timeline table { display: table; table-layout: fixed; width: 100%; margin: 0; border-collapse: separate; border-spacing: 0; font-size: var(--pc-fs-sm); }
.timeline :is(td,th) { border: none; border-bottom: 1px solid var(--pc-border); text-align: start; padding: 6px; white-space: normal; line-height: 1.45; }
.timeline th { position: sticky; top: 0; background: var(--vp-c-bg-soft); }
.timeline :is(th,td):nth-child(2) { width: 42%; }
@container (max-width: 440px) {
  .timeline .pc-table :is(th,td) { padding: 6px 4px; white-space: normal; overflow-wrap: anywhere; }
  .timeline .pc-table :is(th,td):nth-child(2) { width: 36%; }
}
@container (max-width: 640px) {
  .pair { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .terms { grid-template-columns: 1fr; gap: 4px; margin-block: 6px; padding-block: 6px; }
  .verdict { justify-content: space-between; }
  .upfront { margin-inline-start: 0; }
  .result { padding: 8px 10px; }
  .terms div { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 6px; }
  .terms b { font-size: var(--pc-fs-md); }
  .swap { margin-top: 0; transform: rotate(90deg); }
  .stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
