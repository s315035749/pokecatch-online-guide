import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as vue from 'vue';
import {renderToString} from 'vue/server-renderer';
import {parse,compileScript} from 'vue/compiler-sfc';
import {transformSync} from 'esbuild';
import {example} from './box-underground-example.mjs';
import * as dispatch from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import * as simulation from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import * as box from '../docs/.vitepress/theme/utils/box.mjs';
import * as themes from '../docs/.vitepress/theme/utils/undergroundThemes.mjs';
import * as publicDay from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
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
    '../utils/undergroundBoxPage.mjs':dispatch,'../utils/undergroundSimulation.mjs':simulation,
    '../utils/undergroundPublic.mjs':publicDay,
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

test('15 openings, gem subsets, candy and mixed plans in the classic public picker',async()=>{
  const page=await mount(daily);
  assert.equal(page.day.value,undefined);
  assert.equal(page.progress.value,null);
  const openings=new Set(Object.values(published.days).map(row=>row.screen));
  assert.equal(openings.size,15);
  page.changeGoal(publicDay.goalFromMask(0));
  assert.deepEqual(page.profiles.value,[]);
  assert.equal(page.day.value,undefined);
  for(const mask of [31,1,16,24,32,56,63]){
    page.changeGoal(publicDay.goalFromMask(mask));
    for(const s of openings){
      for(const [bay,i] of [...s].reverse().entries())page.pick(bay,publicDay.caves[Number(i)]);
      assert.equal(page.screen.value,s);
      assert.equal(page.progress.value,null);
      assert.deepEqual(page.profiles.value.map(p=>p.key),['A','C']);
      for(const profile of page.profiles.value){
        page.arm.value=profile.key;
        const id=publicDay.scheduleId(mask,0,profile.key,s);
        const expected=publicDay.publicDay(published,mask,profile.key,s);
        assert.equal(profile.id,id);
        assert.equal(page.day.value.eq,expected.eq);
        assert.equal(page.day.value.shards,expected.shards);
        assert.equal(profile.paid.shards,expected.paid.shards);
        assert.deepEqual(profile.paid.geodes,expected.paid.geodes);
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
  const guest={...base,order:['1:0','loan:1:X:g','1:2'],loan,loanShinyBonus:10};
  const plan=(trip,eq)=>({trips:[trip],eq,shards:10,geodeEq:eq-10,minutes:trip.claim,visits:1,count:1});
  const fallback={income:plan(own,20),easy:plan({...own,order:['1:0','1:1','1:2'],end:16,claim:17},18)};
  const borrow={tier:0,bonus:0,income:{used:1,baseline:fallback.income},easy:{used:1,baseline:fallback.easy},fallback};
  const report={revision:1,quality:'quick',rules:'sample',seeds:{verify:23001},forecast:'fixed-waves',borrow,income:plan(guest,25),easy:plan(guest,22)};
  return {box:q.box,revision:1,target:{themes:['dark'],maxTrips:8},night:false,borrowTier:0,report};
}

test('no-new-guest choice updates both plans, replay, move instructions and dispatch together',async()=>{
  const q=sample(),events=[];
  const first=await mount(results,q);
  assert.ok(first.canCompare.value);assert.equal(first.suggestions.value.length,1);
  for(const plan of ['income','easy']){
    const page=await mount(results,{...q,plan,ownKey:first.reportKey.value,onRecord:e=>events.push(e)});
    assert.equal(page.borrow.value,null);assert.deepEqual(page.suggestions.value,[]);
    const expected=q.report.borrow.fallback[plan],trip=expected.trips[0];
    assert.deepEqual(page.plan.value,expected);assert.equal(page.waves.value[0].claim,trip.claim);
    const team=page.lineup(trip);
    assert.deepEqual(team.map(m=>m.id),plan==='income'?[445,94,212]:[212,94,445]);
    assert.deepEqual(team.find(m=>m.id===212).restore,['quick-attack']);
    assert.deepEqual(team[1].ban,['lick']);
    const replay=simulation.boxTripRequest(page.roster(trip),trip,page.replay.value);
    assert.deepEqual(replay.team.map(m=>[m.id,m.ban]),team.map(m=>[m.id,m.ban]));
    page.record();const [held]=events.at(-1).trips;
    assert.ok(held.protected&&!held.loan);assert.deepEqual(held.order,trip.order);assert.deepEqual(held.bans,trip.bans);
  }
  assert.deepEqual(q.box.mons[0].ban,['quick-attack']);
  assert.equal(q.report.income.trips[0].loan.id,72481);
});

test('a stale choice cannot force a different report into fallback or invent a missing plan',async()=>{
  const q=sample();q.ownKey=(await mount(results,q)).reportKey.value;
  for(const change of [{revision:2},{night:true},{borrowTier:1},{report:{...q.report,quality:'standard'}},
    {target:{...q.target,themes:['crystal']}},{resume:{now:10,trips:[]}}]){
    assert.equal((await mount(results,{...q,...change})).own.value,false);
  }
  delete q.report.borrow.fallback;
  const current=await mount(results,q);
  assert.ok(!current.canCompare.value&&!current.own.value);
  assert.equal(current.plan.value,q.report.income);
});
