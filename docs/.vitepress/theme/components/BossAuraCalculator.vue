<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue';
import { evaluate, fixed, modes, presets, rules, type Member, type Mode } from '../utils/bossAura';
import { modeCopy, presetName } from '../utils/bossAuraText';

const props = defineProps<{ en: boolean }>();
const t = (zh: string, en: string) => props.en ? en : zh;
const uid = useId();
const mode = ref<Mode>('legend');
const tier = ref(1);
const tierNames = ['I', 'II', 'III', 'IV', 'V'];
const chooseTier = computed(() => mode.value === 'elite' || mode.value === 'megaElite' || mode.value === 'leagueElite');
const showStats = computed(() => chooseTier.value || mode.value === 'catch' || mode.value === 'shinyChallenge');
const battle = computed(() => modeCopy(mode.value, props.en));
const ranks = Array.from({ length: rules.maxRank + 1 }, (_, rank) => rank);
const colors = computed(() => [t('普通', 'Regular'), t('异色', 'Shiny')]);

// Keep the editable field separate from the numeric input to evaluate().
// A blank field is possible while replacing a number with the keyboard.
type Field = number | '';
type Slot = Omit<Member, 'level'> & { id: number; level: Field };
let serial = 0;
const makeSlot = (member: Member): Slot => ({ ...member, id: ++serial });
const team = ref(presets[3].map(makeSlot));
const currentPreset = computed(() => presets.findIndex(preset => preset.length === team.value.length &&
  preset.every(({ level, rank, shiny, enabled }, i) => {
    const row = team.value[i];
    return row.level === level && row.rank === rank && row.shiny === shiny && row.enabled === enabled;
  })
));
const bulkLevel = ref<Field>(rules.levelCap);
const bulkRank = ref(0);
const bulkShiny = ref(false);
const levelHint = computed(() => t(`请输入 1 至 ${rules.levelCap} 的整数。`, `Enter a whole number from 1 to ${rules.levelCap}.`));

function levelFor(value: Field) {
  return value === '' || !Number.isFinite(value) ? rules.levelCap : Math.max(1, Math.min(rules.levelCap, Math.trunc(value)));
}

function loadPreset(index: number) {
  team.value = presets[index].map(makeSlot);
}

function resetTeam() {
  loadPreset(0);
  bulkLevel.value = rules.levelCap;
  bulkRank.value = 0;
  bulkShiny.value = false;
}

function applyToAll(change: Partial<Pick<Member, 'level' | 'rank' | 'shiny'>>) {
  for (const row of team.value) Object.assign(row, change);
}

async function resizeTeam(removeIndex?: number) {
  const rows = team.value;
  if (removeIndex === undefined) {
    if (rows.length >= 6) return;
    rows.push(makeSlot(presets[0][0]));
  } else {
    if (rows.length <= 1) return;
    rows.splice(removeIndex, 1);
  }
  const target = rows[Math.min(removeIndex ?? rows.length, rows.length - 1)];
  await nextTick();
  document.getElementById(`${uid}-member-${target.id}`)?.focus();
}

const result = computed(() => evaluate(
  team.value.map(({ level, rank, shiny, enabled }) => ({ level: levelFor(level), rank, shiny, enabled })),
  mode.value, chooseTier.value ? tier.value : 1
));
// Disabled slots have no entry in the engine's result. Keep the original row numbers.
const members = computed(() => team.value.map((_, i) => result.value.members.find(m => m.index === i)));
const leaders = computed(() => result.value.top.map(i => `#${i + 1}`).join(t('、', ', ')));
const metrics = computed(() => [
  { key: 'hp', name: t('首领血量', 'Boss HP'), value: result.value.hp },
  { key: 'damage', name: t('伤害系数', 'Damage coefficient'), value: result.value.damage },
]);
// Both tracks start at zero and use the same full-R5 ceiling across all battles.
const scale = evaluate(presets[4], 'legend').damage;
const base = ref<Record<string, Field>>({ hp: '', damage: '' });
const baseLimit = 1e12;
function validBase(value: Field): value is number {
  return typeof value === 'number' && value >= 0 && value <= baseLimit;
}
function estimate(value: Field, multiplier: number) {
  return validBase(value) ? fixed(value * multiplier, 2) : '—';
}
</script>

<template>
  <div class="aura-calc">
    <div class="battle">
      <label class="field">
        {{ t('战斗类型', 'Battle type') }}
        <select v-model="mode" class="pc-select">
          <option v-for="key in modes" :key="key" :value="key">{{ modeCopy(key, en).name }}</option>
        </select>
      </label>
      <label v-if="chooseTier" class="field">
        {{ t('精英阶段', 'Elite tier') }}
        <select v-model="tier" class="pc-select">
          <option v-for="(name, i) in tierNames" :key="name" :value="i + 1">{{ t(`精英 ${name}`, `Elite ${name}`) }}</option>
        </select>
      </label>
      <strong v-else-if="mode === 'catch'">{{ t('固定按精英Ⅰ计算', 'Fixed at Elite I') }}</strong>
    </div>

    <div class="readout" aria-live="polite" aria-atomic="true">
      <div class="rule">
        <strong :class="{ active: result.active }">
          {{ result.active ? t('已启用首领光环', 'Boss Aura is active') : t('本场战斗不启用首领光环', 'Boss Aura is off for this battle') }}
        </strong>
        <span>{{ battle.rule }}</span>
      </div>
      <div class="team-source">
        <strong>{{ currentPreset < 0 ? t('自定义队伍', 'Custom team') : t('预设队伍', 'Preset team') }}</strong>
        <span v-if="currentPreset >= 0">Lv.{{ rules.levelCap }} · {{ presetName(currentPreset, en) }}</span>
        <span v-else>{{ t('按下方勾选的队员计算', 'Uses the members checked below') }}</span>
      </div>
      <div class="comparison">
        <div class="total">
          <span>{{ t('队伍光环倍率', 'Team aura') }}</span>
          <strong>×{{ fixed(result.aura) }}</strong>
        </div>
        <div class="bars">
          <div v-for="metric in metrics" :key="metric.key" :class="metric.key">
            <div class="metric">
              <span>{{ metric.name }}</span>
              <strong>×{{ fixed(metric.value) }}</strong>
              <span>+{{ fixed((metric.value - 1) * 100, 2) }}%</span>
            </div>
            <div class="track" aria-hidden="true">
              <div class="fill" :style="{ transform: `scaleX(${metric.value / scale})` }" />
              <div class="baseline" :style="{ width: `${100 / scale}%` }" />
            </div>
          </div>
        </div>
      </div>
      <div v-if="!result.members.length" class="empty">
        {{ t('没有队员参战。启用至少 1 名队员即可查看光环贡献值。', 'No Pokémon are in battle. Enable a team member to see its aura contribution.') }}
      </div>
      <div v-else class="impact">
        <span>{{ t(`参战队员：${result.members.length} / ${team.length}`, `In battle: ${result.members.length} / ${team.length}`) }}</span>
        <span v-if="leaders">
          {{ result.top.length > 1 ? t('光环贡献值并列最高：', 'Tied for highest contribution: ') : t('光环贡献值最高：', 'Highest contribution: ') }}
          <strong>{{ leaders }}</strong>
        </span>
        <span v-else>{{ t('没有队员提高光环倍率。', 'No team member increases the aura.') }}</span>
      </div>
    </div>

    <details class="example">
      <summary>{{ t('代入基础血量和伤害参考值（选填）', 'Try base HP and damage values (optional)') }}</summary>
      <div class="examples">
        <div v-for="metric in metrics" :key="metric.key">
          <label class="field">
            {{ metric.key === 'hp' ? t('基础血量', 'Base HP') : t('基础伤害参考值', 'Base damage reference') }}
            <input v-model.number="base[metric.key]" class="pc-input" type="number" inputmode="decimal" min="0"
              :max="baseLimit" step="any" :placeholder="metric.key === 'hp' ? '100000' : '1000'"
              :aria-invalid="base[metric.key] !== '' && !validBase(base[metric.key])" />
          </label>
          <span v-if="base[metric.key] !== '' && !validBase(base[metric.key])" class="error" role="alert">
            {{ t('请输入 0 至 1 万亿之间的数值。', 'Enter a value from 0 to 1 trillion.') }}
          </span>
          <output v-else>{{ t('计算结果：', 'Result: ') }}{{ estimate(base[metric.key], metric.value) }}</output>
        </div>
      </div>
      <div>{{ t('仅演示首领光环的影响。伤害参考值不代表最终受到的伤害。', 'This example isolates the aura’s effect. The damage reference is not the final damage taken.') }}</div>
    </details>

    <div class="heading">
      <strong>{{ t('载入队伍预设', 'Load a team preset') }}</strong>
      <span>{{ t(`全员 ${rules.levelCap} 级`, `All at Lv. ${rules.levelCap}`) }}</span>
    </div>
    <div class="presets" role="radiogroup" :aria-label="t('队伍预设', 'Team presets')">
      <label v-for="(_, i) in presets" :key="i" :class="{ selected: currentPreset === i }">
        <input type="radio" :name="`${uid}-preset`" :value="i" :checked="currentPreset === i" @change="loadPreset(i)" />
        {{ presetName(i, en) }}
      </label>
    </div>

    <div class="heading">
      <strong>{{ t('全队设置', 'Whole team') }}</strong>
      <button type="button" class="pc-btn" @click="resetTeam">{{ t('重置全队', 'Reset team') }}</button>
    </div>
    <div class="bulk">
      <div>
        <label class="field">
          {{ t('全队等级', 'Team level') }}
          <input v-model.number="bulkLevel" type="number" inputmode="numeric" min="1" :max="rules.levelCap" step="1" required
            class="pc-input" :aria-invalid="bulkLevel !== levelFor(bulkLevel)" :aria-describedby="`${uid}-bulk-error`"
            @keydown.enter.prevent="bulkLevel === levelFor(bulkLevel) && applyToAll({ level: levelFor(bulkLevel) })" />
        </label>
        <button type="button" class="pc-btn" :disabled="bulkLevel !== levelFor(bulkLevel)" :aria-label="t('应用全队等级', 'Apply team level')"
          @click="applyToAll({ level: levelFor(bulkLevel) })">{{ t('应用', 'Apply') }}</button>
      </div>
      <div>
        <label class="field">
          {{ t('全队阶级', 'Team rank') }}
          <select v-model="bulkRank" class="pc-select">
            <option v-for="rank in ranks" :key="rank" :value="rank">R{{ rank }}</option>
          </select>
        </label>
        <button type="button" class="pc-btn" :aria-label="t('应用全队阶级', 'Apply team rank')"
          @click="applyToAll({ rank: bulkRank })">{{ t('应用', 'Apply') }}</button>
      </div>
      <div>
        <label class="field">
          {{ t('全队颜色', 'Team color') }}
          <select v-model="bulkShiny" class="pc-select">
            <option v-for="(color, i) in colors" :key="i" :value="i === 1">{{ color }}</option>
          </select>
        </label>
        <button type="button" class="pc-btn" :aria-label="t('应用全队颜色', 'Apply team color')"
          @click="applyToAll({ shiny: bulkShiny })">{{ t('应用', 'Apply') }}</button>
      </div>
    </div>
    <div v-show="bulkLevel !== levelFor(bulkLevel)" :id="`${uid}-bulk-error`" class="error" role="alert">{{ levelHint }}</div>

    <div class="heading">
      <strong>{{ t(`队员 ${team.length} / 6`, `Team members ${team.length} / 6`) }}</strong>
      <button type="button" class="pc-btn" :disabled="team.length >= 6" @click="resizeTeam()">{{ t('添加队员', 'Add member') }}</button>
    </div>
    <div v-for="(row, i) in team" :key="row.id" class="member" role="group"
      :aria-label="t(`队员 ${i + 1}`, `Member ${i + 1}`)" :class="{ top: result.top.includes(i), inactive: !row.enabled }">
      <label class="enabled">
        <input :id="`${uid}-member-${row.id}`" v-model="row.enabled" type="checkbox"
          :aria-label="t(`队员 ${i + 1} 参战`, `Member ${i + 1} in battle`)" />
        <strong>#{{ i + 1 }}</strong>
        <span>{{ row.enabled ? t('参战', 'In') : t('停用', 'Out') }}</span>
      </label>
      <div class="controls">
        <label class="field">
          <span>{{ t('等级', 'Level') }}</span>
          <input v-model.number="row.level" type="number" inputmode="numeric" min="1" :max="rules.levelCap" step="1" required
            :disabled="!row.enabled" class="pc-input" :aria-label="t(`队员 ${i + 1} 等级`, `Member ${i + 1} level`)"
            :aria-invalid="row.level !== levelFor(row.level)" :aria-describedby="row.level !== levelFor(row.level) ? `${uid}-error-${row.id}` : undefined"
            @change="row.level = levelFor(row.level)" />
        </label>
        <label class="field">
          <span>{{ t('阶级', 'Rank') }}</span>
          <select v-model="row.rank" :disabled="!row.enabled" class="pc-select" :aria-label="t(`队员 ${i + 1} 阶级`, `Member ${i + 1} rank`)">
            <option v-for="rank in ranks" :key="rank" :value="rank">R{{ rank }}</option>
          </select>
        </label>
        <label class="field">
          <span>{{ t('颜色', 'Color') }}</span>
          <select v-model="row.shiny" :disabled="!row.enabled" class="pc-select" :aria-label="t(`队员 ${i + 1} 颜色`, `Member ${i + 1} color`)">
            <option v-for="(color, j) in colors" :key="j" :value="j === 1">{{ color }}</option>
          </select>
        </label>
      </div>
      <div class="contribution">
        <span>{{ t('光环贡献值', 'Contribution') }}</span>
        <strong>{{ members[i] ? fixed(members[i].contribution) : '—' }}</strong>
      </div>
      <div class="actions">
        <button type="button" :aria-label="t(`重置队员 ${i + 1}`, `Reset member ${i + 1}`)"
          @click="Object.assign(row, presets[0][0])">{{ t('重置', 'Reset') }}</button>
        <button type="button" :disabled="team.length <= 1" :aria-label="t(`移除队员 ${i + 1}`, `Remove member ${i + 1}`)"
          @click="resizeTeam(i)">{{ t('移除', 'Remove') }}</button>
      </div>
      <div v-if="row.level !== levelFor(row.level)" :id="`${uid}-error-${row.id}`" class="error" role="alert">
        {{ levelHint }} {{ t(`当前按 ${levelFor(row.level)} 级计算。`, `Using Lv. ${levelFor(row.level)} for now.`) }}
      </div>
      <div v-if="showStats && members[i]" class="stats">
        <span>{{ t('实际生效阶级', 'Effective rank') }} <strong>R{{ fixed(members[i].effectiveRank, 1) }}</strong></span>
        <span>{{ t('自身阶级属性倍率', 'Rank stat multiplier') }} <strong>×{{ fixed(members[i].stat) }}</strong></span>
      </div>
    </div>
    <div v-if="!showStats && !result.active" class="scope-note">
      {{ t('这里只计算首领光环，不推算该玩法另设的等级或阶级限制。', 'These results cover Boss Aura only. Separate level or rank limits are not included.') }}
    </div>
  </div>
</template>

<style scoped>
.aura-calc {
  container: aura / inline-size;
  --line: var(--keyline, var(--pc-border));
  --ink: var(--accent, var(--vp-c-brand-1));
  --wash: var(--tint, var(--vp-c-brand-soft));
  min-width: 0;
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-md);
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.aura-calc :is(.pc-input, .pc-select) {
  min-width: 0;
  width: 100%;
  max-width: none;
  padding-left: 8px;
  border-radius: var(--pc-r-sm);
}
.aura-calc .pc-input { padding-right: 4px; }
.aura-calc .pc-select { padding-right: 24px; background-position: right 5px center; text-overflow: ellipsis; }
.aura-calc :is(input, select, button, summary):focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.aura-calc :is([type="radio"], [type="checkbox"]) {
  appearance: auto;
  flex: none;
  width: 16px;
  height: 16px;
  margin: 0;
  cursor: pointer;
  accent-color: var(--ink);
}
.aura-calc :disabled { cursor: not-allowed; }
.field, .contribution, .total { display: grid; min-width: 0; gap: 4px; }
.field, .contribution, .rule, .impact, .stats, .heading, .scope-note, .example, .error {
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-2);
}
.battle, .impact, .stats, .heading, .actions, .enabled, .rule, .metric {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
}
.battle { align-items: flex-end; gap: 8px 12px; }
.battle > :first-child { flex: 1 1 22rem; }
.battle > :nth-child(2) { flex: 0 1 auto; min-width: min(100%, 9rem); }
.battle > strong { line-height: 36px; }
.readout { margin-top: 12px; padding: 14px 16px; background: var(--wash); border-inline-start: 3px solid var(--ink); }
.rule strong, .heading strong { color: var(--vp-c-text-1); font-size: var(--pc-fs-md); }
.rule .active { color: var(--pc-ok); }
.comparison { display: grid; grid-template-columns: 1fr 3fr; align-items: center; gap: 20px; margin-block: 14px; }
.total { justify-items: center; font-weight: 600; }
.total strong { font-size: var(--pc-fs-2xl); line-height: 1.2; letter-spacing: -.025em; color: var(--ink); }
.bars { display: grid; gap: 10px; }
.metric { gap: 4px 10px; }
.metric strong { margin-inline-start: auto; }
.metric span:last-child { min-width: 10ch; text-align: end; font-size: var(--pc-fs-sm); }
.track { position: relative; margin-top: 4px; height: 9px; border-radius: 3px; overflow: hidden; background: var(--vp-c-bg-mute); }
.fill { height: 100%; background: var(--pc-ok); transform-origin: left; }
.damage .fill { background: var(--pc-warn); }
.baseline { position: absolute; inset: 0 auto 0 0; border-inline-end: 2px solid var(--pc-surface); background: var(--pc-border-strong); }
.team-source { display: flex; flex-wrap: wrap; gap: 2px 8px; color: var(--vp-c-text-2); }
.impact, .empty { border-top: 1px solid var(--line); padding-top: 10px; }
.impact strong, .top .contribution strong, .example summary { color: var(--ink); }
.empty, .aura-calc .error { color: var(--pc-warn); }
.example { border-bottom: 1px solid var(--line); padding-block: 4px; }
.example summary { cursor: pointer; font-weight: 600; padding: 8px 0; }
.example[open] { padding-bottom: 12px; }
.examples { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 12px; margin: 4px 0 10px; }
.examples output { display: block; color: var(--vp-c-text-1); margin-top: 4px; font-weight: 600; }
.heading { justify-content: space-between; margin: 18px 0 8px; }
.presets, .bulk, .controls { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.presets { border: 1px solid var(--line); border-radius: var(--pc-r-sm); background: var(--line); gap: 1px; overflow: hidden; }
.presets label {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  min-height: 42px;
  font-size: var(--pc-fs-sm);
  background: var(--pc-surface);
  cursor: pointer;
}
.presets label:hover, .presets .selected { background: var(--wash); color: var(--ink); }
.presets .selected { font-weight: 700; box-shadow: inset 0 -2px var(--ink); }
.bulk > div { display: flex; gap: 5px; align-items: end; min-width: 0; }
.bulk .field { flex: 1; }
.bulk .pc-btn { padding-inline: 10px; }
.member {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr) 104px 118px;
  align-items: end;
  gap: 6px 10px;
  padding: 9px 8px;
  border-top: 1px solid var(--line);
}
.member:last-child { border-bottom: 1px solid var(--line); }
.member.top { box-shadow: inset 3px 0 var(--ink); background: var(--wash); }
.member.inactive { color: var(--vp-c-text-2); }
.inactive .controls :disabled { background-color: var(--vp-c-bg-soft); color: var(--vp-c-text-2); }
.enabled, .actions { min-height: 36px; gap: 6px; font-size: var(--pc-fs-sm); }
.enabled { cursor: pointer; }
.controls { grid-template-columns: 1fr 1fr 1.3fr; gap: 8px; }
.contribution { text-align: center; }
.contribution strong { line-height: 36px; font-size: var(--pc-fs-md); }
.actions { justify-content: end; gap: 0; }
.actions button { padding: 0 5px; min-height: 36px; font-weight: 600; color: var(--ink); }
.actions button:not(:disabled):hover { text-decoration: underline; }
.actions button:disabled { color: var(--vp-c-text-2); opacity: .55; }
.stats { grid-column: 2 / -1; gap: 4px 20px; }
.stats strong { color: var(--vp-c-text-1); }
.error { grid-column: 1 / -1; margin-top: 4px; }
.scope-note { margin-top: 10px; }
@media (prefers-reduced-motion: no-preference) {
  .fill { transition: transform .18s var(--pc-ease); }
}
@container aura (min-width: 680px) {
  .member + .member :is(.controls, .contribution) span { display: none; }
}
@container aura (max-width: 679.99px) {
  .presets { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .member { grid-template-columns: minmax(0, 1fr) auto; gap: 6px; }
  .controls, .contribution, .stats { grid-column: 1 / -1; }
  .actions { grid-column: 2; grid-row: 1; }
  .contribution { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
  .contribution strong { line-height: 1.5; }
  .stats { justify-content: space-between; }
  .aura-calc :is(.pc-input, .pc-select) { font-size: 16px; }
  .aura-calc :is(.pc-input, .pc-select, button, .enabled) { min-height: 40px; }
}
@container aura (max-width: 559px) {
  .readout { padding: 12px; }
  .comparison { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .total { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; }
  .bulk { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .bulk .field { grid-template-columns: 6em minmax(0, 1fr); align-items: center; }
  .bulk .pc-btn { min-width: 68px; }
  .metric { font-size: var(--pc-fs-sm); gap: 3px 6px; }
  .metric span:last-child { min-width: 0; }
  .impact, .rule { flex-direction: column; align-items: start; }
}
@container aura (max-width: 369px) {
  .presets { grid-template-columns: minmax(0, 1fr); }
  .metric { display: grid; grid-template-columns: 1fr auto; }
  .metric span:first-child { grid-column: 1 / -1; }
  .metric strong { margin: 0; }
  .controls { gap: 4px; }
  .controls .pc-select { font-size: var(--pc-fs-md); }
  .member { padding-inline: 5px; }
}
</style>
