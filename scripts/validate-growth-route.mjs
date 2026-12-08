import { existsSync, readFileSync } from 'node:fs';

const dataDir = new URL('../docs/.vitepress/data/', import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, dataDir), 'utf8'));
const trials = 200;
const unlockMinWins = 20;
const v7UnlockMinWins = 2;
const backupMinWins = 10;
const tasteLabels = ['无口味', '+10.0%', '+13.4%', '+16.2%', '+18.4%', '+20.0%'];
const expectedGates = new Map([
  ['649/1', 64903], ['649/2', 64901], ['649/3', 64902], ['649/4', 64904],
  ['643/1', 64602], ['644/1', 64601], ['487/1', 48701]
]);
const lockedForms = new Set(expectedGates.values());
const errors = [];

function check(condition, message) {
  if (!condition) errors.push(message);
  return condition;
}

function list(value, label) {
  return check(Array.isArray(value), `${label} must be an array`) ? value : [];
}

const modeTeamSizes = { ug: 3, candy: 6, bloc: 10 };

function isTeam(ids, expectedSize = 6) {
  return Array.isArray(ids) && ids.length === expectedSize && ids.every(id => Number.isInteger(id) && id > 0);
}

function checkResult(result, min, max, label) {
  check(result.trials === trials, `${label}.trials must equal ${trials}`);
  check(Number.isInteger(result.wins) && result.wins >= min && result.wins <= max,
    `${label}.wins must be ${min}–${max}; got ${result.wins}`);
  check(result.winRate === 100 * result.wins / trials, `${label}.winRate must match wins/trials`);
}

function checkChanges(value, label, required) {
  if (value == null && !required) return 0;
  const changes = list(value, label);
  for (const [index, change] of changes.entries()) {
    const location = `${label}[${index}] (${change.bucket})`;
    const expectedSize = modeTeamSizes[change.mode];
    check(expectedSize != null, `${location}.mode must be ug, candy, or bloc; got ${change.mode}`);
    if (expectedSize != null) {
      check(isTeam(change.beforeIds, expectedSize), `${location}.beforeIds must contain ${expectedSize} IDs`);
      check(isTeam(change.afterIds, expectedSize), `${location}.afterIds must contain ${expectedSize} IDs`);
    }
  }
  return changes.length;
}

const route = process.argv[2] === '-' ? JSON.parse(readFileSync(0, 'utf8')) : readJson('growth-route.json');
const bosses = new Map(readJson('legend-challenges.json').bosses.map(boss => [boss.foeId, boss]));
const v2 = route.schemaVersion >= 2 || route.gates != null;
const v3 = route.schemaVersion >= 3;
const v4 = route.schemaVersion >= 4;
const v5 = route.schemaVersion >= 5;
const v6 = route.schemaVersion >= 6;
const v7 = route.schemaVersion >= 7;
const effectiveUnlockMinWins = v7 ? v7UnlockMinWins : unlockMinWins;

if (v4) {
  const { v4Meta, prerequisites } = route;
  check(v4Meta?.inventoryConserved === true, 'v4Meta.inventoryConserved must be true');
  for (const key of ['minExpBankM', 'minRareCandyBank', 'minRealShardBank']) {
    const value = v4Meta?.[key];
    check(Number.isFinite(value) && value >= 0, `v4Meta.${key} must be a nonnegative finite number; got ${value}`);
  }
  check(prerequisites?.regularCount === v4Meta?.node0RegularCount,
    'prerequisites.regularCount must equal v4Meta.node0RegularCount');
}

if (v5) {
  const { v5Meta } = route;
  check(['uid', 'conservative'].includes(v5Meta?.ugRule), 'v5Meta.ugRule must be uid or conservative');
  for (const key of ['bestUgFloor', 'maxWeeks']) {
    const value = v5Meta?.[key];
    check(Number.isFinite(value) && value >= 0, `v5Meta.${key} must be a nonnegative finite number; got ${value}`);
  }
  const value = route.baseline?.ugDailyRealShards;
  check(Number.isFinite(value) && value >= 0,
    `baseline.ugDailyRealShards must be a nonnegative finite number; got ${value}`);
}

if (v6) {
  const { v6Meta } = route;
  check(typeof v6Meta?.tasteConfigVersion === 'string' && v6Meta.tasteConfigVersion.length > 0,
    'v6Meta.tasteConfigVersion must be a non-empty string');
  check(v6Meta?.discreteLedger === true, 'v6Meta.discreteLedger must be true');
  check(v6Meta?.shopOfferModeled === true, 'v6Meta.shopOfferModeled must be true');
  check(v6Meta?.fullCandidateScan === true, 'v6Meta.fullCandidateScan must be true');
  check(v6Meta?.towerWeeksCount === 6, `v6Meta.towerWeeksCount must be 6; got ${v6Meta?.towerWeeksCount}`);
  if (v6Meta?.certificates && Object.keys(v6Meta.certificates).length > 0) {
    check(v6Meta.certificates.ug?.uniqueUids === 36,
      `v6Meta.certificates.ug.uniqueUids must be 36; got ${v6Meta.certificates.ug?.uniqueUids}`);
    check(v6Meta.certificates.bloc?.leaksRemaining === 0,
      `v6Meta.certificates.bloc.leaksRemaining must be 0; got ${v6Meta.certificates.bloc?.leaksRemaining}`);
    check(v6Meta.certificates.candy?.leaksRemaining === 0,
      `v6Meta.certificates.candy.leaksRemaining must be 0; got ${v6Meta.certificates.candy?.leaksRemaining}`);
  }
}

if (v7) {
  const { opening, v7Meta, ugSlotMilestone, eliteClears, arceusBranch } = route;
  check(opening && typeof opening === 'object', 'v7 requires opening provenance object');
  if (opening) {
    check(opening.boxCount === 54, `opening.boxCount must be 54; got ${opening.boxCount}`);
    check(opening.regularCount === 4 && opening.legendCount === 50,
      `opening must have 4 regular + 50 legend/mythical; got ${opening.regularCount} + ${opening.legendCount}`);
    check(Array.isArray(opening.startingForms) && opening.startingForms.length === 0,
      `opening.startingForms must be empty for Node 0-A; got ${JSON.stringify(opening.startingForms)}`);
    check(opening.ugSlots === 3 && opening.dailyTripCap === 10 && opening.realShardBank === 0,
      `opening must start at 3 UG slots (10 trips/day) and 0 real shards`);
    check(opening.itemizedExpCandies != null, 'opening.itemizedExpCandies provenance is required');
  }
  check(v7Meta?.eliteThreshold?.trials === trials && v7Meta?.eliteThreshold?.minWins === v7UnlockMinWins,
    'v7Meta.eliteThreshold must specify 200 trials and minWins=2');
  if (ugSlotMilestone) {
    check(ugSlotMilestone.fromSlots === 3 && ugSlotMilestone.slot === 4 &&
      ugSlotMilestone.fromTrips === 10 && ugSlotMilestone.toTrips === 12 &&
      ugSlotMilestone.realShardsSpent === 1000,
      'ugSlotMilestone must record 3→4 slots (10→12 trips/day) for 1000 real shards');
  }
  const clearsList = list(eliteClears, 'eliteClears');
  const seenKeys = new Set();
  const gemsByType = {};
  let gemCount = 0;
  for (const [idx, ec] of clearsList.entries()) {
    const label = `eliteClears[${idx}] (${ec.key})`;
    check(typeof ec.key === 'string' && !seenKeys.has(ec.key), `${label} duplicate or invalid key`);
    seenKeys.add(ec.key);
    check(!(ec.mode === 'zone' && ec.tier === 5), `${label} must skip LegendZone Tier V pure frames`);
    checkResult(ec, v7UnlockMinWins, trials, label);
    const ids = list(ec.builds, `${label}.builds`).map((b) => b?.id);
    check(isTeam(ids) && new Set(ids).size === 6, `${label}.builds must contain 6 distinct IDs`);
    if (ec.gemType) {
      gemCount++;
      gemsByType[ec.gemType] = (gemsByType[ec.gemType] || 0) + 1;
    }
  }
  if (v7Meta?.eliteSummary) {
    check(gemCount === v7Meta.eliteSummary.eliteGemsEarned,
      `eliteClears gem count (${gemCount}) must match v7Meta.eliteSummary.eliteGemsEarned (${v7Meta.eliteSummary.eliteGemsEarned})`);
    for (const [type, expected] of Object.entries(v7Meta.eliteSummary.eliteGemsByType || {})) {
      check((gemsByType[type] || 0) === expected,
        `eliteClears gem count for ${type} (${gemsByType[type] || 0}) must match summary (${expected})`);
    }
  }
  if (arceusBranch) {
    check(arceusBranch.readOnly === true && arceusBranch.catchRatePerWin === 0.01,
      'arceusBranch must be readOnly with catchRatePerWin=0.01');
    for (const [idx, entry] of list(arceusBranch.history, 'arceusBranch.history').entries()) {
      const expectedProb = entry.winRate * 0.01;
      check(Math.abs(entry.catchProbPerStart - expectedProb) < 1e-6,
        `arceusBranch.history[${idx}].catchProbPerStart must equal winRate * 0.01`);
    }
  }
}

const impactTagKinds = new Set(['gate', 'bloc_r5', 'bloc_push', 'ug', 'candy', 'relevel', 'tower']);

function checkNodeImpacts(node, label, track) {
  const tags = list(node.impactTags, `${label}.impactTags`);
  check(tags.length <= 2, `${label}.impactTags must contain at most two tags; got ${tags.length}`);
  for (const [index, tag] of tags.entries()) {
    check(impactTagKinds.has(tag?.kind), `${label}.impactTags[${index}].kind is invalid; got ${tag?.kind}`);
  }
  if (track !== 'exp') {
    for (const mode of ['ug', 'bloc', 'candy']) {
      list(node.impactDetails?.[mode], `${label}.impactDetails.${mode}`);
    }
  }
}

function checkPrerequisiteGroup(prerequisites, group) {
  const label = `prerequisites.${group}Ids`;
  const entries = list(prerequisites?.[`${group}Ids`], label);
  check(prerequisites?.[`${group}Count`] === entries.length,
    `prerequisites.${group}Count must match ${label}.length (${entries.length})`);
  return entries.map((entry, index) => {
    const id = entry?.id;
    check(Number.isInteger(id) && id > 0, `${label}[${index}].id must be a positive integer`);
    return id;
  });
}

const openingIds = new Set();
const prerequisiteIds = new Set();
let prereqRegular;
let prereqLegend;
if (v3) {
  const { prerequisites } = route;
  const regular = checkPrerequisiteGroup(prerequisites, 'regular');
  const legend = checkPrerequisiteGroup(prerequisites, 'legend');
  const bench = checkPrerequisiteGroup(prerequisites, 'benchLegend');
  prereqRegular = regular.length;
  prereqLegend = legend.length;
  check(prerequisites?.totalCount === prereqRegular + prereqLegend,
    'prerequisites.totalCount must equal regularCount + legendCount');
  for (const id of [...regular, ...legend]) openingIds.add(id);
  for (const id of [...regular, ...legend, ...bench]) {
    check(!prerequisiteIds.has(id), `prerequisites contains duplicate Pokémon ID ${id}`);
    prerequisiteIds.add(id);
  }
}

function checkOpeningCoverage(ids, label) {
  for (const id of ids) {
    check(openingIds.has(id), `${label} Pokémon ${id} is missing from prerequisites.regularIds or prerequisites.legendIds`);
  }
}

const startingForms = new Set(list(route.startingForms, 'startingForms'));
const baseline = {};
for (const [mode, spec] of Object.entries({
  ugDetails: { expectedCount: 12, teamSize: 3 },
  candyDetails: { expectedCount: 18, teamSize: 6 },
  blocDetails: { expectedCount: 16, teamSize: 10 }
})) {
  const entries = list(route.baseline?.[mode], `baseline.${mode}`);
  check(entries.length === spec.expectedCount, `baseline.${mode} must have ${spec.expectedCount} entries; got ${entries.length}`);
  for (const [index, entry] of entries.entries()) {
    const teamIds = Array.isArray(entry.team) ? entry.team.map(member => member?.id) : null;
    const label = `baseline.${mode}[${index}].team`;
    if (check(isTeam(teamIds, spec.teamSize),
      `${label} must contain ${spec.teamSize} members; got ${teamIds?.length ?? 0}`) && v3) {
      checkOpeningCoverage(teamIds, label);
    }
  }
  baseline[mode] = entries.length;
}

if (v6) {
  const baseUgIds = (route.baseline?.ugDetails ?? []).flatMap(entry => (entry.team ?? []).map(m => m.id));
  check(baseUgIds.length === 36 && new Set(baseUgIds).size === 36,
    `baseline.ugDetails must contain 36 unique Pokémon IDs; got ${new Set(baseUgIds).size}/${baseUgIds.length}`);
}

const blocTotalCount = route.baseline?.blocTotalCount;
check(blocTotalCount === baseline.blocDetails,
  `baseline.blocTotalCount must match the number of Bloc bosses (${baseline.blocDetails}); got ${blocTotalCount}`);

const kpiFields = {
  ugDailyShards: { whole: true },
  ...(v5 ? { ugDailyRealShards: {} } : {}),
  candyDailyXp: { whole: true },
  blocDailyCubes: {},
  blocDailyRainbow: {},
  blocSteadyR5Count: { whole: true, max: baseline.blocDetails }
};

function checkTowerKpi(kpi, label) {
  for (const key of ['towerAvgFloor', 'towerWeeklyBp']) {
    const value = kpi?.[key];
    check(Number.isFinite(value) && value >= 0, `${label}.${key} must be a nonnegative finite number; got ${value}`);
  }
  check([0, 1, 2, 3].includes(kpi?.towerEggs), `${label}.towerEggs must be 0, 1, 2 or 3; got ${kpi?.towerEggs}`);
}

if (v3) checkTowerKpi(route.baseline, 'baseline');

function checkNodeKpi(node, label) {
  const { kpi } = node;
  if (!check(kpi != null && typeof kpi === 'object' && !Array.isArray(kpi), `${label}.kpi must be an object`)) return;
  for (const [field, { whole, max }] of Object.entries(kpiFields)) {
    const location = `${label}.kpi.${field}`;
    if (!check(Object.hasOwn(kpi, field), `${location} is required`)) continue;
    const value = kpi[field];
    check((whole ? Number.isSafeInteger(value) : Number.isFinite(value)) && value >= 0,
      `${location} must be a nonnegative ${whole ? 'safe integer' : 'finite number'}; got ${value}`);
    if (max != null && Number.isSafeInteger(value)) {
      check(value <= max, `${location} must not exceed the number of Bloc bosses (${max}); got ${value}`);
    }
  }
  if (v3) checkTowerKpi(kpi, `${label}.kpi`);
}

const routeGates = list(v2 ? route.gates : route.eliteSprints, v2 ? 'gates' : 'eliteSprints');
check(routeGates.length === expectedGates.size, `Route must contain ${expectedGates.size} gates`);
const routeGatesById = new Map();
let dungeonChanges = 0;
for (const gate of routeGates) {
  const key = `${gate.foeId}/${gate.tier}`;
  const label = `Route gate ${key}`;
  check(expectedGates.get(key) === gate.id, `${label} refers to unexpected form ${gate.id}`);
  check(!routeGatesById.has(gate.id), `${label} duplicates form ${gate.id}`);
  check(bosses.get(gate.foeId)?.elites?.[gate.tier] != null, `${label} has no legend-challenges elite bucket`);
  routeGatesById.set(gate.id, gate);
  dungeonChanges += checkChanges(gate.dungeonChanges, `${label}.dungeonChanges`, v2);
  if (v2) {
    if (v7 && gate.pending && !gate.unlocked) {
      check(list(gate.members, `${label}.members`).length === 0, `${label} pending gate must not carry fabricated members`);
    } else {
      const memberIds = list(gate.members, `${label}.members`).map(member => member.id);
      check(isTeam(memberIds) && new Set(memberIds).size === 6, `${label}.members must contain six distinct IDs`);
      if (v3 && gate.opening) checkOpeningCoverage(memberIds, `${label}.members`);
      checkResult(gate, gate.isLowRateBackup ? backupMinWins : effectiveUnlockMinWins,
        gate.isLowRateBackup ? effectiveUnlockMinWins - 1 : trials, label);
      check(!gate.isLowRateBackup || !gate.unlocked || startingForms.has(gate.id), `${label} cannot unlock from a low-rate backup`);
      for (const [index, option] of list(gate.lowRateBackups, `${label}.lowRateBackups`).entries()) {
        checkResult(option, backupMinWins, unlockMinWins - 1, `${label}.lowRateBackups[${index}]`);
      }
    }
  }
}

const trackCounts = {};
const nodesByUid = new Map();
const gemNodesByUid = new Map();
const rainbowCols = new Map();
const unlockNodes = new Map();
const expLevelIds = new Set();
let expRelevelNodes = 0;
let expTowerNodes = 0;
let expEliteNodes = 0;
let expBenchNodes = 0;
let lastNode;
let finalSteadyR5 = route.baseline?.blocSteadyR5Count;
const tracks = ['gem', 'rainbow', 'spicy', 'dry'];
if (v3 && Object.hasOwn(route.grid?.tracks ?? {}, 'exp')) tracks.push('exp');

for (const track of tracks) {
  const nodes = list(route.grid?.tracks?.[track], `grid.tracks.${track}`);
  trackCounts[track] = nodes.length;
  let previousCol = 0;
  let previousSeq = 0;
  for (const [index, node] of nodes.entries()) {
    const label = `grid.tracks.${track}[${index}] (${node.uid})`;
    checkNodeKpi(node, label);
    if (v4) checkNodeImpacts(node, label, track);
    if (Number.isSafeInteger(node.kpi?.blocSteadyR5Count)) {
      finalSteadyR5 = Math.max(finalSteadyR5, node.kpi.blocSteadyR5Count);
    }
    check(Number.isInteger(node.col) && node.col > previousCol && node.col <= route.grid.totalCols,
      `${node.uid}.col must be within the grid and strictly after ${previousCol}; got ${node.col}`);
    previousCol = node.col;
    if (v3 && (!lastNode || node.col >= lastNode.col)) lastNode = node;
    check(!nodesByUid.has(node.uid), `Duplicate node UID ${node.uid}`);
    nodesByUid.set(node.uid, node);
    if (track === 'gem') gemNodesByUid.set(node.uid, node);
    if (track === 'exp') {
      const { expKind = 'tower_level' } = node;
      check(node.track === 'exp', `${node.uid}.track must be exp`);
      check(Number.isInteger(node.seq) && node.seq > previousSeq,
        `${node.uid}.seq must be strictly after ${previousSeq}; got ${node.seq}`);
      previousSeq = node.seq;
      check(Number.isInteger(node.id) && node.id > 0, `${node.uid}.id must be a positive integer`);
      if (expKind === 'rank_relevel') {
        check(!v7, `${node.uid} must not emit standalone rank_relevel exp nodes in v7 (embed inside gem.relevelCost)`);
        expRelevelNodes++;
        check(node.fromLabel === 'Lv.5' && node.toLabel === 'Lv.100',
          `${node.uid} must re-level Lv.5 to Lv.100 on the exp track`);
        const gemNode = gemNodesByUid.get(node.afterGemUid);
        if (check(typeof node.afterGemUid === 'string' && gemNode?.track === 'gem',
          `${node.uid}.afterGemUid must reference a gem node; got ${node.afterGemUid}`)) {
          check(node.col > gemNode.col, `${node.uid} must follow ${gemNode.uid} in a later column`);
          check(node.id === gemNode.id, `${node.uid}.id must match ${gemNode.uid}.id (${gemNode.id})`);
        }
        check(Number.isInteger(node.targetRank) && node.targetRank >= 1 && node.targetRank <= 5,
          `${node.uid}.targetRank must be an integer from 1 to 5; got ${node.targetRank}`);
      } else if (expKind === 'tower_level' || (v5 && expKind === 'elite_level') || (v6 && expKind === 'bench_level')) {
        if (expKind === 'elite_level') {
          expEliteNodes++;
          check(Number.isInteger(node.forGate) && node.forGate > 0,
            `${node.uid}.forGate must be a positive integer; got ${node.forGate}`);
        } else if (expKind === 'bench_level') {
          expBenchNodes++;
        } else {
          expTowerNodes++;
        }
        check(node.fromLabel === 'Lv.1' && node.toLabel === 'Lv.100',
          `${node.uid} must train Lv.1 to Lv.100 on the exp track`);
        check(!expLevelIds.has(node.id), `${node.uid} trains Pokémon ${node.id} from Lv.1 more than once`);
        check(!prerequisiteIds.has(node.id) && (expKind !== 'elite_level' || !startingForms.has(node.id)),
          `${node.uid} trains prerequisite Pokémon ${node.id} from Lv.1`);
        expLevelIds.add(node.id);
      } else {
        const kinds = v6 ? 'rank_relevel, tower_level, elite_level or bench_level'
          : v5 ? 'rank_relevel, tower_level or elite_level' : 'rank_relevel or tower_level';
        check(false, `${node.uid}.expKind must be ${kinds}; got ${expKind}`);
      }
    }
    if (track === 'rainbow') rainbowCols.set(node.id, node.col);
    if (track === 'spicy' || track === 'dry') {
      check(node.col > rainbowCols.get(node.id), `${node.uid} must follow the rainbow node for form ${node.id}`);
    }
    for (const formId of list(node.clears, `${node.uid}.clears`)) {
      check(lockedForms.has(formId), `${node.uid} unlocks unknown form ${formId}`);
      check(!unlockNodes.has(formId), `Form ${formId} has more than one unlock node`);
      unlockNodes.set(formId, node);
    }
  }
}

if (v3 && Object.hasOwn(route.grid ?? {}, 'towerMilestones')) {
  const floors = [80, 150, 200];
  const milestones = list(route.grid.towerMilestones, 'grid.towerMilestones');
  check(milestones.length === floors.length && milestones.every((milestone, index) => milestone?.floor === floors[index]),
    'grid.towerMilestones must list 80F, 150F and 200F in order');
  let previousCol = 0;
  for (const milestone of milestones) {
    if (!milestone?.achieved) continue;
    const label = `grid.towerMilestones ${milestone.floor}F`;
    if (milestone.opening) {
      check((milestone.atCol == null || milestone.atCol === 0) && milestone.atUid == null,
        `${label} opening achievement must be at the initial node`);
    } else {
      const node = nodesByUid.get(milestone.atUid);
      check(node != null && milestone.atCol === node.col,
        `${label} must reference its achievement node and column`);
    }
    const col = milestone.opening ? 0 : milestone.atCol;
    check(Number.isInteger(col) && col >= previousCol,
      `${label} must be achieved at or after column ${previousCol}; got ${col}`);
    previousCol = col;
  }
}

if (v5 && Object.hasOwn(route.grid ?? {}, 'ugMilestones')) {
  const validUgFloors = v7 ? [150, 200, 350, 500] : [350, 500];
  for (const [index, milestone] of list(route.grid.ugMilestones, 'grid.ugMilestones').entries()) {
    const label = `grid.ugMilestones[${index}]`;
    check(validUgFloors.includes(milestone?.floor), `${label}.floor must be in ${validUgFloors.join('/')}; got ${milestone?.floor}`);
    check(typeof milestone?.achieved === 'boolean', `${label}.achieved must be a boolean`);
    if (milestone?.achieved === true) {
      const node = nodesByUid.get(milestone.atUid);
      check(typeof milestone.atUid === 'string' && node != null && milestone.atCol === node.col,
        `${label} must reference its achievement node and column`);
    }
  }
}

function checkClearTraining(clear, clearCol, label) {
  const builds = list(clear.builds, `${label}.builds`);
  const ids = builds.map(build => build?.id);
  if (!check(isTeam(ids) && new Set(ids).size === 6, `${label}.builds must contain six distinct members`)) return;

  const trained = new Map(ids.map(id => [id, { rank: 0, taste: 0 }]));
  for (const node of nodesByUid.values()) {
    const state = trained.get(node.id);
    if (!state || node.col > clearCol) continue;
    if (node.track === 'gem') {
      const rank = /^R([0-5])$/.exec(node.toLabel);
      if (rank) state.rank = Math.max(state.rank, Number(rank[1]));
    } else if (node.track !== 'exp') {
      state.taste = Math.max(state.taste, tasteLabels.indexOf(node.toLabel));
    }
  }

  for (const build of builds) {
    const { rank, taste } = trained.get(build.id);
    const at = `${label} member ${build.id} at ${clear.after ?? 'opening'} (col ${clearCol})`;
    check(Number.isInteger(build.r) && build.r >= 0 && rank >= build.r,
      `${at} requires rank R${build.r}; route has R${rank}`);
    check(Number.isInteger(build.t) && build.t >= 0 && taste >= build.t,
      `${at} requires taste tier ${build.t}; route has tier ${taste}`);
  }
}

let squadChanges = 0;
const clears = list(route.clears, 'clears');
for (const clear of clears) {
  const label = `Clear for form ${clear.id}`;
  const gate = routeGatesById.get(clear.id);
  check(gate != null && bosses.get(clear.foeId ?? gate.foeId)?.elites?.[clear.tier ?? gate.tier] != null,
    `${label} has no legend-challenges elite bucket`);
  if (gate && (clear.foeId != null || clear.tier != null)) {
    check((clear.foeId ?? gate.foeId) === gate.foeId && (clear.tier ?? gate.tier) === gate.tier,
      `${label} does not match its route gate`);
  }
  if (clear.opening) {
    startingForms.add(clear.id);
    if (v3) checkOpeningCoverage(list(clear.builds, `${label}.builds`).map(build => build?.id), `${label}.builds`);
    checkClearTraining(clear, 0, label);
  } else {
    const clearNode = nodesByUid.get(clear.after);
    if (check(clearNode && unlockNodes.get(clear.id)?.uid === clear.after,
      `${label}.after must reference its unlock node; got ${clear.after}`)) {
      checkClearTraining(clear, clearNode.col, label);
    }
  }
  if (v2) checkResult(clear, effectiveUnlockMinWins, trials, label);
  squadChanges += checkChanges(clear.squadChanges, `${label}.squadChanges`, v2);
}

for (const node of nodesByUid.values()) {
  if (lockedForms.has(node.id) && !startingForms.has(node.id)) {
    check(node.col > unlockNodes.get(node.id)?.col, `${node.uid} trains form ${node.id} before it unlocks`);
  }
}

// v7 全局行动流因果状态重放与章节分区校验
let v7ActionCount = 0;
let v7StageCount = 0;
let v7ReplayedBattleSlots = 0;
if (v7) {
  const actions = list(route.actions, 'actions');
  const stages = list(route.stages, 'stages');
  v7ActionCount = actions.length;
  v7StageCount = stages.length;

  // 校验所有非开局 Lv.1→100 节点严格排在同宠升阶/口味节点左侧
  const expColByMon = new Map((route.grid?.tracks?.exp || []).map((n) => [n.id, n.col]));
  for (const node of nodesByUid.values()) {
    if (node.track === 'exp') continue;
    const expCol = expColByMon.get(node.id);
    if (expCol != null) {
      check(node.col > expCol, `${node.uid} (col ${node.col}) must follow exp Lv.1→100 (col ${expCol}) for mon ${node.id}`);
    }
  }

  // 全状态重放：从开局 54 Box（prereq regular + legend + benchLegend + startingForms）逐步重放所有 actions[]
  const eliteClearByKey = new Map((route.eliteClears || []).map((ec) => [ec.key, ec]));
  const owned = new Set([...prerequisiteIds, ...startingForms]);
  const lv100 = new Set([...prerequisiteIds, ...startingForms]);
  const monRank = new Map();
  const monTaste = new Map();
  const referencedNodes = new Set();
  const replayedBattleKeys = new Set();
  const replayedUnlocks = new Set();
  let prevEvIdx = -1;
  let prevSubphase = -1;
  let prevCol = 0;

  for (const [idx, act] of actions.entries()) {
    const label = `actions[${idx}] (${act.uid})`;
    check(act.seq === idx + 1 && act.uid === `act_${idx + 1}`, `${label} seq/uid must be sequential`);
    check(
      act.eventIndex > prevEvIdx || (act.eventIndex === prevEvIdx && act.subphase > prevSubphase),
      `${label} (ev=${act.eventIndex}, sub=${act.subphase}) must be strictly after (${prevEvIdx}, ${prevSubphase})`
    );
    prevEvIdx = act.eventIndex;
    prevSubphase = act.subphase;
    check(Number.isInteger(act.col) && act.col >= prevCol && act.col <= route.grid.totalCols,
      `${label}.col (${act.col}) must be monotonically non-decreasing (>= ${prevCol})`);
    prevCol = act.col;

    if (act.kind === 'level' || act.kind === 'rank' || act.kind === 'taste') {
      const node = nodesByUid.get(act.ref);
      check(node != null, `${label}.ref (${act.ref}) must reference an existing grid node`);
      if (node) {
        check(!referencedNodes.has(node.uid), `${label} duplicates grid node ${node.uid}`);
        referencedNodes.add(node.uid);
        check(node.col === act.col, `${label}.col (${act.col}) must match ${node.uid}.col (${node.col})`);
      }
      if (act.kind === 'level') {
        check(!lockedForms.has(act.id) || owned.has(act.id), `${label} levels locked form ${act.id} before unlock`);
        check(!lv100.has(act.id), `${label} levels Pokémon ${act.id} to Lv.100 more than once`);
        owned.add(act.id);
        lv100.add(act.id);
      } else if (act.kind === 'rank') {
        check(owned.has(act.id) && lv100.has(act.id), `${label} ranks Pokémon ${act.id} before it is owned and Lv.100`);
        const curR = monRank.get(act.id) ?? 0;
        check(act.fromRank === curR && act.toRank > curR && act.toRank <= 5,
          `${label} rank transition R${act.fromRank}→R${act.toRank} mismatches replayed R${curR}`);
        monRank.set(act.id, act.toRank);
      } else if (act.kind === 'taste') {
        check(owned.has(act.id) && lv100.has(act.id), `${label} feeds taste to Pokémon ${act.id} before it is owned and Lv.100`);
        const curT = monTaste.get(act.id) ?? 0;
        if (act.tasteKind === 'open') {
          check(curT === 0 && act.toTasteLv === 1, `${label} taste open expects 0→1; got ${curT}→${act.toTasteLv}`);
          monTaste.set(act.id, 1);
        } else {
          check(curT >= 1 && act.toTasteLv > curT && act.toTasteLv <= 5,
            `${label} taste feed expects ${curT}→>${curT}; got toTasteLv=${act.toTasteLv}`);
          monTaste.set(act.id, act.toTasteLv);
        }
      }
    } else if (act.kind === 'battle') {
      const ec = eliteClearByKey.get(act.ref);
      check(ec != null, `${label}.ref (${act.ref}) must reference an entry in eliteClears`);
      if (ec) {
        check(!replayedBattleKeys.has(ec.key), `${label} duplicates eliteClear ${ec.key}`);
        replayedBattleKeys.add(ec.key);
        check(ec.col === act.col, `${label}.col (${act.col}) must match eliteClear.col (${ec.col})`);
        for (const [slotIdx, b] of (ec.builds || []).entries()) {
          v7ReplayedBattleSlots++;
          const slotLabel = `${label} ${ec.key} slot[${slotIdx}] (mon ${b.id})`;
          check(owned.has(b.id) && lv100.has(b.id), `${slotLabel} deployed before owned/Lv.100`);
          const curR = monRank.get(b.id) ?? 0;
          const curT = monTaste.get(b.id) ?? 0;
          check(curR >= b.r, `${slotLabel} requires R${b.r}, replayed state has R${curR}`);
          check(curT >= b.t, `${slotLabel} requires taste ${b.t}, replayed state has ${curT}`);
        }
      }
      if (act.isUnlockBattle && act.unlockFormId) {
        check(lockedForms.has(act.unlockFormId) && !replayedUnlocks.has(act.unlockFormId),
          `${label} unlocks invalid or duplicate form ${act.unlockFormId}`);
        replayedUnlocks.add(act.unlockFormId);
        owned.add(act.unlockFormId);
        lv100.add(act.unlockFormId);
      }
    }
  }
  check(referencedNodes.size === nodesByUid.size,
    `actions[] must cover all ${nodesByUid.size} grid nodes; covered ${referencedNodes.size}`);
  check(replayedBattleKeys.size === (route.eliteClears || []).length,
    `actions[] must cover all ${(route.eliteClears || []).length} eliteClears; covered ${replayedBattleKeys.size}`);
  check(replayedUnlocks.size === clears.filter((c) => !c.opening).length,
    `actions[] must cover all ${clears.filter((c) => !c.opening).length} non-opening unlocks; covered ${replayedUnlocks.size}`);

  // 校验 stages[] 严格无重叠分区覆盖全部 actions[]，快照指针合法
  const snapshotsLen = (route.stageSnapshots || []).length;
  const stageActionUids = [];
  let prevEndCol = -1;
  let prevAfterSnap = 0;
  for (const [si, st] of stages.entries()) {
    const label = `stages[${si}] (${st.id})`;
    check(st.number === si + 1 && typeof st.titleZh === 'string' && st.titleZh.length > 0 && typeof st.titleEn === 'string' && st.titleEn.length > 0,
      `${label} must have sequential number and bilingual titles`);
    check(Number.isInteger(st.beforeSnapshotIdx) && st.beforeSnapshotIdx >= 0 && st.beforeSnapshotIdx < snapshotsLen,
      `${label}.beforeSnapshotIdx (${st.beforeSnapshotIdx}) out of range [0, ${snapshotsLen})`);
    check(Number.isInteger(st.afterSnapshotIdx) && st.afterSnapshotIdx >= st.beforeSnapshotIdx && st.afterSnapshotIdx < snapshotsLen,
      `${label}.afterSnapshotIdx (${st.afterSnapshotIdx}) out of range`);
    if (si === 0) check(st.beforeSnapshotIdx === 0, `${label}.beforeSnapshotIdx must start at 0`);
    if (si === stages.length - 1) check(st.afterSnapshotIdx === snapshotsLen - 1, `${label}.afterSnapshotIdx must reach final snapshot`);
    check(st.afterSnapshotIdx >= prevAfterSnap, `${label}.afterSnapshotIdx must not move backwards`);
    prevAfterSnap = st.afterSnapshotIdx;
    if (si > 0) {
      check(st.startCol >= prevEndCol, `${label}.startCol (${st.startCol}) must not precede previous stage endCol (${prevEndCol})`);
    }
    prevEndCol = st.endCol;
    const steps = list(st.steps, `${label}.steps`);
    check(steps.length > 0, `${label}.steps must not be empty`);
    for (const [ti, step] of steps.entries()) {
      check(step.stepNo === ti + 1, `${label}.steps[${ti}].stepNo must be ${ti + 1}`);
      for (const aUid of list(step.actionUids, `${label}.steps[${ti}].actionUids`)) {
        stageActionUids.push(aUid);
      }
    }
  }
  const expectedActionUids = actions.map((a) => a.uid);
  check(
    stageActionUids.length === expectedActionUids.length && stageActionUids.every((u, i) => u === expectedActionUids[i]),
    `stages[].steps must form an exact chronological partition of actions[] (${stageActionUids.length} vs ${expectedActionUids.length})`
  );
}

let rebalanceCount = 0;
let snapshotCount = 0;
if (v6) {
  const rebalances = list(route.rebalances, 'rebalances');
  rebalanceCount = rebalances.length;
  for (const [idx, reb] of rebalances.entries()) {
    checkChanges(reb.squadChanges, `rebalances[${idx}].squadChanges`, true);
  }
  const snapshots = list(route.stageSnapshots, 'stageSnapshots');
  snapshotCount = snapshots.length;
  check(snapshots.length >= 2, `stageSnapshots must have at least opening and final snapshots; got ${snapshots.length}`);
  for (const [idx, snap] of snapshots.entries()) {
    const ug = list(snap.ugDetails, `stageSnapshots[${idx}].ugDetails`);
    const candy = list(snap.candyDetails, `stageSnapshots[${idx}].candyDetails`);
    const bloc = list(snap.blocDetails, `stageSnapshots[${idx}].blocDetails`);
    check(ug.length === 12, `stageSnapshots[${idx}].ugDetails must have 12 teams`);
    check(candy.length === 18, `stageSnapshots[${idx}].candyDetails must have 18 teams`);
    check(bloc.length === 16, `stageSnapshots[${idx}].blocDetails must have 16 teams`);
    const ugIds = ug.flatMap(u => u.ids ?? []);
    check(ugIds.length === 36 && new Set(ugIds).size === 36,
      `stageSnapshots[${idx}] UG lineup must have 36 unique IDs; got ${new Set(ugIds).size}/${ugIds.length}`);
  }
  // 终态三副本快照与顶部 KPI 守恒校验（杜绝冻结节点 0 卡片；v7 按当前槽位上限 10/12 行核算）
  const finalSnap = snapshots.at(-1);
  if (finalSnap && lastNode?.kpi) {
    const activeCap = v7 ? (finalSnap.ugDailyTripCap ?? lastNode.kpi.ugDailyTripCap ?? 12) : 12;
    const snapUgRows = [...(finalSnap.ugDetails ?? [])].sort((a, b) => (b.dailyShards ?? 0) - (a.dailyShards ?? 0)).slice(0, activeCap);
    const snapUgSum = snapUgRows.reduce((s, u) => s + (u.dailyShards ?? 0), 0);
    const snapCandyAvg = Math.round((finalSnap.candyDetails ?? []).reduce((s, c) => s + (c.dailyXp ?? 0), 0) / Math.max(1, finalSnap.candyDetails?.length ?? 1));
    const snapSteadyR5 = (finalSnap.blocDetails ?? []).filter(b => b.status === 'steady').length;
    check(Math.abs(snapUgSum - lastNode.kpi.ugDailyShards) <= 20,
      `Final snapshot UG sum (${snapUgSum}) must match final KPI ugDailyShards (${lastNode.kpi.ugDailyShards})`);
    check(Math.abs(snapCandyAvg - lastNode.kpi.candyDailyXp) <= 5000,
      `Final snapshot Candy avg (${snapCandyAvg}) must match final KPI candyDailyXp (${lastNode.kpi.candyDailyXp})`);
    check(snapSteadyR5 === lastNode.kpi.blocSteadyR5Count,
      `Final snapshot steady R5 count (${snapSteadyR5}) must match final KPI blocSteadyR5Count (${lastNode.kpi.blocSteadyR5Count})`);
  }
}

function validateSidecar() {
  if (!existsSync(new URL('growth-gates.json', dataDir))) return { present: false };
  const sidecar = readJson('growth-gates.json');
  check(sidecar.trials === trials && sidecar.unlockMinWins === unlockMinWins && sidecar.backupMinWins === backupMinWins,
    'growth-gates.json must specify 200 trials, 20 unlock wins and 10 backup wins');
  const entries = Object.entries(sidecar.gates ?? {});
  check(entries.length === expectedGates.size && entries.every(([key]) => expectedGates.has(key)),
    `growth-gates.json must cover exactly ${[...expectedGates.keys()].join(', ')}`);

  const stats = { present: true, gates: entries.length, recommended: 0, lowRateBackups: 0 };
  for (const [key, gate] of entries) {
    const label = `Sidecar gate ${key}`;
    check(`${gate.foeId}/${gate.tier}` === key && expectedGates.get(key) === gate.formId,
      `${label} has a mismatched foe, tier or form`);
    const bucket = bosses.get(gate.foeId)?.elites?.[gate.tier];
    check(bucket != null, `${label} has no legend-challenges elite bucket`);
    const allowed = new Set(route.startingForms);
    for (let tier = gate.tier - 1; tier >= 1; tier--) {
      const prerequisite = expectedGates.get(`${gate.foeId}/${tier}`);
      if (prerequisite != null) allowed.add(prerequisite);
    }

    for (const group of ['recommended', 'lowRateBackups']) {
      const options = list(gate[group], `${label}.${group}`);
      stats[group] += options.length;
      for (const [index, option] of options.entries()) {
        const location = `${label}.${group}[${index}] (${option.optionId})`;
        const recommended = group === 'recommended';
        checkResult(option, recommended ? unlockMinWins : backupMinWins, recommended ? trials : unlockMinWins - 1, location);
        if (!check(isTeam(option.ids) && new Set(option.ids).size === 6, `${location}.ids must contain six distinct IDs`)) continue;
        check(option.ids.every(id => !lockedForms.has(id) || allowed.has(id)), `${location} uses a locked form`);
        const builds = list(option.builds, `${location}.builds`);
        check(builds.length === 6 && builds.every((build, slot) => build.id === option.ids[slot]),
          `${location}.builds must match the six battle slots`);
        check(builds.every(build => !build.s && !build.shiny), `${location} uses a Shiny member`);

        const idsMatch = ids => ids.length === 6 && ids.every((id, slot) => id === option.ids[slot]);
        const zeroShiny = source => source?.monBuilds?.length === 6 && source.monBuilds.every(build => build.s === 0);
        const sourceConfirmed = option.sourceVariantIdx === 0
          ? bucket?.top10?.some(source => idsMatch(source.ids) && zeroShiny(source))
          : bucket?.squads?.some(squad => squad.compKey === option.sourceCompKey && idsMatch(squad.ids) &&
              squad.variants.some(source => source.variantIdx === option.sourceVariantIdx && zeroShiny(source)));
        check(sourceConfirmed, `${location} must reference a verified zero-Shiny source lineup`);
      }
    }
  }
  return stats;
}

const sidecar = v7 ? { present: true, skippedForV7: true } : validateSidecar();
const summary = {
  valid: errors.length === 0,
  route: {
    schemaVersion: route.schemaVersion ?? 1, baseline, tracks: trackCounts, gates: routeGates.length,
    clears: clears.length, dungeonChanges, squadChanges, finalSteadyR5,
    unlockedCount: routeGates.filter(gate => gate.unlocked).length,
    totalNodes: nodesByUid.size,
    ...(v3 ? {
      prereqRegular, prereqLegend, expNodes: trackCounts.exp ?? 0, expRelevelNodes, expTowerNodes,
      towerStartFloor: route.baseline?.towerAvgFloor ?? null,
      towerEndFloor: (lastNode ? lastNode.kpi : route.baseline)?.towerAvgFloor ?? null,
      towerEggsEnd: (lastNode ? lastNode.kpi : route.baseline)?.towerEggs ?? null
    } : {}),
    ...(v5 ? { expEliteNodes } : {}),
    ...(v6 ? { expBenchNodes, rebalanceCount, snapshotCount } : {}),
    ...(v7 ? {
      actions: v7ActionCount,
      stages: v7StageCount,
      replayedBattleSlots: v7ReplayedBattleSlots,
      eliteClears: (route.eliteClears || []).length,
      eliteGemsEarned: route.v7Meta?.eliteSummary?.eliteGemsEarned ?? 0,
      ugBreakthroughs: (route.ugBreakthroughs || []).length,
      ugSlot4Col: route.ugSlotMilestone?.atCol ?? null,
      arceusBranchReadOnly: Boolean(route.arceusBranch?.readOnly)
    } : {})
  },
  sidecar,
  errors
};
console.log(JSON.stringify(summary, null, 2));
if (!summary.valid) process.exitCode = 1;
