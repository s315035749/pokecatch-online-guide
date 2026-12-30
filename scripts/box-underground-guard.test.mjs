import assert from 'node:assert/strict';
import test from 'node:test';
import {comparePolicies,compareRemainder} from '../docs/.vitepress/theme/utils/undergroundBoxCompare.mjs';
import {goalModel} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {example} from './box-underground-example.mjs';
import {reviewContinuation} from '../docs/.vitepress/theme/utils/undergroundBoxReview.mjs';
import {price} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';

const goal={stones:[3,4],candy:true};
function priced(floors,goal){
  const model=goalModel(goal,{}),n=floors.length;
  const t={trials:n,clock:floors,fromFloor:1};
  const values=floors.map(f=>model.endpoint(t,f));
  const mean=xs=>xs.reduce((a,b)=>a+b,0)/n;
  const scores=values[0].scores.map((_,i)=>mean(values.map(x=>x.scores[i])));
  const errors=scores.map((y,i)=>Math.sqrt(mean(values.map(x=>(x.scores[i]-y)**2))/(n-1)));
  const full={scores,errors,candy:mean(values.map(x=>x.candy))};
  const node={trips:[t],children:[]};
  return {n,count:1,visits:1,minutes:1,branches:{root:0,nodes:new Map([[0,node]])},
    today:{full,scheduled:full,remaining:1200,complete:1}};
}
const panel=f=>Array(100).fill(f);
test('only explicit last-wave confirmation may recover a disputed change, never across a state change',async()=>{
  const base=example(30,4);
  Object.assign(base,{mode:'underground',context:{simulation:true,snapshot:'new-day',goal},undergroundFocus:'stones'});
  Object.assign(base.target,{slots:4,maxTrips:10,starts:[1]});
  const state={base,log:null,card:'income'};
  const graph=(first,last,index)=>{
    const trip={theme:base.target.themes[0],slot:0,fromFloor:1,minutes:1,eq:1,
      order:[index,index+1,index+2].map(i=>'12:'+i),bans:[[],[],[]],trials:100,
      clock:[first,...panel(last).slice(1)].map(f=>60000*1024+f),terminal:{[first]:1,[last]:99}};
    return {root:0,remaining:1,nodes:new Map([[0,{offset:0,trips:[trip],children:[]}]])};
  };
  const before=graph(180,100,0),after=graph(190,140,3);
  const report={revision:12,quality:'quick',goal,focus:'stones',profile:{},seeds:{screen:13001,verify:23001},
    dynamic:{branches:after}};
  const replay={originalKey:()=>1,continuation:()=>({income:price(before,goal,{},1440)}),
    follow:()=>({graph:before,cursor:0})};
  const run=confirmation=>reviewContinuation({read:()=>state,lookup:async()=>report,solve:async()=>report,replay,confirmation});
  const fit=await run();
  assert.equal(fit.matched.gain.reason,'PRIMARY_UNCERTAIN');
  assert.equal(fit.suggestion,null);
  const seed=50001;
  async function scan(revision,jobs,parts){
    assert.equal(revision,12);
    assert.deepEqual(parts,[{seed,runs:100}]);
    assert.deepEqual(jobs.map(x=>x.team.map(m=>m.id)),[base.box.mons.slice(0,3),base.box.mons.slice(3,6)].map(team=>team.map(m=>m.id)));
    assert(jobs.every(x=>x.autoSwitch&&x.boxClock&&x.fromFloor===1));
    return {status:'complete',stats:[100,190].map(f=>({clock:panel(60000*1024+f),n:100,counts:{[f]:100}}))};
  }
  for(const other of [12999,23050])await assert.rejects(run({seed:other,scan}),/INVALID_CONFIRMATION_SEEDS/);
  const checked=await run({seed,scan});
  assert.equal(checked.suggestion.gain.reason,'CONFIRMED_PRIMARY');
  assert.equal(checked.matched.gain.improves,false);
  assert.deepEqual(checked.original,fit.original);
  assert.equal(checked.suggestion.report,report);
  assert.equal((await run({seed,scan:async()=>({status:'cancelled'})})).status,'cancelled');
  assert.equal((await run({seed,scan:async(...args)=>{state.card='easy';return scan(...args);}})).status,'stale');
});
test('a lower or uncertain primary is not a reason to change a frozen Box policy',()=>{
  const a=priced([180,...panel(100).slice(1)],goal);
  const model=goalModel(goal,{});
  for(const b of [priced(panel(140),goal),priced([190,...panel(140).slice(1)],goal)]){
    const first=comparePolicies(goal,'stones',model,a,b);
    assert.equal(first.improves,true);
    assert.equal(first.paired[0].sign,0);
    assert.equal(first.paired[1].sign,1);
    const result=compareRemainder({goal,profile:{},focus:'stones'},a,b);
    assert.equal(result.improves,false);
    assert.equal(result.reason,'PRIMARY_UNCERTAIN');
    assert.deepEqual(result.paired,first.paired);
  }
});
test('a primary gain can still be offered for candy, stone, all-tier and balanced objectives',()=>{
  for(const [selected,focus] of [[goal,'stones'],[goal,'candy'],[goal,'balanced'],
      [{stones:[0,1,2,3,4],candy:false},'balanced'],[{stones:[],candy:true},'balanced']]){
    const a=priced(panel(155),selected),b=priced(panel(210),selected);
    assert.equal(compareRemainder({goal:selected,profile:{},focus},a,b).improves,true);
    assert.equal(compareRemainder({goal:selected,profile:{},focus},b,a).improves,false);
    assert.equal(compareRemainder({goal:selected,profile:{},focus},a,a).improves,false);
  }
});
