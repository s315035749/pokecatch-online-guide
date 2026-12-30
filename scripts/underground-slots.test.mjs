import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {transformSync} from 'esbuild';
import * as vue from 'vue';
import * as renderer from 'vue/server-renderer';
import {parse,compileScript,compileTemplate} from 'vue/compiler-sfc';
import {advanceBranch,editBranch,dispatchKey} from '../docs/.vitepress/theme/utils/undergroundBranchView.mjs';
import * as refresh from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import * as themes from '../docs/.vitepress/theme/utils/undergroundThemes.mjs';
import * as schedules from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import * as simulation from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};

const file=new URL('../docs/.vitepress/theme/components/UndergroundCaveSelect.vue',import.meta.url);
const {descriptor,errors}=parse(readFileSync(file,'utf8'),{filename:file.pathname});
assert.deepEqual(errors,[]);
const {content}=compileScript(descriptor,{id:'bay',inlineTemplate:true,templateOptions:{ssr:true}});
const {code}=transformSync(content,{format:'cjs'});

for(const en of [false,true])test('opening bay choices, clear action and return locks '+(en?'EN':'ZH'),async()=>{
  const t=(zh,english)=>en?english:zh;
  const imports={vue,'vue/server-renderer':renderer,'../utils/undergroundThemes.mjs':themes,
    '../utils/i18n':{useLocale:()=>({t,typeName:k=>k})},
    '../utils/domainI18n':{useDomainI18n:()=>({trUgTheme:name=>name})},
    './UndergroundTypes.vue':({types})=>vue.h('em',types.join('/'))};
  const module={exports:{}};
  new Function('module','require',code)(module,k=>imports[k]);
  const render=props=>renderer.renderToString(vue.h(module.exports.default,{bay:1,label:t('坑 2','Bay 2'),...props}));
  const opening=['dark','crystal','ancient','flooded'];
  const full=await render({modelValue:'crystal',opening});
  const keys=html=>[...html.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]).sort();
  const all=Object.keys(themes.caveTypes).sort();
  assert.deepEqual(keys(full),all.filter(k=>k==='crystal'||!opening.includes(k)));
  const refreshed=await render({opening:['dark','','flooded',''],choices:['crystal','galleries','dark']});
  assert.deepEqual(keys(refreshed),['crystal','galleries']);
  // Replacing the empty option on clear makes a native select jump to its first cave.
  assert.match(full,/<select[^>]*>\s*<option value=""[^>]*>/);
  assert.ok(full.includes(t('清空此坑','Clear bay')));
  assert.ok(full.includes(themes.caveTypes.crystal.join('/')));
  const empty=await render({modelValue:'',opening:['dark','']});
  assert.match(empty,/<select[^>]*>\s*<option value=""[^>]*disabled/);
  assert.equal(keys(empty).length,all.length-1);
  assert.ok(!keys(empty).includes('dark'));
  assert.ok(empty.includes(t('选择洞窟','Select cave')));
  const frozen=await render({modelValue:'crystal',disabled:true});
  assert.equal(keys(frozen).length,all.length);
  assert.ok(!frozen.includes(t('清空此坑','Clear bay')));
  assert.match(frozen,/<button[^>]*disabled/);
  assert.match(frozen,/<select[^>]*disabled/);
});

// Use the site's t/tf functions with a fixed VitePress language. Keep the
// deterministic name probe so the card check is independent of translated names.
function locale(en){
  const src=new URL('../utils/i18n.ts',file),require=createRequire(src);
  const mod={exports:{}};
  const {code}=transformSync(readFileSync(src,'utf8'),{loader:'ts',format:'cjs'});
  const vitepress={useData:()=>({lang:vue.ref(en?'en-US':'zh-CN')})};
  new Function('module','require',code)(mod,k=>k==='vitepress'?vitepress:require(k));
  return {...mod.exports.useLocale(),pokeName:id=>'P'+id};
}

function dailyPage(en=false,store=new Map()){
  const page=new URL('UndergroundDailyBatches.vue',file);
  const require=createRequire(page);
  const {descriptor}=parse(readFileSync(page,'utf8'),{filename:page.pathname});
  const {content,bindings}=compileScript(descriptor,{id:'public'});
  let mount;
  const imports={
    vue:{...vue,onMounted:fn=>{mount=fn;},onUnmounted(){},
      watch:(source,handler)=>vue.watch(source,handler,{flush:'sync'})},
    // Keep the existing component assertions synchronous. Dedicated worker
    // tests exercise async invalidation, handoff and compact path lookup.
    '../utils/undergroundPublicClient.mjs':{publicClient:()=>({stop(){},pin(){},range(){},request({mask,screen},resolve){
      const choices={};
      for(const a of ['A','C'])for(const side of schedules.routes(data,mask,a,screen)){
        choices[a+side]=schedules.publicDay(data,mask,a,screen,side,0);
      }
      resolve(choices);
    }})},
    '../utils/i18n':{useLocale:()=>locale(en)},
    '../utils/domainI18n':{useDomainI18n:()=>({trUgTheme:k=>k})},
  };
  const mod={exports:{}};
  // Load the component's real utilities and data, including visit pricing and locks.
  const resolve=k=>imports[k]??(k.endsWith('.vue')?()=>null:require(k));
  const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  const setup=new Function('module','require','localStorage','sessionStorage','window',transformSync(content,{format:'cjs'}).code);
  setup(mod,resolve,storage,storage,{innerHeight:768,addEventListener(){}});
  const state=mod.exports.default.setup({},{expose(){}});
  mount();
  const render=()=>{
    const template=compileTemplate({source:descriptor.template.content,filename:page.pathname,id:'public',
      ssr:true,ssrCssVars:[],compilerOptions:{bindingMetadata:bindings}});
    assert.deepEqual(template.errors,[]);
    const out={exports:{}};
    new Function('module','require',transformSync(template.code,{format:'cjs'}).code)(out,resolve);
    return renderer.renderToString(vue.createSSRApp({setup:()=>state,ssrRender:out.exports.ssrRender}));
  };
  return { ...state, render };
}

for(const en of [false,true])test('public cards match the replay team, dex, taste and guest slot '+(en?'EN':'ZH'),()=>{
  const {changeArm,bays,tab,activeTeams,day,progress,branch}=dailyPage(en);
  const classic=schedules.caves.length===6;
  const seen=new Set();
  const screens=classic?new Set(Object.values(data.days).map(d=>d.screen)):['7,8,10,11','0,1,2,3'];
  for(const arm of ['A','C'])for(const screen of screens){
    progress.value=null;
    changeArm(arm);
    bays.value=Array.from(classic?screen:screen.split(','),i=>schedules.caves[i]);
    for(tab.value=0;tab.value<day.value.waves.length;tab.value++){
      assert.equal(activeTeams.value.length,classic?2:day.value.shape[tab.value]);
      for(const {trip,request,cards} of activeTeams.value){
        assert.deepEqual(request,schedules.tripRequest(data.members,trip));
        const replay=simulation.teamSimulation({version:1,request}).request;
        assert.deepEqual([replay.mode,replay.target,replay.fromFloor,replay.autoSwitch,replay.night],
          ['underground',trip.theme,trip.fromFloor,true,false]);
        assert.deepEqual(replay.team.map(m=>m.shiny?m.id:-m.id),trip.ids);
        if(!classic){
          assert.equal(branch.value.bays[trip.slot],request.target);
          assert.equal(request.team.findIndex(m=>m.source==='loan'),trip.guest??-1);
        }
        assert.equal(cards.length,3);
        cards.forEach((card,i)=>{
          const m=request.team[i],guest=i===trip.guest;
          const member=replay.team[i],training=data.members[trip.ids[i]];
          assert.deepEqual([member.up,member.h,member.shinyBonus,member.ban],
            [training.up,training.h,m.shiny?20:0,[]]);
          assert.deepEqual([card.id,card.shiny,card.name],[m.id,m.shiny,'P'+m.id]);
          assert.equal(card.badgeText,guest?(en?'Guest':'借入'):'');
          const lines=card.subText.split('\n');
          assert.match(lines.pop(),en?/^Taste .+\+\d/:/^口味 .+\+\d/);
          assert.deepEqual(lines,m.shiny?[(en?'Shiny Dex':'异色图鉴')+' +'+m.shinyBonus+'%']:[]);
          seen.add(guest?'guest':m.shiny?'shiny':'regular');
        });
      }
      if(!classic && !branch.value.last){
        const view=branch.value;
        // Only the caves absent from the current screen may spawn.
        const available=refresh.themeKeys.filter(k=>!view.bays.includes(k));
        const next=view.next.map(key=>key||available.pop());
        progress.value={refreshes:[...(progress.value?.refreshes??[]),next],done:false};
      }
    }
  }
  assert.deepEqual(seen,new Set(['guest','shiny','regular']));
});

test('early reward priorities always resolve to a published day for the selected bays and profile',()=>{
  const {changeGoal,changeArm,applied,bays,side,day,profiles,options}=dailyPage();
  const classic=schedules.caves.length===6;
  const openings=classic?[...new Set(Object.values(data.days).map(r=>r.screen))]:['7,8,10,11'];
  for(const m of classic?Array.from({length:63},(_,i)=>i+1):[31,32,56,63]){
    changeGoal(schedules.goalFromMask(m));
    if(m<=32){assert.equal(options.value.length,0);continue}
    for(const arm of ['A','C']){
      changeArm(arm);
      bays.value=['','','',''];
      assert.equal(day.value,undefined);
      for(const i of [0,1,2]){
        const available=s=>schedules.routes(data,m,arm,s)[i]!=null;
        assert.equal(options.value[i].available,openings.some(available));
        side.value=i;
        for(const s of openings){
          bays.value=Array.from(classic?s:s.split(','),n=>schedules.caves[n]).reverse();
          const actual=available(s)?i:0;
          assert.equal(applied.value,actual);
          assert.equal(day.value.id,schedules.scheduleId(m,actual,arm,s,0));
          assert.equal(day.value.minute,0);
          assert.equal(options.value[actual].day.id,day.value.id);
          assert.equal(profiles.value.find(p=>p.key===arm).id,day.value.id);
        }
        bays.value.fill('');
      }
    }
  }
  changeGoal(schedules.goalFromMask(31));
  assert.equal(side.value,0);
  assert.equal(options.value.length,0);
});

const noWallTime=/巴黎|午夜|跨日|晚派|次日|记录时间|倒计时|Paris|midnight|overnight|next day|\d{1,2}:\d{2}/i;
test('a recorded route uses only wave durations across reloads, languages and calendar days',async ctx=>{
  ctx.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-28T22:59:59Z')});
  const store=new Map(),saved=()=>JSON.parse(store.get(schedules.storageKey));
  const page=dailyPage(false,store);
  page.changeGoal(schedules.goalFromMask(56));
  page.side.value=1;
  [4,3,1,0].forEach((n,i)=>page.pick(i,schedules.caves[n]));
  const plan=page.day.value;
  assert.equal(plan.minute,0);
  assert.equal(plan.easy.minute,0);
  assert.deepEqual(plan.easy.shape,[4,4,2]);
  assert.ok(page.profiles.value.every(p=>p.id.endsWith('@0')));
  assert.doesNotMatch(await page.render(),noWallTime);
  ctx.mock.timers.tick(5*60000);
  page.confirmStart();
  await vue.nextTick();
  assert.equal(page.day.value,plan);
  const first=dispatchKey(page.branch.value.waves[0]);
  page.recordStart();
  page.recordStart();
  assert.deepEqual(saved().visits,[{start:0,keys:first}]);
  const duration=page.route.value.waves[0];
  assert.equal(duration,plan.waves[0]);
  ctx.mock.timers.tick(26*3600000);
  const next=dailyPage(true,store);
  assert.equal(next.issue.value,'');
  assert.equal(next.sent.value,true);
  assert.deepEqual(dispatchKey(next.branch.value.waves[0]),first);
  assert.deepEqual(next.day.value.paid,plan.paid);
  const html=await next.render();
  assert.doesNotMatch(html,noWallTime);
  assert.match(html,/24 hours/);
  assert.match(html,/Wave estimate/);
  next.updateBranch(advanceBranch(next.branch.value,next.progress.value));
  assert.equal(saved().visits[0].end,duration);
  assert.equal(next.activeTeams.value.length,0);
  const fillRefresh=p=>{
    const available=p.branch.value.refresh.options.slice();
    for(const [i,key] of p.branch.value.bays.entries())if(!key)
      p.updateBranch(editBranch(p.branch.value,p.progress.value,i,available.pop()));
  };
  fillRefresh(next);
  next.recordStart();
  assert.equal(saved().visits[1].start,duration);
  const again=dailyPage(false,store);
  assert.equal(again.issue.value,'');
  assert.equal(again.sent.value,true);
  assert.deepEqual(again.progress.value.visits,saved().visits);
  assert.deepEqual(again.route.value.elapsed,next.route.value.elapsed);
  const zh=await again.render();
  assert.doesNotMatch(zh,noWallTime);
  assert.match(zh,/派遣记录/);
  assert.match(zh,/整波预计/);
  const intact=saved();
  for(let i=1;i<plan.waves.length;i++){
    assert.equal(again.current.value,i);
    if(!again.sent.value)again.recordStart();
    assert.equal(again.sent.value,true);
    again.updateBranch(advanceBranch(again.branch.value,again.progress.value));
    if(!again.branch.value.done)fillRefresh(again);
  }
  const complete=dailyPage(true,store);
  assert.equal(complete.issue.value,'');
  assert.equal(complete.branch.value.done,true);
  assert.equal(complete.branch.value.all.length,10);
  assert.equal(complete.route.value.total,saved().visits.at(-1).end);
  const uids=complete.branch.value.all.flatMap(t=>t.ids.map((id,i)=>i===t.guest?t.loan.uid:data.members[id].uid));
  assert.equal(new Set(uids).size,30);
  for(const mutate of [
    r=>r.easy=!r.easy,r=>r.bays.reverse(),r=>r.visits[0].keys[0][1]++,
    r=>r.visits[1].keys[0][2]='guest:friend-30',r=>r.visits[1].start+=5,r=>delete r.lock
  ]){
    const changed=structuredClone(intact);
    mutate(changed);
    store.set(schedules.storageKey,JSON.stringify(changed));
    assert.equal(dailyPage(false,store).issue.value,'mismatch');
    assert.deepEqual(saved(),changed);
  }
  for(const minute of [0,480,1310]){
    const legacy={...intact,day:'2026-12-28',id:schedules.scheduleId(56,1,'A','0,1,3,4',minute)};
    store.set(schedules.storageKey,JSON.stringify(legacy));
    const paused=dailyPage(false,store);
    assert.equal(paused.issue.value,'legacy');
    assert.equal(paused.progress.value,null);
    assert.match(await paused.render(),/原记录仍保留/);
    assert.deepEqual(saved(),legacy);
  }
});
