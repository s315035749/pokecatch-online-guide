// Replay the original fixed-rage fixtures with their published tables.
import './fixtures/battle-0342.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {boxMembers,parseBox,pickBox}=await import('../docs/.vitepress/theme/utils/box.mjs');
const {towerRoster,towerOrder,towerMinimum,statsOf}=await import('../docs/.vitepress/theme/utils/winStats.mjs');
const {defaultMember,modeLimit}=await import('../docs/.vitepress/theme/utils/winModes.mjs');
const {towerFloor,randomStream}=await import('../docs/.vitepress/theme/utils/winFloors.mjs');
const {prepare,simulate}=await import('../docs/.vitepress/theme/utils/winRate.mjs');
const {unit,fight}=await import('../docs/.vitepress/theme/utils/winCombat.mjs');
const {default:rules}=await import('../docs/.vitepress/data/box-rules.json',{with:{type:'json'}});
const {default:db}=await import('../docs/.vitepress/data/win-rules.json',{with:{type:'json'}});

const read=input=>parseBox(JSON.stringify(input));
const ids=[248,94,212,47,442,130,445,149];
const team=ids.map(id=>defaultMember(id));
const q={mode:'tower',target:'normal',date:'2026-12-21',fromFloor:1,night:false,runs:100,seed:2026,team};

test('Box export and raw import retain combat fields only, including fractional tastes',()=>{
  const up={atk:3.303978,spe:6.4};
  const save={name:'private',autoSwitch:false,mons:[{id:1,uid:'private',level:100,rank:3,shiny:true,ban:['tackle'],
    taste:{up,h:'spa',sw:{a:'private'}},hp:1}],dex:Object.fromEntries(rules.pools.kanto.map(id=>[id,{shiny:1}])),
    under:{slots:[{mons:[{id:462,level:80}]}]},pension:{mons:[{mon:{id:25,level:100}}]}};
  const portable=pickBox(save);
  assert(!JSON.stringify(portable).includes('private'));
  const box=read(save);
  assert.deepEqual(read({...portable,extra:'private'}),portable);
  assert.deepEqual(box,{...portable,boxSource:'save'});
  assert.deepEqual(read(box),box);
  assert.equal(box.autoSwitch,false);
  const mons=boxMembers(box);
  assert.equal(mons[0].shinyBonus,20);
  assert.deepEqual(mons[0].up,up);
  assert.equal(statsOf(mons[0]).spa,Math.floor(135*1.2*1.15**3*0.8));
  assert(!unit(mons[0],0,1).moves.some(m=>m.key==='tackle'));
  assert.deepEqual(mons.map(m=>m.source),['box','under','daycare']);
  assert.deepEqual(towerRoster(mons,1).eligible.map(row=>row.index).sort(),[0,1,2]);
  const returned=mons.map(m=>({...m,source:'box'}));
  assert.deepEqual(towerRoster(mons,1),towerRoster(returned,1));
  assert.equal(towerRoster(mons,40).low,1);
});

test('Invalid JSON, unknown species and malformed backups cannot replace a Box',()=>{
  assert.throws(()=>parseBox('not JSON'));
  for(const input of [{},{mons:[]},{mons:[{id:999999,level:1}]},{mons:[{id:1,level:0}]},
    {mons:[{id:1,level:100,rank:6}]},{format:'other',mons:[{id:1,level:20}]}])assert.throws(()=>read(input));
  const save={mons:[{id:1,level:100}]};
  const backup=pickBox(save);
  backup.mons[0].up={hp:2};
  assert.throws(()=>read(backup));
  assert.equal(rules.build,db.build);
});

test('Tower ranks before applying family, assignment and threshold rules',()=>{
  const mons=boxMembers(read({mons:[
    {id:64601,level:89,rank:5},{id:64602,level:100},{id:493,level:100},{id:49305,level:55},
    {id:248,level:100,reg:'kanto2'},{id:493,level:90}],link:{to:'johto'}}));
  const pool=towerRoster(mons,40);
  assert.equal(pool.min,90);
  assert.equal(pool.low,1);
  assert.equal(pool.excluded,1);
  assert.equal(pool.duplicates,3);
  assert.deepEqual(pool.eligible.map(r=>r.index),[2]);
  assert.deepEqual(pool.eligible[0].forms,[493,49305]);
  assert.equal(towerMinimum(10),53);
  assert.equal(towerMinimum(1000),90);
  const run=simulate({...q,team:mons});
  assert.ok(run.ready[2]&&!run.ready[5]);
});

test('Tower refreshes both inclusive level boundaries and the order of over-level substitutes',()=>{
  const levels=[39,40,41,50,59,60,61,61,62,70,100,61];
  const box=[1,4,7,10,13,16,150,149,248,382,383,384].map((id,i)=>defaultMember(id,levels[i]));
  const pool=towerRoster(box,1);
  assert.deepEqual([pool.min,pool.max,pool.low],[40,60,1]);
  const pick=floor=>[...towerOrder(pool,floor)].slice(0,6).map(row=>box[row.index].id);
  assert.deepEqual(pick(1),[16,7,13,4,10,149]);
  assert.deepEqual(pick(2),[384,150,149,16,7,13]);
  assert.deepEqual(pick(10),[382,384,150,248,149,16]);
  assert.deepEqual(pick(28),[383]);
  const allHigh=towerRoster(team,1);
  assert.deepEqual([...towerOrder(allHigh,1)].slice(0,6).map(row=>ids[row.index]),[47,442,94,212,130,248]);
  assert.deepEqual([...towerOrder(allHigh,35)],allHigh.eligible);
});

test('Weekly schedule includes early rank-free bosses and paired trainer names',()=>{
  for(const floor of [10,20,30])assert.deepEqual(towerFloor(floor,q.date).team.map(m=>m.rank),[0,0,0]);
  assert.deepEqual(towerFloor(80,q.date).team.map(m=>m.rank),[3,2,2]);
  assert.equal(towerFloor(34,q.date).names,12);
  assert.equal(towerFloor(10,q.date).names,null);
});

test('Seed 2026 starts before the trainer name, including the first floor',()=>{
  const solo=[{...defaultMember(64602),rank:5}];
  const climb=(team,reset=false)=>{
    const rng=randomStream(q.seed);
    let draws=0;
    // Resetting after entry is only a counterfactual for the opening draw.
    const result=fight(prepare({...q,team,toFloor:50}),()=>reset&&draws++===0?0:rng());
    return [result.stage,result.turns];
  };
  const native=[climb(team),climb(solo)],shifted=[climb(team,true),climb(solo,true)];
  if(['0.6.33','0.6.332','0.6.341','0.6.342'].includes(db.version)){
    // Native startTower after map initialization. The same final floor can
    // hide a different battle sequence, so also check the action clock.
    assert.deepEqual(native,[[32,133],[33,110]]);
    assert.deepEqual(shifted,[[32,143],[42,150]]);
  }else{
    assert.deepEqual(native.map(r=>r[0]),[34,33]);
    assert.deepEqual(shifted.map(r=>r[0]),[34,42]);
  }
});

test('Paired trainer names redraw duplicates before the opening format roll',()=>{
  const model=prepare({...q,fromFloor:34,toFloor:34});
  const run=draws=>{
    const rng=randomStream(2026);
    const result=fight(model,()=>draws.length?draws.shift():rng());
    assert.equal(draws.length,0);
    return result;
  };
  assert.deepEqual(run([0.1,0.12,0.1,0.8]),run([0.1,0.8]));
});

test('A level gap cannot reduce incoming hits below one when scoring Tower matchups',()=>{
  const squad=[598,64601,103,...ids,150].map(id=>({...defaultMember(id),rank:3}));
  const model=prepare({...q,team:squad,toFloor:1});
  const incoming=model.foes[0].against(model.allies[ids.indexOf(445)+3]).incoming;
  const hp=model.allies[ids.indexOf(445)+3].max;
  assert.equal(incoming.turns,hp/incoming.main.move.accuracy);
});

test('A six-member rotation draws on reserves inside a battle, and level stops are not losses',()=>{
  assert.equal(modeLimit('tower'),6);
  const model=prepare({...q,toFloor:1});
  const order=model.tower.eligible.map(({index})=>ids[index]);
  assert.deepEqual(order,[248,445,149,130,94,212,442,47]);
  const low=team.map(m=>({...m,level:40,rank:5}));
  const r=simulate({...q,team:low});
  assert.equal(r.levelStops,100);
  assert.deepEqual(r.failures,{});
  assert.equal(r.scheduled.lowest.levelStop,2);
  assert.equal(r.depth.reached,1);
  assert.equal(r.depth.mean,1);
  assert(r.ready[ids.indexOf(442)]>0);
  const trial=simulate({...q,team:low,toFloor:2});
  assert.equal(trial.wins,0);
  assert.equal(trial.levelStops,100);
  const mixed=simulate({...q,team:[{...defaultMember(64602,40),rank:5}]});
  assert(mixed.levelStops>0&&mixed.levelStops<100);
  assert.equal(mixed.levelStops+mixed.failures['#1'],100);
  assert.equal(mixed.scheduled.stops[0].entered,100);
});
