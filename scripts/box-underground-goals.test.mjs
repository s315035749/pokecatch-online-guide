import test from 'node:test';
import {route} from './box-underground-path.mjs';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {chooseGoal,normalizeGoal,goalModel} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {tripCandy,evaluate} from '../docs/.vitepress/theme/utils/undergroundGoals.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {recommendationReport} from '../docs/.vitepress/theme/utils/boxTeam/openMoves.mjs';
import {borrowKey,reportAlgorithm} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {guestValue} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {commitWave,afterVisit} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {startSteps,advanceSteps,endSteps} from '../docs/.vitepress/theme/utils/undergroundBoxSteps.mjs';

const all={stones:[0,1,2,3,4],candy:false},mix={stones:[3,4],candy:true};
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b);
const select=(q,goal)=>({...q,context:{...q.context,goal}});
test('endpoint reuse keeps friendship, opening floor, terminal floor and objective independent',()=>{
  for(const goal of [all,mix,{stones:[],candy:true}]){
    const shared=goalModel(goal,{});
    for(const fb of [0,.03,.09,.15])for(const fromFloor of [1,50,150])for(const floor of [149,202,311]){
      const trip={fromFloor,fb};
      const row=shared.endpoint(trip,floor);
      assert.deepEqual(row,goalModel(goal,{}).endpoint(trip,floor));
      assert.equal(shared.endpoint({...trip},floor),row);
    }
  }
});

function request(size=3){
  const q=example(size,1);q.box.underground.best=150;
  q.target.starts=[1,150];q.night=false;q.mode='underground';
  q.context={snapshot:'new-day',simulation:true};q.windowMinutes=1440;
  return q;
}
// Controlled terminal distributions exercise prioritization, not battle accuracy.
function setup(t,finish=input=>input.fromFloor===1?300:298){
  const guest=loanPool().find(m=>m.id===149&&!m.shiny);
  const solver=createRecommendationSolver('underground',{loanPool:()=>[guest],workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {runs:n,seed}=msg.input,stage=finish(msg.input);
      const result={seed,n,counts:{[stage]:n},wins:0,turns:0,damage:0,exits:0};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());return (q,progress)=>solver.start(q,progress).result;
}

test('legacy and explicit all share the default only, empty and invalid tiers cannot start',async t=>{
  assert.notEqual(reportAlgorithm('underground'),'under-8');assert.notEqual(borrowKey,'borrow-friends-30-taste-1');
  assert.deepEqual(normalizeGoal(),all);
  const q=request(),run=setup(t),legacy=await run(q),full=await run(select(q,all));
  assert(full.cached);assert.deepEqual(legacy.income,full.income);assert.deepEqual(legacy.easy,full.easy);
  for(const stones of [[],[1,1],[0,5],[2,1],['0'],[-1]]){
    const r=await run(select(q,{stones,candy:false}));assert.equal(r.reason,'INVALID_GOAL');
  }
  for(const goal of [null,{},[],{stones:[0],candy:1}])assert.throws(()=>normalizeGoal(goal),/INVALID_GOAL/);
  const candy=await run(select(q,{stones:[],candy:true}));
  const supreme=await run(select(q,{stones:[4],candy:false}));
  assert(!candy.cached&&!supreme.cached);
  assert.equal(candy.income.trips[0].fromFloor,1);assert.equal(supreme.income.trips[0].fromFloor,150);
  for(const r of [candy,supreme]){
    assert.equal(r.income.trips[0].fromFloor,r.easy.trips[0].fromFloor);
    near(r.income.eq,r.income.shards+r.income.geodeEq);
    const hit=await run(select(q,r.goal));assert(hit.cached);assert.deepEqual(hit.income,r.income);
  }
  const axes=new Map();
  const both=await run(select(q,mix),p=>{if(p.axis)axes.set(p.axis.name,p.axis);});assert(!both.cached);
  assert.deepEqual([...axes.keys()],['candy','stone-4','stone-3','mixed']);
  assert(!('preferences' in both));assert.equal(both.passes.length,4);
  assert((await run(q)).cached);
});

test('one selected focus runs its real nominations once, caches only the two final cards and locks sent trips',async t=>{
  const q=example(20,4);q.mode='underground';q.windowMinutes=1440;q.target.starts=[1];
  q.context={snapshot:'new-day',simulation:true,borrowTier:1,goal:mix};
  const run=setup(t,input=>input.team.some(m=>m.source==='loan')?180:50);
  for(const [focus,axes] of Object.entries({balanced:['candy','stone-4','stone-3','mixed'],
    stones:['stone-4','stone-3'],candy:['candy']})){
    const input={...q,undergroundFocus:focus},events=[];
    const r=await run(input,e=>events.push(e));
    assert(!r.cached);assert.equal(r.status,'complete');assert.equal(r.borrow.assumedFriends,30);
    assert.deepEqual(events.filter(e=>e.phase==='profile').map(e=>e.axis.name),axes.slice(0,1));
    assert.deepEqual([...new Set(events.filter(e=>e.phase==='plan').map(e=>e.axis.name))],axes);
    assert.deepEqual(r.passes.map(p=>p.name),axes);
    assert.equal(events.filter(e=>e.phase==='borrow').length,1);
    assert.equal(events.at(-1).phase,'finalize');
    for(const e of events)for(const key of ['provisional','income','easy','draft','trips'])assert(!(key in e));
    assert(!('preferences' in r));assert(!('fallback' in r.borrow));
    for(const plan of [r.income,r.easy]){
      assert.equal(plan.count,10);
      const trips=route(plan);
      assert.equal(new Set(trips.flatMap(t=>t.order)).size,30);
      assert.equal(new Set(trips.map(t=>t.loan.owner)).size,10);
      assert(trips.every(t=>t.bans.length===3&&t.trials===100&&t.fb===.03));
      assert(plan.goalTotals.candy>0);assert.equal(plan.goalTotals.scores.length,2);
    }
    const cached=await run(input,()=>assert.fail('cache hit should not restart search'));
    assert(cached.cached);assert.equal(cached.computed,0);
    assert.deepEqual(cached.income,r.income);assert.deepEqual(cached.easy,r.easy);
    const resume=commitWave(r.income,q.target.themes,q.revision,0);
    const next=await run({...input,resume});
    assert.deepEqual(next.income.trips.slice(0,resume.trips.length).map(x=>x.order),resume.trips.map(x=>x.order));
    assert.equal(new Set(route(next.income).flatMap(t=>t.order)).size,30);
    assert.equal(next.borrow.income.held,resume.trips.length);
    assert.deepEqual(next.passes.map(p=>p.name),axes);
  }
  const small=await run(select(request(4),mix),e=>assert(!e.provisional));
  assert.equal(small.status,'partial');
});

test('real terminal histogram, starting tier, friendship and profile apply to one trip only',()=>{
  const profile={geo4:false,stone:false},model=goalModel(mix,profile);
  const stats={counts:{149:25,199:25,300:50},n:100};
  const quote=fb=>guestValue(model.quote(x=>x.candy),fb?{}:null,{bonus:fb})(150,stats);
  const own=quote(0),loan=quote(.15);
  near(loan.eq,tripCandy({start:150,...stats,profile,loan:{points:80}}).candy);
  near(loan.shards,own.shards*1.15);assert.deepEqual(loan.geodes,own.geodes);
  const trips=[own,loan].map((x,i)=>({...x,fromFloor:150,terminal:stats.counts,trials:stats.n,fb:i ? .15 : 0}));
  const plan=model.price({trips,shards:own.shards+loan.shards,geodeEq:2*own.geodeEq},'candy');
  near(plan.goalTotals.candy,own.eq+loan.eq);assert.equal(plan.goalTotals.scores[0],0);
  near(plan.goalTotals.scores[1],evaluate({...own,shards:plan.shards,geodes:own.geodes.map(v=>2*v)},mix.stones).scores[1]);
  assert(plan.goalTotals.errors[1]>0);
  const [a,b]=trips;const saved={...a,protected:true};delete saved.terminal;
  const next=model.price({...plan,trips:[saved,b]},'candy');assert.equal(next.goalTotals.excluded,1);
  assert.deepEqual(next.trips[0],saved);near(next.goalTotals.candy,loan.eq);
});

function plan(id,candy,scores,error=0,visits=2){
  return {count:2,visits,minutes:80,trips:[{theme:id,order:['a','b','c']}],
    goalTotals:{scores,candy,errors:scores.map(()=>error)}};
}
test('balanced, extremes and tied tiers use whole schedules with independent easy ranking',()=>{
  const a=plan('a',100,[6,20]),b=plan('b',60,[10,20],0,1),c=plan('c',90,[9,20]);
  for(const [focus,expected] of [['balanced',c],['stones',b],['candy',a]])
    assert.equal(chooseGoal(mix,[a,b,c,c],false,focus),expected);
  assert.equal(chooseGoal(mix,[a,b,c],true),b);
  const only={...mix,candy:false};
  assert.equal(chooseGoal(only,[plan('d',0,[9.9,30],.1),b]).trips[0].theme,'d');
  assert.equal(chooseGoal(only,[plan('d',0,[9,30],.1),b]),b);
  const tied=plan('tied',100,[7,20]);
  assert.equal(chooseGoal(mix,[a,tied],false,'candy'),tied);
  assert.equal(chooseGoal(mix,[a,plan('d',99,[6,20])],false,'stones'),a);
  const z=plan('z',0,[0,0]);assert.equal(chooseGoal(mix,[z]),z);
  const x=plan('x',10,[0,0]);assert.equal(chooseGoal(mix,[z,x]),x);
});

test('loan tiers, open moves, frozen prefix and all search depths survive goal changes',async t=>{
  const run=setup(t,input=>input.team.some(m=>m.source==='loan')?240:65),q=request(6);
  q.box.mons[0].source='daycare';q.box.mons[0].ban=moveOptions(q.box.mons[0]).slice(0,1);
  q.target.starts=[1];const original=structuredClone(q.box);
  const candy={stones:[],candy:true};const base=await run(select(q,candy));
  for(const [tier,rate] of [0,.03,.06,.10,.15].entries()){
    const query=select(q,candy);query.context.borrowTier=tier;
    const r=await run(query);assert(!r.cached);assert(r.income.goalTotals.candy>base.income.goalTotals.candy);
    assert(r.borrow.expected.income>=2);assert.equal(r.borrow.assumedFriends,30);
    const trips=route(r.income);assert.equal(new Set(trips.flatMap(x=>x.order)).size,3*trips.length);
    for(const trip of trips){
      assert.equal(trip.fb,rate);assert.equal(trip.order.filter(k=>k.startsWith('loan:')).length,1);
      assert.equal(trip.trials,100);assert.equal(trip.terminal[240],100);
    }
    near(r.income.goalTotals.candy,trips.length*tripCandy({start:1,through:240}).base*(1+rate));
    if(tier===4){
      const prefix=commitWave(r.income,q.target.themes,q.revision,0,null,{night:false,seed:r.seeds.verify});
      const resume=afterVisit(prefix,[0],Math.ceil(prefix.trips[0].claim));
      const next=await run({...select(q,mix),resume});assert.deepEqual(next.income.trips[0],resume.trips[0]);
      assert.equal(next.income.trips.filter(t=>t.loan).length,1);
      assert.equal(boxTripRequest(q.box,next.income.trips[0],null).seed,r.seeds.verify);
    }
  }
  assert.deepEqual(original,q.box);
  for(const [quality,trials] of [['quick',100],['standard',1000],['deep',10000]]){
    const r=await run({...select(request(),candy),quality});assert.equal(r.income.trips[0].trials,trials);
  }
});

test('income and fewer-return teams resolve final bans for simulation',()=>{
  const q=request(),trip={order:['12:0','12:1','12:2'],theme:'flooded',fromFloor:1,changes:[],trials:100};
  q.box.mons[0].ban=moveOptions(q.box.mons[0]).slice(0,1);assert(q.box.mons[0].ban.length);
  const report=recommendationReport(q,{income:{trips:[trip]},easy:{trips:[structuredClone(trip)]}});
  for(const result of [report.income,report.easy]){
    const t=result.trips[0];
    const link=boxTripRequest(q.box,t,{night:false,seed:23001});assert.deepEqual(link.team[0].ban,[]);
  }
});

test('no target gain cannot force a guest even if a trip could be filled',async t=>{
  const run=setup(t,()=>80);
  for(const size of [2,6]){
    const q=select(request(size),{stones:[4],candy:false});
    q.target.starts=[1];q.context.borrowTier=4;
    const result=await run(q);
    if(size===2){
      assert.equal(result.reason,'NO_BORROW_GAIN');
      assert(!result.income&&!result.easy&&!result.borrow);
      continue;
    }
    for(const mode of ['income','easy'])assert.equal(result.borrow[mode].used,0);
  }
});

test('actual solver progress closes each nomination and preserves skipped normalization',async t=>{
  const q=select(request(),mix);q.context.borrowTier=4;
  const run=setup(t,()=>30);q.target.starts=[1];
  let state=startSteps(q);
  const r=await run(q,e=>{
    state=advanceSteps(state,e);
    assert.equal(state.rows.flatMap(r=>r.steps).filter(v=>v==='running').length,
      e.stage===undefined?0:1);
  });
  assert.deepEqual(r.passes.map(p=>p.name),['candy','stone-4','stone-3']);
  const done=endSteps(state,'done');
  assert.equal(done.loans,'done');assert.equal(done.final,'done');
  assert.deepEqual(done.rows.map(r=>r.steps),[
    ['done','done','done'],['skipped','skipped','done'],['skipped','skipped','done'],Array(3).fill('skipped')
  ]);
});
