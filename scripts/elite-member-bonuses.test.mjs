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
import {trainingComponents} from './training-components.mjs';
import {cardsFor,reviewedTable,replayAvailable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import * as training from '../docs/.vitepress/theme/utils/eliteTraining.mjs';
import {stageTarget} from './import-elite-training.mjs';

const data=reviewedTable(table,'0.6.342');
const filename='EliteLineup.vue';
const file=new URL('../docs/.vitepress/theme/components/'+filename,import.meta.url);
const {descriptor}=parse(readFileSync(file,'utf8'),{filename});
const {content}=compileScript(descriptor,{id:'member-dex',inlineTemplate:true,templateOptions:{ssr:true}});
const compile=new Function('module','require',transformSync(content,{format:'cjs'}).code);

function lineup(t){
  const imports=trainingComponents({t,pokeName:String},{'../../data/win-rules.json':rules,
    '../utils/sprite':{shinySpriteUrl:String,pokemonSpriteUrl:String},'../utils/quickDex':{}});
  const mod={exports:{}};
  compile(mod,key=>imports[key]);
  return async(team,props={compact:true})=>{
    const html=await renderer.renderToString(vue.h(mod.exports.default,{team,...props}));
    const slots=html.match(/<li\b.*?<\/li>/gs);
    assert.equal(slots.length,team.length);
    return slots;
  };
}

for(const lang of ['zh','en']){
  const t=(zh,en)=>lang==='zh'?zh:en;
  const render=lineup(t);
  const dex=t('异色图鉴','Shiny Dex'),loan=t('借入','Loan');
  test('compact slots retain levels, trained rank, actual feed, zero and disabled moves '+lang,async()=>{
    const team=Array.from({length:6},(_,rank)=>({id:376,level:50+rank,rank,shiny:true,
      shinyBonus:rank*2,taste:'',ban:[],...rank===0?{up:{},h:'',ban:['fixture-move']}:{}
    }));
    Object.assign(team[1],{taste:'atk',up:{atk:9.0377},h:'spa'});
    const slots=await render(team);
    for(const [rank,text] of slots.entries()){
      assert(text.includes('Lv.'+(50+rank)+'<') && text.includes('>R'+rank+'<'),text);
      assert(text.includes(dex+' +'+rank*2+'%'),text);
    }
    assert(slots[0].includes(t('口味未开','Taste off')));
    assert(slots[0].includes(t('禁用','Disable')+' fixture-move'));
    assert(slots[1].includes(t('物攻','Attack')+' +10%'));
    assert(slots[1].includes(t('特攻','Sp. Atk')+' −20%'));
  });
  test('measured builds use their own slot values and loan identities '+lang,async()=>{
    for(const [id,expected] of [[73831,[[841,20,20]]],[150,[[879,6,8],[971,6,20]]]]){
      const {groups,history}=cardsFor(data,{id,tier:0,encounter:'chroma'},'small',false);
      // These two frozen examples refer to the legacy measurements.
      const group=history.get(groups[0][0].id)??groups[0];
      assert.equal(group.length,expected.length);
      for(const [i,build] of group.entries()){
        const [wins,own,guest]=expected[i];
        assert.deepEqual([build.wins,build.n],[wins,1000]);
        const {team}=build.request;
        const slots=await render(team);
        for(const [j,m] of team.entries()){
          assert.ok(slots[j].includes(dex+' +'+(m.eliteGuest?guest:own)+'%'));
          assert.equal(slots[j].includes('aria-label="'+loan+'"'),!!m.eliteGuest);
          assert.ok(slots[j].includes('data-stat=') || slots[j].includes(t('口味未开','Taste off')));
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
    const source=t('异色固定','Fixed shiny bonus')+' +10%';
    assert.ok(shield.includes('title="'+source+'" aria-label="'+source+'"'));
    assert.match(shield,/shiny\.svg[^>]*>\(\+10%\)/);
    assert.doesNotMatch(shield.replace(/<[^>]*>/g,''),/固定|Fixed/);
    assert.doesNotMatch(shield,/图鉴|Dex|6%|口味|Taste|data-stat=/);
    assert.doesNotMatch(regular,/%|图鉴|Dex/);
    for(const {team} of world.capture){
      const slots=await render(team,{});
      for(const [j,m] of team.entries())assert.ok(slots[j].includes(dex+' +'+m.shinyBonus+'%'));
    }
  });
}

test('all stages expose every measured build without a fixed team-wide Dex label',()=>{
  const seen=new Set(),current=new Set(),locale={t:zh=>zh,pokeName:String,regionName:String};
  for(const key of Object.keys(data.plans.small)){
    const target=stageTarget(key),repeat=key.endsWith('/repeat');
    const {groups,friends,history}=cardsFor(data,target,'small',repeat);
    for(const group of groups){
      const id=group[0].id;
      const {fixed,rows,builds}=training.trainingOptions(group,friends.get(id),locale,data.regions);
      assert.doesNotMatch(fixed.join(' '),/图鉴/);
      if(builds.length>1)assert.deepEqual(rows.flatMap(r=>r.options.map(o=>o.build.id)),builds.map(b=>b.id));
      const updated=data.training?.groups[id];
      if(updated){
        assert.equal(updated.stage,key);
        assert.equal(builds.length,updated.builds.length);
        assert.ok(history.has(id));
      }
      for(const [i,b] of [...builds,...history.get(id)??[]].entries()){
        let record;
        if(b.training){
          record=updated.builds[i];
          assert.equal(b.id,i?id+'-'+i:id);
          assert.equal(replayAvailable(data,'0.6.342',b),false);
          current.add(b.id);
        }else{
          const legacy=Number(String(b.id).replace(/^old-/,''));
          seen.add(legacy);
          record=data.teams[legacy];
        }
        assert.deepEqual([b.n,b.wins,b.turns,b.night],[record.n,record.wins,record.turns,record.night]);
        const members=record.team.map(i=>data.members[i]);
        assert.deepEqual(b.request.team,members);
        assert.ok(members.every(m=>!m.shiny||Number.isFinite(m.shinyBonus)));
        assert.equal(members.filter(m=>m.eliteGuest).length,repeat||target.encounter==='roam'?0:1,key);
      }
    }
  }
  assert.equal(seen.size,data.teams.length);
  assert.equal(current.size,Object.values(data.training?.groups??{}).reduce((n,g)=>n+g.builds.length,0));
});
