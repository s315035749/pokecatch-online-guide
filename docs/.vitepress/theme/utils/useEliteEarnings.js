import {computed,ref,shallowRef,watch,onMounted,onBeforeUnmount} from 'vue';
import {boxKey} from './box.mjs';
import {createRecommendationClient} from './boxTeam/recommendationClient.mjs';
import {poolLimit} from './boxTeam/blockPool.mjs';
import {useBoxClock,sideForSimulation} from './boxTeam/simulation.mjs';
import {findReport,storedReport,keepReport,storageWarning,rememberFields} from './boxTeam/session.js';
import {bestPlan,deoxysForm,ladders,stageKey,stageQueue,stageRequest,tiers} from './eliteEarnings.mjs';

const sessions=new WeakMap();
const mode='elite-earnings';
const total=ladders.length*tiers.length;
function makeSession(){
  const results=shallowRef({}),active=shallowRef(null),loading=ref(false),failure=shallowRef(null);
  let key,epoch=0;
  const count=computed(()=>Object.keys(results.value).length);
  function save(revision){
    if(count.value)keepReport(mode,key,{revision,status:count.value===total?'complete':'partial',results:results.value});
  }
  function stop(persist=true){
    const run=active.value;
    if(!run)return;
    active.value=null;
    for(const client of run.clients)client.dispose();
    if(persist)save(run.revision);
  }
  function reset(){
    stop(false);epoch++;key=undefined;loading.value=false;results.value={};failure.value=null;
  }
  window.addEventListener(boxKey,reset);
  window.addEventListener('storage',e=>{if(e.key===boxKey||e.key===null)reset();});
  window.addEventListener('pagehide',()=>stop());
  async function restore(input){
    const next=input&&JSON.stringify(['quick-1',input.revision,input.linkTo,input.night,input.forme]);
    if(next===key)return;
    stop();reset();
    if(!next)return;
    key=next;
    const token=epoch;
    loading.value=true;
    const cached=findReport(mode,key)??await storedReport(mode,key);
    if(token!==epoch)return;
    results.value=cached?.results??{};
    loading.value=false;
  }
  function start(input,rows){
    if(active.value||loading.value||!input)return;
    const queue=stageQueue(rows,results.value);
    if(!queue.length)return;
    failure.value=null;
    const clients=Array.from({length:Math.min(queue.length,poolLimit())},()=>createRecommendationClient({limit:1}));
    const run=active.value={clients,revision:input.revision,from:count.value,size:queue.length};
    async function consume(client){
      while(queue.length&&active.value===run){
        const {id,tier}=queue.shift();
        const {result}=client.start(stageRequest(input,id,tier));
        const report=await result;
        if(active.value!==run)return;
        const plan=bestPlan(report);
        if(!plan){
          failure.value={id,tier,reason:report.reason};stop();return;
        }
        results.value={...results.value,[stageKey(id,tier)]:plan};
        if(count.value%5===0)save(input.revision);
      }
    }
    Promise.all(clients.map(consume)).then(()=>{if(active.value===run)stop();});
  }
  return {results,active,count,loading,failure,stop,restore,start};
}

export function useEliteEarnings(box,revision){
  const unavailable=storageWarning();
  const {night}=useBoxClock();
  const threshold=ref(50),region=ref('');
  rememberFields(mode,{threshold,region});
  const forme=ref(deoxysForm(new Date()));
  const rotate=()=>{forme.value=deoxysForm(new Date());};
  let timer;
  onMounted(()=>{timer=setInterval(rotate,30000);window.addEventListener('focus',rotate);});
  onBeforeUnmount(()=>{clearInterval(timer);window.removeEventListener('focus',rotate);});
  const split=computed(()=>box.value&&sideForSimulation(box.value)===undefined);
  const input=computed(()=>{
    if(!box.value||split.value&&!region.value)return null;
    const linkTo=split.value?region.value:sideForSimulation(box.value);
    return {box:box.value,revision:revision.value,night:night.value,forme:forme.value,linkTo};
  });
  const state=typeof window==='undefined'?{results:shallowRef({}),active:ref(null),count:ref(0)}:
    sessions.get(window)??makeSession();
  if(typeof window!=='undefined')sessions.set(window,state);
  onMounted(()=>watch(input,(value,prev)=>{
    if(prev&&prev.revision!==revision.value)region.value='';
    state.restore(input.value);
  },{immediate:true}));
  return {...state,unavailable,threshold,region,split,input,forme,total,run:rows=>state.start(input.value,rows)};
}
