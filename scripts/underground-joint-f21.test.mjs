import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {supportsLoot} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {collectionsBefore,goalModel,normalizeGoal} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {goalFromMask,rewards} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';

test('only the checked .341 tables are eligible for the new payout profile',()=>{
  const combat={version:'0.6.341',build:'2211e63b0a',sha256:'69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2'};
  const data={...combat,underground:{starts:[1,25,50,75,100,150],guard:10}};
  assert(supportsLoot(data,combat));
  assert(!supportsLoot(data,{...combat,sha256:combat.sha256.slice(0,-1)+'3'}));
  assert(!supportsLoot({...data,build:'e2057e16bb'},combat));
});

test('midnight is exclusive and a separate pickup does not advance the next wave',()=>{
  const trips=[
    {protected:true,end:10,claim:10,terminal:true,eq:1},
    {protected:true,end:20,claim:35,eq:2}, // older dispatch, no histogram
    {protected:true,end:21,claim:35,terminal:true,eq:4},
    {end:35,claim:35,terminal:true,eq:8},
    {end:45,claim:45,terminal:true,eq:16}
  ];
  const goalTotals={scores:[0],byTrip:[1,4,8,16].map(n=>({scores:[n],candy:n/2}))};
  const result=collectionsBefore({trips,goalTotals},10,35);
  assert.equal(result.total,3);
  assert.deepEqual(result.scheduled,{scores:[0],count:0,candy:0});
  assert.deepEqual(result.prompt,{scores:[4],count:1,candy:2});
  const next=collectionsBefore({trips,goalTotals},10,36);
  assert.deepEqual(next.prompt,next.scheduled);assert.equal(next.prompt.count,2);
  const classic=collectionsBefore({trips},10,35);
  assert.equal(classic.total,4);assert.deepEqual(classic.prompt.scores,[6]);
  assert.deepEqual(classic.scheduled.scores,[0]);
});

test('both entrances price the same guest and owner ledger for every nonempty mask',()=>{
  for(let mask=1;mask<64;mask++){
    const goal=normalizeGoal(goalFromMask(mask)),model=goalModel(goal,{});
    const stats={counts:{150:25,220:75},n:100};
    const raw=model.quote(({scores})=>scores[0]??0);
    const trips=[0,.15].map(fb=>({...raw.withBonus(fb)(150,stats),fb,fromFloor:150,
      terminal:stats.counts,trials:stats.n}));
    const total=k=>trips.reduce((n,t)=>n+t[k],0);
    const {goalTotals:x}=model.price({trips,shards:total('shards'),geodeEq:total('geodeEq')},'check');
    assert.deepEqual(trips[0].geodes,trips[1].geodes);
    const lines=rewards(goal,{shards:total('shards'),geodes:trips[0].geodes.map(n=>n*2),candy:x.candy});
    assert.deepEqual(lines.map(t=>t.n),[...x.scores,...(goal.candy?[x.candy]:[])]);
    if(x.gems){
      const bought=x.gems.exchange.flatMap((q,i)=>q?[i]:[]);
      const tier=goal.stones.length===5?undefined:goal.stones.findLast(i=>i<4);
      assert.deepEqual(bought,tier===undefined?[]:[tier]);
      assert.equal(x.gems.recycled[4],0);
    }
  }
});

test('owned-first cache, loan nomination, goal switches and move replay agree in either search order',async t=>{
  const guest=loanPool().find(m=>m.id===149&&m.shiny);
  assert(Object.keys(guest.up).length);
  const device={hardwareConcurrency:1};
  const workerFactory=()=>({terminate(){},postMessage(msg){
    const {runs:n,seed,team,fromFloor:f}=msg.input;
    const first=team.some(m=>m.id===149)?300:100;
    const stage=f===1?first:Math.max(f,first-1);
    const result={seed,n,counts:{[stage]:n},wins:0,turns:0,damage:0,exits:0};
    queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
  }});
  workerFactory.device=device;
  const solver=createUndergroundSolver({workerFactory,loanPool:()=>[guest]});
  t.after(()=>solver.dispose());
  const q=example(4,4);q.context={simulation:true};q.night=false;q.windowMinutes=1440;
  q.box.underground.best=150;
  const run=(tier,goal)=>solver.start({...q,context:{...q.context,borrowTier:tier,goal}}).result;
  const own=await run(undefined);
  const before=await run(4);
  assert.equal(before.income.count,2);
  assert.deepEqual(before.borrow.fallback.income,own.income);
  assert.equal(new Set(before.income.trips.map(t=>t.loan.owner)).size,2);
  const mixed=await run(4,{stones:[3,4],candy:true});
  assert(!mixed.cached);assert.equal(mixed.income.count,2);
  for(const trip of mixed.income.trips){
    const data=boxTripRequest(q.box,trip,{seed:mixed.seeds.verify,night:false});
    const m=data.team.find(m=>m.id===149);
    assert.deepEqual(m.up,guest.up);assert.equal(m.h,guest.h);
    assert.equal(trip.fb,.15);assert.equal(trip.trials,100);
  }
  const again=await run(4,goalFromMask(31));
  assert(again.cached);assert.deepEqual(again.income,before.income);
  solver.clear();
  const cold=await run(4);
  assert.deepEqual(cold.income,before.income);
  assert.deepEqual((await run(undefined)).income,own.income);
});
