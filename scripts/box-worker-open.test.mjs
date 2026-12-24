import assert from 'node:assert/strict';
import test from 'node:test';
import {sample} from './box-team-fixtures.mjs';
import {orderedTeam,requestContext,version} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {moveOptions,editMoves} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {createRecommendationClient} from '../docs/.vitepress/theme/utils/boxTeam/recommendationClient.mjs';
import {createWorkerPool,policyInput,openScope} from '../docs/.vitepress/theme/utils/boxTeam/workerPool.mjs';
import {recommendationReport} from '../docs/.vitepress/theme/utils/boxTeam/openMoves.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {commitWave,afterVisit,tripMembers} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {simulateBatch,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';

const device={hardwareConcurrency:8,deviceMemory:8};
const workerFactory=Object.assign(()=>({terminate(){},postMessage(data){
  const result=simulateBatch(data.input);
  queueMicrotask(()=>this.onmessage({data:{...data,result}}));
}}),{device,limit:2});
const legal=(m,key)=>editMoves({...m,ban:[]},{disable:[key]});
function variant(mode,index){
  const q=sample(mode,{disabled:index===1});
  q.context={simulation:true};
  if(mode==='bloc')delete q.target.date;
  if(mode==='underground'){
    q.target={themes:['dark'],starts:[1]};q.box.underground={slots:1,extra:0,best:1};q.box.mons.length=3;
    if(index===1)q.box.mons[0].ban=[moveOptions(q.box.mons[0]).find(k=>legal(q.box.mons[0],k))];
  }
  if(index===2)for(const [i,m] of q.box.mons.entries()){
    const options=moveOptions(m).filter(k=>legal(m,k));
    if(options.length)m.ban=[options[(i*71+5)%options.length]];
  }
  return q;
}
function checkReplay(q,report){
  const trip=q.mode==='underground';
  const plans=trip?[...report.income.trips,...report.easy.trips]:report.plans??report.finalists;
  return plans.map(plan=>{
    const replay=trip?boxTripRequest(q.box,plan,{night:q.night,seed:report.seeds.verify}):boxSimulation(q,plan);
    assert.deepEqual(replay.team.map(m=>m.ban),plan.bans);
    if(plan.team)assert.deepEqual(plan.team.map(m=>m.ban),plan.bans);
    const {request}=teamSimulation({version:1,request:replay});
    const stats=simulateBatch(request);
    if(trip){
      assert.equal(stats.exits,plan.exits);
      const total=Object.entries(stats.counts).reduce((s,[f,n])=>s+Number(f)*n,0);
      assert.equal(total/stats.n,plan.meanFloor);
    }else if(q.mode==='elite')assert.equal(stats.wins,plan.selected.wins);
    else assert.deepEqual(stats.counts,plan.selected.counts);
    return [plan.order,plan.bans,plan.selected??[plan.meanFloor,plan.eq],stats];
  });
}
for(const mode of ['elite','bloc','candy','underground'])test(mode+' full recommendation and transfer ignore three initial ban states',async t=>{
  let expected;
  for(const index of [0,1,2]){
    const q=variant(mode,index),before=structuredClone(q);
    const solver=createRecommendationSolver(mode,{workerFactory});t.after(()=>solver.dispose());
    const result=await solver.start(q).result;
    assert.ok(['partial','complete'].includes(result.status),result.reason);
    const rows=checkReplay(q,result);
    assert.ok(rows.length);assert.deepEqual(q,before);
    if(index)assert.deepEqual(rows,expected);else expected=rows;
  }
});

test('policy adapter accepts absolute bans, deduplicates and extends arbitrary per-seed intervals',async t=>{
  const q=variant('elite',1),row=orderedTeam(requestContext(q),q);
  const input=policyInput(row),pool=createWorkerPool({workerFactory});t.after(()=>pool.dispose());
  assert.ok(input.team.every(m=>!m.ban.length));assert.deepEqual(row.team[0].ban,['megahorn']);
  const base={bans:input.team.map(()=>[])},adjust=structuredClone(base);adjust.bans[0]=['megahorn'];
  const run=(patch={})=>pool.evaluate(input,{phase:'decision',seed:73001,revision:7,runs:73,candidates:[base,adjust,adjust],...patch}).result;
  const a=await run();assert.equal(a.computed,146);assert.deepEqual(a.rows[1],a.rows[2]);
  a.rows[0].trials[0].seed=-1;
  const b=await run({runs:100});assert.deepEqual([b.reused,b.computed],[146,54]);
  const shifted=await run({seed:73051,runs:100});assert.deepEqual([shifted.reused,shifted.computed],[100,100]);
  for(const i of [0,1]){
    assert.equal(b.rows[i].trials[0].seed,73001);
    assert.deepEqual(shifted.rows[i].trials.slice(0,50),b.rows[i].trials.slice(50));
    const {trials}=b.rows[i];
    assert.equal(trials.filter(x=>x.win).length,simulateBatch({...row.condition,seed:73001,runs:100,team:i?row.team:input.team}).wins);
  }
  assert.equal((await run({phase:'pilot'})).computed,146);
  assert.equal((await run({revision:9})).computed,146);
  for(const bans of [[],[...base.bans,[]],base.bans.with(0,['no-move']),base.bans.with(0,moveOptions(input.team[0]))])
    assert.equal((await run({candidates:[{bans}]})).reason,'INVALID_MOVE');
});

test('ordered result replaces rather than stacks the import, including when the accepted ban is already present',()=>{
  const q=variant('elite',1),{order}=q,first=q.box.mons[0];
  const replacement=moveOptions(first).find(k=>k!=='megahorn'&&legal(first,k));
  for(const keys of [[],['megahorn'],[replacement]]){
    const plan={order,changes:keys.length?[{key:order[0],disable:keys}]:[],selected:{first:73001,n:100}};
    recommendationReport(q,{plans:[plan]});
    const replay=boxSimulation(q,plan);assert.deepEqual(replay.team[0].ban,keys);
    assert.deepEqual(plan.changes[0]?.restore??[],keys.includes('megahorn')?[]:['megahorn']);
    assert.equal(simulate(replay).wins,simulateBatch(replay).wins);
  }
  assert.deepEqual(first.ban,['megahorn']);
});

test('anonymous guest is locked, dispatched trips keep the accepted bans and replay after turning off borrowing',async t=>{
  const q=variant('underground',2);q.box.mons.length=2;
  q.loans=[{owner:'A',key:'G',id:149,shiny:false,level:100,rank:3,ban:['hyper-beam'],up:{},h:'',points:80,regionOk:true,away:false,usedToday:false}];
  const order=['7:0','loan:7:A:G','7:1'];
  const row=orderedTeam(openScope(q),{order});assert.equal(row.status,'ready');
  const open=policyInput(row);assert.deepEqual(open.team[1].ban,['hyper-beam']);
  const bad={order,bans:[[],[],[]]};assert.equal(orderedTeam(openScope(q),bad).reason,'LOAN_MOVES_LOCKED');
  const pool=createWorkerPool({workerFactory});t.after(()=>pool.dispose());
  assert.equal((await pool.evaluate(row,{revision:7,phase:'decision',seed:80001,runs:10,candidates:[bad]}).result).reason,'LOAN_MOVES_LOCKED');
  const solver=createRecommendationSolver('underground',{workerFactory});t.after(()=>solver.dispose());
  const a=await solver.start(q).result;assert.equal(a.income.count,1);
  const trip=a.income.trips[0];assert.deepEqual(trip.bans[trip.order.indexOf(order[1])],['hyper-beam']);
  const replay={night:false,seed:a.seeds.verify},prefix=commitWave(a.income,q.target.themes,q.revision,0,null,replay);
  const resume=afterVisit(prefix,[0],Math.ceil(trip.end));
  const b=await solver.start({...q,loans:undefined,context:{...q.context,useLoans:false,undergroundResume:resume}}).result;
  assert.equal(b.borrowing.held,1);
  assert.deepEqual(boxTripRequest(q.box,b.income.trips[0]),boxTripRequest(q.box,trip,replay));
});

test('a cancelled or superseded owner cannot publish a late result, reports have a new rules key',async()=>{
  assert.notEqual(version,'box-team-6/0.6.311/3d4b31f6fd');
  const events=new EventTarget(),workers=[];
  const c=createRecommendationClient({events,workerFactory(){
    const w={terminate(){this.terminated=true;},postMessage(msg){this.msg=msg;}};workers.push(w);return w;
  }});
  for(const action of ['cancel','import','storage','leave','switch']){
    const q=variant('elite',0),old=c.start(q),w=workers.at(-1);
    if(action==='cancel')old.cancel();
    else if(action==='import')events.dispatchEvent(new Event(boxKey));
    else if(action==='storage')events.dispatchEvent(Object.assign(new Event('storage'),{key:null}));
    else if(action==='leave')events.dispatchEvent(new Event('pagehide'));
    const fresh=c.start({...q,revision:8});
    assert.ok(w.terminated);assert.equal((await old.result).status,'cancelled');
    w.onmessage({data:{id:old.jobId,result:{status:'late'}}});w.onerror();
    workers.at(-1).onmessage({data:{id:fresh.jobId,result:{status:'complete'}}});
    assert.equal((await fresh.result).status,'complete');
  }
  c.dispose();
});

test('a recovered import does not count as a measured Underground gain, including legacy prefixes',()=>{
  const q=variant('underground',1),trip={order:q.order,changes:[],trials:100,theme:'dark',fromFloor:1};
  const original=structuredClone(trip);
  recommendationReport(q,{income:{trips:[trip]}});
  assert.deepEqual(trip.changes,[]);
  const team=tripMembers(q.box,trip);assert.deepEqual(team[0].ban,[]);assert.deepEqual(team[0].restore,q.box.mons[0].ban);
  const old={...original,protected:true,replay:{night:false,seed:23001}};
  const request={...q,context:{...q.context,undergroundResume:{trips:[old]}}};
  assert.deepEqual(openScope(request).stock.members[0].ban,q.box.mons[0].ban);
  recommendationReport(request,{income:{trips:[old]}});
  assert.equal(old.bans,undefined);
  assert.deepEqual(boxTripRequest(q.box,old).team[0].ban,q.box.mons[0].ban);
  const bad=structuredClone(trip);bad.bans[0]=['bad-move'];
  assert.throws(()=>tripMembers(q.box,bad),/INVALID_MOVE/);
});
