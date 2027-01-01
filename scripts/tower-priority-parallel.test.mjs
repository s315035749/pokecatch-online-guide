import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {settings,cacheId,cacheKey,cachedResult,towerWeek} from '../docs/.vitepress/theme/utils/towerPrioritySession.mjs';
import {solveTower,towerExecutor,train} from '../docs/.vitepress/theme/utils/towerPriority.mjs';
import {runTowerPool,poolLimit} from '../docs/.vitepress/theme/utils/towerPriorityPool.mjs';
import {createTowerTrials} from '../docs/.vitepress/theme/utils/towerPriorityTrials.mjs';
import {towerMembers} from '../docs/.vitepress/theme/utils/towerPriorityRules.mjs';
import {towerJob} from '../docs/.vitepress/theme/utils/towerPriorityJob.js';
import {unit} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {towerRoster} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};

const device={hardwareConcurrency:16,deviceMemory:16};
const mon=(id,change={})=>({id,rank:0,level:45,shiny:false,source:'box',away:false,h:'',up:{},ban:[],taste:'',shinyBonus:0,...change});
const query=team=>({team,date:'2026-12-21',autoSwitch:true,settings});
const large=query(Array.from({length:84},(_,i)=>mon(i+1)));
// An artificial tie at discovery triggers the normal full confirmation. The
// confirmation reverses one positive option and promotes a prior negative.
const fakeTrials=()=> (seed,n,slot,partial)=>{
  const confirm=seed===settings.confirm.seed;
  let gain=slot<0?0:30-Math.max(1,slot);
  if(slot===0&&confirm)gain=-1;
  if(slot===29&&seed===settings.seed)gain=-1;
  if(slot===29&&confirm)gain=31;
  if(n>10)partial?.(10);
  return Array.from({length:n},(_,i)=>100+(seed+i)%9+gain);
};

// A manually drained queue: no browser workers or battles. Process the most
// recent request first so a faster lane can finish before the first one.
function manual(){
  const pending=[],workers=[],calls=[];
  let peak=0;
  function workerFactory(){
    const lane=workers.length;
    let execute;
    const worker={closed:false,init:0,
      postMessage(message){
        const {id,input,task}=structuredClone(message);
        if(input){worker.init++;execute=towerExecutor(input,fakeTrials);}
        calls.push({lane,...task});
        pending.push(()=>{
          const reply=data=>worker.onmessage({data:{id,...data}});
          const value=execute(task,done=>reply({done}));
          reply({value:structuredClone(value)});
        });
        peak=Math.max(peak,pending.length);
      },
      terminate(){assert(!worker.closed);worker.closed=true;}
    };
    workers.push(worker);
    return worker;
  }
  const next=()=>pending.pop()();
  const drain=()=>{while(pending.length)next();};
  return {workerFactory,next,drain,calls,workers,get peak(){return peak;}};
}
function serial(input){
  const records=[];
  const result=solveTower(input,undefined,r=>records.push(r),undefined,fakeTrials);
  return {records,result};
}
async function parallel(input,limit){
  const queue=manual(),progress=[],records=[];
  const job=runTowerPool(input,{limit,device,workerFactory:queue.workerFactory,
    notify:p=>progress.push(p),record:r=>records.push(r)});
  queue.drain();
  const result=await job.result;
  assert(queue.workers.every(w=>w.closed&&w.init===1));
  return {queue,progress,records,result};
}

test('device policy applies to both auto and explicit limits',()=>{
  assert.equal(poolLimit('auto',device),2);
  assert.equal(poolLimit(1,device),1);
  assert.equal(poolLimit(99,device),8);
  assert.equal(poolLimit(8,{...device,deviceMemory:8}),3);
  assert.equal(poolLimit(8,{...device,mobile:true}),2);
  for(const hint of [{hardwareConcurrency:4},{deviceMemory:4},{connection:{saveData:true}}]){
    assert.equal(poolLimit(8,{...device,...hint}),1);
  }
});

test('out-of-order completion preserves the full paired ledger, cutoffs, confirmation and ranking',async()=>{
  const expected=serial(large);
  assert.deepEqual(expected.result.rounds.map(r=>[r.phase,r.n,r.count]),[
    ['screen',8,84],['review',32,72],['final',100,30],['confirm',500,30]]);
  assert.equal(expected.result.picks[0].slot,1);
  assert.equal(expected.result.stability.head,true);
  assert(!expected.result.picks.some(r=>r.slot===0||r.slot===29));
  for(const limit of [1,'auto',3,4,8]){
    const {queue,progress,records,result}=await parallel(large,limit);
    assert.equal(queue.peak,limit==='auto'?2:limit);
    assert.deepEqual(records,expected.records);
    assert.deepEqual(result,expected.result);
    assert(records.some(r=>r.phase==='confirm'&&r.slot===29&&r.delta>0));
    const tasks=queue.calls.filter(t=>t.phase!=='roster');
    assert.equal(tasks.length,84+72+30+30+4);
    for(const trial of tasks.filter(t=>t.phase==='confirm')){
      assert.equal(trial.lane,tasks.find(t=>t.phase==='final'&&t.slot===trial.slot).lane);
    }
    let previous;
    for(const p of progress){
      if(p.phase==='roster')continue;
      if(p.done===0){
        if(previous)assert.equal(previous.done,previous.total);
      }else assert(p.done>previous.done&&p.done<=p.total);
      previous=p;
    }
    assert.equal(previous.done,15000);
  }
});

test('unlocks have no baseline, duplicate options collapse, and empty lists do not spawn spare workers',async()=>{
  for(const team of [[mon(25,{level:1}),mon(25,{level:1}),mon(6,{away:true}),mon(90125)],
    [mon(90125)],[train(mon(445))],[mon(64601),mon(64602,{shiny:true}),mon(25)]]){
    const input=query(team),{queue,result,records}=await parallel(input,8);
    assert.deepEqual({records,result},serial(input));
    assert.equal(queue.workers.length,Math.max(1,result.groups));
    if(!result.entered){
      assert.equal(result.base,null);
      assert(!queue.calls.some(t=>t.slot===-1));
      assert.deepEqual(result.unlocks.map(r=>r.delta),team.length===4?[null]:[]);
    }
  }
});

test('a blocked or empty roster cannot bypass party validation',()=>{
  for(const team of [[],[mon(90125,{source:'loan'})],[mon(25,{level:0,away:true})]]){
    assert.throws(()=>towerExecutor(query(team)),/Invalid party/);
  }
});

test('only changed units are built, including plate owners, while the full roster and RNG match',()=>{
  const team=[mon(49301,{level:89}),mon(49302),mon(64601,{level:90}),mon(64602,{shiny:true}),
    mon(25,{level:39}),mon(9,{level:60,ban:['water-gun']})];
  const copy=structuredClone(team);
  for(const autoSwitch of [true,false]){
    let builds=0,climbs=0,slot;
    const full=m=>unit(m,0,db.hpBoost);
    const run=createTowerTrials({...query(team),autoSwitch},undefined,{
      build(...args){builds++;return unit(...args);},
      climb(){climbs++;return i=>i;},
      battle(model,rand,i){
        const members=slot===-1?team:team.with(slot,train(team[slot]));
        const owned=towerMembers(members),roster=towerRoster(owned,1);
        for(const row of roster.eligible)if(row.forms)row.forms=row.forms.map(id=>full({...owned[row.index],id}));
        assert.deepEqual(model.tower,{...roster,autoSwitch});
        assert.deepEqual(model.allies,owned.map(full));
        assert.deepEqual(model.condition.team,members);
        assert.equal(rand(),randomStream(120500001+i)());
        return {stage:i};
      }
    });
    for(slot of [-1,0,1,2,3,4,5,0,1,2,3,4,5,-1])assert.deepEqual(run(120500001,2,slot),[0,1]);
    assert.equal(climbs,1);
    assert.equal(builds,6+6+2+3*2); // also refresh the other Arceus when the R5 count rises
    assert.deepEqual(team,copy);
  }
});

test('cancel, construction, transport and incomplete responses release all lanes and ignore late data',async()=>{
  for(const reason of ['cancel','spawn','send','onerror','onmessageerror','short']){
    const q=manual();
    const job=runTowerPool(large,{limit:4,device,workerFactory:()=>{
      if(reason==='spawn'&&q.workers.length===2)throw Error(reason);
      const worker=q.workerFactory();
      if(reason==='send'&&q.workers.length===3)worker.postMessage=()=>{throw Error(reason);};
      return worker;
    }});
    q.next();q.next(); // roster and baseline
    q.next(); // screening baseline
    if(reason==='cancel')job.cancel();
    if(reason.startsWith('on'))q.workers[1][reason](Error(reason));
    if(reason==='short')q.workers[0].onmessage({data:{id:4,value:[1]}});
    const count=q.calls.length;
    q.drain();
    if(reason==='cancel')assert.equal(await job.result,null);
    else await assert.rejects(job.result);
    assert.equal(q.calls.length,count);
    assert(q.workers.every(w=>w.closed));
  }
});

function browser(t){
  const events=new EventTarget(),store=new Map(),q=manual();
  const globals={window:events,navigator:device,Worker:q.workerFactory,
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}};
  for(const [key,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
  }
  t.after(()=>{towerJob.bind(null);towerJob.workerLimit.value='auto';});
  function released(){
    assert(q.workers.every(w=>w.closed));
    for(const name of ['pagehide',boxKey,'storage'])assert.equal(getEventListeners(events,name).length,0);
    assert.equal(towerJob.progress.value,null);
  }
  return {events,store,q,released};
}
const live=()=>({...query([mon(6),mon(25),mon(9),mon(150)]),date:towerWeek()});

test('route rebind and background keep the run, choice stays out of cache, cancellation cannot overwrite it',async t=>{
  const {events,q,store,released}=browser(t),input=live();
  towerJob.bind(input,1);
  towerJob.workerLimit.value=3;
  const pending=towerJob.start();
  await towerJob.start(); // no second start during calculation
  towerJob.bind(structuredClone(input),1);
  events.dispatchEvent(new Event('visibilitychange'));
  assert.equal(towerJob.status.value,'running');
  q.drain();await pending;
  assert.equal(q.workers.length,3);
  assert.equal(towerJob.status.value,'done');
  const key=await cacheId(input,1),saved=store.get(cacheKey);
  assert.deepEqual(cachedResult(key,input),serial(input).result);
  released();
  towerJob.workerLimit.value=1;
  const cancelled=towerJob.start();
  q.next();q.next();
  towerJob.stop('cancelled');
  q.drain();await cancelled;
  assert.equal(towerJob.status.value,'cancelled');
  assert.equal(store.get(cacheKey),saved);
  released();
  const again=towerJob.start();q.drain();await again;
  assert.equal(q.workers.length,5);
  assert.equal(store.get(cacheKey),saved);
  released();
});

test('new Box, storage reset, Monday rollover, page exit and worker error cannot publish late results',async t=>{
  const {events,q,store,released}=browser(t),input=live();
  for(const event of ['import','clear','storage','week','pagehide','failure','expiry']){
    towerJob.bind(event==='expiry'?{...input,date:'2020-01-06'}:input,1);
    const run=towerJob.start();
    q.next();q.next();
    if(event==='import')events.dispatchEvent(new Event(boxKey));
    if(event==='storage'||event==='clear')events.dispatchEvent(Object.assign(new Event('storage'),{key:event==='clear'?null:boxKey}));
    if(event==='week')towerJob.bind({...input,date:'2020-01-06'},1);
    if(event==='pagehide')events.dispatchEvent(new Event('pagehide'));
    if(event==='failure')q.workers.at(-1).onerror(Error('unavailable'));
    if(event==='expiry')await new Promise(resolve=>setTimeout(resolve,5));
    q.drain();await run;
    assert.equal(towerJob.status.value,event==='failure'?'failed':'idle');
    assert.equal(towerJob.report.value,null);
    assert.equal(store.size,0);
    released();
  }
  towerJob.bind(input,1);
  const stale=towerJob.start();q.drain();
  towerJob.bind(input,2); // same roster, new import before async cache publication
  const fresh=towerJob.start();q.drain();await Promise.all([stale,fresh]);
  assert.equal(JSON.parse(store.get(cacheKey)).key,await cacheId(input,2));
  released();
});
