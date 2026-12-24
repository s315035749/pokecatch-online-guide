import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sample} from './box-team-fixtures.mjs';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {createWorkerPool,openScope,poolLimit} from '../docs/.vitepress/theme/utils/boxTeam/workerPool.mjs';

const device={hardwareConcurrency:12,deviceMemory:8};
function input(mode='elite'){
  const q=sample(mode,{disabled:true});
  return {...q,phase:'verify',candidates:[{order:q.order}]};
}
// Manual delivery puts a real simulateBatch result into any slot, including
// one that is stale, terminated, or already occupied by the following range.
function manual(t,options={}){
  const calls=[],alive=new Set(),events=new EventTarget(),page=new EventTarget();
  function workerFactory(){
    const w={postMessage(msg){
      const send=data=>w.onmessage({data:{...msg,...data}});
      calls.push({msg,w,send,complete:()=>send({result:simulateBatch(msg.input)})});
    },terminate(){alive.delete(w);}};
    alive.add(w);return w;
  }
  const pool=createWorkerPool({limit:3,events,page,workerFactory,device,...options});
  t.after(()=>{pool.dispose();assert.equal(alive.size,0);});
  return {...pool,calls,alive,events,page};
}
function automatic(t,options={}){
  const pool=createWorkerPool({device,...options,workerFactory:()=>({terminate(){},postMessage(msg){
    queueMicrotask(()=>this.onmessage({data:{...msg,result:simulateBatch(msg.input)}}));
  }})});
  t.after(()=>pool.dispose());
  return q=>pool.start(q).result;
}

test('out-of-order blocks, partial checkpoints and duplicate deliveries count each seed once',async t=>{
  const p=manual(t),q={...input(),quality:'standard'},log=[];
  q.candidates.push(q.candidates[0]);
  const h=p.start(q,e=>log.push(e.done));
  assert.equal(p.calls.length,3);
  const [a,b,c]=p.calls;
  for(const partial of [5,5,4,0,1.5,100,101])a.send({partial});
  b.send({partial:35});c.send({partial:10});
  c.send({jobId:0,partial:45});c.send({revision:0,partial:50});
  c.complete();c.complete();c.send({error:'LATE'});b.complete();a.complete();
  assert.deepEqual(log,[0,5,40,50,140,205,300]);
  for(let i=3;i<10;i++)p.calls[i].complete();
  const r=await h.result;
  assert.deepEqual([r.peak,r.total,r.computed,r.reused,log.at(-1),r.rows.length],[3,1000,1000,0,1000,2]);
  assert.deepEqual(p.calls.map(c=>c.msg.input.seed),Array.from({length:10},(_,i)=>23001+i*100));
  assert.deepEqual(r.rows[0],r.rows[1]);
  assert.deepEqual(r.rows[0].stats,summarize(r.rows[0].condition,p.calls.map(c=>simulateBatch(c.msg.input))));
  assert.ok(p.calls.every(c=>!c.msg.input.box));
});

test('all-open projection preserves real training. Distinct bans, order, individual, environment and seeds isolate samples',async t=>{
  const run=automatic(t),q=input(),before=structuredClone(q);
  const original=await run(q);
  assert.deepEqual(q,before);
  assert.deepEqual(original.rows[0].bans,q.order.map(()=>[]));
  const a=structuredClone(q);a.box.mons[0].ban=[];
  assert.equal((await run(a)).reused,100);
  for(const edit of [v=>v.box.mons[0].level--,v=>v.box.mons[0].rank--,v=>v.box.mons[0].shiny=false,
    v=>v.box.mons[0].up.atk=12,v=>v.box.mons[0].h='spd',v=>v.box.autoSwitch=false,
    v=>v.night=true,v=>v.candidates[0].order.reverse(),v=>v.seeds={verify:74001},
    v=>v.candidates[0].changes=[{key:'7:0',disable:['megahorn']}],
    v=>{v.box.mons.push(v.box.mons[0]);v.candidates[0].order[0]='7:13';},
    v=>{v.target.tier=2;v.context.eliteBest=1;}]){
    const v=structuredClone(q);edit(v);const r=await run(v);
    assert.equal(r.computed,100,String(edit)+' '+r.reason);
  }
  original.rows[0].stats.alive[0]=-1;
  assert.ok((await run(q)).rows[0].stats.alive[0]>=0);
  const u=input('underground');await run(u);u.box.autoSwitch=false;
  assert.equal((await run(u)).reused,100);
  u.candidates[0].fromFloor=25;assert.equal((await run(u)).computed,100);
  u.candidates[0].theme='dark';assert.equal((await run(u)).computed,100);
  const candy=input('candy');await run(candy);candy.target.date='2027-02-24';
  assert.equal((await run(candy)).computed,100);
});

test('three non-overlapping panels, bounded pilot tail, capped factory and full-depth prefix reuse',async t=>{
  const run=automatic(t),q=input();
  for(const seeds of [{screen:0},{verify:13100},{pilot:12999},{verify:2147483647},{screen:1.5}])
    assert.equal((await run({...q,seeds})).reason,'INVALID_BUDGET');
  for(const [phase,size] of [['screen',10],['verify',100]]){
    let last=0;
    for(const [quality,total] of [['quick',size],['standard',size===10?30:1000],['deep',size===10?100:10000]]){
      const r=await run({...q,phase,quality});
      assert.deepEqual([r.reused,r.computed,r.rows[0].stats.n],[last,total-last,total]);last=total;
    }
  }
  const pilot=await run({...q,phase:'pilot',pilotRuns:205});
  assert.deepEqual([pilot.rows[0].stats.first,pilot.rows[0].stats.last,pilot.computed],[3001,3205,205]);
  const c={...input('candy'),phase:'pilot',pilotRuns:12,pilotCap:120};
  const capped=await run(c),row=orderedTeam(openScope(c),c.candidates[0]);
  const parts=[43001,43005,43009].map(seed=>simulateBatch({...row.condition,team:row.team,seed,runs:4,toFloor:120}));
  assert.deepEqual(capped.rows[0].stats,summarize(row.condition,parts));
  assert.equal(capped.rows[0].capped,parts.reduce((s,b)=>s+b.wins,0));
  assert.equal((await run({...c,pilotCap:undefined})).computed,12);
  assert.equal((await run({...c,phase:'verify'})).reason,'INVALID_BUDGET');
});

test('cancelled partials cannot enter the cache, completed ranges survive a retry until reimport',async t=>{
  const p=manual(t),q=input(),old=p.start({...q,quality:'standard'});
  p.calls[0].complete();p.calls[1].send({partial:75});old.cancel();
  assert.equal((await old.result).status,'cancelled');assert.equal(p.alive.size,0);
  const r=await p.start(q).result;assert.equal(r.reused,100);
  const fresh=p.start({...q,quality:'standard'});
  const after=p.calls.length;
  old.cancel();p.calls[1].complete();p.calls[1].w.onerror();
  assert.equal(p.calls.length,after);
  p.events.dispatchEvent(new Event(boxKey));assert.equal((await fresh.result).status,'cancelled');
  const miss=p.start(q);p.calls.at(-1).complete();assert.equal((await miss.result).computed,100);
  p.release();assert.equal(p.alive.size,0);assert.equal((await p.start(q).result).reused,100);
  const next=p.start({...q,revision:8,candidates:[{order:q.order.map(k=>k.replace('7:','8:'))}]});
  p.calls.at(-1).complete();assert.equal((await next.result).computed,100);
  p.dispose();assert.throws(()=>p.start(q),/disposed/);
});

test('background drains to one slot and foreground replenishes without repeating work',async t=>{
  const p=manual(t),h=p.start({...input(),quality:'standard'});
  p.page.hidden=true;p.page.dispatchEvent(new Event('visibilitychange'));
  p.calls[0].complete();p.calls[1].complete();
  assert.equal(p.calls.length,3);assert.equal(p.alive.size,1);
  p.calls[2].complete();assert.equal(p.calls.length,4);
  p.page.hidden=false;p.page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(p.calls.length,6);assert.equal(p.alive.size,3);
  for(let i=3;i<10;i++)p.calls[i].complete();
  assert.equal((await h.result).computed,1000);assert.equal(p.calls.length,10);
});

test('device hints, unavailable threads and failure of a second thread',async t=>{
  assert.equal(poolLimit(undefined,device),2);assert.equal(poolLimit(32,device),3);
  for(const d of [{},{hardwareConcurrency:16},{...device,hardwareConcurrency:4},
    {...device,deviceMemory:4},{...device,connection:{saveData:true}}])assert.equal(poolLimit(3,d),1);
  assert.equal(poolLimit(3,{...device,hardwareConcurrency:6}),2);
  const none=manual(t,{workerFactory(){throw Error();}});
  assert.equal((await none.start(input()).result).reason,'WORKER_UNAVAILABLE');
  let calls=0;
  const one=manual(t,{workerFactory(){
    if(calls++)throw Error();
    return {terminate(){},postMessage(msg){queueMicrotask(()=>this.onmessage({data:{...msg,result:simulateBatch(msg.input)}}));}};
  }});
  const r=await one.start({...input(),phase:'screen',quality:'standard'}).result;
  assert.deepEqual([r.peak,r.computed,calls],[1,30,2]);
});

test('invalid replies, worker errors and rejected parties stop jobs without partial reports',async t=>{
  const p=manual(t),q=input();
  for(const [inject,reason] of [
    [c=>c.send({result:{seed:23002,n:100}}),'INVALID_BATCH'],
    [c=>c.send({result:{seed:23001,n:10}}),'INVALID_BATCH'],
    [c=>c.send({result:{seed:23001,n:100,counts:{0:99}}}),'INVALID_BATCH'],
    [c=>c.send({error:'INVALID_SAMPLE'}),'INVALID_SAMPLE'],[c=>c.w.onerror(),'COMPUTE_FAILED'],
    [c=>c.w.onmessageerror(),'COMPUTE_FAILED']]){
    const h=p.start({...q,quality:'standard'});inject(p.calls.at(-3));
    const r=await h.result;assert.equal(r.reason,reason);assert.equal(r.rows,undefined);assert.equal(p.alive.size,0);
  }
  for(const [args,reason] of [[{box:null},'NO_BOX'],[{mode:'tower'},'INVALID_MODE'],[{candidates:[]},'INVALID_CANDIDATES'],
    [{candidates:[{order:['7:1','7:1']}]},'DUPLICATE_INDIVIDUAL'],
    [{candidates:[{order:q.order,changes:[{key:'7:0',restore:['megahorn']}]}]},'INVALID_MOVE']])
    assert.equal((await p.start({...q,...args}).result).reason,reason);
  assert.equal((await p.start({...q,context:{}}).result).status,'pending');
  assert.equal((await p.start({...q,context:{unlocked:false}}).result).status,'locked');
});

test('LRU eviction replays only the missing range',async t=>{
  const run=automatic(t,{cacheLimit:2}),q=input();
  for(const night of [true,false,true])await run({...q,night});
  await run({...q,seeds:{verify:60001}});
  assert.equal((await run({...q,night:true})).reused,100);
  assert.equal((await run(q)).computed,100);
});
