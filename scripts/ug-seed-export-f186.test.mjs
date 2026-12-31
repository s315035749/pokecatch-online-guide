import test from 'node:test';
import assert from 'node:assert/strict';
import {pickBox,parseBox,storeBox,readBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {matchesSeedVersion,dayMaterial,seedRules,seedForBox,validatedSeed} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import {initialRecord,advance,materialize,countForm,recordEvent,confirmDay} from '../docs/.vitepress/theme/utils/ugSeedDays.mjs';
import {encodeTrip,packTrip} from '../docs/.vitepress/theme/utils/ugSeedPack.mjs';

const stamp={version:1,game:'0.6.40',build:'4e68b45bee',script:'/bundle/app.279cf4dacc.js'};
const old={version:1,game:'0.6.354',build:'94ea9c5723',script:'/bundle/app.a1d85fb417.js'};
const day='2026-12-31',tomorrow='2027-01-01',shown=seedRules.themes.slice(0,4);
function fixture(){
  const mk=(id,shiny=false)=>({id,level:100,rank:5,shiny,uid:'test-'+id});
  return {
    v:2,trainer:{id:'synthetic',since:12},mega:{r0:1},travel:{to:['johto','hoenn','sinnoh','unova','kalos']},
    adv:{badges:['Forêt'],chapter:101,unlocked:102},seen:{493:true},dex:{564:{},566:{},696:{},698:{}},
    mons:[mk(49301,true),mk(49302),mk(25)],pension:{mons:[{mon:mk(49303)}]},tradeOut:{mon:mk(49304)},
    under:{slots:[],day,extra:3,sent:9,n:109,next:shown,top:160,best:15,rec:1,plates:{dark:1},
      used:Object.fromEntries(['test-49302','test-49303',...Array.from({length:25},(_,i)=>'past'+i)].map(id=>[id,1]))}
  };
}
function exported(){
  const save=fixture(),box=pickBox(save);
  const seed=seedForBox(save,box,day,()=>shown,seedRules,dayMaterial);
  return {...box,undergroundSeed:seed};
}
test('owned ordinary plate forms include daycare, exclude Shiny and escrow, and retain physical offsets',()=>{
  const box=parseBox(JSON.stringify(exported()));
  assert.equal(matchesSeedVersion(box.undergroundSeed),true);
  assert.deepEqual(box.undergroundSeed.plates,['water','grass','dark']);
  assert.deepEqual(box.undergroundSeed.used,[1,3]);
  assert.deepEqual(box.mons.map(m=>[m.id,m.shiny]),[[49301,true],[49302,false],[25,false],[49303,false]]);
  assert.equal(box.mons[3].source,'daycare');
  const s=fixture();
  s.under.slots=[{mons:[{id:493,level:90},{id:25,level:90,lent:{}}]}];
  const busy=pickBox(s);
  assert.equal(busy.mons.length,5);
  assert.throws(()=>seedForBox(s,busy,day,assert.fail,seedRules,assert.fail),/BUSY/);
});
test('daily data and reserve must independently match version, bundle and build',()=>{
  const box=exported(),seed=box.undergroundSeed;
  const reserve={...stamp,first:110,rows:[encodeTrip(packTrip(dayMaterial(fixture().trainer,110)))]};
  const parse=(a,b)=>parseBox(JSON.stringify({...box,undergroundSeed:a,undergroundReserve:b}));
  assert.equal(parse(seed,reserve).undergroundReserve.length,1);
  for(const fields of [old,{game:'0.6.354'},{build:old.build},{script:old.script},{script:undefined},{version:0}]){
    const bad={...seed,...fields};
    assert(!matchesSeedVersion(bad));
    assert.throws(()=>validatedSeed(bad,box),/INVALID_UNDERGROUND_SEED/);
    assert.equal(parse(bad,reserve).undergroundSeed,undefined);
    assert.equal(parse(bad,reserve).undergroundReserve,undefined);
    const mixed=parse(seed,{...reserve,...fields});
    assert.equal(mixed.undergroundReserve,undefined);
    assert.deepEqual(mixed.undergroundSeed,seed);
  }
  assert.equal(parse(seed,{first:110,version:1,rows:reserve.rows}).undergroundReserve,undefined);
});
test('old in-memory, IDB and expired contexts cannot resume or acknowledge a current record',async t=>{
  const box=exported(),seed=box.undergroundSeed;
  const start=initialRecord(seed,17,21);
  for(const fields of [old,{script:undefined},{script:old.script},{version:undefined}]){
    const prior={...start,...fields};
    assert.throws(()=>initialRecord({...seed,...fields},17,21),/VERSION/);
    assert.throws(()=>countForm(prior,tomorrow),/VERSION/);
    assert.throws(()=>advance(prior,tomorrow,10,shown,true),/VERSION/);
    assert.throws(()=>materialize(prior,[],box),/VERSION/);
    assert.throws(()=>recordEvent(prior,{sent:10,pending:[{}],plates:[]},'send'),/VERSION/);
    await assert.rejects(confirmDay({...seed,...fields},17,{},'send'),/VERSION/);
  }
  const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  let stored;
  const storage={setItem:(_,s)=>{stored=s;},getItem:()=>stored};
  Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});
  t.after(()=>{if(before)Object.defineProperty(globalThis,'localStorage',before);else delete globalThis.localStorage;});
  t.mock.method(Date,'now',()=>Date.parse(tomorrow));
  stored=JSON.stringify({...box,undergroundSeed:{...seed,...old,script:undefined}});
  assert.equal(readBox().undergroundSeedIssue,'VERSION');
  assert.equal(readBox().mons.length,4);
  storeBox(storage,box,18);
  assert.equal(readBox().undergroundSeedIssue,'EXPIRED');
  assert.equal(readBox().undergroundSeed,undefined);
  assert(!stored.includes('loot53'));
});
test('a verified continuation uses the exact ordinal, clears daily locks and keeps plates',()=>{
  const box=exported(),seed=box.undergroundSeed;
  const initial=initialRecord(seed,41,21);
  assert.equal(countForm(initial,tomorrow).value,10);
  assert.throws(()=>advance(initial,tomorrow,9,shown,false),/VERIFY/);
  const record=advance(initial,tomorrow,9,shown,true);
  const rows=Array.from({length:10},(_,i)=>dayMaterial(fixture().trainer,109+i));
  const resumed=materialize(record,rows.map(packTrip),box);
  assert.deepEqual(resumed,{...stamp,day:tomorrow,n:109,sent:0,used:[],shown,plates:seed.plates,rows});
  assert.equal(seed.day,day);
  assert.equal(seed.sent,9);
  assert.equal(advance(initial,tomorrow,10,shown,true).n,110);
  assert.throws(()=>materialize(record,rows.slice(1).map(packTrip),box),/MISSING/);
});
