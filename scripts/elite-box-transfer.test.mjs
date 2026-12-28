import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-elite-example.mjs';
import {requestContext} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';

test('the selected Elite guest keeps its slot, loan rules and independent moves across the guide link',()=>{
  const q={...example(),mode:'elite',night:false,context:{
    simulation:true,linkTo:null,eliteRoster:'guest',eliteGuest:{rank:5,bonus:14,taste:true}
  }};
  const before=structuredClone(q.box);
  const scope=requestContext(q),loan=scope.loans.find(m=>m.id===609);
  const plan={order:['21:2',loan.key,'21:4'],bans:[[],[],['zap-cannon']],selected:{first:23001,n:100}};
  const payload={version:1,request:JSON.parse(JSON.stringify(boxSimulation(q,plan)))};
  const {request}=teamSimulation(payload);
  assert.deepEqual(request.team.map(m=>m.id),[589,609,462]);
  assert.deepEqual(request.team.map(m=>m.ban),plan.bans);
  assert.deepEqual(request.team.filter(m=>m.source==='loan'),[request.team[1]]);
  const {key,...card}=loan;
  assert.deepEqual(request.team[1],card);
  assert.deepEqual(request,payload.request);
  assert.deepEqual([request.seed,request.runs],[plan.selected.first,plan.selected.n]);
  assert.deepEqual(q.box,before);
  assert.doesNotMatch(JSON.stringify(request),/loan:|21:|owner|revision/);
  assert.equal(boxSimulation(q,{...plan,bans:[[],['overheat'],[]]}),null);
  assert.equal(boxSimulation({...q,context:{...q.context,eliteRoster:'own',eliteGuest:undefined}},plan),null);
  assert.equal(boxSimulation({...q,target:{id:150,tier:5},context:{...q.context,eliteBest:5}},plan),null);
  const guest=request.team[1];
  for(const change of [
    {team:[guest,{...guest,id:445}]},
    {team:[{...guest,ban:['overheat']}]},
    {team:[{...guest,id:150}]},
    {target:245,tier:0,encounter:'roam'}
  ]) assert.throws(()=>teamSimulation({version:1,request:{...request,...change}}),RangeError);
});
