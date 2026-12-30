import {parallelJob} from './undergroundPublicResponse.mjs';

const spawn=()=>new Worker(new URL('./undergroundPublic.worker.mjs',import.meta.url),{type:'module'});

// terminate() can return while a synchronous nomination is still running.
// Share the barrier across unmount/remount, including a range-only restore.
const barriers=new WeakMap();
function barrier(start){
  if(barriers.has(start))return barriers.get(start);
  const closing=new Set();
  let next;
  function retire(group,failed){
    for(const worker of group)closing.add(worker);
    for(const worker of group){
      const done=()=>{
        if(!closing.delete(worker))return;
        worker.terminate();
        if(!closing.size&&next){
          const resume=next;
          next=undefined;
          resume();
        }
      };
      worker.onmessage=({data})=>{if(data.type==='retired')done();};
      // A script that failed to load cannot acknowledge a queued message.
      worker.onerror=done;
      if(worker===failed)done();
      else worker.postMessage({type:'retire'});
    }
  }
  const gate={
    retire,
    run(open){if(closing.size)next=open;else open();},
    cancel(open){if(next===open)next=undefined;}
  };
  barriers.set(start,gate);
  return gate;
}

// Keep one compatible training pool alive. A candy toggle changes the
// objective, but does not invalidate the opening or the training panels.
export function publicClient(revision,start=spawn){
  const gate=barrier(start);
  let key,active,serial=0;
  let pending,queued;
  const workers=[];
  function stop(failed){
    gate.cancel(open);
    key=active=pending=queued=undefined;
    gate.retire(workers.splice(0),failed);
  }
  // Dispatch is locked. Retain the selected maps in the coordinator only.
  function pin(){
    gate.retire(workers.splice(1));
    key=undefined;
    workers[0]?.postMessage({type:'pin'});
  }
  function fail(error,failed){
    const job=active,range=queued??pending;
    stop(failed);
    job?.reject(error);
    range?.resolve({status:'unavailable'});
  }
  function create(){
    const worker=start();
    workers.push(worker);
    worker.onerror=event=>{if(workers.includes(worker))fail(event,worker);};
    worker.onmessageerror=event=>{if(workers.includes(worker))fail(event);};
    worker.onmessage=({data})=>{
      if(!workers.includes(worker))return;
      if(data.type==='range'){
        if(!pending||pending.requestId!==data.requestId)return;
        const previous=pending;
        pending=undefined;
        if(queued){sendRange(queued);return;}
        const matches=data.revision===revision&&data.planId===previous.primary.id&&data.variant===previous.query.variant;
        previous.resolve(matches?data.answer:{status:'unavailable'});
        return;
      }
      if(!active)return;
      if(data.id!==undefined&&data.id!==active.id)return;
      if(data.error||data.revision!==revision){fail(new Error(data.error??'PUBLIC_REVISION'));return;}
      const job=active;
      active=undefined;
      job.resolve(data.choices);
    };
    return worker;
  }
  function request(input,resolve,reject){
    pending=queued=undefined;
    const joint=parallelJob(input);
    const next=input.screen+'/'+(joint?'joint':input.mask&31);
    if(next!==key)stop();
    key=next;
    active={id:++serial,input,joint,resolve,reject};
    gate.run(open);
  }
  // Read the latest intent only after every departing lane has replied.
  function open(){
    if(!active)return sendRange(pending);
    const {input,id,joint}=active;
    try{
      const ports=[];
      if(!workers.length){
        create();
        if(joint)for(const lane of ['C','A']){
          const {port1,port2}=new MessageChannel();
          create().postMessage({lane,screen:input.screen},[port1]);
          ports.push(port2);
        }
      }
      workers[0].postMessage({...input,id},ports);
    }catch(error){fail(error);}
  }
  function sendRange(job){
    pending=job;
    queued=undefined;
    try{
      const {primary,query,requestId}=job;
      // Only on re-entry after stop() do we need a clone from the UI.
      const restore=workers.length?undefined:primary;
      (workers[0]??create()).postMessage({type:'range',requestId,planId:primary.id,...query,restore});
    }catch(error){fail(error);}
  }
  function range(primary,query,resolve){
    const job={primary,query,resolve,requestId:++serial};
    if(!workers.length){pending=job;gate.run(open);}
    else if(pending)queued=job;
    else sendRange(job);
  }
  return {request,range,pin,stop};
}
