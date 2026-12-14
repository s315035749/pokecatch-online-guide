// 方块首领：固定核心池后期阵容，独立求解同一培养范围内的裸 R0。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import assert from 'node:assert/strict';
import { createRosterRules, nonLegendBodyId } from '../../sim/analyzers/growth-rules.mjs';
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

const eng = await createEngine({ autoUpdate: false, indexStoryForSimulation: true });
const g = eng.g;
g.Game.load();
// 预注册全 6 区非传说异色图鉴并预置固定槽位 UID，使终局顶配 R5 按原版 SHINY_DEX 生效满额 +20% 异色加成
for (const region of g.STORY.REGIONS || []) {
  if (!region?.dex) continue;
  region.open = true;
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
// 池 1B：以 stageFixed 的顺序为基准，大嘴鸥采用雷伊布版。槽位影响出手，不按 ID 重排。
const CORE_TEAMS = new Map([
  [143, [534, 71501, 639, 620, 68, 64801, 286, 214, 106, 486]],
  [217, [71501, 534, 639, 647, 620, 68, 106, 286, 64801, 214]],
  [463, [71501, 534, 639, 647, 620, 106, 68, 286, 64801, 214]],
  [631, [409, 73821, 382, 697, 484, 383, 64501, 721, 647, 464]],
  [317, [38601, 71502, 72001, 150, 383, 381, 65, 464, 103, 64501]],
  [89, [383, 38601, 73831, 72001, 530, 381, 464, 150, 64501, 445]],
  [518, [589, 72141, 48701, 623, 248, 409, 354, 717, 430, 72001]],
  [321, [71811, 644, 103, 407, 64201, 49201, 145, 332, 45, 465]],
  [71, [64601, 38601, 71502, 250, 643, 72001, 150, 244, 717, 494]],
  [450, [73821, 382, 64602, 45, 332, 49201, 103, 407, 465, 484]],
  [306, [647, 73821, 382, 483, 55501, 484, 150, 485, 48701, 383]],
  [604, [73831, 383, 64501, 464, 530, 64601, 445, 382, 409, 623]],
  [473, [382, 73821, 643, 637, 250, 647, 484, 146, 103, 721]],
  [297, [71502, 38601, 72001, 384, 521, 250, 717, 381, 65, 150]],
  [214, [73841, 717, 250, 384, 430, 142, 521, 146, 145, 64501]],
  [279, [71811, 64201, 644, 145, 409, 462, 135, 604, 243, 47902]]
]);

// 普通 Mega 与基础形态共用培养记录；独立捕获的形态单算。
const body = (id) => nonLegendBodyId(g, id);
const rules = createRosterRules(g, 'uid');
const underground = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'underground-daily-batches.json'), 'utf8'));
const loadouts = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'underground-daily-loadouts.json'), 'utf8'));
const anchors = underground.profiles.allRobust.teams.flatMap((team) => team.ids);
const tasteByBody = new Map(anchors.map((id) => [body(id), id]));
assert.equal(underground.certificate.trainingHash, loadouts.trainingHash);
assert.equal(tasteByBody.size, 30);
assert.deepEqual([...CORE_TEAMS.keys()], [...g.CONFIG.BLOC_BOSS.BOSSES]);
export const ALL_CANDIDATES = [...new Set([...anchors, ...[...CORE_TEAMS.values()].flat()])];
for (const id of ALL_CANDIDATES) {
  if (!tasteByBody.has(body(id))) tasteByBody.set(body(id), id);
}
assert.equal(tasteByBody.size, 69, 'Pool 1A + 1B must cover 30 + 39 bodies');
const CANDIDATE_SET = new Set(ALL_CANDIDATES);
const isMega = (id) => g.FORMS.isMega(id);
const tasteId = (id) => tasteByBody.get(body(id));
const profileFor = (id) => getTasteProfile(tasteId(id), pokedexEntryMap, { mode: 'ug' });
for (const id of anchors) {
  const { flavorZh, hateZh } = profileFor(id);
  assert.equal(flavorZh, loadouts.members[id].flavor, `Underground boost #${id}`);
  assert.equal(hateZh, loadouts.members[id].hate, `Underground penalty #${id}`);
}

export const TIERS = [
  { key: 'r0', label: '裸 R0', shiny: false, taste: false, rank: 0, shinyBonusPct: 0 },
  { key: 'r5', label: '后期顶配', shiny: true, taste: true, rank: 5, shinyBonusPct: 20 }
];
const TIER_BY_KEY = Object.fromEntries(TIERS.map((t) => [t.key, t]));

export function makeMonObj(id, tier, slotIdx) {
  const mon = g.Game.makeMon(id, 100, { shiny: tier.shiny });
  mon.uid = `bb_slot_${slotIdx}`;
  mon.reg = 'kalos';
  mon.rank = tier.rank;
  if (tier.taste) {
    mon.taste = buildTasteObject(tasteId(id), pokedexEntryMap, 5, { mode: 'ug', maxValue: TASTE_MAX });
  } else {
    delete mon.taste;
  }
  mon.hp = g.Game.maxHp(mon);
  return mon;
}

export function canAddMon(picked, id) {
  return CANDIDATE_SET.has(id) && !picked.some((other) => body(other) === body(id)) &&
    rules.legal('bloc', [...picked, id]);
}

export function isValidBlocBossTeam(ids) {
  return Array.isArray(ids) && ids.length === g.CONFIG.BLOC_BOSS.TEAM &&
    ids.every((id, slot) => canAddMon(ids.slice(0, slot), id));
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

async function optimizeTeam(fullOrdered, scoreById, score, protectedSeeds) {
  const teamSize = g.CONFIG.BLOC_BOSS.TEAM;
  const megas = [...new Set(fullOrdered.filter(isMega))].slice(0, 10);
  const nonMegas = fullOrdered.filter((id) => !isMega(id));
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
      const choices = memberChoices(team, slot, fullOrdered, 24);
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
  const beam = [...bestByMega.values()].slice(0, 4);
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
  for (const team of exactFinalists) {
    const neighbors = uniqueTeams(team.flatMap((_, slot) => memberChoices(team, slot, shortlist, 4)));
    const promising = await bestCandidates(neighbors, detailed, 6);
    polished.push(...promising);
  }
  const finalArchive = uniqueTeams([...archive, ...polished]);
  return bestCandidates(finalArchive, finalScore, finalArchive.length);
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

function planOutput(ids, bossId, tier) {
  assert(isValidBlocBossTeam(ids), `Invalid ${bossId} ${tier.key} team: ${ids}`);
  const mons = ids.map((id, slot) => makeMonObj(id, tier, slot));
  for (const mon of mons) {
    assert(g.BlocBoss.allowed(mon));
    assert.equal(mon.shiny, tier.shiny);
    assert.equal(mon.rank, tier.rank);
    assert.equal(g.Game.shinyStat(mon), tier.shinyBonusPct / 100);
    if (tier.taste) assert(g.TASTES.valid(mon.taste));
    else assert(!mon.taste);
  }
  const run = scenarioRunner(ids, bossId, tier);
  return {
    ids,
    namesZh: ids.map((id) => pokedexEntryMap.get(id).nameZh),
    ...(tier.taste && {
      flavors: ids.map((id) => profileFor(id).flavorZh),
      tasteProfiles: ids.map((id) => {
        const { boost, penalty, cubesFed, flavorZh, hateZh } = profileFor(id);
        return { boost, penalty, cubesFed, flavorZh, hateZh };
      })
    }),
    weekday: evaluateBoss(run, false),
    weekend: evaluateBoss(run, true)
  };
}

export async function solveBoss(bossId) {
  const endgame = CORE_TEAMS.get(bossId);
  const bare = TIER_BY_KEY.r0;
  const ranked = rankCandidatesForBoss(bossId, ALL_CANDIDATES, bare);
  const scores = new Map(ranked.map(({ id, score }) => [id, score]));
  const ordered = ranked.map(({ id }) => id);
  const scorer = bossScorers(scenarioCache(bossId, bare));
  const [best] = await optimizeTeam(ordered, scores, scorer, [canonicalOrder(endgame, scores)]);
  const r0 = await pickBest([best, endgame], scorer.final);
  return { r0: planOutput(r0, bossId, bare), r5: planOutput(endgame, bossId, TIER_BY_KEY.r5) };
}

export async function runSolveBlocBoss() {
  const t0 = Date.now();
  const cfg = g.CONFIG.BLOC_BOSS;
  const bossIds = cfg.BOSSES;
  if (bossIds.length !== 16) throw new Error(`Expected 16 BlocBoss bosses, got ${bossIds.length}`);
  const spreadSet = new Set(cfg.SPREAD || []);
  const bosses = [];
  for (const bossId of bossIds) {
    const plans = await solveBoss(bossId);
    console.log(eng.getMonName(bossId), plans.r0.weekday.step, plans.r5.weekday.step);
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

    bosses.push({
      bossId,
      nameZh,
      types: dex.types || [],
      typesZh: (dex.types || []).map((t) => typeZhMap[t] || t),
      weak4x,
      weak2x,
      hasSpread: moves.some((m) => m.isSpread),
      moves,
      plans
    });
  }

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
      shinyDexMaxPct: Math.round((g.CONFIG?.SHINY_DEX?.MAX ?? 0.2) * 100),
      speedNote: '速度不影响出手间隔。全程存活时，前 3 只各能放 13 次大招，其余各能放 12 次。每队模拟 70 场，平日 50 场，周末 20 场。'
    },
    tierLabels: TIERS.map((t) => ({ key: t.key, label: t.label })),
    bosses
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await runSolveBlocBoss();
}
