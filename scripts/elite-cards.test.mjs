import assert from 'node:assert/strict';
import test from 'node:test';
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import {cardsFor,reviewedTable,replayAvailable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';

const make=(id,guest=false)=>({id,level:100,shiny:true,shinyBonus:guest?8:0,rank:guest?5:0,
  taste:'',ban:[],...(guest?{eliteGuest:true,source:'loan'}:{})});
const base=[make(435,true),...[589,55501,289,376,248].map(id=>make(id))];
const friend=base.map(m=>m.eliteGuest?{...m,shinyBonus:12}:m);
const higher=friend.map(m=>m.eliteGuest?m:{...m,rank:3});
const target={id:150,tier:1};
const key='elite/150/1';
const data={members:[...base,...friend,...higher],teams:[0,1,2].map(i=>({
  team:base.map((_,j)=>i*6+j),night:false,n:1000,wins:400+i*150})),
  plans:{small:{[key]:[[0,1,2]],'elite/150/5':[[1]],'elite/150/5/repeat':[]},strong:{[key]:[]}}};

test('a whole selected build reaches simulation, including zero Dex and the borrowed card',()=>{
  const group=cardsFor(data,target,'small',false).groups[0];
  for(const i of [0,1,2,0]){
    const card=group[i];
    const actual=teamSimulation({version:1,request:card.request}).request;
    assert.equal(actual.team[0].shinyBonus,i?12:8);
    assert.equal(actual.team[1].rank,i===2?3:0);
    assert.equal(actual.team[1].shinyBonus,0);
    assert.equal(card.wins,400+150*i);
  }
});
test('an empty stage, explicit plan gap, or empty rematch never takes a score from another fight',()=>{
  assert.deepEqual(cardsFor(data,target,'strong',false).groups,[]);
  assert.deepEqual(cardsFor(data,{...target,tier:2},'small',false).groups,[]);
  assert.deepEqual(cardsFor(data,{...target,tier:5},'small',true).groups,[]);
  assert.equal(cardsFor(data,{...target,tier:5},'small',false).groups.length,1);
});

test('loan path is attached to one team, shares an endpoint and respects the chosen profile',()=>{
  const start=friend.map(m=>m.eliteGuest?m:{...m,shinyBonus:0});
  const low=base.map(m=>m.eliteGuest?m:{...m,shinyBonus:6});
  const high=friend.map(m=>m.eliteGuest?m:{...m,shinyBonus:6});
  const plan={[key]:[[0,2]]};
  const q={...data,members:[...start,...low,...high],plans:{small:plan,strong:plan},
    friendPaths:{small:{0:[1,2]},strong:{}}};
  const view=cardsFor(q,target,'small',false);
  assert.equal(view.groups.length,1);
  assert.deepEqual(view.groups[0].map(b=>b.id),[0,2]);
  assert.deepEqual(view.friends.get(0).map(b=>b.id),[1,2]);
  assert.deepEqual(view.friends.get(0).map(b=>b.request.team[0].shinyBonus),[8,12]);
  assert.deepEqual(view.friends.get(0).at(-1).request,view.groups[0][1].request);
  assert.equal(cardsFor(q,target,'strong',false).friends.size,0);
  assert.equal(cardsFor(q,{...target,tier:5},'small',true).friends.size,0);
  assert.equal(cardsFor(data,target,'small',false).friends.size,0);
});

test('filter each actual build before grouping, even when only a high tier qualifies',()=>{
  for(const [target,key,cutoff] of [[{id:150,encounter:'chroma',tier:0},'chroma/150/0',5000],[{id:150,tier:1},'elite/150/1',200]]){
    const table={...data,plans:{small:{[key]:[[0,1]]}},friendPaths:{small:{0:[2]}},
      teams:data.teams.map((b,i)=>({...b,n:10000,wins:cutoff-(i===1?0:1)}))};
    const qualified=()=>cardsFor(table,target,'small',false);
    assert.deepEqual(qualified().groups[0].map(b=>b.id),[1]);
    assert.equal(qualified().friends.size,0);
    table.teams[1].wins--;
    assert.deepEqual(qualified().groups,[]);
    table.teams[2].wins++;
    assert.deepEqual(qualified().groups[0].map(b=>b.id),[2]);
  }
});

test('reject legacy tables, unmarked history and stale shiny targets in any profile',()=>{
  const accept=table=>reviewedTable(table,'0.6.341');
  assert.equal(accept(data),undefined);
  const current={...data,schema:'elite-cards-v2',game:'0.6.341',build:'2211e63b0a'};
  assert.equal(accept(current),current);
  assert.equal(reviewedTable(current,'0.6.332'),undefined);
  const review={...current,localPreview:true};
  assert.equal(reviewedTable(review,'0.6.332'),review);
  assert.equal(accept({...review,build:'e2057e16bb'}),undefined);
  const old={...current,history:true,game:'0.6.332',build:'e2057e16bb'};
  assert.equal(accept(old),undefined);
  assert.equal(accept({...old,localPreview:true,build:'2211e63b0a'}),undefined);
  const preview={...old,localPreview:true};
  assert.equal(accept(preview),preview);
  for(const id of [71501,71502,73801,73811,73821,73831,73841,77191]){
    const plan={'elite':[],['chroma/'+id+'/0']:[[1]]};
    assert.equal(accept({...preview,plans:{...preview.plans,strong:plan}}),undefined);
  }
});

test('only verified rows can replay on a matching newer simulator',()=>{
  const {version,build,sha256}=targets;
  const table={...structuredClone(data),schema:'elite-cards-v2',game:'0.6.341',build:'2211e63b0a',
    simulator:{version,build,sha256}};
  Object.assign(table.teams[1],{replaySeed:131000001,n:200,wins:111});
  const [locked,accepted]=cardsFor(table,target,'small',false).groups[0];
  assert.equal(replayAvailable(table,version,locked),false);
  assert.equal(replayAvailable(table,version,accepted),true);
  for(const mismatch of [{version:'0.6.341'},{build:'stale'},{sha256:'stale'}]){
    assert.equal(replayAvailable({...table,simulator:{...table.simulator,...mismatch}},version,accepted),false);
  }
  const {request}=teamSimulation({version:1,request:accepted.request});
  assert.equal(request.seed,131000001);
  assert.equal(request.runs,200);
  assert.deepEqual(request.team,friend);
  assert.equal(request.team.filter(m=>m.eliteGuest).length,1);
});
