<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import chaptersData from '../../data/chapters.json';
import { getTypeTextColor } from '../utils/typeColor';
import { openQuickDex } from '../utils/quickDex';
import { useLocale, isMegaPokemon } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { pokemonSpriteUrl } from '../utils/sprite';
import {
  progressionRegion,
  REGIONS
} from '../utils/pageContext';
import PokemonSlot from './PokemonSlot.vue';
import TeamAvatarStrip from './TeamAvatarStrip.vue';

const { isEn, t, tf, pokeName, typeName, regionName } = useLocale();
const { trTerm, trProgressionRestriction } = useDomainI18n();

type TeamEntry = {
  rank: number;
  displayRank?: number;
  isTied?: boolean;
  isLeagueDefault?: boolean;
  leagueChapterCount?: number;
  level: number;
  levels?: number[];
  totalXp?: number;
  ids: number[];
  winRate: number;
  lv100WinRate?: number;
  avgTurns: number;
  easePenalty?: number;
  hasSeasonOrWeather?: boolean;
  isEasyObtain?: boolean;
  restrictedTags?: string[];
  restrictedTagsEn?: string[];
  bIdx?: number;
  diff?: { s: string[] };
};

type BranchData = {
  leaderZh: string;
  leaderEn?: string;
  leaderType: string;
  chapterCap?: number;
  enemyMaxLv: number;
  enemyTeam: { id: number; nameZh: string; nameEn?: string; level: number }[];
  weaknesses: { type: string; weakCount: number; quadCount: number; avgMult: number }[];
  legalPoolSize: number;
  recommendedLevel: number;
  minTotalXp?: number;
  leagueDefaultTeam?: TeamEntry | null;
  teams: TeamEntry[];
};

type ChapterEntry = {
  chapterNo: number;
  chapterCap?: number;
  region: string;
  regionZh: string;
  regionEn?: string;
  nameZh: string;
  nameEn?: string;
  routeSummaryZh: string;
  routeSummaryEn?: string;
  isLeague: boolean;
  isPostLeague: boolean;
  badgeZh: string;
  badgeEn?: string | null;
  branchPool: BranchData[];
  branchRef: Record<string, number>;
};

type FossilChoice = {
  item: string;
  itemZh: string;
  monId: number;
  finalId: number;
  monNameZh: string;
  finalNameZh: string;
};

type SecondStarterChoice = {
  id: number;
  nameZh: string;
  finalId: number;
  megaIds: number[];
};

type BranchSummary = {
  poolMode: 'easy' | 'full';
  starterId: number;
  fossilItem: string | null;
  kantoStarterId?: number;
  avgKept: number;
  leagueStressLevel: number;
  leagueStressWinRate: number;
  leagueLv100WinRate: number;
  leagueTop1Names: string[];
  firstFossilMainChapter: number | null;
  fossilUsedInLeagueTop1: boolean;
  fossilChaptersCount: number;
  lockedBranchForms?: Record<string, number>;
};

type RegionMetaEntry = {
  regionZh: string;
  starters: { id: number; nameZh: string; types: string[]; noteZh?: string }[];
  fossil: {
    chapterNo: number;
    locationZh: string;
    reviveChapterNo?: number;
    reviveLocationZh?: string;
    giftKey: string;
    choices: FossilChoice[];
  } | null;
  secondStarter?: {
    chapterNo: number;
    locationZh: string;
    giftKey: string;
    choices: SecondStarterChoice[];
  };
  branchSummary: Record<string, BranchSummary>;
};

const STORAGE_KEY = 'pc-progression-choices-v4';

const chapters = (chaptersData as { chapters: ChapterEntry[] }).chapters || [];
const regionMeta = ((chaptersData as { regionMeta?: Record<string, RegionMetaEntry> }).regionMeta || {}) as Record<
  string,
  RegionMetaEntry
>;

function monName(id: number) {
  return pokeName(id);
}

const chName = (ch: ChapterEntry) => (isEn.value ? ch.nameEn || ch.nameZh : ch.nameZh);
const chRoute = (ch: ChapterEntry) => (isEn.value ? ch.routeSummaryEn || ch.routeSummaryZh : ch.routeSummaryZh);
const chLeader = (br?: BranchData | null) =>
  br ? (isEn.value ? br.leaderEn || trTerm(br.leaderZh) : br.leaderZh) : '';
const teamRestrictedTags = (tm: TeamEntry) => {
  const tags = tm.restrictedTags || [];
  if (!isEn.value) return tags;
  return tags.map((tag, index) => {
    if (tag.includes('进化')) return trProgressionRestriction(tag);
    return tm.restrictedTagsEn?.[index] || trProgressionRestriction(tag);
  });
};

const activeRegion = progressionRegion;
const selectedChapterNo = ref(1);
const activeTeamRank = ref(1);
const copiedKey = ref('');

const isNarrow = ref(false);
const chapterListEl = ref<HTMLElement | null>(null);
let narrowMql: MediaQueryList | null = null;

function syncNarrow() {
  isNarrow.value = Boolean(narrowMql?.matches);
}

const allowHardMons = ref(false);
const onlyEasyObtain = ref(false);
const poolMode = computed<'easy' | 'full'>(() => (allowHardMons.value ? 'full' : 'easy'));

const selectedStarters = ref<Record<string, number>>({});
const selectedFossils = ref<Record<string, string>>({});
const selectedSecondStarters = ref<Record<string, number>>({});

function initDefaultChoices() {
  for (const r of REGIONS) {
    const rm = regionMeta[r];
    if (!rm) continue;
    if (!selectedStarters.value[r] && rm.starters.length) {
      selectedStarters.value[r] = rm.starters[0].id;
    }
    if (rm.fossil && !selectedFossils.value[r] && rm.fossil.choices.length) {
      selectedFossils.value[r] = rm.fossil.choices[0].item;
    }
    if (rm.secondStarter) selectedSecondStarters.value[r] = rm.secondStarter.choices[0].id;
  }
}

initDefaultChoices();

onMounted(() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.starters) selectedStarters.value = { ...selectedStarters.value, ...parsed.starters };
      if (parsed?.fossils) selectedFossils.value = { ...selectedFossils.value, ...parsed.fossils };
      for (const r of REGIONS) {
        const id = parsed?.secondStarters?.[r];
        if (regionMeta[r]?.secondStarter?.choices.some(choice => choice.id === id)) {
          selectedSecondStarters.value[r] = id;
        }
      }
      if (typeof parsed?.allowHardMons === 'boolean') allowHardMons.value = parsed.allowHardMons;
      if (typeof parsed?.onlyEasyObtain === 'boolean') onlyEasyObtain.value = parsed.onlyEasyObtain;
    }
  } catch {
    // 忽略无存储权限环境
  }
  narrowMql = window.matchMedia('(max-width: 959px)');
  syncNarrow();
  narrowMql.addEventListener('change', syncNarrow);
  nextTick(revealActiveChapter);
});

onBeforeUnmount(() => {
  narrowMql?.removeEventListener('change', syncNarrow);
});

watch(
  [selectedStarters, selectedFossils, selectedSecondStarters, allowHardMons, onlyEasyObtain],
  () => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          starters: selectedStarters.value,
          fossils: selectedFossils.value,
          secondStarters: selectedSecondStarters.value,
          allowHardMons: allowHardMons.value,
          onlyEasyObtain: onlyEasyObtain.value
        })
      );
    } catch {
      // 忽略无存储权限环境
    }
  },
  { deep: true }
);

const currentRegionMeta = computed(() => regionMeta[activeRegion.value] || null);
const currentSecondStarterId = computed(() => selectedSecondStarters.value[activeRegion.value]);
const secondStarterLocationTitle = computed(() => {
  const starter = currentRegionMeta.value?.secondStarter;
  if (!starter) return '';
  return `Ch.${starter.chapterNo} ${trTerm(starter.locationZh)} · ${t('附赠对应超级石', 'Includes the matching Mega Stone')}`;
});
const currentStarterId = computed(
  () => selectedStarters.value[activeRegion.value] ?? currentRegionMeta.value?.starters?.[0]?.id ?? 1
);
const starterGroupTitle = computed(() =>
  activeRegion.value === 'kalos'
    ? t(
        'v0.6.21 起卡洛斯三御三家在 Ch.85 均开放稀有野生（哈力栗 2号道路白天 / 火狐狸 白檀森林晴天 / 呱呱泡蛙 3号道路雨天）；关闭高门槛池时仅含所选初始，开启后可跨分支共用',
        'Since v0.6.21, all 3 Kalos starters spawn as Rare wild encounters in Ch.85 (Chespin: Route 2 Day / Fennekin: Santalune Forest Sun / Froakie: Route 3 Rain); included only when High-Barrier is On.'
      )
    : undefined
);
function starterOptionTitle(st: { id: number; noteZh?: string }) {
  if (st.noteZh) return t('选御三家界面按 Esc 键触发隐藏领取', 'Press Esc on starter selection to unlock');
  if (activeRegion.value === 'kalos') {
    const wildHint: Record<number, [string, string]> = {
      650: ['Ch.85 2号道路白天野生（稀有，开启高门槛池可跨分支共用）', 'Ch.85 Route 2 Day wild (Rare; shared when High-Barrier is On)'],
      653: ['Ch.85 白檀森林晴天野生（稀有，开启高门槛池可跨分支共用）', 'Ch.85 Santalune Forest Sun wild (Rare; shared when High-Barrier is On)'],
      656: ['Ch.85 3号道路雨天野生（稀有，开启高门槛池可跨分支共用）', 'Ch.85 Route 3 Rain wild (Rare; shared when High-Barrier is On)'],
    };
    const h = wildHint[st.id];
    if (h) return `${monName(st.id)} · ${t(h[0], h[1])}`;
  }
  return monName(st.id);
}
const currentFossilItem = computed(() => {
  const f = currentRegionMeta.value?.fossil;
  if (!f) return null;
  return selectedFossils.value[activeRegion.value] ?? f.choices[0]?.item ?? null;
});
const fossilLocationTitle = computed(() => {
  const fossil = currentRegionMeta.value?.fossil;
  if (!fossil) return '';
  const location = `Ch.${fossil.chapterNo} ${trTerm(fossil.locationZh)}`;
  if (!fossil.reviveChapterNo) return location;
  return location + tf(' · Ch.{ch} {loc}复活', ' · Revive Ch.{ch} {loc}', {
    ch: fossil.reviveChapterNo,
    loc: trTerm(fossil.reviveLocationZh || '')
  });
});

function fossilChoiceTitle(choice: FossilChoice) {
  const detail = `${trTerm(choice.itemZh)} → ${monName(choice.finalId)}`;
  const summary = currentRegionMeta.value?.branchSummary?.[makeBranchKey(currentStarterId.value, choice.item)];
  return summary ? `${detail} · ${t('联盟 Lv.100', 'League Lv.100')} ${summary.leagueLv100WinRate}%` : detail;
}

function moveRadio(event: KeyboardEvent) {
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  const step = steps[event.key];
  if (!step) return;
  event.preventDefault();
  const radios = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="radio"]'));
  const index = radios.indexOf(event.target as HTMLButtonElement);
  const next = radios[(index + step + radios.length) % radios.length];
  next.focus();
  next.click();
}

function makeBranchKey(starterId: number, fossilItem: string | null, mode: 'easy' | 'full' = poolMode.value) {
  const key = `${mode}:${starterId}:${fossilItem || 'none'}`;
  return currentRegionMeta.value?.secondStarter ? `${key}:${currentSecondStarterId.value}` : key;
}

const currentBranchKey = computed(() => makeBranchKey(currentStarterId.value, currentFossilItem.value, poolMode.value));

function secondStarterMegaName(choice: SecondStarterChoice) {
  if (choice.megaIds.length === 1) return monName(choice.megaIds[0]);
  const lockedMega = currentRegionMeta.value?.branchSummary[currentBranchKey.value]?.lockedBranchForms?.[choice.id];
  if (currentSecondStarterId.value === choice.id && lockedMega) return monName(lockedMega);
  return t('超级喷火龙 X/Y', 'Mega Charizard X/Y');
}

function getChapterBranch(ch: ChapterEntry, bKey = currentBranchKey.value): BranchData | null {
  const idx = ch.branchRef?.[bKey];
  if (idx != null && ch.branchPool?.[idx]) return ch.branchPool[idx];
  if (regionMeta[ch.region]?.secondStarter) return null;
  return ch.branchPool?.[0] || null;
}

const regionChapters = computed(() =>
  chapters
    .filter((ch) => ch.region === activeRegion.value)
    .map((ch) => ({ ch, br: getChapterBranch(ch) }))
);

// 左栏章节列表按 道馆 / 联盟 / 终局 分组
const chapterGroups = computed(() => {
  const groups = [
    { key: 'gym', label: t('道馆', 'Gyms'), items: [] as typeof regionChapters.value },
    { key: 'league', label: t('联盟', 'League'), items: [] as typeof regionChapters.value },
    { key: 'post', label: t('终局', 'Post-League'), items: [] as typeof regionChapters.value }
  ];
  for (const item of regionChapters.value) {
    const g = item.ch.isPostLeague ? groups[2] : item.ch.isLeague ? groups[1] : groups[0];
    g.items.push(item);
  }
  return groups.filter((g) => g.items.length);
});

watch(
  regionChapters,
  (list) => {
    if (!list.length) return;
    if (!list.some((x) => x.ch.chapterNo === selectedChapterNo.value)) {
      selectedChapterNo.value = list[0].ch.chapterNo;
    }
  },
  { immediate: true }
);

const currentItem = computed(() => {
  const found = chapters.find((c) => c.chapterNo === selectedChapterNo.value && c.region === activeRegion.value);
  const ch = found || regionChapters.value[0]?.ch || null;
  if (!ch) return null;
  return { ch, br: getChapterBranch(ch) };
});

// 只滚动章节列表容器，让当前章节可见（不滚动页面）
function revealActiveChapter() {
  const list = chapterListEl.value;
  const item = list?.querySelector<HTMLElement>('.pc-ch-row.active');
  if (!list || !item) return;
  const box = list.getBoundingClientRect();
  const rect = item.getBoundingClientRect();
  const stickyHead = item.closest('.pc-ch-group')?.querySelector<HTMLElement>('.pc-ch-group-head');
  const headH = !isNarrow.value && stickyHead ? stickyHead.offsetHeight : 0;
  if (rect.top < box.top + headH) list.scrollTop += rect.top - box.top - headH - 6;
  else if (rect.bottom > box.bottom) list.scrollTop += rect.bottom - box.bottom + 6;
  if (rect.left < box.left) list.scrollLeft += rect.left - box.left - 8;
  else if (rect.right > box.right) list.scrollLeft += rect.right - box.right + 8;
}

watch([selectedChapterNo, activeRegion, isNarrow], () => nextTick(revealActiveChapter));

const showLeaderSuffix = computed(() => {
  const ch = currentItem.value?.ch;
  const br = currentItem.value?.br;
  if (!ch || !br?.leaderZh) return false;
  const name = chName(ch);
  const leader = chLeader(br);
  return !name.includes(leader) && !ch.nameZh.includes(br.leaderZh);
});

const rawTeams = computed<TeamEntry[]>(() => currentItem.value?.br?.teams || []);
const leagueDefaultTeam = computed<TeamEntry | null>(() =>
  currentItem.value?.ch.isLeague ? currentItem.value?.br?.leagueDefaultTeam || null : null
);

const allTeams = computed<TeamEntry[]>(() => {
  const raw = rawTeams.value;
  if (!onlyEasyObtain.value) return raw;
  return raw.filter((t) => !t.hasSeasonOrWeather);
});

watch(
  [selectedChapterNo, currentBranchKey, onlyEasyObtain],
  () => {
    if (leagueDefaultTeam.value) {
      activeTeamRank.value = 0;
    } else {
      activeTeamRank.value = allTeams.value[0]?.rank ?? 1;
    }
  },
  { immediate: true }
);

const activeTeam = computed<TeamEntry | null>(() => {
  if (activeTeamRank.value === 0 && leagueDefaultTeam.value) return leagueDefaultTeam.value;
  if (!allTeams.value.length) return leagueDefaultTeam.value || null;
  return allTeams.value.find((t) => t.rank === activeTeamRank.value) || allTeams.value[0];
});

// 合并后的配队列表：联盟默认（选中键 0）置顶，其余按显示顺序编号 #1 #2 …
const displayTeams = computed(() => {
  const list: { tm: TeamEntry; selKey: number; isDefault: boolean; label: string }[] = [];
  if (leagueDefaultTeam.value) {
    list.push({ tm: leagueDefaultTeam.value, selKey: 0, isDefault: true, label: rankLabel(leagueDefaultTeam.value) });
  }
  allTeams.value.forEach((tm, i) => list.push({ tm, selKey: tm.rank, isDefault: false, label: `#${i + 1}` }));
  return list;
});

function selectTeam(selKey: number) {
  activeTeamRank.value = selKey;
}

function getTypeColor(typeKey: string) {
  return typeColorMap[typeKey] || '#64748b';
}

const typeColorMap: Record<string, string> = {
  normal: '#A8A77A',
  fire: '#EE8130',
  water: '#6390F0',
  grass: '#7AC74C',
  electric: '#F7D02C',
  ice: '#96D9D6',
  fighting: '#C22E28',
  poison: '#A33EA1',
  ground: '#E2BF65',
  flying: '#A98FF3',
  psychic: '#F95587',
  bug: '#A6B91A',
  rock: '#B6A136',
  ghost: '#735797',
  dragon: '#6F35FC',
  dark: '#705746',
  steel: '#B7B7CE',
  fairy: '#D685AD'
};

function getTypeLabel(typeKey: string) {
  return typeName(typeKey);
}

function spriteUrl(dexId: number) {
  return pokemonSpriteUrl(dexId);
}

function memberLevel(t: TeamEntry, idx: number) {
  return t.levels?.[idx] ?? t.level;
}

// 统计当前地区后续章节默认首选队伍中各宝可梦（按图鉴 ID）出现次数，用于辅助伙伴顺位排序
const futureReuseMap = computed(() => {
  const counts = new Map<number, number>();
  const curNo = currentItem.value?.ch.chapterNo ?? 0;
  for (const ch of chapters) {
    if (ch.region !== activeRegion.value || ch.chapterNo <= curNo) continue;
    const br = getChapterBranch(ch);
    const refTeam = (ch.isLeague && br?.leagueDefaultTeam) || br?.teams?.[0];
    if (!refTeam) continue;
    const uniq = new Set(refTeam.ids);
    for (const id of uniq) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
});

function buddyPlanForTeam(tm: TeamEntry) {
  // 优先使用原版战斗引擎多核实测的「推得更远」伙伴效率顺位
  const pool = (chaptersData as unknown as { buddyPool?: { r: (number | null)[]; t: string[] }[] }).buddyPool;
  const entry = tm.bIdx != null ? pool?.[tm.bIdx] : null;
  if (entry?.r?.length === tm.ids.length) {
    if (!isEn.value) return { ranks: entry.r, tips: entry.t || tm.ids.map(() => '') };
    const tipsEn = entry.r.map((rk, i) =>
      rk
        ? tf('Buddy #{rank} (Lv.{lv}, +30% Exp & candy drops)', 'Buddy #{rank} (Lv.{lv}, +30% Exp & candy drops)', {
            rank: rk,
            lv: memberLevel(tm, i)
          })
        : t('Lv.5 挂件位，无需设为伙伴', 'Lv.5 filler slot — no Buddy needed')
    );
    return { ranks: entry.r, tips: tipsEn };
  }

  const chNo = currentItem.value?.ch.chapterNo ?? 1;
  const reuse = futureReuseMap.value;
  const ranks: (number | null)[] = tm.ids.map(() => null);
  const tips: string[] = tm.ids.map(() => '');

  const scored: { idx: number; score: number; reasonParts: string[] }[] = [];
  tm.ids.forEach((pid, idx) => {
    const lv = memberLevel(tm, idx);
    if (lv <= 5) {
      tips[idx] = t('Lv.5 挂件位，无需设为伙伴', 'Lv.5 filler slot — no Buddy needed');
      return;
    }
    const status = tm.diff?.s?.[idx];
    const future = reuse.get(pid) || 0;
    let score = lv * 2 + future * 14 + (6 - idx) * 0.5;
    const reasonParts: string[] = [];

    if (status === 'new' && chNo > 1) {
      score += 35;
      reasonParts.push(tf('新入队急需补级至 Lv.{lv}', 'New slot needs Lv.{lv}', { lv }));
    } else if (status === 'evolved' || status === 'starter-evolved') {
      score += 20;
      reasonParts.push(tf('需升至 Lv.{lv} 完成进化', 'Evolves by Lv.{lv}', { lv }));
    } else if (status === 'starter') {
      score += 15;
      reasonParts.push(tf('御三家核心需升至 Lv.{lv}', 'Starter core Lv.{lv}', { lv }));
    } else {
      reasonParts.push(tf('目标 Lv.{lv}', 'Target Lv.{lv}', { lv }));
    }
    if (future > 0) reasonParts.push(tf('后续同区沿用 {n} 章', 'Reused {n} more ch.', { n: future }));

    scored.push({ idx, score, reasonParts });
  });

  scored.sort((a, b) => b.score - a.score);
  scored.forEach((item, orderIdx) => {
    const rank = orderIdx + 1;
    ranks[item.idx] = rank;
    tips[item.idx] = tf(
      '第 {rank} 顺位设伙伴（{reasons}；伙伴享 +30% 经验与定期送糖）',
      'Buddy #{rank} ({reasons}; +30% Exp & candy drops)',
      { rank, reasons: item.reasonParts.join(' · ') }
    );
  });

  return { ranks, tips };
}

const activeBuddyPlan = computed(() => (activeTeam.value ? buddyPlanForTeam(activeTeam.value) : { ranks: [], tips: [] }));

function rankLabel(tm: TeamEntry) {
  return tf('联盟连打默认（全 {n} 章同队）', 'League Default ({n}-ch. no-swap)', {
    n: tm.leagueChapterCount || 5
  });
}

// 队伍头部的短标签：随时可抓 / 限时 N 只 / 限制 N 只，完整清单放 title
function restrictShortText(tm: TeamEntry) {
  if (tm.isEasyObtain) return t('随时可抓', 'Anytime');
  const n = teamRestrictedTags(tm).length;
  if (!n) return '';
  return tm.hasSeasonOrWeather ? tf('限时 {n} 只', '{n} timed', { n }) : tf('限制 {n} 只', '{n} restricted', { n });
}

function restrictFullText(tm: TeamEntry) {
  return teamRestrictedTags(tm).join(isEn.value ? ', ' : '、');
}

function selectChapter(chapterNo: number) {
  selectedChapterNo.value = chapterNo;
}

function selectStarter(starterId: number) {
  selectedStarters.value = { ...selectedStarters.value, [activeRegion.value]: starterId };
}

function selectFossil(item: string) {
  selectedFossils.value = { ...selectedFossils.value, [activeRegion.value]: item };
}

function selectSecondStarter(id: number) {
  selectedSecondStarters.value = { ...selectedSecondStarters.value, [activeRegion.value]: id };
}

function slotBadgeText(tm: TeamEntry, idx: number, isPostLeague: boolean) {
  const lvTag = `Lv.${memberLevel(tm, idx)}${isMegaPokemon(tm.ids[idx]) ? t(' 超级进化', ' Mega') : ''}`;
  if (isPostLeague) return lvTag;
  const status = tm.diff?.s?.[idx];
  switch (status) {
    case 'starter':
    case 'starter-evolved':
      return `${lvTag} ${t('御三家', 'Starter')}`;
    case 'evolved':
      return `${lvTag} ${t('进化', 'Evo')}`;
    case 'kept':
      return `${lvTag} ${t('沿用', 'Kept')}`;
    case 'new':
      return `${lvTag} ${t('新入队', 'New')}`;
    default:
      return lvTag;
  }
}

function slotBadgeTone(status?: string): 'ok' | 'warn' | 'neutral' | 'brand' {
  switch (status) {
    case 'starter':
    case 'starter-evolved':
      return 'brand';
    case 'evolved':
    case 'kept':
      return 'ok';
    case 'new':
      return 'warn';
    default:
      return 'neutral';
  }
}

async function copyTeam(label: string, t: TeamEntry) {
  const text = t.ids.map((id, i) => `${monName(id)} Lv.${memberLevel(t, i)}`).join(' → ');
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = label;
    setTimeout(() => {
      if (copiedKey.value === label) copiedKey.value = '';
    }, 1800);
  } catch {
    // 忽略无剪贴板权限环境
  }
}
</script>

<template>
  <div class="chap-wrap">
    <section
      v-if="currentRegionMeta"
      class="pc-setup-bar"
      :aria-label="tf('{reg}开荒配置', '{reg} Progression Setup', { reg: regionName(activeRegion) })"
    >
      <div class="setup-group">
        <span id="pc-starter-label" class="setup-label" :title="starterGroupTitle">{{ t('选择御三家', 'Starter') }}</span>
        <div class="setup-options" role="radiogroup" aria-labelledby="pc-starter-label" @keydown="moveRadio">
          <button
            v-for="st in currentRegionMeta.starters"
            :key="st.id"
            type="button"
            class="setup-option"
            role="radio"
            :aria-checked="currentStarterId === st.id"
            :tabindex="currentStarterId === st.id ? 0 : -1"
            :title="starterOptionTitle(st)"
            @click="selectStarter(st.id)"
          >
            <img class="setup-sprite" :src="spriteUrl(st.id)" alt="" width="42" height="42" />
            <span class="setup-starter-name">
              {{ monName(st.id) }}<span v-if="st.noteZh" class="setup-esc">Esc</span>
            </span>
            <span v-if="currentStarterId === st.id" class="setup-check" aria-hidden="true">✓</span>
          </button>
        </div>
      </div>

      <div v-if="currentRegionMeta.fossil" class="setup-group">
        <span id="pc-fossil-label" class="setup-label" :title="fossilLocationTitle">{{ t('选择化石', 'Fossil') }}</span>
        <div class="setup-options" role="radiogroup" aria-labelledby="pc-fossil-label" @keydown="moveRadio">
          <button
            v-for="fc in currentRegionMeta.fossil.choices"
            :key="fc.item"
            type="button"
            class="setup-option"
            role="radio"
            :aria-checked="currentFossilItem === fc.item"
            :tabindex="currentFossilItem === fc.item ? 0 : -1"
            :title="fossilChoiceTitle(fc)"
            @click="selectFossil(fc.item)"
          >
            <img class="setup-sprite" :src="spriteUrl(fc.finalId)" alt="" width="42" height="42" />
            <span class="setup-copy">
              <strong>{{ trTerm(fc.itemZh) }}</strong>
              <small>{{ monName(fc.finalId) }}</small>
            </span>
            <span v-if="currentFossilItem === fc.item" class="setup-check" aria-hidden="true">✓</span>
          </button>
        </div>
      </div>

      <div v-if="currentRegionMeta.secondStarter" class="setup-group">
        <span id="pc-second-starter-label" class="setup-label" :title="secondStarterLocationTitle">
          {{ t('Ch.86 关都御三家', 'Ch.86 Kanto Starter') }}
        </span>
        <div class="setup-options" role="radiogroup" aria-labelledby="pc-second-starter-label" @keydown="moveRadio">
          <button
            v-for="sc in currentRegionMeta.secondStarter.choices"
            :key="sc.id"
            type="button"
            class="setup-option"
            role="radio"
            :aria-checked="currentSecondStarterId === sc.id"
            :tabindex="currentSecondStarterId === sc.id ? 0 : -1"
            @click="selectSecondStarter(sc.id)"
          >
            <img class="setup-sprite" :src="spriteUrl(sc.id)" alt="" width="42" height="42" />
            <span class="setup-copy">
              <strong>{{ monName(sc.id) }} #{{ sc.id }}</strong>
              <small>{{ secondStarterMegaName(sc) }}</small>
            </span>
            <span v-if="currentSecondStarterId === sc.id" class="setup-check" aria-hidden="true">✓</span>
          </button>
        </div>
      </div>

      <div class="setup-group">
        <span class="setup-label">{{ t('高门槛池', 'High-Barrier') }}</span>
        <label class="hard-toggle">
          <input v-model="allowHardMons" type="checkbox" role="switch" class="hard-checkbox" :aria-label="t('高门槛池', 'High-Barrier')" />
          <span class="toggle-track" aria-hidden="true"><span class="toggle-thumb" /></span>
          <span class="setup-copy">
            <strong>{{ t('高门槛', 'High-Barrier') }} · {{ allowHardMons ? t('已开启', 'On') : t('已关闭', 'Off') }}</strong>
            <small>{{ allowHardMons ? t('含稀有捕捉·联系绳·游戏城·交换', 'Rare Catch · Link Cord · Casino · Trade') : t('不含稀有捕捉·仅常规野生/赠送/商店', 'No Rare Catch · Regular Wild / Gift / Shop') }}</small>
          </span>
        </label>
      </div>
    </section>
    <div class="pc-layout">
      <aside class="pc-panel pc-side" :aria-label="tf('{reg}章节', '{reg} Chapters', { reg: regionName(activeRegion) })">
        <div ref="chapterListEl" class="pc-ch-list">
          <div
            v-for="g in chapterGroups"
            :key="g.key"
            class="pc-ch-group"
            role="group"
            :aria-label="g.label"
          >
            <div class="pc-ch-group-head" aria-hidden="true">{{ g.label }}</div>
            <button
              v-for="{ ch, br } in g.items"
              :key="ch.chapterNo"
              type="button"
              class="pc-ch-row"
              :class="{ active: currentItem?.ch.chapterNo === ch.chapterNo }"
              :aria-current="currentItem?.ch.chapterNo === ch.chapterNo ? 'true' : undefined"
              :title="chRoute(ch) || chName(ch)"
              @click="selectChapter(ch.chapterNo)"
            >
              <span class="cp-dot" :style="{ backgroundColor: getTypeColor(br?.leaderType || '') }" />
              <span class="pc-ch-no">Ch.{{ ch.chapterNo }}</span>
              <span class="pc-ch-name">{{ chName(ch) }}</span>
              <span class="pc-ch-cap">Lv.{{ br?.chapterCap ?? ch.chapterCap ?? 100 }}</span>
            </button>
          </div>
        </div>
      </aside>

      <section class="pc-main">
        <template v-if="currentItem && currentItem.br">
          <!-- 章节头：标题、上限、弱点、对手 -->
          <div class="pc-panel pc-chapter-head">
            <div class="hero-top">
              <div class="hero-title-group">
                <h2 class="hero-title">
                  {{ chName(currentItem.ch) }}
                  <span v-if="showLeaderSuffix" class="hero-leader">· {{ chLeader(currentItem.br) }}</span>
                </h2>
                <span class="level-cap-chip">
                  {{ t('上限', 'Cap') }} Lv.{{ currentItem.br.chapterCap ?? currentItem.ch.chapterCap ?? 100 }}
                </span>
                <span v-if="currentItem.ch.isLeague" class="pc-tag">{{ t('联盟不切队', 'No-Swap League') }}</span>
                <span
                  v-if="activeRegion === 'kalos' && currentItem.ch.isLeague"
                  class="pc-tag"
                  :title="t('v0.6.2 起，卡洛斯联盟训练家经验倍率由 1.5× 上调至 2.0×（与合众持平）', 'Since v0.6.2, Kalos League trainer XP multiplier increased from 1.5× to 2.0× (matching Unova).')"
                >
                  {{ t('联盟经验 2.0×', 'League XP 2.0×') }}
                </span>
                <span
                  v-if="activeRegion !== 'kanto' && !currentItem.ch.isPostLeague"
                  class="pc-tag"
                  :title="t('v0.6.2 起，未通关本地区联盟前，本区背包（糖果/进化道具）与相连地区互不通用，无法跨区使用', 'Since v0.6.2, until this region\'s League is cleared, its Bag (candies & evo items) cannot be used on linked-region Pokémon, and vice versa.')"
                >
                  {{ t('背包仅限本区', 'Region-Locked Bag') }}
                </span>
                <span v-else-if="currentItem.ch.isPostLeague" class="pc-tag">
                  {{ t('联盟后终局章（跨区合池·背包互通）', 'Post-League (Cross-Region Pool & Bag)') }}
                </span>
              </div>
              <div v-if="currentItem.br.weaknesses?.length" class="hero-weak">
                <span class="pc-meta">{{ t('弱点', 'Weak') }}</span>
                <span
                  v-for="w in currentItem.br.weaknesses"
                  :key="w.type"
                  class="pc-type-pill"
                  :data-type="w.type"
                  :style="{ backgroundColor: getTypeColor(w.type), color: getTypeTextColor(w.type) }"
                >
                  {{ getTypeLabel(w.type) }} {{ w.weakCount }}/{{ currentItem.br.enemyTeam.length }}
                </span>
              </div>
            </div>

            <div v-if="currentItem.br.enemyTeam?.length" class="hero-foes-band">
              <span class="pc-meta">{{ t('关底首领', 'Boss Lineup') }}</span>
              <div class="foe-list">
                <button
                  v-for="(foe, index) in currentItem.br.enemyTeam"
                  :key="`${index}-${foe.id}`"
                  type="button"
                  class="foe-card"
                  :title="tf('点击查看 {name} 临时图鉴', 'Inspect {name} in Quick Pokédex', { name: monName(foe.id) })"
                  @click="openQuickDex(foe.id)"
                >
                  <img :src="spriteUrl(foe.id)" alt="" width="42" height="42" />
                  <span class="foe-info">
                    <strong>{{ monName(foe.id) }}</strong>
                    <small>Lv.{{ foe.level }}</small>
                  </span>
                </button>
              </div>
            </div>
          </div>

          <!-- 配队列表：选中队伍展开 6 槽，其余折叠为一行头像 -->
          <div v-if="rawTeams.length || leagueDefaultTeam" class="pc-panel">
            <div class="schemes-toolbar">
              <div class="schemes-toolbar-left">
                <span class="schemes-title">{{ tf('本阶段配队 Top {n}', 'Top {n} Teams', { n: rawTeams.length }) }}</span>
                <span v-if="leagueDefaultTeam" class="pc-meta">
                  {{
                    tf('默认全 {n} 章同队，单章可任选', 'Default {n}-ch. no-swap team; single-chapter options below', {
                      n: leagueDefaultTeam.leagueChapterCount || 5
                    })
                  }}
                </span>
                <span v-if="onlyEasyObtain" class="pc-meta">{{ tf('已筛出 {n} 套', '{n} shown', { n: allTeams.length }) }}</span>
              </div>
              <label class="ease-filter">
                <input v-model="onlyEasyObtain" type="checkbox" />
                <span>{{ t('仅无季节/天气限制', 'No season/weather lock') }}</span>
              </label>
            </div>

            <div class="schemes-list">
              <template v-for="row in displayTeams" :key="row.isDefault ? 'league-default' : `team-${row.tm.rank}`">
                <!-- 展开：当前选中队伍 -->
                <div
                  v-if="activeTeam === row.tm"
                  class="scheme-row is-expanded active"
                  :class="{ 'league-default-row': row.isDefault }"
                >
                  <div class="scheme-head">
                    <div class="scheme-meta">
                      <span v-if="row.isDefault" class="pc-badge pc-badge-purple">{{ row.label }}</span>
                      <span v-else class="scheme-rank">{{ row.label }}</span>
                      <span class="pc-badge" :class="row.tm.winRate >= 80 ? 'pc-badge-ok' : 'pc-badge-warn'">
                        {{ tf('通关率 {r}%', 'Win {r}%', { r: row.tm.winRate }) }}
                      </span>
                      <span v-if="restrictShortText(row.tm)" class="pc-tag" :title="restrictFullText(row.tm) || undefined">
                        {{ restrictShortText(row.tm) }}
                      </span>
                      <span class="buddy-legend-chip" :title="t('优先把 ♥伙伴① 设为伙伴', 'Set ♥ Buddy ① first')">
                        {{ t('♥ 伙伴顺位 ①→⑥', '♥ Buddy Priority ①→⑥') }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="pc-btn pc-btn-sm"
                      @click="copyTeam(`team-${currentItem.ch.chapterNo}-${row.selKey}`, row.tm)"
                    >
                      {{ copiedKey === `team-${currentItem.ch.chapterNo}-${row.selKey}` ? t('已复制', 'Copied') : t('复制阵容', 'Copy Team') }}
                    </button>
                  </div>

                  <div class="pc-team-grid-6">
                    <PokemonSlot
                      v-for="(pid, idx) in row.tm.ids"
                      :key="`${currentItem.ch.chapterNo}-${currentBranchKey}-${row.selKey}-${pid}-${idx}`"
                      :id="pid"
                      :name="monName(pid)"
                      :slot-no="idx + 1"
                      :badge-text="slotBadgeText(row.tm, idx, currentItem.ch.isPostLeague)"
                      :badge-tone="slotBadgeTone(row.tm.diff?.s?.[idx])"
                      :highlight="row.tm.diff?.s?.[idx] === 'starter' || row.tm.diff?.s?.[idx] === 'starter-evolved'"
                      :buddy-rank="activeBuddyPlan.ranks[idx]"
                      :buddy-tip="activeBuddyPlan.tips[idx]"
                      :show-buddy-skip="true"
                      variant="card"
                    />
                  </div>
                </div>

                <!-- 折叠：点击或 Enter/Space 选中并展开 -->
                <div
                  v-else
                  class="scheme-row"
                  :class="{ 'league-default-row': row.isDefault }"
                  role="button"
                  tabindex="0"
                  aria-expanded="false"
                  @click="selectTeam(row.selKey)"
                  @keydown.enter.self="selectTeam(row.selKey)"
                  @keydown.space.self.prevent="selectTeam(row.selKey)"
                >
                  <div class="scheme-head">
                    <div class="scheme-meta">
                      <span v-if="row.isDefault" class="pc-badge pc-badge-purple">{{ row.label }}</span>
                      <span v-else class="scheme-rank">{{ row.label }}</span>
                      <span class="pc-badge" :class="row.tm.winRate >= 80 ? 'pc-badge-ok' : 'pc-badge-warn'">
                        {{ tf('通关率 {r}%', 'Win {r}%', { r: row.tm.winRate }) }}
                      </span>
                      <span v-if="restrictShortText(row.tm)" class="pc-tag" :title="restrictFullText(row.tm) || undefined">
                        {{ restrictShortText(row.tm) }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="pc-btn pc-btn-sm"
                      @click.stop="copyTeam(`team-${currentItem.ch.chapterNo}-${row.selKey}`, row.tm)"
                    >
                      {{ copiedKey === `team-${currentItem.ch.chapterNo}-${row.selKey}` ? t('已复制', 'Copied') : t('复制', 'Copy') }}
                    </button>
                  </div>

                  <TeamAvatarStrip
                    :ids="row.tm.ids"
                    :names="row.tm.ids.map((id) => monName(id))"
                    :captions="row.tm.ids.map((_, i) => `Lv.${memberLevel(row.tm, i)}`)"
                    :highlights="row.tm.ids.map((_, i) => row.tm.diff?.s?.[i] === 'new')"
                    :buddy-ranks="buddyPlanForTeam(row.tm).ranks"
                    :buddy-tips="buddyPlanForTeam(row.tm).tips"
                    show-order
                    size="md"
                  />
                </div>
              </template>

              <div v-if="!allTeams.length" class="empty-schemes">
                <span>{{ tf('当前 {n} 套单章方案均含季节或天气限定宝可梦。', 'All {n} chapter teams use seasonal or weather-locked Pokémon.', { n: rawTeams.length }) }}</span>
                <button type="button" class="pc-btn pc-btn-sm" @click="onlyEasyObtain = false">
                  {{ t('显示全部方案', 'Show All Teams') }}
                </button>
              </div>
            </div>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* 布局：移动端上下堆叠，桌面端左右分栏（参照 LegendaryChallengesView） */
.pc-layout {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.pc-main {
  min-width: 0;
  /* 切换章节时右栏高度变化，不让浏览器滚动锚定带动页面 */
  overflow-anchor: none;
}

.pc-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  margin-bottom: 0;
  min-width: 0;
}

/* 章节列表：桌面端吸顶侧栏内独立滚动，移动端为横向滑动条 */
.pc-ch-list {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  padding-bottom: 4px;
  overflow-x: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.pc-ch-group {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.pc-ch-group-head {
  padding: 0 2px;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
  white-space: nowrap;
}

.pc-ch-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: var(--pc-r-pill);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  text-align: left;
  white-space: nowrap;
  flex-shrink: 0;
  min-width: 0;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease, color 0.16s ease;
}

.pc-ch-row:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.pc-ch-row.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.pc-ch-no {
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.pc-ch-row.active .pc-ch-no {
  color: var(--vp-c-brand-1);
}

.pc-ch-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pc-ch-cap {
  margin-left: auto;
  padding-left: 4px;
  color: var(--pc-muted);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.cp-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
}

@media (min-width: 960px) {
  .pc-layout {
    display: grid;
    grid-template-columns: 232px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  /* 组件上方有约 54px 高的吸顶地区切换条 */
  .pc-side {
    position: sticky;
    top: calc(var(--vp-nav-height, 64px) + 64px);
    max-height: calc(100vh - var(--vp-nav-height, 64px) - 80px);
    margin-bottom: 12px;
  }

  .pc-ch-list {
    flex: 1 1 auto;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
    min-height: 0;
    padding-bottom: 0;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .pc-ch-group {
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
  }

  .pc-ch-group-head {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 6px 4px 4px;
    background: var(--pc-card-bg);
  }

  .pc-ch-row {
    display: flex;
    width: 100%;
    height: auto;
    padding: 6px 8px;
    border-radius: var(--pc-r-sm);
    border-color: transparent;
    background: transparent;
  }

  .pc-ch-row:hover {
    border-color: transparent;
    background: var(--vp-c-bg);
  }

  .pc-ch-row.active {
    border-color: transparent;
    background: var(--vp-c-brand-soft);
    font-weight: 700;
  }

  .pc-ch-name {
    flex: 1 1 auto;
  }
}

.pc-setup-bar {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-wrap: wrap;
  gap: 10px 6px;
  background: linear-gradient(90deg, color-mix(in srgb, var(--vp-c-brand-1) 5%, var(--pc-surface)) 0%, var(--pc-surface) 40%);
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 28%, var(--pc-border));
  border-radius: var(--pc-r-lg);
  box-shadow: var(--pc-shadow-xs);
  padding: 10px 14px;
  margin-bottom: 12px;
}

.pc-setup-bar::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: var(--vp-c-brand-1);
  pointer-events: none;
}

.setup-group {
  display: grid;
  flex: 1 0 auto;
  gap: 4px;
}

.setup-label {
  font-size: var(--pc-fs-xs);
  line-height: 16px;
  font-weight: 700;
  color: var(--pc-muted);
}

.setup-options {
  display: flex;
  gap: 4px;
}

.setup-esc {
  padding: 1px 4px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-warn-bg);
  color: var(--pc-warn);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
}

.setup-starter-name {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.setup-option,
.hard-toggle {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 0 auto;
  min-height: 44px;
  border-radius: var(--pc-r-sm);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  font-weight: 600;
  line-height: 1.25;
  cursor: pointer;
  text-align: left;
  transition: border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease;
}

.setup-option {
  gap: 5px;
  padding: 4px 20px 4px 6px;
  font-weight: 700;
}

.hard-toggle {
  padding: 4px 10px;
  gap: 8px;
}

.setup-option:hover,
.hard-toggle:hover {
  border-color: var(--vp-c-brand-1);
}

.setup-option[aria-checked="true"],
.hard-toggle:has(:checked) {
  border-color: var(--vp-c-brand-1);
  box-shadow: inset 0 0 0 1px var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-weight: 700;
}

.setup-option:focus-visible,
.hard-toggle:has(.hard-checkbox:focus-visible) {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.setup-check {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 15px;
  height: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
  color: #ffffff;
  font-size: 10px;
  line-height: 1;
}

.setup-sprite {
  width: 42px;
  height: 42px;
  margin: -2px -3px -2px -2px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.setup-copy {
  display: grid;
  gap: 1px;
}

.setup-copy small {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--pc-muted);
}

.hard-checkbox {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}

.toggle-track {
  width: 32px;
  height: 18px;
  border-radius: var(--pc-r-pill);
  background: var(--pc-border-strong);
  position: relative;
  flex-shrink: 0;
  transition: background-color 0.16s ease;
}

.hard-checkbox:checked + .toggle-track {
  background: var(--vp-c-brand-1);
}

.toggle-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
  transition: transform 0.16s ease;
}

.hard-checkbox:checked + .toggle-track .toggle-thumb {
  transform: translateX(14px);
}

@media (min-width: 1181px) {
  .setup-group + .setup-group {
    padding-left: 10px;
    border-left: 1px solid var(--pc-border);
  }
}

@media (min-width: 1181px) and (max-width: 1439px), (max-width: 640px) {
  .setup-option:lang(en) {
    font-size: var(--pc-fs-xs);
  }

  .setup-starter-name:lang(en) {
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
  }
}

@media (min-width: 1181px) and (max-width: 1439px) {
  .pc-setup-bar:lang(en) {
    column-gap: 4px;
  }

  .setup-group:lang(en) + .setup-group {
    padding-left: 4px;
  }

  .setup-option:lang(en) .setup-copy {
    width: min-content;
    line-height: 1.12;
  }

  .hard-toggle:lang(en) .setup-copy {
    font-size: var(--pc-fs-xs);
    line-height: 1.16;
  }

  .hard-toggle:lang(en) strong {
    white-space: nowrap;
  }
}

@media (min-width: 641px) and (max-width: 1180px) {
  .setup-group:first-child:nth-last-child(3) {
    flex-basis: 100%;
  }
}

@media (max-width: 640px) {
  .setup-group {
    flex: 1 1 100%;
    min-width: 0;
  }

  .setup-options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* 章节头 */
.pc-chapter-head {
  display: flex;
  flex-direction: column;
  padding: 14px 18px;
  gap: 12px;
}

.hero-top,
.hero-title-group,
.hero-weak {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}

.hero-top {
  justify-content: space-between;
  gap: 8px 16px;
}

.hero-title-group {
  gap: 6px 10px;
}

.hero-weak {
  gap: 6px;
}

.hero-title {
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  font-size: var(--pc-fs-xl) !important;
  font-weight: 700 !important;
  line-height: 1.35 !important;
}

.hero-leader {
  font-size: var(--pc-fs-lg);
  font-weight: 600;
  color: var(--pc-muted);
}

.level-cap-chip {
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-sm);
  padding: 2px 8px;
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.hero-foes-band {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--pc-border);
}

.foe-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.foe-card {
  display: inline-flex;
  align-items: center;
  height: 46px;
  padding: 0 12px 0 6px;
  gap: 6px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg);
  cursor: pointer;
  text-align: left;
  transition: border-color 160ms ease, background-color 160ms ease;
}

.foe-card:hover {
  border-color: var(--vp-c-brand-1);
  background: var(--pc-surface);
}

.foe-card:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.foe-card img {
  width: 42px;
  height: 42px;
  margin: -2px -2px -2px 0;
  image-rendering: pixelated;
}

.foe-info {
  display: grid;
  gap: 2px;
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  line-height: 1.25;
}

.foe-info small {
  color: var(--pc-muted);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.buddy-legend-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: var(--pc-r-pill);
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  color: #be185d;
  background: rgba(219, 39, 119, 0.1);
  cursor: help;
}

:global(.dark) .buddy-legend-chip {
  color: #f9a8d4;
  background: rgba(244, 114, 182, 0.16);
}

/* 配队列表 */
.schemes-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 14px;
  margin-bottom: 10px;
}

.schemes-toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 10px;
  min-width: 0;
}

.schemes-title {
  font-size: var(--pc-fs-md);
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.ease-filter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--pc-fs-sm);
  font-weight: 600;
  color: var(--pc-muted);
  cursor: pointer;
  user-select: none;
}

.ease-filter input {
  accent-color: var(--vp-c-brand-1);
  width: 15px;
  height: 15px;
  cursor: pointer;
}

.schemes-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.league-default-row {
  border-style: dashed;
  border-color: var(--pc-purple);
}

.empty-schemes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 16px;
  border-radius: var(--pc-r-md);
  border: 1px dashed var(--pc-border);
  background: var(--vp-c-bg-soft);
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
}

.scheme-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  cursor: pointer;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.scheme-row:hover {
  border-color: var(--vp-c-brand-1);
}

.scheme-row.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.scheme-row.is-expanded {
  cursor: default;
  gap: 10px;
}

.scheme-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.scheme-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  min-width: 0;
}

.scheme-rank {
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  color: var(--vp-c-text-1);
  font-variant-numeric: tabular-nums;
}

</style>
