import {test} from 'node:test';
import assert from 'node:assert/strict';
import {example,nodeSolver} from './box-elite-example.mjs';
import {openRequest,recommendationReport} from '../docs/.vitepress/theme/utils/boxTeam/openMoves.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const config={rank:5,bonus:14,taste:true};
function request(borrow){
  return {...example(),mode:'elite',target:{id:150,tier:1},
    context:{simulation:true,linkTo:null,eliteRoster:borrow?'guest':'own',...borrow&&{eliteGuest:config}}};
}
test('both pre-run choices produce independent top tens with exact replay of each selected party',async()=>{
  const solver=nodeSolver();
  try{
    for(const borrow of [false,true,false]){
      const q=request(borrow);
      const result=recommendationReport(q,await solver.start(openRequest(q)).result);
      assert.equal(result.status,'complete');
      assert.equal(result.plans.length,10);
      assert.ok(result.plans[0].selected.rate>result.plans.at(-1).selected.rate);
      assert.equal(!!result.coverage.guestOrders,borrow);
      if(borrow)assert.equal(result.pilot.orders,result.coverage.guestOrders);
      const keys=new Set();
      for(const [i,plan] of result.plans.entries()){
        if(i)assert.ok(result.plans[i-1].selected.rate>=plan.selected.rate);
        assert.equal(plan.order.filter(k=>k.startsWith('loan:')).length,Number(borrow));
        const sim=boxSimulation(q,plan);
        const ids=sim.team.map(m=>m.id);
        keys.add(ids.sort((a,b)=>a-b).join(','));
        if(borrow)assert.equal(sim.team[plan.order.indexOf(plan.loan.key)].shinyBonus,14);
        assert.equal(simulateBatch(sim).wins,plan.selected.wins);
      }
      assert.equal(keys.size,10);
    }
  }finally{await solver.close()}
});
test('the chosen number caps independent verification for owned and guest teams',async()=>{
  const solver=nodeSolver();
  try{
    for(const borrow of [false,true]){
      const work=[];
      for(const count of [1,5,10]){
        const q=request(borrow);
        q.context.eliteTeamCount=count;
        const result=await solver.start(openRequest(q)).result;
        assert.equal(result.status,'complete');
        assert.equal(result.plans.length,count);
        assert.equal(result.coverage.finalists,count);
        for(const [i,p] of result.plans.entries()){
          assert.equal(p.selected.n,100);
          assert.equal(p.order.filter(k=>k.startsWith('loan:')).length,Number(borrow));
          if(i)assert.ok(result.plans[i-1].selected.rate>=p.selected.rate);
        }
        work.push(result.verification.computed+result.verification.reused);
      }
      assert.ok(work[0]<work[1]&&work[1]<work[2]);
    }
    for(const n of [0,2,11,'5',null]){
      const q=request(false);
      q.context.eliteTeamCount=n;
      assert.equal((await solver.start(q).result).reason,'INVALID_CONTEXT');
    }
  }finally{await solver.close()}
});

test('ineligible or missing guest cannot become an owned result, small inventories are not padded',async()=>{
  const solver=nodeSolver();
  try {
    const q=request(true);
    q.target={id:150,tier:5};
    q.context.eliteBest=5;
    assert.equal((await solver.start(q).result).reason,'NO_ELITE_GUEST');
    delete q.context.eliteGuest;
    assert.equal((await solver.start(q).result).reason,'INVALID_CONTEXT');
    const small=request(false);
    small.context.eliteTeamCount=5;
    small.box.mons=small.box.mons.slice(0,2);
    const out=await solver.start(small).result;
    assert.equal(out.status,'complete');
    assert.equal(out.plans.length,3);
  }finally{await solver.close()}
});
