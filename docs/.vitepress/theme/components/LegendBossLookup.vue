<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import lookupData from '../../data/legends-lookup.json';
import PokemonSlot from './PokemonSlot.vue';
import TrainingLevel from './TrainingLevel.vue';
import TeamAvatarStrip from './TeamAvatarStrip.vue';
import { useLocale } from '../utils/i18n';

const { t, tf, isEn, isJa, pokeName, regionName } = useLocale();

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

const WEATHER_JA: Record<string, string> = {
  clear: '晴れ', 'clear(动态)': '晴れ（変動）', sun: 'ひざしがつよい', rain: '雨', storm: '雷雨',
  sand: '砂嵐', snow: '雪', ash: '火山灰', fog: '濃霧', breeze: 'そよ風', gale: '強風'
};

function weatherLabel(w: string): string {
  if (isJa.value) return WEATHER_JA[w] || w;
  return isEn.value ? WEATHER_EN[w] || w : WEATHER_ZH[w] || w;
}

function teamDisplayNames(ids: number[], namesZh: string[]): string[] {
  return ids.map((id, idx) => pokeName(id, namesZh[idx]));
}

function bossLabel(b: any): string {
  if (isJa.value) return pokeName(b.foeId);
  return isEn.value ? b.nameEn || pokeName(b.foeId, b.nameZh) : b.nameZh;
}

function bossRegionLabel(b: any): string {
  if (isJa.value) return regionName(b.region);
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
const poolJa: Record<string, string> = {
  '关都全常规池（#1~#149，0 传说）': 'カントーの通常枠すべて（#1～#149、伝説なし）',
  '关都联盟后（#1~#149 + 三圣鸟）': 'カントーリーグ後（#1～#149 と伝説の三鳥）',
  '关都全图鉴（#1~#150，含三圣鸟与超梦）': 'カントー図鑑完成（#1～#150、伝説の三鳥とミュウツーを含む）',
  '城都联盟后且集齐三圣兽（关都+城都常规 + 关都全神兽 + 游走三圣兽）': 'ジョウトリーグ後、伝説の三匹が揃ったら（カントー・ジョウトの通常枠、カントーの伝説全種、徘徊する伝説の三匹）',
  '城都联盟后解除隔离（关都+城都常规 + 关都全神兽 + 游走三圣兽）': 'ジョウトリーグ後、地方間の制限解除（カントー・ジョウトの通常枠、カントーの伝説全種、徘徊する伝説の三匹）',
  '城都全图鉴（关都+城都全部含凤王、洛奇亚）': 'ジョウト図鑑完成（ホウオウ・ルギアを含むカントーとジョウトの全種）',
  '丰缘联盟后解除隔离（前 3 地区常规 + 关都/城都神兽 + 拉帝双神）': 'ホウエンリーグ後、地方間の制限解除（最初の3地方の通常枠、カントー・ジョウトの伝説、ラティアス・ラティオス）',
  '丰缘全图鉴（前 3 地区全部含烈空坐与代欧奇希斯）': 'ホウエン図鑑完成（レックウザ・デオキシスを含む最初の3地方の全種）',
  '丰缘持极光船票后（前 3 地区 + 丰缘神兽，不含代欧奇希斯与基拉祈）': 'ホウエンでオーロラチケット入手後（最初の3地方とホウエンの伝説、デオキシス・ジラーチを除く）',
  '神奥联盟后解除隔离（前 4 地区常规 + 前 3 区全神兽 + 游走艾姆利多）': 'シンオウリーグ後、地方間の制限解除（最初の4地方の通常枠、最初の3地方の伝説全種、徘徊するエムリット）',
  '神奥集齐湖中三圣菇后（前 4 地区 + 三圣菇/席多蓝恩/雷吉奇卡斯/克雷色利亚）': 'シンオウで湖の三匹が揃ったら（最初の4地方、湖の三匹、ヒードラン、レジギガス、クレセリア）',
  '神奥集齐帝牙卢卡与帕路奇亚后（前 4 地区 + 时空双神等）': 'シンオウでディアルガ・パルキア入手後（最初の4地方と時空の二匹など）',
  '神奥击败精英 I 骑拉帝纳获白金宝珠后（前 4 地区 + 骑拉帝纳等）': 'シンオウでギラティナのエリート I をクリアし、はっきんだま入手後（最初の4地方とギラティナなど）',
  '合众联盟与巨人洞窟后（全 5 地区 + 前 4 区神兽 + 三圣剑 + 龙卷云/雷电云化身）': 'イッシュリーグとジャイアントホール攻略後（全5地方、最初の4地方の伝説、三闘、けしんフォルムのトルネロス・ボルトロス）',
  '合众集齐莱希拉姆与捷克罗姆后（全 5 地区 + 双龙等）': 'イッシュでレシラム・ゼクロム入手後（全5地方とこの二匹など）',
  '合众拥有酋雷姆并击败对应精英 I 双龙后（全 5 地区 + 酋雷姆等）': 'イッシュでキュレムを所持し、対応するレシラムまたはゼクロムのエリート I クリア後（全5地方とキュレムなど）',
  '合众联盟后解除隔离（全 5 地区常规 + 前 4 地区全部神兽）': 'イッシュリーグ後、地方間の制限解除（全5地方の通常枠と最初の4地方の伝説全種）',
  '合众击败精英盖诺赛克特获对应卡带后（全 5 地区 + 普通盖诺赛克特等）': 'イッシュでゲノセクトのエリートをクリアし、対応カセット入手後（全5地方と通常のゲノセクトなど）',
  '合众全图鉴（全 5 地区全部前置神兽，不含比克提尼与美洛耶塔）': 'イッシュ図鑑完成（全5地方の前提となる伝説全種、ビクティニ・メロエッタを除く）',
  '合众集齐比克提尼与凯路迪欧后（全 5 地区 + 比克提尼/凯路迪欧等）': 'イッシュでビクティニ・ケルディオ入手後（全5地方とビクティニ・ケルディオなど）',
  '合众拥有美洛耶塔（歌声形态）后（全 5 地区全部前置神兽）': 'イッシュでメロエッタ（ボイスフォルム）入手後（全5地方の前提となる伝説全種）',
  '合众集齐三圣剑后（全 5 地区 + 三圣剑 + 龙卷云/雷电云 + 莱希拉姆/捷克罗姆）': 'イッシュで三闘が揃ったら（全5地方、三闘、トルネロス・ボルトロス、レシラム・ゼクロム）',
  '合众集齐龙卷云与雷电云后（全 5 地区 + 化身二云/三圣剑/双龙等）': 'イッシュでトルネロス・ボルトロス入手後（全5地方、けしんフォルムの二匹、三闘、レシラム・ゼクロムなど）',
  '合众持现形镜后（全 5 地区 + 对应前置化身神兽等）': 'イッシュでうつしかがみ入手後（全5地方と前提となるけしんフォルムの伝説など）',
  '神奥拥有克雷色利亚后（前 4 地区 + 艾姆利多 + 克雷色利亚）': 'シンオウでクレセリア入手後（最初の4地方、エムリット、クレセリア）',
  '神奥全图鉴（前 4 地区全部神兽，不含谢米）': 'シンオウ図鑑完成（最初の4地方の伝説全種、シェイミを除く）',
  '神奥拥有陆上谢米与葛拉西蒂亚花后（前 4 地区全部含陆上谢米）': 'シンオウでシェイミ（ランドフォルム）とグラシデアのはな入手後（ランドフォルムを含む最初の4地方の全種）',
  '丰缘集齐固拉多与盖欧卡后（前 3 地区 + 固拉多/盖欧卡/三神柱/拉帝双神）': 'ホウエンでグラードン・カイオーガ入手後（最初の3地方、グラードン・カイオーガ、レジロック・レジアイス・レジスチル、ラティアス・ラティオス）',
  '全 5 个冒险通池（#1~#649，排除目标神兽自身及在线世界 Boss 阿尔宙斯）': '冒険5地方共通（#1～#649、対象自身とワールドボスのアルセウスを除く）',
  '全 5 个冒险通池（#1~#649，原生野外游走 Boss：Lv.100 / 6 槽 / ROAM_HP=4×4.5 / ROAM_POWER=0.6）': '冒険5地方共通（#1～#649、野生の徘徊ボス Lv.100、6枠、HP ×4×4.5、威力 ×0.6）',
  '全 6 个冒险通池（#1~#721 含 Mega，排除目标神兽自身及在线世界 Boss 阿尔宙斯）': '冒険6地方共通（#1～#721、メガを含む。対象自身とワールドボスのアルセウスを除く）',
};

function timeLabel(when: string) {
  if (when === 'day' || when === '白天') return t('白天', 'Day', '昼');
  if (when === 'night' || when === '夜晚') return t('夜晚', 'Night', '夜');
  return when === '全天' ? t('全天', 'All day', '終日') : when;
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
    label: t(names.zh, names.en, regionName(key))
  }));
});

const filteredBosses = computed(() => {
  const q = query.value.trim().toLowerCase();
  return (currentList.value as any[]).filter((b) => {
    if (regionFilter.value !== 'all' && b.region !== regionFilter.value) return false;
    if (!q) return true;
    if (isJa.value && bossLabel(b).toLowerCase().includes(q)) return true;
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
    <div class="pc-tabs" role="tablist" :aria-label="t('选择神兽阵容模式', 'Select legendary team mode', '伝説のポケモン向けの編成モードを選択')">
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'progression'"
        class="pc-tab"
        :class="{ active: mode === 'progression' }"
        @click="mode = 'progression'"
      >
        {{ tf('地区开荒（{n}）', 'Regional progression ({n})', { n: lookupData.progressionBosses.length }, '地方攻略（{n}）') }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'global'"
        class="pc-tab"
        :class="{ active: mode === 'global' }"
        @click="mode = 'global'"
      >
        {{ tf('六区终局（{n}）', 'Six-region endgame ({n})', { n: lookupData.globalBosses.length }, '全6地方クリア後（{n}）') }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'universal'"
        class="pc-tab"
        :class="{ active: mode === 'universal' }"
        @click="mode = 'universal'"
      >
        {{ t('单队通刷', 'One-team clears', '1チームで攻略') }}
      </button>
    </div>

    <template v-if="mode !== 'universal'">
      <div class="pc-controls">
        <select v-model="regionFilter" class="pc-select" :aria-label="t('按地区筛选神兽', 'Filter legendaries by region', '地方別に絞り込む')">
          <option value="all">{{ t('全部地区', 'All Regions', 'すべての地方') }}</option>
          <option v-for="r in regions" :key="r.key" :value="r.key">
            {{ r.label }}
          </option>
        </select>

        <input
          v-model="query"
          class="pc-input"
          type="search"
          :placeholder="t('搜索首领或队员', 'Boss or team member', 'ボス・メンバーを検索')"
          :aria-label="t('搜索首领或队员', 'Search for a boss or team member', 'ボス・メンバーを検索')"
        />

        <select v-if="filteredBosses.length" v-model="selectedKey" class="pc-select" :aria-label="t('选择首领', 'Select boss', 'ボスを選択')">
          <option v-for="b in filteredBosses" :key="b.key" :value="b.key">{{ bossLabel(b) }} · {{ bossRegionLabel(b) }}</option>
        </select>
        <span class="pc-meta" role="status">{{ tf('{n} 个首领', 'Bosses: {n}', { n: filteredBosses.length }, 'ボス {n} 匹') }}</span>
        <button
          v-if="regionFilter !== 'all' || query"
          type="button"
          class="pc-btn"
          @click="clearFilter"
        >
          {{ t('清空筛选', 'Clear Filters', '絞り込みをクリア') }}
        </button>
      </div>

      <div v-if="!filteredBosses.length" class="pc-empty">
        {{ t('没有匹配的神兽。清空筛选条件后可查看全部神兽。', 'No matching legendaries. Clear filters to show all.', '該当するポケモンがいません。絞り込みを解除するとすべて表示できます。') }}
      </div>

      <template v-else>
        <div v-if="activeBoss && bossTop1" :key="`${mode}-${activeBoss.key}`" class="boss-panel">
          <div class="encounter">
            <PokemonSlot
              :key="activeBoss.key"
              :id="activeBoss.foeId"
              :name="bossLabel(activeBoss)"
              :sub-text="`${bossRegionLabel(activeBoss)} · ${activeBoss.kind === 'roam' ? t('游走神兽', 'Roaming', '徘徊する伝説のポケモン') : t('传说区域', 'Legendary Zone', '伝説エリア')}`"
              variant="inline"
            />
            <span>{{ timeLabel(activeBoss.when) }} · {{ weatherLabel(activeBoss.weather) }} · HP {{ activeBoss.bossHp.toLocaleString(t('zh-CN', 'en-US', 'ja-JP')) }}</span>
          </div>

          <!-- 主推 #1 阵容 6 槽大卡 -->
          <div class="recommendation">
            <div class="team-heading">
              <strong>{{ tf('首选胜率 {rate}%', 'Top team: {rate}% wins', { rate: bossTop1.winRate }, '第1候補の勝率 {rate}%') }}</strong>
              <span>{{ tf('平均 {n} 回合', 'Avg. {n} turns', { n: bossTop1.avgTurns }, '平均 {n} ターン') }}</span>
              <button
                type="button"
                class="pc-btn pc-btn-sm"
                @click="copyTeam(`${mode}-${activeBoss.key}`, bossTop1.ids, bossTop1.namesZh)"
              >
                {{ copiedKey === `${mode}-${activeBoss.key}` ? t('已复制', 'Copied', 'コピー済み') : t('复制阵容', 'Copy team', '編成をコピー') }}
              </button>
            </div>
            <div v-if="copyError === `${mode}-${activeBoss.key}`" role="alert" class="manual-copy">
              {{ t('未能复制，请手动复制：', 'Could not copy. Copy manually: ', 'コピーできませんでした。手動でコピーしてください。') }}{{ teamDisplayNames(bossTop1.ids, bossTop1.namesZh).join(' → ') }}
            </div>
            <div class="pool-note">
              {{ tf('Lv.100 裸面板 · 候选 {n} 只', 'Lv.100 base stats · {n} candidates', { n: activeBoss.legalPoolSize }, 'Lv.100・補正なし・候補 {n} 匹') }}
              <div>{{ t(activeBoss.progressNote, poolTranslations[activeBoss.progressNote] || activeBoss.progressNoteEn || activeBoss.progressNote, poolJa[activeBoss.progressNote]) }}</div>
            </div>
            <div class="pc-team-grid-6">
              <PokemonSlot
                v-for="(id, idx) in bossTop1.ids"
                :key="`${activeBoss.key}-top1-${id}-${idx}`"
                :id="id"
                :name="isJa ? pokeName(id) : bossTop1.namesZh[idx]"
                :slot-no="idx + 1"
                variant="card"
              >
                <template #card-training><TrainingLevel :level="100" /></template>
              </PokemonSlot>
            </div>

            <!-- #2~#10 折叠展示（单行头像串） -->
            <details v-if="bossRest.length" class="pc-details">
              <summary>{{ tf('替补阵容（{n} 套）', 'Alternative teams ({n})', { n: bossRest.length }, '他の編成（{n} 組）') }}</summary>
              <div class="alt-list">
                <div v-for="tRow in bossRest" :key="tRow.rank" class="alt-row">
                  <div class="alt-head">
                    <span class="alt-rank">#{{ tRow.rank }}</span>
                    <span
                      class="pc-badge"
                      :class="tRow.winRate >= 90 ? 'pc-badge-ok' : 'pc-badge-warn'"
                    >
                      {{ tf('胜率 {n}%', 'Win {n}%', { n: tRow.winRate }, '勝率 {n}%') }}
                    </span>
                    <span class="pc-meta">{{ tf('平均 {n} 回合', 'Avg {n} turns', { n: tRow.avgTurns }, '平均 {n} ターン') }}</span>
                  </div>
                  <TeamAvatarStrip :ids="tRow.ids" :names="isJa ? teamDisplayNames(tRow.ids, tRow.namesZh) : tRow.namesZh" show-order />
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
            <strong>{{ tf('{n} 只游走神兽通用队', 'One team for {n} roamers', { n: roamTeam.bossCount }, '徘徊する伝説のポケモン {n} 匹に対応する編成') }}</strong>
            <span>{{ tf('Lv.100 裸面板 · 最低胜率 {rate}%', 'Lv.100 base stats · Lowest win rate: {rate}%', { rate: roamTeam.minWinRate }, 'Lv.100・補正なし・最低勝率 {rate}%') }}</span>
          </div>
          <div class="pc-team-grid-6">
            <PokemonSlot
              v-for="(id, idx) in roamTeam.ids"
              :key="`roam-top1-${id}-${idx}`"
              :id="id"
              :name="isJa ? pokeName(id) : roamTeam.namesZh[idx]"
              :slot-no="idx + 1"
              variant="card"
            >
              <template #card-training><TrainingLevel :level="100" /></template>
            </PokemonSlot>
          </div>
          <details class="pc-details">
            <summary>{{ t('查看其余游走通刷阵容与 0 传说平民方案', 'View more roamer sweep teams & 0-legendary budget options', '他の徘徊用編成と伝説なしの手軽な編成を見る') }}</summary>
            <div class="pc-table-wrap">
              <table class="pc-table">
                <thead>
                  <tr>
                    <th>{{ t('类型', 'Type', '種類') }}</th>
                    <th>{{ t('阵容', 'Team', '編成') }}</th>
                    <th>{{ t('最低单只胜率', 'Min Boss Win%', '相手別の最低勝率') }}</th>
                    <th>{{ t('平均胜率', 'Avg Win%', '平均勝率') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in lookupData.universal.allRoamTop5.slice(1)" :key="`r-${row.rank}`">
                    <td>{{ t('游走', 'Roam', '徘徊') }} #{{ row.rank }}</td>
                    <td>{{ teamDisplayNames(row.ids, row.namesZh).join(' → ') }}</td>
                    <td class="pc-num" :data-label="t('最低胜率', 'Lowest win rate', '最低勝率')"><span class="pc-badge pc-badge-ok">{{ row.minWinRate }}%</span></td>
                    <td class="pc-num" :data-label="t('平均胜率', 'Average win rate', '平均勝率')">{{ row.avgWinRate }}%</td>
                  </tr>
                  <tr v-for="row in lookupData.universal.allRoamNonLegendTop3" :key="`nl-${row.rank}`">
                    <td>{{ t('0 传说', '0-Legend', '伝説なし') }} #{{ row.rank }}</td>
                    <td>{{ teamDisplayNames(row.ids, row.namesZh).join(' → ') }}</td>
                    <td class="pc-num" :data-label="t('最低胜率', 'Lowest win rate', '最低勝率')"><span class="pc-badge pc-badge-warn">{{ row.minWinRate }}%</span></td>
                    <td class="pc-num" :data-label="t('平均胜率', 'Average win rate', '平均勝率')">{{ row.avgWinRate }}%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </div>

        <details class="pc-details legacy">
          <summary>{{ t('旧版 60 只神兽通刷对比', 'Previous 60-boss benchmark', '旧版・伝説のポケモン60匹に対応する編成の比較') }}</summary>
          <p>{{ t('仅供对比，建议按滚雪球路线分批替换。', 'For comparison only. Upgrade in stages along the Snowball Route.', '比較用です。仲間が増えたら順次メンバーを入れ替えましょう。') }}</p>
          <div class="pc-table-wrap">
            <table class="pc-table">
              <thead>
                <tr>
                  <th>{{ t('排名', 'Rank', '順位') }}</th>
                  <th>{{ t('阵容', 'Team', '編成') }}</th>
                  <th>{{ t('60 只平均胜率', '60-Boss Avg Win%', '60匹の平均勝率') }}</th>
                  <th>{{ t('100% 稳过数', '100% Cleared', '勝率100%の相手数') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in lookupData.universal.universal60Top5" :key="`u60-${row.rank}`">
                  <td class="pc-num"><strong>#{{ row.rank }}</strong></td>
                  <td>
                    <TeamAvatarStrip :ids="row.ids" :names="isJa ? teamDisplayNames(row.ids, row.namesZh) : row.namesZh" show-order />
                  </td>
                  <td class="pc-num" :data-label="t('平均胜率', 'Average win rate', '平均勝率')">{{ row.avgWinRate }}%</td>
                  <td class="pc-num" :data-label="t('胜率 100%', '100% wins', '勝率 100%')">{{ row.perfectCount }} / {{ row.bossCount }}</td>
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
