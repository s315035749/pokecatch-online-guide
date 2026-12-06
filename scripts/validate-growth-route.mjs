import { existsSync, readFileSync } from 'node:fs';

const dataDir = new URL('../docs/.vitepress/data/', import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, dataDir), 'utf8'));
const trials = 200;
const unlockMinWins = 20;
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
  if (v6Meta?.certificates) {
    check(v6Meta.certificates.ug?.uniqueUids === 36,
      `v6Meta.certificates.ug.uniqueUids must be 36; got ${v6Meta.certificates.ug?.uniqueUids}`);
    check(v6Meta.certificates.bloc?.leaksRemaining === 0,
      `v6Meta.certificates.bloc.leaksRemaining must be 0; got ${v6Meta.certificates.bloc?.leaksRemaining}`);
    check(v6Meta.certificates.candy?.leaksRemaining === 0,
      `v6Meta.certificates.candy.leaksRemaining must be 0; got ${v6Meta.certificates.candy?.leaksRemaining}`);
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
    const memberIds = list(gate.members, `${label}.members`).map(member => member.id);
    check(isTeam(memberIds) && new Set(memberIds).size === 6, `${label}.members must contain six distinct IDs`);
    if (v3 && gate.opening) checkOpeningCoverage(memberIds, `${label}.members`);
    checkResult(gate, gate.isLowRateBackup ? backupMinWins : unlockMinWins,
      gate.isLowRateBackup ? unlockMinWins - 1 : trials, label);
    check(!gate.isLowRateBackup || !gate.unlocked || startingForms.has(gate.id), `${label} cannot unlock from a low-rate backup`);
    for (const [index, option] of list(gate.lowRateBackups, `${label}.lowRateBackups`).entries()) {
      checkResult(option, backupMinWins, unlockMinWins - 1, `${label}.lowRateBackups[${index}]`);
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
  for (const [index, milestone] of list(route.grid.ugMilestones, 'grid.ugMilestones').entries()) {
    const label = `grid.ugMilestones[${index}]`;
    check([350, 500].includes(milestone?.floor), `${label}.floor must be 350 or 500; got ${milestone?.floor}`);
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
  if (v2) checkResult(clear, unlockMinWins, trials, label);
  squadChanges += checkChanges(clear.squadChanges, `${label}.squadChanges`, v2);
}

for (const node of nodesByUid.values()) {
  if (lockedForms.has(node.id) && !startingForms.has(node.id)) {
    check(node.col > unlockNodes.get(node.id)?.col, `${node.uid} trains form ${node.id} before it unlocks`);
  }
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
  // 终态三副本快照与顶部 KPI 守恒校验（杜绝冻结节点 0 卡片）
  const finalSnap = snapshots.at(-1);
  if (finalSnap && lastNode?.kpi) {
    const snapUgSum = (finalSnap.ugDetails ?? []).reduce((s, u) => s + (u.dailyShards ?? 0), 0);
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

const sidecar = validateSidecar();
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
    ...(v6 ? { expBenchNodes, rebalanceCount, snapshotCount } : {})
  },
  sidecar,
  errors
};
console.log(JSON.stringify(summary, null, 2));
if (!summary.valid) process.exitCode = 1;
