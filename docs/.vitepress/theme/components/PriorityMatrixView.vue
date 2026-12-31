<script setup lang="ts">
import { computed, ref } from 'vue';
import priority2d from '../../data/priority-2d.json';
import marginalAxis from '../../data/marginal-axis.json';
import metaData from '../../data/meta.json';
import {
  priorityDim,
  priorityEndSub,
  priorityRankCost,
  priorityRankStage,
  priorityResSub,
  priorityTopN,
  type PriorityEndSubKey,
  type PriorityRankCostKey,
  type PriorityResSubKey
} from '../utils/pageContext';
import { matchesPriority, priorityRanking, weeklyChange } from '../utils/priorityRanking.mjs';
import { openQuickDex } from '../utils/quickDex';
import { getTypeTextColor } from '../utils/typeColor';
import { relaxScatterPoints } from '../utils/scatterRelax';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import PokemonSlot from './PokemonSlot.vue';

const { t, tf, pokeName, typeName } = useLocale();
const { trTasteExpr, trGemTier, trTerm } = useDomainI18n();

export type PrioritySystemKey = 'shiny' | 'taste' | 'rank';

interface PriorityItem {
  id: number;
  num: number;
  spriteId: number;
  nameZh: string;
  types: string[];
  typesZh: string[];
  isLegend: boolean;
  tasteMain: string;
  combo: number;
  end: number;
  res: number;
  resNoCost?: number;
  comboNoCost?: number;
  breedKind?: 'breed' | 'fossil' | 'no-egg';
  breedLabel?: string;
  gemTier?: number;
  gemTierZh?: string;
  shardPrice?: number;
  daysStep?: number;
  weekly?: { ug: number; bloc: number; candy: number };
  hits: {
    elite: number;
    bloc: number;
    candy: number;
    ug: number;
  };
  endDetail: {
    elite: number;
    bloc: number;
    candy: number;
    ug: number;
  };
  resDetail: {
    gen: number;
    costFactor?: number;
    stockScore?: number;
    margScore?: number;
    ug: number;
    bloc: number;
    candy: number;
  };
}

interface SystemPayload {
  key: PrioritySystemKey;
  title: string;
  poolSize: number;
  items: PriorityItem[];
}

const props = defineProps<{
  system: PrioritySystemKey;
}>();

const rawData = priority2d as unknown as {
  systems: Record<PrioritySystemKey, SystemPayload>;
};
const typeMap = metaData.types as Record<string, { key: string; zh: string; en?: string; color: string }>;

const sysData = computed(() => rawData.systems[props.system]);
const dim = priorityDim;
const endSub = priorityEndSub;
const resSub = priorityResSub;
const rankCost = priorityRankCost;
const rankStage = priorityRankStage;
const topN = priorityTopN;
const marginalGroups = marginalAxis.groups as unknown as Record<string, PriorityItem[]>;

const rankStages = ['r0', 'r1', 'r2', 'r3', 'r4'] as const;
const gems = computed(() => rankStages.indexOf(rankStage.value) + 1);
const step = (i: number) => `R${i}→R${i + 1}`;
const higherRank = computed(() => props.system === 'rank' && rankStage.value !== 'r0');
const marginalItems = computed(() =>
  marginalGroups[higherRank.value ? `rank/${rankStage.value}` : `start/${props.system}`]
);
const investmentById = computed(() => new Map(marginalItems.value.map(item => [item.id, item])));
const rankedItems = computed(() => {
  if (dim.value !== 'end') return marginalItems.value;
  if (!higherRank.value) return sysData.value.items;
  return sysData.value.items.filter(item => investmentById.value.has(item.id));
});
const zoomMode = ref<'full' | 'focus'>('full');

const rankCostOptions = computed<{ key: PriorityRankCostKey; label: string }[]>(() => [
  { key: 'with-cost', label: t('计入攒石时间', 'Include gem time', 'ジュエルを集める時間を含める') },
  { key: 'no-cost', label: t('忽略攒石时间', 'Ignore gem time', '集める時間を除く') }
]);

const endSubOptions = computed<{ key: PriorityEndSubKey; label: string }[]>(() => [
  { key: 'all', label: t('全部终局', 'All Endgame', '終盤全体') },
  { key: 'elite', label: t('精英挑战', 'Elite', 'エリートチャレンジ') },
  { key: 'bloc', label: t('方块首领', 'Pokéblocks', 'ポロックボス') },
  { key: 'candy', label: t('糖果工厂', 'Factory', 'アメ工場') },
  { key: 'ug', label: t('地下通道', 'Underground', '地下通路') }
]);

const resSubOptions = computed<{ key: PriorityResSubKey; label: string }[]>(() => [
  { key: 'all', label: t('综合资源', 'All Resources', '資源全体') },
  { key: 'ug', label: t('地下通道', 'Underground', '地下通路') },
  { key: 'bloc', label: t('方块首领', 'Pokéblocks', 'ポロックボス') },
  { key: 'candy', label: t('糖果工厂', 'Factory', 'アメ工場') }
]);

const query = ref('');
const rulesOpen = ref(false);
const chartOpen = ref(false);
const weeklyMode = computed(() => dim.value === 'res' && resSub.value !== 'all' ? resSub.value : null);
const showCost = computed(() => props.system === 'rank' && dim.value !== 'end' && !weeklyMode.value);
const useNoCost = computed(() => showCost.value && rankCost.value === 'no-cost');

const ranking = computed(() => priorityRanking(rankedItems.value, {
  dim: dim.value, endSub: endSub.value, resSub: resSub.value, ignoreCost: useNoCost.value
}));
const matches = computed(() => ranking.value.filter(({ item }) =>
  matchesPriority(item, query.value, pokeName(item.id, item.nameZh))
));
const topSlice = computed(() => matches.value.slice(0, topN.value).map(row => ({
  ...row, investment: investmentById.value.get(row.item.id)
})));

// =========================================================================
// 二维象限坐标（860 × 440 画布，直接按真实得分放置大图标，允许自然重叠）
// =========================================================================
const PLOT_W = 860;
const PLOT_H = 440;
const PAD_L = 52;
const PAD_R = 28;
const PAD_T = 26;
const PAD_B = 42;

const avatarPx = computed(() => {
  if (topN.value <= 10) return 60;
  if (topN.value <= 20) return 52;
  if (topN.value <= 30) return 44;
  if (topN.value <= 50) return 38;
  return 32;
});

const bounds = computed(() => {
  if (zoomMode.value === 'full' || !topSlice.value.length) {
    return { minX: 0, maxX: 100, minY: 0, maxY: 100 };
  }
  const xs = topSlice.value.map(row => row.res);
  const ys = topSlice.value.map(({ item }) => item.end);
  const minX = Math.max(0, Math.floor((Math.min(...xs) - 5) / 5) * 5);
  const maxX = Math.min(100, Math.ceil((Math.max(...xs) + 4) / 5) * 5);
  const minY = Math.max(0, Math.floor((Math.min(...ys) - 5) / 5) * 5);
  const maxY = Math.min(100, Math.ceil((Math.max(...ys) + 4) / 5) * 5);
  return {
    minX: maxX - minX < 20 ? Math.max(0, maxX - 20) : minX,
    maxX,
    minY: maxY - minY < 20 ? Math.max(0, maxY - 20) : minY,
    maxY
  };
});

function toPlotX(v: number, b = bounds.value): number {
  const innerW = PLOT_W - PAD_L - PAD_R;
  const ratio = (v - b.minX) / Math.max(1, b.maxX - b.minX);
  return PAD_L + Math.max(0, Math.min(1, ratio)) * innerW;
}

function toPlotY(v: number, b = bounds.value): number {
  const innerH = PLOT_H - PAD_T - PAD_B;
  const ratio = (v - b.minY) / Math.max(1, b.maxY - b.minY);
  return PAD_T + (1 - Math.max(0, Math.min(1, ratio))) * innerH;
}

const xTicks = computed(() => {
  const { minX, maxX } = bounds.value;
  if (zoomMode.value === 'full') return [0, 25, 50, 75, 100];
  const step = maxX - minX <= 40 ? 10 : 20;
  const out: number[] = [];
  for (let v = Math.ceil(minX / step) * step; v <= maxX; v += step) out.push(v);
  return out;
});

const yTicks = computed(() => {
  const { minY, maxY } = bounds.value;
  if (zoomMode.value === 'full') return [0, 25, 50, 75, 100];
  const step = maxY - minY <= 40 ? 10 : 20;
  const out: number[] = [];
  for (let v = Math.ceil(minY / step) * step; v <= maxY; v += step) out.push(v);
  return out;
});

const diagonalLine = computed(() => {
  const b = bounds.value;
  const lo = Math.max(b.minX, b.minY);
  const hi = Math.min(b.maxX, b.maxY);
  if (lo >= hi) return null;
  return { x1: toPlotX(lo, b), y1: toPlotY(lo, b), x2: toPlotX(hi, b), y2: toPlotY(hi, b) };
});

const hoveredId = ref<number | null>(null);

const plotNodes = computed(() => {
  const raw = topSlice.value.map(({ item, rank, res, combo }) => ({
    item,
    rank,
    res,
    combo,
    rawX: toPlotX(res),
    rawY: toPlotY(item.end)
  }));
  const r = avatarPx.value * 0.48;
  return relaxScatterPoints(raw, {
    minDist: Math.round(avatarPx.value * 0.78),
    minX: PAD_L + r,
    maxX: PLOT_W - PAD_R - r,
    minY: PAD_T + r,
    maxY: PLOT_H - PAD_B - r
  });
});

const hoveredNode = computed(() =>
  hoveredId.value === null ? null : plotNodes.value.find((n) => n.item.id === hoveredId.value) || null
);

function spriteSrc(item: PriorityItem): string {
  return `${import.meta.env.BASE_URL}sprites/pokemon/${item.spriteId}.png`;
}

function onSpriteError(e: Event, item: PriorityItem) {
  const img = e.target as HTMLImageElement | null;
  if (!img || img.dataset.fallbackDone) return;
  img.dataset.fallbackDone = '1';
  img.src = `${import.meta.env.BASE_URL}sprites/pokemon/${item.spriteId}.png`;
}

function ringClass(item: PriorityItem): string {
  if (props.system === 'shiny') {
    return item.breedKind === 'no-egg' ? 'ring-warn' : 'ring-nonleg';
  }
  return item.isLegend ? 'ring-leg' : 'ring-nonleg';
}

const scoreLabel = computed(() => {
  if (dim.value === 'end' && endSub.value === 'all') return t('终局', 'Endgame', '終盤');
  if (dim.value === 'res' && resSub.value === 'all') return t('资源', 'Resource', '資源');
  if (dim.value === 'end') return endSubOptions.value.find(o => o.key === endSub.value)!.label;
  if (dim.value === 'res') return resSubOptions.value.find(o => o.key === resSub.value)!.label;
  return t('综合', 'Combined', '総合');
});

const modes = ['ug', 'bloc', 'candy'] as const;
const gains = computed(() => ({
  ug: t('碎片等值', 'Shard eq.', 'かけら換算'),
  bloc: t('基础方块', 'Blocks', '基本ポロック'),
  candy: t('糖果经验', 'Candy XP', 'アメの経験値')
}));
const coverage = computed(() => ({
  elite: t('精英', 'Elite', 'エリート'),
  bloc: t('方块', 'Blocks', 'ポロック'),
  candy: t('工厂', 'Factory', '工場'),
  ug: t('地下', 'Underground', '地下')
}));
const endModes = computed(() => endSub.value === 'all' ? ['elite', 'bloc', 'candy', 'ug'] as const : [endSub.value]);
const hitTotal = { elite: '', bloc: '/16', candy: '/18', ug: '/20' };
const actionLabel = computed(() => {
  if (props.system === 'shiny') return t('异色获取途径', 'Shiny source', '色違いの入手方法');
  if (props.system === 'taste') return t('优先喂满的口味', 'Flavor to max', '最初に最大にする味');
  return tf('{step} 所需宝石', 'Gems for {step}', { step: step(gems.value - 1) }, '{step}に必要なジュエル');
});
const conditions = computed(() => {
  if (props.system === 'shiny') return t('非传说 · R0 普通色换异色 · 所属地区异色图鉴满档', 'Non-legendary · R0 regular to shiny · Max regional shiny Dex', '伝説以外・R0の通常色から色違いへ・出身地方の色違い図鑑ボーナス最大');
  if (props.system === 'taste') return t('普通色 R0 · 无口味到单项满味', 'Regular R0 · No flavor to one maxed flavor', '通常色 R0・味未解放から1種類を最大まで強化');
  return tf('普通色 · {step} 后重练至 Lv.100 · {pool}', 'Regular · {step}, retrain to Lv.100 · {pool}', {
    step: step(gems.value - 1),
    pool: higherRank.value ? t('仅当阶入选队员', 'Selected teams only', '同ランクの採用メンバーのみ') : t('全部候选', 'All candidates', '全候補')
  }, '通常色・{step}後にLv.100まで再育成・{pool}');
});

function breedingSource(item: PriorityItem) {
  if (item.breedKind === 'no-egg') return t('不能孵蛋，查图鉴获取途径', 'No eggs · Check the Dex for sources', 'タマゴからは入手不可。図鑑で入手方法を確認');
  if (item.breedKind === 'fossil') return t('化石复活或孵蛋', 'Revive a fossil or breed', 'カセキを復元するか、タマゴをかえす');
  if (item.breedLabel === '任务后可孵蛋') return t('完成任务后孵蛋', 'Breed after the quest', 'クエスト達成後にタマゴをかえす');
  if (item.breedLabel === '培育屋孵蛋') return t('培育屋孵蛋', 'Breed at the Daycare', '育て屋でタマゴをかえす');
  const name = trTerm(item.breedLabel!.replace(/孵蛋$/, ''));
  return tf('孵出异色{mon}后进化', 'Hatch a shiny {mon}, then evolve', { mon: name }, '色違いの{mon}をタマゴからかえして進化させる');
}
</script>

<template>
  <div class="pm-wrap">
    <div v-if="props.system === 'rank' || dim !== 'combo'" class="pm-settings">
      <div v-if="props.system === 'rank'" class="pc-tabs pm-steps" role="group" :aria-label="t('进阶阶段', 'Rank step', 'ランクアップ段階')">
        <button v-for="(stage, i) in rankStages" :key="stage" type="button" class="pc-tab"
          :aria-pressed="rankStage === stage" :class="{ active: rankStage === stage }" @click="rankStage = stage">
          {{ step(i) }}
        </button>
      </div>
      <div v-if="dim === 'end'" class="pc-tabs" role="group" :aria-label="t('终局玩法', 'Endgame mode', '終盤のコンテンツ')">
        <button v-for="opt in endSubOptions" :key="opt.key" type="button" class="pc-tab"
          :aria-pressed="endSub === opt.key" :class="{ active: endSub === opt.key }" @click="endSub = opt.key">
          {{ opt.label }}
        </button>
      </div>
      <div v-if="dim === 'res'" class="pc-tabs" role="group" :aria-label="t('资源玩法', 'Resource mode', '資源の入手先')">
        <button v-for="opt in resSubOptions" :key="opt.key" type="button" class="pc-tab"
          :aria-pressed="resSub === opt.key" :class="{ active: resSub === opt.key }" @click="resSub = opt.key">
          {{ opt.label }}
        </button>
      </div>
      <div v-if="showCost" class="pc-tabs" role="group" :aria-label="t('攒石时间', 'Gem time', 'ジュエルを集める時間')">
        <button v-for="opt in rankCostOptions" :key="opt.key" type="button" class="pc-tab"
          :aria-pressed="rankCost === opt.key" :class="{ active: rankCost === opt.key }" @click="rankCost = opt.key">
          {{ opt.label }}
        </button>
      </div>
    </div>

    <div class="pm-context">
      <div>
        <strong v-if="dim === 'end'">{{ endSub === 'all' ? t('终局分 · 精英、方块、工厂、地下各占 25%', 'Endgame · Four modes weighted equally', '終盤スコア・エリート、ポロック、工場、地下を各25%で評価') : tf('按{mode}终局分排序', 'Ranked by {mode} endgame score', { mode: scoreLabel }, '{mode}の終盤スコア順') }}</strong>
        <strong v-else-if="weeklyMode">{{ tf('按每周{unit}变化排序', 'Weekly change · {unit}', { unit: gains[weeklyMode] }, '{unit}の週間増減順') }}</strong>
        <strong v-else-if="dim === 'res'">{{ t('资源分兼顾原有贡献和本次增产', 'Resource score weighs current contribution and gains', '資源スコアは現在の貢献度と増産効果で評価') }}</strong>
        <strong v-else>{{ t('综合分 = 终局分 × 50% + 资源分 × 50%', '50% endgame + 50% resources', '総合スコア ＝ 終盤スコア50% ＋ 資源スコア50%') }}</strong>
        <span v-if="dim !== 'end'">{{ conditions }}</span>
        <span v-else-if="props.system === 'rank'">{{ t('切换阶段只改变候选范围和投入，终局分不变。', 'The step changes eligibility and cost. Endgame scores stay fixed.', '段階を変えると候補と必要な素材が変わります。終盤スコアは共通です。') }}</span>
      </div>
      <div class="pm-more">
        <button type="button" :aria-expanded="rulesOpen" @click="rulesOpen = !rulesOpen">{{ t('比较规则与样本', 'Rules & samples', '比較条件と試行回数') }}</button>
        <button v-if="dim === 'combo'" type="button" :aria-expanded="chartOpen && !!topSlice.length" :disabled="!topSlice.length" @click="chartOpen = !chartOpen">{{ t('分布图', 'Score chart', '分布図') }}</button>
      </div>
    </div>

    <ul v-if="rulesOpen" class="pm-rules">
      <li>{{ tf('终局分来自 v{version} 的精英、方块、工厂和地下推荐阵容，四项等权。出场数统计入选的挑战、首领、主题和地下方案，不代表胜场。', 'Endgame scores weight Elite, Pokéblocks, Factory and Underground equally in v{version}. Appearances count challenges, bosses, themes and Underground lineups, not wins.', { version: priority2d.gameVersion }, '終盤スコアはv{version}のエリート、ポロック、工場、地下のおすすめ編成を同じ重みで評価。出場数は採用された挑戦、ボス、テーマ、地下の派遣案の数です。勝利数とは異なります。') }}</li>
      <li v-if="dim !== 'end'">{{ tf('每周变化取自构建 {build}，比较 Lv.100 同队只改一只的差额。每套配置地下 {ug} 次、方块 {bloc} 次、工厂 {candy} 次，覆盖 16 个首领和 18 个工厂主题。', 'Weekly changes use build {build}, changing one Pokémon on a Lv.100 team. Each setup uses {ug} Underground, {bloc} Pokéblock and {candy} Factory samples, covering 16 bosses and 18 themes.', { ...marginalAxis.samplesPerPolicy, build: marginalAxis.build }, '週間増減はビルド{build}で、Lv.100の同じチームの1匹だけを変えて比較しました。各編成につき地下{ug}回、ポロック{bloc}回、工場{candy}回を試行。ボス16種と工場の18テーマが対象です。') }}</li>
      <li v-if="dim !== 'end'">{{ t('地下按碎片等值估算，方块只算基础产量，工厂只算经验糖果。负值表示样本中减产，小幅变化可能来自波动。换队后需重新比较，不能把多只增量相加。', 'Underground uses shard equivalents, bosses count base blocks and Factory counts candy XP. Negative values are sample losses. Small changes can reflect variation. Recheck after swapping teammates and avoid adding gains across Pokémon.', '地下はかけら換算、ポロックは基本獲得分、工場はけいけんアメの経験値のみで比較します。マイナスは試行中の減少を表し、小さな差は偶然でも生じます。複数匹の増減は合計できないので、編成変更後は改めて比較してください。') }}</li>
      <li v-if="dim !== 'end' && !weeklyMode">{{ t('资源分中原有贡献与增产分各占一半，再按本组候选换算为百分制。只有正增量计入增产分。', 'Resource scores weight existing contribution and gains equally, scaled to 100 within this pool. Only positive changes count toward the gain score.', '資源スコアは今の貢献度と増産スコアを半分ずつ反映し、候補内で100点満点に換算します。増産スコアにはプラスの変化だけを反映します。') }}</li>
      <li v-if="props.system === 'rank'">{{ t('各榜统一采用所选阶段的宝石档位。碎片数是全额兑换价。攒石按历史每天 12 趟估算，含掉落、合成与兑换，不含重练到 Lv.100 的时间。计入时间时，攒石越慢，资源分折扣越大。', 'All views use the selected step’s gem tier. Shards show the full purchase price. Gem time assumes 12 daily trips with drops, fusion and trades, excluding retraining to Lv.100. When included, longer waits reduce the resource score more.', '全ランキングで選択した段階のジュエルを使います。かけら数は全て交換でそろえる場合の必要数です。所要日数は旧条件の1日12回派遣を基に、ドロップ・合成・交換を含めて推定し、Lv.100までの再育成期間は除きます。時間を含めると、ジュエル集めが長引くほど資源スコアが下がります。') }}</li>
      <li v-if="higherRank && dim !== 'end'">{{ t('高阶只比较同阶队伍的入选成员，某玩法为零也可能是这只没有入选该玩法。', 'Higher steps cover selected teams at that rank. A zero can mean the Pokémon was absent from that mode.', '上位ランクは同じランクで採用されたメンバーのみを比較します。そのコンテンツに選出されず0点になる場合もあります。') }}</li>
      <li v-if="props.system === 'shiny'">{{ t('孵蛋与化石是获取线索。请在图鉴核对任务、形态和进化条件，排名不计获取时间。', 'Breeding and fossils are suggested sources. Check quests, forms and evolutions in the Dex. Acquisition time is excluded.', 'タマゴやカセキは入手方法の一例です。クエスト、フォルム、進化条件は図鑑で確認してください。入手までの時間は順位に含みません。') }}</li>
      <li v-if="props.system === 'shiny'">{{ t('玛纳霏的异色来自第二颗任务蛋，常规配对只产霏欧纳蛋。', 'Shiny Manaphy comes from the second quest Egg. Breeding only produces Phione Eggs.', '色違いのマナフィは2個目のクエストのタマゴから入手できます。通常の育て屋ではフィオネのタマゴしか見つかりません。') }} <button type="button" class="pc-link" @click="openQuickDex(490)">{{ t('查看玛纳霏图鉴', 'Manaphy requirements', 'マナフィの図鑑を見る') }} →</button></li>
      <li>{{ t('同榜按显示的主指标并列，搜索保留原顺位。历史估算未按你的队伍重算，投入前请核对游戏内条件。', 'Ties use the displayed primary value. Search keeps original ranks. Historical estimates use preset teams. Check in-game requirements before spending.', '表示中の主な評価値が同じ場合は同順位です。検索後も元の順位を表示します。過去の編成での推定値なので、育成前にゲーム内の条件を確認してください。') }}</li>
    </ul>

    <div class="pm-toolbar pm-search">
      <input v-model="query" type="search" class="pc-input"
        :aria-label="t('按名称或图鉴编号查全榜', 'Search all ranks by name or Dex number', '名前か図鑑番号で全順位を検索')"
        :placeholder="t('名称或图鉴编号', 'Name or Dex number', '名前または図鑑番号')" />
      <button v-if="query" type="button" class="pc-btn pc-btn-sm" @click="query = ''">{{ t('清空', 'Clear', 'クリア') }}</button>
      <span role="status">
        {{ dim === 'end' ? t('历史终局榜', 'Historical endgame', '過去の終盤ランキング') : t('历史估算', 'Historical estimate', '過去の推定値') }}
        · {{ tf('显示 {n} / {total}', 'Showing {n} of {total}', { n: topSlice.length, total: matches.length }, '{total}匹中{n}匹を表示') }}
        <template v-if="query.trim()">{{ tf('（全榜 {n}）', ' ({n} total)', { n: ranking.length }, '（全体で{n}匹）') }}</template>
      </span>
    </div>
    <div v-if="dim === 'combo' && chartOpen && topSlice.length" class="pm-chart-panel">
      <div class="pm-toolbar">
        <div class="pm-ctrl-group">
          <div class="pc-tabs" role="group" :aria-label="t('切换坐标范围', 'Switch plot range', 'グラフの範囲を切り替える')">
            <button type="button" class="pc-tab" :class="{ active: zoomMode === 'full' }" :aria-pressed="zoomMode === 'full'" @click="zoomMode = 'full'">
              {{ t('0~100 全图', '0–100 Full', '全体（0〜100）') }}
            </button>
            <button type="button" class="pc-tab" :class="{ active: zoomMode === 'focus' }" :aria-pressed="zoomMode === 'focus'" @click="zoomMode = 'focus'">
              {{ t('聚焦分布区', 'Zoom Cluster', '分布を拡大') }}
            </button>
          </div>
        </div>
        <div class="pm-legend">
          <template v-if="props.system === 'shiny'">
            <span class="pm-leg-item"><i class="pm-dot ring-nonleg" />{{ t('可孵蛋', 'Breedable', 'タマゴで入手可') }}</span>
            <span class="pm-leg-item"><i class="pm-dot ring-warn" />{{ t('不可生蛋', 'Unbreedable', 'タマゴで入手不可') }}</span>
          </template>
          <template v-else>
            <span class="pm-leg-item"><i class="pm-dot ring-leg" />{{ t('传说 / 幻兽', 'Legendary / Mythical', '伝説・幻') }}</span>
            <span class="pm-leg-item"><i class="pm-dot ring-nonleg" />{{ t('非传说', 'Non-Legendary', '伝説・幻以外') }}</span>
          </template>
        </div>
      </div>
      <div class="pm-plot-shell" tabindex="0" role="region" :aria-label="t('终局与资源分布图，可左右滚动', 'Endgame and resource scores, scroll horizontally', '終盤と資源のスコア分布。横にスクロールできます')">
        <div class="pm-plot-canvas" :style="{ aspectRatio: `${PLOT_W} / ${PLOT_H}` }">
          <svg
            class="pm-plot-svg"
            :viewBox="`0 0 ${PLOT_W} ${PLOT_H}`"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <rect
              v-if="bounds.maxX >= 50 && bounds.maxY >= 50"
              :x="toPlotX(Math.max(50, bounds.minX))"
              :y="toPlotY(bounds.maxY)"
              :width="Math.max(0, toPlotX(bounds.maxX) - toPlotX(Math.max(50, bounds.minX)))"
              :height="Math.max(0, toPlotY(Math.max(50, bounds.minY)) - toPlotY(bounds.maxY))"
              class="pm-quad-core"
            />

            <g v-for="xt in xTicks" :key="`gx-${xt}`">
              <line
                :x1="toPlotX(xt)"
                :y1="PAD_T"
                :x2="toPlotX(xt)"
                :y2="PLOT_H - PAD_B"
                :class="xt === 50 ? 'pm-axis-mid' : 'pm-grid-line'"
              />
              <text :x="toPlotX(xt)" :y="PLOT_H - PAD_B + 16" text-anchor="middle" class="pm-tick-txt">
                {{ xt }}
              </text>
            </g>

            <g v-for="yt in yTicks" :key="`gy-${yt}`">
              <line
                :x1="PAD_L"
                :y1="toPlotY(yt)"
                :x2="PLOT_W - PAD_R"
                :y2="toPlotY(yt)"
                :class="yt === 50 ? 'pm-axis-mid' : 'pm-grid-line'"
              />
              <text :x="PAD_L - 8" :y="toPlotY(yt) + 4" text-anchor="end" class="pm-tick-txt">
                {{ yt }}
              </text>
            </g>

            <rect
              :x="PAD_L"
              :y="PAD_T"
              :width="PLOT_W - PAD_L - PAD_R"
              :height="PLOT_H - PAD_T - PAD_B"
              class="pm-plot-frame"
            />

            <line
              v-if="diagonalLine"
              :x1="diagonalLine.x1"
              :y1="diagonalLine.y1"
              :x2="diagonalLine.x2"
              :y2="diagonalLine.y2"
              class="pm-diag-line"
            />

            <text
              v-if="bounds.maxX >= 50 && bounds.maxY >= 50"
              :x="PLOT_W - PAD_R - 10"
              :y="Math.max(PAD_T + 18, toPlotY(Math.max(50, bounds.minY)) - 10)"
              text-anchor="end"
              class="pm-quad-label pm-quad-core-txt"
            >
              {{ t('双修核心', 'Dual Core', '両方で活躍') }}
            </text>
            <text :x="PAD_L + 10" :y="PAD_T + 16" text-anchor="start" class="pm-quad-label">{{ t('终局特化', 'Endgame Specialist', '終盤に特化') }}</text>
            <text :x="PLOT_W - PAD_R - 10" :y="PLOT_H - PAD_B - 10" text-anchor="end" class="pm-quad-label">
              {{ t('资源性价比', 'Resource Value', '資源効率重視') }}
            </text>
            <text :x="PAD_L + 10" :y="PLOT_H - PAD_B - 10" text-anchor="start" class="pm-quad-label">{{ t('过渡补位', 'Early Flex', 'つなぎ役') }}</text>

            <text :x="(PAD_L + PLOT_W - PAD_R) / 2" :y="PLOT_H - 6" text-anchor="middle" class="pm-axis-title">
              {{ t('资源分 →', 'Resource Score →', '資源スコア →') }}
            </text>
            <text
              x="16"
              :y="(PAD_T + PLOT_H - PAD_B) / 2"
              text-anchor="middle"
              :transform="`rotate(-90 16 ${(PAD_T + PLOT_H - PAD_B) / 2})`"
              class="pm-axis-title"
            >
              {{ t('↑ 终局分', '↑ Endgame Score', '↑ 終盤スコア') }}
            </text>

            <g v-for="n in plotNodes" :key="`tether-${n.item.id}`">
              <template v-if="n.drifted">
                <line
                  :x1="n.rawX"
                  :y1="n.rawY"
                  :x2="n.x"
                  :y2="n.y"
                  class="pm-tether"
                  :class="{ active: hoveredId === n.item.id }"
                />
                <circle :cx="n.rawX" :cy="n.rawY" r="2.2" class="pm-tether-dot" :class="{ active: hoveredId === n.item.id }" />
              </template>
            </g>
          </svg>

          <!-- 纯图标点位层：双向联动高亮 + 精致悬浮卡 -->
          <div class="pm-nodes-layer">
            <button
              v-for="n in plotNodes"
              :key="`node-${n.item.id}`"
              type="button"
              class="pm-avatar-node"
              :class="[
                ringClass(n.item),
                {
                  'is-hovered': hoveredId === n.item.id,
                  'is-dim': hoveredId !== null && hoveredId !== n.item.id
                }
              ]"
              :style="{
                left: `${(n.x / PLOT_W) * 100}%`,
                top: `${(n.y / PLOT_H) * 100}%`,
                width: `${avatarPx}px`,
                height: `${avatarPx}px`,
                zIndex: hoveredId === n.item.id ? 260 : Math.max(1, topN + 10 - n.rank)
              }"
              :aria-label="`${pokeName(n.item.id, n.item.nameZh)} ${t('图鉴', 'Dex', '図鑑')}`"
              @mouseenter="hoveredId = n.item.id"
              @mouseleave="hoveredId = null"
              @focus="hoveredId = n.item.id"
              @blur="hoveredId = null"
              @click="openQuickDex(n.item.id)"
            >
              <img
                :src="spriteSrc(n.item)"
                :alt="pokeName(n.item.id, n.item.nameZh)"
                loading="lazy"
                @error="onSpriteError($event, n.item)"
              />
            </button>

            <div
              v-if="hoveredNode"
              class="pm-tooltip"
              :class="{ 'below': hoveredNode.y < 110, 'align-left': hoveredNode.x < 160, 'align-right': hoveredNode.x > PLOT_W - 180 }"
              :style="{
                left: `${(hoveredNode.x / PLOT_W) * 100}%`,
                top: `${(hoveredNode.y / PLOT_H) * 100}%`
              }"
            >
              <div class="pm-tip-head">
                <span class="pm-tip-rank">#{{ hoveredNode.rank }}</span>
                <strong>{{ pokeName(hoveredNode.item.id, hoveredNode.item.nameZh) }}</strong>
              </div>
              <div class="pm-tip-metrics">
                <span>{{ t('综合', 'Combo', '総合') }} <b>{{ hoveredNode.combo.toFixed(1) }}</b></span>
                <span>{{ t('终局', 'End', '終盤') }} <b>{{ hoveredNode.item.end.toFixed(1) }}</b></span>
                <span>{{ t('资源', 'Res', '資源') }} <b>{{ hoveredNode.res.toFixed(1) }}</b></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <section class="pm-list-panel" :aria-label="t('优先养成排行榜', 'Priority Leaderboard', '育成優先度ランキング')">
      <div v-if="!topSlice.length" class="pc-empty">
        {{ t('没有匹配项。请清空搜索或切换比较条件。', 'No matches. Clear the search or change the comparison.', '該当するポケモンはいません。検索をクリアするか、比較条件を変えてください。') }}
      </div>
      <template v-else>
        <div class="pm-head">
          <span>{{ t('顺位与宝可梦', 'Rank & Pokémon', '順位・ポケモン') }}</span>
          <span>{{ actionLabel }}</span>
          <span>{{ weeklyMode ? t('每周变化', 'Weekly change', '週間増減') : tf('{label}分', '{label} score', { label: scoreLabel }, '{label}スコア') }}</span>
          <span v-if="dim === 'end'">{{ endSub === 'all' ? t('分项得分 · 出场覆盖', 'Mode score · Appearances', '内訳・出場数') : t('出场覆盖', 'Appearances', '出場数') }}</span>
          <span v-else-if="weeklyMode">{{ t('单项得分', 'Mode score', '個別スコア') }}</span>
          <span v-else>{{ t('分项得分 · 预计每周变化', 'Score breakdown · Weekly change', '内訳・週間増減の目安') }}</span>
        </div>

        <div v-for="{ item, investment, rank, tied, value, res } in topSlice" :key="item.id"
          class="pm-row" :class="{ 'is-linked': hoveredId === item.id }"
          @mouseenter="hoveredId = item.id" @mouseleave="hoveredId = null">
          <div class="pm-identity">
            <span class="pm-place" :class="{ podium: rank <= 3 }">
              {{ rank }}<small v-if="tied">{{ t('并列', 'Tie', '同率') }}</small>
            </span>
            <PokemonSlot :id="item.id" :name="pokeName(item.id, item.nameZh)" :shiny="props.system === 'shiny'" size="sm" variant="avatar" disable-dex-link />
            <div>
              <button class="pm-name" type="button" @click="openQuickDex(item.id)"
                :aria-label="tf('查看 {mon} 图鉴', 'Open {mon} in the Pokédex', { mon: pokeName(item.id, item.nameZh) }, '{mon}の図鑑を見る')">
                {{ pokeName(item.id, item.nameZh) }}
              </button>
              <div class="pm-types">
                <span>#{{ item.num }}</span>
                <span v-for="(tz, ti) in item.typesZh" :key="tz" class="pc-type-pill" :data-type="item.types[ti]"
                  :style="{ backgroundColor: typeMap[item.types[ti]]?.color, color: getTypeTextColor(item.types[ti]) }">
                  {{ typeName(item.types[ti], tz) }}
                </span>
              </div>
            </div>
          </div>

          <div class="pm-action">
            <strong v-if="props.system === 'shiny'">{{ breedingSource(item) }}</strong>
            <strong v-else-if="props.system === 'taste'">{{ trTasteExpr(item.tasteMain) }}</strong>
            <template v-else-if="investment">
              <strong>{{ tf('{tier}宝石 × {n}', '{tier} gem × {n}', { tier: trGemTier(investment.gemTierZh!), n: gems }, '{tier}のジュエル × {n}') }}</strong>
              <span>{{ tf('全换 {price} 碎片 · 攒石约 {days} 天', '{price} shards to buy · ~{days} days',
                { price: investment.shardPrice! * gems, days: investment.daysStep!.toFixed(1) }, '全て交換でかけら{price}個・約{days}日') }}</span>
            </template>
            <span v-else>{{ t('本阶暂无投入估算', 'No cost estimate for this step', 'この段階の必要素材は未集計') }}</span>
          </div>

          <div class="pm-score">
            <template v-if="weeklyMode">
              <strong :class="{ loss: value < 0 }">{{ weeklyChange(weeklyMode, value) }}</strong>
              <span>{{ gains[weeklyMode] }}{{ t('/周', '/wk', '／週') }}</span>
            </template>
            <template v-else>
              <span class="pm-mobile">{{ scoreLabel }}</span>
              <strong>{{ value.toFixed(1) }}</strong>
              <div class="pm-track"><i :style="{ width: value + '%' }"></i></div>
            </template>
          </div>

          <div v-if="dim === 'end'" class="pm-breakdown pm-hits">
            <span v-for="mode in endModes" :key="mode">
              {{ coverage[mode] }} <b v-if="endSub === 'all'">{{ item.endDetail[mode].toFixed(1) }}</b>
              <small>{{ t('出场', 'Used', '出場') }} {{ item.hits[mode] }}{{ hitTotal[mode] }}</small>
            </span>
          </div>
          <div v-else-if="weeklyMode" class="pm-breakdown">
            <span>{{ scoreLabel }}{{ t('分', ' score', 'スコア') }} <b>{{ item.resDetail[weeklyMode].toFixed(1) }}</b></span>
          </div>
          <div v-else class="pm-breakdown">
            <div v-if="dim === 'combo'" class="pm-components">
              <span>{{ t('终局', 'Endgame', '終盤') }} <b>{{ item.end.toFixed(1) }}</b></span>
              <span>{{ t('资源', 'Resources', '資源') }} <b>{{ res.toFixed(1) }}</b></span>
            </div>
            <div v-else class="pm-components">
              <span>{{ t('原有贡献', 'Contribution', '現在の貢献度') }} <b>{{ item.resDetail.stockScore!.toFixed(1) }}</b></span>
              <span>{{ t('增产分', 'Gain score', '増産スコア') }} <b>{{ item.resDetail.margScore!.toFixed(1) }}</b></span>
            </div>
            <div class="pm-gains">
              <span v-for="mode in modes" :key="mode">
                {{ gains[mode] }}{{ t('/周', '/wk', '／週') }}
                <b :class="{ loss: item.weekly![mode] < 0 }">{{ weeklyChange(mode, item.weekly![mode]) }}</b>
              </span>
            </div>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.pm-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
  container-type: inline-size;
  font-variant-numeric: tabular-nums;
  --pc-fs-xs: 14px;
}

.pm-settings, .pm-context, .pm-more {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
}
.pm-settings .pc-tabs { flex-wrap: wrap; gap: 4px; margin: 0; }
.pm-settings .pc-tab { min-height: 36px; font-size: 14px; white-space: normal; }
.pm-context {
  justify-content: space-between;
  background: var(--tint);
  border-inline-start: 3px solid var(--accent);
  padding: 8px 12px;
  font-size: 14px;
  line-height: 1.55;
}
.pm-context span { display: block; color: var(--pc-muted); }
.pm-more button { font-weight: 600; color: var(--accent); min-height: 34px; }
.pm-more button:disabled { opacity: .6; cursor: default; }
.pm-more button::after { content: ' ▾'; }
.pm-more button[aria-expanded="true"]::after { content: ' ▴'; }
.pm-more button:hover, .pm-name:hover { text-decoration: underline; }
.pm-wrap .pm-rules { margin: 0; font-size: 14px; line-height: 1.65; }
.pm-wrap :is(button, input, .pm-plot-shell):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.pm-wrap .pm-search { justify-content: flex-start; gap: 6px 10px; font-size: 14px; color: var(--pc-muted); }
.pm-search .pc-input { flex: 1 1 185px; min-width: 0; max-width: 330px; min-height: 38px; font-size: 15px; }
.pm-search [role="status"] { margin-inline-start: auto; }
.pm-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
}

.pm-toolbar :deep(.pc-tabs) {
  margin-bottom: 0;
}

.pm-ctrl-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pm-legend {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-left: auto;
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
}

.pm-leg-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.pm-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid currentColor;
  display: inline-block;
}
.pm-dot.ring-leg { border-color: #d97706; background: rgba(217, 119, 6, 0.22); }
.pm-dot.ring-nonleg { border-color: #2563eb; background: rgba(37, 99, 235, 0.2); }
.pm-dot.ring-warn { border-color: #dc2626; background: rgba(220, 38, 38, 0.2); }

/* 二维象限图 */
.pm-chart-panel .pm-toolbar { margin-block: 10px; }
.pm-chart-panel .pm-ctrl-group { min-width: 0; }
.pm-chart-panel .pc-tabs { flex-wrap: wrap; }

.pm-plot-shell {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  overflow-x: auto;
  padding: 8px 0;
}

.pm-plot-canvas {
  position: relative;
  width: 100%;
  min-width: 860px;
  min-height: 340px;
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  overflow: visible;
}

.pm-plot-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.pm-quad-core {
  fill: rgba(21, 128, 61, 0.055);
}

.pm-grid-line {
  stroke: var(--pc-border);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}

.pm-axis-mid {
  stroke: var(--vp-c-text-3);
  stroke-width: 1.25;
  stroke-dasharray: 5 4;
  opacity: 0.7;
}

.pm-plot-frame {
  fill: none;
  stroke: var(--pc-border);
  stroke-width: 1.2;
}

.pm-diag-line {
  stroke: var(--vp-c-brand-1);
  stroke-width: 1;
  stroke-dasharray: 4 5;
  opacity: 0.3;
}

.pm-tick-txt {
  font-size: 11px;
  fill: var(--pc-muted);
}

.pm-axis-title {
  font-size: 12px;
  font-weight: 600;
  fill: var(--vp-c-text-2);
}

.pm-quad-label {
  font-size: 11px;
  font-weight: 600;
  fill: var(--vp-c-text-3);
  opacity: 0.78;
}

.pm-quad-core-txt {
  fill: var(--pc-ok);
}

.pm-nodes-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  isolation: isolate;
  z-index: 1;
}

.pm-avatar-node {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: auto;
  border-radius: 50%;
  padding: 1px;
  background: rgba(255, 255, 255, 0.85);
  border: 2px solid #2563eb;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.dark .pm-avatar-node {
  background: rgba(30, 32, 40, 0.86);
}

.pm-avatar-node.ring-leg { border-color: #d97706; }
.pm-avatar-node.ring-nonleg { border-color: #2563eb; }
.pm-avatar-node.ring-warn { border-color: #dc2626; }

.pm-avatar-node img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.pm-avatar-node:hover,
.pm-avatar-node.is-hovered {
  z-index: 260 !important;
  transform: translate(-50%, -50%) scale(1.24);
  box-shadow: 0 0 0 3px var(--vp-c-brand-soft), 0 8px 18px rgba(15, 23, 42, 0.24);
}

.pm-avatar-node.is-dim {
  opacity: 0.34;
}

.pm-tether {
  stroke: var(--vp-c-text-3);
  stroke-width: 1;
  stroke-dasharray: 2 2;
  opacity: 0.35;
}

.pm-tether.active {
  stroke: var(--vp-c-brand-1);
  stroke-width: 1.6;
  opacity: 0.9;
}

.pm-tether-dot {
  fill: var(--vp-c-text-3);
  opacity: 0.45;
}

.pm-tether-dot.active {
  fill: var(--vp-c-brand-1);
  opacity: 1;
}

.pm-tooltip {
  position: absolute;
  transform: translate(-50%, calc(-100% - 28px));
  z-index: 320;
  pointer-events: none;
  min-width: 184px;
  padding: 8px 11px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: color-mix(in srgb, var(--pc-surface) 95%, transparent);
  backdrop-filter: blur(8px);
  box-shadow: var(--pc-shadow-md);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.pm-tooltip.below {
  transform: translate(-50%, 28px);
}

.pm-tooltip.align-left {
  transform: translate(-12%, calc(-100% - 28px));
}

.pm-tooltip.below.align-left {
  transform: translate(-12%, 28px);
}

.pm-tooltip.align-right {
  transform: translate(-88%, calc(-100% - 28px));
}

.pm-tooltip.below.align-right {
  transform: translate(-88%, 28px);
}

.pm-tip-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-1);
}

.pm-tip-rank {
  font-size: var(--pc-fs-xs);
  font-weight: 800;
  color: var(--vp-c-brand-1);
  font-variant-numeric: tabular-nums;
}

.pm-tip-metrics {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.pm-tip-metrics b {
  color: var(--vp-c-text-1);
}

/* 榜单 */
.pm-list-panel {
  font-size: 14px;
  line-height: 1.5;
  color: var(--pc-muted);
}
.pm-head, .pm-row {
  display: grid;
  grid-template-columns: minmax(0, 1.24fr) minmax(0, 1.06fr) minmax(108px, .6fr) minmax(0, 1.68fr);
  gap: 6px 16px;
  align-items: center;
  padding: 12px 6px;
  overflow-wrap: anywhere;
}
.pm-head { padding-block: 5px; background: var(--pc-card-bg); font-weight: 600; }
.pm-row { border-top: 1px solid var(--keyline); position: relative; }
.pm-row:is(:hover, :focus-within, .is-linked) {
  background: var(--tint);
  box-shadow: inset 3px 0 var(--accent);
}
.pm-row :is(strong, b), .pm-name { color: var(--vp-c-text-1); }
.pm-identity, .pm-types, .pm-components { display: flex; align-items: center; gap: 8px; }
.pm-place { min-width: 32px; text-align: center; font-size: 17px; font-weight: 700; }
.pm-place.podium, .pm-score strong { color: var(--accent); }
.pm-place small { display: block; font-size: 12px; line-height: 1.1; }
.pm-name { display: block; font-size: 16px; font-weight: 700; text-align: start; overflow-wrap: anywhere; }
.pm-name::after { content: ''; position: absolute; inset: 0; }
.pm-types { gap: 3px 5px; flex-wrap: wrap; margin-top: 3px; }
.pm-action, .pm-score, .pm-breakdown { display: grid; gap: 3px; }
.pm-action strong { font-size: 15px; }
.pm-score strong { font-size: 19px; line-height: 1.25; }
.pm-track { max-width: 90px; background: var(--pc-border); border-radius: 3px; }
.pm-track i { height: 5px; background: var(--accent); border-radius: inherit; display: block; }
.pm-mobile { display: none; }
.pm-components { flex-wrap: wrap; gap: 0 16px; }
.pm-gains { display: grid; grid-template-columns: 1fr .94fr 1.1fr; gap: 6px; }
.pm-gains span { display: flex; flex-direction: column; justify-content: space-between; }
.pm-row .loss { color: var(--pc-warn); }
.pm-hits { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.pm-hits small { display: block; font-size: 13px; white-space: nowrap; }
.pm-hits > :only-child small { display: inline; margin-inline-start: 6px; font-size: inherit; }
.pm-hits > :only-child { grid-column: 1 / -1; }

@container (max-width: 900px) {
  .pm-legend { margin-left: 0; }
  .pm-head, .pm-track { display: none; }
  .pm-mobile { display: block; }
  .pm-row { grid-template-columns: minmax(0, 1fr) auto; gap: 6px 8px; }
  .pm-action { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; }
  .pm-score { grid-area: 1 / 2; text-align: end; max-width: 130px; }
  .pm-identity { gap: 6px; }
  .pm-breakdown { grid-column: 1 / -1; }
  .pm-gains { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (max-width: 480px) {
  .pm-settings .pm-steps { display: grid; width: 100%; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 3px; }
  .pm-settings .pm-steps .pc-tab { padding-inline: 0; white-space: nowrap; }
  .pm-wrap .pm-search { gap: 4px 8px; }
  .pm-search .pc-input { max-width: 100%; font-size: 16px; }
  .pm-search [role="status"] { margin-inline-start: 0; }
  .pm-row { padding-inline: 2px; }
  .pm-place { min-width: 26px; font-size: 15px; }
  .pm-score strong { font-size: 16px; }
  .pm-score { max-width: 104px; }
  .pm-context { padding: 6px 10px; gap: 0; }
  .pm-identity { gap: 4px; }
  .pm-identity > div:last-child { min-width: 0; }
  .pm-hits, .pm-gains { font-size: 13px; }
  .pm-settings .pc-tab { padding-inline: 6px; }
}
@container (max-width: 300px) {
  .pm-settings .pm-steps .pc-tab { font-size: 13px; }
  .pm-identity { flex-wrap: wrap; }
  .pm-gains { grid-template-columns: 1fr; gap: 1px; }
  .pm-gains span { flex-direction: row; }
}
@media (prefers-reduced-motion: reduce) {
  .pm-avatar-node, .pm-avatar-node img { transition: none; }
}
</style>
