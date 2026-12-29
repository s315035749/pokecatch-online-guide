import test from 'node:test';
import {route} from './box-underground-path.mjs';
import assert from 'node:assert/strict';
import {example,nodeSolver} from './box-underground-example.mjs';
import {capacity,requestContext,orderedTeam,validateDay} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {candidateRows} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';
import {checkedRow} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {initialState,planDay,checkDay,themes,drawTheme} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import {lootModel,geodeValue} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import popular from '../docs/.vitepress/data/underground-daily-alternatives.json' with {type:'json'};

function context(q){
  return requestContext({...q,mode:'underground',target:{themes}});
}
function create(t){
  const solver=nodeSolver();
  t.after(()=>solver.close());
  return solver;
}
test('real units, separate geodes, gates and fixed floor boundaries',()=>{
  const value=lootModel();
  const at=(f,start=1,model=value)=>model(start,{counts:{[f]:1},n:1});
  assert.equal(at(99,100).eq,0);
  assert(at(100).shards-at(99).shards>2);
  assert(at(150).shards-at(149).shards>3);
  assert(at(200).shards-at(199).shards>3);
  assert(at(200).shards<at(200,1,lootModel({plate:false})).shards);
  assert.equal(at(180,1,lootModel({geo4:false})).geodes[4],0);
  assert.equal(at(150).eq,at(150).shards+geodeValue(at(150).geodes));
  assert.equal(value(1,{counts:{99:1,100:1},n:2}).eq,(at(99).eq+at(100).eq)/2);
});
test('one through four bays, distinct reservations and starts',()=>{
  for(const [i,n] of [8,9,10,10].entries()){
    const q=example(30,i+1),s=context(q);
    assert.equal(capacity(s).tripUpperBound,n);
    assert.deepEqual(s.target.starts,[1,25,50,75]);
    const trips=Array.from({length:n},(_,j)=>({order:s.stock.members.slice(3*j,3*j+3).map(m=>m.key),
      theme:'flooded',fromFloor:1,slot:j%(i+1),wave:Math.floor(j/(i+1)),start:Math.floor(j/(i+1)),
      end:Math.floor(j/(i+1))+1,claim:Math.floor(j/(i+1))+1}));
    assert.equal(checkDay(s,trips),null);
    const conflict=structuredClone(trips);
    conflict[1].order[0]=trips[0].order[0];
    assert.equal(checkDay(s,conflict),'REUSED_TODAY');
    assert.equal(checkDay(s,[trips[0],trips[0]]),'INVALID_SLOT');
    if(i)assert.equal(checkDay(s,[trips[0],{...trips[1],start:.5}]),'WAVE_TIME');
    assert.equal(checkDay(s,[{...trips[0],fromFloor:100}]),'CLOSED_START');
  }
});
test('orderedTeam checks real form, colour, level, region, taste, bans and busy sources',()=>{
  const q=example(8,2),m=q.box.mons;
  m[1].id=m[0].id;
  m[1].shiny=false;
  m[3].source='under';
  m[4].source='daycare';
  q.context.inCandy=['12:5'];
  const s=context(q);
  assert.equal(capacity(s).available,5);
  assert.deepEqual(s.eligibility.slice(3,6).map(x=>x.reason),['UNDERGROUND_BUSY','DAYCARE','FACTORY_BUSY']);
  const t=orderedTeam(s,{order:['12:0','12:1','12:2']});
  assert.equal(t.status,'ready');
  assert.equal(t.team[0].shiny,true);
  assert.equal(t.team[1].level,68);
  assert.equal(t.team[1].rank,1);
  assert.equal(t.team[1].h,'spa');
  assert.equal(t.team[1].up.atk,12);
  assert.equal(orderedTeam(s,{order:t.order,changes:[{key:'12:0',restore:['earthquake']}]}).reason,'INVALID_MOVE');
});
test('slot-specific conditional case: fewer visits sacrifices revenue at 160 min',()=>{
  const s=context(example(12,2));
  const initial=initialState(s,['flooded','volcanic','dark','crystal'],17);
  function row(theme,i,minutes,eq){
    return {order:[0,1,2].map(j=>'12:'+(3*i+j)),theme,fromFloor:1,minutes,eq,shards:eq,
      geodes:[0,0,0,0,0],geodeEq:0};
  }
  const rows=new Map([['flooded',[row('flooded',0,100,100)]],
    ['volcanic',[row('volcanic',1,50,50),row('volcanic',2,96,80)]],
    ['crystal',[row('crystal',2,95,95),row('crystal',1,45,20)]],
    ['dark',[row('dark',3,49,40)]]]);
  const opt={limit:4,window:160,seed:17,width:Infinity};
  const a=planDay(initial,rows,opt),b=planDay(initial,rows,{...opt,easy:true});
  assert.deepEqual([a.count,a.visits,a.eq],[4,3,285]);
  assert.deepEqual([b.count,b.visits,b.eq],[4,2,240]);
  for(const p of [a,b]){
    assert.equal(checkDay(s,p.trips),null);
    assert.equal(p.returns.at(-1),p.minutes);
    assert(p.trips.some(t=>t.conditional));
  }
  assert.equal(drawTheme(1,['dark'],themes,themes),drawTheme(1,['dark']));
});
test('illegal edits or marginal improvements are not adopted',()=>{
  const row={order:[],fromFloor:1},stats=f=>({counts:{[f]:100},n:100,mean:f});
  const p={screen:{baseline:stats(90),adjusted:stats(110)},baseline:stats(105),
    adjusted:stats(100),proposed:[{key:'12:0',disable:['tackle']}]};
  assert.deepEqual(checkedRow(row,p,lootModel(),0).changes,[]);
  assert.equal(checkedRow(row,p,lootModel(),0).meanFloor,105);
  p.adjusted=stats(120);
  assert.deepEqual(checkedRow(row,p,lootModel(),1e6).changes,[]);
  assert.deepEqual(checkedRow(row,p,lootModel(),0).changes,p.proposed);
  assert.equal(checkedRow(row,p,lootModel(),0).meanFloor,120);
});
test('partial inventory, old context and budget exhaustion are distinct',async t=>{
  const solver=create(t),q=example(3,2);
  const run=x=>solver.start(x).result;
  const missing={...q,context:{}};
  assert.equal((await run(missing)).reason,'MISSING_CONTEXT');
  assert.equal((await run({...q,context:{unlocked:false}})).status,'locked');
  assert.equal((await run({...q,box:null})).reason,'NO_BOX');
  assert.equal((await run(example(2,2))).reason,'NO_LEGAL_TEAM');
  const empty=await run({...q,budget:{maxCandidates:0}});
  assert.deepEqual([empty.status,empty.reason,empty.checked],['not-found','BUDGET_EXHAUSTED',0]);
  assert.equal((await run({...q,budget:{maxCandidates:-1}})).reason,'INVALID_BUDGET');
  assert.equal((await run({...q,windowMinutes:.01})).reason,'BUDGET_EXHAUSTED');
  assert.equal((await run({...q,seeds:{screen:2000,verify:2001}})).reason,'INVALID_BUDGET');
  assert.equal((await run({...q,target:{themes:['flooded','flooded']}})).reason,'CONFLICTING_THEMES');
});
test('no public lineup, ample and short rosters, effective switch, immutable prefix',async t=>{
  const solver=create(t);
  for(const [size,count,gap] of [[6,2,21],[24,8,3],[27,9,0]]){
    const q=example(size,2);
    q.box.mons.forEach(m=>{m.rank=0;m.level=28;});
    const before=structuredClone(q),s=context(q);
    const ids=q.box.mons.map(m=>m.id);
    assert(!Object.values(popular.teams).some(x=>x.ids.every(k=>ids.includes(Math.abs(k)))));
    const report=await solver.start(q).result;
    assert.deepEqual(q,before);
    assert.deepEqual(report.autoSwitch,{imported:false,effective:true});
    assert.equal(report.pool.shortfall,gap);
    assert.equal(report.income.count,count);
    assert.equal(report.easy.count,count);
    assert(report.easy.visits<=report.income.visits);
    assert(report.income.eq>=report.easy.eq);
    for(const plan of [report.income,report.easy]){
      const trips=route(plan);
      assert.equal(checkDay(s,trips),null);
      assert.equal(new Set(trips.flatMap(t=>t.order)).size,count*3);
      assert(trips.every(t=>t.trials===100));
      if(!gap)assert.equal(validateDay(s,trips).status,'ready');
    }
    if(size===6){
      const first=report.easy.trips[0];
      const resume={revision:q.revision,trips:[first],now:first.claim};
      const revised=await solver.start({...q,resume,target:{themes:['crystal','ancient']}}).result;
      assert.equal(revised.income.dayCount,2);
      assert.equal(revised.income.trips[0].protected,true);
      assert.deepEqual(revised.income.trips[0].order,first.order);
      assert.equal((await solver.start({...q,resume,revision:13}).result).reason,'INVALID_PREFIX');
    }
  }
});
test('large inventory initial scan is bounded without relying on fixture answers',()=>{
  const s=context(example(480,4));
  const {coverage}=candidateRows(s.stock.members,10,s.target.starts,themes,'quick');
  assert.equal(coverage.ranked,480);
  assert(coverage.orderedRows<250*themes.length/6);
  assert.equal(coverage.packed,10);
});
test('cancel, resume, repeat, and discard changed inventory',async t=>{
  const solver=create(t),q=example(3,1);
  q.box.underground.best=0;
  const stopped=solver.start(q);
  stopped.cancel();
  assert.equal((await stopped.result).status,'cancelled');
  const r=await solver.start(q).result;
  const cached=await solver.start(q).result;
  assert(cached.cached&&cached.computed===0);
  const upgrade=await solver.start({...q,quality:'standard'}).result;
  assert(upgrade.reused>0);
  q.box.mons[0].level++;
  const changed=await solver.start(q).result;
  // Even a cold solve reuses its own shortlist during finalist screening.
  const cold=await create(t).start(q).result;
  assert(!changed.cached&&changed.computed>0);
  assert.deepEqual(changed,cold);
  assert.equal(r.revision,changed.revision);
});
