<script setup lang="ts">
import { computed, ref } from 'vue';
import blocData from '../../data/bloc-boss.json';
import PokemonSlot from './PokemonSlot.vue';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { pokemonSpriteUrl } from '../utils/sprite';

const { isEn, t, tf, pokeName, typeName } = useLocale();
const { trMove, trFlavor, trCat, trTierLabel, trTerm } = useDomainI18n();

interface TierStat {
  step: number;
  dmg: number;
  got: number;
  rb: number;
  durSec: number;
  allKoRate: number;
}

interface TeamMembers {
  ids: number[];
  namesZh: string[];
  flavors: string[];
  tasteProfiles?: { penalty: 'atk' | 'def' | 'spa' | 'spd' | 'spe'; hateZh: string }[];
  isLegendFlags: boolean[];
  shinyFlags?: boolean[];
}

type PlanTierKey = 'r0' | 'r5';

interface BossTeam extends TeamMembers {
  tiers: Record<PlanTierKey, { weekday: TierStat; weekend: TierStat }>;
  plans?: Record<PlanTierKey, TeamMembers & { tiers: Record<PlanTierKey, { weekday: TierStat; weekend: TierStat }> }>;
}

interface UniversalStat {
  avgStep: number;
  minStep: number;
  avgGot: number;
  avgRb: number;
}

interface UniversalTeam extends TeamMembers {
  tiers: Record<PlanTierKey, { weekday: UniversalStat; weekend: UniversalStat }>;
  plans?: Record<PlanTierKey, TeamMembers & { tiers: Record<PlanTierKey, { weekday: UniversalStat; weekend: UniversalStat }> }>;
}

interface BossMove {
  key: string;
  nameZh: string;
  type: string;
  typeZh: string;
  cat: string;
  power: number;
  isSpread: boolean;
}

interface BlocBossItem {
  bossId: number;
  nameZh: string;
  types: string[];
  typesZh: string[];
  weak4x: string[];
  weak2x: string[];
  hasSpread: boolean;
  moves: BossMove[];
  legendTeam: BossTeam;
  legendNoLegendMegaTeam?: BossTeam;
  legendNoFarmedMegaTeam?: BossTeam;
  legendNoLegendOrFarmedMegaTeam?: BossTeam;
  nonLegendTeam: BossTeam;
  nonLegendNoFarmedMegaTeam?: BossTeam;
}

const data = blocData as unknown as {
  mechanics: Record<string, any>;
  tierLabels: { key: PlanTierKey; label: string }[];
  universal: {
    legend: UniversalTeam;
    legendNoLegendMega?: UniversalTeam;
    legendNoFarmedMega?: UniversalTeam;
    legendNoLegendOrFarmedMega?: UniversalTeam;
    nonLegend: UniversalTeam;
    nonLegendNoFarmedMega?: UniversalTeam;
  };
  bosses: BlocBossItem[];
};

const selectedBossId = ref<number>(data.bosses[0]?.bossId ?? 143);
const tierKey = ref<PlanTierKey>('r5');
const excludeLegendMega = ref(false);
const excludeFarmedMega = ref(false);
const teamKind = ref<'legend' | 'nonLegend'>('legend');
const univKind = ref<'legend' | 'nonLegend'>('legend');
const copiedKey = ref('');

const megaFilterKey = computed(() => `${excludeLegendMega.value ? 1 : 0}-${excludeFarmedMega.value ? 1 : 0}`);

const legendFilterSuffix = computed(() => {
  if (excludeLegendMega.value && excludeFarmedMega.value) return t('（不含传说/刷取 Mega）', ' (Guaranteed Megas Only)');
  if (excludeLegendMega.value) return t('（不含传说 Mega）', ' (No Legend Megas)');
  if (excludeFarmedMega.value) return t('（不含刷取 Mega）', ' (No Farmed Megas)');
  return '';
});

const nonLegendFilterSuffix = computed(() => (
  excludeFarmedMega.value ? t('（不含刷取 Mega）', ' (No Farmed Megas)') : ''
));

const currentBoss = computed<BlocBossItem>(
  () => data.bosses.find((b) => b.bossId === selectedBossId.value) || data.bosses[0]
);

const activeTeam = computed<BossTeam>(() => {
  if (teamKind.value === 'nonLegend') {
    return excludeFarmedMega.value
      ? (currentBoss.value.nonLegendNoFarmedMegaTeam ?? currentBoss.value.nonLegendTeam)
      : currentBoss.value.nonLegendTeam;
  }
  if (excludeLegendMega.value && excludeFarmedMega.value) {
    return currentBoss.value.legendNoLegendOrFarmedMegaTeam
      ?? currentBoss.value.legendNoLegendMegaTeam
      ?? currentBoss.value.legendTeam;
  }
  if (excludeLegendMega.value) {
    return currentBoss.value.legendNoLegendMegaTeam ?? currentBoss.value.legendTeam;
  }
  if (excludeFarmedMega.value) {
    return currentBoss.value.legendNoFarmedMegaTeam ?? currentBoss.value.legendTeam;
  }
  return currentBoss.value.legendTeam;
});

const activePlan = computed<TeamMembers>(() =>
  activeTeam.value.plans?.[tierKey.value] ?? activeTeam.value
);

const activeWeekdayStat = computed<TierStat>(() => activeTeam.value.tiers[tierKey.value].weekday);
const activeWeekendStat = computed<TierStat>(() => activeTeam.value.tiers[tierKey.value].weekend);

const activeUniv = computed<UniversalTeam>(() => {
  if (univKind.value === 'nonLegend') {
    return excludeFarmedMega.value
      ? (data.universal.nonLegendNoFarmedMega ?? data.universal.nonLegend)
      : data.universal.nonLegend;
  }
  if (excludeLegendMega.value && excludeFarmedMega.value) {
    return data.universal.legendNoLegendOrFarmedMega
      ?? data.universal.legendNoLegendMega
      ?? data.universal.legend;
  }
  if (excludeLegendMega.value) {
    return data.universal.legendNoLegendMega ?? data.universal.legend;
  }
  if (excludeFarmedMega.value) {
    return data.universal.legendNoFarmedMega ?? data.universal.legend;
  }
  return data.universal.legend;
});

const activeUnivPlan = computed<TeamMembers>(() =>
  activeUniv.value.plans?.[tierKey.value] ?? activeUniv.value
);

function shortName(name: string) {
  return name
    .replace(/^酋雷姆[（(](焰白酋雷姆|暗黑酋雷姆)[）)]$/, '$1')
    .replace(/^胡帕[（(]解放胡帕[）)]$/, '解放胡帕')
    .replace(/^美洛耶塔[（(]舞步形态[）)]$/, '舞步美洛耶塔')
    .replace(/^坚盾剑怪[（(](盾牌|刀剑)形态[）)]$/, '$1坚盾剑怪')
    .replace(/^骑拉帝纳[（(]起源形态[）)]$/, '起源骑拉帝纳')
    .replace(/^土地云[（(]灵兽形态[）)]$/, '灵兽土地云')
    .replace(/^盖诺赛克特[（(]([^）)]+)[）)]$/, '盖诺赛克特')
    .replace(/^洛托姆[（(](加热|清洗|结冰|旋转|切割)形态[）)]$/, '$1洛托姆')
    .replace(/^(.+)[（(](?:Méga|超级)(?: ([XY]))?[）)]$/, (_, species, form) => `超级${species}${form ? ` ${form}` : ''}`)
    .replace(/^(.+)[（(]Primo[）)]$/, '原始$1');
}

function displayName(id: number, name: string) {
  return pokeName(id, isEn.value ? name : shortName(name));
}

const penaltyLabelEn = { def: 'Def', spd: 'SpD', spe: 'Spe' };

function monCaption(team: TeamMembers, idx: number) {
  if (tierKey.value === 'r0') return t('裸 R0', 'Bare R0');
  const flavor = trFlavor(team.flavors[idx]);
  const profile = team.tasteProfiles?.[idx];
  const penalty = profile?.penalty;
  const dislike = profile && penalty && penalty !== 'atk' && penalty !== 'spa'
    ? t(`(-${profile.hateZh})`, ` (-${penaltyLabelEn[penalty]})`)
    : '';
  return t(`${flavor}+20%${dislike}·R5`, `${flavor} +20%${dislike} · R5`);
}

function isShinySlot(team: TeamMembers, idx: number) {
  return tierKey.value === 'r5' && (team.shinyFlags?.[idx] ?? true);
}

async function copyNames(key: string, label: string, ids: number[], names: string[]) {
  try {
    await navigator.clipboard.writeText(`${label}: ${ids.map((id, i) => displayName(id, names[i])).join(' / ')}`);
    copiedKey.value = key;
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1500);
  } catch {
    // 忽略无剪贴板权限
  }
}
</script>

<template>
  <div class="bb-wrap">
    <!-- 顶部规则与选人铁律收进折叠条，让首领选择与 10 人配队直接进入首屏 -->
    <details class="pc-details bb-rules-fold">
      <summary>{{ t('玩法规则与选人铁律', 'Rules & Core Tip') }}</summary>
      <div class="bb-mech-grid" style="margin-top: 12px;">
        <div class="pc-kpi">
          <div class="pc-kpi-label">{{ t('解锁与节奏', 'Unlock & Format') }}</div>
          <div class="pc-kpi-val">{{ t('每日 1 次 · 150 秒', '1× Daily · 150s') }}</div>
          <div class="pc-meta">{{ t(data.mechanics.unlock, 'Unlocked after Unova League') }}</div>
        </div>
        <div class="pc-kpi">
          <div class="pc-kpi-label">{{ t('出战人数', 'Party Size') }}</div>
          <div class="pc-kpi-val ok">{{ t('10 只同时输出', '10 Active Slots') }}</div>
          <div class="pc-meta">{{ t('不限传说 · 至多 1 只超级进化 · 严守同族唯一', 'Unlimited Legendaries · Max 1 Mega · Unique species') }}</div>
        </div>
        <div class="pc-kpi">
          <div class="pc-kpi-label">{{ t('平日单色上限', 'Weekday Mono Cap') }}</div>
          <div class="pc-kpi-val">
            {{ tf('{b} 方块 / {r} 彩虹', '{b} Blocks / {r} Rainbow', { b: data.mechanics.weekdayTotalBlocs, r: data.mechanics.weekdayMaxRainbow }) }}
          </div>
          <div class="pc-meta">{{ tf('共 {s} 阶（第 8 阶 3 彩虹）', '{s} stages (Stage 8 grants 3 Rainbow)', { s: data.mechanics.weekdaySteps }) }}</div>
        </div>
        <div class="pc-kpi">
          <div class="pc-kpi-label">{{ t('周末全色上限', 'Weekend All-Color Cap') }}</div>
          <div class="pc-kpi-val warn">
            {{ tf('{b} 方块 / {r} 彩虹', '{b} Blocks / {r} Rainbow', { b: data.mechanics.weekendTotalBlocs, r: data.mechanics.weekendMaxRainbow }) }}
          </div>
          <div class="pc-meta">{{ tf('周六/周日共 {s} 阶', 'Sat/Sun · {s} stages', { s: data.mechanics.weekendSteps }) }}</div>
        </div>
      </div>
      <div class="bb-speed-note">
        <strong>{{ t('选人铁律', 'Core Rule') }}</strong>{{ t('：', ': ') }}{{
          t(
            data.mechanics.speedNote,
            'Player Speed has no effect on attack intervals. Over 150 seconds, surviving Pokémon in slots 1–3 can use 13 triple-damage specials, while slots 4–10 can use 12. Teams are ordered by descending solo output so the top three attackers get the extra special. Metrics for each boss are averaged over 70 deterministic runs (50 weekday and 20 weekend).'
          )
        }}
        <div>{{ t(
          data.mechanics.shinyNote ?? '仅保留「终局顶配 R5」与「裸 R0」两套独立最优方案：终局顶配 R5 按 v0.6.01 全员异色（含精英 V 解锁的异色传说与传说超级进化）、全 6 区满异色图鉴 +20%、满单味 +20% 模拟；裸 R0 按无异色（+0%）、无口味（+0%）独立求解。可按需开启「不含传说 Mega」（排除 8 只团体战传说超级进化）与「不含刷取 Mega」（排除 29 只看概率刷取的非传说超级进化，保留主线赠送的关都御三家、大嘴娃、路卡利欧、班基拉斯，以及 R5 自动送、战斗塔 165F、饲育屋孵蛋必给的 6 只 Mega）。',
          'Only two independently optimized presets are shown: Endgame Max R5 (all shiny incl. Elite V Chroma Legendaries/Megas, maxed 6-region Shiny Dex +20%, maxed +20% taste, R5) and Bare R0 (non-shiny +0%, no taste, R0). Toggle "No Legend Megas" to exclude the 8 raid Legendary/Mythical Megas, and "No Farmed Megas" to exclude the 29 RNG-farmed non-legendary Megas while keeping the 7 story-gifted Megas plus 6 milestone Megas (Rank 5, Battle Tower 165F, Daycare hatching).'
        ) }}</div>
        <div>{{ t('两套战斗方案都计入游戏内升至 R5、战斗塔 165F 和饲育屋孵蛋里程碑解锁的 Mega 石。', 'Both combat presets include Mega Stones unlocked by reaching Rank 5 in-game, clearing Battle Tower 165F, or hatching at the Daycare.') }}</div>
      </div>
    </details>

    <!-- 16 只首领快速选择网格 -->
    <div class="pc-panel">
      <div class="pc-section-title">
        <span>{{ tf('选择今日宝可方块首领（共 {n} 只轮换）', 'Select Daily Pokéblock Boss ({n} rotating)', { n: data.bosses.length }) }}</span>
        <div class="bb-controls">
          <button
            type="button"
            role="switch"
            :aria-checked="excludeLegendMega"
            class="bb-switch-btn"
            :class="{ active: excludeLegendMega }"
            :title="t('排除 8 只团体战传说/幻兽超级进化，仍保留普通传说与非传说超级进化', 'Exclude the 8 raid Legendary/Mythical Megas while keeping regular Legendaries and non-legendary Megas')"
            @click="excludeLegendMega = !excludeLegendMega"
          >
            <span class="bb-switch-track" aria-hidden="true"><span class="bb-switch-thumb" /></span>
            <span>{{ t('不含传说 Mega', 'No Legend Megas') }}</span>
          </button>
          <button
            type="button"
            role="switch"
            :aria-checked="excludeFarmedMega"
            class="bb-switch-btn"
            :class="{ active: excludeFarmedMega }"
            :title="t('排除 29 只概率刷取的非传说 Mega。两套战斗方案均保留主线赠送的 7 只 Mega，以及通过游戏内升至 R5、战斗塔 165F 或饲育屋孵蛋解锁的 6 只里程碑 Mega。', 'Exclude 29 RNG-farmed non-legendary Megas. Both combat presets keep 7 story-gifted Megas and 6 milestone Megas unlocked through in-game Rank 5, Battle Tower 165F, or Daycare hatching.')"
            @click="excludeFarmedMega = !excludeFarmedMega"
          >
            <span class="bb-switch-track" aria-hidden="true"><span class="bb-switch-thumb" /></span>
            <span>{{ t('不含刷取 Mega', 'No Farmed Megas') }}</span>
          </button>
          <div class="pc-seg" role="group" :aria-label="t('切换参考练度', 'Build Tier')">
            <button
              v-for="tl in data.tierLabels"
              :key="tl.key"
              type="button"
              class="pc-seg-btn"
              :class="{ active: tierKey === tl.key }"
              @click="tierKey = tl.key as any"
            >
              {{ trTierLabel(tl.label) }}
            </button>
          </div>
        </div>
      </div>

      <div class="bb-boss-grid">
        <button
          v-for="b in data.bosses"
          :key="b.bossId"
          type="button"
          class="bb-boss-btn"
          :class="{ active: selectedBossId === b.bossId }"
          @click="selectedBossId = b.bossId"
        >
          <img :src="pokemonSpriteUrl(b.bossId)" :alt="pokeName(b.bossId, b.nameZh)" width="38" height="38" class="bb-boss-spr" loading="lazy" />
          <div class="bb-boss-info">
            <strong class="bb-boss-name">{{ pokeName(b.bossId, b.nameZh) }}</strong>
            <span class="pc-meta">
              {{ b.types.map((tp, i) => typeName(tp, b.typesZh[i])).join('/') }}
              <template v-if="b.hasSpread"> · {{ t('含AOE', 'AOE') }}</template>
            </span>
          </div>
        </button>
      </div>
    </div>

    <!-- 当前首领详情 + 10 人配队 -->
    <div v-if="currentBoss" class="pc-panel">
      <div class="bb-hero">
        <div class="bb-hero-left">
          <button
            type="button"
            class="bb-hero-spr-link"
            :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: pokeName(currentBoss.bossId, currentBoss.nameZh) })"
            :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: pokeName(currentBoss.bossId, currentBoss.nameZh) })"
            @click="openQuickDex(currentBoss.bossId)"
          >
            <img :src="pokemonSpriteUrl(currentBoss.bossId)" :alt="pokeName(currentBoss.bossId, currentBoss.nameZh)" width="68" height="68" class="bb-hero-spr" />
            <span class="bb-dex-dot" aria-hidden="true">↗</span>
          </button>
          <div class="bb-hero-meta">
            <div class="bb-hero-title">
              <strong>{{ pokeName(currentBoss.bossId, currentBoss.nameZh) }}</strong>
              <span v-for="(tp, ti) in currentBoss.types" :key="tp" class="pc-tag">{{ typeName(tp, currentBoss.typesZh[ti]) }}</span>
              <span v-if="currentBoss.hasSpread" class="pc-badge pc-badge-warn">{{ t('含全队 AOE', 'Has Party AOE') }}</span>
              <span v-else class="pc-badge pc-badge-ok">{{ t('纯单体点名', 'Single-Target Only') }}</span>
            </div>
            <div class="bb-moves-line">
              <span class="pc-meta">{{ t('固定 3 招：', 'Moves: ') }}</span>
              <span v-for="m in currentBoss.moves" :key="m.key" class="bb-move-chip" :class="{ spread: m.isSpread }">
                {{ trMove(m.nameZh) }} ({{ typeName(m.type, m.typeZh) }} · {{ trCat(m.cat) }}{{ m.isSpread ? ' · AOE' : '' }})
              </span>
            </div>
            <div class="pc-meta">
              <template v-if="currentBoss.weak4x.length">
                <strong>{{ t('4× 弱点', '4× Weak') }}</strong>: {{ currentBoss.weak4x.map((w) => trTerm(w)).join(isEn ? ', ' : '、') }} ·
              </template>
              <template v-if="currentBoss.weak2x.length">
                <strong>{{ t('2× 弱点', '2× Weak') }}</strong>: {{ currentBoss.weak2x.map((w) => trTerm(w)).join(isEn ? ', ' : '、') }}
              </template>
            </div>
          </div>
        </div>

        <div class="pc-kpi-row">
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('平日单色', 'Weekday') }}</div>
            <div class="pc-kpi-val ok">{{ tf('第 {s} 阶', 'Stage {s}', { s: activeWeekdayStat.step }) }}</div>
            <div class="pc-meta">{{ tf('{g} 颗 / {r} 彩虹', '{g} / {r} Rainbow', { g: activeWeekdayStat.got, r: activeWeekdayStat.rb }) }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('周末全色', 'Weekend') }}</div>
            <div class="pc-kpi-val">{{ tf('第 {s} 阶', 'Stage {s}', { s: activeWeekendStat.step }) }}</div>
            <div class="pc-meta">{{ tf('{g} 颗 / {r} 彩虹', '{g} / {r} Rainbow', { g: activeWeekendStat.got, r: activeWeekendStat.rb }) }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('平日 150s 总伤害', 'Weekday 150s Damage') }}</div>
            <div class="pc-kpi-val">{{ activeWeekdayStat.dmg.toLocaleString() }}</div>
            <div class="pc-meta">{{ tf('周末 {weDmg} · 平日均活 {s}s', 'Weekend {weDmg} · Weekday Avg {s}s', { weDmg: activeWeekendStat.dmg.toLocaleString(), s: activeWeekdayStat.durSec }) }}</div>
          </div>
        </div>
      </div>

      <!-- 含传说顶配 vs 纯非传说切换 -->
      <div class="bb-team-bar">
        <div class="bb-controls">
          <div class="pc-seg" role="group" :aria-label="t('切换含传说或纯非传说 10 人队', 'Toggle Legendary / 0-Legend 10-Mon Team')">
            <button type="button" class="pc-seg-btn" :class="{ active: teamKind === 'legend' }" @click="teamKind = 'legend'">
              {{ legendFilterSuffix ? `${t('含传说 10 人', 'With Legendaries')}${legendFilterSuffix}` : t('含传说 10 人顶配', 'With Legendaries (10)') }}
            </button>
            <button type="button" class="pc-seg-btn" :class="{ active: teamKind === 'nonLegend' }" @click="teamKind = 'nonLegend'">
              {{ nonLegendFilterSuffix ? `${t('纯非传说 10 人', '0-Legendary')}${nonLegendFilterSuffix}` : t('纯非传说 10 人队', '0-Legendary (10)') }}
            </button>
          </div>
        </div>

        <button
          type="button"
          class="pc-btn pc-btn-sm"
          @click="copyNames(`${currentBoss.bossId}-${teamKind}-${tierKey}-${megaFilterKey}`, `${pokeName(currentBoss.bossId, currentBoss.nameZh)} ${teamKind === 'legend' ? `${t('10人含传说', 'Legend 10')}${legendFilterSuffix}` : `${t('纯非传说10人', '0-Legend 10')}${nonLegendFilterSuffix}`} (${trTierLabel(data.tierLabels.find((x) => x.key === tierKey)?.label || tierKey)})`, activePlan.ids, activePlan.namesZh)"
        >
          {{ copiedKey === `${currentBoss.bossId}-${teamKind}-${tierKey}-${megaFilterKey}` ? t('已复制 10 人队', 'Copied') : t('复制 10 人队', 'Copy 10-Mon Team') }}
        </button>
      </div>

      <div class="bb-team-10">
        <PokemonSlot
          v-for="(id, idx) in activePlan.ids"
          :key="`bb-${currentBoss.bossId}-${teamKind}-${tierKey}-${megaFilterKey}-${id}`"
          :id="id"
          :name="displayName(id, activePlan.namesZh[idx])"
          :caption="monCaption(activePlan, idx)"
          :shiny="isShinySlot(activePlan, idx)"
          :slot-no="idx + 1"
          :highlight="isShinySlot(activePlan, idx)"
          variant="avatar"
          size="md"
        />
      </div>

      <!-- 裸 R0 vs 终局顶配 R5 方案对照表 -->
      <div class="pc-table-wrap" style="margin-top: 14px;">
        <table class="pc-table">
          <thead>
            <tr>
              <th>{{ t('方案档位', 'Plan Tier') }}</th>
              <th>{{ t('平日均阶段', 'Weekday Stage') }}</th>
              <th>{{ t('平日单色 / 彩虹', 'Weekday Yield') }}</th>
              <th>{{ t('周末均阶段', 'Weekend Stage') }}</th>
              <th>{{ t('周末全色 / 彩虹', 'Weekend Yield') }}</th>
              <th>{{ t('平均存活', 'Avg Survival') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="tl in data.tierLabels" :key="tl.key" :class="{ 'bb-row-active': tierKey === tl.key }">
              <td><strong>{{ trTierLabel(tl.label) }}</strong></td>
              <td>{{ tf('第 {s} 阶', 'Stage {s}', { s: activeTeam.tiers[tl.key].weekday.step }) }}</td>
              <td>{{ activeTeam.tiers[tl.key].weekday.got }} / <strong>{{ activeTeam.tiers[tl.key].weekday.rb }} {{ t('彩虹', 'Rainbow') }}</strong></td>
              <td>{{ tf('第 {s} 阶', 'Stage {s}', { s: activeTeam.tiers[tl.key].weekend.step }) }}</td>
              <td>{{ activeTeam.tiers[tl.key].weekend.got }} / <strong>{{ activeTeam.tiers[tl.key].weekend.rb }} {{ t('彩虹', 'Rainbow') }}</strong></td>
              <td>{{ activeTeam.tiers[tl.key].weekday.durSec }}s</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 全 16 首领通用队 -->
    <div class="pc-panel">
      <div class="pc-section-title">
        <span>{{ t('全 16 首领通用队（免每日换队）', 'Universal 10-Mon Team (No Daily Swap)') }}</span>
        <div class="bb-controls">
          <div class="pc-seg" role="group" :aria-label="t('切换通用队类型', 'Universal Team Type')">
            <button type="button" class="pc-seg-btn" :class="{ active: univKind === 'legend' }" @click="univKind = 'legend'">
              {{ `${t('含传说通用', 'With Legendaries')}${legendFilterSuffix}` }}
            </button>
            <button type="button" class="pc-seg-btn" :class="{ active: univKind === 'nonLegend' }" @click="univKind = 'nonLegend'">
              {{ `${t('纯非传说通用', '0-Legendary')}${nonLegendFilterSuffix}` }}
            </button>
          </div>
          <button
            type="button"
            class="pc-btn pc-btn-sm"
            @click="copyNames(`univ-${univKind}-${tierKey}-${megaFilterKey}`, `${t('全16方块首领通用10人', 'Universal 10')} (${univKind === 'legend' ? `${t('含传说', 'With Legendaries')}${legendFilterSuffix}` : `${t('纯非传说', '0-Legend')}${nonLegendFilterSuffix}`} · ${trTierLabel(data.tierLabels.find((x) => x.key === tierKey)?.label || tierKey)})`, activeUnivPlan.ids, activeUnivPlan.namesZh)"
          >
            {{ copiedKey === `univ-${univKind}-${tierKey}-${megaFilterKey}` ? t('已复制', 'Copied') : t('复制通用队', 'Copy Universal Team') }}
          </button>
        </div>
      </div>

      <div class="bb-univ-summary">
        <span class="pc-badge pc-badge-ok">
          {{ trTierLabel(data.tierLabels.find((x) => x.key === tierKey)?.label || '') }} ·
          {{
            tf('平日均 {avg} 阶（最低 {min} 阶 · 均 {got} 方块 / {rb} 彩虹）', 'Weekday avg {avg} (min {min} · {got} blocks / {rb} Rainbow)', {
              avg: activeUniv.tiers[tierKey].weekday.avgStep,
              min: activeUniv.tiers[tierKey].weekday.minStep,
              got: activeUniv.tiers[tierKey].weekday.avgGot,
              rb: activeUniv.tiers[tierKey].weekday.avgRb
            })
          }}
        </span>
        <span class="pc-badge pc-badge-purple">
          {{
            tf('周末均 {avg} 阶（均 {got} 方块 / {rb} 彩虹）', 'Weekend avg {avg} ({got} blocks / {rb} Rainbow)', {
              avg: activeUniv.tiers[tierKey].weekend.avgStep,
              got: activeUniv.tiers[tierKey].weekend.avgGot,
              rb: activeUniv.tiers[tierKey].weekend.avgRb
            })
          }}
        </span>
      </div>

      <div class="bb-team-10">
        <PokemonSlot
          v-for="(id, idx) in activeUnivPlan.ids"
          :key="`bb-u-${univKind}-${tierKey}-${megaFilterKey}-${id}`"
          :id="id"
          :name="displayName(id, activeUnivPlan.namesZh[idx])"
          :caption="monCaption(activeUnivPlan, idx)"
          :shiny="isShinySlot(activeUnivPlan, idx)"
          :slot-no="idx + 1"
          :highlight="isShinySlot(activeUnivPlan, idx)"
          variant="avatar"
          size="md"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.bb-wrap {
  min-width: 0;
  max-width: 100%;
}

.bb-mech-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 10px;
}

@media (max-width: 900px) {
  .bb-mech-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 480px) {
  .bb-mech-grid {
    grid-template-columns: 1fr;
  }
}

.bb-speed-note {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  line-height: 1.55;
  padding: 7px 10px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg);
  border: 1px dashed var(--pc-border);
}

.bb-speed-note strong {
  color: var(--vp-c-text-1);
}

.bb-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  max-width: 100%;
}

.bb-controls .pc-seg {
  flex-wrap: wrap;
  max-width: 100%;
}

.bb-controls .pc-seg-btn {
  padding: 4px 8px;
  font-size: var(--pc-fs-xs);
}

.bb-switch-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.16s ease, background-color 0.16s ease, color 0.16s ease;
}

.bb-switch-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-text-1);
}

.bb-switch-btn.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.bb-switch-track {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 28px;
  height: 16px;
  border-radius: 999px;
  background: var(--vp-c-border);
  transition: background-color 0.16s ease;
}

.bb-switch-btn.active .bb-switch-track {
  background: var(--vp-c-brand-1);
}

.bb-switch-thumb {
  position: absolute;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 0.16s ease;
}

.bb-switch-btn.active .bb-switch-thumb {
  transform: translateX(12px);
}

.bb-boss-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 960px) {
  .bb-boss-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.bb-boss-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.bb-boss-btn:hover {
  border-color: var(--vp-c-brand-1);
}

.bb-boss-btn.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.bb-boss-spr {
  width: 38px;
  height: 38px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.bb-boss-info {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.bb-boss-name {
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-1);
}

.bb-hero {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  margin-bottom: 14px;
}

.bb-hero-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1 1 240px;
  max-width: 100%;
}

.bb-hero-spr {
  width: 64px;
  height: 64px;
  object-fit: contain;
  image-rendering: pixelated;
  background: var(--vp-c-bg-soft);
  border-radius: var(--pc-r-md);
  flex-shrink: 0;
}

.bb-hero-meta {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.bb-hero-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: var(--pc-fs-xl);
}

.bb-moves-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.bb-move-chip {
  font-size: var(--pc-fs-xs);
  padding: 1px 7px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
}

.bb-move-chip.spread {
  border-color: var(--pc-warn);
  background: var(--pc-warn-bg);
  color: var(--pc-warn);
  font-weight: 600;
}

.bb-team-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.bb-team-10 {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 780px) {
  .bb-team-10 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.bb-team-10 :deep(.ps-avatar-chip) {
  min-width: 0;
  width: 100%;
}

.pc-table tbody tr.bb-row-active,
.pc-table tbody tr.bb-row-active td {
  background: var(--vp-c-brand-soft) !important;
}

.bb-univ-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.bb-univ-summary .pc-badge {
  white-space: normal;
  height: auto;
  line-height: 1.45;
  padding: 4px 10px;
  max-width: 100%;
}

.bb-hero-spr-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: var(--pc-r-md);
  cursor: pointer;
  text-decoration: none !important;
  flex-shrink: 0;
  transition: box-shadow 0.14s ease, transform 0.14s ease;
}

.bb-hero-spr-link:hover {
  transform: translateY(-1px);
  box-shadow: 0 0 0 2px var(--vp-c-brand-1);
}

.bb-dex-dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--vp-c-bg);
  border: 1px solid var(--pc-border);
  color: var(--pc-muted);
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.bb-hero-spr-link:hover .bb-dex-dot {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #ffffff;
}

.bb-dex-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-brand-1);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  cursor: pointer;
  text-decoration: none !important;
}

.bb-dex-pill:hover {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #ffffff;
}
</style>
