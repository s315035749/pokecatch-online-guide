<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { withBase } from 'vitepress';
import { data } from '../utils/corePools.data';
import { useCorePoolLabels } from './corePoolLabels';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';
import { getTypeTextColor } from '../utils/typeColor';
import dex from '../../data/pokemon-index.json';
import meta from '../../data/meta.json';

const { t, tf, pokeName, typeName, localePath } = useLocale();
type Member = typeof data.members[number];
type Form = Member['forms'][number];
type Activity = Form['modes'][number];
type Filter = 'all' | Member['role'];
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
  return t(`精英挑战 · ${n} 关`, n === 1 ? 'Elite · 1 stage' : `Elite · ${n} stages`, 'エリートチャレンジ・' + n + 'ステージ');
}
function challengeLink(bossId: number, tier: number | 'chroma') {
  return withBase(localePath('/guide/legendary-challenges?boss=' + bossId + '&diff=' + tier));
}
const query = ref('');
const types = meta.types as Record<string, { color: string }>;
const index = dex as Record<string, { nameZh: string; nameEn: string; types: string[] }>;
const activities = {
  underground: ['地下通道', 'Underground', '地下通路'],
  boss: ['宝可方块首领', 'Pokéblock Boss', 'ポロックボス'],
  factory: ['糖果工厂', 'Candy Factory', 'アメ工場']
} as const;
const shortNames = {
  underground: ['地下', 'UG', '地下'], boss: ['方块', 'Boss', 'ポロック'], factory: ['工厂', 'Factory', '工場']
} as const;
const { name, formNames, purpose } = useCorePoolLabels();
const roster = data.members.map(member => {
  const modes = [...new Set(member.forms.flatMap(form => form.modes))];
  const terms = member.forms.flatMap(form => [form.name, name(form), pokeName(form.id), index[form.id].nameZh, index[form.id].nameEn, formNames[form.id] || '']);
  return { ...member, modes, text: [...terms, pokeName(member.key), index[member.key].nameZh, index[member.key].nameEn].join(' ').toLowerCase() };
});
const endgame = roster.filter(m => m.role === 'endgame').sort((a, b) => b.modes.length - a.modes.length || b.forms.length - a.forms.length || a.key - b.key);
const battles = roster.filter(m => m.role === 'battle').sort((a, b) => Number(b.outside) - Number(a.outside));
const gates = roster.filter(m => m.role === 'gate');
const pools = computed(() => [
  { id: 'all', label: t('全部', 'All', '全て'), count: roster.length },
  { id: 'endgame', label: t('终局出战', 'Endgame', '終盤の主力'), count: endgame.length },
  { id: 'battle', label: t('前置出战', 'Unlock battles', '解放バトル'), count: battles.length },
  { id: 'gate', label: t('持有或带队', 'Keep or bring', '所持・同行'), count: gates.length }
] as const);
const hasProductionModes = computed(() => pool.value === 'all' || pool.value === 'endgame');
function selectPool(next: Filter) {
  pool.value = next;
  if (!hasProductionModes.value && activity.value !== 'elite') activity.value = 'any';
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
    { title: t('池 1 · 终局出战', 'Pool 1 · Endgame', 'グループ1・終盤の主力'), rows: endgame, hint: t('按玩法数排列，培养先后看队伍缺口', 'Sorted by coverage. Train for the gaps in your team.', '採用コンテンツ数順。育成はチームに足りない役割から') },
    { title: t('池 2 · 前置出战', 'Pool 2 · Battle prerequisites', 'グループ2・解放バトル'), rows: battles, hint: t('按本路线的颜色和阶级备队', 'Match the listed color and rank for this route', 'このルートの色とランクに合わせて準備') },
    { title: t('池 2 · 只需持有或带队', 'Pool 2 · Ownership or party checks', 'グループ2・所持または同行のみ'), rows: gates, hint: t('这条获取路线无需专门培养', 'No training needed for this route', 'このルートでは育成不要') }
  ];
  return groups.map(group => ({ ...group, rows: group.rows.filter(member => {
    if (pool.value !== 'all' && member.role !== pool.value) return false;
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
      <div class="pc-seg" role="group" :aria-label="t('核心池', 'Training pool', '主力グループ')">
        <button v-for="item in pools" :key="item.id" type="button" class="pc-seg-btn"
          :class="{ active: pool === item.id }" :aria-pressed="pool === item.id" @click="selectPool(item.id)">
          {{ item.label }} <span>{{ item.count }}</span>
        </button>
      </div>
      <select v-model="activity" class="pc-select" :aria-label="t('筛选玩法', 'Filter by mode', 'コンテンツで絞り込む')">
        <option value="any">{{ t('全部玩法', 'All modes', '全コンテンツ') }}</option>
        <option value="elite">{{ t('作战 · 精英挑战', 'Elite battles', 'バトル・エリートチャレンジ') }}</option>
        <template v-if="hasProductionModes">
          <option v-for="(label, key) in activities" :key="key" :value="key">{{ t(...label) }}</option>
        </template>
      </select>
      <input v-model="query" type="search" class="pc-input" :placeholder="t('搜索名称或编号', 'Search name or ID', '名前または番号で検索')"
        :aria-label="t('搜索名称或编号', 'Search name or ID', '名前または番号で検索')" />
    </div>
    <div class="scope">
      <a class="ledger" :href="withBase(localePath('/guide/core-pokemon-pools'))">{{ t('对照形态与获取条件', 'Forms and unlock requirements', 'フォルムと入手条件を確認') }} →</a>
      <span v-if="total && (query || activity !== 'any')" role="status">{{ tf('共 {n} 个成员', total === 1 ? '1 member' : '{n} members', { n: total }, '全{n}匹') }}</span>
      <button v-if="query || activity !== 'any' || pool !== 'all'" type="button" class="reset" @click="reset">
        {{ t('重置筛选', 'Reset filters', '絞り込みをリセット') }}
      </button>
      <details class="rules">
        <summary>{{ t('入选规则', 'Selection', '選出基準') }} · {{ t('名单基准', 'Roster baseline', '一覧の基準') }} v{{ data.version }}</summary>
        <div class="explanation">
          <p>{{ t('池 1 合并了地下通道收益档的 30 个成员、宝可方块首领新增的 39 个成员和糖果工厂新增的 3 个成员。玩法数表示同一成员能参加几项活动，不代表培养顺序。',
            'Pool 1 starts with 30 Underground members on the reward plan. Pokéblock Boss adds 39 and Candy Factory adds 3. Mode coverage is not a training order.', 'グループ1は地下通路の報酬重視の編成30匹、ポロックボスで追加した39匹、アメ工場で追加した3匹です。採用コンテンツ数はそのポケモンが活躍する場の数で、育成順とは異なります。') }}</p>
          <p>{{ t('普通超级进化和基础形态共用个体。独立捕获的传说超级进化、原始形态分别计算。两池共 96 个成员、100 个形态，普通和异色可能需要分别捕获。',
            'Regular Mega Evolutions share a slot with their base form. Separately caught legendary Megas and Primal forms count individually. The two pools cover 96 members and 100 forms. Regular and Shiny variants may require separate catches.', '通常のメガシンカは元のポケモンと共用します。別途捕まえる伝説のメガシンカとゲンシカイキは個別に数えます。両グループで96匹、100フォルム。通常色と色違いを別々に捕まえる場合もあります。') }}</p>
          <p>{{ t('池 2 只列这条获取路线额外用到的成员。起始阵容按 54 个普通 Lv.100、R0、未开味的成员计算。12 个出战成员中有 6 个也用于解锁，只计一次。',
            'Pool 2 covers extra prerequisites for this route, assuming a starting roster of 54 regular Lv.100 R0 Pokémon without flavor training. Six of the 12 battlers also unlock encounters and count once.', 'グループ2はこの入手ルートで追加で使うポケモンです。最初の手持ちは通常色のLv.100・R0・味未解放の54匹を想定。出場する12匹のうち6匹は解放条件も兼ね、重複して数えません。') }}</p>
          <a :href="withBase(localePath('/guide/growth-route'))">{{ t('查看养成路线', 'View Growth Route', '育成ルートを見る') }}</a>
        </div>
      </details>
    </div>
    <div v-if="!total" role="status" class="empty">{{ t('没有符合条件的成员。请换个名称、编号或重置筛选。', 'No matches. Try another name or ID, or reset the filters.', '一致するポケモンがいません。別の名前や番号を入力するか、絞り込みをリセットしてください。') }}</div>
    <section v-for="group in sections" :key="group.title" :aria-label="group.title">
      <div class="pc-section-title" role="heading" aria-level="2">
        <span>{{ group.title }} <strong>{{ group.rows.length }}</strong></span>
        <span class="hint">{{ group.hint }}</span>
      </div>
      <p v-if="group.rows.some(m => m.key === 226)" class="risk">
        {{ t('异色巨翅飞鱼队捕获异色原始固拉多时，4,096 次试验中获胜 287 次、捕获 4 次。准备多次重试。', 'Against Shiny Primal Groudon, the Shiny Mantine team won 287 times and made 4 catches in 4,096 attempts. Plan for retries.', '色違いのマンタインを使うチームは4,096戦で287勝し、色違いのゲンシグラードンを4回捕獲しました。繰り返し挑戦する準備をしましょう。') }}
      </p>
      <div class="member-grid" :class="{ prerequisites: group.rows[0].role !== 'endgame' }">
        <div v-for="m in group.rows" :key="m.key" class="member" :class="{ shared: m.forms.length > 1 }">
          <span v-if="m.forms.length > 1" class="shared-note">{{ t('共用个体', 'Shared', '同一個体') }}</span>
          <div v-for="form in m.forms" :key="form.id" class="form"
            :style="{ '--type': types[index[form.id].types[0]].color }">
            <button type="button" class="dex-link" @click="openQuickDex(form.id)"
              :aria-label="tf('查看{name}图鉴', 'View {name} in Pokédex', { name: name(form) }, '{name}の図鑑を見る')">
              <span class="number">#{{ form.id }}</span>
              <span v-if="m.outside" class="outside">{{ t('需另取', 'Get separately', '要入手') }}</span>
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
              :aria-label="tf('查看{name}的{label}', 'View {name}: {label}', { name: name(form), label: stageLabel(form) }, '{name}の{label}を見る')"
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
          <strong id="elite-heading">{{ name(selected.form) }} · {{ t('精英挑战', 'Elite Challenges', 'エリートチャレンジ') }}</strong>
          <button type="button" autofocus @click="eliteDialog?.close()">{{ t('关闭', 'Close', '閉じる') }}</button>
        </div>
        <p v-if="selected.role === 'gate'">{{ t('获取路线只要求持有或带队。以下精英阵容可选。', 'Only ownership or party presence is required for this route. These teams are optional.', 'このルートでは所持か同行で十分です。以下のエリート編成への採用は任意です。') }}</p>
        <p class="elite-summary">{{ t(
          `共 ${stageCount(selected.form)} 关，涉及 ${selected.form.elite.length} 个首领。`,
          `Stages: ${stageCount(selected.form)} · Bosses: ${selected.form.elite.length}`
        , 'ボス' + selected.form.elite.length + '匹、計' + stageCount(selected.form) + 'ステージ。') }}</p>
        <p>{{ t('选阶级或异色抓捕，查看这只宝可梦参与的关卡。每关只计一次。', 'Choose a tier or Shiny capture to open the challenge. Each stage counts once.', 'ランクまたは色違い捕獲を選ぶと、このポケモンが出場するステージを確認できます。各ステージは1回だけ数えます。') }}</p>
        <div class="elite-list">
          <div v-for="row in selected.form.elite" :key="row.bossId" class="elite-row">
            <span class="opponent"><img :src="pokemonSpriteUrl(row.bossId)" width="36" height="36" alt="" />{{ pokeName(row.bossId) }}</span>
            <span class="tiers">
              <a v-for="tier in row.tiers" :key="tier" :href="challengeLink(row.bossId, tier)"
                :aria-label="tf('查看{boss}精英 {tier} 阵容', 'View {boss} Elite {tier} teams', { boss: pokeName(row.bossId), tier: numerals[tier] }, '{boss}のエリート{tier}の編成を見る')"
                @click="eliteDialog?.close()">{{ numerals[tier] }}</a>
              <a v-if="row.shiny" class="shiny-link" :href="challengeLink(row.bossId, 'chroma')"
                :aria-label="tf('查看{boss}异色抓捕阵容', 'View Shiny {boss} capture teams', { boss: pokeName(row.bossId) }, '色違いの{boss}の捕獲チームを見る')"
                @click="eliteDialog?.close()">{{ t('异色抓捕', 'Shiny capture', '色違い捕獲') }}</a>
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
.scope { margin: 8px 0 14px; gap: 6px 12px; }
.scope .ledger { color: var(--accent); font-weight: 650; }
.core-growth .risk { margin: 0 0 12px; font-size: 14px; line-height: 1.55; }
.core-growth :is(button, summary, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.rules { margin-left: auto; }
.rules[open] { width: 100%; padding: 10px 14px; background: var(--vp-c-bg-soft); border-radius: var(--pc-r-md); }
.rules summary, .reset { cursor: pointer; font-weight: 650; color: var(--accent); }
.explanation p { font-size: 14px; line-height: 1.6; margin: 8px 0; }
.explanation a { color: var(--accent); margin-right: 16px; }
.empty { padding: 28px 0; text-align: center; color: var(--vp-c-text-2); }
section + section { margin-top: 26px; }
.pc-section-title { font-size: 17px; flex-wrap: wrap; gap: 4px 12px; }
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
@media (max-width: 960px) {
  .controls { gap: 8px; padding: 8px; }
  .controls .pc-seg { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); flex: 1 0 100%; }
  .controls .pc-seg-btn { min-height: 38px; white-space: normal; line-height: 1.3; padding: 4px 3px; }
  .rules { margin-left: 0; }
  .pc-section-title { flex-direction: column; align-items: flex-start; }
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
