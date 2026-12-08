/**
 * 求解「纯常规 · 全季节无任务限制（无骑士蜗牛、无花岩怪）」0 传说起步 → 全神兽滚雪球方案 B
 * 严格排除：#589 骑士蜗牛、所有季节限定宝可梦、所有 QUEST/特殊任务宝可梦（花岩怪/火神蛾/洛托姆/牙牙系等）
 * 输出：site/docs/.vitepress/data/snowball-alt.json
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { getGlobalLegendBossSpecs, getTrueLegendPrereqs, isTeamLegal, getFullZonePool } from '../../sim/core/pools.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(SITE_DIR, '..');
const WORKER_PATH = path.resolve(ROOT_DIR, 'sim', 'workers', 'global.mjs');
const OUT_PATH = path.join(SITE_DIR, 'docs', '.vitepress', 'data', 'snowball-alt.json');

const NUM_WORKERS = Math.min(18, Math.max(4, os.cpus().length - 2));
const WIN_THRESHOLD = 80;

const ELITE_GATED_IDS = new Set([48701, 64601, 64602, 64901, 64902, 64903, 64904, 72001]);
const HIGH_THRESHOLD_IDS = new Set([720]);
const STAGE3_IDS = new Set([...ELITE_GATED_IDS, ...HIGH_THRESHOLD_IDS]);

function tierDisplayLabel(tKey, lang = 'zh') {
  if (tKey === 'raw_R0') return lang === 'en' ? 'Bare Lv.100 R0' : '裸面板 Lv.100 R0';
  const rk = tKey.split('_').pop();
  return lang === 'en' ? `Shiny + 2 Max Tastes ${rk}` : `闪光+2项满口味 ${rk}`;
}

function buildLegalTaste(g, id, foeId) {
  const st = g.Game.DEX[id].stats;
  const fst = g.Game.DEX[foeId]?.stats;
  const mainOff = st.atk >= st.spa ? 'atk' : 'spa';
  const dump = mainOff === 'atk' ? 'spa' : 'atk';
  const second = fst && fst.spa >= fst.atk ? 'spd' : 'def';
  return { hate: dump, up: { [mainOff]: 'max', [second]: 'max' } };
}

async function solveThresholdBreakthrough(g, eng, spec, ownedIds, seedBase) {
  const G = g.Game;
  const poolWithMega = [...ownedIds];
  if (ownedIds.includes(248) && !poolWithMega.includes(72481)) poolWithMega.push(72481);
  const legalPool = new Set(poolWithMega);
  const { ranked } = pickBestTeamFromOwned(g, spec, poolWithMega, 0);

  const greedy = [];
  for (const id of ranked) {
    if (greedy.length >= 6) break;
    const base = g.FORMS?.baseOf?.(id) ?? id;
    const single = g.FORMS?.single?.(id);
    if (greedy.some((x) => x === id || (g.FORMS?.baseOf?.(x) ?? x) === base || (single && g.FORMS?.single?.(x) === single))) continue;
    if (greedy.length < 5 || isTeamLegal(g, [...greedy, id], legalPool)) greedy.push(id);
  }

  const presets = [
    [72481, 717, 48701, 491, 625, 530],
    [72481, 717, 48701, 491, 625, 376],
    [72481, 717, 48701, 491, 625, 464],
    [717, 48701, 491, 38601, 625, 376],
    greedy,
  ].filter((ids) => isTeamLegal(g, ids, legalPool));

  for (const [tKey, sh, rk, ts] of [
    ['shiny_taste_R0', true, 0, true],
    ['shiny_taste_R1', true, 1, true],
    ['shiny_taste_R2', true, 2, true],
    ['shiny_taste_R3', true, 3, true],
    ['shiny_taste_R4', true, 4, true],
    ['shiny_taste_R5', true, 5, true],
  ]) {
    let bestHit = null;
    for (let idx = 0; idx < presets.length; idx++) {
      const ids = presets[idx];
      const team = ids.map((id) => {
        const isLeg = G.isLegend(id);
        return { id, level: 100, shiny: isLeg ? false : sh, rank: rk, ...(ts ? { taste: buildLegalTaste(g, id, spec.foeId) } : {}) };
      });
      let r = await eng.simulate({ mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite: 0, team, env: { weather: spec.weather || 'clear' }, runs: 100, seed: seedBase + idx * 7 });
      if (r.winRate >= WIN_THRESHOLD && r.winRate < 94) {
        r = await eng.simulate({ mode: 'zone', target: spec.zoneId, foeId: spec.foeId, elite: 0, team, env: { weather: spec.weather || 'clear' }, runs: 200, seed: seedBase + 5000 + idx * 13 });
      }
      if (r.winRate >= WIN_THRESHOLD && (!bestHit || r.winRate > bestHit.winRate)) {
        bestHit = { ids, tierKey: tKey, winRate: r.winRate, avgKo: r.avgKo ?? 0, avgTurns: r.avgTurns ?? 0 };
      }
    }
    if (bestHit) return bestHit;
  }
  return null;
}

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

function pickBestTeamFromOwned(g, spec, ownedIds, offset = 0) {
  const G = g.Game;
  const foeDex = G.DEX[spec.foeId];
  const foeMon = G.makeMon(spec.foeId, 100, { shiny: false });
  const fst = G.statsOf(foeMon);
  const wMod = (type) => {
    if (spec.weather === 'sun') return type === 'fire' ? 1.5 : type === 'water' ? 0.5 : 1;
    if (spec.weather === 'rain' || spec.weather === 'storm') return type === 'water' ? 1.5 : type === 'fire' ? 0.5 : 1;
    return 1;
  };
  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const scored = [];
  for (const id of ownedIds) {
    if (id === spec.foeId || (g.FORMS?.baseOf?.(id) ?? id) === selfBase) continue;
    const mon = G.makeMon(id, 100, { shiny: false });
    const st = G.statsOf(mon);
    const myMove = G.bestMoveAgainst(mon, foeDex.types);
    const foeMove = G.bestMoveAgainst(foeMon, G.DEX[id].types);
    const myOff = myMove.cat === 'phys' ? st.atk : st.spa;
    const foeDef = myMove.cat === 'phys' ? fst.def : fst.spd;
    let myEff = 1;
    for (const t of foeDex.types) myEff *= g.TYPE_CHART[myMove.type]?.[t] ?? 1;
    const myStab = G.DEX[id].types.includes(myMove.type) ? 1.5 : 1;
    const myDps = (myMove.power || 40) * (myMove.acc / 100) * myStab * myEff * wMod(myMove.type) * (myOff / Math.max(1, foeDef));
    const foeOff = foeMove.cat === 'phys' ? fst.atk : fst.spa;
    const myDef = foeMove.cat === 'phys' ? st.def : st.spd;
    let foeEff = 1;
    for (const t of G.DEX[id].types) foeEff *= g.TYPE_CHART[foeMove.type]?.[t] ?? 1;
    const foeStab = foeDex.types.includes(foeMove.type) ? 1.5 : 1;
    const foeDps = Math.max(1, (foeMove.power || 40) * (foeMove.acc / 100) * foeStab * foeEff * wMod(foeMove.type) * (foeOff / Math.max(1, myDef)));
    const surv = st.hp / foeDps;
    const score = myDps * Math.pow(Math.max(0.1, surv), 0.72) * (st.spe >= fst.spe ? 1.1 : 1.0);
    scored.push({ id, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const picked = [];
  const canAdd = (id) => {
    if (picked.includes(id)) return false;
    const trial = [...picked, id];
    const seen = new Set();
    for (const x of trial) {
      const k = g.FORMS?.single?.(x) || `sp:${x}`;
      if (seen.has(k)) return false;
      seen.add(k);
    }
    for (const [a, blist] of g.CONFIG.TEAM_APART || []) {
      if ((id === a && picked.some((p) => blist.includes(p))) || (blist.includes(id) && picked.includes(a))) return false;
    }
    return true;
  };
  for (let i = offset; i < scored.length && picked.length < 6; i++) if (canAdd(scored[i].id)) picked.push(scored[i].id);
  for (let i = 0; i < scored.length && picked.length < 6; i++) if (canAdd(scored[i].id)) picked.push(scored[i].id);
  return { team: picked, ranked: scored.map((s) => s.id) };
}

async function tryBeatWithOwned(g, pool, spec, ownedIds, { runs = 40, seed = 6000, allowRefine = true } = {}) {
  const { team, ranked } = pickBestTeamFromOwned(g, spec, ownedIds, 0);
  if (!team.length) return { won: false, winRate: 0, ids: [], avgKo: 6, avgTurns: 0 };
  let best = await pool.run({ kind: 'boss', spec, ids: team, level: 100, runs, seed, bossOnly: false });
  if (best.winRate >= WIN_THRESHOLD || !allowRefine || ownedIds.length <= 6) {
    return { ...best, won: best.winRate >= WIN_THRESHOLD };
  }
  const topPool = ranked.slice(0, 16);
  let cur = best;
  const selfBase = g.FORMS?.baseOf?.(spec.foeId) ?? spec.foeId;
  const ownedSet = new Set(ownedIds.filter((id) => id !== spec.foeId && (g.FORMS?.baseOf?.(id) ?? id) !== selfBase));
  for (let slot = 0; slot < cur.ids.length; slot++) {
    const neighbors = [];
    for (const cid of topPool) {
      if (cur.ids.includes(cid)) continue;
      const next = [...cur.ids];
      next[slot] = cid;
      if (next.length < 6 || isTeamLegal(g, next, ownedSet)) neighbors.push(next);
    }
    if (!neighbors.length) continue;
    const res = await Promise.all(
      neighbors.map((ids) => pool.run({ kind: 'boss', spec, ids, level: 100, runs: 25, seed: 4000, bossOnly: true }))
    );
    let slotBest = null;
    for (const r of res) {
      if (!slotBest || r.winRate > slotBest.winRate || (r.winRate === slotBest.winRate && r.avgKo < slotBest.avgKo)) slotBest = r;
    }
    if (slotBest && slotBest.winRate > cur.winRate) {
      const fullR = await pool.run({ kind: 'boss', spec, ids: slotBest.ids, level: 100, runs, seed, bossOnly: false });
      if (fullR.winRate > cur.winRate || (fullR.winRate === cur.winRate && fullR.avgKo < cur.avgKo)) {
        cur = fullR;
        if (cur.winRate >= WIN_THRESHOLD) break;
      }
    }
  }
  return { ...cur, won: cur.winRate >= WIN_THRESHOLD };
}

async function runSnowball(g, eng, pool, starters, nonEliteBosses, legendPrereqs, { fullVerify = false } = {}) {
  const owned = new Set(starters);
  const captured = new Set();
  const verifiedSteps = [];
  let wave = 0;

  while (captured.size < nonEliteBosses.length) {
    wave++;
    const unlocked = nonEliteBosses.filter(
      (b) => !captured.has(b.foeId) && (legendPrereqs[b.foeId] || []).every((req) => captured.has(req))
    );
    if (!unlocked.length) break;

    const runs = fullVerify ? 40 : 25;
    const evals = await Promise.all(
      unlocked.map((b) => tryBeatWithOwned(g, pool, b, [...owned], { runs, seed: 6000 + wave * 100, allowRefine: false }))
    );

    let newlyWon = [];
    for (let i = 0; i < unlocked.length; i++) {
      if (evals[i].winRate >= WIN_THRESHOLD) newlyWon.push({ boss: unlocked[i], res: evals[i] });
    }
    if (!newlyWon.length) {
      const candidatesToRefine = unlocked
        .map((b, i) => ({ b, wr: evals[i].winRate }))
        .sort((a, b) => b.wr - a.wr)
        .slice(0, 8);
      for (const { b } of candidatesToRefine) {
        const ref = await tryBeatWithOwned(g, pool, b, [...owned], { runs, seed: 6000 + wave * 100, allowRefine: true });
        if (ref.winRate >= WIN_THRESHOLD) newlyWon.push({ boss: b, res: ref });
      }
    }
    if (!newlyWon.length) break;

    newlyWon.sort((a, b) => b.res.winRate - a.res.winRate || a.res.avgKo - b.res.avgKo);

    if (fullVerify) {
      const waveStartOwned = [...owned];
      const waveVerify = await Promise.all(
        newlyWon.map((item, idx) =>
          pool.run({ kind: 'boss', spec: item.boss, ids: item.res.ids, level: 100, runs: 100, seed: 95000 + wave * 1000 + idx * 17, bossOnly: false })
        )
      );
      const acceptedItems = [];
      for (let i = 0; i < newlyWon.length; i++) {
        let vr = waveVerify[i];
        const boss = newlyWon[i].boss;
        if (vr.winRate < WIN_THRESHOLD) {
          const ref = await tryBeatWithOwned(g, pool, boss, waveStartOwned, { runs: 100, seed: 95000 + wave * 1000 + i * 17, allowRefine: true });
          if (ref.winRate >= WIN_THRESHOLD) vr = ref;
          else continue;
        }
        if (vr.winRate < 94) {
          let conf = await pool.run({ kind: 'boss', spec: boss, ids: vr.ids, level: 100, runs: 200, seed: 195000 + wave * 1000 + i * 29, bossOnly: false });
          if (conf.winRate < WIN_THRESHOLD) {
            const ref2 = await tryBeatWithOwned(g, pool, boss, waveStartOwned, { runs: 100, seed: 195500 + wave * 1000 + i * 31, allowRefine: true });
            if (ref2.winRate >= WIN_THRESHOLD) {
              conf = await pool.run({ kind: 'boss', spec: boss, ids: ref2.ids, level: 100, runs: 200, seed: 196000 + wave * 1000 + i * 37, bossOnly: false });
            }
          }
          if (conf.winRate < WIN_THRESHOLD) continue;
          vr = conf;
        }
        acceptedItems.push({ boss, vr });
      }
      for (const { boss, vr } of acceptedItems) {
        captured.add(boss.foeId);
        owned.add(boss.foeId);
        verifiedSteps.push({
          step: verifiedSteps.length + 1,
          wave,
          foeId: boss.foeId,
          kind: boss.kind,
          region: boss.region,
          nameZh: eng.getMonName(boss.foeId),
          prereqs: (legendPrereqs[boss.foeId] || []).map((id) => ({ id, nameZh: eng.getMonName(id) })),
          teamIds: vr.ids,
          teamNamesZh: vr.ids.map((id) => eng.getMonName(id)),
          winRate: vr.winRate,
          avgKo: vr.avgKo,
          avgTurns: vr.avgTurns,
          bossHp: vr.bossHp,
        });
      }
      const waveAccepted = acceptedItems.length;
      console.log(`  [第${String(wave).padStart(2)}波] 100次终验通过 ${waveAccepted} 只 -> 累计 ${captured.size}/${nonEliteBosses.length}`);
      if (waveAccepted === 0) break;
    } else {
      for (const item of newlyWon) {
        captured.add(item.boss.foeId);
        owned.add(item.boss.foeId);
      }
    }
  }

  return { captured: captured.size, waves: wave, owned, verifiedSteps };
}

async function main() {
  const t0 = Date.now();
  const eng = await createEngine({ autoUpdate: false });
  const g = eng.g;
  g.Game.load();

  const allBosses = getGlobalLegendBossSpecs(g);
  const legendPrereqs = getTrueLegendPrereqs(g);
  const nonEliteBosses = allBosses.filter((b) => !STAGE3_IDS.has(b.foeId));
  const eliteGatedBosses = allBosses.filter((b) => STAGE3_IDS.has(b.foeId));
  const pool = new WorkerPool(NUM_WORKERS);

  try {
    // 严格校验：全季节 + 无任务前置（仅常规野生或剧情赠送）
    const SEASON_KEYS = new Set(['spring', 'summer', 'autumn', 'winter']);
    const QUEST_SET = new Set([442, 479, 47901, 47902, 47903, 47904, 47905, 636, 637, 610, 611, 612, 588, 589]);
    const normalAllSeasonSpecies = new Set();
    const ST = g.STORY;
    for (let ci = 0; ci < ST.CHAPTERS.length; ci++) {
      const ch = ST.CHAPTERS[ci];
      const routeSteps = (ch.steps || []).filter((s) => s.kind === 'route');
      let ri = 0;
      for (const st of ch.steps || []) {
        if (st.kind === 'route') {
          if (st.wild) {
            const Aa = {
              name: st.name, bg: st.bg, areas: st.areas, species: st.species,
              habitat: st.habitat, indoor: st.indoor, climate: st.climate,
              ch: ci, lv: st.lv || ST.routeBand(ci, ri, routeSteps.length),
            };
            for (const row of getFullZonePool(g, Aa, ci)) {
              if (!row?.id || QUEST_SET.has(row.id)) continue;
              const when = row.when || [];
              if (!when.some((w) => SEASON_KEYS.has(w))) normalAllSeasonSpecies.add(row.id);
            }
          }
          ri++;
        }
        if (st.gift) {
          for (const x of [...(st.gift.choices || []), ...(st.gift.id ? [st.gift.id] : [])]) {
            if (!QUEST_SET.has(x)) normalAllSeasonSpecies.add(x);
          }
        }
      }
    }
    const isPureNormal = (targetId) => {
      if (QUEST_SET.has(targetId)) return false;
      let cur = targetId;
      while (cur) {
        if (QUEST_SET.has(cur)) return false;
        if (normalAllSeasonSpecies.has(cur)) return true;
        cur = g.Game.PREVO?.[cur]?.from || null;
      }
      return false;
    };

    const extraCandidates = [
      376, // 巨金怪 (钢/超)
      530, // 龙头地鼠 (地/钢)
      212, // 巨钳螳螂 (虫/钢)
      214, // 赫拉克罗斯 (虫/格斗)
      461, // 玛狃拉 (恶/冰)
      635, // 三首恶龙 (恶/龙)
      452, // 龙王蝎 (毒/恶)
      553, // 流氓鳄 (地/恶)
      560, // 头巾混混 (恶/格斗)
      609, // 水晶灯火灵 (鬼/火)
      94,  // 耿鬼 (鬼/毒)
      477, // 黑夜魔灵 (鬼)
      229, // 黑鲁加 (恶/火)
      359, // 阿勃梭鲁 (恶)
      197, // 月亮伊布 (恶)
      430, // 乌鸦头头 (恶/飞)
      545, // 蜈蚣王 (虫/毒)
      127, // 凯罗斯 (虫)
      469, // 远古巨蜓 (虫/飞)
      205, // 佛烈托斯 (虫/钢)
      596, // 电蜘蛛 (虫/电)
      445, // 烈咬陆鲨 (龙/地)
      681, // 坚盾剑怪 (钢/鬼)
      706, // 黏美龙 (龙)
      658, // 甲贺忍蛙 (水/恶)
      675, // 流氓熊猫 (斗/恶)
      687, // 乌贼王 (恶/超)
    ].filter(isPureNormal);

    console.log('纯常规全季节候选:', extraCandidates.map((id) => `${id}:${eng.getMonName(id)}`).join(', '));

    // Step 1: 优先寻找 k=4：[班基拉斯(248), 劈斩司令(625), 超甲狂犀(464), X]
    console.log('\n=== [1/3] 速测 k=4 ([班基拉斯, 劈斩司令, 超甲狂犀, X]) ===');
    const base3 = [248, 625, 464];
    const k4Pass = [];
    for (const cid of extraCandidates) {
      const starters = [...base3, cid];
      const sim = await runSnowball(g, eng, pool, starters, nonEliteBosses, legendPrereqs, { fullVerify: false });
      console.log(`  k=4 +${eng.getMonName(cid).padEnd(6)} => ${sim.captured}/${nonEliteBosses.length} (${sim.waves}波)`);
      if (sim.captured === nonEliteBosses.length) {
        k4Pass.push({ starters, waves: sim.waves });
        if (k4Pass.length >= 2) break;
      }
    }

    k4Pass.sort((a, b) => a.waves - b.waves);
    let chosenStarter = null;
    let full = null;

    for (const cand of k4Pass) {
      console.log(`\n=== [2/3] 100 次终验 k=4: ${cand.starters.map((i) => eng.getMonName(i)).join(' + ')} ===`);
      const res = await runSnowball(g, eng, pool, cand.starters, nonEliteBosses, legendPrereqs, { fullVerify: true });
      if (res.captured === nonEliteBosses.length) {
        chosenStarter = cand.starters;
        full = res;
        break;
      }
      const missing = nonEliteBosses.filter((b) => !res.owned.has(b.foeId)).map((b) => eng.getMonName(b.foeId));
      console.log(`  100 次终验未满 (${res.captured}/${nonEliteBosses.length})，卡关: ${missing.join('、')}`);
    }

    // 若 k=4 均未严格过全无精英锁神兽，则测 k=5 ([248, 625, 464, 212, Y] 等强虫/恶双补强)
    if (!chosenStarter) {
      console.log('\n=== [2.5/3] 尝试 k=5 ([班基拉斯, 劈斩司令, 超甲狂犀, 巨钳螳螂/玛狃拉/三首恶龙 组合]) ===');
      const k5Sets = [
        [248, 625, 464, 212, 635], // +巨钳螳螂+三首恶龙
        [248, 625, 464, 212, 461], // +巨钳螳螂+玛狃拉
        [248, 625, 464, 212, 214], // +巨钳螳螂+赫拉克罗斯
        [248, 625, 464, 214, 635], // +赫拉克罗斯+三首恶龙
        [248, 625, 464, 461, 635], // +玛狃拉+三首恶龙
      ].filter((arr) => arr.every(isPureNormal));

      for (const starters of k5Sets) {
        console.log(`\n=== 100 次终验 k=5: ${starters.map((i) => eng.getMonName(i)).join(' + ')} ===`);
        const res = await runSnowball(g, eng, pool, starters, nonEliteBosses, legendPrereqs, { fullVerify: true });
        if (res.captured === nonEliteBosses.length) {
          chosenStarter = starters;
          full = res;
          break;
        }
        const missing = nonEliteBosses.filter((b) => !res.owned.has(b.foeId)).map((b) => eng.getMonName(b.foeId));
        console.log(`  未满 (${res.captured}/${nonEliteBosses.length})，卡关: ${missing.join('、')}`);
      }
    }

    if (!chosenStarter || !full) {
      throw new Error(`未找到严格通过 ${nonEliteBosses.length}/${nonEliteBosses.length} 的纯常规起步组合`);
    }

    console.log(`\n=== [3/3] 验证 ${eliteGatedBosses.length} 个第 3 阶段高门槛与精英前置目标（100 次） ===`);
    const specialSteps = [];
    for (let i = 0; i < eliteGatedBosses.length; i++) {
      const sp = eliteGatedBosses[i];
      const r = await tryBeatWithOwned(g, pool, sp, [...full.owned], { runs: 100, seed: 97800 + i * 31, allowRefine: true });
      if (HIGH_THRESHOLD_IDS.has(sp.foeId) && r.winRate < WIN_THRESHOLD) {
        const br = await solveThresholdBreakthrough(g, eng, sp, [...full.owned], 97950 + sp.foeId);
        if (!br) throw new Error(`高门槛目标 #${sp.foeId} 未找到 >=80% 突破方案`);
        full.owned.add(sp.foeId);
        specialSteps.push({
          step: full.verifiedSteps.length + 1 + i,
          foeId: sp.foeId,
          region: sp.region,
          nameZh: eng.getMonName(sp.foeId),
          teamIds: br.ids,
          teamNamesZh: br.ids.map((id) => eng.getMonName(id)),
          winRate: br.winRate,
          bareWinRate: r.winRate,
          minTierKey: br.tierKey,
          tierLabel: `${tierDisplayLabel(br.tierKey, 'zh')} ${br.winRate}%`,
          tierLabelEn: `${tierDisplayLabel(br.tierKey, 'en')} ${br.winRate}%`,
          prereqNote: `高面板壁垒（裸 R0 最高 ${r.winRate}%）· 需${tierDisplayLabel(br.tierKey, 'zh')}`,
          prereqNoteEn: `Stat barrier (bare R0 max ${r.winRate}%) · Needs ${tierDisplayLabel(br.tierKey, 'en')}`,
          avgKo: br.avgKo,
          avgTurns: br.avgTurns,
        });
        console.log(`  [高门槛突破] ${eng.getMonName(sp.foeId)} => 裸=${r.winRate}% | ${br.tierKey}=${br.winRate}%`);
      } else {
        let finalR = r;
        if (finalR.winRate >= WIN_THRESHOLD && finalR.winRate < 94) {
          finalR = await pool.run({ kind: 'boss', spec: sp, ids: finalR.ids, level: 100, runs: 200, seed: 197800 + sp.foeId, bossOnly: false });
        }
        if (finalR.winRate >= WIN_THRESHOLD) full.owned.add(sp.foeId);
        specialSteps.push({
          step: full.verifiedSteps.length + 1 + i,
          foeId: sp.foeId,
          region: sp.region,
          nameZh: eng.getMonName(sp.foeId),
          teamIds: finalR.ids,
          teamNamesZh: finalR.ids.map((id) => eng.getMonName(id)),
          winRate: finalR.winRate,
          avgKo: finalR.avgKo,
          avgTurns: finalR.avgTurns,
        });
        console.log(`  [特殊形态] ${eng.getMonName(sp.foeId)} => WR=${finalR.winRate}%`);
      }
    }

    const minWr = Math.min(...full.verifiedSteps.map((s) => s.winRate));
    const maxWave = Math.max(...full.verifiedSteps.map((s) => s.wave));
    const result = {
      id: 'no-escavalier',
      label: `无骑士蜗牛（全季节常驻 · ${maxWave} 波）`,
      note: '全程不含季节限定骑士蜗牛与任务限定宝可梦，起步阵容全季节随时可抓。',
      starters: {
        ids: chosenStarter,
        namesZh: chosenStarter.map((id) => eng.getMonName(id)),
        minStepWinRate: minWr,
      },
      mainSteps: full.verifiedSteps,
      specialSteps,
      generatedAt: new Date().toISOString(),
    };

    fs.writeFileSync(OUT_PATH, JSON.stringify(result, null, 2), 'utf8');
    console.log(`\n✓ 已生成 ${OUT_PATH}（起步 ${chosenStarter.map((i) => eng.getMonName(i)).join('+')}，共 ${maxWave} 波 ${nonEliteBosses.length}+${eliteGatedBosses.length} 步，最低胜率 ${minWr}%，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s）`);
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
