<script setup lang="ts">
import { computed, ref } from 'vue';
import blocData from '../../data/bloc-boss.json';
import PokemonSlot from './PokemonSlot.vue';
import BoxTeamPanel from './BoxTeamPanel.vue';
import BlocBoxTarget from './BlocBoxTarget.vue';
import BlocBoxResult from './BlocBoxResult.vue';
import BlocBossPicker from './BlocBossPicker.vue';
import { rememberFields } from '../utils/boxTeam/session';
import { openQuickDex } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import BlocBossPayout from './BlocBossPayout.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { blocPublicRequest, singleFlavors } from '../utils/blocPublicSimulation.mjs';

const { isEn, t, tf, pokeName, typeName } = useLocale();
const { trMove, trFlavor, trCat, trTerm } = useDomainI18n();

const data = blocData;
type PlanTierKey = keyof typeof data.bosses[number]['plans'];
const selectedBossId = ref<number>();
const flavor = ref('');
const publicFlavor = ref('');
const tierKey = ref<PlanTierKey>('r5');
rememberFields('bloc', { selectedBossId, flavor, tierKey, publicFlavor });
const copiedKey = ref('');
const failedKey = ref('');
const source = ref<'public' | 'box'>('public');
const preview = computed(() => selectedBossId.value ? { id: selectedBossId.value } : null);
const target = computed(() => preview.value && flavor.value ? { ...preview.value, flavor: flavor.value } : null);
const context = { simulation: true };

const currentBoss = computed(
  () => data.bosses.find((b) => b.bossId === selectedBossId.value) || data.bosses[0]
);

const activePlan = computed(() => currentBoss.value.plans[tierKey.value]);
// All six encounters use the same members. Only enable transfer after a flavor is selected.
const lineupRequest = computed(() => blocPublicRequest(currentBoss.value, tierKey.value, publicFlavor.value || 'all'));
const simulationRequest = computed(() => publicFlavor.value ? lineupRequest.value : null);
const activeWeekdayStat = computed(() => activePlan.value.weekday);
const activeWeekendStat = computed(() => activePlan.value.weekend);
// solve-bloc-boss evaluates ten seeds per flavor and per weekend day.
const payouts = computed(() => [
  { label: t('平日单色 · 五味均值', 'Weekday · 5-flavor average'), runs: 50, stat: activeWeekdayStat.value },
  { label: t('周末全色', 'Weekend mix'), runs: 20, stat: activeWeekendStat.value }
]);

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
const tierLabel = (key: PlanTierKey) => key === 'r0' ? t('普通色 R0', 'Regular R0') : t('异色 R5', 'Shiny R5');
const tiers = data.tierLabels.map(({ key }) => key as PlanTierKey);

function monCaption(idx: number) {
  const member = lineupRequest.value?.team[idx];
  if (!member?.shiny) return '';
  const profile = currentBoss.value.plans.r5.tasteProfiles[idx];
  return tf('异色图鉴 +{dex}%\n{up} +{boost}% · 忌{down}', 'Shiny Dex +{dex}%\n{up} +{boost}% · Dislikes {down}', {
    dex: member.shinyBonus, boost: member.tastePct,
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
    <BoxTeamPanel v-model:source="source" mode="bloc" :target="target" :preview-target="preview" :context="context" :night="false">
      <template #settings>
        <BlocBoxTarget v-model:boss="selectedBossId" v-model:flavor="flavor" />
      </template>
      <template #result="{ report }">
        <BlocBoxResult :report="report" />
      </template>
    </BoxTeamPanel>
    <section v-if="currentBoss" v-show="source === 'public'" class="bb-current">
      <BlocBossPicker v-if="source === 'public'" :selected-boss-id="currentBoss.bossId" @select="selectedBossId = $event" />
      <div class="bb-target" aria-live="polite">
        <button type="button" class="bb-dex" @click="openQuickDex(currentBoss.bossId)">
          {{ tf('{name}图鉴', '{name} Pokédex', { name: pokeName(currentBoss.bossId, currentBoss.nameZh) }) }}
        </button>
        <span v-if="currentBoss.weak4x.length">
          <strong>{{ t('4× 弱点', '4× weak to') }}</strong> {{ currentBoss.weak4x.map(w => trTerm(w)).join(isEn ? ', ' : '、') }}
        </span>
        <span v-if="currentBoss.weak2x.length">
          <strong>{{ t('2× 弱点', '2× weak to') }}</strong> {{ currentBoss.weak2x.map(w => trTerm(w)).join(isEn ? ', ' : '、') }}
        </span>
      </div>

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
          {{ copiedKey === bossCopyKey ? t('已复制', 'Copied') : t('复制队序', 'Copy lineup') }}
        </button>
      </div>
      <p v-if="failedKey === bossCopyKey" role="alert">{{ copyError }}</p>
      <p class="bb-build">
        {{ tierKey === 'r5'
          ? t('全员 Lv.100，口味按下方成员设置。', 'All Lv.100. Match the flavors below.')
          : t('全员 Lv.100，未开启口味。', 'All Lv.100 with no flavors unlocked.') }}
      </p>
      <div class="bb-estimates" aria-live="polite">
        <BlocBossPayout v-for="{ label, runs, stat } in payouts" :key="label"
          :label="label" :runs="runs" :regular="stat.got" :rainbow="stat.rb">
          <p v-if="stat.allKoRate" class="bb-risk">
            {{ tf('{n}% 的场次全队倒下，已计入均值。', 'The whole team fainted in {n}% of runs, included in the average.', { n: stat.allKoRate }) }}
          </p>
        </BlocBossPayout>
      </div>
      <div v-if="source === 'public'" class="bb-sim">
        <label>
          {{ t('模拟口味', 'Simulation flavor') }}
          <select v-model="publicFlavor" class="pc-select">
            <option disabled value="">{{ t('请选择', 'Select flavor') }}</option>
            <option v-for="(name, key) in singleFlavors" :key="key" :value="key">{{ trFlavor(name) }}</option>
            <option value="all">{{ t('周末全色', 'Weekend mix') }}</option>
          </select>
        </label>
        <TeamSimulationLink v-if="simulationRequest" :request="simulationRequest" />
        <span v-else-if="!publicFlavor">{{ t('选择口味后，可带这支队伍去胜率模拟。', 'Choose a flavor to try this lineup in the simulator.') }}</span>
        <span v-else role="alert">{{ t('无法完整还原这支队伍的口味设置，暂不能带队模拟。', 'This team’s flavor settings cannot be reproduced for simulation.') }}</span>
      </div>
      <p class="bb-order"><strong>{{ t('出战顺序', 'Party order') }}</strong> · {{ t('按编号组队，换位可能影响收益。', 'Follow the numbers. Changing positions can affect rewards.') }}</p>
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
        <summary>{{ tf('{name}的招式与模拟伤害', '{name} moves and simulated damage', { name: pokeName(currentBoss.bossId, currentBoss.nameZh) }) }}</summary>
        <div class="bb-moves">
          <span v-for="m in currentBoss.moves" :key="m.key" class="bb-move-chip" :class="{ spread: m.isSpread }">
            {{ trMove(m.nameZh) }} ({{ typeName(m.type, m.typeZh) }} · {{ trCat(m.cat) }}{{ m.isSpread ? ' · AOE' : '' }})
          </span>
        </div>
        <p v-for="{ label, stat } in payouts" :key="label">
          <strong>{{ label }}</strong> · {{ tf('平均 {s} 阶 · 伤害 {d} · 存活 {n} 秒', 'Avg. stage {s} · {d} damage · {n}s survived',
            { s: stat.step, d: stat.dmg.toLocaleString(), n: stat.durSec }) }}
        </p>
      </details>
    </section>

    <details class="pc-details bb-rules-fold">
      <summary>{{ t('出战与奖励规则', 'Party and reward rules') }}</summary>
      <p>{{ t('通关合众联盟后解锁。每趟最多 150 秒，1–10 只同时攻击。同种同形态的同色成员不可重复，部分形态互斥。超级进化和原始回归合计最多 1 只。', 'Clear the Unova League to unlock this fight. Bring 1–10 Pokémon to attack together for up to 150 seconds. Avoid duplicates of the same form and color. Some forms cannot team up. Only one Mega or Primal form may join.') }}</p>
      <p>{{ t('速度不改变我方攻击间隔。满编且全程存活时，第 1–3 位各放 13 次大招，其他位置各放 12 次。', 'Speed does not affect your attack interval. In a full team that survives the whole fight, slots 1–3 use 13 specials each and the others use 12 each.') }}</p>
      <p>{{ t('奖励按达成的档位累加。平日普通方块只有所选口味，周末分给五种口味。每趟合计包含普通和虹色方块。', 'Rewards add up as you clear stages. Regular blocks match one flavor on weekdays and are split across five on weekends. Totals include both regular and rainbow blocks.') }}</p>
      <p v-if="source === 'box'">{{ t('配队优先比较虹色，再看普通方块和达档概率。请按游戏内实际首领和口味选择，库存或招式变动后请重新导入。', 'Teams are ranked by rainbow blocks, then regular blocks and stage chances. Match the boss and flavor in game. Import again after changing your roster or moves.') }}</p>
      <p v-else>{{ t('大众队从地下通道和方块首领的核心池中选人。平日取五种口味的平均值，单一口味的实收可能不同。', 'Public teams use the Underground and Pokéblock Boss core pool. Weekday averages cover all five flavors. Your result for a single flavor may differ.') }}</p>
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
.bb-wrap p { margin: 8px 0; font-size: 14px; line-height: 1.6; }
.bb-target, .bb-team-bar, .bb-moves, .bb-sim {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px;
}
.bb-target { font-size: 13px; color: var(--vp-c-text-2); }
.bb-dex { font-size: 15px; font-weight: 700; color: var(--accent); text-decoration: underline; text-underline-offset: 3px; min-height: 32px; }
.bb-wrap :deep(.ps-avatar-dex-badge) { display: none; }
.bb-wrap :deep(.ps-avatar-sprite-link:focus-visible),
.bb-current :is(button, summary):focus-visible, .bb-rules-fold summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.bb-wrap .spread, .bb-wrap .bb-risk { color: var(--pc-warn); font-weight: 650; }
.bb-wrap .bb-risk { margin: 0 8px 8px; font-size: 13px; }
.bb-team-bar { justify-content: space-between; margin-top: 8px; }
.bb-wrap .pc-seg-btn, .bb-wrap .pc-btn { white-space: normal; height: auto; padding: 6px 10px; min-height: 38px; }
.bb-wrap .pc-btn { color: var(--accent); border-color: var(--keyline); }
.bb-wrap .bb-build { font-size: 13px; color: var(--vp-c-text-2); }
.bb-estimates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 14px; }
.bb-sim { padding: 10px 12px; border-radius: 8px; background: var(--tint); }
.bb-sim label { display: flex; align-items: center; gap: 8px; font-weight: 650; }
.bb-sim select { min-height: 40px; font-weight: 400; }
.bb-sim span { font-size: 13px; color: var(--vp-c-text-2); }
.bb-sim [role="alert"] { color: var(--pc-warn); }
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
.bb-team-10 :deep(.ps-avatar-chip .ps-avatar-cap) { white-space: pre-line; }
.bb-moves { gap: 6px 18px; }
@container boss (max-width: 680px) {
  .bb-estimates { grid-template-columns: 1fr; }
  .bb-team-10 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container boss (max-width: 480px) {
  .bb-sim label { width: 100%; justify-content: space-between; }
  .bb-team-10 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .bb-team-bar .pc-seg { flex: 1; }
  .bb-wrap .pc-seg-btn { flex: 1 1 0; padding-inline: 4px; }
}
@container boss (max-width: 350px) {
  .bb-team-bar .pc-seg { flex-basis: 100%; }
  .bb-team-bar .pc-btn { width: 100%; }
}
</style>
