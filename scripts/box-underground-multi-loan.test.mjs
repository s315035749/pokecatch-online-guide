import assert from 'node:assert/strict';
import test from 'node:test';
import {route} from './box-underground-path.mjs';
import {createRenderer,nextTick,ref} from 'vue';
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};
import {example,nodeSolver} from './box-underground-example.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {keepReport} from '../docs/.vitepress/theme/utils/boxTeam/session.js';
import {withGuests} from '../docs/.vitepress/theme/utils/undergroundBoxBorrow.mjs';
import {borrowKey,manualBorrowKey,reportAlgorithm,requestContext} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {useBoxRecommendations} from '../docs/.vitepress/theme/utils/boxTeam/useBoxRecommendations.js';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {reserveSwaps} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';
import {lootModel,withFriendBonus} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {sourceDemand} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import {commitWave,tripMembers,afterVisit} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';

const templates=loanPool(),pick=id=>templates.find(m=>m.id===id&&!m.shiny);
const modes=['income','easy'];
function input(size=4,slots=2){
  const q=example(size,slots);
  q.box.shinyDex=[];q.target.starts=[1];q.windowMinutes=1440;q.night=false;
  q.context={simulation:true,snapshot:'new-day'};q.mode='underground';
  if(size===4)q.box.mons=[94,130,212,248].map(id=>({...pick(id),level:35,rank:0,source:'box',away:false}));
  return q;
}
const tier=(q,borrowTier)=>({...q,context:{...q.context,borrowTier}});
const card=(owner,key,id=149)=>({...pick(id),owner,key,regionOk:true,points:80,usedToday:false,away:false});
// Deterministic floor histograms isolate packing and payout from sampling.
function fixture(t,pool=[pick(149)],score=(_theme,_own,id)=>id?80:8){
  const solver=createRecommendationSolver('underground',{loanPool:()=>pool,workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {team,target,seed,runs:n}=msg.input;
      const id=team.find(m=>m.source==='loan')?.id;
      const keys=team.filter(m=>m.source!=='loan').map(m=>Number(m.key.split(':')[1])).sort((a,b)=>a-b);
      const floor=score(target,keys,id);
      const result={seed,n,counts:{[floor]:n},exits:0,turns:0,damage:0,wins:0};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());return q=>solver.start(q).result;
}
function verify(q,plan){
  const trips=route(plan);
  assert.equal(new Set(trips.flatMap(t=>t.order)).size,3*(plan.dayCount??plan.count));
  for(const trip of trips){
    const team=tripMembers(q.box,trip);
    assert.deepEqual(team.map(m=>m.key),trip.order);
    assert.equal(team.filter(m=>m.source==='loan').length,Number(!!trip.loan));
    assert(!trip.resources&&!trip.quota);
    if(trip.loan)assert.equal(trip.experienceKeys.length,2);
  }
}

test('four owned members can borrow twice on the production worker, without duplicating a no-loan report',async t=>{
  const s=nodeSolver();t.after(()=>s.close());
  const q=input(),base=await s.start(q).result;
  const report=await s.start(tier(q,4)).result;
  assert(!('fallback' in report.borrow));
  assert(report.borrow.search.shortlisted>=3);
  for(const mode of modes){
    const plan=report[mode],b=report.borrow[mode];
    assert.deepEqual([plan.count,b.used,b.held,b.minFriends,base[mode].count],[2,2,0,1,1]);
    assert(plan.eq>base[mode].eq);verify(q,plan);
    for(const trip of plan.trips){
      assert.equal(trip.fb,.15);assert(!('points' in trip.loan));
      const actual=simulate(boxTripRequest(q.box,trip,{night:false,seed:report.seeds.verify}));
      assert.equal(actual.depth.mean,trip.meanFloor);assert.equal(actual.exits,trip.exits);
    }
  }
});

test('all 24 allocations of two pairs and two repeatable forms agree with the tiny solver in both pool orders',async t=>{
  const q=input(4,4),pool=[pick(149),pick(373)],value=lootModel();
  const score=(cave,keys,id)=>{
    if(!id)return 2;
    if(cave==='flooded'&&id===149&&keys.join()==='0,2')return 145;
    if(cave==='volcanic'&&id===373&&keys.join()==='1,3')return 130;
    return 40;
  };
  // The two unused opening caves and any later cave have the same default
  // payout. Simultaneous departures in the first two bays attain the bound.
  const choices=[];
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++)for(const a of pool)for(const b of pool){
    const other=[0,1,2,3].filter(k=>k!==i&&k!==j);
    choices.push([score('flooded',[i,j],a.id),score('volcanic',other,b.id)]);
  }
  assert.equal(choices.length,24);
  for(const order of [pool,pool.toReversed()]){
    const run=fixture(t,order,score);
    for(const [index,bonus] of [0,.03,.06,.10,.15].entries()){
      const expected=Math.max(...choices.map(xs=>xs.reduce((s,f)=>s+withFriendBonus(value(1,{n:1,counts:{[f]:1}}),bonus).eq,0)));
      const r=await run(tier(q,index));
      assert(!r.cached);if(index)assert.equal(r.computed,0);
      for(const mode of modes){
        const plan=r[mode];verify(q,plan);
        assert.equal(plan.count,2);assert.equal(plan.visits,1);
        assert.deepEqual(plan.trips.map(t=>t.loan.id),[149,373]);
        assert(Math.abs(plan.eq-expected)<1e-8);
      }
    }
  }
});

test('one template can cover ten trips through ten of thirty friends, with fresh identities after resume',async t=>{
  const q=input(20,4),run=fixture(t,[pick(74451)]),base=await run(q),day=await run(tier(q,0));
  assert.equal(day.borrow.assumedFriends,30);
  assert.equal(day.status,'complete');assert(day.borrowing.assumed);assert.equal(day.pool.templates,1);
  assert.equal(day.pool.loans,undefined);
  for(const mode of modes){
    const plan=day[mode],trips=route(plan),b=sourceDemand(trips);verify(q,plan);
    assert.equal(day.borrow.scope,'opening');assert(Math.abs(day.borrow.expected[mode]-10)<1e-8);
    assert.deepEqual([plan.count,b.used,b.minFriends],[10,10,4]);
    assert.equal(b.sourceCount,10);assert(b.sources.every(s=>s.assumed&&s.total===1));
    assert.equal(new Set(trips.map(t=>t.loan.owner)).size,10);
    assert.equal(new Set(trips.map(t=>t.loan.key)).size,10);
    for(const trip of trips){
      const {owner,key,...m}=trip.loan;
      assert.deepEqual(m,{...pick(74451),regionOk:true,usedToday:false,away:false});
      assert.equal(trip.fb,0);
    }
    assert.equal(base[mode].count,6);
  }
  const resume=commitWave(day.easy,q.target.themes,q.revision,0),sent=resume.trips.length;
  assert(sent>0&&sent<10);
  // An imported pre-taste dispatch keeps its empty taste even when new
  // recommendations use the same form and color.
  resume.trips[0].loan={...resume.trips[0].loan,up:{},h:''};
  const next=await run(tier({...q,resume},4));
  for(const mode of modes){
    const plan=next[mode],trips=route(plan),b=sourceDemand(trips);verify(q,plan);
    assert.equal(b.held,sent);assert.equal(b.used,10-sent);assert.equal(b.total,10);
    assert(b.sources.every(s=>s.assumed&&s.total===1));assert.equal(b.sourceCount,10);
    assert.equal(b.minFriends,sent+Math.ceil((10-sent)/3));
    assert.deepEqual(plan.trips.slice(0,sent).map(t=>t.order),resume.trips.map(t=>t.order));
    assert.deepEqual(plan.trips[0].loan,resume.trips[0].loan);
    assert.deepEqual(trips[sent].loan.up,pick(74451).up);
    assert.equal(trips[sent].loan.h,pick(74451).h);
    assert(trips.every(t=>t.fb===(t.protected?0:.15)));
    assert(!("fallback" in next.borrow));
  }
  assert((await run(tier({...q,resume},4))).cached);
  const off=await run({...q,resume});
  for(const mode of modes){
    assert(route(off[mode]).every(t=>t.protected||!t.loan));
    assert.deepEqual(off[mode].trips.slice(0,sent).map(t=>t.order),resume.trips.map(t=>t.order));
  }
  assert(!off.borrow);
});

test('a full day can use a spare owner instead of a tenth loan and keeps all ten departures',async t=>{
  const q=input(21,4);
  q.box.mons.forEach((m,i)=>{m.level=28+i%5;m.rank=0;});
  q.target.themes=['meteor','hideout','industrial','frozen'];
  // Only the shorter packing reserves this high-value pair. Its borrower
  // must not replace a ten-trip plan which also beats the owned baseline.
  const run=fixture(t,[pick(74451)],(_theme,pair,guest)=>guest?pair.join()==='2,4'?300:12:8);
  const report=await run(tier(q,4));
  assert.deepEqual(report.coverage.packs,[7,10]);
  assert(report.coverage.comparisons.some(p=>p.sizes.join('')==='43'&&p.scheduled.eq>report.income.today.scheduled.eq));
  assert.equal(report.status,'complete');
  for(const mode of modes){
    const p=report[mode];
    assert.equal(p.dayCount,10);
    verify(q,p);
  }
  const mixed=await fixture(t,[pick(74451)],(_theme,_pair,id)=>id?48:49)(tier(q,4));
  for(const mode of modes){
    assert.equal(mixed[mode].count,10);
    assert.equal(route(mixed[mode]).filter(t=>t.loan).length,9);
    verify(q,mixed[mode]);
  }
  // Where the extra borrowed trips actually cost yield, the owned
  // comparison still wins. The spare is not a minimum borrowing rule.
  const owned=await fixture(t,[pick(74451)],(_theme,_pair,id)=>id?35:50)(tier(q,4));
  for(const mode of modes){
    assert.equal(owned[mode].count,7);
    assert.equal(owned[mode].expectedLoans,0);
  }
});

test('a higher rank copy outside the global shortlist can replace one member of a full owned trio',async t=>{
  const q=input(5,4);
  q.target.themes=['galleries','ancient','crystal','volcanic'];
  q.target.starts=[50];
  const shiny=id=>templates.find(m=>m.id===id&&m.shiny);
  q.box.mons=[74601,376,55501,462,609].map((id,i)=>({...shiny(id),source:'box',away:false,
    rank:i===1||i===2?3:5}));
  const pool=[71421,74451,637,609,55501].map(shiny);
  const run=fixture(t,pool,(cave,keys,guest)=>{
    if(cave==='ancient'&&keys.join()==='0,1,2')return 230;
    if(cave==='ancient'&&keys.join()==='0,1'&&guest===55501)return 269;
    if(cave==='galleries'&&keys.join()==='3,4'&&guest)return 302;
    return 60;
  });
  const report=await run(tier(q,1));
  const shortlist=withGuests(requestContext(q),{used:new Set(),trips:[],bays:q.target.themes.map(theme=>({theme}))},tier(q,1).context,pool,'quick');
  assert.equal(report.borrow.search.shortlisted,shortlist.pool.loans.length);
  assert(!shortlist.pool.loans.some(m=>m.id===55501));
  for(const mode of modes){
    const plan=report[mode],trip=plan.trips.find(t=>t.theme==='ancient');
    verify(q,plan);
    assert.equal(plan.visits,1);
    assert.equal(trip.loan.id,55501);
    assert.equal(trip.loan.rank,5);
    assert.equal(trip.fb,.03);
    assert.equal(trip.meanFloor,269);
    assert.equal(trip.fromFloor,50);
    assert.equal(report.borrow[mode].used,2);
    assert.equal(q.box.mons[2].rank,3);
  }
});

test('reserve swaps keep the guest, enforce the Mega limit and reserve both owned members',()=>{
  const mon=(key,id,rank=5)=>({...pick(id),key,rank,source:'box',shinyBonus:0});
  const lead=mon('a',74601),weak=mon('b',376,3),guest={...mon('c',55501),source:'loan'};
  const reserves=[mon('d',72821),mon('e',282),mon('f',598,2)];
  const byKey=new Map([lead,weak,...reserves].map(m=>[m.key,m]));
  const scope={stock:{byKey},loanByKey:new Map([['c',guest]])};
  const row={theme:'ancient',fromFloor:50,order:['a','b','c']};
  assert.deepEqual(reserveSwaps(scope,row,reserves,'deep'),[
    {...row,order:['a','e','c'],resources:['a','e']}
  ]);
});

test('a full supply does not force any loans if the owned day pays more',async t=>{
  const q=input(6,4),run=fixture(t,[pick(74451)],(_cave,_own,id)=>id?1:120);
  const base=await run(q),day=await run(tier(q,4));
  assert.equal(day.borrow.assumedFriends,30);
  assert.equal(day.borrow.status,'no-improvement');
  for(const mode of modes){
    verify(q,day[mode]);
    for(const field of ['eq','shards','geodeEq','count','minutes','visits'])assert.equal(day[mode][field],base[mode][field]);
    assert(day[mode].trips.every(trip=>!trip.loan));assert.equal(day.borrow[mode].sourceCount,0);
    assert.equal(day.borrow[mode].used,0);assert.deepEqual(day.borrow[mode].sources,[]);
  }
});

test('real cards share daily credits with a refreshed prefix, including after collection',async t=>{
  const run=fixture(t);
  for(const slots of [2,4]){
    const q=input(8,slots),old=card('A','old');
    const first=await run({...q,loans:[old]});
    const trip=route(first.income).find(t=>t.loan);
    const resume=afterVisit({revision:q.revision,now:0,trips:[{...trip,wave:0,start:0,protected:true}]},[trip.slot],Math.ceil(trip.claim));
    const loans=['a','b','c'].map(key=>card('A',key));
    const revised=await run({...q,loans,resume});
    assert.equal(revised.pool.tripUpperBound,3);
    for(const mode of modes){
      const p=revised[mode];verify(q,p);
      assert.equal(route(p).filter(t=>t.loan).length,3);assert.equal(p.trips[0].loan.key,'old');
    }
    const both=await run({...q,loans:[...loans,card('B','a')],resume});
    assert.equal(both.income.dayCount,4);
    assert.deepEqual(route(both.income).map(t=>t.loan.owner).sort(),['A','A','A','B']);
    const bad=structuredClone(route(both.income)),extra=bad.find(t=>t.loan.owner==='B');
    extra.loan.owner='A';extra.loan.key='fourth';
    extra.order=extra.order.map(k=>k.startsWith('loan:')?'loan:12:A:fourth':k);
    assert.equal((await run({...q,resume:{revision:q.revision,now:bad.at(-1).claim,trips:bad}})).reason,'INVALID_PREFIX');
    const now={...q,resume,context:{...q.context,loanDay:'today'}};
    const used={...old,usedToday:true};
    const same=await run({...now,loans:[used,...loans.slice(1)]});
    assert.equal(route(same.income).filter(t=>t.loan).length,3);
    const different=await run({...now,loans:[{...used,key:'other'},...loans.slice(1)]});
    assert.equal(route(different.income).filter(t=>t.loan).length,2);
    const off=await run({...now,loans,context:{...now.context,useLoans:false}});
    assert.equal(route(off.income).filter(t=>t.loan).length,1);
    assert.deepEqual(off.income.trips[0].order,trip.order);
  }
});

test('a held legacy template consumes one individual, not every copy of that form',async t=>{
  const run=fixture(t),q=input(4,1),r=await run(tier(q,0));
  const sent=commitWave(r.income,q.target.themes,q.revision,0),[a]=sent.trips;
  a.loan.owner='template_149';a.loan.key='normal';
  a.order=a.order.map(k=>k.startsWith('loan:')?'loan:12:template_149:normal':k);
  const resume=afterVisit(sent,[a.slot],Math.ceil(a.end));
  const again=await run({...tier(q,0),resume});
  assert.deepEqual(again.income.trips[0].order,a.order);
  assert.equal(again.borrow.income.held,1);assert.equal(again.borrow.income.used,1);
  verify(q,again.income);assert.equal(again.borrow.income.minFriends,1);
  assert.equal(again.borrow.income.sourceCount,2);
  const changed=await run({...tier(q,4),resume});
  assert.equal(changed.borrow.income.minFriends,2);
  const locked=await run(tier({...q,box:{...q.box,linkTo:'kanto'}},4));
  assert.equal(locked.borrow.income.used,0);assert.equal(locked.income.count,1);
  assert.equal((await run({...q,loans:[card('A','x'),card('A','x')]})).reason,'INVALID_LOANS');
});

test('persisted reports reject obsolete planning and loan clocks without dropping owned results',async t=>{
  assert.notEqual(reportAlgorithm('underground'),'under-7');
  globalThis.window=new EventTarget();
  const req=ref(null),q=input();
  const renderer=createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}});
  let run;
  const app=renderer.createApp({setup(){run=useBoxRecommendations(req,undefined,'underground');return ()=>null;}});
  t.after(()=>{app.unmount();delete globalThis.window;});app.mount({});
  for(const input of [tier(q,0),{...q,loans:[card('A','a')]},q]){
    const {box,mode,revision,...settings}=input;
    await keepReport(mode,JSON.stringify([revision,settings]),{revision,status:'partial',legacy:true});
    if(input!==q)await keepReport(mode,JSON.stringify([revision,settings,'borrow-multi-2']),
      {revision,status:'partial',grouped:true});
    if(input.context.borrowTier!==undefined)await keepReport(mode,JSON.stringify([revision,settings,'borrow-friends-30']),
      {revision,status:'partial',beforeSwaps:true});
    if(input.context.borrowTier!==undefined)await keepReport(mode,JSON.stringify([revision,settings,'borrow-friends-30-swap-2']),
      {revision,status:'partial',beforeTastes:true});
    if(input.context.borrowTier!==undefined)await keepReport(mode,JSON.stringify([revision,settings,'borrow-friends-30-taste-1']),
      {revision,status:'partial',beforeGoals:true});
    await keepReport(mode,JSON.stringify([revision,settings,'ug-selected-f39',
      ...input.context.borrowTier!==undefined?['borrow-friends-30-goals-1']:input.loans?['borrow-multi-2']:[]]),
      {revision,status:'complete',sixCaves:true});
    if(input.context.borrowTier!==undefined)await keepReport(mode,JSON.stringify([revision,settings,
      reportAlgorithm('underground'),'borrow-friends-30-branches-1']),{revision,status:'partial',shortGuestPack:true});
    await keepReport(mode,JSON.stringify([revision,settings,'under-12-branches-1',
      ...input.context.borrowTier!==undefined?['borrow-friends-30-branches-2']:input.loans?['borrow-multi-2']:[]]),
      {revision,status:'complete',focusLimited:true});
    if(input!==q)await keepReport(mode,JSON.stringify([revision,settings,'under-12-dynamic-3',
      input.context.borrowTier!==undefined?'borrow-friends-30-branches-3':'borrow-multi-2']),
      {revision,status:'complete',oldLoanClock:true});
    req.value=input;await nextTick();await new Promise(r=>setImmediate(r));
    assert.equal(run.report.value,null);
    assert.equal(run.steps.value,null);
  }
  // Owned reports from the previous algorithm still match. A zero-bonus
  // guest is just as sensitive to the clock change as an 80-point one.
  for(const input of [...[0,1,2,3,4].map(n=>tier(q,n)),{...q,loans:[card('A','a')]},q]){
    const {box,mode,revision,...settings}=input;
    const suffix=input===q?[]:[input.loans?manualBorrowKey:borrowKey];
    await keepReport(mode,JSON.stringify([revision,settings,'under-12-dynamic-3',...suffix]),
      {revision,status:'complete',matched:input.context.borrowTier??(input.loans?'manual':'owned')});
    req.value=input;await nextTick();await new Promise(r=>setImmediate(r));
    assert.equal(run.report.value?.matched,input.context.borrowTier??(input.loans?'manual':'owned'));
  }
});

test('ten identical regular gifts retain separate sources, reservations and cache identity',
  {skip:rules.version==='0.6.313'},async t=>{
  const q=input(20,4),run=fixture(t,[pick(90125)]),base=await run(q);
  const full=tier(q,4),r=await run(full);
  assert.equal(r.borrow.assumedFriends,30);
  for(const mode of modes){
    const plan=r[mode];verify(q,plan);
    assert.equal(plan.count,10);assert.equal(sourceDemand(route(plan)).sourceCount,10);
    assert(route(plan).every(trip=>trip.loan.id===90125&&!trip.loan.shiny&&trip.fb===.15));
    assert.equal(base[mode].count,6);assert(plan.eq>base[mode].eq);
    assert(!('fallback' in r.borrow));
  }
  assert((await run(full)).cached);
  const resume=commitWave(r.easy,q.target.themes,q.revision,0),n=resume.trips.length;
  const next=await run({...full,resume});assert(!next.cached);
  assert.equal(next.borrow.easy.held,n);assert.equal(sourceDemand(route(next.easy)).used,10-n);
  verify(q,next.easy);
  const off=await run({...q,resume});
  assert.deepEqual(off.easy.trips.filter(t=>t.loan).map(t=>t.order),resume.trips.map(t=>t.order));
  const changed=structuredClone(full);changed.box.mons[0].level--;
  assert(!(await run(changed)).cached);
  assert(!(await run({...changed,revision:13})).cached);
});
