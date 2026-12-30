import assert from 'node:assert/strict';
import test from 'node:test';
import {route} from './box-underground-path.mjs';
import {sourceDemand} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import {example} from './box-underground-example.mjs';
import {partnerRanks,partnerRows,pairDraft} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {conditions,freshDay} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';

const pool=loanPool();
const plain=id=>pool.find(m=>m.id===id&&!m.shiny);
const member=(id,key,source='box')=>({...plain(id),source,key,up:{},h:'',shinyBonus:0});
const index=members=>new Map(members.map(m=>[m.key,m]));

test('neutral nominations keep the physical copy and restore its actual taste for combat',()=>{
  const trio=[94,130,212].map((m,i)=>member(m,String(i)));
  const reserve=member(445,'idle');
  const fed={...reserve,key:'trained',up:{atk:20},h:'spa'};
  const idle=[reserve,fed],ranks=partnerRanks(idle,[]);
  const [actual,neutral]=ranks.owners('volcanic');
  assert.equal(actual[0],fed);
  assert.equal(neutral[0],reserve);
  assert.deepEqual(neutral[1].up,{atk:20});
  const scope={stock:{byKey:index([...trio,...idle])},loanByKey:new Map()};
  const trip={theme:'volcanic',order:trio.map(m=>m.key),fromFloor:75};
  const rows=partnerRows(scope,{trips:[trip]},ranks,'quick');
  assert.equal(rows.length,6);
  assert.deepEqual(rows.slice(0,2).map(({row})=>row.order[0]),['trained','idle']);
  assert(rows.every(r=>r.trip===trip&&r.row.fromFloor===75));
  const used=partnerRows(scope,{trips:[trip,{...trip,order:['idle','1','2']}]},ranks,'quick');
  assert(used.filter(r=>r.trip===trip).every(({row})=>!row.order.includes('idle')));
});

test('an occupied loan slot can nominate different legal forms without consuming a second guest',()=>{
  const own=[member(94,'a'),member(130,'b')];
  const guests=[149,248,445,94].map(id=>member(id,String(id),'loan'));
  const scope={stock:{byKey:index(own)},loanByKey:index(guests)};
  const trip={theme:'ancient',order:['a','149','b'],fromFloor:25};
  const rows=partnerRows(scope,{trips:[trip]},partnerRanks(own,guests),'deep');
  assert.deepEqual(rows.map(({row})=>row.order.join('/')).sort(),['a/248/b','a/445/b']);
});

function fixture(t){
  const q={...example(20,4),mode:'underground',night:false,windowMinutes:1440};
  q.target.starts=[1];
  q.context={simulation:true,snapshot:'new-day',borrowTier:1};
  const solver=createRecommendationSolver('underground',{loanPool:()=>[plain(149)],workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {seed,runs:n,team}=msg.input;
      const floor=team.some(m=>m.source==='loan')?(seed>=40000?62:80):5;
      const result={seed,n,counts:{[floor]:n},exits:0,turns:n,damage:0,wins:0};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  return {q,solver,run:input=>solver.start(input).result};
}
test('a taste change cannot dislodge unrelated owner pairs from the independent draft',()=>{
  const owners=[445,130,94,212,248,6].map((id,i)=>member(id,'owner'+i));
  const guests=[149,143,3].map((id,i)=>member(id,'guest'+i,'loan'));
  const draft=pool=>pairDraft(partnerRanks(pool,guests),['volcanic','ancient'],75,2);
  const before=draft(owners);
  const after=draft(owners.map((m,i)=>i===0?{...m,up:{atk:20},h:'spa'}:m));
  assert.deepEqual(after,before);
  for(const cave of ['volcanic','ancient']){
    const rows=after.filter(t=>t.theme===cave);
    assert(rows.every(t=>t.fromFloor===75&&t.order.filter(k=>k.startsWith('guest')).length===1));
    const pairs=rows.map(t=>t.order.filter(k=>k.startsWith('owner')).sort().join('/'));
    assert.equal(new Set(pairs).size,15);
    assert.equal(rows.length,30);
  }
});
test('deep verifies a complete joint day without changing loan limits or sample size',async t=>{
  const {q,run}=fixture(t);
  const report=await run({...q,quality:'deep'});
  assert.equal(report.status,'complete');
  assert(report.coverage.screened>report.coverage.finalists);
  assert(report.coverage.guestFinalists>=10*12);
  assert(route(report.income).every(t=>t.trials===10000&&t.loan));
  assert.equal(sourceDemand(route(report.income)).sourceCount,10);
  assert.equal(new Set(route(report.income).flatMap(t=>t.experienceKeys)).size,20);
  assert(!('fallback' in report.borrow));
});
const seeds={screen:41001,verify:51001};
test('same snapshot rechecks all ten loan slots with current seeds and budget',async t=>{
  const {q,run}=fixture(t);
  const first=await run(q);
  assert.equal(sourceDemand(route(first.income)).used,10);
  assert.equal(first.coverage.previousVerified,undefined);
  const next=await run({...q,seeds,quality:'standard'});
  assert.equal(next.status,'complete');
  assert(next.coverage.guestFinalists>=10*12);
  assert.equal(next.seeds.verify,seeds.verify);
  assert.equal(sourceDemand(route(next.income)).used,10);
  assert.equal(sourceDemand(route(next.income)).sourceCount,10);
  assert.equal(new Set(route(next.income).flatMap(x=>x.order)).size,30);
  for(const trip of route(next.income)){
    assert.deepEqual(trip.terminal,{62:1000});
    assert.equal(trip.fb,.03);
    assert.deepEqual(trip.bans,[[],[],[]]);
  }
  assert.equal(new Set(route(next.income).flatMap(t=>t.experienceKeys)).size,20);
  assert(!('fallback' in next.borrow));
  assert.equal((await run({...q,seeds,quality:'standard'})).cached,true);
});
test('a different snapshot, loan tier, target, or reset never promotes stale rows',async t=>{
  const {q,run,solver}=fixture(t);
  const next=structuredClone(q);
  next.box.mons[1].up.atk=20;
  const tier={...next,context:{...q.context,borrowTier:4}};
  for(const req of [q,{...next,seeds},{...tier,seeds},{...tier,target:{...q.target,starts:[1,25]}},
    {...tier,revision:q.revision+1}]){
    const report=await run(req);
    assert.equal(report.status,'complete');
    assert.equal(report.coverage.previousVerified,undefined);
  }
  solver.clear();
  assert.equal((await run({...tier,seeds,revision:q.revision+1})).coverage.previousVerified,undefined);
});
test('all bay counts use the refresh policy cache discriminator',()=>{
  for(const n of [1,2,3,4]){
    const {box,target}=example(20,n);
    const view=conditions({...freshDay(box),simulation:true,themes:target.themes},box);
    assert.equal(view.context.undergroundPlan,'refresh-branches');
    assert.equal(view.context.undergroundPacking,n===4?'prefix-regroup-3':'owner-exchange-2');
  }
});
