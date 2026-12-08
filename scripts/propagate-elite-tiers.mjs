/**
 * 6 核上限跨精英阶（E5 -> E4 -> E3 -> E2 -> E1）单调性传播调度器
 * 消除三类精英挑战（league / mega-raid / legend）在全部 8 项筛选口径上的跨阶倒挂。
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { getGlobalLegendBossSpecs } from '../../sim/core/pools.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(SITE_DIR, 'docs', '.vitepress', 'data');
const WORKER_PATH = path.resolve(__dirname, 'propagate-worker.mjs');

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
      w.on('error', (err) => console.error('Propagate worker error:', err));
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

async function runLeague(pool) {
  const filePath = path.join(DATA_DIR, 'league-challenges.json');
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const t0 = Date.now();
  let totalFixed = 0;
  let totalEvals = 0;
  await Promise.all(
    (data.leagues || []).map(async (reg) => {
      const res = await pool.run({ mode: 'league', region: reg.region, elites: reg.elites });
      reg.elites = res.elites;
      totalFixed += res.fixedTiers;
      totalEvals += res.totalEvalCount;
      if (res.fixedTiers > 0) {
        console.log(`  [league] ${reg.regionZh}: 修正 ${res.fixedTiers} 阶 (${res.totalEvalCount} 次100局复验)`);
      }
    })
  );
  data.generatedAt = new Date().toISOString();
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
  console.log(`✓ [league] 跨阶传播完成 (${((Date.now() - t0) / 1000).toFixed(1)}s): 修正 ${totalFixed} 阶 · ${totalEvals} 次终验`);
}

async function runMegaRaid(pool, g) {
  const filePath = path.join(DATA_DIR, 'mega-raid-challenges.json');
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const t0 = Date.now();
  const rotationIds = [...(g.MegaRaid?.BOSSES || [])];
  let totalFixed = 0;
  let totalEvals = 0;
  await Promise.all(
    (data.bosses || []).map(async (boss) => {
      const idx = rotationIds.indexOf(boss.foeId);
      const z = g.LegendZones.get(boss.foeId);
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
      const res = await pool.run({ mode: 'mega-raid', spec, elites: boss.elites });
      boss.elites = res.elites;
      totalFixed += res.fixedTiers;
      totalEvals += res.totalEvalCount;
      if (res.fixedTiers > 0) {
        console.log(`  [mega-raid] ${boss.nameZh}: 修正 ${res.fixedTiers} 阶 (${res.totalEvalCount} 次100局复验)`);
      }
    })
  );
  data.generatedAt = new Date().toISOString();
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
  console.log(`✓ [mega-raid] 跨阶传播完成 (${((Date.now() - t0) / 1000).toFixed(1)}s): 修正 ${totalFixed} 阶 · ${totalEvals} 次终验`);
}

async function runLegend(pool, g) {
  const filePath = path.join(DATA_DIR, 'legend-challenges.json');
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const t0 = Date.now();
  const allSpecs = getGlobalLegendBossSpecs(g);
  const specByFoe = new Map(allSpecs.map((s) => [s.foeId, s]));
  const roamZoneById = new Map((g.LegendZones.ROAM_ZONES || []).map((z) => [z.id, z]));
  let totalFixed = 0;
  let totalEvals = 0;
  await Promise.all(
    (data.bosses || []).map(async (boss) => {
      if (!boss.elites) return;
      const baseSpec = specByFoe.get(boss.foeId);
      const rz = roamZoneById.get(boss.foeId);
      const eliteSpec = rz
        ? { foeId: boss.foeId, zoneId: rz.id, kind: 'zone', region: rz.region, weather: rz.weather || null, when: null, moon: null }
        : baseSpec;
      if (!eliteSpec) return;
      const res = await pool.run({ mode: 'boss', spec: eliteSpec, elites: boss.elites });
      boss.elites = res.elites;
      totalFixed += res.fixedTiers;
      totalEvals += res.totalEvalCount;
      if (res.fixedTiers > 0) {
        console.log(`  [legend] ${boss.nameZh}: 修正 ${res.fixedTiers} 阶 (${res.totalEvalCount} 次100局复验)`);
      }
    })
  );
  data.generatedAt = new Date().toISOString();
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
  console.log(`✓ [legend] 跨阶传播完成 (${((Date.now() - t0) / 1000).toFixed(1)}s): 修正 ${totalFixed} 阶 · ${totalEvals} 次终验`);
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const targets = onlyArg ? onlyArg.split(',').map((s) => s.trim()) : ['league', 'mega-raid', 'legend'];
  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  console.log(`启动 ${NUM_WORKERS} 核执行跨精英阶自顶向下传播 (${targets.join(', ')})...`);
  const pool = new WorkerPool(NUM_WORKERS);
  try {
    if (targets.includes('league')) await runLeague(pool);
    if (targets.includes('mega-raid')) await runMegaRaid(pool, g);
    if (targets.includes('legend')) await runLegend(pool, g);
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
