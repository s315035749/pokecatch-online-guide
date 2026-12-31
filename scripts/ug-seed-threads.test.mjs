import test from 'node:test';
import assert from 'node:assert/strict';
import { runSeedWave } from '../docs/.vitepress/theme/utils/ugSeedClient.mjs';
import { forecast, sampleCount } from '../docs/.vitepress/theme/utils/ugSeedRange.mjs';
import { confirmTrip, readWave, startSeedDay, waveInput } from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';
import { sample, mockWave } from './ug-seed-play.fixture.mjs';

function setup(t) {
  const workers=[];
  const device={hardwareConcurrency:16,deviceMemory:16};
  class Worker {
    constructor(){workers.push(this);}
    postMessage(data){this.data=structuredClone(data);}
    terminate(){this.stopped=true;}
    async reply(){
      const {data}=this;
      const report=progress=>this.onmessage({data:{progress}});
      const result=await forecast(data,data.forecastState,solve,report,data.sampleRange);
      this.onmessage({data:{result}});
    }
  }
  for(const [key,value] of Object.entries({navigator:device,Worker})){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
  }
  const input=sample(),state=startSeedDay(input);
  const rows=readWave(input,state,mockWave(waveInput(input,state)));
  const forecastState=rows.reduce((s,row)=>confirmTrip(input.seed,s,row),state);
  return {workers,device,request:{...input,forecastState}};
}

function solve(args){
  if(args.shown[0]==='industrial')throw Error('DAY_LIMIT');
  const wave=mockWave(args,[2,0,3,1],[]);
  wave.trips[0].seedResult.candy=args.shown[0].charCodeAt(0);
  return {...wave,stats:{predictCalls:wave.trips.length}};
}

test('out-of-order forecasts keep the same complete routes, order, calls and progress at every width',async t=>{
  const {request,workers}=setup(t);
  const expected=await forecast(request,request.forecastState,solve,()=>{});
  assert.ok(expected.paths.length>0&&expected.paths.length<sampleCount);
  for(const workerLimit of [1,'auto',2,4,6,8]){
    const progress=[];
    const job=runSeedWave({...request,workerLimit,onProgress:p=>progress.push(p)});
    const batch=workers.splice(0);
    assert.equal(batch.length,workerLimit==='auto'?2:workerLimit);
    for(const worker of batch.reverse())await worker.reply();
    assert.deepEqual(await job,expected);
    assert.deepEqual(progress,Array.from({length:8},(_,i)=>({done:i+1,total:8})));
    assert.ok(batch.every(w=>w.stopped));
  }
});

test('small devices stay on one worker and only forecasts can fan out',async t=>{
  const {request,workers,device}=setup(t);
  for(const [limit,cores,memory,mobile,day,count] of [
    ['auto',4,16,false,true,1],[8,16,4,false,true,1],[8,16,16,true,true,2],
    [8,16,16,false,false,1],[8,16,16,false,true,8]
  ]){
    Object.assign(device,{hardwareConcurrency:cores,deviceMemory:memory,mobile});
    const controller=new AbortController();
    const job=runSeedWave({...request,forecastState:day?request.forecastState:undefined,
      workerLimit:limit,signal:controller.signal});
    assert.equal(workers.length,count);
    controller.abort();
    await assert.rejects(job,{name:'AbortError'});
    assert.ok(workers.splice(0).every(w=>w.stopped));
  }
});

test('one failed worker stops all remaining routes without quoting a partial day',async t=>{
  const {request,workers}=setup(t);
  const job=runSeedWave({...request,workerLimit:4});
  await workers[1].reply();
  workers[2].onerror();
  await assert.rejects(job,/SEED_WORKER_FAILED/);
  assert.ok(workers.every(w=>w.stopped));
});
