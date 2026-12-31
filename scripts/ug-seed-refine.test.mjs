import {seedRules} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {waveCandidates,guestPool,guestOptions,withGuest} from '../docs/.vitepress/theme/utils/ugSeedPlanner.mjs';
import {initialTeams,searchSeedWave} from '../docs/.vitepress/theme/utils/ugSeedSearch.mjs';
import {dispatchMembers} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';

const shown=['industrial','crystal','flooded','volcanic'];
const ids=[483,72081,643,609,445,598,382,249,149,248,462,212];
function input(size){
  const box=pickBox({mons:ids.slice(0,size).map(id=>({id,level:100,rank:5,shiny:true})),under:{extra:3,best:150}});
  const seed={version:1,game:seedRules.game,build:seedRules.build,script:seedRules.script,used:[],plates:[],shown,sent:0,n:10,
    rows:Array.from({length:10},(_,i)=>({n:10+i}))};
  return {revision:1,box,seed,shown,used:[],sent:0,plates:[],friendship:80,borrowTier:4};
}
const raw=(score,ms=1000,plates=[],floor=200)=>({floor,cleared:floor-1,ms,geodes:[0,0,0,0,score],candy:4,shards:7,plates});
const plain=(...indices)=>indices.map((i,slot)=>({slot,theme:shown[slot],dispatchOrder:slot,fromFloor:150,
  order:i.map(k=>'1:'+k),bans:i.map(()=>[])}));
function setup(){
  const q=input(2),pool=guestPool(q),trips=waveCandidates(q,pool);
  const [g]=initialTeams(q.box,1,trips,shown,[],80,[]);
  const j=g.team.findIndex(m=>m.source==='loan');
  const other=pool.find(m=>m.id!==g.trip.loan.id&&withGuest(q,g,m,j));
  assert.ok(other);
  return {q,pool,trips,g,j,other,options:group=>guestOptions(q,pool,group)};
}

test('a filled loan slot can improve from the existing shortlist without changing the lender or either owner',async()=>{
  const {q,pool,trips,g,j,other,options}=setup();
  const seen=new Set();
  const out=await searchSeedWave({...q,trips,guestOptions:options,predict:({theme,team})=>{
    if(theme===g.trip.theme)seen.add(team[j].id);
    return raw((theme===g.trip.theme?10:0)+Number(team[j].id===other.id));
  }});
  const [choice]=out.trips;
  assert.equal(choice.loan.id,other.id);
  assert.equal(choice.loan.owner,g.trip.loan.owner);
  assert.equal(choice.slot,g.trip.slot);
  assert.deepEqual(choice.order.filter((_,i)=>i!==j),g.trip.order.filter((_,i)=>i!==j));
  for(const m of pool)if(withGuest(q,g,m,j))assert.ok(seen.has(m.id));
  assert.deepEqual(dispatchMembers(q.box,choice).map(m=>m.key),choice.order);
  assert.equal(choice.fb,.15);
  assert.deepEqual(choice.geodes,[0,0,0,0,11]);
  assert.equal(choice.candy,4.6);
});
test('ties and an exact day limit keep the original borrowed party',async()=>{
  const {q,trips,g,j,other,options}=setup();
  const out=await searchSeedWave({...q,trips,elapsedMs:86400000-2000,guestOptions:options,
    predict:({team})=>team[j].id===other.id?raw(5,2000):raw(1)});
  assert.deepEqual(out.trips[0].order,g.trip.order);
});
test('exchange across a third team after the initial winning swap, preserving slot, order, bans and original objects',async()=>{
  const q=input(9),trips=plain([0,1,2],[3,4,5],[6,7,8]),snapshot=structuredClone(trips);
  const predict=({theme,row,team})=>{
    const i=row.n-10;
    const keys=team.map(m=>m.index).join(',');
    const scores=[{'0,1,2':5,'3,1,2':8,'3,7,2':10},{'3,4,5':5,'0,4,5':7},{'6,7,8':5,'6,1,8':6}];
    return raw((i===shown.indexOf(theme)?20:0)+(scores[i][keys]??0),1000,[],180+i);
  };
  const r=await searchSeedWave({...q,trips,predict});
  assert.deepEqual(r.trips.map(t=>t.order),plain([3,7,2],[0,4,5],[6,1,8]).map(t=>t.order));
  assert.deepEqual(r.trips.map(t=>t.slot),[0,1,2]);
  assert.deepEqual(trips,snapshot);
  assert.equal(r.scores[0],83);
});
test('reprices successors and clock before accepting a replacement, including cancellation',async()=>{
  const {q,trips,g,j,other,options}=setup();
  q.box=input(6).box;
  const second=plain([2,3,4])[0];
  second.slot=(g.trip.slot+1)%4;
  second.dispatchOrder=1;
  second.theme=shown[second.slot];
  const args={...q,trips:[...trips,second],guestOptions:x=>x.trip.loan?options(x):[],swap:false};
  let repriced=0;
  const predict=({team,plates,theme,row})=>{
    const first=row.n===10,borrow=team.some(m=>m.source==='loan');
    if(first!==borrow||theme!==(first?g.trip.theme:second.theme))return raw(0);
    if(!first)return raw(plates.includes('ground')?0:4,3000);
    return team[j].id===other.id?raw(6,8000,['ground']):raw(5,2000);
  };
  predict.reprice=x=>{repriced++;return predict(x);};
  const out=await searchSeedWave({...args,predict});
  assert.equal(out.scores[0],9);
  assert.deepEqual(out.trips[0].order,g.trip.order);
  assert.ok(repriced>0);
  assert.ok(out.trips.every(t=>t.claim===3000/60000));
  let stop=false;
  await assert.rejects(searchSeedWave({...args,cancelled:()=>stop,predict:x=>{
    if(x.team[j].source==='loan'&&x.team[j].id===other.id)stop=true;
    return predict(x);
  }}),{name:'AbortError'});
});

test('an earlier physical guest UID cannot win a new slot even if the same species is allowed',async()=>{
  const {q,g,j,trips,other,options}=setup();
  const next=withGuest(q,g,other,j);
  const occupied=next.trip.loan;
  const got=await searchSeedWave({...q,trips,priorLoans:[occupied],guestOptions:options,
    predict:({team})=>{assert.notEqual(team[j].key,next.team[j].key);return raw(2);}});
  assert.equal(got.trips[0].loan.id,g.trip.loan.id);
});

test('fixed order swaps retain the guest and reject illegal double Mega parties',async()=>{
  const {q,trips,j,g}=setup();
  q.box=input(6).box;
  q.box.mons[2].id=72141;
  const other=plain([2,3,4])[0];
  other.slot=(g.trip.slot+1)%4;
  other.dispatchOrder=1;
  other.theme=shown[other.slot];
  const r=await searchSeedWave({...q,trips:[...trips,other],predict:({team})=>{
    assert.ok(team.filter(m=>[72141,72081].includes(m.id)).length<=1);
    const borrowed=team.find(m=>m.source==='loan');
    if(borrowed)assert.equal(team[j].key,g.team[j].key);
    return raw(2);
  }});
  assert.deepEqual(r.trips[0].loan,g.trip.loan);
  assert.ok(r.stats.refinements>0&&r.stats.refinements<6);
});
