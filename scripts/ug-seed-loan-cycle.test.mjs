import test from 'node:test';
import assert from 'node:assert/strict';
import {sample,mockWave} from './ug-seed-play.fixture.mjs';
import {startSeedDay,waveInput,readWave,confirmTrip,collectWave,refreshOptions} from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';
import {seedLoanCycle} from '../docs/.vitepress/theme/utils/ugSeedLoanCycle.mjs';
import {searchSeedWave} from '../docs/.vitepress/theme/utils/ugSeedSearch.mjs';
import {dispatchMembers} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import {partyIssue} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';

const tiers=[0,1,15,40,80];
const guest=team=>team.find(m=>m.source==='loan');
const raw=(overrides={})=>({floor:230,cleared:229,ms:5000,plates:[],shards:100,candy:20,
  geodes:[2,0,0,2,1],...overrides});
const unexpected=()=>assert.fail('unexpected predictor call');
const run=(data,params,predict=unexpected,extra={})=>seedLoanCycle({...data,
  loanCycle:{base:data.trips,...params}},{predict,...extra});

// Synthetic ticket numbers only. Keep launch order different from screen
// order, and put the first guest between two owned members with final bans.
function fixture({sent=0,borrowTier=1,loans=[0,1],slots=[2,0,3]}={}){
  const input={...sample(sent),friendship:tiers[borrowTier]};
  const state=startSeedDay(input);
  const data={...waveInput(input,state),borrowTier};
  const {trips}=mockWave(data,slots,loans);
  for(const [i,t] of trips.entries()){
    t.dispatchOrder=i;
    if(i===0&&t.loan){
      [t.order[1],t.order[2]]=[t.order[2],t.order[1]];
      [t.bans[1],t.bans[2]]=[t.bans[2],t.bans[1]];
    }
  }
  return {input,state,data:{...data,trips}};
}

test('0, borrowing disabled and an owned wave do no work',async()=>{
  const {data}=fixture();
  for(const [d,count] of [[data,0],[{...data,borrowTier:null},10],[fixture({loans:[]}).data,3]]){
    const result=await run(d,{count});
    assert.deepEqual(result.menus,[[],[],[]]);
    assert.equal(result.stats.predictCalls,0);
  }
  await assert.rejects(run(data,{count:2}),/INVALID_LOAN_CHOICE/);
  await assert.rejects(run({...data,borrowTier:null},{selected:data.trips}),/INVALID_LOAN_CHOICE/);
});

test('1/3/5/10 are prefixes excluding the unchanged primary, fixed position, bans, order and source',async()=>{
  const {input,state,data}=fixture();
  const before=structuredClone(data.trips);
  let full;
  for(const count of [10,1,3,5]){
    const calls=[],progress=[];
    const {menus,stats}=await run(data,{count},q=>{
      calls.push(q);
      return raw({geodes:[0,0,0,0,guest(q.team).id],ms:1000+guest(q.team).id});
    },{onProgress:x=>progress.push(x)});
    assert.equal(calls.length,32);
    assert.equal(stats.predictCalls,calls.length);
    assert.deepEqual(progress.at(-1),{done:32,total:32});
    assert.deepEqual(menus.map(a=>a.length),[count,count,0]);
    full??=menus;
    for(const [i,list] of menus.entries()){
      const t=before[i];
      assert.deepEqual(list,full[i].slice(0,count));
      assert.equal(new Set(list.map(x=>x.loan.id)).size,count*(i<2));
      for(const [j,x] of list.entries()){
        assert.notEqual(x.loan.id,t.loan.id);
        if(j)assert.ok(list[j-1].loan.id>x.loan.id);
        assert.equal(x.loan.owner,t.loan.owner);
        assert.equal(x.seedResult.n,t.seedResult.n);
        assert.equal(x.dispatchOrder,i);
        assert.equal(x.slot,t.slot);
        assert.equal(x.theme,t.theme);
        assert.equal(x.fromFloor,t.fromFloor);
        const team=dispatchMembers(input.box,x);
        assert.equal(partyIssue('underground',team),null);
        assert.deepEqual(team.filter(m=>m.source!=='loan'),
          dispatchMembers(input.box,t).filter(m=>m.source!=='loan'));
        assert.equal(team.findIndex(m=>m.source==='loan'),i?2:1);
        assert.equal(guest(team).shinyBonus,x.loanShinyBonus);
        readWave(input,state,{trips:before.with(i,x)});
      }
    }
    for(const q of calls){
      const i=q.row.n-input.seed.n;
      assert.deepEqual(q.plates,i?['fire','water']:['fire']);
      assert.equal(q.theme,before[i].theme);
      assert.equal(q.friendship,1);
      assert.equal(q.fromFloor,150);
    }
    assert.deepEqual(data.trips,before);
  }
});

test('current seed reward decides the order, not the reached floor, and only a legal form counts',async()=>{
  const {data}=fixture({slots:[2],loans:[0]});
  const fake=({team})=>{
    const n=guest(team).id;
    return raw({floor:220+n%4,cleared:219+n%4,candy:100000-n,geodes:[0,0,0,0,n]});
  };
  const a=await run(data,{count:10},fake);
  const b=await run({...data,focus:'candy'},{count:10},fake);
  const ids=x=>x.menus[0].map(t=>t.loan.id);
  assert.ok(ids(a)[0]>ids(b)[0]);
  assert.deepEqual(ids(b),ids(b).sort((x,y)=>x-y));
  assert.deepEqual(ids(a),ids(a).sort((x,y)=>y-x));
  const empty=await run({...data,box:{...data.box,eliteProgress:{access:{regions:[]}}}},{count:10});
  assert.deepEqual(empty.menus,[[]]);
});

test('fixed-order requote uses new plate history through the last owned team and restores the original wave exactly',async()=>{
  const {input,state,data}=fixture();
  const calls=[];
  const fake=q=>{
    calls.push(q);
    const i=q.row.n-input.seed.n;
    // Keep the fixture's two borrowed groups in the first two departures
    // even when the main planner explores permutations before the test.
    if(q.team[0].index!==3*i)return raw({geodes:[0,0,0,0,0]});
    const changed=guest(q.team)?.id!==448;
    if(i===0)return raw({plates:[changed?'grass':'water'],ms:changed?9000:5000});
    if(i===1)return raw({plates:[q.plates.includes('grass')?'electric':'ice'],
      candy:q.plates.includes('water')?2:9,ms:changed?8000:5000});
    return raw({shards:q.plates.includes('electric')?99:1});
  };
  const original=await searchSeedWave({...data,keepSlots:true,swap:false,predict:fake});
  data.trips=original.trips;
  assert.deepEqual(data.trips.map(t=>t.slot),[2,0,3]);
  const {menus}=await run(data,{count:10},fake);
  const selected=structuredClone([menus[0][0],menus[1][0],data.trips[2]]);
  selected[0].seedResult.ms=1;
  selected[1].seedResult.plates=['fire'];
  selected[2].seedResult.shards=999;
  calls.length=0;
  const after=await run(data,{selected},fake);
  assert.deepEqual(calls.map(x=>x.row.n),[1201,1202,1203]);
  assert.deepEqual(calls.map(x=>x.plates),[['fire'],['fire','grass'],['fire','grass','electric']]);
  assert.deepEqual(calls.map(x=>x.friendship),[1,1,0]);
  assert.equal(after.stats.predictCalls,3);
  assert.deepEqual(after.trips.map(x=>x.order),selected.map(x=>x.order));
  assert.deepEqual(after.trips.map(x=>x.claim),[.15,.15,.15]);
  const rows=readWave(input,state,after);
  assert.equal(rows[0].ms,9000);
  assert.equal(rows[1].candy,9);
  assert.equal(rows[2].shards,99);
  const launched=rows.reduce((s,row)=>confirmTrip(input.seed,s,row),state);
  assert.equal(new Set(launched.used).size,7);
  assert.equal(new Set(launched.guests.map(x=>x.owner)).size,2);
  const draws=state.shown.slice();
  for(const [i,row] of rows.entries())draws[row.slot]=refreshOptions(launched)[i];
  const next=collectWave(launched,draws);
  assert.equal(next.elapsed,9000);
  assert.deepEqual(next.plates,['fire','grass','electric']);
  assert.deepEqual(next.used,launched.used);
  assert.deepEqual((await run(data,{selected:data.trips},fake)).trips,original.trips);
  const secondOnly=await run(data,{selected:data.trips.with(1,menus[1][0])},fake);
  assert.deepEqual(secondOnly.trips[0],{...original.trips[0],claim:8000/60000});
});

test('each tier adjusts only the borrowed trip’s shards and candy, never direct geodes',async()=>{
  for(const [borrowTier,bonus] of [0,.03,.06,.10,.15].entries()){
    const {data,input,state}=fixture({borrowTier,loans:[0],slots:[2,1]});
    const {menus}=await run(data,{count:1},()=>raw());
    const selected=[menus[0][0],data.trips[1]];
    const after=await run(data,{selected},()=>raw());
    assert.equal(after.stats.predictCalls,2);
    const rows=readWave(input,state,after);
    for(const [i,t] of after.trips.entries()){
      const fb=i?0:bonus;
      assert.equal(t.fb,fb);
      assert.equal(t.shards,100*(1+fb));
      assert.equal(t.candy,20*(1+fb));
      assert.equal(rows[i].shards,100);
      assert.equal(rows[i].candy,20);
      assert.equal(rows[i].bonus,Math.round(fb*100));
      assert.deepEqual(rows[i].geodes,[2,0,0,2,1]);
    }
  }
});

test('reject changed borrowed identity, position, locks, sequence, locked moves or deployment before pricing',async()=>{
  const {data}=fixture();
  const {menus}=await run(data,{count:3},()=>raw());
  const select=data.trips.with(0,menus[0][1]);
  for(const tamper of [
    t=>t.slot++, t=>t.theme='dark', t=>t.dispatchOrder++, t=>t.fromFloor=1,
    t=>t.seedResult.n++, t=>t.bans[0]=[], t=>t.order.reverse(), t=>t.order[2]='77:12',
    t=>t.loan.owner='assumed_23', t=>t.loan.key='different', t=>t.borrowTier=4,
    t=>t.loan.rank=0, t=>t.loan.level=5, t=>t.loan.shiny=!t.loan.shiny,
    t=>t.loanShinyBonus++, t=>t.loan.up={}, t=>t.loan.ban=['scratch'],
    t=>t.loan.usedToday=true, t=>t.loan.away=true, t=>t.loan.regionOk=false,
    t=>t.protected=true,t=>delete t.loan
  ]){
    const selected=structuredClone(select);
    tamper(selected[0]);
    await assert.rejects(run(data,{selected}),/INVALID_LOAN_CHOICE/);
  }
  await assert.rejects(run(data,{selected:select.slice(1)}),/INVALID_LOAN_CHOICE/);
  await assert.rejects(run(data,{selected:select.toReversed()}),/INVALID_LOAN_CHOICE/);
  await assert.rejects(run({...data,borrowTier:0},{selected:select}),/INVALID_LOAN_CHOICE/);
  await assert.rejects(run({...data,friendship:80},{selected:select}),/INVALID_FRIENDSHIP/);
  await assert.rejects(run({...data,used:[0]},{selected:select}),/REUSED_TODAY/);
  await assert.rejects(run({...data,priorLoans:[select[0].loan]},{selected:select}),/REUSED_TODAY/);
  const priorLoans=[0,1,2].map(i=>({owner:select[0].loan.owner,key:'prior_'+i}));
  await assert.rejects(run({...data,priorLoans},{count:1}),/LOAN_QUOTA/);
  const occupied={...data.box,factoryIndices:[0]};
  await assert.rejects(run({...data,box:occupied},{selected:select}),/OCCUPIED/);
  await assert.rejects(run({...data,revision:999},{count:1}),/STALE_REVISION/);
  await assert.rejects(run({...data,sent:1},{count:1}),/INVALID_LOAN_CHOICE/);
  const base=structuredClone(data.trips);
  base[0].protected=true;
  await assert.rejects(run(data,{base,count:3}),/INVALID_TRIP/);
});

test('same form on independent sources remains legal and already used copies cannot reappear',async()=>{
  const {input,state,data}=fixture({slots:[2,0],loans:[0,1]});
  const {menus}=await run(data,{count:10},()=>raw());
  const chosen=menus[0][0];
  // A shared template is still two distinct physical providers.
  const repeated=menus[0].find(a=>menus[1].some(b=>a.loan.id===b.loan.id&&a.loan.shiny===b.loan.shiny));
  assert.ok(repeated);
  const second=menus[1].find(t=>t.loan.id===repeated.loan.id&&t.loan.shiny===repeated.loan.shiny);
  const selected=[repeated,second];
  const out=await run(data,{selected},()=>raw());
  const rows=readWave(input,state,out);
  assert.notEqual(rows[0].guest.owner,rows[1].guest.owner);
  assert.notEqual(guest(rows[0].members).key,guest(rows[1].members).key);
  const priorLoans=[chosen.loan];
  const remaining=await run({...data,priorLoans},{count:10},()=>raw());
  assert.ok(remaining.menus[0].every(m=>m.loan.key!==chosen.loan.key));
});

test('limit is exclusive at 24 h, partial menus keep only feasible options, rejection preserves base',async()=>{
  const {data}=fixture({loans:[0],slots:[2,0]});
  const remaining=4080001;
  data.elapsedMs=86400000-remaining;
  const original=structuredClone(data.trips);
  let count=0;
  const {menus,stats}=await run(data,{count:10},()=>raw({ms:++count<3?remaining-1:remaining}));
  assert.deepEqual(menus.map(a=>a.length),[2,0]);
  assert.equal(stats.overTime,14);
  const selected=data.trips.with(0,menus[0][0]);
  const ok=await run(data,{selected},()=>raw({ms:remaining-1}));
  assert.equal(ok.trips[1].claim,(86400000-1)/60000);
  for(const ms of [remaining,remaining+1]){
    await assert.rejects(run(data,{selected},q=>raw({ms:guest(q.team)?200:ms})),/DAY_LIMIT/);
  }
  assert.deepEqual(data.trips,original);
});

test('abort and failure never publish a partial choice, the next request starts clean',async()=>{
  const {data}=fixture();
  for(const params of [{count:10},{selected:data.trips}]){
    let calls=0;
    await assert.rejects(run(data,params,()=>{calls++;return raw();},{cancelled:()=>calls===1}),
      {name:'AbortError'});
    assert.equal(calls,1);
    await assert.rejects(run(data,params,()=>{throw new Error('SAMPLE_FAILURE');}),/SAMPLE_FAILURE/);
    const result=await run(data,params,()=>raw());
    assert.equal(result.stats.predictCalls,params.count?32:3);
  }
});

test('four guest bays retain lender identities after reordering and fill ten unique providers across collection',async()=>{
  const {input,state,data}=fixture({slots:[2,0,3,1],loans:[0,1,2,3]});
  const providers=new Set(),owned=new Set();
  let current=state;
  for(const count of [4,4,2]){
    const args={...waveInput(input,current),borrowTier:1};
    const {trips}=mockWave(args,[2,0,3,1],[0,1,2,3]);
    for(const [i,t] of trips.entries()){
      const owner='assumed_'+(current.sent+count-i);
      t.order[2]='loan:'+input.revision+':'+owner+':'+t.loan.key;
      t.loan.owner=owner;
      t.dispatchOrder=i;
    }
    const q={...args,trips};
    const prepared=await run(q,{count:10},()=>raw());
    assert.equal(prepared.stats.predictCalls,count*16);
    const selected=prepared.menus.map((m,i)=>{
      assert.equal(m.length,10);
      assert.equal(m[0].loan.owner,trips[i].loan.owner);
      return m[0];
    });
    const result=await run(q,{selected},()=>raw());
    assert.equal(result.stats.predictCalls,count);
    const rows=readWave(input,current,result);
    for(const row of rows){
      providers.add(row.guest.owner);
      row.own.forEach(k=>owned.add(k));
      current=confirmTrip(input.seed,current,row);
      assert.throws(()=>waveInput(input,current),/WAIT/);
    }
    current=collectWave(current,refreshOptions(current).slice(0,4));
    assert.equal(current.elapsed,current.sent<=4?5000:current.sent<=8?10000:15000);
    if(current.sent===4){
      const stale={...waveInput(input,current),borrowTier:data.borrowTier,trips};
      await assert.rejects(run(stale,{selected}),/INVALID_LOAN_CHOICE/);
    }
  }
  assert.equal(current.sent,10);
  assert.equal(providers.size,10);
  assert.equal(owned.size,20);
  assert.deepEqual([...owned],current.used);
});
