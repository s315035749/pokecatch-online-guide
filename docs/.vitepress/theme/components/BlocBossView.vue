<script setup lang="ts">
import { computed, ref } from 'vue';
import blocData from '../../data/bloc-boss.json';
import PokemonSlot from './PokemonSlot.vue';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { pokemonSpriteUrl } from '../utils/sprite';

const { isEn, t, tf, pokeName, typeName } = useLocale();
const { trMove, trFlavor, trCat, trTerm } = useDomainI18n();

const data = blocData;
type PlanTierKey = keyof typeof data.bosses[number]['plans'];
const selectedBossId = ref<number>(data.bosses[0]?.bossId ?? 143);
const tierKey = ref<PlanTierKey>('r5');
const copiedKey = ref('');
const failedKey = ref('');

function selectBoss(id: number) {
  selectedBossId.value = id;
}

const currentBoss = computed(
  () => data.bosses.find((b) => b.bossId === selectedBossId.value) || data.bosses[0]
);

const activePlan = computed(() => currentBoss.value.plans[tierKey.value]);
const activeWeekdayStat = computed(() => activePlan.value.weekday);
const activeWeekendStat = computed(() => activePlan.value.weekend);

function shortName(name: string) {
  return name
    .replace(/^酋雷姆[（(](焰白酋雷姆|暗黑酋雷姆)[）)]$/, '$1')
    .replace(/^胡帕[（(]解放胡帕[）)]$/, '解放胡帕')
    .replace(/^美洛耶塔[（(]舞步形态[）)]$/, '舞步美洛耶塔')
    .replace(/^坚盾剑怪[（(](盾牌|刀剑)形态[）)]$/, '$1坚盾剑怪')
    .replace(/^骑拉帝纳[（(]起源形态[）)]$/, '起源骑拉帝纳')
    .replace(/^土地云[（(]灵兽形态[）)]$/, '灵兽土地云')
    .replace(/^雷电云[（(]灵兽形态[）)]$/, '灵兽雷电云')
    .replace(/^达摩狒狒[（(]达摩模式[）)]$/, '达摩模式狒狒')
    .replace(/^盖诺赛克特[（(]([^）)]+)[）)]$/, '盖诺赛克特')
    .replace(/^洛托姆[（(](加热|清洗|结冰|旋转|切割)形态[）)]$/, '$1洛托姆')
    .replace(/^(.+)[（(](?:Méga|超级)(?: ([XY]))?[）)]$/, (_, species, form) => `超级${species}${form ? ` ${form}` : ''}`)
    .replace(/^(.+)[（(]Primo[）)]$/, '原始$1');
}

function displayName(id: number, name: string) {
  return pokeName(id, isEn.value ? name : shortName(name));
}

const bossCopyKey = computed(() => currentBoss.value.bossId + '-' + tierKey.value);
const tierLabel = (key: PlanTierKey) => key === 'r0' ? t('裸 R0', 'Bare R0') : t('后期顶配', 'Endgame Max');
const tiers = data.tierLabels.map(({ key }) => key as PlanTierKey);

function monCaption(idx: number) {
  if (tierKey.value === 'r0') return tierLabel('r0');
  const profile = currentBoss.value.plans.r5.tasteProfiles[idx];
  return tf('{up}+20%（忌{down}）· R5', '{up} +20% (−{down}) · R5', {
    up: trFlavor(profile.flavorZh), down: trFlavor(profile.hateZh)
  });
}

const copyError = computed(() => t('未能复制，请手动复制队员名称。', 'Could not copy. Copy the names manually.'));

async function copyNames(key: string, label: string, ids: number[], names: string[]) {
  failedKey.value = '';
  copiedKey.value = '';
  try {
    await navigator.clipboard.writeText(`${label}: ${ids.map((id, i) => displayName(id, names[i])).join(' / ')}`);
    copiedKey.value = key;
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1500);
  } catch {
    failedKey.value = key;
  }
}

</script>

<template>
  <div class="bb-wrap">
    <section v-if="currentBoss" class="bb-current">
      <div class="bb-target">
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
        <div class="bb-identity" aria-live="polite">
          <div class="bb-title">
            <strong>{{ pokeName(currentBoss.bossId, currentBoss.nameZh) }}</strong>
            <span>{{ currentBoss.types.map((tp, i) => typeName(tp, currentBoss.typesZh[i])).join(' / ') }}</span>
            <span :class="{ spread: currentBoss.hasSpread }">{{ currentBoss.hasSpread ? t('含全队攻击', 'Party-wide attacks') : t('仅单体攻击', 'Single target only') }}</span>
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
      <details open class="bb-picker">
        <summary>{{ tf('切换首领（{n} 只轮换）', 'Change boss ({n} in rotation)', { n: data.bosses.length }) }}</summary>
        <div class="bb-boss-grid">
          <button
            v-for="b in data.bosses"
            :key="b.bossId"
            type="button"
            class="bb-boss-btn"
            :class="{ active: selectedBossId === b.bossId }"
            :aria-pressed="selectedBossId === b.bossId"
            @click="selectBoss(b.bossId)"
          >
            <img :src="pokemonSpriteUrl(b.bossId)" alt="" width="38" height="38" class="bb-boss-spr" loading="lazy" />
            <div class="bb-boss-info">
              <strong class="bb-boss-name">{{ pokeName(b.bossId, b.nameZh) }}</strong>
              <span class="pc-meta">
              {{ b.types.map((tp, i) => typeName(tp, b.typesZh[i])).join('/') }}
                <template v-if="b.hasSpread"> · {{ t('含全队攻击', 'Party-wide attacks') }}</template>
              </span>
            </div>
          </button>
        </div>
      </details>

      <div class="bb-team-bar">
        <div class="pc-seg" role="group" :aria-label="t('切换参考练度', 'Build Tier')">
          <button
            v-for="key in tiers"
            :key="key"
            type="button"
            class="pc-seg-btn"
            :class="{ active: tierKey === key }"
            :aria-pressed="tierKey === key"
            @click="tierKey = key"
          >
            {{ tierLabel(key) }}
          </button>
        </div>
        <button
          type="button"
          class="pc-btn" aria-live="polite"
          @click="copyNames(bossCopyKey, `${pokeName(currentBoss.bossId, currentBoss.nameZh)} (${tierLabel(tierKey)})`, activePlan.ids, activePlan.namesZh)"
        >
          {{ copiedKey === bossCopyKey ? t('已复制 10 人队', 'Copied') : t('复制 10 人队', 'Copy 10-Mon Team') }}
        </button>
      </div>
      <p v-if="failedKey === bossCopyKey" role="alert">{{ copyError }}</p>
      <div class="bb-estimates" aria-live="polite">
        <div v-for="(stat, i) in [activeWeekdayStat, activeWeekendStat]" :key="i">
          <strong>{{ i ? t('周末全色', 'Weekend') : t('平日单色', 'Weekday') }}</strong>
          <b>{{ tf('平均 {n} 阶', 'Avg. stage {n}', { n: stat.step }) }}</b>
          <span>{{ tf('{g} 方块 / {r} 彩虹', '{g} blocks / {r} Rainbow', { g: stat.got, r: stat.rb }) }}</span>
        </div>
      </div>
      <p class="bb-order">{{ tf('按编号排好 {n} 只。全程存活时，前 3 只各多放 1 次大招。', 'Keep all {n} in order. The first three get one extra special each if they survive the full fight.', { n: activePlan.ids.length }) }}</p>
      <div class="bb-team-10">
        <PokemonSlot
          v-for="(id, idx) in activePlan.ids"
          :key="`bb-${bossCopyKey}-${id}`"
          :id="id"
          :name="displayName(id, activePlan.namesZh[idx])"
          :caption="monCaption(idx)"
          :shiny="tierKey === 'r5'"
          :slot-no="idx + 1"
          :highlight="tierKey === 'r5'"
          variant="avatar"
          size="md"
        />
      </div>
      <details class="pc-details">
        <summary>{{ tf('{name}的招式与模拟伤害', '{name}: moves and simulated damage', { name: pokeName(currentBoss.bossId, currentBoss.nameZh) }) }}</summary>
        <div class="bb-moves">
          <span v-for="m in currentBoss.moves" :key="m.key" class="bb-move-chip" :class="{ spread: m.isSpread }">
          {{ trMove(m.nameZh) }} ({{ typeName(m.type, m.typeZh) }} · {{ trCat(m.cat) }}{{ m.isSpread ? ' · AOE' : '' }})
          </span>
        </div>
        <p>{{ tf('{n} 秒总伤害：平日 {a}，周末 {b}。平日平均存活 {s} 秒。', 'Damage over {n}s: {a} on weekdays, {b} on weekends. Average weekday survival: {s}s.', { n: data.mechanics.durationSec, a: activeWeekdayStat.dmg.toLocaleString(), b: activeWeekendStat.dmg.toLocaleString(), s: activeWeekdayStat.durSec }) }}</p>
      </details>
    </section>

    <details class="pc-details bb-rules-fold">
      <summary>{{ t('出战规则与奖励上限', 'Team rules and reward caps') }}</summary>
      <p>{{ t('两档都从核心池的地下通道收益队和方块首领队中选人。裸 R0 为普通色、无口味；后期顶配为异色 R5，异色图鉴和单项口味各加 20%。与地下通道共用的宝可梦沿用原口味。', 'Both teams draw from the core Underground and Pokéblock Boss rosters. Bare R0 uses non-Shiny Pokémon with no taste bonuses. Endgame Max uses Shiny R5 Pokémon with a 20% Shiny Dex bonus and a 20% bonus to one stat from taste. Shared Pokémon keep their Underground tastes.') }}</p>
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
        <strong>{{ t('出手顺序', 'Attack order') }}</strong>{{ t('：', ': ') }}{{
          t(
            data.mechanics.speedNote,
            'Speed does not change attack intervals. Over 150 seconds, surviving Pokémon in slots 1–3 can use 13 specials each. The rest can use 12 each. Results average 50 weekday and 20 weekend simulations per team.'
          )
        }}
      </div>
    </details>
  </div>
</template>

<style scoped>
.bb-wrap {
  container: boss / inline-size;
  min-width: 0;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.bb-wrap .pc-meta, .bb-estimates span { font-size: 13px; color: var(--vp-c-text-2); }
.bb-wrap p { margin: 8px 0; font-size: 14px; line-height: 1.6; }
.bb-target, .bb-team-bar, .bb-title, .bb-moves, .bb-estimates > div {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
}
.bb-target, .bb-picker { background: var(--tint); padding: 8px 12px; }
.bb-target { border-left: 4px solid var(--accent); }
.bb-picker { border-top: 1px dashed var(--keyline); margin-bottom: 12px; }
.bb-picker summary { scroll-margin-top: 160px; color: var(--accent); cursor: pointer; font-weight: 700; line-height: 1.75; }
.bb-identity { flex: 1; min-width: 0; }
.bb-title strong, .bb-estimates b { font-size: 17px; color: var(--accent); }
.bb-wrap .spread { color: var(--pc-warn); font-weight: 650; }
.bb-hero-spr-link { position: relative; flex-shrink: 0; }
.bb-dex-dot { position: absolute; right: 0; bottom: 0; background: var(--pc-surface); color: var(--accent); padding: 0 3px; }
.bb-hero-spr, .bb-boss-spr { image-rendering: pixelated; object-fit: contain; flex: none; }
.bb-boss-grid, .bb-mech-grid {
  display: grid;
  gap: 6px;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 12px 0 6px;
}
.bb-boss-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  border: 1px solid transparent;
  border-radius: 5px;
  text-align: left;
  background: var(--pc-surface);
}
.bb-boss-btn.active, .bb-boss-btn:hover { color: var(--accent); border-color: var(--accent); }
.bb-boss-btn.active { box-shadow: inset 3px 0 var(--accent); }
.bb-boss-info { display: grid; line-height: 1.35; min-width: 0; }
.bb-team-bar { justify-content: space-between; margin: 8px 0 12px; }
.bb-wrap .pc-seg-btn, .bb-wrap .pc-btn { white-space: normal; height: auto; padding: 6px 10px; }
.bb-wrap .pc-btn { color: var(--accent); border-color: var(--keyline); min-height: 38px; }
.bb-estimates {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-block: 1px solid var(--keyline);
  margin-bottom: 10px;
}
.bb-estimates > div { padding: 9px 12px; gap: 2px 10px; }
.bb-estimates > div + div { border-left: 1px dashed var(--keyline); }
.bb-team-10 { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.bb-team-10 :deep(.ps-avatar-chip) {
  width: 100%;
  min-width: 0;
  padding: 16px 4px 8px;
  border: 0;
  border-bottom: 3px solid var(--keyline);
  border-radius: 5px;
  box-shadow: none;
  background: var(--vp-c-bg-soft);
}
.bb-team-10 :deep(.ps-avatar-chip:nth-child(-n+3)) { border-color: var(--accent); background: var(--tint); }
.bb-team-10 :deep(.ps-avatar-idx) {
  left: 4px;
  top: 4px;
  min-width: 18px;
  font-size: 13px;
  color: white;
  background: var(--ink);
  opacity: 1;
  border-radius: 3px;
}
.bb-team-10 :deep(.ps-avatar-name), .bb-team-10 :deep(.ps-avatar-cap) {
  color: var(--vp-c-text-1);
  font-size: 13px;
  line-height: 1.45;
  white-space: normal;
  overflow-wrap: anywhere;
}
.bb-moves { gap: 6px 18px; }
.bb-wrap .pc-kpi-val { font-size: 17px; white-space: normal; }
@container boss (max-width: 680px) {
  .bb-boss-grid, .bb-mech-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .bb-estimates > div { flex-direction: column; align-items: flex-start; padding-inline: 6px; }
  .bb-team-bar .pc-seg { width: 100%; }
  .bb-wrap .pc-seg-btn { flex: 1 1 0; padding-inline: 4px; }
}
@container boss (max-width: 520px) {
  .bb-team-10 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .bb-wrap .pc-btn { width: 100%; }
  .bb-boss-spr { width: 30px; height: 30px; }
  .bb-boss-btn { gap: 4px; padding-inline: 4px; }
  .bb-mech-grid { grid-template-columns: 1fr; }
}
</style>
