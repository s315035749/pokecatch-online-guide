import test from 'node:test';
import assert from 'node:assert/strict';
import {createUndergroundSamples} from '../docs/.vitepress/theme/utils/undergroundBoxSamples.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {ranges} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {requestContext,orderedTeam,loanClock} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {example} from './box-underground-example.mjs';

const seeds={screen:13001,verify:23001};
const real=(input)=>simulateBatch(input);
function mock(posted,compute=real){
  return ()=>({terminate(){},postMessage(msg){
    posted.push(msg.input);
    const result=compute(msg.input);
    queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
  }});
}
function admitted(){
  const q=example(4,1);
  q.box.mons[3]={...q.box.mons[1]};
  const scope=requestContext({...q,mode:'underground'});
  const order=scope.stock.members.map(x=>x.key);
  return [[0,1,2],[0,3,2]].map(indices=>{
    const c=orderedTeam(scope,{order:indices.map(i=>order[i])});
    assert.equal(c.status,'ready');
    return {...c.condition,team:c.team};
  });
}
const prefix=[{seed:13001,runs:10},{seed:13011,runs:20},{seed:13031,runs:70}];

test('admitted duplicate bodies share only identical battle panels while roster keys stay distinct',async t=>{
  const posted=[],samples=createUndergroundSamples(mock(posted),{admitted:true});
  t.after(()=>samples.dispose());
  const [a,b]=admitted();
  assert.notEqual(a.team[1].key,b.team[1].key);
  const r=await samples.scan(1,[a,b],prefix,()=>{});
  assert.equal(r.computed,100);assert.equal(r.reused,100);
  assert.deepEqual(r.stats[0],r.stats[1]);
  const c={...b,team:b.team.map((m,i)=>i!==1?m:{...m,source:'loan',owner:'F2',loanKey:'x',key:'loan:1:F2:x',usedToday:false,points:80,regionOk:true})};
  const h=await samples.scan(1,[c],prefix,()=>{});
  assert.equal(h.computed,0);
  assert.deepEqual(h.stats[0],r.stats[0]);
  const raw=real({...c,seed:13001,runs:100});
  assert.deepEqual(raw.counts,r.stats[0].counts);
  assert.equal(posted.length,3);
  // Detailed traces retain the original role even though the current
  // clock now treats equal HP identically for both roles.
  const traces=[a,c].map(q=>({...q,underTiming:true,perSeed:true}));
  for(const part of [prefix[0],{seed:23001,runs:100}]){
    const key=q=>samples.panel(q,part).key;
    assert.equal(key(a),key(c));
    assert.ok(!key({...a,boxClock:true}).startsWith(loanClock+'/'));
    assert.ok(key({...c,boxClock:true}).startsWith(loanClock+'/'));
    assert.ok(key(traces[1]).startsWith(loanClock+'/'));
  }
  assert.equal((await samples.scan(1,traces,prefix.slice(0,1),()=>{})).computed,20);
  samples.clear();
  assert.equal((await samples.scan(2,[c],prefix,()=>{})).computed,100);
});

test('changes in order, origin floor, theme, training, bans, night or random stream never collide',async t=>{
  const samples=createUndergroundSamples(mock([],q=>({seed:q.seed,n:q.runs,counts:{[q.fromFloor]:q.runs},turns:1,damage:1,exits:0,wins:0})),{admitted:true});
  t.after(()=>samples.dispose());
  const [a]=admitted();
  const variants=[a,{...a,team:a.team.toReversed()},{...a,night:!a.night},{...a,target:'dark'},{...a,fromFloor:25},
    ...[{id:493},{shinyBonus:20},{level:2},{rank:5},{ban:['move']},{up:{def:33},h:'spe'}]
      .map(change=>({...a,team:[{...a.team[0],...change},...a.team.slice(1)]}))];
  const cold=await samples.scan(1,variants,prefix,()=>{});
  assert.equal(cold.computed,100*variants.length);
  assert.equal((await samples.scan(1,variants,ranges('quick','verify',seeds),()=>{})).computed,100*variants.length);
});

test('grouped screens reproduce original 10, 30, 100 seeds in both directions',async t=>{
  const all=createUndergroundSamples(mock([])),compact=createUndergroundSamples(mock([]),{admitted:true});
  t.after(()=>{all.dispose();compact.dispose();});
  const [a]=admitted();
  for(const [grade,n,cost] of [['quick',1,10],['standard',2,20],['deep',3,70],['standard',2,0],['quick',1,0]]){
    const ref=await all.scan(1,[a],ranges(grade,'screen',seeds),()=>{});
    const result=await compact.scan(1,[a],prefix.slice(0,n),()=>{});
    assert.equal(result.computed,cost);
    assert.equal(result.reused,ref.reused);
    assert.deepEqual(result.stats,ref.stats);
  }
});

test('solver preserves 100 screening and 10,000 independent final seeds',async t=>{
  const posted=[],solver=createUndergroundSolver({workerFactory:mock(posted,q=>({
    seed:q.seed,n:q.runs,counts:{150:q.runs},wins:0,exits:0,turns:1,damage:1
  }))});
  t.after(()=>solver.dispose());
  const q=example(3,1);
  q.target.starts=[1];q.quality='deep';q.windowMinutes=1440;
  const r=await solver.start(q).result;
  assert.equal(r.income.count,1);
  assert.equal(r.income.trips[0].trials,10000);
  assert.deepEqual([...new Set(posted.filter(x=>x.seed<23001).map(x=>x.runs))],[10,20,70]);
  assert.equal(new Set(posted.filter(x=>x.seed>=23001).map(x=>x.seed)).size,100);
  const hit=await solver.start(q).result;
  assert(hit.cached&&hit.computed===0);
});
