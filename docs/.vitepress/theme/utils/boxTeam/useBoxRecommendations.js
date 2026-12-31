import {computed,onBeforeUnmount,onDeactivated,onMounted,shallowRef,toValue,watch} from 'vue';
import {boxKey} from '../box.mjs';
import {findReport,keepReport,storedReport} from './session.js';
import {reportAlgorithm,borrowKey,manualBorrowKey} from './request.mjs';
import {startSteps,advanceSteps,endSteps} from '../undergroundBoxSteps.mjs';
import {guestVersion} from '../eliteSimulation.mjs';

const loadWorker=()=>import('./recommendationClient.mjs').then(m=>m.createRecommendationClient);
const expeditions=new WeakMap();

// A run owns its snapshot, progress and solver, never the component or its request ref.
function createRun(load){
  const report=shallowRef(null),progress=shallowRef(null),restored=shallowRef(false);
  const steps=shallowRef(null);
  const workerLimit=shallowRef('auto');
  let solver,active,reading,current,panels=0;
  function cancel(){
    reading=undefined;
    const job=active;
    active=undefined;
    progress.value=null;
    if(job&&steps.value)steps.value=endSteps(steps.value,'cancelled');
    job?.handle?.cancel();
  }
  function dispose(){
    solver?.dispose();
    solver=undefined;
  }
  function release(){
    cancel();
    dispose();
    current=undefined;
    steps.value=null;
    report.value=null;
    restored.value=false;
  }
  function attach(){panels++;}
  function detach(){
    panels--;
    if(!panels&&!active)dispose();
  }
  async function select(next){
    if(!next)return release();
    if(current?.mode===next.mode&&current.key===next.key){
      if(!active&&['complete','partial'].includes(report.value?.status))restored.value=true;
      return;
    }
    if(current?.mode!==next.mode||current.revision!==next.revision)dispose();
    cancel();
    current=next;
    steps.value=null;
    report.value=null;
    restored.value=false;
    if(!next.ready)return;
    const token=reading={};
    const value=findReport(next.mode,next.key)??await storedReport(next.mode,next.key);
    if(reading!==token)return;
    report.value=value??null;
    if(next.mode==='underground')steps.value=value?.undergroundSteps??null;
    restored.value=!!value;
  }
  async function generate(input,signature,limit){
    if(!input?.box||!input.target||active)return;
    reading=undefined;
    report.value=null;
    restored.value=false;
    current=signature;
    const {mode,key}=signature;
    const job=active={};
    progress.value={phase:'loading'};
    try{
      const snapshot=JSON.parse(JSON.stringify(input));
      if(mode==='underground')steps.value=startSteps(snapshot);
      if(!solver){
        const create=await load(snapshot.mode);
        if(active!==job)return;
        solver=create();
      }
      progress.value={phase:'starting'};
      job.handle=solver.start(snapshot,event=>{
        if(active!==job)return;
        progress.value=event;
        if(steps.value)steps.value=advanceSteps(steps.value,progress.value);
      },limit);
      const result=await job.handle.result;
      if(active!==job)return;
      const finished=result.status==='complete'||result.status==='partial';
      if(steps.value){
        const outcome=finished?'done':result.status==='cancelled'?'cancelled':
          ['not-found','impossible','pending','locked'].includes(result.status)?'empty':'error';
        steps.value=result.cached?result.undergroundSteps:endSteps(steps.value,outcome);
      }
      if(result.status!=='cancelled'){
        report.value=finished&&steps.value?{...result,undergroundSteps:steps.value}:result;
        if(finished)void keepReport(mode,key,report.value);
      }
    }catch{
      if(active===job){
        if(steps.value)steps.value=endSteps(steps.value,'error');
        report.value={status:'error',reason:solver?'COMPUTE_FAILED':'LOAD_FAILED'};
        dispose();
      }
    }finally{
      if(active===job){
        active=undefined;
        progress.value=null;
        if(!panels)dispose();
      }
    }
  }
  return {report,steps,progress,restored,workerLimit,generate,cancel,select,release,attach,detach};
}

// Only Underground survives SPA navigation. Invalidation must also reach a
// detached run during dynamic import, before the worker client exists.
function expedition(events,load){
  if(!expeditions.has(events)){
    const run=createRun(load);
    events.addEventListener(boxKey,run.release);
    events.addEventListener('storage',e=>{if(e.key===boxKey||e.key===null)run.release();});
    events.addEventListener('pagehide',run.release);
    expeditions.set(events,run);
  }
  return expeditions.get(events);
}

export function useBoxRecommendations(request,load=loadWorker,mode){
  const shared=mode==='underground'&&typeof window!=='undefined';
  const run=shared?expedition(window,load):createRun(load);
  const {report,progress,restored,workerLimit,cancel,release}=run;
  const signature=computed(()=>{
    const input=toValue(request);
    if(!input)return null;
    const {box,mode,revision,...settings}=input;
    // Older elite reports were shortlisted by total damage and lack win-only rounds.
    const identity=mode==='elite'?[revision,settings,reportAlgorithm(mode),guestVersion]:[revision,settings];
    if(mode==='underground'){
      identity.push(reportAlgorithm(mode));
      if(settings.context?.borrowTier!==undefined)identity.push(borrowKey);
      else if(settings.loans!==undefined&&settings.context?.useLoans!==false)identity.push(manualBorrowKey);
    }
    return {mode,revision,key:JSON.stringify(identity),ready:!!settings.target};
  });
  watch(signature,(next,prev)=>{
    // The public tab and first render have no cave selection. Wait for the
    // settings component to restore the complete request before comparing it.
    if(shared&&(!next||(!next.ready&&!prev?.ready)))return;
    if(next&&next.mode===prev?.mode&&next.key===prev.key)return;
    run.select(next);
  },{flush:shared?'pre':'sync',immediate:true});
  function resume(event){
    if(event.persisted&&signature.value)run.select(signature.value);
  }
  onMounted(()=>{
    run.attach();
    if(!shared)window.addEventListener('pagehide',release);
    window.addEventListener('pageshow',resume);
  });
  if(!shared)onDeactivated(release);
  onBeforeUnmount(()=>{
    if(!shared){
      window.removeEventListener('pagehide',release);
      release();
    }
    window.removeEventListener('pageshow',resume);
    run.detach();
  });
  const generate=(limit)=>run.generate(toValue(request),signature.value,limit);
  return {report,steps:run.steps,progress,restored,workerLimit,generate,cancel};
}
