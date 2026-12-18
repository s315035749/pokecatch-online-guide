// Re-evaluate the legal builds of the old shiny raid guide, independently of both searches.
// Run after normal progression is available: node site/scripts/replay-raid-chroma.mjs --ids=73821,77191
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {plan,primaryEvidence,read,digest} from './solve-capture-union.mjs';
import {supplement,correctedBranches} from './solve-raid-chroma.mjs';
import {openRoute} from './raid-chroma-path.mjs';
import {prepareLegendCandidates,finalizeEntry} from './prune-worker.mjs';

const scriptHash=digest(fs.readFileSync(new URL(import.meta.url),'utf8'));
const stamp=({ids,builds})=>JSON.stringify(ids.map((id,i)=>{
  const b=builds[i];return [id,b.r,b.t,+!!b.s,b.sd||0];
}));
export function historyPlan(patch) {
  const {bosses}=read(new URL('../docs/.vitepress/data/legend-capture-challenges.json',import.meta.url));
  const candidates=new Map(),inputs={};
  for(const job of patch.jobs){
    const bucket=bosses[job.spec.foeId];
    assert.equal(bucket.chromaPhase,2);
    const rows=prepareLegendCandidates({spec:job.spec,recheckFrom:bucket}).replay();
    assert(rows.length && new Set(rows.map(stamp)).size===rows.length,job.key);
    assert(rows.some(r=>stamp(r)===stamp(patch.routes[job.key].team)),job.key+' missing route team');
    candidates.set(job.key,rows);
    inputs[job.key]={archive:digest(bucket),keys:rows.map(stamp)};
  }
  const revision=digest({parent:patch.revision,scriptHash,inputs});
  return {patch,candidates,revision,dir:path.join(patch.dir,'history',revision)};
}
const seedFor=job=>(job.spec.foeId*5+8)*1024+12000000+256;
const fileFor=(job,h)=>path.join(h.dir,job.key+'.json');

// Rebuild every field from the current engine and the per-battle receipt. The
// guide supplies only lineups. No prior costs, rates or qualification flags.
export function historyBucket(job,h,record,proof,shared=new Map()){
  const {hash,...body}=record;
  assert.equal(hash,digest(body),'History receipt checksum');
  assert.equal(body.revision,h.revision);
  assert.equal(body.key,job.key);
  assert.equal(body.firstSeed,seedFor(job));
  assert.equal(body.source,'history');
  assert.deepEqual(body.proof,proof,'Different encounter prerequisites');
  assert.equal(proof.id,job.spec.foeId);
  assert.equal(proof.time,job.spec.time);
  assert.deepEqual(proof.stages.map(s=>s.stage),[7,1,2,3,4,5]);
  assert.deepEqual(proof.routeTeam,h.patch.routes[job.key].team);
  const rows=h.candidates.get(job.key);
  assert.deepEqual(body.finals.map(f=>f.key),rows.map(stamp),'Incomplete historical lineups');
  const qualifiedArchive=[];
  let bestTestedWinRate=0,bossHp=0;
  for(const [i,{key,samples}] of body.finals.entries()){
    assert.equal(samples.length,100,'Incomplete final');
    if(shared.has(key))assert.deepEqual(samples,shared.get(key),'Different shared trial');
    let wins=0,turns=0,steps=0,ko=0;
    for(const [w,t,s,k,hp,cap,startHp] of samples){
      assert([0,1].includes(w)&&[0,1].includes(cap));
      assert(Number.isInteger(t)&&t>0&&Number.isInteger(s)&&s>0);
      assert(Number.isInteger(k)&&k>=0&&k<=6);
      bossHp ||= startHp;
      assert(startHp===bossHp&&bossHp>0&&hp>0&&(hp===bossHp||w===1&&cap===1));
      wins+=w;turns+=t;steps+=s;ko+=k;
    }
    bestTestedWinRate=Math.max(bestTestedWinRate,wins);
    if(wins>=80){
      const {ids,metas,builds}=rows[i];
      const result=finalizeEntry(ids,metas,builds,{wins,winRate:wins,bossHp,avgTurns:+(turns/100).toFixed(1),avgKo:ko/100,avgSteps:steps/100});
      assert.equal(result.costScore,rows[i].costScore);
      assert.equal(stamp({ids,builds:result.monBuilds}),key);
      qualifiedArchive.push(result);
    }
  }
  return {trials:100,testedBuilds:rows.length,searchBattles:rows.length*100,qualifiedArchive,bossHp,bestTestedWinRate};
}

export function withRaidHistory(job,h){
  const branches=correctedBranches(job,h.patch);
  const shared=new Map();
  let proof;
  for(const source of ['regular','preferred']){
    const record=read(path.join(h.patch.dir,job.key+'-'+source+'.json'));
    proof=record.proof;
    for(const {key,samples} of record.audit.finals)shared.set(key,samples.map(s=>[...s,record.audit.hp]));
  }
  const history=historyBucket(job,h,read(fileFor(job,h)),proof,shared);
  for(const b of Object.values(branches))assert.equal(history.bossHp,b.bossHp);
  return {...branches,history};
}

async function replay(job,h){
  const {key,spec}=job, file=fileFor(job,h);
  if(!fs.existsSync(file)){
    const route=h.patch.routes[key];
    const session=await openRoute(spec,route.team,route.metas);
    const firstSeed=seedFor(job),finals=[];
    for(const row of h.candidates.get(key)){
      const samples=Array.from({length:100},(_,i)=>{
        const r=session.trial(row.ids,row.metas,row.builds,firstSeed+i);
        return [+r.cleared,r.totalTurns,r.steps,r.ko,r.meterHp,+r.captureEvent,r.bossHp];
      });
      finals.push({key:stamp(row),samples});
    }
    const body={revision:h.revision,key,source:'history',firstSeed,proof:session.proof,finals};
    const record={...body,hash:digest(body)};
    historyBucket(job,h,record,session.proof);
    const tmp=file+'.'+process.pid+'.part';
    fs.writeFileSync(tmp,JSON.stringify(record),{flag:'wx'});
    fs.renameSync(tmp,file);
  }
  const record=read(file);
  const b=historyBucket(job,h,record,record.proof);
  console.log(key,{tested:b.testedBuilds,qualified:b.qualifiedArchive.length,peak:b.bestTestedWinRate},key==='shiny-73821'?b.qualifiedArchive.map(v=>[v.ids,v.winRate,v.costScore]):'');
}
async function main(){
  const current=await plan(),h=historyPlan(supplement(current,primaryEvidence(current)));
  const ids=process.argv.find(x=>x.startsWith('--ids='))?.slice(6).split(',').map(Number);
  const jobs=h.patch.jobs.filter(j=>!ids||ids.includes(j.spec.foeId));
  assert(jobs.length&&(!ids||jobs.length===ids.length));
  fs.mkdirSync(h.dir,{recursive:true});
  console.log('History revision',h.revision);
  for(const job of jobs){
    try{await replay(job,h)}catch(e){
      console.error(job.key,e.code==='ROAMING_CLOSED'?e.message:e.stack);process.exitCode=1;
    }
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
