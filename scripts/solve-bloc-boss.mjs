/**
 * 宝可方块首领（BLOC_BOSS）全 16 首领 10 人配队与全 16 首领通用队求解器
 * 使用固定对照种子调用原版 g.BlocBoss.plan(mons, bossObj, seed)：
 * - 仅保留两套独立优化方案：
 *   1. 终局顶配 R5：Lv.100、Rank 5、满单味 +20%、全员异色（含 v0.6.01 ELITE.CHROMA 传说与传说超级进化）+ 全 6 区满异色图鉴 +20%
 *   2. 裸 R0 方案：Lv.100、Rank 0、无异色（+0%）、无口味（+0%）
 * - 严守同族唯一、至多 1 只超级进化与 TEAM_APART 编队规则
 * 输出：site/docs/.vitepress/data/bloc-boss.json
 */

import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { hasUniqueTeamSpecies } from '../../sim/core/pools.mjs';
import {
  TASTE_CONFIG_VERSION,
  getTasteProfile,
  buildTasteObject
} from '../../sim/core/taste-config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(SITE_DIR, 'docs', '.vitepress', 'data');
const POKEDEX_PATH = path.join(DATA_DIR, 'pokedex-full.json');
const META_PATH = path.join(DATA_DIR, 'meta.json');
const OUT_PATH = path.join(DATA_DIR, 'bloc-boss.json');

const eng = await createEngine({ autoUpdate: false });
const g = eng.g;
g.Game.load();
// 预注册全 6 区非传说异色图鉴并预置固定槽位 UID，使终局顶配 R5 按原版 SHINY_DEX 生效满额 +20% 异色加成
for (const region of g.STORY.REGIONS || []) {
  if (!region?.dex) continue;
  for (const id of g.Game.shinyDexIds(region)) {
    g.Game.registerDex(id, true, region.key);
  }
}
for (let slot = 0; slot < (g.CONFIG.BLOC_BOSS?.TEAM ?? 10); slot++) {
  g.Game.S.mons.push({ uid: `bb_slot_${slot}`, id: 1, level: 100 });
}

// 加载图鉴条目并构建统一口味查询表（pokedex-full + DEX 兜底，经 taste-config.mjs 统一解析）
const pokedexEntryMap = new Map();
const pdData = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
for (const p of pdData.list || []) {
  pokedexEntryMap.set(p.id, p);
}
for (const d of Object.values(g.Game.DEX || {})) {
  if (d?.id && !pokedexEntryMap.has(d.id)) {
    pokedexEntryMap.set(d.id, { id: d.id, stats: d.stats });
  }
}
const siteMeta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
const typeZhMap = Object.fromEntries(Object.entries(siteMeta.types || {}).map(([k, v]) => [k, v.zh]));

// 读取官方中文招式翻译
const zhData = JSON.parse(fs.readFileSync(path.resolve(SITE_DIR, '..', 'data', 'raw', 'moves.json'), 'utf8'));
const moveZhByKey = new Map((zhData || []).map((m) => [m.key, m.nameZh || m.name]));

const TASTE_MAX = g.CONFIG?.TASTES?.MAX ?? 25;
export const LEGEND_SET = new Set();
export const ALL_CANDIDATES = [];
export const NON_LEG_CANDIDATES = [];

for (const d of Object.values(g.Game.DEX || {})) {
  if (!d?.id) continue;
  const base = g.FORMS?.baseOf?.(d.id) ?? d.id;
  if (base < 1 || base > 721) continue;
  if (base === 493 || d.id === 493 || Math.floor(d.id / 100) === 493) continue; // 排除世界 Boss 阿尔宙斯
  if (d.id >= 90000 || g.SPECIALS?.has?.(d.id) || d.isUnown || base === 201 || Math.floor(d.id / 100) === 201) continue;
  const isMega = Boolean(g.FORMS?.isMega?.(d.id));
  const evos = g.EVOLUTIONS?.[d.id];
  if (evos?.length && !d.legendary && !d.mythical && !isMega) continue;
  if (Boolean(g.Game.isLegend?.(d.id) ?? (d.legendary || d.mythical))) LEGEND_SET.add(d.id);
  else NON_LEG_CANDIDATES.push(d.id);
  ALL_CANDIDATES.push(d.id);
}

const CANDIDATE_SET = new Set(ALL_CANDIDATES);
const isMega = (id) => Boolean(g.FORMS?.isMega?.(id));
export const LEGEND_MEGA_SET = new Set(ALL_CANDIDATES.filter((id) => isMega(id) && LEGEND_SET.has(id)));
export const STORY_GIFT_MEGA_SET = new Set();
for (const chapter of g.STORY?.CHAPTERS || []) {
  for (const step of chapter.steps || []) {
    const itemLists = [
      step.gift?.items || [],
      step.reward?.items || [],
      ...Object.values(step.byStarter || {}).map((opt) => opt?.gift?.items || [])
    ];
    for (const items of itemLists) {
      for (const key of items) {
        const megaId = g.Mega?.byKey?.[key]?.mega;
        if (megaId && CANDIDATE_SET.has(megaId) && !LEGEND_SET.has(megaId)) {
          STORY_GIFT_MEGA_SET.add(megaId);
        }
      }
    }
  }
}
// 里程碑必给（R5 自动送：沙奈朵/暴飞龙/烈咬陆鲨；战斗塔 165F：巨金怪；饲育屋孵蛋：袋兽/差不多娃娃）
export const MILESTONE_MEGA_SET = new Set(
  [
    ...Object.values(g.Mega?.RANK_GEMS || {}),
    g.Mega?.TOWER_GEM?.key,
    'kangaskhanite',
    'audinite'
  ]
    .map((key) => g.Mega?.byKey?.[key]?.mega)
    .filter((megaId) => megaId && CANDIDATE_SET.has(megaId) && !LEGEND_SET.has(megaId))
);
export const GUARANTEED_NON_LEG_MEGA_SET = new Set([...STORY_GIFT_MEGA_SET, ...MILESTONE_MEGA_SET]);
export const FARMED_NON_LEG_MEGA_SET = new Set(
  ALL_CANDIDATES.filter((id) => isMega(id) && !LEGEND_SET.has(id) && !GUARANTEED_NON_LEG_MEGA_SET.has(id))
);
export const NO_LEG_MEGA_CANDIDATES = ALL_CANDIDATES.filter((id) => !LEGEND_MEGA_SET.has(id));
export const NO_FARMED_MEGA_CANDIDATES = ALL_CANDIDATES.filter((id) => !FARMED_NON_LEG_MEGA_SET.has(id));
export const NO_LEG_OR_FARMED_MEGA_CANDIDATES = ALL_CANDIDATES.filter(
  (id) => !LEGEND_MEGA_SET.has(id) && !FARMED_NON_LEG_MEGA_SET.has(id)
);
export const NON_LEG_NO_FARMED_MEGA_CANDIDATES = NON_LEG_CANDIDATES.filter((id) => !FARMED_NON_LEG_MEGA_SET.has(id));

const VARIANTS = [
  { key: 'nonLegendNoFarmedMega', pool: NON_LEG_NO_FARMED_MEGA_CANDIDATES, rules: { requireNonLegend: true, excludeFarmedMega: true }, narrower: [] },
  { key: 'nonLegend', pool: NON_LEG_CANDIDATES, rules: { requireNonLegend: true }, narrower: ['nonLegendNoFarmedMega'] },
  { key: 'legendNoLegendOrFarmedMega', pool: NO_LEG_OR_FARMED_MEGA_CANDIDATES, rules: { excludeLegendMega: true, excludeFarmedMega: true }, narrower: ['nonLegendNoFarmedMega'] },
  { key: 'legendNoLegendMega', pool: NO_LEG_MEGA_CANDIDATES, rules: { excludeLegendMega: true }, narrower: ['nonLegend', 'legendNoLegendOrFarmedMega'] },
  { key: 'legendNoFarmedMega', pool: NO_FARMED_MEGA_CANDIDATES, rules: { excludeFarmedMega: true }, narrower: ['legendNoLegendOrFarmedMega'] },
  { key: 'legend', pool: ALL_CANDIDATES, rules: {}, narrower: ['legendNoLegendMega', 'legendNoFarmedMega'] }
];

const STRICT_SUBSETS = VARIANTS.flatMap(({ key, pool }) => {
  const members = new Set(pool);
  return VARIANTS.filter((other) => other.pool.length < pool.length && other.pool.every((id) => members.has(id)))
    .map((other) => [other.key, key]);
});

// Audited R5 incumbent from the previous Mega exclusion policy.
const HISTORICAL_UNIVERSAL = {
  gameVersion: '0.6.01',
  build: 'c8699192f6',
  tasteConfigVersion: 'v6-451b9f1a63',
  ids: [382, 73831, 647, 643, 250, 409, 72001, 64601, 717, 103]
};
// v0.6.01 ELITE.CHROMA 已开放传说/幻兽与 8 只传说超级进化异色捕捉，仅排除 SPECIALS.noShiny
const canShine = (id) => !g.SPECIALS?.noShiny?.(id);

export const TIERS = [
  { key: 'r0', label: '裸 R0', shiny: false, taste: false, rank: 0, shinyBonusPct: 0 },
  { key: 'r5', label: '终局顶配 R5', shiny: true, taste: true, rank: 5, shinyBonusPct: 20 }
];
const TIER_BY_KEY = Object.fromEntries(TIERS.map((t) => [t.key, t]));

export function makeMonObj(id, tier, slotIdx) {
  const mon = g.Game.makeMon(id, 100, { shiny: tier.shiny && canShine(id) });
  mon.uid = `bb_slot_${slotIdx}`;
  mon.reg = 'kalos';
  mon.rank = tier.rank;
  if (tier.taste) {
    mon.taste = buildTasteObject(id, pokedexEntryMap, 5, { mode: 'bloc', maxValue: TASTE_MAX });
  } else {
    delete mon.taste;
  }
  mon.hp = g.Game.maxHp(mon);
  return mon;
}

export function canAddMon(picked, id) {
  if (!hasUniqueTeamSpecies(g, [...picked, id])) return false;
  const fam = g.Game.candyFamily?.(id) ?? id;
  for (const p of picked) {
    if ((g.Game.candyFamily?.(p) ?? p) === fam) return false;
  }
  for (const [a, blist] of g.CONFIG.TEAM_APART || []) {
    if ((id === a && picked.some((p) => blist.includes(p))) || (blist.includes(id) && picked.includes(a))) return false;
  }
  return true;
}

export function isValidBlocBossTeam(
  ids,
  { requireNonLegend = false, excludeLegendMega = false, excludeFarmedMega = false } = {}
) {
  if (!Array.isArray(ids) || ids.length !== g.CONFIG.BLOC_BOSS.TEAM) return false;
  for (const [slot, id] of ids.entries()) {
    if (
      !CANDIDATE_SET.has(id) ||
      (requireNonLegend && LEGEND_SET.has(id)) ||
      (excludeLegendMega && LEGEND_MEGA_SET.has(id)) ||
      (excludeFarmedMega && FARMED_NON_LEG_MEGA_SET.has(id)) ||
      !canAddMon(ids.slice(0, slot), id)
    ) {
      return false;
    }
  }
  return true;
}

function assertBlocBossTeam(ids, label, rules) {
  if (!isValidBlocBossTeam(ids, rules)) {
    throw new Error(`Invalid BlocBoss team (${label}): ${ids.join(', ')}`);
  }
}

const WEEKDAY_TASTES = ['atk', 'def', 'spa', 'spd', 'spe'];
const EVAL_DAYS = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
const WEEKEND_DAYS = ['2026-12-05', '2026-12-06'];
const SEARCH_WEEKDAYS = [0, 1, 2, 3, 4];
const SCREEN_WEEKDAYS = [0];
const QUICK_WEEKDAYS = [0, 4];
const FINAL_SEEDS = 10;
const WEEKEND_SCENARIO = EVAL_DAYS.length * FINAL_SEEDS;

function battleSeed(bossId, weekend, caseIdx, seedIdx) {
  const key = (bossId * 2 + Number(weekend)) * 64 + caseIdx * FINAL_SEEDS + seedIdx + 1;
  return Math.imul(key, 0x9e3779b1) >>> 0;
}

const BOSS_SCENARIOS = new Map(g.CONFIG.BLOC_BOSS.BOSSES.map((bossId) => [bossId, makeScenarios(bossId)]));

function makeScenarios(bossId) {
  return [false, true].flatMap((weekend) =>
    (weekend ? WEEKEND_DAYS : EVAL_DAYS).flatMap((day, caseIdx) => Array.from({ length: FINAL_SEEDS }, (_, seedIdx) => ({
      battle: { day, boss: bossId, taste: weekend ? 'all' : WEEKDAY_TASTES[caseIdx] },
      seed: battleSeed(bossId, weekend, caseIdx, seedIdx)
    }))));
}

function scenarioRunner(ids, bossId, tier, runs = []) {
  const scenarios = BOSS_SCENARIOS.get(bossId) ?? makeScenarios(bossId);
  let mons;
  return (index) => {
    if (!runs[index]) {
      mons ??= ids.map((id, slot) => makeMonObj(id, tier, slot));
      const { battle, seed } = scenarios[index];
      const { step, dmg, got, rb, dur, allKo } = g.BlocBoss.plan(mons, battle, seed);
      runs[index] = { step, dmg, got, rb, dur, allKo };
    }
    return runs[index];
  };
}

function evaluateBoss(run, weekend) {
  const start = weekend ? WEEKEND_SCENARIO : 0;
  const n = (weekend ? WEEKEND_DAYS : EVAL_DAYS).length * FINAL_SEEDS;

  let sumStep = 0;
  let sumDmg = 0;
  let sumGot = 0;
  let sumRb = 0;
  let sumDur = 0;
  let koRuns = 0;

  for (let i = start; i < start + n; i++) {
    const plan = run(i);
    sumStep += plan.step;
    sumDmg += plan.dmg;
    sumGot += plan.got;
    sumRb += plan.rb;
    sumDur += plan.dur;
    if (plan.allKo) koRuns++;
  }
  return {
    step: +(sumStep / n).toFixed(1),
    dmg: Math.round(sumDmg / n),
    got: +(sumGot / n).toFixed(1),
    rb: +(sumRb / n).toFixed(1),
    durSec: Math.round(sumDur / n),
    allKoRate: Math.round((koRuns / n) * 100)
  };
}

export function evalTeamOnBoss(ids, bossId, tier, mode = 'weekday') {
  return evaluateBoss(scenarioRunner(ids, bossId, tier), mode === 'weekend');
}

export function scoreTeamOnBoss(ids, bossId, tier = TIER_BY_KEY.r5) {
  return scoreFinalBoss(scenarioRunner(ids, bossId, tier));
}

function scoreFinalBoss(run) {
  const wd = evaluateBoss(run, false);
  const we = evaluateBoss(run, true);
  return (wd.step + we.step) * 1e7 + wd.dmg + we.dmg;
}

function scenarioCache(bossId, tier) {
  const byTeam = new Map();
  return (ids) => {
    const key = ids.join(',');
    if (!byTeam.has(key)) byTeam.set(key, []);
    return scenarioRunner(ids, bossId, tier, byTeam.get(key));
  };
}

function searchScenarios(weekdays, weekendDays, seeds) {
  const indices = (days, offset) => days.flatMap((day) =>
    Array.from({ length: seeds }, (_, seed) => offset + day * FINAL_SEEDS + seed));
  return [indices(weekdays, 0), indices(weekendDays, WEEKEND_SCENARIO)];
}

function scoreSearchBoss(run, scenarios, stepWeight, damageWeight) {
  const mean = (indices) => {
    let sum = 0;
    for (const index of indices) {
      const { step, dmg } = run(index);
      sum += step * stepWeight + dmg * damageWeight;
    }
    return sum / indices.length;
  };
  return mean(scenarios[0]) + mean(scenarios[1]);
}

// 单卡预评分（用 10 只复制品跑原版 BlocBoss.plan 衡量单只真实 DPS × 生存贡献）
export function rankCandidatesForBoss(bossId, pool, tier) {
  const rows = [];
  for (const id of pool) {
    const mons = Array.from({ length: 10 }, (_, i) => makeMonObj(id, tier, i));
    const p1 = g.BlocBoss.plan(mons, { day: EVAL_DAYS[0], boss: bossId, taste: 'atk' }, battleSeed(bossId, false, 0, 0));
    const p2 = g.BlocBoss.plan(mons, { day: WEEKEND_DAYS[0], boss: bossId, taste: 'all' }, battleSeed(bossId, true, 0, 0));
    const score = (p1.dmg + p2.dmg) / 2 + (p1.step + p2.step) * 50000;
    rows.push({ id, score, soloDmg: Math.round((p1.dmg + p2.dmg) / 2) });
  }
  rows.sort((a, b) => b.score - a.score || a.id - b.id);
  return rows;
}

function cachedScorer(scoreBatch) {
  const cache = new Map();
  return async (teams) => {
    const missing = new Map();
    for (const team of teams) {
      const key = team.join(',');
      if (!cache.has(key)) missing.set(key, team);
    }
    if (missing.size) {
      const scores = await scoreBatch([...missing.values()]);
      let i = 0;
      for (const key of missing.keys()) cache.set(key, scores[i++]);
    }
    return teams.map((team) => cache.get(team.join(',')));
  };
}

async function pickBest(teams, score) {
  const scores = await score(teams);
  let best = 0;
  for (let i = 1; i < teams.length; i++) {
    if (scores[i] > scores[best]) best = i;
  }
  return teams[best];
}

async function bestCandidates(teams, score, limit) {
  const scores = await score(teams);
  return teams.map((team, index) => ({ team, score: scores[index], key: team.join(',') }))
    .sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : Number(a.key > b.key)))
    .slice(0, limit)
    .map(({ team }) => team);
}

function uniqueTeams(teams) {
  return [...new Map(teams.map((team) => [team.join(','), team])).values()];
}

function canonicalOrder(ids, scoreById) {
  return [...ids].sort((a, b) => scoreById.get(b) - scoreById.get(a) || a - b);
}

async function optimizeTeam(fullOrdered, candidates, scoreById, score, {
  startOrdered = fullOrdered, protectedSeeds = [], universal = false
} = {}) {
  const teamSize = g.CONFIG.BLOC_BOSS.TEAM;
  const megas = [...new Set(fullOrdered.filter(isMega))].slice(0, 10);
  const nonMegas = startOrdered.filter((id) => !isMega(id));
  const shortlist = fullOrdered.slice(0, 80);
  const shortlistNonMegas = shortlist.filter((id) => !isMega(id));
  const quick = cachedScorer(score.quick);
  const detailed = cachedScorer(score.detailed);
  const screeners = score.screen.map(cachedScorer);
  const finalScore = score.final;

  function memberChoices(team, slot, pool, limit) {
    const others = team.filter((_, i) => i !== slot);
    const choices = [];
    for (const id of pool) {
      if (id === team[slot] || !canAddMon(others, id)) continue;
      const next = [...team];
      next[slot] = id;
      choices.push(canonicalOrder(next, scoreById));
      if (choices.length === limit) break;
    }
    return choices;
  }

  async function improveMembers(team) {
    for (const member of [...team].reverse()) {
      const slot = team.indexOf(member);
      const choices = memberChoices(team, slot, candidates, universal ? 16 : 24);
      const screened = choices.length > 16
        ? await bestCandidates(choices, screeners[slot % screeners.length], 16)
        : choices;
      const top = await bestCandidates(screened, quick, 8);
      team = await pickBest([team, ...top], detailed);
    }
    return team;
  }

  function megaTransitions(team) {
    const megaSlot = team.findIndex(isMega);
    const oldBase = megaSlot === -1 ? null : g.FORMS.baseOf(team[megaSlot]);
    const refills = fullOrdered.filter((id) => !isMega(id) && !team.includes(id)).slice(0, 10);
    if (fullOrdered.includes(oldBase) && !refills.includes(oldBase)) refills.unshift(oldBase);
    const transitions = [];
    const replacePair = (i, j, id, other) => {
      const next = [...team];
      next[i] = id;
      next[j] = other;
      transitions.push(canonicalOrder(next, scoreById));
    };

    if (megaSlot === -1) {
      for (const mega of megas) {
        const family = g.Game.candyFamily?.(mega) ?? mega;
        const conflict = team.findIndex((id) =>
          g.FORMS.baseOf(id) === g.FORMS.baseOf(mega) || (g.Game.candyFamily?.(id) ?? id) === family);
        if (conflict === -1) {
          for (let slot = 0; slot < teamSize; slot++) {
            transitions.push(...memberChoices(team, slot, [mega], 1));
          }
          continue;
        }
        transitions.push(...memberChoices(team, conflict, [mega], 1));
      }
      return transitions;
    }

    // Include direct Mega removal and legal two-member changes.
    transitions.push(...memberChoices(team, megaSlot, refills, refills.length));
    for (let slot = 0; slot < teamSize; slot++) {
      if (slot === megaSlot) continue;
      const others = team.filter((_, i) => i !== megaSlot && i !== slot);
      for (const first of [...megas, ...refills]) {
        if (!canAddMon(others, first)) continue;
        const withFirst = [...others, first];
        for (const second of [team[slot], ...refills]) {
          if (!canAddMon(withFirst, second)) continue;
          replacePair(megaSlot, slot, first, second);
        }
      }
    }
    return transitions;
  }

  // Greedy branches start with a different Mega, or without a Mega.
  const greedyStarts = [];
  for (const mega of [undefined, ...megas]) {
    const team = mega === undefined ? [] : [mega];
    for (const id of nonMegas) {
      if (team.length === teamSize) break;
      if (canAddMon(team, id)) team.push(id);
    }
    if (team.length === teamSize) greedyStarts.push(canonicalOrder(team, scoreById));
  }

  // Keep the original starts as well as the screened member variants.
  let tunedStarts = uniqueTeams([...greedyStarts, ...protectedSeeds]);
  for (let slot = teamSize - 1; slot >= 0; slot--) {
    const groups = tunedStarts.map((team) => [
      team,
      ...(isMega(team[slot]) ? [] : memberChoices(team, slot, shortlistNonMegas, 2))
    ]);
    const scores = await screeners[slot % screeners.length](groups.flat());
    let offset = 0;
    tunedStarts = groups.map((group) => {
      let best = offset;
      for (let i = offset + 1; i < offset + group.length; i++) {
        if (scores[i] > scores[best]) best = i;
      }
      const winner = group[best - offset];
      offset += group.length;
      return winner;
    });
    tunedStarts = uniqueTeams(tunedStarts);
  }

  const starts = uniqueTeams([...greedyStarts, ...tunedStarts, ...protectedSeeds]);
  if (!starts.length) throw new Error(`Cannot fill a legal ${teamSize}-mon BlocBoss team`);
  const rankedStarts = await bestCandidates(starts, detailed, starts.length);
  const finalists = rankedStarts.slice(0, 8);
  const bestByMega = new Map();
  for (const team of rankedStarts) {
    const mega = team.find(isMega);
    if (!bestByMega.has(mega)) bestByMega.set(mega, team);
  }
  const beam = [...bestByMega.values()].slice(0, universal ? 2 : 4);
  if (protectedSeeds.length) beam.push(await pickBest(protectedSeeds, detailed));

  const developed = [];
  for (const team of uniqueTeams(beam)) developed.push(await improveMembers(team));
  finalists.push(...developed);

  // Try changes from a Mega branch and a no-Mega branch when available.
  const branchTeams = uniqueTeams([...beam, ...developed, ...bestByMega.values()]);
  const transitionStarts = await bestCandidates(branchTeams, detailed, branchTeams.length);
  for (const hasMega of [true, false]) {
    const start = transitionStarts.find((team) => team.some(isMega) === hasMega);
    if (!start) continue;
    const transitions = uniqueTeams(megaTransitions(start));
    const screened = await bestCandidates(transitions, screeners[0], 16);
    const promising = await bestCandidates(screened, quick, 8);
    finalists.push(...await bestCandidates(promising, detailed, 4));
  }

  const archive = uniqueTeams([...finalists, ...protectedSeeds]);
  const exactFinalists = await bestCandidates(archive, finalScore, 3);
  const polished = [];
  if (!universal) {
    for (const team of exactFinalists) {
      const neighbors = uniqueTeams(team.flatMap((_, slot) => memberChoices(team, slot, shortlist, 4)));
      const promising = await bestCandidates(neighbors, detailed, 6);
      polished.push(...promising);
    }
  }
  const finalArchive = uniqueTeams([...archive, ...polished]);
  return bestCandidates(finalArchive, finalScore, finalArchive.length);
}


function teamOutput(ids, tiers, tier = TIER_BY_KEY.r5) {
  return {
    ids,
    namesZh: ids.map((id) => eng.getMonName(id)),
    flavors: ids.map((id) => getTasteProfile(id, pokedexEntryMap, { mode: 'bloc' }).flavorZh),
    tasteProfiles: ids.map((id) => {
      const p = getTasteProfile(id, pokedexEntryMap, { mode: 'bloc' });
      return { boost: p.boost, penalty: p.penalty, cubesFed: p.cubesFed, flavorZh: p.flavorZh, hateZh: p.hateZh };
    }),
    isLegendFlags: ids.map((id) => LEGEND_SET.has(id)),
    shinyFlags: ids.map((id) => Boolean(tier.shiny && canShine(id))),
    tiers
  };
}

function packDualPlanTeam(r5Team, r0Team) {
  return {
    ...r5Team,
    tiers: {
      r0: r0Team.tiers.r0,
      r5: r5Team.tiers.r5
    },
    plans: {
      r0: r0Team,
      r5: r5Team
    }
  };
}

function bossScorers(runForTeam) {
  const batch = (scenarios) => (teams) =>
    teams.map((ids) => scoreSearchBoss(runForTeam(ids), scenarios, 1e7, 1));
  return {
    screen: [batch(searchScenarios(SCREEN_WEEKDAYS, [0], 1))],
    quick: batch(searchScenarios(QUICK_WEEKDAYS, [0], 2)),
    detailed: batch(searchScenarios(SEARCH_WEEKDAYS, [0, 1], 2)),
    final: cachedScorer((teams) => teams.map((ids) => scoreFinalBoss(runForTeam(ids))))
  };
}

function bossTeamOutput(team, caches, tier) {
  const tiers = Object.fromEntries(TIERS.map(({ key }) => {
    const run = caches[key](team);
    return [key, { weekday: evaluateBoss(run, false), weekend: evaluateBoss(run, true) }];
  }));
  return teamOutput(team, tiers, tier);
}

function bossRanking(bossId, tier, ranked = []) {
  const scoreById = new Map(ranked.map(({ id, score }) => [id, score]));
  const missing = ALL_CANDIDATES.filter((id) => !scoreById.has(id));
  for (const { id, score } of rankCandidatesForBoss(bossId, missing, tier)) scoreById.set(id, score);
  return scoreById;
}

export async function solveBestTeam10(bossId, pool, tier = TIER_BY_KEY.r5, ranked) {
  const scoreById = bossRanking(bossId, tier, ranked);
  const ordered = canonicalOrder(pool, scoreById);
  const caches = Object.fromEntries(TIERS.map((t) => [t.key, scenarioCache(bossId, t.key === tier.key ? tier : t)]));
  const [team] = await optimizeTeam(ordered, ordered, scoreById, bossScorers(caches[tier.key]));
  return bossTeamOutput(team, caches, tier);
}

function calcWeaknesses(types) {
  const weak4x = [];
  const weak2x = [];
  for (const atkType of Object.keys(g.TYPE_CHART || {})) {
    let eff = 1;
    for (const defType of types) eff *= g.TYPE_CHART[atkType]?.[defType] ?? 1;
    if (eff >= 4) weak4x.push(typeZhMap[atkType] || atkType);
    else if (eff >= 2) weak2x.push(typeZhMap[atkType] || atkType);
  }
  return { weak4x, weak2x };
}

// Combine the closed boss lineups with the solo rankings across all bosses.
async function buildUniversalTeam(freqMap, pool, prescores, score, protectedSeeds) {
  const fullOrdered = canonicalOrder(pool, prescores);
  const poolSet = new Set(pool);
  const frequencyOrdered = [...freqMap.entries()]
    .filter(([id]) => poolSet.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
  const candidates = [...new Set([...frequencyOrdered, ...fullOrdered.slice(0, 120), ...fullOrdered.filter(isMega)])];
  const startOrdered = [...new Set([...candidates, ...fullOrdered])];
  return optimizeTeam(fullOrdered, candidates, prescores, score, { startOrdered, protectedSeeds, universal: true });
}

function universalTeamOutput(team, bossIds, tier) {
  const tiers = {};
  for (const t of TIERS) {
    let wdStep = 0, wdGot = 0, wdRb = 0, wdMinStep = 99;
    let weStep = 0, weGot = 0, weRb = 0, weMinStep = 99;
    for (const bid of bossIds) {
      const wd = evalTeamOnBoss(team, bid, t, 'weekday');
      const we = evalTeamOnBoss(team, bid, t, 'weekend');
      wdStep += wd.step; wdGot += wd.got; wdRb += wd.rb;
      if (wd.step < wdMinStep) wdMinStep = wd.step;
      weStep += we.step; weGot += we.got; weRb += we.rb;
      if (we.step < weMinStep) weMinStep = we.step;
    }
    const n = bossIds.length;
    tiers[t.key] = {
      weekday: { avgStep: +(wdStep / n).toFixed(1), minStep: wdMinStep, avgGot: +(wdGot / n).toFixed(1), avgRb: +(wdRb / n).toFixed(1) },
      weekend: { avgStep: +(weStep / n).toFixed(1), minStep: weMinStep, avgGot: +(weGot / n).toFixed(1), avgRb: +(weRb / n).toFixed(1) }
    };
  }
  return teamOutput(team, tiers, tier);
}

function readPriorData() {
  if (!fs.existsSync(OUT_PATH)) return null;
  const data = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
  return matchesScoringProfile(data) ? data : null;
}

function matchesScoringProfile(data) {
  return (
    data.gameVersion === (g.CONFIG?.VERSION || siteMeta.gameVersion) &&
    data.build === (eng.manifest?.build || siteMeta.build) &&
    data.tasteConfigVersion === TASTE_CONFIG_VERSION
  );
}

async function solveVariants(solve, scoreById, finalScore, priorSeeds) {
  const incumbents = {};
  const archive = [];
  for (const variant of VARIANTS) {
    const inherited = variant.narrower.map((key) => incumbents[key]);
    const historical = priorSeeds(variant)
      .filter((ids) => isValidBlocBossTeam(ids, variant.rules))
      .map((ids) => canonicalOrder(ids, scoreById));
    const protectedSeeds = uniqueTeams([...inherited, ...historical]);
    const candidates = await solve(variant, protectedSeeds);
    incumbents[variant.key] = candidates[0];
    archive.push(...candidates, ...historical);
  }

  // Every pool chooses from the same total order, including on tied scores.
  const teams = uniqueTeams(archive);
  const ranked = await bestCandidates(teams, finalScore, teams.length);
  return Object.fromEntries(VARIANTS.map(({ key, rules }) => [
    key, ranked.find((team) => isValidBlocBossTeam(team, rules))
  ]));
}

async function assertVariants(winners, finalScore, label) {
  for (const { key, rules } of VARIANTS) {
    assertBlocBossTeam(winners[key], `${label} ${key}`, rules);
  }
  if (STRICT_SUBSETS.length !== 12) {
    throw new Error(`Expected 12 strict BlocBoss subset pairs, got ${STRICT_SUBSETS.length}`);
  }
  const values = await finalScore(VARIANTS.map(({ key }) => winners[key]));
  const scores = Object.fromEntries(VARIANTS.map(({ key }, i) => [key, values[i]]));
  const rulesByKey = Object.fromEntries(VARIANTS.map(({ key, rules }) => [key, rules]));
  for (const [narrower, wider] of STRICT_SUBSETS) {
    const narrowScore = scores[narrower];
    const wideScore = scores[wider];
    if (!(wideScore >= narrowScore)) {
      throw new Error(`BlocBoss score inversion (${label}): ${wider} ${wideScore} < ${narrower} ${narrowScore}`);
    }
    if (isValidBlocBossTeam(winners[wider], rulesByKey[narrower]) &&
        winners[wider].join(',') !== winners[narrower].join(',')) {
      throw new Error(`BlocBoss downward legality identity failed (${label}): ${wider} != ${narrower}`);
    }
  }
}

export async function solveBoss(bossId, priorBoss = readPriorData()?.bosses.find((boss) => boss.bossId === bossId)) {
  const caches = Object.fromEntries(TIERS.map((tier) => [tier.key, scenarioCache(bossId, tier)]));
  const ranked = {};
  const plans = {};
  for (const tier of TIERS) {
    ranked[tier.key] = rankCandidatesForBoss(bossId, ALL_CANDIDATES, tier);
    const scoreById = new Map(ranked[tier.key].map(({ id, score }) => [id, score]));
    const score = bossScorers(caches[tier.key]);
    plans[tier.key] = await solveVariants(
      ({ pool }, protectedSeeds) => {
        const allowed = new Set(pool);
        const ordered = ranked[tier.key].map(({ id }) => id).filter((id) => allowed.has(id));
        return optimizeTeam(ordered, ordered, scoreById, score, { protectedSeeds });
      },
      scoreById,
      score.final,
      ({ key }) => [priorBoss?.[`${key}Team`]?.plans?.[tier.key]?.ids]
    );
    await assertVariants(plans[tier.key], score.final, `boss ${bossId} ${tier.key}`);
  }

  const result = { rankedR5: ranked.r5, rankedR0: ranked.r0 };
  for (const { key } of VARIANTS) {
    result[`${key}Team`] = packDualPlanTeam(
      bossTeamOutput(plans.r5[key], caches, TIER_BY_KEY.r5),
      bossTeamOutput(plans.r0[key], caches, TIER_BY_KEY.r0)
    );
  }
  return result;
}

const universalCaches = new Map();

export function scoreUniversalTeams(teams, weekdays, bossIds = g.CONFIG.BLOC_BOSS.BOSSES, tierKey = 'r5') {
  const tier = TIER_BY_KEY[tierKey];
  const activeBosses = g.CONFIG.BLOC_BOSS.BOSSES.filter((id) => bossIds.includes(id));
  const scenarios = weekdays && searchScenarios(weekdays, [0], 1);
  return teams.map((ids) => {
    let score = 0;
    for (const bossId of activeBosses) {
      const key = `${tierKey}:${bossId}`;
      if (!universalCaches.has(key)) universalCaches.set(key, scenarioCache(bossId, tier));
      const run = universalCaches.get(key)(ids);
      if (scenarios) {
        score += scoreSearchBoss(run, scenarios, 1e6, 0.01);
      } else {
        const wd = evaluateBoss(run, false);
        const we = evaluateBoss(run, true);
        score += (wd.step + we.step) * 1e6 + (wd.dmg + we.dmg) / 100;
      }
    }
    return score;
  });
}

function universalScorers(workers, bossIds, tierKey) {
  const batch = (weekdays, selectedBossIds = bossIds) => async (teams) => {
    const groups = workers.map(() => []);
    for (const [index, team] of teams.entries()) {
      // Keep each ordered lineup on the same worker through every scoring stage.
      let hash = 0;
      for (const id of team) hash = Math.imul(hash ^ id, 16777619);
      groups[(hash >>> 0) % workers.length].push({ index, team });
    }
    const scores = new Array(teams.length);
    await Promise.all(groups.map(async (group, i) => {
      if (!group.length) return;
      const values = await workers[i].run({
        type: 'scores', teams: group.map(({ team }) => team), weekdays, bossIds: selectedBossIds, tierKey
      });
      group.forEach(({ index }, j) => { scores[index] = values[j]; });
    }));
    return scores;
  };
  return {
    screen: [0, 1, 2, 3].map((group) => batch(QUICK_WEEKDAYS, bossIds.filter((_, i) => i % 4 === group))),
    quick: batch(QUICK_WEEKDAYS),
    detailed: batch(SEARCH_WEEKDAYS),
    final: cachedScorer(batch(null))
  };
}

function startSolveWorker() {
  const worker = new Worker(new URL(import.meta.url), { workerData: 'bloc-boss-solver', execArgv: [] });
  let active;
  let failure;
  worker.on('message', ({ result, error }) => {
    const job = active;
    active = undefined;
    if (error) job.reject(error);
    else job.resolve(result);
  });
  const fail = (error) => {
    failure = error;
    active?.reject(error);
    active = undefined;
  };
  worker.on('error', fail);
  worker.on('exit', (code) => fail(failure ?? new Error(`BlocBoss worker exited with code ${code}`)));
  return {
    run(task) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        active = { resolve, reject };
        worker.postMessage(task);
      });
    },
    close: () => worker.terminate()
  };
}

async function generateBlocBoss(workers) {
  const t0 = Date.now();
  const cfg = g.CONFIG.BLOC_BOSS;
  const bossIds = cfg.BOSSES;
  if (bossIds.length !== 16) throw new Error(`Expected 16 BlocBoss bosses, got ${bossIds.length}`);
  const spreadSet = new Set(cfg.SPREAD || []);
  const prior = readPriorData();
  const priorBosses = new Map((prior?.bosses ?? []).map((boss) => [boss.bossId, boss]));

  console.log(`求解全部 ${bossIds.length} 只宝可方块首领 10 人配队（终局顶配 R5 满异色图鉴 +20% 含传说闪 / 裸 R0 独立双方案）...`);

  const bosses = [];
  const frequencies = Object.fromEntries(TIERS.map(({ key }) => [
    key, Object.fromEntries(VARIANTS.map((variant) => [variant.key, new Map()]))
  ]));
  const prescores = Object.fromEntries(TIERS.map(({ key }) => [key, new Map()]));
  const solved = new Array(bossIds.length);
  let nextBoss = 0;
  let complete = 0;
  await Promise.all(workers.map(async (worker) => {
    while (nextBoss < bossIds.length) {
      const index = nextBoss++;
      const bossId = bossIds[index];
      const result = await worker.run({ type: 'boss', bossId, priorBoss: priorBosses.get(bossId) ?? null });
      solved[index] = result;
      const r5 = result.legendTeam.tiers.r5;
      const r0 = result.legendTeam.tiers.r0;
      console.log(`  [${++complete}/${bossIds.length}] ${eng.getMonName(bossId)} · 终局R5 ${r5.weekday.step}/${r5.weekend.step}阶 | 裸R0 ${r0.weekday.step}/${r0.weekend.step}阶`);
    }
  }));

  for (let bi = 0; bi < bossIds.length; bi++) {
    const bossId = bossIds[bi];
    const dex = g.Game.DEX[bossId];
    const nameZh = eng.getMonName(bossId);
    const moveKeys = cfg.MOVES?.[bossId] || [];
    const moves = moveKeys.map((k) => {
      const m = g.MOVES[k] || {};
      return {
        key: k,
        nameZh: moveZhByKey.get(k) || m.name || k,
        type: m.type,
        typeZh: typeZhMap[m.type] || m.type,
        cat: m.cat === 'spec' ? '特攻' : '物攻',
        power: g.Game.movePower?.(k) ?? m.power ?? 0,
        isSpread: spreadSet.has(k)
      };
    });
    const { weak4x, weak2x } = calcWeaknesses(dex.types || []);

    const { rankedR5, rankedR0, ...teams } = solved[bi];
    for (const [key, ranked] of [['r5', rankedR5], ['r0', rankedR0]]) {
      for (const { id, score } of ranked) {
        const map = prescores[key];
        map.set(id, (map.get(id) ?? 0) + score);
      }
      for (const variant of VARIANTS) {
        const map = frequencies[key][variant.key];
        teams[`${variant.key}Team`].plans[key].ids.forEach((id, idx) => {
          map.set(id, (map.get(id) ?? 0) + (12 - idx));
        });
      }
    }

    bosses.push({
      bossId,
      nameZh,
      types: dex.types || [],
      typesZh: (dex.types || []).map((t) => typeZhMap[t] || t),
      weak4x,
      weak2x,
      hasSpread: moves.some((m) => m.isSpread),
      moves,
      ...teams
    });
  }

  console.log(`  单首领阶段耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s，开始通用队双方案优化`);
  const split = Math.ceil(workers.length / 2);
  const universalPlans = Object.fromEntries(await Promise.all(TIERS.map(async (tier, index) => {
    const tierWorkers = index === 0 ? workers.slice(0, split) : workers.slice(split);
    const score = universalScorers(tierWorkers, bossIds, tier.key);
    const plans = await solveVariants(
      ({ key, pool }, protectedSeeds) =>
        buildUniversalTeam(frequencies[tier.key][key], pool, prescores[tier.key], score, protectedSeeds),
      prescores[tier.key],
      score.final,
      ({ key }) => {
        const scanAllPools = tier.key === 'r5' && ['legendNoFarmedMega', 'legend', 'legendNoLegendMega'].includes(key);
        const keys = scanAllPools ? VARIANTS.map((variant) => variant.key) : [key];
        const seeds = keys.map((priorKey) => prior?.universal?.[priorKey]?.plans?.[tier.key]?.ids);
        if (scanAllPools && matchesScoringProfile(HISTORICAL_UNIVERSAL)) seeds.push(HISTORICAL_UNIVERSAL.ids);
        return seeds;
      }
    );
    await assertVariants(plans, score.final, `universal ${tier.key}`);
    return [tier.key, plans];
  })));
  const universal = Object.fromEntries(VARIANTS.map(({ key }) => [
    key,
    packDualPlanTeam(
      universalTeamOutput(universalPlans.r5[key], bossIds, TIER_BY_KEY.r5),
      universalTeamOutput(universalPlans.r0[key], bossIds, TIER_BY_KEY.r0)
    )
  ]));

  const out = {
    generatedAt: new Date().toISOString(),
    gameVersion: g.CONFIG?.VERSION || siteMeta.gameVersion,
    build: eng.manifest?.build || siteMeta.build,
    tasteConfigVersion: TASTE_CONFIG_VERSION,
    mechanics: {
      unlock: '通关合众联盟后解锁',
      teamSize: cfg.TEAM,
      durationSec: cfg.RIPOSTE_S,
      hitIntervalSec: cfg.HIT_S,
      specialIntervalSec: cfg.SPECIAL_S,
      specialMult: cfg.SPECIAL_X,
      bossIntervalSec: cfg.BOSS_S,
      spreadMult: cfg.SPREAD_X,
      bossBst: cfg.BST,
      weekdaySteps: cfg.STEPS.length - 1,
      weekendSteps: cfg.MULTI.STEPS.length - 1,
      weekdayMaxRainbow: cfg.STEPS.reduce((a, s) => a + (s.rb || 0), 0),
      weekendMaxRainbow: cfg.MULTI.STEPS.reduce((a, s) => a + (s.rb || 0), 0),
      weekdayTotalBlocs: cfg.STEPS.reduce((a, s) => a + (s.g || 0), 0),
      weekendTotalBlocs: cfg.MULTI.STEPS.reduce((a, s) => a + (s.g || 0), 0),
      megaLimit: 1,
      legendMegaIds: [...LEGEND_MEGA_SET],
      storyGiftMegaIds: [...STORY_GIFT_MEGA_SET],
      milestoneMegaIds: [...MILESTONE_MEGA_SET],
      guaranteedNonLegendMegaIds: [...GUARANTEED_NON_LEG_MEGA_SET],
      farmedNonLegendMegaIds: [...FARMED_NON_LEG_MEGA_SET],
      shinyDexMaxPct: Math.round((g.CONFIG?.SHINY_DEX?.MAX ?? 0.2) * 100),
      speedNote: '我方速度属性不影响出手间隔。若全程存活，150 秒内 1–3 号位可释放 13 次三倍伤害大招，4–10 号位可释放 12 次。队伍按单卡输出从高到低排列，让输出最高的三只占据前排。每只首领的结果取 70 次固定种子模拟的平均值（工作日 50 次，周末 20 次）。',
      shinyNote: '仅保留「终局顶配 R5」与「裸 R0」两套独立最优方案：终局顶配 R5 按 v0.6.01 全员异色（含精英 V 解锁的异色传说与传说超级进化）、全 6 区满异色图鉴 +20%、满单味 +20% 模拟；裸 R0 按无异色（+0%）、无口味（+0%）独立求解。可按需开启「不含传说 Mega」（排除 8 只团体战传说超级进化）与「不含刷取 Mega」（排除 29 只看概率刷取的非传说超级进化，保留主线赠送的关都御三家、大嘴娃、路卡利欧、班基拉斯，以及 R5 自动送、战斗塔 165F、饲育屋孵蛋必给的 6 只 Mega）。'
    },
    tierLabels: TIERS.map((t) => ({ key: t.key, label: t.label })),
    universal,
    bosses
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  for (const { key } of VARIANTS) {
    for (const tierKey of ['r5', 'r0']) {
      const { plans, tiers } = universal[key];
      console.log(`  通用队 ${key} ${tierKey.toUpperCase()}:`, plans[tierKey].namesZh.join(' / '), tiers[tierKey]);
    }
  }
  return out;
}

export async function runSolveBlocBoss() {
  const workerCount = Math.min(16, Math.max(2, availableParallelism()));
  const workers = Array.from({ length: workerCount }, startSolveWorker);
  try {
    return await generateBlocBoss(workers);
  } finally {
    await Promise.all(workers.map((worker) => worker.close()));
  }
}

if (!isMainThread && workerData === 'bloc-boss-solver') {
  parentPort.on('message', async (task) => {
    try {
      const result = task.type === 'boss'
        ? await solveBoss(task.bossId, task.priorBoss)
        : scoreUniversalTeams(task.teams, task.weekdays, task.bossIds, task.tierKey);
      parentPort.postMessage({ result });
    } catch (error) {
      parentPort.postMessage({ error });
    }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await runSolveBlocBoss();
}
