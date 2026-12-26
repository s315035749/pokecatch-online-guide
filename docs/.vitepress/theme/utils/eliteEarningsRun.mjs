import {poolLimit} from './boxTeam/blockPool.mjs';
import {version} from './boxTeam/request.mjs';
import {computed,ref,shallowRef} from 'vue';
import {bestPlan,captures,ladders,stageKey,stageQueue,stageRequest,tiers} from './eliteEarnings.mjs';

export const qualities=['quick','standard','deep'];
export const mode='elite-earnings';
export const total=ladders.length*tiers.length;
export const meetsQuality=(plan,quality)=>qualities.indexOf(plan?.quality)>=qualities.indexOf(quality);
export function scanQueue(rows,encounters,results,quality){
  const completed=Object.fromEntries(Object.entries(results).filter(([,plan])=>meetsQuality(plan,quality)));
  const queue=stageQueue(rows,completed);
  for(const {id} of encounters)if(!completed[stageKey(id,0)])queue.push({id,tier:0});
  return queue;
}
const scope=(input,quality)=>JSON.stringify(['earnings-3',input.revision,input.linkTo,input.night,input.forme,quality,version]);
// Keep separate bounded stores so a late quick scan (even in a different
// tab) cannot replace a completed review. The common store scopes by build.
const store=quality=>quality==='quick'?mode:mode+'-'+quality;

// A client owns one stage at a time. Share the total compute budget across
// clients, giving a lone stage the full budget for verification blocks.
export function widths(length,requested,device){
  const budget=poolLimit(requested,device),n=Math.min(length,budget);
  return Array.from({length:n},(_,i)=>Math.floor(budget/n)+Number(i<budget%n));
}
export function createEarningsRun({read,write,clientFor,device,page=globalThis.document}){
  const active=shallowRef(null),loading=ref(false),failure=shallowRef(null);
  const reports=shallowRef({});
  const results=computed(()=>Object.assign({},...qualities.map(q=>reports.value[q])));
  const captureCount=computed(()=>captures.filter(r=>results.value[stageKey(r.id,0)]).length);
  const count=computed(()=>Object.keys(results.value).length-captureCount.value);
  let key,epoch=0;
  function save(run){
    const {input,quality}=run;
    const stages=reports.value[quality];
    if(stages)write(store(quality),scope(input,quality),{revision:input.revision,status:'partial',results:stages});
  }
  function stop(persist=true){
    const run=active.value;
    if(!run)return;
    active.value=null;
    run.release();
    for(const client of run.clients)client.dispose();
    if(persist)save(run);
  }
  function reset(){
    stop(false);epoch++;key=undefined;loading.value=false;reports.value={};failure.value=null;
  }
  async function restore(input){
    const next=input&&scope(input,'quick');
    if(next===key)return;
    stop();reset();
    if(!next)return;
    key=next;
    const token=epoch;
    loading.value=true;
    const cached=await Promise.all(qualities.map(async q=>[q,(await read(store(q),scope(input,q)))?.results]));
    if(token!==epoch)return;
    reports.value=Object.fromEntries(cached);
    loading.value=false;
  }
  async function execute(input,queue,quality){
    if(!input||scope(input,'quick')!==key||active.value||loading.value||!queue.length)return;
    failure.value=null;
    const slots=widths(queue.length,input.workers,device);
    // On manual settings neither the stage queue nor the nested scheduler
    // throttles on visibility changes. A null page disables only that hook.
    const throttle=input.workers==='auto'||input.workers===undefined?page:null;
    const clients=slots.map(limit=>clientFor({limit,page:throttle}));
    const waiting=new Set();
    function wake(){for(const resume of waiting)resume();waiting.clear();}
    function release(){throttle?.removeEventListener('visibilitychange',wake);wake();}
    throttle?.addEventListener('visibilitychange',wake);
    const run=active.value={clients,release,input,quality,first:queue[0],size:queue.length};
    let completed=0;
    async function consume(client,index){
      while(queue.length&&active.value===run){
        if(index&&throttle?.hidden){
          await new Promise(resolve=>waiting.add(resolve));
          continue;
        }
        const {id,tier}=queue.shift();
        if(!queue.length)wake();
        const report=await client.start(stageRequest(input,id,tier,quality)).result;
        if(active.value!==run)return;
        const plan=bestPlan(report);
        if(!plan){
          failure.value={id,tier,reason:report.reason};stop();return;
        }
        reports.value={...reports.value,[quality]:{...reports.value[quality],[stageKey(id,tier)]:{...plan,quality}}};
        if(++completed%5===0)save(run);
      }
    }
    await Promise.all(clients.map(consume));
    if(active.value===run)stop();
  }
  function scan(input,rows,encounters=[],quality='quick'){
    return execute(input,scanQueue(rows,encounters,results.value,quality),quality);
  }
  function review(input,id,tier,quality){
    if(meetsQuality(results.value[stageKey(id,tier)],quality))return;
    return execute(input,[{id,tier}],quality);
  }
  return {results,active,count,captureCount,loading,failure,stop,reset,restore,scan,review};
}
