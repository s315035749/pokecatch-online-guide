import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as vue from 'vue';
import {renderToString} from 'vue/server-renderer';
import {parse,compileScript} from 'vue/compiler-sfc';
import {transformSync} from 'esbuild';
import {example} from './box-underground-example.mjs';
import * as boxGoals from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import * as dispatch from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import * as simulation from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import * as box from '../docs/.vitepress/theme/utils/box.mjs';
import {tripLimit} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import * as prefixes from '../docs/.vitepress/theme/utils/undergroundBranchView.mjs';
import * as refresh from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import * as themes from '../docs/.vitepress/theme/utils/undergroundThemes.mjs';
import * as publicDay from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import * as visits from '../docs/.vitepress/theme/utils/undergroundPublicVisit.mjs';
import * as play from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import published from '../docs/.vitepress/data/underground-public.json' with {type:'json'};

// Exercise the actual setup with Vue model bindings, without a DOM, a game engine or a solver.
const components=new URL('../docs/.vitepress/theme/components/',import.meta.url);
const locale={t:zh=>zh,tf:(zh,en,vars)=>zh.replace(/\{(\w+)\}/g,(_,key)=>vars[key]),isEn:vue.ref(false)};
function compile(name){
  const file=new URL('Underground'+name+'.vue',components);
  const {descriptor,errors}=parse(readFileSync(file,'utf8'),{filename:file.pathname});
  assert.deepEqual(errors,[]);
  const {content}=compileScript(descriptor,{id:name});
  const {code}=transformSync(content,{format:'cjs',loader:'ts'});
  const imports={vue,'../utils/undergroundThemes.mjs':themes,'../utils/box.mjs':box,
    '../utils/undergroundPublicVisit.mjs':visits,'../utils/undergroundPlay.mjs':play,
    '../utils/undergroundBoxPage.mjs':dispatch,'../utils/undergroundBoxGoals.mjs':boxGoals,'../utils/undergroundSimulation.mjs':simulation,
    '../utils/undergroundPublic.mjs':publicDay,'../utils/boxTeam/request.mjs':{tripLimit},'../utils/undergroundBranchView.mjs':prefixes,'../utils/undergroundBranches.mjs':refresh,
    '../utils/i18n':{useLocale:()=>locale},'../utils/domainI18n':{useDomainI18n:()=>({trUgTheme:k=>k})}};
  const mod={exports:{}};
  new Function('module','require','sessionStorage',code)(mod,id=>id.endsWith('.json')?
    JSON.parse(readFileSync(new URL(id,components),'utf8')):imports[id],{setItem(){},removeItem(){}});
  return mod.exports.default;
}
const daily=compile('DailyBatches'),results=compile('BoxResults');
async function mount(component,props={}){
  let page;
  const app=vue.createSSRApp({...component,setup(p,ctx){page=component.setup(p,ctx);return ()=>null;}},props);
  await renderToString(app);
  return page;
}

test('gem subsets, candy and mixed plans resolve in the public picker',async()=>{
  const page=await mount(daily);
  assert.equal(page.day.value,undefined);
  assert.equal(page.progress.value,null);
  const classic=publicDay.caves.length===6;
  const openings=classic?new Set(Object.values(published.days).map(row=>row.screen)):new Set(['7,8,10,11']);
  if(classic)assert.equal(openings.size,15);
  page.changeGoal(publicDay.goalFromMask(0));
  assert.deepEqual(page.profiles.value,[]);
  assert.equal(page.day.value,undefined);
  for(const mask of [31,1,16,24,32,56,63]){
    page.changeGoal(publicDay.goalFromMask(mask));
    for(const s of openings){
      for(const [bay,i] of (classic?[...s]:s.split(',')).reverse().entries())page.pick(bay,publicDay.caves[Number(i)]);
      assert.equal(page.screen.value,s);
      assert.equal(page.progress.value,null);
      assert.deepEqual(page.profiles.value.map(p=>p.key),['A','C']);
      for(const profile of page.profiles.value){
        page.arm.value=profile.key;
        const id=publicDay.scheduleId(mask,0,profile.key,s,0);
        const expected=publicDay.publicDay(published,mask,profile.key,s,0,0);
        assert.equal(profile.id,id);
        assert.equal(page.day.value.eq,expected.eq);
        assert.equal(page.day.value.shards,expected.shards);
        assert.equal(profile.paid.shards,expected.paid.shards);
        assert.deepEqual(profile.paid.geodes,expected.paid.geodes);
        if(!classic){
          assert.equal(profile.loans,expected.loans.toLocaleString('zh-CN',{maximumFractionDigits:2}));
          assert.deepEqual(profile.shape,expected.shape);
          assert.equal(page.waves.value.length,1);
          assert.equal(page.waves.value[0].length,expected.branches.nodes[''].trips.length);
          assert.deepEqual(page.waves.value[0].map(t=>t.sourceKey).sort(),[...expected.branches.nodes[''].trips].sort());
          continue;
        }
        assert.equal(profile.loans,expected.loans);
        assert.equal(profile.minutes,expected.waves.reduce((sum,n)=>sum+n));
        assert.equal(page.waves.value.length,5);
        assert(page.waves.value.every(wave=>wave.length===2));
        assert.deepEqual(page.waves.value.flat(),expected.trips.map(k=>publicDay.tripOf(published,k)));
        for(const trip of page.waves.value.flat()){
          const request=publicDay.tripRequest(published.members,trip);
          assert.equal(request.target,trip.theme);
          assert.equal(request.fromFloor,trip.fromFloor);
          assert(request.autoSwitch&&request.team.every(m=>!m.ban.length));
          assert.deepEqual(request.team.map(m=>m.shiny?m.id:-m.id),trip.ids);
          request.team.forEach((m,i)=>{
            const member=published.members[trip.ids[i]];
            assert.deepEqual(m.up,member.up);
            assert.equal(m.h,member.h);
            assert.equal(m.shinyBonus,m.shiny?20:0);
          });
        }
      }
      for(let bay=0;bay<4;bay++)page.pick(bay,'');
      assert.equal(page.day.value,undefined);
    }
  }
});

function sample(){
  const q=example(3,1);
  [212,94,445].forEach((id,i)=>Object.assign(q.box.mons[i],{id,level:100,rank:5,shiny:false,ban:i===0?['quick-attack']:[]}));
  const loan={owner:'X',key:'g',id:72481,level:100,rank:5,shiny:true,points:0,up:{},h:'',ban:[],regionOk:true,usedToday:false,away:false};
  const base={slot:0,wave:0,theme:'dark',fromFloor:1,start:0,end:20,claim:21,trials:100,meanFloor:25,changes:[]};
  const own={...base,order:['1:2','1:1','1:0'],bans:[[],['lick'],[]]};
  const guest={...base,order:['1:0','loan:1:X:g','1:2'],loan,loanShinyBonus:10,bans:[[],[],[]]};
  const plan=(trip,eq)=>({trips:[trip],eq,shards:10,geodeEq:eq-10,minutes:trip.claim,visits:1,count:1});
  const borrow={tier:0,bonus:0,income:{used:1},easy:{used:0}};
  const report={revision:1,quality:'quick',rules:'sample',seeds:{verify:23001},forecast:'fixed-waves',
    borrow,income:plan(guest,25),easy:plan(own,20)};
  return {box:q.box,revision:1,target:{themes:['dark'],maxTrips:8},night:false,report};
}

test('the selected final card determines the guest, replay, move instructions and dispatched wave',async()=>{
  const q=sample(),events=[];
  for(const plan of ['income','easy']){
    const page=await mount(results,{...q,plan,onRecord:e=>events.push(e)});
    const expected=q.report[plan],trip=expected.trips[0];
    assert.equal(page.suggestions.value.length,Number(!!trip.loan));
    assert.deepEqual(page.plan.value,expected);assert.equal(page.waves.value[0].claim,trip.claim);
    const team=page.lineup(trip);
    assert.deepEqual(team.map(m=>m.id),plan==='income'?[212,72481,445]:[445,94,212]);
    assert.deepEqual(team.find(m=>m.id===212).restore,['quick-attack']);
    assert.deepEqual(team[1].ban,trip.loan?[]:['lick']);
    const replay=simulation.boxTripRequest(page.roster(trip),trip,page.replay.value);
    assert.deepEqual(replay.team.map(m=>[m.id,m.ban]),team.map(m=>[m.id,m.ban]));
    assert.equal(replay.team.findIndex(m=>m.source==='loan'),trip.loan?1:-1);
    page.record();const [held]=events.at(-1).trips;
    assert.ok(held.protected);assert.deepEqual(held.loan,trip.loan);
    assert.deepEqual(held.order,trip.order);assert.deepEqual(held.bans,trip.bans);
  }
  assert.deepEqual(q.box.mons[0].ban,['quick-attack']);
  assert.equal(q.report.income.trips[0].loan.id,72481);
});

test('stale ownership or focus choices cannot replace a final card',async()=>{
  const q=sample();
  q.report.borrow.fallback={income:q.report.easy};
  q.report.preferences={income:{candy:q.report.easy}};
  const current=await mount(results,{...q,ownKey:'old',focus:'candy'});
  assert.equal(current.plan.value,q.report.income);
  assert.deepEqual(current.suggestions.value,[{key:'72481/1',id:72481,shiny:true,count:1}]);
});

test('Box card progress belongs to the selected plan, even when both share one report and table',async()=>{
  const q=sample(),plan=q.report.income;
  plan.branches={opening:['dark'],nodes:{'':{trips:plan.trips},'11':{trips:[{...plan.trips[0],theme:'meteor'}]}}};
  plan.count=2;
  q.report.easy=plan;
  const page=await mount(results,{...q,plan:'income'});
  assert.equal(page.branch.value.trips[0].theme,'dark');
  page.changeBranch(prefixes.advanceBranch(page.branch.value,page.state.value));
  assert.deepEqual(page.groups.value,[]);
  assert.deepEqual(page.suggestions.value,[]);
  const easy=await mount(results,{...q,plan:'easy'});
  assert.equal(easy.branch.value.wave,0);
  const restored=await mount(results,{...q,plan:'income'});
  assert.equal(restored.branch.value.wave,1);
  restored.changeBranch(prefixes.editBranch(restored.branch.value,restored.state.value,0,'meteor'));
  assert.equal(restored.groups.value[0].trips[0].theme,'meteor');
  const recalculated=await mount(results,{...q,report:{...q.report},plan:'income'});
  assert.equal(recalculated.branch.value.wave,0);
});

test('public capacity follows the available schedule data and never sends an unselected bay',async()=>{
  const page=await mount(daily);
  assert.equal(page.capacity.value,4);
  assert.equal(page.limit.value,10);
  assert.equal(page.variableBays,publicDay.caves.length===12&&publicDay.routes(published,31,'A','0').length>0);
  if(!page.variableBays)return;
  for(const slots of [1,2,3,4]){
    page.resizeBays(slots);
    assert.equal(page.day.value,undefined);
    page.pick(slots-1,refresh.themeKeys.at(-slots));
    const plan=page.day.value;
    assert.equal(plan.count,tripLimit(slots));
    assert.equal(page.branch.value.trips.length,plan.shape[0]);
    assert.deepEqual(plan.branches.opening,[...page.bays.value].reverse());
  }
});
