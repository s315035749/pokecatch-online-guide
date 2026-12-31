<script setup lang="ts">
import { computed, ref } from 'vue';
import PokemonSlot from './PokemonSlot.vue';
import TrainingFlavors, { flavorStat } from './TrainingFlavors.vue';
import TrainingShiny from './TrainingShiny.vue';
import data from '../../data/underground-daily-alternatives.json';
import dex from '../../data/pokemon-index.json';
import { useLocale } from '../utils/i18n';
import rules from '../../data/underground-party-options.json';
import { createPartyPlanner } from '../utils/undergroundAlternatives.mjs';

type Metrics = { min:number; floor:number; eq:number };
type Option = { code:number; token:string; stats?:Metrics };
const props = defineProps<{ teamId: string; fromFloor: number; selections: Record<string,string> }>();
const emit = defineEmits<{ choose: [key: string] }>();
const { t, tf, pokeName } = useLocale();
const members = rules.members as Record<string,{flavor:string;hate:string;pool:string;legend:boolean}>;
const index = dex as Record<string,{nameZh:string}>;
const name = (id: number) => pokeName(Math.abs(id), index[Math.abs(id)].nameZh);
const team = computed(() => data.teams[props.teamId as keyof typeof data.teams]);
const planner = createPartyPlanner(data,rules);
const slots = computed<number[]>(() => rules.slots[props.teamId as keyof typeof rules.slots]);
const ids = computed<number[]>(() => planner.current(props.teamId,props.selections));
const stats = computed<Metrics|undefined>(() => planner.stats(props.teamId,ids.value));
const editing = ref(-1);
const regularToken = computed(() => planner.encode(props.teamId,ids.value.map((code,i) =>
  code===team.value.ids[i] && members[code].legend ? -code : code)));
const canSwitchTogether = computed(() => ids.value.filter((code,i) =>
  code===team.value.ids[i] && members[code].legend).length > 1 &&
  planner.accepts(props.teamId,regularToken.value,props.selections));
const limit = ref(5);
const filter = ref('');
const options = computed<Option[]>(() => planner.alternatives(props.teamId,editing.value,props.selections));
const filtered = computed(() => {
  const term=filter.value.trim().toLowerCase();
  return options.value.filter(o=>name(o.code).toLowerCase().includes(term));
});
function toggle(pos:number) {
  editing.value=editing.value===pos ? -1 : pos;
  filter.value='';limit.value=5;
}
function tokenAt(pos:number,code:number) {
  const next=ids.value.slice();next[pos]=code;
  return planner.encode(props.teamId,next);
}
function allowed(pos:number,code:number) {
  return planner.accepts(props.teamId,tokenAt(pos,code),props.selections);
}
function apply(key:string) {
  if(!planner.accepts(props.teamId,key,props.selections))return;
  emit('choose',key);
  editing.value=-1;
}
const number = (n:number) => Math.round(n).toLocaleString(t('zh-CN', 'en-US', 'ja-JP'));
function difference(eq:number) {
  const diff = Math.round(eq) - Math.round(team.value.eq);
  return tf('比原配 {delta}', 'vs. original: {delta}', {delta:(diff>0 ? '+' : '')+number(diff)}, '元の編成との差 {delta}');
}
function duration(min:number) {
  const n = Math.ceil(min);
  return tf('{h} 小时 {m} 分','{h}h {m}m',{ h:Math.floor(n/60), m:String(n%60).padStart(2,'0') }, '{h}時間{m}分');
}
function badge(code:number) {
  if (code < 0) return t('普通色','Regular', '通常色');
  return members[code].pool === '1A' ? t('异色','Shiny', '色違い') : `${t('异色','Shiny', '色違い')} · ${members[code].pool}`;
}
</script>

<template>
  <section class="ua" :aria-label="tf('{id} 队配队','Team {id} lineup',{id:teamId}, 'チーム{id}の編成')">
    <header aria-live="polite">
      <template v-if="stats">
        <strong>{{ tf('预计通过 {n} 层','Est. {n} floors cleared',{n:(stats.floor-fromFloor+1).toFixed(1)}, '{n}階分を突破する見込み') }}</strong>
        <b>{{ tf('约 {v} 碎片等值','≈ {v} shard value',{v:number(stats.eq)}, 'かけら換算で約{v}') }}</b>
        <span v-if="selections[teamId]">{{ difference(stats.eq) }}</span>
        <span>{{ tf('平均通关至 F{f}','Avg. last cleared F{f}',{f:stats.floor.toFixed(1)}, '平均でF{f}まで突破') }} · {{ duration(stats.min) }} · {{ tf('模拟 {n} 场','{n} simulations',{n:data.runs}, 'シミュレーション{n}戦') }}</span>
      </template>
      <strong v-else>{{ t('这套组合尚未实测，暂无收益数据','This lineup has no measured yield yet.', 'この組み合わせは未検証のため、報酬データがありません') }}</strong>
    </header>
    <div class="ua-members">
      <div v-for="(code,i) in ids" :key="i" class="ua-member" :class="{'ua-changed':code!==team.ids[i]}">
        <PokemonSlot variant="card" :id="Math.abs(code)" :name="name(code)" :slot-no="i+1" :shiny="code>0"
          :badge-text="badge(code)" :badge-tone="code<0 ? 'neutral' : 'purple'">
          <template #card-shiny><TrainingShiny /></template>
          <template #card-training>
            <div class="ps-sub">
              <TrainingFlavors v-if="members[code].flavor" boost="+20%"
                :pair="[flavorStat[members[code].flavor], flavorStat[members[code].hate]]" />
              <template v-else>{{ t('无口味','No flavor', '味の補正なし') }}</template>
            </div>
          </template>
        </PokemonSlot>
        <div v-if="slots.includes(i)" class="ua-actions">
          <button v-if="Math.abs(code)===team.ids[i] && members[code].legend" type="button" :disabled="!allowed(i,-code)"
            :aria-label="tf('{name}：{action}','{name}: {action}',{name:name(code),action:code>0?t('换普通色','Use regular', '通常色に変更'):t('换异色','Use Shiny', '色違いに変更')}, '{name}を{action}')"
            @click="apply(tokenAt(i,-code))">{{ !allowed(i,-code) ? t('已被占用','In use', '使用中') : code>0 ? t('换普通色','Use regular', '通常色に変更') : t('换异色','Use Shiny', '色違いに変更') }}</button>
          <button v-if="Math.abs(code)!==team.ids[i]" type="button" :disabled="!allowed(i,team.ids[i])" @click="apply(tokenAt(i,team.ids[i]))">{{ t('恢复原成员','Restore', '元のメンバーに戻す') }}</button>
          <button type="button" :aria-expanded="editing===i" :aria-label="tf('第 {n} 位：换成员','Slot {n}: replace member',{n:i+1}, '{n}番目のメンバーを交代')" @click="toggle(i)">{{ editing===i ? t('收起','Close', '閉じる') : t('换成员','Replace', '交代') }}</button>
        </div>
      </div>
    </div>
    <div v-if="editing>=0" class="ua-options">
      <label>{{ tf('替换第 {n} 位的{name}', 'Replace {name} in slot {n}', {n:editing+1,name:name(ids[editing])}, '{n}番目の{name}を交代') }}
        <input v-model="filter" type="search" :placeholder="t('搜索成员','Search members', 'メンバーを検索')" @input="limit=5" />
      </label>
      <p>{{ options.some(o=>o.stats) ? t('保留另外两位，按整队实测收益排序。','The other two stay. Sorted by measured team yield.', 'ほかの2匹は固定し、チームの実測報酬順に表示します。') : t('保留另外两位。以下组合均未实测，按图鉴编号排列。','The other two stay. These lineups have no measurements and are listed by Pokédex ID.', 'ほかの2匹は固定です。以下の編成はすべて未検証のため、図鑑番号順に表示します。') }}</p>
      <button v-for="o in filtered.slice(0,limit)" :key="o.code" type="button" class="ua-option" @click="apply(o.token)">
        <span>{{ name(o.code) }} <small>{{ badge(o.code) }}</small></span>
        <span>{{ o.stats ? tf('{v} 碎片等值','{v} shard value',{v:number(o.stats.eq)}, 'かけら換算 {v}') : t('未实测','Not tested', '未検証') }}</span>
      </button>
      <p v-if="!filtered.length">{{ t('没有符合条件的成员。可更改搜索词或检查其他队的占用。','No matches. Change the search or check other teams.', '該当するポケモンがいません。検索語を変えるか、ほかのチームでの使用状況を確認してください。') }}</p>
      <button v-if="filtered.length>limit" type="button" class="ua-more" @click="limit+=8">{{ tf('查看更多（还有 {n} 只）','Show more ({n} left)',{n:filtered.length-limit}, 'もっと見る（残り{n}匹）') }}</button>
    </div>
    <footer v-if="canSwitchTogether || selections[teamId]">
      <button v-if="canSwitchTogether" type="button" @click="apply(regularToken)">{{ t('本队传说都用普通色','Use regular Legendaries in this team', 'このチームの伝説をすべて通常色にする') }}</button>
      <span v-if="selections[teamId]">{{ t('已记入今日配队','Saved for today', '今日の編成に反映済み') }}</span>
      <button v-if="selections[teamId]" type="button" @click="apply('')">{{ t('恢复本队原配','Reset this team', 'このチームを元に戻す') }}</button>
    </footer>
  </section>
</template>

<style scoped>
.ua { container:party / inline-size; padding:12px; min-width:0; }
.ua header,.ua footer,.ua-options label,.ua-option { display:flex; align-items:center; flex-wrap:wrap; gap:4px 10px; justify-content:space-between; }
.ua header,.ua footer,.ua-options p,.ua small { color:var(--vp-c-text-2); font-size:13px; }
.ua header { padding-bottom:8px; margin-bottom:8px; border-bottom:1px dashed var(--keyline); }
.ua header strong { color:var(--ug-good); font-size:17px; }
.ua header b { color:var(--accent); font-size:14px; }
.ua header span:last-child { flex-basis:100%; }
.ua footer { margin-top:10px; border-top:1px solid var(--keyline); padding-top:8px; }
.ua-member { min-width:0; display:flex; flex-direction:column; border-radius:6px; }
.ua-changed { background:var(--tint); }
.ua-actions { display:grid; gap:5px; margin-top:auto; padding:4px; }
.ua button,.ua input { font:inherit; min-height:38px; max-width:100%; padding:5px 8px; border:1px solid var(--keyline); border-radius:6px; background:var(--pc-surface); color:var(--vp-c-text-1); }
.ua button { cursor:pointer; font-size:13px; }
.ua button:disabled { opacity:.65; cursor:default; }
.ua button:not(:disabled):hover,.ua button[aria-expanded=true] { color:var(--accent); border-color:var(--accent); background:var(--tint); }
.ua :is(button,input):focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.ua-options { margin-top:12px; padding:10px; background:var(--vp-c-bg-soft); border-radius:8px; }
.ua-options input { min-width:0; flex:1 1 145px; font-size:16px; }
.ua-options p { margin:6px 0; }
.ua-options .ua-option { width:100%; margin:3px 0; text-align:left; min-height:44px; }
.ua-option > span:last-child { margin-inline-start:auto; font-variant-numeric:tabular-nums; }
.ua-more { width:100%; margin-top:6px; }
.ua-members { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; }
.ua-members :deep(.ps-card) { min-width:0; padding:6px; background:transparent; box-shadow:none; border:0; }
.ua-members :deep(.ps-sub),.ua-members :deep(.ps-name) { white-space:normal; overflow-wrap:anywhere; font-size:13px; line-height:1.5; }
.ua-members :deep(.ps-card-top) { flex-wrap:wrap; }
@container party (max-width:420px) {
  .ua-members { grid-template-columns:minmax(0,1fr); gap:10px; }
  .ua-member { padding-block:4px 8px; border-bottom:1px solid var(--keyline); }
  .ua-member:last-child { border-bottom:none; padding-bottom:0; }
  .ua-members :deep(.ps-card) {
    display:grid;grid-template-columns:66px minmax(0,1fr);gap:3px 10px;padding:2px;text-align:start;
  }
  .ua-members :deep(.ps-card-top) {grid-column:2; justify-content:start;margin-bottom:0;}
  .ua-members :deep(.ps-avatar-box) {grid-column:1;grid-row:1/5;width:66px;height:76px;margin:0;align-self:center;}
  .ua-members :deep(.ps-avatar-box .ps-sprite) {max-height:100%;object-fit:contain;}
  .ua-members :deep(.ps-types) {justify-content:start;}
  .ua-members :deep(.ps-name),.ua-members :deep(.ps-types),.ua-members :deep(.ps-sub) {grid-column:2;min-width:0;margin:0;}
  .ua-members :deep(.ps-name) {font-size:15px;}
  .ua-members :deep(.ps-sub) {padding:0;border:0;}
  .ua-members :deep(.ps-avatar-name-text) {white-space:normal;overflow-wrap:anywhere;}
  .ua-actions {display:flex;flex-wrap:wrap;gap:6px;padding:6px 0 0;}
  .ua-actions button {flex:1;padding-inline:5px;min-height:40px;}
  .ua-option {display:grid;grid-template-columns:minmax(0,1fr);text-align:left;}
  .ua-option > span:last-child {margin:0;color:var(--accent);}
}
</style>
