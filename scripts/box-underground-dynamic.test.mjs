import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {begin,collect,command,createSession,refreshes,revise,send,validate} from '../docs/.vitepress/theme/utils/undergroundBoxSession.mjs';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {themeKeys} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {fromOriginal,optimize,price,samePolicy} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';
import {marginal} from '../docs/.vitepress/theme/utils/undergroundBoxMidnight.mjs';
import {goalModel} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {sourceDemand} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import {playRequest,currentPlans} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';

function fixture(size=18){
  const q=example(size,4);
  q.mode='underground';q.context={simulation:true,snapshot:'new-day',goal:{stones:[],candy:true}};
  Object.assign(q.target,{slots:4,maxTrips:10,starts:[1]});
  q.windowMinutes=1440;
  return q;
}
function timed(before=()=>{}){
  return ()=>({terminate(){},postMessage(msg){
    const {seed,runs:n,target}=msg.input;
    const floor=12+themeKeys.indexOf(target),ms=60000;
    const result={seed,n,counts:{[floor]:n},exits:0,turns:0,damage:0,wins:0,
      totalDurationMs:ms*n,clock:Array(n).fill(ms*1024+floor)};
    before(msg.input);
    queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
  }});
}

// Only work accounting and cache provenance can depend on session history.
function decision({kind,computed,reused,compared,...result}){return result;}

test('a later cave, owner, start or ban can distinguish cards with an identical opening and yield',()=>{
  const first={theme:'volcanic',order:['a','b','c'],fromFloor:25,bans:[[],[],[]]};
  const last={theme:'dark',order:['d','e','f'],fromFloor:1,bans:[[],[],[]]};
  const policy={remaining:2,root:'a',nodes:new Map([['a',{trips:[first],children:['b']}],['b',{trips:[last],children:[]}]])};
  assert.equal(samePolicy(policy,structuredClone(policy)),true);
  for(const patch of [{theme:'lush'},{order:['x','e','f']},{fromFloor:50},{bans:[[],['ember'],[]]},
    {loan:{id:6,shiny:false},borrowTier:1}]){
    const other=structuredClone(policy);
    Object.assign(other.nodes.get('b').trips[0],patch);
    assert.equal(samePolicy(policy,other),false);
  }
});

test('loan demand follows the chosen dynamic dispatch and retains actual previous loans',async t=>{
  const q=fixture(20);
  q.context.borrowTier=1;
  q.box.mons=q.box.mons.map((_,i)=>({...q.box.mons[i%2]}));
  const solver=createRecommendationSolver('underground',{workerFactory:timed()});
  t.after(()=>solver.dispose());
  const state=begin(q),first=await solver.start(command(state)).result;
  const sent=first.easy.trips;
  assert.equal(sent.length,4);
  const after=collect(send(state,sent),refreshes(state,sent)[0],10);
  const next=await solver.start(command(after)).result;
  for(const [report,prefix] of [[first,[]],[next,command(after).resume.trips]]){
    assert.deepEqual(report.borrow.income,sourceDemand([...prefix,...report.dynamic.trips]));
    assert.equal(report.borrow.expected.income,report.dynamic.expectedLoans);
    assert.equal(report.borrow.income.held,prefix.length);
    const held=new Set(prefix.flatMap(t=>t.order));
    for(const node of report.dynamic.branches.nodes.values())for(const row of node.trips){
      assert.equal(row.fb,.03);
      assert.ok(row.order.every(k=>!held.has(k)));
    }
  }
});

test('mixed pilots are shared by balance and candy, isolated from stones, busy owners and unexpanded requests',async t=>{
  const q=fixture(30);
  q.box.mons.push(...Array.from({length:30},(_,i)=>({...q.box.mons[i%5],level:10,rank:0,h:'',up:{}})));
  q.context.goal={stones:[3,4],candy:true};
  const solver=createRecommendationSolver('underground',{workerFactory:timed()});
  t.after(()=>solver.dispose());
  const state=begin(q),req=command(state);
  const stones=await solver.start({...req,undergroundFocus:'stones'}).result;
  const expanded=await solver.start({...req,undergroundFocus:'balanced'}).result;
  assert(!expanded.coverage.panelsReused);
  assert.notDeepEqual(stones.passes.map(p=>p.name),expanded.passes.map(p=>p.name));
  assert.equal(expanded.coverage.spreadSeats,10);
  assert.deepEqual(expanded.coverage.packs,[10,10]);
  const other=await solver.start({...req,undergroundFocus:'candy'}).result;
  assert.ok(other.coverage.panelsReused);assert.equal(other.computed,0);
  assert.deepEqual(other.coverage.comparisons,expanded.coverage.comparisons);
  const busy=expanded.dynamic.trips[0].order[0];
  const changed=await solver.start(command(revise(state,{busy:[busy]}))).result;
  assert(!changed.coverage.panelsReused);
  for(const node of changed.dynamic.branches.nodes.values())assert(node.trips.every(trip=>!trip.order.includes(busy)));
  const legacy=await solver.start(q).result;
  assert.equal(legacy.coverage.spreadSeats,0);assert.ok(!legacy.dynamic);
});

test('a shared late wave preserves paired observations from each prefix up to the exact millisecond',()=>{
  const n=10000,goal={stones:[3,4],candy:true},model=goalModel(goal,{});
  const trip=(a,b)=>({fromFloor:1,trials:n,terminal:{20:n/2,80:n/2},fb:0,
    clock:Float64Array.from({length:n},(_,i)=>i%2?a*1024+20:b*1024+80)});
  const x=trip(1000,2000),y=trip(2000,5000),z=trip(3000,4000),end=trip(1000,2000);
  const g={root:0,remaining:3,nodes:new Map([[0,{offset:0,trips:[x],children:[1,2]}],
    [1,{offset:1,trips:[y],children:[3]}],[2,{offset:1,trips:[z],children:[3]}],
    [3,{offset:2,trips:[end],children:[]}]])};
  for(const deadline of [1000,6000,6001,11000]){
    const quote=price(g,goal,{},deadline/60000);
    let count=0,candy=0,complete=0;
    for(const mid of [y,z]){
      const columns=[x,mid,end].map((t,k)=>marginal(t,n,k));
      for(let i=0;i<n;i++){
        let ms=0;
        for(const c of columns){
          ms+=Math.round(c.lengths[i]*60000);
          if(ms>=deadline)continue;
          count++;candy+=model.endpoint(x,c.floors[i]).candy;
        }
        if(ms<deadline)complete++;
      }
    }
    assert.ok(Math.abs(quote.today.scheduled.count-count/(2*n))<1e-12);
    assert.ok(Math.abs(quote.today.scheduled.candy-candy/(2*n))<1e-8);
    assert.ok(Math.abs(quote.today.complete-complete/(2*n))<1e-12);
  }
});

test('easy and yield cards share the same final Paris horizon after a long search',async t=>{
  const solver=createRecommendationSolver('underground',{workerFactory:timed()});
  t.after(()=>solver.dispose());
  const input=fixture(),report=await solver.start(input).result;
  const times=[10,2];
  const quote=await optimize(report,{input:{...input,dynamic:{mode:'income'}},groups:[],job:{},
    goal:input.context.goal,profile:{},focus:'balanced'},()=>times.shift());
  assert.equal(report.easy.today.remaining,2);
  assert.equal(quote.today.remaining,2);
  assert.equal(report.easy.today.scheduled.count,4);
  assert.ok(Math.abs(report.easy.today.full.count-6)<1e-8);
  assert.equal(quote.sameAsEasy,samePolicy(quote.branches,fromOriginal(report.easy)));
});

test('crossing midnight during a long browser calculation leaves both 24-hour cards available',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2030-07-04T21:59:58Z')});
  const q=fixture(7);
  q.context.goal={stones:[3,4],candy:true};
  q.context.borrowTier=1;
  const input=playRequest({...q,quality:'deep',undergroundFocus:'stones'},null);
  let crossed=false;
  const solver=createRecommendationSolver('underground',{workerFactory:timed(()=>{
    if(!crossed){crossed=true;t.mock.timers.tick(20*60000);}
  })});
  t.after(()=>solver.dispose());
  const report=await solver.start(input).result;
  assert.ok(crossed);
  assert.equal(report.dynamic.n,10000);
  t.mock.timers.tick(86400000);
  const cards=currentPlans(structuredClone(report),input.target.themes);
  for(const card of [cards.income,cards.easy]){
    assert.ok(card.trips.length);
    assert.equal(card.today.remaining,1440);
    assert.deepEqual(card.today.scheduled,card.today.full);
  }
});

test('all dynamic grades retain their full verification panels, seed separation and cache scopes',async t=>{
  const blocks=[];
  const solver=createRecommendationSolver('underground',{workerFactory:timed(x=>blocks.push([x.seed,x.runs]))});
  t.after(()=>solver.dispose());
  const q=command(begin(fixture(7),{minute:585}));
  const run=patch=>solver.start({...q,...patch}).result;
  for(const [quality,screen,n] of [['quick',10,100],['standard',30,1000],['deep',100,10000]]){
    blocks.length=0;
    const result=await run({quality});
    assert.equal(result.status,'partial',result.reason);
    assert.equal(result.cached,false);
    assert.equal(result.dynamic.n,n);
    assert.equal(result.coverage.screenPerTeam,screen);
    assert.equal(result.coverage.verifyPerTeam,n);
    assert.equal(result.dynamic.today.remaining,855);
    assert.ok(result.dynamic.trips.every(row=>row.trials===n&&row.clock.length===n));
    assert.ok(blocks.some(([seed,runs])=>seed+runs===23001+n));
  }
  assert.equal((await run({quality:'deep'})).cached,true);
  blocks.length=0;
  const changed=await run({quality:'deep',seeds:{screen:14001,verify:44001}});
  assert.equal(changed.cached,false);assert.ok(changed.computed>0);
  assert.ok(blocks.every(([seed])=>seed>=44001||seed>=14001&&seed<14101));
  assert.equal((await run({quality:'unknown'})).reason,'INVALID_BUDGET');
});

test('on-time income resume and its memo match a reopened collected state',async t=>{
  const session=createSession({workerFactory:timed()}),fresh=createSession({workerFactory:timed()});
  t.after(()=>{session.dispose();fresh.dispose();});
  const state=begin(fixture(30),{minute:480}),first=await session.recommend(state);
  const screen=refreshes(state,first.trips)[0],minute=state.minute+Math.max(...first.trips.map(x=>x.minutes));
  const collected=collect(send(state,first.trips),screen,minute);
  const expected=await fresh.recommend(JSON.parse(JSON.stringify(collected)));
  const exact=await session.resume(state,first.trips,screen,minute);
  assert.deepEqual(exact.state,collected);
  const hit=await session.recommend(collected);
  assert.equal(hit.kind,'same');
  assert.deepEqual(exact.result.trips,expected.trips);
  assert.deepEqual(decision(exact.result),decision(expected));
  assert.deepEqual(decision(hit),decision(expected));
  const later=await session.resume(state,first.trips,screen,minute+1/60000);
  assert.deepEqual(decision(later.result),decision(await fresh.recommend(later.state)));
});

test('automatic solver opts into four-bay policies without replacing the two legacy cards',async t=>{
  const solver=createRecommendationSolver('underground',{workerFactory:timed()});
  t.after(()=>solver.dispose());
  const q=fixture(),base=await solver.start(q).result;
  assert.ok(!base.dynamic);
  const run=dynamic=>solver.start({...q,dynamic}).result;
  const result=await run({mode:'income'});
  assert(!result.cached);assert.equal(result.computed,0);
  assert.deepEqual(result.income,base.income);assert.deepEqual(result.easy,base.easy);
  assert.equal(result.dynamic.count,6);assert(result.dynamic.compared>2);
  assert(Math.abs(result.dynamic.mass-1)<1e-8);
  const copy=structuredClone(result.dynamic);
  assert.deepEqual(copy.branches.nodes.get(copy.branches.root).trips.map(t=>t.order),copy.trips.map(t=>t.order));
  assert((await run({mode:'income'})).cached);
  const easy=await run({mode:'easy'});assert(!easy.cached);assert.equal(easy.dynamic.label,'original-easy');
  assert.deepEqual(easy.dynamic.trips.map(t=>t.order),base.easy.trips.map(t=>t.order));
  const busy=result.dynamic.trips[0].order[0],limited=await run({mode:'income',busy:[busy]});
  assert.equal(limited.dynamic.count,5);
  for(const node of limited.dynamic.branches.nodes.values())assert(node.trips.every(t=>!t.order.includes(busy)));
  assert.equal((await run({mode:'income',busy:['wrong']})).reason,'UNKNOWN_BUSY');
  assert.equal((await run({mode:'unknown'})).reason,'INVALID_DYNAMIC_REQUEST');
});

test('confirmed departures only warm combat blocks, actual cave order and collection select the output',async t=>{
  const session=createSession({workerFactory:timed()});t.after(()=>session.dispose());
  const state=begin(fixture(30),{minute:480,mode:'easy'});
  const first=await session.recommend(state),pending=send(state,first.trips);
  assert.equal((await session.recommend(pending)).status,'pending');
  const raw=createRecommendationSolver('underground',{workerFactory:timed()});
  t.after(()=>raw.dispose());
  assert.equal((await raw.start(command(pending)).result).status,'pending');
  assert.throws(()=>send(state,[{...first.trips[0],bans:undefined}]),/MISSING_DISPATCH_DETAILS/);
  await assert.rejects(session.prepare(state),/MISSING_DISPATCH/);
  const progress=[],prepared=await session.prepare(pending,e=>progress.push(e));
  assert.equal(prepared.status,'prepared');assert.equal(prepared.themes,12);
  assert(!prepared.trips&&!prepared.income&&!prepared.dynamic);
  assert(progress.every(e=>!e.trips&&!e.income&&!e.dynamic&&e.phase!=='finalize'));
  const screen=refreshes(state,first.trips)[0].reverse();
  const exact=await session.resume(state,first.trips,screen,481);
  assert.equal(exact.result.kind,'solve');assert.equal(exact.result.computed,0);assert(exact.result.reused>0);
  const fresh=createSession({workerFactory:timed()});t.after(()=>fresh.dispose());
  assert.deepEqual(decision(exact.result),decision(await fresh.recommend(exact.state)));
  assert(exact.result.trips.every(x=>screen[x.slot]===x.theme));
  const delayed=await session.resume(state,first.trips,screen,481+32.808/60);
  assert.equal(delayed.result.kind,'solve');assert.equal(delayed.result.computed,0);
  const locked=new Set(first.trips.flatMap(t=>t.order));
  assert(delayed.result.trips.every(x=>x.order.every(k=>!locked.has(k))));
  assert.throws(()=>send(delayed.state,[{...first.trips[0],theme:screen[0]}]),/REUSED_TODAY/);
  assert.throws(()=>send(pending,first.trips),/WAIT_FOR_COLLECTION/);
  assert.throws(()=>collect(pending,state.opening,500),/INVALID_REFRESH/);
  const second=send(delayed.state,delayed.result.trips);
  assert.equal((await session.prepare(second)).reason,'NEED_REFRESH');
  const changed=revise(delayed.state,{goal:{stones:[4],candy:false},minute:1439});
  const late=await session.recommend(changed);
  assert.equal(late.collectible.count,0);assert(late.full.count>0);assert.equal(late.full.candy,0);
  assert.throws(()=>validate(revise(changed,{minute:1440})),/DAY_EXPIRED/);
  const justBefore=await session.recommend(revise(delayed.state,{minute:1439-1/60000}));
  assert(Math.abs(justBefore.collectible.count-4)<1e-8);
});

test('a queued cancellation during scheduling leaves no partial plan in the result cache',async t=>{
  const solver=createRecommendationSolver('underground',{workerFactory:timed()});
  const {port1,port2}=new MessageChannel();
  t.after(()=>{port1.close();port2.close();solver.dispose();});
  const request=command(begin(fixture(18)));
  let posted=false,finalized=false;
  const job=solver.start(request,event=>{
    if(event.phase==='plan'&&!posted){
      posted=true;
      port2.postMessage('cancel');
    }
    if(event.phase==='finalize')finalized=true;
  });
  port1.onmessage=()=>job.cancel();
  const result=await job.result;
  assert.equal(posted,true);
  assert.equal(result.status,'cancelled');
  assert.equal(finalized,false);
  const next=await solver.start(request).result;
  assert.equal(next.cached,false);
  assert.ok(next.dynamic&&next.easy);
  const hit=await solver.start(request).result;
  assert.equal(hit.cached,true);
  assert.deepEqual(hit.dynamic,next.dynamic);
  assert.deepEqual(hit.easy,next.easy);
});

test('expiry during calculation, cancellation, and storage changes cannot publish incomplete or stale results',async t=>{
  const now=Date.parse('2030-07-04T21:59:58Z');t.mock.timers.enable({apis:['Date'],now});
  const events=new EventTarget(),s=createSession({workerFactory:timed(),events});t.after(()=>s.dispose());
  const q=fixture(6);q.context.undergroundExpires=now+2000;
  const live=begin(q),expired=await s.recommend(live,event=>{if(event.phase==='finalize')t.mock.timers.tick(2000);});
  assert.equal(expired.reason,'DAY_EXPIRED');assert.deepEqual(expired.trips,[]);
  await assert.rejects(s.recommend(live),/DAY_EXPIRED/);
  const state=begin(fixture(6));
  const cancelled=await s.recommend(state,e=>{if(e.phase==='finalize')s.cancel();});
  assert.equal(cancelled.status,'cancelled');assert.deepEqual(cancelled.trips,[]);
  const ok=await s.recommend(state);assert.equal(ok.kind,'solve');
  ok.trips[0].order[0]='mutated';
  const hit=await s.recommend(state);assert.equal(hit.kind,'same');assert.notEqual(hit.trips[0].order[0],'mutated');
  events.dispatchEvent(new Event(boxKey));
  const next=await s.recommend(state);assert.equal(next.kind,'solve');assert(next.computed>0);
  const req=command(state);assert.equal(req.resume.trips.length,0);
});

test('cancelling preparation never commits a plan or accepts a late sample',async t=>{
  let release,started;
  const waiting=new Promise(resolve=>{started=resolve;});
  const factory=timed();
  const s=createSession({workerFactory:()=>{
    const slot=factory(),post=slot.postMessage.bind(slot);
    slot.postMessage=msg=>{if(!release){release=()=>post(msg);started();}else post(msg);};
    return slot;
  }});
  t.after(()=>s.dispose());
  const state=begin(fixture(18));
  const trip={theme:state.opening[0],order:['12:0','12:1','12:2'],slot:0,fromFloor:1,bans:[[],[],[]]};
  const pending=send(state,[trip]),job=s.prepare(pending);
  await waiting;s.cancel();release();assert.equal((await job).status,'cancelled');
  const result=await s.recommend(collect(pending,refreshes(state,[trip])[0],5));
  assert.equal(result.kind,'solve');assert.equal(result.planned,5);assert(result.computed>0);
});

test('a changed actual prefix invalidates the plan even when four bays are unchanged',async t=>{
  const s=createSession({workerFactory:timed()});t.after(()=>s.dispose());
  const state=begin(fixture(18),{mode:'easy'}),first=await s.recommend(state);
  const trips=first.trips.slice(0,2),screen=refreshes(state,trips)[0];
  const a=await s.resume(state,trips,screen,1);
  const changed=[{...first.trips[2],slot:trips[0].slot,theme:trips[0].theme},trips[1]];
  const b=await s.resume(state,changed,screen,1);
  assert.equal(a.result.kind,'solve');assert.equal(b.result.kind,'solve');
  assert.notDeepEqual(a.result.trips,b.result.trips);
  const blocked=new Set(changed.flatMap(t=>t.order));assert(b.result.trips.every(t=>t.order.every(k=>!blocked.has(k))));
  const invalid=structuredClone(state.request.box);invalid.mons[Number(changed[0].order[0].split(':')[1])].level--;
  assert.throws(()=>revise(b.state,{box:invalid}),/DISPATCH_SNAPSHOT_CHANGED/);
});
