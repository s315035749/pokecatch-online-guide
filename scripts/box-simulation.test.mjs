import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sample} from './box-team-fixtures.mjs';
import {example} from './box-underground-example.mjs';
import {dispatchPreview} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {simulationTime,sideForSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulation.mjs';
import {nextBlocDay} from '../docs/.vitepress/theme/utils/blocBoxRewards.mjs';
import {eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {requestContext,orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';

test('the game day follows Paris while night follows the local battle clock',()=>{
  for(const [hour,night] of [[7,true],[8,false],[19,false],[20,true]])
    assert.equal(simulationTime(new Date(2026,11,21,hour)).night,night);
  assert.equal(simulationTime(new Date('2026-12-21T23:00Z')).date,'2026-12-22');
  assert.equal(simulationTime(new Date('2026-06-21T22:00Z')).date,'2026-06-22');
  assert.deepEqual(nextBlocDay('2026-12-21',143),{date:'2026-12-29',id:143,flavor:'spd'});
});

test('an old export only needs the side if usable rosters cannot be distinguished',()=>{
  const box=sample('underground').box;
  delete box.linkTo;
  assert.equal(sideForSimulation(box,'sinnoh'),null);
  box.mons[0].away=true;
  assert.equal(sideForSimulation(box,'sinnoh'),undefined);
  box.mons[0].source='under';
  assert.equal(sideForSimulation(box,'sinnoh'),'sinnoh');
  assert.equal(sideForSimulation(box,'unova'),undefined);
  box.mons[1].source='under';
  assert.equal(sideForSimulation(box,'sinnoh'),undefined);
  box.linkTo='unova';
  assert.equal(sideForSimulation(box,'sinnoh'),'unova');
});

test('elite simulations use the chosen encounter without claiming real access',()=>{
  const q=sample('elite');
  q.target={id:484,tier:5};
  assert.equal(eliteScope(q).reason,'TARGET_NOT_HELD');
  q.context={simulation:true};
  const test=eliteScope(q);
  assert.equal(test.status,'ready');
  assert.equal(test.request.night,true);
  assert.equal(test.gate.holders.length,0);
  assert.equal(test.gate.eliteBest,null);
  assert.equal(test.gate.unlocked,null);
  assert.equal(orderedTeam(test.scope,{order:[q.order[0],q.order[0]]}).reason,'DUPLICATE_INDIVIDUAL');
  for(const id of [483,488,71501,386]){
    const row=eliteScope({...q,target:{id,tier:4},night:true});
    assert.equal(row.status,'ready');
    if(id===483)assert.equal(row.scope.night,false);
  }
  assert.equal(eliteScope({...q,target:{id:484,tier:0}}).reason,'INVALID_TARGET');
  q.box.linkTo='sinnoh';
  assert.equal(eliteScope(q).reason,'NO_LEGAL_TEAM');
});

test('simulations include all recoverable members without opening a live Factory run',()=>{
  const q=sample('underground');
  q.box.mons[0].source='under';
  q.box.mons[1].source='daycare';
  q.box.factoryIndices=[2];
  q.box.mons[3].away=true;
  q.context={simulation:true,snapshot:'new-day',returnedBeforeStart:true};
  assert.deepEqual(requestContext(q).eligibility.slice(0,4).map(x=>x.reason),['','','','REGION']);
  const candy={...sample('candy'),box:q.box,context:{simulation:true,snapshot:'new-day',factoryRunning:false}};
  assert.deepEqual(requestContext(candy).eligibility.slice(0,4).map(x=>x.reason),['','','','REGION']);
  assert.equal(requestContext({...candy,context:{unlocked:true}}).reason,'FACTORY_RUNNING');
});

test('four guides plan with Day Care members but keep regional and actual-entry restrictions',()=>{
  for(const mode of ['underground','bloc','candy','elite']){
    const q=sample(mode);
    q.box.mons[0].source='daycare';
    const request={...q,context:{simulation:true}};
    assert.equal(orderedTeam(requestContext(request),q).status,'ready',mode);
    assert.equal(orderedTeam(requestContext(q),q).reason,'DAYCARE',mode);
    assert.equal(q.box.mons[0].source,'daycare');
    q.box.mons[0].away=true;
    assert.equal(orderedTeam(requestContext(request),q).reason,'REGION',mode);
  }
});

test('all Box recommendations are independent of the temporary assignments at export',()=>{
  for(const mode of ['underground','bloc','candy','elite']){
    const q=sample(mode);
    q.box.mons[0].source='under';
    q.box.mons[1].source='daycare';
    for(const indices of [[2],[]]){
      q.box.factoryIndices=indices;
      const before=structuredClone(q.box);
      const context={simulation:true,snapshot:'new-day',returnedBeforeStart:null,factoryRunning:null};
      const scope=requestContext({...q,context});
      assert.equal(scope.status,'ready',mode);
      assert.deepEqual(scope.eligibility.slice(0,3).map(x=>x.reason),['','',''],mode);
      assert.equal(orderedTeam(scope,q).status,'ready',mode);
      assert.deepEqual(q.box,before);
    }
  }
});

test('four in Day Care and three returning expeditions leave 908 of 908 available',()=>{
  const q=example(908,4);
  q.box.underground.best=159;
  q.box.mons.slice(-4).forEach(m=>m.source='daycare');
  q.box.mons.slice(-7,-4).forEach(m=>m.source='under');
  const input={...q,mode:'underground',context:{simulation:true,snapshot:'new-day',returnedBeforeStart:true}};
  const scope=requestContext(input);
  const preview=dispatchPreview(scope.stock,input);
  assert.deepEqual([preview.available,preview.total,preview.excluded],[908,908,{}]);
  assert.equal(scope.target.maxTrips,10);
});
