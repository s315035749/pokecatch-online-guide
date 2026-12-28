import test from 'node:test';
import assert from 'node:assert/strict';
import table from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import {alternatives,cardsFor,replayAvailable,reviewedTable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {lineup,qualified} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {trainingOptions} from '../docs/.vitepress/theme/utils/eliteTraining.mjs';

const data=reviewedTable(table,'0.6.342');
const chroma=id=>({id,encounter:'chroma',tier:0});
test('the compact table has 554 first clears and 63 independent rematches',()=>{
  assert.equal(data.game,'0.6.341');
  assert.equal(data.simulator.version,'0.6.342');
  const keys=Object.keys(data.plans.small);
  assert.equal(keys.length,617);
  assert.equal(keys.filter(k=>k.endsWith('/repeat')).length,63);
  let total=0,gaps=0,start=0;
  for(const key of keys){
    const [encounter,id,tier,repeat]=key.split('/');
    const target={id:encounter==='league'?id:Number(id),tier:Number(tier),encounter};
    if(encounter==='chapterRaid')Object.assign(target,{tier:0,shinyFoe:tier==='1'});
    const {groups,friends}=cardsFor(data,target,'small',!!repeat);
    assert.equal(groups.length,key==='chroma/383/0'?30:20,key);
    total+=groups.length;
    gaps+=Number(groups.length<20);
    start+=Number(groups[0][0].layer===0);
    assert.deepEqual(groups.map(g=>g[0].id),data.plans.small[key].map(g=>g[0]));
    const sets=new Set();
    for(const [i,g] of groups.entries()){
      const first=g[0],members=lineup(first.request.team);
      sets.add(members);
      if(i&&first.layer===0)assert.equal(groups[i-1][0].layer,0);
      for(const b of [...g,...(friends.get(first.id)??[])]){
        assert.equal(lineup(b.request.team),members);
        assert.equal(b.request.team.filter(m=>m.eliteGuest).length,repeat||encounter==='roam'?0:1,key);
        assert.ok(qualified(target,b));
        assert.ok(b.request.team.every(m=>m.shiny));
        assert.equal(replayAvailable(data,'0.6.342',b),Boolean(b.replaySeed));
      }
    }
    assert.equal(sets.size,groups.length,key);
  }
  assert.deepEqual([total,gaps,start],[12350,0,576]);
});

test('the owned roster filters never fall back to the original list when empty',()=>{
  const view=filter=>cardsFor(data,chroma(383),'small',false,filter);
  assert.ok(view('plus').groups.length>0);
  assert.equal(view('starter').groups.length,0);
  assert.equal(view('all').groups.length,30);
  assert.equal(view('pool').groups.length,27);
  assert.equal(view('plus').groups.length,12);
  assert.deepEqual(view('original').groups.map(g=>g[0].id),data.plans.small['chroma/383/0'].map(g=>g[0]));
  const core=new Set([72481,248,376,462,55501,289,589,445]);
  const list=cardsFor(data,chroma(150),'small',false,'starter');
  assert.ok(list.groups.length);
  for(const [b] of list.groups)assert.ok(b.request.team.every(m=>m.eliteGuest||core.has(m.id)));
});

test('Xerneas reuses only the matched seed window and the simulation receives each measured build',()=>{
  const {groups}=cardsFor(data,chroma(716),'small',false);
  const team=groups.find(([b])=>b.replaySeed===580003001);
  assert.deepEqual(team.map(b=>b.wins),[570,638]);
  for(const [i,b] of team.entries()){
    const {request}=teamSimulation({version:1,request:b.request});
    assert.equal(request.seed,580003001);
    assert.equal(request.runs,1000);
    assert.deepEqual(request.team,b.request.team);
    assert.ok(request.team.every(m=>m.shinyBonus===(m.eliteGuest||i?20:18)));
  }
});

test('Landorus III offers the higher win rate without moving teams out of source order',()=>{
  const stage=cardsFor(data,{id:645,tier:3},'small',false);
  assert.equal(stage.groups.length,20);
  const pair=alternatives(stage);
  assert.deepEqual(pair.map(({index,build:b})=>[index,b.wins,b.n,b.measured]),
    [[0,22,1000,'0.6.342'],[3,200,200,'0.6.342']]);
  assert.ok(pair.every(x=>replayAvailable(data,'0.6.342',x.build)));
});

test('allow independently proven builds and keep unavailable encounters locked',()=>{
  const [low,full]=cardsFor(data,chroma(383),'small',false).groups[0];
  assert.deepEqual([low.wins,low.measured,full.wins,full.measured],[686,'0.6.342',890,'0.6.341']);
  assert.equal(replayAvailable(data,'0.6.342',low),true);
  assert.equal(replayAvailable(data,'0.6.342',full),true);
  assert.equal(replayAvailable(data,'0.6.342',{...full,replaySeed:0}),false);
  const restored=cardsFor(data,{id:144,tier:0,encounter:'zone'},'small',false);
  assert.ok(restored.groups.every(([b])=>b.request.zoneApproach&&replayAvailable(data,'0.6.342',b)));
  assert.equal(replayAvailable(data,'0.6.342',{...restored.groups[0][0],replaySeed:undefined}),false);
  assert.equal(data.teams.length,12636);
  assert.equal(data.teams.filter(b=>replayAvailable(data,'0.6.342',b)).length,12636);
  assert.equal(data.teams.filter(b=>b.zoneApproach).length,380);
  assert.equal(data.teams.filter(b=>b.measured==='0.6.342').length,1010);
});

test('Primal Kyogre alternatives retain exact training settings and do not suggest reversing prior training',()=>{
  const {groups,friends}=cardsFor(data,chroma(73821),'small',false);
  for(const en of [false,true]){
    const locale={t:(zh,english)=>en?english:zh,pokeName:String,regionName:String};
    const late=[];
    for(const [index,g] of groups.entries()){
      const {rows,builds}=trainingOptions(g,friends.get(g[0].id),locale,data.regions);
      assert.ok(!g[0].requirements?.early);
      for(const row of rows)for(const {build:b} of row.options){
        assert.equal(row.label.includes(en?'Plan ahead':'提前规划'),!!b.requirements?.early);
      }
      if(index>=3)late.push(...builds.filter(b=>b.request.team.some(m=>!m.eliteGuest&&m.shinyBonus<20)));
    }
    assert.equal(late.length,43);
    assert.equal(late.filter(b=>b.requirements?.early).length,11);
    assert.equal(late.filter(b=>b.requirements?.extra).length,9);
    assert.equal(late.filter(b=>b.requirements?.early&&b.requirements.extra).length,3);
    assert.equal(late.filter(b=>!b.requirements).length,26);
    assert.ok(late.every(b=>b.n===1000&&b.measured==='0.6.342'&&replayAvailable(data,'0.6.342',b)));
    const example=late.find(b=>b.wins===533);
    assert.ok(example.requirements.early.includes(644));
    assert.equal(example.request.team.find(m=>m.id===644).shinyBonus,6);
    assert.equal(example.request.team.find(m=>m.eliteGuest).shinyBonus,20);
  }
});

test('the browser gets no identifying evidence or research keys',()=>{
  assert.doesNotMatch(JSON.stringify(table),/\b(?:uid|order|raw|signature|evidence|firstSeed|attempted|P1-S-|tf21-|ef26-|uid26-|tier28-)\b/i);
});
