import {computed,ref,shallowRef,watch,onMounted,onBeforeUnmount} from 'vue';
import {boxKey} from './box.mjs';
import {createRecommendationClient} from './boxTeam/recommendationClient.mjs';
import {poolLimit} from './boxTeam/blockPool.mjs';
import {useBoxClock,sideForSimulation} from './boxTeam/simulation.mjs';
import {findReport,storedReport,keepReport,storageWarning,rememberFields} from './boxTeam/session.js';
import {captureCalendar,deoxysForm} from './eliteEarnings.mjs';
import {mode,total,createEarningsRun} from './eliteEarningsRun.mjs';

const sessions=new WeakMap();
function makeSession(){
  const state=createEarningsRun({
    read:(mode,key)=>findReport(mode,key)??storedReport(mode,key),write:keepReport,
    clientFor:createRecommendationClient
  });
  window.addEventListener(boxKey,state.reset);
  window.addEventListener('storage',e=>{if(e.key===boxKey||e.key===null)state.reset();});
  window.addEventListener('pagehide',()=>state.stop());
  return state;
}

export function useEliteEarnings(box,revision){
  const unavailable=storageWarning();
  const {night}=useBoxClock();
  const threshold=ref(50),region=ref('');
  const workers=ref('auto'),maxWorkers=ref(1),quality=ref('quick');
  rememberFields(mode,{threshold,region,workers,quality});
  function updateLimit(){
    maxWorkers.value=poolLimit(8);
    if(workers.value!=='auto')workers.value=poolLimit(workers.value);
  }
  const forme=ref(deoxysForm(new Date()));
  const calendar=shallowRef(captureCalendar(new Date()));
  const rotate=()=>{
    const now=new Date();
    forme.value=deoxysForm(now);calendar.value=captureCalendar(now);
  };
  let timer;
  onMounted(()=>{
    updateLimit();window.addEventListener('focus',updateLimit);
    timer=setInterval(rotate,30000);window.addEventListener('focus',rotate);
  });
  onBeforeUnmount(()=>{
    clearInterval(timer);window.removeEventListener('focus',updateLimit);window.removeEventListener('focus',rotate);
  });
  const split=computed(()=>box.value&&sideForSimulation(box.value)===undefined);
  const input=computed(()=>{
    if(!box.value||split.value&&!region.value)return null;
    const linkTo=split.value?region.value:sideForSimulation(box.value);
    return {box:box.value,revision:revision.value,night:night.value,forme:forme.value,linkTo};
  });
  const state=typeof window==='undefined'?{results:shallowRef({}),active:ref(null),count:ref(0),captureCount:ref(0)}:
    sessions.get(window)??makeSession();
  if(typeof window!=='undefined')sessions.set(window,state);
  onMounted(()=>watch(input,(value,prev)=>{
    if(prev&&prev.revision!==revision.value)region.value='';
    state.restore(input.value);
  },{immediate:true}));
  const dispatch=()=>input.value&&{...input.value,workers:workers.value};
  return {...state,calendar,workers,maxWorkers,unavailable,threshold,region,split,input,forme,total,quality,
    run:rows=>state.scan(dispatch(),rows,rows.flatMap(row=>row.captures),quality.value),
    recheck:(id,tier,quality)=>state.review(dispatch(),id,tier,quality)};
}
