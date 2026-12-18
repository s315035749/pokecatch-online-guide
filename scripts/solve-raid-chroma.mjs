// node site/scripts/solve-raid-chroma.mjs [--id=73821] [--routes-only]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {plan,primaryEvidence,root,read,digest,taskFor,verify,combine} from './solve-capture-union.mjs';
import {openRoute,raidBases,selectRouteTeam} from './raid-chroma-path.mjs';
import {prepareLegendCandidates,handleSolveAndPruneBucket} from './prune-worker.mjs';
import {normalizeBuildsShiny} from './shiny-dex-helper.mjs';

const sources=['regular','preferred'];
const save=(target,value)=>{
  const temp=target+'.'+process.pid+'.part';
  fs.writeFileSync(temp,JSON.stringify(value),{flag:'wx'});
  fs.renameSync(temp,target);
};
export function routeFor(job,jobs,bosses) {
  const id=job.spec.foeId,base=raidBases.get(id);
  const checks=[job,...[base,...(base===384?[383,382]:[])].map(foe=>jobs.find(j=>j.key==='normal-'+foe))]
    .map(j=>prepareLegendCandidates({spec:j.spec}));
  const team=selectRouteTeam(bosses[id],checks);
  return {team,metas:checks[0].metasFor(team.ids)};
}
export function supplement(current,primary) {
  const archive=new URL('../docs/.vitepress/data/legend-capture-challenges.json',import.meta.url);
  const {bosses}=read(archive);
  const jobs=[...raidBases.keys()].map(id=>current.jobs.find(j=>j.key==='shiny-'+id));
  const routes=Object.fromEntries(jobs.map(j=>[j.key,routeFor(j,current.jobs,bosses)]));
  const hashes=Object.fromEntries(['raid-chroma-path','solve-raid-chroma','solve-capture-union'].map(n=>[n,digest(fs.readFileSync(new URL(n+'.mjs',import.meta.url),'utf8'))]));
  const manifest={schema:1,parent:primary.revision,solver:current.revision,hashes,jobs,
    build:current.manifest.build,seedTeams:Object.fromEntries(jobs.map(j=>[j.key,routes[j.key].team]))};
  const revision=digest(manifest);
  return {jobs,routes,manifest,revision,dir:path.join(root,'raid-chroma',revision),core:current.core};
}
const stamp=(ids,builds)=>JSON.stringify(ids.map((id,i)=>[id,builds[i].r,builds[i].t,+!!builds[i].s,builds[i].sd||0]));
const startSeed=id=>(id*5+8)*1024+12000000+256;
export function validateReceipt(job,source,record,patch){
  const id=job.spec.foeId,base=raidBases.get(id);
  assert.equal(record.revision,patch.revision);
  assert.equal(record.key,job.key);
  assert.equal(record.source,source);
  const {proof,bucket,audit}=record;
  assert.equal(record.hash,digest({proof,bucket,audit}));
  assert.equal(proof.id,id);assert.equal(proof.base,base);assert.equal(proof.time,job.spec.time);
  assert.deepEqual(proof.routeTeam,patch.manifest.seedTeams[job.key]);
  assert.deepEqual(proof.catches.map(r=>r.id),base===384?[383,382,384]:base===719?[703,719]:[base]);
  assert(proof.catches.every(r=>r.encounters>0&&r.attempts>0&&r.steps>0));
  assert.deepEqual(proof.stages.map(r=>r.stage),[7,1,2,3,4,5]);
  assert(proof.stages.every(r=>r.wins>0&&r.wins<=r.attempts&&r.first.bossHp>0&&r.first.totalTurns>0));
  assert(audit.starts>0&&audit.starts===audit.finished&&audit.finished===bucket.searchBattles);
  assert(audit.hp>0 && bucket.bossHp===audit.hp);
  assert.equal(audit.firstSeed,startSeed(id));
  assert.equal(audit.finals.length,bucket.testedBuilds);
  const rows=verify(job,source,bucket,patch.core);
  const finals=new Map();
  for(const {key,samples} of audit.finals){
    assert(!finals.has(key),'duplicate final');
    assert.equal(samples.length,100);
    let wins=0,turns=0,steps=0,ko=0;
    for(const [w,t,s,k,meterHp,captureEvent] of samples){
      assert(meterHp>0&&(meterHp===audit.hp||w===1&&captureEvent===1));
      assert((w===0||w===1)&&Number.isInteger(t)&&t>0&&Number.isInteger(s)&&s>0&&Number.isInteger(k)&&k>=0&&k<=6);
      wins+=w;turns+=t;steps+=s;ko+=k;
    }
    finals.set(key,{wins,turns:+(turns/100).toFixed(1),steps:steps/100,ko:ko/100});
  }
  assert.equal(bucket.bestTestedWinRate,Math.max(...Array.from(finals.values(),f=>f.wins)));
  for(const row of rows){
    const key=stamp(row.ids,row.monBuilds);
    assert.deepEqual(finals.get(key),{wins:row._wins,turns:row.avgTurns,steps:row.avgSteps,ko:row.avgKo});
    assert.equal(row.bossHp,audit.hp);
    finals.delete(key);
  }
  assert([...finals.values()].every(v=>v.wins<80),'Dropped qualifying measurement');
  return bucket;
}
function filename(job,source,patch){return path.join(patch.dir,job.key+'-'+source+'.json')}
export function correctedBranches(job,patch){
  assert.equal(digest(read(path.join(patch.dir,'plan.json'))),patch.revision,'Missing matching supplement');
  const records=sources.map(s=>read(filename(job,s,patch)));
  assert.deepEqual(records[0].proof,records[1].proof);
  const branches=Object.fromEntries(sources.map((s,i)=>[s,validateReceipt(job,s,records[i],patch)]));
  const common=new Map(records[0].audit.finals.map(f=>[f.key,f.samples]));
  for(const f of records[1].audit.finals)if(common.has(f.key))assert.deepEqual(f.samples,common.get(f.key),'Shared final differs');
  return branches;
}
async function solve(job,source,session,patch){
  const task=taskFor(job,source,patch.core),finals=new Map();
  const audit={starts:0,finished:0,hp:0,firstSeed:startSeed(job.spec.foeId)};
  const result=await handleSolveAndPruneBucket(task,(ids,metas,builds,seed)=>{
    const match=session.trial(ids,metas,builds,seed);
    audit.starts++;
    if(!audit.hp)audit.hp=match.bossHp;
    assert(match.bossHp===audit.hp&&match.totalTurns>0);
    const i=seed-audit.firstSeed;
    if(i>=0&&i<100){
      const key=stamp(ids,normalizeBuildsShiny(metas,builds));
      if(!finals.has(key))finals.set(key,[]);
      const samples=finals.get(key);
      assert.equal(samples.length,i,'Unexpected final seed');
      samples.push([+match.cleared,match.totalTurns,match.steps,match.ko,match.meterHp,+match.captureEvent]);
    }
    audit.finished++;
    if(audit.finished%5000===0)console.log(new Date().toISOString(),task.id,audit.finished,'battles');
    return match;
  });
  assert.equal(result.foeId,job.spec.foeId);assert.equal(result.id,task.id);
  audit.finals=Array.from(finals,([key,samples])=>({key,samples}));
  const payload={proof:session.proof,bucket:result.bucket,audit};
  const record={revision:patch.revision,key:job.key,source,hash:digest(payload),...payload};
  validateReceipt(job,source,record,patch);
  save(filename(job,source,patch),record);
  console.log(task.id,audit.finished,'battles',audit.finals.length,'finals',result.bucket.qualifiedArchive.length,'qualified');
}
async function main(){
  const current=await plan(),primary=primaryEvidence(current),patch=supplement(current,primary);
  const {dir,revision,routes,manifest}=patch;
  fs.mkdirSync(dir,{recursive:true});
  console.log('Supplement',revision,'parent',primary.revision);
  const planFile=path.join(dir,'plan.json');
  if(!fs.existsSync(planFile))save(planFile,manifest);
  assert.equal(digest(read(planFile)),revision);
  const only=process.argv.find(x=>x.startsWith('--id='))?.slice(5);
  const check=process.argv.includes('--routes-only');
  const list=patch.jobs.filter(j=>!only||String(j.spec.foeId)===only);
  assert(list.length);
  const report={revision,completed:[],blocked:[],failed:[]};
  for(const job of list){
    const {key,spec}=job,{team,metas}=routes[key];
    try{
      const todo=sources.filter(s=>!fs.existsSync(filename(job,s,patch)));
      if(check||todo.length){
        const session=await openRoute(spec,team,metas);
        const seeds=[startSeed(spec.foeId),startSeed(spec.foeId)+1,startSeed(spec.foeId)];
        const replays=seeds.map(n=>session.trial(team.ids,metas,team.builds,n));
        assert.deepEqual(replays[0],replays[2]);
        console.log(key,'ready',replays[0].bossHp,'HP',session.proof.stages.map(s=>s.attempts));
        if(check){report.completed.push({key,proof:session.proof,replays});continue;}
        for(const source of todo)await solve(job,source,session,patch);
      }
      const {stats}=combine(job,correctedBranches(job,patch),patch.core);
      report.completed.push(stats);
      console.log(key,stats.teams,'teams');
    }catch(e){
      const closed=e.code==='ROAMING_CLOSED';
      report[closed?'blocked':'failed'].push({key,reason:e.message.slice(0,500)});
      console.error(key,closed?e.message:e.stack.slice(0,1150));
      process.exitCode=1;
    }finally{
      const name=(check?'routes':'progress')+(only?'-'+only:'')+'.json';
      save(path.join(dir,name),report);
    }
  }
  if(!only&&!check&&report.completed.length===8)save(path.join(dir,'complete.json'),report);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
