import {boxKey} from '../box.mjs';

const spawn=()=>new Worker(new URL('./compute.worker.mjs',import.meta.url),{type:'module'});
export function poolLimit(requested='auto',device=globalThis.navigator){
  const cores=device?.hardwareConcurrency??1;
  if(cores<=4||(device?.deviceMemory??4)<=4||device?.connection?.saveData)return 1;
  // Keep the two-slot default and leave at least half the reported cores free.
  const mobile=device.mobile??device.userAgentData?.mobile;
  const ceiling=mobile||cores<8?2:device.deviceMemory<=8?3:Math.min(8,Math.floor(cores/2));
  return Math.min(ceiling,requested==='auto'?2:Math.max(1,Math.trunc(requested)||1));
}

// Register once per distinct set of seeds. Consumers retain references in
// formation and seed order, regardless of the order the workers finish in.
export function batchQueue(){
  const tasks=new Map();
  function add(key,input,part,phase,control){
    if(!tasks.has(key))tasks.set(key,{key,input,part,phase,control,partial:0,block:tasks.size});
    return tasks.get(key);
  }
  return {add,tasks};
}

// One owner per recommendation. Reuse workers across dependent phases while
// mounted. There is at most one synchronous block in flight on each worker.
export function createBlockPool({workerFactory=spawn,events=globalThis.window,
  limit,device=workerFactory.device,page=workerFactory.page??globalThis.document,cacheLimit=8192}={}){
  const workers=new Set(),cache=new Map();
  let cap,serial=0,active,revision,disposed=false,limited=false;
  const width=()=>page?.hidden?1:cap;
  function drop(slot){
    workers.delete(slot);
    slot.worker.terminate();
  }
  function stop(){for(const slot of workers)drop(slot);}
  function finish(job,value){
    if(active!==job)return;
    active=null;
    if(value.status!=='complete')stop();
    job.resolve({...value,jobId:job.id,revision:job.revision,equivalent:job.equivalent,
      total:job.total,computed:job.computed,reused:job.reused,peak:job.peak,cacheSize:cache.size});
  }
  function cancel(id=active?.id){
    if(active&&active.id===id)finish(active,{status:'cancelled'});
  }
  function leave(){cancel();stop();}
  function clear(){leave();cache.clear();revision=undefined;}
  function storage(e){if(e.key===boxKey||e.key===null)clear();}
  function visibility(){
    // Drain in-flight blocks when hidden. Never discard work to reduce width.
    for(const slot of workers)if(!slot.task&&workers.size>width())drop(slot);
    if(active)pump(active);
  }
  const listeners=[[events,boxKey,clear],[events,'storage',storage],[events,'pagehide',leave],
    [page,'visibilitychange',visibility]];
  for(const [target,key,fn] of listeners)target?.addEventListener(key,fn);
  function dispose(){
    disposed=true;clear();
    for(const [target,key,fn] of listeners)target?.removeEventListener(key,fn);
  }
  function fail(job,reason){finish(job,{status:'error',reason});}
  function notify(job){
    job.progress({jobId:job.id,revision:job.revision,phase:job.phase,total:job.total,
      done:job.computed+job.partial+job.reused+job.equivalent,computed:job.computed,reused:job.reused,
      active:job.running,limit:width(),peak:job.peak});
  }
  function receive(slot,data){
    const job=active,t=slot.task;
    if(!job||!workers.has(slot)||!t||data.jobId!==job.id||data.revision!==job.revision||data.block!==t.block)return;
    if(data.error)return fail(job,data.error);
    if(data.partial!==undefined){
      if(!Number.isInteger(data.partial)||data.partial<=t.partial||data.partial>=t.part.runs)return;
      job.partial+=data.partial-t.partial;t.partial=data.partial;
      return notify(job);
    }
    const b=data.result;
    if(b?.seed!==t.part.seed||b.n!==t.part.runs||!b.counts||
      Object.values(b.counts).reduce((n,k)=>n+k,0)!==b.n)return fail(job,'INVALID_BATCH');
    if(t.input.tieRule&&b.outcomes?.length!==b.n)return fail(job,'INVALID_BATCH');
    if(t.input.perSeed){
      if(!Array.isArray(b.trials)||b.trials.length!==b.n)return fail(job,'INVALID_BATCH');
      for(let j=0;j<b.n;j++)if(b.trials[j]?.seed!==b.seed+j)return fail(job,'INVALID_BATCH');
    }
    slot.task=null;job.running--;job.partial-=t.partial;job.computed+=b.n;
    t.batch=b;
    if(cacheLimit>0){
      if(cache.size>=cacheLimit)cache.delete(cache.keys().next().value);
      cache.set(t.key,b);
    }
    if(workers.size>width())drop(slot);
    notify(job);
    if(job===active)pump(job);
  }
  function addWorker(worker){
    const slot={worker,task:null};
    workers.add(slot);
    worker.onmessage=({data})=>receive(slot,data);
    worker.onmessageerror=worker.onerror=()=>{
      if(!workers.has(slot))return;
      if(active)fail(active,'COMPUTE_FAILED');else drop(slot);
    };
    return slot;
  }
  function pump(job){
    while(job===active&&job.next<job.queue.length&&job.running<width()){
      let task=job.queue[job.next];
      // Paired binary replays depend on their linear controls. Finish the
      // current phase before advancing progress to the following phase.
      if(job.running&&job.phase!==task.phase)return;
      job.phase=task.phase;
      const control=task.control?.batch;
      if(control&&!control.multiTieRuns){
        task.batch=control;job.equivalent+=control.n;job.next++;notify(job);continue;
      }
      if(task.batch||cache.has(task.key)){
        if(!task.batch){
          task.batch=cache.get(task.key);
          cache.delete(task.key);cache.set(task.key,task.batch);
        }
        job.reused+=task.batch.n;job.next++;
        notify(job);continue;
      }
      let slot=[...workers].find(w=>!w.task);
      if(!slot){
        try{slot=addWorker(workerFactory());}
        catch{
          limited=true;cap=1;
          if(workers.size)return;
          if(!workerFactory.fallback)return fail(job,'WORKER_UNAVAILABLE');
          slot=addWorker(workerFactory.fallback());
        }
      }
      // Only the Underground pool opts in. Cached blocks and dependencies
      // keep their original positions. Only ready work in this phase moves.
      if(job.take)task=job.take(slot,task.phase);
      slot.task=task;job.next++;
      job.peak=Math.max(job.peak,++job.running);
      try{slot.worker.postMessage({jobId:job.id,revision:job.revision,block:task.block,input:{...task.input,...task.part}});}
      catch{return fail(job,'WORKER_UNAVAILABLE');}
    }
    if(job.running)return;
    finish(job,{status:'complete'});
  }
  function run({revision:id,tasks,initial=false,take},progress=()=>{}){
    if(disposed)throw Error('Pool disposed');
    cancel();
    if(revision!==id){clear();revision=id;}
    cap=limited?1:poolLimit(limit??workerFactory.limit,device);
    for(const slot of workers)if(workers.size>width())drop(slot);
    const queue=[...tasks.values()];
    // A block completed ahead of its original queue position is not a cache
    // hit. Freeze the phase markers for misses before dispatching any work.
    const total=queue.reduce((n,t)=>n+t.part.runs,0);
    if(take)for(const [i,t] of queue.entries())if(!t.batch)queue[i]={phase:t.phase};
    let resolve;
    const result=new Promise(done=>{resolve=done;});
    const job=active={id:++serial,revision,phase:queue[0]?.phase,resolve,progress,queue,take,next:0,
      total,computed:0,partial:0,reused:0,equivalent:0,running:0,peak:0};
    if(initial)notify(job);
    if(job===active)pump(job);
    return {jobId:job.id,result,cancel:()=>cancel(job.id)};
  }
  // A policy may request a longer panel ending inside a previous batch.
  // Reuse observations only. Aggregated histograms always use whole blocks.
  function observations(id,prefix,first,end){
    const rows=new Map();
    if(id===revision)for(const [key,batch] of cache){
      if(!batch.trials||batch.seed>=end||batch.seed+batch.n<=first||!key.startsWith(prefix+'/'))continue;
      for(const row of batch.trials)if(row.seed>=first&&row.seed<end)rows.set(row.seed,row);
    }
    return rows;
  }
  return {run,cancel,release:leave,clear,dispose,observations};
}
