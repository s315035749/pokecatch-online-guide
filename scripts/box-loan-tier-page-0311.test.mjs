import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as vue from 'vue';
import {parse,compileScript} from 'vue/compiler-sfc';
import * as renderer from 'vue/server-renderer';
import {transformSync} from 'esbuild';
import {example,nodeSolver} from './box-underground-example.mjs';
import {compile,trainingComponents} from './training-components.mjs';
import * as cycle from '../docs/.vitepress/theme/utils/useUndergroundLoanCycle.mjs';
import * as dispatch from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import * as box from '../docs/.vitepress/theme/utils/box.mjs';
import * as request from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import * as simulation from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {sideForSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulation.mjs';
import * as opening from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import * as themes from '../docs/.vitepress/theme/utils/undergroundThemes.mjs';

// Compile the page itself. Only locale, clock and visual children are stubs.
// The comparison amounts are synthetic contract examples, never solver expectations.
function component(name,en=false){
  const file=new URL('../docs/.vitepress/theme/components/'+name+'.vue',import.meta.url);
  const {descriptor,errors}=parse(readFileSync(file,'utf8'),{filename:file.pathname});
  assert.deepEqual(errors,[]);
  const ssr=name==='UndergroundBoxResults';
  const {content}=compileScript(descriptor,{id:name,inlineTemplate:ssr,templateOptions:{ssr}});
  const {code}=transformSync(content,{format:'cjs'});
  const t=(zh,english)=>en?english:zh;
  const locale={t,tf:(zh,english,vars)=>t(zh,english).replace(/\{(\w+)\}/g,(_,key)=>vars[key]),pokeName:id=>'P'+id};
  const imports={vue,'vue/server-renderer':renderer,'../utils/undergroundThemes.mjs':themes,
    '../utils/undergroundPublic.mjs':opening,'./UndergroundMine.vue':()=>null,'./UndergroundPublicGoals.vue':()=>null,
    './UndergroundCaveSelect.vue':()=>null,'./UndergroundTypes.vue':()=>null,
    '../utils/i18n':{useLocale:()=>locale},'../utils/domainI18n':{useDomainI18n:()=>({trUgTheme:name=>name})},
    '../utils/undergroundBoxPage.mjs':dispatch,'../utils/box.mjs':box,'../utils/boxTeam/request.mjs':request,
    '../utils/boxTeam/simulation.mjs':{sideForSimulation,useBoxClock:()=>({night:vue.ref(false)})},
    '../utils/undergroundSimulation.mjs':simulation,'../utils/useUndergroundLoanCycle.mjs':cycle,
    './TeamSimulationLink.vue':{props:['request'],render(){return vue.h('i',this.request.team.map(m=>m.id).join('/'));}},
    './PokemonSlot.vue':{props:['variant','id','shiny','badgeText'],render(){return this.variant==='avatar'
      ?vue.h('img',{'data-id':this.id,'data-shiny':String(this.shiny)}):vue.h('i',this.badgeText);}},
    './UndergroundResourceIcon.vue':()=>null,'./UndergroundTripStats.vue':()=>null,'./BoxMoveSettings.vue':()=>null};
  if(ssr){
    const deps=trainingComponents(locale,{'./PokemonSlot.vue':(attrs,ctx)=>vue.h('i',[attrs.name,ctx.slots['card-badge']?.()])});
    imports['./UndergroundTraining.vue']=compile('UndergroundTraining')(key=>deps[key]);
  }
  const mod={exports:{}};
  new Function('module','require',code)(mod,id=>imports[id]);
  return mod.exports.default;
}
function settings(q,saved){
  const events={},scope=vue.effectScope();
  const {form,pickCave}=scope.run(()=>component('UndergroundBoxSettings').setup({...q,saved},{
    emit:(name,value)=>events[name]=value,expose(){}
  }));
  return {form,pickCave,events,stop:()=>scope.stop()};
}

test('opening cards preserve physical bay assignments while editing caves and rewards',async t=>{
  const q=example(32,4);
  const a=settings(q);t.after(()=>a.stop());
  const caves=['flooded','dark','crystal','ancient'];
  for(const i of [2,0,3,1])a.pickCave(i,caves[i]);
  await vue.nextTick();
  assert.deepEqual(a.events.change.target.themes,caves);
  a.pickCave(1,'volcanic');await vue.nextTick();
  assert.deepEqual(a.events.change.target.themes,['flooded','volcanic','crystal','ancient']);
  a.pickCave(1,'');await vue.nextTick();
  assert.equal(a.events.change.target,null);
  assert.deepEqual(a.form.themes,['flooded','','crystal','ancient']);
  a.pickCave(1,'galleries');a.form.goal=opening.goalFromMask(60);await vue.nextTick();
  assert.deepEqual(a.events.change.target.themes,['flooded','galleries','crystal','ancient']);
  assert.deepEqual(a.events.change.context.goal,{stones:[2,3,4],candy:true});
  a.form.goal=opening.goalFromMask(0);await vue.nextTick();
  assert.equal(a.events.change.target,null);
});

test('only open bays count and saved gaps never shift a later cave',async t=>{
  for(const slots of [1,2,3,4]){
    const q=example(32,slots);
    const a=settings(q);t.after(()=>a.stop());
    const caves=['dark','crystal','ancient','galleries'].slice(0,slots);
    for(const i of caves.keys())a.pickCave(i,caves[i]);
    await vue.nextTick();
    assert.deepEqual(a.events.change.target.themes,caves);
    a.pickCave(0,'');await vue.nextTick();
    const b=settings(q,JSON.parse(JSON.stringify(a.events.remember)));t.after(()=>b.stop());
    assert.equal(b.events.change.target,null);
    assert.deepEqual(b.form.themes.slice(0,slots),['',...caves.slice(1)]);
    if(slots>1){
      b.pickCave(0,caves[1]);await vue.nextTick();
      assert.equal(b.events.change.target,null);
    }
    b.pickCave(0,'flooded');await vue.nextTick();
    assert.deepEqual(b.events.change.target.themes,['flooded',...caves.slice(1)]);
  }
});

test('off omits borrowTier, zero is active and restoring a saved selection respects the import',async()=>{
  const q=example(3,1);
  delete q.box.underground;delete q.box.linkTo;
  const old={revision:q.revision,form:{...dispatch.freshDay(q.box),slots:1,highest:50,simulation:true,link:'other',themes:['dark']}};
  const a=settings(q,old);
  const {context}=a.events.change;
  assert.ok(a.events.change.target);assert.ok(!('borrowTier' in context));
  a.form.borrowEnabled=true;
  for(const i of [0,1,2,3,4]){
    a.form.borrowTier=i;await vue.nextTick();
    assert.deepEqual(a.events.change.context,{...context,borrowTier:i});
  }
  const b=settings(q,JSON.parse(JSON.stringify(a.events.remember)));
  assert.equal(b.events.change.context.borrowTier,4);b.form.borrowEnabled=false;await vue.nextTick();
  assert.deepEqual(b.events.change.context,context);
  const c=settings(q,b.events.remember);assert.equal(c.form.borrowEnabled,false);assert.equal(c.form.borrowTier,4);
  const d=settings({...q,revision:15},a.events.remember);assert.equal(d.form.borrowEnabled,false);
  for(const x of [a,b,c,d])x.stop();
});

test('a guest can complete two owned groups but cannot replace two members or bypass missing settings',async()=>{
  for(const count of [1,2,3]){
    const q=example(count,1);
    if(count===3)q.box.mons[2]={...q.box.mons[0]};
    const a=settings(q);a.form.themes[0]='dark';await vue.nextTick();
    assert.equal(a.events.change.target,null);
    a.form.borrowEnabled=true;await vue.nextTick();
    assert.equal(!!a.events.change.target,count>=2);
    a.form.themes[0]='';await vue.nextTick();assert.equal(a.events.change.target,null);
    a.stop();
  }
  const q=example(2,1);q.box.mons[1]={...q.box.mons[0]};
  const same=settings(q);same.form.themes[0]='dark';same.form.borrowEnabled=true;await vue.nextTick();
  assert.equal(same.events.change.target,null);same.stop();
});

test('a split link cannot offer a guest to complete a pair, and still allows owned trios',async()=>{
  for(const region of ['sinnoh','kanto','johto',null])for(const size of [2,3]){
    const q=example(size,1);q.box.linkTo=region;
    q.box.mons.forEach(m=>m.away=region==='sinnoh');
    const a=settings(q);a.form.themes[0]='dark';a.form.borrowEnabled=true;await vue.nextTick();
    const blocked=region==='sinnoh'||region==='kanto';
    assert.equal(!!a.events.change.target,!blocked||size===3);
    assert.equal(a.events.change.context.borrowTier,blocked?undefined:0);a.stop();
  }
  const q=example(3,1);delete q.box.linkTo;q.box.mons[0].away=true;
  const a=settings(q);Object.assign(a.form,{themes:['dark'],borrowEnabled:true,borrowTier:4,link:'sinnoh'});
  await vue.nextTick();assert.equal(a.events.change.target,null);assert.equal(a.events.change.context.borrowTier,undefined);
  a.form.link='other';await vue.nextTick();assert.ok(a.events.change.target);assert.equal(a.events.change.context.borrowTier,4);
  a.stop();
});

const offer={owner:'X',key:'g',id:72481,rank:5,level:100,shiny:true,points:80,up:{},h:'',ban:[],
  regionOk:true,usedToday:false,away:false};
function fixture(){
  const q=example(3,1);q.revision=1;
  [212,72481,445].forEach((id,i)=>Object.assign(q.box.mons[i],{id,shiny:false}));
  q.box.underground.assignments={drafts:[[]],road:[1],raid:[1]};
  const trip={slot:0,wave:0,start:0,end:20,claim:21,theme:'dark',fromFloor:1,meanFloor:25,trials:100,changes:[],
    order:['1:0','loan:1:X:g','1:2'],loan:offer,loanShinyBonus:10,eq:24,shards:15,geodeEq:9};
  const income={trips:[trip],eq:24,shards:15,geodeEq:9,count:1,visits:1,minutes:21,returns:[21]};
  const borrow={tier:4,bonus:.15,income:{used:1},easy:{used:1}};
  const report={revision:1,seeds:{verify:23001},income,easy:structuredClone(income),borrow};
  return {...q,night:false,borrowTier:4,target:{maxTrips:8,themes:['dark']},report};
}
const render=(q,plan='income',en=false)=>renderer.renderToString(vue.createSSRApp(component('UndergroundBoxResults',en),{...q,plan}));

test('show only the selected guest, sprite and color without redundant summaries',async()=>{
  const q=fixture(),zh=await render(q),en=await render(q,'easy',true);
  for(const [html,label,color] of [[zh,'建议借','异色'],[en,'Borrow','Shiny']]){
    const advice=html.match(/data-ug="borrow-result"[^>]*>(.*?)<\/div><!--\]--><\/div>/s)?.[1];
    assert.ok(advice?.includes(label));assert.match(advice,/data-id="72481" data-shiny="true"/);
    assert.ok(advice.includes('P72481')&&advice.includes(color));
    assert.doesNotMatch(advice,/<p|<small|<details|%/);
    assert.doesNotMatch(html,/data-delta|ug-day|ug-gap|ug-instructions|ug-note|ug-schedule|ug-loan-rules/);
  }
  assert.match(en,/212\/72481\/445/);
  assert.doesNotMatch(en,/data-member="1"|daycare-pickup|Check the raid/);
  const trip=q.report.income.trips[0];
  const replay=simulation.boxTripRequest(q.box,trip,{night:false,seed:23001});
  const {request:result}=teamSimulation({version:1,request:replay});
  assert.deepEqual(result.team.map(x=>[x.id,x.shinyBonus]),[[212,0],[72481,10],[445,0]]);
  assert.deepEqual(result.team.map(x=>x.source),[undefined,'loan',undefined]);
  assert.ok(result.team.every(x=>!['index','uid','owner','key','loanKey','points','eliteGuest'].some(k=>k in x)));
});

test('ten independent loans of the same form share one icon and an explicit quantity',async()=>{
  const q=fixture(), plan=q.report.income;
  const source=plan.trips[0];
  plan.trips=Array.from({length:10},(_,i)=>({...source,order:['1:0','loan:1:friend'+i+':uid'+i,'1:2'],loan:{...source.loan,owner:'friend'+i,key:'uid'+i}}));
  const ten=await render(q);
  assert.equal(ten.split('class="ug-borrow-member"').length-1,1);
  assert.match(ten,/×10/);
  plan.trips[0].protected=true;
  plan.trips[1].loan.shiny=false;
  const mixed=await render(q);
  assert.equal(mixed.split('class="ug-borrow-member"').length-1,2);
  assert.match(mixed,/×8/);
});

test('new and reserved loans stay distinct with no fallback or comparison controls',async()=>{
  const q=fixture(),{borrow,income,easy}=q.report;
  const absent=await render(q);assert.match(absent,/建议借/);assert.doesNotMatch(absent,/ug-fallback/);assert.doesNotMatch(absent,/NaN|比不借/);
  for(const plan of [income,easy])plan.trips[0].protected=true;
  borrow.income=borrow.easy={used:0,held:1};
  const held=await render(q);assert.match(held,/已借/);assert.doesNotMatch(held,/borrow-result|data-delta/);
  assert.doesNotMatch(held,/巴黎时间午夜/);
  assert.doesNotMatch(held,/建议借|不含好友加成/);
  const en=await render(q,'easy',true);
  assert.doesNotMatch(en,/Loan comparison|View no-loan|borrow-result/);
  assert.match(en,/72481/);
  delete q.report.borrow;delete q.borrowTier;
  const off=await render(q);assert.doesNotMatch(off,/未找到更好的借位|建议借|不含好友加成/);
});

test('switching to an owned-only plan drops the other plan’s guest and comparison details',async()=>{
  const q=fixture(),{borrow,easy}=q.report;
  const [trip]=easy.trips;
  delete trip.loan;delete trip.loanShinyBonus;trip.order[1]='1:1';
  borrow.easy={used:0};
  const view=await render(q,'easy');
  assert.doesNotMatch(view,/borrow-result|data-delta/);
  assert.match(view,/data-member="1"/);assert.doesNotMatch(view,/建议借|ug-guest|不借预计全天/);
  delete q.report.borrow;
  const owned=await render(q,'easy');assert.match(owned,/data-member="1"/);
  assert.doesNotMatch(owned,/没有借位对照数据|查看不借方案|返回借位方案|ug-fallback/);
});

test('a real guest trip stays replayable with borrowing off even if only two members are owned',async t=>{
  const solver=nodeSolver();t.after(()=>solver.close());
  const q=example(2,1);q.target.starts=[1];q.box.underground.best=1;
  const first=await solver.start({...q,loans:[offer]}).result;
  assert.equal(first.income.count,1);
  const prefix=dispatch.commitWave(first.income,q.target.themes,q.revision,0,null,{night:false,seed:first.seeds.verify});
  assert.equal(prefix.trips[0].loan.id,offer.id);
  const resume=dispatch.afterVisit(prefix,[0],Math.ceil(prefix.trips[0].end));
  const guard=settings(q);guard.form.themes[0]='dark';guard.form.resume=resume;await vue.nextTick();
  const change=JSON.parse(JSON.stringify(guard.events.change));guard.stop();
  assert.ok(!('borrowTier' in change.context));
  assert.ok(change.target,'resume should preserve the dispatched guest when new borrowing is off');
  const result=await solver.start({...q,...change}).result;
  assert.equal(result.borrowing.held,1);
  assert.equal(result.income.count,1);assert.ok(result.income.trips[0].protected);
  const view=await render({...q,...change,resume,report:result});
  assert.match(view,/已借/);assert.doesNotMatch(view,/建议借|不含好友加成|先收队/);
  assert.match(view,/本次未排出新队伍/);
  const waiting=await render({...q,...change,resume:prefix,report:result},'income',true);
  assert.match(waiting,/Collect first/);
});
