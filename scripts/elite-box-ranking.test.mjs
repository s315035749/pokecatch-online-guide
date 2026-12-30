import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {captureClock} from '../docs/.vitepress/theme/utils/captureClock.mjs';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {rankElite} from '../docs/.vitepress/theme/utils/eliteBox.mjs';
import {expectedWinSeconds,rankTeams} from '../docs/.vitepress/theme/utils/eliteBoxRanking.mjs';

// Feed the production accumulator hand-written legs, never a battle or Worker.
function fight(model,rand,groups,observe){
  model.cursor??=0;
  const {win,legs,turns,timing}=model.condition.records[model.cursor++];
  for(const [i,steps] of legs.entries())observe?.(model.groups[i],{steps});
  return {win,turns,stage:Number(win),cleared:Number(win),damage:[1],alive:[win],...timing};
}
async function readBatches(){
  const reader=new URL('../docs/.vitepress/theme/utils/winRate.mjs?elite-records',import.meta.url);
  const fixture='data:text/javascript,'+encodeURIComponent(
    'export const unit=m=>m,prepareGroups=()=>({}),climbGroups=()=>{throw Error("Unexpected climb")};export '+fight);
  let replaced=false;
  const hook=registerHooks({resolve(specifier,context,next){
    if(context.parentURL===reader.href&&specifier==='./winCombat.mjs'){
      replaced=true;
      return {url:fixture,shortCircuit:true};
    }
    return next(specifier,context);
  }});
  try{
    const {simulateBatch}=await import(reader.href);
    assert.ok(replaced);
    return simulateBatch;
  }finally{hook.deregister();}
}
const batch=await readBatches();
const request={mode:'elite',target:150,tier:1,night:false,team:[defaultMember(25)],seed:23001};
const records=[{win:false,legs:[29],turns:9},{win:true,legs:[11],turns:3},{win:true,legs:[10],turns:2}];

test('Elite I and V record every attempt, merge uneven blocks and leave legacy gaps unknown',()=>{
  for(const tier of [1,5]){
    const q={...request,tier};
    const a=batch({...q,records:records.slice(0,1),runs:1});
    const b=batch({...q,seed:q.seed+1,records:records.slice(1),runs:2});
    const s=summarize(q,[a,b]);
    assert.deepEqual([s.n,s.wins,s.winTurns,s.turns,s.battleSteps],[3,2,5,14,50]);
    assert.deepEqual(s,summarize(q,[batch({...q,records,runs:3})]));
    assert.equal(s.avgSteps,undefined); // The capture-only contract stays intact.
    const {battleSteps,...legacy}=b;
    const partial=summarize(q,[a,legacy]);
    assert.equal(partial.battleSteps,undefined);
    assert.equal(expectedWinSeconds(partial),null);
    assert.equal(batch({...q,records,runs:3,tieRule:'binary'}).battleSteps,undefined);
  }
});

test('League includes all legs through a loss, and already timed encounters count once',()=>{
  const league={...request,target:'kanto',encounter:'league',runs:2,records:[
    {win:true,legs:[4,6,8,7,5],turns:14},{win:false,legs:[12,3],turns:7}]};
  const series=summarize(league,[batch(league)]);
  assert.equal(series.battleSteps,45);
  assert.equal(expectedWinSeconds(series),50.4);
  for(const [encounter,target] of [['zone',150],['chapterRaid',70181],['chroma',386],['roam',243],['mega',71501]]){
    const q={...request,encounter,target,tier:0,runs:1,
      records:[{win:true,legs:[18],turns:3,timing:{steps:23,approachSteps:5,directDefeat:false}}]};
    const s=summarize(q,[batch(q)]);
    assert.deepEqual([s.steps,s.avgSteps,s.battleSteps],[18,18,undefined]);
    assert.equal(expectedWinSeconds(s),20.16);
  }
});

test('one win costs all battle steps at report speed 4× divided by wins, including retries',()=>{
  const stats=summarize(request,[batch({...request,records,runs:3})]);
  const zone={mode:'elite',encounter:'zone',target:150,tier:0};
  const timed={n:3,wins:2,steps:50,avgSteps:50/3,rate:2/3,catchRate:0.01,directDefeats:0};
  const clock=captureClock(zone,timed,{speed:4});
  assert.equal(clock.stepMs,1120);
  assert.equal(expectedWinSeconds(stats),28);
  assert.equal(expectedWinSeconds(timed),28);
  assert.notEqual(expectedWinSeconds(timed),clock.expectedSeconds);
  assert.equal(expectedWinSeconds({n:3,wins:2,avgSteps:50/3}),28);
  for(const result of [{n:5,wins:0,steps:10},{n:0,wins:0},{n:5,wins:1,avgWinTurns:2,avgTurns:3},
    {n:5,wins:1,steps:0},{n:5,wins:1,avgSteps:NaN}])assert.equal(expectedWinSeconds(result),null);
});

test('only selected verification records rank, using exact ratios then original team numbers',()=>{
  const plans=[[997,1000,9970],[9969,10000,99691],[500,1000,5000],[500,1000,5000],
    [400,1000,3000],[1,1000],[0,1000,5000]].map(([wins,n,steps])=>Object.freeze({
    selected:{wins,n,steps},baseline:{wins:1,n:1,steps:22},adjusted:{wins:0,n:1,steps:40}
  }));
  const snapshot=structuredClone(plans);
  Object.freeze(plans);
  const order=sort=>rankTeams(plans,sort).map(t=>t.index);
  assert.deepEqual(order(),[0,1,2,3,4,5,6]);
  assert.deepEqual(order('time'),[4,0,2,3,1,5,6]); // 11.2 s and 11.2001 s display alike.
  assert.deepEqual(order('rate'),[0,1,2,3,4,5,6]);
  assert.deepEqual(rankTeams([plans[1],plans[0]]).map(t=>t.index),[1,0]);
  assert.deepEqual(plans,snapshot);
});

test('equal times retain the original turn and damage tie breaks, irrespective of entry order',()=>{
  const row=(key,wins,avgWinTurns,avgDamage)=>({order:[key],changes:[],baseline:{
    n:100,wins,rate:wins/100,avgWinTurns,avgDamage,interval:[0,1],steps:1000,exits:0
  }});
  const plans=rankElite([row('a',50,10,101),row('b',50,7,100),row('c',0,null,52),row('d',0,null,60)]);
  assert.deepEqual(plans.map(p=>p.order[0]),['b','a','d','c']);
  for(const sort of ['time','rate'])assert.deepEqual(rankTeams(plans,sort).map(t=>t.index),[0,1,2,3]);
});
