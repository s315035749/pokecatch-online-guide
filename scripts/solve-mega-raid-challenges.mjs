/**
 * 普通捕获和精英 I 由专项求解、发布脚本分别复测。全站生成必须保留这两份结果。
 * 0.6.247 冻结精英 II～V；--only 仅做基准测试，不写入站点。
 * 输出：site/docs/.vitepress/data/mega-raid-challenges.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { availableChallengeWorkers } from './challenge-worker-budget.mjs';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { validateMegaRaids } from './validate-mega-raid-challenges.mjs';
import { CHALLENGE_SCHEMA, FINAL_EVAL_RUNS, eliteHistory } from './elite-frontier.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const WORKER_PATH = path.resolve(__dirname, 'prune-worker.mjs');
const POKEDEX_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'pokedex-full.json');
const OUT_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'mega-raid-challenges.json');

export function protectedRaids(data, engine) {
  if (!data) throw new Error('Missing published raid data. Publish both stages before site generation.');
  if (data.build !== engine.manifest.build) {
    throw new Error(`Missing published raid stages for build ${engine.manifest.build} (found ${data.build})`);
  }
  validateMegaRaids(data, engine.g);
  return new Map(data.bosses.map(boss => [boss.foeId, boss]));
}

const ZONE_LABELS = {
  'Caverne Azurée': { zh: '华蓝洞窟', en: 'Cerulean Cave' },
  'Île du Sud': { zh: '南方孤岛', en: 'Southern Island' },
  'Grotte Origine': { zh: '觉醒祠堂', en: 'Cave of Origin' },
  'Grotte Miroitante': { zh: '镜穴', en: 'Reflection Cave' },
  'Pilier Céleste': { zh: '天空柱', en: 'Sky Pillar' }
};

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
      w.on('error', (err) => console.error('MegaRaid worker error:', err));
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

async function main() {
  const t0 = Date.now();
  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const benchFilter = onlyArg ? new Set(onlyArg.split(',').map((s) => Number(s.trim())).filter(Boolean)) : null;
  const original = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : null;
  const previous = original && JSON.parse(original);
  const prevByFoe = protectedRaids(previous, eng);
  if (!benchFilter && eng.manifest.build === 'c3fc96bd86') {
    console.log('已校验 8 只首领的普通捕获和精英 I 复测结果。0.6.247 保留原精英 II～V，跳过重算和写入。');
    return;
  }

  const pokedexRaw = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
  const pdMap = new Map((pokedexRaw.list || []).map((p) => [p.id, p]));

  const rotationIds = [...(g.MegaRaid?.BOSSES || [])];
  if (rotationIds.length !== 8) {
    throw new Error(`Expected 8 MegaRaid.BOSSES, got ${rotationIds.length}`);
  }

  const bossMetaList = rotationIds.map((foeId, idx) => {
    const z = g.LegendZones.get(foeId);
    if (!z) throw new Error(`Missing MegaRaid zone for #${foeId}`);
    const pd = pdMap.get(foeId);
    const basePd = pdMap.get(z.base);
    const dex = g.Game.DEX[foeId] || {};
    const mv = g.MOVES?.[z.burst];
    const zLabel = ZONE_LABELS[z.zone] || { zh: z.zone, en: z.zone };
    // Exact Tuesday UTC timestamp matching MegaRaid.week() rotation index (2026-12-01 + idx * 7d)
    const rotationTime = Date.UTC(2026, 11, 1, 12) + idx * 7 * 86400_000;
    return {
      rotationOrder: idx + 1,
      foeId,
      baseId: z.base,
      nameZh: pd?.nameZh || eng.getMonName(foeId),
      nameEn: pd?.nameEn || dex.key || String(foeId),
      baseNameZh: basePd?.nameZh || eng.getMonName(z.base),
      baseNameEn: basePd?.nameEn || g.Game.DEX[z.base]?.key || String(z.base),
      region: z.region || 'kalos',
      regionZh: '卡洛斯',
      zone: z.zone,
      zoneZh: zLabel.zh,
      zoneEn: zLabel.en,
      weather: z.weather || 'clear',
      burst: z.burst || null,
      burstZh: mv?.name || z.burst || '',
      types: dex.types || [],
      spec: {
        foeId,
        zoneId: z.id,
        kind: 'zone',
        region: z.region || 'kalos',
        weather: z.weather || null,
        when: null,
        moon: null,
        time: rotationTime
      }
    };
  });

  const activeBosses = benchFilter ? bossMetaList.filter((b) => benchFilter.has(b.foeId)) : bossMetaList;
  const totalTasks = activeBosses.length * 4;
  const NUM_WORKERS = await availableChallengeWorkers();
  console.log(`启动 ${NUM_WORKERS} 核求解传说超级团体战（${activeBosses.length} 只 × 精英 II～V = ${totalTasks} 桶 · 每配置终验 ${FINAL_EVAL_RUNS} 局）...`);

  const pool = new WorkerPool(NUM_WORKERS);
  const eliteResults = new Map();
  let done = 0;

  try {
    await Promise.all(
      activeBosses.map(async (b) => {
        const prior = prevByFoe.get(b.foeId);
        const buckets = await Promise.all(
          [2, 3, 4, 5].map(async (elite) => {
            const res = await pool.run({
              spec: { ...b.spec, elite, chroma: 0 },
              elite,
              ...eliteHistory(prior, elite, b.foeId)
            });
            done++;
            console.log(
              `  进度 ${done}/${totalTasks} · #${b.rotationOrder} ${b.nameZh} E${elite} => ${res.bucket.minCostSummary} (Top1 ${res.bucket.top10[0]?.winRate ?? 0}% · ${res.bucket.squads?.length ?? 0}套阵容) [${((Date.now() - t0) / 1000).toFixed(1)}s]`
            );
            return res;
          })
        );
        eliteResults.set(b.foeId, Object.fromEntries(buckets.map((r) => [String(r.elite), r.bucket])));
      })
    );
  } finally {
    await pool.close();
  }

  if (benchFilter) {
    console.log(`[BENCH] 跳过写入 ${OUT_PATH}`);
    return;
  }

  const bosses = bossMetaList.map(({ spec, ...meta }) => {
    const prior = prevByFoe.get(meta.foeId);
    return { ...prior, ...meta, elites: { ...eliteResults.get(meta.foeId), 1: prior.elites[1] } };
  });
  const out = {
    ...previous,
    schema: CHALLENGE_SCHEMA,
    generatedAt: new Date().toISOString(),
    bosses
  };

  validateMegaRaids(out, g);
  if (fs.readFileSync(OUT_PATH, 'utf8') !== original) throw new Error('Raid data changed during generation');
  fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n已生成 ${OUT_PATH} (${kb} KB，精英 ${out.totalBuckets} 桶，普通捕获 ${out.totalCaptureBuckets} 桶，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main().catch((err) => {
  console.error(err);
  process.exit(1);
});
