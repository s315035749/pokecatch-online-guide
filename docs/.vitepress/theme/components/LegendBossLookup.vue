<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import lookupData from '../../data/legends-lookup.json';
import PokemonSlot from './PokemonSlot.vue';
import TrainingLevel from './TrainingLevel.vue';
import TeamAvatarStrip from './TeamAvatarStrip.vue';
import { useLocale } from '../utils/i18n';

const { t, tf, isEn, pokeName, regionName } = useLocale();

const WEATHER_ZH: Record<string, string> = {
  clear: '晴朗',
  'clear(动态)': '晴朗（动态）',
  sun: '大晴天',
  rain: '下雨',
  storm: '雷暴',
  sand: '沙暴',
  snow: '下雪',
  ash: '火山灰',
  fog: '浓雾',
  breeze: '微风',
  gale: '强风'
};

const WEATHER_EN: Record<string, string> = {
  clear: 'Clear',
  'clear(动态)': 'Clear (Dynamic)',
  sun: 'Harsh Sunlight',
  rain: 'Rain',
  storm: 'Thunderstorm',
  sand: 'Sandstorm',
  snow: 'Snow',
  ash: 'Volcanic Ash',
  fog: 'Fog',
  breeze: 'Breeze',
  gale: 'Strong Winds'
};

function weatherLabel(w: string): string {
  return isEn.value ? WEATHER_EN[w] || w : WEATHER_ZH[w] || w;
}

function teamDisplayNames(ids: number[], namesZh: string[]): string[] {
  return ids.map((id, idx) => pokeName(id, namesZh[idx]));
}

function bossLabel(b: any): string {
  return isEn.value ? b.nameEn || pokeName(b.foeId, b.nameZh) : b.nameZh;
}

function bossRegionLabel(b: any): string {
  return isEn.value ? b.regionEn || regionName(b.region) : b.regionZh;
}

const mode = ref<'progression' | 'global' | 'universal'>('progression');
const regionFilter = ref('all');
const query = ref('');
const selectedKey = ref('');
const copiedKey = ref('');
const copyError = ref('');
const roamTeam = lookupData.universal.allRoamTop5[0];
const poolTranslations: Record<string, string> = {
  '全 5 个冒险通池（#1~#649，排除目标神兽自身及在线世界 Boss 阿尔宙斯）': 'Five-region pool (#1 to #649), excluding the target and World Boss Arceus.',
  '全 5 个冒险通池（#1~#649，原生野外游走 Boss：Lv.100 / 6 槽 / ROAM_HP=4×4.5 / ROAM_POWER=0.6）': 'Five-region pool (#1 to #649). Wild roamer: Lv.100, 6 slots, HP ×4×4.5, power ×0.6.',
};
function timeLabel(when: string) {
  if (when === 'day' || when === '白天') return t('白天', 'Day');
  if (when === 'night' || when === '夜晚') return t('夜晚', 'Night');
  return when === '全天' ? t('全天', 'All day') : when;
}

const currentList = computed(() => {
  return mode.value === 'progression'
    ? lookupData.progressionBosses
    : lookupData.globalBosses;
});

const regions = computed(() => {
  const seen = new Map<string, { zh: string; en: string }>();
  for (const b of currentList.value as any[]) {
    if (!seen.has(b.region)) {
      seen.set(b.region, { zh: b.regionZh, en: b.regionEn || regionName(b.region) });
    }
  }
  return [...seen.entries()].map(([key, names]) => ({
    key,
    label: isEn.value ? names.en : names.zh
  }));
});

const filteredBosses = computed(() => {
  const q = query.value.trim().toLowerCase();
  return (currentList.value as any[]).filter((b) => {
    if (regionFilter.value !== 'all' && b.region !== regionFilter.value) return false;
    if (!q) return true;
    if (b.nameZh.toLowerCase().includes(q)) return true;
    if ((b.nameEn || '').toLowerCase().includes(q)) return true;
    return b.top10.some((row: any) =>
      row.ids.some((id: number, i: number) => {
        const zh = row.namesZh[i] || '';
        const en = pokeName(id, zh);
        return zh.toLowerCase().includes(q) || en.toLowerCase().includes(q);
      })
    );
  });
});

watch(
  filteredBosses,
  (list) => {
    if (!list.length) {
      selectedKey.value = '';
      return;
    }
    if (!list.some((b) => b.key === selectedKey.value)) {
      selectedKey.value = list[0].key;
    }
  },
  { immediate: true }
);

const activeBoss = computed(() => {
  return filteredBosses.value.find((b) => b.key === selectedKey.value) || null;
});

const bossTop1 = computed(() => activeBoss.value?.top10?.[0] || null);
const bossRest = computed(() => activeBoss.value?.top10?.slice(1) || []);

function clearFilter() {
  regionFilter.value = 'all';
  query.value = '';
}

async function copyTeam(key: string, ids: number[], namesZh: string[]) {
  const text = teamDisplayNames(ids, namesZh).join(' → ');
  copyError.value = '';
  copiedKey.value = '';
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = key;
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1800);
  } catch {
    copyError.value = key;
  }
}
</script>

<template>
  <div class="boss-lookup">
    <div class="pc-tabs" role="tablist" :aria-label="t('选择神兽阵容模式', 'Select legendary team mode')">
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'progression'"
        class="pc-tab"
        :class="{ active: mode === 'progression' }"
        @click="mode = 'progression'"
      >
        {{ tf('地区开荒（{n}）', 'Regional progression ({n})', { n: lookupData.progressionBosses.length }) }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'global'"
        class="pc-tab"
        :class="{ active: mode === 'global' }"
        @click="mode = 'global'"
      >
        {{ tf('六区终局（{n}）', 'Six-region endgame ({n})', { n: lookupData.globalBosses.length }) }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'universal'"
        class="pc-tab"
        :class="{ active: mode === 'universal' }"
        @click="mode = 'universal'"
      >
        {{ t('单队通刷', 'One-team clears') }}
      </button>
    </div>

    <template v-if="mode !== 'universal'">
      <div class="pc-controls">
        <select v-model="regionFilter" class="pc-select" :aria-label="t('按地区筛选神兽', 'Filter legendaries by region')">
          <option value="all">{{ t('全部地区', 'All Regions') }}</option>
          <option v-for="r in regions" :key="r.key" :value="r.key">
            {{ r.label }}
          </option>
        </select>

        <input
          v-model="query"
          class="pc-input"
          type="search"
          :placeholder="t('搜索首领或队员', 'Boss or team member')"
          :aria-label="t('搜索首领或队员', 'Search for a boss or team member')"
        />

        <select v-if="filteredBosses.length" v-model="selectedKey" class="pc-select" :aria-label="t('选择首领', 'Select boss')">
          <option v-for="b in filteredBosses" :key="b.key" :value="b.key">{{ bossLabel(b) }} · {{ bossRegionLabel(b) }}</option>
        </select>
        <span class="pc-meta" role="status">{{ tf('{n} 个首领', 'Bosses: {n}', { n: filteredBosses.length }) }}</span>
        <button
          v-if="regionFilter !== 'all' || query"
          type="button"
          class="pc-btn"
          @click="clearFilter"
        >
          {{ t('清空筛选', 'Clear Filters') }}
        </button>
      </div>

      <div v-if="!filteredBosses.length" class="pc-empty">
        {{ t('没有匹配的神兽。清空筛选条件后可查看全部神兽。', 'No matching legendaries. Clear filters to show all.') }}
      </div>

      <template v-else>
        <div v-if="activeBoss && bossTop1" :key="`${mode}-${activeBoss.key}`" class="boss-panel">
          <div class="encounter">
            <PokemonSlot
              :key="activeBoss.key"
              :id="activeBoss.foeId"
              :name="bossLabel(activeBoss)"
              :sub-text="`${bossRegionLabel(activeBoss)} · ${activeBoss.kind === 'roam' ? t('游走神兽', 'Roaming') : t('传说区域', 'Legendary Zone')}`"
              variant="inline"
            />
            <span>{{ timeLabel(activeBoss.when) }} · {{ weatherLabel(activeBoss.weather) }} · HP {{ activeBoss.bossHp.toLocaleString(isEn ? 'en-US' : 'zh-CN') }}</span>
          </div>

          <!-- 主推 #1 阵容 6 槽大卡 -->
          <div class="recommendation">
            <div class="team-heading">
              <strong>{{ tf('首选胜率 {rate}%', 'Top team: {rate}% wins', { rate: bossTop1.winRate }) }}</strong>
              <span>{{ tf('平均 {n} 回合', 'Avg. {n} turns', { n: bossTop1.avgTurns }) }}</span>
              <button
                type="button"
                class="pc-btn pc-btn-sm"
                @click="copyTeam(`${mode}-${activeBoss.key}`, bossTop1.ids, bossTop1.namesZh)"
              >
                {{ copiedKey === `${mode}-${activeBoss.key}` ? t('已复制', 'Copied') : t('复制阵容', 'Copy team') }}
              </button>
            </div>
            <div v-if="copyError === `${mode}-${activeBoss.key}`" role="alert" class="manual-copy">
              {{ t('未能复制，请手动复制：', 'Could not copy. Copy manually: ') }}{{ teamDisplayNames(bossTop1.ids, bossTop1.namesZh).join(' → ') }}
            </div>
            <div class="pool-note">
              {{ tf('Lv.100 裸面板 · 候选 {n} 只', 'Lv.100 base stats · {n} candidates', { n: activeBoss.legalPoolSize }) }}
              <div>{{ t(activeBoss.progressNote, poolTranslations[activeBoss.progressNote] || activeBoss.progressNoteEn || activeBoss.progressNote) }}</div>
            </div>
            <div class="pc-team-grid-6">
              <PokemonSlot
                v-for="(id, idx) in bossTop1.ids"
                :key="`${activeBoss.key}-top1-${id}-${idx}`"
                :id="id"
                :name="bossTop1.namesZh[idx]"
                :slot-no="idx + 1"
                variant="card"
              >
                <template #card-training><TrainingLevel :level="100" /></template>
              </PokemonSlot>
            </div>

            <!-- #2~#10 折叠展示（单行头像串） -->
            <details v-if="bossRest.length" class="pc-details">
              <summary>{{ tf('替补阵容（{n} 套）', 'Alternative teams ({n})', { n: bossRest.length }) }}</summary>
              <div class="alt-list">
                <div v-for="tRow in bossRest" :key="tRow.rank" class="alt-row">
                  <div class="alt-head">
                    <span class="alt-rank">#{{ tRow.rank }}</span>
                    <span
                      class="pc-badge"
                      :class="tRow.winRate >= 90 ? 'pc-badge-ok' : 'pc-badge-warn'"
                    >
                      {{ tf('胜率 {n}%', 'Win {n}%', { n: tRow.winRate }) }}
                    </span>
                    <span class="pc-meta">{{ tf('平均 {n} 回合', 'Avg {n} turns', { n: tRow.avgTurns }) }}</span>
                  </div>
                  <TeamAvatarStrip :ids="tRow.ids" :names="tRow.namesZh" show-order />
                </div>
              </div>
            </details>
          </div>
        </div>
      </template>
    </template>

    <!-- 模式 C：单队通刷参考 -->
    <template v-else>
      <div class="universal-section">
        <div v-if="roamTeam">
          <div class="team-heading">
            <strong>{{ tf('{n} 只游走神兽通用队', 'One team for {n} roamers', { n: roamTeam.bossCount }) }}</strong>
            <span>{{ tf('Lv.100 裸面板 · 最低胜率 {rate}%', 'Lv.100 base stats · Lowest win rate: {rate}%', { rate: roamTeam.minWinRate }) }}</span>
          </div>
          <div class="pc-team-grid-6">
            <PokemonSlot
              v-for="(id, idx) in roamTeam.ids"
              :key="`roam-top1-${id}-${idx}`"
              :id="id"
              :name="roamTeam.namesZh[idx]"
              :slot-no="idx + 1"
              variant="card"
            >
              <template #card-training><TrainingLevel :level="100" /></template>
            </PokemonSlot>
          </div>
          <details class="pc-details">
            <summary>{{ t('查看其余游走通刷阵容与 0 传说平民方案', 'View more roamer sweep teams & 0-legendary budget options') }}</summary>
            <div class="pc-table-wrap">
              <table class="pc-table">
                <thead>
                  <tr>
                    <th>{{ t('类型', 'Type') }}</th>
                    <th>{{ t('阵容', 'Team') }}</th>
                    <th>{{ t('最低单只胜率', 'Min Boss Win%') }}</th>
                    <th>{{ t('平均胜率', 'Avg Win%') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in lookupData.universal.allRoamTop5.slice(1)" :key="`r-${row.rank}`">
                    <td>{{ t('游走', 'Roam') }} #{{ row.rank }}</td>
                    <td>{{ teamDisplayNames(row.ids, row.namesZh).join(' → ') }}</td>
                    <td class="pc-num" :data-label="t('最低胜率', 'Lowest win rate')"><span class="pc-badge pc-badge-ok">{{ row.minWinRate }}%</span></td>
                    <td class="pc-num" :data-label="t('平均胜率', 'Average win rate')">{{ row.avgWinRate }}%</td>
                  </tr>
                  <tr v-for="row in lookupData.universal.allRoamNonLegendTop3" :key="`nl-${row.rank}`">
                    <td>{{ t('0 传说', '0-Legend') }} #{{ row.rank }}</td>
                    <td>{{ teamDisplayNames(row.ids, row.namesZh).join(' → ') }}</td>
                    <td class="pc-num" :data-label="t('最低胜率', 'Lowest win rate')"><span class="pc-badge pc-badge-warn">{{ row.minWinRate }}%</span></td>
                    <td class="pc-num" :data-label="t('平均胜率', 'Average win rate')">{{ row.avgWinRate }}%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </div>

        <details class="pc-details legacy">
          <summary>{{ t('旧版 60 只神兽通刷对比', 'Previous 60-boss benchmark') }}</summary>
          <p>{{ t('仅供对比，建议按滚雪球路线分批替换。', 'For comparison only. Upgrade in stages along the Snowball Route.') }}</p>
          <div class="pc-table-wrap">
            <table class="pc-table">
              <thead>
                <tr>
                  <th>{{ t('排名', 'Rank') }}</th>
                  <th>{{ t('阵容', 'Team') }}</th>
                  <th>{{ t('60 只平均胜率', '60-Boss Avg Win%') }}</th>
                  <th>{{ t('100% 稳过数', '100% Cleared') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in lookupData.universal.universal60Top5" :key="`u60-${row.rank}`">
                  <td class="pc-num"><strong>#{{ row.rank }}</strong></td>
                  <td>
                    <TeamAvatarStrip :ids="row.ids" :names="row.namesZh" show-order />
                  </td>
                  <td class="pc-num" :data-label="t('平均胜率', 'Average win rate')">{{ row.avgWinRate }}%</td>
                  <td class="pc-num" :data-label="t('胜率 100%', '100% wins')">{{ row.perfectCount }} / {{ row.bossCount }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </template>
  </div>
</template>

<style scoped>
.boss-lookup { container-type: inline-size; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; --pc-fs-xs: 14px; }
.boss-lookup .pc-tabs, .alt-head { flex-wrap: wrap; }
.boss-lookup .pc-tab { white-space: normal; min-height: 40px; }
.boss-lookup .pc-controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.boss-lookup .pc-controls :is(input,select) { flex: 1 1 138px; width: 100%; min-width: 0; max-width: 100%; min-height: 40px; }
.boss-lookup .pc-controls input { flex-grow: 2; }
.encounter, .team-heading { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
.encounter { background: var(--tint); border-inline-start: 3px solid var(--accent); justify-content: space-between; padding: 10px 12px; }
.encounter > * { min-width: 0; max-width: 100%; }
.team-heading { margin-block: 16px 6px; }
.team-heading strong { font-size: 18px; color: var(--accent); }
.team-heading button { margin-inline-start: auto; min-height: 38px; }
.pool-note { color: var(--pc-muted); font-size: 14px; line-height: 1.6; }
.manual-copy { user-select: text; color: var(--pc-warn); }
.boss-lookup .pc-team-grid-6 { margin-block: 14px; grid-template-columns: repeat(6, minmax(0, 1fr)); }
.boss-lookup .pc-details { margin-top: 12px; }
.boss-lookup .pc-details summary { cursor: pointer; color: var(--accent); }
.alt-row > * { max-width: 100%; }
.alt-row { border-color: var(--keyline); }
@container (max-width: 780px) {
  .boss-lookup .pc-team-grid-6 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .boss-lookup .pc-table, .boss-lookup tbody { display: block; min-width: 0; width: 100%; }
  .boss-lookup thead { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
  .boss-lookup tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-bottom: 1px solid var(--keyline); padding-block: 8px; }
  .boss-lookup td { white-space: normal; padding: 4px; border: 0; text-align: left; }
  .boss-lookup td:nth-child(-n+2) { grid-column: 1 / -1; overflow-x: auto; }
  .boss-lookup td:first-child { color: var(--accent); font-weight: 700; }
  .boss-lookup td[data-label]::before { content: attr(data-label); display: block; color: var(--pc-muted); font-size: 14px; }
}
@container (max-width: 400px) {
  .boss-lookup .pc-team-grid-6 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .boss-lookup .pc-controls :is(input,select) { flex-basis: 100%; }
}
.alt-list {
  display: flex;
  flex-direction: column;
}

.alt-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--pc-border);
}

.alt-row:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.alt-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.alt-rank {
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  color: var(--vp-c-text-1);
  min-width: 26px;
  font-variant-numeric: tabular-nums;
}
</style>
