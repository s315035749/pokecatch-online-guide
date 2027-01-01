// Synthetic transport only. No game code, combat model or player data is executed.
import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {example} from './box-elite-example.mjs';
import {objectiveSeconds,objectiveOrder,captureAccess,faster} from '../docs/.vitepress/theme/utils/eliteBoxGoal.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {openRequest,recommendationReport} from '../docs/.vitepress/theme/utils/boxTeam/openMoves.mjs';
import {loanIssue} from '../docs/.vitepress/theme/utils/boxTeam/loans.mjs';
import {guestVersion} from '../docs/.vitepress/theme/utils/eliteBoxGuest.mjs';
import rules from '../docs/.vitepress/data/win-rules.json' with {type:'json'};

const eq=assert.deepEqual;
const condition={mode:'elite',encounter:'chroma',target:716,tier:0};
const a={wins:90,n:100,steps:1800,catchRate:.01,directDefeats:0};
const b={...a,wins:50,steps:980};
test('all attempts, failed balls, direct defeats and pity are distinct',()=>{
  eq(objectiveSeconds('time',condition,a),22.4);
  eq(objectiveSeconds('capture',condition,b),(980*2+199)*1120/1000);
  assert(objectiveOrder('rate',condition,a,b)<0);
  assert(objectiveOrder('time',condition,a,b)>0);
  assert(objectiveOrder('capture',condition,a,b)<0);
  assert(objectiveOrder('capture',condition,a,{...b,directDefeats:50})>0);
  assert(faster('time',condition,b,a));
  assert(!faster('capture',condition,b,a));
  const zone={...condition,encounter:'zone',target:383};
  assert(objectiveSeconds('capture',{...zone,misses:300},a)<objectiveSeconds('capture',zone,a));
  for(const v of [{wins:0},{directDefeats:undefined},{catchRate:0},{steps:undefined},{directDefeats:11}]){
    eq(objectiveSeconds('capture',condition,{...a,...v}),null);
  }
  eq(objectiveSeconds('capture',condition,{...a,steps:100,wins:100,directDefeats:0,catchRate:1}),1.12);
  eq(objectiveSeconds('time',condition,{...a,wins:0}),null);
});
test('capture gates and transfer retain the actual ownership and guest restrictions',()=>{
  const q=example();
  eq(captureAccess({id:150,tier:0,encounter:'zone'},{}),'approach');
  eq(captureAccess({id:243,tier:0,encounter:'roam'},{}),'roaming');
  eq(captureAccess({id:716,tier:0,encounter:'chroma'},{shinyDex:[716]}),'');
  eq(captureAccess({id:383,tier:0,encounter:'zone'},{mons:[{id:383}]}),'caught');
  eq(captureAccess({id:71501,tier:0,encounter:'mega'},{eliteProgress:{zones:{71501:{captured:true}}}}),'caught');
  eq(captureAccess({id:716,tier:1},q.box),'no-throw');
  eq(captureAccess({id:70181,tier:0,encounter:'chapterRaid'},q.box),'no-throw');
  eq(loanIssue({regionOk:true,usedToday:true},{},null,'kanto'),'LOAN_USED');
  eq(loanIssue({regionOk:true,away:true},{},null,'kanto'),'LOAN_BUSY');
  const {scope}=eliteScope({...q,context:context('time',true)});
  const keys=scope.loans.slice(0,2).map(m=>m.key);
  eq(orderedTeam(scope,{order:keys}).reason,'LOAN_LIMIT');
  eq(orderedTeam(scope,{order:[keys[0]],changes:[{key:keys[0],disable:['x']}]}).reason,'LOAN_MOVES_LOCKED');
  eq(orderedTeam(scope,{order:['loan:21:elite:150']}).reason,'UNKNOWN_MEMBER');
  const first={...q,mode:'elite',target:{id:150,tier:5},context:{...context('time',true),eliteBest:4}};
  const {scope:start}=eliteScope(first);
  const plan={order:[start.loans[0].key],selected:{first:23001,n:100}};
  eq(boxSimulation(first,plan).team[0].shinyBonus,14);
  eq(boxSimulation({...first,context:{...first.context,eliteBest:5}},plan),null);
});
function context(goal,borrow=false,count=1){
  return {simulation:true,linkTo:null,eliteTeamCount:count,eliteGoal:goal,eliteRoster:borrow?'guest':'own',
    ...goal==='capture'&&{eliteCanThrow:true},...borrow&&{eliteGuest:{bonus:14,rank:5,taste:true}}};
}

// Replace prepare and pilot batches only in the two Elite solver modules.
// The real scheduler, access checks, orders, cache and summaries stay in use.
const fake='data:text/javascript,'+encodeURIComponent(
  'export const simulateBatch=q=>globalThis.eliteBatch(q);export const prepare=q=>globalThis.eliteProfile(q)');
const dir=new URL('../docs/.vitepress/theme/utils/',import.meta.url);
const primary=new URL('eliteBox.mjs?goals',dir).href;
const profiles=new URL('eliteBoxCandidates.mjs?goals',dir).href;
const hook=registerHooks({resolve(id,ctx,next){
  if(ctx.parentURL===primary&&id==='./eliteBoxCandidates.mjs')return {shortCircuit:true,url:profiles};
  if([primary,profiles].includes(ctx.parentURL)&&id==='./winRate.mjs')return {shortCircuit:true,url:fake};
  return next(id,ctx);
}});
const {createEliteSolver,rankElite}=await import(primary);
hook.deregister();
function harness(t){
  const calls=[];
  let slow=false;
  globalThis.eliteProfile=({team,encounter})=>({
    catchRate:['zone','chroma','mega','roam'].includes(encounter) ? .01 : 0,
    allies:team.map(m=>({stats:{spe:m.id%100}})),
    groups:[{monsters:[{options:team.map(m=>({value:m.id%11,
      out:{turns:1+m.id%5,main:{move:{key:'megahorn'}},effects:[]},incoming:{turns:1+m.id%9}}))}]}]
  });
  function batch(q){
    const {team,seed,runs:n}=q,k=team.length;
    calls.push({size:k,seed,ids:team.map(m=>m.id),loans:team.filter(m=>m.source==='loan').length});
    const wins=n*[0,.5,.6,.7,.8,.8,.9][k];
    const steps=n*(slow?(k===6?3:50):[0,9.8,13,16,19,21,18][k]);
    return {seed,n,wins:Math.round(wins),steps:Math.round(steps),directDefeats:0,exits:0,
      catchRate:.01,winTurns:Math.round(wins)*3,damage:n*50,turns:n*6,counts:{0:n}};
  }
  globalThis.eliteBatch=batch;
  const workerFactory=()=>({
    terminate(){},
    postMessage({input,jobId,revision,block}){
      queueMicrotask(()=>this.onmessage({data:{jobId,revision,block,result:globalThis.eliteBatch(input)}}));
    }
  });
  workerFactory.limit=1;
  const solver=createEliteSolver({workerFactory});
  t.after(()=>{solver.dispose();delete globalThis.eliteBatch;delete globalThis.eliteProfile});
  return {solver,calls,change:()=>{slow=true;solver.clear()}};
}
const query=(goal,borrow=false,count=1)=>({...example(),mode:'elite',target:{id:716,encounter:'chroma',tier:0},
  context:context(goal,borrow,count)});
test('ordinary boss-only, Elite and shiny goals on one ID do not share reports',async t=>{
  const {solver,calls}=harness(t);
  const zone={id:145,encounter:'zone',tier:0},elite={id:145,tier:1},shiny={...zone,encounter:'chroma'};
  const ask=(target,goal,model=guestVersion)=>solver.start({...query(goal),target,
    context:{...context(goal),eliteModel:model}}).result;
  eq((await ask(zone,'capture')).reason,'CAPTURE_UNAVAILABLE');
  eq((await ask(elite,'rate',guestVersion+'/stale')).reason,'RULE_MISMATCH');
  eq(calls.length,0);
  const {version,build,sha256}=rules;
  for(const [target,goal] of [[zone,'rate'],[zone,'time'],[elite,'time'],[shiny,'capture']]){
    const report=await ask(target,goal);
    eq(report.status,'complete');eq(report.goal,goal);
    eq(report.model,{version,build,sha256,bossOnly:target===zone});
    eq(report.verification.cached,false);
    const [top]=report.plans;
    eq(top.condition.zoneApproach,undefined);
    eq(top.counts.entered,100);eq(top.counts.throws,target===elite?0:null);
    eq(top.counts.caught,target===elite?0:null);
    const restored=await ask(target,goal);
    eq(restored.verification.cached,true);eq(restored.model,report.model);
  }
});
for(const guest of [false,true])test('independent size finalists and goal-specific ordering, guest='+guest,async t=>{
  const {solver,calls,change}=harness(t);
  for(const [goal,size] of [['time',1],['rate',6],['capture',6]]){
    calls.length=0;
    const q=query(goal,guest);
    const result=await solver.start(q).result;
    eq(result.status,'complete');
    eq(result.goal,goal);
    eq(result.coverage.verifiedSizes,[1,2,3,4,5,6]);
    eq(result.plans.length,1);
    const [plan]=result.plans;
    eq(plan.order.length,size);
    eq(plan.selected.n,100);
    eq(plan.selected.first,23001);
    eq(plan.counts.throws,null);
    eq(plan.counts.caught,null);
    assert(calls.every(v=>v.loans===Number(guest)));
    for(const seed of [3001,13001,23001])
      eq([...new Set(calls.filter(v=>v.seed===seed).map(v=>v.size))].sort(),[1,2,3,4,5,6]);
    const solo=calls.filter(v=>v.seed===3001&&v.size===1);
    assert(new Set(solo.map(v=>v.ids[0])).size>1);
    if(goal==='time'){
      const final=calls.filter(v=>v.seed===23001);
      const core=final.find(v=>v.size===1);
      assert(final.some(v=>v.size===6&&v.ids[0]===core.ids[0]));
    }
    const sim=boxSimulation(q,plan);
    eq(teamSimulation({version:1,request:sim}).request,sim);
    if(guest)eq(sim.team.find(m=>m.eliteGuest).shinyBonus,14);
    const repeat=await solver.start(q).result;
    eq(repeat.verification.cached,true);
    eq(repeat.plans,result.plans);
  }
  for(const count of [5,10]){
    const result=await solver.start(query('time',guest,count)).result;
    eq(result.plans.length,count);
    eq(new Set(result.plans.map(p=>p.order.join(','))).size,count);
    assert(result.plans.every((p,i,rows)=>!i||rows[i-1].seconds<=p.seconds));
  }
  change();
  eq((await solver.start(query('time',guest)).result).plans[0].order.length,6);
});
test('edits must help the chosen objective on screen and verification, not just increase wins',()=>{
  const plan={baseline:a,adjusted:b,screen:{baseline:a,adjusted:b},condition,changes:[],
    proposed:[{key:'1:0',disable:['megahorn']}],order:['1:0']};
  eq(rankElite([plan],'time')[0].selected,b);
  eq(rankElite([plan],'capture')[0].selected,a);
  eq(rankElite([{...plan,screen:{baseline:b,adjusted:a}}],'time')[0].selected,a);
  const sameP={...a,steps:1500};
  for(const goal of ['time','capture'])assert(objectiveOrder(goal,condition,sameP,a)<0);
  eq(objectiveOrder('time',condition,b,{...a,steps:undefined}),-Infinity);
  eq(objectiveSeconds('time',condition,{wins:1,n:2,battleSteps:45}),50.4);
  eq(objectiveSeconds('time',condition,{wins:2,n:3,steps:50}),28);
});
test('pity is a search parameter, never a move or a replay field',async t=>{
  const {solver,calls}=harness(t);
  const q=query('capture',true,10);
  q.target={id:383,tier:0,encounter:'zone'};
  q.context.eliteMisses=-1;
  eq((await solver.start(q).result).status,'invalid');
  eq(calls.length,0);
  q.context.eliteMisses=320;
  const report=recommendationReport(q,await solver.start(openRequest(q)).result);
  eq(report.status,'complete');
  assert(report.plans.some(p=>p.order.includes('21:2')));
  for(const p of report.plans){
    eq(p.condition.misses,320);
    const link=boxSimulation(q,p);
    eq('misses' in link,false);
    eq(teamSimulation({version:1,request:link}).request,link);
    eq(link.team.map(m=>m.ban),p.bans);
    assert(p.seconds<objectiveSeconds('capture',link,p.selected));
  }
});
test('invalid or unavailable capture requests do no work; cancelling cannot publish an old goal',async t=>{
  const {solver,calls}=harness(t);
  eq((await solver.start(query('other')).result).status,'invalid');
  const unavailable=query('capture');
  unavailable.context.eliteCanThrow=false;
  eq((await solver.start(unavailable).result).status,'locked');
  eq((await solver.start({...query('capture'),target:{id:716,tier:1}}).result).status,'locked');
  eq(calls.length,0);
  const job=solver.start(query('time'));
  const next=solver.start(query('capture'));
  eq((await job.result).status,'cancelled');
  eq((await next.result).goal,'capture');
});

test('zero wins, missing probability and missing retries never become a timed recommendation',async t=>{
  const {solver}=harness(t);
  const base=globalThis.eliteBatch;
  for(const patch of [{wins:0,winTurns:0},{catchRate:undefined},{directDefeats:undefined}]){
    solver.clear();
    // The transport and local short screen receive identical missing data.
    globalThis.eliteBatch=q=>({...base(q),...patch});
    const out=await solver.start(query('capture')).result;
    eq(out.plans[0].seconds,null);
    eq(out.plans[0].counts.entered,100);
    eq(out.plans[0].counts.caught,null);
  }
});

test('league and regular use all battle ticks, rematch rejects a forced guest and roaming stays owned',async t=>{
  const {solver,calls}=harness(t);
  const base=globalThis.eliteBatch;
  globalThis.eliteBatch=q=>{
    const {steps,...stats}=base(q);
    return {...stats,battleSteps:steps,catchRate:0,exits:1};
  };
  const q=query('time');
  for(const target of [{id:150,tier:5},{id:'kanto',encounter:'league',tier:1}]){
    const out=await solver.start({...q,target}).result;
    eq(out.status,'complete');
    const [top]=out.plans;
    eq(top.order.length,1);
    eq(top.seconds,980*1120/50000);
    eq(top.counts,{blocked:0,entered:100,exits:1,losses:49,wins:50,noBall:50,throws:0,caught:0});
  }
  calls.length=0;
  for(const target of [{id:150,tier:5},{id:243,tier:0,encounter:'roam'}]){
    const context={...query('time',true).context,eliteBest:5};
    eq((await solver.start({...q,target,context}).result).reason,'NO_ELITE_GUEST');
  }
  eq(calls.length,0);
});
