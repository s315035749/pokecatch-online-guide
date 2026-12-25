import test from 'node:test';
import assert from 'node:assert/strict';
import {pickBox,parseBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {ladders,captures,groupCaptures,progressFor,stageKey,stageRequest,captureProgress,captureSummary,
  captureCalendar,inWindow,meets,summarize} from '../docs/.vitepress/theme/utils/eliteEarnings.mjs';
import {createEarningsRun,widths,scanQueue} from '../docs/.vitepress/theme/utils/eliteEarningsRun.mjs';
import {createRecommendationClient} from '../docs/.vitepress/theme/utils/boxTeam/recommendationClient.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {captureRates} from '../docs/.vitepress/theme/utils/winRate.mjs';

const mons=[{id:625,level:100},{id:150,level:100,shiny:true}];
const save={mons,adv:{badges:['Forêt','Maître Kalos']},dex:{150:{shiny:1}},seen:{},elite:{150:{t:5},71501:{t:4,mc:{caught:true}}}};
const input={revision:21,box:pickBox(save),forme:38602,linkTo:null,night:false,workers:4};
const row=id=>captures.find(r=>r.id===id);
const progress=(id,box=input.box)=>captureProgress(row(id),box,input.forme);
const checks=r=>Object.fromEntries(r.checks);
const plan=(wins,n)=>({selected:{wins,n,first:23001}});
const report=(wins,n)=>({status:'complete',plans:[plan(wins,n)]});
const device={hardwareConcurrency:16,deviceMemory:16};

test('75 shiny forms resolve to distinct keys and transfer as the right shiny opponent, including drives',()=>{
  assert.equal(new Set(captures.map(r=>r.zone)).size,72);
  assert.equal(new Set(captures.map(r=>stageKey(r.id,0))).size,75);
  assert.deepEqual(['boss','roam','mega','drive'].map(k=>captures.filter(r=>r.kind===k).length),[55,8,8,4]);
  for(const {id,zone} of captures){
    const request=stageRequest(input,id,0,'standard');
    assert.equal(request.eliteMoveTrial,false);assert.equal(request.quality,'standard');
    assert.equal(eliteScope(request).status,'ready');
    const q=boxSimulation(request,{order:['21:0'],changes:[],bans:[[]],...plan(1,1000)});
    assert.deepEqual([q.target,q.tier,q.encounter,q.runs,q.seed],[zone,0,'chroma',1000,23001]);
    assert.equal(q.forme,zone===386?id:undefined);
    const {plan:battle}=teamSimulation({version:1,request:JSON.parse(JSON.stringify(q))});
    assert.equal(battle.groups[0].team[0].id,id);assert.equal(battle.catchRate,.01);
  }
  assert.equal(stageRequest(input,386,5).target.forme,38602);
  assert.equal(stageRequest(input,488,0).night,true);assert.equal(stageRequest(input,491,5).night,true);
  assert.equal(captureRates(.8342,.01).catchChance,.8342*.01);
  const linked={...input,box:pickBox({...save,link:{to:'unova'}})};
  assert.equal(eliteScope(stageRequest(linked,64901,0)).reason,'NO_LEGAL_TEAM');
});
test('registration, basic raid capture, prior wins, holds, drive and form evidence stay separate',()=>{
  const a=progress(150);assert.equal(a.registered,true);assert.equal(checks(a).v,true);
  const old=progress(150,pickBox({mons}));assert.equal(old.best,null);
  assert.deepEqual(checks(old),{held:true,under:undefined,dex:undefined,v:undefined});
  const oldMega=checks(progress(71501,pickBox({mons})));assert.equal(oldMega.capture,undefined);
  assert.deepEqual(checks(progress(71501)),{kalos:true,base:true,capture:true,v:false});
  assert.equal(checks(progress(71502)).capture,false);
  for(const id of [649,64901,64602,718])assert.equal(checks(progress(id,pickBox({mons,adv:{}}))).region,false);
  assert.equal(checks(progress(720)).region,undefined);
  const snap=s=>parseBox(JSON.stringify(pickBox(s)));
  assert.deepEqual(snap(save),snap({...save,elite:{...save.elite,150:{t:5,cx:{won:1,caught:2}}}}));
  assert.equal(checks(progress(150,snap({...save,elite:{150:{t:4,got:{5:'shiny'}}}}))).v,false);
  const drives=[64901,64902,64903,64904].map(id=>progress(id));
  assert.deepEqual(drives.map(r=>r.drive),[2,3,1,4]);
  for(const r of drives)assert.deepEqual(r.checks.map(([k])=>k),['region','held','dex','genesect']);
  const all=snap({...save,dex:{386:{},38601:{},38602:{shiny:1},38603:{}}});
  const d=progress(38602,all);assert.equal(d.registered,true);assert.equal(checks(d).forms,true);
  assert.equal(progress(386,all).registered,false);assert.equal(checks(progress(386,all)).week,false);
  assert.equal(checks(d).ticket,undefined);assert.equal(checks(d).week,true);
  const tuesday=captureCalendar(new Date('2026-12-22T12:00Z'));
  assert.equal(inWindow('raid',tuesday),undefined);assert.equal(inWindow('raid',captureCalendar(new Date('2026-12-22T23:10Z'))),false);
  assert.equal(inWindow('full',{moon:'full',night:false}),false);assert.equal(inWindow('full',{moon:'full',night:true}),true);
});
test('any win uses counts, thresholds include equality and never round a loss into a pass',()=>{
  for(const n of [100,1000,10000]){
    assert(!meets(plan(0,n),1));assert(meets(plan(1,n),1));
    for(const target of [50,80,90,100]){
      const min=target*n/100;assert(meets(plan(min,n),target));assert(!meets(plan(min-1,n),target));
    }
  }
  assert(!meets({unavailable:true},1));
});
function harness({page,read}={}){
  const messages=[],cache=new Map(),workers=[];
  const session=createEarningsRun({page,device,read:read??((mode,key)=>cache.get(mode+key)),
    write:(mode,key,data)=>cache.set(mode+key,data),
    clientFor:options=>createRecommendationClient({...options,device,workerFactory:()=>{
      const worker={postMessage(data){messages.push({data,worker});},terminate(){worker.closed=true;}};
      workers.push(worker);return worker;
    }})});
  const jobs=()=>messages.filter(m=>m.data.request);
  const finish=async(index,result)=>{
    const {worker,data}=jobs()[index];worker.onmessage({data:{id:data.id,result}});await Promise.resolve();
  };
  return {session,cache,messages,workers,jobs,finish};
}
test('Celebi I archived scores update continuous progress and rewards, including a lower deep score',async()=>{
  const {session:s,jobs,finish}=harness();await s.restore(input);
  const base=ladders.find(r=>r.id===251),r={...base,...progressFor(input.box,base)};
  const progress=()=>summarize(r,s.results.value,80);
  const held=pickBox({...save,mons:[...mons,{id:251,level:100}],dex:{251:{caught:1}}});
  const projection=()=>captureSummary(captureProgress(row(251),held,386),s.results.value,80,{night:false});
  const scan=s.scan(input,[r]);
  for(let i=0;i<5;i++)await finish(i,report(i?100:78,100));await scan;
  assert.deepEqual(jobs().map(j=>j.data.limit),[1,1,1,1,1]);assert.equal(progress().next.tier,1);
  assert.equal(progress().ready.length,0);assert.equal(projection().reachesV,false);
  for(const [index,quality,wins,n] of [[5,'standard',849,1000],[6,'deep',8342,10000]]){
    const review=s.review(input,251,1,quality);assert.equal(jobs()[index].data.limit,4);
    assert.equal(jobs()[index].data.request.quality,quality);
    await finish(index,report(wins,n));await review;
    assert.equal(progress().through,5);assert.equal(progress().ready.length,5);
    assert.equal(progress().stages[0].plan.quality,quality);assert.equal(projection().reachesV,true);
    assert.equal(progress().stages[0].plan.selected.wins,wins);
  }
  assert.equal(s.count.value,5);assert.equal(s.captureCount.value,0);
  s.reset();await s.restore({...input,workers:1});
  await s.scan(input,[r]);await s.review(input,251,1,'standard');assert.equal(jobs().length,7);
  assert.equal(progress().stages[0].plan.quality,'deep');
  for(const change of [{night:true},{revision:22},{linkTo:'unova'},{forme:38603}]){
    await s.restore({...input,...change});assert.equal(s.count.value,0);
  }
});
test('tier and shiny reviews survive cancellation and errors, quick resumes missing stages only',async()=>{
  const {session:s,jobs,finish}=harness();await s.restore(input);
  const two=[row(150),row(64901)];
  const scan=s.scan(input,[],two);assert.deepEqual(jobs().map(j=>j.data.limit),[2,2]);
  await finish(0,report(30,100));s.stop();await scan;await finish(1,report(100,100));
  assert.equal(s.captureCount.value,1);assert.equal(s.count.value,0);
  const resumed=s.scan({...input,workers:1},[],two);
  assert.equal(jobs()[2].data.request.target.id,64901);assert.equal(jobs()[2].data.limit,1);
  await finish(2,report(80,100));await resumed;
  const deep=s.review(input,150,0,'deep');assert.equal(jobs()[3].data.limit,4);
  const old=s.results.value['150/0'];assert.equal(old.quality,'quick');s.stop();await deep;
  await finish(3,report(9999,10000));assert.equal(s.results.value['150/0'],old);
  const failed=s.review(input,150,0,'standard');await finish(4,{status:'error',reason:'COMPUTE_FAILED'});await failed;
  assert.equal(s.failure.value.tier,0);assert.equal(s.results.value['150/0'],old);
  const ranked=s.review(input,150,5,'deep');await finish(5,report(0,10000));await ranked;
  assert.equal(s.count.value,1);assert.equal(s.results.value['150/5'].quality,'deep');
  assert.equal(s.results.value['150/0'],old);
  const up=s.review(input,150,0,'deep');await finish(6,report(0,10000));await up;
  const summary=captureSummary(progress(150),s.results.value,1,{});assert.equal(summary.stages[0].pass,false);
  assert.equal(summary.stages[0].plan.quality,'deep');assert.equal(s.captureCount.value,2);
});
test('budget is shared across stages and capped for device, memory, mobile and data saver',()=>{
  assert.deepEqual(widths(3,8,device),[3,3,2]);assert.deepEqual(widths(1,8,device),[8]);
  assert.deepEqual(widths(4,'auto',device),[1,1]);assert.deepEqual(widths(4,8,{...device,mobile:true}),[1,1]);
  assert.deepEqual(widths(4,8,{...device,deviceMemory:8}),[1,1,1]);
  for(const low of [{hardwareConcurrency:4},{deviceMemory:4},{connection:{saveData:true}}]){
    assert.deepEqual(widths(2,8,{...device,...low}),[1]);
  }
});
test('manual workers stay enabled across visibility changes for quick sweeps and single reviews',async()=>{
  for(const manual of [true,false]){
    const page=new EventTarget(),show=visible=>{page.hidden=!visible;page.dispatchEvent(new Event('visibilitychange'));};
    const req={...input,workers:manual?2:'auto'};
    const {session:s,messages,jobs,finish}=harness({page});await s.restore(req);
    show(true);
    const scan=s.scan(req,[],[row(150),row(386),row(38601),row(38602)]);
    show(false);await finish(1,report(1,100));
    assert.equal(jobs().length,manual?3:2);
    assert.equal(messages.filter(m=>m.data.type==='visibility').length,manual?0:2);
    await finish(0,report(2,100));assert.equal(jobs().at(-1).data.hidden,manual?undefined:true);
    show(true);await Promise.resolve();assert.equal(jobs().length,4);
    await finish(2,report(3,100));await finish(3,report(4,100));await scan;
    show(false);const review=s.review(req,150,0,'standard');
    assert.equal(jobs()[4].data.limit,2);assert.equal(jobs()[4].data.hidden,manual?undefined:true);
    show(true);show(false);assert.equal(messages.at(-1).data.type,manual?undefined:'visibility');
    await finish(4,report(1,1000));await review;assert.equal(s.results.value['150/0'].quality,'standard');
  }
});
test('changing only thread settings leaves the same solver input and result, stale imports cannot restore',async()=>{
  const pairs=[];
  for(const workers of [1,4]){
    const {session:s,jobs,finish}=harness();await s.restore(input);
    const run=s.review({...input,workers},150,0,'standard');await finish(0,report(1,1000));await run;
    pairs.push([jobs()[0].data.request,s.results.value]);
  }
  assert.deepEqual(...pairs);
  let release;
  const late=new Promise(resolve=>{release=resolve});
  const {session:s}=harness({read:(_,key)=>JSON.parse(key)[1]===21?late:null});
  const first=s.restore(input);await s.restore({...input,revision:23});
  release({results:{'150/1':plan(100,100)}});await first;assert.equal(s.count.value,0);
});
test('current and projected V can qualify a simulation for review but never mark a dungeon catch',()=>{
  const box=pickBox({...save,dex:{150:{caught:1}},mons:[{id:150,level:100}],elite:{150:{t:4}}});
  const base=progress(150,box);
  const results={'150/5':plan(800,1000),'150/0':plan(80,100)};
  const view=()=>captureSummary(base,results,80,{});
  assert.equal(view().candidate,true);assert.equal(view().best,4);assert.equal(view().blocked,true);
  results['150/5']=plan(7999,10000);assert.equal(view().candidate,false);
  results['150/5']=plan(8000,10000);results['150/0']=plan(799,1000);assert.equal(view().candidate,false);
  results['150/0']=plan(800,1000);assert.equal(view().candidate,true);
  assert.equal(captureSummary(progress(150),results,80,{}).candidate,false);
  assert.equal(captureSummary(progress(150,pickBox({mons})),results,80,{}).candidate,false);
  assert.equal(captureSummary(progress(71501),{'71501/0':plan(100,100),'71501/5':plan(100,100)},80,{tuesday:false}).candidate,false);
});
test('a hidden auto scan can finish or pause while another client waits for visibility',async()=>{
  for(const cancel of [false,true]){
    const page=new EventTarget();page.hidden=true;
    const {session:s,finish,jobs}=harness({page});await s.restore(input);
    const batch=s.scan({...input,workers:'auto'},[],[row(150),row(64901),row(64902)]);
    await finish(0,report(1,100));assert.equal(jobs().length,2);
    if(cancel)s.stop();else{await finish(1,report(1,100));await finish(2,report(1,100));}
    await batch;assert.equal(s.captureCount.value,cancel?1:3);assert.equal(s.active.value,null);
  }
});
test('one target per ladder includes every distinct shiny form once, including drives and the rotating forms',()=>{
  const groups=groupCaptures(captures);
  assert.equal(groups.size,68);
  assert.deepEqual(groups.get(386).map(c=>c.id),[386,38601,38602,38603]);
  assert.deepEqual(groups.get(649).map(c=>c.id).sort(),[649,64901,64902,64903,64904]);
  assert.equal(ladders.filter(r=>!groups.has(r.id)&&r.kind==='league').length,6);
  const encounters=ladders.flatMap(r=>groups.get(r.id)??[]);
  for(const q of ['quick','standard','deep']){
    const queue=scanQueue(ladders,encounters,{},q);
    assert.equal(queue.length,445);
    assert.equal(new Set(queue.map(({id,tier})=>stageKey(id,tier))).size,445);
    assert.equal(queue.filter(s=>s.tier===0).length,75);
  }
});
test('upgrading a target runs only missing or lower quality battles and preserves deeper reviews on restore',async()=>{
  const {session:s,jobs,finish}=harness();await s.restore(input);
  const rows=ladders.filter(r=>r.id===150),forms=[row(150)];
  const check=async(quality,n,expected)=>{
    const start=jobs().length;
    const run=s.scan(input,rows,forms,quality);
    for(let i=0;i<expected.length;i++){
      const {request}=jobs()[start+i].data;
      assert.equal(request.quality,quality);
      assert.equal(request.target.tier,expected[i]);
      assert.equal(request.target.encounter,expected[i]===0?'chroma':undefined);
      await finish(start+i,report(n/2,n));
    }
    await run;assert.equal(jobs().length,start+expected.length);
  };
  await check('quick',100,[1,2,3,4,5,0]);
  const review=s.review(input,150,5,'deep');await finish(6,report(99,10000));await review;
  await check('standard',1000,[1,2,3,4,0]);
  const run=s.scan(input,rows,forms,'deep');await finish(12,report(20,10000));s.stop();await run;
  s.reset();await s.restore(input);
  assert.equal(s.results.value['150/0'].quality,'standard');
  await check('deep',10000,[2,3,4,0]);
  await check('quick',100,[]);await check('standard',1000,[]);
  assert.equal(s.results.value['150/5'].selected.wins,99);
  assert.equal(s.results.value['150/0'].selected.n,10000);
});
