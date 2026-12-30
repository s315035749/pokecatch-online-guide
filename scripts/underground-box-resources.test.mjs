import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import * as cycle from '../docs/.vitepress/theme/utils/useUndergroundLoanCycle.mjs';
import * as play from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import * as goals from '../docs/.vitepress/theme/utils/undergroundGoals.mjs';
import * as themes from '../docs/.vitepress/theme/utils/undergroundThemes.mjs';
import {nextScreens,screenKey} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {fromOriginal} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';
import {planDepth} from '../docs/.vitepress/theme/utils/undergroundBoxReach.mjs';

// Render the real result template in-process. Only synthetic summaries enter
// the component. Never start a planner, a browser or a simulation worker.
const require=createRequire(import.meta.url);
const vue=require('vue'),renderer=require('vue/server-renderer');
const {parse,compileScript,compileStyle}=require('vue/compiler-sfc');
const file=new URL('../docs/.vitepress/theme/components/UndergroundBoxResults.vue',import.meta.url);
const {descriptor,errors}=parse(readFileSync(file,'utf8'),{filename:file.pathname});
assert.deepEqual(errors,[]);
const {content}=compileScript(descriptor,{id:'estimate',inlineTemplate:true,templateOptions:{ssr:true},genDefaultAs:'Result'});
// Inject component imports directly so the test needs no bundler process.
const renderModule=new Function('load',content.replace(/^import (.+?) from ['"]([^'"]+)['"];?/gm,
  (_,bindings,id)=>'const '+bindings.replace(/\s+as\s+/g,':')+'=load('+JSON.stringify(id)+');')+'\nreturn Result;');
function component(en=false,planDepth=()=>null){
  const t=(zh,english)=>en?english:zh;
  const locale={t,tf:(zh,english,vars)=>t(zh,english).replace(/\{(\w+)\}/g,(_,key)=>vars[key]),pokeName:String};
  const imports={vue:{...vue,useModel:(props,key)=>vue.toRef(props,key)},'vue/server-renderer':renderer,
    '../utils/quickDex':{},'../utils/undergroundLoanSwap.mjs':{},'../utils/useUndergroundLoanCycle.mjs':cycle,
    '../utils/undergroundPlay.mjs':play,'../utils/undergroundGoals.mjs':goals,
    '../utils/undergroundThemes.mjs':themes,'../utils/i18n':{useLocale:()=>locale},
    '../utils/domainI18n':{useDomainI18n:()=>({trUgTheme:String})},
    '../utils/undergroundBoxPage.mjs':{tripMembers:()=>[],sections:()=>({protected:[],current:[],later:[]})},
    '../utils/undergroundBranchView.mjs':{},
    '../utils/undergroundBoxReach.mjs':{planDepth},'../utils/box.mjs':{boxMembers:()=>[]},
    '../utils/undergroundBoxGoals.mjs':{normalizeGoal:g=>g,goalModel:()=>({project:p=>p.today})},
    '../utils/undergroundSimulation.mjs':{boxTripRequest:()=>({})}};
  imports['./UndergroundResourceIcon.vue']=({tier})=>vue.h('img',{'data-icon':tier});
  return renderModule(id=>imports[id]??(id.endsWith('.vue')?()=>null:undefined));
}
function render(props,en=false){
  return renderer.renderToString(vue.createSSRApp(component(en),props));
}
const bays=['dark','flooded','crystal','ancient'];
function trips(n){
  return bays.slice(0,n).map((theme,slot)=>({theme,slot,minutes:12,order:[String(slot)],fromFloor:1,meanFloor:20,
    trials:100,shards:14,geodeEq:6,eq:20}));
}
function plan(count,wave,supreme,legendary,candy){
  const scheduled={count,scores:[supreme,legendary],candy,geodes:[0,0,0,0,0],shards:100,eq:12345.67};
  return {count,trips:trips(wave),paths:70,minutes:36,visits:2,today:{scheduled,full:scheduled,borrowed:1}};
}
function opening(count=10){
  const easy={...plan(count,4,3.19,35.88,166.4),sizes:count===10?[4,4,2]:[4,4]};
  easy.branches={paths:4900,nodes:{'':{trips:easy.trips}}};
  const dynamic={...plan(count,3,3.37,36.03,161.81),hist:{343:1},paths:{343:1960},branches:{},expectedLoans:2};
  return {plan:'income',target:{themes:bays,maxTrips:10},remaining:1440,box:{},
    report:{dynamic,easy,income:plan(count,4,9.99,99.99,999.99),goal:{stones:[3,4],candy:true},seeds:{verify:1}}};
}
function replay(){
  return {...opening(),plan:'easy',live:{minute:12,history:[{trips:trips(4)}],replay:{start:0,plan:'easy'}},
    continuation:{easy:{count:6,trips:trips(4)},income:{count:6,trips:trips(2)}}};
}
function card(html,id){
  const button=html.match(new RegExp('<button[^>]*data-plan="'+id+'"[^>]*>[\\s\\S]*?</button>'))?.[0];
  assert.ok(button,id);
  return button.replace(/<!--.*?-->/gs,'');
}
const text=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
const amounts=html=>Array.from(html.matchAll(/class="ug-resource"[^>]*>[\s\S]*?<b[^>]*>([^<]+)<\/b>/g),m=>m[1]);

test('scoped resource styles compile, including narrow containers',()=>{
  const css=compileStyle({source:descriptor.styles[0].content,filename:file.pathname,id:'data-v-estimate',scoped:true});
  assert.deepEqual(css.errors,[]);
  assert.match(css.code,/@container loot/);
  assert.match(css.code,/@container underground \(max-width:690px\)/);
  assert.doesNotMatch(css.code,/ug-origin|ug-compare|ug-scope-note/);
  assert.match(css.code,/@container underground \(min-width:760px\)/);
  assert.match(css.code,/\.ug-only button[^{]*:has\(\.ug-resources\)[^{]*\{grid-template-columns:min\(48%,420px\)/);
  assert.match(css.code,/\.ug-only [^{]*\.ug-depth>span[^{]*:has\(b\)[^{]*\.ug-elapsed[^{]*\{\s*display:grid/);
});
function depthFixture(){
  const p=opening(3);
  const make=base=>{
    const trip=(theme,n)=>({...trips(1)[0],theme,trials:1,terminal:{[n]:1}});
    const nodes={'':{trips:bays.slice(0,2).map(key=>trip(key,base))}};
    nextScreens(bays,bays.slice(0,2)).forEach((screen,i)=>{
      nodes[screenKey(screen)]={trips:[trip(screen[0],base+(i%2?6:0))]};
    });
    return {opening:bays,nodes,paths:28};
  };
  p.report.easy.branches=make(200);
  p.report.easy.sizes=[2,1];
  const income={count:3,branches:make(300)};
  Object.assign(p.report.dynamic,{branches:fromOriginal(income),hist:{21:1},trips:income.branches.nodes[''].trips});
  return p;
}
for(const en of [false,true])test((en?'en':'zh')+' · opening depth walks each synthetic graph once, never the cursor',async()=>{
  const calls=[];
  const page=component(en,(plan,options)=>{
    assert.deepEqual(Object.keys(options),['signal']);
    const task=planDepth(plan,options);
    calls.push(task);
    return task;
  });
  async function show(props){
    // Let the asynchronous watcher finish before reading the hydrated card.
    const scope=vue.effectScope();
    try{
      scope.run(()=>page.setup(props,{emit(){},expose(){}}));
      for(const pending of calls)await pending;
      return await renderer.renderToString(vue.createSSRApp(page,props));
    }finally{scope.stop();}
  }
  const initial=depthFixture(),first=await show(initial);
  assert.match(card(first,'income'),/F302\.0.*P10–P90.*F301\.0–F303\.0/);
  assert.match(card(first,'easy'),/F202\.0.*P10–P90.*F201\.0–F203\.0/);
  assert.equal(calls.length,2);
  const last={...initial,live:{minute:12,history:[{trips:trips(2)}],replay:{start:0}},
    continuation:{income:{count:1,trips:trips(1)},easy:{count:1,trips:trips(1)}}};
  const same=await show(last);
  for(const id of ['income','easy'])assert.equal(card(same,id),card(first,id));
  assert.equal(calls.length,2);
  const reload=structuredClone(last),cold=await show(reload);
  for(const id of ['income','easy'])assert.equal(card(cold,id),card(first,id));
  assert.equal(calls.length,4);
  const changed=depthFixture();
  changed.report.easy.branches.nodes[''].trips[0].terminal={260:1};
  assert.match(card(await show(changed),'easy'),/F222\.0/);
  assert.equal(calls.length,6);
  const missing=await show({...changed,live:last.live});
  assert.doesNotMatch(missing,/ug-depth|ug-elapsed|estimate-scope/);
  assert.equal(calls.length,6);
});

for(const en of [false,true]){
  const lang=en?'en':'zh';
  test(lang+' · both opening cards show the entire plan, preserving choice and dispatch selectors',async()=>{
    const html=await render(opening(),en);
    for(const id of ['income','easy']){
      const button=card(html,id);
      assert.match(button,en?/Opening estimate · 10 trips/:/开局 10 趟预估/);
      assert.match(button,/class="ug-totals" data-ug="totals"/);
      assert.doesNotMatch(button,/opening-estimate|estimate-wave|9\.99/);
      assert.deepEqual(amounts(button),id==='income'?['3.37','36.03','161.81']:['3.19','35.88','166.40']);
    }
    assert.match(card(html,'income'),/aria-pressed="true"/);
    assert.match(html,/data-ug="send"/);
    assert.doesNotMatch(html,/refresh paths|刷新路线|Avg\. .* loans|平均借|回访|\d+ visits|24h|saved-route|本波保留|Keep this wave/);
    assert.match(html,en?/36\.0 min/:/36\.0 分钟/);
  });
  test(lang+' · cold restore, switching cards and the final wave keep each opening intact',async()=>{
    const p=replay();
    for(const id of ['income','easy']){
      const first=card(await render({...opening(),plan:id},en),id);
      const html=await render({...structuredClone(p),plan:id},en);
      assert.equal(card(html,id),first);
      assert.match(text(first),en?/Legendary \(incl\. exchange\)/:/传说 （含折算）/);
      assert.equal(html.match(/data-trip=/g).length,id==='easy'?4:2);
      const end=structuredClone(p);
      end.live.history.push({trips:trips(4)});
      end.plan=id;
      end.continuation={[id]:{count:2,trips:trips(2)}};
      const last=await render(end,en);
      assert.match(last,/class="[^"]*\bug-only\b/);
      assert.equal(card(last,id),first);
      assert.equal(last.match(/data-trip=/g).length,2);
      assert.doesNotMatch(last,/trips? left|剩余|不计入|estimate-wave|opening-estimate|\d+\/\d+ (?:趟|trips)|refresh path|刷新路线/);
    }
  });
  test(lang+' · a suffix with its own rewards and duration cannot override an opening',async()=>{
    const p=replay();
    p.continuation.easy={...plan(6,4,1.93,21.55,98.47),sizes:[4,2],minutes:17.2};
    const easy=card(await render(p,en),'easy');
    assert.deepEqual(amounts(easy),['3.19','35.88','166.40']);
    assert.match(easy,en?/Trips by wave · 4 \+ 4 \+ 2/:/各波趟数 4 \+ 4 \+ 2/);
    assert.deepEqual([...easy.matchAll(/data-icon="(.*?)"/g)].map(m=>m[1]),['4','3','candy']);
    assert.doesNotMatch(easy,/1\.93|21\.55|98\.47|17\.2|本波保留|Idle bays|Kept this wave/);
  });
}

test('no initial estimate for a mid-day optimization, incomplete saved evidence or a shifted anchor',async()=>{
  const p=replay();
  const fresh={...opening(6),live:p.live};
  const unavailable=await render(fresh);
  assert.match(unavailable,/暂无开局预估/);
  assert.match(unavailable,/data-ug="send"/);
  assert.doesNotMatch(unavailable,/data-ug="resources"|ug-elapsed|estimate-scope|P10/);
  for(const change of [q=>q.live.replay.start=1,q=>delete q.live.replay,q=>delete q.report.easy.today,
    q=>q.report.easy.count=8,q=>q.report.easy.today.scheduled.scores.pop(),q=>delete q.report.easy.today.scheduled.candy,
    q=>q.report.easy.today.scheduled.excluded=1]){
    const q=replay();change(q);
    const button=card(await render(q,true),'easy');
    assert.match(button,/Opening estimate unavailable/);
    assert.doesNotMatch(button,/ug-duration|ug-depth|totals|NaN/);
    assert.deepEqual(amounts(button),[]);
  }
});

test('partial opening and 24-hour returns stay fixed while actual dispatch capacity is still checked',async()=>{
  const first=opening(8),p=replay();
  first.plan='easy';
  first.report.easy.today.full={...first.report.easy.today.scheduled,scores:[3.48,40]};
  first.report.easy.today.scheduled.count=7.75;
  p.report=structuredClone(first.report);
  p.continuation={easy:{count:4,trips:trips(4)}};
  const html=await render(p),button=card(html,'easy');
  assert.equal(button,card(await render(first),'easy'));
  assert.match(button,/开局 8 趟预估/);
  assert.match(button,/24 小时内预计收回 7.75 趟/);
  assert.deepEqual(amounts(button),['3.19','35.88','166.40']);
  assert.match(html,/开局 · 全部领取预期[\s\S]+3\.48/);
  assert.match(html,/尚缺 2 趟/);
});

test('the 24-hour strip is gone but reaching the cutoff still disables the selected dispatch',async()=>{
  const p=replay();
  p.live.minute=1428;
  const html=await render(p,true);
  assert.match(html,/24-hour limit/);
  assert.match(html,/data-ug="send" disabled/);
  p.live.minute=1427;
  assert.doesNotMatch(await render(p,true),/24-hour limit|data-ug="send" disabled/);
});

test('changing targets preserves candy-only, five-stone and legacy shard totals without stale rows',async()=>{
  const p=replay();
  p.report.goal={stones:[],candy:true};
  const candy=card(await render(p),'easy');
  assert.deepEqual(amounts(candy),['166.40']);
  assert.doesNotMatch(candy,/至尊|传说|含折算/);
  p.report.goal={stones:[0,1,2,3,4],candy:false};
  p.report.easy.today.scheduled.scores=[87654.32];
  const value=card(await render(p),'easy');
  assert.deepEqual(amounts(value),['87654.32']);
  assert.doesNotMatch(value,/神奇糖果|含折算/);
  const old=opening();
  delete old.report.dynamic;delete old.report.easy.branches;delete old.report.goal;
  assert.deepEqual(amounts(card(await render(old),'income')),['12345.67']);
  old.resume={trips:trips(1),now:12};
  old.report.income.today.total=7;
  const legacy=card(await render(old),'income');
  assert.match(legacy,/暂无开局预估/);
  assert.deepEqual(amounts(legacy),[]);
  assert.doesNotMatch(legacy,/待收|已派 .*不计入|NaN/);
});
