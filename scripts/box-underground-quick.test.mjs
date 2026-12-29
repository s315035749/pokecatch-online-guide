import assert from 'node:assert/strict';
import test from 'node:test';
import {route} from './box-underground-path.mjs';
import {example} from './box-underground-example.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';

// Synthetic terminal floors create ties between many guests using the same
// owners. Exercise roster admission and verification without combat workers.
test('quick verification is bounded by the owner reservations and themes, independent of path count',async t=>{
  const q=example(36,4);
  q.context={simulation:true,snapshot:'new-day',borrowTier:4};
  q.windowMinutes=1440;
  q.box.underground.best=180;
  q.night=false;
  const bonus={flooded:12,volcanic:28,dark:10,ancient:7,galleries:13,crystal:9,lush:10,industrial:5,frozen:4,ossuary:2,hideout:9,meteor:3};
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
  const {limited,finalists,guestFinalists,packs}=result.coverage;
  assert(limited);assert.deepEqual(packs,[10]);
  assert.equal(guestFinalists,10*12);assert.equal(finalists,2*10*12);
  for(const plan of [result.income,result.easy]){
    assert.equal(plan.count,10);
    assert.equal(new Set(route(plan).flatMap(t=>t.order)).size,30);
    for(const layer of plan.branches.byWave??[plan.branches.nodes])for(const node of Object.values(layer))for(const trip of node.trips){
      const ids=trip.order.map(k=>k.startsWith('loan:')?trip.loan.id:q.box.mons[Number(k.split(':')[1])].id);
      assert(verified.has(key(trip.theme,trip.fromFloor,ids)));
    }
  }
  assert.equal((await solver.start(q).result).computed,0);
  const own=await solver.start({...q,context:{...q.context,borrowTier:undefined}}).result;
  assert.equal(own.coverage.guestFinalists,0);
  assert.equal(own.income.count,10);
  assert(result.income.eq>own.income.eq);
  assert(!('fallback' in result.borrow));
});
