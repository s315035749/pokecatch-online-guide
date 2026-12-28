import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
import * as vue from 'vue';
import {compileScript,parse} from 'vue/compiler-sfc';
import * as renderer from 'vue/server-renderer';
import table from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import world from '../docs/.vitepress/data/world-teams.json' with {type:'json'};
import rules from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import * as simulation from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {cardsFor,reviewedTable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {trainingOptions} from '../docs/.vitepress/theme/utils/eliteTraining.mjs';

const data=reviewedTable(table,'0.6.342');
const filename='EliteLineup.vue';
const file=new URL('../docs/.vitepress/theme/components/'+filename,import.meta.url);
const {descriptor}=parse(readFileSync(file,'utf8'),{filename});
const {content}=compileScript(descriptor,{id:'member-dex',inlineTemplate:true,templateOptions:{ssr:true}});
const compile=new Function('module','require',transformSync(content,{format:'cjs'}).code);

function lineup(t){
  const imports={vue,'vue/server-renderer':renderer,'../utils/i18n':{useLocale:()=>({t,pokeName:String})},
    '../utils/teamSimulation.mjs':simulation,'../../data/win-rules.json':rules,
    '../utils/sprite':{shinySpriteUrl:String,pokemonSpriteUrl:String},'../utils/quickDex':{},
    './BoxMoveSettings.vue':{moveName:String}};
  const mod={exports:{}};
  compile(mod,key=>imports[key]);
  return async(team,props={compact:true})=>{
    const html=await renderer.renderToString(vue.h(mod.exports.default,{team,...props}));
    const slots=html.match(/<li\b.*?<\/li>/gs);
    assert.equal(slots.length,team.length);
    return slots.map(s=>s.replace(/<[^>]*>/g,''));
  };
}

for(const lang of ['zh','en']){
  const t=(zh,en)=>lang==='zh'?zh:en;
  const render=lineup(t);
  const dex=t('异色图鉴','Shiny Dex'),loan=t('借入','Loan');
  test('measured builds use their own slot values and loan identities '+lang,async()=>{
    for(const [id,expected] of [[73831,[[841,20,20]]],[150,[[879,6,8],[971,6,20]]]]){
      const [group]=cardsFor(data,{id,tier:0,encounter:'chroma'},'small',false).groups;
      assert.equal(group.length,expected.length);
      for(const [i,build] of group.entries()){
        const [wins,own,guest]=expected[i];
        assert.deepEqual([build.wins,build.n],[wins,1000]);
        const {team}=build.request;
        const slots=await render(team);
        for(const [j,m] of team.entries()){
          assert.ok(slots[j].includes(dex+' +'+(m.eliteGuest?guest:own)+'%'));
          assert.equal(slots[j].includes(loan),!!m.eliteGuest);
          assert.ok(slots[j].includes(t('口味','Taste')));
        }
      }
    }
  });

  test('zero, regular, capture and fixed shield bonuses stay distinct '+lang,async()=>{
    const base={id:248,level:100,rank:5,shiny:true,shinyBonus:0};
    const plain={...base,shiny:false,shinyBonus:20};
    const [zero,normal]=await render([base,plain]);
    assert.ok(zero.includes(dex+' +0%'));
    assert.ok(normal.includes(t('普通色','Regular')));
    assert.doesNotMatch(normal,/图鉴|Dex|20%/);
    const [shield,regular]=await render([{...base,shinyBonus:6},plain],{shield:true});
    assert.ok(shield.includes('10%'));
    assert.doesNotMatch(shield,/图鉴|Dex|6%|口味|Taste/);
    assert.doesNotMatch(regular,/%|图鉴|Dex/);
    for(const {team} of world.capture){
      const slots=await render(team,{});
      for(const [j,m] of team.entries())assert.ok(slots[j].includes(dex+' +'+m.shinyBonus+'%'));
    }
  });
}

test('all stages expose every measured build without a fixed team-wide Dex label',()=>{
  const seen=new Set(),locale={t:zh=>zh,pokeName:String,regionName:String};
  for(const key of Object.keys(data.plans.small)){
    const [encounter,id,tier,repeat]=key.split('/');
    const target={encounter,id:encounter==='league'?id:Number(id),tier:Number(tier)};
    if(encounter==='chapterRaid')Object.assign(target,{tier:0,shinyFoe:tier==='1'});
    const {groups,friends}=cardsFor(data,target,'small',!!repeat);
    for(const group of groups){
      const {fixed,rows,builds}=trainingOptions(group,friends.get(group[0].id),locale,data.regions);
      assert.doesNotMatch(fixed.join(' '),/图鉴/);
      if(builds.length>1)assert.deepEqual(rows.flatMap(r=>r.options.map(o=>o.build.id)),builds.map(b=>b.id));
      for(const b of builds){
        seen.add(b.id);
        const members=data.teams[b.id].team.map(i=>data.members[i]);
        assert.deepEqual(b.request.team,members);
        assert.ok(members.every(m=>!m.shiny||Number.isFinite(m.shinyBonus)));
        assert.equal(members.filter(m=>m.eliteGuest).length,repeat||encounter==='roam'?0:1,key);
      }
    }
  }
  assert.equal(seen.size,data.teams.length);
});
