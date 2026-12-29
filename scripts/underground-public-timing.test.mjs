import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import ranges from '../docs/.vitepress/data/underground-floor-ranges.json' with {type:'json'};
import {applyPublicClocks,digest} from './underground-public-timing.mjs';
import {restore,scheduleId,tripOf,tripRequest} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {durationPlan,routeEstimate} from '../docs/.vitepress/theme/utils/undergroundPublicVisit.mjs';

const game={version:'0.6.351',build:'ab134b0fa7',sha256:'a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4'};
function fixture(){
  // Real ordered members and rewards, synthetic dispatch clocks. This also
  // runs when the site has already adopted the corrected table pair.
  const indexes=[1332,1338,1336];
  const columns=indexes.map((k,panel)=>({...data.columns[k],panel,minutes:panel===1?14:7}));
  const panels=[150,300,150].map(t=>[Array(32).fill(t),Array(32).fill(t)]);
  const c={training:128,held:512,stepMs:2800,revision:'fixture',members:data.members,panels,columns};
  const r={revision:c.revision,byTrip:indexes.map(k=>ranges.byTrip[k])};
  const fit=Array.from({length:128},(_,i)=>180+i);
  const held=Array.from({length:512},(_,i)=>280+i);
  const patch={game,base:[digest(c),digest(r)],rows:[{k:0,own:1},{k:2,own:null,fit,held}]};
  return {c,r,patch};
}
test('timing import changes only clocks, preserving guest identity and friendship without scaling geodes',()=>{
  const {c,r,patch}=fixture();
  const {data:d,ranges:s}=applyPublicClocks(c,r,patch);
  assert.deepEqual(patch.base,[digest(c),digest(r)]);
  assert.deepEqual(s,{...r,revision:d.revision});
  assert.equal(d.loanTiming.patch,digest(patch));
  assert.deepEqual(d.columns[1],c.columns[1]);
  assert.deepEqual(d.panels[0],c.panels[1]);
  assert.deepEqual(d.columns[0],{...c.columns[0],minutes:14});
  const t=tripOf(d,0,0);
  assert.equal(t.loan.points,80);
  assert.deepEqual(t.geodes,d.columns[1].geodes);
  assert.ok(Math.abs(t.shards-1.15*d.columns[1].shards)<1e-6);
  assert.equal(tripRequest(d.members,t).team[1].source,'loan');
  assert.equal(new Set(Array.from({length:10},(_,j)=>tripOf(d,0,j).loan.uid)).size,10);
  assert.deepEqual(d.panels[2][0],Array.from({length:32},(_,j)=>180+j*4));
  assert.deepEqual(d.panels[2][1],Array.from({length:32},(_,j)=>280+j*16));
  assert.equal(d.columns[2].minutes,+((280+511/2)*2800/60000).toFixed(8));
});
test('a prior clock revision must not reinterpret a dispatch record even if the teams match',()=>{
  const {c,r,patch}=fixture();
  const {data:d}=applyPublicClocks(c,r,patch);
  for(const easy of [false,true]){
    const record={day:durationPlan,id:scheduleId(16,0,'A','1,7,9,11',0),sent:null,refreshes:[],done:false,wave:0,easy,revision:c.revision};
    assert.equal(restore(d,record,durationPlan),'mismatch');
    assert.equal(restore(d,{...record,revision:d.revision},durationPlan).easy,easy);
  }
  assert.throws(()=>applyPublicClocks(d,{...r,revision:d.revision},patch),/different public input/);
});
test('no fallback to unmatched members, incomplete seeds, conflicting panel or foreign inputs',()=>{
  for(const [change,error] of [
    [({c})=>c.columns[1].ids=c.columns[1].ids.toReversed(),/different ordered battle/],
    [({c})=>c.columns[1].fromFloor=75,/different ordered battle/],
    [({r})=>r.byTrip[1]=[],/different held distribution/],
    [({c})=>c.columns[1].panel=2,/reordered panel/],
    [({patch})=>patch.rows[0].own=2,/own-only donor/],
    [({patch})=>patch.rows.pop(),/missing or reordered/],
    [({patch})=>patch.rows[1].held.pop(),/incomplete/],
    [({patch})=>patch.rows[1].fit.pop(),/incomplete/],
    [({patch})=>patch.rows[1].held[0]=1,/timing order/],
    [({patch})=>patch.rows[1].held[1]=-1,/invalid dispatch/],
    [({patch})=>patch.rows.push({k:3}),/extra column/]
  ]){
    const f=fixture();
    change(f);
    f.patch.base=[digest(f.c),digest(f.r)];
    assert.throws(()=>applyPublicClocks(f.c,f.r,f.patch),error);
  }
  const {c,r,patch}=fixture();
  c.columns[1].ids=[...c.columns[1].ids].reverse();
  assert.throws(()=>applyPublicClocks(c,r,patch),/different public input/);
});

test('corrected guest clocks affect a whole wave together, with strictly less than 24 h from zero',()=>{
  const {c,r,patch}=fixture();
  // 30,857 ticks leave 400 ms. One extra 2.8s tick closes both final trips.
  // Place a guest second in dispatch order and vary the slowest slot.
  c.columns.forEach(t=>{t.shards=1;});
  c.columns[2].theme='volcanic';
  c.panels[0][1].fill(299);
  c.panels[1][1]=Array.from({length:32},(_,j)=>299+j%2);
  c.panels[2][1].fill(299);
  patch.rows[1].held.fill(299);
  patch.base=[digest(c),digest(r)];
  const corrected=applyPublicClocks(c,r,patch).data;
  const plan={branches:{nodes:{'':{trips:[3]},'1,7':{trips:[2,0]}}}};
  const view={waves:[{wave:0,bays:['flooded','dark']},{wave:1,bays:['industrial','volcanic']}]};
  function priced(d,ms,initial,last){
    const columns=[...d.columns,{...data.columns[19],panel:3,shards:1}];
    const panels=[...d.panels,[[],Array(32).fill(initial)]];
    if(last)for(const j of [0,2])panels[j]=[[],Array(32).fill(last)];
    return routeEstimate({...d,stepMs:ms,columns,panels},plan,view);
  }
  const before=priced(c,2800,30558),after=priced(corrected,2800,30558);
  assert.equal(before.paid.shards,3);
  assert.equal(after.paid.shards,2);
  assert.equal(after.late,.5);
  assert.equal(after.full.shards,3);
  for(const dx of [-1,0,1]){
    const rec=priced(corrected,1,43200000,43200000+dx);
    assert.equal(rec.within,dx<0);
    assert.equal(rec.paid.shards,dx<0?3:1);
    assert.equal(rec.full.shards,3);
  }
});
