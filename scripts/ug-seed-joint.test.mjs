import {seedRules} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {searchSeedWave} from '../docs/.vitepress/theme/utils/ugSeedSearch.mjs';
import {guestPool,guestOptions} from '../docs/.vitepress/theme/utils/ugSeedPlanner.mjs';

const shown=['industrial','crystal','flooded','volcanic'];
const ids=[483,609,445,598,382,249,149,248,462];
const box=pickBox({mons:ids.map(id=>({id,level:100,rank:5,shiny:true})),under:{extra:3,best:150}});
const seed={version:1,game:seedRules.game,build:seedRules.build,script:seedRules.script,used:[],plates:[],shown,sent:0,n:20,
  rows:ids.map((_,i)=>({n:20+i}))};
const trips=[0,1,2].map(slot=>({slot,theme:shown[slot],fromFloor:150,dispatchOrder:slot,
  order:[0,1,2].map(j=>'1:'+(slot*3+j)),bans:[[],[],[]]}));
const args={revision:1,box,seed,trips,keepSlots:true};
test('lower starts can reach an extra supreme, preserving the winning team and the 24h limit',async()=>{
  const base={...args,trips:trips.slice(0,1),swap:false,compareStarts:true};
  const starts=new Set();
  const predict=({fromFloor})=>{
    starts.add(fromFloor);
    return raw(fromFloor===75?2:fromFloor===50?1:0,fromFloor===75?5000:1000);
  };
  const wave=await searchSeedWave({...base,predict});
  assert.deepEqual([...starts].sort((a,b)=>a-b),[1,25,50,75,100,150]);
  assert.equal(wave.trips[0].fromFloor,75);
  assert.equal(wave.geodes[4],2);
  assert.equal(wave.swapped,false);
  assert.deepEqual(wave.trips[0].order,trips[0].order);
  const tight=await searchSeedWave({...base,predict,elapsedMs:86400000-5000});
  assert.equal(tight.trips[0].fromFloor,50);
  const tie=await searchSeedWave({...base,predict:()=>raw(0)});
  assert.equal(tie.trips[0].fromFloor,150);
});
test('a changed start reprices the next leg with the new plate prefix',async()=>{
  const predict=({row,fromFloor,plates})=>row.n===seed.n
    ?raw(0,1000,fromFloor===100?['fire']:[])
    :raw(Number(plates.includes('fire')&&fromFloor===50));
  const wave=await searchSeedWave({...args,trips:trips.slice(0,2),swap:false,compareStarts:true,predict});
  assert.deepEqual(wave.trips.map(t=>t.fromFloor),[100,50]);
  assert.equal(wave.geodes[4],1);
});
const raw=(score,ms=1000,plates=[],floor=201)=>({floor,cleared:floor-1,ms,geodes:[0,0,0,0,score],shards:0,candy:0,plates});
// Two low arrivals nominate 0 and 1. The next exchange crosses 0 and 2.
// That composition benefits from dispatching the last group first.
function fixture(onPick=()=>{},duration=1900){
  const predict=q=>{
    const {theme,team,row,plates}=q;
    const slot=shown.indexOf(theme),i=row.n-20,order=team.map(m=>m.index).join('');
    const normal=['012','345','678'][slot]===order;
    const exchange=['612','345','078'][slot]===order;
    const win=exchange&&slot!==1;
    if(win&&i===2-slot)onPick(q);
    const score=win?(i===2-slot?20:12):normal?10:0;
    return raw(score,win&&i===2-slot?duration:1000,
      i===0?[win&&slot===2?'ice':'fire']:[],200+slot);
  };
  predict.reprice=predict;
  return predict;
}

test('order the improved parties on their own pits, reprice the middle and rematerialize the entire clock',async()=>{
  const old=await searchSeedWave({...args,predict:fixture(),dispatchSearch:'fixed'});
  assert.deepEqual(old.trips.map(t=>t.slot),[0,1,2]);
  assert.equal(old.scores[0],34);
  const p=await searchSeedWave({...args,predict:fixture()});
  assert.equal(p.scores[0],50);
  assert.deepEqual(p.trips.map(t=>[t.slot,t.theme,t.dispatchOrder,t.seedResult.n]),[[2,shown[2],0,20],[1,shown[1],1,21],[0,shown[0],2,22]]);
  assert.deepEqual(p.trips.map(t=>t.order),[ ['1:0','1:7','1:8'],trips[1].order,['1:6','1:1','1:2'] ]);
  assert.ok(p.trips.every(t=>t.claim===1900/60000));
  assert.deepEqual(p.trips[0].seedResult.plates,['ice']);
  assert.ok(p.stats.repriceCalls>0);
});

test('skip inadmissible orders, abort on an added cell, retain ties and explicit opt out',async()=>{
  const old=await searchSeedWave({...args,predict:fixture(),dispatchSearch:'fixed'});
  const limit=await searchSeedWave({...args,elapsedMs:86400000-1900,predict:fixture()});
  assert.deepEqual(limit.trips.map(t=>t.order),old.trips.map(t=>t.order));
  let stop=false;
  await assert.rejects(searchSeedWave({...args,cancelled:()=>stop,predict:fixture(()=>{stop=true;})}),{name:'AbortError'});
  const tie=await searchSeedWave({...args,predict:()=>raw(1)});
  assert.deepEqual(tie.trips.map(t=>t.order),trips.map(t=>t.order));
  const off=await searchSeedWave({...args,predict:fixture(),swap:false});
  assert.equal(off.scores[0],30);
});

test('an added loan can unlock a click order and then an owner exchange',async()=>{
  const q={...args,trips:trips.slice(0,2),shown,used:[],sent:0,plates:[],borrowTier:4,friendship:80};
  const pool=guestPool(q);
  const options=g=>g.trip.loan?[]:guestOptions(q,pool,g).filter(x=>x.team[2].source==='loan').slice(0,1);
  const predict=({row,theme,team})=>{
    const s=shown.indexOf(theme),i=row.n-20;
    const match=team[1].index===1+3*s,own=team[0].index===3*s;
    const special=team[0].index===3*(1-s);
    if(!match)return raw(0);
    if(team[2].source!=='loan')return raw(own&&i===s?5:0);
    return raw(own?(i===s?6:7):special&&i!==s?11:0);
  };
  const solve=dispatchSearch=>searchSeedWave({...q,dispatchSearch,predict,guestOptions:options});
  const fixed=await solve('fixed'),after=await solve('after'),before=await solve('before'),both=await solve();
  assert.deepEqual([fixed,after,before,both].map(p=>p.scores[0]),[12,14,22,22]);
  assert.deepEqual(both.trips.map(t=>t.slot),[1,0]);
  assert.deepEqual(both.trips.map(t=>t.loan.owner),fixed.trips.map(t=>t.loan.owner).reverse());
  assert.ok(both.trips.every(t=>t.fb===.15&&t.order[2].startsWith('loan:')));
});
