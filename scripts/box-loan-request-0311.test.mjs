import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {example} from './box-underground-example.mjs';
import {candidateRows} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';
import {requestContext,orderedTeam,validateDay,capacity} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {loanIssue} from '../docs/.vitepress/theme/utils/boxTeam/loans.mjs';
import {createScheduler} from '../docs/.vitepress/theme/utils/boxTeam/scheduler.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

function input(){
  const loan=(owner,key,id,points)=>({owner,key,id,level:99,rank:0,shiny:false,up:{},h:'',ban:[],
    points,regionOk:true,usedToday:false,away:false});
  return {...example(4,4),mode:'underground',night:false,windowMinutes:1440,
    loans:[loan('A','A1',149,80),loan('A','A2',130,80),{...loan('B','B1',149,15),usedToday:true},
      {...loan('C','C1',248,40),regionOk:false}],
    context:{simulation:true,snapshot:'new-day',returnedBeforeStart:true,loanDay:'today',roadKeys:['12:0','12:1']}};
}
const allowed=s=>(s.loans??[]).filter(m=>!s.byKey.get(m.key)).map(m=>m.loanKey);
const a='loan:12:A:A1',b='loan:12:B:B1';
const order=key=>['12:0','12:1',key];

test('borrow day overrides only the guest use log, defaulting to the snapshot for old requests',()=>{
  const q=input();
  q.box.mons[0].source='under';
  for(const snapshot of [undefined,'now','new-day'])for(const day of [undefined,'today','next']){
    const context={...q.context,snapshot,loanDay:day};
    const next=day==='next'||(day===undefined&&snapshot==='new-day');
    const s=requestContext({...q,context});
    assert.deepEqual(allowed(s),next?['A1','A2','B1']:['A1','A2']);
    assert.equal(s.loanDay,next?'next':'today');
    assert.equal(loanIssue(q.loans[2],context,null),next?'':'LOAN_USED');
    assert.equal(s.byKey.get('12:0'),'');
    assert.equal(loanIssue({...q.loans[2],away:true},context,null),'LOAN_BUSY');
  }
  delete q.context.loanDay;
  assert.deepEqual(allowed(requestContext(q)),['A1','A2','B1']);
});

test('invalid explicit day never falls back to the snapshot, even with no offers',()=>{
  const q=input();
  for(const loanDay of ['',null,false,1,'tomorrow',['today'],{}]){
    const context={...q.context,loanDay};
    assert.equal(loanIssue(q.loans[2],context,null),'INVALID_CONTEXT');
    assert.deepEqual(requestContext({...q,context}),{status:'invalid',reason:'INVALID_CONTEXT'});
    assert.equal(requestContext({...q,loans:undefined,context}).reason,'INVALID_CONTEXT');
  }
  assert.equal(requestContext({...q,context:{...q.context,useLoans:1}}).reason,'INVALID_CONTEXT');
});

test('a guest has no reg even when its species is outside Kanto. Unknown link needs confirmation',()=>{
  const q=input();q.loans[0].id=248;
  for(const linkTo of [null,'kanto','johto','hoenn','sinnoh','unova','kalos']){
    q.box.linkTo=linkTo;
    const s=requestContext(q);
    assert.deepEqual(allowed(s),['kanto','sinnoh'].includes(linkTo)?[]:['A1','A2']);
    assert.equal(s.byKey.get('loan:12:C:C1'),'REGION');
  }
  delete q.box.linkTo;
  assert.equal(requestContext(q).status,'pending');
  q.context.linkTo='unknown';assert.equal(requestContext(q).byKey.get(a),'UNKNOWN_REGION');
  q.context.linkTo='kanto';assert.equal(requestContext(q).byKey.get(a),'REGION');
  q.context.linkTo=null;assert.deepEqual(allowed(requestContext(q)),['A1','A2']);
});

test('real candidate rows keep public keys and pass day validation without mixing inventories',()=>{
  const q=input(),s=requestContext({...q,loans:JSON.stringify(q.loans)});
  assert.deepEqual(s,requestContext(q));
  assert.equal(s.stock.members.length,4);assert.ok(!s.stock.byKey.has(a));
  assert.equal(capacity(s).tripUpperBound,2);
  // The shortlist consumes a local loan marker. Keep identity and eligibility from the public pool.
  const guests=s.loans.filter(m=>!s.byKey.get(m.key)).map(m=>({
    ...m,loan:q.loans.find(row=>row.owner===m.owner&&row.key===m.loanKey)
  }));
  const {rows}=candidateRows([...s.stock.members,...guests],2,s.target.starts,s.target.themes,'quick');
  for(const row of rows)assert.equal(orderedTeam(s,row).status,'ready');
  const trips=rows.filter(r=>r.packed&&r.theme===s.target.themes[0]).map((r,slot)=>({...r,wave:0,slot}));
  assert.equal(trips.length,2);
  assert.deepEqual(trips.flatMap(t=>t.order).filter(k=>k.startsWith('loan:')).sort(),[a,'loan:12:A:A2']);
  const day=validateDay(s,trips);
  assert.equal(day.status,'partial');assert.equal(day.missingTrips,8);
  const [first,second]=trips,guest=first.order.find(k=>s.loanByKey.has(k));
  const again={...second,order:second.order.map(k=>s.loanByKey.has(k)?guest:k)};
  assert.deepEqual(validateDay(s,[first,again]),{status:'invalid',reason:'REUSED_TODAY',key:guest});
  assert.equal(orderedTeam(s,{order:['12:0',a,a]}).reason,'DUPLICATE_INDIVIDUAL');
  assert.equal(orderedTeam(s,{order:['12:0',a,'loan:12:A:A2']}).reason,'LOAN_LIMIT');
  assert.equal(orderedTeam(s,{order:order(b)}).reason,'LOAN_USED');
  assert.equal(requestContext({...q,loans:[...q.loans,{...q.loans[0],id:248}]}).reason,'INVALID_LOANS');
  q.loans[2].key='A1';q.context.loanDay='next';
  assert.equal(orderedTeam(requestContext(q),{order:order('loan:12:B:A1')}).status,'ready');
});

const workerFactory=()=>({terminate(){},postMessage(msg){
  queueMicrotask(()=>this.onmessage({data:{...msg,result:simulateBatch(msg.input)}}));
}});
test('whole reports isolate days, eligibility and changed offers',async t=>{
  const q=input(),scheduler=createScheduler({workerFactory});
  t.after(()=>scheduler.dispose());
  const report=key=>scheduler.start({...q,order:order(key)}).result;
  const today=await report(a);assert.equal(today.pool.loans,2);assert.equal(today.cached,false);
  assert.equal((await report(a)).cached,true);
  q.context.loanDay='next';
  const next=await report(a);assert.equal(next.pool.loans,3);assert.equal(next.cached,false);
  assert.equal((await report(b)).status,'complete');
  q.context.loanDay='tomorrow';assert.equal((await report(b)).reason,'INVALID_CONTEXT');
  q.context.loanDay='today';assert.equal((await report(b)).reason,'LOAN_USED');
  assert.equal((await report(a)).pool.loans,2);
  q.context.useLoans=false;assert.equal((await report(a)).reason,'UNKNOWN_MEMBER');
  assert.equal(capacity(requestContext(q)).tripUpperBound,1);
  q.context.useLoans=true;q.loans[0].level--;assert.equal((await report(a)).cached,false);
});

// The experimental per-seed pool is not included in the published site.
const poolURL=new URL('../docs/.vitepress/theme/utils/boxTeam/workerPool.mjs',import.meta.url);
test('Worker blocks can follow a still-legal team across days',{skip:!existsSync(poolURL)},async t=>{
  const {createWorkerPool,openScope}=await import(poolURL);
  const q=input(),pool=createWorkerPool({workerFactory});
  t.after(()=>pool.dispose());
  const run=key=>pool.start({...q,phase:'screen',perSeed:true,candidates:[{order:order(key)}]}).result;
  const row=await run(a);assert.equal(row.computed,10);
  const original=q.loans[0].id;
  q.loans[0].id=q.box.mons[1].id;
  const conflict=await run(a);
  assert.equal(conflict.reason,'DUPLICATE_FAMILY');
  assert.equal(conflict.computed+conflict.reused,0);
  q.loans[0].id=original;
  q.context.loanDay='next';
  const same=await run(a);assert.equal(same.reused,10);assert.deepEqual(same.rows,row.rows);
  assert.equal((await run(b)).computed,10);
  q.context.loanDay='tomorrow';
  assert.equal(openScope(q).reason,'INVALID_CONTEXT');assert.equal((await run(b)).reason,'INVALID_CONTEXT');
  q.context.loanDay='today';
  assert.equal((await run(b)).reason,'LOAN_USED');
  assert.equal((await run(a)).reused,10);
  assert.equal((await pool.start({...q,candidates:[{order:['12:0',a,a]}],phase:'screen'}).result).reason,'DUPLICATE_INDIVIDUAL');
  q.loans[0].away=true;assert.equal((await run(a)).reason,'LOAN_BUSY');
  q.loans[0].away=false;q.box.linkTo='kanto';assert.equal((await run(a)).reason,'REGION');
  q.box.linkTo=null;q.context.useLoans=false;
  assert.equal((await run(a)).reason,'UNKNOWN_MEMBER');
  q.context.useLoans=true;q.loans[0].level--;
  assert.equal((await run(a)).computed,10);
  delete q.loans;assert.equal((await run(a)).reason,'UNKNOWN_MEMBER');
});
