import test from 'node:test';
import assert from 'node:assert/strict';
import {branchGraph,branchTable,branchTrips} from '../docs/.vitepress/theme/utils/undergroundBoxBranches.mjs';
import {example} from './box-underground-example.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {waveContext,planWaves} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import {goalModel} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {screenKey,nextScreens,themeKeys} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';

test('twelve-cave counters retain the two highest indices and distinguish equal old memo keys',()=>{
  const opening=['meteor','hideout','frozen','lush'];
  const initial={bays:opening.map(theme=>({theme})),now:0,wave:0,trips:[],used:new Set(),eq:0};
  const waves=waveContext(initial);
  // 1*64+65 and 2*64+1 used to share one memo entry.
  assert.equal(waves.layouts(65,1).size,2);
  assert.equal(waves.layouts(1,2).size,0);
  const profile=waves.profiles(4);
  for(const key of themeKeys)assert.equal(profile.caps[key],Number(opening.includes(key)));
  const rows=new Map(opening.map((theme,i)=>[theme,[{theme,order:['a'+i,'b'+i,'c'+i],minutes:2,
    eq:1,shards:1,geodeEq:0,geodes:[0,0,0,0,0]}]]));
  const plan=planWaves(initial,rows,{waves,limit:4,width:8,window:5});
  assert.deepEqual(plan.trips.map(t=>t.theme),opening);
  assert.equal(plan.visits,1);
});

for(const [slots,count,paths] of [[1,8,11**7],[2,9,45**4],[3,10,84**3],[4,10,4900],[4,6,70],[4,3,1]]){
  test('fixed wave policy covers '+slots+' bays and '+count+' departures',()=>{
    const opening=themeKeys.slice(-slots).reverse();
    const graph=branchGraph(opening,count);
    assert.equal(graph.paths,paths);
    assert.equal(graph.layers.at(-1).reduce((n,x)=>n+x.ways,0),paths);
    const rows=graph.layers.map((layer,wave)=>layer.map(x=>x.screen.slice(0,count-wave*slots)
      .map((theme,slot)=>({theme,wave,slot,minutes:2}))));
    const branches=structuredClone(branchTable(graph,rows));
    if(slots===4&&count===10)assert.equal(Object.keys(branches.nodes).length,4971);
    if(slots<4)assert.ok(branches.byWave.every(layer=>Object.keys(layer).length<=[0,12,66,220][slots]));
    const screens=[];
    let i=0;
    for(const layer of graph.layers.slice(1)){
      i=layer.findIndex(x=>x.parents.includes(i));
      screens.push([...layer[i].screen].reverse());
    }
    const path=branchTrips({branches},screens);
    assert.equal(path.length,count);
    for(const t of path)assert.equal(t.theme,[opening,...screens][t.wave][t.slot]);
    assert.throws(()=>branchTrips({branches},[opening]),/INVALID_REFRESH/);
    assert.ok(screenKey(opening).includes('11'));
  });
}

test('yield keeps two idle bays and covers all 28 × 70 observed continuations before midnight',async t=>{
  const q=example(30,4);
  q.mode='underground';q.target.starts=[1];
  const opening=q.target.themes=['meteor','hideout','industrial','frozen'];
  const solver=createRecommendationSolver('underground',{workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {seed,runs:n,target}=msg.input;
      const quick=opening.slice(0,2).includes(target),f=quick?10:1,ms=(quick?2:5)*60000;
      const result={seed,n,counts:{[f]:n},exits:0,turns:0,damage:0,wins:0,
        totalDurationMs:ms*n,clock:Array(n).fill(ms*1024+f)};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  q.windowMinutes=5;
  const events=[];
  const r=await solver.start(q,e=>events.push(e)).result;
  assert.equal(r.status,'complete');
  assert.equal(r.forecast,'refresh-branches');
  assert.deepEqual(r.easy.sizes,[4,4,2]);
  assert.deepEqual(r.income.sizes,[2,4,4]);
  assert.equal(r.income.branches.paths,1960);
  assert.equal(r.easy.branches.paths,4900);
  assert.equal(Object.keys(r.income.branches.nodes).length,1989);
  assert.deepEqual(new Map(r.coverage.comparisons.map(p=>[p.sizes.join(''),p.paths])),new Map([
    ['442',4900],['244',1960],['343',3920],['424',1960],['433',3920],['334',3136],['1441',39200]
  ]));
  assert.equal(r.easy.today.scheduled.count,0);
  assert.equal(r.income.today.scheduled.count,2);
  assert(r.income.today.scheduled.eq>r.easy.today.scheduled.eq);
  assert.equal(r.income.today.estimated,false);
  const model=goalModel(r.goal,r.profile);
  assert.equal(model.project(r.income,0,2).scheduled.count,0);
  assert.equal(model.project(r.income,0,2+1/60000).scheduled.count,2);
  assert.equal(r.income.trips.length,2);
  assert.equal(r.income.returns[0],2);
  assert(events.every(e=>!e.provisional&&!e.income&&!e.easy));
  assert.equal(events.at(-1).phase,'finalize');
  const before=structuredClone(r.income.trips);
  const screens=nextScreens(opening,before.map(t=>t.theme));
  assert.equal(screens.length,28);
  let paths=0,eq=0;
  const cached=await solver.start(q).result;
  assert.equal(cached.cached,true);assert.equal(cached.computed,0);
  for(const screen of screens){
    const second=[...screen.filter(k=>!opening.includes(k)).reverse(),...opening.slice(2)];
    const prefix=branchTrips(cached.income,[second]);
    assert.deepEqual(prefix.slice(0,2),before);
    assert.equal(prefix.length,6);
    assert.throws(()=>branchTrips(r.income,[[second[0],second[1],second[3],second[2]]]),/INVALID_REFRESH/);
    for(const third of nextScreens(second)){
      const route=branchTrips(cached.income,[second,third]);
      assert.deepEqual(route.slice(0,6).map(t=>t.order),prefix.map(t=>t.order));
      assert.equal(new Set(route.flatMap(t=>t.order)).size,30);
      assert(route.every(t=>[opening,second,third][t.wave][t.slot]===t.theme));
      eq+=route.reduce((s,t)=>s+t.eq,0);
      paths++;
    }
  }
  assert.equal(paths,1960);
  assert(Math.abs(eq/paths-r.income.today.full.eq)<1e-8);
  assert.deepEqual(r.income.trips,before);
});
