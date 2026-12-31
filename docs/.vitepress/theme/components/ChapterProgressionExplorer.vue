<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import chaptersData from '../../data/chapters.json';
import { getTypeTextColor } from '../utils/typeColor';
import { openQuickDex } from '../utils/quickDex';
import { useLocale, isMegaPokemon } from '../utils/i18n';
import { routeJapanese } from '../utils/ja-route.mjs';
import { useDomainI18n } from '../utils/domainI18n';
import { pokemonSpriteUrl } from '../utils/sprite';
import {
  progressionRegion,
  REGIONS
} from '../utils/pageContext';
import PokemonSlot from './PokemonSlot.vue';
import TrainingLevel from './TrainingLevel.vue';
import TeamAvatarStrip from './TeamAvatarStrip.vue';

const { isEn, isJa, t, tf, pokeName, typeName, regionName } = useLocale();
const { trTerm, trProgressionRestriction } = useDomainI18n();
const { jaRouteTerm, jaRoutePath } = routeJapanese(trTerm);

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

const chName = (ch: ChapterEntry) => (t(ch.nameZh, ch.nameEn || ch.nameZh, jaRouteTerm(ch.nameZh)));
const chRoute = (ch: ChapterEntry) => (t(ch.routeSummaryZh, ch.routeSummaryEn || ch.routeSummaryZh, jaRoutePath(ch.routeSummaryZh)));
const chLeader = (br?: BranchData | null) =>
  br ? (t(br.leaderZh, br.leaderEn || trTerm(br.leaderZh), jaRouteTerm(br.leaderZh))) : '';
const teamRestrictedTags = (tm: TeamEntry) => {
  const tags = tm.restrictedTags || [];
  if (isJa?.value) return tags.map(tag => trProgressionRestriction(tag));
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
const activeTeamHeading = ref<HTMLElement | null>(null);
const teamPicker = ref<HTMLDetailsElement | null>(null);
const copyError = ref('');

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
  return `Ch.${starter.chapterNo} ${trTerm(starter.locationZh)} · ${t('附赠对应超级石', 'Includes the matching Mega Stone', '対応するメガストーン付き')}`;
});
const currentStarterId = computed(
  () => selectedStarters.value[activeRegion.value] ?? currentRegionMeta.value?.starters?.[0]?.id ?? 1
);
const starterGroupTitle = computed(() =>
  activeRegion.value === 'kalos'
    ? t(
        '从 v0.6.21 起，Ch.85 可遇到稀有的野生御三家：哈力栗（2 号道路，白天）、火狐狸（白檀森林，晴天）、呱呱泡蛙（3 号道路，雨天）。高门槛池关闭时只含所选御三家，开启后可跨分支共用。',
        'Since v0.6.21, all Kalos starters are rare wild encounters in Ch.85: Chespin (Route 2, daytime), Fennekin (Santalune Forest, sun) and Froakie (Route 3, rain). With the high-barrier pool off, only your chosen starter is included. With it on, all three are available across branches.',
        'v0.6.21以降、Ch.85では野生のハリマロン（2番道路・昼）、フォッコ（ハクダンの森・晴れ）、ケロマツ（3番道路・雨）がまれに出現します。入手困難なポケモンを除くと、選んだ最初のパートナーだけが候補になります。含めると他の分岐でも使えます。'
      )
    : undefined
);
function starterOptionTitle(st: { id: number; noteZh?: string }) {
  if (st.noteZh) return t('选御三家界面按 Esc 键触发隐藏领取', 'Press Esc on starter selection to unlock', '最初のパートナーを選ぶ画面でEscを押すと受け取れます');
  if (activeRegion.value === 'kalos') {
    const wildHint: Record<number, [string, string, string]> = {
      650: ['Ch.85 2号道路白天野生（稀有，开启高门槛池可跨分支共用）', 'Ch.85 Route 2 Day wild (Rare; shared when High-Barrier is On)', 'Ch.85 2番道路・昼にまれに出現（入手困難なポケモンを含めると他の分岐でも使用可）'],
      653: ['Ch.85 白檀森林晴天野生（稀有，开启高门槛池可跨分支共用）', 'Ch.85 Santalune Forest Sun wild (Rare; shared when High-Barrier is On)', 'Ch.85 ハクダンの森・晴れにまれに出現（入手困難なポケモンを含めると他の分岐でも使用可）'],
      656: ['Ch.85 3号道路雨天野生（稀有，开启高门槛池可跨分支共用）', 'Ch.85 Route 3 Rain wild (Rare; shared when High-Barrier is On)', 'Ch.85 3番道路・雨にまれに出現（入手困難なポケモンを含めると他の分岐でも使用可）'],
    };
    const h = wildHint[st.id];
    if (h) return `${monName(st.id)} · ${t(h[0], h[1], h[2])}`;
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
  }, ' · Ch.{ch} {loc}で復元');
});

const currentFossil = computed(() =>
  currentRegionMeta.value?.fossil?.choices.find(fc => fc.item === currentFossilItem.value)
);

function fossilChoiceTitle(choice: FossilChoice) {
  const detail = `${trTerm(choice.itemZh)} → ${monName(choice.finalId)}`;
  const summary = currentRegionMeta.value?.branchSummary?.[makeBranchKey(currentStarterId.value, choice.item)];
  return summary ? `${detail} · ${t('联盟 Lv.100', 'League Lv.100', 'リーグ Lv.100')} ${summary.leagueLv100WinRate}%` : detail;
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
  return t('超级喷火龙 X/Y', 'Mega Charizard X/Y', 'メガリザードンX・Y');
}

function getChapterBranch(ch: ChapterEntry, bKey = currentBranchKey.value): BranchData | null {
  const idx = ch.branchRef?.[bKey];
  if (idx != null && ch.branchPool?.[idx]) return ch.branchPool[idx];
  if (regionMeta[ch.region]?.secondStarter) return null;
  return ch.branchPool?.[0] || null;
}

// 联盟冠军和部分终局章也有徽章，先判断阶段，再区分道馆和剧情。
function chapterKind(ch: ChapterEntry) {
  if (ch.isPostLeague) return 'post';
  if (ch.isLeague) return ch.badgeZh ? 'champion' : 'league';
  return ch.badgeZh ? 'gym' : 'story';
}

const kindLabel = computed(() => ({
  gym: t('道馆', 'Gym', 'ジム'),
  story: t('剧情', 'Story', 'ストーリー'),
  league: t('联盟', 'League', 'リーグ'),
  champion: t('冠军', 'Champion', 'チャンピオン'),
  post: t('终局', 'Post-League', 'クリア後')
}));

const regionChapters = computed(() =>
  chapters
    .filter((ch) => ch.region === activeRegion.value)
    .map((ch) => ({ ch, br: getChapterBranch(ch), kind: chapterKind(ch) }))
);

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
  if (rect.top < box.top) list.scrollTop += rect.top - box.top - 6;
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
  allTeams.value.forEach((tm, i) => {
    const label = currentItem.value?.ch.isLeague
      ? tf('单章 #{n}', 'Single chapter #{n}', { n: i + 1 }, '単章 #{n}')
      : `#${i + 1}`;
    list.push({ tm, selKey: tm.rank, isDefault: false, label });
  });
  return list;
});

const activeRow = computed(() => displayTeams.value.find(row => row.tm === activeTeam.value));
const alternatives = computed(() => displayTeams.value.filter(row => row.tm !== activeTeam.value));

function selectTeam(selKey: number) {
  activeTeamRank.value = selKey;
  if (teamPicker.value) teamPicker.value.open = false;
  nextTick(() => activeTeamHeading.value?.focus());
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
    if (!isEn.value && !isJa?.value) return { ranks: entry.r, tips: entry.t || tm.ids.map(() => '') };
    const localizedTips = entry.r.map((rk, i) =>
      rk
        ? tf('Buddy #{rank} (Lv.{lv}, +30% Exp & candy drops)', 'Buddy #{rank} (Lv.{lv}, +30% Exp & candy drops)', {
            rank: rk,
            lv: memberLevel(tm, i)
          }, '相棒優先度 {rank}位（Lv.{lv}、経験値+30%・アメを獲得）')
        : t('Lv.5 挂件位，无需设为伙伴', 'Lv.5 filler slot — no Buddy needed', 'Lv.5の補助枠。相棒にする必要はありません')
    );
    return { ranks: entry.r, tips: localizedTips };
  }

  const chNo = currentItem.value?.ch.chapterNo ?? 1;
  const reuse = futureReuseMap.value;
  const ranks: (number | null)[] = tm.ids.map(() => null);
  const tips: string[] = tm.ids.map(() => '');

  const scored: { idx: number; score: number; reasonParts: string[] }[] = [];
  tm.ids.forEach((pid, idx) => {
    const lv = memberLevel(tm, idx);
    if (lv <= 5) {
      tips[idx] = t('Lv.5 挂件位，无需设为伙伴', 'Lv.5 filler slot — no Buddy needed', 'Lv.5の補助枠。相棒にする必要はありません');
      return;
    }
    const status = tm.diff?.s?.[idx];
    const future = reuse.get(pid) || 0;
    let score = lv * 2 + future * 14 + (6 - idx) * 0.5;
    const reasonParts: string[] = [];

    if (status === 'new' && chNo > 1) {
      score += 35;
      reasonParts.push(tf('新入队急需补级至 Lv.{lv}', 'New slot needs Lv.{lv}', { lv }, '新加入のためLv.{lv}まで優先して育成'));
    } else if (status === 'evolved' || status === 'starter-evolved') {
      score += 20;
      reasonParts.push(tf('需升至 Lv.{lv} 完成进化', 'Evolves by Lv.{lv}', { lv }, 'Lv.{lv}まで育てて進化'));
    } else if (status === 'starter') {
      score += 15;
      reasonParts.push(tf('御三家核心需升至 Lv.{lv}', 'Starter core Lv.{lv}', { lv }, '最初のパートナーをLv.{lv}まで育成'));
    } else {
      reasonParts.push(tf('目标 Lv.{lv}', 'Target Lv.{lv}', { lv }, '目標 Lv.{lv}'));
    }
    if (future > 0) reasonParts.push(tf('后续同区沿用 {n} 章', 'Reused {n} more ch.', { n: future }, 'この地方でさらに{n}章使用'));

    scored.push({ idx, score, reasonParts });
  });

  scored.sort((a, b) => b.score - a.score);
  scored.forEach((item, orderIdx) => {
    const rank = orderIdx + 1;
    ranks[item.idx] = rank;
    tips[item.idx] = tf(
      '第 {rank} 顺位设伙伴（{reasons}；伙伴享 +30% 经验与定期送糖）',
      'Buddy #{rank} ({reasons}; +30% Exp & candy drops)',
      { rank, reasons: item.reasonParts.join(' · ') },
      '相棒優先度 {rank}位（{reasons}。相棒は経験値+30%で、定期的にアメももらえます）'
    );
  });

  return { ranks, tips };
}

const activeBuddyPlan = computed(() => (activeTeam.value ? buddyPlanForTeam(activeTeam.value) : { ranks: [], tips: [] }));

const firstBuddy = computed(() => {
  const idx = activeBuddyPlan.value.ranks.findIndex(rank => rank === 1);
  return idx < 0 ? null : activeTeam.value?.ids[idx];
});

function rankLabel(tm: TeamEntry) {
  return tf('联盟全程（{n} 章）', 'Full League ({n} chapters)', {
    n: tm.leagueChapterCount || 5
  }, 'リーグ通し（全{n}章）');
}

// 队伍头部的短标签：随时可抓 / 限时 N 只 / 限制 N 只，完整清单放 title
function restrictShortText(tm: TeamEntry) {
  if (tm.isEasyObtain) return t('随时可抓', 'Anytime', 'いつでも捕獲可');
  const n = teamRestrictedTags(tm).length;
  if (!n) return '';
  return tm.hasSeasonOrWeather ? tf('限时 {n} 只', '{n} timed', { n }, '時間限定 {n}匹') : tf('限制 {n} 只', '{n} restricted', { n }, '条件あり {n}匹');
}

function restrictFullText(tm: TeamEntry) {
  return teamRestrictedTags(tm).join(t('、', ', ', '、'));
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
  const form = isMegaPokemon(tm.ids[idx]) ? t('超级进化', 'Mega', 'メガシンカ') : '';
  if (isPostLeague) return form;
  const status = tm.diff?.s?.[idx];
  switch (status) {
    case 'starter':
    case 'starter-evolved':
      return [form, t('御三家', 'Starter', '最初のパートナー')].filter(Boolean).join(' ');
    case 'evolved':
      return [form, t('进化', 'Evo', '進化')].filter(Boolean).join(' ');
    case 'kept':
      return [form, t('沿用', 'Kept', '続投')].filter(Boolean).join(' ');
    case 'new':
      return [form, t('新入队', 'New', '新加入')].filter(Boolean).join(' ');
    default:
      return form;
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

const copyFailureText = computed(() => t('复制失败，请检查剪贴板权限。', 'Copy failed. Check clipboard permissions.', 'コピーできませんでした。クリップボードの権限を確認してください。'));

function teamKey(selKey: number) {
  return `${selectedChapterNo.value}-${currentBranchKey.value}-${selKey}`;
}

async function copyTeam(selKey: number, tm: TeamEntry) {
  const key = teamKey(selKey);
  const buddy = buddyPlanForTeam(tm).ranks.indexOf(1);
  const text = [
    `Ch.${selectedChapterNo.value} · ${regionName(activeRegion.value)}`,
    currentItem.value?.ch.isLeague && (tm === leagueDefaultTeam.value ? rankLabel(tm) : t('仅本章参考，联盟中途不能换队', 'Single chapter only. No swaps during the League.', 'この章のみの参考例。リーグの途中で交代はできません')),
    tm.ids.map((id, i) => `${monName(id)} Lv.${memberLevel(tm, i)}`).join(' → '),
    buddy >= 0 && tf('首选伙伴 {name}', 'First buddy {name}', { name: monName(tm.ids[buddy]) }, '相棒の第一候補 {name}'),
    restrictFullText(tm)
  ].filter(Boolean).join('\n');
  copiedKey.value = '';
  copyError.value = '';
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
  <div class="chap-wrap">
    <details v-if="currentRegionMeta" class="pc-setup-bar">
      <summary>
        <span class="setup-summary">
          <strong>{{ t('调整开荒配置', 'Edit setup', '攻略条件を変更') }}</strong>
          <span><img :src="spriteUrl(currentStarterId)" width="32" height="32" alt="" />{{ monName(currentStarterId) }}</span>
          <span v-if="currentFossil">
            <img :src="spriteUrl(currentFossil.finalId)" width="32" height="32" alt="" />{{ trTerm(currentFossil.itemZh) }}
          </span>
          <span v-if="currentRegionMeta.secondStarter && currentSecondStarterId">
            <img :src="spriteUrl(currentSecondStarterId)" width="32" height="32" alt="" />{{ monName(currentSecondStarterId) }}
          </span>
          <span>{{ allowHardMons ? t('高门槛池已开启', 'High-barrier pool on', '入手困難なポケモンを含む') : t('高门槛池已关闭', 'High-barrier pool off', '入手困難なポケモンを除く') }}</span>
        </span>
      </summary>
      <div class="setup-group">
        <span id="pc-starter-label" class="setup-label" :title="starterGroupTitle">{{ t('选择御三家', 'Starter', '最初のパートナー') }}</span>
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
        <span v-if="starterGroupTitle" class="setup-hint">{{ starterGroupTitle }}</span>
      </div>

      <div v-if="currentRegionMeta.fossil" class="setup-group">
        <span id="pc-fossil-label" class="setup-label" :title="fossilLocationTitle">{{ t('选择化石', 'Fossil', 'カセキを選択') }}</span>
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
        <span class="setup-hint">{{ fossilLocationTitle }}</span>
      </div>

      <div v-if="currentRegionMeta.secondStarter" class="setup-group">
        <span id="pc-second-starter-label" class="setup-label" :title="secondStarterLocationTitle">
          {{ tf('Ch.{n} 关都御三家', 'Ch.{n} Kanto starter', { n: currentRegionMeta.secondStarter.chapterNo }, 'Ch.{n} カントーのパートナー') }}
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
        <span class="setup-hint">{{ secondStarterLocationTitle }}</span>
      </div>

      <div class="setup-group">
        <span class="setup-label">{{ t('高门槛池', 'High-barrier pool', '入手困難なポケモン') }}</span>
        <label class="hard-toggle">
          <input v-model="allowHardMons" type="checkbox" role="switch" class="hard-checkbox" :aria-label="t('高门槛池', 'High-barrier pool', '入手困難なポケモン')" />
          <span class="setup-copy">
            <strong>{{ allowHardMons ? t('已开启', 'On', '含める') : t('已关闭', 'Off', '除外') }}</strong>
            <small>{{ allowHardMons ? t('含稀有捕捉、联系绳、游戏城和交换', 'Includes rare catches, Link Cord, casino and trades', 'レア出現・つながりのヒモ・ゲームコーナー・交換を含む') : t('不含稀有捕捉，仅含常规野生、赠送和商店', 'Regular wild encounters, gifts and shops only. No rare catches.', '通常の野生・プレゼント・ショップのみ') }}</small>
          </span>
        </label>
      </div>
    </details>

    <div class="pc-layout">
      <aside class="pc-side">
        <h2 class="map-heading">{{ tf('{reg}路线图', '{reg} route map', { reg: regionName(activeRegion) }, '{reg}地方のルート') }}</h2>
        <div
          ref="chapterListEl"
          class="pc-ch-list"
          role="radiogroup"
          :aria-label="t('选择章节', 'Choose a chapter', '章を選択')"
          :aria-orientation="isNarrow ? 'horizontal' : 'vertical'"
          @keydown="moveRadio"
        >
          <button
            v-for="{ ch, br, kind } in regionChapters"
            :key="ch.chapterNo"
            type="button"
            role="radio"
            class="pc-ch-row"
            :class="{ active: selectedChapterNo === ch.chapterNo }"
            :aria-checked="selectedChapterNo === ch.chapterNo"
            :tabindex="selectedChapterNo === ch.chapterNo ? 0 : -1"
            :title="chRoute(ch) || chName(ch)"
            @click="selectChapter(ch.chapterNo)"
          >
            <span class="map-rail" aria-hidden="true">
              <span class="map-stop" :data-kind="kind" :style="{ '--type': getTypeColor(br?.leaderType || '') }">
                <svg viewBox="0 0 16 16" width="32" height="32" shape-rendering="crispEdges" fill="currentColor">
                  <g v-if="kind === 'gym'">
                    <path d="M2 2h12v8h-2v2h-2v2H6v-2H4v-2H2z" />
                    <path fill="var(--type)" d="M3 3h10v6h-2v2H9v2H7v-2H5V9H3z" />
                    <path fill="white" d="M7 4h2v2h2v2H9v2H7V8H5V6h2z" />
                  </g>
                  <g v-else-if="kind === 'champion'">
                    <path d="M1 3h2v2h2v1h1V4h1V2h2v2h1v2h1V5h2V3h2v8h-1v3H2v-3H1z" />
                    <path fill="var(--trim)" d="M2 6h1v1h2v1h2V6h2v2h2V7h2V6h1v4H2zm1 6h10v1H3z" />
                  </g>
                  <g v-else-if="kind === 'league'">
                    <path d="M2 2h3v2h2V2h2v2h2V2h3v12H2z" />
                    <path fill="var(--type)" d="M3 6h10v7h-3V9H6v4H3z" />
                  </g>
                  <g v-else-if="kind === 'post'">
                    <path d="M7 1h7v5H9v2h2v2h2v2h2v2H1v-2h2v-2h2V8h2z" />
                    <path fill="var(--trim)" d="M8 2h5v3H8z" />
                  </g>
                  <g v-else>
                    <path d="M4 4h8v8H4z" />
                    <path fill="var(--type)" d="M5 5h6v6H5z" />
                  </g>
                </svg>
              </span>
            </span>
            <span class="stop-text">
              <strong>{{ chName(ch) }}</strong>
              <span class="stop-meta">
                <span>Ch.{{ ch.chapterNo }}</span>
                <span>{{ kindLabel[kind] }}</span>
                <span>Lv.{{ br?.chapterCap ?? ch.chapterCap ?? 100 }}</span>
              </span>
            </span>
          </button>
        </div>
      </aside>

      <section class="pc-main">
        <template v-if="currentItem && currentItem.br">
          <header class="pc-chapter-head">
            <h2>
              <span>Ch.{{ currentItem.ch.chapterNo }}</span> {{ chName(currentItem.ch) }}
              <span v-if="showLeaderSuffix">· {{ chLeader(currentItem.br) }}</span>
            </h2>
            <span>{{ t('等级上限', 'Level cap', 'レベル上限') }} Lv.{{ currentItem.br.chapterCap ?? currentItem.ch.chapterCap ?? 100 }}</span>
          </header>

          <div v-if="currentItem.ch.isLeague || currentItem.ch.isPostLeague || activeRegion !== 'kanto'" class="pc-meta">
            <strong v-if="currentItem.ch.isLeague">{{ t('联盟连打不能换队，请在首战前配齐全队。', 'Set the full team before the first League battle. No swaps during the run.', 'リーグ連戦中はメンバーを変更できません。初戦前に全員をそろえましょう。') }}</strong>
            <span v-if="currentItem.ch.isPostLeague">{{ t('联盟后可跨区配队和使用背包。', 'Post-League teams and Bag items can come from other regions.', 'リーグ制覇後は地方をまたいで編成でき、バッグも共用できます。') }}</span>
            <span v-else-if="activeRegion !== 'kanto'">{{ t('通关本区联盟前，糖果和进化道具只能用本区库存。', 'Use local candies and evolution items until you clear this League.', 'この地方のリーグを制覇するまでは、アメと進化アイテムは現地の在庫のみ使えます。') }}</span>
          </div>

          <div class="schemes-toolbar">
            <span v-if="rawTeams.length" class="subtle">
              {{ onlyEasyObtain
                ? tf('单章方案 {n}/{total} 套', '{n} of {total} single-chapter teams', { n: allTeams.length, total: rawTeams.length }, '単章編成 {n}/{total}組')
                : tf('单章方案 {n} 套', '{n} single-chapter teams', { n: rawTeams.length }, '単章編成 {n}組') }}
            </span>
            <label v-if="rawTeams.length" class="ease-filter">
              <input v-model="onlyEasyObtain" type="checkbox" />
              {{ t('仅无季节或天气限制', 'No season or weather restrictions', '季節・天候の制限なし') }}
            </label>
          </div>

          <section v-if="activeRow" class="picked-team">
            <div class="scheme-head">
              <h3 ref="activeTeamHeading" tabindex="-1" aria-live="polite">
                {{ activeRow.label }}
                <strong :class="activeRow.tm.winRate >= 80 ? 'rate-ok' : 'rate-warn'">
                  {{ tf('通关率 {r}%', 'Win rate: {r}%', { r: activeRow.tm.winRate }, 'クリア率 {r}%') }}
                </strong>
              </h3>
              <button type="button" class="copy-main" @click="copyTeam(activeRow.selKey, activeRow.tm)">
                {{ copiedKey === teamKey(activeRow.selKey) ? t('已复制', 'Copied', 'コピーしました') : t('复制阵容', 'Copy team', '編成をコピー') }}
              </button>
            </div>
            <span v-if="copyError === teamKey(activeRow.selKey)" role="alert">{{ copyFailureText }}</span>
            <div class="team-notes">
              <span v-if="firstBuddy">
                {{ tf('首选伙伴：{name}', 'First buddy: {name}', { name: monName(firstBuddy) }, '相棒の第一候補は{name}') }}
                <span class="subtle">{{ t('（♥ 表示伙伴顺位）', '(♥ marks buddy priority)', '（♥は相棒の優先順位）') }}</span>
              </span>
              <details v-if="restrictFullText(activeRow.tm)" :key="teamKey(activeRow.selKey)">
                <summary>{{ t('查看获取条件', 'Acquisition details', '入手条件を見る') }} · {{ restrictShortText(activeRow.tm) }}</summary>
                {{ restrictFullText(activeRow.tm) }}
              </details>
              <span v-else-if="restrictShortText(activeRow.tm)">{{ restrictShortText(activeRow.tm) }}</span>
            </div>
            <div class="pc-team-grid-6">
              <PokemonSlot
                v-for="(pid, idx) in activeRow.tm.ids"
                :key="`${teamKey(activeRow.selKey)}-${pid}-${idx}`"
                :id="pid"
                :name="monName(pid)"
                :slot-no="idx + 1"
                :badge-text="slotBadgeText(activeRow.tm, idx, currentItem.ch.isPostLeague)"
                :badge-tone="slotBadgeTone(activeRow.tm.diff?.s?.[idx])"
                :highlight="['starter', 'starter-evolved'].includes(activeRow.tm.diff?.s?.[idx] || '')"
                :buddy-rank="activeBuddyPlan.ranks[idx]"
                :buddy-tip="activeBuddyPlan.tips[idx]"
                :show-buddy-skip="true"
                variant="card"
              >
                <template #card-training><TrainingLevel :level="memberLevel(activeRow.tm, idx)" /></template>
              </PokemonSlot>
            </div>
          </section>

          <div v-if="onlyEasyObtain && rawTeams.length && !allTeams.length" class="empty-schemes">
            <span>{{ tf('这 {n} 套单章方案均含季节或天气限定宝可梦。', 'All {n} single-chapter teams use seasonal or weather-locked Pokémon.', { n: rawTeams.length }, '単章編成{n}組すべてに、季節や天候が限られるポケモンが含まれます。') }}</span>
            <button type="button" class="pc-btn" @click="onlyEasyObtain = false">{{ t('显示全部方案', 'Show all teams', 'すべて表示') }}</button>
          </div>
          <span v-else-if="!activeRow">{{ t('本章没有配队数据，请选择其他章节。', 'No team data for this chapter. Choose another chapter.', 'この章には編成データがありません。別の章を選んでください。') }}</span>

          <details v-if="alternatives.length" ref="teamPicker" class="team-picker">
            <summary>{{ tf('切换配队（另有 {n} 套）', 'Switch teams ({n} more)', { n: alternatives.length }, '編成を変更（ほか{n}組）') }}</summary>
            <div v-for="row in alternatives" :key="teamKey(row.selKey)" class="alternative">
              <div class="scheme-head">
                <button type="button" class="choose-team" @click="selectTeam(row.selKey)">
                  {{ tf('选择 {label}', 'Select {label}', { label: row.label }, '{label}を選択') }}
                  <strong :class="row.tm.winRate >= 80 ? 'rate-ok' : 'rate-warn'">
                    {{ tf('通关率 {r}%', 'Win rate: {r}%', { r: row.tm.winRate }, 'クリア率 {r}%') }}
                  </strong>
                  <span v-if="restrictShortText(row.tm)" class="subtle" :title="restrictFullText(row.tm) || undefined">
                    {{ restrictShortText(row.tm) }}
                  </span>
                </button>
                <button type="button" class="pc-btn" @click="copyTeam(row.selKey, row.tm)">
                  {{ copiedKey === teamKey(row.selKey) ? t('已复制', 'Copied', 'コピーしました') : t('复制', 'Copy', 'コピー') }}
                </button>
              </div>
              <span v-if="copyError === teamKey(row.selKey)" role="alert">{{ copyFailureText }}</span>
              <TeamAvatarStrip
                :ids="row.tm.ids"
                :names="row.tm.ids.map(monName)"
                :captions="row.tm.ids.map((_, i) => `Lv.${memberLevel(row.tm, i)}`)"
                :highlights="row.tm.ids.map((_, i) => row.tm.diff?.s?.[i] === 'new')"
                :buddy-ranks="buddyPlanForTeam(row.tm).ranks"
                :buddy-tips="buddyPlanForTeam(row.tm).tips"
                show-order
                size="md"
              />
            </div>
          </details>

          <details class="encounter">
            <summary>{{ t('查看路线、对手和弱点', 'Route, opponents and weaknesses', 'ルート・対戦相手・弱点を見る') }}</summary>
            <div class="pc-meta">{{ t('配队数据', 'Team data', '編成データ') }} v{{ chaptersData.gameVersion }}</div>
            <div v-if="chRoute(currentItem.ch)">{{ chRoute(currentItem.ch) }}</div>
            <div v-if="currentItem.ch.isLeague">
              {{ t('从 v0.6.29 起，首次击败每名联盟训练家时，立即按基础金币的 1.8 倍结算。即使还没通关联盟，再次击败同一名训练家也只按 0.5 倍结算。', 'As of v0.6.29, your first win against each League trainer immediately pays 1.8× the base trainer gold. Repeat wins pay 0.5×, even before you clear the League.', 'v0.6.29以降、リーグの各トレーナーに初めて勝つと、すぐに基本賞金の1.8倍を獲得します。リーグ制覇前でも、同じ相手への2勝目以降は0.5倍です。') }}
            </div>
            <div v-if="activeRegion === 'kalos' && currentItem.ch.isLeague">
              {{ t('从 v0.6.2 起，卡洛斯联盟训练家经验倍率从 1.5× 提高到 2.0×，与合众相同。', 'Since v0.6.2, the Kalos League trainer XP multiplier has risen from 1.5× to 2.0×, matching Unova.', 'v0.6.2以降、カロスリーグのトレーナー戦の経験値倍率は1.5倍からイッシュと同じ2倍になりました。') }}
            </div>
            <div v-if="currentItem.br.weaknesses?.length" class="hero-weak">
              <span>{{ t('弱点', 'Weaknesses', '弱点') }}</span>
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

            <div v-if="currentItem.br.enemyTeam?.length" class="hero-foes-band">
              <span class="pc-meta">{{ t('关底首领', 'Boss Lineup', 'ボスの手持ち') }}</span>
              <div class="foe-list">
                <button
                  v-for="(foe, index) in currentItem.br.enemyTeam"
                  :key="`${index}-${foe.id}`"
                  type="button"
                  class="foe-card"
                  :title="tf('点击查看 {name} 临时图鉴', 'Inspect {name} in Quick Pokédex', { name: monName(foe.id) }, '{name}の図鑑を開く')"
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
          </details>
        </template>
        <div v-else class="empty-schemes">
          {{ t('当前配置没有本章数据，请调整开荒配置或选择其他章节。', 'No data for this setup. Change the setup or choose another chapter.', 'この条件のデータがありません。攻略条件を変えるか、別の章を選んでください。') }}
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.chap-wrap {
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-md);
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.chap-wrap :is(h2, h3) {
  margin: 0;
  padding: 0;
  border: 0;
  font-size: var(--pc-fs-xl);
  font-weight: 800;
  line-height: 1.4;
  letter-spacing: 0;
}

.chap-wrap summary {
  cursor: pointer;
  color: var(--accent);
  font-weight: 700;
  padding-block: 11px;
}

.chap-wrap summary:hover,
.choose-team:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.subtle, .setup-hint, .setup-copy small, .stop-meta, .foe-info small {
  color: var(--pc-muted);
  font-size: var(--pc-fs-sm);
  font-weight: 500;
}

/* 配置收起时仍显示决定当前分支的选项。 */
.pc-setup-bar {
  margin-bottom: 14px;
  padding-inline: 12px;
  border-block: 1px solid var(--keyline);
}

.pc-setup-bar > summary { padding-block: 6px; }
.setup-summary {
  display: inline-flex;
  width: calc(100% - 24px);
  flex-wrap: wrap;
  align-items: center;
  vertical-align: middle;
  gap: 2px 14px;
  min-height: 34px;
}

.setup-summary > span {
  display: inline-flex;
  gap: 3px;
  align-items: center;
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  font-weight: 600;
}

.setup-group {
  display: grid;
  grid-template-columns: 9rem minmax(0, 1fr);
  align-items: center;
  border-top: 1px solid var(--keyline);
  padding-block: 10px;
  gap: 6px 12px;
}

.setup-label { font-weight: 700; }
.setup-hint { grid-column: 2; }
.setup-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 142px), 1fr));
  gap: 5px;
}

.setup-option, .hard-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  min-height: 46px;
  cursor: pointer;
  text-align: start;
  border-radius: 5px;
  font-size: var(--pc-fs-sm);
}

.setup-option {
  background: var(--pc-surface);
  border: 1px solid var(--pc-border);
  font-weight: 700;
}

.setup-option:hover, .foe-card:hover { background: var(--vp-c-bg-soft); }
.setup-option[aria-checked='true'] {
  border-color: var(--accent);
  box-shadow: inset 0 -3px var(--accent);
  color: var(--accent);
}

.setup-check { margin-left: auto; }
.setup-esc { margin-left: 4px; color: var(--pc-warn); }
.setup-copy, .foe-info { display: grid; min-width: 0; line-height: 1.35; }
.chap-wrap img { flex-shrink: 0; image-rendering: pixelated; }
.hard-checkbox, .ease-filter input {
  width: 18px;
  height: 18px;
  accent-color: var(--ink);
  flex: none;
  cursor: pointer;
}

/* 路线上的折线只表示章节顺序。 */
.pc-layout {
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}

.pc-side {
  position: sticky;
  top: calc(var(--vp-nav-height, 64px) + 64px);
  max-height: max(220px, calc(100dvh - var(--vp-nav-height, 64px) - 82px));
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: var(--pc-surface);
  border-block: 1px solid var(--keyline);
}

.chap-wrap .map-heading {
  padding: 11px 12px;
  font-size: var(--pc-fs-md);
  background: var(--tint);
  color: var(--accent);
  border-bottom: 1px solid var(--keyline);
}

.pc-ch-list {
  display: flex;
  flex-direction: column;
  overflow: hidden auto;
  overscroll-behavior-y: contain;
  min-height: 0;
}

.pc-ch-row {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 8px;
  align-items: stretch;
  flex: none;
  width: 100%;
  text-align: start;
  cursor: pointer;
  line-height: 1.35;
}

.pc-ch-row:hover { background-color: var(--vp-c-bg-soft); color: var(--accent); }
.chap-wrap .pc-ch-list .pc-ch-row:focus-visible { outline-offset: -3px; }
.stop-text { display: grid; align-content: center; gap: 3px; padding: 8px 6px 8px 0; }
.stop-meta { display: flex; flex-wrap: wrap; gap: 2px 9px; }
.stop-meta span { white-space: nowrap; }

.map-rail {
  position: relative;
  display: grid;
  place-items: center;
  background-color: var(--tint);
  background-image: radial-gradient(var(--keyline) 1px, transparent 1px);
  background-size: 8px 8px;
  color: var(--vp-c-text-1);
}

.map-rail::before {
  content: '';
  position: absolute;
  top: -2px;
  bottom: -2px;
  left: calc(50% - 2px);
  width: 12px;
  border: 4px solid var(--keyline);
  border-left: 0;
}

.map-stop { position: relative; left: 8px; }
.map-stop svg { display: block; }
.pc-ch-row:nth-child(even) .map-rail::before { transform: translateX(-8px) scaleX(-1); }
.pc-ch-row:nth-child(even) .map-stop { left: -8px; }
.pc-ch-row:first-child .map-rail::before { top: 50%; border-top: 0; }
.pc-ch-row:last-child .map-rail::before { bottom: 50%; border-bottom: 0; }

.pc-ch-row.active .map-stop { color: var(--accent); }
.pc-ch-row.active .map-rail::after {
  content: '';
  position: absolute;
  right: 1px;
  width: 10px;
  height: 14px;
  background: var(--accent);
  clip-path: polygon(0 0,40% 0,40% 20%,70% 20%,70% 40%,100% 40%,100% 60%,70% 60%,70% 80%,40% 80%,40% 100%,0 100%);
}

/* 配队结论和复制入口始终位于备选方案、对手详情之前。 */
.pc-main { min-width: 0; overflow-anchor: none; container: chapter / inline-size; }
.pc-chapter-head, .schemes-toolbar, .scheme-head, .team-notes,
.empty-schemes, .hero-weak, .foe-list, .choose-team {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
}

.pc-chapter-head {
  justify-content: space-between;
  border-block: 1px solid var(--keyline);
  padding: 10px 14px;
}

.pc-chapter-head h2 span:first-child { color: var(--accent); }
.pc-chapter-head > span { color: var(--pc-muted); font-weight: 600; }
.schemes-toolbar { padding-block: 10px 6px; }
.ease-filter {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  margin-left: auto;
  cursor: pointer;
  font-size: var(--pc-fs-sm);
}

.scheme-head { justify-content: space-between; margin-bottom: 10px; }
.scheme-head h3 { scroll-margin-block-start: calc(var(--vp-nav-height, 64px) + 78px); }
.scheme-head strong { white-space: nowrap; }
.rate-ok { color: var(--pc-ok); }
.rate-warn, [role='alert'] { color: var(--pc-warn); }
[role='alert'] { display: block; margin-bottom: 8px; }
.copy-main {
  padding: 8px 16px;
  min-height: 40px;
  font-weight: 700;
  background: var(--ink);
  color: white;
  border-radius: 5px;
  box-shadow: inset 0 -3px var(--stamp);
  cursor: pointer;
}
.copy-main:hover { background: var(--stamp); }
.pc-team-grid-6 { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
.picked-team { padding-bottom: 14px; }
.picked-team .scheme-head { margin-bottom: 0; }
.team-notes { justify-content: space-between; margin-block: 6px 10px; font-weight: 600; }
.team-notes summary { padding-block: 6px; }
.team-notes details { color: var(--pc-muted); font-weight: 500; }
.team-notes details[open] { flex-basis: 100%; }
.empty-schemes { margin-block: 12px; }
.team-picker, .encounter, .alternative { border-top: 1px solid var(--keyline); }
.alternative { padding-block: 10px 14px; }
.choose-team {
  flex: 1 1 160px;
  color: var(--accent);
  min-height: 40px;
  font-weight: 700;
  text-align: start;
  cursor: pointer;
}
.encounter > div { margin-bottom: 12px; max-width: 65ch; }
.hero-weak { gap: 6px; }
.hero-weak .pc-type-pill { font-size: var(--pc-fs-sm); }
.foe-list { margin-top: 5px; }
.foe-card { display: flex; gap: 4px; text-align: start; align-items: center; padding: 4px; }

@container chapter (max-width: 675px) {
  .pc-team-grid-6 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container chapter (max-width: 460px) {
  .ease-filter { margin: 0; flex-basis: 100%; }
  .scheme-head h3 { font-size: var(--pc-fs-md); }
  .rate-ok, .rate-warn { display: inline-block; }
  .pc-team-grid-6 { gap: 5px; }
}
@container chapter (max-width: 315px) {
  .pc-team-grid-6 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 959px) {
  .pc-layout { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .pc-side { position: static; max-height: none; }
  .chap-wrap .map-heading { padding: 6px 10px; }
  .pc-ch-list {
    flex-direction: row;
    overflow: auto hidden;
    overscroll-behavior: contain auto;
  }
  .pc-ch-row {
    width: 164px;
    grid-template-columns: 1fr;
    grid-template-rows: 42px 1fr;
    gap: 0;
    text-align: center;
  }
  .stop-text { padding: 5px 6px 9px; align-content: start; }
  .stop-meta { justify-content: center; gap: 2px 6px; }
  .pc-ch-row .map-rail::before {
    inset: calc(50% - 2px) 0 auto;
    width: auto;
    border-width: 4px 0 0;
  }
  .pc-ch-row:nth-child(even) .map-rail::before { transform: none; }
  .pc-ch-row:first-child .map-rail::before { left: 50%; top: calc(50% - 2px); border-top: 4px solid var(--keyline); }
  .pc-ch-row:last-child .map-rail::before { right: 50%; bottom: auto; }
  .pc-ch-row:nth-child(n) .map-stop { left: 0; }
  .pc-ch-row.active .map-rail::after { right: calc(50% + 19px); }
}

@media (max-width: 640px) {
  .setup-group { grid-template-columns: minmax(0, 1fr); }
  .setup-hint { grid-column: 1; }
  .setup-summary { gap: 2px 9px; }
  .setup-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .setup-option { flex-direction: column; position: relative; text-align: center; gap: 2px; padding-block: 5px 9px; }
  .setup-check { position: absolute; top: 4px; right: 7px; }
}
</style>
