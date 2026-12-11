/**
 * 全神兽「普通难度 67 只 Top 10 校验/求解 + 精英 I~V 阶 60 只最低配置 Top 10」6 核上限求解器
 * 输出：site/docs/.vitepress/data/legend-challenges.json 与同步更新 legends-lookup.json globalBosses
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { getGlobalLegendBossSpecs } from '../../sim/core/pools.mjs';
import { ELITE_RULE } from './elite-frontier.mjs';
import { validateElites } from './validate-legend-challenges.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const WORKER_PATH = path.resolve(__dirname, 'prune-worker.mjs');
const LOOKUP_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'legends-lookup.json');
const OUT_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'legend-challenges.json');

const NUM_WORKERS = Math.min(6, Math.max(2, Math.floor(os.cpus().length / 4)));
const REGION_ZH_EN = {
  kanto: ['关都', 'Kanto'],
  johto: ['城都', 'Johto'],
  hoenn: ['丰缘', 'Hoenn'],
  sinnoh: ['神奥', 'Sinnoh'],
  unova: ['合众', 'Unova'],
  kalos: ['卡洛斯', 'Kalos']
};
const WHEN_ZH = { day: '白天', night: '夜晚' };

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
      w.on('error', (err) => console.error('Elite worker error:', err));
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

  const lookupRaw = JSON.parse(fs.readFileSync(LOOKUP_PATH, 'utf8'));
  const pokedexRaw = JSON.parse(fs.readFileSync(path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'pokedex-full.json'), 'utf8'));
  const pdMap = new Map((pokedexRaw.list || []).map((p) => [p.id, p]));
  const lookupByFoe = new Map((lookupRaw.globalBosses || []).map((b) => [b.foeId, b]));
  const previous = fs.existsSync(OUT_PATH) ? JSON.parse(fs.readFileSync(OUT_PATH, 'utf8')).bosses : [];
  const firstClears = JSON.parse(fs.readFileSync(path.join(path.dirname(OUT_PATH), 'elite-first-clear.json'), 'utf8'));
  const allSpecs = getGlobalLegendBossSpecs(g);
  const specByFoe = new Map(allSpecs.map((s) => [s.foeId, s]));
  const siteMetaPath = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'meta.json');
  const siteMeta = fs.existsSync(siteMetaPath) ? JSON.parse(fs.readFileSync(siteMetaPath, 'utf8')) : {};

  // 对齐 getGlobalLegendBossSpecs(g) 全部 67 只全局神兽（保留原 60 只顺序并补入卡洛斯新增 7 只）
  const orderedSpecs = [
    ...(lookupRaw.globalBosses || []).map((b) => specByFoe.get(b.foeId)).filter(Boolean),
    ...allSpecs.filter((s) => !lookupByFoe.has(s.foeId))
  ];
  const mergedBossList = orderedSpecs.map((spec) => {
    const old = lookupByFoe.get(spec.foeId);
    if (old) return old;
    const dex = g.Game.DEX[spec.foeId] || {};
    const pd = pdMap.get(spec.foeId);
    const [regionZh, regionEn] = REGION_ZH_EN[spec.region] || [spec.region, spec.region];
    return {
      key: `${spec.zoneId}_${spec.foeId}`,
      kind: spec.kind,
      foeId: spec.foeId,
      nameZh: eng.getMonName(spec.foeId),
      nameEn: pd?.nameEn || dex.key || String(spec.foeId),
      region: spec.region,
      regionZh,
      regionEn,
      weather: spec.weather || 'clear',
      when: WHEN_ZH[spec.when] || '全天',
      progressNote: '全 6 个冒险通池（#1~#721 含 Mega，排除目标神兽自身及在线世界 Boss 阿尔宙斯）',
      progressNoteEn: 'All 6 regions global pool (#1–#721 incl. Mega, excluding target & World Boss Arceus)',
      legalPoolSize: 0,
      bossHp: 0,
      top10: []
    };
  });

  // 确认可挑战精英 I~V 阶的 60 只神兽（52 个非 noElite ZONES + 8 个 ROAM_ZONES；排除 3 只代欧奇希斯形态与 4 只盖诺赛克特卡带形态）
  const NO_ELITE_IDS = new Set([64901, 64902, 64903, 64904, 38601, 38602, 38603]);
  const roamZoneById = new Map((g.LegendZones.ROAM_ZONES || []).map((z) => [z.id, z]));

  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const benchFilter = onlyArg ? new Set(onlyArg.split(',').map((s) => Number(s.trim())).filter(Boolean)) : null;
  const activeBossList = benchFilter ? mergedBossList.filter((b) => benchFilter.has(b.foeId)) : mergedBossList;
  const ckptPath = process.argv.find((a) => a.startsWith('--checkpoint='))?.slice(13) || null;
  const ckpt = ckptPath && fs.existsSync(ckptPath) ? JSON.parse(fs.readFileSync(ckptPath, 'utf8')) : { normal: {}, elite: {} };
  const saveCkpt = () => {
    if (!ckptPath) return;
    fs.mkdirSync(path.dirname(ckptPath), { recursive: true });
    const tmp = `${ckptPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(ckpt), 'utf8');
    fs.renameSync(tmp, ckptPath);
  };

  const pool = new WorkerPool(NUM_WORKERS);

  try {
    // Stage 1: 全量校验/求解全部神兽「普通难度」Top 10
    console.log(`=== [1/2] 启动 ${NUM_WORKERS} 核校验/求解 ${activeBossList.length} 只神兽普通难度 Top 10 ===`);
    let normDone = 0;
    const normalResults = new Map();
    const driftedBosses = [];

    await Promise.all(
      activeBossList.map(async (b) => {
        const spec = specByFoe.get(b.foeId);
        if (!spec) return;
        const cached = ckpt.normal?.[b.foeId];
        const hasExistingNormal = Array.isArray(b.top10) && b.top10.length > 0;
        const res = cached || await pool.run({
          kind: hasExistingNormal ? 'verify-normal' : 'solve-normal',
          spec,
          existingTop10: b.top10 || [],
          runs: 40
        });
        normalResults.set(b.foeId, res);
        if (!cached) {
          ckpt.normal[b.foeId] = res;
          saveCkpt();
        }
        if (hasExistingNormal && res.maxDrift >= 12) {
          driftedBosses.push(`${b.nameZh}(最大偏差 ${res.maxDrift}%)`);
        }
        normDone++;
        if (normDone % 15 === 0 || normDone === activeBossList.length) {
          console.log(`  普通校验进度 ${normDone}/${activeBossList.length} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
        }
      })
    );
    console.log(
      driftedBosses.length
        ? `  普通校验完成，发现较大波动（已重测刷新）: ${driftedBosses.join('、')}`
        : `  普通校验完成：${activeBossList.length} 只神兽原结论一致（最大偏差均 < 12%）`
    );

    // Stage 2: 求解含精英 I~V 阶的神兽（全量 60 只 × 5 阶 = 300 难度）最低配置 Top 10
    const eliteTargets = activeBossList.filter((b) => !NO_ELITE_IDS.has(b.foeId));
    console.log(`\n=== [2/2] 求解 ${eliteTargets.length} 只神兽 × 精英 I~V 阶（共 ${eliteTargets.length * 5} 难度）最低配置 Top 10 ===`);
    let eliteDone = 0;
    const eliteResults = new Map();

    await Promise.all(
      eliteTargets.map(async (b) => {
        const cachedTiers = ckpt.elite?.[b.foeId];
        let tiers;
        if (cachedTiers) {
          tiers = cachedTiers;
        } else {
          const baseSpec = specByFoe.get(b.foeId);
          const rz = roamZoneById.get(b.foeId);
          const eliteSpec = rz
            ? {
                foeId: b.foeId,
                zoneId: rz.id,
                kind: 'zone',
                region: rz.region,
                weather: rz.weather || null,
                when: null,
                moon: null
              }
            : baseSpec;
          const prior = previous.find(boss => boss.foeId === b.foeId);
          const buckets = await Promise.all([1, 2, 3, 4, 5].map(elite => pool.run({
            spec: eliteSpec, elite, existingTop10: prior?.elites?.[elite]?.top10,
            fcBuilds: firstClears[`${b.foeId}/${elite}`]?.builds
          })));
          tiers = Object.fromEntries(buckets.map(result => [result.elite, result.bucket]));
          ckpt.elite[b.foeId] = tiers;
          saveCkpt();
        }
        eliteResults.set(b.foeId, tiers);
        eliteDone++;
        if (eliteDone % 2 === 0 || eliteDone === eliteTargets.length) {
          const e1 = tiers['1'].minTierLabel;
          const e5 = tiers['5'].minTierLabel;
          console.log(`  精英进度 ${eliteDone}/${eliteTargets.length} · ${b.nameZh} (E1:${e1} → E5:${e5}) [${((Date.now() - t0) / 1000).toFixed(1)}s]`);
        }
      })
    );

    if (benchFilter) {
      for (const b of activeBossList) {
        const tiers = eliteResults.get(b.foeId);
        const nr = normalResults.get(b.foeId);
        console.log(`[BENCH] #${b.foeId} ${b.nameZh}: normalTop1=${nr?.top10?.[0]?.winRate ?? 0}% E1=${tiers?.['1']?.minCostSummary} (${tiers?.['1']?.top10?.[0]?.winRate}%) E5=${tiers?.['5']?.minCostSummary} (${tiers?.['5']?.top10?.[0]?.winRate}%)`);
      }
      return;
    }

    // 汇总输出 legends-lookup.json（globalBosses 同步至 67 只）与 legend-challenges.json
    const updatedGlobalBosses = mergedBossList.map((b) => {
      const nRes = normalResults.get(b.foeId);
      return {
        ...b,
        bossHp: nRes?.bossHp || b.bossHp || 0,
        top10: nRes?.top10 || b.top10 || []
      };
    });
    const engineVersion = String(g.CHANGELOG?.[0]?.v || '').replace(/^v/i, '') || siteMeta.gameVersion || lookupRaw.gameVersion;
    const engineBuild = eng.manifest?.build || siteMeta.build || lookupRaw.build;
    const updatedLookup = {
      ...lookupRaw,
      gameVersion: engineVersion,
      build: engineBuild,
      globalBosses: updatedGlobalBosses
    };
    fs.writeFileSync(LOOKUP_PATH, JSON.stringify(updatedLookup), 'utf8');

    const bosses = mergedBossList.map((b) => {
      const nRes = normalResults.get(b.foeId);
      const eRes = eliteResults.get(b.foeId) || null;
      return {
        key: b.key,
        foeId: b.foeId,
        nameZh: b.nameZh,
        kind: b.kind,
        region: b.region,
        regionZh: b.regionZh,
        weather: b.weather || 'clear',
        when: b.when || null,
        hasElite: Boolean(eRes),
        noEliteReason: NO_ELITE_IDS.has(b.foeId)
          ? b.foeId >= 64901
            ? '卡带形态无独立精英模式（需先通本体精英解锁）'
            : '站点统一以普通形态 (#386) 展示精英参考（原版按每周轮换）'
          : null,
        normal: {
          minTierKey: 'raw_R0',
          minTierLabel: '裸面板 R0',
          minCostScore: 0,
          minCostSummary: '全员裸面板 R0',
          bossHp: nRes?.bossHp || b.bossHp || 0,
          top10: nRes?.top10 || b.top10 || []
        },
        elites: eRes
      };
    });

    const out = {
      generatedAt: new Date().toISOString(),
      gameVersion: engineVersion,
      build: engineBuild,
      totalBosses: bosses.length,
      eliteBossCount: bosses.filter((b) => b.hasElite).length,
      normalAudit: {
        verifiedBosses: normalResults.size,
        driftedBosses
      },
      rules: {
        normal: '普通难度（0 阶）：Lv.100 裸面板（无闪 / 无口味 / R0），不限传说数量，全 6 区通池（#1–#721 含 Mega，不含目标自身与世界 Boss 阿尔宙斯）。',
        elite: ELITE_RULE
      },
      universal: lookupRaw.universal,
      bosses
    };

    fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
    const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
    console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，共 ${bosses.length} 只普通 + ${out.eliteBossCount} 只×5阶精英，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    try {
      validateElites(out, g);
      console.log('✓ validateElites 校验通过（0 倒挂）');
    } catch (valErr) {
      if (!String(valErr?.message || '').includes('Elite cost monotonicity failed')) throw valErr;
      console.warn(`⚠ validateElites 提示（可由 propagate-elite-tiers.mjs --only=legend 消除）：${valErr.message}`);
    }
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
