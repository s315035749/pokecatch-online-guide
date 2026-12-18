// node site/scripts/solve-capture-union.mjs [--workers=4] [--pilot]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createEngine } from '../../sim/core/engine.mjs';
import { getGlobalLegendBossSpecs } from '../../sim/core/pools.mjs';
import { readCorePool, mergeEliteCandidates } from './elite-core-preference.mjs';
import { prepareLegendCandidates } from './prune-worker.mjs';
import { evalTeamCostV2 } from './elite-cost-model.mjs';
import { FINAL_EVAL_RUNS, NORMAL_MIN_WIN_RATE } from './elite-frontier.mjs';

export const root = fileURLToPath(new URL('../../capture-union-0247/',import.meta.url));
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const read = f => JSON.parse(fs.readFileSync(f,'utf8'));
const sources = ['regular','preferred'];
const workerScript = new URL('./prune-worker.mjs',import.meta.url);
const save = (f,obj) => {
  const tmp = f + '.' + process.pid + '.part';
  fs.writeFileSync(tmp,JSON.stringify(obj),{flag:'wx'});
  fs.renameSync(tmp,f);
};
export async function plan() {
  const engine = await createEngine({autoUpdate:false,indexStoryForSimulation:true});
  const {g} = engine;
  g.Game.load();
  const build = engine.manifest.build, version = g.CONFIG.VERSION;
  assert.equal(build,'c3fc96bd86');
  assert.equal(version,'0.6.247');
  assert.equal(FINAL_EVAL_RUNS,100);
  assert.equal(NORMAL_MIN_WIN_RATE,80);
  assert(g.CONFIG.ELITE.CHROMA.ON);
  const core = readCorePool(), specs = getGlobalLegendBossSpecs(g);
  const jobs=[];
  function add(mode,spec) {
    const {foeId,zoneId,region,weather,when,moon,time,kind}=spec;
    const shiny=mode==='shiny';
    const normalized=JSON.parse(JSON.stringify({zoneId,foeId,region,weather,when,moon,time,kind,elite:shiny?5:0,chroma:shiny?2:0}));
    const rules=prepareLegendCandidates({spec:normalized,elite:normalized.elite,existingTop10:[]});
    const pool=[...rules.spec.legalPool].sort((a,b)=>a-b);
    jobs.push({key:mode+'-'+foeId,mode,spec:normalized,pool:digest(pool),poolSize:pool.length});
  }
  for (const spec of specs) add('normal',spec);
  const global = new Map(specs.map(s=>[s.foeId,s]));
  for (const z of g.LegendZones.ZONES.filter(z=>!z.noElite)) {
    for(const foeId of z.forms??[z.id]) add('shiny',{...global.get(z.id),foeId,zoneId:z.id});
  }
  for(const z of g.LegendZones.ROAM_ZONES) add('shiny',{foeId:z.id,zoneId:z.id,region:z.region,weather:z.weather,kind:'zone'});
  for (const [idx,id] of [...g.MegaRaid.BOSSES].entries()) {
    const z=g.LegendZones.get(id);
    add('shiny',{foeId:id,zoneId:id,region:z.region||'kalos',weather:z.weather,kind:'zone',time:Date.UTC(2026,11,1,12)+idx*7*86400000});
  }
  assert.equal(jobs.filter(j=>j.mode==='normal').length,67);
  assert.equal(jobs.length,138);
  assert.equal(new Set(jobs.map(j=>j.key)).size,138);
  for(const j of jobs)assert(j.spec.zoneId && j.spec.region && j.poolSize>6,j.key);
  const priority = [720,488,491,144,38601,73821];
  const index = j => priority.includes(j.spec.foeId) ? priority.indexOf(j.spec.foeId) : 100;
  jobs.sort((a,b)=>index(a)-index(b));
  const files = ['prune-worker','elite-core-preference','elite-cost-model','legend-lineup-rules','shiny-dex-helper','elite-frontier','../../sim/core/engine','../../sim/core/pools'];
  const hashes=Object.fromEntries(files.map(f=>[f,digest(fs.readFileSync(new URL(f+'.mjs',import.meta.url),'utf8'))]));
  const manifest={version,build,hashes,coreIds:[...core].sort((a,b)=>a-b),trials:100,minWins:80,jobs};
  return {g,core,jobs,manifest,revision:digest(manifest)};
}
export function taskFor(job,source,core) {
  assert(sources.includes(source));
  return {id:job.key+'-'+source,spec:{...job.spec},elite:job.spec.elite,existingTop10:[],historyFirst:false,
    includeQualifiedArchive:true,captureAudit:true,...(source==='preferred'?{preferredCore:core}:{})};
}
export function verify(job,source,bucket,core) {
  const rules=prepareLegendCandidates(taskFor(job,source,core));
  assert.equal(digest([...rules.spec.legalPool].sort((a,b)=>a-b)),job.pool);
  assert.equal(bucket.captureAudit.preference,source==='preferred'?core.size:0);
  assert.equal(bucket.captureAudit.minimumWins,80);
  assert.equal(bucket.trials,100);
  assert.equal(bucket.elite,job.spec.elite);
  assert.equal(bucket.chromaPhase??0,job.spec.chroma);
  assert(bucket.testedBuilds>0 && bucket.searchBattles>0,job.key+' no trials');
  const rows=bucket.qualifiedArchive;
  assert(Array.isArray(rows));
  assert.equal(rows.length>0,bucket.bestTestedWinRate>=80);
  for(const v of rows){
    assert.equal(v._wins,v.winRate);
    assert(Number.isInteger(v._wins)&&v._wins>=80&&v._wins<=100);
    assert(rules.eligible(v.ids,v.monBuilds),job.key+' illegal');
    assert.equal(v.costScore,evalTeamCostV2(rules.metasFor(v.ids),v.monBuilds));
    assert(v.monBuilds.every(b=>b.r>=0&&b.r<=5&&b.t>=0&&b.t<=17&&(!b.s||b.sd>0)));
  }
  return rows;
}
export function combine(job,branches,core){
  const [regular,preferred]=sources.map(name=>verify(job,name,branches[name],core));
  const groups=mergeEliteCandidates(regular,preferred,core);
  const variants=groups.flatMap(g=>g.variants);
  const stats={key:job.key,teams:groups.length,variants:variants.length,overlap:variants.filter(v=>v.sources.length===2).length,
    minCost:variants[0]?.costScore??null,peak:Math.max(...sources.map(s=>branches[s].bestTestedWinRate))};
  for(const name of sources){
    const from=groups.filter(g=>g.variants.some(v=>v.sources.includes(name)));
    stats[name]={teams:from.length,coreSlots:from.reduce((n,g)=>n+g.coreCount,0),builds:branches[name].qualifiedArchive.length,
      tested:branches[name].testedBuilds,battles:branches[name].searchBattles};
  }
  assert.equal(groups.length,new Set([...regular,...preferred].map(v=>[...v.ids].sort((a,b)=>a-b).join(','))).size);
  return {groups,stats};
}
export function readBranches(job,state){
  return Object.fromEntries(sources.map(name=>{
    const rec=read(path.join(root,job.key+'-'+name+'.json'));
    assert.equal(rec.revision,state.revision);
    assert.equal(rec.key,job.key);assert.equal(rec.source,name);assert.equal(rec.hash,digest(rec.bucket));
    return [name,rec.bucket];
  }));
}
async function main(){
  const state=await plan();
  const {manifest,core,jobs,revision}=state;
  fs.mkdirSync(root,{recursive:true});
  const planFile=path.join(root,'plan.json');
  if(fs.existsSync(planFile))assert.equal(digest(read(planFile)),revision,'Capture plan changed');
  else save(planFile,manifest);
  const requested=Number(process.argv.find(a=>a.startsWith('--workers='))?.split('=')[1]??4);
  assert(Number.isInteger(requested)&&requested>=1&&requested<=8);
  const count=Math.min(requested,Math.floor((os.freemem()/2**20-2700)/600),os.availableParallelism()-4);
  assert(count>0,'Insufficient free memory');
  const pilot=process.argv.includes('--pilot');
  const results=new Map();
  console.log('Capture plan',manifest.version,revision,jobs.length,'targets,',count,'workers');
  async function phase(batch){
    const pending=batch.flatMap(job=>sources.map(source=>({job,source})));
    let failed=false;
    async function lane(){
      let worker;
      try {
        while(!failed && pending.length){
          const {job,source}=pending.shift(),task=taskFor(job,source,core);
          const file=path.join(root,task.id+'.json');
          if(!fs.existsSync(file)){
            worker??=new Worker(workerScript,{execArgv:[]});
            const message=await new Promise((resolve,reject)=>{
              function error(e){worker.off('message',ok);reject(e)}
              function ok(m){worker.off('error',error);resolve(m)}
              worker.once('error',error);worker.once('message',ok);worker.postMessage(task);
            });
            if(!message.ok)throw Error(task.id+': '+message.error);
            const result=message.result;
            assert.equal(result.foeId,job.spec.foeId);
            assert.equal(result.id,task.id);
            const {bucket}=result;
            verify(job,source,bucket,core);
            save(file,{key:job.key,source,revision,hash:digest(bucket),bucket});
          }
          if(!results.has(job.key)&&sources.every(n=>fs.existsSync(path.join(root,job.key+'-'+n+'.json')))){
            const {stats}=combine(job,readBranches(job,state),core);
            results.set(job.key,stats);
            save(path.join(root,'progress.json'),{revision,completed:results.size,total:jobs.length,results:[...results.values()]});
            console.log(new Date().toISOString(),results.size,JSON.stringify(stats));
          }
        }
      }catch(e){failed=true;throw e}finally{await worker?.terminate()}
    }
    const checks=await Promise.allSettled(Array.from({length:Math.min(count,pending.length)},lane));
    for(const x of checks)if(x.status==='rejected')throw x.reason;
  }
  await phase(jobs.slice(0,2));
  for(const first of jobs.slice(0,2)){
    assert.equal(first.spec.foeId,720);
    const stat=results.get(first.key);
    assert(stat.teams>0&&stat.regular.teams>0&&stat.preferred.teams>0,'Hoopa did not pass both searches');
  }
  console.log('Hoopa checks passed');
  if(pilot)return;
  await phase(jobs.slice(2));
  assert.equal(results.size,jobs.length);
  save(path.join(root,'complete.json'),{revision,total:jobs.length,results:jobs.map(j=>results.get(j.key))});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();

// Inspect the original queue without labeling its samples as new measurements.
// Only the worker changed. Check its retained source and every other input.
export function primaryEvidence(current) {
  const original=read(path.join(root,'plan.json'));
  const revision=digest(original);
  if(revision===current.revision)return current;
  assert.equal(revision,'12104a102d4bf451ec764113006fcc77a0960a50a7fc676dc9052856d4966440','Unrecognized capture queue');
  const source=fs.readFileSync(path.join(root,'source-v1','prune-worker.mjs'),'utf8');
  assert.equal(digest(source),original.hashes['prune-worker'],'Missing historical worker');
  const {hashes:previous,...oldPlan}=original;
  const {hashes:now,...newPlan}=current.manifest;
  assert.deepEqual(oldPlan,newPlan,'Changed targets, thresholds or pool');
  const other=hashes=>Object.entries(hashes).filter(([name])=>name!=='prune-worker');
  assert.deepEqual(other(previous),other(now),'Unexpected solver input change');
  return {...current,manifest:original,revision};
}
