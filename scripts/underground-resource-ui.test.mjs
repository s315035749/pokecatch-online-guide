import assert from 'node:assert/strict';
import {createRequire,stripTypeScriptTypes} from 'node:module';
import {source,trainingComponents} from './training-components.mjs';
import * as vue from 'vue';
import * as ssr from 'vue/server-renderer';
import test from 'node:test';
import {createPublicRangeService} from '../docs/.vitepress/theme/utils/undergroundPublicRange.mjs';
import * as branches from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import * as publicGoals from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import * as play from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import * as names from '../docs/.vitepress/theme/utils/undergroundNames.mjs';
import * as simulation from '../docs/.vitepress/theme/utils/teamSimulation.mjs';

// Synthetic inputs and in-process Vue templates only. No planner, workers or game data imports from players.
const {nextScreens,screenKey}=branches;
const {scheduleId,tripRequest}=publicGoals;
const require=createRequire(import.meta.url);
const {parse,compileScript,compileStyle}=require('vue/compiler-sfc');
const compiled=new Map();
function compile(name,inlineTemplate=true){
  const key=name+inlineTemplate;
  if(compiled.has(key))return compiled.get(key);
  const filename=name+'.vue';
  const {descriptor,errors}=parse(source(name),{filename});
  assert.deepEqual(errors,[]);
  for(const style of descriptor.styles)if(!style.src){
    const css=compileStyle({source:style.content,filename,id:'data-v-ui',scoped:true});
    assert.deepEqual(css.errors,[]);
  }
  let {content}=compileScript(descriptor,{id:name,inlineTemplate,templateOptions:{ssr:true},genDefaultAs:'Result'});
  if(descriptor.scriptSetup.lang==='ts')content=stripTypeScriptTypes(content);
  const load=new Function('from',content.replace(/^import (.+?) from ['"]([^'"]+)['"];?/gm,
    (_,spec,id)=>'const '+spec.replace(/\s+as\s+/g,':')+'=from('+JSON.stringify(id)+');')+'\nreturn Result;');
  compiled.set(key,load);
  return load;
}
function ui(en){
  const t=(z,e)=>en?e:z;
  const locale={t,isEn:vue.ref(en),tf:(z,e,args)=>t(z,e).replace(/\{(\w+)\}/g,(_,k)=>args[k]),
    pokeName:id=>'Mon '+id,typeName:k=>k};
  const deps={vue,'vue/server-renderer':ssr,vitepress:{withBase:p=>'/guide'+p},
    '../utils/i18n':{useLocale:()=>locale,isMegaPokemon:id=>id>70000},
    '../utils/domainI18n':{useDomainI18n:()=>({trUgTheme:String})},
    '../utils/undergroundPublic.mjs':publicGoals,'../utils/teamSimulation.mjs':simulation,'../utils/undergroundPlay.mjs':play,'../utils/undergroundThemes.mjs':names,
    '../utils/quickDex':{},'../utils/typeColor':{getTypeTextColor:()=>'black'},
    '../utils/sprite':{pokemonSpriteId:id=>id,pokemonSpriteUrl:id=>'normal/'+id,shinySpriteUrl:id=>'shiny/'+id},
    '../../data/pokemon-index.json':{25:{nameZh:'皮卡丘',nameEn:'Pikachu',types:['electric'],typesZh:['电']}},
    '../../data/meta.json':{types:{}},'./UndergroundCaveSelect.vue':()=>null};
  const component=name=>compile(name)(key=>deps[key]);
  deps['./PokemonSlot.vue']=component('PokemonSlot');
  Object.assign(deps,trainingComponents(locale,deps));
  for(const name of ['UndergroundTraining','UndergroundResourceIcon','UndergroundPublicDepth','UndergroundMemberStrip']){
    deps['./'+name+'.vue']=component(name);
  }
  const render=(name,props)=>ssr.renderToString(vue.h(component(name),props));
  // Run the real reactive script in a test-owned effect scope, with no DOM,
  // persisted browser state or worker. The caller supplies the input adapter.
  function setup(name,props,adapters){
    const imports={...deps,vue:{...vue,onMounted(){},onUnmounted(){}},...adapters};
    const page=compile(name,false)(key=>imports[key]??{});
    return page.setup(props,{expose(){},emit(){}});
  }
  const card=(member,borrowed=false)=>render('UndergroundTraining',{member,slotNo:2,borrowed});
  return {render,card,setup};
}

// Two dispatched bays, two retained bays. Only the last trip varies with the draw.
const bays=['volcanic','dark','flooded','ancient'];
const screens=nextScreens(bays,bays.slice(0,2));
const observed=s=>[...s.filter(t=>!bays.includes(t)),...bays.slice(2)];
const draws=[observed(screens[0])];
function fixture(arm='A',mask=56,opening=bays){
  const data={columns:[],members:{},revision:'ui',panels:[],stepMs:60000};
  function action(theme,ord,n){
    const ids=[ord*3+1,ord*3+2,arm==='A'?25:ord*3+3],k=data.columns.length;
    for(const id of ids)data.members[id]={uid:'S:'+id};
    data.panels.push([Array(32).fill(1),Array(32).fill(10+ord)]);
    data.columns.push({theme,ids,guest:arm==='A'?2:null,panel:k,minutes:10+ord,fromFloor:1,floor:230+n,
      shards:12,candy:10+n,geodes:[1,2,3,4,n/10],fit:Array(7).fill(100)});
    return k;
  }
  function plan(offset){
    const nodes={'':{trips:opening.slice(0,2).map((theme,i)=>action(theme,i,offset))}};
    const choices=nextScreens(opening,opening.slice(0,2));
    choices.forEach((s,i)=>nodes[screenKey(s)]={trips:[action(s[0],2,i%2?7:4)]});
    return {id:scheduleId(mask,mask===56?1:0,arm,screenKey(opening),0),branches:{opening,nodes,paths:choices.length},
      waves:[0,0],count:3,missing:7,runs:512,timeSamples:32,minute:0,status:'partial'};
  }
  const day=plan(3),service=createPublicRangeService(data);
  day.easy=plan(2);
  const ticket=service.bind(day);
  return {service,ticket,day,data,read:(extra={})=>service.request({ticket,variant:'income',bays:opening,...extra})};
}

test('public page requests one opening per choice, never quotes draws or accepts stale callbacks',async t=>{
  const {day,data}=fixture(),calls=[];
  const client={
    request(input,resolve){resolve({[input.arm+input.side]:{...day,id:JSON.stringify(input)}});},
    range(row,query,resolve){calls.push({row,query,resolve});},
    stop(){}
  };
  const scope=vue.effectScope();
  t.after(()=>scope.stop());
  const props=vue.reactive({active:true});
  const page=scope.run(()=>ui(false).setup('UndergroundDailyBatches',props,{
    '../../data/underground-public.json':data,
    '../utils/undergroundPublicClient.mjs':{publicClient:()=>client},
    '../utils/undergroundPublic.mjs':{...publicGoals,routes:()=>[]},
    '../utils/undergroundBranches.mjs':branches,
    '../utils/undergroundPublicResponse.mjs':{observedPlan:p=>p}
  }));
  page.bays.value=[...bays];
  await vue.nextTick();
  assert.equal(calls.length,1);
  const frozen={opening:{minutes:{mean:23}}};
  calls[0].resolve(frozen);
  for(const progress of [{refreshes:[]},{visits:[{}],refreshes:[]},{refreshes:[['','','flooded','ancient']]},
    {refreshes:draws},{refreshes:draws,done:true}]){
    page.progress.value=progress;
    await vue.nextTick();
    assert.equal(page.forecast.value,frozen);
    assert.equal(calls.length,1);
  }
  page.progress.value=null;
  page.easy.value=true;
  await vue.nextTick();
  assert.equal(calls.at(-1).query.variant,'easy');
  for(const change of [()=>page.changeArm('C'),()=>page.changeGoal(publicGoals.goalFromMask(56)),
    ()=>page.side.value=1,()=>page.bays.value.reverse()]){
    const previous=calls.at(-1);
    change();
    await vue.nextTick();
    assert.notEqual(calls.at(-1),previous);
    previous.resolve(frozen);
    assert.equal(page.forecast.value,null);
  }
  props.active=false;
  await vue.nextTick();
  const before=calls.length;
  page.progress.value={visits:[{}],refreshes:draws};
  props.active=true;
  await vue.nextTick();
  assert.equal(calls.length,before+1);
  assert.deepEqual(calls.at(-1).query,{bays:bays.toReversed(),variant:'easy',refreshes:[],done:false,compare:false});
  calls.at(-1).resolve(frozen);
  props.active=false;
  await vue.nextTick();
  props.active=true;
  await vue.nextTick();
  assert.equal(page.forecast.value,frozen);
  assert.equal(calls.length,before+1);
  assert.ok(calls.every(({query})=>!query.done && !query.refreshes.length));
});
test('Box replay requests validated actions only and keeps the original report on reload',async t=>{
  const scope=vue.effectScope(),report={dynamic:{}},plans={easy:{count:2,trips:[]}};
  t.after(()=>scope.stop());
  const props=vue.shallowReactive({input:{},log:{replay:{plan:'easy'}}});
  const page=scope.run(()=>ui(true).setup('UndergroundReplay',props,{
    '../utils/boxTeam/session':{findReport:()=>null,storedReport:async()=>report},
    '../utils/undergroundPlay.mjs':{playRequest:()=>props.input},
    '../utils/undergroundReplay.mjs':{originalKey:()=>1,continuation(...args){
      assert.deepEqual(args,[report,props.log,props.input,{actionsOnly:true}]);
      return plans;
    }}
  }));
  await vue.nextTick();
  assert.equal(page.route.value.report,report);
  assert.equal(page.route.value.plans,plans);
});

test('original quote survives partial fill, final wave and completion, including a cold bind',async()=>{
  const {read,service,day}=fixture();
  const start=await read();
  assert.equal(start.paths,28);
  assert.equal(start.opening,start.total);
  for(const refreshes of [[['','','flooded','ancient']],draws]){
    const r=await read({refreshes});
    assert.equal(r.opening,start.total);
    assert.equal(r.collected,2);
    assert.equal(r.left,1);
  }
  const last=await read({refreshes:draws});
  assert.equal(last.remaining.paid.supreme.mean,.4);
  assert.notEqual(last.total.paid.supreme.mean,last.opening.paid.supreme.mean);
  assert.equal(last.opening.loans.mean,3);
  assert.equal((await read({refreshes:draws,done:true})).opening,start.total);
  assert.equal((await read({refreshes:draws,done:true})).left,0);
  const ticket=service.bind(day),cold=await read({ticket,refreshes:draws});
  assert.deepEqual(cold.opening,start.total);
  assert.equal((await read({ticket})).hit,true);
  assert.equal((await read()).status,'unavailable');
});
test('changing card, bays, loan policy or goal cannot inherit a different opening',async()=>{
  const {read,day,service}=fixture();
  const first=await read(),easy=await read({variant:'easy',refreshes:draws});
  assert.notEqual(easy.opening.paid.supreme.mean,first.opening.paid.supreme.mean);
  assert.equal((await read({variant:'easy'})).opening,easy.opening);
  assert.equal((await read({bays:bays.toReversed()})).hit,false);
  assert.equal((await read({bays:['meteor',...bays.slice(1)]})).status,'unavailable');
  const ticket=service.bind({...day,id:scheduleId(32,0,'A',screenKey(bays),0)});
  assert.deepEqual((await read({ticket})).opening.paid.targets.map(t=>t.tier),['candy']);
  const own=await fixture('C',24,['meteor',...bays.slice(1)]).read();
  assert.equal(own.opening.loans.mean,0);
  assert.deepEqual(own.opening.paid.targets.map(t=>t.tier),[4,3]);
});
test('a missing unrelated branch permits the known suffix but never a posterior opening',async()=>{
  const {day,read}=fixture();
  delete day.branches.nodes[screenKey(screens.at(-1))];
  const result=await read({refreshes:draws});
  assert.equal(result.left,1);
  assert.equal(result.opening,undefined);
});
test('only returns before 1440 minutes appear in the opening estimate',async()=>{
  const {data,read}=fixture();
  for(const [,times] of data.panels)times.fill(720);
  const report=await read({refreshes:draws});
  assert.equal(report.total.minutes.mean,1440);
  assert.equal(report.remaining.paid.supreme.mean,0);
  assert.equal(report.remaining.full.supreme.mean,.4);
  assert.ok(Math.abs(report.opening.paid.supreme.mean-.6)<1e-12);
  assert.ok(report.opening.full.supreme.mean>.6);
  const html=await ui(true).render('UndergroundRouteRange',{report:await read(),showDepth:true});
  assert.match(html,/data-opening-mean="4"[^>]*>0\.6</);
  assert.match(html,/data-mean="4"[^>]*>0\.6</);
  assert.doesNotMatch(html,/All remaining returns|data-period="remaining"/);
  assert.match(html,/Only returns within 24 hours count/);
});

test('both result views opt into the new training slot, retaining move and replay controls',()=>{
  for(const name of ['UndergroundDailyBatches','UndergroundBoxResults']){
    compile(name);
    const s=source(name);
    assert.match(s,/<UndergroundTraining [^>]*:member="(?:m|request\.team\[i\])"/);
    assert.match(s,/<TeamSimulationLink/);
    assert.doesNotMatch(s,/回访 \{|平均借|Avg\. \{n\} loans/);
  }
  const results=source('UndergroundBoxResults');
  assert.doesNotMatch(results,/67px|<BoxMoveSettings|ug-training|daycare-pickup|dispatchNotes|m\.notes/);
  assert.match(results,/@container trip \(max-width:410px\)[\s\S]*?\.box-moves\) \{grid-column:1\/-1/);
  assert.match(source('UndergroundTraining'),/:restore="member.restore"/);
  assert.match(source('TrainingCard'),/<TrainingDetails [^>]*>\s*<BoxMoveSettings [^>]*>\s*<slot/);
  for(const name of ['UndergroundDailyBatches','UndergroundBoxResults']){
    assert.match(source(name),/@container trip \(max-width:410px\)[\s\S]*?\.ps-card-top\) \{grid-column:1\/-1/);
  }
  assert.match(source('UndergroundRouteRange'),/@container forecast \(max-width:365px\)/);
  for(const name of ['UndergroundBoxPlanner','UndergroundReplay','UndergroundPublicGoals'])compile(name);
});
test('single opening grid keeps the compact desktop and narrow layouts',()=>{
  const css=source('UndergroundRouteRange').split('<style scoped>')[1];
  assert.match(css,/grid-template-rows:subgrid/);
  assert.match(css,/@container forecast \(min-width:800px\)[\s\S]*?border-inline-start/);
  assert.match(css,/@container forecast \(min-width:218px\) and \(max-width:555px\)[\s\S]*?repeat\(2,minmax\(0,1fr\)\)/);
  assert.doesNotMatch(css,/\.compare/);
  assert.doesNotMatch(css,/overflow:\s*(hidden|clip)|text-overflow|display:\s*none/);
});
for(const en of [false,true]){
  const lang=en?'en':'zh';
  test(lang+' · game geodes for the five reward tiers, candy and shards stay separate',async()=>{
    const {render}=ui(en);
    const html=await render('UndergroundPublicGoals',{goal:publicGoals.goalFromMask(63)});
    const files=['geode-common','geode-uncommon','geode-rare','geode-legendary','geode-mega','rare-candy'];
    assert.deepEqual([...html.matchAll(/underground\/([\w-]+)\.png/g)].map(m=>m[1]),files);
    const daily=source('UndergroundDailyBatches');
    for(const file of [...files,'event-shard'])assert.ok(daily.includes('/underground/'+file+'.png'));
    assert.match(await render('UndergroundResourceIcon',{tier:'eq'}),/event-shard\.png/);
    assert.doesNotMatch(html+daily,/gem-normal/);
  });
  test(lang+' · one compact group per reward, with a shared refresh legend and no repeated plan metrics',async()=>{
    const {render}=ui(en);
    for(const [mask,keys] of [[16,['4']],[32,['candy']],[63,['eq','candy']],[62,['4','3','2','1','candy']]]){
      const report=await fixture('C',mask).read();
      const showDepth=mask!==32;
      const front=(await render('UndergroundRouteRange',{report,showDepth})).split('<details')[0];
      const visible=front.replace(/<[^>]*>/g,' ');
      assert.equal(visible.match(/P10–P90/g).length,1);
      assert.deepEqual([...front.matchAll(/data-reward="(.*?)"/g)].map(m=>m[1]),keys);
      assert.equal(front.match(/data-mean="/g).length,keys.length);
      assert.equal(front.match(/data-range="/g).length,keys.length);
      assert.equal(front.includes('class="metric duration"'),showDepth);
      assert.equal(front.includes('data-ug-depth='),showDepth);
      assert.doesNotMatch(front,/data-period="remaining"|undefined|NaN/);
    }
    const standalone=await render('UndergroundPublicDepth',{depth:{mean:127.25,p10:120,p90:130}});
    assert.match(standalone,en?/Expected avg. floor/:/期望均层/);
    assert.match(standalone,/F127\.3.*P10–P90.*F120\.0–F130\.0/);
    assert.match(await render('UndergroundPublicDepth',{pending:true}),/data-ug-depth="loading"/);
  });
  test(lang+' · both variants retain the same opening through partial fill, cold restore and completion',async()=>{
    const {render}=ui(en);
    const {day,service,read}=fixture();
    const panel=report=>render('UndergroundRouteRange',{report,showDepth:true});
    assert.match(await panel(null),/data-ug-range="loading"/);
    for(const variant of ['income','easy']){
      const ticket=service.bind(day),initial=await read({variant,ticket});
      const first=await panel(initial),[front,details]=first.split('<details');
      assert.match(front,/class="metric duration".*data-period="opening".*>23 (?:分钟|min)</);
      assert.equal(front.match(/data-ug-depth="ready"/g).length,1);
      assert.equal(await panel({...initial,opening:undefined}),first);
      for(const state of [{refreshes:[['','','flooded','ancient']]},{refreshes:draws},{refreshes:draws,done:true}]){
        const report=await read({...state,ticket,variant});
        const [main,raw]=(await panel(report)).split('<details');
        assert.equal(main,front);
        assert.equal(raw.slice(raw.indexOf('class="raw"')),details.slice(details.indexOf('class="raw"')));
        assert.doesNotMatch(main+raw,/remaining|trips? left|剩余|余程|data-period="remaining"|1 条刷新路线|1 refresh path\b/i);
      }
      assert.equal(await panel(await read({ticket:service.bind(day),variant})),first);
      const noDepth=await panel({...initial,opening:{...initial.opening,depth:null}});
      assert.match(noDepth,/data-ug-depth="unavailable"/);
      assert.doesNotMatch(noDepth,/F\d+\.\d|NaN/);
    }
  });
  test(lang+' · values keep tier precision, exchange note and projected minute ceiling',async()=>{
    const {render}=ui(en);
    const report=await fixture('C',56).read();
    const {targets}=report.opening.paid;
    targets[0].n={mean:1.2346,p10:1.0126,p90:1.5554};
    targets[1].n={mean:10.237,p10:10.113,p90:10.444};
    report.opening.minutes.mean=72.01;
    const html=(await render('UndergroundRouteRange',{report,showDepth:true})).split('<details')[0];
    assert.match(html,/data-reward="4".*geode-mega.png.*>1\.235<.*>1\.013–1\.555</);
    assert.match(html,/data-reward="3".*geode-legendary.png.*(?:含折算|incl\. exchange).*?>10\.24<.*>10\.11–10\.44</);
    assert.match(html,en?/>73 min</:/>73 分钟</);
  });
  test(lang+' · only original resources, floor ranges, duration and exchange survive a draw',async()=>{
    const {render}=ui(en);
    const {read}=fixture();
    const report=await read({refreshes:draws});
    const range=r=>render('UndergroundRouteRange',{report:r,showDepth:true});
    const html=await range(report),front=html.split('<details')[0];
    assert.match(front,en?/Opening estimate · 3 trips/:/开局 3 趟/);
    assert.match(front,/data-opening-mean="4"[^>]*>1\.15</);
    assert.match(front,/data-mean="4"[^>]*>1\.15</);
    assert.match(front,/data-range="4"[^>]*data-opening-range="4"[^>]*>1–1\.3</);
    assert.match(front.replace(/<[^>]*>/g,' '),/P10–P90/);
    assert.match(front,/data-ug-depth="ready"[^>]*data-period="opening".*>F234\.8<.*>F234\.3–F235\.3</);
    assert.match(front,en?/23 min/:/23 分钟/);
    assert.match(front,en?/incl\. exchange/:/含折算/);
    assert.deepEqual([...front.matchAll(/data-kind="(.*?)"/g)].map(m=>m[1]),['mega','legendary','candy']);
    assert.match(front,/guide\/underground\/geode-mega.png.*geode-legendary.png/);
    assert.match(front,/rare-candy.png/);
    assert.doesNotMatch(front,/gem-normal|refresh path|刷新路线/);
    assert.match(await range(await read()),en?/28 refresh paths/:/28 条刷新路线/);
    assert.equal(html.split('<details')[1].match(/geode-\w+.png/g).length,5);
    assert.match(html,/event-shard.png/);
    const missing=await range({...report,opening:null});
    assert.doesNotMatch(missing,/data-mean|data-opening-mean|data-ug-depth|<details/);
    assert.match(missing,en?/Range unavailable/:/暂无可靠/);
    const full=await range({...report,count:10,missing:0,left:8});
    assert.match(full,en?/Initial full-day estimate/:/开局全天预估/);
    assert.doesNotMatch(full,/8 trips left|剩余 8 趟/);
    assert.match(await range({status:'unavailable'}),en?/Range unavailable/:/暂无可靠/);
  });
  test(lang+' · exact last dispatch, forms and guest position, missing information and earlier waves',async()=>{
    const {render}=ui(en);
    const input={revision:12,box:{mons:[{id:25,shiny:false},{id:72481,shiny:true},{id:7,shiny:true}]},target:{themes:bays}};
    const previous={theme:'frozen',order:['12:0','12:1','12:2'],slot:0};
    const trip={theme:'meteor',order:['12:1','loan:12:8:guest_9','12:0'],slot:3,loan:{id:9,shiny:true,owner:8,key:'guest_9'}};
    const log={revision:12,replay:{},history:[{trips:[previous]},{trips:[trip],next:bays}]};
    const visit=()=>render('UndergroundVisit',{input,log:JSON.parse(JSON.stringify(log))});
    const html=await visit(),front=html.split('<details')[0];
    assert.match(front,/2\/10/);
    assert.match(front,/rock-meteor.png[\s\S]*shiny\/72481[\s\S]*data-guest="true"[\s\S]*shiny\/9[\s\S]*normal\/25/);
    assert.match(front,en?/aria-label="Mon 9 · Shiny · Guest"/:/aria-label="Mon 9 · 异色 · 借员"/);
    assert.doesNotMatch(front,/自有已锁定|Owned locked|rock-frozen|rock-ancient|training-rank|taste-|training-details|>Mon \d+</);
    assert.match(html,/<details[\s\S]*rock-frozen/);
    assert.match(html,/data-ug="optimize"/);
    assert.match(html,en?/Clear dispatch history/:/清除派遣记录/);
    delete trip.loan;
    delete trip.theme;
    const unknown=(await visit()).split('<details')[0];
    assert.doesNotMatch(unknown,/rock-|data-guest|shiny\/9/);
    assert.match(unknown,en?/Missing from earlier record/:/旧记录缺少信息/);
    log.history.pop();
    log.pending=true;log.draws=['',...bays.slice(1)];log.opening=bays;
    const single=await visit();
    assert.doesNotMatch(single,/<details|data-guest/);
    assert.match(single,en?/Wave collected/:/整波已收齐/);
    input.revision++;
    assert.doesNotMatch(await visit(),/shiny\/72481|normal\/25/);
  });
  test(lang+' · real effective taste values, independent signs, rank, one star, normal and default card',async()=>{
    const {render,card}=ui(en);
    const m={source:'loan',id:25,shiny:true,level:81,rank:3,shinyBonus:10,up:{atk:10,spa:16},h:'spe'};
    const html=await card(m,true);
    assert.match(html,/ps-slot-no[^>]*>2</);
    assert.doesNotMatch(html,/ps-corner-badge/);
    assert.match(html,/ps-slot-no.*training-guest.*training-rank/);
    assert.match(html,en?/title="Borrowed" aria-label="Borrowed"/:/title="已借" aria-label="已借"/);
    assert.match(await card(m),en?/aria-label="Suggested loan"/:/aria-label="建议借"/);
    assert.match(html,/ps-avatar-name-text.*shiny\.svg.*\(\+10%\).*ps-types/);
    assert.doesNotMatch(source('TrainingRank'),/text-shadow|text-stroke|skew\(/);
    for (const name of ['TrainingShiny','TrainingFlavors']) {
      assert.match(source(name),/white-space:\s*nowrap;\s*flex:\s*none/);
    }
    assert.match(html,/>R3</);
    assert.match(html,/Lv\.81/);
    assert.match(html,/ps-dex-hit/);
    assert.match(html,/pc-type-pill/);
    assert.equal(html.match(/shiny\.svg/g).length,1);
    assert.match(html,/\(\+10%\)/);
    assert.doesNotMatch(html,/ps-shiny-icon|\+20%/);
    const expected=simulation.tasteText(m,k=>k).split(' / ').map(s=>s.split(' ')[1]);
    assert.deepEqual([...html.matchAll(/taste-\w+\.png[^>]*width="28"[^>]*><\/i>([^<]+)/g)].map(x=>x[1]),
      expected.map((pct,i)=>pct+' '+(en?['Spicy','Dry','Sweet']:['辣','涩','甜'])[i]));
    assert.match(html,/taste-spicy\.png.*taste-dry\.png.*taste-sweet\.png/);
    assert.match(html,en?/aria-label="Speed −20% · Sweet"/:/aria-label="速度 −20% · 甜"/);
    const regular=await card({id:25,rank:0,level:2,shiny:false,shinyBonus:20,up:{},h:''});
    assert.doesNotMatch(regular,/training-guest|shiny\.svg|\+20%|taste-/);
    assert.match(regular,/>R0</);
    assert.match(regular,en?/No taste/:/无口味/);
    const legacy=await card({id:25,level:70,rank:1,taste:'def',penalty:'spd',tastePct:9.11,penaltyPct:13});
    assert.match(legacy,/taste-sour.png[^>]*><\/i>\+9\.11%.*taste-bitter.png[^>]*><\/i>−13%/);
    assert.match(legacy,en?/\+9\.11% Sour.*−13% Bitter/:/\+9\.11% 酸.*−13% 苦/);
    const {team}=tripRequest({25:{up:{spa:50},h:'atk'}},{ids:[25],guest:0});
    assert.match(await card(team[0],true),/R5<.*Lv\.100.*taste-dry.png[^>]*><\/i>\+20%.*taste-spicy.png[^>]*><\/i>−20%/);
    assert.match(await card(team[0]),en?/\+20% Dry.*−20% Spicy/:/\+20% 涩.*−20% 辣/);
    const reverse={...team[0],shinyBonus:0,up:{atk:50},h:'spa'};
    assert.match(await card(reverse),/\(\+0%\).*taste-spicy.png[^>]*><\/i>\+20%.*taste-dry.png[^>]*><\/i>−20%/);
    const normal=await render('PokemonSlot',{id:25,variant:'card',shiny:true,subText:'legacy',badgeText:'badge'});
    assert.match(normal,/ps-shiny-icon/);
    assert.match(normal,/ps-corner-badge[^>]*>badge</);
    assert.match(normal,/ps-sub[^>]*>legacy</);
    assert.doesNotMatch(normal,/training-rank|training-details/);
  });
}
