import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {arena,firstSeed,metrics,profile,stamp} from './roam-duel.mjs';
import {root,plan,primaryEvidence,taskFor,digest,verify,read} from './solve-capture-union.mjs';
import {captureHistoryPlan} from './replay-capture-history.mjs';
import {prepareLegendCandidates,scoreCandidatesForBoss,buildDiverseEliteTeams,searchPlan,finalizeEntry,finishBucket} from './prune-worker.mjs';
import {R5_MILESTONE_MEGA_IDS,evalTeamCostV2,jointPeelBuilds} from './elite-cost-model.mjs';
import {colorAssignments} from './legend-lineup-rules.mjs';
import {normalizeBuildsShiny} from './shiny-dex-helper.mjs';
import {buildBucket,verifyUnion} from './publish-capture-union.mjs';
import {serialDir,store,historyTask} from './serial-capture.mjs';
import {BattlePool,capacity} from './serial-battle-pool.mjs';

const sources=['regular','preferred'];
const json=v=>JSON.parse(JSON.stringify(v));
const keyFor=(job,source)=>job.key+'-'+source;
export async function context(){
  const current=await plan(),h=captureHistoryPlan(current,primaryEvidence(current));
  const jobs=h.jobs.filter(j=>j.mode==='normal'&&j.spec.kind==='roam');
  assert.equal(jobs.length,8);assert.equal(new Set(jobs.map(j=>j.key)).size,8);
  const hashes=Object.fromEntries(['roam-duel','solve-roam-duels','solve-capture-union','publish-capture-union','serial-battle-worker'].map(name=>[name,digest(fs.readFileSync(new URL(name+'.mjs',import.meta.url),'utf8'))]));
  const profiles=Object.fromEntries(jobs.map(j=>[j.key,profile(current.g,j.spec)]));
  const manifest={schema:1,mode:'encounter-conditioned-duel',solver:current.revision,history:h.revision,build:h.manifest.build,hashes,profiles,trials:100,minWins:80};
  const revision=digest(manifest),dir=path.join(root,'roam-duel',revision);
  return {current,h,jobs,manifest,revision,dir};
}
export function message(ctx,job,source){
  assert(['history',...sources].includes(source));
  const task=taskFor(job,source==='history'?'regular':source,ctx.current.core);
  return {kind:'roam-duel',task,source,build:ctx.manifest.build,pool:job.pool,
    rows:source==='history'?historyTask(job,ctx.h).rows:undefined};
}
function rankedTeams(rules,task){
  const {spec,eligible}=rules,{axes}=searchPlan(task);
  if(task.preferredCore?.size)spec.preferredCore=task.preferredCore;
  const scores=scoreCandidatesForBoss(spec,0,axes);
  const lanes=axes.map(axis=>buildDiverseEliteTeams(spec,scores[axis.code]));
  const teams=new Map();
  for(let i=0;i<Math.max(...lanes.map(l=>l.length));i++)for(const lane of lanes){
    const ids=lane[i];if(!ids||!eligible(ids))continue;
    const roster=ids.slice().sort((a,b)=>a-b).join(',');
    if(!teams.has(roster))teams.set(roster,ids);
    if(teams.size>=64)return [...teams.values()];
  }
  return [...teams.values()];
}
function training(g,ids,metas,axis){
  const candidates=new Map();
  const push=raw=>{
    for(const colors of colorAssignments(g,ids,raw)){
      const builds=normalizeBuildsShiny(metas,colors);
      candidates.set(stamp(ids,builds),{builds,cost:evalTeamCostV2(metas,builds)});
    }
  };
  for(const rank of axis.allowRank?[1,2,3,4,5]:[0]){
    const base=metas.map(m=>{
      const s=axis.allowShiny&&!m.isLegend;
      return {s,sd:s?10:0,t:axis.allowTaste?17:0,r:axis.allowRank&&R5_MILESTONE_MEGA_IDS.has(m.id)?5:rank};
    });
    push(base);
    if(axis.allowShiny)push(base.map(b=>b.s?{...b,sd:5}:b));
    if(axis.allowTaste)push(base.map(b=>({...b,t:1})));
    if(rank===1)for(let i=0;i<6;i++)push(base.map((b,k)=>k===i?b:{...b,r:0}));
  }
  return [...candidates.values()].sort((a,b)=>a.cost-b.cost);
}
// Reuse the existing synchronous cost reducer. A rejected step requests an
// asynchronous duel only on a cache miss. Each retry replays the same decisions.
async function peel(metas,start,axis,passes){
  const cache=new Map();
  for(;;){
    let pending;
    try{
      return jointPeelBuilds(metas,start,builds=>{
        const key=stamp(metas.map(m=>m.id),builds);
        if(cache.has(key))return cache.get(key);
        pending={key,builds};throw pending;
      },{...axis,maxSteps:18,maxMovesPerStep:12});
    }catch(e){
      if(!pending||e!==pending)throw e;
      cache.set(pending.key,await passes(pending.builds));
    }
  }
}
export async function work({task,source,rows,build,pool},preview=false){
  assert(['history',...sources].includes(source));
  const rules=prepareLegendCandidates(task),{spec,metasFor,eligible}=rules;
  assert.equal(digest([...spec.legalPool].sort((a,b)=>a-b)),pool);
  const fight=await arena(spec,build),start=firstSeed(spec.foeId),finals=[];
  const {axes,keys}=searchPlan(task),evaluated=new Set();let probes=0;
  const finish=async(ids,metas,builds)=>{
    const key=stamp(ids,builds);
    if(evaluated.has(key))return;
    assert(eligible(ids,builds),'Ineligible final');
    const play=await fight.lineup(ids,metas,builds);
    const samples=Array.from({length:100},(_,i)=>play(start+i));
    metrics(samples,fight.p);finals.push({key,ids,builds,samples});evaluated.add(key);
  };
  if(source==='history'){
    for(const row of rows){
      const metas=metasFor(row.ids),builds=normalizeBuildsShiny(metas,row.builds);
      assert.equal(stamp(row.ids,builds),row.key);
      await finish(row.ids,metas,builds);
    }
  }else{
    const candidates=rankedTeams(rules,task);assert(candidates.length>0);
    for(const ids of candidates){
      const metas=metasFor(ids),cache=new Map();
      async function passes(builds){
        if(!eligible(ids,builds))return false;
        const key=stamp(ids,builds);
        if(cache.has(key))return cache.get(key);
        const play=await fight.lineup(ids,metas,builds);let wins=0;
        for(let i=0;i<12;i++){
          wins+=play(start-256+i)[0];probes++;
          if((i<6&&i+1-wins>1)||i+1-wins>2||wins>=10)break;
        }
        cache.set(key,wins>=10);return wins>=10;
      }
      for(const axis of axes){
        const choices=training(fight.g,ids,metas,axis);
        for(const {builds} of choices){
          if(!await passes(builds))continue;
          const reduced=await peel(metas,builds,axis,passes);
          await finish(ids,metas,reduced);
          await finish(ids,metas,builds);
          break;
        }
        if(preview&&finals.length)break;
      }
      if(preview&&finals.length)break;
    }
  }
  return {profile:fight.p,firstSeed:start,keys,probes,finals,...(preview?{preview:true}:{})};
}
export function audit(ctx,job,source,data,shared=new Map()){
  assert.deepEqual(data.profile,ctx.manifest.profiles[job.key]);
  assert.equal(data.firstSeed,firstSeed(job.spec.foeId));
  const {task,rows}=message(ctx,job,source),rules=prepareLegendCandidates(task);
  assert.deepEqual(data.keys,searchPlan(task).keys);
  assert.equal(digest([...rules.spec.legalPool].sort((a,b)=>a-b)),job.pool);
  assert(Number.isInteger(data.probes)&&data.probes>=0);
  if(source==='history'){
    assert.equal(data.probes,0);assert.deepEqual(data.finals.map(f=>f.key),rows.map(r=>r.key));
  }
  const evaluated=new Map();
  for(const {ids,builds,key,samples} of data.finals){
    assert.equal(stamp(ids,builds),key);assert(!evaluated.has(key));
    assert(rules.eligible(ids,builds));
    const result=metrics(samples,data.profile);
    const sampleHash=digest(samples);
    if(shared.has(key))assert.equal(shared.get(key),sampleHash,'Different outcomes on identical seeds');
    shared.set(key,sampleHash);
    const entry=finalizeEntry(ids,rules.metasFor(ids),builds,result);
    assert.equal(entry.costScore,evalTeamCostV2(rules.metasFor(ids),builds));
    evaluated.set(key,entry);
  }
  const {bucket}=finishBucket(task,evaluated,80,data.keys);
  bucket.searchBattles=data.probes+evaluated.size*100;
  if(source!=='history')verify(job,source,bucket,ctx.current.core);
  return bucket;
}
function checked(ctx,job,source,shared){
  const file=path.join(ctx.dir,keyFor(job,source)+'.json');
  const {hash,...body}=read(file);
  assert(!body.data.preview,'Preview cannot be used as a complete receipt');
  assert.equal(hash,digest(body));assert.equal(body.revision,ctx.revision);
  assert.equal(body.source,source);assert.equal(body.key,job.key);
  return {hash,bucket:audit(ctx,job,source,body.data,shared)};
}
export function union(ctx,job){
  const shared=new Map(),branches={},proof={};
  for(const source of [...sources,'history']){
    const {hash,bucket}=checked(ctx,job,source,shared);proof[source]=hash;branches[source]=bucket;
  }
  const combined=json(buildBucket(job,branches,ctx.current));
  verifyUnion(job,combined,branches);
  return {key:job.key,proof,combined};
}
export async function compute(ctx,pool){
  const {jobs,dir,revision}=ctx;
  const put=(name,value)=>{
    const file=path.join(dir,name+'.json');
    if(fs.existsSync(file))assert.equal(digest(read(file)),digest(value),'Changed '+name);
    else store(file,value);
  };
  put('plan',ctx.manifest);
  const progress={revision,build:ctx.manifest.build,mode:ctx.manifest.mode,history:{},branches:{},verified:{}};
  const save=()=>{
    store(path.join(dir,'progress.json'),progress,true);
    store(path.join(serialDir,'roam-duel-status.json'),{...progress,pid:process.pid,pids:pool.pids(),updated:new Date().toISOString()},true);
  };
  save();
  const run=async(job,source)=>{
    const name=keyFor(job,source);
    if(!fs.existsSync(path.join(dir,name+'.json'))){
      const task=message(ctx,job,source);
      const data=await pool.submit(task);
      assert(!data.preview);
      audit(ctx,job,source,data);
      const body={key:job.key,source,revision,data};put(name,{...body,hash:digest(body)});
    }
    const {hash,bucket}=checked(ctx,job,source);
    const summary={hash,tested:bucket.testedBuilds,qualified:bucket.qualifiedArchive.length,battles:bucket.searchBattles};
    if(source==='history')progress.history[job.key]=summary;else progress.branches[name]=summary;
    save();console.log(new Date().toISOString(),name,summary.tested,summary.qualified);
  };
  async function stage(list){
    const settled=await Promise.allSettled(list);
    const errors=settled.filter(s=>s.status==='rejected').map(s=>s.reason);
    if(errors.length)throw new AggregateError(errors,'Roaming duel stage failed');
  }
  await stage(jobs.map(j=>run(j,'history')));
  await stage(jobs.flatMap(j=>sources.map(source=>run(j,source))));
  for(const j of jobs){
    const out=union(ctx,j);put(j.key+'-union',out);
    progress.verified[j.key]={hash:digest(out),...out.combined.union};save();
  }
  assert.equal(Object.keys(progress.verified).length,8);
  put('complete',progress);return progress;
}
export async function run(){
  const lock=path.join(serialDir,'active.json');
  const parent=process.argv.find(v=>v.startsWith('--after='))?.slice(8);
  if(parent){
    const status=read(path.join(serialDir,'status.json'));
    assert.equal(String(status.pid),parent,'Unexpected scheduler');
    assert(status.state==='computed'||status.state==='computed-with-blocked-encounters','Prior computation did not finish: '+status.state);
    assert.equal(status.finished.length,4);
  }
  fs.writeFileSync(lock,JSON.stringify({pid:process.pid,started:new Date().toISOString(),scope:'roam-duel'}),{flag:'wx'});
  try{
    const ctx=await context();
    if(parent){
      const r=read(path.join(serialDir,'status.json')).revisions;
      assert.equal(r.history,ctx.h.revision);assert.equal(r.solver,ctx.current.revision);
    }
    const pool=new BattlePool(capacity);
    try{
      const pids=await pool.ready();assert.equal(new Set(pids).size,14);
      console.log('Duel workers',pids,'output',ctx.dir);
      return await compute(ctx,pool);
    }finally{await pool.close();}
  }finally{if(read(lock).pid===process.pid)fs.unlinkSync(lock);}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await run();
