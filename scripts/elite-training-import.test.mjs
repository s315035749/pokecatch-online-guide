import assert from 'node:assert/strict';
import test from 'node:test';
import table from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import {cardsFor,reviewedTable,replayAvailable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {trainingList,fullTraining} from '../docs/.vitepress/theme/utils/eliteTraining.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {convert,source,stageTarget} from './import-elite-training.mjs';

// Synthetic inputs exercise the adapter only. No battle or native save is loaded.
function example(stage='elite/716/1'){
  const group=table.plans.small[stage][0][0];
  const [ids,n,,,night,,,,approach]=table.builds[group];
  const team=ids.map(i=>({...table.members[i],uid:'private'}));
  const full={team,n,wins:n,turns:10*n,night:!!night,seed:555,source:'tests/mock.json',cost:{fixture:true},
    measured:source.version,build:source.build,sha256:source.sha256,zoneApproach:approach===1,replaySeed:123};
  const low={...full,team:team.map(m=>m.eliteGuest?m:{id:m.id,level:100,rank:0,shiny:true,shinyBonus:0,taste:'',ban:[]}),
    wins:n/2,turns:n*6};
  return {stage,group,status:'verified',reason:'fixture',builds:[low,full]};
}
const decode=table=>reviewedTable(table,'0.6.342');

test('all 617 historical stages transfer the chosen settings exactly, including approach and repeat',()=>{
  const data=decode(table),ids=new Set();
  let groups=0,change=0,full=0,approach=0;
  for(const stage of Object.keys(data.plans.small)){
    const result=cardsFor(data,stageTarget(stage),'small',stage.endsWith('/repeat'));
    for(const primary of result.groups){
      groups++;
      const builds=trainingList(primary,result.friends.get(primary[0].id));
      if(builds.length>1)change++;
      if(builds.every(fullTraining))full++;
      for(const b of builds){
        ids.add(b.id);
        assert(replayAvailable(data,'0.6.342',b));
        const {request}=teamSimulation({version:1,request:b.request});
        assert.deepEqual(request,b.request,stage+' '+b.id);
        if(request.zoneApproach)approach++;
      }
    }
  }
  assert.deepEqual([Object.keys(data.plans.small).length,groups,ids.size,change,full,approach],[617,12350,12636,150,12194,380]);
});

test('new rows start low, isolate replay permissions, and keep historical endpoints and filters',()=>{
  const first=example(),zero=example('mega/71501/0');
  assert.equal(zero.group,0);
  const partial={...example('elite/716/2'),status:'partial'};
  const blocked={...example('elite/716/3'),status:'blocked',builds:[]};
  const {table:next,report}=convert(table,[first,zero,first,partial,blocked]);
  assert.deepEqual(report.counts,{verified:2,partial:1,blocked:1,missing:12346});
  assert.doesNotMatch(JSON.stringify(next),/private|mock.json|fixture|replaySeed/);
  const data=decode(next);
  for(const row of [first,zero]){
    const view=cardsFor(data,stageTarget(row.stage),'small',false);
    const [low,high]=view.groups[0];
    assert.equal(low.id,row.group);
    assert.equal(low.request.team.find(m=>!m.eliteGuest).rank,0);
    assert.equal(low.request.team.find(m=>m.eliteGuest).shinyBonus,20);
    assert.equal(high.wins,high.n);
    assert(fullTraining(high));
    assert(!replayAvailable(data,'0.6.342',{...low,replaySeed:123}));
    assert(!replayAvailable(data,'0.6.35',high));
    assert(!('seed' in high.request));
    const old=view.history.get(row.group)[0];
    assert(replayAvailable(data,'0.6.342',old));
    assert.deepEqual(teamSimulation({version:1,request:old.request}).request,old.request);
  }
  for(const row of [partial,blocked])assert(!cardsFor(data,stageTarget(row.stage),'small',false).groups[0][0].training);
  assert.equal(cardsFor(data,stageTarget(first.stage),'small',false,'starter').groups[0][0].id,first.group);
});

test('admit a single verified build and protect the distinct rematch and zone contracts',()=>{
  const rows=['elite/716/5','elite/716/5/repeat','zone/144/0','chroma/716/0'].map(stage=>{
    const r=example(stage);r.builds=r.builds.slice(1);return r;
  });
  const data=decode(convert(table,rows).table);
  for(const {stage,group} of rows){
    const {groups,history}=cardsFor(data,stageTarget(stage),'small',stage.endsWith('/repeat'));
    assert.equal(groups[0].length,1);
    assert.equal(groups[0][0].id,group);
    assert.equal(groups[0][0].request.team.filter(m=>m.eliteGuest).length,stage.endsWith('/repeat')?0:1);
    if(stage==='chroma/716/0')assert.deepEqual(history.get(group).map(b=>b.wins),[674,791]);
  }
});

test('reject inconsistent sources, attempts, lineup and training before producing a table',()=>{
  for(const mutate of [r=>r.stage='elite/716/2',r=>r.builds[0].sha256='cd5',r=>r.builds[0].night=true,
    r=>r.builds[0].team.reverse(),r=>r.builds[0].team[0].eliteGuest=false,r=>r.builds[0].team[1].ban=['test'],
    r=>r.builds[0].team[1].rank=6,r=>r.builds[0].team[2].shinyBonus=6,r=>r.builds[0].team[3].shiny=false,
    r=>r.builds[1].team[1].up={atk:8},r=>r.builds[1].team[1].h='atk',r=>r.builds[1].seed++,
    r=>r.builds[0].team=r.builds[1].team,r=>r.builds[0].wins=3,r=>r.builds[0].wins=200,
    r=>r.builds[0].cost={},r=>r.builds[0].source='C:/private']){
    const row=example();mutate(row);assert.throws(()=>convert(table,[row]),String(mutate));
  }
  const capture=example('chroma/716/0');capture.builds[0].wins=499;
  assert.throws(()=>convert(table,[capture]),/threshold/);
  const a=example(),b=example();b.builds[1].wins--;
  assert.throws(()=>convert(table,[a,b]),/conflicting/);
});

test('paired evidence, loan cost, shared Dex and exact draw precision stay tied to the build',()=>{
  const row=example(),[low,high]=row.builds;
  row.pairs=[{gain:110,lost:10,reliable:true}];
  const m=low.team[1];
  Object.assign(m,{taste:'atk',h:'spa',up:{atk:9.0377},feed:0,penaltyPct:20,tastePct:9.99999959123199});
  low.cost={loan:{id:70941,bonus:20}};
  low.cost.regions={hoenn:{bonus:0},unova:{bonus:0},sinnoh:{bonus:0}};
  const data=decode(convert(table,[row]).table);
  const {groups}=cardsFor(data,stageTarget(row.stage),'small',false);
  assert.equal(groups[0][0].request.team[1].up.atk,9.0377);
  for(const [obj,key,value,reason] of [[m,'feed',1,/feed/],[m.up,'atk',9.03770043814459,/feed/],
    [low.cost.loan,'bonus',10,/cost loan/],[low.cost.regions.hoenn,'bonus',4,/cost regions/],
    [row.pairs[0],'reliable',false,/paired/],[high,'wins',199,/paired/]]){
    const saved=obj[key];obj[key]=value;
    assert.throws(()=>convert(table,[row]),reason);
    obj[key]=saved;
  }
});

test('a rank reset can lower the level but not the actual investment',()=>{
  const row=example(),[low,high]=row.builds;
  high.team[1].level=50;
  high.cost={regional:{hoenn:{bonus:20},unova:{bonus:20},sinnoh:{bonus:20}},friend:{id:70941,sb:20}};
  assert.equal(convert(table,[row]).report.counts.verified,1);
  high.team[1].rank=low.team[1].rank;
  assert.throws(()=>convert(table,[row]),/no gain/);
});

test('a 1,000-trial extension and a 200-trial high tier compare only the paired prefix',()=>{
  const row=example(),[low,high]=row.builds;
  Object.assign(low,{n:1000,wins:20});
  assert.throws(()=>convert(table,[row]),/paired evidence/);
  high.delta={n:200,plus:196,minus:0,clear:true};
  const view=convert(table,[row]).table.training.groups[row.group];
  assert.deepEqual(view.builds.map(b=>b.n),[1000,200]);
  high.delta.n=1000;
  assert.throws(()=>convert(table,[row]),/paired evidence/);
  Object.assign(low,{n:200,wins:199});delete high.delta;
  assert.throws(()=>convert(table,[row]),/paired evidence/);
});
