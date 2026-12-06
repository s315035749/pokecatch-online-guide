<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import worldBossData from '../../data/world-boss.json';
import { worldBossPhase } from '../utils/pageContext';
import PokemonSlot from './PokemonSlot.vue';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { getTypeTextColor } from '../utils/typeColor';
import metaData from '../../data/meta.json';

const { isEn, t, tf, pokeName, typeName, regionName } = useLocale();
const { trMove, trFlavor, trCat, trTierLabel, trCostText, trTerm } = useDomainI18n();

type ShieldTierKey = 'r0' | 's0' | 'r1' | 'r2' | 'r5';
type CaptureTierKey = 'r0' | 't20' | 'r2' | 'r5';
type PoolKey = 'legend' | 'nonLegend' | 'sinnohNonLegend';

interface ShieldTeam {
  teamNo: number;
  ids: number[];
  namesZh: string[];
  isLegendFlags: boolean[];
  powers: number[];
  maxOffs: number[];
  offStats: ('atk' | 'spa')[];
  sumPower: number;
  durSec: number;
  expectedDmg: number;
  minDmg: number;
  maxDmg: number;
  boost15Dmg: number;
  boost20Dmg: number;
}

interface ShieldLineup {
  totalExpectedDmg: number;
  totalMinDmg: number;
  totalMaxDmg: number;
  totalBoost15Dmg: number;
  totalBoost20Dmg: number;
  greedyTotalDmg: number;
  rebalanceGain: number;
  teams: ShieldTeam[];
}

interface PowerRankRow {
  id: number;
  nameZh: string;
  types: string[];
  typesZh: string[];
  isLegend: boolean;
  region: string;
  sinnohAccessible: boolean;
  atk: number;
  spa: number;
  maxOff: number;
  offStat: 'atk' | 'spa';
  pow: Record<ShieldTierKey, number>;
}

interface BossMove {
  key: string;
  nameZh: string;
  type: string;
  typeZh: string;
  cat: string;
  power: number;
  noteZh?: string;
}

interface MonBuild {
  s: number;
  t: number;
  k?: number;
  pct?: number;
  r: number;
  flavorZh?: string;
  lbl: string;
}

interface FrontierEntry {
  rank: number;
  ids: number[];
  namesZh: string[];
  isLegendFlags: boolean[];
  isZeroLegend: boolean;
  sinnohAccessible: boolean;
  costScore: number;
  costSummary: string;
  winRate: number;
  avgTurns: number;
  avgKo: number;
  expectedBattles100: number | null;
  expectedTurns100: number | null;
  monBuilds: MonBuild[];
}

interface SpeedTierStat {
  winRate: number;
  avgTurns: number;
  minTurns: number;
  maxTurns: number;
  avgKo: number;
  expectedBattles100: number | null;
  expectedTurns100: number | null;
}

interface SpeedTeamGroup {
  ids: number[];
  namesZh: string[];
  flavors: string[];
  isLegendFlags: boolean[];
  sinnohAccessible: boolean;
  tiers: Record<CaptureTierKey, SpeedTierStat>;
}

interface CounterMon {
  id: number;
  nameZh: string;
  types: string[];
  typesZh: string[];
  isLegend: boolean;
  sinnohAccessible: boolean;
  flavorZh: string;
  roleZh: string;
  roleEn: string;
  soloScore: number;
}

interface PlateRow {
  plateKey: string;
  plateFr: string;
  plateZh: string;
  plateEn: string;
  formId: number;
  type: string;
  typeZh: string;
}

const data = worldBossData as unknown as {
  generatedAt: string;
  gameVersion: string;
  build: string;
  mechanics: {
    unlockRegion: string;
    unlockZh: string;
    scheduleZh: string;
    shieldDays: number;
    captureHours: number;
    perDay: number;
    teamSize: number;
    bars: number;
    fallDays: number;
    runS: number;
    refPower: number;
    runExp: number;
    minS: number;
    maxS: number;
    capPowerThreshold: number;
    spread: number;
    boostThresholds: [number, number][];
    catchRate: number;
    catchExpectedWins: number;
    catchP50Wins: number;
    catchP90Wins: number;
    catchP95Wins: number;
    offlineHours: number;
    plateCount: number;
    totalForms: number;
  };
  shield: {
    tierLabels: { key: ShieldTierKey; label: string }[];
    pools: Record<PoolKey, Record<ShieldTierKey, ShieldLineup>>;
    arceusPower: Record<ShieldTierKey, number>;
    powerRanking: PowerRankRow[];
  };
  capture: {
    boss: {
      id: number;
      nameZh: string;
      types: string[];
      typesZh: string[];
      level: number;
      hp: number;
      hpMult: number;
      powerMult: number;
      zoneZh: string;
      zoneEn: string;
      weak2x: string[];
      immune: string[];
      burst: BossMove;
      keyMoves: BossMove[];
    };
    tierLabels: { key: CaptureTierKey; label: string }[];
    costFrontier: Record<PoolKey, FrontierEntry[]>;
    speedTeams: Record<PoolKey, SpeedTeamGroup>;
    counterPool: CounterMon[];
    plates: PlateRow[];
  };
};

const typeMeta = (metaData.types || {}) as Record<string, { zh: string; en?: string; color: string }>;

const FORM_SPRITE_ID: Record<number, number> = {
  38601: 10001,
  38602: 10002,
  38603: 10003,
  49201: 10006,
  48701: 10007,
  64801: 10018,
  64101: 10019,
  64201: 10020,
  64501: 10021,
  64601: 10022,
  64602: 10023
};

function spriteUrl(id: number) {
  const sid = FORM_SPRITE_ID[id] ?? (id > 1000 ? Math.floor(id / 100) : id);
  return `${import.meta.env.BASE_URL}sprites/pokemon/${sid}.png`;
}

function shortName(name: string) {
  return name.replace(/^酋雷姆[（(](焰白酋雷姆|暗黑酋雷姆)[）)]$/, '$1');
}

function typeColor(key: string) {
  return typeMeta[key]?.color || '#7c8696';
}

// ===== 护盾阶段状态 =====
const shieldPool = ref<PoolKey>('legend');
const shieldTier = ref<ShieldTierKey>('r2');
const shieldBoost = ref<1 | 1.5 | 2>(1);
const rankSearch = ref('');
const rankNonLegendOnly = ref(false);
const rankSinnohOnly = ref(false);
const copiedKey = ref('');

const activeShieldLineup = computed<ShieldLineup>(
  () => data.shield.pools[shieldPool.value][shieldTier.value]
);

const arceusTierPow = computed(() => data.shield.arceusPower[shieldTier.value]);

function scaledTeamDmg(team: ShieldTeam) {
  if (shieldBoost.value === 1.5) return team.boost15Dmg;
  if (shieldBoost.value === 2) return team.boost20Dmg;
  return team.expectedDmg;
}

function scaledTotalDmg(lineup: ShieldLineup) {
  if (shieldBoost.value === 1.5) return lineup.totalBoost15Dmg;
  if (shieldBoost.value === 2) return lineup.totalBoost20Dmg;
  return lineup.totalExpectedDmg;
}

function scaledMinDmg(lineup: ShieldLineup) {
  return Math.round(lineup.totalMinDmg * shieldBoost.value);
}

function scaledMaxDmg(lineup: ShieldLineup) {
  return Math.round(lineup.totalMaxDmg * shieldBoost.value);
}

function scaledRebalanceGain(lineup: ShieldLineup) {
  return Math.round(lineup.rebalanceGain * shieldBoost.value);
}

function shieldSlotCaption(team: ShieldTeam, idx: number) {
  const pow = team.powers[idx];
  const stat = team.offStats[idx] === 'spa' ? t('特', 'SpA') : t('物', 'Atk');
  const base = team.maxOffs[idx];
  return `${t('力', 'P')}${pow} (${stat}${base})`;
}

function isShieldSlotShiny(team: ShieldTeam, idx: number) {
  return !team.isLegendFlags[idx] && shieldTier.value !== 'r0';
}

const filteredRanking = computed(() => {
  const q = rankSearch.value.trim().toLowerCase();
  return data.shield.powerRanking.filter((row) => {
    if (rankNonLegendOnly.value && row.isLegend) return false;
    if (rankSinnohOnly.value && !row.sinnohAccessible) return false;
    if (!q) return true;
    const en = pokeName(row.id, row.nameZh).toLowerCase();
    return (
      row.nameZh.toLowerCase().includes(q) ||
      en.includes(q) ||
      String(row.id).includes(q)
    );
  });
});

// ===== 护盾自选 18 人自动最优分 3 队试算器 =====
interface CustomPick {
  id: number;
  nameZh: string;
  isLegend: boolean;
  maxOff: number;
  offStat: 'atk' | 'spa';
  shiny: boolean;
  rank: number;
}

const customOpen = ref(false);
const customPicks = reactive<CustomPick[]>([]);

const TEAM_APART_PAIRS: [number, number[]][] = [
  [643, [646, 64602]],
  [644, [646, 64601]]
];

function isTeamApartConflict(a: number, b: number): boolean {
  for (const [k, list] of TEAM_APART_PAIRS) {
    if ((a === k && list.includes(b)) || (b === k && list.includes(a))) return true;
  }
  return false;
}

function hasTeamConflict(ids: number[]): boolean {
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (isTeamApartConflict(ids[i], ids[j])) return true;
    }
  }
  return false;
}

function calcWbPower(maxOff: number, shiny: boolean, rank: number): number {
  const mult = (shiny ? 1.1 : 1) * 1.15 ** rank;
  return Math.floor((2 * maxOff + 5) * mult);
}

function calcTeamExpectedDmg(powers: number[], boost: number): { sum: number; dur: number; dmg: number } {
  const sum = powers.reduce((acc, v) => acc + v, 0);
  if (!sum) return { sum: 0, dur: 0, dmg: 0 };
  const m = data.mechanics;
  const dur = Math.min(m.maxS, Math.max(m.minS, m.runS * (sum / m.refPower) ** m.runExp));
  const dmg = powers.reduce((acc, p) => acc + Math.round(p * dur * boost), 0);
  return { sum, dur, dmg };
}

function loadCurrentIntoCustom() {
  customPicks.splice(0, customPicks.length);
  const rankMap = new Map(data.shield.powerRanking.map((r) => [r.id, r]));
  const rVal =
    shieldTier.value === 'r1'
      ? 1
      : shieldTier.value === 'r2'
        ? 2
        : shieldTier.value === 'r5'
          ? 5
          : 0;
  const sVal = shieldTier.value !== 'r0';
  for (const team of activeShieldLineup.value.teams) {
    team.ids.forEach((id, i) => {
      const rr = rankMap.get(id);
      const isLeg = team.isLegendFlags[i];
      customPicks.push({
        id,
        nameZh: team.namesZh[i],
        isLegend: isLeg,
        maxOff: rr?.maxOff ?? team.maxOffs[i],
        offStat: rr?.offStat ?? team.offStats[i],
        shiny: isLeg ? false : sVal,
        rank: rVal
      });
    });
  }
  customOpen.value = true;
}

function toggleCustomPick(row: PowerRankRow) {
  const idx = customPicks.findIndex((p) => p.id === row.id);
  if (idx >= 0) {
    customPicks.splice(idx, 1);
    return;
  }
  if (customPicks.length >= 18) return;
  const rVal =
    shieldTier.value === 'r1'
      ? 1
      : shieldTier.value === 'r2'
        ? 2
        : shieldTier.value === 'r5'
          ? 5
          : 0;
  customPicks.push({
    id: row.id,
    nameZh: row.nameZh,
    isLegend: row.isLegend,
    maxOff: row.maxOff,
    offStat: row.offStat,
    shiny: row.isLegend ? false : shieldTier.value !== 'r0',
    rank: rVal
  });
  customOpen.value = true;
}

function isInCustom(id: number) {
  return customPicks.some((p) => p.id === id);
}

function clearCustomPicks() {
  customPicks.splice(0, customPicks.length);
}

const customSplitResult = computed(() => {
  if (!customPicks.length) return null;
  const scored = customPicks
    .map((p) => ({
      ...p,
      pow: calcWbPower(p.maxOff, p.isLegend ? false : p.shiny, p.rank)
    }))
    .sort((a, b) => b.pow - a.pow || a.id - b.id);

  // 构造初始贪心 3 队（每队最多 6 只）
  const greedyGroups: typeof scored[] = [[], [], []];
  for (const mon of scored) {
    let placed = false;
    for (let g = 0; g < 3; g++) {
      if (greedyGroups[g].length < 6 && !greedyGroups[g].some((x) => isTeamApartConflict(x.id, mon.id))) {
        greedyGroups[g].push(mon);
        placed = true;
        break;
      }
    }
    if (!placed) {
      const g = greedyGroups.findIndex((arr) => arr.length < 6);
      if (g >= 0) greedyGroups[g].push(mon);
    }
  }

  const evalGroups = (groups: typeof scored[]) => {
    let total = 0;
    const stats = groups.map((g) => {
      const st = calcTeamExpectedDmg(g.map((x) => x.pow), shieldBoost.value);
      total += st.dmg;
      return st;
    });
    return { total, stats };
  };

  const greedyEval = evalGroups(greedyGroups);

  // 局部 2-opt 与 3-way 轮换搜索，寻找 80s 封顶下的最优 3 队分法
  const bestGroups = greedyGroups.map((g) => [...g]);
  let bestEval = evalGroups(bestGroups);

  let improved = true;
  let iter = 0;
  while (improved && iter < 80) {
    improved = false;
    iter++;
    for (let g1 = 0; g1 < 3; g1++) {
      for (let g2 = g1 + 1; g2 < 3; g2++) {
        for (let i = 0; i < bestGroups[g1].length; i++) {
          for (let j = 0; j < bestGroups[g2].length; j++) {
            const a = bestGroups[g1][i];
            const b = bestGroups[g2][j];
            bestGroups[g1][i] = b;
            bestGroups[g2][j] = a;
            if (!hasTeamConflict(bestGroups[g1].map((x) => x.id)) && !hasTeamConflict(bestGroups[g2].map((x) => x.id))) {
              const cur = evalGroups(bestGroups);
              if (cur.total > bestEval.total) {
                bestEval = cur;
                improved = true;
                continue;
              }
            }
            bestGroups[g1][i] = a;
            bestGroups[g2][j] = b;
          }
        }
      }
    }
    if (!improved && bestGroups[0].length && bestGroups[1].length && bestGroups[2].length) {
      outer3: for (let i = 0; i < bestGroups[0].length; i++) {
        for (let j = 0; j < bestGroups[1].length; j++) {
          for (let k = 0; k < bestGroups[2].length; k++) {
            const a = bestGroups[0][i];
            const b = bestGroups[1][j];
            const c = bestGroups[2][k];
            // 方向 1: a->g1, b->g2, c->g0
            bestGroups[0][i] = c;
            bestGroups[1][j] = a;
            bestGroups[2][k] = b;
            if (
              !hasTeamConflict(bestGroups[0].map((x) => x.id)) &&
              !hasTeamConflict(bestGroups[1].map((x) => x.id)) &&
              !hasTeamConflict(bestGroups[2].map((x) => x.id))
            ) {
              const cur = evalGroups(bestGroups);
              if (cur.total > bestEval.total) {
                bestEval = cur;
                improved = true;
                break outer3;
              }
            }
            // 方向 2: a->g2, c->g1, b->g0
            bestGroups[0][i] = b;
            bestGroups[1][j] = c;
            bestGroups[2][k] = a;
            if (
              !hasTeamConflict(bestGroups[0].map((x) => x.id)) &&
              !hasTeamConflict(bestGroups[1].map((x) => x.id)) &&
              !hasTeamConflict(bestGroups[2].map((x) => x.id))
            ) {
              const cur = evalGroups(bestGroups);
              if (cur.total > bestEval.total) {
                bestEval = cur;
                improved = true;
                break outer3;
              }
            }
            bestGroups[0][i] = a;
            bestGroups[1][j] = b;
            bestGroups[2][k] = c;
          }
        }
      }
    }
  }

  const teams = bestGroups
    .map((g, idx) => ({
      members: [...g].sort((a, b) => b.pow - a.pow),
      stat: bestEval.stats[idx]
    }))
    .filter((x) => x.members.length > 0)
    .sort((a, b) => b.stat.dmg - a.stat.dmg);

  return {
    teams,
    totalDmg: bestEval.total,
    greedyDmg: greedyEval.total,
    gain: Math.max(0, bestEval.total - greedyEval.total)
  };
});

// ===== 捕获阶段状态 =====
const frontierPool = ref<PoolKey>('legend');
const speedPool = ref<PoolKey>('legend');
const speedTier = ref<CaptureTierKey>('r2');
const counterFilter = ref<'all' | 'nonLegend' | 'sinnoh'>('all');

const activeFrontier = computed<FrontierEntry[]>(
  () => data.capture.costFrontier[frontierPool.value] || []
);

const activeSpeedGroup = computed<SpeedTeamGroup>(
  () => data.capture.speedTeams[speedPool.value]
);

const activeSpeedStat = computed<SpeedTierStat>(
  () => activeSpeedGroup.value.tiers[speedTier.value]
);

const filteredCounters = computed(() =>
  data.capture.counterPool.filter((c) => {
    if (counterFilter.value === 'nonLegend') return !c.isLegend;
    if (counterFilter.value === 'sinnoh') return !c.isLegend && c.sinnohAccessible;
    return true;
  })
);

function speedMonCaption(group: SpeedTeamGroup, idx: number) {
  const fl = trFlavor(group.flavors[idx] || '辣');
  if (speedTier.value === 'r0') return t('裸 R0', 'Bare R0');
  if (speedTier.value === 't20') return `${fl}+20%·R0`;
  const r = speedTier.value === 'r5' ? 'R5' : 'R2';
  return `${fl}+20%·${r}`;
}

function isSpeedSlotShiny(group: SpeedTeamGroup, idx: number) {
  return !group.isLegendFlags[idx] && (speedTier.value === 'r2' || speedTier.value === 'r5');
}

function formatBuildLabel(b: MonBuild) {
  const label = b.lbl.replace(/^闪·?/, '') || 'R0';
  return isEn.value ? trCostText(label) : label;
}

function winRateBadgeClass(wr: number) {
  if (wr >= 90) return 'pc-badge-ok';
  if (wr >= 50) return 'pc-badge-warn';
  return '';
}

function trMoveNote(noteZh?: string) {
  if (!noteZh || !isEn.value) return noteZh || '';
  if (noteZh === '常规') return 'Standard';
  if (noteZh === '动态反击常见') return 'Common Counter';
  if (noteZh === '狂暴全体') return 'Burst AOE';
  if (noteZh === '固定伤害') return 'Fixed Dmg';
  return noteZh;
}

async function copyText(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = key;
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1500);
  } catch {
    // 忽略无剪贴板权限
  }
}

function copyTeamNames(key: string, label: string, ids: number[], namesZh: string[]) {
  const line = ids.map((id, i) => pokeName(id, shortName(namesZh[i]))).join(' / ');
  copyText(key, `${label}: ${line}`);
}

function copyAllShieldRounds() {
  const lines = activeShieldLineup.value.teams.map((tm) => {
    const names = tm.ids.map((id, i) => pokeName(id, shortName(tm.namesZh[i]))).join(' / ');
    return tf('第 {n} 轮：{names}', 'Round {n}: {names}', { n: tm.teamNo, names });
  });
  copyText('shield-all', lines.join('\n'));
}

function copyCustomSplit() {
  if (!customSplitResult.value) return;
  const lines = customSplitResult.value.teams.map((tm, i) => {
    const names = tm.members.map((m) => pokeName(m.id, shortName(m.nameZh))).join(' / ');
    return tf('第 {n} 轮（{d}）：{names}', 'Round {n} ({d}): {names}', {
      n: i + 1,
      d: tm.stat.dmg.toLocaleString(),
      names
    });
  });
  copyText('custom-split', lines.join('\n'));
}
</script>

<template>
  <div class="wb-wrap">
    <!-- ==================== 阶段 1：护盾输出战 ==================== -->
    <template v-if="worldBossPhase === 'shield'">
      <details class="pc-details wb-rules-fold">
        <summary>{{ t('护盾机制与 80 秒封顶规律', 'Shield Rules & 80s-Cap Formula') }}</summary>
        <div class="wb-mech-grid" style="margin-top: 12px;">
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('解锁与周期', 'Unlock & Schedule') }}</div>
            <div class="pc-kpi-val">{{ t('每周五 18:00', 'Fridays 18:00 CET') }}</div>
            <div class="pc-meta">{{ t('通关神奥联盟 · 护盾期 3 天', 'Sinnoh League · 3-Day Shield') }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('每日出战名额', 'Daily Quota') }}</div>
            <div class="pc-kpi-val ok">{{ t('3 轮 × 6 只 = 18 只', '3 × 6 = 18 Pokémon') }}</div>
            <div class="pc-meta">{{ t('出战过的宝可梦休息至次日', 'Used Pokémon rest until next day') }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('80 秒封顶线', '80s Duration Cap') }}</div>
            <div class="pc-kpi-val warn">{{ t('单队战力 2,311', 'Team Power 2,311') }}</div>
            <div class="pc-meta">{{ t('溢出战力每点收益从 120 降至 80', 'Marginal gain drops from 120 to 80 above cap') }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('落后追赶倍率', 'Catch-Up Boost') }}</div>
            <div class="pc-kpi-val">{{ t('×1.5 / ×2.0', '×1.5 / ×2.0') }}</div>
            <div class="pc-meta">{{ t('全服进度 <80% 触发 ×1.5，<50% 触发 ×2.0', '<80% pace -> ×1.5, <50% -> ×2.0') }}</div>
          </div>
        </div>
        <div class="wb-formula-note">
          <strong>{{ t('伤害公式铁律', 'Damage Formula') }}</strong>{{ t('：', ': ') }}
          {{
            t(
              '护盾战按“Lv.100 × 物攻/特攻较高项种族值 × 异色(+10%) × 宝石阶(1.15^R)”计算。宝可方块口味、招式威力、属性克制、速度与双防均不生效。异色战槌龙与异色请假王战力高于大多数传说。单队总战力超过 2,311 后时长锁死 80 秒，其余轮次未封顶时匀出溢出战力可提高日总伤害。',
              'Shield damage depends only on Lv.100 × max(Atk, SpA) × Shiny(+10%) × 1.15^Rank. Pokéblock Taste, moves, types, Speed, and defenses are ignored, so Shiny Rampardos and Slaking outrank most Legendaries. Duration caps at 80s once team power reaches 2,311; shifting excess power to uncapped rounds increases daily total damage.'
            )
          }}
        </div>
      </details>

      <!-- 每日 3 轮 18 人配队 -->
      <div class="pc-panel">
        <div class="pc-section-title">
          <span>{{ t('每日 3 轮 18 人护盾排班', 'Daily 3-Round (18-Mon) Shield Lineups') }}</span>
          <div class="wb-controls">
            <div class="pc-seg" role="group" :aria-label="t('切换选将池', 'Select Pool')">
              <button type="button" class="pc-seg-btn" :class="{ active: shieldPool === 'legend' }" @click="shieldPool = 'legend'">
                {{ t('含传说', 'With Legendaries') }}
              </button>
              <button type="button" class="pc-seg-btn" :class="{ active: shieldPool === 'nonLegend' }" @click="shieldPool = 'nonLegend'">
                {{ t('纯非传说', '0-Legendary') }}
              </button>
              <button type="button" class="pc-seg-btn" :class="{ active: shieldPool === 'sinnohNonLegend' }" @click="shieldPool = 'sinnohNonLegend'">
                {{ t('仅神奥及以前', 'Sinnoh & Earlier') }}
              </button>
            </div>

            <div class="pc-seg" role="group" :aria-label="t('切换追赶倍率', 'Boost Multiplier')">
              <button type="button" class="pc-seg-btn" :class="{ active: shieldBoost === 1 }" @click="shieldBoost = 1">×1</button>
              <button type="button" class="pc-seg-btn" :class="{ active: shieldBoost === 1.5 }" @click="shieldBoost = 1.5">×1.5</button>
              <button type="button" class="pc-seg-btn" :class="{ active: shieldBoost === 2 }" @click="shieldBoost = 2">×2</button>
            </div>
          </div>
        </div>

        <div class="wb-tier-row">
          <div class="pc-seg" role="group" :aria-label="t('切换护盾练度档位', 'Select Shield Build Tier')">
            <button
              v-for="tl in data.shield.tierLabels"
              :key="tl.key"
              type="button"
              class="pc-seg-btn"
              :class="{ active: shieldTier === tl.key }"
              @click="shieldTier = tl.key"
            >
              {{ trTierLabel(tl.label) }}
            </button>
          </div>
          <div class="wb-tier-actions">
            <button type="button" class="pc-btn pc-btn-sm" @click="loadCurrentIntoCustom">
              {{ t('导入自选试算', 'Load into Optimizer') }}
            </button>
            <button type="button" class="pc-btn pc-btn-sm" @click="copyAllShieldRounds">
              {{ copiedKey === 'shield-all' ? t('已复制全 3 轮', 'Copied 3 Rounds') : t('复制全 3 轮', 'Copy All 3 Rounds') }}
            </button>
          </div>
        </div>

        <!-- 汇总 KPI -->
        <div class="wb-kpi-grid">
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('日总预期伤害', 'Daily Expected Damage') }}</div>
            <div class="pc-kpi-val ok">{{ scaledTotalDmg(activeShieldLineup).toLocaleString() }}</div>
            <div class="pc-meta">
              {{
                tf('±10% 区间：{min} ~ {max}', '±10% Range: {min} – {max}', {
                  min: scaledMinDmg(activeShieldLineup).toLocaleString(),
                  max: scaledMaxDmg(activeShieldLineup).toLocaleString()
                })
              }}
            </div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('80 秒封顶均衡增益', '80s-Cap Rebalance Gain') }}</div>
            <div class="pc-kpi-val" :class="{ ok: activeShieldLineup.rebalanceGain > 0 }">
              {{
                activeShieldLineup.rebalanceGain > 0
                  ? `+${scaledRebalanceGain(activeShieldLineup).toLocaleString()}`
                  : t('无需调整', 'Optimal as Greedy')
              }}
            </div>
            <div class="pc-meta">
              {{
                activeShieldLineup.rebalanceGain > 0
                  ? t('已自动将第 1 轮溢出战力匀给未封顶轮次', 'Excess power shifted from capped Round 1')
                  : t('3 轮同时未封顶或同时满 80 秒，贪心即最优', 'All 3 rounds share the same side of the 80s cap')
              }}
            </div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('已捕获阿尔宙斯战力', 'Caught Arceus Power') }}</div>
            <div class="pc-kpi-val">
              <button type="button" class="wb-inline-dex" @click="openQuickDex(493)">
                {{ arceusTierPow }}
              </button>
            </div>
            <div class="pc-meta">{{ t('双攻 120 · 首捕推荐未计入', '120 Atk/SpA · Excluded from pre-catch picks') }}</div>
          </div>
        </div>

        <!-- 3 轮攻击卡片 -->
        <div class="wb-rounds-stack">
          <div
            v-for="team in activeShieldLineup.teams"
            :key="`${shieldPool}-${shieldTier}-${team.teamNo}`"
            class="wb-round-card"
          >
            <div class="wb-round-head">
              <div class="wb-round-title-group">
                <strong>{{ tf('第 {n} 轮攻击', 'Round {n}', { n: team.teamNo }) }}</strong>
                <span class="pc-badge" :class="team.durSec >= data.mechanics.maxS ? 'pc-badge-ok' : 'pc-badge-warn'">
                  {{ team.durSec >= data.mechanics.maxS ? t('满 80s 封顶', '80s Cap') : tf('{s}s', '{s}s', { s: Number(team.durSec).toFixed(1) }) }}
                </span>
                <span class="pc-meta">
                  {{ tf('总战力 {p}', 'Power {p}', { p: team.sumPower.toLocaleString() }) }}
                </span>
                <span class="wb-round-dmg">
                  {{ tf('预期 {d}', 'Est. {d}', { d: scaledTeamDmg(team).toLocaleString() }) }}
                </span>
              </div>
              <button
                type="button"
                class="pc-btn pc-btn-sm"
                @click="
                  copyTeamNames(
                    `wb-r-${team.teamNo}`,
                    tf('世界首领护盾第{n}轮', 'World Boss Shield R{n}', { n: team.teamNo }),
                    team.ids,
                    team.namesZh
                  )
                "
              >
                {{ copiedKey === `wb-r-${team.teamNo}` ? t('已复制', 'Copied') : t('复制本轮', 'Copy Round') }}
              </button>
            </div>

            <div class="wb-team-6">
              <PokemonSlot
                v-for="(id, idx) in team.ids"
                :key="`s-${team.teamNo}-${id}`"
                :id="id"
                :name="pokeName(id, shortName(team.namesZh[idx]))"
                :caption="shieldSlotCaption(team, idx)"
                :shiny="isShieldSlotShiny(team, idx)"
                :slot-no="idx + 1"
                :highlight="isShieldSlotShiny(team, idx)"
                variant="avatar"
                size="md"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 自选 18 人自动最优分 3 队试算器 -->
      <div class="pc-panel">
        <div class="pc-section-title">
          <span>
            {{ tf('自选 18 人自动分队试算（已选 {n}/18）', 'Custom 18-Mon Auto-Splitter ({n}/18)', { n: customPicks.length }) }}
          </span>
          <div class="wb-controls">
            <button type="button" class="pc-btn pc-btn-sm" @click="loadCurrentIntoCustom">
              {{ t('载入当前 18 人', 'Load Preset 18') }}
            </button>
            <button v-if="customPicks.length" type="button" class="pc-btn pc-btn-sm" @click="copyCustomSplit">
              {{ copiedKey === 'custom-split' ? t('已复制排班', 'Copied Split') : t('复制排班', 'Copy Split') }}
            </button>
            <button v-if="customPicks.length" type="button" class="pc-btn pc-btn-sm" @click="clearCustomPicks">
              {{ t('清空自选', 'Clear') }}
            </button>
          </div>
        </div>

        <div v-if="!customPicks.length" class="wb-empty">
          {{
            t(
              '还没有选择宝可梦。载入当前 18 人或从战力榜添加最多 18 只后，这里会显示最优 3 轮分队。',
              'No Pokémon selected yet. Load the preset 18 or add up to 18 Pokémon from the power ranking to see the optimal 3-round split here.'
            )
          }}
        </div>

        <template v-else>
          <!-- 自选池编辑条 -->
          <div class="wb-custom-chips">
            <div v-for="pick in customPicks" :key="`cp-${pick.id}`" class="wb-custom-chip">
              <img :src="spriteUrl(pick.id)" :alt="pokeName(pick.id, pick.nameZh)" width="28" height="28" loading="lazy" />
              <span class="wb-chip-name">{{ pokeName(pick.id, shortName(pick.nameZh)) }}</span>
              <button
                v-if="!pick.isLegend"
                type="button"
                class="wb-mini-toggle"
                :class="{ active: pick.shiny }"
                :title="t('切换异色 (+10%)', 'Toggle Shiny (+10%)')"
                @click="pick.shiny = !pick.shiny"
              >
                {{ t('闪', 'S') }}
              </button>
              <select
                v-model.number="pick.rank"
                class="wb-mini-select"
                :aria-label="tf('{name} 宝石阶数', '{name} Gem Rank', { name: pokeName(pick.id, pick.nameZh) })"
              >
                <option v-for="r in [0, 1, 2, 3, 4, 5]" :key="r" :value="r">R{{ r }}</option>
              </select>
              <span class="wb-chip-pow">{{ calcWbPower(pick.maxOff, pick.isLegend ? false : pick.shiny, pick.rank) }}</span>
              <button
                type="button"
                class="wb-chip-rm"
                :aria-label="tf('移除 {name}', 'Remove {name}', { name: pokeName(pick.id, pick.nameZh) })"
                @click="customPicks.splice(customPicks.indexOf(pick), 1)"
              >
                ×
              </button>
            </div>
          </div>

          <!-- 自动最优分 3 队结果 -->
          <div v-if="customSplitResult" class="wb-custom-out">
            <div class="wb-custom-summary">
              <span class="pc-badge pc-badge-ok">
                {{ tf('最优 3 轮总预期：{d}', 'Optimal 3-Round Est.: {d}', { d: customSplitResult.totalDmg.toLocaleString() }) }}
              </span>
              <span v-if="customSplitResult.gain > 0" class="pc-badge pc-badge-purple">
                {{ tf('比纯贪心多赚 +{g}', '+{g} over naive greedy', { g: customSplitResult.gain.toLocaleString() }) }}
              </span>
              <span v-else class="pc-meta">
                {{ t('当前练度下纯按战力降序分 3 队已达最优', 'Current roster is already optimal under greedy sorting') }}
              </span>
            </div>

            <div class="wb-custom-teams">
              <div v-for="(tm, ti) in customSplitResult.teams" :key="`ct-${ti}`" class="wb-custom-team-box">
                <div class="wb-ct-head">
                  <strong>{{ tf('第 {n} 轮', 'Round {n}', { n: ti + 1 }) }}</strong>
                  <span class="pc-meta">
                    {{ tf('战力 {s} · {t}s · 预期 {d}', 'Pow {s} · {t}s · Est. {d}', { s: tm.stat.sum, t: tm.stat.dur.toFixed(1), d: tm.stat.dmg.toLocaleString() }) }}
                  </span>
                </div>
                <div class="wb-ct-names">
                  <button
                    v-for="m in tm.members"
                    :key="`ctm-${m.id}`"
                    type="button"
                    class="wb-ct-pill"
                    @click="openQuickDex(m.id)"
                  >
                    <img :src="spriteUrl(m.id)" :alt="pokeName(m.id, m.nameZh)" width="22" height="22" loading="lazy" />
                    <span>{{ pokeName(m.id, shortName(m.nameZh)) }}</span>
                    <small>{{ m.pow }}</small>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </template>
      </div>

      <!-- Top 60 护盾战力总榜 -->
      <div class="pc-panel">
        <div class="pc-section-title">
          <span>{{ tf('护盾战力 Top {n} 速查榜', 'Top {n} Shield Power Ranking', { n: data.shield.powerRanking.length }) }}</span>
          <div class="wb-controls">
            <input
              v-model="rankSearch"
              type="search"
              class="wb-search"
              :placeholder="t('搜索名称或图鉴编号', 'Search name or Dex #')"
              :aria-label="t('搜索护盾战力榜', 'Search Shield Power Ranking')"
            />
            <button
              type="button"
              class="pc-btn pc-btn-sm"
              :class="{ 'wb-btn-active': rankNonLegendOnly }"
              @click="rankNonLegendOnly = !rankNonLegendOnly"
            >
              {{ t('仅非传说', '0-Legend') }}
            </button>
            <button
              type="button"
              class="pc-btn pc-btn-sm"
              :class="{ 'wb-btn-active': rankSinnohOnly }"
              @click="rankSinnohOnly = !rankSinnohOnly"
            >
              {{ t('仅神奥及以前', 'Sinnoh & Earlier') }}
            </button>
          </div>
        </div>

        <div class="pc-table-wrap">
          <table class="pc-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{{ t('宝可梦', 'Pokémon') }}</th>
                <th>{{ t('地区', 'Region') }}</th>
                <th>{{ t('高攻项', 'Max Stat') }}</th>
                <th>{{ t('裸 R0', 'Bare R0') }}</th>
                <th>{{ t('异色 R0', 'Shiny R0') }}</th>
                <th>{{ t('闪·R1', 'Shiny R1') }}</th>
                <th>{{ t('闪·R2', 'Shiny R2') }}</th>
                <th>{{ t('闪·R5', 'Shiny R5') }}</th>
                <th>{{ t('试算', 'Pick') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in filteredRanking" :key="`rk-${row.id}`">
                <td>{{ idx + 1 }}</td>
                <td>
                  <button type="button" class="wb-tbl-mon" @click="openQuickDex(row.id)">
                    <img :src="spriteUrl(row.id)" :alt="pokeName(row.id, row.nameZh)" width="30" height="30" loading="lazy" />
                    <span>{{ pokeName(row.id, shortName(row.nameZh)) }}</span>
                    <span v-if="row.isLegend" class="pc-tag">{{ t('传说', 'Leg') }}</span>
                  </button>
                </td>
                <td>{{ regionName(row.region) }}</td>
                <td>{{ row.offStat === 'spa' ? t('特攻', 'SpA') : t('物攻', 'Atk') }} {{ row.maxOff }}</td>
                <td>{{ row.pow.r0 }}</td>
                <td>{{ row.pow.s0 }}</td>
                <td>{{ row.pow.r1 }}</td>
                <td><strong>{{ row.pow.r2 }}</strong></td>
                <td>{{ row.pow.r5 }}</td>
                <td>
                  <button
                    type="button"
                    class="pc-btn pc-btn-sm"
                    :class="{ 'wb-btn-active': isInCustom(row.id) }"
                    :disabled="!isInCustom(row.id) && customPicks.length >= 18"
                    @click="toggleCustomPick(row)"
                  >
                    {{ isInCustom(row.id) ? t('移除', 'Remove') : t('添加', 'Add') }}
                  </button>
                </td>
              </tr>
              <tr v-if="!filteredRanking.length">
                <td colspan="10" class="wb-empty-cell">
                  {{ t('没有匹配的宝可梦。调整筛选条件或清空搜索词后重试。', 'No matching Pokémon. Adjust filters or clear the search box.') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ==================== 阶段 2：阿尔宙斯捕获战 ==================== -->
    <template v-else>
      <!-- 首领概览 + 捕获概率 KPI -->
      <div class="pc-panel">
        <div class="wb-boss-hero">
          <div class="wb-boss-left">
            <button
              type="button"
              class="wb-boss-spr-btn"
              :title="tf('查看 {name} 临时图鉴', 'Open {name} Quick Pokédex', { name: pokeName(493, data.capture.boss.nameZh) })"
              @click="openQuickDex(493)"
            >
              <img :src="spriteUrl(493)" :alt="pokeName(493, data.capture.boss.nameZh)" width="74" height="74" />
              <span class="wb-dex-dot" aria-hidden="true">↗</span>
            </button>
            <div class="wb-boss-meta">
              <div class="wb-boss-title-line">
                <strong>{{ pokeName(493, data.capture.boss.nameZh) }}</strong>
                <span
                  v-for="(tp, ti) in data.capture.boss.types"
                  :key="tp"
                  class="wb-type-pill"
                  :style="{ backgroundColor: typeColor(tp), color: getTypeTextColor(tp) }"
                >
                  {{ typeName(tp, data.capture.boss.typesZh[ti]) }}
                </span>
                <span class="pc-tag">Lv.{{ data.capture.boss.level }}</span>
                <span class="pc-tag">HP {{ data.capture.boss.hp.toLocaleString() }}</span>
                <span class="pc-badge pc-badge-warn">{{ t(data.capture.boss.zoneZh, data.capture.boss.zoneEn) }}</span>
              </div>
              <div class="wb-moves-row">
                <span class="pc-meta">{{ t('狂暴：', 'Burst: ') }}</span>
                <span class="wb-move-chip burst">
                  {{ trMove(data.capture.boss.burst.nameZh) }} ({{ typeName(data.capture.boss.burst.type, data.capture.boss.burst.typeZh) }} · {{ trCat(data.capture.boss.burst.cat) }} · AOE)
                </span>
                <span v-for="m in data.capture.boss.keyMoves" :key="m.key" class="wb-move-chip">
                  {{ trMove(m.nameZh) }} ({{ typeName(m.type, m.typeZh) }}{{ m.noteZh ? ` · ${trMoveNote(m.noteZh)}` : '' }})
                </span>
              </div>
              <div class="pc-meta">
                <strong>{{ t('2× 弱点', '2× Weak') }}</strong>{{ t('：', ': ') }}{{ data.capture.boss.weak2x.map((x) => { const s = trTerm(x); return isEn ? s.charAt(0).toUpperCase() + s.slice(1) : s; }).join(isEn ? ', ' : '、') }} ·
                <strong>{{ t('一般免疫', 'Immune to Normal') }}</strong>{{ t('：', ': ') }}{{ data.capture.boss.immune.map((x) => { const s = trTerm(x); return isEn ? s.charAt(0).toUpperCase() + s.slice(1) : s; }).join(isEn ? ', ' : '、') }}
              </div>
            </div>
          </div>

          <div class="wb-cap-kpis">
            <div class="pc-kpi">
              <div class="pc-kpi-label">{{ t('单胜捕获率', 'Catch Rate / Win') }}</div>
              <div class="pc-kpi-val warn">1%</div>
              <div class="pc-meta">{{ t('无树果 · 无大师球保底', 'No berries · No pity') }}</div>
            </div>
            <div class="pc-kpi">
              <div class="pc-kpi-label">{{ t('捕获窗口', 'Capture Window') }}</div>
              <div class="pc-kpi-val">{{ tf('{h} 小时', '{h} Hours', { h: data.mechanics.captureHours }) }}</div>
              <div class="pc-meta">{{ tf('每期 1 只 · 离线挂机 ≤{h}h', '1/edition · Offline ≤{h}h', { h: data.mechanics.offlineHours }) }}</div>
            </div>
            <div class="pc-kpi">
              <div class="pc-kpi-label">{{ t('期望胜场', 'Expected Wins') }}</div>
              <div class="pc-kpi-val ok">{{ data.mechanics.catchExpectedWins }}</div>
              <div class="pc-meta">
                {{
                  tf('50%: {p50} · 90%: {p90} · 95%: {p95}', '50%: {p50} · 90%: {p90} · 95%: {p95}', {
                    p50: data.mechanics.catchP50Wins,
                    p90: data.mechanics.catchP90Wins,
                    p95: data.mechanics.catchP95Wins
                  })
                }}
              </div>
            </div>
          </div>
        </div>

        <div class="wb-formula-note" style="margin-top: 12px;">
          <strong>{{ t('对策要点', 'Tactical Note') }}</strong>{{ t('：', ': ') }}
          {{
            t(
              '阿尔宙斯掌握预知未来（超能力）、大地之力（地面）与制裁光砾（一般全体狂暴）。反击会自动挑选克制招式，钢、毒、岩易吃大地之力。裸 R0 纯格斗队极易团灭，低练度开荒需混编抗性或免疫位稳过。R2 以上再换高爆发速刷队压缩百胜耗时。',
              'Arceus pairs Psychic (Future Sight), Ground (Earth Power), and Normal AOE Burst (Judgment), while its counter dynamically picks super-effective hits (Steel/Poison/Rock eat Earth Power). Glass-cannon Fighting teams wipe at Bare R0; low-cost clears rely on resistances/immunities, while R2+ teams prioritize minimum turns per 100 wins.'
            )
          }}
        </div>
      </div>

      <!-- 低成本帕累托稳过阶梯 -->
      <div class="pc-panel">
        <div class="pc-section-title">
          <span>{{ t('低成本稳过阶梯（100 局实测）', 'Low-Cost Clear Frontier (100-Run Verified)') }}</span>
          <div class="pc-seg" role="group" :aria-label="t('切换低成本池', 'Select Frontier Pool')">
            <button type="button" class="pc-seg-btn" :class="{ active: frontierPool === 'legend' }" @click="frontierPool = 'legend'">
              {{ t('含传说（≤1）', '≤1 Legendary') }}
            </button>
            <button type="button" class="pc-seg-btn" :class="{ active: frontierPool === 'nonLegend' }" @click="frontierPool = 'nonLegend'">
              {{ t('纯非传说', '0-Legendary') }}
            </button>
            <button type="button" class="pc-seg-btn" :class="{ active: frontierPool === 'sinnohNonLegend' }" @click="frontierPool = 'sinnohNonLegend'">
              {{ t('仅神奥及以前', 'Sinnoh & Earlier') }}
            </button>
          </div>
        </div>

        <div class="wb-frontier-list">
          <div
            v-for="entry in activeFrontier"
            :key="`fr-${frontierPool}-${entry.rank}`"
            class="wb-frontier-card"
          >
            <div class="wb-round-head">
              <div class="wb-round-title-group">
                <strong>{{ tf('第 {n} 档', 'Tier {n}', { n: entry.rank }) }}</strong>
                <span class="pc-badge" :class="winRateBadgeClass(entry.winRate)">
                  {{ tf('胜率 {wr}%', '{wr}% Win', { wr: entry.winRate }) }}
                </span>
                <span class="pc-meta">{{ tf('均 {t} 回合 · 倒下 {ko}', '{t} turns · {ko} KO', { t: entry.avgTurns, ko: entry.avgKo }) }}</span>
                <span v-if="entry.expectedBattles100" class="pc-meta">
                  {{ tf('百胜约打 {b} 场', '~{b} battles / 100 wins', { b: entry.expectedBattles100 }) }}
                </span>
                <span class="pc-tag">{{ trCostText(entry.costSummary) }}</span>
              </div>
              <button
                type="button"
                class="pc-btn pc-btn-sm"
                @click="
                  copyTeamNames(
                    `fr-${frontierPool}-${entry.rank}`,
                    tf('阿尔宙斯第{n}档稳过队', 'Arceus Frontier Tier {n}', { n: entry.rank }),
                    entry.ids,
                    entry.namesZh
                  )
                "
              >
                {{ copiedKey === `fr-${frontierPool}-${entry.rank}` ? t('已复制', 'Copied') : t('复制阵容', 'Copy Team') }}
              </button>
            </div>

            <div class="wb-team-6">
              <PokemonSlot
                v-for="(id, idx) in entry.ids"
                :key="`fr-${frontierPool}-${entry.rank}-${id}`"
                :id="id"
                :name="pokeName(id, shortName(entry.namesZh[idx]))"
                :caption="entry.monBuilds[idx] ? formatBuildLabel(entry.monBuilds[idx]) : ''"
                :shiny="!!entry.monBuilds[idx]?.s"
                :slot-no="idx + 1"
                :highlight="!!entry.monBuilds[idx]?.s"
                variant="avatar"
                size="md"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 24 小时极速刷球队（4 档参考练度） -->
      <div class="pc-panel">
        <div class="pc-section-title">
          <span>{{ t('24 小时极速刷球配队', '24h Speed-Farm Teams') }}</span>
          <div class="wb-controls">
            <div class="pc-seg" role="group" :aria-label="t('切换速刷池', 'Select Speed Pool')">
              <button type="button" class="pc-seg-btn" :class="{ active: speedPool === 'legend' }" @click="speedPool = 'legend'">
                {{ t('含传说顶配', 'With Legendaries') }}
              </button>
              <button type="button" class="pc-seg-btn" :class="{ active: speedPool === 'nonLegend' }" @click="speedPool = 'nonLegend'">
                {{ t('纯非传说', '0-Legendary') }}
              </button>
              <button type="button" class="pc-seg-btn" :class="{ active: speedPool === 'sinnohNonLegend' }" @click="speedPool = 'sinnohNonLegend'">
                {{ t('仅神奥及以前', 'Sinnoh & Earlier') }}
              </button>
            </div>
            <button
              type="button"
              class="pc-btn pc-btn-sm"
              @click="
                copyTeamNames(
                  `spd-${speedPool}`,
                  t('阿尔宙斯极速刷球队', 'Arceus Speed-Farm Team'),
                  activeSpeedGroup.ids,
                  activeSpeedGroup.namesZh
                )
              "
            >
              {{ copiedKey === `spd-${speedPool}` ? t('已复制', 'Copied') : t('复制速刷队', 'Copy Speed Team') }}
            </button>
          </div>
        </div>

        <div class="wb-tier-row">
          <div class="pc-seg" role="group" :aria-label="t('切换速刷练度档位', 'Select Speed Tier')">
            <button
              v-for="tl in data.capture.tierLabels"
              :key="tl.key"
              type="button"
              class="pc-seg-btn"
              :class="{ active: speedTier === tl.key }"
              @click="speedTier = tl.key"
            >
              {{ trTierLabel(tl.label) }}
            </button>
          </div>
          <div class="wb-speed-badges">
            <span class="pc-badge" :class="winRateBadgeClass(activeSpeedStat.winRate)">
              {{ tf('胜率 {wr}%', '{wr}% Win', { wr: activeSpeedStat.winRate }) }}
            </span>
            <span class="pc-badge">
              {{ tf('均 {t} 回合', '{t} avg turns', { t: activeSpeedStat.avgTurns }) }}
            </span>
            <span v-if="activeSpeedStat.expectedTurns100" class="pc-badge pc-badge-purple">
              {{ tf('百胜约 {tt} 回合', '~{tt} turns / 100 wins', { tt: activeSpeedStat.expectedTurns100.toLocaleString() }) }}
            </span>
          </div>
        </div>

        <div class="wb-team-6">
          <PokemonSlot
            v-for="(id, idx) in activeSpeedGroup.ids"
            :key="`sp-${speedPool}-${id}`"
            :id="id"
            :name="pokeName(id, shortName(activeSpeedGroup.namesZh[idx]))"
            :caption="speedMonCaption(activeSpeedGroup, idx)"
            :shiny="isSpeedSlotShiny(activeSpeedGroup, idx)"
            :slot-no="idx + 1"
            :highlight="isSpeedSlotShiny(activeSpeedGroup, idx)"
            variant="avatar"
            size="md"
          />
        </div>

        <div class="pc-table-wrap" style="margin-top: 14px;">
          <table class="pc-table">
            <thead>
              <tr>
                <th>{{ t('练度档位', 'Build Tier') }}</th>
                <th>{{ t('100 局胜率', 'Win Rate') }}</th>
                <th>{{ t('平均回合', 'Avg Turns') }}</th>
                <th>{{ t('最快 ~ 最慢', 'Min – Max') }}</th>
                <th>{{ t('场均倒下', 'Avg KO') }}</th>
                <th>{{ t('百胜预期场次', 'Est. Battles / 100W') }}</th>
                <th>{{ t('百胜总回合', 'Est. Turns / 100W') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="tl in data.capture.tierLabels" :key="`st-${tl.key}`" :class="{ 'wb-row-active': speedTier === tl.key }">
                <td><strong>{{ trTierLabel(tl.label) }}</strong></td>
                <td>{{ activeSpeedGroup.tiers[tl.key].winRate }}%</td>
                <td>{{ activeSpeedGroup.tiers[tl.key].avgTurns }}</td>
                <td>{{ activeSpeedGroup.tiers[tl.key].minTurns }} ~ {{ activeSpeedGroup.tiers[tl.key].maxTurns }}</td>
                <td>{{ activeSpeedGroup.tiers[tl.key].avgKo }}</td>
                <td>{{ activeSpeedGroup.tiers[tl.key].expectedBattles100 ?? '-' }}</td>
                <td><strong>{{ activeSpeedGroup.tiers[tl.key].expectedTurns100?.toLocaleString() ?? '-' }}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 对策替补池 -->
      <div class="pc-panel">
        <div class="pc-section-title">
          <span>{{ t('捕获战对策替补池', 'Capture Counter Substitutes') }}</span>
          <div class="pc-seg" role="group" :aria-label="t('筛选替补池', 'Filter Substitutes')">
            <button type="button" class="pc-seg-btn" :class="{ active: counterFilter === 'all' }" @click="counterFilter = 'all'">
              {{ t('全部', 'All') }}
            </button>
            <button type="button" class="pc-seg-btn" :class="{ active: counterFilter === 'nonLegend' }" @click="counterFilter = 'nonLegend'">
              {{ t('纯非传说', '0-Legend') }}
            </button>
            <button type="button" class="pc-seg-btn" :class="{ active: counterFilter === 'sinnoh' }" @click="counterFilter = 'sinnoh'">
              {{ t('仅神奥及以前', 'Sinnoh & Earlier') }}
            </button>
          </div>
        </div>

        <div class="wb-counter-grid">
          <PokemonSlot
            v-for="c in filteredCounters"
            :key="`ctr-${c.id}`"
            :id="c.id"
            :name="pokeName(c.id, shortName(c.nameZh))"
            :sub-text="`${trFlavor(c.flavorZh)}+20%`"
            :badge-text="t(c.roleZh, c.roleEn)"
            :badge-tone="c.isLegend ? 'purple' : 'ok'"
            variant="compact"
          />
        </div>
      </div>

      <!-- 16 块石板与 17 形态速查 -->
      <details class="pc-details">
        <summary>
          {{ tf('16 块石板与阿尔宙斯 17 种形态速查（地下大洞窟挖掘）', 'All 16 Plates & 17 Arceus Forms (Underground Excavation)') }}
        </summary>
        <p class="pc-meta" style="margin: 10px 0 12px;">
          {{
            t(
              '每期世界首领仅可捕获 1 只普通形态阿尔宙斯。给予石板会消耗石板并永久改变属性形态。每种形态限持有 1 只，可通过多期重复捕获集齐全部 17 种形态。',
              'Each World Boss edition allows 1 Normal Arceus catch. Giving a Plate consumes it and permanently changes Arceus’s type; you can own 1 Arceus per form and collect all 17 across editions.'
            )
          }}
        </p>
        <div class="wb-plates-grid">
          <div v-for="pl in data.capture.plates" :key="pl.plateKey" class="wb-plate-card">
            <span
              class="wb-type-pill"
              :style="{ backgroundColor: typeColor(pl.type), color: getTypeTextColor(pl.type) }"
            >
              {{ typeName(pl.type, pl.typeZh) }}
            </span>
            <strong>{{ t(pl.plateZh, pl.plateEn) }}</strong>
            <span class="pc-meta">#{{ pl.formId }}</span>
          </div>
        </div>
      </details>
    </template>
  </div>
</template>

<style scoped>
.wb-wrap {
  min-width: 0;
  max-width: 100%;
}

.wb-rules-fold {
  margin-bottom: 14px;
}

.wb-mech-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 10px;
}

.wb-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}

@media (max-width: 900px) {
  .wb-mech-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .wb-kpi-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 480px) {
  .wb-mech-grid {
    grid-template-columns: 1fr;
  }
}

.wb-formula-note {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  line-height: 1.6;
  padding: 8px 11px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg);
  border: 1px dashed var(--pc-border);
}

.wb-formula-note strong {
  color: var(--vp-c-text-1);
}

.wb-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  max-width: 100%;
}

.wb-tier-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.wb-tier-actions,
.wb-speed-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.wb-inline-dex {
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  color: var(--vp-c-brand-1);
  cursor: pointer;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}

.wb-rounds-stack,
.wb-frontier-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.wb-round-card,
.wb-frontier-card {
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
}

.wb-round-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.wb-round-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.wb-round-dmg {
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  color: var(--pc-ok);
  font-variant-numeric: tabular-nums;
}

.wb-team-6 {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 900px) {
  .wb-team-6 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 480px) {
  .wb-team-6 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.wb-empty {
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
  padding: 14px 12px;
  border-radius: var(--pc-r-sm);
  border: 1px dashed var(--pc-border);
  background: var(--vp-c-bg);
}

.wb-empty-cell {
  text-align: center;
  color: var(--pc-muted);
  padding: 16px 8px;
}

.wb-custom-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.wb-custom-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 7px 3px 5px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  font-size: var(--pc-fs-xs);
}

.wb-custom-chip img {
  image-rendering: pixelated;
  object-fit: contain;
}

.wb-chip-name {
  font-weight: 600;
  max-width: 84px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-mini-toggle {
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--pc-muted);
  border-radius: 4px;
  padding: 1px 5px;
  font-size: 11px;
  cursor: pointer;
}

.wb-mini-toggle.active {
  background: var(--pc-warn-bg);
  border-color: var(--pc-warn);
  color: var(--pc-warn);
  font-weight: 700;
}

.wb-mini-select {
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  border-radius: 4px;
  padding: 1px 3px;
  font-size: 11px;
}

.wb-chip-pow {
  font-weight: 700;
  color: var(--vp-c-text-1);
  font-variant-numeric: tabular-nums;
}

.wb-chip-rm {
  background: none;
  border: none;
  color: var(--pc-muted);
  cursor: pointer;
  padding: 0 2px;
  font-size: 14px;
  line-height: 1;
}

.wb-chip-rm:hover {
  color: var(--pc-danger);
}

.wb-custom-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.wb-custom-teams {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 900px) {
  .wb-custom-teams {
    grid-template-columns: 1fr;
  }
}

.wb-custom-team-box {
  padding: 10px 12px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
}

.wb-ct-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 8px;
}

.wb-ct-names {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.wb-ct-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px 2px 4px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  cursor: pointer;
}

.wb-ct-pill img {
  image-rendering: pixelated;
}

.wb-ct-pill small {
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.wb-search {
  padding: 5px 10px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  min-width: 165px;
}

.wb-btn-active {
  border-color: var(--vp-c-brand-1) !important;
  background: var(--vp-c-brand-soft) !important;
  color: var(--vp-c-brand-1) !important;
}

.wb-tbl-mon {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: none;
  border: none;
  padding: 0;
  color: var(--vp-c-text-1);
  font-weight: 600;
  cursor: pointer;
}

.wb-tbl-mon img {
  image-rendering: pixelated;
  object-fit: contain;
}

.wb-tbl-mon:hover span:first-of-type {
  color: var(--vp-c-brand-1);
}

/* 捕获战首领卡 */
.wb-boss-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.wb-boss-left {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  flex: 1 1 360px;
  min-width: 0;
}

.wb-boss-spr-btn {
  position: relative;
  flex-shrink: 0;
  width: 82px;
  height: 82px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  cursor: pointer;
}

.wb-boss-spr-btn img {
  image-rendering: pixelated;
  object-fit: contain;
}

.wb-dex-dot {
  position: absolute;
  right: 4px;
  top: 4px;
  font-size: 11px;
  color: var(--pc-muted);
}

.wb-boss-meta {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.wb-boss-title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: var(--pc-fs-lg);
}

.wb-type-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: var(--pc-r-pill);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.3;
}

.wb-moves-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.wb-move-chip {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
}

.wb-move-chip.burst {
  border-color: var(--pc-danger);
  background: var(--pc-danger-bg);
  color: var(--pc-danger);
  font-weight: 700;
}

.wb-cap-kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(120px, 1fr));
  gap: 8px;
  flex: 1 1 360px;
}

@media (max-width: 640px) {
  .wb-cap-kpis {
    grid-template-columns: 1fr;
  }
}

.wb-row-active {
  background: var(--vp-c-brand-soft);
}

.wb-counter-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 960px) {
  .wb-counter-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 480px) {
  .wb-counter-grid {
    grid-template-columns: 1fr;
  }
}

.wb-plates-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 1080px) {
  .wb-plates-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.wb-plate-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  font-size: var(--pc-fs-xs);
}

.wb-plate-card .pc-meta {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
</style>
