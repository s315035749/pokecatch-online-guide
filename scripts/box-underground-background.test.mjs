import test from 'node:test';
import assert from 'node:assert/strict';
import {createRenderer,nextTick,ref} from 'vue';
import {sample} from './box-team-fixtures.mjs';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {useBoxRecommendations} from '../docs/.vitepress/theme/utils/boxTeam/useBoxRecommendations.js';
import {createRecommendationClient} from '../docs/.vitepress/theme/utils/boxTeam/recommendationClient.mjs';
import {caveTypes,caveNames} from '../docs/.vitepress/theme/utils/undergroundThemes.mjs';
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(t,loading){
  globalThis.window=new EventTarget();
  const jobs=[],apps=new Set();
  const renderer=createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}});
  t.after(()=>{for(const app of apps)app.unmount();delete globalThis.window;});
  const load=async()=>{
    await loading;
    return ()=>({start(input,emit,limit){
      const task=Promise.withResolvers();
      const job={...task,input,emit,limit};jobs.push(job);
      return {result:task.promise,cancel(){job.cancelled=true;}};
    },dispose(){jobs.at(-1).disposed=true;}});
  };
  const q={...sample('underground'),quality:'deep',context:{borrowTier:0,simulation:true}};
  async function mount(input=q){
    const request=ref(null);
    let run;
    const app=renderer.createApp({setup(){run=useBoxRecommendations(request,load,'underground');return ()=>null;}});
    apps.add(app);app.mount({});
    request.value={...input,target:null};await nextTick();
    request.value=structuredClone(input);await nextTick();
    return {...run,request,leave(){apps.delete(app);app.unmount();}};
  }
  return {mount,jobs,q};
}

test('all six cave labels follow the current simulator including Fairy and Togekiss',()=>{
  assert.deepEqual(Object.keys(caveNames),Object.keys(caveTypes));
  assert.deepEqual(caveTypes.ancient,['dragon','fighting','fairy']);
  const cave=targets.underground.themes.find(t=>t.key==='ancient');
  assert.equal(cave.wild.length,53);assert.equal(cave.guard.length,6);assert.ok(cave.guard.includes(468));
});

test('rejoin the same loan comparison, finish away, restore and release the owner',async t=>{
  const {mount,jobs,q}=setup(t);
  const a=await mount();a.workerLimit.value=8;
  const result=a.generate(8);await tick();
  jobs[0].emit({phase:'borrow',done:1,total:5});a.leave();
  jobs[0].emit({phase:'verify',done:42,total:100});
  const b=await mount();assert.equal(b.workerLimit.value,8);
  assert.equal(b.progress.value.done,42);assert.equal(b.progress.value.comparison.done,1);
  await b.generate(1);assert.equal(jobs.length,1);
  b.request.value=null;await nextTick();b.request.value=q;await nextTick();
  assert.equal(b.progress.value.done,42);b.leave();assert.ok(!jobs[0].cancelled);
  jobs[0].resolve({status:'partial',revision:7});await result;
  assert.equal(jobs[0].disposed,true);
  const c=await mount();assert.equal(c.restored.value,true);assert.equal(c.report.value.status,'partial');
  assert.equal(c.progress.value,null);assert.equal(jobs.length,1);
});

test('cancel, settings changes, import, clear and pagehide reject late results',async t=>{
  const {mount,jobs,q}=setup(t);
  for(const action of ['cancel','duplicate','tier','quality','night','reimport','storage','clear','pagehide']){
    const a=await mount();const result=a.generate(4);await tick();const job=jobs.at(-1);a.leave();
    if(action==='reimport')window.dispatchEvent(new Event(boxKey));
    else if(action==='pagehide')window.dispatchEvent(new Event('pagehide'));
    else if(action==='storage'||action==='clear')window.dispatchEvent(Object.assign(new Event('storage'),{key:action==='storage'?boxKey:null}));
    else {
      const b=await mount(action==='night'?{...q,night:true}:q);
      if(action==='cancel')b.cancel();
      if(action==='duplicate')b.request.value.target=null;
      if(action==='tier')b.request.value.context.borrowTier=3;
      if(action==='quality')b.request.value.quality='quick';
      await nextTick();b.leave();
    }
    assert.ok(job.cancelled,action);
    job.emit({phase:'verify'});job.resolve({status:'complete',revision:7});await result;
    const fresh=await mount();assert.equal(fresh.progress.value,null);assert.equal(fresh.report.value,null);fresh.leave();
  }
});

test('Box changes during a detached module load never start the stale request',async t=>{
  const waiting=Promise.withResolvers();const {mount,jobs}=setup(t,waiting.promise);
  const a=await mount();const pending=a.generate(4);a.leave();
  window.dispatchEvent(new Event(boxKey));waiting.resolve();await pending;
  assert.equal(jobs.length,0);
});

test('a hidden tab keeps the Underground limit on initial start and visibility changes only for this mode',()=>{
  const messages=[],page=Object.assign(new EventTarget(),{hidden:true});
  const client=createRecommendationClient({page,workerFactory:()=>({terminate(){},postMessage(m){messages.push(m);}})});
  for(const limit of ['auto',1,4,8]){
    client.start(sample('underground'),undefined,limit);
    page.hidden=false;page.dispatchEvent(new Event('visibilitychange'));
    page.hidden=true;page.dispatchEvent(new Event('visibilitychange'));
    assert.equal(messages.length,1);assert.equal(messages[0].limit,limit);assert.equal(messages.pop().hidden,false);
  }
  client.start(sample('candy'));assert.equal(messages.pop().hidden,true);
  page.hidden=false;page.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(messages.pop(),{type:'visibility',hidden:false});client.dispose();
});
