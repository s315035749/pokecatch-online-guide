<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import frozenSchedule from '../../data/underground-daily-batches.json';
import UndergroundTripStats from './UndergroundTripStats.vue';
import PokemonSlot from './PokemonSlot.vue';
import UndergroundTypes from './UndergroundTypes.vue';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { dailyTripRequest } from '../utils/undergroundSimulation.mjs';
import cards from '../../data/underground-daily-alternatives.json';
import review from '../../data/underground-review.json';
import { reviewedSchedule } from '../utils/undergroundProjection.mjs';
import loadouts from '../../data/underground-daily-loadouts.json';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';

type ProfileKey = 'fourWaves' | 'allRobust';
type Team = { id: string; key: string; ids: number[]; bodyIds: number[]; names: string[]; namesEn?: string[]; fromFloor: number; holdout: { meanEq: number; meanMin: number; meanFloor: number; runs: number } };
type Route = { missing: string[]; waves: string[][]; holdoutWallMin: number };
type Profile = { q: number[]; teams: Team[]; routes: Route[]; holdout: { runs: number; meanEq: number; meanWallMin: number; scenarioCount?: number; atOrOver24h?: number } };
const data = reviewedSchedule(frozenSchedule, review) as unknown as { schema: number; gameVersion: string; build: string; themeKeys: string[]; defaultProfile: ProfileKey; profiles: Record<ProfileKey, Profile>; certificate?: { trainingHash?: string }; limits: { slots: number; maxTrips: number; fromFloor: number; endMarginMin: number; launchMin: number; claimMin: number }; comparison: { meanDelta: number; pairs: number } };
const { t, tf, pokeName, isEn } = useLocale();
const { trUgTheme, trFlavor } = useDomainI18n();
const themeName = (key: string) => trUgTheme(caveNames[key] || key);
const num = (n: number) => Math.round(n).toLocaleString(isEn.value ? 'en-US' : 'zh-CN');
const minutes = (n: number) => {
  const m = Math.ceil(n);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return tf('{m} 分钟', '{m} min', { m });
  return tf('{h} 小时 {m} 分', '{h}h {m}m', { h, m: String(r).padStart(2, '0') });
};
const memberLoadouts = loadouts.members as Record<string, { shiny: boolean; flavor: string | null; hate: string | null }>;
const localizedName = (team: Team, i: number) => pokeName(team.ids[i], isEn.value && team.namesEn?.[i] ? team.namesEn[i] : team.names[i]?.replace(/（Primo）/g, '（原始回归）').replace(/Méga/g, '超级'));
const picked = ref<string[]>([]);
const confirmed = ref(false);
const profileKey = ref<ProfileKey>(data.defaultProfile);
const currentWave = ref(0);
const waveHeading = ref<HTMLElement | null>(null);
const caveHeading = ref<HTMLElement | null>(null);
const routeTop = ref<HTMLElement | null>(null);
const overview = ref<HTMLDetailsElement | null>(null);
const planLabel = (key:ProfileKey) => key==='allRobust' ? t('收益优先','Higher yield') : t('省时优先','Faster plan');
function openOverview() {
  if (!overview.value) return;
  overview.value.open = true;
  const summary = overview.value.querySelector('summary');
  summary?.focus({preventScroll:true});
  summary?.scrollIntoView({block:'start'});
}
const editStart = ref(false);
const profile = computed(() => data.profiles[profileKey.value]);
const daily = computed(() => review.profiles[profileKey.value].resources);
function openingFor(key: ProfileKey) {
  if (picked.value.length !== data.limits.slots) return;
  const missing = data.themeKeys.filter(key => !picked.value.includes(key));
  return data.profiles[key].routes.find(r => r.missing.length === missing.length && missing.every(key => r.missing.includes(key)));
}
function waveRange(key: ProfileKey) {
  const opening = openingFor(key);
  if (opening) return String(opening.waves.length);
  const counts = data.profiles[key].routes.map(r => r.waves.length);
  const first = Math.min(...counts), last = Math.max(...counts);
  return first === last ? String(first) : `${first}–${last}`;
}
const route = computed(() => confirmed.value ? openingFor(profileKey.value) : undefined);
const waves = computed(() => route.value?.waves.map(w => w.map(id => profile.value.teams.find(team => team.id === id)).filter((team): team is Team => Boolean(team))) || []);
const recorded = computed(() => waves.value.slice(0, currentWave.value).reduce((n, w) => n + w.length, 0));

// Preserve the original 60-run team measurements used by the yield cards.
// The faster schedule uses its own review. Neither changes the daily totals.
function trip(team: Team) {
  const row = cards.teams[team.id as keyof typeof cards.teams];
  if (profileKey.value === 'allRobust' && cards.build === data.build && cards.rosterHash === review.rosterHash &&
      row?.cave === team.key && row.ids.join() === team.ids.join()) {
    return { floor: row.floor, minutes: row.min, value: row.eq };
  }
  return { floor: team.holdout.meanFloor, minutes: team.holdout.meanMin, value: team.holdout.meanEq };
}
function simulation(team: Team) {
  return dailyTripRequest(team.key, team.fromFloor, team.ids, memberLoadouts);
}
function tasteLabel(id: number) {
  const { flavor, hate } = memberLoadouts[id];
  const boost = flavor ? trFlavor(flavor) + ' +20%' : t('无口味', 'No flavor');
  return hate ? boost + ' · ' + tf('忌{f}', 'Dislikes {f}', { f:trFlavor(hate) }) : boost;
}
const ready = ref(false);
const storageKey = 'pc-guide:underground-batches:' + data.schema + ':' + data.build + ':' + (data.certificate?.trainingHash || 'base');
const dayOf = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const day = ref('');
onMounted(() => {
  day.value = dayOf();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved?.day === day.value) {
      if (saved.profileKey === 'allRobust' || saved.profileKey === 'fourWaves') profileKey.value = saved.profileKey;
      picked.value = [...new Set<string>((Array.isArray(saved.picked) ? saved.picked : []).filter((v: string) => data.themeKeys.includes(v)))].slice(0, data.limits.slots);
      confirmed.value = Boolean(saved.confirmed) && picked.value.length === data.limits.slots;
      currentWave.value = Math.min(waves.value.length, Math.max(0, Number.isInteger(saved.currentWave) ? saved.currentWave : 0));
    }
  } catch { /* storage unavailable */ }
  ready.value = true;
});
watch([picked, confirmed, profileKey, currentWave], () => {
  if (!ready.value) return;
  try { localStorage.setItem(storageKey, JSON.stringify({ day: day.value, picked: picked.value, confirmed: confirmed.value, profileKey: profileKey.value, currentWave: currentWave.value })); } catch { /* optional history */ }
}, { deep: true });
function toggleTheme(key: string) {
  if (confirmed.value || currentWave.value) return;
  if (picked.value.includes(key)) picked.value = picked.value.filter(k => k !== key);
  else if (picked.value.length < data.limits.slots) picked.value = [...picked.value, key];
}
function selectProfile(key: ProfileKey) {
  if (!confirmed.value) profileKey.value = key;
}
function focusWave(first = false) {
  nextTick(() => {
    waveHeading.value?.focus({preventScroll:true});
    (first ? routeTop : waveHeading).value?.scrollIntoView({block:'start'});
  });
}
function advance() {
  finishWave(currentWave.value);
  focusWave();
}
function undo() {
  currentWave.value--;
  focusWave();
}
function confirmStart() {
  if (picked.value.length !== data.limits.slots) return;
  if (day.value !== dayOf()) day.value = dayOf();
  confirmed.value = true;
  editStart.value = false;
  focusWave(true);
}
function resetStart() {
  confirmed.value = false;
  picked.value = [];
  currentWave.value = 0;
  nextTick(() => caveHeading.value?.focus());
  day.value = dayOf();
  editStart.value = false;
}
function finishWave(index: number) {
  if (index === currentWave.value && day.value === dayOf()) currentWave.value++;
  else if (day.value !== dayOf()) editStart.value = true;
}
</script>

<template>
  <section class="ud-routing" :aria-label="t('地下通道日常派队', 'Underground daily dispatch')">
    <div v-if="!confirmed" class="ud-selector">
      <div class="ud-scene">
        <div>
          <strong>{{ t('毕业阵容 · 自有队伍','Endgame teams · Own Pokémon') }}</strong>
          <p>{{ tf('需 {slots} 坑全空 · 今日还剩 {n} 趟','Requires {slots} empty bays · {n} trips left',{slots:data.limits.slots,n:data.limits.maxTrips}) }}</p>
          <span>{{ tf('F{floor} 起 · Lv.{level} R{rank} · 满地区异色加成','From F{floor} · Lv.{level} R{rank} · Max regional Shiny bonus',{level:loadouts.level,rank:loadouts.rank,floor:data.limits.fromFloor}) }}</span>
        </div>
        <svg viewBox="0 0 360 112" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
          <path fill="#29517c" d="M0 112 83 63 139 76 220 23 293 39 360 8V112Z"/>
          <path fill="#17395b" d="M0 112 90 84 167 91 257 51 310 81 360 64V112ZM33 0H360V38L327 20 308 34 301 8 268 13 246 6 214 27 195 17 158 24 171 8 119 17Z"/>
          <path fill="#0c213e" d="M0 112 87 99 104 88 164 93 231 78 271 96 360 71V112ZM258 0H360V72L339 35 324 49 318 17 305 4 282 25 291 5Z"/>
          <path fill="#86e6f4" d="M205 86 215 36 238 16 245 42 224 95Z"/>
          <path fill="#44b7d9" d="M205 86 227 48 238 16 245 42 224 95Z"/>
          <path fill="#2569af" d="M227 48 245 42 224 95 212 92Z"/>
          <path fill="#acc4ff" d="M229 97 257 58 279 51 274 74 246 102Z"/>
          <path fill="#817deb" d="M229 97 262 71 279 51 274 74 246 102Z"/>
          <path fill="#5549ad" d="M262 71 274 74 246 102 239 99Z"/>
          <path fill="#68e2cb" d="M202 97 170 69 168 48 192 61 214 94Z"/>
          <path fill="#197f98" d="M202 97 170 69 183 71 214 94Z"/>
          <path fill="#34acb8" d="M183 71 168 48 192 61 214 94Z"/>
          <path fill="#0a1c35" d="M67 112 112 99 154 101 181 85 231 94 269 88 320 97 360 52V112Z"/>
          <path fill="#ffdc87" d="m155 24 2 7 6 2-6 2-2 7-2-7-6-2 6-2ZM264 31l2 5 5 2-5 2-2 5-2-5-5-2 5-2ZM298 68h4v4h-4zM132 68h4v4h-4zM198 33h3v3h-3z"/>
        </svg>
      </div>
      <div class="ud-step">
        <div class="ud-head">
          <h3 ref="caveHeading" tabindex="-1"><i aria-hidden="true">1</i>{{ t('选出首屏的 4 个洞窟','Pick 4 opening caves') }}</h3>
          <span class="ud-count" aria-live="polite">{{ picked.length }} / {{ data.limits.slots }}</span>
        </div>
        <p class="ud-rule">{{ t('按洞名选择，顺序不限。再点一次可取消。','Match by name in any order. Tap again to remove.') }}</p>
        <div class="ud-caves" role="group" :aria-label="t('首屏洞窟','Opening caves')">
          <button v-for="key in data.themeKeys" :key="key" type="button" :aria-pressed="picked.includes(key)" :class="{ 'ud-selected':picked.includes(key) }" :disabled="!picked.includes(key) && picked.length===data.limits.slots" @click="toggleTheme(key)">
            <span class="ud-check" aria-hidden="true">{{ picked.includes(key)?'✓':'' }}</span>
            <b>{{ themeName(key) }}</b>
            <span class="ud-types"><UndergroundTypes :types="caveTypes[key]" /></span>
          </button>
        </div>
      </div>
      <div class="ud-step">
        <h3><i aria-hidden="true">2</i>{{ t('选择全天方案','Choose a daily plan') }}</h3>
        <p class="ud-rule" aria-live="polite">{{ picked.length===data.limits.slots ? t('波数与时间已按所选洞窟更新。','Waves and times reflect your four caves.') : t('选齐后显示对应波数与耗时。','Pick all four to refine waves and times.') }}</p>
        <div class="ud-profiles" role="group" :aria-label="t('派队方案','Dispatch profile')">
          <button v-for="key in (['allRobust', 'fourWaves'] as const)" :key="key" type="button" :aria-pressed="profileKey===key" :class="{ 'ud-selected': profileKey===key }" @click="selectProfile(key)">
            <span class="ud-plan-title"><span class="ud-check" aria-hidden="true">{{ profileKey===key?'✓':'' }}</span><b>{{ planLabel(key) }}</b>
              <span>{{ tf('{w} 波','{w} waves',{w:waveRange(key)}) }} · {{ minutes(openingFor(key)?.holdoutWallMin ?? data.profiles[key].holdout.meanWallMin) }}</span>
            </span>
            <span class="ud-yield"><strong>{{ num(data.profiles[key].holdout.meanEq) }}</strong> {{ t('碎片等值','shard value') }}
              <span>{{ t('真碎片','Shards') }} {{ review.profiles[key].resources.shards.toFixed(2) }}</span>
            </span>
          </button>
        </div>
        <p class="ud-rule">{{ tf('全天均值 · 含晶洞折价 · 每案 {n} 组 · v{v}','Daily averages incl. geode value · {n} samples per plan · v{v}',{n:data.comparison.pairs,v:data.gameVersion}) }}</p>
        <button class="ud-primary" type="button" :disabled="picked.length!==data.limits.slots" @click="confirmStart">
          {{ picked.length===data.limits.slots?t('查看第 1 波怎么派 →','Show wave 1 →'):tf('还需选 {n} 个洞窟',data.limits.slots-picked.length===1?'Pick 1 more cave':'Pick {n} more caves',{n:data.limits.slots-picked.length}) }}
        </button>
      </div>
    </div>

    <div v-if="route && waves.length" class="ud-result">
      <div class="ud-today" ref="routeTop">
        <div class="ud-head">
          <strong>{{ planLabel(profileKey) }} · {{ t('自有队伍','Own teams') }}</strong>
          <span>{{ tf('共 {w} 波','{w} waves',{w:waves.length}) }} · {{ minutes(route.holdoutWallMin) }}</span>
        </div>
        <div class="ud-yield"><strong>{{ num(profile.holdout.meanEq) }}</strong> {{ t('全天碎片等值','daily shard value') }}
          <span>{{ t('真碎片','Shards') }} {{ daily.shards.toFixed(2) }}</span>
        </div>
        <small>{{ tf('全天估算 · 含晶洞折价 · 每案 {n} 组 · v{v}','Daily estimate incl. geode value · {n} samples · v{v}',{n:data.comparison.pairs,v:data.gameVersion}) }}</small>
      </div>
      <div class="ud-progress">
        <strong aria-live="polite">{{ tf('已领 {r}/{n} 趟', '{r}/{n} trips collected', {r:recorded,n:data.limits.maxTrips}) }}</strong>
        <div class="ud-track" :aria-label="t('派队进度','Dispatch progress')">
          <span v-for="(wave,i) in waves" :key="i" :class="{recorded:i<currentWave}" :aria-current="i===currentWave?'step':undefined">
            {{ i<currentWave?'✓':i+1 }}
          </span>
        </div>
        <button type="button" class="ud-overview-link" @click="openOverview">{{ t('查看全部波次','All waves') }} ↓</button>
      </div>
      <div v-if="currentWave < waves.length" class="ud-wave" :key="currentWave">
        <div class="ud-head">
          <h3 ref="waveHeading" tabindex="-1">{{ tf('现在派 · 第 {n} 波', 'Dispatch now · wave {n}', { n: currentWave + 1 }) }}</h3>
          <span class="ud-count">{{ tf('满配 Lv.{level} R{rank} · 本波 {n} 趟', 'Maxed Lv.{level} R{rank} · Trips this wave {n}', { level: loadouts.level, rank: loadouts.rank, n: waves[currentWave].length }) }}</span>
        </div>
        <p><strong>{{ t('按编号编队 · 自动首发与替换 · 招式全开 · 白天模拟','Use numbered slots · Automatic lead and switching · All moves enabled · Daytime simulation') }}</strong></p>
        <p class="ud-warning">{{ t('先找齐本波洞窟再派。等最慢一队结束后一起领取，提前收队可能凑不满 10 趟。','Match all caves before dispatch. Collect together after the slowest team finishes. Collecting early can cost you trips.') }}</p>
        <div class="ud-team-grid">
          <article v-for="team in waves[currentWave]" :key="team.id" class="ud-team" :aria-labelledby="'ud-team-'+team.id">
            <h4 :id="'ud-team-'+team.id">
              <span>{{ themeName(team.key) }}</span>
              <span class="ud-types"><UndergroundTypes :types="caveTypes[team.key]" /></span>
              <small>{{ tf('{id} 队', 'Team {id}', { id:team.id }) }}</small>
            </h4>
            <UndergroundTripStats :start="team.fromFloor" v-bind="trip(team)" />
            <div class="ud-members" :aria-label="t('编队顺序', 'Team slots')">
              <PokemonSlot v-for="(id, i) in team.ids" :key="id" variant="card" :id="id" :slot-no="i+1"
                :name="localizedName(team,i)" :shiny="memberLoadouts[id].shiny" :sub-text="tasteLabel(id)" />
            </div>
            <div class="ud-replay"><TeamSimulationLink :request="simulation(team)" /></div>
          </article>
        </div>
        <div class="ud-actions">
          <button class="ud-primary" type="button" @click="advance">{{ currentWave + 1 === waves.length ? t('本波领完，完成今日 10 趟', 'Wave collected: finish all ten trips') : t('本波全部领完，查看下一波', 'Wave collected: show next wave') }}</button>
        </div>
      </div>
      <div v-else class="ud-wave"><h3 ref="waveHeading" tabindex="-1">{{ t('今日 10 趟已全部记录', 'All ten trips recorded') }}</h3></div>
      <div class="ud-actions ud-utilities">
        <button v-if="currentWave" type="button" @click="undo">{{ t('撤销上一波记录', 'Undo last wave record') }}</button>
        <button v-if="!editStart" type="button" @click="editStart = true">{{ t('清除本页记录', 'Clear this page’s record') }}</button>
      </div>
      <div v-if="editStart" class="ud-reset">
        <p>{{ t('清除记录不会退回游戏次数。只有四槽全空且还剩 10 趟时才重开。', 'Clearing only affects this page. Restart only with four idle slots and ten trips left.') }}</p>
        <div class="ud-actions"><button type="button" @click="resetStart">{{ t('确认清除', 'Clear record') }}</button><button type="button" @click="editStart = false">{{ t('取消', 'Cancel') }}</button></div>
      </div>
    </div>
    <p v-else-if="confirmed" role="alert">{{ t('没有匹配的已验证方案，请检查首屏洞窟。', 'No verified plan matches this opening; check the cave themes.') }} <button type="button" @click="resetStart">{{ t('重新选择', 'Choose again') }}</button></p>

    <div v-if="route && waves.length" class="ud-supplement">
      <details ref="overview">
        <summary>{{ t('查看今天的全部波次', 'See all waves for today') }}</summary>
        <p>{{ tf('首屏洞窟：{names}', 'Opening caves: {names}', { names: picked.map(themeName).join(isEn ? ', ' : '、') }) }}</p>
        <ol class="ud-overview">
          <li v-for="(wave, i) in waves" :key="i" :aria-current="i === currentWave ? 'step' : undefined">
            <strong>{{ tf('第 {n} 波', 'Wave {n}', { n: i + 1 }) }}</strong>
            <span>{{ wave.map(team => `${team.id} · ${themeName(team.key)}`).join(isEn ? ', ' : '、') }}</span>
            <span>{{ i < currentWave ? t('已记录', 'Recorded') : i === currentWave ? t('当前波次', 'Current wave') : t('待记录', 'Not recorded') }}</span>
          </li>
        </ol>
      </details>
    </div>
  </section>
</template>

<style scoped>
.ud-routing {
  container:dispatch / inline-size;min-width:0;font-size:14px;line-height:1.55;
  font-variant-numeric:tabular-nums;overflow-wrap:anywhere;
}
.ud-routing h3, .ud-routing h4 {margin:0 !important;color:var(--vp-c-text-1);font-size:17px !important;line-height:1.4;}
.ud-today,.ud-routing h3,.ud-supplement summary {scroll-margin-top:135px;}
.ud-routing p {margin:7px 0;line-height:1.55;}
.ud-head,.ud-actions,.ud-team h4,.ud-progress,.ud-plan-title,.ud-yield {display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;}
.ud-head,.ud-team h4 {justify-content:space-between;}
.ud-rule,.ud-team h4 small,.ud-count {color:var(--vp-c-text-2);font-size:13px;}
.ud-head .ud-count {color:var(--accent);font-weight:700;}
.ud-routing button {padding:8px 12px;min-height:42px;border:1px solid var(--keyline);border-radius:8px;background:var(--pc-surface);line-height:1.4;cursor:pointer;}
.ud-routing :is(button,summary):focus-visible {outline:3px solid var(--accent);outline-offset:2px;}
.ud-routing button:hover:not(:disabled) {border-color:var(--accent);background:var(--tint);}
.ud-routing button.ud-selected {background:var(--tint);border-color:var(--accent);color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);}
.ud-routing .ud-primary,.ud-routing .ud-primary:hover:not(:disabled) {background:var(--ink);color:white;box-shadow:inset 0 -3px var(--stamp);border-color:var(--ink);font-weight:700;min-height:46px;}
.ud-routing .ud-primary:hover:not(:disabled) {background:var(--stamp);}
.ud-routing button:disabled {background:var(--vp-c-bg-soft);color:var(--vp-c-text-2);box-shadow:none;border-color:var(--pc-border);cursor:not-allowed;}
.ud-scene,.ud-today {position:relative;isolation:isolate;border-radius:12px;padding:17px 21px;color:white;background:linear-gradient(115deg,#102945,#16476a);overflow:hidden;}
.ud-scene svg {position:absolute;inset:0 0 0 auto;height:100%;width:46%;z-index:-1;mask-image:linear-gradient(90deg,transparent,#000 42%);}
.ud-scene strong {font-size:21px;line-height:1.25;color:white;}
.ud-scene p {margin:3px 0;font-weight:600;}
.ud-scene span,.ud-today small {font-size:13px;color:#c8e8fe;}
.ud-selector {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;}
.ud-scene {grid-column:1/-1;}
.ud-step,.ud-team {background:var(--pc-surface);border:1px solid var(--keyline);border-radius:12px;min-width:0;}
.ud-step {padding:17px;display:flex;flex-direction:column;}
.ud-step h3 i {display:inline-grid;place-items:center;min-width:24px;min-height:24px;font-weight:700;font-size:14px;font-style:normal;color:white;background:var(--ink);border-radius:7px;margin-inline-end:9px;}
.ud-caves,.ud-profiles,.ud-team-grid {display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr));}
.ud-caves {flex:1;align-content:stretch;margin-top:6px;}
.ud-caves button {display:grid;grid-template-columns:auto minmax(0,1fr);align-content:center;align-items:center;gap:6px 9px;text-align:left;}
.ud-check {flex:none;display:inline-grid;place-items:center;border:1.5px solid var(--vp-c-text-2);border-radius:50%;width:18px;height:18px;font-size:13px;font-weight:900;}
.ud-selected .ud-check {border-color:var(--ink);background:var(--ink);color:white;}
.ud-types {display:flex;gap:4px;flex-wrap:wrap;}
.ud-caves .ud-types {grid-column:2;}
.ud-types :deep(.pc-type-pill) {font-size:12px;padding:2px 6px;}
.ud-profiles {grid-template-columns:minmax(0,1fr);gap:8px;margin:6px 0 2px;}
.ud-profiles button {display:grid;gap:4px;text-align:left;padding:10px 14px;}
.ud-plan-title {font-size:15px;}
.ud-plan-title>span:last-child,.ud-yield>span {margin-inline-start:auto;font-size:13px;color:var(--vp-c-text-2);}
.ud-yield {font-size:13px;align-items:baseline;gap:2px 7px;}
.ud-yield strong {color:inherit;font-size:24px;line-height:1.2;letter-spacing:-.03em;}
.ud-profiles .ud-yield {margin-inline-start:28px;}
.ud-step .ud-primary {margin-top:auto;}
.ud-today .ud-head strong,.ud-today .ud-yield strong {color:white;}
.ud-today .ud-head {font-size:16px;font-weight:650;}
.ud-today .ud-yield {margin-block:5px;}
.ud-today .ud-yield strong {font-size:28px;color:#ffdf92;}
.ud-today .ud-yield>span {color:white;font-size:15px;}
.ud-progress {margin:9px 0 14px;gap:8px 18px;font-size:13px;}
.ud-track {display:flex;align-items:center;gap:4px;}
.ud-track span {display:grid;place-items:center;background:var(--vp-c-bg-soft);width:28px;height:28px;border-radius:50%;font-weight:700;}
.ud-track .recorded {color:white;background:#096957;}
.ud-track [aria-current] {background:var(--ink);color:white;}
.ud-routing .ud-overview-link {margin-inline-start:auto;min-height:38px;color:var(--accent);font-weight:650;}
.ud-team-grid {gap:16px;margin-block:12px;align-items:start;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));}
.ud-team h4 {padding:11px 13px;border-radius:11px 11px 0 0;border-bottom:1px solid var(--keyline);background:var(--tint);color:var(--accent);}
.ud-team h4 small {font-size:14px;font-weight:700;}
.ud-replay {padding:9px 12px;display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;justify-content:space-between;border-top:1px solid var(--keyline);}
.ud-overview { margin: 6px 0; padding: 0; list-style: none; }
.ud-overview li { display: grid; align-items: center; gap: 8px; margin: 0; line-height: 1.45; padding: 6px 4px; border-bottom: 1px dashed var(--keyline); }
.ud-team {container:trip / inline-size;}
.ud-team .trip-stats {margin:12px;}
.ud-members {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:10px;}
.ud-members :deep(.ps-card) {padding:6px;border:0;box-shadow:none;background:var(--tint);}
.ud-members :deep(.ps-sub) {white-space:normal;line-height:1.45;font-size:13px;}
@container trip (max-width:410px) {
  .ud-members {grid-template-columns:1fr;}
  .ud-members :deep(.ps-card) {display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;gap:3px;}
  .ud-members :deep(.ps-avatar-box) {grid-column:1;grid-row:1/5;}
  .ud-members :deep(.ps-card-top) {justify-content:center;}
}
.ud-warning {color:color-mix(in srgb,var(--pc-warn) 82%,var(--vp-c-text-1));font-weight:650;}
.ud-wave .ud-warning {border-inline-start:3px solid currentColor;padding:7px 10px;background:var(--vp-c-warning-soft);border-radius:5px;}
.ud-actions {margin:12px 0;}
.ud-utilities button {min-height:38px;font-size:13px;}
.ud-reset {border-top:1px solid var(--keyline);}
.ud-supplement {margin-top:20px;color:var(--vp-c-text-2);}
.ud-supplement details {border-top:1px solid var(--keyline);padding:0 4px;}
.ud-supplement summary {color:var(--vp-c-text-1);cursor:pointer;font-weight:650;padding:13px 0;}
.ud-supplement summary::marker {color:var(--accent);}
.ud-overview li {grid-template-columns:auto minmax(0,1fr) auto;}
.ud-overview [aria-current] {background:var(--tint);color:var(--accent);}
@container dispatch (max-width:920px){
  .ud-selector {grid-template-columns:minmax(0,1fr);gap:12px;}
  .ud-caves {grid-template-columns:repeat(3,minmax(0,1fr));}
  .ud-profiles {grid-template-columns:repeat(2,minmax(0,1fr));}
}
@container dispatch (max-width:720px){
  .ud-caves {grid-template-columns:repeat(2,minmax(0,1fr));}
  .ud-profiles {grid-template-columns:minmax(0,1fr);}
  .ud-step {padding:12px;}
  .ud-scene,.ud-today {padding:14px;}
  .ud-scene svg {width:52%;height:100%;opacity:.55;mask-image:linear-gradient(90deg,transparent 20%,#000);}
  .ud-scene strong {font-size:18px;}
  .ud-routing .ud-primary {width:100%;}
  .ud-overview li {grid-template-columns:minmax(0,1fr) auto;}
  .ud-overview li span:first-of-type {grid-area:2/1/3/-1;}
}
@container dispatch (max-width:490px){
  .ud-selector {gap:16px;}
  .ud-step {padding:0;border:0;background:transparent;}
  .ud-step h3 {font-size:16px !important;}
  .ud-scene svg {width:100%;mask-image:linear-gradient(90deg,transparent 50%,#000 85%);transform:translateX(21%);opacity:.42;}
  .ud-step .ud-head {gap:4px;}
  .ud-step .ud-head h3 {flex:1;}
  .ud-step .ud-head .ud-count {white-space:nowrap;}
  .ud-step .ud-head h3 i {margin-right:6px;}
  .ud-caves {gap:7px;}
  .ud-caves button {font-size:13px;padding:9px 7px;gap:6px;align-content:start;}
  .ud-caves .ud-types {grid-column:1/-1;gap:3px;}
  .ud-types :deep(.pc-type-pill) {padding-inline:4px;}
  .ud-profiles button {padding:10px;}
  .ud-profiles .ud-yield {margin:0;}
  .ud-progress {gap:8px;}
  .ud-track {order:3;flex:1 0 100%;}
  .ud-replay :deep(.team-sim-link),.ud-replay :deep(button) {width:100%;}
}
</style>
