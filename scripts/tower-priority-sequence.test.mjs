import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {watch} from 'vue';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {towerJob} from '../docs/.vitepress/theme/utils/towerPriorityJob.js';
import {algorithm,cacheId,cacheKey,cachedResult,saveResult,settings,towerWeek} from '../docs/.vitepress/theme/utils/towerPrioritySession.mjs';
import {candidates,solveTower,towerExecutor,train} from '../docs/.vitepress/theme/utils/towerPriority.mjs';
import {createTowerTrials} from '../docs/.vitepress/theme/utils/towerPriorityTrials.mjs';
import {towerMembers} from '../docs/.vitepress/theme/utils/towerPriorityRules.mjs';
import {runTowerPool} from '../docs/.vitepress/theme/utils/towerPriorityPool.mjs';
import {towerRoster,towerOrder} from '../docs/.vitepress/theme/utils/winStats.mjs';

const mon=(id,change={})=>({id,rank:0,level:45,shiny:false,source:'box',away:false,h:'',up:{},ban:[],taste:'',shinyBonus:0,...change});
const query=(team,steps)=>({team,date:'2026-12-21',autoSwitch:false,settings,...steps&&{steps}});
const teamOf=n=>Array.from({length:n},(_,i)=>mon(i+1));
const trained=team=>team.flatMap((m,i)=>m.rank===5?[i]:[]);
const slots=rows=>rows.map(r=>r.slot);
const make=score=>({team,date,autoSwitch})=>(seed,n,slot,partial)=>{
  const selected=trained(team);
  assert(!selected.includes(slot));
  const ids=slot===-1?selected:[...selected,slot].sort((a,b)=>a-b);
  if(n>10)partial?.(10);
  return Array.from({length:n},(_,i)=>score(ids,seed,i,{team,date,autoSwitch}));
};
function solve(input,score){
  const records=[],progress=[];
  const result=solveTower(input,v=>progress.push(v),v=>records.push(v),undefined,make(score));
  return {result,records,progress};
}
const device={hardwareConcurrency:16,deviceMemory:16};
function queue(score){
  const pending=[],workers=[];
  function factory(){
    let execute;
    const w={postMessage(message){
      const {id,input,task}=structuredClone(message);
      if(input){assert(!execute);execute=towerExecutor(input,make(score));}
      pending.push(()=>{
        const send=data=>w.onmessage({data:{...data,id}});
        const value=execute(task,done=>send({done}));
        send({value:structuredClone(value)});
      });
    },terminate(){w.closed=true;}};
    workers.push(w);
    return w;
  }
  function drain(until=()=>false){while(pending.length&&!until())pending.pop()();}
  return {workers,factory,drain};
}
async function parallel(input,score,limit){
  const q=queue(score),records=[],progress=[];
  const job=runTowerPool(input,{limit,device,workerFactory:q.factory,record:r=>records.push(r),notify:p=>progress.push(p)});
  q.drain();
  const result=await job.result;
  assert(q.workers.every(w=>w.closed));
  return {result,records,progress,width:q.workers.length};
}

const primal=[mon(73831,{ban:['earthquake']}),mon(73831,{shiny:true,shinyBonus:10,source:'under'}),mon(383)];
const primalScore=ids=>({'':10,0:20,1:30,2:15,'1,2':36})[ids.join(',')];
test('shiny Primal Groudon removes its redundant twin while base Groudon remains a separate option',async()=>{
  const saved=structuredClone(primal);
  assert.deepEqual(slots(candidates(primal).groups),[0,1,2]);
  assert.deepEqual(slots(solve(query(primal),primalScore).result.picks),[1,0,2]);
  const step2=primal.with(1,train(primal[1]));
  assert.deepEqual(slots(candidates(step2).groups),[2]);
  const expected=solve(query(primal,5),primalScore);
  assert.deepEqual(slots(expected.result.steps),[1,2]);
  assert.deepEqual(expected.result.steps.map(r=>[r.base,r.mean,r.delta/r.runs]),[[10,30,20],[30,36,6]]);
  assert.equal(expected.result.stop,'exhausted');
  const roster=expected.records.find(r=>r.phase==='roster'&&r.step===2);
  assert.deepEqual(roster.skip.unchanged,[0]);assert.deepEqual(roster.skip.maxed,[1]);
  for(const limit of [1,2,8]){
    const actual=await parallel(query(primal,5),primalScore,limit);
    assert.deepEqual(actual.result,expected.result);assert.deepEqual(actual.records,expected.records);
  }
  assert.deepEqual(primal,saved);
});

// A fresh screen must admit the original last-place candidate at step 2.
const late=ids=>100+ids.reduce((sum,id)=>sum+(id===79?(ids.includes(0)?95:-1):80-id),0);
test('all unselected candidates return to screening, five steps are exactly the ten-step prefix on every lane count',async()=>{
  const team=teamOf(80),saved=structuredClone(team);
  const five=solve(query(team,5),late),ten=solve(query(team,10),late);
  assert.deepEqual(slots(ten.result.steps),[0,79,1,2,3,4,5,6,7,8]);
  assert.deepEqual(five.result.steps,ten.result.steps.slice(0,5));
  assert.deepEqual(five.records,ten.records.filter(r=>r.step<=5));
  assert.equal(ten.records.filter(r=>r.step===2&&r.phase==='screen'&&r.slot>=0).length,79);
  assert(!ten.records.some(r=>r.step===1&&r.phase==='final'&&r.slot===79));
  assert(ten.records.some(r=>r.step===2&&r.phase==='final'&&r.slot===79));
  for(const limit of [1,2,6]){
    const actual=await parallel(query(team,10),late,limit);
    assert.equal(actual.width,limit);
    assert.deepEqual(actual.records,ten.records);assert.deepEqual(actual.result,ten.result);
    assert.deepEqual([...new Set(actual.progress.map(p=>p.step))],[1,2,3,4,5,6,7,8,9,10]);
    assert(actual.progress.every(p=>p.limit===10&&p.done<=p.total));
    assert(actual.progress.filter(p=>p.step>1).every(p=>p.base===100));
  }
  assert.deepEqual(team,saved);
});

test('each paired gain uses its own seed panel, even across a 500 to 100 transition',()=>{
  const score=(ids,seed)=>{
    const table=seed===settings.confirm.seed?{'':15,0:50,1:45,2:16}:{'':10,0:30,1:30,2:11,'0,1':32,'0,2':37,'0,1,2':37};
    return table[ids.join(',')];
  };
  const {result,records}=solve(query(teamOf(3),5),score);
  assert.deepEqual(result.steps.map(p=>[p.slot,p.base,p.mean,p.delta/p.runs,p.runs,p.seed]),[
    [0,15,50,35,500,settings.confirm.seed],[2,30,37,7,100,settings.seed]]);
  assert.equal(result.stop,'no-gain');assert(!('cumulative' in result));
  assert(records.some(r=>r.step===2&&r.phase==='base'&&r.reused));
});

test('retests reuse only matching samples and reject unstable remaining gains',()=>{
  const score=(ids,seed,i)=>{
    const offset=seed===settings.confirm.seed?50:0;
    if(ids.length===3)return 30+offset+(i===0?1:0);
    return [10,20,30][ids.length]+offset;
  };
  const {result,records}=solve(query(teamOf(3),10),score);
  assert.deepEqual(slots(result.steps),[0,1]);assert.equal(result.stop,'unstable');
  assert.deepEqual(result.steps.map(p=>p.runs),[500,500]);
  const checks=records.filter(r=>r.phase==='confirm'&&r.slot===undefined);
  assert.deepEqual(checks.map(r=>[r.step,!!r.reused,r.floors[0]]),[[1,false,60],[2,true,70],[3,true,80]]);
});

test('locked F1 unlocks once without a fabricated gain, while an entered zero remains a real baseline',()=>{
  const low=[mon(25,{level:1}),mon(6,{level:39})];
  const {result,records}=solve(query(low,5),ids=>{assert(ids.length);return ids.length===1?0:4;});
  assert.equal(result.entered,false);assert.equal(result.base,null);
  assert.deepEqual(result.steps.map(p=>[p.base,p.mean,p.delta]),[[null,0,null],[0,4,400]]);
  assert.equal(result.stop,'exhausted');
  assert(records.some(r=>r.step===1&&r.phase==='base'&&r.floors===null&&r.n===0));
  const blocked=solve(query([mon(90125)],10),()=>assert.fail()).result;
  assert.deepEqual(blocked.steps,[]);assert.equal(blocked.stop,'blocked');
  const zero=solve(query([mon(10)],5),ids=>ids.length*2).result;
  assert.equal(zero.entered,true);assert.equal(zero.base,0);assert.equal(zero.steps[0].delta,200);
  const short=solve(query([train(mon(6))],5),()=>3).result;
  assert.equal(short.base,3);assert.equal(short.stop,'exhausted');assert.deepEqual(short.steps,[]);
});

test('lane catch-up rebuilds reserves, level bands, forms and bans while keeping one weekly fixture',()=>{
  const team=[mon(64601,{level:90}),mon(64602,{shiny:true,shinyBonus:10}),mon(25,{level:40}),
    mon(9,{level:60,ban:['water-gun']}),mon(49301,{level:70}),mon(49302)];
  const before=structuredClone(team),input=query(team,5);
  let expected,climbs=0;
  const execute=towerExecutor(input,(current,onTrial,{reuse})=>createTowerTrials(current,onTrial,{
    reuse,build:m=>m,climb(){climbs++;return ()=>null;},
    battle(model){
      assert.deepEqual(model.condition.team,expected);
      const owned=towerMembers(expected);
      assert.deepEqual(model.allies,owned);
      assert.equal(model.condition.date,input.date);assert.equal(model.tower.autoSwitch,false);
      const rebuilt=towerRoster(owned,1);
      for(const row of rebuilt.eligible)if(row.forms)row.forms=row.forms.map(id=>({...owned[row.index],id}));
      for(const floor of [1,2,28])assert.deepEqual([...towerOrder(model.tower,floor)],[...towerOrder(rebuilt,floor)]);
      return {stage:1};
    }
  }));
  for(const [selected,slot] of [[[],1],[[1],5],[[1,5,3],2],[[1,5,3],-1]]){
    expected=team.map((m,i)=>selected.includes(i)||slot===i?train(m):m);
    assert.deepEqual(execute({phase:'final',selected,slot,seed:settings.seed,n:1}),[1]);
  }
  assert.equal(climbs,1);assert.deepEqual(team,before);
});

function browser(t){
  const events=new EventTarget(),store=new Map(),q=queue(late);
  const globals={window:events,navigator:device,Worker:q.factory,
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}};
  for(const [key,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
  }
  t.after(()=>{towerJob.bind(null);towerJob.stepCount.value=0;towerJob.workerLimit.value='auto';});
  return {events,store,q};
}

test('a current single cache survives both sequence modes, each checks its own key and completed steps',async t=>{
  const {store}=browser(t),team=teamOf(12),requests=[undefined,5,10].map(n=>query(team,n));
  const keys=await Promise.all(requests.map(r=>cacheId(r,7)));
  assert.equal(new Set(keys).size,3);
  assert.equal(keys[0],createHash('sha256').update(JSON.stringify([algorithm,7,requests[0]])).digest('hex'));
  const results=requests.map(input=>solve(input,late).result);
  const old=JSON.stringify({key:keys[0],result:results[0]});
  store.set(cacheKey,old);
  for(const i of [1,2])saveResult(keys[i],results[i]);
  assert.equal(store.size,3);assert.equal(store.get(cacheKey),old);
  for(const [i,input] of requests.entries()){
    assert.deepEqual(cachedResult(keys[i],input),results[i]);
    assert.equal(cachedResult(keys[(i+1)%3],input),null);
    assert.equal(cachedResult(await cacheId(input,8),input),null);
    assert.equal(cachedResult(await cacheId({...input,date:'2026-12-28'},7),input),null);
  }
  const five=results[1];
  for(const steps of [five.steps.slice(1),five.steps.with(1,five.steps[0]),five.steps.with(2,{...five.steps[2],seed:0})]){
    saveResult(keys[1],{...five,steps});assert.equal(cachedResult(keys[1],requests[1]),null);
  }
  for(const team of [[mon(25,{level:1})],[mon(90125)],[mon(25)]]){
    const input=query(team,10),key=await cacheId(input,1),result=solve(input,late).result;
    saveResult(key,result);assert.deepEqual(cachedResult(key,input),result);
  }
});

test('rebind hides the old mode synchronously, then restores exactly the requested result',async t=>{
  const {q}=browser(t),team=teamOf(12);
  const inputs=[undefined,5,10].map(n=>({...query(team,n),date:towerWeek()}));
  const reports=[];
  for(const input of inputs){
    towerJob.bind(input,1);assert.equal(towerJob.report.value,null);
    const run=towerJob.start();q.drain();await run;
    assert.equal(towerJob.status.value,'done');reports.push(towerJob.report.value);
  }
  const count=q.workers.length;
  for(const i of [1,0,2]){
    towerJob.bind(inputs[i],1);assert.equal(towerJob.report.value,null);
    const loaded=await new Promise(resolve=>watch(towerJob.report,resolve,{once:true}));
    assert.deepEqual(loaded,reports[i]);
  }
  assert.equal(q.workers.length,count);
});

test('cancellation, Box changes, UTC rollover and failures at step two discard the entire sequence',async t=>{
  const {events,q,store}=browser(t),input={...query(teamOf(12),10),date:towerWeek()};
  towerJob.stepCount.value=10;towerJob.workerLimit.value=4;
  for(const reason of ['cancel','import','week','failure']){
    towerJob.bind(input,3);
    const run=towerJob.start();
    q.drain(()=>towerJob.progress.value?.step===2&&towerJob.progress.value.phase==='final');
    assert.equal(towerJob.progress.value.step,2);
    towerJob.bind(structuredClone(input),3);
    assert.equal(towerJob.status.value,'running');assert.equal(towerJob.stepCount.value,10);
    if(reason==='cancel')towerJob.stop('cancelled');
    if(reason==='import')events.dispatchEvent(new Event(boxKey));
    if(reason==='week')towerJob.bind({...input,date:'2020-01-06'},3);
    if(reason==='failure')q.workers.at(-1).onerror(Error('lost worker'));
    q.drain();await run;
    assert.equal(towerJob.status.value,reason==='failure'?'failed':reason==='cancel'?'cancelled':'idle');
    assert.equal(towerJob.report.value,null);assert.equal(towerJob.progress.value,null);
    assert(q.workers.every(w=>w.closed));assert.equal(store.size,0);
  }
});
