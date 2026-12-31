import {seedRules} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { searchSeedWave } from '../docs/.vitepress/theme/utils/ugSeedSearch.mjs';
import { dispatchMembers } from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import { partyIssue } from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import { evaluate } from '../docs/.vitepress/theme/utils/undergroundGoals.mjs';

const caves=['industrial','crystal','flooded','volcanic'];
const opening=50;
const result=(score=0,overrides={})=>({floor:151,cleared:150,ms:1200,geodes:[0,0,0,0,score],shards:0,candy:0,plates:[],...overrides});
function example(size=1){
  const mons=Array.from({length:30},(_,i)=>({id:i+1,source:'box',away:false,level:100,shiny:false,
    rank:4,ban:[],up:{},h:''}));
  const seed={game:seedRules.game,build:seedRules.build,script:seedRules.script,version:1,n:opening,sent:0,used:[],shown:caves,plates:[],
    rows:Array.from({length:10},(_,i)=>({n:opening+i}))};
  const box={mons,shinyDex:[],linkTo:null,underground:{slots:4,extra:3,best:150,top:150},undergroundSeed:seed};
  const trips=Array.from({length:size},(_,i)=>({order:[0,1,2].map(k=>'7:'+(i*3+k)),theme:caves[i],slot:i,
    fromFloor:150,bans:[[],[],[]],dispatchOrder:i}));
  return {box,revision:7,trips,predict:()=>result()};
}
function loan(t,i,owner='assumed_'+(i+1),tier=1) {
  const key='guest_'+(i+1);
  t.order[1]='loan:7:'+owner+':'+key;
  t.loan={owner,key,id:289,level:100,rank:5,shiny:true,up:{atk:25},h:'spa',ban:['scratch'],regionOk:true,
    usedToday:false,away:false};
  t.borrowTier=tier;
  t.loanShinyBonus=12;
  t.bans[1]=['scratch'];
  return t;
}
const owned=trips=>trips.flatMap(t=>t.order).filter(k=>!k.startsWith('loan:')).map(k=>Number(k.split(':')[1]));
const call=(q,predict)=>searchSeedWave({...q,predict});

test('intact parties can change both visible pits and launch order, including an unselected pit',async()=>{
  const q=example(2),seen=new Set(),before=structuredClone(q.trips);
  const r=await call({...q,swap:false,night:true},async({team,theme,row,friendship,night})=>{
    assert.equal(friendship,0);
    assert(night);
    seen.add([row.n,team[0].index,theme].join('/'));
    return result(Number(row.n===opening ? team[0].index===3&&theme===caves[3] : team[0].index===0&&theme===caves[1]));
  });
  assert.deepEqual(r.trips.map(t=>[t.dispatchOrder,t.slot,t.order[0],t.seedResult.n]),[[0,3,'7:3',50],[1,1,'7:0',51]]);
  assert.equal(r.stats.layouts,24);
  assert.equal(seen.size,16);
  assert.equal(r.scores[0],2);
  assert.deepEqual(q.trips,before);
});

test('nine full exchanges and one fixed-order pass, disabled moves follow the member and old sample stats disappear',async()=>{
  const q=example(4), seen=new Set(), progress=[];
  q.onProgress=p=>progress.push(p);
  q.box.mons[2].ban=['vine-whip'];
  q.trips[0].bans[2]=['tackle'];
  Object.assign(q.trips[0],{terminal:{999:100},clock:[1],trials:100,changes:[{key:'7:2',disable:['tackle']}]});
  const r=await call(q,({team,row,theme})=>{
    const indexes=team.map(m=>m.index);
    assert(!partyIssue('underground',team));
    if(indexes.includes(2))assert.deepEqual(team.find(m=>m.index===2).ban,['tackle']);
    const high=indexes.some(i=>i>=6);
    const key=[row.n,indexes.join(','),theme].join('/');
    assert(!seen.has(key));seen.add(key);
    return result(Number(indexes.join()==='0,1,3'||indexes.join()==='2,4,5'),
      high?{floor:241,cleared:240}:{});
  });
  assert.equal(r.swapped,true);
  assert.equal(r.scores[0],2);
  assert.equal(r.stats.layouts,5760);
  // 352 original cells plus 102 new team rows. Six of the 108
  // changed legs were already evaluated at this exact slot and row.
  assert.equal(r.stats.refinements,54);
  assert.equal(r.stats.cells,352+102);
  assert.equal(r.stats.predictCalls,seen.size);
  assert.equal(r.stats.swaps,9);
  assert.deepEqual(owned(r.trips).sort((a,b)=>a-b),owned(q.trips));
  const moved=r.trips.find(t=>t.order.includes('7:2'));
  assert.deepEqual(moved.bans[0],['tackle']);
  assert.deepEqual(dispatchMembers(q.box,moved)[0].restore,['vine-whip']);
  assert(r.trips.every(t=>!t.clock&&!t.terminal&&!t.trials&&!t.changes));
  assert.equal(progress[0].done,0);
  assert.equal(progress.at(-1).done,progress[0].total);
  assert(progress.every((p,i)=>!i||p.done>=progress[i-1].done));
});

test('ties keep internal dispatch and original pits, inferior swaps never displace them',async()=>{
  const q=example(2);
  q.trips.reverse();
  const r=await call(q,({team})=>result(Number(['0,1,2','3,4,5'].includes(team.map(m=>m.index).join()))));
  assert.equal(r.swapped,false);
  assert.deepEqual(r.trips.map(t=>t.slot),[0,1]);
  assert.deepEqual(r.trips.map(t=>t.order),q.trips.slice().reverse().map(t=>t.order));
});

test('ordered goals use direct stones, one conversion and candy, never rank by floor',async()=>{
  const q=example();
  const scores=[result(4),result(3,{candy:7}),result(0,{candy:10}),result(0,{floor:999,cleared:998})];
  for(const [focus,expected] of [['stones',0],['balanced',1],['candy',2]]){
    const r=await call({...q,focus},({theme})=>scores[caves.indexOf(theme)]);
    assert.equal(r.trips[0].slot,expected);
  }
  const geodes=[2,5,7,1,1],shards=99;
  const r=await call(q,({theme})=>theme===caves[1]?result(1,{geodes,shards}):result(1,{candy:100}));
  assert.equal(r.trips[0].slot,1);
  assert.deepEqual(r.scores,evaluate({geodes,shards},[3,4]).scores);
  const candy=await call({...q,goal:{stones:[],candy:true}},({theme})=>scores[caves.indexOf(theme)]);
  assert.equal(candy.trips[0].slot,2);
  const stones=await call({...q,goal:{stones:[0,1,2,3,4],candy:false}},()=>result(1,{geodes,shards}));
  assert.deepEqual(stones.scores,evaluate({geodes,shards}).scores);
});

test('plate reservations are prefix-specific and split settlement reuses exactly one combat per cell',async()=>{
  const q=example(2), calls=new Set(), prices=new Set();
  q.plates=['steel'];
  const quote=({row,team,plates,theme},old)=>{
    const key=[row.n,theme,team[0].index].join('/');
    assert.equal(!!old,calls.has(key));
    calls.add(key);
    const id=key+'/'+plates.join(',');
    assert(!prices.has(id));prices.add(id);
    assert.equal(plates[0],'steel');
    if(row.n===opening)return result(0,{plates:[theme===caves[2]?'fire':'ice']});
    return result(Number(plates.includes('fire')&&theme===caves[1]),{plates:['dark']});
  };
  const predict=args=>quote(args);
  predict.reprice=quote;
  const r=await call({...q,swap:false},predict);
  assert.equal(r.stats.predictCalls,16);
  assert(r.stats.repriceCalls>0);
  assert.deepEqual(r.trips.map(t=>t.slot),[2,1]);
  assert.deepEqual(r.trips.flatMap(t=>t.seedResult.plates),['fire','dark']);
  assert.deepEqual(q.plates,['steel']);
  const plain=await call({...q,swap:false},quotePlain);
  function quotePlain({row,theme,plates}){
    if(row.n===opening)return result(0,{plates:[theme===caves[2]?'fire':'ice']});
    return result(Number(plates.includes('fire')&&theme===caves[1]),{plates:['dark']});
  }
  assert.deepEqual(plain.trips,r.trips);
  assert.equal(plain.stats.predictCalls,r.stats.prices);
});

test('five tiers only credit the borrowed trip, raw quantities and geodes remain intact',async()=>{
  for(const [tier,points] of [0,1,15,40,80].entries()){
    const q=example(2);
    loan(q.trips[0],0,'one',tier);
    const fb=[0,.03,.06,.1,.15][tier];
    const r=await call({...q,friendship:points},({team,friendship})=>{
      const guest=team.find(m=>m.source==='loan');
      if(guest){
        assert.equal(team[1],guest);
        assert.equal(guest.shinyBonus,12);
        assert.deepEqual(guest.ban,['scratch']);
      }
      assert.equal(friendship,guest?points:0);
      return result(1,{candy:3,shards:7});
    });
    assert.equal(r.scores[0],2);
    assert.equal(r.shards,7+7*(1+fb));
    assert.equal(r.candy,3+3*(1+fb));
    const t=r.trips.find(t=>t.loan);
    assert.equal(t.seedResult.fb,fb);
    assert.equal(t.seedResult.shards,7);
    assert.equal(t.seedResult.candy,3);
    assert.equal(t.seedResult.bonusEstimated,tier>0);
    assert.deepEqual(t.bans[1],['scratch']);
    assert.equal(t.loan.owner,'one');
  }
});

test('ten independent loan sources may repeat the same template; daily owner and individual limits still apply',async()=>{
  const q=example(4);
  q.trips.forEach((t,i)=>loan(t,i));
  const priorLoans=Array.from({length:6},(_,i)=>({owner:'assumed_'+(i+5),key:'guest_'+(i+5)}));
  const request={...q,friendship:1,priorLoans,sent:6,used:Array.from({length:12},(_,i)=>i+12)};
  const r=await searchSeedWave(request);
  assert.equal(new Set([...priorLoans,...r.trips.map(t=>t.loan)].map(l=>l.owner)).size,10);
  assert.equal(r.stats.swaps,4);
  assert.deepEqual(r.trips.map(t=>t.seedResult.n),[56,57,58,59]);
  await assert.rejects(searchSeedWave({...request,priorLoans:[q.trips[0].loan]}),/REUSED_TODAY/);
  await assert.rejects(searchSeedWave({...request,priorLoans:[1,2,3].map(i=>({key:'old'+i,owner:'assumed_1'}))}),/LOAN_QUOTA/);
  await assert.rejects(searchSeedWave({...request,friendship:80}),/INVALID_FRIENDSHIP/);
  q.trips[0].bans[1]=[];
  await assert.rejects(searchSeedWave(request),/LOAN_MOVES_LOCKED/);
});

test('arrival order, same cave later, partial dispatch history and no cross-run caches',async()=>{
  const q=example(2),seed=q.box.undergroundSeed;
  seed.sent=7;seed.used=[12,13,14];
  seed.rows=seed.rows.slice(0,3);
  const before=structuredClone(seed);
  const later={...q,sent:8,used:[...seed.used,6,7,8],shown:[caves[0],caves[1],'dark','lush'],swap:false};
  const first=await call(later,({row})=>result(row.n===51?2:0));
  assert.deepEqual(first.trips.map(t=>t.seedResult.n),[51,52]);
  assert.equal(first.scores[0],2);
  assert.equal((await searchSeedWave(later)).scores[0],0);
  assert.deepEqual(seed,before);
  await assert.rejects(searchSeedWave({...later,used:[]}),/INVALID_PREFIX/);
  await assert.rejects(searchSeedWave({...later,used:[...later.used,0]}),/REUSED_TODAY/);
  await assert.rejects(searchSeedWave({...later,sent:9}),/INVALID_PREFIX/);
  await assert.rejects(searchSeedWave({...later,revision:8}),/STALE_REVISION/);
});

test('reject duplicate members, illegal forms, inactive starts, stale screens and protected trips before evaluation',async()=>{
  for(const [change,reason] of [
    [q=>q.trips[1].order[0]='7:1',/REUSED_TODAY/],
    [q=>{q.box.mons[0].id=72081;q.box.mons[1].id=72141;},/MEGA_LIMIT/],
    [q=>{q.box.mons[0].id=643;q.box.mons[1].id=64602;},/TEAM_APART/],
    [q=>q.box.underground.top=q.box.underground.best=1,/INVALID_TRIP/],
    [q=>q.trips[0].theme='lush',/INVALID_TRIP/],
    [q=>q.trips[0].protected=true,/INVALID_TRIP/],
    [q=>q.box.mons[0].away=true,/REGION/],
    [q=>q.box.undergroundSeed.rows[0].n++,/SEED_ROW_MISSING/],
    [q=>q.box.undergroundSeed.game='0.6.353',/SEED_VERSION/]
  ]){
    const q=example(2);change(q);
    await assert.rejects(call(q,()=>assert.fail('no evaluation permitted')),reason);
  }
  const q=example(2);
  q.box.mons[0].id=72081;q.box.mons[3].id=72141;
  const r=await call(q,({team})=>{assert(!partyIssue('underground',team));return result();});
  assert.equal(r.stats.swaps,5);
});

test('maximum parallel duration is cumulative and strictly below 24h, equal scores prefer less time',async()=>{
  const q=example(2), day=86400000;
  const timed=({theme})=>result(theme===caves[3]?5:1,{ms:[4000,5000,6000,7000][caves.indexOf(theme)]});
  const r=await call({...q,elapsedMs:day-7000},timed);
  assert.equal(r.scores[0],2);
  assert.equal(r.ms,5000);
  assert(r.stats.overTime>0);
  const inside=await call({...q,elapsedMs:day-7001},timed);
  assert.equal(inside.scores[0],6);
  assert.equal(inside.ms,7000);
  await assert.rejects(call({...q,elapsedMs:day-5000},timed),/DAY_LIMIT/);
});

test('a legal swap can rescue a wave when all intact schedules are too slow',async()=>{
  const q=example(2);
  const r=await call({...q,elapsedMs:86400000-5000},({team})=>{
    const intact=team.every(m=>m.index<3)||team.every(m=>m.index>=3);
    return result(intact?10:1,{ms:intact?5000:4000});
  });
  assert(r.swapped);
  assert.equal(r.stats.overTime,24);
  assert.equal(r.stats.refineOverTime,1);
  assert.equal(r.ms,4000);
  assert.equal(r.scores[0],2);
});

test('per-call abort and failed predictors cannot publish partial plans or poison the next run',async()=>{
  const q=example(2);
  let calls=0;
  await assert.rejects(call({...q,cancelled:()=>calls===2},async()=>{calls++;return result();}),{name:'AbortError'});
  assert.equal(calls,2);
  await assert.rejects(call(q,async()=>{throw Error('missing cell');}),/missing cell/);
  await assert.rejects(call({...q,plates:['fire']},()=>result(1,{plates:['fire']})),/INVALID_SEED_RESULT/);
  assert.equal((await call(q,()=>result(1))).scores[0],2);
});
