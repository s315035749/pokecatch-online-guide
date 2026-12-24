<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import frozenSchedule from '../../data/underground-daily-batches.json';
import UndergroundReserves from './UndergroundReserves.vue';
import UndergroundTypes from './UndergroundTypes.vue';
import { caveNames, caveTypes } from '../utils/undergroundThemes.mjs';
import UndergroundDailyAlternatives from './UndergroundDailyAlternatives.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import { dailyTripRequest } from '../utils/undergroundSimulation.mjs';
import cards from '../../data/underground-daily-alternatives.json';
import rules from '../../data/underground-party-options.json';
import { createPartyPlanner } from '../utils/undergroundAlternatives.mjs';
import review from '../../data/underground-review.json';
import { reviewedSchedule } from '../utils/undergroundProjection.mjs';
import pokemonIndex from '../../data/pokemon-index.json';
import loadouts from '../../data/underground-daily-loadouts.json';
import { pokemonSpriteUrl } from '../utils/sprite';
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
const absoluteFloor = (floor: number) => floor.toLocaleString(isEn.value ? 'en-US' : 'zh-CN', {maximumFractionDigits: 1});
const dexById = pokemonIndex as Record<string, { num: number }>;
const memberSprite = (id: number) => pokemonSpriteUrl(id, dexById[String(id)]?.num);
const localizedName = (team: Team, i: number) => pokeName(team.ids[i], isEn.value && team.namesEn?.[i] ? team.namesEn[i] : team.names[i]?.replace(/（Primo）/g, '（原始回归）').replace(/Méga/g, '超级'));
const picked = ref<string[]>([]);
const confirmed = ref(false);
const profileKey = ref<ProfileKey>(data.defaultProfile);
const currentWave = ref(0);
const waveHeading = ref<HTMLElement | null>(null);
const editStart = ref(false);
const profile = computed(() => data.profiles[profileKey.value]);
const measured = computed(() => review.profiles[profileKey.value]);
const daily = computed(() => measured.value.resources);
const ancient = review.profiles.fourWaves.teams.H;
const gems = computed(() => [daily.value.gem0, daily.value.gem1, daily.value.gem2, daily.value.gem3, daily.value.gem4].map(n => n.toFixed(2)).join(' / '));
const unionRoster = new Set(Object.values(data.profiles).flatMap(p => p.teams.flatMap(t => t.bodyIds))).size;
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
const planner = createPartyPlanner(cards,rules);
const choices = ref<Record<string,string>>({});
const showAlternatives = computed(() => planner.compatible && profileKey.value === 'allRobust' && cards.build === data.build && cards.rosterHash === review.rosterHash);
const hasAlternatives = computed(() => showAlternatives.value && Object.keys(choices.value).length > 0);
function choose(id: string, key: string) {
  if (!showAlternatives.value || !waves.value[currentWave.value]?.some(t => t.id === id)) return;
  if (day.value !== dayOf()) { editStart.value = true; return; }
  if (!key) delete choices.value[id];
  else if (planner.accepts(id,key,choices.value)) choices.value[id] = key;
}
function simulation(team: Team) {
  return showAlternatives.value
    ? dailyTripRequest(team.key, team.fromFloor, planner.current(team.id, choices.value), rules.members)
    : dailyTripRequest(team.key, team.fromFloor, team.ids, memberLoadouts);
}
function roster(team: Team) {
  if (!showAlternatives.value || !choices.value[team.id]) return team.ids.map((_,i) => localizedName(team,i));
  return planner.current(team.id,choices.value).map((code:number,i:number) => {
    if (code === team.ids[i]) return localizedName(team,i);
    const id = Math.abs(code);
    const name = pokeName(id, pokemonIndex[String(id) as keyof typeof pokemonIndex].nameZh);
    return tf('{color}·{name}', '{color} {name}', {color:code>0 ? t('异色','Shiny') : t('普通色','Regular'), name});
  });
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
      if (showAlternatives.value && route.value) choices.value = planner.restore(saved.choices, route.value.waves);
      currentWave.value = Math.min(waves.value.length, Math.max(0, Number.isInteger(saved.currentWave) ? saved.currentWave : 0));
    }
  } catch { /* storage unavailable */ }
  ready.value = true;
});
watch([picked, confirmed, profileKey, currentWave, choices], () => {
  if (!ready.value) return;
  try { localStorage.setItem(storageKey, JSON.stringify({ day: day.value, picked: picked.value, confirmed: confirmed.value, profileKey: profileKey.value, currentWave: currentWave.value, choices: choices.value })); } catch { /* optional history */ }
}, { deep: true });
function toggleTheme(key: string) {
  if (confirmed.value || currentWave.value) return;
  if (picked.value.includes(key)) picked.value = picked.value.filter(k => k !== key);
  else if (picked.value.length < data.limits.slots) picked.value = [...picked.value, key];
}
function selectProfile(key: ProfileKey) {
  if (!confirmed.value) profileKey.value = key;
}
function focusWave() {
  nextTick(() => waveHeading.value?.focus());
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
  focusWave();
}
function resetStart() {
  choices.value = {};
  confirmed.value = false;
  picked.value = [];
  currentWave.value = 0;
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
      <div class="ud-head">
        <h3>{{ t('选出游戏首屏的 4 个洞', 'Select the four caves on your first screen') }}</h3>
        <span class="ud-count" aria-live="polite">{{ picked.length }} / {{ data.limits.slots }}</span>
      </div>
      <p>{{ tf('按洞名选，顺序不限。需 {slots} 坑全空、今日还剩 {n} 趟，满配 Lv.{level} R{rank}，从 F{floor} 出发。', 'Pick in any order. Requires {slots} idle bays, {n} trips left today and maxed Lv.{level} R{rank} teams starting at F{floor}.', { level: loadouts.level, rank: loadouts.rank, floor: data.limits.fromFloor, slots: data.limits.slots, n: data.limits.maxTrips }) }}</p>
      <div class="ud-caves" role="group" :aria-label="t('首屏洞窟', 'First-screen caves')">
        <button v-for="key in data.themeKeys" :key="key" type="button" :aria-pressed="picked.includes(key)" :class="{ 'ud-selected': picked.includes(key) }" :disabled="!picked.includes(key) && picked.length === data.limits.slots" @click="toggleTheme(key)">
          <span><span aria-hidden="true">{{ picked.includes(key) ? '✓' : '○' }}</span> {{ themeName(key) }}</span>
          <span class="ud-types"><UndergroundTypes :types="caveTypes[key]" /></span>
        </button>
      </div>
      <div class="ud-head">
        <strong>{{ t('选择派队方案', 'Choose a dispatch plan') }}</strong>
        <span>{{ picked.length===data.limits.slots ? t('已按所选洞窟更新波数和预计耗时','Waves and duration updated for these caves') : t('选齐后按首屏洞窟估算耗时','Select all four caves for opening-specific times') }}</span>
      </div>
      <div class="ud-profiles" role="group" :aria-label="t('派队方案', 'Dispatch profile')">
        <button v-for="key in (['allRobust', 'fourWaves'] as const)" :key="key" type="button" :aria-pressed="profileKey === key" :class="{ 'ud-selected': profileKey === key }" @click="selectProfile(key)">
          <strong>{{ key === 'allRobust' ? tf('收益优先 · {w} 波', 'Higher yield · {w} waves', { w: waveRange(key) }) : tf('省时 · {w} 波', 'Faster · {w} waves', { w: waveRange(key) }) }}</strong>
          <span>{{ minutes(openingFor(key)?.holdoutWallMin ?? data.profiles[key].holdout.meanWallMin) }}</span>
          <span>{{ tf('真碎片 {s} · 含晶洞共 {n} 碎片等值', 'Shards {s} · {n} shard value incl. geodes', { s: review.profiles[key].resources.shards.toFixed(2), n: num(data.profiles[key].holdout.meanEq) }) }}</span>
        </button>
      </div>
      <p class="ud-rule">{{ tf('原配全天均值 · 每套 {n} 组样本 · v{v}。计时按整波自然结束，未计手动操作和离线等待。','Original daily averages · {n} samples per plan · v{v}. Times include natural finishes, excluding manual delays and time away.',{n:data.comparison.pairs,v:data.gameVersion}) }}</p>
      <div class="ud-actions">
        <button class="ud-primary" type="button" :disabled="picked.length !== data.limits.slots" @click="confirmStart">{{ t('查看第 1 波怎么派', 'Show wave 1') }}</button>
        <small v-if="picked.length < data.limits.slots">{{ tf('还需选 {n} 个洞', 'Select {n} more', { n: data.limits.slots - picked.length }) }}</small>
      </div>
    </div>

    <div v-if="route && waves.length" class="ud-result">
      <div class="ud-head ud-progress">
        <strong>{{ profileKey === 'allRobust' ? t('收益优先', 'Higher yield') : t('省时方案', 'Faster plan') }}</strong>
        <span aria-live="polite">{{ tf('已领 {r}/{n} 趟 · 共 {w} 波', '{r}/{n} trips collected · {w} waves', { r: recorded, n: data.limits.maxTrips, w: waves.length }) }}</span>
      </div>
      <div class="ud-track" aria-hidden="true">
        <span v-for="(wave, i) in waves" :key="i" :style="{ flexGrow: wave.length }"
          :class="{ recorded: i < currentWave, current: i === currentWave }" />
      </div>
      <div v-if="currentWave < waves.length" class="ud-wave" :key="currentWave">
        <div class="ud-head">
          <h3 ref="waveHeading" tabindex="-1">{{ tf('现在派 · 第 {n} 波', 'Dispatch now · wave {n}', { n: currentWave + 1 }) }}</h3>
          <span class="ud-count">{{ tf('满配 Lv.{level} R{rank} · 本波 {n} 趟', 'Maxed Lv.{level} R{rank} · Trips this wave {n}', { level: loadouts.level, rank: loadouts.rank, n: waves[currentWave].length }) }}</span>
        </div>
        <p class="ud-rule">{{ t('找齐本波洞窟再派，等整波自然结束后一起领取。按编号编队，每场由游戏自动选人。','Match every cave in this wave, then collect together once all teams finish. Use the numbered slots. The game picks each fighter automatically.') }}</p>
        <p v-if="showAlternatives" class="ud-rule">{{ t('缺异色传说可换同形态普通色。调整自动保存，已用个体会从其他队排除。','Missing a Shiny Legendary? Use its regular form in the same slot. Changes are saved here, reserving the member for this team.') }}</p>
        <div class="ud-team-grid" :class="{ 'ud-expanded': showAlternatives }">
          <article v-for="team in waves[currentWave]" :key="team.id" class="ud-team" :aria-labelledby="showAlternatives ? 'ud-team-'+team.id : undefined">
            <h4 :id="'ud-team-'+team.id">
              <span>{{ themeName(team.key) }}</span>
              <span class="ud-types"><UndergroundTypes :types="caveTypes[team.key]" /></span>
              <small>{{ tf('{id} 队 · F{f} 起', 'Team {id} · From F{f}', { id:team.id, f:team.fromFloor }) }}</small>
            </h4>
            <UndergroundDailyAlternatives v-if="showAlternatives" :team-id="team.id" :from-floor="team.fromFloor" :selections="choices" @choose="choose(team.id,$event)" />
            <template v-else>
              <p class="ud-team-floor">{{ tf('预计通过 {n} 层 · 平均通关至 F{f} · {time}', 'Est. {n} floors cleared · Avg. last cleared F{f} · {time}', { n:absoluteFloor(team.holdout.meanFloor-team.fromFloor+1), f:absoluteFloor(team.holdout.meanFloor), time:minutes(team.holdout.meanMin) }) }}<br>
                {{ tf('约 {v} 碎片等值 · 模拟 {r} 场','Est. shard value {v} · {r} simulations',{v:num(team.holdout.meanEq),r:team.holdout.runs}) }}</p>
              <ol class="ud-members" :aria-label="t('编队顺序', 'Team slots')">
                <li v-for="(id, i) in team.ids" :key="id"><span class="ud-order" aria-hidden="true">{{ i + 1 }}</span>
                  <img class="ud-member-sprite" :src="memberSprite(id)" alt="" width="46" height="46" decoding="async">
                  <div class="ud-member-info">
                    <strong>{{ localizedName(team, i) }}</strong>
                    <span v-if="memberLoadouts[id]" class="ud-build">
                      <span :class="{ 'ud-shiny': memberLoadouts[id].shiny }">{{ memberLoadouts[id].shiny ? t('异色', 'Shiny') : t('普通色', 'Standard') }}</span>
                      <span>{{ memberLoadouts[id].flavor ? tf('{flavor} +20%', '{flavor} +20%', { flavor: trFlavor(memberLoadouts[id].flavor ?? '') }) : t('无口味', 'No flavor') }}</span>
                      <span v-if="memberLoadouts[id].hate">{{ tf('厌恶{flavor}', 'Dislikes {flavor}', { flavor: trFlavor(memberLoadouts[id].hate ?? '') }) }}</span>
                    </span>
                  </div>
                </li>
              </ol>
            </template>
            <div class="ud-replay"><TeamSimulationLink :request="simulation(team)" /></div>
          </article>
        </div>
        <p class="ud-warning" role="note">{{ t('缺洞先别派。少派一队就结算，会改变下一波的洞窟，可能凑不满 10 趟。', 'Missing a cave? Wait. Collecting a partial wave can change the next caves and leave you short of ten trips.') }}</p>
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

    <div class="ud-supplement">
      <UndergroundReserves v-if="profileKey === 'allRobust'" />
      <details v-if="route && waves.length">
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
      <details>
        <summary>{{ t('提前备队：10 队、30 只', 'Prepare all ten teams: 30 Pokémon') }}</summary>
        <ul>
          <li v-for="team in profile.teams" :key="team.id" class="ud-prep">
            <span><strong>{{ team.id }} · {{ themeName(team.key) }}</strong>：{{ roster(team).join(isEn ? ', ' : '、') }}</span>
            <TeamSimulationLink :request="simulation(team)" />
          </li>
        </ul>
        <p v-if="hasAlternatives">{{ t('名单已包含今天的配队调整。没有标注颜色的成员均为异色。', 'Includes today’s substitutes. Members without a color label are Shiny.') }}</p>
        <p v-else>{{ tf('每套只需 30 只，跨日两套换着用则共备 {n} 只。队号不能跨方案混用。', 'Either plan needs 30 Pokémon; prepare {n} to switch plans on different days. Team letters don’t carry over.', { n: unionRoster }) }}</p>
      </details>
      <details>
        <summary>{{ t('每日资源与远古洞窟变化', 'Daily resources and Ancient Cavern changes') }}</summary>
        <p v-if="hasAlternatives" class="ud-warning">{{ t('以下每日资源按原配估算，未计入调整。','Daily resources below use the original teams, without substitutions.') }}</p>
        <p>{{ tf('所选方案每天 10 趟，预计直接获得 {s} 碎片。宝石按 0 至 4 阶依次为 {g} 颗。', 'Over 10 trips, the selected plan yields {s} actual shards and {g} gems (tiers 0 to 4) per day on average.', { s: daily.shards.toFixed(2), g: gems }) }}</p>
        <p>{{ tf('另有神奇糖果 {c} 颗、经验糖果合计 {x} 经验、金币 {m}、化石 {f} 个。', 'Also: {c} Rare Candies, {x} XP from Exp. Candies, {m} coins and {f} fossils.', { c: daily.rareCandy.toFixed(2), x: num(daily.xp), m: num(daily.money), f: daily.fossil.toFixed(2) }) }}</p>
        <p>{{ t('按全区、超级进化和石板掉落已开放估算。碎片等值包含宝石，至尊宝石按配置参考价 5,000 折算，柜台暂不出售。', 'Assumes all regions, Mega Evolution and plate drops are unlocked. Shard value includes gems. Supreme Gems count as 5,000 each for comparison and are unavailable at the counter.') }}</p>
        <ul>
          <li v-for="(r, key) in measured.byTheme" :key="key">{{ themeName(String(key)) }} · {{ tf('{s} 碎片，合计 {v} 碎片等值', '{s} actual shards, {v} shard equivalents in total', { s: r.shards.toFixed(2), v: num(r.eq) }) }}</li>
        </ul>
        <p>{{ t('远古洞窟新增妖精属性，与龙、格斗并列。全区解锁后，野怪从 37 种增至 53 种，守卫从 5 种增至 6 种，新增波克基斯。收益优先不派远古。', 'Fairy joins Dragon and Fighting in Ancient Cavern. With all regions unlocked, the wild pool grows from 37 to 53 and the guard pool from 5 to 6, adding Togekiss. The higher-yield plan skips this cave.') }}</p>
        <p>{{ tf('省时方案保留 H 队，从 150 层出发，平均到达 {f} 层，{n}/{r} 次到达 300 层。', 'The faster plan keeps team H. From 150F it averaged {f}F and reached 300F in {n}/{r} runs.', { f: ancient.meanFloor, n: ancient.hits300, r: ancient.runs }) }}</p>
        <p>{{ t('17 种石板都可抽时，远古洞窟抽到石板后有 4/26 的概率是妖精石板。已持有、已转形或在途的石板不再参与抽取。石板权重不影响宝石属性。', 'When all 17 plates are eligible, a plate drawn in Ancient Cavern has a 4/26 chance to be the Fairy Plate. Owned, converted and in-transit plates are excluded. Plate weights do not affect gem types.') }}</p>
      </details>
      <details>
        <summary>{{ t('两案收益差与耗时估算', 'Yield difference and timing') }}</summary>
        <p>{{ tf('原配全天收益优先比省时方案平均多 {d} 碎片等值，共 {n} 对样本。', 'The original higher-yield plan averaged {d} more in shard value across {n} paired samples.', { n:data.comparison.pairs, d:num(data.comparison.meanDelta) }) }}</p>
        <p>{{ t('每波按最慢一队计时。选齐洞窟前，耗时取所有首屏的平均值。选齐后，按当前首屏的波次估算。', 'The slowest team sets each wave’s duration. Times average all openings until you choose four caves, then use that opening’s schedule.') }}</p>
        <p v-if="profile.holdout.scenarioCount != null && profile.holdout.atOrOver24h != null">{{ tf('自然结束模拟中，{n} 个首屏×样本组合有 {k} 个达到或超过 24 小时。实际能用多久，还取决于离巴黎重置有多久。', 'In {n} natural-finish opening and sample combinations, {k} reached or exceeded 24 hours. Actual time available also depends on how soon the Paris reset occurs.', { n: profile.holdout.scenarioCount, k: profile.holdout.atOrOver24h }) }}</p>
      </details>
      <details>
        <summary>{{ t('临近巴黎午夜时，如何安排召回和领取', 'Recall and collection before the Paris reset') }}</summary>
        <p>{{ tf('必须卡点时：取巴黎午夜和今日首发后 24 小时中较早的时刻，再提前 {reserve} 分钟作为完成线。每波从首发时重新计算：剩余分钟 ÷ 剩余波数（含当前波，向下取整），再减 {claim} 分钟，就是本波从首发起的应急等待时长。', 'For a strict deadline, use the earlier of Paris midnight and 24 hours after today’s first dispatch, then reserve {reserve} minutes. At the start of each wave, divide whole remaining minutes by the number of waves left, including this one. Round down and subtract {claim} minutes for collection to find this wave’s emergency wait time.', { reserve: data.limits.endMarginMin, claim: data.limits.claimMin }) }}</p>
        <p>{{ tf('本波须在 {launch} 分钟内派齐；等到应急时刻仍未结束的队才召回，{claim} 分钟内领完。如果每波分不到至少 {min} 分钟，就不要指望打满十趟。', 'Dispatch the whole wave within {launch} minute. At the emergency cutoff, recall only unfinished trips and collect within {claim} minutes. If there are fewer than {min} minutes per remaining wave, don’t count on completing ten trips.', { launch: data.limits.launchMin, claim: data.limits.claimMin, min: data.limits.launchMin + data.limits.claimMin + 1 }) }}</p>
      </details>
      <details>
        <summary>{{ t('满配条件、版本和估算方法', 'Build requirements, version and estimates') }}</summary>
        <p>{{ t('预计通过层数包含起层，通关层为绝对楼层。队伍卡按当前组合单独估算，换人后全天估算仍按原配。满配计入满地区异色图鉴加成。', 'Floors cleared include the starting floor. The last cleared floor is absolute. Team cards reflect the selected lineup. Daily estimates keep the original teams and full regional Shiny Dex bonuses.') }}</p>
        <p>{{ tf('适用 v{v} · {b}：已解锁 150 层起点，满配 R5。24 小时从现在算，并不等于今天剩余时间；如果离巴黎午夜更近，按离重置剩余的时间留足余量。页面手动记进度，不读取存档。', 'Applies to v{v} · {b}, with 150F unlocked and maxed R5 teams. Twenty-four hours is not necessarily time left today; if Paris midnight comes sooner, use that earlier deadline and leave a buffer. This page tracks manually; it does not read your save.', { v: data.gameVersion, b: data.build }) }}</p>
        <p>{{ t('按洞名找槽，不按槽号。没派的槽不影响本波。晶洞按参考价折算；石板集齐后仍占权重、可能空抽。收益不是实领碎片；最优仅限已测候选。', 'Match by cave, not slot number. Unused slots do not matter. Geodes use reference values; completed Plates retain draw weight and can yield nothing. Estimates are not actual shards. Optimality is limited to tested candidates.') }}</p>
      </details>
    </div>
  </section>
</template>

<style scoped>
.ud-routing {
  container: dispatch / inline-size;
  min-width: 0;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.ud-routing h3, .ud-routing h4 { margin: 0 !important; color: var(--vp-c-text-1); font-size: 17px !important; line-height: 1.4; }
.ud-routing h3 { scroll-margin-top: 128px; }
.ud-routing p { margin: 8px 0; line-height: 1.6; }
.ud-head, .ud-actions, .ud-team h4, .ud-build { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
.ud-head, .ud-team h4 { justify-content: space-between; }
.ud-head span, .ud-team h4 small, .ud-build, .ud-actions small, .ud-profiles span { font-size: 13px; color: var(--vp-c-text-2); }
.ud-head .ud-count, .ud-build .ud-shiny, .ud-progress strong { color: var(--accent); font-weight: 700; }
.ud-routing button {
  padding: 8px 12px;
  min-height: 42px;
  border: 1px solid var(--keyline);
  border-radius: 5px;
  background: var(--pc-surface);
  line-height: 1.4;
  cursor: pointer;
}
.ud-routing :is(button,summary):focus-visible { outline:3px solid var(--accent); outline-offset:2px; }
.ud-routing button:hover:not(:disabled) { border-color: var(--accent); }
.ud-routing .ud-selected { background: var(--tint); border-color: var(--accent); color: var(--accent); font-weight: 700; box-shadow: inset 0 -3px var(--accent); }
.ud-routing .ud-primary { background: var(--ink); color: white; box-shadow: inset 0 -3px var(--stamp); border-color: var(--ink); font-weight: 700; }
.ud-routing button:disabled { opacity: .55; cursor: not-allowed; }
.ud-caves, .ud-profiles, .ud-team-grid { display: grid; gap: 8px; margin: 12px 0 18px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ud-caves { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ud-caves button, .ud-types { display:flex; align-items:center; justify-content:center; flex-wrap:wrap; gap:5px 10px; }
.ud-types { gap:3px; }
.ud-types :deep(.pc-type-pill) { font-size:12px; padding:2px 5px; }
.ud-profiles button { display: grid; align-content: start; gap: 2px; text-align: left; padding-block: 12px; }
.ud-profiles span { font-weight: 500; }
.ud-progress { border-bottom: 1px dashed var(--keyline); padding-bottom: 6px; }
.ud-track { display: flex; gap: 4px; margin: 8px 0 16px; }
.ud-track span { flex-basis: 0; height: 7px; background: var(--keyline); }
.ud-track .recorded { background: var(--accent); }
.ud-track .current { background: var(--tint); box-shadow: inset 0 0 0 2px var(--accent); }
.ud-rule { color: var(--vp-c-text-2); }
.ud-team-grid { gap: 14px 18px; }
.ud-expanded { align-items:start; gap:20px; grid-template-columns:repeat(auto-fit,minmax(min(100%,470px),1fr)); }
.ud-expanded .ud-team {
  min-width:0;
  border:1px solid var(--keyline);
  border-radius:10px;
  background:var(--pc-surface);
}
.ud-expanded .ud-team h4 {
  padding:10px 12px;
  border-radius:9px 9px 0 0;
  border-bottom:1px solid var(--keyline);
}
.ud-team:only-child { grid-column: 1 / -1; }
.ud-team h4 { background: var(--tint); padding: 8px 10px; border-left: 4px solid var(--accent); color: var(--accent); }
.ud-team-floor { padding-inline: 8px; }
.ud-replay { padding: 8px 10px 12px; }
.ud-prep { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:4px 12px; padding-block:4px; }
.ud-team .ud-members, .ud-overview { margin: 6px 0; padding: 0; list-style: none; }
.ud-members li, .ud-overview li { display: grid; align-items: center; gap: 8px; margin: 0; line-height: 1.45; padding: 6px 4px; border-bottom: 1px dashed var(--keyline); }
.ud-members li { grid-template-columns: 1.4rem 46px minmax(0, 1fr); }
.ud-member-sprite { width: 46px; height: 46px; object-fit: contain; image-rendering: pixelated; }
.ud-order { color: white; font-size: 13px; font-weight: 800; background: var(--ink); border-radius: 3px; text-align: center; }
.ud-build { gap: 2px 8px; }
.ud-warning { color: var(--pc-warn); font-weight: 650; }
.ud-actions { margin: 12px 0; }
.ud-utilities button { min-height: 38px; font-size: 13px; }
.ud-reset { border-top: 1px solid var(--keyline); }
.ud-supplement { margin-top: 18px; color: var(--vp-c-text-2); }
.ud-supplement details { border-top: 1px solid var(--keyline); padding: 10px 4px; }
.ud-supplement summary { color: var(--vp-c-text-1); cursor: pointer; font-weight: 650; }
.ud-supplement summary::marker { color: var(--accent); }
.ud-supplement ul { padding-inline-start: 18px; }
.ud-overview li { grid-template-columns: auto minmax(0, 1fr) auto; }
.ud-overview [aria-current] { background: var(--tint); color: var(--accent); }
@container dispatch (max-width: 620px) {
  .ud-caves { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ud-team-grid { grid-template-columns: 1fr; }
  .ud-caves button { padding-inline: 5px; }
  .ud-routing .ud-primary { width: 100%; }
  .ud-overview li { grid-template-columns: minmax(0, 1fr) auto; }
  .ud-overview li span:first-of-type { grid-area: 2 / 1 / 3 / -1; }
}
@container dispatch (max-width: 330px) {
  .ud-profiles { grid-template-columns: 1fr; }
}
</style>
