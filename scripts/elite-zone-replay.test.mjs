import test from 'node:test';
import assert from 'node:assert/strict';
import table from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import routes from '../docs/.vitepress/data/elite-wild.json' with {type:'json'};
import {cardsFor,reviewedTable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {teamSimulation,guideSettings} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {prepare,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';

const data=reviewedTable(table,'0.6.342');
const groups=id=>cardsFor(data,{id,tier:0,encounter:'zone'},'small',false).groups;
const transfer=q=>teamSimulation({version:1,request:q}).request;
const original=transfer(groups(144)[0][0].request);

test('only the 19 four-battle zones opt into the seeded route',()=>{
  assert.equal(Object.keys(routes.zones).length,19);
  for(const id of Object.keys(routes.zones)){
    const rows=groups(Number(id));
    assert.equal(rows.length,20);
    for(const [b] of rows){
      const q=transfer(b.request);
      assert.equal(q.zoneApproach,true);
      assert.equal(q.seed,b.replaySeed);
      assert.equal(q.team.filter(a=>a.eliteGuest).length,1);
    }
  }
  const plain=groups(383)[0][0].request;
  assert.equal(transfer(plain).zoneApproach,undefined);
  assert.throws(()=>transfer({...plain,zoneApproach:true}));
  assert.throws(()=>transfer({...original,night:true}));
  assert.throws(()=>transfer({...original,encounter:'chroma'}));
});

test('draws, HP, status age and auto-switch order reach the boss at their original slots',()=>{
  for(const [id,seed,ids,offsets,order,index,slot,turns,steps] of [
    [145,1069002001,[101,82,101,101,145],[4,12,34,42,47],[2,0,4,3,5,1],1,[1879,'paralysis',1],4,35],
    [150,1071007001,[49,101,28,49,150],[4,15,32,40,50],[1,0,2,4,3,5],2,[1908,'paralysis',2],5,44],
    [150,1071011001,[47,105,97,130,150],[4,12,20,41,46],[1,0,2,4,3,5],2,[1679,'poison',1],4,41]
  ]){
    const model=prepare(transfer(groups(id).find(([b])=>b.replaySeed===seed)[0].request));
    for(let i=0;i<2;i++){
      const rows=[],rand=randomStream(seed);
      let count=0;
      model.entry=(field,front,team)=>{
        const a=team[index];
        rows.push({id:front[0].mon.id,count,order:field.map(x=>x.index),slot:[a.hp,a.status,a.age]});
      };
      const hit=fight(model,()=>{count++;return rand()});
      assert.deepEqual(rows.map(x=>x.id),ids);
      assert.deepEqual(rows.map(x=>x.count),offsets);
      assert.deepEqual(rows.at(-1).order,order);
      assert.deepEqual(rows.at(-1).slot,slot);
      assert.deepEqual([hit.win,hit.turns,hit.steps],[true,turns,steps]);
    }
  }
});

test('the editor recomputes wild encounters and discards route context on a different stage',()=>{
  const settings={mode:'zone',tier:0,target:144,night:false,seed:original.seed,runs:1000};
  const q=guideSettings(original,settings,true);
  assert.equal(q.zoneApproach,true);
  assert.equal(guideSettings(original,{...settings,target:145},true).zoneApproach,undefined);
  assert.equal(guideSettings(original,{...settings,mode:'elite',tier:1},true).zoneApproach,undefined);
  const edited=structuredClone(original.team);
  edited[1].rank=4;
  const trial=simulate({...q,team:edited});
  assert.deepEqual([trial.n,trial.wins,trial.winTurns,trial.steps],[1000,1000,4666,30528]);
  assert.equal(simulate(original).winTurns,4503);
  assert.equal(original.team[1].rank,5);
});

test('wild losses stay outside the boss denominator and never become throws',()=>{
  const weak=level=>simulate({...original,runs:100,team:original.team.map(a=>({...a,level,rank:0}))});
  const none=weak(1);
  assert.deepEqual([none.n,none.beforeBoss,none.wins,none.avgWinTurns],[0,100,0,null]);
  const some=weak(80);
  assert.ok(some.n>0&&some.beforeBoss>0);
  assert.equal(some.n+some.beforeBoss,100);
  assert.equal(some.wins,0);
  assert.equal(some.rate,0);
  assert.equal(some.avgWinTurns,null);
});

test('a fainted wild lead uses one send step and stays out of the boss lineup',()=>{
  const q=transfer(groups(249).find(([b])=>b.replaySeed===1073006001)[0].request);
  q.autoSwitch=false;
  q.team[0].level=40;
  const model=prepare(q),lineups=[];
  model.entry=(field,front,side)=>lineups.push([field.map(a=>a.index),side[0].hp]);
  const hit=fight(model,randomStream(q.seed));
  assert.deepEqual(lineups,[[[0],500],[[1],0],[[1],0],[[1],0],[[1,2,3,4,5],0]]);
  assert.deepEqual([hit.approachSteps,hit.steps,hit.turns,hit.damage[0]],[12,46,6,0]);
});
