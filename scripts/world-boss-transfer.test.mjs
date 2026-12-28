import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-elite-example.mjs';
import {teamSimulationKey, receiveTeam} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {worldKey,worldRequest,solveWorld} from '../docs/.vitepress/theme/utils/worldBossBox.mjs';
import {worldReplay} from '../docs/.vitepress/theme/utils/worldBossReplay.mjs';
import {guideShield,guideCapture,receiveWorldTeam,shieldSample} from '../docs/.vitepress/theme/utils/worldBossTransfer.mjs';
import {simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import guide from '../docs/.vitepress/data/world-teams.json' with {type:'json'};

const search='?from=team';
function store(request,version=1){
  const map=new Map([[teamSimulationKey,JSON.stringify({version,request})]]);
  return ()=>({getItem:k=>map.get(k)??null,removeItem:k=>map.delete(k)});
}
function receive(q){
  const get=store(q);
  const source=receiveWorldTeam(search,get);
  assert.equal(receiveWorldTeam(search,get),null);
  assert.equal(receiveTeam(search,get).error,'expired');
  return source;
}
const members=order=>order.map(code=>({id:Math.abs(code),level:100,rank:5,shiny:code>0}));

test('all three shield rosters open a separate editable trial per attack, preserving colors and boost',()=>{
  for(const rosters of Object.values(guide.shield)){
    const day=new Set();
    for(const {order,expected} of rosters){
      for(const k of order){assert.ok(!day.has(k));day.add(k);}
      const q=guideShield(493,members(order),expected);
      const {screen,request}=receive(q);
      assert.equal(screen,'worldboss');
      assert.deepEqual(request,q);
      assert.equal(request.targetDmg,Math.round(expected));
      assert.equal(request.boost,1);
      assert.deepEqual(request.team.map(m=>m.shiny?m.id:-m.id),order);
      const r=simulate(request);
      assert.ok(r.min<=expected&&expected<=r.max);
      assert.ok(Math.abs(r.avgDamage/expected-1)<.01);
    }
  }
});

test('public capture preserves the original sample windows and the complete card',()=>{
  const original=structuredClone(guide.capture);
  assert.deepEqual([guide.game,guide.build],['0.6.332','e2057e16bb']);
  for(const [i,card] of guide.capture.entries()){
    const q=guideCapture(493,card);
    const {screen,request}=receive(q);
    assert.equal(screen,'worldCatch');
    assert.deepEqual(request.team,card.team);
    assert.equal(request.seed,[232600000,232100000,232101000][i]);
    assert.equal(request.runs,card.n);
    const r=simulate(request);
    assert.equal(r.catchRate,.01);
    assert.equal(r.catchChance,r.rate*r.catchRate);
    assert.equal(r.wins,1000);
  }
  assert.deepEqual(guide.capture,original);
  assert.equal(guideCapture(493,{key:'missing'}),null);
});

test('both previews transfer before Sinnoh clear, keep the stored order and leave the Box alone',()=>{
  const {box}=example({autoSwitch:false});
  box.eliteProgress={zones:{},leagues:{},access:{regions:['kanto'],underground:false,forms:false}};
  const before=structuredClone(box);
  for(const phase of ['capture','shield']){
    const q=worldRequest({box,phase,revision:7,boost:2});
    const report=JSON.parse(JSON.stringify(solveWorld(q))),key=worldKey(q);
    const squads=phase==='shield'?report.teams:[report];
    for(const [i,team] of squads.entries()){
      const sample=phase==='shield'?shieldSample(team.expected,i):undefined;
      const request=worldReplay(q,key,report,sample);
      const got=receive(request);
      assert.deepEqual(got.request,request);
      assert.equal(got.request.autoSwitch,false);
      assert.equal(got.request.team.length,team.order.length);
      assert.ok(got.request.team.every(m=>!m.ban.length));
      assert.doesNotMatch(JSON.stringify(got),/revision|uid|owner|statMult|away|source|7:/);
      if(phase==='shield')assert.equal(got.request.boost,2);
      else assert.equal(simulate(request).wins,report.wins);
      assert.equal(worldReplay({...q,revision:8},key,report,sample),null);
    }
    if(phase==='shield'){
      assert.equal(new Set(squads.flatMap(t=>t.order)).size,12);
      assert.equal(report.expected,squads.reduce((sum,t)=>sum+t.expected,0));
      squads[1].order[0]=squads[0].order[0];
      assert.equal(worldReplay(q,key,report,shieldSample(squads[0].expected,0)),null);
    }
  }
  assert.deepEqual(box,before);
});

test('two colors of one ID stay in the source report but never open an illegal standalone party',()=>{
  const box=pickBox({mons:[{id:25,level:85},{id:25,level:100,shiny:true}]});
  const q=worldRequest({box,phase:'capture',revision:1});
  const report={revision:1,bossId:493,phase:'capture',status:'complete',runs:100,order:['1:0','1:1']};
  assert.equal(worldReplay(q,worldKey(q),report),null);
  assert.deepEqual(report.order,['1:0','1:1']);
});

test('invalid transfers, hidden overrides and loans cannot enter the world worker',()=>{
  const q=guideCapture(493,guide.capture[0]),first=q.team[0];
  for(const fields of [{target:150},{runs:200},{seed:-1},{night:true},{team:[]},{team:[first,first]},
    {team:[{...first,source:'loan'}]},{team:[{...first,ban:['unknown']}]},
    {team:[{...first,taste:'',up:{atk:100},h:'spa'}]}]){
    assert.deepEqual(receive({...q,...fields}),{error:'invalid'});
  }
  assert.deepEqual(receive({...q,team:[{...first,statMult:9,key:'bad',uid:'bad'}]}).request.team,[first]);
  const s=guideShield(493,members([376]),100);
  for(const fields of [{boost:3},{targetDmg:0},{targetDmg:10.5}]){
    assert.deepEqual(receive({...s,...fields}),{error:'invalid'});
  }
  assert.equal(receiveWorldTeam(search,store(q,2)).error,'invalid');
});

test('the existing four-mode transfer and tower route keep their own storage behavior',()=>{
  const get=store({mode:'elite',target:150,tier:1,night:false,autoSwitch:true,
    seed:23001,runs:100,team:guide.capture[0].team});
  assert.equal(receiveWorldTeam(search,get),null);
  assert.equal(receiveTeam(search,get).screen,'elite');
  const world=store(guideCapture(493,guide.capture[0]));
  assert.equal(receiveWorldTeam('?from=team&mode=tower',world),null);
  assert.equal(receiveWorldTeam('',world),null);
  assert.equal(receiveWorldTeam(search,world).screen,'worldCatch');
});
