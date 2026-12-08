/**
 * 四大终局副本 Top 20 阵容统一求解器
 * 严格按游戏真实玩法规则生成 Top 20：
 * - 精英挑战（265 桶）：保留首通梯度，用补位队补至最多 20 项（单队 6 人、限 1 传说）
 * - 宝可方块首领（16 首领）：每首领 20 套合法 10 人阵（含 R2 实力排位与 R0 方块产出）
 * - 糖果工厂（18 属性）：每属性 20 套合法 6 人阵（含 R2 实力排位与 R0 F1 经验产出）
 * - 地下通道（6 主题）：每主题 20 套方案，每套 6 只互不重复宝可梦分 3+3 组队（R0 碎片等值）
 * 输出：site/docs/.vitepress/data/endgame-top20.json
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { getGlobalLegendBossSpecs, hasUniqueTeamSpecies } from '../../sim/core/pools.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../docs/.vitepress/data');
const WORKER_PATH = path.resolve(__dirname, 'endgame-top20-worker.mjs');
const OUT_PATH = path.join(DATA_DIR, 'endgame-top20.json');

const NUM_WORKERS = Math.min(20, Math.max(4, os.cpus().length - 2));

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
      w.on('error', (err) => console.error('Worker error:', err));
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

function solveBlocBossTop20(g, bbData, pokedexTasteMap) {
  const TASTE_MAX = g.CONFIG?.TASTES?.MAX ?? 25;
  const LEGEND_SET = new Set();
  const ALL_CANDIDATES = [];
  for (const d of Object.values(g.Game.DEX || {})) {
    if (!d?.id) continue;
    const base = g.FORMS?.baseOf?.(d.id) ?? d.id;
    if (base < 1 || base > 721) continue;
    if (base === 493 || d.id === 493 || Math.floor(d.id / 100) === 493) continue;
    if (d.id >= 90000 || g.SPECIALS?.has?.(d.id) || d.isUnown || base === 201 || Math.floor(d.id / 100) === 201) continue;
    const isMega = Boolean(g.FORMS?.isMega?.(d.id));
    const evos = g.EVOLUTIONS?.[d.id];
    if (evos?.length && !d.legendary && !d.mythical && !isMega) continue;
    if (Boolean(g.Game.isLegend?.(d.id) ?? (d.legendary || d.mythical))) LEGEND_SET.add(d.id);
    ALL_CANDIDATES.push(d.id);
  }

  const TIERS = {
    r0: { shiny: false, taste: false, rank: 0 },
    r2: { shiny: true, taste: true, rank: 2 }
  };

  const makeMon = (id, tier, slotIdx) => {
    const isLeg = LEGEND_SET.has(id);
    const st = g.Game.DEX[id]?.stats || { atk: 100, spa: 100 };
    const mainOff = pokedexTasteMap.get(id) ?? (st.atk >= st.spa ? 'atk' : 'spa');
    const mon = g.Game.makeMon(id, 100, { shiny: isLeg ? false : tier.shiny });
    mon.uid = `bb_${slotIdx}_${id}`;
    mon.reg = 'unova';
    mon.rank = tier.rank;
    if (tier.taste) {
      mon.taste = { h: mainOff === 'atk' ? 'spa' : 'atk', up: { [mainOff]: TASTE_MAX }, sw: {}, n: TASTE_MAX };
    }
    mon.hp = g.Game.maxHp(mon);
    return mon;
  };

  const canAdd = (picked, id) => {
    if (!hasUniqueTeamSpecies(g, [...picked, id])) return false;
    const fam = g.Game.candyFamily?.(id) ?? id;
    for (const p of picked) {
      if ((g.Game.candyFamily?.(p) ?? p) === fam) return false;
    }
    for (const [a, blist] of g.CONFIG.TEAM_APART || []) {
      if ((id === a && picked.some((p) => blist.includes(p))) || (blist.includes(id) && picked.includes(a))) return false;
    }
    return true;
  };

  const WEEKDAY_TASTES = ['atk', 'def', 'spa', 'spd', 'spe'];
  const EVAL_DAYS = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
  const WEEKEND_DAYS = ['2026-12-05', '2026-12-06'];

  const evalTeam = (ids, bossId, tier, mode) => {
    const mons = ids.map((id, i) => makeMon(id, tier, i));
    const cases = mode === 'weekend' ? WEEKEND_DAYS.map((day) => ({ day, boss: bossId, taste: 'all' })) : WEEKDAY_TASTES.map((taste, i) => ({ day: EVAL_DAYS[i], boss: bossId, taste }));
    let sumStep = 0;
    let sumDmg = 0;
    let sumGot = 0;
    for (const bo of cases) {
      const p = g.BlocBoss.plan(mons, bo);
      sumStep += p.step;
      sumDmg += p.dmg;
      sumGot += p.got;
    }
    const n = cases.length;
    return { step: +(sumStep / n).toFixed(1), dmg: Math.round(sumDmg / n), got: +(sumGot / n).toFixed(1) };
  };

  return bbData.bosses.map((boss) => {
    const bossId = boss.bossId;
    const soloRows = ALL_CANDIDATES.map((id) => {
      const mons = Array.from({ length: 10 }, (_, i) => makeMon(id, TIERS.r2, i));
      const p1 = g.BlocBoss.plan(mons, { day: '2026-11-30', boss: bossId, taste: 'atk' });
      const p2 = g.BlocBoss.plan(mons, { day: '2026-12-05', boss: bossId, taste: 'all' });
      return { id, score: (p1.dmg + p2.dmg) / 2 + (p1.step + p2.step) * 50000 };
    }).sort((a, b) => b.score - a.score);
    const shortlist = soloRows.slice(0, 32).map((x) => x.id);

    const seen = new Set();
    const teams = [];
    const push = (ids) => {
      if (!ids || ids.length !== 10) return;
      for (let i = 0; i < 10; i++) {
        if (!canAdd(ids.filter((_, j) => j !== i), ids[i])) return;
      }
      const sig = [...ids].sort((a, b) => a - b).join(',');
      if (seen.has(sig)) return;
      seen.add(sig);
      teams.push(ids);
    };

    const seed = boss.legendTeam?.ids;
    if (seed?.length === 10) push(seed);
    const greedy = (skip = new Set()) => {
      const arr = [];
      for (const id of shortlist) {
        if (arr.length >= 10) break;
        if (!skip.has(id) && canAdd(arr, id)) arr.push(id);
      }
      return arr;
    };
    const base = teams[0] || greedy();
    push(base);

    // 1-slot 替补与跳过核心，生成 >=35 支强力 10 人队
    for (let slot = 9; slot >= 0; slot--) {
      const others = base.filter((_, i) => i !== slot);
      for (const cand of shortlist.slice(0, 24)) {
        if (teams.length >= 36) break;
        if (canAdd(others, cand)) {
          const next = [...base];
          next[slot] = cand;
          push(next);
        }
      }
    }
    for (let i = 0; i < 10 && teams.length < 44; i++) {
      push(greedy(new Set([base[i]])));
      for (let j = i + 1; j < 10 && teams.length < 44; j++) {
        push(greedy(new Set([base[i], base[j]])));
      }
    }

    const scored = teams.map((ids, idx) => {
      const wd2 = evalTeam(ids, bossId, TIERS.r2, 'weekday');
      const we2 = evalTeam(ids, bossId, TIERS.r2, 'weekend');
      const isSeed = idx === 0 && seed?.length === 10;
      return { ids, score: (isSeed ? 1e12 : 0) + (wd2.step + we2.step) * 1e7 + wd2.dmg + we2.dmg };
    });
    scored.sort((a, b) => b.score - a.score);

    const top20 = scored.slice(0, 20).map((item, idx) => {
      const wd0 = evalTeam(item.ids, bossId, TIERS.r0, 'weekday');
      const we0 = evalTeam(item.ids, bossId, TIERS.r0, 'weekend');
      return {
        rank: idx + 1,
        ids: item.ids,
        r0WeekdayGot: wd0.got,
        r0WeekendGot: we0.got,
        r0WeeklyGot: +(wd0.got * 5 + we0.got * 2).toFixed(1)
      };
    });
    return { bossId, nameZh: boss.nameZh, top20 };
  });
}

async function main() {
  const t0 = Date.now();
  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  const pd = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'pokedex-full.json'), 'utf8'));
  const pokedexTasteMap = new Map();
  for (const p of pd.list || []) {
    if (p.tasteRec?.main) pokedexTasteMap.set(p.id, p.tasteRec.main.startsWith('辣') ? 'atk' : 'spa');
  }
  const bbData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bloc-boss.json'), 'utf8'));
  const cfData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'candy-factory.json'), 'utf8'));
  const ugData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'underground-full.json'), 'utf8'));
  const lcData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'legend-challenges.json'), 'utf8'));
  const metaData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'meta.json'), 'utf8'));

  const onlyUg = process.argv.includes('--only=ug');
  const existingOut = onlyUg && fs.existsSync(OUT_PATH) ? JSON.parse(fs.readFileSync(OUT_PATH, 'utf8')) : null;

  // 1. 方块首领 Top 20 (同步快速计算)
  let blocBoss;
  if (onlyUg && existingOut?.blocBoss) {
    blocBoss = existingOut.blocBoss;
    console.log('[1/4] --only=ug 复用已有方块首领 Top 20');
  } else {
    console.log('[1/4] 求解 16 只宝可方块首领 Top 20...');
    blocBoss = solveBlocBossTop20(g, bbData, pokedexTasteMap);
    console.log(`  ✓ 方块首领 Top 20 完成 (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }

  const pool = new WorkerPool(NUM_WORKERS);
  try {
    // 2. 地下通道 Top 20 (6 主题 × 20 套 3+3 方案)
    console.log(`[2/4] 启动 Worker 求解 6 主题地下通道 Top 20（每套 6 只 3+3 不重样）...`);
    const ugTasks = ugData.themes.map((th) => ({ kind: 'underground', themeKey: th.key }));
    const ugResults = await Promise.all(ugTasks.map((t) => pool.run(t)));
    const underground = ugResults.map((r) => {
      const th = ugData.themes.find((x) => x.key === r.themeKey);
      return { key: r.themeKey, zh: th?.shortZh || r.themeKey, top20: r.top20 };
    });
    console.log(`  ✓ 地下通道 Top 20 完成 (${((Date.now() - t0) / 1000).toFixed(1)}s)`);

    // 3. 糖果工厂 Top 20 (18 属性)
    let candyFactory;
    if (onlyUg && existingOut?.candyFactory) {
      candyFactory = existingOut.candyFactory;
      console.log('[3/4] --only=ug 复用已有糖果工厂 Top 20');
    } else {
      console.log(`[3/4] 启动 Worker 求解 18 属性糖果工厂 Top 20...`);
      const cfTasks = cfData.types.map((t) => ({ kind: 'candy', typeKey: t.type, seedIds: t.legendTeam?.ids || [] }));
      const candyResults = await Promise.all(cfTasks.map((t) => pool.run(t)));
      candyFactory = candyResults.map((r) => {
        const t = cfData.types.find((x) => x.type === r.typeKey);
        return { type: r.typeKey, typeZh: t?.typeZh || r.typeKey, top20: r.top20 };
      });
      console.log(`  ✓ 糖果工厂 Top 20 完成 (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    }

    // 4. 神兽精英挑战 Top 20 (265 桶)
    let eliteResults;
    if (onlyUg && existingOut?.elite) {
      eliteResults = existingOut.elite;
      console.log('[4/4] --only=ug 复用已有精英挑战 Top 20');
    } else {
      console.log(`[4/4] 启动 ${NUM_WORKERS} 核求解 265 个精英挑战桶的补位队...`);
      const allSpecs = getGlobalLegendBossSpecs(g);
      const specByFoe = new Map(allSpecs.map((s) => [s.foeId, s]));
      const roamZoneById = new Map((g.LegendZones.ROAM_ZONES || []).map((z) => [z.id, z]));
      const eliteTasks = [];
      for (const b of lcData.bosses) {
        if (!b.hasElite || !b.elites) continue;
        const baseSpec = specByFoe.get(b.foeId);
        const rz = roamZoneById.get(b.foeId);
        const spec = rz
          ? { foeId: b.foeId, zoneId: rz.id, kind: 'zone', region: rz.region, weather: rz.weather || null, when: null, moon: null }
          : baseSpec;
        for (const [elStr, bucket] of Object.entries(b.elites)) {
          eliteTasks.push({ kind: 'elite', spec, elite: Number(elStr), existingTop10: bucket.top10 || [] });
        }
      }
      let doneCount = 0;
      eliteResults = await Promise.all(
        eliteTasks.map(async (t) => {
          const res = await pool.run(t);
          doneCount++;
          if (doneCount % 50 === 0 || doneCount === eliteTasks.length) {
            console.log(`  精英进度 ${doneCount}/${eliteTasks.length} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
          }
          return res;
        })
      );
    }

    const out = {
      ...(existingOut || {}),
      generatedAt: new Date().toISOString(),
      gameVersion: metaData.gameVersion,
      build: metaData.build,
      counts: {
        ...(existingOut?.counts || {}),
        eliteBuckets: eliteResults.length,
        blocBosses: blocBoss.length,
        candyTypes: candyFactory.length,
        undergroundThemes: underground.length
      },
      elite: eliteResults,
      blocBoss,
      candyFactory,
      underground
    };

    fs.writeFileSync(OUT_PATH, JSON.stringify(out), 'utf8');
    const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
    console.log(`\n✓ 已生成 ${OUT_PATH} (${kb} KB，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
