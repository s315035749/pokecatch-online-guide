import assert from 'node:assert/strict';
import test from 'node:test';
import {createRenderer,ref} from 'vue';
import {advanceSteps,endSteps,startSteps} from '../docs/.vitepress/theme/utils/undergroundBoxSteps.mjs';
import {useBoxRecommendations} from '../docs/.vitepress/theme/utils/boxTeam/useBoxRecommendations.js';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {sample} from './box-team-fixtures.mjs';

const auto={mode:'underground',context:{borrowTier:0}};
const verify={phase:'verify',stage:1,done:2100,total:202000};
const initial={phase:'profile',stage:0};

test('only requested steps appear, completed steps remain and skipped work is never counted',()=>{
  for(const [focus,names] of [['balanced',['candy','stone-4','stone-2','mixed']],['stones',['stone-4','stone-2']],['candy',['candy']]]){
    const goal={stones:[2,4],candy:true};
    const start=startSteps({...auto,goal,undergroundFocus:focus});
    assert.deepEqual(start.rows.map(row=>row.name),names);
    assert.equal(start.loans,'waiting');
    const opened=advanceSteps(start,{phase:'borrow'});
    assert.equal(opened.prepare,'done');assert.equal(opened.loans,'running');
    const axis={name:names[0]};
    const screen=advanceSteps(opened,{...initial,axis});
    const progress=advanceSteps(screen,{...verify,axis});
    assert.equal(progress.loans,'done');
    assert.deepEqual(progress.rows[0].steps,['done','running','waiting']);
    assert.equal(advanceSteps(progress,{...verify,axis,done:9000}),progress);
    for(const status of ['empty','cancelled','error']){
      const end=endSteps(progress,status);
      assert.deepEqual(end.rows[0].steps,['done',status,'waiting']);
      assert.equal(end.final,'waiting');
      assert(end.rows.slice(1).every(r=>r.steps.every(s=>s==='waiting')));
    }
    const done=endSteps(advanceSteps(progress,{phase:'finalize'}),'done');
    assert.deepEqual(done.rows[0].steps,['done','done','skipped']);
    assert.equal(done.final,'done');
    assert(!('done' in progress));assert(!('total' in progress));
  }
});

test('a manual list or disabled borrowing does not schedule a template search',()=>{
  for(const q of [{mode:'underground'},{mode:'underground',loans:[],context:{useLoans:true}},
    {mode:'underground',context:{useLoans:false}}]){
    const steps=startSteps(q);
    assert.equal(steps.loans,null);
    assert.deepEqual(steps.rows.map(r=>r.name),['stone-equivalent']);
  }
});

test('real pool with one guest, final cache and two owners, manual loans',async t=>{
  const guest=loanPool().find(m=>m.id===72481&&m.shiny);
  const solver=createRecommendationSolver('underground',{loanPool:()=>[guest],workerFactory:()=>({
    terminate(){},postMessage(data){queueMicrotask(()=>this.onmessage({data:{...data,result:simulateBatch(data.input)}}));}
  })});
  t.after(()=>solver.dispose());
  const q=sample('underground');q.box.mons.length=3;q.box.underground={slots:1,best:1,extra:0};
  q.target={themes:['dark'],starts:[1]};q.context={simulation:true};
  async function run(input){
    const steps=[];let p=startSteps(input);
    const result=await solver.start(input,event=>{
      p=advanceSteps(p,event);steps.push(p);
    }).result;
    assert.ok(['complete','partial'].includes(result.status),result.reason);
    return {steps,result};
  }
  const on={...q,context:{...q.context,borrowTier:0}};
  const first=await run(on);
  assert.equal(first.steps[0].loans,'running');
  assert.equal(first.steps.at(-1).final,'running');assert(!('fallback' in first.result.borrow));
  const cached=await run(on);assert.equal(cached.result.cached,true);assert.deepEqual(cached.steps,[]);
  const changed=await run({...on,context:{simulation:true,borrowTier:4}});
  assert.equal(changed.steps[0].loans,'running');assert.ok(changed.result.reused>0);
  const small={...q,revision:9,box:{...q.box,mons:q.box.mons.slice(0,2)}};
  const tiny=await run({...small,context:on.context});
  assert.equal(tiny.result.borrow.income.used,1);assert.equal(tiny.steps[0].loans,'running');
  const off=await solver.start(small).result;assert.equal(off.status,'impossible');
  const manual=await run({...small,loans:[{...guest,owner:'A',key:'G',regionOk:true,usedToday:false,away:false,points:40}]});
  assert.ok(manual.steps.length);assert.ok(manual.steps.every(s=>s.loans===null));
});

test('controller scopes the step ledger to one generation through cancel, navigation, reload and late replies',async t=>{
  globalThis.window=new EventTarget();
  const jobs=[],request=ref({...sample('underground'),...auto,quality:'quick'});
  const load=async()=>()=>({dispose(){},start(input,emit){
    const {resolve,promise}=Promise.withResolvers();
    const job={emit,resolve,input};jobs.push(job);
    return {result:promise,cancel(){job.stopped=true;}};
  }});
  let c;
  const renderer=createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}});
  const app=renderer.createApp({setup(){c=useBoxRecommendations(request,load);return ()=>null;}});
  app.mount({});t.after(()=>{app.unmount();delete globalThis.window;});
  async function start(){
    const result=c.generate();await new Promise(resolve=>setImmediate(resolve));
    return {...jobs.at(-1),result};
  }
  for(const action of ['cancel','standard','deep','tier','reimport','pagehide','leave']){
    const old=await start();old.emit({phase:'borrow'});old.emit(initial);old.emit(verify);
    assert.equal(c.progress.value.done,2100);assert.equal(c.steps.value.loans,'done');
    if(action==='cancel')c.cancel();
    if(action==='standard'||action==='deep')request.value.quality=action;
    if(action==='tier')request.value.context.borrowTier=3;
    if(action==='reimport')request.value.revision++;
    if(action==='pagehide')window.dispatchEvent(new Event('pagehide'));
    if(action==='leave'){const next=request.value;request.value=null;request.value=next;}
    assert.ok(jobs.at(-1).stopped,action);assert.equal(c.progress.value,null);
    const fresh=await start();fresh.emit(initial);
    old.emit({phase:'finalize'});old.resolve({status:'complete'});await old.result;
    assert.equal(c.steps.value.rows[0].steps[0],'running');
    assert.equal(c.report.value,null);
    fresh.emit(verify);fresh.emit({phase:'plan',stage:2});fresh.emit({phase:'finalize'});
    fresh.resolve({status:'partial'});await fresh.result;
    assert.equal(c.progress.value,null);assert.equal(c.report.value.status,'partial');assert.equal(c.steps.value.status,'done');
  }
});
