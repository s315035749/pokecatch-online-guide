import assert from 'node:assert/strict';
import test from 'node:test';
import {receiveTeam,teamSimulation,teamSimulationKey,tasteText} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';

const team=[248,94,212,47,442,130].map((id,i)=>({
  id,level:100,rank:3,shiny:i===0,shinyBonus:i===0?12:0,taste:'',
  up:i===0?{atk:25,def:3}:{},h:i===0?'spa':'',ban:i===0?['foul-play']:[]
}));
const base={mode:'elite',target:150,tier:1,autoSwitch:false,night:true,team,runs:100,seed:71001};
const pack=request=>({version:1,request});
function store(value){
  let raw=value;
  return {
    getItem(key){assert.equal(key,teamSimulationKey);return raw;},
    removeItem(key){assert.equal(key,teamSimulationKey);raw=null;}
  };
}

test('Only a marked navigation takes the selected team once, including failed reads',()=>{
  const source=store(JSON.stringify(pack(base)));
  for(const query of ['','?from=other','?mode=tower','?from=team&mode=tower']){
    assert.equal(receiveTeam(query,()=>assert.fail('unexpected storage read')),null);
  }
  assert.deepEqual(receiveTeam('?from=team',()=>source).request,base);
  assert.equal(receiveTeam('?from=team',()=>source).error,'expired');
  for(const text of ['bad JSON','null','{"version":0}',JSON.stringify(pack({...base,target:999999}))]){
    const broken=store(text);
    assert.equal(receiveTeam('?from=team',()=>broken).error,'invalid');
    assert.equal(receiveTeam('?from=team',()=>broken).error,'expired');
  }
});

test('Validate the transfer boundary without accepting full inventory, illegal parties or stat overrides',()=>{
  for(const change of [
    {box:{mons:team}},{mode:'tower'},{team:[]},{team:[...team,team[0]]},{team:[team[1],{...team[1],shiny:true}]},
    {mode:'underground',target:'dark',fromFloor:1,team:team.slice(0,2),tier:0},
    {mode:'underground',target:'dark',fromFloor:5,team:team.slice(0,3),tier:0},
    {mode:'candy',target:'water',date:'2027-02-29',fromFloor:1,tier:0},
    {mode:'bloc',target:143,flavor:'invalid',tier:0},{mode:'bloc',target:143,flavor:['spa'],tier:0},{encounter:'league',target:'unova',tier:0},
    {target:386,forme:38604},{tier:0,encounter:'chapterRaid',target:74481,shinyFoe:false},
    {runs:200},{seed:-1},{autoSwitch:'on'},{night:1},
    ...[{level:0},{rank:6},{up:{atk:26}},{h:'atk'},{ban:['not-a-move']},{shinyBonus:21}].map(m=>({team:[{...team[0],...m}]}))
  ])assert.throws(()=>teamSimulation(pack({...base,...change})),RangeError);
  const request={...base,team:team.map(m=>({...m,source:'box',statMult:99,hp:99}))};
  assert.deepEqual(teamSimulation(pack(request)).request,base);
});

test('Public percentages, no taste and Elite points keep the same inputs and labels as statsOf',()=>{
  const neutral={id:248,level:100,rank:0,shiny:false,shinyBonus:0,taste:''};
  const percent={...neutral,rank:5,shiny:true,shinyBonus:20,taste:'atk',tastePct:20,penalty:'spd',penaltyPct:20};
  const dual={...percent,tastePct:10,up:{atk:9.0377},h:'spd'};
  const label=m=>tasteText(m,key=>key,zh=>zh);
  assert.equal(label(percent),'atk +20% / spd −20%');
  assert.equal(label(dual),'atk ↑9.0377 · 忌spd');
  for(const m of [neutral,{...neutral,penalty:'spa',tastePct:20,penaltyPct:20},
    {...neutral,penalty:'',tastePct:0,penaltyPct:0},percent,dual]){
    const q={...base,mode:'bloc',target:143,flavor:'spa',tier:0,team:[m]};
    const {request}=teamSimulation(pack(q));
    assert.deepEqual(request,q);
    if(!m.taste)assert.equal(label(request.team[0]),'');
    assert.deepEqual(simulate(request),simulate(q));
  }
  for(const m of [
    {...percent,tastePct:21},{...percent,penaltyPct:-1},{...percent,penalty:'atk'},
    {...percent,penalty:''},{...percent,ban:'foul-play'},{...neutral,h:'spa'},
    {...dual,up:{}},{...dual,h:'spa'},{...dual,up:{def:1}},{...dual,h:['spd']}
  ])assert.throws(()=>teamSimulation(pack({...base,team:[m]})),RangeError);
});

test('Real Box requests preserve encounter, order, taste, bans and full simulation reports',()=>{
  const colored=[team[0],{...team[0],shiny:false,shinyBonus:0,ban:[]}];
  const scenarios=[
    {},{target:386,forme:38602,tier:4},
    {target:386,forme:38601,tier:0,encounter:'zone',team:colored},
    {target:243,tier:0,encounter:'roam'},
    {target:243,tier:0,encounter:'roam',masterBall:true},
    {target:71501,tier:0,encounter:'mega'},
    {target:64904,tier:0,encounter:'chroma'},
    {target:70181,tier:0,encounter:'chapterRaid',shinyFoe:true},
    {target:'unova',tier:2,encounter:'league',autoSwitch:true},
    {mode:'bloc',target:143,flavor:'spa',tier:undefined},
    {mode:'candy',target:'water',fromFloor:1,date:'2027-02-17',tier:undefined},
    {mode:'underground',target:'flooded',fromFloor:150,team:team.slice(0,3),tier:undefined,autoSwitch:true}
  ];
  for(const change of scenarios){
    const q=JSON.parse(JSON.stringify({...base,...change}));
    const {request,plan}=teamSimulation(pack(q));
    assert.deepEqual(request,q);
    if(q.forme)assert.equal(plan.groups[0].team[0].id,q.forme);
    if(q.encounter==='chroma')assert.equal(plan.groups[0].team[0].id,64904);
    if(q.encounter==='league')assert.equal(plan.groups.find(g=>g.gymId===82).team.at(-1).id,644);
    assert.deepEqual(simulate(request),simulate(q));
  }
});
