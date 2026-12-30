import assert from 'node:assert/strict';
import test from 'node:test';
import {example} from './box-underground-example.mjs';
import {playRequest,dispatch,claim,checkLog,refreshChoices,currentPlans,currentWave,restoreLog,visible} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import {dispatchKey,matchesVisits} from '../docs/.vitepress/theme/utils/undergroundBranchView.mjs';
function fixture(){
  const q=example(30,4);
  q.mode='underground';q.context={simulation:true,snapshot:'new-day',goal:{stones:[],candy:true}};
  Object.assign(q.target,{slots:4,maxTrips:10,starts:[1]});
  return q;
}
const trip=(slot=0)=>({slot,theme:['flooded','volcanic','dark','ancient'][slot],order:[0,1,2].map(i=>'12:'+(i+slot*3)),fromFloor:1,bans:[[],[],[]],minutes:10,eq:20});

test('partial send, remount, observed pair of new caves and a goal change retain the same paid prefix',()=>{
  const q=fixture(),input=playRequest(q,null);
  assert.equal(input.dynamic.mode,'income');
  const pending=dispatch(input,null,[trip(0),trip(2)],480);
  assert.equal('box' in pending,false);assert.deepEqual(pending.draws,['','volcanic','','ancient']);
  assert.equal(playRequest(q,pending).target,null);
  assert.equal(refreshChoices(pending).length,8);
  const restored=JSON.parse(JSON.stringify(pending));
  restored.draws=['lush','volcanic','meteor','ancient'];
  assert.throws(()=>claim(q,restored,479),/TIME_REVERSED/);
  const log=claim(q,restored,495.25);
  q.context.goal={stones:[4],candy:true};q.undergroundFocus='stones';
  const next=playRequest(q,log);
  assert.deepEqual(next.target.themes,restored.draws);assert.deepEqual(next.context.goal,q.context.goal);
  assert.deepEqual(next.resume.trips.map(t=>[t.order,t.start,t.claim]),[trip(0),trip(2)].map(t=>[t.order,480,495.25]));
  assert.throws(()=>dispatch(next,log,[{...trip(),theme:'lush'}],496),/REUSED_TODAY/);
  const second=dispatch(next,log,[trip(1)],496);
  assert.deepEqual(visible(second),restored.draws);assert.deepEqual(second.draws,['lush','','meteor','ancient']);
  for(const quality of ['quick','standard','deep']){
    const request={...q,quality};
    assert.equal(playRequest(request,null).dynamic.mode,'income');
    assert.equal(playRequest(request,pending).target,null);
    assert.deepEqual(playRequest(request,log),{...next,quality});
  }
});

test('reject illegal redraws, other imports and malformed dispatches',()=>{
  const q=fixture(),pending=dispatch(q,null,[trip()],480);
  assert.equal(checkLog(pending,12),undefined);
  assert.equal(checkLog(pending,13),'INVALID_PREFIX');
  assert.equal(checkLog({...pending,draws:null},12),'INVALID_PREFIX');
  for(const draws of [['flooded','volcanic','dark','ancient'],['lush','dark','volcanic','ancient'],['lush','lush','dark','ancient']]){
    assert.throws(()=>claim(q,{...pending,draws},490),/INVALID_REFRESH/);
  }
});

test('a relative plan never reads wall time, but an explicit legacy expiry still applies',t=>{
  const q=fixture();
  const clock=t.mock.method(Date,'now',()=>100);
  const pending=dispatch(playRequest(q,null),null,[trip()]);
  pending.draws=['lush','volcanic','dark','ancient'];
  const paid=claim(q,pending);
  assert.equal(playRequest(q,paid).resume.now,10);
  assert.equal(clock.mock.callCount(),0);
  q.context.undergroundExpires=100;
  assert.throws(()=>playRequest(q,null),/DAY_EXPIRED/);
  assert.equal(clock.mock.callCount(),1);
});

test('a day starts at zero, counts simultaneous trips once and ignores real dates and delays',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2030-03-30T22:59:58Z')});
  const q=fixture(),first=playRequest(q,null);
  assert.equal(first.resume.now,0);
  assert.equal(first.windowMinutes,1440);
  assert.ok(!('undergroundExpires' in first.context));
  const pending=dispatch(first,null,[trip(),{...trip(2),minutes:18.25}]);
  assert.equal(pending.history[0].start,0);
  t.mock.timers.tick(86400000*2);
  assert.deepEqual(playRequest(q,null),first);
  pending.draws=['lush','volcanic','meteor','ancient'];
  const paid=claim(q,pending);
  assert.equal(paid.minute,18.25);
  const next=playRequest(q,paid);
  assert.equal(next.resume.now,18.25);
  assert.equal(next.windowMinutes,1440);
  assert.ok(next.resume.trips.every(t=>t.claim===18.25));
  assert.throws(()=>dispatch(next,paid,[{...trip(1),minutes:1440-18.25}]),/DAY_EXPIRED/);
  assert.throws(()=>dispatch(next,paid,[{...trip(1),minutes:1440-18.25-.1/60000}]),/DAY_EXPIRED/);
  const late=dispatch(next,paid,[{...trip(1),minutes:1440-18.25-1/60000}]);
  assert.equal(late.history.at(-1).start,18.25);
  late.draws[1]='frozen';
  assert.ok(Math.abs(claim(next,late).minute-(1440-1/60000))<1e-8);
});

test('a partial dispatch stores only its sample-wise wave duration, not the battle panel',()=>{
  const q=fixture(),input=playRequest(q,null);
  const timed=(slot,a,b)=>({...trip(slot),trials:2,minutes:(a+b)/2,
    clock:Float64Array.of(a*60000*1024,b*60000*1024)});
  // The two dispatch ordinals permute the same two samples oppositely.
  const rows=currentWave({trips:[timed(2,1,9),timed(0,1,9)]},0);
  assert.equal(rows[0].claim,9);
  const both=dispatch(input,null,rows);
  assert.equal(both.history[0].duration,9);
  assert.equal('clock' in both.history[0].trips[0],false);
  const partial=dispatch(input,null,[rows[0]]);
  partial.draws[0]='lush';
  assert.equal(claim(q,partial).minute,5);
});

test('old wall-time saves retain the teams, draws and occupied members on a relative timeline',()=>{
  const q=fixture(),p=dispatch(q,null,[trip()],480);
  p.draws[0]='lush';
  const log=claim(q,p,500),pending=dispatch(playRequest(q,log),log,[trip(1)],560);
  const saved=restoreLog({...pending,expires:100});
  assert.equal(saved.minute,10);
  assert.deepEqual(saved.history.map(w=>[w.start,w.end]),[[0,10],[10,10]]);
  assert.deepEqual(saved.draws,pending.draws);
  assert.equal(saved.pending,true);
  assert.equal(restoreLog(saved),saved);
  assert.equal(pending.minute,560);
  saved.draws[1]='frozen';
  const done=claim(q,saved);
  assert.equal(done.minute,20);
  assert.throws(()=>dispatch(playRequest(q,done),done,[{...trip(),theme:'lush'}]),/REUSED_TODAY/);
});

test('dynamic decisions and easy dispatches use different roots, paths and bay order',()=>{
  const root=[trip(2),trip(0)],easy=[0,1,2,3].map(i=>({...trip(i),clock:[60000*1024]}));
  const report={dynamic:{hist:{2233:.5,2332:.5},paths:{2233:2,2332:3},trips:root,today:{},expectedLoans:0},
    easy:{visits:3,branches:{paths:4900,nodes:{'':{trips:easy}}}}};
  const plans=currentPlans(report,fixture().target.themes);
  assert.equal(plans.income.paths,5);assert.equal(plans.income.sizes,null);
  assert.deepEqual(currentWave(plans.income,42).map(t=>[t.slot,t.start,t.claim]),[[0,42,52],[2,42,52]]);
  assert.equal(plans.easy.paths,4900);assert.equal(plans.easy.trips.length,4);
});

test('public actual times bind the exact column, bay and loan, separately from route previews',()=>{
  const wave={trips:[{slot:2,sourceKey:54,loan:{uid:'guest:friend-1'}}]},view={wave:0,waves:[wave],done:false};
  const entry={start:480,keys:dispatchKey(wave)};
  assert.ok(matchesVisits([],view));assert.ok(matchesVisits([entry],view));
  assert.ok(!matchesVisits([{...entry,keys:[[2,54,null]]}],view));
  assert.ok(!matchesVisits([entry],{...view,done:true}));
  assert.ok(matchesVisits([{...entry,end:632}],{...view,done:true}));
  assert.ok(!matchesVisits([{...entry,end:479}],{...view,done:true}));
});
