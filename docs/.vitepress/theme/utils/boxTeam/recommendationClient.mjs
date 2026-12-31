import {boxKey} from '../box.mjs';

// The bulk earnings page also sends mode=elite, using its own historical results.
const spawn=eliteModel=>eliteModel
  ?new Worker(new URL('./eliteRecommend.worker.mjs',import.meta.url),{type:'module'})
  :new Worker(new URL('./recommend.worker.mjs',import.meta.url),{type:'module'});

// Keep one warm solver per active page. Terminating the owner on cancellation
// also interrupts a synchronous pilot and its nested compute worker.
export function createRecommendationClient({workerFactory=spawn,events=globalThis.window,
  page=globalThis.document,device=globalThis.navigator,limit=2}={}){
  let worker,active,revision,mode,eliteModel,serial=0;
  const hints={hardwareConcurrency:device?.hardwareConcurrency,deviceMemory:device?.deviceMemory,
    mobile:device?.userAgentData?.mobile,connection:{saveData:device?.connection?.saveData}};
  function stop(reason){
    worker?.terminate();worker=undefined;
    active?.resolve(reason?{status:'error',reason}:{status:'cancelled'});
    active=undefined;
  }
  const clear=()=>stop();
  const storage=e=>{if(e.key===boxKey||e.key===null)clear();};
  // Underground runs across guide pages and tabs at the chosen device-safe cap.
  const visibility=()=>{
    if(mode!=='underground')worker?.postMessage({type:'visibility',hidden:page.hidden});
  };
  const hooks=[[events,boxKey,clear],[events,'storage',storage],[events,'pagehide',clear],
    [page,'visibilitychange',visibility]];
  for(const [target,key,fn] of hooks)target?.addEventListener(key,fn);
  function dispose(){
    clear();
    for(const [target,key,fn] of hooks)target?.removeEventListener(key,fn);
  }
  function start(request,progress=()=>{},requested=limit){
    const model=request.mode==='elite'?request.context?.eliteModel:undefined;
    if(active||request.revision!==revision||request.mode!==mode||model!==eliteModel)clear();
    eliteModel=model;
    revision=request.revision;mode=request.mode;
    const id=++serial;
    const result=new Promise(resolve=>{
      active={id,resolve,progress};
      try{
        if(!worker){
          const current=worker=workerFactory(eliteModel);
          current.onmessage=({data})=>{
            if(worker!==current||active?.id!==data.id)return;
            if(data.progress)return active.progress(data.progress);
            active.resolve(data.result);active=undefined;
          };
          current.onerror=current.onmessageerror=()=>{if(worker===current)stop('COMPUTE_FAILED');};
        }
        worker.postMessage({id,request,device:hints,limit:requested,hidden:mode!=='underground'&&page?.hidden});
      }catch{stop('WORKER_UNAVAILABLE');}
    });
    return {jobId:id,result,cancel:()=>{if(active?.id===id)clear();}};
  }
  return {start,clear,dispose};
}
