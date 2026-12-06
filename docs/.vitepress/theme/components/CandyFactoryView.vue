<script setup lang="ts">
import { computed, ref } from 'vue';
import candyData from '../../data/candy-factory.json';
import { candyGoal } from '../utils/pageContext';
import { getTypeTextColor } from '../utils/typeColor';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import PokemonSlot from './PokemonSlot.vue';
import TeamAvatarStrip from './TeamAvatarStrip.vue';

const { isEn, t, tf, pokeName, typeName } = useLocale();
const { trFlavor, trTierLabel, trCandyItem } = useDomainI18n();

type TierKey = 'r0' | 't20' | 'r2' | 'r5';

interface TierRunStat {
  avg: number;
  min: number;
  max: number;
  pass50Rate: number;
  xl: number;
  big: number;
  rare: number;
  totalXp: number;
  sellGold: number;
}

interface UnivPerType {
  type: string;
  typeZh: string;
  color: string;
  avg: number;
  min: number;
  max: number;
  pass50Rate: number;
  xl: number;
  big: number;
  totalXp: number;
  sellGold: number;
}

interface UnivTierStat {
  avgFloor: number;
  worstFloor: number;
  worstMinFloor: number;
  worstType: string;
  worstTypeZh: string;
  bestFloor: number;
  bestType: string;
  bestTypeZh: string;
  pass50Types: number;
  fullPass50Types: number;
  overallPass50Rate: number;
  avgBig: number;
  avgXp: number;
  avgSellGold: number;
  perType: UnivPerType[];
}

interface BaselineTeam {
  id: string;
  tierTag: string;
  title: string;
  featured?: boolean;
  recommendedTier: TierKey;
  note: string;
  ids: number[];
  namesZh: string[];
  flavors: string[];
  isLegendFlags: boolean[];
  tiers: Record<TierKey, UnivTierStat>;
}

interface TypeTeam {
  ids: number[];
  namesZh: string[];
  flavors: string[];
  isLegendFlags: boolean[];
  tiers: Record<TierKey, TierRunStat>;
}

interface SubMon {
  id: number;
  nameZh: string;
  flavorZh: string;
  isLegend: boolean;
  soloR2: number;
}

interface TypeGuide {
  type: string;
  typeZh: string;
  color: string;
  enemy: {
    poolSize: number;
    bestOffTypes: { key: string; zh: string; avgMult: number; superPct: number }[];
    resistTypes: { key: string; zh: string; mult: number }[];
    topFoes: { id: number; nameZh: string; typesZh: string[] }[];
  };
  legendTeam: TypeTeam;
  nonLegendTeam: TypeTeam;
  legSubs: SubMon[];
  nonLegSubs: SubMon[];
}

interface MilestoneRow {
  floor: number;
  enemyLv: number;
  enemyRank: number;
  enemyMult: number;
  stepCandyId: string;
  stepCandyQty: number;
  stepDoubled: boolean;
  cumXl: number;
  cumBig: number;
  cumRare: number;
  totalXp: number;
  sellGold: number;
  tag: string;
}

interface ShopRow {
  id: string;
  nameZh: string;
  xp: number;
  baseXp: number;
  price: number;
  sellPrice: number;
  badges: number;
  xpPerGold: number;
}

const data = candyData as unknown as {
  mechanics: Record<string, any>;
  tierLabels: { key: TierKey; label: string }[];
  milestones: MilestoneRow[];
  baselineTeams: BaselineTeam[];
  universalHigh: { legend: BaselineTeam; nonLegend: BaselineTeam };
  specSummary: Record<
    TierKey,
    {
      specLegAvgFloor: number;
      univLegAvgFloor: number;
      legFloorGain: number;
      specLegAvgBig: number;
      univLegAvgBig: number;
      specNonLegAvgFloor: number;
      univNonLegAvgFloor: number;
      nonLegFloorGain: number;
      specNonLegAvgBig: number;
      univNonLegAvgBig: number;
    }
  >;
  types: TypeGuide[];
  candyShop: ShopRow[];
};

const BASE_TEAM_TEXT_EN: Record<string, { tierTag: string; title: string }> = {
  'non-legend': {
    tierTag: '0-Legend Transition',
    title: 'Pure Non-Legendary 6-Mon Team'
  },
  mixed: {
    tierTag: 'Half-Legend Transition',
    title: '3 Legendaries + 3 Regulars Team'
  },
  legend: {
    tierTag: 'Recommended No-Swap',
    title: 'Premium Universal 6-Mon Team (No Daily Swap)'
  }
};

function trMilestoneTag(tag: string) {
  if (!tag || !isEn.value) return tag;
  return tag
    .replace('头像框①', 'Frame ①')
    .replace('头像框②', 'Frame ②')
    .replace('头像框③', 'Frame ③')
    .replace('改掉特大糖', 'Drops XL Candy')
    .replace('25 神奇糖满额', '25 Rare Candy Cap')
    .replace('特大糖×2', 'XL Candy ×2');
}

const activeGoal = candyGoal;
const baseTier = ref<TierKey>('r0');
const expandedBaseIds = ref<Record<string, boolean>>({});

const highTier = ref<TierKey>('r2');
const highKind = ref<'legend' | 'nonLegend'>('legend');
const selectedTypeKey = ref<string>('grass');
const showMilestones = ref(false);
const showTypeRanking = ref(false);
const copiedKey = ref('');

const currentType = computed<TypeGuide>(
  () => data.types.find((t) => t.type === selectedTypeKey.value) || data.types[0]
);

const activeHighTeam = computed<TypeTeam>(() =>
  highKind.value === 'legend' ? currentType.value.legendTeam : currentType.value.nonLegendTeam
);

const activeHighStat = computed<TierRunStat>(() => activeHighTeam.value.tiers[highTier.value]);

const activeSubs = computed<SubMon[]>(() =>
  highKind.value === 'legend' ? currentType.value.legSubs : currentType.value.nonLegSubs
);

const sortedTypesByFloor = computed(() => {
  const tk = highTier.value;
  return [...data.types].sort((a, b) => {
    const fa = highKind.value === 'legend' ? a.legendTeam.tiers[tk].avg : a.nonLegendTeam.tiers[tk].avg;
    const fb = highKind.value === 'legend' ? b.legendTeam.tiers[tk].avg : b.nonLegendTeam.tiers[tk].avg;
    return fb - fa;
  });
});

function shortName(name: string) {
  return name
    .replace(/^酋雷姆[（(](焰白酋雷姆|暗黑酋雷姆)[）)]$/, '$1')
    .replace(/^骑拉帝纳[（(]起源形态[）)]$/, '起源骑拉帝纳')
    .replace(/^土地云[（(]灵兽形态[）)]$/, '灵兽土地云')
    .replace(/^盖诺赛克特[（(]([^）)]+)[）)]$/, '盖诺赛克特')
    .replace(/^洛托姆[（(]加热形态[）)]$/, '加热洛托姆');
}

function buildCaptions(flavors: string[], tk: TierKey) {
  return flavors.map((fl) => {
    const fLbl = trFlavor(fl);
    if (tk === 'r0') return t('裸 R0', 'Bare R0');
    if (tk === 't20') return `${fLbl}+20%·R0`;
    const r = tk === 'r5' ? 'R5' : 'R2';
    return `${fLbl}+20%·${r}`;
  });
}

function fmtNum(n: number) {
  return Math.round(n).toLocaleString();
}

function fmtXp(n: number) {
  if (isEn.value) {
    if (n >= 100000000) return `${(n / 1000000).toFixed(1)}M XP`;
    if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M XP`;
    if (n >= 1000) return `${(n / 1000).toFixed(0)}k XP`;
    return `${fmtNum(n)} XP`;
  }
  if (n >= 100000000) return `${(n / 100000000).toFixed(2)} 亿 XP`;
  if (n >= 10000) return `${(n / 10000).toFixed(0)} 万 XP`;
  return `${fmtNum(n)} XP`;
}

function fmtGold(n: number) {
  if (isEn.value) {
    if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M ₽`;
    if (n >= 1000) return `${(n / 1000).toFixed(0)}k ₽`;
    return `${fmtNum(n)} ₽`;
  }
  if (n >= 10000) return `${(n / 10000).toFixed(0)} 万 ₽`;
  return `${fmtNum(n)} ₽`;
}

function toggleExpandBase(id: string) {
  expandedBaseIds.value = {
    ...expandedBaseIds.value,
    [id]: !expandedBaseIds.value[id]
  };
}

function selectTypeAndScroll(typeKey: string) {
  selectedTypeKey.value = typeKey;
  if (typeof window !== 'undefined') {
    const el = document.getElementById('cf-high-detail');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

async function copyTeam(key: string, label: string, ids: number[], names: string[]) {
  try {
    await navigator.clipboard.writeText(`${label}: ${ids.map((id, i) => pokeName(id, shortName(names[i]))).join(' / ')}`);
    copiedKey.value = key;
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1500);
  } catch {
    // 忽略无剪贴板权限环境
  }
}

function passTone(stat: UnivTierStat) {
  if (stat.fullPass50Types === 18) return 'pc-badge-ok';
  if (stat.pass50Types >= 16) return 'pc-badge-warn';
  return 'pc-badge-neutral';
}

function perTypeCellClass(pt: UnivPerType) {
  if (pt.pass50Rate === 100) return 'is-ok';
  if (pt.avg >= 50) return 'is-tight';
  return 'is-short';
}
</script>

<template>
  <div class="cf-wrap">
    <!-- ==================== 目标 1：50 层低保 ==================== -->
    <template v-if="activeGoal === 'baseline'">
      <!-- 核心规则收进首行折叠条，让推荐配队直接进首屏 -->
      <details class="pc-details cf-rules-details">
        <summary>
          {{
            t(
              '玩法规则与 50 层收益：每日 1 次 6 人战 · 50 层满 25 颗神奇糖（附 51 XL + 22 特大糖）· 60 层前无升阶',
              'Rules & 50F Rewards: 1× Daily 6-Mon · 25 Rare Candies at 50F (+51 XL & 22 Mega XL) · No Rank below 60F'
            )
          }}
        </summary>
        <div class="cf-kpi-grid" style="margin-top: 10px;">
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('解锁与轮换', 'Unlock & Rotation') }}</div>
            <div class="pc-kpi-val">{{ t('每日 1 次 · 6 人出战', '1× Daily · 6-Mon Team') }}</div>
            <div class="pc-meta">{{ t(data.mechanics.unlock, 'Clear Hoenn League Champion') }} · {{ t('每日轮换 18 属性之一', 'Rotates 1 of 18 types daily') }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('神奇糖低保线', 'Rare Candy Cap') }}</div>
            <div class="pc-kpi-val ok">{{ t('50 层满 25 颗', '25 Candies at 50F') }}</div>
            <div class="pc-meta">{{ t('F10/20/30/40/50 各 +5 颗 · 每 5 层营地满血', '+5 at F10/20/30/40/50 · Full heal every 5F') }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('50 层附带经验糖', '50F Exp. Candy Bonus') }}</div>
            <div class="pc-kpi-val">{{ t('51 XL + 22 特大糖', '51 XL + 22 Mega XL') }}</div>
            <div class="pc-meta">{{ t('约 2,085 万 XP · 卖店 ', '~20.85M XP · Sell ') }}<span class="cf-nowrap">{{ t('114 万 ₽', '1.14M ₽') }}</span></div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('1~49 层敌方强度', 'F1–49 Enemy Scaling') }}</div>
            <div class="pc-kpi-val">Lv.80 → 97 · R0</div>
            <div class="pc-meta">{{ t('60 层前无升阶 · F20/40/60 解锁 3 款头像框', '0 Rank below 60F · F20/40/60 unlock 3 frames') }}</div>
          </div>
        </div>
      </details>

      <!-- 3 档免换队低保通用阵容 -->
      <div class="pc-panel">
        <div class="pc-section-title" style="margin-bottom: 14px;">
          <span>{{ t('全 18 属性通用低保配队', 'Universal 50F Teams Across All 18 Types') }}</span>
          <div class="cf-controls">
            <div class="pc-seg" role="group" :aria-label="t('切换参考练度', 'Build Tier')">
              <button
                v-for="tl in data.tierLabels"
                :key="tl.key"
                type="button"
                class="pc-seg-btn"
                :class="{ active: baseTier === tl.key }"
                @click="baseTier = tl.key"
              >
                {{ trTierLabel(tl.label) }}
              </button>
            </div>
          </div>
        </div>

        <div class="cf-list">
          <article
            v-for="bt in data.baselineTeams"
            :key="bt.id"
            class="cf-card"
            :class="{ featured: bt.featured }"
          >
            <div class="cf-head">
              <div class="cf-head-left">
                <span class="cf-tier-tag">{{ isEn ? BASE_TEAM_TEXT_EN[bt.id]?.tierTag || bt.tierTag : bt.tierTag }}</span>
                <strong class="cf-title">{{ isEn ? BASE_TEAM_TEXT_EN[bt.id]?.title || bt.title : bt.title }}</strong>
              </div>
              <div class="cf-badges">
                <span class="pc-badge" :class="passTone(bt.tiers[baseTier])">
                  {{ tf('稳过 50 层：{n}/18 属性', '50F Safe: {n}/18 types', { n: bt.tiers[baseTier].fullPass50Types }) }}
                </span>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('全属性均 {f} 层', 'Avg {f}F', { f: bt.tiers[baseTier].avgFloor }) }}
                </span>
                <span class="pc-tag">
                  {{ tf('短板：{tp} {f} 层', 'Weakest: {tp} {f}F', { tp: typeName(bt.tiers[baseTier].worstType, bt.tiers[baseTier].worstTypeZh), f: bt.tiers[baseTier].worstFloor }) }}
                </span>
                <span class="pc-tag">
                  {{ tf('均产特大×{b}（{xp}）', 'Avg XL+ ×{b} ({xp})', { b: bt.tiers[baseTier].avgBig, xp: fmtXp(bt.tiers[baseTier].avgXp) }) }}
                </span>
                <button
                  type="button"
                  class="pc-btn pc-btn-sm"
                  @click="copyTeam(`base-${bt.id}`, isEn ? BASE_TEAM_TEXT_EN[bt.id]?.title || bt.title : bt.title, bt.ids, bt.namesZh)"
                >
                  {{ copiedKey === `base-${bt.id}` ? t('已复制', 'Copied') : t('复制队伍', 'Copy Team') }}
                </button>
              </div>
            </div>

            <TeamAvatarStrip
              :ids="bt.ids"
              :names="bt.ids.map((id, i) => pokeName(id, shortName(bt.namesZh[i])))"
              :captions="buildCaptions(bt.flavors, baseTier)"
              :shinies="bt.isLegendFlags.map((isLeg) => !isLeg && (baseTier === 'r2' || baseTier === 'r5'))"
              show-order
              size="md"
            />

            <div class="cf-foot-row">
              <button
                type="button"
                class="cf-expand-btn"
                @click="toggleExpandBase(bt.id)"
              >
                {{ expandedBaseIds[bt.id] ? t('收起 18 属性检验', 'Hide 18-Type Breakdown') : t('展开 18 属性检验', 'Show 18-Type Breakdown') }}
              </button>
            </div>

            <div v-if="expandedBaseIds[bt.id]" class="cf-type-check-grid">
              <div
                v-for="pt in bt.tiers[baseTier].perType"
                :key="`${bt.id}-${pt.type}`"
                class="cf-type-check-cell"
                :class="perTypeCellClass(pt)"
              >
                <span class="cf-dot" :style="{ backgroundColor: pt.color }" />
                <span class="cf-tc-name">{{ typeName(pt.type, pt.typeZh) }}</span>
                <strong class="cf-tc-val">{{ pt.avg }}F</strong>
              </div>
            </div>
          </article>
        </div>
      </div>

      <!-- 商店经验糖果性价比与卖店对照 -->
      <div class="pc-panel">
        <div class="pc-section-title" style="margin-bottom: 12px;">
          <span>{{ t('商店经验糖果与卖店价值对照', 'Shop Exp. Candy Efficiency & Sell Value') }}</span>
          <span class="pc-meta">{{ t('8 徽章特大糖性价比是 S 糖 12.5 倍', '8-Badge Mega XL Candy gives 12.5× better XP/Gold than Exp. Candy S') }}</span>
        </div>
        <div class="pc-table-wrap">
          <table class="pc-table">
            <thead>
              <tr>
                <th>{{ t('道具', 'Item') }}</th>
                <th>{{ t('单颗经验', 'XP') }}</th>
                <th>{{ t('商店买入价', 'Shop Price') }}</th>
                <th>{{ t('每金币经验', 'XP / Gold') }}</th>
                <th>{{ t('卖店回收价', 'Sell Price') }}</th>
                <th>{{ t('解锁徽章', 'Badges') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in data.candyShop" :key="c.id">
                <td><strong>{{ trCandyItem(c.nameZh) }}</strong></td>
                <td class="pc-num">{{ fmtNum(c.xp) }} XP</td>
                <td class="pc-num">{{ fmtNum(c.price) }} ₽</td>
                <td class="pc-num">
                  <span class="pc-badge" :class="c.xpPerGold >= 3 ? 'pc-badge-ok' : 'pc-badge-neutral'">
                    {{ c.xpPerGold }} XP/₽
                  </span>
                </td>
                <td class="pc-num">{{ fmtNum(c.sellPrice) }} ₽</td>
                <td class="pc-num">{{ c.badges }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ==================== 目标 2：冲击高层 ==================== -->
    <template v-else>
      <!-- 每日 18 属性选择器与专属冲层配队 -->
      <div id="cf-high-detail" class="pc-panel">
        <div class="pc-section-title" style="margin-bottom: 12px;">
          <span>{{ t('按今日属性选冲层 6 人队', 'High-Floor Team by Daily Type') }}</span>
          <div class="cf-controls">
            <div class="pc-seg" role="group" :aria-label="t('切换含传说或纯非传说', 'Toggle Legendary / 0-Legend')">
              <button
                type="button"
                class="pc-seg-btn"
                :class="{ active: highKind === 'legend' }"
                @click="highKind = 'legend'"
              >
                {{ t('含传说顶配', 'With Legendaries') }}
              </button>
              <button
                type="button"
                class="pc-seg-btn"
                :class="{ active: highKind === 'nonLegend' }"
                @click="highKind = 'nonLegend'"
              >
                {{ t('纯非传说', '0-Legendary') }}
              </button>
            </div>
            <div class="pc-seg" role="group" :aria-label="t('切换参考练度', 'Build Tier')">
              <button
                v-for="tl in data.tierLabels"
                :key="tl.key"
                type="button"
                class="pc-seg-btn"
                :class="{ active: highTier === tl.key }"
                @click="highTier = tl.key"
              >
                {{ trTierLabel(tl.label) }}
              </button>
            </div>
          </div>
        </div>

        <!-- 18 属性彩色快选网格 -->
        <div class="cf-type-grid" role="tablist" :aria-label="t('选择今日糖果工厂属性', 'Select Daily Type')">
          <button
            v-for="tp in data.types"
            :key="tp.type"
            type="button"
            role="tab"
            :aria-selected="selectedTypeKey === tp.type"
            class="cf-type-btn"
            :class="{ active: selectedTypeKey === tp.type }"
            :style="{ '--tp-color': tp.color }"
            @click="selectedTypeKey = tp.type"
          >
            <span class="cf-dot" :style="{ backgroundColor: tp.color }" />
            <strong class="cf-tb-name">{{ typeName(tp.type, tp.typeZh) }}</strong>
            <span class="cf-tb-fl">
              {{ (highKind === 'legend' ? tp.legendTeam : tp.nonLegendTeam).tiers[highTier].avg }}F
            </span>
          </button>
        </div>

        <!-- 选中属性敌池与配队详情 -->
        <div class="cf-detail-box">
          <div class="cf-detail-top">
            <div class="cf-detail-title">
              <span
                class="pc-type-pill cf-type-pill-lg"
                :style="{ backgroundColor: currentType.color, color: getTypeTextColor(currentType.type) }"
              >
                {{ tf('{tp}属性日', '{tp} Day', { tp: typeName(currentType.type, currentType.typeZh) }) }}
              </span>
              <div class="cf-counter-chips">
                <span class="pc-meta">{{ t('进攻优先：', 'Best Offense: ') }}</span>
                <span
                  v-for="ot in currentType.enemy.bestOffTypes"
                  :key="ot.key"
                  class="pc-tag"
                >
                  {{ typeName(ot.key, ot.zh) }} ×{{ ot.avgMult }}
                </span>
              </div>
              <div v-if="currentType.enemy.resistTypes.length" class="cf-counter-chips">
                <span class="pc-meta">{{ t('联防抗性：', 'Key Resists: ') }}</span>
                <span
                  v-for="rt in currentType.enemy.resistTypes.slice(0, 4)"
                  :key="rt.key"
                  class="pc-tag"
                >
                  {{ typeName(rt.key, rt.zh) }} {{ rt.mult === 0 ? t('免疫', 'Immune') : t('半减', '0.5×') }}
                </span>
              </div>
            </div>

            <div class="cf-foes-inline">
              <span class="pc-meta">{{ t('敌池强敌：', 'Key Foes: ') }}</span>
              <button
                v-for="f in currentType.enemy.topFoes"
                :key="f.id"
                type="button"
                class="cf-foe-chip"
                :title="tf('打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: pokeName(f.id, shortName(f.nameZh)) })"
                @click="openQuickDex(f.id)"
              >
                {{ pokeName(f.id, shortName(f.nameZh)) }}
              </button>
            </div>
          </div>

          <!-- 主力 6 人阵容卡片 -->
          <div class="cf-card featured">
            <div class="cf-head">
              <div class="cf-head-left">
                <span class="cf-tier-tag">{{ highKind === 'legend' ? t('含传说顶配', 'With Legendaries') : t('纯非传说', '0-Legendary') }}</span>
                <strong class="cf-title">{{ tf('{tp}属性日 · 推荐冲层 6 人队', '{tp} Day · Recommended 6-Mon Team', { tp: typeName(currentType.type, currentType.typeZh) }) }}</strong>
              </div>
              <div class="cf-badges">
                <span class="pc-badge pc-badge-ok">
                  {{ tf('均 {avg} 层（{min}~{max}）', 'Avg {avg}F ({min}–{max})', { avg: activeHighStat.avg, min: activeHighStat.min, max: activeHighStat.max }) }}
                </span>
                <span class="pc-badge pc-badge-purple">
                  {{ tf('特大×{b} + XL×{x}', 'Mega XL×{b} + XL×{x}', { b: activeHighStat.big, x: activeHighStat.xl }) }}
                </span>
                <span class="pc-tag">{{ fmtXp(activeHighStat.totalXp) }}</span>
                <span class="pc-tag">{{ t('卖店 ', 'Sell ') }}{{ fmtGold(activeHighStat.sellGold) }}</span>
                <button
                  type="button"
                  class="pc-btn pc-btn-sm"
                  @click="copyTeam(`high-${currentType.type}-${highKind}`, tf('{tp}属性日冲层队', '{tp} Day Team', { tp: typeName(currentType.type, currentType.typeZh) }), activeHighTeam.ids, activeHighTeam.namesZh)"
                >
                  {{ copiedKey === `high-${currentType.type}-${highKind}` ? t('已复制', 'Copied') : t('复制队伍', 'Copy Team') }}
                </button>
              </div>
            </div>

            <TeamAvatarStrip
              :ids="activeHighTeam.ids"
              :names="activeHighTeam.ids.map((id, i) => pokeName(id, shortName(activeHighTeam.namesZh[i])))"
              :captions="buildCaptions(activeHighTeam.flavors, highTier)"
              :shinies="activeHighTeam.isLegendFlags.map((isLeg) => !isLeg && (highTier === 'r2' || highTier === 'r5'))"
              show-order
              size="md"
            />

            <!-- 4 档练度速览条 -->
            <div class="cf-tier-strip">
              <button
                v-for="tl in data.tierLabels"
                :key="tl.key"
                type="button"
                class="cf-tier-cell"
                :class="{ active: highTier === tl.key }"
                @click="highTier = tl.key"
              >
                <span class="cf-tc-label">{{ trTierLabel(tl.label) }}</span>
                <strong>{{ tf('均 {f} 层', 'Avg {f}F', { f: activeHighTeam.tiers[tl.key].avg }) }}</strong>
                <span class="pc-meta">{{ tf('特大×{b}', 'XL+×{b}', { b: activeHighTeam.tiers[tl.key].big }) }} · {{ fmtGold(activeHighTeam.tiers[tl.key].sellGold) }}</span>
              </button>
            </div>
          </div>

          <!-- 同属性高光替补单卡池 -->
          <div v-if="activeSubs.length" class="cf-subs-box">
            <div class="cf-subs-head">
              <strong>{{ t('缺人平替候选', 'Substitutes') }} ({{ highKind === 'legend' ? t('传说替补', 'Legendary') : t('非传说替补', 'Non-Legendary') }})</strong>
              <span class="pc-meta">{{ t('数字为 R2 单卡层数', 'Solo R2 floor') }}</span>
            </div>
            <div class="cf-subs-grid">
              <PokemonSlot
                v-for="s in activeSubs"
                :key="`sub-${currentType.type}-${s.id}`"
                :id="s.id"
                :name="pokeName(s.id, shortName(s.nameZh))"
                :caption="`${trFlavor(s.flavorZh)}+20% · ${s.soloR2}F`"
                variant="avatar"
                size="sm"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 底部默认折叠：高层奖励复利与敌方强度节点 -->
      <div class="pc-panel cf-collapse-panel">
        <button
          type="button"
          class="cf-collapse-trigger"
          :aria-expanded="showMilestones"
          @click="showMilestones = !showMilestones"
        >
          <div class="cf-collapse-head-left">
            <strong class="cf-collapse-title">{{ t('高层奖励复利与敌方强度节点', 'High-Floor Reward Scaling & Enemy Milestones') }}</strong>
            <span class="pc-meta">{{ t('F30 起全掉特大糖 · F56 起每 5 层数量 ×1.21 · F60/70/80/90/100 整十层双倍结算', 'F30+ drops Mega XL · F56+ scales ×1.21 every 5F · ×2 on F60/70/80/90/100') }}</span>
          </div>
          <span class="cf-collapse-state">{{ showMilestones ? t('收起', 'Hide') : t('展开', 'Show') }}</span>
        </button>

        <div v-if="showMilestones" class="cf-collapse-body">
          <div class="pc-table-wrap">
            <table class="pc-table">
              <thead>
                <tr>
                  <th>{{ t('到达层数', 'Floor') }}</th>
                  <th>{{ t('敌方强度', 'Enemy') }}</th>
                  <th>{{ t('该层结糖', 'Floor Drop') }}</th>
                  <th>{{ t('累计特大糖', 'Total Mega XL') }}</th>
                  <th>{{ t('累计经验（含 51 XL）', 'Total XP (incl. 51 XL)') }}</th>
                  <th>{{ t('经验糖卖店价值', 'Candy Sell Value') }}</th>
                  <th>{{ t('节点说明', 'Milestone') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in data.milestones" :key="m.floor" :class="{ 'cf-row-key': m.floor === 50 || m.floor === 80 || m.floor === 100 }">
                  <td><strong>{{ m.floor }}F</strong></td>
                  <td class="pc-num">
                    Lv.{{ m.enemyLv }}
                    <span v-if="m.enemyRank > 0">· R{{ m.enemyRank }}</span>
                    <span v-if="m.enemyMult > 1">· ×{{ m.enemyMult }}</span>
                  </td>
                  <td class="pc-num">
                    <span>{{ m.stepCandyId === 'exp-candy-xl' ? 'XL' : t('特大', 'Mega XL') }}×{{ m.stepCandyQty }}</span>
                    <span v-if="m.stepDoubled" class="cf-x2-pill">×2</span>
                  </td>
                  <td class="pc-num"><strong>{{ m.cumBig }}</strong></td>
                  <td class="pc-num">{{ fmtXp(m.totalXp) }}</td>
                  <td class="pc-num">{{ fmtGold(m.sellGold) }}</td>
                  <td>
                    <span v-if="m.tag" class="pc-badge" :class="m.floor === 50 ? 'pc-badge-purple' : m.stepDoubled ? 'pc-badge-ok' : 'pc-badge-neutral'">
                      {{ trMilestoneTag(m.tag) }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- 底部默认折叠：全 18 属性冲层难易排行与特化收益 -->
      <div class="pc-panel cf-collapse-panel">
        <button
          type="button"
          class="cf-collapse-trigger"
          :aria-expanded="showTypeRanking"
          @click="showTypeRanking = !showTypeRanking"
        >
          <div class="cf-collapse-head-left">
            <strong class="cf-collapse-title">{{ t('全 18 属性冲层难易排行', 'All 18 Types Difficulty Ranking') }}</strong>
          </div>
          <span class="cf-collapse-state">{{ showTypeRanking ? t('收起', 'Hide') : t('展开', 'Show') }}</span>
        </button>

        <div v-if="showTypeRanking" class="cf-collapse-body">
          <div class="pc-table-wrap">
            <table class="pc-table cf-rank-table">
              <thead>
                <tr>
                  <th>{{ t('顺位', '#') }}</th>
                  <th>{{ t('今日属性', 'Type') }}</th>
                  <th>{{ t('含传说顶配', 'With Legend') }}</th>
                  <th>{{ t('顶配特大糖', 'Legend Mega XL') }}</th>
                  <th>{{ t('纯非传说', '0-Legend') }}</th>
                  <th>{{ t('非传说特大糖', '0-Leg Mega XL') }}</th>
                  <th>{{ t('顶配核心阵容', 'Top Core Roster') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(tp, idx) in sortedTypesByFloor"
                  :key="`rk-${tp.type}`"
                  class="cf-rank-row"
                  :class="{ active: selectedTypeKey === tp.type }"
                  @click="selectTypeAndScroll(tp.type)"
                >
                  <td class="pc-num">{{ idx + 1 }}</td>
                  <td>
                    <span
                      class="pc-type-pill"
                      :style="{ backgroundColor: tp.color, color: getTypeTextColor(tp.type) }"
                    >
                      {{ typeName(tp.type, tp.typeZh) }}
                    </span>
                  </td>
                  <td class="pc-num"><strong>{{ tp.legendTeam.tiers[highTier].avg }}F</strong></td>
                  <td class="pc-num">
                    <span class="pc-badge" :class="tp.legendTeam.tiers[highTier].big >= 150 ? 'pc-badge-ok' : 'pc-badge-neutral'">
                      ×{{ tp.legendTeam.tiers[highTier].big }}
                    </span>
                  </td>
                  <td class="pc-num">{{ tp.nonLegendTeam.tiers[highTier].avg }}F</td>
                  <td class="pc-num">×{{ tp.nonLegendTeam.tiers[highTier].big }}</td>
                  <td class="cf-roster-cell">{{ tp.legendTeam.ids.map((id, i) => pokeName(id, shortName(tp.legendTeam.namesZh[i]))).join(' / ') }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.cf-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* 4 格 KPI */
.cf-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 1040px) {
  .cf-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 540px) {
  .cf-kpi-grid {
    grid-template-columns: 1fr;
  }
}

.cf-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.cf-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cf-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
}

.cf-card.featured {
  border-left: 3px solid var(--vp-c-brand-1);
}

.cf-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 14px;
}

.cf-head-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.cf-tier-tag {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--vp-c-brand-1);
}

.cf-title {
  font-size: var(--pc-fs-md);
  color: var(--vp-c-text-1);
}

.cf-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.cf-foot-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--pc-border);
}

.cf-expand-btn {
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-brand-1);
  border-radius: var(--pc-r-sm);
  padding: 3px 10px;
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.cf-expand-btn:hover {
  border-color: var(--vp-c-brand-1);
}

/* 18 属性低保校验网格 */
.cf-type-check-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
}

@media (max-width: 900px) {
  .cf-type-check-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 480px) {
  .cf-type-check-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.cf-type-check-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  font-size: var(--pc-fs-xs);
}

.cf-type-check-cell.is-ok {
  background: var(--pc-ok-bg);
  border-color: transparent;
}

.cf-type-check-cell.is-tight {
  background: var(--pc-warn-bg);
  border-color: transparent;
}

.cf-type-check-cell.is-short {
  background: var(--pc-danger-bg);
  border-color: transparent;
}

.cf-tc-name {
  color: var(--vp-c-text-1);
}

.cf-tc-val {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-1);
}

.cf-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* 里程碑高亮 */
.cf-row-key td {
  background: var(--vp-c-bg-soft);
}

.cf-x2-pill {
  display: inline-block;
  margin-left: 5px;
  padding: 0 5px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-ok-bg);
  color: var(--pc-ok);
  font-size: 11px;
  font-weight: 700;
}

/* 18 属性快选按钮网 */
.cf-type-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 14px;
}

@media (max-width: 960px) {
  .cf-type-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 480px) {
  .cf-type-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.cf-type-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  cursor: pointer;
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-1);
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.cf-type-btn:hover {
  border-color: var(--tp-color, var(--vp-c-brand-1));
}

.cf-type-btn.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.cf-tb-name {
  font-size: var(--pc-fs-sm);
}

.cf-tb-fl {
  margin-left: auto;
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.cf-type-btn.active .cf-tb-fl {
  color: var(--vp-c-brand-1);
  font-weight: 700;
}

/* 选中属性详情 */
.cf-detail-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cf-detail-top {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
}

.cf-detail-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.cf-type-pill-lg {
  font-size: var(--pc-fs-sm);
  padding: 2px 10px;
}

.cf-counter-chips {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.cf-foes-inline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.cf-foe-chip {
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  cursor: pointer;
}

.cf-foe-chip:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

/* 4 档练度速览条 */
.cf-tier-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 780px) {
  .cf-tier-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.cf-tier-cell {
  text-align: left;
  padding: 8px 10px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--pc-fs-xs);
  color: var(--vp-c-text-1);
}

.cf-tier-cell.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.cf-tc-label {
  color: var(--pc-muted);
}

.cf-tier-cell.active .cf-tc-label {
  color: var(--vp-c-brand-1);
  font-weight: 700;
}

/* 替补单卡池 */
.cf-subs-box {
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.cf-subs-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: var(--pc-fs-sm);
}

.cf-subs-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 18 属性排行表 */
.cf-rank-row {
  cursor: pointer;
}

.cf-rank-row:hover td {
  background: var(--vp-c-bg-soft);
}

.cf-rank-row.active td {
  background: var(--vp-c-brand-soft);
}

.cf-roster-cell {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  white-space: nowrap;
}

.cf-nowrap {
  white-space: nowrap;
}

/* 底部默认折叠面板 */
.cf-collapse-panel {
  padding: 0;
  overflow: hidden;
}

.cf-collapse-trigger {
  width: 100%;
  border: none;
  background: transparent;
  padding: 14px 18px;
  cursor: pointer;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 14px;
  text-align: left;
  transition: background-color 0.14s ease;
}

.cf-collapse-trigger:hover {
  background: var(--vp-c-bg);
}

.cf-collapse-head-left {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 12px;
}

.cf-collapse-title {
  font-size: var(--pc-fs-md);
  color: var(--vp-c-text-1);
}

.cf-collapse-state {
  padding: 2px 10px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-brand-1);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  white-space: nowrap;
}

.cf-collapse-body {
  padding: 0 18px 16px;
}
</style>
