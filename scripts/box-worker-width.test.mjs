import assert from 'node:assert/strict';
import test from 'node:test';
import {poolLimit} from '../docs/.vitepress/theme/utils/boxTeam/blockPool.mjs';
import {createRecommendationClient} from '../docs/.vitepress/theme/utils/boxTeam/recommendationClient.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {createUndergroundSamples} from '../docs/.vitepress/theme/utils/undergroundBoxSamples.mjs';
import {ranges} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {sample} from './box-team-fixtures.mjs';

const device={hardwareConcurrency:24,deviceMemory:32};
const widths=['auto',1,2,4,6,8];
test('automatic stays conservative and manual width respects device limits',()=>{
  assert.deepEqual(widths.map(width=>poolLimit(width,device)),[2,1,2,4,6,8]);
  for(const limited of [{},{...device,hardwareConcurrency:4},{...device,deviceMemory:4},
    {hardwareConcurrency:24},{...device,connection:{saveData:true}}]){
    assert.ok(widths.every(width=>poolLimit(width,limited)===1));
  }
  assert.equal(poolLimit(8,{...device,userAgentData:{mobile:true}}),2);
  assert.equal(poolLimit(8,{...device,mobile:true}),2);
  assert.equal(poolLimit(8,{...device,hardwareConcurrency:12}),6);
  assert.equal(poolLimit(8,{...device,deviceMemory:8}),3);
  assert.equal(poolLimit(32,device),8);
});

function manual(){
  const pending=[],live=new Set(),messages=[],page=new EventTarget();
  function factory(){
    const w={terminate(){live.delete(w);},postMessage(msg){
      messages.push(msg);
      pending.push((bad=false)=>{
        const {seed,runs:n}=msg.input;
        const result={seed,n,counts:{[seed%20+1]:n},exits:0,turns:n,damage:0,wins:0};
        w.onmessage({data:bad?{...msg,error:'INVALID_SAMPLE'}:{...msg,result}});
      });
    }};
    live.add(w);return w;
  }
  Object.assign(factory,{limit:8,device,page});
  return {pending,live,messages,page,factory,flush(){while(pending.length)pending.pop()();}};
}
const parts=ranges('deep','screen',{screen:13001});
const inputs=Array.from({length:3},(_,i)=>({mode:'underground',target:'dark',fromFloor:1,team:[{key:'7:'+i}]}));
test('completion order, duplicate replies, phase counters, hidden drain, warm resize and prefixes',async t=>{
  const h=manual(),p=createUndergroundSamples(h.factory);t.after(()=>p.dispose());
  const progress=[],run=p.scan(7,[...inputs,inputs[0]],parts,e=>progress.push(e));
  assert.equal(h.live.size,8);const old=h.pending.shift();old();old();
  assert.equal(progress.length,1);
  h.page.hidden=true;h.page.dispatchEvent(new Event('visibilitychange'));
  for(let i=0;i<7;i++)h.pending.pop()();
  assert.equal(h.live.size,1);assert.equal(h.pending.length,1);
  h.pending.pop()();assert.equal(h.pending.length,1);
  h.page.hidden=false;h.page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(h.live.size,8);h.flush();
  const data=await run;
  assert.deepEqual([data.peak,data.computed,data.reused],[8,300,100]);
  assert.deepEqual(data.stats[0],data.stats[3]);assert.equal(data.stats[0].n,100);
  assert.equal(h.messages.length,30);
  assert.ok(progress.every((e,i)=>e.done===(i+1)*10));
  for(const input of inputs){const panel=p.panel(input,parts[0]);
    assert.deepEqual(parts.map((_,i)=>panel.get(i).seed),parts.map(p=>p.seed));}
  h.factory.limit=1;const warm=await p.scan(7,inputs,parts.slice(0,3),()=>{});
  assert.deepEqual([warm.computed,warm.reused,h.live.size],[0,90,1]);
  h.factory.limit=6;const next=p.scan(7,[{...inputs[0],night:true}],parts,()=>{});
  assert.equal(h.pending.length,6);h.flush();assert.equal((await next).peak,6);
});

test('a refused nested Worker keeps just the owner for the entire scan',async t=>{
  const h=manual();let attempts=0;
  const denied=Object.assign(()=>{attempts++;throw Error('unavailable');},{device,limit:8,fallback:h.factory});
  const p=createUndergroundSamples(denied);t.after(()=>p.dispose());
  const progress=[],run=p.scan(7,inputs,parts,e=>progress.push(e));
  assert.equal(h.pending.length,1);h.flush();
  const r=await run;
  assert.deepEqual([r.peak,r.computed,attempts],[1,300,1]);
  assert.ok(progress.every(e=>e.limit===1));
});

test('cancelled and failed scans never publish incomplete seed panels, late blocks cannot fill a retry',async t=>{
  const h=manual(),p=createUndergroundSamples(h.factory);t.after(()=>p.dispose());
  const run=()=>p.scan(7,inputs,parts,()=>{});
  const a=run();h.pending.pop()();p.release();assert.equal(h.live.size,0);
  assert.equal((await a).status,'cancelled');
  const stale=h.pending.splice(0);const b=run();stale.forEach(f=>f());h.pending.pop()(true);
  assert.equal((await b).reason,'INVALID_SAMPLE');h.flush();
  assert.equal(p.panel(inputs[0],parts[0]).size(),0);
  const c=run();h.flush();assert.equal((await c).computed,300);
});

test('width is a scheduling option, with the same owner across changes and no edits to the request',async t=>{
  const calls=[];let owners=0;
  const c=createRecommendationClient({device,workerFactory(){owners++;return {terminate(){},postMessage(msg){
    calls.push(msg);queueMicrotask(()=>this.onmessage({data:{id:msg.id,result:{status:'complete'}}}));
  }};}});t.after(()=>c.dispose());
  const q=sample('underground'),before=structuredClone(q);
  for(const n of widths)await c.start(q,()=>{},n).result;
  assert.deepEqual(calls.map(x=>x.limit),widths);assert.equal(owners,1);assert.deepEqual(q,before);
  assert.ok(calls.every(m=>m.request===q));
});

test('same ranked plans with loans and full replay samples across widths and reversed arrival',async t=>{
  const q=sample('underground');q.box.mons.length=3;q.box.underground={slots:1,best:1,extra:0};
  q.target={themes:['dark'],starts:[1]};q.context={simulation:true,borrowTier:0};
  let first;
  for(const limit of [1,8]){
    // Real combat is serial. Only the replies are buffered and delivered
    // in reverse order to exercise both logical scheduler widths.
    const pending=[],received=[];
    let sent=0;
    const workerFactory=Object.assign(()=>({terminate(){},postMessage(data){
      const result=simulateBatch(data.input),id=sent++;
      pending.push(()=>{received.push(id);this.onmessage({data:{...data,result}});});
      if(pending.length===1)setImmediate(()=>pending.splice(0).reverse().forEach(reply=>reply()));
    }}),{device,limit});
    const solver=createRecommendationSolver('underground',{workerFactory});t.after(()=>solver.dispose());
    const events=[];
    const r=await solver.start(q,p=>events.push(p)).result;
    assert.equal(r.status,'partial');assert(r.borrow.search.shortlisted>=3);
    assert.equal(events.filter(e=>e.phase==='borrow').length,1);
    assert.equal(events.at(-1).phase,'finalize');
    assert.equal(received.length,sent);
    assert.equal(received.some((id,i)=>i>0&&id<received[i-1]),limit===8);
    for(const mode of ['income','easy']){
      const trip=r[mode].trips[0];
      assert.equal(r.borrow[mode].used,1);assert(trip.loan&&trip.order.some(k=>k.startsWith('loan:')));
      assert.equal(Object.values(trip.terminal).reduce((a,b)=>a+b),100);
    }
    // The observed worker peak is expected to change. Check it explicitly,
    // then compare every other field, including the complete timing samples.
    const {peak,...coverage}=r.coverage;
    assert.equal(peak,limit);
    const ranked={...r,coverage};
    first??=ranked;assert.deepEqual(ranked,first);workerFactory.limit=2;
    const warm=await solver.start(q).result;assert.ok(warm.cached);assert.equal(warm.computed,0);
    assert.deepEqual(warm.income,r.income);assert.deepEqual(warm.easy,r.easy);
  }
});
