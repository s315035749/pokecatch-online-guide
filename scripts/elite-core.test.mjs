import { test } from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/elite-core.json' with {type:'json'};
import bosses from '../docs/.vitepress/data/legend-challenges.json' with {type:'json'};
import release from '../docs/.vitepress/data/legend-elite-v1.json' with {type:'json'};
import { withEliteRelease } from '../shared/elite-release.mjs';
import leagues from '../docs/.vitepress/data/league-challenges.json' with {type:'json'};
import raids from '../docs/.vitepress/data/mega-raid-challenges.json' with {type:'json'};
import chapters from '../docs/.vitepress/data/chapter-mega-raids.json' with {type:'json'};
import world from '../docs/.vitepress/data/world-teams.json' with {type:'json'};
import { dexRequirements, stageId, profileId, lookup, simulation, isCapture, qualified, lineup } from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import { guideTarget } from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import { teamSimulation } from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import { shieldDay } from '../docs/.vitepress/theme/utils/worldBossShield.mjs';

const stages = new Map();
const levels = ['1','2','3','4','5'];
for (const [mode,list,diffs] of [
  ['boss',withEliteRelease(bosses.bosses,release),['0',...levels,'chroma']],
  ['league',leagues.leagues,levels],
  ['mega-raid',raids.bosses,['capture',...levels,'chroma']],
  ['chapter-mega-raid',chapters.bosses,['normal','shiny']]
]) {
  for (const row of list) for (const diff of diffs) {
    const target=guideTarget(mode,row,diff);
    if (target) stages.set(stageId(target),target);
  }
}

test('554 encounters and 63 separate rematches transfer only eligible measured teams',()=>{
  assert.equal(stages.size,554);
  assert.equal(Object.keys(data.plans.small).length,617);
  const tested=new Set();
  for(const [key,target] of stages) {
    assert.ok(data.plans.small[key],key);
    for (const p of Object.keys(data.plans)) for(const replay of [false,true]){
      const both=lookup(data,target,p,false,replay);
      if(replay&&!both.hasRepeat) continue;
      const owned=lookup(data,target,p,true,replay);
      assert.equal(new Set(both.groups.map(g=>g.key)).size,both.groups.length);
      const self=[];
      for(const group of both.groups) for(const id of group.builds) {
        const row=data.teams[id];
        assert.ok(qualified(target,row));
        const request=simulation(data,target,id);
        const guests=request.team.filter(m=>m.eliteGuest);
        assert.ok(guests.length<=1);
        if(!guests.length) self.push(id);
        if(replay || target.encounter==='roam') assert.equal(guests.length,0);
        assert.equal(lineup(request.team),group.key);
        if(tested.has(id)) continue;
        tested.add(id);
        assert.ok(row.lead>=0 && row.lead<6);
        assert.equal(request.team.length,6);
        if(isCapture(target)) assert.ok(row.wins>=row.balls && row.balls>=row.stored);
        const transfer=teamSimulation({version:1,request});
        assert.deepEqual(transfer.request.team.map(m=>[m.id,m.shiny,m.rank,m.shinyBonus,m.up,m.h,m.ban]),
          request.team.map(m=>[m.id,m.shiny,m.rank,m.shinyBonus,m.up,m.h,m.ban]));
      }
      assert.deepEqual(new Set(owned.groups.flatMap(g=>g.builds)),new Set(self));
    }
  }
  assert.equal(tested.size,data.teams.length);
});

test('unrounded holdout thresholds cover all catch encounters and non-capture chapters',()=>{
  for(const encounter of ['zone','roam','mega','chroma','chapterRaid','league',undefined]){
    const minimum=['zone','roam','mega','chroma'].includes(encounter)?50:2;
    assert.equal(qualified({encounter},{wins:minimum,n:100}),true);
    assert.equal(qualified({encounter},{wins:minimum*1000-1,n:100000}),false);
    assert.equal(qualified({encounter},{wins:99,n:99}),false);
  }
});

test('starter options and higher-ranked versions share one card while distinct members remain available',()=>{
  const target={id:150,tier:1};
  const {groups}=lookup(data,target,'small',false,false);
  assert.ok(groups.length>2);
  const [low,high]=groups[0].builds.map(id=>data.teams[id]);
  assert.ok(low.cost[2]<high.cost[2] && low.wins<high.wins);
  assert.ok(low.team.map(i=>data.members[i]).every(m=>m.eliteGuest || (m.shiny&&data.initial.includes(m.id))));
  assert.deepEqual(lineup([{id:3,rank:1},{id:1}]),lineup([{id:1},{id:3,rank:5}]));
});

test('new owned capture teams clear the old gaps without a fallback to another stage',()=>{
  for(const id of [145,639,64901,717,718,73821,77191]){
    const target={id,tier:0,encounter:'chroma'};
    const owned=lookup(data,target,'small',true,false).groups;
    assert.ok(owned.length>=2,String(id));
    const builds=owned.flatMap(group=>group.builds).map(i=>data.teams[i]);
    assert.ok(builds.some(r=>r.wins*2>=r.n && r.n>=1000 && r.stored>0 &&
      r.team.every(m=>!data.members[m].eliteGuest && data.members[m].shinyBonus===6)),String(id));
  }
  const target={id:64901,tier:0,encounter:'chroma'};
  const empty={...data,plans:{small:{...data.plans.small,'chroma/64901/0':[]}}};
  assert.equal(lookup(empty,target,'small',false,false).groups.length,0);
  assert.equal(lookup(data,{id:-1,tier:1},'small',false,false).groups.length,0);
});

test('real high Dex tiers retain the loan panel and the qualified lower tier',()=>{
  const target={id:64901,tier:0,encounter:'chroma'};
  const [first]=lookup(data,target,'small',false,false).groups;
  const [low,high]=first.builds.map(i=>data.teams[i]);
  assert.deepEqual([low.wins,low.n,high.wins,high.n],[612,1000,777,1000]);
  for(const [row,bonus] of [[low,[18,6,18,16,18,18]],[high,[20,6,20,20,20,20]]]){
    const team=row.team.map(i=>data.members[i]);
    assert.deepEqual(team.map(m=>m.shinyBonus),bonus);
    assert.equal(team.find(m=>m.eliteGuest).id,637);
  }
  assert.deepEqual(lookup(data,{id:718,tier:0,encounter:'chroma'},'small',true,false).groups
    .flatMap(g=>g.builds.map(i=>data.teams[i])).filter(r=>r.wins===619&&r.n===1000)
    .map(r=>Math.max(...r.team.map(i=>data.members[i].shinyBonus))),[8]);
});

test('9 + 5 + X counts only selected partners and has a saved profile for every combination',()=>{
  const ids = new Set();
  for(let mask=0;mask<2**data.options.length;mask++){
    const selected=data.options.filter((_,i)=>mask&(1<<i)).reverse();
    const id=profileId('x',selected,data.options);
    assert.ok(data.plans[id]);
    ids.add(id);
  }
  assert.equal(ids.size,16);
  assert.equal(profileId('x',[],data.options),'small');
});
test('same region loan and owned Dex stay independent when switching builds in either direction',()=>{
  const sample={regions:{1:'sinnoh',2:'sinnoh',3:'sinnoh',4:'hoenn',5:'unova'}};
  const team=pct=>[1,2,3,4,5].map(id=>({id,shiny:id!==5,eliteGuest:id===1,
    shinyBonus:id===5?0:id===1?6:id===4?8:pct}));
  for(const pct of [6,12,6]){
    const {owned,loan}=dexRequirements(sample,team(pct));
    assert.deepEqual(loan,{region:'sinnoh',pct:6});
    assert.equal(owned.length,2);
    assert.deepEqual(owned.find(x=>x.pct===pct).regions,['sinnoh']);
    assert.deepEqual(owned.find(x=>x.pct===8).regions,['hoenn']);
  }
  assert.deepEqual(dexRequirements(sample,team(6).slice(4)),{owned:[],loan:null});
});

test('world shield guide recomputes as three disjoint teams for each roster',()=>{
  for(const [key,ids] of [['starter',data.initial],['bridge',data.small.slice(0,14)],['small',data.small]]){
    const raw=ids.map(code=>({id:Math.abs(code),key:code,shiny:code>0,level:100,rank:5}));
    const result=shieldDay(raw);
    const trips=world.shield[key];
    assert.equal(trips.length,3);
    assert.equal(new Set(trips.flatMap(t=>t.order)).size,Math.min(raw.length,18));
    assert.equal(trips.reduce((s,t)=>s+t.expected,0),result.expected);
  }
  assert.ok(world.capture[0].team.every(m=>m.shiny&&data.initial.includes(m.id)&&m.rank===2));
  assert.deepEqual(world.capture[0].team.map(m=>m.id),world.capture[1].team.map(m=>m.id));
  assert(world.capture.every(row=>row.n>=1000&&row.catchRate===.01));
});
