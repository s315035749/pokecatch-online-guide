import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { pickBox, parseBox } from '../docs/.vitepress/theme/utils/box.mjs';
import { referenceFeatures } from './reference-build.mjs';
import { marketSnapshot, tradeInfoFor } from './reference-special.mjs';

const read = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+name+'.json',import.meta.url)));
const db=read('win-rules'), box=read('box-rules'), dex=read('pokedex-full'), index=read('pokemon-index');
const holiday=dex.list.find(p=>p.id===90125);
const unique=[17201,90025,90125,90225], noShiny=[90125,90225];

test('The original 0.6.32 gift and published market source remain independently addressable',()=>{
  const source={version:'0.6.32',build:'d26d21e3d6',sha256:'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5'};
  assert.equal(referenceFeatures(source).tradeMarket,true);
  const market=marketSnapshot(source.build);
  assert.deepEqual([market.version,market.build,market.sha256],Object.values(source));
  assert.ok(!market.species.some(([id])=>unique.includes(id)));
});

test('Holiday Pikachu has its own battle stats, gift and effective learnset',()=>{
  assert.equal(referenceFeatures(db).tradeMarket,true);
  for(const entry of [box,read('win-reference'),read('win-targets'),dex.dexRules]){
    assert.deepEqual([entry.version,entry.build],[db.version,db.build]);
  }
  assert.deepEqual([holiday.num,holiday.nameZh,holiday.nameEn,holiday.bst],[25,'圣诞皮卡丘','Holiday Pikachu',380]);
  assert.equal(holiday.catchKind,'gift');
  assert.match(holiday.habitats[0],/12 月 25 日.*普通色 Lv.30/);
  assert.match(holiday.habitatsEn[0],/Dec 25.*non-Shiny Lv. 30/);
  const {base,types,learn}=db.stats[90125];
  assert.deepEqual(base,{hp:45,atk:60,def:50,spa:70,spd:60,spe:95});
  assert.deepEqual(types,['electric','ice']);
  assert.deepEqual(holiday.stats,base);
  assert.deepEqual(learn,[[1,'thunder-shock'],[5,'powder-snow'],[9,'thunder-wave'],[14,'quick-attack'],
    [19,'electro-ball'],[23,'icy-wind'],[27,'spark'],[32,'aurora-beam'],[37,'discharge'],
    [41,'thunderbolt'],[45,'ice-beam'],[60,'iron-tail'],[65,'thunder'],[69,'blizzard']]);
  assert.deepEqual(holiday.learnset.map(m=>[m.lv,m.key,m.sourceId]),learn.map(row=>[...row,90125]));
  assert.ok(db.immunity.paralysis.includes(90125));
  assert.ok(db.immunity.freeze.includes(90125));
  assert.ok(existsSync(new URL('../docs/public/sprites/pokemon/25.png',import.meta.url)));
  assert.match(readFileSync(new URL('../docs/.vitepress/theme/utils/sprite.ts',import.meta.url),'utf8'),/90125: 25,/);
});

test('Unique, color lock, regional progress and trade eligibility are separate',()=>{
  assert.deepEqual(box.unique,unique);
  assert.deepEqual(box.noShiny,noShiny);
  for(const key of ['unique','noShiny'])assert.deepEqual(Object.values(index).filter(p=>p[key]).map(p=>p.id),box[key]);
  assert.equal(box.regions[90125],'kanto');
  const grid=read('pokedex-grid');
  assert.deepEqual(grid.regions.map(r=>[r.normalCount,r.shinyCount]),[[151,146],[100,94],[135,125],[107,91],[156,138],[72,66]]);
  for(const r of grid.regions){
    assert.equal(r.shinyCount,box.pools[r.key].length);
    for(const ids of [r.lockedIds,r.unlockedIds,box.pools[r.key]])assert.ok(!ids.includes(90125));
  }
  const trade=marketSnapshot(db.build);
  assert.equal(tradeInfoFor(db.version,db.build,db.sha256).worldTrade.sha256,db.sha256);
  assert.equal(trade.sha256,tradeInfoFor(db.version,db.build).worldTrade.sha256);
  assert.equal(trade.species.length,769);
  assert.ok(!trade.species.some(([id])=>unique.includes(id)));
  assert.deepEqual(trade.species,marketSnapshot('9e78ef7b17').species);
});

test('Export and import keep the Christmas gift in its original slot',()=>{
  for(const ids of [[90125],[25,90125],[90125,25]]){
    const mons=ids.map((id,i)=>({id,uid:'sample'+i,level:30,rank:0,shiny:false}));
    const input=pickBox({mons,dex:{},autoSwitch:true});
    const parsed=parseBox(JSON.stringify(input));
    assert.deepEqual(parsed.mons.map(m=>[m.id,m.level,m.shiny]),ids.map(id=>[id,30,false]));
    input.mons[0].id=999999;
    assert.throws(()=>parseBox(JSON.stringify(input)),/Invalid Box file/);
  }
});
