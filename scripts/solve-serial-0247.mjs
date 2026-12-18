// node site/scripts/solve-serial-0247.mjs
// Four completion barriers. Missing access to a roaming map blocks publication,
// but does not make the two independent raid stages ineligible for computation.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {BattlePool,capacity} from './serial-battle-pool.mjs';
import {checkRoam} from './serial-roaming.mjs';
import {continuation,runHistory,partialHistory,serialDir,store} from './serial-capture.mjs';
import {plan,primaryEvidence,read,combine,digest} from './solve-capture-union.mjs';
import {captureHistoryPlan,checkedHistory} from './replay-capture-history.mjs';
import {supplement,correctedBranches} from './solve-raid-chroma.mjs';
import {historyPlan,withRaidHistory} from './replay-raid-chroma.mjs';
import {buildBucket,verifyUnion} from './publish-capture-union.mjs';
import {context} from './raid-repeat.mjs';
import {solve} from './solve-raid-stages.mjs';
import {root as raidRoot,snapshotInputs} from './solve-raid-stages-history.mjs';
import {windows} from './solve-raid-stages-samples.mjs';
import {verifyBattleChecks,checkStages,firstReward} from './publish-raid-repeat.mjs';
import {auditBoss} from './audit-raid-union.mjs';
import {compareHistory} from './compare-raid-history.mjs';

const file=name=>path.join(serialDir,name+'.json');
const stamp=()=>new Date().toISOString();
function protectedFiles(){
  const {protected:inputs}=read(path.join(raidRoot,'migration-inputs.json'));
  for(const [f,hash]of Object.entries(inputs))assert.equal(createHash('sha256').update(fs.readFileSync(f)).digest('hex'),hash,f);
}
async function collectAll(promises){
  const settled=await Promise.allSettled(promises);
  const errors=settled.filter(x=>x.status==='rejected').map(x=>x.reason);
  if(errors.length)throw errors[0];
  return settled.map(r=>r.value);
}
export async function captureQueue(pool,ctx,progress){
  const {current,primary,h,patch,rh}=ctx;
  const locked=new Set((ctx.roaming??[]).map(b=>b.key));
  const jobs=h.jobs.filter(job=>!locked.has(job.key));
  assert.equal(jobs.length+locked.size,h.jobs.length);
  const ext=continuation(current,primary),{pending,receipts}=ext.open(jobs);
  const raidReport={revision:patch.revision,completed:[],blocked:[],failed:[]};
  const raidFile=(j,s)=>path.join(patch.dir,j.key+'-'+s+'.json');
  const missing=patch.jobs.filter(j=>['regular','preferred'].some(s=>!fs.existsSync(raidFile(j,s))));
  const returned=new Map();
  const report=()=>progress({completedBranches:Object.keys(receipts).length,totalBranches:h.jobs.length*2,availableBranches:jobs.length*2,blocked:ctx.roaming??[],
    raidJobsFinished:patch.jobs.length-missing.length+returned.size,totalRaids:patch.jobs.length});
  const runRaid=async j=>{
    const id=j.spec.foeId,receipt=path.join(patch.dir,'progress-'+id+'.json');
    const before=fs.existsSync(receipt)?fs.statSync(receipt).mtimeMs:null;
    const exit=await pool.submit({raidCli:id});
    assert.notEqual(fs.statSync(receipt).mtimeMs,before,'No fresh raid receipt '+j.key);
    const status=read(receipt);
    assert.equal(status.revision,patch.revision);assert.deepEqual(status.failed,[]);
    if(status.blocked.length){
      assert.equal(exit.code,1);assert([73801,73811].includes(id));
      assert.equal(status.blocked.length,1);assert.equal(status.blocked[0].key,j.key);
      assert.match(status.blocked[0].reason,/^Roaming map closed:/);
      assert.equal(status.completed.length,0);
    }else{
      assert.equal(exit.code,0);assert.deepEqual(status.completed.map(r=>r.key),[j.key]);
    }
    returned.set(j.key,status);report();
  };
  // Do not give the original unopened raid records to the ordinary solver.
  const works=missing.map(runRaid);
  // Fill unused slots with ordinary jobs before waiting for the raid scripts.
  for(const {job,source}of pending)works.push(ext.compute(pool,job,source,receipts).then(report));
  report();await collectAll(works);
  const results=[];
  function check(job,branches){
    const b=buildBucket(job,branches,primary);
    verifyUnion(job,JSON.parse(JSON.stringify(b)),branches);
    results.push(b.union);
  }
  for(const job of jobs){
    const history=ctx.partial?partialHistory(job,h,ctx.partial):checkedHistory(job,h);
    check(job,{...ext.branches(job,{receipts}),history});
    progress({verified:results.length});
  }
  // Partial audits stay outside the full continuation proof.
  const proof=locked.size?null:ext.seal(h.jobs,receipts);
  for(const job of patch.jobs){
    const blocked=returned.get(job.key)?.blocked[0];
    if(blocked){raidReport.blocked.push(blocked);continue}
    const actual=correctedBranches(job,patch);
    raidReport.completed.push(combine(job,actual,patch.core).stats);
    check(job,withRaidHistory(job,rh));
    progress({verified:results.length});
  }
  const blocked=[...(ctx.roaming??[]),...raidReport.blocked];
  assert.equal(results.length+blocked.length,138);
  store(path.join(patch.dir,'progress.json'),raidReport,true);
  if(!raidReport.blocked.length)store(path.join(patch.dir,'complete.json'),raidReport,true);
  const summary={ordinary:proof?.hash??null,partial:blocked.length>0,raid:patch.revision,history:h.revision,raidHistory:rh.revision,
    verified:results.length,blocked,results};
  store(file('capture-audit'),summary,true);
  return {verified:summary.verified,blocked:summary.blocked};
}
async function raidBoss(pool,ctx,id,progress){
  const base=await context(id),bosses=[...base.g.MegaRaid.BOSSES];
  verifyBattleChecks(read(path.join(raidRoot,'engine-check.json')),base.engine);
  const index=ctx.order.indexOf(id);assert(index>=0);
  const dir=path.join(raidRoot,String(id));fs.mkdirSync(dir,{recursive:true});
  const pairFile=path.join(raidRoot,id+'.json');
  if(id===73821)assert(fs.existsSync(path.join(dir,'history-samples.json')),'Kyogre prior measurements missing');
  let lastCount=0;
  const battlePool={submit:m=>pool.submit(m),map:async tasks=>{
    const results=await pool.map(tasks);lastCount+=tasks.reduce((n,m)=>n+m.task.n,0);
    progress({boss:id,additionalTrials:lastCount});return results;
  }};
  progress({boss:id,additionalTrials:0});
  if(!fs.existsSync(pairFile))await solve({...base,core:ctx.current.core,index,dir,allocate:windows(bosses,id),battlePool},pool.limit);
  const pair=read(pairFile);checkStages(pair,id,base.engine.manifest.build);
  const audit=auditBoss(raidRoot,{foeId:id,capture:pair.capture,elites:{1:pair.elite1}},base.g,ctx.current.core);
  const evidence=read(path.join(dir,'evidence.json'));
  const report={id,build:pair.build,audit,reward:firstReward(base.g,id)};
  if(id===73821){report.history=compareHistory(raidRoot).stat;assert(report.history.checkedFinal)}
  for(const name of ['capture','elite1']){
    const bucket=pair[name],best=bucket.top10[0];
    const accepted=evidence[name].filter(v=>name==='capture'?v.evidence.ci95[0]>=80:v.evidence.wins>1);
    assert.equal(best.costScore,Math.min(...accepted.map(v=>v.costScore)));
    report[name]={teams:bucket.squads.length,accepted:accepted.length,cost:best.costScore,rate:best.winRate};
  }
  store(file('boss-'+id),report,true);return report;
}
export async function runPhase(status,name,action){
  const pool=new BattlePool(capacity);
  const meta={name,started:stamp(),limit:pool.limit};status.phase=meta;
  const update=detail=>{
    Object.assign(meta,detail,{updated:stamp(),pids:pool.pids(),peak:pool.maxActive});
    store(file('status'),status,true);
  };
  try{
    update({});
    console.log(stamp(),'start',name,'processes',pool.limit);
    if(name!=='capture'){
      const pids=await pool.ready();
      assert.equal(pids.length,capacity);
      update({});
      console.log(stamp(),name,'ready',pids.length,'unique workers',new Set(pids).size);
    }
    const summary=await action(pool,update);
    protectedFiles();meta.summary=summary;
  }finally{await pool.close()}
  assert.equal(pool.pids().length,0);
  meta.finished=stamp();update({});status.finished.push(meta);delete status.phase;
  store(file('status'),status,true);console.log(stamp(),'finished',name);
}
async function run(){
  protectedFiles();snapshotInputs();
  const current=await plan(),primary=primaryEvidence(current),h=captureHistoryPlan(current,primary);
  const patch=supplement(current,primary),rh=historyPlan(patch);
  const bosses=[...current.g.MegaRaid.BOSSES],i=bosses.indexOf(73821);
  assert(i>=0&&new Set(bosses).size===8);
  const order=bosses.slice(i).concat(bosses.slice(0,i));
  const ctx={current,primary,h,patch,rh,order};
  assert.equal(digest(read(path.join(patch.dir,'plan.json'))),patch.revision);
  const status={started:stamp(),pid:process.pid,capacity,order,finished:[],state:'running',
    revisions:{history:h.revision,primary:primary.revision,solver:current.revision,raid:patch.revision}};
  try{
    await runPhase(status,'history',async (pool,update)=>{
      status.roaming=ctx.roaming=await checkRoam(h,patch);
      const result=await runHistory(pool,h,update,ctx.roaming);
      if(result.blocked?.length){
        ctx.partial=result;
        for(const job of h.jobs)if(Object.hasOwn(result.hashes,job.key))partialHistory(job,h,result);
        return {totals:result.totals,blocked:result.blocked};
      }
      for(const job of h.jobs)checkedHistory(job,h);
      return result.totals;
    });
    await runPhase(status,'capture',(pool,update)=>captureQueue(pool,ctx,update));
    await runPhase(status,'kyogre',(pool,update)=>raidBoss(pool,ctx,73821,update));
    await runPhase(status,'rotation',async (pool,update)=>{
      const completed=[];
      for(const id of order.slice(1)){
        await raidBoss(pool,ctx,id,update);completed.push(id);update({completed});
      }
      return completed;
    });
    status.blocked=status.finished[1].summary.blocked;
    status.state=status.blocked.length?'computed-with-blocked-encounters':'computed';status.ended=stamp();
  }catch(e){status.state='failed';status.error=e.stack;throw e}
  finally{store(file('status'),status,true)}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  fs.mkdirSync(serialDir,{recursive:true});
  const lock=file('active');
  fs.writeFileSync(lock,JSON.stringify({pid:process.pid,started:stamp()}),{flag:'wx'});
  try{await run()}finally{fs.unlinkSync(lock)}
}
