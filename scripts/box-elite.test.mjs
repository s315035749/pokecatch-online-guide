import assert from 'node:assert/strict';
import test from 'node:test';
import {example,nodeSolver} from './box-elite-example.mjs';
import {createEliteSolver,rankElite,pilotRank} from '../docs/.vitepress/theme/utils/eliteBox.mjs';
import {eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {candidates,opening,variations} from '../docs/.vitepress/theme/utils/eliteBoxCandidates.mjs';
import {orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {interval} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {pickBox,boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {withEliteRelease} from '../shared/elite-release.mjs';
import data from '../docs/.vitepress/data/legend-challenges.json' with {type:'json'};
import release from '../docs/.vitepress/data/legend-elite-v1.json' with {type:'json'};

test('pending progress, link, missing target, known lock and wrong tier never invoke a worker',async()=>{
  const solver=createEliteSolver({workerFactory(){assert.fail('unexpected worker')}});
  const check=q=>solver.start(q).result;
  const q=example();
  delete q.box.linkTo;
  const pending=await check({...q,context:{}});
  assert.deepEqual(pending.missing.toSorted(),['eliteBest','linkTo','unlocked']);
  assert.equal(pending.gate.available,null);
  assert.equal((await check({...q,context:{unlocked:false}})).reason,'LOCKED');
  q.context.linkTo=null;
  q.target.tier=2;
  assert.equal((await check(q)).reason,'PREVIOUS_TIER');
  q.context.eliteBest=2;
  assert.equal((await check(q)).reason,'ALREADY_CLEARED');
  q.context.eliteBest=1;
  assert.equal((await check({...q,maxOrders:0})).reason,'BUDGET_EXHAUSTED');
  assert.equal((await check({...q,seeds:{screen:3001,verify:70001}})).reason,'INVALID_BUDGET');
  q.box.mons=q.box.mons.filter(m=>m.id!==150);
  q.box.shinyDex.push(150);
  assert.equal((await check(q)).reason,'TARGET_NOT_HELD');
  q.target.tier=6;
  assert.equal((await check(q)).reason,'INVALID_TARGET');
  delete q.box.format;
  assert.equal((await check(q)).reason,'INVALID_BOX');
  solver.dispose();
});

test('same revision with changed stats, banned moves or tier cannot hit a stale result',async()=>{
  const q=example(),solver=nodeSolver();
  try{
    q.box.mons=q.box.mons.filter(m=>m.id===589||m.source==='under');
    const run=async()=>{
      const r=await solver.start(q).result;
      assert.equal(r.status,'complete');
      assert.equal(r.verification.reused+r.pilot.reused,0);
      return r;
    };
    await run();
    q.box.shinyDex=Array.from({length:649},(_,i)=>i+1);
    assert.equal(eliteScope(q).pool[0].shinyBonus,20);
    await run();
    q.box.mons[0].ban=[];
    await run();
    q.context.eliteBest=4;q.target.tier=5;
    assert.equal((await run()).plans[0].condition.tier,5);
  }finally{await solver.close()}
});

test('dispatched and daycare members count for holding only. Link eligibility depends on target',()=>{
  const q=example();
  q.box.linkTo='sinnoh';
  q.box.mons[0].away=true;
  q.box.mons[1].source='daycare';
  const {scope,gate}=eliteScope(q);
  assert.deepEqual(gate.holders,['21:9']);
  assert.equal(scope.byKey.get('21:0'),'REGION');
  assert.equal(scope.byKey.get('21:1'),'DAYCARE');
  assert.equal(scope.byKey.get('21:9'),'UNDERGROUND_BUSY');
  q.box.mons[9].source='box';
  assert.equal(orderedTeam(eliteScope(q).scope,{order:['21:9']}).status,'ready');
  q.box.linkTo='kanto';
  assert.deepEqual(eliteScope(q).pool.map(m=>m.key),['21:0']);
  q.box.mons[0].source='daycare';
  assert.equal(eliteScope(q).reason,'NO_LEGAL_TEAM');
});

test('weather, direct raid and rotated opponent have separate prerequisites',()=>{
  const q=example();
  q.target.id=71501;
  assert.deepEqual(eliteScope(q).missing,['windowOpen','capDone']);
  q.context.windowOpen=true;
  q.context.capDone=false;
  assert.equal(eliteScope(q).reason,'RAID_CAPTURE_REQUIRED');
  q.context.capDone=true;
  assert.equal(eliteScope(q).status,'ready');
  q.target.id=386;
  assert.deepEqual(eliteScope(q).missing,['allForms','foe']);
  q.context.allForms=true;q.context.foe=38602;
  assert.equal(eliteScope(q).reason,'ROTATING_FOE');
  q.target.id=483;q.box.mons[9].id=483;q.night=true;
  assert.equal(eliteScope(q).reason,'CLOSED_WINDOW');
});

test('only legal 1–6 person teams from actual inventory, with no public lineup complete',async()=>{
  const solver=nodeSolver();
  try{
    const q=example(),copy=structuredClone(q);
    const result=await solver.start(q).result;
    assert.equal(result.status,'complete');
    assert.deepEqual(q,copy);
    const {scope,pool}=eliteScope(q);
    const squads=withEliteRelease(data.bosses,release).find(x=>x.foeId===150).elites[1].squads;
    assert(squads.length>0&&!squads.some(s=>s.ids.every(id=>pool.some(m=>m.id===id))));
    assert.deepEqual(result.coverage.sizes,[1,2,3,4,5,6]);
    assert(result.coverage.finalists<result.pilot.orders);
    for(const p of result.plans){
      const row=orderedTeam(scope,p);
      assert.equal(row.status,'ready');
      assert.deepEqual(p.opening,opening(scope,p));
      assert.equal(p.counts.losses+p.counts.wins+p.counts.exits,p.counts.entered);
      assert.equal(p.counts.throws+p.counts.caught,0);
      assert(p.baseline.first>p.screen.baseline.last);
      if(p.adjusted)assert.equal(p.baseline.first,p.adjusted.first);
    }
    const best=result.plans[0];
    assert.deepEqual(best.changes,[{key:'21:2',restore:['megahorn']}]);
    assert(best.measuredGain>0&&best.selected.interval[0]>best.baseline.interval[1]);
    assert.equal(scope.stock.byKey.get('21:1').up.atk,12.5);
    assert.equal(scope.stock.byKey.get('21:1').level,96);
    assert.equal(scope.stock.byKey.get('21:7').rank,2);
    assert.equal(scope.stock.byKey.get('21:3').id,72141);
    const off=example({autoSwitch:false});
    const r=await solver.start(off).result;
    assert.deepEqual(r.plans[0].opening,r.plans[0].order);
    assert.equal(r.pilot.reused+r.verification.reused,0);
    assert.equal(r.plans[0].condition.autoSwitch,false);
  }finally{await solver.close()}
});

test('physical identities, two colors, Mega, one legend and TEAM_APART all use B1 checks',()=>{
  const q=example();
  q.box=pickBox({mons:[25,25,72141,72481,150,151,643,64602].map((id,i)=>({id,level:100,shiny:i===0}))});
  const {scope}=eliteScope(q);
  const check=(a,b)=>orderedTeam(scope,{order:[a,b].map(i=>'21:'+i)}).reason;
  assert.equal(check(0,0),'DUPLICATE_INDIVIDUAL');
  assert.equal(check(0,1),'DUPLICATE_FAMILY');
  assert.equal(check(2,3),'MEGA_LIMIT');
  assert.equal(check(4,5),'LEGEND_LIMIT');
  assert.equal(check(6,7),'TEAM_APART');
  const rows=[...candidates(scope,scope.stock.members,100)].filter(Boolean);
  for(const row of rows)assert.equal(orderedTeam(scope,row).status,'ready');
});

test('small pool exhaustive order count and legal edit options',()=>{
  const q=example();
  q.box.mons=q.box.mons.filter((m,i)=>i<4||m.source==='under');
  const {scope,pool}=eliteScope(q);
  const rows=[...candidates(scope,pool,180)].filter(Boolean);
  assert.equal(new Set(rows.map(x=>x.order.join())).size,64);
  const changes=rows.flatMap(r=>variations(scope,r,8).map(change=>{
    assert.equal(orderedTeam(scope,{order:r.order,changes:[change]}).status,'ready');
    return change;
  }));
  assert(changes.some(c=>c.disable)&&changes.some(c=>c.restore));
});

test('near ties still rank by win rate, overlap retains baseline and zero does not displace a win',()=>{
  const s=wins=>({wins,n:1000,exits:0,rate:wins/1000,interval:interval(wins,1000)});
  const p=(base,edit)=>({baseline:s(base),changes:edit?[{}]:[],adjusted:edit?s(edit):null,
    measuredGain:edit?(edit-base)/1000:0});
  const ranked=rankElite([p(350,510),p(505),p(445,470)]);
  assert.equal(ranked[0].selected.wins,510);
  assert.equal(ranked[1].nearBest,true);
  assert.equal(ranked[2].decision,'retain');
  assert.equal(ranked[2].gain,0);
  assert.equal(rankElite([p(0),p(1)])[0].selected.wins,1);
});

test('one legal weak member is not impossible, upgrades reuse samples and invalidation cancels',async()=>{
  const solver=nodeSolver(),q=example();
  try{
    q.box.mons=q.box.mons.filter((m,i)=>i===0||m.source==='under');
    q.box.mons[0].level=1;
    const first=await solver.start(q).result;
    assert.equal(first.outcome,'zero-wins');
    assert.equal(first.plans[0].order.length,1);
    assert.equal(first.plans[0].selected.wins,0);
    const second=await solver.start(q).result;
    assert(second.verification.cached&&second.verification.computed===0);
    assert.equal(second.verification.reused,first.verification.computed+first.verification.reused);
    const more=await solver.start({...q,quality:'standard'}).result;
    assert(more.verification.reused>=110&&more.pilot.reused>=10);
    q.revision++;
    const fresh=await solver.start(q).result;
    assert.equal(fresh.verification.reused+fresh.pilot.reused,0);
    const task=solver.start({...q,quality:'deep'});
    task.cancel();
    assert.equal((await task.result).status,'cancelled');
  }finally{await solver.close()}
  const events=new EventTarget(),cancel=createEliteSolver({events});
  const task=cancel.start(example(),()=>events.dispatchEvent(new Event(boxKey)));
  assert.equal((await task.result).status,'cancelled');
  cancel.dispose();
});

function contender(key,wins,winTurns,turns,damage,n=10){
  const sample={wins,n,winTurns,turns,damage};
  const baseline={...sample,exits:0,rate:wins/n,interval:interval(wins,n),avgTurns:turns/n,
    avgWinTurns:wins?winTurns/wins:null,avgDamage:damage/n};
  return {order:[key],sample,baseline,changes:[]};
}
function bothRanks(rows,expected){
  for(const list of [rows,rows.toReversed()]){
    const keys=items=>items.map(p=>p.order[0]);
    assert.deepEqual(keys(list.toSorted(pilotRank)),expected);
    assert.deepEqual(keys(rankElite(list)),expected);
  }
}

test('pilot and final compare victories, then rounds on wins, never fast losses or excess damage',()=>{
  const fast=contender('fast',8,80,160,801);
  const overkill=contender('overkill',8,88,90,9999);
  const reliable=contender('reliable',9,180,181,900);
  assert(fast.baseline.avgTurns>overkill.baseline.avgTurns);
  bothRanks([overkill,fast,reliable],['reliable','fast','overkill']);
  bothRanks([contender('few',4,48,50,500,5),fast],['fast','few']);
});

test('equal speed is deterministic, and zero wins use damage only among failed teams',()=>{
  const a=contender('a',1,21,30,1),b=contender('b',1,21,70,900);
  const zero=contender('z',0,0,10,999999),weak=contender('w',0,0,25,100);
  bothRanks([zero,b,a,weak],['a','b','z','w']);
  assert.equal(rankElite([zero,weak])[0].selected.avgWinTurns,null);
});

test('the winning configuration uses its own independent rounds after a move decision',()=>{
  const adjusted=contender('a',90,900,930,1,100).baseline;
  const edited={...contender('a',30,720,810,1,100),adjusted,changes:[{key:'a'}],measuredGain:.6};
  const other=contender('b',90,990,1000,500,100);
  assert.equal(rankElite([other,edited])[0].selected,adjusted);
  const same={...other,baseline:{...adjusted}};
  assert.equal(rankElite([edited,same])[0].selected,same.baseline);
});
