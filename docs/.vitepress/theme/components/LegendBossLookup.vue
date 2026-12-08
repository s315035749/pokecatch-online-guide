<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import lookupData from '../../data/legends-lookup.json';
import PokemonSlot from './PokemonSlot.vue';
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
  try {
    await navigator.clipboard.writeText(teamDisplayNames(ids, namesZh).join(' → '));
    copiedKey.value = key;
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1800);
  } catch {
    // 忽略无剪贴板权限的环境
  }
}
</script>

<template>
  <div class="pc-panel">
    <div class="pc-tabs" role="tablist" :aria-label="t('选择神兽阵容模式', 'Select legendary team mode')">
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'progression'"
        class="pc-tab"
        :class="{ active: mode === 'progression' }"
        @click="mode = 'progression'"
      >
        {{ tf('地区递进开荒版（{n}）', 'Regional Progression ({n})', { n: lookupData.progressionBosses.length }) }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'global'"
        class="pc-tab"
        :class="{ active: mode === 'global' }"
        @click="mode = 'global'"
      >
        {{ tf('全六区通池终局版（{n}）', 'Six-Region Endgame Pool ({n})', { n: lookupData.globalBosses.length }) }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'universal'"
        class="pc-tab"
        :class="{ active: mode === 'universal' }"
        @click="mode = 'universal'"
      >
        {{ t('单队通刷参考', 'Universal Sweepers') }}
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
          :placeholder="t('搜索单 Boss 名或队员名，例如：超梦', 'Search boss or teammate, e.g. Mewtwo')"
          :aria-label="t('搜索单 Boss 名或队员名', 'Search boss or teammate name')"
        />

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
        <div class="boss-pills">
          <button
            v-for="b in filteredBosses"
            :key="b.key"
            type="button"
            class="pc-chip"
            :class="{ active: b.key === selectedKey }"
            @click="selectedKey = b.key"
          >
            {{ bossLabel(b) }}
          </button>
        </div>

        <div v-if="activeBoss && bossTop1" class="boss-panel">
          <!-- Boss 摘要条（内联去嵌套） -->
          <div class="pc-hero-banner">
            <PokemonSlot
              :key="activeBoss.key"
              :id="activeBoss.foeId"
              :name="bossLabel(activeBoss)"
              :sub-text="`${bossRegionLabel(activeBoss)} · ${activeBoss.kind === 'roam' ? t('游走神兽', 'Roaming') : t('传说区域', 'Legendary Zone')} · ${t('天气：', 'Weather: ')}${weatherLabel(activeBoss.weather)}`"
              variant="inline"
            />
            <div class="pc-kpi-row">
              <div class="pc-kpi">
                <div class="pc-kpi-label">{{ t('Boss 血量', 'Boss HP') }}</div>
                <div class="pc-kpi-val">{{ activeBoss.bossHp.toLocaleString() }}</div>
              </div>
              <div class="pc-kpi">
                <div class="pc-kpi-label">{{ t('#1 实测胜率', '#1 Win Rate') }}</div>
                <div class="pc-kpi-val ok">{{ bossTop1.winRate }}%</div>
              </div>
              <div class="pc-kpi">
                <div class="pc-kpi-label">{{ t('平均回合', 'Avg Turns') }}</div>
                <div class="pc-kpi-val">{{ bossTop1.avgTurns }}</div>
              </div>
            </div>
          </div>

          <!-- 主推 #1 阵容 6 槽大卡 -->
          <div class="pc-section-box">
            <div class="pc-section-title">
              <div>
                <span>{{ t('主推阵容 #1', 'Recommended Team #1') }}</span>
                <span class="pc-meta" style="margin-left: 8px;">{{ tf('Lv.100 裸面板 · 合法候选池 {n} 只', 'Lv.100 Base Stats · Legal pool: {n}', { n: activeBoss.legalPoolSize }) }}</span>
              </div>
              <button
                type="button"
                class="pc-btn pc-btn-sm"
                @click="copyTeam(activeBoss.key, bossTop1.ids, bossTop1.namesZh)"
              >
                {{ copiedKey === activeBoss.key ? t('已复制', 'Copied') : t('复制阵容', 'Copy Team') }}
              </button>
            </div>
            <div class="pc-team-grid-6">
              <PokemonSlot
                v-for="(id, idx) in bossTop1.ids"
                :key="`${activeBoss.key}-top1-${id}-${idx}`"
                :id="id"
                :name="bossTop1.namesZh[idx]"
                :slot-no="idx + 1"
                variant="card"
              />
            </div>

            <!-- #2~#10 折叠展示（单行头像串） -->
            <details v-if="bossRest.length" class="pc-details">
              <summary>{{ tf('查看其余 {n} 套替补阵容（#2~#10）', 'View {n} alternative teams (#2–#10)', { n: bossRest.length }) }}</summary>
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
        <div class="pc-section-box" style="margin-top: 0;">
          <div class="pc-section-title">
            <span>{{ t('全 8 只游走神兽单队通刷', '1 Team Sweeps All 8 Roamers') }}</span>
            <span class="pc-meta">{{ t('满级裸面板 · 最低胜率 100%', 'Lv.100 Base Stats · Min Win Rate 100%') }}</span>
          </div>
          <div class="pc-team-grid-6">
            <PokemonSlot
              v-for="(id, idx) in lookupData.universal.allRoamTop5[0].ids"
              :key="`roam-top1-${id}-${idx}`"
              :id="id"
              :name="lookupData.universal.allRoamTop5[0].namesZh[idx]"
              :slot-no="idx + 1"
              variant="card"
            />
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
                    <td class="pc-num"><span class="pc-badge pc-badge-ok">{{ row.minWinRate }}%</span></td>
                    <td class="pc-num">{{ row.avgWinRate }}%</td>
                  </tr>
                  <tr v-for="row in lookupData.universal.allRoamNonLegendTop3" :key="`nl-${row.rank}`">
                    <td>{{ t('0 传说', '0-Legend') }} #{{ row.rank }}</td>
                    <td>{{ teamDisplayNames(row.ids, row.namesZh).join(' → ') }}</td>
                    <td class="pc-num"><span class="pc-badge pc-badge-warn">{{ row.minWinRate }}%</span></td>
                    <td class="pc-num">{{ row.avgWinRate }}%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </div>

        <div class="pc-section-box">
          <div class="pc-section-title">
            <span>{{ t('旧版 60 只神兽单队通刷参考', 'Previous 60-Boss Single-Team Benchmark') }}</span>
            <span class="pc-meta">{{ t('仅作对比，推荐按滚雪球路线分批替换', 'Reference only — Snowball Route upgrades are recommended') }}</span>
          </div>
          <div class="pc-table-wrap">
            <table class="pc-table">
              <thead>
                <tr>
                  <th>{{ t('排名', 'Rank') }}</th>
                  <th>{{ t('阵容（悬停看全名）', 'Team (hover for names)') }}</th>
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
                  <td class="pc-num">{{ row.avgWinRate }}%</td>
                  <td class="pc-num">{{ row.perfectCount }} / {{ row.bossCount }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.boss-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 152px;
  overflow-y: auto;
  padding: 10px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg);
  margin-bottom: 14px;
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
