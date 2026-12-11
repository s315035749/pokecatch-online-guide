<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, withBase } from 'vitepress';
import pokedexFull from '../../data/pokedex-full.json';
import growth from '../../data/growth-route.json';
import challengesData from '../../data/legend-challenges.json';
import metaData from '../../data/meta.json';
import { getTypeTextColor } from '../utils/typeColor';
import { backQuickDex, closeQuickDex, openQuickDex, quickDexHistory, quickDexId } from '../utils/quickDex';
import { useLocale } from '../utils/i18n';
import { pokemonSpriteUrl } from '../utils/sprite';
import { rarityGemLabel, rarityLabel, type RarityKey } from '../utils/rarity';
import { formatDexNum, toggleDexCaught, useDexProgress } from '../utils/dexProgress';

const caught = useDexProgress();
const closeButton = ref<HTMLButtonElement | null>(null);

type EvoLink = { id: number; nameZh: string; nameEn?: string; cond: string; condEn?: string };
type MoveBrief = { lv: number; nameZh: string; nameEn?: string; type: string; typeZh: string; typeEn?: string; power: number };
type LegendInfo = {
  place: string;
  placeEn?: string;
  roamChapters?: string;
  roamChaptersEn?: string;
  env: string;
  envEn?: string;
  cond: string;
  condEn?: string;
  elite: string;
  eliteEn?: string;
};
type TasteRec = { role: string; main: string; sub: string; hate: string };

type DexEntry = {
  id: number;
  num: number;
  nameZh: string;
  nameEn: string;
  region: string;
  cat: 'regular' | 'legendary' | 'mythical' | 'form' | 'unown' | 'special' | 'mega';
  rarity?: RarityKey;
  megaTag?: string;
  types: string[];
  typesZh: string[];
  typesEn?: string[];
  stats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  bst: number;
  baseExp: number;
  captureRate: number;
  catchPct: number;
  catchKind: 'wild' | 'legend' | 'roaming' | 'evo' | 'mega';
  evoFrom: EvoLink | null;
  evoTo: EvoLink[];
  habitats: string[];
  habitatsEn?: string[];
  legendInfo: LegendInfo | null;
  megaInfo?: { stoneZh: string; stoneEn: string; sourcesZh: string[]; sourcesEn: string[]; raid?: boolean };
  formNote: string | null;
  formNoteEn?: string | null;
  topMoves: MoveBrief[];
  tasteRec?: TasteRec;
  tasteRecEn?: TasteRec;
  genusZh: string;
  genusEn?: string;
  flavorZh: string;
  flavorEn?: string;
  height: number;
  weight: number;
};

const { isEn, t, tf, localePath, typeName, regionName } = useLocale();

const CAT_LABEL: Record<string, { zh: string; en: string }> = {
  regular: { zh: '常规', en: 'Regular' },
  legendary: { zh: '传说', en: 'Legendary' },
  mythical: { zh: '幻兽', en: 'Mythical' },
  mega: { zh: '超级进化', en: 'Mega' },
  form: { zh: '形态', en: 'Form' },
  unown: { zh: '图腾', en: 'Unown' },
  special: { zh: '特殊', en: 'Special' }
};

const STAT_META = [
  { key: 'hp', zh: 'HP', en: 'HP' },
  { key: 'atk', zh: '物攻', en: 'Atk' },
  { key: 'def', zh: '防御', en: 'Def' },
  { key: 'spa', zh: '特攻', en: 'SpA' },
  { key: 'spd', zh: '特防', en: 'SpD' },
  { key: 'spe', zh: '速度', en: 'Spe' }
] as const;

const HABITAT_REGIONS = [
  { key: 'kanto', lastChapter: 14, keywords: /关都|玉虹市游戏城|\b(?:Kanto|Celadon (?:Game Corner|Casino))\b/i },
  { key: 'johto', lastChapter: 31, keywords: /城都|满金市游戏城|\b(?:Johto|Goldenrod (?:Game Corner|Casino))\b/i },
  { key: 'hoenn', lastChapter: 48, keywords: /丰缘|紫堇市游戏城|\b(?:Hoenn|Mauville (?:Game Corner|Casino))\b/i },
  { key: 'sinnoh', lastChapter: 66, keywords: /神奥|帷幕市游戏城|\b(?:Sinnoh|Veilstone (?:Game Corner|Casino))\b/i },
  { key: 'unova', lastChapter: 84, keywords: /合众|雷文市游戏城|\b(?:Unova|Nimbasa (?:Game Corner|Casino))\b/i },
  { key: 'kalos', lastChapter: 102, keywords: /卡洛斯|密阿雷市游戏城|\b(?:Kalos|Lumiose (?:Game Corner|Casino)|Illumis)\b/i }
] as const;
const HABITAT_REGION_ORDER = [...HABITAT_REGIONS.map(({ key }) => key), 'other'] as const;
type HabitatRegion = typeof HABITAT_REGION_ORDER[number];

const monName = (p: { nameZh: string; nameEn?: string }) => (isEn.value ? p.nameEn || p.nameZh : p.nameZh);
const monGenus = (p: DexEntry) => (isEn.value ? p.genusEn || '' : p.genusZh || '');
const monFlavor = (p: DexEntry) => (isEn.value ? p.flavorEn || p.flavorZh : p.flavorZh);
const monFormNote = (p: DexEntry) => (isEn.value ? p.formNoteEn ?? p.formNote : p.formNote);
const monHabitats = (p: DexEntry) => (isEn.value ? (p.habitatsEn?.length ? p.habitatsEn : p.habitats) : p.habitats);

const allList = (pokedexFull as { list: DexEntry[] }).list || [];
const byIdMap = new Map<number, DexEntry>(allList.map((p) => [p.id, p]));
const challengeBossIdSet = new Set<number>(
  ((challengesData as unknown as { bosses?: { foeId: number }[] }).bosses || []).map((b) => b.foeId)
);

const formsByNum = new Map<number, DexEntry[]>();
for (const p of allList) {
  if (p.cat === 'unown') continue;
  const arr = formsByNum.get(p.num) || [];
  arr.push(p);
  formsByNum.set(p.num, arr);
}
for (const arr of formsByNum.values()) {
  arr.sort((a, b) => a.id - b.id);
}

const typeMap = metaData.types as Record<string, { key: string; zh: string; color: string }>;
const route = useRoute();
const isMounted = ref(false);

const selectedMon = computed<DexEntry | null>(() => {
  if (quickDexId.value === null) return null;
  return byIdMap.get(quickDexId.value) || null;
});

function habitatRegion(habitat: string): HabitatRegion {
  const chapter = Number(habitat.match(/^Ch\.(\d+)\b/i)?.[1]);
  const region = chapter > 0
    ? HABITAT_REGIONS.find(({ lastChapter }) => chapter <= lastChapter)
    : HABITAT_REGIONS.find(({ keywords }) => keywords.test(habitat.split(/[（(]/, 1)[0]));
  return region?.key ?? 'other';
}

const preEvolutionSources = computed(() => {
  const mon = selectedMon.value;
  const sources: DexEntry[] = [];
  if (!mon || mon.megaInfo || mon.legendInfo || monHabitats(mon).length || !mon.evoFrom) return sources;

  const seen = new Set([mon.id]);
  let link: EvoLink | null = mon.evoFrom;
  while (link && !seen.has(link.id)) {
    const previous = byIdMap.get(link.id);
    if (!previous) break;
    seen.add(previous.id);
    if (monHabitats(previous).length) sources.push(previous);
    link = previous.evoFrom;
  }
  return sources;
});

const habitatGroups = computed(() => {
  const mon = selectedMon.value;
  if (!mon || mon.megaInfo) return [];
  const sources = preEvolutionSources.value.length ? preEvolutionSources.value : [mon];
  const groups = new Map<HabitatRegion, Set<string>>();
  for (const habitat of sources.flatMap(monHabitats)) {
    const region = habitatRegion(habitat);
    const habitats = groups.get(region);
    if (habitats) habitats.add(habitat);
    else groups.set(region, new Set([habitat]));
  }
  return HABITAT_REGION_ORDER.flatMap((region) => {
    const habitats = groups.get(region);
    return habitats ? [{ region, habitats: [...habitats] }] : [];
  });
});

const dexTaste = computed(() => isEn.value ? selectedMon.value?.tasteRecEn : selectedMon.value?.tasteRec);
const routeTaste = computed(() => {
  const mon = selectedMon.value;
  if (!mon || !/\/guide\/growth-route(?:\.html|\/)?$/.test(route.path)) return null;
  const pair = (growth.tastePairs as Record<string, string[]> | undefined)?.[mon.id];
  if (!pair) return null;

  const flavors: Record<string, [string, string]> = {
    atk: ['辣', 'Spicy'], spa: ['涩', 'Dry'], def: ['酸', 'Sour'], spd: ['苦', 'Bitter'], spe: ['甜', 'Sweet']
  };
  const [boost, penalty] = pair;
  if (mon.tasteRec?.main.split('（')[0] === flavors[boost][0] &&
      mon.tasteRec.hate.split('（')[0] === flavors[penalty][0]) return null;

  const describe = (key: string, modifier: string) => {
    const stat = STAT_META.find(entry => entry.key === key)!;
    const [zh, en] = flavors[key];
    return t(`${zh}（${stat.zh} ${modifier}）`, `${en} (${stat.en} ${modifier})`);
  };
  return { boost: describe(boost, '+20%'), penalty: describe(penalty, '−20%') };
});

const isOnPokedexPage = computed(() => route.path.includes('/reference/pokedex'));

const relatedForms = computed<DexEntry[]>(() => {
  if (!selectedMon.value || selectedMon.value.cat === 'unown') return [];
  const list = formsByNum.get(selectedMon.value.num) || [];
  return list.length > 1 ? list : [];
});

function baseCatOf(p: DexEntry): DexEntry['cat'] {
  if (p.cat !== 'form' && p.cat !== 'mega') return p.cat;
  return byIdMap.get(p.num)?.cat ?? 'form';
}

function catDisplayLabel(p: DexEntry): string {
  if (p.cat === 'form') {
    const bc = baseCatOf(p);
    if (bc === 'legendary') return t('传说·形态', 'Legendary Form');
    if (bc === 'mythical') return t('幻兽·形态', 'Mythical Form');
  }
  const c = CAT_LABEL[p.cat];
  return c ? (isEn.value ? c.en : c.zh) : p.cat;
}

function showCatTag(p: DexEntry): boolean {
  if (p.cat === 'regular') return false;
  if (p.rarity && catDisplayLabel(p) === rarityLabel(p.rarity, isEn.value)) return false;
  return true;
}

function spriteUrl(p: DexEntry) {
  return pokemonSpriteUrl(p.id, p.num);
}

function getTypeColor(key: string) {
  return typeMap[key]?.color || '#64748b';
}

const primaryTypeColor = computed(() =>
  selectedMon.value ? getTypeColor(selectedMon.value.types[0] || '') : '#d94834'
);

function statBarColor(val: number): string {
  if (val >= 120) return '#0284c7';
  if (val >= 90) return '#15803d';
  if (val >= 60) return '#d97706';
  return '#dc4c3e';
}

function hasChallengeGuide(id: number): boolean {
  return challengeBossIdSet.has(id);
}

function challengeHref(id: number): string {
  return withBase(localePath(`/guide/legendary-challenges?boss=${id}`));
}

function fullDexHref(id: number): string {
  return withBase(localePath(`/reference/pokedex?id=${id}`));
}

function switchInModal(id: number) {
  if (byIdMap.has(id)) {
    openQuickDex(id, true);
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && selectedMon.value) {
    closeQuickDex();
  }
}

watch(
  () => route.path,
  () => {
    closeQuickDex();
  }
);

watch(quickDexId, async (id, previous) => {
  if (id !== null && previous === null) {
    await nextTick();
    closeButton.value?.focus({ preventScroll: true });
  }
});

onMounted(() => {
  isMounted.value = true;
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeydown);
  }
});

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onKeydown);
  }
});
</script>

<template>
  <Teleport v-if="isMounted" to="body">
    <Transition name="qd-pop">
      <div
        v-if="selectedMon"
        class="qd-modal-mask"
        role="dialog"
        aria-modal="true"
        :aria-label="tf('{name} 临时图鉴', '{name} Quick Pokédex', { name: monName(selectedMon) })"
        @click.self="closeQuickDex"
      >
        <div class="qd-modal" :style="{ '--qd-accent': primaryTypeColor }">
          <div class="qd-header">
            <div class="qd-title-row">
              <div class="qd-sprite-pedestal">
                <img :src="spriteUrl(selectedMon)" :alt="monName(selectedMon)" width="68" height="68" class="qd-sprite" />
              </div>
              <div class="qd-title-meta">
                <div class="pc-meta qd-dex-line">
                  <span class="qd-dex-no">No.{{ formatDexNum(selectedMon) }}</span>
                  <span v-if="!isEn">· {{ selectedMon.nameEn }}</span>
                  <span>· {{ regionName(selectedMon.region) }}</span>
                </div>
                <h3 class="qd-name">{{ monName(selectedMon) }}</h3>
                <div class="qd-types">
                  <span
                    v-for="(tp, i) in selectedMon.types"
                    :key="tp"
                    class="pc-type-pill"
                    :data-type="tp"
                    :style="{ backgroundColor: getTypeColor(tp), color: getTypeTextColor(tp) }"
                  >
                    {{ typeName(tp, selectedMon.typesZh[i]) }}
                  </span>
                  <span v-if="selectedMon.rarity" class="pc-rarity-pill" :class="`is-${selectedMon.rarity}`">{{ rarityLabel(selectedMon.rarity, isEn) }}</span>
                  <span v-if="showCatTag(selectedMon)" class="pc-tag">{{ catDisplayLabel(selectedMon) }}</span>
                  <span v-if="selectedMon.id === 17201" class="pc-badge pc-badge-warn">{{ t('单存档限 1 只 · 不可交易', '1 Per Save · Untradeable') }}</span>
                  <span v-if="monGenus(selectedMon)" class="pc-meta">{{ monGenus(selectedMon) }}</span>
                </div>
              </div>
            </div>

            <div class="qd-head-actions">
              <button
                type="button"
                class="pc-btn pc-btn-sm"
                :class="{ 'qd-caught': caught.has(selectedMon.id) }"
                :aria-label="t('标记已抓', 'Mark caught')"
                :aria-pressed="caught.has(selectedMon.id)"
                @click="toggleDexCaught(selectedMon.id)"
              >
                {{ caught.has(selectedMon.id) ? t('✓ 已抓', '✓ Caught') : t('未抓', 'Uncaught') }}
              </button>
              <button
                v-if="quickDexHistory.length"
                type="button"
                class="pc-btn pc-btn-sm"
                @click="backQuickDex"
              >
                {{ t('← 返回', '← Back') }}
              </button>
              <a
                v-if="hasChallengeGuide(selectedMon.id)"
                :href="challengeHref(selectedMon.id)"
                class="pc-btn pc-btn-sm qd-challenge-btn"
                @click="closeQuickDex"
              >
                {{ t('查看打法配队 →', 'Elite Guide →') }}
              </a>
              <a
                v-if="!isOnPokedexPage"
                :href="fullDexHref(selectedMon.id)"
                class="pc-btn pc-btn-sm"
                :title="t('前往完整图鉴大全页面', 'Open Full Pokédex page')"
                @click="closeQuickDex"
              >
                {{ t('完整图鉴 ↗', 'Full Pokédex ↗') }}
              </a>
              <button ref="closeButton" type="button" class="pc-btn pc-btn-sm" @click="closeQuickDex">{{ t('关闭', 'Close') }}</button>
            </div>
          </div>

          <div class="qd-body">
            <!-- 关联形态切换 -->
            <div v-if="relatedForms.length > 1" class="qd-section qd-forms-box">
              <div class="qd-sec-title">
                {{ tf('关联形态（{n}）', 'Forms ({n})', { n: relatedForms.length }) }}
              </div>
              <div class="qd-forms-list">
                <button
                  v-for="f in relatedForms"
                  :key="f.id"
                  type="button"
                  class="qd-form-chip"
                  :class="{ active: f.id === selectedMon.id }"
                  @click="switchInModal(f.id)"
                >
                  <img :src="spriteUrl(f)" :alt="monName(f)" width="26" height="26" class="qd-form-spr" loading="lazy" />
                  <span>{{ monName(f) }}</span>
                </button>
              </div>
            </div>

            <!-- 桌面双栏总览：左六维分布，右核心 KPI + 口味推荐 -->
            <div class="qd-overview-grid">
              <!-- 六维种族值 -->
              <div class="qd-card-block">
                <div class="qd-sec-head">
                  <span class="qd-sec-title">{{ t('种族值分布', 'Base Stats') }}</span>
                  <span class="qd-bst-chip">BST {{ selectedMon.bst }}</span>
                </div>
                <div class="qd-stat-bars">
                  <div v-for="st in STAT_META" :key="st.key" class="qd-stat-row">
                    <span class="qd-sb-lbl">{{ isEn ? st.en : st.zh }}</span>
                    <span class="qd-sb-num">{{ selectedMon.stats[st.key] }}</span>
                    <div class="qd-sb-track">
                      <div
                        class="qd-sb-fill"
                        :style="{
                          width: `${Math.min(100, Math.round((selectedMon.stats[st.key] / 200) * 100))}%`,
                          backgroundColor: statBarColor(selectedMon.stats[st.key])
                        }"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <!-- 右栏：捕捉参数 + 口味推荐 -->
              <div class="qd-right-col">
                <div class="qd-kpis">
                  <div class="qd-kpi">
                    <div class="pc-kpi-label">{{ selectedMon.catchKind === 'mega' ? t('获取方式', 'Acquisition') : t('单球基础捕获率', 'Base Catch Rate') }}</div>
                    <div class="qd-kpi-val">{{ selectedMon.catchKind === 'mega' ? t('超级进化', 'Mega Evo') : selectedMon.catchPct + '%' }}</div>
                  </div>
                  <div class="qd-kpi">
                    <div class="pc-kpi-label">{{ t('原版捕获度', 'Capture Value') }}</div>
                    <div class="qd-kpi-val">{{ selectedMon.captureRate }}</div>
                  </div>
                  <div class="qd-kpi">
                    <div class="pc-kpi-label">{{ t('种族值总和', 'Base Stat Total') }}</div>
                    <div class="qd-kpi-val">{{ selectedMon.bst }}</div>
                  </div>
                  <div class="qd-kpi">
                    <div class="pc-kpi-label">{{ t('基础经验', 'Base Exp') }}</div>
                    <div class="qd-kpi-val">{{ selectedMon.baseExp }}</div>
                  </div>
                </div>

                <!-- 口味推荐 -->
                <div v-if="dexTaste" class="qd-card-block qd-taste-card">
                  <div class="qd-sec-head">
                    <span class="qd-sec-title">{{ t('图鉴推荐', 'Pokédex Recommendation') }}</span>
                    <span class="pc-badge pc-badge-ok">{{ dexTaste.role }}</span>
                  </div>
                  <div class="qd-taste-lines">
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('首选单满', 'Primary') }}</span>
                      <strong>{{ dexTaste.main }}</strong>
                    </div>
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('备选分摊', 'Secondary') }}</span>
                      <span>{{ dexTaste.sub }}</span>
                    </div>
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('建议嫌弃', 'Disliked') }}</span>
                      <span>{{ dexTaste.hate }}</span>
                    </div>
                  </div>
                  <details class="qd-taste-details">
                    <summary>{{ t('口味加成规则（封顶 +20%）', 'Taste cap & feeding rules') }}</summary>
                    <p class="qd-taste-note">
                      {{
                        t(
                          '彩虹能量方块开启口味后，随机获得 1 项喜欢（+10.0%）和 1 项嫌弃（−20.0%）。喂同味方块，1 颗升到 +10.9%，6 颗升到 +14.9%，16 颗升到 +20.0%。改喂其他口味需 10 颗起步，25 颗封顶。最多 2 项属性获得加成，合计不超过 +20%。',
                          'A Rainbow Pokéblock rolls one Favorite (+10.0%) and one Disliked stat (−20.0%). Feeding matching blocks gives +10.9% at 1, +14.9% at 6, and +20.0% at 16. Switching flavors takes 10 blocks to start and 25 to cap. Up to two stats can be boosted, for a combined maximum of +20%.'
                        )
                      }}
                    </p>
                  </details>
                </div>
                <div v-if="routeTaste" class="qd-card-block qd-taste-card">
                  <div class="qd-sec-head">
                    <span class="qd-sec-title">{{ t('路线配方', 'Growth Route Build') }}</span>
                  </div>
                  <div class="qd-taste-lines">
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('主升', 'Boost') }}</span>
                      <strong>{{ routeTaste.boost }}</strong>
                    </div>
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('嫌弃', 'Penalty') }}</span>
                      <span>{{ routeTaste.penalty }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- 神兽获取方式 -->
            <div v-if="selectedMon.legendInfo" class="qd-section qd-card-block">
              <div class="qd-sec-title">{{ t('神兽获取方式', 'Legendary Location & Unlock') }}</div>
              <div class="qd-kv-list">
                <div><span class="pc-meta">{{ t('地点：', 'Location: ') }}</span><strong>{{ isEn ? selectedMon.legendInfo.placeEn || selectedMon.legendInfo.place : selectedMon.legendInfo.place }}</strong></div>
                <div v-if="selectedMon.legendInfo.roamChapters && !selectedMon.legendInfo.place.includes(selectedMon.legendInfo.roamChapters)">
                  <span class="pc-meta">{{ t('游走刷新章节：', 'Roaming Chapters: ') }}</span><strong>{{ isEn ? selectedMon.legendInfo.roamChaptersEn || selectedMon.legendInfo.roamChapters : selectedMon.legendInfo.roamChapters }}</strong>
                </div>
                <div><span class="pc-meta">{{ t('天气 / 时段：', 'Weather / Time: ') }}</span>{{ isEn ? selectedMon.legendInfo.envEn || selectedMon.legendInfo.env : selectedMon.legendInfo.env }}</div>
                <div><span class="pc-meta">{{ t('解锁条件：', 'Unlock: ') }}</span>{{ isEn ? selectedMon.legendInfo.condEn || selectedMon.legendInfo.cond : selectedMon.legendInfo.cond }}</div>
                <div v-if="selectedMon.legendInfo.elite !== '-'"><span class="pc-meta">{{ t('精英强度系数：', 'Elite Mult: ') }}</span>{{ isEn ? selectedMon.legendInfo.eliteEn || selectedMon.legendInfo.elite : selectedMon.legendInfo.elite }}</div>
              </div>
              <div v-if="hasChallengeGuide(selectedMon.id)" class="qd-legend-cta">
                <a
                  :href="challengeHref(selectedMon.id)"
                  class="pc-btn pc-btn-sm qd-challenge-btn"
                  @click="closeQuickDex"
                >
                  {{ tf('前往精英挑战查看 {name} 打法配队 →', 'View {name} Teams in Elite Challenges →', { name: monName(selectedMon) }) }}
                </a>
              </div>
            </div>

            <div v-if="selectedMon.megaInfo" class="qd-section">
              <div class="qd-sec-title">
                <span>{{ selectedMon.megaInfo.raid ? t('传说超级团体战', 'Legendary Mega Raid') : t('超级进化石获取', 'Mega Stone Acquisition') }}</span>
                <span v-if="selectedMon.rarity" class="pc-meta" style="margin-left: 8px; font-weight: 500;">
                  {{ tf('升阶宝石：{gem}', 'Rank Gem: {gem}', { gem: rarityGemLabel(selectedMon.rarity, isEn) }) }}
                </span>
              </div>
              <div v-if="!selectedMon.megaInfo.raid" class="qd-text"><strong>{{ isEn ? selectedMon.megaInfo.stoneEn : selectedMon.megaInfo.stoneZh }}</strong></div>
              <ul>
                <li v-for="source in (isEn ? selectedMon.megaInfo.sourcesEn : selectedMon.megaInfo.sourcesZh)" :key="source">{{ source }}</li>
              </ul>
            </div>

            <div v-if="monFormNote(selectedMon) && !selectedMon.megaInfo?.raid" class="qd-section">
              <div class="qd-sec-title">{{ t('特殊形态说明', 'Form Notes') }}</div>
              <div class="qd-text">{{ monFormNote(selectedMon) }}</div>
            </div>

            <div v-if="habitatGroups.length" class="qd-section">
              <div class="qd-sec-title">
                {{ preEvolutionSources.length
                  ? t('进化前出没地点（捕获后可进化）', 'Pre-Evolution Habitats')
                  : t('获取与出没地点', 'Habitats & Sources') }}
              </div>
              <div v-if="preEvolutionSources.length" class="qd-chips">
                <button
                  v-for="source in preEvolutionSources"
                  :key="source.id"
                  type="button"
                  class="pc-chip"
                  @click="switchInModal(source.id)"
                >{{ monName(source) }}</button>
              </div>
              <div v-for="{ region, habitats } in habitatGroups" :key="region" class="qd-hab-row">
                <span class="qd-hab-reg">{{ region === 'other' ? t('其他 / 通用', 'Other / General') : regionName(region) }}</span>
                <div class="qd-chips">
                  <span v-for="h in habitats" :key="h" class="pc-tag">{{ h }}</span>
                </div>
              </div>
            </div>

            <!-- 进化链 -->
            <div v-if="selectedMon.evoFrom || selectedMon.evoTo.length" class="qd-section">
              <div class="qd-sec-title">{{ t('进化链', 'Evolution Chain') }}</div>
              <div class="qd-evo-links">
                <button
                  v-if="selectedMon.evoFrom"
                  type="button"
                  class="pc-chip"
                  @click="switchInModal(selectedMon.evoFrom.id)"
                >
                  ← {{ monName(selectedMon.evoFrom) }} ({{ isEn ? selectedMon.evoFrom.condEn || selectedMon.evoFrom.cond : selectedMon.evoFrom.cond }})
                </button>
                <button
                  v-for="e in selectedMon.evoTo"
                  :key="e.id"
                  type="button"
                  class="pc-chip"
                  @click="switchInModal(e.id)"
                >
                  → {{ monName(e) }} ({{ isEn ? e.condEn || e.cond : e.cond }})
                </button>
              </div>
            </div>

            <!-- 代表高威力招式 -->
            <div v-if="selectedMon.topMoves.length" class="qd-section">
              <div class="qd-sec-title">{{ t('代表高威力招式', 'Top High-Power Moves') }}</div>
              <div class="qd-chips">
                <span v-for="m in selectedMon.topMoves" :key="m.nameZh" class="pc-tag">
                  Lv.{{ m.lv }} {{ isEn ? m.nameEn || m.nameZh : m.nameZh }} · {{ typeName(m.type, m.typeZh) }} {{ m.power }}
                </span>
              </div>
            </div>

            <div v-if="monFlavor(selectedMon)" class="qd-section qd-flavor-sec">
              <div class="qd-sec-title">{{ t('图鉴简介', 'Pokédex Entry') }}</div>
              <p class="qd-flavor">
                {{ monFlavor(selectedMon) }}
                <span v-if="selectedMon.height" class="pc-meta">
                  {{ tf('（身高 {h}m · 体重 {w}kg）', ' (Height {h}m · Weight {w}kg)', { h: selectedMon.height, w: selectedMon.weight }) }}
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.qd-pop-enter-active,
.qd-pop-leave-active {
  transition: opacity 0.18s var(--pc-ease);
}

.qd-pop-enter-active .qd-modal,
.qd-pop-leave-active .qd-modal {
  transition: transform 0.2s var(--pc-ease), opacity 0.18s var(--pc-ease);
}

.qd-pop-enter-from,
.qd-pop-leave-to {
  opacity: 0;
}

.qd-pop-enter-from .qd-modal,
.qd-pop-leave-to .qd-modal {
  opacity: 0;
  transform: translateY(8px) scale(0.985);
}

.qd-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.qd-modal {
  width: min(760px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  border-radius: var(--pc-r-lg);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-modal);
}

.qd-caught {
  color: var(--pc-ok);
  border-color: var(--pc-ok);
  background: var(--pc-ok-bg);
}

.qd-header {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px 14px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--pc-border);
  background: linear-gradient(
    130deg,
    color-mix(in srgb, var(--qd-accent, #d94834) 13%, var(--pc-surface)) 0%,
    var(--pc-surface) 62%
  );
}

.qd-title-row {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.qd-sprite-pedestal {
  width: 72px;
  height: 72px;
  border-radius: 16px;
  background: radial-gradient(
    circle at 50% 54%,
    color-mix(in srgb, var(--qd-accent, #d94834) 22%, var(--pc-surface)) 0%,
    color-mix(in srgb, var(--qd-accent, #d94834) 6%, var(--vp-c-bg-soft)) 76%
  );
  border: 1px solid color-mix(in srgb, var(--qd-accent, #d94834) 26%, var(--pc-border));
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: var(--pc-shadow-xs);
}

:global(.dark) .qd-sprite-pedestal {
  background: radial-gradient(
    circle at 50% 54%,
    color-mix(in srgb, var(--qd-accent, #94a3b8) 32%, #243046) 0%,
    #161d2a 78%
  );
}

.qd-title-meta {
  min-width: 0;
}

.qd-dex-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.qd-dex-no {
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.qd-sprite {
  width: 64px;
  height: 64px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.qd-name {
  margin: 2px 0 0 !important;
  font-size: 22px !important;
  font-weight: 800 !important;
  letter-spacing: -0.02em;
  border: none !important;
  padding: 0 !important;
  color: var(--vp-c-text-1);
}

.qd-types {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 5px;
}

.qd-head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex-shrink: 0;
}

.qd-head-actions a {
  display: inline-flex;
  align-items: center;
  text-decoration: none !important;
}

.qd-challenge-btn {
  display: inline-flex;
  align-items: center;
  text-decoration: none !important;
  border-color: var(--vp-c-brand-1) !important;
  background: var(--vp-c-brand-soft) !important;
  color: var(--vp-c-brand-1) !important;
  font-weight: 700 !important;
}

.qd-challenge-btn:hover {
  background: var(--vp-c-brand-1) !important;
  color: #ffffff !important;
}

.qd-body {
  padding: 16px 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.qd-overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
  gap: 12px;
  align-items: stretch;
}

.qd-right-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.qd-card-block {
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.qd-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.qd-bst-chip {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--vp-c-text-1);
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-pill);
  padding: 1px 8px;
  font-variant-numeric: tabular-nums;
}

.qd-kpis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.qd-kpi {
  padding: 9px 12px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
}

.qd-kpi-val {
  font-size: 18px;
  font-weight: 800;
  color: var(--vp-c-text-1);
  line-height: 1.25;
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 680px) {
  .qd-modal-mask {
    padding: 10px;
  }
  .qd-overview-grid {
    grid-template-columns: 1fr;
  }
}

.qd-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.qd-sec-title {
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--vp-c-text-2);
}

.qd-forms-box {
  padding: 10px 12px;
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
}

.qd-forms-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.qd-form-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px 3px 5px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), background-color 0.16s var(--pc-ease);
}

.qd-form-chip:hover {
  border-color: var(--vp-c-brand-1);
}

.qd-form-chip.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-1);
  color: #ffffff;
}

.qd-form-spr {
  width: 26px;
  height: 26px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.qd-stat-bars {
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: center;
  flex: 1;
}

.qd-stat-row {
  display: grid;
  grid-template-columns: 38px 34px 1fr;
  align-items: center;
  gap: 8px;
  font-size: var(--pc-fs-xs);
}

.qd-sb-lbl {
  color: var(--pc-muted);
  font-weight: 600;
}

.qd-sb-num {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--vp-c-text-1);
}

.qd-sb-track {
  height: 8px;
  border-radius: var(--pc-r-pill);
  background: color-mix(in srgb, var(--pc-border) 60%, var(--pc-surface));
  overflow: hidden;
}

.qd-sb-fill {
  height: 100%;
  border-radius: var(--pc-r-pill);
  transition: width 0.24s var(--pc-ease);
}

.qd-taste-card {
  gap: 7px;
}

.qd-taste-lines {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--pc-fs-xs);
  color: var(--vp-c-text-1);
}

.qd-taste-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.qd-taste-k {
  color: var(--pc-muted);
  flex-shrink: 0;
}

.qd-taste-details {
  border-top: 1px dashed var(--pc-border);
  padding-top: 6px;
}

.qd-taste-details summary {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--pc-muted);
  cursor: pointer;
  user-select: none;
}

.qd-taste-details summary:hover {
  color: var(--vp-c-brand-1);
}

.qd-taste-note {
  margin: 6px 0 0;
  font-size: var(--pc-fs-xs);
  line-height: 1.55;
  color: var(--pc-muted);
}

.qd-kv-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--pc-fs-sm);
  line-height: 1.5;
}

.qd-legend-cta {
  margin-top: 4px;
}

.qd-text {
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-1);
}

.qd-chips,
.qd-evo-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.qd-hab-row {
  display: grid;
  grid-template-columns: 7em minmax(0, 1fr);
  align-items: start;
  gap: 6px;
  font-size: var(--pc-fs-xs);
}

.qd-hab-reg {
  padding: 2px 0;
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.qd-flavor-sec {
  padding-top: 10px;
  border-top: 1px solid var(--pc-border);
}

.qd-flavor {
  margin: 0;
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-2);
  line-height: 1.6;
}
</style>
