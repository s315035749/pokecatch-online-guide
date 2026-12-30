import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {screenKey,nextScreens} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {playRequest,currentWave,dispatch,claim,waveDuration,restoreLog} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import {fromOriginal,price} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';
import {originalKey,anchor,continuation,replayKey} from '../docs/.vitepress/theme/utils/undergroundReplay.mjs';

function trip(slot,theme,member,minutes=10){
  return {slot,theme,order:[0,1,2].map(i=>'12:'+(member+i)),fromFloor:1,bans:[[],[],[]],minutes,
    eq:20,trials:2,clock:new Float64Array(2).fill(minutes*60000*1024+12),terminal:{12:2}};
}
function fixture(){
  const base=example(30,4);
  base.mode='underground';
  base.context={simulation:true,snapshot:'new-day',goal:{stones:[4],candy:true}};
  base.undergroundFocus='stones';
  Object.assign(base.target,{slots:4,maxTrips:10,starts:[1]});
  const initial=playRequest(base,null),opening=initial.target.themes;
  const first=[trip(0,opening[0],0),trip(2,opening[2],3)];
  const nodes={'':{trips:first}};
  for(const screen of nextScreens(opening,first.map(t=>t.theme))){
    const theme=screen.find(k=>!opening.includes(k));
    nodes[screenKey(screen)]={trips:[trip(0,theme,6)]};
  }
  const easy={count:3,branches:{opening,nodes,paths:28}};
  const report={revision:12,goal:base.context.goal,profile:{},easy,dynamic:{branches:structuredClone(fromOriginal(easy))}};
  const pending=dispatch(initial,null,currentWave(nodes[''],0));
  const log=claim(base,{...pending,draws:['meteor',opening[1],'lush',opening[3]]});
  log.replay=anchor(initial,null,'income');
  const input=playRequest(base,log);
  return {base,initial,report,log,input,pending};
}
test('follow the physical bays, switch only equivalent prefixes and preserve the actual slot',()=>{
  const {base,initial,log,input,report}=fixture();
  const restored=JSON.parse(JSON.stringify(log));
  assert.equal(originalKey(base,restored),replayKey(initial));
  const {income,easy}=continuation(report,restored,input);
  assert.deepEqual(easy.trips,income.trips);
  assert.equal(income.count,1);
  assert.equal(income.today.remaining,1430);
  assert.equal(income.minutes,10);
  assert.equal(income.trips[0].theme,'lush');
  assert.equal(income.trips[0].slot,2);
  assert.equal(income.today.full.count,1);
  report.easy=structuredClone(report.easy);
  report.easy.branches.nodes[''].trips[0].order=['12:18','12:19','12:20'];
  assert.deepEqual(Object.keys(continuation(report,restored,input)),['income']);
  restored.replay.plan='easy';
  assert.equal(continuation(report,restored,input),undefined);
});
test('page actions match the full review without reading the pricing inputs',()=>{
  const {report,log,input}=fixture();
  const full=continuation(report,log,input);
  const actions={actionsOnly:true};
  // Neither following the physical slots nor validating dispatch needs goal prices.
  const page={...report,get profile(){throw Error('UNEXPECTED_SUFFIX_QUOTE');}};
  const plans=continuation(page,log,input,actions);
  for(const id of ['income','easy']){
    const {trips,count}=full[id];
    assert.deepEqual(plans[id],{trips,count});
    assert.equal(full[id].today.remaining,1430);
  }
  assert.throws(()=>continuation(page,log,input),/UNEXPECTED_SUFFIX_QUOTE/);
  const wrong=structuredClone(log);
  wrong.history[0].trips[0].order=['12:12','12:13','12:14'];
  assert.equal(continuation(page,wrong,input,actions),undefined);
  const node=report.dynamic.branches.nodes.get(screenKey(input.target.themes));
  node.trips=[trip(0,'lush',6,1430)];
  assert.throws(()=>continuation(page,log,input,actions),/DAY_EXPIRED/);
  node.trips=[trip(0,'lush',0)];
  assert.throws(()=>continuation(page,log,input,actions),/REUSED_TODAY/);
});
test('same visible screen cannot authorize a different UID, bans, clock or subset of the first dispatch',()=>{
  const {base,initial,report,log}=fixture();
  for(const change of [{order:['12:12','12:13','12:14']},{bans:[['tackle'],[],[]]}]){
    const actual=structuredClone(log);
    Object.assign(actual.history[0].trips[0],change);
    assert.equal(continuation(report,actual,playRequest(base,actual)),undefined);
  }
  const shifted=structuredClone(log);
  shifted.minute=shifted.history[0].end=11;
  assert.equal(continuation(report,shifted,playRequest(base,shifted)),undefined);
  const partial=dispatch(initial,null,[log.history[0].trips[0]]);
  partial.draws[0]='meteor';
  const actual={...claim(base,partial),replay:log.replay};
  assert.equal(continuation(report,actual,playRequest(base,actual)),undefined);
});
test('wait for collection and fail closed on a cache miss, absent selected graph or stale import',()=>{
  const {base,log,input,pending,report}=fixture();
  assert.equal(originalKey(base,{...pending,replay:log.replay}),undefined);
  assert.equal(originalKey(base,{...log,replay:undefined}),undefined);
  assert.equal(continuation(undefined,log,input),undefined);
  assert.equal(continuation({...report,revision:13},log,input),undefined);
  const missing=structuredClone(report);
  missing.dynamic.branches.nodes.delete(screenKey(input.target.themes));
  assert.equal(continuation(missing,log,input),undefined);
  const partial=structuredClone(report);
  partial.dynamic.branches.remaining++;
  assert.equal(continuation(partial,log,input),undefined);
  delete report.easy.branches.nodes[screenKey(input.target.themes)];
  assert.deepEqual(Object.keys(continuation(report,log,input)),['income']);
  assert.equal(continuation(report,{...log,replay:{...log.replay,plan:'easy'}},input),undefined);
});
test('switches change the cache identity without mutating the dispatch log',()=>{
  const {base,log}=fixture(),saved=structuredClone(log);
  for(const patch of [{quality:'deep'},{undergroundFocus:'candy'},
    {context:{...base.context,goal:{stones:[4],candy:false}}},
    ...[0,1,2,3,4].map(borrowTier=>({context:{...base.context,borrowTier}})),
    {target:{...base.target,themes:[...base.target.themes].reverse()}}]){
    assert.equal(originalKey({...base,...patch},log),undefined);
  }
  assert.equal(originalKey(base,log),log.replay.key);
  assert.deepEqual(log,saved);
});
test('a duplicated cached edge cannot stand in for a missing legal refresh',()=>{
  const {log,input,report}=fixture(),g=report.dynamic.branches;
  const row=g.nodes.get(screenKey(input.target.themes));
  g.remaining=4;
  const draws=nextScreens(row.screen,row.trips.map(t=>t.theme));
  for(const [i,screen] of draws.entries()){
    g.nodes.set(i,{screen,trips:[trip(0,screen[0],9)],children:[],offset:3});
    row.children.push(i);
  }
  assert.equal(continuation(report,log,input).income.paths,draws.length);
  row.children[0]=row.children[1];
  assert.equal(continuation(report,log,input),undefined);
});
test('a broken anchor cannot alias a valid prefix or a different strategy',()=>{
  const {base,log}=fixture();
  for(const patch of [{start:-1},{start:0.5},{plan:'wrong'}])
    assert.equal(originalKey(base,{...log,replay:{...log.replay,...patch}}),undefined);
});
test('explicit reoptimization retains the preexisting prefix in its key',()=>{
  const {base,log,input,report}=fixture();
  const wave=continuation(report,log,input).income;
  const sent=dispatch(input,log,currentWave(wave,log.minute));
  sent.draws[2]='dark';
  const actual={...claim(base,sent),replay:anchor(input,log,'easy')};
  assert.equal(actual.replay.start,1);
  assert.equal(originalKey(base,actual),replayKey(input));
  actual.history[0].trips[0].order=['12:15','12:16','12:17'];
  assert.equal(originalKey(base,actual),undefined);
});
test('strict 24-hour and daily lock checks run before a next team is shown',()=>{
  const {log,input,report}=fixture();
  const node=report.dynamic.branches.nodes.get(screenKey(input.target.themes));
  node.trips=[trip(0,'lush',6,1430)];
  assert.throws(()=>continuation(report,log,input),/DAY_EXPIRED/);
  node.trips=[trip(0,'lush',0)];
  assert.throws(()=>continuation(report,log,input),/REUSED_TODAY/);
});

// Pure clock fixture. The two identical [1,1,7] minute columns share their
// long sample at ordinals 2,3 (mean max 3). At 0,1 they separate (mean max 5).
function clockFixture(firstMs=600000){
  const {base,initial,report}=fixture();
  base.windowMinutes=initial.windowMinutes;
  const {opening}=report.easy.branches;
  const timed=(theme,index,ms)=>{
    const row=trip(opening.indexOf(theme),theme,index,ms.reduce((a,b)=>a+b)/ms.length/60000);
    return {...row,trials:ms.length,terminal:{12:ms.length},clock:Float64Array.from(ms,x=>x*1024+12)};
  };
  const first=[0,2].map((slot,j)=>timed(opening[slot],3*j,Array(3).fill(firstMs)));
  const nodes={'':{trips:first}};
  for(const screen of nextScreens(opening,first.map(t=>t.theme))){
    const key=screenKey(screen),fresh=screen.filter(k=>!opening.includes(k));
    nodes[key]={trips:fresh.map((theme,i)=>timed(theme,6+3*i,[60000,60000,420000]))};
    for(const after of nextScreens(screen,fresh)){
      nodes[key+'/'+screenKey(after)]={trips:[timed(after[0],12,[600000,600000,600000])]};
    }
  }
  report.easy={count:5,branches:{opening,nodes}};
  report.dynamic={branches:fromOriginal(report.easy)};
  const pending=dispatch(initial,null,currentWave(nodes[''],0));
  const log=claim(base,{...pending,draws:['meteor',opening[1],'lush',opening[3]]});
  log.replay=anchor(initial,null,'income');
  return {base,report,log,input:playRequest(base,log)};
}

test('both replay cards keep the original columns through slot sorting, save and collection',()=>{
  const {base,report,log,input}=clockFixture();
  const first=price(report.dynamic.branches,report.goal,report.profile,1440);
  assert.ok(Math.abs(first.minutes-23)<1e-8);
  const plans=continuation(report,log,input);
  assert.deepEqual(Object.keys(plans),['income','easy']);
  for(const plan of Object.values(plans)){
    const rows=currentWave(plan,log.minute);
    assert.deepEqual(rows.map(t=>t.slot),[0,2]);
    assert.equal(waveDuration(rows),3);
    assert.equal(rows[0].claim,13);
    assert.ok(Math.abs(log.minute+plan.minutes-first.minutes)<1e-8);
    const saved=restoreLog(JSON.parse(JSON.stringify(dispatch(input,log,rows))));
    const wave=saved.history.at(-1);
    assert.equal(wave.duration,3);
    assert.equal(wave.sampleOffset,2);
    assert.ok(wave.trips.every(t=>!t.clock&&t.sampleOffset===undefined));
    const draws=[log.opening[2],log.opening[1],log.opening[0],log.opening[3]];
    const collect=s=>({...claim(base,{...s,draws}),replay:log.replay});
    const resume=s=>continuation(report,s,playRequest(base,s));
    const now=collect(saved);
    assert.equal(now.minute,13);
    assert.equal(resume(now).income.minutes,10);
    assert.throws(()=>dispatch(playRequest(base,now),now,[{...rows[0],theme:draws[0]}]),/REUSED_TODAY/);
    for(const value of [1,undefined]){
      const bad=structuredClone(now);
      bad.history.at(-1).sampleOffset=value;
      assert.equal(resume(bad),undefined);
    }
    delete wave.sampleOffset;
    wave.duration=5;
    const old=collect(saved),prior=JSON.stringify(old);
    assert.equal(old.minute,15);
    assert.equal(resume(old).income.today.remaining,1425);
    assert.equal(JSON.stringify(old),prior);
  }
});

test('the same cumulative columns govern the strict millisecond limit before and during dispatch',()=>{
  for(const margin of [-1,0,1]){
    const {report,log,input}=clockFixture((1440-3)*60000+margin);
    if(margin<0){
      const plan=continuation(report,log,input).income;
      const sent=dispatch(input,log,currentWave(plan,log.minute));
      assert.equal(Math.round((log.minute+sent.history.at(-1).duration)*60000),86399999);
    }else assert.throws(()=>continuation(report,log,input),/DAY_EXPIRED/);
  }
});

test('a missing root, shifted column origin or missing duration cannot authorize a cached replay',()=>{
  const {report,log,input}=fixture();
  const graph=report.dynamic.branches;
  const root=graph.nodes.get(graph.root);
  const broken=structuredClone(log);
  delete broken.history[0].duration;
  assert.equal(continuation(report,broken,input),undefined);
  root.offset++;
  assert.equal(continuation(report,log,input),undefined);
  graph.nodes.delete(graph.root);
  assert.equal(continuation(report,log,input),undefined);
});
