import assert from 'node:assert/strict';
import test from 'node:test';
import {example} from './box-underground-example.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';

// Synthetic terminal floors create ties between many guests using the same
// owners. Exercise roster admission and verification without combat workers.
test('a capped quick guest shortlist can verify at most one extra day of owner groups',async t=>{
  const q=example(36,4);
  q.context={simulation:true,snapshot:'new-day',borrowTier:4};
  q.windowMinutes=1440;
  q.box.underground.best=180;
  q.night=false;
  const bonus={flooded:12,volcanic:28,dark:10,ancient:7,galleries:13,crystal:9};
  const verified=new Set();
  const key=(theme,start,ids)=>JSON.stringify([theme,start,ids]);
  const factory=()=>({
    terminate(){},
    postMessage(msg){
      const {team,target,fromFloor,seed,runs:n}=msg.input;
      const guest=team.some(m=>m.source==='loan');
      const stage=fromFloor-1+(guest?95:5)+bonus[target];
      if(seed===23001&&n===100)verified.add(key(target,fromFloor,team.map(m=>m.id)));
      const result={seed,n,counts:{[stage]:n},exits:0,turns:0,damage:0,wins:0};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  });
  factory.device={hardwareConcurrency:1};
  const solver=createUndergroundSolver({workerFactory:factory});
  t.after(()=>solver.dispose());
  const result=await solver.start(q).result;
  const {limited,finalists,jointFinalists,ownedAdded,ownerChallengers}=result.coverage;
  assert(limited);
  assert.equal(jointFinalists,10);
  assert(ownedAdded>0);assert.equal(finalists,jointFinalists+ownedAdded);
  assert(ownerChallengers>0&&ownerChallengers<=10);
  for(const plan of [result.income,result.easy]){
    assert.equal(plan.count,10);
    assert.equal(new Set(plan.trips.flatMap(t=>t.order)).size,30);
    for(const trip of plan.trips){
      const ids=trip.order.map(k=>k.startsWith('loan:')?trip.loan.id:q.box.mons[Number(k.split(':')[1])].id);
      assert(verified.has(key(trip.theme,trip.fromFloor,ids)));
    }
  }
  assert.equal((await solver.start(q).result).computed,0);
  const own=await solver.start({...q,context:{...q.context,borrowTier:undefined}}).result;
  assert.equal(own.coverage.ownerChallengers,undefined);
  assert.equal(own.income.count,10);
  assert(result.income.eq>own.income.eq);
  assert(!('fallback' in result.borrow));
});
