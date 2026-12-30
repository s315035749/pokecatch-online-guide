import test from 'node:test';
import assert from 'node:assert/strict';
import {boxMembers,parseBox,pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {towerTrials,simulate,simulateBatch,prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {randomStream,towerFloor,floorLimit} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {towerRoster,towerOrder} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {train,candidates,solveTower,topTen,paired,inspectRanks} from '../docs/.vitepress/theme/utils/towerPriority.mjs';
import {settings,cacheId,cacheKey,cachedResult,saveResult,towerWeek} from '../docs/.vitepress/theme/utils/towerPrioritySession.mjs';
import dex from '../docs/.vitepress/data/pokedex-full.json' with {type:'json'};
import taste from '../docs/.vitepress/theme/utils/towerPriorityTaste.json' with {type:'json'};
import {towerPreferences} from './tower-priority-taste.mjs';

const date='2026-12-21';
const mon=(id,change={})=>({id,rank:0,level:5,shiny:false,source:'box',away:false,h:'',up:{},ban:[],...change});
const teamOf=mons=>boxMembers(parseBox(JSON.stringify({format:'pc-box-1',autoSwitch:false,mons,
  shinyDex:Array.from({length:28},(_,i)=>i+1)})));
const query=(team,autoSwitch=true)=>({team,autoSwitch,date,settings});
const main=(team,autoSwitch)=>({mode:'tower',target:'normal',team,date,autoSwitch,night:false,fromFloor:1,runs:100,seed:settings.seed});
const mixed={h:'spe',up:{atk:8.000003,spa:8}};
const maxed=mon(445,{rank:5,level:100,h:'spa',up:{atk:25}});

test('all current form recommendations are resolved, with existing mixed points and bans untouched',()=>{
  assert.deepEqual(taste,towerPreferences(),'Refresh the Worker input with node scripts/tower-priority-taste.mjs');
  for(const {id,tasteRec} of dex.list){
    const m=mon(id),after=train(m);
    assert.deepEqual([after.id,after.rank,after.level],[id,5,100]);
    const key=tasteRec.main.startsWith('辣')?'atk':'spa';
    assert.deepEqual(after.up,{[key]:25});
    assert.equal(after.h,tasteRec.hate.startsWith('涩')?'spa':'atk');
  }
  const [shiny,m,partial]=teamOf([mon(94,{shiny:true,ban:['shadow-ball'],h:'spe',up:{def:2}}),
    mon(70061,mixed),mon(130,{h:'spd'})]);
  assert(shiny.shinyBonus>0);
  assert.deepEqual(train(shiny),{...shiny,level:100,rank:5,up:{def:25}});
  assert.equal(train(m).up,m.up);assert.equal(train(m).h,'spe');
  assert.deepEqual(train(partial).up,{});
});

test('recalled owned Pokémon, loan exclusion, gifts, away and duplicates are handled before testing',()=>{
  const raw={mons:[mon(90125,{level:100}),mon(17201,{level:100}),mon(90025),mon(90225),mon(150,{reg:'johto'})],
    link:{to:'johto'},under:{slots:[{mons:[mon(3),mon(380,{lent:{from:'A'}})]}]},pension:{mons:[{mon:mon(3)}]}};
  const team=boxMembers(parseBox(JSON.stringify(pickBox(raw))));
  assert.deepEqual(team.map(m=>m.id),[90125,17201,90025,90225,150,3,3]);
  const {skip,groups}=candidates(team);
  assert.deepEqual(skip.unique,[0,1,2,3]);assert.deepEqual(skip.away,[4]);
  assert.equal(groups.length,1);assert.deepEqual(groups[0].options.map(x=>x.slot),[5,6]);
  const r=solveTower(query(team));assert.equal(r.base,null);assert.deepEqual(r.picks,[]);
  assert.equal(r.unlocks.length,1);assert.equal(r.unlocks[0].delta,null);
});

test('a level-one reserve can replace the same family and become a starter',()=>{
  const team=teamOf([mon(64601,{level:90}),mon(64602,{shiny:true,level:1}),mon(25,{level:39})]);
  const order=t=>[...towerOrder(towerRoster(t,1),1)].map(r=>r.index);
  assert.deepEqual(order(team),[0]);assert.deepEqual(order(team.with(1,train(team[1]))),[1]);
  const {groups}=candidates(team);assert.deepEqual(groups.map(r=>r.slot),[0,1,2]);
  assert.notEqual(groups[0].options[0].result,groups[1].options[0].result);
  const duo=teamOf([mon(25),mon(25,{shiny:true})]);
  assert.equal(candidates(duo).groups.length,2);
});

test('maxed, roster-neutral and all-zero states do not fill the list',()=>{
  const team=teamOf([maxed,mon(445)]);
  const r=solveTower(query(team));assert.deepEqual(r.picks,[]);
  assert.equal(r.skipped.maxed,1);assert.equal(r.skipped.unchanged,1);
  assert.deepEqual(topTen([{delta:0},{delta:-9}]),[]);
  assert.deepEqual(paired([4,3],[2,3]),{n:2,total:5,mean:2.5,delta:-2,gain:-1,se:1});
  assert.throws(()=>paired([1],[]));
});

test('equal gains preserve import order, one row per final training and ten positive gains at most',()=>{
  const scores=Array.from({length:14},(_,slot)=>({slot,result:slot,gain:2,delta:200}));
  scores.push({slot:30,result:2,gain:3,delta:300});
  assert.deepEqual(topTen(scores.reverse()).map(p=>p.slot),[30,0,1,3,4,5,6,7,8,9]);
});

test('fixed-seed trial reuse matches the original full Box simulator, including plates, both switch modes and repeated edits',()=>{
  const team=teamOf([mon(49301,{level:89}),mon(49302,{level:45}),mon(94,{level:70,ban:['shadow-ball']}),
    mon(6,{shiny:true,level:82}),mon(132,{level:80}),mon(9,{level:67}),mon(160,{level:59}),mon(25,{level:53})]);
  const copy=structuredClone(team);
  for(const auto of [true,false]){
    const run=towerTrials(query(team,auto));
    for(const slot of [-1,0,1,2,5,-1]){
      const upgraded=slot===-1?undefined:train(team[slot]);
      const req=main(upgraded?team.with(slot,upgraded):team,auto);
      const floors=run(req.seed,100,slot,upgraded),full=simulate(req);
      assert.equal(floors.reduce((n,f)=>n+f,0)/100,full.depth.mean);
      assert.equal(Math.max(...floors),full.depth.best);
      const model=prepare({...req,toFloor:100});
      assert.deepEqual(floors.slice(0,5),Array.from({length:5},(_,i)=>fight(model,randomStream(req.seed+i)).stage));
    }
  }
  assert.deepEqual(team,copy);assert.throws(()=>simulateBatch(main(team,true)));
});

test('a real F1 loss scores zero, missing qualifiers have no floor sample or paired gain',()=>{
  const weak=teamOf([mon(10,{level:40})]);
  assert.deepEqual(towerTrials(query(weak))(settings.seed,5),[0,0,0,0,0]);
  assert.equal(towerTrials(query(teamOf([mon(6)])))(settings.seed,2),null);
  const loss=solveTower(query(weak));
  assert.equal(loss.base,0);assert.equal(loss.entered,true);assert.deepEqual(loss.unlocks,[]);
  const unique=mon(17201,{level:100});
  const none=solveTower(query(teamOf([unique])));
  assert.equal(none.base,null);assert.equal(none.runs,0);assert.deepEqual(none.unlocks,[]);
  const records=[];
  const q=query(teamOf([unique,mon(25,{level:39}),mon(90125,{level:100})]));
  q.settings={seed:202624400,runs:20,stages:[]};
  const trials=[];
  const r=solveTower(q,()=>{},v=>records.push(v),(seed,slot,v)=>trials.push([seed,slot,v.stage]));
  assert.equal(trials.length,20);
  assert.deepEqual(trials,records.find(v=>v.slot===1).floors.map((f,i)=>[202624400+i,1,f]));
  assert.equal(r.entered,false);assert.equal(r.base,null);assert.deepEqual(r.picks,[]);
  assert.equal(records[0].n,0);assert.equal(records[0].floors,null);
  assert.equal(r.unlocks[0].slot,1);assert.equal(r.unlocks[0].delta,null);
  assert.equal(r.unlocks[0].mean,24.5);
  assert.equal(floorLimit('tower'),1000);
});

test('top and cutoff use paired challenger gaps, even if all gains are far above zero',()=>{
  const row=(slot,floors)=>({slot,result:slot,floors,...paired([0,0,0,0],floors)});
  const clear=Array.from({length:11},(_,i)=>row(i,Array(4).fill(20-i)));
  assert.deepEqual(inspectRanks(clear),{head:false,edge:false,small:false});
  const close=clear.with(1,row(1,[21,18,21,18])).with(10,row(10,[10,11,12,10]));
  assert.deepEqual(inspectRanks(close),{head:true,edge:true,small:false});
  assert.deepEqual(inspectRanks([row(1,[20,25,20,25]),row(2,[19,24,19,24])]),
    {head:false,edge:false,small:false});
  assert.equal(inspectRanks([row(1,[0,0,0,1])]).small,true);
});

test('same family replacement and crossing a floor level band rebuild the reserve order',()=>{
  const team=teamOf([mon(64601,{level:90}),mon(64602,{shiny:true}),mon(25,{level:40}),mon(9,{level:60})]);
  const roster=towerRoster(team.with(1,train(team[1])),1);
  const order=f=>[...towerOrder(roster,f)].map(r=>r.index);
  assert.deepEqual(order(1),[3,2,1]);
  assert.deepEqual(order(2),[3,1]);assert.deepEqual(order(28),[1]);
});

test('screening, review and final phases use separate paired seeds and report actual runs',()=>{
  const team=teamOf(Array.from({length:12},(_,i)=>mon(i+1,{level:40})));
  const rows=[],events=[],q=query(team);
  const r=solveTower({...q,settings:{seed:15,runs:8,stages:[{phase:'screen',seed:200,n:3,keep:4},{phase:'review',seed:410,n:4,keep:2}]}},
    e=>events.push(e),e=>rows.push(e));
  assert.deepEqual(r.rounds.map(v=>[v.seed,v.count]),[[200,12],[410,6],[15,3]]);
  for(const {phase,n,count} of r.rounds){
    const last=events.findLast(e=>e.phase===phase);assert.equal(last.done,n*count);assert.equal(last.total,last.done);
    for(const trial of rows.filter(e=>e.phase===phase&&e.slot!==undefined)){
      const ref=rows.find(e=>e.seed===trial.seed&&e.slot===undefined);
      assert.equal(trial.delta,paired(ref.floors,trial.floors).delta);
    }
  }
});

test('a real F1 loss with three options returns three distinct gains and leaves the Box intact',()=>{
  const team=teamOf([mon(10,{level:40}),mon(376,{level:1}),mon(445,{level:39}),
    mon(90125,{level:100}),mon(376,{level:1,source:'under'}),mon(6,{away:true})]);
  const before=structuredClone(team);
  const r=solveTower(query(team));
  assert.deepEqual(team,before);
  assert.deepEqual([r.entered,r.base,r.groups,r.skipped.away,r.skipped.unique],[true,0,3,1,1]);
  assert.deepEqual(r.picks.map(p=>p.slot),[2,1,0]);
  for(const p of r.picks){
    const single=team.with(p.slot,train(team[p.slot]));
    assert.equal(p.mean,simulate(main(single,true)).depth.mean);
    assert.equal(p.delta/r.runs,p.mean);
  }
});

test('Monday changes both UTC week and opposition',()=>{
  assert.equal(towerWeek('2026-12-28T07:59:59+08:00'),date);
  assert.equal(towerWeek('2026-12-28T08:00:00+08:00'),'2026-12-28');
  assert.deepEqual(towerFloor(1,date),towerFloor(1,'2026-12-27'));
  assert.notDeepEqual(towerFloor(1,date),towerFloor(1,'2026-12-28'));
});

test('session data is scoped by roster, import, switches, algorithm, seed and UTC week',async t=>{
  const q=query(teamOf([mon(25)]));const id=await cacheId(q,1);
  for(const q2 of [{...q,date:'2026-12-28'},{...q,autoSwitch:false},{...q,team:teamOf([mon(6)])},
    {...q,settings:{...settings,seed:99}}])assert.notEqual(id,await cacheId(q2,1));
  assert.notEqual(id,await cacheId(q,2));assert.notEqual(id,await cacheId(q,1,['new']));
  const data=new Map();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}});
  t.after(()=>delete globalThis.localStorage);
  const r=solveTower(q);saveResult(id,r);assert.deepEqual(cachedResult(id,q),r);
  saveResult(id,{...r,picks:r.unlocks,base:0});assert.equal(cachedResult(id,q),null);
  const q2=query(teamOf([maxed])),id2=await cacheId(q2,2),trained=solveTower(q2);
  saveResult(id2,trained);assert.deepEqual(cachedResult(id2,q2),trained);
  assert.equal(cachedResult(id,q),null);saveResult(id,r);
  assert.equal(cachedResult('other',q),null);data.set(cacheKey,'{');assert.equal(cachedResult(id,q),null);
});
