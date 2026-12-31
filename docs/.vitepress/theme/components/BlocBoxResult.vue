<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { blocStageText } from '../utils/ja-candy.mjs';
import { blocSteps, flavors, lootTable } from '../utils/blocBoxRewards.mjs';
import BlocBossPayout from './BlocBossPayout.vue';
import TrainingCard from './TrainingCard.vue';

type Member = {
  id: number; key: string; level: number; rank: number; shiny: boolean; shinyBonus: number;
  up: Record<string, number>; h: string; ban: string[];
};
type Change = { key: string; restore: string[] };
type Yield = { blocks: number; rainbow: number; colors: Record<string, number> };
type Report = {
  target: { id: number; date?: string; flavor: string };
  recommended: {
    team: Member[]; changes: Change[]; baseline: Yield;
    selected: Yield & { n: number; reach: number[] };
  };
};

const props = defineProps<{ report: Report }>();
const { t, tf, pokeName } = useLocale();
const plan = computed(() => props.report.recommended);
const stats = computed(() => plan.value.selected);
const flavorNames = computed<Record<string, string>>(() => ({
  atk: t('辣', 'Spicy', 'からい'), def: t('酸', 'Sour', 'すっぱい'), spa: t('涩', 'Dry', 'しぶい'),
  spd: t('苦', 'Bitter', 'にがい'), spe: t('甜', 'Sweet', 'あまい'), all: t('周末全色', 'Weekend mix', '週末・全色')
}));
const label = (key: string) => flavorNames.value[key];
const number = (n: number) => String(Number(n.toFixed(4)));
const delta = (n: number) => n === 0 ? t('不变', 'unchanged', '変化なし') : (n > 0 ? '+' : '') + number(n);

const thresholds = computed(() => {
  const { reach } = stats.value;
  const steps = blocSteps(props.report.target.flavor);
  const reachedEveryRun = reach.lastIndexOf(1);
  return lootTable(props.report.target)
    .slice(Math.max(1, reachedEveryRun))
    .filter(({ stage }) => reach[stage] > 0 || stage === 1)
    .map(({ stage, blocks, rainbow }) => ({
      stage, label: blocStageText(steps[stage], t), blocks, rainbow, percentage: number(100 * reach[stage]) + '%'
    }));
});
</script>

<template>
  <section class="bloc-result" :aria-label="t('本次搜索推荐', 'Recommended in this search', '今回のおすすめチーム')">
    <BlocBossPayout :label="pokeName(report.target.id) + ' · ' + label(report.target.flavor)"
      :runs="stats.n" :regular="stats.blocks" :rainbow="stats.rainbow">
      <div class="flavors">
        <div v-for="f in flavors" :key="f" :data-flavor="f" :class="{ empty: !stats.colors[f] }">
          <span><i aria-hidden="true"></i>{{ label(f) }}</span>
          <b>{{ number(stats.colors[f]) }}</b>
        </div>
      </div>
    </BlocBossPayout>
    <p v-if="report.target.flavor === 'all' && !report.target.date" class="method">
      {{ t('按五种起始颜色取平均，实际各色数量可能不同。', 'Counts average all five starting colors. The split can vary.',
        '最初に出る色を5通りとして平均しています。実際の色ごとの獲得数は変わります。') }}
    </p>
    <p v-if="!stats.reach[1]" class="warning">
      {{ t('本次模拟均未拿到方块。请核对可用成员和招式，更新 Box 后再试。', 'No blocks earned in these runs. Check available Pokémon and moves, then update your Box and try again.',
        '今回のシミュレーションではポロックを獲得できませんでした。編成できるポケモンとわざを確認し、マイボックスを更新して再試行してください。') }}
    </p>

    <div class="section-heading">
      <strong>{{ t('出战顺序', 'Party order', '編成順') }} · {{ plan.team.length }}/10</strong>
      <span>{{ plan.team.length === 10
        ? t('按编号组队，换位可能影响收益。', 'Follow the numbers. Changing positions can affect rewards.',
          '番号順に並べてください。並び順によって報酬が変わる場合があります。')
        : t('未满十人也可挑战，请按编号组队。', 'A party under ten can enter. Follow the numbers shown.', '10匹未満でも挑戦できます。番号順に並べてください。') }}</span>
    </div>
    <p v-if="plan.changes.length" class="edits">
      {{ tf('按下方标注调整招式后，每趟普通 {b}，虹色 {r}。上方已计入。',
        'Use the move settings below. Changes per run are included above · Regular {b} · Rainbow {r}',
        { b: delta(stats.blocks - plan.baseline.blocks), r: delta(stats.rainbow - plan.baseline.rainbow) },
        '下のとおりにわざを設定すると、全わざ有効時と比べて1回あたり通常ポロックは{b}、にじいろポロックは{r}です。上の獲得数に反映済みです。') }}
    </p>
    <div class="roster" role="list" :aria-label="t('出战顺序', 'Party order', '編成順')">
      <TrainingCard v-for="(m, i) in plan.team" :key="m.key" class="member" role="listitem" compact
        :slot-no="i + 1" :member="m" :name="pokeName(m.id)"
        :restore="plan.changes.find(c => c.key === m.key)?.restore" />
    </div>

    <div class="section-heading">
      <strong>{{ t('达档概率', 'Stage chances', '各段階への到達率') }}</strong>
      <span>{{ t('达到该档时的累计奖励', 'Cumulative rewards at each stage', 'その段階に到達した時点の累計報酬') }}</span>
    </div>
    <div v-for="row in thresholds" :key="row.stage" class="threshold" :data-stage="row.stage">
      <b>{{ tf('至少 {label}', '≥ {label}', { label: row.label }, '{label}以上') }}</b>
      <span class="bar" aria-hidden="true"><i :style="{ width: row.percentage }"></i></span>
      <strong>{{ row.percentage }}</strong>
      <span class="stage-loot">{{ tf('{b} 普通 · {r} 虹色', '{b} regular · {r} rainbow',
        { b: row.blocks, r: row.rainbow },
        '通常 {b}個 · にじいろ {r}個') }}</span>
    </div>
  </section>
</template>

<style scoped>
.bloc-result { min-width: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; color: var(--vp-c-text-1); }
.bloc-result .section-heading {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 3px 12px;
  margin: 16px 0 8px; font-size: 15px;
}
.section-heading span, .bloc-result .method, .stage-loot, .member { font-size: 13px; color: var(--vp-c-text-2); }
.bloc-result p { margin: 6px 0 10px; line-height: 1.55; }
.warning { color: var(--pc-warn); font-weight: 650; }
.edits { background: var(--tint); padding: 8px 10px; border-inline-start: 3px solid var(--accent); }
.flavors {
  display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); font-size: 13px;
  border-top: 1px solid var(--keyline);
}
.flavors div, .flavors span { display: flex; justify-content: center; align-items: center; gap: 5px; }
.flavors div { flex-wrap: wrap; padding: 7px 0; }
.flavors div + div { border-inline-start: 1px solid var(--keyline); }
.flavors b { font-size: 15px; }
.flavors .empty { color: var(--vp-c-text-2); }
.flavors .empty i { opacity: 0.45; }
.flavors i { width: 11px; height: 11px; border-radius: 3px; box-shadow: inset 0 -2px #0002; }
[data-flavor="atk"] i { background: #f06156; }
[data-flavor="def"] i { background: #e7b62c; }
[data-flavor="spa"] i { background: #4a8ee5; }
[data-flavor="spd"] i { background: #47ad79; }
[data-flavor="spe"] i { background: #ec77ad; }
.threshold { display: grid; grid-template-columns: 7em minmax(24px,1fr) 5.5em 11em; align-items: center; gap: 8px; padding: 5px 0; }
.threshold strong, .stage-loot { text-align: right; }
.bar, .bar i { height: 7px; border-radius: 10px; }
.bar { background: var(--keyline); }
.bar i { display: block; background: var(--accent); }
.roster { display: grid; grid-template-columns: repeat(5,minmax(0,1fr)); gap: 6px; }
.roster .member { background: var(--vp-c-bg-soft); border: 0; }
.roster:has(.member:nth-child(10)) .member:nth-child(-n+3) {
  background: var(--tint); box-shadow: inset 0 -3px var(--accent);
}
@container boss (max-width: 680px) {
  .roster { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .flavors div { flex-direction: column; gap: 2px; }
  .threshold { grid-template-columns: auto minmax(20px,1fr) auto; gap: 1px 8px; }
  .stage-loot { grid-column: 1 / -1; }
}
@container boss (max-width: 480px) {
  .flavors span { flex-direction: column; gap: 3px; }
  .flavors b { font-size: 13px; }
  .flavors span:lang(ja) { font-size: 12px; letter-spacing: -.025em; }
  .roster { grid-template-columns: repeat(2,minmax(0,1fr)); }
}
</style>
