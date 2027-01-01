import test from 'node:test';
import assert from 'node:assert/strict';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import {towerFloor} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {climbGroups} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {statsOf,towerRoster} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {candidates,solveTower,towerExecutor} from '../docs/.vitepress/theme/utils/towerPriority.mjs';
import {createTowerTrials} from '../docs/.vitepress/theme/utils/towerPriorityTrials.mjs';
import {towerMembers,trainingFloors} from '../docs/.vitepress/theme/utils/towerPriorityRules.mjs';
import {algorithm,cacheId,settings} from '../docs/.vitepress/theme/utils/towerPrioritySession.mjs';

const date='2026-12-28';
const mon=(id,change={})=>({id,rank:0,level:90,shiny:false,source:'box',away:false,h:'',up:{},ban:[],taste:'',shinyBonus:0,...change});
const query=team=>({team,date,autoSwitch:true,settings});
const edges=[
  // Floor, number of leading Shiny foes, points above three R5 slots.
  [200,0,6],[201,1,4],[210,1,8],[211,2,6],[220,2,9],[221,3,7]
];

// Exercise the real weekly schedule and preparation up to the battle boundary.
// A fixed return value replaces combat. No calls to fight, simulate or workers.
function inspect(group,count,over){
  const {team,monsters,floor}=group;
  const raw=towerFloor(floor,date);
  assert.equal(group.names,raw.names);
  assert.equal(team.length,3);
  assert.deepEqual(team.map(m=>m.id),raw.team.map(m=>m.id));
  for(const [i,m] of team.entries()){
    const shiny=i<count;
    assert.deepEqual([!!m.shiny,m.shinyBonus??0],[shiny,shiny?15:0]);
    assert.deepEqual([m.level,m.rank,m.statMult],[100,5,1+.1*over]);
    const multiplier=(shiny?1.15:1)*(1+.1*over)*1.15**5;
    const expected=Object.fromEntries(Object.entries(db.stats[m.id].base).map(([k,v])=>
      [k,Math.floor((2*v+(k==='hp'?110:5))*multiplier)]));
    assert.deepEqual(monsters[i].stats,expected);
    assert.equal(monsters[i].max,Math.floor(expected.hp*2.5*1.1));
  }
}

for(const [floor,count,over] of edges)test('Tower Training F'+floor+' applies exactly one bonus to the leading '+count,()=>{
  const sample=query([mon(25)]);
  const run=createTowerTrials(sample,undefined,{
    climb(model){
      const floors=model.floors;
      return climbGroups({...model,floors:function*(i){
        for(const row of floors(i))if(row.floor===floor){yield row;break;}
      }});
    },
    battle(model,rand,groups){
      const [row]=groups;
      assert.equal(row.floor,floor);
      inspect(row,count,over);
      return {stage:0};
    }
  });
  run(settings.seed,1);
});

test('all four panels, base, upgrades and later steps use one prepared weekly lineup',()=>{
  let first,preparations=0,visits=0;
  const q=query([mon(25),mon(9)]);
  const execute=towerExecutor(q,(input,observe,{reuse})=>createTowerTrials(input,observe,{
    reuse,climb(model){
      preparations++;
      const floors=model.floors;
      return climbGroups({...model,floors:function*(i){
        for(const row of floors(i))if(edges.some(([f])=>f===row.floor))yield row;
      }});
    },
    battle(model,rand,groups){
      const rows=[...groups];
      if(!first){
        first=rows;
        assert.deepEqual(rows.map(g=>g.floor),edges.map(([f])=>f));
        rows.forEach((g,i)=>inspect(g,edges[i][1],edges[i][2]));
      }else rows.forEach((g,i)=>assert.equal(g.monsters,first[i].monsters));
      visits++;
      return {stage:0};
    }
  }));
  const panels=[...settings.stages,{phase:'final',seed:settings.seed,n:settings.runs},
    {phase:'confirm',seed:settings.confirm.seed,n:settings.confirm.runs}];
  for(const selected of [[],[0]])for(const {phase,seed,n} of panels)for(const slot of [-1,1]){
    assert.equal(execute({phase,selected,seed,n,slot}).length,n);
  }
  assert.equal(visits,4*(8+32+100+500));
  assert.equal(preparations,1);
  first.forEach((g,i)=>inspect(g,edges[i][1],edges[i][2]));
});

test('the shared schedule contract uses percentage points, independent of over-rank scaling',()=>{
  const raw=()=>[{floor:221,team:[1,2,3].map(id=>({id,shiny:true,shinyBonus:15,statMult:1.7}))}];
  if(targets.tower.shiny){
    assert.deepEqual(targets.tower.shiny,{FLOORS:[201,211,221],STAT:15});
    assert.equal(trainingFloors(raw),raw);
  }
  assert.deepEqual([...trainingFloors(trainingFloors(raw))(0)],raw());
});

test('an expedition does not block Tower Arceus, but a loan is never an owned plate',()=>{
  const team=[mon(493,{rank:5,source:'under'}),mon(493,{rank:5,shiny:true}),mon(49301,{rank:5}),
    mon(49302,{away:true,rank:5}),mon(49303,{rank:5,source:'loan'})];
  const members=towerMembers(team);
  assert.deepEqual(members.map(m=>m.arceusR5),[3,3,3,3,undefined]);
  const roster=towerRoster(members.slice(0,-1),1);
  assert.deepEqual(roster.eligible.map(m=>[m.index,m.forms]),[[0,[493,49301]]]);
  assert.throws(()=>towerExecutor(query(team)),/Invalid party/);
});

test('17 to 18 distinct R5 forms changes the same winner and its plates once, including a reused step',()=>{
  const team=[mon(493,{source:'under',shiny:true,shinyBonus:20,rank:5,level:100}),
    ...Array.from({length:17},(_,i)=>mon(49301+i,{rank:i===16?4:5})),mon(25)];
  const copy=structuredClone(team);
  assert(candidates(team).groups.flatMap(g=>g.options).some(o=>o.slot===17));
  const expected=[.17,.20,.17,.20,.20];
  const execute=towerExecutor(query(team),(input,observe,{reuse})=>createTowerTrials(input,observe,{
    reuse,climb:()=>()=>null,
    battle(model){
      const bonus=expected.shift();
      const owner=model.tower.eligible.find(r=>r.family===493);
      assert.equal(owner.index,0);
      assert.equal(owner.forms.length,18);
      for(const unit of [model.allies[0],...owner.forms]){
        const hp=db.stats[unit.id].base.hp;
        assert.equal(unit.stats.hp,Math.floor((2*hp+110)*(1.2*(1+bonus)*1.15**5)));
      }
      return {stage:0};
    }
  }));
  for(const [selected,slot] of [[[],-1],[[],17],[[],18],[[17],-1],[[17],18]]){
    execute({phase:'final',seed:settings.seed,n:1,slot,selected});
  }
  assert.equal(expected.length,0);
  assert.deepEqual(team,copy);
});

test('a redundant color gives no R5 boost, a new form remains a candidate and steps reselect it',()=>{
  const team=[mon(493,{rank:5,level:100,shiny:true,shinyBonus:20,h:'spa',up:{atk:25}}),
    mon(493),mon(49301),mon(49302)];
  assert.deepEqual(candidates(team).skip.unchanged,[1]);
  const run=steps=>solveTower({...query(team),steps},undefined,undefined,undefined,(input,observe,{reuse})=>
    createTowerTrials(input,observe,{reuse,climb:()=>()=>null,battle(model){
      // Fixed lookup keyed by the effective winner, never a battle result.
      const hp=model.allies[0].stats.hp;
      const states=[1,2,3].map(n=>Math.floor(350*(1.2*(1+n/100)*1.15**5)));
      assert(states.includes(hp));
      return {stage:[3,7,9][states.indexOf(hp)]};
    }}));
  const five=run(5),ten=run(10);
  assert.deepEqual(five.steps.map(p=>[p.slot,p.base,p.mean]),[[2,3,7],[3,7,9]]);
  assert.deepEqual(ten.steps,five.steps);
  assert.equal(statsOf(towerMembers(team)[0]).hp,Math.floor(350*(1.2*1.01*1.15**5)));
});

test('reports under tower-3 expire in all three modes',async()=>{
  const keys=new Set();
  for(const steps of [0,5,10]){
    const input={...query([mon(25)]),...(steps?{steps}:{})};
    const key=await cacheId(input,1);
    assert.notEqual(key,await cacheId(input,1,['tower-3',...algorithm.slice(1)]));
    keys.add(key);
  }
  assert.equal(keys.size,3);
});
