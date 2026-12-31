import test from 'node:test';
import assert from 'node:assert/strict';
import {createSeedPredictor,orderedAttack} from '../docs/.vitepress/theme/utils/ugSeedEngine.mjs';
import {freePlates,seedDraw,decodeLoot,seedRewards} from '../docs/.vitepress/theme/utils/ugSeedEngineLoot.mjs';
import {floorPlan,undergroundClock,randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {targets} from '../docs/.vitepress/theme/utils/ugBoxModel.mjs';

// No live combat. All timing observations below come from inert executors.
const zero=Buffer.alloc(146300).toString('base64');
const words=()=>[0,0,0,0];
const member=(id,key)=>({id,key,level:100,rank:4,shiny:true,shinyBonus:6,
  source:'box',up:{spa:22,atk:3},h:'def',ban:[]});
const input=()=>({
  row:{n:0,plan:words(),fight:[1,2,3,4],loot53:zero},
  team:[member(483,'a'),member(462,'b'),member(226,'c')],
  fromFloor:150,theme:'industrial',night:false,friendship:0,plates:[]
});
const stop=()=>({stage:0,underSteps:4,aliveAfter:[],clearSteps:[]});
const one=()=>({stage:1,underSteps:8,aliveAfter:[3],clearSteps:[5]});
const cfg=targets.underground;
const theme=cfg.themes.find(x=>x.key==='industrial');

test('Separate state words, no route offset. Ordinary schedules still skip initial IDs',()=>{
  const state=[1,2,3,4],r=seedDraw(state);
  assert.equal(r()*2**32,7);
  assert.equal(r()*2**32,34);
  assert.deepEqual(state,[1,2,3,4]);
  const q={mode:'underground',team:input().team,fromFloor:150,toFloor:150,underTiming:true,seed:22};
  const [wild,guard]=floorPlan(q,theme,0,seedDraw(words()));
  assert.equal(wild.team[0].id,theme.wild[0]);
  assert.equal(guard.guard,true);
  assert.equal(guard.camps,2);
  assert.equal(guard.team[0].rank,2);
  const ordinary=randomStream(q.seed);
  for(let i=0;i<5;i++)ordinary();
  assert.deepEqual([...floorPlan(q,theme,0)],[...floorPlan(q,theme,0,ordinary)]);
});

test('Wire checks canonical 53-bit fractions and guard offsets',()=>{
  const bytes=Buffer.alloc(146300);
  bytes.fill(255,9*19*7,9*19*7+7);
  assert.throws(()=>decodeLoot(bytes.toString('base64')),/INVALID_SEED_LOOT/);
  bytes[9*19*7]=31;
  bytes[(11*19-1)*7+6]=1;
  bytes[11*19*7]=16;
  const draw=decodeLoot(bytes.toString('base64'));
  assert.equal(draw(10,0),1-2**-53);
  assert.equal(draw(10,37),2**-53);
  assert.equal(draw(11,0),0.5);
  assert.equal(draw(1000,37),0);
  assert.throws(()=>draw(12,19),/OVERFLOW/);
  assert.throws(()=>decodeLoot('!'+zero.slice(1)),/INVALID_SEED_LOOT/);
});

test('Defeat at first floor, forced switching and indoor clock, party projection',()=>{
  const q=input();
  q.night=true;
  Object.assign(q.team[0],{ban:['roar-of-time'],hp:1,statMult:9,tasteEdits:{spa:100}});
  Object.assign(q.team[1],{source:'loan',sb:20,points:80});
  Object.assign(q.team[2],{shiny:false,shinyBonus:0,rank:0,level:32,h:'',up:{}});
  const before=structuredClone(q);
  const predict=createSeedPredictor((model,rand)=>{
    assert.equal(model.night,false);
    assert.equal(model.weather,'clear');
    assert.equal(model.condition.autoSwitch,true);
    assert.equal(rand()*2**32,7);
    assert.equal(model.floors().next().value.team[0].id,theme.wild[0]);
    assert.equal(model.condition.team[1].shinyBonus,6);
    assert.equal(model.condition.team[1].source,'loan');
    assert.deepEqual(model.allies.map(x=>x.id),[483,462,226]);
    assert.equal(model.allies[0].moves.some(x=>x.key==='roar-of-time'),false);
    assert(model.allies[0].max>1);
    assert.equal(model.condition.team[0].tasteEdits,undefined);
    return stop();
  });
  assert.deepEqual(predict(q),{floor:150,cleared:149,ms:14000,geodes:[0,0,0,0,0],candy:0,shards:0,plates:[]});
  assert.deepEqual(q,before);
});

test('The row owns its travel cache. Input edits and stream replacement invalidate it',()=>{
  const q=input();
  let calls=0;
  const predict=createSeedPredictor(()=>{calls++;return one();});
  const out=predict(q);
  out.geodes[0]=100;
  assert.equal(predict(q).geodes[0],0);
  assert.equal(calls,1);
  for(const edit of [
    ()=>q.team.reverse(),()=>q.team[0].ban.push('tackle'),()=>q.team[0].rank--,
    ()=>q.team[0].level--,()=>q.team[0].shinyBonus+=2,()=>q.team[0].up.spa--,
    ()=>q.team[1].source='loan',()=>q.team[1].id=445,()=>q.theme='lush',
    ()=>q.fromFloor=100,()=>q.row.fight[0]++,()=>q.row.plan[0]++,()=>q.row.n++,
    ()=>q.row.loot53='AABA'+zero.slice(4),()=>q.row=structuredClone(q.row)
  ]){
    const n=calls;
    edit();predict(q);
    assert.equal(calls,n+1);
  }
});

test('Reprice a prefix without another fight. Plates reserve a fallback, not a direct geode',()=>{
  const q=input(),bytes=Buffer.alloc(146300);
  for(let i=0;i<bytes.length;i+=7)bytes[i]=31,bytes.fill(255,i+1,i+7);
  q.row.loot53=bytes.toString('base64');
  q.team[1].source='loan';
  let calls=0;
  const predict=createSeedPredictor(()=>{calls++;return one();});
  const quote=predict.split(q),all=freePlates([]);
  const first=quote([]);
  assert.equal(first.plates.length,4);
  assert.deepEqual(first.geodes,[0,0,0,0,0]);
  assert.equal(first.shards,4);
  const last=quote(all.slice(1));
  assert.deepEqual(last.plates,[all[0]]);
  assert.deepEqual(quote(all).plates,[]);
  assert.deepEqual(quote([]),first);
  for(const friendship of [0,1,15,40,80])assert.deepEqual(predict({...q,friendship}),first);
  assert.equal(calls,1);
});

test('Exhaustion changes same-floor consumption while the next floor starts fresh',()=>{
  // On F201 roll #5 is a candy pick if all plates were already held,
  // or a loop test after the plate type and fallback tier were drawn.
  // In 0.6.40 the F201 candy interval follows money and shards.
  const sample=(floor,i)=>floor===201&&i===2 ? .9999 : floor===201&&i===5 ? (636.8+20+13.9/2)/725.8 : .8;
  const empty=seedRewards(sample,theme,150,202,[]);
  const full=seedRewards(sample,theme,150,202,['ice']);
  assert.equal(empty.plates.length,0);
  assert.deepEqual(full.plates,['ice']);
  assert.equal(empty.candy,full.candy+1);
  assert.deepEqual(full.geodes,empty.geodes);
});

test('Wave repricing rejects misses and never trusts an unrelated result or opens a fight',()=>{
  const q=input();
  let calls=0;
  const predict=createSeedPredictor(()=>{calls++;return one();});
  assert.throws(()=>predict.reprice(q),/MISSING_SEED_TRIP/);
  const first=predict(q);
  assert.deepEqual(predict.reprice({...q,plates:['ice']},{...first,cleared:999}),first);
  assert.throws(()=>predict.reprice({...q,theme:'crystal'},first),/MISSING_SEED_TRIP/);
  assert.throws(()=>predict.reprice(structuredClone(q),first),/MISSING_SEED_TRIP/);
  q.row.fight[0]++;
  assert.throws(()=>predict.reprice(q,first),/MISSING_SEED_TRIP/);
  assert.equal(calls,1);
});

test('Clock uses the previous rounded survivors, absolute deep boundary and no extra floor at cap',()=>{
  const q=input();
  const stages=1001-q.fromFloor;
  const clearSteps=Array.from({length:stages},(_,i)=>10*(i+1));
  const aliveAfter=clearSteps.map(()=>3);
  aliveAfter[99]=1; // F249 survivors determine the first deep wall at F250.
  const trial={stage:stages,clearSteps,aliveAfter,underSteps:clearSteps.at(-1)+1};
  const clock=undergroundClock(150,{...trial,stage:1000});
  const expected=Math.round(1010+101*.83+(100*10000+5000*1.8)/2800);
  assert.equal(clock.at[249],expected);
  const out=createSeedPredictor(()=>trial)(q);
  assert.deepEqual([out.floor,out.cleared,out.ms],[1000,1000,(clock.at.at(-1)+1)*2800]);
});

test('Dispatch-specific rounding keeps native damage order, including status modifiers',()=>{
  const a={level:100,stats:{spa:541}},b={stats:{spd:238}};
  const calc=orderedAttack(a,b,{move:{power:100,accuracy:1},physical:false,stab:true,climate:1,eff:1},1);
  assert.equal(Math.floor((42/50*(541/238)*100+2)*1.5*.85),245);
  assert.equal(calc.hit(100,'','',1,.85),246);
  assert.equal(calc.score('poison','freeze'),calc.score());
  assert(calc.score('poison','')<calc.score());
});

test('Reject incomplete material, invalid settings, conflicting individuals and ineligible loans before execution',()=>{
  let calls=0;
  const predict=createSeedPredictor(()=>{calls++;return stop();});
  for(const edit of [
    q=>q.team.pop(),q=>q.row.n=-1,q=>q.row.plan[0]=-1,q=>q.row.fight[1]=2**32,
    q=>q.row.loot53='',q=>q.plates=['normal'],q=>q.fromFloor=151,q=>q.theme='other',
    q=>q.night=undefined,q=>q.friendship=10,q=>q.team[0].key='b',
    q=>q.team[0].shinyBonus=undefined,q=>q.team[1].up=null,q=>q.team[0].ban=['???'],
    q=>q.team[0].source='loan',q=>q.team[2].away=true,
    q=>Object.assign(q.team[2],{source:'loan',usedToday:true}),
    q=>q.team[1].source=q.team[2].source='loan',
    q=>{q.team[1].id=72081;q.team[2].id=72141;}
  ]){
    const q=input();
    edit(q);
    assert.throws(()=>predict(q),RangeError);
  }
  assert.equal(calls,0);
});
