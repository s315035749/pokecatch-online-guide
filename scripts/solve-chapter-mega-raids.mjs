/**
 * 6 核上限并行求解「章节超级团体战（MegaChapters，共 10 只 / 19 个遇敌难度桶）」
 * 输出：site/docs/.vitepress/data/chapter-mega-raids.json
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
const WORKER_PATH = path.resolve(__dirname, 'chapter-mega-raid-worker.mjs');
const DATA_DIR = path.join(SITE_DIR, 'docs', '.vitepress', 'data');
const META_PATH = path.join(DATA_DIR, 'meta.json');
const POKEDEX_PATH = path.join(DATA_DIR, 'pokedex-full.json');
const CHAPTERS_PATH = path.join(DATA_DIR, 'chapters.json');
const OUT_PATH = path.join(DATA_DIR, 'chapter-mega-raids.json');

const NUM_WORKERS = Math.min(6, Math.max(2, Math.floor(os.cpus().length / 4)));

const REGION_LABELS = {
  kanto: { zh: '关都', en: 'Kanto' },
  johto: { zh: '城都', en: 'Johto' },
  hoenn: { zh: '丰缘', en: 'Hoenn' },
  sinnoh: { zh: '神奥', en: 'Sinnoh' },
  unova: { zh: '合众', en: 'Unova' },
  kalos: { zh: '卡洛斯', en: 'Kalos' }
};

const PLACE_LABELS = {
  'Route 1': { zh: '1号道路', en: 'Route 1' },
  'Route 2': { zh: '2号道路', en: 'Route 2' },
  'Route 12-13': { zh: '12-13号道路', en: 'Route 12–13' },
  'Lac Colère': { zh: '愤怒之湖', en: 'Lake of Rage' },
  'Route 110': { zh: '110号道路', en: 'Route 110' },
  'Route 114': { zh: '114号道路', en: 'Route 114' },
  'Route 120': { zh: '120号道路', en: 'Route 120' },
  'Sommet du Mont Mémoria': { zh: '送神山山顶', en: 'Mt. Pyre Summit' },
  'Route 124': { zh: '124号道路', en: 'Route 124' },
  'Route 216': { zh: '216号道路', en: 'Route 216' },
  'Route 217': { zh: '217号道路', en: 'Route 217' },
  'Tour Maîtrise': { zh: '精练之塔', en: 'Tower of Mastery' }
};

const TRAINER_LABELS = {
  'Cornélia': { zh: '可尔妮', en: 'Korrina' }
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
      w.on('error', (err) => console.error('ChapterMegaRaid worker error:', err));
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
  const chaptersRaw = JSON.parse(fs.readFileSync(CHAPTERS_PATH, 'utf8'));
  const chList = chaptersRaw.chapters || chaptersRaw.list || chaptersRaw;
  const siteMeta = fs.existsSync(META_PATH) ? JSON.parse(fs.readFileSync(META_PATH, 'utf8')) : {};

  const raids = [...(g.MegaChapters?.RAIDS || [])]
    .map((r) => ({ r, chIdx: g.MegaChapters.chapterOf(r.key) }))
    .sort((a, b) => a.chIdx - b.chIdx);

  if (raids.length !== 10) {
    throw new Error(`Expected 10 MegaChapters.RAIDS, got ${raids.length}`);
  }

  const metaList = raids.map(({ r, chIdx }, idx) => {
    const pd = pdMap.get(r.mega);
    const baseId = g.FORMS?.baseOf?.(r.mega) ?? r.mega;
    const basePd = pdMap.get(baseId);
    const ch = Array.isArray(chList) ? chList[chIdx] : null;
    const regLabel = REGION_LABELS[r.reg] || { zh: r.reg, en: r.reg };
    const firstPlace = PLACE_LABELS[r.at?.[0]] || { zh: r.at?.[0] || '', en: r.at?.[0] || '' };
    const tr = r.trainer ? (TRAINER_LABELS[r.trainer] || { zh: r.trainer, en: r.trainer }) : null;
    const dex = g.Game.DEX[r.mega] || {};
    return {
      order: idx + 1,
      key: r.key,
      foeId: r.mega,
      baseId,
      nameZh: pd?.nameZh || eng.getMonName(r.mega),
      nameEn: pd?.nameEn || dex.key || String(r.mega),
      baseNameZh: basePd?.nameZh || eng.getMonName(baseId),
      baseNameEn: basePd?.nameEn || g.Game.DEX[baseId]?.key || String(baseId),
      stoneZh: pd?.megaInfo?.stoneZh || r.key,
      stoneEn: pd?.megaInfo?.stoneEn || r.key,
      region: r.reg,
      regionZh: regLabel.zh,
      regionEn: regLabel.en,
      chapterNum: chIdx + 1,
      chapterNameZh: ch?.nameZh || r.chapter,
      chapterNameEn: ch?.nameEn || r.chapter,
      zoneZh: firstPlace.zh,
      zoneEn: firstPlace.en,
      weather: r.when || null,
      trainerZh: tr?.zh || null,
      trainerEn: tr?.en || null,
      shinyOnly: Boolean(r.shiny),
      dropRate: r.gem ?? g.CONFIG.MEGA_CHAPTER.GEM,
      shinyEncounterRate: r.shiny ? 1 : g.CONFIG.MEGA_CHAPTER.SHINY,
      power: r.power,
      hpMult: r.hp,
      types: dex.types || []
    };
  });

  const totalBuckets = metaList.reduce((sum, b) => sum + (b.shinyOnly ? 1 : 2), 0);
  console.log(`启动 ${NUM_WORKERS} 核求解章节超级团体战（${metaList.length} 只 / ${totalBuckets} 遇敌桶 · 每配置终验 ${FINAL_EVAL_RUNS} 局）...`);

  const pool = new WorkerPool(NUM_WORKERS);
  const solvedMap = new Map();
  let done = 0;

  try {
    await Promise.all(
      metaList.map(async (b) => {
        const res = await pool.run({ raidKey: b.key });
        solvedMap.set(b.key, res.encounters);
        done++;
        const norm = res.encounters.normal;
        const sh = res.encounters.shiny;
        console.log(
          `  [${done}/${metaList.length}] Ch.${b.chapterNum} ${b.nameZh} => ` +
            (norm ? `普通:${norm.minCostSummary}(${norm.top10[0]?.winRate}%) · ` : '') +
            `闪光:${sh.minCostSummary}(${sh.top10[0]?.winRate}%) [${((Date.now() - t0) / 1000).toFixed(1)}s]`
        );
      })
    );
  } finally {
    await pool.close();
  }

  const bosses = metaList.map((m) => ({
    ...m,
    encounters: solvedMap.get(m.key)
  }));

  const engineVersion = String(g.CHANGELOG?.[0]?.v || '').replace(/^v/i, '') || siteMeta.gameVersion || '0.6.21';
  const engineBuild = eng.manifest?.build || siteMeta.build || 'unknown';
  const out = {
    generatedAt: new Date().toISOString(),
    gameVersion: engineVersion,
    build: engineBuild,
    totalBosses: bosses.length,
    totalBuckets,
    rules: {
      normal: `章节超级团体战（通关卡洛斯联盟后按 7.5% 天气时段轮换开放，共 10 只）：不限传说数量、每队最多 1 只 Mega，全 6 区通池（#1–#721 含 Mega，排除阿尔宙斯与未知图腾/特别形态）。注意原版阶级光环惩罚（AURA = 1）：非闪光 R1–R5 会按队均 1.15^阶 反向放大 Boss 血量与攻击平方，推荐直接用 R0 刷取；闪光宠免疫光环惩罚且享地区异色图鉴 +2%–+20% 加成。9 只天气团体战 90% 为普通首领（${Math.round(g.CONFIG.MEGA_CHAPTER.GEM * 100)}% 掉普通进化石），每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局。`,
      shiny: `闪光遇敌（9 只天气团体战 10% 概率出现，${Math.round(g.CONFIG.MEGA_CHAPTER.GEM * 100)}% 掉闪光进化石；Ch.90 精练之塔可尔妮的超级路卡利欧为 100% 闪光遇敌，首次击败 100% 必掉闪光进化石）：闪光首领全属性比普通高 10%。同样遵守光环惩罚规则（推荐 R0 或闪光免疫光环），每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局。`
    },
    bosses
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，共 ${bosses.length} 只 / ${totalBuckets} 桶，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
