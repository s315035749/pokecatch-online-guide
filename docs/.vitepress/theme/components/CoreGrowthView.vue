<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { withBase } from 'vitepress';
import { data } from '../utils/corePools.data';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';
import { getTypeTextColor } from '../utils/typeColor';
import dex from '../../data/pokemon-index.json';
import meta from '../../data/meta.json';

const { isEn, t, tf, pokeName, typeName, localePath } = useLocale();
type Member = typeof data.members[number];
type Form = Member['forms'][number];
type Activity = Form['modes'][number];
type Filter = 'all' | 'endgame' | 'prerequisites';
const pool = ref<Filter>('all');
const activity = ref<Activity | 'any' | 'elite'>('any');
const eliteDialog = ref<HTMLDialogElement | null>(null);
const selected = ref<{ form: Form; role: Member['role'] } | null>(null);
const numerals = ['', 'I', 'II', 'III', 'IV', 'V'];
async function showElite(form: Form, role: Member['role']) {
  selected.value = { form, role };
  await nextTick();
  eliteDialog.value?.showModal();
}
// Each row is a unique boss. Tiers are already deduplicated across recommended teams.
function stageCount(form: Form): number {
  return form.elite.reduce((total, row) => total + row.tiers.length + Number(row.shiny), 0);
}
function stageLabel(form: Form): string {
  const n = stageCount(form);
  return t(`精英挑战 · ${n} 关`, n === 1 ? 'Elite · 1 stage' : `Elite · ${n} stages`);
}
function challengeLink(bossId: number, tier: number | 'chroma') {
  return withBase(localePath('/guide/legendary-challenges?boss=' + bossId + '&diff=' + tier));
}
const query = ref('');
const types = meta.types as Record<string, { color: string }>;
const index = dex as Record<string, { nameZh: string; nameEn: string; types: string[] }>;
const activities = {
  underground: ['地下通道', 'Underground'],
  boss: ['宝可方块首领', 'Pokéblock Boss'],
  factory: ['糖果工厂', 'Candy Factory']
} as const;
const shortNames = {
  underground: ['地下', 'UG'], boss: ['方块', 'Boss'], factory: ['工厂', 'Factory']
} as const;
const formNames: Record<number, string> = {
  487: 'Giratina (Altered Forme)', 648: 'Meloetta (Aria Forme)',
  492: 'Shaymin (Land Forme)', 720: 'Hoopa Confined'
};
const gateNotes: Record<number, string> = {
  132: 'Use regular Ditto at the Day Care to hatch 50 eggs for Xerneas.',
  379: 'Bring regular Registeel to unlock Regigigas.',
  480: 'Own all three lake guardians for Dialga and Palkia.',
  481: 'Own all three lake guardians for Dialga and Palkia.',
  482: 'Own all three lake guardians for Dialga and Palkia.',
  492: 'Bring Land Forme Shaymin to collect the flower for Sky Forme.',
  616: 'Bring Shelmet to evolve Karrablast into Escavalier. You keep Shelmet.',
  640: 'Bring Virizion to unlock Keldeo.',
  641: 'Bring Tornadus and Thundurus to unlock regular Landorus.',
  642: 'Bring both genies for regular Landorus. Keep Thundurus for its Therian Forme.',
  645: 'Needed for the Reveal Glass drop on Unova Route 14 and Therian Landorus.',
  720: 'Clear Hoopa Confined Elite I for the bottle to unlock Hoopa Unbound.'
};
function name(form: Form) {
  return isEn.value ? formNames[form.id] || pokeName(form.id) : form.name;
}
function purpose(member: Member) {
  if (member.role === 'gate') return isEn.value ? gateNotes[member.key] : member.note;
  if (member.key === 226) {
    return t('异色 R5，喜涩、嫌辣。用于原始固拉多异色捕获战。',
      'Shiny R5, likes Dry and dislikes Spicy. Used to catch Shiny Primal Groudon.');
  }
  const rank = member.note.match(/R\d+/)?.[0];
  return member.note.includes('持有')
    ? t(`普通 ${rank}，还需持有或带队解锁。`, `Regular ${rank}. Also required to unlock an encounter.`)
    : t(`普通 ${rank}，仅出战。`, `Regular ${rank}. Battle only.`);
}
const roster = data.members.map(member => {
  const modes = [...new Set(member.forms.flatMap(form => form.modes))];
  const terms = member.forms.flatMap(({ id, name }) => [name, index[id].nameZh, index[id].nameEn, formNames[id] || '']);
  return { ...member, modes, text: [...terms, index[member.key].nameZh, index[member.key].nameEn].join(' ').toLowerCase() };
});
const endgame = roster.filter(m => m.role === 'endgame').sort((a, b) => b.modes.length - a.modes.length || b.forms.length - a.forms.length || a.key - b.key);
const battles = roster.filter(m => m.role === 'battle').sort((a, b) => Number(b.outside) - Number(a.outside));
const gates = roster.filter(m => m.role === 'gate');
const pools = computed(() => [
  { id: 'all', label: t('全部', 'All'), count: roster.length },
  { id: 'endgame', label: t('终局出战', 'Endgame'), count: endgame.length },
  { id: 'prerequisites', label: t('获取前置', 'Prerequisites'), count: battles.length + gates.length }
] as const);
function selectPool(next: Filter) {
  pool.value = next;
  if (next === 'prerequisites' && activity.value !== 'elite') activity.value = 'any';
}
function reset() {
  selectPool('all');
  activity.value = 'any';
  query.value = '';
}
const sections = computed(() => {
  const search = query.value.trim().toLowerCase();
  const id = /^#?\d+$/.test(search) ? Number(search.replace('#', '')) : null;
  const groups = [
    { title: t('池 1 · 终局出战', 'Pool 1 · Endgame'), rows: endgame, hint: t('按适用玩法数排序', 'Most modes first') },
    { title: t('池 2 · 前置出战', 'Pool 2 · Battle prerequisites'), rows: battles, hint: t('按获取路线标注进阶', 'Ranks for this route') },
    { title: t('池 2 · 只需持有或带队', 'Pool 2 · Ownership or party checks'), rows: gates, hint: t('这条获取路线无需专门培养', 'No training needed for this route') }
  ];
  return groups.map(group => ({ ...group, rows: group.rows.filter(member => {
    if (pool.value === 'endgame' && member.role !== 'endgame') return false;
    if (pool.value === 'prerequisites' && member.role === 'endgame') return false;
    if (activity.value === 'elite') {
      if (!member.forms.some(form => form.elite.length)) return false;
    } else if (activity.value !== 'any' && !member.modes.includes(activity.value)) return false;
    return id === null ? member.text.includes(search) : member.key === id || member.forms.some(form => form.id === id);
  }) })).filter(group => group.rows.length);
});
const total = computed(() => sections.value.reduce((count, section) => count + section.rows.length, 0));
</script>

<template>
  <div class="core-growth">
    <div class="controls">
      <div class="pc-seg" role="group" :aria-label="t('核心池', 'Training pool')">
        <button v-for="item in pools" :key="item.id" type="button" class="pc-seg-btn"
          :class="{ active: pool === item.id }" :aria-pressed="pool === item.id" @click="selectPool(item.id)">
          {{ item.label }} <span>{{ item.count }}</span>
        </button>
      </div>
      <select v-model="activity" class="pc-select" :aria-label="t('筛选玩法', 'Filter by mode')">
        <option value="any">{{ t('全部玩法', 'All modes') }}</option>
        <option value="elite">{{ t('作战 · 精英挑战', 'Elite battles') }}</option>
        <template v-if="pool !== 'prerequisites'">
          <option v-for="(label, key) in activities" :key="key" :value="key">{{ t(...label) }}</option>
        </template>
      </select>
      <input v-model="query" type="search" class="pc-input" :placeholder="t('搜索名称或编号', 'Search name or ID')"
        :aria-label="t('搜索名称或编号', 'Search name or ID')" />
    </div>
    <div class="scope">
      <span role="status">{{ tf('共 {n} 个成员', total === 1 ? '1 member' : '{n} members', { n: total }) }}</span>
      <button v-if="query || activity !== 'any' || pool !== 'all'" type="button" class="reset" @click="reset">
        {{ t('重置筛选', 'Reset filters') }}
      </button>
      <details class="rules">
        <summary>{{ t('入选规则', 'Selection') }} · {{ t('名单基准', 'Roster baseline') }} v{{ data.version }}</summary>
        <div class="explanation">
          <p>{{ t('池 1 合并了地下通道收益档的 30 个成员、宝可方块首领新增的 39 个成员和糖果工厂新增的 3 个成员。玩法数表示同一成员能参加几项活动，不代表培养顺序。',
            'Pool 1 starts with 30 Underground members on the reward plan. Pokéblock Boss adds 39 and Candy Factory adds 3. Mode coverage is not a training order.') }}</p>
          <p>{{ t('普通超级进化和基础形态共用个体。独立捕获的传说超级进化、原始形态分别计算。两池共 96 个成员、100 个形态，普通和异色可能需要分别捕获。',
            'Regular Mega Evolutions share a slot with their base form. Separately caught legendary Megas and Primal forms count individually. The two pools cover 96 members and 100 forms. Regular and Shiny variants may require separate catches.') }}</p>
          <p>{{ t('池 2 只列这条获取路线额外用到的成员。起始阵容按 54 个普通 Lv.100、R0、未开味的成员计算。12 个出战成员中有 6 个也用于解锁，只计一次。',
            'Pool 2 covers extra prerequisites for this route, assuming a starting roster of 54 regular Lv.100 R0 Pokémon without flavor training. Six of the 12 battlers also unlock encounters and count once.') }}</p>
          <a v-if="!isEn" :href="withBase('/guide/core-pokemon-pools')">查看完整记录</a>
          <a :href="withBase(localePath('/guide/growth-route'))">{{ t('查看养成路线', 'View Growth Route') }}</a>
        </div>
      </details>
    </div>
    <div v-if="!total" class="empty">{{ t('没有符合条件的成员。请换个名称、编号或重置筛选。', 'No matches. Try another name or ID, or reset the filters.') }}</div>
    <section v-for="group in sections" :key="group.title" :aria-label="group.title">
      <div class="pc-section-title" role="heading" aria-level="2">
        <span>{{ group.title }} <strong>{{ group.rows.length }}</strong></span>
        <span class="hint">{{ group.hint }}</span>
      </div>
      <div class="member-grid" :class="{ prerequisites: group.rows[0].role !== 'endgame' }">
        <div v-for="m in group.rows" :key="m.key" class="member" :class="{ shared: m.forms.length > 1 }">
          <span v-if="m.forms.length > 1" class="shared-note">{{ t('共用个体', 'Shared') }}</span>
          <div v-for="form in m.forms" :key="form.id" class="form"
            :style="{ '--type': types[index[form.id].types[0]].color }">
            <button type="button" class="dex-link" @click="openQuickDex(form.id)"
              :aria-label="tf('查看{name}图鉴', 'View {name} in Pokédex', { name: name(form) })">
              <span class="number">#{{ form.id }}</span>
              <span v-if="m.outside" class="outside">{{ t('起始池外', 'Not in start') }}</span>
              <span class="sprite"><img :src="pokemonSpriteUrl(form.id)" width="64" height="64" alt="" loading="lazy" /></span>
              <span class="name">{{ name(form) }}</span>
              <span class="types">
                <span v-for="type in index[form.id].types" :key="type" class="pc-type-pill"
                  :style="{ backgroundColor: types[type].color, color: getTypeTextColor(type) }">{{ typeName(type) }}</span>
              </span>
              <span v-if="m.role === 'endgame'" class="modes">
                <span v-for="mode in form.modes" :key="mode" :class="{ selected: activity === mode }" :title="t(...activities[mode])">
                  {{ t(...shortNames[mode]) }}
                </span>
              </span>
              <span v-else class="purpose">{{ purpose(m) }}</span>
            </button>
            <button v-if="form.elite.length" type="button" class="battle-tag" aria-haspopup="dialog"
              :aria-label="tf('查看{name}的{label}', 'View {name}: {label}', { name: name(form), label: stageLabel(form) })"
              @click="showElite(form, m.role)">
              {{ stageLabel(form) }}
              <span class="vpi-arrow-right" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
    <dialog ref="eliteDialog" class="elite-dialog" aria-labelledby="elite-heading" @close="selected = null"
      @click.self="eliteDialog?.close()">
      <div v-if="selected" class="elite-content">
        <div class="elite-head">
          <img :src="pokemonSpriteUrl(selected.form.id)" width="48" height="48" alt="" />
          <strong id="elite-heading">{{ name(selected.form) }} · {{ t('精英挑战', 'Elite Challenges') }}</strong>
          <button type="button" autofocus @click="eliteDialog?.close()">{{ t('关闭', 'Close') }}</button>
        </div>
        <p v-if="selected.role === 'gate'">{{ t('获取路线只要求持有或带队。以下精英阵容可选。', 'Only ownership or party presence is required for this route. These teams are optional.') }}</p>
        <p class="elite-summary">{{ t(
          `共 ${stageCount(selected.form)} 关，涉及 ${selected.form.elite.length} 个首领。`,
          `Stages: ${stageCount(selected.form)} · Bosses: ${selected.form.elite.length}`
        ) }}</p>
        <p>{{ t('每个首领的精英 I–V 各阶和异色抓捕分别计关。同一关有多套推荐阵容，只计一次。', 'Each Elite tier and Shiny capture counts as one stage per boss, even if several teams use this form.') }}</p>
        <div class="elite-list">
          <div v-for="row in selected.form.elite" :key="row.bossId" class="elite-row">
            <span class="opponent"><img :src="pokemonSpriteUrl(row.bossId)" width="36" height="36" alt="" />{{ pokeName(row.bossId) }}</span>
            <span class="tiers">
              <a v-for="tier in row.tiers" :key="tier" :href="challengeLink(row.bossId, tier)"
                :aria-label="tf('查看{boss}精英 {tier} 阵容', 'View {boss} Elite {tier} teams', { boss: pokeName(row.bossId), tier: numerals[tier] })"
                @click="eliteDialog?.close()">{{ numerals[tier] }}</a>
              <a v-if="row.shiny" class="shiny-link" :href="challengeLink(row.bossId, 'chroma')"
                :aria-label="tf('查看{boss}异色抓捕阵容', 'View Shiny {boss} capture teams', { boss: pokeName(row.bossId) })"
                @click="eliteDialog?.close()">{{ t('异色抓捕', 'Shiny capture') }}</a>
            </span>
          </div>
        </div>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.core-growth { font-size: 14px; line-height: 1.5; font-variant-numeric: tabular-nums; }
.controls, .scope { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.controls { background: var(--tint); border: 1px solid var(--keyline); border-radius: var(--pc-r-lg); padding: 10px; }
.controls .pc-input { min-width: 130px; max-width: none; flex: 1 1 160px; }
.controls .pc-input, .controls .pc-select { height: 40px; font-size: 14px; }
.controls .pc-seg-btn { padding-inline: 10px; }
.controls .pc-seg-btn span { margin-left: 3px; }
.scope, .hint, .number, .purpose { color: var(--vp-c-text-2); font-size: 13px; font-weight: 500; }
.scope { margin: 10px 0 18px; gap: 6px 12px; }
.rules { margin-left: auto; }
.rules[open] { width: 100%; padding: 10px 14px; background: var(--vp-c-bg-soft); border-radius: var(--pc-r-md); }
.rules summary, .reset { cursor: pointer; font-weight: 650; color: var(--accent); }
.explanation p { font-size: 14px; line-height: 1.6; margin: 8px 0; }
.explanation a { color: var(--accent); margin-right: 16px; }
.empty { padding: 28px 0; text-align: center; color: var(--vp-c-text-2); }
section + section { margin-top: 26px; }
.pc-section-title { font-size: 17px; }
.pc-section-title strong { margin-left: 5px; color: var(--accent); }
.member-grid {
  display: grid;
  grid-auto-flow: row dense;
  grid-template-columns: repeat(auto-fill, minmax(min(146px, 100%), 1fr));
  gap: 10px;
}
.member-grid.prerequisites { grid-template-columns: repeat(auto-fill, minmax(min(205px, 100%), 1fr)); }
.member {
  position: relative;
  display: flex;
  min-width: 0;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-card-bg);
  box-shadow: 0 2px var(--pc-border);
}
.shared { grid-column: span 2; border-color: var(--keyline); }
.shared-note {
  position: absolute;
  inset: 5px auto auto 50%;
  transform: translateX(-50%);
  color: var(--accent);
  font-size: 13px;
  font-weight: 700;
  z-index: 1;
  pointer-events: none;
}
.shared::after { position: absolute; content: ''; inset: 30px auto 10px 50%; border-left: 1px dashed var(--keyline); }
.form {
  flex: 1 1 0;
  min-width: 0;
  border-top: 3px solid var(--type);
  border-radius: inherit;
  display: flex;
  flex-direction: column;
}
.dex-link {
  flex: 1;
  width: 100%;
  padding: 6px 8px 9px;
  border-radius: inherit;
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 5px;
  cursor: pointer;
  line-height: 1.3;
  text-align: center;
}
.shared .form:first-of-type { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.shared .form:last-of-type { border-top-left-radius: 0; border-bottom-left-radius: 0; }
.number { align-self: flex-start; }
.shared .form:last-of-type .number { align-self: flex-end; }
.outside { position: absolute; right: 8px; top: 9px; color: var(--accent); font-size: 13px; font-weight: 700; }
.sprite {
  width: 64px;
  height: 64px;
  margin-top: -13px;
  background: color-mix(in srgb, var(--type) 10%, var(--pc-card-bg));
  border-radius: 50%;
}
.sprite img { image-rendering: pixelated; object-fit: contain; }
.prerequisites .sprite, .shared .sprite { margin-top: 0; }
.name { font-size: 14px; font-weight: 750; overflow-wrap: anywhere; text-wrap: balance; }
.types, .modes { display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 4px; }
.types { margin-top: auto; }
.types .pc-type-pill { font-size: 13px; padding: 1px 6px; }
.modes, .purpose { width: 100%; padding-top: 7px; margin-top: 3px; border-top: 1px dashed var(--pc-border); }
.modes { color: var(--accent); font-size: 13px; font-weight: 650; gap: 3px 0; }
.modes span + span::before { content: '·'; color: var(--pc-border-strong); padding: 0 4px; }
.modes .selected { text-decoration: underline; text-underline-offset: 3px; }
.purpose { line-height: 1.55; text-wrap: pretty; }
@media (hover: hover) {
  .dex-link:hover { background: var(--tint); }
  .dex-link:hover .name { color: var(--accent); text-decoration: underline; }
}
@media (max-width: 720px) {
  .controls { gap: 8px; padding: 8px; }
  .controls .pc-seg { display: flex; flex: 1 0 100%; }
  .controls .pc-seg-btn { flex: 1 1 auto; padding-inline: 3px; }
  .controls .pc-select { max-width: 47%; min-width: 0; padding-inline: 7px; }
  .controls .pc-input { flex: 1 1 0; min-width: 0; font-size: 16px; padding-inline: 8px; }
  .member-grid, .member-grid.prerequisites { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
  .dex-link { padding-inline: 5px; }
  .sprite { margin-top: 0; }
  .scope { gap: 6px 9px; }
  .outside { right: 5px; }
}
@media (max-width: 350px) {
  .member-grid.prerequisites { grid-template-columns: 1fr; }
  .modes span + span::before { padding: 0 2px; }
}
.battle-tag, .elite-head button, .tiers a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 32px;
  border-radius: 5px;
  background: var(--tint);
  color: var(--accent);
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}
.battle-tag { margin: 0 6px 7px; padding: 4px 2px; line-height: 1.3; }
.battle-tag:hover, .elite-head button:hover, .tiers a:hover { background: var(--ink); color: white; }
.elite-dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  width: min(510px, 94vw);
  max-width: 94vw;
  max-height: 85vh;
  padding: 0;
  border: 1px solid var(--keyline);
  border-radius: var(--pc-r-lg);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  box-shadow: 0 12px 42px #0003;
}
.elite-dialog::backdrop { background: #101b2f70; }
.elite-content { display: flex; flex-direction: column; max-height: 82vh; max-height: 82dvh; }
.elite-head, .elite-row, .opponent, .tiers { display: flex; align-items: center; gap: 6px; }
.elite-head { background: var(--tint); padding: 8px 12px; color: var(--accent); }
.elite-head button { margin-left: auto; flex: none; padding-inline: 8px; background: var(--pc-surface); }
.elite-dialog img { flex: none; image-rendering: pixelated; }
.elite-dialog p { margin: 8px 14px; color: var(--vp-c-text-2); font-size: 13px; line-height: 1.55; }
.elite-dialog .elite-summary { margin-bottom: 0; color: var(--accent); font-weight: 700; }
.elite-list { overflow-y: auto; overscroll-behavior: contain; padding-inline: 12px; }
.elite-row { border-top: 1px solid var(--pc-border); padding: 6px 0; flex-wrap: wrap; }
.opponent { font-weight: 650; }
.tiers { margin-left: auto; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
.tiers .shiny-link { width: auto; padding-inline: 8px; white-space: nowrap; }
.tiers a { width: 35px; min-height: 36px; }
@media (max-width: 720px) {
  .battle-tag { min-height: 36px; margin-inline: 4px; }
  .tiers a { width: 38px; min-height: 38px; }
}
</style>
