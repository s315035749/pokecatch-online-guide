<script setup lang="ts">
import OfficialMegaRaidTips from './OfficialMegaRaidTips.vue';
import EliteBoxResult from './EliteBoxResult.vue';
import megaGuide from '../../data/mega-guide.json';
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { readSetting, saveSetting } from '../utils/boxTeam/session';
import { guideTarget } from '../utils/eliteBoxView.mjs';
import { isDeoxys, isGenesectDrive } from '../utils/challengeForms.mjs';
import { useRouter } from 'vitepress';
import guide from '../../data/elite-core.json';
import metaData from '../../data/meta.json';
import pokedexFull from '../../data/pokedex-full.json';
import { challengeRegion, DEX_REGIONS, type ChallengeRegionKey } from '../utils/pageContext';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { eliteSource } from '../utils/eliteBoxStages.mjs';
import EliteMegaRules from './EliteMegaRules.vue';

const { isEn, t, tf, pokeName, regionName, typeName } = useLocale();
const { trMove, trTerm } = useDomainI18n();
const router = useRouter();

const dexNumById = new Map(pokedexFull.list.map(({ id, num }) => [id, num]));


type EliteDiffKey = '1' | '2' | '3' | '4' | '5';
type DiffKey = '0' | EliteDiffKey | 'chroma';
type RaidDiffKey = 'capture' | EliteDiffKey | 'chroma';
type ChapterDiffKey = 'normal' | 'shiny';
type ChallengeMode = 'boss' | 'league' | 'mega-raid' | 'chapter-mega-raid' | 'world-boss';

const DIFF_META: { key: DiffKey; zh: string; en: string; ja: string }[] = [
  { key: '0', zh: '普通', en: 'Normal', ja: '通常' },
  { key: '1', zh: '精英 I', en: 'Elite I', ja: 'エリート I' },
  { key: '2', zh: '精英 II', en: 'Elite II', ja: 'エリート II' },
  { key: '3', zh: '精英 III', en: 'Elite III', ja: 'エリート III' },
  { key: '4', zh: '精英 IV', en: 'Elite IV', ja: 'エリート IV' },
  { key: '5', zh: '精英 V', en: 'Elite V', ja: 'エリート V' },
  { key: 'chroma', zh: '异色', en: 'Shiny Raid', ja: '色違い' }
];

function trNoEliteReason(r?: string | null): string {
  if (r?.includes('卡带形态')) return t(r, 'Drive formes have no separate Elite mode (clear base Genesect Elite first)', 'カセットの姿に個別のエリートはありません。先に元の姿のエリートをクリアしてください。');
  return r || '';
}

interface BossChallenge {
  key: string;
  foeId: number;
  nameZh: string;
  kind: string;
  region: string;
  regionZh: string;
  weather: string;
  when: string | null;
  hasElite: boolean;
  noEliteReason: string | null;
  members: number[];
}

interface LeagueChallenge {
  region: ChallengeRegionKey;
  regionZh: string;
  regionEn: string;
  battleCount: number;
  members: { leader: string; sprite: string; type: string; champion: boolean }[];
}

interface MegaRaidChallenge {
  rotationOrder: number;
  foeId: number;
  baseId: number;
  nameZh: string;
  nameEn: string;
  baseNameZh: string;
  baseNameEn: string;
  zoneZh: string;
  zoneEn: string;
  weather: string;
  burstZh: string;
  catchRate: number;
  eliteReward?: { kind: 'gem'; type: string; zh: string; en: string };
}

interface ChapterMegaRaidChallenge {
  foeId: number;
  baseId: number;
  nameZh: string;
  nameEn: string;
  baseNameZh: string;
  baseNameEn: string;
  stoneZh: string;
  stoneEn: string;
  region: string;
  regionZh: string;
  regionEn: string;
  chapterNum: number;
  zoneZh: string;
  zoneEn: string;
  weather: string | null;
  trainerZh: string | null;
  trainerEn: string | null;
  shinyOnly: boolean;
  dropRate: number;
  shinyEncounterRate: number;
}

const bosses: BossChallenge[] = guide.catalog.bosses;
const leagues = guide.catalog.leagues as LeagueChallenge[];
const rotation = eliteSource.groups.flat();
const megaRaids: MegaRaidChallenge[] = [...guide.catalog.raids].sort((a,b)=>rotation.indexOf(a.foeId)-rotation.indexOf(b.foeId));
const chapterMegaRaids: ChapterMegaRaidChallenge[] = guide.catalog.chapters;
const typeColors: Record<string, { color: string }> = metaData.types;

const regionFilter = challengeRegion;
const mode = ref<ChallengeMode>('boss');
const teamSource = ref<'public' | 'box'>('public');
const selectedLeagueRegion = ref<ChallengeRegionKey>('kanto');
const searchQuery = ref('');
const selectedFoeId = ref<number>(bosses[0]?.foeId ?? 150);
const selectedMegaRaidId = ref(megaRaids[0].foeId);
const selectedChapterMegaRaidId = ref(chapterMegaRaids[0].foeId);
const bossDiff = ref<DiffKey>('1');
const leagueDiff = ref<EliteDiffKey>('1');
const megaRaidDiff = ref<RaidDiffKey>('capture');
const chapterMegaRaidDiff = ref<ChapterDiffKey>('normal');
const isBoss = computed(() => mode.value === 'boss');
const isLeague = computed(() => mode.value === 'league');
const isMegaRaid = computed(() => mode.value === 'mega-raid');
const isChapterMegaRaid = computed(() => mode.value === 'chapter-mega-raid');
const isWorld = computed(() => mode.value === 'world-boss');
const worldPhase = ref<'shield' | 'capture'>('shield');
const currentChapterMegaRaid = computed(() => isChapterMegaRaid.value
  ? chapterMegaRaids.find((raid) => raid.foeId === selectedChapterMegaRaidId.value) ?? chapterMegaRaids[0]
  : null
);
function chapterEncounter(raid: ChapterMegaRaidChallenge): ChapterDiffKey {
  return raid.shinyOnly ? 'shiny' : chapterMegaRaidDiff.value;
}

const selectedDiff = computed(() => {
  if (currentChapterMegaRaid.value) return chapterEncounter(currentChapterMegaRaid.value);
  if (isMegaRaid.value) return megaRaidDiff.value;
  return isLeague.value ? leagueDiff.value : bossDiff.value;
});
const bossListEl = ref<HTMLElement | null>(null);
let restoreRouteHook: (() => void) | undefined;
const challengeResolved = ref(false);

function selectChallengeFromUrl() {
  let params = new URLSearchParams(window.location.search);
  if (readSetting('elite/source') === 'box' && !['mode','boss','region','diff'].some(key => params.has(key))) {
    params = new URLSearchParams(readSetting('elite/challenge'));
  }
  const raw = params.get('boss');
  const requestedMode = params.get('mode');
  if (requestedMode === 'world-boss') {
    mode.value = 'world-boss';
    worldPhase.value = params.get('diff') === 'capture' ? 'capture' : 'shield';
    return;
  }
  const region = DEX_REGIONS.find((key) => key === params.get('region'));
  const diff = DIFF_META.find((d) => d.key === params.get('diff'))?.key;
  const target = bosses.find((boss) => boss.foeId === Number(raw));
  const raid = megaRaids.find((boss) => boss.foeId === Number(raw));
  if (requestedMode === 'chapter-mega-raid') {
    mode.value = 'chapter-mega-raid';
    const chapterRaid = chapterMegaRaids.find((boss) => boss.foeId === Number(raw)) ?? chapterMegaRaids[0];
    selectedChapterMegaRaidId.value = chapterRaid.foeId;
    chapterMegaRaidDiff.value = params.get('diff') === 'shiny' ? 'shiny' : 'normal';
    return;
  }
  if (requestedMode === 'mega-raid' || (requestedMode === null && raid && !target)) {
    mode.value = 'mega-raid';
    selectedMegaRaidId.value = (raid ?? megaRaids[0]).foeId;
    megaRaidDiff.value = diff && diff !== '0' ? diff : 'capture';
    return;
  }
  mode.value = raw === null && requestedMode === 'league' ? 'league' : 'boss';
  if (isLeague.value) {
    if (region && region !== 'all') {
      regionFilter.value = 'all';
      selectedLeagueRegion.value = region;
    }
    leagueDiff.value = diff && diff !== '0' && diff !== 'chroma' ? diff : '1';
    return;
  }
  if (raw === null) {
    if (region) {
      regionFilter.value = region;
      searchQuery.value = '';
    }
    if (diff) bossDiff.value = diff;
    return;
  }
  if (!target) return;
  regionFilter.value = 'all';
  searchQuery.value = '';
  selectedFoeId.value = target.foeId;
  if (diff === 'chroma' && isGenesectDrive(target.foeId)) {
    bossDiff.value = diff;
  } else if (!target.hasElite) {
    bossDiff.value = '0';
  } else if (diff) {
    bossDiff.value = diff;
  }
}

function selectDifficulty(diff: DiffKey | RaidDiffKey | ChapterDiffKey) {
  if (diff === 'normal' || diff === 'shiny') chapterMegaRaidDiff.value = diff;
  else if (isMegaRaid.value && diff !== '0') megaRaidDiff.value = diff;
  else if (isBoss.value && diff !== 'capture') bossDiff.value = diff;
  else if (isLeague.value && diff !== '0' && diff !== 'capture' && diff !== 'chroma') leagueDiff.value = diff;
}

function selectMode(nextMode: ChallengeMode) {
  if (nextMode === mode.value) return;
  const previousMode = mode.value;
  mode.value = nextMode;
  if (nextMode === 'boss') {
    const url = new URL(window.location.href);
    for (const key of ['mode', 'region', 'diff']) url.searchParams.delete(key);
    if (previousMode !== 'league') url.searchParams.delete('boss');
    window.history.replaceState(window.history.state, '', url);
  }
}

// 只滚动神兽列表容器，让当前神兽进入可视区，不带动整页滚动
function revealActiveBoss() {
  const list = bossListEl.value;
  const item = list?.querySelector<HTMLElement>('.lc-boss.active');
  if (!list || !item) return;
  const box = list.getBoundingClientRect();
  const rect = item.getBoundingClientRect();
  if (rect.top < box.top) list.scrollTop += rect.top - box.top - 8;
  else if (rect.bottom > box.bottom) list.scrollTop += rect.bottom - box.bottom + 8;
  if (rect.left < box.left) list.scrollLeft += rect.left - box.left - 8;
  else if (rect.right > box.right) list.scrollLeft += rect.right - box.right + 8;
}

onMounted(() => {
  selectChallengeFromUrl();
  challengeResolved.value = true;
  // VitePress reuses the page instance when only its query string changes.
  const pagePath = router.route.data.relativePath;
  const previous = router.onAfterRouteChange;
  const previousHandler = previous ?? router.onAfterRouteChanged;
  const onRouteChange = async (href: string) => {
    await previousHandler?.(href);
    if (router.route.data.relativePath === pagePath) selectChallengeFromUrl();
  };
  router.onAfterRouteChange = onRouteChange;
  restoreRouteHook = () => {
    if (router.onAfterRouteChange === onRouteChange) router.onAfterRouteChange = previous;
  };
  nextTick(revealActiveBoss);
});

onUnmounted(() => {
  restoreRouteHook?.();
});

const filteredBosses = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return bosses.filter((b) => {
    if (regionFilter.value !== 'all' && b.region !== regionFilter.value) return false;
    if (q) {
      const hitName =
        b.nameZh.toLowerCase().includes(q) ||
        pokeName(b.foeId, b.nameZh).toLowerCase().includes(q) ||
        String(b.foeId).includes(q);
      const hitReg = b.regionZh.toLowerCase().includes(q) || regionName(b.region).toLowerCase().includes(q);
      const hitTeam = b.members.some(id=>pokeName(id).toLowerCase().includes(q));
      if (!hitName && !hitReg && !hitTeam) return false;
    }
    return true;
  });
});

// 左栏按地区分组（保持数据原有顺序）
const groupedBosses = computed(() => {
  const groups = new Map<string, BossChallenge[]>();
  for (const b of filteredBosses.value) {
    const list = groups.get(b.region);
    if (list) list.push(b);
    else groups.set(b.region, [b]);
  }
  return [...groups.entries()].map(([region, list]) => ({ region, bosses: list }));
});

watch(
  filteredBosses,
  (list) => {
    if (!list.length) return;
    if (!list.some((b) => b.foeId === selectedFoeId.value)) {
      selectedFoeId.value = list[0].foeId;
    }
  },
  { immediate: true }
);

watch([selectedFoeId, selectedMegaRaidId, selectedChapterMegaRaidId, mode], () => nextTick(revealActiveBoss));

const currentBoss = computed<BossChallenge | null>(
  () => filteredBosses.value.find((b) => b.foeId === selectedFoeId.value) || filteredBosses.value[0] || null
);

const baseEliteBoss = computed(() => {
  const boss = currentBoss.value;
  if (!boss || boss.hasElite) return undefined;
  const num = dexNumById.get(boss.foeId);
  return bosses.find((entry) => entry.foeId === num && entry.hasElite);
});

const driveCapture = computed(() => isGenesectDrive(currentBoss.value?.foeId));
watch(
  [currentBoss,driveCapture],
  ([b,canCapture]) => {
    if (!b) return;
    if (canCapture && bossDiff.value === 'chroma') return;
    if (!b.hasElite && bossDiff.value !== '0') {
      bossDiff.value = '0';
    }
  },
  { immediate: true }
);

const currentLeague = computed(() => {
  if (!isLeague.value) return null;
  const region = regionFilter.value === 'all' ? selectedLeagueRegion.value : regionFilter.value;
  return leagues.find((league) => league.region === region) ?? null;
});

const currentMegaRaid = computed(() => isMegaRaid.value
  ? megaRaids.find((boss) => boss.foeId === selectedMegaRaidId.value) ?? megaRaids[0]
  : null
);

const diffOptions = computed(() => {
  const chapterRaid = currentChapterMegaRaid.value;
  if (chapterRaid) {
    const encounters: ChapterDiffKey[] = chapterRaid.shinyOnly ? ['shiny'] : ['normal', 'shiny'];
    return encounters.map((key) => {
      const rate = Math.round(100 * (key === 'shiny' ? chapterRaid.shinyEncounterRate : 1 - chapterRaid.shinyEncounterRate));
      return {
        key,
        zh: key === 'shiny' ? `闪光（${rate}%）` : `普通（${rate}%）`,
        ja: (key === 'shiny' ? '色違い' : '通常') + '（' + rate + '%）',
        en: key === 'shiny' ? `Shiny (${rate}%)` : `Normal (${rate}%)`,
      };
    });
  }
  const raid = currentMegaRaid.value;
  const options = DIFF_META.filter(({ key }) => {
    if (key === '0') return isBoss.value;
    if (key !== 'chroma') return true;
    return !!raid || (isBoss.value && (currentBoss.value?.hasElite || driveCapture.value));
  });
  return raid ? [
    { key: 'capture' as const, zh: '普通捕获', en: 'Normal Capture', ja: '通常捕獲' },
    ...options
  ] : options;
});

watch([isWorld, worldPhase], ([active, phase]) => {
  if (!active) return;
  const url = new URL(window.location.href);
  url.searchParams.delete('region');
  url.searchParams.delete('boss');
  url.searchParams.set('mode', 'world-boss');
  url.searchParams.set('diff', phase);
  window.history.replaceState(window.history.state, '', url);
});

watch([currentLeague, currentMegaRaid, currentChapterMegaRaid, selectedDiff, currentBoss], ([league, raid, chapterRaid, diff, boss]) => {
  const raidBoss = chapterRaid ?? raid;
  if (!league && !raidBoss && !(isBoss.value && boss)) return;
  const url = new URL(window.location.href);
  if (raidBoss) {
    url.searchParams.set('mode', chapterRaid ? 'chapter-mega-raid' : 'mega-raid');
    url.searchParams.set('boss', String(raidBoss.foeId));
    url.searchParams.delete('region');
  } else if (league) {
    url.searchParams.set('mode', 'league');
    url.searchParams.set('region', league.region);
    url.searchParams.delete('boss');
  } else if (isBoss.value && boss) {
    url.searchParams.set('mode', 'boss');
    url.searchParams.set('boss', String(boss.foeId));
    url.searchParams.delete('region');
  }
  url.searchParams.set('diff', diff);
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
});

const heroBoss = computed(() => currentChapterMegaRaid.value ?? currentMegaRaid.value ?? (isBoss.value ? currentBoss.value : null));
// Resolve the client-side challenge link before loading local Box controls.
const BoxTeamPanel = defineAsyncComponent(() => import('./BoxTeamPanel.vue'));
const EliteBoxSettings = defineAsyncComponent(() => import('./EliteBoxSettings.vue'));
const WorldBossView = defineAsyncComponent(() => import('./WorldBossView.vue'));
const EliteCoreTeams = defineAsyncComponent(() => import('./EliteCoreTeams.vue'));
const officialPicks = computed(() => megaGuide.legendRaids.find(r => r.foeId === currentMegaRaid.value?.foeId)?.officialTips ?? []);
const eliteTarget = computed(() => isWorld.value ? null : guideTarget(mode.value,
  currentLeague.value ?? heroBoss.value, selectedDiff.value));
const entry = ref<{ ready: boolean; night: boolean; context: Record<string, unknown> }>();
watch([teamSource, eliteTarget], ([source, target]) => {
  if (source !== 'box' || !target) return;
  const chosen = currentLeague.value ? {region:currentLeague.value.region} : {boss:String(heroBoss.value!.foeId)};
  saveSetting('elite/challenge', {mode:mode.value,...chosen,diff:selectedDiff.value});
});
// A boss can have a normal zone, a direct Elite fight and a shiny capture
// under one ID. Discard its previous settings before the new panel mounts.
const targetKey = computed(() => {
  const stage = eliteTarget.value;
  return stage && [stage.encounter,stage.id,stage.forme,stage.tier,stage.shinyFoe].join(':');
});
watch([teamSource, targetKey], ([, key]) => {
  if (!key) teamSource.value = 'public';
  entry.value = undefined;
});
const challengeName = computed(() => {
  const league = currentLeague.value;
  if (league) return tf('{region}联盟', '{region} League', { region: t(league.regionZh, league.regionEn, regionName(league.region)) }, '{region}リーグ');
  const raid = currentChapterMegaRaid.value ?? currentMegaRaid.value;
  if (raid) return t(raid.nameZh, raid.nameEn, pokeName(raid.foeId));
  const boss = heroBoss.value;
  return boss ? pokeName(boss.foeId, boss.nameZh) : '';
});

const isNormalCapture = computed(() => isBoss.value && selectedDiff.value === '0');
const normalKnobs = computed(() => {
  const boss = currentBoss.value;
  if (!isNormalCapture.value || boss?.kind !== 'zone') return;
  const [hp, power] = eliteSource.knobs['zone/' + boss.foeId + '/0'];
  return { hp, power };
});
const isChroma = computed(() => selectedDiff.value === 'chroma');
const isMegaCapture = computed(() => isMegaRaid.value && selectedDiff.value === 'capture');
function spriteUrl(id: number) {
  return pokemonSpriteUrl(id, dexNumById.get(id));
}

function leagueBattleCount(league: LeagueChallenge): string {
  return tf('{n} 战', '{n} Battles', { n: league.battleCount }, '{n} 戦');
}


function selectBoss(foeId: number) {
  selectedFoeId.value = foeId;
}

function jumpToBaseBoss(baseId: number) {
  regionFilter.value = 'all';
  searchQuery.value = '';
  selectedFoeId.value = baseId;
  bossDiff.value = '1';
}

</script>

<template>
  <div class="lc-wrap">
    <div class="pc-seg lc-mode" role="group" :aria-label="t('挑战模式', 'Challenge Mode', '挑戦モード')">
      <button type="button" class="pc-seg-btn" :class="{ active: isBoss }" :aria-pressed="isBoss" @click="selectMode('boss')">
        {{ tf('神兽挑战 ({n})', 'Legendary Bosses ({n})', { n: bosses.length }, '伝説のポケモン ({n})') }}
      </button>
      <button type="button" class="pc-seg-btn" :class="{ active: isLeague }" :aria-pressed="isLeague" @click="selectMode('league')">
        {{ tf('联盟挑战 ({n} 地区)', 'League Elites ({n} Regions)', { n: leagues.length }, 'リーグ ({n}地方)') }}
      </button>
      <button type="button" class="pc-seg-btn" :class="{ active: isMegaRaid }" :aria-pressed="isMegaRaid" @click="selectMode('mega-raid')">
        {{ tf('传说超级团体战（{n}）', 'Legendary Mega Raids ({n})', { n: megaRaids.length }, '伝説メガレイド ({n})') }}
      </button>
      <button type="button" class="pc-seg-btn" :class="{ active: isChapterMegaRaid }" :aria-pressed="isChapterMegaRaid" @click="selectMode('chapter-mega-raid')">
        {{ tf('章节超级团体战（{n}）', 'Chapter Mega Raids ({n})', { n: chapterMegaRaids.length }, '章のメガレイド ({n})') }}
      </button>
      <button type="button" class="pc-seg-btn" :class="{ active: isWorld }" :aria-pressed="isWorld" @click="selectMode('world-boss')">
        {{ t('世界首领', 'World Boss', 'ワールドボス') }}
      </button>
    </div>
    <WorldBossView v-if="isWorld" v-model:phase="worldPhase" />
    <div v-else class="lc-layout" :class="{ 'lc-layout-league': isLeague }">
      <!-- 左栏：神兽列表（移动端为横向滑动条） -->
      <aside v-if="isBoss" class="pc-panel lc-side" :aria-label="t('神兽列表', 'Boss List', '伝説のポケモン一覧')">
        <input
          v-model="searchQuery"
          type="search"
          class="pc-input lc-search"
          :placeholder="t('搜索神兽或队员名', 'Search boss or member', 'ボスやメンバーの名前で検索')"
          :aria-label="t('搜索神兽或队员名', 'Search boss or member', 'ボスやメンバーの名前で検索')"
        />
        <div ref="bossListEl" class="lc-boss-list">
          <div v-for="g in groupedBosses" :key="g.region" class="lc-group" role="group" :aria-label="regionName(g.region)">
            <div class="lc-region" aria-hidden="true">{{ regionName(g.region) }}</div>
            <div class="lc-group-grid">
              <button
                v-for="b in g.bosses"
                :key="b.foeId"
                type="button"
                class="lc-boss"
                :class="{ active: currentBoss?.foeId === b.foeId }"
                :aria-current="currentBoss?.foeId === b.foeId ? 'true' : undefined"
                :title="pokeName(b.foeId, b.nameZh)"
                @click="selectBoss(b.foeId)"
              >
                <img :src="spriteUrl(b.foeId)" alt="" width="40" height="40" class="lc-boss-sprite" loading="lazy" />
                <span class="lc-boss-name">{{ pokeName(b.foeId, b.nameZh) }}</span>
              </button>
            </div>
          </div>
          <div v-if="!groupedBosses.length" class="lc-boss-empty">{{ t('没有匹配的神兽。', 'No matching bosses.', '該当するポケモンがいません。') }}</div>
        </div>
      </aside>
      <aside v-else-if="isMegaRaid" class="pc-panel lc-side" :aria-label="t('团体战首领', 'Mega Raid Bosses', 'レイドボス')">
        <div ref="bossListEl" class="lc-boss-list">
          <div class="lc-group-grid mega-raid-grid">
            <button
              v-for="raid in megaRaids"
              :key="raid.foeId"
              type="button"
              class="lc-boss"
              :class="{ active: currentMegaRaid?.foeId === raid.foeId }"
              :aria-current="currentMegaRaid?.foeId === raid.foeId ? 'true' : undefined"
              @click="selectedMegaRaidId = raid.foeId"
            >
              <img :src="spriteUrl(raid.foeId)" alt="" width="40" height="40" class="lc-boss-sprite" loading="lazy" />
              <span>{{ t(raid.nameZh, raid.nameEn, pokeName(raid.foeId)) }}</span>
            </button>
          </div>
        </div>
      </aside>
      <aside v-else-if="isChapterMegaRaid" class="pc-panel lc-side" :aria-label="t('章节团体战首领', 'Chapter Mega Raid Bosses', '章のレイドボス')">
        <div ref="bossListEl" class="lc-boss-list">
          <div class="lc-group-grid mega-raid-grid">
            <button
              v-for="raid in chapterMegaRaids"
              :key="raid.foeId"
              type="button"
              class="lc-boss"
              :class="{ active: currentChapterMegaRaid?.foeId === raid.foeId }"
              :aria-current="currentChapterMegaRaid?.foeId === raid.foeId ? 'true' : undefined"
              @click="selectedChapterMegaRaidId = raid.foeId"
            >
              <span class="pc-badge pc-badge-purple">Ch.{{ raid.chapterNum }} · {{ t(raid.regionZh, raid.regionEn, regionName(raid.region)) }}</span>
              <img :src="spriteUrl(raid.foeId)" alt="" width="40" height="40" class="lc-boss-sprite" loading="lazy" />
              <span>{{ t(raid.nameZh, raid.nameEn, pokeName(raid.foeId)) }}</span>
              <span v-if="raid.shinyOnly" class="pc-badge pc-badge-neutral">{{ t('必定闪光', 'Always Shiny', '必ず色違い') }}</span>
            </button>
          </div>
        </div>
      </aside>

      <!-- 挑战详情与配队 -->
      <section class="lc-main">
        <div v-if="isBoss && !currentBoss" class="pc-empty lc-main-empty">{{ t('没有匹配的神兽。', 'No matching bosses.', '該当するポケモンがいません。') }}</div>

        <div v-else class="lc-sheet">
          <template v-if="currentLeague">
            <div v-if="regionFilter === 'all'" class="diff-tabs league-regions" role="group" :aria-label="t('联盟地区', 'League Region', 'リーグの地方')">
              <button
                v-for="league in leagues"
                :key="league.region"
                type="button"
                class="diff-tab"
                :class="{ active: currentLeague.region === league.region }"
                :aria-pressed="currentLeague.region === league.region"
                @click="selectedLeagueRegion = league.region"
              >
                <span>{{ t(league.regionZh, league.regionEn, regionName(league.region)) }}</span>
                <span class="tab-detail">{{ leagueBattleCount(league) }}</span>
              </button>
            </div>
            <div class="league-hero">
              <div class="league-title">
                <strong class="bh-name">{{ challengeName }}</strong>
                <span class="pc-meta">{{ leagueBattleCount(currentLeague) }}</span>
              </div>
              <ul class="league-members" :aria-label="t('联盟成员', 'League Opponents', 'リーグメンバー')">
                <li v-for="member in currentLeague.members" :key="member.leader" class="league-member">
                  <strong>{{ trTerm(member.leader) }}</strong>
                  <span
                    v-if="member.type"
                    :class="typeColors[member.type] ? 'pc-type-pill' : 'pc-badge pc-badge-neutral'"
                    :data-type="member.type"
                    :style="{ backgroundColor: typeColors[member.type]?.color }"
                  >
                    {{ typeName(member.type) }}
                  </span>
                  <span v-if="member.champion" class="pc-badge pc-badge-purple">{{ t('冠军', 'Champion', 'チャンピオン') }}</span>
                </li>
              </ul>
            </div>
            <details class="lc-rules">
              <summary>{{ t('联盟配队限制与首通奖励', 'League team limits and first-clear rewards', 'リーグの編成制限と初回報酬') }}</summary>
              <p class="league-rules">
                {{ t(
                  '每队限 1 只传说或幻兽，最多 1 只 Mega · 跨区通池 #1–#721（含 Mega） · 每战前自动复活、回满生命值并清除异常 · I–V 阶首通可自选传说宝石，V 阶额外解锁边框 · 超过当前精英阶的星级仅按 10% 折算 · 不可切后台/离线（≤15 分钟冻结，>15 分钟踢出）',
                  'Up to 1 Legendary or Mythical Pokémon and 1 Mega per team · Cross-region pool #1–#721 (including Mega forms) · The team revives, heals to full, and clears status before each battle · First clears of Tiers I–V grant a Legendary Gem of your choice. Tier V also unlocks a border · Ranks above the current Elite tier count at 10% · No background/offline AFK (≤15 min freezes, >15 min kicks out).',
                  '伝説・幻は合計1匹まで、メガは1匹まで。全地方の #1～#721（メガを含む）を使用可能。毎戦前に全員が復活し、HPと状態異常が全回復します。I～V の初回クリアで伝説のジュエルを選べ、V ではさらにフレームが解放されます。現在の段階を超える星のボーナスは10%のみ有効。バックグラウンド・オフライン不可（15分以内は一時停止、超過で退出）。'
                ) }}
              </p>
            </details>
          </template>

          <div v-else-if="heroBoss && (!isBoss || teamSource === 'public')" class="boss-hero">
            <button
              type="button"
              class="bh-sprite-link"
              :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: challengeName }, '{name}の簡易図鑑を開く')"
              :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: challengeName }, '{name}の簡易図鑑を見る')"
              :disabled="!dexNumById.has(heroBoss.foeId)"
              @click="openQuickDex(heroBoss.foeId)"
            >
              <img :src="spriteUrl(heroBoss.foeId)" alt="" width="64" height="64" class="bh-sprite" />
              <span v-if="dexNumById.has(heroBoss.foeId)" class="bh-dex-dot" aria-hidden="true">↗</span>
            </button>
            <div class="bh-meta">
              <strong class="bh-name">{{ challengeName }}</strong>
              <div v-if="currentMegaRaid" class="mega-raid-tags">
                <span class="pc-badge pc-badge-purple">
                  {{ t('周二传说超级团体战', 'Tuesday Legendary Mega Raid', '火曜日の伝説メガレイド') }}
                </span>
                <button type="button" class="pc-btn pc-btn-sm" @click="openQuickDex(currentMegaRaid.baseId)">
                  {{ tf('需持有 {name}', 'Requires {name}', { name: t(currentMegaRaid.baseNameZh, currentMegaRaid.baseNameEn, pokeName(currentMegaRaid.baseId)) }, '{name}の所持が必要') }} ↗
                </button>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('地点 {zone}', 'Location · {zone}', { zone: t(currentMegaRaid.zoneZh, currentMegaRaid.zoneEn, trTerm(currentMegaRaid.zoneZh)) }, '場所 {zone}') }}
                </span>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('满怒气大招 {move}', 'Max-Rage Move · {move}', { move: trMove(currentMegaRaid.burstZh) }, '怒り最大時の大技 {move}') }}
                </span>
              </div>
              <div v-else-if="currentChapterMegaRaid" class="mega-raid-tags">
                <span class="pc-badge pc-badge-purple">
                  Ch.{{ currentChapterMegaRaid.chapterNum }}
                  {{ t(currentChapterMegaRaid.regionZh, currentChapterMegaRaid.regionEn, regionName(currentChapterMegaRaid.region)) }} ·
                  {{ t(currentChapterMegaRaid.zoneZh, currentChapterMegaRaid.zoneEn, trTerm(currentChapterMegaRaid.zoneZh)) }}
                </span>
                <span class="pc-badge pc-badge-neutral">
                  {{ tf('掉落 {stone}', 'Drops {stone}', { stone: t(currentChapterMegaRaid.stoneZh, currentChapterMegaRaid.stoneEn, trTerm(currentChapterMegaRaid.stoneZh)) }, 'ドロップ {stone}') }} ·
                  {{ currentChapterMegaRaid.shinyOnly
                    ? t('100% 必掉闪光石', '100% Guaranteed Shiny Stone', '色違い用の石を必ずドロップ')
                    : tf('{rate}% 掉落', '{rate}% Drop Rate', { rate: Math.round(currentChapterMegaRaid.dropRate * 100) }, 'ドロップ率 {rate}%') }}
                </span>
                <button type="button" class="pc-btn pc-btn-sm" @click="openQuickDex(currentChapterMegaRaid.baseId)">
                  {{ tf('需持有 {name}', 'Requires {name}', { name: t(currentChapterMegaRaid.baseNameZh, currentChapterMegaRaid.baseNameEn, pokeName(currentChapterMegaRaid.baseId)) }, '{name}の所持が必要') }} ↗
                </button>
                <span v-if="currentChapterMegaRaid.trainerZh" class="pc-badge pc-badge-neutral">
                  {{ tf('训练家 · {name}', 'Trainer · {name}', { name: t(currentChapterMegaRaid.trainerZh, currentChapterMegaRaid.trainerEn ?? currentChapterMegaRaid.trainerZh, trTerm(currentChapterMegaRaid.trainerZh)) }, 'トレーナー・{name}') }}
                </span>
              </div>
            </div>
          </div>

          <details v-if="isMegaRaid" class="lc-rules mega-raid-rules">
            <summary>{{ t('周二开放条件、配队限制与奖励', 'Tuesday raid requirements, team limits and rewards', '火曜日の解放条件・編成制限・報酬') }}</summary>
            <EliteMegaRules :id="currentMegaRaid!.foeId" />
            <p>{{ t(
              '卡洛斯联盟通关后，每周二（巴黎时间）开放 · 每队限 1 只传说或幻兽、最多 1 只 Mega · 跨区通池 #1–#721（含 Mega）',
              'Opens on Tuesdays (Paris time) after clearing the Kalos League · Up to 1 Legendary or Mythical Pokémon and 1 Mega per team · Cross-region pool #1–#721 (including Mega forms)',
              'カロスリーグクリア後、毎週火曜日（パリ時間）に開催。伝説・幻は合計1匹まで、メガは1匹まで。全地方の #1～#721（メガを含む）を使用可能。'
            ) }}</p>
            <p>{{ t(
              '普通捕获前需持有首领对应的基础形态，捕获成功后解锁精英 I。精英 I、II、IV、V 首通可获得对应属性的至尊宝石，精英 III 首通解锁边框。通关精英 V 后解锁异色捕获。超过当前精英阶的星级加成只计 10%。',
              'You must own the base form of the boss to start Normal Capture. Catching it unlocks Elite I. First clears of Elite I, II, IV and V award type-specific Supreme Gems. Elite III unlocks a border and Elite V unlocks Shiny capture. Rank bonuses above the current Elite tier count at 10%.',
              '通常捕獲にはボスの元の姿が必要です。捕獲するとエリート I が解放されます。I・II・IV・V の初回クリアで対応タイプの至高のジュエルを獲得し、III でフレームが解放されます。V をクリアすると色違いを捕獲できます。現在の段階を超える星のボーナスは10%のみ有効です。'
            ) }}</p>
          </details>
          <details v-else-if="isChapterMegaRaid" class="lc-rules mega-raid-rules">
            <summary>{{ t('阶级光环与掉落规则', 'Rank aura and drops', 'ランクオーラとドロップのルール') }}</summary>
            <p>
              {{ t('卡洛斯联盟通关后开放，按 7.5% 概率在对应天气时段轮换', 'Unlocks after the Kalos League with a 7.5% rotation chance in matching weather slots', 'カロスリーグクリア後に解放。対応する天候の時間帯に7.5%の確率で出現') }} ·
              <strong>{{ t('传说与幻兽数量不限', 'No Legendary or Mythical limit', '伝説・幻の数に制限なし') }}</strong> ·
              {{ t('最多 1 只 Mega · 跨区通池 #1–#721（含 Mega）',
                'Max 1 Mega · Cross-region pool #1–#721 (including Mega forms)', 'メガは1匹まで。全地方の #1～#721（メガを含む）を使用可能') }}
            </p>
            <p>
              <strong>{{ t('阶级光环（AURA = 1）', 'Rank Aura (AURA = 1)', 'ランクオーラ（AURA = 1）') }}</strong>
              {{ t('下，非闪光 R1–R5 会放大首领生命值（×Xt）与攻击（×Xt²）。', ' makes non-Shiny R1–R5 amplify boss HP (×Xt) and Attack (×Xt²).', 'では、通常色の R1～R5 がボスのHP（×Xt）と攻撃（×Xt²）を増やします。') }}
              {{ t('闪光宝可梦免受光环惩罚，享地区异色图鉴 +2%–+20% 加成。9 场天气团体战有 90% 普通、10% 闪光（属性 +10%）。Ch.90 超级路卡利欧 100% 闪光，首胜必掉闪光进化石。v0.6.21 起已支持离线挂机补算，天气窗口结束后自动退回进入前的普通章节继续补算。',
                'Shiny Pokémon ignore the aura penalty and gain +2%–+20% from the regional Shiny Dex. The nine weather raids are 90% Normal and 10% Shiny (+10% stats). Ch.90 Mega Lucario is always Shiny and guarantees a Shiny Stone on the first win. Since v0.6.21, offline catch-up is supported; once the weather window ends, remaining offline time continues on your previous chapter.', '色違いのポケモンはオーラの影響を受けず、地方別の色違い図鑑ボーナス +2%～+20% が適用されます。天候レイド9種は通常色90%、色違い10%（能力 +10%）。第90章のメガルカリオは必ず色違いで、初勝利時に色違い用の進化石を必ず落とします。v0.6.21 からオフライン分も計算され、天候の終了後は元の通常章に戻って計算を続けます。') }}
            </p>
          </details>

          <details v-if="currentMegaRaid" :key="currentMegaRaid.foeId" class="lc-rules">
            <summary>{{ t('官方推荐宝可梦', 'Official Pokémon picks', '公式おすすめポケモン') }}</summary>
            <OfficialMegaRaidTips :members="officialPicks" />
          </details>
          <strong v-if="currentMegaRaid && teamSource === 'public'" class="pc-meta">{{ t('本站实测阵容', 'Our tested teams', '当サイトの実測編成') }}</strong>
          <div class="diff-tabs" :class="{ 'league-diffs': !isBoss }" role="group" :aria-label="t('切换挑战难度', 'Select Difficulty', '挑戦難易度を切り替え')">
            <button
              v-for="d in diffOptions"
              :key="d.key"
              type="button"
              :aria-pressed="selectedDiff === d.key"
              :disabled="isBoss && d.key !== '0' && !currentBoss?.hasElite && !(d.key === 'chroma' && driveCapture)"
              class="diff-tab"
              :class="{ active: selectedDiff === d.key }"
              @click="selectDifficulty(d.key)"
            >
              <span>{{ t(d.zh, d.en, d.ja) }}</span>
            </button>
          </div>

          <BoxTeamPanel
            v-if="challengeResolved && eliteTarget"
            v-model:source="teamSource"
            mode="elite"
            :target="entry?.ready ? eliteTarget : null" :preview-target="eliteTarget"
            :context="entry?.context"
            :night="entry?.night"
          >
            <template #target-link>
              <button v-if="isBoss && heroBoss && dexNumById.has(heroBoss.foeId)" class="pc-btn pc-btn-sm"
                type="button" @click="openQuickDex(heroBoss.foeId)">
                {{ tf('{name}图鉴','{name} Pokédex',{name:challengeName}, '{name}の図鑑') }} ↗
              </button>
            </template>
            <template #settings="{ box, revision }">
              <EliteBoxSettings
                :key="targetKey+':'+revision"
                :target="eliteTarget" :box="box" :revision="revision"
                @change="entry = $event"
              />
            </template>
            <template #result="{ report, simulation, revision, teamIndex }">
              <EliteBoxResult v-if="simulation" :report="report" :simulation="simulation" :revision="revision" :team-index="teamIndex" />
            </template>
          </BoxTeamPanel>

          <template v-if="teamSource === 'public'">
          <section v-if="currentMegaRaid && selectedDiff === '1'" class="lc-repeat">
            <strong v-if="currentMegaRaid.eliteReward">{{ tf('精英 I 首通奖励：{reward}', 'Elite I first-clear reward: {reward}', {
              reward: t(currentMegaRaid.eliteReward.zh, currentMegaRaid.eliteReward.en, typeName(currentMegaRaid.eliteReward.type) + 'タイプの至高のジュエル')
            }, 'エリート I 初回報酬は{reward}') }}</strong>
            <p>{{ t('普通捕获成功后才能挑战精英 I。精英 I 只需通关一次，不进行捕获。',
              'Catch the normal form to unlock Elite I. Clear it once for the reward. There is no catch attempt in Elite I.', '通常捕獲に成功するとエリート I に挑戦できます。エリート I は1回クリアすればよく、捕獲はありません。') }}</p>
          </section>
          <!-- 无独立精英的特殊形态提示 -->
          <div v-if="isBoss && currentBoss && !currentBoss.hasElite && currentBoss.noEliteReason" class="no-elite-note">
            <span>{{ trNoEliteReason(currentBoss.noEliteReason) }}</span>
            <button v-if="baseEliteBoss" type="button" class="pc-btn pc-btn-sm" @click="jumpToBaseBoss(baseEliteBoss.foeId)">
              {{ t('查看本体精英 I~V →', 'View Base Forme Elite I–V →', '元の姿のエリート I～V を見る →') }}
            </button>
          </div>

          <p v-if="isBoss && currentBoss && isDeoxys(currentBoss.foeId) && selectedDiff !== '0'" class="normal-rules elite-note">
            {{ t('四种形态共用代欧奇希斯（#386）的精英入口和通关进度。对手每周自动轮换，不能手动选择。请按游戏中本周的形态查看配队。', 'All four formes share the Deoxys (#386) Elite entry and progress. The opponent rotates weekly and cannot be selected manually. Use the teams for this week’s in-game forme.', '4フォルムはデオキシス（#386）のエリートへの入口とクリア状況を共有します。対戦相手は毎週自動で変わり、手動では選べません。今週のフォルムに合わせて編成を確認してください。') }}
          </p>
          <details v-if="isNormalCapture" class="lc-rules">
            <summary>{{ t('普通捕获条件与投球规则','Normal capture and throws', '通常捕獲の条件と投球ルール') }}</summary>
            <p class="normal-rules">
              {{ t('击败后才会尝试捕获。','A catch attempt requires a win.', '撃破後にのみ捕獲を試みます。') }}
            <template v-if="normalKnobs">
              {{ tf('首领基础倍率：HP ×{hp}，伤害 ×{power}。', 'Base boss multipliers: HP ×{hp}, damage ×{power}.', { hp: normalKnobs.hp, power: normalKnobs.power }, 'ボスの基本倍率は HP ×{hp}、ダメージ ×{power}。') }}
              {{ t('同一形态连续投失 250 次后，第 251 球捕获率增加 0.1 个百分点，之后每次投失再增 0.1 个百分点，最高 60%。', 'After 250 misses on the same form, throw 251 gains 0.1 percentage points. Each further miss adds another 0.1 points, up to 60%.', '同じ姿で250球連続失敗すると、251球目の捕獲率が0.1ポイント上がります。以降は失敗ごとに0.1ポイントずつ上がり、上限は60%です。') }}
              {{ t('非异色队员进阶会增强光环，异色队员不会。首领 HP 再乘光环系数，伤害再乘该系数的平方。', 'Ranking up non-Shiny teammates increases the aura. Shiny teammates do not increase it. The aura multiplies boss HP by its factor and damage by the square of that factor.', '通常色のランクを上げるとオーラが強くなります。色違いは影響しません。ボスのHPにはオーラ係数、ダメージにはその2乗をさらに掛けます。') }}
            </template>
            </p>
          </details>

          <section v-if="isMegaCapture" class="lc-repeat">
            <strong>{{ tf('普通捕获每胜投 1 球，基础捕获率为 {p}%。', 'Normal capture grants one throw per win at a base chance of {p}%.', { p: currentMegaRaid!.catchRate * 100 }, '通常捕獲では勝利ごとに1球投げられます。基本捕獲率は {p}% です。') }}</strong>
            <p>{{ t('捕获失败需重打普通捕获，成功后解锁精英 I。普通捕获使用精英 I 的战斗参数，不计入首通。',
              'Retry Normal Capture after a failed throw. A catch unlocks Elite I. The battle uses Elite I stats but does not count as a first clear.', '捕獲に失敗したら通常捕獲に再挑戦します。成功するとエリート I が解放されます。戦闘条件はエリート I と同じですが、初回クリアには含まれません。') }}</p>
          </section>
          <EliteCoreTeams v-if="challengeResolved && eliteTarget" :target="eliteTarget" />
          </template>
        </div>

        <details class="lc-freeze-alert" :class="{ 'is-offline-ok': isChapterMegaRaid || isMegaCapture || isChroma }">
          <summary>{{ t('游戏规则','Game rules', 'ゲームのルール') }}</summary>
          <p v-if="isMegaCapture || (isMegaRaid && selectedDiff === '1')">
            {{ t('超过 R1 的星级加成只计 10%，没有阶级光环。', 'Rank bonuses above R1 count at 10%. There is no rank aura.', 'R1 を超える星のボーナスは10%のみ有効。ランクオーラはありません。') }}
          </p>
          <p>
            <template v-if="isMegaRaid">
              {{ isMegaCapture ? t('普通捕获支持离线补算。', 'Normal Capture supports offline progress.', '通常捕獲はオフラインでも進みます。')
                : isChroma ? t('异色捕获循环支持离线补算。', 'The Shiny capture loop supports offline progress.', '色違い捕獲の繰り返しはオフラインでも進みます。')
                : t('精英 I–V 不支持离线补算，切到后台会暂停。', 'Elite I–V pause in the background and do not support offline progress.', 'エリート I～V はオフライン非対応で、バックグラウンドでは一時停止します。') }}
            </template>
            <template v-else-if="isChroma">{{ t('精英 V 通关后，首次异色挑战即可离线。', 'After Elite V, the first Shiny battle can run offline.', 'エリート V クリア後、色違いは初戦からオフラインに対応します。') }}</template>
            <template v-else>{{ isChapterMegaRaid
              ? t('章节团体战可离线补算，天气时段结束后自动返回原章节。', 'Chapter raids allow offline progress until the weather changes.', '章のレイドはオフライン対応で、天候の終了後は元の章に自動で戻ります。')
              : isNormalCapture
                ? t('离线限制：精英 I–V 挑战须保持前台。', 'Elite I–V battles require the game in the foreground.', 'オフライン制限・エリート I～V は画面を開いたままにしてください。')
                : t('精英 I–V 挑战切到后台会暂停，超过 15 分钟会退出。', 'Elite I–V battles pause in the background and end after 15 minutes.', 'エリート I～V はバックグラウンドで一時停止し、15分を超えると退出します。') }}</template>
          </p>
          <p v-if="isMegaRaid" class="lc-freeze-detail">
            {{ isMegaCapture || isChroma
              ? t('离线最多补算最近 8 小时。巴黎时间周二结束后，已开打的一场可以结算，之后不再开新场。首领以当周公告为准。',
                'Offline progress covers up to the last 8 hours. When Tuesday ends in Paris, a battle already in progress can finish, but no new battle can start. Check the weekly announcement for the boss.', 'オフライン分は直近8時間まで計算されます。火曜日（パリ時間）が終わると、開始済みの1戦は精算できますが、次の戦闘は始まりません。ボスは今週のお知らせで確認してください。')
              : t('离开不超过 15 分钟可在开放时段内继续，超过 15 分钟则退出挑战。',
                'Return within 15 minutes while the raid is open to resume. After 15 minutes, the challenge ends.', '離れてから15分以内なら開催時間中に再開できます。15分を超えると退出します。') }}
          </p>
          <template v-else-if="isChapterMegaRaid">
            <p class="lc-freeze-title">
              {{ t(
                '从 v0.6.21 起，手动进入章节超级团体战后，即使切到后台、锁屏或关闭页面，战斗和掉落也会离线补算。',
                'Since v0.6.21, battles and drops in a chapter raid continue offline after you enter, even if you switch apps, lock the screen or close the tab.',
                'v0.6.21 以降、章のメガレイドに手動で入ると、バックグラウンド・画面ロック・ページを閉じた状態でも戦闘とドロップが計算されます。'
              ) }}
            </p>
            <p class="lc-freeze-detail">
              <strong>{{ t('章节超级团体战：', 'Chapter Mega Raids: ', '章のメガレイド：') }}</strong>
              {{ t(
                '每轮约 1 小时天气窗口；若离线期间天气时段结束，系统会自动退出团体战，并将剩余离线时长顺延补算到你进入前的普通章节。',
                'Each spawn lasts ~1 weather hour. If the weather window ends while you are offline, you exit automatically and remaining offline time plays out on your previous chapter.',
                '天候は1回約1時間です。オフライン中に天候が終わると自動でレイドを退出し、残りの時間は元の通常章で計算されます。'
              ) }}
            </p>
          </template>
          <template v-else>
            <p class="lc-freeze-title">
              {{ t(
                '精英 I–V 挑战期间，切到后台、锁屏或关闭页面会暂停战斗。离开不超过 15 分钟可继续，超过 15 分钟则在返回时退出挑战，回到普通章节。',
                'During Elite I–V battles, switching apps, locking the screen or closing the tab pauses combat. Return within 15 minutes to resume. After that, you return to the regular chapter.',
                'エリート I～V ではバックグラウンド・画面ロック・ページを閉じると戦闘が一時停止します。15分以内なら再開でき、超えると復帰時に退出して通常章に戻ります。'
              ) }}
            </p>
            <p class="lc-freeze-detail">
              <template v-if="isBoss">
                <strong>{{ t('神兽挑战：', 'Legendary Bosses: ', '伝説のポケモンへの挑戦：') }}</strong>
                {{ t(
                  '精英 I–V 需保持前台。通关精英 V 后，异色捕获从首战起就支持离线补算。',
                  'Keep Elite I–V in the foreground. After Elite V, Shiny raids support offline progress from the first battle.',
                  'エリート I～V は画面を開いたままにしてください。V クリア後は色違い捕獲の初戦からオフラインに対応します。'
                ) }}
              </template>
              <template v-else-if="isLeague">
                <strong>{{ t('联盟挑战：', 'League Elites: ', 'リーグ挑戦：') }}</strong>
                {{ t(
                  '6 大地区联盟精英 I–V 阶连战全程受 15 分钟冻结/踢出限制，不可切后台或离线挂机。',
                  'All 6 regional League Elite I–V gauntlets are subject to the 15-min freeze/kick rule and cannot run in the background or offline.',
                  '全6地方のリーグ・エリート I～V の連戦には15分の一時停止・退出制限があります。バックグラウンドやオフラインでは進みません。'
                ) }}
              </template>
              {{ t(
                ' 桌面端建议用独立窗口挂在前台不最小化，手机端可开启游戏内“省电待机模式”保持前台黑屏不断线。',
                ' Keep a non-minimized standalone window visible on desktop, or enable the in-game Power-Saving Standby Mode on mobile.',
                ' パソコンでは別ウィンドウを最小化せずに開いておきましょう。スマホではゲーム内の「省電力待機モード」で接続を保ったまま画面を暗くできます。'
              ) }}
            </p>
          </template>
        </details>
      </section>
    </div>
  </div>
</template>

<style scoped>
.lc-wrap {
  --vp-c-brand-1: var(--accent);
  --vp-c-brand-soft: var(--tint);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.lc-wrap .lc-mode {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin-bottom: 8px;
}
.lc-mode .pc-seg-btn { white-space: normal; min-width: 0; }
.lc-mode:lang(ja) .pc-seg-btn { height: auto; min-height: 32px; padding: 5px 4px; line-height: 1.4; }

.lc-repeat { margin: 12px 0; padding-left: 12px; border-left: 3px solid var(--vp-c-brand-1); }
.lc-repeat p { margin: 4px 0; font-size: 13px; line-height: 1.65; color: var(--vp-c-text-2); font-variant-numeric: tabular-nums; }
.lc-freeze-alert, .lc-rules {
  font-size: var(--pc-fs-sm);
  line-height: 1.5;
  color: var(--vp-c-text-2);
}
.lc-freeze-alert { margin: 16px 0 0; border-top: 1px solid var(--pc-border); }
.lc-freeze-alert summary, .lc-rules summary {
  padding: 6px 0;
  color: var(--vp-c-text-1);
  font-weight: 600;
  cursor: pointer;
}
.lc-wrap summary::marker, .lc-wrap summary:hover { color: var(--accent); }
.lc-wrap .lc-freeze-alert p { margin: 0 0 6px; line-height: 1.55; }
.lc-sheet { container-type: inline-size; }
.lc-sheet > .lc-rules { margin-bottom: 8px; }
.lc-sheet > .lc-rules[open] { padding-bottom: 8px; border-bottom: 1px dashed var(--keyline); }

/* 布局：移动端上下堆叠，桌面端左右分栏 */
.lc-layout {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.lc-layout.lc-layout-league {
  display: block;
}

.lc-main {
  min-width: 0;
}

.lc-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  margin-bottom: 0;
  min-width: 0;
}

.lc-side .lc-search {
  flex: none;
  width: 100%;
  min-width: 0;
  max-width: none;
  height: 32px;
  font-size: var(--pc-fs-sm);
}

/* 神兽列表：所有宽度都按地区分组；窄屏限高可滚动，桌面端为吸顶侧栏 */
.lc-boss-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 146px;
  padding: 3px;
  scroll-padding: 32px 0 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.lc-group-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: 4px;
}

.lc-group-grid.mega-raid-grid {
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
}

.lc-region {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 6px 4px 4px;
  background: var(--pc-card-bg);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
}

.lc-boss-empty {
  padding: 12px 4px;
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
}

.lc-boss {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding: 4px;
  border-radius: var(--pc-r-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: var(--pc-fs-xs);
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.lc-boss:hover {
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
}

.lc-boss.active {
  background: var(--vp-c-brand-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  font-weight: 700;
}

.lc-boss-sprite {
  width: 40px;
  height: 40px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.lc-boss-name {
  max-width: 100%;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.lc-main-empty {
  margin: 12px 0;
}

@media (min-width: 1080px) {
  .lc-layout {
    display: grid;
    grid-template-columns: 232px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  .lc-side {
    position: sticky;
    top: calc(var(--vp-nav-height, 64px) + 16px);
    max-height: calc(100vh - var(--vp-nav-height, 64px) - 32px);
    margin-bottom: 12px;
  }

  .lc-boss-list {
    flex: 1 1 auto;
    min-height: 0;
    max-height: none;
  }

  .lc-group-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

/* 神兽详情头 */
.boss-hero {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 10px 14px;
  padding: 8px 14px 8px 8px;
  border-block: 1px solid var(--keyline);
  border-radius: 6px;
  margin-bottom: 8px;
}

.bh-sprite {
  width: 84px;
  height: 84px;
  object-fit: contain;
  image-rendering: pixelated;
  filter: drop-shadow(0 2px 0 var(--stamp)) drop-shadow(0 -1px 0 white);
}

.bh-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bh-name {
  font-size: var(--pc-fs-xl);
  color: var(--vp-c-text-1);
}

.mega-raid-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.lc-wrap :is(.mega-raid-tags, .mega-raid-grid, .league-member) .pc-badge {
  padding: 0;
  background: none;
  border: none;
  color: var(--vp-c-text-2);
  font-size: var(--pc-fs-xs);
  white-space: normal;
  line-height: 1.45;
}
.lc-wrap .mega-raid-tags > span + span { border-left: 1px solid var(--keyline); padding-left: 6px; }
.mega-raid-tags .pc-btn { max-width: 100%; white-space: normal; height: auto; }

.lc-wrap .mega-raid-rules p {
  margin: 0;
}

.lc-wrap .mega-raid-rules p + p {
  margin-top: 4px;
}

.bh-sprite-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  width: 124px;
  height: 88px;
  background: var(--atlas-places) 60% calc(var(--entry) * 100% / 12) / auto 1300% no-repeat;
  image-rendering: pixelated;
  border-radius: 4px;
  cursor: pointer;
}
.bh-sprite-link:disabled { cursor: default; }
.bh-sprite-link:enabled:hover {
  box-shadow: 0 0 0 2px var(--accent);
}

.bh-dex-dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--vp-c-bg);
  border: 1px solid var(--pc-border);
  color: var(--pc-muted);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.bh-sprite-link:hover .bh-dex-dot {
  background: var(--ink);
  border-color: var(--stamp);
  color: #ffffff;
}

/* 难度切换 */
.diff-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 68px), 1fr));
  gap: 4px;
  margin-bottom: 8px;
}

.diff-tab {
  padding: 7px 4px;
  min-height: 36px;
  border-radius: 5px;
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  line-height: 1.35;
  white-space: normal;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.diff-tab:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
}

.diff-tab.active,
.diff-tab.active:hover:not(:disabled),
.diff-tab.active:focus-visible {
  border-color: var(--keyline);
  background: var(--tint);
  color: var(--accent);
}

.diff-tab:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.league-regions,
.league-diffs {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 110px), 1fr));
}

.league-regions .diff-tab,
.league-diffs .diff-tab {
  white-space: normal;
}

.tab-detail {
  display: block;
  margin-top: 4px;
  font-size: var(--pc-fs-xs);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.league-hero {
  padding: 12px 14px;
  border-block: 1px solid var(--keyline);
  border-radius: 6px;
}
.league-title::before {
  content: '';
  width: 38px;
  height: 38px;
  background: var(--atlas-marks) 0 calc(var(--entry) * 100% / 12) / 100% 1300% no-repeat;
  image-rendering: pixelated;
}

.league-title,
.league-member {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.lc-wrap .league-members {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0;
  padding: 0;
  list-style-type: none;
}

.lc-wrap .league-member {
  margin: 0;
  padding: 2px 8px 2px 0;
  border-right: 1px solid var(--keyline);
  font-size: var(--pc-fs-sm);
}

.lc-wrap .league-rules,
.lc-wrap .normal-rules {
  margin: 0;
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
  line-height: 1.5;
}

.lc-wrap .elite-note { margin-bottom: 10px; }
.no-elite-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  margin-bottom: 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
}

@media (max-width: 1079px) {
  .lc-wrap .lc-mode { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lc-mode .pc-seg-btn:last-child { grid-column: 1 / -1; }
  .lc-layout { gap: 10px; }
  .lc-side { padding: 6px; }
  .lc-boss-list { flex-direction: row; overflow: auto; }
  .lc-group, .lc-group-grid.mega-raid-grid { flex: none; }
  .lc-group-grid, .lc-group-grid.mega-raid-grid { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: 88px; }
  .lc-group-grid.mega-raid-grid { grid-auto-columns: 154px; align-items: start; }
  .lc-region { left: 0; width: fit-content; padding-block: 0; }
  .lc-boss-list:has(.mega-raid-grid) { max-height: 196px; }
}
@container (max-width: 520px) {
  .boss-hero { grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; padding: 6px; }
  .bh-sprite-link { width: 86px; height: 74px; }
  .bh-sprite { width: 72px; height: 72px; }
}
@media (prefers-reduced-motion: reduce) {
  .lc-wrap :is(button, .filter-chip, .mfb-caret, .bh-dex-dot) { transition: none; }
}
</style>
