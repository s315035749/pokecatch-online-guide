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

function assertBlocBossTeam(ids, label, opts = {}) {
  const normalized = typeof opts === 'boolean' ? { requireNonLegend: opts } : opts;
  if (!isValidBlocBossTeam(ids, normalized)) {
    throw new Error(`Invalid BlocBoss team (${label}): ${ids.join(', ')}`);
  }
}

const WEEKDAY_TASTES = ['atk', 'def', 'spa', 'spd', 'spe'];
const EVAL_DAYS = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
const WEEKEND_DAYS = ['2026-12-05', '2026-12-06'];
const SEARCH_WEEKDAYS = [0, 1, 2, 3, 4];
const QUICK_WEEKDAYS = [0];
const UNIVERSAL_WEEKDAYS = [0, 4];

function battleSeed(bossId, weekend, caseIdx, seedIdx) {
  const key = (bossId * 2 + Number(weekend)) * 32 + caseIdx * 4 + seedIdx + 1;
  return Math.imul(key, 0x9e3779b1) >>> 0;
}

function evaluateBoss(mons, bossId, weekend) {
  const days = weekend ? WEEKEND_DAYS : EVAL_DAYS;

  let sumStep = 0;
  let sumDmg = 0;
  let sumGot = 0;
  let sumRb = 0;
  let sumDur = 0;
  let koRuns = 0;

  for (const [caseIdx, day] of days.entries()) {
    const bo = { day, boss: bossId, taste: weekend ? 'all' : WEEKDAY_TASTES[caseIdx] };
    for (let seedIdx = 0; seedIdx < 2; seedIdx++) {
      const plan = g.BlocBoss.plan(mons, bo, battleSeed(bossId, weekend, caseIdx, seedIdx));
      sumStep += plan.step;
      sumDmg += plan.dmg;
      sumGot += plan.got;
      sumRb += plan.rb;
      sumDur += plan.dur;
      if (plan.allKo) koRuns++;
    }
  }
  const n = days.length * 2;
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
  return evaluateBoss(ids.map((id, i) => makeMonObj(id, tier, i)), bossId, mode === 'weekend');
}

export function scoreTeamOnBoss(ids, bossId, tier = TIER_BY_KEY.r5) {
  const mons = ids.map((id, i) => makeMonObj(id, tier, i));
  const wd = evaluateBoss(mons, bossId, false);
  const we = evaluateBoss(mons, bossId, true);
  return (wd.step + we.step) * 1e7 + wd.dmg + we.dmg;
}

function makeSearchCases(bossId) {
  const weekdays = EVAL_DAYS.map((day, i) => ({
    battle: { day, boss: bossId, taste: WEEKDAY_TASTES[i] }, seed: battleSeed(bossId, false, i, 0)
  }));
  return {
    bossId,
    weekdays,
    weekend: { battle: { day: WEEKEND_DAYS[0], boss: bossId, taste: 'all' }, seed: battleSeed(bossId, true, 0, 0) }
  };
}

function scoreSearchBoss(mons, cases, weekdays, stepWeight, damageWeight) {
  const scoreCase = ({ battle, seed }) => {
    const { step, dmg } = g.BlocBoss.plan(mons, battle, seed);
    return step * stepWeight + dmg * damageWeight;
  };
  let sum = 0;
  for (const i of weekdays) sum += scoreCase(cases.weekdays[i]);
  return (weekdays.length ? sum / weekdays.length : 0) + scoreCase(cases.weekend);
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
  rows.sort((a, b) => b.score - a.score);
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
  return teams.map((team, index) => ({ team, score: scores[index] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ team }) => team);
}

async function optimizeTeam(fullOrdered, candidates, score, startOrdered = fullOrdered) {
  const teamSize = g.CONFIG.BLOC_BOSS.TEAM;
  const megas = fullOrdered.filter(isMega);
  const nonMegas = startOrdered.filter((id) => !isMega(id));
  const shortlist = fullOrdered.slice(0, 80);
  const shortlistNonMegas = shortlist.filter((id) => !isMega(id));
  const quick = cachedScorer(score.quick);
  const detailed = cachedScorer(score.detailed);
  const screeners = score.screen.map(cachedScorer);

  function memberChoices(team, slot, pool, limit = Infinity) {
    const others = team.filter((_, i) => i !== slot);
    const choices = [];
    for (const id of pool) {
      if (id === team[slot] || !canAddMon(others, id)) continue;
      const next = [...team];
      next[slot] = id;
      choices.push(next);
      if (choices.length === limit) break;
    }
    return choices;
  }

  async function improveMembers(team, pool, limit) {
    for (let slot = teamSize - 1; slot >= 0; slot--) {
      const choices = memberChoices(team, slot, pool, limit);
      const screened = choices.length > 16
        ? await bestCandidates(choices, screeners[slot % screeners.length], 16)
        : choices;
      const top = await bestCandidates(screened, quick, 6);
      team = await pickBest([team, ...top], detailed);
    }
    return team;
  }

  const starts = [];
  for (const mega of [undefined, ...megas.slice(0, 8)]) {
    const team = mega === undefined ? [] : [mega];
    for (const id of nonMegas) {
      if (team.length === teamSize) break;
      if (canAddMon(team, id)) team.push(id);
    }
    if (team.length === teamSize) starts.push(team);
  }
  if (!starts.length) throw new Error(`Cannot fill a legal ${teamSize}-mon BlocBoss team`);

  const greedyStarts = [...starts];
  // Tune every start using its strongest nearby options while preserving its Mega choice.
  for (let slot = teamSize - 1; slot >= 0; slot--) {
    const choices = starts.map((team) => [
      team,
      ...(slot === 0 && isMega(team[0]) ? [] : memberChoices(team, slot, shortlistNonMegas, 2))
    ]);
    const scores = await screeners[slot % screeners.length](choices.flat());
    let offset = 0;
    for (const [i, group] of choices.entries()) {
      let best = offset;
      for (let j = offset + 1; j < offset + group.length; j++) {
        if (scores[j] > scores[best]) best = j;
      }
      starts[i] = group[best - offset];
      offset += group.length;
    }
  }
  const startingTeams = [...new Set([...greedyStarts, ...starts])];
  const finalists = await bestCandidates(startingTeams, detailed, 6);
  let team = finalists[0];
  team = await improveMembers(team, candidates);
  finalists.push(team);

  const megaSlot = team.findIndex(isMega);
  const beforeTransitions = team;
  if (megaSlot !== -1) {
    const bySlot = [];
    const replacements = fullOrdered.filter((id) => !isMega(id) && !team.includes(id)).slice(0, 6);
    // Evaluate both replacements together to cross the one-Mega constraint.
    for (let slot = 0; slot < teamSize; slot++) {
      if (slot === megaSlot) continue;
      const transitions = [];
      const others = team.filter((_, i) => i !== megaSlot && i !== slot);
      for (const mega of megas.slice(0, 16)) {
        if (!canAddMon(others, mega)) continue;
        const withMega = [...others, mega];
        for (const id of [team[slot], ...replacements]) {
          if (!canAddMon(withMega, id)) continue;
          const next = [...team];
          next[megaSlot] = id;
          next[slot] = mega;
          transitions.push(next);
        }
      }
      bySlot.push(transitions);
    }
    // Keep alternatives for every target slot after the inexpensive screen.
    const transitions = bySlot.flat();
    const scores = await screeners[0](transitions);
    const scoreByTeam = new Map(transitions.map((next, i) => [next, scores[i]]));
    const screened = bySlot.flatMap((group) =>
      group.sort((a, b) => scoreByTeam.get(b) - scoreByTeam.get(a)).slice(0, 10));
    const promising = await bestCandidates(screened, quick, 36);
    team = await pickBest([team, ...promising], detailed);
    finalists.push(team);
  }

  for (let pass = 0; pass < 2; pass++) {
    const swaps = [team];
    for (let i = 0; i < teamSize; i++) {
      for (let j = i + 1; j < teamSize; j++) {
        const next = [...team];
        [next[i], next[j]] = [next[j], next[i]];
        swaps.push(next);
      }
    }
    const best = await pickBest(swaps, detailed);
    if (best === team) break;
    team = best;
    finalists.push(team);
  }
  if (team !== beforeTransitions) {
    team = await improveMembers(team, shortlist, 12);
    finalists.push(team);
  }

  const finalScore = cachedScorer(score.final);
  let best = await pickBest(finalists, finalScore);
  if (score.refineFinal) {
    // A short all-seed check can recover gains missed by the universal screen.
    for (let slot = teamSize - 1; slot >= 0; slot--) {
      const nearby = memberChoices(best, slot, shortlist, 12);
      const promising = await bestCandidates(nearby, detailed, 2);
      best = await pickBest([best, ...promising], finalScore);
    }
  }
  const ranks = new Map(fullOrdered.map((id, rank) => [id, rank]));
  const readable = [...best].sort((a, b) => ranks.get(a) - ranks.get(b));
  return pickBest([readable, best], finalScore);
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

export async function solveBestTeam10(bossId, pool, tier = TIER_BY_KEY.r5, ranked = rankCandidatesForBoss(bossId, pool, tier)) {
  const fullOrdered = ranked.map(({ id }) => id);
  const cases = makeSearchCases(bossId);
  const scoreBatch = (weekdays) => (teams) => teams.map((ids) => {
    const mons = ids.map((id, i) => makeMonObj(id, tier, i));
    return scoreSearchBoss(mons, cases, weekdays, 1e7, 1);
  });
  const team = await optimizeTeam(fullOrdered, fullOrdered, {
    screen: [scoreBatch([])],
    quick: scoreBatch(QUICK_WEEKDAYS),
    detailed: scoreBatch(SEARCH_WEEKDAYS),
    final: (teams) => teams.map((ids) => scoreTeamOnBoss(ids, bossId, tier))
  });

  const tiers = {};
  for (const t of TIERS) {
    tiers[t.key] = {
      weekday: evalTeamOnBoss(team, bossId, t, 'weekday'),
      weekend: evalTeamOnBoss(team, bossId, t, 'weekend')
    };
  }

  return teamOutput(team, tiers, tier);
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

// 按所有首领的单卡预评分覆盖全池，再与各首领高频队员合并。
async function buildUniversalTeam(freqMap, pool, bossIds, prescores, workers, tier) {
  const fullOrdered = [...pool].sort((a, b) => prescores.get(b) - prescores.get(a));
  const poolSet = new Set(pool);
  const frequencyOrdered = [...freqMap.entries()]
    .filter(([id]) => poolSet.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
  const candidates = [...new Set([...frequencyOrdered, ...fullOrdered.slice(0, 120), ...fullOrdered.filter(isMega)])];
  const startOrdered = [...new Set([...candidates, ...fullOrdered])];
  const scoreBatch = (weekdays, bossIds) => async (teams) => {
    const batchSize = Math.ceil(teams.length / workers.length);
    const batches = [];
    for (let i = 0; i < teams.length; i += batchSize) {
      batches.push(workers[batches.length].run({ type: 'scores', teams: teams.slice(i, i + batchSize), weekdays, bossIds, tierKey: tier.key }));
    }
    return (await Promise.all(batches)).flat();
  };
  const team = await optimizeTeam(fullOrdered, candidates, {
    screen: [0, 1, 2, 3].map((group) => scoreBatch(UNIVERSAL_WEEKDAYS, bossIds.filter((_, i) => i % 4 === group))),
    quick: scoreBatch(UNIVERSAL_WEEKDAYS),
    detailed: scoreBatch(SEARCH_WEEKDAYS),
    final: scoreBatch(null),
    refineFinal: true
  }, startOrdered);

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

async function solveBossTierVariants(bossId, tier, ranked, reusedBase = null) {
  const legend = reusedBase?.legend
    ?? await solveBestTeam10(bossId, ALL_CANDIDATES, tier, ranked);
  const legendNoLegMega = reusedBase?.legendNoLegMega
    ?? (legend.ids.some((id) => LEGEND_MEGA_SET.has(id))
      ? await solveBestTeam10(bossId, NO_LEG_MEGA_CANDIDATES, tier, ranked.filter(({ id }) => !LEGEND_MEGA_SET.has(id)))
      : legend);
  const legendNoFarmedMega = legend.ids.some((id) => FARMED_NON_LEG_MEGA_SET.has(id))
    ? await solveBestTeam10(bossId, NO_FARMED_MEGA_CANDIDATES, tier, ranked.filter(({ id }) => !FARMED_NON_LEG_MEGA_SET.has(id)))
    : legend;
  const isGuaranteedOrNoMega = (t) => !t.ids.some((id) => LEGEND_MEGA_SET.has(id) || FARMED_NON_LEG_MEGA_SET.has(id));
  const noLegOrFarmedReuse = [legend, legendNoLegMega, legendNoFarmedMega].find(isGuaranteedOrNoMega);
  const legendNoLegOrFarmedMega = noLegOrFarmedReuse
    ?? await solveBestTeam10(
      bossId,
      NO_LEG_OR_FARMED_MEGA_CANDIDATES,
      tier,
      ranked.filter(({ id }) => !LEGEND_MEGA_SET.has(id) && !FARMED_NON_LEG_MEGA_SET.has(id))
    );
  const nonLegend = reusedBase?.nonLegend
    ?? await solveBestTeam10(bossId, NON_LEG_CANDIDATES, tier, ranked.filter(({ id }) => !LEGEND_SET.has(id)));
  const nonLegendNoFarmedMega = nonLegend.ids.some((id) => FARMED_NON_LEG_MEGA_SET.has(id))
    ? await solveBestTeam10(
      bossId,
      NON_LEG_NO_FARMED_MEGA_CANDIDATES,
      tier,
      ranked.filter(({ id }) => !LEGEND_SET.has(id) && !FARMED_NON_LEG_MEGA_SET.has(id))
    )
    : nonLegend;
  return { legend, legendNoLegMega, legendNoFarmedMega, legendNoLegOrFarmedMega, nonLegend, nonLegendNoFarmedMega };
}

async function solveBoss(bossId, reusedBase = null) {
  const rankedR5 = rankCandidatesForBoss(bossId, ALL_CANDIDATES, TIER_BY_KEY.r5);
  const rankedR0 = rankCandidatesForBoss(bossId, ALL_CANDIDATES, TIER_BY_KEY.r0);
  const r5 = await solveBossTierVariants(bossId, TIER_BY_KEY.r5, rankedR5, reusedBase?.r5);
  const r0 = await solveBossTierVariants(bossId, TIER_BY_KEY.r0, rankedR0, reusedBase?.r0);
  return {
    rankedR5,
    rankedR0,
    legendTeam: packDualPlanTeam(r5.legend, r0.legend),
    legendNoLegendMegaTeam: packDualPlanTeam(r5.legendNoLegMega, r0.legendNoLegMega),
    legendNoFarmedMegaTeam: packDualPlanTeam(r5.legendNoFarmedMega, r0.legendNoFarmedMega),
    legendNoLegendOrFarmedMegaTeam: packDualPlanTeam(r5.legendNoLegOrFarmedMega, r0.legendNoLegOrFarmedMega),
    nonLegendTeam: packDualPlanTeam(r5.nonLegend, r0.nonLegend),
    nonLegendNoFarmedMegaTeam: packDualPlanTeam(r5.nonLegendNoFarmedMega, r0.nonLegendNoFarmedMega)
  };
}

const allBossCases = g.CONFIG.BLOC_BOSS.BOSSES.map(makeSearchCases);

function scoreUniversalTeams(teams, weekdays, bossIds, tierKey = 'r5') {
  const tier = TIER_BY_KEY[tierKey] || TIER_BY_KEY.r5;
  const searchCases = bossIds ? allBossCases.filter(({ bossId }) => bossIds.includes(bossId)) : allBossCases;
  return teams.map((ids) => {
    const mons = ids.map((id, i) => makeMonObj(id, tier, i));
    let score = 0;
    for (const cases of searchCases) {
      if (weekdays) {
        score += scoreSearchBoss(mons, cases, weekdays, 1e6, 0.01);
      } else {
        const wd = evaluateBoss(mons, cases.bossId, false);
        const we = evaluateBoss(mons, cases.bossId, true);
        score += (wd.step + we.step) * 1e6 + (wd.dmg + we.dmg) / 100;
      }
    }
    return score;
  });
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

async function generateBlocBoss(workers, { reuseBase = false } = {}) {
  const t0 = Date.now();
  const cfg = g.CONFIG.BLOC_BOSS;
  const bossIds = cfg.BOSSES || [];
  const spreadSet = new Set(cfg.SPREAD || []);
  const currentVersion = g.CONFIG?.VERSION || siteMeta.gameVersion;
  const currentBuild = eng.manifest?.build || siteMeta.build;

  let prevData = null;
  if (reuseBase && fs.existsSync(OUT_PATH)) {
    const parsed = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
    if (
      parsed.gameVersion === currentVersion &&
      parsed.build === currentBuild &&
      parsed.tasteConfigVersion === TASTE_CONFIG_VERSION
    ) {
      prevData = parsed;
      console.log(`  复用同版本 (${currentVersion}/${currentBuild}) 的基础变体，仅重算刷取 Mega 相关组合`);
    }
  }
  const prevBossMap = new Map((prevData?.bosses || []).map((b) => [b.bossId, b]));

  console.log(`求解全部 ${bossIds.length} 只宝可方块首领 10 人配队（终局顶配 R5 满异色图鉴 +20% 含传说闪 / 裸 R0 独立双方案）...`);

  const bosses = [];
  const freqAllR5 = new Map();
  const freqNoLegMegaR5 = new Map();
  const freqNoFarmedMegaR5 = new Map();
  const freqNoLegOrFarmedMegaR5 = new Map();
  const freqNonLegR5 = new Map();
  const freqNonLegNoFarmedMegaR5 = new Map();
  const freqAllR0 = new Map();
  const freqNoLegMegaR0 = new Map();
  const freqNoFarmedMegaR0 = new Map();
  const freqNoLegOrFarmedMegaR0 = new Map();
  const freqNonLegR0 = new Map();
  const freqNonLegNoFarmedMegaR0 = new Map();
  const universalPrescoresR5 = new Map();
  const universalPrescoresR0 = new Map();

  const solved = new Array(bossIds.length);
  let nextBoss = 0;
  let complete = 0;
  await Promise.all(workers.map(async (worker) => {
    while (nextBoss < bossIds.length) {
      const index = nextBoss++;
      const bossId = bossIds[index];
      const prevBoss = prevBossMap.get(bossId);
      const reusedBase = prevBoss?.legendTeam?.plans?.r5 && prevBoss?.legendNoLegendMegaTeam?.plans?.r5 && prevBoss?.nonLegendTeam?.plans?.r5
        ? {
            r5: {
              legend: prevBoss.legendTeam.plans.r5,
              legendNoLegMega: prevBoss.legendNoLegendMegaTeam.plans.r5,
              nonLegend: prevBoss.nonLegendTeam.plans.r5
            },
            r0: {
              legend: prevBoss.legendTeam.plans.r0,
              legendNoLegMega: prevBoss.legendNoLegendMegaTeam.plans.r0,
              nonLegend: prevBoss.nonLegendTeam.plans.r0
            }
          }
        : null;
      const result = await worker.run({ type: 'boss', bossId, reusedBase });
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

    const {
      rankedR5,
      rankedR0,
      legendTeam,
      legendNoLegendMegaTeam,
      legendNoFarmedMegaTeam,
      legendNoLegendOrFarmedMegaTeam,
      nonLegendTeam,
      nonLegendNoFarmedMegaTeam
    } = solved[bi];
    for (const { id, score } of rankedR5) {
      universalPrescoresR5.set(id, (universalPrescoresR5.get(id) ?? 0) + score);
    }
    for (const { id, score } of rankedR0) {
      universalPrescoresR0.set(id, (universalPrescoresR0.get(id) ?? 0) + score);
    }
    const addFreq = (map, ids) => ids.forEach((id, idx) => map.set(id, (map.get(id) || 0) + (12 - idx)));
    addFreq(freqAllR5, legendTeam.plans.r5.ids);
    addFreq(freqNoLegMegaR5, legendNoLegendMegaTeam.plans.r5.ids);
    addFreq(freqNoFarmedMegaR5, legendNoFarmedMegaTeam.plans.r5.ids);
    addFreq(freqNoLegOrFarmedMegaR5, legendNoLegendOrFarmedMegaTeam.plans.r5.ids);
    addFreq(freqNonLegR5, nonLegendTeam.plans.r5.ids);
    addFreq(freqNonLegNoFarmedMegaR5, nonLegendNoFarmedMegaTeam.plans.r5.ids);
    addFreq(freqAllR0, legendTeam.plans.r0.ids);
    addFreq(freqNoLegMegaR0, legendNoLegendMegaTeam.plans.r0.ids);
    addFreq(freqNoFarmedMegaR0, legendNoFarmedMegaTeam.plans.r0.ids);
    addFreq(freqNoLegOrFarmedMegaR0, legendNoLegendOrFarmedMegaTeam.plans.r0.ids);
    addFreq(freqNonLegR0, nonLegendTeam.plans.r0.ids);
    addFreq(freqNonLegNoFarmedMegaR0, nonLegendNoFarmedMegaTeam.plans.r0.ids);

    bosses.push({
      bossId,
      nameZh,
      types: dex.types || [],
      typesZh: (dex.types || []).map((t) => typeZhMap[t] || t),
      weak4x,
      weak2x,
      hasSpread: moves.some((m) => m.isSpread),
      moves,
      legendTeam,
      legendNoLegendMegaTeam,
      legendNoFarmedMegaTeam,
      legendNoLegendOrFarmedMegaTeam,
      nonLegendTeam,
      nonLegendNoFarmedMegaTeam
    });
  }

  console.log(`  单首领阶段耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s，开始通用队双方案优化`);
  const split = Math.ceil(workers.length / 2);
  async function runPair(taskA, taskB) {
    if (taskA && taskB) {
      return Promise.all([taskA(workers.slice(0, split)), taskB(workers.slice(split))]);
    }
    return [taskA ? await taskA(workers) : null, taskB ? await taskB(workers) : null];
  }
  const prevUniv = prevData?.universal;
  const [univLegendR5, univNonLegendR5] = prevUniv?.legend?.plans?.r5 && prevUniv?.nonLegend?.plans?.r5
    ? [prevUniv.legend.plans.r5, prevUniv.nonLegend.plans.r5]
    : await runPair(
      (ws) => buildUniversalTeam(freqAllR5, ALL_CANDIDATES, bossIds, universalPrescoresR5, ws, TIER_BY_KEY.r5),
      (ws) => buildUniversalTeam(freqNonLegR5, NON_LEG_CANDIDATES, bossIds, universalPrescoresR5, ws, TIER_BY_KEY.r5)
    );
  const [univLegendR0, univNonLegendR0] = prevUniv?.legend?.plans?.r0 && prevUniv?.nonLegend?.plans?.r0
    ? [prevUniv.legend.plans.r0, prevUniv.nonLegend.plans.r0]
    : await runPair(
      (ws) => buildUniversalTeam(freqAllR0, ALL_CANDIDATES, bossIds, universalPrescoresR0, ws, TIER_BY_KEY.r0),
      (ws) => buildUniversalTeam(freqNonLegR0, NON_LEG_CANDIDATES, bossIds, universalPrescoresR0, ws, TIER_BY_KEY.r0)
    );
  const [solvedNoLegMegaR5, solvedNoLegMegaR0] = prevUniv?.legendNoLegendMega?.plans?.r5 && prevUniv?.legendNoLegendMega?.plans?.r0
    ? [prevUniv.legendNoLegendMega.plans.r5, prevUniv.legendNoLegendMega.plans.r0]
    : await runPair(
      univLegendR5.ids.some((id) => LEGEND_MEGA_SET.has(id))
        ? (ws) => buildUniversalTeam(freqNoLegMegaR5, NO_LEG_MEGA_CANDIDATES, bossIds, universalPrescoresR5, ws, TIER_BY_KEY.r5)
        : null,
      univLegendR0.ids.some((id) => LEGEND_MEGA_SET.has(id))
        ? (ws) => buildUniversalTeam(freqNoLegMegaR0, NO_LEG_MEGA_CANDIDATES, bossIds, universalPrescoresR0, ws, TIER_BY_KEY.r0)
        : null
    );
  const univLegendNoLegMegaR5 = solvedNoLegMegaR5 ?? univLegendR5;
  const univLegendNoLegMegaR0 = solvedNoLegMegaR0 ?? univLegendR0;

  const [solvedNoFarmedMegaR5, solvedNoFarmedMegaR0] = await runPair(
    univLegendR5.ids.some((id) => FARMED_NON_LEG_MEGA_SET.has(id))
      ? (ws) => buildUniversalTeam(freqNoFarmedMegaR5, NO_FARMED_MEGA_CANDIDATES, bossIds, universalPrescoresR5, ws, TIER_BY_KEY.r5)
      : null,
    univLegendR0.ids.some((id) => FARMED_NON_LEG_MEGA_SET.has(id))
      ? (ws) => buildUniversalTeam(freqNoFarmedMegaR0, NO_FARMED_MEGA_CANDIDATES, bossIds, universalPrescoresR0, ws, TIER_BY_KEY.r0)
      : null
  );
  const univLegendNoFarmedMegaR5 = solvedNoFarmedMegaR5 ?? univLegendR5;
  const univLegendNoFarmedMegaR0 = solvedNoFarmedMegaR0 ?? univLegendR0;

  const isStoryOrNoMega = (t) => !t.ids.some((id) => LEGEND_MEGA_SET.has(id) || FARMED_NON_LEG_MEGA_SET.has(id));
  const reuseUnivNoLegOrFarmedR5 = [univLegendR5, univLegendNoLegMegaR5, univLegendNoFarmedMegaR5].find(isStoryOrNoMega);
  const reuseUnivNoLegOrFarmedR0 = [univLegendR0, univLegendNoLegMegaR0, univLegendNoFarmedMegaR0].find(isStoryOrNoMega);
  const [solvedNoLegOrFarmedR5, solvedNoLegOrFarmedR0] = await runPair(
    reuseUnivNoLegOrFarmedR5
      ? null
      : (ws) => buildUniversalTeam(freqNoLegOrFarmedMegaR5, NO_LEG_OR_FARMED_MEGA_CANDIDATES, bossIds, universalPrescoresR5, ws, TIER_BY_KEY.r5),
    reuseUnivNoLegOrFarmedR0
      ? null
      : (ws) => buildUniversalTeam(freqNoLegOrFarmedMegaR0, NO_LEG_OR_FARMED_MEGA_CANDIDATES, bossIds, universalPrescoresR0, ws, TIER_BY_KEY.r0)
  );
  const univLegendNoLegOrFarmedR5 = reuseUnivNoLegOrFarmedR5 ?? solvedNoLegOrFarmedR5;
  const univLegendNoLegOrFarmedR0 = reuseUnivNoLegOrFarmedR0 ?? solvedNoLegOrFarmedR0;

  const [solvedNonLegNoFarmedR5, solvedNonLegNoFarmedR0] = await runPair(
    univNonLegendR5.ids.some((id) => FARMED_NON_LEG_MEGA_SET.has(id))
      ? (ws) => buildUniversalTeam(freqNonLegNoFarmedMegaR5, NON_LEG_NO_FARMED_MEGA_CANDIDATES, bossIds, universalPrescoresR5, ws, TIER_BY_KEY.r5)
      : null,
    univNonLegendR0.ids.some((id) => FARMED_NON_LEG_MEGA_SET.has(id))
      ? (ws) => buildUniversalTeam(freqNonLegNoFarmedMegaR0, NON_LEG_NO_FARMED_MEGA_CANDIDATES, bossIds, universalPrescoresR0, ws, TIER_BY_KEY.r0)
      : null
  );
  const univNonLegendNoFarmedR5 = solvedNonLegNoFarmedR5 ?? univNonLegendR5;
  const univNonLegendNoFarmedR0 = solvedNonLegNoFarmedR0 ?? univNonLegendR0;

  const universalLegend = packDualPlanTeam(univLegendR5, univLegendR0);
  const universalLegendNoLegMega = packDualPlanTeam(univLegendNoLegMegaR5, univLegendNoLegMegaR0);
  const universalLegendNoFarmedMega = packDualPlanTeam(univLegendNoFarmedMegaR5, univLegendNoFarmedMegaR0);
  const universalLegendNoLegOrFarmedMega = packDualPlanTeam(univLegendNoLegOrFarmedR5, univLegendNoLegOrFarmedR0);
  const universalNonLegend = packDualPlanTeam(univNonLegendR5, univNonLegendR0);
  const universalNonLegendNoFarmedMega = packDualPlanTeam(univNonLegendNoFarmedR5, univNonLegendNoFarmedR0);

  for (const boss of bosses) {
    assertBlocBossTeam(boss.legendTeam.plans.r5.ids, `${boss.bossId} with legendaries (r5)`);
    assertBlocBossTeam(boss.legendTeam.plans.r0.ids, `${boss.bossId} with legendaries (r0)`);
    assertBlocBossTeam(boss.legendNoLegendMegaTeam.plans.r5.ids, `${boss.bossId} no legend mega (r5)`, { excludeLegendMega: true });
    assertBlocBossTeam(boss.legendNoLegendMegaTeam.plans.r0.ids, `${boss.bossId} no legend mega (r0)`, { excludeLegendMega: true });
    assertBlocBossTeam(boss.legendNoFarmedMegaTeam.plans.r5.ids, `${boss.bossId} no farmed mega (r5)`, { excludeFarmedMega: true });
    assertBlocBossTeam(boss.legendNoFarmedMegaTeam.plans.r0.ids, `${boss.bossId} no farmed mega (r0)`, { excludeFarmedMega: true });
    assertBlocBossTeam(boss.legendNoLegendOrFarmedMegaTeam.plans.r5.ids, `${boss.bossId} no legend/farmed mega (r5)`, { excludeLegendMega: true, excludeFarmedMega: true });
    assertBlocBossTeam(boss.legendNoLegendOrFarmedMegaTeam.plans.r0.ids, `${boss.bossId} no legend/farmed mega (r0)`, { excludeLegendMega: true, excludeFarmedMega: true });
    assertBlocBossTeam(boss.nonLegendTeam.plans.r5.ids, `${boss.bossId} non-legendary (r5)`, { requireNonLegend: true });
    assertBlocBossTeam(boss.nonLegendTeam.plans.r0.ids, `${boss.bossId} non-legendary (r0)`, { requireNonLegend: true });
    assertBlocBossTeam(boss.nonLegendNoFarmedMegaTeam.plans.r5.ids, `${boss.bossId} non-legendary no farmed mega (r5)`, { requireNonLegend: true, excludeFarmedMega: true });
    assertBlocBossTeam(boss.nonLegendNoFarmedMegaTeam.plans.r0.ids, `${boss.bossId} non-legendary no farmed mega (r0)`, { requireNonLegend: true, excludeFarmedMega: true });
  }
  assertBlocBossTeam(universalLegend.plans.r5.ids, 'universal with legendaries (r5)');
  assertBlocBossTeam(universalLegend.plans.r0.ids, 'universal with legendaries (r0)');
  assertBlocBossTeam(universalLegendNoLegMega.plans.r5.ids, 'universal no legend mega (r5)', { excludeLegendMega: true });
  assertBlocBossTeam(universalLegendNoLegMega.plans.r0.ids, 'universal no legend mega (r0)', { excludeLegendMega: true });
  assertBlocBossTeam(universalLegendNoFarmedMega.plans.r5.ids, 'universal no farmed mega (r5)', { excludeFarmedMega: true });
  assertBlocBossTeam(universalLegendNoFarmedMega.plans.r0.ids, 'universal no farmed mega (r0)', { excludeFarmedMega: true });
  assertBlocBossTeam(universalLegendNoLegOrFarmedMega.plans.r5.ids, 'universal no legend/farmed mega (r5)', { excludeLegendMega: true, excludeFarmedMega: true });
  assertBlocBossTeam(universalLegendNoLegOrFarmedMega.plans.r0.ids, 'universal no legend/farmed mega (r0)', { excludeLegendMega: true, excludeFarmedMega: true });
  assertBlocBossTeam(universalNonLegend.plans.r5.ids, 'universal non-legendary (r5)', { requireNonLegend: true });
  assertBlocBossTeam(universalNonLegend.plans.r0.ids, 'universal non-legendary (r0)', { requireNonLegend: true });
  assertBlocBossTeam(universalNonLegendNoFarmedMega.plans.r5.ids, 'universal non-legendary no farmed mega (r5)', { requireNonLegend: true, excludeFarmedMega: true });
  assertBlocBossTeam(universalNonLegendNoFarmedMega.plans.r0.ids, 'universal non-legendary no farmed mega (r0)', { requireNonLegend: true, excludeFarmedMega: true });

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
      speedNote: '我方速度属性不影响出手间隔。普攻约每 1.1 秒一次，大招每 12 秒一次、伤害为三倍。输出、耐久、抗性和站位顺序均影响结果。',
      shinyNote: '仅保留「终局顶配 R5」与「裸 R0」两套独立最优方案：终局顶配 R5 按 v0.6.01 全员异色（含精英 V 解锁的异色传说与传说超级进化）、全 6 区满异色图鉴 +20%、满单味 +20% 模拟；裸 R0 按无异色（+0%）、无口味（+0%）独立求解。可按需开启「不含传说 Mega」（排除 8 只团体战传说超级进化）与「不含刷取 Mega」（排除 29 只看概率刷取的非传说超级进化，保留主线赠送的关都御三家、大嘴娃、路卡利欧、班基拉斯，以及 R5 自动送、战斗塔 165F、饲育屋孵蛋必给的 6 只 Mega）。'
    },
    tierLabels: TIERS.map((t) => ({ key: t.key, label: t.label })),
    universal: {
      legend: universalLegend,
      legendNoLegendMega: universalLegendNoLegMega,
      legendNoFarmedMega: universalLegendNoFarmedMega,
      legendNoLegendOrFarmedMega: universalLegendNoLegOrFarmedMega,
      nonLegend: universalNonLegend,
      nonLegendNoFarmedMega: universalNonLegendNoFarmedMega
    },
    bosses
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  console.log('  全16首领通用顶配 R5:', universalLegend.plans.r5.namesZh.join(' / '), universalLegend.tiers.r5);
  console.log('  全16首领通用顶配(不含传说Mega) R5:', universalLegendNoLegMega.plans.r5.namesZh.join(' / '), universalLegendNoLegMega.tiers.r5);
  console.log('  全16首领通用顶配(不含刷取Mega) R5:', universalLegendNoFarmedMega.plans.r5.namesZh.join(' / '), universalLegendNoFarmedMega.tiers.r5);
  console.log('  全16首领通用顶配(仅剧情Mega) R5:', universalLegendNoLegOrFarmedMega.plans.r5.namesZh.join(' / '), universalLegendNoLegOrFarmedMega.tiers.r5);
  console.log('  全16首领通用顶配 R0:', universalLegend.plans.r0.namesZh.join(' / '), universalLegend.tiers.r0);
  console.log('  全16首领通用顶配(不含传说Mega) R0:', universalLegendNoLegMega.plans.r0.namesZh.join(' / '), universalLegendNoLegMega.tiers.r0);
  console.log('  全16首领通用顶配(不含刷取Mega) R0:', universalLegendNoFarmedMega.plans.r0.namesZh.join(' / '), universalLegendNoFarmedMega.tiers.r0);
  console.log('  全16首领通用顶配(仅剧情Mega) R0:', universalLegendNoLegOrFarmedMega.plans.r0.namesZh.join(' / '), universalLegendNoLegOrFarmedMega.tiers.r0);
  console.log('  全16首领通用非传说 R5:', universalNonLegend.plans.r5.namesZh.join(' / '), universalNonLegend.tiers.r5);
  console.log('  全16首领通用非传说(不含刷取Mega) R5:', universalNonLegendNoFarmedMega.plans.r5.namesZh.join(' / '), universalNonLegendNoFarmedMega.tiers.r5);
  console.log('  全16首领通用非传说 R0:', universalNonLegend.plans.r0.namesZh.join(' / '), universalNonLegend.tiers.r0);
  console.log('  全16首领通用非传说(不含刷取Mega) R0:', universalNonLegendNoFarmedMega.plans.r0.namesZh.join(' / '), universalNonLegendNoFarmedMega.tiers.r0);
  return out;
}

export async function runSolveBlocBoss(opts = {}) {
  const workerCount = Math.min(16, Math.max(2, availableParallelism()));
  const workers = Array.from({ length: workerCount }, startSolveWorker);
  try {
    return await generateBlocBoss(workers, opts);
  } finally {
    await Promise.all(workers.map((worker) => worker.close()));
  }
}

if (!isMainThread && workerData === 'bloc-boss-solver') {
  parentPort.on('message', async (task) => {
    try {
      const result = task.type === 'boss'
        ? await solveBoss(task.bossId, task.reusedBase)
        : scoreUniversalTeams(task.teams, task.weekdays, task.bossIds, task.tierKey);
      parentPort.postMessage({ result });
    } catch (error) {
      parentPort.postMessage({ error });
    }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await runSolveBlocBoss({ reuseBase: process.argv.includes('--reuse-base') });
}
