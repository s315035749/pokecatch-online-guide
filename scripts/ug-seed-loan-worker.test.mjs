import test from 'node:test';
import assert from 'node:assert/strict';
import {sample} from './ug-seed-play.fixture.mjs';
import {startSeedDay,waveInput,readWave,confirmTrip} from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';

// Import the real message dispatcher with an inert port, then inject every
// outcome. No browser worker, random generator or combat engine is run.
async function dispatcher(t){
  const saved=globalThis.self;
  globalThis.self={postMessage:()=>assert.fail('unexpected live post')};
  t.after(()=>{if(saved===undefined)delete globalThis.self;else globalThis.self=saved;});
  const {seedHandler}=await import('../docs/.vitepress/theme/utils/ugSeed.worker.mjs');
  return async(data,predict)=>{
    const messages=[];
    const handler=seedHandler(value=>messages.push(structuredClone(value)),predict);
    await handler({data:JSON.parse(JSON.stringify(data))});
    const final=messages.pop();
    assert.ok(messages.every(m=>m.progress&&!m.result));
    return {...final,progress:messages.map(m=>m.progress)};
  };
}

function request(sent){
  const input={...sample(sent),friendship:1};
  const state=startSeedDay(input);
  const data={...waveInput(input,state),borrowTier:1};
  const {undergroundSeed,...stock}=data.box;
  data.box=stock;
  return {input,state,data};
}
function example({team}){
  return {floor:166,cleared:165,geodes:[0,0,0,0,Number(team.some(m=>m.source==='loan'))],
    shards:2,candy:1,ms:12000,plates:[]};
}

test('real request envelope: the main result stays fixed across settings, menu clicks never rerun search',async t=>{
  const send=await dispatcher(t);
  const {input,state,data}=request(8);
  let calls=0;
  const predict=q=>{calls++;return example(q);};
  const {result:primary,error}=await send(data,predict);
  assert.equal(error,undefined);
  const base=primary.trips,before=structuredClone(base);
  assert.equal(base.length,2);
  assert.ok(base.every(t=>t.loan));
  assert.equal(primary.stats.predictCalls,calls);
  assert.ok(calls>base.length);
  readWave(input,state,primary);
  const cycle=loanCycle=>send({...data,loanCycle:{base,...loanCycle}},predict);
  const menus=[];
  for(const count of [0,1,3,5,10]){
    calls=0;
    const prepared=await cycle({count});
    assert.equal(prepared.error,undefined);
    assert.equal(prepared.result.stats.predictCalls,calls);
    assert.equal(calls,count?32:0);
    assert.deepEqual(prepared.result.menus.map(a=>a.length),[count,count]);
    assert.deepEqual(base,before);
    menus.push(prepared.result.menus);
  }
  const full=menus.at(-1);
  for(const pair of menus)for(const [i,m] of pair.entries())assert.deepEqual(m,full[i].slice(0,m.length));
  const selected=base.slice();
  for(const i of [0,1]){
    for(const option of [...full[i],base[i]]){
      selected[i]=option;
      calls=0;
      const response=await cycle({selected});
      assert.equal(response.error,undefined);
      assert.equal(calls,2);
      assert.equal(response.result.stats.predictCalls,calls);
      assert.deepEqual(response.progress.at(-1),{done:2,total:2});
      assert.deepEqual(response.result.trips.map(t=>t.order),selected.map(t=>t.order));
      readWave(input,state,response.result);
      if(option===base[i])assert.deepEqual(response.result.trips,before);
    }
  }
  assert.deepEqual(base,before);
  assert.deepEqual((await send(data,predict)).result,primary);
});

test('forecast has priority, failed menus and edited choices never publish success or leak partial rows',async t=>{
  const send=await dispatcher(t);
  const {input,state,data}=request(9);
  const {result}=await send(data,example);
  const base=result.trips;
  const [row]=readWave(input,state,result);
  const forecastState=confirmTrip(input.seed,state,row);
  const fail=()=>{throw Error('INJECTED_FAILURE');};
  const requestMenu={...data,loanCycle:{base,count:1}};
  const forecast=await send({...requestMenu,forecastState},fail);
  assert.equal(forecast.result.calls,0);
  assert.equal(forecast.result.paths.length,8);
  for(const path of forecast.result.paths){
    assert.equal(path.count,0);
    assert.deepEqual(path.geodes,[0,0,0,0,0]);
  }
  assert.equal(forecast.progress.length,8);
  const failure=await send(requestMenu,fail);
  assert.equal(failure.error,'INJECTED_FAILURE');
  assert.equal(failure.result,undefined);
  const selected=structuredClone(base);
  selected[0].order.reverse();
  const wrong=await send({...data,loanCycle:{base,selected}},fail);
  assert.equal(wrong.error,'INVALID_LOAN_CHOICE');
  assert.equal(wrong.result,undefined);
  assert.deepEqual((await send(data,example)).result,result);
});

test('the eight nonterminal continuations use only the main planner, even with an attached menu request',async t=>{
  const send=await dispatcher(t);
  const {input,state,data}=request(8);
  const {result}=await send(data,example);
  const [row]=readWave(input,state,result);
  const forecastState=confirmTrip(input.seed,state,row);
  const forecast={...data,forecastState,borrowTier:null,friendship:undefined};
  const plain=await send(forecast,example);
  assert.equal(plain.error,undefined);
  assert.equal(plain.result.paths.length,8);
  assert.ok(plain.result.calls>0);
  const extra=await send({...forecast,loanCycle:{base:result.trips,count:10}},example);
  assert.deepEqual(extra,plain);
});
