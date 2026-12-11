/**
 * 6 核上限并行求解「传说超级团体战（MEGA_ZONES，共 8 只 × 精英 I~V 阶 = 40 桶）」最低首通配置与帕累托递增梯度
 * 输出：site/docs/.vitepress/data/mega-raid-challenges.json
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { FINAL_EVAL_RUNS } from './elite-frontier.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const WORKER_PATH = path.resolve(__dirname, 'prune-worker.mjs');
const META_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'meta.json');
const POKEDEX_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'pokedex-full.json');
const OUT_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'mega-raid-challenges.json');

const NUM_WORKERS = Math.min(6, Math.max(2, Math.floor(os.cpus().length / 4)));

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

  const pokedexRaw = JSON.parse(fs.readFileSync(POKEDEX_PATH, 'utf8'));
  const pdMap = new Map((pokedexRaw.list || []).map((p) => [p.id, p]));
  const previousBosses = fs.existsSync(OUT_PATH)
    ? JSON.parse(fs.readFileSync(OUT_PATH, 'utf8')).bosses || []
    : [];
  const prevByFoe = new Map(previousBosses.map((b) => [b.foeId, b]));

  const rotationIds = [...(g.MegaRaid?.BOSSES || [])];
  if (rotationIds.length !== 8) {
    throw new Error(`Expected 8 MegaRaid.BOSSES, got ${rotationIds.length}`);
  }

  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const benchFilter = onlyArg ? new Set(onlyArg.split(',').map((s) => Number(s.trim())).filter(Boolean)) : null;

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
  const totalTasks = activeBosses.length * 5;
  console.log(`启动 ${NUM_WORKERS} 核求解传说超级团体战（${activeBosses.length} 只 × 5 阶 = ${totalTasks} 桶 · 每配置终验 ${FINAL_EVAL_RUNS} 局）...`);

  const pool = new WorkerPool(NUM_WORKERS);
  const eliteResults = new Map();
  let done = 0;

  try {
    await Promise.all(
      activeBosses.map(async (b) => {
        const prior = prevByFoe.get(b.foeId);
        const buckets = await Promise.all(
          [1, 2, 3, 4, 5].map(async (elite) => {
            const res = await pool.run({
              spec: b.spec,
              elite,
              existingTop10: prior?.elites?.[String(elite)]?.top10 || []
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

  const siteMeta = fs.existsSync(META_PATH) ? JSON.parse(fs.readFileSync(META_PATH, 'utf8')) : {};
  const bosses = bossMetaList.map(({ spec, ...meta }) => ({
    ...meta,
    elites: eliteResults.get(meta.foeId)
  }));

  const engineVersion = String(g.CHANGELOG?.[0]?.v || '').replace(/^v/i, '') || siteMeta.gameVersion || '0.6.21';
  const engineBuild = eng.manifest?.build || siteMeta.build || 'unknown';
  const out = {
    generatedAt: new Date().toISOString(),
    gameVersion: engineVersion,
    build: engineBuild,
    totalBosses: bosses.length,
    totalBuckets: totalTasks,
    rules: {
      elite: `传说超级团体战（每周二巴黎时间轮换，共 8 只）：需通关卡洛斯联盟并持有对应基础传说/幻兽。直入精英 I–V 阶，全 6 区通池（#1–#721 含 Mega，排除目标同基础物种与世界 Boss 阿尔宙斯），每队限 1 只传说或幻兽、最多 1 只 Mega（推荐配队中传说与幻兽锁非闪）。I 阶首通直接获得普通 Mega/原始形态，II/IV/V 阶获对应属性至尊宝石，III 阶解锁边框，V 阶后解锁闪光捕获战。每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局，至少 2 胜入围。`
    },
    bosses
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，共 ${bosses.length} 只 × 5 阶 = ${totalTasks} 桶，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
