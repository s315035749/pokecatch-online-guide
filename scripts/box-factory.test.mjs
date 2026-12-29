import assert from 'node:assert/strict';
import test from 'node:test';
import {example,nodeSolver} from './box-factory-example.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {requestContext,orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {partyIssue,moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {prepare,simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {receipts} from '../docs/.vitepress/theme/utils/candyBoxRewards.mjs';
import {openingSlots,profileRows,proposals,variants} from '../docs/.vitepress/theme/utils/candyBoxSearch.mjs';
import guide from '../docs/.vitepress/data/candy-guide-f43.json' with {type:'json'};
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};

function runner(t){
  const solver=nodeSolver();
  t.after(()=>solver.close());
  return solver;
}
function single(i=1){
  const q=example();
  q.box.mons=[q.box.mons[i]];
  return q;
}

test('unavailable, unknown, incompatible inputs and search exhaustion are distinct',async t=>{
  const s=runner(t),q=single();
  const check=async (extra,status,reason)=>{
    const row=await s.start({...q,...extra}).result;
    assert.deepEqual([row.status,row.reason],[status,reason]);
    return row;
  };
  for(const context of [{factoryRunning:true},{inCandy:['11:0']},{factoryIndex:0}])
    await check({context},'locked','FACTORY_BUSY');
  await check({context:{unlocked:false}},'locked','LOCKED');
  await check({context:{playedToday:true}},'locked','PLAYED_TODAY');
  await check({context:{todayType:'fire'}},'invalid','THEME_MISMATCH');
  const conditional=await check({context:{}},'pending','MISSING_CONTEXT');
  assert.equal(conditional.recommendation,undefined);
  assert.deepEqual(conditional.conditional.recommendation.order,['11:0']);
  const unknown=await check({context:{unlocked:true,borrowed:null}},'pending','MISSING_CONTEXT');
  assert.deepEqual(unknown.missing,['borrowed']);
  await check({maxCandidates:0},'not-found','BUDGET_EXHAUSTED');
  await check({seeds:{pilot:23002}},'invalid','INVALID_BUDGET');
  await check({seeds:{verify:13099}},'invalid','INVALID_BUDGET');
  await check({box:{...q.box,format:undefined}},'invalid','INVALID_BOX');
  await check({target:{...q.target,fromFloor:2}},'invalid','INVALID_TARGET');
  await check({target:{...q.target,date:'2027-02-29'}},'invalid','INVALID_TARGET');
  await check({context:{unlocked:true,borrowed:['11:0']}},'impossible','NO_LEGAL_TEAM');
});

test('real fields survive filtering, with a revision-scoped key even for equal IDs',async t=>{
  const q=example(),s=runner(t);
  const dex=Object.fromEntries(rules.pools.johto.slice(0,43).map(id=>[id,{shiny:1}]));
  const low={id:248,level:30};
  q.box=pickBox({link:{to:'johto'},mons:[low,{...low,reg:'kanto2'},
    {...low,shiny:true,level:91,rank:3,ban:['crunch'],taste:{up:{atk:3.303978,spe:6.4},h:'spa'}}],
    under:{slots:[{mons:[low]}]},pension:{mons:[{mon:low}]},dex});
  q.context.borrowed=['11:0'];
  const before=structuredClone(q);
  const {pool,recommendation:r}=await s.start(q).result;
  assert.deepEqual(pool.excluded.map(x=>x.reason).sort(),['BORROWED','DAYCARE','REGION','UNDERGROUND_BUSY']);
  assert.deepEqual(r.order,['11:2']);
  const m=r.team[0];
  assert.deepEqual([m.id,m.level,m.rank,m.shiny,m.shinyBonus,m.up.atk,m.h],[248,91,3,true,8,3.303978,'spa']);
  assert.deepEqual(q,before);
});

test('all sizes, color pairs, alternate forms and Mega/Primal exclusion',()=>{
  const q=example();
  q.box=pickBox({mons:[248,248,248,643,64602,70061,73821,47901,47902,212,6,94]
    .map((id,i)=>({id,level:100,shiny:i===2}))});
  const scope=requestContext(q),rows=scope.stock.members;
  const list=proposals(scope,profileRows(rows,{target:'water',night:false,date:q.target.date}),144);
  assert.deepEqual([...new Set(list.map(x=>x.order.length))].sort(),[1,2,3,4,5,6]);
  for(const p of list){
    assert.equal(partyIssue('candy',p.team),null);
    assert(p.team.every(m=>rows.includes(m)));
  }
  const pair=(i,j)=>orderedTeam(scope,{order:[rows[i].key,rows[j].key]});
  assert.equal(pair(0,1).reason,'DUPLICATE_FAMILY');
  assert.equal(pair(0,2).status,'ready');
  assert.equal(pair(3,4).reason,'TEAM_APART');
  assert.equal(pair(5,6).reason,'MEGA_LIMIT');
  assert.equal(pair(7,8).reason,'DUPLICATE_FAMILY');
  assert.equal(pair(5,10).status,'ready');
});

test('factory entry preserves real low levels and rank zero for Box and manual requests',()=>{
  const q=example('2027-02-17',false);
  const initial=structuredClone(q);
  const scope=requestContext(q);
  const order=scope.stock.members.slice(0,6).map(m=>m.key);
  const request=boxSimulation(q,{order,selected:{first:23001,n:100}});
  assert.deepEqual(request.team.map(m=>[m.id,m.level,m.rank,m.shiny]),
    q.box.mons.slice(0,6).map(m=>[m.id,m.level,0,false]));
  assert.equal(request.autoSwitch,false);
  assert.deepEqual(teamSimulation({version:1,request}).request.team,request.team);
  const manual={...request,team:[{id:248,level:12,rank:0,shiny:false,shinyBonus:0,taste:'',ban:[]}]};
  assert.deepEqual(teamSimulation({version:1,request:manual}).request.team,manual.team);
  assert.deepEqual(q,initial);
});

test('a Box without the public team still returns a legal ordered squad and both openings',async t=>{
  const q=example('2027-02-17',false),s=runner(t);
  const {r5}=guide.types.find(x=>x.type==='water');
  assert(r5.ids.some(id=>!q.box.mons.some(m=>m.id===id)));
  const {recommendation:p,work}=await s.start(q).result;
  assert.equal(p.order.length,6);
  assert.equal(orderedTeam(requestContext(q),p).status,'ready');
  assert.deepEqual(p.opening.single.field,p.order.slice(0,1));
  assert.deepEqual(p.opening.double.field,p.order.slice(0,2));
  assert.deepEqual(p.opening.double.bench,p.order.slice(2));
  assert(work.swaps>0&&work.finalists<work.orders);
  const fresh=simulateBatch({...p.condition,team:p.team,seed:23001,runs:100});
  assert.deepEqual(p.selected.counts,fresh.counts);
  const {request}=teamSimulation({version:1,request:JSON.parse(JSON.stringify(boxSimulation(q,p)))});
  assert.deepEqual([request.date,request.target,request.autoSwitch,request.seed,request.runs],
    [q.target.date,q.target.type,q.box.autoSwitch,p.selected.first,p.selected.n]);
  const {depth,scheduled,exits}=simulate(request);
  assert.deepEqual([depth.mean,scheduled.rare,scheduled.xl,scheduled.big,exits],
    [p.selected.mean,p.selected.rare,p.selected.xl,p.selected.big,0]);
  assert.equal(p.selected.outcomes.reduce((n,x)=>n+x.count,0),100);
});

test('factory doubles preview uses the actual joint switch rating and keeps reserve order',()=>{
  // Chrome 159, original 0.6.33, first battle seed 92010001 after the trainer name.
  const team=[462,130,103,74481,289,82].map((id,i)=>({key:i+1,id,level:[100,100,97,100,94,96][i],
    rank:0,shiny:false,taste:'',ban:id===103?['leaf-storm']:[]}));
  const slots=(date,autoSwitch)=>openingSlots(team,{date,autoSwitch,night:false,target:'water'}).double;
  assert.deepEqual(slots('2026-12-25',true),{field:[2,3],bench:[1,4,5,6]});
  assert.deepEqual(slots('2026-12-30',true),{field:[2,5],bench:[1,3,4,6]});
  for(const date of ['2026-12-25','2026-12-30'])
    assert.deepEqual(slots(date,false),{field:[1,2],bench:[3,4,5,6]});
});

test('48 and 49 share a receipt, 50 claims once, joined batches reject reused trials',()=>{
  const q={mode:'candy',fromFloor:1};
  const a={seed:1,n:2,counts:{48:1,49:1},wins:0,turns:0,damage:0,exits:0};
  const b={...a,seed:3,n:1,counts:{50:1},exits:0};
  const r=receipts(summarize(q,[a,b]));
  assert.deepEqual(r.outcomes,[{last:45,count:2,rare:15,xl:51,big:17},{last:50,count:1,rare:20,xl:51,big:22}]);
  assert.deepEqual([48,49,50].map(f=>r.reach[f].count),[3,2,1]);
  assert.equal(r.claims.at(-1).paid,1);
  assert.deepEqual([r.rare,r.xl,r.big,r.exits],[50/3,51,56/3,0]);
  assert.throws(()=>summarize(q,[a,a]),/Overlapping/);
});

test('single legal restoration earns more on separate paired seeds, uncertain edits stay off',async t=>{
  const s=runner(t),q=single();
  const m=q.box.mons[0];
  m.ban=moveOptions(m).filter(k=>db.moves[k].type==='grass');
  const before=structuredClone(m);
  const {recommendation:p}=await s.start({...q,metric:'xl'}).result;
  assert.deepEqual(p.changes,[{key:'11:0',restore:['leaf-storm']}]);
  assert.deepEqual([p.baseline.first,p.baseline.n],[23001,100]);
  assert.equal(p.baseline.xl,0);
  assert.equal(p.delta.xl,p.adjusted.xl);
  const input={...p.condition,team:p.team,seed:23001,runs:100,perSeed:true};
  assert.deepEqual([...input.team[0].ban].sort(),before.ban.filter(k=>k!=='leaf-storm').sort());
  const incoming=prepare(input).foes;
  // 0.6.33. The first changed attack is Kingler's hit at action three.
  // Samurott's new attack changes the five-floor payouts on this seed panel.
  assert.deepEqual([1,14].map(i=>[incoming[i].id,incoming[i].options[0].incoming.main.move.key]),
    [[99,'hammer-arm'],[503,'megahorn']]);
  // Native queues depend on the JS engine. Check the worker against the same
  // runtime, then replay the Chrome 159 order explicitly, even on Node 22.
  const local=simulateBatch(input);
  assert.deepEqual(p.adjusted.counts,local.counts);
  const paid=r=>r.outcomes.map(x=>[x.last,x.rare,x.xl,x.big,x.count]);
  const browser=simulateBatch({...input,tieRule:'linear'});
  const browserPaid=receipts(summarize(input,[browser]));
  assert.deepEqual(paid(browserPaid),[[0,0,0,0,22],[5,0,8,0,27],[10,5,17,0,24],[15,5,27,0,20],[20,10,38,0,7]]);
  assert.equal(browserPaid.xl,14.30);
  assert.equal(browser.trials[9].stage,2); // 23010 misses the first payout
  if(process.versions.v8.startsWith('12.4.')){
    assert.equal(local.trials[9].stage,7);
    assert.deepEqual(paid(p.adjusted),[[0,0,0,0,24],[5,0,8,0,29],[10,5,17,0,24],[15,5,27,0,17],[20,10,38,0,6]]);
    assert.equal(p.adjusted.xl,13.27);
  }
  assert(p.delta.xl>p.margin.xl);
  assert.equal(p.baseline.first,p.adjusted.first);
  assert(p.screen.baseline.last<p.baseline.first);
  assert.deepEqual(m,before);
  const noisy=await s.start({...single(0),metric:'xl'}).result;
  assert(noisy.recommendation.proposed.length);
  assert.deepEqual(noisy.recommendation.changes,[]);
  const weak=single();
  weak.box=pickBox({mons:[{id:25,level:1}]});
  const scope=requestContext(weak);
  const base=orderedTeam(scope,{order:['11:0']});
  assert(!variants(scope,base,30).some(x=>x.team[0].ban.includes('thunder-shock')));
});

test('cancel, restart, upgrade, clear, change import and reject obsolete results',async t=>{
  const q=single(),s=runner(t);
  const job=s.start(q,e=>{if(e.phase==='pilot')s.cancel();});
  assert.equal((await job.result).status,'cancelled');
  const first=await s.start(q).result;
  assert(first.work.pilotReused>=4);
  const repeat=await s.start(q).result;
  assert.equal(repeat.work.finalComputed+repeat.work.pilotComputed,0);
  const next=await s.start({...q,quality:'standard'}).result;
  assert(next.work.finalReused>=110&&next.work.pilotReused>=4);
  assert.equal(next.recommendation.baseline.n,1000);
  const old=s.start({...q,quality:'deep'});
  const fresh=s.start({...q,target:{...q.target,type:'fire'}});
  assert.equal((await old.result).status,'cancelled');
  const changed=await fresh.result;
  assert.equal(changed.work.finalReused+changed.work.pilotReused,0);
  const reimport=await s.start({...q,revision:20}).result;
  assert.equal(reimport.work.finalReused+reimport.work.pilotReused,0);
  s.clear();
  const after=await s.start(q).result;
  assert.equal(after.work.finalReused+after.work.pilotReused,0);
});

test('electric factory opponents and allies ignore paralysis, damaging attacks remain available',()=>{
  const team=[462,254].map(id=>({id,level:100,rank:0,shiny:false,taste:''}));
  const floor=target=>prepare({mode:'candy',target,date:'2026-12-26',night:false,autoSwitch:false,
    fromFloor:1,toFloor:4,team,seed:23001}).foes;
  const paralysis=options=>options.effects.some(m=>m.effect==='paralysis');
  const electric=floor('electric');
  assert(electric.length>0&&electric.every(m=>m.types.includes('electric')));
  assert(electric.every(m=>!paralysis(m.options[0].out)&&!paralysis(m.options[0].incoming)));
  assert(electric.some(m=>paralysis(m.options[1].incoming)));
  assert(electric.some(m=>m.options[0].out.damage.some(x=>x.move.key==='thunderbolt')));
  assert(floor('water').some(m=>paralysis(m.options[0].out)));
});
