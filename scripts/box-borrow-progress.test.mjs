import assert from 'node:assert/strict';
import test from 'node:test';
import {createRenderer,ref} from 'vue';
import {trackBorrowProgress,borrowView} from '../docs/.vitepress/theme/utils/boxTeam/borrowProgress.mjs';
import {useBoxRecommendations} from '../docs/.vitepress/theme/utils/boxTeam/useBoxRecommendations.js';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {sample} from './box-team-fixtures.mjs';

const zh=(a,b)=>a,en=(a,b)=>b;
const auto={mode:'underground',context:{borrowTier:0}};
const boundary=(done,total)=>({phase:'borrow',done,total,computed:4500,reused:510});
const initial={phase:'shortlist',computed:10,reused:50};
const plan={phase:'plan',rows:3,computed:20,reused:50};
const edits={phase:'shortlist',computed:20,reused:60};
const screen={phase:'screen',done:10,total:202000};
const verify={phase:'verify',done:2100,total:202000};

test('candidate position persists across inner phases, including cached trials and complete boundaries',()=>{
  for(const total of [1,2,3,4,5,7]){
    let p;
    const send=event=>borrowView(p=trackBorrowProgress(auto,p,Object.freeze(event)),zh);
    for(let i=0;i<=total;i++){
      const title=i?'比较借位 '+i+'/'+total:'不借方案';
      if(i){
        const start=send(boundary(i-1,total));
        assert.equal(start.title,title);assert.equal(start.meter,undefined);
        assert.equal(start.done,i-1);assert.equal(start.total,total);
      }
      for(const [event,step,detail] of [
        [initial,'初筛队伍','60 场'],[plan,'编排全天计划','3 组候选'],[edits,'试招与复核','10 场'],
        [screen,'复核入围队伍','10 / 202,000 场'],[verify,'独立复测','2,100 / 202,000 场']
      ]){
        const v=send(event);
        assert.deepEqual([v.title,v.step,v.detail],[title,step,detail]);
        assert.equal(!!v.meter,event===screen||event===verify);
        assert.equal(borrowView(p,en).title,i?'Comparing loan '+i+'/'+total:'Plan without loans');
      }
      assert.equal(send({...verify,done:verify.total}).title,title);
    }
    const end=send(boundary(total,total));
    assert.equal(end.title,'借位比较完成 '+total+'/'+total);
    assert.equal(borrowView(p,en).title,'Loans compared '+total+'/'+total);
    assert.equal(end.detail,undefined);assert.equal(end.meter,undefined);
  }
});

test('manual loans, disabled loans and all other modes keep the original events',()=>{
  for(const q of [{mode:'underground'},{mode:'underground',loans:[],context:{useLoans:true}},
    {mode:'underground',context:{useLoans:false}},...['elite','candy','bloc'].map(mode=>({...auto,mode}))]){
    for(const e of [initial,plan,edits,screen,verify]){
      assert.equal(trackBorrowProgress(q,null,e),e);
      assert.equal(borrowView(e,en),null);
    }
  }
});

test('real pool with one guest, cached baseline and full report, impossible baseline, manual loans',async t=>{
  const guest=loanPool().find(m=>m.id===72481&&m.shiny);
  const solver=createRecommendationSolver('underground',{loanPool:()=>[guest],workerFactory:()=>({
    terminate(){},postMessage(data){queueMicrotask(()=>this.onmessage({data:{...data,result:simulateBatch(data.input)}}));}
  })});
  t.after(()=>solver.dispose());
  const q=sample('underground');q.box.mons.length=3;q.box.underground={slots:1,best:1,extra:0};
  q.target={themes:['dark'],starts:[1]};q.context={simulation:true};
  async function run(input){
    const steps=[];let p;
    const result=await solver.start(input,event=>{
      p=trackBorrowProgress(input,p,event);steps.push(borrowView(p,zh));
    }).result;
    assert.ok(['complete','partial'].includes(result.status),result.reason);
    return {steps,result};
  }
  const on={...q,context:{...q.context,borrowTier:0}};
  const first=await run(on);
  assert.equal(first.steps[0].title,'不借方案');
  assert.equal(first.steps.at(-1).title,'借位比较完成 1/1');
  const cached=await run(on);assert.equal(cached.result.cached,true);assert.deepEqual(cached.steps,[]);
  const changed=await run({...on,context:{simulation:true,borrowTier:4}});
  assert.equal(changed.steps[0].title,'比较借位 1/1');assert.ok(changed.result.reused>0);
  const small={...q,revision:9,box:{...q.box,mons:q.box.mons.slice(0,2)}};
  const tiny=await run({...small,context:on.context});
  assert.equal(tiny.result.borrow.baselineStatus,'impossible');assert.equal(tiny.steps[0].title,'比较借位 1/1');
  const manual=await run({...small,loans:[{...guest,owner:'A',key:'G',regionOk:true,usedToday:false,away:false,points:40}]});
  assert.ok(manual.steps.length);assert.ok(manual.steps.every(s=>s===null));
});

test('controller scopes comparison to one generation through cancel, navigation, reload and late replies',async t=>{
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
    const old=await start();old.emit(boundary(2,4));old.emit(verify);
    assert.equal(borrowView(c.progress.value,zh).title,'比较借位 3/4');
    if(action==='cancel')c.cancel();
    if(action==='standard'||action==='deep')request.value.quality=action;
    if(action==='tier')request.value.context.borrowTier=3;
    if(action==='reimport')request.value.revision++;
    if(action==='pagehide')window.dispatchEvent(new Event('pagehide'));
    if(action==='leave'){const next=request.value;request.value=null;request.value=next;}
    assert.ok(jobs.at(-1).stopped,action);assert.equal(c.progress.value,null);
    const fresh=await start();fresh.emit(initial);
    old.emit(boundary(4,4));old.resolve({status:'complete'});await old.result;
    assert.equal(borrowView(c.progress.value,zh).title,'不借方案');
    assert.equal(c.report.value,null);
    fresh.resolve({status:'partial',cached:true});await fresh.result;
    assert.equal(c.progress.value,null);assert.equal(c.report.value.cached,true);
  }
});
