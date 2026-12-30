import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,messages} from './underground-loan-fixture.mjs';
import {createLoanCycle} from '../docs/.vitepress/theme/utils/undergroundLoanCycle.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {currentWave,dispatch,claim,playRequest,waveDuration} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import {anchor,continuation,originalKey,replayKey} from '../docs/.vitepress/theme/utils/undergroundReplay.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {tripMembers} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {lootModel} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {advanceBranch,editBranch,initialBranch,previousBranch} from '../docs/.vitepress/theme/utils/undergroundBranchView.mjs';
import {loanBranchView,confirmLoanBranch} from '../docs/.vitepress/theme/utils/undergroundLoanSwap.mjs';
import {tierBonus} from '../docs/.vitepress/theme/utils/undergroundBoxBorrow.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';

const plain=x=>JSON.parse(JSON.stringify(x));
const templates=()=>loanPool().filter(m=>m.id<=35);
const config=({base,first,report},count=10)=>({box:base.box,night:false,report,trips:first,count,workerLimit:1});
test('complete seeded trios, distinct guests, borrower dex, accepted moves and warm reuse',async t=>{
  const requests=[],f=fixture(4);
  const cycle=createLoanCycle({workerFactory:messages({requests}),templates});
  t.after(cycle.dispose);
  const q=config(f),choices=await cycle.prepare(q);
  assert.equal(requests.length,40);
  for(const base of f.first){
    const list=choices[base.slot];
    assert.equal(list.length,11);
    assert.equal(new Set(list.map(t=>t.loan.id)).size,11);
    assert(list.includes(base));
    for(const trip of list.filter(t=>t.swap)){
      assert.equal(trip.trials,100);
      assert.deepEqual(trip.bans,base.bans);
      assert.equal(trip.order[0],base.order[0]);
      assert.equal(trip.order[2],base.order[2]);
      assert.equal(trip.loan.owner,base.loan.owner);
      assert.notEqual(trip.loan.id,base.loan.id);
      const team=tripMembers(f.base.box,trip);
      assert.deepEqual(team.map(m=>m.ban),base.bans);
      assert.equal(team[1].source,'loan');
      assert.deepEqual(team[2].restore,base.slot===1?f.base.box.mons[3].ban:[]);
      const req=boxTripRequest(f.base.box,trip,{night:false,seed:12345});
      assert(requests.some(r=>r.boxClock&&r.target===req.target&&r.fromFloor===req.fromFloor&&r.runs===req.runs&&
        r.seed===req.seed&&r.night===req.night&&JSON.stringify(r.team)===JSON.stringify(req.team)));
      const raw=lootModel()(trip.fromFloor,{counts:trip.terminal,n:100});
      assert.equal(trip.shards,raw.shards*1.15);
      assert.deepEqual(trip.geodes,raw.geodes);
    }
  }
  assert.deepEqual(await cycle.prepare(q),choices);
  assert.equal(requests.length,40);
  await cycle.prepare({...q,night:true});
  assert.equal(requests.length,80);
});

test('all five counts keep the exact day action even with a higher single-trip offer',async t=>{
  const f=fixture(),requests=[],q=config(f);
  const cycle=createLoanCycle({workerFactory:messages({requests})});
  t.after(cycle.dispose);
  const snapshot=plain(f.report),wave=currentWave({trips:f.first},0);
  const baseline=dispatch(f.initial,null,wave);
  for(const count of [0,1,3,5,10]){
    const rows=await cycle.prepare({...q,count});
    if(!count)assert.equal(requests.length,0);
    const selected=f.first.map(base=>{
      const list=rows[base.slot]??[base];
      assert.equal(list.length,count+1);
      assert.equal(list[0],base);
      assert.equal(list.slice(1).every(x=>!!x.swap),true);
      return list[0];
    });
    const pending=dispatch(f.initial,null,currentWave({trips:selected},0));
    assert.deepEqual(pending,baseline);
    assert.equal(pending.history[0].loanSwaps,undefined);
    assert.deepEqual(plain(f.report),snapshot);
    if(count===10)assert(rows[0].some(t=>t.eq>rows[0][0].eq));
  }
  assert.equal(requests.length,40);
});

test('a saved plan remains first even without comparable historical trial data',async t=>{
  const f=fixture(),q=config(f,1),requests=[];
  const cycle=createLoanCycle({workerFactory:messages({requests}),templates:()=>loanPool().filter(m=>m.id===389)});
  t.after(cycle.dispose);
  const legacy={...f.first[1],terminal:undefined};
  for(const focus of ['stones','candy','balanced']){
    const result=await cycle.prepare({...q,trips:[legacy],report:{...q.report,focus}});
    assert.equal(result[0][0],legacy);
    assert.equal(result[0][1].loan.id,389);
  }
  assert.equal(requests.length,1);
});

test('time-aware ranking applies only to alternates, including the other bay and strict cutoff',async t=>{
  const f=fixture(),q=config(f,1),requests=[];
  const cycle=createLoanCycle({workerFactory:messages({requests}),templates:()=>loanPool().filter(m=>[30,389].includes(m.id))});
  t.after(cycle.dispose);
  const sibling={...f.first[0],protected:true};
  const options=now=>cycle.prepare({...q,now,trips:[sibling,f.first[1]]});
  const ample=await options(1440-63-1/60000);
  assert.equal(ample[0][0],f.first[1]);
  assert.equal(ample[0][1].loan.id,389);
  const tight=await options(1440-63);
  assert.equal(tight[0][0],f.first[1]);
  assert.equal(tight[0][1].loan.id,30);
  assert.equal(tight[1],undefined);
  assert.equal((await options(1440-52))[0][0],f.first[1]);
  assert.equal(requests.length,2);
});

test('cold log validates actual changed guests, cumulative clock and subsequent edges',async t=>{
  const f=fixture(),{base,initial,report,first}=f;
  const cycle=createLoanCycle({workerFactory:messages(),templates});
  t.after(cycle.dispose);
  const options=await cycle.prepare(config(f,3));
  const chosen=[options[1].find(t=>t.swap),options[0].filter(t=>t.swap)[1]];
  const pending=dispatch(initial,null,currentWave({trips:chosen},0));
  pending.draws=['meteor','lush','flooded','ancient'];
  const log=plain({...claim(base,plain(pending)),replay:anchor(initial,null,'income')});
  const input=playRequest(base,log);
  assert.equal(originalKey(base,log),replayKey(initial));
  assert.deepEqual(log.history[0].trips.map(t=>t.order),[chosen[1].order,chosen[0].order]);
  assert.equal(log.minute,waveDuration(chosen));
  const cold=structuredClone(report);
  const next=continuation(cold,log,input,{actionsOnly:true});
  assert.equal(next.income.count,1);
  assert.deepEqual(next.income.trips,next.easy.trips);
  const original=dispatch(initial,null,currentWave({trips:first},0));
  const before={...claim(base,{...original,draws:pending.draws}),replay:log.replay};
  assert.deepEqual(next.income.trips,continuation(report,before,playRequest(base,before),{actionsOnly:true}).income.trips);
  assert.throws(()=>dispatch(input,log,[{...first[1],theme:'meteor'}]),/REUSED_TODAY/);
  assert.throws(()=>dispatch(input,log,next.income.trips,1440-next.income.trips[0].minutes),/DAY_EXPIRED/);
  for(const mutate of [
    w=>delete w.loanSwaps,w=>w.loanSwaps[0].clock.pop(),w=>w.loanSwaps[0].clock[0]++,
    w=>w.loanSwaps[0].binding+='x',w=>w.loanSwaps[0].id=289,w=>w.loanSwaps.reverse().fill(w.loanSwaps[0]),
    w=>w.trips[0].order.reverse(),w=>w.trips[0].loan.owner='assumed_21',w=>w.trips[0].bans[0]=[],
    w=>w.trips[1].fb=0,w=>w.trips[1].eq++,w=>w.duration++
  ]){
    const bad=plain(log);
    mutate(bad.history[0]);
    assert.equal(continuation(cold,bad,input),undefined,String(mutate));
  }
  assert.equal(continuation(cold,log,{...input,night:true}),undefined);
  assert.equal(continuation({...cold,seeds:{verify:456}},log,input),undefined);
});

test('disabled, owned-only and sent trips do not even read the pool, shortage does not duplicate colours',async t=>{
  let reads=0;
  const f=fixture(0),q=config(f),requests=[];
  const cycle=createLoanCycle({workerFactory:messages({requests}),templates:()=>{reads++;return templates().filter(m=>m.id===3);}});
  t.after(cycle.dispose);
  assert.deepEqual(await cycle.prepare({...q,count:0}),{});
  assert.deepEqual(await cycle.prepare({...q,trips:[{...q.trips[0],loan:null},{...q.trips[1],protected:true}]}),{});
  assert.equal(reads,0);
  const rows=await cycle.prepare(q);
  assert.equal(rows[0].length,2);
  assert.equal(rows[1].length,2);
  assert.equal(requests.length,2);
  const chosen=[rows[0].find(t=>t.swap),rows[1].find(t=>t.swap)];
  assert.notEqual(chosen[0].loan.owner,chosen[1].loan.owner);
  assert.doesNotThrow(()=>dispatch(f.initial,null,chosen));
});

test('cancel terminates the message channel, late responses cannot overwrite the next wave',async t=>{
  const f=fixture(),q=config(f,1);
  let unblock,released=0;
  const started=new Promise(resolve=>{unblock=resolve;});
  const cycle=createLoanCycle({workerFactory:messages({wait:unblock,closed:()=>released++}),templates});
  t.after(cycle.dispose);
  const pending=cycle.prepare(q);
  const late=await started;
  cycle.cancel();
  late();
  assert.equal(await pending,undefined);
  assert.equal(released,1);
  assert.deepEqual(await cycle.prepare({...q,count:0}),{});
});

test('one-bay route: commit only the collected wave, then edit, undo and restore from the stored prefix',async t=>{
  const f=fixture(),props={...f.base,borrowTier:1,report:f.report,target:{themes:['volcanic']}};
  const plan={count:2,branches:{opening:['volcanic'],nodes:{
    '':{trips:[f.first[1]]},'3':{trips:[f.first[0]]},'11':{trips:[{...f.first[0],theme:'meteor'}]}
  }}};
  const cycle=createLoanCycle({workerFactory:messages(),templates});
  t.after(cycle.dispose);
  let state=initialBranch();
  const read=()=>loanBranchView(plan,plain(state),props);
  const view=read(),choices=await cycle.prepare({...config(f,1),trips:view.trips});
  const sent={...choices[0].find(t=>t.swap),ordinal:0};
  state=confirmLoanBranch(state,advanceBranch(view,state),view,[sent]);
  assert.equal(read().waves[0].trips[0].loan.id,sent.loan.id);
  state=confirmLoanBranch(state,editBranch(read(),state,0,'dark'),read(),[]);
  assert.equal(read().trips[0].start,sent.minutes);
  const later=await cycle.prepare({...config(f,1),trips:read().trips});
  state=confirmLoanBranch(state,editBranch(read(),state,0,'meteor'),read(),[{...later[0].find(t=>t.swap),ordinal:1}]);
  assert.equal(read().trips[0].theme,'meteor');
  assert.equal(read().trips[0].loan.id,289);
  state=confirmLoanBranch(state,previousBranch(state),read(),[]);
  assert.equal(read().trips[0].loan.id,289);
});

test('standard and deep use the complete timed verification range with identical move slots',async t=>{
  const f=fixture(),requests=[];
  const cycle=createLoanCycle({workerFactory:messages({requests}),templates:()=>templates().filter(m=>m.id===3)});
  t.after(cycle.dispose);
  for(const [quality,n] of [['standard',1000],['deep',10000]]){
    const q=config(f,1);
    const rows=await cycle.prepare({...q,report:{...f.report,quality},trips:[q.trips[1]]});
    const trip=rows[0].find(t=>t.swap);
    assert.equal(trip.clock.length,n);
    assert.equal(trip.trials,n);
    assert.equal(requests.length,n/100);
    assert.deepEqual(requests.map(x=>x.seed),Array.from({length:n/100},(_,i)=>12345+i*100));
    const request=boxTripRequest(f.base.box,trip,{seed:12345,night:false});
    const transferred=teamSimulation({version:1,request}).request;
    assert.deepEqual(transferred.team.map(m=>m.ban),trip.bans);
    assert.equal(transferred.team[1].source,'loan');
    assert.equal(transferred.team[1].id,trip.loan.id);
  }
});

test('all five friendship settings reuse combat only, never prices, and only the fixed owners can be used',async t=>{
  const requests=[],cycle=createLoanCycle({workerFactory:messages({requests}),templates:()=>templates().filter(m=>m.id===3)});
  t.after(cycle.dispose);
  const results=[];
  for(let tier=0;tier<tierBonus.length;tier++){
    const f=fixture(tier);
    const options=await cycle.prepare({...config(f,1),trips:[f.first[1]]});
    const trip=options[0].find(t=>t.swap);
    assert.equal(trip.fb,tierBonus[tier]);
    results.push(trip);
  }
  assert.equal(requests.length,1);
  for(const trip of results){
    assert.equal(trip.shards,results[0].shards*(1+trip.fb));
    assert.deepEqual(trip.geodes,results[0].geodes);
  }
  const f=fixture();
  f.base.box.mons[1].id=3;
  f.base.box.mons[1].shiny=false;
  const other=await cycle.prepare({...config(f,1),trips:[f.first[1]]});
  assert.equal(other[0].find(t=>t.swap).loan.shiny,true);
  assert.equal(requests.length,2);
});

test('invalid or partial clocks never become a usable guest result',async t=>{
  const f=fixture();
  const cycle=createLoanCycle({templates,workerFactory:()=>({
    postMessage({jobId,revision,block,input:{seed,runs:n}}){
      queueMicrotask(()=>this.onmessage({data:{jobId,revision,block,result:{n,seed,counts:{190:n},clock:[1000]}}}));
    },terminate(){}
  })});
  t.after(cycle.dispose);
  await assert.rejects(cycle.prepare(config(f,1)),/INVALID_BATCH/);
});
