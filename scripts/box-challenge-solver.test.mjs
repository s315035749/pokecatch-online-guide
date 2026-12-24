import assert from 'node:assert/strict';
import test from 'node:test';
import {example,nodeSolver} from './box-elite-example.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {challengeRegion,eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {candidates,battleDetails} from '../docs/.vitepress/theme/utils/eliteBoxCandidates.mjs';
import {orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {available} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {prepare,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const input=target=>({...example(),target,context:{simulation:true}});
const zone={id:150,tier:0,encounter:'zone'};
const roam={id:243,tier:0,encounter:'roam'};
const mega={id:71501,tier:0,encounter:'mega'};
const chroma={...zone,encounter:'chroma'};
const chapter={id:70181,tier:0,encounter:'chapterRaid',shinyFoe:false};
const league={id:'sinnoh',tier:2,encounter:'league'};
const classic={id:150,tier:1};

test('an owned Mega Abomasnow currently on expedition can face shiny Kyogre and every encounter type',()=>{
  const member={id:74601,level:100,shiny:true,rank:5};
  const box=pickBox({mons:[{id:73341,level:100}],under:{slots:[{mons:[member,{...member,lent:true}]}]}});
  assert.equal(box.mons.length,2);
  for(const target of [{...chroma,id:382},zone,roam,mega,chapter,league,classic]){
    const {scope,gate}=eliteScope({...input(target),box});
    assert.equal(gate.available,2);
    const team=orderedTeam(scope,{order:['21:1']});
    assert.equal(team.status,'ready');
    assert.equal(team.team[0].id,74601);
    assert.equal(orderedTeam(scope,{order:['21:0','21:1']}).reason,'MEGA_LIMIT');
  }
  assert.equal(box.mons[1].source,'under');
});

test('guide requests select an exact encounter and region without changing real entry',()=>{
  for(const encounter of ['zone','roam','mega','chroma','chapterRaid','league','elite']){
    for(const row of available[encounter]){
      const target={id:row.id,tier:['league','elite'].includes(encounter)?1:0};
      if(encounter!=='elite')target.encounter=encounter;
      if(encounter==='chapterRaid')target.shinyFoe=row.shinyOnly;
      assert.equal(challengeRegion(target),row.region);
      const {scope,gate}=eliteScope(input(target));
      assert.equal(gate.region,row.region);
      const {condition}=orderedTeam(scope,{order:['21:0']});
      const {id,...fields}=target;
      assert.deepEqual(condition,{mode:'elite',target:id,...fields,night:scope.night,autoSwitch:true});
      if(encounter!=='elite')assert.equal(eliteScope({...example(),target}).reason,'INVALID_TARGET');
    }
  }
  assert.equal(challengeRegion(null),'');
  for(const t of [zone,chroma,classic])for(const forme of [386,38601,38602,38603]){
    const target={...t,id:386,forme};
    const {scope}=eliteScope(input(target));
    assert.equal(orderedTeam(scope,{order:['21:0']}).condition.forme,forme);
    assert.equal(eliteScope({...example(),target}).reason,'INVALID_TARGET');
  }
});

test('reject wrong tiers, rosters, colours and forms before scheduling',()=>{
  for(const target of [null,{...zone,id:243},{...zone,tier:1},{...zone,encounter:'gym'},
    {...roam,id:150},{...mega,id:150},{...league,tier:0},{...league,tier:6},{...league,id:150},
    {...chapter,shinyFoe:0},{...chapter,shinyFoe:undefined},{...chapter,id:74481},
    {...chroma,tier:5},{...chroma,shinyFoe:true},{...zone,forme:386},{...zone,id:386,forme:1},
    {id:64901,tier:1},{...zone,encounter:'elite'}]){
    assert.equal(eliteScope(input(target)).reason,'INVALID_TARGET',JSON.stringify(target));
  }
  const q=input(league);
  q.box.linkTo='sinnoh';
  q.box.mons[2].away=true;
  q.box.mons[2].source='daycare';
  q.box.mons[9].away=true;
  assert.deepEqual(eliteScope(q).pool.map(m=>m.key),['21:2','21:9']);
  delete q.box.linkTo;
  assert.deepEqual(eliteScope(q).missing,['linkTo']);
});

test('ordinary teams permit two colours and multiple legends while sharing the Mega and exclusion rules',()=>{
  const box=pickBox({mons:[25,25,150,151,643,64602,72141,72481].map((id,i)=>({id,level:100,shiny:i===0}))});
  for(const target of [zone,roam,chapter,league,classic,mega,chroma]){
    const {scope}=eliteScope({...input(target),box});
    const pair=(a,b)=>orderedTeam(scope,{order:[a,b].map(i=>'21:'+i)}).reason;
    const ordinary=[zone,roam,chapter].includes(target);
    assert.equal(pair(0,1),ordinary?undefined:'DUPLICATE_FAMILY');
    assert.equal(pair(2,3),ordinary?undefined:'LEGEND_LIMIT');
    assert.equal(pair(4,5),'TEAM_APART');
    assert.equal(pair(6,7),'MEGA_LIMIT');
    assert.equal(pair(0,0),'DUPLICATE_INDIVIDUAL');
  }
});

test('rank across all League legs but field the first opponents using the standalone reference',()=>{
  for(const leagueRow of available.league){
    const {scope,pool}=eliteScope(input({...league,id:leagueRow.id}));
    // Use the existing standalone battle entry directly as an independent check.
    const direct={...scope,mode:'league'};
    const [first]=candidates(direct,pool,24);
    const {condition,team}=orderedTeam(direct,first);
    const model=prepare({...condition,team});
    const mean=xs=>xs.reduce((a,b)=>a+b)/xs.length;
    assert.equal(model.groups.length,leagueRow.chapters.length);
    for(const [i,p] of first.profiles.entries()){
      const stages=model.groups.map(g=>mean(g.monsters.map(m=>m.options[i].value)));
      assert.deepEqual(p.stages,stages);
      assert.equal(p.value,mean(stages));
    }
    const slots=model.groups[0].slots;
    const score=i=>mean(model.pairs.slice(0,slots).map(row=>row[i].value));
    const indices=team.map((_,i)=>i).sort((a,b)=>score(b)-score(a));
    const result=battleDetails(direct,first);
    assert.deepEqual(result.opening,indices.map(i=>first.order[i]));
    assert.equal(result.openingSlots,slots);
    assert.deepEqual(battleDetails({...direct,autoSwitch:false},first).opening,first.order);
  }
});

test('standalone capture plans supply the per-throw probability, not the win rate',()=>{
  for(const [target,expected] of [[zone,3/255],[roam,0.04],[mega,0.01],[chroma,0.01],[chapter,undefined]]){
    const {scope}=eliteScope(input(target));
    const result=battleDetails({...scope,mode:target.encounter},{order:['21:0']});
    assert.equal(result.catchRate,expected);
  }
});

test('worker verifies each encounter as elite and reports conditional capture only',async()=>{
  const solver=nodeSolver();
  try{
    for(const target of [zone,roam,mega,chroma,league,chapter,{...chapter,shinyFoe:true},
      {...classic,id:386,forme:38601},{...chroma,id:386,forme:38602}]){
      const request=input(target);
      const report=await solver.start({...request,maxOrders:3}).result;
      assert.equal(report.status,'complete',JSON.stringify(target));
      for(const plan of report.plans){
        const {condition,team}=orderedTeam(eliteScope(request).scope,plan);
        assert.equal(condition.mode,'elite');
        assert.deepEqual(plan.condition,condition);
        const model=prepare({...condition,team});
        if(target.forme)assert.equal(model.foes[0].id,target.forme);
        if(target===league)assert.equal(model.groups.length,5);
        const check=simulateBatch({...condition,team,seed:23001,runs:100});
        assert.equal(plan.selected.wins,check.wins);
        const expected={zone:3/255,roam:0.04,mega:0.01,chroma:0.01}[target.encounter];
        assert.equal(plan.catchRate,expected);
        if(expected)assert.deepEqual([plan.counts.throws,plan.counts.caught],[null,null]);
      }
    }
  }finally{await solver.close()}
});
