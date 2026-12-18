import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {fork} from 'node:child_process';
import assert from 'node:assert/strict';
import {plan,digest,read,root} from './solve-capture-union.mjs';
import {version,policy,stepsOf,statsOf,code,summarize,qualifies,lower,countDex,impossible,candidates,searchSteps} from './elite-dex-101.mjs';
import {buildRegionShinyIdMap,buildShinyDexReqs} from './shiny-dex-helper.mjs';
import {prepareLegendCandidates} from './prune-worker.mjs';
import {evalTeamCostV2} from './elite-cost-model.mjs';
import {compareDex,dexOrder,trainingKey} from '../shared/minimum-dex.mjs';
const worker=new URL('./elite-dex-101-worker.mjs',import.meta.url);
const baseURL=new URL('../docs/.vitepress/data/capture-union-v1.json',import.meta.url);
const dir=path.join(root,'elite-dex-101');
const concurrency=14;
export function store(file,value){
  const temp=file+'.'+process.pid+'.part';
  fs.writeFileSync(temp,JSON.stringify(value));fs.renameSync(temp,file);
}
export async function inventory(){
  const data=read(baseURL), state=await plan();
  assert.equal(data.build,state.manifest.build);assert.equal(data.version,state.manifest.version);
  assert.equal(data.catchRate,state.g.CONFIG.ELITE.CHROMA.CATCH);
  const sizes=Object.fromEntries([...buildRegionShinyIdMap(state.g)].map(([r,v])=>[r,v.length]));
  const files=['../shared/minimum-dex','elite-dex-101','elite-dex-101-worker','solve-elite-dex-101','roam-duel','raid-fixed-duel','raid-chroma-path','solve-raid-chroma','solve-capture-union'];
  const hashes=Object.fromEntries(files.map(f=>[f,digest(fs.readFileSync(new URL(f+'.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n'))]));
  const manifest={version,policy,sizes,build:data.build,source:digest(data),solver:state.revision,hashes};
  const revision=digest(manifest), tasks=[], coverage=[];
  const runDir=path.join(dir,revision);
  for(const job of state.jobs){
    const bucket=data[job.mode][job.spec.foeId],kind=bucket.combatOnly??'zone';
    assert.equal(bucket.union.key,job.key);assert.equal(bucket.trials,100);
    assert.equal(kind,data.fixedRaids.targets.includes(job.key)?'raid':data.roaming.targets.includes(job.key)?'roam':'zone');
    const info={key:job.key,kind,teams:0,variants:0};coverage.push(info);
    for(const sq of bucket.squads){
      const keyed=sq.variants.map(v=>{const ids=v.orderIds??sq.ids;return {v,ids,training:trainingKey(sq,v)}});
      if(!keyed.some(({v})=>v.monBuilds.some(m=>m.s)))continue;
      info.teams++;
      for(const {v,ids,training} of keyed){
        if(!v.monBuilds.some(m=>m.s))continue;
        const hasPlain=keyed.some(t=>t.training===training && !t.v.monBuilds.some(m=>m.s));
        const regression=job.key==='shiny-73831'&&[2,3,4].includes(sq.rank)&&v.variantIdx===1;
        tasks.push({id:`${job.key}-${sq.rank}-${v.variantIdx}`,kind,job,ids,compKey:sq.compKey,rank:sq.rank,source:v,hasPlain,regression,
          sizes,build:data.build,chance:data.catchRate,actionMs:state.g.CONFIG.ACTION_MS});info.variants++;
      }
    }
  }
  assert.equal(coverage.length,138);assert.equal(new Set(tasks.map(t=>t.id)).size,tasks.length);
  const summary={encounters:coverage.length,active:coverage.filter(x=>x.teams).length,teams:coverage.reduce((s,x)=>s+x.teams,0),variants:tasks.length};
  assert.deepEqual(summary,{encounters:138,active:80,teams:2197,variants:4105});
  return {manifest,revision,runDir,tasks,coverage,summary,data};
}
export function validate(task,record){
  assert.equal(record.id,task.id);assert.equal(record.build,task.build);assert.equal(record.kind,task.kind);
  const {source,ids}=task,base=summarize(record.base,100);
  for(const name of ['winRate','avgTurns','avgSteps','avgKo','bossHp'])assert.equal(base[name],source[name]);
  const rules=prepareLegendCandidates({spec:task.job.spec}), metas=rules.metasFor(ids);
  assert.equal(evalTeamCostV2(metas,lower(source.monBuilds,stepsOf(source.monBuilds))),source.costScore);
  const unique=new Map(),passed=[];let battles=100,confirmed=0,finals=0;
  const rank=steps=>dexOrder(buildShinyDexReqs(metas,lower(source.monBuilds,steps)),task.sizes);
  for(const p of record.probes){
    const k=code(p.steps);assert(!unique.has(k));unique.set(k,p);
    const builds=lower(source.monBuilds,p.steps);assert(rules.eligible(ids,builds));
    assert.equal(p.cost,evalTeamCostV2(metas,builds));assert(p.cost<source.costScore);
    const n=p.primary.length;assert(n===policy.screen||n===100);if(n===100)finals++;
    const m=summarize(p.primary,n);battles+=n;
    if(n<100)assert(impossible(p.primary),'Truncated viable candidate');
    if(!p.extra){assert(n<100||m.wins<policy.minWins);continue;}
    assert.equal(n,100);assert(m.wins>=80);confirmed++;battles+=policy.confirm;
    const w=summarize(p.extra,policy.confirm).wins;
    if(qualifies(m.wins,w))passed.push({p,m,w,builds});
  }
  assert.equal(battles,record.stats.battles);assert.equal(confirmed,record.stats.confirmed);assert.equal(finals,record.stats.finals);
  const best=passed.at(-1);
  assert.equal(record.rows.length,best?1:0);
  if(task.hasPlain){assert.equal(record.probes.length,0);return;}
  const bestOrder=rank(best?.p.steps??stepsOf(source.monBuilds));
  const coverage=searchSteps(source.monBuilds);
  for(const {p} of passed){
    assert(compareDex(bestOrder,rank(p.steps))<=0);
    coverage.push(...candidates(source.monBuilds,p.steps,true));
  }
  for(const steps of coverage){
    if(unique.has(code(steps))||compareDex(rank(steps),bestOrder)>=0)continue;
    const b=lower(source.monBuilds,steps);
    assert(!rules.eligible(ids,b)||evalTeamCostV2(metas,b)>=source.costScore,'Unchecked lower bonus '+code(steps));
  }
  if(best){
    const row=record.rows[0];assert.deepEqual(stepsOf(row.monBuilds),best.p.steps);
    assert.deepEqual(row.orderIds,ids);assert.equal(statsOf(ids,row.monBuilds),statsOf(ids,source.monBuilds));
    assert.equal(row.costScore,best.p.cost);assert.equal(row.dexCheck.wins,best.w);
    assert.deepEqual(row.shinyDexReqs??{},buildShinyDexReqs(metas,best.builds)??{});
    assert.equal(row.dexCheck.need,countDex(row.shinyDexReqs,task.sizes));
    assert.equal(row.dexCheck.saved,countDex(source.shinyDexReqs,task.sizes)-row.dexCheck.need);
    for(const f of ['winRate','avgTurns','avgSteps','avgKo','bossHp'])assert.equal(row[f],best.m[f]);
  }
  if(task.regression&&task.rank===3){
    for(const [k,w,extra] of [['0,1,0,5,5,0',82,786],['0,2,0,5,5,0',85,836]]){
      const p=unique.get(k);assert(p);assert.equal(summarize(p.primary,100).wins,w);assert.equal(summarize(p.extra,1000).wins,extra);
    }
    assert.equal(record.rows[0].dexCheck.wins,836);
  }
}
export function select(tasks,mode){
  const selected=tasks.filter(t=>t.regression);
  for(const kind of ['roam','zone','raid'])for(const group of ['normal','shiny']){
    const row=tasks.find(t=>t.kind===kind&&t.job.mode===group&&t.source.orderIds);
    if(row)selected.push(row);
  }
  const byKind=new Map();for(const t of tasks){if(!byKind.has(t.job.key))byKind.set(t.job.key,t);}
  if(mode==='pilot')return [...new Set(selected)];
  const coverage=[...new Set([...selected,...byKind.values()])];
  if(mode==='coverage')return coverage;
  return [...new Set([...coverage,...tasks])];
}
export async function runPool(list,accept){
  let next=0,failed;const pool=new Set();
  const processOne=()=>new Promise((resolve,reject)=>{
    const workerProcess=fork(fileURLToPath(worker),[],{stdio:['ignore','inherit','inherit','ipc'],execArgv:[]});
    pool.add(workerProcess);let task;
    const stop=err=>{if(!failed){failed=err;for(const p of pool)if(!p.killed)p.kill();}reject(err)};
    function assign(){if(failed)return;task=list[next++];if(!task){workerProcess.disconnect();return;}workerProcess.send(task)}
    workerProcess.on('message',msg=>{try{if(msg.error)throw Error(task.id+' '+msg.error);accept(task,msg.result);assign()}catch(e){stop(e)}});
    workerProcess.on('error',stop);workerProcess.once('exit',(code,signal)=>{pool.delete(workerProcess);if(code!==0||task)stop(Error(`Exit ${code} ${signal} during ${task?.id}`));else resolve()});assign();
  });
  const results=await Promise.allSettled(Array.from({length:Math.min(concurrency,list.length)},processOne));
  if(failed)throw failed;for(const r of results)assert.equal(r.status,'fulfilled');
}
export async function main(args){
  assert(args.every(a=>['--pilot','--coverage','--all','--inventory','--check'].includes(a))&&args.length===1,'Select one of --inventory, --pilot, --coverage, --all, --check');
  const mode=args[0].slice(2),state=await inventory();
  const {runDir,manifest,revision,summary,coverage}=state;
  fs.mkdirSync(runDir,{recursive:true});
  store(path.join(runDir,'plan.json'),{manifest,revision,summary,coverage});
  console.log('v'+version,JSON.stringify(summary),runDir);
  if(mode==='inventory')return;
  const tasks=select(state.tasks,mode), queue=[],summaryRows=[],byStage={};
  const at=t=>path.join(runDir,t.id+'.json');
  const report=done=>({version,revision,mode,complete:done,summary,requested:tasks.length,processed:summaryRows.length,byStage,
    battles:summaryRows.reduce((s,r)=>s+r.battles,0),confirmed:summaryRows.reduce((s,r)=>s+r.confirmed,0),accepted:summaryRows.reduce((s,r)=>s+r.accepted,0),
    ...(done?{rows:summaryRows.sort((a,b)=>a.id.localeCompare(b.id))}:{})});
  const accept=(task,result,cached=false)=>{
    validate(task,result);
    if(!cached)store(at(task),{revision,input:digest(task),hash:digest(result),result});
    const stage=byStage[task.kind]??={processed:0,accepted:0,battles:0};stage.processed++;stage.battles+=result.stats.battles;stage.accepted+=result.rows.length;
    summaryRows.push({id:task.id,accepted:result.rows.length,...result.stats});
    if(!cached && (summaryRows.length%10===0||mode==='pilot'||task.regression)){
      const status=report(false);store(path.join(runDir,mode+'-progress.json'),status);
      console.log(task.id,status.processed+'/'+tasks.length,status.battles,status.accepted,task.regression?result.rows.map(v=>[v.shinyDexReqs,v.winRate,v.dexCheck.wins]):'');
    }
  };
  for(const t of tasks){
    if(!fs.existsSync(at(t))){queue.push(t);continue;}
    const r=read(at(t));assert.equal(r.revision,revision);assert.equal(r.input,digest(t));assert.equal(r.hash,digest(r.result));accept(t,r.result,true);
  }
  console.log('cached',summaryRows.length,'pending',queue.length,'workers',Math.min(concurrency,queue.length));
  if(mode==='check')assert.equal(queue.length,0,'Incomplete result');
  await runPool(queue,accept);
  assert.equal(summaryRows.length,tasks.length);
  const final=report(true);store(path.join(runDir,mode+'.json'),final);
  console.log(JSON.stringify({...final,rows:undefined}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
