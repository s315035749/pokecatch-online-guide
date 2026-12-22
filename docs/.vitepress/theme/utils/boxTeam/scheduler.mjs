import {boxKey} from '../box.mjs';
import {version,requestContext,orderedTeam,capacity} from './request.mjs';
import {budgets,ranges,summarize} from './statistics.mjs';

const makeWorker=()=>new Worker(new URL('./compute.worker.mjs',import.meta.url),{type:'module'});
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
export function createScheduler({workerFactory=makeWorker,events=globalThis.window}={}){
  const reports=new Map(),samples=new Map();
  let snapshot,active,serial=0,disposed=false;
  function finish(job,result){
    if(job!==active)return;
    active=null;
    job.worker?.terminate();
    job.resolve({...result,jobId:job.id,revision:job.revision});
  }
  function cancel(jobId=active?.id){
    if(active&&active.id===jobId)finish(active,{status:'cancelled'});
  }
  function clear(){
    cancel();
    samples.clear();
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
    disposed=true;
    clear();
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
      samples.clear();reports.clear();snapshot=undefined;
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
    const stamp=keyOf([version,revision,stock.members,stock.factory,stock.linkTo,stock.underground]);
    if(stamp!==snapshot){
      samples.clear();reports.clear();snapshot=stamp;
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
    const work=[];
    for(const phase of pair?['linear','binary']:['screen','verify']){
      const blocks=pair?pair.blocks:ranges(quality,phase,seeds);
      for(const row of rows){
        const c=row.candidate;
        if(pair){
          const input={...c.condition,team:c.team,tieRule:phase};
          const prefix=keyOf([context,'tie-pair',phase,c.condition,c.team.map(m=>[m.key,m.ban])]);
          row[phase]=[];
          for(const part of blocks)work.push({key:prefix+'/'+part.seed+'/'+part.runs,input,part,
            phase,parts:row[phase],row});
          continue;
        }
        const sides=(c.changes.length?['baseline','adjusted']:['baseline']).map(kind=>{
          const team=kind==='baseline'?c.baseline:c.team;
          const input={...c.condition,team};
          const prefix=keyOf([context,phase,c.condition,team.map(m=>[m.key,m.ban])]);
          return {input,kind,prefix,parts:[]};
        });
        // Keep paired ranges together so an upgrade consumes both cached
        // sides before starting any new verification trials.
        for(const part of blocks)for(const {prefix,input,parts,kind} of sides)
          work.push({key:prefix+'/'+part.seed+'/'+part.runs,input,part,phase,parts,row,kind,last:part===blocks.at(-1)});
      }
    }
    const total=work.reduce((n,w)=>n+w.part.runs,0);
    let block=0,done=0,reused=0,equivalent=0;
    const notify=(w,partial=0)=>progress({jobId:id,revision,phase:pair?'ties':w.phase,
      done:done+partial,total,reused});
    const accept=(w,value)=>{
      w.parts.push(value);
      if(w.last)w.row[w.phase][w.kind]=summarize(w.input,w.parts);
      done+=value.n;block++;
      notify(w);
    };
    const next=()=>{
      while(active===job&&block<work.length){
        const w=work[block];
        // Without a third tied member both insertion orders make the same
        // tie draws. An unaffected block can serve as its own control.
        if(w.phase==='binary'){
          const control=w.row.linear[w.parts.length];
          if(!control.multiTieRuns){
            equivalent+=control.n;
            accept(w,control);continue;
          }
        }
        if(samples.has(w.key)){
          const sample=samples.get(w.key);
          reused+=sample.n;accept(w,sample);continue;
        }
        try{
          if(!job.worker){
            job.worker=workerFactory();
            job.worker.onerror=job.worker.onmessageerror=()=>fail('COMPUTE_FAILED');
            job.worker.onmessage=({data})=>{
              if(active!==job||data.jobId!==id||data.revision!==revision||data.block!==block)return;
              if(data.error)return fail(data.error);
              const current=work[block];
              // A long block may report actual finished trials before its
              // aggregate arrives. Only a complete batch enters the cache.
              if(data.partial!==undefined)return notify(current,data.partial);
              const batch=data.result;
              if(batch?.seed!==current.part.seed||batch.n!==current.part.runs)return fail('INVALID_BATCH');
              if(pair&&batch.outcomes?.length!==batch.n)return fail('INVALID_BATCH');
              remember(samples,current.key,batch,2048);
              accept(current,batch);
              next();
            };
          }
          job.worker.postMessage({jobId:id,revision,block,input:{...w.input,...w.part}});
        }catch{fail('WORKER_UNAVAILABLE');}
        return;
      }
      if(active!==job)return;
      const value=pair?{status:'complete',equivalent,rejected,
        paired:rows.map(({linear,binary})=>({linear,binary}))}:
        {status:'complete',quality,mode,target,pool,checked:raw.length,rejected,
        plans:rows.map(r=>compare(mode,metric,minGain,r.candidate,r.screen,r.verify))};
      remember(reports,reportKey,{...structuredClone(value),computed:0,reused:done-equivalent},16);
      finish(job,{...value,cached:false,reused,computed:done-reused-equivalent});
    };
    // Change the phase before the new worker loads or runs its first block.
    if(pair)notify(work[0]);
    next();
    return handle;
  }
  const paired=(request,blocks,progress)=>start(request,progress,{blocks});
  return {start,paired,cancel,clear,dispose};
}
