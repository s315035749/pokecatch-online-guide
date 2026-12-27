import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {compareBorrow} from '../docs/.vitepress/theme/utils/undergroundBoxBorrow.mjs';
import {requestContext} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';

// The two disjoint trios can leave together. Only the first trio has a
// contested cave. Run normal recognition, move checks, pricing and packing.
function runScenario(t,profile){
  const q=example(6,4);
  q.box.underground.best=1;q.night=false;q.windowMinutes=1440;
  const seen=[];
  const solver=createUndergroundSolver({workerFactory:()=>({
    terminate(){},postMessage(message){
      const {team,target,seed,runs:n}=message.input;
      const group=team.map(m=>Number(m.key.split(':')[1])).sort().join();
      const lead=group==='0,1,2';
      const counts=lead?profile(target,seed,n):{[group==='3,4,5'&&target==='ancient'?120:1]:n};
      if(lead)seen.push({target,seed,n});
      const result={seed,n,counts,wins:0,turns:0,damage:0,exits:0};
      queueMicrotask(()=>this.onmessage({data:{...message,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  return {run:(quality,extra={})=>solver.start({...q,quality,...extra}).result,seen};
}
function check(r,cave,trials){
  for(const plan of [r.income,r.easy]){
    assert.equal(plan.count,2);assert.equal(plan.visits,1);
    assert.deepEqual(plan.trips.map(t=>t.theme).sort(),['ancient',cave]);
    assert(plan.trips.every(t=>t.trials===trials));
    assert.equal(new Set(plan.trips.flatMap(t=>t.order)).size,6);
  }
}

test('only a contested screen gets extra blocks, and promotion still needs the full verification panel',async t=>{
  for(const final of [190,1]){
    const {run,seen}=runScenario(t,(cave,seed,n)=>{
      if(cave==='volcanic')return {160:n};
      if(cave!=='flooded')return {1:n};
      if(seed===13001)return {100:5,190:5};
      return {[seed>=23001?final:190]:n};
    });
    const result=await run('quick');
    assert(result.coverage.contested<result.coverage.screened);
    assert(seen.some(v=>v.target==='flooded'&&v.seed===13021));
    assert(!seen.some(v=>v.target==='dark'&&v.seed===13021));
    assert(seen.some(v=>v.target==='flooded'&&v.seed===23001&&v.n===100));
    check(result,final===190?'flooded':'volcanic',100);
    assert.equal((await run('quick')).computed,0);
    const limited=await run('quick',{budget:{maxCandidates:6}});
    assert.equal(limited.coverage?.contested,undefined);
  }
});

test('cold standard and deep recover a displaced quick roster on their own verification seeds',async t=>{
  const counts=(cave,seed,n)=>{
    if(cave==='volcanic')return {160:n};
    if(cave==='flooded'&&(seed===13001||seed>=23001))return {200:n};
    return {1:n};
  };
  for(const [quality,trials] of [['standard',1000],['deep',10000]]){
    const {run}=runScenario(t,counts);
    const cold=await run(quality);
    assert(cold.coverage.challengeVerified>0);
    check(cold,'flooded',trials);
    const warm=runScenario(t,counts);
    await warm.run('quick');
    const up=await warm.run(quality);
    assert.deepEqual(up.income,cold.income);
    assert.deepEqual(up.easy,cold.easy);
  }
});

test('retain original loan nomination gaps, compare with the stronger current owned plan',async()=>{
  const q=example(6,4);
  const scope=requestContext({...q,mode:'underground',night:false});
  const trips=[{order:scope.stock.members.slice(0,3).map(m=>m.key),theme:'flooded'}];
  const plan={trips,eq:100,shards:100,geodeEq:0,visits:1,count:1,minutes:50};
  const current={...plan,eq:120,shards:120};
  const seedPlans={income:plan,easy:plan},baseline={income:current,easy:current,status:'partial',computed:0,reused:0};
  const middle={...plan,eq:110,shards:110,trips:[{...trips[0],loan:{owner:'one',key:'1'}}]};
  let calls=0;
  const result=await compareBorrow({scope,initial:{trips:[],used:new Set(),bays:[]},context:q.context,
    templates:loanPool().filter(m=>m.id===149),tier:4,quality:'quick',baseline,seedPlans,
    job:{},progress(){},solve:async(_,h)=>{
      calls++;assert.equal(h.baseline,seedPlans);
      return {income:middle,easy:middle,status:'partial',computed:1,reused:0};
    }});
  assert.equal(calls,1);
  assert.equal(result.income,current);assert.equal(result.easy,current);
  assert.equal(result.borrow.income.used,0);
  assert.equal(result.borrow.fallback.income.eq,120);
});
