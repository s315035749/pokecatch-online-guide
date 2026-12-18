import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {read} from './solve-capture-union.mjs';
import {buildBucket,verifyUnion} from './publish-capture-union.mjs';
import {fixedState,fixedContext,readFixedRaids,checkCalibration,checkBranch,replayFixedSamples} from './solve-fixed-raids.mjs';
import {duelEngine,fixedArena,duelProfile,sample} from './raid-fixed-duel.mjs';

const state=await fixedState(),ctx=fixedContext(state);
const record=name=>read(path.join(ctx.dir,name+'.json')).data;

test('all six independent control series: 7200 exact matches, reject altered and incomplete trials',()=>{
  const data=record('calibration');
  const summary=checkCalibration(ctx,data);
  assert.deepEqual([summary.bosses,summary.trials,summary.matched,summary.wins],[6,7200,7200,2853]);
  for(const j of ctx.controls){
    const copy=structuredClone(data);copy[j.key].finals.at(-1).samples[99][1]++;
    assert.throws(()=>checkCalibration(ctx,copy),/seed/);
  }
  data['shiny-73821'].finals[1].samples.pop();assert.throws(()=>checkCalibration(ctx,data));
});

test('route dex stays constant across two builds with different requested tiers',async()=>{
  const j=ctx.controls[0],arena=fixedArena(await duelEngine(ctx.manifest.build),j.spec,{calibration:true});
  const rows=ctx.rh.candidates.get(j.key),seed=arena.p.firstSeed+99;
  const outputs=[];
  for(const {ids,metas,builds} of rows.slice(0,2))outputs.push(sample(arena.trial(ids,metas,builds,seed)));
  await arena.settle();assert.deepEqual(outputs[0],outputs[1]);
  const prod=fixedArena(await duelEngine(ctx.manifest.build),j.spec);
  const trials=rows.slice(0,2).map(({ids,metas,builds})=>sample(prod.trial(ids,metas,builds,seed)));
  await prod.settle();assert.deepEqual(trials[0],outputs[0]);assert.notDeepEqual(trials[1],outputs[1]);
  assert.deepEqual(outputs[1],ctx.manifest.anchors[j.key].finals[1].samples[99]);
});

test('custom arena: reject wrong target conditions and isolate a solo probe from the next trial',async()=>{
  const job=ctx.jobs[0],spec=job.spec;
  assert.throws(()=>duelProfile(ctx.current.g,{...spec,chroma:1}));
  assert.throws(()=>duelProfile(ctx.current.g,{...spec,weather:'sun'}));
  const eng=await duelEngine(ctx.manifest.build),a=fixedArena(eng,spec);
  const {ids,metas,builds}=ctx.rh.candidates.get(job.key)[0];
  const before=sample(a.trial(ids,metas,builds,a.p.firstSeed));
  const solo=a.trial(ids.slice(0,1),metas.slice(0,1),builds.slice(0,1),a.p.firstSeed+256);
  assert(solo.totalTurns>0&&solo.totalDmg>=0&&solo.ko<=1);
  assert.deepEqual(sample(a.trial(ids,metas,builds,a.p.firstSeed)),before);
  await a.settle();assert.equal(eng.g.Adventure.state.zone,null);
});

test('all 97 historical builds and sixteen searches retain every qualifying build at 80/100',()=>{
  const {branches}=readFixedRaids(state);
  assert.deepEqual(Object.keys(branches),ctx.jobs.map(j=>j.key));
  for(const j of ctx.jobs){
    const b=branches[j.key];assert.equal(b.history.testedBuilds,ctx.rh.candidates.get(j.key).length);
    for(const source of ['regular','preferred','history']){
      const data=record(j.key+'-'+source),bucket=b[source];
      const wins=data.finals.map(f=>f.samples.reduce((n,r)=>n+r[0],0));
      assert.equal(bucket.bestTestedWinRate,Math.max(...wins));
      assert.equal(bucket.qualifiedArchive.length,wins.filter(w=>w>=80).length);
      assert.equal(bucket.testedBuilds,wins.length);
      assert(bucket.qualifiedArchive.every(r=>r._wins>=80&&r._wins===r.winRate));
    }
    const union=JSON.parse(JSON.stringify(buildBucket(j,b,state.current)));verifyUnion(j,union,b);
  }
});

test('reject bad seed, dropped battle, duplicate history, mismatched HP, changed shared trial, wrong cost',()=>{
  const j=ctx.jobs[0];const history=()=>record(j.key+'-history');
  for(const alter of [
    b=>b.firstSeed++, b=>b.finals[0].samples.pop(), b=>b.finals[1]=b.finals[0],
    b=>b.finals[0].samples[0][4]++, b=>b.finals[0].samples[0][3]=-1
  ]){
    const b=history();alter(b);assert.throws(()=>checkBranch(ctx,j,'history',b));
  }
  const shared=new Map();checkBranch(ctx,j,'history',history(),shared);
  const bad=history();bad.finals[0].samples[0][2]++;
  assert.throws(()=>checkBranch(ctx,j,'history',bad,shared),/Shared finals differ/);
  const regular=record(j.key+'-regular');
  if(regular.bucket.qualifiedArchive.length)regular.bucket.qualifiedArchive[0].costScore++;
  else regular.bucket.bestTestedWinRate=80;
  assert.throws(()=>checkBranch(ctx,j,'regular',regular));
});

test('replay first and last builds of all twenty-four branches at nonsequential seeds',async()=>{
  assert.equal((await replayFixedSamples(state)).count,144);
});
