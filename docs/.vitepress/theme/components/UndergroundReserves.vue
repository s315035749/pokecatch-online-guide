<script setup lang="ts">
import { computed, ref } from 'vue';
import report from '../../data/underground-reserves.json';
import { caveNames as caves } from '../utils/undergroundThemes.mjs';
import rules from '../../data/underground-party-options.json';
import { dailyTripRequest } from '../utils/undergroundSimulation.mjs';
import TeamSimulationLink from './TeamSimulationLink.vue';
import pokemonIndex from '../../data/pokemon-index.json';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { pokemonSpriteUrl } from '../utils/sprite';

const { t, tf, pokeName } = useLocale();
const { trUgTheme } = useDomainI18n();
const dex = pokemonIndex as Record<string, { nameZh: string; nameEn: string; num: number }>;
const label = (id: number) => pokeName(Math.abs(id), dex[Math.abs(id)].nameZh);
const sprite = (id: number) => pokemonSpriteUrl(Math.abs(id), dex[Math.abs(id)].num);
const fmt = (v: number) => Math.round(v).toLocaleString(t('zh-CN', 'en-US', 'ja-JP'));
const signed = (v: number) => (v > 0 ? '+' : '') + fmt(v);
const mode = ref<'one' | 'many'>('many');
const selected = ref(report.slots.findIndex(r => r.target === 73821));
const slot = computed(() => report.slots[selected.value] ?? report.slots[0]);
const row = computed(() => report.teams[slot.value.team]);
const category = (id: number) => {
  if (id < 0) return t('普通色', 'Regular', '通常色');
  return t('异色', 'Shiny', '色違い') + ' · ' + (report.pools as Record<string,string>)[id];
};
const groups = computed(() => [
  t('缺 4 只原始或传说 Mega', 'Missing 4 Primal or Mega Legendaries', 'ゲンシカイキ・伝説のメガシンカ4匹がいない'),
  t('缺这 4 种形态，普通色也没有', 'No Primal or Mega Legendaries in either color', 'この4つの姿は通常色もいない'),
  t('缺全部 22 只异色传说', 'Missing all 22 Shiny Legendaries', '色違いの伝説22匹がすべていない'),
  t('没有传说可用', 'No Legendaries available', '伝説を使えない')
]);
const group = ref(0);
const lineup = computed(() => report.plans[group.value]);
const active = ref(0);
const candidate = computed(() => slot.value.choices[active.value] ?? slot.value.choices[0]);
const trio = computed(() => row.value.ids.map((id, i) => i === slot.value.position ? candidate.value.id : id));
</script>

<template>
  <details class="ur">
    <summary>{{ t('缺少传说？查看替补与整套排班', 'Missing a Legendary? See substitutes and full lineups', '伝説が足りないときの代役と1日分の編成') }}</summary>
    <div class="ur-frame">
      <div class="ur-tools">
        <div class="ur-switch" role="group" :aria-label="t('替补方式', 'Substitution mode', '入れ替え方法')">
          <button type="button" :aria-pressed="mode === 'one'" @click="mode = 'one'">{{ t('换一个位置', 'One slot', '1匹だけ交代') }}</button>
          <button type="button" :aria-pressed="mode === 'many'" @click="mode = 'many'">{{ t('整套替补', 'Full lineup', '全チームを変更') }}</button>
        </div>
        <span>{{ t('收益优先 · 池 1A', 'Higher yield · Pool 1A', '報酬優先 · 候補1A') }}</span>
      </div>
      <template v-if="mode === 'one'">
        <label class="ur-select">
          <span>{{ t('缺少的异色传说', 'Missing Shiny Legendary', '持っていない色違いの伝説') }}</span>
          <select v-model.number="selected" @change="active = 0">
            <option v-for="(s,i) in report.slots" :key="s.target" :value="i">{{ report.teams[s.team].letter }} · {{ label(s.target) }}</option>
          </select>
        </label>
        <div class="ur-preview" aria-live="polite">
          <div class="ur-head"><strong>{{ row.letter }} · {{ trUgTheme(caves[row.cave]) }}</strong><span>{{ tf('替换第 {n} 位', 'Replace slot {n}', {n: slot.position + 1}, '{n}番目を交代') }}</span></div>
          <div class="ur-trio">
            <div v-for="(id,i) in trio" :key="i" :class="{ 'ur-replaced': i === slot.position }">
              <img :src="sprite(id)" width="48" height="48" loading="lazy" alt="" />
              <span>{{ label(id) }}</span><small>{{ category(id) }}</small>
            </div>
          </div>
          <TeamSimulationLink :request="dailyTripRequest(row.cave, 150, trio, rules.members)" />
        </div>
        <div class="ur-head"><strong>{{ t('选择替补看站位', 'Select a substitute', '代役を選んで並び順を確認') }}</strong><span>{{ tf('原队每趟 {v} 等值', 'Original: {v} per trip', {v: fmt(row.eq)}, '元のチームは1回あたりかけら換算で{v}') }}</span></div>
        <div class="ur-list">
          <button v-for="(op,i) in slot.choices" :key="op.id" type="button" :aria-pressed="op.id === candidate.id" @click="active = i">
            <span class="ur-name">{{ label(op.id) }}<small>{{ category(op.id) }}</small></span>
            <strong>{{ fmt(op.eq) }}</strong>
            <span class="ur-diff">{{ signed(op.delta) }}</span>
          </button>
        </div>
        <p>{{ t('这张表固定另外两名队友，比较单换后的每趟收益。要同时调整多个位置，请在当天的队伍卡片里换色或换成员。', 'This table compares one substitution with both teammates fixed. Change multiple colors or members on the daily team cards.', 'ほかの2匹を固定し、1匹だけ交代した場合の1回あたりの報酬を比べます。複数を変える場合は、今日のチームカードで色やメンバーを変更してください。') }}</p>
      </template>
      <template v-else>
        <label class="ur-select"><span>{{ t('缺少的成员', 'Missing members', '足りないメンバー') }}</span>
          <select v-model.number="group"><option v-for="(text,i) in groups" :key="i" :value="i">{{ text }}</option></select>
        </label>
        <p v-if="group < 2">{{ t('四个位置：原始盖欧卡、原始固拉多、超级超梦 X、超级烈空坐。', 'The four slots are Primal Kyogre, Primal Groudon, Mega Mewtwo X and Mega Rayquaza.', '対象の4匹はゲンシカイオーガ、ゲンシグラードン、メガミュウツーX、メガレックウザです。') }}</p>
        <div class="ur-summary" aria-live="polite">
          <strong>{{ tf('每日 {v} 碎片等值', '{v} shard equivalents per day', {v: fmt(lineup.eq)}, '1日あたりかけら換算で{v}') }}</strong>
          <span>{{ tf('同批毕业队 {v} · 相差 {d}', 'Same-sample original: {v} · Change: {d}', {v: fmt(report.eq), d: signed(lineup.delta)}, '同条件の育成済みチーム {v} · 差 {d}') }}</span>
        </div>
        <div v-for="(team,s) in report.teams" :key="team.letter" class="ur-party">
          <strong>{{ team.letter }} · {{ trUgTheme(caves[team.cave]) }}</strong>
          <div class="ur-trio">
            <div v-for="(id,i) in lineup.ids[s]" :key="i" :class="{ 'ur-replaced': id !== team.ids[i] }">
              <span>{{ label(id) }}</span><small>{{ category(id) }}</small>
            </div>
          </div>
          <TeamSimulationLink :request="dailyTripRequest(team.cave, 150, lineup.ids[s], rules.members)" />
        </div>
        <p>{{ t('底色标出替补。按收益优先的队号和波次出发，十队各用不同个体。', 'Shaded slots are substitutes. Keep the higher-yield dispatch order. Each individual is used once.', '代役は背景色で示しています。報酬優先のチーム番号と派遣順に従い、10チームすべてで別々の個体を使います。') }}</p>
      </template>
      <p class="ur-note">{{ tf('原队为异色 1A。只缺异色传说时，可沿用同种、同形态的普通色。以下数据用于比较不同配队。Lv.100、R5、满口味，150 层起，{n} 组复测均值。仅供查表，不修改今日派队记录。', 'Originals are Shiny 1A members. If only the Shiny is missing, use the same Legendary in its regular color and the same form. Compared at Lv.100, R5, max flavor, from 150F over {n} runs. This reference does not change today’s dispatch record.', {n: report.runs}, '元の編成は色違いの1Aです。色違いの伝説だけが足りない場合は、同じ種類・姿の通常色を使えます。以下はLv.100、R5、味の補正最大、150階開始で{n}組を再検証した平均です。編成の比較用で、今日の派遣記録は変わりません。') }}</p>
    </div>
  </details>
</template>

<style scoped>
.ur { border-top: 1px solid var(--keyline); padding: 10px 4px; color: var(--vp-c-text-1); }
.ur summary { cursor:pointer; font-weight:650; }
.ur summary::marker { color:var(--accent); }
.ur-frame { max-width:760px; margin:14px auto 4px; font-size:14px; font-variant-numeric:tabular-nums; }
.ur-tools,.ur-head,.ur-select,.ur-summary { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin:12px 0 8px; }
.ur-tools > span,.ur-head > span,.ur-summary > span,small,.ur p { color:var(--vp-c-text-2); font-size:13px; line-height:1.55; }
.ur-switch { display:flex; gap:4px; }
.ur button,.ur select { font:inherit; color:var(--vp-c-text-1); background:var(--vp-c-bg); padding:8px 12px; min-height:42px; border-radius:8px; border:1px solid var(--keyline); cursor:pointer; }
.ur button:hover,.ur select:hover { border-color:var(--accent); }
.ur :is(button,select,summary):focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
.ur button[aria-pressed=true],.ur .ur-replaced { background:var(--tint); border-color:var(--accent); color:var(--accent); }
.ur button[aria-pressed=true] { box-shadow:inset 3px 0 var(--accent); }
.ur select { appearance:auto; min-width:0; max-width:100%; flex:1 1 230px; }
.ur-preview,.ur-summary { background:var(--vp-c-bg-soft); border-radius:10px; padding:12px; }
.ur-preview .ur-head { margin-top:0; }
.ur-trio { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px; }
.ur-trio > div { display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; border:1px solid transparent; padding:6px 2px; border-radius:8px; overflow-wrap:anywhere; line-height:1.4; font-weight:600; }
.ur-trio small { font-size:12px; font-weight:400; }
.ur-trio img { object-fit:contain; image-rendering:pixelated; }
.ur-list { display:grid; gap:5px; }
.ur-list button { display:grid; grid-template-columns:minmax(0,1fr) auto minmax(58px,auto); align-items:center; gap:8px; text-align:right; }
.ur-name { text-align:left; font-weight:600; overflow-wrap:anywhere; }
.ur-name small { display:block; font-weight:400; }
.ur-diff { color:var(--vp-c-text-2); }
.ur-party { padding:10px 0; border-bottom:1px solid var(--keyline); }
.ur-party > strong { display:block; margin-bottom:5px; }
.ur .ur-note { padding-top:10px; border-top:1px solid var(--keyline); margin-bottom:0; }
@media(max-width:480px){.ur-frame{font-size:13px}.ur-preview{padding:8px}.ur-trio{gap:3px}.ur button,.ur select{padding:7px 8px}.ur select{font-size:16px}}
</style>
