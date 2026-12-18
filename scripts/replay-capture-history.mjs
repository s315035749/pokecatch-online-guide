// node site/scripts/replay-capture-history.mjs [--pilot] [--check]
// Non-raid archives only. Never copy the old rates, costs or training summaries.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {plan,primaryEvidence,read,root,digest} from './solve-capture-union.mjs';
import {prepareLegendCandidates,replayZoneTrials,finalizeEntry} from './prune-worker.mjs';
import {raidBases} from './raid-chroma-path.mjs';

const keyOf=({ids,builds})=>JSON.stringify(ids.map((id,i)=>{
  const b=builds[i];return [id,b.r,b.t,!!b.s,b.sd??0,b.fixed??null];
}));
const seedOf=job=>(job.spec.foeId*5+(job.spec.chroma?6+job.spec.chroma:job.spec.elite))*1024+12000000+256;
const target=(h,j)=>path.join(h.dir,j.key+'.json');
function save(file,data){
  const tmp=file+'.'+process.pid+'.part';
  fs.writeFileSync(tmp,JSON.stringify(data),{flag:'wx'});
  fs.renameSync(tmp,file);
}
export function captureHistoryPlan(current,primary){
  const normal=read(new URL('../docs/.vitepress/data/legend-challenges.json',import.meta.url));
  const shiny=read(new URL('../docs/.vitepress/data/legend-capture-challenges.json',import.meta.url));
  const regular=new Map(Object.values(normal.bosses).map(b=>[b.foeId??b.id,b]));
  const jobs=current.jobs.filter(j=>!(j.mode==='shiny'&&raidBases.has(j.spec.foeId)));
  const inputs={},candidates=new Map();
  assert.equal(jobs.length,130);
  for(const job of jobs){
    const {foeId:id,zoneId:zone}=job.spec;
    const source=job.mode==='normal'?regular.get(id):shiny.bosses[zone]?.forms?.[id]??shiny.bosses[id];
    const bucket=job.mode==='normal'?source?.normal??source?.elites?.[0]:source;
    assert(bucket,'Missing previous guide '+job.key);
    const rules=prepareLegendCandidates({spec:job.spec,recheckFrom:bucket});
    const rows=rules.replay();
    assert.equal(digest([...rules.spec.legalPool].sort((a,b)=>a-b)),job.pool);
    const keys=rows.map(keyOf);
    assert.equal(new Set(keys).size,rows.length);
    for(const row of rows)assert(rules.eligible(row.ids,row.builds));
    candidates.set(job.key,rows);
    inputs[job.key]={bucket:digest(bucket),keys,firstSeed:seedOf(job)};
  }
  const manifest={schema:1,primary:primary.revision,solver:current.revision,build:current.manifest.build,
    script:digest(fs.readFileSync(new URL(import.meta.url),'utf8')),trials:100,minWins:80,inputs};
  const revision=digest(manifest);
  return {jobs,candidates,manifest,revision,dir:path.join(root,'history',revision)};
}
export function readHistory(job,h,record=read(target(h,job))){
  const {hash,...data}=record;
  assert.equal(digest(data),hash,'Damaged receipt '+job.key);
  assert.equal(data.revision,h.revision);
  assert.equal(data.key,job.key);
  assert.equal(data.firstSeed,seedOf(job));
  assert.equal(data.source,'history');
  const rows=h.candidates.get(job.key);
  assert.deepEqual(data.finals.map(f=>f.key),rows.map(keyOf),'Missing or reordered history '+job.key);
  let bestTestedWinRate=0,bossHp=0;
  const qualifiedArchive=[];
  for(const [i,final] of data.finals.entries()){
    const {ids,metas,builds,costScore}=rows[i];
    assert.equal(final.samples.length,100);
    let wins=0,turns=0,steps=0,ko=0,hp=0;
    for(const [w,t,s,k,b] of final.samples){
      assert((w===1||w===0)&&Number.isInteger(t)&&t>0&&Number.isInteger(s)&&s>0,'No battle '+job.key);
      assert(Number.isInteger(k)&&k>=0&&k<=6&&Number.isFinite(b)&&b>0,'Invalid battle '+job.key);
      wins+=w;turns+=t;steps+=s;ko+=k;hp=b;
    }
    bossHp ||= hp;
    bestTestedWinRate=Math.max(bestTestedWinRate,wins);
    if(wins<80)continue;
    const measured=finalizeEntry(ids,metas,builds,{wins,winRate:wins,bossHp:hp,
      avgTurns:+(turns/100).toFixed(1),avgSteps:steps/100,avgKo:+(ko/100).toFixed(2)});
    assert.equal(measured.costScore,costScore);
    assert.equal(keyOf({ids,builds:measured.monBuilds}),final.key);
    qualifiedArchive.push(measured);
  }
  return {trials:100,testedBuilds:rows.length,searchBattles:100*rows.length,bossHp,bestTestedWinRate,qualifiedArchive};
}
export function checkedHistory(job,h){
  const record=read(target(h,job));
  const summary=read(path.join(h.dir,'complete.json'));
  assert.equal(summary.revision,h.revision);
  assert.equal(summary.completed,h.jobs.length);
  assert.deepEqual(Object.keys(summary.hashes),h.jobs.map(j=>j.key));
  assert.equal(summary.hashes[job.key],record.hash);
  return readHistory(job,h,record);
}
async function measure(job,h){
  const firstSeed=seedOf(job),seeds=Array.from({length:100},(_,i)=>firstSeed+i);
  const finals=[];
  for(const row of h.candidates.get(job.key)){
    const {results}=await replayZoneTrials(job.spec,job.spec.elite,row.ids,row.builds,seeds);
    const samples=results.map(r=>[+r.cleared,r.totalTurns,r.steps,r.ko,r.bossHp]);
    finals.push({key:keyOf(row),samples});
  }
  const body={key:job.key,revision:h.revision,source:'history',firstSeed,finals};
  const record={...body,hash:digest(body)};
  readHistory(job,h,record);
  save(target(h,job),record);
}
async function main(){
  const current=await plan(),h=captureHistoryPlan(current,primaryEvidence(current));
  const check=process.argv.includes('--check'),pilot=process.argv.includes('--pilot');
  const jobs=pilot?h.jobs.filter(j=>j.spec.foeId===720):h.jobs;
  const planned=Object.fromEntries(['normal','shiny'].map(m=>[m,jobs.filter(j=>j.mode===m).reduce((n,j)=>n+h.candidates.get(j.key).length,0)]));
  console.log('History',h.revision,jobs.length,planned);
  const manifest=path.join(h.dir,'plan.json');
  if(!check&&!fs.existsSync(manifest)){
    fs.mkdirSync(h.dir,{recursive:true});save(manifest,h.manifest);
  }
  assert.equal(digest(read(manifest)),h.revision);
  const summary={revision:h.revision,planned,completed:0,hashes:{},totals:{}};
  for(const job of jobs){
    if(!check&&!fs.existsSync(target(h,job)))await measure(job,h);
    const rec=read(target(h,job)),v=readHistory(job,h,rec);
    summary.hashes[job.key]=rec.hash;
    const t=summary.totals[job.mode]??={tested:0,battles:0,qualified:0,teams:0};
    t.tested+=v.testedBuilds;t.battles+=v.searchBattles;t.qualified+=v.qualifiedArchive.length;
    t.teams+=new Set(v.qualifiedArchive.map(x=>x.ids.slice().sort((a,b)=>a-b).join(','))).size;
    summary.completed++;
    if(!check&&!pilot)save(path.join(h.dir,'progress.json'),summary);
    if(summary.completed<=2||summary.completed%10===0)console.log(summary.completed,job.key,v.testedBuilds,v.qualifiedArchive.length);
  }
  const final=path.join(h.dir,pilot?'pilot.json':'complete.json');
  if(check)assert.deepEqual(read(final),summary);else save(final,summary);
  console.log('Verified',summary.completed,summary.totals);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
