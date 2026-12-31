import test from 'node:test';
import assert from 'node:assert/strict';
import {drawPool,completeLoot640,loot640} from '../docs/.vitepress/theme/utils/undergroundLootTables.mjs';
import {supportsLoot,settleFriendLoot,friendBonus,poolFor,band,lootModel} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {tripCandy} from '../docs/.vitepress/theme/utils/undergroundGoals.mjs';
import {freePlates,seedRewards,decodeLoot} from '../docs/.vitepress/theme/utils/ugSeedEngineLoot.mjs';
import {undergroundClock,undergroundWallMs,undergroundMultiplier,floorPlan} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {targets} from '../docs/.vitepress/theme/utils/ugBoxModel.mjs';
const cave=targets.underground;
const [version,build,sha256]=loot640;
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);

test('0.6.40 guards use g, including zero, default to w only if absent and never draw PAST',()=>{
  const loot={past:['starf-berry'],items:[
    {kind:'money',id:'money',w:[80],g:[2],guard:true},
    {kind:'shards',id:'shards',w:[20]},
    {kind:'geode',id:'geode4',tier:4,w:[.45],g:[.57],guard:true},
    {kind:'item',id:'rare-candy',guard:true,w:[2],g:[0]},
    {kind:'plate',id:'plate',guard:true,w:[1.2]}
  ]};
  const rows=(g,flags)=>drawPool(loot,0,g,flags).map(({key,weight})=>[key,weight]);
  assert.deepEqual(rows(true),[['money',2],['geo4',.57],['plate',1.2]]);
  assert.deepEqual(rows(true,{geo4:false,plate:false}),[['money',2]]);
  assert.deepEqual(rows(false),[['money',80],['shards',20],['geo4',.45],['rare',2],['plate',1.2]]);
});

test('Reject the old seven-band generator and a missing guard column under the new identity',()=>{
  const bad=structuredClone(cave);
  for(const item of bad.loot.items)delete item.g;
  const combat={version,build,sha256};
  assert.equal(completeLoot640(bad.loot),false);
  assert.equal(supportsLoot({...combat,underground:bad},combat),false);
  assert.equal(supportsLoot(targets,{...combat,sha256:'0'.repeat(64)}),false);
  if(targets.version===version){
    assert.equal(supportsLoot(targets,combat),true);
    assert.equal(supportsLoot({...targets,sha256:'0'.repeat(64)},combat),false);
    const reordered=structuredClone(cave.loot);
    reordered.items.reverse();
    assert.equal(completeLoot640(reordered),false);
    assert.equal(band(249),6);
    assert.equal(band(250),7);
    assert.deepEqual([false,true].map(g=>Object.fromEntries(poolFor(7,g,{})).geo4),[.45,.57]);
  }
});

test('All active bands agree on rare candy, four-bay full-pool geodes, and collection bonuses',()=>{
  for(const profile of [{},{geo4:false,plate:false},{stone:false,sinnoh:false,fossil:false}]){
    const quote=lootModel(profile);
    const one=f=>quote(1,{counts:{[f]:1},n:1});
    for(const start of cave.loot.bands){
      const f=Math.ceil(start/10)*10;
      const sugar=f=>tripCandy({start:1,through:f,profile});
      const prev=one(f-1),now=one(f);
      let supreme=0;
      for(const guard of [false,true]){
        const pool=poolFor(band(f),guard,profile),w=Object.fromEntries(pool);
        const total=pool.reduce((s,[,v])=>s+v,0),k=guard?'guard':'wall';
        const rate=undergroundMultiplier(1)*2/total;
        close(sugar(f)[k]-sugar(f-1)[k],rate*w.rare);
        supreme+=rate*(w.geo4??0);
      }
      close(now.geodes[4]-prev.geodes[4],supreme);
    }
  }
  const raw={money:60,shards:3,items:{'rare-candy':2},geodes:[1,2,3,4,5],plates:['fire']};
  assert.deepEqual([0,1,15,40,80].map(friendBonus),[0,.03,.06,.10,.15]);
  const draws=[0,.1,.9],paid=settleFriendLoot(raw,friendBonus(80),()=>draws.shift());
  assert.deepEqual(paid,{...raw,money:69,shards:4});
  assert.equal(draws.length,0);
});

test('All-plate extreme reaches the exact finite 19/38 limits and uses two fewer draws per exhausted plate',()=>{
  const max=1-2**-53;
  for(const [f,count] of [[249,19],[250,38]]){
    for(const available of [true,false]){
      let i=0;
      const trace=(floor,j)=>{
        assert.equal(floor,f);assert.equal(j,i++);
        const block=available?19:11;
        const offset=j%block;
        return (available?[2,6,11,15]:[2,4,7,9]).includes(offset)?max:0;
      };
      const reward=seedRewards(trace,cave.themes[0],f,f,available?freePlates([]):[]);
      const groups=count/19;
      assert.equal(i,groups*(available?19:11));
      assert.equal(reward.plates.length,available?4*groups:0);
      assert.deepEqual(reward.geodes,[0,0,0,0,0]);
    }
  }
});

test('No consumption before entry, 53-bit numerators, guarded row boundary and cap',()=>{
  const bytes=Buffer.alloc(146300);
  bytes[bytes.length-1]=1;
  const sample=decodeLoot(bytes.toString('base64'));
  assert.equal(sample(1000,37),2**-53);
  for(const args of [[0,0],[1001,0],[250,-1],[250,38],[249,19],[249,.5]])
    assert.throws(()=>sample(...args),/SEED_LOOT_OVERFLOW/);
  const none=seedRewards(()=>assert.fail('no credited floor'),cave.themes[0],150,149,[]);
  assert.equal(none.candy+none.shards,0);
});

test('F250 wall uses preceding survivors, entry failure and cap have no additional dig',()=>{
  assert.deepEqual([0,1,2,3].map(a=>undergroundWallMs(a,150,250)),[9000,9000,6000,5000]);
  assert.equal(undergroundWallMs(2,150,249),12000);
  const empty=undergroundClock(150,{stage:149,underSteps:5,aliveAfter:[],clearSteps:[]});
  assert.equal(empty.ms,16800);
  const cap=undergroundClock(1000,{stage:1000,underSteps:12,aliveAfter:[2],clearSteps:[11]});
  assert.equal(cap.ms,(Math.round(11+.83+5000/2800)+1)*2800);
  const list=[...floorPlan({mode:'underground',fromFloor:400,toFloor:400,underTiming:true},cave.themes[0],0,()=>0)];
  assert.deepEqual(list.map(x=>x.guard),[false,false,false,true]);
  assert.equal(list.at(-1).camps,2);
  assert.equal(list.at(-1).team[0].rank,5);
});
