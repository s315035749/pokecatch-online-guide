import test from 'node:test';
import assert from 'node:assert/strict';
import {
  supportsLoot, poolFor, friendBonus, settleFriendLoot, durationMs, stepCost, withFriendBonus, lootModel
} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {loanMembers} from '../docs/.vitepress/theme/utils/boxTeam/loans.mjs';
import {dispatchMembers} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import {example} from './box-underground-example.mjs';
import boxRules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};

const version={version:'0.6.33',build:'85caf67db8',
  sha256:'b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad'};
const underground={guard:10,starts:[1,25,50,75,100,150]};

test('reviewed 0.6.33 drops require the exact combat bundle and matching target progression',()=>{
  const data={version:version.version,build:version.build,underground};
  assert(supportsLoot(data,version));
  assert(!supportsLoot(data,{...version,sha256:version.sha256.slice(0,-1)+'0'}));
  assert(!supportsLoot({...data,build:'unreviewed'},{...version,build:'unreviewed'}));
  assert(!supportsLoot({...data,underground:{...underground,starts:[1,25,50,75,100,125]}},version));
  const old={version:'0.6.32',build:'d26d21e3d6',
    sha256:'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5'};
  assert(supportsLoot({...old,underground},old));
  assert(!supportsLoot(data,old));
  assert(!supportsLoot({...old,underground},{...old,
    sha256:'84d26a2ecc717f1928f64b7470f8b66652a7e8346cae6fb7f8c07fb768cbfe40'}));
});

test('0.6.33 pool totals, elapsed steps and per-item rounding match a four-bay dispatch',()=>{
  const weights=[[866.8,46.8],[840.25,55.25],[815.55,65.55],[791.5,62],[758.9,85.9],[725.6,88.6],[725.8,88.8]];
  for(const [i,row] of weights.entries())for(const [guard,w] of row.entries()){
    const total=poolFor(i,!!guard,{}).reduce((s,[,n])=>s+n,0);
    assert(Math.abs(total-w)<1e-8);
  }
  // F1 through F59, 261 native steps and three survivors at every wall.
  // Preserve the historical wall explicitly. The current start uses 30s.
  assert.equal(durationMs(261,59*(.83+45000/2800)),3525200);
  assert.equal(stepCost(1,3),.83+30000/2800);
  const draws=[0.3887061339,0.4338400785,0.5195068857];
  const paid=settleFriendLoot({money:46080,shards:8,items:{'exp-candy-s':4},geodes:[0,1,0,0,0]},.15,
    ()=>draws.shift());
  assert.deepEqual(paid,{money:52992,shards:9,items:{'exp-candy-s':5},geodes:[0,1,0,0,0]});
  const v=lootModel()(1,{counts:{59:1},n:1});
  for(const [i,p] of [0,1,15,40,80].entries()){
    const f=friendBonus(p),forecast=withFriendBonus(v,f);
    assert.equal(f,[0,.03,.06,.1,.15][i]);
    assert.deepEqual(forecast.geodes,v.geodes);
    assert.equal(forecast.eq,v.shards*(1+f)+v.geodeEq);
  }
});

test('a guest in a saved trip retains the combat bonus from the recipient region',()=>{
  const {box,revision}=example(2,1);
  const guest={id:149,level:68,rank:0,shiny:true,ban:[],up:{},h:'',owner:'assumed_1',key:'copy',
    usedToday:false,away:false,regionOk:true};
  const [m]=loanMembers(revision,[{...guest,points:0}],boxRules.pools.kanto);
  assert.equal(m.shinyBonus,20);
  const trip={order:[revision+':0',m.key,revision+':1'],loan:guest,borrowTier:4,loanShinyBonus:m.shinyBonus};
  const saved=dispatchMembers({...box,shinyDex:[]},trip)[1];
  assert.equal(saved.shinyBonus,20);
  assert.equal(saved.source,'loan');
});
