import test from 'node:test';
import {route} from './box-underground-path.mjs';
import assert from 'node:assert/strict';
import {nodeSolver} from './box-underground-example.mjs';
import {friendsInput} from './box-underground-friends.mjs';
import {boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};
import {requestContext,capacity,orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {commitWave,afterVisit,dispatchPreview,tripMembers} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {loanContext,dispatchPool,dispatchTeam,dispatchDetails,dispatchMembers} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import {friendBonus,withFriendBonus,settleFriendLoot} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {themes,checkDay} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
const loanKey=m=>'loan:12:'+m.owner+':'+m.key;
function scopeOf(q){
  const s=requestContext({...q,mode:'underground',target:{themes}});
  if(s.status!=='ready')throw new RangeError(s.reason);
  const day=loanContext(s,q.context);
  const {borrowing:info}=dispatchPool(s,{used:new Set(),trips:[]},day);
  return {s,info};
}
function solverFor(t){const s=nodeSolver();t.after(()=>s.close());return q=>s.start(q).result;}
test('item rounding consumes independent draws, special drops retain their counts',()=>{
  assert.deepEqual([0,1,14,15,39,40,79,80].map(friendBonus),[0,.03,.03,.06,.06,.10,.10,.15]);
  const raw={money:100,shards:4,items:{a:1,b:1},geodes:[1,2],fossils:[1],plates:['rock']};
  const rolls=[0,.1,.2,.1];
  assert.deepEqual(settleFriendLoot(raw,.15,()=>rolls.shift()),{...raw,money:115,shards:5,items:{a:1,b:2}});
  assert.equal(rolls.length,0);assert.equal(withFriendBonus({shards:10,geodeEq:80},.15).eq,91.5);
});
test('borrower admission uses source and individual, separate region, expedition and raid locks',()=>{
  const q=friendsInput(4,2),[a,b,c]=q.loans;c.key=a.key;
  assert.deepEqual(scopeOf(q).info.excluded,{REGION:1,LOAN_USED:1});
  q.context.loanDay='next';assert.equal(scopeOf(q).info.eligible,3);
  c.away=true;assert.equal(scopeOf(q).info.eligible,2);
  const {s}=scopeOf(q);
  assert.equal(dispatchTeam(s,{order:[loanKey(a),loanKey(b),'12:0']}).reason,'LOAN_LIMIT');
  const order=[loanKey(a),'12:0','12:1'];
  assert.equal(dispatchTeam(s,{order,changes:[{key:loanKey(a),disable:['tackle']}]}).status,'invalid');
  q.box.linkTo='sinnoh';assert.equal(scopeOf(q).info.eligible,0);
  q.loans.push({...a});assert.throws(()=>scopeOf(q),/INVALID_LOANS/);
});
test('a point can change the next dispatch tier after collection only',()=>{
  const q=friendsInput(4,2,14),{s}=scopeOf(q);
  const trips=q.loans.slice(0,2).map((m,i)=>({order:[loanKey(m),'12:'+2*i,'12:'+(2*i+1)],fromFloor:1,
    meanFloor:80,start:0,end:10,claim:10,shards:10.3,eq:20.3,geodeEq:10}));
  const run=context=>dispatchDetails(s,{trips,shards:20.6,eq:40.6},context).trips[1].fb;
  assert.equal(run(),.03);trips[1].start=10;trips[1].end=trips[1].claim=20;
  assert.equal(run(),.06);assert.equal(run({creditedOwners:['A']}),.03);
  trips[0].meanFloor=0;assert.equal(run(),.03);
  trips[0].fromFloor=25;trips[0].meanFloor=24;assert.equal(run(),.06);
});
test('same species and local ID from different lenders remain distinct and cannot be reassigned',async t=>{
  const q=friendsInput(4,4),run=solverFor(t),[a,,b]=q.loans;
  q.loans=[a,{...b,key:a.key,usedToday:false}];
  const r=await run(q);
  assert.equal(r.income.count,2);
  assert.deepEqual(r.income.trips.map(v=>v.loan.owner).sort(),['A','B']);
  const pending=r.income.trips[0],slot=(pending.slot+1)%4;
  q.context.stagedTeams=Array.from({length:4},(_,i)=>i===slot?[pending.order[0]]:[]);
  const staged=await run(q);
  assert.deepEqual(staged.income.trips[0].clearDrafts,[{slot,key:pending.order[0]}]);
  const [first,second]=structuredClone(r.income.trips);
  second.order=second.order.map(k=>k===loanKey(second.loan)?loanKey(first.loan):k);
  assert.equal(checkDay(scopeOf(q).s,[first,second]),'REUSED_TODAY');
  q.loans[0].ban=['not-a-move'];assert.equal((await run(q)).reason,'INVALID_LOANS');
  q.loans[0].ban=[];q.target.themes.pop();assert.equal((await run(q)).status,'pending');
});
test('own default, no offers and all unavailable preserve decisions. Guest move edits are forbidden',async t=>{
  const run=solverFor(t),q=friendsInput(4,4),copy=structuredClone(q);
  q.loans[0].ban=['dragon-claw'];const r=await run(q);
  for(const p of [r.income,r.easy]){
    assert.equal(p.count,2);assert.equal(p.visits,1);
    assert.equal(checkDay(scopeOf(q).s,p.trips),null);
    assert.deepEqual(p.trips.flatMap(v=>v.confirm).sort(),q.context.roadKeys);
    assert.equal(new Set(p.trips.map(v=>loanKey(v.loan))).size,2);
    assert.deepEqual(p.trips.find(v=>v.loan.id===149).loan.ban,['dragon-claw']);
    for(const trip of p.trips){
      const members=dispatchMembers(q.box,trip);
      assert.deepEqual(members.map(m=>m.key),trip.order);
      assert.equal(members.filter(m=>m.index===undefined).length,1);
      assert.deepEqual(members.map(m=>m.ban),dispatchTeam(scopeOf(q).s,trip).team.map(m=>m.ban));
    }
    for(const v of p.trips){assert.equal(v.experienceKeys.length,2);assert(!v.changes.some(c=>c.key===loanKey(v.loan)));}
  }
  assert((await run(q)).cached);q.loans[0].points=q.loans[1].points=1;
  const changed=await run(q);assert(!changed.cached);assert(changed.income.trips.every(v=>v.fb===.03));
  const own=await run({...q,loans:[]}),none=await run({...q,loans:q.loans.map(m=>({...m,away:true}))});
  assert.deepEqual(own.income,none.income);assert.deepEqual(own.easy,none.easy);assert.deepEqual(q.box,copy.box);
  assert.equal((await run(friendsInput(1,1))).status,'impossible');
});
test('one and two bays replan after pickup without reassigning borrowed or owned members',async t=>{
  const run=solverFor(t);
  for(const slots of [1,2]){
    const q=friendsInput(7,slots);q.target.starts=[1];
    const r=await run(q);assert.equal(r.forecast,'refresh-branches');
    const prefix=commitWave(r.easy,q.target.themes,q.revision,0),first=prefix.trips[0];
    const resume=afterVisit(prefix,[first.slot],Math.ceil(first.end));q.target.themes[first.slot]='ancient';
    const next=await run({...q,resume,loans:[]});
    for(const p of [next.income,next.easy]){
      assert.deepEqual(p.trips.slice(0,prefix.trips.length).map(t=>t.order),prefix.trips.map(t=>t.order));
      assert.equal(new Set(route(p).flatMap(t=>t.order)).size,(p.dayCount??p.count)*3);
      assert.equal(route(p).filter(t=>!t.protected&&t.loan).length,0);
    }
  }
});
test('three and four bays use observed waves up to the daily limit with two available loans',async t=>{
  const run=solverFor(t);
  function input(slots){
    const q=friendsInput(28,slots);q.target.starts=[1];
    for(const m of [...q.box.mons,...q.loans])Object.assign(m,{level:27,rank:0});
    return q;
  }
  const solo=await run({...input(4),loans:[]});
  assert.equal(solo.income.count,9);assert.equal(solo.easy.count,9);
  assert.equal(solo.reason,'INSUFFICIENT_STOCK');
  for(const slots of [3,4]){
    const q=input(slots),r=await run(q);
    assert.equal(r.forecast,'refresh-branches');assert.equal(r.status,'complete');
    for(const p of [r.income,r.easy]){
      const trips=route(p);
      assert.equal(checkDay(scopeOf(q).s,trips),null);assert.equal(p.count,10);assert(!p.conditional);
      assert.equal(trips.filter(t=>t.loan).length,2);assert.equal(p.sizes.length,p.visits);
      assert.equal(p.returns.at(-1),p.minutes);assert(trips.every(t=>t.cleared===t.meanFloor-t.fromFloor+1));
    }
    assert(r.easy.visits<=r.income.visits);
    const sent=commitWave(r.easy,q.target.themes,q.revision,0);
    const resume=afterVisit(sent,sent.trips.map(t=>t.slot),Math.ceil(sent.trips[0].claim));
    const next=await run({...q,resume,target:{themes:themes.slice(-slots)}});
    assert.equal(next.easy.dayCount,10);
    const current=commitWave(next.easy,themes.slice(-slots),q.revision,resume.now,resume);
    assert(current.trips.length>sent.trips.length);
  }
});

test('canonical guests round-trip through both public team checks and the replay adapter',async t=>{
  const run=solverFor(t),q=friendsInput(4,4);
  q.box.shinyDex=rules.pools.kanto.slice();
  q.loans[0].shiny=true;q.loans[0].ban=['dragon-claw'];
  const original=structuredClone(q),r=await run(q),{s}=scopeOf(q);
  assert.equal(s.stock.members.length,4);assert.equal(s.stock.byKey.size,4);
  assert.deepEqual(r.pool,capacity(s));assert.equal(r.pool.available,4);assert.equal(r.pool.loans,2);
  const preview=dispatchPreview(s.stock,q);
  assert.deepEqual([preview.total,preview.available,preview.loans,preview.excluded],[4,4,2,{}]);
  for(const plan of [r.income,r.easy]){
    assert.deepEqual(plan.trips.map(t=>loanKey(t.loan)).sort(),['loan:12:A:A1','loan:12:A:A2']);
    for(const trip of plan.trips){
      const checked=orderedTeam(requestContext({...q,mode:'underground'}),trip);
      assert.equal(checked.status,'ready');
      const stock={mons:boxMembers(q.box)},team=tripMembers(stock,trip);
      assert.deepEqual(team.map(m=>m.key),trip.order);
      const i=trip.order.indexOf(loanKey(trip.loan)),guest=checked.team[i];
      assert.equal(guest.source,'loan');assert(!s.stock.byKey.has(guest.key));
      if(guest.shiny)assert(guest.shinyBonus>0);
      const replay=boxTripRequest(stock,trip,{night:false,seed:123});
      for(const field of ['ban','shinyBonus','id','level','rank'])assert.deepEqual(replay.team[i][field],guest[field]);
    }
  }
  const pasted=await run({...q,loans:JSON.stringify(q.loans)});
  assert.deepEqual(pasted.income,r.income);assert.deepEqual(pasted.easy,r.easy);
  assert.equal((await run({...q,loans:'['})).reason,'INVALID_LOANS');
  const disabled=await run({...q,context:{...q.context,useLoans:false}});
  const empty=await run({...q,loans:undefined});
  for(const plan of ['income','easy']){
    assert.deepEqual(disabled[plan],empty[plan]);assert.equal(empty[plan].count,1);
    assert(!disabled[plan].trips[0].loan);
  }
  assert.deepEqual((await run({...q,context:{...q.context,useLoans:false},loans:'['})).income,empty.income);
  assert.deepEqual(q,original);
  for(const linkTo of ['unova','kanto','sinnoh',null]){
    const box={...q.box,linkTo,mons:q.box.mons.map(m=>({...m,away:linkTo==='sinnoh'}))};
    const result=await run({...q,box});
    const count=['kanto','sinnoh'].includes(linkTo)?0:2;
    for(const plan of [result.income,result.easy])assert.equal(plan.trips.filter(t=>t.loan).length,count);
  }
});
test('loan day controls guests while simulated owners can return from expeditions',async t=>{
  const run=solverFor(t),q=friendsInput(2,1);q.loans=[q.loans[2]];
  for(const [snapshot,loanDay,day,canBorrow] of [
    ['new-day','today','today',false],['new-day',undefined,'next',true],
    ['now',undefined,'today',false],['now','next','next',true],['new-day','today','today',false]]){
    q.context={...q.context,snapshot,loanDay};
    const r=await run(q),{s}=scopeOf(q);
    assert.equal(r.borrowing.day,day);assert.equal(r.pool.available,2);assert.deepEqual(r.pool,capacity(s));
    assert.equal(dispatchPreview(s.stock,q).issue,canBorrow?null:'members');
    if(canBorrow)for(const plan of [r.income,r.easy]){
      assert.equal(plan.count,1);assert.equal(plan.trips[0].loan.key,'B1');
      assert.equal(orderedTeam(s,plan.trips[0]).status,'ready');
    }else assert.equal(r.status,'impossible');
  }
  q.context.loanDay='next';q.loans[0].away=true;
  assert.equal((await run(q)).borrowing.excluded.LOAN_BUSY,1);
  q.loans[0].away=false;q.box.mons[0].source='under';q.context.snapshot='now';
  const busy=await run({...q,context:{...q.context,simulation:false,unlocked:true}});
  assert.equal(busy.pool.available,1);assert.equal(busy.status,'impossible');
  const ready=await run(q);assert.equal(ready.pool.available,2);assert.equal(ready.income.count,1);
  q.context.snapshot='new-day';assert.equal((await run(q)).income.count,1);
});
test('old Boxes need a known link and explicit caves. A revision named loan is still owned',async t=>{
  const run=solverFor(t),q=friendsInput(2,1);q.revision='loan';
  delete q.box.linkTo;delete q.box.underground;
  assert.equal((await run(q)).status,'pending');
  Object.assign(q.target,{slots:1,starts:[1]});assert((await run(q)).missing.includes('linkTo'));
  q.context.linkTo='kanto';assert.equal((await run(q)).status,'impossible');
  q.context.linkTo=null;const r=await run(q),trip=r.income.trips[0];
  assert(trip.order.some(k=>k.startsWith('loan:loan:A:')));
  assert.deepEqual(dispatchMembers(q.box,trip).map(m=>m.key),trip.order);
  delete q.loans;assert.equal((await run(q)).status,'impossible');
});
test('closing or changing offers preserves the sent copy and never reuses it on collection',async t=>{
  const run=solverFor(t),q=friendsInput(4,1),original=await run(q);
  const sent=commitWave(original.income,q.target.themes,q.revision,0),first=sent.trips[0];
  assert.equal(sent.trips.length,1);assert(first.loan);
  const resume=afterVisit(sent,[first.slot],Math.ceil(first.end));
  q.target.themes=['ancient'];
  for(const prefix of [sent,resume]){
    const r=await run({...q,resume:prefix,context:{...q.context,useLoans:false}});
    for(const plan of [r.income,r.easy]){
      assert.equal(plan.count,1);assert.deepEqual(plan.trips[0].loan,first.loan);
      assert.deepEqual(plan.trips[0].order,first.order);assert.equal(r.borrowing.held,1);
    }
  }
  const loans=q.loans.slice(0,2).map(m=>({...m,points:1,away:m.key===first.loan.key}));
  const next=await run({...q,resume,loans});
  for(const plan of [next.income,next.easy]){
    assert.equal(plan.dayCount,2);assert.deepEqual(plan.trips[0].loan,first.loan);
    assert.equal(plan.trips[1].loan.points,1);assert.notEqual(plan.trips[1].loan.key,first.loan.key);
    assert.equal(new Set(plan.trips.flatMap(t=>t.order)).size,6);
  }
  for(const edit of [t=>delete t.loan,t=>t.loan.owner='X',t=>t.order[t.order.indexOf(loanKey(t.loan))]='loan/A/A1']){
    const bad=structuredClone(resume);edit(bad.trips[0]);
    assert.equal((await run({...q,resume:bad})).reason,'INVALID_PREFIX');
  }
  assert.equal((await run({...q,resume,revision:13})).reason,'INVALID_PREFIX');
});
