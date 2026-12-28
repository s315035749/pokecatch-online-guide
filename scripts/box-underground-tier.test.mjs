import assert from 'node:assert/strict';
import test from 'node:test';
import {example,nodeSolver} from './box-underground-example.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {simulateBatch,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {afterVisit,commitWave,tripMembers} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {comparePlans} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import {partyIssue} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {tasteText} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};

const modes=['income','easy'];
const near=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
const template=(id,shiny=false)=>loanPool().find(m=>m.id===id&&m.shiny===shiny);
const withTier=(q,borrowTier)=>({...q,context:{...q.context,borrowTier}});
const owned=(ids,slots=1)=>{
  const q=example(ids.length,slots);q.windowMinutes=1440;q.box.shinyDex=[];
  q.target.starts=[1];q.context.snapshot='new-day';
  q.box.mons=ids.map(id=>({...template(id),source:'box',away:false,level:35,rank:0,up:{},h:''}));
  return q;
};
function local(t,templates){
  const s=createUndergroundSolver({loanPool:()=>templates,workerFactory:()=>({terminate(){},postMessage(msg){
    queueMicrotask(()=>this.onmessage({data:{...msg,result:simulateBatch(msg.input)}}));
  }})});
  t.after(()=>s.dispose());return q=>s.start(q).result;
}
function actual(t){const s=nodeSolver();t.after(()=>s.close());return s;}
function check(r,base){
  for(const mode of modes){
    const plan=r[mode],{used}=r.borrow[mode];
    const guests=plan.trips.filter(t=>t.loan&&!t.protected);
    assert.equal(guests.length,used);assert(used<=plan.count);
    assert.equal(new Set(plan.trips.flatMap(t=>t.order)).size,3*plan.count);
    assert(!('fallback' in r.borrow));
    assert(!('baseline' in r.borrow[mode])&&!('delta' in r.borrow[mode]));
    if(base){
      assert(plan.eq>=base[mode].eq-1e-8);
      if(used)assert(plan.eq>base[mode].eq);
    }
    for(const g of guests){
      assert.equal(g.fb,r.borrow.bonus);assert.equal(g.borrowTier,r.borrow.tier);
      assert(!('points' in g.loan));assert(!g.requiresPoint);assert.deepEqual(g.loan.ban,[]);
      assert.equal(g.experienceKeys.length,2);
    }
  }
}

test('five tiers compare full days independently with a stable no-loan baseline and disjoint report cache',async t=>{
  const s=actual(t),q=owned([94,130,212]),before=structuredClone(q);
  const base=await s.start(q).result;assert(!base.borrow);
  for(const [tier,bonus] of [0,.03,.06,.10,.15].entries()){
    const progress=[],r=await s.start(withTier(q,tier),x=>progress.push(x)).result;
    assert.equal(r.borrow.bonus,bonus);assert.equal(r.borrow.tier,tier);assert.equal(r.cached,false);
    assert.equal(r.borrow.search.pool,loanPool().length);assert.equal(r.borrow.income.used,1);
    assert(r.borrow.search.shortlisted>=3);
    assert.equal(progress.filter(v=>v.phase==='borrow').length,1);
    assert.equal(progress.filter(v=>v.phase==='profile').length,1);
    assert.equal(progress.at(-1).phase,'finalize');
    assert(progress.every(v=>!('provisional' in v)&&!('income' in v)));
    if(tier)assert(r.reused>0);
    check(r,base);
  }
  assert((await s.start(withTier(q,0)).result).cached);
  const off=await s.start(q).result;assert(off.cached);assert(!off.borrow);assert.deepEqual(off.income,base.income);
  assert.deepEqual(q,before);
});

test('deep screening, verification, cards and simulation keep the default only on hypothetical copies',async t=>{
  const q=owned([149,212]);
  q.quality='deep';q.context.simulation=true;q.box.shinyDex=rules.pools.hoenn.slice();
  q.box.mons[0].up={spe:11};q.box.mons[0].h='spd';
  const original=structuredClone(q.box),guest=template(289,true),blocks=[];
  const solver=createUndergroundSolver({loanPool:()=>[guest],workerFactory:()=>({terminate(){},postMessage(msg){
    const {team,seed,runs:n}=msg.input;
    blocks.push({team,seed,n});
    const result={seed,n,counts:{80:n},exits:0,turns:0,damage:0,wins:0};
    queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
  }})});
  t.after(()=>solver.dispose());
  for(const [up,h,assumed] of [[{atk:25},'spa',true],[{},'',false],[{spe:7},'def',false]]){
    blocks.length=0;
    const card={...guest,up,h,owner:'manual',key:'guest',points:0,away:false,usedToday:false,regionOk:true};
    const report=await solver.start(assumed?withTier(q,1):{...q,loans:[card]}).result;
    const [trip]=report.income.trips;
    assert.equal(trip.trials,10000);
    assert(blocks.some(b=>b.n===10));assert(blocks.filter(b=>b.n===100).length>=100);
    const check=team=>{
      const m=team.find(m=>m.id===289),own=team.find(m=>m.id===149);
      assert.deepEqual([m.up,m.h,m.ban,m.shinyBonus],[up,h,[],20]);
      assert.deepEqual([own.up,own.h],[{spe:11},'spd']);
    };
    for(const b of blocks)check(b.team);
    const team=tripMembers(q.box,trip);
    check(team);check(boxTripRequest(q.box,trip,{night:false,seed:report.seeds.verify}).team);
    if(assumed)assert.equal(tasteText(team.find(m=>m.id===289),k=>k),'atk +20% / spa −20%');
    assert.deepEqual(q.box,original);
  }
});

test('a tiny pool matches exhaustive one-off solves for both objectives, even when reversed',async t=>{
  const candidates=[149,248,72481].map(id=>template(id));
  const run=local(t,candidates),q=owned([94,130,212]),base=await run(q);
  const controls=[];
  for(const m of candidates){
    const loan={...m,owner:'control',key:String(m.id),points:80,away:false,usedToday:false,regionOk:true};
    const r=await run({...q,loans:[loan]});assert(!r.borrow);controls.push(r);
  }
  for(const pool of [candidates,candidates.toReversed()]){
    const result=await local(t,pool)(withTier(q,4));check(result,base);
    for(const mode of modes){
      const choices=[base[mode],...controls.map(c=>c[mode]).filter(p=>p.eq>base[mode].eq&&p.trips.some(t=>t.loan))];
      const best=choices.sort((a,b)=>comparePlans(a,b,mode==='easy'))[0];
      near(result[mode].eq,best.eq);
      assert.equal(result[mode].trips[0].loan?.id,best.trips[0].loan?.id);
    }
  }
});

test('zero bonus can complete a missing team. Changing the tier reuses combat and boosts shards only',async t=>{
  const q=owned([94,130]),run=local(t,[template(72481,true)]);
  q.context.simulation=true;
  q.box.mons[0].source='under';
  q.box.factoryIndices=[1];
  q.box.shinyDex=rules.pools.johto.slice();
  const zero=await run(withTier(q,0)),high=await run(withTier(q,4));
  for(const r of [zero,high]){
    assert.equal(r.status,'partial');assert.equal(r.borrow.income.used,1);check(r,null);
    const [trip]=r.income.trips;
    const team=tripMembers(q.box,trip);assert.equal(partyIssue('underground',team),null);
    assert(!('points' in team.find(m=>m.source==='loan')));
    assert.equal(team.find(m=>m.source==='loan').shinyBonus,20);
    assert.deepEqual(team.map(m=>m.key),trip.order);
    const replay=simulate(boxTripRequest(q.box,trip,{night:false,seed:r.seeds.verify}));
    near(replay.depth.mean,trip.meanFloor);assert.equal(replay.exits,trip.exits);
  }
  assert.equal(high.computed,0);assert(high.reused>0);
  near(high.income.shards,zero.income.shards*1.15);near(high.income.geodeEq,zero.income.geodeEq);
  assert.deepEqual(high.income.geodes,zero.income.geodes);
});

test('no gain keeps the original. Missing prerequisites, invalid tiers, infeasibility and budget stay distinct',async t=>{
  const run=local(t,[{...template(129),level:5,rank:0}]),q=owned([94,130,212]);
  q.box.mons.forEach(m=>Object.assign(m,{level:100,rank:5}));
  const base=await run(q),r=await run(withTier(q,0));check(r,base);
  assert.equal(r.borrow.status,'no-improvement');
  for(const mode of modes){
    const dispatch=p=>p.trips.map(({order,theme,fromFloor,terminal,changes})=>({order,theme,fromFloor,terminal,changes}));
    assert.deepEqual(dispatch(r[mode]),dispatch(base[mode]));
    for(const field of ['eq','visits','minutes'])assert.equal(r[mode][field],base[mode][field]);
    assert.equal(r.borrow[mode].used,0);
  }
  for(const tier of [null,false,'0',-1,5,2.5])assert.equal((await run(withTier(q,tier))).reason,'INVALID_CONTEXT');
  assert.equal((await run(withTier({...q,loans:[]},2))).reason,'INVALID_CONTEXT');
  const tiny=withTier(owned([94]),1);assert.equal((await run(tiny)).status,'impossible');
  const weak=owned([1,4]);weak.box.mons.forEach(m=>{m.level=1;});
  weak.box.underground.best=150;weak.target.starts=[150];
  const none=await run(withTier(weak,4));
  assert.equal(none.reason,'NO_BORROW_GAIN');assert(!none.income&&!none.easy);
  const empty=await run({...withTier(q,4),budget:{maxCandidates:0}});
  assert.deepEqual([empty.status,empty.reason],['not-found','BUDGET_EXHAUSTED']);
  const old=withTier(owned([94,130]),4);delete old.box.linkTo;delete old.box.underground;
  assert.equal((await run(old)).status,'pending');old.target.slots=1;old.context.linkTo='kanto';
  assert.equal((await run(old)).status,'impossible');old.context.linkTo=null;
  assert.equal((await run(old)).borrow.income.used,1);
});

test('prefix survives pool removal and tier changes. Dispatched individuals stay reserved',async t=>{
  const q=owned([72481,94,130,212,445],2),templates=[template(72481)],run=local(t,templates);
  const first=await run(withTier(q,4));assert.equal(first.easy.count,2);
  const sent=commitWave(first.easy,q.target.themes,q.revision,0,null,{seed:first.seeds.verify,night:false});
  const trip=sent.trips.find(t=>t.loan);assert(trip);assert.equal(trip.fb,.15);
  for(const row of sent.trips)assert.equal(tripMembers(q.box,row).filter(m=>m.id===72481).length,1);
  const resume=afterVisit(sent,[trip.slot],Math.ceil(trip.end));
  const next={...q,resume,target:{...q.target,themes:q.target.themes.map((k,i)=>i===trip.slot?'dark':k)}};
  const base=await run(next),low=await run(withTier(next,0));check(low,base);
  assert.equal(low.borrow.income.used,0);assert.equal(low.borrow.search.shortlisted,0);
  const carried=low.income.trips.find(t=>t.loan);assert.equal(carried.fb,.15);assert(carried.protected);
  assert.deepEqual(carried.order,trip.order);assert.equal(boxTripRequest(q.box,carried).seed,first.seeds.verify);
  templates.length=0;assert.equal((await run(withTier(next,0))).cached,false);
});

test('cancelling the comparison never publishes a partial winner or stale tier report',async t=>{
  const s=actual(t),q=withTier(owned([94,130]),3);
  let stopped=false;
  const job=s.start(q,p=>{if(p.phase==='borrow'&&!stopped){stopped=true;s.cancel();}});
  assert.equal((await job.result).status,'cancelled');assert(stopped);
  const result=await s.start(q).result;assert(!result.cached);assert.equal(result.borrow.income.used,1);
});

test('tier changes price the same verified panel and never double count geodes',async t=>{
  const q=owned([94,130,212]),seen=[];
  const solver=createUndergroundSolver({loanPool:()=>[template(149)],workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {team,seed,runs:n}=msg.input;
      const loan=team.some(m=>m.source==='loan');
      // An owned trio takes a small lead before the bonus.
      const down=Math.round(n*.25);
      const result={seed,n,counts:loan?{120:down,121:n-down}:{121:n},wins:0,turns:0,damage:0,exits:0};
      seen.push({seed,n,loan});queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  const own=await solver.start(q).result,guest=await solver.start(withTier({...q,box:{...q.box,mons:q.box.mons.slice(0,2)}},0)).result;
  const results=[];
  for(const [i,rate] of [0,.03,.06,.10,.15].entries()){
    const result=await solver.start(withTier(q,i)).result;
    for(const mode of modes){
      const paid=guest[mode].shards*(1+rate)+guest[mode].geodeEq;
      const expected=Math.max(paid,own[mode].eq);
      near(result[mode].eq,expected);
      assert.equal(result.borrow[mode].used,Number(paid>own[mode].eq));
      if(result.borrow[mode].used)near(result[mode].geodeEq,guest[mode].geodeEq);
    }
    results.push(result.borrow.income.used);
  }
  assert.equal(results[0],0);assert.equal(results.at(-1),1);
  assert(seen.some(b=>b.loan&&b.seed===23001));
});
