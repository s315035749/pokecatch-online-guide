import test from 'node:test';
import assert from 'node:assert/strict';
import base from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import measured from '../docs/.vitepress/data/elite-measured.json' with {type:'json'};
import study from '../docs/.vitepress/data/elite-target-cost.json' with {type:'json'};
import grid from '../docs/.vitepress/data/elite-grid.json' with {type:'json'};
import {stageTarget} from './import-elite-training.mjs';
import {measuredTable} from '../docs/.vitepress/theme/utils/eliteMeasured.mjs';
import {reviewedTable,replayAvailable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {qualified} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {eligibleTraining,recommendedCards,sourceTeams,publicTeams} from '../docs/.vitepress/theme/utils/eliteWinTabs.mjs';

const raw=measuredTable(base,measured);
const table=reviewedTable(raw,study.version);
const args=s=>[table,stageTarget(s),s.endsWith('/repeat'),study,study.version,grid];
const view=s=>publicTeams(...args(s));
const rows=v=>v.tiers.flatMap(t=>t.options);
const first=v=>v.initial.options[0];
const guest=b=>b.request.team.find(m=>m.eliteGuest);
const starting=b=>b.request.team.every(m=>m.shinyBonus===(m.eliteGuest?8:6));
const margin=(a,b)=>a.wins*b.n-b.wins*a.n;
const eq=assert.deepEqual;

test('every slot needs actual Lv. 100 and independent legal shiny bonuses',()=>{
  const team=first(view('elite/145/1').cards[0].variants[0]).request.team;
  eq(team.map(m=>m.shinyBonus),[8,6,6,6,6,6]);
  assert(eligibleTraining(team));
  assert(!eligibleTraining(team.slice(1)));
  for(const [i,m] of team.entries()){
    for(const level of [99,101,undefined,'100'])assert(!eligibleTraining(team.with(i,{...m,level})));
    for(const shinyBonus of [0,m.eliteGuest?6:4,9,21,22,undefined,'10'])
      assert(!eligibleTraining(team.with(i,{...m,shinyBonus})));
    for(let shinyBonus=m.eliteGuest?8:6;shinyBonus<=20;shinyBonus+=2)
      assert(eligibleTraining(team.with(i,{...m,shinyBonus})));
  }
});

test('a missing level-qualified loan cannot lend its permission or result to a different source',()=>{
  const [card]=sourceTeams(...args('elite/145/1')).cards;
  const path=card.variants[0],only=path.tiers.find(t=>t.options[0].id==='trial-11');
  const low={...path,tiers:[only],initial:only};
  assert(!eligibleTraining(first(low).request.team));
  eq(recommendedCards([{...card,variants:[low]}]),[]);
  const [restricted]=recommendedCards([{...card,variants:[low,...card.variants.slice(1)]}]);
  assert(restricted.variants.every(v=>v.needsOwn));
  eq(restricted.condition,card.condition);
  eq(restricted.condition.id,76);
  const empty=view('chapterRaid/70801/0');
  eq([empty.cards.length,empty.missing],[0,20]);
});

test('Zapdos I keeps the signed 505, same-rate trade-offs, conditional Golem and cheaper 112',()=>{
  const {cards}=view('elite/145/1');
  eq(cards.length,20);
  const c=cards[0], [main,own,other]=c.variants;
  eq([c.group,c.condition.id,c.condition.shiny],[9396,76,true]);
  eq(c.variants.map(v=>[v.guest,v.needsOwn,first(v).wins,first(v).lead]),[
    [76,false,505,0],[undefined,true,504,1],[72481,true,580,1]]);
  assert(starting(first(main)));
  eq(main.tiers.filter(t=>t.options.length>1).map(t=>[t.label,t.options.map(b=>guest(b).shinyBonus)]),
    [['69.5%',[8,20]],['99.4%',[20,8]]]);
  assert(own.more.some(t=>t.wins===112));
  assert(!rows(own).some(b=>b.id==='trial-25'));
  eq(first(other).request.team.map(m=>m.id),[76,72481,55501,248,462,445]);
  const [fourth]=view('elite/145/4').cards;
  eq(fourth.variants.map(v=>[v.version,v.guest,first(v).wins]),[
    ['0.6.35',76,33],['0.6.353',76,717],['0.6.353',72481,567],['0.6.353',undefined,678]]);
  eq(fourth.variants[1].tiers.map(t=>t.wins),[104,542,717,975]);
});

test('measured defaults save Dex first and feeding before standard gems without losing the old rate',()=>{
  const v=view('elite/716/1').cards.find(c=>c.group===10496).variants[0];
  const low=rows(v).find(b=>b.wins===20);
  const full=rows(v).find(b=>b.wins===321);
  eq(guest(low),guest(full));
  eq(guest(first(v)).shinyBonus,8);
  eq([first(v).wins,first(v).n,first(v).cost.slice(0,5),low.cost.slice(0,5)],
    [109,1000,[0,0,0,0,5],[0,0,5,40,0]]);
  eq(full.cost,first(v).cost);
  for(const [s,g,n] of [['chroma/146/0',219,961],['chroma/150/0',240,817]]){
    const row=first(view(s).cards.find(c=>c.group===g).variants[0]);
    assert(starting(row));
    eq(row.wins,n);
  }
  for(const c of view('mega/71501/0').cards.filter(c=>[0,2,3,4].includes(c.group)))
    assert(starting(first(c.variants[0])));
});

test('the starting panel may be the second option of an exact measured tie',()=>{
  const [card]=sourceTeams(...args('elite/145/1')).cards;
  const path=card.variants[0],tie=path.tiers.find(t=>t.label==='99.4%');
  const scoped={...path,tiers:[tie],initial:tie,visible:[tie],more:[]};
  const [result]=recommendedCards([{...card,variants:[scoped]}]);
  eq(first(result.variants[0]).id,'trial-94');
  eq(rows(result.variants[0]).map(b=>b.id),['trial-94','trial-101']);
  eq(tie.options.map(b=>b.id),['trial-101','trial-94']);
});

test('historical display needs a reviewed snapshot and never grants cross-version replay',()=>{
  const snapshot={gameVersion:'0.6.354',build:'94ea9c5723',sha256:'a1d85fb417e219a91033558c1585adf8fa86c87c79a43aa329e50549142d033f'};
  const exact=reviewedTable(raw,snapshot.gameVersion,snapshot);
  assert(exact);
  for(const change of [{build:'other'},{sha256:'other'},{gameVersion:'0.6.353'}])
    assert(!reviewedTable(raw,snapshot.gameVersion,{...snapshot,...change}));
  assert(!reviewedTable(raw,snapshot.gameVersion));
  assert(!reviewedTable(raw,'unknown',snapshot));
  const [zap]=publicTeams(exact,stageTarget('elite/145/1'),false,study,snapshot.gameVersion,grid).cards;
  eq([zap.group,first(zap.variants[0]).measured],[9396,'0.6.351']);
  const old=first(view('chroma/649/0').cards.find(c=>c.group===1360).variants[0]);
  eq(old.measured,'0.6.341');
  assert(!replayAvailable(exact,snapshot.gameVersion,old));
});

test('617 scenes preserve signed parents, every accessible tab, all ownership gates and rate floors',()=>{
  let cards=0,missing=0,empty=0,total=0,archive=0,misordered=0,starterCases=0;
  const exceptions=[];
  const stages=Object.keys(table.plans.small);
  eq(stages.length,617);
  for(const s of stages){
    const source=sourceTeams(...args(s)),result=view(s);
    const byKey=new Map(source.cards.map(c=>[c.key,c]));
    const position=c=>['regular','legend','unknown'].indexOf(c.category)*10+c.extra;
    const sorted=result.cards.map(position);
    eq(sorted,sorted.toSorted((a,b)=>a-b),s);
    if(source.cards.some((c,i)=>c.category==='regular'&&source.cards.slice(0,i).some(a=>a.category==='legend')))misordered++;
    eq(result.hasRepeat,source.hasRepeat);
    eq(result.cards.length+result.missing,byKey.size);
    eq(new Set(result.cards.map(c=>c.key)).size,result.cards.length);
    archive+=source.cards.flatMap(c=>c.variants.flatMap(rows)).length;
    cards+=result.cards.length;
    missing+=result.missing;
    if(!result.cards.length)empty++;
    for(const c of result.cards){
      const parent=byKey.get(c.key);
      assert(!c.variants[0].needsOwn);
      for(const v of c.variants){
        const prev=parent.variants.find(p=>p.key===v.key);
        eq(v.needsOwn,prev.needsOwn);
        if(v.needsOwn)eq(c.condition,parent.condition);
        if(s.endsWith('/repeat')||s.startsWith('roam/'))assert(!v.guest);
        assert(v.visible.includes(v.initial));
        eq(new Set([...v.visible,...v.more]),new Set(v.tiers));
        const selected=first(v);
        assert(margin(selected,first(prev))>=0,s);
        const candidates=rows(v);
        const prior=rows(prev).filter(b=>eligibleTraining(b.request.team));
        const old=prior.find(b=>margin(b,first(prev))===0)??prior[0];
        if(prior.some(b=>starting(b)&&margin(b,first(prev))>=0))assert(starting(selected),s);
        if(guest(old)?.shinyBonus>8 && old.request.team.some(m=>!m.eliteGuest&&m.shinyBonus>6)
          && candidates.some(b=>starting(b)&&margin(b,old)>=0)){
          starterCases++;
          assert(starting(selected),String(c.group));
        }
        for(const b of candidates){
          total++;
          assert(eligibleTraining(b.request.team));
          assert(qualified(stageTarget(s),b));
          assert(!replayAvailable(table,study.version,b));
          eq(b,rows(prev).find(p=>p.id===b.id));
          if(!b.cost)continue;
          const cheaper=a=>a.cost&&b.cost.map((x,i)=>x-a.cost[i]).find(n=>n!==0)<0;
          if(JSON.stringify(guest(b))===JSON.stringify(guest(old))&&cheaper(old)&&margin(b,old)>=0)exceptions.push(c.group);
          if(JSON.stringify(guest(b))===JSON.stringify(guest(selected))&&margin(b,selected)>=0)
            assert(!cheaper(selected),String(c.group));
        }
      }
    }
  }
  eq([archive,cards,missing,empty,total,misordered,starterCases],[49764,11917,433,10,41779,58,225]);
  // Includes six rank-only defaults already removed by the early dominance prototype.
  eq([...new Set(exceptions)].sort((a,b)=>a-b),
    [537,870,997,1018,1019,1172,1311,1369,1412,1414,1580,1686,1698,10496]);
});
