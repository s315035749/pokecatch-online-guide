<script setup lang="ts">
import { computed, ref } from 'vue';
import typeTiersData from '../../data/type-tiers.json';
import metaData from '../../data/meta.json';
import {
  typeBuild,
  typeCategory,
  typeDim
} from '../utils/pageContext';
import { openQuickDex } from '../utils/quickDex';
import { getTypeTextColor } from '../utils/typeColor';
import { relaxScatterPoints } from '../utils/scatterRelax';
import { useLocale } from '../utils/i18n';
import PokemonSlot from './PokemonSlot.vue';

const { t, pokeName, typeName } = useLocale();
const turnUnit = computed(() => t('t', 't', 'ターン'));

interface BucketStats {
  cnt: number[];
  val: (number | null)[];
}

interface BuildStats100 {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
  maxHp: number;
}

interface BuildProfile {
  dpr: number;
  surv: number;
  off: BucketStats;
  def: BucketStats;
}

interface TypePokemon {
  id: number;
  num: number;
  spriteId: number;
  nameZh: string;
  types: string[];
  typesZh: string[];
  isLegend: boolean;
  bst: number;
  stats100: {
    r0: BuildStats100;
    max: BuildStats100;
  };
}

interface TypeMemberScore {
  id: number;
  r0: BuildProfile;
  max: BuildProfile;
}

interface TypeGroup {
  key: string;
  zh: string;
  color: string;
  totalFinalCount: number;
  legendCount: number;
  regularCount: number;
  members: TypeMemberScore[];
}

const rawData = typeTiersData as unknown as {
  pokemon: TypePokemon[];
  types: TypeGroup[];
};

const typeMap = metaData.types as Record<string, { key: string; zh: string; color: string }>;

const offLabels = computed(() => ['4×', '2×', '1×', t('抗', 'Res', '耐性')]);
const defLabels = computed(() => [t('被克', 'Weak', '弱点'), '1×', t('抗', 'Res', '耐性')]);

const selectedType = ref<string>(rawData.types?.[0]?.key || 'fire');
const zoomMode = ref<'full' | 'focus'>('full');
const dim = typeDim;
const build = typeBuild;
const category = typeCategory;

const pokemonById = computed(() => {
  const map = new Map<number, TypePokemon>();
  for (const p of rawData.pokemon || []) map.set(p.id, p);
  return map;
});

const currentTypeGroup = computed(
  () => rawData.types?.find((t) => t.key === selectedType.value) || rawData.types?.[0]
);

function typeBadgeCount(t: TypeGroup): number {
  if (category.value === 'legend') return t.legendCount;
  if (category.value === 'regular') return t.regularCount;
  return t.totalFinalCount;
}

interface EnrichedItem {
  mon: TypePokemon;
  profile: BuildProfile;
  stats100: BuildStats100;
  comboNorm: number;
  dprNorm: number;
  survNorm: number;
}

const activeList = computed<EnrichedItem[]>(() => {
  const grp = currentTypeGroup.value;
  if (!grp) return [];
  const bKey = build.value;
  const rows = (grp.members || [])
    .map((m) => {
      const mon = pokemonById.value.get(m.id);
      return mon ? { mon, profile: m[bKey], stats100: mon.stats100[bKey] } : null;
    })
    .filter((x): x is { mon: TypePokemon; profile: BuildProfile; stats100: BuildStats100 } => Boolean(x))
    .filter(({ mon }) => {
      if (category.value === 'legend') return mon.isLegend;
      if (category.value === 'regular') return !mon.isLegend;
      return true;
    });

  if (!rows.length) return [];
  const maxDpr = Math.max(1, ...rows.map((r) => r.profile.dpr));
  const maxSurv = Math.max(0.01, ...rows.map((r) => r.profile.surv));

  const enriched: EnrichedItem[] = rows.map(({ mon, profile, stats100 }) => {
    const dprNorm = (profile.dpr / maxDpr) * 100;
    const survNorm = (profile.surv / maxSurv) * 100;
    return {
      mon,
      profile,
      stats100,
      comboNorm: dprNorm * 0.5 + survNorm * 0.5,
      dprNorm,
      survNorm
    };
  });

  if (dim.value === 'dpr') {
    enriched.sort((a, b) => b.profile.dpr - a.profile.dpr || b.profile.surv - a.profile.surv || a.mon.id - b.mon.id);
  } else if (dim.value === 'surv') {
    enriched.sort((a, b) => b.profile.surv - a.profile.surv || b.profile.dpr - a.profile.dpr || a.mon.id - b.mon.id);
  } else {
    enriched.sort((a, b) => b.comboNorm - a.comboNorm || b.profile.dpr - a.profile.dpr || a.mon.id - b.mon.id);
  }
  return enriched;
});

// =========================================================================
// 二维象限散点图：横轴 = 最终 DPR，纵轴 = 最终生存（回合）
// =========================================================================
const PLOT_W = 860;
const PLOT_H = 440;
const PAD_L = 56;
const PAD_R = 28;
const PAD_T = 26;
const PAD_B = 42;

const avatarPx = computed(() => {
  const n = activeList.value.length;
  if (n <= 18) return 52;
  if (n <= 34) return 44;
  return 36;
});

function niceCeil(val: number, stepOptions: number[]): number {
  for (const step of stepOptions) {
    if (val <= step * 6) {
      return Math.ceil(val / step) * step;
    }
  }
  const big = stepOptions[stepOptions.length - 1];
  return Math.ceil(val / big) * big;
}

function medianOf(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const medians = computed(() => {
  const xs = activeList.value.map((i) => i.profile.dpr);
  const ys = activeList.value.map((i) => i.profile.surv);
  return { x: medianOf(xs), y: medianOf(ys) };
});

const bounds = computed(() => {
  const list = activeList.value;
  if (!list.length) return { minX: 0, maxX: 500, minY: 0, maxY: 10 };
  const xs = list.map((i) => i.profile.dpr);
  const ys = list.map((i) => i.profile.surv);
  const hiX = Math.max(...xs);
  const hiY = Math.max(...ys);

  if (zoomMode.value === 'full') {
    const maxX = Math.max(100, niceCeil(hiX * 1.08, [25, 50, 100, 200, 250]));
    const maxY = Math.max(4, niceCeil(hiY * 1.1, [1, 2, 5, 10]));
    return { minX: 0, maxX, minY: 0, maxY };
  }

  const loX = Math.min(...xs);
  const loY = Math.min(...ys);
  const spanX = Math.max(40, hiX - loX);
  const spanY = Math.max(1.5, hiY - loY);
  const stepX = spanX <= 150 ? 20 : spanX <= 400 ? 50 : 100;
  const stepY = spanY <= 6 ? 1 : spanY <= 15 ? 2 : 5;
  return {
    minX: Math.max(0, Math.floor((loX - spanX * 0.08) / stepX) * stepX),
    maxX: Math.ceil((hiX + spanX * 0.08) / stepX) * stepX,
    minY: Math.max(0, Math.floor((loY - spanY * 0.08) / stepY) * stepY),
    maxY: Math.ceil((hiY + spanY * 0.08) / stepY) * stepY
  };
});

function toPlotX(v: number, b = bounds.value): number {
  const innerW = PLOT_W - PAD_L - PAD_R;
  const ratio = (v - b.minX) / Math.max(1, b.maxX - b.minX);
  return PAD_L + Math.max(0, Math.min(1, ratio)) * innerW;
}

function toPlotY(v: number, b = bounds.value): number {
  const innerH = PLOT_H - PAD_T - PAD_B;
  const ratio = (v - b.minY) / Math.max(0.1, b.maxY - b.minY);
  return PAD_T + (1 - Math.max(0, Math.min(1, ratio))) * innerH;
}

function buildTicks(min: number, max: number, count = 4): number[] {
  const span = max - min;
  const rawStep = span / count;
  const candidates = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500];
  const step = candidates.find((c) => c >= rawStep) || 500;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 0.01; v += step) {
    out.push(Number(v.toFixed(1)));
  }
  return out;
}

const xTicks = computed(() => buildTicks(bounds.value.minX, bounds.value.maxX, 5));
const yTicks = computed(() => buildTicks(bounds.value.minY, bounds.value.maxY, 5));

const hoveredId = ref<number | null>(null);

const plotNodes = computed(() => {
  const raw = activeList.value.map((item, idx) => ({
    item,
    rank: idx + 1,
    rawX: toPlotX(item.profile.dpr),
    rawY: toPlotY(item.profile.surv)
  }));
  const r = avatarPx.value * 0.48;
  return relaxScatterPoints(raw, {
    minDist: Math.round(avatarPx.value * 0.8),
    minX: PAD_L + r,
    maxX: PLOT_W - PAD_R - r,
    minY: PAD_T + r,
    maxY: PLOT_H - PAD_B - r
  });
});

const hoveredNode = computed(() =>
  hoveredId.value === null ? null : plotNodes.value.find((n) => n.item.mon.id === hoveredId.value) || null
);

function spriteSrc(mon: TypePokemon): string {
  return `${import.meta.env.BASE_URL}sprites/pokemon/${mon.spriteId}.png`;
}

function onSpriteError(e: Event, mon: TypePokemon) {
  const img = e.target as HTMLImageElement | null;
  if (!img) return;
  if (!img.dataset.fallbackMirror) {
    img.dataset.fallbackMirror = '1';
    img.src = `${import.meta.env.BASE_URL}sprites/pokemon/${mon.spriteId}.png`;
    return;
  }
  if (!img.dataset.fallbackBase && mon.spriteId !== mon.num) {
    img.dataset.fallbackBase = '1';
    img.src = `${import.meta.env.BASE_URL}sprites/pokemon/${mon.num}.png`;
  }
}

function formatTooltip(n: { item: EnrichedItem; rank: number }): string {
  const { mon, profile } = n.item;
  const offTxt = offLabels.value.map((l, i) => `${l}:${profile.off.val[i] ?? '-'}`).join(' / ');
  const defTxt = defLabels.value.map((l, i) => `${l}:${profile.def.val[i] != null ? `${profile.def.val[i]}${turnUnit.value}` : '-'}`).join(' / ');
  return `#${n.rank} ${pokeName(mon.id, mon.nameZh)} · DPR ${profile.dpr} (${offTxt}) · ${t('生存', 'Surv', '耐久')} ${profile.surv}${turnUnit.value} (${defTxt})`;
}

const maxListDpr = computed(() => Math.max(1, ...activeList.value.map((i) => i.profile.dpr)));
const maxListSurv = computed(() => Math.max(0.1, ...activeList.value.map((i) => i.profile.surv)));
</script>

<template>
  <div class="tt-wrap">
    <!-- 18 属性选择条 -->
    <div class="tt-type-panel">
      <div class="tt-type-grid" role="group" :aria-label="t('切换宝可梦属性', 'Select Pokémon type', 'タイプを切り替える')">
        <button
          v-for="tg in rawData.types"
          :key="tg.key"
          type="button"
          :aria-pressed="selectedType === tg.key"
          class="tt-type-btn"
          :class="{ active: selectedType === tg.key }"
          :style="
            selectedType === tg.key
              ? { backgroundColor: tg.color, borderColor: tg.color, color: getTypeTextColor(tg.key) }
              : { '--type-color': tg.color }
          "
          @click="selectedType = tg.key"
        >
          <span class="tt-type-dot" :style="{ backgroundColor: selectedType === tg.key ? 'currentColor' : tg.color }" />
          <span>{{ typeName(tg.key, tg.zh) }}</span>
          <span class="tt-type-cnt">{{ typeBadgeCount(tg) }}</span>
        </button>
      </div>
    </div>

    <div class="tt-basis">
      <span>{{ build === 'max' ? t('Lv.100 · 单味 R5 · 仅非传说用异色', 'Lv.100 · Single flavor R5 · Shiny for non-legendaries only', 'Lv.100・味1種類・R5・伝説以外のみ色違い') : t('Lv.100 · 裸 R0', 'Lv.100 · Base R0', 'Lv.100・未強化 R0') }}</span>
      <span>{{ t('无天气', 'No weather', '天候なし') }} · {{ typeTiersData.roundsPerPair }} {{ t('回合/对局', 'rounds per matchup', 'ターン／対戦') }} · v{{ typeTiersData.gameVersion }}</span>
    </div>

    <!-- 1. 二维纯图标散点图（X=输出 DPR, Y=生存回合，点击图标直接跳转图鉴） -->
    <details v-if="dim === 'combo' && activeList.length" class="tt-chart-panel">
      <summary>{{ t('输出与生存分布', 'Damage and survival distribution', '火力と耐久の分布') }}</summary>
        <div class="tt-ctrl-group">
          <div class="tt-legend">
            <span class="tt-leg-item"><i class="tt-dot ring-leg" />{{ t('传说 / 幻兽', 'Legendary / Mythical', '伝説・幻') }}</span>
            <span class="tt-leg-item"><i class="tt-dot ring-nonleg" />{{ t('非传说', 'Non-Legendary', '伝説・幻以外') }}</span>
          </div>
          <div class="pc-tabs" role="tablist" :aria-label="t('切换坐标范围', 'Switch plot range', 'グラフの範囲を切り替える')">
            <button type="button" class="pc-tab" :class="{ active: zoomMode === 'full' }" role="tab" :aria-selected="zoomMode === 'full'" @click="zoomMode = 'full'">
              {{ t('全图分布', 'Full Range', '全体表示') }}
            </button>
            <button type="button" class="pc-tab" :class="{ active: zoomMode === 'focus' }" role="tab" :aria-selected="zoomMode === 'focus'" @click="zoomMode = 'focus'">
              {{ t('聚焦分布区', 'Zoom Cluster', '分布を拡大') }}
            </button>
          </div>
        </div>
      <div class="tt-plot-shell">
        <div class="tt-plot-canvas" :style="{ aspectRatio: `${PLOT_W} / ${PLOT_H}` }">
          <svg
            class="tt-plot-svg"
            :viewBox="`0 0 ${PLOT_W} ${PLOT_H}`"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <!-- 右上高攻高耐核心象限微亮底色 -->
            <rect
              v-if="medians.x <= bounds.maxX && medians.y <= bounds.maxY"
              :x="toPlotX(Math.max(medians.x, bounds.minX))"
              :y="toPlotY(bounds.maxY)"
              :width="Math.max(0, toPlotX(bounds.maxX) - toPlotX(Math.max(medians.x, bounds.minX)))"
              :height="Math.max(0, toPlotY(Math.max(medians.y, bounds.minY)) - toPlotY(bounds.maxY))"
              class="tt-quad-core"
            />

            <g v-for="xt in xTicks" :key="`gx-${xt}`">
              <line :x1="toPlotX(xt)" :y1="PAD_T" :x2="toPlotX(xt)" :y2="PLOT_H - PAD_B" class="tt-grid-line" />
              <text :x="toPlotX(xt)" :y="PLOT_H - PAD_B + 16" text-anchor="middle" class="tt-tick-txt">
                {{ xt }}
              </text>
            </g>

            <g v-for="yt in yTicks" :key="`gy-${yt}`">
              <line :x1="PAD_L" :y1="toPlotY(yt)" :x2="PLOT_W - PAD_R" :y2="toPlotY(yt)" class="tt-grid-line" />
              <text :x="PAD_L - 8" :y="toPlotY(yt) + 4" text-anchor="end" class="tt-tick-txt">
                {{ yt }}{{ t('t', 't', 'T') }}
              </text>
            </g>

            <!-- 样本中位数十字参照线 -->
            <line
              v-if="medians.x >= bounds.minX && medians.x <= bounds.maxX"
              :x1="toPlotX(medians.x)"
              :y1="PAD_T"
              :x2="toPlotX(medians.x)"
              :y2="PLOT_H - PAD_B"
              class="tt-axis-mid"
            />
            <line
              v-if="medians.y >= bounds.minY && medians.y <= bounds.maxY"
              :x1="PAD_L"
              :y1="toPlotY(medians.y)"
              :x2="PLOT_W - PAD_R"
              :y2="toPlotY(medians.y)"
              class="tt-axis-mid"
            />

            <rect
              :x="PAD_L"
              :y="PAD_T"
              :width="PLOT_W - PAD_L - PAD_R"
              :height="PLOT_H - PAD_T - PAD_B"
              class="tt-plot-frame"
            />

            <text :x="PLOT_W - PAD_R - 10" :y="PAD_T + 16" text-anchor="end" class="tt-quad-label tt-quad-core-txt">
              {{ t('攻守双强', 'Balanced Powerhouse', '高火力・高耐久') }}
            </text>
            <text :x="PAD_L + 10" :y="PAD_T + 16" text-anchor="start" class="tt-quad-label">{{ t('高耐偏守', 'Bulky Tank', '耐久重視') }}</text>
            <text :x="PLOT_W - PAD_R - 10" :y="PLOT_H - PAD_B - 10" text-anchor="end" class="tt-quad-label">
              {{ t('高攻脆皮', 'Glass Cannon', '高火力・低耐久') }}
            </text>
            <text :x="PAD_L + 10" :y="PLOT_H - PAD_B - 10" text-anchor="start" class="tt-quad-label">{{ t('双低过渡', 'Early Transitional', 'つなぎ役') }}</text>

            <text :x="(PAD_L + PLOT_W - PAD_R) / 2" :y="PLOT_H - 6" text-anchor="middle" class="tt-axis-title">
              {{ t('输出 DPR（每回合加权伤害）→', 'Output DPR (Weighted Damage / Turn) →', '火力 DPR（1ターンの加重ダメージ）→') }}
            </text>
            <text
              x="16"
              :y="(PAD_T + PLOT_H - PAD_B) / 2"
              text-anchor="middle"
              :transform="`rotate(-90 16 ${(PAD_T + PLOT_H - PAD_B) / 2})`"
              class="tt-axis-title"
            >
              {{ t('↑ 生存能力（等效回合）', '↑ Survivability (Effective Turns)', '↑ 耐久（換算ターン数）') }}
            </text>

            <!-- 碰撞避让后的轻引导线（仅偏移 >6px 时显示） -->
            <g v-for="n in plotNodes" :key="`tether-${n.item.mon.id}`">
              <template v-if="n.drifted">
                <line
                  :x1="n.rawX"
                  :y1="n.rawY"
                  :x2="n.x"
                  :y2="n.y"
                  class="tt-tether"
                  :class="{ active: hoveredId === n.item.mon.id }"
                />
                <circle :cx="n.rawX" :cy="n.rawY" r="2.2" class="tt-tether-dot" :class="{ active: hoveredId === n.item.mon.id }" />
              </template>
            </g>
          </svg>

          <!-- 纯头像点击层（支持双向联动高亮 + 悬浮数据卡） -->
          <div class="tt-nodes-layer">
            <button
              v-for="n in plotNodes"
              :key="`node-${n.item.mon.id}`"
              type="button"
              class="tt-avatar-node"
              :class="[
                n.item.mon.isLegend ? 'ring-leg' : 'ring-nonleg',
                {
                  'is-hovered': hoveredId === n.item.mon.id,
                  'is-dim': hoveredId !== null && hoveredId !== n.item.mon.id
                }
              ]"
              :style="{
                left: `${(n.x / PLOT_W) * 100}%`,
                top: `${(n.y / PLOT_H) * 100}%`,
                width: `${avatarPx}px`,
                height: `${avatarPx}px`,
                zIndex: hoveredId === n.item.mon.id ? 260 : Math.max(1, activeList.length + 10 - n.rank)
              }"
              :aria-label="formatTooltip(n)"
              @mouseenter="hoveredId = n.item.mon.id"
              @mouseleave="hoveredId = null"
              @focus="hoveredId = n.item.mon.id"
              @blur="hoveredId = null"
              @click="openQuickDex(n.item.mon.id)"
            >
              <img
                :src="spriteSrc(n.item.mon)"
                :alt="pokeName(n.item.mon.id, n.item.mon.nameZh)"
                loading="lazy"
                @error="onSpriteError($event, n.item.mon)"
              />
            </button>

            <!-- 精致悬浮数据卡 -->
            <div
              v-if="hoveredNode"
              class="tt-tooltip"
              :class="{ 'below': hoveredNode.y < 110, 'align-left': hoveredNode.x < 160, 'align-right': hoveredNode.x > PLOT_W - 180 }"
              :style="{
                left: `${(hoveredNode.x / PLOT_W) * 100}%`,
                top: `${(hoveredNode.y / PLOT_H) * 100}%`
              }"
            >
              <div class="tt-tip-head">
                <span class="tt-tip-rank">#{{ hoveredNode.rank }}</span>
                <strong>{{ pokeName(hoveredNode.item.mon.id, hoveredNode.item.mon.nameZh) }}</strong>
              </div>
              <div class="tt-tip-metrics">
                <span>{{ t('输出 DPR', 'DPR', '火力 DPR') }} <b>{{ hoveredNode.item.profile.dpr }}</b></span>
                <span>{{ t('生存', 'Surv', '耐久') }} <b>{{ hoveredNode.item.profile.surv }}{{ turnUnit }}</b></span>
              </div>
              <div class="tt-tip-hint">{{ t('点击查看临时图鉴', 'Click for Quick Pokédex', 'タップでミニ図鑑を開く') }}</div>
            </div>
          </div>
        </div>
      </div>
    </details>

    <section class="tt-list-panel" :aria-label="t('属性强度排行榜', 'Type rankings', 'タイプ別ランキング')">
      <div class="tt-heading" aria-live="polite">
        <strong>{{ typeName(selectedType) }} · {{ activeList.length }} {{ t('只', 'Pokémon', '匹') }}</strong>
        <span v-if="dim === 'combo'">{{ t('输出和生存分别按本组最高值折算，各占 50%。', 'Damage and survival each count for 50%, relative to the best value in this group.', '火力と耐久をそれぞれグループ内の最高値を基準に換算し、50%ずつ評価します。') }}</span>
        <span v-else>{{ t('括号内为对应倍率的样本数。', 'Counts in parentheses show the sample size for each matchup.', '括弧内は各倍率のサンプル数です。') }}</span>
      </div>
      <div v-if="!activeList.length" class="tt-empty">{{ t('当前筛选暂无收录宝可梦', 'No Pokémon match current filter', 'この条件に合うポケモンはいません。') }}</div>
      <div v-else class="tt-rows">
        <div
          v-for="(item, idx) in activeList"
          :key="`${selectedType}-${build}-${dim}-${item.mon.id}`"
          class="tt-row"
          :class="{ 'is-linked': hoveredId === item.mon.id }"
          @mouseenter="hoveredId = item.mon.id"
          @mouseleave="hoveredId = null"
          @click="openQuickDex(item.mon.id)"
        >
          <div class="tt-row-left">
            <span class="tt-row-rank" :class="{ top3: idx < 3 }">#{{ idx + 1 }}</span>
            <PokemonSlot :id="item.mon.id" :name="pokeName(item.mon.id, item.mon.nameZh)" size="sm" variant="avatar" />
            <div class="tt-row-ident">
              <div class="tt-row-name-line">
                <span class="pc-meta">№{{ item.mon.num }}</span>
                <strong class="tt-name-txt">{{ pokeName(item.mon.id, item.mon.nameZh) }}</strong>
                <span
                  v-for="(tz, ti) in item.mon.typesZh"
                  :key="tz"
                  class="pc-type-pill"
                  :data-type="item.mon.types[ti]"
                  :style="{
                    backgroundColor: typeMap[item.mon.types[ti]]?.color || '#64748b',
                    color: getTypeTextColor(item.mon.types[ti])
                  }"
                >
                  {{ typeName(item.mon.types[ti], tz) }}
                </span>
              </div>
              <div class="tt-row-sub">
                <span>HP {{ item.stats100.maxHp }}</span> ·
                <span>{{ t('攻', 'Atk', '攻撃') }} {{ item.stats100.atk }}</span> ·
                <span>{{ t('特攻', 'SpA', '特攻') }} {{ item.stats100.spa }}</span> ·
                <span>{{ t('速', 'Spe', '素早さ') }} {{ item.stats100.spe }}</span>
              </div>
            </div>
          </div>

          <div class="tt-row-scores">
            <template v-if="dim === 'combo'">
              <strong class="tt-total">{{ t('综合', 'Score', '総合') }} {{ item.comboNorm.toFixed(1) }}</strong>
              <div class="tt-combo-pair">
                <div class="tt-metric-box">
                  <div class="tt-metric-head">
                    <span>{{ t('输出 DPR', 'DPR', '火力 DPR') }}</span>
                    <b>{{ item.profile.dpr }}</b>
                  </div>
                  <div class="tt-bar-track">
                    <div
                      class="tt-bar-fill dpr"
                      :style="{ width: `${Math.min(100, (item.profile.dpr / maxListDpr) * 100)}%` }"
                    />
                  </div>
                </div>
                <div class="tt-metric-box">
                  <div class="tt-metric-head">
                    <span>{{ t('生存回合', 'Survival', '耐久ターン') }}</span>
                    <b>{{ item.profile.surv }}{{ turnUnit }}</b>
                  </div>
                  <div class="tt-bar-track">
                    <div
                      class="tt-bar-fill surv"
                      :style="{ width: `${Math.min(100, (item.profile.surv / maxListSurv) * 100)}%` }"
                    />
                  </div>
                </div>
              </div>
            </template>

            <template v-else-if="dim === 'dpr'">
              <div class="tt-main-val">
                <span class="tt-score-lbl">{{ t('输出 DPR', 'DPR', '火力 DPR') }}</span>
                <strong class="tt-score-num">{{ item.profile.dpr }}</strong>
              </div>
              <div class="tt-sub-chips">
                <span v-for="(lbl, bi) in offLabels" :key="lbl" class="tt-bd-chip">
                  {{ lbl }}
                  <b>{{ item.profile.off.val[bi] ?? '-' }}</b>
                  <i>({{ item.profile.off.cnt[bi] }})</i>
                </span>
              </div>
            </template>

            <template v-else>
              <div class="tt-main-val">
                <span class="tt-score-lbl">{{ t('生存回合', 'Survival', '耐久ターン') }}</span>
                <strong class="tt-score-num">{{ item.profile.surv }}{{ turnUnit }}</strong>
              </div>
              <div class="tt-sub-chips">
                <span v-for="(lbl, bi) in defLabels" :key="lbl" class="tt-bd-chip">
                  {{ lbl }}
                  <b>{{ item.profile.def.val[bi] != null ? `${item.profile.def.val[bi]}${turnUnit}` : '-' }}</b>
                  <i>({{ item.profile.def.cnt[bi] }})</i>
                </span>
              </div>
            </template>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tt-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
  container-type: inline-size;
  font-variant-numeric: tabular-nums;
  --pc-fs-xs: 14px;
}

.tt-type-grid {
  display: grid;
  grid-template-columns: repeat(9, minmax(0, 1fr));
  gap: 4px;
}
.tt-type-btn {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  padding: 5px 7px;
  min-height: 40px;
  font-size: 14px;
  font-weight: 600;
  border-bottom: 2px solid var(--keyline);
  background: var(--tint);
  border-radius: 4px;
  cursor: pointer;
}
.tt-type-btn:hover { border-color: var(--type-color); }
.tt-type-btn.active { font-weight: 800; box-shadow: inset 0 -3px #0003; }
.tt-type-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.tt-type-cnt {
  opacity: 0.78;
  font-variant-numeric: tabular-nums;
}

.tt-basis {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 16px;
  color: var(--pc-muted);
  font-size: 14px;
}

.tt-ctrl-group, .tt-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
}

.tt-leg-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}


.tt-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid currentColor;
  display: inline-block;
}
.tt-dot.ring-leg { border-color: #d97706; background: rgba(217, 119, 6, 0.22); }
.tt-dot.ring-nonleg { border-color: #2563eb; background: rgba(37, 99, 235, 0.2); }

/* 二维图 */
.tt-chart-panel {
  padding: 12px 14px;
}

.tt-plot-shell {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  overflow: visible;
}

.tt-plot-canvas {
  position: relative;
  width: 100%;
  min-height: 340px;
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  overflow: visible;
}

.tt-plot-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.tt-quad-core {
  fill: rgba(21, 128, 61, 0.055);
}

.tt-grid-line {
  stroke: var(--pc-border);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}

.tt-axis-mid {
  stroke: var(--vp-c-text-3);
  stroke-width: 1.25;
  stroke-dasharray: 5 4;
  opacity: 0.72;
}

.tt-plot-frame {
  fill: none;
  stroke: var(--pc-border);
  stroke-width: 1.2;
}

.tt-tick-txt {
  font-size: 11px;
  fill: var(--pc-muted);
}

.tt-axis-title {
  font-size: 12px;
  font-weight: 600;
  fill: var(--vp-c-text-2);
}

.tt-quad-label {
  font-size: 11px;
  font-weight: 600;
  fill: var(--vp-c-text-3);
  opacity: 0.78;
}

.tt-quad-core-txt {
  fill: var(--pc-ok);
}

.tt-nodes-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  isolation: isolate;
  z-index: 1;
}

.tt-avatar-node {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: auto;
  border-radius: 50%;
  padding: 1px;
  background: rgba(255, 255, 255, 0.86);
  border: 2px solid #2563eb;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.dark .tt-avatar-node {
  background: rgba(30, 32, 40, 0.86);
}

.tt-avatar-node.ring-leg { border-color: #d97706; }
.tt-avatar-node.ring-nonleg { border-color: #2563eb; }

.tt-avatar-node img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.tt-avatar-node:hover,
.tt-avatar-node.is-hovered {
  z-index: 260 !important;
  transform: translate(-50%, -50%) scale(1.24);
  box-shadow: 0 0 0 3px var(--vp-c-brand-soft), 0 8px 18px rgba(15, 23, 42, 0.24);
}

.tt-avatar-node.is-dim {
  opacity: 0.34;
}

.tt-tether {
  stroke: var(--vp-c-text-3);
  stroke-width: 1;
  stroke-dasharray: 2 2;
  opacity: 0.35;
}

.tt-tether.active {
  stroke: var(--vp-c-brand-1);
  stroke-width: 1.6;
  opacity: 0.9;
}

.tt-tether-dot {
  fill: var(--vp-c-text-3);
  opacity: 0.45;
}

.tt-tether-dot.active {
  fill: var(--vp-c-brand-1);
  opacity: 1;
}

.tt-tooltip {
  position: absolute;
  transform: translate(-50%, calc(-100% - 28px));
  z-index: 320;
  pointer-events: none;
  min-width: 168px;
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

.tt-tooltip.below {
  transform: translate(-50%, 28px);
}

.tt-tooltip.align-left {
  transform: translate(-12%, calc(-100% - 28px));
}

.tt-tooltip.below.align-left {
  transform: translate(-12%, 28px);
}

.tt-tooltip.align-right {
  transform: translate(-88%, calc(-100% - 28px));
}

.tt-tooltip.below.align-right {
  transform: translate(-88%, 28px);
}

.tt-tip-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-1);
}

.tt-tip-rank {
  font-size: var(--pc-fs-xs);
  font-weight: 800;
  color: var(--vp-c-brand-1);
  font-variant-numeric: tabular-nums;
}

.tt-tip-metrics {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.tt-tip-metrics b {
  color: var(--vp-c-text-1);
}

.tt-tip-hint {
  font-size: var(--pc-fs-xs);
  color: var(--vp-c-text-3);
}

/* 榜单列表 */
.tt-chart-panel summary {
  background: var(--tint);
  padding: 8px 12px;
  border-inline-start: 3px solid var(--accent);
  font-weight: 700;
  color: var(--accent);
  cursor: pointer;
}
.tt-chart-panel .pc-tabs { margin-block: 10px; flex-wrap: wrap; }
.tt-chart-panel .tt-plot-shell { overflow-x: auto; padding-block: 8px; }
.tt-plot-canvas { min-width: 860px; }
.tt-heading, .tt-row-left, .tt-row-name-line, .tt-metric-head, .tt-row-sub {
  display: flex;
  align-items: center;
  gap: 4px 8px;
  flex-wrap: wrap;
}
.tt-heading, .tt-metric-head { justify-content: space-between; }
.tt-heading { padding-block: 8px; color: var(--pc-muted); font-size: 14px; }
.tt-heading strong, .tt-total, .tt-score-num, .tt-row-rank.top3 { color: var(--accent); font-size: 16px; }
.tt-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px 18px;
  align-items: center;
  padding: 12px 6px;
  border-top: 1px solid var(--keyline);
  cursor: pointer;
  overflow-wrap: anywhere;
}
.tt-row:is(:hover, :focus-within, .is-linked) { background: var(--tint); box-shadow: inset 3px 0 var(--accent); }
.tt-row-left { flex-wrap: nowrap; }
.tt-row-ident { min-width: 0; }
.tt-row-rank { min-width: 3ch; font-weight: 750; }
.tt-row-sub, .tt-row-rank, .tt-bd-chip i, .tt-empty { color: var(--pc-muted); font-size: 14px; font-style: normal; }
.tt-row-sub { margin-top: 4px; gap: 2px 4px; }
.tt-row-sub span { white-space: nowrap; }
.tt-row-scores { display: grid; gap: 6px; font-size: 14px; }
.tt-combo-pair, .tt-sub-chips { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 14px; }
.tt-bar-track { margin-top: 4px; height: 6px; background: var(--keyline); }
.tt-bar-fill { height: 100%; background: var(--accent); }
.tt-bar-fill.surv { background: var(--pc-ok); }
.tt-main-val { display: flex; align-items: baseline; gap: 8px; }
@container (max-width: 990px) {
  .tt-type-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); }
}
@container (max-width: 670px) {
  .tt-type-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .tt-row { grid-template-columns: minmax(0, 1fr); }
  .tt-legend { margin: 0; gap: 4px 12px; }
}
@container (min-width: 300px) and (max-width: 380px) {
  .tt-type-btn { padding-inline: 4px; gap: 2px; }
  .tt-type-dot { display: none; }
}
@container (max-width: 299px) {
  .tt-type-btn { display: grid; grid-template-columns: auto 1fr; padding: 4px; gap: 2px; }
  .tt-type-cnt { grid-column: 2; }
}
@media (prefers-reduced-motion: reduce) { .tt-avatar-node { transition: none; } }
</style>
