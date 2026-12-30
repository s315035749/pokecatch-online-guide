import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {transformSync} from 'esbuild';
import * as vue from 'vue';
import {parse,compileScript} from 'vue/compiler-sfc';
import {example} from './box-underground-example.mjs';
import {boxKey} from '../docs/.vitepress/theme/utils/box.mjs';
import {readSetting,saveSetting} from '../docs/.vitepress/theme/utils/boxTeam/session.js';
import {playKey,dispatch,refreshChoices,sentCount} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import {allocator} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import {tierBonus} from '../docs/.vitepress/theme/utils/undergroundBoxBorrow.mjs';
import {fixture as loanFixture,messages} from './underground-loan-fixture.mjs';
import {createLoanCycle} from '../docs/.vitepress/theme/utils/undergroundLoanCycle.mjs';
import {anchor,continuation,originalKey} from '../docs/.vitepress/theme/utils/undergroundReplay.mjs';
import {currentWave,playRequest} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';

// Run the actual setup and lifecycle of each component. Selects and events are
// driven directly so a second write can precede delivery of the storage event.
const renderer=vue.createRenderer({
  createElement:()=>({focus(){}}),insert(){},remove(){},patchProp(){},parentNode(){},nextSibling(){}
});
function component(name){
  const src=new URL('../docs/.vitepress/theme/components/'+name+'.vue',import.meta.url);
  const {descriptor}=parse(readFileSync(src,'utf8'),{filename:src.pathname});
  const {content}=compileScript(descriptor,{id:name});
  const mod={exports:{}},require=createRequire(src);
  const deps={vue,'../utils/i18n':{useLocale:()=>({t:zh=>zh})},'../utils/domainI18n':{useDomainI18n:()=>({})}};
  new Function('module','require',transformSync(content,{format:'cjs'}).code)(mod,k=>deps[k]??(k.endsWith('.vue')?{}:require(k)));
  return {...mod.exports.default,render(){return vue.h('section',{ref:'root'});}};
}
const Planner=component('UndergroundBoxPlanner'),Visit=component('UndergroundVisit');
const settings='pokecatch-guide:box-settings';
function fixture(){
  const q=example(30,4);
  q.mode='underground';
  q.context={simulation:true,snapshot:'new-day',goal:{stones:[0,1,2,3,4],candy:true}};
  Object.assign(q.target,{slots:4,maxTrips:10,starts:[1]});
  delete q.windowMinutes;
  return q;
}
const trip=(slot,i=slot,bays=fixture().target.themes)=>({slot,theme:bays[slot],order:[0,1,2].map(j=>'12:'+(3*i+j)),
  fromFloor:1,bans:[[],[],[]],minutes:10,eq:20});

function pages(t,{delay=false,legacy,q=fixture()}={}){
  const entries=new Map([[boxKey,JSON.stringify({...q.box,importId:q.revision})]]);
  if(legacy)entries.set(settings,JSON.stringify({scope:JSON.stringify(['plans-1','old',q.revision]),fields:{[playKey]:legacy}}));
  const tabs=[],queue=[],apps=[];
  const saved=()=>JSON.parse(entries.get(settings)).fields[playKey];
  const flush=()=>{while(queue.length)queue.shift()();};
  function mount(tab,component,props){
    globalThis.window=tab;
    const app=renderer.createApp(component,props);
    apps.push([tab,app]);
    app.mount({});
    return app._instance.setupState;
  }
  function open(){
    const tab=new EventTarget();
    tab.localStorage={getItem:k=>entries.get(k)??null,setItem(key,value){
      const oldValue=entries.get(key)??null;
      entries.set(key,value);
      if(value===oldValue)return;
      for(const other of tabs)if(other!==tab)queue.push(()=>{
        const prev=globalThis.window;
        globalThis.window=other;
        try{other.dispatchEvent(Object.assign(new Event('storage'),{key,oldValue,newValue:value}));}
        finally{globalThis.window=prev;}
      });
      if(!delay)flush();
    }};
    tabs.push(tab);
    const planner=mount(tab,Planner,{source:'box'});
    planner.query=q;
    const use=()=>{globalThis.window=tab;return planner;};
    return {use,visit:()=>mount(tab,Visit,{input:q,log:planner.log,issue:planner.issue,onStore:value=>use().store(value)})};
  }
  t.after(()=>{
    for(const [tab,app] of apps){globalThis.window=tab;app.unmount();}
    delete globalThis.window;
  });
  return {q,open,saved,flush};
}

for(const delay of [false,true]){
  test('stale first dispatch cannot replace two teams with one, delayed notification = '+delay,t=>{
    const {q,open,saved,flush}=pages(t,{delay});
    const a=open(),b=open(),first=a.use().request(q),other=b.use().request(q);
    assert.equal(first.resume.now,0);
    a.use().record(first,[trip(0),trip(1)]);
    const both=saved();
    assert.equal(sentCount(both),2);
    if(!delay)assert.equal(b.use().request(q).target,null);
    b.use().record(other,[trip(0)]);
    assert.deepEqual(saved(),both);
    assert.equal(b.use().issue,'STALE_DISPATCH');
    flush();
    assert.equal(b.use().request(q).target,null);
    const c=open();
    assert.equal(c.use().request(q).target,null);
    c.visit().pick(0,'meteor');
    c.visit().pick(1,'lush');
    c.use().record(q);
    const resumed=c.use().request(q);
    assert.deepEqual(resumed.resume.trips.map(x=>x.order),[trip(0).order,trip(1).order]);
    assert.throws(()=>dispatch(resumed,c.use().log,[trip(1,1,resumed.target.themes)]),/REUSED_TODAY/);
    flush();
    assert.ok(!c.use().issue);
  });
  test('old cave selection cannot roll back the next dispatch, delayed notification = '+delay,t=>{
    const {q,open,saved,flush}=pages(t,{delay});
    const a=open();
    a.use().record(a.use().request(q),[trip(0)]);
    const b=open(),old=b.visit();
    a.visit().pick(0,'meteor');
    a.use().record(q);
    a.use().record(a.use().request(q),[trip(1)]);
    const second=saved();
    assert.equal(second.history.length,2);
    old.pick(0,'meteor');
    assert.deepEqual(saved(),second);
    assert.equal(b.use().issue,'STALE_DISPATCH');
    flush();
    const c=open();
    assert.equal(c.use().request(q).target,null);
    c.visit().pick(1,'lush');
    c.use().record(q);
    assert.equal(c.use().request(q).resume.trips.length,2);
    assert.equal(saved().minute,20);
  });
}

test('collection and explicit reset cannot overwrite another page, even without a notification',t=>{
  const {q,open,saved,flush}=pages(t,{delay:true});
  const a=open();
  a.use().record(q,[trip(0)]);
  a.visit().pick(0,'meteor');
  const collecting=open(),clearing=open();
  a.use().record(q);
  const collected=saved();
  a.use().record(q);
  assert.deepEqual(saved(),collected);
  a.use().record(a.use().request(q),[trip(1)]);
  const advanced=saved();
  collecting.use().record(q);
  clearing.use().store(null);
  assert.equal(collecting.use().issue,'STALE_DISPATCH');
  assert.equal(clearing.use().issue,'STALE_DISPATCH');
  assert.deepEqual(saved(),advanced);
  const old=open().visit();
  a.use().store(null);
  old.pick(1,'lush');
  flush();
  assert.equal(saved(),null);
  assert.ok(!a.use().issue);
  assert.equal(open().use().request(q).resume.trips.length,0);
});

test('other preferences and late events do not invalidate the author or another mode',t=>{
  const {q,open,saved,flush}=pages(t,{delay:true});
  const a=open(),b=open();
  b.use();
  saveSetting('candy/boxSelection','water');
  a.use().record(q,[trip(0)]);
  a.use().record(q,[trip(1)]);
  flush();
  assert.deepEqual(saved().history[0].trips.map(tr=>tr.slot),[0]);
  assert.ok(!a.use().issue);
  assert.equal(b.use().issue,'STALE_DISPATCH');
  saveSetting('underground/priority','stones');
  flush();
  assert.ok(!a.use().issue);
  open();
  assert.equal(readSetting('candy/boxSelection'),'water');
  assert.equal(readSetting('underground/priority'),'stones');
  assert.equal(sentCount(saved()),1);
});

test('the first edit compares the original legacy log before migrating relative offsets',t=>{
  const pending=dispatch(fixture(),null,[trip(0)],480);
  const legacy=JSON.parse(JSON.stringify({...pending,expires:1}));
  const {q,open,saved}=pages(t,{legacy});
  const a=open();
  assert.deepEqual(saved(),legacy);
  assert.equal(a.use().log.minute,0);
  a.visit().pick(0,'meteor');
  a.use().record(q);
  assert.equal(saved().minute,10);
  const next=open().use().request(q);
  assert.equal(next.resume.now,10);
  assert.deepEqual(next.resume.trips[0].order,trip(0).order);
  assert.equal(next.target.themes[0],'meteor');
});

test('reopening each wave keeps 4+4+2 independent loans of the same template and 20 owned locks',t=>{
  const {q,open,saved}=pages(t);
  q.context.borrowTier=4;
  for(const size of [4,4,2]){
    const page=open(),input=page.use().request(q),held=input.resume.trips,allocate=allocator(held);
    const trips=Array.from({length:size},(_,i)=>{
      const row=trip(i,i+held.length,input.target.themes);
      const loan={...allocate(),id:6,level:100,rank:5,shiny:false,up:{},h:'',ban:[],points:0,regionOk:true,usedToday:false,away:false};
      return {...row,loan,order:[...row.order.slice(0,2),'loan:12:'+loan.owner+':'+loan.key],borrowTier:4,fb:tierBonus[4]};
    });
    page.use().record(input,trips);
    const resume=open();
    assert.equal(resume.use().request(q).target,null);
    if(sentCount(saved())<10){
      const choices=refreshChoices(saved());
      for(let i=0;i<size;i++)resume.visit().pick(i,choices.pop());
    }
    resume.use().record(q);
    assert.equal(saved().pending,false);
  }
  const log=saved(),all=log.history.flatMap(w=>w.trips);
  assert.deepEqual(log.history.map(w=>w.trips.length),[4,4,2]);
  assert.equal(new Set(all.map(t=>t.loan.owner)).size,10);
  assert.equal(new Set(all.flatMap(t=>t.order)).size,30);
  assert.equal(log.minute,30);
  assert.equal(open().use().request(q).target,null);
});

test('a delayed writer cannot replace an actual swap, and a reopened planner follows its original graph',async t=>{
  const {base,report,first}=loanFixture();
  const {open,saved}=pages(t,{delay:true,q:base});
  const a=open(),b=open(),input=a.use().request(base),pin=anchor(input,null,'income');
  assert.equal(a.use().loanCount,0);
  a.use().loanCount=5;
  assert.deepEqual(a.use().request(base),input);
  const cycle=createLoanCycle({workerFactory:messages()});
  t.after(cycle.dispose);
  const options=await cycle.prepare({box:base.box,night:false,report,trips:first,count:5,workerLimit:1});
  const alternate=options[0].filter(t=>t.swap)[3];
  const actual=currentWave({trips:[first[0],alternate]},0);
  a.use().record(input,actual,pin);
  const record=saved();
  b.use().record(input,currentWave({trips:first},0),pin);
  assert.equal(b.use().issue,'STALE_DISPATCH');
  assert.deepEqual(saved(),record);
  const c=open();
  assert.equal(c.use().loanCount,5);
  c.visit().pick(0,'meteor');
  c.visit().pick(1,'lush');
  c.use().record(base);
  const log=open().use().log;
  assert.equal(log.history[0].trips[0].loan.id,alternate.loan.id);
  assert.equal(originalKey(base,log),pin.key);
  const resumed=playRequest(base,log);
  assert.equal(continuation(structuredClone(report),log,resumed,{actionsOnly:true}).income.trips[0].theme,'lush');
});
