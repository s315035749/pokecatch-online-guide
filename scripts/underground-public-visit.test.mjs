import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import {publicDay,restore,selection,tripOf} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {branchView,dispatchKey} from '../docs/.vitepress/theme/utils/undergroundBranchView.mjs';
import {quoteAt,remainingQuote,routeEstimate,routeKey,validLog} from '../docs/.vitepress/theme/utils/undergroundPublicVisit.mjs';
const day='2026-12-28',screen='0,1,3,4';
const at=minute=>({day,minute});
const lookup=(k,i)=>tripOf(data,k,i);
const viewOf=(plan,bays,refreshes=[])=>branchView(plan.branches,bays,plan.count,{refreshes,done:false},lookup);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y);

test('24-hour routes add sample-wise maxima in policy order and exclude a wave exactly at the limit',()=>{
  // The two first-wave columns peak on alternate draws after the ordinal shift.
  const half=720*60000;
  const parallel=Array.from({length:32},(_,j)=>j%2?half:half/2);
  const view={waves:[{wave:0,bays:['volcanic','flooded']},{wave:1,bays:['dark','crystal']}]};
  const nodes={'':{trips:[0,1]},'2,3':{trips:[2]}};
  const byWave=[{'0,1':nodes['']},{'2,3':nodes['2,3']}];
  const columns=data.columns.slice(0,3).map((c,panel)=>({...c,panel,shards:1}));
  for(const delta of [-1,0,1]){
    const panels=[parallel,parallel,Array(32).fill(half+delta)].map(row=>[row,row]);
    const input={columns,panels,members:data.members,stepMs:1};
    for(const branches of [{nodes},{byWave}]){
      const result=routeEstimate(input,{branches},view);
      assert.deepEqual(result.elapsed.slice(0,2),[0,720]);
      assert.equal(Math.round(result.total*60000),2*half+delta);
      assert.equal(result.within,delta<0);
      assert.equal(result.paid.shards,delta<0?3:2);
      assert.equal(result.full.shards,3);
    }
  }
});

test('quote stays stable across comparisons, and updates on a new minute or Paris day',()=>{
  const start=quoteAt(null,at(1310.3));
  assert.equal(quoteAt(start,at(1310.9)),start);
  assert.deepEqual(quoteAt(start,at(1315)),at(1315));
  assert.notEqual(quoteAt(start,{day:'2026-12-29',minute:1310.3}),start);
});

test('stamp a frozen policy five minutes late, keep bay order and column clocks, reject p5 and mismatched locks',()=>{
  for(const arm of ['A','C']){
    const plan=publicDay(data,56,arm,screen,1,1310),bays=plan.branches.opening.toReversed();
    const view=viewOf(plan,bays),keys=dispatchKey(view.waves[0]);
    const record={day,id:plan.id,revision:data.revision,easy:false,wave:0,refreshes:[],done:false,sent:null,bays,visits:[{keys,start:1315}]};
    record.lock=routeKey(record,bays);
    const saved=restore(data,record,day);
    const suffix=':g56-1/'+arm+'/'+screen+'@1310';
    assert.equal(plan.id,(arm==='A'?'p7':'p6')+suffix);
    assert.equal(saved.id,plan.id);
    assert.equal(selection(data,saved.id).minute,1310);
    // Explicit old identities. Build the matching lock too, so a rejection
    // cannot be attributed to an inconsistent fixture.
    for(const version of arm==='A'?['p5','p6']:['p5','p7']){
      const old={...record,id:version+suffix};
      old.lock=routeKey(old,bays);
      assert.notEqual(old.id,plan.id);
      assert.equal(restore(data,old,day),'mismatch');
    }
    const pick=selection(data,saved.id);
    const replay=publicDay(data,56,pick.arm,pick.screen,pick.side,pick.minute);
    assert.ok(validLog(record,viewOf(replay,bays),at(1316)));
    assert.equal(replay.loans,0);
    if(arm==='A'){
      assert.equal(replay.clockReview.status,'unresolved');
      assert.equal(replay.clockReview.decision,'safer');
      assert.equal(replay.source.arm,'C');
      assert.deepEqual(replay.branches.nodes[''].trips,publicDay(data,56,'C',screen,1,1310).branches.nodes[''].trips);
    }
    assert.equal(restore(data,record,'2026-12-29'),'expired');
    assert.ok(validLog(record,view,at(1316)));
    assert.ok(!validLog(record,view,at(1314)));
    for(const change of [{easy:true},{bays:bays.toReversed()},{visits:[]},{visits:[{start:1315,keys:keys.toReversed()}]}]){
      assert.ok(!validLog({...record,...change},view,at(1316)));
    }
    near(remainingQuote(data,plan,view,1310).paid.geodes[4],plan.paid.geodes[4]);
    const original=plan.branches.nodes[''].trips;
    const first=original.map(k=>data.columns[k]);
    const clocks=first.map(c=>data.panels[c.panel][1]);
    const count=Array.from({length:32},(_,j)=>clocks.every((ts,i)=>ts[(j+7*i)%32]*data.stepMs<125*60000)).filter(Boolean).length;
    const delayed=remainingQuote(data,plan,view,1315);
    near(delayed.durations[0],plan.waves[0]);
    near(delayed.paid.geodes[4],first.reduce((n,c)=>n+c.geodes[4],0)*count/32);
    const revised=publicDay(data,56,arm,screen,1,1315);
    assert.notDeepEqual(revised.branches.nodes[''].trips,original);
    assert.deepEqual(dispatchKey(view.waves[0]),keys);
    assert.deepEqual(revised.easy.shape,[4,4,2]);
  }
});

test('observed prefix keeps ordinal on later waves, strict midnight cut and no preview from a partial screen',()=>{
  const plan=publicDay(data,56,'A',screen,1,1310);
  const bays=plan.branches.opening,next=['crystal','galleries','lush','meteor'];
  const incomplete=viewOf(plan,bays,[['crystal','','','']]);
  assert.equal(remainingQuote(data,plan,incomplete,1315),null);
  const view=viewOf(plan,bays,[next]);
  const first=plan.branches.nodes['2,5,6,11'].trips.map(k=>data.columns[k]);
  const clocks=Array.from({length:32},(_,j)=>Math.max(...first.map((c,i)=>data.panels[c.panel][1][(j+7*(i+view.collected))%32]))*data.stepMs);
  const earliest=Math.min(...clocks);
  const before=remainingQuote(data,plan,view,1440-(earliest+1)/60000);
  assert.ok(before.paid.geodes[4]>0);
  assert.equal(remainingQuote(data,plan,view,1440-earliest/60000).paid.geodes[4],0);
  const visits=view.waves.map((w,i)=>({keys:dispatchKey(w),start:1310+i*10,...(!i?{end:1321}:{})}));
  assert.ok(!validLog({visits},view,at(1330)));
});

test('small openings revalue the visible wave only, without expanding compact history',()=>{
  const plan=publicDay(data,56,'C','0,1',1,1310);
  const view=viewOf(plan,plan.branches.opening);
  const result=remainingQuote(data,plan,view,1439);
  assert.equal(result.currentOnly,true);assert.equal(result.paid.candy,0);
});
