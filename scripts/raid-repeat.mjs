import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism, freemem } from 'node:os';
import { createEngine } from '../../sim/core/engine.mjs';
import { getCausalLegendPool, isChallengeMember } from '../../sim/core/pools.mjs';
import { evalTeamCostV2, GUARANTEED_MEGA_IDS } from './elite-cost-model.mjs';
import { matchesQuota } from '../shared/challenge-quotas.mjs';
import { finalizeEntry, prepareLegendCandidates, replayZoneTrials } from './prune-worker.mjs';

export const targets = Object.fromEntries([71501,73801,73821,77191,71502,73841,73811,73831].map(id =>
  [id, { minRate: 80, build: 'c3fc96bd86', version: '0.6.247', catchRate: 0.01 }]));
export const dataPath = new URL('../docs/.vitepress/data/mega-raid-challenges.json', import.meta.url);
export const readData = () => JSON.parse(readFileSync(dataPath, 'utf8'));
export const signature = x => JSON.stringify(x.ids.map((id,i) => {
  const b = x.monBuilds[i];
  return [id, b.r, +!!b.s, b.sd ?? 0, b.t];
}));
export function wilson(w, n, z = 1.959963984540054) {
  assert(Number.isInteger(w) && Number.isInteger(n) && w >= 0 && w <= n && n > 0);
  const p = w / n, zz = z*z, d = 1 + zz/n;
  const c = (p + zz/(2*n))/d, r = z*Math.sqrt((p*(1-p) + zz/(4*n))/n)/d;
  return [Math.max(0, c-r)*100, Math.min(1, c+r)*100];
}
export function seeds(start, n) {
  // An odd multiplier permutes 32-bit integers. Disjoint input windows never collide.
  return Array.from({length: n}, (_,i) => (Math.imul(start+i, 0x9e3779b1) + 0x51a7b1e3) >>> 0);
}
// Use the same actual eligibility for every search, regardless of the originating filter.
export function summarizeHoldouts({cfg,g}, results, ...batches) {
  const cost = (a,b) => a.costScore-b.costScore || b.winRate-a.winRate;
  const high = (a,b) => b.winRate-a.winRate || cost(a,b);
  const measured = new Map(), windows = [];
  for (const row of batches.flat()) {
    const {wins,n,start,ci95,initialWins} = row.evidence;
    assert(Number.isInteger(start) && start>=100000000 && start+n<=2**32);
    assert(n>=10000 && wins===row._wins && row.winRate===100*wins/n);
    assert.deepEqual(ci95,wilson(wins,n));
    assert(n===10000 || (n===40000 && Number.isInteger(initialWins) && Math.abs(initialWins/100-cfg.minRate)<=2));
    assert(windows.every(([lo,hi])=>start>=hi || start+n<=lo),'Overlapping verification seeds');
    windows.push([start,start+n]);
    // A duplicate cannot replace a preselected measurement with a luckier rerun.
    if (!measured.has(signature(row))) measured.set(signature(row),row);
  }
  const final = [...measured.values()];
  const eligible = final.filter(x=>x.evidence.ci95[0]>=cfg.minRate).sort(cost);
  const laneMatches=(v,k)=>{
    if(k==='all')return true;
    if(k==='zeroLegend')return v.isZeroLegend;
    if(k==='noMega')return v.ids.every(id=>!g.FORMS.isMega(id));
    if(k==='noLegendMega')return v.ids.every(id=>!g.FORMS.isMega(id)||!g.Game.isLegend(id));
    if(k==='noRegularMega')return v.ids.every(id=>!g.FORMS.isMega(id)||g.Game.isLegend(id)||GUARANTEED_MEGA_IDS.has(id));
    return matchesQuota(k,v);
  };
  const categories = results.map(({lane,battles,fresh,examined})=>{
    const best = final.filter(v=>laneMatches(v,lane)).sort(high)[0];
    assert(best,lane);
    const min = eligible.find(v=>laneMatches(v,lane));
    return {lane,battles,fresh,examined,minimum:min?.costScore??null,peak:best.winRate,...best.evidence};
  });
  return {final,eligible,categories};
}

export function beforeRaidReward(g,foeId,ids) {
  const base = g.FORMS.baseOf(foeId);
  const reachable = getCausalLegendPool(g,[...ids],{zoneId:foeId,foeId,elite:1,chroma:0});
  return new Set(reachable.filter(id=>isChallengeMember(g,id) && g.FORMS.baseOf(id)!==base));
}
export async function context(foeId) {
  const cfg = targets[foeId];
  assert(cfg, 'No repeat target for this boss');
  const engine = await createEngine({autoUpdate:false,indexStoryForSimulation:true});
  const {g} = engine;
  g.Game.load();
  const zone = g.LegendZones.get(foeId), idx = g.MegaRaid.BOSSES.indexOf(foeId);
  assert.equal(engine.manifest.build, cfg.build);
  assert.equal(g.CONFIG.VERSION, cfg.version);
  assert(zone.mega && idx >= 0 && g.LegendZones.eliteReward(1,foeId) === 'gem');
  assert.equal(g.CONFIG.ELITE.CHROMA.CATCH, cfg.catchRate);
  const spec = {foeId,zoneId:foeId,elite:1,mcap:true,chroma:0,kind:'zone',weather:zone.weather,region:zone.region,
    time:Date.UTC(2026,11,1,12)+idx*7*86400000};
  const ctx = prepareLegendCandidates({spec,elite:1,existingTop10:[]});
  const available = beforeRaidReward(g,foeId,ctx.spec.legalPool);
  const legal = (ids, builds) => ids.length === 6 && ctx.eligible(ids,builds) &&
    ids.every(id => available.has(id)) && ids.filter(id=>g.FORMS.isMega(id)).length <= 1;
  return {engine,g,spec,cfg,ctx,legal};
}
export async function measure(context, row, start, n) {
  const {ids,monBuilds}=row, {ctx,spec,legal}=context;
  assert(legal(ids,monBuilds), `Illegal team: ${ids}`);
  const {results} = await replayZoneTrials(spec,1,ids,monBuilds,seeds(start,n));
  assert.equal(results.length,n);
  const wins=results.filter(r=>r.cleared).length;
  const mean=k=>results.reduce((s,r)=>s+r[k],0)/n;
  const entry=finalizeEntry(ids,ctx.metasFor(ids),monBuilds,{wins,winRate:100*wins/n,
    avgTurns:+mean('totalTurns').toFixed(2), avgKo:+mean('ko').toFixed(2),avgSteps:+mean('steps').toFixed(2),bossHp:results[0].bossHp});
  assert.equal(signature(entry),signature(row));
  assert.equal(entry.costScore,evalTeamCostV2(ctx.metasFor(ids),entry.monBuilds));
  return {...entry,evidence:{wins,n,start,ci95:wilson(wins,n)}};
}
export async function pool(tasks, url = import.meta.url, max = 14) {
  const results=[], queue=tasks.map((task,i)=>({task,i}));
  const lanes=Math.min(max, Math.max(1,availableParallelism()-4),tasks.length,Math.floor((freemem()/1048576-4096)/500));
  assert(lanes>0,'Insufficient memory or empty batch');
  let failed;
  async function run(){
    const worker = new Worker(new URL(url), {execArgv:[]});
    try {
      while(queue.length && !failed){
        const {task,i}=queue.shift();
        const value=await new Promise((resolve,reject)=>{
          const error=err=>{worker.off('message',message);reject(err)};
          const message=r=>{worker.off('error',error);r.error?reject(new Error(r.error)):resolve(r.result)};
          worker.once('error',error); worker.once('message',message); worker.postMessage({repeatTask:task});
        });
        results[i]=value;
      }
    } catch(err) { failed=err; } finally { await worker.terminate(); }
  }
  await Promise.all(Array.from({length:lanes},run));
  if(failed) throw failed;
  return results;
}
if(!isMainThread) {
  const contexts = new Map();
  parentPort.on('message',async ({repeatTask:t})=>{
    if(!t || t.search) return;
    try {
      if(!contexts.has(t.foeId)) contexts.set(t.foeId,await context(t.foeId));
      const result = await measure(contexts.get(t.foeId),t.row,t.start,t.n);
      parentPort.postMessage({result});
    } catch(e) { parentPort.postMessage({error:e.stack}); }
  });
}
