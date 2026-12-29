import test from 'node:test';
import {route} from './box-underground-path.mjs';
import assert from 'node:assert/strict';
import {nodeSolver} from './box-underground-example.mjs';
import {friendsInput} from './box-underground-friends.mjs';
import {capacity,orderedTeam,requestContext,validateDay} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {candidateRows} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';
import {themes} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import {afterVisit,commitWave,dispatchNotes,dispatchPreview,tripMembers} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';

// Reproduce the picker with only the clicked members. No substitute can
// fill the third position after the UI automatically removes a duplicate.
function selection(own,guest,shiny=false,size=2,slots=3){
  const q=friendsInput(size,slots),ids=[own,94,130,212,445];
  q.mode='underground';q.box.shinyDex=[];q.box.underground.best=100;
  q.target={themes:['flooded','ancient','dark'].slice(0,slots),starts:[1]};
  q.box.mons=ids.slice(0,size).map(id=>({id,level:99,rank:5,shiny:false,source:'box',away:false,up:{},h:'',ban:[]}));
  q.loans=[{...q.loans[0],id:guest,rank:5,shiny}];
  return q;
}
function solverFor(t){const solver=nodeSolver();t.after(()=>solver.close());return q=>solver.start(q).result;}
const guestKey='loan:12:A:A1',order=['12:0','12:1',guestKey];
function replayOrder(q,trip,seed){
  const request=boxTripRequest(q.box,trip,{night:q.night,seed});
  const replay=simulate(request);
  assert.equal(replay.n,trip.trials);assert.equal(replay.exits,trip.exits);
  assert(Math.abs(replay.depth.mean-trip.meanFloor)<1e-9);
  return request.team.map(m=>m.id);
}
const blocked=[
  [72481,72481,false,'MEGA_LIMIT'],[72481,72481,true,'MEGA_LIMIT'],
  [70941,72481,false,'MEGA_LIMIT'],[248,248,false,'DUPLICATE_FAMILY']
];

test('the picker replaces a conflicting copy in either order before any candidate can be scored',()=>{
  for(const [own,guest,shiny,reason] of blocked){
    const q=selection(own,guest,shiny),s=requestContext(q);
    for(const keys of [order,order.toReversed()])assert.equal(orderedTeam(s,{order:keys}).reason,reason);
    const preview=dispatchPreview(s.stock,q);
    assert.equal(preview.issue,'groups');assert.equal(preview.tripUpperBound,0);
    for(const quality of ['quick','standard','deep']){
      const draft=candidateRows([...s.stock.members,...s.loans],1,[1],q.target.themes,quality);
      assert.equal(draft.coverage.legalTrios,0);assert.equal(draft.rows.length,0);assert(draft.provedEmpty);
    }
  }
});

test('neither daily objective suggests a replaced member or reuses a cached legal colour',async t=>{
  const run=solverFor(t),q=selection(248,248,true),s=requestContext(q);
  assert.equal(dispatchPreview(s.stock,q).issue,null);
  const r=await run(q);
  for(const plan of [r.income,r.easy]){
    assert.equal(plan.count,1);
    const [trip]=plan.trips,team=tripMembers(q.box,trip);
    assert.deepEqual(team.map(m=>m.key),trip.order);
    assert.deepEqual(replayOrder(q,trip,r.seeds.verify),team.map(m=>m.id));
    assert.deepEqual(team.filter(m=>m.id===248).map(m=>m.shiny).sort(),[false,true]);
    assert.equal(trip.fb,.15);assert.equal(trip.experienceKeys.length,2);
    assert.equal(validateDay(s,plan.trips).status,'partial');
  }
  assert.equal((await run(q)).cached,true);
  for(const [own,guest,shiny] of blocked.toReversed()){
    const result=await run(selection(own,guest,shiny));
    assert.equal(result.status,'impossible');assert.equal(result.reason,'NO_LEGAL_TEAM');
    assert(!result.income&&!result.easy);
  }
});

test('a previously suggested illegal pair cannot be resumed or opened for simulation',async t=>{
  const run=solverFor(t),q=selection(72481,72481);
  const trip={order,changes:[],loan:q.loans[0],theme:q.target.themes[0],fromFloor:1,slot:0,wave:0,
    start:0,end:15,claim:15,eq:10,geodeEq:0,shards:10,geodes:[0,0,0,0,0],trials:100};
  const resume={revision:q.revision,now:0,trips:[trip]};
  assert.throws(()=>boxTripRequest(q.box,trip,{night:false,seed:23001}),/MEGA_LIMIT/);
  for(const useLoans of [true,false]){
    const result=await run({...q,resume,context:{...q.context,useLoans}});
    assert.equal(result.reason,'INVALID_PREFIX');
  }
});

test('owned and borrowed #72481 can leave together in different visible bays. Both stay reserved',async t=>{
  const run=solverFor(t),q=selection(72481,72481,false,5),s=requestContext(q);
  assert.equal(capacity(s).tripUpperBound,2);
  const clicked=[['12:0','12:1','12:2'],['12:3','12:4',guestKey]];
  const original=validateDay(s,clicked.map((order,slot)=>({order,slot,wave:0,theme:q.target.themes[slot]})));
  assert.equal(original.status,'partial');assert.deepEqual(original.teams.map(t=>t.order),clicked);
  const r=await run(q);
  for(const plan of [r.income,r.easy]){
    assert.equal(plan.count,2);assert.equal(plan.visits,1);
    assert.equal(validateDay(s,plan.trips).status,'partial');
    assert.equal(new Set(plan.trips.map(t=>t.slot)).size,2);
    assert.equal(new Set(plan.trips.flatMap(t=>t.order)).size,6);
    for(const trip of plan.trips){
      assert.equal(trip.start,0);assert.equal(q.target.themes[trip.slot],trip.theme);
      const team=tripMembers(q.box,trip),mega=team.filter(m=>m.id===72481);
      assert.equal(mega.length,1);assert.equal(mega[0].source,trip.loan?'loan':'box');
      assert.deepEqual(replayOrder(q,trip,r.seeds.verify),team.map(m=>m.id));
    }
    assert.equal(plan.trips.find(t=>t.loan).fb,.15);
  }
  const prefix=commitWave(r.easy,q.target.themes,q.revision,0),[a,b]=prefix.trips;
  const partial=afterVisit(prefix,[a.slot],Math.ceil(a.end));
  assert.equal((await run({...q,resume:partial})).reason,'WAIT_FOR_WAVE_OR_CAVES');
  const resume=afterVisit(prefix,[a.slot,b.slot],Math.ceil(a.claim));
  const closed=await run({...q,resume,context:{...q.context,useLoans:false}});
  assert.equal(closed.borrowing.held,1);assert.equal(closed.borrowing.eligible,0);
  assert.equal(closed.pool.tripUpperBound,2);assert.equal(closed.pool.shortfall,24);
  for(const plan of [closed.income,closed.easy]){
    assert.deepEqual(plan.trips.map(t=>t.order),prefix.trips.map(t=>t.order));
    assert(plan.trips.every(t=>t.protected));
  }
});

test('two bays can launch a guest beside a busy owned Mega without using a second loan',async t=>{
  const run=solverFor(t),q=selection(72481,72481,false,5,2);
  // Record a real dispatch with two members still in the Factory, then simulate the remaining day.
  const own=await run({...q,context:{...q.context,simulation:false,unlocked:true,useLoans:false,inCandy:['12:3','12:4']}});
  const resume=commitWave(own.easy,q.target.themes,q.revision,0),[sent]=resume.trips;
  assert(sent.order.includes('12:0'));
  q.loans.push({...q.loans[0],id:130,key:'A2'});
  const s=requestContext(q);
  assert.equal(orderedTeam(s,{order:['12:3',guestKey,'loan:12:A:A2']}).reason,'LOAN_LIMIT');
  const active=await run({...q,resume,loans:q.loans.slice(0,1)});
  assert.equal(active.pool.tripUpperBound,2);assert.equal(active.pool.shortfall,21);
  assert.equal(active.easy.visits,1);
  const [kept,sibling]=active.easy.trips;
  assert.deepEqual(kept.order,sent.order);assert(kept.protected);
  assert.notEqual(sibling.slot,sent.slot);assert.equal(sibling.start,0);
  assert(sibling.order.includes(guestKey));assert.equal(sibling.fb,.15);
  const assignments={road:[0],raid:[1],drafts:[[0],[0]]};
  const box={...q.box,underground:{...q.box.underground,assignments}};
  const index=tripMembers(box,sibling).find(m=>m.source==='loan').index;
  assert.deepEqual(dispatchNotes(box,sibling,index,0),{});
  assert.equal((await run({...q,resume,context:{...q.context,useLoans:false}})).easy.count,1);
});

test('one and two bays fill eight and nine trips with two distinct loans, only the opening is known',async t=>{
  const run=solverFor(t);
  for(const [slots,limit] of [[1,8],[2,9]]){
    const q={...friendsInput(3*limit-2,slots),mode:'underground'};
    for(const m of [...q.box.mons,...q.loans])Object.assign(m,{level:12,rank:0});
    q.target.starts=[1];
    const s=requestContext(q),r=await run(q);
    assert.equal(r.status,'complete');assert.equal(r.forecast,'refresh-branches');
    assert.equal(r.pool.tripUpperBound,limit);assert.equal(r.pool.shortfall,0);
    for(const plan of [r.income,r.easy]){
      const trips=route(plan);
      assert.equal(plan.count,limit);assert.equal(new Set(trips.flatMap(t=>t.order)).size,3*limit);
      assert.equal(trips.filter(t=>t.loan).length,2);
      assert.equal(plan.trips.length,plan.sizes[0]);
      assert.equal(validateDay({...s,target:{...s.target,themes}},trips).status,'ready');
    }
  }
});
