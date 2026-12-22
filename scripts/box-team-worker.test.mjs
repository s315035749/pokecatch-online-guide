import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {sample} from './box-team-fixtures.mjs';
import {createScheduler} from '../docs/.vitepress/theme/utils/boxTeam/scheduler.mjs';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const url=new URL('../docs/.vitepress/theme/utils/boxTeam/compute.worker.mjs',import.meta.url).href;
// Run the production worker module on a real thread, including forced exit
// during a synchronous batch. Only the messaging adapter is Node-specific.
function controller(t){
  const threads=[],events=new EventTarget();
  function workerFactory(){
    const worker=new Worker(`
      const {parentPort}=require('node:worker_threads');
      globalThis.self={postMessage:value=>parentPort.postMessage(value)};
      import(${JSON.stringify(url)}).then(()=>parentPort.on('message',data=>{
        parentPort.postMessage({started:data.block});
        self.onmessage({data});
      }));
    `,{eval:true});
    const exit=once(worker,'exit');
    const api={postMessage:data=>worker.postMessage(data),terminate:()=>worker.terminate(),worker,exit};
    worker.on('message',data=>{
      if(data.started===undefined)api.onmessage({data});
    });
    worker.on('error',e=>api.onerror(e));
    threads.push(api);
    return api;
  }
  const s=createScheduler({workerFactory,events});
  t.after(async()=>{
    s.dispose();
    await Promise.all(threads.map(x=>x.exit));
    assert.ok(threads.every(x=>x.worker.threadId===-1));
  });
  return {...s,events,threads};
}
test('a move comparison uses paired seeds, keeps imported bans, caches and resumes',async t=>{
  const s=controller(t),events=[];
  const q=sample('bloc',{disabled:true});
  q.changes=[{key:'7:8',restore:['earthquake']}];
  const a=await s.start(q,e=>events.push(e)).result;
  assert.equal(a.status,'complete');
  assert.equal(a.computed,220);
  assert.equal(events.at(-1).done,events.at(-1).total);
  const plan=a.plans[0];
  assert.equal(plan.screen.baseline.first,13001);
  assert.equal(plan.adjusted.first,23001);
  assert.equal(plan.baseline.rainbow,2.43);
  assert.equal(plan.adjusted.rainbow,2.7);
  assert.deepEqual(plan.changes,q.changes);
  assert.deepEqual(q.box.mons[8].ban,['earthquake']);
  const b=await s.start(q).result;
  assert.equal(b.cached,true);
  assert.deepEqual([b.computed,b.reused],[0,220]);
  assert.equal(s.threads.length,1);
  const strict=await s.start({...q,minGain:1}).result;
  assert.equal(strict.reused,220);
  assert.deepEqual(strict.plans[0].changes,[]);
  const base=await s.start({...q,changes:[]}).result;
  assert.equal(base.reused,110);
  const next=await s.start({...q,quality:'standard'}).result;
  assert.equal(next.reused,220);
  assert.equal(next.computed,1840);
  assert.equal(next.plans[0].adjusted.n,1000);
  const history=[];
  const deep=s.start({...q,quality:'deep'},e=>{
    history.push(e);
    if(e.phase==='verify'&&e.reused===2060)s.cancel(e.jobId);
  });
  assert.equal((await deep.result).status,'cancelled');
  assert.equal(history.at(-1).reused,2060);
  assert.equal(history.at(-1).done,2200);
  const changed=await s.start({...q,target:{...q.target,id:214}}).result;
  assert.equal(changed.reused,0);
  const switched=await s.start({...q,box:{...q.box,autoSwitch:false}}).result;
  assert.equal(switched.reused,0);
  const reimport=await s.start({...q,revision:8,order:q.order.map(k=>k.replace('7:','8:')),changes:[]}).result;
  assert.equal(reimport.reused,0);
});

test('only effective switch changes split reports and combat samples',async t=>{
  const s=controller(t);
  for(const mode of ['underground','elite','candy']){
    const q=sample(mode);
    const first=await s.start(q).result;
    assert.equal(first.computed,110);
    const changed={...q,box:{...q.box,autoSwitch:false}};
    const second=await s.start(changed).result;
    assert.equal(second.cached,mode==='underground');
    const third=await s.start({...changed,minGain:1}).result;
    assert.equal(third.reused,110);
    if(mode==='underground'){
      assert.deepEqual(third.plans,first.plans);
    }else{
      assert.equal(second.computed,110);
      assert.equal(second.plans[0].condition.autoSwitch,false);
    }
  }
});

test('a real worker stops on cancellation, target switch, import, clear, storage and leaving',async t=>{
  const s=controller(t);
  const q={...sample('underground'),quality:'deep'};
  for(const action of ['cancel','switch','import','clear','storage','leave','dispose']){
    const job=s.start(q),thread=s.threads.at(-1);
    const [first]=await once(thread.worker,'message');
    assert.equal(typeof first.started,'number');
    switch(action){
      case 'cancel':job.cancel();break;
      case 'switch':{
        const replacement=s.start(sample('elite'));
        job.cancel();
        assert.equal((await replacement.result).status,'complete');
        break;
      }
      case 'import':s.events.dispatchEvent(new Event(boxKey));break;
      case 'clear':s.clear();break;
      case 'storage':s.events.dispatchEvent(Object.assign(new Event('storage'),{key:null}));break;
      case 'leave':s.events.dispatchEvent(new Event('pagehide'));break;
      case 'dispose':s.dispose();break;
    }
    assert.equal((await job.result).status,'cancelled');
    await thread.exit;
    assert.equal(thread.worker.threadId,-1);
  }
});

test('late callbacks cannot populate either cache or replace a newer job',async()=>{
  const calls=[];
  const s=createScheduler({workerFactory:()=>({
    postMessage(data){calls.push({data,send:this.onmessage,fail:this.onerror});},
    terminate(){}
  })});
  const q=sample('elite');
  const old=s.start(q);
  const current=s.start(q);
  const obsolete=calls[0];
  obsolete.send({data:{...obsolete.data,result:simulateBatch(obsolete.data.input)}});
  obsolete.fail();
  assert.equal((await old.result).status,'cancelled');
  assert.equal(calls.length,2);
  for(const {data,send} of calls.slice(1,2))send({data:{...data,result:simulateBatch(data.input)}});
  const last=calls.at(-1);
  assert.equal(last.data.block,1);
  last.send({data:{...last.data,result:simulateBatch(last.data.input)}});
  const fresh=await current.result;
  assert.equal(fresh.computed,110);
  assert.equal(fresh.reused,0);
  s.dispose();
});

test('checkpoints do not split the simulation stream or report the last trial twice',()=>{
  const {order,...q}=sample('elite');
  const input={mode:q.mode,target:q.target.id,tier:q.target.tier,night:q.night,autoSwitch:true,
    seed:23001,runs:100,team:q.box.mons.slice(0,order.length).map(m=>({...m,taste:'',shinyBonus:0}))};
  const checkpoints=[];
  assert.deepEqual(simulateBatch(input,n=>checkpoints.push(n)),simulateBatch(input));
  assert.deepEqual(checkpoints,Array.from({length:19},(_,i)=>(i+1)*5));
});

test('in-block progress does not credit incomplete trials or let cancelled callbacks through',async()=>{
  const calls=[],events=[];
  const s=createScheduler({workerFactory:()=>({
    postMessage(data){calls.push({data,send:this.onmessage});},terminate(){}
  })});
  const q=sample('elite');
  const job=s.start(q,event=>events.push(event));
  const first=calls[0];
  first.send({data:{...first.data,result:simulateBatch(first.data.input)}});
  const last=calls[1];
  last.send({data:{...last.data,partial:37}});
  assert.deepEqual(events.map(p=>[p.phase,p.done,p.total]),[['screen',10,110],['verify',47,110]]);
  job.cancel();
  assert.equal((await job.result).status,'cancelled');
  last.send({data:{...last.data,partial:99}});
  assert.equal(events.length,2);
  const retry=s.start(q,event=>events.push(event));
  const fresh=calls[2];
  fresh.send({data:{...fresh.data,partial:80}});
  fresh.send({data:{...fresh.data,result:simulateBatch(fresh.data.input)}});
  const out=await retry.result;
  assert.deepEqual([out.computed,out.reused,out.plans[0].selected.n],[100,10,100]);
  assert.deepEqual(events.slice(2).map(p=>p.done),[10,90,110]);
  s.dispose();
});

test('ordered synthetic candidates, disabled edits and incomplete searches',async t=>{
  const s=controller(t),q=sample('elite');
  const result=await s.start({...q,candidates:[{order:q.order},{order:[...q.order].reverse()},{order:[]}]}).result;
  assert.equal(result.checked,3);
  assert.equal(result.plans.length,2);
  assert.equal(result.computed,220);
  assert.equal(result.rejected[0].reason,'TEAM_SIZE');
  assert.equal((await s.start({...q,candidates:[]}).result).reason,'BUDGET_EXHAUSTED');
  const shortage=sample('underground');
  shortage.box.mons.length=2;
  const impossible=await s.start({...shortage,candidates:[]}).result;
  assert.equal(impossible.reason,'NO_LEGAL_TEAM');
  assert.equal(impossible.pool.shortfall,28);
  assert.equal((await s.start({...q,context:{}}).result).reason,'MISSING_CONTEXT');
  assert.equal((await s.start({...q,box:null}).result).reason,'NO_BOX');
  assert.equal((await s.start({...q,seeds:{screen:1,verify:5}}).result).reason,'INVALID_BUDGET');
  assert.equal((await s.start({...q,changes:[{key:'7:1',disable:['not-learned']}]}).result).reason,'INVALID_MOVE');
});
