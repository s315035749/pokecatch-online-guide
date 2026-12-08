import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ELITE_M7_MIN_WINS,
  ELITE_TRIALS,
  TASTE_CONFIG_VERSION,
  TASTE_PCT_LABELS,
  UNLOCK_MIN_WINS,
  candyPerPair,
  gates,
  startingForms,
  tastePair
} from '../../sim/analyzers/growth-rules.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(SITE_DIR, '..');
const V4_DIR = path.join(ROOT_DIR, 'data', 'rankings', 'marginal-v4');
const DATA_DIR = path.join(SITE_DIR, 'docs', '.vitepress', 'data');

const TIMELINE_ARG = process.argv.find((arg) => arg.startsWith('--timeline='))?.slice('--timeline='.length);
const BASELINE_PATH = path.join(V4_DIR, 'baseline-detail.json');
const TIMELINE_PATH = TIMELINE_ARG ? path.resolve(ROOT_DIR, TIMELINE_ARG) : path.join(V4_DIR, 'parallel-timeline.json');
const POKEDEX_PATH = path.join(DATA_DIR, 'pokedex-full.json');
const GATES_PATH = path.join(DATA_DIR, 'growth-gates.json');
const LEAGUE_PATH = path.join(DATA_DIR, 'league-challenges.json');
const SNOWBALL_PATH = path.join(DATA_DIR, 'snowball.json');
const OUT_PATH = path.join(DATA_DIR, 'growth-route.json');

const ugDailyTripCap = (slots) => (slots >= 4 ? 12 : slots === 3 ? 10 : slots === 2 ? 9 : 8);

function computeUgRates(ugList, slots = 4) {
  const rows = (ugList || []).map((u) => ({
    dailyShards: Number(u.dailyShards ?? u.output?.val ?? u.val ?? 0),
    realShardsDaily: Number(u.realShardsDaily ?? u.output?.realShards ?? 0)
  }));
  const sorted = [...rows].sort((a, b) => b.dailyShards - a.dailyShards);
  const dailyTripCap = ugDailyTripCap(slots);
  const active = sorted.slice(0, dailyTripCap);
  const sumActiveShards = active.reduce((s, r) => s + r.dailyShards, 0);
  const sumActiveReal = active.reduce((s, r) => s + r.realShardsDaily, 0);
  const sumFullShards = rows.reduce((s, r) => s + r.dailyShards, 0);
  const sumFullReal = rows.reduce((s, r) => s + r.realShardsDaily, 0);
  return {
    slots,
    dailyTripCap,
    shardEquivalentDaily: Math.round(sumActiveShards),
    shardEquivalentWeekly: Math.round(sumActiveShards * 7),
    realShardsDaily: round1(sumActiveReal),
    fullCapacityDaily: Math.round(sumFullShards),
    fullCapacityWeekly: Math.round(sumFullShards * 7),
    fullRealShardsDaily: round1(sumFullReal)
  };
}

const UG_THEME_META = {
  flooded: { zh: '浸水暗道', en: 'Flooded Cavern' },
  volcanic: { zh: '熔岩洞窟', en: 'Volcanic Cavern' },
  crystal: { zh: '水晶洞窟', en: 'Crystal Cavern' },
  dark: { zh: '幽暗洞穴', en: 'Dark Cavern' },
  ancient: { zh: '太古遗迹', en: 'Ancient Ruins' },
  galleries: { zh: '晶壁回廊', en: 'Gem Galleries' }
};

const round1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function mergeImpactDetails(node, ev) {
  const src = ev?.impactDetails;
  if (!src) return;
  const dst = (node.impactDetails ??= { ug: [], bloc: [], candy: [] });
  for (const u of src.ug || []) {
    const prev = dst.ug.find((x) => x.theme === u.theme);
    if (prev) {
      prev.deltaShardsDaily = round1(prev.deltaShardsDaily + (u.deltaShardsDaily || 0));
      prev.afterFloor = round1(u.afterFloor ?? prev.afterFloor);
    } else {
      dst.ug.push({
        theme: u.theme,
        deltaShardsDaily: round1(u.deltaShardsDaily),
        beforeFloor: round1(u.beforeFloor),
        afterFloor: round1(u.afterFloor)
      });
    }
  }
  for (const b of src.bloc || []) {
    const prev = dst.bloc.find((x) => x.bossId === b.bossId);
    if (prev) {
      prev.afterPct = round1(b.afterPct ?? prev.afterPct);
      prev.reachedR5 = Boolean(prev.reachedR5 || b.reachedR5);
      prev.deltaRbWeekly = round2(prev.deltaRbWeekly + (b.deltaRbWeekly || 0));
      prev.deltaCubesWeekly = round2(prev.deltaCubesWeekly + (b.deltaCubesWeekly || 0));
    } else {
      dst.bloc.push({
        bossId: b.bossId,
        nameZh: b.nameZh,
        beforePct: round1(b.beforePct),
        afterPct: round1(b.afterPct),
        reachedR5: Boolean(b.reachedR5),
        deltaRbWeekly: round2(b.deltaRbWeekly),
        deltaCubesWeekly: round2(b.deltaCubesWeekly)
      });
    }
  }
  for (const c of src.candy || []) {
    const prev = dst.candy.find((x) => x.type === c.type);
    if (prev) {
      prev.deltaXpDaily = Math.round(prev.deltaXpDaily + (c.deltaXpDaily || 0));
    } else {
      dst.candy.push({
        type: c.type,
        deltaXpDaily: Math.round(c.deltaXpDaily || 0)
      });
    }
  }
}

function buildImpactTags(node, byId) {
  if (node.track === 'exp') {
    if (node.expKind === 'rank_relevel') {
      return [{ kind: 'relevel', key: node.rankLabel || `R${node.targetRank || 1}` }];
    }
    if (node.expKind === 'elite_level' && node.forGate) {
      return [{ kind: 'gate', key: node.forGate, nameZh: byId.get(node.forGate)?.nameZh || String(node.forGate) }];
    }
    if (node.expKind === 'bench_level') {
      return [{ kind: 'relevel', key: '替补Lv100' }];
    }
    return [{ kind: 'tower', key: 'tower' }];
  }
  const tags = [];
  const seen = new Set();
  const pushTag = (tag) => {
    const sig = `${tag.kind}:${tag.key}`;
    if (seen.has(sig) || tags.length >= 2) return;
    seen.add(sig);
    tags.push(tag);
  };

  if (node.forGate) {
    pushTag({ kind: 'gate', key: node.forGate, nameZh: byId.get(node.forGate)?.nameZh || String(node.forGate) });
  }
  for (const m of node.milestones || []) {
    if (m.type === 'bloc_r5') {
      pushTag({ kind: 'bloc_r5', key: m.bossId, nameZh: m.nameZh });
    }
  }
  const imp = node.impactDetails || { ug: [], bloc: [], candy: [] };
  for (const b of imp.bloc || []) {
    if (b.reachedR5) {
      pushTag({ kind: 'bloc_r5', key: b.bossId, nameZh: b.nameZh });
    }
  }

  const ranked = [];
  for (const b of imp.bloc || []) {
    if (b.reachedR5) continue;
    const pctJump = (b.afterPct || 0) - (b.beforePct || 0);
    if (pctJump >= 3 || (b.deltaRbWeekly || 0) >= 0.05 || (b.deltaCubesWeekly || 0) >= 0.25) {
      const score = (b.deltaRbWeekly || 0) * 150 + (b.deltaCubesWeekly || 0) * 20 + Math.max(0, pctJump) * 2.5;
      ranked.push({ score, tag: { kind: 'bloc_push', key: b.bossId, nameZh: b.nameZh } });
    }
  }
  for (const u of imp.ug || []) {
    const floorJump = (u.afterFloor || 0) - (u.beforeFloor || 0);
    if ((u.deltaShardsDaily || 0) >= 5 || floorJump >= 0.5) {
      ranked.push({ score: Math.max(0, u.deltaShardsDaily || 0) * 2.2 + Math.max(0, floorJump) * 15, tag: { kind: 'ug', key: u.theme } });
    }
  }
  for (const c of imp.candy || []) {
    if ((c.deltaXpDaily || 0) >= 250000) {
      ranked.push({ score: (c.deltaXpDaily || 0) / 140000, tag: { kind: 'candy', key: c.type } });
    }
  }
  ranked.sort((a, b) => b.score - a.score);
  for (const item of ranked) pushTag(item.tag);

  if (tags.length === 0 && (node.eliteUses || []).length > 0) {
    const gid = node.eliteUses[0];
    pushTag({ kind: 'gate', key: gid, nameZh: byId.get(gid)?.nameZh || String(gid) });
  }
  return tags;
}

function optionGapScore(builds, stateMap) {
  let score = 0;
  for (const b of builds) {
    const cur = stateMap.get(b.id) || { r: 0, t: 0 };
    if (cur.r < b.r) {
      for (let rk = cur.r; rk < b.r; rk++) score += (rk + 1) * 10;
    }
    if (cur.t === 0 && b.t > 0) score += 25;
    if (b.t > Math.max(1, cur.t)) score += (b.t - Math.max(1, cur.t)) * 4;
  }
  return score;
}

function main() {
  const timeline = JSON.parse(fs.readFileSync(TIMELINE_PATH, 'utf8'));
  const isV7 = Boolean(timeline.v7Meta || timeline.v7Flags);
  const isV6 = Boolean(timeline.v6Meta);
  const baseline = fs.existsSync(BASELINE_PATH) ? JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')) : {};
  const pokedex = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8')).list;
  const gateData = fs.existsSync(GATES_PATH) ? JSON.parse(fs.readFileSync(GATES_PATH, 'utf8')) : { gates: {} };
  const leagueData = fs.existsSync(LEAGUE_PATH) ? JSON.parse(fs.readFileSync(LEAGUE_PATH, 'utf8')) : { leagues: [] };

  const byNameZh = new Map(pokedex.map((p) => [p.nameZh, p.id]));
  const byId = new Map(pokedex.map((p) => [p.id, p]));

  if (timeline.weeks.length < 1 || timeline.assumptions.candyPerOpen !== candyPerPair) {
    throw Error('Complete the current simulation before generating the guide.');
  }
  const initBoxIds = timeline.baseline?.initialBoxIds || [];
  const initBoxSet = new Set(initBoxIds);
  const routeStartingForms = isV7
    ? startingForms.filter((id) => initBoxSet.has(id))
    : startingForms;
  if (!isV7 && !startingForms.every((id) => timeline.assumptions.startingForms?.includes(id))) {
    throw Error('Recompute the route with the starting forms already available.');
  }
  const minClearWins = isV7 ? ELITE_M7_MIN_WINS : UNLOCK_MIN_WINS;

  const enrichNames = (names) => names.map((n) => ({ id: byNameZh.get(n) || 0, nameZh: n }));
  const enrichIds = (ids) => ids.map((id) => ({ id, nameZh: byId.get(id)?.nameZh || String(id) }));

  // 1. 开局三大资源玩法完整初始阵容与基准数据（v4 优先直接读取 parallel-timeline.json 中的 K=35 实测 initialTeams）
  const baseCandyFloorRef = new Map((baseline.candyDetails || []).map((c) => [c.type, c]));
  const initTeams = timeline.baseline?.initialTeams || null;

  const ugDetails = initTeams
    ? initTeams
        .filter((t) => t.mode === 'ug')
        .map((t, slot) => ({
          slot,
          theme: t.bucket,
          themeZh: UG_THEME_META[t.bucket]?.zh || t.bucket,
          themeEn: UG_THEME_META[t.bucket]?.en || t.bucket,
          startFloor: t.output?.startFloor ?? t.start,
          avgClearedFloors: round1(t.output?.avgFloor ?? 100),
          dailyShards: Math.round(t.output?.val ?? 0),
          realShardsDaily: round1(t.output?.realShards ?? 0),
          team: enrichIds(t.ids)
        }))
        .sort((a, b) => b.dailyShards - a.dailyShards)
    : [...baseline.ugDetails]
        .sort((a, b) => b.dailyShards - a.dailyShards)
        .map((u) => ({
          theme: u.theme,
          themeZh: UG_THEME_META[u.theme]?.zh || u.theme,
          themeEn: UG_THEME_META[u.theme]?.en || u.theme,
          startFloor: u.startFloor,
          avgClearedFloors: u.avgClearedFloors,
          dailyShards: u.dailyShards,
          team: enrichNames(u.team)
        }));

  const candyDetails = initTeams
    ? initTeams
        .filter((t) => t.mode === 'candy')
        .map((t) => {
          const dailyXp = Math.round(t.output?.val ?? 0);
          const ref = baseCandyFloorRef.get(t.bucket);
          const avgFloors =
            t.output?.avgFloor != null
              ? round1(t.output.avgFloor)
              : ref && ref.dailyXp > 0
                ? round1(ref.avgFloors * (dailyXp / ref.dailyXp))
                : round1(dailyXp / 550000);
          return {
            type: t.bucket,
            avgFloors,
            dailyXp,
            team: enrichIds(t.ids)
          };
        })
        .sort((a, b) => b.dailyXp - a.dailyXp || b.avgFloors - a.avgFloors)
    : [...baseline.candyDetails]
        .sort((a, b) => b.avgFloors - a.avgFloors)
        .map((c) => ({
          type: c.type,
          avgFloors: c.avgFloors,
          dailyXp: c.dailyXp,
          team: enrichNames(c.team)
        }));

  const blocDetails = initTeams
    ? initTeams
        .filter((t) => t.mode === 'bloc')
        .map((t) => {
          const bossId = Number(t.bucket);
          const meta = t.output?.blocMeta || {};
          const weekdayR5Pct = round1((meta.wdR5Rate ?? 0) * 100);
          const weekendR5Pct = round1((meta.weR5Rate ?? 0) * 100);
          const weekdayAvgStep = round2(meta.weekdayAvgStep ?? 0);
          return {
            bossId,
            nameZh: byId.get(bossId)?.nameZh || String(bossId),
            weekdayAvgStep,
            weekdayR5Pct,
            weekendR5Pct,
            weekdayR5GapPct: round1((meta.weekdayR5Gap ?? 0) * 100),
            avgCubesPerDay: round2(t.output?.val ?? 0),
            avgRainbowPerDay: round2(meta.rbAvg ?? 0),
            status: weekdayR5Pct >= 80 ? 'steady' : weekdayR5Pct > 0 ? 'partial' : weekdayAvgStep >= 6.9 ? 'stuck7' : 'stuck6',
            team: enrichIds(t.ids)
          };
        })
        .sort((a, b) => b.weekdayR5Pct - a.weekdayR5Pct || b.weekdayAvgStep - a.weekdayAvgStep)
    : [...baseline.blocDetails]
        .sort((a, b) => b.weekdayR5Pct - a.weekdayR5Pct || b.weekdayAvgStep - a.weekdayAvgStep)
        .map((b) => ({
          bossId: b.bossId,
          nameZh: b.name,
          weekdayAvgStep: b.weekdayAvgStep,
          weekdayR5Pct: b.weekdayR5Pct,
          weekendR5Pct: b.weekendR5Pct,
          avgCubesPerDay: b.avgCubesPerDay,
          avgRainbowPerDay: b.avgRainbowPerDay,
          status: b.weekdayR5Pct >= 80 ? 'steady' : b.weekdayR5Pct > 0 ? 'partial' : b.weekdayAvgStep >= 6.9 ? 'stuck7' : 'stuck6',
          team: enrichNames(b.team)
        }));

  // 2. 构建 5 条资源轨道（含经验·对战塔练级线 `exp`，允许不跨里程碑/解锁的相邻同宠步骤合并）
  const rawEvents = timeline.events;
  const finalStates = new Map();
  const trackLists = { gem: [], rainbow: [], spicy: [], dry: [], exp: [] };
  let lastActionRef = null;
  let lastEvent = null;
  let lastClear = null;
  const clears = [];
  const eliteClears = [];
  const ugBreakthroughs = [];
  let ugSlotMilestone = null;
  const rebalances = [];
  const rawSnapshots = [];
  const rawActions = [];
  const pendingUnlockByFocus = new Map();
  const nodeByEventIndex = new Map();
  const towerMilestoneRecords = new Map();
  const ugMilestoneRecords = new Map();
  const lv1TrainedIds = new Set();
  const unlockFormByKey = new Map(gates.map((g) => [`elite/${g.foeId}/${g.tier}`, g.id]));
  let milestoneNumber = 0;

  const formatStageSnapshot = (snap, fallbackSlots = 4) => {
    if (!snap?.ugDetails?.length || !snap?.candyDetails?.length || !snap?.blocDetails?.length) return null;
    const snapSlots = snap.ugSlots ?? fallbackSlots;
    const ugRates = computeUgRates(snap.ugDetails, snapSlots);
    return {
      ugSlots: ugRates.slots,
      ugDailyTripCap: ugRates.dailyTripCap,
      ugDailyShards: ugRates.shardEquivalentDaily,
      ugDailyRealShards: ugRates.realShardsDaily,
      ugDetails: snap.ugDetails.map((u, slot) => ({
        slot,
        theme: u.theme,
        startFloor: u.startFloor ?? 1,
        avgClearedFloors: round1(u.avgFloor ?? u.avgClearedFloors ?? 0),
        dailyShards: Math.round(u.dailyShards ?? u.val ?? 0),
        realShardsDaily: round1(u.realShardsDaily ?? 0),
        ids: [...(u.ids || u.team?.map((m) => m.id) || [])]
      })),
      candyDetails: snap.candyDetails.map((c) => ({
        type: c.type,
        avgFloors: round1(c.avgFloor ?? c.avgFloors ?? 0),
        dailyXp: Math.round(c.dailyXp ?? c.val ?? 0),
        ids: [...(c.ids || c.team?.map((m) => m.id) || [])]
      })),
      blocDetails: snap.blocDetails.map((b) => {
        const weekdayR5Pct = round1(b.weekdayR5Pct ?? 0);
        const weekendR5Pct = round1(b.weekendR5Pct ?? 0);
        const weekdayAvgStep = round2(b.weekdayAvgStep ?? 0);
        return {
          bossId: Number(b.bossId),
          weekdayAvgStep,
          weekdayR5Pct,
          weekendR5Pct,
          avgCubesPerDay: round2(b.avgCubesPerDay ?? 0),
          avgRainbowPerDay: round2(b.avgRainbowPerDay ?? 0),
          status: weekdayR5Pct >= 80 ? 'steady' : weekdayR5Pct > 0 ? 'partial' : weekdayAvgStep >= 6.9 ? 'stuck7' : 'stuck6',
          ids: [...(b.ids || b.team?.map((m) => m.id) || [])]
        };
      })
    };
  };

  // 逐节点同步累计 5 项实时 KPI（与仿真周结算对齐，含对战塔、3/4 槽真实日碎片、BP 折算与精英收割累计）
  const weeksByNum = new Map((timeline.weeks || []).map((w) => [w.week, w]));
  const baseUgSlots = timeline.baseline?.ugSlots ?? 4;
  const baseUgRates = computeUgRates(timeline.baseline?.ugDetails || ugDetails, baseUgSlots);
  let curUgSlots = baseUgSlots;
  let cumUgWeekly = isV7 ? baseUgRates.shardEquivalentWeekly : timeline.baseline.weeklyShards;
  let curUgRealDaily = isV7 ? baseUgRates.realShardsDaily : (timeline.baseline.realShardsDaily ?? 197);
  let cumCandyWeekly = timeline.baseline.weeklyXp;
  let cumBlocWeekly = timeline.baseline.weeklyCubesTotal;
  let curRainbowDaily = timeline.baseline.dailyRates?.candyPerDay ?? baseline.blocAvgDailyRainbow;
  let curSteadyR5 = timeline.baseline.r5BossesCount ?? baseline.blocSteadyR5Count;
  let curTowerAvgFloor = timeline.baseline.towerAvgFloor ?? 0;
  let curTowerWeeklyBp = timeline.baseline.towerWeeklyBp ?? 0;
  let curTowerEggs = timeline.baseline.towerEggs ?? 0;
  let curBpWeeklyCubes = timeline.baseline.bpWeeklyCubes ?? 0;
  let curBpWeeklyCandy = timeline.baseline.bpWeeklyCandy ?? 0;
  let curEliteZoneCleared = 0;
  let curEliteZoneGemClears = 0;
  let curEliteLeagueCleared = 0;
  let curEliteGemsEarned = 0;
  const eliteZoneTotal = timeline.v7Meta?.eliteSummary?.legendRewardTiers ?? timeline.v7Meta?.eliteSummary?.legendTiers ?? 212;
  const eliteLeagueTotal = timeline.v7Meta?.eliteSummary?.leagueTiers ?? 25;
  let settledWeek = 0;

  const currentKpiObj = () => ({
    ugDailyShards: Math.round(cumUgWeekly / 7),
    ugDailyRealShards: round1(curUgRealDaily),
    ...(isV7 ? { ugSlots: curUgSlots, ugDailyTripCap: ugDailyTripCap(curUgSlots) } : {}),
    candyDailyXp: Math.round(cumCandyWeekly / 7),
    blocDailyCubes: Math.round((cumBlocWeekly / 7) * 10) / 10,
    blocDailyRainbow: Math.round(curRainbowDaily * 100) / 100,
    blocSteadyR5Count: curSteadyR5,
    towerAvgFloor: curTowerAvgFloor,
    towerWeeklyBp: curTowerWeeklyBp,
    towerEggs: curTowerEggs,
    bpWeeklyCubes: curBpWeeklyCubes,
    bpWeeklyCandy: curBpWeeklyCandy,
    ...(isV7 ? {
      eliteZoneCleared: curEliteZoneCleared,
      eliteZoneTotal,
      eliteZoneGemClears: curEliteZoneGemClears,
      eliteLeagueCleared: curEliteLeagueCleared,
      eliteLeagueTotal,
      eliteGemsEarned: curEliteGemsEarned
    } : {})
  });

  const stampKpi = (node) => {
    if (!node) return;
    const kpi = currentKpiObj();
    node.kpi = kpi;
    if (node.track === 'gem') {
      const pairedExp = trackLists.exp.find((x) => x.afterGemUid === node.uid);
      if (pairedExp) pairedExp.kpi = { ...kpi };
    }
  };

  for (const [eventIndex, ev] of rawEvents.entries()) {
    const evWeek = ev.week || 1;
    while (settledWeek < evWeek - 1) {
      settledWeek++;
      const wk = weeksByNum.get(settledWeek);
      if (wk) {
        if (wk.ugSlots != null) curUgSlots = wk.ugSlots;
        if (isV7 && wk.ugDetails?.length) {
          const wkRates = computeUgRates(wk.ugDetails, curUgSlots);
          cumUgWeekly = wkRates.shardEquivalentWeekly;
          curUgRealDaily = wkRates.realShardsDaily;
        } else {
          cumUgWeekly = wk.weeklyShards;
          if (wk.realShardsDaily != null) curUgRealDaily = wk.realShardsDaily;
        }
        cumCandyWeekly = wk.weeklyXp;
        cumBlocWeekly = wk.weeklyCubesTotal;
        if (wk.dailyRates?.candyPerDay != null) curRainbowDaily = wk.dailyRates.candyPerDay;
        if (wk.r5BossesCount != null) curSteadyR5 = wk.r5BossesCount;
        if (wk.towerAvgFloor != null) curTowerAvgFloor = wk.towerAvgFloor;
        if (wk.towerWeeklyBp != null) curTowerWeeklyBp = wk.towerWeeklyBp;
        if (wk.towerEggs != null) curTowerEggs = wk.towerEggs;
        if (wk.bpWeeklyCubes != null) curBpWeeklyCubes = wk.bpWeeklyCubes;
        if (wk.bpWeeklyCandy != null) curBpWeeklyCandy = wk.bpWeeklyCandy;
      }
    }
    if (ev.dw) {
      const prevUgWeekly = cumUgWeekly;
      const ugScale = isV7 && curUgSlots < 4 ? (ugDailyTripCap(curUgSlots) / 12) : 1;
      cumUgWeekly += (ev.dw.ug || 0) * ugScale;
      if (ev.dw.ug && prevUgWeekly > 0) {
        curUgRealDaily = Math.max(0, curUgRealDaily * (cumUgWeekly / prevUgWeekly));
      }
      cumCandyWeekly += ev.dw.candy || 0;
      cumBlocWeekly += ev.dw.bloc || 0;
    }
    const nextTrack = rawEvents[eventIndex + 1]?.track;
    const triggersReward =
      nextTrack === 'milestone_bloc_r5' ||
      nextTrack === 'milestone_bloc_r5_all' ||
      nextTrack === 'milestone_ug' ||
      nextTrack === 'milestone_ug_floor' ||
      nextTrack === 'ug_slot' ||
      nextTrack === 'ug_starts' ||
      nextTrack === 'unlock' ||
      nextTrack === 'elite_clear' ||
      nextTrack === 'elite_league_clear' ||
      nextTrack === 'milestone_tower' ||
      nextTrack === 'ug_rebalance' ||
      nextTrack === 'team_rebalance';

    const evIdx = ev.eventIndex ?? eventIndex;
    const maybeEmitBenchLevel = (actionEv, idx) => {
      if (!actionEv.benchJointAction || actionEv.levelCost?.fromLevel !== 1 || lv1TrainedIds.has(actionEv.id)) return;
      lv1TrainedIds.add(actionEv.id);
      const benchNode = {
        uid: `exp_${trackLists.exp.length + 1}`,
        track: 'exp',
        expKind: 'bench_level',
        seq: trackLists.exp.length + 1,
        id: actionEv.id,
        nameZh: actionEv.name || byId.get(actionEv.id)?.nameZh || String(actionEv.id),
        fromLabel: 'Lv.1',
        toLabel: 'Lv.100',
        expCostM: round1((actionEv.levelCost.expUsed || 0) / 1e6),
        rareCandies: actionEv.levelCost.rcUsed || 0,
        startDay: actionEv.day,
        endDay: actionEv.day,
        order: idx - 0.1,
        stepCount: 1,
        benefits: { relevel: 1 },
        milestones: [],
        clears: [],
        eliteUses: []
      };
      stampKpi(benchNode);
      trackLists.exp.push(benchNode);
      if (isV7) {
        rawActions.push({
          eventIndex: idx,
          subphase: 0,
          focusSeq: actionEv.focusSeq ?? null,
          week: actionEv.week || 1,
          day: round2(actionEv.day),
          kind: 'level',
          ref: benchNode.uid,
          id: benchNode.id,
          nameZh: benchNode.nameZh,
          expKind: 'bench_level',
          expCostM: benchNode.expCostM,
          rareCandies: benchNode.rareCandies,
          kpi: currentKpiObj()
        });
      }
    };

    if (ev.track === 'gem') {
      maybeEmitBenchLevel(ev, evIdx);
      finalStates.set(ev.id, { r: ev.toRank, t: finalStates.get(ev.id)?.t || 0 });
      const prev = trackLists.gem[trackLists.gem.length - 1];
      const [fromLbl, toLbl] = ev.actionLabel.split('→');
      let gemRef = null;
      const lastRawAct = rawActions[rawActions.length - 1];
      const canMergeGem =
        prev &&
        prev.id === ev.id &&
        (!isV7 || (lastRawAct?.ref === prev.uid && (ev.focusSeq == null || lastRawAct.focusSeq == null || lastRawAct.focusSeq === ev.focusSeq))) &&
        !triggersReward &&
        !ev.benchJointAction &&
        !prev.benchJointAction &&
        !ev.backfill &&
        !prev.backfill &&
        !prev.milestones.length &&
        !prev.clears.length;
      if (canMergeGem) {
        prev.toLabel = toLbl;
        prev.toRank = ev.toRank;
        prev.endDay = ev.day;
        prev.stepCount++;
        if (ev.relevelCost) {
          prev.relevelCost = {
            expM: Math.round(((prev.relevelCost?.expM || 0) + ev.relevelCost.expM) * 10) / 10,
            rareCandies: (prev.relevelCost?.rareCandies || 0) + ev.relevelCost.rareCandies
          };
        }
        gemRef = prev;
        lastActionRef = prev;
        if (isV7 && lastRawAct?.ref === prev.uid) {
          lastRawAct.endEventIndex = evIdx;
          lastRawAct.toRank = ev.toRank;
          lastRawAct.toLabel = toLbl;
          lastRawAct.rawCount = (lastRawAct.rawCount || 1) + 1;
          lastRawAct.relevelCost = prev.relevelCost;
          lastRawAct.kpi = currentKpiObj();
        }
        // 同步更新对应的进阶重练经验线节点（v6 独立展示）
        const prevExp = trackLists.exp.find((x) => x.afterGemUid === prev.uid);
        if (prevExp && ev.relevelCost) {
          prevExp.targetRank = ev.toRank;
          prevExp.rankLabel = prev.fromRank + 1 === ev.toRank ? `R${ev.toRank}` : `R${prev.fromRank + 1}~R${ev.toRank}`;
          prevExp.expCostM = prev.relevelCost.expM;
          prevExp.rareCandies = prev.relevelCost.rareCandies;
          prevExp.endDay = ev.day;
        }
      } else {
        const node = {
          uid: `gem_${trackLists.gem.length + 1}`,
          track: 'gem',
          seq: trackLists.gem.length + 1,
          id: ev.id,
          nameZh: ev.name,
          fromLabel: fromLbl,
          toLabel: toLbl,
          fromRank: ev.fromRank,
          toRank: ev.toRank,
          ...(ev.backfill ? { backfill: true } : {}),
          ...(ev.benchJointAction ? { benchJointAction: true } : {}),
          relevelCost: ev.relevelCost || null,
          startDay: ev.day,
          endDay: ev.day,
          stepCount: 1,
          milestones: [],
          clears: [],
          eliteUses: []
        };
        trackLists.gem.push(node);
        gemRef = node;
        lastActionRef = node;
        if (isV7) {
          rawActions.push({
            eventIndex: evIdx,
            endEventIndex: evIdx,
            subphase: 1,
            focusSeq: ev.focusSeq ?? null,
            week: ev.week || 1,
            day: round2(ev.day),
            kind: 'rank',
            ref: node.uid,
            id: node.id,
            nameZh: node.nameZh,
            fromRank: node.fromRank,
            toRank: node.toRank,
            fromLabel: node.fromLabel,
            toLabel: node.toLabel,
            rawCount: 1,
            backfill: Boolean(ev.backfill),
            benchJointAction: Boolean(ev.benchJointAction),
            forGate: ev.forGate ?? null,
            relevelCost: node.relevelCost,
            kpi: currentKpiObj()
          });
        }
        // v6 在经验线独立放重练卡；v7 将重练内嵌在对应宝石卡内以消除经验线因果拥挤
        if (!isV7 && ev.relevelCost) {
          const relevelNode = {
            uid: `exp_${trackLists.exp.length + 1}`,
            track: 'exp',
            expKind: 'rank_relevel',
            afterGemUid: node.uid,
            targetRank: ev.toRank,
            rankLabel: `R${ev.toRank}`,
            seq: trackLists.exp.length + 1,
            id: ev.id,
            nameZh: ev.name,
            fromLabel: 'Lv.5',
            toLabel: 'Lv.100',
            expCostM: ev.relevelCost.expM,
            rareCandies: ev.relevelCost.rareCandies,
            startDay: ev.day,
            endDay: ev.day,
            order: eventIndex + 0.5,
            stepCount: 1,
            benefits: { relevel: 1 },
            milestones: [],
            clears: [],
            eliteUses: []
          };
          stampKpi(relevelNode);
          trackLists.exp.push(relevelNode);
        }
      }
      if (gemRef) nodeByEventIndex.set(ev.eventIndex ?? eventIndex, gemRef);
      if (ev.benchJointAction && ev.squadChanges?.length) {
        rebalances.push({
          afterUid: gemRef?.uid ?? null,
          track: 'bench_swap',
          week: ev.week,
          day: ev.day,
          order: eventIndex + 0.1,
          squadChanges: ev.squadChanges
        });
      }
    } else if (ev.track === 'exp') {
      if (ev.kind === 'elite_level' && Array.isArray(ev.ids) && ev.ids.length) {
        const freshIds = ev.ids.filter((monId) => !lv1TrainedIds.has(monId));
        const perExp = ev.expCostM != null && freshIds.length ? round1(ev.expCostM / freshIds.length) : null;
        const perRc = ev.rareCandies != null && freshIds.length ? Math.round(ev.rareCandies / freshIds.length) : 0;
        for (const [idx, monId] of freshIds.entries()) {
          lv1TrainedIds.add(monId);
          const node = {
            uid: `exp_${trackLists.exp.length + 1}`,
            track: 'exp',
            expKind: 'elite_level',
            forGate: ev.forGate ?? null,
            seq: trackLists.exp.length + 1,
            id: monId,
            nameZh: byId.get(monId)?.nameZh || String(monId),
            fromLabel: 'Lv.1',
            toLabel: 'Lv.100',
            expCostM: perExp,
            rareCandies: perRc,
            startDay: ev.day,
            endDay: ev.day,
            order: eventIndex + idx * 0.01,
            stepCount: 1,
            benefits: { gate: 1 },
            milestones: [],
            clears: [],
            eliteUses: []
          };
          stampKpi(node);
          trackLists.exp.push(node);
          lastActionRef = node;
          if (isV7) {
            rawActions.push({
              eventIndex: evIdx,
              subphase: idx,
              focusSeq: ev.focusSeq ?? null,
              week: ev.week || 1,
              day: round2(ev.day),
              kind: 'level',
              ref: node.uid,
              id: node.id,
              nameZh: node.nameZh,
              expKind: 'elite_level',
              forGate: node.forGate,
              expCostM: node.expCostM,
              rareCandies: node.rareCandies,
              kpi: currentKpiObj()
            });
          }
        }
      } else if (!lv1TrainedIds.has(ev.id)) {
        lv1TrainedIds.add(ev.id);
        const node = {
          uid: `exp_${trackLists.exp.length + 1}`,
          track: 'exp',
          expKind: 'tower_level',
          seq: trackLists.exp.length + 1,
          id: ev.id,
          nameZh: ev.name,
          fromLabel: ev.fromLabel || 'Lv.1',
          toLabel: ev.toLabel || 'Lv.100',
          expCostM: ev.expCostM ?? null,
          rareCandies: ev.rareCandies ?? 0,
          startDay: ev.day,
          endDay: ev.day,
          stepCount: 1,
          benefits: { tower: 1 },
          milestones: [],
          clears: [],
          eliteUses: []
        };
        trackLists.exp.push(node);
        lastActionRef = node;
        if (isV7) {
          rawActions.push({
            eventIndex: evIdx,
            subphase: 0,
            focusSeq: ev.focusSeq ?? null,
            week: ev.week || 1,
            day: round2(ev.day),
            kind: 'level',
            ref: node.uid,
            id: node.id,
            nameZh: node.nameZh,
            expKind: 'tower_level',
            expCostM: node.expCostM,
            rareCandies: node.rareCandies,
            kpi: currentKpiObj()
          });
        }
      }
    } else if (ev.track === 'milestone_ug' || ev.track === 'milestone_ug_floor') {
      if (!ugMilestoneRecords.has(ev.floor)) {
        const relatedIdx = ev.relatedAction?.eventIndex;
        const causalNode = (relatedIdx != null ? nodeByEventIndex.get(relatedIdx) : null) ?? lastActionRef;
        ugMilestoneRecords.set(ev.floor, {
          floor: ev.floor,
          achieved: true,
          eventIndex: evIdx,
          atUid: causalNode?.uid ?? null
        });
        if (isV7) {
          rawActions.push({
            eventIndex: evIdx,
            subphase: 0,
            focusSeq: ev.focusSeq ?? null,
            week: ev.week || 1,
            day: round2(ev.day),
            kind: 'milestone',
            milestoneKind: 'ug',
            ref: `ug_floor_${ev.floor}`,
            floor: ev.floor,
            reachedFloor: ev.reachedFloor ?? ev.floor,
            kpi: currentKpiObj()
          });
        }
      }
    } else if (ev.track === 'ug_rebalance' || ev.track === 'team_rebalance') {
      if (lastActionRef) nodeByEventIndex.set(evIdx, lastActionRef);
      if (ev.squadChanges?.length) {
        rebalances.push({
          afterUid: lastActionRef?.uid ?? null,
          track: ev.track,
          week: ev.week,
          day: ev.day,
          order: eventIndex,
          triggers: ev.triggers ?? null,
          bucket: ev.bucket ?? null,
          holdoutLower95: ev.holdoutLower95 != null ? round2(ev.holdoutLower95) : null,
          bucketGainPct: ev.bucketGainPct != null ? round2(ev.bucketGainPct) : null,
          milestoneBypass: Boolean(ev.milestoneBypass),
          squadChanges: ev.squadChanges
        });
      }
    } else if (ev.track === 'milestone_tower') {
      curTowerAvgFloor = ev.avgFloor ?? curTowerAvgFloor;
      curTowerWeeklyBp = ev.weeklyBp ?? curTowerWeeklyBp;
      curTowerEggs = ev.eggs ?? curTowerEggs;
      if (!towerMilestoneRecords.has(ev.floor)) {
        towerMilestoneRecords.set(ev.floor, {
          floor: ev.floor,
          achieved: true,
          opening: false,
          eventIndex: evIdx,
          atUid: lastActionRef?.uid ?? null,
          avgFloor: ev.avgFloor,
          weeklyBp: ev.weeklyBp,
          eggs: ev.eggs,
          boxCount: ev.boxCount
        });
        if (isV7) {
          rawActions.push({
            eventIndex: evIdx,
            subphase: 0,
            focusSeq: ev.focusSeq ?? null,
            week: ev.week || 1,
            day: round2(ev.day),
            kind: 'milestone',
            milestoneKind: 'tower',
            ref: `tower_${ev.floor}`,
            floor: ev.floor,
            avgFloor: ev.avgFloor,
            weeklyBp: ev.weeklyBp,
            eggs: ev.eggs,
            kpi: currentKpiObj()
          });
        }
      }
    } else if (ev.track === 'taste' && ev.kind === 'open') {
      maybeEmitBenchLevel(ev, evIdx);
      finalStates.set(ev.id, { r: finalStates.get(ev.id)?.r || 0, t: 1 });
      const node = {
        uid: `rainbow_${trackLists.rainbow.length + 1}`,
        track: 'rainbow',
        seq: trackLists.rainbow.length + 1,
        id: ev.id,
        nameZh: ev.name,
        main: ev.main,
        fromLabel: '无口味',
        toLabel: '+10.0%',
        ...(ev.benchJointAction ? { benchJointAction: true } : {}),
        startDay: ev.day,
        endDay: ev.day,
        stepCount: 1,
        milestones: [],
        clears: [],
        eliteUses: []
      };
      trackLists.rainbow.push(node);
      lastActionRef = node;
      nodeByEventIndex.set(evIdx, node);
      if (isV7) {
        rawActions.push({
          eventIndex: evIdx,
          endEventIndex: evIdx,
          subphase: 1,
          focusSeq: ev.focusSeq ?? null,
          week: ev.week || 1,
          day: round2(ev.day),
          kind: 'taste',
          tasteKind: 'open',
          ref: node.uid,
          id: node.id,
          nameZh: node.nameZh,
          main: node.main,
          fromLabel: node.fromLabel,
          toLabel: node.toLabel,
          toTasteLv: 1,
          rawCount: 1,
          kpi: currentKpiObj()
        });
      }
      if (ev.benchJointAction && ev.squadChanges?.length) {
        rebalances.push({
          afterUid: node.uid,
          track: 'bench_swap',
          week: ev.week,
          day: ev.day,
          order: eventIndex + 0.1,
          squadChanges: ev.squadChanges
        });
      }
    } else if (ev.track === 'taste' && ev.kind === 'feed') {
      maybeEmitBenchLevel(ev, evIdx);
      const tr = ev.main === 'atk' ? 'spicy' : 'dry';
      const [fromLbl, toLbl] = ev.actionLabel.split('→');
      const toLv = TASTE_PCT_LABELS.indexOf(toLbl);
      if (toLv >= 0) finalStates.set(ev.id, { r: finalStates.get(ev.id)?.r || 0, t: toLv });
      const list = trackLists[tr];
      const prev = list[list.length - 1];
      const lastRawAct = rawActions[rawActions.length - 1];
      if (prev && prev.id === ev.id && (!isV7 || (lastRawAct?.ref === prev.uid && (ev.focusSeq == null || lastRawAct.focusSeq == null || lastRawAct.focusSeq === ev.focusSeq))) && !triggersReward && !ev.benchJointAction && !prev.benchJointAction && !prev.milestones.length && !prev.clears.length) {
        prev.toLabel = toLbl;
        prev.endDay = ev.day;
        prev.stepCount++;
        lastActionRef = prev;
        if (isV7 && lastRawAct?.ref === prev.uid) {
          lastRawAct.endEventIndex = evIdx;
          lastRawAct.toLabel = toLbl;
          lastRawAct.toTasteLv = toLv;
          lastRawAct.rawCount = (lastRawAct.rawCount || 1) + 1;
          lastRawAct.kpi = currentKpiObj();
        }
      } else {
        const node = {
          uid: `${tr}_${list.length + 1}`,
          track: tr,
          seq: list.length + 1,
          id: ev.id,
          nameZh: ev.name,
          main: ev.main,
          fromLabel: fromLbl,
          toLabel: toLbl,
          ...(ev.benchJointAction ? { benchJointAction: true } : {}),
          startDay: ev.day,
          endDay: ev.day,
          stepCount: 1,
          milestones: [],
          clears: [],
          eliteUses: []
        };
        list.push(node);
        lastActionRef = node;
        if (isV7) {
          rawActions.push({
            eventIndex: evIdx,
            endEventIndex: evIdx,
            subphase: 1,
            focusSeq: ev.focusSeq ?? null,
            week: ev.week || 1,
            day: round2(ev.day),
            kind: 'taste',
            tasteKind: 'feed',
            ref: node.uid,
            id: node.id,
            nameZh: node.nameZh,
            main: node.main,
            fromLabel: node.fromLabel,
            toLabel: node.toLabel,
            toTasteLv: toLv,
            rawCount: 1,
            kpi: currentKpiObj()
          });
        }
      }
      if (lastActionRef) nodeByEventIndex.set(evIdx, lastActionRef);
      if (ev.benchJointAction && ev.squadChanges?.length) {
        rebalances.push({
          afterUid: lastActionRef?.uid ?? null,
          track: 'bench_swap',
          week: ev.week,
          day: ev.day,
          order: eventIndex + 0.1,
          squadChanges: ev.squadChanges
        });
      }
    } else if (ev.track === 'milestone_bloc_r5' && lastActionRef) {
      curSteadyR5++;
      if (ev.newCandyPerDay != null) curRainbowDaily = ev.newCandyPerDay;
      lastActionRef.milestones.push({
        type: 'bloc_r5',
        number: ++milestoneNumber,
        bossId: ev.bossId,
        nameZh: ev.name,
        action: lastEvent?.actionLabel,
        triggerForm: lastClear
      });
      if (isV7) {
        rawActions.push({
          eventIndex: evIdx,
          subphase: 0,
          focusSeq: ev.focusSeq ?? null,
          week: ev.week || 1,
          day: round2(ev.day),
          kind: 'milestone',
          milestoneKind: 'bloc_r5',
          ref: `bloc_r5_${ev.bossId}`,
          bossId: ev.bossId,
          nameZh: ev.name,
          steadyR5Count: curSteadyR5,
          kpi: currentKpiObj()
        });
      }
    } else if (ev.track === 'unlock') {
      const opening = !lastActionRef;
      lastClear = ev.id;
      const gate = gates.find((entry) => entry.id === ev.id);
      const nextGate = gates.find((entry) => entry.foeId === gate.foeId && entry.tier === gate.tier + 1);
      clears.push({
        id: ev.id,
        number: opening ? null : ++milestoneNumber,
        opening,
        after: lastActionRef?.uid ?? null,
        eventIndex: evIdx,
        optionId: ev.optionId ?? null,
        squads: ev.squads || [],
        squadChanges: ev.squadChanges || [],
        gains: ev.dw,
        prerequisiteFor: nextGate?.id ?? null,
        wins: ev.wins,
        trials: ev.trials,
        winRate: Number(((100 * ev.wins) / ev.trials).toFixed(1)),
        builds: ev.builds
      });
      if (lastActionRef) lastActionRef.clears.push(ev.id);
      if (lastActionRef) nodeByEventIndex.set(evIdx, lastActionRef);
      if (isV7) {
        pendingUnlockByFocus.set(ev.focusSeq ?? evIdx, {
          eventIndex: evIdx,
          unlockFormId: ev.id,
          replacedCount: ev.squadChanges?.length ?? 0
        });
      }
    } else if (ev.track === 'ug_slot') {
      const prevSlots = curUgSlots;
      curUgSlots = ev.slot ?? 4;
      const beforeRates = ev.snapshot?.ugDetails?.length ? computeUgRates(ev.snapshot.ugDetails, prevSlots) : null;
      const afterRates = ev.snapshot?.ugDetails?.length ? computeUgRates(ev.snapshot.ugDetails, curUgSlots) : null;
      if (afterRates) {
        cumUgWeekly = afterRates.shardEquivalentWeekly;
        curUgRealDaily = afterRates.realShardsDaily;
      }
      ugSlotMilestone = {
        slot: curUgSlots,
        fromSlots: prevSlots,
        fromTrips: ugDailyTripCap(prevSlots),
        toTrips: ugDailyTripCap(curUgSlots),
        realShardsSpent: ev.realShardsSpent ?? 1000,
        week: ev.week,
        day: round2(ev.day),
        eventIndex: evIdx,
        atUid: lastActionRef?.uid ?? null,
        beforeDailyShards: beforeRates?.shardEquivalentDaily ?? null,
        afterDailyShards: afterRates?.shardEquivalentDaily ?? null,
        beforeRealShardsDaily: beforeRates?.realShardsDaily ?? null,
        afterRealShardsDaily: afterRates?.realShardsDaily ?? null
      };
      if (lastActionRef) lastActionRef.hasUgSlotMilestone = true;
      if (isV7) {
        rawActions.push({
          eventIndex: evIdx,
          subphase: 0,
          focusSeq: ev.focusSeq ?? null,
          week: ev.week || 1,
          day: round2(ev.day),
          kind: 'ug_slot',
          ref: `ug_slot_${curUgSlots}`,
          slot: curUgSlots,
          fromSlots: prevSlots,
          fromTrips: ugDailyTripCap(prevSlots),
          toTrips: ugDailyTripCap(curUgSlots),
          realShardsSpent: ev.realShardsSpent ?? 1000,
          kpi: currentKpiObj()
        });
      }
    } else if (ev.track === 'ug_starts') {
      if (isV7 && ev.bestUgFloor >= 150 && !ugMilestoneRecords.has(150)) {
        ugMilestoneRecords.set(150, {
          floor: 150,
          achieved: true,
          eventIndex: evIdx,
          atUid: lastActionRef?.uid ?? null
        });
        if (lastActionRef) lastActionRef.hasUgDepthMilestone = true;
        rawActions.push({
          eventIndex: evIdx,
          subphase: 0,
          focusSeq: ev.focusSeq ?? null,
          week: ev.week || 1,
          day: round2(ev.day),
          kind: 'milestone',
          milestoneKind: 'ug',
          ref: 'ug_floor_150',
          floor: 150,
          reachedFloor: ev.bestUgFloor,
          kpi: currentKpiObj()
        });
      }
    } else if (ev.track === 'ug_breakthrough') {
      const btUid = `bt_${ugBreakthroughs.length + 1}`;
      const btObj = {
        uid: btUid,
        eventIndex: evIdx,
        focusSeq: ev.focusSeq ?? null,
        week: ev.week,
        day: round2(ev.day),
        afterUid: lastActionRef?.uid ?? null,
        target: ev.target,
        theme: ev.theme,
        start: ev.start,
        ids: [...(ev.ids || [])],
        probHitTarget: round1((ev.probHitTarget || 0) * 100),
        netValue: Math.round(ev.netValue || 0),
        dailyTripCap: ev.dispatch?.length ?? ugDailyTripCap(curUgSlots),
        reachedFloor: null,
        succeeded: false
      };
      ugBreakthroughs.push(btObj);
      if (isV7) {
        rawActions.push({
          eventIndex: evIdx,
          subphase: 0,
          focusSeq: ev.focusSeq ?? null,
          week: ev.week || 1,
          day: round2(ev.day),
          kind: 'ug_attempt',
          ref: btUid,
          target: ev.target,
          theme: ev.theme,
          start: ev.start,
          kpi: currentKpiObj()
        });
      }
    } else if (ev.track === 'elite_clear' || ev.track === 'elite_league_clear') {
      const isLeague = ev.track === 'elite_league_clear';
      if (isLeague) curEliteLeagueCleared++;
      else curEliteZoneCleared++;
      if (ev.gemKey) {
        curEliteGemsEarned++;
        if (!isLeague) curEliteZoneGemClears++;
      }
      const mappedUnlockForm = isLeague ? null : (unlockFormByKey.get(ev.key) ?? null);
      const pendingUnlock = !isLeague && ev.focusSeq != null && pendingUnlockByFocus.get(ev.focusSeq)?.unlockFormId === mappedUnlockForm
        ? pendingUnlockByFocus.get(ev.focusSeq)
        : null;
      if (pendingUnlock) pendingUnlockByFocus.delete(ev.focusSeq);
      const battleEventIndex = pendingUnlock ? pendingUnlock.eventIndex : evIdx;
      const entry = {
        key: ev.key,
        mode: isLeague ? 'league' : 'zone',
        eventIndex: battleEventIndex,
        week: ev.week,
        day: round2(ev.day),
        afterUid: lastActionRef?.uid ?? null,
        focusSeq: ev.focusSeq ?? null,
        focusKey: ev.focusKey ?? null,
        tier: ev.tier,
        foeId: ev.foeId ?? null,
        region: ev.region ?? null,
        nameZh: ev.name,
        rewardType: ev.rewardType,
        gemKey: ev.gemKey ?? null,
        gemType: ev.gemKey ? ev.gemKey.split(':')[0] : null,
        item: ev.item ?? null,
        frame: Boolean(ev.frame),
        window: ev.window ?? { when: null, moon: null },
        builds: (ev.builds || []).map((b) => ({ id: b.id, r: b.r, t: b.t })),
        wins: ev.wins,
        trials: ev.trials,
        winRate: Number(((100 * ev.wins) / Math.max(1, ev.trials)).toFixed(1)),
        unlockFormId: mappedUnlockForm,
        replacedCount: pendingUnlock?.replacedCount ?? 0
      };
      eliteClears.push(entry);
      if (lastActionRef) {
        (lastActionRef.eliteClearKeys ??= []).push(entry.key);
      }
      if (isV7) {
        rawActions.push({
          eventIndex: battleEventIndex,
          subphase: 0,
          focusSeq: ev.focusSeq ?? null,
          week: ev.week || 1,
          day: round2(ev.day),
          kind: 'battle',
          ref: entry.key,
          mode: entry.mode,
          isUnlockBattle: Boolean(pendingUnlock),
          unlockFormId: pendingUnlock ? mappedUnlockForm : null,
          replacedCount: pendingUnlock?.replacedCount ?? 0,
          gemType: entry.gemType,
          leagueCountAfter: curEliteLeagueCleared,
          kpi: currentKpiObj()
        });
      }
    }

    if (ev.snapshot) {
      if (isV7 && ev.snapshot.ugDetails?.length) {
        const snapRates = computeUgRates(ev.snapshot.ugDetails, ev.snapshot.ugSlots ?? curUgSlots);
        cumUgWeekly = snapRates.shardEquivalentWeekly;
        curUgRealDaily = snapRates.realShardsDaily;
      }
      const formatted = formatStageSnapshot(ev.snapshot, curUgSlots);
      if (formatted) rawSnapshots.push({ afterUid: lastActionRef?.uid ?? null, eventIndex: evIdx, day: ev.day ?? 0, order: eventIndex, snap: formatted });
    }
    const isActionTrack = ev.track === 'gem' || ev.track === 'taste' || ev.track === 'exp';
    if (isActionTrack && ev.kind && lastActionRef) {
      lastEvent = ev;
      lastClear = null;
      lastActionRef.order ??= eventIndex;
      const benefits = (lastActionRef.benefits ??= {});
      for (const [mode, amount] of Object.entries(ev.dw || {})) {
        benefits[mode] = (benefits[mode] || 0) + amount;
      }
      mergeImpactDetails(lastActionRef, ev);
      if (ev.forGate && !lastActionRef.forGate) lastActionRef.forGate = ev.forGate;
      if (ev.bundleKind && !lastActionRef.bundleKind) lastActionRef.bundleKind = ev.bundleKind;
    }
    stampKpi(lastActionRef);
  }

  // 用最终结算周数据同步最后一个节点的实时 KPI（保证对战塔终态、3/4 槽真碎片、BP 折算与精英收割准确）
  const finalSettledWeek = (timeline.weeks || []).at(-1);
  if (finalSettledWeek && lastActionRef) {
    if (finalSettledWeek.ugSlots != null) curUgSlots = finalSettledWeek.ugSlots;
    if (isV7 && finalSettledWeek.ugDetails?.length) {
      const finalRates = computeUgRates(finalSettledWeek.ugDetails, curUgSlots);
      cumUgWeekly = finalRates.shardEquivalentWeekly;
      curUgRealDaily = finalRates.realShardsDaily;
    } else {
      cumUgWeekly = finalSettledWeek.weeklyShards;
      if (finalSettledWeek.realShardsDaily != null) curUgRealDaily = finalSettledWeek.realShardsDaily;
    }
    cumCandyWeekly = finalSettledWeek.weeklyXp;
    cumBlocWeekly = finalSettledWeek.weeklyCubesTotal;
    if (finalSettledWeek.dailyRates?.candyPerDay != null) curRainbowDaily = finalSettledWeek.dailyRates.candyPerDay;
    if (finalSettledWeek.r5BossesCount != null) curSteadyR5 = finalSettledWeek.r5BossesCount;
    if (finalSettledWeek.towerAvgFloor != null) curTowerAvgFloor = finalSettledWeek.towerAvgFloor;
    if (finalSettledWeek.towerWeeklyBp != null) curTowerWeeklyBp = finalSettledWeek.towerWeeklyBp;
    if (finalSettledWeek.towerEggs != null) curTowerEggs = finalSettledWeek.towerEggs;
    if (finalSettledWeek.bpWeeklyCubes != null) curBpWeeklyCubes = finalSettledWeek.bpWeeklyCubes;
    if (finalSettledWeek.bpWeeklyCandy != null) curBpWeeklyCandy = finalSettledWeek.bpWeeklyCandy;
    stampKpi(lastActionRef);
  }

  // 关联 M2 单趟突破真实结果与 200F 首次达标动作（v7 精确锚定在对应突破尝试之后）
  if (isV7 && Array.isArray(timeline.v6Meta?.ugClaims)) {
    const claims = timeline.v6Meta.ugClaims;
    const usedClaimIdx = new Set();
    for (const bt of ugBreakthroughs) {
      const btKey = bt.ids.join(',');
      const idx = claims.findIndex((tr, ci) =>
        !usedClaimIdx.has(ci) &&
        tr.theme === bt.theme &&
        (tr.ids || []).join(',') === btKey &&
        tr.day >= bt.day - 1e-6 &&
        tr.day <= bt.day + 1.2
      );
      if (idx >= 0) {
        usedClaimIdx.add(idx);
        bt.reachedFloor = claims[idx].reachedFloor;
        bt.succeeded = (claims[idx].reachedFloor ?? 0) >= bt.target;
      }
      const attemptAct = rawActions.find((a) => a.kind === 'ug_attempt' && a.ref === bt.uid);
      if (attemptAct) {
        attemptAct.reachedFloor = bt.reachedFloor;
        attemptAct.succeeded = bt.succeeded;
        attemptAct.probHitTarget = bt.probHitTarget;
        attemptAct.ids = bt.ids;
      }
    }
    const first200 = claims.find((tr) => (tr.reachedFloor ?? 0) >= 200);
    if (first200 && !ugMilestoneRecords.has(200)) {
      const matchedBt = ugBreakthroughs.find((bt) => (bt.reachedFloor ?? 0) >= 200) || null;
      let anchorUid = matchedBt?.afterUid ?? null;
      let anchorEvIdx = matchedBt?.eventIndex ?? null;
      let anchorFocusSeq = matchedBt?.focusSeq ?? null;
      let anchorWeek = matchedBt?.week ?? 1;
      if (anchorEvIdx == null) {
        const allActionNodesPre = [
          ...trackLists.gem,
          ...trackLists.rainbow,
          ...trackLists.spicy,
          ...trackLists.dry,
          ...trackLists.exp
        ].sort((a, b) => a.order - b.order);
        let best = null;
        for (const n of allActionNodesPre) {
          if ((n.startDay ?? 0) <= first200.day + 1e-6) best = n;
        }
        anchorUid = best?.uid ?? null;
        const matchedAct = anchorUid ? rawActions.find((a) => a.ref === anchorUid) : null;
        anchorEvIdx = matchedAct?.eventIndex ?? 0;
        anchorFocusSeq = matchedAct?.focusSeq ?? null;
        anchorWeek = matchedAct?.week ?? 1;
      }
      ugMilestoneRecords.set(200, {
        floor: 200,
        achieved: true,
        reachedFloor: first200.reachedFloor,
        day: round2(first200.day),
        eventIndex: anchorEvIdx,
        atUid: anchorUid
      });
      rawActions.push({
        eventIndex: anchorEvIdx,
        subphase: 1,
        focusSeq: anchorFocusSeq,
        week: anchorWeek,
        day: round2(first200.day),
        kind: 'milestone',
        milestoneKind: 'ug',
        ref: 'ug_floor_200',
        floor: 200,
        reachedFloor: first200.reachedFloor,
        kpi: matchedBt
          ? (rawActions.find((a) => a.kind === 'ug_attempt' && a.ref === matchedBt.uid)?.kpi ?? currentKpiObj())
          : currentKpiObj()
      });
    }
  }

  // 防御检查：如有未与 elite_clear 合并的 unlock 事件，补发独立解锁战斗动作
  if (isV7 && pendingUnlockByFocus.size > 0) {
    for (const [fSeq, pending] of pendingUnlockByFocus.entries()) {
      const clearObj = clears.find((c) => c.id === pending.unlockFormId);
      rawActions.push({
        eventIndex: pending.eventIndex,
        subphase: 0,
        focusSeq: typeof fSeq === 'number' ? fSeq : null,
        week: 1,
        day: 0,
        kind: 'battle',
        ref: `unlock:${pending.unlockFormId}`,
        mode: 'zone',
        isUnlockBattle: true,
        unlockFormId: pending.unlockFormId,
        replacedCount: pending.replacedCount ?? 0,
        gemType: null,
        leagueCountAfter: curEliteLeagueCleared,
        kpi: clearObj?.after ? (trackLists.gem.find((x) => x.uid === clearObj.after)?.kpi ?? currentKpiObj()) : currentKpiObj()
      });
    }
    pendingUnlockByFocus.clear();
  }

  // 合并完成后再统一回标各节点对应的 eliteUses，避免拆碎相邻合并
  const allNodes = [
    ...trackLists.gem,
    ...trackLists.rainbow,
    ...trackLists.spicy,
    ...trackLists.dry,
    ...trackLists.exp
  ].sort((a, b) => a.order - b.order);

  const byUid = new Map(allNodes.map((n) => [n.uid, n]));
  for (const clear of clears) {
    const clearOrder = clear.after ? (byUid.get(clear.after)?.order ?? Infinity) : -1;
    for (const node of allNodes) {
      if (node.order > clearOrder) continue;
      if (node.track === 'exp') continue;
      const build = (clear.builds || []).find((m) => m.id === node.id);
      if (!build) continue;
      const trained =
        node.track === 'gem'
          ? build.r >= (node.fromRank + 1)
          : build.t >= Math.max(1, TASTE_PCT_LABELS.indexOf(node.toLabel));
      if (trained && !node.eliteUses.includes(clear.id)) {
        node.eliteUses.push(clear.id);
      }
    }
  }

  // 3. 紧凑空间列分配
  // v7 直接沿严格排序的全局行动流 actions[] 投影列号，数学保证零因果倒置：
  //   - actions[] 全局列号单调不减
  //   - 每条轨道内部列号严格递增，同一宝可梦 Lv.1→100 < 升阶/开味 < 喂味严格递增
  //   - 每次战斗/解锁/买槽/冲层/里程碑之前的养成均 <= 其列号，之后的养成严格 > 其列号
  let sortedActions = [];
  const openColById = new Map();
  let totalCols = 1;

  if (isV7) {
    sortedActions = rawActions
      .slice()
      .sort((a, b) => a.eventIndex - b.eventIndex || a.subphase - b.subphase)
      .map((act, idx) => ({ ...act, uid: `act_${idx + 1}`, seq: idx + 1 }));

    const lastColByTrack = { gem: 0, rainbow: 0, spicy: 0, dry: 0, exp: 0 };
    const lastColByMon = new Map();
    const unlockColByForm = new Map();
    let maxCol = 0;
    let minNextTrainCol = 1;
    let prevWasLevel = false;

    for (const act of sortedActions) {
      const isTraining = act.kind === 'level' || act.kind === 'rank' || act.kind === 'taste';
      if (isTraining) {
        const node = byUid.get(act.ref);
        if (!node) throw new Error(`Action ${act.uid} references unknown node ${act.ref}`);
        if (prevWasLevel && act.kind !== 'level') {
          minNextTrainCol = Math.max(minNextTrainCol, maxCol + 1);
        }
        let col = Math.max(
          minNextTrainCol,
          maxCol,
          lastColByTrack[node.track] + 1,
          (lastColByMon.get(node.id) ?? 0) + 1
        );
        if (gates.some((gate) => gate.id === node.id) && !routeStartingForms.includes(node.id)) {
          const uCol = unlockColByForm.get(node.id);
          if (uCol == null) throw new Error(`Training locked form ${node.id} before unlock at ${act.uid}`);
          col = Math.max(col, uCol + 1);
        }
        if (node.track === 'spicy' || node.track === 'dry') {
          const oCol = openColById.get(node.id);
          if (oCol == null) throw new Error(`Feeding taste before open for ${node.id} at ${act.uid}`);
          col = Math.max(col, oCol + 1);
        }
        node.col = col;
        act.col = col;
        lastColByTrack[node.track] = col;
        lastColByMon.set(node.id, col);
        if (node.track === 'rainbow') openColById.set(node.id, col);
        maxCol = Math.max(maxCol, col);
        prevWasLevel = act.kind === 'level';
      } else {
        act.col = maxCol;
        if (act.kind === 'battle' && act.isUnlockBattle && act.unlockFormId) {
          unlockColByForm.set(act.unlockFormId, maxCol);
        }
        // 非养成动作结束后推进下一次养成起点，保证战前 <= 战列 < 战后
        minNextTrainCol = Math.max(minNextTrainCol, maxCol + 1);
        prevWasLevel = false;
      }
    }

    // 紧缩完全无节点的空白列，同步更新 actions[] 与 openColById
    const usedCols = [...new Set(allNodes.map((n) => n.col))].sort((a, b) => a - b);
    const colRemap = new Map(usedCols.map((c, idx) => [c, idx + 1]));
    for (const n of allNodes) n.col = colRemap.get(n.col);
    for (const [id, c] of openColById.entries()) openColById.set(id, colRemap.get(c));
    for (const act of sortedActions) {
      if (act.col === 0) continue;
      if (colRemap.has(act.col)) {
        act.col = colRemap.get(act.col);
      } else {
        let best = 0;
        for (const c of usedCols) {
          if (c <= act.col) best = colRemap.get(c);
          else break;
        }
        act.col = best;
      }
    }
    totalCols = Math.max(1, ...allNodes.map((n) => n.col));
  } else {
    const gemCount = Math.max(1, trackLists.gem.length);
    const gemColAtDay = (day) => {
      let c = 1;
      for (let i = 0; i < trackLists.gem.length; i++) {
        if (trackLists.gem[i].startDay <= day + 1e-6) c = i + 1;
        else break;
      }
      return c;
    };

    const lastColByTrack = { gem: 0, rainbow: 0, spicy: 0, dry: 0, exp: 0 };
    let lastMilestoneCol = 0;

    for (const n of allNodes) {
      const approxCol = Math.max(1, Math.min(gemCount, gemColAtDay(n.startDay)));
      let col = Math.max(lastColByTrack[n.track] + 1, n.track === 'gem' ? lastColByTrack.gem + 1 : approxCol);
      if (n.milestones.length > 0 || n.clears.length > 0 || n.hasUgSlotMilestone || n.hasUgDepthMilestone) {
        col = Math.max(col, lastMilestoneCol + 1);
      }
      if (gates.some((gate) => gate.id === n.id) && !routeStartingForms.includes(n.id)) {
        const clear = clears.find((entry) => entry.id === n.id);
        if (!clear) throw Error(`Training locked form ${n.id}`);
        if (clear.after) col = Math.max(col, byUid.get(clear.after).col + 1);
      }
      if (n.track === 'spicy' || n.track === 'dry') {
        const openCol = openColById.get(n.id);
        if (openCol != null) col = Math.max(col, openCol + 1);
      }
      if (n.track === 'exp' && n.afterGemUid) {
        const gemCol = byUid.get(n.afterGemUid)?.col;
        if (gemCol != null) col = Math.max(col, gemCol + 1);
      }
      n.col = col;
      lastColByTrack[n.track] = col;
      if (n.track === 'rainbow') openColById.set(n.id, col);
      if (n.milestones.length > 0 || n.clears.length > 0 || n.hasUgSlotMilestone || n.hasUgDepthMilestone) lastMilestoneCol = col;
    }

    const usedCols = [...new Set(allNodes.map((n) => n.col))].sort((a, b) => a - b);
    const colRemap = new Map(usedCols.map((c, idx) => [c, idx + 1]));
    for (const n of allNodes) n.col = colRemap.get(n.col);
    for (const [id, c] of openColById.entries()) openColById.set(id, colRemap.get(c));
    totalCols = Math.max(1, ...allNodes.map((n) => n.col));
  }

  // 严格校验三大因果不变量
  for (const trKey of ['gem', 'rainbow', 'spicy', 'dry', 'exp']) {
    let prev = 0;
    for (const n of trackLists[trKey]) {
      if (n.col <= prev) throw Error(`Track ${trKey} non-monotonic col at ${n.uid}`);
      prev = n.col;
    }
  }
  for (const n of [...trackLists.spicy, ...trackLists.dry]) {
    const oc = openColById.get(n.id);
    if (oc == null || n.col <= oc) {
      throw new Error(`Invariant failed for ${n.nameZh}: feed col=${n.col}, open col=${oc}`);
    }
  }
  if (isV7) {
    // 校验每个非开局 Lv.1→100 节点严格排在同宠升阶/开味之前
    const expColById = new Map(trackLists.exp.map((n) => [n.id, n.col]));
    for (const n of [...trackLists.gem, ...trackLists.rainbow, ...trackLists.spicy, ...trackLists.dry]) {
      const ec = expColById.get(n.id);
      if (ec != null && n.col <= ec) {
        throw new Error(`Invariant failed for ${n.nameZh}: ${n.uid} col=${n.col} <= exp col=${ec}`);
      }
    }
  }

  // 里程碑索引
  const milestones = [];
  for (const n of allNodes) {
    for (const m of n.milestones) {
      milestones.push({
        number: m.number,
        uid: n.uid,
        track: n.track,
        col: n.col,
        triggerId: n.id,
        triggerNameZh: n.nameZh,
        triggerAction: m.action,
        triggerForm: m.triggerForm,
        bossId: m.bossId,
        bossNameZh: m.nameZh
      });
    }
  }

  // 4. 7 场精英解锁战与节点后副本阵容更新对照（Before → After）
  const gateEntries = gates
    .map((gate) => {
      const key = `${gate.foeId}/${gate.tier}`;
      const gInfo = gateData.gates?.[key];
      const cleared = clears.find((c) => c.id === gate.id);
      const isOpening = routeStartingForms.includes(gate.id) || Boolean(cleared?.opening);

      // v7 脱离 v6 的 10% growth-gates.json 侧车：未解锁形态显式标为 pending
      const recList = isV7 ? [] : (gInfo?.recommended || []);
      const backupList = isV7 ? [] : (gInfo?.lowRateBackups || []);
      let chosenOpt = null;
      if (cleared) {
        chosenOpt = {
          optionId: cleared.optionId,
          builds: cleared.builds,
          wins: cleared.wins,
          trials: cleared.trials,
          winRate: cleared.winRate
        };
      } else if (recList.length) {
        const refStates = isOpening ? new Map() : finalStates;
        chosenOpt = recList
          .slice()
          .sort((a, b) => optionGapScore(a.builds, refStates) - optionGapScore(b.builds, refStates) || b.wins - a.wins)[0];
      } else if (backupList.length) {
        chosenOpt = backupList[0];
      }

      const tierLabel = ['', 'I', 'II', 'III', 'IV'][gate.tier];
      const foe = byId.get(gate.foeId);
      const formInfo = byId.get(gate.id);

      const members = (chosenOpt?.builds || []).map((b) => {
        const cur = finalStates.get(b.id) || { r: 0, t: 0 };
        const monInfo = byId.get(b.id);
        const ready = isOpening || Boolean(cleared) || (cur.r >= b.r && cur.t >= b.t);
        const missingParts = [];
        if (!ready && cur.r < b.r) missingParts.push(`R${cur.r}→R${b.r}`);
        if (!ready && cur.t < b.t) {
          missingParts.push(cur.t === 0 ? `开味→${TASTE_PCT_LABELS[b.t]}` : `${TASTE_PCT_LABELS[cur.t]}→${TASTE_PCT_LABELS[b.t]}`);
        }
        return {
          id: b.id,
          nameZh: monInfo?.nameZh || String(b.id),
          curRank: cur.r,
          reqRank: b.r,
          curTastePct: TASTE_PCT_LABELS[cur.t],
          reqTastePct: TASTE_PCT_LABELS[b.t],
          pair: tastePair(b.id, byId),
          ready,
          missingText: missingParts.join(' · ')
        };
      });

      const wins = chosenOpt?.wins ?? 0;
      const trials = chosenOpt?.trials ?? ELITE_TRIALS;
      const winRate = Number(((100 * wins) / Math.max(1, trials)).toFixed(1));
      const pending = isV7 && !isOpening && !cleared;

      return {
        id: gate.id,
        foeId: gate.foeId,
        tier: gate.tier,
        prerequisiteFormId: gate.prereqId ?? null,
        nameZh: formInfo?.nameZh || String(gate.id),
        bossZh: `精英 ${tierLabel} ${foe.nameZh}`,
        bossEn: `Elite ${tierLabel} ${foe.nameEn}`,
        unlocked: isOpening || Boolean(cleared),
        pending,
        opening: isOpening,
        checkpointNumber: cleared?.number ?? null,
        afterUid: cleared?.after ?? null,
        optionId: chosenOpt?.optionId ?? null,
        wins,
        trials,
        winRate,
        isLowRateBackup: pending ? false : wins < minClearWins,
        readyCount: members.filter((m) => m.ready).length,
        totalMembers: members.length,
        members,
        lowRateBackups: backupList.map((opt) => ({
          optionId: opt.optionId,
          wins: opt.wins,
          trials: opt.trials,
          winRate: opt.winRate,
          costSummary: opt.costSummary,
          ids: opt.ids,
          builds: opt.builds.map((b) => ({ id: b.id, r: b.r, t: b.t }))
        })),
        squads: cleared?.squads ?? [],
        dungeonChanges: cleared?.squadChanges ?? []
      };
    })
    .sort(
      (left, right) =>
        Number(right.opening) - Number(left.opening) ||
        Number(right.unlocked) - Number(left.unlocked) ||
        (left.checkpointNumber ?? 999) - (right.checkpointNumber ?? 999) ||
        right.readyCount - left.readyCount ||
        left.tier - right.tier
    );

  // 5. 构造节点 0 前 Lv.100 必备名单（v6 严格以解耦 node0-v6.json 契约的 selectedRegularIds + freeLegendIds 为准，零依赖 snowball.json）
  const prereqModes = new Map();
  const addPrereq = (id, mode) => {
    if (!id) return;
    if (!prereqModes.has(id)) prereqModes.set(id, new Set());
    prereqModes.get(id).add(mode);
  };
  for (const u of ugDetails) for (const m of u.team) addPrereq(m.id, 'ug');
  for (const c of candyDetails) for (const m of c.team) addPrereq(m.id, 'candy');
  for (const b of blocDetails) for (const m of b.team) addPrereq(m.id, 'bloc');
  for (const g of gateEntries) {
    if (g.opening) {
      for (const m of g.members || []) addPrereq(m.id, 'open');
    }
  }
  const regularIds = [];
  const legendIds = [];
  const benchLegendIds = [];
  const modeOrder = ['ug', 'candy', 'bloc', 'open', 'tower'];
  const sortPrereq = (a, b) =>
    b.modes.length - a.modes.length ||
    (byId.get(b.id)?.bst || 0) - (byId.get(a.id)?.bst || 0) ||
    a.id - b.id;

  if (isV6 && Array.isArray(timeline.baseline?.selectedRegularIds) && Array.isArray(timeline.baseline?.freeLegendIds)) {
    for (const id of timeline.baseline.selectedRegularIds) {
      const p = byId.get(id);
      const mSet = prereqModes.get(id) ?? new Set(['tower']);
      regularIds.push({ id, nameZh: p?.nameZh || String(id), modes: modeOrder.filter((k) => mSet.has(k)) });
    }
    for (const id of timeline.baseline.freeLegendIds) {
      const p = byId.get(id);
      const mSet = prereqModes.get(id);
      if (mSet?.size) {
        legendIds.push({ id, nameZh: p?.nameZh || String(id), modes: modeOrder.filter((k) => mSet.has(k)) });
      } else {
        benchLegendIds.push({ id, nameZh: p?.nameZh || String(id) });
      }
    }
    regularIds.sort(sortPrereq);
    legendIds.sort(sortPrereq);
    benchLegendIds.sort((a, b) => (byId.get(b.id)?.bst || 0) - (byId.get(a.id)?.bst || 0) || a.id - b.id);
  } else {
    const snowball = JSON.parse(fs.readFileSync(SNOWBALL_PATH, 'utf8'));
    for (const [id, mSet] of prereqModes.entries()) {
      const p = byId.get(id);
      const isLeg = p?.catchKind === 'legend' || p?.cat === 'legendary' || p?.cat === 'mythical';
      const entry = {
        id,
        nameZh: p?.nameZh || String(id),
        modes: modeOrder.filter((k) => mSet.has(k))
      };
      if (isLeg) legendIds.push(entry);
      else regularIds.push(entry);
    }
    regularIds.sort(sortPrereq);
    legendIds.sort(sortPrereq);

    const activePrereqSet = new Set([...regularIds.map((x) => x.id), ...legendIds.map((x) => x.id)]);
    const benchLegendSeen = new Set();
    for (const st of snowball.mainSteps || []) {
      const id = st.foeId;
      if (!id || activePrereqSet.has(id) || benchLegendSeen.has(id)) continue;
      benchLegendSeen.add(id);
      const p = byId.get(id);
      benchLegendIds.push({ id, nameZh: p?.nameZh || String(id) });
    }
    benchLegendIds.sort((a, b) => (byId.get(b.id)?.bst || 0) - (byId.get(a.id)?.bst || 0) || a.id - b.id);
  }

  const prerequisites = {
    totalCount: regularIds.length + legendIds.length,
    regularCount: regularIds.length,
    legendCount: legendIds.length,
    benchLegendCount: benchLegendIds.length,
    regularIds,
    legendIds,
    benchLegendIds
  };

  // 6. 对战塔 80F / 150F / 200F 里程碑汇总
  const actionByRef = new Map(sortedActions.map((a) => [a.ref, a]));
  const lastWeek = (timeline.weeks || []).at(-1) || timeline.baseline;
  const towerMilestones = [80, 150, 200].map((fl) => {
    const openingAchieved = Boolean(timeline.baseline?.[`towerCleared${fl}`]);
    if (openingAchieved) {
      return {
        floor: fl,
        achieved: true,
        opening: true,
        atCol: 0,
        atUid: null,
        avgFloor: timeline.baseline.towerAvgFloor ?? fl,
        weeklyBp: timeline.baseline.towerWeeklyBp ?? 0,
        eggs: timeline.baseline.towerEggs ?? 1,
        boxCount: timeline.baseline.towerBoxCount ?? (prerequisites.totalCount + prerequisites.benchLegendCount)
      };
    }
    const rec = towerMilestoneRecords.get(fl);
    if (rec) {
      const node = rec.atUid ? byUid.get(rec.atUid) : null;
      const act = isV7 ? actionByRef.get(`tower_${fl}`) : null;
      return {
        floor: fl,
        achieved: true,
        opening: false,
        atCol: act?.col ?? node?.col ?? totalCols,
        atUid: rec.atUid,
        ...(act ? { actionUid: act.uid } : {}),
        avgFloor: rec.avgFloor,
        weeklyBp: rec.weeklyBp,
        eggs: rec.eggs,
        boxCount: rec.boxCount
      };
    }
    return {
      floor: fl,
      achieved: false,
      opening: false,
      atCol: null,
      atUid: null,
      avgFloor: lastWeek.towerAvgFloor ?? 0,
      weeklyBp: lastWeek.towerWeeklyBp ?? 0,
      eggs: lastWeek.towerEggs ?? 0,
      boxCount: lastWeek.towerBoxCount ?? (prerequisites.totalCount + prerequisites.benchLegendCount)
    };
  });

  // 7. 地下深层里程碑汇总（v7 含 150/200/350/500F，v5/v6 保持 350/500F）
  const ugMilestoneFloors = isV7 ? [150, 200, 350, 500] : [350, 500];
  const ugMilestones = ugMilestoneFloors.map((fl) => {
    const rec = ugMilestoneRecords.get(fl);
    if (rec) {
      const node = rec.atUid ? byUid.get(rec.atUid) : null;
      const act = isV7 ? actionByRef.get(`ug_floor_${fl}`) : null;
      return {
        floor: fl,
        achieved: true,
        atCol: act?.col ?? node?.col ?? totalCols,
        atUid: rec.atUid,
        ...(act ? { actionUid: act.uid } : {}),
        ...(rec.reachedFloor != null ? { reachedFloor: rec.reachedFloor } : {})
      };
    }
    return { floor: fl, achieved: false, atCol: null, atUid: null };
  });

  if (ugSlotMilestone) {
    const slotAct = isV7 ? actionByRef.get(`ug_slot_${ugSlotMilestone.slot}`) : null;
    ugSlotMilestone.atCol = slotAct?.col ?? (ugSlotMilestone.atUid ? (byUid.get(ugSlotMilestone.atUid)?.col ?? 0) : 0);
    if (slotAct) ugSlotMilestone.actionUid = slotAct.uid;
  }
  const mappedEliteClears = eliteClears.map((entry) => {
    const act = isV7 ? actionByRef.get(entry.key) : null;
    return {
      ...entry,
      col: act?.col ?? (entry.afterUid ? (byUid.get(entry.afterUid)?.col ?? 0) : 0),
      ...(act ? { actionUid: act.uid } : {})
    };
  });
  const mappedUgBreakthroughs = ugBreakthroughs.map((bt) => {
    const act = isV7 ? actionByRef.get(bt.uid) : null;
    return {
      ...bt,
      col: act?.col ?? (bt.afterUid ? (byUid.get(bt.afterUid)?.col ?? 0) : 0),
      ...(act ? { actionUid: act.uid } : {})
    };
  });

  const cleanNode = (n) => {
    const imp = n.impactDetails
      ? {
          ug: [...(n.impactDetails.ug || [])].sort((a, b) => Math.abs(b.deltaShardsDaily) - Math.abs(a.deltaShardsDaily)),
          bloc: [...(n.impactDetails.bloc || [])].sort(
            (a, b) =>
              Number(b.reachedR5) - Number(a.reachedR5) ||
              Math.abs((b.afterPct - b.beforePct)) - Math.abs((a.afterPct - a.beforePct)) ||
              Math.abs(b.deltaRbWeekly) - Math.abs(a.deltaRbWeekly)
          ),
          candy: [...(n.impactDetails.candy || [])].sort((a, b) => Math.abs(b.deltaXpDaily) - Math.abs(a.deltaXpDaily))
        }
      : null;
    return {
      uid: n.uid,
      track: n.track,
      seq: n.seq,
      col: n.col,
      id: n.id,
      nameZh: n.nameZh,
      main: n.main || null,
      pair: tastePair(n.id, byId),
      benefits: Object.entries(n.benefits || {})
        .filter(([, total]) => total > 0)
        .map(([mode]) => mode),
      impactTags: buildImpactTags(n, byId),
      ...(imp ? { impactDetails: imp } : {}),
      ...(n.forGate ? { forGate: n.forGate } : {}),
      ...(n.bundleKind ? { bundleKind: n.bundleKind } : {}),
      ...(n.backfill ? { backfill: true } : {}),
      ...(n.benchJointAction ? { benchJointAction: true } : {}),
      clears: n.clears,
      eliteUses: n.eliteUses,
      ...(n.eliteClearKeys?.length ? { eliteClearKeys: n.eliteClearKeys } : {}),
      fromLabel: n.fromLabel,
      toLabel: n.toLabel,
      ...(n.expKind ? { expKind: n.expKind } : {}),
      ...(n.afterGemUid ? { afterGemUid: n.afterGemUid } : {}),
      ...(n.targetRank != null ? { targetRank: n.targetRank } : {}),
      ...(n.rankLabel ? { rankLabel: n.rankLabel } : {}),
      ...(n.relevelCost ? { relevelCost: n.relevelCost } : {}),
      ...(n.expCostM != null ? { expCostM: n.expCostM } : {}),
      ...(n.rareCandies != null ? { rareCandies: n.rareCandies } : {}),
      milestones: n.milestones,
      kpi: n.kpi || null
    };
  };

  const ugTotalDailyShards = initTeams
    ? (isV7 ? baseUgRates.shardEquivalentDaily : Math.round(timeline.baseline.weeklyShards / 7))
    : baseline.ugTotalDailyShards;
  const candyAvgDailyXp = initTeams
    ? Math.round(timeline.baseline.weeklyXp / 7)
    : baseline.candyAvgDailyXp;
  const blocAvgDailyCubes = initTeams
    ? round1(timeline.baseline.weeklyCubesTotal / 7)
    : baseline.blocAvgDailyCubes;
  const blocAvgDailyRainbow = initTeams
    ? round2(timeline.baseline.dailyRates?.candyPerDay ?? (timeline.baseline.weeklyMysteryCandy / 7))
    : baseline.blocAvgDailyRainbow;
  const blocSteadyR5Count = initTeams
    ? timeline.baseline.r5BossesCount
    : baseline.blocSteadyR5Count;

  const baseKpiObj = {
    ugDailyShards: ugTotalDailyShards,
    ugDailyRealShards: isV7 ? baseUgRates.realShardsDaily : round1(timeline.baseline?.realShardsDaily ?? 197),
    ...(isV7 ? {
      ugSlots: baseUgSlots,
      ugDailyTripCap: baseUgRates.dailyTripCap,
      eliteZoneCleared: 0,
      eliteZoneTotal,
      eliteZoneGemClears: 0,
      eliteLeagueCleared: 0,
      eliteLeagueTotal,
      eliteGemsEarned: 0
    } : {}),
    candyDailyXp: candyAvgDailyXp,
    blocDailyCubes: blocAvgDailyCubes,
    blocDailyRainbow: blocAvgDailyRainbow,
    blocSteadyR5Count,
    towerAvgFloor: timeline.baseline?.towerAvgFloor ?? 0,
    towerWeeklyBp: timeline.baseline?.towerWeeklyBp ?? 0,
    towerEggs: timeline.baseline?.towerEggs ?? 0
  };

  // 8. 整理动态阶段三副本快照（保留开局、各事件推进与终态快照）
  const stageSnapshotMap = new Map();
  const baseStageSnap = formatStageSnapshot(timeline.baseline, baseUgSlots);
  if (baseStageSnap) stageSnapshotMap.set(0, { col: 0, eventIndex: -1, order: -1, ...baseStageSnap });
  for (const entry of rawSnapshots) {
    const col = entry.afterUid ? (byUid.get(entry.afterUid)?.col ?? 0) : 0;
    const prev = stageSnapshotMap.get(col);
    if (!prev || entry.eventIndex >= prev.eventIndex) {
      stageSnapshotMap.set(col, { col, eventIndex: entry.eventIndex, order: entry.order, ...entry.snap });
    }
  }
  for (const wk of timeline.weeks || []) {
    const formatted = formatStageSnapshot(wk, wk.ugSlots ?? curUgSlots);
    if (!formatted) continue;
    const wkEndDay = wk.week * 7 + 1e-6;
    let col = 0;
    let evIdx = 0;
    for (const a of sortedActions) {
      if ((a.day ?? 0) <= wkEndDay) {
        col = Math.max(col, a.col);
        evIdx = Math.max(evIdx, a.endEventIndex ?? a.eventIndex);
      }
    }
    if (!isV7) {
      for (const n of allNodes) {
        if (n.startDay <= wkEndDay) col = Math.max(col, n.col);
      }
    }
    const prev = stageSnapshotMap.get(col);
    if (!prev || evIdx >= (prev.eventIndex ?? -1)) {
      stageSnapshotMap.set(col, { col, eventIndex: evIdx, order: Number.MAX_SAFE_INTEGER - 1, ...formatted });
    }
  }
  const finalStageSnap = formatStageSnapshot(timeline.final || (timeline.weeks || []).at(-1), curUgSlots);
  const maxEventIndex = sortedActions.length ? Math.max(...sortedActions.map((a) => a.endEventIndex ?? a.eventIndex)) : 0;
  if (finalStageSnap) stageSnapshotMap.set(totalCols, { col: totalCols, eventIndex: maxEventIndex, order: Number.MAX_SAFE_INTEGER, ...finalStageSnap });
  const stageSnapshots = [...stageSnapshotMap.values()]
    .sort((a, b) => a.col - b.col || (a.eventIndex ?? -1) - (b.eventIndex ?? -1))
    .map(({ order: _order, ...rest }) => rest);

  // 9. v7 确定性目标推进章节（stages[]）+ 章内严格因果纵向执行步（steps[]）
  const SHORT_FORM_ZH = {
    64602: '焰白酋雷姆',
    64601: '暗黑酋雷姆',
    48701: '起源骑拉帝纳',
    64903: '火焰卡带',
    64901: '水流卡带',
    64902: '闪电卡带',
    64904: '冰冻卡带'
  };
  const SHORT_FORM_EN = {
    64602: 'White Kyurem',
    64601: 'Black Kyurem',
    48701: 'Origin Giratina',
    64903: 'Burn Drive',
    64901: 'Douse Drive',
    64902: 'Shock Drive',
    64904: 'Chill Drive'
  };
  const stages = [];
  if (isV7 && sortedActions.length > 0) {
    const eliteClearByKey = new Map(mappedEliteClears.map((ec) => [ec.key, ec]));
    const btByUid = new Map(mappedUgBreakthroughs.map((bt) => [bt.uid, bt]));
    let firstR5AnchorTagged = false;

    const groups = [];
    let curGrp = null;
    for (const act of sortedActions) {
      const fKey = act.focusSeq != null ? `f:${act.focusSeq}` : `e:${act.eventIndex}`;
      if (!curGrp || curGrp.fKey !== fKey) {
        curGrp = { fKey, focusSeq: act.focusSeq, actions: [], rawTrain: 0, battles: 0, anchors: [] };
        groups.push(curGrp);
      }
      curGrp.actions.push(act);
      if (act.kind === 'level') curGrp.rawTrain += 1;
      if (act.kind === 'rank' || act.kind === 'taste') curGrp.rawTrain += (act.rawCount || 1);
      if (act.kind === 'battle') curGrp.battles += 1;

      if (act.kind === 'battle' && act.isUnlockBattle && act.unlockFormId) {
        const info = byId.get(act.unlockFormId);
        curGrp.anchors.push({
          kind: 'unlock',
          formId: act.unlockFormId,
          nameZh: SHORT_FORM_ZH[act.unlockFormId] || info?.nameZh || String(act.unlockFormId),
          nameEn: SHORT_FORM_EN[act.unlockFormId] || info?.nameEn || String(act.unlockFormId)
        });
      }
      if (act.kind === 'ug_slot') {
        curGrp.anchors.push({ kind: 'ug_slot', slot: act.slot });
      }
      if (act.kind === 'milestone' && act.milestoneKind === 'ug' && [150, 200, 350, 500].includes(act.floor)) {
        curGrp.anchors.push({ kind: 'ug_floor', floor: act.floor, reachedFloor: act.reachedFloor ?? act.floor });
      }
      if (act.kind === 'milestone' && act.milestoneKind === 'bloc_r5' && [4, 8, 12, 16].includes(act.steadyR5Count)) {
        curGrp.anchors.push({ kind: 'bloc_r5', count: act.steadyR5Count, bossNameZh: act.nameZh });
      }
      if (act.kind === 'milestone' && act.milestoneKind === 'tower' && [80, 150, 200].includes(act.floor)) {
        curGrp.anchors.push({ kind: 'tower', floor: act.floor });
      }
      if (act.kind === 'rank' && act.toRank === 5 && !firstR5AnchorTagged) {
        firstR5AnchorTagged = true;
        const info = byId.get(act.id);
        curGrp.anchors.push({ kind: 'first_r5', id: act.id, nameZh: act.nameZh, nameEn: info?.nameEn || act.nameZh });
      }
      if (act.kind === 'battle' && act.mode === 'league' && act.leagueCountAfter === eliteLeagueTotal) {
        curGrp.anchors.push({ kind: 'league_all', count: eliteLeagueTotal });
      }
    }

    const rawSegments = [];
    let gi = 0;
    while (gi < groups.length) {
      const start = gi;
      let trainSum = 0;
      let hasAnchor = false;
      let end = gi;
      while (gi < groups.length) {
        const g = groups[gi];
        trainSum += g.rawTrain;
        if (g.anchors.length > 0) hasAnchor = true;
        end = gi;
        gi++;
        if (hasAnchor && trainSum >= 5) {
          while (gi < groups.length && groups[gi].rawTrain === 0 && groups[gi].anchors.length === 0) {
            end = gi;
            gi++;
          }
          let lookTrain = 0;
          let foundNextAnchor = false;
          for (let j = gi; j < groups.length; j++) {
            lookTrain += groups[j].rawTrain;
            if (groups[j].anchors.length > 0) { foundNextAnchor = true; break; }
          }
          if (foundNextAnchor && lookTrain <= 2) continue;
          break;
        }
      }
      rawSegments.push({ groups: groups.slice(start, end + 1), trainSum });
    }
    if (rawSegments.length > 1 && rawSegments[rawSegments.length - 1].trainSum < 5) {
      const tail = rawSegments.pop();
      rawSegments[rawSegments.length - 1].groups.push(...tail.groups);
      rawSegments[rawSegments.length - 1].trainSum += tail.trainSum;
    }

    const findSnapshotIdx = (maxEvIdx, exactFinal = false) => {
      if (exactFinal) return stageSnapshots.length - 1;
      let bestIdx = 0;
      for (let i = 0; i < stageSnapshots.length; i++) {
        if ((stageSnapshots[i].eventIndex ?? -1) <= maxEvIdx) bestIdx = i;
      }
      return bestIdx;
    };

    const composeStageTitle = (stageNo, stageActions, anchors, summary, hasPreBattle) => {
      const candidates = [];
      const firstEvOf = (pred) => {
        const hit = stageActions.find(pred);
        return hit ? hit.eventIndex : Number.MAX_SAFE_INTEGER;
      };
      if (stageNo === 1 && hasPreBattle) {
        candidates.push({ prio: 1, ei: -1, z: '裸 R0 首通起步', e: 'Bare-R0 Opener' });
      }
      if (anchors.some((a) => a.kind === 'ug_slot')) {
        candidates.push({ prio: 1, ei: firstEvOf((a) => a.kind === 'ug_slot'), z: '购入地下第 4 槽', e: 'Buy UG Slot 4' });
      }
      for (const ugA of anchors.filter((a) => a.kind === 'ug_floor')) {
        const ei = firstEvOf((a) => a.kind === 'milestone' && a.milestoneKind === 'ug' && a.floor === ugA.floor);
        candidates.push({
          prio: 2,
          ei,
          z: ugA.floor === 200 ? '冲破地下 200F' : `地下 ${ugA.floor}F`,
          e: ugA.floor === 200 ? 'Clear UG 200F' : `UG ${ugA.floor}F`
        });
      }
      const unlocks = anchors.filter((a) => a.kind === 'unlock');
      if (unlocks.length === 1) {
        const ei = firstEvOf((a) => a.kind === 'battle' && a.isUnlockBattle && a.unlockFormId === unlocks[0].formId);
        candidates.push({ prio: 1, ei, z: `解锁${unlocks[0].nameZh}`, e: `Unlock ${unlocks[0].nameEn}` });
      } else if (unlocks.length >= 2) {
        const ei = firstEvOf((a) => a.kind === 'battle' && a.isUnlockBattle);
        candidates.push({
          prio: 1,
          ei,
          z: `解锁${unlocks.map((u) => u.nameZh).join('与')}`,
          e: `Unlock ${unlocks.map((u) => u.nameEn).join(' & ')}`
        });
      }
      const leagueAll = anchors.find((a) => a.kind === 'league_all');
      if (leagueAll) {
        const ei = firstEvOf((a) => a.kind === 'battle' && a.mode === 'league' && a.leagueCountAfter === eliteLeagueTotal);
        candidates.push({
          prio: 1,
          ei,
          z: `精英联盟 ${leagueAll.count}/${eliteLeagueTotal} 全通`,
          e: `All ${leagueAll.count}/${eliteLeagueTotal} Elite Leagues`
        });
      }
      if (summary.r5Reached.length > 0) {
        const r5Id = summary.r5Reached[0];
        const mon = byId.get(r5Id);
        const nZh = SHORT_FORM_ZH[r5Id] || mon?.nameZh || String(r5Id);
        const nEn = SHORT_FORM_EN[r5Id] || mon?.nameEn || nZh;
        const ei = firstEvOf((a) => a.kind === 'rank' && a.toRank === 5 && a.id === r5Id);
        candidates.push({ prio: 2, ei, z: `${nZh} R5`, e: `${nEn} R5` });
      }
      if (summary.maxTasteReached.length > 0) {
        const mtId = summary.maxTasteReached[0];
        const mon = byId.get(mtId);
        const nZh = SHORT_FORM_ZH[mtId] || mon?.nameZh || String(mtId);
        const nEn = SHORT_FORM_EN[mtId] || mon?.nameEn || nZh;
        const ei = firstEvOf((a) => a.kind === 'taste' && a.toTasteLv === 5 && a.id === mtId);
        candidates.push({ prio: 3, ei, z: `${nZh}满味`, e: `${nEn} Max Taste` });
      }
      const blocAnc = anchors.find((a) => a.kind === 'bloc_r5');
      if (blocAnc) {
        const ei = firstEvOf((a) => a.kind === 'milestone' && a.milestoneKind === 'bloc_r5' && a.steadyR5Count === blocAnc.count);
        candidates.push({
          prio: 3,
          ei,
          z: `方块稳 5 阶 ${blocAnc.count}/${blocDetails.length}`,
          e: `${blocAnc.count}/${blocDetails.length} Steady R5`
        });
      }
      const towerAnc = anchors.find((a) => a.kind === 'tower');
      if (towerAnc) {
        const ei = firstEvOf((a) => a.kind === 'milestone' && a.milestoneKind === 'tower' && a.floor === towerAnc.floor);
        candidates.push({ prio: 4, ei, z: `对战塔 ${towerAnc.floor}F`, e: `Tower ${towerAnc.floor}F` });
      }
      // 先按优先级挑出最多 2~3 条核心锚点，再按章节内真实发生先后排序
      const maxParts = candidates.filter((c) => c.prio <= 2).length >= 3 ? 3 : 2;
      const picked = candidates
        .slice()
        .sort((a, b) => a.prio - b.prio || a.ei - b.ei)
        .slice(0, maxParts)
        .sort((a, b) => a.ei - b.ei);
      if (picked.length === 0) {
        picked.push({ z: `推进阶段 ${stageNo}`, e: `Chapter ${stageNo}` });
      }
      const zh = picked.map((p) => p.z);
      const en = picked.map((p) => p.e);
      return { titleZh: zh.join('，'), titleEn: en.length === 2 ? `${en[0]} & ${en[1]}` : en.join(', ') };
    };

    let prevAfterKpi = baseKpiObj;
    let prevSnapIdx = 0;

    for (let sIdx = 0; sIdx < rawSegments.length; sIdx++) {
      const seg = rawSegments[sIdx];
      const stageActions = seg.groups.flatMap((g) => g.actions);
      const anchors = seg.groups.flatMap((g) => g.anchors);
      const isLastStage = sIdx === rawSegments.length - 1;

      const startEventIndex = stageActions[0].eventIndex;
      const endEventIndex = Math.max(...stageActions.map((a) => a.endEventIndex ?? a.eventIndex));
      const startCol = Math.min(...stageActions.map((a) => a.col));
      const endCol = Math.max(...stageActions.map((a) => a.col));
      const weeks = stageActions.map((a) => a.week || 1);
      const weekRange = [Math.min(...weeks), Math.max(...weeks)];

      const gemTypeCounts = {};
      let battleCount = 0;
      let zoneClears = 0;
      let leagueClears = 0;
      let gemsEarned = 0;
      const unlocks = [];
      const ugFloorsHit = [];
      const towerFloorsHit = [];
      const r5Reached = [];
      const maxTasteReached = [];
      let ugSlotBought = false;
      let blocR5Gained = 0;
      let trainActions = 0;

      for (const a of stageActions) {
        if (a.kind === 'level' || a.kind === 'rank' || a.kind === 'taste') trainActions++;
        if (a.kind === 'rank' && a.toRank === 5 && !r5Reached.includes(a.id)) r5Reached.push(a.id);
        if (a.kind === 'taste' && a.toTasteLv === 5 && !maxTasteReached.includes(a.id)) maxTasteReached.push(a.id);
        if (a.kind === 'battle') {
          battleCount++;
          if (a.mode === 'league') leagueClears++;
          else zoneClears++;
          if (a.gemType) {
            gemsEarned++;
            gemTypeCounts[a.gemType] = (gemTypeCounts[a.gemType] || 0) + 1;
          }
          if (a.isUnlockBattle && a.unlockFormId) unlocks.push(a.unlockFormId);
        }
        if (a.kind === 'ug_slot') ugSlotBought = true;
        if (a.kind === 'milestone') {
          if (a.milestoneKind === 'ug') ugFloorsHit.push(a.floor);
          if (a.milestoneKind === 'tower') towerFloorsHit.push(a.floor);
          if (a.milestoneKind === 'bloc_r5') blocR5Gained++;
        }
      }

      // 构建章内严格按先后排列的纵向步骤 steps[]
      const steps = [];
      let seenTrainingInStage = false;
      let prevWasUnlock = false;

      const pushBattleIntoWave = (act) => {
        const ec = eliteClearByKey.get(act.ref);
        let cur = steps[steps.length - 1];
        if (!cur || cur.type !== 'battle_wave') {
          const phase = !seenTrainingInStage ? 'pre' : (prevWasUnlock ? 'post_unlock' : 'mid');
          cur = {
            type: 'battle_wave',
            phase,
            actionUids: [],
            clearKeys: [],
            zoneCount: 0,
            leagueCount: 0,
            gemsEarned: 0,
            gemTypeCounts: {},
            leagueCompleted25: false
          };
          steps.push(cur);
        }
        cur.actionUids.push(act.uid);
        cur.clearKeys.push(act.ref);
        if (act.mode === 'league') cur.leagueCount++;
        else cur.zoneCount++;
        if (ec?.gemType) {
          cur.gemsEarned++;
          cur.gemTypeCounts[ec.gemType] = (cur.gemTypeCounts[ec.gemType] || 0) + 1;
        }
        if (act.mode === 'league' && act.leagueCountAfter === eliteLeagueTotal) {
          cur.leagueCompleted25 = true;
        }
        prevWasUnlock = false;
      };

      const pushTrainingIntoWave = (act) => {
        let cur = steps[steps.length - 1];
        if (!cur || cur.type !== 'training_wave') {
          cur = {
            type: 'training_wave',
            actionUids: [],
            nodeUids: [],
            inlineMilestones: []
          };
          steps.push(cur);
        }
        cur.actionUids.push(act.uid);
        cur.nodeUids.push(act.ref);
        seenTrainingInStage = true;
        prevWasUnlock = false;
      };

      for (let ai = 0; ai < stageActions.length; ai++) {
        const act = stageActions[ai];
        if (act.kind === 'battle' && act.isUnlockBattle) {
          steps.push({
            type: 'unlock_battle',
            actionUids: [act.uid],
            clearKey: act.ref,
            formId: act.unlockFormId,
            replacedCount: act.replacedCount ?? 0,
            inlineMilestones: []
          });
          prevWasUnlock = true;
        } else if (act.kind === 'battle') {
          pushBattleIntoWave(act);
        } else if (act.kind === 'level' || act.kind === 'rank' || act.kind === 'taste') {
          pushTrainingIntoWave(act);
        } else if (act.kind === 'ug_slot') {
          steps.push({
            type: 'ug_action',
            subType: 'ug_slot',
            actionUids: [act.uid],
            slot: act.slot,
            fromSlots: act.fromSlots,
            fromTrips: act.fromTrips,
            toTrips: act.toTrips,
            realShardsSpent: act.realShardsSpent
          });
          prevWasUnlock = false;
        } else if (act.kind === 'ug_attempt') {
          const bt = btByUid.get(act.ref);
          const nextAct = stageActions[ai + 1];
          let achievedFloor = null;
          const uids = [act.uid];
          if (nextAct && nextAct.kind === 'milestone' && nextAct.milestoneKind === 'ug' && nextAct.eventIndex === act.eventIndex) {
            achievedFloor = nextAct.floor;
            uids.push(nextAct.uid);
            ai++; // 吸收紧随本次突破的 200F 达标里程碑
          }
          steps.push({
            type: 'ug_action',
            subType: 'ug_breakthrough',
            actionUids: uids,
            btUid: act.ref,
            target: act.target,
            theme: act.theme,
            start: act.start,
            reachedFloor: bt?.reachedFloor ?? act.reachedFloor ?? null,
            succeeded: Boolean(bt?.succeeded ?? act.succeeded),
            achievedFloor
          });
          prevWasUnlock = false;
        } else if (act.kind === 'milestone') {
          const prevStep = steps[steps.length - 1];
          if (act.milestoneKind === 'bloc_r5' && prevStep && (prevStep.type === 'training_wave' || prevStep.type === 'unlock_battle')) {
            prevStep.actionUids.push(act.uid);
            prevStep.inlineMilestones.push({
              kind: 'bloc_r5',
              bossId: act.bossId,
              nameZh: act.nameZh,
              steadyR5Count: act.steadyR5Count,
              afterNodeUid: prevStep.type === 'training_wave' ? prevStep.nodeUids[prevStep.nodeUids.length - 1] : null
            });
          } else {
            steps.push({
              type: 'milestone',
              milestoneKind: act.milestoneKind,
              actionUids: [act.uid],
              ref: act.ref,
              floor: act.floor ?? null,
              reachedFloor: act.reachedFloor ?? null,
              avgFloor: act.avgFloor ?? null,
              weeklyBp: act.weeklyBp ?? null,
              eggs: act.eggs ?? null,
              bossId: act.bossId ?? null,
              nameZh: act.nameZh ?? null,
              steadyR5Count: act.steadyR5Count ?? null
            });
          }
          prevWasUnlock = false;
        }
      }

      // 将位于章节最末尾且排在养成之后的普通 battle_wave 标为 post（战后扫荡）
      if (steps.length > 0 && steps[steps.length - 1].type === 'battle_wave' && steps[steps.length - 1].phase === 'mid') {
        steps[steps.length - 1].phase = 'post';
      }
      const numberedSteps = steps.map((st, idx) => ({ stepNo: idx + 1, ...st }));

      const hasPreBattle = numberedSteps[0]?.type === 'battle_wave' && numberedSteps[0].phase === 'pre';
      const summary = {
        trainActions,
        rawTrainEvents: seg.trainSum,
        battleCount,
        zoneClears,
        leagueClears,
        gemsEarned,
        gemTypeCounts,
        unlocks,
        ugSlotBought,
        ugFloorsHit,
        towerFloorsHit,
        blocR5Gained,
        r5Reached,
        maxTasteReached
      };
      const { titleZh, titleEn } = composeStageTitle(sIdx + 1, stageActions, anchors, summary, hasPreBattle);

      const beforeSnapshotIdx = sIdx === 0 ? 0 : prevSnapIdx;
      const afterSnapshotIdx = findSnapshotIdx(endEventIndex, isLastStage);
      const lastActKpi = isLastStage
        ? (lastActionRef?.kpi ?? stageActions[stageActions.length - 1].kpi ?? prevAfterKpi)
        : (stageActions[stageActions.length - 1].kpi ?? prevAfterKpi);
      // 同步终章累计精英首通数（避免终章末尾纯战斗步晚于 lastActionRef）
      const finalBattleCountKpi = stageActions[stageActions.length - 1].kpi || lastActKpi;
      const afterKpi = isLastStage
        ? {
            ...lastActKpi,
            eliteZoneCleared: finalBattleCountKpi.eliteZoneCleared,
            eliteZoneGemClears: finalBattleCountKpi.eliteZoneGemClears,
            eliteLeagueCleared: finalBattleCountKpi.eliteLeagueCleared,
            eliteGemsEarned: finalBattleCountKpi.eliteGemsEarned
          }
        : lastActKpi;

      stages.push({
        id: `stage_${sIdx + 1}`,
        number: sIdx + 1,
        titleZh,
        titleEn,
        startEventIndex,
        endEventIndex,
        startActionUid: stageActions[0].uid,
        endActionUid: stageActions[stageActions.length - 1].uid,
        startCol,
        endCol,
        weekRange,
        anchors,
        beforeSnapshotIdx,
        afterSnapshotIdx,
        beforeKpi: prevAfterKpi,
        afterKpi,
        summary,
        steps: numberedSteps
      });

      prevAfterKpi = afterKpi;
      prevSnapIdx = afterSnapshotIdx;
    }
  }

  const mappedRebalances = rebalances.map((r) => ({
    ...r,
    col: r.afterUid ? (byUid.get(r.afterUid)?.col ?? 0) : 0
  }));

  const co = timeline.baseline?.carryover || null;
  const leagueMeta = (leagueData.leagues || []).map((lg) => ({
    region: lg.region,
    regionZh: lg.regionZh,
    regionEn: lg.regionEn,
    battleCount: lg.battleCount,
    members: (lg.members || []).map((m) => ({
      leader: m.leader,
      type: m.type || null,
      champion: Boolean(m.champion)
    }))
  }));
  const openingPayload = isV7 ? {
    planId: 'node0-v7-0a',
    startingForms: routeStartingForms,
    boxCount: prerequisites.totalCount + prerequisites.benchLegendCount,
    regularCount: prerequisites.regularCount,
    legendCount: prerequisites.legendCount + prerequisites.benchLegendCount,
    ugSlots: baseUgSlots,
    dailyTripCap: ugDailyTripCap(baseUgSlots),
    ugSlot4Cost: co?.ugSlot4Cost ?? 1000,
    realShardBank: co?.realShardBank ?? 0,
    expBankM: round1((co?.expBank ?? 0) / 1e6),
    rareCandyBank: co?.rareCandyBank ?? 0,
    bpBank: co?.bpBank ?? 0,
    candyBank: co?.candyBank ?? 0,
    spicyBank: co?.spicyBank ?? 0,
    dryBank: co?.dryBank ?? 0,
    rawGeodes: co?.rawGeodes ?? [0, 0, 0, 0],
    itemizedExpCandies: co?.audit?.itemizedExpCandies ?? null
  } : null;
  const rawArceus = timeline.v7Meta?.arceusBranch || null;
  const arceusBranchPayload = isV7 && rawArceus ? {
    readOnly: true,
    catchRatePerWin: 0.01,
    note: rawArceus.note || '',
    latest: rawArceus.latest || null,
    history: rawArceus.history || []
  } : null;

  const cleanActions = sortedActions.map(({ kpi: _kpi, ...rest }) => rest);

  const payload = {
    schemaVersion: isV7 ? 7 : (isV6 ? 6 : 5),
    gameVersion: leagueData.gameVersion ? `v${String(leagueData.gameVersion).replace(/^v/i, '')}` : (gateData.gameVersion || 'v0.5.21'),
    generatedAt: new Date().toISOString(),
    v4Meta: timeline.v4Meta || null,
    v5Meta: {
      ugRule: timeline.assumptions?.ugRule || 'uid',
      bestUgFloor: timeline.bestUgFloor ?? 0,
      r5AllWeek: timeline.r5AllWeek ?? null,
      r5AllDay: timeline.r5AllDay ?? null,
      maxWeeks: timeline.assumptions?.maxWeeks ?? (timeline.weeks?.length || 16)
    },
    ...(isV6 ? {
      v6Meta: {
        tasteConfigVersion: timeline.v6Meta.tasteConfigVersion || TASTE_CONFIG_VERSION,
        ugRule: timeline.v6Meta.ugRule || timeline.assumptions?.ugRule || 'uid',
        discreteLedger: Boolean(timeline.v6Meta.discreteLedger),
        shopOfferModeled: Boolean(timeline.v6Meta.shopOfferModeled),
        fullCandidateScan: Boolean(timeline.v6Meta.fullCandidateScan),
        ugRebalanceEnabled: Boolean(timeline.v6Meta.ugRebalanceEnabled),
        ugRebalanceCount: timeline.v6Meta.ugRebalanceCount ?? 0,
        teamRebalanceEnabled: Boolean(timeline.v6Meta.teamRebalanceEnabled),
        teamRebalanceCount: mappedRebalances.filter((r) => r.track === 'team_rebalance').length,
        gemBackfillEnabled: Boolean(timeline.v6Meta.gemBackfillEnabled),
        backfillCount: timeline.v6Meta.backfillCount ?? 0,
        ugClaimCount: timeline.v6Meta.ugClaims?.length ?? 0,
        shopPurchaseCount: timeline.v6Meta.shopPurchases?.length ?? 0,
        towerWeeksCount: timeline.v6Meta.towerWeeksCount ?? 6,
        bestUgFloor: timeline.bestUgFloor ?? 0,
        r5AllWeek: timeline.r5AllWeek ?? null,
        r5AllDay: timeline.r5AllDay ?? null,
        maxWeeks: timeline.assumptions?.maxWeeks ?? (timeline.weeks?.length || 16),
        towerCertificate: timeline.v6Meta.towerCertificate ?? null,
        certificates: timeline.v6Meta.certificates && Object.keys(timeline.v6Meta.certificates).length ? timeline.v6Meta.certificates : null
      }
    } : {}),
    ...(isV7 ? {
      opening: openingPayload,
      v7Meta: {
        completedWeeks: timeline.weeks?.length ?? 0,
        maxWeeks: timeline.assumptions?.maxWeeks ?? (timeline.weeks?.length || 0),
        eliteThreshold: { trials: ELITE_TRIALS, minWins: ELITE_M7_MIN_WINS, minWinRatePct: 1 },
        flags: timeline.v7Flags || null,
        eliteSummary: timeline.v7Meta?.eliteSummary || null,
        focusCount: timeline.v7Meta?.focusCount ?? 0,
        missingFocusActions: timeline.v7Meta?.missingFocusActions ?? 0,
        leagueMeta
      },
      actions: cleanActions,
      stages,
      ugSlotMilestone,
      ugBreakthroughs: mappedUgBreakthroughs,
      eliteClears: mappedEliteClears,
      ...(arceusBranchPayload ? { arceusBranch: arceusBranchPayload } : {})
    } : {}),
    startingForms: routeStartingForms,
    prerequisites,
    clears,
    ...(isV6 ? { rebalances: mappedRebalances, stageSnapshots } : {}),
    tastePairs: Object.fromEntries(pokedex.filter((mon) => mon.tasteRec).map((mon) => [mon.id, tastePair(mon.id, byId)])),
    baseline: {
      ugTotalDailyShards,
      ugDailyRealShards: isV7 ? baseUgRates.realShardsDaily : round1(timeline.baseline?.realShardsDaily ?? 197),
      ...(isV7 ? {
        ugSlots: baseUgSlots,
        ugDailyTripCap: baseUgRates.dailyTripCap,
        ugFullCapacityDailyShards: baseUgRates.fullCapacityDaily,
        ugFullCapacityRealShardsDaily: baseUgRates.fullRealShardsDaily,
        eliteZoneCleared: 0,
        eliteZoneTotal,
        eliteZoneGemClears: 0,
        eliteLeagueCleared: 0,
        eliteLeagueTotal,
        eliteGemsEarned: 0
      } : {}),
      candyAvgDailyXp,
      candyDailyRareCandies: timeline.baseline?.candyDailyRareCandies ?? 25,
      blocAvgDailyCubes,
      blocAvgDailyRainbow,
      blocSteadyR5Count,
      blocTotalCount: blocDetails.length,
      towerAvgFloor: timeline.baseline?.towerAvgFloor ?? 0,
      towerWeeklyBp: timeline.baseline?.towerWeeklyBp ?? 0,
      towerEggs: timeline.baseline?.towerEggs ?? 0,
      towerCleared80: Boolean(timeline.baseline?.towerCleared80),
      towerCleared150: Boolean(timeline.baseline?.towerCleared150),
      towerCleared200: Boolean(timeline.baseline?.towerCleared200),
      ugDetails,
      candyDetails,
      blocDetails
    },
    grid: {
      totalCols,
      counts: {
        gem: trackLists.gem.length,
        rainbow: trackLists.rainbow.length,
        spicy: trackLists.spicy.length,
        dry: trackLists.dry.length,
        exp: trackLists.exp.length
      },
      tracks: {
        gem: trackLists.gem.map(cleanNode),
        rainbow: trackLists.rainbow.map(cleanNode),
        spicy: trackLists.spicy.map(cleanNode),
        dry: trackLists.dry.map(cleanNode),
        exp: trackLists.exp.map(cleanNode)
      },
      milestones,
      towerMilestones,
      ugMilestones
    },
    gates: gateEntries,
    eliteSprints: gateEntries
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2), 'utf8');
  console.log(
    `Generated growth-route.json (v${payload.schemaVersion}, ${payload.gameVersion}) -> totalCols=${totalCols}, actions=${cleanActions.length}, stages=${stages.length}, gem=${trackLists.gem.length}, rainbow=${trackLists.rainbow.length}, spicy=${trackLists.spicy.length}, dry=${trackLists.dry.length}, exp=${trackLists.exp.length}, prereq=${prerequisites.regularCount}reg+${prerequisites.legendCount}leg+${prerequisites.benchLegendCount}bench, milestones=${milestones.length}, clears=${clears.length}, eliteClears=${mappedEliteClears.length}, rebalances=${mappedRebalances.length}, snapshots=${stageSnapshots.length}, ugRule=${payload.v5Meta.ugRule}`
  );
}

main();
