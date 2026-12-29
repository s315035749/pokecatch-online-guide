import assert from 'node:assert/strict';
import test from 'node:test';
import {route} from './box-underground-path.mjs';
import {example,nodeSolver} from './box-underground-example.mjs';
import {freshDay,conditions,sections,commitWave,afterVisit,tripMembers} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {capacity,requestContext} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {dispatchNotes} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {pickBox,parseBox,boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';

test('temporary assignments use anonymous own offsets and never reserve an idle draft',()=>{
  const save={mons:[{id:149,uid:'guest',level:95,lent:{from:'friend'}},
    ...[248,94,212].map((id,i)=>({id,level:90,uid:'own'+i,shiny:true}))],road:['own0','guest'],
    under:{extra:1},eventTeams:{'raid:kanto':['own1'],'under:0':['own0'],'under:1':['guest','own0']}};
  const original=structuredClone(save),text=JSON.stringify(pickBox(save));
  assert.doesNotMatch(text,/guest|friend|own[0-9]|uid/);
  const box=parseBox(text),trip={slot:0,start:0,order:['7:2','7:0','7:1'],changes:[]};
  assert.deepEqual(dispatchNotes(box,trip,0,0),{road:true,raid:false,drafts:[2]});
  assert.deepEqual(dispatchNotes(box,trip,1,0),{road:false,raid:true,drafts:[]});
  for(const patch of [{protected:true},{conditional:true},{start:20}])assert.deepEqual(dispatchNotes(box,{...trip,...patch},0,0),{});
  assert.deepEqual(tripMembers(box,trip),tripMembers({mons:boxMembers(box)},trip));
  assert.deepEqual(tripMembers(box,trip).map(m=>m.id),[212,248,94]);
  const scope=requestContext({mode:'underground',revision:7,box,context:{simulation:true},target:{themes:['dark','flooded']}});
  assert.equal(capacity(scope).available,3);
  assert.deepEqual(save,original);
  box.underground.assignments.road=[3];
  assert.throws(()=>parseBox(JSON.stringify(box)),/Invalid Box/);
  delete box.underground.assignments;
  assert.deepEqual(dispatchNotes(box,trip,0,0),{});
});

test('dispatch slots show complete final bans and only accepted restores, including on a recorded trip',()=>{
  const box={mons:[
    {id:1,level:100,ban:['tackle','vine-whip'],source:'daycare'},
    {id:4,level:100,ban:['scratch']},
    {id:7,level:100,ban:['tackle']}
  ]};
  const trip={order:['5:2','5:0','5:1'],changes:[
    {key:'5:0',restore:['tackle']},{key:'5:2',disable:['bite']}
  ],proposed:[{key:'5:1',restore:['scratch']}]};
  const original=structuredClone(box);
  for(const protectedTrip of [false,true]){
    const members=tripMembers(box,{...trip,protected:protectedTrip});
    assert.deepEqual(members.map(m=>m.id),[7,1,4]);
    assert.equal(members[1].source,'daycare');
    assert.deepEqual(members.map(m=>m.ban),[['bite','tackle'],['vine-whip'],['scratch']]);
    assert.deepEqual(members.map(m=>m.restore),[[],['tackle'],[]]);
  }
  const restored=tripMembers(box,{...trip,changes:trip.proposed});
  assert.deepEqual(restored[2].ban,[]);
  assert.deepEqual(restored[2].restore,['scratch']);
  assert.deepEqual(box,original);
});

test('a solver-approved Origin Pulse restore leaves the other imported bans on Primal Kyogre',async t=>{
  const q=example(3,1);
  q.box.underground.best=1;
  [73821,1,4].forEach((id,i)=>Object.assign(q.box.mons[i],{id,level:i?10:100,rank:i?0:5,shiny:false}));
  q.box.shinyDex=[];
  const kyogre=q.box.mons[0];
  kyogre.ban=moveOptions(kyogre).filter(k=>k!=='ancient-power');
  q.target.themes=['volcanic'];
  const solver=nodeSolver();
  t.after(()=>solver.close());
  const report=await solver.start(q).result;
  for(const {trips} of [report.income,report.easy]){
    const members=tripMembers(q.box,trips[0]);
    const m=members.find(m=>m.id===73821);
    assert.deepEqual(m.restore,['origin-pulse']);
    assert.deepEqual(m.ban,kyogre.ban.filter(k=>k!=='origin-pulse').sort());
    assert(members.filter(a=>a!==m).every(a=>!a.ban.length&&!a.restore.length));
  }
});

function configure(q){
  const form=freshDay(q.box);
  form.unlocked=true;
  form.themes=[...q.target.themes];
  return form;
}
test('fresh day uses unlocked starts, visible bays and maxima, never the send log',()=>{
  for(const slots of [1,2,3,4]){
    const q=example(30,slots);
    Object.assign(q.box.underground,{sent:9,used:{},remaining:0});
    const form=freshDay(q.box);
    assert.equal(conditions(form,q.box).target,null);
    form.unlocked=true;
    assert.equal(conditions(form,q.box).target,null);
    form.themes=q.target.themes.slice();
    const {target}=conditions(form,q.box);
    assert.equal(target.maxTrips,[0,8,9,10,10][slots]);
    assert.deepEqual(target.starts,[1,25,50,75]);
    if(slots>1){
      form.themes[1]=form.themes[0];
      assert.equal(conditions(form,q.box).target,null);
    }
  }
});
test('legacy imports require location, start and capacity, reserve unavailable individuals',()=>{
  const q=example(9,1);
  delete q.box.underground;delete q.box.linkTo;
  q.box.mons[0].source='under';q.box.mons[1].source='daycare';q.box.factoryIndices=[2];
  const f=configure(q);
  for(const [k,v] of [['slots',1],['highest',25],['link','other']]){
    assert.equal(conditions(f,q.box).target,null);
    f[k]=v;
  }
  const scope=()=>requestContext({...q,...conditions(f,q.box),mode:'underground'});
  assert.equal(capacity(scope()).available,6);
  f.returned=true;f.released=true;
  assert.equal(capacity(scope()).available,8);
  f.link='sinnoh';
  assert.equal(capacity(scope()).possible,false);
});
test('no future, unobserved or protected cave may be labelled dispatchable',()=>{
  const trip={slot:0,theme:'dark',start:0};
  const plan={trips:[trip,{...trip,conditional:true},{...trip,slot:1},{...trip,start:4},{...trip,protected:true}]};
  const s=sections(plan,['dark'],0);
  assert.deepEqual(s.current,[trip]);assert.equal(s.later.length,3);assert.equal(s.protected.length,1);
  assert.equal(commitWave(plan,['dark'],4,0).trips.length,2);
});
test('a forecast collection cannot release a late bay without confirmation',()=>{
  const trips=[0,1].map(slot=>({slot,start:0,end:70,claim:75,protected:true}));
  const previous=afterVisit({now:0,revision:4,trips},[0],85);
  const forecast={trips:previous.trips.map(t=>({...t,claim:85}))};
  const kept=commitWave(forecast,['dark','flooded'],4,85,previous);
  assert.deepEqual(kept.trips.filter(t=>t.claim>85).map(t=>t.slot),[1]);
  const returned=afterVisit(kept,[1],92);
  assert.deepEqual(returned.trips.map(t=>t.claim),[85,92]);
});
test('real solver retains a sent batch when one bay changes, protects both sets of three',async t=>{
  const solver=nodeSolver();t.after(()=>solver.close());
  const q=example(12,2),f=configure(q);
  const run=()=>solver.start(JSON.parse(JSON.stringify({...q,...conditions(f,q.box)}))).result;
  const r=await run();
  assert.equal(r.status,'partial');assert.equal(r.lootVerified,false);
  const a=commitWave(r.easy,f.themes,q.revision,0);
  assert.equal(a.trips.length,2);
  assert.equal(afterVisit(a,[],90),null);
  f.themes[0]='ancient';
  f.resume=afterVisit(a,[0],45);
  assert(f.resume.trips.find(t=>t.slot===1).claim>45);
  const next=await run();
  assert.equal(next.status,'partial');
  for(const plan of [next.income,next.easy]){
    const s=sections(plan,f.themes,45);
    assert.deepEqual(s.protected.map(t=>t.order),a.trips.map(t=>t.order));
    assert.deepEqual(s.protected.map(t=>t.meanFloor),a.trips.map(t=>t.meanFloor));
    assert.ok(plan.trips.every(t=>t.meanFloor>=t.fromFloor-1 && t.trials===100));
    assert.equal(new Set(route(plan).flatMap(t=>t.order)).size,3*plan.dayCount);
    assert(s.current.every(t=>t.slot===0&&t.theme==='ancient'));
    assert(plan.trips.filter(t=>!t.protected&&t.slot===1).every(t=>t.conditional));
  }
  f.resume.revision+=1;
  assert.equal((await run()).reason,'INVALID_PREFIX');
});
test('single bay and partial two-bay inventory give feasible plans and explicit shortfalls',async t=>{
  const solver=nodeSolver();t.after(()=>solver.close());
  for(const [size,slots,trips,short] of [[3,1,1,21],[6,2,2,21],[24,2,8,3]]){
    const q=example(size,slots);
    const r=await solver.start({...q,...conditions(configure(q),q.box)}).result;
    assert.equal(r.pool.shortfall,short);
    assert.equal(r.easy.count,trips);assert.equal(r.income.count,trips);
    assert(!('difference' in r));
    assert(r.easy.visits<=r.income.visits);
    for(const p of [r.income,r.easy])assert.equal(p.visits,p.returns.length);
    for(const plan of [r.income,r.easy]){
      assert.equal(plan.returns.at(-1),plan.minutes);
      assert(!plan.returns.includes(0));
      assert(plan.trips.every(t=>Math.abs(t.eq-t.shards-t.geodeEq)<1e-8));
    }
  }
});
