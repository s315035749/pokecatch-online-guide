<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import data from '../../data/candy-guide.json';
import { candyTier } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import TeamAvatarStrip from './TeamAvatarStrip.vue';

const { t, tf, pokeName, typeName } = useLocale();
const { trFlavor } = useDomainI18n();
const namesById: Record<string, string> = data.names;
const selected = ref('grass');
const current = computed(() => data.types.find(row => row.type === selected.value) ?? data.types[0]);
const tier = computed(() => candyTier.value === 'r5' ? 'r5' : 'r0');
const team = computed(() => current.value[tier.value]);
const sample = computed(() => 'sample' in team.value ? team.value.sample : undefined);
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const checkpoints = [50, 70, 90, 110] as const;
const periods = computed(() => [
  { label: t('单次', 'Per run'), value: team.value.perRun },
  { label: t('每天 2 次', 'Two runs'), value: team.value.daily2 }
]);
const high = computed(() => candyTier.value === 'r5');
const names = computed(() => team.value.ids.map(id => pokeName(id, namesById[id])));
const captions = computed(() => high.value
  ? current.value.r5.flavors.map(flavor => `${trFlavor(flavor)} +20%`)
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
watch([selected, candyTier], resetCopy);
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
  <div class="cf-wrap">
    <div class="cf-head">
      <div aria-live="polite" aria-atomic="true">
        <strong class="cf-title">{{ title }}</strong>
        <span class="cf-setup">Lv.100 · {{ setup }}</span>
      </div>
      <button type="button" class="pc-btn cf-copy" aria-live="polite" @click="copyTeam">
        <span :class="copyState === 'done' ? 'vpi-check' : 'vpi-copy'" aria-hidden="true" />
        {{ copyState === 'done' ? t('已复制', 'Copied') : t('复制队伍', 'Copy team') }}
      </button>
    </div>
    <div v-if="copyState === 'error'" role="alert" class="cf-error">
      {{ t('复制失败，请手动复制：', 'Could not copy. Copy manually: ') }}{{ names.join(' / ') }}
    </div>
    <TeamAvatarStrip
      :ids="team.ids"
      :names="names"
      :captions="captions"
      :shinies="team.ids.map(() => high)"
      show-order
      size="lg"
    />
    <div class="cf-result" aria-live="polite">
      <strong>{{ tf('平均 {avg} 层', 'Avg. {avg}F', { avg: team.avg }) }}</strong>
      <span>{{ tf('{min} 至 {max} 层', '{min} to {max}F', { min: team.min, max: team.max }) }}</span>
      <span v-for="floor in checkpoints" :key="floor">{{ floor }}F · {{ fmt.format(100 * team.reach[floor]) }}%</span>
    </div>
    <table class="cf-payouts">
      <thead><tr><th scope="col">{{ t('预计收益', 'Expected') }}</th>
        <th v-for="row in periods" :key="row.label" scope="col">{{ row.label }}</th>
      </tr></thead>
      <tbody>
        <tr><th scope="row">{{ t('神奇糖果', 'Rare Candy') }}</th>
          <td v-for="row in periods" :key="row.label">{{ fmt.format(row.value.rare) }}</td></tr>
        <tr><th scope="row">{{ t('XL 经验糖', 'XL') }}</th>
          <td v-for="row in periods" :key="row.label">{{ fmt.format(row.value.xl) }}</td></tr>
        <tr><th scope="row">{{ t('特大经验糖', 'Mega XL') }}</th>
          <td v-for="row in periods" :key="row.label">{{ fmt.format(row.value.big) }}</td></tr>
        <tr><th scope="row">{{ t('等效经验', 'Total XP') }}</th>
          <td v-for="row in periods" :key="row.label">{{ fmt.format(row.value.xp) }}</td></tr>
      </tbody>
    </table>
    <p class="cf-rule">{{ t('通关卡洛斯联盟前每天 1 次，通关后每天 2 次。两次可用同一队，表中已合计。',
      'One run per day before clearing the Kalos League, two after. Both runs can use the same team. The last column includes both runs.') }}</p>
    <div class="cf-type-grid" role="group" :aria-label="t('选择属性', 'Select type')">
      <button v-for="row in data.types" :key="row.type" type="button" class="cf-type-btn"
        :style="{ '--tp-color': row.color }" :aria-pressed="row.type === current.type"
        @click="selected = row.type">
        <span class="cf-type-name">{{ typeName(row.type, row.zh) }}</span>
        <span class="cf-floor">{{ row[tier].avg }}F</span>
      </button>
    </div>
    <div class="cf-note">
      <div>{{ t('第 10、20、30 层各得 5 颗神奇糖果，之后每 20 层再得 5 颗，每日不限。两次都通关 100 层共得 60 颗。',
        'Earn 5 Rare Candy at floors 10, 20 and 30, then 5 every 20 floors. No daily cap. Two 100-floor clears give 60 in total.') }}</div>
      <div v-if="sample">{{ tf('v{version} 独立验证 {n} 场，按每场通关层数计算收益。',
        'Based on {n} independent runs in v{version}. Rewards use the floors cleared in each run.',
        { version: sample.version, n: sample.trials }) }} · {{ sample.build }}</div>
      <div v-else>{{ tf('沿用 v{sample} 核心池阵容，每队 {n} 场。层数和达成率来自旧样本，按每 5 层的通关分布和 v{reward} 规则估算收益，未重新排名。',
        'Original v{sample} teams, {n} runs each. Floors and clear rates are historical. Rewards use the v{reward} rules and the reconstructed 5-floor distribution. Teams were not reranked.',
        { sample: data.sampleVersion, n: data.trials, reward: data.rewardVersion }) }} · {{ data.rewardBuild }}</div>
    </div>
  </div>
</template>

<style scoped>
.cf-wrap {
  container: candy / inline-size;
  min-width: 0;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
}
.cf-head, .cf-result, .cf-copy, .cf-type-btn, .cf-type-name {
  display: flex;
  align-items: center;
  gap: 6px;
}
.cf-head { justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.cf-title, .cf-result strong { font-size: 17px; }
.cf-setup, .cf-note, .cf-floor { color: var(--vp-c-text-2); font-size: 13px; }
.cf-setup { display: block; }
.cf-copy { flex: none; justify-content: center; min-height: 38px; }
.cf-error { margin-bottom: 8px; color: var(--pc-warn); }
.cf-result { flex-wrap: wrap; gap: 4px 16px; padding: 12px 0; border-bottom: 1px solid var(--keyline); }
.cf-result strong { color: var(--accent); }
.cf-result > * { white-space: nowrap; }
.cf-payouts { display: table; width: 100%; margin: 8px 0; border-collapse: collapse; }
.cf-payouts :is(th, td) { padding: 5px 8px; text-align: right; }
.cf-payouts th:first-child { text-align: left; }
.cf-payouts tbody tr:first-child td { color: var(--accent); font-weight: 700; }
.cf-rule { font-size: 14px; line-height: 1.6; margin: 8px 0; }
.cf-note > div + div { margin-top: 6px; }
@container candy (max-width: 440px) {
  .cf-payouts :is(th, td) { padding: 4px 2px; font-size: 12px; }
}
.cf-type-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; margin: 16px 0 10px; }
.cf-type-btn {
  justify-content: space-between;
  min-height: 44px;
  padding: 6px 9px;
  border: 1px solid var(--keyline);
  border-radius: 5px;
  background: var(--pc-surface);
}
.cf-type-name { font-weight: 600; }
.cf-type-name::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: var(--tp-color); box-shadow: inset 0 0 0 1px #0002; }
.cf-type-btn:hover, .cf-type-btn[aria-pressed="true"] { border-color: var(--accent); }
.cf-type-btn[aria-pressed="true"] { background: var(--tint); box-shadow: inset 0 -3px var(--tp-color); }
.cf-type-btn[aria-pressed="true"] .cf-floor { color: var(--accent); font-weight: 700; }
.cf-type-btn:focus-visible, .cf-copy:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@container candy (max-width: 860px) {
  .cf-type-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container candy (max-width: 440px) {
  .cf-head { align-items: flex-start; gap: 8px; }
  .cf-type-btn { flex-direction: column; gap: 0; padding: 4px 2px; }
  .cf-result { gap: 4px 12px; }
}
</style>
