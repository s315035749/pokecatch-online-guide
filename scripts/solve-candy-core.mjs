// node scripts/solve-candy-core.mjs — 只生成历史核心池数据。大众推荐表由 import-candy-guide.mjs 导入。
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { canAddMon, createCandyContext, fitsCandyTier, isLegalCandyTeam, runCandyOnce } from './solve-candy-factory.mjs';

const docs = new URL('../docs/', import.meta.url);
const trials = 6;
const maxFloors = 200;

function readPool(build) {
  const guide = readFileSync(new URL('guide/core-pokemon-pools.md', docs), 'utf8');
  assert(guide.includes(build), `核心池与游戏版本不一致：${build}`);
  const section = guide.split(/^## 池 1：/m)[1]?.split(/^## 池 2：/m)[0];
  assert(section, '缺少终局核心池 1');
  const rows = [...section.matchAll(/^\| ([^|]+?) \| #(\d+) \| #(\d+) \|/gm)];
  const pool = new Map(rows.map(([, name, id, key]) => [Number(id), { name, key: Number(key) }]));
  const count = new Set([...pool.values()].map(m => m.key)).size;
  assert(section.startsWith(`${count} 个计数键，${pool.size} 个形态行`) && rows.length === pool.size, '核心池不完整');
  return pool;
}

async function solve(type, pool, build) {
  const { eng, g, getTaste } = await createCandyContext();
  assert.equal(eng.manifest.build, build);
  assert(g.CandyRun.TYPES.includes(type));
  const size = g.CONFIG.CANDY_RUN.TEAM;
  const profiles = new Map();
  for (const [id, { key }] of pool) {
    assert(g.Game.DEX[id] && !g.SPECIALS.noShiny(id), `检查核心形态 #${id}`);
    // 普通 Mega 和本体只能共用一种口味；独立捕获形态按各自键处理。
    const taste = getTaste(id);
    if (profiles.has(key)) {
      assert.equal(taste.boost, profiles.get(key).boost);
      assert.equal(taste.penalty, profiles.get(key).penalty);
    }
    profiles.set(key, taste);
  }
  const result = { type };
  for (const tier of ['r0', 'r5']) {
    const high = tier === 'r5';
    const members = new Map();
    for (const [id, { key }] of pool) {
      if (!fitsCandyTier(g, [id], tier)) continue;
      const { boost, penalty, cubesFed, value } = profiles.get(key);
      const spec = { id, level: 100, rank: high ? 5 : 0, shiny: high };
      if (high) spec.taste = { h: penalty, up: { [boost]: value }, n: cubesFed, sw: {} };
      members.set(id, spec);
    }
    const env = { badges: 'all', buffs: [], shinyDex: high ? 10 : 0, syncNodeRng: true };
    async function run(ids, day, fromFloor = 1) {
      const date = new Date(Date.UTC(2026, 11, day)).toISOString().slice(0, 10);
      const team = ids.map(id => members.get(id));
      const { maxFloorCleared: floor, got } = await runCandyOnce(eng,
        { type, date, fromFloor, maxFloors, team, env }, Date.parse(date) / 86400000 * 131);
      assert(Number.isInteger(floor) && floor >= fromFloor - 1 && floor < maxFloors, `${type}/${tier}: ${floor}`);
      return { floor, big: got['exp-candy-big'] ?? 0, xl: got['exp-candy-xl'] ?? 0, rare: got['rare-candy'] ?? 0 };
    }

    // 单卡初筛只比较后半程，整队选拔与复验都从第 1 层开始。
    const scores = [];
    for (const id of members.keys()) {
      const { floor } = await run([id], 1, high ? 66 : 46);
      scores.push({ id, floor });
    }
    const ranked = scores.sort((a, b) => b.floor - a.floor || a.id - b.id).map(m => m.id);
    const candidates = new Map();
    function add(order) {
      const ids = [];
      for (const id of order) {
        if (canAddMon(g, ids, id)) ids.push(id);
        if (ids.length === size) break;
      }
      assert(isLegalCandyTeam(g, ids) && fitsCandyTier(g, ids, tier));
      assert.equal(new Set(ids.map(id => pool.get(id).key)).size, size);
      candidates.set(ids.join(','), ids);
    }
    for (const lead of ranked.slice(0, 12)) add([lead, ...ranked.filter(id => id !== lead)]);
    for (let skip = 1; skip <= 4; skip++) add(ranked.slice(skip));
    const screened = [];
    for (const ids of candidates.values()) screened.push({ ids, ...(await run(ids, 2)) });
    const finalists = screened.sort((a, b) => b.floor - a.floor).slice(0, 4).map(c => c.ids);
    if (high && !finalists.some(ids => ids.join() === result.r0.ids.join())) finalists.push(result.r0.ids);

    // 两档各用同一组日期、种子实跑，先比总层数，同分时优先最低层数高的队。
    const verified = [];
    for (const ids of finalists) {
      const runs = [];
      for (let i = 0; i < trials; i++) runs.push(await run(ids, i + 3));
      const floors = runs.map(v => v.floor);
      verified.push({ ids, runs, sum: floors.reduce((a, b) => a + b), min: Math.min(...floors), max: Math.max(...floors) });
    }
    const best = verified.sort((a, b) => b.sum - a.sum || b.min - a.min)[0];
    const mean = field => Number((best.runs.reduce((n, r) => n + r[field], 0) / trials).toFixed(1));
    result[tier] = { ids: best.ids, avg: mean('floor'), min: best.min, max: best.max,
      big: mean('big'), xl: mean('xl'), rare: mean('rare') };
    if (high) result[tier].flavors = best.ids.map(id => profiles.get(pool.get(id).key).flavorZh);
    console.log(`${type}/${tier}: ${result[tier].avg}F`);
  }
  assert(result.r5.avg >= result.r0.avg, `${type}: 顶配低于裸 R0`);
  return result;
}

if (isMainThread) {
  const { gameVersion, build, types } = JSON.parse(readFileSync(new URL('.vitepress/data/meta.json', docs), 'utf8'));
  const pool = readPool(build);
  const keys = Object.keys(types);
  assert.equal(keys.length, 18);
  const results = [];
  let next = 0;
  async function work() {
    while (next < keys.length) {
      const index = next++;
      const type = keys[index];
      const row = await new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { type, pool, build } });
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', code => reject(new Error(`${type}: worker exited ${code}`)));
      });
      results[index] = { ...row, color: types[type].color, zh: types[type].zh };
    }
  }
  await Promise.all(Array.from({ length: Math.min(keys.length, Math.max(1, availableParallelism() - 2)) }, work));
  const used = new Set(results.flatMap(row => [...row.r0.ids, ...row.r5.ids]));
  const names = Object.fromEntries([...used].map(id => [id, pool.get(id).name]));
  const data = { gameVersion, build, trials, names, types: results };
  writeFileSync(new URL('.vitepress/data/candy-core.json', docs), JSON.stringify(data, null, 2) + '\n');
} else {
  const { type, pool, build } = workerData;
  parentPort.postMessage(await solve(type, pool, build));
}
