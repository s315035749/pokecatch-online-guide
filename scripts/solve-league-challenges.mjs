/**
 * 6 核上限并行求解六地区「联盟精英挑战（I~V 阶）」最低首通配置与帕累托递增梯度
 * 输出：site/docs/.vitepress/data/league-challenges.json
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
const WORKER_PATH = path.resolve(__dirname, 'league-worker.mjs');
const META_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'meta.json');
const OUT_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'league-challenges.json');

const NUM_WORKERS = Math.min(6, Math.max(2, Math.floor(os.cpus().length / 4)));

const REGIONS = [
  { region: 'kanto', regionZh: '关都', regionEn: 'Kanto' },
  { region: 'johto', regionZh: '城都', regionEn: 'Johto' },
  { region: 'hoenn', regionZh: '丰缘', regionEn: 'Hoenn' },
  { region: 'sinnoh', regionZh: '神奥', regionEn: 'Sinnoh' },
  { region: 'unova', regionZh: '合众', regionEn: 'Unova' },
  { region: 'kalos', regionZh: '卡洛斯', regionEn: 'Kalos' }
];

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
      w.on('error', (err) => console.error('League worker error:', err));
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

const LEADER_ZH = {
  Olga: '科拿', Aldo: '希巴', Agatha: '菊子', Peter: '阿渡', Blue: '青绿',
  'Clément': '一树', Koga: '阿桔', Marion: '梨花',
  Damien: '花月', Spectra: '芙蓉', Glacia: '波妮', Aragon: '源治', 'Pierre Rochard': '大吾',
  Aaron: '阿柳', Terry: '菊野', Adrien: '大叶', Lucio: '悟松', Cynthia: '竹兰',
  Anis: '婉龙', Pieris: '越橘', Percila: '嘉德丽雅', Kunz: '连武', N: 'N', Ghetis: '魁奇思',
  Malva: '帕琦拉', Narcisse: '志米', 'Thyméo': '雁铠', 'Dracéna': '朵拉塞娜', 'Dianthéa': '卡露妮'
};

async function main() {
  const t0 = Date.now();
  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  const leagueEntries = REGIONS.map((r) => {
    const rawMembers = g.LegendZones.leagueMembers(r.region) || [];
    const members = rawMembers.map((m) => ({
      ...m,
      leader: LEADER_ZH[m.leader] || m.leader,
      champion: m.leader === 'Ghetis' ? false : Boolean(m.champion)
    }));
    return {
      ...r,
      battleCount: members.length,
      members,
      elites: {}
    };
  });
  const entryByReg = new Map(leagueEntries.map((e) => [e.region, e]));

  const previousLeagues = fs.existsSync(OUT_PATH) ? JSON.parse(fs.readFileSync(OUT_PATH, 'utf8')).leagues || [] : [];
  const prevByRegion = new Map(previousLeagues.map((l) => [l.region, l]));

  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const benchFilter = onlyArg ? new Set(onlyArg.split(',').map((s) => s.trim()).filter(Boolean)) : null;

  const tasks = [];
  for (const r of REGIONS) {
    const prevElites = prevByRegion.get(r.region)?.elites || {};
    for (let elite = 1; elite <= 5; elite++) {
      if (benchFilter && !benchFilter.has(`${r.region}:${elite}`)) continue;
      const prevBucket = prevElites[String(elite)];
      tasks.push({
        region: r.region,
        regionZh: r.regionZh,
        elite,
        existingTop10: prevBucket?.top10 || [],
        existingSquads: prevBucket?.squads || []
      });
    }
  }
  tasks.sort((a, b) => b.elite - a.elite);

  console.log(`启动 ${NUM_WORKERS} 核求解六地区联盟精英挑战（共 ${tasks.length} 项 · 每配置终验 ${FINAL_EVAL_RUNS} 局）...`);
  const pool = new WorkerPool(NUM_WORKERS);
  let done = 0;

  try {
    await Promise.all(
      tasks.map(async (item) => {
        const res = await pool.run({
          region: item.region,
          elite: item.elite,
          existingTop10: item.existingTop10,
          existingSquads: item.existingSquads
        });
        entryByReg.get(item.region).elites[String(item.elite)] = res.bucket;
        done++;
        const sqs = res.bucket.squads || [];
        const zlCnt = sqs.filter((s) => s.isZeroLegend).length;
        console.log(
          `  进度 ${done}/${tasks.length} · ${item.regionZh}联盟 E${item.elite} => ${res.bucket.minCostSummary} (Top1 ${res.bucket.top10[0]?.winRate ?? 0}% · ${sqs.length}套阵容/含${zlCnt}套0传说) [${((Date.now() - t0) / 1000).toFixed(1)}s]`
        );
      })
    );
  } finally {
    await pool.close();
  }

  if (benchFilter) {
    console.log(`[BENCH] 跳过写入 ${OUT_PATH}（共完成 ${tasks.length} 项）`);
    return;
  }

  const siteMeta = fs.existsSync(META_PATH) ? JSON.parse(fs.readFileSync(META_PATH, 'utf8')) : {};
  const engineVersion = String(g.CHANGELOG?.[0]?.v || '').replace(/^v/i, '') || siteMeta.gameVersion || '0.6.21';
  const engineBuild = eng.manifest?.build || siteMeta.build || 'unknown';
  const out = {
    generatedAt: new Date().toISOString(),
    gameVersion: engineVersion,
    build: engineBuild,
    totalRegions: leagueEntries.length,
    totalBuckets: tasks.length,
    rules: {
      elite:
        `六地区联盟精英 I–V 阶：每队限 1 只传说或幻兽，最多 1 只 Mega（传说与幻兽锁非闪），全 6 区合法通池（#1–#721 含 Mega，排除阿尔宙斯与未知图腾/特别皮卡丘）。口味按图鉴推荐方向分 17 档，另有无口味档。每阶提供多套差异化 6 人阵容（优先覆盖纯非传说、1 传说、全队 0 异色、0 口味与 ≥80% 稳过解），每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局，至少 2 胜入围。`
    },
    leagues: leagueEntries
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，共 ${tasks.length} 项联盟精英挑战，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
