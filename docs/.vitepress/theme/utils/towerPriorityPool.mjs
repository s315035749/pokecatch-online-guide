import {poolLimit} from './boxTeam/blockPool.mjs';
import {towerPlan} from './towerPriorityPlan.mjs';

const spawn=()=>new Worker(new URL('./towerPriority.worker.mjs',import.meta.url),{type:'module'});
export {poolLimit};

// The tab drives the plan. There is no extra coordinator worker. A worker
// receives the Box once and at most one complete candidate at a time.
export function runTowerPool(input,{limit='auto',device,workerFactory=spawn,notify=()=>{},record}={}){
  const width=poolLimit(limit,device),workers=[],plan=towerPlan(input,record);
  let closed=false,serial=0,resolve,reject;
  const result=new Promise((ok,fail)=>{resolve=ok;reject=fail;});
  function finish(value,error){
    if(closed)return;
    closed=true;
    for(const worker of workers)worker.terminate();
    workers.length=0;
    if(error)reject(error);
    else resolve(value);
  }
  const fail=error=>finish(null,error);
  function send(lane,task,receive){
    const init=!workers[lane],id=++serial;
    if(init){
      const worker=workers[lane]=workerFactory();
      worker.onerror=worker.onmessageerror=fail;
    }
    const worker=workers[lane];
    worker.onmessage=({data})=>{
      if(closed||data.id!==id)return;
      try{receive(data);}catch(error){fail(error);}
    };
    worker.postMessage({id,task,input:init?input:undefined});
  }
  function advance(value){
    const step=plan.next(value);
    if(step.done)return finish(step.value);
    const {phase,seed,n,slots,base,selected,initialBase}=step.value;
    const progress=(done,total)=>notify({phase,base:selected?.length?initialBase:base,done,total,
      ...selected&&{step:selected.length+1,limit:input.steps}});
    if(phase==='roster'){
      progress(0,step.value.total);
      return send(0,{phase,selected},data=>advance(data.value));
    }
    const total=slots.length*n,rows=new Array(slots.length);
    let done=0,remaining=slots.length;
    progress(done,total);
    if(!remaining)return advance(rows);
    // Fixed lanes keep final and confirmation on the same warm workers.
    // Completion order cannot choose a seed, break a tie or advance a phase.
    function assign(index){
      const slot=slots[index];
      let partial=0;
      send(index%width,{phase,seed,n,slot,selected},data=>{
        if(data.done!==undefined){
          done+=data.done-partial;partial=data.done;
          return progress(done,total);
        }
        if(data.value?.length!==n)throw Error('Incomplete tower trials');
        rows[index]=data.value;
        done+=n-partial;
        progress(done,total);
        if(!--remaining)advance(rows);
        else if(index+width<slots.length)assign(index+width);
      });
    }
    for(let i=0;i<Math.min(width,slots.length);i++)assign(i);
  }
  try{advance();}catch(error){fail(error);}
  return {result,cancel:()=>finish(null)};
}
