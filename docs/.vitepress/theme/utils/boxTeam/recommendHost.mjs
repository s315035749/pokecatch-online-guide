import {createBlockComputer} from './computeBlock.mjs';
import {poolLimit} from './blockPool.mjs';

// This worker owns candidate generation, pilot battles and scheduling. It
// doubles as the first compute slot on small pools. With more than two slots
// keep the dispatcher responsive while its children run long battle blocks.
export function serveRecommendations(createRecommendationSolver, spawn){
  const page=new EventTarget();
  let local,solver;
  function workerFactory(){
    if(!local&&poolLimit(workerFactory.limit,workerFactory.device)<=2)return localSlot();
    return spawn();
  }
  // Some browsers allow the owner but refuse nested Workers. In that case
  // let the pool use the owner alone, even for a manually requested wide run.
  workerFactory.fallback=localSlot;
  function localSlot(){
    const computeBlock=createBlockComputer();
    // Yield the event loop between blocks so finished sibling messages and
    // visibility changes cannot starve behind a chain of microtasks.
    const {port1,port2}=new MessageChannel();
    const slot=local={
      terminate(){port1.close();port2.close();local=undefined;},
      postMessage(data){port1.postMessage(data);}
    };
    port2.onmessage=({data})=>computeBlock(data,value=>slot.onmessage({data:value}));
    return local;
  }
  self.onmessage=async({data})=>{
    page.hidden=data.hidden;
    if(data.type==='visibility')return page.dispatchEvent(new Event('visibilitychange'));
    const {id,request,device,limit}=data;
    Object.assign(workerFactory,{page,device,limit});
    solver??=createRecommendationSolver(request.mode,{workerFactory});
    const progress=value=>self.postMessage({id,progress:value});
    try{
      const result=await solver.start(request,progress).result;
      self.postMessage({id,result});
    }catch{
      solver.dispose();solver=undefined;
      self.postMessage({id,result:{status:'error',reason:'COMPUTE_FAILED'}});
    }
  };
}
