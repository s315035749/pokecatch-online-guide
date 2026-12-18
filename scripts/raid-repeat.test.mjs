import test from 'node:test';
import assert from 'node:assert/strict';
import { zoneStepOutcome } from '../../sim/core/engine.mjs';
import { seeds, wilson, targets, context, readData, measure, summarizeHoldouts } from './raid-repeat.mjs';
import { replayZoneTrials } from './prune-worker.mjs';
import { validateMegaRaids } from './validate-mega-raid-challenges.mjs';

// Keep the two known throw outcomes reproducible across recommendation updates.
const ids = [640,598,709,71811,652,71103];
const monBuilds = ids.map((_, i) => i ? { r: 1, t: 17, s: 1, sd: 5 } : { r: 1, t: 17, s: 0 });

test('failed catch after a boss win ends one attempt',()=>{
  const events=[{type:'capture',success:false},{type:'victory'}];
  assert.equal(zoneStepOutcome(events,true).cleared,true);
  assert.equal(zoneStepOutcome([{type:'meter',won:false}],true).cleared,false);
});
test('borderline estimates do not certify the target',()=>{
  assert(wilson(8000,10000)[0]<targets[73821].minRate);
  assert(wilson(8300,10000)[0]>targets[73821].minRate);
  assert.equal(new Set([...seeds(100000000,10000),...seeds(100010000,30000)]).size,40000);
  assert.equal(1/(.8*targets[73821].catchRate),125);
});
test('one raid attempt measures the battle, even when no capture is awarded',async()=>{
  const ctx=await context(73821);
  const {engine,spec}=ctx;
  const sample=seeds(234561,12);
  const {request,results}=await replayZoneTrials(spec,1,ids,monBuilds,sample);
  const entry=await measure(ctx,{ids,monBuilds},234561,sample.length);
  assert.equal(entry.evidence.wins,results.filter(r=>r.cleared).length);
  assert.equal(request.mcap,true);
  assert.equal(request.zoneAttempt,true);
  for(const [i,seed] of sample.entries()){
    const result=await engine.runOnce(request,seed,false);
    assert.equal(result.meter.won,results[i].cleared);
    assert.equal(result.totalTurns,results[i].totalTurns);
    assert.equal(result.captureAttempts,Number(result.meter.won));
    assert.equal(result.battlesWon,Number(result.meter.won));
    assert.equal(result.zoneLoops,0);
  }
});

test('normal raid: a miss and a catch each count as one win and one roll', async()=>{
  const {spec,engine}=await context(73821);
  const sample=[4247448532,2606916997];
  const {request,results}=await replayZoneTrials(spec,1,ids,monBuilds,sample);
  for(const [i,seed] of sample.entries()){
    const {zoneAttempt,...direct}=request;
    const ref=await engine.runOnce(direct,seed,false);
    const {mc,got}=engine.g.Game.S.elite[73821];
    assert.equal(mc.tries,1);
    assert.equal(Boolean(mc.caught),i===1);
    assert.equal(got,undefined);
    assert.equal(engine.g.LegendZones.eliteBest(73821),0);
    assert.equal(ref.cleared,true);
    assert.equal(ref.meter.won,true);
    assert.equal(ref.battlesWon,1);
    assert.equal(ref.captureAttempts,1);
    assert.equal(ref.zoneLoops,0);
    assert.equal(results[i].cleared,ref.cleared);
    assert.equal(results[i].totalTurns,ref.totalTurns);
  }
});
test('independent batches keep the first measurement, disallow reused seeds and recalculate each category',()=>{
  const row=(wins,start,costScore)=>({ids:[1],monBuilds:[{r:1,s:0,t:1}],_wins:wins,winRate:wins/100,costScore,
    evidence:{wins,start,n:10000,ci95:wilson(wins,10000)}});
  const a=row(8500,100000000,500), duplicate=row(9500,200000000,500);
  const b={...row(8400,300000000,300),ids:[2]};
  const merge=(...xs)=>summarizeHoldouts({cfg:targets[73821]},[{lane:'all'},{lane:'zeroShiny'}],...xs);
  const report=merge([a],[duplicate,b]);
  assert.equal(report.eligible.length,2);
  assert.deepEqual(report.categories.map(x=>[x.minimum,x.peak]),[[300,85],[300,85]]);
  assert.throws(()=>merge([a],[a]),/Overlapping/);
  assert.equal(merge([row(8050,100000000,50)]).eligible.length,0);
});

test('formal Elite I has no throw and awards a gem on the first win',async()=>{
  const {spec,engine}=await context(73821);
  const {mcap,...formal}=spec;
  const seq=seeds(500000000,4);
  const {request,results}=await replayZoneTrials(formal,1,ids,monBuilds,seq);
  assert.equal(request.zoneAttempt,false);
  assert(!Object.hasOwn(request,'mcap'));
  assert(results.some(r=>r.cleared));
  for(const [i,seed] of seq.entries()){
    const ref=await engine.runOnce(request,seed,false);
    assert.equal(ref.cleared,results[i].cleared);
    assert.equal(ref.totalTurns,results[i].totalTurns);
    assert.equal(ref.captureAttempts,0);
    assert.equal(ref.battlesWon,Number(ref.cleared));
    if(ref.cleared) assert.equal(engine.g.Game.S.elite[73821].got[1],'gem');
  }
});

test('capture targets cover all eight bosses and exclude the reward family',async()=>{
  const {g,legal}=await context(73821);
  assert.deepEqual(Object.keys(targets).map(Number),[...g.MegaRaid.BOSSES].sort((a,b)=>a-b));
  for(const target of Object.values(targets)) {
    assert.deepEqual(target,{minRate:80,build:'c3fc96bd86',version:'0.6.247',catchRate:.01});
  }
  assert(!legal([73821,709,652,70031,275,71103]));
  assert(!legal([382,709,652,70031,275,71103]));
  assert(!legal([49317,709,652,70031,275,71103]));
});

test('a capture flag cannot turn other tiers, chroma or ordinary zones into raid trials',async()=>{
  const {spec}=await context(73821);
  for(const [input,elite] of [[spec,2],[{...spec,foeId:382,zoneId:382},1]]){
    await assert.rejects(replayZoneTrials(input,elite,ids,monBuilds,[1]),/Invalid Mega raid capture trial/);
  }
  for(const chroma of [1,2]){
    await assert.rejects(replayZoneTrials({...spec,chroma},5,ids,monBuilds,[1]),
      {message:'Replay raid chroma via openRoute'});
  }
});

test('published repeat evidence belongs only to the capture buckets',async()=>{
  const {g}=await context(73821);
  const data=readData();
  const stats=validateMegaRaids(data,g);
  assert.equal(stats.buckets,40);
  assert.equal(stats.captureBuckets,8);
  const boss=data.bosses.find(x=>x.foeId===73821);
  const {repeat}=boss.capture;
  boss.elites[1].repeat=repeat;
  assert.throws(()=>validateMegaRaids(data,g),/unexpected repeat/);
  delete boss.elites[1].repeat;
  delete boss.capture.repeat;
  assert.throws(()=>validateMegaRaids(data,g),/Missing repeat/);
  boss.capture.repeat=repeat;
  const union=repeat.union;
  delete repeat.union;
  assert.throws(()=>validateMegaRaids(data,g),/Missing repeat raid union/);
  repeat.union=union;
  const first=boss.capture.squads[0].variants[0];
  first.evidence.wins=0;
  assert.throws(()=>validateMegaRaids(data,g));
});
