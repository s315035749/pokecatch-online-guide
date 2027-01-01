<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, withBase } from 'vitepress';
import profiles from '../utils/ja-guide.dex.json';
import pokedexFull from '../../data/pokedex-full.json';
import growth from '../../data/growth-route.json';
import { data as challengeBossIds } from '../utils/challengeBossIds.data';
import metaData from '../../data/meta.json';
import { getTypeTextColor } from '../utils/typeColor';
import { backQuickDex, closeQuickDex, openQuickDex, quickDexHistory, quickDexId } from '../utils/quickDex';
import { guideJa, jaMove, jaName } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';
import PokedexSprite from './PokedexSprite.vue';
import { canBeShiny } from '../utils/specialForms.mjs';
import { rarityGemLabel, rarityLabel, type RarityKey } from '../utils/rarity';
import { dexSheet, formatDexNum, toggleDexCaught, useDexProgress } from '../utils/dexProgress';

const sheetShiny = computed(() => !!dexSheet.value?.shiny);
const caught = useDexProgress(sheetShiny);
const closeButton = ref<HTMLButtonElement | null>(null);
const sheet = ref<HTMLElement | null>(null);
let opener: HTMLElement | null = null;

import type { Acquisition, DexNote, ItemSource } from '../utils/pokedexSearch';

type EvoLink = { id: number; nameZh: string; nameEn?: string; cond: string; condEn?: string; itemSource?: ItemSource };
type MoveBrief = { lv: number; nameZh: string; nameEn?: string; type: string; typeZh: string; typeEn?: string; power: number };
type PowerNote = { label?: string; zh: string; en: string; ja: string };
const powerNotes = (pokedexFull as { powerNotes?: Record<string, PowerNote> }).powerNotes ?? {};
type LegendInfo = {
  shinyUnlock?: DexNote;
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

type DexEntry = Acquisition & {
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
  catchKind: 'wild' | 'legend' | 'roaming' | 'evo' | 'mega' | 'gift';
  evoFrom: EvoLink | null;
  evoTo: EvoLink[];
  habitats: string[];
  habitatsEn?: string[];
  legendInfo: LegendInfo | null;
  megaInfo?: { stoneZh: string; stoneEn: string; sourcesZh: string[]; sourcesEn: string[]; raid?: boolean };
  formNote: string | null;
  formNoteEn?: string | null;
  topMoves: MoveBrief[];
  learnset?: { lv: number; key: string; nameZh: string; nameEn: string; sourceId: number }[];
  winterEgg?: { familyId: number; region: string };
  tasteRec?: TasteRec;
  tasteRecEn?: TasteRec;
  genusZh: string;
  genusEn?: string;
  flavorZh: string;
  flavorEn?: string;
  height: number;
  weight: number;
};

const { isJa, isEn, t, tf, localePath, typeName, regionName } = useLocale();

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

const monName = (p: { id?: number; nameZh: string; nameEn?: string }) => (isJa?.value ? (p.id ? jaName(p.id) : jaMove(p.nameZh)) : isEn.value ? p.nameEn || p.nameZh : p.nameZh);
const monGenus = (p: DexEntry) => (isJa?.value ? profile(p)[0] : isEn.value ? p.genusEn || '' : p.genusZh || '');
const monFlavor = (p: DexEntry) => (isJa?.value ? profile(p)[1] : isEn.value ? p.flavorEn || p.flavorZh : p.flavorZh);
const monFormNote = (p: DexEntry) => (isJa?.value ? guideJa(p.formNote) : isEn.value ? p.formNoteEn ?? p.formNote : p.formNote);
const monHabitats = (p: DexEntry) => (isJa?.value ? p.habitats.map(guideJa) : isEn.value ? (p.habitatsEn?.length ? p.habitatsEn : p.habitats) : p.habitats);

const profile = (p: DexEntry) => (profiles as Record<number, string[]>)[p.num];
const allList = (pokedexFull as { list: DexEntry[] }).list || [];
const byIdMap = new Map<number, DexEntry>(allList.map((p) => [p.id, p]));
const challengeBossIdSet = new Set(challengeBossIds);

const unownSpeciesIds = new Set((pokedexFull as { dexRules?: { unownSpeciesIds: number[] } }).dexRules?.unownSpeciesIds);
const dexNameById = (id: number) => {
  const source = byIdMap.get(id);
  return source ? monName(source) : '#' + id;
};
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

type DayCare = {
  roles: Record<number, string>; hold: Record<string, number>; forest: string[];
  wish: number; shinyEgg: number[];
};
const dayCare = (pokedexFull as { dayCare?: DayCare }).dayCare;
const dayCareNote = computed(() => {
  const id = selectedMon.value?.id;
  if (!id || !dayCare) return;
  if (id === dayCare.wish) return {
    title: t('每日心愿', 'Daily wish', '毎日のお願い'),
    text: t('持有基拉祈后，每天点一次飞过屏幕的基拉祈即可许愿，无需放进培育屋。按巴黎日期重置。奖品和概率见游戏内资料页。',
      'Once you own Jirachi, tap it as it flies across the screen to make one wish per Paris day. No Day Care slot is needed. See its in-game profile for rewards and odds.',
      'ジラーチを持っていれば、画面を飛ぶジラーチをタップして毎日1回お願いできます。育て屋に預ける必要はありません。パリの日付でリセットされます。報酬と確率はゲーム内の詳細画面で確認できます。')
  };
  const role = dayCare.roles[id];
  if (!role) return;
  const effect: Record<string, string> = {
    eggs: tf('普通色百变怪放专属位即可生蛋，不占辅助位。异色百变怪在辅助位也能生蛋，且提高异色蛋概率（无阶至 V 阶依次为 {rates}）。',
      'Regular Ditto enables eggs in its own slot without using a support slot. Shiny Ditto in a support slot also enables eggs and boosts Shiny egg odds (unranked to V: {rates}).',
      { rates: dayCare.shinyEgg.map(n => '×' + n).join(' / ') },
      '通常のメタモンは専用枠でタマゴを作れます。色違いのメタモンはサポート枠でもタマゴを作れ、色違いの確率が上がります（ランクなし～Vの順に{rates}）。'),
    hatch: t('缩短孵化时间，有机会一次产下两颗蛋。', 'Shortens hatch time and gives a chance of two eggs at once.', 'ふか時間が短くなり、タマゴが一度に2個見つかることがあります。'),
    level: t('提高孵出时的等级。', 'Raises the level of newly hatched Pokémon.', '生まれたポケモンのレベルが上がります。'),
    juice: t('增强树果效果。', 'Makes Berries more effective.', 'きのみの効果を高めます。'),
    find: t('寻找树果。', 'Finds Berries.', 'きのみを探します。'),
    seek: t('寻找特定树果。', 'Finds a specific Berry.', '特定のきのみを探します。'),
    xp: t('提升所有寄放成员的经验。', 'Boosts XP for all deposited Pokémon.', '預けた全員の経験値が増えます。'),
    typexp: t('提升指定属性寄放成员的经验。', 'Boosts XP for deposited Pokémon of certain types.', '預けた特定タイプのポケモンの経験値が増えます。'),
    money: t('带回金币。', 'Brings back money.', 'お金を持ち帰ります。'),
    sweet: t('带回神奇糖果。', 'Brings back Rare Candies.', 'ふしぎなアメを持ち帰ります。'),
    candy: t('带回经验糖果。', 'Brings back Exp. Candies.', 'けいけんアメを持ち帰ります。'),
    geode: t('带回晶洞。', 'Brings back Geodes.', 'ジオードを持ち帰ります。'),
    copy: t('使可搭配的另一只辅助效果翻倍。', 'Doubles a compatible partner’s effect.', '相性のよいもう一匹のサポート効果を2倍にします。'),
    away: t('延长离线获得经验的时间。', 'Extends offline XP time.', 'オフラインで経験値を得られる時間が延びます。'),
    spare: t('自动喂食背包中的树果。', 'Feeds Berries from your Bag.', 'バッグのきのみを自動で与えます。'),
    lift: t('使可搭配的另一只辅助效果提高一阶，最高 VI 阶。', 'Boosts a compatible partner’s effect by one rank, up to VI.', '相性のよいもう一匹のサポート効果を1ランク上げます（最大VI）。'),
    polish: t('搭配晶洞辅助，使带回的晶洞提升一档，最高稀有。', 'Pair with a Geode finder to upgrade its Geodes by one tier, up to Rare.', 'ジオードを探す仲間と組むと、持ち帰るジオードのレア度が1段階上がります（最大レア）。')
  };
  const badge = dayCare.forest.includes(role) && t('需要森林徽章。', 'Requires the Forest Badge.', 'フォレストバッジが必要です。');
  const hours = dayCare.hold[role];
  const stay = hours
    ? tf('放入辅助位后至少停留 {n} 小时。', 'Minimum stay in a support slot: {n} hours.', { n: hours }, 'サポート枠に入れると{n}時間は引き取れません。')
    : ['find', 'seek', 'sweet', 'candy', 'geode'].includes(role)
      ? t('可随时取回，寻找进度会重置。', 'Withdraw anytime. Searches restart from scratch.', 'いつでも引き取れます。探索の進み具合はリセットされます。')
      : t('可随时取回。', 'Withdraw anytime.', 'いつでも引き取れます。');
  return { title: t('培育屋辅助', 'Day Care support', '育て屋のサポート'), text: [badge, effect[role], stay].filter(Boolean).join(isEn.value ? ' ' : '') };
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

const noteText = (note: DexNote) => isJa?.value ? guideJa(note.zh) : isEn.value ? note.en : note.zh;
const changesPlate = computed(() => selectedMon.value?.num === 493 && selectedMon.value.id !== 493);
const guideLinks = computed(() => (selectedMon.value?.guideLinks || []).filter(path => path !== '/reference/honey-tree')
  .map(path => path === '/guide/world-boss' ? '/guide/legendary-challenges?mode=world-boss' : path));
function guideLabel(path: string) {
  if (path === '/guide/world-boss' || path.includes('mode=world-boss')) return t('查看世界首领', 'View World Boss', 'ワールドボスを見る');
  if (path === '/guide/underground') return t('查看地下通道', 'View Underground', '地下通路を見る');
  return t('查看解密方法', 'View puzzle and quest guide', '謎解きを見る');
}

const showHoneyTreeGuide = computed(() =>
  !route.path.includes('/reference/honey-tree') &&
  habitatGroups.value.some(group => group.habitats.some(h => /甜甜蜜树|Honey Tree/.test(h)))
);

const dexTaste = computed(() => {
  const taste = selectedMon.value?.tasteRec;
  if (!isJa?.value || !taste) return isEn.value ? selectedMon.value?.tasteRecEn : taste;
  return { role: guideJa(taste.role), main: guideJa(taste.main), sub: guideJa(taste.sub), hate: guideJa(taste.hate) };
});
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
    return t(`${zh}（${stat.zh} ${modifier}）`, `${en} (${stat.en} ${modifier})`, `${guideJa(zh)}（${guideJa(stat.zh)} ${modifier}）`);
  };
  return { boost: describe(boost, '+20%'), penalty: describe(penalty, '−20%') };
});

const isOnPokedexPage = computed(() => route.path.includes('/reference/pokedex'));
const boxState = computed(() => selectedMon.value && dexSheet.value?.imageState(selectedMon.value.id));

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
    if (bc === 'legendary') return t('传说·形态', 'Legendary Form', '伝説・別の姿');
    if (bc === 'mythical') return t('幻兽·形态', 'Mythical Form', '幻・別の姿');
  }
  const c = CAT_LABEL[p.cat];
  return c ? (isJa?.value ? guideJa(c.zh) : isEn.value ? c.en : c.zh) : p.cat;
}

function showCatTag(p: DexEntry): boolean {
  if (p.cat === 'regular') return false;
  if (p.rarity && catDisplayLabel(p) === rarityLabel(p.rarity, isEn.value, isJa?.value)) return false;
  return true;
}

function getTypeColor(key: string) {
  return typeMap[key]?.color || '#64748b';
}

const primaryTypeColor = computed(() =>
  selectedMon.value ? getTypeColor(selectedMon.value.types[0] || '') : '#d94834'
);

// Scenery follows the primary type, not the recorded encounter location.
const typeScenes: Record<string, string> = {
  normal: 'flower', grass: 'forest', bug: 'forest', fairy: 'flower', electric: 'flower',
  fire: 'desert', ground: 'desert', rock: 'desert', fighting: 'desert',
  water: 'sea', flying: 'sea', ice: 'snow', steel: 'snow',
  poison: 'moon', psychic: 'moon', ghost: 'moon', dark: 'moon', dragon: 'moon'
};
const sceneUrl = computed(() => withBase(`/home/${typeScenes[selectedMon.value?.types[0] ?? ''] ?? 'forest'}.png`));

const evolutions = computed(() => {
  const mon = selectedMon.value;
  if (!mon) return [];
  return [
    ...(mon.evoFrom ? [{ link: mon.evoFrom, previous: true }] : []),
    ...mon.evoTo.map(link => ({ link, previous: false }))
  ];
});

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

function closeForGuideLink() {
  // On the dex, let the route watcher close the modal after the router saves the source URL.
  if (!isOnPokedexPage.value) closeQuickDex();
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && selectedMon.value) {
    closeQuickDex();
  }
}

async function focusSheet() {
  await nextTick();
  if (!sheet.value) return;
  sheet.value.scrollTop = 0;
  if (!sheet.value.contains(document.activeElement)) {
    closeButton.value?.focus({ preventScroll: true });
  }
}

watch(quickDexId, focusSheet);
onMounted(() => {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  isMounted.value = true;
  void focusSheet();
  window.addEventListener('keydown', onKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  if (opener?.isConnected) opener.focus({ preventScroll: true });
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
        :aria-label="tf('{name} 临时图鉴', '{name} Quick Pokédex', { name: monName(selectedMon) }, '{name}のクイック図鑑')"
        @click.self="closeQuickDex"
      >
        <div ref="sheet" class="qd-modal" :style="{ '--qd-accent': primaryTypeColor }">
          <div class="qd-header">
            <h3 class="qd-name" aria-live="polite">
              {{ monName(selectedMon) }}
              <span class="qd-dex-no">No.{{ formatDexNum(selectedMon) }}</span>
            </h3>

            <div class="qd-head-actions">
              <span v-if="sheetShiny && !canBeShiny(selectedMon.id)" class="pc-meta">{{ t('仅普通色', 'Non-Shiny only', '通常色のみ') }}</span>
              <span v-else-if="boxState" class="pc-meta" :class="{ 'qd-caught': boxState === 'caught' }">
                {{ boxState === 'caught' ? t('已持有', 'Owned', '所持中') : boxState === 'seen' ? t('见过或曾持有', 'Seen or previously owned', '発見済み・過去に所持') : t('未知', 'Unknown', '未発見') }}
              </span>
              <button
                v-if="!dexSheet?.fromBox && (!sheetShiny || canBeShiny(selectedMon.id))"
                type="button"
                class="pc-btn pc-btn-sm"
                :class="{ 'qd-caught': caught.has(selectedMon.id) }"
                :aria-label="t('标记已抓', 'Mark caught', '捕獲済みにする')"
                :aria-pressed="caught.has(selectedMon.id)"
                @click="toggleDexCaught(selectedMon.id, sheetShiny)"
              >
                {{ caught.has(selectedMon.id) ? t('✓ 已抓', '✓ Caught', '✓ 捕獲済み') : t('未抓', 'Uncaught', '未捕獲') }}
              </button>
              <button
                v-if="quickDexHistory.length"
                type="button"
                class="pc-btn pc-btn-sm"
                @click="backQuickDex"
              >
                {{ t('← 返回', '← Back', '← 戻る') }}
              </button>
              <a
                v-if="hasChallengeGuide(selectedMon.id) && !selectedMon.legendInfo"
                :href="challengeHref(selectedMon.id)"
                class="pc-btn pc-btn-sm qd-challenge-btn"
                @click="closeForGuideLink"
              >
                {{ t('查看打法配队 →', 'Elite Guide →', '攻略編成を見る →') }}
              </a>
              <a
                v-if="!isOnPokedexPage"
                :href="fullDexHref(selectedMon.id)"
                class="pc-btn pc-btn-sm"
                :title="t('前往完整图鉴大全页面', 'Open Full Pokédex page', '図鑑の詳細ページへ')"
                @click="closeForGuideLink"
              >
                {{ t('完整图鉴 ↗', 'Full Pokédex ↗', '図鑑を開く ↗') }}
              </a>
              <button ref="closeButton" type="button" class="pc-btn pc-btn-sm" @click="closeQuickDex">{{ t('关闭', 'Close', '閉じる') }}</button>
            </div>
          </div>

          <div class="qd-body">
            <div class="qd-title-row">
              <div class="qd-scene">
                <img :src="sceneUrl" class="qd-landscape" alt="" width="96" height="38" />
                <PokedexSprite :mon-id="selectedMon.id" :shiny="sheetShiny && canBeShiny(selectedMon.id)" :alt="monName(selectedMon)" width="112" height="112" class="qd-sprite" />
              </div>
              <div class="qd-title-meta">
                <div class="qd-types">
                  <span
                    v-for="(tp, i) in selectedMon.types"
                    :key="tp"
                    class="pc-type-pill"
                    :data-type="tp"
                    :style="{ backgroundColor: getTypeColor(tp), color: getTypeTextColor(tp) }"
                  >{{ typeName(tp, selectedMon.typesZh[i]) }}</span>
                  <strong v-if="selectedMon.rarity">{{ rarityLabel(selectedMon.rarity, isEn, isJa) }}</strong>
                  <span v-if="showCatTag(selectedMon)">{{ catDisplayLabel(selectedMon) }}</span>
                  <span>{{ regionName(selectedMon.region) }}</span>
                </div>
                <div class="qd-dex-line">
                  <span v-if="!isEn">{{ selectedMon.nameEn }}</span>
                  <span v-if="monGenus(selectedMon)">{{ monGenus(selectedMon) }}</span>
                  <span v-if="selectedMon.height" class="qd-size">{{ tf('身高 {h}m · 体重 {w}kg', 'Height {h}m · Weight {w}kg', { h: selectedMon.height, w: selectedMon.weight }, '高さ {h}m・重さ {w}kg') }}</span>
                </div>
                <strong v-if="selectedMon.id === 17201">{{ t('单存档限 1 只 · 不可交易', 'One per save · Untradeable', 'セーブごとに1匹限定・交換不可') }}</strong>
                <dl class="qd-figures">
                  <div>
                    <template v-if="selectedMon.megaInfo?.raid">
                      <dt>{{ t('团战单球捕获率', 'Raid catch rate per Ball', 'レイドでの1球の捕獲率') }}</dt>
                      <dd>{{ selectedMon.catchPct }}%</dd>
                    </template>
                    <template v-else-if="selectedMon.catchKind === 'gift'">
                      <dt>{{ t('获取方式', 'Acquisition', '入手方法') }}</dt>
                      <dd>{{ t('活动赠送', 'Event gift', 'イベント配布') }}</dd>
                    </template>
                    <template v-else-if="changesPlate || selectedMon.catchKind === 'mega'">
                      <dt>{{ t('获取方式', 'Acquisition', '入手方法') }}</dt>
                      <dd>{{ changesPlate ? t('石板转换', 'Plate change', 'プレートで変更') : t('超级进化', 'Mega evolution', 'メガシンカ') }}</dd>
                    </template>
                    <template v-else>
                      <dt>{{ t('单球基础捕获率', 'Base catch rate', '1球の基本捕獲率') }}</dt>
                      <dd>{{ selectedMon.catchPct }}%</dd>
                    </template>
                  </div>
                  <div v-if="selectedMon.catchKind !== 'gift'"><dt>{{ t('原版捕获度', 'Capture value', '原作の捕捉率') }}</dt><dd>{{ selectedMon.captureRate }}</dd></div>
                  <div><dt>{{ t('基础经验', 'Base Exp', '基礎経験値') }}</dt><dd>{{ selectedMon.baseExp }}</dd></div>
                </dl>
              </div>
            </div>
            <div v-if="relatedForms.length > 1" class="qd-section qd-forms-box">
              <div class="qd-sec-title">
                {{ tf('关联形态（{n}）', 'Forms ({n})', { n: relatedForms.length }, '関連する姿（{n}）') }}
              </div>
              <div class="qd-forms-list">
                <button
                  v-for="f in relatedForms"
                  :key="f.id"
                  type="button"
                  class="qd-form-chip"
                  :aria-pressed="f.id === selectedMon.id"
                  :class="{ active: f.id === selectedMon.id }"
                  @click="switchInModal(f.id)"
                >
                  <PokedexSprite :mon-id="f.id" :shiny="sheetShiny && canBeShiny(f.id)" alt="" width="32" height="32" class="qd-form-spr" loading="lazy" />
                  <span>{{ monName(f) }}</span>
                </button>
              </div>
            </div>

            <div v-if="unownSpeciesIds.has(selectedMon.id)" class="qd-form-note">
              {{ t('捕获任一形态即可在城都图鉴中计入未知图腾。收集全部形态仍需分别捕获 28 种。', 'Any form counts toward the Johto Pokédex. To complete the Unown collection, catch all 28 forms separately.', 'どの姿でも1匹捕まえるとジョウト図鑑のアンノーンに登録されます。全種類の収集には28種類をそれぞれ捕まえる必要があります。') }}
            </div>
            <div v-if="monFormNote(selectedMon) && !selectedMon.megaInfo?.raid" class="qd-form-note">
              <strong>{{ t('特殊形态说明', 'Form notes', '特殊な姿の説明') }}</strong> {{ monFormNote(selectedMon) }}
            </div>
            <div v-if="dayCareNote" class="qd-form-note qd-day-care">
              <strong>{{ dayCareNote.title }}</strong> {{ dayCareNote.text }}
            </div>

            <div class="qd-overview-grid" :class="{ 'qd-stats-only': !evolutions.length }">
              <!-- 六维种族值 -->
              <div class="qd-card-block">
                <div class="qd-sec-head">
                  <span class="qd-sec-title">{{ t('种族值分布', 'Base Stats', '種族値の内訳') }}</span>
                  <strong class="qd-total">{{ tf('总和 {n}', 'BST {n}', { n: selectedMon.bst }, '合計 {n}') }}</strong>
                </div>
                <div class="qd-stat-bars">
                  <div v-for="st in STAT_META" :key="st.key" class="qd-stat-row">
                    <span class="qd-sb-lbl">{{ isJa ? guideJa(st.zh) : isEn ? st.en : st.zh }}</span>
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

              <section v-if="evolutions.length" class="qd-section qd-evolution">
                <h4 class="qd-sec-title">{{ t('进化链', 'Evolution', '進化系統') }}</h4>
                <template v-for="{ link, previous } in evolutions" :key="`${selectedMon.id}:${link.id}`">
                <button
                  type="button"
                  class="qd-evo-link"
                  @click="switchInModal(link.id)"
                >
                  <PokedexSprite v-if="byIdMap.has(link.id)" :shiny="sheetShiny" :mon-id="link.id" alt="" width="44" height="44" loading="lazy" />
                  <span>
                    <span>{{ previous ? t('进化前', 'Evolves from', '進化前') : t('进化后', 'Evolves into', '進化後') }}</span>
                    <strong>{{ monName(link) }}</strong>
                    <span class="qd-condition">{{ isJa ? guideJa(link.cond) : isEn ? link.condEn || link.cond : link.cond }}</span>
                  </span>
                </button>
                <details v-if="link.itemSource" class="qd-source" :open="evolutions.length <= 2">
                  <summary>{{ t('道具来源', 'Item source', 'どうぐの入手先') }} · {{ isJa ? guideJa(link.cond) : isEn ? link.condEn || link.cond : link.cond }}</summary>
                  <div>{{ noteText(link.itemSource.first) }}</div>
                  <div v-if="link.itemSource.repeat">{{ noteText(link.itemSource.repeat) }}</div>
                  <a v-if="link.itemSource.underground" :href="withBase(localePath('/guide/underground'))" @click="closeForGuideLink">{{ guideLabel('/guide/underground') }}</a>
                </details>
                </template>
              </section>
            </div>

            <details v-if="dexTaste || routeTaste" :key="selectedMon.id" class="qd-extra" open>
              <summary>{{ routeTaste ? t('路线配方与口味推荐', 'Growth route and taste recommendations', 'ルート別レシピとおすすめの味') : t('口味推荐', 'Taste recommendations', 'おすすめの味') }}</summary>
              <div class="qd-taste-grid">
                <div v-if="dexTaste" class="qd-card-block qd-taste-card">
                  <div class="qd-sec-head">
                    <span class="qd-sec-title">{{ t('图鉴推荐', 'Pokédex Recommendation', '図鑑のおすすめ') }}</span>
                    <span class="pc-badge pc-badge-ok">{{ dexTaste.role }}</span>
                  </div>
                  <div class="qd-taste-lines">
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('首选单满', 'Primary', '第1候補・1能力を最大に') }}</span>
                      <strong>{{ dexTaste.main }}</strong>
                    </div>
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('备选分摊', 'Secondary', '第2候補・分配') }}</span>
                      <span>{{ dexTaste.sub }}</span>
                    </div>
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('建议嫌弃', 'Disliked', '苦手にする味') }}</span>
                      <span>{{ dexTaste.hate }}</span>
                    </div>
                  </div>
                  <details class="qd-taste-details">
                    <summary>{{ t('口味加成规则（封顶 +20%）', 'Taste cap & feeding rules', '味のボーナス（上限+20%）') }}</summary>
                    <p class="qd-taste-note">
                      {{
                        t(
                          '彩虹能量方块随机开启 1 项喜欢（+10%）和 1 项嫌弃（−20%）。同味方块喂 1 颗升到 +10.9%，6 颗升到 +14.9%，16 颗升到 +20%。转喂其他非嫌弃口味时，原加成逐步降低，新加成从第 1 颗开始生效。最多同时提升 2 项，合计上限 +20%。',
                          'A Rainbow Pokéblock rolls one favorite (+10%) and one dislike (−20%). Matching blocks give +10.9% after 1, +14.9% after 6 and +20% after 16. Switching to another allowed flavor lowers the original bonus and raises the new one from the first block. Up to two stats can be boosted, with a combined cap of +20%.', '虹色のポロックで好きな味1つ（+10%）と苦手な味1つ（−20%）がランダムに決まります。同じ味のポロック1個で+10.9%、6個で+14.9%、16個で+20%。苦手以外の別の味に変えると元の効果が徐々に下がり、新しい効果は1個目から反映されます。最大2能力、合計+20%までです。'
                        )
                      }}
                    </p>
                  </details>
                </div>
                <div v-if="routeTaste" class="qd-card-block qd-taste-card">
                  <div class="qd-sec-head">
                    <span class="qd-sec-title">{{ t('路线配方', 'Growth Route Build', 'ルート別レシピ') }}</span>
                  </div>
                  <div class="qd-taste-lines">
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('主升', 'Boost', '主に上げる能力') }}</span>
                      <strong>{{ routeTaste.boost }}</strong>
                    </div>
                    <div class="qd-taste-row">
                      <span class="qd-taste-k">{{ t('嫌弃', 'Penalty', '苦手') }}</span>
                      <span>{{ routeTaste.penalty }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </details>

            <!-- 神兽获取方式 -->
            <div v-if="selectedMon.legendInfo" class="qd-section qd-card-block">
              <div class="qd-sec-title">{{ t('神兽获取方式', 'Legendary Location & Unlock', '伝説・幻の入手方法') }}</div>
              <div class="qd-kv-list">
                <div><span class="pc-meta">{{ t('地点：', 'Location: ', '場所：') }}</span><strong>{{ isJa ? guideJa(selectedMon.legendInfo.place) : isEn ? selectedMon.legendInfo.placeEn || selectedMon.legendInfo.place : selectedMon.legendInfo.place }}</strong></div>
                <div v-if="selectedMon.legendInfo.roamChapters && !selectedMon.legendInfo.place.includes(selectedMon.legendInfo.roamChapters)">
                  <span class="pc-meta">{{ t('游走刷新章节：', 'Roaming Chapters: ', '徘徊するチャプター：') }}</span><strong>{{ isJa ? guideJa(selectedMon.legendInfo.roamChapters) : isEn ? selectedMon.legendInfo.roamChaptersEn || selectedMon.legendInfo.roamChapters : selectedMon.legendInfo.roamChapters }}</strong>
                </div>
                <div><span class="pc-meta">{{ t('天气 / 时段：', 'Weather / Time: ', '天気 / 時間帯：') }}</span>{{ isJa ? guideJa(selectedMon.legendInfo.env) : isEn ? selectedMon.legendInfo.envEn || selectedMon.legendInfo.env : selectedMon.legendInfo.env }}</div>
                <div><span class="pc-meta">{{ selectedMon.legendInfo.shinyUnlock ? t('普通：', 'Regular: ', '通常色：') : t('解锁条件：', 'Unlock: ', '解放条件：') }}</span>{{ isJa ? guideJa(selectedMon.legendInfo.cond) : isEn ? selectedMon.legendInfo.condEn || selectedMon.legendInfo.cond : selectedMon.legendInfo.cond }}</div>
                <div v-if="selectedMon.legendInfo.shinyUnlock"><span class="pc-meta">{{ t('异色：', 'Shiny: ', '色違い：') }}</span>{{ noteText(selectedMon.legendInfo.shinyUnlock) }}</div>
                <div v-if="selectedMon.legendInfo.elite !== '-'"><span class="pc-meta">{{ t('精英强度系数：', 'Elite Mult: ', 'エリートの強さ倍率：') }}</span>{{ isJa ? guideJa(selectedMon.legendInfo.elite) : isEn ? selectedMon.legendInfo.eliteEn || selectedMon.legendInfo.elite : selectedMon.legendInfo.elite }}</div>
              </div>
              <div v-if="hasChallengeGuide(selectedMon.id)" class="qd-legend-cta">
                <a
                  :href="challengeHref(selectedMon.id)"
                  class="pc-btn pc-btn-sm qd-challenge-btn"
                  @click="closeQuickDex"
                >
                  {{ tf('前往精英挑战查看 {name} 打法配队 →', 'View {name} Teams in Elite Challenges →', { name: monName(selectedMon) }, 'エリートチャレンジで{name}の攻略編成を見る →') }}
                </a>
              </div>
            </div>

            <div v-if="selectedMon.megaInfo" class="qd-section">
              <div class="qd-sec-title">
                <span>{{ selectedMon.megaInfo.raid ? t('传说超级团体战', 'Legendary Mega Raid', '伝説メガレイド') : t('超级进化石获取', 'Mega Stone Acquisition', 'メガストーンの入手方法') }}</span>
                <span v-if="selectedMon.rarity" class="pc-meta" style="margin-left: 8px; font-weight: 500;">
                  {{ tf('升阶宝石：{gem}', 'Rank Gem: {gem}', { gem: rarityGemLabel(selectedMon.rarity, isEn, isJa) }, '昇格用の宝石：{gem}') }}
                </span>
              </div>
              <div v-if="!selectedMon.megaInfo.raid" class="qd-text"><strong>{{ isJa ? guideJa(selectedMon.megaInfo.stoneZh) : isEn ? selectedMon.megaInfo.stoneEn : selectedMon.megaInfo.stoneZh }}</strong></div>
              <ul>
                <li v-for="source in (isJa ? selectedMon.megaInfo.sourcesZh.map(guideJa) : isEn ? selectedMon.megaInfo.sourcesEn : selectedMon.megaInfo.sourcesZh)" :key="source">{{ source }}</li>
              </ul>
            </div>

            <div v-if="selectedMon.winterEgg || selectedMon.questSteps || selectedMon.acquisition || selectedMon.tradeInfo || guideLinks.length" class="qd-section qd-source">
              <div v-if="selectedMon.questSteps"><strong>{{ t('任务前置：', 'Quest: ', '前提クエスト：') }}</strong>{{ noteText(selectedMon.questSteps) }}</div>
              <div v-if="selectedMon.winterEgg">
                {{ tf('连接卡洛斯后，可从圣诞礼物的冬季蛋中获得{name}家族的宝可梦。', 'Once Kalos is linked, a winter egg from Christmas Gifts can give a Pokémon from the {name} family.', { name: dexNameById(selectedMon.winterEgg.familyId) }, 'カロスと接続すると、クリスマスプレゼントの冬のタマゴから{name}の進化系統のポケモンを入手できます。') }}
              </div>
              <div v-if="selectedMon.acquisition" class="qd-acquisition">{{ noteText(selectedMon.acquisition) }}</div>
              <div v-if="selectedMon.tradeInfo">{{ noteText(selectedMon.tradeInfo) }}</div>
              <div v-if="guideLinks.length" class="qd-chips">
                <a v-for="path in guideLinks" :key="path" :href="withBase(localePath(path))" @click="closeForGuideLink">{{ guideLabel(path) }}</a>
              </div>
            </div>

            <div v-if="habitatGroups.length" class="qd-section">
              <div class="qd-sec-title">
                {{ preEvolutionSources.length
                  ? t('进化前出没地点（捕获后可进化）', 'Pre-Evolution Habitats', '進化前の出現場所（捕獲後に進化可能）')
                  : t('获取与出没地点', 'Habitats & Sources', '入手方法と出現場所') }}
              </div>
              <a
                v-if="showHoneyTreeGuide"
                :href="withBase(localePath('/reference/honey-tree'))"
                class="pc-btn pc-btn-sm"
                @click="closeForGuideLink"
              >{{ t('查看甜甜蜜树位置与轮换日期', 'View Honey Tree locations and dates', 'あまいミツの木の場所と日程を見る') }}</a>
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
                <span class="qd-hab-reg">{{ region === 'other' ? t('其他 / 通用', 'Other / General', 'その他・共通') : regionName(region) }}</span>
                <div class="qd-sites">
                  <span v-for="h in habitats.slice(0, 3)" :key="h">{{ h }}</span>
                  <details v-if="habitats.length > 3" :key="selectedMon.id">
                    <summary>{{ tf('另有 {n} 处', '{n} more locations', { n: habitats.length - 3 }, 'ほか{n}か所') }}</summary>
                    <span v-for="h in habitats.slice(3)" :key="h">{{ h }}</span>
                  </details>
                </div>
              </div>
            </div>

            <details v-if="selectedMon.topMoves.length" class="qd-extra">
              <summary>{{ t('代表高威力招式', 'High-power moves', '主な高威力技') }}</summary>
              <div v-for="m in selectedMon.topMoves" :key="m.nameZh" class="qd-move">
                <span>Lv.{{ m.lv }}</span>
                <strong>{{ monName(m) }}</strong>
                <span>{{ typeName(m.type, m.typeZh) }}</span>
                <span class="qd-power">{{ tf('威力 {n}', 'Power {n}', { n: powerNotes[m.nameZh]?.label ?? m.power }, '威力 {n}') }}</span>
                <span v-if="powerNotes[m.nameZh]" class="qd-power-rule pc-meta">{{ t(powerNotes[m.nameZh].zh, powerNotes[m.nameZh].en, powerNotes[m.nameZh].ja) }}</span>
              </div>
            </details>

            <details v-if="selectedMon.learnset?.length" :key="selectedMon.id" class="qd-extra">
              <summary>{{ t('升级招式（含进化前招式）', 'Level-up moves, including earlier evolutions', 'レベルアップで覚える技（進化前を含む）') }}</summary>
              <div v-for="m in selectedMon.learnset" :key="m.key" class="qd-learn">
                <span>Lv.{{ m.lv }}</span>
                <strong>{{ monName(m) }}</strong>
                <span v-if="m.sourceId !== selectedMon.id" class="pc-meta">{{ dexNameById(m.sourceId) }}</span>
              </div>
            </details>

            <details v-if="monFlavor(selectedMon)" class="qd-extra">
              <summary>{{ t('图鉴简介', 'Pokédex entry', '図鑑の説明') }}</summary>
              <p class="qd-flavor">
                {{ monFlavor(selectedMon) }}
              </p>
            </details>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.qd-acquisition { white-space: pre-line; }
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
  /* Teleport puts the sheet outside the atlas variables on .VPDoc. */
  --accent: color-mix(in srgb, var(--qd-accent) 34%, var(--vp-c-text-1));
  --keyline: color-mix(in srgb, var(--qd-accent) 35%, var(--pc-border));
  --tint: color-mix(in srgb, var(--qd-accent) 10%, var(--pc-surface));
  --pc-fs-xs: 13px;
  --pc-fs-sm: 14px;
  width: min(780px, 100%);
  max-height: 90vh;
  max-height: min(92dvh, 100%);
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
  border-radius: 8px;
  border: 1px solid var(--keyline);
  border-top: 4px solid var(--qd-accent);
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  color: var(--vp-c-text-1);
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
  align-items: center;
  gap: 6px 14px;
  padding: 10px 20px;
  border-bottom: 1px solid var(--keyline);
  background: var(--tint);
}

.qd-title-row {
  display: grid;
  grid-template-columns: 40% minmax(0, 1fr);
  align-items: center;
  gap: 18px;
}

.qd-scene {
  display: grid;
  place-items: center;
  position: relative;
  isolation: isolate;
  background: var(--tint);
  border-radius: 6px;
  overflow: hidden;
  aspect-ratio: 96 / 38;
  min-height: 116px;
  width: 100%;
  box-shadow: 0 2px var(--keyline);
}
.qd-landscape {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  object-fit: cover;
  image-rendering: pixelated;
}
.qd-figures {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin: 10px 0 0;
  border-top: 1px dashed var(--keyline);
  padding-top: 8px;
}
.qd-figures dt, .qd-dex-line { color: var(--vp-c-text-2); font-size: 13px; }
.qd-figures dd { margin: 0; color: var(--accent); font-size: 16px; font-weight: 750; }
.qd-modal .pc-btn, .qd-modal .pc-chip {
  min-height: 36px;
  max-width: 100%;
  white-space: normal;
  font-size: 13px;
  line-height: 1.4;
  border-radius: 5px;
  height: auto;
}
.qd-modal :is(button, summary, a):focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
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
  display: inline-block;
  color: var(--accent);
  font-size: 14px;
  font-weight: 700;
}

.qd-sprite {
  width: 112px;
  height: 112px;
  filter: drop-shadow(0 2px 0 rgb(20 27 35 / 32%));
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.qd-name {
  margin: 2px 0 0 !important;
  font-size: 22px !important;
  font-weight: 800 !important;
  letter-spacing: 0;
  line-height: 1.25;
  border: none !important;
  padding: 0 !important;
  color: var(--vp-c-text-1);
}

.qd-types {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-bottom: 4px;
}
.qd-types .pc-type-pill { font-size: 13px; }

.qd-head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  max-width: 100%;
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
  gap: 18px;
  align-items: start;
  border-block: 1px solid var(--keyline);
  padding-block: 14px;
}
.qd-overview-grid.qd-stats-only { grid-template-columns: minmax(0, 1fr); }
.qd-stats-only .qd-stat-bars { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 24px; }
.qd-total { color: var(--accent); font-size: 16px; }
.qd-evo-link {
  display: flex;
  gap: 10px;
  align-items: center;
  text-align: start;
  padding: 6px 8px;
  border-left: 3px solid var(--keyline);
  background: var(--tint);
  color: var(--vp-c-text-2);
  font-size: 13px;
  cursor: pointer;
}
.qd-evo-link:hover { border-color: var(--accent); }
.qd-evo-link img { image-rendering: pixelated; flex: none; }
.qd-evo-link strong { margin-left: 6px; color: var(--vp-c-text-1); font-size: 14px; }
.qd-condition { display: block; color: var(--accent); font-weight: 650; }
.qd-extra { border-bottom: 1px dashed var(--keyline); padding-bottom: 6px; }
.qd-extra > summary, .qd-sites summary { cursor: pointer; color: var(--accent); font-weight: 650; padding-block: 6px; }
.qd-extra[open] > summary { margin-bottom: 6px; }
.qd-learn {
  display: grid;
  grid-template-columns: 4em 1fr minmax(0, 40%);
  gap: 6px;
  padding-block: 3px;
  overflow-wrap: anywhere;
}
.qd-learn .pc-meta { text-align: end; }
.qd-move {
  display: grid;
  grid-template-columns: 3.5em minmax(0, 1fr) minmax(3em, auto) auto;
  align-items: baseline;
  gap: 8px;
  padding-block: 5px;
  font-size: 13px;
}
.qd-move strong { overflow-wrap: anywhere; }
.qd-power { text-align: end; }
.qd-power-rule { grid-column: 1 / -1; overflow-wrap: anywhere; }
.qd-taste-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 16px; }

.qd-card-block {
  min-width: 0;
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

@media (max-width: 680px) {
  .qd-modal-mask { padding: 8px; }
  .qd-header { padding: 10px 12px; }
  .qd-body { padding: 12px; gap: 12px; }
  .qd-title-row, .qd-overview-grid, .qd-stats-only .qd-stat-bars { grid-template-columns: minmax(0, 1fr); }
  .qd-title-row { gap: 10px; }
  .qd-scene { max-height: 136px; }
  .qd-figures { gap: 6px 12px; justify-content: space-between; }
  .qd-head-actions { justify-content: start; }
  .qd-head-actions .pc-btn { padding-inline: 8px; }
}
@media (max-height: 520px) {
  .qd-header { position: static; }
}

.qd-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.qd-sec-title {
  font-size: 16px;
  font-weight: 750;
  color: var(--accent);
  margin: 0;
}
.qd-form-note { color: var(--vp-c-text-2); white-space: pre-line; overflow-wrap: anywhere; }
.qd-source { min-width: 0; overflow-wrap: anywhere; font-size: 13px; line-height: 1.65; }
.qd-source summary { cursor: pointer; color: var(--vp-c-text-2); }
.qd-source a { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
.qd-source > div + div { margin-top: 6px; }
.qd-form-note strong { color: var(--vp-c-text-1); }
.qd-section ul { margin: 0; padding-inline-start: 1.3em; list-style: square; }
.qd-section li::marker { color: var(--accent); }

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
  min-height: 40px;
  min-width: 0;
  max-width: 100%;
  text-align: start;
  border-radius: 5px;
  border: 1px solid var(--keyline);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.16s var(--pc-ease), background-color 0.16s var(--pc-ease);
}

.qd-form-chip:hover, .qd-form-chip.active { border-color: var(--accent); }
.qd-form-chip.active {
  background: var(--tint);
  box-shadow: inset 0 -3px var(--accent);
  color: var(--accent);
}

.qd-form-spr {
  width: 32px;
  height: 32px;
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

.qd-chips {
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

.qd-sites span { display: block; padding-block: 2px; }
.qd-hab-row + .qd-hab-row { padding-top: 6px; border-top: 1px dashed var(--keyline); }

@media (max-width: 600px) {
  .qd-hab-row { grid-template-columns: minmax(0, 1fr); }
}

.qd-hab-reg {
  padding: 2px 0;
  font-weight: 700;
  color: var(--vp-c-text-1);
}

@media (prefers-reduced-motion: reduce) {
  .qd-pop-enter-active, .qd-pop-leave-active,
  .qd-pop-enter-active .qd-modal, .qd-pop-leave-active .qd-modal,
  .qd-form-chip, .qd-sb-fill { transition: none; }
}

.qd-flavor {
  margin: 0;
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-2);
  line-height: 1.6;
}
</style>
