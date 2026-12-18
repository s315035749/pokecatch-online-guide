// node site/scripts/solve-fixed-raids.mjs [--verify]
// Independent offline combat receipts. Nothing here establishes map access or captures.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {plan,primaryEvidence,taskFor,verify,root,read,digest} from './solve-capture-union.mjs';
import {supplement} from './solve-raid-chroma.mjs';
import {historyPlan,withRaidHistory} from './replay-raid-chroma.mjs';
import {prepareLegendCandidates,handleSolveAndPruneBucket,finalizeEntry,finishBucket,searchPlan} from './prune-worker.mjs';
import {evalTeamCostV2} from './elite-cost-model.mjs';
import {normalizeBuildsShiny} from './shiny-dex-helper.mjs';
import {buildBucket,verifyUnion} from './publish-capture-union.mjs';
import {store} from './serial-capture.mjs';
import {capacity} from './serial-battle-pool.mjs';
import {duelEngine,duelProfile,fixedArena,finalSeed,lineupKey,sample} from './raid-fixed-duel.mjs';

const sources=['regular','preferred','history'];
const controlIds=[73821,77191,71502,73841,73831,71501];
const file=(ctx,name)=>path.join(ctx.dir,name+'.json');
const json=value=>JSON.parse(JSON.stringify(value));
export async function fixedState(){
  const current=await plan(),primary=primaryEvidence(current),patch=supplement(current,primary);
  return {current,primary,patch,rh:historyPlan(patch)};
}
export function fixedContext({current,patch,rh}){
  assert.equal(capacity,14);assert.equal(rh.patch.revision,patch.revision);
  assert.equal(patch.manifest.solver,current.revision);
  const forId=id=>patch.jobs.find(j=>j.spec.foeId===id);
  const jobs=patch.jobs,controls=controlIds.map(forId);
  const profiles={},anchors={},historyKeys={};
  for(const j of jobs){
    profiles[j.key]=duelProfile(current.g,j.spec);
    const route=patch.routes[j.key].team;
    assert.equal(profiles[j.key].routeKey,lineupKey(route.ids,route.builds));
    const rows=rh.candidates.get(j.key);
    historyKeys[j.key]=rows.map(r=>lineupKey(r.ids,r.builds));
    if(!controls.includes(j))continue;
    // Existing proofs are required only for the six independently observed controls.
    withRaidHistory(j,rh);
    const rec=read(path.join(rh.dir,j.key+'.json'));
    assert.equal(rec.firstSeed,profiles[j.key].firstSeed);
    assert.deepEqual(rec.finals.map(f=>f.key),rows.map(r=>lineupKey(r.ids,r.builds)));
    anchors[j.key]={receipt:rec.hash,firstSeed:rec.firstSeed,finals:rec.finals.map(({key,samples})=>({
      key,samples:samples.map(row=>[...row.slice(0,4),row[6]])}))};
  }
  assert.equal(jobs.length,8);assert.equal(Object.values(historyKeys).flat().length,97);
  const hashes=Object.fromEntries(['raid-fixed-duel','solve-fixed-raids','publish-capture-union','solve-capture-union','../../sim/core/engine'].map(n=>[n,digest(fs.readFileSync(new URL(n+'.mjs',import.meta.url),'utf8'))]));
  const manifest={schema:3,dexSource:'candidate-lineup',controlDexSource:'route-lineup',mode:'encounter-conditioned-duel',solver:current.revision,history:rh.revision,
    build:current.manifest.build,hashes,profiles,anchors,historyKeys,capacity,trials:100,minWins:80};
  const revision=digest(manifest);
  return {current,rh,jobs,controls,manifest,revision,dir:path.join(root,'fixed-raids',revision)};
}

export function checkCalibration(ctx,actual){
  const {anchors}=ctx.manifest;assert.deepEqual(Object.keys(actual),Object.keys(anchors));
  const byKey={};let matched=0,wins=0;
  for(const [key,expected] of Object.entries(anchors)){
    const got=actual[key];assert.equal(got.firstSeed,expected.firstSeed);
    assert.equal(got.finals.length,expected.finals.length);
    let w=0;
    for(const [index,ref] of expected.finals.entries()){
      const row=got.finals[index];assert.equal(row.key,ref.key);
      assert.equal(row.samples.length,100);assert.equal(ref.samples.length,100);
      for(const [i,sample] of ref.samples.entries()){
        assert.deepEqual(row.samples[i],sample,key+' build '+index+' seed '+(got.firstSeed+i)+': expected '+sample+', observed '+row.samples[i]);
        w+=row.samples[i][0];matched++;
      }
    }
    const trials=got.finals.length*100;
    byKey[key]={trials,matched:trials,wins:w};wins+=w;
  }
  assert.equal(matched,7200);return {bosses:6,trials:matched,matched,wins,byKey};
}

let engine;
async function work(msg){
  if(msg.kind==='ready')return process.pid;
  engine??=await duelEngine(msg.build);
  const {job}=msg,arena=fixedArena(engine,job.spec,{calibration:msg.kind==='calibrate'}),firstSeed=arena.p.firstSeed;
  if(msg.kind==='measure'||msg.kind==='calibrate'){
    const {ids,metas,builds}=msg.row;
    const samples=msg.offsets.map(i=>sample(arena.trial(ids,metas,builds,firstSeed+i)));
    await arena.settle();return {key:lineupKey(ids,builds),firstSeed,samples};
  }
  assert.equal(msg.kind,'search');
  const finals=new Map();let battles=0;
  const result=await handleSolveAndPruneBucket(msg.task,(ids,metas,raw,seed)=>{
    const r=arena.trial(ids,metas,raw,seed);battles++;
    if(battles%5000===0)console.log(msg.task.id,battles,'battles');
    const i=seed-firstSeed;
    if(i>=0&&i<100){
      assert.equal(ids.length,6);
      const builds=normalizeBuildsShiny(metas,raw),key=lineupKey(ids,builds);
      if(!finals.has(key))finals.set(key,{key,samples:[]});
      const {samples}=finals.get(key);assert.equal(samples.length,i,'Final seed order');samples.push(sample(r));
    }
    return r;
  });
  await arena.settle();assert.equal(result.id,msg.task.id);assert.equal(result.foeId,job.spec.foeId);
  assert.equal(result.bucket.searchBattles,battles);assert.equal(result.bucket.testedBuilds,finals.size);
  return {firstSeed,battles,finals:[...finals.values()],bucket:result.bucket};
}

// Keep one fixed 14-process pool across calibration, the sixteen original searches and history.
async function withPool(fn){
  const children=[],waiting=[],idle=[],pids=[];
  let failure;
  function fail(e){
    failure??=e;
    while(waiting.length)waiting.shift().reject(failure);
    for(const slot of children)if(slot.busy){slot.busy.reject(failure);slot.busy=null;}
  }
  function pump(){
    while(!failure&&waiting.length&&idle.length){
      const slot=idle.shift();slot.busy=waiting.shift();
      slot.child.send(slot.busy.msg,e=>{if(e)fail(e);});
    }
  }
  const submit=msg=>new Promise((resolve,reject)=>{
    if(failure)return reject(failure);
    waiting.push({msg,resolve,reject});pump();
  });
  let done=false;
  try{
    for(let i=0;i<capacity;i++){
      const child=fork(new URL(import.meta.url),['--child'],{execArgv:[],serialization:'advanced',windowsHide:true});
      const slot={child,busy:null};children.push(slot);idle.push(slot);
      slot.exit=new Promise(resolve=>child.once('exit',(code,signal)=>{
        if(!done)fail(Error('Unexpected worker exit '+child.pid+': '+code+'/'+signal));resolve();
      }));
      child.on('error',fail);
      child.on('message',m=>{
        if(failure)return;
        if(m.error)return fail(Error(m.error));
        if(!slot.busy)return fail(Error('Unexpected worker response'));
        slot.busy.resolve(m.data);slot.busy=null;idle.push(slot);pump();
      });
    }
    pids.push(...await Promise.all(children.map(()=>submit({kind:'ready'}))));
    assert.equal(new Set(pids).size,capacity);console.log('Workers',pids.join(','));
    return await fn(submit,pids);
  }finally{
    done=true;
    for(const {child,busy} of children){if(busy||failure)child.kill();else if(child.connected)child.disconnect();}
    await Promise.all(children.map(slot=>slot.exit));
  }
}

function rowFor(rules,key){
  const tuples=JSON.parse(key),ids=tuples.map(t=>t[0]);assert.equal(ids.length,6);
  const metas=rules.metasFor(ids);
  const builds=normalizeBuildsShiny(metas,tuples.map(([,r,t,s,sd])=>({r,t,s:!!s,sd})));
  assert.equal(lineupKey(ids,builds),key);assert(rules.eligible(ids,builds),'Illegal fixed-duel build');
  return {ids,metas,builds};
}
export function checkBranch(ctx,job,source,body,shared=new Map()){
  const {manifest,current}=ctx;
  assert(sources.includes(source));assert.equal(body.firstSeed,finalSeed(job.spec.foeId));
  const task=taskFor(job,source==='history'?'regular':source,current.core),rules=prepareLegendCandidates(task);
  assert.equal(digest([...rules.spec.legalPool].sort((a,b)=>a-b)),job.pool);
  const {finals,battles}=body,verified=new Map(),bossHp=manifest.profiles[job.key].bossHp;
  assert(finals.length&&Number.isSafeInteger(battles)&&battles>=finals.length*100);
  if(source==='history'){
    assert.deepEqual(finals.map(f=>f.key),manifest.historyKeys[job.key]);assert.equal(battles,100*finals.length);
  }
  for(const {key,samples} of finals){
    const {ids,metas,builds}=rowFor(rules,key);
    assert(!verified.has(key),'Duplicate final');assert.equal(samples.length,100);
    if(shared.has(key))assert.deepEqual(samples,shared.get(key),'Shared finals differ');shared.set(key,samples);
    let wins=0,turns=0,steps=0,ko=0;
    for(const row of samples){
      const [w,t,s,k,h]=row;assert.equal(row.length,5);
      assert((w===0||w===1)&&Number.isInteger(t)&&t>0&&Number.isInteger(s)&&s>t&&s<=6000);
      assert(Number.isInteger(k)&&k>=0&&k<=6&&h===bossHp);
      wins+=w;turns+=t;steps+=s;ko+=k;
    }
    const entry=finalizeEntry(ids,metas,builds,{wins,winRate:wins,bossHp,avgTurns:+(turns/100).toFixed(1),avgSteps:steps/100,avgKo:ko/100});
    assert.equal(entry.costScore,evalTeamCostV2(metas,builds));verified.set(key,entry);
  }
  const {bucket}=finishBucket(task,verified,80,searchPlan(task).keys);bucket.searchBattles=battles;
  if(source!=='history'){
    verify(job,source,body.bucket,current.core);
    assert.equal(body.bucket.testedBuilds,verified.size);assert.equal(body.bucket.searchBattles,battles);
    assert.equal(body.bucket.bestTestedWinRate,bucket.bestTestedWinRate);
    assert.deepEqual(json(body.bucket.qualifiedArchive),json(bucket.qualifiedArchive),'Search differs from measured finals');
  }
  return json(bucket);
}

function save(ctx,name,data){
  const filename=file(ctx,name),record={revision:ctx.revision,name,data,hash:digest(data)};
  if(fs.existsSync(filename))assert.deepEqual(read(filename),json(record));else store(filename,record);
}
function load(ctx,name){
  const r=read(file(ctx,name));assert.equal(r.name,name);assert.equal(r.revision,ctx.revision);
  assert.equal(digest(r.data),r.hash);return r.data;
}
function readAndCheck(ctx){
  assert.equal(digest(read(file(ctx,'plan'))),ctx.revision);
  const actual=load(ctx,'calibration'),calibration=checkCalibration(ctx,actual);
  const branches={},hashes={calibration:digest(actual)};
  for(const job of ctx.jobs){
    const shared=new Map(),all=branches[job.key]={};
    for(const source of sources){
      const name=job.key+'-'+source,body=load(ctx,name);hashes[name]=digest(body);
      all[source]=checkBranch(ctx,job,source,body,shared);
    }
    const union=json(buildBucket(job,all,ctx.current));verifyUnion(job,union,all);hashes[job.key]=digest(union);
  }
  return {revision:ctx.revision,dir:ctx.dir,branches,calibration,hashes};
}
export function readFixedRaids(state){
  const ctx=fixedContext(state),out=readAndCheck(ctx),seal=load(ctx,'complete');
  assert.deepEqual(seal.hashes,out.hashes);assert.deepEqual(seal.calibration,out.calibration);
  assert.equal(seal.workers.length,capacity);assert.equal(new Set(seal.workers).size,capacity);
  return out;
}

const range=(n=100,start=0)=>Array.from({length:n},(_,i)=>i+start);
export async function replayFixedSamples(state){
  const ctx=fixedContext(state),out=readFixedRaids(state),eng=await duelEngine(ctx.manifest.build);
  let count=0;
  for(const job of ctx.jobs){
    const arena=fixedArena(eng,job.spec),rules=prepareLegendCandidates({spec:job.spec});
    for(const source of sources){
      const {finals,firstSeed}=load(ctx,job.key+'-'+source);
      for(const f of [finals[0],finals.at(-1)]){
        const {ids,metas,builds}=rowFor(rules,f.key);
        for(const i of [99,0,49]){
          assert.deepEqual(sample(arena.trial(ids,metas,builds,firstSeed+i)),f.samples[i]);count++;
        }
      }
    }
    await arena.settle();
  }
  return {revision:out.revision,count};
}
async function run(state){
  const ctx=fixedContext(state),{manifest:{build}}=ctx;
  console.log('Fixed encounter directory',ctx.dir);
  if(fs.existsSync(file(ctx,'complete')))return readFixedRaids(state);
  if(!fs.existsSync(file(ctx,'plan')))store(file(ctx,'plan'),ctx.manifest);
  assert.equal(digest(read(file(ctx,'plan'))),ctx.revision);
  await withPool(async(submit,pids)=>{
    const control=Object.fromEntries(await Promise.all(ctx.controls.map(async job=>{
      const rows=ctx.rh.candidates.get(job.key),firstSeed=finalSeed(job.spec.foeId);
      const parts=await Promise.all(rows.map(row=>submit({kind:'calibrate',job,row,build,offsets:range()})));
      for(const part of parts)assert.equal(part.firstSeed,firstSeed);
      return [job.key,{firstSeed,finals:parts.map(({key,samples})=>({key,samples}))}];
    })));
    const summary=checkCalibration(ctx,control);save(ctx,'calibration',control);console.log('Calibration',summary);
    // Schedule short history chunks alongside the long searches without changing any seed.
    const worklist=['history','regular','preferred'].flatMap(source=>ctx.jobs.map(job=>({source,job})));
    await Promise.all(worklist.map(async({job,source})=>{
      const name=job.key+'-'+source;
      let body;
      if(fs.existsSync(file(ctx,name)))body=load(ctx,name);
      else if(source==='history'){
        const rows=ctx.rh.candidates.get(job.key);
        const finals=await Promise.all(rows.map(row=>submit({kind:'measure',job,row,build,offsets:range()})));
        for(const f of finals)assert.equal(f.firstSeed,finalSeed(job.spec.foeId));
        body={firstSeed:finalSeed(job.spec.foeId),battles:100*finals.length,finals:finals.map(({key,samples})=>({key,samples}))};
      }else body=await submit({kind:'search',job,build,task:taskFor(job,source,ctx.current.core)});
      const checked=checkBranch(ctx,job,source,body);save(ctx,name,body);
      console.log(name,body.battles,checked.testedBuilds,checked.qualifiedArchive.length,checked.bestTestedWinRate);
    }));
    const {hashes,calibration}=readAndCheck(ctx);save(ctx,'complete',{hashes,calibration,workers:pids});
  });
  return readFixedRaids(state);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv[2]==='--child'){
    assert(process.send);process.on('disconnect',()=>process.exit(0));
    process.on('message',async msg=>{
      try{const data=await work(msg);if(process.connected)process.send({data});}
      catch(e){if(process.connected)process.send({error:e.stack});}
    });
  }else{
    const state=await fixedState();
    const out=process.argv[2]==='--verify'?readFixedRaids(state):await run(state);
    console.log('Verified',out.revision,out.calibration,await replayFixedSamples(state));
  }
}
