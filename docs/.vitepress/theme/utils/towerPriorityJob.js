import {ref,shallowRef} from 'vue';
import {boxKey} from './box.mjs';
import {cacheId,cachedResult,saveResult,towerWeek} from './towerPrioritySession.mjs';
import {runTowerPool} from './towerPriorityPool.mjs';

// Owned by the tab, not the route. Worker choice never enters the cache key.
const progress=shallowRef(null),report=shallowRef(null),status=ref('idle'),workerLimit=ref('auto');
// Preserve the active mode across route changes, including while computing.
const stepCount=ref(0);
let current,active,expiry;
function changed(event){
  if(event.type===boxKey||event.key===boxKey||event.key===null)bind(null);
}
function leave(){stop('idle');}
function stop(next){
  if(active){
    clearTimeout(expiry);
    active.cancel();
    window.removeEventListener('storage',changed);
    window.removeEventListener(boxKey,changed);
    window.removeEventListener('pagehide',leave);
    active=null;
  }
  progress.value=null;
  status.value=next;
}
function bind(input,revision){
  const scope=input&&JSON.stringify([revision,input]);
  if(current?.scope===scope)return;
  stop('idle');
  report.value=null;
  current=null;
  if(!input)return;
  const task={scope,input,key:cacheId(input,revision).catch(()=>null)};
  current=task;
  task.key.then(key=>{
    if(current===task&&status.value==='idle')report.value=cachedResult(key,input);
  });
}
async function start(){
  if(active||!current)return;
  const task=current;
  report.value=null;
  status.value='running';
  const job=active=runTowerPool(task.input,{limit:workerLimit.value,notify:value=>{
    progress.value=value;
  }});
  // The route's clock is detached while viewing another guide page.
  const monday=Date.parse(task.input.date+'T00:00:00Z');
  expiry=setTimeout(()=>bind(null),Math.max(0,monday+7*86400000-Date.now()));
  window.addEventListener('storage',changed);
  window.addEventListener(boxKey,changed);
  window.addEventListener('pagehide',leave);
  try{
    const result=await job.result;
    if(active!==job)return;
    const key=await task.key;
    if(active!==job)return;
    if(task.input.date!==towerWeek()){bind(null);return;}
    report.value=result;
    saveResult(key,result);
    stop('done');
  }catch{if(active===job)stop('failed');}
}
export const towerJob={bind,start,stop,status,progress,report,workerLimit,stepCount};
