/**
 * 6 核上限 10 档异色图鉴（SHINY_DEX: +2%~+20%）全量优化调度器
 * 支持：
 *   node site/scripts/optimize-shiny-dex.mjs                  # 依次优化 league + mega-raid + legend 全部 370 桶
 *   node site/scripts/optimize-shiny-dex.mjs --only=league    # 仅优化联盟精英 30 桶
 *   node site/scripts/optimize-shiny-dex.mjs --only=mega-raid # 仅优化传说超级团体战 40 桶
 *   node site/scripts/optimize-shiny-dex.mjs --only=legend    # 仅优化全局神兽精英 300 桶
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { getGlobalLegendBossSpecs } from '../../sim/core/pools.mjs';
import { FINAL_EVAL_RUNS } from './elite-frontier.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(SITE_DIR, 'docs', '.vitepress', 'data');
const WORKER_PATH = path.resolve(__dirname, 'shiny-dex-worker.mjs');

const NUM_WORKERS = Math.min(6, Math.max(2, Math.floor(os.cpus().length / 4)));

class WorkerPool {
  constructor(size) {
    this.workers = [];
    this.queue = [];
    this.inflight = new Map();
    this.nextId = 1;
    for (let i = 0; i < size; i++) {
      const w = new Worker(WORKER_PATH);
      w.busy = false;
      w.on('message', (msg) => {
        w.busy = false;
        const p = this.inflight.get(msg.id);
        this.inflight.delete(msg.id);
        if (p) {
          if (msg.ok) p.resolve(msg.result);
          else p.reject(new Error(msg.error));
        }
        this._drain();
      });
      w.on('error', (err) => console.error('ShinyDex worker error:', err));
      this.workers.push(w);
    }
  }
  run(task) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.queue.push({ task: { ...task, id }, resolve, reject });
      this._drain();
    });
  }
  _drain() {
    for (const w of this.workers) {
      if (!w.busy && this.queue.length) {
        const item = this.queue.shift();
        w.busy = true;
        this.inflight.set(item.task.id, { resolve: item.resolve, reject: item.reject });
        w.postMessage(item.task);
      }
    }
  }
  async close() {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}

function summarizeShiny(buckets) {
  let top10Shiny = 0;
  let variantShiny = 0;
  let minCostImproved = 0;
  let steadyImproved = 0;
  for (const { before, after } of buckets) {
    if (after.minCostScore < before.minCostScore) minCostImproved++;
    const beforeMaxWr = Math.max(0, ...(before.top10 || []).map((t) => t.winRate || 0));
    const afterMaxWr = Math.max(0, ...(after.top10 || []).map((t) => t.winRate || 0));
    if (beforeMaxWr < 80 && afterMaxWr >= 80) steadyImproved++;
    for (const t of after.top10 || []) {
      if (t.monBuilds?.some((b) => b.s)) top10Shiny++;
    }
    for (const sq of after.squads || []) {
      for (const v of sq.variants || []) {
        if (v.monBuilds?.some((b) => b.s)) variantShiny++;
      }
    }
  }
  return { top10Shiny, variantShiny, minCostImproved, steadyImproved };
}

async function optimizeLeague(pool) {
  const filePath = path.join(DATA_DIR, 'league-challenges.json');
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const t0 = Date.now();
  const tasks = [];
  for (const reg of data.leagues || []) {
    for (const ek of ['1', '2', '3', '4', '5']) {
      if (!reg.elites?.[ek]) continue;
      tasks.push({ reg, ek, elite: Number(ek), before: reg.elites[ek] });
    }
  }
  console.log(`\n=== [league] 启动 ${NUM_WORKERS} 核优化联盟精英（${tasks.length} 桶） ===`);
  let done = 0;
  const comparisons = [];
  await Promise.all(
    tasks.map(async (item) => {
      const res = await pool.run({
        mode: 'league',
        region: item.reg.region,
        elite: item.elite,
        bucket: item.before
      });
      item.reg.elites[item.ek] = res.bucket;
      comparisons.push({ before: item.before, after: res.bucket });
      done++;
      const improved = res.bucket.minCostScore < item.before.minCostScore ? ` ↓(${item.before.minCostScore}->${res.bucket.minCostScore})` : '';
      if (res.newShinyCount > 0 || done % 5 === 0 || done === tasks.length) {
        console.log(
          `  [league ${done}/${tasks.length}] ${item.reg.regionZh} E${item.elite}: ${res.bucket.minCostSummary}${improved} (新闪解 ${res.newShinyCount}) [${((Date.now() - t0) / 1000).toFixed(1)}s]`
        );
      }
    })
  );
  data.generatedAt = new Date().toISOString();
  if (data.rules?.elite) {
    data.rules.elite = `联盟精英 I–V 阶：全 6 区通池（#1–#721 含 Mega），每队最多 1 只传说或幻兽、最多 1 只 Mega，传说与幻兽仅限非闪光形态。非传说异色按所属地区异色图鉴完成度提供 10%–100% 共 10 档 +2%–+20% 全属性加成（Mega 按基础种所属地区计算），配置按最低所需图鉴档位精确标注。口味按图鉴推荐方向分 17 档，另有无口味档。每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局，至少 2 胜入围。`;
  }
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
  const st = summarizeShiny(comparisons);
  console.log(
    `✓ [league] 完成 (${((Date.now() - t0) / 1000).toFixed(1)}s)：首通降本 ${st.minCostImproved} 桶 · 新解锁≥80%稳过 ${st.steadyImproved} 桶 · Top10含闪 ${st.top10Shiny} 条 · 变体含闪 ${st.variantShiny} 条`
  );
}

async function optimizeMegaRaid(pool, g) {
  const filePath = path.join(DATA_DIR, 'mega-raid-challenges.json');
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const t0 = Date.now();
  const rotationIds = [...(g.MegaRaid?.BOSSES || [])];
  const tasks = [];
  for (const boss of data.bosses || []) {
    const idx = rotationIds.indexOf(boss.foeId);
    const z = g.LegendZones.get(boss.foeId);
    if (!z) throw new Error(`Missing MegaRaid zone for ${boss.foeId}`);
    const rotationTime = Date.UTC(2026, 11, 1, 12) + Math.max(0, idx) * 7 * 86400_000;
    const spec = {
      foeId: boss.foeId,
      zoneId: z.id,
      kind: 'zone',
      region: z.region || 'kalos',
      weather: z.weather || null,
      when: null,
      moon: null,
      time: rotationTime
    };
    for (const ek of ['1', '2', '3', '4', '5']) {
      if (!boss.elites?.[ek]) continue;
      tasks.push({ boss, spec, ek, elite: Number(ek), before: boss.elites[ek] });
    }
  }
  console.log(`\n=== [mega-raid] 启动 ${NUM_WORKERS} 核优化传说超级团体战（${tasks.length} 桶） ===`);
  let done = 0;
  const comparisons = [];
  await Promise.all(
    tasks.map(async (item) => {
      const res = await pool.run({
        mode: 'mega-raid',
        spec: item.spec,
        elite: item.elite,
        bucket: item.before
      });
      item.boss.elites[item.ek] = res.bucket;
      comparisons.push({ before: item.before, after: res.bucket });
      done++;
      const improved = res.bucket.minCostScore < item.before.minCostScore ? ` ↓(${item.before.minCostScore}->${res.bucket.minCostScore})` : '';
      if (res.newShinyCount > 0 || done % 5 === 0 || done === tasks.length) {
        console.log(
          `  [mega-raid ${done}/${tasks.length}] ${item.boss.nameZh} E${item.elite}: ${res.bucket.minCostSummary}${improved} (新闪解 ${res.newShinyCount}) [${((Date.now() - t0) / 1000).toFixed(1)}s]`
        );
      }
    })
  );
  data.generatedAt = new Date().toISOString();
  if (data.rules?.elite) {
    data.rules.elite = `传说超级团体战（每周二巴黎时间轮换，共 8 只）：需通关卡洛斯联盟并持有对应基础传说/幻兽。直入精英 I–V 阶，全 6 区通池（#1–#721 含 Mega，排除目标同基础物种与世界 Boss 阿尔宙斯），每队限 1 只传说或幻兽、最多 1 只 Mega（传说与幻兽仅限非闪光形态）。非传说异色按所属地区异色图鉴完成度提供 10%–100% 共 10 档 +2%–+20% 全属性加成（Mega 按基础种所属地区计算），配置按最低所需图鉴档位精确标注。I 阶首通直接获得普通 Mega/原始形态，II/IV/V 阶获对应属性至尊宝石，III 阶解锁边框，V 阶后解锁闪光捕获战。每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局，至少 2 胜入围。`;
  }
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
  const st = summarizeShiny(comparisons);
  console.log(
    `✓ [mega-raid] 完成 (${((Date.now() - t0) / 1000).toFixed(1)}s)：首通降本 ${st.minCostImproved} 桶 · 新解锁≥80%稳过 ${st.steadyImproved} 桶 · Top10含闪 ${st.top10Shiny} 条 · 变体含闪 ${st.variantShiny} 条`
  );
}

async function optimizeLegend(pool, g) {
  const filePath = path.join(DATA_DIR, 'legend-challenges.json');
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const t0 = Date.now();
  const allSpecs = getGlobalLegendBossSpecs(g);
  const specByFoe = new Map(allSpecs.map((s) => [s.foeId, s]));
  const roamZoneById = new Map((g.LegendZones.ROAM_ZONES || []).map((z) => [z.id, z]));

  const tasks = [];
  for (const boss of data.bosses || []) {
    if (!boss.elites) continue;
    const baseSpec = specByFoe.get(boss.foeId);
    const rz = roamZoneById.get(boss.foeId);
    const eliteSpec = rz
      ? {
          foeId: boss.foeId,
          zoneId: rz.id,
          kind: 'zone',
          region: rz.region,
          weather: rz.weather || null,
          when: null,
          moon: null
        }
      : baseSpec;
    if (!eliteSpec) continue;
    for (const ek of ['1', '2', '3', '4', '5']) {
      if (!boss.elites[ek]) continue;
      tasks.push({ boss, spec: eliteSpec, ek, elite: Number(ek), before: boss.elites[ek] });
    }
  }
  console.log(`\n=== [legend] 启动 ${NUM_WORKERS} 核优化全局神兽精英（${tasks.length} 桶） ===`);
  let done = 0;
  const comparisons = [];
  await Promise.all(
    tasks.map(async (item) => {
      const res = await pool.run({
        mode: 'boss',
        spec: item.spec,
        elite: item.elite,
        bucket: item.before
      });
      item.boss.elites[item.ek] = res.bucket;
      comparisons.push({ before: item.before, after: res.bucket });
      done++;
      const improved = res.bucket.minCostScore < item.before.minCostScore ? ` ↓(${item.before.minCostScore}->${res.bucket.minCostScore})` : '';
      if (res.newShinyCount > 0 || done % 15 === 0 || done === tasks.length) {
        console.log(
          `  [legend ${done}/${tasks.length}] ${item.boss.nameZh} E${item.elite}: ${res.bucket.minCostSummary}${improved} (新闪解 ${res.newShinyCount}) [${((Date.now() - t0) / 1000).toFixed(1)}s]`
        );
      }
      if (done % 30 === 0 && done < tasks.length) {
        data.generatedAt = new Date().toISOString();
        fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
      }
    })
  );
  data.generatedAt = new Date().toISOString();
  if (data.rules?.elite) {
    data.rules.elite = `精英 I–V 阶：全 6 区通池（#1–#721 含 Mega），每队最多 1 只传说或幻兽、最多 1 只 Mega，传说与幻兽仅限非闪光形态。非传说异色按所属地区异色图鉴完成度提供 10%–100% 共 10 档 +2%–+20% 全属性加成（Mega 归属卡洛斯），配置按最低所需图鉴档位精确标注。口味按图鉴推荐方向分 17 档，另有无口味档。每档提供多套差异化 6 人阵容（优先覆盖全队 0 异色、纯非传说与 ≥80% 稳过解），每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局，至少 2 胜入围。`;
  }
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
  const st = summarizeShiny(comparisons);
  console.log(
    `✓ [legend] 完成 (${((Date.now() - t0) / 1000).toFixed(1)}s)：首通降本 ${st.minCostImproved} 桶 · 新解锁≥80%稳过 ${st.steadyImproved} 桶 · Top10含闪 ${st.top10Shiny} 条 · 变体含闪 ${st.variantShiny} 条`
  );
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const targets = onlyArg ? onlyArg.split(',').map((s) => s.trim()) : ['league', 'mega-raid', 'legend'];

  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  const pool = new WorkerPool(NUM_WORKERS);
  try {
    if (targets.includes('league')) await optimizeLeague(pool);
    if (targets.includes('mega-raid')) await optimizeMegaRaid(pool, g);
    if (targets.includes('legend')) await optimizeLegend(pool, g);
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
