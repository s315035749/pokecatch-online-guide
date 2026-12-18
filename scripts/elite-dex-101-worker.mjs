import assert from 'node:assert/strict';
import { prepareLegendCandidates, replayZoneTrials, finalizeEntry } from './prune-worker.mjs';
import { evalTeamCostV2 } from './elite-cost-model.mjs';
import { duelEngine, fixedArena, sample } from './raid-fixed-duel.mjs';
import { arena } from './roam-duel.mjs';
import { buildShinyDexReqs } from './shiny-dex-helper.mjs';
import { candidates, stepsOf, code, statsOf, lower, summarize, policy, firstSeed, qualifies, impossible, searchSteps, countDex, captureMetrics } from './elite-dex-101.mjs';

let raidEngine, last;
async function context(task) {
  const {kind,job:{spec,key},build}=task;
  if(last?.key===key)return last;
  const ctx={key,rules:prepareLegendCandidates({spec})};
  if(kind==='raid') {
    raidEngine??=await duelEngine(build);
    ctx.duel=fixedArena(raidEngine,spec);
    assert.equal(ctx.duel.p.firstSeed,firstSeed(spec));
  } else if(kind==='roam') ctx.roam=await arena(spec,build);
  else assert.equal(kind,'zone');
  last=ctx;
  return ctx;
}

async function measure(ctx,spec,ids,metas,builds,offset,n) {
  const seeds=Array.from({length:n},(_,i)=>firstSeed(spec)+offset+i);
  if(ctx.duel) {
    const rows=seeds.map(seed=>sample(ctx.duel.trial(ids,metas,builds,seed)));
    await ctx.duel.settle();
    return rows;
  }
  if(ctx.roam) return seeds.map(await ctx.roam.lineup(ids,metas,builds));
  return (await replayZoneTrials(spec,spec.elite,ids,builds,seeds)).results.map(sample);
}

import {compareDex,dexOrder} from '../shared/minimum-dex.mjs';

function compare(a,b){return compareDex(a.order,b.order)||a.cost-b.cost||code(a.steps).localeCompare(code(b.steps))}
export async function solve(task) {
  const {job:{spec,mode},source,ids,sizes,build,kind}=task;
  const ctx=await context(task), {rules}=ctx;
  const metas=rules.metasFor(ids), start=stepsOf(source.monBuilds);
  const stats={battles:0,screened:0,finals:0,confirmed:0,invalid:0};
  const original=lower(source.monBuilds,start);
  assert(rules.eligible(ids,original));
  assert.equal(evalTeamCostV2(metas,original),source.costScore);
  assert.deepEqual(buildShinyDexReqs(metas,original)??{},source.shinyDexReqs??{});
  const simulate=async (builds,from,n)=>{
    const samples=await measure(ctx,spec,ids,metas,builds,from,n);
    summarize(samples,n);stats.battles+=n;return samples;
  };
  const base=await simulate(original,0,policy.trials);
  const baseline=summarize(base,policy.trials);
  for(const f of ['winRate','avgTurns','avgSteps','avgKo','bossHp'])assert.equal(baseline[f],source[f],task.id+' baseline '+f+': '+baseline[f]+' vs '+source[f]);
  const rows=[],probes=[],seen=new Set([code(start)]);
  const result=()=>({id:task.id,build,kind,stats,base,rows,probes});
  if(task.hasPlain)return result();
  function point(steps){
    const builds=lower(source.monBuilds,steps);
    assert.equal(statsOf(ids,builds),statsOf(ids,source.monBuilds));
    if(!rules.eligible(ids,builds)){stats.invalid++;return null;}
    const cost=evalTeamCostV2(metas,builds);
    if(cost>=source.costScore)return null;
    const order=dexOrder(buildShinyDexReqs(metas,builds),sizes);
    return {steps,cost,builds,order};
  }
  async function testList(list){
    const sorted=[];
    for(const steps of list){const k=code(steps);if(seen.has(k))continue;seen.add(k);const x=point(steps);if(x)sorted.push(x);}
    sorted.sort(compare);
    for(const x of sorted){
      const {steps,cost,builds}=x;
      const primary=await simulate(builds,0,policy.screen);
      const probe={steps,cost,primary}; probes.push(probe);stats.screened++;
      if(impossible(primary))continue;
      primary.push(...await simulate(builds,primary.length,policy.trials-primary.length));stats.finals++;
      const metrics=summarize(primary,policy.trials);
      if(metrics.wins<policy.minWins)continue;
      probe.extra=await simulate(builds,policy.offset,policy.confirm);stats.confirmed++;
      const check=summarize(probe.extra,policy.confirm);
      if(qualifies(metrics.wins,check.wins))return {...x,metrics,check};
    }
  }
  let best=await testList(searchSteps(source.monBuilds));
  // Repeat the regional and single-slot checks around each improved point.
  // Never pair a bonus from one battle with a result from another.
  while(best){
    const next=await testList(candidates(source.monBuilds,best.steps,true));
    if(!next)break;
    assert(compare(next,best)<0);best=next;
  }
  if(!best)return result();
  const {builds,metrics,check,cost,steps}=best;
  const {rank,_wins,namesZh,legendCount,isZeroLegend,ids:order,...v}=finalizeEntry(ids,metas,builds,metrics);
  assert.equal(v.costScore,cost);assert.deepEqual(stepsOf(v.monBuilds),steps);
  const need=countDex(v.shinyDexReqs,sizes),saved=countDex(source.shinyDexReqs,sizes)-need;
  assert(saved>=0);
  rows.push({...v,orderIds:order,isZeroShiny:!steps.some(Boolean),isZeroTaste:builds.every(b=>!b.t),isZeroRank:builds.every(b=>!b.r),
    sources:['special'],dexCheck:{wins:check.wins,trials:policy.confirm,need,saved,sourceIdx:source.variantIdx,sourceCost:source.costScore},
    ...(mode==='shiny'?{capture:captureMetrics(v.winRate/100,v.avgSteps,task.chance,task.actionMs)}:{})});
  return result();
}
if(process.send) {
  process.on('disconnect',()=>process.exit(0));
  process.on('message',async task=>{
    try {process.send({result:await solve(task)})} catch(e){process.send({error:e.stack})}
  });
}
