import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import {priceHistogram,reprice} from './underground-public-reprice.mjs';
import {checkedLoot,drawPool,loot640} from '../docs/.vitepress/theme/utils/undergroundLootTables.mjs';
import {publicProfile,ownedLocks} from '../docs/.vitepress/theme/utils/undergroundPublicProfile.mjs';
import {depthReader,publicDistribution} from '../docs/.vitepress/theme/utils/undergroundPublicDepth.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/undergroundPublicPolicy.mjs';
import {tripOf,restore,scheduleId} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';

const fee=(min,counts=[1],guest=null)=>priceHistogram({fromFloor:150,guest},{min,counts},counts.reduce((x,y)=>x+y));
const near=(x,y)=>assert.ok(Math.abs(x-y)<3e-8,`${x} vs ${y}`);
const [version,build,sha256]=loot640;
const digest='c'.repeat(64);
const fixture={...data,revision:'ug-reprice-'+digest.slice(0,16),repricing:{kind:'fixed-clears-v1',
  battleRevision:data.revision,loot:{version,build,sha256},digest}};

test('no berry drops, and F250 includes both the new wall and guardian rolls',()=>{
  const loot=checkedLoot();
  assert.equal(loot.past.length,8);
  for(const guard of [true,false])for(const i of [6,7]){
    const pool=drawPool(loot,i,guard);
    assert.ok(!pool.some(x=>x.key.includes('berry')));
    assert.equal(pool.find(x=>x.key==='geo4').weight,(guard?[.38,.57]:[.30,.45])[i-6]);
  }
  const total=guard=>drawPool(loot,7,guard).reduce((s,x)=>s+x.weight,0);
  near(fee(250)[5]-fee(249)[5],1.2*1.3*2*(.45/total(false)+.57/total(true)));
  near(fee(250)[6]-fee(249)[6],1.2*1.3*2*(13.9/total(false)+16.9/total(true)));
});

test('use cleared floors with their frequencies, including an immediate defeat and the cap',()=>{
  assert.deepEqual(fee(149),Array(7).fill(0));
  assert.ok(fee(1000)[5]>fee(999)[5]);
  const mix=fee(249,[1,0,1]);
  mix.forEach((v,i)=>near(v,(fee(249)[i]+fee(251)[i])/2));
  assert.notEqual(mix[5],fee(250)[5]);
  for(const min of [148,1001])assert.throws(()=>fee(min),/range/);
  assert.throws(()=>fee(250,[-1,3]),/frequency/);
  assert.throws(()=>priceHistogram({fromFloor:150,guest:null},{min:250,counts:[1]},128),/incomplete/);
});

test('guest credit applies exactly once to shards and candy only, including a guest in front',()=>{
  const own=fee(321);
  for(const guest of [0,1,2])fee(321,[1],guest).forEach((v,i)=>near(v,own[i]*(i===0||i===6?1.15:1)));
});

test('reject missing selection bins, mixed clocks, malformed revisions and a changed report archive',()=>{
  assert.throws(()=>reprice([]),/training/);
  assert.throws(()=>reprice([],data,{}),/archive/);
  assert.throws(()=>reprice([],{...data,revision:'other'}),/base/);
  assert.equal(publicProfile(data).conditional,false);
  assert.deepEqual(publicProfile(fixture),{conditional:true,battle:'0.6.35',clock:'0.6.351',loot:'0.6.40'});
  for(const change of [{loanTiming:null},{repricing:null},{version:'0.6.401'},{revision:data.revision}])
    assert.throws(()=>prepare({...fixture,...change}),/PUBLIC_PRICE_MISMATCH/);
});

test('never restore old dispatch progress or a mismatched distribution against new prices',()=>{
  const stored={id:scheduleId(56,1,'A','0,1,3,4',0),day:'test',revision:data.revision,wave:0,refreshes:[],done:false,sent:null};
  assert.equal(restore(data,stored,'test').id,stored.id);
  assert.equal(restore(fixture,stored,'test'),'mismatch');
  const archive={revision:data.revision,byTrip:[{min:250,counts:[1]}]};
  assert.equal(publicDistribution(fixture,archive,0),undefined);
  assert.equal(depthReader(fixture,archive)(0).mean,null);
  archive.revision=fixture.revision;
  assert.equal(depthReader(fixture,archive)(0).mean,251);
});

test('collected Arceus forms still lock their colour, retaining the actual individual',()=>{
  const members=Object.fromEntries([493,49301,-49302,3,4,5,6,7,8].map(x=>[x,{uid:String(x)}]));
  const columns=[[493,3,4],[5,49301,6],[7,8,-49302]].map(ids=>({...data.columns[0],ids}));
  const fake={members,columns,panels:data.panels};
  const {cols}=prepare(fake);
  assert.ok(cols[0].bits[0]&cols[1].bits[0]);
  assert.equal(cols[0].bits[0]&cols[2].bits[0],0);
  assert.ok(ownedLocks(fake,columns[1]).includes('49301'));
  assert.throws(()=>ownedLocks(fake,{ids:[49301,-49302,3],guest:null}),/ARCEUS_TEAM/);
  assert.throws(()=>ownedLocks(fake,{ids:[493,3,4],guest:0}),/ARCEUS_TEAM/);
});

test('binding one guest template ten times gives ten distinct friends without consuming the owned slot',()=>{
  const k=data.columns.findIndex(t=>t.guest!==null);
  const loans=Array.from({length:10},(_,i)=>tripOf(data,k,i).loan);
  for(const field of ['uid','owner'])assert.equal(new Set(loans.map(x=>x[field])).size,10);
  assert.equal(new Set(loans.map(x=>x.template)).size,1);
  assert.equal(ownedLocks(data,data.columns[k]).length,2);
  assert.equal(ownedLocks(data,data.columns[0]).length,3);
  assert.throws(()=>tripOf(data,k,10),/INVALID_DISPATCH_INDEX/);
});
