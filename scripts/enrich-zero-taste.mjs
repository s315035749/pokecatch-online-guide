/**
 * 在已有阵容上探测 0 异色、0 进阶、0 口味及其两两组合，另保留 0 口味稳过路径。
 * 新配置均用固定种子终验 100 局。分组与全局帕累托榜分别计算。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { createEngine, prepareZoneTrial, zoneStepOutcome } from '../../sim/core/engine.mjs';
import { canUseLegendLineup, getChallengeLegendPool } from './legend-lineup-rules.mjs';
import { challengePool, getGlobalLegendBossSpecs } from '../../sim/core/pools.mjs';
import { AXIS_DEFS, actualGemUnitOf, baseRarityTierOf, evalTeamCostV2, formatTeamCostSummaryV2, jointPeelBuilds } from './elite-cost-model.mjs';
import { MAX_SHINY_DEX_STEP, buildShinyDexReqs, createShinyDexApplier, normalizeBuildsShiny, shinyDexRegionOf, toMonBuildRecords } from './shiny-dex-helper.mjs';
import { QUOTA_KEYS, matchesQuota, quotaGroups, quotaKeyFor, searchQuotaKeys } from '../shared/challenge-quotas.mjs';
import { ELITE_RULE, FINAL_EVAL_RUNS, tasteSteps } from './elite-frontier.mjs';
import { buildVerifiedSquad, selectVerifiedFrontier } from './verified-frontier.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const DATA_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'legend-challenges.json');
const POKEDEX_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'pokedex-full.json');

const signature = (ids, builds) => `${ids.join(',')}|${builds.map((b) => `${+Boolean(b.s)}:${b.s ? b.sd : 0}:${b.t}:${b.r}`).join(',')}`;
const trialSeed = (foeId, elite, phase, trial) => (foeId * 5 + elite) * 1024 + phase * 256 + trial + 12000000;

const compareCost = (a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.avgKo - b.avgKo;
const quotaAxes = QUOTA_KEYS.map((key) => {
  const axis = AXIS_DEFS.find((a) => quotaKeyFor({
    zeroShiny: !a.allowShiny, zeroRank: !a.allowRank, zeroTaste: !a.allowTaste
  }) === key);
  const parents = QUOTA_KEYS.slice(0, 3).filter((k) => k !== key && matchesQuota(k, { axisCode: axis.code }));
  return { key, axis, parents };
});

// 两个增量脚本共用：先搜单项，再从两个单项分别去掉另一项，按实际配置去重。
export function searchQuotaVariants({ ids, metas, elite, mode = 'legend', chroma = false, maxTaste, entries, probe, verify }) {
  const searchKeys = searchQuotaKeys({ elite, mode, chroma });
  const known = new Map(entries.map((e) => [signature(ids, e.monBuilds), e]));
  const check = (builds) => {
    const sig = signature(ids, builds);
    if (!known.has(sig)) {
      const result = verify(builds);
      known.set(sig, result?.winRate >= 2 ? result : null);
    }
    return known.get(sig);
  };
  if (searchKeys.includes('zeroRank')) {
    const raw = metas.map(() => ({ s: false, sd: 0, t: 0, r: 0 }));
    if (probe(raw)) check(raw);
  }
  for (const { key, axis, parents } of quotaAxes) {
    if (!searchKeys.includes(key)) continue;
    const valid = [...known.values()].filter(Boolean).sort(compareCost);
    const current = valid.find((v) => matchesQuota(key, v));
    const seeds = new Map();
    const addSeed = (source) => {
      const builds = normalizeBuildsShiny(metas, source.map((b) => ({
        s: axis.allowShiny && Boolean(b.s), sd: axis.allowShiny ? b.sd : 0,
        t: axis.allowTaste ? b.t : 0, r: axis.allowRank ? b.r : 0
      })));
      seeds.set(signature(ids, builds), builds);
    };
    for (const parent of parents.length ? parents : [null]) {
      const sources = parent ? valid.filter((v) => matchesQuota(parent, v)) : valid;
      if (!sources.length) continue;
      addSeed(sources[0].monBuilds);
      addSeed(sources.reduce((best, v) => v.winRate > best.winRate ? v : best).monBuilds);
    }
    // 单项没有通过的种子时，双项仍从自身允许的最高配置独立探测。
    addSeed(metas.map((m) => ({ s: !m.isLegend, sd: MAX_SHINY_DEX_STEP, t: maxTaste, r: 5 })));
    let bestCost = current?.costScore ?? Infinity;
    for (const [sig, builds] of seeds) {
      if (known.has(sig) || !probe(builds)) continue;
      const peeled = jointPeelBuilds(metas, builds, probe, { ...axis, eliteCap: elite, maxSteps: 12 });
      if (evalTeamCostV2(metas, peeled) > bestCost) continue;
      const hit = check(peeled) || (evalTeamCostV2(metas, builds) <= bestCost && check(builds));
      if (hit) bestCost = Math.min(bestCost, hit.costScore);
    }
  }
}

// 补搜结束后再合并旧榜与各队的全部终验配置，避免提前裁剪，也不改变探测种子。
export function selectEnrichedRecommendations(squads, previousTop10) {
  const pool = new Map(previousTop10.map(entry => [signature(entry.ids, entry.monBuilds), entry]));
  for (const { ids, namesZh, isZeroLegend, variants } of squads) {
    for (const { variantIdx, isZeroShiny, isZeroTaste, isZeroRank, ...entry } of variants) {
      const key = signature(ids, entry.monBuilds);
      if (!pool.has(key)) pool.set(key, { ids, namesZh, isZeroLegend, ...entry });
    }
  }
  const byOrder = new Map();
  for (const entry of pool.values()) {
    const order = entry.ids.join(',');
    if (!byOrder.has(order)) byOrder.set(order, []);
    byOrder.get(order).push(entry);
  }
  const { top10, priority } = selectVerifiedFrontier([...pool.values()]);
  const updated = squads.map(sq => {
    const entries = byOrder.get(sq.ids.join(','));
    const selected = buildVerifiedSquad('legend', sq.compKey, entries, priority);
    return { ...sq, ...selected, rank: sq.rank };
  });
  return { top10, squads: updated };
}

// 被异色优化 Worker 导入时，不启动本脚本的调度器或注册第二个消息处理器。
const isEntry = process.argv[1] && path.relative(process.argv[1], fileURLToPath(import.meta.url)) === '';
if (isEntry && isMainThread) {
  const { validateElites } = await import('./validate-legend-challenges.mjs');
  const t0 = Date.now();
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  const allSpecs = getGlobalLegendBossSpecs(g);
  const specByFoe = new Map(allSpecs.map((s) => [s.foeId, s]));
  const roamZoneById = new Map((g.LegendZones.ROAM_ZONES || []).map((z) => [z.id, z]));

  const sampleArg = process.argv.find((a) => a.startsWith('--sample='));
  const sampleIds = sampleArg ? new Set(sampleArg.slice(9).split(',').map(Number).filter(Number.isFinite)) : null;

  const tasks = [];
  for (const b of data.bosses) {
    if (!b.hasElite || !b.elites) continue;
    if (sampleIds && !sampleIds.has(b.foeId)) continue;
    const baseSpec = specByFoe.get(b.foeId);
    const rz = roamZoneById.get(b.foeId);
    const spec = rz
      ? { foeId: b.foeId, zoneId: rz.id, kind: 'zone', region: rz.region, weather: rz.weather || null, when: null, moon: null }
      : baseSpec;
    for (let elite = 1; elite <= 5; elite++) {
      const bucket = b.elites[String(elite)];
      if (!bucket?.squads?.length) continue;
      tasks.push({ boss: b, spec, elite, bucket });
    }
  }

  tasks.sort((a, b) => b.elite - a.elite);
  const numWorkers = Math.min(22, Math.max(4, os.cpus().length - 2), tasks.length);
  console.log(`启动 ${numWorkers} 核增量补齐 ${tasks.length} 档六组实测变体（100 局固定种子）${sampleIds ? ' [抽样演练]' : ''}...`);

  const workers = [];
  const queue = [];
  const inflight = new Map();
  let nextId = 1;

  const drain = () => {
    for (const w of workers) {
      if (!w.busy && queue.length) {
        const item = queue.shift();
        w.busy = true;
        inflight.set(item.msg.id, item);
        w.postMessage(item.msg);
      }
    }
  };

  for (let i = 0; i < numWorkers; i++) {
    const w = new Worker(new URL(import.meta.url));
    w.busy = false;
    w.on('message', (res) => {
      w.busy = false;
      const p = inflight.get(res.id);
      inflight.delete(res.id);
      if (p) {
        if (res.ok) p.resolve(res.result);
        else p.reject(new Error(res.error));
      }
      drain();
    });
    w.on('error', (err) => console.error('Worker error:', err));
    workers.push(w);
  }

  const runTask = (payload) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      queue.push({ msg: { ...payload, id }, resolve, reject });
      drain();
    });

  let done = 0;
  let addedVariantsTotal = 0;
  try {
    await Promise.all(
      tasks.map(async (item) => {
        const res = await runTask({ spec: item.spec, elite: item.elite, bucket: item.bucket });
        item.boss.elites[String(item.elite)] = res.bucket;
        addedVariantsTotal += res.addedCount;
        done++;
        if (sampleIds || done === 1 || done % 15 === 0 || done === tasks.length) {
          const counts = QUOTA_KEYS.map((key) => `${key}:${res.bucket.quotaGroups[key].length}`).join(' ');
          console.log(
            `  进度 ${done}/${tasks.length} · ${item.boss.nameZh} E${item.elite} => +${res.addedCount}变体 | ${counts} [${((Date.now() - t0) / 1000).toFixed(1)}s]`
          );
        }
      })
    );
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }

  if (sampleIds) {
    console.log(`\n✓ 抽样演练完成（+${addedVariantsTotal} 变体，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s，未回写）`);
    process.exit(0);
  }

  data.prunedAt = new Date().toISOString();
  data.rules.elite = ELITE_RULE;
  const stats = validateElites(data, g);
  console.log('校验通过统计:', stats);

  fs.writeFileSync(DATA_PATH, JSON.stringify(data), 'utf8');
  const kb = (fs.statSync(DATA_PATH).size / 1024).toFixed(1);
  console.log(`\n✓ 已回写六组配置 ${DATA_PATH} (${kb} KB，新增 ${addedVariantsTotal} 个 100 局实测变体，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
} else if (isEntry) {
  const pokedexTasteMap = new Map();
  {
    const pd = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
    for (const p of pd.list || []) {
      if (p.tasteRec?.main) pokedexTasteMap.set(p.id, p.tasteRec.main.startsWith('辣') ? 'atk' : 'spa');
    }
  }

  const eng = await createEngine({ autoUpdate: false, indexStoryForSimulation: true });
  const g = eng.g;
  g.Game.load();
  g.Game.save = () => {};
  for (const rz of g.LegendZones.ROAM_ZONES || []) {
    if (!g.LegendZones.ZONES.some((z) => z.id === rz.id)) g.LegendZones.ZONES.push(rz);
  }

  const TASTE_STEPS = tasteSteps(g.TASTES);
  const MAX_TASTE_IDX = TASTE_STEPS.length - 1;
  const LEGEND_SET = new Set(
    Object.values(g.Game.DEX || {})
      .filter((d) => d?.id && (d.legendary || d.mythical))
      .map((d) => d.id)
  );

  function findMoonTimestamps() {
    const base = Date.UTC(2026, 10, 27, 12, 0, 0);
    let fullMs = null;
    let newMs = null;
    for (let d = 0; d < 45; d++) {
      const t = base + d * 86400_000;
      g.Game.setClock(t);
      const m = g.LegendZones.moon();
      if (m === 'full' && !fullMs) fullMs = t;
      if (m === 'new' && !newMs) newMs = t;
      if (fullMs && newMs) break;
    }
    return { fullMs, newMs };
  }
  const MOON = findMoonTimestamps();

  function buildZoneEnv(spec) {
    const env = { time: Date.UTC(2026, 10, 27, 12) };
    if (spec.when === 'day') env.daytime = 'day';
    else if (spec.when === 'night') env.daytime = 'night';
    if (spec.moon === 'full') env.time = MOON.fullMs;
    else if (spec.moon === 'new') env.time = MOON.newMs;
    env.weather = spec.weather || 'clear';
    return env;
  }

  function getMonMetaForBoss(id, foeTypes) {
    const dex = g.Game.DEX[id] || {};
    const st = dex.stats || { atk: 100, spa: 100 };
    const isLegend = Boolean(dex.legendary || dex.mythical);
    let mainOff = pokedexTasteMap.get(id) ?? null;
    if (!mainOff) {
      mainOff = st.atk >= st.spa ? 'atk' : 'spa';
      if (foeTypes?.length) {
        const tmpMon = g.Game.makeMon(id, g.CONFIG.MAX_LEVEL, { shiny: false });
        const mv = g.Game.bestMoveAgainst(tmpMon, foeTypes);
        if (mv?.cat === 'phys') mainOff = 'atk';
        else if (mv?.cat === 'spec') mainOff = 'spa';
      }
    }
    const dump = mainOff === 'atk' ? 'spa' : 'atk';
    const flavorZh = mainOff === 'atk' ? '辣' : '涩';
    const gemCost = actualGemUnitOf(g, id);
    return { id, isLegend, isMega: g.FORMS.isMega(id), mainOff, dump, flavorZh, gemCost,
      actualGemCost: gemCost, baseRarityTier: baseRarityTierOf(g, id), sreg: shinyDexRegionOf(g, id) };
  }
  const applyShinyDex = createShinyDexApplier(g);
  function deriveTierMeta(builds) {
    const maxR = Math.max(...builds.map((b) => b.r || 0));
    if (maxR > 0) return { idx: 2 + maxR, key: `shiny_R${maxR}`, label: `R${maxR}` };
    if (builds.some((b) => b.s)) return { idx: 2, key: 'shiny_R0', label: '闪·R0' };
    if (builds.some((b) => b.t > 0)) return { idx: 1, key: 'taste20_R0', label: '口味·R0' };
    return { idx: 0, key: 'raw_R0', label: '裸面板 R0' };
  }
  function makeTasteObj(meta, tIdx) {
    if (tIdx <= 0) return null;
    const step = TASTE_STEPS[Math.min(MAX_TASTE_IDX, tIdx)];
    return { h: meta.dump, up: { [meta.mainOff]: step.n }, sw: {}, n: Math.max(0, step.k) };
  }
  function applyTeamToState(ids, metas, builds, region, zoneId) {
    applyShinyDex(metas, builds);
    const G = g.Game, S = G.S;
    S.mons = [];
    S.team = [];
    for (let i = 0; i < ids.length; i++) {
      const b = builds[i], m = metas[i];
      const mon = G.makeMon(ids[i], g.CONFIG.MAX_LEVEL, { shiny: m.isLegend ? false : Boolean(b.s) });
      mon.uid = `sim_${i + 1}`;
      mon.reg = region;
      mon.rank = b.r;
      const taste = makeTasteObj(m, b.t);
      if (taste) mon.taste = taste;
      mon.hp = G.maxHp(mon);
      S.mons.push(mon);
      S.team.push(mon.uid);
    }
    S.road = [...S.team];
    S.zoneTeams = S.zoneTeams || {};
    S.zoneTeams[zoneId] = [...S.team];
  }
  function runFastSingleBattle(zone, foeId, elite, teamLen) {
    const { Game: G, Adventure: Adv } = g;
    prepareZoneTrial(g, zone, foeId, { elite });
    const adv = Adv.state;
    let cleared = false, totalTurns = 0, lastMeter = null;
    for (let steps = 0; steps < 4000; steps++) {
      if (adv.pending) { adv.pending = null; adv.node++; continue; }
      const hadBattle = !!adv.battle;
      const prevTurn = adv.battle?.turn || 0;
      const evs = Adv.step();
      const afterTurn = Adv.state.battle?.turn || 0;
      if (afterTurn > prevTurn) totalTurns += afterTurn - prevTurn;
      else if (hadBattle && !Adv.state.battle && evs.some((e) => e.type === 'attack' || e.type === 'victory' || e.type === 'defeat')) totalTurns += 1;
      for (const ev of evs) if (ev.type === 'meter') lastMeter = ev;
      const outcome = zoneStepOutcome(evs);
      if (outcome) cleared = outcome.cleared;
      if (outcome || !adv.zone) break;
    }
    let ko = 0, bossHp = 0;
    if (lastMeter?.rows?.length) {
      bossHp = lastMeter.bossHp || 0;
      ko = lastMeter.rows.filter((x) => x.ko).length;
    } else {
      ko = Math.max(0, teamLen - G.S.mons.filter((m) => m.hp > 0).length);
    }
    return { cleared, totalTurns, ko, bossHp };
  }

  const probeCache = new Map();
  function evalPassFast(zone, spec, elite, ids, metas, builds, runs, minWins) {
    const key = `${signature(ids, builds)}|${runs}:${minWins}`;
    if (probeCache.has(key)) return probeCache.get(key);
    const maxLosses = runs - minWins;
    let wins = 0, losses = 0;
    for (let i = 0; i < runs; i++) {
      applyTeamToState(ids, metas, builds, spec.region, zone.id);
      eng.setSeed(trialSeed(spec.foeId, elite, 0, i));
      const r = runFastSingleBattle(zone, spec.foeId, elite, ids.length);
      if (r.cleared) { if (++wins >= minWins) break; }
      else if (++losses > maxLosses) break;
    }
    probeCache.set(key, wins >= minWins);
    return wins >= minWins;
  }

  function evalFullFast(zone, spec, elite, ids, metas, builds) {
    let wins = 0, totalTurns = 0, totalKo = 0, bossHp = 0;
    for (let i = 0; i < FINAL_EVAL_RUNS; i++) {
      applyTeamToState(ids, metas, builds, spec.region, zone.id);
      eng.setSeed(trialSeed(spec.foeId, elite, 1, i));
      const r = runFastSingleBattle(zone, spec.foeId, elite, ids.length);
      if (r.cleared) wins++;
      totalTurns += r.totalTurns;
      totalKo += r.ko;
      if (r.bossHp) bossHp = r.bossHp;
    }
    return {
      wins,
      winRate: +((wins / FINAL_EVAL_RUNS) * 100).toFixed(1),
      avgKo: +(totalKo / FINAL_EVAL_RUNS).toFixed(2),
      avgTurns: +(totalTurns / FINAL_EVAL_RUNS).toFixed(1),
      bossHp
    };
  }

  function fastPeelZeroTaste(zone, spec, elite, ids, metas, startBuilds, runs, minWins) {
    let builds = startBuilds.map((b) => ({ ...b }));
    const tryCommit = (nb) => {
      if (evalPassFast(zone, spec, elite, ids, metas, nb, runs, minWins)) {
        builds = nb;
        return true;
      }
      return false;
    };
    if (builds.slice(3).some((b) => b.r > 0 || b.s)) {
      if (!tryCommit(builds.map((b, i) => (i >= 3 ? { s: false, t: 0, r: 0 } : { ...b })))) {
        if (!tryCommit(builds.map((b, i) => (i >= 4 ? { s: false, t: 0, r: 0 } : { ...b })))) {
          tryCommit(builds.map((b, i) => (i === 5 ? { s: false, t: 0, r: 0 } : { ...b })));
        }
      }
    }
    if (builds.filter((b, i) => !metas[i].isLegend && b.r > 0).length > 1) {
      tryCommit(builds.map((b, i) => (!metas[i].isLegend ? { ...b, r: 0 } : { ...b })));
    }
    const rankSlots = builds
      .map((b, idx) => ({ idx, r: b.r, unit: metas[idx].gemCost * 10 }))
      .filter((x) => x.r > 0)
      .sort((a, b) => b.unit - a.unit || b.idx - a.idx);
    for (const { idx, r } of rankSlots.slice(0, 4)) {
      if (tryCommit(builds.map((b, i) => (i === idx ? { ...b, r: 0 } : { ...b })))) continue;
      if (r >= 2) {
        const mid = r >> 1;
        if (!tryCommit(builds.map((b, i) => (i === idx ? { ...b, r: mid } : { ...b }))) && r >= 3) {
          tryCommit(builds.map((b, i) => (i === idx ? { ...b, r: r - 1 } : { ...b })));
        }
      }
    }
    if (builds.some((b) => b.s)) {
      tryCommit(builds.map((b) => ({ ...b, s: false })));
    }
    return builds;
  }

  function toVariant(ids, metas, builds, vr) {
    const monBuilds = toMonBuildRecords(metas, builds, TASTE_STEPS);
    const tierMeta = deriveTierMeta(builds);
    return {
      variantIdx: 1,
      tierIdx: tierMeta.idx,
      tierKey: tierMeta.key,
      tierLabel: tierMeta.label,
      winRate: vr.winRate,
      avgKo: vr.avgKo,
      avgTurns: vr.avgTurns,
      bossHp: vr.bossHp || 0,
      costScore: evalTeamCostV2(metas, builds),
      ...formatTeamCostSummaryV2(metas, builds, { includeRankMaterials: true }),
      shinyDexReqs: buildShinyDexReqs(metas, builds),
      isZeroShiny: monBuilds.every((b) => b.s === 0),
      isZeroTaste: monBuilds.every((b) => b.t === 0),
      isZeroRank: monBuilds.every((b) => b.r === 0),
      monBuilds
    };
  }

  const NO_TASTE_NS_LADDER = [0, 1, 2, 3, 4, 5].map((r) => ({ s: false, t: 0, r }));
  const NO_TASTE_SH_LADDER = [0, 1, 2, 3, 4, 5].map((r) => ({ s: true, t: 0, r }));

  async function enrichBucket(task) {
    const { spec, elite, bucket } = task;
    probeCache.clear();
    const zone = g.LegendZones.get(spec.zoneId);
    const available = new Set(getChallengeLegendPool(g, challengePool(g, { representatives: false }), { ...spec, elite }));
    for (const { ids } of [...bucket.squads, ...bucket.top10]) {
      if (ids.length !== 6 || !ids.every(id => available.has(id)) || !canUseLegendLineup(g, ids)) {
        throw new Error('Incompatible lineup, regenerate this bucket before enrichment: ' + ids.join(','));
      }
    }
    const foeTypes = g.Game.DEX[spec.foeId]?.types || [];
    const metasFor = (ids) => ids.map((id) => getMonMetaForBoss(id, foeTypes));

    const initTeam = bucket.squads[0].ids.map((id) => ({ id, level: 100, shiny: false, rank: 0, reg: spec.region }));
    await eng.runOnce(
      { mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite, team: initTeam, env: buildZoneEnv(spec) },
      210000 + spec.foeId * 59 + elite * 521,
      false
    );

    const makeBuildsFromStep = (metas, step) =>
      metas.map(m => ({ s: !m.isLegend && step.s, sd: !m.isLegend && step.s ? 10 : 0, t: step.t, r: step.r }));

    const bsearch = (ids, metas, ladder, loInit, hiInit, runs, minWins) => {
      if (!evalPassFast(zone, spec, elite, ids, metas, makeBuildsFromStep(metas, ladder[hiInit]), runs, minWins)) return -1;
      let lo = loInit, hi = hiInit;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (evalPassFast(zone, spec, elite, ids, metas, makeBuildsFromStep(metas, ladder[mid]), runs, minWins)) hi = mid;
        else lo = mid + 1;
      }
      return hi;
    };

    let addedCount = 0;
    const candidateSquads = [];
    for (const sq of bucket.squads) {
      const ids = sq.ids;
      const metas = metasFor(ids);
      const varMap = new Map();
      for (const v of sq.variants) {
        const nv = {
          ...v,
          isZeroShiny: v.monBuilds.every((b) => b.s === 0),
          isZeroTaste: v.monBuilds.every((b) => b.t === 0),
          isZeroRank: v.monBuilds.every((b) => b.r === 0)
        };
        varMap.set(signature(ids, nv.monBuilds), nv);
      }

      const failed = new Set();
      const evalAndAdd = (builds) => {
        const key = signature(ids, builds);
        if (varMap.has(key)) return varMap.get(key);
        if (failed.has(key)) return null;
        const vr = evalFullFast(zone, spec, elite, ids, metas, builds);
        if (vr.wins < 2) {
          failed.add(key);
          return null;
        }
        const v = toVariant(ids, metas, builds, vr);
        varMap.set(key, v);
        addedCount++;
        return v;
      };

      const existingNt = [...varMap.values()].filter((v) => v.isZeroTaste);
      let bestNtWr = existingNt.length ? Math.max(...existingNt.map((v) => v.winRate)) : 0;

      // 1. 补齐全队 0 异色 + 0 口味路径（最低首通 + ≥80% 稳过）
      const nsNtFirst = bsearch(ids, metas, NO_TASTE_NS_LADDER, 0, 5, 8, 1);
      if (nsNtFirst !== -1) {
        if (!existingNt.some((v) => v.isZeroShiny)) {
          const startLow = makeBuildsFromStep(metas, NO_TASTE_NS_LADDER[nsNtFirst]);
          const peeled = nsNtFirst === 0 ? startLow : fastPeelZeroTaste(zone, spec, elite, ids, metas, startLow, 10, 2);
          let lowV = evalAndAdd(peeled);
          if (!lowV) lowV = evalAndAdd(startLow);
          if (lowV) bestNtWr = Math.max(bestNtWr, lowV.winRate);
        }
        if (bestNtWr < 80) {
          const nsNtSteady = bsearch(ids, metas, NO_TASTE_NS_LADDER, nsNtFirst, 5, 10, 9);
          const steadyIdx = nsNtSteady !== -1 ? nsNtSteady : 5;
          const startSteady = makeBuildsFromStep(metas, NO_TASTE_NS_LADDER[steadyIdx]);
          let hiV = null;
          if (nsNtSteady !== -1) {
            const peeledHi = fastPeelZeroTaste(zone, spec, elite, ids, metas, startSteady, 12, 11);
            hiV = evalAndAdd(peeledHi);
            if (!hiV || hiV.winRate < 80) {
              const rawHi = evalAndAdd(startSteady);
              if (rawHi && (!hiV || rawHi.winRate > hiV.winRate)) hiV = rawHi;
            }
          } else {
            hiV = evalAndAdd(startSteady);
          }
          if (hiV) bestNtWr = Math.max(bestNtWr, hiV.winRate);
        }
      }

      // 2. 若 0 闪 + 0 口味无解或未达 80% 稳过，补探非传说闪 + 0 口味路径
      const hasNonLeg = metas.some((m) => !m.isLegend);
      if (hasNonLeg && (nsNtFirst === -1 || bestNtWr < 80)) {
        const shNtFirst = bsearch(ids, metas, NO_TASTE_SH_LADDER, 0, 5, 8, 1);
        if (shNtFirst !== -1) {
          if (nsNtFirst === -1) {
            const startLow = makeBuildsFromStep(metas, NO_TASTE_SH_LADDER[shNtFirst]);
            const peeled = fastPeelZeroTaste(zone, spec, elite, ids, metas, startLow, 10, 2);
            const lowV = evalAndAdd(peeled) || evalAndAdd(startLow);
            if (lowV) bestNtWr = Math.max(bestNtWr, lowV.winRate);
          }
          if (bestNtWr < 80) {
            const shNtSteady = bsearch(ids, metas, NO_TASTE_SH_LADDER, shNtFirst, 5, 10, 9);
            const steadyIdx = shNtSteady !== -1 ? shNtSteady : 5;
            const startSteady = makeBuildsFromStep(metas, NO_TASTE_SH_LADDER[steadyIdx]);
            if (shNtSteady !== -1) {
              const peeledHi = fastPeelZeroTaste(zone, spec, elite, ids, metas, startSteady, 12, 11);
              const hiV = evalAndAdd(peeledHi);
              if (!hiV || hiV.winRate < 80) evalAndAdd(startSteady);
            } else {
              evalAndAdd(startSteady);
            }
          }
        }
      }

      searchQuotaVariants({
        ids, metas, elite: Number(spec.effectiveElite ?? elite), chroma: Number(spec.chroma ?? 0) > 0,
        maxTaste: MAX_TASTE_IDX, entries: [...varMap.values()],
        probe: (builds) => evalPassFast(zone, spec, elite, ids, metas, builds, 8, 1),
        verify: evalAndAdd
      });

      candidateSquads.push({ ...sq, variants: [...varMap.values()] });
    }

    const { top10: newTop10, squads: updatedSquads } = selectEnrichedRecommendations(candidateSquads, bucket.top10);
    const best = newTop10[0];

    return {
      addedCount,
      bucket: {
        ...bucket,
        minTierKey: best.tierKey,
        minTierLabel: best.tierLabel,
        minCostSummary: best.costSummary,
        minCostScore: best.costScore,
        bossHp: best.bossHp || bucket.bossHp,
        top10: newTop10,
        squads: updatedSquads,
        quotaGroups: quotaGroups(updatedSquads)
      }
    };
  }

  parentPort.on('message', async (task) => {
    try {
      const result = await enrichBucket(task);
      parentPort.postMessage({ id: task.id, ok: true, result });
    } catch (err) {
      parentPort.postMessage({ id: task.id, ok: false, error: err?.stack || err?.message || String(err) });
    }
  });
}
