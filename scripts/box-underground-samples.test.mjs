import assert from 'node:assert/strict';
import test from 'node:test';
import {example} from './box-underground-example.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {createUndergroundSamples} from '../docs/.vitepress/theme/utils/undergroundBoxSamples.mjs';
import {ranges} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {requestContext,orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const seeds={screen:13001,verify:23001};
const blocks=quality=>Object.fromEntries(['screen','verify'].map(k=>[k,ranges(quality,k,seeds)]));
function formation(){
  const q=example(3,1);
  const scope=requestContext({...q,mode:'underground'});
  return orderedTeam(scope,{order:scope.stock.members.map(m=>m.key)});
}
function mock(record){
  return ()=>({terminate(){},postMessage(msg){
    const {seed,runs:n,fromFloor}=msg.input;
    record(msg.input);
    const result={seed,n,counts:{[fromFloor+seed%7]:n},exits:0,turns:n,damage:0,wins:0};
    queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
  }});
}

test('over 8192 shortlist blocks and 2048 worker blocks survive rescans within bounded team caches',async t=>{
  const posted=[],cache=createUndergroundSamples(mock(q=>posted.push(q.seed)));
  t.after(()=>cache.dispose());
  const c=formation(),parts=blocks('deep');
  const teams=Array.from({length:868},(_,i)=>{
    const baseline=c.baseline.map((m,j)=>j?m:{...m,key:'1:'+i});
    return {...c,baseline,team:baseline};
  });
  function scan(){
    let misses=0;
    for(const {condition,team} of teams){
      const panel=cache.panel({...condition,team},parts.screen[0]);
      for(const {seed,runs:n} of parts.screen.slice(panel.size())){
        panel.append({seed,n,counts:{2:n},exits:0,turns:n,damage:0,wins:0});misses++;
      }
    }
    return misses;
  }
  assert.equal(scan(),8680);
  const a=await cache.finalists(1,teams.slice(0,31),parts,()=>{});
  assert.deepEqual([a.computed,a.reused,posted.length],[310000,3100,3100]);
  assert.equal(scan(),0);
  const events=[];
  const b=await cache.finalists(1,teams.slice(1,32),parts,p=>events.push(p));
  assert.deepEqual([b.computed,b.reused,posted.length],[10000,303100,3200]);
  assert.deepEqual(a.plans.slice(1),b.plans.slice(0,-1));
  assert.equal(events[0].phase,'screen');assert.equal(events.at(-1).phase,'verify');
  assert(events.every((p,i)=>p.total===313100&&p.done===p.computed+p.reused&&(!i||p.done>events[i-1].done)));
  assert.equal(events.at(-1).done,313100);
  const hit=await cache.finalists(1,teams.slice(1,32),parts,p=>events.push(p));
  assert.equal(hit.computed,0);assert.deepEqual(hit.plans,b.plans);
  assert.equal(events.at(-1).reused,313100);
  for(const [first,limit] of [[parts.screen[0],2304],[parts.verify[0],128]]){
    const q={...c.condition,team:c.team};
    cache.panel(q,first).append({seed:first.seed});
    for(let i=0;i<limit;i++)cache.panel({...q,team:[{...q.team[0],key:'extra:'+i},...q.team.slice(1)]},first);
    assert.equal(cache.panel(q,first).size(),0);
  }
});

test('complete deep totals survive block eviction but never cross a seed change or clear',async t=>{
  const calls=[],samples=createUndergroundSamples(mock(q=>calls.push(q.seed)));
  t.after(()=>samples.dispose());
  const c=formation(),input={...c.condition,team:c.team},deep=blocks('deep');
  const cold=await samples.finalists(1,[c],deep,()=>{});
  const {baseline}=cold.plans[0];
  assert.equal(cold.computed,10100);
  for(const [first,limit] of [[deep.verify[0],128],[deep.screen[0],2304]]){
    for(let i=0;i<limit;i++)samples.panel({...input,target:String(i)},first);
    assert.equal(samples.panel(input,first).size(),0);
  }
  const warm=await samples.scan(1,[input],deep.verify,()=>{});
  assert.equal(warm.computed,0);assert.equal(warm.reused,10000);
  assert.deepEqual(warm.stats,[baseline]);
  warm.stats[0].counts={};
  const again=await samples.finalists(1,[c],deep,()=>{});
  assert.equal(again.reused,10100);assert.deepEqual(again.plans,cold.plans);
  assert.equal(calls.length,110);
  const changed=ranges('deep','verify',{verify:33001});
  assert.equal((await samples.scan(1,[input],changed,()=>{})).computed,10000);
  samples.clear();
  assert.equal((await samples.finalists(2,[c],deep,()=>{})).computed,10100);
});

test('a large new shortlist cannot evict the previous objective’s verified totals',async t=>{
  const samples=createUndergroundSamples(mock(()=>{}));
  t.after(()=>samples.dispose());
  const c=formation(),input={...c.condition,team:c.team},deep=blocks('deep');
  const before=await samples.scan(1,[input],deep.verify,()=>{});
  for(let i=0;i<128;i++)samples.panel({...input,target:String(i)},deep.verify[0]);
  assert.equal(samples.panel(input,deep.verify[0]).size(),0);
  // Fill more than the former combined summary limit, with distinct screen inputs.
  for(let i=0;i<25;i++){
    const rows=Array.from({length:250},(_,j)=>({...input,target:String(250*i+j)}));
    await samples.scan(1,rows,deep.screen.slice(0,2),()=>{});
  }
  const after=await samples.scan(1,[input],deep.verify,()=>{});
  assert.equal(after.computed,0);
  assert.equal(after.reused,10000);
  assert.deepEqual(after.stats,before.stats);
});

test('quality upgrades extend only the missing seed suffix and downgrades take exact prefixes',async t=>{
  const posted=[],cache=createUndergroundSamples(mock(q=>posted.push(q.seed)));
  t.after(()=>cache.dispose());
  const c=formation(),run=quality=>cache.finalists(1,[c],blocks(quality),()=>{});
  const quick=await run('quick'),standard=await run('standard'),deep=await run('deep');
  assert.deepEqual([quick.computed,standard.computed,deep.computed],[110,920,9070]);
  assert.equal(new Set(posted).size,110);assert.equal(posted.length,110);
  assert.equal(deep.plans[0].baseline.n,10000);
  assert.deepEqual((await run('standard')).plans,standard.plans);
  assert.deepEqual((await run('quick')).plans,quick.plans);
  const edited={...c,team:c.team.map((m,i)=>i?m:{...m,ban:['different']}),changes:[{key:c.team[0].key}]};
  const paired=await cache.finalists(1,[edited],blocks('quick'),()=>{});
  assert.equal(paired.computed,110);assert.equal(paired.reused,110);
  assert.deepEqual(paired.plans[0].baseline,quick.plans[0].baseline);
  assert.equal(paired.plans[0].adjusted.n,100);
});

test('reuse the actual prefix after eviction on both promotion and demotion',async t=>{
  const posted=[],cache=createUndergroundSamples(mock(q=>posted.push(q.seed)));
  t.after(()=>cache.dispose());
  const c=formation(),run=quality=>cache.finalists(1,[c],blocks(quality),()=>{});
  const evict=()=>{
    for(const [first,limit] of [[blocks('quick').screen[0],2304],[blocks('quick').verify[0],128]]){
      for(let i=0;i<limit;i++)cache.panel({...c.condition,target:String(i)},first);
      assert.equal(cache.panel({...c.condition,team:c.team},first).size(),0);
    }
  };
  const standard=await run('standard');
  evict();
  const deep=await run('deep');
  assert.deepEqual([deep.computed,deep.reused],[9070,1030]);
  evict();
  const back=await run('standard');
  assert.equal(back.computed,0);assert.deepEqual(back.plans,standard.plans);
  assert.deepEqual((await run('deep')).plans,deep.plans);
  assert.equal(posted.length,110);
  assert.equal(new Set(posted).size,110);
});

test('sample identity includes final order, actual member state, cave, start, time and seed',t=>{
  const cache=createUndergroundSamples();t.after(()=>cache.dispose());
  const {condition,team}=formation(),q={...condition,team},first=blocks('quick').screen[0];
  cache.panel(q,first).append({seed:first.seed});
  assert.equal(cache.panel(structuredClone(q),first).size(),1);
  for(const change of [{night:!q.night},{fromFloor:25},{target:'dark'},{team:team.toReversed()},
    ...[{id:149},{shiny:!team[0].shiny},{shinyBonus:99},{level:2},{rank:5},{up:{atk:7},h:'spa'},
      {key:'loan:12:A:1'},{ban:['different']}].map(fields=>({team:[{...team[0],...fields},...team.slice(1)]}))]){
    assert.equal(cache.panel({...q,...change},first).size(),0);
  }
  assert.equal(cache.panel(q,{...first,seed:first.seed+1}).size(),0);
  cache.clear();assert.equal(cache.panel(q,first).size(),0);
});

test('cancel an in-flight final block, re-import and ignore the late worker reply',async t=>{
  const q=example(3,1);q.target.starts=[1];q.context.borrowTier=0;
  const loan=loanPool().find(m=>m.id===149&&!m.shiny);
  let release,started;
  const pending=new Promise(resolve=>{started=resolve;});
  let stopped=0;
  const solver=createUndergroundSolver({loanPool:()=>[loan],workerFactory:()=>({
    terminate(){stopped++;},postMessage(msg){
      const finish=()=>this.onmessage({data:{...msg,result:simulateBatch(msg.input)}});
      if(!release){release=finish;started();}else queueMicrotask(finish);
    }
  })});
  t.after(()=>solver.dispose());
  const job=solver.start(q);await pending;job.cancel();
  assert.equal((await job.result).status,'cancelled');assert.equal(stopped,1);
  q.revision++;q.box.mons[0].level++;
  const next=solver.start(q);release();
  const result=await next.result;assert(!result.cached);assert(result.computed>0);
  assert.equal(result.revision,q.revision);assert(result.borrow.search.shortlisted>0);assert(!('fallback' in result.borrow));
  solver.clear();assert.deepEqual(await solver.start(q).result,result);
});
