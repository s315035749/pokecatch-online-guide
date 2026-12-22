import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeSolver,example} from './box-bloc-example.mjs';
import {sample} from './box-team-fixtures.mjs';
import {pickBox,boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {requestContext,orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {simulateBatch,prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {blocCalendar,lootTable,byReward,rewards,confirmEdit} from '../docs/.vitepress/theme/utils/blocBoxRewards.mjs';
import {candidates,profile} from '../docs/.vitepress/theme/utils/blocBoxCandidates.mjs';
import data from '../docs/.vitepress/data/bloc-boss.json' with {type:'json'};

function setup(t,events){
  const s=nodeSolver(events);
  t.after(()=>s.close());
  return s;
}
const weekend='2026-12-20',weekday='2026-12-22';

test('Paris dates, deterministic color rotation, stage zero and cap',()=>{
  assert.deepEqual(blocCalendar(weekend),{date:weekend,id:317,flavor:'all'});
  assert.deepEqual(blocCalendar(weekday),{date:weekday,id:214,flavor:'def'});
  assert.equal(blocCalendar('2026-12-26').id,463);
  assert.throws(()=>blocCalendar('2026-02-30'),RangeError);
  const table=lootTable(blocCalendar(weekend)),single=lootTable(blocCalendar(weekday));
  assert.equal(table[0].blocks+table[0].rainbow,0);
  assert.deepEqual(table[8].colors,{atk:4,def:3,spa:3,spd:3,spe:3});
  assert.deepEqual(table.slice(7,10).map(r=>[r.blocks,r.rainbow]),[[12,3],[16,3],[16,4]]);
  assert.deepEqual(single.slice(7,9).map(r=>[r.colors.def,r.rainbow]),[[20,0],[20,3]]);
  const all=rewards(table,{counts:{0:1,17:1},n:2});
  assert.equal(all.blocks,18);
  assert.equal(all.rainbow,2.5);
  assert.equal(all.reach[0],1);
  assert.equal(all.reach[17],.5);
  assert.equal(single.at(-1).blocks,30);
  const stat=stage=>rewards(table,{counts:{[stage]:10},n:10});
  assert.ok(byReward(stat(9),stat(8))<0);
  assert.ok(byReward(stat(8),stat(7))<0);
});

test('no public lineup, no order input, both bosses produce a legal timed party',async t=>{
  const s=setup(t);
  for(const date of [weekend,weekday]){
    const q=example(date),before=structuredClone(q);
    const ids=new Set(q.box.mons.map(m=>m.id));
    assert.ok(data.bosses.every(b=>Object.values(b.plans).every(p=>p.ids.some(id=>!ids.has(id)))));
    const r=await s.start(q).result;
    assert.equal(r.status,'complete');
    assert.equal(r.scout.distinctMembers,16);
    assert.equal(r.scout.bySource.tail,1);
    assert.ok(r.scout.bySource.lead&&r.scout.bySource.replace);
    assert.equal(r.recommended.order.length,10);
    const scope=requestContext({...q,mode:'bloc'});
    for(const p of r.plans){
      const team=orderedTeam(scope,p);
      assert.deepEqual(team.team,p.team);
      assert.equal(p.selected.n,100);
      const batch=simulateBatch({...team.condition,team:team.team,seed:p.selected.first,runs:p.selected.n});
      assert.deepEqual(batch.counts,p.selected.counts);
      assert.equal(Object.values(p.selected.colors).reduce((a,b)=>a+b,0).toFixed(6),p.selected.blocks.toFixed(6));
    }
    assert.deepEqual(q,before);
  }
});

test('no access, no eligible member and no budget remain distinguishable',async t=>{
  const s=setup(t),q=example();
  const why=async overrides=>(await s.start({...q,...overrides}).result).reason;
  assert.equal(await why({context:{}}),'MISSING_CONTEXT');
  assert.equal(await why({context:{unlocked:false}}),'LOCKED');
  assert.equal(await why({limit:0}),'BUDGET_EXHAUSTED');
  assert.equal(await why({target:sample('bloc').target}),'CALENDAR_MISMATCH');
  assert.equal(await why({seeds:{verify:41002}}),'INVALID_BUDGET');
  assert.equal(await why({quality:'huge'}),'INVALID_BUDGET');
  assert.equal(await why({box:null}),'NO_BOX');
  assert.equal(await why({box:{...q.box,format:undefined}}),'INVALID_BOX');
  q.box.mons.forEach((m,i)=>{m.source=i%2?'under':'daycare';});
  assert.equal(await why({}),'NO_LEGAL_TEAM');
  Object.assign(q.box.mons[1],{source:'box',away:true});
  assert.equal(await why({}),'NO_LEGAL_TEAM');
  q.box.mons[1].away=false;
  const r=await s.start(q).result;
  assert.deepEqual(r.recommended.order,['12:1']);
  assert.deepEqual(r.pool.excluded,{DAYCARE:8,UNDERGROUND_BUSY:7});
});

test('Day Care pickup survives Pokéblock finalist verification without changing the saved roster',async t=>{
  const s=setup(t),q=example();
  q.box.mons=q.box.mons.slice(0,1);
  q.box.mons[0].source='daycare';
  const r=await s.start({...q,context:{simulation:true}}).result;
  assert.equal(r.status,'complete');
  assert.deepEqual(r.recommended.order,['12:0']);
  assert.equal((await s.start(q).result).reason,'NO_LEGAL_TEAM');
  assert.equal(q.box.mons[0].source,'daycare');
});

test('all ordered subsets of four, legal families and current forms only',()=>{
  function pool(mons){
    const q={...example(),box:pickBox({mons:mons.map(m=>({level:100,...m}))}),mode:'bloc'};
    const scope=requestContext(q);
    const rows=candidates(scope.stock.members.map(m=>profile(m,q.target)),108);
    assert.ok(rows.every(row=>orderedTeam(scope,row).status==='ready'));
    return rows.map(r=>r.order);
  }
  const all=pool([6,9,149,462].map(id=>({id})));
  assert.equal(new Set(all.map(JSON.stringify)).size,64);
  const conflict=pool([{id:70061},{id:73821},{id:644},{id:64601}]);
  assert.ok(conflict.every(order=>order.length<=2));
  const colors=pool([{id:6},{id:6},{id:6,shiny:true}]);
  assert.ok(colors.some(r=>r.length===2));
  assert.ok(colors.every(r=>r.length<=2));
});

test('paired edit, restored move and real state survive a worker round trip',async t=>{
  const s=setup(t),q=example();
  q.box.mons[7].ban=['future-sight'];
  const before=structuredClone(q);
  const r=await s.start(q).result;
  assert.deepEqual(r.recommended.changes,[{key:'12:7',disable:[],restore:['future-sight']}]);
  assert.ok(r.recommended.edit.diff.blocks>0);
  assert.equal(r.recommended.adjusted.first,r.recommended.baseline.first);
  assert.ok(r.recommended.screen.adjusted.last<r.recommended.baseline.first);
  assert.deepEqual(q,before);
  q.box=pickBox({mons:[{id:70061,level:77,rank:3,shiny:true,taste:{up:{atk:19,def:9},h:'spa'}}],
    dex:Object.fromEntries(Array.from({length:75},(_,i)=>[i+1,{shiny:true}]))});
  const changed=await s.start(q).result;
  const m=changed.recommended.team[0];
  assert.deepEqual([m.id,m.level,m.rank,m.shiny,m.up,m.h],[70061,77,3,true,{atk:19,def:9},'spa']);
  assert.ok(m.shinyBonus>0);
});

test('Wild Charge damage alone cannot trigger a recommendation',()=>{
  const q={...example('2027-02-06'),mode:'bloc'};
  q.box=pickBox({mons:[25,26,12,15,18,20,22,24,28,31].map((id,i)=>({id,level:70,ban:i?[]:['wild-charge']}))});
  const scope=requestContext(q);
  const pair=orderedTeam(scope,{order:scope.stock.members.map(m=>m.key),
    changes:[{key:'12:0',restore:['wild-charge']}]});
  const [baseline,adjusted]=[pair.baseline,pair.team].map(team=>{
    const model=prepare({...pair.condition,team});
    const counts={};
    let damage=0;
    for(let i=0;i<16;i++){
      const r=model.runTimed(13001+i);
      counts[r.stage]=(counts[r.stage]??0)+1;
      damage+=r.damage.reduce((a,b)=>a+b,0);
    }
    return rewards(lootTable(q.target),{n:16,counts,avgDamage:damage/16});
  });
  assert.deepEqual([baseline,adjusted].map(r=>[r.avgDamage*16,r.blocks*16,r.rainbow*16]),
    [[1865776,80,16],[1868159,80,16]]);
  assert.equal(confirmEdit({baseline,adjusted},baseline,adjusted).accepted,false);
  const weak={...baseline,blocks:baseline.blocks+.01,se:{blocks:.1,rainbow:0}};
  assert.equal(confirmEdit({baseline,adjusted:weak},baseline,weak).accepted,false);
});

test('reuse a completed search, upgrade, change effective inputs, cancel and clear',async t=>{
  const events=new EventTarget(),s=setup(t,events),q=example();
  q.box.mons=q.box.mons.slice(0,3);
  const run=()=>s.start(q).result;
  const a=await run(),b=await run();
  assert.equal(b.scout.computed+b.final.computed,0);
  assert.deepEqual(a.recommended,b.recommended);
  q.quality='standard';
  const std=await run();
  assert.ok(std.scout.reused>0&&std.final.reused>0);
  q.quality='quick';
  q.box.mons[0].level--;
  const fresh=await run();
  assert.equal(fresh.scout.reused+fresh.final.reused,0);
  q.box.autoSwitch=false;
  const off=await run();
  assert.deepEqual(fresh.recommended.selected,off.recommended.selected);
  assert.equal(off.final.reused,0);
  events.dispatchEvent(new Event(boxKey));
  const reset=await run();
  assert.equal(reset.scout.reused+reset.final.reused,0);
  const stale=s.start(q);
  const next=s.start({...q,revision:50});
  assert.equal((await stale.result).status,'cancelled');
  assert.ok((await next.result).recommended.order.every(k=>k.startsWith('50:')));
  s.clear();
  const mid=s.start(q,e=>{if(e.phase==='scout')mid.cancel();});
  assert.equal((await mid.result).status,'cancelled');
  const late=s.start(q,e=>{if(e.phase==='verify')events.dispatchEvent(new Event('pagehide'));});
  assert.equal((await late.result).status,'cancelled');
  const resume=await run();
  assert.ok(resume.final.reused>0);
});
