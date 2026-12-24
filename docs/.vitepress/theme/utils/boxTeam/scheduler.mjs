import {boxKey} from '../box.mjs';
import {version,requestContext,orderedTeam,capacity} from './request.mjs';
import {budgets,ranges,summarize} from './statistics.mjs';
import {batchQueue,createBlockPool} from './blockPool.mjs';

const keyOf=value=>JSON.stringify(value,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)
  ?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const metrics={elite:['rate'],candy:['rare','xl','big'],bloc:['rainbow','blocks'],underground:['mean']};
const seedDefaults={screen:13001,verify:23001};
function validSeeds({screen,verify}){
  return [screen,verify].every(s=>Number.isInteger(s)&&s>0&&s<=2147483647-9999)&&
    (screen+100<=verify||verify+10000<=screen);
}

function remember(map,key,value,limit){
  if(map.size>=limit)map.delete(map.keys().next().value);
  map.set(key,value);
}
function compare(mode,metric,minGain,candidate,screen,verify){
  const {baseline,adjusted}=verify;
  const gain=adjusted?adjusted[metric]-baseline[metric]:0;
  // A depth proxy does not establish an increase in actual Underground loot.
  const use=!!adjusted&&mode!=='underground'&&gain>minGain&&
    screen.adjusted[metric]>screen.baseline[metric];
  return {order:candidate.order,condition:candidate.condition,screen,baseline,adjusted,metric,
    proposed:candidate.changes,changes:use?candidate.changes:[],measuredGain:gain,
    gain:use?gain:0,selected:use?adjusted:baseline};
}

// Candidate generation and domain-specific ranking belong to the mode.
// This controller accepts one ordered team or an explicit candidate batch.
// All cache entries are memory only, scoped to one import and rules revision.
export function createScheduler({events=globalThis.window,...options}={}){
  const reports=new Map();
  const executor=createBlockPool({cacheLimit:2048,...options,events:null});
  let snapshot,active,serial=0,disposed=false;
  function finish(job,result){
    if(job!==active)return;
    active=null;
    executor.release();
    job.resolve({...result,jobId:job.id,revision:job.revision});
  }
  function cancel(jobId=active?.id){
    if(active&&active.id===jobId)finish(active,{status:'cancelled'});
  }
  function clear(){
    cancel();
    executor.clear();
    reports.clear();
    snapshot=undefined;
  }
  function storage(event){
    if(event.key===boxKey||event.key===null)clear();
  }
  const leave=()=>cancel();
  events?.addEventListener('storage',storage);
  events?.addEventListener(boxKey,clear);
  events?.addEventListener('pagehide',leave);
  function dispose(){
    disposed=true;clear();executor.dispose();
    events?.removeEventListener('storage',storage);
    events?.removeEventListener(boxKey,clear);
    events?.removeEventListener('pagehide',leave);
  }

  function start(request,progress=()=>{},pair){
    if(disposed)throw new Error('Scheduler disposed');
    cancel();
    const id=++serial,revision=request.revision;
    let resolve;
    const result=new Promise(done=>{resolve=done;});
    const job=active={id,revision,resolve};
    const handle={jobId:id,result,cancel:()=>cancel(id)};
    const stop=(status,reason,extra)=>{finish(job,{status,reason,...extra});return handle;};
    const fail=code=>stop('error',code);
    if(!request.box){
      executor.clear();reports.clear();snapshot=undefined;
      return fail('NO_BOX');
    }
    let scope;
    try{scope=requestContext(request);}
    catch(error){
      if(error.message==='RULE_MISMATCH')return fail('RULE_MISMATCH');
      if(error instanceof RangeError||error instanceof SyntaxError)return fail('INVALID_BOX');
      throw error;
    }
    if(!scope.stock)return stop(scope.status,scope.reason);
    const {stock,mode,target,night,autoSwitch}=scope;
    const stamp=keyOf([version,revision,stock.members,stock.factory,stock.linkTo,stock.underground,scope.loans]);
    if(stamp!==snapshot){
      executor.clear();reports.clear();snapshot=stamp;
    }
    if(scope.status==='pending')return stop('pending','MISSING_CONTEXT',{missing:scope.missing});
    const pool=capacity(scope);
    if(!pool.possible)return stop('impossible','NO_LEGAL_TEAM',{pool});
    const {quality='quick',seeds=seedDefaults,minGain=0,metric=metrics[mode][0]}=request;
    if(!Object.hasOwn(budgets,quality)||!seeds||!validSeeds(seeds)||!metrics[mode].includes(metric)||
      !Number.isFinite(minGain)||minGain<0)return fail('INVALID_BUDGET');
    const raw=request.candidates??[request];
    if(!Array.isArray(raw))return fail('INVALID_CANDIDATES');
    if(!raw.length)return stop('not-found','BUDGET_EXHAUSTED',{checked:0});
    const candidates=[],rejected=[];
    for(const [index,row] of raw.entries()){
      const member=orderedTeam(scope,row);
      if(member.status==='ready')candidates.push(member);
      else rejected.push({index,...member});
    }
    if(!candidates.length){
      if(!request.candidates)return stop(rejected[0].status,rejected[0].reason,{rejected});
      return stop('not-found','BUDGET_EXHAUSTED',{checked:raw.length,rejected});
    }
    // Scope membership already binds the actual stats and original ban list.
    const context=keyOf([version,revision,request.context,night,autoSwitch]);
    const reportKey=keyOf([context,mode,target,quality,metric,minGain,seeds,pair,rejected,
      candidates.map(c=>[c.order,c.condition,c.changes])]);
    if(reports.has(reportKey)){
      finish(job,{...structuredClone(reports.get(reportKey)),cached:true});
      return handle;
    }
    const rows=candidates.map(c=>({candidate:c,screen:{},verify:{}}));
    const queue=batchQueue();
    for(const phase of pair?['linear','binary']:['screen','verify']){
      const blocks=pair?pair.blocks:ranges(quality,phase,seeds);
      for(const row of rows){
        const c=row.candidate;
        if(pair){
          const input={...c.condition,team:c.team,tieRule:phase};
          const prefix=keyOf([context,'tie-pair',phase,c.condition,c.team.map(m=>[m.key,m.ban])]);
          row[phase]=blocks.map((part,i)=>queue.add(prefix+'/'+part.seed+'/'+part.runs,input,part,phase,row.linear?.[i]));
          continue;
        }
        const sides=(c.changes.length?['baseline','adjusted']:['baseline']).map(kind=>{
          const team=kind==='baseline'?c.baseline:c.team;
          const input={...c.condition,team};
          const prefix=keyOf([context,phase,c.condition,team.map(m=>[m.key,m.ban])]);
          const parts=row[phase][kind]=[];
          return {input,prefix,parts};
        });
        // Keep both sides of the same seed range adjacent during upgrades.
        for(const part of blocks)for(const side of sides)
          side.parts.push(queue.add(side.prefix+'/'+part.seed+'/'+part.runs,side.input,part,phase));
      }
    }
    const batch=executor.run({revision,tasks:queue.tasks,initial:!!pair},event=>{
      if(active===job)progress({...event,jobId:id,phase:pair?'ties':event.phase});
    });
    const parts=tasks=>tasks.map(t=>t.batch);
    function totals(condition,sides){
      return Object.fromEntries(Object.entries(sides).map(([kind,tasks])=>[kind,summarize(condition,parts(tasks))]));
    }
    batch.result.then(result=>{
      if(active!==job)return;
      if(result.status!=='complete')return stop(result.status,result.reason);
      const {computed,reused,equivalent,peak}=result;
      const value=pair?{status:'complete',equivalent,rejected,
        paired:rows.map(({linear,binary})=>({linear:parts(linear),binary:parts(binary)}))}:
        {status:'complete',quality,mode,target,pool,checked:raw.length,rejected,
        plans:rows.map(({candidate,screen,verify})=>compare(mode,metric,minGain,candidate,
          totals(candidate.condition,screen),totals(candidate.condition,verify)))};
      remember(reports,reportKey,{...structuredClone(value),computed:0,reused:computed+reused},16);
      finish(job,{...value,cached:false,reused,computed,peak});
    }).catch(()=>{if(active===job)fail('INVALID_BATCH');});
    return handle;
  }
  const paired=(request,blocks,progress)=>start(request,progress,{blocks});
  return {start,paired,cancel,clear,dispose};
}
