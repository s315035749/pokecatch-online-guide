import test from 'node:test';
import assert from 'node:assert/strict';
import {createRenderer,ref,isProxy} from 'vue';
import {useBoxRecommendations} from '../docs/.vitepress/theme/utils/boxTeam/useBoxRecommendations.js';
import {sample} from './box-team-fixtures.mjs';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {boxRevision,readSetting,saveSetting,storageWarning} from '../docs/.vitepress/theme/utils/boxTeam/session.js';

function mount(t,defer){
  const request=ref(null),jobs=[];
  const counts={loads:0,instances:0,disposed:0};
  const load=async mode=>{
    counts.loads++;
    await defer?.();
    return ()=>{
      counts.instances++;
      return {
        start(input,progress){
          assert.equal(mode,input.mode);
          assert.equal(isProxy(input),false);
          assert.equal(isProxy(input.box.mons[0]),false);
          const {promise,resolve,reject}=Promise.withResolvers();
          const job={input,progress,resolve,reject,cancelled:false};
          jobs.push(job);
          progress({phase:'pilot'});
          return {result:promise,cancel:()=>{job.cancelled=true;}};
        },
        dispose(){counts.disposed++;}
      };
    };
  };
  globalThis.window=new EventTarget();
  const renderer=createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}});
  let control,unmounted=false;
  const app=renderer.createApp({setup(){
    control=useBoxRecommendations(request,load);
    return ()=>null;
  }});
  app.mount({});
  const unmount=()=>{if(!unmounted)app.unmount();unmounted=true;};
  t.after(()=>{unmount();delete globalThis.window;});
  return {request,jobs,counts,unmount,...control};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('reload keeps the import identity and settings, replacing it invalidates both',t=>{
  const values=new Map([[boxKey,JSON.stringify(sample('candy').box)]]);
  function open(){
    globalThis.window=Object.assign(new EventTarget(),{localStorage:{
      getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)
    }});
  }
  t.after(()=>{delete globalThis.window;});
  open();
  const rev=boxRevision();
  saveSetting('candy/boxSelection',{revision:rev,theme:'water'});
  open();
  assert.equal(boxRevision(),rev);
  assert.deepEqual(readSetting('candy/boxSelection'),{revision:rev,theme:'water'});
  values.set(boxKey,JSON.stringify({...sample('candy').box,importId:42}));
  open();
  assert.equal(boxRevision(),42);
  assert.equal(readSetting('candy/boxSelection'),undefined);
});

test('a denied database keeps completed reports in memory and shows a warning',async t=>{
  const c=mount(t),q=sample('elite');
  window.localStorage={getItem:key=>key===boxKey?JSON.stringify(q.box):null};
  Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('denied','SecurityError');}});
  q.revision=boxRevision();
  c.request.value=q;
  const task=c.generate();
  await tick();
  const out={revision:q.revision,status:'complete',plans:[]};
  c.jobs[0].resolve(out);
  await task;
  assert.equal(storageWarning().value,true);
  c.request.value=null;
  c.request.value=q;
  assert.equal(c.report.value,out);
  assert.equal(c.restored.value,true);
});

test('a slow IndexedDB write does not hold a finished recommendation on the progress bar',async t=>{
  const c=mount(t),q=sample('elite');
  window.localStorage={getItem:key=>key===boxKey?JSON.stringify(q.box):null};
  const writes=[];
  window.indexedDB={open(){
    const request={result:{transaction(store,mode){
      const read={};
      const tx={objectStore:()=>({get:()=>read,put(value){writes.push({value,tx});}})};
      queueMicrotask(()=>{read.onsuccess();if(mode==='readonly')tx.oncomplete();});
      return tx;
    }}};
    queueMicrotask(()=>request.onsuccess());
    return request;
  }};
  q.revision=boxRevision();
  c.request.value=q;
  const run=c.generate();
  await tick();
  const job=c.jobs[0],result={revision:q.revision,status:'complete',plans:[]};
  job.progress({phase:'verify',done:70700,total:70700});
  job.resolve(result);
  await tick();
  assert.equal(writes.length,1);
  assert.equal(c.progress.value,null);
  assert.equal(c.report.value,result);
  c.request.value=null;
  c.request.value=q;
  assert.equal(c.report.value,result);
  assert.equal(c.restored.value,true);
  c.request.value.target.id=151;
  writes[0].tx.oncomplete();
  await run;
  assert.equal(c.report.value,null);
});

test('restore only finished reports with the exact same settings and Box',async t=>{
  const c=mount(t);
  const q={...sample('underground'),revision:boxRevision(),quality:'deep'};
  c.request.value=q;
  const run=c.generate();
  await tick();
  const out={status:'partial',income:{count:3}};
  c.jobs[0].resolve(out);
  await run;
  const finished=c.report.value;
  assert.equal(finished.undergroundSteps.status,'done');
  assert.deepEqual(finished,{...out,undergroundSteps:c.steps.value});
  c.request.value=null;
  for(const change of [{quality:'quick'},{night:!q.night},{context:{simulation:true}},
    {target:{...q.target,themes:['dark']}},{revision:q.revision+1}]){
    c.request.value={...q,...change};
    assert.equal(c.report.value,null);
  }
  c.request.value=structuredClone(q);
  assert.equal(c.report.value,finished);
  assert.equal(c.steps.value,finished.undergroundSteps);
  assert.equal(c.restored.value,true);
  assert.equal(c.jobs.length,1);
  c.request.value=null;
  saveSetting('underground/form',{revision:q.revision});
  window.dispatchEvent(new Event(boxKey));
  assert.equal(readSetting('underground/form'),undefined);
  assert.equal(boxRevision(),q.revision+1);
  c.request.value=q;
  assert.equal(c.report.value,null);
});

test('Elite restores only the chosen ownership mode, loan assumptions and progress',async t=>{
  const c=mount(t),q={...sample('elite'),revision:boxRevision(),quality:'quick'};
  const own={simulation:true,linkTo:null,eliteRoster:'own',eliteTeamCount:1};
  const guest={...own,eliteRoster:'guest',eliteGuest:{rank:5,bonus:14,taste:true}};
  const reports=[];
  for(const context of [own,guest]){
    c.request.value={...q,context};
    assert.equal(c.report.value,null);
    const run=c.generate();
    await tick();
    const out={status:'complete',revision:q.revision,plans:[]};
    c.jobs.at(-1).resolve(out);
    await run;
    reports.push(out);
  }
  for(const eliteTeamCount of [5,10]){
    c.request.value={...q,context:{...guest,eliteTeamCount}};
    assert.equal(c.report.value,null);
  }
  for(const changed of [{bonus:20},{rank:4},{taste:false}]){
    c.request.value={...q,context:{...guest,eliteGuest:{...guest.eliteGuest,...changed}}};
    assert.equal(c.report.value,null);
  }
  c.request.value={...q,context:{...guest,eliteBest:5}};
  assert.equal(c.report.value,null);
  for(const [i,context] of [own,guest].entries()){
    c.request.value={...q,context};
    assert.equal(c.report.value,reports[i]);
    assert.equal(c.restored.value,true);
  }
  assert.equal(c.jobs.length,2);
});

test('a new import in another tab invalidates even while all panels are closed',async t=>{
  const c=mount(t);
  const q=sample('bloc');
  c.request.value=q;
  const task=c.generate();
  await tick();
  c.jobs[0].resolve({status:'complete'});
  await task;
  c.request.value=null;
  window.dispatchEvent(Object.assign(new Event('storage'),{key:'other'}));
  c.request.value=q;
  assert.equal(c.restored.value,true);
  c.request.value=null;
  window.dispatchEvent(Object.assign(new Event('storage'),{key:boxKey}));
  c.request.value=q;
  assert.equal(c.report.value,null);
});

test('only the explicit action loads a solver and a cancelled import cannot start a job',async t=>{
  const pending=Promise.withResolvers();
  const c=mount(t,()=>pending.promise);
  await c.generate();
  c.request.value={...sample('elite'),target:null};
  await c.generate();
  c.request.value=sample('elite');
  assert.equal(c.counts.loads,0);
  const first=c.generate();
  c.request.value.target.id=151;
  pending.resolve();
  await first;
  assert.equal(c.counts.instances,0);
  assert.equal(c.progress.value,null);
});

test('fresh plain snapshots and the same solver across repeats and upgrades',async t=>{
  const c=mount(t);
  c.request.value=sample('elite');
  for(const quality of ['quick','quick','standard','deep']){
    c.request.value.quality=quality;
    const task=c.generate();
    await tick();
    const job=c.jobs.at(-1);
    assert.equal(job.input.quality,quality);
    job.input.box.mons[0].level=1;
    assert.equal(c.request.value.box.mons[0].level,100);
    const out={status:'complete',plans:[{selected:{wins:0}}],outcome:'zero-wins'};
    job.resolve(out);
    await task;
    c.request.value.target={...c.request.value.target};
    assert.equal(c.report.value,out);
  }
  assert.equal(c.counts.instances,1);
  c.request.value.context.eliteBest=1;
  assert.equal(c.report.value,null);
  c.request.value.revision++;
  assert.equal(c.counts.disposed,1);
});

test('stale completion, progress and errors cannot cross scene or import boundaries',async t=>{
  const c=mount(t);
  for(const action of ['cancel','target','night','context','quality','mode','revision','clear','public','pagehide','unmount']){
    c.request.value=sample('candy');
    const old=c.generate();
    await tick();
    const job=c.jobs.at(-1);
    switch(action){
      case 'cancel':c.cancel();break;
      case 'target':c.request.value.target.type='grass';break;
      case 'night':c.request.value.night=true;break;
      case 'context':c.request.value.context.unlocked=false;break;
      case 'quality':c.request.value.quality='deep';break;
      case 'mode':c.request.value=sample('bloc');break;
      case 'revision':c.request.value.revision++;break;
      case 'public':case 'clear':c.request.value=null;break;
      case 'pagehide':window.dispatchEvent(new Event('pagehide'));break;
      case 'unmount':c.unmount();break;
    }
    assert.ok(job.cancelled,action);
    if(action==='target'){
      const fresh=c.generate();
      await tick();
      c.jobs.at(-1).resolve({status:'pending',missing:['unlocked']});
      await fresh;
    }
    job.progress({phase:'verify',done:5});
    if(action==='mode')job.reject(Error('obsolete'));
    else job.resolve({status:'complete'});
    await old;
    assert.equal(c.progress.value,null);
    assert.equal(c.report.value?.status,action==='target'?'pending':undefined,action);
  }
  assert.equal(c.counts.disposed,c.counts.instances);
});

test('failed imports and worker errors leave the panel retryable',async t=>{
  let fail=true;
  const c=mount(t,()=>{if(fail)throw Error('offline');});
  c.request.value=sample('underground');
  await c.generate();
  assert.equal(c.report.value.reason,'LOAD_FAILED');
  fail=false;
  const a=c.generate();
  await tick();
  c.jobs[0].reject(Error('worker failed'));
  await a;
  assert.equal(c.report.value.reason,'COMPUTE_FAILED');
  const b=c.generate();
  await tick();
  c.jobs[1].resolve({status:'partial',income:{},easy:{}});
  await b;
  assert.equal(c.report.value.status,'partial');
  assert.equal(c.progress.value,null);
});

test('only elite invalidates old damage-ranked recommendations for the same import and target',async t=>{
  const c=mount(t),q=sample('elite');
  window.localStorage={getItem:key=>key===boxKey?JSON.stringify(q.box):null};
  q.revision=boxRevision();
  const {keepReport}=await import('../docs/.vitepress/theme/utils/boxTeam/session.js');
  for(const mode of ['elite','candy']){
    const input={...sample(mode),revision:q.revision};
    const {box,revision,mode:ignored,...settings}=input;
    const legacy={status:'complete',revision,plans:[]};
    await keepReport(mode,JSON.stringify([revision,settings]),legacy);
    c.request.value=input;
    await tick();
    assert.equal(c.report.value,mode==='elite'?null:legacy);
  }
});
