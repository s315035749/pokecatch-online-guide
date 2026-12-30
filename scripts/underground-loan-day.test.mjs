import assert from 'node:assert/strict';
import test from 'node:test';
import {dayFixture,menu} from './underground-loan-day.mjs';
import {fixture,messages} from './underground-loan-fixture.mjs';
import {createLoanCycle} from '../docs/.vitepress/theme/utils/undergroundLoanCycle.mjs';
import {chooseGoal} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {price,fromOriginal} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';
import {anchor,continuation} from '../docs/.vitepress/theme/utils/undergroundReplay.mjs';
import {currentPlans,currentWave,dispatch,claim,playRequest,refreshChoices,finished}
  from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';

test('both day recommendations and their ten dispatches survive all alternate counts and cold reads',async t=>{
  const {report,base,initial}=await dayFixture();
  const plans=currentPlans(report,base.target.themes);
  assert.equal(report.dynamic.count,10);
  assert.equal(report.dynamic.trips[0].loan.id,389);
  assert.deepEqual(plans.easy.sizes,[4,4,2]);
  const {goal,profile,focus}=report;
  const quoted=[report.dynamic.branches,fromOriginal(report.easy)].map(branches=>({
    branches,...price(branches,goal,profile,1440)
  }));
  assert.equal(chooseGoal(goal,quoted,false,focus),quoted[0]);
  for(const [i,id] of ['income','easy'].entries()){
    const plan=plans[id],quote=quoted[i];
    assert(Math.abs(quote.mass-1)<1e-9);
    assert(Math.abs(quote.today.scheduled.count-10)<1e-9);
    assert(Math.abs(quote.today.scheduled.candy-plan.today.scheduled.candy)<1e-8);
    assert(Math.abs(quote.today.scheduled.scores[0]-plan.today.scheduled.scores[0])<1e-8);
    const requests=[],cycle=createLoanCycle({workerFactory:messages({requests}),templates:menu});
    t.after(cycle.dispose);
    let original;
    for(const count of [0,1,3,5,10]){
      let log=null,step=plan;
      while(!log||!finished(log)){
        const input=playRequest(base,log),now=log?.minute??0;
        const options=await cycle.prepare({report,box:base.box,night:false,workerLimit:1,trips:step.trips,count,now});
        const selected=step.trips.map(t=>options[t.slot]?.[0]??t);
        assert.deepEqual(selected,step.trips);
        const pending=dispatch(input,log,currentWave({trips:selected},now));
        assert.equal(pending.history.at(-1).loanSwaps,undefined);
        const fresh=refreshChoices(pending);
        pending.draws=pending.draws.map(x=>x||fresh.pop());
        log=JSON.parse(JSON.stringify({...claim(base,pending),replay:log?.replay??anchor(initial,null,id)}));
        if(!finished(log))step=continuation(report,log,playRequest(base,log),{actionsOnly:true})[id];
      }
      const trips=log.history.flatMap(w=>w.trips);
      assert.equal(trips.length,10);
      assert.equal(new Set(trips.flatMap(t=>t.order)).size,30);
      assert(log.minute<1440);
      if(count===0){
        assert.equal(requests.length,0);
        original=log;
      }else assert.deepEqual(log,original);
    }
  }
});

test('better immediate loot can miss a later wave and must not override the winning day',async t=>{
  const {base,report,first}=fixture(),{goal,profile,focus}=report;
  const cycle=createLoanCycle({workerFactory:messages(),templates:()=>menu().filter(m=>m.id===389)});
  t.after(cycle.dispose);
  const window=95;
  const rows=await cycle.prepare({report,box:base.box,trips:first,night:false,count:1,now:1440-window,workerLimit:1});
  const alternate=rows[0].find(t=>t.swap);
  assert(alternate.eq>first[1].eq && alternate.minutes<window);
  const quote=trip=>{
    const branches=fromOriginal(structuredClone(report.easy));
    branches.nodes.get(branches.root).trips[1]=trip;
    // All 28 legal refreshes have the same valuable, 45-minute return.
    for(const key of branches.nodes.get(branches.root).children){
      const row=branches.nodes.get(key).trips[0];
      row.terminal={275:100};
      row.clock=Array(100).fill(row.minutes*60000*1024+275);
    }
    return {branches,...price(branches,goal,profile,window)};
  };
  const day=quote(first[1]),short=quote(alternate);
  assert(day.today.scheduled.count>2.99);
  assert(short.today.scheduled.count<2.01);
  assert.equal(chooseGoal(goal,[short,day],false,focus),day);
  assert.equal(rows[0][0],first[1]);
});
