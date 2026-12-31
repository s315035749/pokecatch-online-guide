<script setup lang="ts">
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import { computed, onMounted, onUnmounted, ref, watch, watchEffect } from 'vue';
import { withBase } from 'vitepress';
import profiles from '../utils/ja-guide.dex.json';
import pokedexFull from '../../data/pokedex-full.json';
import layout from '../../data/pokedex-grid.json';
import { buildDexSearch, type Acquisition, type DexNote, type ItemSource } from '../utils/pokedexSearch';
import metaData from '../../data/meta.json';
import { getTypeTextColor } from '../utils/typeColor';
import { pokedexRegion } from '../utils/pageContext';
import { closeQuickDex, openQuickDex, quickDexId } from '../utils/quickDex';
import { dexSheet, formatDexNum, readDexStorage, useDexProgress, writeDexStorage } from '../utils/dexProgress';
import { guideJa, jaMove, jaName, kana } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';
import { useBox } from '../utils/useBox';
import { boxDex, dexCounts, dexImageState } from '../utils/pokedexBox.mjs';
import PokedexSprite from './PokedexSprite.vue';
import { canBeShiny } from '../utils/specialForms.mjs';
import { RARITY_ORDER, rarityLabel, type RarityKey } from '../utils/rarity';
import PokedexGameGrid from './PokedexGameGrid.vue';

const { isJa, t, tf, isEn, pokeName, typeName, regionName, localePath } = useLocale();
const { box, error: boxError } = useBox();
const fromBox = ref(false);
const shiny = ref(false);
const imported = computed(() => boxDex(box.value, shiny.value));
const imageState = computed(() => fromBox.value ? imported.value.imageState : dexImageState(undefined));
const canFilter = computed(() => !fromBox.value || imported.value.hasDisplay);
const boxPath = computed(() => withBase(localePath('/tools/box')));

type EvoLink = { id: number; nameZh: string; nameEn?: string; cond: string; condEn?: string; itemSource?: ItemSource };
type MoveBrief = { lv: number; nameZh: string; nameEn?: string; type: string; typeZh: string; typeEn?: string; power: number };
type LegendInfo = {
  shinyUnlock?: DexNote;
  place: string;
  placeEn?: string;
  roamChapters?: string;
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
  learnset?: { key: string; nameZh: string; nameEn: string }[];
  winterEgg?: { familyId: number; region: string };
  tasteRec?: TasteRec;
  genusZh: string;
  genusEn?: string;
  flavorZh: string;
  flavorEn?: string;
  height: number;
  weight: number;
};

const catOptions = computed(() => [
  { key: 'all' as const, label: t('全部', 'All', 'すべて') },
  { key: 'regular' as const, label: t('常规', 'Regular', '通常') },
  { key: 'legendary' as const, label: t('传说', 'Legendary', '伝説') },
  { key: 'mythical' as const, label: t('幻兽', 'Mythical', '幻') },
  { key: 'mega' as const, label: t('超级进化', 'Mega', 'メガシンカ') },
  { key: 'form' as const, label: t('特殊形态', 'Forms', '特殊な姿') },
  { key: 'unown' as const, label: t('未知图腾', 'Unown', 'アンノーン') }
]);

const CAT_LABEL_ZH: Record<string, string> = {
  regular: '常规',
  legendary: '传说',
  mythical: '幻兽',
  mega: '超级进化',
  form: '形态',
  unown: '图腾',
  special: '特殊'
};

const CAT_LABEL_EN: Record<string, string> = {
  regular: 'Regular',
  legendary: 'Legendary',
  mythical: 'Mythical',
  mega: 'Mega',
  form: 'Form',
  unown: 'Unown',
  special: 'Special'
};

const profile = (p: DexEntry) => (profiles as Record<number, string[]>)[p.num];
const allList = (pokedexFull as { list: DexEntry[] }).list || [];
const byIdMap = new Map<number, DexEntry>(allList.map((p) => [p.id, p]));
const typeMap = metaData.types as Record<string, { key: string; zh: string; en?: string; color: string }>;
const typeList = Object.values(typeMap);

const regionFilter = pokedexRegion;
const view = ref<'grid' | 'cards'>('grid');
const VIEW_KEY = 'pc-dex-view';
const catFilter = ref<'all' | 'regular' | 'legendary' | 'mythical' | 'form' | 'unown' | 'mega'>('all');
const rarityFilter = ref<'all' | RarityKey>('all');
const typeFilter = ref('all');
const sortBy = ref<'num' | 'catch-asc' | 'catch-desc' | 'bst-desc'>('num');
const query = ref('');
const searchInput = ref<HTMLInputElement>();
const manual = useDexProgress(shiny);
const caught = computed(() => fromBox.value ? imported.value.marks : manual.value);
const counts = computed(() => fromBox.value ? imported.value.counts : dexCounts(manual.value, shiny.value));
const caughtFilter = ref<'all' | 'uncaught' | 'caught'>('all');
const pageSize = 48;
const visibleLimit = ref(pageSize);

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
  return isJa?.value ? guideJa(CAT_LABEL_ZH[p.cat]) : isEn.value ? CAT_LABEL_EN[p.cat] || p.cat : CAT_LABEL_ZH[p.cat] || p.cat;
}

function setView(next: typeof view.value) {
  if (next !== view.value) caughtFilter.value = 'all';
  view.value = next;
  writeDexStorage(VIEW_KEY, next);
}

function showCatTag(p: DexEntry): boolean {
  if (p.cat === 'regular') return false;
  if (p.rarity && catDisplayLabel(p) === rarityLabel(p.rarity, isEn.value, isJa?.value)) return false;
  return true;
}

function matchesCat(p: DexEntry, cat: typeof catFilter.value): boolean {
  if (cat === 'all') return true;
  if (cat === 'legendary') return baseCatOf(p) === 'legendary';
  if (cat === 'mythical') return baseCatOf(p) === 'mythical';
  return p.cat === cat;
}

// The modal is shared with other guides. Only the Pokédex owns these URL parameters.
function currentDexUrl() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  return /\/reference\/pokedex(?:\.html|\/)?$/.test(url.pathname) ? url : undefined;
}

function openMonFromUrl() {
  const url = currentDexUrl();
  if (!url) return;
  query.value = url.searchParams.get('q') ?? '';
  const id = Number(url.searchParams.get('id'));
  if (byIdMap.has(id)) openQuickDex(id);
  else if (quickDexId.value !== null) closeQuickDex();
}

// Push only when opening a detail from the list. A direct link has no list entry to pop.
watch([query, quickDexId], ([term, id]) => {
  const url = currentDexUrl();
  if (!url) return;
  const history = window.history;
  if (term) url.searchParams.set('q', term);
  else url.searchParams.delete('q');

  if (id !== null && !url.searchParams.has('id')) {
    if (url.href !== window.location.href) history.replaceState(history.state, '', url.href);
    url.searchParams.set('id', String(id));
    history.pushState({ ...history.state, dexFromList: true }, '', url.href);
    return;
  }
  if (id === null && url.searchParams.has('id') && history.state?.dexFromList) {
    history.back();
    return;
  }
  if (id !== null) url.searchParams.set('id', String(id));
  else url.searchParams.delete('id');
  if (url.href !== window.location.href) history.replaceState(history.state, '', url.href);
});

onMounted(() => {
  fromBox.value = readDexStorage('pc-dex-source') === 'box';
  shiny.value = readDexStorage('pc-dex-palette') === 'shiny';
  watch(fromBox, value => writeDexStorage('pc-dex-source', value ? 'box' : 'manual'));
  watch(shiny, value => writeDexStorage('pc-dex-palette', value ? 'shiny' : 'normal'));
  watchEffect(() => {
    dexSheet.value = { shiny: shiny.value, fromBox: fromBox.value, imageState: imageState.value };
    if (!canFilter.value) caughtFilter.value = 'all';
  });
  if (readDexStorage(VIEW_KEY) === 'cards') view.value = 'cards';
  openMonFromUrl();
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', openMonFromUrl);
  }
});

onUnmounted(() => {
  dexSheet.value = undefined;
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', openMonFromUrl);
  }
});

watch([regionFilter, catFilter, rarityFilter, typeFilter, sortBy, query], () => {
  visibleLimit.value = pageSize;
});

const regionScoped = computed(() => {
  if (regionFilter.value === 'all') return allList;
  return allList.filter((p) => p.region === regionFilter.value);
});

const catCounts = computed(() => {
  const counts: Record<string, number> = { all: regionScoped.value.length };
  for (const p of regionScoped.value) {
    counts[p.cat] = (counts[p.cat] || 0) + 1;
    if (p.cat === 'form' || p.cat === 'mega') {
      const bc = baseCatOf(p);
      if (bc === 'legendary' || bc === 'mythical') {
        counts[bc] = (counts[bc] || 0) + 1;
      }
    }
  }
  return counts;
});

const rarityCounts = computed(() => {
  const counts: Record<string, number> = { all: regionScoped.value.length };
  for (const p of regionScoped.value) {
    if (p.rarity) counts[p.rarity] = (counts[p.rarity] || 0) + 1;
  }
  return counts;
});

const searchTerm = computed(() => query.value.trim().toLowerCase());
const filtersActive = computed(() => Boolean(searchTerm.value) || typeFilter.value !== 'all' || (
  view.value === 'grid' ? caughtFilter.value !== 'all' : catFilter.value !== 'all' || rarityFilter.value !== 'all'
));
const megaCount = allList.filter(p => p.cat === 'mega').length;
const outsideKalos = allList.filter(p => p.cat === 'mega' && p.region !== 'kalos').length;

const searchDex = buildDexSearch(allList, layout);
// Search kana with the same evolution graph and isolated-form rules as the other languages.
const japaneseNames = computed(() => buildDexSearch(allList.map(p => ({
  ...p, nameZh: kana(jaName(p.id)), nameEn: ''
})), layout));
const matches = computed(() => {
  const term = searchTerm.value;
  if (isJa?.value && (term === 'メガ' || term === 'メガシンカ')) return searchDex('mega', matchesText);
  const result = searchDex(term, matchesText);
  if (!isJa?.value || !term || /^[#0-9]/.test(term)) return result;
  const local = japaneseNames.value(kana(term), () => false);
  for (const id of local.ids) result.ids.add(id);
  for (const id of local.exact) result.exact.add(id);
  return result;
});

function matchesSearchAndType(p: DexEntry) {
  return (typeFilter.value === 'all' || p.types.includes(typeFilter.value)) && matches.value.ids.has(p.id);
}

function matchesText(p: DexEntry, q: string) {
    if (isJa?.value) {
      const target = kana(q);
      const info = p.legendInfo;
      const fields = [info?.place, info?.cond, info?.shinyUnlock?.zh, p.acquisition?.zh, p.questSteps?.zh,
        p.tradeInfo?.zh, p.evoFrom?.cond, p.evoFrom?.itemSource?.first.zh, p.formNote, p.megaInfo?.stoneZh,
        ...(p.megaInfo?.sourcesZh || []), ...p.habitats, ...p.evoTo.flatMap(e => [e.cond, e.itemSource?.first.zh])];
      if (fields.some(value => value && kana(guideJa(value)).includes(target)) ||
          p.learnset?.some(move => kana(jaMove(move.nameZh)).includes(target)) ||
          p.topMoves.some(move => kana(jaMove(move.nameZh)).includes(target)) ||
          p.types.some(type => kana(typeName(type)).includes(target)) ||
          (p.rarity && kana(rarityLabel(p.rarity, false, true)).includes(target)) ||
          (p.winterEgg && kana('クリスマスプレゼント 冬のタマゴ').includes(target))) return true;
    }
    const rZh = p.rarity ? rarityLabel(p.rarity, false).toLowerCase() : '';
    const rEn = p.rarity ? rarityLabel(p.rarity, true).toLowerCase() : '';
    return (
      [p.acquisition, p.questSteps, p.tradeInfo, p.legendInfo?.shinyUnlock,
        p.evoFrom?.itemSource?.first, ...p.evoTo.map(e => e.itemSource?.first)]
        .some(note => note && (note.zh.includes(q) || note.en.toLowerCase().includes(q))) ||
      (rZh && rZh.includes(q)) ||
      (rEn && rEn.includes(q)) ||
      Boolean(
        p.legendInfo &&
          (p.legendInfo.place.toLowerCase().includes(q) ||
            (p.legendInfo.placeEn || '').toLowerCase().includes(q) ||
            p.legendInfo.cond.toLowerCase().includes(q) ||
            (p.legendInfo.condEn || '').toLowerCase().includes(q))
      ) ||
      Boolean(p.formNote && (p.formNote.toLowerCase().includes(q) || (p.formNoteEn || '').toLowerCase().includes(q))) ||
      Boolean(p.megaInfo &&
        [p.megaInfo.stoneZh, p.megaInfo.stoneEn, ...p.megaInfo.sourcesZh, ...p.megaInfo.sourcesEn]
          .some((s) => s.toLowerCase().includes(q))) ||
      p.habitats.some((h) => h.toLowerCase().includes(q)) ||
      (p.habitatsEn || []).some((h) => h.toLowerCase().includes(q)) ||
      Boolean(p.winterEgg && ['圣诞礼物', '冬季蛋', 'christmas gifts', 'winter egg'].some(term => term.includes(q))) ||
      Boolean(p.learnset?.some(m => [m.key, m.nameZh, m.nameEn].some(term => term.toLowerCase().includes(q)))) ||
      p.topMoves.some((m) => m.nameZh.toLowerCase().includes(q) || (m.nameEn || '').toLowerCase().includes(q)) ||
      Boolean(p.evoFrom && (p.evoFrom.cond.toLowerCase().includes(q) || (p.evoFrom.condEn || '').toLowerCase().includes(q))) ||
      p.evoTo.some((e) => e.cond.toLowerCase().includes(q) || (e.condEn || '').toLowerCase().includes(q))
    );
}

function matchesGridEntry(id: number) {
  const entry = byIdMap.get(id);
  return !!entry && matchesSearchAndType(entry);
}

const filteredList = computed(() => {
  const sorted = regionScoped.value.filter((p) =>
    matchesCat(p, catFilter.value) &&
    (rarityFilter.value === 'all' || p.rarity === rarityFilter.value) &&
    matchesSearchAndType(p)
  );
  if (sortBy.value === 'catch-asc') {
    sorted.sort((a, b) => a.catchPct - b.catchPct || a.num - b.num);
  } else if (sortBy.value === 'catch-desc') {
    sorted.sort((a, b) => b.catchPct - a.catchPct || a.num - b.num);
  } else if (sortBy.value === 'bst-desc') {
    sorted.sort((a, b) => b.bst - a.bst || a.num - b.num);
  } else {
    sorted.sort((a, b) => a.num - b.num || a.id - b.id);
  }
  if (matches.value.exact.size) {
    const exact = matches.value.exact;
    sorted.sort((a, b) => Number(exact.has(b.id)) - Number(exact.has(a.id)));
  }
  return sorted;
});

const visibleList = computed(() => filteredList.value.slice(0, visibleLimit.value));
const hasMore = computed(() => visibleList.value.length < filteredList.value.length);

function getTypeColor(key: string) {
  return typeMap[key]?.color || '#64748b';
}

function catchLabel(p: DexEntry) {
  if (p.num === 493 && p.id !== 493) return t('石板转换', 'Plate change', 'プレートで変更');
  if (p.megaInfo?.raid) return tf('团战捕获 {n}%', 'Raid catch {n}%', { n: p.catchPct }, 'レイド捕獲 {n}%');
  if (p.catchKind === 'gift') return t('活动赠送', 'Event gift', 'イベント配布');
  if (p.catchKind === 'mega') return t('超级进化', 'Mega Evo', 'メガシンカ');
  if (p.catchKind === 'roaming') return tf('游走 {n}%', 'Roaming {n}%', { n: p.catchPct }, '徘徊 {n}%');
  if (p.catchKind === 'legend') return tf('传说 {n}%', 'Legendary {n}%', { n: p.catchPct }, '伝説 {n}%');
  if (p.catchKind === 'evo') return tf('进化（基准 {n}%）', 'Evo (Base {n}%)', { n: p.catchPct }, '進化（基準 {n}%）');
  return tf('捕获 {n}%', 'Catch {n}%', { n: p.catchPct }, '捕獲 {n}%');
}

function catchBadgeClass(p: DexEntry) {
  if (p.catchKind === 'gift' || (p.catchKind === 'mega' && !p.megaInfo?.raid)) return 'pc-badge-neutral';
  if (p.catchPct <= 2) return 'pc-badge-warn';
  if (p.catchPct >= 30) return 'pc-badge-ok';
  return 'pc-badge-neutral';
}

function displayMonName(p: DexEntry): string {
  return isJa?.value ? pokeName(p.id) : isEn.value ? p.nameEn || pokeName(p.id, p.nameZh) : p.nameZh;
}

function briefSummary(p: DexEntry) {
  if (p.id === 490) return t('神奥联盟后孵 20 颗蛋。孵出玛纳霏后再孵 100 颗，带它去水路领第二蛋。', 'Hatch 20 Eggs after the Sinnoh League, then 100 more after Manaphy. Bring it to a sea route for Egg 2.', 'シンオウリーグ制覇後にタマゴを20個かえし、マナフィをかえした後にさらに100個。マナフィを連れて水道で2個目を受け取れます。');
  const note = p.questSteps ?? p.acquisition;
  if (!p.legendInfo && note) return isJa?.value ? guideJa(note.zh) : isEn.value ? note.en : note.zh;
  if (p.num === 493 && p.id !== 493 && p.formNote) return isJa?.value ? guideJa(p.formNote) : isEn.value ? p.formNoteEn || p.formNote : p.formNote;
  if (p.legendInfo) {
    const place = isJa?.value ? guideJa(p.legendInfo.place) : isEn.value ? p.legendInfo.placeEn || p.legendInfo.place : p.legendInfo.place;
    const cond = isJa?.value ? guideJa(p.legendInfo.cond) : isEn.value ? p.legendInfo.condEn || p.legendInfo.cond : p.legendInfo.cond;
    return `${place} · ${cond}`;
  }
  if (p.formNote) return isJa?.value ? guideJa(p.formNote) : isEn.value ? p.formNoteEn || p.formNote : p.formNote;
  if (p.evoFrom) {
    const fromName = isJa?.value ? pokeName(p.evoFrom.id) : isEn.value ? p.evoFrom.nameEn || pokeName(p.evoFrom.id, p.evoFrom.nameZh) : p.evoFrom.nameZh;
    const cond = isJa?.value ? guideJa(p.evoFrom.cond) : isEn.value ? p.evoFrom.condEn || p.evoFrom.cond : p.evoFrom.cond;
    return tf('由 {name}（{cond}）进化', 'Evolves from {name} ({cond})', { name: fromName, cond }, '{name}から進化（{cond}）');
  }
  if (p.evoTo.length) {
    const targets = p.evoTo
      .map((e) => {
        const name = isJa?.value ? pokeName(e.id) : isEn.value ? e.nameEn || pokeName(e.id, e.nameZh) : e.nameZh;
        const cond = isJa?.value ? guideJa(e.cond) : isEn.value ? e.condEn || e.cond : e.cond;
        return `${name} (${cond})`;
      })
      .join(' / ');
    return tf('可进化为 {targets}', 'Evolves into {targets}', { targets }, '進化先：{targets}');
  }
  if (p.habitats.length) {
    const list = isJa?.value ? p.habitats.map(guideJa) : isEn.value && p.habitatsEn?.length ? p.habitatsEn : p.habitats;
    const shown = list.slice(0, 3).join(isEn.value ? ', ' : '、');
    const more = list.length > 3 ? t(` 等 ${list.length} 处`, ` +${list.length - 3} more`, ` ほか${list.length - 3}か所`) : '';
    return tf('出没：{list}', 'Found in: {list}', { list: shown + more }, '出現場所：{list}');
  }
  if (isJa?.value) return profile(p)[0];
  if (isEn.value) return p.genusEn || `${regionName(p.region)} Region`;
  return p.genusZh || `${regionName(p.region)}地区`;
}

function clearFilters() {
  if (view.value === 'cards') {
    catFilter.value = 'all';
    rarityFilter.value = 'all';
  } else {
    caughtFilter.value = 'all';
  }
  typeFilter.value = 'all';
  query.value = '';
  searchInput.value?.focus({ preventScroll: true });
}
</script>

<template>
  <div class="dex-wrap">
    <div class="dex-toolbar">
      <div class="dex-view-switch pc-seg" role="group" :aria-label="t('图鉴视图', 'Pokédex view', '図鑑の表示')">
        <button type="button" class="pc-seg-btn" :class="{ active: view === 'grid' }" :aria-pressed="view === 'grid'" @click="setView('grid')">
          {{ t('游戏格子', 'Game grid', 'ゲームのマス表示') }}
        </button>
        <button type="button" class="pc-seg-btn" :class="{ active: view === 'cards' }" :aria-pressed="view === 'cards'" @click="setView('cards')">
          {{ t('攻略卡片', 'Guide cards', '攻略カード') }}
        </button>
      </div>
      <div class="pc-seg dex-source" role="group" :aria-label="t('进度来源','Progress source', '進行状況の参照元')">
        <button type="button" class="pc-seg-btn" :class="{ active: !fromBox }" :aria-pressed="!fromBox" @click="fromBox = false">{{ t('手动标记','Manual', '手動でマーク') }}</button>
        <button type="button" class="pc-seg-btn" :class="{ active: fromBox }" :aria-pressed="fromBox" @click="fromBox = true">{{ t('我的 Box','My Box', 'マイボックス') }}</button>
      </div>
      <div class="pc-seg dex-palette" role="group" :aria-label="t('图鉴配色','Pokédex palette', '図鑑の配色')">
        <button type="button" class="pc-seg-btn" :class="{ active: !shiny }" :aria-pressed="!shiny" @click="shiny = false">{{ t('普通','Normal', '通常色') }}</button>
        <button type="button" class="pc-seg-btn" :class="{ active: shiny }" :aria-pressed="shiny" @click="shiny = true"><span aria-hidden="true">✦</span> {{ t('异色','Shiny', '色違い') }}</button>
      </div>
      <button v-if="regionFilter !== 'all'" type="button" class="dex-link" @click="regionFilter = 'all'">
        {{ tf('{region} · 查看全部地区', '{region} · Show all regions', { region: regionName(regionFilter) }, '{region}・全地方を見る') }}
      </button>
      <details class="dex-region-hint dex-search-help">
        <summary>{{ t('按编号查形态', 'ID help', '番号で姿を探す') }}</summary>
        {{ t('名称可查进化家族。输入 #550 查红条纹野蛮鲈鱼，#55001 查蓝条纹。即使地点相同，也要核对各形态的时段和天气。', 'Search by name for an evolution family. Use #550 for Red-Striped Basculin or #55001 for Blue-Striped. Check each form’s time and weather even at the same location.', '名前で進化系統を検索できます。バスラオのあかすじは#550、あおすじは#55001。出現場所が同じでも、姿ごとに時間帯と天気を確認してください。') }}
      </details>
    </div>
    <div class="dex-controls" role="search" :aria-label="t('检索图鉴', 'Search Pokédex', '図鑑を検索')">
      <div class="dex-search-row">
        <input
          ref="searchInput"
          v-model="query"
          class="pc-input"
          type="search"
          :placeholder="t('名称、编号、招式、道具或地点', 'Name, #, move, item or place', '名前・番号・技・どうぐ・場所')"
          :aria-label="t('搜索宝可梦、编号、招式、道具或地点', 'Search Pokémon, number, move, item or location', 'ポケモン・番号・技・どうぐ・場所を検索')"
        />
        <button v-if="filtersActive || query" type="button" class="dex-link" @click="clearFilters">
          {{ t('清空筛选', 'Clear filters', '条件をクリア') }}
        </button>
      </div>
      <div class="dex-selects">
        <select v-model="typeFilter" class="pc-select" :aria-label="t('按属性筛选', 'Filter by type', 'タイプで絞り込む')">
          <option value="all">{{ t('全部属性', 'All types', '全タイプ') }}</option>
          <option v-for="tp in typeList" :key="tp.key" :value="tp.key">
            {{ isEn || isJa ? typeName(tp.key, tp.zh) : `${tp.zh}系` }}
          </option>
        </select>
        <select v-if="view === 'grid'" v-model="caughtFilter" :disabled="!canFilter" class="pc-select" :aria-label="t('按已抓状态筛选', 'Filter by caught status', '捕獲状況で絞り込む')">
          <option value="all">{{ t('全部状态', 'All statuses', 'すべての状態') }}</option>
          <option value="uncaught">{{ t('未抓', 'Uncaught', '未捕獲') }}</option>
          <option value="caught">{{ t('已抓', 'Caught', '捕獲済み') }}</option>
        </select>
        <template v-else>
          <select v-model="rarityFilter" class="pc-select" :aria-label="t('按稀有度筛选', 'Filter by rarity', 'レア度で絞り込む')">
            <option value="all">{{ t('全部稀有度', 'All rarities', '全レア度') }}</option>
            <option v-for="rk in RARITY_ORDER" :key="rk" :value="rk">{{ rarityLabel(rk, isEn, isJa) }} ({{ rarityCounts[rk] || 0 }})</option>
          </select>
          <select v-model="sortBy" class="pc-select dex-sort" :aria-label="t('排序方式', 'Sort by', '並び順')">
            <option value="num">{{ t('按图鉴编号', 'By Dex #', '図鑑番号順') }}</option>
            <option value="catch-asc">{{ t('捕获率 低 → 高', 'Catch rate: low to high', '捕獲率が低い順') }}</option>
            <option value="catch-desc">{{ t('捕获率 高 → 低', 'Catch rate: high to low', '捕獲率が高い順') }}</option>
            <option value="bst-desc">{{ t('种族值 高 → 低', 'Base stat total: high to low', '種族値が高い順') }}</option>
          </select>
        </template>
      </div>
      <div v-if="view === 'cards'" class="pc-seg dex-categories" role="group" :aria-label="t('按宝可梦类别筛选', 'Filter by category', '分類で絞り込む')">
        <button
          v-for="c in catOptions"
          :key="c.key"
          type="button"
          class="pc-seg-btn"
          :class="{ active: catFilter === c.key }"
          :aria-pressed="catFilter === c.key"
          @click="catFilter = c.key"
        >
          {{ c.label }} {{ catCounts[c.key] || 0 }}
        </button>
      </div>
    </div>
    <BoxBookmarkVersion v-if="fromBox && box" :box="box" />
    <div v-if="fromBox" class="dex-box-note" role="status" :class="{ imported: box }">
      <template v-if="box">
        <strong>{{ tf('已导入 {n} 只', '{n} Pokémon imported', { n: box.mons.length }, '{n}匹を読み込み済み') }}</strong>
        <span v-if="imported.hasDisplay">{{ t('彩色为持有，灰色为见过或曾持有，剪影为未知。', 'Color means owned, gray means seen or previously owned, and silhouettes are unknown.', 'カラーは所持中、グレーは見つけたか以前持っていたポケモン、シルエットは未発見です。') }}</span>
        <span v-else>{{ shiny ? t('已同步异色登记。更新书签并重新导出、导入后可显示异色明暗。','Shiny progress synced. Update the bookmark and import a fresh export for Shiny shading.', '色違い登録を同期しました。ブックマークを更新して再度書き出し、読み込むと色違いの明暗を表示できます。') : t('旧 Box 缺少普通图鉴记录，请更新书签并重新导出、导入。','Update the bookmark and import a fresh export for normal Pokédex progress.', '以前のボックスには通常図鑑の記録がありません。ブックマークを更新して再度書き出し、読み込んでください。') }}</span>
        <span v-if="shiny">{{ t('异色进度按历史登记计算。','Shiny progress uses all past registrations.', '色違いの進行度は過去の登録に基づきます。') }}</span>
      </template>
      <span v-else>{{ boxError || t('导入 Box 后自动同步图鉴进度。','Import My Box to sync Pokédex progress.', 'ボックスを読み込むと図鑑の進行状況が自動で同期されます。') }}</span>
      <a :href="boxPath">{{ box ? t('管理 Box','Manage Box', 'ボックスを管理') : t('导入 Box','Import Box', 'ボックスを読み込む') }} →</a>
    </div>
    <PokedexGameGrid
      v-if="view === 'grid'"
      :image-state="imageState"
      :from-box="fromBox"
      :shiny="shiny"
      :counts="counts"
      :filters-active="filtersActive"
      :caught-filter="caughtFilter"
      :caught="caught"
      :matches="matchesGridEntry"
      :exact-ids="matches.exact"
      @clear="clearFilters"
    />
    <template v-else>
      <div class="dex-status-bar" role="status">
        <strong>{{ tf('匹配 {n} 条', filteredList.length === 1 ? '{n} matching entry' : '{n} matching entries', { n: filteredList.length }, '一致する項目 {n}件') }}</strong>
        <span v-if="hasMore">{{ tf('已显示 {n} 条', 'Showing {n}', { n: visibleList.length }, '{n}件表示中') }}</span>
      </div>
      <details v-if="catFilter === 'mega' || regionFilter === 'kalos'" class="dex-region-hint">
        <summary>{{ t('超级进化的地区归属', 'Regional Pokédex rules for Megas', 'メガシンカと地方の扱い') }}</summary>
        <template v-if="catFilter === 'mega'">
          {{ t('从 v0.6.21 起，超级进化形态排在原种之后，归入原种所在地区，不计入地区图鉴分母。', 'Since v0.6.21, Megas follow their base species in the same region and do not count toward the regional total.', 'v0.6.21以降、メガシンカは元のポケモンの直後に並び、同じ地方に分類されます。地方図鑑の総数には含みません。') }}
        </template>
        <template v-else>
          {{ tf('卡洛斯只列卡洛斯原种和超级蒂安希。其余 {n} 只超级进化形态归入原种所在地区。', 'Kalos lists Kalos natives and Mega Diancie. The other {n} Megas appear in their base species’ regions.', { n: outsideKalos }, 'カロスにはカロス原産とメガディアンシーのみ表示。残る{n}匹のメガシンカは元の地方に分類されます。') }}
        </template>
        <button v-if="catFilter === 'mega' && regionFilter !== 'all'" type="button" class="dex-link" @click="regionFilter = 'all'">
          {{ tf('查看全部地区（共 {n} 只 Mega）', 'Search all regions ({n} Megas)', { n: megaCount }, '全地方を見る（メガシンカ計{n}匹）') }}
        </button>
      </details>
      <div v-if="!visibleList.length" class="dex-empty">
        {{ t('没有符合条件的宝可梦。', 'No Pokémon match these filters.', '条件に一致するポケモンがいません。') }}
        <button v-if="filtersActive" type="button" class="dex-link" @click="clearFilters">{{ t('清空筛选', 'Clear filters', '条件をクリア') }}</button>
        <button v-if="regionFilter !== 'all'" type="button" class="dex-link" @click="regionFilter = 'all'">{{ t('搜索全部地区', 'Search all regions', '全地方から検索') }}</button>
      </div>

    <div v-else class="dex-grid">
      <button
        v-for="p in visibleList"
        :key="p.id"
        type="button"
        class="dex-card"
        aria-haspopup="dialog"
        :class="{
          'is-rare': p.cat === 'legendary' || p.cat === 'mythical',
          'is-supreme': p.rarity === 'supreme'
        }"
        :style="{ '--dex-accent': getTypeColor(p.types[0] || '') }"
        @click="openQuickDex(p.id)"
      >
        <div class="dc-top">
          <span class="dc-sprite">
            <PokedexSprite :mon-id="p.id" :shiny="shiny && canBeShiny(p.id)" :data-box-dex="imageState(p.id)" alt="" width="54" height="54" loading="lazy" decoding="async" />
          </span>
          <div class="dc-info">
            <div class="dc-head">
              <span class="dc-num">No.{{ formatDexNum(p) }}</span>
              <span class="dc-name">{{ displayMonName(p) }}</span>
              <span v-if="shiny && !canBeShiny(p.id)" class="pc-meta">{{ t('仅普通色', 'Non-Shiny only', '通常色のみ') }}</span>
              <span v-else-if="caught.has(p.id)" class="dc-caught">{{ t('✓ 已抓', '✓ Caught', '✓ 捕獲済み') }}</span>
            </div>
            <div class="dc-types">
              <span v-if="p.rarity" class="dc-rarity">{{ rarityLabel(p.rarity, isEn, isJa) }}</span>
              <span v-if="showCatTag(p)" class="dc-cat">{{ catDisplayLabel(p) }}</span>
              <span
                v-for="(tp, i) in p.types"
                :key="tp"
                class="pc-type-pill"
                :data-type="tp"
                :style="{ backgroundColor: getTypeColor(tp), color: getTypeTextColor(tp) }"
              >
                {{ isJa ? typeName(tp) : isEn ? p.typesEn?.[i] || typeName(tp, p.typesZh[i]) : p.typesZh[i] || tp }}
              </span>
              <span class="pc-meta">{{ regionName(p.region) }}</span>
            </div>
          </div>
        </div>

        <div class="dc-metrics">
          <span class="pc-badge" :class="catchBadgeClass(p)">
            {{ catchLabel(p) }}
          </span>
          <span class="pc-meta">BST <strong>{{ p.bst }}</strong></span>
          <span class="pc-meta">{{ t('攻', 'Atk/SpA', '攻') }} {{ Math.max(p.stats.atk, p.stats.spa) }} · {{ t('速', 'Spe', '速') }} {{ p.stats.spe }}</span>
        </div>

        <template v-if="p.legendInfo?.shinyUnlock">
          <div class="dc-unlock"><strong>{{ t('普通：', 'Regular: ', '通常色：') }}</strong>{{ briefSummary(p) }}</div>
          <div class="dc-unlock"><strong>{{ t('异色：', 'Shiny: ', '色違い：') }}</strong>{{ isJa ? guideJa(p.legendInfo.shinyUnlock.zh) : isEn ? p.legendInfo.shinyUnlock.en : p.legendInfo.shinyUnlock.zh }}</div>
        </template>
        <div v-else :class="[42101, 686, 687].includes(p.id) ? 'dc-unlock' : 'dc-summary'">{{ briefSummary(p) }}</div>
      </button>
    </div>

    <div v-if="hasMore" class="dex-more">
      <button type="button" class="pc-btn" @click="visibleLimit += pageSize">
        {{ tf('加载更多（已显示 {shown} / {total}）', 'Load more (showing {shown} / {total})', { shown: visibleList.length, total: filteredList.length }, 'さらに表示（{shown} / {total}）') }}
      </button>
    </div>
    </template>
  </div>
</template>

<style scoped>
.dex-wrap {
  font-variant-numeric: tabular-nums;
  container-type: inline-size;
}

.dex-box-note {
  display: flex;
  gap: 4px 12px;
  align-items: baseline;
  flex-wrap: wrap;
  margin-top: 10px;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.5;
}

.dex-wrap :deep(img[data-box-dex="seen"]) {
  filter: grayscale(1) brightness(.75);
  opacity: .5;
}

.dex-wrap :deep(img[data-box-dex="unknown"]) {
  filter: brightness(0);
  opacity: .35;
}

.dark .dex-wrap :deep(img[data-box-dex="unknown"]) {
  filter: brightness(0) invert(1);
}

.dex-toolbar, .dex-search-row, .dex-status-bar, .dex-empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}

.dex-status-bar { justify-content: space-between; }
.dex-toolbar { margin-bottom: 10px; }
.dex-toolbar .dex-search-help { margin-inline-start: auto; }
.dex-box-note strong { color: var(--vp-c-text-1); }
.dex-box-note a { white-space: nowrap; }
.dex-palette button span { color: #b27800; }
.dex-palette button.active span, .dark .dex-palette button span { color: #ffdd73; }
@container (max-width: 580px) {
  .dex-toolbar { gap: 6px; }
  .dex-toolbar .pc-seg-btn { flex: 1 auto; padding-inline: 3px; white-space: nowrap; min-height: 34px; }
  .dex-toolbar .dex-view-switch { flex: 1 0 auto; }
  .dex-toolbar .dex-source, .dex-toolbar .dex-palette { order: 1; flex: 1 0 calc(50% - 3px); flex-wrap: nowrap; }
  .dex-toolbar .dex-source:lang(zh) { flex-basis: calc(50% + 6px); }
  .dex-toolbar .dex-palette:lang(zh) { flex-basis: calc(50% - 12px); }
  .dex-toolbar .dex-link { order: 2; }
  .dex-box-note.imported a { order: -1; margin-inline-start: auto; }
  .dex-box-note.imported strong { order: -2; }
  .dex-box-note.imported span { flex-basis: 100%; font-size: 13px; }
}
.dex-status-bar, .dex-region-hint { font-size: 14px; color: var(--vp-c-text-2); }
.dex-status-bar { padding-top: 12px; }
.dex-search-help[open] { flex: 1 0 100%; }
.dex-search-help summary { width: fit-content; font-weight: 650; }
.dex-status-bar strong { color: var(--accent); }
.dex-region-hint summary { margin: 0; cursor: pointer; color: var(--accent); padding-block: 6px; }
.dex-empty { justify-content: center; padding-block: 24px; }

.dex-link {
  color: var(--accent);
  font-size: 14px;
  font-weight: 650;
  min-height: 38px;
}
.dex-link:enabled:hover { text-decoration: underline; }
.dex-wrap button:focus-visible, .dex-region-hint summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.dex-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 16px;
  background: var(--tint);
  border-block: 1px solid var(--keyline);
  padding: 12px;
}
.dex-search-row { flex-wrap: nowrap; min-width: 0; }
.dex-search-row .pc-input { flex: 1; width: 0; min-width: 0; min-height: 40px; }
.dex-selects { display: flex; gap: 8px; min-width: 0; }
.dex-selects .pc-select { min-width: 0; max-width: 100%; min-height: 40px; }
.dex-controls .dex-categories {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  width: 100%;
  min-width: 0;
}
.dex-categories button { flex: 1 0 auto; }

@container (max-width: 880px) {
  .dex-controls { grid-template-columns: minmax(0, 1fr); }
  .dex-selects .pc-select { flex: 1 1 auto; }
}
@container (max-width: 560px) {
  .dex-controls { padding: 10px 8px; }
  .dex-selects { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dex-selects .pc-select { width: 100%; }
  .dex-sort { grid-column: 1 / -1; }
  .dex-search-row .pc-input { font-size: 16px; }
  .dex-controls .dex-categories { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); }
  .dex-categories .pc-seg-btn { padding-inline: 4px; }
}

.dc-caught { color: var(--pc-ok); font-size: 13px; font-weight: 700; }
.dex-card .dc-rarity, .dex-card .dc-cat, .dex-card .pc-meta, .dex-card .pc-type-pill, .dex-card .pc-badge {
  font-size: 13px;
}
.dc-info { overflow-wrap: anywhere; }
.dex-card .dc-metrics { border-top: 1px dashed var(--keyline); padding-top: 8px; }

.dex-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(290px, 100%), 1fr));
  gap: 10px;
  margin-top: 12px;
}

.dex-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 14px 13px 16px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-xs);
  text-align: left;
  cursor: pointer;
  min-width: 0;
  overflow: hidden;
  transition: border-color 0.16s var(--pc-ease), transform 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
}

.dex-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: color-mix(in srgb, var(--dex-accent, var(--pc-border)) 65%, transparent);
  transition: top 0.16s var(--pc-ease), bottom 0.16s var(--pc-ease), background-color 0.16s var(--pc-ease);
}

.dex-card.is-rare {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--dex-accent, var(--pc-purple)) 7%, var(--pc-surface)) 0%,
    var(--pc-surface) 60%
  );
}

.dex-card.is-supreme {
  border-color: color-mix(in srgb, #f5b84a 52%, var(--pc-border));
  background: linear-gradient(
    135deg,
    color-mix(in srgb, #f5b84a 12%, var(--pc-surface)) 0%,
    var(--pc-surface) 64%
  );
}

.dex-card:hover {
  border-color: color-mix(in srgb, var(--dex-accent, var(--vp-c-brand-1)) 70%, var(--pc-border));
  transform: translateY(-2px);
  box-shadow: var(--pc-shadow-sm);
}

.dex-card:hover::before {
  top: 0;
  bottom: 0;
  background: var(--dex-accent, var(--vp-c-brand-1));
}

.dc-top {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.dc-sprite {
  display: grid;
  place-items: center;
  overflow: hidden;
  width: 56px;
  height: 56px;
  image-rendering: pixelated;
  background: color-mix(in srgb, var(--dex-accent) 12%, var(--pc-surface));
  border: 1px solid color-mix(in srgb, var(--dex-accent) 25%, var(--pc-border));
  border-radius: 6px;
  flex-shrink: 0;
}

.dc-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  flex: 1;
}

.dc-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.dc-num {
  font-size: 13px;
  font-weight: 700;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
}

.dc-name {
  font-size: var(--pc-fs-md);
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.dc-cat, .dc-rarity {
  color: var(--vp-c-text-2);
  font-weight: 650;
}

.dc-types {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.dc-metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dc-unlock { white-space: pre-line; overflow-wrap: anywhere; font-size: 13px; line-height: 1.6; color: var(--vp-c-text-2); }
.dc-summary {
  overflow-wrap: anywhere;
  font-size: 13px;
  color: var(--pc-muted);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

@media (prefers-reduced-motion: reduce) {
  .dex-card, .dex-card::before { transition: none; }
  .dex-card:hover { transform: none; }
}

.dex-more {
  display: flex;
  justify-content: center;
  margin-top: 18px;
}
</style>
