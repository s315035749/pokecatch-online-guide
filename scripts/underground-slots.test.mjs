import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
import * as vue from 'vue';
import * as renderer from 'vue/server-renderer';
import {parse,compileScript} from 'vue/compiler-sfc';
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
  assert.deepEqual(keys(full),['crystal','galleries','volcanic']);
  // Replacing the empty option on clear makes a native select jump to its first cave.
  assert.match(full,/<select[^>]*>\s*<option value=""[^>]*>/);
  assert.ok(full.includes(t('清空此坑','Clear bay')));
  assert.ok(full.includes(themes.caveTypes.crystal.join('/')));
  const empty=await render({modelValue:'',opening:['dark','']});
  assert.match(empty,/<select[^>]*>\s*<option value=""[^>]*disabled/);
  assert.equal(keys(empty).length,5);
  assert.ok(!keys(empty).includes('dark'));
  assert.ok(empty.includes(t('选择洞窟','Select cave')));
  const frozen=await render({modelValue:'crystal',disabled:true});
  assert.equal(keys(frozen).length,6);
  assert.ok(!frozen.includes(t('清空此坑','Clear bay')));
  assert.match(frozen,/<button[^>]*disabled/);
  assert.match(frozen,/<select[^>]*disabled/);
});

function dailyPage(en=false){
  const page=new URL('UndergroundDailyBatches.vue',file);
  const {descriptor}=parse(readFileSync(page,'utf8'),{filename:page.pathname});
  const {content}=compileScript(descriptor,{id:'public'});
  const imports={
    vue:{...vue,onMounted(){},onUnmounted(){}},
    '../utils/i18n':{useLocale:()=>({t:(zh,english)=>en?english:zh,pokeName:id=>'P'+id})},
    '../utils/domainI18n':{useDomainI18n:()=>({})},
    '../utils/undergroundPublic.mjs':schedules,
    '../utils/teamSimulation.mjs':simulation,
    '../../data/underground-public.json':data,
  };
  const mod={exports:{}};
  new Function('module','require',transformSync(content,{format:'cjs'}).code)(mod,k=>imports[k]);
  return mod.exports.default.setup({},{expose(){}});
}

for(const en of [false,true])test('public cards match the replay team, dex, taste and guest slot '+(en?'EN':'ZH'),()=>{
  const {changeArm,bays,tab,activeTeams}=dailyPage(en);
  const seen=new Set();
  for(const arm of ['A','C'])for(const screen of new Set(Object.values(data.days).map(d=>d.screen))){
    changeArm(arm);
    bays.value=Array.from(screen,i=>schedules.caves[i]);
    for(tab.value=0;tab.value<5;tab.value++){
      assert.equal(activeTeams.value.length,2);
      for(const {trip,request,cards} of activeTeams.value){
        assert.deepEqual(request,schedules.tripRequest(data.members,trip));
        assert.equal(cards.length,3);
        cards.forEach((card,i)=>{
          const m=request.team[i],guest=i===trip.guest;
          assert.deepEqual([card.id,card.shiny,card.name],[m.id,m.shiny,'P'+m.id]);
          assert.equal(card.badgeText,guest?(en?'Guest':'借入'):'');
          const lines=card.subText.split('\n');
          assert.match(lines.pop(),en?/^Taste .+\+\d/:/^口味 .+\+\d/);
          assert.deepEqual(lines,m.shiny?[(en?'Shiny Dex':'异色图鉴')+' +'+m.shinyBonus+'%']:[]);
          seen.add(guest?'guest':m.shiny?'shiny':'regular');
        });
      }
    }
  }
  assert.deepEqual(seen,new Set(['guest','shiny','regular']));
});

test('early reward priorities always resolve to a published day for the selected bays and profile',()=>{
  const {changeGoal,changeArm,applied,bays,side,day,profiles,options}=dailyPage();
  const openings=[...new Set(Object.values(data.days).map(r=>r.screen))];
  for(let m=1;m<=63;m++){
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
          bays.value=Array.from(s,n=>schedules.caves[n]).reverse();
          const actual=available(s)?i:0;
          assert.equal(applied.value,actual);
          assert.equal(day.value.id,schedules.scheduleId(m,actual,arm,s));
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
