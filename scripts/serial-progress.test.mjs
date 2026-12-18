import assert from 'node:assert/strict';
import {test} from 'node:test';
import {speed,sampleBlock,lifecycle} from './serial-progress.mjs';
import {unavailableRoam} from './serial-roaming.mjs';

test('recovered results and previous windows never inflate throughput',()=>{
  const events=[{time:99,n:2290000},{time:200,n:100},{time:975000,n:1},{time:985000,n:1},{time:999000,n:1}];
  const m=speed(events,100,1000000,12,'分支');
  assert.equal(m.added,103);assert.equal(m.count,3);assert.equal(m.rate,0.2);assert.equal(m.eta,3600);
  assert.equal(speed(events,990000,1000000,12,'分支').rate,null);
  assert.equal(speed(events,980000,1100000,12,'分支').eta,null);
  assert.equal(speed(events,1000001,1100000,12,'分支').rate,null);
});
test('stale and duplicate PIDs, lost locks and failed stages',()=>{
  const s={state:'running',pid:4,phase:{pids:[11,11,12,13]}};
  const live=n=>n!==12;
  assert.deepEqual(lifecycle(s,{pid:4},live),{state:'running',workers:2});
  assert.equal(lifecycle(s,{pid:4},()=>false).state,'interrupted');
  assert.equal(lifecycle(s,{pid:7},live).state,'interrupted');
  assert.equal(lifecycle(s,null,live).state,'interrupted');
  assert.deepEqual(lifecycle({...s,state:'failed'},null,live),{state:'failed',workers:0});
  assert.deepEqual(lifecycle({...s,state:'computed-with-blocked-encounters'},null,live),{state:'computed-with-blocked-encounters',workers:0});
});
test('ten-thousand holdout uses only initial windows, accepts the short final batch',()=>{
  const p={key:'sample',starts:Array.from({length:7},(_,j)=>40000*j),n:10000};
  const parts=Array.from({length:20},(_,i)=>({n:500,start:240000+i*500}));
  assert.equal(sampleBlock(p,6,{key:p.key,parts}),10000);
  for(const bad of [parts.slice(1),parts.concat(parts),parts.toReversed()])assert.throws(()=>sampleBlock(p,6,{key:p.key,parts:bad}));
  assert.throws(()=>sampleBlock(p,6,{key:'wrong',parts}));
  assert.equal(sampleBlock({key:'e',n:100,starts:[1]},0,{key:'e',parts:[{start:1,n:100}]}),100);
});
test('closed or unlisted normal roam remains separate from shiny and fixed stages',()=>{
  const jobs=['normal','shiny','normal','normal','normal'].map((mode,i)=>({key:mode+'-'+i,mode,spec:{foeId:i,kind:i===2?'zone':'roam',region:i===0?'closed':'open'}}));
  const g={Adventure:{state:{}},STORY:{regionUnlocked:r=>r!=='closed'},Roaming:{update:()=>[{id:0,ch:1},{id:4,ch:0}]}};
  assert.deepEqual(unavailableRoam(jobs,g).map(b=>[b.key,b.reason]),[['normal-0','ROAMING_CLOSED'],['normal-3','ROAMING_NOT_LISTED']]);
});
