import test from 'node:test';
import assert from 'node:assert/strict';
import base from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import measured from '../docs/.vitepress/data/elite-measured.json' with {type:'json'};
import study from '../docs/.vitepress/data/elite-target-cost.json' with {type:'json'};
import {stageTarget} from './import-elite-training.mjs';
import {groupRosters,sourceTeams,rosterKey,teamClass,winTiers} from '../docs/.vitepress/theme/utils/eliteWinTabs.mjs';
import route from '../docs/.vitepress/data/core-route.json' with {type:'json'};
import {reviewedTable,cardsFor,replayAvailable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {measuredTable} from '../docs/.vitepress/theme/utils/eliteMeasured.mjs';
import {qualified} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {trainingChanges} from '../docs/.vitepress/theme/utils/eliteTraining.mjs';
import {candidates,details} from '../docs/.vitepress/theme/utils/eliteTargetCost.mjs';

const table=reviewedTable(measuredTable(base,measured),study.version);
// These receipt checks include archived training below the public minimum.
const list=s=>sourceTeams(table,stageTarget(s),s.endsWith('/repeat'),study,study.version).cards;
const builds=c=>c.tiers.flatMap(t=>t.options);
const ids=team=>team.map(m=>[m.id,m.shiny,!!m.eliteGuest]);
const equal=assert.deepEqual;
test('classify the entire team by exact form including the loan and unknown IDs',()=>{
  equal(teamClass([{id:248},{id:72481}]),'regular');
  equal(teamClass([{id:72481},{id:64602,eliteGuest:true}]),'legend');
  equal(teamClass([{id:76},{id:999999}]),'unknown');
});
test('compare rational rates before formatting and do not pool or duplicate equal training',()=>{
  const row=(wins,n,rank)=>({n,wins,request:{team:[{id:76,rank}]}});
  const a=row(101,200,1),b=row(505,1000,1),c=row(505,1000,2),d=row(1011,2000,1);
  const tiers=winTiers([a,b,c,d]);
  equal(tiers.map(t=>t.options),[[a,c],[d]]);
  equal(tiers.map(t=>t.label),['50.5%','50.55%']);
});
test('roster keys ignore loans and slot order but distinguish repeated forms, color and encounter',()=>{
  const team=[76,248,248,462,55501,445].map(id=>({id,shiny:true}));
  const moved=team.toReversed().map((m,i)=>({...m,eliteGuest:i===0}));
  const key=rosterKey('elite/145/1',false,team);
  equal(rosterKey('elite/145/1',false,moved),key);
  for(const change of [{id:72481},{shiny:false},{id:76}])
    assert.notEqual(rosterKey('elite/145/1',false,team.with(1,{...team[1],...change})),key);
  for(const [stage,night] of [['elite/145/2',false],['elite/145/1',true],['elite/145/1/repeat',false]])
    assert.notEqual(rosterKey(stage,night,team),key);
});
test('one roster keeps each order, guest slot and measured version isolated, regardless of input order',()=>{
  const {groups}=cardsFor(table,stageTarget('elite/145/1'),'small',false);
  const base=groups[0][0],original=base.request.team;
  const row=(id,team,measured=base.measured)=>({...base,id,measured,request:{team}});
  const self=row('self',original.map(m=>({...m,eliteGuest:false})));
  const reversed=row('reversed',original.toReversed());
  const old=row('old',original,'earlier');
  const other=row('other',original.with(0,{...original[0],id:70031}));
  const cards=groupRosters('elite/145/1',[{group:base.id,base,list:[self,base,reversed,old,other]}]);
  equal(cards.length,2);
  equal(cards[0].variants.map(v=>[v.initial.options[0].id,v.needsOwn]),
    [[base.id,false],['reversed',false],['old',false],['self',true]]);
  equal(cards[0].variants[1].initial.options[0].request.team,original.toReversed());
  equal(cards[1].variants[0].guest,70031);
  equal(cards[1].condition,null);
});
test('Zapdos day I keeps one number, the original loan first and one source per measured option',()=>{
  const cards=list('elite/145/1');
  equal(cards.length,20);
  const trio=cards[0].variants;
  equal(trio.map(v=>v.needsOwn),[false,true,true]);
  equal(cards[0].condition.id,76);
  assert(cards[0].condition.shiny);
  assert(!Object.hasOwn(route.members,76));
  equal(study.roster.slice(1).map(m=>route.starters.includes(m.id)),Array(5).fill(true));
  equal(trio.map(c=>[c.group,c.guest,c.initial.label,c.tiers.length,builds(c).length]),
    [[9396,76,'50.5%',69,71],[9396,undefined,'50.4%',28,28],[9396,72481,'58%',1,1]]);
  const source=[...candidates(study),study.alternative];
  const offered=trio.flatMap(builds);
  equal(offered.length,100);
  for(const r of source){
    const o=offered.find(b=>b.id==='trial-'+(r.id??r.index));
    if(100*r.wins<2*r.n){assert(!o);continue}
    equal([o.measured,o.wins,o.n,o.turns,o.lead,o.cost],[study.version,r.wins,r.n,r.turns,r.lead,r.cost]);
    equal(o.request.team,details(study,r).team);
    equal(o.request.team.map(m=>m.id),[76,72481,55501,248,462,445]);
  }
  equal(builds(trio[2])[0].lead,1);
  const ties=trio[0].tiers.filter(t=>t.options.length>1);
  equal(ties.map(t=>[t.label,t.options.map(o=>o.request.team[0].shinyBonus)]),[['69.5%',[8,20]],['99.4%',[20,8]]]);
  equal(ties[0].options.map(o=>o.cost[0]),[0,83]);
  equal(ties[1].options.map(o=>o.cost[2]),[2,5]);
  for(const s of ['elite/145/2','elite/145/5/repeat','chroma/145/0','elite/144/1'])
    assert(list(s).every(c=>c.variants.every(v=>!v.pilot)));
});
test('Xerneas keeps the real single-slot taste change, separately tested owned group and historical locks',()=>{
  const cards=list('chroma/716/0');
  equal(cards.length,20);
  equal(cards[0].condition.id,70031);
  assert(!Object.hasOwn(route.members,70031));
  const [borrow,own]=cards[0].variants;
  equal([borrow.needsOwn,own.needsOwn],[false,true]);
  equal([borrow.guest,own.guest],[70031,undefined]);
  equal([borrow.initial.label,borrow.tiers.length,own.tiers.length],['57.7%',20,2]);
  const from=borrow.initial.options[0],to=borrow.tiers.find(t=>t.label==='58.6%').options[0];
  const {fields}=trainingChanges(from.request.team,to.request.team,{t:a=>a,pokeName:String},String);
  equal(fields,[[],[],[],[],[],['taste']]);
  equal(builds(own).map(b=>b.wins),[637,769]);
  const [legacy]=list('chroma/649/0')[0].variants;
  equal([legacy.version,legacy.initial.wins,legacy.initial.n],['0.6.341',519,1000]);
  const b=legacy.initial.options[0];
  assert(!replayAvailable(table,study.version,b));
  assert(replayAvailable(table,'0.6.342',b));
});
test('617 stages preserve every source group, stable class order, isolated roles, valid scores and disabled replays',()=>{
  const stages=Object.keys(table.plans.small);
  equal(stages.length,617);
  const keys=new Set();
  let total=0,paths=0,rows=0;
  const conditional=[];
  for(const s of stages){
    const cards=list(s),target=stageTarget(s);
    const {groups}=cardsFor(table,target,'small',s.endsWith('/repeat'));
    const order=new Map(groups.map(([r],i)=>[r.id,i]));
    equal(new Set(cards.map(c=>c.group)),new Set(order.keys()),s);
    const sorted=[...cards].sort((a,b)=>(a.category==='legend')-(b.category==='legend')||order.get(a.group)-order.get(b.group));
    equal(cards.map(c=>c.key),sorted.map(c=>c.key),s);
    equal(cards.length,s==='chroma/383/0'?30:20);
    for(const card of cards){
      total++;
      assert(!keys.has(card.key));
      keys.add(card.key);
      assert.notEqual(card.category,'unknown');
      assert(!card.variants[0].needsOwn);
      if(card.condition)conditional.push([s,card.group,card.condition.id]);
      paths+=card.variants.length;
    }
    for(const c of cards.flatMap(card=>card.variants)){
      assert(c.visible.includes(c.initial));
      equal(new Set([...c.visible,...c.more]),new Set(c.tiers));
      equal(new Set(c.tiers.map(t=>t.label)).size,c.tiers.length);
      const identity=ids(c.initial.options[0].request.team);
      equal(identity.length,6);
      if(s.endsWith('/repeat')||s.startsWith('roam/'))assert(!c.guest);
      for(const b of builds(c)){
        rows++;
        equal(b.measured,c.version);
        equal(ids(b.request.team),identity);
        assert(qualified(target,b),s);
        assert(!replayAvailable(table,study.version,b));
      }
    }
  }
  equal([total,paths,rows],[12350,12353,35675]);
  equal(conditional.sort(),[['chroma/716/0',1554,70031],['elite/145/1',9396,76]]);
});
