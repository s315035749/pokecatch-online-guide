import assert from 'node:assert/strict';
import test from 'node:test';
import {example,nodeSolver} from './box-underground-example.mjs';
import {themes as current,planWaves,waveContext} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import {shortlistRosters} from '../docs/.vitepress/theme/utils/undergroundBoxRosters.mjs';
import {restoreDispatch,waveGroups,conditions,freshDay} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import daily from '../docs/.vitepress/data/underground-daily-batches.json' with {type:'json'};

import {route} from './box-underground-path.mjs';

// The archived public routes used the first six themes only.
const themes=current.slice(0,6);
function subsets(pool,n){
  if(!n)return [[]];
  return pool.flatMap((k,i)=>subsets(pool.slice(i+1),n-1).map(rest=>[k,...rest]));
}

// Enumerate the actual missing sets separately from the planner's union
// of unavailable caves. The four-bay oracle matches verify-ug-waves.py.
function verify(opening,waves){
  const absent=themes.length-opening.length;
  let branches=[themes.filter(k=>!opening.includes(k))];
  for(const sent of waves){
    assert.equal(new Set(sent).size,sent.length);
    assert.ok(sent.length>0&&sent.length<=opening.length);
    branches=branches.flatMap(missing=>{
      assert.ok(sent.every(k=>!missing.includes(k)),JSON.stringify({opening,missing,sent}));
      if(sent.length>=absent)return subsets(sent,absent);
      return subsets(missing,absent-sent.length).map(tail=>sent.concat(tail));
    });
  }
  return branches.length;
}

test('the independent branch check reproduces both public profiles on all 15 openings',()=>{
  for(const profile of Object.values(daily.profiles)){
    const byId=new Map(profile.teams.map(row=>[row.id,row.key]));
    for(const r of profile.routes){
      const opening=themes.filter(k=>!r.missing.includes(k));
      assert.equal(verify(opening,r.waves.map(w=>w.map(id=>byId.get(id)))),r.verifiedBranches);
    }
  }
});

function checkPlan(opening,plan){
  const groups=waveGroups(plan);
  assert.equal(new Set(plan.trips.flatMap(t=>t.order)).size,plan.count*3);
  assert.equal(plan.conditional,false);
  let now=0;
  for(const group of groups){
    assert.equal(group.start,now);
    now+=Math.max(...group.trips.map(t=>t.minutes));
    for(const trip of group.trips){
      assert.equal(trip.start,group.start);
      assert.equal(trip.claim,now);
      if(group.wave===0)assert.equal(opening[trip.slot],trip.theme);
    }
  }
  assert.equal(plan.minutes,now);
  assert.equal(plan.visits,groups.length);
  verify(opening,groups.map(g=>g.trips.map(t=>t.theme)));
}

test('archived six-cave schedules cover every three- and four-bay opening',()=>{
  const rows=new Map(themes.map((theme,i)=>[theme,Array.from({length:10},(_,j)=>({
    theme,order:[0,1,2].map(k=>String(3*j+k)),packed:true,eq:100-(i+j)%7,
    minutes:15+2*i+j,shards:10,geodeEq:20,geodes:[0,0,0,0,0]
  }))]));
  for(const slots of [3,4])for(const opening of subsets(themes,slots)){
    const initial={bays:opening.map(theme=>({theme})),now:0,trips:[],used:new Set(),eq:0,wave:0};
    for(const easy of [false,true]){
      const plan=planWaves(initial,rows,{waves:waveContext(initial,themes),limit:10,width:12,window:1440,easy});
      assert.equal(plan.count,10);
      if(easy)assert.equal(plan.visits,slots===4?3:4);
      checkPlan(opening,plan);
    }
  }
});

const fresh=opening=>({bays:opening.map(theme=>({theme})),now:0,trips:[],used:new Set(),eq:0,wave:0});
const row=(theme,keys,eq,minutes=15)=>({theme,order:keys.split(''),eq,minutes,shards:eq,geodeEq:0,geodes:[]});

test('when a wave returns, use the visible bay indices even after wave zero',()=>{
  for(const slots of [3,4]){
    const opening=themes.slice(0,slots),last=opening.at(-1);
    const initial={...fresh(opening),now:40,wave:1};
    const plan=planWaves(initial,new Map([[last,[row(last,'abc',10)]]]),{limit:1,width:12,window:120});
    assert.equal(plan.trips[0].wave,1);
    assert.equal(plan.trips[0].slot,slots-1);
  }
});

test('three bays cannot fall back to random refresh when a cave is missing or a return is partial',async t=>{
  const solver=nodeSolver();t.after(()=>solver.close());
  const q=example(9,3);
  const missing=await solver.start({...q,target:{themes:['flooded','dark']}}).result;
  assert.equal(missing.reason,'WAIT_FOR_WAVE_OR_CAVES');
  const trips=[0,1].map(i=>({...row(q.target.themes[i],'abc',10),fromFloor:1,start:0,end:15+i,
    claim:15+i,slot:i,wave:0,order:[0,1,2].map(k=>'12:'+(3*i+k))}));
  const resume={revision:q.revision,now:15,trips};
  const kept=structuredClone(resume);
  assert.equal((await solver.start({...q,resume}).result).reason,'WAIT_FOR_WAVE_OR_CAVES');
  assert.deepEqual(resume,kept);
});

test('a low-ranked trio frees two better teams and verification can change the selected start',()=>{
  const opening=themes.slice(0,4),[a,b,c]=opening;
  const initial=fresh(opening);
  const decoys='mnopqr'.split('').map((id,i)=>row(a,'ad'+id,100-i));
  const reserve=row(a,'ghi',40);
  const alternatives=[row(a,'xyz',1),reserve,row(b,'abc',90),row(c,'def',85)];
  const {finalists}=shortlistRosters([...decoys,...alternatives],waveContext(initial).profiles(3),3,6000,true);
  assert.ok(finalists.includes(reserve));
  const verified=finalists.map(t=>({...t,fromFloor:1}));
  verified.push({...reserve,fromFloor:50,eq:45,minutes:35});
  const map=new Map(opening.map(k=>[k,verified.filter(t=>t.theme===k)]));
  for(const [window,eq,from] of [[30,215,1],[40,220,50]]){
    const plan=planWaves(initial,map,{limit:3,width:32,window});
    assert.equal(plan.eq,eq);
    assert.equal(plan.trips[0].fromFloor,from);
    checkPlan(opening,plan);
  }
});

test('reuse a profitable cave only after it is guaranteed, or finish in fewer visits',()=>{
  const opening=themes.slice(0,4),[a,b,c]=opening,d=themes[4],e=themes[5];
  const map=new Map([[a,[row(a,'abc',100),row(a,'def',99)]],[b,[row(b,'ghi',80)]],
    [c,[row(c,'jkl',5)]],[d,[row(d,'mno',70)]],[e,[row(e,'pqr',60)]]]);
  const options={waves:waveContext(fresh(opening),themes),limit:5,window:100,width:32};
  const income=planWaves(fresh(opening),map,options);
  assert.equal(income.eq,409);
  assert.equal(income.visits,3);
  const easy=planWaves(fresh(opening),map,{...options,easy:true});
  assert.equal(easy.eq,315);
  assert.equal(easy.visits,2);
  for(const plan of [income,easy])checkPlan(opening,plan);
});

test('opening from the screenshot produces a full verified day and preserves an old first dispatch',async t=>{
  const solver=nodeSolver();t.after(()=>solver.close());
  const q=example(30,4);
  const opening=['dark','crystal','galleries','ancient'];
  const form={...freshDay(q.box),simulation:true,returned:true,themes:opening};
  const input={...q,...conditions(form,q.box)};
  const report=await solver.start(input).result;
  assert.equal(report.forecast,'refresh-branches');
  assert.deepEqual(report.easy.sizes,[4,4,2]);
  assert.equal(report.easy.branches.paths,4900);
  for(const plan of [report.income,report.easy]){
    assert.equal(plan.count,10);
    assert.equal(new Set(route(plan).flatMap(t=>t.order)).size,30);
    assert.equal(plan.trips.length,plan.sizes[0]);
    assert(plan.trips.every(t=>t.slot===opening.indexOf(t.theme)&&t.clock.length===100));
  }
  assert.ok(report.income.today.scheduled.eq>=report.easy.today.scheduled.eq-1e-8);
  assert.ok(report.easy.visits<=report.income.visits);
  const {revision}=q;
  const trip={...report.easy.trips.find(t=>t.wave===0&&t.slot===2),wave:0,slot:2,theme:'galleries',
    start:0,minutes:178,end:178,claim:178,protected:true,projectedNext:'flooded',replay:{night:false,seed:23001}};
  const saved={revision,form,pending:{revision,trips:[trip],now:0},collected:[]};
  const restored=restoreDispatch(saved);
  assert.equal(restored.pending,undefined);
  assert.equal(saved.form.resume,null);
  const resumed=await solver.start({...q,...conditions(restored.form,q.box)}).result;
  assert.equal(resumed.forecast,'refresh-branches');
  for(const plan of [resumed.income,resumed.easy]){
    assert.equal(plan.count,10);
    assert.deepEqual(plan.trips[0].order,trip.order);
    assert.equal(plan.trips.length,1);
    assert.equal(plan.sizes[0],1);
    for(let i=0;i<8;i++){
      const trips=route(plan,i);
      assert.equal(trips[1].start,178);
      assert.equal(new Set(trips.flatMap(t=>t.order)).size,30);
    }
  }
});
