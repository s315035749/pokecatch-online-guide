<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import farmingData from '../../data/farming.json';
import { farmingTab, syncFarmingTabFromUrl } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import PokemonSlot from './PokemonSlot.vue';

const { t, tf, isEn, pokeName } = useLocale();
const activeTab = farmingTab;
const urlSynced = ref(false);

function handlePopState() {
  syncFarmingTabFromUrl();
}

onMounted(() => {
  syncFarmingTabFromUrl();
  urlSynced.value = true;
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', handlePopState);
  }
});

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', handlePopState);
  }
});

watch(activeTab, (tab) => {
  if (!urlSynced.value || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (tab === 'exp') {
    url.searchParams.delete('tab');
  } else {
    url.searchParams.set('tab', tab);
  }
  if (url.hash === '#exp' || url.hash === '#gold' || url.hash === '#belue' || url.hash === '#soul') {
    url.hash = '';
  }
  const next = url.pathname + url.search + url.hash;
  if (next !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(window.history.state, '', next);
  }
});

const rates = farmingData.farmingBench;
const spiritomb = rates.spiritomb;
const spiritombGhosts = spiritomb.requiredGhostIds.map((id, idx) => ({
  id,
  nameZh: spiritomb.requiredGhostNamesZh[idx] ?? `#${id}`,
}));
const belueMapCount = computed(() => new Set(farmingData.belueBerryBench.map((row) => row.chapter)).size);
const night = `${String(spiritomb.nightFromHour).padStart(2, '0')}:00–${String(spiritomb.nightEndHour - 1).padStart(2, '0')}:59`;

const terms: Record<string, string> = {
  '关都': 'Kanto', '城都': 'Johto', '丰缘': 'Hoenn', '神奥': 'Sinnoh', '合众': 'Unova', '卡洛斯': 'Kalos',
  '巨人洞窟': 'Giant Chasm', '夜·黑色市': 'night, Black City', '昼·白森林': 'day, White Forest',
  '传说徽章': 'Legend Badge', '双龙道馆': 'Opelucid Gym', '冠军之路': 'Victory Road', '联盟': ' League',
  '连战': 'battles', '银河队基地': 'Galactic HQ', '白银山': 'Mt. Silver', '打败联盟后': 'Post-League',
  '严酷山': 'Stark Mountain', '森林徽章': 'Forest Badge', '铺石徽章': 'Cobble Badge', '矿山徽章': 'Mine Badge',
  '毁坏的世界': 'Distortion World', '遗迹徽章': 'Relic Badge', '冰河徽章': 'Icicle Badge',
  '森之洋馆': 'Old Chateau', '百代森林': 'Eterna Forest', '山谷发电厂': 'Valley Windworks', '迷失塔': 'Lost Tower',
  '含灵魂之塔': 'includes Hallowed Tower', '白天最高': 'best by day', '仅夜间出幽灵': ' has Ghosts only at night',
  '夜间诅咒娃娃': 'Banette at night', '可兼刷靛莓果': 'also yields Belue Berries', '北': 'north',
  '送行之泉': 'Sendoff Spring', '场野生': 'wild battles', '互动广场': 'Amity Square', '睿智湖畔': 'Acuity Lakefront',
  '睿智湖': 'Lake Acuity', '昼': 'day', '夜': 'night', '综合收益': 'Mixed rewards', '兼顾刷金币': 'Extra gold',
  '单带 5 只': 'One carry, five trainees', '联盟带练': 'League training', '离线带练': 'Offline training',
  'V 阶满口味': 'Rank 5, max taste', '满口味': 'max taste', '离线': 'Offline', '直钱': 'gold',
};
const termPattern = new RegExp(Object.keys(terms).sort((a, b) => b.length - a.length).join('|'), 'g');
function local(value: string) {
  if (!isEn.value) return value;
  return value.replace(/([\d,]+) 万/g, (_, amount: string) => `${(Number(amount.replace(/,/g, '')) * 10000).toLocaleString('en-US')}`).replace(/ 颗/g, '').replace(/(\d+)号道路/g, 'Route $1')
    .replace(termPattern, key => terms[key]).replace(/（/g, ' (').replace(/）/g, ')').replace(/·/g, ' · ');
}

const expCards = computed(() => farmingData.endgameXCarryY.map(row => {
  const hasDefeats = row.wipeRisk.some(({ defeats }) => defeats > 0) || row.offlineDefeats > 0;
  const hasSkips = row.wipeRisk.some(({ skips }) => skips > 0);
  return {
    ...row,
    stable: !hasDefeats && !hasSkips,
    stabilityLabel: hasDefeats
      ? (hasSkips ? t('有败退和跳过', 'Losses and skips') : t('有败退', 'Losses'))
      : hasSkips ? t('有首领跳过', 'Boss skips') : t('稳定', 'Stable'),
  };
}));

const titles = computed(() => ({
  exp: t('带练地图与每小时收益', 'Training rewards per hour'), gold: t('六人队每小时金币', 'Gold per hour with a full team'),
  belue: t('靛莓果产出', 'Belue Berry yields'), soul: t('神奥花岩怪灵魂', 'Spiritomb souls in Sinnoh'),
}));
const columns = computed(() => {
  if (activeTab.value === 'gold') return [t('在线直钱', 'Online, direct'), t('在线含卖', 'Online, incl. sales'), t('离线直钱', 'Offline, direct'), t('离线含卖', 'Offline, incl. sales')];
  if (activeTab.value === 'belue') return [t('在线 /h', 'Online /h'), t('离线 /h', 'Offline /h'), t('离线 8 小时期望', 'Expected in 8h offline')];
  return [t('在线 /h', 'Online /h'), tf('集齐 {n} 颗用时', 'Time to {n}', { n: spiritomb.need }), t('离线 /h', 'Offline /h'), t('离线 8 小时', 'Offline, 8h')];
});
const rows = computed(() => {
  if (activeTab.value === 'gold') return farmingData.pureMoneyBench.map(row => ({
    map: row.map, sub: local(row.tier), detail: '', values: [row.onlineDirect, row.onlineWithSell, row.offlineDirect, row.offlineWithSell],
  }));
  if (activeTab.value === 'belue') return farmingData.belueBerryBench.map(row => ({
    map: row.map, sub: `${local(row.tier)} · ${row.towns} ${t('城镇', 'towns')}`,
    detail: 'safariNote' in row && row.safariNote ? t(row.safariNote, 'Friend Safari: daily wild encounters are limited to one type. Estimate averaged across 18 types.') : '',
    values: [row.onlineBelue, row.offlineBelue, row.offline8h],
  }));
  return farmingData.spiritombSoulsBench.map((row, index) => ({
    map: row.map, sub: index === 0 ? t('首选', 'First choice') : index === 1 ? t('兼触发花岩怪', 'Also triggers Spiritomb') : '',
    detail: `${local(row.ghostNote)} · ${row.steps} ${t('步/局', 'steps/run')} · ${local(row.soulsPerClear)} ${t('/局', 'souls/run')}`,
    values: [row.onlineSouls, row.hoursTo108, row.offlineSouls, row.offline8h],
  }));
});
const berryTips: Record<string, [string, string]> = {
  '培育屋异色率翻倍': ['Breeding', 'Feed Ditto to double the next egg’s shiny chance: 1/16 to 1/8 with a shiny parent or 1/512 to 1/256 otherwise. Store up to 4. Each sells for 10,000 gold.'],
  '为何卡 120 秒更快': ['Town cooldown', 'Town events are at least 120 seconds apart. Short runs may miss an event. At #84 at night (650 ms), Rank 0 averages 128.3 s/run and 1.89/h; max-taste Rank 5 averages 85.6 s/run and 1.69/h.'],
  '对战塔商店兑换': ['Battle Tower', 'Unlock Unova and reach floor 75 to exchange 250 BP for one berry.'],
  '游戏城弹珠台': ['Game Corner pinball', 'After unlocking Unova, the tier 4 ultra-rare hole includes Belue Berry with a weight of 2.5.'],
};
</script>

<template>
  <div class="farm-wrap">
    <div class="pc-section-title">{{ titles[activeTab] }}</div>
    <div v-if="activeTab === 'soul'" class="condition">
      <PokemonSlot :id="spiritomb.id" :name="pokeName(spiritomb.id, '花岩怪')" :caption="t('#52 夜', '#52 night')" variant="avatar" size="md" highlight />
      <div>
        <strong>{{ tf('先收服 {n} 种幽灵，再刷 #50 森林徽章。', 'Catch all {n} required Ghost types, then farm #50 Forest Badge.', { n: spiritombGhosts.length }) }}</strong>
        {{ tf('集齐 {n} 颗后，夜间（{night}）经过 #52 灵魂之塔，触发 Lv.30 花岩怪。', 'With {n} souls, pass Hallowed Tower in #52 at night ({night}) to encounter Lv.30 Spiritomb.', { n: spiritomb.need, night }) }}
        <details><summary>{{ t('前置图鉴', 'Required Pokédex entries') }}</summary>
          <div class="lineup"><PokemonSlot v-for="g in spiritombGhosts" :key="g.id" :id="g.id" :name="pokeName(g.id, g.nameZh)" variant="avatar" size="sm" /></div>
        </details>
      </div>
    </div>
    <div v-else-if="activeTab === 'belue'" class="condition">
      <div>
        <strong>{{ t('集齐本区 8 枚徽章并解锁雾莲果。', 'Earn all 8 regional badges and unlock Watmel Berry.') }}</strong>
        {{ tf('这 {n} 张地图的城镇事件有约 {p}% 的概率掉落靛莓果。普通宝箱不掉落。', 'Town events on these {n} maps have about a {p}% chance to drop a Belue Berry. Regular chests do not.', { n: belueMapCount, p: (rates.belueChance * 100).toFixed(2) }) }}
      </div>
    </div>
    <details v-else-if="activeTab === 'gold'" class="pc-details">
      <summary>{{ t('队伍顺序与口味', 'Team order and taste') }}</summary>
      <p>{{ t('超梦、阿尔宙斯、焰白酋雷姆、烈空坐、盖欧卡、固拉多。', 'Mewtwo, Arceus, White Kyurem, Rayquaza, Kyogre, Groudon.') }}</p>
      {{ tf('满口味 {n} 点。烈空坐和固拉多加物攻、减特攻，其余主力相反。', 'Max taste: {n}. Raise Atk and lower Sp. Atk for Rayquaza and Groudon. Reverse this for the others.', { n: farmingData.mechanics.tasteMax }) }}
    </details>
    <div class="legend">{{ t('在线数据依次为开动画 / 关动画。', 'Online figures show animations on / off.') }}</div>

    <template v-if="activeTab === 'exp'">
      <article v-for="c in expCards" :key="c.id" class="training" :class="{ featured: c.featured }">
        <div>
          <strong>{{ local(c.map) }}</strong>
          <div class="meta">{{ local(c.role) }} · {{ tf('带 {n} 只', '{n} trainees', { n: c.traineeCount }) }} · <span :class="c.stable ? 'stable' : 'risk'">{{ c.stabilityLabel }}</span></div>
          <div v-if="c.id === 'giant-chasm'" class="risk">{{ t('先击败阿戴克。首次获胜前，战败会回到起点，不能跳过首领。', 'Defeat Alder first. Before your first win, a loss restarts the run instead of skipping the boss.') }}</div>
          <div class="lineup">
            <PokemonSlot v-for="(id, idx) in c.carryIds" :key="id" :id="id" :name="pokeName(id, c.carryNamesZh[idx].replace(/^酋雷姆[（(](焰白酋雷姆|暗黑酋雷姆)[）)]$/, '$1'))" :caption="local(c.carryCaption)" variant="avatar" size="md" />
          </div>
        </div>
        <div>
          <div class="metric"><span>{{ t('单只经验', 'XP per trainee') }}</span><strong>{{ local(c.onlineXpPerY) }}</strong></div>
          <div v-if="c.onlineXpWithCandy" class="metric meta"><span>{{ t('含均分糖果', 'With shared candy') }}</span>{{ local(c.onlineXpWithCandy) }}</div>
          <div class="metric"><span>{{ t('金币含卖', 'Gold incl. sales') }}</span><b>{{ local(c.onlineMoney) }}</b></div>
          <div class="metric meta"><span>{{ t('战斗直钱', 'Battle gold') }}</span>{{ local(c.onlineDirect) }}</div>
          <div class="metric"><span>{{ t('靛莓果', 'Belue Berries') }}</span>{{ local(c.belueOnline) }}</div>
          <div class="meta">{{ t('离线', 'Offline') }} {{ local(c.offlineSummary) }}<template v-if="c.belueOffline"> · {{ t('靛莓果', 'Belue') }} {{ local(c.belueOffline) }}</template></div>
          <details v-if="!c.stable">
            <summary>{{ t('败退与首领跳过记录', 'Losses and boss skips') }}</summary>
            <div v-for="(risk, i) in c.wipeRisk" :key="i">{{ i === 0 ? t('开动画', 'On') : t('关动画', 'Off') }} · {{ tf('{attempts} 局，败退 {defeats}，跳过 {skips}', '{attempts} runs, {defeats} losses, {skips} skips', risk) }}</div>
            {{ tf('离线败退 {n} 次', 'Offline losses: {n}', { n: c.offlineDefeats }) }}
          </details>
        </div>
      </article>
    </template>
    <table v-else :key="activeTab" class="pc-table yields">
      <thead><tr><th scope="col">{{ t('地图与条件', 'Map and conditions') }}</th><th v-for="col in columns" :key="col" scope="col">{{ col }}</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="`${row.map}-${row.sub}`">
          <td>
            <strong>{{ local(row.map) }}</strong><div v-if="row.sub" class="meta">{{ row.sub }}</div>
            <details v-if="row.detail"><summary>{{ activeTab === 'soul' ? t('幽灵分布与单局收益', 'Ghosts and yield per run') : t('狩猎场估算', 'Safari estimate') }}</summary>{{ row.detail }}</details>
          </td>
          <td v-for="(value, i) in row.values" :key="i" :data-label="columns[i]" :class="{ main: activeTab === 'gold' ? i % 2 === 1 : i === 0 || i === 1 && activeTab === 'soul' || i === 2 && activeTab === 'belue' }">{{ local(value) }}</td>
        </tr>
      </tbody>
    </table>
    <details v-if="activeTab === 'belue'" class="pc-details">
      <summary>{{ t('城镇掉率、靛莓果用途与其他来源', 'Town drops, uses and other sources') }}</summary>
      <p>{{ tf('#84 的 3 个城镇都触发时，至少掉 1 颗的概率约为 {p}%。', 'If all 3 towns trigger in #84, the chance of at least one berry is about {p}%.', { p: (rates.belueAnyChasm * 100).toFixed(2) }) }}</p>
      <p v-for="tip in farmingData.belueBerryTips" :key="tip.title"><strong>{{ t(tip.title, berryTips[tip.title]?.[0] ?? tip.title) }}</strong> {{ t(tip.desc, berryTips[tip.title]?.[1] ?? tip.desc) }}</p>
    </details>
    <details v-if="activeTab === 'soul'" class="pc-details">
      <summary>{{ t('灵魂掉率与幽灵分布', 'Soul drop rates and Ghost locations') }}</summary>
      <p>{{ tf('只打神奥主线野生幽灵才掉灵魂，在线掉率 {p}%，离线 {q}%。集齐 {n} 颗或捕获花岩怪后停止掉落。', 'Only wild Ghosts in the Sinnoh story drop souls: {p}% online, {q}% offline. Drops stop at {n} souls or after catching Spiritomb.', { p: Math.round(spiritomb.rate * 100), q: Math.round(spiritomb.offlineRate * 100), n: spiritomb.need }) }}</p>
      <p>{{ t('按设备时间判断昼夜。#50 昼夜都最快。#54、#66、#51 白天没有幽灵。神奥 #49、#53、#55、#57、#59、#60、#61 至 #65 全天没有野生幽灵。', 'Night follows device time. #50 is fastest day and night. #54, #66 and #51 have no daytime Ghosts. Sinnoh #49, #53, #55, #57, #59, #60 and #61 to #65 have no wild Ghosts at any time.') }}</p>
    </details>
    <details class="pc-details">
      <summary>{{ t('挂机设置与离线上限', 'Farming settings and offline limits') }}</summary>
      <ul>
        <li>{{ t('开启 3× 速度，关闭特效动画。离线每次捕捉多用 4.5 秒，每次结算每只最多升 12 级。', 'Use 3× speed and disable effects. Offline catches take 4.5 seconds longer. Each Pokémon can gain up to 12 levels per offline session.') }}</li>
        <li>{{ t('兰萨果使直钱 ×1.25，凰梨果使战斗经验 ×1.25。可同时生效，各最多 8 小时。', 'Lansat Berry multiplies battle gold by 1.25 and Pinap Berry multiplies battle XP by 1.25. Both can run together for up to 8 hours each.') }}</li>
        <li>{{ t('把升级位设为伙伴，坐板凳也能获得 ×1.3 战斗经验。击败对手还可获得伙伴经验糖。', 'Set a trainee as your buddy for 1.3× battle XP even on the bench, plus buddy XP candy based on defeats.') }}</li>
        <li>{{ t('糖果工厂每天最多掉落 25 颗神奇糖果。主线挂机时可同时派队远征地下通道。', 'The Candy Factory drops up to 25 Rare Candies daily. Underground expeditions can run alongside story farming.') }}</li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.farm-wrap { container-type: inline-size; font-size: 15px; line-height: 1.6; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.condition, .lineup, .metric { display: flex; gap: 8px 12px; align-items: center; }
.condition { background: var(--tint); border-inline-start: 3px solid var(--accent); padding: 10px 12px; margin-block: 12px; }
.condition > div { min-width: 0; }
.lineup { flex-wrap: wrap; margin-top: 10px; }
.legend, .meta, details { color: var(--pc-muted); font-size: 14px; }
.legend { margin-block: 12px; }
.farm-wrap summary { color: var(--accent); font-weight: 650; padding-block: 7px; cursor: pointer; }
.farm-wrap .pc-details { margin: 12px 0; padding-block: 4px; }
.training { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 10px 24px; border-top: 1px solid var(--keyline); padding: 16px 0; }
.training.featured { background: var(--tint); }
.metric { justify-content: space-between; flex-wrap: wrap; }
.metric strong, .yields td.main { color: var(--accent); font-weight: 750; }
.stable { color: var(--pc-ok); }
.risk { color: var(--pc-warn); }
.farm-wrap .yields { display: table; width: 100%; min-width: 0; table-layout: fixed; font-size: 14px; margin: 0; }
.yields :is(th,td) { white-space: normal; text-align: right; padding: 10px 6px; border: 0; border-bottom: 1px solid var(--keyline); }
.yields :is(th,td):first-child { text-align: left; width: 32%; }
@container (max-width: 720px) {
  .training { grid-template-columns: minmax(0, 1fr); }
  .farm-wrap .yields, .yields tbody, .yields tr { display: block; }
  .yields thead { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; }
  .yields tr { padding-bottom: 10px; }
  .yields td:first-child { display: block; width: auto; padding: 8px; background: var(--tint); margin-bottom: 4px; }
  .yields td:not(:first-child) { display: flex; justify-content: space-between; gap: 8px; padding: 4px 8px; border: 0; }
  .yields td[data-label]::before { content: attr(data-label); text-align: left; color: var(--pc-muted); font-weight: 500; }
}
@container (max-width: 360px) { .condition { flex-wrap: wrap; } }
</style>
