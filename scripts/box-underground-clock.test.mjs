import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {undergroundClock} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {boxMatchups} from '../docs/.vitepress/theme/utils/undergroundBoxMatchups.mjs';
import {createBlockComputer} from '../docs/.vitepress/theme/utils/boxTeam/computeBlock.mjs';
import {createUndergroundSamples} from '../docs/.vitepress/theme/utils/undergroundBoxSamples.mjs';
import {dispatch,claim,finished,fitsWave,playRequest,restoreLog,waveDuration} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';

const member=id=>({id,shiny:true,level:100,rank:5,up:{atk:25},h:'spa',ban:[]});
const loan={...member(74451),owner:'assumed_1',key:'guest_1',regionOk:true,away:false,usedToday:false};
const guest='loan:12:assumed_1:guest_1';
const opening=['volcanic','dark','flooded','ancient'];
function request(theme,seed,slot=0,banned=false){
  const stock={mons:[445,376].map(id=>({...member(id),shinyBonus:6}))};
  const order=['12:0','12:1'],bans=[banned?['earthquake']:[],[]];
  order.splice(slot,0,guest);
  bans.splice(slot,0,[]);
  const trip={theme,order,loan,bans,loanShinyBonus:6,borrowTier:4,fb:.15,fromFloor:1,trials:100};
  const q=boxTripRequest(stock,trip,{night:false,seed});
  const out=teamSimulation({version:1,request:q}).request;
  assert.deepEqual(out,q);
  assert.equal(out.team[slot].source,'loan');
  assert.equal(out.team[slot].shinyBonus,6);
  return out;
}
function timed(q,lookup){
  return simulateBatch({...q,runs:1,perSeed:true,underTiming:true},undefined,lookup);
}

// Paired 0.6.351 Adventure.step observations. The count after floor N is
// used to dig the next floor, with random camps and pre-guard healing.
for(const [cave,seed,steps,ms,stamps,recovered] of [
  ['volcanic',23001,1202,11482800,[3496,3514,3533,3551],230],
  ['flooded',593001,1235,11575200,[3543,3564,3577,3592],221]
]){
  test('0.6.351 loan HP and camp recovery at '+cave+' / '+seed,()=>{
    const q=request(cave,seed);
    const batch=timed(q),r=batch.trials[0];
    assert.deepEqual([r.stage,r.underSteps,batch.totalDurationMs],[249,steps,ms]);
    assert.deepEqual(undergroundClock(1,r).at.slice(219,223),stamps);
    assert.equal(r.aliveAfter[218],3);
    assert.deepEqual(r.aliveAfter.slice(219,recovered-1),Array(recovered-220).fill(2));
    assert.equal(r.aliveAfter[recovered-1],3);
    assert.equal(fitsWave((86400000-ms)/60000,ms/60000),false);
    assert.equal(fitsWave((86400000-ms-1)/60000,ms/60000),true);
  });
}

test('a loan in any slot retains training and bans with or without detailed timing',()=>{
  const lookup=boxMatchups();
  for(const slot of [0,1,2])for(const banned of [false,true]){
    const q={...request('volcanic',23001,slot,banned),boxClock:true};
    const owned=structuredClone(q);
    delete owned.team[slot].source;
    const batch=timed(q,lookup);
    assert.deepEqual(batch,timed(owned));
    const plain=simulateBatch({...q,runs:1,perSeed:true,underTiming:false});
    const {underSteps,aliveAfter,clearSteps,lastClearSteps,...basic}=batch.trials[0];
    assert.deepEqual(plain.trials[0],basic);
    assert.equal(plain.totalDurationMs,undefined);
    assert.deepEqual(q.team.find(m=>m.id===445).ban,banned?['earthquake']:[]);
    assert.equal(q.team[slot].source,'loan');
  }
});

test('quick reuse keeps guest clock, seed, bans and lineup distinct and replays the same samples',async t=>{
  const samples=createUndergroundSamples(()=>{
    const compute=createBlockComputer();
    return {terminate(){},postMessage(data){queueMicrotask(()=>compute(data,m=>this.onmessage({data:m})));}};
  },{admitted:true});
  t.after(()=>samples.dispose());
  const run=(inputs,seed=23001)=>samples.scan(12,inputs,[{seed,runs:10}],()=>{});
  const guest={...request('volcanic',23001),boxClock:true};
  const owned=structuredClone(guest);
  delete owned.team[0].source;
  const rows=[guest,owned,{...request('volcanic',23001,2),boxClock:true},
    {...request('volcanic',23001,0,true),boxClock:true}];
  const a=await run(rows),b=await run(rows);
  assert.equal(a.computed,40);
  assert.equal(b.computed,0);
  assert.equal(b.reused,40);
  assert.deepEqual(a.stats,b.stats);
  assert.deepEqual(b.stats[0].clock,b.stats[1].clock);
  assert.equal(b.stats[0].clock[0],11482800*1024+249);
  for(const [i,q] of rows.entries()){
    const batch=simulateBatch({...q,seed:23001,runs:10,perSeed:true,underTiming:true});
    assert.deepEqual(b.stats[i].clock,batch.trials.map(t=>undergroundClock(1,t).ms*1024+t.stage));
  }
  assert.equal((await run([guest],23011)).computed,10);
});

function day(){
  const q=example(30,4);
  q.box.mons=q.box.mons.map((_,i)=>({...member([445,376,248][i%3]),source:'box',away:false}));
  q.mode='underground';q.windowMinutes=1440;q.context={simulation:true,snapshot:'new-day',borrowTier:4};
  Object.assign(q.target,{slots:4,maxTrips:10,themes:opening,starts:[1]});
  return q;
}
function prefix(totalMs){
  const q=day();
  const screens=[opening,['crystal','galleries','lush','industrial'],['meteor','hideout','ossuary','frozen'],
    ['volcanic','hideout','ossuary','frozen']];
  let log=null,index=0;
  for(const [i,n] of [4,4,1].entries()){
    const rows=screens[i].slice(0,n).map((theme,slot)=>({
      slot,theme,fromFloor:1,order:[0,1,2].map(()=>'12:'+index++),bans:[[],[],[]],
      minutes:(i===2?totalMs-48000000:24000000)/60000,eq:0
    }));
    const sent=dispatch(q,log,rows);
    log=claim(q,{...sent,draws:screens[i+1]});
  }
  return {q,log:restoreLog(structuredClone(log))};
}
test('a restored nine-trip history keeps its locks and rejects a tenth trip ending at 1440',()=>{
  const batch=timed(request('volcanic',23001)),ms=batch.totalDurationMs;
  const last={slot:0,theme:'volcanic',fromFloor:1,order:[guest,'12:27','12:28'],bans:[[],[],[]],
    loan,loanShinyBonus:6,borrowTier:4,fb:.15,minutes:ms/60000,trials:1,clock:[ms*1024+249],eq:0};
  const start=86400000-11482800;
  const {q,log}=prefix(start);
  assert.equal(playRequest(q,log).resume.trips.length,9);
  assert.equal(Math.round(log.minute*60000),start);
  assert.throws(()=>dispatch(q,log,[last]),/DAY_EXPIRED/);
  const early=prefix(start-1).log;
  assert.throws(()=>dispatch(q,early,[{...last,order:[guest,'12:0','12:28']}]),/REUSED_TODAY/);
  const sent=dispatch(q,early,[last]);
  assert.equal(sent.history.at(-1).trips[0].loan.owner,loan.owner);
  const done=claim(q,sent);
  assert.equal(Math.round(done.minute*60000),86399999);
  assert.ok(finished(done));
  assert.equal(playRequest(q,done).target,null);
  const second=timed(request('flooded',593001)).totalDurationMs;
  const other={...last,clock:[second*1024+249]};
  assert.equal(waveDuration([last,other]),11575200/60000);
});

test('already sent guests keep their recorded duration, reservation and daily locks after the update',()=>{
  const q=day();
  const row={slot:0,theme:opening[0],fromFloor:1,order:[guest,'12:0','12:1'],bans:[[],[],[]],
    loan,loanShinyBonus:6,borrowTier:4,fb:.15,minutes:11424000/60000,eq:0};
  const prior=dispatch(q,null,[row]);
  prior.draws[0]='crystal';
  const pending=restoreLog(JSON.parse(JSON.stringify(prior)));
  assert.deepEqual(pending,prior);
  const log=claim(q,pending);
  const off=structuredClone(q);
  delete off.context.borrowTier;
  const resume=playRequest(off,log).resume;
  assert.equal(resume.now,11424000/60000);
  assert.deepEqual(resume.trips[0].order,row.order);
  const repeat={...row,theme:'crystal',order:[guest,'12:3','12:4']};
  assert.throws(()=>dispatch(q,log,[repeat]),/REUSED_TODAY/);
  assert.throws(()=>dispatch(off,log,[repeat]),/BORROW_DISABLED/);
});
