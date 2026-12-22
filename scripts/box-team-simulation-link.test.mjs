import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

for(const [mode,target,expected] of [
  ['elite',{id:150,tier:0,encounter:'chroma'},{target:150,tier:0,encounter:'chroma'}],
  ['bloc',{id:143,flavor:'all'},{target:143,flavor:'all'}],
  ['candy',{type:'water',date:'2026-12-21',fromFloor:1},{target:'water',date:'2026-12-21',fromFloor:1}]
]){
  test(mode+' transfers only the verified formation and accepted bans',()=>{
    const {box,revision}=example(10);
    box.mons[0].ban=['bite'];
    const before=structuredClone(box);
    const input={box,revision,mode,target,night:true,context:{simulation:true}};
    const plan={order:['12:1','12:0','12:2'],selected:{first:31001,n:100},
      proposed:[{key:'12:2',disable:['tackle']}],
      changes:[{key:'12:0',restore:['bite'],disable:['tackle']}]};
    const request=JSON.parse(JSON.stringify(boxSimulation(input,plan)));
    const {team,...condition}=request;
    assert.deepEqual(condition,{mode,night:true,autoSwitch:false,...expected,runs:100,seed:31001});
    assert.deepEqual(team.map(m=>[m.id,m.ban]),[[87,[]],[20,['tackle']],[154,[]]]);
    assert.deepEqual(team[0].up,{atk:12});
    assert.equal(team[0].h,'spa');
    assert.equal(team[1].shiny,true);
    assert.deepEqual(Object.keys(team[0]).sort(),['ban','h','id','level','rank','shiny','shinyBonus','taste','up']);
    assert.deepEqual(box,before);
    const plain=boxSimulation(input,{...plan,changes:[],selected:{first:31001,n:10000}});
    assert.equal(plain.runs,10000);
    assert.deepEqual(plain.team[1].ban,['bite']);
    const batch=simulateBatch(request);
    const interactive=simulate(request);
    assert.equal(interactive.wins,batch.wins);
  });
}
