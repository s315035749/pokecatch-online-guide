import test from 'node:test';
import assert from 'node:assert/strict';
import {sample} from './box-team-fixtures.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {createWorkerPool,openScope} from '../docs/.vitepress/theme/utils/boxTeam/workerPool.mjs';

const device={hardwareConcurrency:8,deviceMemory:8};
function input(mode){
  const q=sample(mode,{disabled:true});
  return {...q,perSeed:true,quality:'standard',phase:'screen',candidates:[{order:q.order,fromFloor:25}]};
}
function pool(t,dispatch){
  const p=createWorkerPool({limit:2,device,workerFactory:()=>({terminate(){},postMessage(msg){
    const result=simulateBatch(msg.input);
    const send=()=>this.onmessage({data:{...msg,result}});
    if(dispatch)dispatch(send,result,msg);else queueMicrotask(send);
  }})});
  t.after(()=>p.dispose());return p;
}

for(const mode of ['elite','bloc','candy','underground'])test(mode+' restores seed order across duplicate, reversed and cached replies',async t=>{
  let first;
  const p=pool(t,(send,b,msg)=>{
    if(msg.jobId===1&&msg.block===0)first=send;
    else queueMicrotask(()=>{send();send();first?.();first=null;});
  });
  const q=input(mode);q.candidates.push(q.candidates[0]);
  const run=patch=>p.start({...q,...patch}).result;
  const r=await run();assert.equal(r.status,'complete');assert.equal(r.computed,30);
  const {team,condition}=orderedTeam(openScope(q),q.candidates[0]);
  const expected=Array.from({length:30},(_,j)=>{
    const seed=13001+j,b=simulateBatch({...condition,team,seed,runs:1});
    assert.ok(!('trials' in b));
    return {seed,win:!!b.wins,stage:+Object.keys(b.counts)[0],damage:b.damage,turns:b.turns,
      exits:b.exits,multiTie:!!b.multiTieRuns,...b.steps!==undefined&&{steps:b.steps}};
  });
  assert.deepEqual(r.rows[0].trials,expected);
  r.rows[0].trials[0].seed=-1;assert.deepEqual(r.rows[1].trials,expected);
  const deep=await run({quality:'deep'});
  assert.deepEqual([deep.computed,deep.reused,deep.rows[0].trials.length],[70,30,100]);
  assert.deepEqual(deep.rows[0].trials.slice(0,30),expected);
  const plain=await run({perSeed:false});assert.equal(plain.computed,30);
  assert.equal(plain.rows[0].trials,undefined);assert.deepEqual(plain.rows[0].stats,r.rows[0].stats);
  assert.equal((await run({seeds:{screen:14001}})).computed,30);
  assert.equal((await run({phase:'verify',quality:'quick'})).computed,100);
});

test('corrupt seed vectors fail without being cached',async t=>{
  let corrupt=true;
  const p=pool(t,(send,b)=>{if(corrupt)b.trials[0].seed++;queueMicrotask(send);});
  const q=input('elite');assert.equal((await p.start(q).result).reason,'INVALID_BATCH');
  corrupt=false;assert.equal((await p.start(q).result).computed,30);
});

test('a loan is immutable under all-open projection and isolated across replacement',async t=>{
  const p=pool(t),q=input('underground');
  q.loans=[{owner:'A',key:'1',id:149,level:99,rank:0,shiny:false,up:{},h:'',ban:['hyper-beam'],
    points:14,regionOk:true,usedToday:false,away:false}];
  q.candidates=[{order:['7:0','7:1','loan:7:A:1']}];
  const run=()=>p.start(q).result;
  assert.deepEqual((await run()).rows[0].bans,[[],[],['hyper-beam']]);
  q.box.mons[0].ban=['supersonic'];assert.equal((await run()).reused,30);
  q.loans[0].points++;assert.equal((await run()).computed,30);
  q.loans[0].level--;assert.equal((await run()).computed,30);
  q.loans[0].away=true;assert.equal((await run()).reason,'LOAN_BUSY');
  q.loans=[];assert.equal((await run()).reason,'UNKNOWN_MEMBER');
});
